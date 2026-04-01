import { getSourceById } from "../sources/registry";
import { runSource } from "../ingestion/run-source";
import { setupSearch } from "../db/search";
import { sqlite } from "../db/client";

async function main() {
  const sourceId = process.argv[2];
  if (!sourceId) {
    console.error("Usage: npm run ingest:source <source-id>");
    process.exit(1);
  }

  const source = getSourceById(sourceId);
  if (!source) {
    console.error(`Source not found: ${sourceId}`);
    process.exit(1);
  }

  console.log(`🚀 Starting ingestion for ${source.displayName}...`);
  
  try {
    await setupSearch();
    await runSource(source.id, source.fetchItems);
    console.log(`✅ Finished source: ${source.displayName}`);
    sqlite.close();
    process.exit(0);
  } catch (error) {
    console.error(`❌ Failed source: ${source.displayName}:`, error);
    sqlite.close();
    process.exit(1);
  }
}

main().catch(console.error);
