import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";

/** Starts the production build with these settings and reports what each address sees. */
async function askServer(port, settings, hosts) {
  const env = { ...process.env, ...settings };
  for (const key of ["VOROOD_AUTH", "APP_ORIGIN", "DATABASE_URL"]) {
    if (!(key in settings)) env[key] = "";
  }
  const server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
    { env, stdio: "ignore" },
  );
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
    for (let attempt = 0; ; attempt++) {
      try {
        await get("/api/health");
        break;
      } catch (error) {
        if (attempt > 60) throw error;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
    assert.equal((await get("/today")).status, 200);
    const answers = [];
    for (const headers of hosts) {
      const { status, body } = await get("/api/auth/session", headers);
      assert.equal(status, 200);
      const { enabled } = JSON.parse(body);
      // While accounts are off, the routes behave as if they did not exist. While on,
      // these requests have no Origin header and must be refused before any work.
      for (const name of ["signup", "login", "logout", "recover"]) {
        const answer = await send("POST", `/api/auth/${name}`, headers);
        assert.equal(answer.status, enabled ? 403 : 404, name);
      }
      answers.push(enabled);
    }
    return answers;
  } finally {
    server.kill();
    await new Promise((resolve) => server.once("exit", resolve));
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
