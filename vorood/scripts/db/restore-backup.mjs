import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { connectionEnv, countRows, runPiped } from "./backup.mjs";
import { createTempDatabase } from "./temp-database.mjs";

/** Restores into an empty database and proves that every row arrived. */
export async function restore(file, databaseUrl) {
  const expected = JSON.parse(fs.readFileSync(`${file}.json`, "utf8"));
  const sha256 = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
  if (sha256 !== expected.sha256) throw new Error("The backup file is damaged or incomplete.");

  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    if (Object.keys(await countRows(client)).length > 0) {
      throw new Error("The target database is not empty. Nothing was changed.");
    }
    // The private key comes from the keyring of the person running this.
    const gpg = spawn("gpg", ["--quiet", "--decrypt", file], { stdio: ["inherit", "pipe", "pipe"] });
    const env = { ...process.env, ...connectionEnv(databaseUrl) };
    const load = spawn(
      "pg_restore",
      ["--no-owner", "--no-privileges", "--exit-on-error", "--single-transaction"].concat(
        ["--dbname", env.PGDATABASE],
      ),
      { env, stdio: ["pipe", "ignore", "pipe"] },
    );
    await runPiped(gpg, load);

    const counts = await countRows(client);
    if (JSON.stringify(counts) !== JSON.stringify(expected.counts)) {
      throw new Error(
        `Row counts differ. Expected ${JSON.stringify(expected.counts)}, got ${JSON.stringify(counts)}.`,
      );
    }
    // Devices see the new value and send back what is newer than this backup.
    await client.query("UPDATE users SET data_epoch = gen_random_uuid()");
    return counts;
  } finally {
    await client.end();
  }
}

async function main() {
  const [file, flag] = process.argv.slice(2);
  if (!file || (flag && flag !== "--for-real")) {
    throw new Error(
      "Use: restore-backup.mjs <file>             tries it in a temporary database on TEST_DATABASE_URL\n" +
        "     restore-backup.mjs <file> --for-real  restores into the empty database at DATABASE_URL",
    );
  }
  const variable = flag ? "DATABASE_URL" : "TEST_DATABASE_URL";
  const url = process.env[variable];
  if (!url) throw new Error(`${variable} is not set.`);
  const temporary = flag ? null : await createTempDatabase(url, { migrated: false });
  try {
    const counts = await restore(path.resolve(file), temporary?.url ?? url);
    console.log(`${temporary ? "The backup can be restored" : "Restored"}: ${JSON.stringify(counts)}`);
  } finally {
    await temporary?.drop();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
