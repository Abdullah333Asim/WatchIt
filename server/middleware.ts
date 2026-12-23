import { Request, Response, NextFunction } from 'express';
import { adminAuth } from './firebase-admin';
import { DecodedIdToken } from 'firebase-admin/auth';
import { db } from '../src/db/index';
import { users } from '../src/db/schema';
import { eq } from 'drizzle-orm';
import jwt from 'jsonwebtoken';

export interface AuthRequest extends Request {
  user?: DecodedIdToken | any;
}

const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-guest-key';
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  console.warn('[security] JWT_SECRET is not set in production; using fallback secret.');
}

interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  keyGenerator?: (req: AuthRequest) => string;
}

const MAX_RATE_LIMIT_KEYS = 5000;

export function createRateLimiter({
  windowMs,
  maxRequests,
  keyPrefix,
  keyGenerator,
}: RateLimitOptions) {
  const buckets = new Map<string, number[]>();

  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const now = Date.now();
    const cutoff = now - windowMs;
    const forwarded = req.headers['x-forwarded-for'];
    const clientIp =
      (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim() ||
      req.ip ||
      'unknown';
    const identity = keyGenerator
      ? keyGenerator(req)
      : req.user?.uid
      ? `u:${req.user.uid}`
      : `ip:${clientIp}`;
    const key = `${keyPrefix}:${identity}`;

    const existing = buckets.get(key);
    const recent = existing ? existing.filter((ts) => ts > cutoff) : [];

    if (recent.length >= maxRequests) {
      const oldestInWindow = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldestInWindow + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
    }

    recent.push(now);
    if (!buckets.has(key) && buckets.size >= MAX_RATE_LIMIT_KEYS) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey !== undefined) {
        buckets.delete(oldestKey);
      }
    }
    buckets.set(key, recent);
    return next();
  };
}

const MAX_SYNCED_USERS = 2000;
const syncedUserIds = new Set<string>();
const inFlightUserSyncs = new Map<string, Promise<boolean>>();

function markUserSynced(uid: string): void {
  if (syncedUserIds.has(uid)) return;
  if (syncedUserIds.size >= MAX_SYNCED_USERS) {
    const oldest = syncedUserIds.values().next().value;
    if (oldest !== undefined) {
      syncedUserIds.delete(oldest);
    }
  }
  syncedUserIds.add(uid);
}

function syncUserInDb(
  uid: string,
  isGuestToken: boolean,
  verifiedUser: DecodedIdToken | any
): Promise<boolean> {
  const syncKey = `${isGuestToken ? 'guest' : 'firebase'}:${uid}`;
  const existing = inFlightUserSyncs.get(syncKey);
  if (existing) {
    return existing;
  }

  const syncPromise = (async () => {
    if (isGuestToken) {
      const userExists = (
        await db.select({ id: users.id }).from(users).where(eq(users.id, uid))
      ).at(0);
      return Boolean(userExists);
    }

    await db
      .insert(users)
      .values({
        id: uid,
        name: verifiedUser.name || 'Anonymous',
        email: verifiedUser.email,
        bio: 'Cinephile',
        avatarUrl:
          verifiedUser.picture ||
          `https://api.dicebear.com/7.x/avataaars/svg?seed=${uid}`,
        tasteDna: JSON.stringify({}),
      })
      .onConflictDoNothing();

    return true;
  })();

  const tracked = syncPromise.finally(() => {
    if (inFlightUserSyncs.get(syncKey) === tracked) {
      inFlightUserSyncs.delete(syncKey);
    }
  });

  inFlightUserSyncs.set(syncKey, tracked);
  return tracked;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  const decodedHeader = jwt.decode(token, { complete: true }) as
    | { header?: { alg?: string } }
    | null;
  const isGuestToken = decodedHeader?.header?.alg === 'HS256';

  let verifiedUser: DecodedIdToken | any;

  // 1. Token verification only: strictly return 401 on missing/invalid/expired tokens
  try {
    if (isGuestToken) {
      const decodedGuest = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }) as any;
      if (!decodedGuest?.uid || typeof decodedGuest.uid !== 'string') {
        return res.status(401).json({ error: 'Unauthorized: Invalid token' });
      }
      verifiedUser = decodedGuest;
    } else {
      verifiedUser = await adminAuth.verifyIdToken(token);
    }
  } catch (authError) {
    console.error(
      isGuestToken
        ? 'Error verifying custom guest JWT:'
        : 'Error verifying Firebase ID token:',
      authError
    );
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }

  req.user = verifiedUser;
  const uid: string = verifiedUser.uid;

  // 2. Database user sync/verification (isolated from auth errors and cached per process)
  if (!syncedUserIds.has(uid)) {
    try {
      const userReady = await syncUserInDb(uid, isGuestToken, verifiedUser);
      if (!userReady) {
        return res.status(401).json({ error: 'Unauthorized: User not found' });
      }
      markUserSynced(uid);
    } catch (dbError) {
      console.error('Database error during authenticated user sync:', dbError);
      return res
        .status(503)
        .json({ error: 'Database temporarily unavailable, please retry.' });
    }
  }

  return next();
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return next();
  }

  const decodedHeader = jwt.decode(token, { complete: true }) as
    | { header?: { alg?: string } }
    | null;
  const isGuestToken = decodedHeader?.header?.alg === 'HS256';

  if (!isGuestToken) {
    try {
      const decodedToken = await adminAuth.verifyIdToken(token);
      req.user = decodedToken;
    } catch {
      // Ignore expired/invalid tokens for unauthenticated public routes
    }
    return next();
  }

  try {
    const decodedGuest = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }) as any;
    if (decodedGuest?.uid && typeof decodedGuest.uid === 'string') {
      if (syncedUserIds.has(decodedGuest.uid)) {
        req.user = decodedGuest;
      } else {
        const userExists = await syncUserInDb(decodedGuest.uid, true, decodedGuest);
        if (userExists) {
          markUserSynced(decodedGuest.uid);
          req.user = decodedGuest;
        }
      }
    }
  } catch {
    // Ignore expired/invalid tokens or transient DB errors for public routes
  }
  return next();
};
