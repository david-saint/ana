# Phase 1 Foundation Plan

## Goal

Implement the MVP defined in `implementation_plan.md` phase 1:

- Set up a Next.js project with a lightweight design system
- Ingest OpenAI, Anthropic, DeepMind, and arXiv items
- Store normalized items in SQLite
- Generate summaries with Gemini 3.1 Flash-Lite
- Render a feed UI with source filtering
- Deduplicate by canonical URL and normalized title hash
- Run ingestion every 6 hours with `node-cron`

This plan intentionally excludes phase 2 and phase 3 work such as Twitter, Hugging Face Daily Papers, Semantic Scholar, embeddings, search, relevance scoring, and deployment hardening.

## Working Assumptions

- The repo is currently greenfield aside from planning documents.
- The app should be simple to run locally and later on a single DigitalOcean VPS.
- The phase 1 goal is one reliable end-to-end ingestion and display pipeline, not broad source coverage.
- Community feed lists are useful for discovery, but the runtime app should depend only on validated sources or source-specific adapters we control.

## Confirmed Decisions

- Anthropic will use an official-site adapter in phase 1.
- Community-maintained Anthropic RSS mirrors are out of scope for phase 1.

## Recommended Technical Decisions

### App foundation

- Use Next.js App Router with TypeScript.
- Use a `src/` layout to keep app, server, and shared code cleanly separated.
- Keep the homepage server-rendered for the MVP.

### Database

- Use SQLite for persistence.
- Use `drizzle-orm` with `better-sqlite3` for typed schema and migrations.
- Keep schema and DB queries in dedicated server modules from the beginning.

### Fetching and parsing

- Use `rss-parser` for RSS feeds.
- Use `fast-xml-parser` for arXiv Atom responses.
- Use the built-in `fetch` runtime for remote requests.

### AI summarization

- Use `@google/genai` with Gemini 3.1 Flash-Lite.
- Require strict JSON output from the summarizer.
- Summarize only new or materially changed items.

### Scheduling

- Use `node-cron` in-process.
- Run every 6 hours on `0 */6 * * *`.
- Add overlap protection so one run cannot collide with another.

### Validation and safety

- Use `zod` for environment validation and parsing external responses where helpful.
- Canonicalize URLs before deduplication.
- Record ingestion runs for debugging and observability.

## Validated Source Strategy

### OpenAI

- Use `https://openai.com/news/rss.xml`.
- Do not use `https://openai.com/feed.xml?format=xml`; it is stale and currently returns 404.

### DeepMind

- Use `https://deepmind.com/blog/feed/basic`.
- Treat it as a standard RSS source adapter.

### Anthropic

- Use an official-site adapter that parses Anthropic's public news listing pages.
- Do not make phase 1 depend on a community-maintained RSS mirror.
- Keep adapter boundaries clean so Anthropic can be swapped to a first-party RSS endpoint later if Anthropic publishes a stable one.

### arXiv

- Use `http://export.arxiv.org/api/query`.
- Start with `cs.AI`, `cs.LG`, `cs.CL`, `cs.CV`, and `stat.ML`.
- Respect the documented rate limit of 1 request every 3 seconds.

## Non-Goals for Phase 1

- Twitter or TwitterAPI.io integration
- Hugging Face Daily Papers integration
- Semantic Scholar enrichment
- Search
- Category tagging beyond minimal source labels
- Near-duplicate clustering with embeddings
- Daily or weekly digests
- Deployment setup with Nginx or `pm2`

## Proposed Project Structure

```text
src/
  app/
    layout.tsx
    page.tsx
    globals.css
    api/
      health/route.ts
      ingest/route.ts
  components/
    feed-card.tsx
    feed-list.tsx
    source-filter.tsx
    page-shell.tsx
    empty-state.tsx
  server/
    ai/
      gemini.ts
      summarize-item.ts
    db/
      client.ts
      schema.ts
      queries.ts
      migrate.ts
    ingestion/
      run-all-sources.ts
      run-source.ts
      normalize-item.ts
      dedupe.ts
      canonicalize-url.ts
      hash.ts
    scheduler/
      cron.ts
    sources/
      types.ts
      registry.ts
      openai-rss.ts
      deepmind-rss.ts
      anthropic-news.ts
      arxiv.ts
  lib/
    env.ts
    date.ts
    text.ts
plans/
  phase-1-foundation-plan.md
```

## Core Data Model

### `news_items`

Primary store for everything shown in the feed.

- `id`
- `source_key`
- `source_type`
- `source_name`
- `external_id`
- `canonical_url`
- `canonical_url_hash`
- `title`
- `normalized_title`
- `title_hash`
- `excerpt`
- `raw_content`
- `summary`
- `summary_input_hash`
- `published_at`
- `authors_json`
- `metadata_json`
- `created_at`
- `updated_at`
- `last_summarized_at`

Indexes and constraints:

- unique index on `canonical_url_hash` when present
- non-unique index on `title_hash`
- index on `published_at desc`
- index on `source_key`

### `source_cursors`

Tracks per-source polling state.

- `source_key`
- `last_success_at`
- `last_seen_published_at`
- `etag`
- `last_modified`
- `updated_at`

### `ingestion_runs`

Operational logging for scheduler runs.

- `id`
- `source_key`
- `status`
- `started_at`
- `finished_at`
- `seen_count`
- `inserted_count`
- `updated_count`
- `skipped_count`
- `error_message`

## Normalized Source Contract

Every source adapter should return the same item shape before persistence:

```ts
type NormalizedSourceItem = {
  sourceKey: string
  sourceType: "rss" | "arxiv" | "page"
  sourceName: string
  externalId: string
  title: string
  url: string
  publishedAt: string | null
  excerpt: string | null
  rawContent: string | null
  authors: string[]
  metadata: Record<string, unknown>
}
```

This keeps source-specific parsing isolated and lets the core ingestion pipeline stay generic.

## Ingestion Pipeline Design

1. Source adapter fetches remote data.
2. Source adapter maps each entry to `NormalizedSourceItem`.
3. Shared normalizer canonicalizes URLs and normalizes titles.
4. Shared hashing logic computes URL and title hashes.
5. Dedupe layer decides whether the item is new, changed, or already seen.
6. Persistence layer upserts into SQLite.
7. Summarization runs only for inserted items or items with a changed `summary_input_hash`.
8. Run metrics are recorded in `ingestion_runs`.
9. Cursor metadata is updated on success.

Rules:

- Canonical URL hash is the first dedupe signal.
- Normalized title hash is the fallback dedupe signal.
- Source failures must not stop the rest of the cycle.
- Summarization failures should not block persistence.

## URL Canonicalization Rules

- Lowercase hostnames.
- Remove tracking query params such as `utm_*` where safe.
- Strip trailing slashes except for root URLs.
- Keep path and meaningful query params when they identify unique content.
- Normalize redirects only if the fetch layer already exposes the final destination.

## Title Normalization Rules

- Trim whitespace.
- Collapse repeated whitespace.
- Lowercase for hashing.
- Remove non-semantic punctuation only if it does not collapse clearly distinct titles.
- Keep the original title for display.

## Gemini Summarization Strategy

### Inputs by source

- Blog items: title + excerpt + any feed-provided description
- arXiv items: title + abstract

### Output requirements

- One concise summary for feed display
- No fabricated claims
- No unsupported benchmark comparisons
- JSON-only response to simplify parsing

Recommended response shape:

```json
{
  "summary": "string"
}
```

### Summarization rules

- Skip summarization if `summary_input_hash` has not changed.
- Keep summaries short enough for feed cards.
- Fall back to the source excerpt if summarization fails.
- Always link back to the original source in the UI.

## UI Scope

### Homepage

- Show a reverse-chronological feed of persisted items.
- Render source filter chips across the top.
- Show title, source badge, publish time, summary, and source link.
- Show a small last-updated indicator for ingestion freshness.

### Visual direction

- Editorial or newsroom style rather than generic dashboard.
- Strong typography and restrained color tokens.
- Dense enough for reading many items, but still airy and easy to scan.
- Mobile-safe from the start.

### MVP components

- `PageShell`
- `SourceFilter`
- `FeedList`
- `FeedCard`
- `EmptyState`

## Detailed Execution Order

### Step 1: Bootstrap the app

- Initialize Next.js App Router + TypeScript.
- Add `src/app/layout.tsx`, `src/app/page.tsx`, and `src/app/globals.css`.
- Create a simple design token system in CSS custom properties.
- Add environment parsing in `src/lib/env.ts`.

Deliverable:

- Local app boots with a placeholder feed page and validated env handling.

### Step 2: Set up the database

- Add Drizzle config and schema definitions.
- Create initial migration for `news_items`, `source_cursors`, and `ingestion_runs`.
- Create a DB client and query helpers.

Deliverable:

- A reproducible SQLite schema that can be migrated locally.

### Step 3: Build shared ingestion utilities

- Implement URL canonicalization.
- Implement title normalization.
- Implement hashing helpers.
- Implement dedupe decision logic.
- Implement run logging and cursor helpers.

Deliverable:

- Shared ingestion core ready for any source adapter.

### Step 4: Add the source registry

- Define typed source metadata in `src/server/sources/registry.ts`.
- Include `id`, `displayName`, `kind`, `enabled`, `pollingPolicy`, and adapter reference.
- Keep the registry small and explicit in phase 1.

Deliverable:

- A single source-of-truth list of enabled phase 1 sources.

### Step 5: Ship one vertical slice with OpenAI

- Implement OpenAI RSS adapter.
- Parse items into the normalized contract.
- Persist them to SQLite.
- Render them on the homepage before adding AI summaries.

Deliverable:

- One complete ingestion-to-UI loop working end to end.

### Step 6: Add Gemini summaries

- Implement Gemini client wrapper.
- Add a summarization prompt with strict JSON output.
- Summarize only inserted or changed items.
- Store summary text and `last_summarized_at`.

Deliverable:

- The feed displays AI-generated summaries for OpenAI items.

### Step 7: Add DeepMind and Anthropic

- DeepMind uses the RSS path and should be low-friction.
- Anthropic uses the chosen official-site page adapter that maps official news items to the shared contract.
- Reuse the same upsert and summarization path.

Deliverable:

- All three lab news sources populate the same feed.

### Step 8: Add arXiv

- Implement arXiv query builder.
- Add category filtering and cursor-based date windows.
- Parse Atom entries and persist them using the same pipeline.
- Enforce the 3-second rate-limit delay for multi-request flows.

Deliverable:

- Research papers appear in the unified feed alongside lab posts.

### Step 9: Add feed filtering and polish the homepage

- Implement source filter chips.
- Add empty states and loading fallbacks.
- Surface last updated timestamps.
- Make sure the layout is readable on mobile widths.

Deliverable:

- A usable MVP feed interface.

### Step 10: Add the scheduler and manual trigger path

- Implement `node-cron` runner at `0 */6 * * *`.
- Add overlap lock protection.
- Add a small manual ingest route or local script for testing.
- Log every run to `ingestion_runs`.

Deliverable:

- Automated refresh every 6 hours plus a safe manual path.

## Testing Plan

### Unit tests

- URL canonicalization
- Title normalization
- Hash generation
- dedupe decision logic

### Parser fixture tests

- OpenAI RSS sample
- DeepMind RSS sample
- Anthropic page parsing sample
- arXiv Atom XML sample

### Integration tests

- Upsert behavior in SQLite
- Duplicate re-ingestion does not create new rows
- Changed source content updates rows and triggers re-summarization

### AI tests

- Mock Gemini responses
- Validate strict JSON parsing
- Confirm fallback to excerpts on errors

### UI smoke tests

- Homepage renders seeded items
- Source filters narrow the feed correctly

## Acceptance Criteria

- A fresh local setup can migrate the DB and run one ingestion pass successfully.
- OpenAI, DeepMind, Anthropic, and arXiv items can all be normalized into the same store.
- Re-running ingestion does not create duplicates for the same canonical URL or exact normalized title.
- New or changed items receive summaries, while unchanged items skip summarization.
- The homepage shows a unified feed with source filters and original links.
- The scheduler runs every 6 hours, avoids overlap, and records run status.

## Risks and Mitigations

### Anthropic source stability

Risk:

- Anthropic is the least straightforward source in phase 1 because a stable first-party RSS endpoint was not validated.

Mitigation:

- Keep Anthropic behind an isolated adapter.
- Use official page parsing in phase 1.
- If Anthropic later publishes a stable first-party RSS endpoint, swap adapters without changing the core ingestion pipeline.

### Feed changes or schema drift

Risk:

- Feed formats or page structures can change.

Mitigation:

- Keep adapter tests fixture-driven.
- Fail one source without taking down the whole cycle.

### Summary quality and hallucination

Risk:

- Gemini could overstate claims.

Mitigation:

- Summarize only from source-provided text.
- Use constrained prompts and short outputs.
- Always link to the original source.

### Duplicate news across sources

Risk:

- A single announcement may appear in multiple places.

Mitigation:

- Use canonical URL hashing first and normalized title hashing second in phase 1.
- Defer embedding-based near-duplicate clustering to phase 3.

## Suggested Package List

Core runtime:

- `next`
- `react`
- `react-dom`
- `better-sqlite3`
- `drizzle-orm`
- `rss-parser`
- `fast-xml-parser`
- `@google/genai`
- `node-cron`
- `zod`

Dev dependencies:

- `typescript`
- `drizzle-kit`
- `eslint`
- testing stack of choice

## Milestone View

### Milestone 1

- App boots
- DB migrates
- Placeholder homepage renders

### Milestone 2

- OpenAI ingestion persists real items
- Homepage renders real content

### Milestone 3

- Gemini summaries appear
- Deduplication works reliably

### Milestone 4

- DeepMind, Anthropic, and arXiv are wired in
- Source filters work

### Milestone 5

- Scheduler runs every 6 hours
- Run logging and basic operational visibility are in place

## Definition of Done for Phase 1

Phase 1 is complete when the app can automatically ingest from the selected lab and paper sources, persist unique items in SQLite, summarize them with Gemini, and render a filterable feed UI that remains stable across repeat ingestion runs.
