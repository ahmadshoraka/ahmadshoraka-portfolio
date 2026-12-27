import { createHash, timingSafeEqual } from "node:crypto";
import type { EnabledAuthConfig } from "./account-gate";
import { ApiError } from "./api-error";
import { countAttempt, limits } from "./attempts";
import { findPasswordProblem, parseUsername } from "./credentials";
import { getPool, inTransaction } from "./db";
import { hashPassword, verifyPassword } from "./password-hash";
import { createRecoveryCode, hashRecoveryCode } from "./recovery-code.mjs";
import { openSession, type SessionUser } from "./sessions";

type SignedIn = { user: SessionUser; token: string };
type SignedInWithCode = SignedIn & { recoveryCode: string };

function sameText(a: string, b: string): boolean {
  const digest = (text: string) => createHash("sha256").update(text.trim()).digest();
  return timingSafeEqual(digest(a), digest(b));
}

async function openNewSession(user: SessionUser, passwordHash: string): Promise<string> {
  const token = await openSession(user.id, passwordHash);
  if (!token) throw new ApiError(401, "wrong_credentials");
  return token;
}

export async function signUp(
  config: EnabledAuthConfig,
  address: string,
  input: { username: string; password: string; inviteCode: string },
): Promise<SignedInWithCode> {
  if (!config.inviteCode) throw new ApiError(403, "signup_closed");
  const inviteAccepted = await countAttempt(limits.wrongInvite(address));
  if (!sameText(input.inviteCode, config.inviteCode)) throw new ApiError(403, "wrong_invite");
  await inviteAccepted();

  const username = parseUsername(input.username);
  if (!username) throw new ApiError(400, "username_format");
  const problem = findPasswordProblem(input.password, username);
  if (problem) throw new ApiError(400, problem);

  const taken = await getPool().query("SELECT 1 FROM users WHERE username = $1", [username]);
  if (taken.rowCount) throw new ApiError(409, "username_taken");
  await countAttempt(limits.newAccount(address));

  const passwordHash = await hashPassword(input.password);
  const recoveryCode = createRecoveryCode();
  const { rows } = await getPool().query<SessionUser>(
    `INSERT INTO users (username, password_hash, recovery_hash) VALUES ($1, $2, $3)
     ON CONFLICT (username) DO NOTHING RETURNING id, username`,
    [username, passwordHash, hashRecoveryCode(recoveryCode)],
  );
  const user = rows[0];
  if (!user) throw new ApiError(409, "username_taken");
  return { user, token: await openNewSession(user, passwordHash), recoveryCode };
}

/** The same answer for an unknown username and a wrong password. */
export async function logIn(
  address: string,
  input: { username: string; password: string },
): Promise<SignedIn> {
  const username = parseUsername(input.username);
  const succeeded = await countAttempt(
    limits.wrongPassword(username ?? input.username.trim().toLowerCase(), address),
  );
  const { rows } = await getPool().query<SessionUser & { password_hash: string }>(
    "SELECT id, username, password_hash FROM users WHERE username = $1",
    [username],
  );
  const row = rows[0];
  const matches = await verifyPassword(input.password, row?.password_hash ?? null);
  if (!row || !matches) throw new ApiError(401, "wrong_credentials");
  const user = { id: row.id, username: row.username };
  const token = await openNewSession(user, row.password_hash);
  await succeeded();
  return { user, token };
}

export async function recover(
  address: string,
  input: { username: string; recoveryCode: string; newPassword: string },
): Promise<SignedInWithCode> {
  const username = parseUsername(input.username);
  const problem = findPasswordProblem(input.newPassword, username);
  if (problem) throw new ApiError(400, problem);

  const succeeded = await countAttempt(
    limits.wrongRecoveryCode(username ?? input.username.trim().toLowerCase(), address),
  );
  const usedHash = hashRecoveryCode(input.recoveryCode);
  const codeMatches = `(recovery_hash = $2 OR (temp_recovery_hash = $2 AND temp_recovery_expires_at > now()))`;
  const { rows } = await getPool().query<SessionUser>(
    `SELECT id, username FROM users WHERE username = $1 AND ${codeMatches}`,
    [username, usedHash],
  );
  const user = rows[0];
  if (!user) throw new ApiError(401, "wrong_recovery_code");

  const passwordHash = await hashPassword(input.newPassword);
  const recoveryCode = createRecoveryCode();
  await inTransaction(async (client) => {
    // Checked again here, so two requests cannot both use the same code.
    const updated = await client.query(
      `UPDATE users
          SET password_hash = $3, password_changed_at = now(), recovery_hash = $4,
              temp_recovery_hash = NULL, temp_recovery_expires_at = NULL
        WHERE id = $1 AND ${codeMatches}`,
      [user.id, usedHash, passwordHash, hashRecoveryCode(recoveryCode)],
    );
    if (updated.rowCount !== 1) throw new ApiError(401, "wrong_recovery_code");
    await client.query("DELETE FROM sessions WHERE user_id = $1", [user.id]);
  });
  const token = await openNewSession(user, passwordHash);
  await succeeded();
  return { user, token, recoveryCode };
}

/** Asks for the password again before a change that a borrowed, open phone must not allow. */
async function confirmPassword(
  user: SessionUser,
  address: string,
  password: string,
): Promise<string> {
  const succeeded = await countAttempt(limits.wrongPassword(user.username, address));
  const { rows } = await getPool().query<{ password_hash: string }>(
    "SELECT password_hash FROM users WHERE id = $1",
    [user.id],
  );
  const passwordHash = rows[0]?.password_hash ?? null;
  const matches = await verifyPassword(password, passwordHash);
  if (!passwordHash || !matches) throw new ApiError(403, "wrong_password");
  await succeeded();
  return passwordHash;
}

/** Signs out every device, then opens a new session for this one. */
export async function changePassword(
  user: SessionUser,
  address: string,
  input: { password: string; newPassword: string },
): Promise<string> {
  const problem = findPasswordProblem(input.newPassword, user.username);
  if (problem) throw new ApiError(400, problem);
  const oldHash = await confirmPassword(user, address, input.password);
  const newHash = await hashPassword(input.newPassword);
  await inTransaction(async (client) => {
    const updated = await client.query(
      `UPDATE users SET password_hash = $3, password_changed_at = now()
        WHERE id = $1 AND password_hash = $2`,
      [user.id, oldHash, newHash],
    );
    if (updated.rowCount !== 1) throw new ApiError(403, "wrong_password");
    await client.query("DELETE FROM sessions WHERE user_id = $1", [user.id]);
  });
  return openNewSession(user, newHash);
}

export async function renewRecoveryCode(
  user: SessionUser,
  address: string,
  password: string,
): Promise<string> {
  const passwordHash = await confirmPassword(user, address, password);
  const recoveryCode = createRecoveryCode();
  const { rowCount } = await getPool().query(
    `UPDATE users
        SET recovery_hash = $3, temp_recovery_hash = NULL, temp_recovery_expires_at = NULL
      WHERE id = $1 AND password_hash = $2`,
    [user.id, passwordHash, hashRecoveryCode(recoveryCode)],
  );
  if (rowCount !== 1) throw new ApiError(403, "wrong_password");
  return recoveryCode;
}

/** Every table with user data refers to users with ON DELETE CASCADE. */
export async function deleteAccount(
  user: SessionUser,
  address: string,
  password: string,
): Promise<void> {
  const passwordHash = await confirmPassword(user, address, password);
  const { rowCount } = await getPool().query(
    "DELETE FROM users WHERE id = $1 AND password_hash = $2",
    [user.id, passwordHash],
  );
  if (rowCount !== 1) throw new ApiError(403, "wrong_password");
}
