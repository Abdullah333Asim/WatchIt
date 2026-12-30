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
  movieNightRooms: () => movieNightRooms,
  movies: () => movies,
  roomParticipants: () => roomParticipants,
  roomVotes: () => roomVotes,
  swipes: () => swipes,
  users: () => users
});
var import_pg_core = require("drizzle-orm/pg-core");
var users = (0, import_pg_core.pgTable)("users", {
  id: (0, import_pg_core.text)("id").primaryKey(),
  name: (0, import_pg_core.text)("name"),
  username: (0, import_pg_core.text)("username"),
  email: (0, import_pg_core.text)("email"),
  bio: (0, import_pg_core.text)("bio"),
  avatarUrl: (0, import_pg_core.text)("avatar_url"),
  tasteDna: (0, import_pg_core.text)("taste_dna"),
  password: (0, import_pg_core.text)("password"),
  isPublic: (0, import_pg_core.boolean)("is_public").notNull().default(false)
}, (table) => ({
  nameIdx: (0, import_pg_core.index)("users_name_idx").on(table.name)
}));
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
  trailerKey: (0, import_pg_core.text)("trailer_key"),
  mediaType: (0, import_pg_core.text)("media_type").notNull().default("movie")
}, (table) => ({
  mediaTypeIdx: (0, import_pg_core.index)("movies_media_type_idx").on(table.mediaType)
}));
var swipes = (0, import_pg_core.pgTable)("swipes", {
  userId: (0, import_pg_core.text)("user_id").notNull().references(() => users.id),
  movieId: (0, import_pg_core.text)("movie_id").notNull().references(() => movies.id),
  action: (0, import_pg_core.text)("action"),
  sentiment: (0, import_pg_core.text)("sentiment"),
  timestamp: (0, import_pg_core.timestamp)("timestamp").defaultNow()
}, (table) => ({
  pk: (0, import_pg_core.primaryKey)({ columns: [table.userId, table.movieId] }),
  userIdIdx: (0, import_pg_core.index)("swipes_user_id_idx").on(table.userId),
  userActionIdx: (0, import_pg_core.index)("swipes_user_action_idx").on(table.userId, table.action),
  userTimestampIdx: (0, import_pg_core.index)("swipes_user_timestamp_idx").on(table.userId, table.timestamp),
  userActionTimestampIdx: (0, import_pg_core.index)("swipes_user_action_timestamp_idx").on(table.userId, table.action, table.timestamp)
}));
var conversations = (0, import_pg_core.pgTable)("conversations", {
  id: (0, import_pg_core.text)("id").primaryKey(),
  userId: (0, import_pg_core.text)("user_id").notNull().references(() => users.id),
  title: (0, import_pg_core.text)("title"),
  updatedAt: (0, import_pg_core.timestamp)("updated_at").defaultNow()
}, (table) => ({
  userIdIdx: (0, import_pg_core.index)("conversations_user_id_idx").on(table.userId),
  userUpdatedIdx: (0, import_pg_core.index)("conversations_user_updated_idx").on(table.userId, table.updatedAt)
}));
var messages = (0, import_pg_core.pgTable)("messages", {
  id: (0, import_pg_core.text)("id").primaryKey(),
  conversationId: (0, import_pg_core.text)("conversation_id").notNull().references(() => conversations.id),
  role: (0, import_pg_core.text)("role"),
  content: (0, import_pg_core.text)("content"),
  timestamp: (0, import_pg_core.timestamp)("timestamp").defaultNow()
}, (table) => ({
  conversationIdIdx: (0, import_pg_core.index)("messages_conversation_id_idx").on(table.conversationId),
  conversationTimestampIdx: (0, import_pg_core.index)("messages_conversation_timestamp_idx").on(table.conversationId, table.timestamp)
}));
var movieNightRooms = (0, import_pg_core.pgTable)("movie_night_rooms", {
  id: (0, import_pg_core.text)("id").primaryKey(),
  code: (0, import_pg_core.text)("code").notNull().unique(),
  hostId: (0, import_pg_core.text)("host_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  mediaType: (0, import_pg_core.text)("media_type").notNull().default("movie"),
  filtersJson: (0, import_pg_core.text)("filters_json"),
  deckJson: (0, import_pg_core.text)("deck_json").notNull(),
  status: (0, import_pg_core.text)("status").notNull().default("active"),
  createdAt: (0, import_pg_core.timestamp)("created_at").notNull().defaultNow()
}, (table) => ({
  hostIdIdx: (0, import_pg_core.index)("movie_night_rooms_host_id_idx").on(table.hostId),
  statusIdx: (0, import_pg_core.index)("movie_night_rooms_status_idx").on(table.status)
}));
var roomParticipants = (0, import_pg_core.pgTable)("room_participants", {
  roomId: (0, import_pg_core.text)("room_id").notNull().references(() => movieNightRooms.id, { onDelete: "cascade" }),
  userId: (0, import_pg_core.text)("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  joinedAt: (0, import_pg_core.timestamp)("joined_at").notNull().defaultNow()
}, (table) => ({
  pk: (0, import_pg_core.primaryKey)({ columns: [table.roomId, table.userId] }),
  roomIdIdx: (0, import_pg_core.index)("room_participants_room_id_idx").on(table.roomId),
  userIdIdx: (0, import_pg_core.index)("room_participants_user_id_idx").on(table.userId),
  roomJoinedIdx: (0, import_pg_core.index)("room_participants_room_joined_idx").on(table.roomId, table.joinedAt)
}));
var roomVotes = (0, import_pg_core.pgTable)("room_votes", {
  roomId: (0, import_pg_core.text)("room_id").notNull().references(() => movieNightRooms.id, { onDelete: "cascade" }),
  userId: (0, import_pg_core.text)("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  movieId: (0, import_pg_core.text)("movie_id").notNull(),
  vote: (0, import_pg_core.text)("vote").notNull(),
  votedAt: (0, import_pg_core.timestamp)("voted_at").notNull().defaultNow()
}, (table) => ({
  pk: (0, import_pg_core.primaryKey)({ columns: [table.roomId, table.userId, table.movieId] }),
  roomIdIdx: (0, import_pg_core.index)("room_votes_room_id_idx").on(table.roomId),
  roomMovieIdx: (0, import_pg_core.index)("room_votes_room_movie_idx").on(table.roomId, table.movieId)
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
var poolOptions = {
  ...sqlSsl ? { ssl: { rejectUnauthorized: sqlSslRejectUnauthorized } } : {},
  max: 10,
  connectionTimeoutMillis: 15e3,
  idleTimeoutMillis: 2e4,
  keepAlive: true,
  keepAliveInitialDelayMillis: 1e4
};
var pool = new import_pg.default.Pool(
  sqlConnectionString ? {
    connectionString: sqlConnectionString,
    ...poolOptions
  } : {
    host: process.env.SQL_HOST,
    port: sqlPort,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    ...poolOptions
  }
);
pool.on("error", (err) => {
  console.error("Unexpected idle pg client error:", err.message);
});
var db = (0, import_node_postgres.drizzle)(pool, { schema: schema_exports });

// app.ts
var import_drizzle_orm3 = require("drizzle-orm");

// server/gemini.ts
var import_genai = require("@google/genai");
var import_openai = __toESM(require("openai"));
var import_dotenv = __toESM(require("dotenv"));
import_dotenv.default.config();
var MODEL_ATTEMPT_TIMEOUT_MS = 9e3;
var OVERALL_LLM_BUDGET_MS = 22e3;
var MIN_ATTEMPT_BUDGET_MS = 500;
var DEFAULT_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-helium",
  "gemini-3.8-flash"
];
var MINIMAL_THINKING_MODELS = /* @__PURE__ */ new Set([
  "gemini-3.5-flash-lite",
  "gemini-helium",
  "gemini-3.6-flash",
  "gemini-3.1-flash-lite",
  "gemini-3-flash-preview"
]);
var LOW_THINKING_MODELS = /* @__PURE__ */ new Set([
  "gemini-3.8-flash",
  "gemini-4-neon",
  "gemini-4-carbon",
  "gemini-4-hydrogen",
  "gemini-3.1-pro-preview",
  "gemini-3-pro-preview"
]);
var geminiApiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "").trim();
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
var ProviderTimeoutError = class extends Error {
  constructor(message) {
    super(message);
    this.status = "TIMEOUT";
    this.code = "TIMEOUT";
    this.name = "ProviderTimeoutError";
  }
};
function getGeminiModelChain() {
  const override = process.env.GEMINI_MODEL?.trim();
  const candidates = override ? [override, ...DEFAULT_GEMINI_MODELS] : [...DEFAULT_GEMINI_MODELS];
  return Array.from(new Set(candidates));
}
function getThinkingConfig(model) {
  const normalized = model.trim().toLowerCase().replace(/^models\//, "");
  if (MINIMAL_THINKING_MODELS.has(normalized)) {
    return { thinkingLevel: import_genai.ThinkingLevel.MINIMAL };
  }
  if (LOW_THINKING_MODELS.has(normalized)) {
    return { thinkingLevel: import_genai.ThinkingLevel.LOW };
  }
  if (normalized.startsWith("gemini-2.5-flash")) {
    return { thinkingBudget: 0 };
  }
  return void 0;
}
function getErrorStatus(error) {
  if (error instanceof ProviderTimeoutError) return "TIMEOUT";
  if (error instanceof AggregateError) {
    const statuses = error.errors.map((e) => String(getErrorStatus(e)));
    return statuses.length > 0 ? statuses.join(",") : "ERROR";
  }
  if (!error || typeof error !== "object") return "ERROR";
  const err = error;
  if (err.name === "AbortError" || err.name === "TimeoutError" || err.code === "ABORT_ERR") {
    return "TIMEOUT";
  }
  const statusCandidates = [
    err.status,
    err.statusCode,
    err.error?.code,
    err.cause?.status,
    err.cause?.statusCode
  ];
  for (const val of statusCandidates) {
    if (typeof val === "number" && Number.isFinite(val)) return val;
    if (typeof val === "string" && /^\d{3}$/.test(val)) return Number(val);
  }
  const msg = typeof err.message === "string" ? err.message : "";
  const statusMatch = msg.match(/\b(400|401|403|404|408|429|500|502|503|504)\b/);
  if (statusMatch) return Number(statusMatch[1]);
  if (typeof err.code === "string" && err.code) return err.code;
  return "ERROR";
}
async function runWithAttemptTimeout(timeoutMs, parentSignal, label, fn) {
  if (parentSignal.aborted) {
    throw new ProviderTimeoutError(`${label} aborted before start`);
  }
  const attemptController = new AbortController();
  let timer;
  let rejectTimeout;
  const timeoutPromise = new Promise((_resolve, reject) => {
    rejectTimeout = reject;
  });
  const onParentAbort = () => {
    const err = new ProviderTimeoutError(`${label} aborted by overall budget`);
    attemptController.abort(err);
    rejectTimeout(err);
  };
  parentSignal.addEventListener("abort", onParentAbort, { once: true });
  timer = setTimeout(() => {
    const err = new ProviderTimeoutError(`${label} timed out after ${timeoutMs}ms`);
    attemptController.abort(err);
    rejectTimeout(err);
  }, timeoutMs);
  const workPromise = fn(attemptController.signal);
  workPromise.catch(() => {
  });
  try {
    return await Promise.race([workPromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
    parentSignal.removeEventListener("abort", onParentAbort);
  }
}
async function getRecommendations(preferences, history, query, chatHistoryText = "") {
  const safePreferences = (preferences || "").replace(/[\r\n\t]+/g, " ").slice(0, 600);
  const safeHistory = (history || "").replace(/\r/g, "").slice(0, 12e3);
  const safeQuery = (query || "").replace(/[\r\n\t]+/g, " ").slice(0, 500);
  const safeChatHistory = (chatHistoryText || "").slice(0, 2400);
  const systemInstruction = `
You are WatchIt's AI cinema and TV curator: knowledgeable, concise, and perceptive, speaking naturally like a sharp cinephile in a dark screening room.

Response Rules:
1. Write a natural, well-paced conversational reply in clean Markdown. Never output raw JSON in the prose or mention hidden tags like <movies_json>.
2. Whenever the user asks for movie or TV recommendations, or whenever you recommend specific movies or TV shows to watch, you MUST append a single machine-readable block at the VERY END of your reply containing EVERY recommended title (up to 6 titles). Never return a plain-text list of recommendations without this tag.
3. Exact required format for recommendations (strict valid JSON directly inside the tags, NO markdown code fences around or inside the tags, NO trailing commas, and NO text after </movies_json>):
<movies_json>[{"title":"Severance","year":2022,"type":"tv"},{"title":"Arrival","year":2016,"type":"movie"}]</movies_json>
Use exact canonical English titles, 4-digit integer release/first-air years, and set "type" to "movie" for films or "tv" for TV shows/series/miniseries.
4. For purely conversational replies (greetings, general film questions, plot or theme discussions, trivia, or opinions where you are NOT recommending titles to watch), OMIT the <movies_json> tag completely so the reply stays text-only.
5. Watch history & taste guidance:
   - Never re-recommend titles from Watched or Not Interested.
   - Avoid re-recommending titles from Watchlist UNLESS the user explicitly asks you to pick from their Watchlist (in which case choose from their Watchlist and still include those picks in <movies_json>).
   - Lean toward the tone, craft, and themes of the user's Loved titles, and steer clear of the tone and tropes of their Disliked titles.
`.trim();
  const userPrompt = `
User's Taste Notes: ${safePreferences || "Not specified yet."}
User's Watch History & Taste Signals (TV shows are marked with [TV]):
${safeHistory || "- None yet."}

Previous Conversation:
${safeChatHistory || "None."}

User Message: ${safeQuery}
`.trim();
  const fetchLocalVault = () => {
    return [
      "The projection booth hit a brief snag, so I pulled three atmospheric staples from the archive while the line clears:",
      "",
      "- **Blade Runner 2049** (2017) \u2014 Monumental neo-noir sci-fi with hypnotic pacing and unforgettable cinematography.",
      "- **Drive** (2011) \u2014 Razor-sharp Los Angeles nighttime thriller steeped in tension and restraint.",
      "- **Chinatown** (1974) \u2014 The gold standard of sun-bleached detective mystery.",
      "",
      '<movies_json>[{"title":"Blade Runner 2049","year":2017,"type":"movie"},{"title":"Drive","year":2011,"type":"movie"},{"title":"Chinatown","year":1974,"type":"movie"}]</movies_json>'
    ].join("\n");
  };
  const openRouterApiKey = (process.env.OPENROUTER_API_KEY || "").trim();
  if (!ai && !openRouterApiKey) {
    console.warn("[chat-llm] No AI provider API keys configured. Using local vault.");
    return fetchLocalVault();
  }
  const deadlineMs = Date.now() + OVERALL_LLM_BUDGET_MS;
  const overallController = new AbortController();
  let winnerFound = false;
  const overallTimer = setTimeout(() => {
    overallController.abort(
      new ProviderTimeoutError(`Overall LLM budget (${OVERALL_LLM_BUDGET_MS}ms) exceeded`)
    );
  }, OVERALL_LLM_BUDGET_MS);
  const fetchGeminiWithFallback = async () => {
    if (!ai) {
      throw new Error("GEMINI_API_KEY not configured.");
    }
    const models = getGeminiModelChain();
    let lastError;
    for (let i = 0; i < models.length; i++) {
      const model = models[i];
      const remainingMs = deadlineMs - Date.now();
      if (overallController.signal.aborted || remainingMs < MIN_ATTEMPT_BUDGET_MS) {
        if (!winnerFound) {
          console.warn(`[gemini] budget exhausted before trying ${model}`);
        }
        break;
      }
      const attemptTimeoutMs = Math.min(MODEL_ATTEMPT_TIMEOUT_MS, remainingMs);
      const thinkingConfig = getThinkingConfig(model);
      const startedAt = Date.now();
      try {
        const text2 = await runWithAttemptTimeout(
          attemptTimeoutMs,
          overallController.signal,
          `gemini:${model}`,
          async (signal) => {
            const response = await ai.models.generateContent({
              model,
              contents: userPrompt,
              config: {
                systemInstruction,
                ...thinkingConfig ? { thinkingConfig } : {},
                abortSignal: signal,
                httpOptions: {
                  timeout: attemptTimeoutMs
                }
              }
            });
            const content = response.text?.trim();
            if (!content) {
              throw new Error("Empty response");
            }
            return content;
          }
        );
        return text2;
      } catch (error) {
        lastError = error;
        if (winnerFound) {
          throw error;
        }
        const status = getErrorStatus(error);
        const elapsedMs = Date.now() - startedAt;
        const hasNext = i < models.length - 1;
        console.warn(
          `[gemini] ${model} failed (${status}, ${elapsedMs}ms)${hasNext ? " -> trying next fallback" : ""}`
        );
        if (status === 401 || overallController.signal.aborted) {
          break;
        }
      }
    }
    throw lastError ?? new Error("All Gemini models failed.");
  };
  const fetchOpenRouter = async () => {
    const remainingMs = deadlineMs - Date.now();
    if (overallController.signal.aborted || remainingMs < MIN_ATTEMPT_BUDGET_MS) {
      throw new ProviderTimeoutError("OpenRouter skipped: overall budget exhausted");
    }
    const attemptTimeoutMs = Math.min(MODEL_ATTEMPT_TIMEOUT_MS, remainingMs);
    const model = (process.env.OPENROUTER_MODEL || "").trim() || "meta-llama/llama-3.1-8b-instruct";
    const startedAt = Date.now();
    const openrouter = new import_openai.default({
      baseURL: "https://openrouter.ai/api/v1",
      apiKey: openRouterApiKey,
      maxRetries: 0,
      timeout: attemptTimeoutMs,
      defaultHeaders: {
        "HTTP-Referer": process.env.APP_URL || "http://localhost:3000",
        "X-Title": "WatchIt"
      }
    });
    try {
      return await runWithAttemptTimeout(
        attemptTimeoutMs,
        overallController.signal,
        `openrouter:${model}`,
        async (signal) => {
          const response = await openrouter.chat.completions.create(
            {
              model,
              messages: [
                { role: "system", content: systemInstruction },
                { role: "user", content: userPrompt }
              ],
              temperature: 0.7
            },
            {
              signal,
              timeout: attemptTimeoutMs,
              maxRetries: 0
            }
          );
          const content = response.choices[0]?.message?.content?.trim();
          if (!content) {
            throw new Error("Empty response");
          }
          return content;
        }
      );
    } catch (error) {
      if (!winnerFound) {
        const status = getErrorStatus(error);
        const elapsedMs = Date.now() - startedAt;
        console.warn(`[openrouter] ${model} failed (${status}, ${elapsedMs}ms)`);
      }
      throw error;
    }
  };
  try {
    const providerTasks = [];
    if (ai) providerTasks.push(fetchGeminiWithFallback());
    if (openRouterApiKey) providerTasks.push(fetchOpenRouter());
    const winner = providerTasks.length === 1 ? await providerTasks[0] : await Promise.any(providerTasks);
    winnerFound = true;
    return winner;
  } catch (error) {
    console.warn(
      `[chat-llm] External AI providers failed (${getErrorStatus(error)}). Using local vault safety net.`
    );
    return fetchLocalVault();
  } finally {
    clearTimeout(overallTimer);
    overallController.abort();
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
if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) {
  console.warn("[security] JWT_SECRET is not set in production; using fallback secret.");
}
var MAX_RATE_LIMIT_KEYS = 5e3;
function createRateLimiter({
  windowMs,
  maxRequests,
  keyPrefix,
  keyGenerator
}) {
  const buckets = /* @__PURE__ */ new Map();
  return (req, res, next) => {
    const now = Date.now();
    const cutoff = now - windowMs;
    const forwarded = req.headers["x-forwarded-for"];
    const clientIp = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim() || req.ip || "unknown";
    const identity = keyGenerator ? keyGenerator(req) : req.user?.uid ? `u:${req.user.uid}` : `ip:${clientIp}`;
    const key = `${keyPrefix}:${identity}`;
    const existing = buckets.get(key);
    const recent = existing ? existing.filter((ts) => ts > cutoff) : [];
    if (recent.length >= maxRequests) {
      const oldestInWindow = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldestInWindow + windowMs - now) / 1e3));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        error: "Too many requests. Please wait a moment and try again."
      });
    }
    recent.push(now);
    if (!buckets.has(key) && buckets.size >= MAX_RATE_LIMIT_KEYS) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey !== void 0) {
        buckets.delete(oldestKey);
      }
    }
    buckets.set(key, recent);
    return next();
  };
}
var MAX_SYNCED_USERS = 2e3;
var syncedUserIds = /* @__PURE__ */ new Set();
var inFlightUserSyncs = /* @__PURE__ */ new Map();
function markUserSynced(uid) {
  if (syncedUserIds.has(uid)) return;
  if (syncedUserIds.size >= MAX_SYNCED_USERS) {
    const oldest = syncedUserIds.values().next().value;
    if (oldest !== void 0) {
      syncedUserIds.delete(oldest);
    }
  }
  syncedUserIds.add(uid);
}
function syncUserInDb(uid, isGuestToken, verifiedUser) {
  const syncKey = `${isGuestToken ? "guest" : "firebase"}:${uid}`;
  const existing = inFlightUserSyncs.get(syncKey);
  if (existing) {
    return existing;
  }
  const syncPromise = (async () => {
    if (isGuestToken) {
      const userExists = (await db.select({ id: users.id }).from(users).where((0, import_drizzle_orm.eq)(users.id, uid))).at(0);
      return Boolean(userExists);
    }
    await db.insert(users).values({
      id: uid,
      name: verifiedUser.name || "Anonymous",
      email: verifiedUser.email,
      bio: "Cinephile",
      avatarUrl: verifiedUser.picture || `https://api.dicebear.com/7.x/avataaars/svg?seed=${uid}`,
      tasteDna: JSON.stringify({})
    }).onConflictDoNothing();
    return true;
  })();
  const tracked = syncPromise.finally(() => {
    if (inFlightUserSyncs.get(syncKey) === tracked) {
      inFlightUserSyncs.delete(syncKey);
    }
  });
  inFlightUserSyncs.set(syncKey, tracked);
  return tracked;
}
var requireAuth = async (req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Unauthorized: Missing token" });
  }
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    return res.status(401).json({ error: "Unauthorized: Missing token" });
  }
  const decodedHeader = import_jsonwebtoken.default.decode(token, { complete: true });
  const isGuestToken = decodedHeader?.header?.alg === "HS256";
  let verifiedUser;
  try {
    if (isGuestToken) {
      const decodedGuest = import_jsonwebtoken.default.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
      if (!decodedGuest?.uid || typeof decodedGuest.uid !== "string") {
        return res.status(401).json({ error: "Unauthorized: Invalid token" });
      }
      verifiedUser = decodedGuest;
    } else {
      verifiedUser = await adminAuth.verifyIdToken(token);
    }
  } catch (authError) {
    console.error(
      isGuestToken ? "Error verifying custom guest JWT:" : "Error verifying Firebase ID token:",
      authError
    );
    return res.status(401).json({ error: "Unauthorized: Invalid token" });
  }
  req.user = verifiedUser;
  const uid = verifiedUser.uid;
  if (!syncedUserIds.has(uid)) {
    try {
      const userReady = await syncUserInDb(uid, isGuestToken, verifiedUser);
      if (!userReady) {
        return res.status(401).json({ error: "Unauthorized: User not found" });
      }
      markUserSynced(uid);
    } catch (dbError) {
      console.error("Database error during authenticated user sync:", dbError);
      return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
    }
  }
  return next();
};
var optionalAuth = async (req, _res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return next();
  }
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    return next();
  }
  const decodedHeader = import_jsonwebtoken.default.decode(token, { complete: true });
  const isGuestToken = decodedHeader?.header?.alg === "HS256";
  if (!isGuestToken) {
    try {
      const decodedToken = await adminAuth.verifyIdToken(token);
      req.user = decodedToken;
    } catch {
    }
    return next();
  }
  try {
    const decodedGuest = import_jsonwebtoken.default.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    if (decodedGuest?.uid && typeof decodedGuest.uid === "string") {
      if (syncedUserIds.has(decodedGuest.uid)) {
        req.user = decodedGuest;
      } else {
        const userExists = await syncUserInDb(decodedGuest.uid, true, decodedGuest);
        if (userExists) {
          markUserSynced(decodedGuest.uid);
          req.user = decodedGuest;
        }
      }
    }
  } catch {
  }
  return next();
};

// server/tmdb.ts
var import_drizzle_orm2 = require("drizzle-orm");
var TMDB_API_KEY = process.env.TMDB_API_KEY;
var TMDB_BASE_URL = "https://api.themoviedb.org/3";
function parseMediaId(id) {
  const clean = String(id || "").trim();
  if (clean.startsWith("tv-")) {
    return { mediaType: "tv", tmdbId: clean.slice(3) };
  }
  return { mediaType: "movie", tmdbId: clean };
}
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
var TV_GENRES = {
  10759: "Action & Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  10762: "Kids",
  9648: "Mystery",
  10765: "Sci-Fi & Fantasy",
  10768: "War & Politics",
  37: "Western",
  10763: "News",
  10764: "Reality",
  10766: "Soap",
  10767: "Talk"
};
function extractYoutubeTrailerKey(videos) {
  const results = videos?.results;
  if (!Array.isArray(results)) return null;
  const trailer = results.find((v) => v.site === "YouTube" && v.type === "Trailer" && v.official) || results.find((v) => v.site === "YouTube" && v.type === "Trailer") || results.find((v) => v.site === "YouTube" && (v.type === "Teaser" || v.type === "Clip"));
  return trailer?.key ? String(trailer.key) : null;
}
function formatTvDuration(detailData) {
  const seasons = Number(detailData?.number_of_seasons);
  if (Number.isInteger(seasons) && seasons > 0) {
    return seasons === 1 ? "1 Season" : `${seasons} Seasons`;
  }
  const epRun = Array.isArray(detailData?.episode_run_time) ? Number(detailData.episode_run_time[0]) : NaN;
  if (Number.isFinite(epRun) && epRun > 0) {
    return `${Math.round(epRun)}m/ep`;
  }
  const lastEpRun = Number(detailData?.last_episode_to_air?.runtime);
  if (Number.isFinite(lastEpRun) && lastEpRun > 0) {
    return `${Math.round(lastEpRun)}m/ep`;
  }
  return "";
}
function parseYear(dateStr, fallback = 0) {
  if (typeof dateStr !== "string" || !dateStr.trim()) return fallback;
  const parsed = parseInt(dateStr.split("-")[0], 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}
async function fetchTvDetails(tmdbId) {
  if (!TMDB_API_KEY || !tmdbId) return null;
  try {
    const res = await fetch(
      `${TMDB_BASE_URL}/tv/${encodeURIComponent(tmdbId)}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=videos,external_ids,credits`
    );
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    console.error("Failed to fetch TV details from TMDB", e);
    return null;
  }
}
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
          const year = parseYear(m.release_date, 0);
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
              imdbId,
              mediaType: "movie"
            }).onConflictDoUpdate({
              target: movies.id,
              set: {
                imdbId: imdbId || import_drizzle_orm2.sql`movies.imdb_id`,
                duration,
                rating: m.vote_average ? parseFloat(m.vote_average.toFixed(1)) : 0,
                mediaType: "movie"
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
async function loadPopularTvShows(page = 1) {
  if (!TMDB_API_KEY) {
    console.warn("TMDB_API_KEY not set, falling back to local DB only.");
    return false;
  }
  try {
    const res = await fetch(`${TMDB_BASE_URL}/tv/popular?api_key=${TMDB_API_KEY}&language=en-US&page=${page}`);
    if (!res.ok) {
      console.error("TMDB TV popular error", await res.text());
      return false;
    }
    const data = await res.json();
    if (data.results && Array.isArray(data.results)) {
      await Promise.all(
        data.results.map(async (show) => {
          if (!show?.id || !show.poster_path) return;
          const title = String(show.name || show.original_name || "").trim();
          if (!title) return;
          const idStr = `tv-${show.id}`;
          const existing = (await db.execute(import_drizzle_orm2.sql`SELECT id, imdb_id, trailer_key FROM movies WHERE id = ${idStr}`)).rows?.[0];
          if (existing && existing.imdb_id && existing.trailer_key) return;
          const year = parseYear(show.first_air_date, 0);
          const genres = (show.genre_ids || []).map((id) => TV_GENRES[id]).filter(Boolean).join(", ");
          const posterUrl = `https://image.tmdb.org/t/p/w500${show.poster_path}`;
          const rating = show.vote_average ? parseFloat(Number(show.vote_average).toFixed(1)) : 0;
          let duration = "";
          let imdbId = existing?.imdb_id || null;
          let trailerKey = existing?.trailer_key || null;
          const detailData = await fetchTvDetails(String(show.id));
          if (detailData) {
            duration = formatTvDuration(detailData);
            if (detailData.external_ids?.imdb_id) {
              imdbId = String(detailData.external_ids.imdb_id);
            }
            const foundTrailer = extractYoutubeTrailerKey(detailData.videos);
            if (foundTrailer) {
              trailerKey = foundTrailer;
            }
          }
          try {
            await db.insert(movies).values({
              id: idStr,
              title,
              year,
              genre: genres || "Unknown",
              duration,
              synopsis: show.overview || "No synopsis available.",
              posterUrl,
              rating,
              imdbId,
              trailerKey,
              mediaType: "tv"
            }).onConflictDoUpdate({
              target: movies.id,
              set: {
                title,
                imdbId: imdbId || import_drizzle_orm2.sql`movies.imdb_id`,
                trailerKey: trailerKey || import_drizzle_orm2.sql`movies.trailer_key`,
                duration: duration || import_drizzle_orm2.sql`movies.duration`,
                rating,
                mediaType: "tv"
              }
            });
          } catch (_) {
          }
        })
      );
      return true;
    }
  } catch (e) {
    console.error("Failed to load TMDB TV shows", e);
  }
  return false;
}
async function fetchMovieTrailer(id) {
  if (!TMDB_API_KEY) return null;
  const { mediaType, tmdbId } = parseMediaId(id);
  if (!tmdbId) return null;
  try {
    const res = await fetch(
      `${TMDB_BASE_URL}/${mediaType}/${encodeURIComponent(tmdbId)}/videos?api_key=${TMDB_API_KEY}&language=en-US`
    );
    if (!res.ok) return null;
    const data = await res.json();
    return extractYoutubeTrailerKey(data);
  } catch (e) {
    console.error("Failed to fetch trailer from TMDB", e);
  }
  return null;
}
var creditsCache = /* @__PURE__ */ new Map();
async function fetchMovieCredits(id) {
  const { mediaType, tmdbId } = parseMediaId(id);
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
  if (!TMDB_API_KEY || !tmdbId) {
    return { cast: [], duration: dbDuration, synopsis: dbSynopsis, imdb_id: dbImdbId, media_type: mediaType };
  }
  try {
    const append = mediaType === "tv" ? "videos,external_ids,credits" : "credits";
    const res = await fetch(
      `${TMDB_BASE_URL}/${mediaType}/${encodeURIComponent(tmdbId)}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=${append}`
    );
    if (!res.ok) {
      return { cast: [], duration: dbDuration, synopsis: dbSynopsis, imdb_id: dbImdbId, media_type: mediaType };
    }
    const data = await res.json();
    const cast = (data.credits?.cast || []).slice(0, 6).map((c) => c.name).filter(Boolean);
    const duration = mediaType === "tv" ? formatTvDuration(data) || dbDuration : data.runtime ? `${data.runtime}m` : dbDuration;
    const synopsis = data.overview || dbSynopsis;
    const imdb_id = mediaType === "tv" ? data.external_ids?.imdb_id || dbImdbId || null : data.imdb_id || dbImdbId || null;
    const trailerKey = mediaType === "tv" ? extractYoutubeTrailerKey(data.videos) : null;
    const result = { cast, duration, synopsis, imdb_id, media_type: mediaType };
    creditsCache.set(id, result);
    if (duration || synopsis || imdb_id || trailerKey) {
      try {
        await db.execute(import_drizzle_orm2.sql`
          UPDATE movies 
          SET 
            duration = COALESCE(NULLIF(duration, ''), ${duration || null}),
            synopsis = CASE WHEN synopsis = 'No synopsis available.' OR synopsis IS NULL THEN ${synopsis || "No synopsis available."} ELSE synopsis END,
            imdb_id = COALESCE(NULLIF(imdb_id, ''), ${imdb_id}),
            trailer_key = COALESCE(NULLIF(trailer_key, ''), ${trailerKey})
          WHERE id = ${id}
        `);
      } catch (_) {
      }
    }
    return result;
  } catch (e) {
    console.error("Failed to fetch credits from TMDB", e);
    return { cast: [], duration: dbDuration, synopsis: dbSynopsis, imdb_id: dbImdbId, media_type: mediaType };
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
  const { mediaType, tmdbId } = parseMediaId(id);
  if (!TMDB_API_KEY || !tmdbId) return empty;
  try {
    const now = Date.now();
    let results = null;
    const cached = providersRawCache.get(id);
    if (cached && cached.expiresAt > now) {
      results = cached.results;
    } else {
      const res = await fetch(
        `${TMDB_BASE_URL}/${mediaType}/${encodeURIComponent(tmdbId)}/watch/providers?api_key=${TMDB_API_KEY}`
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
function applyDecadeParams(params, decade, dateField) {
  switch (decade) {
    case "2020s":
      params.set(`${dateField}.gte`, "2020-01-01");
      params.set(`${dateField}.lte`, "2029-12-31");
      break;
    case "2010s":
      params.set(`${dateField}.gte`, "2010-01-01");
      params.set(`${dateField}.lte`, "2019-12-31");
      break;
    case "2000s":
      params.set(`${dateField}.gte`, "2000-01-01");
      params.set(`${dateField}.lte`, "2009-12-31");
      break;
    case "1990s":
      params.set(`${dateField}.gte`, "1990-01-01");
      params.set(`${dateField}.lte`, "1999-12-31");
      break;
    case "1980s":
      params.set(`${dateField}.gte`, "1980-01-01");
      params.set(`${dateField}.lte`, "1989-12-31");
      break;
    case "1970s":
      params.set(`${dateField}.gte`, "1970-01-01");
      params.set(`${dateField}.lte`, "1979-12-31");
      break;
    case "classic":
      params.set(`${dateField}.lte`, "1969-12-31");
      break;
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
  applyDecadeParams(params, filters.decade, "primary_release_date");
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
      const year = parseYear(m.release_date, 0);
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
          imdbId,
          mediaType: "movie"
        }).onConflictDoUpdate({
          target: movies.id,
          set: {
            imdbId: imdbId || import_drizzle_orm2.sql`movies.imdb_id`,
            duration,
            rating,
            mediaType: "movie"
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
        poster: posterUrl,
        rating,
        imdb_id: imdbId,
        trailer_key: trailerKey,
        media_type: "movie"
      };
    })
  );
  return enriched;
}
async function discoverFilteredTvShows(page, filters, excludedIds) {
  if (!TMDB_API_KEY) {
    console.warn("TMDB_API_KEY not set, cannot run filtered TV discover.");
    return [];
  }
  const params = new URLSearchParams({
    api_key: TMDB_API_KEY,
    language: "en-US",
    include_adult: "false",
    sort_by: "popularity.desc",
    "vote_count.gte": "100"
  });
  const explicitGenres = (filters.genres || []).filter((id) => Number.isInteger(id) && id > 0);
  if (explicitGenres.length > 0) {
    params.set("with_genres", explicitGenres.join("|"));
  }
  applyDecadeParams(params, filters.decade, "first_air_date");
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
      const res = await fetch(`${TMDB_BASE_URL}/discover/tv?${params.toString()}`);
      if (!res.ok) {
        console.error("TMDB discover TV error", res.status, await res.text());
        break;
      }
      const data = await res.json();
      const results = Array.isArray(data?.results) ? data.results : [];
      const totalPages = typeof data?.total_pages === "number" ? data.total_pages : currentPage;
      for (const show of results) {
        if (!show || !show.id || !show.poster_path) continue;
        const title = String(show.name || show.original_name || "").trim();
        if (!title) continue;
        const idStr = `tv-${show.id}`;
        if (excludedIds.has(idStr) || seenInBatch.has(idStr)) continue;
        seenInBatch.add(idStr);
        unseenRaw.push(show);
        if (unseenRaw.length >= 12) break;
      }
      if (unseenRaw.length >= 5 || currentPage >= totalPages || results.length === 0) {
        break;
      }
    }
  } catch (e) {
    console.error("Failed to discover filtered TMDB TV shows", e);
  }
  if (unseenRaw.length === 0) return [];
  const enriched = await Promise.all(
    unseenRaw.slice(0, 12).map(async (show) => {
      const idStr = `tv-${show.id}`;
      const title = String(show.name || show.original_name || "").trim();
      const year = parseYear(show.first_air_date, 0);
      const genresStr = (show.genre_ids || []).map((gid) => TV_GENRES[gid]).filter(Boolean).join(", ") || "Unknown";
      const posterUrl = `https://image.tmdb.org/t/p/w500${show.poster_path}`;
      const rating = show.vote_average ? parseFloat(Number(show.vote_average).toFixed(1)) : 0;
      const synopsis = show.overview || "No synopsis available.";
      let existing = null;
      try {
        existing = (await db.execute(import_drizzle_orm2.sql`SELECT id, duration, imdb_id, trailer_key FROM movies WHERE id = ${idStr}`)).rows?.[0];
      } catch (_) {
      }
      let duration = existing?.duration || "";
      let imdbId = existing?.imdb_id || null;
      let trailerKey = existing?.trailer_key || null;
      if (!existing || !existing.imdb_id) {
        const detailData = await fetchTvDetails(String(show.id));
        if (detailData) {
          const formatted = formatTvDuration(detailData);
          if (formatted) duration = formatted;
          if (detailData.external_ids?.imdb_id) imdbId = String(detailData.external_ids.imdb_id);
          const foundTrailer = extractYoutubeTrailerKey(detailData.videos);
          if (foundTrailer) trailerKey = foundTrailer;
        }
      }
      try {
        await db.insert(movies).values({
          id: idStr,
          title,
          year,
          genre: genresStr,
          duration,
          synopsis,
          posterUrl,
          rating,
          imdbId,
          trailerKey,
          mediaType: "tv"
        }).onConflictDoUpdate({
          target: movies.id,
          set: {
            title,
            imdbId: imdbId || import_drizzle_orm2.sql`movies.imdb_id`,
            trailerKey: trailerKey || import_drizzle_orm2.sql`movies.trailer_key`,
            duration: duration || import_drizzle_orm2.sql`movies.duration`,
            rating,
            mediaType: "tv"
          }
        });
      } catch (_) {
      }
      return {
        id: idStr,
        title,
        year,
        genre: genresStr,
        duration,
        synopsis,
        poster_url: posterUrl,
        poster: posterUrl,
        rating,
        imdb_id: imdbId,
        trailer_key: trailerKey,
        media_type: "tv"
      };
    })
  );
  return enriched;
}
function normalizeSearchEntry(item, explicitType) {
  if (!item || !item.id) return null;
  const mediaType = explicitType ?? (item.media_type === "movie" || item.media_type === "tv" ? item.media_type : null);
  if (!mediaType) return null;
  const rawTitle = mediaType === "tv" ? item.name || item.original_name : item.title || item.original_title;
  const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
  if (!title) return null;
  const year = parseYear(mediaType === "tv" ? item.first_air_date : item.release_date, 0);
  const genreMap = mediaType === "tv" ? TV_GENRES : GENRES;
  const genresList = (item.genre_ids || []).map((gid) => genreMap[gid]).filter(Boolean);
  const posterUrl = item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : null;
  const overview = typeof item.overview === "string" && item.overview.trim().length > 0 ? item.overview.trim() : "No synopsis available.";
  const rating = item.vote_average ? parseFloat(Number(item.vote_average).toFixed(1)) : 0;
  return {
    id: mediaType === "tv" ? `tv-${item.id}` : String(item.id),
    title,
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
    trailer_key: null,
    media_type: mediaType
  };
}
async function searchTMDBMovies(query, type = "all") {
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
    const endpoint = type === "movie" ? `${TMDB_BASE_URL}/search/movie` : type === "tv" ? `${TMDB_BASE_URL}/search/tv` : `${TMDB_BASE_URL}/search/multi`;
    const res = await fetch(`${endpoint}?${params.toString()}`);
    if (!res.ok) {
      console.error("TMDB search error", res.status, await res.text());
      return [];
    }
    const data = await res.json();
    const rawResults = Array.isArray(data?.results) ? data.results : [];
    const explicitType = type === "all" ? void 0 : type;
    const normalized = [];
    const seenIds = /* @__PURE__ */ new Set();
    for (const item of rawResults) {
      const entry = normalizeSearchEntry(item, explicitType);
      if (!entry || seenIds.has(entry.id)) continue;
      seenIds.add(entry.id);
      normalized.push(entry);
    }
    const withPoster = normalized.filter((m) => Boolean(m.poster_url));
    return (withPoster.length > 0 ? withPoster : normalized).slice(0, 10);
  } catch (e) {
    console.error("Failed to search TMDB media", e);
    return [];
  }
}
async function ensureMovieInDb(movieId, fallback) {
  const idStr = String(movieId).trim();
  if (!idStr) return false;
  const { mediaType, tmdbId } = parseMediaId(idStr);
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
  if (TMDB_API_KEY && tmdbId) {
    try {
      const append = mediaType === "tv" ? "videos,external_ids,credits" : "videos";
      const detailRes = await fetch(
        `${TMDB_BASE_URL}/${mediaType}/${encodeURIComponent(tmdbId)}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=${append}`
      );
      if (detailRes.ok) {
        const d = await detailRes.json();
        const resolvedTitle = mediaType === "tv" ? d?.name || d?.original_name : d?.title || d?.original_title;
        if (resolvedTitle) title = String(resolvedTitle).trim();
        const rawDate = mediaType === "tv" ? d?.first_air_date : d?.release_date;
        const parsedYear = parseYear(rawDate, 0);
        if (parsedYear > 0) year = parsedYear;
        if (Array.isArray(d?.genres) && d.genres.length > 0) {
          genre = d.genres.map((g) => g?.name).filter(Boolean).join(", ");
        }
        if (mediaType === "tv") {
          const tvDur = formatTvDuration(d);
          if (tvDur) duration = tvDur;
        } else if (typeof d?.runtime === "number" && d.runtime > 0) {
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
        const resolvedImdb = mediaType === "tv" ? d?.external_ids?.imdb_id : d?.imdb_id;
        if (resolvedImdb) {
          imdbId = String(resolvedImdb);
        }
        const foundTrailer = extractYoutubeTrailerKey(d?.videos);
        if (foundTrailer) {
          trailerKey = foundTrailer;
        }
      }
    } catch (e) {
      console.error("Failed to fetch media details from TMDB for upsert:", e);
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
      duration: duration || (mediaType === "tv" ? "" : "120m"),
      synopsis: synopsis || "No synopsis available.",
      posterUrl,
      rating,
      imdbId,
      trailerKey,
      mediaType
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
        trailerKey: trailerKey || import_drizzle_orm2.sql`movies.trailer_key`,
        mediaType
      }
    });
    return true;
  } catch (e) {
    console.error("Failed to upsert media into DB:", e);
    return false;
  }
}
async function enrichChatMovies(refs) {
  if (!TMDB_API_KEY || !Array.isArray(refs) || refs.length === 0) {
    return [];
  }
  const uniqueRefs = [];
  const seenKeys = /* @__PURE__ */ new Set();
  for (const ref of refs) {
    const cleanTitle = (ref?.title || "").replace(/\s*[\(\[\{]\d{4}[\)\]\}]\s*$/, "").trim();
    if (!cleanTitle) continue;
    const refType = ref?.type === "tv" ? "tv" : "movie";
    const key = `${refType}:${cleanTitle.toLowerCase()}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    const parsedYear = typeof ref.year === "number" && Number.isInteger(ref.year) && ref.year >= 1888 && ref.year <= 2100 ? ref.year : void 0;
    uniqueRefs.push({ title: cleanTitle, year: parsedYear, type: refType });
    if (uniqueRefs.length >= 6) break;
  }
  if (uniqueRefs.length === 0) return [];
  const searchSingleType = async (ref, targetType) => {
    const fetchMatch = async (withYear) => {
      const params = new URLSearchParams({
        api_key: TMDB_API_KEY,
        query: ref.title,
        include_adult: "false",
        language: "en-US",
        page: "1"
      });
      if (withYear && ref.year) {
        params.set(targetType === "tv" ? "first_air_date_year" : "primary_release_year", String(ref.year));
      }
      const res = await fetch(`${TMDB_BASE_URL}/search/${targetType}?${params.toString()}`);
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data?.results) ? data.results : [];
    };
    let candidates = await fetchMatch(Boolean(ref.year));
    if (candidates.length === 0 && ref.year) {
      candidates = await fetchMatch(false);
    }
    if (candidates.length === 0) return null;
    const getName = (item) => targetType === "tv" ? typeof item?.name === "string" ? item.name.trim() : "" : typeof item?.title === "string" ? item.title.trim() : "";
    const targetLower = ref.title.toLowerCase();
    const match = candidates.find(
      (item) => item?.id && item?.poster_path && getName(item).toLowerCase() === targetLower
    ) || candidates.find((item) => item?.id && item?.poster_path && getName(item)) || candidates.find((item) => item?.id && getName(item));
    if (!match) return null;
    const entry = normalizeSearchEntry(match, targetType);
    if (!entry) return null;
    if (!entry.year && ref.year) {
      entry.year = ref.year;
    }
    return entry;
  };
  const settled = await Promise.allSettled(
    uniqueRefs.map(async (ref) => {
      const primary = await searchSingleType(ref, ref.type);
      if (primary) return primary;
      const fallbackType = ref.type === "tv" ? "movie" : "tv";
      return await searchSingleType(ref, fallbackType);
    })
  );
  const enriched = [];
  const seenIds = /* @__PURE__ */ new Set();
  for (const outcome of settled) {
    if (outcome.status !== "fulfilled" || !outcome.value) continue;
    if (seenIds.has(outcome.value.id)) continue;
    seenIds.add(outcome.value.id);
    enriched.push(outcome.value);
  }
  return enriched;
}
function shuffleInPlace(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
async function fetchRoomDiscoverDeck(mediaType, filters, targetCount = 28, excludeIds = /* @__PURE__ */ new Set()) {
  const safeTarget = Math.max(1, Math.min(30, Math.floor(targetCount)));
  const genreMap = mediaType === "tv" ? TV_GENRES : GENRES;
  const explicitGenres = (filters.genres || []).filter(
    (id) => Number.isInteger(id) && Boolean(genreMap[id])
  );
  const hasFilters = Boolean(
    explicitGenres.length > 0 || filters.decade || typeof filters.minRating === "number" && Number.isFinite(filters.minRating) && filters.minRating > 0
  );
  const collected = [];
  const seen = new Set(excludeIds);
  const runDiscoverPass = async (minVotes, pagesToFetch) => {
    if (!TMDB_API_KEY) return;
    const baseParams = new URLSearchParams({
      api_key: TMDB_API_KEY,
      language: "en-US",
      include_adult: "false",
      sort_by: "popularity.desc",
      "vote_count.gte": String(minVotes)
    });
    if (mediaType === "movie") {
      baseParams.set("include_video", "false");
    }
    if (explicitGenres.length > 0) {
      baseParams.set("with_genres", explicitGenres.join("|"));
    }
    applyDecadeParams(
      baseParams,
      filters.decade,
      mediaType === "tv" ? "first_air_date" : "primary_release_date"
    );
    if (typeof filters.minRating === "number" && Number.isFinite(filters.minRating) && filters.minRating > 0 && filters.minRating <= 10) {
      baseParams.set("vote_average.gte", String(filters.minRating));
    }
    const endpoint = `${TMDB_BASE_URL}/discover/${mediaType}`;
    for (const p of pagesToFetch) {
      if (collected.length >= safeTarget + 10) break;
      const params = new URLSearchParams(baseParams);
      params.set("page", String(p));
      try {
        const res = await fetch(`${endpoint}?${params.toString()}`);
        if (!res.ok) {
          console.error(`TMDB room discover ${mediaType} error`, res.status, await res.text());
          break;
        }
        const data = await res.json();
        const results = Array.isArray(data?.results) ? data.results : [];
        const totalPages = typeof data?.total_pages === "number" ? data.total_pages : p;
        for (const item of results) {
          if (!item?.id || !item.poster_path) continue;
          const rawTitle = mediaType === "tv" ? item.name || item.original_name : item.title || item.original_title;
          const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
          if (!title) continue;
          const idStr = mediaType === "tv" ? `tv-${item.id}` : String(item.id);
          if (seen.has(idStr)) continue;
          seen.add(idStr);
          const year = parseYear(
            mediaType === "tv" ? item.first_air_date : item.release_date,
            0
          );
          const genresList = (item.genre_ids || []).map((gid) => genreMap[gid]).filter(Boolean);
          const posterUrl = `https://image.tmdb.org/t/p/w500${item.poster_path}`;
          const overview = typeof item.overview === "string" && item.overview.trim().length > 0 ? item.overview.trim() : "No synopsis available.";
          const rating = item.vote_average ? parseFloat(Number(item.vote_average).toFixed(1)) : 0;
          collected.push({
            id: idStr,
            title,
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
            trailer_key: null,
            media_type: mediaType
          });
        }
        if (p >= totalPages || results.length === 0) {
          break;
        }
      } catch (e) {
        console.error(`Failed to discover TMDB ${mediaType} for room deck`, e);
        break;
      }
    }
  };
  if (TMDB_API_KEY) {
    const pages = hasFilters ? [1, 2, 3] : [1, 2 + Math.floor(Math.random() * 3), 2];
    const uniquePages = Array.from(new Set(pages));
    await runDiscoverPass(100, uniquePages);
    if (collected.length < Math.min(safeTarget, 15) && hasFilters) {
      await runDiscoverPass(20, [1, 2]);
    }
  } else {
    try {
      const fallbackRes = await db.execute(import_drizzle_orm2.sql`
        SELECT id, title, year, genre, duration, synopsis, poster_url, rating, imdb_id, trailer_key, media_type
        FROM movies
        WHERE media_type = ${mediaType}
          AND poster_url IS NOT NULL
          AND poster_url != ''
          AND poster_url LIKE 'http%'
        ORDER BY RANDOM()
        LIMIT ${safeTarget + 10}
      `);
      const rows = fallbackRes.rows || fallbackRes;
      for (const row of rows) {
        const idStr = String(row.id);
        if (seen.has(idStr) || !row.poster_url) continue;
        seen.add(idStr);
        const genresList = typeof row.genre === "string" && row.genre.trim() && row.genre !== "Unknown" ? row.genre.split(",").map((g) => g.trim()).filter(Boolean) : [];
        const overview = typeof row.synopsis === "string" && row.synopsis.trim() ? row.synopsis.trim() : "No synopsis available.";
        collected.push({
          id: idStr,
          title: String(row.title || "").trim(),
          year: Number(row.year) || 0,
          genre: genresList.join(", ") || "Unknown",
          genres: genresList,
          duration: typeof row.duration === "string" ? row.duration : "",
          synopsis: overview,
          overview,
          poster_url: String(row.poster_url),
          poster: String(row.poster_url),
          rating: Number.isFinite(Number(row.rating)) ? parseFloat(Number(row.rating).toFixed(1)) : 0,
          imdb_id: row.imdb_id || null,
          trailer_key: row.trailer_key || null,
          media_type: mediaType
        });
      }
    } catch (e) {
      console.error("Fallback room deck query failed", e);
    }
  }
  if (collected.length === 0) return [];
  shuffleInPlace(collected);
  const selected = collected.slice(0, safeTarget);
  try {
    const ids = selected.map((m) => m.id);
    const cached = await db.select({
      id: movies.id,
      duration: movies.duration,
      imdbId: movies.imdbId,
      trailerKey: movies.trailerKey
    }).from(movies).where((0, import_drizzle_orm2.inArray)(movies.id, ids));
    const cachedMap = new Map(cached.map((c) => [c.id, c]));
    return selected.map((item) => {
      const hit = cachedMap.get(item.id);
      if (!hit) return item;
      return {
        ...item,
        duration: hit.duration || item.duration,
        imdb_id: hit.imdbId || item.imdb_id,
        trailer_key: hit.trailerKey || item.trailer_key
      };
    });
  } catch (_) {
    return selected;
  }
}

// app.ts
var import_bcryptjs = __toESM(require("bcryptjs"));
var import_jsonwebtoken2 = __toESM(require("jsonwebtoken"));
var JWT_SECRET2 = process.env.JWT_SECRET || "super-secret-guest-key";
function createApp() {
  const app2 = (0, import_express.default)();
  app2.use(import_express.default.json({ limit: "5mb" }));
  app2.use("/api", (_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });
  const authRateLimit = createRateLimiter({
    windowMs: 10 * 60 * 1e3,
    maxRequests: 25,
    keyPrefix: "auth"
  });
  const profileUpdateRateLimit = createRateLimiter({
    windowMs: 60 * 1e3,
    maxRequests: 20,
    keyPrefix: "profile-write"
  });
  const roomCreateRateLimit = createRateLimiter({
    windowMs: 10 * 60 * 1e3,
    maxRequests: 10,
    keyPrefix: "room-create"
  });
  const swipeSyncRateLimit = createRateLimiter({
    windowMs: 5 * 60 * 1e3,
    maxRequests: 15,
    keyPrefix: "swipe-sync"
  });
  const PUBLIC_TMDB_CACHE_CONTROL = "public, s-maxage=3600, stale-while-revalidate=86400";
  const ALLOWED_SWIPE_ACTIONS = /* @__PURE__ */ new Set(["Watched", "Watchlist", "Pass", "Not Interested"]);
  app2.get("/api/health", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const checks = {
      status: "ok",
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
      console.error("Health check DB error:", e?.message || e);
      checks.status = "degraded";
      checks.database = "error";
    }
    res.json(checks);
  });
  app2.get("/api/public/posters", async (_req, res) => {
    try {
      const result = await db.execute(import_drizzle_orm3.sql`
        SELECT poster_url
        FROM movies
        WHERE poster_url IS NOT NULL
          AND poster_url != ''
          AND poster_url LIKE 'http%'
        ORDER BY rating DESC NULLS LAST
        LIMIT 24
      `);
      const rows = result.rows || result;
      const posters = Array.from(
        new Set(
          rows.map((r) => typeof r?.poster_url === "string" ? r.poster_url.trim() : "").filter((url) => url.length > 0)
        )
      );
      res.setHeader("Cache-Control", PUBLIC_TMDB_CACHE_CONTROL);
      res.json({ posters });
    } catch (error) {
      console.error("Get public posters error", error);
      res.setHeader("Cache-Control", "no-store");
      res.json({ posters: [] });
    }
  });
  app2.post("/api/auth/register", authRateLimit, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const { username, password } = req.body ?? {};
    if (typeof username !== "string" || typeof password !== "string" || !username.trim() || !password) {
      return res.status(400).json({ error: "Username and password required" });
    }
    if (username.length > 64 || password.length > 128) {
      return res.status(400).json({ error: "Username or password exceeds maximum allowed length" });
    }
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
      const existingHandle = (await db.select({ id: users.id }).from(users).where(import_drizzle_orm3.sql`LOWER(${users.username}) = LOWER(${cleanUsername})`)).at(0);
      const hashedPassword = await import_bcryptjs.default.hash(password, 10);
      const userId = `guest_${(0, import_crypto.randomUUID)()}`;
      await db.insert(users).values({
        id: userId,
        name: cleanUsername,
        username: !existingHandle && cleanUsername.length >= 3 && cleanUsername.length <= 24 ? cleanUsername : null,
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
  app2.post("/api/auth/login", authRateLimit, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const { username, password } = req.body ?? {};
    if (typeof username !== "string" || typeof password !== "string" || !username.trim() || !password) {
      return res.status(400).json({ error: "Username and password required" });
    }
    if (username.length > 64 || password.length > 128) {
      return res.status(400).json({ error: "Invalid username or password" });
    }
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
  app2.get("/api/movies/:id/reviews", async (req, res) => {
    const { id } = req.params;
    const TMDB_API_KEY2 = process.env.TMDB_API_KEY;
    if (!TMDB_API_KEY2) {
      res.setHeader("Cache-Control", "no-store");
      return res.json([]);
    }
    const { mediaType, tmdbId } = parseMediaId(id);
    if (!tmdbId || !/^\d+$/.test(tmdbId)) {
      res.setHeader("Cache-Control", "no-store");
      return res.json([]);
    }
    try {
      const resp = await fetch(`https://api.themoviedb.org/3/${mediaType}/${encodeURIComponent(tmdbId)}/reviews?api_key=${TMDB_API_KEY2}&language=en-US&page=1`);
      if (!resp.ok) {
        res.setHeader("Cache-Control", "no-store");
        return res.json([]);
      }
      const data = await resp.json();
      res.setHeader("Cache-Control", PUBLIC_TMDB_CACHE_CONTROL);
      if (data.results && Array.isArray(data.results) && data.results.length > 0) {
        const validReviews = data.results.filter(
          (r) => typeof r?.content === "string" && r.content.trim().length > 0
        );
        const reviews = validReviews.slice(0, 3).map((r) => {
          const rawRating = r?.author_details?.rating;
          const rating = typeof rawRating === "number" && Number.isFinite(rawRating) && rawRating > 0 ? Number(rawRating) : null;
          return {
            id: String(r.id || r.author || Math.random()),
            author: String(r.author || r.author_details?.name || r.author_details?.username || "Anonymous").trim(),
            content: r.content.trim(),
            rating
          };
        });
        return res.json(reviews);
      }
      res.json([]);
    } catch (e) {
      console.error("Error fetching reviews", e);
      res.setHeader("Cache-Control", "no-store");
      res.json([]);
    }
  });
  app2.get("/api/movies/:id/trailer", async (req, res) => {
    const { id } = req.params;
    try {
      const movieRow = (await db.execute(import_drizzle_orm3.sql`SELECT trailer_key FROM movies WHERE id = ${id}`)).rows?.[0];
      if (movieRow && movieRow.trailer_key) {
        res.setHeader("Cache-Control", PUBLIC_TMDB_CACHE_CONTROL);
        return res.json({ trailer_key: movieRow.trailer_key });
      }
      const trailerKey = await fetchMovieTrailer(id);
      if (trailerKey) {
        try {
          await db.update(movies).set({ trailerKey }).where((0, import_drizzle_orm3.eq)(movies.id, id));
        } catch (_) {
        }
        res.setHeader("Cache-Control", PUBLIC_TMDB_CACHE_CONTROL);
        return res.json({ trailer_key: trailerKey });
      }
      res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=3600");
      res.json({ trailer_key: null });
    } catch (error) {
      console.error("Get trailer error", error);
      res.setHeader("Cache-Control", "no-store");
      res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.get("/api/movies/:id/credits", async (req, res) => {
    const { id } = req.params;
    try {
      const data = await fetchMovieCredits(id);
      res.setHeader("Cache-Control", PUBLIC_TMDB_CACHE_CONTROL);
      res.json(data);
    } catch (error) {
      console.error("Get credits error", error);
      res.setHeader("Cache-Control", "no-store");
      res.json({ cast: [] });
    }
  });
  app2.get("/api/movies/:id/providers", async (req, res) => {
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
      res.setHeader("Cache-Control", PUBLIC_TMDB_CACHE_CONTROL);
      res.setHeader("Vary", "x-vercel-ip-country");
      res.json(data);
    } catch (error) {
      console.error("Get watch providers error", error);
      res.setHeader("Cache-Control", "no-store");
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
  app2.get("/api/movies/:id", async (req, res) => {
    const { id } = req.params;
    try {
      let movieRow = (await db.execute(import_drizzle_orm3.sql`SELECT * FROM movies WHERE id = ${id}`)).rows?.[0];
      if (!movieRow) {
        const ensured = await ensureMovieInDb(id);
        if (ensured) {
          movieRow = (await db.execute(import_drizzle_orm3.sql`SELECT * FROM movies WHERE id = ${id}`)).rows?.[0];
        }
      }
      if (movieRow) {
        res.setHeader("Cache-Control", PUBLIC_TMDB_CACHE_CONTROL);
        return res.json({
          ...movieRow,
          media_type: movieRow.media_type === "tv" || String(movieRow.id).startsWith("tv-") ? "tv" : "movie"
        });
      }
      res.setHeader("Cache-Control", "no-store");
      res.status(404).json({ error: "Title not found" });
    } catch (error) {
      console.error("Get movie error", error);
      res.setHeader("Cache-Control", "no-store");
      res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.get("/api/movies", optionalAuth, async (req, res) => {
    const userId = req.user?.uid || null;
    res.setHeader("Cache-Control", userId ? "private, no-store" : "no-store");
    const page = parseInt(req.query.page) || 1;
    const rawMediaType = typeof req.query.mediaType === "string" ? req.query.mediaType.trim().toLowerCase() : "movie";
    const mediaType = rawMediaType === "tv" ? "tv" : "movie";
    const rawExclude = !userId && typeof req.query.exclude === "string" ? req.query.exclude.trim() : "";
    const guestExcludedList = rawExclude ? Array.from(
      new Set(
        rawExclude.split(",").map((id) => id.trim()).filter((id) => /^(?:tv-)?\d+$/.test(id))
      )
    ).slice(0, 200) : [];
    const guestExcludedSet = new Set(guestExcludedList);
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
    const maxRuntime = mediaType === "movie" && Number.isInteger(parsedMaxRuntime) && parsedMaxRuntime >= 40 && parsedMaxRuntime <= 400 ? parsedMaxRuntime : void 0;
    const parsedMinRuntime = typeof req.query.minRuntime === "string" ? parseInt(req.query.minRuntime, 10) : NaN;
    const minRuntime = mediaType === "movie" && Number.isInteger(parsedMinRuntime) && parsedMinRuntime >= 40 && parsedMinRuntime <= 400 ? parsedMinRuntime : void 0;
    const parsedMinRating = typeof req.query.minRating === "string" ? parseFloat(req.query.minRating) : NaN;
    const minRating = Number.isFinite(parsedMinRating) && parsedMinRating > 0 && parsedMinRating <= 10 ? parsedMinRating : void 0;
    const hasFilters = Boolean(
      genres.length > 0 || decade || maxRuntime !== void 0 || minRuntime !== void 0 || minRating !== void 0
    );
    try {
      if (hasFilters) {
        let excludedIds;
        if (userId) {
          const excludedResult = await db.execute(import_drizzle_orm3.sql`
            SELECT movie_id FROM swipes
            WHERE user_id = ${userId}
            AND (
              action IN ('Watched', 'Watchlist', 'Not Interested')
              OR (action IN ('Pass', 'Not Watched') AND timestamp > NOW() - INTERVAL '7 days')
            )
          `);
          const excludedRows = excludedResult.rows || excludedResult;
          excludedIds = new Set(excludedRows.map((r) => String(r.movie_id)));
        } else {
          excludedIds = guestExcludedSet;
        }
        const filters = {
          ...genres.length > 0 ? { genres } : {},
          ...decade ? { decade } : {},
          ...maxRuntime !== void 0 ? { maxRuntime } : {},
          ...minRuntime !== void 0 ? { minRuntime } : {},
          ...minRating !== void 0 ? { minRating } : {}
        };
        const discovered = mediaType === "tv" ? await discoverFilteredTvShows(page, filters, excludedIds) : await discoverFilteredMovies(page, filters, excludedIds);
        return res.json(discovered);
      }
      if (mediaType === "tv") {
        await loadPopularTvShows(page);
      } else {
        await loadPopularMovies(page);
      }
      if (!userId) {
        const queryGuestPopular = async () => {
          const result = guestExcludedList.length > 0 ? await db.execute(import_drizzle_orm3.sql`
                  SELECT * FROM movies
                  WHERE media_type = ${mediaType}
                  AND id NOT IN (${import_drizzle_orm3.sql.join(guestExcludedList.map((id) => import_drizzle_orm3.sql`${id}`), import_drizzle_orm3.sql`, `)})
                  ORDER BY RANDOM()
                  LIMIT 10
                `) : await db.execute(import_drizzle_orm3.sql`
                  SELECT * FROM movies
                  WHERE media_type = ${mediaType}
                  ORDER BY RANDOM()
                  LIMIT 10
                `);
          return result.rows || result;
        };
        let rows2 = await queryGuestPopular();
        if (rows2.length < 10) {
          for (let p = page + 1; p <= page + 3; p++) {
            if (mediaType === "tv") {
              await loadPopularTvShows(p);
            } else {
              await loadPopularMovies(p);
            }
            rows2 = await queryGuestPopular();
            if (rows2.length >= 10) break;
          }
        }
        return res.json(rows2);
      }
      let moviesResult = await db.execute(import_drizzle_orm3.sql`
        SELECT * FROM movies 
        WHERE media_type = ${mediaType}
        AND id NOT IN (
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
          if (mediaType === "tv") {
            await loadPopularTvShows(p);
          } else {
            await loadPopularMovies(p);
          }
          moviesResult = await db.execute(import_drizzle_orm3.sql`
            SELECT * FROM movies 
            WHERE media_type = ${mediaType}
            AND id NOT IN (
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
          WHERE media_type = ${mediaType}
          AND id NOT IN (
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
  const VALID_SENTIMENTS = /* @__PURE__ */ new Set(["loved", "meh", "disliked"]);
  const isTransientDbError = (error) => {
    const err = error;
    const code = err?.code || err?.cause?.code || "";
    const message = `${err?.message || ""} ${err?.cause?.message || ""}`;
    if (code === "ETIMEDOUT" || code === "ECONNRESET" || code === "ECONNREFUSED" || code === "EPIPE" || code === "57P01" || code === "57P02" || code === "57P03" || code.startsWith("08")) {
      return true;
    }
    return /timeout exceeded when trying to connect|connection terminated|connect ETIMEDOUT|Client has encountered a connection error|socket hang up/i.test(
      message
    );
  };
  const normalizeSwipeAction = (action) => {
    if (action === "Watched") return "Watched";
    if (action === "Watchlist") return "Watchlist";
    if (action === "Pass" || action === "Not Watched") return "Pass";
    return null;
  };
  const normalizeStoredSentiment = (val) => {
    if (!val) return null;
    const lower = val.trim().toLowerCase();
    return VALID_SENTIMENTS.has(lower) ? lower : null;
  };
  const parseSentimentInput = (val) => {
    if (val === void 0) return { valid: true, value: null, provided: false };
    if (val === null || val === "") return { valid: true, value: null, provided: true };
    if (typeof val === "string") {
      const lower = val.trim().toLowerCase();
      if (VALID_SENTIMENTS.has(lower)) {
        return { valid: true, value: lower, provided: true };
      }
    }
    return { valid: false, value: null, provided: true };
  };
  app2.get("/api/search", optionalAuth, async (req, res) => {
    const userId = req.user?.uid || null;
    res.setHeader("Cache-Control", userId ? "private, no-store" : "no-store");
    const rawQuery = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const rawType = typeof req.query.type === "string" ? req.query.type.trim().toLowerCase() : "all";
    const searchType = rawType === "movie" || rawType === "tv" ? rawType : "all";
    if (rawQuery.length < 2) {
      return res.json({ results: [] });
    }
    try {
      const tmdbResults = await searchTMDBMovies(rawQuery, searchType);
      if (tmdbResults.length === 0) {
        return res.json({ results: [] });
      }
      const movieIds = tmdbResults.map((m) => m.id);
      const [userSwipes, storedMovies] = await Promise.all([
        userId ? db.select({ movieId: swipes.movieId, action: swipes.action, sentiment: swipes.sentiment }).from(swipes).where((0, import_drizzle_orm3.and)((0, import_drizzle_orm3.eq)(swipes.userId, userId), (0, import_drizzle_orm3.inArray)(swipes.movieId, movieIds))) : Promise.resolve([]),
        db.select({
          id: movies.id,
          duration: movies.duration,
          imdbId: movies.imdbId,
          trailerKey: movies.trailerKey
        }).from(movies).where((0, import_drizzle_orm3.inArray)(movies.id, movieIds))
      ]);
      const sentimentByMovieId = /* @__PURE__ */ new Map();
      for (const row of userSwipes) {
        sentimentByMovieId.set(
          row.movieId,
          row.action === "Watched" ? normalizeStoredSentiment(row.sentiment) : null
        );
      }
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
          userAction: actionByMovieId.get(movie.id) ?? null,
          sentiment: sentimentByMovieId.get(movie.id) ?? null
        };
      });
      return res.json({ results });
    } catch (error) {
      console.error("Search movies error", error);
      return res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.post("/api/swipe/sync", requireAuth, swipeSyncRateLimit, async (req, res) => {
    const userId = req.user.uid;
    const rawItems = req.body?.items;
    if (!Array.isArray(rawItems)) {
      return res.status(400).json({ error: "items must be an array" });
    }
    if (rawItems.length === 0) {
      return res.json({ success: true, synced: 0, skipped: 0 });
    }
    const dedupedByMovieId = /* @__PURE__ */ new Map();
    for (const raw of rawItems.slice(0, 500)) {
      if (!raw || typeof raw !== "object") continue;
      const movieId = String(raw.movieId ?? "").trim();
      if (!movieId || movieId.length > 64) continue;
      let action = typeof raw.action === "string" ? raw.action.trim() : "";
      if (action === "Not Watched") action = "Pass";
      if (!ALLOWED_SWIPE_ACTIONS.has(action)) continue;
      const parsedSentiment = parseSentimentInput(raw.sentiment);
      const sentiment = action === "Watched" && parsedSentiment.valid ? parsedSentiment.value : null;
      let timestamp2 = /* @__PURE__ */ new Date();
      if (typeof raw.timestamp === "string" || typeof raw.timestamp === "number") {
        const parsedDate = new Date(raw.timestamp);
        if (!Number.isNaN(parsedDate.getTime()) && parsedDate.getTime() <= Date.now() + 6e4) {
          timestamp2 = parsedDate;
        }
      }
      const prev = dedupedByMovieId.get(movieId);
      if (!prev || timestamp2.getTime() >= prev.timestamp.getTime()) {
        dedupedByMovieId.set(movieId, {
          movieId,
          action,
          sentiment,
          timestamp: timestamp2,
          movie: raw.movie && typeof raw.movie === "object" ? raw.movie : void 0
        });
      }
    }
    const candidates = Array.from(dedupedByMovieId.values());
    if (candidates.length === 0) {
      return res.json({ success: true, synced: 0, skipped: 0 });
    }
    try {
      const candidateIds = candidates.map((c) => c.movieId);
      const existingSwipes = await db.select({ movieId: swipes.movieId }).from(swipes).where((0, import_drizzle_orm3.and)((0, import_drizzle_orm3.eq)(swipes.userId, userId), (0, import_drizzle_orm3.inArray)(swipes.movieId, candidateIds)));
      const existingIds = new Set(existingSwipes.map((r) => r.movieId));
      const toInsert = candidates.filter((c) => !existingIds.has(c.movieId));
      const skipped = candidates.length - toInsert.length;
      if (toInsert.length === 0) {
        return res.json({ success: true, synced: 0, skipped });
      }
      const readyToInsert = [];
      const CHUNK_SIZE = 6;
      for (let i = 0; i < toInsert.length; i += CHUNK_SIZE) {
        const chunk = toInsert.slice(i, i + CHUNK_SIZE);
        const results = await Promise.all(
          chunk.map(async (item) => {
            try {
              const ok = await ensureMovieInDb(item.movieId, item.movie);
              return ok ? item : null;
            } catch {
              return null;
            }
          })
        );
        for (const item of results) {
          if (item) readyToInsert.push(item);
        }
      }
      if (readyToInsert.length === 0) {
        return res.json({ success: true, synced: 0, skipped: candidates.length });
      }
      const inserted = await db.insert(swipes).values(
        readyToInsert.map((item) => ({
          userId,
          movieId: item.movieId,
          action: item.action,
          sentiment: item.sentiment,
          timestamp: item.timestamp
        }))
      ).onConflictDoNothing().returning({ movieId: swipes.movieId });
      return res.json({
        success: true,
        synced: inserted.length,
        skipped: candidates.length - inserted.length
      });
    } catch (error) {
      console.error("Sync guest swipes error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      return res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.post("/api/swipe", requireAuth, async (req, res) => {
    let { movieId, action, movie, sentiment } = req.body;
    const parsedSentiment = parseSentimentInput(sentiment);
    if (!parsedSentiment.valid) {
      return res.status(400).json({ error: "Invalid sentiment value" });
    }
    if (action === "Not Watched") action = "Pass";
    const userId = req.user.uid;
    if (!movieId || !action) {
      return res.status(400).json({ error: "movieId and action are required" });
    }
    const normalizedMovieId = String(movieId).trim();
    if (!normalizedMovieId || normalizedMovieId.length > 64) {
      return res.status(400).json({ error: "Invalid movieId" });
    }
    if (typeof action !== "string" || !ALLOWED_SWIPE_ACTIONS.has(action)) {
      return res.status(400).json({ error: "Invalid swipe action" });
    }
    const sentimentSet = action !== "Watched" ? null : parsedSentiment.provided ? parsedSentiment.value : import_drizzle_orm3.sql`CASE WHEN swipes.action = 'Watched' THEN swipes.sentiment ELSE NULL END`;
    const insertSentiment = action === "Watched" && parsedSentiment.provided ? parsedSentiment.value : null;
    try {
      const movieReady = await ensureMovieInDb(normalizedMovieId, movie);
      if (!movieReady) {
        return res.status(404).json({ error: "Movie metadata not found" });
      }
      await db.insert(swipes).values({ userId, movieId: normalizedMovieId, action, sentiment: insertSentiment, timestamp: /* @__PURE__ */ new Date() }).onConflictDoUpdate({
        target: [swipes.userId, swipes.movieId],
        set: { action, sentiment: sentimentSet, timestamp: /* @__PURE__ */ new Date() }
      });
      return res.json({ success: true });
    } catch (insertError) {
      console.error("Swipe Save Failed (Insert/Upsert):", insertError);
      if (isTransientDbError(insertError)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      try {
        await db.update(swipes).set({ action, sentiment: sentimentSet, timestamp: /* @__PURE__ */ new Date() }).where((0, import_drizzle_orm3.and)((0, import_drizzle_orm3.eq)(swipes.userId, userId), (0, import_drizzle_orm3.eq)(swipes.movieId, normalizedMovieId)));
        await db.execute(import_drizzle_orm3.sql`
          INSERT INTO swipes (user_id, movie_id, action, sentiment, timestamp)
          VALUES (${userId}, ${normalizedMovieId}, ${action}, ${insertSentiment}, NOW())
          ON CONFLICT (user_id, movie_id) DO UPDATE
          SET
            action = ${action},
            sentiment = ${action !== "Watched" ? null : parsedSentiment.provided ? parsedSentiment.value : import_drizzle_orm3.sql`CASE WHEN swipes.action = 'Watched' THEN swipes.sentiment ELSE NULL END`},
            timestamp = NOW()
        `);
        return res.json({ success: true });
      } catch (fallbackError) {
        console.error("Swipe Save Failed:", fallbackError);
        if (isTransientDbError(fallbackError)) {
          return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
        }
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
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.put("/api/swipe/:movieId", requireAuth, async (req, res) => {
    const { movieId } = req.params;
    let { action, sentiment } = req.body ?? {};
    if (action === "Not Watched") action = "Pass";
    if (typeof action !== "string" || !ALLOWED_SWIPE_ACTIONS.has(action)) {
      return res.status(400).json({ error: "Invalid swipe action" });
    }
    const userId = req.user.uid;
    try {
      const parsedSentiment = parseSentimentInput(sentiment);
      if (!parsedSentiment.valid) {
        return res.status(400).json({ error: "Invalid sentiment value" });
      }
      const sentimentSet = action !== "Watched" ? null : parsedSentiment.provided ? parsedSentiment.value : import_drizzle_orm3.sql`CASE WHEN swipes.action = 'Watched' THEN swipes.sentiment ELSE NULL END`;
      await db.update(swipes).set({ action, sentiment: sentimentSet, timestamp: /* @__PURE__ */ new Date() }).where((0, import_drizzle_orm3.and)((0, import_drizzle_orm3.eq)(swipes.userId, userId), (0, import_drizzle_orm3.eq)(swipes.movieId, movieId)));
      res.json({ success: true });
    } catch (error) {
      console.error("Put swipe error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.patch("/api/swipe/:movieId/sentiment", requireAuth, async (req, res) => {
    const normalizedMovieId = String(req.params.movieId || "").trim();
    const userId = req.user.uid;
    if (!normalizedMovieId) {
      return res.status(400).json({ error: "movieId is required" });
    }
    const parsed = parseSentimentInput(req.body?.sentiment);
    if (!parsed.provided || !parsed.valid) {
      return res.status(400).json({ error: "sentiment must be 'loved', 'meh', 'disliked', or null" });
    }
    const ensureWatched = req.body?.ensureWatched === true;
    const movieFallback = req.body?.movie;
    try {
      const updated = await db.update(swipes).set({ sentiment: parsed.value }).where(
        (0, import_drizzle_orm3.and)(
          (0, import_drizzle_orm3.eq)(swipes.userId, userId),
          (0, import_drizzle_orm3.eq)(swipes.movieId, normalizedMovieId),
          (0, import_drizzle_orm3.eq)(swipes.action, "Watched")
        )
      ).returning({ movieId: swipes.movieId, sentiment: swipes.sentiment });
      if (updated.length > 0) {
        return res.json({
          success: true,
          movieId: normalizedMovieId,
          sentiment: normalizeStoredSentiment(updated[0].sentiment)
        });
      }
      if (ensureWatched) {
        const movieReady = await ensureMovieInDb(normalizedMovieId, movieFallback);
        if (!movieReady) {
          return res.status(404).json({ error: "Movie metadata not found" });
        }
        await db.insert(swipes).values({
          userId,
          movieId: normalizedMovieId,
          action: "Watched",
          sentiment: parsed.value,
          timestamp: /* @__PURE__ */ new Date()
        }).onConflictDoUpdate({
          target: [swipes.userId, swipes.movieId],
          set: {
            action: "Watched",
            sentiment: parsed.value,
            timestamp: /* @__PURE__ */ new Date()
          }
        });
        return res.json({
          success: true,
          movieId: normalizedMovieId,
          sentiment: parsed.value
        });
      }
      return res.status(404).json({ error: "Watched movie entry not found" });
    } catch (error) {
      console.error("Patch sentiment error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      return res.status(500).json({ error: "Internal server error" });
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
          username: users.username,
          email: users.email,
          bio: users.bio,
          avatarUrl: users.avatarUrl,
          tasteDna: users.tasteDna,
          isPublic: users.isPublic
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
            m.media_type,
            s.sentiment, 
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
        username: user.username || null,
        isPublic: Boolean(user.isPublic),
        avatar_url: user.avatarUrl,
        taste_dna: user.tasteDna ? JSON.parse(user.tasteDna) : {},
        counts,
        history: history.map((h) => ({
          ...h,
          media_type: h.media_type === "tv" || String(h.id).startsWith("tv-") ? "tv" : "movie",
          sentiment: h.action === "Watched" ? normalizeStoredSentiment(h.sentiment) : null
        }))
      });
    } catch (error) {
      console.error("Get profile error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      res.status(500).json({ error: "Internal server error" });
    }
  });
  const isValidAvatarUrl = (val) => {
    if (!val) return true;
    if (/^https?:\/\/\S+$/i.test(val)) {
      return val.length <= 2048;
    }
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val)) {
      return val.length <= 4e6;
    }
    return false;
  };
  const handleUpdateProfile = async (req, res) => {
    const userId = req.user.uid;
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: "Invalid request payload." });
    }
    const { name, username, bio, avatar_url, isPublic } = body;
    try {
      const updatePayload = {};
      if (name !== void 0) {
        if (typeof name !== "string") {
          return res.status(400).json({ error: "Name must be a string." });
        }
        const trimmedName = name.trim();
        if (trimmedName.length > 80) {
          return res.status(400).json({ error: "Name must be 80 characters or fewer." });
        }
        updatePayload.name = trimmedName;
      }
      if (bio !== void 0) {
        if (bio !== null && typeof bio !== "string") {
          return res.status(400).json({ error: "Bio must be a string." });
        }
        const trimmedBio = typeof bio === "string" ? bio.trim() : "";
        if (trimmedBio.length > 500) {
          return res.status(400).json({ error: "Bio must be 500 characters or fewer." });
        }
        updatePayload.bio = trimmedBio;
      }
      if (avatar_url !== void 0) {
        if (avatar_url !== null && typeof avatar_url !== "string") {
          return res.status(400).json({ error: "Avatar URL must be a string." });
        }
        const cleanedAvatar = typeof avatar_url === "string" ? avatar_url.trim() : "";
        if (!isValidAvatarUrl(cleanedAvatar)) {
          return res.status(400).json({
            error: "Avatar must be an http(s) image URL or a PNG/JPEG/WebP/GIF upload under 3MB."
          });
        }
        updatePayload.avatarUrl = cleanedAvatar;
      }
      if (isPublic !== void 0) {
        if (typeof isPublic !== "boolean") {
          return res.status(400).json({ error: "isPublic must be a boolean." });
        }
        updatePayload.isPublic = isPublic;
      }
      let normalizedUsername = void 0;
      if (username !== void 0) {
        if (username !== null && typeof username !== "string") {
          return res.status(400).json({ error: "Username must be a string." });
        }
        const cleaned = typeof username === "string" ? username.trim().replace(/^@+/, "") : "";
        if (!cleaned) {
          normalizedUsername = null;
          updatePayload.username = null;
          updatePayload.isPublic = false;
        } else {
          if (!/^[a-zA-Z0-9_]{3,24}$/.test(cleaned)) {
            return res.status(400).json({
              error: "Username must be 3-24 characters using letters, numbers, or underscores."
            });
          }
          const conflictResult = await db.execute(import_drizzle_orm3.sql`
            SELECT id FROM users
            WHERE LOWER(username) = LOWER(${cleaned})
              AND id <> ${userId}
            LIMIT 1
          `);
          if ((conflictResult.rows || conflictResult).length > 0) {
            return res.status(409).json({ error: "That username is already taken." });
          }
          normalizedUsername = cleaned;
          updatePayload.username = cleaned;
        }
      }
      if (Object.keys(updatePayload).length === 0) {
        return res.status(400).json({ error: "No valid profile fields provided." });
      }
      await db.update(users).set(updatePayload).where((0, import_drizzle_orm3.eq)(users.id, userId));
      return res.json({
        success: true,
        ...normalizedUsername !== void 0 ? {
          username: normalizedUsername,
          ...normalizedUsername === null ? { isPublic: false } : {}
        } : {},
        ...updatePayload.isPublic !== void 0 ? { isPublic: updatePayload.isPublic } : {}
      });
    } catch (error) {
      if (error?.code === "23505") {
        return res.status(409).json({ error: "That username is already taken." });
      }
      console.error("Update profile error", error);
      return res.status(500).json({ error: "Internal server error" });
    }
  };
  app2.put("/api/profile", requireAuth, profileUpdateRateLimit, handleUpdateProfile);
  app2.patch("/api/profile", requireAuth, profileUpdateRateLimit, handleUpdateProfile);
  app2.patch("/api/profile/privacy", requireAuth, profileUpdateRateLimit, async (req, res) => {
    const userId = req.user.uid;
    const { isPublic } = req.body ?? {};
    if (typeof isPublic !== "boolean") {
      return res.status(400).json({ error: "isPublic must be a boolean." });
    }
    try {
      const updated = await db.update(users).set({ isPublic }).where((0, import_drizzle_orm3.eq)(users.id, userId)).returning({ isPublic: users.isPublic });
      if (updated.length === 0) {
        return res.status(404).json({ error: "User not found" });
      }
      return res.json({ success: true, isPublic: Boolean(updated[0].isPublic) });
    } catch (error) {
      console.error("Patch profile privacy error", error);
      return res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.get("/api/public/profile/:username", optionalAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    const rawUsername = String(req.params.username || "").trim().replace(/^@+/, "");
    if (!rawUsername) {
      return res.status(404).json({ error: "This profile is private or does not exist." });
    }
    try {
      const ownerRows = await db.select({
        id: users.id,
        name: users.name,
        username: users.username,
        bio: users.bio,
        avatarUrl: users.avatarUrl,
        isPublic: users.isPublic
      }).from(users).where(import_drizzle_orm3.sql`LOWER(${users.username}) = LOWER(${rawUsername})`).limit(1);
      const owner = ownerRows[0];
      if (!owner || !owner.isPublic || !owner.username) {
        return res.status(404).json({ error: "This profile is private or does not exist." });
      }
      const itemsResult = await db.execute(import_drizzle_orm3.sql`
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
          m.media_type,
          s.action,
          s.sentiment
        FROM swipes s
        JOIN movies m ON s.movie_id = m.id
        WHERE s.user_id = ${owner.id}
          AND s.action IN ('Watchlist', 'Watched')
        ORDER BY s.timestamp DESC
      `);
      const rawItems = itemsResult.rows || itemsResult;
      const viewerId = req.user?.uid || null;
      const isOwner = Boolean(viewerId && viewerId === owner.id);
      const viewerActionMap = /* @__PURE__ */ new Map();
      const viewerSentimentMap = /* @__PURE__ */ new Map();
      if (viewerId && !isOwner && rawItems.length > 0) {
        const movieIds = rawItems.map((row) => String(row.id));
        const viewerSwipes = await db.select({
          movieId: swipes.movieId,
          action: swipes.action,
          sentiment: swipes.sentiment
        }).from(swipes).where((0, import_drizzle_orm3.and)((0, import_drizzle_orm3.eq)(swipes.userId, viewerId), (0, import_drizzle_orm3.inArray)(swipes.movieId, movieIds)));
        for (const vs of viewerSwipes) {
          const normalizedAction = normalizeSwipeAction(vs.action);
          viewerActionMap.set(vs.movieId, normalizedAction);
          viewerSentimentMap.set(
            vs.movieId,
            normalizedAction === "Watched" ? normalizeStoredSentiment(vs.sentiment) : null
          );
        }
      }
      let watchlistCount = 0;
      let watchedCount = 0;
      let lovedCount = 0;
      const items = rawItems.map((row) => {
        const id = String(row.id);
        const action = row.action === "Watched" ? "Watched" : "Watchlist";
        const sentiment = action === "Watched" ? normalizeStoredSentiment(row.sentiment) : null;
        if (action === "Watchlist") watchlistCount += 1;
        if (action === "Watched") {
          watchedCount += 1;
          if (sentiment === "loved") lovedCount += 1;
        }
        const genres = typeof row.genre === "string" && row.genre.trim() && row.genre.trim() !== "Unknown" ? row.genre.split(",").map((g) => g.trim()).filter(Boolean) : [];
        const ratingNum = Number(row.rating);
        const overview = typeof row.synopsis === "string" && row.synopsis.trim() ? row.synopsis.trim() : "No synopsis available.";
        return {
          id,
          title: row.title,
          year: Number(row.year) || 0,
          poster: row.poster_url || null,
          poster_url: row.poster_url || null,
          rating: Number.isFinite(ratingNum) ? Number(ratingNum.toFixed(1)) : 0,
          overview,
          synopsis: overview,
          genres,
          genre: genres.join(", ") || "Unknown",
          duration: typeof row.duration === "string" ? row.duration : "",
          imdb_id: row.imdb_id || null,
          trailer_key: row.trailer_key || null,
          media_type: row.media_type === "tv" || id.startsWith("tv-") ? "tv" : "movie",
          action,
          sentiment,
          viewerAction: viewerActionMap.get(id) ?? null,
          viewerSentiment: viewerSentimentMap.get(id) ?? null
        };
      });
      return res.json({
        profile: {
          displayName: owner.name || owner.username,
          username: owner.username,
          avatar: owner.avatarUrl || null,
          bio: owner.bio || null
        },
        isOwner,
        counts: {
          watchlist: watchlistCount,
          watched: watchedCount,
          loved: lovedCount
        },
        items
      });
    } catch (error) {
      console.error("Get public profile error", error);
      return res.status(500).json({ error: "Internal server error" });
    }
  });
  const WATCHIT_MOVIES_MARKER_RE = /\n?<!--WATCHIT_MOVIES:([\s\S]*?)-->\s*/gi;
  const FENCED_MOVIES_JSON_TAG_RE = /```(?:json|xml|html)?\s*<movies_json>[\s\S]*?<\/movies_json>\s*```/gi;
  const MOVIES_JSON_TAG_RE = /<movies_json>([\s\S]*?)<\/movies_json>/gi;
  const FENCED_MALFORMED_MOVIES_TAG_RE = /```(?:json|xml|html)?\s*<\/?movies_json[\s\S]*$/i;
  const MALFORMED_MOVIES_TAG_RE = /<\/?movies_json[\s\S]*$/i;
  const stripHiddenChatMarkers = (text2) => (text2 || "").replace(WATCHIT_MOVIES_MARKER_RE, "").replace(FENCED_MOVIES_JSON_TAG_RE, "").replace(MOVIES_JSON_TAG_RE, "").replace(FENCED_MALFORMED_MOVIES_TAG_RE, "").replace(MALFORMED_MOVIES_TAG_RE, "").trim();
  const normalizeStoredChatMovie = (raw) => {
    const id = raw?.id ?? raw?.movie_id;
    const title = typeof raw?.title === "string" ? raw.title.trim() : "";
    if (!id || !title) return null;
    const year = typeof raw?.year === "number" ? raw.year : typeof raw?.year === "string" ? parseInt(raw.year, 10) || 0 : 0;
    const genresList = Array.isArray(raw?.genres) ? raw.genres.filter((g) => typeof g === "string" && g.trim().length > 0) : typeof raw?.genre === "string" && raw.genre.trim() && raw.genre !== "Unknown" ? raw.genre.split(",").map((g) => g.trim()).filter(Boolean) : [];
    const posterUrl = raw?.poster_url ?? raw?.poster ?? null;
    const overview = typeof raw?.overview === "string" && raw.overview.trim() || typeof raw?.synopsis === "string" && raw.synopsis.trim() || "No synopsis available.";
    const rating = typeof raw?.rating === "number" && Number.isFinite(raw.rating) ? parseFloat(raw.rating.toFixed(1)) : 0;
    const idStr = String(id);
    const media_type = raw?.media_type === "tv" || raw?.type === "tv" || idStr.startsWith("tv-") ? "tv" : "movie";
    return {
      id: idStr,
      title,
      year,
      genre: genresList.join(", ") || (typeof raw?.genre === "string" && raw.genre.trim() ? raw.genre.trim() : "Unknown"),
      genres: genresList,
      duration: typeof raw?.duration === "string" ? raw.duration : "",
      synopsis: overview,
      overview,
      poster_url: posterUrl,
      poster: posterUrl,
      rating,
      imdb_id: typeof raw?.imdb_id === "string" ? raw.imdb_id : null,
      trailer_key: typeof raw?.trailer_key === "string" ? raw.trailer_key : null,
      media_type
    };
  };
  const extractMoviesTagFromLlmReply = (rawReply) => {
    const refs = [];
    const text2 = typeof rawReply === "string" ? rawReply : "";
    const parseRefType = (rawType) => typeof rawType === "string" && rawType.trim().toLowerCase() === "tv" ? "tv" : "movie";
    const trimmed = text2.trim();
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      try {
        const parsedObj = JSON.parse(trimmed);
        if (parsedObj && typeof parsedObj.reply === "string") {
          if (Array.isArray(parsedObj.recommendations)) {
            for (const rec of parsedObj.recommendations) {
              if (rec && typeof rec.title === "string" && rec.title.trim()) {
                const yr = typeof rec.year === "number" ? rec.year : typeof rec.year === "string" ? parseInt(rec.year, 10) : void 0;
                refs.push({
                  title: rec.title.trim(),
                  ...yr && Number.isInteger(yr) ? { year: yr } : {},
                  type: parseRefType(rec.type ?? rec.media_type)
                });
              }
            }
          }
          return {
            cleanText: stripHiddenChatMarkers(parsedObj.reply),
            refs: refs.slice(0, 6)
          };
        }
      } catch (_) {
      }
    }
    const pushParsedItems = (rawBody) => {
      const cleanedBody = (rawBody || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
      if (!cleanedBody) return;
      const tryParse = (candidate) => {
        try {
          return JSON.parse(candidate);
        } catch {
          try {
            return JSON.parse(candidate.replace(/,\s*([\]}])/g, "$1"));
          } catch {
            return null;
          }
        }
      };
      let parsed = tryParse(cleanedBody);
      if (parsed === null) {
        const bracketMatch = cleanedBody.match(/\[[\s\S]*\]/);
        if (bracketMatch) {
          parsed = tryParse(bracketMatch[0]);
        }
      }
      if (!parsed) return;
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.movies) ? parsed.movies : Array.isArray(parsed.recommendations) ? parsed.recommendations : [];
      for (const item of list) {
        if (item && typeof item.title === "string" && item.title.trim()) {
          const yr = typeof item.year === "number" ? item.year : typeof item.year === "string" ? parseInt(item.year, 10) : void 0;
          refs.push({
            title: item.title.trim(),
            ...yr && Number.isInteger(yr) ? { year: yr } : {},
            type: parseRefType(item.type ?? item.media_type)
          });
        }
      }
    };
    let match;
    const tagRe = new RegExp(MOVIES_JSON_TAG_RE.source, "gi");
    while ((match = tagRe.exec(text2)) !== null) {
      pushParsedItems(match[1] || "");
    }
    if (refs.length === 0) {
      const unclosedMatch = text2.match(/<movies_json>([\s\S]*)$/i);
      if (unclosedMatch && unclosedMatch[1]) {
        pushParsedItems(unclosedMatch[1]);
      }
    }
    return {
      cleanText: stripHiddenChatMarkers(text2),
      refs: refs.slice(0, 6)
    };
  };
  const serializeMessageWithMovies = (cleanText, movieList) => {
    if (!movieList || movieList.length === 0) return cleanText;
    const safeJson = JSON.stringify(movieList).replace(/-->/g, "--\\u003e");
    return `${cleanText}
<!--WATCHIT_MOVIES:${safeJson}-->`;
  };
  const unpackStoredChatMessage = (rawContent) => {
    const content = typeof rawContent === "string" ? rawContent : "";
    const parsedMovies = [];
    const markerRe = new RegExp(WATCHIT_MOVIES_MARKER_RE.source, "gi");
    let match;
    while ((match = markerRe.exec(content)) !== null) {
      const jsonStr = (match[1] || "").trim();
      if (!jsonStr) continue;
      try {
        const arr = JSON.parse(jsonStr);
        if (Array.isArray(arr)) {
          for (const item of arr) {
            const normalized = normalizeStoredChatMovie(item);
            if (normalized) parsedMovies.push(normalized);
          }
        }
      } catch (_) {
      }
    }
    if (parsedMovies.length > 0 || /<!--WATCHIT_MOVIES:/i.test(content)) {
      return {
        cleanText: stripHiddenChatMarkers(content),
        movies: parsedMovies
      };
    }
    const trimmed = content.trim();
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      try {
        const legacy = JSON.parse(trimmed);
        if (legacy && typeof legacy.reply === "string") {
          const legacyMovies = [];
          if (Array.isArray(legacy.recommendations)) {
            for (const rec of legacy.recommendations) {
              const normalized = normalizeStoredChatMovie(rec);
              if (normalized) legacyMovies.push(normalized);
            }
          }
          return {
            cleanText: stripHiddenChatMarkers(legacy.reply),
            movies: legacyMovies
          };
        }
      } catch (_) {
      }
    }
    return {
      cleanText: stripHiddenChatMarkers(content),
      movies: []
    };
  };
  const hydrateMoviesWithUserSwipes = async (userId, movieLists) => {
    const allIds = Array.from(
      new Set(movieLists.flatMap((list) => list.map((m) => m.id)).filter(Boolean))
    );
    if (allIds.length === 0) {
      return movieLists.map(() => []);
    }
    const [userSwipes, storedMovies] = await Promise.all([
      db.select({ movieId: swipes.movieId, action: swipes.action, sentiment: swipes.sentiment }).from(swipes).where((0, import_drizzle_orm3.and)((0, import_drizzle_orm3.eq)(swipes.userId, userId), (0, import_drizzle_orm3.inArray)(swipes.movieId, allIds))),
      db.select({
        id: movies.id,
        duration: movies.duration,
        imdbId: movies.imdbId,
        trailerKey: movies.trailerKey,
        mediaType: movies.mediaType
      }).from(movies).where((0, import_drizzle_orm3.inArray)(movies.id, allIds))
    ]);
    const actionById = /* @__PURE__ */ new Map();
    const sentimentById = /* @__PURE__ */ new Map();
    for (const row of userSwipes) {
      actionById.set(row.movieId, normalizeSwipeAction(row.action));
      sentimentById.set(
        row.movieId,
        row.action === "Watched" ? normalizeStoredSentiment(row.sentiment) : null
      );
    }
    const storedById = new Map(storedMovies.map((m) => [m.id, m]));
    return movieLists.map(
      (list) => list.map((m) => {
        const stored = storedById.get(m.id);
        const resolvedMediaType = m.media_type === "tv" || stored?.mediaType === "tv" || String(m.id).startsWith("tv-") ? "tv" : "movie";
        return {
          ...m,
          media_type: resolvedMediaType,
          duration: stored?.duration || m.duration,
          imdb_id: stored?.imdbId || m.imdb_id,
          trailer_key: stored?.trailerKey || m.trailer_key,
          userAction: actionById.get(m.id) ?? null,
          sentiment: sentimentById.get(m.id) ?? null
        };
      })
    );
  };
  app2.get("/api/conversations", requireAuth, async (req, res) => {
    const userId = req.user.uid;
    try {
      const convos = await db.select().from(conversations).where((0, import_drizzle_orm3.eq)(conversations.userId, userId)).orderBy((0, import_drizzle_orm3.desc)(conversations.updatedAt));
      const cleanConvos = convos.map((c) => ({
        ...c,
        title: c.title ? stripHiddenChatMarkers(c.title) : c.title
      }));
      res.json(cleanConvos);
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
      const unpacked = msgs.map((m) => {
        if (m.role !== "ai") {
          return { msg: m, cleanText: m.content || "", movies: [] };
        }
        const { cleanText, movies: extractedMovies } = unpackStoredChatMessage(m.content || "");
        return { msg: m, cleanText, movies: extractedMovies };
      });
      const hydratedLists = await hydrateMoviesWithUserSwipes(
        userId,
        unpacked.map((u) => u.movies)
      );
      const cleanMessages = unpacked.map((u, idx) => ({
        ...u.msg,
        content: u.cleanText,
        movies: hydratedLists[idx] || []
      }));
      res.json({
        conversation: {
          ...convo,
          title: convo.title ? stripHiddenChatMarkers(convo.title) : convo.title
        },
        messages: cleanMessages
      });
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
        error: "Internal server error: Failed to delete chat session"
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
      const historyResult = await db.execute(import_drizzle_orm3.sql`
        SELECT m.id, m.title, m.year, m.media_type, s.action, s.sentiment
        FROM movies m
        JOIN swipes s ON m.id = s.movie_id
        WHERE s.user_id = ${userId}
          AND s.action IN ('Watched', 'Watchlist', 'Not Interested')
        ORDER BY s.timestamp DESC
      `);
      const history = historyResult.rows || historyResult;
      const fmtTitle = (h, suffix = "") => {
        const isTv = h.media_type === "tv" || String(h.id || "").startsWith("tv-");
        return `${h.title}${Number(h.year) > 0 ? ` (${h.year})` : ""}${isTv ? " [TV]" : ""}${suffix}`;
      };
      const lovedTitles = history.filter((h) => h.action === "Watched" && normalizeStoredSentiment(h.sentiment) === "loved").slice(0, 60).map((h) => fmtTitle(h));
      const dislikedTitles = history.filter((h) => h.action === "Watched" && normalizeStoredSentiment(h.sentiment) === "disliked").slice(0, 40).map((h) => fmtTitle(h));
      const neutralWatchedTitles = history.filter((h) => {
        if (h.action !== "Watched") return false;
        const s = normalizeStoredSentiment(h.sentiment);
        return s === null || s === "meh";
      }).slice(0, 150).map((h) => fmtTitle(h, normalizeStoredSentiment(h.sentiment) === "meh" ? " [Meh]" : ""));
      const watchlistTitles = history.filter((h) => h.action === "Watchlist").slice(0, 60).map((h) => fmtTitle(h));
      const notInterestedTitles = history.filter((h) => h.action === "Not Interested").slice(0, 40).map((h) => fmtTitle(h));
      const historyStr = [
        `- Loved (strong positive signal \u2014 recommend more films/shows with similar tone, craft, and themes; do not re-recommend): ${lovedTitles.length ? lovedTitles.join(", ") : "None yet"}`,
        `- Disliked (strong negative signal \u2014 actively avoid similar tone, pacing, or tropes; do not re-recommend): ${dislikedTitles.length ? dislikedTitles.join(", ") : "None yet"}`,
        `- Watched (Neutral / Unrated / Meh \u2014 already seen; do not re-recommend): ${neutralWatchedTitles.length ? neutralWatchedTitles.join(", ") : "None yet"}`,
        `- Watchlist (already queued \u2014 mild positive taste signal; do not re-recommend): ${watchlistTitles.length ? watchlistTitles.join(", ") : "None yet"}`,
        ...notInterestedTitles.length ? [`- Not Interested (explicitly skipped \u2014 do not recommend): ${notInterestedTitles.join(", ")}`] : []
      ].join("\n");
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
      const chatHistoryStr = chatHistory.map((m) => {
        const clean = m.role === "ai" ? unpackStoredChatMessage(m.content || "").cleanText : m.content || "";
        return `${m.role === "user" ? "User" : "Assistant"}: ${clean}`;
      }).join("\n\n");
      const rawLlmReply = await getRecommendations(user?.tasteDna || "", historyStr, query, chatHistoryStr);
      const { cleanText, refs } = extractMoviesTagFromLlmReply(rawLlmReply);
      const enrichedMovies = refs.length > 0 ? await enrichChatMovies(refs) : [];
      const [hydratedMovies] = await hydrateMoviesWithUserSwipes(userId, [enrichedMovies]);
      const storedContent = serializeMessageWithMovies(cleanText, enrichedMovies);
      await db.insert(messages).values({
        id: (0, import_crypto.randomUUID)(),
        conversationId: convId,
        role: "ai",
        content: storedContent
      });
      res.json({
        response: cleanText,
        movies: hydratedMovies || [],
        conversationId: convId
      });
    } catch (error) {
      console.error("Chat endpoint error", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });
  const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const ROOM_VALID_DECADES = /* @__PURE__ */ new Set([
    "2020s",
    "2010s",
    "2000s",
    "1990s",
    "1980s",
    "1970s",
    "classic"
  ]);
  const ROOM_DECADE_ALIASES = {
    "90s": "1990s",
    "80s": "1980s",
    "70s": "1970s"
  };
  const generateRoomCode = () => {
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += ROOM_CODE_ALPHABET[(0, import_crypto.randomInt)(0, ROOM_CODE_ALPHABET.length)];
    }
    return code;
  };
  const sanitizeRoomCode = (raw) => typeof raw === "string" ? raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
  const matchesEraYear = (year, era) => {
    if (!era) return true;
    if (!Number.isFinite(year) || year <= 0) return false;
    switch (era) {
      case "2020s":
        return year >= 2020 && year <= 2029;
      case "2010s":
        return year >= 2010 && year <= 2019;
      case "2000s":
        return year >= 2e3 && year <= 2009;
      case "1990s":
        return year >= 1990 && year <= 1999;
      case "1980s":
        return year >= 1980 && year <= 1989;
      case "1970s":
        return year >= 1970 && year <= 1979;
      case "classic":
        return year <= 1969;
      default:
        return true;
    }
  };
  const normalizeRoomDeckItem = (raw) => {
    if (!raw || !raw.id || !raw.title) return null;
    const posterUrl = typeof raw.poster_url === "string" && raw.poster_url.trim() ? raw.poster_url.trim() : typeof raw.poster === "string" && raw.poster.trim() ? raw.poster.trim() : "";
    if (!posterUrl || !posterUrl.startsWith("http")) return null;
    const idStr = String(raw.id).trim();
    const mediaType = raw.media_type === "tv" || idStr.startsWith("tv-") ? "tv" : "movie";
    const genresList = Array.isArray(raw.genres) ? raw.genres.filter((g) => typeof g === "string" && g.trim().length > 0) : typeof raw.genre === "string" && raw.genre.trim() && raw.genre.trim() !== "Unknown" ? raw.genre.split(",").map((g) => g.trim()).filter(Boolean) : [];
    const overview = typeof raw.overview === "string" && raw.overview.trim() || typeof raw.synopsis === "string" && raw.synopsis.trim() || "No synopsis available.";
    const ratingNum = Number(raw.rating);
    return {
      id: idStr,
      title: String(raw.title).trim(),
      year: Number(raw.year) || 0,
      genre: genresList.join(", ") || "Unknown",
      genres: genresList,
      duration: typeof raw.duration === "string" ? raw.duration : "",
      synopsis: overview,
      overview,
      poster_url: posterUrl,
      poster: posterUrl,
      rating: Number.isFinite(ratingNum) ? parseFloat(ratingNum.toFixed(1)) : 0,
      imdb_id: typeof raw.imdb_id === "string" && raw.imdb_id.trim() ? raw.imdb_id.trim() : null,
      trailer_key: typeof raw.trailer_key === "string" && raw.trailer_key.trim() ? raw.trailer_key.trim() : null,
      media_type: mediaType
    };
  };
  const parseRoomDeckJson = (deckJson) => {
    try {
      const parsed = JSON.parse(deckJson);
      if (!Array.isArray(parsed)) return [];
      const out = [];
      const seen = /* @__PURE__ */ new Set();
      for (const item of parsed) {
        const normalized = normalizeRoomDeckItem(item);
        if (!normalized || seen.has(normalized.id)) continue;
        seen.add(normalized.id);
        out.push(normalized);
      }
      return out;
    } catch {
      return [];
    }
  };
  const interleaveRoomDeck = (watchlistItems, discoveredItems, maxSize = 30) => {
    const result = [];
    const seen = /* @__PURE__ */ new Set();
    let wIdx = 0;
    let dIdx = 0;
    const pushUnique = (item) => {
      if (!item || seen.has(item.id) || result.length >= maxSize) return;
      seen.add(item.id);
      result.push(item);
    };
    while (result.length < maxSize && (wIdx < watchlistItems.length || dIdx < discoveredItems.length)) {
      if (wIdx < watchlistItems.length) {
        pushUnique(watchlistItems[wIdx++]);
      }
      if (dIdx < discoveredItems.length) {
        pushUnique(discoveredItems[dIdx++]);
      }
      if (dIdx < discoveredItems.length) {
        pushUnique(discoveredItems[dIdx++]);
      }
    }
    return result;
  };
  const findActiveRoomByCode = async (code) => {
    const res = await db.select().from(movieNightRooms).where((0, import_drizzle_orm3.and)(import_drizzle_orm3.sql`UPPER(${movieNightRooms.code}) = ${code}`, (0, import_drizzle_orm3.eq)(movieNightRooms.status, "active"))).limit(1);
    return res[0] ?? null;
  };
  const buildRoomStatePayload = async (room, userId, compact) => {
    const deck = parseRoomDeckJson(room.deckJson);
    const deckById = new Map(deck.map((m) => [m.id, m]));
    const [participantsResult, votesResult] = await Promise.all([
      db.execute(import_drizzle_orm3.sql`
        SELECT u.id, u.name, u.username, u.avatar_url, rp.joined_at
        FROM room_participants rp
        JOIN users u ON rp.user_id = u.id
        WHERE rp.room_id = ${room.id}
        ORDER BY rp.joined_at ASC
      `),
      db.execute(import_drizzle_orm3.sql`
        SELECT user_id, movie_id, vote, voted_at
        FROM room_votes
        WHERE room_id = ${room.id}
      `)
    ]);
    const participantRows = participantsResult.rows || participantsResult;
    const voteRows = votesResult.rows || votesResult;
    const participants = participantRows.map((row) => ({
      id: String(row.id),
      name: String(row.name || row.username || "Guest").trim() || "Guest",
      username: typeof row.username === "string" && row.username.trim() ? row.username.trim() : null,
      avatarUrl: typeof row.avatar_url === "string" && row.avatar_url.trim() ? row.avatar_url.trim() : null
    }));
    const participantIdSet = new Set(participants.map((p) => p.id));
    const myVotes = {};
    const voteCounts = {};
    for (const p of participants) {
      voteCounts[p.id] = 0;
    }
    const yesVotesByMovie = /* @__PURE__ */ new Map();
    for (const row of voteRows) {
      const uid = String(row.user_id);
      const mid = String(row.movie_id);
      const voteVal = row.vote === "yes" ? "yes" : row.vote === "no" ? "no" : null;
      if (!voteVal) continue;
      if (uid === userId) {
        myVotes[mid] = voteVal;
      }
      if (!participantIdSet.has(uid)) continue;
      voteCounts[uid] = (voteCounts[uid] ?? 0) + 1;
      if (voteVal === "yes") {
        const votedMs = row.voted_at ? new Date(row.voted_at).getTime() : Date.now();
        const safeMs = Number.isFinite(votedMs) ? votedMs : Date.now();
        const entry = yesVotesByMovie.get(mid) ?? { users: /* @__PURE__ */ new Set(), latestAtMs: 0 };
        entry.users.add(uid);
        if (safeMs > entry.latestAtMs) {
          entry.latestAtMs = safeMs;
        }
        yesVotesByMovie.set(mid, entry);
      }
    }
    const matches = [];
    if (participants.length >= 2) {
      for (const [movieId, entry] of yesVotesByMovie.entries()) {
        if (entry.users.size === participants.length) {
          const movie = deckById.get(movieId);
          if (!movie) continue;
          matches.push({
            movieId,
            movie,
            matchedAt: new Date(entry.latestAtMs || Date.now()).toISOString(),
            yesUserIds: participants.map((p) => p.id)
          });
        }
      }
      matches.sort((a, b) => new Date(b.matchedAt).getTime() - new Date(a.matchedAt).getTime());
    }
    return {
      room: {
        id: room.id,
        code: room.code,
        hostId: room.hostId,
        mediaType: room.mediaType === "tv" ? "tv" : "movie",
        status: room.status,
        createdAt: room.createdAt instanceof Date ? room.createdAt.toISOString() : new Date(room.createdAt).toISOString()
      },
      participants,
      ...compact ? {} : { deck },
      myVotes,
      matches,
      voteCounts
    };
  };
  app2.post("/api/rooms", requireAuth, roomCreateRateLimit, async (req, res) => {
    const userId = req.user.uid;
    const body = req.body ?? {};
    if (typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: "Invalid request payload." });
    }
    if (body.mediaType !== void 0 && body.mediaType !== "movie" && body.mediaType !== "tv") {
      return res.status(400).json({ error: "mediaType must be 'movie' or 'tv'." });
    }
    if (body.genres !== void 0 && (!Array.isArray(body.genres) || body.genres.length > 20)) {
      return res.status(400).json({ error: "genres must be an array of up to 20 genre IDs." });
    }
    const mediaType = body.mediaType === "tv" ? "tv" : "movie";
    const genreMap = mediaType === "tv" ? TV_GENRES : GENRES;
    const genres = Array.isArray(body.genres) ? Array.from(
      new Set(
        body.genres.map((g) => Number(g)).filter((id) => Number.isInteger(id) && Boolean(genreMap[id]))
      )
    ) : [];
    const rawEra = typeof body.era === "string" ? body.era.trim().toLowerCase() : typeof body.decade === "string" ? body.decade.trim().toLowerCase() : "";
    const normalizedEra = ROOM_DECADE_ALIASES[rawEra] ?? rawEra;
    const era = ROOM_VALID_DECADES.has(normalizedEra) ? normalizedEra : void 0;
    const hasMinRatingInput = body.minRating !== void 0 && body.minRating !== null && body.minRating !== "";
    const parsedMinRating = typeof body.minRating === "number" ? body.minRating : typeof body.minRating === "string" ? parseFloat(body.minRating) : NaN;
    if (hasMinRatingInput && (!Number.isFinite(parsedMinRating) || parsedMinRating < 0 || parsedMinRating > 10)) {
      return res.status(400).json({ error: "minRating must be a number between 0 and 10." });
    }
    const minRating = Number.isFinite(parsedMinRating) && parsedMinRating > 0 && parsedMinRating <= 10 ? parsedMinRating : void 0;
    const includeWatchlist = Boolean(body.includeWatchlist);
    const TARGET_DECK_SIZE = 28;
    try {
      let watchlistItems = [];
      const excludeIds = /* @__PURE__ */ new Set();
      if (includeWatchlist) {
        const wlResult = await db.execute(import_drizzle_orm3.sql`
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
            m.media_type
          FROM swipes s
          JOIN movies m ON s.movie_id = m.id
          WHERE s.user_id = ${userId}
            AND s.action = 'Watchlist'
            AND m.media_type = ${mediaType}
            AND m.poster_url IS NOT NULL
            AND m.poster_url != ''
            AND m.poster_url LIKE 'http%'
          ORDER BY s.timestamp DESC
          LIMIT 60
        `);
        const wlRows = wlResult.rows || wlResult;
        const selectedGenreNames = new Set(
          genres.map((gid) => genreMap[gid]?.toLowerCase()).filter(Boolean)
        );
        for (const row of wlRows) {
          if (watchlistItems.length >= 10) break;
          const normalized = normalizeRoomDeckItem(row);
          if (!normalized || excludeIds.has(normalized.id)) continue;
          if (era && !matchesEraYear(normalized.year, era)) continue;
          if (minRating !== void 0 && normalized.rating < minRating) continue;
          if (selectedGenreNames.size > 0) {
            const itemGenresLower = normalized.genres.map((g) => g.toLowerCase());
            const hasGenreMatch = itemGenresLower.some((g) => selectedGenreNames.has(g));
            if (!hasGenreMatch) continue;
          }
          excludeIds.add(normalized.id);
          watchlistItems.push(normalized);
        }
      }
      const discoverTarget = Math.max(TARGET_DECK_SIZE - watchlistItems.length, 18);
      const discoveredItems = await fetchRoomDiscoverDeck(
        mediaType,
        {
          ...genres.length > 0 ? { genres } : {},
          ...era ? { decade: era } : {},
          ...minRating !== void 0 ? { minRating } : {}
        },
        discoverTarget,
        excludeIds
      );
      const deck = includeWatchlist ? interleaveRoomDeck(watchlistItems, discoveredItems, 30) : discoveredItems.slice(0, 30);
      if (deck.length === 0) {
        return res.status(400).json({
          error: "No titles matched those filters. Try widening your genres or era."
        });
      }
      const filtersPayload = genres.length > 0 || era || minRating !== void 0 || includeWatchlist ? JSON.stringify({
        ...genres.length > 0 ? { genres } : {},
        ...era ? { era } : {},
        ...minRating !== void 0 ? { minRating } : {},
        includeWatchlist
      }) : null;
      const roomId = (0, import_crypto.randomUUID)();
      const createdAt = /* @__PURE__ */ new Date();
      let code = "";
      let inserted = false;
      for (let attempt = 0; attempt < 8; attempt++) {
        code = generateRoomCode();
        try {
          await db.insert(movieNightRooms).values({
            id: roomId,
            code,
            hostId: userId,
            mediaType,
            filtersJson: filtersPayload,
            deckJson: JSON.stringify(deck),
            status: "active",
            createdAt
          });
          inserted = true;
          break;
        } catch (err) {
          if (err?.code === "23505" || err?.cause?.code === "23505") {
            continue;
          }
          throw err;
        }
      }
      if (!inserted || !code) {
        return res.status(500).json({ error: "Could not allocate a unique room code. Please retry." });
      }
      await db.insert(roomParticipants).values({ roomId, userId, joinedAt: createdAt }).onConflictDoNothing();
      const hostRow = (await db.select({
        id: users.id,
        name: users.name,
        username: users.username,
        avatarUrl: users.avatarUrl
      }).from(users).where((0, import_drizzle_orm3.eq)(users.id, userId)).limit(1))[0];
      const participants = [
        {
          id: userId,
          name: String(hostRow?.name || hostRow?.username || "Host").trim() || "Host",
          username: hostRow?.username || null,
          avatarUrl: hostRow?.avatarUrl || null
        }
      ];
      return res.status(201).json({
        code,
        roomId,
        mediaType,
        room: {
          id: roomId,
          code,
          hostId: userId,
          mediaType,
          status: "active",
          createdAt: createdAt.toISOString()
        },
        deck,
        participants,
        myVotes: {},
        matches: [],
        voteCounts: { [userId]: 0 }
      });
    } catch (error) {
      console.error("Create room error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      return res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.post("/api/rooms/:code/join", requireAuth, async (req, res) => {
    const userId = req.user.uid;
    const code = sanitizeRoomCode(req.params.code);
    if (!code) {
      return res.status(404).json({ error: "Room not found or no longer active." });
    }
    try {
      const room = await findActiveRoomByCode(code);
      if (!room) {
        return res.status(404).json({ error: "Room not found or no longer active." });
      }
      await db.insert(roomParticipants).values({ roomId: room.id, userId, joinedAt: /* @__PURE__ */ new Date() }).onConflictDoNothing();
      const payload = await buildRoomStatePayload(room, userId, false);
      return res.json(payload);
    } catch (error) {
      console.error("Join room error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      return res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.get("/api/rooms/:code/state", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    const userId = req.user.uid;
    const code = sanitizeRoomCode(req.params.code);
    if (!code) {
      return res.status(404).json({ error: "Room not found or no longer active." });
    }
    const compact = req.query.compact === "1" || req.query.compact === "true";
    try {
      const room = await findActiveRoomByCode(code);
      if (!room) {
        return res.status(404).json({ error: "Room not found or no longer active." });
      }
      await db.insert(roomParticipants).values({ roomId: room.id, userId, joinedAt: /* @__PURE__ */ new Date() }).onConflictDoNothing();
      const payload = await buildRoomStatePayload(room, userId, compact);
      return res.json(payload);
    } catch (error) {
      console.error("Get room state error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      return res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.post("/api/rooms/:code/vote", requireAuth, async (req, res) => {
    const userId = req.user.uid;
    const code = sanitizeRoomCode(req.params.code);
    const normalizedMovieId = typeof req.body?.movieId === "string" ? req.body.movieId.trim() : "";
    const vote = req.body?.vote === "yes" ? "yes" : req.body?.vote === "no" ? "no" : null;
    if (!code) {
      return res.status(404).json({ error: "Room not found or no longer active." });
    }
    if (!normalizedMovieId || !vote) {
      return res.status(400).json({ error: "movieId and vote ('yes' | 'no') are required." });
    }
    try {
      const room = await findActiveRoomByCode(code);
      if (!room) {
        return res.status(404).json({ error: "Room not found or no longer active." });
      }
      await db.insert(roomParticipants).values({ roomId: room.id, userId, joinedAt: /* @__PURE__ */ new Date() }).onConflictDoNothing();
      const now = /* @__PURE__ */ new Date();
      await db.insert(roomVotes).values({
        roomId: room.id,
        userId,
        movieId: normalizedMovieId,
        vote,
        votedAt: now
      }).onConflictDoUpdate({
        target: [roomVotes.roomId, roomVotes.userId, roomVotes.movieId],
        set: { vote, votedAt: now }
      });
      const state = await buildRoomStatePayload(room, userId, true);
      const matchedEntry = vote === "yes" ? state.matches.find((m) => m.movieId === normalizedMovieId) : void 0;
      return res.json({
        success: true,
        isMatch: Boolean(matchedEntry),
        ...matchedEntry ? { matchedMovie: matchedEntry.movie } : {},
        matches: state.matches,
        voteCounts: state.voteCounts
      });
    } catch (error) {
      console.error("Room vote error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      return res.status(500).json({ error: "Internal server error" });
    }
  });
  app2.post("/api/rooms/:code/leave", requireAuth, async (req, res) => {
    const userId = req.user.uid;
    const code = sanitizeRoomCode(req.params.code);
    if (!code) {
      return res.status(404).json({ error: "Room not found" });
    }
    try {
      const room = (await db.select({ id: movieNightRooms.id, status: movieNightRooms.status }).from(movieNightRooms).where(import_drizzle_orm3.sql`UPPER(${movieNightRooms.code}) = ${code}`).limit(1))[0];
      if (!room) {
        return res.status(404).json({ error: "Room not found" });
      }
      await db.delete(roomParticipants).where((0, import_drizzle_orm3.and)((0, import_drizzle_orm3.eq)(roomParticipants.roomId, room.id), (0, import_drizzle_orm3.eq)(roomParticipants.userId, userId)));
      const countRes = await db.execute(import_drizzle_orm3.sql`
        SELECT COUNT(*)::int AS remaining
        FROM room_participants
        WHERE room_id = ${room.id}
      `);
      const remaining = Number((countRes.rows || countRes)[0]?.remaining ?? 0);
      if (remaining === 0 && room.status !== "closed") {
        await db.update(movieNightRooms).set({ status: "closed" }).where((0, import_drizzle_orm3.eq)(movieNightRooms.id, room.id));
      }
      return res.json({ success: true, closed: remaining === 0 });
    } catch (error) {
      console.error("Leave room error", error);
      if (isTransientDbError(error)) {
        return res.status(503).json({ error: "Database temporarily unavailable, please retry." });
      }
      return res.status(500).json({ error: "Internal server error" });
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
        if (req.path.startsWith("/api/") || /^\/(sw\.js|registerSW\.js|manifest\.webmanifest|workbox-[^/]+\.js|robots\.txt|sitemap\.xml|llms\.txt)$/.test(req.path)) {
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
