# WatchIt

WatchIt is an installable movie and TV discovery Progressive Web App built with React 19, Express, Drizzle ORM, and Neon PostgreSQL. It pairs a TMDB-backed swipe deck and personal watch tracker with a taste-aware Gemini recommendation chat, shareable public profiles, and collaborative Movie Night voting rooms.

**Live Demo:** https://watchit-ai.vercel.app/

**Stack:** React 19, TypeScript, Tailwind CSS 4, Motion, Vite 6, Express 4, esbuild, Drizzle ORM, Neon PostgreSQL, Firebase Auth, TMDB API v3, Google Gemini, Vercel.

---

## Core Features

- **Discovery Swipe Deck:** Movies and TV deck sourced from TMDB with genre, decade/era, movie runtime, and minimum-rating filters. Supports drag gestures, keyboard controls (`WASD` and arrow keys), undo (`Z` and `Backspace`), and a 7-day cooldown before recycling skipped (`Pass`) titles.
- **AI Cinema Concierge:** Multi-thread recommendation chat powered by Google Gemini (`@google/genai`, raced with OpenRouter when configured, plus a local fallback). Persists conversation threads, embeds interactive TMDB-enriched title cards hydrated with live user swipe state, and grounds picks in `Watched`, `Loved`/`Meh`/`Disliked`, `Watchlist`, and `Not Interested` history.
- **Unified Tracking & Sentiment:** Tracks titles across `Watchlist`, `Watched`, `Pass` (`Not Watched`), and `Not Interested`, with `Loved`, `Meh`, and `Disliked` sentiment ratings on watched entries. Includes unified detail modals (YouTube trailers, main cast, TMDB reviews, IMDb/TMDb links, and regional streaming availability) and global Quick Search (`Ctrl+K` / `Cmd+K`).
- **Shareable Public Profiles (`/u/:username`):** Opt-in public watchlists and watched histories accessible without authentication, with direct list logging for signed-in visitors.
- **Collaborative Movie Night (`/room/:code`):** Shared swiping rooms using 6-character invite codes, configurable media type, genre, era, and minimum-rating filters, optional host watchlist blending into a frozen deck (up to 30 titles), unanimous match alerts when all participants (2+) vote `yes`, and compact polling (`?compact=1`).
- **Installable PWA:** Managed via `vite-plugin-pwa` (Workbox `autoUpdate`) with `/api/*` and `/__*` excluded from SPA navigation fallbacks, `NetworkOnly` handling for `/api/*`, adaptive/maskable icons, `React.lazy` view and modal splitting, and isolated vendor chunks (`vendor-react`, `vendor-motion`, `vendor-firebase`, `vendor-lucide`).

---

## Architecture & Tech Stack

| Layer | Technologies | Notes |
| :--- | :--- | :--- |
| **Frontend** | React 19, TypeScript 5.8, Tailwind CSS 4, Motion (`motion/react`), Lucide React, `react-markdown`, Vite 6, `vite-plugin-pwa` | `React.lazy` view/modal splitting, split vendor chunks, `@vercel/analytics` |
| **Backend / Serverless** | Express 4, TypeScript, `esbuild`, `tsx` | Local dev via `tsx watch app.ts` with Vite middleware; production serverless API bundled to `api/index.js` |
| **Database** | Neon PostgreSQL, Drizzle ORM (`drizzle-orm`, `pg`) | Pooled `pg.Pool` (`max: 10`, TCP keep-alive, 15s connect timeout) with composite B-tree indexes |
| **Auth** | Firebase Auth (Google OAuth & Email/Password), `firebase-admin`, Guest HS256 JWT (`bcryptjs`, `jsonwebtoken`) | `requireAuth` / `optionalAuth` middleware, per-process user sync cache, sliding-window rate limiters |
| **External APIs** | TMDB API v3, Google Gemini (`@google/genai`), OpenRouter (`openai` SDK, optional) | Metadata, trailers, credits, reviews, and regional watch providers; Gemini/OpenRouter racing |
| **Deployment** | Vercel | Static SPA in `dist/`, single serverless function at `api/index.js` (`maxDuration: 30`) |

---

## Database Schema

Schema definitions live in [`src/db/schema.ts`](src/db/schema.ts) and target PostgreSQL via Drizzle ORM:

| Table | Purpose | Keys & Indexes |
| :--- | :--- | :--- |
| `users` | Accounts, optional public `username`, `bio`, `avatar_url`, `taste_dna`, guest `password` hash, and `is_public` flag | PK `id`; index on `name` |
| `movies` | Cached TMDB movie and TV metadata (`title`, `year`, `genre`, `duration`, `synopsis`, `poster_url`, `rating`, `imdb_id`, `trailer_key`, `media_type`) | PK `id`; index on `media_type` |
| `swipes` | Per-user actions (`Watched`, `Watchlist`, `Pass`, `Not Interested`) and `sentiment` (`loved`, `meh`, `disliked`) | Composite PK `(user_id, movie_id)`; indexes on `user_id`, `(user_id, action)`, `(user_id, timestamp)`, `(user_id, action, timestamp)` |
| `conversations` | AI chat thread metadata per user (`title`, `updated_at`) | PK `id`; indexes on `user_id`, `(user_id, updated_at)` |
| `messages` | User and assistant chat messages (TMDB card payloads stored inline in hidden markers) | PK `id`; indexes on `conversation_id`, `(conversation_id, timestamp)` |
| `movie_night_rooms` | Collaborative rooms (`code`, `host_id`, `media_type`, `filters_json`, frozen `deck_json`, `status`, `created_at`) | PK `id`; unique `code`; indexes on `host_id`, `status` |
| `room_participants` | Active users joined to a Movie Night room (`joined_at`) | Composite PK `(room_id, user_id)`; indexes on `room_id`, `user_id`, `(room_id, joined_at)` |
| `room_votes` | Per-user `yes` / `no` votes on room deck items (`voted_at`) | Composite PK `(room_id, user_id, movie_id)`; indexes on `room_id`, `(room_id, movie_id)` |

**`tv-` ID Prefix Strategy:** TMDB uses separate numeric ID spaces for movies and TV series, which can overlap. WatchIt stores movies using their raw numeric TMDB ID (for example, `27205`) and prefixes TV series IDs with `tv-` (for example, `tv-95396`) alongside an explicit `media_type` (`movie` | `tv`) column. This prevents primary-key collisions across `movies`, `swipes`, and `room_votes`.

---

## Local Development Setup

### Prerequisites

- Node.js `22.x` and `npm`
- PostgreSQL database (Neon pooled `-pooler` connection string recommended)
- Firebase project (Web SDK config and a service account JSON for `firebase-admin`)
- TMDB API v3 key
- Google Gemini API key (optional OpenRouter API key for AI racing)

### Setup & Commands

1. Clone the repository and install dependencies:

   ```bash
   git clone https://github.com/Abdullah333Asim/WatchIt.git
   cd WatchIt
   npm install
   ```

2. Copy the environment template and fill in your credentials:

   ```bash
   cp .env.example .env
   ```

   Configure `DATABASE_URL`, `VITE_FIREBASE_*`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `JWT_SECRET`, `TMDB_API_KEY`, `GEMINI_API_KEY`, and optionally `OPENROUTER_API_KEY` and `APP_URL`. Refer to [`.env.example`](.env.example) for all supported variables.

3. Push the Drizzle schema to PostgreSQL:

   ```bash
   npm run db:push
   ```

4. Run the local full-stack dev server (Express API + Vite HMR middleware on `http://localhost:3000`):

   ```bash
   npm run dev
   ```

5. Build the frontend and serverless API bundle:

   ```bash
   npm run build
   ```

### Scripts

| Command | Action |
| :--- | :--- |
| `npm run dev` | Runs `app.ts` via `tsx watch` with Vite dev middleware on `PORT` (default `3000`). |
| `npm run build` | Builds the Vite SPA to `dist/` and bundles `app.ts` via `esbuild` to `api/index.js`. |
| `npm run build:server` | Bundles the standalone Node server to `dist/server.cjs` with sourcemaps. |
| `npm run start` | Runs the standalone bundle (`node dist/server.cjs`). |
| `npm run lint` | Runs TypeScript typechecking (`tsc --noEmit`). |
| `npm run db:push` | Pushes [`src/db/schema.ts`](src/db/schema.ts) to PostgreSQL via `drizzle-kit push`. |
| `npm run clean` | Deletes the `dist/` directory. |

---

## Deployment (Vercel)

Production deployment is configured in [`vercel.json`](vercel.json):

- **SPA & Firebase Auth Proxy Rewrites:** Requests to `/api/(.*)` route to `/api/index.js`. Two Firebase Auth proxy rewrites (`/__/auth/:match*` and `/__/firebase/init.json` -> `https://watchit-prod-420d6.firebaseapp.com/...`) sit above the catch-all SPA rewrite so Google OAuth popups run under `watchit-ai.vercel.app` (with `VITE_FIREBASE_AUTH_DOMAIN=watchit-ai.vercel.app` and the domain added to Firebase Authorized Domains). Explicit `/u/(.*)` and `/room/(.*)` rewrites plus the catch-all rule serve `/index.html` while excluding `/api/*`, PWA manifests/workers, and static asset extensions.
- **Serverless Bundling (`esbuild`):** `npm run build` compiles the SPA into `dist/` and bundles `app.ts` with `esbuild --bundle --platform=node --target=node20 --format=cjs --packages=external` into a single Vercel Function at `api/index.js` (`maxDuration: 30`).
- **Edge Caching Headers:**
  - `vercel.json` sets `Cache-Control: public, max-age=0, must-revalidate` on `sw.js`, `registerSW.js`, and `manifest.webmanifest`.
  - Public read-only TMDB proxy endpoints (`/api/public/posters`, `/api/movies/:id`, `/reviews`, `/credits`, `/trailer`, `/providers`) return `Cache-Control: public, s-maxage=3600, stale-while-revalidate=86400` (with `Vary: x-vercel-ip-country` on `/providers`).
  - Authenticated endpoints set `Cache-Control: private, no-store` via `requireAuth`.
- **Neon `-pooler` Connection Strings:** Set `DATABASE_URL` in Vercel environment variables to Neon's pooled (`-pooler`) connection string with `sslmode=verify-full` to avoid connection exhaustion across serverless invocations. On the client, `fetchWithUser` in [`src/lib/api.ts`](src/lib/api.ts) retries idempotent `GET` requests up to twice (`700ms`, `1400ms`) on `503` responses to absorb Neon compute wake-ups.
