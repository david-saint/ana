import { rebuildSearchIndex } from "../db/search";
import { sqlite } from "../db/client";

async function main() {
  console.log("Rebuilding search index...");
  try {
    await rebuildSearchIndex();
    console.log("Rebuild complete.");
    sqlite.close();
    process.exit(0);
  } catch (error) {
    console.error("Rebuild failed:", error);
    sqlite.close();
    process.exit(1);
  }
}

main().catch(console.error);
