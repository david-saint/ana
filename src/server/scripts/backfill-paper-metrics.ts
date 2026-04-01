import { enrichAllUnenrichedPapers } from "../enrichment/run-paper-enrichments";
import { sqlite } from "../db/client";

async function main() {
  console.log("Starting paper metrics backfill...");
  try {
    await enrichAllUnenrichedPapers();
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
