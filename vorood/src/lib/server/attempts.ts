import { createHash } from "node:crypto";
import { ApiError } from "./api-error";
import { getPool, inTransaction } from "./db";

type Limit = { name: string; max: number; minutes: number; key: string };

const MINUTE_MS = 60_000;

// The "-total" limits have no address in them, so they still hold if a proxy
// mistake lets a client choose its own address. They are far above what a group
// of friends needs, because reaching one blocks everybody until it runs out.
export const limits = {
  wrongLogin: (username: string, address: string): Limit[] => [
    ...limits.wrongPassword(username, address),
    { name: "login-total", max: 200, minutes: 15, key: "" },
  ],
  wrongPassword: (username: string, address: string): Limit[] => [
    { name: "login-user-ip", max: 5, minutes: 15, key: `${username} ${address}` },
    { name: "login-user", max: 20, minutes: 60, key: username },
    { name: "ip", max: 30, minutes: 15, key: address },
  ],
  // Separate from passwords: people come here right after using up those tries.
  wrongRecoveryCode: (username: string, address: string): Limit[] => [
    { name: "recover-user-ip", max: 5, minutes: 15, key: `${username} ${address}` },
    { name: "recover-user", max: 20, minutes: 60, key: username },
    { name: "ip", max: 30, minutes: 15, key: address },
  ],
  wrongInvite: (address: string): Limit[] => [
    { name: "ip", max: 30, minutes: 15, key: address },
    { name: "invite-total", max: 100, minutes: 60, key: "" },
  ],
  newAccount: (address: string): Limit[] => [
    { name: "signup-ip", max: 20, minutes: 60, key: address },
  ],
};

function bucketOf(limit: Limit): string {
  return `${limit.name}:${createHash("sha256").update(limit.key).digest("base64url")}`;
}

/**
 * Counts this try before its result is known, so many tries sent at the same
 * moment cannot pass the limit. Call the returned function when it succeeds.
 */
export async function countAttempt(list: Limit[]): Promise<() => Promise<void>> {
  const entries = list
    .map((limit) => ({ ...limit, bucket: bucketOf(limit) }))
    .sort((a, b) => (a.bucket < b.bucket ? -1 : 1));
  const buckets = entries.map((entry) => entry.bucket);

  const ids = await inTransaction(async (client) => {
    for (const { bucket, max, minutes } of entries) {
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [bucket]);
      // The try that must expire before there is room for one more.
      const { rows } = await client.query<{ wait_ms: string }>(
        `SELECT extract(epoch FROM attempted_at + make_interval(mins => $2) - now()) * 1000 AS wait_ms
           FROM auth_attempts
          WHERE bucket = $1 AND attempted_at > now() - make_interval(mins => $2)
          ORDER BY attempted_at DESC
         OFFSET $3 LIMIT 1`,
        [bucket, minutes, max - 1],
      );
      if (rows[0]) {
        const waitMs = Math.min(Number(rows[0].wait_ms), minutes * MINUTE_MS);
        throw new ApiError(429, "too_many_attempts", {
          retryAfter: Math.max(1, Math.ceil(waitMs / 1000)),
        });
      }
    }
    await client.query(
      `DELETE FROM auth_attempts WHERE id IN (
         SELECT id FROM auth_attempts WHERE attempted_at < now() - interval '1 day'
         FOR UPDATE SKIP LOCKED)`,
    );
    const { rows } = await client.query<{ id: string }>(
      "INSERT INTO auth_attempts (bucket) SELECT unnest($1::text[]) RETURNING id",
      [buckets],
    );
    return rows.map((row) => row.id);
  });

  const forPair = entries.find((entry) => entry.name.endsWith("-user-ip"))?.bucket ?? null;
  return async () => {
    await getPool().query("DELETE FROM auth_attempts WHERE id = ANY ($1::bigint[]) OR bucket = $2", [
      ids,
      forPair,
    ]);
  };
}
