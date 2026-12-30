import { fetchWithUser } from "./api";
import { getMediaType, type MediaType } from "./media";

export const GUEST_STORE_KEY = "watchit:guest_swipes:v1";

export type GuestSwipeAction = "Watched" | "Watchlist" | "Pass" | "Not Interested";
export type GuestSentiment = "loved" | "meh" | "disliked";

export interface GuestMovieMetadata {
  id: string;
  title: string;
  year: number;
  genre: string;
  duration: string;
  synopsis: string;
  poster_url: string | null;
  rating: number;
  imdb_id: string | null;
  trailer_key: string | null;
  media_type: MediaType;
}

export interface GuestSwipeEntry {
  movieId: string;
  action: GuestSwipeAction;
  sentiment: GuestSentiment | null;
  timestamp: string;
  movie: GuestMovieMetadata;
}

interface GuestStoreSchema {
  version: 1;
  swipes: Record<string, GuestSwipeEntry>;
}

const VALID_ACTIONS = new Set<GuestSwipeAction>([
  "Watched",
  "Watchlist",
  "Pass",
  "Not Interested",
]);
const VALID_SENTIMENTS = new Set<GuestSentiment>(["loved", "meh", "disliked"]);
const PASS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

function normalizeAction(raw: unknown): GuestSwipeAction | null {
  if (raw === "Not Watched") return "Pass";
  if (typeof raw === "string" && VALID_ACTIONS.has(raw as GuestSwipeAction)) {
    return raw as GuestSwipeAction;
  }
  return null;
}

function normalizeSentiment(raw: unknown): GuestSentiment | null {
  if (typeof raw === "string") {
    const lower = raw.trim().toLowerCase();
    if (VALID_SENTIMENTS.has(lower as GuestSentiment)) {
      return lower as GuestSentiment;
    }
  }
  return null;
}

export interface GuestMovieInput {
  id: string;
  title?: string;
  year?: number;
  genre?: string;
  genres?: string[];
  duration?: string;
  synopsis?: string;
  overview?: string;
  poster_url?: string | null;
  poster?: string | null;
  rating?: number;
  imdb_id?: string | null;
  imdbId?: string | null;
  trailer_key?: string | null;
  trailerKey?: string | null;
  media_type?: MediaType;
}

function normalizeMovieMetadata(movieId: string, input?: GuestMovieInput | null): GuestMovieMetadata {
  const id = String(input?.id || movieId).trim();
  const genreStr =
    typeof input?.genre === "string" && input.genre.trim()
      ? input.genre.trim()
      : Array.isArray(input?.genres) && input.genres.length > 0
      ? input.genres.filter(Boolean).join(", ")
      : "Unknown";
  const rawSynopsis =
    typeof input?.synopsis === "string" && input.synopsis.trim() && input.synopsis !== "No synopsis available."
      ? input.synopsis.trim()
      : typeof input?.overview === "string" && input.overview.trim()
      ? input.overview.trim()
      : "No synopsis available.";
  const posterUrl =
    typeof input?.poster_url === "string" && input.poster_url.trim()
      ? input.poster_url.trim()
      : typeof input?.poster === "string" && input.poster.trim()
      ? input.poster.trim()
      : null;
  const mediaType: MediaType = getMediaType({ id, media_type: input?.media_type });
  const rating =
    typeof input?.rating === "number" && Number.isFinite(input.rating)
      ? input.rating
      : Number(input?.rating) || 0;
  const year =
    typeof input?.year === "number" && Number.isFinite(input.year)
      ? input.year
      : Number(input?.year) || 0;

  return {
    id,
    title: typeof input?.title === "string" && input.title.trim() ? input.title.trim() : "Untitled",
    year,
    genre: genreStr,
    duration: typeof input?.duration === "string" ? input.duration : "",
    synopsis: rawSynopsis,
    poster_url: posterUrl,
    rating,
    imdb_id: input?.imdb_id ?? input?.imdbId ?? null,
    trailer_key: input?.trailer_key ?? input?.trailerKey ?? null,
    media_type: mediaType,
  };
}

function readStore(): GuestStoreSchema {
  if (typeof window === "undefined" || typeof localStorage === "undefined") {
    return { version: 1, swipes: {} };
  }
  try {
    const raw = localStorage.getItem(GUEST_STORE_KEY);
    if (!raw) return { version: 1, swipes: {} };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || typeof parsed.swipes !== "object" || !parsed.swipes) {
      return { version: 1, swipes: {} };
    }
    const cleanSwipes: Record<string, GuestSwipeEntry> = {};
    for (const [key, val] of Object.entries(parsed.swipes)) {
      if (!val || typeof val !== "object") continue;
      const entry = val as any;
      const movieId = String(entry.movieId || key).trim();
      const action = normalizeAction(entry.action);
      if (!movieId || !action) continue;
      const sentiment = action === "Watched" ? normalizeSentiment(entry.sentiment) : null;
      const timestamp =
        typeof entry.timestamp === "string" && !Number.isNaN(new Date(entry.timestamp).getTime())
          ? entry.timestamp
          : new Date().toISOString();
      cleanSwipes[movieId] = {
        movieId,
        action,
        sentiment,
        timestamp,
        movie: normalizeMovieMetadata(movieId, entry.movie),
      };
    }
    return { version: 1, swipes: cleanSwipes };
  } catch {
    return { version: 1, swipes: {} };
  }
}

function writeStore(store: GuestStoreSchema): void {
  if (typeof window === "undefined" || typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(GUEST_STORE_KEY, JSON.stringify(store));
  } catch (err) {
    console.warn("Could not persist guest swipes to localStorage:", err);
  }
}

export function getGuestSwipesMap(): Record<string, GuestSwipeEntry> {
  return readStore().swipes;
}

export function getGuestSwipesList(): GuestSwipeEntry[] {
  return Object.values(readStore().swipes).sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}

export function getGuestSwipe(movieId: string): GuestSwipeEntry | null {
  const normalizedId = String(movieId || "").trim();
  if (!normalizedId) return null;
  return readStore().swipes[normalizedId] ?? null;
}

export function hasGuestSwipes(): boolean {
  return Object.keys(readStore().swipes).length > 0;
}

export function saveGuestSwipe(
  movieId: string,
  rawAction: GuestSwipeAction | "Not Watched",
  movieInput?: GuestMovieInput | null,
  sentiment?: GuestSentiment | null
): GuestSwipeEntry | null {
  const normalizedId = String(movieId || "").trim();
  const action = normalizeAction(rawAction);
  if (!normalizedId || !action) return null;

  const store = readStore();
  const existing = store.swipes[normalizedId];

  const resolvedSentiment: GuestSentiment | null =
    action !== "Watched"
      ? null
      : sentiment !== undefined
      ? normalizeSentiment(sentiment)
      : existing?.action === "Watched"
      ? existing.sentiment
      : null;

  const mergedMovie = movieInput
    ? normalizeMovieMetadata(normalizedId, {
        ...(existing?.movie ?? {}),
        ...movieInput,
        id: normalizedId,
      })
    : existing?.movie ?? normalizeMovieMetadata(normalizedId, { id: normalizedId });

  const entry: GuestSwipeEntry = {
    movieId: normalizedId,
    action,
    sentiment: resolvedSentiment,
    timestamp: new Date().toISOString(),
    movie: mergedMovie,
  };

  store.swipes[normalizedId] = entry;
  writeStore(store);

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("watchit:swipes-updated"));
    window.dispatchEvent(
      new CustomEvent("watchit:swipe-saved", {
        detail: { movieId: normalizedId, action },
      })
    );
  }

  return entry;
}

export function updateGuestSwipeAction(
  movieId: string,
  rawAction: GuestSwipeAction | "Not Watched"
): boolean {
  const normalizedId = String(movieId || "").trim();
  const action = normalizeAction(rawAction);
  if (!normalizedId || !action) return false;

  const store = readStore();
  const existing = store.swipes[normalizedId];
  if (!existing) return false;

  store.swipes[normalizedId] = {
    ...existing,
    action,
    sentiment: action === "Watched" ? existing.sentiment : null,
    timestamp: new Date().toISOString(),
  };
  writeStore(store);

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("watchit:swipes-updated"));
    window.dispatchEvent(
      new CustomEvent("watchit:swipe-saved", {
        detail: { movieId: normalizedId, action },
      })
    );
  }

  return true;
}

export function updateGuestSentiment(
  movieId: string,
  sentiment: GuestSentiment | null,
  movieFallback?: GuestMovieInput | null
): boolean {
  const normalizedId = String(movieId || "").trim();
  if (!normalizedId) return false;

  const normalizedSentiment = normalizeSentiment(sentiment);
  const store = readStore();
  const existing = store.swipes[normalizedId];

  if (existing && existing.action === "Watched") {
    store.swipes[normalizedId] = {
      ...existing,
      sentiment: normalizedSentiment,
    };
  } else if (movieFallback) {
    store.swipes[normalizedId] = {
      movieId: normalizedId,
      action: "Watched",
      sentiment: normalizedSentiment,
      timestamp: new Date().toISOString(),
      movie: normalizeMovieMetadata(normalizedId, {
        ...(existing?.movie ?? {}),
        ...movieFallback,
        id: normalizedId,
      }),
    };
  } else {
    return false;
  }

  writeStore(store);

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("watchit:swipes-updated"));
    window.dispatchEvent(
      new CustomEvent("watchit:sentiment-updated", {
        detail: { movieId: normalizedId, sentiment: normalizedSentiment },
      })
    );
  }

  return true;
}

export function removeGuestSwipe(movieId: string): void {
  const normalizedId = String(movieId || "").trim();
  if (!normalizedId) return;

  const store = readStore();
  if (!(normalizedId in store.swipes)) return;

  delete store.swipes[normalizedId];
  writeStore(store);

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("watchit:swipes-updated"));
    window.dispatchEvent(
      new CustomEvent("watchit:swipe-saved", {
        detail: { movieId: normalizedId, action: "Undo" },
      })
    );
  }
}

export function getGuestExcludedMovieIds(): Set<string> {
  const excluded = new Set<string>();
  const cutoff = Date.now() - PASS_COOLDOWN_MS;
  for (const entry of Object.values(readStore().swipes)) {
    if (
      entry.action === "Watched" ||
      entry.action === "Watchlist" ||
      entry.action === "Not Interested"
    ) {
      excluded.add(entry.movieId);
    } else if (entry.action === "Pass") {
      const ts = new Date(entry.timestamp).getTime();
      if (!Number.isNaN(ts) && ts > cutoff) {
        excluded.add(entry.movieId);
      }
    }
  }
  return excluded;
}

export function getGuestExcludedIdsForMediaType(mediaType: MediaType, limit = 150): string[] {
  const cutoff = Date.now() - PASS_COOLDOWN_MS;
  const entries = getGuestSwipesList();
  const ids: string[] = [];
  for (const entry of entries) {
    if (entry.movie.media_type !== mediaType) continue;
    const isExcluded =
      entry.action === "Watched" ||
      entry.action === "Watchlist" ||
      entry.action === "Not Interested" ||
      (entry.action === "Pass" && new Date(entry.timestamp).getTime() > cutoff);
    if (isExcluded) {
      ids.push(entry.movieId);
      if (ids.length >= limit) break;
    }
  }
  return ids;
}

export function getGuestProfilePayload() {
  const list = getGuestSwipesList();
  const counts = {
    watched: 0,
    pass: 0,
    watchlist: 0,
  };

  const history = list
    .filter((entry) => entry.action !== "Not Interested")
    .map((entry) => {
      if (entry.action === "Watched") counts.watched += 1;
      else if (entry.action === "Watchlist") counts.watchlist += 1;
      else if (entry.action === "Pass") counts.pass += 1;

      return {
        ...entry.movie,
        movie_id: entry.movieId,
        action: entry.action,
        sentiment: entry.action === "Watched" ? entry.sentiment : null,
      };
    });

  return {
    id: "local-guest",
    name: "Your Library",
    username: null,
    bio: "Saved locally on this browser",
    avatar_url: null,
    isPublic: false,
    isLocalGuest: true,
    counts,
    history,
  };
}

export function clearGuestStore(): void {
  if (typeof window === "undefined" || typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(GUEST_STORE_KEY);
  } catch {}
}

let inFlightSyncPromise: Promise<{ synced: number; skipped: number }> | null = null;

export function syncGuestSwipesToAccount(): Promise<{ synced: number; skipped: number }> {
  if (inFlightSyncPromise) {
    return inFlightSyncPromise;
  }

  const entries = getGuestSwipesList();
  if (entries.length === 0) {
    return Promise.resolve({ synced: 0, skipped: 0 });
  }

  const syncTask = (async () => {
    const items = entries.map((entry) => ({
      movieId: entry.movieId,
      action: entry.action,
      sentiment: entry.action === "Watched" ? entry.sentiment : null,
      timestamp: entry.timestamp,
      movie: {
        ...entry.movie,
        overview: entry.movie.synopsis,
      },
    }));

    const res = await fetchWithUser("/api/swipe/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    });

    if (!res.ok) {
      throw new Error(`Guest swipe sync failed (${res.status})`);
    }

    const data = await res.json().catch(() => ({ synced: 0, skipped: 0 }));
    const synced = Number(data?.synced) || 0;
    const skipped = Number(data?.skipped) || 0;

    clearGuestStore();

    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("watchit:swipes-updated"));
      window.dispatchEvent(
        new CustomEvent("watchit:guest-synced", {
          detail: { synced, skipped },
        })
      );
    }

    return { synced, skipped };
  })().finally(() => {
    inFlightSyncPromise = null;
  });

  inFlightSyncPromise = syncTask;
  return syncTask;
}
