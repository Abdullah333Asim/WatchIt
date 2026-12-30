import {
  useState,
  useEffect,
  useRef,
  useId,
  type FormEvent,
  type PointerEvent,
  type SyntheticEvent,
} from "react";
import { X, Eye, EyeOff, Loader2 } from "lucide-react";
import { loginWithGoogle } from "../lib/firebase.ts";
import { hasGuestSwipes } from "../lib/guestStore";

export type SignInReason =
  | "header"
  | "chat"
  | "profile"
  | "movie-night"
  | "public-profile";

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

function getReasonCopy(reason: SignInReason, isRegister: boolean): string {
  switch (reason) {
    case "chat":
      return isRegister
        ? "Create a guest account to chat with recommendations tailored to your taste."
        : "Continue to chat with recommendations tailored to your taste.";
    case "movie-night":
      return isRegister
        ? "Create a guest account to host or join a Movie Night room."
        : "Sign in to host or join a Movie Night room.";
    case "profile":
      return isRegister
        ? "Create a guest account to sync your library across devices."
        : "Sync your library across devices and share your profile.";
    case "public-profile":
      return isRegister
        ? "Create a guest account to save titles to your watchlist."
        : "Sign in to save titles to your watchlist.";
    case "header":
    default:
      return isRegister
        ? "Create a guest account to sync your library, chat, and host Movie Night."
        : "Sync your library, unlock AI Chat, and join Movie Night.";
  }
}

interface SignInModalProps {
  isOpen: boolean;
  reason?: SignInReason;
  onClose: () => void;
  onAuthSuccess: () => void;
}

export default function SignInModal({
  isOpen,
  reason = "header",
  onClose,
  onAuthSuccess,
}: SignInModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [isRegister, setIsRegister] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [hasLocalData, setHasLocalData] = useState(false);

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const isOpenRef = useRef(isOpen);
  const pressedOutsideRef = useRef(false);

  const titleId = useId();

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setError("");
      setLoading(false);
      setHasLocalData(hasGuestSwipes());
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

  const handleDialogCancel = (e: SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    if (!loading) onClose();
  };

  const handleDialogClose = () => {
    if (isOpenRef.current) {
      onClose();
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLDialogElement>) => {
    if (loading) return;
    if (typeof HTMLDialogElement !== "undefined" && "closedBy" in HTMLDialogElement.prototype) {
      return;
    }
    const dialog = dialogRef.current;
    if (!dialog) return;
    pressedOutsideRef.current = isPointerOutsideDialog(e, dialog);
  };

  const handlePointerUp = (e: PointerEvent<HTMLDialogElement>) => {
    if (loading) return;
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

  const handleGoogleLogin = async () => {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      await loginWithGoogle();
      isOpenRef.current = false;
      onAuthSuccess();
    } catch (err: any) {
      if (err?.code === "auth/popup-closed-by-user") {
        setError("");
      } else {
        console.error(err);
        setError(err?.message || "Google sign-in failed.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCredentialAuth = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!username.trim() || !password) {
      setError("Please enter both your username and password.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "Authentication failed.");
      }
      localStorage.setItem("guest_token", data.token);
      setPassword("");
      isOpenRef.current = false;
      onAuthSuccess();
    } catch (err: any) {
      setError(err?.message || "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleDialogCancel}
      onClose={handleDialogClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      {...({ closedby: "any" } as Record<string, string>)}
      className="signin-dialog open:flex flex-col rounded-2xl bg-[#111111]/95 backdrop-blur-xl text-[#e5e2e1] border border-white/10 w-[calc(100%-2rem)] max-w-[390px] m-auto p-0 shadow-2xl overflow-hidden max-h-[90dvh] z-[75]"
    >
      <div className="p-6 overflow-y-auto custom-scrollbar">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-5">
          <div>
            <h2
              id={titleId}
              className="text-xl font-display font-semibold tracking-tight text-white"
            >
              {isRegister ? "Create guest account" : "Sign in"}
            </h2>
            <p className="text-xs text-white/45 mt-1 leading-relaxed">
              {getReasonCopy(reason, isRegister)}
            </p>
            {hasLocalData && (
              <p className="text-[11px] text-white/35 mt-1.5">
                Titles saved in this browser will sync automatically.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => !loading && onClose()}
            aria-label="Close sign in dialog"
            className="w-8 h-8 -mt-1 -mr-1.5 rounded-full text-white/45 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {error && (
          <p
            role="alert"
            className="mb-4 text-red-400 text-xs font-medium bg-red-500/10 border border-red-500/20 rounded-[10px] px-3 py-2.5"
          >
            {error}
          </p>
        )}

        {/* Google Sign-In */}
        <button
          type="button"
          autoFocus
          onClick={handleGoogleLogin}
          disabled={loading}
          className="w-full h-11 rounded-[12px] bg-white hover:bg-white/90 text-black text-sm font-semibold transition-all flex items-center justify-center gap-2.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              className="w-4 h-4 shrink-0"
              aria-hidden="true"
            >
              <path
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                fill="#4285F4"
              />
              <path
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                fill="#34A853"
              />
              <path
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                fill="#FBBC05"
              />
              <path
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                fill="#EA4335"
              />
            </svg>
          )}
          <span>Continue with Google</span>
        </button>

        {/* Divider */}
        <div className="flex items-center gap-3 text-xs text-white/30 my-5">
          <div className="flex-1 h-px bg-white/10" />
          <span>or</span>
          <div className="flex-1 h-px bg-white/10" />
        </div>

        {/* Account Credentials Form */}
        <form onSubmit={handleCredentialAuth} className="space-y-3.5">
          <div>
            <label
              htmlFor="watchit-signin-username"
              className="text-xs font-medium text-white/55 mb-1.5 block"
            >
              Username
            </label>
            <input
              id="watchit-signin-username"
              name="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              required
              placeholder="Enter your username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={loading}
              className="w-full h-11 px-3.5 rounded-[12px] bg-white/[0.04] border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-white/35 focus:bg-white/[0.06] transition-colors disabled:opacity-50"
            />
          </div>

          <div>
            <label
              htmlFor="watchit-signin-password"
              className="text-xs font-medium text-white/55 mb-1.5 block"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="watchit-signin-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete={isRegister ? "new-password" : "current-password"}
                enterKeyHint="done"
                required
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
            className="w-full h-11 rounded-[12px] bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-white font-semibold text-sm active:scale-[0.99] transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer mt-1 focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
          >
            {loading
              ? isRegister
                ? "Creating guest account..."
                : "Signing in..."
              : isRegister
              ? "Create guest account"
              : "Sign In"}
          </button>
        </form>

        {/* Mode Toggle */}
        <p className="mt-5 text-center text-xs text-white/45">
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
      </div>
    </dialog>
  );
}
