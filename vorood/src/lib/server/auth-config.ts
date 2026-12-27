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

function parseOrigin(text: string): URL | null {
  const url = URL.canParse(text) ? new URL(text) : null;
  return url?.origin === text.replace(/\/$/, "").toLowerCase() ? url : null;
}

/** The address in use. Next fills in the scheme itself when no proxy did. */
export function requestOrigin(headers: Pick<Headers, "get">): string {
  const scheme = headers.get("x-forwarded-proto")?.split(",")[0].trim();
  return `${scheme}://${headers.get("host")?.toLowerCase()}`;
}

/**
 * Where the app is now, and the addresses it has left: plain HTTP on the same host,
 * and those in OLD_ORIGINS. Browsers keep saved meals per address, so an old address
 * stays open and offers to move them; a redirect would hide them. This does not
 * depend on accounts being on.
 */
export function readAddresses(env: Env = process.env): { current: string; old: string[] } | null {
  const url = parseOrigin(env.APP_ORIGIN ?? "");
  if (!url) return null;
  const listed = (env.OLD_ORIGINS ?? "").split(/[\s,]+/).map((text) => parseOrigin(text)?.origin);
  const old = new Set([url.protocol === "https:" ? `http://${url.host}` : undefined, ...listed]);
  return {
    current: url.origin,
    old: [...old].filter((origin) => origin !== undefined && origin !== url.origin) as string[],
  };
}

/** The app's new address, for someone who opened it at an old one. */
export function findNewAddress(
  headers: Pick<Headers, "get">,
  env: Env = process.env,
): string | null {
  const addresses = readAddresses(env);
  return addresses?.old.includes(requestOrigin(headers)) ? addresses.current : null;
}

/**
 * Accounts are off unless every condition holds. Passwords must never travel
 * over plain HTTP, so an HTTP origin only works on the developer's own machine.
 */
export function readAuthConfig(env: Env): AuthConfig {
  const off = (reason: string): AuthConfig => ({ enabled: false, reason });
  if (env.VOROOD_AUTH !== "on") return off("VOROOD_AUTH is not on");
  if (!env.APP_ORIGIN) return off("APP_ORIGIN is not set");
  const url = parseOrigin(env.APP_ORIGIN);
  if (!url) return off("APP_ORIGIN must be only a scheme and host, without a path");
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
