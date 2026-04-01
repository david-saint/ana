import { XMLParser } from "fast-xml-parser";
import { Source, NormalizedSourceItem } from "./types";

const parser = new XMLParser();

export const arxiv: Source = {
  id: "arxiv",
  displayName: "arXiv CS.AI",
  kind: "arxiv",
  enabled: true,
  fetchItems: async (cursor: any) => {
    // Categories for AI research
    const categories = ["cs.AI", "cs.LG", "cs.CL", "cs.CV", "stat.ML"];
    const query = categories.map((cat) => `cat:${cat}`).join("+OR+");
    const url = `http://export.arxiv.org/api/query?search_query=${query}&sortBy=submittedDate&sortOrder=descending&max_results=20`;
    
    const response = await fetch(url);
    const xml = await response.text();
    const result = parser.parse(xml);
    
    const entries = result.feed?.entry || [];
    const items: NormalizedSourceItem[] = (Array.isArray(entries) ? entries : [entries]).map((entry: any) => {
      const arxivId = entry.id.split("/").pop();
      return {
        sourceKey: "arxiv",
        sourceType: "arxiv",
        sourceName: "arXiv",
        externalId: entry.id,
        title: entry.title.trim().replace(/\n/g, " "),
        url: entry.id,
        publishedAt: entry.published ? new Date(entry.published) : null,
        excerpt: entry.summary.trim(),
        rawContent: entry.summary.trim(),
        authors: Array.isArray(entry.author) ? entry.author.map((a: any) => a.name) : [entry.author?.name].filter(Boolean),
        entityType: "paper",
        entityKey: `arxiv:${arxivId}`,
        metadata: {
          arxivId,
          categories: Array.isArray(entry.category) ? entry.category.map((c: any) => c["@_term"]) : [entry.category?.["@_term"]].filter(Boolean),
        },
      };
    });

    return { items };
  },
};
