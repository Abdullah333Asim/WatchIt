import { useState, useEffect } from "react";
import { fetchWithUser } from "../lib/api";

export interface WatchProviderItem {
  provider_id: number;
  provider_name: string;
  logo_path: string;
}

export interface ProviderData {
  region: string;
  isFallback: boolean;
  link: string | null;
  flatrate: WatchProviderItem[];
  rent: WatchProviderItem[];
  buy: WatchProviderItem[];
}

const REGION_OPTIONS = [
  { value: "AUTO", label: "Auto" },
  { value: "US", label: "US" },
  { value: "GB", label: "GB" },
  { value: "CA", label: "CA" },
  { value: "PK", label: "PK" },
  { value: "IN", label: "IN" },
  { value: "AU", label: "AU" },
] as const;

type RegionOption = (typeof REGION_OPTIONS)[number]["value"];

// Module-level cache keyed by `${movieId}:${regionSelection}` so reopening a movie is instant
const providerCache = new Map<string, ProviderData>();
// Remember manual region choice across movie modals in the same session
let savedRegionPreference: RegionOption = "AUTO";

function detectBrowserRegion(): string | null {
  if (typeof navigator === "undefined") return null;
  const locales = Array.isArray(navigator.languages) && navigator.languages.length > 0
    ? navigator.languages
    : navigator.language
    ? [navigator.language]
    : [];

  for (const locale of locales) {
    if (!locale) continue;
    const parts = locale.split(/[-_]/);
    for (let i = 1; i < parts.length; i++) {
      const subtag = parts[i];
      if (/^[A-Za-z]{2}$/.test(subtag)) {
        return subtag.toUpperCase();
      }
    }
  }
  return null;
}

interface WatchProvidersProps {
  movieId: string;
  compact?: boolean;
  monochrome?: boolean;
}

export default function WatchProviders({ movieId, compact = false, monochrome = false }: WatchProvidersProps) {
  const [selectedRegion, setSelectedRegion] = useState<RegionOption>(() => savedRegionPreference);
  const cacheKey = `${movieId}:${selectedRegion}`;

  const [data, setData] = useState<ProviderData | null>(() => providerCache.get(cacheKey) ?? null);
  const [loading, setLoading] = useState<boolean>(() => !providerCache.has(cacheKey));

  useEffect(() => {
    const key = `${movieId}:${selectedRegion}`;
    const cached = providerCache.get(key);
    if (cached) {
      setData(cached);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    let url = `/api/movies/${encodeURIComponent(movieId)}/providers`;
    if (selectedRegion !== "AUTO") {
      url += `?region=${encodeURIComponent(selectedRegion)}`;
    } else {
      const browserRegion = detectBrowserRegion();
      if (browserRegion) {
        url += `?fallbackRegion=${encodeURIComponent(browserRegion)}`;
      }
    }

    fetchWithUser(url)
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: ProviderData | null) => {
        if (cancelled) return;
        const normalized: ProviderData = payload && typeof payload === "object"
          ? {
              region: payload.region || (selectedRegion === "AUTO" ? "US" : selectedRegion),
              isFallback: Boolean(payload.isFallback),
              link: typeof payload.link === "string" ? payload.link : null,
              flatrate: Array.isArray(payload.flatrate) ? payload.flatrate : [],
              rent: Array.isArray(payload.rent) ? payload.rent : [],
              buy: Array.isArray(payload.buy) ? payload.buy : [],
            }
          : {
              region: selectedRegion === "AUTO" ? "US" : selectedRegion,
              isFallback: false,
              link: null,
              flatrate: [],
              rent: [],
              buy: [],
            };
        providerCache.set(key, normalized);
        setData(normalized);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setData({
          region: selectedRegion === "AUTO" ? "US" : selectedRegion,
          isFallback: false,
          link: null,
          flatrate: [],
          rent: [],
          buy: [],
        });
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [movieId, selectedRegion]);

  const handleRegionChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    e.stopPropagation();
    const next = e.target.value as RegionOption;
    savedRegionPreference = next;
    setSelectedRegion(next);
  };

  const groups = data
    ? [
        { key: "flatrate", label: "Stream", items: data.flatrate, highlighted: true },
        { key: "rent", label: "Rent", items: data.rent, highlighted: false },
        { key: "buy", label: "Buy", items: data.buy, highlighted: false },
      ].filter((g) => g.items.length > 0)
    : [];

  const hasAnyProviders = groups.length > 0;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className={compact ? "pt-3 border-t border-white/10 space-y-2.5" : "mt-6 border-t border-white/10 pt-5 space-y-3"}
    >
      {/* Section Header + Compact Region Selector */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h4
            className={
              compact
                ? "text-[11px] font-semibold uppercase tracking-wider text-white/40"
                : "text-xs font-bold uppercase tracking-widest text-white/50"
            }
          >
            Where to Watch
          </h4>
          {!loading && data?.isFallback && (
            <span className="text-[10px] text-white/45 bg-white/5 border border-white/10 px-1.5 py-0.5 rounded-md whitespace-nowrap">
              US fallback
            </span>
          )}
        </div>

        <select
          aria-label="Streaming region"
          value={selectedRegion}
          onChange={handleRegionChange}
          onClick={(e) => e.stopPropagation()}
          style={{ colorScheme: "dark" }}
          className="bg-white/5 hover:bg-white/10 border border-white/10 rounded-full px-2.5 py-0.5 text-[11px] font-medium text-white/75 focus-visible:outline-2 focus-visible:outline-white/60 transition-colors cursor-pointer shrink-0"
        >
          {REGION_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value} className="bg-[#181818] text-white">
              {opt.value === "AUTO" && !loading && data?.region ? `Auto (${data.region})` : opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Body: Skeleton / Provider Groups / Empty State */}
      {loading ? (
        <div className="animate-pulse space-y-2">
          <div className="h-2.5 w-12 bg-white/10 rounded" />
          <div className="flex items-center gap-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="w-9 h-9 rounded-[8px] bg-white/10 border border-white/5" />
            ))}
          </div>
        </div>
      ) : hasAnyProviders ? (
        <div className={compact ? "space-y-2.5" : "space-y-3"}>
          {groups.map((group) => (
            <div key={group.key} className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                {group.highlighted && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${monochrome ? "bg-white" : "bg-yellow-400"}`}
                    aria-hidden="true"
                  />
                )}
                <span
                  className={
                    group.highlighted
                      ? monochrome
                        ? "text-[11px] font-semibold text-white/90"
                        : "text-[11px] font-semibold text-yellow-400"
                      : "text-[11px] font-medium text-white/50"
                  }
                >
                  {group.label}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {group.items.map((provider) => {
                  const img = (
                    <img
                      src={`https://image.tmdb.org/t/p/w92${provider.logo_path}`}
                      alt={provider.provider_name}
                      loading="lazy"
                      decoding="async"
                      className={`w-9 h-9 rounded-[8px] border object-cover shadow-sm transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:scale-105 ${
                        group.highlighted
                          ? monochrome
                            ? "border-white/25 group-hover:border-white/60"
                            : "border-yellow-400/25 group-hover:border-yellow-400/60"
                          : "border-white/10 group-hover:border-white/35"
                      }`}
                    />
                  );

                  return data?.link ? (
                    <a
                      key={provider.provider_id}
                      href={data.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      title={provider.provider_name}
                      aria-label={`${group.label} on ${provider.provider_name}`}
                      className="group inline-flex rounded-[8px] focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
                    >
                      {img}
                    </a>
                  ) : (
                    <div
                      key={provider.provider_id}
                      title={provider.provider_name}
                      className="group inline-flex rounded-[8px]"
                    >
                      {img}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-white/40 italic">Not currently available to stream in this region.</p>
      )}

      {/* JustWatch Attribution & External Link */}
      {!loading && (hasAnyProviders || data?.link) && (
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[10px] text-white/35">Data by JustWatch</span>
          {data?.link && (
            <a
              href={data.link}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-[11px] text-white/55 hover:text-white transition-colors inline-flex items-center gap-1"
            >
              View all on JustWatch <span aria-hidden="true">↗</span>
            </a>
          )}
        </div>
      )}
    </div>
  );
}
