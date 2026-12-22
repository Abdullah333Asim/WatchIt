import { useState, useEffect, useRef, useId, type PointerEvent, type SyntheticEvent } from "react";
import { X } from "lucide-react";
import type { MediaType } from "../lib/media";

export type DecadeFilter =
  | "2020s"
  | "2010s"
  | "2000s"
  | "1990s"
  | "1980s"
  | "1970s"
  | "classic";

export type RuntimePreset = "lte-90" | "lte-120" | "lte-150" | "gte-150";
export type MinRatingFilter = 6 | 7 | 7.5 | 8;

export interface SwipeFilters {
  genres: number[];
  decade: DecadeFilter | null;
  runtime: RuntimePreset | null;
  minRating: MinRatingFilter | null;
}

export const DEFAULT_SWIPE_FILTERS: SwipeFilters = {
  genres: [],
  decade: null,
  runtime: null,
  minRating: null,
};

export function countActiveSwipeFilters(
  filters: SwipeFilters,
  mediaType: MediaType = "movie"
): number {
  return (
    filters.genres.length +
    (filters.decade ? 1 : 0) +
    (mediaType === "movie" && filters.runtime ? 1 : 0) +
    (filters.minRating !== null ? 1 : 0)
  );
}

export function buildMoviesQueryUrl(
  page: number,
  filters: SwipeFilters,
  mediaType: MediaType = "movie"
): string {
  const params = new URLSearchParams({
    page: String(page),
    mediaType,
  });
  if (filters.genres.length > 0) params.set("genres", filters.genres.join(","));
  if (filters.decade) params.set("decade", filters.decade);
  if (mediaType === "movie") {
    if (filters.runtime === "lte-90") params.set("maxRuntime", "90");
    else if (filters.runtime === "lte-120") params.set("maxRuntime", "120");
    else if (filters.runtime === "lte-150") params.set("maxRuntime", "150");
    else if (filters.runtime === "gte-150") params.set("minRuntime", "150");
  }
  if (filters.minRating !== null) params.set("minRating", String(filters.minRating));
  return `/api/movies?${params.toString()}`;
}

export const MOVIE_GENRE_OPTIONS: { id: number; label: string }[] = [
  { id: 28, label: "Action" },
  { id: 12, label: "Adventure" },
  { id: 16, label: "Animation" },
  { id: 35, label: "Comedy" },
  { id: 80, label: "Crime" },
  { id: 99, label: "Documentary" },
  { id: 18, label: "Drama" },
  { id: 10751, label: "Family" },
  { id: 14, label: "Fantasy" },
  { id: 36, label: "History" },
  { id: 27, label: "Horror" },
  { id: 10402, label: "Music" },
  { id: 9648, label: "Mystery" },
  { id: 10749, label: "Romance" },
  { id: 878, label: "Sci-Fi" },
  { id: 53, label: "Thriller" },
  { id: 10752, label: "War" },
  { id: 37, label: "Western" },
];

export const TV_GENRE_OPTIONS: { id: number; label: string }[] = [
  { id: 10759, label: "Action & Adventure" },
  { id: 16, label: "Animation" },
  { id: 35, label: "Comedy" },
  { id: 80, label: "Crime" },
  { id: 99, label: "Documentary" },
  { id: 18, label: "Drama" },
  { id: 10751, label: "Family" },
  { id: 10762, label: "Kids" },
  { id: 9648, label: "Mystery" },
  { id: 10765, label: "Sci-Fi & Fantasy" },
  { id: 10768, label: "War & Politics" },
  { id: 37, label: "Western" },
];

export function getValidGenreIdsForMediaType(mediaType: MediaType): Set<number> {
  const list = mediaType === "tv" ? TV_GENRE_OPTIONS : MOVIE_GENRE_OPTIONS;
  return new Set(list.map((g) => g.id));
}

const ERA_OPTIONS: { value: DecadeFilter | null; label: string }[] = [
  { value: null, label: "Any" },
  { value: "2020s", label: "2020s" },
  { value: "2010s", label: "2010s" },
  { value: "2000s", label: "2000s" },
  { value: "1990s", label: "90s" },
  { value: "1980s", label: "80s" },
  { value: "1970s", label: "70s" },
  { value: "classic", label: "Classic" },
];

const RUNTIME_OPTIONS: { value: RuntimePreset | null; label: string }[] = [
  { value: null, label: "Any" },
  { value: "lte-90", label: "≤ 90m" },
  { value: "lte-120", label: "≤ 2h" },
  { value: "lte-150", label: "≤ 2.5h" },
  { value: "gte-150", label: "2.5h+" },
];

const MIN_RATING_OPTIONS: { value: MinRatingFilter | null; label: string }[] = [
  { value: null, label: "Any" },
  { value: 6, label: "6+" },
  { value: 7, label: "7+" },
  { value: 7.5, label: "7.5+" },
  { value: 8, label: "8+" },
];

const SECTION_LABEL_CLASS =
  "text-[11px] font-medium uppercase tracking-widest text-white/40 mb-2.5";

const CHIP_UNSELECTED_CLASS =
  "px-3.5 py-1.5 rounded-full text-xs font-medium bg-white/[0.04] text-white/65 border border-white/10 hover:bg-white/[0.08] hover:text-white transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2";

const CHIP_SELECTED_CLASS =
  "px-3.5 py-1.5 rounded-full text-xs font-semibold bg-white text-black border border-white transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2";

const SEGMENT_TRACK_CLASS =
  "flex items-center bg-white/[0.04] p-1 rounded-full border border-white/10";

const SEGMENT_BASE_CLASS =
  "flex-1 py-1.5 px-1.5 sm:px-2 rounded-full text-[11px] sm:text-xs text-center whitespace-nowrap transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2";

let supportsDisplayTransitionCache: boolean | undefined;

function canTransitionDisplay(): boolean {
  if (supportsDisplayTransitionCache !== undefined) return supportsDisplayTransitionCache;
  if (
    typeof window === "undefined" ||
    !window.CSS?.supports?.("transition-behavior", "allow-discrete") ||
    !document.body
  ) {
    return false;
  }
  const probe = document.createElement("div");
  probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = "none";
  supportsDisplayTransitionCache = getComputedStyle(probe).display === "block";
  probe.remove();
  return supportsDisplayTransitionCache;
}

function supportsTopLayerExit(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.CSS?.supports?.("overlay", "auto")) &&
    canTransitionDisplay()
  );
}

async function closeDialogAnimated(dialog: HTMLDialogElement): Promise<void> {
  if (!dialog.open) return;
  if (!supportsTopLayerExit()) {
    dialog.setAttribute("data-closing", "");
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((resolve) => setTimeout(resolve, 400)),
      ]);
    }
    if (!dialog.isConnected || !dialog.hasAttribute("data-closing")) return;
    dialog.removeAttribute("data-closing");
  }
  if (dialog.open) {
    dialog.close();
  }
}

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

interface SwipeFiltersModalProps {
  isOpen: boolean;
  mediaType: MediaType;
  filters: SwipeFilters;
  onClose: () => void;
  onApply: (nextFilters: SwipeFilters) => void;
}

export default function SwipeFiltersModal({
  isOpen,
  mediaType,
  filters,
  onClose,
  onApply,
}: SwipeFiltersModalProps) {
  const [draft, setDraft] = useState<SwipeFilters>(filters);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const isOpenRef = useRef(isOpen);
  const pressedOutsideRef = useRef(false);
  const idPrefix = useId();
  const titleId = `${idPrefix}-title`;
  const genresHeadingId = `${idPrefix}-genres`;
  const eraHeadingId = `${idPrefix}-era`;
  const runtimeHeadingId = `${idPrefix}-runtime`;
  const ratingHeadingId = `${idPrefix}-rating`;

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setDraft({
        genres: [...filters.genres],
        decade: filters.decade,
        runtime: filters.runtime,
        minRating: filters.minRating,
      });
    }
  }, [isOpen, filters]);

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
      void closeDialogAnimated(dialog);
    }
  }, [isOpen]);

  const handleDialogCancel = (e: SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    onClose();
  };

  const handleDialogClose = () => {
    if (isOpenRef.current) {
      onClose();
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLDialogElement>) => {
    if (typeof HTMLDialogElement !== "undefined" && "closedBy" in HTMLDialogElement.prototype) {
      return;
    }
    const dialog = dialogRef.current;
    if (!dialog) return;
    pressedOutsideRef.current = isPointerOutsideDialog(e, dialog);
  };

  const handlePointerUp = (e: PointerEvent<HTMLDialogElement>) => {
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

  const toggleGenre = (id: number) => {
    setDraft((prev) => ({
      ...prev,
      genres: prev.genres.includes(id)
        ? prev.genres.filter((g) => g !== id)
        : [...prev.genres, id],
    }));
  };

  const handleReset = () => {
    setDraft({ ...DEFAULT_SWIPE_FILTERS, genres: [] });
  };

  const handleApplyClick = () => {
    const validGenreIds = getValidGenreIdsForMediaType(mediaType);
    onApply({
      genres: draft.genres.filter((id) => validGenreIds.has(id)),
      decade: draft.decade,
      runtime: mediaType === "tv" ? null : draft.runtime,
      minRating: draft.minRating,
    });
    onClose();
  };

  const genreOptions = mediaType === "tv" ? TV_GENRE_OPTIONS : MOVIE_GENRE_OPTIONS;
  const draftCount = countActiveSwipeFilters(draft, mediaType);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleDialogCancel}
      onClose={handleDialogClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      {...({ closedby: "any" } as Record<string, string>)}
      className="filters-dialog open:flex flex-col max-w-[540px] w-full mt-auto mb-0 mx-auto sm:my-auto bg-[#141313] text-[#e5e2e1] border border-b-0 sm:border-b border-white/10 rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden p-0 max-h-[90dvh]"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 shrink-0">
        <h2
          id={titleId}
          className="text-lg font-display font-semibold text-white"
        >
          Filters
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close filters"
          className="p-2 -mr-2 rounded-full text-white/45 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Body */}
      <div className="space-y-5 p-5 overflow-y-auto flex-1 custom-scrollbar">
        {/* Genres */}
        <div role="group" aria-labelledby={genresHeadingId}>
          <h3 id={genresHeadingId} className={SECTION_LABEL_CLASS}>
            Genres
          </h3>
          <div className="flex flex-wrap gap-2">
            {genreOptions.map((genre) => {
              const active = draft.genres.includes(genre.id);
              return (
                <button
                  key={genre.id}
                  type="button"
                  onClick={() => toggleGenre(genre.id)}
                  aria-pressed={active}
                  className={active ? CHIP_SELECTED_CLASS : CHIP_UNSELECTED_CLASS}
                >
                  {genre.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Era */}
        <div role="group" aria-labelledby={eraHeadingId}>
          <h3 id={eraHeadingId} className={SECTION_LABEL_CLASS}>
            Era
          </h3>
          <div className={SEGMENT_TRACK_CLASS}>
            {ERA_OPTIONS.map((era) => {
              const active = draft.decade === era.value;
              return (
                <button
                  key={era.label}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, decade: era.value }))}
                  aria-pressed={active}
                  className={`${SEGMENT_BASE_CLASS} ${
                    active
                      ? "bg-white text-black font-semibold shadow-sm"
                      : "text-white/50 hover:text-white/80 font-medium"
                  }`}
                >
                  {era.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Runtime (Movies only) */}
        {mediaType === "movie" && (
          <div role="group" aria-labelledby={runtimeHeadingId}>
            <h3 id={runtimeHeadingId} className={SECTION_LABEL_CLASS}>
              Runtime
            </h3>
            <div className={SEGMENT_TRACK_CLASS}>
              {RUNTIME_OPTIONS.map((rt) => {
                const active = draft.runtime === rt.value;
                return (
                  <button
                    key={rt.label}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, runtime: rt.value }))}
                    aria-pressed={active}
                    className={`${SEGMENT_BASE_CLASS} ${
                      active
                        ? "bg-white text-black font-semibold shadow-sm"
                        : "text-white/50 hover:text-white/80 font-medium"
                    }`}
                  >
                    {rt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Min Rating */}
        <div role="group" aria-labelledby={ratingHeadingId}>
          <h3 id={ratingHeadingId} className={SECTION_LABEL_CLASS}>
            Min Rating
          </h3>
          <div className={SEGMENT_TRACK_CLASS}>
            {MIN_RATING_OPTIONS.map((opt) => {
              const active = draft.minRating === opt.value;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, minRating: opt.value }))}
                  aria-pressed={active}
                  className={`${SEGMENT_BASE_CLASS} ${
                    active
                      ? "bg-white text-black font-semibold shadow-sm"
                      : "text-white/50 hover:text-white/80 font-medium"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4 border-t border-white/10 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={handleReset}
          disabled={draftCount === 0}
          className="text-xs font-medium text-white/45 hover:text-white transition-colors px-2 py-1.5 rounded cursor-pointer disabled:opacity-35 disabled:hover:text-white/45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
        >
          Reset
        </button>
        <button
          type="button"
          onClick={handleApplyClick}
          className="px-6 py-2 rounded-full text-xs font-semibold bg-white text-black hover:bg-white/90 transition-colors cursor-pointer active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
        >
          {draftCount > 0 ? `Apply · ${draftCount}` : "Apply"}
        </button>
      </div>
    </dialog>
  );
}
