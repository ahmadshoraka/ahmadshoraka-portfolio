import pg from "pg";
import { getAuthConfig } from "./auth-config";

// Kept on globalThis so dev reloads reuse the pool instead of leaking connections.
const shared = globalThis as typeof globalThis & { voroodPool?: pg.Pool };

/** Opens on first use, so the app builds and runs without a database. */
export function getPool(): pg.Pool {
  if (!shared.voroodPool) {
    const config = getAuthConfig();
    if (!config.enabled) throw new Error("The database is not available while accounts are off.");
    shared.voroodPool = new pg.Pool({
      connectionString: config.databaseUrl,
      max: 10,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
      statement_timeout: 10_000,
    });
    // Without a listener, a dropped idle connection would crash the server.
    shared.voroodPool.on("error", (error) => console.error("Database connection lost:", error.message));
  }
  return shared.voroodPool;
}

export async function inTransaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  let broken: Error | undefined;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch((rollbackError: Error) => {
      broken = rollbackError;
    });
    throw error;
  } finally {
    client.release(broken);
  }
}
