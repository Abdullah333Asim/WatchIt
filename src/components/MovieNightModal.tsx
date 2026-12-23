import {
  useState,
  useEffect,
  useRef,
  useId,
  type FormEvent,
  type PointerEvent,
  type SyntheticEvent,
} from "react";
import { X, Loader2, ArrowRight } from "lucide-react";
import { fetchWithUser } from "../lib/api";
import type { MediaType } from "../lib/media";
import MovieNightIcon from "./MovieNightIcon";
import {
  MOVIE_GENRE_OPTIONS,
  TV_GENRE_OPTIONS,
  getValidGenreIdsForMediaType,
  type DecadeFilter,
  type MinRatingFilter,
} from "./SwipeFiltersModal";
import { sanitizeRoomCode, type RoomStatePayload } from "../lib/movieNight";

type ModalTab = "create" | "join";

const ERA_OPTIONS: { value: DecadeFilter | null; label: string }[] = [
  { value: null, label: "Any" },
  { value: "2020s", label: "2020s" },
  { value: "2010s", label: "2010s" },
  { value: "2000s", label: "2000s" },
  { value: "1990s", label: "90s" },
  { value: "1980s", label: "80s" },
  { value: "classic", label: "Classic" },
];

const RATING_OPTIONS: { value: MinRatingFilter | null; label: string }[] = [
  { value: null, label: "Any" },
  { value: 6, label: "6+" },
  { value: 7, label: "7+" },
  { value: 8, label: "8+" },
];

const COMPACT_MOVIE_GENRE_IDS = new Set([
  28, 35, 18, 27, 878, 53, 10749, 16, 80, 14, 9648, 12,
]);
const COMPACT_TV_GENRE_IDS = new Set([
  10759, 35, 18, 80, 10765, 9648, 16, 99, 10751, 10768,
]);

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

interface MovieNightModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRoomEntered: (code: string, initialState: RoomStatePayload) => void;
}

export default function MovieNightModal({
  isOpen,
  onClose,
  onRoomEntered,
}: MovieNightModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>("create");
  const [mediaType, setMediaType] = useState<MediaType>("movie");
  const [selectedGenres, setSelectedGenres] = useState<number[]>([]);
  const [era, setEra] = useState<DecadeFilter | null>(null);
  const [minRating, setMinRating] = useState<MinRatingFilter | null>(null);
  const [includeWatchlist, setIncludeWatchlist] = useState<boolean>(true);
  const [joinCode, setJoinCode] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const joinInputRef = useRef<HTMLInputElement | null>(null);
  const isOpenRef = useRef(isOpen);
  const pressedOutsideRef = useRef(false);

  const idPrefix = useId();
  const titleId = `${idPrefix}-title`;
  const joinInputId = `${idPrefix}-join-code`;

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setSubmitting(false);
    }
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

  useEffect(() => {
    if (isOpen && activeTab === "join") {
      const frame = requestAnimationFrame(() => {
        joinInputRef.current?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [isOpen, activeTab]);

  const handleDialogCancel = (e: SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    if (!submitting) onClose();
  };

  const handleDialogClose = () => {
    if (isOpenRef.current) {
      onClose();
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLDialogElement>) => {
    if (submitting) return;
    if (typeof HTMLDialogElement !== "undefined" && "closedBy" in HTMLDialogElement.prototype) {
      return;
    }
    const dialog = dialogRef.current;
    if (!dialog) return;
    pressedOutsideRef.current = isPointerOutsideDialog(e, dialog);
  };

  const handlePointerUp = (e: PointerEvent<HTMLDialogElement>) => {
    if (submitting) return;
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

  const handleMediaTypeChange = (nextType: MediaType) => {
    if (nextType === mediaType) return;
    const validIds = getValidGenreIdsForMediaType(nextType);
    setMediaType(nextType);
    setSelectedGenres((prev) => prev.filter((id) => validIds.has(id)));
    setError(null);
  };

  const toggleGenre = (id: number) => {
    setSelectedGenres((prev) =>
      prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]
    );
  };

  const handleCreateRoom = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetchWithUser("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mediaType,
          genres: selectedGenres,
          era,
          minRating,
          includeWatchlist,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "Could not create room right now. Please try again.");
      }

      const code = sanitizeRoomCode(data.code || data.room?.code || "");
      if (!code) {
        throw new Error("Server returned an invalid room code.");
      }

      const initialState: RoomStatePayload = {
        room: data.room ?? {
          id: data.roomId,
          code,
          hostId: data.participants?.[0]?.id || "",
          mediaType: data.mediaType === "tv" ? "tv" : "movie",
          status: "active",
          createdAt: new Date().toISOString(),
        },
        participants: Array.isArray(data.participants) ? data.participants : [],
        deck: Array.isArray(data.deck) ? data.deck : [],
        myVotes: data.myVotes && typeof data.myVotes === "object" ? data.myVotes : {},
        matches: Array.isArray(data.matches) ? data.matches : [],
        voteCounts: data.voteCounts && typeof data.voteCounts === "object" ? data.voteCounts : {},
      };

      onClose();
      onRoomEntered(code, initialState);
    } catch (err: any) {
      setError(err?.message || "Could not create room right now.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleaned = sanitizeRoomCode(joinCode);
    if (cleaned.length < 4) {
      setError("Enter a valid 6-character room code.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const res = await fetchWithUser(`/api/rooms/${encodeURIComponent(cleaned)}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 404) {
        throw new Error(data?.error || "Room not found or no longer active.");
      }
      if (!res.ok) {
        throw new Error(data?.error || "Could not join room right now.");
      }

      const resolvedCode = sanitizeRoomCode(data?.room?.code || cleaned);
      onClose();
      onRoomEntered(resolvedCode, data as RoomStatePayload);
    } catch (err: any) {
      setError(err?.message || "Could not join room right now.");
    } finally {
      setSubmitting(false);
    }
  };

  const genreOptions =
    mediaType === "tv"
      ? TV_GENRE_OPTIONS.filter((g) => COMPACT_TV_GENRE_IDS.has(g.id))
      : MOVIE_GENRE_OPTIONS.filter((g) => COMPACT_MOVIE_GENRE_IDS.has(g.id));

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleDialogCancel}
      onClose={handleDialogClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      {...({ closedby: "any" } as Record<string, string>)}
      className="watchit-dialog open:flex flex-col rounded-[16px] bg-[#141313] text-[#e5e2e1] border border-white/10 w-[calc(100%-2rem)] sm:max-w-[580px] md:max-w-[620px] m-auto p-0 shadow-2xl overflow-hidden max-h-[90dvh] z-[60]"
    >
      <div className="relative overflow-y-auto custom-scrollbar">
        {/* Subtle Warm Cinema Spotlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-40"
          style={{
            background:
              "radial-gradient(ellipse at 50% 0%, rgba(245, 197, 24, 0.10), rgba(229, 9, 20, 0.04) 50%, transparent 80%)",
          }}
        />

        <div className="relative z-10 p-5 sm:p-6 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[12px] bg-white/[0.06] border border-white/10 text-[#F5C518] flex items-center justify-center shrink-0">
              <MovieNightIcon className="w-5 h-5" />
            </div>
            <div>
              <h1
                id={titleId}
                className="text-lg font-display font-semibold text-white leading-tight"
              >
                Movie Night
              </h1>
              <p className="text-xs text-white/50 mt-0.5">
                Swipe the same deck and match with friends.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => !submitting && onClose()}
            aria-label="Close Movie Night modal"
            className="w-8 h-8 rounded-[10px] text-white/45 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div
          role="tablist"
          aria-label="Movie Night mode"
          className="grid grid-cols-2 gap-1 p-1 rounded-[12px] bg-white/[0.04] border border-white/10"
        >
          {(
            [
              { value: "create" as const, label: "Create Room" },
              { value: "join" as const, label: "Join Room" },
            ]
          ).map((tab) => {
            const active = activeTab === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveTab(tab.value);
                  setError(null);
                }}
                className={`h-9 rounded-[10px] text-xs transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                  active
                    ? "bg-white text-black font-semibold"
                    : "text-white/60 hover:text-white font-medium"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {error && (
          <p
            role="alert"
            className="text-xs font-medium text-red-400 bg-red-500/10 border border-red-500/20 rounded-[10px] px-3 py-2"
          >
            {error}
          </p>
        )}

        {activeTab === "create" ? (
          <div className="space-y-4">
            {/* Row 1: Deck Type + Minimum Rating side-by-side on desktop */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Movies | TV Switcher */}
              <div>
                <span className="block text-[11px] font-medium uppercase tracking-widest text-white/40 mb-1.5">
                  Deck Type
                </span>
                <div
                  role="group"
                  aria-label="Media type"
                  className="grid grid-cols-2 gap-1 p-1 rounded-[12px] bg-white/[0.04] border border-white/10"
                >
                  {(
                    [
                      { value: "movie" as const, label: "Movies" },
                      { value: "tv" as const, label: "TV" },
                    ]
                  ).map((opt) => {
                    const active = mediaType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleMediaTypeChange(opt.value)}
                        aria-pressed={active}
                        className={`h-8 rounded-[10px] text-xs transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                          active
                            ? "bg-white text-black font-semibold"
                            : "text-white/60 hover:text-white font-medium"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Min Rating Pills */}
              <div>
                <span className="block text-[11px] font-medium uppercase tracking-widest text-white/40 mb-1.5">
                  Minimum Rating
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {RATING_OPTIONS.map((opt) => {
                    const active = minRating === opt.value;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setMinRating(opt.value)}
                        aria-pressed={active}
                        className={`h-10 rounded-[10px] text-xs transition-colors cursor-pointer border focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                          active
                            ? "bg-white text-black font-semibold border-transparent"
                            : "bg-white/[0.04] hover:bg-white/[0.09] border-white/10 text-white/70 font-medium"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Compact Genre Chips */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-medium uppercase tracking-widest text-white/40">
                  Genres (Optional)
                </span>
                {selectedGenres.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedGenres([])}
                    className="text-[11px] text-white/50 hover:text-white transition-colors cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {genreOptions.map((genre) => {
                  const active = selectedGenres.includes(genre.id);
                  return (
                    <button
                      key={genre.id}
                      type="button"
                      onClick={() => toggleGenre(genre.id)}
                      aria-pressed={active}
                      className={`px-3 py-1.5 rounded-[10px] text-xs transition-colors cursor-pointer border focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                        active
                          ? "bg-white text-black font-semibold border-transparent"
                          : "bg-white/[0.04] hover:bg-white/[0.09] border-white/10 text-white/70 font-medium"
                      }`}
                    >
                      {genre.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Era Pills */}
            <div>
              <span className="block text-[11px] font-medium uppercase tracking-widest text-white/40 mb-1.5">
                Era
              </span>
              <div className="flex flex-wrap gap-1.5">
                {ERA_OPTIONS.map((opt) => {
                  const active = era === opt.value;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setEra(opt.value)}
                      aria-pressed={active}
                      className={`px-3 py-1.5 rounded-[10px] text-xs transition-colors cursor-pointer border focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                        active
                          ? "bg-white text-black font-semibold border-transparent"
                          : "bg-white/[0.04] hover:bg-white/[0.09] border-white/10 text-white/70 font-medium"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Blend in my Watchlist Toggle */}
            <div className="flex items-center justify-between gap-3 rounded-[12px] bg-white/[0.03] border border-white/10 px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white">
                  Blend in my Watchlist
                </div>
                <p className="text-[11px] text-white/45 mt-0.5">
                  Mix up to 10 saved titles into the shared deck.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={includeWatchlist}
                aria-label="Blend in my Watchlist"
                onClick={() => setIncludeWatchlist((prev) => !prev)}
                className={`relative w-11 h-6 rounded-full border transition-colors shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                  includeWatchlist
                    ? "bg-[#F5C518] border-[#F5C518]"
                    : "bg-white/10 border-white/15"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`block w-4 h-4 rounded-full transition-transform ${
                    includeWatchlist
                      ? "translate-x-[22px] bg-black"
                      : "translate-x-[3px] bg-white/70"
                  }`}
                />
              </button>
            </div>

            {/* Create CTA */}
            <button
              type="button"
              onClick={handleCreateRoom}
              disabled={submitting}
              className="w-full h-11 rounded-[10px] bg-[#F5C518] hover:bg-[#e5b614] text-black font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Building shared deck...
                </>
              ) : (
                <>
                  Create Room
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        ) : (
          <form onSubmit={handleJoinRoom} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor={joinInputId}
                className="block text-[11px] font-medium uppercase tracking-widest text-white/40 mb-1.5"
              >
                Room Code
              </label>
              <input
                ref={joinInputRef}
                id={joinInputId}
                type="text"
                inputMode="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={6}
                placeholder="K7M9P2"
                value={joinCode}
                onChange={(e) => {
                  setJoinCode(sanitizeRoomCode(e.target.value).slice(0, 6));
                  if (error) setError(null);
                }}
                disabled={submitting}
                className="w-full h-12 px-4 rounded-[12px] bg-white/[0.04] border border-white/10 text-lg text-white placeholder:text-white/25 tracking-[0.25em] font-mono font-bold text-center uppercase focus:outline-none focus:border-white/35 focus:bg-white/[0.06] transition-colors disabled:opacity-50"
              />
              <p className="text-[11px] text-white/45 text-center mt-2">
                Ask your friend for the 6-character code or open their invite link.
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting || joinCode.trim().length < 4}
              className="w-full h-11 rounded-[10px] bg-[#F5C518] hover:bg-[#e5b614] text-black font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Joining room...
                </>
              ) : (
                <>
                  Join Room
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </button>
          </form>
        )}
        </div>
      </div>
    </dialog>
  );
}
