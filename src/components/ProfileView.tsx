import { useState, useEffect, useRef, useId } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ChevronRight, Play, X, Camera, Star, ExternalLink, Film, Loader2, Check, Bookmark, Trash2, Share2, Copy } from "lucide-react";
import {
  fetchWithUser,
  fetchOptionalAuth,
  enqueueSwipeMutation,
  getLatestSwipeMutationSeq,
  setLastSwipeOutcome,
} from "../lib/api";
import { logout } from "../lib/firebase.ts";
import {
  getGuestProfilePayload,
  removeGuestSwipe,
  updateGuestSwipeAction,
} from "../lib/guestStore";
import { isTvMedia, getMediaType, getTmdbWebUrl, type MediaFilter } from "../lib/media";
import { usePageMetaOverride } from "../hooks/usePageMeta";
import WatchProviders from "./WatchProviders";
import UserReviews from "./UserReviews";
import SentimentPicker, { SentimentCornerBadge, type MovieSentiment } from "./SentimentPicker";
const isPassAction = (action: string | undefined | null) => action === 'Pass' || action === 'Not Watched';
const matchesListType = (action: string | undefined | null, type: 'Watched' | 'Watchlist' | 'Pass') => {
  if (type === 'Pass') return isPassAction(action);
  return action === type;
};

export default function ProfileView({
  onViewList,
  isActive = true,
  isAuthenticated = false,
  isAuthLoading = false,
  isSyncingGuest = false,
  onOpenSignIn,
}: {
  onViewList: (type: 'Watched' | 'Watchlist' | 'Pass') => void;
  isActive?: boolean;
  isAuthenticated?: boolean;
  isAuthLoading?: boolean;
  isSyncingGuest?: boolean;
  onOpenSignIn?: () => void;
}) {
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
  const [isEditing, setIsEditing] = useState(() => {
    return !!window.history.state?.profileEditing;
  });
  const [selectedMovie, setSelectedMovie] = useState<any>(null);
  const [currentTrailerKey, setCurrentTrailerKey] = useState<string | null>(null);
  const [activeTrailerKey, setActiveTrailerKey] = useState<string | null>(null);
  const [isTrailerLoading, setIsTrailerLoading] = useState(false);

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
  
  const [editName, setEditName] = useState("");
  const [editUsername, setEditUsername] = useState("");
  const [editBio, setEditBio] = useState("");
  const [editAvatar, setEditAvatar] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isTogglingPrivacy, setIsTogglingPrivacy] = useState(false);
  const [privacyError, setPrivacyError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const displayNameInputId = useId();
  const usernameInputId = useId();
  const bioInputId = useId();
  const privacySwitchLabelId = useId();

  const isEditingRef = useRef(isEditing);
  const profileRef = useRef(profile);
  const selectedMovieRef = useRef(selectedMovie);

  useEffect(() => {
    isEditingRef.current = isEditing;
  }, [isEditing]);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    selectedMovieRef.current = selectedMovie;
  }, [selectedMovie]);

  const [cols, setCols] = useState(4);

  useEffect(() => {
    const updateCols = () => {
      const w = window.innerWidth;
      if (w >= 1024) setCols(8);
      else if (w >= 768) setCols(6);
      else if (w >= 640) setCols(5);
      else setCols(4);
    };
    updateCols();
    window.addEventListener('resize', updateCols);
    return () => window.removeEventListener('resize', updateCols);
  }, []);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchProfileData = () => {
    if (isAuthLoading || isSyncingGuest) {
      return;
    }

    if (!isAuthenticated) {
      const localProfile = getGuestProfilePayload();
      setProfile(localProfile);
      setLoading(false);
      return;
    }

    fetchWithUser(`/api/profile?t=${Date.now()}`)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Failed to fetch profile (${res.status})`);
        }
        return res.json();
      })
      .then(data => {
        setProfile(data);
        if (!isEditingRef.current) {
          setEditName(data.name || "");
          setEditUsername(data.username || "");
          setEditBio(data.bio || "");
          setEditAvatar(data.avatar_url || "");
        }
        setLoading(false);
      })
      .catch(err => {
        console.error("Profile fetch error:", err);
        setLoading(false);
      });
  };

  const fetchProfileDataRef = useRef(fetchProfileData);
  useEffect(() => {
    fetchProfileDataRef.current = fetchProfileData;
  });

  useEffect(() => {
    if (isAuthLoading || isSyncingGuest) {
      setLoading(true);
      return;
    }
    if (isActive) {
      fetchProfileData();
    }
  }, [isActive, isAuthenticated, isAuthLoading, isSyncingGuest]);

  useEffect(() => {
    if (!isAuthLoading && !isSyncingGuest) {
      fetchProfileDataRef.current();
    }

    const handleFocus = () => fetchProfileDataRef.current();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') fetchProfileDataRef.current();
    };

    const handleTabActivated = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (!customEvent.detail || customEvent.detail.tab === 'profile') {
        fetchProfileDataRef.current();
      }
    };

    const handleSwipeSaved = () => {
      fetchProfileDataRef.current();
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('watchit:tab-activated', handleTabActivated);
    window.addEventListener('watchit:swipe-saved', handleSwipeSaved);
    window.addEventListener('watchit:swipes-updated', handleSwipeSaved);
    window.addEventListener('watchit:sentiment-updated', handleSwipeSaved);
    window.addEventListener('watchit:guest-synced', handleSwipeSaved);
    window.addEventListener('storage', handleSwipeSaved);

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('watchit:tab-activated', handleTabActivated);
      window.removeEventListener('watchit:swipe-saved', handleSwipeSaved);
      window.removeEventListener('watchit:swipes-updated', handleSwipeSaved);
      window.removeEventListener('watchit:sentiment-updated', handleSwipeSaved);
      window.removeEventListener('watchit:guest-synced', handleSwipeSaved);
      window.removeEventListener('storage', handleSwipeSaved);
    };
  }, [isAuthenticated, isAuthLoading, isSyncingGuest]);

  // Listen to popstate to trap back button for Edit Profile mode and movie modal
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      // 1. Movie modal
      const hasMovieModal = !!event.state?.movieModal;
      if (selectedMovieRef.current && !hasMovieModal) {
        setSelectedMovie(null);
      }

      // 2. Profile edit mode
      const hasEditing = !!event.state?.profileEditing;
      if (isEditingRef.current && !hasEditing) {
        setIsEditing(false);
        setEditError(null);
        if (profileRef.current) {
          setEditName(profileRef.current.name || "");
          setEditUsername(profileRef.current.username || "");
          setEditBio(profileRef.current.bio || "");
          setEditAvatar(profileRef.current.avatar_url || "");
        }
      } else if (!isEditingRef.current && hasEditing) {
        setIsEditing(true);
      }

      // 3. Tab popstate
      if (window.history.state?.tab === 'profile') {
        fetchProfileDataRef.current();
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleStartEdit = () => {
    setEditError(null);
    if (profile) {
      setEditName(profile.name || "");
      setEditUsername(profile.username || "");
      setEditBio(profile.bio || "");
      setEditAvatar(profile.avatar_url || "");
    }
    setIsEditing(true);
    window.history.pushState({ ...window.history.state, profileEditing: true }, '');
  };

  const handleCancelEdit = () => {
    setEditError(null);
    if (window.history.state?.profileEditing) {
      window.history.back();
    } else {
      setIsEditing(false);
      if (profile) {
        setEditName(profile.name || "");
        setEditUsername(profile.username || "");
        setEditBio(profile.bio || "");
        setEditAvatar(profile.avatar_url || "");
      }
    }
  };

  const handleSave = async () => {
    if (isSaving) return;
    setEditError(null);
    const trimmedUsername = editUsername.trim().replace(/^@+/, "");
    if (trimmedUsername && !/^[a-zA-Z0-9_]{3,24}$/.test(trimmedUsername)) {
      setEditError("Username must be 3-24 characters using letters, numbers, or underscores.");
      return;
    }
    setIsSaving(true);
    try {
      const res = await fetchWithUser('/api/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: editName,
          username: trimmedUsername,
          bio: editBio,
          avatar_url: editAvatar
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setProfile((prev: any) => prev ? ({
          ...prev,
          name: editName,
          username: data.username !== undefined ? data.username : (trimmedUsername || null),
          isPublic: data.isPublic !== undefined ? data.isPublic : prev.isPublic,
          bio: editBio,
          avatar_url: editAvatar
        }) : prev);
        if (window.history.state?.profileEditing) {
          window.history.back();
        } else {
          setIsEditing(false);
        }
      } else {
        setEditError(data?.error || "Could not save profile changes.");
      }
    } catch (e) {
      console.error(e);
      setEditError("Could not save profile changes. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePrivacy = async () => {
    if (!profile?.username || isTogglingPrivacy) return;
    const prevValue = Boolean(profile.isPublic);
    const nextValue = !prevValue;
    setPrivacyError(null);
    setIsTogglingPrivacy(true);
    setProfile((prev: any) => (prev ? { ...prev, isPublic: nextValue } : prev));
    try {
      const res = await fetchWithUser('/api/profile/privacy', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPublic: nextValue }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "Failed to update sharing settings.");
      }
      setProfile((prev: any) => (prev ? { ...prev, isPublic: Boolean(data.isPublic) } : prev));
    } catch (err: any) {
      setProfile((prev: any) => (prev ? { ...prev, isPublic: prevValue } : prev));
      setPrivacyError(err?.message || "Failed to update sharing settings.");
    } finally {
      setIsTogglingPrivacy(false);
    }
  };

  const handleCopyShareLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = url;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopiedLink(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => {
      setCopiedLink(false);
      copyTimerRef.current = null;
    }, 2000);
  };

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleSelectMovie = (movie: any) => {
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
    if (!selectedMovie && !activeTrailerKey && !isShareOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeTrailerKey) {
          setActiveTrailerKey(null);
        } else if (selectedMovie) {
          handleCloseMovie();
        } else if (isShareOpen) {
          setIsShareOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedMovie, activeTrailerKey, isShareOpen]);

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setEditAvatar(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemove = (movieId: string) => {
    const removedMovie = profile?.history?.find((h: any) => h.id === movieId || h.movie_id === movieId);
    const actionKey = removedMovie?.action === 'Watched' ? 'watched' : isPassAction(removedMovie?.action) ? 'pass' : 'watchlist';
    setProfile((prev: any) => prev ? ({
      ...prev,
      counts: {
        ...prev.counts,
        [actionKey]: Math.max(0, (prev.counts?.[actionKey] || 0) - 1)
      },
      history: prev.history.filter((h: any) => h.movie_id !== movieId && h.id !== movieId)
    }) : prev);
    handleCloseMovie();

    if (!isAuthenticated) {
      removeGuestSwipe(movieId);
      setProfile(getGuestProfilePayload());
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
        fetchProfileData();
      });
  };

  const handleMoveToWatched = (movieId: string) => {
    const movie = profile?.history?.find((h: any) => h.id === movieId || h.movie_id === movieId);
    const prevActionKey = isPassAction(movie?.action) ? 'pass' : movie?.action === 'Watchlist' ? 'watchlist' : null;
    setProfile((prev: any) => prev ? ({
      ...prev,
      counts: {
        ...prev.counts,
        ...(prevActionKey ? { [prevActionKey]: Math.max(0, (prev.counts?.[prevActionKey] || 0) - 1) } : {}),
        watched: (prev.counts?.watched || 0) + 1
      },
      history: prev.history.map((h: any) => (h.movie_id === movieId || h.id === movieId) ? { ...h, action: 'Watched' } : h)
    }) : prev);
    handleCloseMovie();

    if (!isAuthenticated) {
      updateGuestSwipeAction(movieId, 'Watched');
      setProfile(getGuestProfilePayload());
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
        fetchProfileData();
      });
  };

  const handleMoveToWatchlist = (movieId: string) => {
    const movie = profile?.history?.find((h: any) => h.id === movieId || h.movie_id === movieId);
    const prevActionKey = isPassAction(movie?.action) ? 'pass' : movie?.action === 'Watched' ? 'watched' : null;
    setProfile((prev: any) => prev ? ({
      ...prev,
      counts: {
        ...prev.counts,
        ...(prevActionKey ? { [prevActionKey]: Math.max(0, (prev.counts?.[prevActionKey] || 0) - 1) } : {}),
        watchlist: (prev.counts?.watchlist || 0) + 1
      },
      history: prev.history.map((h: any) => (h.movie_id === movieId || h.id === movieId) ? { ...h, action: 'Watchlist', sentiment: null } : h)
    }) : prev);
    handleCloseMovie();

    if (!isAuthenticated) {
      updateGuestSwipeAction(movieId, 'Watchlist');
      setProfile(getGuestProfilePayload());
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
        fetchProfileData();
      });
  };

  const handleUpdateSentiment = (movieId: string, nextSentiment: MovieSentiment | null) => {
    setProfile((prev: any) => prev ? ({
      ...prev,
      history: prev.history.map((h: any) => (h.id === movieId || h.movie_id === movieId) ? { ...h, sentiment: nextSentiment } : h)
    }) : prev);
    setSelectedMovie((prev: any) => prev && prev.id === movieId ? { ...prev, sentiment: nextSentiment } : prev);
  };

  const renderMovieList = (title: string, actionType: 'Watchlist' | 'Watched' | 'Pass') => {
    const list = profile?.history
      ? profile.history.filter(
          (h: any) =>
            matchesListType(h.action, actionType) &&
            (mediaFilter === 'all' || getMediaType(h) === mediaFilter)
        )
      : [];
    const count =
      mediaFilter === 'all'
        ? actionType === 'Watched'
          ? (profile?.counts?.watched ?? list.length)
          : actionType === 'Pass'
          ? (profile?.counts?.pass ?? list.length)
          : (profile?.counts?.watchlist ?? list.length)
        : list.length;

    if (actionType === 'Pass' && count === 0) return null;
    const showViewAllCard = list.length > cols;
    const displayList = list.slice(0, showViewAllCard ? cols - 1 : cols);
    const remainingCount = count > displayList.length ? count - displayList.length : 0;

    return (
      <section className="space-y-4">
        <div className="flex justify-between items-center">
          <h2 className="text-lg md:text-xl font-display font-semibold text-white/90 flex items-center gap-2">
            <span>{title}</span>
            <span className="text-xs font-normal text-white/40 tabular-nums">({count})</span>
          </h2>
          <button
            type="button"
            onClick={() => onViewList(actionType)}
            className="text-xs font-medium text-white/55 hover:text-white transition-colors cursor-pointer"
          >
            View All
          </button>
        </div>
        {displayList.length === 0 ? (
          <p className="text-xs text-white/35 py-2">
            No {mediaFilter === 'tv' ? 'TV shows' : mediaFilter === 'movie' ? 'movies' : 'titles'} in {title.toLowerCase()} yet.
          </p>
        ) : (
        <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-x-3 gap-y-5 sm:gap-x-4">
          {displayList.map((movie: any) => (
            <button
              key={movie.id}
              type="button"
              onClick={() => handleSelectMovie(movie)}
              className="group flex flex-col text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 rounded-[12px]"
            >
              <div className="relative aspect-[2/3] w-full rounded-[12px] overflow-hidden bg-[#141313] ring-1 ring-white/10 group-hover:ring-white/25 group-hover:-translate-y-0.5 transition-all duration-200 shadow-lg">
                <img
                  src={movie.poster_url || undefined}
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
                {actionType === 'Watched' && <SentimentCornerBadge sentiment={movie.sentiment} />}
              </div>
              <h3 className="mt-2 text-xs font-medium text-white/85 group-hover:text-white truncate transition-colors w-full">
                {movie.title}
              </h3>
            </button>
          ))}
          {showViewAllCard && (
            <button
              type="button"
              onClick={() => onViewList(actionType)}
              className="group flex flex-col text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 rounded-[12px]"
            >
              <div className="relative aspect-[2/3] w-full rounded-[12px] overflow-hidden bg-[#141313] ring-1 ring-white/10 group-hover:ring-white/25 group-hover:-translate-y-0.5 transition-all duration-200 shadow-lg flex flex-col items-center justify-center">
                <img
                  src={list[cols - 1].poster_url || undefined}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover opacity-20 group-hover:opacity-15 transition-opacity"
                  alt={list[cols - 1]?.title ? `Poster for ${list[cols - 1].title}` : "More titles preview"}
                />
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 pointer-events-none px-1">
                  <div className="w-8 h-8 rounded-full bg-white/10 backdrop-blur-md flex items-center justify-center border border-white/15">
                    <ChevronRight className="w-4 h-4 text-white" aria-hidden="true" />
                  </div>
                  <span className="text-white/90 font-semibold text-[11px] tracking-wide">
                    +{remainingCount}
                  </span>
                </div>
              </div>
              <span className="mt-2 text-xs font-medium text-white/45 group-hover:text-white/75 truncate transition-colors w-full">
                View all
              </span>
            </button>
          )}
        </div>
        )}
      </section>
    );
  };

  if (loading && !profile) {
    return (
      <div className="relative max-w-5xl mx-auto px-6 pt-6 pb-32" role="status" aria-label="Loading profile">
        {/* Skeleton Hero Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6 mb-7 animate-pulse">
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="w-20 h-20 md:w-24 md:h-24 rounded-full bg-white/[0.06] ring-1 ring-white/10 shrink-0" />
            <div className="space-y-2.5 flex flex-col items-center sm:items-start">
              <div className="h-6 w-40 rounded-md bg-white/[0.08]" />
              <div className="h-3.5 w-52 rounded-md bg-white/[0.05]" />
              <div className="flex items-center gap-2 pt-1">
                <div className="h-6 w-24 rounded-full bg-white/[0.06]" />
                <div className="h-6 w-16 rounded-full bg-white/[0.04]" />
              </div>
            </div>
          </div>
          <div className="flex items-center justify-center md:justify-end gap-7">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="space-y-2 flex flex-col items-center md:items-end">
                <div className="h-6 w-10 rounded bg-white/[0.07]" />
                <div className="h-2.5 w-14 rounded bg-white/[0.04]" />
              </div>
            ))}
          </div>
        </div>

        {/* Skeleton Filter Toolbar */}
        <div className="border-b border-white/[0.07] pb-4 mb-6 flex items-center justify-between">
          <div className="h-8 w-44 rounded-full bg-white/[0.05] animate-pulse" />
          <div className="flex items-center gap-2 text-xs text-white/40">
            <div className="w-3.5 h-3.5 rounded-full border-2 border-white/15 border-t-white/70 animate-spin" aria-hidden="true" />
            <span>Loading profile...</span>
          </div>
        </div>

        {/* Skeleton Poster Rows */}
        <div className="space-y-9 animate-pulse">
          {[0, 1].map((row) => (
            <div key={row} className="space-y-4">
              <div className="flex justify-between items-center">
                <div className="h-5 w-36 rounded bg-white/[0.07]" />
                <div className="h-3.5 w-14 rounded bg-white/[0.04]" />
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-x-3 gap-y-5 sm:gap-x-4">
                {Array.from({ length: cols }).map((_, idx) => (
                  <div key={idx} className="space-y-2">
                    <div className="aspect-[2/3] w-full rounded-[12px] bg-white/[0.05] ring-1 ring-white/[0.06]" />
                    <div className="h-3 w-3/4 rounded bg-white/[0.05]" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!profile) return null;

  const filteredHistory = Array.isArray(profile?.history)
    ? profile.history.filter((h: any) => mediaFilter === 'all' || getMediaType(h) === mediaFilter)
    : [];

  const tasteStats = {
    watched:
      mediaFilter === 'all'
        ? profile?.counts?.watched ?? filteredHistory.filter((h: any) => h.action === 'Watched').length
        : filteredHistory.filter((h: any) => h.action === 'Watched').length,
    watchlist:
      mediaFilter === 'all'
        ? profile?.counts?.watchlist ?? filteredHistory.filter((h: any) => h.action === 'Watchlist').length
        : filteredHistory.filter((h: any) => h.action === 'Watchlist').length,
    loved: filteredHistory.filter((h: any) => h.action === 'Watched' && h.sentiment === 'loved').length,
  };

  const recentLovedPoster = Array.isArray(profile?.history)
    ? profile.history.find((h: any) => h.action === 'Watched' && h.sentiment === 'loved' && h.poster_url)?.poster_url
    : null;
  const recentWatchedPoster = Array.isArray(profile?.history)
    ? profile.history.find((h: any) => h.action === 'Watched' && h.poster_url)?.poster_url
    : null;
  const heroBackdropPoster = recentLovedPoster || recentWatchedPoster || null;

  return (
    <div className="relative max-w-5xl mx-auto px-6 pt-6 pb-32">
      {/* Subtle Ambient Atmospheric Banner from most recent Loved/Watched poster */}
      {heroBackdropPoster && (
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute -top-24 left-1/2 -translate-x-1/2 w-screen h-[360px] overflow-hidden -z-10"
        >
          <img
            src={heroBackdropPoster}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-20 blur-2xl scale-110"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0c0b0b]/45 via-[#0c0b0b]/75 to-[#0c0b0b]" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_18%,transparent_20%,#0c0b0b_82%)]" />
        </div>
      )}

      {/* Balanced Hero Header */}
      <section className="flex flex-col md:flex-row md:items-center md:justify-between gap-6 mb-7">
        {!isAuthenticated ? (
          <div className="text-center md:text-left min-w-0 flex-1">
            <h1 className="text-2xl md:text-[28px] font-display font-semibold tracking-tight text-white">
              Your Library
            </h1>
            <p className="text-white/45 text-sm mt-1">
              <span>Saved in this browser</span>
              {onOpenSignIn && (
                <>
                  <span className="mx-1.5 text-white/25" aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={onOpenSignIn}
                    className="group inline-flex items-center gap-0.5 text-white/80 hover:text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 rounded-sm"
                  >
                    <span className="underline decoration-white/25 group-hover:decoration-white/65 underline-offset-4">
                      Sign in to sync &amp; share
                    </span>
                    <span
                      aria-hidden="true"
                      className="text-white/45 group-hover:text-white group-hover:translate-x-0.5 transition-all"
                    >
                      →
                    </span>
                  </button>
                </>
              )}
            </p>
          </div>
        ) : (
        <div className="flex flex-col sm:flex-row items-center sm:items-start md:items-center gap-5 min-w-0 flex-1">
          <div className="relative shrink-0">
            <div
              onClick={isEditing && !isSaving ? () => fileInputRef.current?.click() : undefined}
              className={`relative w-20 h-20 md:w-24 md:h-24 rounded-full overflow-hidden ring-1 shrink-0 bg-[#141313] group shadow-xl transition-all ${
                isEditing && !isSaving
                  ? 'ring-white/30 cursor-pointer hover:ring-white/60'
                  : 'ring-white/15'
              }`}
            >
              <img 
                alt={profile?.name ? `${profile.name}'s profile avatar` : "User profile avatar"} 
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover" 
                src={isEditing ? (editAvatar || profile.avatar_url || "https://lh3.googleusercontent.com/aida-public/AB6AXuCIt82W2GZJFZbpWzZdY2X3ER7_6qkzNy4sk2HEPEyl0HxBJj68_Qe4uN8tvz57BTwNl3D1TffunDYTzKR-fi1GpIAzbKQGv_oj4bdc6s36jxHsjP8Mz-ceoxqbOTh38HWIKKi1269tq191KhzH3TarrD3uKRcCyw4fv1VN8aa7I8TIWppe-BT4kbqH51ksxDLMaZ4hGvLTOcuqtlhqern2xwX8afDRtOid2RfkRXSowZVMyD0lj6OmkaOFGHt8O3A4n-L-GGORooiY") : (profile.avatar_url || "https://lh3.googleusercontent.com/aida-public/AB6AXuCIt82W2GZJFZbpWzZdY2X3ER7_6qkzNy4sk2HEPEyl0HxBJj68_Qe4uN8tvz57BTwNl3D1TffunDYTzKR-fi1GpIAzbKQGv_oj4bdc6s36jxHsjP8Mz-ceoxqbOTh38HWIKKi1269tq191KhzH3TarrD3uKRcCyw4fv1VN8aa7I8TIWppe-BT4kbqH51ksxDLMaZ4hGvLTOcuqtlhqern2xwX8afDRtOid2RfkRXSowZVMyD0lj6OmkaOFGHt8O3A4n-L-GGORooiY")}
              />
              {isEditing && !isSaving && (
                <div className="absolute inset-0 bg-black/45 group-hover:bg-black/60 flex items-center justify-center transition-colors">
                  <Camera className="w-5 h-5 text-white/90" aria-hidden="true" />
                </div>
              )}
              {isSaving && (
                <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center">
                  <div className="w-5 h-5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                </div>
              )}
            </div>

            {isEditing && !isSaving && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Change profile photo"
                title="Change profile photo"
                className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full bg-[#141313] hover:bg-white text-white hover:text-black border border-white/25 flex items-center justify-center shadow-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70"
              >
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}

            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleAvatarUpload} 
              className="hidden" 
              accept="image/*"
            />
          </div>

          <div className="text-center sm:text-left min-w-0 flex-1 w-full">
            {isEditing ? (
              <div className="space-y-3 max-w-sm mx-auto sm:mx-0 text-left bg-[#141313]/80 border border-white/10 rounded-[14px] p-4">
                <div>
                  <label
                    htmlFor={displayNameInputId}
                    className="text-xs font-medium text-white/50 mb-1 block"
                  >
                    Display Name
                  </label>
                  <input
                    id={displayNameInputId}
                    type="text"
                    value={editName}
                    onChange={e => setEditName(e.target.value)}
                    disabled={isSaving}
                    className="w-full px-3.5 py-2 rounded-[12px] bg-white/[0.06] border border-white/15 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-white/45 focus:bg-white/[0.09] transition-colors disabled:opacity-50"
                    placeholder="Your display name"
                  />
                </div>
                <div>
                  <label
                    htmlFor={usernameInputId}
                    className="text-xs font-medium text-white/50 mb-1 block"
                  >
                    Username
                  </label>
                  <div className="flex items-center rounded-[12px] bg-white/[0.06] border border-white/15 focus-within:border-white/45 focus-within:bg-white/[0.09] transition-colors px-3">
                    <span className="text-sm text-white/40 select-none" aria-hidden="true">@</span>
                    <input
                      id={usernameInputId}
                      type="text"
                      value={editUsername}
                      onChange={e => {
                        setEditError(null);
                        setEditUsername(e.target.value.replace(/^@+/, ""));
                      }}
                      disabled={isSaving}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      maxLength={24}
                      className="w-full py-2 pl-1 bg-transparent text-sm text-white placeholder:text-white/30 focus:outline-none disabled:opacity-50"
                      placeholder="your_handle"
                    />
                  </div>
                  <p className="text-[11px] text-white/35 mt-1">
                    Used for your shareable <span className="text-white/55">/u/username</span> link.
                  </p>
                </div>
                <div>
                  <label
                    htmlFor={bioInputId}
                    className="text-xs font-medium text-white/50 mb-1 block"
                  >
                    Bio
                  </label>
                  <input
                    id={bioInputId}
                    type="text"
                    value={editBio}
                    onChange={e => setEditBio(e.target.value)}
                    disabled={isSaving}
                    className="w-full px-3.5 py-2 rounded-[12px] bg-white/[0.06] border border-white/15 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-white/45 focus:bg-white/[0.09] transition-colors disabled:opacity-50"
                    placeholder="Short bio or taste note"
                  />
                </div>
                {editError && (
                  <p role="alert" className="text-xs text-red-400">
                    {editError}
                  </p>
                )}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={isSaving}
                    className={`px-4 py-1.5 rounded-[12px] bg-white text-black text-xs font-semibold transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                      isSaving ? 'opacity-50 cursor-not-allowed' : 'hover:bg-white/90 active:scale-[0.98]'
                    }`}
                  >
                    {isSaving ? 'Saving...' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    disabled={isSaving}
                    className={`px-4 py-1.5 rounded-[12px] bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-medium text-white/75 hover:text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                      isSaving ? 'opacity-50 cursor-not-allowed' : ''
                    }`}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <>
                <h1 className="text-2xl md:text-[28px] font-display font-semibold tracking-tight text-white truncate">
                  {profile.name}
                </h1>
                {profile.username && (
                  <p className="text-xs font-medium text-white/45 mt-0.5 truncate">
                    @{profile.username}
                  </p>
                )}
                {profile.bio && (
                  <p className="text-white/50 text-sm mt-1 mb-3.5 line-clamp-2">{profile.bio}</p>
                )}
                {!profile.bio && <div className="mb-3" />}

                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                  <button
                    type="button"
                    onClick={handleStartEdit}
                    className="px-3 py-1 rounded-full text-xs font-medium bg-white/[0.06] hover:bg-white/12 border border-white/10 text-white/80 hover:text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                  >
                    Edit Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPrivacyError(null);
                      setCopiedLink(false);
                      setIsShareOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-white/[0.06] hover:bg-white/12 border border-white/10 text-white/80 hover:text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                  >
                    <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Share</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      localStorage.removeItem('guest_token');
                      await logout();
                      window.location.reload();
                    }}
                    className="px-2 py-1 text-xs font-medium text-white/45 hover:text-red-400 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 rounded"
                  >
                    Log Out
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
        )}

        {/* Right-Aligned Monochrome Taste Stats Strip */}
        <div
          aria-label="Taste summary"
          className="flex items-center justify-center md:justify-end gap-6 sm:gap-7 shrink-0 pt-1 md:pt-0"
        >
          <div className="text-center md:text-right">
            <div className="text-2xl font-display font-semibold text-white tabular-nums leading-none">
              {tasteStats.watched}
            </div>
            <div className="text-[10px] font-medium uppercase tracking-widest text-white/40 mt-1.5">
              Watched
            </div>
          </div>
          <div className="h-8 w-px bg-white/10" aria-hidden="true" />
          <div className="text-center md:text-right">
            <div className="text-2xl font-display font-semibold text-white tabular-nums leading-none">
              {tasteStats.watchlist}
            </div>
            <div className="text-[10px] font-medium uppercase tracking-widest text-white/40 mt-1.5">
              Watchlist
            </div>
          </div>
          <div className="h-8 w-px bg-white/10" aria-hidden="true" />
          <div className="text-center md:text-right">
            <div className="text-2xl font-display font-semibold text-white tabular-nums leading-none">
              {tasteStats.loved}
            </div>
            <div className="text-[10px] font-medium uppercase tracking-widest text-white/40 mt-1.5">
              Loved
            </div>
          </div>
        </div>
      </section>

      {/* Hairline-Separated Media Filter Toolbar Row */}
      <div className="border-b border-white/[0.07] pb-4 mb-6 flex items-center justify-center md:justify-start">
        <div
          role="group"
          aria-label="Filter library by media type"
          className="inline-flex items-center bg-white/[0.05] p-1 rounded-full border border-white/10"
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
                className={`px-4 py-1.5 rounded-full text-xs transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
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
      </div>

      <div className="flex flex-col gap-9">
        {renderMovieList('My Watchlist', 'Watchlist')}
        {renderMovieList('Watched', 'Watched')}
        {renderMovieList('Not Watched', 'Pass')}
      </div>

      <AnimatePresence>
        {selectedMovie && (() => {
          const isTv = isTvMedia(selectedMovie);
          const imdbId = movieExtra.imdb_id || selectedMovie.imdb_id || selectedMovie.imdbId || null;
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
                      {selectedMovie.action === 'Watchlist' && (
                        <button
                          type="button"
                          onClick={() => handleMoveToWatched(selectedMovie.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white text-black text-xs font-semibold hover:bg-white/90 transition-colors cursor-pointer active:scale-95"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Mark as Watched
                        </button>
                      )}

                      {isPassAction(selectedMovie.action) && (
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
                        {isPassAction(selectedMovie.action) ? 'Reset to Swipe Queue' : `Remove from ${selectedMovie.action}`}
                      </button>
                    </div>

                    {selectedMovie.action === 'Watched' && (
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

      {/* Share Public Profile Modal */}
      <AnimatePresence>
        {isShareOpen && (() => {
          const hasUsername = Boolean(profile.username && String(profile.username).trim());
          const cleanHandle = hasUsername ? String(profile.username).trim() : "";
          const sharePath = cleanHandle ? `/u/${encodeURIComponent(cleanHandle)}` : "";
          const shareUrl =
            sharePath && typeof window !== "undefined"
              ? `${window.location.origin}${sharePath}`
              : "";
          const canNativeShare =
            typeof navigator !== "undefined" && typeof navigator.share === "function";
          const isPublic = Boolean(profile.isPublic);

          return (
            <div
              className="fixed inset-0 z-[60] flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Share profile"
            >
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="absolute inset-0 bg-black/75"
                onClick={() => setIsShareOpen(false)}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 10 }}
                transition={{ type: "tween", duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                onClick={(e) => e.stopPropagation()}
                className="relative bg-[#141313] border border-white/10 rounded-[16px] max-w-md w-full p-6 z-[60] shadow-2xl"
              >
                <div className="flex items-center justify-between gap-3 mb-5">
                  <h2 className="text-lg font-display font-semibold text-white tracking-tight">
                    Share Profile
                  </h2>
                  <button
                    type="button"
                    onClick={() => setIsShareOpen(false)}
                    aria-label="Close share modal"
                    className="p-1.5 rounded-full text-white/45 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                {/* Public Sharing Toggle Row */}
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <span
                      id={privacySwitchLabelId}
                      className="block text-sm font-medium text-white"
                    >
                      Public Watchlist &amp; Profile
                    </span>
                    <p className="text-xs text-white/50 leading-relaxed">
                      Anyone with this link can view your Watchlist, Loved titles, and Watched history.
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={isPublic}
                    aria-labelledby={privacySwitchLabelId}
                    disabled={!hasUsername || isTogglingPrivacy}
                    onClick={handleTogglePrivacy}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                      !hasUsername || isTogglingPrivacy
                        ? "opacity-40 cursor-not-allowed bg-white/10 border-white/10"
                        : isPublic
                        ? "bg-white border-white cursor-pointer"
                        : "bg-white/15 border-white/15 hover:bg-white/20 cursor-pointer"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block h-4 w-4 rounded-full transition-transform duration-200 ${
                        isPublic
                          ? "translate-x-5.5 bg-[#0c0b0b]"
                          : "translate-x-1 bg-white"
                      }`}
                    />
                  </button>
                </div>

                {privacyError && (
                  <p role="alert" className="text-xs text-red-400 mt-3">
                    {privacyError}
                  </p>
                )}

                {/* Username Guard or Share Link Box */}
                <div className="border-t border-white/[0.08] pt-4 mt-4">
                  {!hasUsername ? (
                    <div className="rounded-[12px] bg-white/[0.04] border border-white/10 p-4 space-y-3">
                      <p className="text-xs text-white/65 leading-relaxed">
                        Set a username in <span className="text-white font-medium">Edit Profile</span> first to unlock your public WatchIt link.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setIsShareOpen(false);
                          handleStartEdit();
                        }}
                        className="rounded-[10px] bg-white text-black font-semibold text-xs px-4 py-2 hover:bg-white/90 transition-colors cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                      >
                        Set Username
                      </button>
                    </div>
                  ) : isPublic ? (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 min-w-0 bg-black/40 border border-white/10 rounded-[10px] px-3 py-2 flex items-center justify-between gap-2">
                          <input
                            type="text"
                            readOnly
                            value={shareUrl}
                            aria-label="Public profile link"
                            onFocus={(e) => e.currentTarget.select()}
                            className="w-full min-w-0 bg-transparent text-xs text-white/80 font-mono focus:outline-none truncate"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyShareLink(shareUrl)}
                          className="inline-flex items-center gap-1.5 rounded-[10px] bg-white text-black font-semibold text-xs px-4 py-2 hover:bg-white/90 transition-colors shrink-0 cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                        >
                          {copiedLink ? (
                            <>
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Copy Link</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <a
                          href={sharePath}
                          onClick={(e) => {
                            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                              e.preventDefault();
                              setIsShareOpen(false);
                              window.history.pushState({}, "", sharePath);
                              window.dispatchEvent(new PopStateEvent("popstate"));
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-[10px] py-1 text-xs font-medium text-white/55 hover:text-white transition-colors no-underline focus-visible:outline-2 focus-visible:outline-white/70"
                        >
                          <span>Open Preview</span>
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>

                        {canNativeShare && (
                          <button
                            type="button"
                            onClick={() => {
                              navigator
                                .share({
                                  title: `${profile.name || cleanHandle} | WatchIt`,
                                  text: `Check out ${profile.name || cleanHandle}'s watchlist on WatchIt`,
                                  url: shareUrl,
                                })
                                .catch(() => {});
                            }}
                            className="inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 bg-white/[0.06] hover:bg-white/12 border border-white/10 text-xs font-medium text-white/80 hover:text-white transition-colors cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70"
                          >
                            <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Share</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-white/40">
                      Your profile is currently private. Turn on public sharing above to activate your link.
                    </p>
                  )}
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
