import { db } from "../src/db/index";
import { movies } from "../src/db/schema";
import { sql } from "drizzle-orm";
const TMDB_API_KEY = process.env.TMDB_API_KEY;
const TMDB_BASE_URL = 'https://api.themoviedb.org/3';

const GENRES: Record<number, string> = {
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

           const year = m.release_date ? parseInt(m.release_date.split('-')[0]) : 0;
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
               imdbId: imdbId
             }).onConflictDoUpdate({
               target: movies.id,
               set: {
                 imdbId: imdbId || sql`movies.imdb_id`,
                 duration: duration,
                 rating: m.vote_average ? parseFloat(m.vote_average.toFixed(1)) : 0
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
      const year = m.release_date ? parseInt(m.release_date.split('-')[0]) : (cleanYear ? parseInt(cleanYear) : 0);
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
          if (detailData.videos && Array.isArray(detailData.videos.results)) {
            const trailer = detailData.videos.results.find((v: any) => v.site === 'YouTube' && v.type === 'Trailer' && v.official)
              || detailData.videos.results.find((v: any) => v.site === 'YouTube' && v.type === 'Trailer')
              || detailData.videos.results.find((v: any) => v.site === 'YouTube' && (v.type === 'Teaser' || v.type === 'Clip'));
            if (trailer && trailer.key) {
              trailerKey = trailer.key;
            }
          }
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
          trailerKey: trailerKey
        }).onConflictDoUpdate({
          target: movies.id,
          set: {
            posterUrl: poster_url,
            title: m.title,
            year,
            rating: m.vote_average ? parseFloat(m.vote_average.toFixed(1)) : 0,
            imdbId: imdbId || sql`movies.imdb_id`,
            trailerKey: trailerKey || sql`movies.trailer_key`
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
        trailer_key: trailerKey
      };
    }
  } catch (e) {
    console.error("Failed to search movie", e);
  }
  return null;
}

export async function fetchMovieTrailer(id: string): Promise<string | null> {
  if (!TMDB_API_KEY) return null;
  try {
    const res = await fetch(`${TMDB_BASE_URL}/movie/${encodeURIComponent(id)}/videos?api_key=${TMDB_API_KEY}&language=en-US`);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.results && Array.isArray(data.results)) {
      const trailer = data.results.find((v: any) => v.site === 'YouTube' && v.type === 'Trailer' && v.official)
        || data.results.find((v: any) => v.site === 'YouTube' && v.type === 'Trailer')
        || data.results.find((v: any) => v.site === 'YouTube' && (v.type === 'Teaser' || v.type === 'Clip'));
      if (trailer && trailer.key) {
        return trailer.key;
      }
    }
  } catch (e) {
    console.error("Failed to fetch trailer from TMDB", e);
  }
  return null;
}

const creditsCache = new Map<string, { cast: string[]; duration?: string; synopsis?: string }>();

export async function fetchMovieCredits(id: string): Promise<{ cast: string[]; duration?: string; synopsis?: string }> {
  if (creditsCache.has(id)) {
    return creditsCache.get(id)!;
  }

  let dbDuration: string | undefined;
  let dbSynopsis: string | undefined;
  try {
    const movieRow = (await db.execute(sql`SELECT duration, synopsis FROM movies WHERE id = ${id}`)).rows?.[0] as any;
    if (movieRow) {
      if (movieRow.duration) dbDuration = movieRow.duration;
      if (movieRow.synopsis && movieRow.synopsis !== 'No synopsis available.') dbSynopsis = movieRow.synopsis;
    }
  } catch (_) {}

  if (!TMDB_API_KEY) {
    return { cast: [], duration: dbDuration, synopsis: dbSynopsis };
  }
  try {
    const res = await fetch(`${TMDB_BASE_URL}/movie/${encodeURIComponent(id)}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=credits`);
    if (!res.ok) {
      return { cast: [], duration: dbDuration, synopsis: dbSynopsis };
    }
    const data = await res.json();
    const cast = (data.credits?.cast || [])
      .slice(0, 5)
      .map((c: any) => c.name)
      .filter(Boolean);

    const duration = data.runtime ? `${data.runtime}m` : dbDuration;
    const synopsis = data.overview || dbSynopsis;

    const result = { cast, duration, synopsis };
    creditsCache.set(id, result);

    if (duration || synopsis) {
      try {
        await db.execute(sql`
          UPDATE movies 
          SET 
            duration = COALESCE(NULLIF(duration, ''), ${duration || null}),
            synopsis = CASE WHEN synopsis = 'No synopsis available.' OR synopsis IS NULL THEN ${synopsis || 'No synopsis available.'} ELSE synopsis END
          WHERE id = ${id}
        `);
      } catch (_) {}
    }

    return result;
  } catch (e) {
    console.error("Failed to fetch credits from TMDB", e);
    return { cast: [], duration: dbDuration, synopsis: dbSynopsis };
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

  if (!TMDB_API_KEY) return empty;

  try {
    const now = Date.now();
    let results: Record<string, any> | null = null;
    const cached = providersRawCache.get(id);
    if (cached && cached.expiresAt > now) {
      results = cached.results;
    } else {
      const res = await fetch(
        `${TMDB_BASE_URL}/movie/${encodeURIComponent(id)}/watch/providers?api_key=${TMDB_API_KEY}`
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

export type DiscoverVibe = 'mind-bending' | 'cozy' | 'hidden-gems' | 'adrenaline' | 'acclaimed';
export type DiscoverDecade = '2020s' | '2010s' | '2000s' | '1990s' | 'classic';

export interface MovieDiscoverFilters {
  vibe?: DiscoverVibe;
  genres?: number[];
  decade?: DiscoverDecade;
  maxRuntime?: number;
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

  // Vibe preset mapping
  let vibeGenres: string | null = null;
  let withoutGenres: number[] = [];

  switch (filters.vibe) {
    case 'mind-bending':
      vibeGenres = '878|9648|53';
      params.set('vote_average.gte', '7.0');
      params.set('vote_count.gte', '300');
      break;
    case 'cozy':
      vibeGenres = '35|10751|16|10749';
      withoutGenres = [27, 53];
      params.set('vote_average.gte', '6.8');
      break;
    case 'hidden-gems':
      params.set('vote_average.gte', '7.3');
      params.set('vote_count.gte', '60');
      params.set('vote_count.lte', '1200');
      params.set('sort_by', 'vote_average.desc');
      break;
    case 'adrenaline':
      vibeGenres = '28|12|80';
      params.set('vote_average.gte', '6.5');
      params.set('vote_count.gte', '250');
      break;
    case 'acclaimed':
      params.set('vote_average.gte', '7.8');
      params.set('vote_count.gte', '1000');
      params.set('sort_by', 'vote_average.desc');
      break;
  }

  // Genre mapping: explicit genres take priority cleanly (pipe OR-logic) so vibe + genre combos never yield empty intersections
  const explicitGenres = (filters.genres || []).filter((id) => Number.isInteger(id) && id > 0);
  if (explicitGenres.length > 0) {
    params.set('with_genres', explicitGenres.join('|'));
    // Remove any explicitly requested genre from vibe's without_genres so TMDB doesn't contradict itself
    withoutGenres = withoutGenres.filter((id) => !explicitGenres.includes(id));
  } else if (vibeGenres) {
    params.set('with_genres', vibeGenres);
  }

  if (withoutGenres.length > 0) {
    params.set('without_genres', withoutGenres.join(','));
  }

  // Decade mapping
  switch (filters.decade) {
    case '2020s':
      params.set('primary_release_date.gte', '2020-01-01');
      params.set('primary_release_date.lte', '2029-12-31');
      break;
    case '2010s':
      params.set('primary_release_date.gte', '2010-01-01');
      params.set('primary_release_date.lte', '2019-12-31');
      break;
    case '2000s':
      params.set('primary_release_date.gte', '2000-01-01');
      params.set('primary_release_date.lte', '2009-12-31');
      break;
    case '1990s':
      params.set('primary_release_date.gte', '1990-01-01');
      params.set('primary_release_date.lte', '1999-12-31');
      break;
    case 'classic':
      params.set('primary_release_date.lte', '1989-12-31');
      break;
  }

  // Max runtime mapping (plus minimum 40m floor to avoid short clips)
  if (typeof filters.maxRuntime === 'number' && filters.maxRuntime >= 40) {
    params.set('with_runtime.lte', String(Math.floor(filters.maxRuntime)));
    params.set('with_runtime.gte', '40');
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
      const year = m.release_date ? parseInt(m.release_date.split('-')[0], 10) || 0 : 0;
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
        }).onConflictDoUpdate({
          target: movies.id,
          set: {
            imdbId: imdbId || sql`movies.imdb_id`,
            duration,
            rating,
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
        rating,
        imdb_id: imdbId,
        trailer_key: trailerKey,
      };
    })
  );

  return enriched;
}

