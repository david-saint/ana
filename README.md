# AI News Aggregator

A beautifully designed, automated aggregator for top-tier AI research, announcements, and news. Built with Next.js 15, Drizzle ORM, SQLite, and powered by Gemini for intelligent summarization and classification.

## Features

- **Automated Ingestion**: Scrapes and ingests from leading AI labs (OpenAI, DeepMind, Anthropic), academic sources (Arxiv, Hugging Face Papers), and Twitter.
- **Smart Classification**: Uses Google's Gemini / OpenRouter to categorize, rank, and summarize content automatically.
- **Full-Text Search**: Built-in fast SQLite-based full-text search across all ingested content.
- **Paper Metrics**: Automatically backfills paper citations and venues via Semantic Scholar.
- **Modern UI**: Clean, animated, and fast frontend using Next.js 15 App Router and React Server Components.

## Prerequisites

- [Bun](https://bun.sh/) (Package manager)
- Node.js >= 20

## Setup & Installation

1. **Install Dependencies**

   ```bash
   bun install
   ```

2. **Environment Variables**

   Copy the example environment file and fill in your keys:

   ```bash
   cp .env.example .env
   ```

   **Required keys**:
   - `GEMINI_API_KEY` (or `OPENROUTER_API_KEY`) for classification/summarization.
   
   **Optional keys**:
   - `TWITTERAPI_IO_API_KEY` and `TWITTER_ENABLED=true` (for Twitter ingestion).
   - `SEMANTIC_SCHOLAR_API_KEY` (for enriching paper metrics).
   - `DATABASE_URL` (Defaults to `sqlite.db` locally).

3. **Database Setup**

   Initialize the SQLite database and run migrations:

   ```bash
   bun run db:generate
   bun run db:migrate
   ```

## Running the Application

Start the Next.js development server:

```bash
bun run dev
```

Visit `http://localhost:3000` to see the aggregator in action.

## Data Ingestion & Cron Jobs

The project includes several ingestion scripts that fetch new content, categorize it, and save it to the database.

### Run All Sources

To fetch the latest data from *all* enabled sources:

```bash
bun run ingest
```

### Run a Single Source

If you only want to ingest from a specific source (e.g., `openai`, `deepmind`, `arxiv`, `anthropic`, `huggingface-papers`, `twitter`), run:

```bash
bun run ingest:source <source-id>
```

*(Example: `bun run ingest:source arxiv`)*

### Backfill & Maintenance Scripts

- **Classify older items**: Reruns classification on items that missed it.
  ```bash
  bun run backfill:classify
  ```
- **Fetch Paper Metrics**: Pulls citation counts and venues for academic papers.
  ```bash
  bun run backfill:paper-metrics
  ```
- **Rebuild Search Index**: Regenerates the SQLite FTS5 search index.
  ```bash
  bun run search:rebuild
  ```

## Tech Stack

- **Framework**: [Next.js 15](https://nextjs.org/) (App Router, React 18)
- **Database**: [SQLite](https://sqlite.org/) via `better-sqlite3`
- **ORM**: [Drizzle ORM](https://orm.drizzle.team/)
- **AI/LLM**: `@google/generative-ai` (Gemini API)
- **Scraping**: `cheerio`, `rss-parser`
- **Package Manager**: Bun
