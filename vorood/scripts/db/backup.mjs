import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";

const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_DAILY = 7;
const KEEP_WEEKLY = 3;
const KEEP_BEFORE_DEPLOY = 3;
/** The privacy page promises that deleted data is gone from backups after 30 days. */
const MAX_AGE_DAYS = 29;
const FILE = /^vorood-(daily|before-deploy)-(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})Z\.dump\.gpg$/;

/** Connection settings as variables, because every user can read command lines. */
export function connectionEnv(connectionString) {
  const url = new URL(connectionString);
  return {
    PGHOST: decodeURIComponent(url.hostname) || "127.0.0.1",
    PGPORT: url.port || "5432",
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
  };
}

/** Resolves when the program ends well; otherwise rejects with what it printed. */
function finished(child) {
  let errors = "";
  child.stderr.on("data", (chunk) => (errors += chunk));
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${path.basename(child.spawnfile)} failed: ${errors.trim() || code}`));
    });
  });
}

/** Runs `from | to`. If either one stops early, the other one stops as well. */
export async function runPiped(from, to) {
  const results = await Promise.allSettled([
    finished(from),
    finished(to),
    pipeline(from.stdout, to.stdin),
  ]);
  const errors = results.filter((result) => result.status === "rejected");
  if (errors.length > 0) throw new Error(errors.map(({ reason }) => reason.message).join("\n"));
}

/** @returns {Promise<Record<string, number>>} */
export async function countRows(client) {
  const { rows: tables } = await client.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
  );
  /** @type {Record<string, number>} */
  const counts = {};
  for (const { tablename } of tables) {
    const { rows } = await client.query(
      `SELECT count(*)::int AS n FROM ${pg.escapeIdentifier(tablename)}`,
    );
    counts[tablename] = rows[0].n;
  }
  return counts;
}

/**
 * Which backup files to delete: keeps the last 7 daily ones, then the newest of
 * each of the 3 weeks before them, and nothing older than 29 days.
 */
export function filesToDelete(names, now = Date.now()) {
  const files = names
    .map((name) => ({ name, match: FILE.exec(name) }))
    .filter(({ match }) => match)
    .map(({ name, match: [, kind, day, h, m, s] }) => {
      const time = Date.parse(`${day}T${h}:${m}:${s}Z`);
      return { name, kind, time };
    })
    .sort((a, b) => b.time - a.time);
  const keep = new Set();
  const daily = files.filter((file) => file.kind === "daily");
  for (const file of daily.slice(0, KEEP_DAILY)) keep.add(file.name);
  const weeks = new Set();
  for (const file of daily.slice(KEEP_DAILY)) {
    const week = Math.floor(file.time / (7 * DAY_MS));
    if (weeks.has(week) || weeks.size === KEEP_WEEKLY) continue;
    weeks.add(week);
    keep.add(file.name);
  }
  const beforeDeploy = files.filter((file) => file.kind === "before-deploy");
  for (const file of beforeDeploy.slice(0, KEEP_BEFORE_DEPLOY)) keep.add(file.name);
  return files
    .filter((file) => !keep.has(file.name) || now - file.time > MAX_AGE_DAYS * DAY_MS)
    .map((file) => file.name);
}

/**
 * Writes an encrypted dump and, next to it, the row counts from the same moment.
 * Only the public key is needed here; the server cannot open its own backups.
 */
export async function backup({ databaseUrl, dir, keyFile, kind }) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/\.\d+Z$/, "Z").replaceAll(":", "");
  const file = path.join(dir, `vorood-${kind}-${stamp}.dump.gpg`);
  const partial = `${file}.partial`;
  const gpgHome = fs.mkdtempSync(path.join(os.tmpdir(), "vorood-gpg-"));
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const { rows } = await client.query("SELECT pg_export_snapshot() AS id");
    const counts = await countRows(client);
    const dump = spawn(
      "pg_dump",
      ["--format=custom", "--no-owner", "--no-privileges", `--snapshot=${rows[0].id}`],
      { env: { ...process.env, ...connectionEnv(databaseUrl) }, stdio: ["ignore", "pipe", "pipe"] },
    );
    const gpg = spawn(
      "gpg",
      ["--homedir", gpgHome, "--batch", "--yes", "--trust-model", "always"].concat(
        ["--recipient-file", keyFile, "--output", partial, "--encrypt"],
      ),
      { stdio: ["pipe", "ignore", "pipe"] },
    );
    await runPiped(dump, gpg);

    const content = fs.readFileSync(partial);
    const sha256 = createHash("sha256").update(content).digest("hex");
    fs.writeFileSync(`${file}.json`, `${JSON.stringify({ sha256, counts }, null, 1)}\n`, { mode: 0o600 });
    fs.chmodSync(partial, 0o600);
    fs.renameSync(partial, file);
  } finally {
    await client.end();
    fs.rmSync(partial, { force: true });
    fs.rmSync(gpgHome, { recursive: true, force: true });
  }
  // Only after a new backup exists, so a run of failures never empties the folder.
  for (const name of filesToDelete(fs.readdirSync(dir))) {
    fs.rmSync(path.join(dir, name));
    fs.rmSync(path.join(dir, `${name}.json`), { force: true });
  }
  return file;
}

async function main() {
  const { DATABASE_URL, VOROOD_AUTH, BACKUP_DIR, BACKUP_KEY, BACKUP_COPY_COMMAND } = process.env;
  const kind = process.argv[2] ?? "daily";
  if (!["daily", "before-deploy"].includes(kind)) throw new Error("Use: daily | before-deploy");
  if (VOROOD_AUTH !== "on") {
    console.log("Accounts are off; there is nothing to back up.");
    return;
  }
  if (!DATABASE_URL || !BACKUP_DIR || !BACKUP_KEY) {
    throw new Error("DATABASE_URL, BACKUP_DIR and BACKUP_KEY must be set.");
  }
  const file = await backup({ databaseUrl: DATABASE_URL, dir: BACKUP_DIR, keyFile: BACKUP_KEY, kind });
  console.log(`Backup written: ${file}`);
  if (kind !== "daily") return;
  if (!BACKUP_COPY_COMMAND || !fs.existsSync(BACKUP_COPY_COMMAND)) {
    console.warn("This backup exists only on this server: BACKUP_COPY_COMMAND is missing.");
    return;
  }
  const copy = spawn(BACKUP_COPY_COMMAND, [file, `${file}.json`], { stdio: ["ignore", "inherit", "pipe"] });
  await finished(copy);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
