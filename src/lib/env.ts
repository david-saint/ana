import { z } from "zod";

const envSchema = z.object({
  GEMINI_API_KEY: z.string().optional(),
  OPENROUTER_API_KEY: z.string().optional(),
  DATABASE_URL: z.string().default("sqlite.db"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  TWITTERAPI_IO_API_KEY: z.string().optional(),
  TWITTER_ENABLED: z.string().transform((v) => v === "true").default("false"),
  RELEVANCE_THRESHOLD: z.string().transform((v) => parseInt(v, 10)).default("6"),
  SEMANTIC_SCHOLAR_API_KEY: z.string().optional(),
  SEMANTIC_SCHOLAR_ENABLED: z.string().transform((v) => v === "true").default("true"),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error("❌ Invalid environment variables:", parsedEnv.error.flatten().fieldErrors);
  throw new Error("Invalid environment variables");
}

export const env = parsedEnv.data;
