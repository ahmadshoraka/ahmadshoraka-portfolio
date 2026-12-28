import pg from "pg";
import { createRecoveryCode, hashRecoveryCode } from "../../src/lib/server/recovery-code.mjs";
import { parseUsername } from "../../src/lib/server/username.mjs";

/** For a friend who lost both the password and the recovery code. Valid for one hour, once. */
async function main() {
  const typed = process.argv[2];
  if (!typed?.trim()) throw new Error("Usage: npm run account:recovery-code -- <username>");
  const username = parseUsername(typed);
  if (!username) throw new Error(`There is no account named ${typed}: that is not a valid username.`);
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set.");
  const code = createRecoveryCode();
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const { rowCount } = await client.query(
      `UPDATE users
          SET temp_recovery_hash = $2, temp_recovery_expires_at = now() + interval '1 hour'
        WHERE username = $1`,
      [username, hashRecoveryCode(code)],
    );
    if (rowCount !== 1) throw new Error(`There is no account named ${username}.`);
  } finally {
    await client.end();
  }
  console.log(`One-time code for ${username}, valid for one hour: ${code}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
