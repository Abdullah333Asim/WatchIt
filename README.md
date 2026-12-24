# WatchIt

A personal movie and TV discovery web app built as an installable PWA. Swipe through titles, track what you watch, ask an AI assistant for tailored picks, share your watchlist, or match on something to watch with friends.

**Live:** [watchit-ai.vercel.app](https://watchit-ai.vercel.app/)

## Features

- **Swipe Deck:** Browse movies and TV shows from TMDB with genre, era, runtime, and rating filters, plus drag gestures, keyboard shortcuts (`WASD` / arrows), and undo.
- **AI Recommendations:** Multi-thread chat powered by Gemini that uses your watched history, ratings, and watchlist to suggest titles with interactive movie cards.
- **Tracking & Details:** Organize titles across Watchlist, Watched (`Loved`, `Meh`, `Disliked`), and Not Interested, with trailers, cast, reviews, IMDb links, regional streaming availability, and quick search (`Ctrl+K` / `Cmd+K`).
- **Public Profiles:** Opt-in shareable watchlists at `/u/:username` that anyone can view without signing in.
- **Movie Night Rooms:** Create or join a room at `/room/:code` with a 6-character code to swipe the same deck with friends and get notified when everyone matches on a title.
- **PWA Support:** Installable on mobile and desktop with offline shell caching.

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS, Motion, Vite (`vite-plugin-pwa`)
- **Backend:** Express, TypeScript, esbuild (deployed as a Vercel Serverless Function)
- **Database:** Neon PostgreSQL, Drizzle ORM
- **Auth & APIs:** Firebase Auth (Google + Email/Password), Guest JWT, TMDB API, Google Gemini API

## Running Locally

1. Clone the repo and install dependencies:

   ```bash
   git clone https://github.com/Abdullah333Asim/WatchIt.git
   cd WatchIt
   npm install
   ```

2. Create a `.env` file from the template and add your keys (Neon `DATABASE_URL`, Firebase config, `TMDB_API_KEY`, `GEMINI_API_KEY`, `JWT_SECRET`):

   ```bash
   cp .env.example .env
   ```

3. Push the database schema and start the dev server:

   ```bash
   npm run db:push
   npm run dev
   ```

The app runs at `http://localhost:3000`.

## License

This project is licensed under the [MIT License](LICENSE).
