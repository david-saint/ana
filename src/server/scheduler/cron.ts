import cron from "node-cron";
import { runAllSources } from "../ingestion/run-all-sources";

let isRunning = false;

export function initScheduler() {
  console.log("⏰ Initializing scheduler (every 6 hours)...");
  
  // 0 */6 * * *
  cron.schedule("0 */6 * * *", async () => {
    if (isRunning) {
      console.log("⚠️ Ingestion already running, skipping this cycle.");
      return;
    }
    
    isRunning = true;
    try {
      await runAllSources();
    } catch (error) {
      console.error("❌ Scheduled ingestion failed:", error);
    } finally {
      isRunning = false;
    }
  });
}
