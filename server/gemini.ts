import { GoogleGenAI, ThinkingLevel, type ThinkingConfig } from "@google/genai";
import OpenAI from "openai";
import dotenv from "dotenv";

dotenv.config();

const MODEL_ATTEMPT_TIMEOUT_MS = 9_000;
const OVERALL_LLM_BUDGET_MS = 22_000;
const MIN_ATTEMPT_BUDGET_MS = 500;

const DEFAULT_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-helium",
  "gemini-3.8-flash",
] as const;

const MINIMAL_THINKING_MODELS = new Set<string>([
  "gemini-3.5-flash-lite",
  "gemini-helium",
  "gemini-3.6-flash",
  "gemini-3.1-flash-lite",
  "gemini-3-flash-preview",
]);

const LOW_THINKING_MODELS = new Set<string>([
  "gemini-3.8-flash",
  "gemini-4-neon",
  "gemini-4-carbon",
  "gemini-4-hydrogen",
  "gemini-3.1-pro-preview",
  "gemini-3-pro-preview",
]);

const geminiApiKey = (
  process.env.GEMINI_API_KEY ||
  process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
  ""
).trim();

if (!geminiApiKey) {
  console.warn("GEMINI_API_KEY is not set. Google Gemini will be skipped.");
}

// Intentionally omit `retryOptions` so @google/genai performs 1 attempt per model
// and preserves the original ApiError HTTP status (503/429/404) for fast fallback.
const ai = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    })
  : null;

class ProviderTimeoutError extends Error {
  readonly status = "TIMEOUT";
  readonly code = "TIMEOUT";

  constructor(message: string) {
    super(message);
    this.name = "ProviderTimeoutError";
  }
}

function getGeminiModelChain(): string[] {
  const override = process.env.GEMINI_MODEL?.trim();
  const candidates = override
    ? [override, ...DEFAULT_GEMINI_MODELS]
    : [...DEFAULT_GEMINI_MODELS];
  return Array.from(new Set(candidates));
}

function getThinkingConfig(model: string): ThinkingConfig | undefined {
  const normalized = model.trim().toLowerCase().replace(/^models\//, "");
  if (MINIMAL_THINKING_MODELS.has(normalized)) {
    return { thinkingLevel: ThinkingLevel.MINIMAL };
  }
  if (LOW_THINKING_MODELS.has(normalized)) {
    return { thinkingLevel: ThinkingLevel.LOW };
  }
  if (normalized.startsWith("gemini-2.5-flash")) {
    return { thinkingBudget: 0 };
  }
  return undefined;
}

function getErrorStatus(error: unknown): number | string {
  if (error instanceof ProviderTimeoutError) return "TIMEOUT";
  if (error instanceof AggregateError) {
    const statuses = error.errors.map((e) => String(getErrorStatus(e)));
    return statuses.length > 0 ? statuses.join(",") : "ERROR";
  }
  if (!error || typeof error !== "object") return "ERROR";

  const err = error as Record<string, any>;
  if (
    err.name === "AbortError" ||
    err.name === "TimeoutError" ||
    err.code === "ABORT_ERR"
  ) {
    return "TIMEOUT";
  }

  const statusCandidates = [
    err.status,
    err.statusCode,
    err.error?.code,
    err.cause?.status,
    err.cause?.statusCode,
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

async function runWithAttemptTimeout<T>(
  timeoutMs: number,
  parentSignal: AbortSignal,
  label: string,
  fn: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  if (parentSignal.aborted) {
    throw new ProviderTimeoutError(`${label} aborted before start`);
  }

  const attemptController = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  let rejectTimeout!: (reason: Error) => void;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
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
  // Prevent unhandled rejection if timeout/abort settles the race first.
  workPromise.catch(() => {});

  try {
    return await Promise.race([workPromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
    parentSignal.removeEventListener("abort", onParentAbort);
  }
}

export async function getRecommendations(
  preferences: string,
  history: string,
  query: string,
  chatHistoryText: string = ""
) {
  const safePreferences = (preferences || "").replace(/[\r\n\t]+/g, " ").slice(0, 600);
  const safeHistory = (history || "").replace(/\r/g, "").slice(0, 12000);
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
      "- **Blade Runner 2049** (2017) — Monumental neo-noir sci-fi with hypnotic pacing and unforgettable cinematography.",
      "- **Drive** (2011) — Razor-sharp Los Angeles nighttime thriller steeped in tension and restraint.",
      "- **Chinatown** (1974) — The gold standard of sun-bleached detective mystery.",
      "",
      '<movies_json>[{"title":"Blade Runner 2049","year":2017,"type":"movie"},{"title":"Drive","year":2011,"type":"movie"},{"title":"Chinatown","year":1974,"type":"movie"}]</movies_json>',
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

  const fetchGeminiWithFallback = async (): Promise<string> => {
    if (!ai) {
      throw new Error("GEMINI_API_KEY not configured.");
    }

    const models = getGeminiModelChain();
    let lastError: unknown;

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
        const text = await runWithAttemptTimeout(
          attemptTimeoutMs,
          overallController.signal,
          `gemini:${model}`,
          async (signal) => {
            const response = await ai.models.generateContent({
              model,
              contents: userPrompt,
              config: {
                systemInstruction,
                ...(thinkingConfig ? { thinkingConfig } : {}),
                abortSignal: signal,
                httpOptions: {
                  timeout: attemptTimeoutMs,
                },
              },
            });

            const content = response.text?.trim();
            if (!content) {
              throw new Error("Empty response");
            }
            return content;
          }
        );

        return text;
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

  const fetchOpenRouter = async (): Promise<string> => {
    const remainingMs = deadlineMs - Date.now();
    if (overallController.signal.aborted || remainingMs < MIN_ATTEMPT_BUDGET_MS) {
      throw new ProviderTimeoutError("OpenRouter skipped: overall budget exhausted");
    }

    const attemptTimeoutMs = Math.min(MODEL_ATTEMPT_TIMEOUT_MS, remainingMs);
    const model =
      (process.env.OPENROUTER_MODEL || "").trim() ||
      "meta-llama/llama-3.1-8b-instruct";
    const startedAt = Date.now();

    const openrouter = new OpenAI({
      baseURL: "https://openrouter.ai/api/v1",
      apiKey: openRouterApiKey,
      maxRetries: 0,
      timeout: attemptTimeoutMs,
      defaultHeaders: {
        "HTTP-Referer": process.env.APP_URL || "http://localhost:3000",
        "X-Title": "WatchIt",
      },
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
                { role: "user", content: userPrompt },
              ],
              temperature: 0.7,
            },
            {
              signal,
              timeout: attemptTimeoutMs,
              maxRetries: 0,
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
    const providerTasks: Promise<string>[] = [];
    if (ai) providerTasks.push(fetchGeminiWithFallback());
    if (openRouterApiKey) providerTasks.push(fetchOpenRouter());

    const winner =
      providerTasks.length === 1
        ? await providerTasks[0]
        : await Promise.any(providerTasks);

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

export default ai;
