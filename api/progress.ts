import fs from "node:fs/promises";
import path from "node:path";

const PROGRESS_FILE = path.join("/tmp", "speakflow-progress.json");

const DEFAULT_PROGRESS = {
  focusAreas: [
    "Final -s sounds (plural nouns & verbs)",
    "Including verbs in questions (e.g. 'Can you give me...')",
    "Natural question starters ('What is your opinion...' instead of 'How your opinion')",
  ],
  sessions: [] as unknown[],
};

async function readProgress() {
  try {
    const raw = await fs.readFile(PROGRESS_FILE, "utf-8");
    return JSON.parse(raw);
  } catch {
    return structuredClone(DEFAULT_PROGRESS);
  }
}

export default async function handler(req: any, res: any) {
  if (req.method === "GET") {
    const data = await readProgress();
    res.status(200).json(data);
    return;
  }

  if (req.method === "POST") {
    const { session, focusAreas } = (req.body ?? {}) as {
      session?: unknown;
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
      current.sessions = [session, ...(current.sessions ?? [])].slice(0, 30);
    }

    await fs.writeFile(PROGRESS_FILE, JSON.stringify(current, null, 2), "utf-8");
    res.status(200).json(current);
    return;
  }

  res.status(405).json({ error: "Method not allowed" });
}
