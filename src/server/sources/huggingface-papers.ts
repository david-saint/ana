import { Source, NormalizedSourceItem } from "./types";

export const huggingFacePapers: Source = {
  id: "huggingface-papers",
  displayName: "Hugging Face Daily Papers",
  kind: "api",
  enabled: true,
  fetchItems: async () => {
    const url = "https://huggingface.co/api/daily_papers";
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HF API failed: ${response.statusText}`);
    }
    const data = await response.json();
    
    const items: NormalizedSourceItem[] = (data || []).map((entry: any) => {
      const paper = entry.paper;
      const arxivId = paper.id;
      
      return {
        sourceKey: "huggingface-papers",
        sourceType: "api",
        sourceName: "Hugging Face",
        externalId: paper.id,
        title: paper.title,
        url: `https://huggingface.co/papers/${paper.id}`,
        publishedAt: entry.publishedAt ? new Date(entry.publishedAt) : new Date(),
        excerpt: paper.summary || "",
        rawContent: paper.summary || "",
        authors: (paper.authors || []).map((a: any) => a.name),
        entityType: "paper",
        entityKey: `arxiv:${arxivId}`,
        metadata: {
          huggingFace: {
            hfId: paper.id,
            arxivId: arxivId,
            upvotes: paper.upvotes,
            numComments: paper.numComments,
            publishedAt: paper.publishedAt,
          }
        },
      };
    });

    return { items };
  },
};
