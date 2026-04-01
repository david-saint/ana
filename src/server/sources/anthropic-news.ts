import * as cheerio from "cheerio";
import type { AnyNode } from "domhandler";
import { Source, NormalizedSourceItem } from "./types";

const ANTHROPIC_PAGES = [
  { url: "https://www.anthropic.com/news", section: "news" },
  { url: "https://www.anthropic.com/research", section: "research" },
  { url: "https://www.anthropic.com/engineering", section: "engineering" },
] as const;

export const anthropicNews: Source = {
  id: "anthropic",
  displayName: "Anthropic",
  kind: "page",
  enabled: true,
  fetchItems: async () => {
    const allItems: NormalizedSourceItem[] = [];
    const seen = new Set<string>();

    for (const page of ANTHROPIC_PAGES) {
      try {
        const items = await scrapePage(page.url, page.section, seen);
        allItems.push(...items);
      } catch (err) {
        console.error(`Failed to scrape Anthropic ${page.section}:`, err);
        // Continue with other pages
      }
    }

    return { items: allItems };
  },
};

async function scrapePage(
  pageUrl: string,
  section: string,
  seen: Set<string>
): Promise<NormalizedSourceItem[]> {
  const response = await fetch(pageUrl, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (compatible; AINewsAggregator/1.0; +https://github.com)",
    },
  });

  if (!response.ok) {
    throw new Error(`Anthropic ${section} fetch failed: ${response.status}`);
  }

  const html = await response.text();
  const $ = cheerio.load(html);
  const items: NormalizedSourceItem[] = [];

  // Featured side items: <a class="...sideLink..."> with <time>, <span>, <h4>, <p>
  $('a[class*="sideLink"]').each((_, el) => {
    const item = extractFeaturedSide($, el, section, seen);
    if (item) items.push(item);
  });

  // Featured main item: <a class="...FeaturedGrid...content..."> with <h2>
  $('a[class*="FeaturedGrid"][class*="content"]').each((_, el) => {
    const item = extractFeaturedMain($, el, section, seen);
    if (item) items.push(item);
  });

  // Standard list items: <a class="...listItem..."> with <time>, spans
  $('a[class*="listItem"]').each((_, el) => {
    const item = extractListItem($, el, section, seen);
    if (item) items.push(item);
  });

  // Engineering cards: <a> wrapping <h3> (for pages that use card layouts)
  if (section === "engineering") {
    $("a:has(h3)").each((_, el) => {
      const item = extractCardItem($, el, section, seen);
      if (item) items.push(item);
    });
  }

  return items;
}

function resolveUrl(href: string): string {
  return href.startsWith("http") ? href : `https://www.anthropic.com${href}`;
}

function tryAdd(seen: Set<string>, url: string): boolean {
  if (seen.has(url)) return false;
  seen.add(url);
  return true;
}

function extractFeaturedSide(
  $: cheerio.CheerioAPI,
  el: AnyNode,
  section: string,
  seen: Set<string>
): NormalizedSourceItem | null {
  const $el = $(el);
  const href = $el.attr("href");
  if (!href) return null;
  const url = resolveUrl(href);
  if (!tryAdd(seen, url)) return null;

  const title = $el.find("h4").first().text().trim();
  if (!title) return null;

  return makeItem({
    url,
    title,
    dateStr: $el.find("time").first().text().trim(),
    category: $el.find("div > span").first().text().trim(),
    excerpt: $el.find("p").first().text().trim() || null,
    section,
  });
}

function extractFeaturedMain(
  $: cheerio.CheerioAPI,
  el: AnyNode,
  section: string,
  seen: Set<string>
): NormalizedSourceItem | null {
  const $el = $(el);
  const href = $el.attr("href");
  if (!href) return null;
  const url = resolveUrl(href);
  if (!tryAdd(seen, url)) return null;

  const title = $el.find("h2").first().text().trim();
  if (!title) return null;

  return makeItem({
    url,
    title,
    dateStr: $el.find("time").first().text().trim(),
    category: "",
    excerpt: $el.find("p").first().text().trim() || null,
    section,
  });
}

function extractListItem(
  $: cheerio.CheerioAPI,
  el: AnyNode,
  section: string,
  seen: Set<string>
): NormalizedSourceItem | null {
  const $el = $(el);
  const href = $el.attr("href");
  if (!href) return null;
  const url = resolveUrl(href);
  if (!tryAdd(seen, url)) return null;

  const spans = $el.find("span");
  const category = spans.length > 1 ? spans.first().text().trim() : "";
  const title = spans.last().text().trim();
  if (!title) return null;

  return makeItem({
    url,
    title,
    dateStr: $el.find("time").first().text().trim(),
    category,
    excerpt: null,
    section,
  });
}

function extractCardItem(
  $: cheerio.CheerioAPI,
  el: AnyNode,
  section: string,
  seen: Set<string>
): NormalizedSourceItem | null {
  const $el = $(el);
  const href = $el.attr("href");
  if (!href || !href.startsWith("/engineering")) return null;
  const url = resolveUrl(href);
  if (!tryAdd(seen, url)) return null;

  const title = $el.find("h3").first().text().trim();
  if (!title) return null;

  return makeItem({
    url,
    title,
    dateStr: $el.find("time").first().text().trim(),
    category: "Engineering",
    excerpt: $el.find("p").first().text().trim() || null,
    section,
  });
}

function makeItem({
  url,
  title,
  dateStr,
  category,
  excerpt,
  section,
}: {
  url: string;
  title: string;
  dateStr: string;
  category: string;
  excerpt: string | null;
  section: string;
}): NormalizedSourceItem {
  return {
    sourceKey: "anthropic",
    sourceType: "page",
    sourceName: "Anthropic",
    externalId: url,
    title,
    url,
    publishedAt: parseDate(dateStr),
    excerpt,
    rawContent: excerpt,
    authors: [],
    metadata: {
      ...(category ? { category } : {}),
      section,
    },
  };
}

function parseDate(dateStr: string): Date | null {
  if (!dateStr) return null;
  const parsed = new Date(dateStr);
  return isNaN(parsed.getTime()) ? null : parsed;
}
