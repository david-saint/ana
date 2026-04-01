# AI News Aggregator — Research & Implementation Plan

## Overview

Build a web application that aggregates AI news from Twitter/X, AI lab blogs, arXiv papers, and other sources, then displays them in a polished UI with AI-generated summaries via Google GenAI (Gemini).

---

## Part 1: Data Sources — Deep Dive

### 1. Twitter / X

This is the **highest-friction** source. X has progressively locked down API access since 2023.

#### Official X API v2

| Tier | Cost | Read Limit | Search History |
|------|------|-----------|----------------|
| Free | $0 | ~100 reads/mo (app-level) — useless | N/A |
| Basic | $200/mo | 10–15K tweets/mo | 7 days |
| Pro | $5,000/mo | 1M tweets/mo | Full archive |
| Pay-per-use (new, Feb 2026) | ~$0.005/read | 2M reads/mo cap | Varies |

> [!CAUTION]
> The Free tier is effectively **write-only** — it cannot meaningfully read tweets. You need at minimum the **Basic tier ($200/mo)** or the new **pay-per-use** model (~$0.005/read) to pull tweet data.

#### Third-Party Alternatives (cheaper, but with caveats)

| Service | Price | Notes |
|---------|-------|-------|
| **TwitterAPI.io** | ~$0.15/1K tweets | Drop-in replacement, no dev account needed |
| **Apify** | ~$0.50/1K tweets | Cloud scraping platform, pre-built "Actors" |
| **xAPIs** | Varies | Twitter API proxy, reduced cost |
| **Data365** | Pay-per-use | Multi-platform unified API |

> [!WARNING]
> Third-party services **violate X's Terms of Service**. They could be shut down at any time. They also carry legal risk. Use at your own discretion.

#### Scraping (self-hosted)

- **`agent-twitter-client` (ElizaOS)**: Free read-only scraping using account credentials. Works as of early 2025 but fragile.
- **Selenium/Playwright + undetected-chromedriver**: Simulate human browsing. Requires rotating proxies and careful rate management.
- **Nitter RSS**: Effectively dead since Jan 2024. X shut down the underlying API. Some instances linger but are unreliable and require session tokens.

> [!IMPORTANT]
> **Decision**: Using **TwitterAPI.io** (~$0.15/1K tweets). Cheapest viable option, no dev account needed. At ~200 tweets/day fetched every 6 hours, that's ~6K tweets/month ≈ **< $1/month**.

#### Practical Strategy for Twitter

Rather than trying to ingest the firehose, target specific accounts and hashtags:
- **Accounts**: @GoogleDeepMind, @AnthropicAI, @OpenAI, @_jasonwei, @kaborenbleh, @ylecun, @iaborenbleh, etc.
- **Keywords/hashtags**: #AI, #LLM, #NeurIPS, #ICML, #transformer, #benchmark, "new paper", "state of the art"
- Use the **Search API** with curated queries, not the streaming API, to stay within rate limits.

---

### 2. AI Lab Blogs (RSS Feeds) ✅ Easy & Free

All three target labs provide official RSS feeds — this is the **easiest** source.

| Lab | RSS Feed URL | Notes |
|-----|-------------|-------|
| **OpenAI** | `https://openai.com/blog/rss` or `https://openai.com/feed.xml` | Official, reliable |
| **Anthropic** | Check `https://www.anthropic.com/news/rss` | Official feed available |
| **DeepMind** | Google DeepMind News Blog RSS | Official, also community-maintained mirrors |

**Implementation**: Use a standard RSS parser (e.g., `feedparser` in Python, `rss-parser` in Node.js). Poll every 15–60 minutes. Parse title, description, link, date. Simple and free.

**Additional labs to consider**: Meta AI (FAIR), Mistral, Stability AI, Cohere, xAI.

---

### 3. arXiv Papers ✅ Free, No API Key

The arXiv API is **completely free** with no API key required.

- **Base URL**: `http://export.arxiv.org/api/query`
- **Rate limit**: 1 request per 3 seconds (honor this)
- **Max results**: 100 per request, paginate with `start` parameter
- **Response**: Atom 1.0 XML
- **Key categories**: `cs.AI`, `cs.LG`, `cs.CL`, `cs.CV`, `stat.ML`
- **Date filtering**: `submittedDate:[YYYYMMDDTTTT+TO+YYYYMMDDTTTT]`

**Python wrapper**: `arxiv` package (`pip install arxiv`) simplifies query construction.

**Strategy**: Daily polling for new papers in key categories. Use keyword filtering in queries to focus on architecture changes, benchmarks, etc.

---

### 4. Hugging Face Daily Papers ✅ Free API

HF hosts a curated daily papers feed at `hf.co/papers`.

- **API**: `https://huggingface.co/api/papers/{PAPER_ID}` — returns structured metadata
- **Daily papers endpoint**: Available, returns curated papers with linked models, datasets, and code
- **No rate limit / API key documented** for basic usage
- **Bonus**: Links directly to models, datasets, and Spaces — great for showing "paper → implementation" connections

---

### 5. Semantic Scholar ✅ Free, Generous Limits

- **API**: `https://api.semanticscholar.org/graph/v1`
- **Without key**: 100 requests / 5 minutes per IP
- **With free key**: 1 RPS dedicated (upgradable on request)
- **Data**: Papers, authors, citations, abstracts, embeddings
- **Use case**: Cross-reference arXiv papers with citation data, find trending papers by citation velocity

---

### 6. Papers with Code

- Tracks the latest papers along with their code implementations
- RSS feed available
- Can cross-reference with arXiv papers

---

## Part 2: AI Summarization (Google GenAI / Gemini)

### Chosen Model: Gemini 3.1 Flash-Lite

| | Gemini 3.1 Flash-Lite |
|--|--|
| **Input** | $0.25/M tokens |
| **Output** | $1.50/M tokens |
| **Free tier** | Yes (rate-limited via Google AI Studio) |

> [!TIP]
> At 100 items/day with ~300 avg tokens each, daily cost ≈ **$0.005/day** (< $0.15/month). The free tier alone may cover our 6-hour update cadence.

**Gemini 3.1 Flash-Lite** will be used for both:
1. **Summarization** — generating concise summaries of tweets, blog posts, and papers
2. **Relevance scoring** — filtering noise by scoring items 0-10 and dropping below threshold

### Summarization Strategy
- **Tweets**: Group by topic/thread → single summary per topic
- **Blog posts**: Extract key announcements, technical details, implications
- **Papers**: Summarize abstract + key contributions, note any benchmark improvements
- **All**: Tag with categories (architecture, benchmark, lab update, misc)

---

## Part 3: Proposed Architecture

```
┌─────────────────────────────────────────────────────┐
│                    Frontend (Next.js)                │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────┐ │
│  │ Feed View │ │ Search   │ │ Filters  │ │ Digest │ │
│  └──────────┘ └──────────┘ └──────────┘ └────────┘ │
└───────────────────────┬─────────────────────────────┘
                        │ API calls
┌───────────────────────▼─────────────────────────────┐
│                 Backend API (Next.js API routes      │
│                    or separate Express/FastAPI)       │
│  ┌────────────┐ ┌──────────────┐ ┌────────────────┐ │
│  │ Feed API   │ │ Summary API  │ │ Search API     │ │
│  └────────────┘ └──────────────┘ └────────────────┘ │
└───────────────────────┬─────────────────────────────┘
                        │
┌───────────────────────▼─────────────────────────────┐
│              Data Collection Layer                   │
│  ┌──────────┐ ┌──────┐ ┌──────┐ ┌────┐ ┌────────┐  │
│  │ Twitter  │ │ RSS  │ │arXiv │ │ HF │ │Semantic│  │
│  │ Fetcher  │ │Parser│ │Query │ │API │ │Scholar │  │
│  └──────────┘ └──────┘ └──────┘ └────┘ └────────┘  │
└───────────────────────┬─────────────────────────────┘
                        │
┌───────────────────────▼─────────────────────────────┐
│  ┌──────────────────┐  ┌─────────────────────────┐  │
│  │   Gemini API     │  │  Database (SQLite/PG)    │  │
│  │  Summarization   │  │  + Deduplication Logic   │  │
│  └──────────────────┘  └─────────────────────────┘  │
└─────────────────────────────────────────────────────┘
```

### Tech Stack (Finalized)

| Layer | Technology | Rationale |
|-------|-----------|-----------|
| **Frontend** | Next.js (React) | SSR, API routes, great DX |
| **Styling** | Vanilla CSS with design tokens | Per your preferences |
| **Database** | SQLite (persistent on VPS) | Zero cost, perfect for single-server |
| **Scheduler** | `node-cron` | 6-hour cycle, runs in-process |
| **AI** | Google GenAI SDK (`@google/genai`) — Gemini 3.1 Flash-Lite | Cheapest Gemini, free tier available |
| **RSS** | `rss-parser` (npm) | Lightweight, well-maintained |
| **Twitter** | TwitterAPI.io | ~$0.15/1K tweets |
| **arXiv** | Custom fetch + XML parsing | Free, no API key |
| **Hosting** | DigitalOcean $5 VPS | Full control, cron jobs, persistent storage |

---

## Part 4: Pitfalls & Limitations

### 🔴 Critical Risks

1. **Twitter/X API Cost & Instability**
   - Pricing changes frequently (doubled in Jan 2025)
   - Third-party services can be shut down without notice
   - Scraping violates ToS and may get accounts banned
   - **Mitigation**: Design Twitter as an optional, pluggable source. The app should work fine without it.

2. **Content Deduplication**
   - The same news gets tweeted, blogged, and posted to arXiv
   - A new paper from DeepMind will appear in their blog RSS, arXiv, HF Daily Papers, and hundreds of tweets
   - **Mitigation**: Hash-based dedup for exact matches + embedding similarity (cosine similarity with a threshold) for near-duplicates. Gemini can also help cluster related items.

3. **Relevance Filtering / Signal vs. Noise**
   - Twitter especially is noisy: retweets, hot takes, memes, promotional content
   - **Mitigation**: Use Gemini 3.1 Flash-Lite to score relevance (0-10) and filter below threshold. Fine-tune the prompt with examples of what you consider "interesting."

### 🟡 Moderate Risks

4. **Rate Limiting Across Multiple APIs**
   - Each source has different rate limits (arXiv: 1 req/3sec, Semantic Scholar: 1 RPS, Twitter: varies)
   - **Mitigation**: Queue-based fetching with per-source rate limiters. Use exponential backoff.

5. **AI Hallucination in Summaries**
   - Gemini might add details not in the source material
   - **Mitigation**: Always link to the original source. Use structured prompts that constrain output. Consider "extractive + abstractive" hybrid approach.

6. **Stale Data & Latency**
   - RSS feeds update slowly (hours), arXiv has a 1-day indexing delay
   - Twitter is real-time but rate-limited
   - **Mitigation**: Set user expectations. Show "last updated" timestamps. Twitter gives breaking news, other sources fill in with depth.

7. **Blog Scraping Anti-Bot Measures**
   - DeepMind and OpenAI blogs have anti-scraping protections
   - **But**: RSS feeds bypass this entirely. Only need scraping for full article text (RSS usually has excerpts)
   - **Mitigation**: Use RSS for detection, then use a headless browser only if full article text is needed for better summaries.

### 🟢 Lower Risks

8. **Google GenAI API Costs**
   - At $0.25/M input tokens (Gemini 3.1 Flash-Lite), cost is negligible
   - Even summarizing 500 items/day = well under $1/month
   - Free tier should cover our 6-hour update cadence

9. **Database Scaling**
   - SQLite handles 10K+ records easily. Won't be a problem for months/years of news
   - Move to PostgreSQL only if you need full-text search or multi-user concurrent access

10. **Legal Considerations**
    - scraping public data is generally legal (HiQ v. LinkedIn precedent)
    - But X's ToS explicitly prohibits automated data collection
    - RSS feeds and public APIs are always safe to use

---

## Part 5: Hosting — DigitalOcean $5 VPS

Your existing $5 DO droplet is the **best choice** for this project:

| | DigitalOcean $5 VPS | Free alternatives |
|--|--|--|
| **RAM** | 1 GB | 512 MB (Render) |
| **Storage** | 25 GB SSD | ~0.5 GB (Railway) |
| **Cron jobs** | Native (systemd timers / `node-cron`) | Hacky or paid add-ons |
| **Cold starts** | None — always running | 15-30s spin-up (Render free) |
| **SQLite** | Perfect — persistent disk | Risky on ephemeral free tiers |
| **Cost** | $5/mo (already paying) | $0 but severe limitations |

> [!TIP]
> Free tiers (Render, Railway) have ephemeral filesystems that **destroy SQLite data on redeploy**. Your VPS avoids this entirely. Run Next.js in production mode with `pm2` for process management.

### Deployment Setup
- **Process manager**: `pm2` (auto-restart, logging)
- **Reverse proxy**: Nginx (SSL via Let's Encrypt, serves Next.js on port 80/443)
- **Scheduler**: `node-cron` in-process (runs every 6 hours)
- **Updates**: Git pull + `pm2 restart`

---

## Part 6: Phased Implementation Roadmap

### Phase 1: Foundation (MVP) — ~1 week
- [ ] Set up Next.js project with design system
- [ ] Implement RSS feed ingestion (OpenAI, Anthropic, DeepMind blogs)
- [ ] Implement arXiv paper ingestion (key categories)
- [ ] Set up SQLite database with schema for news items
- [ ] Integrate Gemini 3.1 Flash-Lite for summarization
- [ ] Build feed UI with source filtering and summaries
- [ ] Deduplication by URL/title hash
- [ ] `node-cron` scheduler (every 6 hours)

### Phase 2: Enhanced Sources — ~1 week
- [ ] Add Hugging Face Daily Papers integration
- [ ] Add Semantic Scholar for citation context
- [ ] Add TwitterAPI.io integration (curated accounts + keywords)
- [ ] Implement relevance scoring with Gemini 3.1 Flash-Lite
- [ ] Add search functionality
- [ ] Category tagging (architecture, benchmark, lab update, misc)

### Phase 3: Polish — ~1 week
- [ ] Near-duplicate detection with embeddings
- [ ] Daily/weekly digest generation
- [ ] Responsive mobile design
- [ ] Deploy to DigitalOcean VPS (pm2 + Nginx)

---

## Estimated Monthly Cost

| Item | Cost |
|------|------|
| DigitalOcean VPS | $5.00 (existing) |
| TwitterAPI.io | ~$0.90 (6K tweets/mo) |
| Gemini 3.1 Flash-Lite | ~$0.15 (likely free tier) |
| RSS, arXiv, HF, Semantic Scholar | Free |
| **Total** | **~$6/month** |
