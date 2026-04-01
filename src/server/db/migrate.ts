import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import Database from "better-sqlite3";
import path from "path";
import { env } from "@/lib/env";

const sqlite = new Database(env.DATABASE_URL);
const db = drizzle(sqlite);

async function runMigrations() {
  console.log("⏳ Running migrations...");
  
  try {
    await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    console.log("✅ Migrations completed!");
  } catch (error) {
    console.error("❌ Migration failed:", error);
    process.exit(1);
  } finally {
    sqlite.close();
  }
}

runMigrations();
