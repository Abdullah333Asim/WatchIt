import { useId } from "react";
import { Heart, Meh, ThumbsDown } from "lucide-react";
import { fetchWithUser } from "../lib/api";

export type MovieSentiment = "loved" | "meh" | "disliked";

const inFlightSentimentByMovie = new Map<string, Promise<void>>();

export function saveMovieSentiment(
  movieId: string,
  sentiment: MovieSentiment | null
): Promise<void> {
  const prev = inFlightSentimentByMovie.get(movieId) ?? Promise.resolve();
  const next: Promise<void> = prev
    .catch(() => {})
    .then(async () => {
      const res = await fetchWithUser(
        `/api/swipe/${encodeURIComponent(movieId)}/sentiment`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sentiment }),
        }
      );
      if (!res.ok) {
        throw new Error(`Failed to save sentiment (${res.status})`);
      }
      window.dispatchEvent(new Event("watchit:swipes-updated"));
      window.dispatchEvent(
        new CustomEvent("watchit:sentiment-updated", {
          detail: { movieId, sentiment },
        })
      );
    })
    .finally(() => {
      if (inFlightSentimentByMovie.get(movieId) === next) {
        inFlightSentimentByMovie.delete(movieId);
      }
    });
  inFlightSentimentByMovie.set(movieId, next);
  return next;
}

export function SentimentCornerBadge({
  sentiment,
}: {
  sentiment?: MovieSentiment | null;
}) {
  if (sentiment !== "loved" && sentiment !== "disliked") return null;
  const label = sentiment === "loved" ? "Loved" : "Disliked";
  return (
    <div
      className="absolute top-1.5 right-1.5 z-10 pointer-events-none w-6 h-6 rounded-full bg-black/75 backdrop-blur-sm border border-white/10 flex items-center justify-center shadow-md"
      role="img"
      aria-label={label}
      title={label}
    >
      {sentiment === "loved" ? (
        <Heart className="w-3 h-3 text-red-500 fill-red-500" aria-hidden="true" />
      ) : (
        <ThumbsDown className="w-3 h-3 text-white/85" aria-hidden="true" />
      )}
    </div>
  );
}

const OPTIONS: { value: MovieSentiment; label: string; icon: typeof Heart }[] = [
  { value: "loved", label: "Loved", icon: Heart },
  { value: "meh", label: "Meh", icon: Meh },
  { value: "disliked", label: "Disliked", icon: ThumbsDown },
];

interface SentimentPickerProps {
  movieId: string;
  value: MovieSentiment | null;
  onChange: (next: MovieSentiment | null) => void;
  label?: string;
  compact?: boolean;
}

export default function SentimentPicker({
  movieId,
  value,
  onChange,
  label = "Your Take",
  compact = false,
}: SentimentPickerProps) {
  const labelId = useId();

  const handleSelect = (option: MovieSentiment) => {
    const prevValue = value;
    const next = value === option ? null : option;
    onChange(next);
    saveMovieSentiment(movieId, next).catch((err) => {
      console.error("Failed to save sentiment:", err);
      onChange(prevValue);
    });
  };

  return (
    <div className={compact ? "space-y-1.5" : "space-y-2.5"}>
      <h3
        id={labelId}
        className={
          compact
            ? "text-[11px] font-semibold uppercase tracking-wider text-white/40"
            : "text-[11px] font-medium uppercase tracking-widest text-white/40"
        }
      >
        {label}
      </h3>
      <div
        role="group"
        aria-labelledby={labelId}
        className="inline-flex max-w-full items-center gap-1 bg-white/[0.04] p-1 rounded-full border border-white/10"
      >
        {OPTIONS.map(({ value: optionValue, label: optionLabel, icon: Icon }) => {
          const active = value === optionValue;
          return (
            <button
              key={optionValue}
              type="button"
              onClick={() => handleSelect(optionValue)}
              aria-pressed={active}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full text-xs whitespace-nowrap transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2 ${
                active
                  ? "bg-white text-black font-semibold shadow-sm"
                  : "text-white/55 hover:text-white hover:bg-white/[0.06] font-medium"
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 shrink-0 ${
                  active && optionValue === "loved" ? "text-red-500 fill-red-500" : ""
                }`}
                aria-hidden="true"
              />
              {optionLabel}
            </button>
          );
        })}
      </div>
    </div>
  );
}
