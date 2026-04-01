import { Source } from "./types";
import { openAIRss } from "./openai-rss";
import { deepmindRss } from "./deepmind-rss";
import { anthropicNews } from "./anthropic-news";
import { arxiv } from "./arxiv";
import { huggingFacePapers } from "./huggingface-papers";
import { twitterSource } from "./twitterapi";

export const registry: Source[] = [
  openAIRss,
  deepmindRss,
  anthropicNews,
  arxiv,
  huggingFacePapers,
  twitterSource,
];

export function getEnabledSources() {
  return registry.filter((s) => s.enabled);
}

export function getSourceById(id: string) {
  return registry.find((s) => s.id === id);
}
