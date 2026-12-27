export type AuthConfig =
  | { enabled: false; reason: string }
  | {
      enabled: true;
      origin: string;
      host: string;
      secure: boolean;
      cookieName: string;
      databaseUrl: string;
      /** Null closes sign-up; existing accounts still work. */
      inviteCode: string | null;
    };

type Env = Record<string, string | undefined>;

/**
 * Accounts are off unless every condition holds. Passwords must never travel
 * over plain HTTP, so an HTTP origin only works on the developer's own machine.
 */
export function readAuthConfig(env: Env): AuthConfig {
  const off = (reason: string): AuthConfig => ({ enabled: false, reason });
  if (env.VOROOD_AUTH !== "on") return off("VOROOD_AUTH is not on");
  if (!env.APP_ORIGIN) return off("APP_ORIGIN is not set");

  let url: URL;
  try {
    url = new URL(env.APP_ORIGIN);
  } catch {
    return off("APP_ORIGIN is not a valid address");
  }
  if (url.origin !== env.APP_ORIGIN.replace(/\/$/, "").toLowerCase()) {
    return off("APP_ORIGIN must be only the scheme and host, without a path");
  }
  const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  const secure = url.protocol === "https:";
  if (!secure && !(url.protocol === "http:" && isLocal)) {
    return off("APP_ORIGIN must use https");
  }
  if (!env.DATABASE_URL) return off("DATABASE_URL is not set");

  return {
    enabled: true,
    origin: url.origin,
    host: url.host,
    secure,
    cookieName: secure ? "__Host-vorood_session" : "vorood_session",
    databaseUrl: env.DATABASE_URL,
    inviteCode: env.VOROOD_INVITE_CODE?.trim() || null,
  };
}

let cached: AuthConfig | undefined;

export function getAuthConfig(): AuthConfig {
  if (!cached) {
    cached = readAuthConfig(process.env);
    if (!cached.enabled && process.env.VOROOD_AUTH) {
      console.warn(`Accounts stay off: ${cached.reason}.`);
    }
  }
  return cached;
}
