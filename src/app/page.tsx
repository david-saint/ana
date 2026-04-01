import { getNewsFeed, getSourceStats, getCategoryStats } from "@/server/db/queries";
import { searchNewsItems } from "@/server/db/search";
import Link from "next/link";
import AnimatedFeed from "./AnimatedFeed";

const SOURCE_COLORS: Record<string, string> = {
  anthropic: "var(--color-anthropic)",
  arxiv: "var(--color-arxiv)",
  deepmind: "var(--color-deepmind)",
  openai: "var(--color-openai)",
  huggingfacepapers: "var(--color-hf)",
  twitter: "var(--color-twitter)",
};

const CATEGORY_LABELS: Record<string, string> = {
  architecture: "Architecture",
  benchmark: "Benchmarks",
  "lab-update": "Lab Updates",
  misc: "Misc",
};

function getSourceKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z]/g, "");
}

function formatDate(date: Date | null): string {
  if (!date) return "Recently";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(date));
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ source?: string; q?: string; category?: string }>;
}) {
  const { source, q, category } = await searchParams;
  
  let items;
  if (q) {
    items = await searchNewsItems(q, { sourceKey: source, category });
  } else {
    items = await getNewsFeed({ sourceKey: source, category });
  }
  
  const stats = await getSourceStats();
  const categoryStats = await getCategoryStats();

  return (
    <main className="container">
      <header className="site-header">
        <Link href="/" style={{ textDecoration: "none" }}>
          <h1 className="site-title">AI News Aggregator</h1>
        </Link>
        <p className="site-tagline">
          Research & announcements from the leading AI labs
        </p>

        <form action="/" method="GET" className="search-form">
          <input
            type="text"
            name="q"
            defaultValue={q}
            placeholder="Search news, papers, tweets..."
            className="search-input"
          />
          {source && <input type="hidden" name="source" value={source} />}
          {category && <input type="hidden" name="category" value={category} />}
        </form>
      </header>

      <nav className="filter-bar">
        <div className="filter-group">
          <Link
            href={source ? `/?${new URLSearchParams({ ...(q ? { q } : {}), ...(category ? { category } : {}) }).toString()}` : "/"}
            className={`filter-pill ${!source ? "filter-pill--active" : ""}`}
          >
            All Sources
          </Link>
          {stats.map((s) => {
            const normalizedKey = getSourceKey(s.sourceKey);
            const dotColor = SOURCE_COLORS[normalizedKey] || "var(--color-default-accent)";
            const isActive = source === s.sourceKey;
            
            const params = new URLSearchParams();
            if (s.sourceKey) params.set("source", s.sourceKey);
            if (q) params.set("q", q);
            if (category) params.set("category", category);

            return (
              <Link
                key={s.sourceKey}
                href={`/?${params.toString()}`}
                className={`filter-pill ${isActive ? "filter-pill--active" : ""}`}
              >
                <span
                  className="filter-dot"
                  style={{ background: dotColor }}
                />
                {s.sourceName}
                <span className="filter-count">{s.count}</span>
              </Link>
            );
          })}
        </div>

        <div className="filter-group filter-group--categories">
          <Link
            href={category ? `/?${new URLSearchParams({ ...(q ? { q } : {}), ...(source ? { source } : {}) }).toString()}` : "/"}
            className={`filter-pill ${!category ? "filter-pill--active" : ""}`}
          >
            All Categories
          </Link>
          {categoryStats.map((cs) => {
            if (!cs.category) return null;
            const isActive = category === cs.category;
            
            const params = new URLSearchParams();
            if (source) params.set("source", source);
            if (q) params.set("q", q);
            params.set("category", cs.category);

            return (
              <Link
                key={cs.category}
                href={`/?${params.toString()}`}
                className={`filter-pill ${isActive ? "filter-pill--active" : ""}`}
              >
                {CATEGORY_LABELS[cs.category] || cs.category}
                <span className="filter-count">{cs.count}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <AnimatedFeed>
        {items.length === 0 && (
          <p className="feed-empty">No news items found.</p>
        )}
        {items.map((result, index) => {
          // searchNewsItems returns { news_item, paper_metrics, rank }
          // getNewsFeed returns { news_items, paper_metrics }
          const item = (result as any).news_item || (result as any).news_items;
          const metrics = (result as any).paper_metrics;
          
          if (!item) return null;

          const normalizedSource = getSourceKey(item.sourceKey);
          const isFeatured = index === 0 && !q && !source && !category;

          const metadata = JSON.parse(item.metadataJson || "{}");

          return (
            <article
              key={item.id}
              className={`article-card ${isFeatured ? "article-card--featured" : ""}`}
              data-source={normalizedSource}
            >
              <div className="article-meta">
                <span className="article-source-badge" data-source={normalizedSource}>
                  <span className="source-indicator" />
                  {item.sourceName}
                </span>
                {item.primaryCategory && (
                  <span className="article-category-badge">
                    {CATEGORY_LABELS[item.primaryCategory] || item.primaryCategory}
                  </span>
                )}
                <time className="article-date">
                  {formatDate(item.publishedAt)}
                </time>
              </div>
              <h2 className="article-title">
                <a href={item.canonicalUrl} target="_blank" rel="noopener noreferrer">
                  {item.title}
                </a>
              </h2>
              <p className="article-summary">
                {item.summary || item.excerpt || "No summary available."}
              </p>
              
              {(item.entityType === "tweet" || item.entityType === "paper") && (
                <div className="article-footer">
                  {item.entityType === "tweet" && (
                    <span className="tweet-handle">@{metadata.twitter?.handle || metadata.handle}</span>
                  )}
                  {item.entityType === "paper" && metrics && (
                    <div className="paper-metrics">
                      {metrics.citationCount !== null && (
                        <span className="metric">
                          <strong>{metrics.citationCount}</strong> citations
                        </span>
                      )}
                      {metrics.venue && (
                        <span className="metric venue">{metrics.venue}</span>
                      )}
                    </div>
                  )}
                  {metadata.huggingFace && (
                    <span className="hf-badge">Hugging Face</span>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </AnimatedFeed>

      <footer className="site-footer">
        Updated every 6 hours · Powered by Gemini
      </footer>
    </main>
  );
}
