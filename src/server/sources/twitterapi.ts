import { Source, NormalizedSourceItem } from "./types";
import { twitterConfig } from "./twitter-config";
import { env } from "../../lib/env";
import { rateLimitedFetch } from "../utils/rate-limiter";

const API_KEY = env.TWITTERAPI_IO_API_KEY;
const ENABLED = env.TWITTER_ENABLED;
const MAX_TWEETS_PER_SOURCE = 20;

const TWITTER_RATE_OPTS = {
  bucket: "twitter",
  intervalMs: 6000,
  maxRetries: 3,
  baseBackoffMs: 15000,
} as const;

class TwitterDiscontinuedError extends Error {}

async function checkShutdown(response: Response) {
  if (response.status !== 410) return;
  const body = await response.json().catch(() => null);
  if (body?.code === "service_discontinued") {
    throw new TwitterDiscontinuedError("TwitterAPI.io discontinued service (HTTP 410)");
  }
}

export const twitterSource: Source = {
  id: "twitter",
  displayName: "Twitter (X) AI Discovery",
  kind: "social",
  enabled: ENABLED && !!API_KEY,
  fetchItems: async (cursor: any) => {
    if (!API_KEY) return { items: [] };

    const items: NormalizedSourceItem[] = [];
    
    // Fetch from accounts (P2 #5 implementation)
    for (const account of twitterConfig.accounts) {
      try {
        const url = `https://api.twitterapi.io/twitter/user/last-tweets?username=${account}`;
        const response = await rateLimitedFetch(url, {
          headers: { "x-api-key": API_KEY }
        }, TWITTER_RATE_OPTS);
        
        if (!response.ok) {
          await checkShutdown(response);
          console.warn(`Failed to fetch tweets for ${account}: ${response.statusText}`);
          continue;
        }

        const data = await response.json();
        const tweets = (data.tweets || []).slice(0, MAX_TWEETS_PER_SOURCE); // P2 #6 cap
        
        for (const tweet of tweets) {
          if (tweet.is_retweet || tweet.is_reply) continue;
          
          items.push({
            sourceKey: "twitter",
            sourceType: "social",
            sourceName: "Twitter",
            externalId: tweet.id,
            title: tweet.text.slice(0, 100),
            url: `https://x.com/${account}/status/${tweet.id}`,
            publishedAt: new Date(tweet.created_at),
            excerpt: tweet.text,
            rawContent: tweet.text,
            authors: [account],
            entityType: "tweet",
            entityKey: `tweet:${tweet.id}`,
            metadata: {
              twitter: { // Plan: metadataJson.twitter
                handle: account,
                metrics: {
                  retweetCount: tweet.retweet_count,
                  replyCount: tweet.reply_count,
                  likeCount: tweet.like_count,
                  quoteCount: tweet.quote_count,
                },
                urls: tweet.entities?.urls || [],
              }
            },
          });
        }
      } catch (err) {
        if (err instanceof TwitterDiscontinuedError) {
          if (items.length) return { items };
          throw err;
        }
        console.error(`Error fetching tweets for ${account}:`, err);
      }
    }

    // Fetch from keywords (P2 #5)
    for (const keyword of twitterConfig.keywords) {
      try {
        const url = `https://api.twitterapi.io/twitter/search?query=${encodeURIComponent(keyword)}&type=latest`;
        const response = await rateLimitedFetch(url, {
          headers: { "x-api-key": API_KEY }
        }, TWITTER_RATE_OPTS);
        
        if (!response.ok) {
          await checkShutdown(response);
          console.warn(`Failed to fetch keyword ${keyword}: ${response.statusText}`);
          continue;
        }

        const data = await response.json();
        const tweets = (data.tweets || []).slice(0, MAX_TWEETS_PER_SOURCE);

        for (const tweet of tweets) {
          if (tweet.is_retweet || tweet.is_reply) continue;
          
          items.push({
            sourceKey: "twitter",
            sourceType: "social",
            sourceName: "Twitter",
            externalId: tweet.id,
            title: tweet.text.slice(0, 100),
            url: `https://x.com/${tweet.author?.username || 'user'}/status/${tweet.id}`,
            publishedAt: new Date(tweet.created_at),
            excerpt: tweet.text,
            rawContent: tweet.text,
            authors: [tweet.author?.username].filter(Boolean),
            entityType: "tweet",
            entityKey: `tweet:${tweet.id}`,
            metadata: {
              twitter: {
                handle: tweet.author?.username,
                metrics: {
                  retweetCount: tweet.retweet_count,
                  replyCount: tweet.reply_count,
                  likeCount: tweet.like_count,
                  quoteCount: tweet.quote_count,
                },
                urls: tweet.entities?.urls || [],
              }
            },
          });
        }
      } catch (err) {
        if (err instanceof TwitterDiscontinuedError) {
          if (items.length) return { items };
          throw err;
        }
        console.error(`Error searching keyword ${keyword}:`, err);
      }
    }

    return { items };
  },
};
