export type MediaType = "movie" | "tv";
export type MediaFilter = "all" | "movie" | "tv";

export function isTvMedia(item?: { id?: string | null; media_type?: string | null } | null): boolean {
  if (!item) return false;
  return item.media_type === "tv" || String(item.id || "").startsWith("tv-");
}

export function getMediaType(item?: { id?: string | null; media_type?: string | null } | null): MediaType {
  return isTvMedia(item) ? "tv" : "movie";
}

export function getTmdbWebUrl(item: { id: string; media_type?: string | null }): string {
  const tv = isTvMedia(item);
  const rawId = tv && item.id.startsWith("tv-") ? item.id.slice(3) : item.id;
  return `https://www.themoviedb.org/${tv ? "tv" : "movie"}/${encodeURIComponent(rawId)}`;
}
