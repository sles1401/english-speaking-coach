import "dotenv/config";
import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, Type } from "@google/genai";
import {
  buildSystemInstruction,
  type PracticeMode,
  type RoleplayScenario,
} from "./prompts.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT_DIR, "data");
const PROGRESS_FILE = path.join(DATA_DIR, "progress.json");

export interface LanguageTip {
  id: string;
  category: "grammar" | "phrasing" | "pronunciation" | "vocabulary";
  original: string;
  improved: string;
  explanation: string;
  createdAt: string;
}

export interface SessionRecord {
  id: string;
  mode: PracticeMode;
  topic?: string;
  startedAt: string;
  endedAt: string;
  tipsCount: number;
  tips: LanguageTip[];
  transcriptPreview: string[];
}

export interface ProgressData {
  focusAreas: string[];
  sessions: SessionRecord[];
}

const DEFAULT_PROGRESS: ProgressData = {
  focusAreas: [
    "Final -s sounds (plural nouns & verbs)",
    "Including verbs in questions (e.g. 'Can you give me...')",
    "Natural question starters ('What is your opinion...' instead of 'How your opinion')",
  ],
  sessions: [],
};

async function readProgress(): Promise<ProgressData> {
  try {
    const raw = await fs.readFile(PROGRESS_FILE, "utf-8");
    return JSON.parse(raw) as ProgressData;
  } catch {
    return structuredClone(DEFAULT_PROGRESS);
  }
}

async function writeProgress(data: ProgressData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(PROGRESS_FILE, JSON.stringify(data, null, 2), "utf-8");
}

function getApiKey(): string | undefined {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === "your_gemini_api_key_here") return undefined;
  return key;
}

const app = express();
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    apiKeyConfigured: Boolean(getApiKey()),
  });
});

app.get("/api/progress", async (_req, res) => {
  const data = await readProgress();
  res.json(data);
});

app.post("/api/progress", async (req, res) => {
  const { session, focusAreas } = req.body as {
    session?: SessionRecord;
    focusAreas?: string[];
  };
  const current = await readProgress();

  if (Array.isArray(focusAreas)) {
    current.focusAreas = focusAreas
      .map((item) => String(item).trim())
      .filter(Boolean)
      .slice(0, 10);
  }

  if (session) {
    current.sessions = [session, ...current.sessions].slice(0, 30);
  }

  await writeProgress(current);
  res.json(current);
});

app.post("/api/session", async (req, res) => {
  const apiKey = getApiKey();
  if (!apiKey) {
    res.status(400).json({
      error:
        "GEMINI_API_KEY is not configured. Copy .env.example to .env and add your Gemini API key.",
    });
    return;
  }

  const {
    mode = "free_chat",
    roleplayScenario = "coffee_shop",
    customTopic,
    silenceDurationMs = 2200,
  } = req.body as {
    mode?: PracticeMode;
    roleplayScenario?: RoleplayScenario;
    customTopic?: string;
    silenceDurationMs?: number;
  };

  const clampedSilenceMs = Math.min(
    5000,
    Math.max(500, Number(silenceDurationMs) || 2200),
  );

  try {
    const progress = await readProgress();
    const systemInstruction = buildSystemInstruction({
      mode,
      roleplayScenario,
      customTopic,
      focusAreas: progress.focusAreas,
    });

    const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });

    // Create a Live Interactions session and mint an interaction-scoped ephemeral token
    // so the browser can connect directly over WebRTC without exposing GEMINI_API_KEY.
    const interaction = await (ai.interactions as any).create({
      model: "gemini-live-1",
      store: false,
      system_instruction: systemInstruction,
      tools: [
        {
          type: "function",
          name: "log_language_tip",
          description:
            "Log a concise, non-interrupting English grammar, phrasing, vocabulary, or pronunciation tip for the learner's side panel.",
          parameters: {
            type: "object",
            properties: {
              category: {
                type: "string",
                enum: ["grammar", "phrasing", "pronunciation", "vocabulary"],
              },
              original: {
                type: "string",
                description: "What the learner actually said.",
              },
              improved: {
                type: "string",
                description: "A more natural or accurate way to say it.",
              },
              explanation: {
                type: "string",
                description: "A brief, friendly 1-sentence explanation.",
              },
            },
            required: ["category", "original", "improved", "explanation"],
          },
        },
        {
          type: "function",
          name: "log_vocabulary",
          description:
            "Automatically save a useful English word, idiom, or phrase introduced or clarified during conversation to the learner's vocabulary list.",
          parameters: {
            type: "object",
            properties: {
              word: {
                type: "string",
                description: "The English word or phrase.",
              },
              meaning: {
                type: "string",
                description: "Simple, clear English definition.",
              },
              example: {
                type: "string",
                description: "A short natural example sentence.",
              },
            },
            required: ["word", "meaning", "example"],
          },
        },
      ],
      generation_config: {
        thinking_level: "minimal",
        speech_config: [{ voice: "Fola", language: "en-US" }],
        audio_config: {
          end_of_speech_sensitivity: "low",
          silence_duration_ms: clampedSilenceMs,
        },
      },
      api_version: "v1beta",
    });

    const tokenResponse = await (ai.interactions as any).authTokens.create(
      interaction.id,
      { api_version: "v1beta" },
    );

    res.json({
      interactionId: interaction.id,
      authToken: tokenResponse.auth_token,
      model: "gemini-live-1",
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create live session";
    res.status(500).json({ error: message });
  }
});

app.post("/api/movies", async (req, res) => {
  const apiKey = getApiKey();
  if (!apiKey) {
    res.status(400).json({
      error:
        "GEMINI_API_KEY is not configured. Copy .env.example to .env and add your Gemini API key.",
    });
    return;
  }

  const { genre = "Any", level = "Intermediate" } = (req.body ?? {}) as {
    genre?: string;
    level?: string;
  };

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `Recommend 3 great English-language movies or TV series for an ${level} English learner who enjoys "${genre}" stories. Include a clear full plot spoiler for each one so they can follow the story easily while focusing on listening, plus why it helps their English and 3 useful everyday phrases from it.`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              year: { type: Type.STRING },
              genre: { type: Type.STRING },
              level: { type: Type.STRING },
              whyGoodForEnglish: { type: Type.STRING },
              spoilerSummary: { type: Type.STRING },
              usefulPhrases: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              "title",
              "year",
              "genre",
              "level",
              "whyGoodForEnglish",
              "spoilerSummary",
              "usefulPhrases",
            ],
          },
        },
      },
    });

    const movies = JSON.parse(response.text ?? "[]");
    res.json({ movies });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate recommendations";
    res.status(500).json({ error: message });
  }
});

// Serve built frontend in production if dist/ exists
const distDir = path.join(ROOT_DIR, "dist");
try {
  await fs.access(path.join(distDir, "index.html"));
  app.use(express.static(distDir));
  app.get("/{*splat}", (_req, res) => {
    res.sendFile(path.join(distDir, "index.html"));
  });
} catch {
  // In dev mode, Vite serves the frontend on :5173
}

const port = Number(process.env.PORT || 3001);
app.listen(port, () => {
  console.log(`SpeakFlow server listening on http://localhost:${port}`);
});
