import { createHash, randomBytes } from "node:crypto";
import type { EnabledAuthConfig } from "./account-gate";
import { getPool } from "./db";

const SESSION_DAYS = 60;

export type SessionUser = { id: string; username: string };

function hashToken(token: string): Buffer {
  return createHash("sha256").update(token).digest();
}

export function createToken(): { token: string; tokenHash: Buffer } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

function readToken(request: Request, config: EnabledAuthConfig): string | null {
  for (const part of request.headers.get("cookie")?.split(";") ?? []) {
    const [name, value] = part.trim().split("=", 2);
    if (name === config.cookieName && value) return value;
  }
  return null;
}

function cookie(config: EnabledAuthConfig, value: string, maxAge: number): string {
  const secure = config.secure ? "; Secure" : "";
  return `${config.cookieName}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}

export function setSessionCookie(response: Response, config: EnabledAuthConfig, token: string) {
  response.headers.append("Set-Cookie", cookie(config, token, SESSION_DAYS * 24 * 60 * 60));
}

export function clearSessionCookie(response: Response, config: EnabledAuthConfig) {
  response.headers.append("Set-Cookie", cookie(config, "", 0));
}

/**
 * Opens a session only while the password that was just checked is still the
 * current one. Otherwise a login running next to a password reset could survive it.
 */
export async function openSession(userId: string, passwordHash: string): Promise<string | null> {
  const { token, tokenHash } = createToken();
  const { rowCount } = await getPool().query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     SELECT $1, id, now() + make_interval(days => $4)
       FROM users WHERE id = $2 AND password_hash = $3 FOR SHARE`,
    [tokenHash, userId, passwordHash, SESSION_DAYS],
  );
  await getPool().query(
    `DELETE FROM sessions WHERE token_hash IN (
       SELECT token_hash FROM sessions WHERE expires_at < now() FOR UPDATE SKIP LOCKED)`,
  );
  return rowCount === 1 ? token : null;
}

export type ActiveSession = { user: SessionUser; keepAlive: (response: Response) => void };

export async function findSession(
  request: Request,
  config: EnabledAuthConfig,
): Promise<ActiveSession | null> {
  const token = readToken(request, config);
  if (!token) return null;
  const { rows } = await getPool().query<SessionUser & { stale: boolean }>(
    `SELECT users.id, username, last_used_at < now() - interval '1 day' AS stale
       FROM sessions JOIN users ON users.id = user_id
      WHERE token_hash = $1 AND expires_at > now()`,
    [hashToken(token)],
  );
  if (!rows[0]) return null;
  const { stale, ...user } = rows[0];
  // Written at most once a day, not on every request.
  if (stale) {
    await getPool().query(
      `UPDATE sessions SET last_used_at = now(), expires_at = now() + make_interval(days => $2)
        WHERE token_hash = $1`,
      [hashToken(token), SESSION_DAYS],
    );
  }
  return {
    user,
    keepAlive: (response) => {
      if (stale) setSessionCookie(response, config, token);
    },
  };
}

export async function closeSession(request: Request, config: EnabledAuthConfig): Promise<void> {
  const token = readToken(request, config);
  if (!token) return;
  await getPool().query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
}
