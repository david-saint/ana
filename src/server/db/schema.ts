import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const newsItems = sqliteTable(
  "news_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sourceKey: text("source_key").notNull(),
    sourceType: text("source_type").notNull(),
    sourceName: text("source_name").notNull(),
    externalId: text("external_id").notNull(),
    canonicalUrl: text("canonical_url").notNull(),
    canonicalUrlHash: text("canonical_url_hash").notNull(),
    title: text("title").notNull(),
    normalizedTitle: text("normalized_title").notNull(),
    titleHash: text("title_hash").notNull(),
    excerpt: text("excerpt"),
    rawContent: text("raw_content"),
    summary: text("summary"),
    summaryInputHash: text("summary_input_hash"),
    publishedAt: integer("published_at", { mode: "timestamp" }),
    authorsJson: text("authors_json"),
    metadataJson: text("metadata_json"),
    entityType: text("entity_type"), // article, paper, tweet
    entityKey: text("entity_key"), // arxiv:ID, tweet:ID, etc
    primaryCategory: text("primary_category"), // architecture, benchmark, lab-update, misc
    relevanceScore: integer("relevance_score"),
    visibilityStatus: text("visibility_status").notNull().default("visible"), // visible, suppressed
    classificationInputHash: text("classification_input_hash"),
    lastClassifiedAt: integer("last_classified_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    lastSummarizedAt: integer("last_summarized_at", { mode: "timestamp" }),
  },
  (table) => ({
    canonicalUrlHashIdx: uniqueIndex("canonical_url_hash_idx").on(table.canonicalUrlHash),
    titleHashIdx: index("title_hash_idx").on(table.titleHash),
    publishedAtIdx: index("published_at_idx").on(table.publishedAt),
    sourceKeyIdx: index("source_key_idx").on(table.sourceKey),
    entityKeyIdx: index("entity_key_idx").on(table.entityKey),
    primaryCategoryIdx: index("primary_category_idx").on(table.primaryCategory),
    relevanceScoreIdx: index("relevance_score_idx").on(table.relevanceScore),
    visibilityStatusIdx: index("visibility_status_idx").on(table.visibilityStatus, table.publishedAt),
  })
);

export const sourceCursors = sqliteTable("source_cursors", {
  sourceKey: text("source_key").primaryKey(),
  lastSuccessAt: integer("last_success_at", { mode: "timestamp" }),
  lastSeenPublishedAt: integer("last_seen_published_at", { mode: "timestamp" }),
  etag: text("etag"),
  lastModified: text("last_modified"),
  stateJson: text("state_json"),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

export const paperMetrics = sqliteTable(
  "paper_metrics",
  {
    newsItemId: integer("news_item_id")
      .primaryKey()
      .references(() => newsItems.id),
    semanticScholarPaperId: text("semantic_scholar_paper_id"),
    arxivId: text("arxiv_id"),
    citationCount: integer("citation_count"),
    influentialCitationCount: integer("influential_citation_count"),
    venue: text("venue"),
    year: integer("year"),
    externalIdsJson: text("external_ids_json"),
    authorsJson: text("authors_json"),
    lastEnrichedAt: integer("last_enriched_at", { mode: "timestamp" }),
  }
);

export const ingestionRuns = sqliteTable("ingestion_runs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sourceKey: text("source_key").notNull(),
  status: text("status").notNull(), // 'success', 'error', 'running'
  startedAt: integer("started_at", { mode: "timestamp" })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  finishedAt: integer("finished_at", { mode: "timestamp" }),
  seenCount: integer("seen_count").default(0),
  insertedCount: integer("inserted_count").default(0),
  updatedCount: integer("updated_count").default(0),
  skippedCount: integer("skipped_count").default(0),
  errorMessage: text("error_message"),
});
