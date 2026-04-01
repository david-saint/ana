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

export type ClassificationResult = {
  relevanceScore: number;
  primaryCategory: "architecture" | "benchmark" | "lab-update" | "misc";
};

export async function classifyItem(
  title: string,
  content: string,
  sourceName: string
): Promise<ClassificationResult | null> {
  const prompt = `Classify the following AI news item for relevance and category.
The relevance score is from 0 to 10, where 10 is high relevance (major breakthroughs, significant updates, high-impact research) and 0 is low relevance (spam, irrelevant marketing, generic noise).
Categories are: 
- architecture: new model architectures, technical deep dives, training techniques.
- benchmark: evals, performance reports, leaderboards.
- lab-update: company announcements, funding, major product launches, releases from OpenAI, Anthropic, Google, etc.
- misc: everything else.

Respond with ONLY a JSON object in this format: 
{"relevanceScore": 7, "primaryCategory": "architecture"}

Title: ${title}
Source: ${sourceName}
Content: ${content}`;

  for (const provider of PROVIDERS) {
    try {
      const raw = await provider.generate(prompt);
      if (!raw) continue;

      const jsonStr = raw.replace(/```json\n?/, "").replace(/\n?```/, "").trim();
      const parsed = JSON.parse(jsonStr);
      
      if (typeof parsed.relevanceScore === 'number' && parsed.primaryCategory) {
        return {
          relevanceScore: parsed.relevanceScore,
          primaryCategory: parsed.primaryCategory
        };
      }
    } catch (error) {
      console.warn(
        `Classification failed [${provider.name}]:`,
        error instanceof Error ? error.message : error
      );
    }
  }

  return null;
}
