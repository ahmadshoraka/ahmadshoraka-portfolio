import pg from "pg";
import { getPool } from "@/lib/server/db";
import { createTestDatabase } from "./test-database";

type Route = (request: Request, context: unknown) => Promise<Response>;

export type Answer = {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
  headers: Headers;
  setCookie: string | null;
};

export const INVITE = "test-invite";
export const PASSWORD = "nan-o-panir-sabzi";

/** Calls the real route handlers over a database of their own. One app per test file. */
export async function startTestApp(origin: string) {
  const database = await createTestDatabase();
  Object.assign(process.env, {
    VOROOD_AUTH: "on",
    APP_ORIGIN: origin,
    DATABASE_URL: database.url,
    VOROOD_INVITE_CODE: INVITE,
  });
  const routes: Record<string, { GET?: Route; POST?: Route }> = {
    "account/password": await import("@/app/api/account/password/route"),
    "account/recovery-code": await import("@/app/api/account/recovery-code/route"),
    "account/delete": await import("@/app/api/account/delete/route"),
    "/sync": await import("@/app/api/sync/route"),
    signup: await import("@/app/api/auth/signup/route"),
    login: await import("@/app/api/auth/login/route"),
    logout: await import("@/app/api/auth/logout/route"),
    recover: await import("@/app/api/auth/recover/route"),
    session: await import("@/app/api/auth/session/route"),
  };
  const url = new URL(origin);

  /** One browser: keeps its cookie between calls. Null sends no address at all. */
  function browser(address: string | null = "10.0.0.1") {
    let cookie = "";
    async function call(
      name: string,
      body?: unknown,
      headers: Record<string, string> = {},
    ): Promise<Answer> {
      const method = body === undefined ? "GET" : "POST";
      const route = routes[name][method];
      if (!route) throw new Error(`${name} has no ${method} handler`);
      const request = new Request(`${origin}/api/${name.includes("/") ? name.replace(/^\//, "") : `auth/${name}`}`, {
        method,
        headers: {
          host: url.host,
          "x-forwarded-proto": url.protocol.slice(0, -1),
          ...(address === null ? {} : { "x-forwarded-for": address }),
          ...(method === "POST" ? { origin } : {}),
          ...(cookie ? { cookie } : {}),
          ...headers,
        },
        body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
      });
      const response = await route(request, undefined);
      const setCookie = response.headers.get("set-cookie");
      if (setCookie) cookie = /Max-Age=0/.test(setCookie) ? "" : setCookie.split(";")[0];
      return { status: response.status, body: await response.json(), headers: response.headers, setCookie };
    }
    return {
      call,
      get cookie() {
        return cookie;
      },
      set cookie(value: string) {
        cookie = value;
      },
      signUp: (username: string, password = PASSWORD) =>
        call("signup", { username, password, inviteCode: INVITE }),
      logIn: (username: string, password = PASSWORD) => call("login", { username, password }),
      user: async () => (await call("session")).body.user as { id: string; username: string } | null,
    };
  }

  return {
    database,
    browser,
    query: async (sql: string, values: unknown[] = []) => {
      const client = new pg.Client({ connectionString: database.url });
      await client.connect();
      try {
        return (await client.query(sql, values)).rows;
      } finally {
        await client.end();
      }
    },
    stop: async () => {
      await getPool().end();
      await database.drop();
    },
  };
}

export type TestApp = Awaited<ReturnType<typeof startTestApp>>;
