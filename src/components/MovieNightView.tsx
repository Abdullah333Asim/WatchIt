import {
  useState,
  useEffect,
  useRef,
  useCallback,
  useId,
  memo,
  type PointerEvent,
  type SyntheticEvent,
} from "react";
import {
  motion,
  useMotionValue,
  useTransform,
  useAnimation,
  useReducedMotion,
} from "motion/react";
import {
  ArrowLeft,
  Copy,
  Check,
  Share2,
  X,
  Info,
  Star,
  Play,
  ExternalLink,
  Bookmark,
  Film,
  Loader2,
} from "lucide-react";
import { fetchWithUser, enqueueSwipeMutation, setLastSwipeOutcome } from "../lib/api";
import { isTvMedia, getMediaType, getTmdbWebUrl } from "../lib/media";
import { usePageMeta, usePageMetaOverride } from "../hooks/usePageMeta";
import WatchProviders from "./WatchProviders";
import MovieNightIcon from "./MovieNightIcon";
import {
  copyTextToClipboard,
  getInitial,
  getMobilePosterUrl,
  sanitizeRoomCode,
  type RoomMatch,
  type RoomMovie,
  type RoomParticipant,
  type RoomStatePayload,
  type RoomVoteResponse,
} from "../lib/movieNight";

const SWIPE_EXIT_EASE = [0.22, 1, 0.36, 1] as const;
const POLL_INTERVAL_MS = 2500;

function isPointerOutsideDialog(
  e: PointerEvent<HTMLDialogElement>,
  dialog: HTMLDialogElement
): boolean {
  const rect = dialog.getBoundingClientRect();
  return (
    e.clientX < rect.left ||
    e.clientX > rect.right ||
    e.clientY < rect.top ||
    e.clientY > rect.bottom
  );
}

function useNativeDialogSync(isOpen: boolean, onClose: () => void) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const isOpenRef = useRef(isOpen);
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      dialog.removeAttribute("data-closing");
      if (!dialog.open) {
        dialog.showModal();
      }
      return;
    }
    if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const onCancel = (e: SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    onClose();
  };

  const onDialogClose = () => {
    if (isOpenRef.current) {
      onClose();
    }
  };

  const onPointerDown = (e: PointerEvent<HTMLDialogElement>) => {
    if (typeof HTMLDialogElement !== "undefined" && "closedBy" in HTMLDialogElement.prototype) {
      return;
    }
    const dialog = dialogRef.current;
    if (!dialog) return;
    pressedOutsideRef.current = isPointerOutsideDialog(e, dialog);
  };

  const onPointerUp = (e: PointerEvent<HTMLDialogElement>) => {
    if (typeof HTMLDialogElement !== "undefined" && "closedBy" in HTMLDialogElement.prototype) {
      return;
    }
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (pressedOutsideRef.current && isPointerOutsideDialog(e, dialog)) {
      onClose();
    }
    pressedOutsideRef.current = false;
  };

  return { dialogRef, onCancel, onDialogClose, onPointerDown, onPointerUp };
}

function ParticipantAvatar({
  participant,
  ringClass = "ring-[#0c0b0b]",
}: {
  participant: RoomParticipant;
  ringClass?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (participant.avatarUrl && !imgFailed) {
    return (
      <img
        src={participant.avatarUrl}
        alt={participant.name}
        title={participant.name}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`w-7 h-7 rounded-full object-cover bg-[#201f1f] ring-2 ${ringClass} shrink-0`}
      />
    );
  }

  return (
    <span
      title={participant.name}
      aria-label={participant.name}
      className={`w-7 h-7 rounded-full bg-[#242323] border border-white/15 text-[11px] font-semibold text-white/85 flex items-center justify-center ring-2 ${ringClass} shrink-0`}
    >
      {getInitial(participant.name)}
    </span>
  );
}

interface MovieNightViewProps {
  code: string;
  initialState?: RoomStatePayload | null;
  onLeave: () => void;
}

export default function MovieNightView({
  code,
  initialState = null,
  onLeave,
}: MovieNightViewProps) {
  const normalizedCode = sanitizeRoomCode(code);
  const hasMatchingInitial =
    Boolean(initialState) &&
    sanitizeRoomCode(initialState?.room?.code || "") === normalizedCode &&
    Array.isArray(initialState?.deck);

  const [roomMeta, setRoomMeta] = useState(
    hasMatchingInitial ? initialState!.room : null
  );
  const [deck, setDeck] = useState<RoomMovie[]>(
    hasMatchingInitial && initialState?.deck ? initialState.deck : []
  );
  const [participants, setParticipants] = useState<RoomParticipant[]>(
    hasMatchingInitial ? initialState!.participants : []
  );
  const [myVotes, setMyVotes] = useState<Record<string, "yes" | "no">>(
    hasMatchingInitial ? initialState!.myVotes : {}
  );
  const [matches, setMatches] = useState<RoomMatch[]>(
    hasMatchingInitial ? initialState!.matches : []
  );
  const [voteCounts, setVoteCounts] = useState<Record<string, number>>(
    hasMatchingInitial && initialState?.voteCounts ? initialState.voteCounts : {}
  );

  const [loading, setLoading] = useState<boolean>(!hasMatchingInitial);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<boolean>(false);

  // Copy / share feedback
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [copyAnnouncement, setCopyAnnouncement] = useState<string>("");
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCopyAnnouncementRef = useRef<string>("");

  // Swipe deck state
  const [pendingVote, setPendingVote] = useState<{
    movieId: string;
    vote: "yes" | "no";
  } | null>(null);
  const isSwipingRef = useRef<boolean>(false);
  const preloadedPostersRef = useRef<Set<string>>(new Set());

  // Match celebration queue & seen-match deduplication
  const seenMatchIdsRef = useRef<Set<string>>(
    new Set(hasMatchingInitial ? initialState!.matches.map((m) => m.movieId) : [])
  );
  const [celebrationQueue, setCelebrationQueue] = useState<RoomMatch[]>([]);
  const activeCelebration = celebrationQueue[0] ?? null;

  // Modals: Matches drawer/modal, Unified Details modal, Trailer modal
  const [isMatchesOpen, setIsMatchesOpen] = useState<boolean>(false);
  const [selectedMovie, setSelectedMovie] = useState<RoomMovie | null>(null);
  const [savedWatchlistIds, setSavedWatchlistIds] = useState<Record<string, boolean>>({});
  const [savingWatchlistIds, setSavingWatchlistIds] = useState<Record<string, boolean>>({});

  // Details & trailer lazy hydration
  const [detailTrailerKey, setDetailTrailerKey] = useState<string | null>(null);
  const [isDetailTrailerLoading, setIsDetailTrailerLoading] = useState<boolean>(false);
  const [detailExtra, setDetailExtra] = useState<{
    cast?: string[];
    duration?: string;
    synopsis?: string;
    imdb_id?: string | null;
  }>({});
  const [isCastLoading, setIsCastLoading] = useState<boolean>(false);

  // Celebration trailer fetch state & shared active trailer modal
  const [celebrationTrailerLoading, setCelebrationTrailerLoading] = useState<boolean>(false);
  const [celebrationTrailerNotice, setCelebrationTrailerNotice] = useState<string | null>(null);
  const [activeTrailer, setActiveTrailer] = useState<{ key: string; title: string } | null>(null);

  const deckRef = useRef<RoomMovie[]>(deck);
  useEffect(() => {
    deckRef.current = deck;
  }, [deck]);

  const idPrefix = useId();
  const celebrationTitleId = `${idPrefix}-match-title`;
  const matchesTitleId = `${idPrefix}-matches-title`;
  const detailsTitleId = `${idPrefix}-details-title`;
  const trailerTitleId = `${idPrefix}-trailer-title`;

  // Page meta: clean title with no em-dash
  usePageMeta(
    "Movie Night | WatchIt",
    "Swipe movies and TV shows together in a shared WatchIt Movie Night room and get instant match alerts."
  );
  usePageMetaOverride(
    selectedMovie?.title ? `${selectedMovie.title} | WatchIt` : null,
    selectedMovie?.title
      ? ((selectedMovie.synopsis && selectedMovie.synopsis !== "No synopsis available."
          ? selectedMovie.synopsis
          : null) || `Explore details, cast, streaming options, and trailer for ${selectedMovie.title} on WatchIt.`)
      : null
  );

  // Merge incoming matches & enqueue celebration once per unseen match
  const ingestMatches = useCallback(
    (incomingMatches: RoomMatch[], triggerCelebration: boolean) => {
      const normalizedList = Array.isArray(incomingMatches) ? incomingMatches : [];
      setMatches(normalizedList);

      const newlyMatched: RoomMatch[] = [];
      for (const m of normalizedList) {
        if (!m?.movieId) continue;
        if (!seenMatchIdsRef.current.has(m.movieId)) {
          seenMatchIdsRef.current.add(m.movieId);
          if (triggerCelebration) {
            newlyMatched.push(m);
          }
        }
      }

      if (newlyMatched.length > 0) {
        setCelebrationQueue((prev) => {
          const existingIds = new Set(prev.map((item) => item.movieId));
          const toAppend = newlyMatched.filter((item) => !existingIds.has(item.movieId));
          return toAppend.length > 0 ? [...prev, ...toAppend] : prev;
        });
      }
    },
    []
  );

  // Initial room join when arriving via direct link (/room/:code) or reload
  useEffect(() => {
    if (hasMatchingInitial) {
      setLoading(false);
      setRoomError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setRoomError(null);
    seenMatchIdsRef.current = new Set();
    setCelebrationQueue([]);

    const joinRoom = async () => {
      try {
        let res = await fetchWithUser(
          `/api/rooms/${encodeURIComponent(normalizedCode)}/join`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
          }
        );
        if (res.status === 503 && !controller.signal.aborted) {
          await new Promise((resolve) => setTimeout(resolve, 750));
          res = await fetchWithUser(
            `/api/rooms/${encodeURIComponent(normalizedCode)}/join`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: controller.signal,
            }
          );
        }
        if (controller.signal.aborted) return;

        const data = await res.json().catch(() => ({}));
        if (res.status === 404) {
          setRoomError(data?.error || "This Movie Night room was not found or has already ended.");
          setLoading(false);
          return;
        }
        if (!res.ok) {
          throw new Error(data?.error || "Unable to join room right now.");
        }

        const payload = data as RoomStatePayload;
        setRoomMeta(payload.room);
        setDeck(Array.isArray(payload.deck) ? payload.deck : []);
        setParticipants(Array.isArray(payload.participants) ? payload.participants : []);
        setMyVotes(payload.myVotes && typeof payload.myVotes === "object" ? payload.myVotes : {});
        setVoteCounts(
          payload.voteCounts && typeof payload.voteCounts === "object" ? payload.voteCounts : {}
        );
        // Seed seenMatchIds with pre-existing matches so opening an existing room doesn't re-alert old matches
        ingestMatches(Array.isArray(payload.matches) ? payload.matches : [], false);
        setLoading(false);
      } catch (err: any) {
        if (controller.signal.aborted || err?.name === "AbortError") return;
        console.error("Failed to join Movie Night room:", err);
        setRoomError(err?.message || "Could not connect to this room right now.");
        setLoading(false);
      }
    };

    void joinRoom();

    return () => controller.abort();
  }, [normalizedCode, hasMatchingInitial, ingestMatches]);

  // Visibility-aware compact live sync polling every 2.5s
  useEffect(() => {
    if (loading || roomError || !roomMeta) return;

    let stopped = false;
    let inFlight = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let activeController: AbortController | null = null;

    const scheduleNext = () => {
      if (stopped || document.hidden) return;
      timerId = setTimeout(() => {
        void pollOnce();
      }, POLL_INTERVAL_MS);
    };

    const pollOnce = async () => {
      if (stopped || document.hidden || inFlight) return;
      inFlight = true;
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;

      try {
        const res = await fetchWithUser(
          `/api/rooms/${encodeURIComponent(normalizedCode)}/state?compact=1`,
          { signal: controller.signal }
        );
        if (stopped || controller.signal.aborted) return;

        if (res.status === 404) {
          setRoomError("This Movie Night room has ended.");
          stopped = true;
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as RoomStatePayload;
          if (stopped || controller.signal.aborted) return;

          if (data.room) setRoomMeta(data.room);
          if (Array.isArray(data.participants)) setParticipants(data.participants);
          if (data.voteCounts && typeof data.voteCounts === "object") {
            setVoteCounts(data.voteCounts);
          }
          if (data.myVotes && typeof data.myVotes === "object") {
            setMyVotes((prev) => ({ ...data.myVotes, ...prev }));
          }
          if (Array.isArray(data.matches)) {
            ingestMatches(data.matches, true);
          }
        }
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          console.error("Room sync poll error:", err);
        }
      } finally {
        inFlight = false;
        scheduleNext();
      }
    };

    const handleVisibilityChange = () => {
      if (timerId) {
        clearTimeout(timerId);
        timerId = null;
      }
      if (!document.hidden && !stopped) {
        void pollOnce();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    scheduleNext();

    return () => {
      stopped = true;
      if (timerId) clearTimeout(timerId);
      activeController?.abort();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [normalizedCode, loading, roomError, roomMeta?.code, ingestMatches]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Reset transient celebration trailer notice when celebration card changes
  useEffect(() => {
    setCelebrationTrailerLoading(false);
    setCelebrationTrailerNotice(null);
  }, [activeCelebration?.movieId]);

  // Fetch trailer & credits when inspecting a movie in the Unified Details Modal
  useEffect(() => {
    if (!selectedMovie) {
      setDetailTrailerKey(null);
      setIsDetailTrailerLoading(false);
      setDetailExtra({});
      setIsCastLoading(false);
      return;
    }

    const controller = new AbortController();
    const movieId = selectedMovie.id;
    const existingTrailer = selectedMovie.trailer_key;

    if (existingTrailer) {
      setDetailTrailerKey(existingTrailer);
      setIsDetailTrailerLoading(false);
    } else {
      setDetailTrailerKey(null);
      setIsDetailTrailerLoading(true);
      fetchWithUser(`/api/movies/${encodeURIComponent(movieId)}/trailer`, {
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : { trailer_key: null }))
        .then((data) => {
          if (!controller.signal.aborted) {
            setDetailTrailerKey(data?.trailer_key || null);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setDetailTrailerKey(null);
        })
        .finally(() => {
          if (!controller.signal.aborted) setIsDetailTrailerLoading(false);
        });
    }

    setDetailExtra({});
    setIsCastLoading(true);
    fetchWithUser(`/api/movies/${encodeURIComponent(movieId)}/credits`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (controller.signal.aborted || !data) return;
        setDetailExtra({
          cast: Array.isArray(data.cast) ? data.cast : [],
          duration: data.duration || undefined,
          synopsis:
            data.synopsis && data.synopsis !== "No synopsis available."
              ? data.synopsis
              : undefined,
          imdb_id: data.imdb_id || null,
        });
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setIsCastLoading(false);
      });

    return () => controller.abort();
  }, [selectedMovie?.id]);

  // Compute remaining unvoted deck items & cap visible stack to 2 cards for 60fps mobile
  const remainingMovies = deck.filter((m) => !myVotes[m.id]);
  const stackMovies = remainingMovies.slice(0, 2);
  const topMovie = stackMovies[0] ?? null;
  const votedCount = deck.length - remainingMovies.length;
  const hasAnyModalOpen = Boolean(
    activeCelebration || isMatchesOpen || selectedMovie || activeTrailer
  );

  // Preload next 2 upcoming w500 posters
  useEffect(() => {
    const upcoming = remainingMovies.slice(1, 3);
    if (preloadedPostersRef.current.size > 40) {
      preloadedPostersRef.current.clear();
    }
    for (const item of upcoming) {
      const url = getMobilePosterUrl(item?.poster_url);
      if (!url || preloadedPostersRef.current.has(url)) continue;
      preloadedPostersRef.current.add(url);
      const img = new Image();
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.src = url;
      img.decode?.().catch(() => {});
    }
  }, [remainingMovies]);

  const handleCopyInvite = async () => {
    const inviteUrl = `${window.location.origin}/room/${normalizedCode}`;
    const ok = await copyTextToClipboard(inviteUrl);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);

    let msg = ok ? "Copied" : "Copy failed";
    if (msg === lastCopyAnnouncementRef.current) {
      msg += "\u00A0";
    }
    lastCopyAnnouncementRef.current = msg;
    setCopyAnnouncement("");
    requestAnimationFrame(() => setCopyAnnouncement(msg));

    setCopyState(ok ? "copied" : "failed");
    copyTimerRef.current = setTimeout(() => {
      setCopyState("idle");
      setCopyAnnouncement("");
      copyTimerRef.current = null;
    }, 2000);
  };

  const canNativeShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  const handleNativeShare = async () => {
    if (!canNativeShare) return;
    const inviteUrl = `${window.location.origin}/room/${normalizedCode}`;
    try {
      await navigator.share({
        title: "WatchIt Movie Night",
        text: `Join my WatchIt Movie Night room (${normalizedCode}) to swipe and match on what to watch.`,
        url: inviteUrl,
      });
    } catch {
      // User dismissed native share sheet
    }
  };

  const handleLeaveRoom = async () => {
    if (leaving) return;
    setLeaving(true);
    try {
      await fetchWithUser(`/api/rooms/${encodeURIComponent(normalizedCode)}/leave`, {
        method: "POST",
      });
    } catch (err) {
      console.error("Leave room request error:", err);
    } finally {
      setLeaving(false);
      onLeave();
    }
  };

  const handleVote = useCallback(
    (movie: RoomMovie, vote: "yes" | "no") => {
      setPendingVote(null);
      setMyVotes((prev) => ({ ...prev, [movie.id]: vote }));

      const sendVote = () =>
        fetchWithUser(`/api/rooms/${encodeURIComponent(normalizedCode)}/vote`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ movieId: movie.id, vote }),
        });

      void (async () => {
        try {
          let res = await sendVote();
          if (res.status === 503) {
            await new Promise((resolve) => setTimeout(resolve, 750));
            res = await sendVote();
          }
          if (!res.ok) return;
          const data = (await res.json()) as RoomVoteResponse;
          if (data.voteCounts && typeof data.voteCounts === "object") {
            setVoteCounts(data.voteCounts);
          }
          if (Array.isArray(data.matches)) {
            ingestMatches(data.matches, true);
          }
        } catch (err) {
          console.error("Failed to cast room vote:", err);
        }
      })();
    },
    [normalizedCode, ingestMatches]
  );

  const triggerButtonVote = useCallback(
    (vote: "yes" | "no") => {
      if (!topMovie || isSwipingRef.current || hasAnyModalOpen) return;
      setPendingVote({ movieId: topMovie.id, vote });
    },
    [topMovie, hasAnyModalOpen]
  );

  const handleSwipeStateChange = useCallback((swiping: boolean) => {
    isSwipingRef.current = swiping;
  }, []);

  const handleSaveToWatchlist = useCallback((movie: RoomMovie) => {
    if (!movie?.id) return;
    setSavingWatchlistIds((prev) => ({ ...prev, [movie.id]: true }));
    setSavedWatchlistIds((prev) => ({ ...prev, [movie.id]: true }));

    const movieFallback = {
      id: movie.id,
      title: movie.title,
      year: movie.year,
      genre: movie.genre,
      duration: movie.duration,
      synopsis: movie.synopsis,
      overview: movie.overview || movie.synopsis,
      poster_url: movie.poster_url ?? null,
      rating: movie.rating,
      imdb_id: movie.imdb_id ?? null,
      trailer_key: movie.trailer_key ?? null,
      media_type: getMediaType(movie),
    };

    void enqueueSwipeMutation(movie.id, async () => {
      const sendSave = () =>
        fetchWithUser("/api/swipe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            movieId: movie.id,
            action: "Watchlist",
            movie: movieFallback,
          }),
        });

      try {
        let res = await sendSave();
        if (res.status === 503) {
          await new Promise((resolve) => setTimeout(resolve, 800));
          res = await sendSave();
        }
        setLastSwipeOutcome(movie.id, { action: "Watchlist", ok: res.ok });
        if (res.ok) {
          window.dispatchEvent(
            new CustomEvent("watchit:swipe-saved", {
              detail: { movieId: movie.id, action: "Watchlist" },
            })
          );
        } else {
          setSavedWatchlistIds((prev) => ({ ...prev, [movie.id]: false }));
        }
      } catch (err) {
        console.error("Failed to save matched title to Watchlist:", err);
        setLastSwipeOutcome(movie.id, { action: "Watchlist", ok: false });
        setSavedWatchlistIds((prev) => ({ ...prev, [movie.id]: false }));
      } finally {
        setSavingWatchlistIds((prev) => ({ ...prev, [movie.id]: false }));
      }
    });
  }, []);

  const handleOpenCelebrationTrailer = async (movie: RoomMovie) => {
    if (celebrationTrailerLoading) return;
    setCelebrationTrailerNotice(null);
    if (movie.trailer_key) {
      setActiveTrailer({ key: movie.trailer_key, title: movie.title });
      return;
    }
    setCelebrationTrailerLoading(true);
    try {
      const res = await fetchWithUser(`/api/movies/${encodeURIComponent(movie.id)}/trailer`);
      const data = res.ok ? await res.json() : { trailer_key: null };
      if (data?.trailer_key) {
        setActiveTrailer({ key: data.trailer_key, title: movie.title });
      } else {
        setCelebrationTrailerNotice("Trailer unavailable for this title.");
      }
    } catch {
      setCelebrationTrailerNotice("Could not load trailer right now.");
    } finally {
      setCelebrationTrailerLoading(false);
    }
  };

  const dismissCelebration = useCallback(() => {
    setCelebrationQueue((prev) => prev.slice(1));
  }, []);

  const closeMatchesModal = useCallback(() => setIsMatchesOpen(false), []);
  const closeDetailsModal = useCallback(() => setSelectedMovie(null), []);
  const closeTrailerModal = useCallback(() => setActiveTrailer(null), []);

  const celebrationDialog = useNativeDialogSync(Boolean(activeCelebration), dismissCelebration);
  const matchesDialog = useNativeDialogSync(isMatchesOpen, closeMatchesModal);
  const detailsDialog = useNativeDialogSync(Boolean(selectedMovie), closeDetailsModal);
  const trailerDialog = useNativeDialogSync(Boolean(activeTrailer), closeTrailerModal);

  const participantById = new Map<string, RoomParticipant>(
    participants.map((p) => [p.id, p])
  );

  const participantNamesLabel = (() => {
    if (participants.length === 0) return "";
    if (participants.length <= 3) {
      return participants.map((p) => p.name).join(", ");
    }
    return `${participants[0].name}, ${participants[1].name} +${participants.length - 2}`;
  })();

  const othersStillSwiping =
    participants.length >= 2 &&
    participants.some((p) => (voteCounts[p.id] ?? 0) < deck.length);

  const displayCode = roomMeta?.code || normalizedCode;

  return (
    <div className="relative min-h-[100dvh] bg-[#0c0b0b] text-[#e5e2e1] font-sans selection:bg-white/10 flex flex-col">
      {/* Subtle Warm Cinema Spotlight behind Room View */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            "radial-gradient(ellipse at 50% 0%, rgba(245, 197, 24, 0.08), rgba(229, 9, 20, 0.03) 45%, transparent 75%)",
        }}
      />

      {/* Clean Room Header (zero backdrop-blur for 60fps mobile) */}
      <header className="sticky top-0 z-30 w-full bg-[#0c0b0b] border-b border-white/10 pt-[env(safe-area-inset-top)]">
        <div className="max-w-lg mx-auto px-4 h-16 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          {/* Left: Leave */}
          <div className="flex items-center justify-start">
            <button
              type="button"
              onClick={handleLeaveRoom}
              disabled={leaving}
              aria-label="Leave Movie Night room"
              className="h-9 px-2.5 sm:px-3 rounded-[10px] bg-[#141313] hover:bg-white/10 border border-white/10 text-white/80 hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{leaving ? "Leaving..." : "Leave"}</span>
            </button>
          </div>

          {/* Center: Cinema Ticket Stub Room Code Pill + optional Native Share */}
          <div className="flex items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyInvite}
              title="Copy invite link"
              className="h-9 px-3 rounded-[10px] bg-[#141313] hover:bg-white/[0.08] border border-dashed border-white/20 text-white font-mono font-bold tracking-widest inline-flex items-center gap-2 transition-colors cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
            >
              {copyState === "copied" ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#F5C518] shrink-0" aria-hidden="true" />
                  <span className="font-sans text-xs font-semibold tracking-wide text-white">Copied</span>
                </>
              ) : (
                <>
                  <MovieNightIcon className="w-3.5 h-3.5 text-[#F5C518] shrink-0" />
                  <span className="text-xs sm:text-sm">
                    {displayCode}
                  </span>
                  <Copy className="w-3.5 h-3.5 text-white/50 shrink-0" aria-hidden="true" />
                </>
              )}
            </button>
            <span className="sr-only" role="status" aria-live="polite">
              {copyAnnouncement}
            </span>

            {canNativeShare && (
              <button
                type="button"
                onClick={handleNativeShare}
                aria-label="Share room invite link"
                title="Share invite link"
                className="h-9 w-9 rounded-[10px] bg-[#141313] hover:bg-white/10 border border-white/10 text-white/75 hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
              >
                <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Right: Matches Pill (Solid cinema gold when > 0, neutral when 0) */}
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => setIsMatchesOpen(true)}
              aria-label={`View matches (${matches.length})`}
              className={`h-9 px-2.5 sm:px-3 rounded-[10px] border text-xs inline-flex items-center gap-2 transition-colors cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                matches.length > 0
                  ? "bg-[#F5C518] hover:bg-[#e5b614] border-transparent text-black font-bold"
                  : "bg-[#141313] hover:bg-white/10 border-white/10 text-white/80 hover:text-white font-medium"
              }`}
            >
              <span className="hidden sm:inline">Matches</span>
              <span
                className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center tabular-nums ${
                  matches.length > 0
                    ? "bg-black/15 text-black"
                    : "bg-white/10 text-white/60"
                }`}
              >
                {matches.length}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Room Canvas */}
      <main className="relative z-10 flex-1 flex flex-col max-w-md w-full mx-auto px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <h1 className="sr-only">Movie Night Room {displayCode}</h1>

        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-16">
            <div className="w-10 h-10 border-4 border-white/10 border-t-[#F5C518] rounded-full animate-spin mb-3" />
            <p className="text-xs font-medium text-white/50">
              Joining room {displayCode}...
            </p>
          </div>
        ) : roomError ? (
          <div className="flex-1 flex items-center justify-center py-12">
            <div className="w-full max-w-sm rounded-[16px] bg-[#141313] border border-white/10 p-6 text-center space-y-4">
              <div className="w-11 h-11 rounded-[12px] bg-white/[0.06] border border-white/10 text-[#F5C518] flex items-center justify-center mx-auto">
                <MovieNightIcon className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-display font-semibold text-white">
                  Room unavailable
                </h2>
                <p className="text-sm text-white/55 mt-1.5 leading-relaxed">
                  {roomError}
                </p>
              </div>
              <button
                type="button"
                onClick={onLeave}
                className="w-full h-10 rounded-[10px] bg-[#F5C518] hover:bg-[#e5b614] text-black font-bold text-sm transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
              >
                Back to WatchIt
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Live Participant Strip */}
            <div className="shrink-0 space-y-2 mb-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex items-center -space-x-2 shrink-0">
                    {participants.slice(0, 5).map((p) => (
                      <ParticipantAvatar key={p.id} participant={p} />
                    ))}
                    {participants.length > 5 && (
                      <span className="w-7 h-7 rounded-full bg-[#242323] border border-white/15 text-[10px] font-semibold text-white/80 flex items-center justify-center ring-2 ring-[#0c0b0b]">
                        +{participants.length - 5}
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-medium text-white/70 truncate">
                    {participantNamesLabel}
                  </span>
                </div>

                {deck.length > 0 && (
                  <span className="text-[11px] font-medium text-white/40 tabular-nums shrink-0">
                    {Math.min(votedCount + (remainingMovies.length > 0 ? 1 : 0), deck.length)} /{" "}
                    {deck.length}
                  </span>
                )}
              </div>

              {participants.length < 2 && (
                <div className="rounded-[12px] bg-[#141313] border border-white/10 px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-white/65">
                  <span className="leading-snug">
                    Share code{" "}
                    <span className="font-mono font-bold text-white tracking-wider">
                      {displayCode}
                    </span>{" "}
                    with friends — you can start swiping while they join
                  </span>
                </div>
              )}
            </div>

            {/* 60fps 2-Card Swipe Deck OR Completion Card */}
            {remainingMovies.length === 0 ? (
              <div className="flex-1 flex items-center justify-center py-6">
                <div className="w-full max-w-sm rounded-[16px] bg-[#141313] border border-white/10 p-6 text-center space-y-4">
                  <div className="w-11 h-11 rounded-[12px] bg-white/[0.06] border border-white/10 text-white flex items-center justify-center mx-auto">
                    <Check className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-xl font-display font-semibold text-white">
                      You've voted on every title
                    </h2>
                    <p className="text-sm text-white/55 mt-1.5 leading-relaxed">
                      {participants.length < 2
                        ? `Share code ${displayCode} with friends so they can swipe the same deck. Matches will appear automatically.`
                        : othersStillSwiping
                        ? "Friends are still swiping. New matches will pop up automatically as votes come in."
                        : matches.length > 0
                        ? `Everyone has finished voting. You matched on ${matches.length} ${
                            matches.length === 1 ? "title" : "titles"
                          }.`
                        : "Everyone has finished voting on this deck."}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setIsMatchesOpen(true)}
                      className="w-full h-10 rounded-[10px] bg-[#F5C518] hover:bg-[#e5b614] text-black font-bold text-sm transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                    >
                      View Matches ({matches.length})
                    </button>
                    <button
                      type="button"
                      onClick={handleLeaveRoom}
                      disabled={leaving}
                      className="w-full h-10 rounded-[10px] bg-white/[0.05] hover:bg-white/10 border border-white/10 text-white/80 hover:text-white font-medium text-sm transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                    >
                      {leaving ? "Leaving..." : "Leave Room"}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col justify-between min-h-0">
                {/* 2-Card Stack Container */}
                <div className="relative w-full flex-1 min-h-[340px] max-h-[540px] flex items-center justify-center my-auto overflow-visible">
                  {stackMovies
                    .slice()
                    .reverse()
                    .map((movie, revIdx) => {
                      const stackIndex = stackMovies.length - 1 - revIdx;
                      const isPendingCard = pendingVote?.movieId === movie.id;
                      return (
                        <RoomSwipeCard
                          key={movie.id}
                          movie={movie}
                          stackIndex={stackIndex}
                          isActive={!hasAnyModalOpen}
                          externalVote={isPendingCard ? pendingVote.vote : null}
                          onVote={handleVote}
                          onInspect={setSelectedMovie}
                          onSwipeStateChange={handleSwipeStateChange}
                        />
                      );
                    })}
                </div>

                {/* 3 Compact Circular Action Buttons: X (Nope), Info (Details), Check (Yes) */}
                <div
                  role="group"
                  aria-label="Room vote controls"
                  className="shrink-0 mt-4 pb-1 flex items-center justify-center gap-5"
                >
                  <button
                    type="button"
                    onClick={() => triggerButtonVote("no")}
                    aria-label="Vote Nope"
                    title="Nope (Left / A)"
                    className="w-12 h-12 rounded-full bg-[#141313] border border-white/10 text-white/75 hover:border-[#E50914]/50 hover:text-[#E50914] hover:bg-[#E50914]/10 flex items-center justify-center transition-colors cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                  >
                    <X className="w-5 h-5" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => topMovie && setSelectedMovie(topMovie)}
                    aria-label="Movie details"
                    title="Details & Where to Watch"
                    className="w-11 h-11 rounded-full bg-[#141313] hover:bg-white/10 border border-white/10 text-white/75 hover:text-white flex items-center justify-center transition-colors cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                  >
                    <Info className="w-[18px] h-[18px]" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => triggerButtonVote("yes")}
                    aria-label="Vote Yes"
                    title="Yes (Right / D)"
                    className="w-12 h-12 rounded-full bg-[#F5C518] hover:bg-[#e5b614] border border-transparent text-black flex items-center justify-center transition-colors cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                  >
                    <Check className="w-5 h-5 stroke-[2.5]" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Cinema-Grade Match Celebration Modal (z-[65], zero blur, warm marquee gold & crimson) */}
      <dialog
        ref={celebrationDialog.dialogRef}
        aria-labelledby={celebrationTitleId}
        onCancel={celebrationDialog.onCancel}
        onClose={celebrationDialog.onDialogClose}
        onPointerDown={celebrationDialog.onPointerDown}
        onPointerUp={celebrationDialog.onPointerUp}
        {...({ closedby: "any" } as Record<string, string>)}
        className="watchit-dialog open:flex flex-col rounded-[16px] bg-[#141313] text-[#e5e2e1] border border-white/15 max-w-sm w-[calc(100%-2rem)] m-auto p-0 text-center shadow-2xl overflow-hidden max-h-[90dvh] z-[65]"
      >
        {activeCelebration && (() => {
          const matchedMovie = activeCelebration.movie;
          const matchingParticipants = activeCelebration.yesUserIds
            .map((uid) => participantById.get(uid))
            .filter((p): p is RoomParticipant => Boolean(p));
          const displayAvatars =
            matchingParticipants.length > 0 ? matchingParticipants : participants;
          const isSaved = Boolean(savedWatchlistIds[matchedMovie.id]);
          const isSaving = Boolean(savingWatchlistIds[matchedMovie.id]);

          return (
            <div className="relative overflow-y-auto custom-scrollbar">
              {/* Warm Cinema-Gold & Crimson Radial Header Glow */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-52"
                style={{
                  background:
                    "radial-gradient(ellipse at 50% 0%, rgba(245, 197, 24, 0.14), rgba(229, 9, 20, 0.05) 50%, transparent 80%)",
                }}
              />

              <div className="relative z-10 p-6 space-y-4">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[10px] bg-white/[0.08] border border-white/10 text-white text-[11px] font-bold uppercase tracking-[0.18em]">
                    <MovieNightIcon className="w-3.5 h-3.5 text-[#F5C518] shrink-0" />
                    <span>IT'S A MATCH</span>
                  </div>
                  <h1
                    id={celebrationTitleId}
                    className="text-xl font-display font-semibold text-white tracking-tight"
                  >
                    Everyone Agreed
                  </h1>
                </div>

                {/* Matched Poster */}
                <div className="w-36 aspect-[2/3] mx-auto rounded-[10px] overflow-hidden bg-white/[0.04] border border-white/15 shadow-xl">
                  {matchedMovie.poster_url ? (
                    <img
                      src={getMobilePosterUrl(matchedMovie.poster_url)}
                      alt={`Poster for ${matchedMovie.title}`}
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Film className="w-7 h-7 text-white/25" aria-hidden="true" />
                    </div>
                  )}
                </div>

                {/* Overlapping Avatars of Matching Participants */}
                {displayAvatars.length > 0 && (
                  <div className="flex items-center justify-center -space-x-2">
                    {displayAvatars.slice(0, 6).map((p) => (
                      <ParticipantAvatar
                        key={p.id}
                        participant={p}
                        ringClass="ring-[#141313]"
                      />
                    ))}
                  </div>
                )}

                {/* Title + Year + Dark Monochrome Rating Badge */}
                <div className="space-y-1.5">
                  <h2 className="text-lg font-display font-semibold text-white leading-snug">
                    {matchedMovie.title}
                  </h2>
                  <div className="flex items-center justify-center gap-2 text-xs text-white/60">
                    {matchedMovie.year > 0 && <span>{matchedMovie.year}</span>}
                    {isTvMedia(matchedMovie) && (
                      <span className="text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 text-white/75">
                        TV
                      </span>
                    )}
                    {Number(matchedMovie.rating) > 0 && (
                      <span className="bg-white/[0.08] border border-white/10 rounded-[8px] px-2 py-0.5 text-xs font-semibold text-white inline-flex items-center gap-1 tabular-nums">
                        <Star
                          className="w-3 h-3 text-[#F5C518] fill-[#F5C518]"
                          aria-hidden="true"
                        />
                        <span>{Number(matchedMovie.rating).toFixed(1)}</span>
                        <span className="text-white/45 font-normal">/ 10</span>
                      </span>
                    )}
                  </div>
                </div>

                {celebrationTrailerNotice && (
                  <p className="text-xs text-white/50">{celebrationTrailerNotice}</p>
                )}

                {/* Actions */}
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleOpenCelebrationTrailer(matchedMovie)}
                    disabled={celebrationTrailerLoading}
                    className="w-full h-10 rounded-[10px] bg-[#E50914] hover:bg-[#f6121d] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.99] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                  >
                    {celebrationTrailerLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    )}
                    Watch Trailer
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      dismissCelebration();
                      setSelectedMovie(matchedMovie);
                    }}
                    className="w-full h-10 rounded-[10px] bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-white font-medium text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                  >
                    <Info className="w-4 h-4" aria-hidden="true" />
                    Details & Where to Watch
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSaveToWatchlist(matchedMovie)}
                    disabled={isSaving}
                    className={`w-full h-10 rounded-[10px] border text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                      isSaved
                        ? "bg-white text-black border-transparent font-semibold"
                        : "bg-white/[0.04] hover:bg-white/10 border-white/10 text-white/85 font-medium"
                    }`}
                  >
                    {isSaved ? (
                      <>
                        <Check className="w-4 h-4" aria-hidden="true" />
                        Saved to Watchlist
                      </>
                    ) : (
                      <>
                        <Bookmark className="w-4 h-4" aria-hidden="true" />
                        Save to Watchlist
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={dismissCelebration}
                    className="w-full h-10 rounded-[10px] bg-[#F5C518] hover:bg-[#e5b614] text-black font-bold text-sm transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                  >
                    Keep Swiping
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </dialog>

      {/* Matches Drawer / Modal (zero blur, explicit pixel radii) */}
      <dialog
        ref={matchesDialog.dialogRef}
        aria-labelledby={matchesTitleId}
        onCancel={matchesDialog.onCancel}
        onClose={matchesDialog.onDialogClose}
        onPointerDown={matchesDialog.onPointerDown}
        onPointerUp={matchesDialog.onPointerUp}
        {...({ closedby: "any" } as Record<string, string>)}
        className="watchit-dialog open:flex flex-col rounded-[16px] bg-[#141313] text-[#e5e2e1] border border-white/10 max-w-md w-[calc(100%-2rem)] m-auto p-0 shadow-2xl overflow-hidden max-h-[85dvh] z-[60]"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2">
            <h1
              id={matchesTitleId}
              className="text-base font-display font-semibold text-white"
            >
              Matches
            </h1>
            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-white/10 text-white/75 text-[11px] font-semibold inline-flex items-center justify-center tabular-nums">
              {matches.length}
            </span>
          </div>
          <button
            type="button"
            onClick={closeMatchesModal}
            aria-label="Close matches"
            className="w-8 h-8 rounded-[10px] text-white/45 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1 custom-scrollbar">
          {matches.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-2">
              <p className="text-sm font-medium text-white/80">No matches yet</p>
              <p className="text-xs text-white/45 leading-relaxed max-w-xs mx-auto">
                {participants.length < 2
                  ? `Invite friends with code ${displayCode}. When everyone swipes right on the same title, it appears here.`
                  : "Keep swiping. Any title everyone votes Yes on will appear here instantly."}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {matches.map((item) => {
                const m = item.movie;
                const isSaved = Boolean(savedWatchlistIds[m.id]);
                const isSaving = Boolean(savingWatchlistIds[m.id]);
                return (
                  <div
                    key={item.movieId}
                    className="rounded-[12px] bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 p-3 flex items-center gap-3 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedMovie(m)}
                      className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 rounded-[10px]"
                    >
                      <div className="w-12 aspect-[2/3] rounded-[10px] overflow-hidden bg-white/[0.05] border border-white/10 shrink-0">
                        {m.poster_url ? (
                          <img
                            src={getMobilePosterUrl(m.poster_url)}
                            alt={`Poster for ${m.title}`}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Film className="w-4 h-4 text-white/25" aria-hidden="true" />
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold text-white truncate">
                          {m.title}
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-xs text-white/55">
                          {m.year > 0 && <span>{m.year}</span>}
                          {isTvMedia(m) && (
                            <span className="text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 text-white/75">
                              TV
                            </span>
                          )}
                          {Number(m.rating) > 0 && (
                            <span className="bg-white/[0.08] border border-white/10 rounded-[8px] px-1.5 py-0.5 text-[11px] font-semibold text-white inline-flex items-center gap-1 tabular-nums">
                              <Star
                                className="w-2.5 h-2.5 text-[#F5C518] fill-[#F5C518]"
                                aria-hidden="true"
                              />
                              <span>{Number(m.rating).toFixed(1)}</span>
                              <span className="text-white/45 font-normal">/ 10</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSaveToWatchlist(m)}
                      disabled={isSaving}
                      aria-label={isSaved ? `Saved ${m.title} to Watchlist` : `Add ${m.title} to Watchlist`}
                      className={`h-8 px-2.5 rounded-[10px] border text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 ${
                        isSaved
                          ? "bg-white text-black border-white font-semibold"
                          : "bg-white/[0.06] hover:bg-white/15 border-white/10 text-white/85"
                      }`}
                    >
                      {isSaved ? (
                        <>
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Saved</span>
                        </>
                      ) : (
                        <>
                          <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>+ Watchlist</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </dialog>

      {/* Unified Movie Details Modal (zero blur, solid red Watch Trailer, solid gold Open in IMDb) */}
      <dialog
        ref={detailsDialog.dialogRef}
        aria-labelledby={detailsTitleId}
        onCancel={detailsDialog.onCancel}
        onClose={detailsDialog.onDialogClose}
        onPointerDown={detailsDialog.onPointerDown}
        onPointerUp={detailsDialog.onPointerUp}
        {...({ closedby: "any" } as Record<string, string>)}
        className="watchit-dialog open:flex flex-col rounded-[16px] bg-[#141313] text-[#e5e2e1] border border-white/10 max-w-xl w-[calc(100%-2rem)] m-auto p-0 shadow-2xl overflow-hidden max-h-[85dvh] z-[70]"
      >
        {selectedMovie && (() => {
          const isTv = isTvMedia(selectedMovie);
          const resolvedDuration = detailExtra.duration || selectedMovie.duration || (isTv ? "" : "");
          const resolvedSynopsis =
            detailExtra.synopsis ||
            (selectedMovie.synopsis && selectedMovie.synopsis !== "No synopsis available."
              ? selectedMovie.synopsis
              : "No synopsis available.");
          const resolvedImdbId = detailExtra.imdb_id || selectedMovie.imdb_id || null;
          const resolvedRating = Number(selectedMovie.rating) || 0;
          const genresList =
            selectedMovie.genre && selectedMovie.genre !== "Unknown"
              ? selectedMovie.genre
                  .split(",")
                  .map((g) => g.trim())
                  .filter(Boolean)
              : [];
          const castList = detailExtra.cast || [];
          const isSaved = Boolean(savedWatchlistIds[selectedMovie.id]);
          const isSaving = Boolean(savingWatchlistIds[selectedMovie.id]);

          return (
            <div className="relative flex flex-col max-h-[85dvh]">
              <button
                type="button"
                onClick={closeDetailsModal}
                aria-label="Close movie details"
                className="absolute top-3.5 right-3.5 z-20 w-8 h-8 rounded-[10px] text-white/45 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>

              <div className="p-5 sm:p-6 pb-8 overflow-y-auto flex-1 custom-scrollbar space-y-5">
                {/* Header */}
                <div className="flex flex-col sm:flex-row gap-4 sm:gap-5 pr-8">
                  <div className="w-24 sm:w-28 aspect-[2/3] rounded-[10px] overflow-hidden bg-white/[0.04] border border-white/10 shrink-0 flex items-center justify-center shadow-lg">
                    {selectedMovie.poster_url ? (
                      <img
                        src={getMobilePosterUrl(selectedMovie.poster_url)}
                        alt={`Poster for ${selectedMovie.title}`}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Film className="w-6 h-6 text-white/25" aria-hidden="true" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col">
                    <h1
                      id={detailsTitleId}
                      className="text-xl sm:text-2xl font-display font-semibold text-white leading-snug"
                    >
                      {selectedMovie.title}
                    </h1>

                    <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-white/60">
                      {isTv && (
                        <span className="text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 text-white/75">
                          TV
                        </span>
                      )}
                      {selectedMovie.year > 0 && <span>{selectedMovie.year}</span>}
                      {resolvedDuration && (
                        <>
                          {selectedMovie.year > 0 && (
                            <span className="text-white/25" aria-hidden="true">
                              ·
                            </span>
                          )}
                          <span>{resolvedDuration}</span>
                        </>
                      )}
                      {resolvedRating > 0 && (
                        <span className="bg-white/[0.08] border border-white/10 rounded-[10px] px-2.5 py-1 text-sm font-semibold text-white inline-flex items-center gap-1.5 tabular-nums ml-0.5">
                          <Star
                            className="w-3.5 h-3.5 text-[#F5C518] fill-[#F5C518]"
                            aria-hidden="true"
                          />
                          <span>{resolvedRating.toFixed(1)}</span>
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

                    {/* CTAs */}
                    <div className="flex flex-wrap items-center gap-2 mt-4">
                      {detailTrailerKey ? (
                        <button
                          type="button"
                          onClick={() =>
                            setActiveTrailer({
                              key: detailTrailerKey,
                              title: selectedMovie.title,
                            })
                          }
                          className="bg-[#E50914] hover:bg-[#f6121d] text-white font-semibold rounded-[10px] px-3.5 py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                          Watch Trailer
                        </button>
                      ) : isDetailTrailerLoading ? (
                        <span className="bg-white/[0.05] border border-white/10 text-white/45 font-medium rounded-[10px] px-3.5 py-2 text-xs sm:text-sm inline-flex items-center gap-1.5">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          Trailer
                        </span>
                      ) : null}

                      {resolvedImdbId ? (
                        <a
                          href={`https://www.imdb.com/title/${resolvedImdbId}/`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bg-[#F5C518] hover:bg-[#e5b614] text-black font-bold rounded-[10px] px-3.5 py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors no-underline focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                        >
                          Open in IMDb
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      ) : (
                        <a
                          href={getTmdbWebUrl(selectedMovie)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-white font-semibold rounded-[10px] px-3.5 py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors no-underline focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                        >
                          TMDb
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => handleSaveToWatchlist(selectedMovie)}
                        disabled={isSaving}
                        className={`rounded-[10px] px-3.5 py-2 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                          isSaved
                            ? "bg-white text-black border-white font-semibold"
                            : "bg-white/[0.06] hover:bg-white/12 border-white/10 text-white/85"
                        }`}
                      >
                        {isSaved ? (
                          <>
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            Saved
                          </>
                        ) : (
                          <>
                            <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                            + Watchlist
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Synopsis */}
                <div className="space-y-2 pt-4 border-t border-white/10">
                  <h2 className="text-[11px] font-medium uppercase tracking-widest text-white/40">
                    Synopsis
                  </h2>
                  <p className="text-sm text-white/75 leading-relaxed">{resolvedSynopsis}</p>
                </div>

                {/* Main Cast */}
                <div className="space-y-2.5 pt-4 border-t border-white/10">
                  <h2 className="text-[11px] font-medium uppercase tracking-widest text-white/40">
                    Main Cast
                  </h2>
                  {isCastLoading ? (
                    <div className="flex flex-wrap gap-1.5 animate-pulse">
                      {[0, 1, 2, 3].map((i) => (
                        <div key={i} className="h-6 w-24 rounded-[10px] bg-white/[0.06]" />
                      ))}
                    </div>
                  ) : castList.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {castList.map((actor, idx) => (
                        <span
                          key={idx}
                          className="px-2.5 py-1 rounded-[10px] text-xs font-medium text-white/80 bg-white/[0.05] border border-white/[0.08]"
                        >
                          {actor}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-white/40">Cast information unavailable.</p>
                  )}
                </div>

                {/* Where to Watch */}
                <WatchProviders movieId={selectedMovie.id} compact monochrome />
              </div>
            </div>
          );
        })()}
      </dialog>

      {/* In-App Trailer Video Modal (zero blur) */}
      <dialog
        ref={trailerDialog.dialogRef}
        aria-labelledby={trailerTitleId}
        onCancel={trailerDialog.onCancel}
        onClose={trailerDialog.onDialogClose}
        onPointerDown={trailerDialog.onPointerDown}
        onPointerUp={trailerDialog.onPointerUp}
        {...({ closedby: "any" } as Record<string, string>)}
        className="watchit-dialog open:flex flex-col rounded-[16px] bg-[#141313] text-[#e5e2e1] border border-white/10 max-w-3xl w-[calc(100%-2rem)] m-auto p-0 shadow-2xl overflow-hidden z-[80]"
      >
        {activeTrailer && (
          <>
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#141313]">
              <h1
                id={trailerTitleId}
                className="text-xs sm:text-sm font-semibold text-white truncate pr-4"
              >
                {activeTrailer.title} | Official Trailer
              </h1>
              <button
                type="button"
                onClick={closeTrailerModal}
                aria-label="Close trailer"
                className="w-8 h-8 rounded-[10px] text-white/60 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-white/70"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="relative aspect-video w-full bg-black">
              <iframe
                src={`https://www.youtube.com/embed/${encodeURIComponent(activeTrailer.key)}?autoplay=1&rel=0`}
                title={`${activeTrailer.title} Trailer`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="absolute inset-0 w-full h-full border-0"
              />
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}

const RoomSwipeCard = memo(function RoomSwipeCard({
  movie,
  stackIndex,
  isActive,
  externalVote,
  onVote,
  onInspect,
  onSwipeStateChange,
}: {
  movie: RoomMovie;
  stackIndex: number;
  isActive: boolean;
  externalVote: "yes" | "no" | null;
  onVote: (movie: RoomMovie, vote: "yes" | "no") => void;
  onInspect: (movie: RoomMovie) => void;
  onSwipeStateChange: (swiping: boolean) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const isTop = stackIndex === 0;
  const canInteract = isTop && isActive;
  const posterSrc = getMobilePosterUrl(movie.poster_url);

  // Pure compositor-only MotionValues (zero React setState during drag)
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-220, 220], [-18, 18]);
  const dragOpacity = useTransform(x, [-340, -170, 0, 170, 340], [0, 1, 1, 1, 0]);
  const dragScale = useTransform(x, [-260, 0, 260], [0.93, 1, 0.93]);
  const yesOpacity = useTransform(x, [35, 95], [0, 1]);
  const nopeOpacity = useTransform(x, [-95, -35], [1, 0]);

  const controls = useAnimation();
  const isDraggingRef = useRef(false);

  useEffect(() => {
    return () => {
      if (isDraggingRef.current) {
        onSwipeStateChange(false);
      }
    };
  }, [onSwipeStateChange]);

  const animateVoteExit = useCallback(
    async (vote: "yes" | "no") => {
      if (isDraggingRef.current) return;
      isDraggingRef.current = true;
      onSwipeStateChange(true);
      await controls.start({
        x: vote === "yes" ? 640 : -640,
        transition: prefersReducedMotion
          ? { duration: 0.01 }
          : { duration: 0.22, ease: SWIPE_EXIT_EASE },
      });
      isDraggingRef.current = false;
      onSwipeStateChange(false);
      onVote(movie, vote);
    },
    [controls, movie, onVote, onSwipeStateChange, prefersReducedMotion]
  );

  // Keyboard shortcuts: A/Left = Nope, D/Right = Yes
  useEffect(() => {
    if (!canInteract) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isDraggingRef.current) return;

      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        e.preventDefault();
        void animateVoteExit("no");
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        e.preventDefault();
        void animateVoteExit("yes");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canInteract, animateVoteExit]);

  // Programmatic button-triggered swipe animation
  useEffect(() => {
    if (!canInteract || !externalVote || isDraggingRef.current) return;
    let cancelled = false;
    isDraggingRef.current = true;
    onSwipeStateChange(true);

    controls
      .start({
        x: externalVote === "yes" ? 640 : -640,
        transition: prefersReducedMotion
          ? { duration: 0.01 }
          : { duration: 0.22, ease: SWIPE_EXIT_EASE },
      })
      .then(() => {
        if (cancelled) return;
        isDraggingRef.current = false;
        onSwipeStateChange(false);
        onVote(movie, externalVote);
      });

    return () => {
      cancelled = true;
    };
  }, [canInteract, externalVote, controls, movie, onVote, onSwipeStateChange, prefersReducedMotion]);

  const handleDragEnd = async (_: any, info: any) => {
    let chosenVote: "yes" | "no" | null = null;
    if (info.offset.x > 75 || (info.offset.x > 35 && info.velocity.x > 420)) {
      chosenVote = "yes";
    } else if (info.offset.x < -75 || (info.offset.x < -35 && info.velocity.x < -420)) {
      chosenVote = "no";
    }

    if (chosenVote) {
      await controls.start({
        x: chosenVote === "yes" ? 640 : -640,
        transition: prefersReducedMotion
          ? { duration: 0.01 }
          : { duration: 0.22, ease: SWIPE_EXIT_EASE },
      });
      isDraggingRef.current = false;
      onSwipeStateChange(false);
      onVote(movie, chosenVote);
    } else {
      setTimeout(() => {
        isDraggingRef.current = false;
      }, 90);
      onSwipeStateChange(false);
      void controls.start({
        x: 0,
        transition: prefersReducedMotion
          ? { duration: 0.01 }
          : { type: "spring", stiffness: 380, damping: 28 },
      });
    }
  };

  const targetScale = stackIndex === 0 ? 1 : 0.96;
  const targetX = stackIndex === 0 ? 0 : -10;
  const targetY = stackIndex === 0 ? 0 : 4;
  const targetRotate = stackIndex === 0 ? 0 : -3;
  const targetOpacity = stackIndex === 0 ? 1 : 0.88;

  return (
    <motion.div
      className="absolute inset-0 w-full h-full overflow-visible"
      style={{
        zIndex: 20 - stackIndex * 10,
        pointerEvents: canInteract ? "auto" : "none",
        transformOrigin: "center center",
      }}
      initial={{
        scale: targetScale,
        x: targetX,
        y: targetY,
        rotate: targetRotate,
        opacity: targetOpacity,
      }}
      animate={{
        scale: targetScale,
        x: targetX,
        y: targetY,
        rotate: targetRotate,
        opacity: targetOpacity,
      }}
      transition={
        prefersReducedMotion
          ? { duration: 0.01 }
          : { type: "spring", stiffness: 340, damping: 28, mass: 0.8 }
      }
    >
      <motion.div
        drag={canInteract ? "x" : false}
        dragMomentum={false}
        onDragStart={() => {
          if (canInteract) {
            isDraggingRef.current = true;
            onSwipeStateChange(true);
          }
        }}
        onDragEnd={handleDragEnd}
        onClick={() => {
          if (canInteract && !isDraggingRef.current) {
            onInspect(movie);
          }
        }}
        animate={controls}
        style={
          isTop
            ? {
                x,
                rotate,
                opacity: dragOpacity,
                scale: dragScale,
                willChange: "transform",
              }
            : undefined
        }
        className={`relative w-full h-full rounded-[16px] overflow-hidden shadow-2xl border border-white/10 bg-[#141313] select-none ${
          isTop
            ? "will-change-transform cursor-grab active:cursor-grabbing touch-none z-10"
            : "cursor-default pointer-events-none"
        }`}
      >
        {posterSrc ? (
          <img
            src={posterSrc}
            draggable={false}
            loading={isTop ? "eager" : "lazy"}
            decoding="async"
            fetchPriority={isTop ? "high" : "low"}
            referrerPolicy="no-referrer"
            alt={`Poster for ${movie.title}`}
            className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-[#141313]">
            <Film className="w-10 h-10 text-white/20" aria-hidden="true" />
          </div>
        )}

        {/* Lightweight Gradient Scrims (zero backdrop-blur) */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(0,0,0,0.48)_100%)] pointer-events-none" />
        <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-[#141313] via-[#141313]/55 to-transparent pointer-events-none" />

        {!isTop && (
          <div className="absolute inset-0 bg-black/25 pointer-events-none rounded-[16px]" />
        )}

        {/* Semantic Drag-Driven Stamp Overlays */}
        {isTop && (
          <>
            <motion.div
              style={{ opacity: yesOpacity }}
              className="absolute top-7 left-6 bg-[#F5C518] text-black border-2 border-[#F5C518] font-display font-bold text-sm tracking-[0.16em] py-1.5 px-4 rounded-[10px] -rotate-12 pointer-events-none z-30 shadow-xl"
            >
              YES
            </motion.div>
            <motion.div
              style={{ opacity: nopeOpacity }}
              className="absolute top-7 right-6 bg-[#141313]/95 border-2 border-[#E50914]/80 text-[#E50914] font-display font-bold text-sm tracking-[0.16em] py-1.5 px-4 rounded-[10px] rotate-12 pointer-events-none z-30 shadow-xl"
            >
              NOPE
            </motion.div>
          </>
        )}

        {/* Card Metadata */}
        <div className="absolute bottom-0 inset-x-0 p-5 sm:p-6 pt-14 bg-gradient-to-t from-[#141313] via-[#141313]/92 to-transparent z-20">
          <div className="flex items-end justify-between gap-3 mb-2">
            <h2 className="text-xl sm:text-2xl font-display font-bold text-white leading-tight pr-2">
              {movie.title}
            </h2>
            {Number(movie.rating) > 0 && (
              <div className="flex items-center gap-1 bg-black/80 border border-white/10 px-2.5 py-1 rounded-[10px] shrink-0">
                <Star
                  className="w-3.5 h-3.5 fill-[#F5C518] text-[#F5C518]"
                  aria-hidden="true"
                />
                <span className="text-xs font-semibold text-white tabular-nums">
                  {Number(movie.rating).toFixed(1)}
                </span>
                <span className="text-[11px] text-white/45">/ 10</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 mb-2.5 text-xs sm:text-sm text-white/60 min-w-0">
            {movie.year > 0 && <span className="shrink-0">{movie.year}</span>}
            {isTvMedia(movie) && (
              <>
                {movie.year > 0 && (
                  <span className="w-1 h-1 rounded-full bg-white/25 shrink-0" aria-hidden="true" />
                )}
                <span className="shrink-0 text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 text-white/75 leading-none">
                  TV
                </span>
              </>
            )}
            {movie.genre && movie.genre !== "Unknown" && (
              <>
                {(movie.year > 0 || isTvMedia(movie)) && (
                  <span className="w-1 h-1 rounded-full bg-white/25 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{movie.genre}</span>
              </>
            )}
          </div>

          <p className="text-xs sm:text-sm text-white/75 line-clamp-2 leading-relaxed">
            {movie.synopsis}
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
});
