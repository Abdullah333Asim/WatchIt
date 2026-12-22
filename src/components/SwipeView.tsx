import { useState, useEffect, useRef, useCallback } from "react";
import { motion, useMotionValue, useTransform, useAnimation, AnimatePresence, LayoutGroup, useReducedMotion } from "motion/react";
import { Star, ArrowLeft, ArrowRight, ArrowUp, ArrowDown, X, RotateCcw, Play, SlidersHorizontal, Heart, Meh, ThumbsDown } from "lucide-react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { extractDominantColor } from "../lib/color";
import { fetchWithUser } from "../lib/api";
import { auth } from "../lib/firebase";
import { isTvMedia, getTmdbWebUrl, type MediaType } from "../lib/media";
import { usePageMetaOverride } from "../hooks/usePageMeta";
import WatchProviders from "./WatchProviders";
import type { MovieSentiment } from "./SentimentPicker";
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

const getFiltersKey = (filters: SwipeFilters, mediaType: MediaType): string =>
  JSON.stringify({
    mediaType,
    genres: [...filters.genres].sort((a, b) => a - b),
    decade: filters.decade,
    runtime: mediaType === "movie" ? filters.runtime : null,
    minRating: filters.minRating,
  });

const getAuthKey = (user: User | null): string | null => {
  if (user?.uid) return `firebase:${user.uid}`;
  if (typeof window !== "undefined") {
    const guestToken = localStorage.getItem("guest_token");
    if (guestToken) return `guest:${guestToken}`;
  }
  return null;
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
const cachedInFlightSwipes = new Map<string, Promise<any>>();

const areFiltersEqual = (a: SwipeFilters, b: SwipeFilters) =>
  a.decade === b.decade &&
  a.runtime === b.runtime &&
  a.minRating === b.minRating &&
  a.genres.length === b.genres.length &&
  a.genres.every((g, idx) => g === b.genres[idx]);

export default function SwipeView({
  onColorExtracted,
  isSearchOpen = false,
}: {
  onColorExtracted: (color: string) => void;
  isSearchOpen?: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();
  const initialAuthKey = getAuthKey(auth.currentUser);
  const initialMediaType: MediaType = cachedMediaType;
  const initialFilterKey = getFiltersKey(cachedFilters, initialMediaType);
  const hasInitialCache =
    cachedMovies.length > 0 &&
    cachedMediaType === initialMediaType &&
    cachedFilterKey === initialFilterKey &&
    cachedAuthKey !== null &&
    cachedAuthKey === initialAuthKey;

  const [mediaType, setMediaType] = useState<MediaType>(() => initialMediaType);
  const [authUserKey, setAuthUserKey] = useState<string | null>(initialAuthKey);
  const [authResolved, setAuthResolved] = useState<boolean>(initialAuthKey !== null);
  const [movies, setMovies] = useState<Movie[]>(() => (hasInitialCache ? cachedMovies : []));
  const [currentIndex, setCurrentIndex] = useState(() => (hasInitialCache ? cachedCurrentIndex : 0));
  const [loading, setLoading] = useState(() => !hasInitialCache);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [page, setPage] = useState(() => (hasInitialCache ? cachedPage : 1));
  const [reloadNonce, setReloadNonce] = useState(0);
  const [selectedMovie, setSelectedMovie] = useState<Movie | null>(null);
  const [isFetching, setIsFetching] = useState(false);
  const [currentTrailerKey, setCurrentTrailerKey] = useState<string | null>(null);
  const [activeTrailerKey, setActiveTrailerKey] = useState<string | null>(null);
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
  const [sentimentPrompt, setSentimentPrompt] = useState<{
    id: number;
    movieId: string;
    title: string;
    selected: MovieSentiment | null;
  } | null>(null);

  const inFlightSwipesRef = useRef<Map<string, Promise<any>>>(cachedInFlightSwipes);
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

  useEffect(() => {
    const syncAuth = (user: User | null) => {
      const nextKey = getAuthKey(user);
      setAuthUserKey(nextKey);
      setAuthResolved(true);
    };
    const currentKey = getAuthKey(auth.currentUser);
    if (currentKey !== null) {
      setAuthUserKey(currentKey);
      setAuthResolved(true);
    }
    const unsubscribe = onAuthStateChanged(auth, syncAuth);
    return unsubscribe;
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
      setActiveTrailerKey(null);
      return;
    }
    const key = selectedMovie.trailer_key || (selectedMovie as any).trailerKey;
    if (key) {
      setCurrentTrailerKey(key);
    } else {
      fetchWithUser(`/api/movies/${selectedMovie.id}/trailer`)
        .then(res => res.ok ? res.json() : { trailer_key: null })
        .then(data => {
          if (data?.trailer_key) {
            setCurrentTrailerKey(data.trailer_key);
          }
        })
        .catch(() => {});
    }
  }, [selectedMovie]);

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

  const handleSelectMovie = (m: Movie) => {
    setSelectedMovie(m);
    window.history.pushState({ ...window.history.state, movieModal: true }, '');
  };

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
    // Wait until authentication is hydrated before requesting /api/movies
    if (!authUserKey) {
      if (authResolved) {
        setLoading(false);
        setFetchError("Sign in to discover movies.");
      }
      return;
    }

    // Invalidate module-level deck cache if the signed-in user changed in-session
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
    const url = buildMoviesQueryUrl(page, activeFiltersRef.current, currentMode);

    fetchWithUser(url, { signal: controller.signal })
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

        if (shouldReplace) {
          const seen = new Set<string>();
          const uniqueMovies: Movie[] = [];
          for (const m of data) {
            if (m?.id && !seen.has(m.id)) {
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
            if (m?.id && !existingIds.has(m.id)) {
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
  }, [page, activeFilterKey, mediaType, authUserKey, authResolved, reloadNonce]);

  const enqueueSwipeMutation = useCallback((movieId: string, task: () => Promise<any>) => {
    const prev = inFlightSwipesRef.current.get(movieId) ?? Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(task)
      .finally(() => {
        if (inFlightSwipesRef.current.get(movieId) === next) {
          inFlightSwipesRef.current.delete(movieId);
        }
      });
    inFlightSwipesRef.current.set(movieId, next);
    return next;
  }, []);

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
      });
      sentimentTimerRef.current = setTimeout(() => {
        setSentimentPrompt(null);
        sentimentTimerRef.current = null;
      }, 3500);
    } else {
      setSentimentPrompt(null);
    }

    enqueueSwipeMutation(currentMovie.id, () =>
      fetchWithUser('/api/swipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ movieId: currentMovie.id, action })
      })
        .then(res => {
          if (res.ok) {
            window.dispatchEvent(new CustomEvent('watchit:swipe-saved', { detail: { movieId: currentMovie.id, action } }));
          }
        })
        .catch(err => {
          console.error("Swipe request error:", err);
        })
    );

    const nextIdx = idx + 1;
    cachedCurrentIndex = nextIdx;
    currentIndexRef.current = nextIdx;
    setCurrentIndex(nextIdx);

    // Pre-fetch next batch of movies when 6 or fewer cards remain in queue
    if (movies.length - nextIdx <= 6 && !isFetchingRef.current && !cachedExhausted && !fetchError) {
      setPage(p => p + 1);
    }
  }, [movies, enqueueSwipeMutation, fetchError]);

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

    // Await any in-flight POST for this movie before sending DELETE so DELETE can never overtake POST
    enqueueSwipeMutation(lastEntry.movieId, () =>
      fetchWithUser(`/api/swipe/${encodeURIComponent(lastEntry.movieId)}`, {
        method: 'DELETE',
      })
        .then(res => {
          if (res.ok) {
            window.dispatchEvent(new CustomEvent('watchit:swipe-saved', { detail: { movieId: lastEntry.movieId, action: 'Undo' } }));
          }
        })
        .catch(err => {
          console.error("Undo swipe request error:", err);
        })
    );
  }, [enqueueSwipeMutation, showUndoToast]);

  const handleQuickSentiment = useCallback((movieId: string, sentiment: MovieSentiment) => {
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

    // Chained after any in-flight POST /api/swipe for this movie so it can never race ahead of the insert
    enqueueSwipeMutation(movieId, () =>
      fetchWithUser(`/api/swipe/${encodeURIComponent(movieId)}/sentiment`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sentiment }),
      })
        .then(res => {
          if (res.ok) {
            window.dispatchEvent(new Event('watchit:swipes-updated'));
            window.dispatchEvent(new CustomEvent('watchit:sentiment-updated', { detail: { movieId, sentiment } }));
          }
        })
        .catch(err => {
          console.error("Sentiment request error:", err);
        })
    );
  }, [enqueueSwipeMutation]);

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

  const stackMovies = movies.slice(currentIndex, currentIndex + 3);
  const canUndo = swipeHistory.length > 0;
  const activeFilterCount = countActiveSwipeFilters(activeFilters, mediaType);
  const hasActiveFilters = activeFilterCount > 0;
  const mediaLabelPlural = mediaType === "tv" ? "TV shows" : "movies";

  // Automatically request next batch if stack runs empty after consuming loaded cards
  useEffect(() => {
    if (
      authUserKey &&
      !loading &&
      !isFetching &&
      !isExhausted &&
      !fetchError &&
      movies.length > 0 &&
      stackMovies.length === 0
    ) {
      setPage(p => p + 1);
    }
  }, [authUserKey, movies.length, stackMovies.length, loading, isFetching, isExhausted, fetchError]);

  const isLoadingDeck = loading || (stackMovies.length === 0 && isFetching);
  const isErrorDeck = !isLoadingDeck && stackMovies.length === 0 && Boolean(fetchError);
  const isEmptyDeck = !isLoadingDeck && !isErrorDeck && stackMovies.length === 0;

  return (
    <div className="relative max-w-md mx-auto px-6 pt-2 h-[calc(100dvh-160px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] md:h-[calc(100dvh-168px)] flex flex-col justify-between overflow-visible">
      <h1 className="sr-only">Swipe & Discover AI Movie Recommendations</h1>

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
            <div className="bg-[#161616]/90 backdrop-blur-xl border border-white/15 text-white/90 text-xs font-medium px-3.5 py-1.5 rounded-full shadow-2xl flex items-center gap-2">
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
              className="pointer-events-auto bg-[#141313]/95 backdrop-blur-xl border border-white/15 rounded-full pl-3.5 pr-1.5 py-1.5 shadow-2xl flex items-center gap-2.5"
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
                      onClick={() => handleQuickSentiment(sentimentPrompt.movieId, value)}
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

      {/* Keyboard Shortcuts Guide (Desktop Only) */}
      <div className="hidden md:flex flex-col fixed left-8 top-1/2 -translate-y-1/2 gap-2 text-white/50 z-50 pointer-events-none">
        <div className="text-[10px] font-bold uppercase tracking-widest text-white/30 mb-0.5">Controls</div>
        <div className="flex items-center gap-2">
          <div className="flex gap-1">
            <kbd className="w-6 h-6 flex items-center justify-center bg-white/5 rounded border border-white/10 font-mono text-[10px] text-white shadow-lg">W</kbd>
            <kbd className="w-6 h-6 flex items-center justify-center bg-white/5 rounded border border-white/10 font-mono text-[10px] text-white shadow-lg">↑</kbd>
          </div>
          <span className="text-[10px] font-medium text-[#f59e0b]">Watchlist</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex gap-1">
            <kbd className="w-6 h-6 flex items-center justify-center bg-white/5 rounded border border-white/10 font-mono text-[10px] text-white shadow-lg">A</kbd>
            <kbd className="w-6 h-6 flex items-center justify-center bg-white/5 rounded border border-white/10 font-mono text-[10px] text-white shadow-lg">←</kbd>
          </div>
          <span className="text-[10px] font-medium text-red-500">Not Watched</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex gap-1">
            <kbd className="w-6 h-6 flex items-center justify-center bg-white/5 rounded border border-white/10 font-mono text-[10px] text-white shadow-lg">S</kbd>
            <kbd className="w-6 h-6 flex items-center justify-center bg-white/5 rounded border border-white/10 font-mono text-[10px] text-white shadow-lg">↓</kbd>
          </div>
          <span className="text-[10px] font-medium">Ignore</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex gap-1">
            <kbd className="w-6 h-6 flex items-center justify-center bg-white/5 rounded border border-white/10 font-mono text-[10px] text-white shadow-lg">D</kbd>
            <kbd className="w-6 h-6 flex items-center justify-center bg-white/5 rounded border border-white/10 font-mono text-[10px] text-white shadow-lg">→</kbd>
          </div>
          <span className="text-[10px] font-medium text-[#00dce5]">Watched</span>
        </div>
        <div className="flex items-center gap-2 pt-1 mt-0.5 border-t border-white/10">
          <div className="flex gap-1">
            <kbd className="w-6 h-6 flex items-center justify-center bg-white/5 rounded border border-white/10 font-mono text-[10px] text-white shadow-lg">Z</kbd>
          </div>
          <span className="text-[10px] font-medium text-yellow-400">Undo</span>
        </div>
      </div>

      {/* Top Row: Left Filter Button + Centered Movies|TV Toggle + Right Rewind Button */}
      <div className="relative flex items-center justify-between gap-2 mb-2 shrink-0 min-h-[40px]">
        <button
          type="button"
          onClick={() => setIsFilterOpen(true)}
          aria-label={hasActiveFilters ? `Filters (${activeFilterCount} active)` : "Open swipe filters"}
          title={hasActiveFilters ? `Filters (${activeFilterCount} active)` : "Filter swipe deck"}
          className={`relative w-10 h-10 sm:w-11 sm:h-11 rounded-full backdrop-blur-md flex items-center justify-center shadow-lg transition-all shrink-0 cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 border ${
            hasActiveFilters
              ? "bg-white/15 hover:bg-white/20 border-white/25 text-white"
              : "bg-white/5 hover:bg-white/15 border-white/10 text-white/85 hover:text-white"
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
            className="inline-flex items-center bg-white/[0.05] p-1 rounded-full border border-white/10 backdrop-blur-md"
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
          className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 backdrop-blur-md text-white/85 hover:text-white flex items-center justify-center shadow-lg transition-all shrink-0 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
            canUndo
              ? "cursor-pointer active:scale-95"
              : "opacity-30 pointer-events-none"
          }`}
        >
          <RotateCcw className="w-4 h-4 sm:w-[18px] sm:h-[18px]" aria-hidden="true" />
        </button>
      </div>

      {!isLoadingDeck && !isErrorDeck && !isEmptyDeck && (
        <div className="flex md:hidden justify-center items-center gap-1 text-white/45 text-[10px] font-bold uppercase tracking-wider mb-1.5 shrink-0">
          <ArrowUp className="w-3 h-3 animate-bounce shrink-0" aria-hidden="true" />
          <span>Swipe up for watchlist</span>
        </div>
      )}

      {isLoadingDeck ? (
        <div className="flex-1 flex flex-col items-center justify-center">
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
        <div className="flex-1 flex flex-col items-center justify-center px-2 text-center">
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
        <div className="flex-1 flex flex-col items-center justify-center px-2 text-center">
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
          {/* Mobile Floating Side Indicators (Isolated from card layout flow) */}
          <div className="md:hidden pointer-events-none absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 z-40 flex flex-col items-center gap-1 text-white/50 animate-pulse">
            <ArrowLeft className="w-5 h-5 mb-0.5 animate-bounce" />
            <span className="text-[10px] font-bold tracking-wider uppercase text-center leading-tight">NOT<br/>WATCHED</span>
          </div>

          <div className="md:hidden pointer-events-none absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 z-40 flex flex-col items-center gap-1 text-white/50 animate-pulse">
            <ArrowRight className="w-5 h-5 mb-0.5 animate-bounce" />
            <span className="text-[10px] font-bold tracking-wider uppercase text-center leading-tight">WATCHED</span>
          </div>

          {/* 3-Card Stack Container with strictly defined flex bounds */}
          <div className="relative w-full flex-1 min-h-0 max-h-[600px] flex items-center justify-center perspective-1000 my-auto overflow-visible">
            {stackMovies.slice().reverse().map((m, revIdx) => {
              const stackIndex = stackMovies.length - 1 - revIdx;
              const isRewoundCard = rewindCard?.movieId === m.id;
              return (
                <Card 
                  key={m.id}
                  movie={m} 
                  stackIndex={stackIndex}
                  onSwipe={handleSwipe} 
                  onColorExtracted={onColorExtracted}
                  onClick={() => handleSelectMovie(m)}
                  isActive={!selectedMovie && !isFilterOpen && !isSearchOpen}
                  rewindFromAction={isRewoundCard ? rewindCard.action : null}
                  onRewindComplete={handleRewindComplete}
                  onSwipeStateChange={handleSwipeStateChange}
                />
              );
            })}
          </div>
        </>
      )}

      <AnimatePresence>
        {selectedMovie && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center px-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
              onClick={handleCloseMovie}
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-lg bg-[#141313] border border-white/10 rounded-2xl overflow-hidden shadow-2xl z-10 flex flex-col max-h-[85dvh] overscroll-contain"
            >
              <button 
                onClick={handleCloseMovie}
                className="absolute top-4 right-4 z-20 bg-black/50 p-2 rounded-full text-white/80 hover:text-white hover:bg-black/80 transition-colors"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="relative h-64 shrink-0">
                <img src={selectedMovie.poster_url || undefined} className="w-full h-full object-cover" alt={selectedMovie.title ? `Poster for ${selectedMovie.title}` : "Movie poster"} />
                <div className="absolute inset-0 bg-gradient-to-t from-[#141313] to-transparent" />
              </div>
              <div className="p-6 overflow-y-auto flex-1 custom-scrollbar [scrollbar-width:thin] [scrollbar-color:#3f3f46_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-[#3f3f46] [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-[#52525b]">
                <div className="flex justify-between items-start gap-4 mb-3">
                  <h2 className="text-2xl font-display font-bold text-white leading-tight flex-1">{selectedMovie.title}</h2>
                  <div className="flex items-center gap-1 bg-white/10 px-2.5 py-1 rounded-lg shrink-0">
                    <Star className="w-4 h-4 fill-yellow-400 text-yellow-400" />
                    <span className="text-sm font-bold">{selectedMovie.rating}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2.5 mb-6">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#c9c6c5] font-medium">
                    {isTvMedia(selectedMovie) && (
                      <span className="text-[10px] font-medium uppercase tracking-wider bg-white/10 text-white/75 py-1 px-2.5 rounded-full border border-white/10">
                        TV
                      </span>
                    )}
                    {selectedMovie.year > 0 && (
                      <span className="bg-white/5 py-1 px-3 rounded-full border border-white/10">{selectedMovie.year}</span>
                    )}
                    {(selectedMovie.duration || !isTvMedia(selectedMovie)) && (
                      <span className="bg-white/5 py-1 px-3 rounded-full border border-white/10">
                        {selectedMovie.duration || "120m"}
                      </span>
                    )}
                    {selectedMovie.genre && (
                      <span className="bg-white/5 py-1 px-3 rounded-full border border-white/10">{selectedMovie.genre}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0 ml-auto">
                    {currentTrailerKey && (
                      <button
                        onClick={() => setActiveTrailerKey(currentTrailerKey)}
                        className="bg-red-600 hover:bg-red-700 text-white text-[11px] sm:text-xs font-bold px-2.5 py-1 rounded-md transition-colors shadow-sm inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Watch Trailer
                      </button>
                    )}
                    {(selectedMovie.imdb_id || (selectedMovie as any).imdbId) ? (
                      <a
                        href={`https://www.imdb.com/title/${selectedMovie.imdb_id || (selectedMovie as any).imdbId}/`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bg-[#F5C518] hover:bg-[#e2b616] text-black text-[11px] sm:text-xs font-bold px-2.5 py-1 rounded-md transition-colors shadow-sm inline-flex items-center gap-1 shrink-0"
                      >
                        Open in IMDb
                      </a>
                    ) : (
                      <a
                        href={getTmdbWebUrl(selectedMovie)}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ backgroundColor: 'rgb(3, 37, 65)' }}
                        className="hover:opacity-90 text-white text-[11px] sm:text-xs font-bold px-2.5 py-1 rounded-md transition-colors shadow-sm inline-flex items-center gap-1 shrink-0"
                      >
                        Open in TMDb
                      </a>
                    )}
                  </div>
                </div>
                <div className="space-y-4">
                  <h3 className="text-xs font-bold tracking-widest text-white/50 uppercase">Synopsis</h3>
                  <p className="text-sm text-white/80 leading-relaxed">
                    {selectedMovie.synopsis}
                  </p>
                </div>
                <WatchProviders movieId={selectedMovie.id} />
                <MovieReviews movieId={selectedMovie.id} />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* In-App Trailer Video Modal */}
      <AnimatePresence>
        {activeTrailerKey && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-6 bg-black/90 backdrop-blur-md"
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

function Card({ 
  movie, 
  stackIndex, 
  onSwipe, 
  onColorExtracted, 
  onClick, 
  isActive = true,
  rewindFromAction = null,
  onRewindComplete,
  onSwipeStateChange,
}: { 
  movie: Movie; 
  stackIndex: number; 
  onSwipe: (action: SwipeAction) => void; 
  onColorExtracted: (color: string) => void; 
  onClick?: () => void; 
  isActive?: boolean;
  rewindFromAction?: SwipeAction | null;
  onRewindComplete?: (movieId: string) => void;
  onSwipeStateChange?: (swiping: boolean) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const isTop = stackIndex === 0;
  const canInteract = isTop && isActive;

  // Drag and swipe motion values (active on top card)
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, [-200, 200], [-30, 30]);
  const dragOpacity = useTransform(x, [-200, -150, 0, 150, 200], [0, 1, 1, 1, 0]);
  const dragScale = useTransform(x, [-200, 0, 200], [0.8, 1, 0.8]);
  
  const likeOpacity = useTransform(x, [25, 75], [0, 1]);
  const passOpacity = useTransform(x, [-75, -25], [1, 0]);
  const watchlistOpacity = useTransform(y, [-75, -25], [1, 0]);
  const notInterestedOpacity = useTransform(y, [25, 75], [0, 1]);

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
          targetY = -1000;
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          action = 'Not Interested';
          targetY = 1000;
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
          action = 'Pass';
          targetX = -1000;
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          action = 'Watched';
          targetX = 1000;
          break;
        default:
          return;
      }

      e.preventDefault();
      isDragging.current = true;
      onSwipeStateChange?.(true);
      await controls.start({ x: targetX, y: targetY, transition: { duration: 0.3 } });
      onSwipeStateChange?.(false);
      onSwipe(action);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canInteract, onSwipe, controls, onSwipeStateChange]);

  useEffect(() => {
    if (isTop && imgRef.current) {
      extractDominantColor(imgRef.current).then(onColorExtracted);
    }
  }, [movie.poster_url, isTop, onColorExtracted]);

  const handleDragEnd = async (_: any, info: any) => {
    let swipedAction: SwipeAction | null = null;
    let target: { x?: number; y?: number } | null = null;

    if (info.offset.x > 75) {
      swipedAction = 'Watched';
      target = { x: 1000 };
    } else if (info.offset.x < -75) {
      swipedAction = 'Pass';
      target = { x: -1000 };
    } else if (info.offset.y < -75) {
      swipedAction = 'Watchlist';
      target = { y: -1000 };
    } else if (info.offset.y > 75) {
      swipedAction = 'Not Interested';
      target = { y: 1000 };
    }

    if (swipedAction && target) {
      await controls.start({ ...target, transition: { duration: 0.3 } });
      isDragging.current = false;
      onSwipeStateChange?.(false);
      onSwipe(swipedAction);
    } else {
      setTimeout(() => {
        isDragging.current = false;
      }, 100);
      onSwipeStateChange?.(false);
      controls.start({ x: 0, y: 0, transition: { type: "spring", stiffness: 300, damping: 20 } });
    }
  };

  // "Messy deck" stacking: alternating rotation & x-offset for depth
  const targetScale = stackIndex === 0 ? 1 : stackIndex === 1 ? 0.96 : 0.92;
  const targetX = stackIndex === 0 ? 0 : stackIndex === 1 ? -12 : 12;
  const targetY = stackIndex === 0 ? 0 : stackIndex === 1 ? 2 : -2;
  const targetRotate = stackIndex === 0 ? 0 : stackIndex === 1 ? -4 : 3;
  const targetOpacity = stackIndex === 2 ? 0.75 : stackIndex === 1 ? 0.9 : 1;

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
      transition={{
        type: "spring",
        stiffness: 320,
        damping: 26,
        mass: 0.8
      }}
      onAnimationComplete={() => {
        if (rewindFromAction) {
          onRewindComplete?.(movie.id);
        }
      }}
    >
      <motion.div
        drag={canInteract}
        dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
        dragElastic={0.8}
        onDragStart={() => {
          if (canInteract) {
            isDragging.current = true;
            onSwipeStateChange?.(true);
          }
        }}
        onDragEnd={handleDragEnd}
        onClick={() => {
          if (canInteract && !isDragging.current) {
            onClick?.();
          }
        }}
        animate={controls}
        style={isTop ? { x, y, rotate, opacity: dragOpacity, scale: dragScale } : undefined}
        className={`relative w-full h-full rounded-2xl overflow-hidden shadow-2xl border border-white/10 bg-[#141313] will-change-transform ${
          isTop ? 'cursor-grab active:cursor-grabbing touch-none z-10' : 'cursor-default pointer-events-none'
        }`}
      >
        <img 
          ref={imgRef}
          src={movie.poster_url || undefined} 
          className="absolute inset-0 w-full h-full object-cover" 
          alt={movie.title ? `Poster for ${movie.title}` : "Movie poster"} 
          referrerPolicy="no-referrer"
        />
        
        {/* Vibe Overlays */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(0,0,0,0.5)_100%)]" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#141313] via-transparent to-transparent h-2/3 mt-auto" />

        {/* Subtle dimming layer for cards sitting behind top card */}
        {!isTop && (
          <div className="absolute inset-0 bg-black/25 pointer-events-none rounded-2xl transition-opacity duration-300" />
        )}

        {/* Swipe Indicators (Top Card Only) */}
        {isTop && (
          <>
            <motion.div style={{ opacity: likeOpacity }} className="absolute top-8 left-8 border-4 border-white text-white font-display font-bold py-2 px-4 rounded-xl -rotate-12 pointer-events-none z-30">
              WATCHED
            </motion.div>
            <motion.div style={{ opacity: passOpacity }} className="absolute top-8 right-8 border-4 border-red-500 text-red-500 font-display font-bold py-2 px-4 rounded-xl rotate-12 text-center text-sm md:text-base leading-tight pointer-events-none z-30">
              NOT WATCHED
            </motion.div>
            <motion.div style={{ opacity: watchlistOpacity }} className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
              <motion.div className="bg-[#f59e0b] text-black font-display font-bold py-3 px-6 rounded-2xl shadow-2xl">
                ADD TO WATCHLIST
              </motion.div>
            </motion.div>
            <motion.div style={{ opacity: notInterestedOpacity }} className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
              <motion.div className="bg-red-500 text-white font-display font-bold py-3 px-6 rounded-2xl shadow-2xl">
                IGNORE
              </motion.div>
            </motion.div>
          </>
        )}

        {/* Card Info */}
        <div className="absolute bottom-0 w-full p-6 bg-gradient-to-t from-[#141313] via-[#141313]/90 to-transparent pt-12 z-20">
          <div className="flex justify-between items-end mb-2">
            <h2 className="text-xl md:text-2xl font-display font-bold text-white leading-tight drop-shadow-lg pr-4">{movie.title}</h2>
            <div className="flex items-center gap-1 bg-black/40 px-2 py-1 rounded-lg shrink-0">
              <Star className="w-4 h-4 fill-yellow-400 text-yellow-400" />
              <span className="text-xs font-bold">{movie.rating}</span>
            </div>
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
}

function MovieReviews({ movieId }: { movieId: string }) {
  const [reviews, setReviews] = useState<{author: string, content: string}[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    fetchWithUser(`/api/movies/${movieId}/reviews`)
      .then(res => res.json())
      .then(data => {
        if (isMounted) {
          setReviews(Array.isArray(data) ? data : []);
          setLoading(false);
        }
      })
      .catch(err => {
        console.error("Failed to fetch reviews", err);
        if (isMounted) {
          setReviews([]);
          setLoading(false);
        }
      });
    return () => { isMounted = false; };
  }, [movieId]);

  if (loading) {
    return (
      <div className="space-y-4 mt-8 border-t border-white/10 pt-6">
        <h3 className="text-xs font-bold tracking-widest text-white/50 uppercase">User Reviews</h3>
        <div className="animate-pulse space-y-3">
          <div className="h-3 bg-white/10 rounded w-1/4"></div>
          <div className="h-8 bg-white/10 rounded w-full"></div>
          <div className="h-3 bg-white/10 rounded w-1/4 mt-4"></div>
          <div className="h-8 bg-white/10 rounded w-full"></div>
        </div>
      </div>
    );
  }

  if (reviews.length === 0) return null;

  return (
    <div className="space-y-4 mt-8 border-t border-white/10 pt-6">
      <h3 className="text-xs font-bold tracking-widest text-white/50 uppercase">User Reviews</h3>
      <div className="space-y-4">
        {reviews.map((r, i) => (
          <div key={i} className="bg-white/5 p-4 rounded-md border border-white/5">
            <div className="text-xs font-bold text-white mb-1.5">{r.author}</div>
            <p className="text-sm text-white/70 italic">"{r.content}"</p>
          </div>
        ))}
      </div>
    </div>
  );
}
