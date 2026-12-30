import { motion } from "motion/react";

const STARTER_PROMPTS = [
  "Based on what I loved",
  "Pick from my Watchlist",
  "Under 2 hours tonight",
  "Dark sci-fi TV series",
] as const;

export default function ChatGateView({
  onOpenSignIn,
}: {
  onOpenSignIn: () => void;
}) {
  return (
    <div className="h-[calc(100dvh-160px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] md:h-[calc(100dvh-168px)] flex flex-col relative w-full">
      <h1 className="sr-only">AI Movie and TV Assistant Chat</h1>

      <div className="flex-1 flex flex-col items-center justify-center max-w-2xl mx-auto w-full px-4 pb-20">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="w-full flex flex-col items-center text-center"
        >
          <h2 className="text-2xl sm:text-3xl font-display font-semibold text-white tracking-tight">
            What are we watching today?
          </h2>
          <p className="text-sm text-white/45 mt-2 mb-6 max-w-md leading-relaxed">
            Sign in to chat with recommendations tailored to your watchlist and ratings.
          </p>

          {/* Locked Chat Composer mirroring ChatView's input pill */}
          <button
            type="button"
            onClick={onOpenSignIn}
            aria-label="Sign in to ask WatchIt AI for recommendations"
            className="group w-full bg-[#141313]/90 hover:bg-[#161515] backdrop-blur-md border border-white/10 hover:border-white/20 shadow-xl rounded-full p-1.5 pl-4 flex items-center gap-2 transition-all cursor-pointer active:scale-[0.995] focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
          >
            <span className="flex-1 min-w-0 text-left px-2 h-10 flex items-center text-sm sm:text-base text-white/35 group-hover:text-white/45 transition-colors truncate">
              Ask for a movie, vibe, or hidden gem...
            </span>
            <span className="shrink-0 h-10 px-4 sm:px-5 mr-0.5 rounded-full bg-white group-hover:bg-white/90 text-black text-xs sm:text-sm font-semibold inline-flex items-center justify-center transition-colors">
              Sign in
            </span>
          </button>

          {/* Starter Prompt Chips mirroring ChatView */}
          <div
            role="group"
            aria-label="Suggested prompts"
            className="mt-4 flex flex-wrap items-center justify-center gap-2"
          >
            {STARTER_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={onOpenSignIn}
                className="px-3.5 py-1.5 rounded-full text-xs font-medium bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-white/65 hover:text-white transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
              >
                {prompt}
              </button>
            ))}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
