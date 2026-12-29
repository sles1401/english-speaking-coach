import { GoogleGenAI } from "@google/genai";
import {
  buildSystemInstruction,
  type PracticeMode,
  type RoleplayScenario,
} from "./_prompts.js";

function getApiKey(): string | undefined {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === "your_gemini_api_key_here") return undefined;
  return key;
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const apiKey = getApiKey();
  if (!apiKey) {
    res.status(400).json({
      error:
        "GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in Vercel Project Settings -> Environment Variables.",
    });
    return;
  }

  const {
    mode = "free_chat",
    roleplayScenario = "coffee_shop",
    customTopic,
    silenceDurationMs = 2200,
  } = (req.body ?? {}) as {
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
    const systemInstruction = buildSystemInstruction({
      mode,
      roleplayScenario,
      customTopic,
    });

    const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });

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

    res.status(200).json({
      interactionId: interaction.id,
      authToken: tokenResponse.auth_token,
      model: "gemini-live-1",
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create live session";
    res.status(500).json({ error: message });
  }
}
