import { useState, useEffect, useRef, useId, type PointerEvent, type SyntheticEvent } from "react";
import { X } from "lucide-react";

export type VibePreset = "mind-bending" | "cozy" | "hidden-gems" | "adrenaline" | "acclaimed";
export type DecadeFilter = "2020s" | "2010s" | "2000s" | "1990s" | "classic";
export type MaxRuntimeFilter = 90 | 120;

export interface SwipeFilters {
  vibe: VibePreset | null;
  genres: number[];
  decade: DecadeFilter | null;
  maxRuntime: MaxRuntimeFilter | null;
}

export const DEFAULT_SWIPE_FILTERS: SwipeFilters = {
  vibe: null,
  genres: [],
  decade: null,
  maxRuntime: null,
};

export function countActiveSwipeFilters(filters: SwipeFilters): number {
  return (
    (filters.vibe ? 1 : 0) +
    filters.genres.length +
    (filters.decade ? 1 : 0) +
    (filters.maxRuntime !== null ? 1 : 0)
  );
}

export function buildMoviesQueryUrl(page: number, filters: SwipeFilters): string {
  const params = new URLSearchParams({ page: String(page) });
  if (filters.vibe) params.set("vibe", filters.vibe);
  if (filters.genres.length > 0) params.set("genres", filters.genres.join(","));
  if (filters.decade) params.set("decade", filters.decade);
  if (filters.maxRuntime !== null) params.set("maxRuntime", String(filters.maxRuntime));
  return `/api/movies?${params.toString()}`;
}

const VIBE_OPTIONS: { value: VibePreset; label: string }[] = [
  { value: "mind-bending", label: "Mind-Bending" },
  { value: "cozy", label: "Cozy" },
  { value: "hidden-gems", label: "Hidden Gems" },
  { value: "adrenaline", label: "Adrenaline" },
  { value: "acclaimed", label: "Acclaimed" },
];

const GENRE_OPTIONS: { id: number; label: string }[] = [
  { id: 28, label: "Action" },
  { id: 35, label: "Comedy" },
  { id: 18, label: "Drama" },
  { id: 878, label: "Sci-Fi" },
  { id: 53, label: "Thriller" },
  { id: 27, label: "Horror" },
  { id: 10749, label: "Romance" },
  { id: 16, label: "Animation" },
  { id: 9648, label: "Mystery" },
  { id: 80, label: "Crime" },
];

const ERA_OPTIONS: { value: DecadeFilter | null; label: string }[] = [
  { value: null, label: "Any" },
  { value: "2020s", label: "2020s" },
  { value: "2010s", label: "2010s" },
  { value: "2000s", label: "2000s" },
  { value: "1990s", label: "90s" },
  { value: "classic", label: "Classic" },
];

const RUNTIME_OPTIONS: { value: MaxRuntimeFilter | null; label: string }[] = [
  { value: null, label: "Any" },
  { value: 90, label: "≤ 90m" },
  { value: 120, label: "≤ 2h" },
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
  "flex-1 py-1.5 px-2 rounded-full text-xs text-center whitespace-nowrap transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2";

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
  filters: SwipeFilters;
  onClose: () => void;
  onApply: (nextFilters: SwipeFilters) => void;
}

export default function SwipeFiltersModal({
  isOpen,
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
  const vibeHeadingId = `${idPrefix}-vibe`;
  const genresHeadingId = `${idPrefix}-genres`;
  const eraHeadingId = `${idPrefix}-era`;
  const runtimeHeadingId = `${idPrefix}-runtime`;

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setDraft({
        vibe: filters.vibe,
        genres: [...filters.genres],
        decade: filters.decade,
        maxRuntime: filters.maxRuntime,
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

  const toggleVibe = (value: VibePreset) => {
    setDraft((prev) => ({
      ...prev,
      vibe: prev.vibe === value ? null : value,
    }));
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
    const empty: SwipeFilters = { ...DEFAULT_SWIPE_FILTERS, genres: [] };
    setDraft(empty);
  };

  const handleApplyClick = () => {
    onApply({
      vibe: draft.vibe,
      genres: [...draft.genres],
      decade: draft.decade,
      maxRuntime: draft.maxRuntime,
    });
    onClose();
  };

  const draftCount = countActiveSwipeFilters(draft);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleDialogCancel}
      onClose={handleDialogClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      {...({ closedby: "any" } as Record<string, string>)}
      className="filters-dialog open:flex flex-col max-w-md w-full mt-auto mb-0 mx-auto sm:my-auto bg-[#141313] text-[#e5e2e1] border border-b-0 sm:border-b border-white/10 rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden p-0 max-h-[90dvh]"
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
        {/* Vibe */}
        <div role="group" aria-labelledby={vibeHeadingId}>
          <h3 id={vibeHeadingId} className={SECTION_LABEL_CLASS}>
            Vibe
          </h3>
          <div className="flex flex-wrap gap-2">
            {VIBE_OPTIONS.map((vibe) => {
              const active = draft.vibe === vibe.value;
              return (
                <button
                  key={vibe.value}
                  type="button"
                  onClick={() => toggleVibe(vibe.value)}
                  aria-pressed={active}
                  className={active ? CHIP_SELECTED_CLASS : CHIP_UNSELECTED_CLASS}
                >
                  {vibe.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Genres */}
        <div role="group" aria-labelledby={genresHeadingId}>
          <h3 id={genresHeadingId} className={SECTION_LABEL_CLASS}>
            Genres
          </h3>
          <div className="flex flex-wrap gap-2">
            {GENRE_OPTIONS.map((genre) => {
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

        {/* Runtime */}
        <div role="group" aria-labelledby={runtimeHeadingId}>
          <h3 id={runtimeHeadingId} className={SECTION_LABEL_CLASS}>
            Runtime
          </h3>
          <div className={SEGMENT_TRACK_CLASS}>
            {RUNTIME_OPTIONS.map((rt) => {
              const active = draft.maxRuntime === rt.value;
              return (
                <button
                  key={rt.label}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, maxRuntime: rt.value }))}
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
