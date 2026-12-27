import { createTempDatabase } from "../../scripts/db/temp-database.mjs";

const adminUrl = process.env.TEST_DATABASE_URL;

/** CI must never pass by skipping these tests. */
export const skipWithoutDatabase =
  adminUrl || process.env.CI ? false : "TEST_DATABASE_URL is not set";

export type TestDatabase = Awaited<ReturnType<typeof createTempDatabase>>;

export async function createTestDatabase(options?: { migrated?: boolean }): Promise<TestDatabase> {
  if (!adminUrl) throw new Error("TEST_DATABASE_URL is not set");
  return createTempDatabase(adminUrl, options);
}
