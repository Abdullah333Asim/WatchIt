import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Filter, Star, ChevronDown, X, Search, RotateCcw, Play, Heart, ExternalLink, Film, Loader2, Check, Bookmark, Trash2 } from "lucide-react";
import {
  fetchWithUser,
  fetchOptionalAuth,
  enqueueSwipeMutation,
  getLatestSwipeMutationSeq,
  setLastSwipeOutcome,
} from "../lib/api";
import {
  getGuestProfilePayload,
  removeGuestSwipe,
  updateGuestSwipeAction,
} from "../lib/guestStore";
import { isTvMedia, getMediaType, getTmdbWebUrl, type MediaType, type MediaFilter } from "../lib/media";
import { usePageMetaOverride } from "../hooks/usePageMeta";
import WatchProviders from "./WatchProviders";
import UserReviews from "./UserReviews";
import SentimentPicker, { SentimentCornerBadge, type MovieSentiment } from "./SentimentPicker";
const isPassAction = (action: string | undefined | null) => action === 'Pass' || action === 'Not Watched';
const matchesListType = (action: string | undefined | null, type: 'Watched' | 'Watchlist' | 'Pass') => {
  if (type === 'Pass') return isPassAction(action);
  return action === type;
};

interface Movie {
  id: string;
  title: string;
  year: number;
  genre: string;
  duration: string;
  synopsis: string;
  poster_url: string;
  rating: number;
  action?: string;
  sentiment?: MovieSentiment | null;
  imdb_id?: string | null;
  trailer_key?: string | null;
  media_type?: MediaType;
}

export default function MovieListView({
  listType,
  onBack,
  isAuthenticated = false,
  isAuthLoading = false,
  isSyncingGuest = false,
}: {
  listType: 'Watched' | 'Watchlist' | 'Pass';
  onBack: () => void;
  isAuthenticated?: boolean;
  isAuthLoading?: boolean;
  isSyncingGuest?: boolean;
}) {
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(true);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [selectedMovie, setSelectedMovie] = useState<Movie | null>(null);
  const [currentTrailerKey, setCurrentTrailerKey] = useState<string | null>(null);
  const [activeTrailerKey, setActiveTrailerKey] = useState<string | null>(null);
  const [isTrailerLoading, setIsTrailerLoading] = useState(false);
  const [displayLimit, setDisplayLimit] = useState(36);
  const [sentimentFilter, setSentimentFilter] = useState<'all' | 'loved' | 'meh' | 'disliked' | 'unrated'>('all');
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
  const loadMoreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedMovie) {
      setCurrentTrailerKey(null);
      setActiveTrailerKey(null);
      setIsTrailerLoading(false);
      return;
    }
    const key = selectedMovie.trailer_key || (selectedMovie as any).trailerKey;
    if (key) {
      setCurrentTrailerKey(key);
      setIsTrailerLoading(false);
    } else {
      setIsTrailerLoading(true);
      fetchOptionalAuth(`/api/movies/${selectedMovie.id}/trailer`)
        .then(res => res.ok ? res.json() : { trailer_key: null })
        .then(data => {
          setCurrentTrailerKey(data?.trailer_key || null);
        })
        .catch(() => {
          setCurrentTrailerKey(null);
        })
        .finally(() => {
          setIsTrailerLoading(false);
        });
    }
  }, [selectedMovie]);

  const [castMembers, setCastMembers] = useState<string[]>([]);
  const [isCastLoading, setIsCastLoading] = useState(false);
  const [movieExtra, setMovieExtra] = useState<{ duration?: string; synopsis?: string; imdb_id?: string | null }>({});

  usePageMetaOverride(
    selectedMovie?.title ? `${selectedMovie.title} · WatchIt` : null,
    selectedMovie?.title
      ? ((selectedMovie.synopsis && selectedMovie.synopsis !== 'No synopsis available.'
          ? selectedMovie.synopsis
          : movieExtra.synopsis) || `Explore details, rating, cast, and trailer for ${selectedMovie.title} on WatchIt.`)
      : null
  );

  useEffect(() => {
    if (!selectedMovie?.id) {
      setCastMembers([]);
      setIsCastLoading(false);
      setMovieExtra({});
      return;
    }
    setIsCastLoading(true);

    // 1. Fetch credits from TMDB endpoint (returns cast, runtime, overview)
    fetchOptionalAuth(`/api/movies/${selectedMovie.id}/credits`)
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data) {
          if (Array.isArray(data.cast) && data.cast.length > 0) {
            setCastMembers(data.cast);
          }
          if (data.duration || data.synopsis || data.imdb_id) {
            setMovieExtra(prev => ({
              ...prev,
              duration: data.duration || prev.duration,
              synopsis: (data.synopsis && data.synopsis !== 'No synopsis available.') ? data.synopsis : prev.synopsis,
              imdb_id: data.imdb_id || prev.imdb_id
            }));
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        setIsCastLoading(false);
      });

    // 2. Fallback: if selectedMovie is missing synopsis, query direct movie endpoint
    if (!selectedMovie.synopsis || selectedMovie.synopsis === 'No synopsis available.') {
      fetchOptionalAuth(`/api/movies/${selectedMovie.id}`)
        .then(res => res.ok ? res.json() : null)
        .then(dbMovie => {
          if (dbMovie) {
            if (dbMovie.synopsis && dbMovie.synopsis !== 'No synopsis available.') {
              setMovieExtra(prev => ({ ...prev, synopsis: dbMovie.synopsis }));
            }
            if (dbMovie.duration) {
              setMovieExtra(prev => ({ ...prev, duration: dbMovie.duration }));
            }
          }
        })
        .catch(() => {});
    }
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

  const handleSelectMovie = (movie: Movie) => {
    setSelectedMovie(movie);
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
  
  // Filter States
  const [yearFrom, setYearFrom] = useState<string>('');
  const [yearTo, setYearTo] = useState<string>('');
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [minRating, setMinRating] = useState<number>(0);
  const [maxRating, setMaxRating] = useState<number>(10);
  const [searchQuery, setSearchQuery] = useState('');

  const fetchList = useCallback(() => {
    if (isAuthLoading || isSyncingGuest) {
      setLoading(true);
      return;
    }

    if (!isAuthenticated) {
      const localProfile = getGuestProfilePayload();
      setMovies(localProfile.history.filter((m: any) => matchesListType(m.action, listType)) as Movie[]);
      setLoading(false);
      return;
    }

    fetchWithUser(`/api/profile?t=${Date.now()}`)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Failed to fetch list (${res.status})`);
        }
        return res.json();
      })
      .then((data) => {
        if (Array.isArray(data?.history)) {
          setMovies(data.history.filter((m: any) => matchesListType(m.action, listType)) as Movie[]);
        }
        setLoading(false);
      })
      .catch((err) => {
        console.error("MovieListView fetch error:", err);
        setLoading(false);
      });
  }, [listType, isAuthenticated, isAuthLoading, isSyncingGuest]);

  useEffect(() => {
    fetchList();
    window.addEventListener('watchit:swipes-updated', fetchList);
    window.addEventListener('watchit:guest-synced', fetchList);
    return () => {
      window.removeEventListener('watchit:swipes-updated', fetchList);
      window.removeEventListener('watchit:guest-synced', fetchList);
    };
  }, [fetchList]);

  const handleRemove = (movieId: string) => {
    setMovies(prev => prev.filter(m => m.id !== movieId));
    handleCloseMovie();

    if (!isAuthenticated) {
      removeGuestSwipe(movieId);
      return;
    }

    enqueueSwipeMutation(movieId, async (seq) => {
      try {
        const res = await fetchWithUser(`/api/swipe/${encodeURIComponent(movieId)}`, { method: 'DELETE' });
        setLastSwipeOutcome(movieId, { action: null, ok: res.ok });
        if (!res.ok) throw new Error(`Failed to remove swipe (${res.status})`);
        return seq;
      } catch (err) {
        setLastSwipeOutcome(movieId, { action: null, ok: false });
        throw err;
      }
    })
      .then((seq) => {
        if (getLatestSwipeMutationSeq(movieId) === seq) {
          window.dispatchEvent(new CustomEvent('watchit:swipe-saved', { detail: { movieId, action: 'Undo' } }));
        }
      })
      .catch((e) => {
        console.error(e);
        fetchList();
      });
  };

  const handleMoveToWatched = (movieId: string) => {
    if (listType === 'Watchlist' || listType === 'Pass') {
      setMovies(prev => prev.filter(m => m.id !== movieId));
    } else {
      setMovies(prev => prev.map(m => m.id === movieId ? { ...m, action: 'Watched' } : m));
    }
    handleCloseMovie();

    if (!isAuthenticated) {
      updateGuestSwipeAction(movieId, 'Watched');
      return;
    }

    enqueueSwipeMutation(movieId, async (seq) => {
      try {
        const res = await fetchWithUser(`/api/swipe/${encodeURIComponent(movieId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'Watched' })
        });
        setLastSwipeOutcome(movieId, { action: 'Watched', ok: res.ok });
        if (!res.ok) throw new Error(`Failed to move to Watched (${res.status})`);
        return seq;
      } catch (err) {
        setLastSwipeOutcome(movieId, { action: 'Watched', ok: false });
        throw err;
      }
    })
      .then((seq) => {
        if (getLatestSwipeMutationSeq(movieId) === seq) {
          window.dispatchEvent(new CustomEvent('watchit:swipe-saved', { detail: { movieId, action: 'Watched' } }));
        }
      })
      .catch((e) => {
        console.error(e);
        fetchList();
      });
  };

  const handleMoveToWatchlist = (movieId: string) => {
    if (listType === 'Pass') {
      setMovies(prev => prev.filter(m => m.id !== movieId));
    }
    handleCloseMovie();

    if (!isAuthenticated) {
      updateGuestSwipeAction(movieId, 'Watchlist');
      return;
    }

    enqueueSwipeMutation(movieId, async (seq) => {
      try {
        const res = await fetchWithUser(`/api/swipe/${encodeURIComponent(movieId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'Watchlist' })
        });
        setLastSwipeOutcome(movieId, { action: 'Watchlist', ok: res.ok });
        if (!res.ok) throw new Error(`Failed to move to Watchlist (${res.status})`);
        return seq;
      } catch (err) {
        setLastSwipeOutcome(movieId, { action: 'Watchlist', ok: false });
        throw err;
      }
    })
      .then((seq) => {
        if (getLatestSwipeMutationSeq(movieId) === seq) {
          window.dispatchEvent(new CustomEvent('watchit:swipe-saved', { detail: { movieId, action: 'Watchlist' } }));
        }
      })
      .catch((e) => {
        console.error(e);
        fetchList();
      });
  };

  useEffect(() => {
    setSentimentFilter('all');
    setMediaFilter('all');
  }, [listType]);

  const handleUpdateSentiment = (movieId: string, nextSentiment: MovieSentiment | null) => {
    setMovies(prev => prev.map(m => m.id === movieId ? { ...m, sentiment: nextSentiment } : m));
    setSelectedMovie(prev => prev && prev.id === movieId ? { ...prev, sentiment: nextSentiment } : prev);
  };

  const uniqueGenres = useMemo(() => {
    const genres = new Set<string>();
    movies.forEach(m => {
      if (m.genre) {
        m.genre.split(',').map(g => g.trim()).filter(Boolean).forEach(g => genres.add(g));
      }
    });
    return Array.from(genres).sort();
  }, [movies]);

  const availableYears = useMemo(() => {
    const years = new Set<number>();
    movies.forEach(m => {
      if (m.year && !isNaN(m.year)) years.add(m.year);
    });
    return Array.from(years).sort((a, b) => a - b);
  }, [movies]);

  const toggleGenre = (genre: string) => {
    setSelectedGenres(prev => 
      prev.includes(genre) ? prev.filter(g => g !== genre) : [...prev, genre]
    );
  };

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (yearFrom || yearTo) count++;
    if (selectedGenres.length > 0) count++;
    if (minRating > 0 || maxRating < 10) count++;
    if (searchQuery.trim()) count++;
    if (mediaFilter !== 'all') count++;
    if (listType === 'Watched' && sentimentFilter !== 'all') count++;
    return count;
  }, [yearFrom, yearTo, selectedGenres, minRating, maxRating, searchQuery, mediaFilter, listType, sentimentFilter]);

  const clearFilters = () => {
    setYearFrom('');
    setYearTo('');
    setSelectedGenres([]);
    setMinRating(0);
    setMaxRating(10);
    setSearchQuery('');
    setMediaFilter('all');
    setSentimentFilter('all');
  };

  const setDecadeRange = (from: number, to: number) => {
    if (yearFrom === String(from) && yearTo === String(to)) {
      setYearFrom('');
      setYearTo('');
    } else {
      setYearFrom(String(from));
      setYearTo(String(to));
    }
  };

  const filteredMovies = useMemo(() => {
    return movies.filter(m => {
      if (mediaFilter !== 'all' && getMediaType(m) !== mediaFilter) return false;
      if (searchQuery && !m.title.toLowerCase().includes(searchQuery.toLowerCase())) return false;
      if (yearFrom && m.year < Number(yearFrom)) return false;
      if (yearTo && m.year > Number(yearTo)) return false;
      if (selectedGenres.length > 0) {
        const movieGenres = m.genre ? m.genre.split(',').map((g: string) => g.trim()) : [];
        const matches = selectedGenres.some(sg => movieGenres.includes(sg));
        if (!matches) return false;
      }
      const r = Number(m.rating) || 0;
      if (minRating > 0 && r < minRating) return false;
      if (maxRating < 10 && r > maxRating) return false;
      if (listType === 'Watched' && sentimentFilter !== 'all') {
        if (sentimentFilter === 'unrated') {
          if (m.sentiment) return false;
        } else if (m.sentiment !== sentimentFilter) {
          return false;
        }
      }
      return true;
    });
  }, [movies, mediaFilter, yearFrom, yearTo, selectedGenres, minRating, maxRating, searchQuery, listType, sentimentFilter]);

  // Reset display count when filters or list type change
  useEffect(() => {
    setDisplayLimit(36);
  }, [mediaFilter, yearFrom, yearTo, selectedGenres, minRating, maxRating, searchQuery, listType, sentimentFilter]);

  // IntersectionObserver to incrementally load more cards as user scrolls (prevents rendering 500+ DOM nodes at once)
  useEffect(() => {
    if (!loadMoreRef.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        setDisplayLimit(prev => prev + 36);
      }
    }, { rootMargin: '350px' });

    observer.observe(loadMoreRef.current);
    return () => observer.disconnect();
  }, [filteredMovies.length, displayLimit]);

  const visibleMovies = useMemo(() => {
    return filteredMovies.slice(0, displayLimit);
  }, [filteredMovies, displayLimit]);

  const filterSidebarContent = (
    <div className="space-y-6">
      {/* Release Year Range */}
      <div className="space-y-2.5">
        <div className="flex justify-between items-center">
          <label className="text-xs font-semibold uppercase tracking-wider text-white/70">Release Year</label>
          {(yearFrom || yearTo) && (
            <button 
              onClick={() => { setYearFrom(''); setYearTo(''); }} 
              className="text-[11px] text-white/60 hover:text-white transition-colors"
            >
              Reset
            </button>
          )}
        </div>
        
        <div className="grid grid-cols-2 gap-2">
          <div>
            <span className="text-[10px] text-white/40 block mb-1">From</span>
            <div className="relative">
              <select 
                value={yearFrom}
                onChange={(e) => setYearFrom(e.target.value)}
                className="w-full bg-[#141313] border border-white/10 rounded-[8px] px-2.5 py-1.5 text-xs text-white appearance-none outline-none focus:border-white/35 transition-colors"
              >
                <option value="">Any</option>
                {availableYears.map(y => (
                  <option key={y} value={y} disabled={yearTo ? y > Number(yearTo) : false}>{y}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/40 pointer-events-none" />
            </div>
          </div>
          <div>
            <span className="text-[10px] text-white/40 block mb-1">To</span>
            <div className="relative">
              <select 
                value={yearTo}
                onChange={(e) => setYearTo(e.target.value)}
                className="w-full bg-[#141313] border border-white/10 rounded-[8px] px-2.5 py-1.5 text-xs text-white appearance-none outline-none focus:border-white/35 transition-colors"
              >
                <option value="">Any</option>
                {[...availableYears].reverse().map(y => (
                  <option key={y} value={y} disabled={yearFrom ? y < Number(yearFrom) : false}>{y}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/40 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Quick decade chips */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {[
            { label: '2020s', from: 2020, to: 2029 },
            { label: '2010s', from: 2010, to: 2019 },
            { label: '2000s', from: 2000, to: 2009 },
            { label: '90s', from: 1990, to: 1999 },
            { label: '< 1990', from: 1900, to: 1989 },
          ].map(d => {
            const isActive = yearFrom === String(d.from) && yearTo === String(d.to);
            return (
              <button
                key={d.label}
                type="button"
                onClick={() => setDecadeRange(d.from, d.to)}
                className={`px-2 py-0.5 rounded-full text-[11px] font-medium transition-all cursor-pointer ${
                  isActive
                    ? 'bg-white text-black font-semibold'
                    : 'bg-white/5 hover:bg-white/10 text-white/60 hover:text-white border border-white/10'
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Genre Multi-select */}
      <div className="space-y-2.5">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-white/70">Genres</label>
            {selectedGenres.length > 0 && (
              <span className="text-[10px] bg-white/15 text-white px-1.5 py-0.2 rounded-full font-semibold">
                {selectedGenres.length}
              </span>
            )}
          </div>
          {selectedGenres.length > 0 && (
            <button 
              onClick={() => setSelectedGenres([])} 
              className="text-[11px] text-white/60 hover:text-white transition-colors"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto pr-1 custom-scrollbar">
          {uniqueGenres.map(genre => {
            const isSelected = selectedGenres.includes(genre);
            return (
              <button
                key={genre}
                type="button"
                onClick={() => toggleGenre(genre)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all cursor-pointer ${
                  isSelected 
                    ? 'bg-white text-black font-semibold' 
                    : 'bg-white/5 hover:bg-white/10 text-white/65 hover:text-white border border-white/10'
                }`}
              >
                {genre}
              </button>
            );
          })}
        </div>
      </div>

      {/* Rating Range Dual Slider with Decimal Support */}
      <div className="space-y-3">
        <div className="flex justify-between items-center">
          <label className="text-xs font-semibold uppercase tracking-wider text-white/70">Rating Range</label>
          {(minRating > 0 || maxRating < 10) && (
            <button 
              onClick={() => { setMinRating(0); setMaxRating(10); }} 
              className="text-[11px] text-white/60 hover:text-white transition-colors"
            >
              Reset
            </button>
          )}
        </div>

        <div className="flex items-center justify-between text-xs font-semibold text-white px-0.5">
          <span className="flex items-center gap-1 bg-white/[0.04] border border-white/10 text-white/85 px-2 py-0.5 rounded-[8px]">
            <Star className="w-3 h-3 text-[#F5C518] fill-[#F5C518]" /> {minRating.toFixed(1)}
          </span>
          <span className="text-white/30 text-[11px]">to</span>
          <span className="flex items-center gap-1 bg-white/[0.04] border border-white/10 text-white/85 px-2 py-0.5 rounded-[8px]">
            <Star className="w-3 h-3 text-[#F5C518] fill-[#F5C518]" /> {maxRating.toFixed(1)}
          </span>
        </div>

        {/* Dual Thumb Range Slider Track */}
        <div className="relative pt-2 pb-2">
          <div className="relative h-1.5 w-full">
            {/* Background track */}
            <div className="absolute inset-0 bg-white/10 rounded-full" />
            
            {/* Active highlighted range bar */}
            <div 
              className="absolute top-0 bottom-0 bg-white/75 rounded-full"
              style={{
                left: `${(minRating / 10) * 100}%`,
                right: `${100 - (maxRating / 10) * 100}%`
              }}
            />

            {/* Min rating slider */}
            <input 
              type="range" 
              min="0" 
              max="10" 
              step="0.1"
              value={minRating}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                setMinRating(Math.min(val, maxRating - 0.2));
              }}
              className="absolute inset-0 w-full appearance-none bg-transparent pointer-events-none z-10 [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:shadow-lg [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-0"
              aria-label="Minimum rating"
            />

            {/* Max rating slider */}
            <input 
              type="range" 
              min="0" 
              max="10" 
              step="0.1"
              value={maxRating}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                setMaxRating(Math.max(val, minRating + 0.2));
              }}
              className="absolute inset-0 w-full appearance-none bg-transparent pointer-events-none z-10 [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:shadow-lg [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-0"
              aria-label="Maximum rating"
            />
          </div>
        </div>

        {/* Quick rating presets */}
        <div className="flex items-center gap-1.5 pt-0.5">
          {[
            { label: 'All', min: 0, max: 10 },
            { label: '6.0+', min: 6.0, max: 10 },
            { label: '7.0+', min: 7.0, max: 10 },
            { label: '8.0+', min: 8.0, max: 10 },
          ].map(p => {
            const isSelected = minRating === p.min && maxRating === p.max;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => { setMinRating(p.min); setMaxRating(p.max); }}
                className={`flex-1 py-1 rounded-full text-[11px] font-medium transition-all text-center cursor-pointer ${
                  isSelected 
                    ? 'bg-white text-black font-semibold' 
                    : 'bg-white/5 hover:bg-white/10 text-white/60 hover:text-white border border-white/10'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-6 pb-32 flex flex-col md:flex-row gap-6 lg:gap-8 relative">
      {/* Desktop Filter Sidebar (Pins flush left and stays anchored while scrolling) */}
      <aside className="hidden md:block w-64 lg:w-72 shrink-0 md:sticky md:top-20 md:self-start md:max-h-[calc(100vh-7.5rem)] md:overflow-y-auto lg:sticky lg:top-20 lg:self-start lg:max-h-[calc(100vh-7.5rem)] lg:overflow-y-auto custom-scrollbar">
        <div className="bg-[#141313] border border-white/10 rounded-[12px] p-5 shadow-2xl space-y-6">
          <div className="flex justify-between items-center pb-3 border-b border-white/10">
            <h3 className="font-semibold text-sm text-white flex items-center gap-2">
              <Filter className="w-4 h-4 text-white/70" /> Filters
              {activeFiltersCount > 0 && (
                <span className="text-[10px] bg-white text-black px-1.5 py-0.5 rounded-full font-semibold">
                  {activeFiltersCount}
                </span>
              )}
            </h3>
            {activeFiltersCount > 0 && (
              <button 
                onClick={clearFilters} 
                className="text-xs text-white/50 hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Clear All
              </button>
            )}
          </div>

          {filterSidebarContent}
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0">
        {/* Header & Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <button 
              onClick={onBack} 
              className="text-xs font-medium text-white/55 hover:text-white hover:underline mb-1.5 inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              &larr; Back to Profile
            </button>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-white leading-tight">
              {listType === 'Watchlist' ? 'My Watchlist' : listType === 'Watched' ? 'Watched' : 'Not Watched'}
            </h1>
            <p className="text-white/50 text-xs sm:text-sm mt-0.5">
              Showing {filteredMovies.length} of {movies.length} {mediaFilter === 'tv' ? 'TV shows' : mediaFilter === 'movie' ? 'movies' : 'titles'}
            </p>
          </div>
          
          {/* Mobile Filter Toggle Button */}
          <button 
            onClick={() => setShowMobileFilters(!showMobileFilters)}
            className="md:hidden bg-[#141313] border border-white/10 px-4 py-2 rounded-full text-xs font-medium flex items-center justify-between gap-2 text-white hover:bg-white/5 self-start cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-white/70" /> Filters
              {activeFiltersCount > 0 && (
                <span className="text-[10px] bg-white text-black px-1.5 py-0.5 rounded-full font-semibold">
                  {activeFiltersCount}
                </span>
              )}
            </span>
            <ChevronDown className={`w-4 h-4 transition-transform ${showMobileFilters ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {/* Mobile Filter Dropdown Drawer */}
        <AnimatePresence>
          {showMobileFilters && (
            <motion.div 
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="md:hidden overflow-hidden mb-6"
            >
              <div className="bg-[#141313] border border-white/10 rounded-[12px] p-5 shadow-2xl space-y-6">
                <div className="flex justify-between items-center pb-3 border-b border-white/10">
                  <span className="text-xs font-semibold text-white uppercase tracking-wider">Refine Results</span>
                  {activeFiltersCount > 0 && (
                    <button onClick={clearFilters} className="text-xs text-white/60 hover:text-white">Clear All</button>
                  )}
                </div>
                {filterSidebarContent}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Media Type + Sentiment Filter Bar */}
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Filter collection by media type"
            className="inline-flex items-center bg-white/[0.05] p-1 rounded-full border border-white/10 shrink-0"
          >
            {([
              { value: 'all' as const, label: 'All' },
              { value: 'movie' as const, label: 'Movies' },
              { value: 'tv' as const, label: 'TV' },
            ]).map((opt) => {
              const active = mediaFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setMediaFilter(opt.value)}
                  aria-pressed={active}
                  className={`px-3.5 py-1 rounded-full text-xs whitespace-nowrap transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                    active
                      ? 'bg-white text-black font-semibold shadow-sm'
                      : 'text-white/55 hover:text-white font-medium'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {listType === 'Watched' && (
            <div
              role="group"
              aria-label="Filter watched titles by rating"
              className="flex items-center gap-1.5 overflow-x-auto pb-0.5 custom-scrollbar"
            >
              {([
                { value: 'all', label: 'All' },
                { value: 'loved', label: 'Loved' },
                { value: 'meh', label: 'Meh' },
                { value: 'disliked', label: 'Disliked' },
                { value: 'unrated', label: 'Unrated' },
              ] as const).map(opt => {
                const active = sentimentFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSentimentFilter(opt.value)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                      active
                        ? 'bg-white text-black font-semibold border border-white'
                        : 'bg-white/[0.04] text-white/60 border border-white/10 hover:bg-white/[0.08] hover:text-white font-medium'
                    }`}
                  >
                    {opt.value === 'loved' && (
                      <Heart
                        className={`w-3 h-3 shrink-0 ${
                          active ? 'text-red-500 fill-red-500' : 'text-white/55'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Search Input */}
        <div className="relative mb-6">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40 pointer-events-none" />
          <input
            type="text"
            placeholder="Search by title..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-[#141313] border border-white/10 rounded-[12px] pl-10 pr-10 py-2.5 text-sm text-white placeholder:text-white/40 outline-none focus:border-white/35 transition-colors"
          />
          {searchQuery && (
            <button 
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Movies Grid */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-24">
            <div className="w-8 h-8 rounded-full border-2 border-t-white border-white/10 animate-spin mb-3" />
            <p className="text-xs text-white/40 font-medium">Loading collection...</p>
          </div>
        ) : filteredMovies.length === 0 ? (
          <div className="text-center py-20 bg-[#141313] border border-dashed border-white/10 rounded-[12px] p-8">
            <p className="text-white/60 text-base font-medium mb-1">No titles match your filters</p>
            <p className="text-white/40 text-xs mb-4">Try adjusting your year, genre, or rating criteria.</p>
            {activeFiltersCount > 0 && (
              <button 
                onClick={clearFilters} 
                className="px-4 py-2 bg-white text-black text-xs font-semibold rounded-full hover:bg-white/90 transition-colors cursor-pointer"
              >
                Clear all filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-x-3.5 gap-y-6 sm:gap-x-4">
            <AnimatePresence>
              {visibleMovies.map((movie) => (
                <motion.button 
                  key={movie.id}
                  type="button"
                  layout
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.18 }}
                  className="group flex flex-col text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 rounded-[12px]"
                  onClick={() => handleSelectMovie(movie)}
                >
                  <div className="relative aspect-[2/3] w-full rounded-[12px] overflow-hidden bg-[#141313] ring-1 ring-white/10 group-hover:ring-white/25 group-hover:-translate-y-0.5 transition-all duration-200 shadow-lg">
                    <img 
                      src={movie.poster_url} 
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover" 
                      alt={movie.title ? `Poster for ${movie.title}` : "Poster"} 
                    />
                    {isTvMedia(movie) && (
                      <span className="absolute top-1.5 left-1.5 z-10 pointer-events-none px-1.5 py-0.5 rounded bg-black/75 backdrop-blur-sm border border-white/10 text-[9px] font-semibold uppercase tracking-wider text-white/85 leading-none shadow-md">
                        TV
                      </span>
                    )}
                    {listType === 'Watched' && <SentimentCornerBadge sentiment={movie.sentiment} />}
                  </div>

                  <h2 className="mt-2 text-xs font-medium text-white/85 group-hover:text-white truncate transition-colors w-full">
                    {movie.title}
                  </h2>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-white/45">
                    {movie.year > 0 && <span>{movie.year}</span>}
                    {movie.year > 0 && movie.rating != null && Number(movie.rating) > 0 && (
                      <span className="text-white/25" aria-hidden="true">·</span>
                    )}
                    {movie.rating != null && Number(movie.rating) > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-white/70">
                        <Star className="w-2.5 h-2.5 text-[#F5C518] fill-[#F5C518]" aria-hidden="true" />
                        {Number(movie.rating).toFixed(1)}
                      </span>
                    )}
                  </div>
                </motion.button>
              ))}
            </AnimatePresence>
          </div>
        )}

        {/* Incremental loading sentinel */}
        {displayLimit < filteredMovies.length && (
          <div ref={loadMoreRef} className="py-8 flex justify-center items-center">
            <div className="w-6 h-6 rounded-full border-2 border-t-white border-white/10 animate-spin" />
          </div>
        )}
      </main>

      {/* Selected Movie Modal */}
      <AnimatePresence>
        {selectedMovie && (() => {
          const isTv = isTvMedia(selectedMovie);
          const imdbId = movieExtra.imdb_id || selectedMovie.imdb_id || (selectedMovie as any).imdbId || null;
          const imdbUrl = imdbId ? `https://www.imdb.com/title/${imdbId}/` : null;
          const duration = movieExtra.duration || selectedMovie.duration || (isTv ? "" : "120m");
          const rawSynopsis = (selectedMovie.synopsis && selectedMovie.synopsis !== 'No synopsis available.') 
            ? selectedMovie.synopsis 
            : movieExtra.synopsis;
          const synopsis = rawSynopsis || (isCastLoading ? "" : "No synopsis available.");
          const genresList = selectedMovie.genre && selectedMovie.genre !== "Unknown"
            ? String(selectedMovie.genre).split(',').map((g: string) => g.trim()).filter(Boolean)
            : [];
          const rating = Number(selectedMovie.rating) || 0;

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
                initial={{ scale: 0.96, opacity: 0, y: 12 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.96, opacity: 0, y: 12 }}
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
                className="relative z-10 max-w-xl w-full bg-[#141313] border border-white/10 rounded-[16px] shadow-2xl overflow-hidden flex flex-col max-h-[85dvh] overscroll-contain"
                onClick={e => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={handleCloseMovie}
                  className="absolute top-3.5 right-3.5 z-20 p-1.5 rounded-full text-white/45 hover:text-white hover:bg-white/[0.08] focus-visible:outline-2 focus-visible:outline-white/70 transition-colors cursor-pointer"
                  aria-label="Close modal"
                  title="Close"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>

                <div className="p-5 sm:p-6 pb-8 overflow-y-auto flex-1 custom-scrollbar space-y-5">
                  {/* 1. Header: Crisp Rectangular Poster, Title (no-underline), Metadata, /10 Rating, Left-Aligned CTAs */}
                  <div className="flex flex-col sm:flex-row gap-4 sm:gap-5 pr-6">
                    <div className="w-24 sm:w-28 aspect-[2/3] rounded-[12px] overflow-hidden bg-white/[0.04] ring-1 ring-white/10 shrink-0 flex items-center justify-center shadow-lg">
                      {selectedMovie.poster_url ? (
                        <img
                          src={selectedMovie.poster_url}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                          alt={selectedMovie.title ? `Poster for ${selectedMovie.title}` : "Poster"}
                        />
                      ) : (
                        <Film className="w-6 h-6 text-white/25" aria-hidden="true" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col">
                      <h3 className="text-xl sm:text-2xl font-display font-semibold text-white leading-snug no-underline">
                        {selectedMovie.title}
                      </h3>

                      <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-white/60">
                        {isTv && (
                          <span className="text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 text-white/75">
                            TV
                          </span>
                        )}
                        {selectedMovie.year > 0 && <span>{selectedMovie.year}</span>}
                        {duration && (
                          <>
                            {selectedMovie.year > 0 && <span className="text-white/25" aria-hidden="true">·</span>}
                            <span>{duration}</span>
                          </>
                        )}
                        {rating > 0 && (
                          <span className="bg-white/[0.08] border border-white/10 rounded-[8px] px-2.5 py-1 text-sm font-semibold text-white inline-flex items-center gap-1.5 tabular-nums ml-0.5">
                            <Star className="w-3.5 h-3.5 text-[#F5C518] fill-[#F5C518]" aria-hidden="true" />
                            <span>{rating.toFixed(1)}</span>
                            <span className="text-white/45 font-normal text-xs">/ 10</span>
                          </span>
                        )}
                      </div>

                      {genresList.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2.5">
                          {genresList.slice(0, 4).map((g: string) => (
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
                        {isTrailerLoading ? (
                          <span className="bg-white/[0.05] border border-white/10 text-white/45 font-medium rounded-[8px] px-4 py-2 text-sm inline-flex items-center gap-2">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            Trailer
                          </span>
                        ) : currentTrailerKey ? (
                          <button
                            type="button"
                            onClick={() => setActiveTrailerKey(currentTrailerKey)}
                            className="bg-[#E50914] hover:bg-[#f6121d] text-white font-semibold rounded-[8px] px-4 py-2 text-sm inline-flex items-center gap-2 transition-colors cursor-pointer active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                            Watch Trailer
                          </button>
                        ) : null}

                        {imdbUrl ? (
                          <a
                            href={imdbUrl}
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
                    <div className="flex flex-wrap items-center gap-2">
                      {listType === 'Watchlist' && (
                        <button
                          type="button"
                          onClick={() => handleMoveToWatched(selectedMovie.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white text-black text-xs font-semibold hover:bg-white/90 transition-colors cursor-pointer active:scale-95"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Mark as Watched
                        </button>
                      )}

                      {(listType === 'Pass' || isPassAction(selectedMovie.action)) && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleMoveToWatchlist(selectedMovie.id)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white text-black text-xs font-semibold hover:bg-white/90 transition-colors cursor-pointer active:scale-95"
                          >
                            <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                            Add to Watchlist
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveToWatched(selectedMovie.id)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-white/12 border border-white/10 text-white text-xs font-medium transition-colors cursor-pointer active:scale-95"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            Mark as Watched
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemove(selectedMovie.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.04] hover:bg-red-500/15 border border-white/10 hover:border-red-500/25 text-white/60 hover:text-red-400 text-xs font-medium transition-colors cursor-pointer active:scale-95"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        {(listType === 'Pass' || isPassAction(selectedMovie.action)) ? 'Reset to Swipe Queue' : `Remove from ${listType}`}
                      </button>
                    </div>

                    {(listType === 'Watched' || selectedMovie.action === 'Watched') && (
                      <SentimentPicker
                        movieId={selectedMovie.id}
                        value={selectedMovie.sentiment ?? null}
                        onChange={(next) => handleUpdateSentiment(selectedMovie.id, next)}
                        movie={{
                          id: selectedMovie.id,
                          title: selectedMovie.title,
                          year: selectedMovie.year,
                          genre: selectedMovie.genre,
                          duration,
                          synopsis,
                          overview: synopsis,
                          poster_url: selectedMovie.poster_url ?? null,
                          rating,
                          imdb_id: imdbId,
                          trailer_key: currentTrailerKey ?? selectedMovie.trailer_key ?? null,
                          media_type: getMediaType(selectedMovie),
                        }}
                        compact
                      />
                    )}
                  </div>

                  {/* 3. Synopsis */}
                  <div className="pt-4 border-t border-white/10 space-y-2">
                    <h4 className="text-[11px] font-medium uppercase tracking-widest text-white/40">Synopsis</h4>
                    {isCastLoading && !rawSynopsis ? (
                      <div className="text-xs text-white/30 animate-pulse">Loading synopsis...</div>
                    ) : (
                      <p className="text-sm text-white/75 leading-relaxed">
                        {synopsis}
                      </p>
                    )}
                  </div>

                  {/* 4. Main Cast */}
                  <div className="pt-4 border-t border-white/10 space-y-2.5">
                    <h4 className="text-[11px] font-medium uppercase tracking-widest text-white/40">Main Cast</h4>
                    {isCastLoading ? (
                      <div className="flex flex-wrap gap-1.5 animate-pulse">
                        {[0, 1, 2, 3].map((i) => (
                          <div key={i} className="h-6 w-24 rounded-[8px] bg-white/[0.06]" />
                        ))}
                      </div>
                    ) : castMembers.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {castMembers.map((actor, idx) => (
                          <span
                            key={idx}
                            className="px-2.5 py-1 rounded-[8px] text-xs font-medium text-white/80 bg-white/[0.05] border border-white/[0.08]"
                          >
                            {actor}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-white/40">Cast information unavailable.</div>
                    )}
                  </div>

                  {/* 5. User Reviews */}
                  <UserReviews movieId={selectedMovie.id} />

                  {/* 6. Where to Watch */}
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
    </div>
  );
}
