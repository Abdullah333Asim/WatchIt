# WatchIt

WatchIt is an installable, AI-powered movie and TV discovery Progressive Web App built with React, Express, and PostgreSQL. It combines a gesture- and keyboard-driven swipe deck, a taste-aware Gemini recommendation chat, public watchlist profiles, and real-time collaborative Movie Night rooms.

**Live Demo:** https://watch-it-rn.vercel.app/

**Stack:** React 19, TypeScript, Tailwind CSS 4, Motion (Framer Motion), Vite 6, Express, Drizzle ORM, Neon PostgreSQL, Firebase Auth, TMDB API, Google Gemini, Vercel.

---

## Core Features

- **Discovery Swipe Deck:** Gesture- and keyboard-driven (`WASD`, arrow keys, and `Z` / `Ctrl+Z` undo) Movies and TV deck powered by TMDB, with genre, decade/era, runtime, and minimum-rating filters plus 7-day cooldown recycling for skipped titles.
- **AI Cinema Concierge:** Conversational Gemini-backed recommendation chat (with OpenRouter race fallback) featuring multi-thread history, instant cached thread switching, interactive movie/TV cards, and taste-aware suggestions grounded in watch history and sentiment signals.
- **Unified Tracking & Sentiment:** Log titles as `Watched`, `Watchlist`, or `Pass` (`Not Watched`) with granular sentiment ratings (`Loved`, `Meh`, `Disliked`), unified detail modals (YouTube trailers, main cast, TMDB reviews, IMDb/TMDb links, and regional watch providers), and global Quick Search (`Ctrl+K` / `Cmd+K`).
- **Shareable Public Profiles (`/u/:username`):** Privacy-controlled public watchlists and watched histories accessible without sign-in, with one-click list logging for authenticated visitors.
- **Collaborative Movie Night (`/room/:code`):** Shared swiping rooms with 6-character invite codes, optional host watchlist blending, consensus match alerts when all participants vote yes, and compact serverless-friendly polling.
- **Installable PWA:** Workbox-managed app shell (`vite-plugin-pwa`) that excludes `/api/*` from navigation fallbacks, custom adaptive home-screen icons, route/modal code splitting with isolated vendor chunks, and GPU-composited mobile animations.

---

## Architecture & Tech Stack

| Layer | Technologies | Notes |
| :--- | :--- | :--- |
| **Frontend** | React 19, TypeScript, Tailwind CSS 4, Motion (`motion/react`), Lucide React, Vite 6 | Route/modal `React.lazy` splitting, vendor chunks (`react`, `motion`, `firebase`, `lucide`), `vite-plugin-pwa` |
| **Backend / Serverless** | Express 4, TypeScript, `esbuild` | Local dev via `tsx watch app.ts` with Vite middleware; production API bundled to `api/index.js` |
| **Database** | Neon PostgreSQL, Drizzle ORM (`drizzle-orm`, `pg`) | Pooled connections (`max: 10`, TCP keep-alive), composite B-tree and partial indexes |
| **Authentication** | Firebase Auth (Google OAuth & Email/Password), `firebase-admin`, Guest HS256 JWT (`bcryptjs`, `jsonwebtoken`) | `requireAuth` / `optionalAuth` middleware with per-process user sync caching and rate limiting |
| **External APIs** | TMDB API v3, Google Gemini (`@google/genai`), OpenRouter (`openai` SDK) | Metadata, trailers, credits, reviews, and regional streaming providers; AI provider racing with local fallback |
| **Deployment** | Vercel | Static SPA build in `dist/`, single serverless function at `api/index.js` (`maxDuration: 30`), Vercel Analytics |

---

## Database Schema

All schema definitions live in [`src/db/schema.ts`](src/db/schema.ts) and target PostgreSQL via Drizzle ORM:

| Table | Purpose | Key Columns & Indexes |
| :--- | :--- | :--- |
| `users` | User accounts, public handles, privacy flags, and taste metadata | PK `id`; unique `LOWER(username)` (partial); index on `name` |
| `movies` | Cached TMDB movie and TV metadata (posters, ratings, runtime, trailers, IMDb IDs) | PK `id`; index on `media_type`; partial index on `rating DESC NULLS LAST` for poster walls |
| `swipes` | Per-user `Watched`, `Watchlist`, `Pass`, and `Not Interested` logs plus `sentiment` | Composite PK `(user_id, movie_id)`; indexes on `(user_id, action)`, `(user_id, timestamp DESC)`, `(user_id, action, timestamp DESC)` |
| `conversations` | AI chat thread metadata per user | PK `id`; indexes on `user_id` and `(user_id, updated_at DESC)` |
| `messages` | User and assistant chat turns (embedded TMDB card metadata stored inline) | PK `id`; indexes on `conversation_id` and `(conversation_id, timestamp ASC)` |
| `movie_night_rooms` | Collaborative room definitions, active status, filters, and frozen JSON card decks | PK `id`; unique `code`; indexes on `host_id`, `status`, and `(UPPER(code), status)` |
| `room_participants` | Active members joined to a Movie Night room | Composite PK `(room_id, user_id)`; indexes on `room_id`, `user_id`, `(room_id, joined_at ASC)` |
| `room_votes` | Per-user `yes` / `no` votes on room deck titles for unanimous match calculation | Composite PK `(room_id, user_id, movie_id)`; indexes on `room_id` and `(room_id, movie_id)` |

**Collision-Safe Movie/TV ID Strategy:** TMDB assigns separate numeric IDs to movies and TV series, so movie IDs overlap with TV IDs. WatchIt stores movies under their raw numeric TMDB ID (e.g., `27205`) and prefixes TV series IDs with `tv-` (e.g., `tv-95396`) alongside an explicit `media_type` (`movie` | `tv`) column. This prevents primary-key collisions across `movies`, `swipes`, and `room_votes`.

---

## Local Development Setup

### Prerequisites

- **Node.js 22.x** and `npm`
- **Neon PostgreSQL** database (pooled `-pooler` connection string recommended)
- **Firebase project** with Web SDK credentials and a service account JSON for `firebase-admin`
- **TMDB API v3 key**
- **Google Gemini API key** (plus optional OpenRouter API key)

### Installation & Running Locally

1. Clone the repository and install dependencies:

   ```bash
   git clone https://github.com/Abdullah333Asim/WatchIt.git
   cd WatchIt
   npm install
   ```

2. Create your local environment file from the template and populate all required keys:

   ```bash
   cp .env.example .env
   ```

   Required variables include `DATABASE_URL`, `JWT_SECRET`, `TMDB_API_KEY`, `GEMINI_API_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON`, and the `VITE_FIREBASE_*` client config values. See [`.env.example`](.env.example) for the complete grouped list.

3. Push the Drizzle schema to PostgreSQL:

   ```bash
   npm run db:push
   ```

4. Start the local full-stack development server (Express API + Vite HMR middleware on `http://localhost:3000`):

   ```bash
   npm run dev
   ```

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts `app.ts` via `tsx watch` with Vite dev middleware on `PORT` (default `3000`). |
| `npm run build` | Builds the Vite SPA into `dist/` and bundles `app.ts` via `esbuild` into `api/index.js`. |
| `npm run build:server` | Bundles the standalone Node server into `dist/server.cjs` with sourcemaps. |
| `npm run start` | Runs the standalone production bundle (`node dist/server.cjs`). |
| `npm run lint` | Runs strict TypeScript typechecking (`tsc --noEmit`). |
| `npm run db:push` | Pushes [`src/db/schema.ts`](src/db/schema.ts) changes via `drizzle-kit push`. |
| `npm run clean` | Removes the `dist/` build directory. |

---

## Deployment (Vercel)

WatchIt is configured for Vercel via [`vercel.json`](vercel.json):

- **Build & Serverless API Bundling:** `npm run build` compiles the Vite frontend to `dist/` and bundles the Express app (`app.ts`) with `esbuild` (`--target=node20 --format=cjs --packages=external`) into a single Vercel Function at `api/index.js` (`maxDuration: 30`).
- **SPA & API Rewrites:** `/api/(.*)` routes to `/api/index.js`. Deep links such as `/u/:username` and `/room/:code` rewrite cleanly to `/index.html`, while excluding `/api/*`, `manifest.webmanifest`, `sw.js`, `registerSW.js`, `workbox-*.js`, and static assets.
- **Caching Headers:**
  - `vercel.json` serves `sw.js`, `registerSW.js`, and `manifest.webmanifest` with `Cache-Control: public, max-age=0, must-revalidate` so PWA updates propagate promptly.
  - Read-only, non-user-specific TMDB proxy endpoints (`/api/movies/:id`, `/reviews`, `/credits`, `/trailer`, `/providers`, `/api/public/posters`) return `Cache-Control: public, s-maxage=3600, stale-while-revalidate=86400` (with `Vary: x-vercel-ip-country` on watch providers).
  - Authenticated and user-specific routes enforce `Cache-Control: private, no-store`.
- **Database Pooling:** Set `DATABASE_URL` in Vercel project environment variables to Neon's pooled (`-pooler`) connection string with `sslmode=verify-full`. The client API helper also silently retries idempotent `GET` requests up to twice on `503` responses to absorb Neon serverless compute wake-ups.
