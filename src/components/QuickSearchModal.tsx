import {
  useState,
  useEffect,
  useRef,
  useCallback,
  useId,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Search,
  X,
  Bookmark,
  Check,
  ArrowLeft,
  Play,
  ExternalLink,
  Film,
  Star,
  Loader2,
} from "lucide-react";
import { fetchWithUser, fetchOptionalAuth, enqueueSwipeMutation, setLastSwipeOutcome } from "../lib/api";
import { getGuestSwipesMap, saveGuestSwipe, removeGuestSwipe } from "../lib/guestStore";
import { isTvMedia, getMediaType, getTmdbWebUrl, type MediaType, type MediaFilter } from "../lib/media";
import WatchProviders from "./WatchProviders";
import UserReviews from "./UserReviews";
import SentimentPicker, { type MovieSentiment } from "./SentimentPicker";

export type QuickSearchAction = "Watched" | "Watchlist" | "Pass";

export interface QuickSearchMovie {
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
  media_type?: MediaType;
  userAction: QuickSearchAction | null;
  sentiment?: MovieSentiment | null;
}

interface QuickSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  isAuthenticated?: boolean;
}

const ACTION_BUTTONS: {
  action: QuickSearchAction;
  label: string;
  icon: typeof Bookmark;
}[] = [
  { action: "Watchlist", label: "Watchlist", icon: Bookmark },
  { action: "Watched", label: "Watched", icon: Check },
  { action: "Pass", label: "Not Watched", icon: X },
];

function renderHighlightedTitle(title: string, rawQuery: string) {
  const needle = rawQuery.trim();
  if (!needle) return title;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = title.split(new RegExp(`(${escaped})`, "gi"));
  if (parts.length <= 1) return title;
  const lowerNeedle = needle.toLowerCase();
  return parts.map((part, idx) =>
    part.toLowerCase() === lowerNeedle ? (
      <mark key={idx} className="bg-transparent text-[#F5C518] font-semibold">
        {part}
      </mark>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

export default function QuickSearchModal({
  isOpen,
  onClose,
  isAuthenticated = false,
}: QuickSearchModalProps) {
  const [query, setQuery] = useState("");
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>("all");
  const [results, setResults] = useState<QuickSearchMovie[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const [selectedMovie, setSelectedMovie] = useState<QuickSearchMovie | null>(null);
  const [trailerKey, setTrailerKey] = useState<string | null>(null);
  const [isTrailerLoading, setIsTrailerLoading] = useState(false);
  const [activeTrailerKey, setActiveTrailerKey] = useState<string | null>(null);
  const [detailExtra, setDetailExtra] = useState<{
    duration?: string;
    synopsis?: string;
    imdb_id?: string | null;
    cast?: string[];
  }>({});
  const [actionToast, setActionToast] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchRequestIdRef = useRef(0);
  const prevQueryRef = useRef("");
  const latestActionSeqRef = useRef<Map<string, number>>(new Map());
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputId = useId();
  const listboxId = useId();

  const showActionFeedback = useCallback((message: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setActionToast(message);
    toastTimerRef.current = setTimeout(() => {
      setActionToast(null);
      toastTimerRef.current = null;
    }, 1800);
  }, []);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Manage focus and reset transient view state when opening/closing
  useEffect(() => {
    if (isOpen) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const frame = requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }

    searchAbortRef.current?.abort();
    searchAbortRef.current = null;
    prevQueryRef.current = "";
    setQuery("");
    setMediaFilter("all");
    setResults([]);
    setIsSearching(false);
    setSearchError(null);
    setHasSearched(false);
    setHighlightedIndex(0);
    setSelectedMovie(null);
    setActiveTrailerKey(null);
    setTrailerKey(null);
    setDetailExtra({});
    setActionToast(null);

    if (previousFocusRef.current && previousFocusRef.current.isConnected) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [isOpen]);

  // Refocus search input when navigating back from inline details view
  useEffect(() => {
    if (isOpen && !selectedMovie) {
      const frame = requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [isOpen, selectedMovie]);

  // Debounced search (300ms when typing, instant when toggling All/Movies/TV) with AbortController
  useEffect(() => {
    if (!isOpen) return;

    const trimmed = query.trim();
    const queryChanged = prevQueryRef.current !== trimmed;
    prevQueryRef.current = trimmed;

    if (trimmed.length < 2) {
      searchAbortRef.current?.abort();
      searchAbortRef.current = null;
      searchRequestIdRef.current += 1;
      setResults([]);
      setIsSearching(false);
      setSearchError(null);
      setHasSearched(false);
      setHighlightedIndex(0);
      return;
    }

    setIsSearching(true);
    setSearchError(null);

    const requestId = ++searchRequestIdRef.current;
    const delayMs = queryChanged ? 300 : 0;
    const timer = setTimeout(() => {
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;

      fetchOptionalAuth(
        `/api/search?q=${encodeURIComponent(trimmed)}&type=${encodeURIComponent(mediaFilter)}`,
        {
          signal: controller.signal,
        }
      )
        .then((res) => {
          if (!res.ok) {
            throw new Error(`Search failed (${res.status})`);
          }
          return res.json();
        })
        .then((data) => {
          if (controller.signal.aborted || requestId !== searchRequestIdRef.current) return;
          const rawResults: QuickSearchMovie[] = Array.isArray(data?.results) ? data.results : [];
          const nextResults: QuickSearchMovie[] = !isAuthenticated
            ? (() => {
                const localSwipes = getGuestSwipesMap();
                return rawResults.map((movie) => {
                  const local = localSwipes[movie.id];
                  if (!local) return movie;
                  const mappedAction: QuickSearchAction | null =
                    local.action === "Watched"
                      ? "Watched"
                      : local.action === "Watchlist"
                      ? "Watchlist"
                      : local.action === "Pass"
                      ? "Pass"
                      : null;
                  return {
                    ...movie,
                    userAction: mappedAction,
                    sentiment: mappedAction === "Watched" ? local.sentiment : null,
                  };
                });
              })()
            : rawResults;
          setResults(nextResults);
          setHighlightedIndex(0);
          setHasSearched(true);
          setSearchError(null);
        })
        .catch((err) => {
          if (
            controller.signal.aborted ||
            err?.name === "AbortError" ||
            requestId !== searchRequestIdRef.current
          ) {
            return;
          }
          console.error("Quick search failed:", err);
          setSearchError("Couldn't search right now. Please try again.");
          setHasSearched(true);
        })
        .finally(() => {
          if (requestId === searchRequestIdRef.current) {
            setIsSearching(false);
          }
        });
    }, delayMs);

    return () => {
      clearTimeout(timer);
    };
  }, [query, mediaFilter, isOpen, isAuthenticated]);

  // Scroll highlighted result row smoothly into view
  useEffect(() => {
    if (!isOpen || selectedMovie || results.length === 0) return;
    rowRefs.current[highlightedIndex]?.scrollIntoView({ block: "nearest" });
  }, [highlightedIndex, results.length, isOpen, selectedMovie]);

  // Fetch trailer & credits/IMDb metadata when inspecting a movie inline
  useEffect(() => {
    if (!selectedMovie) {
      setTrailerKey(null);
      setIsTrailerLoading(false);
      setActiveTrailerKey(null);
      setDetailExtra({});
      return;
    }

    const controller = new AbortController();
    const movieId = selectedMovie.id;

    // 1. Trailer lookup
    if (selectedMovie.trailer_key) {
      setTrailerKey(selectedMovie.trailer_key);
      setIsTrailerLoading(false);
    } else {
      setTrailerKey(null);
      setIsTrailerLoading(true);
      fetchOptionalAuth(`/api/movies/${encodeURIComponent(movieId)}/trailer`, {
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : { trailer_key: null }))
        .then((data) => {
          if (controller.signal.aborted) return;
          setTrailerKey(data?.trailer_key || null);
        })
        .catch(() => {
          if (!controller.signal.aborted) setTrailerKey(null);
        })
        .finally(() => {
          if (!controller.signal.aborted) setIsTrailerLoading(false);
        });
    }

    // 2. Runtime, cast, IMDb ID, and full synopsis lookup
    setDetailExtra({});
    fetchOptionalAuth(`/api/movies/${encodeURIComponent(movieId)}/credits`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (controller.signal.aborted || !data) return;
        setDetailExtra({
          duration: data.duration || undefined,
          synopsis:
            data.synopsis && data.synopsis !== "No synopsis available." ? data.synopsis : undefined,
          imdb_id: data.imdb_id || null,
          cast: Array.isArray(data.cast) ? data.cast : undefined,
        });
      })
      .catch(() => {});

    return () => {
      controller.abort();
    };
  }, [selectedMovie?.id]);

  // Keyboard navigation: ArrowUp, ArrowDown, Enter (IME-safe), Escape
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (activeTrailerKey) {
          setActiveTrailerKey(null);
        } else if (selectedMovie) {
          setSelectedMovie(null);
        } else {
          onClose();
        }
        return;
      }

      if (selectedMovie || results.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev + 1) % results.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev - 1 + results.length) % results.length);
      } else if (e.key === "Enter") {
        // IME-safe Enter guard (covers Chrome/Firefox/Edge isComposing + Safari keyCode 229)
        if (e.isComposing || e.keyCode === 229) return;
        const activeTag = document.activeElement?.tagName;
        if (activeTag === "BUTTON" && document.activeElement !== inputRef.current) {
          return;
        }
        const targetMovie = results[highlightedIndex];
        if (targetMovie) {
          e.preventDefault();
          setSelectedMovie(targetMovie);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen, selectedMovie, activeTrailerKey, results, highlightedIndex, onClose]);

  const applyLocalAction = useCallback(
    (movieId: string, nextAction: QuickSearchAction | null) => {
      setResults((prev) =>
        prev.map((m) =>
          m.id === movieId
            ? { ...m, userAction: nextAction, ...(nextAction !== "Watched" ? { sentiment: null } : {}) }
            : m
        )
      );
      setSelectedMovie((prev) =>
        prev && prev.id === movieId
          ? { ...prev, userAction: nextAction, ...(nextAction !== "Watched" ? { sentiment: null } : {}) }
          : prev
      );
    },
    []
  );

  const handleSentimentChange = useCallback(
    (movieId: string, nextSentiment: MovieSentiment | null) => {
      setResults((prev) =>
        prev.map((m) => (m.id === movieId ? { ...m, sentiment: nextSentiment } : m))
      );
      setSelectedMovie((prev) =>
        prev && prev.id === movieId ? { ...prev, sentiment: nextSentiment } : prev
      );
    },
    []
  );

  const handleToggleAction = useCallback(
    (movie: QuickSearchMovie, targetAction: QuickSearchAction, e?: ReactMouseEvent) => {
      if (e) {
        e.stopPropagation();
      }

      const prevAction = movie.userAction;
      const isRemoving = prevAction === targetAction;
      const nextAction: QuickSearchAction | null = isRemoving ? null : targetAction;
      const actionSeq = (latestActionSeqRef.current.get(movie.id) ?? 0) + 1;
      latestActionSeqRef.current.set(movie.id, actionSeq);

      applyLocalAction(movie.id, nextAction);

      const resolvedDuration =
        (selectedMovie?.id === movie.id ? detailExtra.duration : undefined) || movie.duration;
      const resolvedImdbId =
        (selectedMovie?.id === movie.id ? detailExtra.imdb_id : undefined) || movie.imdb_id;
      const resolvedTrailerKey =
        (selectedMovie?.id === movie.id ? trailerKey : undefined) || movie.trailer_key;
      const resolvedSynopsis =
        (selectedMovie?.id === movie.id ? detailExtra.synopsis : undefined) ||
        movie.synopsis ||
        movie.overview;

      const moviePayload = {
        id: movie.id,
        title: movie.title,
        year: movie.year,
        genre: movie.genre,
        genres: movie.genres,
        duration: resolvedDuration,
        synopsis: resolvedSynopsis,
        overview: resolvedSynopsis,
        poster_url: movie.poster_url ?? movie.poster,
        rating: movie.rating,
        imdb_id: resolvedImdbId,
        trailer_key: resolvedTrailerKey,
        media_type: getMediaType(movie),
      };

      const actionLabel =
        nextAction === "Pass"
          ? "Not Watched"
          : nextAction === "Watchlist"
          ? "Watchlist"
          : nextAction === "Watched"
          ? "Watched"
          : null;

      if (!isAuthenticated) {
        if (isRemoving) {
          removeGuestSwipe(movie.id);
        } else {
          saveGuestSwipe(movie.id, targetAction, moviePayload);
        }
        showActionFeedback(actionLabel ? `Saved to ${actionLabel}` : "Removed from list");
        return;
      }

      const performRequest = async () => {
        if (isRemoving) {
          const res = await fetchWithUser(`/api/swipe/${encodeURIComponent(movie.id)}`, {
            method: "DELETE",
          });
          setLastSwipeOutcome(movie.id, { action: null, ok: res.ok });
          if (!res.ok) throw new Error(`Failed to remove status (${res.status})`);
          return;
        }

        const res = await fetchWithUser("/api/swipe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            movieId: movie.id,
            action: targetAction,
            movie: moviePayload,
          }),
        });
        setLastSwipeOutcome(movie.id, { action: targetAction, ok: res.ok });
        if (!res.ok) throw new Error(`Failed to save status (${res.status})`);
      };

      enqueueSwipeMutation(movie.id, performRequest)
        .then(() => {
          window.dispatchEvent(new Event("watchit:swipes-updated"));
          window.dispatchEvent(
            new CustomEvent("watchit:swipe-saved", {
              detail: { movieId: movie.id, action: nextAction ?? "Undo" },
            })
          );
          showActionFeedback(
            actionLabel ? `Saved to ${actionLabel}` : `Removed from list`
          );
        })
        .catch((err) => {
          console.error("Quick search action failed:", err);
          setLastSwipeOutcome(movie.id, { action: nextAction, ok: false });
          if (latestActionSeqRef.current.get(movie.id) === actionSeq) {
            applyLocalAction(movie.id, prevAction);
          }
          showActionFeedback("Couldn't update status");
        });
    },
    [applyLocalAction, detailExtra, isAuthenticated, selectedMovie?.id, showActionFeedback, trailerKey]
  );

  const resolvedDuration = detailExtra.duration || selectedMovie?.duration || "";
  const resolvedSynopsis =
    detailExtra.synopsis ||
    (selectedMovie?.synopsis && selectedMovie.synopsis !== "No synopsis available."
      ? selectedMovie.synopsis
      : selectedMovie?.overview) ||
    "No synopsis available.";
  const resolvedImdbId = detailExtra.imdb_id || selectedMovie?.imdb_id || null;
  const hasActiveQuery = query.trim().length >= 2;
  const showResultsBody =
    hasActiveQuery && (isSearching || hasSearched || results.length > 0 || Boolean(searchError));

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-start justify-center pt-[10vh] sm:pt-[14vh] px-3 sm:px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Quick search movies and TV shows"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
          />

          {/* Command Palette Container */}
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 max-w-xl w-full bg-[#141313] border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[78dvh] overscroll-contain"
          >
            <AnimatePresence mode="wait" initial={false}>
              {!selectedMovie ? (
                <motion.div
                  key="search-results-view"
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -8 }}
                  transition={{ duration: 0.14 }}
                  className="flex flex-col min-h-0 max-h-[78dvh]"
                >
                  {/* Spotlight Search Input Bar + Compact Type Toggle */}
                  <div className={`shrink-0 ${showResultsBody ? "border-b border-white/10" : ""}`}>
                    <div className="flex items-center gap-3 px-4 py-3.5">
                      <label htmlFor={inputId} className="sr-only">
                        Search movies and TV shows
                      </label>
                      {isSearching ? (
                        <Loader2
                          className="w-4 h-4 text-white/50 animate-spin shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <Search className="w-4 h-4 text-white/40 shrink-0" aria-hidden="true" />
                      )}
                      <input
                        id={inputId}
                        ref={inputRef}
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search movies & TV shows..."
                        autoComplete="off"
                        spellCheck={false}
                        role="combobox"
                        aria-expanded={showResultsBody && results.length > 0}
                        aria-controls={listboxId}
                        aria-activedescendant={
                          results[highlightedIndex]
                            ? `${listboxId}-opt-${highlightedIndex}`
                            : undefined
                        }
                        className="flex-1 min-w-0 bg-transparent text-sm text-white placeholder:text-white/35 outline-none"
                      />
                      {query.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setQuery("");
                            inputRef.current?.focus();
                          }}
                          aria-label="Clear search"
                          className="p-1.5 rounded-full text-white/40 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-white/70"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={onClose}
                          aria-label="Close search"
                          className="p-1.5 rounded-full text-white/40 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-white/70"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {query.length > 0 && (
                      <div className="px-4 pb-2.5 flex items-center">
                        <div
                          role="group"
                          aria-label="Filter search by media type"
                          className="inline-flex items-center bg-white/[0.04] p-0.5 rounded-full border border-white/10"
                        >
                          {([
                            { value: "all" as const, label: "All" },
                            { value: "movie" as const, label: "Movies" },
                            { value: "tv" as const, label: "TV" },
                          ]).map((opt) => {
                            const active = mediaFilter === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() => setMediaFilter(opt.value)}
                                aria-pressed={active}
                                className={`px-2.5 py-1 rounded-full text-[11px] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-1 ${
                                  active
                                    ? "bg-white text-black font-semibold"
                                    : "text-white/55 hover:text-white font-medium"
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Results Area (Collapsed in empty state) */}
                  {showResultsBody && (
                    <div
                      id={listboxId}
                      role="listbox"
                      aria-label="Movie search results"
                      className="overflow-y-auto flex-1 custom-scrollbar"
                    >
                      {searchError ? (
                        <p className="text-sm text-white/40 py-8 text-center">{searchError}</p>
                      ) : isSearching && results.length === 0 ? (
                        <div className="p-2 space-y-1">
                          {[0, 1, 2, 3].map((idx) => (
                            <div
                              key={idx}
                              className="flex items-center gap-3 px-2.5 py-2 rounded-[12px] animate-pulse"
                            >
                              <div className="w-10 h-14 rounded-[8px] bg-white/[0.06] shrink-0" />
                              <div className="flex-1 space-y-2">
                                <div className="h-3.5 w-40 bg-white/[0.07] rounded" />
                                <div className="h-2.5 w-24 bg-white/[0.04] rounded" />
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : hasSearched && results.length === 0 ? (
                        <p className="text-sm text-white/40 py-8 text-center">No results found</p>
                      ) : (
                        <div className="p-2 space-y-0.5">
                          {results.map((movie, idx) => {
                            const isHighlighted = idx === highlightedIndex;
                            return (
                              <div
                                key={movie.id}
                                id={`${listboxId}-opt-${idx}`}
                                role="option"
                                aria-selected={isHighlighted}
                                ref={(el) => {
                                  rowRefs.current[idx] = el;
                                }}
                                onMouseEnter={() => setHighlightedIndex(idx)}
                                onClick={() => setSelectedMovie(movie)}
                                className={`group flex items-center gap-3 px-2.5 py-2 rounded-[12px] transition-colors cursor-pointer ${
                                  isHighlighted
                                    ? "bg-white/[0.07]"
                                    : "bg-transparent hover:bg-white/[0.04]"
                                }`}
                              >
                                {/* Compact Poster Thumbnail */}
                                <div className="w-10 h-14 rounded-[8px] overflow-hidden bg-white/[0.04] border border-white/10 shrink-0 flex items-center justify-center">
                                  {movie.poster_url ? (
                                    <img
                                      src={movie.poster_url}
                                      alt={movie.title}
                                      loading="lazy"
                                      decoding="async"
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <Film className="w-4 h-4 text-white/25" aria-hidden="true" />
                                  )}
                                </div>

                                {/* Title + Normalized Silver Metadata */}
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <div className="text-sm font-medium text-white truncate">
                                      {renderHighlightedTitle(movie.title, query)}
                                    </div>
                                    {isTvMedia(movie) && (
                                      <span className="shrink-0 text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 text-white/70">
                                        TV
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 text-xs text-white/45 mt-0.5 min-w-0">
                                    {movie.year > 0 && <span className="shrink-0">{movie.year}</span>}
                                    {movie.rating > 0 && (
                                      <>
                                        {movie.year > 0 && (
                                          <span className="text-white/25 shrink-0" aria-hidden="true">
                                            ·
                                          </span>
                                        )}
                                        <span className="inline-flex items-center gap-1 text-white/65 shrink-0">
                                          <Star
                                            className="w-3 h-3 text-[#F5C518] fill-[#F5C518]"
                                            aria-hidden="true"
                                          />
                                          {movie.rating.toFixed(1)}
                                        </span>
                                      </>
                                    )}
                                    {movie.genres.length > 0 && (
                                      <>
                                        {(movie.year > 0 || movie.rating > 0) && (
                                          <span className="text-white/25 shrink-0" aria-hidden="true">
                                            ·
                                          </span>
                                        )}
                                        <span className="truncate text-white/40">
                                          {movie.genres[0]}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>

                                {/* Compact Icon-Only Circular Quick Actions */}
                                <div
                                  className="flex items-center gap-1 shrink-0"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {ACTION_BUTTONS.map(({ action, label, icon: Icon }) => {
                                    const active = movie.userAction === action;
                                    return (
                                      <button
                                        key={action}
                                        type="button"
                                        onClick={(e) => handleToggleAction(movie, action, e)}
                                        aria-pressed={active}
                                        aria-label={label}
                                        title={active ? `Remove from ${label}` : label}
                                        className={`w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-1 ${
                                          active
                                            ? "bg-white text-black"
                                            : isHighlighted
                                            ? "bg-transparent text-white/55 hover:text-white hover:bg-white/10"
                                            : "bg-transparent text-white/30 group-hover:text-white/55 hover:text-white hover:bg-white/10"
                                        }`}
                                      >
                                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </motion.div>
              ) : (
                <motion.div
                  key={`movie-detail-${selectedMovie.id}`}
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 12 }}
                  transition={{ duration: 0.16 }}
                  className="flex flex-col min-h-0 max-h-[78dvh]"
                >
                  {/* Detail Header Bar */}
                  <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedMovie(null)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-white/60 hover:text-white transition-colors px-2 py-1 -ml-2 rounded-[8px] hover:bg-white/[0.06] cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      Back to results
                    </button>

                    <div className="flex items-center gap-2">
                      {actionToast && (
                        <span
                          className="text-[11px] text-white/70 font-medium"
                          role="status"
                          aria-live="polite"
                        >
                          {actionToast}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close quick search"
                        className="p-1.5 -mr-1.5 rounded-full text-white/45 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Detail Scrollable Body */}
                  <div className="p-5 pb-8 overflow-y-auto flex-1 custom-scrollbar space-y-5">
                    {/* 1. Header: Poster, Title, Metadata, /10 Rating Badge, Left-Aligned CTAs */}
                    <div className="flex flex-col sm:flex-row gap-4">
                      <div className="w-24 sm:w-28 aspect-[2/3] rounded-[12px] overflow-hidden bg-white/[0.04] ring-1 ring-white/10 shrink-0 flex items-center justify-center shadow-lg">
                        {selectedMovie.poster_url ? (
                          <img
                            src={selectedMovie.poster_url}
                            alt={`Poster for ${selectedMovie.title}`}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Film className="w-6 h-6 text-white/25" aria-hidden="true" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0 flex flex-col">
                        <h2 className="text-lg sm:text-xl font-display font-semibold text-white leading-snug no-underline">
                          {selectedMovie.title}
                        </h2>

                        <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-white/60">
                          {isTvMedia(selectedMovie) && (
                            <span className="text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 text-white/75">
                              TV
                            </span>
                          )}
                          {selectedMovie.year > 0 && <span>{selectedMovie.year}</span>}
                          {resolvedDuration && (
                            <>
                              {selectedMovie.year > 0 && (
                                <span className="text-white/25" aria-hidden="true">·</span>
                              )}
                              <span>{resolvedDuration}</span>
                            </>
                          )}
                          {selectedMovie.rating > 0 && (
                            <span className="bg-white/[0.08] border border-white/10 rounded-[8px] px-2.5 py-1 text-sm font-semibold text-white inline-flex items-center gap-1.5 tabular-nums ml-0.5">
                              <Star
                                className="w-3.5 h-3.5 text-[#F5C518] fill-[#F5C518]"
                                aria-hidden="true"
                              />
                              <span>{selectedMovie.rating.toFixed(1)}</span>
                              <span className="text-white/45 font-normal text-xs">/ 10</span>
                            </span>
                          )}
                        </div>

                        {selectedMovie.genre && selectedMovie.genre !== "Unknown" && (
                          <div className="flex flex-wrap gap-1.5 mt-2.5">
                            {selectedMovie.genre
                              .split(",")
                              .map((g) => g.trim())
                              .filter(Boolean)
                              .slice(0, 4)
                              .map((g) => (
                                <span
                                  key={g}
                                  className="px-2.5 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-[11px] font-medium text-white/70"
                                >
                                  {g}
                                </span>
                              ))}
                          </div>
                        )}

                        {/* Left-Aligned Trailer + IMDb CTAs */}
                        <div className="flex flex-wrap items-center justify-start gap-2.5 mt-4">
                          {trailerKey ? (
                            <button
                              type="button"
                              onClick={() => setActiveTrailerKey(trailerKey)}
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

                    {/* 2. List Actions + Sentiment */}
                    <div className="pt-4 border-t border-white/10 space-y-4">
                      <div>
                        <h3 className="text-[11px] font-medium uppercase tracking-widest text-white/40 mb-2.5">
                          {isTvMedia(selectedMovie) ? "Log Series" : "Log Film"}
                        </h3>
                        <div className="flex flex-wrap items-center gap-2">
                          {ACTION_BUTTONS.map(({ action, label, icon: Icon }) => {
                            const active = selectedMovie.userAction === action;
                            return (
                              <button
                                key={action}
                                type="button"
                                onClick={() => handleToggleAction(selectedMovie, action)}
                                aria-pressed={active}
                                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs border transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                                  active
                                    ? "bg-white text-black font-semibold border-white"
                                    : "bg-white/[0.05] text-white/65 border-white/10 hover:bg-white/10 hover:text-white font-medium"
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {selectedMovie.userAction === "Watched" && (
                        <SentimentPicker
                          movieId={selectedMovie.id}
                          value={selectedMovie.sentiment ?? null}
                          onChange={(next) => handleSentimentChange(selectedMovie.id, next)}
                          movie={{
                            id: selectedMovie.id,
                            title: selectedMovie.title,
                            year: selectedMovie.year,
                            genre: selectedMovie.genre,
                            genres: selectedMovie.genres,
                            duration: resolvedDuration,
                            synopsis: resolvedSynopsis,
                            overview: resolvedSynopsis,
                            poster_url: selectedMovie.poster_url ?? selectedMovie.poster,
                            rating: selectedMovie.rating,
                            imdb_id: resolvedImdbId,
                            trailer_key: trailerKey ?? selectedMovie.trailer_key,
                            media_type: getMediaType(selectedMovie),
                          }}
                        />
                      )}
                    </div>

                    {/* 3. Synopsis */}
                    <div className="pt-4 border-t border-white/10">
                      <h3 className="text-[11px] font-medium uppercase tracking-widest text-white/40 mb-2">
                        Synopsis
                      </h3>
                      <p className="text-sm text-white/75 leading-relaxed">{resolvedSynopsis}</p>
                    </div>

                    {/* 4. Main Cast */}
                    {detailExtra.cast && detailExtra.cast.length > 0 && (
                      <div className="pt-4 border-t border-white/10 space-y-2.5">
                        <h3 className="text-[11px] font-medium uppercase tracking-widest text-white/40">
                          Main Cast
                        </h3>
                        <div className="flex flex-wrap gap-1.5">
                          {detailExtra.cast.map((actor, idx) => (
                            <span
                              key={idx}
                              className="px-2.5 py-1 rounded-[8px] text-xs font-medium text-white/80 bg-white/[0.05] border border-white/[0.08]"
                            >
                              {actor}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 5. User Reviews */}
                    <UserReviews movieId={selectedMovie.id} />

                    {/* 6. Where to Watch */}
                    <WatchProviders movieId={selectedMovie.id} compact monochrome />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>

          {/* In-App YouTube Trailer Modal */}
          <AnimatePresence>
            {activeTrailerKey && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[90] flex items-center justify-center p-4 sm:p-6 bg-black/90 backdrop-blur-md"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveTrailerKey(null);
                }}
              >
                <motion.div
                  initial={{ scale: 0.94, opacity: 0, y: 12 }}
                  animate={{ scale: 1, opacity: 1, y: 0 }}
                  exit={{ scale: 0.94, opacity: 0, y: 12 }}
                  transition={{ duration: 0.18 }}
                  onClick={(e) => e.stopPropagation()}
                  className="relative w-full max-w-3xl bg-[#141313] border border-white/10 rounded-2xl overflow-hidden shadow-2xl"
                >
                  <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
                    <span className="text-xs sm:text-sm font-medium text-white truncate pr-4">
                      {selectedMovie?.title
                        ? `${selectedMovie.title} — Trailer`
                        : "Official Trailer"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTrailerKey(null)}
                      aria-label="Close trailer"
                      className="p-1.5 rounded-full text-white/50 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="relative aspect-video w-full bg-black">
                    <iframe
                      src={`https://www.youtube.com/embed/${activeTrailerKey}?autoplay=1&rel=0`}
                      title={`${selectedMovie?.title || "Movie"} Trailer`}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full border-0"
                    />
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </AnimatePresence>
  );
}
