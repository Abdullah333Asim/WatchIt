import type { MediaType } from "./media";

export const PENDING_ROOM_STORAGE_KEY = "watchit_pending_room";

export interface RoomMovie {
  id: string;
  title: string;
  year: number;
  genre: string;
  genres?: string[];
  duration: string;
  synopsis: string;
  overview?: string;
  poster_url: string;
  poster?: string;
  rating: number;
  imdb_id?: string | null;
  trailer_key?: string | null;
  media_type?: MediaType;
}

export interface RoomParticipant {
  id: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
}

export interface RoomMatch {
  movieId: string;
  movie: RoomMovie;
  matchedAt: string;
  yesUserIds: string[];
}

export interface RoomMeta {
  id?: string;
  code: string;
  hostId: string;
  mediaType: MediaType;
  status: string;
  createdAt: string;
}

export interface RoomStatePayload {
  room: RoomMeta;
  participants: RoomParticipant[];
  deck?: RoomMovie[];
  myVotes: Record<string, "yes" | "no">;
  matches: RoomMatch[];
  voteCounts?: Record<string, number>;
}

export interface RoomVoteResponse {
  success: boolean;
  isMatch: boolean;
  matchedMovie?: RoomMovie;
  matches: RoomMatch[];
  voteCounts?: Record<string, number>;
}

export function sanitizeRoomCode(raw: string): string {
  return (raw || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function parseRoomCodeFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/room\/([^/?#]+)\/?$/i);
  if (!match) return null;
  try {
    const cleaned = sanitizeRoomCode(decodeURIComponent(match[1]));
    return cleaned.length >= 4 && cleaned.length <= 12 ? cleaned : null;
  } catch {
    const cleaned = sanitizeRoomCode(match[1]);
    return cleaned.length >= 4 && cleaned.length <= 12 ? cleaned : null;
  }
}

export function getMobilePosterUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  return url.replace(
    /^(https?:\/\/image\.tmdb\.org\/t\/p\/)(?:original|w780|w1280)(\/)/i,
    "$1w500$2"
  );
}

function legacyCopyText(text: string): boolean {
  if (typeof document === "undefined") return false;
  const previousFocus =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;inset-block-start:0;opacity:0;pointer-events:none;";
  document.body.append(field);
  field.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to synchronous execCommand copy
  }
  return legacyCopyText(text);
}

export function getInitial(name: string): string {
  const trimmed = (name || "").trim();
  if (!trimmed) return "?";
  const match = trimmed.match(/[A-Za-z0-9]/);
  return (match ? match[0] : trimmed[0]).toUpperCase();
}
