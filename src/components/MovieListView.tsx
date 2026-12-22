import { useState, useEffect, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Filter, Star, ChevronDown, X, Search, RotateCcw, Play, Heart } from "lucide-react";
import { fetchWithUser } from "../lib/api";
import { isTvMedia, getMediaType, getTmdbWebUrl, type MediaType, type MediaFilter } from "../lib/media";
import StarRating from "./StarRating";
import { usePageMetaOverride } from "../hooks/usePageMeta";
import WatchProviders from "./WatchProviders";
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

export default function MovieListView({ listType, onBack }: { listType: 'Watched' | 'Watchlist' | 'Pass', onBack: () => void }) {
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
      fetchWithUser(`/api/movies/${selectedMovie.id}/trailer`)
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
  const [movieExtra, setMovieExtra] = useState<{ duration?: string; synopsis?: string }>({});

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
    fetchWithUser(`/api/movies/${selectedMovie.id}/credits`)
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data) {
          if (Array.isArray(data.cast) && data.cast.length > 0) {
            setCastMembers(data.cast);
          }
          if (data.duration || data.synopsis) {
            setMovieExtra(prev => ({
              ...prev,
              duration: data.duration || prev.duration,
              synopsis: (data.synopsis && data.synopsis !== 'No synopsis available.') ? data.synopsis : prev.synopsis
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
      fetchWithUser(`/api/movies/${selectedMovie.id}`)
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

  useEffect(() => {
    const fetchList = () => {
      fetchWithUser(`/api/profile?t=${Date.now()}`)
        .then(res => res.json())
        .then(data => {
          setMovies(data.history.filter((m: any) => matchesListType(m.action, listType)) as Movie[]);
          setLoading(false);
        })
        .catch(err => {
          console.error("MovieListView fetch error:", err);
          setLoading(false);
        });
    };

    fetchList();
    window.addEventListener('watchit:swipes-updated', fetchList);
    return () => {
      window.removeEventListener('watchit:swipes-updated', fetchList);
    };
  }, [listType]);

  const handleRemove = async (movieId: string) => {
    try {
      setMovies(prev => prev.filter(m => m.id !== movieId));
      handleCloseMovie();
      await fetchWithUser(`/api/swipe/${movieId}`, { method: 'DELETE' });
    } catch (e) {
      console.error(e);
    }
  };

  const handleMoveToWatched = async (movieId: string) => {
    try {
      if (listType === 'Watchlist' || listType === 'Pass') {
        setMovies(prev => prev.filter(m => m.id !== movieId));
      } else {
        setMovies(prev => prev.map(m => m.id === movieId ? { ...m, action: 'Watched' } : m));
      }
      handleCloseMovie();
      await fetchWithUser(`/api/swipe/${movieId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'Watched' })
      });
    } catch (e) {
      console.error(e);
    }
  };

  const handleMoveToWatchlist = async (movieId: string) => {
    try {
      if (listType === 'Pass') {
        setMovies(prev => prev.filter(m => m.id !== movieId));
      }
      handleCloseMovie();
      await fetchWithUser(`/api/swipe/${movieId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'Watchlist' })
      });
    } catch (e) {
      console.error(e);
    }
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
              className="text-[11px] text-[#00dce5] hover:underline"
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
                className="w-full bg-[#181818] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-white appearance-none outline-none focus:border-[#00dce5] transition-colors"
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
                className="w-full bg-[#181818] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-white appearance-none outline-none focus:border-[#00dce5] transition-colors"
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
                className={`px-2 py-0.5 rounded text-[11px] font-medium transition-all ${
                  isActive
                    ? 'bg-[#00dce5] text-black font-semibold'
                    : 'bg-white/5 hover:bg-white/10 text-white/60 hover:text-white border border-white/5'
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
              <span className="text-[10px] bg-[#00dce5]/20 text-[#00dce5] px-1.5 py-0.2 rounded font-bold">
                {selectedGenres.length}
              </span>
            )}
          </div>
          {selectedGenres.length > 0 && (
            <button 
              onClick={() => setSelectedGenres([])} 
              className="text-[11px] text-[#00dce5] hover:underline"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto pr-1 custom-scrollbar [scrollbar-width:thin] [scrollbar-color:#3f3f46_transparent]">
          {uniqueGenres.map(genre => {
            const isSelected = selectedGenres.includes(genre);
            return (
              <button
                key={genre}
                type="button"
                onClick={() => toggleGenre(genre)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                  isSelected 
                    ? 'bg-[#00dce5] text-black font-semibold shadow-sm shadow-[#00dce5]/20' 
                    : 'bg-white/5 hover:bg-white/10 text-white/70 hover:text-white border border-white/10'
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
              className="text-[11px] text-yellow-400 hover:underline"
            >
              Reset
            </button>
          )}
        </div>

        <div className="flex items-center justify-between text-xs font-bold text-white px-0.5">
          <span className="flex items-center gap-1 bg-yellow-500/10 border border-yellow-500/20 text-yellow-400 px-2 py-0.5 rounded-md">
            <Star className="w-3 h-3 fill-current" /> {minRating.toFixed(1)}
          </span>
          <span className="text-white/30 text-[11px]">to</span>
          <span className="flex items-center gap-1 bg-yellow-500/10 border border-yellow-500/20 text-yellow-400 px-2 py-0.5 rounded-md">
            <Star className="w-3 h-3 fill-current" /> {maxRating.toFixed(1)}
          </span>
        </div>

        {/* Dual Thumb Range Slider Track */}
        <div className="relative pt-2 pb-2">
          <div className="relative h-2 w-full">
            {/* Background track */}
            <div className="absolute inset-0 bg-white/10 rounded-full" />
            
            {/* Active highlighted range bar */}
            <div 
              className="absolute top-0 bottom-0 bg-yellow-400 rounded-full"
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
              className="absolute inset-0 w-full appearance-none bg-transparent pointer-events-none z-10 [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:shadow-lg [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-0"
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
              className="absolute inset-0 w-full appearance-none bg-transparent pointer-events-none z-10 [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:shadow-lg [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-0"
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
                className={`flex-1 py-1 rounded text-[11px] font-medium transition-all text-center ${
                  isSelected 
                    ? 'bg-yellow-400 text-black font-bold' 
                    : 'bg-white/5 hover:bg-white/10 text-white/60 hover:text-white border border-white/5'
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
    <div className="w-full px-4 sm:px-6 lg:px-8 py-6 pb-20 md:pb-32 flex flex-col md:flex-row gap-6 lg:gap-8 relative">
      {/* Desktop Filter Sidebar (Pins flush left on PC view) */}
      <aside className="hidden md:block w-64 lg:w-72 shrink-0 md:sticky md:top-20 self-start">
        <div className="bg-[#121212] border border-white/10 rounded-md p-5 shadow-2xl space-y-6">
          <div className="flex justify-between items-center pb-3 border-b border-white/10">
            <h3 className="font-bold text-base text-white flex items-center gap-2">
              <Filter className="w-4 h-4 text-yellow-400" /> Filters
              {activeFiltersCount > 0 && (
                <span className="text-[10px] bg-yellow-400/20 text-yellow-400 px-1.5 py-0.5 rounded-full font-bold">
                  {activeFiltersCount}
                </span>
              )}
            </h3>
            {activeFiltersCount > 0 && (
              <button 
                onClick={clearFilters} 
                className="text-xs text-white/50 hover:text-white transition-colors flex items-center gap-1"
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
              className="text-xs font-semibold text-yellow-400 hover:text-yellow-300 hover:underline mb-1.5 inline-flex items-center gap-1"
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
            className="md:hidden bg-[#181818] border border-white/10 px-4 py-2 rounded-md text-sm font-medium flex items-center justify-between gap-2 text-white hover:bg-white/5 self-start"
          >
            <span className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-yellow-400" /> Filters
              {activeFiltersCount > 0 && (
                <span className="text-[10px] bg-yellow-400 text-black px-1.5 py-0.5 rounded-full font-bold">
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
              <div className="bg-[#121212] border border-white/10 rounded-md p-5 shadow-2xl space-y-6">
                <div className="flex justify-between items-center pb-3 border-b border-white/10">
                  <span className="text-xs font-bold text-white uppercase tracking-wider">Refine Results</span>
                  {activeFiltersCount > 0 && (
                    <button onClick={clearFilters} className="text-xs text-[#00dce5] hover:underline">Clear All</button>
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
            className="w-full bg-[#141414] border border-white/10 rounded-md pl-10 pr-10 py-2.5 text-sm text-white placeholder:text-white/40 outline-none focus:border-[#00dce5] transition-colors"
          />
          {searchQuery && (
            <button 
              onClick={() => setSearchQuery('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Movies Grid */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-24">
            <div className="w-8 h-8 rounded-full border-2 border-t-[#00dce5] border-white/10 animate-spin mb-3" />
            <p className="text-xs text-white/40 font-medium">Loading collection...</p>
          </div>
        ) : filteredMovies.length === 0 ? (
          <div className="text-center py-20 bg-[#121212] border border-dashed border-white/10 rounded-lg p-8">
            <p className="text-white/60 text-base font-medium mb-1">No movies match your filters</p>
            <p className="text-white/40 text-xs mb-4">Try adjusting your year, genre, or rating criteria.</p>
            {activeFiltersCount > 0 && (
              <button 
                onClick={clearFilters} 
                className="px-4 py-2 bg-[#00dce5] text-black text-xs font-bold rounded-md hover:bg-[#00c5cd] transition-colors cursor-pointer"
              >
                Clear all filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3 sm:gap-4">
            <AnimatePresence>
              {visibleMovies.map((movie) => (
                <motion.div 
                  key={movie.id}
                  layout
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.2 }}
                  className="group relative aspect-[2/3] rounded-md overflow-hidden shadow-lg border border-white/5 bg-[#141414] cursor-pointer"
                  onClick={() => handleSelectMovie(movie)}
                >
                  <img 
                    src={movie.poster_url} 
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" 
                    alt={movie.title ? `Poster for ${movie.title}` : "Movie poster"} 
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity" />
                  {isTvMedia(movie) && (
                    <span className="absolute top-1.5 left-1.5 z-10 pointer-events-none px-1.5 py-0.5 rounded bg-black/70 backdrop-blur-sm border border-white/15 text-[9px] font-semibold uppercase tracking-wider text-white/85 leading-none shadow-md">
                      TV
                    </span>
                  )}
                  {listType === 'Watched' && <SentimentCornerBadge sentiment={movie.sentiment} />}
                  
                  <div className="absolute bottom-0 left-0 w-full p-3 translate-y-0 sm:translate-y-3 sm:group-hover:translate-y-0 transition-transform">
                    <h2 className="text-xs sm:text-sm font-bold text-white mb-1 leading-tight truncate">{movie.title}</h2>
                    <div className="flex items-center gap-2 text-[11px] font-medium">
                      <span className="text-white/60">{movie.year}</span>
                      {movie.rating != null && (
                        <span className="flex items-center gap-0.5 text-yellow-400 font-semibold">
                          <Star className="w-3 h-3 fill-current" /> {Number(movie.rating).toFixed(1)}
                        </span>
                      )}
                    </div>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}

        {/* Incremental loading sentinel */}
        {displayLimit < filteredMovies.length && (
          <div ref={loadMoreRef} className="py-8 flex justify-center items-center">
            <div className="w-6 h-6 rounded-full border-2 border-t-yellow-400 border-white/10 animate-spin" />
          </div>
        )}
      </main>

      {/* Selected Movie Modal */}
      <AnimatePresence>
        {selectedMovie && (() => {
          const isTv = isTvMedia(selectedMovie);
          const imdbId = selectedMovie.imdb_id || (selectedMovie as any).imdbId;
          const imdbUrl = imdbId ? `https://www.imdb.com/title/${imdbId}/` : null;
          const duration = movieExtra.duration || selectedMovie.duration || (isTv ? "" : "120m");
          const rawSynopsis = (selectedMovie.synopsis && selectedMovie.synopsis !== 'No synopsis available.') 
            ? selectedMovie.synopsis 
            : movieExtra.synopsis;
          const synopsis = rawSynopsis || (isCastLoading ? "" : "No synopsis available.");
          const genre = selectedMovie.genre || "";
          const rating = selectedMovie.rating != null ? selectedMovie.rating : 0;

          return (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm" 
              onClick={handleCloseMovie}
            >
              <motion.div 
                initial={{ scale: 0.95, opacity: 0, y: 10 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.95, opacity: 0, y: 10 }}
                className="relative bg-[#1c1b1b] border border-white/10 p-5 sm:p-6 rounded-2xl max-w-xl md:max-w-2xl w-full shadow-2xl max-h-[90dvh] overflow-y-auto overscroll-contain" 
                onClick={e => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={handleCloseMovie}
                  className="absolute top-4 right-4 z-20 p-1.5 rounded-lg text-white/50 hover:text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white/70 transition-colors cursor-pointer"
                  aria-label="Close modal"
                  title="Close"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>

                <div className="flex flex-col md:flex-row gap-5 md:gap-6">
                  {/* LEFT SIDE: Poster, Title, Meta, Stars, Synopsis, Cast */}
                  <div className="flex-1 min-w-0 flex flex-col justify-between space-y-4">
                    {/* Top Row: Poster + Title + Meta + Star Rating */}
                    <div className="flex gap-4 items-start">
                      {imdbUrl ? (
                        <a
                          href={imdbUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 transition-transform hover:scale-105"
                          title="Open in IMDb"
                        >
                          <img 
                            src={selectedMovie.poster_url} 
                            loading="lazy"
                            decoding="async"
                            className="w-20 h-28 sm:w-24 sm:h-36 object-cover rounded-lg shadow-md border border-white/10 shrink-0" 
                            alt={selectedMovie.title ? `Poster for ${selectedMovie.title}` : "Movie poster"} 
                          />
                        </a>
                      ) : (
                        <div className="shrink-0">
                          <img 
                            src={selectedMovie.poster_url} 
                            loading="lazy"
                            decoding="async"
                            className="w-20 h-28 sm:w-24 sm:h-36 object-cover rounded-lg shadow-md border border-white/10 shrink-0" 
                            alt={selectedMovie.title ? `Poster for ${selectedMovie.title}` : "Movie poster"} 
                          />
                        </div>
                      )}

                      <div className="flex-1 min-w-0 pr-9 md:pr-0">
                        {imdbUrl ? (
                          <a
                            href={imdbUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="hover:underline hover:text-[#F5C518] transition-colors"
                            title="Open in IMDb"
                          >
                            <h3 className="text-lg sm:text-xl font-bold text-white leading-tight mb-1">
                              {selectedMovie.title}
                            </h3>
                          </a>
                        ) : (
                          <h3 className="text-lg sm:text-xl font-bold text-white leading-tight mb-1">
                            {selectedMovie.title}
                          </h3>
                        )}

                        <div className="flex flex-wrap items-center gap-2 text-xs text-white/60 mb-2">
                          {isTv && (
                            <span className="text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 text-white/70">
                              TV
                            </span>
                          )}
                          {selectedMovie.year > 0 && <span>{selectedMovie.year}</span>}
                          {duration && (
                            <>
                              {selectedMovie.year > 0 && <span>•</span>}
                              <span>{duration}</span>
                            </>
                          )}
                        </div>

                        {/* Genre Badges */}
                        {genre && (
                          <div className="flex flex-wrap gap-1.5 mb-2.5">
                            {genre.split(',').map((g: string) => g.trim()).filter(Boolean).slice(0, 3).map((g: string) => (
                              <span key={g} className="px-2 py-0.5 rounded-md bg-white/10 text-white/80 text-[11px] font-medium border border-white/5">
                                {g}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Reviews out of 5 Yellow Stars */}
                        <div className="pt-0.5">
                          <StarRating rating={rating} />
                        </div>
                      </div>
                    </div>

                    {/* Synopsis Section */}
                    <div className="space-y-1">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-white/40">Synopsis</h4>
                      {isCastLoading && !rawSynopsis ? (
                        <div className="text-xs text-white/30 animate-pulse">Loading synopsis...</div>
                      ) : (
                        <p className="text-xs sm:text-sm text-white/70 leading-relaxed line-clamp-3 sm:line-clamp-4">
                          {synopsis}
                        </p>
                      )}
                    </div>

                    {/* Where to Watch Section */}
                                        {(listType === 'Watched' || selectedMovie.action === 'Watched') && (
                      <SentimentPicker
                        movieId={selectedMovie.id}
                        value={selectedMovie.sentiment ?? null}
                        onChange={(next) => handleUpdateSentiment(selectedMovie.id, next)}
                        compact
                      />
                    )}

                    <WatchProviders movieId={selectedMovie.id} compact />

                    {/* Main Cast Section */}
                    <div className="space-y-1.5">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-white/40">Main Cast</h4>
                      {isCastLoading ? (
                        <div className="text-xs text-white/30 animate-pulse">Loading cast members...</div>
                      ) : castMembers.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {castMembers.map((actor, idx) => (
                            <span key={idx} className="text-xs text-white/80 bg-white/5 px-2 py-0.5 rounded-md border border-white/5">
                              {actor}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className="text-xs text-white/40 italic">Cast information unavailable</div>
                      )}
                    </div>
                  </div>

                  {/* RIGHT SIDE: Action Buttons */}
                  <div className="w-full md:w-56 shrink-0 flex flex-col justify-center space-y-2.5 md:border-l md:border-white/10 md:pl-6 md:pt-9 pt-3 border-t md:border-t-0 border-white/10">
                    {listType === 'Watchlist' && (
                      <button 
                        onClick={() => handleMoveToWatched(selectedMovie.id)}
                        className="w-full py-2.5 bg-white text-black text-xs sm:text-sm font-bold rounded-xl hover:bg-gray-200 transition-colors shadow-lg cursor-pointer"
                      >
                        Mark as Watched
                      </button>
                    )}

                    {(listType === 'Pass' || isPassAction(selectedMovie.action)) && (
                      <>
                        <button 
                          onClick={() => handleMoveToWatchlist(selectedMovie.id)}
                          className="w-full py-2.5 bg-[#f59e0b] hover:bg-[#d97706] text-black text-xs sm:text-sm font-bold rounded-xl transition-colors shadow-lg cursor-pointer"
                        >
                          Add to Watchlist
                        </button>
                        <button 
                          onClick={() => handleMoveToWatched(selectedMovie.id)}
                          className="w-full py-2.5 bg-white text-black text-xs sm:text-sm font-bold rounded-xl hover:bg-gray-200 transition-colors shadow-lg cursor-pointer"
                        >
                          Mark as Watched
                        </button>
                      </>
                    )}

                    {isTrailerLoading ? (
                      <button 
                        disabled
                        className="w-full py-2.5 bg-red-600/70 text-white/90 text-xs sm:text-sm font-bold rounded-xl shadow-lg flex items-center justify-center gap-2 cursor-wait"
                      >
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Loading Trailer...</span>
                      </button>
                    ) : currentTrailerKey ? (
                      <button 
                        onClick={() => setActiveTrailerKey(currentTrailerKey)}
                        className="w-full py-2.5 bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-bold rounded-xl transition-colors shadow-lg flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>Watch Trailer</span>
                      </button>
                    ) : (
                      <button 
                        disabled
                        className="w-full py-2.5 bg-white/5 border border-white/10 text-white/40 text-xs sm:text-sm font-semibold rounded-xl flex items-center justify-center gap-2 cursor-not-allowed"
                        title="Trailer not available for this movie"
                      >
                        <Play className="w-4 h-4 opacity-40" />
                        <span>Trailer Unavailable</span>
                      </button>
                    )}

                    {imdbUrl ? (
                      <a
                        href={imdbUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2.5 bg-[#F5C518] hover:bg-[#e2b616] text-black text-xs sm:text-sm font-bold rounded-xl transition-colors shadow-lg flex items-center justify-center gap-2 text-center cursor-pointer"
                      >
                        Open in IMDb
                      </a>
                    ) : (
                      <a
                        href={getTmdbWebUrl(selectedMovie)}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ backgroundColor: 'rgb(3, 37, 65)' }}
                        className="w-full py-2.5 hover:opacity-90 text-white text-xs sm:text-sm font-bold rounded-xl transition-colors shadow-lg flex items-center justify-center gap-2 text-center cursor-pointer"
                      >
                        Open in TMDb
                      </a>
                    )}

                    <button 
                      onClick={() => handleRemove(selectedMovie.id)}
                      className="w-full py-2.5 bg-red-500/10 text-red-500 text-xs sm:text-sm font-bold rounded-xl hover:bg-red-500/20 transition-colors cursor-pointer"
                    >
                      {(listType === 'Pass' || isPassAction(selectedMovie.action)) ? 'Reset to Swipe Queue' : `Remove from ${listType}`}
                    </button>

                    <button 
                      onClick={handleCloseMovie}
                      className="w-full py-2 bg-transparent text-white/60 text-xs sm:text-sm font-bold rounded-xl hover:text-white transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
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
