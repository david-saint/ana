import { db } from "./client";
import { sql, eq, and, desc } from "drizzle-orm";
import { newsItems, paperMetrics } from "./schema";

export async function setupSearch() {
  await db.run(sql`
    CREATE VIRTUAL TABLE IF NOT EXISTS news_items_fts USING fts5(
      id UNINDEXED,
      title,
      summary,
      excerpt,
      raw_content,
      authors_json,
      source_name,
      primary_category,
      content='news_items',
      content_rowid='id'
    );
  `);

  await db.run(sql`
    CREATE TRIGGER IF NOT EXISTS news_items_ai AFTER INSERT ON news_items BEGIN
      INSERT INTO news_items_fts(id, title, summary, excerpt, raw_content, authors_json, source_name, primary_category)
      VALUES (new.id, new.title, new.summary, new.excerpt, new.raw_content, new.authors_json, new.source_name, new.primary_category);
    END;
  `);

  await db.run(sql`
    CREATE TRIGGER IF NOT EXISTS news_items_ad AFTER DELETE ON news_items BEGIN
      INSERT INTO news_items_fts(news_items_fts, id, title, summary, excerpt, raw_content, authors_json, source_name, primary_category)
      VALUES('delete', old.id, old.title, old.summary, old.excerpt, old.raw_content, old.authors_json, old.source_name, old.primary_category);
    END;
  `);

  await db.run(sql`
    CREATE TRIGGER IF NOT EXISTS news_items_au AFTER UPDATE ON news_items BEGIN
      INSERT INTO news_items_fts(news_items_fts, id, title, summary, excerpt, raw_content, authors_json, source_name, primary_category)
      VALUES('delete', old.id, old.title, old.summary, old.excerpt, old.raw_content, old.authors_json, old.source_name, old.primary_category);
      INSERT INTO news_items_fts(id, title, summary, excerpt, raw_content, authors_json, source_name, primary_category)
      VALUES (new.id, new.title, new.summary, new.excerpt, new.raw_content, new.authors_json, new.source_name, new.primary_category);
    END;
  `);
}

export async function rebuildSearchIndex() {
  await db.run(sql`DROP TABLE IF EXISTS news_items_fts;`);
  await setupSearch();
  await db.run(sql`
    INSERT INTO news_items_fts(id, title, summary, excerpt, raw_content, authors_json, source_name, primary_category)
    SELECT id, title, summary, excerpt, raw_content, authors_json, source_name, primary_category FROM news_items;
  `);
}

export async function searchNewsItems(query: string, options: { 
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

  const whereClause = filters.length > 0 ? and(...filters) : undefined;

  // Search using FTS5 match and join back to newsItems to preserve rank
  const results = await db
    .select({
      news_item: newsItems,
      paper_metrics: paperMetrics,
      rank: sql<number>`rank`,
    })
    .from(sql`news_items_fts`)
    .innerJoin(newsItems, eq(sql`news_items_fts.id`, newsItems.id))
    .leftJoin(paperMetrics, eq(newsItems.id, paperMetrics.newsItemId))
    .where(and(
      sql`news_items_fts MATCH ${query}`,
      whereClause
    ))
    .orderBy(sql`rank`, desc(newsItems.relevanceScore), desc(newsItems.publishedAt))
    .limit(limit)
    .offset(offset);

  return results;
}
