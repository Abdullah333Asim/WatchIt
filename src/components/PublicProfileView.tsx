import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Star,
  Play,
  X,
  ExternalLink,
  Film,
  Loader2,
  Heart,
  Bookmark,
  Plus,
  Check,
  Lock,
  ArrowLeft,
} from "lucide-react";
import {
  fetchOptionalAuth,
  fetchWithUser,
  enqueueSwipeMutation,
  setLastSwipeOutcome,
} from "../lib/api";
import { isTvMedia, getMediaType, getTmdbWebUrl, type MediaFilter, type MediaType } from "../lib/media";
import { usePageMeta, usePageMetaOverride } from "../hooks/usePageMeta";
import WatchProviders from "./WatchProviders";
import UserReviews from "./UserReviews";
import type { MovieSentiment } from "./SentimentPicker";

type PublicListTab = "watchlist" | "loved" | "watched";
type ViewerAction = "Watched" | "Watchlist" | "Pass" | null;

export interface PublicProfileItem {
  id: string;
  title: string;
  year: number;
  poster: string | null;
  poster_url: string | null;
  rating: number;
  overview: string;
  synopsis: string;
  genres: string[];
  genre: string;
  duration: string;
  imdb_id: string | null;
  trailer_key: string | null;
  media_type: MediaType;
  action: "Watchlist" | "Watched";
  sentiment: MovieSentiment | null;
  viewerAction: ViewerAction;
  viewerSentiment: MovieSentiment | null;
}

interface PublicProfilePayload {
  profile: {
    displayName: string;
    username: string;
    avatar: string | null;
    bio: string | null;
  };
  isOwner: boolean;
  counts: {
    watchlist: number;
    watched: number;
    loved: number;
  };
  items: PublicProfileItem[];
}

interface PublicProfileViewProps {
  username: string;
  isAuthenticated: boolean;
  isAuthLoading: boolean;
  onNavigateHome: () => void;
  onOpenSignIn?: () => void;
}

function getInitial(name: string): string {
  const trimmed = (name || "").trim();
  if (!trimmed) return "?";
  const match = trimmed.match(/[A-Za-z0-9]/);
  return (match ? match[0] : trimmed[0]).toUpperCase();
}

export default function PublicProfileView({
  username,
  isAuthenticated,
  isAuthLoading,
  onNavigateHome,
  onOpenSignIn,
}: PublicProfileViewProps) {
  const [data, setData] = useState<PublicProfilePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState(false);

  const [activeTab, setActiveTab] = useState<PublicListTab>("watchlist");
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>("all");
  const hasInitializedTabRef = useRef(false);

  // Movie Details modal & Trailer modal state
  const [selectedMovie, setSelectedMovie] = useState<PublicProfileItem | null>(null);
  const [currentTrailerKey, setCurrentTrailerKey] = useState<string | null>(null);
  const [isTrailerLoading, setIsTrailerLoading] = useState(false);
  const [activeTrailerKey, setActiveTrailerKey] = useState<string | null>(null);
  const [castMembers, setCastMembers] = useState<string[]>([]);
  const [isCastLoading, setIsCastLoading] = useState(false);
  const [movieExtra, setMovieExtra] = useState<{
    duration?: string;
    synopsis?: string;
    imdb_id?: string | null;
  }>({});
  const [savingWatchlistId, setSavingWatchlistId] = useState<string | null>(null);

  // Page title & SEO meta (never use em-dash in browser titles)
  const pageTitle = data?.profile?.displayName
    ? `${data.profile.displayName} | WatchIt`
    : notFound
    ? "Profile Unavailable | WatchIt"
    : "WatchIt";
  const pageDescription = data?.profile?.displayName
    ? `Browse ${data.profile.displayName}'s Watchlist, Loved titles, and Watched history on WatchIt.`
    : "Discover curated movie and TV watchlists on WatchIt.";

  usePageMeta(pageTitle, pageDescription);
  usePageMetaOverride(
    selectedMovie?.title ? `${selectedMovie.title} | WatchIt` : null,
    selectedMovie?.title
      ? ((selectedMovie.overview && selectedMovie.overview !== "No synopsis available."
          ? selectedMovie.overview
          : movieExtra.synopsis) ||
          `Explore details, rating, cast, and trailer for ${selectedMovie.title} on WatchIt.`)
      : null
  );

  // Fetch public profile data (re-runs when auth finishes resolving so viewerAction hydrates)
  useEffect(() => {
    if (isAuthLoading) return;
    const controller = new AbortController();
    const isFreshUser = !data || data.profile.username.toLowerCase() !== username.toLowerCase();
    if (isFreshUser) {
      setLoading(true);
      setNotFound(false);
      setErrorMessage(null);
      setAvatarError(false);
      setSelectedMovie(null);
      hasInitializedTabRef.current = false;
    }

    fetchOptionalAuth(`/api/public/profile/${encodeURIComponent(username)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (controller.signal.aborted) return;
        if (res.status === 404) {
          setData(null);
          setNotFound(true);
          setErrorMessage(null);
          setLoading(false);
          return;
        }
        if (!res.ok) {
          throw new Error(`Failed to load profile (${res.status})`);
        }
        const payload = (await res.json()) as PublicProfilePayload;
        if (controller.signal.aborted) return;
        setData(payload);
        setNotFound(false);
        setErrorMessage(null);

        if (!hasInitializedTabRef.current) {
          hasInitializedTabRef.current = true;
          if (payload.counts.watchlist > 0) setActiveTab("watchlist");
          else if (payload.counts.loved > 0) setActiveTab("loved");
          else if (payload.counts.watched > 0) setActiveTab("watched");
          else setActiveTab("watchlist");
        }
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === "AbortError") return;
        console.error("Failed to fetch public profile:", err);
        setErrorMessage("Could not load this profile right now. Please try again.");
        setLoading(false);
      });

    return () => controller.abort();
  }, [username, isAuthenticated, isAuthLoading]);

  // Escape key closes trailer modal first, then movie details modal
  useEffect(() => {
    if (!selectedMovie && !activeTrailerKey) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (activeTrailerKey) {
          setActiveTrailerKey(null);
        } else if (selectedMovie) {
          setSelectedMovie(null);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedMovie, activeTrailerKey]);

  // Fetch trailer, credits, and fallback movie details when inspecting a title
  useEffect(() => {
    if (!selectedMovie?.id) {
      setCurrentTrailerKey(null);
      setActiveTrailerKey(null);
      setIsTrailerLoading(false);
      setCastMembers([]);
      setIsCastLoading(false);
      setMovieExtra({});
      return;
    }

    const controller = new AbortController();
    const movieId = selectedMovie.id;

    if (selectedMovie.trailer_key) {
      setCurrentTrailerKey(selectedMovie.trailer_key);
      setIsTrailerLoading(false);
    } else {
      setCurrentTrailerKey(null);
      setIsTrailerLoading(true);
      fetch(`/api/movies/${encodeURIComponent(movieId)}/trailer`, {
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : { trailer_key: null }))
        .then((payload) => {
          if (!controller.signal.aborted) {
            setCurrentTrailerKey(payload?.trailer_key || null);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setCurrentTrailerKey(null);
        })
        .finally(() => {
          if (!controller.signal.aborted) setIsTrailerLoading(false);
        });
    }

    setCastMembers([]);
    setMovieExtra({});
    setIsCastLoading(true);

    fetch(`/api/movies/${encodeURIComponent(movieId)}/credits`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (controller.signal.aborted || !payload) return;
        if (Array.isArray(payload.cast)) {
          setCastMembers(payload.cast);
        }
        setMovieExtra((prev) => ({
          ...prev,
          duration: payload.duration || prev.duration,
          synopsis:
            payload.synopsis && payload.synopsis !== "No synopsis available."
              ? payload.synopsis
              : prev.synopsis,
          imdb_id: payload.imdb_id || prev.imdb_id,
        }));
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setIsCastLoading(false);
      });

    if (!selectedMovie.overview || selectedMovie.overview === "No synopsis available.") {
      fetch(`/api/movies/${encodeURIComponent(movieId)}`, {
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((dbMovie) => {
          if (controller.signal.aborted || !dbMovie) return;
          setMovieExtra((prev) => ({
            ...prev,
            synopsis:
              dbMovie.synopsis && dbMovie.synopsis !== "No synopsis available."
                ? dbMovie.synopsis
                : prev.synopsis,
            duration: dbMovie.duration || prev.duration,
            imdb_id: dbMovie.imdb_id || prev.imdb_id,
          }));
        })
        .catch(() => {});
    }

    return () => controller.abort();
  }, [selectedMovie?.id]);

  const handleToggleVisitorWatchlist = useCallback(
    async (item: PublicProfileItem) => {
      if (!isAuthenticated || data?.isOwner || savingWatchlistId === item.id) return;

      const prevAction = item.viewerAction;
      const prevSentiment = item.viewerSentiment;
      const isRemoving = prevAction === "Watchlist";
      const nextAction: ViewerAction = isRemoving ? null : "Watchlist";

      setSavingWatchlistId(item.id);

      const applyAction = (targetAction: ViewerAction, restoreSentiment?: MovieSentiment | null) => {
        setData((prev) =>
          prev
            ? {
                ...prev,
                items: prev.items.map((it) =>
                  it.id === item.id
                    ? {
                        ...it,
                        viewerAction: targetAction,
                        viewerSentiment:
                          targetAction === "Watched"
                            ? restoreSentiment !== undefined
                              ? restoreSentiment
                              : it.viewerSentiment
                            : null,
                      }
                    : it
                ),
              }
            : prev
        );
        setSelectedMovie((prev) =>
          prev && prev.id === item.id
            ? {
                ...prev,
                viewerAction: targetAction,
                viewerSentiment:
                  targetAction === "Watched"
                    ? restoreSentiment !== undefined
                      ? restoreSentiment
                      : prev.viewerSentiment
                    : null,
              }
            : prev
        );
      };

      applyAction(nextAction);

      try {
        await enqueueSwipeMutation(item.id, async () => {
          try {
            let res: Response;
            if (isRemoving) {
              res = await fetchWithUser(`/api/swipe/${encodeURIComponent(item.id)}`, {
                method: "DELETE",
              });
            } else {
              const resolvedSynopsis =
                movieExtra.synopsis ||
                (item.overview && item.overview !== "No synopsis available." ? item.overview : "");
              res = await fetchWithUser("/api/swipe", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  movieId: item.id,
                  action: "Watchlist",
                  movie: {
                    id: item.id,
                    title: item.title,
                    year: item.year,
                    genre: item.genre,
                    genres: item.genres,
                    duration: movieExtra.duration || item.duration || "",
                    synopsis: resolvedSynopsis,
                    overview: resolvedSynopsis,
                    poster_url: item.poster_url ?? item.poster,
                    rating: item.rating,
                    imdb_id: movieExtra.imdb_id ?? item.imdb_id ?? null,
                    trailer_key: currentTrailerKey ?? item.trailer_key ?? null,
                    media_type: getMediaType(item),
                  },
                }),
              });
            }

            setLastSwipeOutcome(item.id, { action: nextAction, ok: res.ok });
            if (!res.ok) {
              throw new Error(`Watchlist update failed (${res.status})`);
            }
          } catch (err) {
            setLastSwipeOutcome(item.id, { action: nextAction, ok: false });
            throw err;
          }
        });

        window.dispatchEvent(new Event("watchit:swipes-updated"));
        window.dispatchEvent(
          new CustomEvent("watchit:swipe-saved", {
            detail: { movieId: item.id, action: nextAction ?? "Undo" },
          })
        );
      } catch (err) {
        console.error("Failed to toggle visitor watchlist item:", err);
        applyAction(prevAction, prevSentiment);
      } finally {
        setSavingWatchlistId(null);
      }
    },
    [isAuthenticated, data?.isOwner, savingWatchlistId, movieExtra, currentTrailerKey]
  );

  // Minimal Shared Header
  const headerBar = (
    <header className="sticky top-0 z-30 w-full bg-[#0c0b0b]/90 border-b border-white/[0.06] pt-[env(safe-area-inset-top)]">
      <div className="max-w-5xl mx-auto px-5 sm:px-6 h-16 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onNavigateHome}
          aria-label="Go to WatchIt home"
          className="font-display font-bold text-[22px] tracking-tighter text-white hover:text-white/85 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 rounded"
        >
          WatchIt
        </button>

        {!isAuthLoading &&
          (isAuthenticated ? (
            <button
              type="button"
              onClick={onNavigateHome}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-white/[0.06] hover:bg-white/12 border border-white/10 text-white/85 hover:text-white transition-colors cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to App</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenSignIn || onNavigateHome}
              className="px-4 py-1.5 rounded-full text-xs font-semibold bg-white hover:bg-white/90 text-black transition-colors cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
            >
              Sign In
            </button>
          ))}
      </div>
    </header>
  );

  // Loading Skeleton State (never a blank black screen)
  if (loading || isAuthLoading) {
    return (
      <div className="min-h-[100dvh] bg-[#0c0b0b] text-[#e5e2e1] font-sans relative overflow-x-hidden">
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none z-0"
          style={{
            background: "radial-gradient(ellipse at 50% 0%, rgba(255,255,255,0.035), transparent 60%)",
          }}
        />
        {headerBar}
        <main
          className="relative z-10 max-w-5xl mx-auto px-5 sm:px-6 pt-8 pb-20"
          role="status"
          aria-label="Loading public profile"
        >
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6 mb-7 animate-pulse">
            <div className="flex flex-col sm:flex-row items-center gap-5">
              <div className="w-20 h-20 md:w-24 md:h-24 rounded-full bg-white/[0.06] ring-1 ring-white/10 shrink-0" />
              <div className="space-y-2.5 flex flex-col items-center sm:items-start">
                <div className="h-6 w-44 rounded-md bg-white/[0.08]" />
                <div className="h-3.5 w-28 rounded-md bg-white/[0.05]" />
              </div>
            </div>
            <div className="flex items-center justify-center md:justify-end gap-7">
              {[0, 1, 2].map((i) => (
                <div key={i} className="space-y-2 flex flex-col items-center md:items-end">
                  <div className="h-6 w-10 rounded bg-white/[0.07]" />
                  <div className="h-2.5 w-14 rounded bg-white/[0.04]" />
                </div>
              ))}
            </div>
          </div>

          <div className="border-b border-white/[0.07] pb-4 mb-6 flex flex-wrap items-center justify-between gap-3">
            <div className="h-9 w-64 rounded-full bg-white/[0.05] animate-pulse" />
            <div className="flex items-center gap-2 text-xs text-white/40">
              <div className="w-3.5 h-3.5 rounded-full border-2 border-white/15 border-t-white/70 animate-spin" aria-hidden="true" />
              <span>Loading profile...</span>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-x-3.5 gap-y-5 sm:gap-x-4 animate-pulse">
            {Array.from({ length: 12 }).map((_, idx) => (
              <div key={idx} className="space-y-1.5">
                <div className="aspect-[2/3] w-full rounded-[10px] bg-white/[0.05] ring-1 ring-white/[0.06]" />
                <div className="h-3 w-3/4 rounded bg-white/[0.06] mt-2" />
                <div className="h-2.5 w-1/2 rounded bg-white/[0.04]" />
              </div>
            ))}
          </div>
        </main>
      </div>
    );
  }

  // Private / Not Found / Error State
  if (notFound || errorMessage || !data) {
    return (
      <div className="min-h-[100dvh] bg-[#0c0b0b] text-[#e5e2e1] font-sans flex flex-col relative overflow-x-hidden">
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none z-0"
          style={{
            background: "radial-gradient(ellipse at 50% 0%, rgba(255,255,255,0.035), transparent 60%)",
          }}
        />
        {headerBar}
        <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 py-16 text-center">
          <div className="w-14 h-14 rounded-full bg-[#141313] border border-white/10 flex items-center justify-center mb-5 shadow-lg">
            <Lock className="w-5 h-5 text-white/55" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-display font-semibold text-white tracking-tight mb-2">
            Profile unavailable
          </h1>
          <p className="text-sm text-white/55 max-w-sm leading-relaxed mb-7">
            {errorMessage || "This profile is private or does not exist."}
          </p>
          <button
            type="button"
            onClick={onNavigateHome}
            className="px-5 py-2.5 rounded-full bg-white hover:bg-white/90 text-black text-sm font-semibold transition-colors cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
          >
            Go to WatchIt
          </button>
        </main>
      </div>
    );
  }

  const { profile, counts, items } = data;

  // Ambient hero backdrop: most recent Loved or Watchlist poster (desktop-only)
  const recentLovedPoster = items.find(
    (it) => it.action === "Watched" && it.sentiment === "loved" && (it.poster_url || it.poster)
  );
  const recentWatchlistPoster = items.find(
    (it) => it.action === "Watchlist" && (it.poster_url || it.poster)
  );
  const recentWatchedPoster = items.find(
    (it) => it.action === "Watched" && (it.poster_url || it.poster)
  );
  const heroBackdropPoster =
    recentLovedPoster?.poster_url ||
    recentLovedPoster?.poster ||
    recentWatchlistPoster?.poster_url ||
    recentWatchlistPoster?.poster ||
    recentWatchedPoster?.poster_url ||
    recentWatchedPoster?.poster ||
    null;

  const mediaFilteredItems = items.filter(
    (it) => mediaFilter === "all" || getMediaType(it) === mediaFilter
  );

  const watchlistItems = mediaFilteredItems.filter((it) => it.action === "Watchlist");
  const lovedItems = mediaFilteredItems.filter(
    (it) => it.action === "Watched" && it.sentiment === "loved"
  );
  const watchedItems = mediaFilteredItems.filter((it) => it.action === "Watched");

  const visibleItems =
    activeTab === "watchlist"
      ? watchlistItems
      : activeTab === "loved"
      ? lovedItems
      : watchedItems;

  const displayStats = {
    watchlist: mediaFilter === "all" ? counts.watchlist : watchlistItems.length,
    loved: mediaFilter === "all" ? counts.loved : lovedItems.length,
    watched: mediaFilter === "all" ? counts.watched : watchedItems.length,
  };

  const tabOptions: { key: PublicListTab; label: string; count: number }[] = [
    { key: "watchlist", label: "Watchlist", count: displayStats.watchlist },
    { key: "loved", label: "Loved", count: displayStats.loved },
    { key: "watched", label: "Watched", count: displayStats.watched },
  ];

  const mediaLabel =
    mediaFilter === "tv" ? "TV shows" : mediaFilter === "movie" ? "movies" : "titles";

  return (
    <div className="min-h-[100dvh] bg-[#0c0b0b] text-[#e5e2e1] font-sans selection:bg-white/10 relative overflow-x-hidden">
      {/* Subtle top radial light */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-0"
        style={{
          background: "radial-gradient(ellipse at 50% 0%, rgba(255,255,255,0.035), transparent 60%)",
        }}
      />

      {headerBar}

      <main className="relative z-10 max-w-5xl mx-auto px-5 sm:px-6 pt-8 pb-24">
        {/* Desktop-only Faint Blurred Ambient Hero Backdrop */}
        {heroBackdropPoster && (
          <div
            aria-hidden="true"
            className="hidden md:block pointer-events-none select-none absolute -top-20 left-1/2 -translate-x-1/2 w-screen h-[360px] overflow-hidden -z-10"
          >
            <img
              src={heroBackdropPoster}
              alt=""
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-20 blur-2xl scale-110 transform-gpu"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#0c0b0b]/45 via-[#0c0b0b]/75 to-[#0c0b0b]" />
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_18%,transparent_20%,#0c0b0b_82%)]" />
          </div>
        )}

        {/* Hero Block */}
        <section className="flex flex-col md:flex-row md:items-center md:justify-between gap-6 mb-7">
          <div className="flex flex-col sm:flex-row items-center sm:items-start md:items-center gap-5 min-w-0 flex-1">
            <div className="w-20 h-20 md:w-24 md:h-24 rounded-full overflow-hidden ring-1 ring-white/15 shrink-0 bg-[#141313] shadow-xl flex items-center justify-center">
              {profile.avatar && !avatarError ? (
                <img
                  src={profile.avatar}
                  alt={`${profile.displayName}'s avatar`}
                  loading="eager"
                  decoding="async"
                  onError={() => setAvatarError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-2xl font-display font-semibold text-white/75 select-none">
                  {getInitial(profile.displayName)}
                </span>
              )}
            </div>

            <div className="text-center sm:text-left min-w-0 flex-1">
              <h1 className="text-2xl md:text-[28px] font-display font-semibold tracking-tight text-white truncate">
                {profile.displayName}
              </h1>
              <p className="text-sm font-medium text-white/65 mt-0.5 truncate">
                @{profile.username}
              </p>
              {profile.bio && (
                <p className="text-xs text-white/40 mt-0.5 line-clamp-2 max-w-md mx-auto sm:mx-0">
                  {profile.bio}
                </p>
              )}
            </div>
          </div>

          {/* Right-Aligned Monochrome Stats Strip */}
          <div
            aria-label="Profile statistics"
            className="flex items-center justify-center md:justify-end divide-x divide-white/10 shrink-0 pt-1 md:pt-0"
          >
            <div className="text-center md:text-right pr-5 sm:pr-6">
              <div className="text-2xl font-display font-semibold text-white tabular-nums leading-none">
                {displayStats.watchlist}
              </div>
              <div className="text-[10px] font-medium uppercase tracking-widest text-white/40 mt-1.5">
                Watchlist
              </div>
            </div>
            <div className="text-center md:text-right px-5 sm:px-6">
              <div className="text-2xl font-display font-semibold text-white tabular-nums leading-none">
                {displayStats.loved}
              </div>
              <div className="text-[10px] font-medium uppercase tracking-widest text-white/40 mt-1.5">
                Loved
              </div>
            </div>
            <div className="text-center md:text-right pl-5 sm:pl-6">
              <div className="text-2xl font-display font-semibold text-white tabular-nums leading-none">
                {displayStats.watched}
              </div>
              <div className="text-[10px] font-medium uppercase tracking-widest text-white/40 mt-1.5">
                Watched
              </div>
            </div>
          </div>
        </section>

        {/* Controls Bar: List Tab Switcher + Media Filter Pill */}
        <div className="border-b border-white/[0.07] pb-4 mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div
            role="tablist"
            aria-label="Public lists"
            className="inline-flex items-center self-center sm:self-auto bg-white/[0.05] p-1 rounded-full border border-white/10"
          >
            {tabOptions.map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-1.5 rounded-full text-xs transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                    active
                      ? "bg-white text-black font-semibold shadow-sm"
                      : "text-white/55 hover:text-white font-medium"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-[11px] tabular-nums ${
                      active ? "text-black/60" : "text-white/35"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="Filter by media type"
            className="inline-flex items-center self-center sm:self-auto bg-white/[0.05] p-1 rounded-full border border-white/10"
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
                  className={`px-3.5 sm:px-4 py-1.5 rounded-full text-xs transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                    active
                      ? "bg-white text-black font-semibold shadow-sm"
                      : "text-white/55 hover:text-white font-medium"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Borderless Poster Grid */}
        {visibleItems.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-sm text-white/45">
              No {mediaLabel} in{" "}
              {activeTab === "watchlist"
                ? "Watchlist"
                : activeTab === "loved"
                ? "Loved"
                : "Watched"}{" "}
              yet.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-x-3.5 gap-y-5 sm:gap-x-4">
            {visibleItems.map((item) => {
              const posterSrc = item.poster_url || item.poster;
              const isLoved = item.action === "Watched" && item.sentiment === "loved";
              const itemRating = Number(item.rating) || 0;
              const hasYear = item.year > 0;
              const hasRating = itemRating > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedMovie(item)}
                  className="group flex flex-col text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 rounded-[10px]"
                >
                  <div className="relative aspect-[2/3] w-full rounded-[10px] overflow-hidden bg-[#141313] ring-1 ring-white/10 group-hover:ring-white/25 group-hover:-translate-y-0.5 transition-all duration-200 shadow-lg flex items-center justify-center">
                    {posterSrc ? (
                      <img
                        src={posterSrc}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:brightness-110 transition-[filter] duration-200"
                        alt={item.title ? `Poster for ${item.title}` : "Poster"}
                      />
                    ) : (
                      <Film className="w-6 h-6 text-white/25" aria-hidden="true" />
                    )}

                    {isTvMedia(item) && (
                      <span className="absolute top-2 left-2 z-10 pointer-events-none px-1.5 py-0.5 rounded-[6px] bg-black/80 md:bg-black/75 md:backdrop-blur-sm border border-white/10 text-[9px] font-semibold uppercase tracking-wider text-white/85 leading-none shadow-md">
                        TV
                      </span>
                    )}

                    {isLoved && (
                      <div
                        className="absolute top-2 right-2 z-10 pointer-events-none w-6 h-6 rounded-full bg-black/80 border border-white/10 flex items-center justify-center shadow-md"
                        role="img"
                        aria-label="Loved"
                        title="Loved"
                      >
                        <Heart className="w-3 h-3 text-red-500 fill-red-500" aria-hidden="true" />
                      </div>
                    )}
                  </div>

                  <h2 className="mt-2 text-[13px] font-medium text-white/90 group-hover:text-white truncate transition-colors w-full">
                    {item.title}
                  </h2>

                  {(hasYear || hasRating) && (
                    <div className="mt-0.5 flex items-center gap-1 text-[11px] text-white/40 tabular-nums truncate w-full">
                      {hasYear && <span>{item.year}</span>}
                      {hasYear && hasRating && <span aria-hidden="true">·</span>}
                      {hasRating && (
                        <span className="inline-flex items-center gap-0.5">
                          <Star
                            className="w-2.5 h-2.5 text-[#F5C518] fill-[#F5C518] shrink-0"
                            aria-hidden="true"
                          />
                          <span>{itemRating.toFixed(1)}</span>
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </main>

      {/* Unified Movie Details Modal (no backdrop-blur on modal overlay) */}
      <AnimatePresence>
        {selectedMovie && (() => {
          const isTv = isTvMedia(selectedMovie);
          const imdbId = movieExtra.imdb_id || selectedMovie.imdb_id || null;
          const imdbUrl = imdbId ? `https://www.imdb.com/title/${imdbId}/` : null;
          const duration = movieExtra.duration || selectedMovie.duration || "";
          const rawSynopsis =
            selectedMovie.overview && selectedMovie.overview !== "No synopsis available."
              ? selectedMovie.overview
              : movieExtra.synopsis;
          const synopsis = rawSynopsis || (isCastLoading ? "" : "No synopsis available.");
          const genresList =
            selectedMovie.genres && selectedMovie.genres.length > 0
              ? selectedMovie.genres
              : selectedMovie.genre && selectedMovie.genre !== "Unknown"
              ? selectedMovie.genre
                  .split(",")
                  .map((g) => g.trim())
                  .filter(Boolean)
              : [];
          const rating = Number(selectedMovie.rating) || 0;
          const posterSrc = selectedMovie.poster_url || selectedMovie.poster;
          const isSavedToViewerWatchlist = selectedMovie.viewerAction === "Watchlist";
          const isViewerWatched = selectedMovie.viewerAction === "Watched";
          const isSavingThis = savingWatchlistId === selectedMovie.id;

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
                className="absolute inset-0 bg-black/75"
                onClick={() => setSelectedMovie(null)}
              />
              <motion.div
                initial={{ scale: 0.96, opacity: 0, y: 12 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.96, opacity: 0, y: 12 }}
                transition={{ type: "tween", duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="relative z-10 max-w-xl w-full bg-[#141313] border border-white/10 rounded-[16px] shadow-2xl overflow-hidden flex flex-col max-h-[85dvh] overscroll-contain"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setSelectedMovie(null)}
                  className="absolute top-3.5 right-3.5 z-20 p-1.5 rounded-full text-white/45 hover:text-white hover:bg-white/[0.08] focus-visible:outline-2 focus-visible:outline-white/70 transition-colors cursor-pointer"
                  aria-label="Close modal"
                  title="Close"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>

                <div className="p-5 sm:p-6 pb-8 overflow-y-auto flex-1 custom-scrollbar space-y-5">
                  {/* 1. Header: Poster, Title, Metadata, /10 Rating, Left-Aligned CTAs */}
                  <div className="flex flex-col sm:flex-row gap-4 sm:gap-5 pr-6">
                    <div className="w-24 sm:w-28 aspect-[2/3] rounded-[10px] overflow-hidden bg-white/[0.04] ring-1 ring-white/10 shrink-0 flex items-center justify-center shadow-lg">
                      {posterSrc ? (
                        <img
                          src={posterSrc}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                          alt={`Poster for ${selectedMovie.title}`}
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
                            {selectedMovie.year > 0 && (
                              <span className="text-white/25" aria-hidden="true">·</span>
                            )}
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

                      {/* Left-Aligned Watch Trailer + Open in IMDb CTAs */}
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
                            Open in IMDb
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

                  {/* 2. Visitor Watchlist Save Bar */}
                  {!data.isOwner && (
                    <div className="pt-4 border-t border-white/10 flex flex-wrap items-center gap-2.5">
                      {isAuthenticated ? (
                        <>
                          <button
                            type="button"
                            disabled={isSavingThis}
                            onClick={() => handleToggleVisitorWatchlist(selectedMovie)}
                            aria-pressed={isSavedToViewerWatchlist}
                            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 disabled:opacity-60 ${
                              isSavedToViewerWatchlist
                                ? "bg-white text-black font-semibold"
                                : "bg-white/[0.06] hover:bg-white/12 border border-white/10 text-white font-medium"
                            }`}
                          >
                            {isSavedToViewerWatchlist ? (
                              <>
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Saved</span>
                              </>
                            ) : (
                              <>
                                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Watchlist</span>
                              </>
                            )}
                          </button>
                          {isViewerWatched && (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/10 text-[11px] font-medium text-white/60">
                              <Check className="w-3 h-3 text-white/70" aria-hidden="true" />
                              In your Watched
                            </span>
                          )}
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={onNavigateHome}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/12 border border-white/10 text-xs font-medium text-white/80 hover:text-white transition-colors cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                        >
                          <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Sign in to save to your Watchlist</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* 3. Synopsis */}
                  <div className="pt-4 border-t border-white/10 space-y-2">
                    <h4 className="text-[11px] font-medium uppercase tracking-widest text-white/40">
                      Synopsis
                    </h4>
                    {isCastLoading && !rawSynopsis ? (
                      <div className="text-xs text-white/30 animate-pulse">Loading synopsis...</div>
                    ) : (
                      <p className="text-sm text-white/75 leading-relaxed">{synopsis}</p>
                    )}
                  </div>

                  {/* 4. Main Cast */}
                  <div className="pt-4 border-t border-white/10 space-y-2.5">
                    <h4 className="text-[11px] font-medium uppercase tracking-widest text-white/40">
                      Main Cast
                    </h4>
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

                  {/* 5. Editorial User Reviews */}
                  <UserReviews movieId={selectedMovie.id} />

                  {/* 6. Where to Watch */}
                  <WatchProviders movieId={selectedMovie.id} compact monochrome />
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* In-App Trailer Video Modal (no backdrop-blur) */}
      <AnimatePresence>
        {activeTrailerKey && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 sm:p-6 bg-black/90"
            onClick={() => setActiveTrailerKey(null)}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.94, opacity: 0, y: 12 }}
              transition={{ duration: 0.18 }}
              className="relative w-full max-w-3xl bg-[#141414] border border-white/10 rounded-[16px] overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#181818]">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-2.5 h-2.5 rounded-full bg-red-600 shrink-0" />
                  <span className="text-xs sm:text-sm font-semibold text-white truncate">
                    {selectedMovie?.title ? `${selectedMovie.title} | Official Trailer` : "Official Trailer"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTrailerKey(null)}
                  className="p-1 rounded-md text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  aria-label="Close trailer"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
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
  );
}
