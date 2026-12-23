import { db } from "../src/db/index";
import { movies } from "../src/db/schema";
import { sql, inArray } from "drizzle-orm";

const TMDB_API_KEY = process.env.TMDB_API_KEY;
const TMDB_BASE_URL = 'https://api.themoviedb.org/3';

export type MediaType = 'movie' | 'tv';
export type SearchMediaFilter = 'all' | 'movie' | 'tv';

export function parseMediaId(id: string): { mediaType: MediaType; tmdbId: string } {
  const clean = String(id || '').trim();
  if (clean.startsWith('tv-')) {
    return { mediaType: 'tv', tmdbId: clean.slice(3) };
  }
  return { mediaType: 'movie', tmdbId: clean };
}

export const GENRES: Record<number, string> = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Science Fiction",
  10770: "TV Movie",
  53: "Thriller",
  10752: "War",
  37: "Western",
};

export const TV_GENRES: Record<number, string> = {
  10759: "Action & Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  10762: "Kids",
  9648: "Mystery",
  10765: "Sci-Fi & Fantasy",
  10768: "War & Politics",
  37: "Western",
  10763: "News",
  10764: "Reality",
  10766: "Soap",
  10767: "Talk",
};

function extractYoutubeTrailerKey(videos: any): string | null {
  const results = videos?.results;
  if (!Array.isArray(results)) return null;
  const trailer =
    results.find((v: any) => v.site === 'YouTube' && v.type === 'Trailer' && v.official) ||
    results.find((v: any) => v.site === 'YouTube' && v.type === 'Trailer') ||
    results.find((v: any) => v.site === 'YouTube' && (v.type === 'Teaser' || v.type === 'Clip'));
  return trailer?.key ? String(trailer.key) : null;
}

function formatTvDuration(detailData: any): string {
  const seasons = Number(detailData?.number_of_seasons);
  if (Number.isInteger(seasons) && seasons > 0) {
    return seasons === 1 ? '1 Season' : `${seasons} Seasons`;
  }
  const epRun = Array.isArray(detailData?.episode_run_time)
    ? Number(detailData.episode_run_time[0])
    : NaN;
  if (Number.isFinite(epRun) && epRun > 0) {
    return `${Math.round(epRun)}m/ep`;
  }
  const lastEpRun = Number(detailData?.last_episode_to_air?.runtime);
  if (Number.isFinite(lastEpRun) && lastEpRun > 0) {
    return `${Math.round(lastEpRun)}m/ep`;
  }
  return '';
}

function parseYear(dateStr: unknown, fallback = 0): number {
  if (typeof dateStr !== 'string' || !dateStr.trim()) return fallback;
  const parsed = parseInt(dateStr.split('-')[0], 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export async function fetchTvDetails(tmdbId: string): Promise<any | null> {
  if (!TMDB_API_KEY || !tmdbId) return null;
  try {
    const res = await fetch(
      `${TMDB_BASE_URL}/tv/${encodeURIComponent(tmdbId)}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=videos,external_ids,credits`
    );
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    console.error("Failed to fetch TV details from TMDB", e);
    return null;
  }
}

export async function loadPopularMovies(page: number = 1) {
  if (!TMDB_API_KEY) {
    console.warn("TMDB_API_KEY not set, falling back to local DB only.");
    return false;
  }
  try {
    const res = await fetch(`${TMDB_BASE_URL}/movie/popular?api_key=${TMDB_API_KEY}&language=en-US&page=${page}`);
    if (!res.ok) {
       console.error("TMDB error", await res.text());
       return false;
    }
    const data = await res.json();
    
    if (data.results && Array.isArray(data.results)) {
       await Promise.all(
         data.results.map(async (m: any) => {
           if (!m.poster_path) return;

           // Skip the expensive per-movie detail call if this movie is already in the DB and has imdb_id.
           const existing = (await db.execute(sql`SELECT id, imdb_id, trailer_key FROM movies WHERE id = ${m.id.toString()}`)).rows?.[0] as any;
           if (existing && existing.imdb_id && existing.trailer_key) return;

           const year = parseYear(m.release_date, 0);
           const genres = (m.genre_ids || []).map((id: number) => GENRES[id]).filter(Boolean).join(', ');
           
           let duration = '120m';
           let imdbId: string | null = null;
           try {
             const detailRes = await fetch(`${TMDB_BASE_URL}/movie/${m.id}?api_key=${TMDB_API_KEY}&language=en-US`);
             if (detailRes.ok) {
               const detailData = await detailRes.json();
               if (detailData.runtime) {
                 duration = `${detailData.runtime}m`;
               }
               if (detailData.imdb_id) {
                 imdbId = detailData.imdb_id;
               }
             }
           } catch(e) {
             console.error("Failed to fetch movie detail", e);
           }
           
           try {
             await db.insert(movies).values({
               id: m.id.toString(),
               title: m.title,
               year,
               genre: genres || 'Unknown',
               duration: duration,
               synopsis: m.overview || 'No synopsis available.',
               posterUrl: `https://image.tmdb.org/t/p/w500${m.poster_path}`,
               rating: m.vote_average ? parseFloat(m.vote_average.toFixed(1)) : 0,
               imdbId: imdbId,
               mediaType: 'movie',
             }).onConflictDoUpdate({
               target: movies.id,
               set: {
                 imdbId: imdbId || sql`movies.imdb_id`,
                 duration: duration,
                 rating: m.vote_average ? parseFloat(m.vote_average.toFixed(1)) : 0,
                 mediaType: 'movie',
               }
             });
           } catch (e) {
           }
         })
       );
       return true;
    }
  } catch (e) {
    console.error("Failed to load TMDB movies", e);
  }
  return false;
}

export async function loadPopularTvShows(page: number = 1) {
  if (!TMDB_API_KEY) {
    console.warn("TMDB_API_KEY not set, falling back to local DB only.");
    return false;
  }
  try {
    const res = await fetch(`${TMDB_BASE_URL}/tv/popular?api_key=${TMDB_API_KEY}&language=en-US&page=${page}`);
    if (!res.ok) {
      console.error("TMDB TV popular error", await res.text());
      return false;
    }
    const data = await res.json();

    if (data.results && Array.isArray(data.results)) {
      await Promise.all(
        data.results.map(async (show: any) => {
          if (!show?.id || !show.poster_path) return;
          const title = String(show.name || show.original_name || '').trim();
          if (!title) return;

          const idStr = `tv-${show.id}`;
          const existing = (
            await db.execute(sql`SELECT id, imdb_id, trailer_key FROM movies WHERE id = ${idStr}`)
          ).rows?.[0] as any;
          if (existing && existing.imdb_id && existing.trailer_key) return;

          const year = parseYear(show.first_air_date, 0);
          const genres = (show.genre_ids || [])
            .map((id: number) => TV_GENRES[id])
            .filter(Boolean)
            .join(', ');
          const posterUrl = `https://image.tmdb.org/t/p/w500${show.poster_path}`;
          const rating = show.vote_average ? parseFloat(Number(show.vote_average).toFixed(1)) : 0;

          let duration = '';
          let imdbId: string | null = existing?.imdb_id || null;
          let trailerKey: string | null = existing?.trailer_key || null;

          const detailData = await fetchTvDetails(String(show.id));
          if (detailData) {
            duration = formatTvDuration(detailData);
            if (detailData.external_ids?.imdb_id) {
              imdbId = String(detailData.external_ids.imdb_id);
            }
            const foundTrailer = extractYoutubeTrailerKey(detailData.videos);
            if (foundTrailer) {
              trailerKey = foundTrailer;
            }
          }

          try {
            await db
              .insert(movies)
              .values({
                id: idStr,
                title,
                year,
                genre: genres || 'Unknown',
                duration,
                synopsis: show.overview || 'No synopsis available.',
                posterUrl,
                rating,
                imdbId,
                trailerKey,
                mediaType: 'tv',
              })
              .onConflictDoUpdate({
                target: movies.id,
                set: {
                  title,
                  imdbId: imdbId || sql`movies.imdb_id`,
                  trailerKey: trailerKey || sql`movies.trailer_key`,
                  duration: duration || sql`movies.duration`,
                  rating,
                  mediaType: 'tv',
                },
              });
          } catch (_) {}
        })
      );
      return true;
    }
  } catch (e) {
    console.error("Failed to load TMDB TV shows", e);
  }
  return false;
}

export async function searchMovieAndSave(title: string, yearStr?: string) {
  if (!TMDB_API_KEY) return null;
  try {
    const cleanTitle = title.replace(/\s*[\(\[\{]\d{4}[\)\]\}]\s*$/, '').trim();
    const cleanYear = (yearStr && !isNaN(parseInt(yearStr))) ? parseInt(yearStr).toString() : '';
    const yearQuery = cleanYear ? `&primary_release_year=${cleanYear}` : '';
    
    let res = await fetch(`${TMDB_BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(cleanTitle)}${yearQuery}&language=en-US`);
    if (!res.ok) return null;
    let data = await res.json();

    // Fallback: If no results with year filter, retry search without year query
    if ((!data.results || data.results.length === 0) && yearQuery) {
      res = await fetch(`${TMDB_BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(cleanTitle)}&language=en-US`);
      if (res.ok) {
        data = await res.json();
      }
    }

    if (data.results && data.results.length > 0) {
      // Prioritize TMDB result that has a poster_path available
      const m = data.results.find((item: any) => item.poster_path) || data.results[0];
      const year = parseYear(m.release_date, cleanYear ? parseInt(cleanYear, 10) : 0);
      const genres = (m.genre_ids || []).map((id: number) => GENRES[id]).filter(Boolean).join(', ');
      
      let duration = '120m';
      let imdbId: string | null = null;
      let trailerKey: string | null = null;
      try {
        const detailRes = await fetch(`${TMDB_BASE_URL}/movie/${m.id}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=videos`);
        if (detailRes.ok) {
          const detailData = await detailRes.json();
          if (detailData.runtime) {
            duration = `${detailData.runtime}m`;
          }
          if (detailData.imdb_id) {
            imdbId = detailData.imdb_id;
          }
          trailerKey = extractYoutubeTrailerKey(detailData.videos);
        }
      } catch(e) {}
      
      const poster_url = m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null;
      
      try {
        await db.insert(movies).values({
          id: m.id.toString(),
          title: m.title,
          year,
          genre: genres || 'Unknown',
          duration,
          synopsis: m.overview || 'No synopsis available.',
          posterUrl: poster_url,
          rating: m.vote_average ? parseFloat(m.vote_average.toFixed(1)) : 0,
          imdbId: imdbId,
          trailerKey: trailerKey,
          mediaType: 'movie',
        }).onConflictDoUpdate({
          target: movies.id,
          set: {
            posterUrl: poster_url,
            title: m.title,
            year,
            rating: m.vote_average ? parseFloat(m.vote_average.toFixed(1)) : 0,
            imdbId: imdbId || sql`movies.imdb_id`,
            trailerKey: trailerKey || sql`movies.trailer_key`,
            mediaType: 'movie',
          }
        });
      } catch (e) {}
      
      return { 
        id: m.id.toString(), 
        title: m.title,
        year,
        poster_url,
        rating: m.vote_average ? parseFloat(m.vote_average.toFixed(1)) : 0,
        imdb_id: imdbId,
        trailer_key: trailerKey,
        media_type: 'movie' as MediaType,
      };
    }
  } catch (e) {
    console.error("Failed to search movie", e);
  }
  return null;
}

export async function fetchMovieTrailer(id: string): Promise<string | null> {
  if (!TMDB_API_KEY) return null;
  const { mediaType, tmdbId } = parseMediaId(id);
  if (!tmdbId) return null;
  try {
    const res = await fetch(
      `${TMDB_BASE_URL}/${mediaType}/${encodeURIComponent(tmdbId)}/videos?api_key=${TMDB_API_KEY}&language=en-US`
    );
    if (!res.ok) return null;
    const data = await res.json();
    return extractYoutubeTrailerKey(data);
  } catch (e) {
    console.error("Failed to fetch trailer from TMDB", e);
  }
  return null;
}

const creditsCache = new Map<
  string,
  { cast: string[]; duration?: string; synopsis?: string; imdb_id?: string | null; media_type: MediaType }
>();

export async function fetchMovieCredits(
  id: string
): Promise<{ cast: string[]; duration?: string; synopsis?: string; imdb_id?: string | null; media_type: MediaType }> {
  const { mediaType, tmdbId } = parseMediaId(id);
  if (creditsCache.has(id)) {
    return creditsCache.get(id)!;
  }

  let dbDuration: string | undefined;
  let dbSynopsis: string | undefined;
  let dbImdbId: string | null = null;
  try {
    const movieRow = (await db.execute(sql`SELECT duration, synopsis, imdb_id FROM movies WHERE id = ${id}`)).rows?.[0] as any;
    if (movieRow) {
      if (movieRow.duration) dbDuration = movieRow.duration;
      if (movieRow.synopsis && movieRow.synopsis !== 'No synopsis available.') dbSynopsis = movieRow.synopsis;
      if (movieRow.imdb_id) dbImdbId = movieRow.imdb_id;
    }
  } catch (_) {}

  if (!TMDB_API_KEY || !tmdbId) {
    return { cast: [], duration: dbDuration, synopsis: dbSynopsis, imdb_id: dbImdbId, media_type: mediaType };
  }

  try {
    const append = mediaType === 'tv' ? 'videos,external_ids,credits' : 'credits';
    const res = await fetch(
      `${TMDB_BASE_URL}/${mediaType}/${encodeURIComponent(tmdbId)}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=${append}`
    );
    if (!res.ok) {
      return { cast: [], duration: dbDuration, synopsis: dbSynopsis, imdb_id: dbImdbId, media_type: mediaType };
    }
    const data = await res.json();
    const cast = (data.credits?.cast || [])
      .slice(0, 6)
      .map((c: any) => c.name)
      .filter(Boolean);

    const duration =
      mediaType === 'tv'
        ? formatTvDuration(data) || dbDuration
        : data.runtime
        ? `${data.runtime}m`
        : dbDuration;
    const synopsis = data.overview || dbSynopsis;
    const imdb_id =
      mediaType === 'tv'
        ? data.external_ids?.imdb_id || dbImdbId || null
        : data.imdb_id || dbImdbId || null;
    const trailerKey = mediaType === 'tv' ? extractYoutubeTrailerKey(data.videos) : null;

    const result = { cast, duration, synopsis, imdb_id, media_type: mediaType };
    creditsCache.set(id, result);

    if (duration || synopsis || imdb_id || trailerKey) {
      try {
        await db.execute(sql`
          UPDATE movies 
          SET 
            duration = COALESCE(NULLIF(duration, ''), ${duration || null}),
            synopsis = CASE WHEN synopsis = 'No synopsis available.' OR synopsis IS NULL THEN ${synopsis || 'No synopsis available.'} ELSE synopsis END,
            imdb_id = COALESCE(NULLIF(imdb_id, ''), ${imdb_id}),
            trailer_key = COALESCE(NULLIF(trailer_key, ''), ${trailerKey})
          WHERE id = ${id}
        `);
      } catch (_) {}
    }

    return result;
  } catch (e) {
    console.error("Failed to fetch credits from TMDB", e);
    return { cast: [], duration: dbDuration, synopsis: dbSynopsis, imdb_id: dbImdbId, media_type: mediaType };
  }
}

export interface WatchProviderItem {
  provider_id: number;
  provider_name: string;
  logo_path: string;
}

export interface WatchProvidersResponse {
  region: string;
  isFallback: boolean;
  link: string | null;
  flatrate: WatchProviderItem[];
  rent: WatchProviderItem[];
  buy: WatchProviderItem[];
}

const providersRawCache = new Map<string, { results: Record<string, any>; expiresAt: number }>();
const PROVIDERS_TTL_MS = 60 * 60 * 1000; // 1 hour

function normalizeProviderList(list: any[] | undefined, maxCount = 8): WatchProviderItem[] {
  if (!Array.isArray(list) || list.length === 0) return [];
  const sorted = [...list].sort((a, b) => (a?.display_priority ?? 999) - (b?.display_priority ?? 999));
  const seen = new Set<number>();
  const out: WatchProviderItem[] = [];
  for (const item of sorted) {
    if (!item || typeof item.provider_id !== 'number' || !item.provider_name || !item.logo_path) continue;
    if (seen.has(item.provider_id)) continue;
    seen.add(item.provider_id);
    out.push({
      provider_id: item.provider_id,
      provider_name: item.provider_name,
      logo_path: item.logo_path,
    });
    if (out.length >= maxCount) break;
  }
  return out;
}

export async function fetchMovieWatchProviders(id: string, requestedRegion: string): Promise<WatchProvidersResponse> {
  const empty: WatchProvidersResponse = {
    region: requestedRegion,
    isFallback: false,
    link: null,
    flatrate: [],
    rent: [],
    buy: [],
  };

  const { mediaType, tmdbId } = parseMediaId(id);
  if (!TMDB_API_KEY || !tmdbId) return empty;

  try {
    const now = Date.now();
    let results: Record<string, any> | null = null;
    const cached = providersRawCache.get(id);
    if (cached && cached.expiresAt > now) {
      results = cached.results;
    } else {
      const res = await fetch(
        `${TMDB_BASE_URL}/${mediaType}/${encodeURIComponent(tmdbId)}/watch/providers?api_key=${TMDB_API_KEY}`
      );
      if (!res.ok) return empty;
      const data = await res.json();
      results = data && typeof data.results === 'object' && data.results ? data.results : {};
      providersRawCache.set(id, { results, expiresAt: now + PROVIDERS_TTL_MS });
    }

    const extractRegion = (code: string) => {
      const entry = results?.[code];
      const flatrate = normalizeProviderList(entry?.flatrate);
      const rent = normalizeProviderList(entry?.rent);
      const buy = normalizeProviderList(entry?.buy);
      const link = typeof entry?.link === 'string' ? entry.link : null;
      return { flatrate, rent, buy, link, hasAny: flatrate.length > 0 || rent.length > 0 || buy.length > 0 };
    };

    const primary = extractRegion(requestedRegion);
    if (primary.hasAny || requestedRegion === 'US') {
      return {
        region: requestedRegion,
        isFallback: false,
        link: primary.link,
        flatrate: primary.flatrate,
        rent: primary.rent,
        buy: primary.buy,
      };
    }

    const usFallback = extractRegion('US');
    if (usFallback.hasAny) {
      return {
        region: 'US',
        isFallback: true,
        link: usFallback.link,
        flatrate: usFallback.flatrate,
        rent: usFallback.rent,
        buy: usFallback.buy,
      };
    }

    return {
      region: requestedRegion,
      isFallback: false,
      link: primary.link,
      flatrate: [],
      rent: [],
      buy: [],
    };
  } catch (e) {
    console.error("Failed to fetch watch providers from TMDB", e);
    return empty;
  }
}

export type DiscoverDecade =
  | '2020s'
  | '2010s'
  | '2000s'
  | '1990s'
  | '1980s'
  | '1970s'
  | 'classic';

export interface MovieDiscoverFilters {
  genres?: number[];
  decade?: DiscoverDecade;
  maxRuntime?: number;
  minRuntime?: number;
  minRating?: number;
}

function applyDecadeParams(
  params: URLSearchParams,
  decade: DiscoverDecade | undefined,
  dateField: 'primary_release_date' | 'first_air_date'
) {
  switch (decade) {
    case '2020s':
      params.set(`${dateField}.gte`, '2020-01-01');
      params.set(`${dateField}.lte`, '2029-12-31');
      break;
    case '2010s':
      params.set(`${dateField}.gte`, '2010-01-01');
      params.set(`${dateField}.lte`, '2019-12-31');
      break;
    case '2000s':
      params.set(`${dateField}.gte`, '2000-01-01');
      params.set(`${dateField}.lte`, '2009-12-31');
      break;
    case '1990s':
      params.set(`${dateField}.gte`, '1990-01-01');
      params.set(`${dateField}.lte`, '1999-12-31');
      break;
    case '1980s':
      params.set(`${dateField}.gte`, '1980-01-01');
      params.set(`${dateField}.lte`, '1989-12-31');
      break;
    case '1970s':
      params.set(`${dateField}.gte`, '1970-01-01');
      params.set(`${dateField}.lte`, '1979-12-31');
      break;
    case 'classic':
      params.set(`${dateField}.lte`, '1969-12-31');
      break;
  }
}

export async function discoverFilteredMovies(
  page: number,
  filters: MovieDiscoverFilters,
  excludedIds: Set<string>
): Promise<any[]> {
  if (!TMDB_API_KEY) {
    console.warn("TMDB_API_KEY not set, cannot run filtered discover.");
    return [];
  }

  const params = new URLSearchParams({
    api_key: TMDB_API_KEY,
    language: 'en-US',
    include_adult: 'false',
    include_video: 'false',
    sort_by: 'popularity.desc',
    'vote_count.gte': '100',
  });

  // Genre mapping (pipe OR-logic across selected genres)
  const explicitGenres = (filters.genres || []).filter((id) => Number.isInteger(id) && id > 0);
  if (explicitGenres.length > 0) {
    params.set('with_genres', explicitGenres.join('|'));
  }

  // Decade mapping
  applyDecadeParams(params, filters.decade, 'primary_release_date');

  // Runtime mapping: support both upper bound (maxRuntime) and lower bound (minRuntime, e.g. 2.5h+)
  if (typeof filters.minRuntime === 'number' && filters.minRuntime >= 40) {
    params.set('with_runtime.gte', String(Math.floor(filters.minRuntime)));
  }
  if (typeof filters.maxRuntime === 'number' && filters.maxRuntime >= 40) {
    params.set('with_runtime.lte', String(Math.floor(filters.maxRuntime)));
    if (typeof filters.minRuntime !== 'number') {
      params.set('with_runtime.gte', '40');
    }
  }

  // Minimum rating mapping
  if (
    typeof filters.minRating === 'number' &&
    Number.isFinite(filters.minRating) &&
    filters.minRating > 0 &&
    filters.minRating <= 10
  ) {
    params.set('vote_average.gte', String(filters.minRating));
  }

  // Loop up to 3 TMDB pages if fewer than 5 unseen movies survive swiped/cooldown exclusions
  const unseenRaw: any[] = [];
  const seenInBatch = new Set<string>();
  const startPage = Math.max(1, page);
  const MAX_PAGES_TO_SCAN = 3;

  try {
    for (let offset = 0; offset < MAX_PAGES_TO_SCAN; offset++) {
      const currentPage = startPage + offset;
      params.set('page', String(currentPage));

      const res = await fetch(`${TMDB_BASE_URL}/discover/movie?${params.toString()}`);
      if (!res.ok) {
        console.error("TMDB discover error", res.status, await res.text());
        break;
      }

      const data = await res.json();
      const results = Array.isArray(data?.results) ? data.results : [];
      const totalPages = typeof data?.total_pages === 'number' ? data.total_pages : currentPage;

      for (const m of results) {
        if (!m || !m.id || !m.poster_path) continue;
        const idStr = m.id.toString();
        if (excludedIds.has(idStr) || seenInBatch.has(idStr)) continue;
        seenInBatch.add(idStr);
        unseenRaw.push(m);
        if (unseenRaw.length >= 12) break;
      }

      if (unseenRaw.length >= 5 || currentPage >= totalPages || results.length === 0) {
        break;
      }
    }
  } catch (e) {
    console.error("Failed to discover filtered TMDB movies", e);
  }

  if (unseenRaw.length === 0) return [];

  // Enrich and upsert into `movies` so foreign keys on `swipes` always resolve cleanly
  const enriched = await Promise.all(
    unseenRaw.slice(0, 12).map(async (m: any) => {
      const idStr = m.id.toString();
      const year = parseYear(m.release_date, 0);
      const genresStr = (m.genre_ids || []).map((gid: number) => GENRES[gid]).filter(Boolean).join(', ') || 'Unknown';
      const posterUrl = `https://image.tmdb.org/t/p/w500${m.poster_path}`;
      const rating = m.vote_average ? parseFloat(Number(m.vote_average).toFixed(1)) : 0;
      const synopsis = m.overview || 'No synopsis available.';

      let existing: any = null;
      try {
        existing = (await db.execute(sql`SELECT id, duration, imdb_id, trailer_key FROM movies WHERE id = ${idStr}`)).rows?.[0] as any;
      } catch (_) {}

      let duration: string = existing?.duration || (filters.maxRuntime ? `${Math.min(filters.maxRuntime, 110)}m` : '120m');
      let imdbId: string | null = existing?.imdb_id || null;
      const trailerKey: string | null = existing?.trailer_key || null;

      if (!existing || !existing.imdb_id) {
        try {
          const detailRes = await fetch(`${TMDB_BASE_URL}/movie/${encodeURIComponent(idStr)}?api_key=${TMDB_API_KEY}&language=en-US`);
          if (detailRes.ok) {
            const detailData = await detailRes.json();
            if (detailData.runtime) duration = `${detailData.runtime}m`;
            if (detailData.imdb_id) imdbId = detailData.imdb_id;
          }
        } catch (_) {}
      }

      try {
        await db.insert(movies).values({
          id: idStr,
          title: m.title,
          year,
          genre: genresStr,
          duration,
          synopsis,
          posterUrl,
          rating,
          imdbId,
          mediaType: 'movie',
        }).onConflictDoUpdate({
          target: movies.id,
          set: {
            imdbId: imdbId || sql`movies.imdb_id`,
            duration,
            rating,
            mediaType: 'movie',
          },
        });
      } catch (_) {}

      return {
        id: idStr,
        title: m.title,
        year,
        genre: genresStr,
        duration,
        synopsis,
        poster_url: posterUrl,
        poster: posterUrl,
        rating,
        imdb_id: imdbId,
        trailer_key: trailerKey,
        media_type: 'movie' as MediaType,
      };
    })
  );

  return enriched;
}

export async function discoverFilteredTvShows(
  page: number,
  filters: MovieDiscoverFilters,
  excludedIds: Set<string>
): Promise<any[]> {
  if (!TMDB_API_KEY) {
    console.warn("TMDB_API_KEY not set, cannot run filtered TV discover.");
    return [];
  }

  const params = new URLSearchParams({
    api_key: TMDB_API_KEY,
    language: 'en-US',
    include_adult: 'false',
    sort_by: 'popularity.desc',
    'vote_count.gte': '100',
  });

  // Genre mapping (pipe OR-logic across selected TV genres)
  const explicitGenres = (filters.genres || []).filter((id) => Number.isInteger(id) && id > 0);
  if (explicitGenres.length > 0) {
    params.set('with_genres', explicitGenres.join('|'));
  }

  // Era / Decade mapping -> first_air_date
  applyDecadeParams(params, filters.decade, 'first_air_date');

  // Minimum rating mapping (movie-only runtime params intentionally ignored for TV)
  if (
    typeof filters.minRating === 'number' &&
    Number.isFinite(filters.minRating) &&
    filters.minRating > 0 &&
    filters.minRating <= 10
  ) {
    params.set('vote_average.gte', String(filters.minRating));
  }

  const unseenRaw: any[] = [];
  const seenInBatch = new Set<string>();
  const startPage = Math.max(1, page);
  const MAX_PAGES_TO_SCAN = 3;

  try {
    for (let offset = 0; offset < MAX_PAGES_TO_SCAN; offset++) {
      const currentPage = startPage + offset;
      params.set('page', String(currentPage));

      const res = await fetch(`${TMDB_BASE_URL}/discover/tv?${params.toString()}`);
      if (!res.ok) {
        console.error("TMDB discover TV error", res.status, await res.text());
        break;
      }

      const data = await res.json();
      const results = Array.isArray(data?.results) ? data.results : [];
      const totalPages = typeof data?.total_pages === 'number' ? data.total_pages : currentPage;

      for (const show of results) {
        if (!show || !show.id || !show.poster_path) continue;
        const title = String(show.name || show.original_name || '').trim();
        if (!title) continue;
        const idStr = `tv-${show.id}`;
        if (excludedIds.has(idStr) || seenInBatch.has(idStr)) continue;
        seenInBatch.add(idStr);
        unseenRaw.push(show);
        if (unseenRaw.length >= 12) break;
      }

      if (unseenRaw.length >= 5 || currentPage >= totalPages || results.length === 0) {
        break;
      }
    }
  } catch (e) {
    console.error("Failed to discover filtered TMDB TV shows", e);
  }

  if (unseenRaw.length === 0) return [];

  const enriched = await Promise.all(
    unseenRaw.slice(0, 12).map(async (show: any) => {
      const idStr = `tv-${show.id}`;
      const title = String(show.name || show.original_name || '').trim();
      const year = parseYear(show.first_air_date, 0);
      const genresStr =
        (show.genre_ids || []).map((gid: number) => TV_GENRES[gid]).filter(Boolean).join(', ') || 'Unknown';
      const posterUrl = `https://image.tmdb.org/t/p/w500${show.poster_path}`;
      const rating = show.vote_average ? parseFloat(Number(show.vote_average).toFixed(1)) : 0;
      const synopsis = show.overview || 'No synopsis available.';

      let existing: any = null;
      try {
        existing = (
          await db.execute(sql`SELECT id, duration, imdb_id, trailer_key FROM movies WHERE id = ${idStr}`)
        ).rows?.[0] as any;
      } catch (_) {}

      let duration: string = existing?.duration || '';
      let imdbId: string | null = existing?.imdb_id || null;
      let trailerKey: string | null = existing?.trailer_key || null;

      if (!existing || !existing.imdb_id) {
        const detailData = await fetchTvDetails(String(show.id));
        if (detailData) {
          const formatted = formatTvDuration(detailData);
          if (formatted) duration = formatted;
          if (detailData.external_ids?.imdb_id) imdbId = String(detailData.external_ids.imdb_id);
          const foundTrailer = extractYoutubeTrailerKey(detailData.videos);
          if (foundTrailer) trailerKey = foundTrailer;
        }
      }

      try {
        await db
          .insert(movies)
          .values({
            id: idStr,
            title,
            year,
            genre: genresStr,
            duration,
            synopsis,
            posterUrl,
            rating,
            imdbId,
            trailerKey,
            mediaType: 'tv',
          })
          .onConflictDoUpdate({
            target: movies.id,
            set: {
              title,
              imdbId: imdbId || sql`movies.imdb_id`,
              trailerKey: trailerKey || sql`movies.trailer_key`,
              duration: duration || sql`movies.duration`,
              rating,
              mediaType: 'tv',
            },
          });
      } catch (_) {}

      return {
        id: idStr,
        title,
        year,
        genre: genresStr,
        duration,
        synopsis,
        poster_url: posterUrl,
        poster: posterUrl,
        rating,
        imdb_id: imdbId,
        trailer_key: trailerKey,
        media_type: 'tv' as MediaType,
      };
    })
  );

  return enriched;
}

export interface SearchTMDBMovie {
  id: string;
  title: string;
  year: number;
  genre: string;
  genres: string[];
  duration: string;
  synopsis: string;
  overview: string;
  poster_url: string | null;
  poster: string | null;
  rating: number;
  imdb_id: string | null;
  trailer_key: string | null;
  media_type: MediaType;
}

function normalizeSearchEntry(item: any, explicitType?: MediaType): SearchTMDBMovie | null {
  if (!item || !item.id) return null;
  const mediaType: MediaType | null =
    explicitType ??
    (item.media_type === 'movie' || item.media_type === 'tv' ? item.media_type : null);
  if (!mediaType) return null;

  const rawTitle = mediaType === 'tv' ? item.name || item.original_name : item.title || item.original_title;
  const title = typeof rawTitle === 'string' ? rawTitle.trim() : '';
  if (!title) return null;

  const year = parseYear(mediaType === 'tv' ? item.first_air_date : item.release_date, 0);
  const genreMap = mediaType === 'tv' ? TV_GENRES : GENRES;
  const genresList: string[] = (item.genre_ids || [])
    .map((gid: number) => genreMap[gid])
    .filter(Boolean);
  const posterUrl = item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : null;
  const overview =
    typeof item.overview === 'string' && item.overview.trim().length > 0
      ? item.overview.trim()
      : 'No synopsis available.';
  const rating = item.vote_average ? parseFloat(Number(item.vote_average).toFixed(1)) : 0;

  return {
    id: mediaType === 'tv' ? `tv-${item.id}` : String(item.id),
    title,
    year,
    genre: genresList.join(', ') || 'Unknown',
    genres: genresList,
    duration: '',
    synopsis: overview,
    overview,
    poster_url: posterUrl,
    poster: posterUrl,
    rating,
    imdb_id: null,
    trailer_key: null,
    media_type: mediaType,
  };
}

export async function searchTMDBMovies(
  query: string,
  type: SearchMediaFilter = 'all'
): Promise<SearchTMDBMovie[]> {
  const cleanQuery = query.trim();
  if (!TMDB_API_KEY || cleanQuery.length < 2) {
    return [];
  }

  try {
    const params = new URLSearchParams({
      api_key: TMDB_API_KEY,
      query: cleanQuery,
      include_adult: 'false',
      language: 'en-US',
      page: '1',
    });

    const endpoint =
      type === 'movie'
        ? `${TMDB_BASE_URL}/search/movie`
        : type === 'tv'
        ? `${TMDB_BASE_URL}/search/tv`
        : `${TMDB_BASE_URL}/search/multi`;

    const res = await fetch(`${endpoint}?${params.toString()}`);
    if (!res.ok) {
      console.error("TMDB search error", res.status, await res.text());
      return [];
    }

    const data = await res.json();
    const rawResults = Array.isArray(data?.results) ? data.results : [];
    const explicitType: MediaType | undefined = type === 'all' ? undefined : type;

    const normalized: SearchTMDBMovie[] = [];
    const seenIds = new Set<string>();
    for (const item of rawResults) {
      const entry = normalizeSearchEntry(item, explicitType);
      if (!entry || seenIds.has(entry.id)) continue;
      seenIds.add(entry.id);
      normalized.push(entry);
    }

    const withPoster = normalized.filter((m) => Boolean(m.poster_url));
    return (withPoster.length > 0 ? withPoster : normalized).slice(0, 10);
  } catch (e) {
    console.error("Failed to search TMDB media", e);
    return [];
  }
}

export interface MovieUpsertFallback {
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
  trailer_key?: string | null;
  media_type?: MediaType;
}

export async function ensureMovieInDb(
  movieId: string,
  fallback?: MovieUpsertFallback
): Promise<boolean> {
  const idStr = String(movieId).trim();
  if (!idStr) return false;

  const { mediaType, tmdbId } = parseMediaId(idStr);

  try {
    const existing = (await db.execute(sql`SELECT id FROM movies WHERE id = ${idStr}`)).rows?.[0];
    if (existing) {
      return true;
    }
  } catch (e) {
    console.error("Error checking movie existence:", e);
  }

  let title = typeof fallback?.title === 'string' && fallback.title.trim() ? fallback.title.trim() : '';
  let year = typeof fallback?.year === 'number' && Number.isFinite(fallback.year) ? Math.trunc(fallback.year) : 0;
  let genre =
    (typeof fallback?.genre === 'string' && fallback.genre.trim()) ||
    (Array.isArray(fallback?.genres) && fallback.genres.length > 0 ? fallback.genres.join(', ') : '') ||
    '';
  let duration = typeof fallback?.duration === 'string' && fallback.duration.trim() ? fallback.duration.trim() : '';
  let synopsis =
    (typeof fallback?.synopsis === 'string' && fallback.synopsis.trim()) ||
    (typeof fallback?.overview === 'string' && fallback.overview.trim()) ||
    '';
  let posterUrl: string | null = fallback?.poster_url ?? fallback?.poster ?? null;
  let rating = typeof fallback?.rating === 'number' && Number.isFinite(fallback.rating) ? fallback.rating : 0;
  let imdbId: string | null = fallback?.imdb_id ?? null;
  let trailerKey: string | null = fallback?.trailer_key ?? null;

  if (TMDB_API_KEY && tmdbId) {
    try {
      const append = mediaType === 'tv' ? 'videos,external_ids,credits' : 'videos';
      const detailRes = await fetch(
        `${TMDB_BASE_URL}/${mediaType}/${encodeURIComponent(tmdbId)}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=${append}`
      );
      if (detailRes.ok) {
        const d = await detailRes.json();
        const resolvedTitle = mediaType === 'tv' ? d?.name || d?.original_name : d?.title || d?.original_title;
        if (resolvedTitle) title = String(resolvedTitle).trim();

        const rawDate = mediaType === 'tv' ? d?.first_air_date : d?.release_date;
        const parsedYear = parseYear(rawDate, 0);
        if (parsedYear > 0) year = parsedYear;

        if (Array.isArray(d?.genres) && d.genres.length > 0) {
          genre = d.genres.map((g: any) => g?.name).filter(Boolean).join(', ');
        }
        if (mediaType === 'tv') {
          const tvDur = formatTvDuration(d);
          if (tvDur) duration = tvDur;
        } else if (typeof d?.runtime === 'number' && d.runtime > 0) {
          duration = `${d.runtime}m`;
        }
        if (typeof d?.overview === 'string' && d.overview.trim()) {
          synopsis = d.overview.trim();
        }
        if (d?.poster_path) {
          posterUrl = `https://image.tmdb.org/t/p/w500${d.poster_path}`;
        }
        if (typeof d?.vote_average === 'number') {
          rating = parseFloat(d.vote_average.toFixed(1));
        }
        const resolvedImdb = mediaType === 'tv' ? d?.external_ids?.imdb_id : d?.imdb_id;
        if (resolvedImdb) {
          imdbId = String(resolvedImdb);
        }
        const foundTrailer = extractYoutubeTrailerKey(d?.videos);
        if (foundTrailer) {
          trailerKey = foundTrailer;
        }
      }
    } catch (e) {
      console.error("Failed to fetch media details from TMDB for upsert:", e);
    }
  }

  if (!title) {
    return false;
  }

  try {
    await db
      .insert(movies)
      .values({
        id: idStr,
        title,
        year,
        genre: genre || 'Unknown',
        duration: duration || (mediaType === 'tv' ? '' : '120m'),
        synopsis: synopsis || 'No synopsis available.',
        posterUrl,
        rating,
        imdbId,
        trailerKey,
        mediaType,
      })
      .onConflictDoUpdate({
        target: movies.id,
        set: {
          title,
          year: year || sql`movies.year`,
          genre: genre || sql`movies.genre`,
          duration: duration || sql`movies.duration`,
          synopsis: synopsis || sql`movies.synopsis`,
          posterUrl: posterUrl || sql`movies.poster_url`,
          rating: rating || sql`movies.rating`,
          imdbId: imdbId || sql`movies.imdb_id`,
          trailerKey: trailerKey || sql`movies.trailer_key`,
          mediaType,
        },
      });
    return true;
  } catch (e) {
    console.error("Failed to upsert media into DB:", e);
    return false;
  }
}

export interface ChatMovieRef {
  title: string;
  year?: number;
  type?: MediaType;
}

export async function enrichChatMovies(refs: ChatMovieRef[]): Promise<SearchTMDBMovie[]> {
  if (!TMDB_API_KEY || !Array.isArray(refs) || refs.length === 0) {
    return [];
  }

  // Deduplicate input titles and cap to 6 items per reply
  const uniqueRefs: { title: string; year?: number; type: MediaType }[] = [];
  const seenKeys = new Set<string>();
  for (const ref of refs) {
    const cleanTitle = (ref?.title || "")
      .replace(/\s*[\(\[\{]\d{4}[\)\]\}]\s*$/, "")
      .trim();
    if (!cleanTitle) continue;
    const refType: MediaType = ref?.type === "tv" ? "tv" : "movie";
    const key = `${refType}:${cleanTitle.toLowerCase()}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    const parsedYear =
      typeof ref.year === "number" && Number.isInteger(ref.year) && ref.year >= 1888 && ref.year <= 2100
        ? ref.year
        : undefined;
    uniqueRefs.push({ title: cleanTitle, year: parsedYear, type: refType });
    if (uniqueRefs.length >= 6) break;
  }

  if (uniqueRefs.length === 0) return [];

  const searchSingleType = async (
    ref: { title: string; year?: number },
    targetType: MediaType
  ): Promise<SearchTMDBMovie | null> => {
    const fetchMatch = async (withYear: boolean) => {
      const params = new URLSearchParams({
        api_key: TMDB_API_KEY!,
        query: ref.title,
        include_adult: "false",
        language: "en-US",
        page: "1",
      });
      if (withYear && ref.year) {
        params.set(targetType === "tv" ? "first_air_date_year" : "primary_release_year", String(ref.year));
      }
      const res = await fetch(`${TMDB_BASE_URL}/search/${targetType}?${params.toString()}`);
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data?.results) ? data.results : [];
    };

    let candidates = await fetchMatch(Boolean(ref.year));
    if (candidates.length === 0 && ref.year) {
      candidates = await fetchMatch(false);
    }

    if (candidates.length === 0) return null;

    const getName = (item: any) =>
      targetType === "tv"
        ? typeof item?.name === "string"
          ? item.name.trim()
          : ""
        : typeof item?.title === "string"
        ? item.title.trim()
        : "";

    const targetLower = ref.title.toLowerCase();
    const match =
      candidates.find(
        (item: any) => item?.id && item?.poster_path && getName(item).toLowerCase() === targetLower
      ) ||
      candidates.find((item: any) => item?.id && item?.poster_path && getName(item)) ||
      candidates.find((item: any) => item?.id && getName(item));

    if (!match) return null;

    const entry = normalizeSearchEntry(match, targetType);
    if (!entry) return null;
    if (!entry.year && ref.year) {
      entry.year = ref.year;
    }
    return entry;
  };

  const settled = await Promise.allSettled(
    uniqueRefs.map(async (ref): Promise<SearchTMDBMovie | null> => {
      const primary = await searchSingleType(ref, ref.type);
      if (primary) return primary;
      const fallbackType: MediaType = ref.type === "tv" ? "movie" : "tv";
      return await searchSingleType(ref, fallbackType);
    })
  );

  const enriched: SearchTMDBMovie[] = [];
  const seenIds = new Set<string>();
  for (const outcome of settled) {
    if (outcome.status !== "fulfilled" || !outcome.value) continue;
    if (seenIds.has(outcome.value.id)) continue;
    seenIds.add(outcome.value.id);
    enriched.push(outcome.value);
  }

  return enriched;
}

export interface RoomDeckMovie {
  id: string;
  title: string;
  year: number;
  genre: string;
  genres: string[];
  duration: string;
  synopsis: string;
  overview: string;
  poster_url: string;
  poster: string;
  rating: number;
  imdb_id: string | null;
  trailer_key: string | null;
  media_type: MediaType;
}

function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export async function fetchRoomDiscoverDeck(
  mediaType: MediaType,
  filters: {
    genres?: number[];
    decade?: DiscoverDecade;
    minRating?: number;
  },
  targetCount: number = 28,
  excludeIds: Set<string> = new Set()
): Promise<RoomDeckMovie[]> {
  const safeTarget = Math.max(1, Math.min(30, Math.floor(targetCount)));
  const genreMap = mediaType === 'tv' ? TV_GENRES : GENRES;
  const explicitGenres = (filters.genres || []).filter(
    (id) => Number.isInteger(id) && Boolean(genreMap[id])
  );
  const hasFilters = Boolean(
    explicitGenres.length > 0 ||
    filters.decade ||
    (typeof filters.minRating === 'number' && Number.isFinite(filters.minRating) && filters.minRating > 0)
  );

  const collected: RoomDeckMovie[] = [];
  const seen = new Set<string>(excludeIds);

  const runDiscoverPass = async (minVotes: number, pagesToFetch: number[]) => {
    if (!TMDB_API_KEY) return;
    const baseParams = new URLSearchParams({
      api_key: TMDB_API_KEY,
      language: 'en-US',
      include_adult: 'false',
      sort_by: 'popularity.desc',
      'vote_count.gte': String(minVotes),
    });
    if (mediaType === 'movie') {
      baseParams.set('include_video', 'false');
    }
    if (explicitGenres.length > 0) {
      baseParams.set('with_genres', explicitGenres.join('|'));
    }
    applyDecadeParams(
      baseParams,
      filters.decade,
      mediaType === 'tv' ? 'first_air_date' : 'primary_release_date'
    );
    if (
      typeof filters.minRating === 'number' &&
      Number.isFinite(filters.minRating) &&
      filters.minRating > 0 &&
      filters.minRating <= 10
    ) {
      baseParams.set('vote_average.gte', String(filters.minRating));
    }

    const endpoint = `${TMDB_BASE_URL}/discover/${mediaType}`;

    for (const p of pagesToFetch) {
      if (collected.length >= safeTarget + 10) break;
      const params = new URLSearchParams(baseParams);
      params.set('page', String(p));
      try {
        const res = await fetch(`${endpoint}?${params.toString()}`);
        if (!res.ok) {
          console.error(`TMDB room discover ${mediaType} error`, res.status, await res.text());
          break;
        }
        const data = await res.json();
        const results = Array.isArray(data?.results) ? data.results : [];
        const totalPages = typeof data?.total_pages === 'number' ? data.total_pages : p;

        for (const item of results) {
          if (!item?.id || !item.poster_path) continue;
          const rawTitle =
            mediaType === 'tv'
              ? item.name || item.original_name
              : item.title || item.original_title;
          const title = typeof rawTitle === 'string' ? rawTitle.trim() : '';
          if (!title) continue;

          const idStr = mediaType === 'tv' ? `tv-${item.id}` : String(item.id);
          if (seen.has(idStr)) continue;
          seen.add(idStr);

          const year = parseYear(
            mediaType === 'tv' ? item.first_air_date : item.release_date,
            0
          );
          const genresList: string[] = (item.genre_ids || [])
            .map((gid: number) => genreMap[gid])
            .filter(Boolean);
          const posterUrl = `https://image.tmdb.org/t/p/w500${item.poster_path}`;
          const overview =
            typeof item.overview === 'string' && item.overview.trim().length > 0
              ? item.overview.trim()
              : 'No synopsis available.';
          const rating = item.vote_average
            ? parseFloat(Number(item.vote_average).toFixed(1))
            : 0;

          collected.push({
            id: idStr,
            title,
            year,
            genre: genresList.join(', ') || 'Unknown',
            genres: genresList,
            duration: '',
            synopsis: overview,
            overview,
            poster_url: posterUrl,
            poster: posterUrl,
            rating,
            imdb_id: null,
            trailer_key: null,
            media_type: mediaType,
          });
        }

        if (p >= totalPages || results.length === 0) {
          break;
        }
      } catch (e) {
        console.error(`Failed to discover TMDB ${mediaType} for room deck`, e);
        break;
      }
    }
  };

  if (TMDB_API_KEY) {
    // When unfiltered, sample page 1 plus a randomized popular page (2-4) so consecutive rooms stay fresh
    const pages = hasFilters
      ? [1, 2, 3]
      : [1, 2 + Math.floor(Math.random() * 3), 2];
    const uniquePages = Array.from(new Set(pages));
    await runDiscoverPass(100, uniquePages);

    if (collected.length < Math.min(safeTarget, 15) && hasFilters) {
      await runDiscoverPass(20, [1, 2]);
    }
  } else {
    // Offline/no-TMDB-key fallback from Neon movies cache
    try {
      const fallbackRes = await db.execute(sql`
        SELECT id, title, year, genre, duration, synopsis, poster_url, rating, imdb_id, trailer_key, media_type
        FROM movies
        WHERE media_type = ${mediaType}
          AND poster_url IS NOT NULL
          AND poster_url != ''
          AND poster_url LIKE 'http%'
        ORDER BY RANDOM()
        LIMIT ${safeTarget + 10}
      `);
      const rows = (fallbackRes.rows || fallbackRes) as any[];
      for (const row of rows) {
        const idStr = String(row.id);
        if (seen.has(idStr) || !row.poster_url) continue;
        seen.add(idStr);
        const genresList =
          typeof row.genre === 'string' && row.genre.trim() && row.genre !== 'Unknown'
            ? row.genre.split(',').map((g: string) => g.trim()).filter(Boolean)
            : [];
        const overview =
          typeof row.synopsis === 'string' && row.synopsis.trim()
            ? row.synopsis.trim()
            : 'No synopsis available.';
        collected.push({
          id: idStr,
          title: String(row.title || '').trim(),
          year: Number(row.year) || 0,
          genre: genresList.join(', ') || 'Unknown',
          genres: genresList,
          duration: typeof row.duration === 'string' ? row.duration : '',
          synopsis: overview,
          overview,
          poster_url: String(row.poster_url),
          poster: String(row.poster_url),
          rating: Number.isFinite(Number(row.rating)) ? parseFloat(Number(row.rating).toFixed(1)) : 0,
          imdb_id: row.imdb_id || null,
          trailer_key: row.trailer_key || null,
          media_type: mediaType,
        });
      }
    } catch (e) {
      console.error('Fallback room deck query failed', e);
    }
  }

  if (collected.length === 0) return [];

  // Lightly shuffle candidate pool so rooms feel fresh, then slice to target size
  shuffleInPlace(collected);
  const selected = collected.slice(0, safeTarget);

  // Batch-hydrate cached duration / imdb_id / trailer_key from Neon in a single fast query
  try {
    const ids = selected.map((m) => m.id);
    const cached = await db
      .select({
        id: movies.id,
        duration: movies.duration,
        imdbId: movies.imdbId,
        trailerKey: movies.trailerKey,
      })
      .from(movies)
      .where(inArray(movies.id, ids));

    const cachedMap = new Map(cached.map((c) => [c.id, c]));
    return selected.map((item) => {
      const hit = cachedMap.get(item.id);
      if (!hit) return item;
      return {
        ...item,
        duration: hit.duration || item.duration,
        imdb_id: hit.imdbId || item.imdb_id,
        trailer_key: hit.trailerKey || item.trailer_key,
      };
    });
  } catch (_) {
    return selected;
  }
}
