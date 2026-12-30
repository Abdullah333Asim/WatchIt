import { useState, useEffect } from "react";
import { Star } from "lucide-react";
import { fetchOptionalAuth } from "../lib/api";

export interface EditorialReview {
  id?: string;
  author: string;
  content: string;
  rating?: number | null;
}

const reviewsCache = new Map<string, EditorialReview[]>();

function getInitial(name: string): string {
  const trimmed = (name || "").trim();
  if (!trimmed) return "?";
  const match = trimmed.match(/[A-Za-z0-9]/);
  return (match ? match[0] : trimmed[0]).toUpperCase();
}

function ReviewCard({ review }: { review: EditorialReview }) {
  const [expanded, setExpanded] = useState(false);
  const content = (review.content || "").trim();
  const isLong = content.length > 260 || content.split(/\r?\n/).length > 4;

  return (
    <article className="bg-white/[0.03] border border-white/[0.07] rounded-[12px] p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            aria-hidden="true"
            className="w-7 h-7 rounded-full bg-white/[0.09] text-xs font-semibold text-white/80 flex items-center justify-center shrink-0"
          >
            {getInitial(review.author)}
          </div>
          <span className="text-sm font-medium text-white truncate">
            {review.author || "Anonymous"}
          </span>
        </div>

        {typeof review.rating === "number" && Number.isFinite(review.rating) && review.rating > 0 && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-white/85 shrink-0 tabular-nums">
            <Star className="w-3 h-3 text-[#F5C518] fill-[#F5C518]" aria-hidden="true" />
            <span>{Number.isInteger(review.rating) ? review.rating : review.rating.toFixed(1)}</span>
            <span className="text-white/40 font-normal">/10</span>
          </span>
        )}
      </div>

      <p
        className={`text-[13px] text-white/70 leading-relaxed whitespace-pre-line ${
          expanded ? "" : "line-clamp-4"
        }`}
      >
        {content}
      </p>

      {isLong && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((prev) => !prev);
          }}
          className="text-xs font-medium text-white/50 hover:text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 rounded"
        >
          {expanded ? "Show less" : "Read more"}
        </button>
      )}
    </article>
  );
}

export default function UserReviews({ movieId }: { movieId: string }) {
  const [reviews, setReviews] = useState<EditorialReview[]>(() => reviewsCache.get(movieId) ?? []);
  const [loading, setLoading] = useState<boolean>(() => !reviewsCache.has(movieId));

  useEffect(() => {
    const cached = reviewsCache.get(movieId);
    if (cached) {
      setReviews(cached);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    fetchOptionalAuth(`/api/movies/${encodeURIComponent(movieId)}/reviews`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (controller.signal.aborted) return;
        const normalized: EditorialReview[] = Array.isArray(data)
          ? data
              .filter((r: any) => r && typeof r.content === "string" && r.content.trim().length > 0)
              .map((r: any, idx: number) => ({
                id: r.id ? String(r.id) : `${movieId}-${idx}`,
                author: typeof r.author === "string" && r.author.trim() ? r.author.trim() : "Anonymous",
                content: r.content.trim(),
                rating:
                  typeof r.rating === "number" && Number.isFinite(r.rating) && r.rating > 0
                    ? r.rating
                    : null,
              }))
          : [];
        reviewsCache.set(movieId, normalized);
        setReviews(normalized);
        setLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setReviews([]);
        setLoading(false);
      });

    return () => controller.abort();
  }, [movieId]);

  if (loading) {
    return (
      <div className="space-y-3 pt-4 border-t border-white/10">
        <h3 className="text-[11px] font-medium uppercase tracking-widest text-white/40">
          User Reviews
        </h3>
        <div className="animate-pulse space-y-2.5">
          <div className="bg-white/[0.03] border border-white/[0.06] rounded-[12px] p-4 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-full bg-white/10" />
              <div className="h-3 w-24 rounded bg-white/10" />
            </div>
            <div className="h-3 w-full rounded bg-white/[0.06]" />
            <div className="h-3 w-4/5 rounded bg-white/[0.06]" />
          </div>
        </div>
      </div>
    );
  }

  if (reviews.length === 0) return null;

  return (
    <div className="space-y-3 pt-4 border-t border-white/10">
      <h3 className="text-[11px] font-medium uppercase tracking-widest text-white/40">
        User Reviews
      </h3>
      <div className="space-y-3">
        {reviews.map((review, idx) => (
          <ReviewCard key={review.id || idx} review={review} />
        ))}
      </div>
    </div>
  );
}
