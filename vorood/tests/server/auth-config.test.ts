import assert from "node:assert/strict";
import { test } from "node:test";
import { accountsFor } from "@/lib/server/account-gate";
import { findNewAddress, readAuthConfig } from "@/lib/server/auth-config";

const DATABASE_URL = "postgres://user@127.0.0.1/vorood";
const on = (APP_ORIGIN: string) => readAuthConfig({ VOROOD_AUTH: "on", APP_ORIGIN, DATABASE_URL });

function request(headers: Record<string, string>): Request {
  return new Request("http://internal/api/auth/session", { headers });
}

test("accounts are off by default", () => {
  assert.equal(readAuthConfig({}).enabled, false);
  assert.equal(readAuthConfig({ APP_ORIGIN: "https://vorood.example", DATABASE_URL }).enabled, false);
  assert.equal(readAuthConfig({ VOROOD_AUTH: "on", DATABASE_URL }).enabled, false);
  assert.equal(
    readAuthConfig({ VOROOD_AUTH: "on", APP_ORIGIN: "https://vorood.example" }).enabled,
    false,
  );
});

test("a public HTTP address can never turn accounts on", () => {
  for (const origin of [
    "http://188.212.98.190",
    "http://vorood.example",
    "http://localhost.evil.example",
    "http://127.0.0.1.evil.example",
    "http://0.0.0.0:3000",
    "ftp://localhost",
    "https://vorood.example/app",
    "https://user:pass@vorood.example",
    "vorood.example",
    "nonsense",
  ]) {
    assert.equal(on(origin).enabled, false, origin);
  }
});

test("HTTPS gets the locked-down cookie, localhost a plain one", () => {
  const live = on("https://vorood.example/");
  assert.ok(live.enabled);
  assert.deepEqual(
    [live.origin, live.secure, live.cookieName],
    ["https://vorood.example", true, "__Host-vorood_session"],
  );
  for (const origin of ["http://localhost:3000", "http://127.0.0.1:3000"]) {
    const local = on(origin);
    assert.ok(local.enabled);
    assert.deepEqual(
      [local.origin, local.secure, local.cookieName],
      [origin, false, "vorood_session"],
    );
  }
});

test("another address of the same server does not get accounts", () => {
  const live = on("https://vorood.example");
  const https = { "x-forwarded-proto": "https" };
  assert.ok(accountsFor(request({ host: "vorood.example", ...https }), live));
  assert.equal(accountsFor(request({ host: "188.212.98.190", ...https }), live), null);
  assert.equal(accountsFor(request({ host: "vorood.example", "x-forwarded-proto": "http" }), live), null);
  assert.equal(accountsFor(request({ host: "vorood.example" }), live), null);

  const local = on("http://localhost:3000");
  assert.ok(accountsFor(request({ host: "localhost:3000", "x-forwarded-proto": "http" }), local));
  assert.equal(accountsFor(request({ host: "188.212.98.190" }), local), null);
});

test("only visitors of another address hear about the new one", () => {
  const env = { APP_ORIGIN: "https://vorood.example" };
  assert.equal(findNewAddress("188.212.98.190", env), "https://vorood.example");
  assert.equal(findNewAddress("Vorood.example", env), null);
  assert.equal(findNewAddress("188.212.98.190", {}), null);
  assert.equal(findNewAddress("188.212.98.190", { APP_ORIGIN: "http://localhost:3000" }), null);
  assert.equal(findNewAddress("188.212.98.190", { APP_ORIGIN: "https://vorood.example/app" }), null);
});
