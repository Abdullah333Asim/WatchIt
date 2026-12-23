import { useState, useRef, useEffect, useCallback, memo, type RefObject } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import {
  ArrowUp,
  Plus,
  MessageSquare,
  X,
  Film,
  Trash2,
  Bookmark,
  Check,
  Play,
  ExternalLink,
  Star,
  Loader2,
} from "lucide-react";
import Markdown from "react-markdown";
import { onAuthStateChanged } from "firebase/auth";
import { fetchWithUser } from "../lib/api";
import { auth } from "../lib/firebase";
import { isTvMedia, getMediaType, getTmdbWebUrl } from "../lib/media";
import WatchProviders from "./WatchProviders";
import UserReviews from "./UserReviews";
import SentimentPicker, { type MovieSentiment } from "./SentimentPicker";
import ChatMovieCards, {
  toggleChatMovieSwipe,
  type ChatMovie,
  type ChatMovieAction,
} from "./ChatMovieCards";

interface Message {
  id?: string;
  role: "user" | "ai";
  content: string;
  movies?: ChatMovie[];
}

interface Conversation {
  id: string;
  title: string;
  updated_at: string;
}

const DETAIL_ACTION_BUTTONS: {
  action: ChatMovieAction;
  label: string;
  icon: typeof Bookmark;
}[] = [
  { action: "Watchlist", label: "Watchlist", icon: Bookmark },
  { action: "Watched", label: "Watched", icon: Check },
  { action: "Pass", label: "Not Watched", icon: X },
];

const STARTER_PROMPTS = [
  "Based on what I loved",
  "Pick from my Watchlist",
  "Under 2 hours tonight",
  "Dark sci-fi TV series",
] as const;

const cleanVisibleChatText = (raw: string): string =>
  (raw || "")
    .replace(/\n?<!--WATCHIT_MOVIES:[\s\S]*?-->/gi, "")
    .replace(/```(?:json|xml|html)?\s*<movies_json>[\s\S]*?<\/movies_json>\s*```/gi, "")
    .replace(/<movies_json>[\s\S]*?<\/movies_json>/gi, "")
    .replace(/```(?:json|xml|html)?\s*<\/?movies_json[\s\S]*$/i, "")
    .replace(/<\/?movies_json[\s\S]*$/i, "")
    .trim();

const DRAWER_TRANSITION_EASE = [0.22, 1, 0.36, 1] as const;

const MAX_CACHED_THREADS = 30;
const threadMessagesCache = new Map<string, Message[]>();
let cachedThreadOwnerKey: string | null = null;

function getCurrentAuthOwnerKey(): string {
  if (auth.currentUser?.uid) return `fb:${auth.currentUser.uid}`;
  if (typeof localStorage !== "undefined") {
    const guestToken = localStorage.getItem("guest_token");
    if (guestToken) return `guest:${guestToken}`;
  }
  return "";
}

function syncThreadCacheOwner(): void {
  const currentOwner = getCurrentAuthOwnerKey();
  if (cachedThreadOwnerKey !== null && cachedThreadOwnerKey !== currentOwner) {
    threadMessagesCache.clear();
  }
  cachedThreadOwnerKey = currentOwner;
}

function getCachedThread(conversationId: string): Message[] | undefined {
  syncThreadCacheOwner();
  const cached = threadMessagesCache.get(conversationId);
  if (!cached) return undefined;
  threadMessagesCache.delete(conversationId);
  threadMessagesCache.set(conversationId, cached);
  return cached;
}

function setCachedThread(conversationId: string, msgs: Message[]): void {
  syncThreadCacheOwner();
  if (!conversationId) return;
  threadMessagesCache.delete(conversationId);
  if (threadMessagesCache.size >= MAX_CACHED_THREADS) {
    const oldestKey = threadMessagesCache.keys().next().value;
    if (oldestKey !== undefined) {
      threadMessagesCache.delete(oldestKey);
    }
  }
  threadMessagesCache.set(conversationId, msgs);
}

function deleteCachedThread(conversationId: string): void {
  threadMessagesCache.delete(conversationId);
}

function updateMovieInCachedThreads(
  movieId: string,
  updater: (movie: ChatMovie) => ChatMovie
): void {
  syncThreadCacheOwner();
  for (const [convId, msgs] of threadMessagesCache.entries()) {
    let threadChanged = false;
    const nextMsgs = msgs.map((msg) => {
      if (!msg.movies || msg.movies.length === 0) return msg;
      let msgChanged = false;
      const nextMovies = msg.movies.map((m) => {
        if (m.id !== movieId) return m;
        msgChanged = true;
        return updater(m);
      });
      if (!msgChanged) return msg;
      threadChanged = true;
      return { ...msg, movies: nextMovies };
    });
    if (threadChanged) {
      threadMessagesCache.set(convId, nextMsgs);
    }
  }
}

function areThreadMessagesEqual(a: Message[], b: Message[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ma = a[i];
    const mb = b[i];
    if (ma.id !== mb.id || ma.role !== mb.role || ma.content !== mb.content) {
      return false;
    }
    const moviesA = ma.movies ?? [];
    const moviesB = mb.movies ?? [];
    if (moviesA.length !== moviesB.length) return false;
    for (let j = 0; j < moviesA.length; j++) {
      const ca = moviesA[j];
      const cb = moviesB[j];
      if (
        ca.id !== cb.id ||
        ca.userAction !== cb.userAction ||
        (ca.sentiment ?? null) !== (cb.sentiment ?? null) ||
        (ca.trailer_key ?? null) !== (cb.trailer_key ?? null)
      ) {
        return false;
      }
    }
  }
  return true;
}

const MessageContent = memo(function MessageContent({ content }: { content: string }) {
  const safeContent = cleanVisibleChatText(content);
  if (!safeContent) return null;

  return (
    <div className="markdown-body">
      <Markdown>{safeContent}</Markdown>
    </div>
  );
});

interface ChatMessagesListProps {
  messages: Message[];
  loading: boolean;
  onMovieActionChange: (movieId: string, nextAction: ChatMovieAction | null) => void;
  onSelectMovie: (movie: ChatMovie) => void;
  onWatchTrailer: (movie: ChatMovie) => void;
  chatEndRef: RefObject<HTMLDivElement | null>;
}

const ChatMessagesList = memo(function ChatMessagesList({
  messages,
  loading,
  onMovieActionChange,
  onSelectMovie,
  onWatchTrailer,
  chatEndRef,
}: ChatMessagesListProps) {
  return (
    <div className="flex-grow overflow-y-auto pt-4 pb-36 sm:pb-40 custom-scrollbar w-full">
      <div className="max-w-2xl mx-auto w-full px-6 flex flex-col space-y-6">
        {messages.map((msg, i) => (
          <motion.div
            key={msg.id ?? i}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className={`flex flex-col ${
              msg.role === "user" ? "items-end" : "items-start"
            }`}
          >
            <div
              className={`${
                msg.role === "user"
                  ? "max-w-[85%] md:max-w-[75%] bg-[#222121] border border-white/10 text-white rounded-2xl rounded-br-sm shadow-lg md:shadow-xl px-4 py-2.5"
                  : "w-full max-w-full md:max-w-[95%] bg-[#141313] md:bg-[#141313]/85 md:backdrop-blur-xl text-[#e5e2e1] rounded-2xl rounded-bl-sm border border-white/10 p-4"
              }`}
            >
              <MessageContent content={msg.content} />
            </div>

            {msg.role === "ai" && msg.movies && msg.movies.length > 0 && (
              <div className="mt-3 w-full max-w-full md:max-w-[95%]">
                <ChatMovieCards
                  movies={msg.movies}
                  onActionChange={onMovieActionChange}
                  onSelectMovie={onSelectMovie}
                  onWatchTrailer={onWatchTrailer}
                />
              </div>
            )}
          </motion.div>
        ))}
        {loading && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex justify-start"
          >
            <div className="bg-[#141313] md:bg-[#141313]/85 md:backdrop-blur-xl p-4 rounded-2xl rounded-bl-sm border border-white/10 flex gap-2">
              <span
                className="w-2 h-2 bg-white/50 rounded-full animate-bounce"
                style={{ animationDelay: "0ms" }}
              />
              <span
                className="w-2 h-2 bg-white/50 rounded-full animate-bounce"
                style={{ animationDelay: "150ms" }}
              />
              <span
                className="w-2 h-2 bg-white/50 rounded-full animate-bounce"
                style={{ animationDelay: "300ms" }}
              />
            </div>
          </motion.div>
        )}
        <div ref={chatEndRef} className="h-4 shrink-0" />
      </div>
    </div>
  );
});

export default function ChatView({
  onSidebarToggle,
}: {
  onSidebarToggle?: (isOpen: boolean) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [isLoadingThread, setIsLoadingThread] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Movie Details modal & Trailer modal state
  const [selectedMovie, setSelectedMovie] = useState<ChatMovie | null>(null);
  const [detailTrailerKey, setDetailTrailerKey] = useState<string | null>(null);
  const [isDetailTrailerLoading, setIsDetailTrailerLoading] = useState(false);
  const [detailExtra, setDetailExtra] = useState<{
    duration?: string;
    synopsis?: string;
    imdb_id?: string | null;
    cast?: string[];
  }>({});
  const [trailerModal, setTrailerModal] = useState<{
    title: string;
    key: string | null;
    loading: boolean;
  } | null>(null);

  const currentConversationIdRef = useRef(currentConversationId);
  const messagesRef = useRef(messages);
  const isSidebarOpenRef = useRef(isSidebarOpen);
  const trailerAbortRef = useRef<AbortController | null>(null);
  const loadAbortRef = useRef<AbortController | null>(null);
  const loadRequestSeqRef = useRef(0);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    currentConversationIdRef.current = currentConversationId;
  }, [currentConversationId]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    isSidebarOpenRef.current = isSidebarOpen;
  }, [isSidebarOpen]);

  useEffect(() => {
    onSidebarToggle?.(isSidebarOpen);
  }, [isSidebarOpen, onSidebarToggle]);

  // Clear cached threads automatically if the authenticated user changes
  useEffect(() => {
    syncThreadCacheOwner();
    const unsub = onAuthStateChanged(auth, () => {
      syncThreadCacheOwner();
    });
    return unsub;
  }, []);

  useEffect(() => {
    return () => {
      trailerAbortRef.current?.abort();
      loadAbortRef.current?.abort();
    };
  }, []);

  const cancelPendingThreadLoad = useCallback(() => {
    loadRequestSeqRef.current += 1;
    loadAbortRef.current?.abort();
    loadAbortRef.current = null;
    setIsLoadingThread(false);
  }, []);

  // Smooth auto-scroll on thread change, new messages, or active reply spinner
  useEffect(() => {
    if (messages.length === 0 && !loading) return;
    const frame = requestAnimationFrame(() => {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    });
    return () => cancelAnimationFrame(frame);
  }, [messages.length, currentConversationId, loading]);

  const handleMovieActionChange = useCallback(
    (movieId: string, nextAction: ChatMovieAction | null) => {
      const applyAction = (m: ChatMovie): ChatMovie => ({
        ...m,
        userAction: nextAction,
        ...(nextAction !== "Watched" ? { sentiment: null } : {}),
      });
      setMessages((prev) =>
        prev.map((msg) => {
          if (!msg.movies || msg.movies.length === 0) return msg;
          let changed = false;
          const updatedMovies = msg.movies.map((m) => {
            if (m.id !== movieId) return m;
            changed = true;
            return applyAction(m);
          });
          return changed ? { ...msg, movies: updatedMovies } : msg;
        })
      );
      updateMovieInCachedThreads(movieId, applyAction);
      setSelectedMovie((prev) =>
        prev && prev.id === movieId ? applyAction(prev) : prev
      );
    },
    []
  );

  const handleMovieSentimentChange = useCallback(
    (movieId: string, nextSentiment: MovieSentiment | null) => {
      const applySentiment = (m: ChatMovie): ChatMovie => ({
        ...m,
        sentiment: nextSentiment,
      });
      setMessages((prev) =>
        prev.map((msg) => {
          if (!msg.movies || msg.movies.length === 0) return msg;
          let changed = false;
          const updatedMovies = msg.movies.map((m) => {
            if (m.id !== movieId) return m;
            changed = true;
            return applySentiment(m);
          });
          return changed ? { ...msg, movies: updatedMovies } : msg;
        })
      );
      updateMovieInCachedThreads(movieId, applySentiment);
      setSelectedMovie((prev) =>
        prev && prev.id === movieId ? applySentiment(prev) : prev
      );
    },
    []
  );

  // Keep sentiment ratings synced if changed elsewhere (e.g. Quick Search or Swipe pill)
  useEffect(() => {
    const handleExternalSentiment = (e: Event) => {
      const detail = (e as CustomEvent<{ movieId?: string; sentiment?: MovieSentiment | null }>).detail;
      if (!detail?.movieId) return;
      handleMovieSentimentChange(String(detail.movieId), detail.sentiment ?? null);
    };
    window.addEventListener("watchit:sentiment-updated", handleExternalSentiment);
    return () => window.removeEventListener("watchit:sentiment-updated", handleExternalSentiment);
  }, [handleMovieSentimentChange]);

  const cacheMovieTrailerKey = useCallback((movieId: string, key: string) => {
    const applyTrailer = (m: ChatMovie): ChatMovie => ({ ...m, trailer_key: key });
    setMessages((prev) =>
      prev.map((msg) => {
        if (!msg.movies || msg.movies.length === 0) return msg;
        let changed = false;
        const updatedMovies = msg.movies.map((m) => {
          if (m.id !== movieId) return m;
          changed = true;
          return applyTrailer(m);
        });
        return changed ? { ...msg, movies: updatedMovies } : msg;
      })
    );
    updateMovieInCachedThreads(movieId, applyTrailer);
    setSelectedMovie((prev) =>
      prev && prev.id === movieId ? applyTrailer(prev) : prev
    );
  }, []);

  // Keep chat cards synced if a movie is logged/removed via Quick Search or another view
  useEffect(() => {
    const handleExternalSwipe = (e: Event) => {
      const detail = (e as CustomEvent<{ movieId?: string; action?: string }>).detail;
      if (!detail?.movieId) return;
      const action: ChatMovieAction | null =
        detail.action === "Watched"
          ? "Watched"
          : detail.action === "Watchlist"
          ? "Watchlist"
          : detail.action === "Pass" || detail.action === "Not Watched"
          ? "Pass"
          : null;
      handleMovieActionChange(String(detail.movieId), action);
    };
    window.addEventListener("watchit:swipe-saved", handleExternalSwipe);
    return () => window.removeEventListener("watchit:swipe-saved", handleExternalSwipe);
  }, [handleMovieActionChange]);

  // Escape key closes trailer modal first, then movie details modal, then chat history drawer
  useEffect(() => {
    if (!trailerModal && !selectedMovie && !isSidebarOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (trailerModal) {
          trailerAbortRef.current?.abort();
          setTrailerModal(null);
        } else if (selectedMovie) {
          setSelectedMovie(null);
        } else if (isSidebarOpen) {
          closeSidebar();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [trailerModal, selectedMovie, isSidebarOpen]);

  // Fetch trailer + credits/IMDb metadata when inspecting a movie in the details modal
  useEffect(() => {
    if (!selectedMovie) {
      setDetailTrailerKey(null);
      setIsDetailTrailerLoading(false);
      setDetailExtra({});
      return;
    }

    const controller = new AbortController();
    const movieId = selectedMovie.id;

    if (selectedMovie.trailer_key) {
      setDetailTrailerKey(selectedMovie.trailer_key);
      setIsDetailTrailerLoading(false);
    } else {
      setDetailTrailerKey(null);
      setIsDetailTrailerLoading(true);
      fetchWithUser(`/api/movies/${encodeURIComponent(movieId)}/trailer`, {
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : { trailer_key: null }))
        .then((data) => {
          if (controller.signal.aborted) return;
          const key = data?.trailer_key || null;
          setDetailTrailerKey(key);
          if (key) cacheMovieTrailerKey(movieId, key);
        })
        .catch(() => {
          if (!controller.signal.aborted) setDetailTrailerKey(null);
        })
        .finally(() => {
          if (!controller.signal.aborted) setIsDetailTrailerLoading(false);
        });
    }

    setDetailExtra({});
    fetchWithUser(`/api/movies/${encodeURIComponent(movieId)}/credits`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (controller.signal.aborted || !data) return;
        setDetailExtra({
          duration: data.duration || undefined,
          synopsis:
            data.synopsis && data.synopsis !== "No synopsis available."
              ? data.synopsis
              : undefined,
          imdb_id: data.imdb_id || null,
          cast: Array.isArray(data.cast) ? data.cast : undefined,
        });
      })
      .catch(() => {});

    return () => {
      controller.abort();
    };
  }, [selectedMovie?.id, cacheMovieTrailerKey]);

  const handleWatchTrailer = useCallback(
    (movie: ChatMovie) => {
      trailerAbortRef.current?.abort();

      if (movie.trailer_key) {
        setTrailerModal({ title: movie.title, key: movie.trailer_key, loading: false });
        return;
      }

      const controller = new AbortController();
      trailerAbortRef.current = controller;
      setTrailerModal({ title: movie.title, key: null, loading: true });

      fetchWithUser(`/api/movies/${encodeURIComponent(movie.id)}/trailer`, {
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : { trailer_key: null }))
        .then((data) => {
          if (controller.signal.aborted) return;
          const key = data?.trailer_key || null;
          if (key) cacheMovieTrailerKey(movie.id, key);
          setTrailerModal({ title: movie.title, key, loading: false });
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setTrailerModal({ title: movie.title, key: null, loading: false });
        });
    },
    [cacheMovieTrailerKey]
  );

  const fetchConversations = async () => {
    try {
      const res = await fetchWithUser("/api/conversations");
      if (res.ok) {
        const data = await res.json();
        setConversations(Array.isArray(data) ? data : []);
      }
    } catch (e) {
      console.error("Failed to fetch conversations", e);
    }
  };

  const loadConversation = useCallback(async (id: string, fromHistory = false) => {
    const requestSeq = ++loadRequestSeqRef.current;
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;

    const cached = getCachedThread(id);

    // Switch immediately on click so sidebar closes and either cached messages or loading spinner show with zero lag
    setCurrentConversationId(id);
    setIsSidebarOpen(false);

    if (!fromHistory) {
      if (window.history.state?.chatSidebar) {
        window.history.replaceState(
          { ...window.history.state, chatSidebar: false, chatThread: true, conversationId: id },
          ""
        );
      } else {
        window.history.pushState(
          { ...window.history.state, chatThread: true, conversationId: id },
          ""
        );
      }
    }

    if (cached) {
      setMessages(cached);
      setIsLoadingThread(false);
    } else {
      setMessages([]);
      setIsLoadingThread(true);
    }

    try {
      const res = await fetchWithUser(`/api/conversations/${encodeURIComponent(id)}`, {
        signal: controller.signal,
      });
      if (controller.signal.aborted || loadRequestSeqRef.current !== requestSeq) {
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (controller.signal.aborted || loadRequestSeqRef.current !== requestSeq) {
          return;
        }
        const freshMessages: Message[] = Array.isArray(data.messages) ? data.messages : [];
        setCachedThread(id, freshMessages);
        if (!cached || !areThreadMessagesEqual(cached, freshMessages)) {
          setMessages(freshMessages);
        }
      }
    } catch (e: any) {
      if (controller.signal.aborted || e?.name === "AbortError") {
        return;
      }
      console.error("Failed to load conversation", e);
    } finally {
      if (loadRequestSeqRef.current === requestSeq) {
        setIsLoadingThread(false);
        if (loadAbortRef.current === controller) {
          loadAbortRef.current = null;
        }
      }
    }
  }, []);

  useEffect(() => {
    fetchConversations();

    // Restore active conversation if state has one on mount (e.g. forward navigation or refresh)
    if (window.history.state?.conversationId) {
      loadConversation(window.history.state.conversationId, true);
    }
  }, [loadConversation]);

  // Listen to popstate to handle browser back / forward navigation
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      const state = event.state;

      const hasSidebar = !!state?.chatSidebar;
      if (isSidebarOpenRef.current && !hasSidebar) {
        setIsSidebarOpen(false);
      } else if (!isSidebarOpenRef.current && hasSidebar) {
        setIsSidebarOpen(true);
      }

      const hasThread = !!state?.chatThread;
      const conversationIdInState = state?.conversationId;

      if (!hasThread) {
        if (
          currentConversationIdRef.current !== null ||
          messagesRef.current.length > 0 ||
          loadAbortRef.current !== null
        ) {
          cancelPendingThreadLoad();
          setCurrentConversationId(null);
          setMessages([]);
        }
      } else if (
        conversationIdInState &&
        conversationIdInState !== currentConversationIdRef.current
      ) {
        loadConversation(conversationIdInState, true);
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [cancelPendingThreadLoad, loadConversation]);

  const startNewChat = () => {
    cancelPendingThreadLoad();
    setCurrentConversationId(null);
    setMessages([]);
    setIsSidebarOpen(false);

    if (window.history.state?.chatSidebar && window.history.state?.chatThread) {
      window.history.go(-2);
    } else if (window.history.state?.chatThread || window.history.state?.chatSidebar) {
      window.history.back();
    }
  };

  const openSidebar = useCallback(() => {
    setIsSidebarOpen(true);
    window.history.pushState({ ...window.history.state, chatSidebar: true }, "");
  }, []);

  const startNewChatRef = useRef(startNewChat);
  useEffect(() => {
    startNewChatRef.current = startNewChat;
  });

  // Wire top-left App header buttons (Chat History + New Chat) directly to ChatView
  useEffect(() => {
    const onOpenSidebar = () => openSidebar();
    const onNewChat = () => startNewChatRef.current();
    window.addEventListener("watchit:chat-open-sidebar", onOpenSidebar);
    window.addEventListener("watchit:chat-new", onNewChat);
    return () => {
      window.removeEventListener("watchit:chat-open-sidebar", onOpenSidebar);
      window.removeEventListener("watchit:chat-new", onNewChat);
    };
  }, [openSidebar]);

  const closeSidebar = useCallback(() => {
    if (window.history.state?.chatSidebar) {
      window.history.back();
    } else {
      setIsSidebarOpen(false);
    }
  }, []);

  const handleDeleteChat = async (e: React.MouseEvent, chatId: string) => {
    e.stopPropagation();
    if (!window.confirm("Are you sure you want to delete this chat?")) {
      return;
    }

    try {
      const res = await fetchWithUser(`/api/chat/${chatId}`, {
        method: "DELETE",
      });

      if (res.ok) {
        deleteCachedThread(chatId);
        setConversations((prev) => prev.filter((c) => c.id !== chatId));

        if (currentConversationIdRef.current === chatId) {
          cancelPendingThreadLoad();
          setCurrentConversationId(null);
          setMessages([]);
          if (window.history.state?.chatThread) {
            window.history.replaceState(
              { ...window.history.state, chatThread: false, conversationId: null },
              ""
            );
          }
        }
      } else {
        const data = await res.json().catch(() => ({}));
        console.error("Delete chat failed:", data);
        alert(
          data.details
            ? `${data.error}: ${data.details}`
            : data.error || "Failed to delete chat."
        );
      }
    } catch (err) {
      console.error("Failed to delete chat", err);
      alert("Failed to delete chat. Please try again.");
    }
  };

  const handleSend = async (overrideQuery?: string) => {
    const raw = typeof overrideQuery === "string" ? overrideQuery : input;
    const userMsg = raw.trim();
    if (!userMsg || loading) return;

    cancelPendingThreadLoad();
    setInput("");

    const targetConversationId = currentConversationIdRef.current;
    const nextWithUser: Message[] = [...messagesRef.current, { role: "user", content: userMsg }];

    if (!targetConversationId && messagesRef.current.length === 0) {
      window.history.pushState({ ...window.history.state, chatThread: true }, "");
    }

    setMessages(nextWithUser);
    if (targetConversationId) {
      setCachedThread(targetConversationId, nextWithUser);
    }
    setLoading(true);

    try {
      const res = await fetchWithUser("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: userMsg, conversationId: targetConversationId }),
      });
      if (!res.ok) {
        throw new Error(`Chat failed (${res.status})`);
      }
      const data = await res.json();
      const aiMessage: Message = {
        role: "ai",
        content: data.response || "",
        movies: Array.isArray(data.movies) ? data.movies : [],
      };
      const resolvedConversationId: string | null =
        targetConversationId || data.conversationId || null;
      const updatedThread = [...nextWithUser, aiMessage];

      if (resolvedConversationId) {
        setCachedThread(resolvedConversationId, updatedThread);
      }

      const stillViewingOriginThread =
        currentConversationIdRef.current === targetConversationId ||
        (resolvedConversationId !== null &&
          currentConversationIdRef.current === resolvedConversationId);

      if (stillViewingOriginThread) {
        setMessages(updatedThread);
        if (!targetConversationId && data.conversationId) {
          setCurrentConversationId(data.conversationId);
          window.history.replaceState(
            {
              ...window.history.state,
              chatThread: true,
              conversationId: data.conversationId,
            },
            ""
          );
        }
      }

      if (!targetConversationId && data.conversationId) {
        fetchConversations();
      }
    } catch (error) {
      const errorThread: Message[] = [
        ...nextWithUser,
        {
          role: "ai",
          content: "Forgive me, the projector seems to have jammed. Could you try again?",
          movies: [],
        },
      ];
      if (targetConversationId) {
        setCachedThread(targetConversationId, errorThread);
      }
      if (currentConversationIdRef.current === targetConversationId) {
        setMessages(errorThread);
      }
    } finally {
      setLoading(false);
    }
  };

  const resolvedDetailDuration = detailExtra.duration || selectedMovie?.duration || "";
  const resolvedDetailSynopsis =
    detailExtra.synopsis ||
    (selectedMovie?.synopsis && selectedMovie.synopsis !== "No synopsis available."
      ? selectedMovie.synopsis
      : selectedMovie?.overview) ||
    "No synopsis available.";
  const resolvedDetailImdbId = detailExtra.imdb_id || selectedMovie?.imdb_id || null;
  const selectedPosterSrc = selectedMovie?.poster_url || selectedMovie?.poster || null;
  const hasActiveText = input.trim().length > 0 && !loading;

  const composerBar = (
    <div className="bg-[#141313] border border-white/15 focus-within:border-white/30 shadow-xl rounded-full p-1.5 pl-4 flex items-center transition-all">
      <input
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.preventDefault();
            handleSend();
          }
        }}
        className="flex-grow bg-transparent border-none text-white placeholder:text-white/40 focus:ring-0 px-2 h-10 outline-none text-sm sm:text-base"
        placeholder="Ask WatchIt"
        type="text"
      />
      <button
        type="button"
        onClick={() => handleSend()}
        disabled={!hasActiveText}
        aria-label="Send message"
        className={`p-2 rounded-full w-10 h-10 flex items-center justify-center mr-0.5 transition-all ${
          hasActiveText
            ? "bg-white text-black hover:bg-white/90 shadow-lg cursor-pointer active:scale-95"
            : "bg-white/[0.06] border border-white/10 text-white/30 cursor-not-allowed"
        }`}
      >
        <ArrowUp className="w-5 h-5" aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <div className="h-[calc(100dvh-160px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] md:h-[calc(100dvh-168px)] flex flex-col relative w-full">
      <h1 className="sr-only">AI Movie and TV Assistant Chat</h1>

      <div className="w-full flex flex-col relative flex-grow overflow-hidden">
        {isLoadingThread && messages.length === 0 ? (
          <div
            role="status"
            aria-live="polite"
            className="flex-1 w-full bg-[#0c0b0b] flex flex-col items-center justify-center gap-3 px-4 pb-20"
          >
            <div
              aria-hidden="true"
              className="w-6 h-6 rounded-full border-2 border-white/15 border-t-white/75 animate-spin"
            />
            <span className="text-xs font-medium tracking-wide text-white/50">
              Loading conversation...
            </span>
          </div>
        ) : messages.length === 0 ? (
          /* Cohesive Centered Empty State */
          <div className="flex-1 flex flex-col items-center justify-center max-w-2xl mx-auto w-full px-4 pb-20">
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="w-full flex flex-col items-center text-center"
            >
              <h2 className="text-2xl sm:text-3xl font-display font-semibold text-white tracking-tight mb-6">
                What are we watching today?
              </h2>

              <div className="w-full">{composerBar}</div>

              <div
                role="group"
                aria-label="Suggested prompts"
                className="mt-4 flex flex-wrap items-center justify-center gap-2"
              >
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={loading}
                    onClick={() => handleSend(prompt)}
                    className="px-3.5 py-1.5 rounded-full text-xs font-medium bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-white/65 hover:text-white transition-all cursor-pointer active:scale-95 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </motion.div>
          </div>
        ) : (
          <>
            {/* Active Conversation Stream (memoized so toggling the sidebar does not re-render bubbles/cards) */}
            <ChatMessagesList
              messages={messages}
              loading={loading}
              onMovieActionChange={handleMovieActionChange}
              onSelectMovie={setSelectedMovie}
              onWatchTrailer={handleWatchTrailer}
              chatEndRef={chatEndRef}
            />

            {/* Smoothly Docked Bottom Composer */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] md:bottom-[6.5rem] left-0 w-full px-4 sm:px-6 flex justify-center z-30"
            >
              <div className="w-full max-w-2xl relative">{composerBar}</div>
            </motion.div>
          </>
        )}

        {/* Sidebar for Chat History (pure compositor opacity overlay + transform-only solid drawer) */}
        <AnimatePresence>
          {isSidebarOpen && (
            <motion.div
              key="chat-sidebar-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: prefersReducedMotion ? 0.01 : 0.18, ease: "easeOut" }}
              onClick={closeSidebar}
              className="fixed inset-0 bg-black/65 z-40"
            />
          )}
          {isSidebarOpen && (
            <motion.aside
              key="chat-sidebar-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Chat history"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.01 }
                  : { type: "tween", ease: DRAWER_TRANSITION_EASE, duration: 0.22 }
              }
              style={{ willChange: "transform" }}
              className="fixed top-0 left-0 w-[280px] sm:w-[300px] h-full bg-[#111010] border-r border-white/10 z-50 shadow-2xl flex flex-col"
            >
                {/* Drawer Header */}
                <div className="px-4 py-4 pt-[calc(1rem+env(safe-area-inset-top))] border-b border-white/[0.07] flex items-center justify-between shrink-0">
                  <h2 className="text-sm font-semibold text-white tracking-tight">Chats</h2>
                  <button
                    type="button"
                    onClick={closeSidebar}
                    aria-label="Close chat history"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-white/50 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                {/* Full-Width New Chat CTA */}
                <div className="px-3 pt-3 pb-2 shrink-0">
                  <button
                    type="button"
                    onClick={startNewChat}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-3.5 rounded-[12px] bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-sm font-medium text-white transition-colors cursor-pointer active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-white/70"
                  >
                    <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                    New chat
                  </button>
                </div>

                {/* Conversation List */}
                <div className="flex-1 overflow-y-auto px-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] custom-scrollbar">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-white/35 px-3 pt-3 pb-1.5">
                    Recent
                  </div>
                  <div className="space-y-1">
                    {conversations.map((c) => {
                      const isActiveConvo = c.id === currentConversationId;
                      return (
                        <div
                          key={c.id}
                          className={`group w-full px-3 py-2.5 rounded-[12px] text-sm flex items-center gap-2.5 transition-colors ${
                            isActiveConvo
                              ? "bg-white/[0.1] text-white font-medium"
                              : "text-white/65 hover:bg-white/[0.05] hover:text-white"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => loadConversation(c.id)}
                            className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 rounded"
                          >
                            <MessageSquare
                              className={`w-4 h-4 shrink-0 ${
                                isActiveConvo ? "text-white/80" : "text-white/40 group-hover:text-white/65"
                              }`}
                              aria-hidden="true"
                            />
                            <span className="truncate">{c.title}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleDeleteChat(e, c.id)}
                            title="Delete chat"
                            aria-label={`Delete chat: ${c.title}`}
                            className="p-1.5 -mr-1 rounded-full opacity-55 sm:opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-white/10 hover:text-red-400 text-white/40 transition-all shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                    {conversations.length === 0 && (
                      <p className="text-xs text-white/40 px-3 py-2">No recent chats yet.</p>
                    )}
                  </div>
                </div>
              </motion.aside>
          )}
        </AnimatePresence>

        {/* Full Movie Details Modal */}
        <AnimatePresence>
          {selectedMovie && (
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
                onClick={() => setSelectedMovie(null)}
                className="absolute inset-0 bg-black/80 backdrop-blur-sm"
              />
              <motion.div
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.98 }}
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
                onClick={(e) => e.stopPropagation()}
                className="relative z-10 max-w-xl w-full bg-[#141313] border border-white/10 rounded-[16px] shadow-2xl overflow-hidden flex flex-col max-h-[85dvh] overscroll-contain"
              >
                <button
                  type="button"
                  onClick={() => setSelectedMovie(null)}
                  aria-label="Close movie details"
                  className="absolute top-3.5 right-3.5 z-20 p-1.5 rounded-full text-white/45 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>

                <div className="p-5 sm:p-6 pb-8 overflow-y-auto flex-1 custom-scrollbar space-y-5">
                  {/* 1. Header: Poster, Title, Metadata, /10 Rating Badge, Left-Aligned CTAs */}
                  <div className="flex flex-col sm:flex-row gap-4 pr-6">
                    <div className="w-24 sm:w-28 aspect-[2/3] rounded-[12px] overflow-hidden bg-white/[0.04] ring-1 ring-white/10 shrink-0 flex items-center justify-center shadow-lg">
                      {selectedPosterSrc ? (
                        <img
                          src={selectedPosterSrc}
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
                        {resolvedDetailDuration && (
                          <>
                            {selectedMovie.year > 0 && (
                              <span className="text-white/25" aria-hidden="true">·</span>
                            )}
                            <span>{resolvedDetailDuration}</span>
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
                        {detailTrailerKey ? (
                          <button
                            type="button"
                            onClick={() =>
                              setTrailerModal({
                                title: selectedMovie.title,
                                key: detailTrailerKey,
                                loading: false,
                              })
                            }
                            className="bg-[#E50914] hover:bg-[#f6121d] text-white font-semibold rounded-[8px] px-4 py-2 text-sm inline-flex items-center gap-2 transition-colors cursor-pointer active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                            Watch Trailer
                          </button>
                        ) : isDetailTrailerLoading ? (
                          <span className="bg-white/[0.05] border border-white/10 text-white/45 font-medium rounded-[8px] px-4 py-2 text-sm inline-flex items-center gap-2">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            Trailer
                          </span>
                        ) : null}

                        {resolvedDetailImdbId ? (
                          <a
                            href={`https://www.imdb.com/title/${resolvedDetailImdbId}/`}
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
                        {DETAIL_ACTION_BUTTONS.map(({ action, label, icon: Icon }) => {
                          const active = selectedMovie.userAction === action;
                          return (
                            <button
                              key={action}
                              type="button"
                              onClick={() =>
                                toggleChatMovieSwipe(
                                  selectedMovie,
                                  action,
                                  handleMovieActionChange,
                                  {
                                    duration: resolvedDetailDuration,
                                    synopsis: resolvedDetailSynopsis,
                                    imdb_id: resolvedDetailImdbId,
                                    trailer_key: detailTrailerKey,
                                  }
                                )
                              }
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
                        onChange={(next) => handleMovieSentimentChange(selectedMovie.id, next)}
                        movie={{
                          id: selectedMovie.id,
                          title: selectedMovie.title,
                          year: selectedMovie.year,
                          genre: selectedMovie.genre,
                          genres: selectedMovie.genres,
                          duration: resolvedDetailDuration,
                          synopsis: resolvedDetailSynopsis,
                          overview: resolvedDetailSynopsis,
                          poster_url: selectedPosterSrc,
                          rating: selectedMovie.rating,
                          imdb_id: resolvedDetailImdbId,
                          trailer_key: detailTrailerKey ?? selectedMovie.trailer_key ?? null,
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
                    <p className="text-sm text-white/75 leading-relaxed">
                      {resolvedDetailSynopsis}
                    </p>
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
            </div>
          )}
        </AnimatePresence>

        {/* In-App YouTube Trailer Modal */}
        <AnimatePresence>
          {trailerModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[80] flex items-center justify-center p-4 sm:p-6 bg-black/90 backdrop-blur-md"
              onClick={() => {
                trailerAbortRef.current?.abort();
                setTrailerModal(null);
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
                    {trailerModal.title ? `${trailerModal.title} — Trailer` : "Official Trailer"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      trailerAbortRef.current?.abort();
                      setTrailerModal(null);
                    }}
                    aria-label="Close trailer"
                    className="p-1.5 rounded-full text-white/50 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="relative aspect-video w-full bg-black flex items-center justify-center">
                  {trailerModal.loading ? (
                    <div className="flex items-center gap-2 text-xs text-white/50">
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      Loading trailer...
                    </div>
                  ) : trailerModal.key ? (
                    <iframe
                      src={`https://www.youtube.com/embed/${trailerModal.key}?autoplay=1&rel=0`}
                      title={`${trailerModal.title || "Movie"} Trailer`}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full border-0"
                    />
                  ) : (
                    <p className="text-sm text-white/45">Trailer unavailable for this title.</p>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
