import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, test } from "node:test";
import pg from "pg";
import { migrate } from "../../scripts/db/migrate.mjs";
import { createTestDatabase, skipWithoutDatabase, type TestDatabase } from "./test-database";

describe("migrations", { skip: skipWithoutDatabase }, () => {
  let database: TestDatabase;
  let client: pg.Client;

  beforeEach(async () => {
    database = await createTestDatabase({ migrated: false });
    client = new pg.Client({ connectionString: database.url });
    await client.connect();
  });
  afterEach(async () => {
    await client.end();
    await database.drop();
  });

  const tables = async () => {
    const { rows } = await client.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1",
    );
    return rows.map((row) => row.table_name);
  };

  test("an empty database gets every table, and running again does nothing", async () => {
    const applied = await migrate(database.url);
    assert.ok(applied.includes("0001_accounts.sql"));
    assert.deepEqual(await tables(), [
      "auth_attempts",
      "diary_entries",
      "profiles",
      "schema_migrations",
      "sessions",
      "users",
    ]);
    assert.deepEqual(await migrate(database.url), []);
  });

  test("two runs at the same time apply each file once", async () => {
    const results = await Promise.all([migrate(database.url), migrate(database.url)]);
    assert.equal(results.filter((applied) => applied.length > 0).length, 1);
  });

  test("a failing file leaves the database as it was", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "migrations-"));
    fs.writeFileSync(path.join(dir, "0001_good.sql"), "CREATE TABLE good (id int);");
    fs.writeFileSync(
      path.join(dir, "0002_bad.sql"),
      "CREATE TABLE half (id int); INSERT INTO missing VALUES (1);",
    );
    await assert.rejects(migrate(database.url, { dir }), /0002_bad\.sql failed/);
    assert.deepEqual(await tables(), ["good", "schema_migrations"]);

    fs.writeFileSync(path.join(dir, "0001_good.sql"), "CREATE TABLE changed (id int);");
    await assert.rejects(migrate(database.url, { dir }), /changed after it was applied/);
  });

  test("deleting a user removes all of their data and nobody else's", async () => {
    await migrate(database.url);
    for (const username of ["ahmad", "sara"]) {
      await client.query(
        `WITH u AS (
           INSERT INTO users (username, password_hash, recovery_hash) VALUES ($1, 'x', 'x') RETURNING id
         ), s AS (
           INSERT INTO sessions (token_hash, user_id, expires_at)
           SELECT sha256($1::bytea), id, now() FROM u
         )
         INSERT INTO diary_entries (user_id, id, date_key, name, calories, protein_g, carb_g, fat_g,
                                    source, created_at, revision)
         SELECT id, 'ent_same_id', '2026-12-27', 'نان', 247.5, 7.4, 51.6, 0.5, 'manual', now(), 1 FROM u`,
        [username],
      );
    }
    await client.query("DELETE FROM users WHERE username = 'ahmad'");
    for (const table of ["sessions", "diary_entries"]) {
      const { rows } = await client.query(
        `SELECT username FROM ${table} JOIN users ON users.id = user_id`,
      );
      assert.deepEqual(rows, [{ username: "sara" }], table);
    }
  });
});
