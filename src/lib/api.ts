import { auth } from './firebase.ts';

const GET_503_RETRY_DELAYS_MS = [700, 1400] as const;

function createAbortError(signal?: AbortSignal | null): unknown {
  if (signal?.reason !== undefined) {
    return signal.reason;
  }
  return new DOMException("The operation was aborted.", "AbortError");
}

function sleepWithSignal(ms: number, signal?: AbortSignal | null): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError(signal));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError(signal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function fetchWithUser(url: string, options: RequestInit = {}) {
  let token = localStorage.getItem("guest_token") || "";
  if (auth.currentUser) {
    try {
      token = await auth.currentUser.getIdToken();
    } catch (e) {
      console.error("Failed to get Firebase token", e);
    }
  }

  const headers = {
    ...options.headers,
    ...(token ? { "Authorization": `Bearer ${token}` } : {})
  };

  const isIdempotentGet = !options.method || options.method.toUpperCase() === "GET";
  const maxRetries = isIdempotentGet ? GET_503_RETRY_DELAYS_MS.length : 0;

  let response: Response;
  let attempt = 0;

  while (true) {
    response = await fetch(url, { ...options, headers });

    if (response.status === 503 && attempt < maxRetries && !options.signal?.aborted) {
      // Release the unused 503 response stream before retrying
      response.body?.cancel?.().catch(() => {});
      const delayMs = GET_503_RETRY_DELAYS_MS[attempt];
      attempt += 1;
      await sleepWithSignal(delayMs, options.signal);
      continue;
    }

    break;
  }

  // Global Auth Interceptor: Handle expired or invalid tokens (401 Unauthorized / 403 Forbidden)
  if (response.status === 401 || response.status === 403) {
    console.warn(`[fetchWithUser] Authentication rejected (${response.status}) for ${url}. Clearing stale session.`);
    
    // Clear stale guest token
    localStorage.removeItem("guest_token");
    
    // If Firebase user exists, sign out to clear cached credentials
    if (auth.currentUser) {
      try {
        await auth.signOut();
      } catch (err) {
        console.error("Error signing out Firebase user:", err);
      }
    }

    // Force reload so App.tsx redirects to LoginView cleanly
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  }

  return response;
}

export function isUserAuthenticated(): boolean {
  if (auth.currentUser) return true;
  if (typeof localStorage !== "undefined") {
    try {
      return Boolean(localStorage.getItem("guest_token"));
    } catch {
      return false;
    }
  }
  return false;
}

export async function fetchOptionalAuth(url: string, options: RequestInit = {}) {
  let token = "";
  try {
    token = localStorage.getItem("guest_token") || "";
  } catch {}
  if (auth.currentUser) {
    try {
      token = await auth.currentUser.getIdToken();
    } catch {
      // Ignore token errors on public read routes
    }
  }

  const headers = {
    ...options.headers,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const isIdempotentGet = !options.method || options.method.toUpperCase() === "GET";
  const maxRetries = isIdempotentGet ? GET_503_RETRY_DELAYS_MS.length : 0;

  let response: Response;
  let attempt = 0;

  while (true) {
    response = await fetch(url, { ...options, headers });

    if (response.status === 503 && attempt < maxRetries && !options.signal?.aborted) {
      response.body?.cancel?.().catch(() => {});
      const delayMs = GET_503_RETRY_DELAYS_MS[attempt];
      attempt += 1;
      await sleepWithSignal(delayMs, options.signal);
      continue;
    }

    break;
  }

  return response;
}

export interface SwipeMutationOutcome {
  action: string | null;
  ok: boolean;
}

const inFlightSwipeMutations = new Map<string, Promise<void>>();
const swipeMutationSeqByMovie = new Map<string, number>();
const lastSwipeOutcomeByMovie = new Map<string, SwipeMutationOutcome>();

export function getLatestSwipeMutationSeq(movieId: string): number {
  return swipeMutationSeqByMovie.get(String(movieId).trim()) ?? 0;
}

export function getLastSwipeOutcome(movieId: string): SwipeMutationOutcome | undefined {
  return lastSwipeOutcomeByMovie.get(String(movieId).trim());
}

export function setLastSwipeOutcome(movieId: string, outcome: SwipeMutationOutcome): void {
  const normalizedId = String(movieId).trim();
  if (!normalizedId) return;
  lastSwipeOutcomeByMovie.set(normalizedId, outcome);
}

/**
 * Serializes all swipe and sentiment mutations (POST/PUT/DELETE /api/swipe and
 * PATCH /api/swipe/:movieId/sentiment) per movieId across all views and modals so
 * sentiment updates can never overtake an in-flight Watched insert.
 */
export function enqueueSwipeMutation<T>(
  movieId: string,
  task: (seq: number) => Promise<T>
): Promise<T> {
  const normalizedId = String(movieId).trim();
  const seq = (swipeMutationSeqByMovie.get(normalizedId) ?? 0) + 1;
  swipeMutationSeqByMovie.set(normalizedId, seq);

  const prev = inFlightSwipeMutations.get(normalizedId) ?? Promise.resolve();
  const resultPromise = prev
    .catch(() => {})
    .then(() => task(seq));

  const settledSentinel = resultPromise
    .then(
      () => undefined,
      () => undefined
    )
    .finally(() => {
      if (inFlightSwipeMutations.get(normalizedId) === settledSentinel) {
        inFlightSwipeMutations.delete(normalizedId);
      }
    });

  inFlightSwipeMutations.set(normalizedId, settledSentinel);
  return resultPromise;
}
