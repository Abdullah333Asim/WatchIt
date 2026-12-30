import { useId, useRef } from "react";
import { Heart, Meh, ThumbsDown } from "lucide-react";
import {
  fetchWithUser,
  isUserAuthenticated,
  enqueueSwipeMutation,
  getLatestSwipeMutationSeq,
  getLastSwipeOutcome,
  setLastSwipeOutcome,
} from "../lib/api";
import { updateGuestSentiment } from "../lib/guestStore";

export type MovieSentiment = "loved" | "meh" | "disliked";

export interface SentimentMovieFallback {
  id: string;
  title: string;
  year?: number;
  genre?: string;
  genres?: string[];
  duration?: string;
  synopsis?: string;
  overview?: string;
  poster_url?: string | null;
  poster?: string | null;
  rating?: number;
  imdb_id?: string | null;
  trailer_key?: string | null;
  media_type?: "movie" | "tv";
}

export interface SaveMovieSentimentOptions {
  movie?: SentimentMovieFallback;
}

export function saveMovieSentiment(
  movieId: string,
  sentiment: MovieSentiment | null,
  options?: SaveMovieSentimentOptions
): Promise<void> {
  if (!isUserAuthenticated()) {
    updateGuestSentiment(movieId, sentiment, options?.movie);
    return Promise.resolve();
  }

  return enqueueSwipeMutation(movieId, async (seq) => {
    // Yield to any newer swipe or sentiment mutation already queued for this movie
    if (getLatestSwipeMutationSeq(movieId) !== seq) {
      return;
    }

    // If an immediately preceding Watched write failed and rolled back, do not send a doomed PATCH
    const lastOutcome = getLastSwipeOutcome(movieId);
    if (lastOutcome && lastOutcome.action === "Watched" && !lastOutcome.ok) {
      throw new Error("Watched status did not finish saving");
    }

    const sendPatch = () =>
      fetchWithUser(`/api/swipe/${encodeURIComponent(movieId)}/sentiment`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sentiment }),
      });

    let res = await sendPatch();

    // Single bounded retry on transient 503 (e.g. Neon cold-start wake-up), only if still latest
    if (res.status === 503 && getLatestSwipeMutationSeq(movieId) === seq) {
      await new Promise((resolve) => setTimeout(resolve, 800));
      if (getLatestSwipeMutationSeq(movieId) !== seq) {
        return;
      }
      res = await sendPatch();
    }

    // If the Watched row is missing (404) and no newer mutation superseded this update,
    // upsert Watched + sentiment atomically via POST /api/swipe.
    if (res.status === 404 && getLatestSwipeMutationSeq(movieId) === seq) {
      const fallbackRes = await fetchWithUser("/api/swipe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          movieId,
          action: "Watched",
          sentiment,
          ...(options?.movie ? { movie: options.movie } : {}),
        }),
      });
      if (!fallbackRes.ok) {
        throw new Error(`Failed to save sentiment (${fallbackRes.status})`);
      }
      setLastSwipeOutcome(movieId, { action: "Watched", ok: true });
      window.dispatchEvent(new Event("watchit:swipes-updated"));
      window.dispatchEvent(
        new CustomEvent("watchit:swipe-saved", {
          detail: { movieId, action: "Watched" },
        })
      );
      window.dispatchEvent(
        new CustomEvent("watchit:sentiment-updated", {
          detail: { movieId, sentiment },
        })
      );
      return;
    }

    if (!res.ok) {
      throw new Error(`Failed to save sentiment (${res.status})`);
    }

    window.dispatchEvent(new Event("watchit:swipes-updated"));
    window.dispatchEvent(
      new CustomEvent("watchit:sentiment-updated", {
        detail: { movieId, sentiment },
      })
    );
  });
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
  movie?: SentimentMovieFallback;
  label?: string;
  compact?: boolean;
}

export default function SentimentPicker({
  movieId,
  value,
  onChange,
  movie,
  label = "Your Take",
  compact = false,
}: SentimentPickerProps) {
  const labelId = useId();
  const latestRequestByMovieRef = useRef<Map<string, number>>(new Map());

  const handleSelect = (option: MovieSentiment) => {
    const prevValue = value;
    const next = value === option ? null : option;
    const requestId = (latestRequestByMovieRef.current.get(movieId) ?? 0) + 1;
    latestRequestByMovieRef.current.set(movieId, requestId);

    onChange(next);
    saveMovieSentiment(movieId, next, movie ? { movie } : undefined).catch((err) => {
      console.error("Failed to save sentiment:", err);
      if (latestRequestByMovieRef.current.get(movieId) === requestId) {
        onChange(prevValue);
      }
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
