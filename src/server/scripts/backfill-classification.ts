import { db, sqlite } from "../db/client";
import { newsItems } from "../db/schema";
import { classifyItem } from "../ai/classify-item";
import { updateNewsItem } from "../db/queries";
import { computeHash } from "../ingestion/hash";
import { isNull, or } from "drizzle-orm";

const RELEVANCE_THRESHOLD = parseInt(process.env.RELEVANCE_THRESHOLD || "6");

async function main() {
  console.log("Starting classification backfill...");

  try {
    const itemsToClassify = await db.query.newsItems.findMany({
      where: or(
        isNull(newsItems.relevanceScore),
        isNull(newsItems.primaryCategory)
      ),
    });

    console.log(`Found ${itemsToClassify.length} items to classify.`);

    for (const item of itemsToClassify) {
      console.log(`Classifying: ${item.title} (${item.id})`);
      
      const content = `${item.title}\n${item.excerpt || ""}\n${item.rawContent || ""}`;
      const classificationInput = `${item.title}\n${item.sourceName}\n${item.excerpt || ""}\n${item.rawContent || ""}`;
      const classificationInputHash = computeHash(classificationInput);

      try {
        const classification = await classifyItem(item.title, content, item.sourceName);
        if (classification) {
          await updateNewsItem(item.id, {
            relevanceScore: classification.relevanceScore,
            primaryCategory: classification.primaryCategory,
            visibilityStatus: classification.relevanceScore >= RELEVANCE_THRESHOLD ? "visible" : "suppressed",
            classificationInputHash,
            lastClassifiedAt: new Date(),
          });
          console.log(`  -> Score: ${classification.relevanceScore}, Category: ${classification.primaryCategory}`);
        }
      } catch (error) {
        console.error(`  -> Failed to classify item ${item.id}:`, error);
      }
    }

    console.log("Backfill complete.");
    sqlite.close();
    process.exit(0);
  } catch (error) {
    console.error("Backfill failed:", error);
    sqlite.close();
    process.exit(1);
  }
}

main().catch(console.error);
