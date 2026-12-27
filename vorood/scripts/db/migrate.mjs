import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const MIGRATIONS_DIR = fileURLToPath(new URL("../../db/migrations", import.meta.url));
const LOCK_ID = 7_867_663;

/**
 * Applies the SQL files that this database has not seen yet, each in its own
 * transaction. Safe to run twice or from two processes at once.
 */
export async function migrate(connectionString, { dir = MIGRATIONS_DIR } = {}) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  const applied = [];
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_ID]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`);
    const { rows } = await client.query("SELECT name, checksum FROM schema_migrations");
    const known = new Map(rows.map((row) => [row.name, row.checksum]));

    const files = fs.readdirSync(dir).filter((name) => name.endsWith(".sql")).sort();
    for (const name of files) {
      // Git on Windows may check the file out with CRLF.
      const sql = fs.readFileSync(path.join(dir, name), "utf8").replaceAll("\r\n", "\n");
      const checksum = createHash("sha256").update(sql).digest("hex");
      if (known.has(name)) {
        if (known.get(name) !== checksum) {
          throw new Error(`${name} changed after it was applied. Add a new migration instead.`);
        }
        continue;
      }
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)", [
          name,
          checksum,
        ]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`${name} failed and was rolled back: ${error.message}`, { cause: error });
      }
      applied.push(name);
    }
  } finally {
    await client.end();
  }
  return applied;
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set.");
  const applied = await migrate(process.env.DATABASE_URL);
  console.log(applied.length > 0 ? `Applied: ${applied.join(", ")}` : "Database is up to date.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
