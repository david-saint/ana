export type NormalizedSourceItem = {
  sourceKey: string;
  sourceType: "rss" | "arxiv" | "page" | "api" | "social";
  sourceName: string;
  externalId: string;
  title: string;
  url: string;
  publishedAt: Date | null;
  excerpt: string | null;
  rawContent: string | null;
  authors: string[];
  metadata: Record<string, unknown>;
  entityType?: "article" | "paper" | "tweet";
  entityKey?: string | null;
};

export interface Source {
  id: string;
  displayName: string;
  kind: "rss" | "arxiv" | "page" | "api" | "social";
  enabled: boolean;
  fetchItems: (cursor: any) => Promise<{
    items: NormalizedSourceItem[];
    etag?: string;
    lastModified?: string;
  }>;
}
