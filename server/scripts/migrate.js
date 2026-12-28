import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { closeDatabase, withTransaction } from "../src/db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsDirectory = path.resolve(__dirname, "../db/migrations");

export async function migrate() {
  const unpooledUrl = process.env.DATABASE_URL_UNPOOLED?.trim();
  if (unpooledUrl) process.env.DATABASE_URL = unpooledUrl;

  const files = (await fs.readdir(migrationsDirectory))
    .filter((name) => /^\d+_[a-z0-9_-]+\.sql$/i.test(name))
    .sort();

  await withTransaction(async (client) => {
    await client.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         name TEXT PRIMARY KEY,
         applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
       )`,
    );
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["mol-bhav-schema-migrations"]);

    for (const name of files) {
      const applied = await client.query(
        "SELECT 1 FROM schema_migrations WHERE name = $1",
        [name],
      );
      if (applied.rowCount > 0) continue;

      const sql = await fs.readFile(path.join(migrationsDirectory, name), "utf8");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
      console.log(`[Migration] Applied ${name}`);
    }
  });
}

try {
  if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
    await migrate();
  }
} catch (error) {
  console.error("[Migration] Failed:", error?.code ?? error?.message ?? "unknown error");
  process.exitCode = 1;
} finally {
  if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
    await closeDatabase();
  }
}
