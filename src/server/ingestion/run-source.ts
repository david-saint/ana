import { NormalizedSourceItem } from "../sources/types";
import { canonicalizeUrl } from "./canonicalize-url";
import { normalizeTitle } from "./normalize-item";
import { computeHash } from "./hash";
import { generateSummary } from "../ai/summarize";
import { classifyItem } from "../ai/classify-item";
import { runPaperEnrichment } from "../enrichment/run-paper-enrichments";
import { env } from "../../lib/env";
import {
  createIngestionRun,
  updateIngestionRun,
  upsertNewsItem,
  findNewsItemByUrlHash,
  findNewsItemByTitleHash,
  findNewsItemByEntityKey,
  upsertSourceCursor,
  getSourceCursor,
  updateNewsItem,
} from "../db/queries";

const MAX_ITEMS_PER_RUN = 100;
const RELEVANCE_THRESHOLD = env.RELEVANCE_THRESHOLD;

function isCompatibleType(typeA?: string | null, typeB?: string | null): boolean {
  if (!typeA || !typeB) return true; // Assume compatible if unknown
  if (typeA === "tweet" || typeB === "tweet") return false; // Tweets never merge by title
  return typeA === typeB;
}

function mergeMetadata(existingJson: string | null, newItemMetadata: Record<string, any>): string {
  if (!existingJson) return JSON.stringify(newItemMetadata);
  try {
    const existing = JSON.parse(existingJson);
    return JSON.stringify({
      ...existing,
      ...newItemMetadata,
      // Handle nested sources like HF or Twitter specifically if needed
      huggingFace: newItemMetadata.huggingFace || existing.huggingFace,
      twitter: newItemMetadata.twitter || existing.twitter,
    });
  } catch {
    return JSON.stringify(newItemMetadata);
  }
}

export async function runSource(
  sourceKey: string,
  fetchItems: (cursor: any) => Promise<{
    items: NormalizedSourceItem[];
    etag?: string;
    lastModified?: string;
    state?: any;
  }>
) {
  const [run] = await createIngestionRun(sourceKey);
  const cursor = await getSourceCursor(sourceKey);

  let seenCount = 0;
  let insertedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  try {
    const { items: rawItems, etag, lastModified, state } = await fetchItems(cursor);
    seenCount = rawItems.length;

    // Sort by newest first and cap to prevent excessive API calls
    const items = rawItems
      .sort((a, b) => {
        const dateA = a.publishedAt?.getTime() ?? 0;
        const dateB = b.publishedAt?.getTime() ?? 0;
        return dateB - dateA;
      })
      .slice(0, MAX_ITEMS_PER_RUN);

    if (rawItems.length > MAX_ITEMS_PER_RUN) {
      console.log(
        `[${sourceKey}] Feed returned ${rawItems.length} items, capped to ${MAX_ITEMS_PER_RUN} most recent`
      );
    }

    let maxPublishedAt = cursor?.lastSeenPublishedAt || null;

    for (const item of items) {
      const canonicalUrl = canonicalizeUrl(item.url);
      const canonicalUrlHash = computeHash(canonicalUrl);
      const normalizedTitle = normalizeTitle(item.title);
      const titleHash = computeHash(normalizedTitle);

      // Summary input hash for deduping summarization
      const contentForSummary = `${item.title}\n${item.excerpt || ""}\n${item.rawContent || ""}`;
      const summaryInputHash = computeHash(contentForSummary);

      // Classification input hash
      const classificationInput = `${item.title}\n${item.sourceName}\n${item.excerpt || ""}\n${item.rawContent || ""}`;
      const classificationInputHash = computeHash(classificationInput);

      // Identity Resolution
      let existing = null;
      if (item.entityKey) {
        existing = await findNewsItemByEntityKey(item.entityKey);
      }
      
      if (!existing) {
        existing = await findNewsItemByUrlHash(canonicalUrlHash);
      }
      
      if (!existing) {
        const byTitle = await findNewsItemByTitleHash(titleHash);
        if (byTitle && isCompatibleType(byTitle.entityType, item.entityType)) {
          existing = byTitle;
        }
      }

      let finalNewsItem;

      if (existing) {
        // Check if anything meaningful changed
        const contentChanged = existing.summaryInputHash !== summaryInputHash;
        const metadataChanged = JSON.stringify(item.metadata) !== existing.metadataJson;
        
        if (contentChanged || metadataChanged || (item.entityKey && !existing.entityKey)) {
          // Update it - use updateNewsItem instead of upsert to avoid canonicalUrlHash conflicts when entityKey matches
          const [updated] = await updateNewsItem(existing.id, {
            ...item,
            canonicalUrl,
            canonicalUrlHash,
            normalizedTitle,
            titleHash,
            summaryInputHash,
            classificationInputHash,
            authorsJson: JSON.stringify(item.authors),
            metadataJson: mergeMetadata(existing.metadataJson, item.metadata),
            entityType: item.entityType || existing.entityType,
            entityKey: item.entityKey || existing.entityKey,
          });
          finalNewsItem = updated;
          updatedCount++;
        } else {
          skippedCount++;
          finalNewsItem = existing;
        }
      } else {
        // Truly new item
        const [inserted] = await upsertNewsItem({
          ...item,
          canonicalUrl,
          canonicalUrlHash,
          normalizedTitle,
          titleHash,
          summaryInputHash,
          classificationInputHash,
          authorsJson: JSON.stringify(item.authors),
          metadataJson: JSON.stringify(item.metadata),
          entityType: item.entityType,
          entityKey: item.entityKey,
        });
        finalNewsItem = inserted;
        insertedCount++;
      }

      // Summarize if it's new or changed, OR if it has no summary yet
      if (finalNewsItem && (!finalNewsItem.summary || finalNewsItem.summaryInputHash !== summaryInputHash)) {
        try {
          const summary = await generateSummary(item.title, contentForSummary);
          if (summary) {
            const [updated] = await updateNewsItem(finalNewsItem.id, { 
              summary, 
              lastSummarizedAt: new Date() 
            });
            finalNewsItem = updated;
          }
        } catch (sumErr) {
          console.error(`Summarization failed for ${finalNewsItem.id}:`, sumErr);
        }
      }

      // Classify if it's new or changed, OR if it has no classification yet
      if (finalNewsItem && (!finalNewsItem.relevanceScore || finalNewsItem.classificationInputHash !== classificationInputHash)) {
        try {
          const classification = await classifyItem(item.title, contentForSummary, item.sourceName);
          if (classification) {
            const [updated] = await updateNewsItem(finalNewsItem.id, {
              relevanceScore: classification.relevanceScore,
              primaryCategory: classification.primaryCategory,
              visibilityStatus: classification.relevanceScore >= RELEVANCE_THRESHOLD ? "visible" : "suppressed",
              classificationInputHash,
              lastClassifiedAt: new Date(),
            });
            finalNewsItem = updated;
          }
        } catch (classErr) {
          console.error(`Classification failed for ${finalNewsItem.id}:`, classErr);
        }
      }

      // Auto-enrich papers (P2 #7)
      if (finalNewsItem?.entityType === "paper" && env.SEMANTIC_SCHOLAR_ENABLED) {
        try {
          await runPaperEnrichment(finalNewsItem.id);
        } catch (enrichErr) {
          console.error(`Enrichment failed for paper ${finalNewsItem.id}:`, enrichErr);
        }
      }

      if (item.publishedAt && (!maxPublishedAt || item.publishedAt > maxPublishedAt)) {
        maxPublishedAt = item.publishedAt;
      }
    }

    await upsertSourceCursor({
      sourceKey,
      lastSuccessAt: new Date(),
      lastSeenPublishedAt: maxPublishedAt,
      etag: etag || cursor?.etag,
      lastModified: lastModified || cursor?.lastModified,
      stateJson: state ? JSON.stringify(state) : cursor?.stateJson,
    });

    await updateIngestionRun(run.id, {
      status: "success",
      seenCount,
      insertedCount,
      updatedCount,
      skippedCount,
    });
  } catch (error) {
    console.error(`Error running source ${sourceKey}:`, error);
    await updateIngestionRun(run.id, {
      status: "error",
      errorMessage: error instanceof Error ? error.message : String(error),
      seenCount,
      insertedCount,
      updatedCount,
      skippedCount,
    });
    throw error;
  }
}
