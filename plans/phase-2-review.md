# Phase 2 Implementation Review

Thorough review of the implementation against [product-document.md](file:///Users/saint/clients/ai-news-aggregator/product-document.md) and [phase-2-enhanced-sources-plan.md](file:///Users/saint/clients/ai-news-aggregator/plans/phase-2-enhanced-sources-plan.md).

---

## Overall Verdict

The structural skeleton of Phase 2 is **fully in place** — all planned directories, files, scripts, schema changes, and source adapters exist. However, there are **several real bugs and gaps** that would cause issues in production. These range from a broken update path in the ingestion pipeline to missing keyword search in Twitter, to search results that ignore FTS ranking.

---

## ✅ What's Correctly Implemented

| Plan Requirement | Status | Files |
|---|---|---|
| Extended `NormalizedSourceItem` with `entityType`, `entityKey`, `api`, `social` | ✅ Exact match | [types.ts](file:///Users/saint/clients/ai-news-aggregator/src/server/sources/types.ts) |
| `Source.kind` expanded to `api` and `social` | ✅ | [types.ts](file:///Users/saint/clients/ai-news-aggregator/src/server/sources/types.ts) |
| `news_items` schema with all classification fields | ✅ All 7 new columns present | [schema.ts](file:///Users/saint/clients/ai-news-aggregator/src/server/db/schema.ts) |
| `paper_metrics` table | ✅ All columns match plan | [schema.ts](file:///Users/saint/clients/ai-news-aggregator/src/server/db/schema.ts) |
| `source_cursors.state_json` added | ✅ | [schema.ts](file:///Users/saint/clients/ai-news-aggregator/src/server/db/schema.ts) |
| All 4 recommended indexes | ✅ `entity_key`, `primary_category`, `relevance_score`, composite `(visibility_status, published_at)` | [schema.ts](file:///Users/saint/clients/ai-news-aggregator/src/server/db/schema.ts) |
| FTS5 virtual table with triggers | ✅ Insert/update/delete triggers, rebuild script | [search.ts](file:///Users/saint/clients/ai-news-aggregator/src/server/db/search.ts) |
| HF Daily Papers source with `entityKey = arxiv:<id>` | ✅ | [huggingface-papers.ts](file:///Users/saint/clients/ai-news-aggregator/src/server/sources/huggingface-papers.ts) |
| Twitter source, env-gated | ✅ `TWITTER_ENABLED && !!API_KEY` | [twitterapi.ts](file:///Users/saint/clients/ai-news-aggregator/src/server/sources/twitterapi.ts) |
| Semantic Scholar enrichment module | ✅ Fetches correct fields | [semantic-scholar.ts](file:///Users/saint/clients/ai-news-aggregator/src/server/enrichment/semantic-scholar.ts) |
| Entity-key-first identity resolution | ✅ `entityKey → urlHash → titleHash (if compatible)` | [run-source.ts](file:///Users/saint/clients/ai-news-aggregator/src/server/ingestion/run-source.ts#L80-L95) |
| Title-hash tweet exclusion | ✅ `isCompatibleType` blocks tweet merges | [run-source.ts](file:///Users/saint/clients/ai-news-aggregator/src/server/ingestion/run-source.ts#L22-L26) |
| Classification module with provider fallback | ✅ Same pattern as summarize | [classify-item.ts](file:///Users/saint/clients/ai-news-aggregator/src/server/ai/classify-item.ts) |
| Visibility threshold logic in app code | ✅ `>= RELEVANCE_THRESHOLD` → visible | [run-source.ts](file:///Users/saint/clients/ai-news-aggregator/src/server/ingestion/run-source.ts#L168) |
| `getNewsFeed` filters suppressed by default | ✅ | [queries.ts](file:///Users/saint/clients/ai-news-aggregator/src/server/db/queries.ts#L123) |
| Category chips + search field in UI | ✅ | [page.tsx](file:///Users/saint/clients/ai-news-aggregator/src/app/page.tsx) |
| `q`, `source`, `category` query params | ✅ URL-driven, shareable | [page.tsx](file:///Users/saint/clients/ai-news-aggregator/src/app/page.tsx#L38-L47) |
| `.env.example` with all Phase 2 vars | ✅ | [.env.example](file:///Users/saint/clients/ai-news-aggregator/.env.example) |
| `package.json` scripts for backfills | ✅ All 4 recommended scripts present | [package.json](file:///Users/saint/clients/ai-news-aggregator/package.json) |
| Tweet cards show author handle | ✅ | [page.tsx](file:///Users/saint/clients/ai-news-aggregator/src/app/page.tsx#L177-L181) |

---

## 🔴 Bugs / Broken Behavior

### 1. Update path uses `upsertNewsItem` with `id` field — won't work as intended

In [run-source.ts:106-119](file:///Users/saint/clients/ai-news-aggregator/src/server/ingestion/run-source.ts#L106-L119), when an existing item is found via `entityKey` or `titleHash` (not URL hash), the code calls `upsertNewsItem()` and passes `id: existing.id`. But `upsertNewsItem()` does `onConflictDoUpdate` on `canonical_url_hash` — **not on `id`**. If the new item has a *different URL* than the existing row (which is the whole point of merge-by-entityKey), this will **insert a duplicate row** instead of updating the existing one.

> [!CAUTION]
> This is the most serious bug. HF papers and arXiv papers sharing the same `entityKey` but different URLs will create duplicates — the exact scenario the plan was designed to prevent.

**Fix**: When updating an existing row found by entityKey or titleHash, use `updateNewsItem(existing.id, {...})` instead of `upsertNewsItem()`.

### 2. Search results lose FTS ranking

In [search.ts:70-91](file:///Users/saint/clients/ai-news-aggregator/src/server/db/search.ts#L70-L91), the FTS query gets ranked `id`s, but then the second query refetches by `IN (ids)` and sorts by `publishedAt`. The FTS `rank` score is **discarded** — results are just sorted chronologically. The plan specifies ranking should be: FTS rank → `relevance_score` → `published_at`.

**Fix**: The results should be re-ordered by the FTS rank (and then relevance score), or ideally the query should be done as a single JOIN.

### 3. `enrichAllUnenrichedPapers` re-enriches everything every time

In [run-paper-enrichments.ts:43-48](file:///Users/saint/clients/ai-news-aggregator/src/server/enrichment/run-paper-enrichments.ts#L43-L48), the query fetches **all** papers with `entityType = "paper"` regardless of whether they've already been enriched. The plan says only un-enriched or stale (>7 days) items should be targeted.

**Fix**: Join or subquery against `paper_metrics` to skip recently enriched items.

### 4. `classificationInputHash` not persisted on insert in `run-source.ts`

In the update branch, `classificationInputHash` is included in the upsert (line 114), but the classification step at line 161 checks `finalNewsItem.classificationInputHash !== classificationInputHash`. However, `upsertNewsItem()` does **not** include `classificationInputHash` in the `onConflictDoUpdate` set — so on conflict, the hash won't actually be persisted. This can cause unnecessary re-classification on every run for updated items.

---

## 🟡 Gaps / Missing Features

### 5. Twitter keyword search not implemented

The plan says to "run a small number of keyword searches" using the `twitterConfig.keywords` array. The [twitterapi.ts](file:///Users/saint/clients/ai-news-aggregator/src/server/sources/twitterapi.ts) only fetches account timelines. The `keywords` array in [twitter-config.ts](file:///Users/saint/clients/ai-news-aggregator/src/server/sources/twitter-config.ts#L14-L21) is defined but **never used**.

### 6. No per-run tweet cap

The plan specifies "cap ingested tweets per run" as a noise control. The `MAX_ITEMS_PER_RUN = 100` in `run-source.ts` applies globally but there's no Twitter-specific cap inside the adapter. If 10 accounts each return 50 tweets, that's 500 items before capping.

### 7. Paper enrichment not called after ingestion

The plan says "enrich new papers soon after insert." Currently, `runPaperEnrichment()` is only callable through the `backfill:paper-metrics` script. It's **not wired** into the ingestion pipeline in `run-source.ts` or `run-all-sources.ts`.

### 8. FTS setup not called at app startup or migration

[setupSearch()](file:///Users/saint/clients/ai-news-aggregator/src/server/db/search.ts#L5-L43) creates the FTS table and triggers, but it's only called by the `rebuild-search-index` script. It's **not** called during the app's migration/startup flow. If search hasn't been manually initialized, the `searchNewsItems()` function will crash on the missing `news_items_fts` table.

### 9. `env.ts` doesn't include Phase 2 env vars

[env.ts](file:///Users/saint/clients/ai-news-aggregator/src/lib/env.ts) validates only `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `DATABASE_URL`, and `NODE_ENV`. Phase 2 vars (`TWITTERAPI_IO_API_KEY`, `TWITTER_ENABLED`, `RELEVANCE_THRESHOLD`, `SEMANTIC_SCHOLAR_API_KEY`) are read directly from `process.env` in individual files, bypassing the Zod validation layer.

### 10. Metadata merge doesn't preserve existing metadata

When an HF paper merges with an existing arXiv paper, [run-source.ts:118](file:///Users/saint/clients/ai-news-aggregator/src/server/ingestion/run-source.ts#L118) writes `metadataJson: JSON.stringify(item.metadata)`, which **replaces** the arXiv metadata entirely. The plan says to "merge Hugging Face-specific metadata into `metadataJson`" — i.e., deep-merge `metadata.huggingFace` into the existing metadata object, not overwrite it.

### 11. No `ingest:source` script for single-source development

The plan recommends an `ingest:source` script for running one source in isolation. Only `ingest` (run-all) exists in `package.json`.

### 12. No paper citation display in UI

The plan says paper items "can optionally show citation counts, venue, or a small Hugging Face badge." The [page.tsx](file:///Users/saint/clients/ai-news-aggregator/src/app/page.tsx) only shows tweet handles as extra metadata — no paper-specific enrichment data is rendered.

---

## 🟢 Minor / Low-Priority Observations

| Item | Note |
|---|---|
| Product doc says accounts like `@AnthropicAI`, `@GoogleDeepMind`, `@OpenAI` | twitter-config.ts has `sama`, `karpathy`, etc. — different selections but arguably better curated for signal. |
| Plan says HF metadata should go under `metadataJson.huggingFace` | Currently goes flat under `metadata` with HF-specific keys. Not broken but less organized. |
| Category filter "All Categories" link resets everything | It goes to `/`, losing `source` and `q` params. Same for "All Sources". This is a UX inconsistency. |
| Product doc says "Gemini 3.1 Flash-Lite" | Code uses `gemini-3.1-flash-lite-preview` via OpenRouter and `gemini-2.0-flash` via Google direct. Pragmatic choice. |
| `run-all-sources.ts` uses `require.main === module` | Works with `tsx`, but may not work if the app ever switches to ESM-only. Low risk. |
| `url` construction in page.tsx uses `"http://localhost:3000"` dummy base | Works for getting search params, but fragile. `new URLSearchParams()` would be cleaner. |
| No tests exist | The plan has an extensive testing section. No test files are present. |

---

## Prioritized Fix Recommendations

| Priority | Issue | Impact |
|---|---|---|
| **P0** | #1 — Broken entity-key merge creates duplicates | Core dedup is broken for the main HF↔arXiv overlap scenario |
| **P0** | #8 — FTS table not created on startup | Search crashes without manual setup |
| **P1** | #2 — Search ranking discarded | Search results are unranked, poor UX |
| **P1** | #10 — Metadata overwrite on merge | Loses arXiv metadata when HF enriches an existing paper |
| **P1** | #3 — Enrichment re-processes everything | Wastes Semantic Scholar API quota |
| **P2** | #5 — Twitter keyword search missing | Reduced discovery surface |
| **P2** | #7 — Paper enrichment not in ingestion pipeline | Requires manual backfill script runs |
| **P2** | #9 — Phase 2 env vars not in Zod schema | Inconsistent validation, potential silent failures |
| **P3** | #4 — classificationInputHash not persisted on conflict | Causes unnecessary AI calls, wastes money |
| **P3** | #6, #11, #12 — Caps, scripts, UI polish | Nice-to-haves |
