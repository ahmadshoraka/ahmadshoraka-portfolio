import assert from "node:assert/strict";
import http from "node:http";
import { startServer } from "./e2e-server.mjs";

const NOT_FOUND_TITLE = "<title>صفحه پیدا نشد | ورود</title>";

/** Starts the production build with these settings and reports what each address sees. */
async function askServer(port, settings, hosts) {
  const server = await startServer(port, settings);
  const send = (method, path, headers = {}) =>
    new Promise((resolve, reject) => {
      http
        .request({ host: "127.0.0.1", port, method, path, headers }, (response) => {
          let body = "";
          response.on("data", (chunk) => (body += chunk));
          response.on("end", () => resolve({ status: response.statusCode, body }));
        })
        .on("error", reject)
        .end();
    });
  const get = (path, headers) => send("GET", path, headers);
  try {
    assert.equal((await get("/today")).status, 200);
    const missing = await get("/no-such-page");
    assert.equal(missing.status, 404);
    assert.ok(missing.body.includes(NOT_FOUND_TITLE));
    const answers = [];
    for (const headers of hosts) {
      const { status, body } = await get("/api/auth/session", headers);
      assert.equal(status, 200);
      const { enabled } = JSON.parse(body);
      // While accounts are off, the routes behave as if they did not exist. While on,
      // these requests have no Origin header and must be refused before any work.
      for (const path of ["signup", "login", "logout", "recover"].map((n) => `auth/${n}`).concat(
        ["account/password", "account/recovery-code", "account/delete", "sync"],
      )) {
        const answer = await send("POST", `/api/${path}`, headers);
        assert.equal(answer.status, enabled ? 403 : 404, path);
      }
      for (const path of ["/login", "/signup", "/recover", "/account", "/connect", "/privacy"]) {
        const page = await get(path, headers);
        // Next.js has already sent status 200 when the page turns out not to exist.
        assert.equal(page.body.includes('content="noindex"'), !enabled, path);
        assert.ok(enabled || !page.body.includes("<form"), path);
        assert.equal(page.body.includes(NOT_FOUND_TITLE), !enabled, path);
      }
      answers.push(enabled);
    }
    return answers;
  } finally {
    await server.stop();
  }
}

const PORT = 3105;
const local = { host: `localhost:${PORT}` };
const ip = { host: "188.212.98.190" };
// Nothing listens here: these checks must not need a database.
const DATABASE_URL = "postgres://nobody@127.0.0.1:1/none";

assert.deepEqual(await askServer(PORT, {}, [local, ip]), [false, false]);
assert.deepEqual(
  await askServer(
    PORT,
    { VOROOD_AUTH: "on", APP_ORIGIN: "http://188.212.98.190", DATABASE_URL },
    [local, ip],
  ),
  [false, false],
);
assert.deepEqual(
  await askServer(
    PORT,
    { VOROOD_AUTH: "on", APP_ORIGIN: `http://localhost:${PORT}`, DATABASE_URL },
    [local, ip],
  ),
  [true, false],
);
assert.deepEqual(
  await askServer(
    PORT,
    { VOROOD_AUTH: "on", APP_ORIGIN: "https://vorood.example", DATABASE_URL },
    [
      { host: "vorood.example", "x-forwarded-proto": "https" },
      { host: "vorood.example" },
      { host: "188.212.98.190", "x-forwarded-proto": "https" },
    ],
  ),
  [true, false, false],
);
console.log("E2E AUTH SWITCH PASS");
