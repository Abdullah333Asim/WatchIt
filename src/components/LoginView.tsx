import { useState, useEffect, useId, type FormEvent } from "react";
import { motion } from "motion/react";
import { Eye, EyeOff } from "lucide-react";
import { loginWithGoogle } from "../lib/firebase.ts";
import LogoAnimation from "./LogoAnimation";
import MovieNightIcon from "./MovieNightIcon";

function PosterColumn({
  posters,
  direction,
  delaySeconds = 0,
}: {
  posters: string[];
  direction: "up" | "down";
  delaySeconds?: number;
}) {
  const animClass = direction === "up" ? "poster-drift-up" : "poster-drift-down";
  return (
    <div className="relative overflow-hidden h-full">
      <div
        className={`flex flex-col ${animClass}`}
        style={delaySeconds !== 0 ? { animationDelay: `${delaySeconds}s` } : undefined}
      >
        {[0, 1].map((dupIdx) => (
          <div key={dupIdx} className="flex flex-col gap-3.5 pb-3.5 shrink-0">
            {posters.map((src, idx) => (
              <div
                key={`${dupIdx}-${idx}`}
                className="aspect-[2/3] w-full rounded-[10px] overflow-hidden bg-white/[0.04] border border-white/[0.06] shrink-0"
              >
                <img
                  src={src}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function LoginView({
  pendingRoomCode = null,
  onAuthSuccess,
  onNavigateHome,
}: {
  pendingRoomCode?: string | null;
  onAuthSuccess?: () => void;
  onNavigateHome?: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [isRegister, setIsRegister] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [posters, setPosters] = useState<string[]>([]);

  const usernameId = useId();
  const passwordId = useId();

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/public/posters", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : { posters: [] }))
      .then((data) => {
        if (!controller.signal.aborted && Array.isArray(data?.posters)) {
          setPosters(data.posters.filter((p: unknown) => typeof p === "string" && p.length > 0));
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const columns: [string[], string[], string[]] = [[], [], []];
  posters.forEach((url, idx) => {
    columns[idx % 3].push(url);
  });
  const hasPosters = posters.length >= 3;

  const handleGoogleLogin = async () => {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      await loginWithGoogle();
    } catch (err: any) {
      if (err.code === "auth/popup-closed-by-user") {
        setError("");
      } else {
        console.error(err);
        setError(err.message || "Google sign-in failed");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGuestAuth = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (loading) return;
    if (!username.trim() || !password) {
      setError("Please provide both username and password.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Authentication failed");
      }
      localStorage.setItem("guest_token", data.token);
      if (onAuthSuccess) {
        onAuthSuccess();
      } else {
        window.location.reload();
      }
    } catch (err: any) {
      setError(err.message || "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#0c0b0b] text-[#e5e2e1] font-sans selection:bg-white/10 grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] relative overflow-hidden">
      {/* Left Cinema Showcase (Desktop) */}
      <div className="hidden lg:flex relative overflow-hidden flex-col">
        {hasPosters ? (
          <div
            className="absolute inset-0 pointer-events-none select-none overflow-hidden"
            aria-hidden="true"
          >
            <div className="grid grid-cols-3 gap-3.5 -rotate-6 scale-110 opacity-45 h-[135%] -mt-[14%] px-4">
              <PosterColumn posters={columns[0]} direction="up" />
              <PosterColumn posters={columns[1]} direction="down" />
              <PosterColumn posters={columns[2]} direction="up" delaySeconds={-18} />
            </div>
          </div>
        ) : (
          <div
            className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_35%_35%,rgba(255,255,255,0.06)_0%,transparent_65%)]"
            aria-hidden="true"
          />
        )}

        {/* Seamless dark edge vignettes dissolving into the right auth surface */}
        <div
          className="absolute inset-0 bg-gradient-to-r from-black/30 via-black/40 to-[#0c0b0b] pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#0c0b0b] via-black/40 to-black/60 pointer-events-none"
          aria-hidden="true"
        />

        {/* Editorial Anchor */}
        <div className="relative z-10 p-12 mt-auto max-w-lg">
          <div className="mb-5">
            <LogoAnimation trigger={0} />
          </div>
          <h2 className="text-3xl xl:text-4xl font-display font-semibold tracking-tight text-white leading-[1.14]">
            Discover what
            <br />
            to watch next.
          </h2>
          <p className="text-white/50 text-sm mt-3 leading-relaxed max-w-sm">
            Curated films and series shaped quietly around your taste.
          </p>
        </div>
      </div>

      {/* Mobile Top Backdrop */}
      <div
        className="lg:hidden absolute inset-x-0 top-0 h-[30dvh] min-h-[210px] max-h-[280px] overflow-hidden pointer-events-none select-none z-0"
        aria-hidden="true"
      >
        {hasPosters ? (
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 -rotate-3 scale-110 opacity-35 px-2 -mt-4">
            {posters.slice(0, 12).map((src, idx) => (
              <div
                key={idx}
                className="aspect-[2/3] rounded-[8px] overflow-hidden bg-white/[0.04] border border-white/[0.06]"
              >
                <img
                  src={src}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="w-full h-full bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.06)_0%,transparent_70%)]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-[#0c0b0b]/65 to-[#0c0b0b]" />
      </div>

      {/* Right Frameless Auth Column */}
      <main className="relative z-10 flex items-center justify-center px-6 py-10 sm:px-12 min-h-[100dvh]">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-[360px]"
        >
          {/* Mobile Wordmark */}
          <div className="lg:hidden mb-10">
            <LogoAnimation trigger={0} />
          </div>

          {/* Contextual Movie Night Invite Banner */}
          {pendingRoomCode && (
            <div
              role="status"
              className="mb-6 rounded-[12px] bg-[#141313] border border-white/10 px-3.5 py-3 flex items-start gap-2.5 text-xs text-white/80 leading-relaxed"
            >
              <MovieNightIcon className="w-4 h-4 text-[#F5C518] shrink-0 mt-0.5" />
              <span>
                Sign in to join Movie Night room{" "}
                <strong className="font-mono font-semibold text-white tracking-wider">
                  {pendingRoomCode}
                </strong>
              </span>
            </div>
          )}

          {/* Crisp Left-Aligned Header */}
          <div className="mb-7">
            <h1 className="text-2xl font-display font-semibold tracking-tight text-white">
              {isRegister ? "Create guest account" : "Sign in"}
            </h1>
            <p className="text-sm text-white/45 mt-1.5">
              {isRegister
                ? "Pick a username and password for your guest account."
                : "Continue to your watchlist, ratings, and curator."}
            </p>
          </div>

          <form onSubmit={handleGuestAuth} className="space-y-4" noValidate>
            {error && (
              <motion.p
                role="alert"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-red-400 text-xs font-medium bg-red-500/10 border border-red-500/20 rounded-[10px] px-3 py-2.5"
              >
                {error}
              </motion.p>
            )}

            <div>
              <label
                htmlFor={usernameId}
                className="text-xs font-medium text-white/55 mb-1.5 block"
              >
                Username
              </label>
              <input
                id={usernameId}
                type="text"
                autoComplete="username"
                placeholder="Enter your username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={loading}
                className="w-full h-11 px-3.5 rounded-[12px] bg-white/[0.04] border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-white/35 focus:bg-white/[0.06] transition-colors disabled:opacity-50"
              />
            </div>

            <div>
              <label
                htmlFor={passwordId}
                className="text-xs font-medium text-white/55 mb-1.5 block"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id={passwordId}
                  type={showPassword ? "text" : "password"}
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading}
                  className="w-full h-11 pl-3.5 pr-11 rounded-[12px] bg-white/[0.04] border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-white/35 focus:bg-white/[0.06] transition-colors disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-[8px] flex items-center justify-center text-white/40 hover:text-white/80 hover:bg-white/[0.06] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-[12px] bg-white text-black font-semibold text-sm hover:bg-white/90 active:scale-[0.99] transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer mt-2 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
            >
              {loading
                ? isRegister
                  ? "Creating guest account..."
                  : "Signing in..."
                : isRegister
                ? "Create guest account"
                : "Sign in"}
            </button>
          </form>

          {/* Minimalist Divider */}
          <div className="flex items-center gap-3 text-xs text-white/30 my-6">
            <div className="flex-1 h-px bg-white/10" />
            <span>or</span>
            <div className="flex-1 h-px bg-white/10" />
          </div>

          {/* Google Sign-In */}
          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading}
            className="w-full h-11 rounded-[12px] bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-sm font-medium text-white transition-all flex items-center justify-center gap-2.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
            </svg>
            Continue with Google
          </button>

          {/* Mode Toggle */}
          <p className="mt-7 text-center text-sm text-white/45">
            {isRegister ? "Already have an account? " : "New to WatchIt? "}
            <button
              type="button"
              onClick={() => {
                setIsRegister((prev) => !prev);
                setError("");
              }}
              className="text-white font-medium hover:underline underline-offset-4 cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70 rounded-sm"
            >
              {isRegister ? "Sign in" : "Create guest account"}
            </button>
          </p>
          {onNavigateHome && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={onNavigateHome}
                className="text-xs text-white/40 hover:text-white/75 transition-colors cursor-pointer"
              >
                &larr; Browse WatchIt without signing in
              </button>
            </div>
          )}
        </motion.div>
      </main>
    </div>
  );
}
