import { env } from "@/lib/env";

const REQUEST_TIMEOUT_MS = 15_000;
const BASE_URL = "https://openrouter.ai/api/v1/chat/completions";

export async function generate(
  modelId: string,
  prompt: string
): Promise<string | null> {
  if (!env.OPENROUTER_API_KEY) return null;

  const response = await fetch(BASE_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://ai-news-aggregator.dev",
      "X-Title": "AI News Aggregator",
    },
    body: JSON.stringify({
      model: modelId,
      messages: [{ role: "user", content: prompt }],
      max_tokens: 256,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`OpenRouter ${response.status}: ${body.slice(0, 200)}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content ?? null;
}
