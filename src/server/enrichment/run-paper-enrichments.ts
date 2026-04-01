import { db } from "../db/client";
import { newsItems, paperMetrics } from "../db/schema";
import { eq, and, isNull, or, sql } from "drizzle-orm";
import { fetchPaperData } from "./semantic-scholar";
import { upsertPaperMetrics } from "../db/queries";

export async function runPaperEnrichment(newsItemId: number) {
  const item = await db.query.newsItems.findFirst({
    where: eq(newsItems.id, newsItemId),
  });

  if (!item || item.entityType !== "paper") return;

  // Extract arXiv ID
  let arxivId = null;
  if (item.entityKey?.startsWith("arxiv:")) {
    arxivId = item.entityKey.replace("arxiv:", "");
  } else {
    // Try to find it in metadata
    const metadata = JSON.parse(item.metadataJson || "{}");
    arxivId = metadata.arxivId;
  }

  if (!arxivId) return;

  const data = await fetchPaperData(arxivId);
  if (!data) return;

  await upsertPaperMetrics({
    newsItemId,
    semanticScholarPaperId: data.paperId,
    arxivId,
    citationCount: data.citationCount,
    influentialCitationCount: data.influentialCitationCount,
    venue: data.venue,
    year: data.year,
    externalIdsJson: JSON.stringify(data.externalIds),
    authorsJson: JSON.stringify(data.authors),
    lastEnrichedAt: new Date(),
  });
}

export async function enrichAllUnenrichedPapers() {
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  // Fetch papers that either have no metrics or haven't been enriched in 7 days
  const papers = await db
    .select({
      id: newsItems.id,
      entityKey: newsItems.entityKey,
      metadataJson: newsItems.metadataJson,
      entityType: newsItems.entityType,
    })
    .from(newsItems)
    .leftJoin(paperMetrics, eq(newsItems.id, paperMetrics.newsItemId))
    .where(and(
      eq(newsItems.entityType, "paper"),
      or(
        isNull(paperMetrics.lastEnrichedAt),
        sql`${paperMetrics.lastEnrichedAt} < ${sevenDaysAgo.getTime() / 1000}`
      )
    ));

  console.log(`Checking ${papers.length} paper items for enrichment...`);

  for (let i = 0; i < papers.length; i++) {
    const paper = papers[i];
    try {
      await runPaperEnrichment(paper.id);
    } catch (error) {
      console.error(`Failed to enrich paper ${paper.id}:`, error);
    }
    // Small delay to avoid hammering the same rate-limit bucket
    if (i < papers.length - 1) {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
}
