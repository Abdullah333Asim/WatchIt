import { motion, AnimatePresence, LayoutGroup, useReducedMotion } from "motion/react";
import { MessageSquare, User, Search, Menu, Plus, Check } from "lucide-react";
import { useState, useEffect, useCallback, useRef, lazy, Suspense, ReactNode } from "react";
import { auth } from "./lib/firebase.ts";
import { onAuthStateChanged } from "firebase/auth";
import SwipeView from "./components/SwipeView";
import MovieNightIcon from "./components/MovieNightIcon";
import LoginView from "./components/LoginView";
import ChatGateView from "./components/ChatGateView";
import SignInModal, { type SignInReason } from "./components/SignInModal";
import SplashAnimation from "./components/SplashAnimation";
import LogoAnimation from "./components/LogoAnimation";
import { usePageMeta, DEFAULT_TITLE, DEFAULT_DESCRIPTION } from "./hooks/usePageMeta";
import { hasGuestSwipes, syncGuestSwipesToAccount } from "./lib/guestStore";
import {
  PENDING_ROOM_STORAGE_KEY,
  parseRoomCodeFromPath,
  sanitizeRoomCode,
  type RoomStatePayload,
} from "./lib/movieNight";

const ChatView = lazy(() => import("./components/ChatView"));
const ProfileView = lazy(() => import("./components/ProfileView"));
const MovieListView = lazy(() => import("./components/MovieListView"));
const QuickSearchModal = lazy(() => import("./components/QuickSearchModal"));
const MovieNightModal = lazy(() => import("./components/MovieNightModal"));
const MovieNightView = lazy(() => import("./components/MovieNightView"));
const PublicProfileView = lazy(() => import("./components/PublicProfileView"));

function ViewFallback({ fullScreen = false }: { fullScreen?: boolean }) {
  return (
    <div
      role="status"
      aria-label="Loading view"
      className={`${
        fullScreen ? "min-h-screen" : "min-h-[60vh]"
      } w-full bg-[#0c0b0b] flex items-center justify-center`}
    >
      <div className="w-6 h-6 rounded-full border-2 border-white/15 border-t-white/75 animate-spin" />
    </div>
  );
}

function ModalFallback() {
  return (
    <div
      role="status"
      aria-label="Loading dialog"
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center"
    >
      <div className="w-6 h-6 rounded-full border-2 border-white/15 border-t-white/75 animate-spin" />
    </div>
  );
}

type Tab = "chat" | "swipe" | "profile" | "movies";

function parsePublicProfileUsername(pathname: string): string | null {
  const match = pathname.match(/^\/u\/([^/?#]+)\/?$/i);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]).trim() || null;
  } catch {
    return match[1].trim() || null;
  }
}

interface HistoryState {
  tab: Tab;
  movieListType?: 'Watched' | 'Watchlist' | 'Pass';
  chatThread?: boolean;
  conversationId?: string | null;
  chatSidebar?: boolean;
  profileEditing?: boolean;
  movieModal?: boolean;
}

export default function App() {
  const [publicUsername, setPublicUsername] = useState<string | null>(() =>
    parsePublicProfileUsername(window.location.pathname)
  );
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(() =>
    parseRoomCodeFromPath(window.location.pathname)
  );
  const [preloadedRoomState, setPreloadedRoomState] = useState<RoomStatePayload | null>(null);
  const [showSplash, setShowSplash] = useState(
    () =>
      !parsePublicProfileUsername(window.location.pathname) &&
      !parseRoomCodeFromPath(window.location.pathname)
  );
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isSyncingGuest, setIsSyncingGuest] = useState(false);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const [isSignInModalOpen, setIsSignInModalOpen] = useState(false);
  const [signInReason, setSignInReason] = useState<SignInReason>("header");
  const [postSignInAction, setPostSignInAction] = useState<"movie-night" | null>(null);
  const syncToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const openSignInModal = useCallback(
    (reason: SignInReason = "header", afterSignIn: "movie-night" | null = null) => {
      setSignInReason(reason);
      setPostSignInAction(afterSignIn);
      setIsSignInModalOpen(true);
    },
    []
  );

  const closeSignInModal = useCallback(() => {
    setIsSignInModalOpen(false);
    setPostSignInAction(null);
  }, []);

  const handleAuthSuccess = useCallback(() => {
    setIsAuthenticated(true);
    setIsAuthLoading(false);
    setIsSignInModalOpen(false);
  }, []);

  useEffect(() => {
    const guestToken = localStorage.getItem('guest_token');
    if (guestToken) {
      setIsAuthenticated(true);
      setIsAuthLoading(false);
      return;
    }

    const unsub = onAuthStateChanged(auth, (user) => {
      const hasSession = Boolean(user || localStorage.getItem('guest_token'));
      setIsAuthenticated(hasSession);
      setIsAuthLoading(false);
    });
    return unsub;
  }, []);

  // Auto-sync locally saved guest swipes/watchlist/ratings into the authenticated Neon account on sign-in
  useEffect(() => {
    if (isAuthLoading || !isAuthenticated) return;
    if (!hasGuestSwipes()) return;

    let cancelled = false;
    setIsSyncingGuest(true);

    syncGuestSwipesToAccount()
      .then(({ synced }) => {
        if (cancelled) return;
        if (synced > 0) {
          setSyncToast(`Synced ${synced} saved ${synced === 1 ? "title" : "titles"} to your account`);
          if (syncToastTimerRef.current) clearTimeout(syncToastTimerRef.current);
          syncToastTimerRef.current = setTimeout(() => {
            setSyncToast(null);
            syncToastTimerRef.current = null;
          }, 2800);
        }
      })
      .catch((err) => {
        console.error("Failed to sync guest swipes:", err);
      })
      .finally(() => {
        if (!cancelled) {
          setIsSyncingGuest(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, isAuthLoading]);

  useEffect(() => {
    return () => {
      if (syncToastTimerRef.current) clearTimeout(syncToastTimerRef.current);
    };
  }, []);

  // Persist pending room invite code for logged-out visitors and auto-redirect after sign-in
  useEffect(() => {
    if (isAuthLoading) return;

    if (!isAuthenticated) {
      if (activeRoomCode) {
        try {
          sessionStorage.setItem(PENDING_ROOM_STORAGE_KEY, activeRoomCode);
        } catch {}
      }
      return;
    }

    let pendingCode: string | null = null;
    try {
      const stored = sessionStorage.getItem(PENDING_ROOM_STORAGE_KEY);
      if (stored) {
        pendingCode = sanitizeRoomCode(stored) || null;
        sessionStorage.removeItem(PENDING_ROOM_STORAGE_KEY);
      }
    } catch {}

    const targetCode = activeRoomCode || pendingCode;
    if (targetCode) {
      setShowSplash(false);
      setPublicUsername(null);
      setActiveRoomCode(targetCode);
      const targetPath = `/room/${targetCode}`;
      if (window.location.pathname.toUpperCase() !== targetPath.toUpperCase()) {
        window.history.replaceState({ roomCode: targetCode }, "", targetPath);
      }
    }
  }, [isAuthenticated, isAuthLoading, activeRoomCode]);

  useEffect(() => {
    const syncTopLevelRoute = () => {
      const nextPublic = parsePublicProfileUsername(window.location.pathname);
      const nextRoom = parseRoomCodeFromPath(window.location.pathname);
      setPublicUsername(nextPublic);
      setActiveRoomCode(nextRoom);
      if (!nextRoom) {
        setPreloadedRoomState(null);
      }
      if (nextPublic || nextRoom) {
        setShowSplash(false);
      }
    };
    window.addEventListener("popstate", syncTopLevelRoute);
    return () => window.removeEventListener("popstate", syncTopLevelRoute);
  }, []);

  const handleNavigateHome = useCallback(() => {
    setShowSplash(false);
    setPublicUsername(null);
    setActiveRoomCode(null);
    setPreloadedRoomState(null);
    try {
      sessionStorage.removeItem(PENDING_ROOM_STORAGE_KEY);
    } catch {}
    if (window.location.pathname !== "/") {
      window.history.pushState({ tab: "swipe" }, "", "/");
    }
  }, []);

  const handleEnterRoom = useCallback((code: string, initialState: RoomStatePayload) => {
    const cleaned = sanitizeRoomCode(code);
    if (!cleaned) return;
    setShowSplash(false);
    setPublicUsername(null);
    setPreloadedRoomState(initialState);
    setActiveRoomCode(cleaned);
    const targetPath = `/room/${cleaned}`;
    if (window.location.pathname.toUpperCase() !== targetPath.toUpperCase()) {
      window.history.pushState({ roomCode: cleaned }, "", targetPath);
    }
  }, []);

  if (publicUsername) {
    return (
      <>
        <Suspense fallback={<ViewFallback fullScreen />}>
          <PublicProfileView
            username={publicUsername}
            isAuthenticated={isAuthenticated}
            isAuthLoading={isAuthLoading}
            onNavigateHome={handleNavigateHome}
            onOpenSignIn={() => openSignInModal("public-profile")}
          />
        </Suspense>
        <SignInModal
          isOpen={isSignInModalOpen}
          reason={signInReason}
          onClose={closeSignInModal}
          onAuthSuccess={handleAuthSuccess}
        />
      </>
    );
  }

  if (activeRoomCode) {
    if (isAuthLoading) {
      return <div className="min-h-screen bg-[#0c0b0b]" />;
    }
    if (!isAuthenticated) {
      return (
        <RoomLoginGate
          code={activeRoomCode}
          onAuthSuccess={handleAuthSuccess}
          onNavigateHome={handleNavigateHome}
        />
      );
    }
    return (
      <Suspense fallback={<ViewFallback fullScreen />}>
        <MovieNightView
          key={activeRoomCode}
          code={activeRoomCode}
          initialState={preloadedRoomState}
          onLeave={handleNavigateHome}
        />
      </Suspense>
    );
  }

  return (
    <>
      <MainAppShell
        isAuthenticated={isAuthenticated}
        isAuthLoading={isAuthLoading}
        isSyncingGuest={isSyncingGuest}
        isSignInModalOpen={isSignInModalOpen}
        postSignInAction={postSignInAction}
        onClearPostSignInAction={() => setPostSignInAction(null)}
        onOpenSignIn={openSignInModal}
        showSplash={showSplash}
        onSplashComplete={() => setShowSplash(false)}
        onEnterRoom={handleEnterRoom}
        syncToast={syncToast}
      />
      <SignInModal
        isOpen={isSignInModalOpen}
        reason={signInReason}
        onClose={closeSignInModal}
        onAuthSuccess={handleAuthSuccess}
      />
    </>
  );
}

function RoomLoginGate({
  code,
  onAuthSuccess,
  onNavigateHome,
}: {
  code: string;
  onAuthSuccess: () => void;
  onNavigateHome: () => void;
}) {
  usePageMeta(
    "Movie Night | WatchIt",
    "Sign in to join your WatchIt Movie Night room."
  );
  return (
    <LoginView
      pendingRoomCode={code}
      onAuthSuccess={onAuthSuccess}
      onNavigateHome={onNavigateHome}
    />
  );
}

function MainAppShell({
  isAuthenticated,
  isAuthLoading,
  isSyncingGuest,
  isSignInModalOpen,
  postSignInAction,
  onClearPostSignInAction,
  onOpenSignIn,
  showSplash,
  onSplashComplete,
  onEnterRoom,
  syncToast,
}: {
  isAuthenticated: boolean;
  isAuthLoading: boolean;
  isSyncingGuest: boolean;
  isSignInModalOpen: boolean;
  postSignInAction: "movie-night" | null;
  onClearPostSignInAction: () => void;
  onOpenSignIn: (reason?: SignInReason, afterSignIn?: "movie-night" | null) => void;
  showSplash: boolean;
  onSplashComplete: () => void;
  onEnterRoom: (code: string, initialState: RoomStatePayload) => void;
  syncToast: string | null;
}) {
  const [activeTab, setActiveTab] = useState<Tab>(() => {
    const state = window.history.state as HistoryState | null;
    return state?.tab || "swipe";
  });
  const [logoAnimTrigger, setLogoAnimTrigger] = useState(0);
  const [accentColor, setAccentColor] = useState("#c9c6c5");

  const [movieListType, setMovieListType] = useState<'Watched' | 'Watchlist' | 'Pass'>(() => {
    const state = window.history.state as HistoryState | null;
    return state?.movieListType || 'Watched';
  });
  const [isChatSidebarOpen, setIsChatSidebarOpen] = useState(false);
  const [isQuickSearchOpen, setIsQuickSearchOpen] = useState(false);
  const [hasOpenedQuickSearch, setHasOpenedQuickSearch] = useState(false);
  const [isMovieNightModalOpen, setIsMovieNightModalOpen] = useState(false);
  const [hasOpenedMovieNight, setHasOpenedMovieNight] = useState(false);

  const openQuickSearch = useCallback(() => {
    setHasOpenedQuickSearch(true);
    setIsQuickSearchOpen(true);
  }, []);

  const openMovieNightModal = useCallback(() => {
    if (!isAuthenticated) {
      onOpenSignIn("movie-night", "movie-night");
      return;
    }
    setHasOpenedMovieNight(true);
    setIsMovieNightModalOpen(true);
  }, [isAuthenticated, onOpenSignIn]);

  // If the visitor clicked Movie Night while logged out and then completed Sign In, open Movie Night cleanly after guest sync finishes
  useEffect(() => {
    if (isAuthenticated && !isAuthLoading && !isSyncingGuest && postSignInAction === "movie-night") {
      onClearPostSignInAction();
      setHasOpenedMovieNight(true);
      setIsMovieNightModalOpen(true);
    }
  }, [isAuthenticated, isAuthLoading, isSyncingGuest, postSignInAction, onClearPostSignInAction]);

  // Global Quick Search shortcut: Ctrl+K / Cmd+K (works for both logged-out and authenticated visitors)
  useEffect(() => {
    if (isSignInModalOpen) return;
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setHasOpenedQuickSearch(true);
        setIsQuickSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [isSignInModalOpen]);

  // Sync browser history state for tabs & back/forward navigation
  useEffect(() => {
    if (!window.history.state || !window.history.state.tab) {
      window.history.replaceState({ tab: activeTab, movieListType }, '');
    }

    const handlePopState = (event: PopStateEvent) => {
      const state = event.state as HistoryState | null;
      if (state && state.tab) {
        setActiveTab(state.tab);
        if (state.movieListType) {
          setMovieListType(state.movieListType);
        }
      } else {
        setActiveTab("swipe");
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateToTab = (tab: Tab, listType?: 'Watched' | 'Watchlist' | 'Pass', replace = false) => {
    window.dispatchEvent(new CustomEvent('watchit:tab-activated', { detail: { tab, listType } }));
    if (tab === activeTab && (!listType || listType === movieListType)) {
      return;
    }
    const nextState: HistoryState = {
      tab,
      ...(listType ? { movieListType: listType } : (tab === 'movies' ? { movieListType } : {}))
    };
    if (replace) {
      window.history.replaceState(nextState, '');
    } else {
      window.history.pushState(nextState, '');
    }
    setActiveTab(tab);
    if (listType) {
      setMovieListType(listType);
    }
  };

  useEffect(() => {
    if (activeTab === "chat") {
      setLogoAnimTrigger((p) => p + 1);
    }
  }, [activeTab]);

  // Global theme update based on accent color
  useEffect(() => {
    document.documentElement.style.setProperty('--primary-glow', accentColor);
  }, [accentColor]);

  // Dynamic SPA document title & meta description per active view (keep DEFAULT_TITLE on / Swipe view)
  const pageMeta = (() => {
    switch (activeTab) {
      case "chat":
        return {
          title: "WatchIt | Chat",
          description: "Chat with WatchIt's AI concierge for personalized movie and TV recommendations tailored to your taste and mood."
        };
      case "profile":
        return {
          title: "WatchIt | Profile",
          description: "Manage your WatchIt profile, personal watchlist, watched history, and taste preferences."
        };
      case "movies":
        if (movieListType === "Watchlist") {
          return {
            title: "WatchIt | Watchlist",
            description: "Browse, search, and filter movies and TV shows saved to your WatchIt watchlist."
          };
        }
        if (movieListType === "Watched") {
          return {
            title: "WatchIt | Watched",
            description: "Explore and filter your watched movies and TV shows on WatchIt."
          };
        }
        return {
          title: "WatchIt | Not Watched",
          description: "Review and filter titles marked as not watched on WatchIt."
        };
      case "swipe":
      default:
        return {
          title: DEFAULT_TITLE,
          description: DEFAULT_DESCRIPTION
        };
    }
  })();

  usePageMeta(pageMeta.title, pageMeta.description);

  const renderContent = () => {
    switch (activeTab) {
      case "chat":
        if (isAuthLoading) {
          return <ViewFallback />;
        }
        if (!isAuthenticated) {
          return <ChatGateView onOpenSignIn={() => onOpenSignIn("chat")} />;
        }
        return (
          <Suspense fallback={<ViewFallback />}>
            <ChatView onSidebarToggle={setIsChatSidebarOpen} />
          </Suspense>
        );
      case "swipe":
        return (
          <SwipeView
            onColorExtracted={setAccentColor}
            isSearchOpen={isQuickSearchOpen || isMovieNightModalOpen || isSignInModalOpen}
            isAuthenticated={isAuthenticated}
            isAuthLoading={isAuthLoading}
            isSyncingGuest={isSyncingGuest}
          />
        );
      case "profile":
        return (
          <Suspense fallback={<ViewFallback />}>
            <ProfileView
              isActive={activeTab === 'profile'}
              isAuthenticated={isAuthenticated}
              isAuthLoading={isAuthLoading}
              isSyncingGuest={isSyncingGuest}
              onOpenSignIn={() => onOpenSignIn("profile")}
              onViewList={(type) => navigateToTab("movies", type)}
            />
          </Suspense>
        );
      case "movies":
        return (
          <Suspense fallback={<ViewFallback />}>
            <MovieListView
              listType={movieListType}
              isAuthenticated={isAuthenticated}
              isAuthLoading={isAuthLoading}
              isSyncingGuest={isSyncingGuest}
              onBack={() => {
                if (window.history.state?.tab === 'movies') {
                  window.history.back();
                } else {
                  navigateToTab("profile");
                }
              }}
            />
          </Suspense>
        );
    }
  };

  return (
    <>
      {showSplash && <SplashAnimation onComplete={onSplashComplete} />}
      <div 
        className="min-h-screen text-[#e5e2e1] font-sans selection:bg-white/10 overflow-x-clip transition-colors duration-700 bg-[#0c0b0b]"
      >
      {/* Unified subtle top-center ambient depth across all views */}
      <div 
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-0"
        style={{
          background: 'radial-gradient(ellipse at 50% 0%, rgba(255,255,255,0.035), transparent 60%)',
        }}
      />

      {/* Guest Sync Confirmation Micro-Toast */}
      <AnimatePresence>
        {syncToast && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: -10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            className="fixed top-[calc(4.25rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[70] pointer-events-none max-w-[90vw]"
          >
            <div className="bg-[#161616]/95 md:backdrop-blur-xl border border-white/15 text-white/90 text-xs font-medium px-3.5 py-2 rounded-full shadow-2xl flex items-center gap-2">
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              <span className="truncate">{syncToast}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Balanced 3-Column Header: Left controls | Centered Wordmark | Right Search + Sign In */}
      <header
        id="main-header"
        className={`${activeTab === 'profile' ? 'absolute' : 'fixed'} top-[env(safe-area-inset-top)] w-full bg-transparent grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 px-3 sm:px-6 h-16 z-30 pointer-events-none transition-opacity duration-300 ${isChatSidebarOpen ? 'opacity-0' : 'opacity-100'}`}
      >
        <div className="flex items-center justify-start gap-2 min-w-0">
          {activeTab === 'chat' && isAuthenticated && (
            <>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event('watchit:chat-open-sidebar'))}
                aria-label="Open chat history"
                title="Chat history"
                className={`${
                  isChatSidebarOpen ? "pointer-events-none" : "pointer-events-auto"
                } h-9 w-9 rounded-full bg-white/[0.05] hover:bg-white/10 border border-white/10 backdrop-blur-md text-white/75 hover:text-white flex items-center justify-center transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2`}
              >
                <Menu className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event('watchit:chat-new'))}
                aria-label="Start new chat"
                title="New chat"
                className={`${
                  isChatSidebarOpen ? "pointer-events-none" : "pointer-events-auto"
                } h-9 w-9 rounded-full bg-white/[0.05] hover:bg-white/10 border border-white/10 backdrop-blur-md text-white/75 hover:text-white flex items-center justify-center transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2`}
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            </>
          )}
          {activeTab === 'swipe' && (
            <button
              type="button"
              onClick={openMovieNightModal}
              aria-label="Start or join Movie Night"
              title="Movie Night"
              className="pointer-events-auto h-8 px-2.5 sm:px-3.5 rounded-full bg-white/[0.05] hover:bg-white/10 border border-white/10 hover:border-white/20 text-white/85 hover:text-white inline-flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
            >
              <MovieNightIcon className="w-3.5 h-3.5 text-[#F5C518] shrink-0" />
              <span>Movie Night</span>
            </button>
          )}
        </div>

        <div className="flex items-center justify-center shrink-0">
          <LogoAnimation trigger={logoAnimTrigger} className="text-base sm:text-xl" />
        </div>

        <div className="flex items-center justify-end gap-1.5 sm:gap-2 min-w-0">
          <button
            type="button"
            onClick={openQuickSearch}
            aria-label="Quick search movies and TV shows"
            aria-keyshortcuts="Control+K Meta+K"
            title="Search movies & TV"
            className={`${
              isChatSidebarOpen ? "pointer-events-none" : "pointer-events-auto"
            } ${
              !isAuthLoading && !isAuthenticated
                ? "h-8 w-8 sm:w-auto sm:px-3.5"
                : "h-8 px-2.5 sm:px-3.5"
            } rounded-full bg-white/[0.05] hover:bg-white/10 border border-white/10 backdrop-blur-md text-white/80 hover:text-white inline-flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2`}
          >
            <Search className="w-3.5 h-3.5 text-white/75 shrink-0" aria-hidden="true" />
            <span className={!isAuthLoading && !isAuthenticated ? "hidden sm:inline" : ""}>Search</span>
          </button>

          {!isAuthLoading && !isAuthenticated && (
            <button
              type="button"
              onClick={() => onOpenSignIn("header")}
              className="pointer-events-auto h-8 px-3 sm:px-3.5 rounded-full bg-white/[0.92] hover:bg-white border border-white/90 text-black text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center whitespace-nowrap shrink-0 transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
            >
              Sign In
            </button>
          )}
        </div>
      </header>

      <main className="pt-[calc(4rem+env(safe-area-inset-top))] pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-0 md:pt-16 min-h-[100dvh] relative">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3 }}
            className="h-full"
          >
            {renderContent()}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Bottom Nav Gradient Scrim so scrolled content fades softly behind the floating nav island */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0c0b0b] via-[#0c0b0b]/75 to-transparent z-20"
      />

      {/* Floating Hovering Capsule Island Navigation (Both Mobile & Desktop) */}
      <div className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] md:bottom-6 left-1/2 -translate-x-1/2 z-30 w-[92vw] max-w-[390px] md:w-[440px] md:max-w-none">
        <LayoutGroup id="bottom-nav-group">
          <nav
            id="bottom-nav"
            aria-label="Primary"
            className="flex items-center gap-1.5 p-1.5 w-full bg-[#161616]/90 backdrop-blur-xl border border-white/10 shadow-2xl rounded-full"
          >
            <NavItem 
              active={activeTab === 'chat'} 
              onClick={() => {
                if (activeTab === 'chat' && window.history.state?.chatThread) {
                  window.history.back();
                } else {
                  navigateToTab('chat');
                }
              }} 
              icon={<MessageSquare className="w-4 h-4 sm:w-[18px] sm:h-[18px] shrink-0" aria-hidden="true" />} 
              label="Chat"
            />
            <NavItem 
              active={activeTab === 'swipe'} 
              onClick={() => navigateToTab('swipe')} 
              icon={<CardsIcon className="w-4 h-4 sm:w-[18px] sm:h-[18px] shrink-0" />} 
              label="Swipe"
            />
            <NavItem 
              active={activeTab === 'profile' || activeTab === 'movies'} 
              onClick={() => navigateToTab('profile')} 
              icon={<User className="w-4 h-4 sm:w-[18px] sm:h-[18px] shrink-0" aria-hidden="true" />} 
              label="Profile"
            />
          </nav>
        </LayoutGroup>
      </div>
      {hasOpenedQuickSearch && (
        <Suspense fallback={isQuickSearchOpen ? <ModalFallback /> : null}>
          <QuickSearchModal
            isOpen={isQuickSearchOpen}
            onClose={() => setIsQuickSearchOpen(false)}
            isAuthenticated={isAuthenticated}
          />
        </Suspense>
      )}
      {hasOpenedMovieNight && isAuthenticated && (
        <Suspense fallback={isMovieNightModalOpen ? <ModalFallback /> : null}>
          <MovieNightModal
            isOpen={isMovieNightModalOpen}
            onClose={() => setIsMovieNightModalOpen(false)}
            onRoomEntered={onEnterRoom}
          />
        </Suspense>
      )}
    </div>
    </>
  );
}

function NavItem({ active, onClick, icon, label }: { active: boolean, onClick: () => void, icon: ReactNode, label: string }) {
  const prefersReducedMotion = useReducedMotion();
  const springTransition = prefersReducedMotion
    ? { duration: 0.01 }
    : { type: "spring" as const, stiffness: 360, damping: 30 };

  return (
    <motion.button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      initial={false}
      animate={{ flexGrow: active ? 10 : 6 }}
      transition={springTransition}
      style={{ flexBasis: 0, flexShrink: 1 }}
      className={`relative flex items-center justify-center min-w-0 h-11 sm:h-12 rounded-full bg-transparent border border-transparent transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
        active
          ? 'text-white'
          : 'text-white/45 hover:text-white/75'
      }`}
    >
      {active && (
        <motion.div
          layoutId="activeNavPill"
          transition={springTransition}
          className="absolute inset-0 rounded-full bg-white/15 border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
        />
      )}
      <motion.span
        initial={false}
        animate={{
          scale: active ? 1 : 0.9,
          opacity: active ? 1 : 0.9,
        }}
        transition={springTransition}
        className={`relative z-10 flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap px-2 ${
          active ? 'drop-shadow-[0_0_8px_rgba(255,255,255,0.28)]' : ''
        }`}
      >
        {icon}
        <span className={`text-xs sm:text-sm tracking-wide whitespace-nowrap ${active ? 'font-semibold' : 'font-medium'}`}>
          {label}
        </span>
      </motion.span>
    </motion.button>
  );
}

function CardsIcon({ className }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="7" y="5" width="10" height="14" rx="2" transform="rotate(-30 12 19)" />
      <rect x="7" y="5" width="10" height="14" rx="2" transform="rotate(30 12 19)" />
      <rect x="7" y="5" width="10" height="14" rx="2" fill="#161616" />
    </svg>
  );
}
