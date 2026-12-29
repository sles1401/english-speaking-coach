import { GoogleGenAI, Type } from "@google/genai";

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
    res.status(200).json({ movies });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate recommendations";
    res.status(500).json({ error: message });
  }
}
