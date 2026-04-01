import Parser from "rss-parser";
import { Source, NormalizedSourceItem } from "./types";

const parser = new Parser();

export const deepmindRss: Source = {
  id: "deepmind",
  displayName: "Google DeepMind",
  kind: "rss",
  enabled: true,
  fetchItems: async (cursor: any) => {
    const feedUrl = "https://deepmind.com/blog/feed/basic";
    const feed = await parser.parseURL(feedUrl);
    
    const items: NormalizedSourceItem[] = feed.items.map((item) => ({
      sourceKey: "deepmind",
      sourceType: "rss",
      sourceName: "DeepMind",
      externalId: item.guid || item.link || "",
      title: item.title || "Untitled",
      url: item.link || "",
      publishedAt: item.pubDate ? new Date(item.pubDate) : null,
      excerpt: item.contentSnippet || null,
      rawContent: item.content || null,
      authors: item.creator ? [item.creator] : [],
      metadata: {
        categories: item.categories || [],
      },
    }));

    return { items };
  },
};
