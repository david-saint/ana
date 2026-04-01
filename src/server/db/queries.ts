import { db } from "./client";
import { newsItems, sourceCursors, ingestionRuns, paperMetrics } from "./schema";
import { eq, desc, and, sql, or } from "drizzle-orm";

export async function getLatestIngestionRun(sourceKey: string) {
  return await db.query.ingestionRuns.findFirst({
    where: eq(ingestionRuns.sourceKey, sourceKey),
    orderBy: [desc(ingestionRuns.startedAt)],
  });
}

export async function getSourceCursor(sourceKey: string) {
  return await db.query.sourceCursors.findFirst({
    where: eq(sourceCursors.sourceKey, sourceKey),
  });
}

export async function upsertSourceCursor(data: typeof sourceCursors.$inferInsert) {
  return await db
    .insert(sourceCursors)
    .values(data)
    .onConflictDoUpdate({
      target: sourceCursors.sourceKey,
      set: {
        lastSuccessAt: data.lastSuccessAt,
        lastSeenPublishedAt: data.lastSeenPublishedAt,
        etag: data.etag,
        lastModified: data.lastModified,
        stateJson: data.stateJson,
        updatedAt: new Date(),
      },
    })
    .returning();
}

export async function createIngestionRun(sourceKey: string) {
  return await db
    .insert(ingestionRuns)
    .values({
      sourceKey,
      status: "running",
      startedAt: new Date(),
    })
    .returning();
}

export async function updateIngestionRun(
  id: number,
  data: Partial<typeof ingestionRuns.$inferInsert>
) {
  return await db
    .update(ingestionRuns)
    .set({ ...data, finishedAt: data.status !== "running" ? new Date() : undefined })
    .where(eq(ingestionRuns.id, id))
    .returning();
}

export async function findNewsItemByUrlHash(urlHash: string) {
  return await db.query.newsItems.findFirst({
    where: eq(newsItems.canonicalUrlHash, urlHash),
  });
}

export async function findNewsItemByTitleHash(titleHash: string) {
  return await db.query.newsItems.findFirst({
    where: eq(newsItems.titleHash, titleHash),
  });
}

export async function findNewsItemByEntityKey(entityKey: string) {
  return await db.query.newsItems.findFirst({
    where: eq(newsItems.entityKey, entityKey),
  });
}

export async function createNewsItem(data: typeof newsItems.$inferInsert) {
  return await db.insert(newsItems).values(data).returning();
}

export async function updateNewsItem(id: number, data: Partial<typeof newsItems.$inferInsert>) {
  return await db
    .update(newsItems)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(newsItems.id, id))
    .returning();
}

export async function upsertNewsItem(data: typeof newsItems.$inferInsert) {
  return await db
    .insert(newsItems)
    .values(data)
    .onConflictDoUpdate({
      target: newsItems.canonicalUrlHash,
      set: {
        title: data.title,
        normalizedTitle: data.normalizedTitle,
        titleHash: data.titleHash,
        excerpt: data.excerpt,
        rawContent: data.rawContent,
        summaryInputHash: data.summaryInputHash,
        classificationInputHash: data.classificationInputHash,
        authorsJson: data.authorsJson,
        metadataJson: data.metadataJson,
        entityType: data.entityType,
        entityKey: data.entityKey,
        updatedAt: new Date(),
      },
    })
    .returning();
}

export async function getNewsFeed(options: { 
  sourceKey?: string; 
  category?: string;
  limit?: number; 
  offset?: number;
  showSuppressed?: boolean;
} = {}) {
  const { sourceKey, category, limit = 50, offset = 0, showSuppressed = false } = options;
  
  const filters = [];
  if (sourceKey) filters.push(eq(newsItems.sourceKey, sourceKey));
  if (category) filters.push(eq(newsItems.primaryCategory, category));
  if (!showSuppressed) filters.push(eq(newsItems.visibilityStatus, "visible"));

  return await db
    .select({
      news_items: newsItems,
      paper_metrics: paperMetrics,
    })
    .from(newsItems)
    .leftJoin(paperMetrics, eq(newsItems.id, paperMetrics.newsItemId))
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(desc(newsItems.publishedAt), desc(newsItems.createdAt))
    .limit(limit)
    .offset(offset);
}

export async function upsertPaperMetrics(data: typeof paperMetrics.$inferInsert) {
  return await db
    .insert(paperMetrics)
    .values(data)
    .onConflictDoUpdate({
      target: paperMetrics.newsItemId,
      set: {
        ...data,
        lastEnrichedAt: new Date(),
      },
    })
    .returning();
}

export async function getSourceStats() {
  return await db
    .select({
      sourceKey: newsItems.sourceKey,
      sourceName: newsItems.sourceName,
      count: sql<number>`count(*)`,
    })
    .from(newsItems)
    .where(eq(newsItems.visibilityStatus, "visible"))
    .groupBy(newsItems.sourceKey, newsItems.sourceName);
}

export async function getCategoryStats() {
  return await db
    .select({
      category: newsItems.primaryCategory,
      count: sql<number>`count(*)`,
    })
    .from(newsItems)
    .where(and(
      eq(newsItems.visibilityStatus, "visible"),
      sql`${newsItems.primaryCategory} IS NOT NULL`
    ))
    .groupBy(newsItems.primaryCategory);
}
