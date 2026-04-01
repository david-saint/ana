import { GoogleGenerativeAI } from "@google/generative-ai";
import { env } from "@/lib/env";

const REQUEST_TIMEOUT_MS = 15_000;

const genAI = env.GEMINI_API_KEY
  ? new GoogleGenerativeAI(env.GEMINI_API_KEY)
  : null;

export async function generate(
  modelId: string,
  prompt: string
): Promise<string | null> {
  if (!genAI) return null;

  const model = genAI.getGenerativeModel({ model: modelId });

  const result = await Promise.race([
    model.generateContent(prompt),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Request timed out")), REQUEST_TIMEOUT_MS)
    ),
  ]);

  const response = await result.response;
  return response.text();
}
