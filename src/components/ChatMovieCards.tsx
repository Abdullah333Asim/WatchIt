import { useState, memo } from "react";
import { Bookmark, Check, Play, Star, Film } from "lucide-react";
import { fetchWithUser, enqueueSwipeMutation, setLastSwipeOutcome } from "../lib/api";
import { isTvMedia, getMediaType, type MediaType } from "../lib/media";
import type { MovieSentiment } from "./SentimentPicker";

export type ChatMovieAction = "Watched" | "Watchlist" | "Pass";

export interface ChatMovie {
  id: string;
  title: string;
  year: number;
  genre: string;
  genres: string[];
  duration?: string;
  synopsis: string;
  overview: string;
  poster_url: string | null;
  poster: string | null;
  rating: number;
  imdb_id?: string | null;
  trailer_key?: string | null;
  media_type?: MediaType;
  userAction: ChatMovieAction | null;
  sentiment?: MovieSentiment | null;
}

interface ChatMovieCardsProps {
  movies: ChatMovie[];
  onActionChange: (movieId: string, nextAction: ChatMovieAction | null) => void;
  onSelectMovie: (movie: ChatMovie) => void;
  onWatchTrailer: (movie: ChatMovie) => void;
}

const latestChatActionSeq = new Map<string, number>();

export function toggleChatMovieSwipe(
  movie: ChatMovie,
  targetAction: ChatMovieAction,
  onOptimisticChange: (movieId: string, nextAction: ChatMovieAction | null) => void,
  extraMeta?: {
    duration?: string;
    synopsis?: string;
    imdb_id?: string | null;
    trailer_key?: string | null;
  }
) {
  const prevAction = movie.userAction;
  const isRemoving = prevAction === targetAction;
  const nextAction: ChatMovieAction | null = isRemoving ? null : targetAction;
  const actionSeq = (latestChatActionSeq.get(movie.id) ?? 0) + 1;
  latestChatActionSeq.set(movie.id, actionSeq);

  onOptimisticChange(movie.id, nextAction);

  const performRequest = async () => {
    if (isRemoving) {
      const res = await fetchWithUser(`/api/swipe/${encodeURIComponent(movie.id)}`, {
        method: "DELETE",
      });
      setLastSwipeOutcome(movie.id, { action: null, ok: res.ok });
      if (!res.ok) throw new Error(`Failed to remove status (${res.status})`);
      return;
    }

    const resolvedSynopsis =
      extraMeta?.synopsis ||
      (movie.synopsis && movie.synopsis !== "No synopsis available."
        ? movie.synopsis
        : movie.overview);

    const res = await fetchWithUser("/api/swipe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        movieId: movie.id,
        action: targetAction,
        movie: {
          id: movie.id,
          title: movie.title,
          year: movie.year,
          genre: movie.genre,
          genres: movie.genres,
          duration: extraMeta?.duration || movie.duration || "",
          synopsis: resolvedSynopsis,
          overview: resolvedSynopsis,
          poster_url: movie.poster_url ?? movie.poster,
          rating: movie.rating,
          imdb_id: extraMeta?.imdb_id ?? movie.imdb_id ?? null,
          trailer_key: extraMeta?.trailer_key ?? movie.trailer_key ?? null,
          media_type: getMediaType(movie),
        },
      }),
    });
    setLastSwipeOutcome(movie.id, { action: targetAction, ok: res.ok });
    if (!res.ok) throw new Error(`Failed to save status (${res.status})`);
  };

  return enqueueSwipeMutation(movie.id, performRequest)
    .then(() => {
      window.dispatchEvent(new Event("watchit:swipes-updated"));
      window.dispatchEvent(
        new CustomEvent("watchit:swipe-saved", {
          detail: { movieId: movie.id, action: nextAction ?? "Undo" },
        })
      );
    })
    .catch((err) => {
      console.error("Chat movie action failed:", err);
      setLastSwipeOutcome(movie.id, { action: nextAction, ok: false });
      if (latestChatActionSeq.get(movie.id) === actionSeq) {
        onOptimisticChange(movie.id, prevAction);
      }
    });
}

const ChatMovieCard = memo(function ChatMovieCard({
  movie,
  onActionChange,
  onSelectMovie,
  onWatchTrailer,
}: {
  movie: ChatMovie;
  onActionChange: (movieId: string, nextAction: ChatMovieAction | null) => void;
  onSelectMovie: (movie: ChatMovie) => void;
  onWatchTrailer: (movie: ChatMovie) => void;
}) {
  const [imgError, setImgError] = useState(false);
  const posterSrc = movie.poster_url || movie.poster;
  const isWatchlist = movie.userAction === "Watchlist";
  const isWatched = movie.userAction === "Watched";

  return (
    <div className="w-[155px] sm:w-[170px] shrink-0 snap-start rounded-[12px] bg-[#141313] border border-white/10 overflow-hidden hover:border-white/25 transition-colors flex flex-col">
      {/* Clickable Poster */}
      <button
        type="button"
        onClick={() => onSelectMovie(movie)}
        aria-label={`Inspect ${movie.title}`}
        className="group relative aspect-[2/3] w-full overflow-hidden bg-white/[0.04] flex items-center justify-center text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70"
      >
        {posterSrc && !imgError ? (
          <img
            src={posterSrc}
            alt={movie.title}
            loading="lazy"
            decoding="async"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />
        ) : (
          <Film className="w-6 h-6 text-white/25" aria-hidden="true" />
        )}

        {/* TV Badge */}
        {isTvMedia(movie) && (
          <span className="absolute top-2 left-2 z-10 pointer-events-none px-1.5 py-0.5 rounded bg-black/80 md:bg-black/70 md:backdrop-blur-sm border border-white/15 text-[10px] font-semibold uppercase tracking-wider text-white/85 leading-none">
            TV
          </span>
        )}

        {/* Bottom gradient for readable year + rating */}
        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/90 via-black/45 to-transparent pointer-events-none" />

        <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-1.5 pointer-events-none">
          {movie.year > 0 ? (
            <span className="text-[11px] font-medium text-white/75">{movie.year}</span>
          ) : (
            <span />
          )}
          {movie.rating > 0 && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] bg-black/80 md:bg-black/70 md:backdrop-blur-sm border border-white/10 text-[11px] font-semibold text-white">
              <Star className="w-2.5 h-2.5 text-[#F5C518] fill-[#F5C518]" aria-hidden="true" />
              {movie.rating.toFixed(1)}
            </span>
          )}
        </div>
      </button>

      {/* Clickable Title */}
      <button
        type="button"
        onClick={() => onSelectMovie(movie)}
        title={movie.title}
        className="text-left text-xs font-semibold text-white hover:text-white/85 leading-snug px-2.5 pt-2 line-clamp-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70"
      >
        {movie.title}
      </button>

      {/* Quick Action Bar */}
      <div className="px-2.5 pb-2.5 pt-2 mt-auto flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => toggleChatMovieSwipe(movie, "Watchlist", onActionChange)}
          aria-pressed={isWatchlist}
          title={isWatchlist ? "Remove from Watchlist" : "Add to Watchlist"}
          className={`flex-1 min-w-0 h-7 px-2 rounded-full text-[11px] inline-flex items-center justify-center gap-1 transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-1 ${
            isWatchlist
              ? "bg-white text-black font-semibold"
              : "bg-white/[0.06] text-white/75 hover:bg-white/15 hover:text-white font-medium"
          }`}
        >
          <Bookmark
            className={`w-3 h-3 shrink-0 ${isWatchlist ? "fill-current" : ""}`}
            aria-hidden="true"
          />
          <span className="truncate">{isWatchlist ? "Saved" : "Watchlist"}</span>
        </button>

        <button
          type="button"
          onClick={() => toggleChatMovieSwipe(movie, "Watched", onActionChange)}
          aria-pressed={isWatched}
          aria-label={isWatched ? `Remove ${movie.title} from Watched` : `Mark ${movie.title} as Watched`}
          title="Watched"
          className={`w-7 h-7 rounded-full shrink-0 flex items-center justify-center transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-1 ${
            isWatched
              ? "bg-white text-black"
              : "bg-white/[0.06] text-white/60 hover:bg-white/15 hover:text-white"
          }`}
        >
          <Check className="w-3.5 h-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onWatchTrailer(movie)}
          aria-label={`Watch trailer for ${movie.title}`}
          title="Watch Trailer"
          className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center bg-white/[0.06] text-white/65 hover:bg-white/15 hover:text-white transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-1"
        >
          <Play className="w-3 h-3 fill-current ml-0.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
});

const ChatMovieCards = memo(function ChatMovieCards({
  movies,
  onActionChange,
  onSelectMovie,
  onWatchTrailer,
}: ChatMovieCardsProps) {
  if (!movies || movies.length === 0) return null;

  return (
    <div
      className="flex gap-3 overflow-x-auto pb-2 snap-x custom-scrollbar"
      role="group"
      aria-label="Recommended titles"
    >
      {movies.map((movie) => (
        <ChatMovieCard
          key={movie.id}
          movie={movie}
          onActionChange={onActionChange}
          onSelectMovie={onSelectMovie}
          onWatchTrailer={onWatchTrailer}
        />
      ))}
    </div>
  );
});

export default ChatMovieCards;
