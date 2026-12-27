import assert from "node:assert/strict";
import { test } from "node:test";
import { worksOffline } from "@/lib/server/offline";

const IP = "188.212.98.190";
const at = (scheme: string, host: string) => new Headers({ host, "x-forwarded-proto": scheme });
const live = { NODE_ENV: "production", APP_ORIGIN: `https://${IP}` };

test("the app opens offline only at its current address", () => {
  assert.equal(worksOffline(at("https", IP), live), true);
  assert.equal(worksOffline(at("http", IP), live), false);
  assert.equal(worksOffline(at("https", "other.example"), live), false);
});

test("after a move to a domain, the old address lets go of its visitors", () => {
  const moved = {
    ...live,
    APP_ORIGIN: "https://vorood.example",
    OLD_ORIGINS: `http://${IP} https://${IP}`,
  };
  assert.equal(worksOffline(at("https", "vorood.example"), moved), true);
  assert.equal(worksOffline(at("https", IP), moved), false);
});

test("it can be switched off, and is off without an address or in development", () => {
  assert.equal(worksOffline(at("https", IP), { ...live, VOROOD_OFFLINE: "off" }), false);
  assert.equal(worksOffline(at("https", IP), { ...live, APP_ORIGIN: undefined }), false);
  assert.equal(worksOffline(at("https", IP), { ...live, NODE_ENV: "development" }), false);
});
