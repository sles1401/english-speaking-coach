function getApiKey(): string | undefined {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === "your_gemini_api_key_here") return undefined;
  return key;
}

export default function handler(_req: any, res: any) {
  res.status(200).json({
    ok: true,
    apiKeyConfigured: Boolean(getApiKey()),
  });
}
