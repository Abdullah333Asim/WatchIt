var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc2) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc2 = __getOwnPropDesc(from, key)) || desc2.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// app.ts
var app_exports = {};
__export(app_exports, {
  app: () => app,
  createApp: () => createApp,
  default: () => app_default
});
module.exports = __toCommonJS(app_exports);
var import_config2 = require("dotenv/config");
var import_express = __toESM(require("express"));

// src/db/index.ts
var import_config = require("dotenv/config");
var import_node_postgres = require("drizzle-orm/node-postgres");
var import_pg = __toESM(require("pg"));

// src/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  conversations: () => conversations,
  messages: () => messages,
  movies: () => movies,
  swipes: () => swipes,
  users: () => users
});
var import_pg_core = require("drizzle-orm/pg-core");
var users = (0, import_pg_core.pgTable)("users", {
  id: (0, import_pg_core.text)("id").primaryKey(),
  name: (0, import_pg_core.text)("name"),
  email: (0, import_pg_core.text)("email"),
  bio: (0, import_pg_core.text)("bio"),
  avatarUrl: (0, import_pg_core.text)("avatar_url"),
  tasteDna: (0, import_pg_core.text)("taste_dna"),
  password: (0, import_pg_core.text)("password")
});
var movies = (0, import_pg_core.pgTable)("movies", {
  id: (0, import_pg_core.text)("id").primaryKey(),
  title: (0, import_pg_core.text)("title").notNull(),
  year: (0, import_pg_core.integer)("year"),
  genre: (0, import_pg_core.text)("genre"),
  duration: (0, import_pg_core.text)("duration"),
  synopsis: (0, import_pg_core.text)("synopsis"),
  posterUrl: (0, import_pg_core.text)("poster_url"),
  rating: (0, import_pg_core.real)("rating"),
  imdbId: (0, import_pg_core.text)("imdb_id"),
  trailerKey: (0, import_pg_core.text)("trailer_key")
});
var swipes = (0, import_pg_core.pgTable)("swipes", {
  userId: (0, import_pg_core.text)("user_id").notNull().references(() => users.id),
  movieId: (0, import_pg_core.text)("movie_id").notNull().references(() => movies.id),
  action: (0, import_pg_core.text)("action"),
  timestamp: (0, import_pg_core.timestamp)("timestamp").defaultNow()
}, (table) => ({
  pk: (0, import_pg_core.primaryKey)({ columns: [table.userId, table.movieId] }),
  userIdIdx: (0, import_pg_core.index)("swipes_user_id_idx").on(table.userId),
  userActionIdx: (0, import_pg_core.index)("swipes_user_action_idx").on(table.userId, table.action)
}));
var conversations = (0, import_pg_core.pgTable)("conversations", {
  id: (0, import_pg_core.text)("id").primaryKey(),
  userId: (0, import_pg_core.text)("user_id").notNull().references(() => users.id),
  title: (0, import_pg_core.text)("title"),
  updatedAt: (0, import_pg_core.timestamp)("updated_at").defaultNow()
}, (table) => ({
  userIdIdx: (0, import_pg_core.index)("conversations_user_id_idx").on(table.userId)
}));
var messages = (0, import_pg_core.pgTable)("messages", {
  id: (0, import_pg_core.text)("id").primaryKey(),
  conversationId: (0, import_pg_core.text)("conversation_id").notNull().references(() => conversations.id),
  role: (0, import_pg_core.text)("role"),
  content: (0, import_pg_core.text)("content"),
  timestamp: (0, import_pg_core.timestamp)("timestamp").defaultNow()
}, (table) => ({
  conversationIdIdx: (0, import_pg_core.index)("messages_conversation_id_idx").on(table.conversationId)
}));

// src/db/index.ts
var sqlConnectionString = process.env.DATABASE_URL || process.env.SQL_CONNECTION_STRING;
var sqlPortRaw = process.env.SQL_PORT;
var sqlPort = sqlPortRaw ? Number(sqlPortRaw) : void 0;
if (sqlPortRaw && (!Number.isInteger(sqlPort) || sqlPort <= 0)) {
  throw new Error("SQL_PORT must be a positive integer.");
}
var sqlSsl = process.env.SQL_SSL === "true";
var sqlSslRejectUnauthorized = process.env.SQL_SSL_REJECT_UNAUTHORIZED === "true";
var pool = new import_pg.default.Pool(
  sqlConnectionString ? {
    connectionString: sqlConnectionString,
    ssl: sqlSsl ? { rejectUnauthorized: sqlSslRejectUnauthorized } : void 0,
    connectionTimeoutMillis: 8e3
  } : {
    host: process.env.SQL_HOST,
    port: sqlPort,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    ssl: sqlSsl ? { rejectUnauthorized: sqlSslRejectUnauthorized } : void 0,
    connectionTimeoutMillis: 8e3
  }
);
pool.on("error", (err) => {
  console.error("Unexpected error on idle SQL pool client:", err);
});
var db = (0, import_node_postgres.drizzle)(pool, { schema: schema_exports });

// app.ts
var import_drizzle_orm3 = require("drizzle-orm");

// server/gemini.ts
var import_genai = require("@google/genai");
var import_openai = __toESM(require("openai"));
var import_dotenv = __toESM(require("dotenv"));
import_dotenv.default.config();
var geminiApiKey = process.env.GEMINI_API_KEY || "";
if (!geminiApiKey) {
  console.warn("GEMINI_API_KEY is not set. Google Gemini will be skipped.");
}
var ai = geminiApiKey ? new import_genai.GoogleGenAI({
  apiKey: geminiApiKey,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build"
    }
  }
}) : null;
async function getRecommendations(preferences, history, query, chatHistoryText = "") {
  const safeHistory = (history || "").replace(/[\r\n\t]+/g, " ").slice(0, 1e3);
  const safeQuery = (query || "").replace(/[\r\n\t]+/g, " ").slice(0, 500);
  const safeChatHistory = (chatHistoryText || "").slice(0, 2e3);
  const prompt = `
    You are Cine Noir, a friendly, semi-formal movie recommender.
    User's Recently Swiped/Watched History (DO NOT recommend these again): ${safeHistory}
    
    Previous Conversation:
    ${safeChatHistory}
    
    User Request: ${safeQuery}
    
    Provide highly specific movie/show recommendations based on their watched history and request. 
    Focus on the "vibe" and specific artistic preferences.
    Act as if you are a sophisticated curator in a dark, atmospheric theater lobby.

    You MUST respond with valid JSON in the following format:
    {
      "reply": "Your conversational reply to the user, spoken as Cine Noir.",
      "recommendations": [
        {
          "title": "Movie title",
          "year": "Release year",
          "synopsis": "Brief synopsis",
          "why_it_matches": "Why it matches their taste"
        }
      ]
    }
  `;
  const fetchGemini = async () => {
    if (!ai) {
      throw new Error("GEMINI_API_KEY not configured.");
    }
    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || "gemini-3.8-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: import_genai.Type.OBJECT,
          properties: {
            reply: {
              type: import_genai.Type.STRING,
              description: "Your conversational reply to the user, spoken as Cine Noir."
            },
            recommendations: {
              type: import_genai.Type.ARRAY,
              description: "A list of movie recommendations.",
              items: {
                type: import_genai.Type.OBJECT,
                properties: {
                  title: { type: import_genai.Type.STRING, description: "Movie title" },
                  year: { type: import_genai.Type.STRING, description: "Release year" },
                  synopsis: { type: import_genai.Type.STRING, description: "Brief synopsis" },
                  why_it_matches: { type: import_genai.Type.STRING, description: "Why it matches their taste" }
                },
                required: ["title", "year", "synopsis", "why_it_matches"]
              }
            }
          },
          required: ["reply", "recommendations"]
        }
      }
    });
    if (!response.text) {
      throw new Error("Empty response from Gemini.");
    }
    return response.text;
  };
  const fetchOpenRouter = async () => {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
      throw new Error("OPENROUTER_API_KEY not configured.");
    }
    const openrouter = new import_openai.default({
      baseURL: "https://openrouter.ai/api/v1",
      apiKey,
      defaultHeaders: {
        "HTTP-Referer": process.env.APP_URL || "http://localhost:3000",
        "X-Title": "WatchIt"
      }
    });
    const response = await openrouter.chat.completions.create({
      model: process.env.OPENROUTER_MODEL || "meta-llama/llama-3.1-8b-instruct",
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
      temperature: 0.7
    });
    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error("Empty response from OpenRouter.");
    }
    return content;
  };
  const fetchLocalVault = () => {
    return JSON.stringify({
      reply: "The external cinema networks are temporarily clouded, but my private vault is open. Here are some timeless, atmospheric selections matching your taste while the connection re-establishes.",
      recommendations: [
        {
          title: "Blade Runner 2049",
          year: "2017",
          synopsis: "A young blade runner's discovery of a long-buried secret leads him to track down former blade runner Rick Deckard.",
          why_it_matches: "A supreme atmospheric noir with mesmerizing neo-classical visuals."
        },
        {
          title: "Drive",
          year: "2011",
          synopsis: "A mysterious Hollywood stuntman and mechanic who moonlights as a getaway driver finds himself in trouble when he helps out his neighbor.",
          why_it_matches: "Hypnotic synthwave neo-noir with razor-sharp direction."
        },
        {
          title: "Chinatown",
          year: "1974",
          synopsis: "A private detective hired to expose an adulterer finds himself caught in a web of deceit, corruption, and murder.",
          why_it_matches: "The quintessential hardboiled detective mystery that defines the noir ethos."
        }
      ]
    });
  };
  try {
    const winner = await Promise.any([fetchGemini(), fetchOpenRouter()]);
    if (!winner) throw new Error("Empty response from AI providers.");
    return winner;
  } catch (error) {
    console.warn("External AI providers failed. Using local vault safety net:", error);
    return fetchLocalVault();
  }
}

// app.ts
var import_crypto = require("crypto");

// server/firebase-admin.ts
var import_app = require("firebase-admin/app");
var import_auth = require("firebase-admin/auth");
if (!(0, import_app.getApps)().length) {
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const firebaseProjectId = process.env.FIREBASE_PROJECT_ID;
  if (serviceAccountJson) {
    let parsedServiceAccount;
    try {
      parsedServiceAccount = JSON.parse(serviceAccountJson);
    } catch (e) {
      throw new Error(`FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON: ${e.message}`);
    }
    if (!parsedServiceAccount.project_id || !parsedServiceAccount.client_email || !parsedServiceAccount.private_key) {
      throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is missing required fields (project_id, client_email, private_key).");
    }
    if (parsedServiceAccount.private_key.includes("\\n")) {
      parsedServiceAccount.private_key = parsedServiceAccount.private_key.replace(/\\n/g, "\n");
    }
    (0, import_app.initializeApp)({
      credential: (0, import_app.cert)(parsedServiceAccount),
      projectId: parsedServiceAccount.project_id
    });
  } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    (0, import_app.initializeApp)({
      credential: (0, import_app.applicationDefault)(),
      ...firebaseProjectId ? { projectId: firebaseProjectId } : {}
    });
  } else {
    throw new Error(
      "Firebase Admin credentials are not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS in your environment variables."
    );
  }
}
var adminAuth = (0, import_auth.getAuth)();

// server/middleware.ts
var import_drizzle_orm = require("drizzle-orm");
var import_jsonwebtoken = __toESM(require("jsonwebtoken"));
var JWT_SECRET = process.env.JWT_SECRET || "super-secret-guest-key";
var requireAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Unauthorized: Missing token" });
  }
  const token = authHeader.split("Bearer ")[1];
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    await db.insert(users).values({
      id: decodedToken.uid,
      name: decodedToken.name || "Anonymous",
      email: decodedToken.email,
      bio: "Cinephile",
      avatarUrl: decodedToken.picture || `https://api.dicebear.com/7.x/avataaars/svg?seed=${decodedToken.uid}`,
      tasteDna: JSON.stringify({})
    }).onConflictDoNothing();
    return next();
  } catch (error) {
    const decodedToken = import_jsonwebtoken.default.decode(token, { complete: true });
    if (decodedToken?.header?.alg !== "HS256") {
      console.error("Error verifying Firebase ID token:", error);
      return res.status(401).json({ error: "Unauthorized: Invalid token" });
    }
    try {
      const decodedGuest = import_jsonwebtoken.default.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
      const userExists = (await db.select().from(users).where((0, import_drizzle_orm.eq)(users.id, decodedGuest.uid))).at(0);
      if (!userExists) {
        return res.status(401).json({ error: "Unauthorized: User not found" });
      }
      req.user = decodedGuest;
      return next();
    } catch (jwtError) {
      console.error("Error verifying Firebase ID token and custom JWT:", error, jwtError);
      return res.status(401).json({ error: "Unauthorized: Invalid token" });
    }
  }
};

// server/tmdb.ts
var import_drizzle_orm2 = require("drizzle-orm");
var TMDB_API_KEY = process.env.TMDB_API_KEY;
var TMDB_BASE_URL = "https://api.themoviedb.org/3";
var GENRES = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Science Fiction",
  10770: "TV Movie",
  53: "Thriller",
  10752: "War",
  37: "Western"
};
async function loadPopularMovies(page = 1) {
  if (!TMDB_API_KEY) {
    console.warn("TMDB_API_KEY not set, falling back to local DB only.");
    return false;
  }
  try {
    const res = await fetch(`${TMDB_BASE_URL}/movie/popular?api_key=${TMDB_API_KEY}&language=en-US&page=${page}`);
    if (!res.ok) {
      console.error("TMDB error", await res.text());
      return false;
    }
    const data = await res.json();
    if (data.results && Array.isArray(data.results)) {
      await Promise.all(
        data.results.map(async (m) => {
          if (!m.poster_path) return;
          const existing = (await db.execute(import_drizzle_orm2.sql`SELECT id, imdb_id, trailer_key FROM movies WHERE id = ${m.id.toString()}`)).rows?.[0];
          if (existing && existing.imdb_id && existing.trailer_key) return;
          const year = m.release_date ? parseInt(m.release_date.split("-")[0]) : 0;
          const genres = (m.genre_ids || []).map((id) => GENRES[id]).filter(Boolean).join(", ");
          let duration = "120m";
          let imdbId = null;
          try {
            const detailRes = await fetch(`${TMDB_BASE_URL}/movie/${m.id}?api_key=${TMDB_API_KEY}&language=en-US`);
            if (detailRes.ok) {
              const detailData = await detailRes.json();
              if (detailData.runtime) {
                duration = `${detailData.runtime}m`;
              }
              if (detailData.imdb_id) {
                imdbId = detailData.imdb_id;
              }
            }
          } catch (e) {
            console.error("Failed to fetch movie detail", e);
          }
          try {
            await db.insert(movies).values({
              id: m.id.toString(),
              title: m.title,
              year,
              genre: genres || "Unknown",
              duration,
              synopsis: m.overview || "No synopsis available.",
              posterUrl: `https://image.tmdb.org/t/p/w500${m.poster_path}`,
              rating: m.vote_average ? parseFloat(m.vote_average.toFixed(1)) : 0,
              imdbId
            }).onConflictDoUpdate({
              target: movies.id,
              set: {
                imdbId: imdbId || import_drizzle_orm2.sql`movies.imdb_id`,
                duration,
                rating: m.vote_average ? parseFloat(m.vote_average.toFixed(1)) : 0
              }
            });
          } catch (e) {
          }
        })
      );
      return true;
    }
  } catch (e) {
    console.error("Failed to load TMDB movies", e);
  }
  return false;
}
async function searchMovieAndSave(title, yearStr) {
  if (!TMDB_API_KEY) return null;
  try {
    const cleanTitle = title.replace(/\s*[\(\[\{]\d{4}[\)\]\}]\s*$/, "").trim();
    const cleanYear = yearStr && !isNaN(parseInt(yearStr)) ? parseInt(yearStr).toString() : "";
    const yearQuery = cleanYear ? `&primary_release_year=${cleanYear}` : "";
    let res = await fetch(`${TMDB_BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(cleanTitle)}${yearQuery}&language=en-US`);
    if (!res.ok) return null;
    let data = await res.json();
    if ((!data.results || data.results.length === 0) && yearQuery) {
      res = await fetch(`${TMDB_BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(cleanTitle)}&language=en-US`);
      if (res.ok) {
        data = await res.json();
      }
    }
    if (data.results && data.results.length > 0) {
      const m = data.results.find((item) => item.poster_path) || data.results[0];
      const year = m.release_date ? parseInt(m.release_date.split("-")[0]) : cleanYear ? parseInt(cleanYear) : 0;
      const genres = (m.genre_ids || []).map((id) => GENRES[id]).filter(Boolean).join(", ");
      let duration = "120m";
      let imdbId = null;
      let trailerKey = null;
      try {
        const detailRes = await fetch(`${TMDB_BASE_URL}/movie/${m.id}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=videos`);
        if (detailRes.ok) {
          const detailData = await detailRes.json();
          if (detailData.runtime) {
            duration = `${detailData.runtime}m`;
          }
          if (detailData.imdb_id) {
            imdbId = detailData.imdb_id;
          }
          if (detailData.videos && Array.isArray(detailData.videos.results)) {
            const trailer = detailData.videos.results.find((v) => v.site === "YouTube" && v.type === "Trailer" && v.official) || detailData.videos.results.find((v) => v.site === "YouTube" && v.type === "Trailer") || detailData.videos.results.find((v) => v.site === "YouTube" && (v.type === "Teaser" || v.type === "Clip"));
            if (trailer && trailer.key) {
              trailerKey = trailer.key;
            }
          }
        }
      } catch (e) {
      }
      const poster_url = m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null;
      try {
        await db.insert(movies).values({
          id: m.id.toString(),
          title: m.title,
          year,
          genre: genres || "Unknown",
          duration,
          synopsis: m.overview || "No synopsis available.",
          posterUrl: poster_url,
          rating: m.vote_average ? parseFloat(m.vote_average.toFixed(1)) : 0,
          imdbId,
          trailerKey
        }).onConflictDoUpdate({
          target: movies.id,
          set: {
            posterUrl: poster_url,
            title: m.title,
            year,
            rating: m.vote_average ? parseFloat(m.vote_average.toFixed(1)) : 0,
            imdbId: imdbId || import_drizzle_orm2.sql`movies.imdb_id`,
            trailerKey: trailerKey || import_drizzle_orm2.sql`movies.trailer_key`
          }
        });
      } catch (e) {
      }
      return {
        id: m.id.toString(),
        title: m.title,
        year,
        poster_url,
        rating: m.vote_average ? parseFloat(m.vote_average.toFixed(1)) : 0,
        imdb_id: imdbId,
        trailer_key: trailerKey
      };
    }
  } catch (e) {
    console.error("Failed to search movie", e);
  }
  return null;
}
async function fetchMovieTrailer(id) {
  if (!TMDB_API_KEY) return null;
  try {
    const res = await fetch(`${TMDB_BASE_URL}/movie/${encodeURIComponent(id)}/videos?api_key=${TMDB_API_KEY}&language=en-US`);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.results && Array.isArray(data.results)) {
      const trailer = data.results.find((v) => v.site === "YouTube" && v.type === "Trailer" && v.official) || data.results.find((v) => v.site === "YouTube" && v.type === "Trailer") || data.results.find((v) => v.site === "YouTube" && (v.type === "Teaser" || v.type === "Clip"));
      if (trailer && trailer.key) {
        return trailer.key;
      }
    }
  } catch (e) {
    console.error("Failed to fetch trailer from TMDB", e);
  }
  return null;
}
var creditsCache = /* @__PURE__ */ new Map();
async function fetchMovieCredits(id) {
  if (creditsCache.has(id)) {
    return creditsCache.get(id);
  }
  let dbDuration;
  let dbSynopsis;
  let dbImdbId = null;
  try {
    const movieRow = (await db.execute(import_drizzle_orm2.sql`SELECT duration, synopsis, imdb_id FROM movies WHERE id = ${id}`)).rows?.[0];
    if (movieRow) {
      if (movieRow.duration) dbDuration = movieRow.duration;
      if (movieRow.synopsis && movieRow.synopsis !== "No synopsis available.") dbSynopsis = movieRow.synopsis;
      if (movieRow.imdb_id) dbImdbId = movieRow.imdb_id;
    }
  } catch (_) {
  }
  if (!TMDB_API_KEY) {
    return { cast: [], duration: dbDuration, synopsis: dbSynopsis, imdb_id: dbImdbId };
  }
  try {
    const res = await fetch(`${TMDB_BASE_URL}/movie/${encodeURIComponent(id)}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=credits`);
    if (!res.ok) {
      return { cast: [], duration: dbDuration, synopsis: dbSynopsis, imdb_id: dbImdbId };
    }
    const data = await res.json();
    const cast = (data.credits?.cast || []).slice(0, 5).map((c) => c.name).filter(Boolean);
    const duration = data.runtime ? `${data.runtime}m` : dbDuration;
    const synopsis = data.overview || dbSynopsis;
    const imdb_id = data.imdb_id || dbImdbId || null;
    const result = { cast, duration, synopsis, imdb_id };
    creditsCache.set(id, result);
    if (duration || synopsis || imdb_id) {
      try {
        await db.execute(import_drizzle_orm2.sql`
          UPDATE movies 
          SET 
            duration = COALESCE(NULLIF(duration, ''), ${duration || null}),
            synopsis = CASE WHEN synopsis = 'No synopsis available.' OR synopsis IS NULL THEN ${synopsis || "No synopsis available."} ELSE synopsis END,
            imdb_id = COALESCE(NULLIF(imdb_id, ''), ${imdb_id})
          WHERE id = ${id}
        `);
      } catch (_) {
      }
    }
    return result;
  } catch (e) {
    console.error("Failed to fetch credits from TMDB", e);
    return { cast: [], duration: dbDuration, synopsis: dbSynopsis, imdb_id: dbImdbId };
  }
}
var providersRawCache = /* @__PURE__ */ new Map();
var PROVIDERS_TTL_MS = 60 * 60 * 1e3;
function normalizeProviderList(list, maxCount = 8) {
  if (!Array.isArray(list) || list.length === 0) return [];
  const sorted = [...list].sort((a, b) => (a?.display_priority ?? 999) - (b?.display_priority ?? 999));
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const item of sorted) {
    if (!item || typeof item.provider_id !== "number" || !item.provider_name || !item.logo_path) continue;
    if (seen.has(item.provider_id)) continue;
    seen.add(item.provider_id);
    out.push({
      provider_id: item.provider_id,
      provider_name: item.provider_name,
      logo_path: item.logo_path
    });
    if (out.length >= maxCount) break;
  }
  return out;
}
async function fetchMovieWatchProviders(id, requestedRegion) {
  const empty = {
    region: requestedRegion,
    isFallback: false,
    link: null,
    flatrate: [],
    rent: [],
    buy: []
  };
  if (!TMDB_API_KEY) return empty;
  try {
    const now = Date.now();
    let results = null;
    const cached = providersRawCache.get(id);
    if (cached && cached.expiresAt > now) {
      results = cached.results;
    } else {
      const res = await fetch(
        `${TMDB_BASE_URL}/movie/${encodeURIComponent(id)}/watch/providers?api_key=${TMDB_API_KEY}`
      );
      if (!res.ok) return empty;
      const data = await res.json();
      results = data && typeof data.results === "object" && data.results ? data.results : {};
      providersRawCache.set(id, { results, expiresAt: now + PROVIDERS_TTL_MS });
    }
    const extractRegion = (code) => {
      const entry = results?.[code];
      const flatrate = normalizeProviderList(entry?.flatrate);
      const rent = normalizeProviderList(entry?.rent);
      const buy = normalizeProviderList(entry?.buy);
      const link = typeof entry?.link === "string" ? entry.link : null;
      return { flatrate, rent, buy, link, hasAny: flatrate.length > 0 || rent.length > 0 || buy.length > 0 };
    };
    const primary = extractRegion(requestedRegion);
    if (primary.hasAny || requestedRegion === "US") {
      return {
        region: requestedRegion,
        isFallback: false,
        link: primary.link,
        flatrate: primary.flatrate,
        rent: primary.rent,
        buy: primary.buy
      };
    }
    const usFallback = extractRegion("US");
    if (usFallback.hasAny) {
      return {
        region: "US",
        isFallback: true,
        link: usFallback.link,
        flatrate: usFallback.flatrate,
        rent: usFallback.rent,
        buy: usFallback.buy
      };
    }
    return {
      region: requestedRegion,
      isFallback: false,
      link: primary.link,
      flatrate: [],
      rent: [],
      buy: []
    };
  } catch (e) {
    console.error("Failed to fetch watch providers from TMDB", e);
    return empty;
  }
}
async function discoverFilteredMovies(page, filters, excludedIds) {
  if (!TMDB_API_KEY) {
    console.warn("TMDB_API_KEY not set, cannot run filtered discover.");
    return [];
  }
  const params = new URLSearchParams({
    api_key: TMDB_API_KEY,
    language: "en-US",
    include_adult: "false",
    include_video: "false",
    sort_by: "popularity.desc",
    "vote_count.gte": "100"
  });
  const explicitGenres = (filters.genres || []).filter((id) => Number.isInteger(id) && id > 0);
  if (explicitGenres.length > 0) {
    params.set("with_genres", explicitGenres.join("|"));
  }
  switch (filters.decade) {
    case "2020s":
      params.set("primary_release_date.gte", "2020-01-01");
      params.set("primary_release_date.lte", "2029-12-31");
      break;
    case "2010s":
      params.set("primary_release_date.gte", "2010-01-01");
      params.set("primary_release_date.lte", "2019-12-31");
      break;
    case "2000s":
      params.set("primary_release_date.gte", "2000-01-01");
      params.set("primary_release_date.lte", "2009-12-31");
      break;
    case "1990s":
      params.set("primary_release_date.gte", "1990-01-01");
      params.set("primary_release_date.lte", "1999-12-31");
      break;
    case "1980s":
      params.set("primary_release_date.gte", "1980-01-01");
      params.set("primary_release_date.lte", "1989-12-31");
      break;
    case "1970s":
      params.set("primary_release_date.gte", "1970-01-01");
      params.set("primary_release_date.lte", "1979-12-31");
      break;
    case "classic":
      params.set("primary_release_date.lte", "1969-12-31");
      break;
  }
  if (typeof filters.minRuntime === "number" && filters.minRuntime >= 40) {
    params.set("with_runtime.gte", String(Math.floor(filters.minRuntime)));
  }
  if (typeof filters.maxRuntime === "number" && filters.maxRuntime >= 40) {
    params.set("with_runtime.lte", String(Math.floor(filters.maxRuntime)));
    if (typeof filters.minRuntime !== "number") {
      params.set("with_runtime.gte", "40");
    }
  }
  if (typeof filters.minRating === "number" && Number.isFinite(filters.minRating) && filters.minRating > 0 && filters.minRating <= 10) {
    params.set("vote_average.gte", String(filters.minRating));
  }
  const unseenRaw = [];
  const seenInBatch = /* @__PURE__ */ new Set();
  const startPage = Math.max(1, page);
  const MAX_PAGES_TO_SCAN = 3;
  try {
    for (let offset = 0; offset < MAX_PAGES_TO_SCAN; offset++) {
      const currentPage = startPage + offset;
      params.set("page", String(currentPage));
      const res = await fetch(`${TMDB_BASE_URL}/discover/movie?${params.toString()}`);
      if (!res.ok) {
        console.error("TMDB discover error", res.status, await res.text());
        break;
      }
      const data = await res.json();
      const results = Array.isArray(data?.results) ? data.results : [];
      const totalPages = typeof data?.total_pages === "number" ? data.total_pages : currentPage;
      for (const m of results) {
        if (!m || !m.id || !m.poster_path) continue;
        const idStr = m.id.toString();
        if (excludedIds.has(idStr) || seenInBatch.has(idStr)) continue;
        seenInBatch.add(idStr);
        unseenRaw.push(m);
        if (unseenRaw.length >= 12) break;
      }
      if (unseenRaw.length >= 5 || currentPage >= totalPages || results.length === 0) {
        break;
      }
    }
  } catch (e) {
    console.error("Failed to discover filtered TMDB movies", e);
  }
  if (unseenRaw.length === 0) return [];
  const enriched = await Promise.all(
    unseenRaw.slice(0, 12).map(async (m) => {
      const idStr = m.id.toString();
      const year = m.release_date ? parseInt(m.release_date.split("-")[0], 10) || 0 : 0;
      const genresStr = (m.genre_ids || []).map((gid) => GENRES[gid]).filter(Boolean).join(", ") || "Unknown";
      const posterUrl = `https://image.tmdb.org/t/p/w500${m.poster_path}`;
      const rating = m.vote_average ? parseFloat(Number(m.vote_average).toFixed(1)) : 0;
      const synopsis = m.overview || "No synopsis available.";
      let existing = null;
      try {
        existing = (await db.execute(import_drizzle_orm2.sql`SELECT id, duration, imdb_id, trailer_key FROM movies WHERE id = ${idStr}`)).rows?.[0];
      } catch (_) {
      }
      let duration = existing?.duration || (filters.maxRuntime ? `${Math.min(filters.maxRuntime, 110)}m` : "120m");
      let imdbId = existing?.imdb_id || null;
      const trailerKey = existing?.trailer_key || null;
      if (!existing || !existing.imdb_id) {
        try {
          const detailRes = await fetch(`${TMDB_BASE_URL}/movie/${encodeURIComponent(idStr)}?api_key=${TMDB_API_KEY}&language=en-US`);
          if (detailRes.ok) {
            const detailData = await detailRes.json();
            if (detailData.runtime) duration = `${detailData.runtime}m`;
            if (detailData.imdb_id) imdbId = detailData.imdb_id;
          }
        } catch (_) {
        }
      }
      try {
        await db.insert(movies).values({
          id: idStr,
          title: m.title,
          year,
          genre: genresStr,
          duration,
          synopsis,
          posterUrl,
          rating,
          imdbId
        }).onConflictDoUpdate({
          target: movies.id,
          set: {
            imdbId: imdbId || import_drizzle_orm2.sql`movies.imdb_id`,
            duration,
            rating
          }
        });
      } catch (_) {
      }
      return {
        id: idStr,
        title: m.title,
        year,
        genre: genresStr,
        duration,
        synopsis,
        poster_url: posterUrl,
        rating,
        imdb_id: imdbId,
        trailer_key: trailerKey
      };
    })
  );
  return enriched;
}
async function searchTMDBMovies(query) {
  const cleanQuery = query.trim();
  if (!TMDB_API_KEY || cleanQuery.length < 2) {
    return [];
  }
  try {
    const params = new URLSearchParams({
      api_key: TMDB_API_KEY,
      query: cleanQuery,
      include_adult: "false",
      language: "en-US",
      page: "1"
    });
    const res = await fetch(`${TMDB_BASE_URL}/search/movie?${params.toString()}`);
    if (!res.ok) {
      console.error("TMDB search error", res.status, await res.text());
      return [];
    }
    const data = await res.json();
    const rawResults = Array.isArray(data?.results) ? data.results : [];
    const validEntries = rawResults.filter(
      (m) => m && m.id && typeof m.title === "string" && m.title.trim().length > 0
    );
    const withPoster = validEntries.filter((m) => Boolean(m.poster_path));
    const selected = (withPoster.length > 0 ? withPoster : validEntries).slice(0, 10);
    return selected.map((m) => {
      const year = m.release_date ? parseInt(String(m.release_date).split("-")[0], 10) || 0 : 0;
      const genresList = (m.genre_ids || []).map((gid) => GENRES[gid]).filter(Boolean);
      const posterUrl = m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null;
      const overview = typeof m.overview === "string" && m.overview.trim().length > 0 ? m.overview.trim() : "No synopsis available.";
      const rating = m.vote_average ? parseFloat(Number(m.vote_average).toFixed(1)) : 0;
      return {
        id: String(m.id),
        title: m.title.trim(),
        year,
        genre: genresList.join(", ") || "Unknown",
        genres: genresList,
        duration: "",
        synopsis: overview,
        overview,
        poster_url: posterUrl,
        poster: posterUrl,
        rating,
        imdb_id: null,
        trailer_key: null
      };
    });
  } catch (e) {
    console.error("Failed to search TMDB movies", e);
    return [];
  }
}
async function ensureMovieInDb(movieId, fallback) {
  const idStr = String(movieId).trim();
  if (!idStr) return false;
  try {
    const existing = (await db.execute(import_drizzle_orm2.sql`SELECT id FROM movies WHERE id = ${idStr}`)).rows?.[0];
    if (existing) {
      return true;
    }
  } catch (e) {
    console.error("Error checking movie existence:", e);
  }
  let title = typeof fallback?.title === "string" && fallback.title.trim() ? fallback.title.trim() : "";
  let year = typeof fallback?.year === "number" && Number.isFinite(fallback.year) ? Math.trunc(fallback.year) : 0;
  let genre = typeof fallback?.genre === "string" && fallback.genre.trim() || (Array.isArray(fallback?.genres) && fallback.genres.length > 0 ? fallback.genres.join(", ") : "") || "";
  let duration = typeof fallback?.duration === "string" && fallback.duration.trim() ? fallback.duration.trim() : "";
  let synopsis = typeof fallback?.synopsis === "string" && fallback.synopsis.trim() || typeof fallback?.overview === "string" && fallback.overview.trim() || "";
  let posterUrl = fallback?.poster_url ?? fallback?.poster ?? null;
  let rating = typeof fallback?.rating === "number" && Number.isFinite(fallback.rating) ? fallback.rating : 0;
  let imdbId = fallback?.imdb_id ?? null;
  let trailerKey = fallback?.trailer_key ?? null;
  if (TMDB_API_KEY) {
    try {
      const detailRes = await fetch(
        `${TMDB_BASE_URL}/movie/${encodeURIComponent(idStr)}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=videos`
      );
      if (detailRes.ok) {
        const d = await detailRes.json();
        if (d?.title) title = String(d.title).trim();
        if (d?.release_date) {
          const parsedYear = parseInt(String(d.release_date).split("-")[0], 10);
          if (Number.isFinite(parsedYear)) year = parsedYear;
        }
        if (Array.isArray(d?.genres) && d.genres.length > 0) {
          genre = d.genres.map((g) => g?.name).filter(Boolean).join(", ");
        }
        if (typeof d?.runtime === "number" && d.runtime > 0) {
          duration = `${d.runtime}m`;
        }
        if (typeof d?.overview === "string" && d.overview.trim()) {
          synopsis = d.overview.trim();
        }
        if (d?.poster_path) {
          posterUrl = `https://image.tmdb.org/t/p/w500${d.poster_path}`;
        }
        if (typeof d?.vote_average === "number") {
          rating = parseFloat(d.vote_average.toFixed(1));
        }
        if (d?.imdb_id) {
          imdbId = String(d.imdb_id);
        }
        if (Array.isArray(d?.videos?.results)) {
          const trailer = d.videos.results.find((v) => v.site === "YouTube" && v.type === "Trailer" && v.official) || d.videos.results.find((v) => v.site === "YouTube" && v.type === "Trailer") || d.videos.results.find((v) => v.site === "YouTube" && (v.type === "Teaser" || v.type === "Clip"));
          if (trailer?.key) {
            trailerKey = String(trailer.key);
          }
        }
      }
    } catch (e) {
      console.error("Failed to fetch movie details from TMDB for upsert:", e);
    }
  }
  if (!title) {
    return false;
  }
  try {
    await db.insert(movies).values({
      id: idStr,
      title,
      year,
      genre: genre || "Unknown",
      duration: duration || "120m",
      synopsis: synopsis || "No synopsis available.",
      posterUrl,
      rating,
      imdbId,
      trailerKey
    }).onConflictDoUpdate({
      target: movies.id,
      set: {
        title,
        year: year || import_drizzle_orm2.sql`movies.year`,
        genre: genre || import_drizzle_orm2.sql`movies.genre`,
        duration: duration || import_drizzle_orm2.sql`movies.duration`,
        synopsis: synopsis || import_drizzle_orm2.sql`movies.synopsis`,
        posterUrl: posterUrl || import_drizzle_orm2.sql`movies.poster_url`,
        rating: rating || import_drizzle_orm2.sql`movies.rating`,
        imdbId: imdbId || import_drizzle_orm2.sql`movies.imdb_id`,
        trailerKey: trailerKey || import_drizzle_orm2.sql`movies.trailer_key`
      }
    });
    return true;
  } catch (e) {
    console.error("Failed to upsert movie into DB:", e);
    return false;
  }
}

// app.ts
var import_bcryptjs = __toESM(require("bcryptjs"));
var import_jsonwebtoken2 = __toESM(require("jsonwebtoken"));
var JWT_SECRET2 = process.env.JWT_SECRET || "super-secret-guest-key";
function createApp() {
  const app2 = (0, import_express.default)();
  app2.use(import_express.default.json({ limit: "50mb" }));
  app2.get("/api/health", async (_req, res) => {
    const checks = {
      env: {
        hasFirebaseServiceAccount: !!process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
        hasTmdbKey: !!process.env.TMDB_API_KEY,
        hasGeminiKey: !!process.env.GEMINI_API_KEY || !!process.env.GOOGLE_GENERATIVE_AI_API_KEY,
        hasJwtSecret: !!process.env.JWT_SECRET,
        hasDatabaseUrl: !!process.env.DATABASE_URL,
        nodeEnv: process.env.NODE_ENV,
        isVercel: !!process.env.VERCEL
      }
    };
    try {
      await db.execute(import_drizzle_orm3.sql`SELECT 1`);
      checks.database = "ok";
    } catch (e) {
      checks.database = `error: ${e.message}`;
    }
    res.json(checks);
  });
  app2.post("/api/auth/register", async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: "Username and password required" });
    const cleanUsername = username.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!cleanUsername) return res.status(400).json({ error: "Username must contain alphanumeric characters" });
    try {
      const existingUser = (await db.select().from(users).where((0, import_drizzle_orm3.eq)(users.name, cleanUsername))).at(0);
      if (existingUser) {
        if (!existingUser.password) return res.status(400).json({ error: "Username already taken" });
        const isValid = await import_bcryptjs.default.compare(password, existingUser.password);
        if (isValid) {
          const token2 = import_jsonwebtoken2.default.sign({ uid: existingUser.id, name: existingUser.name }, JWT_SECRET2, { expiresIn: "30d" });
          return res.json({ token: token2, user: { uid: existingUser.id, name: existingUser.name } });
        }
        return res.status(400).json({ error: "Username already taken" });
      }
      const hashedPassword = await import_bcryptjs.default.hash(password, 10);
      const userId = `guest_${(0, import_crypto.randomUUID)()}`;
      await db.insert(users).values({
        id: userId,
        name: cleanUsername,
        password: hashedPassword,
        email: `${cleanUsername}@guest.watchit.com`,
        bio: "Guest Cinephile",
        avatarUrl: `https://api.dicebear.com/7.x/avataaars/svg?seed=${userId}`,
        tasteDna: JSON.stringify({})
      });
      const token = import_jsonwebtoken2.default.sign({ uid: userId, name: cleanUsername }, JWT_SECRET2, { expiresIn: "30d" });
      res.json({ token, user: { uid: userId, name: cleanUsername } });
    } catch (error) {
      console.error("Register error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.post("/api/auth/login", async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: "Username and password required" });
    const cleanUsername = username.toLowerCase().replace(/[^a-z0-9]/g, "");
    try {
      const user = (await db.select().from(users).where((0, import_drizzle_orm3.eq)(users.name, cleanUsername))).at(0);
      if (!user) {
        return res.status(401).json({ error: "Invalid username or password" });
      }
      if (!user.password) return res.status(401).json({ error: "Invalid username or password" });
      const isValid = await import_bcryptjs.default.compare(password, user.password);
      if (!isValid) return res.status(401).json({ error: "Invalid username or password" });
      const token = import_jsonwebtoken2.default.sign({ uid: user.id, name: user.name }, JWT_SECRET2, { expiresIn: "30d" });
      res.json({ token, user: { uid: user.id, name: user.name } });
    } catch (error) {
      console.error("Login error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.get("/api/movies/:id/reviews", requireAuth, async (req, res) => {
    const { id } = req.params;
    const TMDB_API_KEY2 = process.env.TMDB_API_KEY;
    if (!TMDB_API_KEY2) {
      return res.json([]);
    }
    try {
      const resp = await fetch(`https://api.themoviedb.org/3/movie/${encodeURIComponent(id)}/reviews?api_key=${TMDB_API_KEY2}&language=en-US&page=1`);
      if (!resp.ok) return res.json([]);
      const data = await resp.json();
      if (data.results && data.results.length > 0) {
        const shortReviews = data.results.filter((r) => r.content && r.content.length <= 250);
        const reviews = shortReviews.slice(0, 2).map((r) => ({
          author: r.author,
          content: r.content
        }));
        return res.json(reviews);
      }
      res.json([]);
    } catch (e) {
      console.error("Error fetching reviews", e);
      res.json([]);
    }
  });
  app2.get("/api/movies/:id/trailer", requireAuth, async (req, res) => {
    const { id } = req.params;
    try {
      const movieRow = (await db.execute(import_drizzle_orm3.sql`SELECT trailer_key FROM movies WHERE id = ${id}`)).rows?.[0];
      if (movieRow && movieRow.trailer_key) {
        return res.json({ trailer_key: movieRow.trailer_key });
      }
      const trailerKey = await fetchMovieTrailer(id);
      if (trailerKey) {
        try {
          await db.update(movies).set({ trailerKey }).where((0, import_drizzle_orm3.eq)(movies.id, id));
        } catch (_) {
        }
        return res.json({ trailer_key: trailerKey });
      }
      res.json({ trailer_key: null });
    } catch (error) {
      console.error("Get trailer error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.get("/api/movies/:id/credits", requireAuth, async (req, res) => {
    const { id } = req.params;
    try {
      const data = await fetchMovieCredits(id);
      res.json(data);
    } catch (error) {
      console.error("Get credits error", error);
      res.json({ cast: [] });
    }
  });
  app2.get("/api/movies/:id/providers", requireAuth, async (req, res) => {
    const { id } = req.params;
    const parseRegion = (val) => {
      if (typeof val !== "string") return null;
      const clean = val.trim().toUpperCase();
      return /^[A-Z]{2}$/.test(clean) ? clean : null;
    };
    const queryRegion = parseRegion(req.query.region);
    const rawVercelCountry = req.headers["x-vercel-ip-country"];
    const vercelRegion = parseRegion(Array.isArray(rawVercelCountry) ? rawVercelCountry[0] : rawVercelCountry);
    const clientHintRegion = parseRegion(req.query.fallbackRegion);
    const region = queryRegion || vercelRegion || clientHintRegion || "US";
    try {
      const data = await fetchMovieWatchProviders(id, region);
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.setHeader("Vary", "x-vercel-ip-country");
      res.json(data);
    } catch (error) {
      console.error("Get watch providers error", error);
      res.json({
        region,
        isFallback: false,
        link: null,
        flatrate: [],
        rent: [],
        buy: []
      });
    }
  });
  app2.get("/api/movies/:id", requireAuth, async (req, res) => {
    const { id } = req.params;
    try {
      const movieRow = (await db.execute(import_drizzle_orm3.sql`SELECT * FROM movies WHERE id = ${id}`)).rows?.[0];
      if (movieRow) {
        return res.json(movieRow);
      }
      res.status(404).json({ error: "Movie not found" });
    } catch (error) {
      console.error("Get movie error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.get("/api/movies", requireAuth, async (req, res) => {
    const userId = req.user.uid;
    const page = parseInt(req.query.page) || 1;
    const VALID_DECADES = /* @__PURE__ */ new Set([
      "2020s",
      "2010s",
      "2000s",
      "1990s",
      "1980s",
      "1970s",
      "classic"
    ]);
    const DECADE_ALIASES = {
      "90s": "1990s",
      "80s": "1980s",
      "70s": "1970s"
    };
    const rawGenres = typeof req.query.genres === "string" ? req.query.genres.trim() : "";
    const genres = rawGenres ? Array.from(
      new Set(
        rawGenres.split(",").map((g) => parseInt(g.trim(), 10)).filter((id) => Number.isInteger(id) && id > 0)
      )
    ) : [];
    const rawDecade = typeof req.query.decade === "string" ? req.query.decade.trim().toLowerCase() : "";
    const normalizedDecade = DECADE_ALIASES[rawDecade] ?? rawDecade;
    const decade = VALID_DECADES.has(normalizedDecade) ? normalizedDecade : void 0;
    const parsedMaxRuntime = typeof req.query.maxRuntime === "string" ? parseInt(req.query.maxRuntime, 10) : NaN;
    const maxRuntime = Number.isInteger(parsedMaxRuntime) && parsedMaxRuntime >= 40 && parsedMaxRuntime <= 400 ? parsedMaxRuntime : void 0;
    const parsedMinRuntime = typeof req.query.minRuntime === "string" ? parseInt(req.query.minRuntime, 10) : NaN;
    const minRuntime = Number.isInteger(parsedMinRuntime) && parsedMinRuntime >= 40 && parsedMinRuntime <= 400 ? parsedMinRuntime : void 0;
    const parsedMinRating = typeof req.query.minRating === "string" ? parseFloat(req.query.minRating) : NaN;
    const minRating = Number.isFinite(parsedMinRating) && parsedMinRating > 0 && parsedMinRating <= 10 ? parsedMinRating : void 0;
    const hasFilters = Boolean(
      genres.length > 0 || decade || maxRuntime !== void 0 || minRuntime !== void 0 || minRating !== void 0
    );
    try {
      if (hasFilters) {
        const excludedResult = await db.execute(import_drizzle_orm3.sql`
          SELECT movie_id FROM swipes
          WHERE user_id = ${userId}
          AND (
            action IN ('Watched', 'Watchlist', 'Not Interested')
            OR (action IN ('Pass', 'Not Watched') AND timestamp > NOW() - INTERVAL '7 days')
          )
        `);
        const excludedRows = excludedResult.rows || excludedResult;
        const excludedIds = new Set(excludedRows.map((r) => String(r.movie_id)));
        const filters = {
          ...genres.length > 0 ? { genres } : {},
          ...decade ? { decade } : {},
          ...maxRuntime !== void 0 ? { maxRuntime } : {},
          ...minRuntime !== void 0 ? { minRuntime } : {},
          ...minRating !== void 0 ? { minRating } : {}
        };
        const discovered = await discoverFilteredMovies(page, filters, excludedIds);
        return res.json(discovered);
      }
      await loadPopularMovies(page);
      let moviesResult = await db.execute(import_drizzle_orm3.sql`
        SELECT * FROM movies 
        WHERE id NOT IN (
          SELECT movie_id FROM swipes 
          WHERE user_id = ${userId} 
          AND (
            action IN ('Watched', 'Watchlist', 'Not Interested')
            OR (action IN ('Pass', 'Not Watched') AND timestamp > NOW() - INTERVAL '7 days')
          )
        ) 
        ORDER BY RANDOM() 
        LIMIT 10
      `);
      let rows = moviesResult.rows || moviesResult;
      if (rows.length < 10) {
        for (let p = page + 1; p <= page + 3; p++) {
          await loadPopularMovies(p);
          moviesResult = await db.execute(import_drizzle_orm3.sql`
            SELECT * FROM movies 
            WHERE id NOT IN (
              SELECT movie_id FROM swipes 
              WHERE user_id = ${userId} 
              AND (
                action IN ('Watched', 'Watchlist', 'Not Interested')
                OR (action IN ('Pass', 'Not Watched') AND timestamp > NOW() - INTERVAL '7 days')
              )
            ) 
            ORDER BY RANDOM() 
            LIMIT 10
          `);
          rows = moviesResult.rows || moviesResult;
          if (rows.length >= 10) break;
        }
      }
      if (rows.length < 10) {
        const fallbackResult = await db.execute(import_drizzle_orm3.sql`
          SELECT * FROM movies 
          WHERE id NOT IN (
            SELECT movie_id FROM swipes 
            WHERE user_id = ${userId} 
            AND action IN ('Watched', 'Watchlist', 'Not Interested')
          ) 
          ORDER BY RANDOM() 
          LIMIT 10
        `);
        rows = fallbackResult.rows || fallbackResult;
      }
      res.json(rows);
    } catch (error) {
      console.error("Get movies error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.get("/api/search", requireAuth, async (req, res) => {
    const userId = req.user.uid;
    const rawQuery = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (rawQuery.length < 2) {
      return res.json({ results: [] });
    }
    try {
      const tmdbResults = await searchTMDBMovies(rawQuery);
      if (tmdbResults.length === 0) {
        return res.json({ results: [] });
      }
      const movieIds = tmdbResults.map((m) => m.id);
      const [userSwipes, storedMovies] = await Promise.all([
        db.select({ movieId: swipes.movieId, action: swipes.action }).from(swipes).where((0, import_drizzle_orm3.and)((0, import_drizzle_orm3.eq)(swipes.userId, userId), (0, import_drizzle_orm3.inArray)(swipes.movieId, movieIds))),
        db.select({
          id: movies.id,
          duration: movies.duration,
          imdbId: movies.imdbId,
          trailerKey: movies.trailerKey
        }).from(movies).where((0, import_drizzle_orm3.inArray)(movies.id, movieIds))
      ]);
      const actionByMovieId = /* @__PURE__ */ new Map();
      for (const row of userSwipes) {
        if (row.action === "Watched") {
          actionByMovieId.set(row.movieId, "Watched");
        } else if (row.action === "Watchlist") {
          actionByMovieId.set(row.movieId, "Watchlist");
        } else if (row.action === "Pass" || row.action === "Not Watched") {
          actionByMovieId.set(row.movieId, "Pass");
        } else {
          actionByMovieId.set(row.movieId, null);
        }
      }
      const storedById = new Map(storedMovies.map((m) => [m.id, m]));
      const results = tmdbResults.map((movie) => {
        const stored = storedById.get(movie.id);
        return {
          ...movie,
          duration: stored?.duration || movie.duration,
          imdb_id: stored?.imdbId || movie.imdb_id,
          trailer_key: stored?.trailerKey || movie.trailer_key,
          userAction: actionByMovieId.get(movie.id) ?? null
        };
      });
      return res.json({ results });
    } catch (error) {
      console.error("Search movies error", error);
      return res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.post("/api/swipe", requireAuth, async (req, res) => {
    let { movieId, action, movie } = req.body;
    if (action === "Not Watched") action = "Pass";
    const userId = req.user.uid;
    if (!movieId || !action) {
      return res.status(400).json({ error: "movieId and action are required" });
    }
    const normalizedMovieId = String(movieId).trim();
    if (!normalizedMovieId) {
      return res.status(400).json({ error: "movieId and action are required" });
    }
    try {
      const movieReady = await ensureMovieInDb(normalizedMovieId, movie);
      if (!movieReady) {
        return res.status(404).json({ error: "Movie metadata not found" });
      }
      await db.insert(swipes).values({ userId, movieId: normalizedMovieId, action, timestamp: /* @__PURE__ */ new Date() }).onConflictDoUpdate({
        target: [swipes.userId, swipes.movieId],
        set: { action, timestamp: /* @__PURE__ */ new Date() }
      });
      return res.json({ success: true });
    } catch (insertError) {
      console.error("Swipe Save Failed (Insert/Upsert):", insertError);
      try {
        await db.update(swipes).set({ action, timestamp: /* @__PURE__ */ new Date() }).where((0, import_drizzle_orm3.and)((0, import_drizzle_orm3.eq)(swipes.userId, userId), (0, import_drizzle_orm3.eq)(swipes.movieId, normalizedMovieId)));
        await db.execute(import_drizzle_orm3.sql`
          INSERT INTO swipes (user_id, movie_id, action, timestamp)
          VALUES (${userId}, ${normalizedMovieId}, ${action}, NOW())
          ON CONFLICT (user_id, movie_id) DO UPDATE
          SET action = ${action}, timestamp = NOW()
        `);
        return res.json({ success: true });
      } catch (fallbackError) {
        console.error("Swipe Save Failed:", fallbackError);
        return res.status(500).json({ error: "Internal server error" });
      }
    }
  });
  app2.delete("/api/swipe/:movieId", requireAuth, async (req, res) => {
    const { movieId } = req.params;
    const userId = req.user.uid;
    try {
      await db.delete(swipes).where((0, import_drizzle_orm3.and)((0, import_drizzle_orm3.eq)(swipes.userId, userId), (0, import_drizzle_orm3.eq)(swipes.movieId, movieId)));
      res.json({ success: true });
    } catch (error) {
      console.error("Delete swipe error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.put("/api/swipe/:movieId", requireAuth, async (req, res) => {
    const { movieId } = req.params;
    let { action } = req.body;
    if (action === "Not Watched") action = "Pass";
    const userId = req.user.uid;
    try {
      await db.update(swipes).set({ action, timestamp: /* @__PURE__ */ new Date() }).where((0, import_drizzle_orm3.and)((0, import_drizzle_orm3.eq)(swipes.userId, userId), (0, import_drizzle_orm3.eq)(swipes.movieId, movieId)));
      res.json({ success: true });
    } catch (error) {
      console.error("Put swipe error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.get("/api/profile", requireAuth, async (req, res) => {
    const userId = req.user.uid;
    try {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      const [userRows, countsResult, historyResult] = await Promise.all([
        db.select({
          id: users.id,
          name: users.name,
          email: users.email,
          bio: users.bio,
          avatarUrl: users.avatarUrl,
          tasteDna: users.tasteDna
        }).from(users).where((0, import_drizzle_orm3.eq)(users.id, userId)),
        db.execute(import_drizzle_orm3.sql`
          SELECT 
            COUNT(*) FILTER (WHERE action = 'Watched')::int AS watched,
            COUNT(*) FILTER (WHERE action IN ('Pass', 'Not Watched'))::int AS pass,
            COUNT(*) FILTER (WHERE action = 'Watchlist')::int AS watchlist
          FROM swipes
          WHERE user_id = ${userId}
        `),
        db.execute(import_drizzle_orm3.sql`
          SELECT 
            m.id, 
            m.title, 
            m.year, 
            m.genre, 
            m.duration,
            m.synopsis, 
            m.poster_url, 
            m.rating, 
            m.imdb_id, 
            m.trailer_key, 
            s.action 
          FROM swipes s 
          JOIN movies m ON s.movie_id = m.id 
          WHERE s.user_id = ${userId} 
          ORDER BY s.timestamp DESC
        `)
      ]);
      const user = userRows[0];
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }
      const countsRow = (countsResult.rows || countsResult)[0] || {};
      const counts = {
        watched: Number(countsRow.watched || 0),
        pass: Number(countsRow.pass || 0),
        watchlist: Number(countsRow.watchlist || 0)
      };
      const history = historyResult.rows || historyResult;
      res.json({
        ...user,
        avatar_url: user.avatarUrl,
        taste_dna: user.tasteDna ? JSON.parse(user.tasteDna) : {},
        counts,
        history
      });
    } catch (error) {
      console.error("Get profile error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.put("/api/profile", requireAuth, async (req, res) => {
    const userId = req.user.uid;
    const { name, bio, avatar_url } = req.body;
    try {
      await db.update(users).set({ name, bio, avatarUrl: avatar_url }).where((0, import_drizzle_orm3.eq)(users.id, userId));
      res.json({ success: true });
    } catch (error) {
      console.error("Put profile error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.get("/api/conversations", requireAuth, async (req, res) => {
    const userId = req.user.uid;
    try {
      const convos = await db.select().from(conversations).where((0, import_drizzle_orm3.eq)(conversations.userId, userId)).orderBy((0, import_drizzle_orm3.desc)(conversations.updatedAt));
      res.json(convos);
    } catch (error) {
      console.error("Get conversations error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.get("/api/conversations/:id", requireAuth, async (req, res) => {
    const { id } = req.params;
    const userId = req.user.uid;
    try {
      const convo = (await db.select().from(conversations).where((0, import_drizzle_orm3.and)((0, import_drizzle_orm3.eq)(conversations.id, id), (0, import_drizzle_orm3.eq)(conversations.userId, userId)))).at(0);
      if (!convo) return res.status(404).json({ error: "Not found" });
      const msgs = await db.select().from(messages).where((0, import_drizzle_orm3.eq)(messages.conversationId, id)).orderBy(messages.timestamp);
      res.json({ conversation: convo, messages: msgs });
    } catch (error) {
      console.error("Get conversation error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });
  const handleDeleteChatSession = async (req, res) => {
    const chatId = (req.params.chatId || req.params.id)?.trim();
    const user = req.user;
    const userId = user?.uid || user?.id || user?.sub;
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized: Missing user identity" });
    }
    if (!chatId) {
      return res.status(400).json({ error: "chatId parameter is required" });
    }
    try {
      const convo = (await db.select().from(conversations).where((0, import_drizzle_orm3.and)((0, import_drizzle_orm3.eq)(conversations.id, chatId), (0, import_drizzle_orm3.eq)(conversations.userId, userId)))).at(0);
      if (!convo) {
        const anyConvo = (await db.select({ id: conversations.id }).from(conversations).where((0, import_drizzle_orm3.eq)(conversations.id, chatId))).at(0);
        if (!anyConvo) {
          return res.status(404).json({ error: "Chat session not found" });
        }
        return res.status(403).json({ error: "Forbidden: You do not have permission to delete this chat session" });
      }
      await db.delete(messages).where((0, import_drizzle_orm3.eq)(messages.conversationId, chatId));
      await db.delete(conversations).where((0, import_drizzle_orm3.and)((0, import_drizzle_orm3.eq)(conversations.id, chatId), (0, import_drizzle_orm3.eq)(conversations.userId, userId)));
      return res.json({ success: true, message: "Chat deleted successfully" });
    } catch (error) {
      console.error("[DELETE /api/chat/:chatId] Error deleting chat session:", error);
      return res.status(500).json({
        error: "Internal server error: Failed to delete chat session",
        details: error?.message || String(error)
      });
    }
  };
  app2.delete("/api/chat/:chatId", requireAuth, handleDeleteChatSession);
  app2.delete("/api/conversations/:chatId", requireAuth, handleDeleteChatSession);
  app2.post("/api/chat", requireAuth, async (req, res) => {
    const { query, conversationId } = req.body;
    const userId = req.user.uid;
    if (!query) {
      return res.status(400).json({ error: "Query parameter is required" });
    }
    try {
      const user = (await db.select({ tasteDna: users.tasteDna }).from(users).where((0, import_drizzle_orm3.eq)(users.id, userId))).at(0);
      const historyResult = await db.execute(import_drizzle_orm3.sql`SELECT m.title, s.action FROM movies m JOIN swipes s ON m.id = s.movie_id WHERE s.user_id = ${userId} ORDER BY s.timestamp DESC LIMIT 20`);
      const history = historyResult.rows || historyResult;
      const historyStr = history.map((h) => `${h.title} (${h.action})`).join(", ");
      let convId = conversationId;
      if (!convId) {
        convId = (0, import_crypto.randomUUID)();
        const title = query.length > 30 ? query.substring(0, 30) + "..." : query;
        await db.insert(conversations).values({ id: convId, userId, title });
      } else {
        await db.execute(import_drizzle_orm3.sql`UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ${convId}`);
      }
      await db.insert(messages).values({ id: (0, import_crypto.randomUUID)(), conversationId: convId, role: "user", content: query });
      const chatHistoryResult = await db.execute(import_drizzle_orm3.sql`SELECT role, content FROM messages WHERE conversation_id = ${convId} ORDER BY timestamp ASC LIMIT 20`);
      const chatHistory = chatHistoryResult.rows || chatHistoryResult;
      const chatHistoryStr = chatHistory.map((m) => `${m.role === "user" ? "User" : "Cine Noir"}: ${m.content}`).join("\n\n");
      let response = await getRecommendations(user?.tasteDna || "", historyStr, query, chatHistoryStr);
      try {
        const parsed = JSON.parse(response);
        if (parsed.recommendations && Array.isArray(parsed.recommendations)) {
          for (let rec of parsed.recommendations) {
            const cleanRecTitle = (rec.title || "").replace(/\s*[\(\[\{]\d{4}[\)\]\}]\s*$/, "").trim();
            let m = (await db.execute(import_drizzle_orm3.sql`SELECT id, title, year, poster_url, rating FROM movies WHERE lower(title) = lower(${cleanRecTitle}) OR lower(title) = lower(${rec.title})`)).rows?.[0];
            if (!m || !m.poster_url) {
              const searched = await searchMovieAndSave(rec.title, rec.year);
              if (searched) {
                m = searched;
              }
            }
            if (m) {
              rec.movie_id = m.id;
              rec.poster_url = m.poster_url || m.posterUrl;
              if (m.title) rec.title = m.title;
              if (m.year) rec.year = m.year;
              if (m.rating) rec.rating = m.rating;
            }
          }
          response = JSON.stringify(parsed);
        }
      } catch (e) {
        console.error("Failed to parse recommendations", e);
      }
      await db.insert(messages).values({ id: (0, import_crypto.randomUUID)(), conversationId: convId, role: "ai", content: response });
      res.json({ response, conversationId: convId });
    } catch (error) {
      console.error("Chat endpoint error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });
  return app2;
}
var app = createApp();
var app_default = app;
if (!process.env.VERCEL) {
  async function startLocalServer() {
    const { createServer: createViteServer } = await import("vite");
    const portRaw = process.env.PORT ?? "3000";
    const PORT = Number(portRaw);
    if (!Number.isInteger(PORT) || PORT <= 0) {
      throw new Error("PORT must be a positive integer.");
    }
    if (process.env.NODE_ENV !== "production") {
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa"
      });
      app.use(vite.middlewares);
    } else {
      const { default: path } = await import("path");
      const distPath = path.join(process.cwd(), "dist");
      const { default: express2 } = await import("express");
      app.use(express2.static(distPath, {
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (base === "sw.js" || base === "registerSW.js") {
            res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
          } else if (base === "manifest.webmanifest") {
            res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
            res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
          }
        }
      }));
      app.get("*", (req, res) => {
        if (req.path.startsWith("/api/") || /^\/(sw\.js|registerSW\.js|manifest\.webmanifest|workbox-[^/]+\.js)$/.test(req.path)) {
          return res.status(404).end();
        }
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  }
  startLocalServer().catch(console.error);
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  app,
  createApp
});
