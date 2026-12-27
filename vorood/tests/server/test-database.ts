import { randomBytes } from "node:crypto";
import pg from "pg";
import { migrate } from "../../scripts/db/migrate.mjs";

const adminUrl = process.env.TEST_DATABASE_URL;

/** CI must never pass by skipping these tests. */
export const skipWithoutDatabase =
  adminUrl || process.env.CI ? false : "TEST_DATABASE_URL is not set";

export type TestDatabase = { url: string; drop: () => Promise<void> };

/** An empty database of its own, so test files can run at the same time. */
export async function createTestDatabase({ migrated = true } = {}): Promise<TestDatabase> {
  if (!adminUrl) throw new Error("TEST_DATABASE_URL is not set");
  const name = `vorood_test_${randomBytes(6).toString("hex")}`;
  const admin = async (sql: string) => {
    const client = new pg.Client({ connectionString: adminUrl });
    await client.connect();
    try {
      await client.query(sql);
    } finally {
      await client.end();
    }
  };
  await admin(`CREATE DATABASE ${name}`);
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  if (migrated) await migrate(url.href);
  return { url: url.href, drop: () => admin(`DROP DATABASE ${name} WITH (FORCE)`) };
}
