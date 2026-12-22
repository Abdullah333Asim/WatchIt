import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ArrowUp,
  Menu,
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
import { fetchWithUser } from "../lib/api";
import { isTvMedia } from "../lib/media";
import WatchProviders from "./WatchProviders";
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

const cleanVisibleChatText = (raw: string): string =>
  (raw || "")
    .replace(/\n?<!--WATCHIT_MOVIES:[\s\S]*?-->/gi, "")
    .replace(/<movies_json>[\s\S]*?<\/movies_json>/gi, "")
    .replace(/<\/?movies_json[\s\S]*$/i, "")
    .trim();

const MessageContent = ({ content }: { content: string }) => {
  const safeContent = cleanVisibleChatText(content);
  if (!safeContent) return null;

  return (
    <div className="markdown-body">
      <Markdown>{safeContent}</Markdown>
    </div>
  );
};

export default function ChatView({
  onSidebarToggle,
}: {
  onSidebarToggle?: (isOpen: boolean) => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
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

  useEffect(() => {
    return () => {
      trailerAbortRef.current?.abort();
    };
  }, []);

  // Smooth auto-scroll whenever messages or loading indicator updates so cards remain visible above the input bar
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    });
    return () => cancelAnimationFrame(frame);
  }, [messages, loading]);

  const handleMovieActionChange = useCallback(
    (movieId: string, nextAction: ChatMovieAction | null) => {
      setMessages((prev) =>
        prev.map((msg) => {
          if (!msg.movies || msg.movies.length === 0) return msg;
          let changed = false;
          const updatedMovies = msg.movies.map((m) => {
            if (m.id !== movieId) return m;
            changed = true;
            return { ...m, userAction: nextAction, ...(nextAction !== "Watched" ? { sentiment: null } : {}) };
          });
          return changed ? { ...msg, movies: updatedMovies } : msg;
        })
      );
      setSelectedMovie((prev) =>
        prev && prev.id === movieId
          ? { ...prev, userAction: nextAction, ...(nextAction !== "Watched" ? { sentiment: null } : {}) }
          : prev
      );
    },
    []
  );

  const handleMovieSentimentChange = useCallback(
    (movieId: string, nextSentiment: MovieSentiment | null) => {
      setMessages((prev) =>
        prev.map((msg) => {
          if (!msg.movies || msg.movies.length === 0) return msg;
          let changed = false;
          const updatedMovies = msg.movies.map((m) => {
            if (m.id !== movieId) return m;
            changed = true;
            return { ...m, sentiment: nextSentiment };
          });
          return changed ? { ...msg, movies: updatedMovies } : msg;
        })
      );
      setSelectedMovie((prev) =>
        prev && prev.id === movieId ? { ...prev, sentiment: nextSentiment } : prev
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
    setMessages((prev) =>
      prev.map((msg) => {
        if (!msg.movies || msg.movies.length === 0) return msg;
        let changed = false;
        const updatedMovies = msg.movies.map((m) => {
          if (m.id !== movieId) return m;
          changed = true;
          return { ...m, trailer_key: key };
        });
        return changed ? { ...msg, movies: updatedMovies } : msg;
      })
    );
    setSelectedMovie((prev) =>
      prev && prev.id === movieId ? { ...prev, trailer_key: key } : prev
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

  // Escape key closes trailer modal first, then movie details modal
  useEffect(() => {
    if (!trailerModal && !selectedMovie) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (trailerModal) {
          trailerAbortRef.current?.abort();
          setTrailerModal(null);
        } else if (selectedMovie) {
          setSelectedMovie(null);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [trailerModal, selectedMovie]);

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

  const loadConversation = async (id: string, fromHistory = false) => {
    try {
      const res = await fetchWithUser(`/api/conversations/${id}`);
      if (res.ok) {
        const data = await res.json();
        setMessages(Array.isArray(data.messages) ? data.messages : []);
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
      }
    } catch (e) {
      console.error("Failed to load conversation", e);
    }
  };

  useEffect(() => {
    fetchConversations();

    // Restore active conversation if state has one on mount (e.g. forward navigation or refresh)
    if (window.history.state?.conversationId) {
      loadConversation(window.history.state.conversationId, true);
    }
  }, []);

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
        if (currentConversationIdRef.current !== null || messagesRef.current.length > 0) {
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
  }, []);

  const startNewChat = () => {
    setCurrentConversationId(null);
    setMessages([]);
    setIsSidebarOpen(false);

    if (window.history.state?.chatSidebar && window.history.state?.chatThread) {
      window.history.go(-2);
    } else if (window.history.state?.chatThread || window.history.state?.chatSidebar) {
      window.history.back();
    }
  };

  const openSidebar = () => {
    setIsSidebarOpen(true);
    window.history.pushState({ ...window.history.state, chatSidebar: true }, "");
  };

  const closeSidebar = () => {
    if (window.history.state?.chatSidebar) {
      window.history.back();
    } else {
      setIsSidebarOpen(false);
    }
  };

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
        setConversations((prev) => prev.filter((c) => c.id !== chatId));

        if (currentConversationId === chatId) {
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

  const handleSend = async () => {
    if (!input.trim() || loading) return;

    const userMsg = input.trim();
    setInput("");

    if (!currentConversationId && messages.length === 0) {
      window.history.pushState({ ...window.history.state, chatThread: true }, "");
    }

    setMessages((prev) => [...prev, { role: "user", content: userMsg }]);
    setLoading(true);

    try {
      const res = await fetchWithUser("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: userMsg, conversationId: currentConversationId }),
      });
      if (!res.ok) {
        throw new Error(`Chat failed (${res.status})`);
      }
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          role: "ai",
          content: data.response || "",
          movies: Array.isArray(data.movies) ? data.movies : [],
        },
      ]);
      if (!currentConversationId && data.conversationId) {
        setCurrentConversationId(data.conversationId);
        window.history.replaceState(
          {
            ...window.history.state,
            chatThread: true,
            conversationId: data.conversationId,
          },
          ""
        );
        fetchConversations();
      }
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          role: "ai",
          content: "Forgive me, the projector seems to have jammed. Could you try again?",
          movies: [],
        },
      ]);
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

  return (
    <div className="h-[calc(100dvh-160px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] md:h-[calc(100dvh-168px)] flex flex-col relative w-full">
      {/* Top Bar Navigation */}
      <div className="w-full flex justify-between px-6 pt-4 z-20 shrink-0 md:fixed md:top-16 md:left-0 md:w-auto md:flex-col md:gap-2 md:pt-4 md:pl-6 pointer-events-none md:[&>*]:pointer-events-auto">
        <button
          type="button"
          onClick={openSidebar}
          aria-label="Open chat history"
          className="pointer-events-auto glass-panel p-2 flex items-center gap-2 rounded-xl text-white/60 hover:text-white transition-colors cursor-pointer"
        >
          <Menu className="w-5 h-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={startNewChat}
          aria-label="Start new chat"
          className="pointer-events-auto glass-panel p-2 flex items-center gap-2 rounded-xl text-white/60 hover:text-white transition-colors cursor-pointer"
        >
          <Plus className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      <div className="w-full flex flex-col relative flex-grow overflow-hidden">
        <div
          className={`flex-grow overflow-y-auto pb-36 sm:pb-40 custom-scrollbar w-full ${
            messages.length === 0
              ? "flex flex-col items-center justify-center -mt-16 md:mt-0"
              : "pt-4"
          }`}
        >
          <h1 className="sr-only">AI Movie Assistant Chat</h1>
          <div
            className={`max-w-2xl mx-auto w-full px-6 flex flex-col ${
              messages.length === 0 ? "items-center justify-center" : "space-y-6"
            }`}
          >
            {messages.length === 0 ? (
              <div className="flex flex-col items-center text-center">
                <h1 className="text-2xl md:text-3xl font-sans font-normal text-[#c9c6c5] tracking-tight mb-2 shadow-sm drop-shadow">
                  What are we watching today?
                </h1>
              </div>
            ) : (
              <>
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
                          ? "max-w-[85%] md:max-w-[75%] bg-[#2b2a2a] text-white rounded-2xl rounded-br-sm shadow-xl px-4 py-2"
                          : "w-full max-w-full md:max-w-[95%] glass-panel text-[#e5e2e1] rounded-2xl rounded-bl-sm border-white/10 p-4"
                      }`}
                    >
                      <MessageContent content={msg.content} />
                    </div>

                    {msg.role === "ai" && msg.movies && msg.movies.length > 0 && (
                      <div className="mt-3 w-full max-w-full md:max-w-[95%]">
                        <ChatMovieCards
                          movies={msg.movies}
                          onActionChange={handleMovieActionChange}
                          onSelectMovie={setSelectedMovie}
                          onWatchTrailer={handleWatchTrailer}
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
                    <div className="glass-panel p-4 rounded-2xl rounded-bl-sm border-white/10 flex gap-2">
                      <span
                        className="w-2 h-2 bg-[#c9c6c5] rounded-full animate-bounce"
                        style={{ animationDelay: "0ms" }}
                      />
                      <span
                        className="w-2 h-2 bg-[#c9c6c5] rounded-full animate-bounce"
                        style={{ animationDelay: "150ms" }}
                      />
                      <span
                        className="w-2 h-2 bg-[#c9c6c5] rounded-full animate-bounce"
                        style={{ animationDelay: "300ms" }}
                      />
                    </div>
                  </motion.div>
                )}
              </>
            )}
            <div ref={chatEndRef} className="h-4 shrink-0" />
          </div>
        </div>

        {/* Floating Input */}
        <div className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] md:bottom-[6.5rem] left-0 w-full px-4 sm:px-6 flex justify-center z-40">
          <div className="w-full max-w-2xl relative">
            <div className="bg-[#1a1a1a]/80 backdrop-blur-3xl rounded-full p-1.5 pl-4 flex items-center border border-white/10 focus-within:border-white/30 focus-within:bg-[#2b2a2a]/90 transition-all shadow-2xl">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                className="flex-grow bg-transparent border-none text-white placeholder:text-white/40 focus:ring-0 px-2 h-10 outline-none text-base"
                placeholder="Ask WatchIt"
                type="text"
              />
              <button
                type="button"
                onClick={handleSend}
                disabled={!input.trim() || loading}
                aria-label="Send message"
                className={`p-2 rounded-full w-10 h-10 flex items-center justify-center mr-0.5 transition-all cursor-pointer ${
                  input.trim() && !loading
                    ? "bg-white text-black hover:bg-gray-200 shadow-lg"
                    : "bg-[#2b2a2a] text-white/30 cursor-not-allowed"
                }`}
              >
                <ArrowUp className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Sidebar for Chat History */}
        <AnimatePresence>
          {isSidebarOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={closeSidebar}
                className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60]"
              />
              <motion.div
                initial={{ x: "-100%" }}
                animate={{ x: 0 }}
                exit={{ x: "-100%" }}
                transition={{ type: "spring", damping: 25, stiffness: 200 }}
                className="fixed top-0 left-0 w-72 h-full bg-[#111111] border-r border-white/5 z-[65] shadow-2xl flex flex-col p-4"
              >
                <div className="flex items-center mb-6 shrink-0 pt-2">
                  <button
                    type="button"
                    onClick={closeSidebar}
                    aria-label="Close chat history"
                    className="p-2 text-white/60 hover:text-white hover:bg-white/10 rounded-full transition-colors cursor-pointer"
                  >
                    <Menu className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={startNewChat}
                  className="flex shrink-0 items-center gap-3 w-fit text-left px-4 py-2.5 rounded-full bg-[#222] hover:bg-[#333] text-white text-sm font-medium mb-8 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" /> New chat
                </button>

                <div className="flex-1 overflow-y-auto space-y-1 custom-scrollbar pb-[calc(5rem+env(safe-area-inset-bottom))]">
                  <div className="text-xs font-semibold text-white/40 mb-3 px-4">Recent</div>
                  {conversations.map((c) => (
                    <div
                      key={c.id}
                      className={`group w-full px-3 py-1.5 rounded-full flex items-center justify-between transition-colors ${
                        c.id === currentConversationId
                          ? "bg-[#2b2a2a] text-white"
                          : "text-white/70 hover:bg-white/5 hover:text-white"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => loadConversation(c.id)}
                        className="flex-1 min-w-0 flex items-center gap-3 text-left py-1 pl-1 cursor-pointer"
                      >
                        <MessageSquare className="w-4 h-4 shrink-0 opacity-70" aria-hidden="true" />
                        <span className="text-sm font-normal truncate">{c.title}</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteChat(e, c.id)}
                        title="Delete chat"
                        aria-label={`Delete chat: ${c.title}`}
                        className="p-1.5 rounded-full opacity-60 sm:opacity-0 group-hover:opacity-100 hover:bg-white/10 hover:text-red-400 text-white/40 transition-all shrink-0 ml-1 cursor-pointer focus:opacity-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  {conversations.length === 0 && (
                    <p className="text-sm text-white/40 px-4 mt-2">No recent chats.</p>
                  )}
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {/* Full Movie Details Modal */}
        <AnimatePresence>
          {selectedMovie && (
            <div
              className="fixed inset-0 z-[105] flex items-center justify-center p-4"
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
                className="absolute inset-0 bg-black/75 backdrop-blur-sm"
              />
              <motion.div
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.98 }}
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
                onClick={(e) => e.stopPropagation()}
                className="relative z-10 max-w-xl w-full bg-[#141313] border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[84dvh] overscroll-contain"
              >
                <button
                  type="button"
                  onClick={() => setSelectedMovie(null)}
                  aria-label="Close movie details"
                  className="absolute top-3.5 right-3.5 z-20 p-1.5 rounded-full text-white/45 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>

                <div className="p-5 overflow-y-auto flex-1 custom-scrollbar space-y-5">
                  {/* Hero Poster + Metadata */}
                  <div className="flex gap-4 pr-7">
                    <div className="w-24 sm:w-28 aspect-[2/3] rounded-[12px] overflow-hidden bg-white/[0.04] border border-white/10 shrink-0 flex items-center justify-center shadow-lg">
                      {selectedPosterSrc ? (
                        <img
                          src={selectedPosterSrc}
                          alt={`Poster for ${selectedMovie.title}`}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Film className="w-6 h-6 text-white/25" aria-hidden="true" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col">
                      <h2 className="text-lg sm:text-xl font-display font-semibold text-white leading-snug">
                        {selectedMovie.title}
                      </h2>

                      <div className="flex flex-wrap items-center gap-1.5 mt-2 text-xs text-white/55">
                        {isTvMedia(selectedMovie) && (
                          <span className="text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 text-white/70">
                            TV
                          </span>
                        )}
                        {selectedMovie.year > 0 && (
                          <span className="px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-white/10">
                            {selectedMovie.year}
                          </span>
                        )}
                        {resolvedDetailDuration && (
                          <span className="px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-white/10">
                            {resolvedDetailDuration}
                          </span>
                        )}
                        {selectedMovie.rating > 0 && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-[#F5C518]/25 bg-[#F5C518]/[0.08] text-[#F5C518] font-medium">
                            <Star
                              className="w-3 h-3 text-[#F5C518] fill-[#F5C518]"
                              aria-hidden="true"
                            />
                            {selectedMovie.rating.toFixed(1)}
                          </span>
                        )}
                      </div>

                      {selectedMovie.genre && selectedMovie.genre !== "Unknown" && (
                        <p className="text-xs text-white/40 mt-2 truncate">
                          {selectedMovie.genre}
                        </p>
                      )}

                      {/* Trailer + IMDb Actions */}
                      <div className="flex flex-wrap items-center gap-2 mt-auto pt-3">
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
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-white text-black hover:bg-white/90 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                          >
                            <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                            Watch Trailer
                          </button>
                        ) : isDetailTrailerLoading ? (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-white/[0.04] text-white/40 border border-white/10">
                            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                            Trailer
                          </span>
                        ) : null}

                        {resolvedDetailImdbId && (
                          <a
                            href={`https://www.imdb.com/title/${resolvedDetailImdbId}/`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs bg-[#F5C518]/15 text-[#F5C518] border border-[#F5C518]/30 hover:bg-[#F5C518] hover:text-black font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                          >
                            IMDb
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Watchlist / Watched / Not Watched */}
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
                    />
                  )}

                  {/* Synopsis */}
                  <div>
                    <h3 className="text-[11px] font-medium uppercase tracking-widest text-white/40 mb-2">
                      Synopsis
                    </h3>
                    <p className="text-sm text-white/75 leading-relaxed">
                      {resolvedDetailSynopsis}
                    </p>
                  </div>

                  {/* Cast */}
                  {detailExtra.cast && detailExtra.cast.length > 0 && (
                    <div>
                      <h3 className="text-[11px] font-medium uppercase tracking-widest text-white/40 mb-1.5">
                        Starring
                      </h3>
                      <p className="text-xs text-white/60 leading-relaxed">
                        {detailExtra.cast.join(" · ")}
                      </p>
                    </div>
                  )}

                  {/* Streaming Providers */}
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
              className="fixed inset-0 z-[130] flex items-center justify-center p-4 sm:p-6 bg-black/90 backdrop-blur-md"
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
