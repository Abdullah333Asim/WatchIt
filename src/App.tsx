import { motion, AnimatePresence, LayoutGroup, useReducedMotion } from "motion/react";
import { MessageSquare, User, Search } from "lucide-react";
import { useState, useEffect, ReactNode } from "react";
import { auth } from "./lib/firebase.ts";
import { onAuthStateChanged } from "firebase/auth";
import SwipeView from "./components/SwipeView";
import ChatView from "./components/ChatView";
import ProfileView from "./components/ProfileView";
import MovieListView from "./components/MovieListView";
import QuickSearchModal from "./components/QuickSearchModal";
import LoginView from "./components/LoginView";
import SplashAnimation from "./components/SplashAnimation";
import LogoAnimation from "./components/LogoAnimation";
import { usePageMeta } from "./hooks/usePageMeta";

type Tab = "chat" | "swipe" | "profile" | "movies";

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
  const [showSplash, setShowSplash] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>(() => {
    const state = window.history.state as HistoryState | null;
    return state?.tab || "swipe";
  });
  const [logoAnimTrigger, setLogoAnimTrigger] = useState(0);
  const [accentColor, setAccentColor] = useState("#c9c6c5");
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  useEffect(() => {
    const guestToken = localStorage.getItem('guest_token');
    if (guestToken) {
      setIsAuthenticated(true);
      setIsAuthLoading(false);
      return;
    }

    const unsub = onAuthStateChanged(auth, (user) => {
      setIsAuthenticated(!!user);
      setIsAuthLoading(false);
    });
    return unsub;
  }, []);

  const [movieListType, setMovieListType] = useState<'Watched' | 'Watchlist' | 'Pass'>(() => {
    const state = window.history.state as HistoryState | null;
    return state?.movieListType || 'Watched';
  });
  const [isChatSidebarOpen, setIsChatSidebarOpen] = useState(false);
  const [isQuickSearchOpen, setIsQuickSearchOpen] = useState(false);

  // Global Quick Search shortcut: Ctrl+K / Cmd+K
  useEffect(() => {
    if (!isAuthenticated || isAuthLoading) return;
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsQuickSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [isAuthenticated, isAuthLoading]);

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

  // Dynamic SPA document title & meta description per active view
  const pageMeta = (() => {
    if (isAuthLoading) {
      return {
        title: "WatchIt — AI Movie Recommendations & Smart Film Discovery",
        description: "Discover your next favorite movie with WatchIt. AI-powered film recommendations, personalized swipe lists, and intelligent movie discovery."
      };
    }
    if (!isAuthenticated) {
      return {
        title: "Sign In · WatchIt",
        description: "Sign in to WatchIt to swipe through movies, build your watchlist, and get personalized AI film recommendations."
      };
    }
    switch (activeTab) {
      case "chat":
        return {
          title: "AI Chat · WatchIt",
          description: "Chat with WatchIt's AI movie concierge for personalized film recommendations tailored to your taste and mood."
        };
      case "profile":
        return {
          title: "Profile · WatchIt",
          description: "Manage your WatchIt profile, personal watchlist, watched movie history, and taste preferences."
        };
      case "movies":
        if (movieListType === "Watchlist") {
          return {
            title: "Watchlist · WatchIt",
            description: "Browse, search, and filter movies saved to your WatchIt watchlist."
          };
        }
        if (movieListType === "Watched") {
          return {
            title: "Watched · WatchIt",
            description: "Explore and filter your watched movie history on WatchIt."
          };
        }
        return {
          title: "Not Watched · WatchIt",
          description: "Review and filter movies marked as not watched on WatchIt."
        };
      case "swipe":
      default:
        return {
          title: "Swipe · WatchIt",
          description: "Swipe through curated movies and discover your next favorite film with smart recommendations on WatchIt."
        };
    }
  })();

  usePageMeta(pageMeta.title, pageMeta.description);

  const renderContent = () => {
    if (isAuthLoading) return null;
    if (!isAuthenticated) return <LoginView />;
    switch (activeTab) {
      case "chat": return <ChatView onSidebarToggle={setIsChatSidebarOpen} />;
      case "swipe": return <SwipeView onColorExtracted={setAccentColor} isSearchOpen={isQuickSearchOpen} />;
      case "profile": return (
        <ProfileView 
          isActive={activeTab === 'profile'}
          onViewList={(type) => navigateToTab("movies", type)} 
        />
      );
      case "movies": return (
        <MovieListView 
          listType={movieListType} 
          onBack={() => {
            if (window.history.state?.tab === 'movies') {
              window.history.back();
            } else {
              navigateToTab("profile");
            }
          }} 
        />
      );
    }
  };

  if (isAuthLoading) {
    return <div className="min-h-screen bg-black" />;
  }

  if (!isAuthenticated) {
    return <LoginView />;
  }

  return (
    <>
      {showSplash && <SplashAnimation onComplete={() => setShowSplash(false)} />}
      <div 
        className="min-h-screen text-[#e5e2e1] font-sans selection:bg-white/10 overflow-x-hidden transition-colors duration-700 bg-black"
      >
      {/* Ambient background glow that follows accent color */}
      <div 
        className="fixed inset-0 pointer-events-none transition-all duration-1000 z-0 opacity-50"
        style={{
          background: activeTab === 'chat' 
            ? 'transparent'
            : activeTab === 'swipe'
            ? `radial-gradient(ellipse at 50% -20%, ${accentColor}80 0%, transparent 80%)`
            : `radial-gradient(circle at top center, ${accentColor}20 0%, transparent 70%)`,
        }}
      />

      <header id="main-header" className={`${activeTab === 'profile' ? 'absolute' : 'fixed'} top-[env(safe-area-inset-top)] w-full bg-transparent flex justify-center items-center px-6 h-16 z-50 pointer-events-none transition-opacity duration-300 ${isChatSidebarOpen ? 'opacity-0' : 'opacity-100'}`}>
        <LogoAnimation trigger={logoAnimTrigger} />
        <button
          type="button"
          onClick={() => setIsQuickSearchOpen(true)}
          aria-label="Quick search movies and TV shows"
          aria-keyshortcuts="Control+K Meta+K"
          title="Search movies & TV"
          className={`absolute right-4 sm:right-6 top-1/2 -translate-y-1/2 ${
            isChatSidebarOpen ? "pointer-events-none" : "pointer-events-auto"
          } h-9 w-9 sm:w-auto sm:h-9 sm:px-3.5 rounded-full bg-white/[0.05] hover:bg-white/10 border border-white/10 backdrop-blur-md text-white/75 hover:text-white flex items-center justify-center sm:gap-2 transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2`}
        >
          <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-white/70 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline text-xs font-medium text-white/70">Search</span>
        </button>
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

      {/* Floating Hovering Capsule Island Navigation (Both Mobile & Desktop) */}
      <div className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] md:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[92vw] max-w-[390px] md:w-[440px] md:max-w-none">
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
      <QuickSearchModal
        isOpen={isQuickSearchOpen}
        onClose={() => setIsQuickSearchOpen(false)}
      />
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
