import { useState, useEffect, useRef, useCallback } from "react";
import { motion, useMotionValue, useTransform, useAnimation, AnimatePresence, useReducedMotion } from "motion/react";
import { Star, ArrowLeft, ArrowRight, ArrowUp, ArrowDown, X, RotateCcw, Play } from "lucide-react";
import { extractDominantColor } from "../lib/color";
import { fetchWithUser } from "../lib/api";
import { usePageMetaOverride } from "../hooks/usePageMeta";
import WatchProviders from "./WatchProviders";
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
}

type SwipeAction = 'Watched' | 'Pass' | 'Watchlist' | 'Not Interested';

interface SwipeHistoryEntry {
  movieId: string;
  title: string;
  action: SwipeAction;
  previousIndex: number;
}

const MAX_UNDO_HISTORY = 15;

let cachedMovies: Movie[] = [];
let cachedCurrentIndex: number = 0;
let cachedPage: number = 1;
let initialFetched: boolean = false;
let cachedSwipeHistory: SwipeHistoryEntry[] = [];
const cachedInFlightSwipes = new Map<string, Promise<any>>();

const preloadMovies = async () => {
  if (initialFetched) return;
  try {
    const res = await fetchWithUser(`/api/movies?page=${cachedPage}`);
    if (!res.ok) return;
    const data = await res.json();
    if (!Array.isArray(data)) return;
    const existingIds = new Set(cachedMovies.map(m => m.id));
    const newMovies: Movie[] = [];
    for (const m of data) {
      if (!existingIds.has(m.id)) {
        newMovies.push(m);
        existingIds.add(m.id);
      }
    }
    cachedMovies = [...cachedMovies, ...newMovies];
    initialFetched = true;
  } catch (err) {
    console.error("Preload movies error:", err);
  }
};

export default function SwipeView({ onColorExtracted }: { onColorExtracted: (color: string) => void }) {
  const [movies, setMovies] = useState<Movie[]>(cachedMovies);
  const [currentIndex, setCurrentIndex] = useState(cachedCurrentIndex);
  const [loading, setLoading] = useState(!initialFetched && cachedMovies.length === 0);
  const [page, setPage] = useState(cachedPage);
  const [selectedMovie, setSelectedMovie] = useState<Movie | null>(null);
  const [isFetching, setIsFetching] = useState(false);
  const [currentTrailerKey, setCurrentTrailerKey] = useState<string | null>(null);
  const [activeTrailerKey, setActiveTrailerKey] = useState<string | null>(null);
  const [swipeHistory, setSwipeHistory] = useState<SwipeHistoryEntry[]>(cachedSwipeHistory);
  const [rewindCard, setRewindCard] = useState<{ movieId: string; action: SwipeAction } | null>(null);
  const [undoToast, setUndoToast] = useState<{ id: number; title: string } | null>(null);

  const inFlightSwipesRef = useRef<Map<string, Promise<any>>>(cachedInFlightSwipes);
  const swipeHistoryRef = useRef<SwipeHistoryEntry[]>(swipeHistory);
  const currentIndexRef = useRef<number>(currentIndex);
  const isSwipingRef = useRef<boolean>(false);
  const undoToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    if (!selectedMovie && !activeTrailerKey) return;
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
  }, [selectedMovie, activeTrailerKey]);

  const isFetchingRef = useRef(false);

  const fetchMovies = (pageNum: number) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    setIsFetching(true);
    fetchWithUser(`/api/movies?page=${pageNum}`)
      .then(res => {
        if (!res.ok) {
          throw new Error(`Failed to fetch movies (${res.status})`);
        }
        return res.json();
      })
      .then(data => {
        if (!Array.isArray(data)) {
          console.warn("Unexpected movies payload:", data);
          return;
        }
        setMovies(prev => {
          const existingIds = new Set(prev.map(m => m.id));
          const newMovies: Movie[] = [];
          for (const m of data) {
            if (!existingIds.has(m.id)) {
              newMovies.push(m);
              existingIds.add(m.id);
            }
          }
          const updatedMovies = [...prev, ...newMovies];
          cachedMovies = updatedMovies;
          return updatedMovies;
        });
        setLoading(false);
        initialFetched = true;
      })
      .catch(err => {
        console.error("Failed to fetch movies batch:", err);
        setLoading(false);
      })
      .finally(() => {
        isFetchingRef.current = false;
        setIsFetching(false);
      });
  };

  const lastFetchedPage = useRef(initialFetched ? cachedPage : 0);

  useEffect(() => {
    cachedCurrentIndex = currentIndex;
  }, [currentIndex]);

  useEffect(() => {
    cachedPage = page;
    if (page === lastFetchedPage.current) {
      return;
    }
    lastFetchedPage.current = page;
    fetchMovies(page);
  }, [page]);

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
    if (movies.length - nextIdx <= 6 && !isFetchingRef.current) {
      setPage(p => p + 1);
    }
  }, [movies, enqueueSwipeMutation]);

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

  const handleRewindComplete = useCallback((movieId: string) => {
    setRewindCard(prev => (prev && prev.movieId === movieId ? null : prev));
  }, []);

  const handleSwipeStateChange = useCallback((swiping: boolean) => {
    isSwipingRef.current = swiping;
  }, []);

  // Keyboard shortcuts for Undo: Z / Ctrl+Z / Cmd+Z / Backspace
  useEffect(() => {
    const handleUndoKeyDown = (e: KeyboardEvent) => {
      if (selectedMovie || activeTrailerKey) return;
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
  }, [selectedMovie, activeTrailerKey, handleUndo]);

  const stackMovies = movies.slice(currentIndex, currentIndex + 3);
  const canUndo = swipeHistory.length > 0;

  // Automatically request next batch if stack runs empty and not currently fetching
  useEffect(() => {
    if (!loading && !isFetching && stackMovies.length === 0) {
      setPage(p => p + 1);
    }
  }, [stackMovies.length, loading, isFetching]);

  const isLoadingDeck = loading || (stackMovies.length === 0 && isFetching);
  const isEmptyDeck = !isLoadingDeck && stackMovies.length === 0;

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

      {/* Top Row: Mobile Swipe-Up Hint + Top-Right Circular Rewind Button */}
      <div className="relative flex items-center justify-between md:justify-end gap-2 mb-2 shrink-0 min-h-[40px]">
        {!isLoadingDeck && !isEmptyDeck ? (
          <div className="flex-1 min-w-0 flex justify-start sm:justify-center items-center gap-1.5 text-white/50 text-[11px] font-bold uppercase tracking-wider animate-pulse md:hidden sm:pl-10">
            <ArrowUp className="w-3.5 h-3.5 animate-bounce shrink-0" aria-hidden="true" />
            <span className="truncate">Swipe up to add to watchlist</span>
          </div>
        ) : (
          <div className="flex-1 md:hidden" />
        )}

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

      {isLoadingDeck ? (
        <div className="flex-1 flex flex-col items-center justify-center">
          <motion.div 
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
            className="w-12 h-12 border-4 border-white/10 border-t-[#c9c6c5] rounded-full mb-3"
          />
          <p className="text-white/40 text-xs font-medium animate-pulse">Loading fresh movies...</p>
        </div>
      ) : isEmptyDeck ? (
        <div className="flex-1 flex flex-col items-center justify-center px-2 text-center">
          <h2 className="text-2xl font-display font-bold mb-2">That's a wrap!</h2>
          <p className="text-white/60 mb-5 max-w-xs">No movies currently in your queue. You can try loading more or head to the chat tab.</p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {canUndo && (
              <button
                type="button"
                onClick={handleUndo}
                className="px-5 py-2.5 bg-white/5 hover:bg-white/15 text-yellow-400 rounded-xl text-sm font-semibold transition-all border border-yellow-400/25 active:scale-95 flex items-center gap-2 cursor-pointer shadow-lg"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" /> Undo Last Swipe
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                cachedMovies = [];
                cachedCurrentIndex = 0;
                currentIndexRef.current = 0;
                cachedSwipeHistory = [];
                swipeHistoryRef.current = [];
                setSwipeHistory([]);
                setRewindCard(null);
                initialFetched = false;
                lastFetchedPage.current = 0;
                setCurrentIndex(0);
                setMovies([]);
                setPage(p => p + 1);
              }}
              className="px-5 py-2.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-sm font-semibold transition-all border border-white/10 active:scale-95 flex items-center gap-2 cursor-pointer shadow-lg"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" /> Load Movies
            </button>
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
                  isActive={!selectedMovie}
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
                    <span className="bg-white/5 py-1 px-3 rounded-full border border-white/10">{selectedMovie.year}</span>
                    <span className="bg-white/5 py-1 px-3 rounded-full border border-white/10">{selectedMovie.duration || "120m"}</span>
                    <span className="bg-white/5 py-1 px-3 rounded-full border border-white/10">{selectedMovie.genre}</span>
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
                        href={`https://www.themoviedb.org/movie/${selectedMovie.id}`}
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
          <div className="flex items-center gap-2 mb-3 text-sm text-white/60">
            <span>{movie.year}</span>
            <span className="w-1 h-1 rounded-full bg-white/20" />
            <span>{movie.genre}</span>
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
