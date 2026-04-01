import Parser from "rss-parser";
import { Source, NormalizedSourceItem } from "./types";

const parser = new Parser();

export const openAIRss: Source = {
  id: "openai",
  displayName: "OpenAI News",
  kind: "rss",
  enabled: true,
  fetchItems: async (cursor: any) => {
    const feedUrl = "https://openai.com/news/rss.xml";
    const feed = await parser.parseURL(feedUrl);
    
    const items: NormalizedSourceItem[] = feed.items.map((item) => ({
      sourceKey: "openai",
      sourceType: "rss",
      sourceName: "OpenAI",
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

    return {
      items,
      // Some RSS feeds provide ETag and Last-Modified in headers, 
      // rss-parser doesn't expose them easily from the simple parseURL call
    };
  },
};
