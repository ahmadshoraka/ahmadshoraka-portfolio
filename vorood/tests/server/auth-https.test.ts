import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { startTestApp, type TestApp } from "./test-app";
import { skipWithoutDatabase } from "./test-database";

describe("accounts on an HTTPS domain", { skip: skipWithoutDatabase }, () => {
  let app: TestApp;
  before(async () => {
    app = await startTestApp("https://vorood.example");
  });
  after(() => app.stop());

  test("the cookie is Secure and bound to this host", async () => {
    const phone = app.browser();
    const answer = await phone.signUp("ahmad");
    assert.equal(answer.status, 201);
    assert.match(
      answer.setCookie!,
      /^__Host-vorood_session=[\w-]{43}; Path=\/; Max-Age=5184000; HttpOnly; SameSite=Lax; Secure$/,
    );
    assert.equal((await phone.user())?.username, "ahmad");
    assert.match((await phone.call("logout", {})).setCookie!, /^__Host-.*Max-Age=0.*; Secure$/);
  });

  test("plain HTTP and the bare IP get no accounts", async () => {
    const phone = app.browser();
    const input = { username: "ahmad", password: "x" };
    assert.equal((await phone.call("login", input, { "x-forwarded-proto": "http" })).status, 404);
    assert.equal((await phone.call("login", input, { host: "188.212.98.190" })).status, 404);
  });
});
