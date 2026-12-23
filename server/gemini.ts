import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import dotenv from "dotenv";

dotenv.config();

const geminiApiKey = process.env.GEMINI_API_KEY || "";
if (!geminiApiKey) {
  console.warn("GEMINI_API_KEY is not set. Google Gemini will be skipped.");
}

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

  const fetchGemini = async () => {
    if (!ai) {
      throw new Error("GEMINI_API_KEY not configured.");
    }
    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || "gemini-3.8-flash",
      contents: userPrompt,
      config: {
        systemInstruction,
      },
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
    const openrouter = new OpenAI({
      baseURL: "https://openrouter.ai/api/v1",
      apiKey,
      defaultHeaders: {
        "HTTP-Referer": process.env.APP_URL || "http://localhost:3000",
        "X-Title": "WatchIt",
      },
    });

    const response = await openrouter.chat.completions.create({
      model: process.env.OPENROUTER_MODEL || "meta-llama/llama-3.1-8b-instruct",
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.7,
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error("Empty response from OpenRouter.");
    }
    return content;
  };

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

  try {
    // Race Google Gemini and OpenRouter for the fastest response
    const winner = await Promise.any([fetchGemini(), fetchOpenRouter()]);
    if (!winner) throw new Error("Empty response from AI providers.");
    return winner;
  } catch (error) {
    console.warn("External AI providers failed. Using local vault safety net:", error);
    return fetchLocalVault();
  }
}

export default ai;
