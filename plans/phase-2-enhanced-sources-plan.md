# Phase 2 Enhanced Sources Plan

## Goal

Expand the phase 1 feed into a broader and smarter product by adding social discovery, paper enrichment, ranking, and search without replacing the current Next.js + SQLite architecture.

Phase 2 should deliver:

- Hugging Face Daily Papers coverage for curated paper discovery
- Semantic Scholar citation context for paper items
- Optional TwitterAPI.io support for curated accounts and keyword searches
- Gemini-based relevance scoring and category tagging
- Search across the stored feed
- A cleaner default feed that surfaces higher-signal items first

## Current Baseline

The current repo already has most of the phase 1 foundation in place:

- `src/server/sources/registry.ts` wires OpenAI, DeepMind, Anthropic, and arXiv into one ingestion loop.
- `src/server/ingestion/run-source.ts` normalizes, deduplicates, summarizes, and persists items into SQLite.
- `src/server/db/schema.ts` and `src/server/db/queries.ts` already support `news_items`, `source_cursors`, and `ingestion_runs`.
- `src/app/page.tsx` renders the feed with source filters and summary text.
- `src/server/ai/summarize.ts` already uses a Gemini-first provider flow with a fallback path that can be reused for classification.

Phase 2 should build on that foundation instead of introducing a new backend service.

One important gap to address first:

- The current pipeline checks `titleHash` in application code, but `upsertNewsItem()` only conflicts on `canonical_url_hash`.
- That means new phase 2 sources, especially Hugging Face papers, can create more exact duplicates unless the merge path becomes explicit.

## Phase 2 Scope

Directly in scope for this phase:

- Hugging Face Daily Papers integration
- Semantic Scholar enrichment for paper items
- TwitterAPI.io integration for curated accounts and keywords
- Gemini relevance scoring
- Category tagging using the product document taxonomy
- Full-text search in the web app
- Small feed UI changes needed to expose the new capabilities

Also in scope as enabling work:

- Hardening exact dedupe for overlapping paper sources
- Extending cursor storage for API-backed sources
- Backfill scripts for existing items so phase 2 works on old and new data

## Non-Goals for Phase 2

- Embedding-based near-duplicate detection
- Daily or weekly digest generation
- Deployment changes with Nginx or `pm2`
- A separate queue worker system
- Real-time streaming ingestion
- Tweet topic clustering beyond basic thread awareness
- Moving off SQLite

## Working Assumptions

- The current phase 1 feed remains the main UI surface.
- The app stays server-rendered with Next.js App Router.
- SQLite remains the primary store and is sufficient for this phase.
- Search should work without an external search engine.
- Twitter remains optional and feature-flagged by environment variables.
- Low-signal items should be retained in the database for tuning, not deleted.
- The 6-hour scheduler remains the default orchestration cadence.

## Confirmed Decisions

- Use TwitterAPI.io, not the official X API, for phase 2 social ingestion.
- Treat Semantic Scholar as an enricher for paper items, not a standalone feed source.
- Keep Hugging Face Daily Papers in the ingestion layer, but route it through stronger paper identity rules so it does not flood the feed with paper duplicates.
- Run relevance scoring and category tagging in a single Gemini classification step to minimize cost and operational complexity.
- Use SQLite FTS5 for search instead of adding Algolia, Meilisearch, or PostgreSQL.

## Primary Touch Points

These are the files and areas most likely to change during implementation:

- `src/server/sources/types.ts`
- `src/server/sources/registry.ts`
- `src/server/ingestion/run-source.ts`
- `src/server/ingestion/run-all-sources.ts`
- `src/server/db/schema.ts`
- `src/server/db/queries.ts`
- `src/server/ai/summarize.ts`
- `src/app/page.tsx`
- `.env.example`

New modules are likely needed under:

- `src/server/sources/`
- `src/server/ai/`
- `src/server/db/`
- `src/server/enrichment/`
- `src/server/scripts/`

## Recommended Technical Decisions

### Extend the normalized source contract

The current `NormalizedSourceItem` shape is good enough for phase 1, but phase 2 needs stronger cross-source identity and more source kinds.

Recommended additions:

- Expand `sourceType` and `Source.kind` to support `api` and `social`.
- Add optional `entityType` with values such as `article`, `paper`, and `tweet`.
- Add optional `entityKey` for stable identity across sources.
- Keep provider-specific details in `metadataJson` unless they must be queryable in SQL.

Suggested normalized shape extension:

```ts
type NormalizedSourceItem = {
  sourceKey: string
  sourceType: "rss" | "arxiv" | "page" | "api" | "social"
  sourceName: string
  externalId: string
  title: string
  url: string
  publishedAt: Date | null
  excerpt: string | null
  rawContent: string | null
  authors: string[]
  metadata: Record<string, unknown>
  entityType?: "article" | "paper" | "tweet"
  entityKey?: string | null
}
```

### Add a post-persist enrichment stage

Phase 1 already summarizes items after persistence. Phase 2 should keep that pattern and add a second stage for classification and paper enrichment.

Recommended pipeline order:

1. Fetch source items.
2. Normalize and identify the item.
3. Merge or upsert into `news_items`.
4. Run summarization if the summary input changed.
5. Run classification if the classification input changed.
6. Run paper enrichers only for paper-like items.

This keeps source adapters simple and avoids blocking the entire ingest path on paper-specific APIs.

### Preserve existing architecture shape

Do not split phase 2 into a new backend service. The current monolithic server model is still appropriate.

Recommended structure:

```text
src/
  app/
    page.tsx
    SearchControls.tsx
    CategoryChips.tsx
  server/
    ai/
      summarize.ts
      classify-item.ts
    db/
      schema.ts
      queries.ts
      search.ts
    enrichment/
      semantic-scholar.ts
      run-paper-enrichments.ts
    ingestion/
      run-source.ts
      resolve-entity.ts
      merge-metadata.ts
    scripts/
      backfill-classification.ts
      rebuild-search-index.ts
    sources/
      registry.ts
      huggingface-papers.ts
      twitterapi.ts
      twitter-config.ts
      types.ts
```

## Data Model Changes

### `news_items` additions

Add the following queryable fields to `news_items`:

- `entity_type` - nullable text, values like `article`, `paper`, `tweet`
- `entity_key` - nullable text, stable ID like `arxiv:2501.01234` or `tweet:1234567890`
- `primary_category` - nullable text, one of `architecture`, `benchmark`, `lab-update`, `misc`
- `relevance_score` - nullable integer, `0` through `10`
- `visibility_status` - non-null text, default `visible`, values `visible` or `suppressed`
- `classification_input_hash` - nullable text, lets us skip unnecessary reclassification
- `last_classified_at` - nullable timestamp

Indexes:

- index on `entity_key`
- index on `primary_category`
- index on `relevance_score`
- index on `(visibility_status, published_at desc)` for the default feed path

Notes:

- Keep `metadata_json` for provider-specific details such as tweet metrics, Hugging Face links, and alternate URLs.
- If partial unique indexes are awkward in Drizzle for `entity_key`, enforce uniqueness in app logic first and add a raw SQL migration if needed.

### `source_cursors` additions

Add one flexible field:

- `state_json` - nullable text for provider-specific cursor state

This lets Twitter store query checkpoints and lets future API sources store pagination or cursor tokens without widening the table again.

### `paper_metrics`

Add a small paper-specific table rather than bloating `news_items` with citation columns that only apply to some items.

Recommended columns:

- `news_item_id`
- `semantic_scholar_paper_id`
- `arxiv_id`
- `citation_count`
- `influential_citation_count`
- `venue`
- `year`
- `external_ids_json`
- `authors_json`
- `last_enriched_at`

This table should be keyed by `news_item_id` and updated independently from source ingestion.

### `news_items_fts`

Create a SQLite FTS5 virtual table for search.

Recommended indexed fields:

- `title`
- `summary`
- `excerpt`
- `raw_content`
- `authors_json`
- `source_name`
- `primary_category`

Implementation note:

- Manage this with a raw SQL migration and a small sync helper in `src/server/db/search.ts`.
- If FTS5 is unavailable on the target SQLite build, keep the search interface stable and fall back to a simpler `LIKE` query temporarily.

## Exact Duplicate Rules for Phase 2

Phase 2 should harden exact duplicate handling before adding new overlapping sources.

Recommended identity order:

1. `entityKey` when present
2. `canonicalUrlHash`
3. exact `titleHash` for compatible item types only
4. otherwise treat as a new row

Compatibility rules:

- `paper` can merge with `paper`
- `article` can merge with `article`
- `tweet` should never merge by title hash alone

Merge rules:

- If a Hugging Face paper matches an existing arXiv paper by `entityKey`, update the existing item and merge Hugging Face-specific metadata into `metadataJson`.
- If a new source provides a stronger canonical identity, prefer the stronger canonical URL but preserve alternate links in `metadataJson`.
- Do not attempt fuzzy or embedding-based duplicate clustering in this phase.

## Source Strategy

### Hugging Face Daily Papers

Purpose:

- Add curated paper discovery.
- Capture model, dataset, code, and implementation links.
- Improve the value of paper cards without waiting for phase 3.

Recommended approach:

- Add `src/server/sources/huggingface-papers.ts`.
- Fetch the daily papers list and per-paper detail data when needed.
- Extract `arxivId` when available and set `entityType = "paper"`.
- Use `entityKey = "arxiv:<id>"` when an arXiv ID exists, otherwise fall back to `hf:<paperId>`.
- Store Hugging Face metadata inside `metadataJson.huggingFace`.

Important behavior:

- If the paper already exists from arXiv, enrich the existing row instead of creating a visible duplicate.
- If Hugging Face finds the paper first, create the row and let a later arXiv run enrich it.

Polling guidance:

- The global scheduler can still run every 6 hours.
- Cap each Hugging Face run to recent entries only; there is no need to backscroll aggressively in the regular cron path.

### Semantic Scholar

Purpose:

- Add citation context for papers already in the feed.
- Improve the quality of paper cards and future ranking signals.

Recommended approach:

- Add `src/server/enrichment/semantic-scholar.ts`.
- Only target rows where `entityType = "paper"` and an arXiv ID or paper identifier is available.
- Fetch a focused set of fields from the Graph API: paper ID, citation count, influential citation count, venue, year, authors, and external IDs.
- Persist results in `paper_metrics`.

Refresh policy:

- Enrich new papers soon after insert.
- Re-enrich older papers on a slower cadence, such as every 7 days.
- Do not let Semantic Scholar errors fail the source ingestion run.

### TwitterAPI.io

Purpose:

- Add faster-moving social discovery without trying to ingest the entire X firehose.
- Capture announcements, paper links, and commentary from a curated AI account list and keyword list.

Recommended approach:

- Add `src/server/sources/twitterapi.ts`.
- Add `src/server/sources/twitter-config.ts` for curated accounts and keyword queries.
- Keep Twitter behind an env gate so the app works cleanly without credentials.

Query strategy:

- Pull a small number of recent posts from selected accounts.
- Run a small number of keyword searches for terms like `AI`, `LLM`, `NeurIPS`, `ICML`, `benchmark`, and `new paper`.
- Exclude retweets and replies by default.
- Only include quote tweets if they add meaningful text or link to a tracked source.

Normalization guidance:

- Set `entityType = "tweet"`.
- Set `entityKey = "tweet:<tweetId>"`.
- Use the tweet permalink as the canonical URL.
- Store author handle, conversation ID, matched query, engagement metrics, and outbound URLs in `metadataJson.twitter`.

Cost and noise controls:

- Cap ingested tweets per run.
- Prefer account timelines over broad keyword search when possible.
- Use classification-driven suppression so low-value tweets do not dominate the feed.

## Relevance Scoring and Category Tagging

### Classification design

Add a new AI module at `src/server/ai/classify-item.ts` that reuses the same provider pattern as `src/server/ai/summarize.ts`.

One model call should return both:

- `relevanceScore` from `0` to `10`
- `primaryCategory` from `architecture`, `benchmark`, `lab-update`, `misc`

Recommended response shape:

```json
{
  "relevanceScore": 7,
  "primaryCategory": "architecture"
}
```

### Classification rules

- Build the classification input from title, excerpt, raw content, and source metadata.
- Use `classification_input_hash` so unchanged items do not trigger a second classification call.
- Keep prompts strict and JSON-only.
- Use low temperature and deterministic parsing.

### Visibility rules

- Start with a default threshold of `6`.
- Derive `visibilityStatus` in application code, not from the model.
- Persist suppressed items so the threshold can be tuned later.
- The main feed should query only `visibility_status = "visible"`.
- Admin or debugging scripts can still inspect suppressed rows directly in the database.

### Category behavior

- Show category chips in the UI.
- Store only one primary category in phase 2.
- Keep multi-label or hierarchical taxonomies out of scope for now.

## Search Functionality

### Search design

Search should be part of the main feed experience rather than a separate system.

Recommended behavior:

- Add a search input to the homepage header.
- Support `q`, `source`, and `category` as query params.
- Query SQLite FTS5 for ranked matches.
- Filter out suppressed items by default.

### Search ranking

Recommended ranking order:

1. FTS rank or BM25 score
2. `relevance_score` desc
3. `published_at` desc

This keeps search results useful even when older items have strong text matches.

### Search index sync

Add a small sync layer in `src/server/db/search.ts`.

Responsibilities:

- Insert or update FTS rows whenever a `news_items` row changes in searchable fields.
- Rebuild the full index with a backfill script when the schema changes.
- Keep the search implementation separate from generic DB queries so the homepage does not become overloaded with raw SQL.

## UI Scope

### Homepage updates

The existing homepage is still the right place to expose phase 2 functionality.

Add:

- A search field in the header
- Category filter chips next to or beneath source filters
- Small metadata additions on cards where useful, such as citation count for papers or author handle for tweets
- Empty states for no matches and no visible results

### Display rules by content type

- Paper items can optionally show citation counts, venue, or a small Hugging Face badge when available.
- Tweet items should show author handle and keep the card copy short.
- Blog and announcement items should continue to look similar to phase 1 cards.

### UX guardrails

- Do not let the page become a dashboard.
- Keep the editorial reading experience from phase 1.
- Keep category and source filters URL-driven so search remains shareable.

## Environment and Config Additions

Recommended additions to `.env.example`:

- `TWITTERAPI_IO_API_KEY=`
- `TWITTER_ENABLED=false`
- `RELEVANCE_THRESHOLD=6`
- `SEMANTIC_SCHOLAR_API_KEY=` optional

Recommended config files:

- `src/server/sources/twitter-config.ts` for curated account handles and keyword queries
- a small shared constants file for category names and relevance defaults

## Suggested Scripts

Recommended additions to `package.json` scripts:

- `ingest:source` for running one source in isolation during development
- `backfill:classify` for classifying existing rows
- `backfill:paper-metrics` for Semantic Scholar enrichment backfills
- `search:rebuild` for rebuilding the FTS index

Use `bun` and `tsx` for these scripts to match the repo conventions.

## Detailed Execution Order

### Step 1: Harden the core pipeline for phase 2

- Extend `src/server/sources/types.ts` with the new source and entity fields.
- Add `state_json` to `source_cursors`.
- Add the new classification fields to `news_items`.
- Add `paper_metrics` and the FTS table migration.
- Refactor `src/server/ingestion/run-source.ts` so exact duplicate handling is explicit instead of relying on `canonical_url_hash` conflict behavior alone.

Deliverable:

- Phase 1 sources still ingest successfully, and the schema is ready for phase 2 data.

### Step 2: Add classification and feed visibility

- Create `src/server/ai/classify-item.ts`.
- Reuse the existing provider failover pattern from `src/server/ai/summarize.ts`.
- Update `run-source.ts` so new or changed items get a relevance score and primary category.
- Add `visibilityStatus` logic with a threshold-based default.
- Backfill existing phase 1 items so search and filters work on historical data.

Deliverable:

- Existing and new rows have classification metadata, and the feed can hide low-signal items by default.

### Step 3: Add Hugging Face Daily Papers

- Implement `src/server/sources/huggingface-papers.ts`.
- Extract stable paper identity and Hugging Face metadata.
- Merge or enrich existing paper rows when an arXiv match exists.
- Update the source registry and manual ingest flows.

Deliverable:

- Curated paper data is available in the feed without obvious duplicate paper entries.

### Step 4: Add Semantic Scholar enrichment

- Implement `src/server/enrichment/semantic-scholar.ts`.
- Add a small enrichment runner that can be called after paper inserts or via a backfill script.
- Persist citation metrics in `paper_metrics`.
- Expose the most useful fields in DB queries for optional UI display.

Deliverable:

- Paper items can surface citation context and other scholarly metadata.

### Step 5: Add TwitterAPI.io

- Implement `src/server/sources/twitterapi.ts`.
- Add curated account and keyword configuration.
- Gate the source behind env validation and safe defaults.
- Normalize tweets into the existing feed model and run them through summarization plus classification.
- Store engagement and author metadata without letting Twitter-specific fields leak into generic UI code.

Deliverable:

- The app can ingest a controlled set of AI tweets without breaking when the Twitter API key is absent.

### Step 6: Add search and query helpers

- Implement `src/server/db/search.ts` with FTS query helpers.
- Extend homepage data fetching to accept `q`, `source`, and `category` filters.
- Update DB query paths so the default feed uses `visibilityStatus` and sorted recency, while search uses ranked FTS queries.

Deliverable:

- Users can search stored news items and combine search with filters.

### Step 7: Update the homepage UI

- Add a search form to `src/app/page.tsx` or extract it into a colocated component.
- Add category chips and result-state messaging.
- Show small content-specific metadata for papers and tweets where it improves scanning.
- Keep the layout readable on mobile widths.

Deliverable:

- The homepage exposes all phase 2 features without losing the phase 1 reading experience.

### Step 8: Backfill, tune, and document

- Run classification backfills for old rows.
- Run a paper enrichment backfill for existing arXiv content.
- Tune Twitter account lists, keyword lists, and relevance threshold based on real output.
- Update `.env.example` and any setup notes.

Deliverable:

- Phase 2 works on both fresh installs and existing local databases.

## Testing Plan

### Unit tests

- entity key extraction for arXiv, Hugging Face, and Twitter items
- visibility threshold logic
- classification response parsing
- duplicate merge decision logic

### Parser and adapter fixture tests

- Hugging Face daily papers payload sample
- Hugging Face paper detail payload sample
- Semantic Scholar Graph API sample
- TwitterAPI.io account timeline sample
- TwitterAPI.io keyword search sample

### Database tests

- migrations add the new columns and tables cleanly
- `paper_metrics` upsert behavior
- FTS index sync on insert and update
- search query returns ranked results and respects visibility status

### Integration tests

- arXiv item followed by matching Hugging Face paper enriches one canonical row instead of creating an obvious duplicate
- changed item content triggers re-summary and re-classification
- missing Twitter credentials skip the Twitter source without failing the whole run
- Semantic Scholar failure does not fail the base ingest run

### UI smoke tests

- homepage search query returns expected results
- category and source filters combine correctly
- empty states render when no visible items match

## Acceptance Criteria

- The app can ingest phase 1 sources plus Hugging Face Daily Papers in one scheduled cycle.
- Paper items can be enriched with Semantic Scholar citation context when identifiers are available.
- Twitter ingestion is optional, env-gated, and does not break the app when disabled.
- New and existing items can be classified into one of the four phase 2 categories and assigned a relevance score.
- The default homepage feed hides suppressed items and remains filterable by source.
- Users can search persisted items by text and combine search with category and source filters.
- Exact overlapping paper sources do not create obvious duplicate feed cards.

## Risks and Mitigations

### Twitter source cost or instability

Risk:

- TwitterAPI.io may change pricing, response shapes, or quality.

Mitigation:

- Keep the source optional.
- Cap per-run fetch volume.
- Isolate Twitter parsing behind one adapter.

### Paper duplicate collisions

Risk:

- Hugging Face and arXiv can represent the same paper with different URLs and metadata.

Mitigation:

- Add `entityKey` and explicit merge rules.
- Merge exact paper matches before persistence finalization.

### LLM misclassification

Risk:

- Gemini may sometimes mis-score or mis-categorize noisy content, especially tweets.

Mitigation:

- Use a constrained taxonomy.
- Persist scores for tuning.
- Suppress based on threshold in code, not model text.

### Search migration complexity

Risk:

- FTS5 setup and sync logic can drift from the main table if handled carelessly.

Mitigation:

- Centralize sync logic in one helper.
- Add a rebuild script and integration tests.

### Semantic Scholar coverage gaps

Risk:

- Not every paper or identifier will resolve cleanly.

Mitigation:

- Treat enrichment as best effort.
- Keep the base paper item usable without citation metadata.

## Milestone View

### Milestone 1

- Schema supports classification, paper metrics, and search
- Duplicate handling is hardened for overlapping sources

### Milestone 2

- Classification and visibility are live on existing items
- Category filters can be wired into the UI

### Milestone 3

- Hugging Face Daily Papers and Semantic Scholar enrichment are live
- Paper cards can surface extra context

### Milestone 4

- TwitterAPI.io is live behind a feature flag
- Low-signal tweets are suppressed by default

### Milestone 5

- Search is live on the homepage
- Backfills and environment docs are complete

## Definition of Done for Phase 2

Phase 2 is complete when the app can ingest and rank a broader set of AI content, enrich papers with external context, suppress low-signal items, and let users search the resulting corpus from the main feed UI while staying within the current Next.js + SQLite deployment model.
