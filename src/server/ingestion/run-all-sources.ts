import { getEnabledSources } from "../sources/registry";
import { runSource } from "./run-source";
import { setupSearch } from "../db/search";
import { sqlite } from "../db/client";

export async function runAllSources() {
  console.log("🚀 Starting ingestion run...");
  
  // Ensure search is set up (P0 #8)
  try {
    await setupSearch();
  } catch (err) {
    console.error("Failed to setup search:", err);
  }

  const sources = getEnabledSources();
  console.log(`📡 Found ${sources.length} enabled sources.`);

  for (const source of sources) {
    console.log(`🔄 Processing source: ${source.displayName} (${source.id})...`);
    try {
      await runSource(source.id, source.fetchItems);
      console.log(`✅ Finished source: ${source.displayName}`);
    } catch (error) {
      console.error(`❌ Failed source: ${source.displayName}:`, error);
      // We continue with other sources
    }
  }
  
  console.log("🏁 Ingestion run completed.");
}

// If this script is executed directly
if (require.main === module) {
  runAllSources()
    .then(() => {
      sqlite.close();
      process.exit(0);
    })
    .catch((err) => {
      console.error("Fatal error during ingestion:", err);
      sqlite.close();
      process.exit(1);
    });
}
