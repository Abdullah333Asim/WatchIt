import { useEffect, useRef } from "react";

interface PageMetaEntry {
  title: string;
  description?: string;
}

interface OverrideEntry extends PageMetaEntry {
  id: symbol;
}

export const DEFAULT_TITLE = "WatchIt | AI Movie & TV Discovery";
export const DEFAULT_DESCRIPTION =
  "WatchIt is an AI-powered movie and TV discovery app. Swipe through curated picks, chat with an AI cinema assistant, track watchlists, and match with friends on Movie Night.";

let baseMeta: PageMetaEntry = {
  title: DEFAULT_TITLE,
  description: DEFAULT_DESCRIPTION,
};

const overrideStack: OverrideEntry[] = [];

function upsertMetaTag(attr: "name" | "property", key: string, content: string, createIfMissing = false) {
  if (typeof document === "undefined") return;
  let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el && createIfMissing) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  if (el) {
    el.setAttribute("content", content);
  }
}

function applyEffectiveMeta() {
  if (typeof document === "undefined") return;
  const activeOverride = overrideStack.length > 0 ? overrideStack[overrideStack.length - 1] : null;
  const title = activeOverride?.title || baseMeta.title || DEFAULT_TITLE;
  const description = activeOverride?.description || baseMeta.description || DEFAULT_DESCRIPTION;

  document.title = title;
  upsertMetaTag("name", "description", description, true);
  upsertMetaTag("property", "og:title", title);
  upsertMetaTag("property", "og:description", description);
  upsertMetaTag("name", "twitter:title", title);
  upsertMetaTag("name", "twitter:description", description);
}

/**
 * Sets the active page's document title and meta description for the current view/tab.
 */
export function usePageMeta(title: string, description?: string) {
  useEffect(() => {
    baseMeta = {
      title,
      description: description || DEFAULT_DESCRIPTION,
    };
    applyEffectiveMeta();
  }, [title, description]);
}

/**
 * Temporarily overrides the document title (and optional meta description) while an overlay
 * such as a movie details modal is open, cleanly reverting when the modal closes or unmounts.
 */
export function usePageMetaOverride(title: string | null | undefined, description?: string | null) {
  const tokenRef = useRef<symbol | null>(null);
  if (tokenRef.current === null) {
    tokenRef.current = Symbol("page-meta-override");
  }

  useEffect(() => {
    const id = tokenRef.current!;

    const removeEntry = () => {
      const idx = overrideStack.findIndex((entry) => entry.id === id);
      if (idx !== -1) {
        overrideStack.splice(idx, 1);
      }
    };

    if (title) {
      removeEntry();
      overrideStack.push({
        id,
        title,
        description: description || undefined,
      });
      applyEffectiveMeta();
    } else {
      removeEntry();
      applyEffectiveMeta();
    }

    return () => {
      removeEntry();
      applyEffectiveMeta();
    };
  }, [title, description]);
}
