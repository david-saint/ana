import { env } from "../../lib/env";
import { rateLimitedFetch } from "../utils/rate-limiter";

const S2_API_KEY = env.SEMANTIC_SCHOLAR_API_KEY;

// Unauthenticated: ~100 req/5min ≈ 1 req/3s. With API key: ~100 req/sec.
const S2_INTERVAL_MS = S2_API_KEY && S2_API_KEY !== "your_key_here" ? 50 : 3500;

export type S2PaperData = {
  paperId: string;
  citationCount: number;
  influentialCitationCount: number;
  venue: string | null;
  year: number | null;
  externalIds: Record<string, string>;
  authors: Array<{ authorId: string; name: string }>;
};

export async function fetchPaperData(arxivId: string): Promise<S2PaperData | null> {
  // Strip version suffix (e.g., v1, v2) from arxivId since S2 API might not support it or it might cause 404/400s
  const cleanId = arxivId.replace(/v\d+$/, "");

  const url = `https://api.semanticscholar.org/graph/v1/paper/ArXiv:${cleanId}?fields=paperId,citationCount,influentialCitationCount,venue,year,externalIds,authors`;
  
  const headers: Record<string, string> = {};
  if (S2_API_KEY && S2_API_KEY !== "your_key_here") {
    headers["x-api-key"] = S2_API_KEY;
  }

  try {
    const response = await rateLimitedFetch(url, { headers }, {
      bucket: "semantic-scholar",
      intervalMs: S2_INTERVAL_MS,
      maxRetries: 3,
      baseBackoffMs: 10000,
    });
    if (!response.ok) {
      if (response.status === 404) return null;
      if (response.status === 429) {
        console.warn(`S2 API rate limit exceeded for ${cleanId}`);
        return null; // Or throw if we want to retry later, but null lets ingestion continue
      }
      
      let errorMsg = response.statusText;
      if (!errorMsg) {
        try {
          const bd = await response.json();
          errorMsg = bd.message || bd.error || `HTTP ${response.status}`;
        } catch {
          errorMsg = `HTTP ${response.status}`;
        }
      }
      
      throw new Error(`S2 API failed: ${errorMsg}`);
    }
    
    return await response.json();
  } catch (error) {
    console.error(`Error fetching S2 data for ${arxivId}:`, error);
    return null;
  }
}
