import { useState, useEffect, useRef, useCallback, memo } from "react";
import { motion, useMotionValue, useTransform, useAnimation, AnimatePresence, LayoutGroup, useReducedMotion } from "motion/react";
import { Star, X, RotateCcw, Play, SlidersHorizontal, Heart, Meh, ThumbsDown, Bookmark, Check, Info, Keyboard, ExternalLink, Film, Loader2 } from "lucide-react";
import { extractDominantColor } from "../lib/color";
import {
  fetchWithUser,
  fetchOptionalAuth,
  enqueueSwipeMutation,
  setLastSwipeOutcome,
} from "../lib/api";
import { auth } from "../lib/firebase";
import {
  saveGuestSwipe,
  removeGuestSwipe,
  getGuestExcludedMovieIds,
  getGuestExcludedIdsForMediaType,
} from "../lib/guestStore";
import { isTvMedia, getMediaType, getTmdbWebUrl, type MediaType } from "../lib/media";
import { usePageMetaOverride } from "../hooks/usePageMeta";
import WatchProviders from "./WatchProviders";
import UserReviews from "./UserReviews";
import {
  saveMovieSentiment,
  type MovieSentiment,
  type SentimentMovieFallback,
} from "./SentimentPicker";
import SwipeFiltersModal, {
  SwipeFilters,
  DEFAULT_SWIPE_FILTERS,
  countActiveSwipeFilters,
  buildMoviesQueryUrl,
  getValidGenreIdsForMediaType,
} from "./SwipeFiltersModal";
interface Movie {
  id: string;
  title: string;
  year: number;
  genre: string;
  duration: string;
  synopsis: string;
  poster_url: string;
  rating: number;
  imdb_id?: string | null;
  trailer_key?: string | null;
  media_type?: MediaType;
}

type SwipeAction = 'Watched' | 'Pass' | 'Watchlist' | 'Not Interested';

interface SwipeHistoryEntry {
  movieId: string;
  title: string;
  action: SwipeAction;
  previousIndex: number;
}

const MAX_UNDO_HISTORY = 15;
const SWIPE_EXIT_EASE = [0.22, 1, 0.36, 1] as const;

const getMobilePosterUrl = (url?: string | null): string | undefined => {
  if (!url) return undefined;
  return url.replace(
    /^(https?:\/\/image\.tmdb\.org\/t\/p\/)(?:original|w780|w1280)(\/)/i,
    "$1w500$2"
  );
};

const getFiltersKey = (filters: SwipeFilters, mediaType: MediaType): string =>
  JSON.stringify({
    mediaType,
    genres: [...filters.genres].sort((a, b) => a - b),
    decade: filters.decade,
    runtime: mediaType === "movie" ? filters.runtime : null,
    minRating: filters.minRating,
  });

const getAuthKey = (isAuthenticated: boolean, isAuthLoading: boolean): string | null => {
  if (isAuthLoading) return null;
  if (!isAuthenticated) return "local-guest";
  if (auth.currentUser?.uid) return `firebase:${auth.currentUser.uid}`;
  if (typeof window !== "undefined") {
    const guestToken = localStorage.getItem("guest_token");
    if (guestToken) return `guest:${guestToken}`;
  }
  return "authenticated";
};

let cachedMediaType: MediaType = "movie";
let cachedMovies: Movie[] = [];
let cachedCurrentIndex: number = 0;
let cachedPage: number = 1;
let cachedLastFetchedPage: number = 0;
let cachedSwipeHistory: SwipeHistoryEntry[] = [];
let cachedFilters: SwipeFilters = { ...DEFAULT_SWIPE_FILTERS, genres: [] };
let cachedFilterKey: string = getFiltersKey(DEFAULT_SWIPE_FILTERS, "movie");
let cachedAuthKey: string | null = null;
let cachedExhausted: boolean = false;

const areFiltersEqual = (a: SwipeFilters, b: SwipeFilters) =>
  a.decade === b.decade &&
  a.runtime === b.runtime &&
  a.minRating === b.minRating &&
  a.genres.length === b.genres.length &&
  a.genres.every((g, idx) => g === b.genres[idx]);

export default function SwipeView({
  onColorExtracted,
  isSearchOpen = false,
  isAuthenticated = false,
  isAuthLoading = false,
  isSyncingGuest = false,
}: {
  onColorExtracted: (color: string) => void;
  isSearchOpen?: boolean;
  isAuthenticated?: boolean;
  isAuthLoading?: boolean;
  isSyncingGuest?: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();
  const authUserKey = getAuthKey(isAuthenticated, isAuthLoading);
  const initialMediaType: MediaType = cachedMediaType;
  const initialFilterKey = getFiltersKey(cachedFilters, initialMediaType);
  const hasInitialCache =
    cachedMovies.length > 0 &&
    cachedMediaType === initialMediaType &&
    cachedFilterKey === initialFilterKey &&
    cachedAuthKey !== null &&
    cachedAuthKey === authUserKey;

  const [mediaType, setMediaType] = useState<MediaType>(() => initialMediaType);
  const [movies, setMovies] = useState<Movie[]>(() => (hasInitialCache ? cachedMovies : []));
  const [currentIndex, setCurrentIndex] = useState(() => (hasInitialCache ? cachedCurrentIndex : 0));
  const [loading, setLoading] = useState(() => !hasInitialCache);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [page, setPage] = useState(() => (hasInitialCache ? cachedPage : 1));
  const [reloadNonce, setReloadNonce] = useState(0);
  const [selectedMovie, setSelectedMovie] = useState<Movie | null>(null);
  const [isFetching, setIsFetching] = useState(false);
  const [currentTrailerKey, setCurrentTrailerKey] = useState<string | null>(null);
  const [isTrailerLoading, setIsTrailerLoading] = useState(false);
  const [activeTrailerKey, setActiveTrailerKey] = useState<string | null>(null);
  const [detailExtra, setDetailExtra] = useState<{
    cast?: string[];
    duration?: string;
    synopsis?: string;
    imdb_id?: string | null;
  }>({});
  const [isCastLoading, setIsCastLoading] = useState(false);
  const [swipeHistory, setSwipeHistory] = useState<SwipeHistoryEntry[]>(() =>
    hasInitialCache ? cachedSwipeHistory : []
  );
  const [rewindCard, setRewindCard] = useState<{ movieId: string; action: SwipeAction } | null>(null);
  const [undoToast, setUndoToast] = useState<{ id: number; title: string } | null>(null);
  const [activeFilters, setActiveFilters] = useState<SwipeFilters>(() => ({
    ...cachedFilters,
    genres: [...cachedFilters.genres],
  }));
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isExhausted, setIsExhausted] = useState(() => (hasInitialCache ? cachedExhausted : false));
  const [showControlsLegend, setShowControlsLegend] = useState(false);
  const [controlsPinned, setControlsPinned] = useState(false);
  const [pendingSwipe, setPendingSwipe] = useState<{ movieId: string; action: SwipeAction } | null>(null);
  const [sentimentPrompt, setSentimentPrompt] = useState<{
    id: number;
    movieId: string;
    title: string;
    selected: MovieSentiment | null;
    movie: SentimentMovieFallback;
  } | null>(null);

  const controlsLegendRef = useRef<HTMLDivElement | null>(null);
  const mediaTypeRef = useRef<MediaType>(mediaType);
  const moviesRef = useRef<Movie[]>(movies);
  const swipeHistoryRef = useRef<SwipeHistoryEntry[]>(swipeHistory);
  const currentIndexRef = useRef<number>(currentIndex);
  const activeFiltersRef = useRef<SwipeFilters>(activeFilters);
  const isSwipingRef = useRef<boolean>(false);
  const undoToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sentimentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fetchRequestIdRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const isFetchingRef = useRef<boolean>(false);
  const lastFetchedPageRef = useRef<number>(hasInitialCache ? cachedLastFetchedPage : 0);
  const preloadedPostersRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const handleGuestSynced = () => {
      cachedAuthKey = null;
      cachedLastFetchedPage = 0;
      lastFetchedPageRef.current = 0;
      setReloadNonce((n) => n + 1);
    };
    window.addEventListener("watchit:guest-synced", handleGuestSynced);
    return () => window.removeEventListener("watchit:guest-synced", handleGuestSynced);
  }, []);

  useEffect(() => {
    mediaTypeRef.current = mediaType;
    cachedMediaType = mediaType;
  }, [mediaType]);

  useEffect(() => {
    moviesRef.current = movies;
  }, [movies]);

  useEffect(() => {
    activeFiltersRef.current = activeFilters;
    cachedFilters = { ...activeFilters, genres: [...activeFilters.genres] };
  }, [activeFilters]);

  useEffect(() => {
    cachedExhausted = isExhausted;
  }, [isExhausted]);

  useEffect(() => {
    swipeHistoryRef.current = swipeHistory;
    cachedSwipeHistory = swipeHistory;
  }, [swipeHistory]);

  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  useEffect(() => {
    if (!controlsPinned) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (controlsLegendRef.current && !controlsLegendRef.current.contains(e.target as Node)) {
        setControlsPinned(false);
        setShowControlsLegend(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setControlsPinned(false);
        setShowControlsLegend(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [controlsPinned]);

  useEffect(() => {
    return () => {
      if (undoToastTimerRef.current) {
        clearTimeout(undoToastTimerRef.current);
      }
      if (sentimentTimerRef.current) {
        clearTimeout(sentimentTimerRef.current);
      }
    };
  }, []);

  usePageMetaOverride(
    selectedMovie?.title ? `${selectedMovie.title} · WatchIt` : null,
    selectedMovie?.title
      ? ((selectedMovie.synopsis && selectedMovie.synopsis !== 'No synopsis available.'
          ? selectedMovie.synopsis
          : null) || `Explore details, rating, reviews, and trailer for ${selectedMovie.title} on WatchIt.`)
      : null
  );

  useEffect(() => {
    if (!selectedMovie) {
      setCurrentTrailerKey(null);
      setIsTrailerLoading(false);
      setActiveTrailerKey(null);
      setDetailExtra({});
      setIsCastLoading(false);
      return;
    }

    const controller = new AbortController();
    const movieId = selectedMovie.id;
    const key = selectedMovie.trailer_key || (selectedMovie as any).trailerKey;
    if (key) {
      setCurrentTrailerKey(key);
      setIsTrailerLoading(false);
    } else {
      setCurrentTrailerKey(null);
      setIsTrailerLoading(true);
      fetchOptionalAuth(`/api/movies/${encodeURIComponent(movieId)}/trailer`, {
        signal: controller.signal,
      })
        .then(res => res.ok ? res.json() : { trailer_key: null })
        .then(data => {
          if (!controller.signal.aborted) {
            setCurrentTrailerKey(data?.trailer_key || null);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setCurrentTrailerKey(null);
        })
        .finally(() => {
          if (!controller.signal.aborted) setIsTrailerLoading(false);
        });
    }

    setDetailExtra({});
    setIsCastLoading(true);
    fetchOptionalAuth(`/api/movies/${encodeURIComponent(movieId)}/credits`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (controller.signal.aborted || !data) return;
        setDetailExtra({
          cast: Array.isArray(data.cast) ? data.cast : [],
          duration: data.duration || undefined,
          synopsis:
            data.synopsis && data.synopsis !== "No synopsis available."
              ? data.synopsis
              : undefined,
          imdb_id: data.imdb_id || null,
        });
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setIsCastLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [selectedMovie?.id]);

  const selectedMovieRef = useRef(selectedMovie);
  useEffect(() => {
    selectedMovieRef.current = selectedMovie;
  }, [selectedMovie]);

  // Trap back navigation for movie modal
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      const hasMovieModal = !!event.state?.movieModal;
      if (selectedMovieRef.current && !hasMovieModal) {
        setSelectedMovie(null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleSelectMovie = useCallback((m: Movie) => {
    setSelectedMovie(m);
    window.history.pushState({ ...window.history.state, movieModal: true }, '');
  }, []);

  const handleCloseMovie = () => {
    if (window.history.state?.movieModal) {
      window.history.back();
    } else {
      setSelectedMovie(null);
    }
  };

  useEffect(() => {
    if ((!selectedMovie && !activeTrailerKey) || isSearchOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeTrailerKey) {
          setActiveTrailerKey(null);
        } else if (selectedMovie) {
          handleCloseMovie();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedMovie, activeTrailerKey, isSearchOpen]);

  const activeFilterKey = getFiltersKey(activeFilters, mediaType);

  const handleMediaTypeChange = useCallback((nextType: MediaType) => {
    if (nextType === mediaTypeRef.current) return;

    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    fetchRequestIdRef.current += 1;
    isFetchingRef.current = false;

    mediaTypeRef.current = nextType;
    cachedMediaType = nextType;
    setMediaType(nextType);

    // Preserve compatible era/rating/shared genres; drop incompatible genre IDs and movie-only runtime
    const validGenreIds = getValidGenreIdsForMediaType(nextType);
    const nextFilters: SwipeFilters = {
      genres: activeFiltersRef.current.genres.filter((g) => validGenreIds.has(g)),
      decade: activeFiltersRef.current.decade,
      runtime: nextType === "tv" ? null : activeFiltersRef.current.runtime,
      minRating: activeFiltersRef.current.minRating,
    };
    activeFiltersRef.current = nextFilters;
    cachedFilters = { ...nextFilters, genres: [...nextFilters.genres] };
    setActiveFilters(nextFilters);

    if (sentimentTimerRef.current) {
      clearTimeout(sentimentTimerRef.current);
      sentimentTimerRef.current = null;
    }
    setSentimentPrompt(null);

    moviesRef.current = [];
    cachedMovies = [];
    setMovies([]);
    cachedCurrentIndex = 0;
    currentIndexRef.current = 0;
    setCurrentIndex(0);
    cachedSwipeHistory = [];
    swipeHistoryRef.current = [];
    setSwipeHistory([]);
    setRewindCard(null);
    setPendingSwipe(null);
    cachedExhausted = false;
    setIsExhausted(false);
    setFetchError(null);
    setLoading(true);

    cachedPage = 1;
    cachedLastFetchedPage = 0;
    lastFetchedPageRef.current = 0;
    setPage(1);
    setReloadNonce((n) => n + 1);
  }, []);

  const handleApplyFilters = useCallback((nextFilters: SwipeFilters) => {
    const currentMode = mediaTypeRef.current;
    const normalized: SwipeFilters = {
      genres: [...nextFilters.genres].sort((a, b) => a - b),
      decade: nextFilters.decade,
      runtime: currentMode === "tv" ? null : nextFilters.runtime,
      minRating: nextFilters.minRating,
    };

    const currentNormalized: SwipeFilters = {
      ...activeFiltersRef.current,
      genres: [...activeFiltersRef.current.genres].sort((a, b) => a - b),
    };

    if (
      areFiltersEqual(normalized, currentNormalized) &&
      !cachedExhausted &&
      cachedMovies.length > 0 &&
      !fetchError
    ) {
      return;
    }

    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    fetchRequestIdRef.current += 1;
    isFetchingRef.current = false;

    activeFiltersRef.current = normalized;
    cachedFilters = { ...normalized, genres: [...normalized.genres] };
    setActiveFilters(normalized);

    moviesRef.current = [];
    cachedMovies = [];
    setMovies([]);
    cachedCurrentIndex = 0;
    currentIndexRef.current = 0;
    setCurrentIndex(0);
    cachedSwipeHistory = [];
    swipeHistoryRef.current = [];
    setSwipeHistory([]);
    setRewindCard(null);
    setPendingSwipe(null);
    cachedExhausted = false;
    setIsExhausted(false);
    setFetchError(null);
    setLoading(true);

    cachedPage = 1;
    cachedLastFetchedPage = 0;
    lastFetchedPageRef.current = 0;
    setPage(1);
    setReloadNonce((n) => n + 1);
  }, [fetchError]);

  const handleResetFilters = useCallback(() => {
    handleApplyFilters({ ...DEFAULT_SWIPE_FILTERS, genres: [] });
  }, [handleApplyFilters]);

  const handleRetryFetch = useCallback(() => {
    setFetchError(null);
    cachedExhausted = false;
    setIsExhausted(false);
    setLoading(true);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    cachedCurrentIndex = currentIndex;
  }, [currentIndex]);

  useEffect(() => {
    // Wait until auth state (and any in-flight guest sync on sign-in) has settled before requesting /api/movies
    if (!authUserKey || isSyncingGuest) {
      return;
    }

    // Invalidate module-level deck cache if the active session changed (e.g. guest -> signed-in)
    if (cachedAuthKey !== null && cachedAuthKey !== authUserKey) {
      cachedAuthKey = null;
      moviesRef.current = [];
      cachedMovies = [];
      cachedCurrentIndex = 0;
      currentIndexRef.current = 0;
      cachedPage = 1;
      cachedLastFetchedPage = 0;
      lastFetchedPageRef.current = 0;
      cachedSwipeHistory = [];
      swipeHistoryRef.current = [];
      cachedExhausted = false;
      setMovies([]);
      setCurrentIndex(0);
      setSwipeHistory([]);
      setRewindCard(null);
      setIsExhausted(false);
      setFetchError(null);
      if (page !== 1) {
        setPage(1);
        return;
      }
    }

    // Only skip the fetch if real items are already cached for this exact user + mediaType + filter key + page
    const hasCachedDeckForCurrentQuery =
      moviesRef.current.length > 0 &&
      cachedMovies.length > 0 &&
      cachedAuthKey === authUserKey &&
      cachedMediaType === mediaTypeRef.current &&
      cachedFilterKey === activeFilterKey;

    if (hasCachedDeckForCurrentQuery && page <= lastFetchedPageRef.current) {
      setLoading(false);
      setIsFetching(false);
      isFetchingRef.current = false;
      return;
    }

    const shouldReplace = !hasCachedDeckForCurrentQuery || page === 1;
    abortControllerRef.current?.abort();

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const requestId = ++fetchRequestIdRef.current;

    isFetchingRef.current = true;
    setIsFetching(true);
    setFetchError(null);
    if (shouldReplace || moviesRef.current.length === 0) {
      setLoading(true);
    }

    const currentMode = mediaTypeRef.current;
    let url = buildMoviesQueryUrl(page, activeFiltersRef.current, currentMode);
    if (!isAuthenticated) {
      const localExcludes = getGuestExcludedIdsForMediaType(currentMode, 150);
      if (localExcludes.length > 0) {
        url += `&exclude=${encodeURIComponent(localExcludes.join(","))}`;
      }
    }

    fetchOptionalAuth(url, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Failed to fetch ${currentMode === "tv" ? "TV shows" : "movies"} (${res.status})`);
        }
        return res.json();
      })
      .then((data) => {
        if (controller.signal.aborted || requestId !== fetchRequestIdRef.current) return;
        if (!Array.isArray(data)) {
          throw new Error("Unexpected deck payload");
        }

        const localExcludedSet = !isAuthenticated ? getGuestExcludedMovieIds() : null;

        if (shouldReplace) {
          const seen = new Set<string>();
          const uniqueMovies: Movie[] = [];
          for (const m of data) {
            if (m?.id && !seen.has(m.id) && (!localExcludedSet || !localExcludedSet.has(m.id))) {
              seen.add(m.id);
              uniqueMovies.push(m);
            }
          }
          moviesRef.current = uniqueMovies;
          cachedMovies = uniqueMovies;
          cachedMediaType = currentMode;
          cachedFilterKey = activeFilterKey;
          cachedAuthKey = authUserKey;
          setMovies(uniqueMovies);

          const exhausted = uniqueMovies.length === 0;
          cachedExhausted = exhausted;
          setIsExhausted(exhausted);

          if (uniqueMovies.length > 0) {
            lastFetchedPageRef.current = page;
            cachedLastFetchedPage = page;
            cachedPage = page;
          }
        } else {
          const existingIds = new Set(moviesRef.current.map((m) => m.id));
          const newMovies: Movie[] = [];
          for (const m of data) {
            if (m?.id && !existingIds.has(m.id) && (!localExcludedSet || !localExcludedSet.has(m.id))) {
              newMovies.push(m);
              existingIds.add(m.id);
            }
          }
          const updatedMovies = [...moviesRef.current, ...newMovies];
          moviesRef.current = updatedMovies;
          cachedMovies = updatedMovies;
          cachedMediaType = currentMode;
          cachedFilterKey = activeFilterKey;
          cachedAuthKey = authUserKey;
          setMovies(updatedMovies);

          if (data.length === 0 || newMovies.length === 0) {
            cachedExhausted = true;
            setIsExhausted(true);
          }

          lastFetchedPageRef.current = Math.max(lastFetchedPageRef.current, page);
          cachedLastFetchedPage = lastFetchedPageRef.current;
          cachedPage = page;
        }

        setFetchError(null);
      })
      .catch((err) => {
        if (
          controller.signal.aborted ||
          err?.name === "AbortError" ||
          requestId !== fetchRequestIdRef.current
        ) {
          return;
        }
        console.error("Failed to fetch deck batch:", err);
        setFetchError(
          currentMode === "tv"
            ? "Couldn't load TV shows right now. Please try again."
            : "Couldn't load movies right now. Please try again."
        );
      })
      .finally(() => {
        if (requestId === fetchRequestIdRef.current) {
          isFetchingRef.current = false;
          setIsFetching(false);
          setLoading(false);
        }
      });

    return () => {
      fetchRequestIdRef.current += 1;
      controller.abort();
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      isFetchingRef.current = false;
    };
  }, [page, activeFilterKey, mediaType, authUserKey, isAuthenticated, isSyncingGuest, reloadNonce]);

  const showUndoToast = useCallback((title: string) => {
    if (undoToastTimerRef.current) {
      clearTimeout(undoToastTimerRef.current);
    }
    setUndoToast({ id: Date.now(), title });
    undoToastTimerRef.current = setTimeout(() => {
      setUndoToast(null);
      undoToastTimerRef.current = null;
    }, 1800);
  }, []);

  const handleSwipe = useCallback((action: SwipeAction) => {
    const idx = currentIndexRef.current;
    const currentMovie = movies[idx];
    if (!currentMovie) return;

    const movieFallback: SentimentMovieFallback = {
      id: currentMovie.id,
      title: currentMovie.title,
      year: currentMovie.year,
      genre: currentMovie.genre,
      duration: currentMovie.duration,
      synopsis: currentMovie.synopsis,
      overview: currentMovie.synopsis,
      poster_url: currentMovie.poster_url ?? null,
      rating: currentMovie.rating,
      imdb_id: currentMovie.imdb_id ?? null,
      trailer_key: currentMovie.trailer_key ?? null,
      media_type: getMediaType(currentMovie),
    };

    const historyEntry: SwipeHistoryEntry = {
      movieId: currentMovie.id,
      title: currentMovie.title,
      action,
      previousIndex: idx,
    };

    setSwipeHistory(prev => {
      const updated = [...prev, historyEntry].slice(-MAX_UNDO_HISTORY);
      swipeHistoryRef.current = updated;
      cachedSwipeHistory = updated;
      return updated;
    });
    setRewindCard(null);
    setPendingSwipe(null);

    if (sentimentTimerRef.current) {
      clearTimeout(sentimentTimerRef.current);
      sentimentTimerRef.current = null;
    }
    if (action === 'Watched') {
      setSentimentPrompt({
        id: Date.now(),
        movieId: currentMovie.id,
        title: currentMovie.title,
        selected: null,
        movie: movieFallback,
      });
      sentimentTimerRef.current = setTimeout(() => {
        setSentimentPrompt(null);
        sentimentTimerRef.current = null;
      }, 3500);
    } else {
      setSentimentPrompt(null);
    }

    if (!isAuthenticated) {
      saveGuestSwipe(currentMovie.id, action, movieFallback);
    } else {
      enqueueSwipeMutation(currentMovie.id, async () => {
        const sendSwipe = () =>
          fetchWithUser('/api/swipe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              movieId: currentMovie.id,
              action,
              movie: movieFallback,
            }),
          });

        try {
          let res = await sendSwipe();
          if (res.status === 503) {
            await new Promise((resolve) => setTimeout(resolve, 800));
            res = await sendSwipe();
          }
          setLastSwipeOutcome(currentMovie.id, { action, ok: res.ok });
          if (res.ok) {
            window.dispatchEvent(new CustomEvent('watchit:swipe-saved', { detail: { movieId: currentMovie.id, action } }));
          } else {
            console.error(`Swipe request failed (${res.status})`);
          }
        } catch (err) {
          setLastSwipeOutcome(currentMovie.id, { action, ok: false });
          console.error("Swipe request error:", err);
        }
      });
    }

    const nextIdx = idx + 1;
    cachedCurrentIndex = nextIdx;
    currentIndexRef.current = nextIdx;
    setCurrentIndex(nextIdx);

    // Pre-fetch next batch of movies when 6 or fewer cards remain in queue
    if (movies.length - nextIdx <= 6 && !isFetchingRef.current && !cachedExhausted && !fetchError) {
      setPage(p => p + 1);
    }
  }, [movies, fetchError, isAuthenticated]);

  const handleUndo = useCallback(() => {
    if (isSwipingRef.current) return;
    const history = swipeHistoryRef.current;
    if (history.length === 0) return;

    const lastEntry = history[history.length - 1];
    const remaining = history.slice(0, -1);

    swipeHistoryRef.current = remaining;
    cachedSwipeHistory = remaining;
    setSwipeHistory(remaining);

    setRewindCard({ movieId: lastEntry.movieId, action: lastEntry.action });
    cachedCurrentIndex = lastEntry.previousIndex;
    currentIndexRef.current = lastEntry.previousIndex;
    setCurrentIndex(lastEntry.previousIndex);
    showUndoToast(lastEntry.title);
    if (sentimentTimerRef.current) {
      clearTimeout(sentimentTimerRef.current);
      sentimentTimerRef.current = null;
    }
    setSentimentPrompt(null);

    if (!isAuthenticated) {
      removeGuestSwipe(lastEntry.movieId);
      return;
    }

    // Await any in-flight POST for this movie before sending DELETE so DELETE can never overtake POST
    enqueueSwipeMutation(lastEntry.movieId, async () => {
      const sendUndo = () =>
        fetchWithUser(`/api/swipe/${encodeURIComponent(lastEntry.movieId)}`, {
          method: 'DELETE',
        });

      try {
        let res = await sendUndo();
        if (res.status === 503) {
          await new Promise((resolve) => setTimeout(resolve, 800));
          res = await sendUndo();
        }
        setLastSwipeOutcome(lastEntry.movieId, { action: null, ok: res.ok });
        if (res.ok) {
          window.dispatchEvent(new CustomEvent('watchit:swipe-saved', { detail: { movieId: lastEntry.movieId, action: 'Undo' } }));
        } else {
          console.error(`Undo swipe request failed (${res.status})`);
        }
      } catch (err) {
        setLastSwipeOutcome(lastEntry.movieId, { action: null, ok: false });
        console.error("Undo swipe request error:", err);
      }
    });
  }, [showUndoToast, isAuthenticated]);

  const handleQuickSentiment = useCallback((movieId: string, sentiment: MovieSentiment, movie?: SentimentMovieFallback) => {
    if (sentimentTimerRef.current) {
      clearTimeout(sentimentTimerRef.current);
    }
    setSentimentPrompt(prev =>
      prev && prev.movieId === movieId ? { ...prev, selected: sentiment } : prev
    );
    sentimentTimerRef.current = setTimeout(() => {
      setSentimentPrompt(prev => (prev && prev.movieId === movieId ? null : prev));
      sentimentTimerRef.current = null;
    }, 450);

    // Serialized through the shared per-movie queue so it can never race ahead of POST /api/swipe
    saveMovieSentiment(movieId, sentiment, movie ? { movie } : undefined).catch((err) => {
      console.error("Sentiment request error:", err);
    });
  }, []);

  const handleRewindComplete = useCallback((movieId: string) => {
    setRewindCard(prev => (prev && prev.movieId === movieId ? null : prev));
  }, []);

  const handleSwipeStateChange = useCallback((swiping: boolean) => {
    isSwipingRef.current = swiping;
  }, []);

  // Keyboard shortcuts for Undo: Z / Ctrl+Z / Cmd+Z / Backspace
  useEffect(() => {
    const handleUndoKeyDown = (e: KeyboardEvent) => {
      if (selectedMovie || activeTrailerKey || isFilterOpen || isSearchOpen) return;
      if (isSwipingRef.current) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }

      const isZKey = (e.key === 'z' || e.key === 'Z') && !e.altKey;
      const isBackspace = e.key === 'Backspace' && !e.ctrlKey && !e.metaKey && !e.altKey;

      if ((isZKey || isBackspace) && swipeHistoryRef.current.length > 0) {
        e.preventDefault();
        handleUndo();
      }
    };

    window.addEventListener('keydown', handleUndoKeyDown);
    return () => window.removeEventListener('keydown', handleUndoKeyDown);
  }, [selectedMovie, activeTrailerKey, isFilterOpen, isSearchOpen, handleUndo]);

  // Render at most top 2 cards (current + next) to minimize mobile GPU compositing
  const stackMovies = movies.slice(currentIndex, currentIndex + 2);
  const topMovie = stackMovies[0] ?? null;
  const topMoviePosterUrl = getMobilePosterUrl(topMovie?.poster_url);
  const canUndo = swipeHistory.length > 0;
  const activeFilterCount = countActiveSwipeFilters(activeFilters, mediaType);
  const hasActiveFilters = activeFilterCount > 0;
  const mediaLabelPlural = mediaType === "tv" ? "TV shows" : "movies";

  // Preload next 2 poster images at w500 resolution so upcoming cards mount without texture stalls
  useEffect(() => {
    const upcoming = movies.slice(currentIndex + 1, currentIndex + 3);
    if (preloadedPostersRef.current.size > 60) {
      preloadedPostersRef.current.clear();
    }
    for (const item of upcoming) {
      const url = getMobilePosterUrl(item?.poster_url);
      if (!url || preloadedPostersRef.current.has(url)) continue;
      preloadedPostersRef.current.add(url);
      const img = new Image();
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.src = url;
      img.decode?.().catch(() => {});
    }
  }, [movies, currentIndex]);

  const triggerQuickActionSwipe = useCallback(
    (action: SwipeAction) => {
      if (!topMovie || isSwipingRef.current || selectedMovie || isFilterOpen || isSearchOpen) return;
      setPendingSwipe({ movieId: topMovie.id, action });
    },
    [topMovie, selectedMovie, isFilterOpen, isSearchOpen]
  );

  // Automatically request next batch if stack runs empty after consuming loaded cards
  useEffect(() => {
    if (
      authUserKey &&
      !isSyncingGuest &&
      !loading &&
      !isFetching &&
      !isExhausted &&
      !fetchError &&
      movies.length > 0 &&
      stackMovies.length === 0
    ) {
      setPage(p => p + 1);
    }
  }, [authUserKey, isSyncingGuest, movies.length, stackMovies.length, loading, isFetching, isExhausted, fetchError]);

  const isLoadingDeck = loading || (stackMovies.length === 0 && isFetching);
  const isErrorDeck = !isLoadingDeck && stackMovies.length === 0 && Boolean(fetchError);
  const isEmptyDeck = !isLoadingDeck && !isErrorDeck && stackMovies.length === 0;

  return (
    <div className="relative max-w-md mx-auto px-6 pt-2 h-[calc(100dvh-160px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] md:h-[calc(100dvh-168px)] flex flex-col justify-between overflow-visible">
      <h1 className="sr-only">WatchIt — Free AI Movie &amp; TV Discovery &amp; Swipe Deck</h1>

      {/* Adaptive Ambient Backdrop: lightweight static radial gradient on mobile, GPU-composited pre-scaled blur on desktop */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none fixed inset-0 overflow-hidden -z-10"
      >
        <div className="hidden md:block absolute inset-0 overflow-hidden">
          <AnimatePresence mode="sync">
            {!isLoadingDeck && !isErrorDeck && !isEmptyDeck && topMovie?.id && topMoviePosterUrl && (
              <motion.img
                key={topMovie.id}
                src={topMoviePosterUrl}
                alt=""
                decoding="async"
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.22 }}
                exit={{ opacity: 0 }}
                transition={{ duration: prefersReducedMotion ? 0.01 : 0.45, ease: "easeOut" }}
                referrerPolicy="no-referrer"
                className="absolute top-1/4 left-1/4 w-1/2 h-1/2 object-cover blur-3xl scale-[2.4] transform-gpu"
              />
            )}
          </AnimatePresence>
        </div>
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_38%,rgba(255,255,255,0.055)_0%,rgba(12,11,11,0.92)_62%,#0c0b0b_100%)] md:bg-[radial-gradient(ellipse_at_50%_40%,transparent_18%,#0c0b0b_82%)]" />
      </div>

      {/* Rewind Micro-Toast */}
      <AnimatePresence>
        {undoToast && (
          <motion.div
            key={undoToast.id}
            role="status"
            aria-live="polite"
            aria-atomic="true"
            initial={{ opacity: 0, y: -10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="fixed top-[calc(4.25rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[70] pointer-events-none max-w-[88vw]"
          >
            <div className="bg-[#161616]/95 md:bg-[#161616]/90 md:backdrop-blur-xl border border-white/15 text-white/90 text-xs font-medium px-3.5 py-1.5 rounded-full shadow-lg md:shadow-2xl flex items-center gap-2">
              <RotateCcw className="w-3.5 h-3.5 text-yellow-400 shrink-0" aria-hidden="true" />
              <span className="truncate">Rewound · {undoToast.title}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Post-Swipe Sentiment Pill (non-blocking) */}
      <AnimatePresence>
        {sentimentPrompt && (
          <motion.div
            key={sentimentPrompt.id}
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-[5.75rem] left-1/2 -translate-x-1/2 z-[65] pointer-events-none max-w-[92vw]"
          >
            <div
              role="group"
              aria-label={`Rate ${sentimentPrompt.title}`}
              className="pointer-events-auto bg-[#141313]/95 md:backdrop-blur-xl border border-white/15 rounded-full pl-3.5 pr-1.5 py-1.5 shadow-lg md:shadow-2xl flex items-center gap-2.5"
            >
              <span className="text-xs font-medium text-white/80 truncate max-w-[145px] sm:max-w-[195px]">
                {sentimentPrompt.title}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                {([
                  { value: 'loved' as const, label: 'Loved', icon: Heart },
                  { value: 'meh' as const, label: 'Meh', icon: Meh },
                  { value: 'disliked' as const, label: 'Disliked', icon: ThumbsDown },
                ]).map(({ value, label, icon: Icon }) => {
                  const active = sentimentPrompt.selected === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => handleQuickSentiment(sentimentPrompt.movieId, value, sentimentPrompt.movie)}
                      aria-label={label}
                      title={label}
                      aria-pressed={active}
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-1 ${
                        active
                          ? 'bg-white text-black'
                          : 'bg-white/[0.06] text-white/65 hover:bg-white/15 hover:text-white'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${active && value === 'loved' ? 'text-red-500 fill-red-500' : ''}`} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Monochrome Collapsible Controls Legend (Desktop Bottom-Left) */}
      <div
        ref={controlsLegendRef}
        onMouseEnter={() => setShowControlsLegend(true)}
        onMouseLeave={() => {
          if (!controlsPinned) setShowControlsLegend(false);
        }}
        className="hidden lg:flex fixed left-6 bottom-7 z-40 items-end"
      >
        <AnimatePresence>
          {(showControlsLegend || controlsPinned) && (
            <motion.div
              role="region"
              aria-label="Keyboard shortcuts"
              initial={{ opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.96 }}
              transition={{ duration: 0.16 }}
              className="absolute bottom-12 left-0 w-52 bg-[#141313]/95 backdrop-blur-xl border border-white/10 rounded-[12px] p-3.5 shadow-2xl space-y-2"
            >
              <div className="text-[10px] font-semibold uppercase tracking-widest text-white/35 mb-1">
                Controls
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-white/45">Watchlist</span>
                <div className="flex gap-1">
                  <kbd className="w-6 h-6 flex items-center justify-center bg-white/[0.04] rounded-[6px] border border-white/10 font-mono text-[10px] text-white/70">W</kbd>
                  <kbd className="w-6 h-6 flex items-center justify-center bg-white/[0.04] rounded-[6px] border border-white/10 font-mono text-[10px] text-white/70">↑</kbd>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-white/45">Not Watched</span>
                <div className="flex gap-1">
                  <kbd className="w-6 h-6 flex items-center justify-center bg-white/[0.04] rounded-[6px] border border-white/10 font-mono text-[10px] text-white/70">A</kbd>
                  <kbd className="w-6 h-6 flex items-center justify-center bg-white/[0.04] rounded-[6px] border border-white/10 font-mono text-[10px] text-white/70">←</kbd>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-white/45">Ignore</span>
                <div className="flex gap-1">
                  <kbd className="w-6 h-6 flex items-center justify-center bg-white/[0.04] rounded-[6px] border border-white/10 font-mono text-[10px] text-white/70">S</kbd>
                  <kbd className="w-6 h-6 flex items-center justify-center bg-white/[0.04] rounded-[6px] border border-white/10 font-mono text-[10px] text-white/70">↓</kbd>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-white/45">Watched</span>
                <div className="flex gap-1">
                  <kbd className="w-6 h-6 flex items-center justify-center bg-white/[0.04] rounded-[6px] border border-white/10 font-mono text-[10px] text-white/70">D</kbd>
                  <kbd className="w-6 h-6 flex items-center justify-center bg-white/[0.04] rounded-[6px] border border-white/10 font-mono text-[10px] text-white/70">→</kbd>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 mt-1 border-t border-white/10">
                <span className="text-[11px] font-medium text-white/45">Undo</span>
                <kbd className="w-6 h-6 flex items-center justify-center bg-white/[0.04] rounded-[6px] border border-white/10 font-mono text-[10px] text-white/70">Z</kbd>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <button
          type="button"
          onClick={() => {
            setControlsPinned((prev) => {
              const next = !prev;
              setShowControlsLegend(next);
              return next;
            });
          }}
          aria-expanded={showControlsLegend || controlsPinned}
          aria-label="Keyboard controls"
          title="Keyboard controls"
          className={`w-9 h-9 rounded-full backdrop-blur-md border flex items-center justify-center transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
            controlsPinned || showControlsLegend
              ? "bg-white/15 border-white/25 text-white"
              : "bg-white/[0.05] hover:bg-white/15 border-white/10 text-white/55 hover:text-white"
          }`}
        >
          <Keyboard className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Top Row: Left Filter Button + Centered Movies|TV Toggle + Right Rewind Button */}
      <div className="relative z-10 flex items-center justify-between gap-2 mb-2 shrink-0 min-h-[40px]">
        <button
          type="button"
          onClick={() => setIsFilterOpen(true)}
          aria-label={hasActiveFilters ? `Filters (${activeFilterCount} active)` : "Open swipe filters"}
          title={hasActiveFilters ? `Filters (${activeFilterCount} active)` : "Filter swipe deck"}
          className={`relative w-10 h-10 sm:w-11 sm:h-11 rounded-full md:backdrop-blur-md flex items-center justify-center shadow-lg transition-all shrink-0 cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 border ${
            hasActiveFilters
              ? "bg-[#222121] md:bg-white/15 hover:bg-white/20 border-white/25 text-white"
              : "bg-[#171616] md:bg-white/5 hover:bg-white/15 border-white/10 text-white/85 hover:text-white"
          }`}
        >
          <SlidersHorizontal className="w-4 h-4 sm:w-[18px] sm:h-[18px]" aria-hidden="true" />
          {hasActiveFilters && (
            <span
              className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-white text-black text-[10px] font-semibold flex items-center justify-center shadow-md"
              aria-hidden="true"
            >
              {activeFilterCount}
            </span>
          )}
        </button>

        <LayoutGroup id="swipe-media-toggle">
          <div
            role="group"
            aria-label="Deck media type"
            className="inline-flex items-center bg-[#171616] md:bg-white/[0.05] p-1 rounded-full border border-white/10 md:backdrop-blur-md"
          >
            {([
              { value: "movie" as const, label: "Movies" },
              { value: "tv" as const, label: "TV" },
            ]).map((opt) => {
              const active = mediaType === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleMediaTypeChange(opt.value)}
                  aria-pressed={active}
                  className={`relative px-3.5 sm:px-4 py-1.5 rounded-full text-xs tracking-wide transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                    active
                      ? "text-black font-semibold"
                      : "text-white/55 hover:text-white font-medium"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="swipeMediaTypePill"
                      transition={
                        prefersReducedMotion
                          ? { duration: 0.01 }
                          : { type: "spring", stiffness: 420, damping: 32 }
                      }
                      className="absolute inset-0 rounded-full bg-white shadow-sm"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>

        <button
          type="button"
          onClick={handleUndo}
          disabled={!canUndo}
          aria-label={canUndo ? "Undo last swipe" : "No swipes to undo"}
          title={canUndo ? "Undo last swipe (Z)" : "No swipes to undo"}
          className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#171616] md:bg-white/5 hover:bg-white/15 border border-white/10 md:backdrop-blur-md text-white/85 hover:text-white flex items-center justify-center shadow-lg transition-all shrink-0 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
            canUndo
              ? "cursor-pointer active:scale-95"
              : "opacity-30 pointer-events-none"
          }`}
        >
          <RotateCcw className="w-4 h-4 sm:w-[18px] sm:h-[18px]" aria-hidden="true" />
        </button>
      </div>

      {isLoadingDeck ? (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center">
          <motion.div 
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
            className="w-12 h-12 border-4 border-white/10 border-t-[#c9c6c5] rounded-full mb-3"
          />
          <p className="text-white/40 text-xs font-medium animate-pulse">
            {hasActiveFilters
              ? `Finding ${mediaLabelPlural} matching your filters...`
              : `Loading fresh ${mediaLabelPlural}...`}
          </p>
        </div>
      ) : isErrorDeck ? (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-2 text-center">
          <h2 className="text-xl font-display font-semibold text-white mb-2">
            Unable to load {mediaLabelPlural}
          </h2>
          <p className="text-white/55 text-sm mb-5 max-w-xs">
            {fetchError}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handleRetryFetch}
              className="px-5 py-2.5 bg-white hover:bg-white/90 text-black rounded-full text-sm font-semibold transition-all active:scale-95 flex items-center gap-2 cursor-pointer shadow-lg focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" /> Try Again
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-5 py-2.5 bg-white/5 hover:bg-white/15 text-white/80 hover:text-white rounded-full text-sm font-medium transition-all border border-white/10 active:scale-95 cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>
      ) : isEmptyDeck ? (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-2 text-center">
          <h2 className="text-2xl font-display font-bold mb-2">That's a wrap!</h2>
          <p className="text-white/60 mb-5 max-w-xs">
            {hasActiveFilters
              ? `No more unseen ${mediaLabelPlural} match your current filters. Try resetting or widening them.`
              : `No ${mediaLabelPlural} currently in your queue. You can try loading more or head to the chat tab.`}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-5 py-2.5 bg-white hover:bg-white/90 text-black rounded-full text-sm font-semibold transition-all active:scale-95 flex items-center gap-2 cursor-pointer shadow-lg"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" /> Reset Filters
              </button>
            )}
            {canUndo && (
              <button
                type="button"
                onClick={handleUndo}
                className="px-5 py-2.5 bg-white/5 hover:bg-white/15 text-yellow-400 rounded-full text-sm font-semibold transition-all border border-yellow-400/25 active:scale-95 flex items-center gap-2 cursor-pointer shadow-lg"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" /> Undo Last Swipe
              </button>
            )}
            {!hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  moviesRef.current = [];
                  cachedMovies = [];
                  cachedCurrentIndex = 0;
                  currentIndexRef.current = 0;
                  cachedSwipeHistory = [];
                  swipeHistoryRef.current = [];
                  setSwipeHistory([]);
                  setRewindCard(null);
                  cachedExhausted = false;
                  setIsExhausted(false);
                  setFetchError(null);
                  cachedLastFetchedPage = 0;
                  lastFetchedPageRef.current = 0;
                  setCurrentIndex(0);
                  setMovies([]);
                  setLoading(true);
                  setPage(p => p + 1);
                }}
                className="px-5 py-2.5 bg-white/10 hover:bg-white/20 text-white rounded-full text-sm font-semibold transition-all border border-white/10 active:scale-95 flex items-center gap-2 cursor-pointer shadow-lg"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" /> {mediaType === "tv" ? "Load TV Shows" : "Load Movies"}
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* 2-Card Stack Container with strictly defined flex bounds */}
          <div className="relative z-10 w-full flex-1 min-h-0 max-h-[540px] flex items-center justify-center perspective-1000 my-auto overflow-visible">
            {stackMovies.slice().reverse().map((m, revIdx) => {
              const stackIndex = stackMovies.length - 1 - revIdx;
              const isRewoundCard = rewindCard?.movieId === m.id;
              const isPendingCard = pendingSwipe?.movieId === m.id;
              return (
                <Card 
                  key={m.id}
                  movie={m} 
                  stackIndex={stackIndex}
                  onSwipe={handleSwipe} 
                  onColorExtracted={onColorExtracted}
                  onSelectMovie={handleSelectMovie}
                  isActive={!selectedMovie && !isFilterOpen && !isSearchOpen}
                  rewindFromAction={isRewoundCard ? rewindCard.action : null}
                  externalSwipeAction={isPendingCard ? pendingSwipe.action : null}
                  onRewindComplete={handleRewindComplete}
                  onSwipeStateChange={handleSwipeStateChange}
                />
              );
            })}
          </div>

          {/* Minimalist Quick-Action Row Under Deck */}
          <div
            role="group"
            aria-label="Quick actions"
            className="relative z-20 mt-3 pt-0.5 pb-1 shrink-0 flex items-center justify-center gap-3.5"
          >
            <button
              type="button"
              onClick={() => triggerQuickActionSwipe("Pass")}
              aria-label="Not Watched"
              title="Not Watched"
              className="w-11 h-11 rounded-full bg-[#171616] md:bg-white/[0.05] hover:bg-white/15 border border-white/10 md:backdrop-blur-md text-white/75 hover:text-white flex items-center justify-center transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
            >
              <X className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => triggerQuickActionSwipe("Watchlist")}
              aria-label="Add to Watchlist"
              title="Watchlist"
              className="w-11 h-11 rounded-full bg-[#171616] md:bg-white/[0.05] hover:bg-white/15 border border-white/10 md:backdrop-blur-md text-white/75 hover:text-white flex items-center justify-center transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
            >
              <Bookmark className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => triggerQuickActionSwipe("Watched")}
              aria-label="Mark as Watched"
              title="Watched"
              className="w-11 h-11 rounded-full bg-[#171616] md:bg-white/[0.05] hover:bg-white/15 border border-white/10 md:backdrop-blur-md text-white/75 hover:text-white flex items-center justify-center transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
            >
              <Check className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => topMovie && handleSelectMovie(topMovie)}
              aria-label="Inspect Details"
              title="Details"
              className="w-11 h-11 rounded-full bg-[#171616] md:bg-white/[0.05] hover:bg-white/15 border border-white/10 md:backdrop-blur-md text-white/75 hover:text-white flex items-center justify-center transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
            >
              <Info className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
          </div>
        </>
      )}

      <AnimatePresence>
        {selectedMovie && (() => {
          const isTv = isTvMedia(selectedMovie);
          const resolvedDuration = detailExtra.duration || selectedMovie.duration || (isTv ? "" : "120m");
          const resolvedSynopsis =
            detailExtra.synopsis ||
            (selectedMovie.synopsis && selectedMovie.synopsis !== "No synopsis available."
              ? selectedMovie.synopsis
              : "No synopsis available.");
          const resolvedImdbId = detailExtra.imdb_id || selectedMovie.imdb_id || (selectedMovie as any).imdbId || null;
          const resolvedRating = Number(selectedMovie.rating) || 0;
          const genresList = selectedMovie.genre && selectedMovie.genre !== "Unknown"
            ? selectedMovie.genre.split(",").map((g) => g.trim()).filter(Boolean)
            : [];
          const castList = detailExtra.cast || [];

          return (
            <div
              className="fixed inset-0 z-[60] flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
              aria-label={selectedMovie.title}
            >
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="absolute inset-0 bg-black/80 backdrop-blur-sm"
                onClick={handleCloseMovie}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 12 }}
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
                onClick={(e) => e.stopPropagation()}
                className="relative w-full max-w-xl bg-[#141313] border border-white/10 rounded-[16px] overflow-hidden shadow-2xl z-10 flex flex-col max-h-[85dvh] overscroll-contain"
              >
                <button
                  type="button"
                  onClick={handleCloseMovie}
                  className="absolute top-3.5 right-3.5 z-20 p-1.5 rounded-full text-white/45 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>

                <div className="p-5 sm:p-6 pb-8 overflow-y-auto flex-1 custom-scrollbar space-y-5">
                  {/* 1. Header: Poster, Title, Metadata, /10 Rating Badge, Left-Aligned CTAs */}
                  <div className="flex flex-col sm:flex-row gap-4 sm:gap-5 pr-6">
                    <div className="w-24 sm:w-28 aspect-[2/3] rounded-[12px] overflow-hidden bg-white/[0.04] ring-1 ring-white/10 shrink-0 flex items-center justify-center shadow-lg">
                      {selectedMovie.poster_url ? (
                        <img
                          src={getMobilePosterUrl(selectedMovie.poster_url)}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                          alt={`Poster for ${selectedMovie.title}`}
                        />
                      ) : (
                        <Film className="w-6 h-6 text-white/25" aria-hidden="true" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col">
                      <h2 className="text-xl sm:text-2xl font-display font-semibold text-white leading-snug no-underline">
                        {selectedMovie.title}
                      </h2>

                      <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-white/60">
                        {isTv && (
                          <span className="text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 text-white/75">
                            TV
                          </span>
                        )}
                        {selectedMovie.year > 0 && <span>{selectedMovie.year}</span>}
                        {resolvedDuration && (
                          <>
                            {selectedMovie.year > 0 && <span className="text-white/25" aria-hidden="true">·</span>}
                            <span>{resolvedDuration}</span>
                          </>
                        )}
                        {resolvedRating > 0 && (
                          <span className="bg-white/[0.08] border border-white/10 rounded-[8px] px-2.5 py-1 text-sm font-semibold text-white inline-flex items-center gap-1.5 tabular-nums ml-0.5">
                            <Star className="w-3.5 h-3.5 text-[#F5C518] fill-[#F5C518]" aria-hidden="true" />
                            <span>{resolvedRating.toFixed(1)}</span>
                            <span className="text-white/45 font-normal text-xs">/ 10</span>
                          </span>
                        )}
                      </div>

                      {genresList.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2.5">
                          {genresList.slice(0, 4).map((g) => (
                            <span
                              key={g}
                              className="px-2.5 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-[11px] font-medium text-white/70"
                            >
                              {g}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Left-Aligned CTA Buttons */}
                      <div className="flex flex-wrap items-center justify-start gap-2.5 mt-4">
                        {currentTrailerKey ? (
                          <button
                            type="button"
                            onClick={() => setActiveTrailerKey(currentTrailerKey)}
                            className="bg-[#E50914] hover:bg-[#f6121d] text-white font-semibold rounded-[8px] px-4 py-2 text-sm inline-flex items-center gap-2 transition-colors cursor-pointer active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                            Watch Trailer
                          </button>
                        ) : isTrailerLoading ? (
                          <span className="bg-white/[0.05] border border-white/10 text-white/45 font-medium rounded-[8px] px-4 py-2 text-sm inline-flex items-center gap-2">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            Trailer
                          </span>
                        ) : null}

                        {resolvedImdbId ? (
                          <a
                            href={`https://www.imdb.com/title/${resolvedImdbId}/`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bg-[#F5C518] hover:bg-[#e5b614] text-black font-bold rounded-[8px] px-4 py-2 text-sm inline-flex items-center gap-1.5 transition-colors no-underline focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                          >
                            IMDb
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        ) : (
                          <a
                            href={getTmdbWebUrl(selectedMovie)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-white font-semibold rounded-[8px] px-4 py-2 text-sm inline-flex items-center gap-1.5 transition-colors no-underline focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                          >
                            TMDb
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 2. Synopsis */}
                  <div className="space-y-2 pt-4 border-t border-white/10">
                    <h3 className="text-[11px] font-medium uppercase tracking-widest text-white/40">
                      Synopsis
                    </h3>
                    <p className="text-sm text-white/75 leading-relaxed">
                      {resolvedSynopsis}
                    </p>
                  </div>

                  {/* 3. Main Cast */}
                  <div className="space-y-2.5 pt-4 border-t border-white/10">
                    <h3 className="text-[11px] font-medium uppercase tracking-widest text-white/40">
                      Main Cast
                    </h3>
                    {isCastLoading ? (
                      <div className="flex flex-wrap gap-1.5 animate-pulse">
                        {[0, 1, 2, 3].map((i) => (
                          <div key={i} className="h-6 w-24 rounded-[8px] bg-white/[0.06]" />
                        ))}
                      </div>
                    ) : castList.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {castList.map((actor, idx) => (
                          <span
                            key={idx}
                            className="px-2.5 py-1 rounded-[8px] text-xs font-medium text-white/80 bg-white/[0.05] border border-white/[0.08]"
                          >
                            {actor}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-white/40">Cast information unavailable.</p>
                    )}
                  </div>

                  {/* 4. User Reviews */}
                  <UserReviews movieId={selectedMovie.id} />

                  {/* 5. Where to Watch */}
                  <WatchProviders movieId={selectedMovie.id} compact monochrome />
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* In-App Trailer Video Modal */}
      <AnimatePresence>
        {activeTrailerKey && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 sm:p-6 bg-black/90 backdrop-blur-md"
            onClick={() => setActiveTrailerKey(null)}
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.92, opacity: 0, y: 15 }}
              transition={{ duration: 0.2 }}
              className="relative w-full max-w-3xl bg-[#141414] border border-white/10 rounded-md overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#181818]">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse" />
                  <span className="text-xs sm:text-sm font-bold text-white truncate max-w-xs sm:max-w-md">
                    {selectedMovie?.title ? `${selectedMovie.title} - Official Trailer` : "Movie Trailer"}
                  </span>
                </div>
                <button
                  onClick={() => setActiveTrailerKey(null)}
                  className="p-1 rounded-md text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  aria-label="Close trailer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="relative aspect-video w-full bg-black">
                <iframe
                  src={`https://www.youtube.com/embed/${activeTrailerKey}?autoplay=1&rel=0`}
                  title={`${selectedMovie?.title || 'Movie'} Trailer`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full border-0 rounded-b-md"
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Swipe Deck Filters Modal / Bottom Sheet */}
      <SwipeFiltersModal
        isOpen={isFilterOpen}
        mediaType={mediaType}
        filters={activeFilters}
        onClose={() => setIsFilterOpen(false)}
        onApply={handleApplyFilters}
      />
    </div>
  );
}

const Card = memo(function Card({ 
  movie, 
  stackIndex, 
  onSwipe, 
  onColorExtracted, 
  onSelectMovie, 
  isActive = true,
  rewindFromAction = null,
  externalSwipeAction = null,
  onRewindComplete,
  onSwipeStateChange,
}: { 
  movie: Movie; 
  stackIndex: number; 
  onSwipe: (action: SwipeAction) => void; 
  onColorExtracted: (color: string) => void; 
  onSelectMovie?: (movie: Movie) => void; 
  isActive?: boolean;
  rewindFromAction?: SwipeAction | null;
  externalSwipeAction?: SwipeAction | null;
  onRewindComplete?: (movieId: string) => void;
  onSwipeStateChange?: (swiping: boolean) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const isTop = stackIndex === 0;
  const canInteract = isTop && isActive;
  const posterSrc = getMobilePosterUrl(movie.poster_url);

  // Pure compositor-only MotionValues (zero setState during drag)
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, [-220, 220], [-20, 20]);
  const dragOpacity = useTransform(x, [-360, -180, 0, 180, 360], [0, 1, 1, 1, 0]);
  const dragScale = useTransform(x, [-260, 0, 260], [0.92, 1, 0.92]);
  
  const likeOpacity = useTransform(x, [35, 95], [0, 1]);
  const passOpacity = useTransform(x, [-95, -35], [1, 0]);
  const watchlistOpacity = useTransform(y, [-95, -35], [1, 0]);
  const notInterestedOpacity = useTransform(y, [35, 95], [0, 1]);

  const controls = useAnimation();
  const imgRef = useRef<HTMLImageElement>(null);
  const isDragging = useRef(false);

  useEffect(() => {
    return () => {
      if (isDragging.current) {
        onSwipeStateChange?.(false);
      }
    };
  }, [onSwipeStateChange]);

  useEffect(() => {
    if (!canInteract) return;

    const handleKeyDown = async (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isDragging.current) return;

      let action: SwipeAction | null = null;
      let targetX = 0;
      let targetY = 0;

      switch (e.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
          action = 'Watchlist';
          targetY = -850;
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          action = 'Not Interested';
          targetY = 850;
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
          action = 'Pass';
          targetX = -650;
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          action = 'Watched';
          targetX = 650;
          break;
        default:
          return;
      }

      e.preventDefault();
      isDragging.current = true;
      onSwipeStateChange?.(true);
      await controls.start({
        x: targetX,
        y: targetY,
        transition: prefersReducedMotion
          ? { duration: 0.01 }
          : { duration: 0.22, ease: SWIPE_EXIT_EASE },
      });
      isDragging.current = false;
      onSwipeStateChange?.(false);
      onSwipe(action);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canInteract, onSwipe, controls, onSwipeStateChange, prefersReducedMotion]);

  useEffect(() => {
    if (!canInteract || !externalSwipeAction || isDragging.current) return;
    let targetX = 0;
    let targetY = 0;
    if (externalSwipeAction === 'Watchlist') targetY = -850;
    else if (externalSwipeAction === 'Not Interested') targetY = 850;
    else if (externalSwipeAction === 'Pass') targetX = -650;
    else if (externalSwipeAction === 'Watched') targetX = 650;

    isDragging.current = true;
    onSwipeStateChange?.(true);
    let cancelled = false;
    controls
      .start({
        x: targetX,
        y: targetY,
        transition: prefersReducedMotion
          ? { duration: 0.01 }
          : { duration: 0.22, ease: SWIPE_EXIT_EASE },
      })
      .then(() => {
        if (cancelled) return;
        isDragging.current = false;
        onSwipeStateChange?.(false);
        onSwipe(externalSwipeAction);
      });
    return () => {
      cancelled = true;
    };
  }, [canInteract, externalSwipeAction, controls, onSwipe, onSwipeStateChange, prefersReducedMotion]);

  useEffect(() => {
    if (isTop && imgRef.current) {
      extractDominantColor(imgRef.current).then(onColorExtracted);
    }
  }, [posterSrc, isTop, onColorExtracted]);

  const handleDragEnd = async (_: any, info: any) => {
    let swipedAction: SwipeAction | null = null;
    let target: { x?: number; y?: number } | null = null;

    const absX = Math.abs(info.offset.x);
    const absY = Math.abs(info.offset.y);

    if (absX >= absY) {
      if (info.offset.x > 75 || (info.offset.x > 35 && info.velocity.x > 450)) {
        swipedAction = 'Watched';
        target = { x: 650 };
      } else if (info.offset.x < -75 || (info.offset.x < -35 && info.velocity.x < -450)) {
        swipedAction = 'Pass';
        target = { x: -650 };
      }
    } else {
      if (info.offset.y < -75 || (info.offset.y < -35 && info.velocity.y < -450)) {
        swipedAction = 'Watchlist';
        target = { y: -850 };
      } else if (info.offset.y > 75 || (info.offset.y > 35 && info.velocity.y > 450)) {
        swipedAction = 'Not Interested';
        target = { y: 850 };
      }
    }

    if (swipedAction && target) {
      await controls.start({
        ...target,
        transition: prefersReducedMotion
          ? { duration: 0.01 }
          : { duration: 0.22, ease: SWIPE_EXIT_EASE },
      });
      isDragging.current = false;
      onSwipeStateChange?.(false);
      onSwipe(swipedAction);
    } else {
      setTimeout(() => {
        isDragging.current = false;
      }, 90);
      onSwipeStateChange?.(false);
      controls.start({
        x: 0,
        y: 0,
        transition: prefersReducedMotion
          ? { duration: 0.01 }
          : { type: "spring", stiffness: 380, damping: 28 },
      });
    }
  };

  // Subtle 2-card depth offset for the card behind the active card
  const targetScale = stackIndex === 0 ? 1 : 0.96;
  const targetX = stackIndex === 0 ? 0 : -12;
  const targetY = stackIndex === 0 ? 0 : 2;
  const targetRotate = stackIndex === 0 ? 0 : -4;
  const targetOpacity = stackIndex === 0 ? 1 : 0.9;

  // Reverse fly-in initial offset only for the specific card being rewound
  const rewindInitial = (() => {
    if (!rewindFromAction) return null;
    if (prefersReducedMotion) {
      return { scale: targetScale, x: targetX, y: targetY, rotate: targetRotate, opacity: 0 };
    }
    switch (rewindFromAction) {
      case 'Watched':
        return { scale: 0.94, x: 320, y: 0, rotate: 15, opacity: 0 };
      case 'Pass':
        return { scale: 0.94, x: -320, y: 0, rotate: -15, opacity: 0 };
      case 'Watchlist':
        return { scale: 0.94, x: 0, y: -320, rotate: 0, opacity: 0 };
      case 'Not Interested':
        return { scale: 0.94, x: 0, y: 320, rotate: 0, opacity: 0 };
    }
  })();

  return (
    <motion.div
      key={movie.id}
      className="absolute top-0 left-0 w-full h-full overflow-visible"
      style={{
        zIndex: 30 - stackIndex * 10,
        pointerEvents: canInteract ? 'auto' : 'none',
        transformOrigin: "center center"
      }}
      initial={
        rewindInitial ?? {
          scale: targetScale,
          x: targetX,
          y: targetY,
          rotate: targetRotate,
          opacity: targetOpacity
        }
      }
      animate={{
        scale: targetScale,
        x: targetX,
        y: targetY,
        rotate: targetRotate,
        opacity: targetOpacity
      }}
      transition={
        prefersReducedMotion
          ? { duration: 0.01 }
          : {
              type: "spring",
              stiffness: 340,
              damping: 28,
              mass: 0.8
            }
      }
      onAnimationComplete={() => {
        if (rewindFromAction) {
          onRewindComplete?.(movie.id);
        }
      }}
    >
      <motion.div
        drag={canInteract}
        dragMomentum={false}
        onDragStart={() => {
          if (canInteract) {
            isDragging.current = true;
            onSwipeStateChange?.(true);
          }
        }}
        onDragEnd={handleDragEnd}
        onClick={() => {
          if (canInteract && !isDragging.current) {
            onSelectMovie?.(movie);
          }
        }}
        animate={controls}
        style={
          isTop
            ? { x, y, rotate, opacity: dragOpacity, scale: dragScale, willChange: "transform" }
            : undefined
        }
        className={`relative w-full h-full rounded-2xl overflow-hidden shadow-lg md:shadow-2xl border border-white/10 bg-[#141313] select-none ${
          isTop ? 'will-change-transform cursor-grab active:cursor-grabbing touch-none z-10' : 'cursor-default pointer-events-none'
        }`}
      >
        <img 
          ref={imgRef}
          src={posterSrc} 
          draggable={false}
          loading={isTop ? "eager" : "lazy"}
          decoding="async"
          fetchPriority={isTop ? "high" : "low"}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none" 
          alt={movie.title ? `Poster for ${movie.title}` : "Movie poster"} 
          referrerPolicy="no-referrer"
        />
        
        {/* Vibe Overlays */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(0,0,0,0.5)_100%)] pointer-events-none" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#141313] via-transparent to-transparent h-2/3 mt-auto pointer-events-none" />

        {/* Subtle dimming layer for cards sitting behind top card */}
        {!isTop && (
          <div className="absolute inset-0 bg-black/25 pointer-events-none rounded-2xl transition-opacity duration-300" />
        )}

        {/* Dynamic Drag-Only Swipe Feedback Stamps (Top Card Only, zero backdrop-blur for 60fps mobile compositing) */}
        {isTop && (
          <>
            <motion.div
              style={{ opacity: likeOpacity }}
              className="absolute top-7 left-7 bg-black/80 border-2 border-white text-white font-display font-bold text-sm tracking-wider py-1.5 px-3.5 rounded-[10px] -rotate-12 pointer-events-none z-30 shadow-lg md:shadow-xl"
            >
              WATCHED
            </motion.div>
            <motion.div
              style={{ opacity: passOpacity }}
              className="absolute top-7 right-7 bg-black/80 border-2 border-red-400/90 text-red-400 font-display font-bold text-sm tracking-wider py-1.5 px-3.5 rounded-[10px] rotate-12 text-center leading-tight pointer-events-none z-30 shadow-lg md:shadow-xl"
            >
              NOT WATCHED
            </motion.div>
            <motion.div
              style={{ opacity: watchlistOpacity }}
              className="absolute inset-0 flex items-center justify-center pointer-events-none z-30"
            >
              <div className="bg-white text-black font-display font-bold text-sm tracking-wider py-2.5 px-5 rounded-full shadow-lg md:shadow-2xl">
                WATCHLIST
              </div>
            </motion.div>
            <motion.div
              style={{ opacity: notInterestedOpacity }}
              className="absolute inset-0 flex items-center justify-center pointer-events-none z-30"
            >
              <div className="bg-[#141313]/95 border border-white/25 text-white/85 font-display font-bold text-sm tracking-wider py-2.5 px-5 rounded-full shadow-lg md:shadow-2xl">
                IGNORE
              </div>
            </motion.div>
          </>
        )}

        {/* Card Info */}
        <div className="absolute bottom-0 w-full p-6 bg-gradient-to-t from-[#141313] via-[#141313]/90 to-transparent pt-12 z-20">
          <div className="flex justify-between items-end mb-2">
            <h2 className="text-xl md:text-2xl font-display font-bold text-white leading-tight drop-shadow-lg pr-4">{movie.title}</h2>
            {Number(movie.rating) > 0 && (
              <div className="flex items-center gap-1 bg-black/75 border border-white/10 px-2 py-1 rounded-[8px] shrink-0">
                <Star className="w-3.5 h-3.5 fill-[#F5C518] text-[#F5C518]" aria-hidden="true" />
                <span className="text-xs font-bold tabular-nums">{Number(movie.rating).toFixed(1)}</span>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 mb-3 text-sm text-white/60 min-w-0">
            {movie.year > 0 && <span className="shrink-0">{movie.year}</span>}
            {isTvMedia(movie) && (
              <>
                {movie.year > 0 && <span className="w-1 h-1 rounded-full bg-white/25 shrink-0" aria-hidden="true" />}
                <span className="shrink-0 text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 text-white/75 leading-none">
                  TV
                </span>
              </>
            )}
            {movie.genre && (
              <>
                {(movie.year > 0 || isTvMedia(movie)) && <span className="w-1 h-1 rounded-full bg-white/25 shrink-0" aria-hidden="true" />}
                <span className="truncate">{movie.genre}</span>
              </>
            )}
          </div>
          <p className="text-sm text-white/80 line-clamp-2 leading-relaxed">
            {movie.synopsis}
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
});
