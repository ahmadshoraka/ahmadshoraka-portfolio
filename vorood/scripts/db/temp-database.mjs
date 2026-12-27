import { randomBytes } from "node:crypto";
import pg from "pg";
import { migrate } from "./migrate.mjs";

/**
 * An empty database of its own for one test run.
 * @param {string} adminUrl a user who may create databases
 */
export async function createTempDatabase(adminUrl, { migrated = true } = {}) {
  const name = `vorood_test_${randomBytes(6).toString("hex")}`;
  /** @param {string} sql */
  const admin = async (sql) => {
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
