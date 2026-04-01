import * as openrouter from "./openrouter";
import * as gemini from "./gemini";

const PROVIDERS: Array<{
  name: string;
  generate: (prompt: string) => Promise<string | null>;
}> = [
  {
    name: "openrouter/gemini-3.1-flash-lite-preview",
    generate: (prompt) =>
      openrouter.generate("google/gemini-3.1-flash-lite-preview", prompt),
  },
  {
    name: "google/gemini-2.0-flash",
    generate: (prompt) => gemini.generate("gemini-2.0-flash", prompt),
  },
];

export async function generateSummary(
  title: string,
  content: string
): Promise<string | null> {
  const prompt = `Summarize the following AI news item for a feed.
The summary should be concise (1-3 sentences) and strictly avoid hallucination.
Respond with ONLY a JSON object in this format: {"summary": "your summary text here"}

Title: ${title}
Content: ${content}`;

  for (const provider of PROVIDERS) {
    try {
      const raw = await provider.generate(prompt);
      if (!raw) continue;

      const jsonStr = raw.replace(/```json\n?/, "").replace(/\n?```/, "").trim();
      const parsed = JSON.parse(jsonStr);
      return parsed.summary ?? null;
    } catch (error) {
      console.warn(
        `Summarization failed [${provider.name}]:`,
        error instanceof Error ? error.message : error
      );
    }
  }

  return null;
}
