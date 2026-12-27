import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { promisify } from "node:util";
import pg from "pg";
import { backup, filesToDelete } from "../../scripts/db/backup.mjs";
import { restore } from "../../scripts/db/restore-backup.mjs";
import { createTestDatabase, skipWithoutDatabase, type TestDatabase } from "../server/test-database";
import { createGpgKey } from "./gpg-key";

const DAY = 24 * 60 * 60 * 1000;
const nameAt = (time: number, kind = "daily") =>
  `vorood-${kind}-${new Date(time).toISOString().slice(0, 19).replaceAll(":", "")}Z.dump.gpg`;

test("nightly backups settle at 7 daily and 3 weekly ones, none older than 29 days", () => {
  let files: string[] = [];
  const start = Date.parse("2026-01-01T00:00:00Z");
  for (let day = 0; day < 90; day++) {
    const now = start + day * DAY;
    files.push(nameAt(now));
    const gone = new Set(filesToDelete(files, now));
    files = files.filter((name) => !gone.has(name));
    if (day < 40) continue;
    assert.equal(files.length, 10, `day ${day}`);
    assert.deepEqual(files.slice(-7), Array.from({ length: 7 }, (_, i) => nameAt(now - (6 - i) * DAY)));
    const oldest = (now - Date.parse(files[0].slice("vorood-daily-".length, 23))) / DAY;
    assert.ok(oldest >= 15 && oldest <= 29, `oldest is ${oldest} days old`);
  }
});

test("other files are never deleted, and old deploy backups are", () => {
  const now = Date.parse("2026-06-01T00:00:00Z");
  const deploys = [1, 2, 3, 4].map((day) => nameAt(now - day * DAY, "before-deploy"));
  const old = nameAt(now - 31 * DAY);
  assert.deepEqual(filesToDelete(["notes.txt", "x.dump.gpg", old, ...deploys], now).sort(), [
    deploys[3],
    old,
  ]);
});

describe("backup and restore", { skip: skipWithoutDatabase }, () => {
  let dir: string;
  let key: ReturnType<typeof createGpgKey>;
  let source: TestDatabase;
  let file: string;
  const databases: TestDatabase[] = [];

  async function emptyDatabase() {
    const database = await createTestDatabase({ migrated: false });
    databases.push(database);
    return database.url;
  }
  async function query(url: string, sql: string) {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      return (await client.query(sql)).rows;
    } finally {
      await client.end();
    }
  }

  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "vb-"));
    key = createGpgKey(dir);
    process.env.GNUPGHOME = key.home;
    source = await createTestDatabase();
    databases.push(source);
    await query(
      source.url,
      `INSERT INTO users (username, password_hash, recovery_hash)
       SELECT 'user' || n, 'secret-hash', 'other-hash' FROM generate_series(1, 5000) n`,
    );
    file = await backup({
      databaseUrl: source.url,
      dir: path.join(dir, "backups"),
      keyFile: key.publicKey,
      kind: "daily",
    });
  });
  after(async () => {
    delete process.env.GNUPGHOME;
    key.stop();
    for (const database of databases) await database.drop();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test("every row comes back, and devices are told to send newer data again", async () => {
    const target = await emptyDatabase();
    const counts = await restore(file, target);
    assert.equal(counts.users, 5000);
    const sql = "SELECT id, username, password_hash FROM users ORDER BY id";
    assert.deepEqual(await query(target, sql), await query(source.url, sql));
    const epoch = "SELECT data_epoch FROM users WHERE username = 'user1'";
    assert.notDeepEqual(await query(target, epoch), await query(source.url, epoch));
  });

  test("the file is private and unreadable without the private key", async () => {
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.ok(!fs.readFileSync(file).includes("PGDMP"));
    const otherHome = path.join(dir, "other");
    fs.mkdirSync(otherHome, { mode: 0o700 });
    process.env.GNUPGHOME = otherHome;
    try {
      await assert.rejects(restore(file, await emptyDatabase()), /gpg failed/);
    } finally {
      process.env.GNUPGHOME = key.home;
    }
  });

  test("a damaged file and a database with data are refused", async () => {
    const damaged = path.join(dir, path.basename(file));
    fs.writeFileSync(damaged, fs.readFileSync(file).subarray(0, -100));
    fs.copyFileSync(`${file}.json`, `${damaged}.json`);
    await assert.rejects(restore(damaged, await emptyDatabase()), /damaged/);
    await assert.rejects(restore(file, source.url), /not empty/);
  });

  test("a missing row is noticed", async () => {
    const changed = path.join(dir, "changed.dump.gpg");
    fs.copyFileSync(file, changed);
    const info = JSON.parse(fs.readFileSync(`${file}.json`, "utf8"));
    info.counts.users += 1;
    fs.writeFileSync(`${changed}.json`, JSON.stringify(info));
    await assert.rejects(restore(changed, await emptyDatabase()), /Row counts differ/);
  });

  test("a failed backup leaves no file and deletes no older one", async () => {
    const backups = path.join(dir, "failing");
    fs.mkdirSync(backups);
    fs.writeFileSync(path.join(backups, nameAt(0)), "old");
    const broken = path.join(dir, "broken.asc");
    fs.writeFileSync(broken, "not a key");
    await assert.rejects(
      backup({ databaseUrl: source.url, dir: backups, keyFile: broken, kind: "daily" }),
      /gpg failed/,
    );
    assert.deepEqual(fs.readdirSync(backups), [nameAt(0)]);
  });

  test("the nightly command writes a backup and hands it to the copy command", async () => {
    const copy = path.join(dir, "copy-backup");
    fs.writeFileSync(copy, `#!/bin/sh\ncp "$@" "${dir}/elsewhere/"\n`, { mode: 0o755 });
    fs.mkdirSync(path.join(dir, "elsewhere"));
    const run = (VOROOD_AUTH: string) =>
      promisify(execFile)(process.execPath, ["scripts/db/backup.mjs", "daily"], {
        env: {
          ...process.env,
          VOROOD_AUTH,
          DATABASE_URL: source.url,
          BACKUP_DIR: path.join(dir, "nightly"),
          BACKUP_KEY: key.publicKey,
          BACKUP_COPY_COMMAND: copy,
        },
      });
    assert.match((await run("off")).stdout, /nothing to back up/);
    assert.ok(!fs.existsSync(path.join(dir, "nightly")));
    await run("on");
    assert.equal(fs.readdirSync(path.join(dir, "elsewhere")).length, 2);
  });
});
