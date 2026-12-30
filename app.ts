import 'dotenv/config';
import express from "express";
import { db } from "./src/db/index";
import { users, movies, swipes, conversations, messages, movieNightRooms, roomParticipants, roomVotes } from "./src/db/schema";
import { eq, and, sql, desc, inArray } from "drizzle-orm";
import { getRecommendations } from "./server/gemini";
import { randomUUID, randomInt } from "crypto";
import { requireAuth, optionalAuth, createRateLimiter, AuthRequest } from "./server/middleware";
import {
  loadPopularMovies,
  loadPopularTvShows,
  fetchMovieTrailer,
  fetchMovieCredits,
  fetchMovieWatchProviders,
  discoverFilteredMovies,
  discoverFilteredTvShows,
  fetchRoomDiscoverDeck,
  searchTMDBMovies,
  ensureMovieInDb,
  enrichChatMovies,
  parseMediaId,
  GENRES,
  TV_GENRES,
  DiscoverDecade,
  MovieDiscoverFilters,
  type MediaType,
  type SearchMediaFilter,
  type SearchTMDBMovie,
  type ChatMovieRef,
  type RoomDeckMovie,
} from "./server/tmdb";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-guest-key';

// Returns a fully-configured Express app WITHOUT calling app.listen().
// Safe to import in a Vercel serverless function.
export function createApp() {
  const app = express();

  app.use(express.json({ limit: "5mb" }));

  // Baseline security headers for all API responses
  app.use("/api", (_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  const authRateLimit = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 25,
    keyPrefix: "auth",
  });
  const profileUpdateRateLimit = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 20,
    keyPrefix: "profile-write",
  });
  const roomCreateRateLimit = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 10,
    keyPrefix: "room-create",
  });
  const swipeSyncRateLimit = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    maxRequests: 15,
    keyPrefix: "swipe-sync",
  });

  const PUBLIC_TMDB_CACHE_CONTROL = "public, s-maxage=3600, stale-while-revalidate=86400";
  const ALLOWED_SWIPE_ACTIONS = new Set(["Watched", "Watchlist", "Pass", "Not Interested"]);

  // Health check — useful for diagnosing Vercel cold-start and env issues
  app.get("/api/health", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const checks: Record<string, unknown> = {
      status: "ok",
      env: {
        hasFirebaseServiceAccount: !!process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
        hasTmdbKey: !!process.env.TMDB_API_KEY,
        hasGeminiKey: !!process.env.GEMINI_API_KEY || !!process.env.GOOGLE_GENERATIVE_AI_API_KEY,
        hasJwtSecret: !!process.env.JWT_SECRET,
        hasDatabaseUrl: !!process.env.DATABASE_URL,
        nodeEnv: process.env.NODE_ENV,
        isVercel: !!process.env.VERCEL,
      },
    };
    try {
      await db.execute(sql`SELECT 1`);
      checks.database = "ok";
    } catch (e: any) {
      console.error("Health check DB error:", e?.message || e);
      checks.status = "degraded";
      checks.database = "error";
    }
    res.json(checks);
  });

  // Public poster wall for the unauthenticated login showcase
  app.get("/api/public/posters", async (_req, res) => {
    try {
      const result = await db.execute(sql`
        SELECT poster_url
        FROM movies
        WHERE poster_url IS NOT NULL
          AND poster_url != ''
          AND poster_url LIKE 'http%'
        ORDER BY rating DESC NULLS LAST
        LIMIT 24
      `);
      const rows = (result.rows || result) as any[];
      const posters = Array.from(
        new Set(
          rows
            .map((r) => (typeof r?.poster_url === "string" ? r.poster_url.trim() : ""))
            .filter((url) => url.length > 0)
        )
      );
      res.setHeader("Cache-Control", PUBLIC_TMDB_CACHE_CONTROL);
      res.json({ posters });
    } catch (error) {
      console.error("Get public posters error", error);
      res.setHeader("Cache-Control", "no-store");
      res.json({ posters: [] });
    }
  });

  // Guest Auth Routes
  app.post("/api/auth/register", authRateLimit, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const { username, password } = req.body ?? {};
    if (typeof username !== "string" || typeof password !== "string" || !username.trim() || !password) {
      return res.status(400).json({ error: "Username and password required" });
    }
    if (username.length > 64 || password.length > 128) {
      return res.status(400).json({ error: "Username or password exceeds maximum allowed length" });
    }
    
    const cleanUsername = username.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!cleanUsername) return res.status(400).json({ error: "Username must contain alphanumeric characters" });

    try {
      const existingUser = (await db.select().from(users).where(eq(users.name, cleanUsername))).at(0);
      if (existingUser) {
        if (!existingUser.password) return res.status(400).json({ error: "Username already taken" });
        const isValid = await bcrypt.compare(password, existingUser.password);
        if (isValid) {
          const token = jwt.sign({ uid: existingUser.id, name: existingUser.name }, JWT_SECRET, { expiresIn: '30d' });
          return res.json({ token, user: { uid: existingUser.id, name: existingUser.name } });
        }
        return res.status(400).json({ error: "Username already taken" });
      }

      const existingHandle = (
        await db
          .select({ id: users.id })
          .from(users)
          .where(sql`LOWER(${users.username}) = LOWER(${cleanUsername})`)
      ).at(0);

      const hashedPassword = await bcrypt.hash(password, 10);
      const userId = `guest_${randomUUID()}`;
      
      await db.insert(users).values({
        id: userId,
        name: cleanUsername,
        username: !existingHandle && cleanUsername.length >= 3 && cleanUsername.length <= 24 ? cleanUsername : null,
        password: hashedPassword,
        email: `${cleanUsername}@guest.watchit.com`,
        bio: 'Guest Cinephile',
        avatarUrl: `https://api.dicebear.com/7.x/avataaars/svg?seed=${userId}`,
        tasteDna: JSON.stringify({})
      });

      const token = jwt.sign({ uid: userId, name: cleanUsername }, JWT_SECRET, { expiresIn: '30d' });
      res.json({ token, user: { uid: userId, name: cleanUsername } });
    } catch (error) {
      console.error("Register error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  app.post("/api/auth/login", authRateLimit, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const { username, password } = req.body ?? {};
    if (typeof username !== "string" || typeof password !== "string" || !username.trim() || !password) {
      return res.status(400).json({ error: "Username and password required" });
    }
    if (username.length > 64 || password.length > 128) {
      return res.status(400).json({ error: "Invalid username or password" });
    }
    
    const cleanUsername = username.toLowerCase().replace(/[^a-z0-9]/g, '');

    try {
      const user = (await db.select().from(users).where(eq(users.name, cleanUsername))).at(0);
      
      if (!user) {
        return res.status(401).json({ error: "Invalid username or password" });
      }

      if (!user.password) return res.status(401).json({ error: "Invalid username or password" });

      const isValid = await bcrypt.compare(password, user.password);
      if (!isValid) return res.status(401).json({ error: "Invalid username or password" });

      const token = jwt.sign({ uid: user.id, name: user.name }, JWT_SECRET, { expiresIn: '30d' });
      res.json({ token, user: { uid: user.id, name: user.name } });
    } catch (error) {
      console.error("Login error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // Public read-only movie/TV metadata endpoints (also used by logged-out visitors on /u/:username)
  app.get("/api/movies/:id/reviews", async (req, res) => {
    const { id } = req.params;
    const TMDB_API_KEY = process.env.TMDB_API_KEY;
    if (!TMDB_API_KEY) {
      res.setHeader("Cache-Control", "no-store");
      return res.json([]);
    }
    const { mediaType, tmdbId } = parseMediaId(id);
    if (!tmdbId || !/^\d+$/.test(tmdbId)) {
      res.setHeader("Cache-Control", "no-store");
      return res.json([]);
    }
    try {
      const resp = await fetch(`https://api.themoviedb.org/3/${mediaType}/${encodeURIComponent(tmdbId)}/reviews?api_key=${TMDB_API_KEY}&language=en-US&page=1`);
      if (!resp.ok) {
        res.setHeader("Cache-Control", "no-store");
        return res.json([]);
      }
      const data = await resp.json();
      res.setHeader("Cache-Control", PUBLIC_TMDB_CACHE_CONTROL);
      if (data.results && Array.isArray(data.results) && data.results.length > 0) {
        const validReviews = data.results.filter(
          (r: any) => typeof r?.content === "string" && r.content.trim().length > 0
        );
        const reviews = validReviews.slice(0, 3).map((r: any) => {
          const rawRating = r?.author_details?.rating;
          const rating =
            typeof rawRating === "number" && Number.isFinite(rawRating) && rawRating > 0
              ? Number(rawRating)
              : null;
          return {
            id: String(r.id || r.author || Math.random()),
            author: String(r.author || r.author_details?.name || r.author_details?.username || "Anonymous").trim(),
            content: r.content.trim(),
            rating,
          };
        });
        return res.json(reviews);
      }
      res.json([]);
    } catch (e) {
      console.error("Error fetching reviews", e);
      res.setHeader("Cache-Control", "no-store");
      res.json([]);
    }
  });

  app.get("/api/movies/:id/trailer", async (req, res) => {
    const { id } = req.params;
    try {
      const movieRow = (await db.execute(sql`SELECT trailer_key FROM movies WHERE id = ${id}`)).rows?.[0] as any;
      if (movieRow && movieRow.trailer_key) {
        res.setHeader("Cache-Control", PUBLIC_TMDB_CACHE_CONTROL);
        return res.json({ trailer_key: movieRow.trailer_key });
      }

      const trailerKey = await fetchMovieTrailer(id);
      if (trailerKey) {
        try {
          await db.update(movies).set({ trailerKey }).where(eq(movies.id, id));
        } catch (_) {}
        res.setHeader("Cache-Control", PUBLIC_TMDB_CACHE_CONTROL);
        return res.json({ trailer_key: trailerKey });
      }

      res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=3600");
      res.json({ trailer_key: null });
    } catch (error) {
      console.error("Get trailer error", error);
      res.setHeader("Cache-Control", "no-store");
      res.status(500).json({ error: "Internal server error" });
    }
  });

  app.get("/api/movies/:id/credits", async (req, res) => {
    const { id } = req.params;
    try {
      const data = await fetchMovieCredits(id);
      res.setHeader("Cache-Control", PUBLIC_TMDB_CACHE_CONTROL);
      res.json(data);
    } catch (error) {
      console.error("Get credits error", error);
      res.setHeader("Cache-Control", "no-store");
      res.json({ cast: [] });
    }
  });

  app.get("/api/movies/:id/providers", async (req, res) => {
    const { id } = req.params;
    const parseRegion = (val: unknown): string | null => {
      if (typeof val !== "string") return null;
      const clean = val.trim().toUpperCase();
      return /^[A-Z]{2}$/.test(clean) ? clean : null;
    };

    const queryRegion = parseRegion(req.query.region);
    const rawVercelCountry = req.headers["x-vercel-ip-country"];
    const vercelRegion = parseRegion(Array.isArray(rawVercelCountry) ? rawVercelCountry[0] : rawVercelCountry);
    const clientHintRegion = parseRegion(req.query.fallbackRegion);

    // Priority: explicit ?region= -> Vercel x-vercel-ip-country -> optional client locale hint -> 'US'
    const region = queryRegion || vercelRegion || clientHintRegion || "US";

    try {
      const data = await fetchMovieWatchProviders(id, region);
      res.setHeader("Cache-Control", PUBLIC_TMDB_CACHE_CONTROL);
      res.setHeader("Vary", "x-vercel-ip-country");
      res.json(data);
    } catch (error) {
      console.error("Get watch providers error", error);
      res.setHeader("Cache-Control", "no-store");
      res.json({
        region,
        isFallback: false,
        link: null,
        flatrate: [],
        rent: [],
        buy: [],
      });
    }
  });

  app.get("/api/movies/:id", async (req, res) => {
    const { id } = req.params;
    try {
      let movieRow = (await db.execute(sql`SELECT * FROM movies WHERE id = ${id}`)).rows?.[0] as any;
      if (!movieRow) {
        const ensured = await ensureMovieInDb(id);
        if (ensured) {
          movieRow = (await db.execute(sql`SELECT * FROM movies WHERE id = ${id}`)).rows?.[0] as any;
        }
      }
      if (movieRow) {
        res.setHeader("Cache-Control", PUBLIC_TMDB_CACHE_CONTROL);
        return res.json({
          ...movieRow,
          media_type: movieRow.media_type === 'tv' || String(movieRow.id).startsWith('tv-') ? 'tv' : 'movie',
        });
      }
      res.setHeader("Cache-Control", "no-store");
      res.status(404).json({ error: "Title not found" });
    } catch (error) {
      console.error("Get movie error", error);
      res.setHeader("Cache-Control", "no-store");
      res.status(500).json({ error: "Internal server error" });
    }
  });

  app.get("/api/movies", optionalAuth, async (req, res) => {
    const userId: string | null = (req as AuthRequest).user?.uid || null;
    res.setHeader("Cache-Control", userId ? "private, no-store" : "no-store");
    const page = parseInt(req.query.page as string) || 1;
    const rawMediaType = typeof req.query.mediaType === 'string' ? req.query.mediaType.trim().toLowerCase() : 'movie';
    const mediaType: MediaType = rawMediaType === 'tv' ? 'tv' : 'movie';

    const rawExclude = !userId && typeof req.query.exclude === 'string' ? req.query.exclude.trim() : '';
    const guestExcludedList = rawExclude
      ? Array.from(
          new Set(
            rawExclude
              .split(',')
              .map((id) => id.trim())
              .filter((id) => /^(?:tv-)?\d+$/.test(id))
          )
        ).slice(0, 200)
      : [];
    const guestExcludedSet = new Set<string>(guestExcludedList);

    const VALID_DECADES = new Set<DiscoverDecade>([
      '2020s',
      '2010s',
      '2000s',
      '1990s',
      '1980s',
      '1970s',
      'classic',
    ]);
    const DECADE_ALIASES: Record<string, DiscoverDecade> = {
      '90s': '1990s',
      '80s': '1980s',
      '70s': '1970s',
    };

    const rawGenres = typeof req.query.genres === 'string' ? req.query.genres.trim() : '';
    const genres = rawGenres
      ? Array.from(
          new Set(
            rawGenres
              .split(',')
              .map((g) => parseInt(g.trim(), 10))
              .filter((id) => Number.isInteger(id) && id > 0)
          )
        )
      : [];

    const rawDecade = typeof req.query.decade === 'string' ? req.query.decade.trim().toLowerCase() : '';
    const normalizedDecade = DECADE_ALIASES[rawDecade] ?? rawDecade;
    const decade = VALID_DECADES.has(normalizedDecade as DiscoverDecade)
      ? (normalizedDecade as DiscoverDecade)
      : undefined;

    const parsedMaxRuntime = typeof req.query.maxRuntime === 'string' ? parseInt(req.query.maxRuntime, 10) : NaN;
    const maxRuntime =
      mediaType === 'movie' && Number.isInteger(parsedMaxRuntime) && parsedMaxRuntime >= 40 && parsedMaxRuntime <= 400
        ? parsedMaxRuntime
        : undefined;

    const parsedMinRuntime = typeof req.query.minRuntime === 'string' ? parseInt(req.query.minRuntime, 10) : NaN;
    const minRuntime =
      mediaType === 'movie' && Number.isInteger(parsedMinRuntime) && parsedMinRuntime >= 40 && parsedMinRuntime <= 400
        ? parsedMinRuntime
        : undefined;

    const parsedMinRating = typeof req.query.minRating === 'string' ? parseFloat(req.query.minRating) : NaN;
    const minRating = Number.isFinite(parsedMinRating) && parsedMinRating > 0 && parsedMinRating <= 10
      ? parsedMinRating
      : undefined;

    const hasFilters = Boolean(
      genres.length > 0 ||
      decade ||
      maxRuntime !== undefined ||
      minRuntime !== undefined ||
      minRating !== undefined
    );

    try {
      if (hasFilters) {
        let excludedIds: Set<string>;
        if (userId) {
          const excludedResult = await db.execute(sql`
            SELECT movie_id FROM swipes
            WHERE user_id = ${userId}
            AND (
              action IN ('Watched', 'Watchlist', 'Not Interested')
              OR (action IN ('Pass', 'Not Watched') AND timestamp > NOW() - INTERVAL '7 days')
            )
          `);
          const excludedRows = (excludedResult.rows || excludedResult) as any[];
          excludedIds = new Set<string>(excludedRows.map((r) => String(r.movie_id)));
        } else {
          excludedIds = guestExcludedSet;
        }

        const filters: MovieDiscoverFilters = {
          ...(genres.length > 0 ? { genres } : {}),
          ...(decade ? { decade } : {}),
          ...(maxRuntime !== undefined ? { maxRuntime } : {}),
          ...(minRuntime !== undefined ? { minRuntime } : {}),
          ...(minRating !== undefined ? { minRating } : {}),
        };

        const discovered =
          mediaType === 'tv'
            ? await discoverFilteredTvShows(page, filters, excludedIds)
            : await discoverFilteredMovies(page, filters, excludedIds);
        return res.json(discovered);
      }

      if (mediaType === 'tv') {
        await loadPopularTvShows(page);
      } else {
        await loadPopularMovies(page);
      }

      if (!userId) {
        const queryGuestPopular = async () => {
          const result =
            guestExcludedList.length > 0
              ? await db.execute(sql`
                  SELECT * FROM movies
                  WHERE media_type = ${mediaType}
                  AND id NOT IN (${sql.join(guestExcludedList.map((id) => sql`${id}`), sql`, `)})
                  ORDER BY RANDOM()
                  LIMIT 10
                `)
              : await db.execute(sql`
                  SELECT * FROM movies
                  WHERE media_type = ${mediaType}
                  ORDER BY RANDOM()
                  LIMIT 10
                `);
          return (result.rows || result) as any[];
        };

        let rows = await queryGuestPopular();

        if (rows.length < 10) {
          for (let p = page + 1; p <= page + 3; p++) {
            if (mediaType === 'tv') {
              await loadPopularTvShows(p);
            } else {
              await loadPopularMovies(p);
            }
            rows = await queryGuestPopular();
            if (rows.length >= 10) break;
          }
        }

        return res.json(rows);
      }

      // Smart Cooldown: Exclude Watched, Watchlist, Not Interested permanently,
      // and exclude 'Pass' ("Not Watched") swiped within the last 7 days.
      let moviesResult = await db.execute(sql`
        SELECT * FROM movies 
        WHERE media_type = ${mediaType}
        AND id NOT IN (
          SELECT movie_id FROM swipes 
          WHERE user_id = ${userId} 
          AND (
            action IN ('Watched', 'Watchlist', 'Not Interested')
            OR (action IN ('Pass', 'Not Watched') AND timestamp > NOW() - INTERVAL '7 days')
          )
        ) 
        ORDER BY RANDOM() 
        LIMIT 10
      `);
      let rows = (moviesResult.rows || moviesResult) as any[];

      // If user has swiped most titles in DB, auto-load subsequent TMDB pages to stock fresh items!
      if (rows.length < 10) {
        for (let p = page + 1; p <= page + 3; p++) {
          if (mediaType === 'tv') {
            await loadPopularTvShows(p);
          } else {
            await loadPopularMovies(p);
          }
          moviesResult = await db.execute(sql`
            SELECT * FROM movies 
            WHERE media_type = ${mediaType}
            AND id NOT IN (
              SELECT movie_id FROM swipes 
              WHERE user_id = ${userId} 
              AND (
                action IN ('Watched', 'Watchlist', 'Not Interested')
                OR (action IN ('Pass', 'Not Watched') AND timestamp > NOW() - INTERVAL '7 days')
              )
            ) 
            ORDER BY RANDOM() 
            LIMIT 10
          `);
          rows = (moviesResult.rows || moviesResult) as any[];
          if (rows.length >= 10) break;
        }
      }

      // Fallback: If still under 10 (user has swiped through all available TMDB pages),
      // recycle older 'Pass' items of the same media_type so the deck stays alive! (Never recycles Watched/Watchlist/Not Interested).
      if (rows.length < 10) {
        const fallbackResult = await db.execute(sql`
          SELECT * FROM movies 
          WHERE media_type = ${mediaType}
          AND id NOT IN (
            SELECT movie_id FROM swipes 
            WHERE user_id = ${userId} 
            AND action IN ('Watched', 'Watchlist', 'Not Interested')
          ) 
          ORDER BY RANDOM() 
          LIMIT 10
        `);
        rows = (fallbackResult.rows || fallbackResult) as any[];
      }

      res.json(rows);
    } catch (error) {
      console.error("Get movies error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  type SwipeSentiment = "loved" | "meh" | "disliked";
  type NormalizedSwipeAction = "Watched" | "Watchlist" | "Pass" | null;
  const VALID_SENTIMENTS = new Set<SwipeSentiment>(["loved", "meh", "disliked"]);

  const isTransientDbError = (error: unknown): boolean => {
    const err = error as {
      code?: string;
      message?: string;
      cause?: { code?: string; message?: string };
    } | null;
    const code = err?.code || err?.cause?.code || "";
    const message = `${err?.message || ""} ${err?.cause?.message || ""}`;
    if (
      code === "ETIMEDOUT" ||
      code === "ECONNRESET" ||
      code === "ECONNREFUSED" ||
      code === "EPIPE" ||
      code === "57P01" ||
      code === "57P02" ||
      code === "57P03" ||
      code.startsWith("08")
    ) {
      return true;
    }
    return /timeout exceeded when trying to connect|connection terminated|connect ETIMEDOUT|Client has encountered a connection error|socket hang up/i.test(
      message
    );
  };

  const normalizeSwipeAction = (action: string | null | undefined): NormalizedSwipeAction => {
    if (action === "Watched") return "Watched";
    if (action === "Watchlist") return "Watchlist";
    if (action === "Pass" || action === "Not Watched") return "Pass";
    return null;
  };

  const normalizeStoredSentiment = (val: string | null | undefined): SwipeSentiment | null => {
    if (!val) return null;
    const lower = val.trim().toLowerCase();
    return VALID_SENTIMENTS.has(lower as SwipeSentiment) ? (lower as SwipeSentiment) : null;
  };

  const parseSentimentInput = (
    val: unknown
  ): { valid: boolean; value: SwipeSentiment | null; provided: boolean } => {
    if (val === undefined) return { valid: true, value: null, provided: false };
    if (val === null || val === "") return { valid: true, value: null, provided: true };
    if (typeof val === "string") {
      const lower = val.trim().toLowerCase();
      if (VALID_SENTIMENTS.has(lower as SwipeSentiment)) {
        return { valid: true, value: lower as SwipeSentiment, provided: true };
      }
    }
    return { valid: false, value: null, provided: true };
  };

  app.get("/api/search", optionalAuth, async (req, res) => {
    const userId: string | null = (req as AuthRequest).user?.uid || null;
    res.setHeader("Cache-Control", userId ? "private, no-store" : "no-store");
    const rawQuery = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const rawType = typeof req.query.type === "string" ? req.query.type.trim().toLowerCase() : "all";
    const searchType: SearchMediaFilter =
      rawType === "movie" || rawType === "tv" ? rawType : "all";

    if (rawQuery.length < 2) {
      return res.json({ results: [] });
    }

    try {
      const tmdbResults = await searchTMDBMovies(rawQuery, searchType);
      if (tmdbResults.length === 0) {
        return res.json({ results: [] });
      }

      const movieIds = tmdbResults.map((m) => m.id);
      const [userSwipes, storedMovies] = await Promise.all([
        userId
          ? db
              .select({ movieId: swipes.movieId, action: swipes.action, sentiment: swipes.sentiment })
              .from(swipes)
              .where(and(eq(swipes.userId, userId), inArray(swipes.movieId, movieIds)))
          : Promise.resolve([]),
        db
          .select({
            id: movies.id,
            duration: movies.duration,
            imdbId: movies.imdbId,
            trailerKey: movies.trailerKey,
          })
          .from(movies)
          .where(inArray(movies.id, movieIds)),
      ]);

      const sentimentByMovieId = new Map<string, SwipeSentiment | null>();
      for (const row of userSwipes) {
        sentimentByMovieId.set(
          row.movieId,
          row.action === "Watched" ? normalizeStoredSentiment(row.sentiment) : null
        );
      }
      const actionByMovieId = new Map<string, "Watched" | "Watchlist" | "Pass" | null>();
      for (const row of userSwipes) {
        if (row.action === "Watched") {
          actionByMovieId.set(row.movieId, "Watched");
        } else if (row.action === "Watchlist") {
          actionByMovieId.set(row.movieId, "Watchlist");
        } else if (row.action === "Pass" || row.action === "Not Watched") {
          actionByMovieId.set(row.movieId, "Pass");
        } else {
          actionByMovieId.set(row.movieId, null);
        }
      }

      const storedById = new Map(storedMovies.map((m) => [m.id, m]));

      const results = tmdbResults.map((movie) => {
        const stored = storedById.get(movie.id);
        return {
          ...movie,
          duration: stored?.duration || movie.duration,
          imdb_id: stored?.imdbId || movie.imdb_id,
          trailer_key: stored?.trailerKey || movie.trailer_key,
          userAction: actionByMovieId.get(movie.id) ?? null,
          sentiment: sentimentByMovieId.get(movie.id) ?? null,
        };
      });

      return res.json({ results });
    } catch (error) {
      console.error("Search movies error", error);
      return res.status(500).json({ error: "Internal server error" });
    }
  });

  app.post("/api/swipe/sync", requireAuth, swipeSyncRateLimit, async (req, res) => {
    const userId = (req as AuthRequest).user!.uid;
    const rawItems = req.body?.items;

    if (!Array.isArray(rawItems)) {
      return res.status(400).json({ error: "items must be an array" });
    }
    if (rawItems.length === 0) {
      return res.json({ success: true, synced: 0, skipped: 0 });
    }

    interface NormalizedSyncItem {
      movieId: string;
      action: string;
      sentiment: SwipeSentiment | null;
      timestamp: Date;
      movie?: any;
    }

    const dedupedByMovieId = new Map<string, NormalizedSyncItem>();
    for (const raw of rawItems.slice(0, 500)) {
      if (!raw || typeof raw !== "object") continue;
      const movieId = String(raw.movieId ?? "").trim();
      if (!movieId || movieId.length > 64) continue;

      let action = typeof raw.action === "string" ? raw.action.trim() : "";
      if (action === "Not Watched") action = "Pass";
      if (!ALLOWED_SWIPE_ACTIONS.has(action)) continue;

      const parsedSentiment = parseSentimentInput(raw.sentiment);
      const sentiment: SwipeSentiment | null =
        action === "Watched" && parsedSentiment.valid ? parsedSentiment.value : null;

      let timestamp = new Date();
      if (typeof raw.timestamp === "string" || typeof raw.timestamp === "number") {
        const parsedDate = new Date(raw.timestamp);
        if (!Number.isNaN(parsedDate.getTime()) && parsedDate.getTime() <= Date.now() + 60_000) {
          timestamp = parsedDate;
        }
      }

      const prev = dedupedByMovieId.get(movieId);
      if (!prev || timestamp.getTime() >= prev.timestamp.getTime()) {
        dedupedByMovieId.set(movieId, {
          movieId,
          action,
          sentiment,
          timestamp,
          movie: raw.movie && typeof raw.movie === "object" ? raw.movie : undefined,
        });
      }
    }

    const candidates = Array.from(dedupedByMovieId.values());
    if (candidates.length === 0) {
      return res.json({ success: true, synced: 0, skipped: 0 });
    }

    try {
      const candidateIds = candidates.map((c) => c.movieId);
      const existingSwipes = await db
        .select({ movieId: swipes.movieId })
        .from(swipes)
        .where(and(eq(swipes.userId, userId), inArray(swipes.movieId, candidateIds)));

      const existingIds = new Set(existingSwipes.map((r) => r.movieId));
      const toInsert = candidates.filter((c) => !existingIds.has(c.movieId));
      const skipped = candidates.length - toInsert.length;

      if (toInsert.length === 0) {
        return res.json({ success: true, synced: 0, skipped });
      }

      const readyToInsert: NormalizedSyncItem[] = [];
      const CHUNK_SIZE = 6;
      for (let i = 0; i < toInsert.length; i += CHUNK_SIZE) {
        const chunk = toInsert.slice(i, i + CHUNK_SIZE);
        const results = await Promise.all(
          chunk.map(async (item) => {
            try {
              const ok = await ensureMovieInDb(item.movieId, item.movie);
              return ok ? item : null;
            } catch {
              return null;
            }
          })
        );
        for (const item of results) {
          if (item) readyToInsert.push(item);
        }
      }

      if (readyToInsert.length === 0) {
        return res.json({ success: true, synced: 0, skipped: candidates.length });
      }

      const inserted = await db
        .insert(swipes)
        .values(
          readyToInsert.map((item) => ({
            userId,
            movieId: item.movieId,
            action: item.action,
            sentiment: item.sentiment,
            timestamp: item.timestamp,
          }))
        )
        .onConflictDoNothing()
        .returning({ movieId: swipes.movieId });

      return res.json({
        success: true,
        synced: inserted.length,
        skipped: candidates.length - inserted.length,
      });
    } catch (error) {
      console.error("Sync guest swipes error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      return res.status(500).json({ error: "Internal server error" });
    }
  });

  app.post("/api/swipe", requireAuth, async (req, res) => {
    let { movieId, action, movie, sentiment } = req.body;
    const parsedSentiment = parseSentimentInput(sentiment);
    if (!parsedSentiment.valid) {
      return res.status(400).json({ error: "Invalid sentiment value" });
    }
    if (action === 'Not Watched') action = 'Pass';
    const userId = (req as AuthRequest).user!.uid;
    
    if (!movieId || !action) {
      return res.status(400).json({ error: "movieId and action are required" });
    }

    const normalizedMovieId = String(movieId).trim();
    if (!normalizedMovieId || normalizedMovieId.length > 64) {
      return res.status(400).json({ error: "Invalid movieId" });
    }
    if (typeof action !== "string" || !ALLOWED_SWIPE_ACTIONS.has(action)) {
      return res.status(400).json({ error: "Invalid swipe action" });
    }

    // Sentiment only applies to Watched; any other action resets it. If not provided, keep existing Watched sentiment.
    const sentimentSet: any =
      action !== "Watched"
        ? null
        : parsedSentiment.provided
        ? parsedSentiment.value
        : sql`CASE WHEN swipes.action = 'Watched' THEN swipes.sentiment ELSE NULL END`;
    const insertSentiment: SwipeSentiment | null =
      action === "Watched" && parsedSentiment.provided ? parsedSentiment.value : null;

    try {
      const movieReady = await ensureMovieInDb(normalizedMovieId, movie);
      if (!movieReady) {
        return res.status(404).json({ error: "Movie metadata not found" });
      }

      await db.insert(swipes)
        .values({ userId, movieId: normalizedMovieId, action, sentiment: insertSentiment, timestamp: new Date() })
        .onConflictDoUpdate({
          target: [swipes.userId, swipes.movieId],
          set: { action, sentiment: sentimentSet, timestamp: new Date() }
        });
      return res.json({ success: true });
    } catch (insertError: any) {
      console.error("Swipe Save Failed (Insert/Upsert):", insertError);
      if (isTransientDbError(insertError)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      try {
        await db.update(swipes)
          .set({ action, sentiment: sentimentSet, timestamp: new Date() })
          .where(and(eq(swipes.userId, userId), eq(swipes.movieId, normalizedMovieId)));

        await db.execute(sql`
          INSERT INTO swipes (user_id, movie_id, action, sentiment, timestamp)
          VALUES (${userId}, ${normalizedMovieId}, ${action}, ${insertSentiment}, NOW())
          ON CONFLICT (user_id, movie_id) DO UPDATE
          SET
            action = ${action},
            sentiment = ${
              action !== "Watched"
                ? null
                : parsedSentiment.provided
                ? parsedSentiment.value
                : sql`CASE WHEN swipes.action = 'Watched' THEN swipes.sentiment ELSE NULL END`
            },
            timestamp = NOW()
        `);
        return res.json({ success: true });
      } catch (fallbackError) {
        console.error("Swipe Save Failed:", fallbackError);
        if (isTransientDbError(fallbackError)) {
          return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
        }
        return res.status(500).json({ error: "Internal server error" });
      }
    }
  });

  app.delete("/api/swipe/:movieId", requireAuth, async (req, res) => {
    const { movieId } = req.params;
    const userId = (req as AuthRequest).user!.uid;
    try {
      await db.delete(swipes).where(and(eq(swipes.userId, userId), eq(swipes.movieId, movieId)));
      res.json({ success: true });
    } catch (error) {
      console.error("Delete swipe error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      res.status(500).json({ error: "Internal server error" });
    }
  });

  app.put("/api/swipe/:movieId", requireAuth, async (req, res) => {
    const { movieId } = req.params;
    let { action, sentiment } = req.body ?? {};
    if (action === 'Not Watched') action = 'Pass';
    if (typeof action !== "string" || !ALLOWED_SWIPE_ACTIONS.has(action)) {
      return res.status(400).json({ error: "Invalid swipe action" });
    }
    const userId = (req as AuthRequest).user!.uid;
    try {
      const parsedSentiment = parseSentimentInput(sentiment);
      if (!parsedSentiment.valid) {
        return res.status(400).json({ error: "Invalid sentiment value" });
      }
      const sentimentSet: any =
        action !== "Watched"
          ? null
          : parsedSentiment.provided
          ? parsedSentiment.value
          : sql`CASE WHEN swipes.action = 'Watched' THEN swipes.sentiment ELSE NULL END`;
      await db.update(swipes).set({ action, sentiment: sentimentSet, timestamp: new Date() }).where(and(eq(swipes.userId, userId), eq(swipes.movieId, movieId)));
      res.json({ success: true });
    } catch (error) {
      console.error("Put swipe error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      res.status(500).json({ error: "Internal server error" });
    }
  });

  app.patch("/api/swipe/:movieId/sentiment", requireAuth, async (req, res) => {
    const normalizedMovieId = String(req.params.movieId || "").trim();
    const userId = (req as AuthRequest).user!.uid;
    if (!normalizedMovieId) {
      return res.status(400).json({ error: "movieId is required" });
    }
    const parsed = parseSentimentInput(req.body?.sentiment);
    if (!parsed.provided || !parsed.valid) {
      return res.status(400).json({ error: "sentiment must be 'loved', 'meh', 'disliked', or null" });
    }
    const ensureWatched = req.body?.ensureWatched === true;
    const movieFallback = req.body?.movie;
    try {
      const updated = await db
        .update(swipes)
        .set({ sentiment: parsed.value })
        .where(
          and(
            eq(swipes.userId, userId),
            eq(swipes.movieId, normalizedMovieId),
            eq(swipes.action, "Watched")
          )
        )
        .returning({ movieId: swipes.movieId, sentiment: swipes.sentiment });
      if (updated.length > 0) {
        return res.json({
          success: true,
          movieId: normalizedMovieId,
          sentiment: normalizeStoredSentiment(updated[0].sentiment),
        });
      }

      if (ensureWatched) {
        const movieReady = await ensureMovieInDb(normalizedMovieId, movieFallback);
        if (!movieReady) {
          return res.status(404).json({ error: "Movie metadata not found" });
        }
        await db
          .insert(swipes)
          .values({
            userId,
            movieId: normalizedMovieId,
            action: "Watched",
            sentiment: parsed.value,
            timestamp: new Date(),
          })
          .onConflictDoUpdate({
            target: [swipes.userId, swipes.movieId],
            set: {
              action: "Watched",
              sentiment: parsed.value,
              timestamp: new Date(),
            },
          });
        return res.json({
          success: true,
          movieId: normalizedMovieId,
          sentiment: parsed.value,
        });
      }

      return res.status(404).json({ error: "Watched movie entry not found" });
    } catch (error) {
      console.error("Patch sentiment error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      return res.status(500).json({ error: "Internal server error" });
    }
  });

  app.get("/api/profile", requireAuth, async (req, res) => {
    const userId = (req as AuthRequest).user!.uid;
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');

      // Parallel execution: fetch user profile, SQL aggregated counts, and swipe history concurrently
      const [userRows, countsResult, historyResult] = await Promise.all([
        db.select({
          id: users.id,
          name: users.name,
          username: users.username,
          email: users.email,
          bio: users.bio,
          avatarUrl: users.avatarUrl,
          tasteDna: users.tasteDna,
          isPublic: users.isPublic
        }).from(users).where(eq(users.id, userId)),
        db.execute(sql`
          SELECT 
            COUNT(*) FILTER (WHERE action = 'Watched')::int AS watched,
            COUNT(*) FILTER (WHERE action IN ('Pass', 'Not Watched'))::int AS pass,
            COUNT(*) FILTER (WHERE action = 'Watchlist')::int AS watchlist
          FROM swipes
          WHERE user_id = ${userId}
        `),
        db.execute(sql`
          SELECT 
            m.id, 
            m.title, 
            m.year, 
            m.genre, 
            m.duration,
            m.synopsis, 
            m.poster_url, 
            m.rating, 
            m.imdb_id, 
            m.trailer_key,
            m.media_type,
            s.sentiment, 
            s.action 
          FROM swipes s 
          JOIN movies m ON s.movie_id = m.id 
          WHERE s.user_id = ${userId} 
          ORDER BY s.timestamp DESC
        `)
      ]);

      const user = userRows[0] as any;
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }

      const countsRow = (countsResult.rows || countsResult)[0] as any || {};
      const counts = {
        watched: Number(countsRow.watched || 0),
        pass: Number(countsRow.pass || 0),
        watchlist: Number(countsRow.watchlist || 0)
      };

      const history = (historyResult.rows || historyResult) as any[];
      
      res.json({
        ...user,
        username: user.username || null,
        isPublic: Boolean(user.isPublic),
        avatar_url: user.avatarUrl,
        taste_dna: user.tasteDna ? JSON.parse(user.tasteDna) : {},
        counts,
        history: history.map((h: any) => ({
          ...h,
          media_type: h.media_type === 'tv' || String(h.id).startsWith('tv-') ? 'tv' : 'movie',
          sentiment: h.action === 'Watched' ? normalizeStoredSentiment(h.sentiment) : null
        }))
      });
    } catch (error) {
      console.error("Get profile error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      res.status(500).json({ error: "Internal server error" });
    }
  });

  const isValidAvatarUrl = (val: string): boolean => {
    if (!val) return true;
    if (/^https?:\/\/\S+$/i.test(val)) {
      return val.length <= 2048;
    }
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val)) {
      return val.length <= 4_000_000;
    }
    return false;
  };

  const handleUpdateProfile = async (req: express.Request, res: express.Response) => {
    const userId = (req as AuthRequest).user!.uid;
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: "Invalid request payload." });
    }
    const { name, username, bio, avatar_url, isPublic } = body;

    try {
      const updatePayload: {
        name?: string;
        bio?: string;
        avatarUrl?: string;
        username?: string | null;
        isPublic?: boolean;
      } = {};

      if (name !== undefined) {
        if (typeof name !== "string") {
          return res.status(400).json({ error: "Name must be a string." });
        }
        const trimmedName = name.trim();
        if (trimmedName.length > 80) {
          return res.status(400).json({ error: "Name must be 80 characters or fewer." });
        }
        updatePayload.name = trimmedName;
      }

      if (bio !== undefined) {
        if (bio !== null && typeof bio !== "string") {
          return res.status(400).json({ error: "Bio must be a string." });
        }
        const trimmedBio = typeof bio === "string" ? bio.trim() : "";
        if (trimmedBio.length > 500) {
          return res.status(400).json({ error: "Bio must be 500 characters or fewer." });
        }
        updatePayload.bio = trimmedBio;
      }

      if (avatar_url !== undefined) {
        if (avatar_url !== null && typeof avatar_url !== "string") {
          return res.status(400).json({ error: "Avatar URL must be a string." });
        }
        const cleanedAvatar = typeof avatar_url === "string" ? avatar_url.trim() : "";
        if (!isValidAvatarUrl(cleanedAvatar)) {
          return res.status(400).json({
            error: "Avatar must be an http(s) image URL or a PNG/JPEG/WebP/GIF upload under 3MB.",
          });
        }
        updatePayload.avatarUrl = cleanedAvatar;
      }

      if (isPublic !== undefined) {
        if (typeof isPublic !== "boolean") {
          return res.status(400).json({ error: "isPublic must be a boolean." });
        }
        updatePayload.isPublic = isPublic;
      }

      let normalizedUsername: string | null | undefined = undefined;
      if (username !== undefined) {
        if (username !== null && typeof username !== "string") {
          return res.status(400).json({ error: "Username must be a string." });
        }
        const cleaned =
          typeof username === "string" ? username.trim().replace(/^@+/, "") : "";
        if (!cleaned) {
          normalizedUsername = null;
          updatePayload.username = null;
          updatePayload.isPublic = false;
        } else {
          if (!/^[a-zA-Z0-9_]{3,24}$/.test(cleaned)) {
            return res.status(400).json({
              error: "Username must be 3-24 characters using letters, numbers, or underscores.",
            });
          }
          const conflictResult = await db.execute(sql`
            SELECT id FROM users
            WHERE LOWER(username) = LOWER(${cleaned})
              AND id <> ${userId}
            LIMIT 1
          `);
          if (((conflictResult.rows || conflictResult) as any[]).length > 0) {
            return res.status(409).json({ error: "That username is already taken." });
          }
          normalizedUsername = cleaned;
          updatePayload.username = cleaned;
        }
      }

      if (Object.keys(updatePayload).length === 0) {
        return res.status(400).json({ error: "No valid profile fields provided." });
      }

      await db.update(users).set(updatePayload).where(eq(users.id, userId));
      return res.json({
        success: true,
        ...(normalizedUsername !== undefined
          ? {
              username: normalizedUsername,
              ...(normalizedUsername === null ? { isPublic: false } : {}),
            }
          : {}),
        ...(updatePayload.isPublic !== undefined ? { isPublic: updatePayload.isPublic } : {}),
      });
    } catch (error: any) {
      if (error?.code === "23505") {
        return res.status(409).json({ error: "That username is already taken." });
      }
      console.error("Update profile error", error);
      return res.status(500).json({ error: "Internal server error" });
    }
  };

  app.put("/api/profile", requireAuth, profileUpdateRateLimit, handleUpdateProfile);
  app.patch("/api/profile", requireAuth, profileUpdateRateLimit, handleUpdateProfile);

  app.patch("/api/profile/privacy", requireAuth, profileUpdateRateLimit, async (req, res) => {
    const userId = (req as AuthRequest).user!.uid;
    const { isPublic } = req.body ?? {};
    if (typeof isPublic !== "boolean") {
      return res.status(400).json({ error: "isPublic must be a boolean." });
    }
    try {
      const updated = await db
        .update(users)
        .set({ isPublic })
        .where(eq(users.id, userId))
        .returning({ isPublic: users.isPublic });
      if (updated.length === 0) {
        return res.status(404).json({ error: "User not found" });
      }
      return res.json({ success: true, isPublic: Boolean(updated[0].isPublic) });
    } catch (error) {
      console.error("Patch profile privacy error", error);
      return res.status(500).json({ error: "Internal server error" });
    }
  });

  app.get("/api/public/profile/:username", optionalAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");

    const rawUsername = String(req.params.username || "").trim().replace(/^@+/, "");
    if (!rawUsername) {
      return res.status(404).json({ error: "This profile is private or does not exist." });
    }

    try {
      const ownerRows = await db
        .select({
          id: users.id,
          name: users.name,
          username: users.username,
          bio: users.bio,
          avatarUrl: users.avatarUrl,
          isPublic: users.isPublic,
        })
        .from(users)
        .where(sql`LOWER(${users.username}) = LOWER(${rawUsername})`)
        .limit(1);

      const owner = ownerRows[0];
      if (!owner || !owner.isPublic || !owner.username) {
        return res.status(404).json({ error: "This profile is private or does not exist." });
      }

      const itemsResult = await db.execute(sql`
        SELECT
          m.id,
          m.title,
          m.year,
          m.genre,
          m.duration,
          m.synopsis,
          m.poster_url,
          m.rating,
          m.imdb_id,
          m.trailer_key,
          m.media_type,
          s.action,
          s.sentiment
        FROM swipes s
        JOIN movies m ON s.movie_id = m.id
        WHERE s.user_id = ${owner.id}
          AND s.action IN ('Watchlist', 'Watched')
        ORDER BY s.timestamp DESC
      `);

      const rawItems = (itemsResult.rows || itemsResult) as any[];
      const viewerId: string | null = (req as AuthRequest).user?.uid || null;
      const isOwner = Boolean(viewerId && viewerId === owner.id);

      const viewerActionMap = new Map<string, "Watched" | "Watchlist" | "Pass" | null>();
      const viewerSentimentMap = new Map<string, SwipeSentiment | null>();

      if (viewerId && !isOwner && rawItems.length > 0) {
        const movieIds = rawItems.map((row) => String(row.id));
        const viewerSwipes = await db
          .select({
            movieId: swipes.movieId,
            action: swipes.action,
            sentiment: swipes.sentiment,
          })
          .from(swipes)
          .where(and(eq(swipes.userId, viewerId), inArray(swipes.movieId, movieIds)));

        for (const vs of viewerSwipes) {
          const normalizedAction = normalizeSwipeAction(vs.action);
          viewerActionMap.set(vs.movieId, normalizedAction);
          viewerSentimentMap.set(
            vs.movieId,
            normalizedAction === "Watched" ? normalizeStoredSentiment(vs.sentiment) : null
          );
        }
      }

      let watchlistCount = 0;
      let watchedCount = 0;
      let lovedCount = 0;

      const items = rawItems.map((row) => {
        const id = String(row.id);
        const action = row.action === "Watched" ? "Watched" : "Watchlist";
        const sentiment = action === "Watched" ? normalizeStoredSentiment(row.sentiment) : null;
        if (action === "Watchlist") watchlistCount += 1;
        if (action === "Watched") {
          watchedCount += 1;
          if (sentiment === "loved") lovedCount += 1;
        }
        const genres =
          typeof row.genre === "string" && row.genre.trim() && row.genre.trim() !== "Unknown"
            ? row.genre
                .split(",")
                .map((g: string) => g.trim())
                .filter(Boolean)
            : [];
        const ratingNum = Number(row.rating);
        const overview =
          typeof row.synopsis === "string" && row.synopsis.trim()
            ? row.synopsis.trim()
            : "No synopsis available.";

        return {
          id,
          title: row.title,
          year: Number(row.year) || 0,
          poster: row.poster_url || null,
          poster_url: row.poster_url || null,
          rating: Number.isFinite(ratingNum) ? Number(ratingNum.toFixed(1)) : 0,
          overview,
          synopsis: overview,
          genres,
          genre: genres.join(", ") || "Unknown",
          duration: typeof row.duration === "string" ? row.duration : "",
          imdb_id: row.imdb_id || null,
          trailer_key: row.trailer_key || null,
          media_type:
            row.media_type === "tv" || id.startsWith("tv-") ? ("tv" as const) : ("movie" as const),
          action,
          sentiment,
          viewerAction: viewerActionMap.get(id) ?? null,
          viewerSentiment: viewerSentimentMap.get(id) ?? null,
        };
      });

      return res.json({
        profile: {
          displayName: owner.name || owner.username,
          username: owner.username,
          avatar: owner.avatarUrl || null,
          bio: owner.bio || null,
        },
        isOwner,
        counts: {
          watchlist: watchlistCount,
          watched: watchedCount,
          loved: lovedCount,
        },
        items,
      });
    } catch (error) {
      console.error("Get public profile error", error);
      return res.status(500).json({ error: "Internal server error" });
    }
  });

  type ChatMoviePayload = SearchTMDBMovie & {
    userAction: NormalizedSwipeAction;
    sentiment: SwipeSentiment | null;
  };

  const WATCHIT_MOVIES_MARKER_RE = /\n?<!--WATCHIT_MOVIES:([\s\S]*?)-->\s*/gi;
  const FENCED_MOVIES_JSON_TAG_RE = /```(?:json|xml|html)?\s*<movies_json>[\s\S]*?<\/movies_json>\s*```/gi;
  const MOVIES_JSON_TAG_RE = /<movies_json>([\s\S]*?)<\/movies_json>/gi;
  const FENCED_MALFORMED_MOVIES_TAG_RE = /```(?:json|xml|html)?\s*<\/?movies_json[\s\S]*$/i;
  const MALFORMED_MOVIES_TAG_RE = /<\/?movies_json[\s\S]*$/i;

  const stripHiddenChatMarkers = (text: string): string =>
    (text || "")
      .replace(WATCHIT_MOVIES_MARKER_RE, "")
      .replace(FENCED_MOVIES_JSON_TAG_RE, "")
      .replace(MOVIES_JSON_TAG_RE, "")
      .replace(FENCED_MALFORMED_MOVIES_TAG_RE, "")
      .replace(MALFORMED_MOVIES_TAG_RE, "")
      .trim();

  const normalizeStoredChatMovie = (raw: any): SearchTMDBMovie | null => {
    const id = raw?.id ?? raw?.movie_id;
    const title = typeof raw?.title === "string" ? raw.title.trim() : "";
    if (!id || !title) return null;

    const year =
      typeof raw?.year === "number"
        ? raw.year
        : typeof raw?.year === "string"
        ? parseInt(raw.year, 10) || 0
        : 0;
    const genresList: string[] = Array.isArray(raw?.genres)
      ? raw.genres.filter((g: any) => typeof g === "string" && g.trim().length > 0)
      : typeof raw?.genre === "string" && raw.genre.trim() && raw.genre !== "Unknown"
      ? raw.genre.split(",").map((g: string) => g.trim()).filter(Boolean)
      : [];
    const posterUrl = raw?.poster_url ?? raw?.poster ?? null;
    const overview =
      (typeof raw?.overview === "string" && raw.overview.trim()) ||
      (typeof raw?.synopsis === "string" && raw.synopsis.trim()) ||
      "No synopsis available.";
    const rating =
      typeof raw?.rating === "number" && Number.isFinite(raw.rating)
        ? parseFloat(raw.rating.toFixed(1))
        : 0;

    const idStr = String(id);
    const media_type: MediaType =
      raw?.media_type === "tv" || raw?.type === "tv" || idStr.startsWith("tv-")
        ? "tv"
        : "movie";

    return {
      id: idStr,
      title,
      year,
      genre: genresList.join(", ") || (typeof raw?.genre === "string" && raw.genre.trim() ? raw.genre.trim() : "Unknown"),
      genres: genresList,
      duration: typeof raw?.duration === "string" ? raw.duration : "",
      synopsis: overview,
      overview,
      poster_url: posterUrl,
      poster: posterUrl,
      rating,
      imdb_id: typeof raw?.imdb_id === "string" ? raw.imdb_id : null,
      trailer_key: typeof raw?.trailer_key === "string" ? raw.trailer_key : null,
      media_type,
    };
  };

  const extractMoviesTagFromLlmReply = (
    rawReply: string
  ): { cleanText: string; refs: ChatMovieRef[] } => {
    const refs: ChatMovieRef[] = [];
    const text = typeof rawReply === "string" ? rawReply : "";
    const parseRefType = (rawType: unknown): MediaType =>
      typeof rawType === "string" && rawType.trim().toLowerCase() === "tv" ? "tv" : "movie";

    // Backwards-safety: if a fallback model returned JSON { reply, recommendations }, unwrap cleanly
    const trimmed = text.trim();
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      try {
        const parsedObj = JSON.parse(trimmed);
        if (parsedObj && typeof parsedObj.reply === "string") {
          if (Array.isArray(parsedObj.recommendations)) {
            for (const rec of parsedObj.recommendations) {
              if (rec && typeof rec.title === "string" && rec.title.trim()) {
                const yr =
                  typeof rec.year === "number"
                    ? rec.year
                    : typeof rec.year === "string"
                    ? parseInt(rec.year, 10)
                    : undefined;
                refs.push({
                  title: rec.title.trim(),
                  ...(yr && Number.isInteger(yr) ? { year: yr } : {}),
                  type: parseRefType(rec.type ?? rec.media_type),
                });
              }
            }
          }
          return {
            cleanText: stripHiddenChatMarkers(parsedObj.reply),
            refs: refs.slice(0, 6),
          };
        }
      } catch (_) {}
    }

    const pushParsedItems = (rawBody: string) => {
      const cleanedBody = (rawBody || "")
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      if (!cleanedBody) return;

      const tryParse = (candidate: string): unknown | null => {
        try {
          return JSON.parse(candidate);
        } catch {
          // Tolerate trailing commas occasionally emitted by smaller LLMs
          try {
            return JSON.parse(candidate.replace(/,\s*([\]}])/g, "$1"));
          } catch {
            return null;
          }
        }
      };

      let parsed = tryParse(cleanedBody);
      if (parsed === null) {
        const bracketMatch = cleanedBody.match(/\[[\s\S]*\]/);
        if (bracketMatch) {
          parsed = tryParse(bracketMatch[0]);
        }
      }
      if (!parsed) return;

      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray((parsed as any).movies)
        ? (parsed as any).movies
        : Array.isArray((parsed as any).recommendations)
        ? (parsed as any).recommendations
        : [];

      for (const item of list) {
        if (item && typeof item.title === "string" && item.title.trim()) {
          const yr =
            typeof item.year === "number"
              ? item.year
              : typeof item.year === "string"
              ? parseInt(item.year, 10)
              : undefined;
          refs.push({
            title: item.title.trim(),
            ...(yr && Number.isInteger(yr) ? { year: yr } : {}),
            type: parseRefType(item.type ?? item.media_type),
          });
        }
      }
    };

    let match: RegExpExecArray | null;
    const tagRe = new RegExp(MOVIES_JSON_TAG_RE.source, "gi");
    while ((match = tagRe.exec(text)) !== null) {
      pushParsedItems(match[1] || "");
    }

    // Fallback: handle unclosed <movies_json>[...] tail if closing tag was omitted
    if (refs.length === 0) {
      const unclosedMatch = text.match(/<movies_json>([\s\S]*)$/i);
      if (unclosedMatch && unclosedMatch[1]) {
        pushParsedItems(unclosedMatch[1]);
      }
    }

    return {
      cleanText: stripHiddenChatMarkers(text),
      refs: refs.slice(0, 6),
    };
  };

  const serializeMessageWithMovies = (cleanText: string, movieList: SearchTMDBMovie[]): string => {
    if (!movieList || movieList.length === 0) return cleanText;
    // Escape any literal "-->" so overview text can never prematurely terminate the HTML comment marker
    const safeJson = JSON.stringify(movieList).replace(/-->/g, "--\\u003e");
    return `${cleanText}\n<!--WATCHIT_MOVIES:${safeJson}-->`;
  };

  const unpackStoredChatMessage = (
    rawContent: string
  ): { cleanText: string; movies: SearchTMDBMovie[] } => {
    const content = typeof rawContent === "string" ? rawContent : "";
    const parsedMovies: SearchTMDBMovie[] = [];

    // Check for new hidden <!--WATCHIT_MOVIES:[...]--> marker
    const markerRe = new RegExp(WATCHIT_MOVIES_MARKER_RE.source, "gi");
    let match: RegExpExecArray | null;
    while ((match = markerRe.exec(content)) !== null) {
      const jsonStr = (match[1] || "").trim();
      if (!jsonStr) continue;
      try {
        const arr = JSON.parse(jsonStr);
        if (Array.isArray(arr)) {
          for (const item of arr) {
            const normalized = normalizeStoredChatMovie(item);
            if (normalized) parsedMovies.push(normalized);
          }
        }
      } catch (_) {}
    }

    if (parsedMovies.length > 0 || /<!--WATCHIT_MOVIES:/i.test(content)) {
      return {
        cleanText: stripHiddenChatMarkers(content),
        movies: parsedMovies,
      };
    }

    // Legacy compatibility: unwrap historical JSON { reply, recommendations } messages cleanly
    const trimmed = content.trim();
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      try {
        const legacy = JSON.parse(trimmed);
        if (legacy && typeof legacy.reply === "string") {
          const legacyMovies: SearchTMDBMovie[] = [];
          if (Array.isArray(legacy.recommendations)) {
            for (const rec of legacy.recommendations) {
              const normalized = normalizeStoredChatMovie(rec);
              if (normalized) legacyMovies.push(normalized);
            }
          }
          return {
            cleanText: stripHiddenChatMarkers(legacy.reply),
            movies: legacyMovies,
          };
        }
      } catch (_) {}
    }

    return {
      cleanText: stripHiddenChatMarkers(content),
      movies: [],
    };
  };

  const hydrateMoviesWithUserSwipes = async (
    userId: string,
    movieLists: SearchTMDBMovie[][]
  ): Promise<ChatMoviePayload[][]> => {
    const allIds = Array.from(
      new Set(movieLists.flatMap((list) => list.map((m) => m.id)).filter(Boolean))
    );
    if (allIds.length === 0) {
      return movieLists.map(() => []);
    }

    const [userSwipes, storedMovies] = await Promise.all([
      db
        .select({ movieId: swipes.movieId, action: swipes.action, sentiment: swipes.sentiment })
        .from(swipes)
        .where(and(eq(swipes.userId, userId), inArray(swipes.movieId, allIds))),
      db
        .select({
          id: movies.id,
          duration: movies.duration,
          imdbId: movies.imdbId,
          trailerKey: movies.trailerKey,
          mediaType: movies.mediaType,
        })
        .from(movies)
        .where(inArray(movies.id, allIds)),
    ]);

    const actionById = new Map<string, NormalizedSwipeAction>();
    const sentimentById = new Map<string, SwipeSentiment | null>();
    for (const row of userSwipes) {
      actionById.set(row.movieId, normalizeSwipeAction(row.action));
      sentimentById.set(
        row.movieId,
        row.action === "Watched" ? normalizeStoredSentiment(row.sentiment) : null
      );
    }
    const storedById = new Map(storedMovies.map((m) => [m.id, m]));

    return movieLists.map((list) =>
      list.map((m) => {
        const stored = storedById.get(m.id);
        const resolvedMediaType: MediaType =
          m.media_type === "tv" || stored?.mediaType === "tv" || String(m.id).startsWith("tv-")
            ? "tv"
            : "movie";
        return {
          ...m,
          media_type: resolvedMediaType,
          duration: stored?.duration || m.duration,
          imdb_id: stored?.imdbId || m.imdb_id,
          trailer_key: stored?.trailerKey || m.trailer_key,
          userAction: actionById.get(m.id) ?? null,
          sentiment: sentimentById.get(m.id) ?? null,
        };
      })
    );
  };

  app.get("/api/conversations", requireAuth, async (req, res) => {
    const userId = (req as AuthRequest).user!.uid;
    try {
      const convos = await db.select().from(conversations).where(eq(conversations.userId, userId)).orderBy(desc(conversations.updatedAt));
      const cleanConvos = convos.map((c) => ({
        ...c,
        title: c.title ? stripHiddenChatMarkers(c.title) : c.title,
      }));
      res.json(cleanConvos);
    } catch (error) {
      console.error("Get conversations error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  app.get("/api/conversations/:id", requireAuth, async (req, res) => {
    const { id } = req.params;
    const userId = (req as AuthRequest).user!.uid;
    try {
      const convo = (await db.select().from(conversations).where(and(eq(conversations.id, id), eq(conversations.userId, userId)))).at(0);
      if (!convo) return res.status(404).json({ error: "Not found" });
      const msgs = await db.select().from(messages).where(eq(messages.conversationId, id)).orderBy(messages.timestamp);

      const unpacked = msgs.map((m) => {
        if (m.role !== "ai") {
          return { msg: m, cleanText: m.content || "", movies: [] as SearchTMDBMovie[] };
        }
        const { cleanText, movies: extractedMovies } = unpackStoredChatMessage(m.content || "");
        return { msg: m, cleanText, movies: extractedMovies };
      });

      const hydratedLists = await hydrateMoviesWithUserSwipes(
        userId,
        unpacked.map((u) => u.movies)
      );

      const cleanMessages = unpacked.map((u, idx) => ({
        ...u.msg,
        content: u.cleanText,
        movies: hydratedLists[idx] || [],
      }));

      res.json({
        conversation: {
          ...convo,
          title: convo.title ? stripHiddenChatMarkers(convo.title) : convo.title,
        },
        messages: cleanMessages,
      });
    } catch (error) {
      console.error("Get conversation error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  const handleDeleteChatSession = async (req: express.Request, res: express.Response) => {
    const chatId = (req.params.chatId || req.params.id)?.trim();
    const user = (req as AuthRequest).user;
    const userId = user?.uid || user?.id || user?.sub;

    if (!userId) {
      return res.status(401).json({ error: "Unauthorized: Missing user identity" });
    }

    if (!chatId) {
      return res.status(400).json({ error: "chatId parameter is required" });
    }

    try {
      // 1. Verify the chat session exists and belongs to the authenticated user
      const convo = (
        await db
          .select()
          .from(conversations)
          .where(and(eq(conversations.id, chatId), eq(conversations.userId, userId)))
      ).at(0);

      if (!convo) {
        const anyConvo = (
          await db
            .select({ id: conversations.id })
            .from(conversations)
            .where(eq(conversations.id, chatId))
        ).at(0);

        if (!anyConvo) {
          return res.status(404).json({ error: "Chat session not found" });
        }
        return res.status(403).json({ error: "Forbidden: You do not have permission to delete this chat session" });
      }

      // 2. Explicitly delete all child messages first to satisfy foreign key constraints
      await db
        .delete(messages)
        .where(eq(messages.conversationId, chatId));

      // 3. Delete the parent conversation session
      await db
        .delete(conversations)
        .where(and(eq(conversations.id, chatId), eq(conversations.userId, userId)));

      return res.json({ success: true, message: "Chat deleted successfully" });
    } catch (error: any) {
      console.error("[DELETE /api/chat/:chatId] Error deleting chat session:", error);
      return res.status(500).json({
        error: "Internal server error: Failed to delete chat session",
      });
    }
  };

  app.delete("/api/chat/:chatId", requireAuth, handleDeleteChatSession);
  app.delete("/api/conversations/:chatId", requireAuth, handleDeleteChatSession);

  app.post("/api/chat", requireAuth, async (req, res) => {
    const { query, conversationId } = req.body;
    const userId = (req as AuthRequest).user!.uid;
    
    if (!query) {
      return res.status(400).json({ error: "Query parameter is required" });
    }

    try {
      const user = (await db.select({ tasteDna: users.tasteDna }).from(users).where(eq(users.id, userId))).at(0) as any;
      const historyResult = await db.execute(sql`
        SELECT m.id, m.title, m.year, m.media_type, s.action, s.sentiment
        FROM movies m
        JOIN swipes s ON m.id = s.movie_id
        WHERE s.user_id = ${userId}
          AND s.action IN ('Watched', 'Watchlist', 'Not Interested')
        ORDER BY s.timestamp DESC
      `);
      const history = (historyResult.rows || historyResult) as any[];
      
      const fmtTitle = (h: any, suffix = "") => {
        const isTv = h.media_type === "tv" || String(h.id || "").startsWith("tv-");
        return `${h.title}${Number(h.year) > 0 ? ` (${h.year})` : ""}${isTv ? " [TV]" : ""}${suffix}`;
      };
      const lovedTitles = history
        .filter((h) => h.action === "Watched" && normalizeStoredSentiment(h.sentiment) === "loved")
        .slice(0, 60)
        .map((h) => fmtTitle(h));
      const dislikedTitles = history
        .filter((h) => h.action === "Watched" && normalizeStoredSentiment(h.sentiment) === "disliked")
        .slice(0, 40)
        .map((h) => fmtTitle(h));
      const neutralWatchedTitles = history
        .filter((h) => {
          if (h.action !== "Watched") return false;
          const s = normalizeStoredSentiment(h.sentiment);
          return s === null || s === "meh";
        })
        .slice(0, 150)
        .map((h) => fmtTitle(h, normalizeStoredSentiment(h.sentiment) === "meh" ? " [Meh]" : ""));
      const watchlistTitles = history
        .filter((h) => h.action === "Watchlist")
        .slice(0, 60)
        .map((h) => fmtTitle(h));
      const notInterestedTitles = history
        .filter((h) => h.action === "Not Interested")
        .slice(0, 40)
        .map((h) => fmtTitle(h));

      const historyStr = [
        `- Loved (strong positive signal — recommend more films/shows with similar tone, craft, and themes; do not re-recommend): ${lovedTitles.length ? lovedTitles.join(", ") : "None yet"}`,
        `- Disliked (strong negative signal — actively avoid similar tone, pacing, or tropes; do not re-recommend): ${dislikedTitles.length ? dislikedTitles.join(", ") : "None yet"}`,
        `- Watched (Neutral / Unrated / Meh — already seen; do not re-recommend): ${neutralWatchedTitles.length ? neutralWatchedTitles.join(", ") : "None yet"}`,
        `- Watchlist (already queued — mild positive taste signal; do not re-recommend): ${watchlistTitles.length ? watchlistTitles.join(", ") : "None yet"}`,
        ...(notInterestedTitles.length
          ? [`- Not Interested (explicitly skipped — do not recommend): ${notInterestedTitles.join(", ")}`]
          : []),
      ].join("\n");
      
      let convId = conversationId;
      if (!convId) {
        convId = randomUUID();
        const title = query.length > 30 ? query.substring(0, 30) + '...' : query;
        await db.insert(conversations).values({ id: convId, userId, title });
      } else {
        await db.execute(sql`UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ${convId}`);
      }

      await db.insert(messages).values({ id: randomUUID(), conversationId: convId, role: 'user', content: query });

      const chatHistoryResult = await db.execute(sql`SELECT role, content FROM messages WHERE conversation_id = ${convId} ORDER BY timestamp ASC LIMIT 20`);
      const chatHistory = (chatHistoryResult.rows || chatHistoryResult) as any[];
      const chatHistoryStr = chatHistory
        .map((m) => {
          const clean = m.role === "ai" ? unpackStoredChatMessage(m.content || "").cleanText : (m.content || "");
          return `${m.role === "user" ? "User" : "Assistant"}: ${clean}`;
        })
        .join("\n\n");

      const rawLlmReply = await getRecommendations(user?.tasteDna || "", historyStr, query, chatHistoryStr);
      const { cleanText, refs } = extractMoviesTagFromLlmReply(rawLlmReply);

      const enrichedMovies = refs.length > 0 ? await enrichChatMovies(refs) : [];
      const [hydratedMovies] = await hydrateMoviesWithUserSwipes(userId, [enrichedMovies]);

      const storedContent = serializeMessageWithMovies(cleanText, enrichedMovies);
      await db.insert(messages).values({
        id: randomUUID(),
        conversationId: convId,
        role: "ai",
        content: storedContent,
      });

      res.json({
        response: cleanText,
        movies: hydratedMovies || [],
        conversationId: convId,
      });
    } catch (error) {
      console.error("Chat endpoint error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // ─── Collaborative "Movie Night" Room APIs ────────────────────────────────
  const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const ROOM_VALID_DECADES = new Set<DiscoverDecade>([
    "2020s",
    "2010s",
    "2000s",
    "1990s",
    "1980s",
    "1970s",
    "classic",
  ]);
  const ROOM_DECADE_ALIASES: Record<string, DiscoverDecade> = {
    "90s": "1990s",
    "80s": "1980s",
    "70s": "1970s",
  };

  const generateRoomCode = (): string => {
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += ROOM_CODE_ALPHABET[randomInt(0, ROOM_CODE_ALPHABET.length)];
    }
    return code;
  };

  const sanitizeRoomCode = (raw: unknown): string =>
    typeof raw === "string" ? raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "") : "";

  const matchesEraYear = (year: number, era?: DiscoverDecade): boolean => {
    if (!era) return true;
    if (!Number.isFinite(year) || year <= 0) return false;
    switch (era) {
      case "2020s":
        return year >= 2020 && year <= 2029;
      case "2010s":
        return year >= 2010 && year <= 2019;
      case "2000s":
        return year >= 2000 && year <= 2009;
      case "1990s":
        return year >= 1990 && year <= 1999;
      case "1980s":
        return year >= 1980 && year <= 1989;
      case "1970s":
        return year >= 1970 && year <= 1979;
      case "classic":
        return year <= 1969;
      default:
        return true;
    }
  };

  const normalizeRoomDeckItem = (raw: any): RoomDeckMovie | null => {
    if (!raw || !raw.id || !raw.title) return null;
    const posterUrl =
      typeof raw.poster_url === "string" && raw.poster_url.trim()
        ? raw.poster_url.trim()
        : typeof raw.poster === "string" && raw.poster.trim()
        ? raw.poster.trim()
        : "";
    if (!posterUrl || !posterUrl.startsWith("http")) return null;

    const idStr = String(raw.id).trim();
    const mediaType: MediaType =
      raw.media_type === "tv" || idStr.startsWith("tv-") ? "tv" : "movie";
    const genresList: string[] = Array.isArray(raw.genres)
      ? raw.genres.filter((g: any) => typeof g === "string" && g.trim().length > 0)
      : typeof raw.genre === "string" && raw.genre.trim() && raw.genre.trim() !== "Unknown"
      ? raw.genre.split(",").map((g: string) => g.trim()).filter(Boolean)
      : [];
    const overview =
      (typeof raw.overview === "string" && raw.overview.trim()) ||
      (typeof raw.synopsis === "string" && raw.synopsis.trim()) ||
      "No synopsis available.";
    const ratingNum = Number(raw.rating);

    return {
      id: idStr,
      title: String(raw.title).trim(),
      year: Number(raw.year) || 0,
      genre: genresList.join(", ") || "Unknown",
      genres: genresList,
      duration: typeof raw.duration === "string" ? raw.duration : "",
      synopsis: overview,
      overview,
      poster_url: posterUrl,
      poster: posterUrl,
      rating: Number.isFinite(ratingNum) ? parseFloat(ratingNum.toFixed(1)) : 0,
      imdb_id: typeof raw.imdb_id === "string" && raw.imdb_id.trim() ? raw.imdb_id.trim() : null,
      trailer_key:
        typeof raw.trailer_key === "string" && raw.trailer_key.trim()
          ? raw.trailer_key.trim()
          : null,
      media_type: mediaType,
    };
  };

  const parseRoomDeckJson = (deckJson: string): RoomDeckMovie[] => {
    try {
      const parsed = JSON.parse(deckJson);
      if (!Array.isArray(parsed)) return [];
      const out: RoomDeckMovie[] = [];
      const seen = new Set<string>();
      for (const item of parsed) {
        const normalized = normalizeRoomDeckItem(item);
        if (!normalized || seen.has(normalized.id)) continue;
        seen.add(normalized.id);
        out.push(normalized);
      }
      return out;
    } catch {
      return [];
    }
  };

  const interleaveRoomDeck = (
    watchlistItems: RoomDeckMovie[],
    discoveredItems: RoomDeckMovie[],
    maxSize = 30
  ): RoomDeckMovie[] => {
    const result: RoomDeckMovie[] = [];
    const seen = new Set<string>();
    let wIdx = 0;
    let dIdx = 0;

    const pushUnique = (item: RoomDeckMovie | undefined) => {
      if (!item || seen.has(item.id) || result.length >= maxSize) return;
      seen.add(item.id);
      result.push(item);
    };

    while (
      result.length < maxSize &&
      (wIdx < watchlistItems.length || dIdx < discoveredItems.length)
    ) {
      if (wIdx < watchlistItems.length) {
        pushUnique(watchlistItems[wIdx++]);
      }
      if (dIdx < discoveredItems.length) {
        pushUnique(discoveredItems[dIdx++]);
      }
      if (dIdx < discoveredItems.length) {
        pushUnique(discoveredItems[dIdx++]);
      }
    }

    return result;
  };

  interface RoomParticipantDto {
    id: string;
    name: string;
    username: string | null;
    avatarUrl: string | null;
  }

  interface RoomMatchDto {
    movieId: string;
    movie: RoomDeckMovie;
    matchedAt: string;
    yesUserIds: string[];
  }

  const findActiveRoomByCode = async (code: string) => {
    const res = await db
      .select()
      .from(movieNightRooms)
      .where(and(sql`UPPER(${movieNightRooms.code}) = ${code}`, eq(movieNightRooms.status, "active")))
      .limit(1);
    return res[0] ?? null;
  };

  const buildRoomStatePayload = async (
    room: typeof movieNightRooms.$inferSelect,
    userId: string,
    compact: boolean
  ) => {
    const deck = parseRoomDeckJson(room.deckJson);
    const deckById = new Map(deck.map((m) => [m.id, m]));

    const [participantsResult, votesResult] = await Promise.all([
      db.execute(sql`
        SELECT u.id, u.name, u.username, u.avatar_url, rp.joined_at
        FROM room_participants rp
        JOIN users u ON rp.user_id = u.id
        WHERE rp.room_id = ${room.id}
        ORDER BY rp.joined_at ASC
      `),
      db.execute(sql`
        SELECT user_id, movie_id, vote, voted_at
        FROM room_votes
        WHERE room_id = ${room.id}
      `),
    ]);

    const participantRows = (participantsResult.rows || participantsResult) as any[];
    const voteRows = (votesResult.rows || votesResult) as any[];

    const participants: RoomParticipantDto[] = participantRows.map((row) => ({
      id: String(row.id),
      name: String(row.name || row.username || "Guest").trim() || "Guest",
      username: typeof row.username === "string" && row.username.trim() ? row.username.trim() : null,
      avatarUrl:
        typeof row.avatar_url === "string" && row.avatar_url.trim() ? row.avatar_url.trim() : null,
    }));

    const participantIdSet = new Set(participants.map((p) => p.id));
    const myVotes: Record<string, "yes" | "no"> = {};
    const voteCounts: Record<string, number> = {};
    for (const p of participants) {
      voteCounts[p.id] = 0;
    }

    const yesVotesByMovie = new Map<string, { users: Set<string>; latestAtMs: number }>();

    for (const row of voteRows) {
      const uid = String(row.user_id);
      const mid = String(row.movie_id);
      const voteVal = row.vote === "yes" ? "yes" : row.vote === "no" ? "no" : null;
      if (!voteVal) continue;

      if (uid === userId) {
        myVotes[mid] = voteVal;
      }

      if (!participantIdSet.has(uid)) continue;
      voteCounts[uid] = (voteCounts[uid] ?? 0) + 1;

      if (voteVal === "yes") {
        const votedMs = row.voted_at ? new Date(row.voted_at).getTime() : Date.now();
        const safeMs = Number.isFinite(votedMs) ? votedMs : Date.now();
        const entry = yesVotesByMovie.get(mid) ?? { users: new Set<string>(), latestAtMs: 0 };
        entry.users.add(uid);
        if (safeMs > entry.latestAtMs) {
          entry.latestAtMs = safeMs;
        }
        yesVotesByMovie.set(mid, entry);
      }
    }

    const matches: RoomMatchDto[] = [];
    if (participants.length >= 2) {
      for (const [movieId, entry] of yesVotesByMovie.entries()) {
        if (entry.users.size === participants.length) {
          const movie = deckById.get(movieId);
          if (!movie) continue;
          matches.push({
            movieId,
            movie,
            matchedAt: new Date(entry.latestAtMs || Date.now()).toISOString(),
            yesUserIds: participants.map((p) => p.id),
          });
        }
      }
      matches.sort((a, b) => new Date(b.matchedAt).getTime() - new Date(a.matchedAt).getTime());
    }

    return {
      room: {
        id: room.id,
        code: room.code,
        hostId: room.hostId,
        mediaType: (room.mediaType === "tv" ? "tv" : "movie") as MediaType,
        status: room.status,
        createdAt:
          room.createdAt instanceof Date
            ? room.createdAt.toISOString()
            : new Date(room.createdAt).toISOString(),
      },
      participants,
      ...(compact ? {} : { deck }),
      myVotes,
      matches,
      voteCounts,
    };
  };

  app.post("/api/rooms", requireAuth, roomCreateRateLimit, async (req, res) => {
    const userId = (req as AuthRequest).user!.uid;
    const body = req.body ?? {};
    if (typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: "Invalid request payload." });
    }
    if (body.mediaType !== undefined && body.mediaType !== "movie" && body.mediaType !== "tv") {
      return res.status(400).json({ error: "mediaType must be 'movie' or 'tv'." });
    }
    if (body.genres !== undefined && (!Array.isArray(body.genres) || body.genres.length > 20)) {
      return res.status(400).json({ error: "genres must be an array of up to 20 genre IDs." });
    }
    const mediaType: MediaType = body.mediaType === "tv" ? "tv" : "movie";
    const genreMap = mediaType === "tv" ? TV_GENRES : GENRES;

    const genres: number[] = Array.isArray(body.genres)
      ? Array.from(
          new Set<number>(
            body.genres
              .map((g: unknown) => Number(g))
              .filter((id: number) => Number.isInteger(id) && Boolean(genreMap[id]))
          )
        )
      : [];

    const rawEra =
      typeof body.era === "string"
        ? body.era.trim().toLowerCase()
        : typeof body.decade === "string"
        ? body.decade.trim().toLowerCase()
        : "";
    const normalizedEra = ROOM_DECADE_ALIASES[rawEra] ?? rawEra;
    const era = ROOM_VALID_DECADES.has(normalizedEra as DiscoverDecade)
      ? (normalizedEra as DiscoverDecade)
      : undefined;

    const hasMinRatingInput =
      body.minRating !== undefined && body.minRating !== null && body.minRating !== "";
    const parsedMinRating =
      typeof body.minRating === "number"
        ? body.minRating
        : typeof body.minRating === "string"
        ? parseFloat(body.minRating)
        : NaN;
    if (hasMinRatingInput && (!Number.isFinite(parsedMinRating) || parsedMinRating < 0 || parsedMinRating > 10)) {
      return res.status(400).json({ error: "minRating must be a number between 0 and 10." });
    }
    const minRating =
      Number.isFinite(parsedMinRating) && parsedMinRating > 0 && parsedMinRating <= 10
        ? parsedMinRating
        : undefined;

    const includeWatchlist = Boolean(body.includeWatchlist);
    const TARGET_DECK_SIZE = 28;

    try {
      let watchlistItems: RoomDeckMovie[] = [];
      const excludeIds = new Set<string>();

      if (includeWatchlist) {
        const wlResult = await db.execute(sql`
          SELECT
            m.id,
            m.title,
            m.year,
            m.genre,
            m.duration,
            m.synopsis,
            m.poster_url,
            m.rating,
            m.imdb_id,
            m.trailer_key,
            m.media_type
          FROM swipes s
          JOIN movies m ON s.movie_id = m.id
          WHERE s.user_id = ${userId}
            AND s.action = 'Watchlist'
            AND m.media_type = ${mediaType}
            AND m.poster_url IS NOT NULL
            AND m.poster_url != ''
            AND m.poster_url LIKE 'http%'
          ORDER BY s.timestamp DESC
          LIMIT 60
        `);
        const wlRows = (wlResult.rows || wlResult) as any[];
        const selectedGenreNames = new Set(
          genres.map((gid) => genreMap[gid]?.toLowerCase()).filter(Boolean)
        );

        for (const row of wlRows) {
          if (watchlistItems.length >= 10) break;
          const normalized = normalizeRoomDeckItem(row);
          if (!normalized || excludeIds.has(normalized.id)) continue;

          if (era && !matchesEraYear(normalized.year, era)) continue;
          if (minRating !== undefined && normalized.rating < minRating) continue;
          if (selectedGenreNames.size > 0) {
            const itemGenresLower = normalized.genres.map((g) => g.toLowerCase());
            const hasGenreMatch = itemGenresLower.some((g) => selectedGenreNames.has(g));
            if (!hasGenreMatch) continue;
          }

          excludeIds.add(normalized.id);
          watchlistItems.push(normalized);
        }
      }

      const discoverTarget = Math.max(TARGET_DECK_SIZE - watchlistItems.length, 18);
      const discoveredItems = await fetchRoomDiscoverDeck(
        mediaType,
        {
          ...(genres.length > 0 ? { genres } : {}),
          ...(era ? { decade: era } : {}),
          ...(minRating !== undefined ? { minRating } : {}),
        },
        discoverTarget,
        excludeIds
      );

      const deck = includeWatchlist
        ? interleaveRoomDeck(watchlistItems, discoveredItems, 30)
        : discoveredItems.slice(0, 30);

      if (deck.length === 0) {
        return res.status(400).json({
          error: "No titles matched those filters. Try widening your genres or era.",
        });
      }

      const filtersPayload =
        genres.length > 0 || era || minRating !== undefined || includeWatchlist
          ? JSON.stringify({
              ...(genres.length > 0 ? { genres } : {}),
              ...(era ? { era } : {}),
              ...(minRating !== undefined ? { minRating } : {}),
              includeWatchlist,
            })
          : null;

      const roomId = randomUUID();
      const createdAt = new Date();
      let code = "";
      let inserted = false;

      for (let attempt = 0; attempt < 8; attempt++) {
        code = generateRoomCode();
        try {
          await db.insert(movieNightRooms).values({
            id: roomId,
            code,
            hostId: userId,
            mediaType,
            filtersJson: filtersPayload,
            deckJson: JSON.stringify(deck),
            status: "active",
            createdAt,
          });
          inserted = true;
          break;
        } catch (err: any) {
          if (err?.code === "23505" || err?.cause?.code === "23505") {
            continue;
          }
          throw err;
        }
      }

      if (!inserted || !code) {
        return res.status(500).json({ error: "Could not allocate a unique room code. Please retry." });
      }

      await db
        .insert(roomParticipants)
        .values({ roomId, userId, joinedAt: createdAt })
        .onConflictDoNothing();

      const hostRow = (
        await db
          .select({
            id: users.id,
            name: users.name,
            username: users.username,
            avatarUrl: users.avatarUrl,
          })
          .from(users)
          .where(eq(users.id, userId))
          .limit(1)
      )[0];

      const participants: RoomParticipantDto[] = [
        {
          id: userId,
          name: String(hostRow?.name || hostRow?.username || "Host").trim() || "Host",
          username: hostRow?.username || null,
          avatarUrl: hostRow?.avatarUrl || null,
        },
      ];

      return res.status(201).json({
        code,
        roomId,
        mediaType,
        room: {
          id: roomId,
          code,
          hostId: userId,
          mediaType,
          status: "active",
          createdAt: createdAt.toISOString(),
        },
        deck,
        participants,
        myVotes: {},
        matches: [],
        voteCounts: { [userId]: 0 },
      });
    } catch (error) {
      console.error("Create room error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      return res.status(500).json({ error: "Internal server error" });
    }
  });

  app.post("/api/rooms/:code/join", requireAuth, async (req, res) => {
    const userId = (req as AuthRequest).user!.uid;
    const code = sanitizeRoomCode(req.params.code);
    if (!code) {
      return res.status(404).json({ error: "Room not found or no longer active." });
    }

    try {
      const room = await findActiveRoomByCode(code);
      if (!room) {
        return res.status(404).json({ error: "Room not found or no longer active." });
      }

      await db
        .insert(roomParticipants)
        .values({ roomId: room.id, userId, joinedAt: new Date() })
        .onConflictDoNothing();

      const payload = await buildRoomStatePayload(room, userId, false);
      return res.json(payload);
    } catch (error) {
      console.error("Join room error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      return res.status(500).json({ error: "Internal server error" });
    }
  });

  app.get("/api/rooms/:code/state", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");

    const userId = (req as AuthRequest).user!.uid;
    const code = sanitizeRoomCode(req.params.code);
    if (!code) {
      return res.status(404).json({ error: "Room not found or no longer active." });
    }

    const compact = req.query.compact === "1" || req.query.compact === "true";

    try {
      const room = await findActiveRoomByCode(code);
      if (!room) {
        return res.status(404).json({ error: "Room not found or no longer active." });
      }

      await db
        .insert(roomParticipants)
        .values({ roomId: room.id, userId, joinedAt: new Date() })
        .onConflictDoNothing();

      const payload = await buildRoomStatePayload(room, userId, compact);
      return res.json(payload);
    } catch (error) {
      console.error("Get room state error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      return res.status(500).json({ error: "Internal server error" });
    }
  });

  app.post("/api/rooms/:code/vote", requireAuth, async (req, res) => {
    const userId = (req as AuthRequest).user!.uid;
    const code = sanitizeRoomCode(req.params.code);
    const normalizedMovieId =
      typeof req.body?.movieId === "string" ? req.body.movieId.trim() : "";
    const vote = req.body?.vote === "yes" ? "yes" : req.body?.vote === "no" ? "no" : null;

    if (!code) {
      return res.status(404).json({ error: "Room not found or no longer active." });
    }
    if (!normalizedMovieId || !vote) {
      return res.status(400).json({ error: "movieId and vote ('yes' | 'no') are required." });
    }

    try {
      const room = await findActiveRoomByCode(code);
      if (!room) {
        return res.status(404).json({ error: "Room not found or no longer active." });
      }

      await db
        .insert(roomParticipants)
        .values({ roomId: room.id, userId, joinedAt: new Date() })
        .onConflictDoNothing();

      const now = new Date();
      await db
        .insert(roomVotes)
        .values({
          roomId: room.id,
          userId,
          movieId: normalizedMovieId,
          vote,
          votedAt: now,
        })
        .onConflictDoUpdate({
          target: [roomVotes.roomId, roomVotes.userId, roomVotes.movieId],
          set: { vote, votedAt: now },
        });

      const state = await buildRoomStatePayload(room, userId, true);
      const matchedEntry =
        vote === "yes" ? state.matches.find((m) => m.movieId === normalizedMovieId) : undefined;

      return res.json({
        success: true,
        isMatch: Boolean(matchedEntry),
        ...(matchedEntry ? { matchedMovie: matchedEntry.movie } : {}),
        matches: state.matches,
        voteCounts: state.voteCounts,
      });
    } catch (error) {
      console.error("Room vote error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      return res.status(500).json({ error: "Internal server error" });
    }
  });

  app.post("/api/rooms/:code/leave", requireAuth, async (req, res) => {
    const userId = (req as AuthRequest).user!.uid;
    const code = sanitizeRoomCode(req.params.code);
    if (!code) {
      return res.status(404).json({ error: "Room not found" });
    }

    try {
      const room = (
        await db
          .select({ id: movieNightRooms.id, status: movieNightRooms.status })
          .from(movieNightRooms)
          .where(sql`UPPER(${movieNightRooms.code}) = ${code}`)
          .limit(1)
      )[0];

      if (!room) {
        return res.status(404).json({ error: "Room not found" });
      }

      await db
        .delete(roomParticipants)
        .where(and(eq(roomParticipants.roomId, room.id), eq(roomParticipants.userId, userId)));

      const countRes = await db.execute(sql`
        SELECT COUNT(*)::int AS remaining
        FROM room_participants
        WHERE room_id = ${room.id}
      `);
      const remaining = Number(((countRes.rows || countRes)[0] as any)?.remaining ?? 0);

      if (remaining === 0 && room.status !== "closed") {
        await db
          .update(movieNightRooms)
          .set({ status: "closed" })
          .where(eq(movieNightRooms.id, room.id));
      }

      return res.json({ success: true, closed: remaining === 0 });
    } catch (error) {
      console.error("Leave room error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      return res.status(500).json({ error: "Internal server error" });
    }
  });

  return app;
}

export const app = createApp();
export default app;

// ─── Local development entrypoint ────────────────────────────────────────────
// Only runs when executed directly (not imported by Vercel's serverless runtime)
if (!process.env.VERCEL) {
  async function startLocalServer() {
    const { createServer: createViteServer } = await import("vite");
    const portRaw = process.env.PORT ?? "3000";
    const PORT = Number(portRaw);

    if (!Number.isInteger(PORT) || PORT <= 0) {
      throw new Error("PORT must be a positive integer.");
    }

    if (process.env.NODE_ENV !== "production") {
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
    } else {
      const { default: path } = await import("path");
      const distPath = path.join(process.cwd(), "dist");
      const { default: express } = await import("express");
      app.use(express.static(distPath, {
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (base === "sw.js" || base === "registerSW.js") {
            res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
          } else if (base === "manifest.webmanifest") {
            res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
            res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
          }
        },
      }));
      app.get("*", (req, res) => {
        // Never let the SPA catch-all swallow API routes or static crawler / PWA assets.
        if (req.path.startsWith("/api/") || /^\/(sw\.js|registerSW\.js|manifest\.webmanifest|workbox-[^/]+\.js|robots\.txt|sitemap\.xml|llms\.txt)$/.test(req.path)) {
          return res.status(404).end();
        }
        res.sendFile(path.join(distPath, "index.html"));
      });
    }

    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  }
  startLocalServer().catch(console.error);
}
