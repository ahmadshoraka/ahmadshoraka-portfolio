import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { after, before, beforeEach, describe, test } from "node:test";
import { promisify } from "node:util";
import { INVITE, PASSWORD, startTestApp, type TestApp } from "./test-app";
import { skipWithoutDatabase } from "./test-database";

const ORIGIN = "http://localhost:3000";
const NEW_PASSWORD = "chai-ba-nabat-dagh";

describe("accounts on localhost", { skip: skipWithoutDatabase }, () => {
  let app: TestApp;
  before(async () => {
    app = await startTestApp(ORIGIN);
  });
  after(() => app.stop());
  beforeEach(() => app.query("TRUNCATE users, sessions, auth_attempts CASCADE"));

  test("sign up, log out and log in again", async () => {
    const phone = app.browser();
    assert.deepEqual((await phone.call("session")).body, {
      enabled: true,
      signupOpen: true,
      user: null,
    });

    const created = await phone.signUp(" Ahmad ");
    assert.equal(created.status, 201);
    assert.equal(created.body.user.username, "ahmad");
    assert.match(created.body.recoveryCode, /^\w{5}(-\w{5}){3}$/);
    assert.equal((await phone.user())?.username, "ahmad");

    const oldCookie = phone.cookie;
    await phone.call("logout", {});
    assert.equal(phone.cookie, "");
    phone.cookie = oldCookie;
    assert.equal(await phone.user(), null, "a copied cookie must not work after logout");

    const back = await phone.logIn("AHMAD");
    assert.equal(back.status, 200);
    assert.deepEqual(back.body.user, created.body.user);
  });

  test("the localhost cookie is HttpOnly without Secure, and answers are never cached", async () => {
    const answer = await app.browser().signUp("ahmad");
    assert.match(
      answer.setCookie!,
      /^vorood_session=[\w-]{43}; Path=\/; Max-Age=5184000; HttpOnly; SameSite=Lax$/,
    );
    assert.equal(answer.headers.get("cache-control"), "no-store");
  });

  test("nothing secret is stored in readable form", async () => {
    const phone = app.browser("10.9.8.7");
    const { recoveryCode } = (await phone.signUp("ahmad")).body;
    await phone.logIn("typed-by-mistake", "wrong-password-here");
    const token = phone.cookie.split("=")[1];
    const dump = JSON.stringify([
      await app.query("SELECT * FROM users"),
      await app.query("SELECT user_id, encode(token_hash, 'escape') AS t FROM sessions"),
      await app.query("SELECT * FROM auth_attempts"),
    ]);
    for (const secret of [PASSWORD, recoveryCode, token, "typed-by-mistake", "10.9.8.7"]) {
      assert.ok(!dump.includes(secret), secret);
    }
  });

  test("sign-up needs the invite code, a good password and a free name", async () => {
    const phone = app.browser();
    const signUp = async (change: object) => {
      const { status, body } = await phone.call("signup", {
        username: "ahmad",
        password: PASSWORD,
        inviteCode: INVITE,
        ...change,
      });
      return [status, body.error];
    };
    assert.deepEqual(await signUp({ inviteCode: "guess" }), [403, "wrong_invite"]);
    assert.deepEqual(await signUp({ username: "احمد\u200b" }), [400, "username_format"]);
    assert.deepEqual(await signUp({ password: "1234567890" }), [400, "password_common"]);
    assert.deepEqual(await signUp({ password: 5 }), [400, "invalid_body"]);
    assert.deepEqual(await signUp({}), [201, undefined]);
    assert.deepEqual(await signUp({ username: "Ahmad" }), [409, "username_taken"]);
  });

  test("a Persian name is one account however the keyboard types it", async () => {
    const phone = app.browser();
    const created = await phone.signUp("علی‌رضا_۱۳۸۰");
    assert.equal(created.status, 201);
    assert.equal(created.body.user.username, "علیرضا_1380");
    assert.equal((await app.browser().signUp("عليرضا_1380")).status, 409);
    assert.equal((await app.browser().signUp("علیرضا_١٣٨٠")).status, 409);
    assert.equal((await app.browser().logIn("عَليرضا_١٣٨٠")).status, 200);
    assert.equal((await app.browser().logIn("علی\u200fرضا_1380")).status, 401);

    const recovered = await app.browser().call("recover", {
      username: "علي‌رضا_1380",
      recoveryCode: created.body.recoveryCode,
      newPassword: NEW_PASSWORD,
    });
    assert.equal(recovered.status, 200);
  });

  test("the ways of typing one name share its wrong-password limit", async () => {
    await app.browser().signUp("کیان");
    const attacker = app.browser("10.0.0.66");
    for (const typed of ["کیان", "كيان", "کیـان", "كیان", "کيان"]) {
      assert.equal((await attacker.logIn(typed, "wrong-password-here")).status, 401, typed);
    }
    assert.equal((await attacker.logIn("کیان")).status, 429);
  });

  test("two sign-ups with one name at the same moment make one account", async () => {
    const answers = await Promise.all([app.browser().signUp("ahmad"), app.browser().signUp("ahmad")]);
    assert.deepEqual(answers.map((answer) => answer.status).sort(), [201, 409]);
  });

  test("an unknown name and a wrong password look the same", async () => {
    await app.browser().signUp("ahmad");
    const timed = async (username: string) => {
      const start = performance.now();
      const { status, body } = await app.browser("10.0.0.2").logIn(username, "wrong-password-here");
      return { status, body, ms: performance.now() - start };
    };
    const known = await timed("ahmad");
    const unknown = await timed("nobody");
    assert.deepEqual([known.status, known.body], [401, { error: "wrong_credentials" }]);
    assert.deepEqual([unknown.status, unknown.body], [known.status, known.body]);
    assert.ok(unknown.ms > known.ms / 3, "an unknown name must not answer much faster");
  });

  test("five wrong passwords block that name on that address only", async () => {
    await app.browser().signUp("ahmad");
    const attacker = app.browser("10.0.0.66");
    const tries = await Promise.all(
      Array.from({ length: 12 }, () => attacker.logIn("ahmad", "wrong-password-here")),
    );
    const count = (status: number) => tries.filter((answer) => answer.status === status).length;
    assert.deepEqual([count(401), count(429)], [5, 7], "tries sent together must count too");

    const blocked = await attacker.logIn("ahmad");
    assert.equal(blocked.status, 429);
    const wait = Number(blocked.headers.get("retry-after"));
    assert.ok(wait > 14 * 60 && wait <= 15 * 60);
    assert.equal(blocked.body.retryAfter, wait);

    assert.equal((await app.browser("10.0.0.7").logIn("ahmad")).status, 200);
    await app.query("UPDATE auth_attempts SET attempted_at = attempted_at - interval '16 minutes'");
    assert.equal((await attacker.logIn("ahmad")).status, 200);
  });

  test("many addresses together cannot keep guessing one name", async () => {
    await app.browser().signUp("ahmad");
    for (let i = 0; i < 20; i++) {
      const { status } = await app.browser(`10.1.0.${i}`).logIn("ahmad", "wrong-password-here");
      assert.equal(status, 401);
    }
    assert.equal((await app.browser("10.1.1.1").logIn("ahmad")).status, 429);
  });

  test("one address cannot try many names or invite codes", async () => {
    const attacker = app.browser("10.0.0.66");
    for (let i = 0; i < 15; i++) {
      assert.equal((await attacker.logIn(`name${i}`, "wrong-password-here")).status, 401);
      assert.equal(
        (await attacker.call("signup", { username: "x", password: "x", inviteCode: `${i}` })).status,
        403,
      );
    }
    assert.equal((await attacker.logIn("name99")).status, 429);
    assert.equal((await attacker.signUp("friend")).status, 429);
  });

  test("wrong invite codes are limited in total, whatever address they claim", async () => {
    const guess = (address: string, inviteCode: string) =>
      app.browser(address).call("signup", { username: "ahmad", password: PASSWORD, inviteCode });
    for (let i = 0; i < 100; i++) {
      assert.equal((await guess(`10.2.0.${i}`, `guess${i}`)).status, 403);
    }
    assert.equal((await guess("10.2.1.1", "guess")).status, 429);
    assert.equal((await guess("10.2.1.2", INVITE)).status, 429);
    await app.query("UPDATE auth_attempts SET attempted_at = attempted_at - interval '61 minutes'");
    assert.equal((await guess("10.2.1.2", INVITE)).status, 201);
  });

  test("wrong logins are limited in total, whatever name and address they use", async () => {
    const phone = app.browser();
    await phone.signUp("ahmad");
    for (let i = 0; i < 3; i++) assert.equal((await phone.logIn("ahmad")).status, 200);
    const total = async () =>
      (await app.query("SELECT 1 FROM auth_attempts WHERE bucket LIKE 'login-total:%'")).length;
    assert.equal(await total(), 0, "correct logins must not count");

    assert.equal((await app.browser("10.3.0.1").logIn("name1", "wrong-password-here")).status, 401);
    // Hashing 200 passwords would take too long, so most of the tries are written directly.
    await app.query(
      `INSERT INTO auth_attempts (bucket)
       SELECT bucket FROM auth_attempts, generate_series(1, 198) WHERE bucket LIKE 'login-total:%'`,
    );
    assert.equal((await app.browser("10.3.0.2").logIn("name2", "wrong-password-here")).status, 401);
    assert.equal(await total(), 200);
    assert.equal((await app.browser("10.3.0.3").logIn("name3", "wrong-password-here")).status, 429);
    assert.equal((await app.browser("10.3.0.4").logIn("ahmad")).status, 429);
    assert.equal((await phone.user())?.username, "ahmad", "open sessions must keep working");

    await app.query("UPDATE auth_attempts SET attempted_at = attempted_at - interval '16 minutes'");
    assert.equal((await app.browser("10.3.0.4").logIn("ahmad")).status, 200);
  });

  test("requests without an address share one limit", async () => {
    for (let i = 0; i < 30; i++) {
      const answer = await app.browser(null).call("signup", {
        username: "x",
        password: "x",
        inviteCode: `guess${i}`,
      });
      assert.equal(answer.status, 403);
    }
    assert.equal((await app.browser(null).signUp("ahmad")).status, 429);
    assert.equal((await app.browser("10.0.0.2").signUp("ahmad")).status, 201);
  });

  test("correct logins never use up the limit", async () => {
    const phone = app.browser();
    await phone.signUp("ahmad");
    for (let i = 0; i < 4; i++) await phone.logIn("ahmad", "wrong-password-here");
    for (let i = 0; i < 6; i++) assert.equal((await phone.logIn("ahmad")).status, 200);
    assert.equal((await phone.logIn("ahmad", "wrong-password-here")).status, 401);
  });

  test("the recovery code sets a new password once and signs out every device", async () => {
    const phone = app.browser();
    const laptop = app.browser("10.0.0.2");
    const { recoveryCode } = (await phone.signUp("ahmad")).body;
    await laptop.logIn("ahmad");

    const stranger = app.browser("10.0.0.3");
    const recover = (code: string, newPassword = NEW_PASSWORD, username = "ahmad") =>
      stranger.call("recover", { username, recoveryCode: code, newPassword });
    const wrong = await recover("AAAAA-AAAAA-AAAAA-AAAAA");
    assert.deepEqual([wrong.status, wrong.body.error], [401, "wrong_recovery_code"]);
    const unknown = await recover(recoveryCode, NEW_PASSWORD, "nobody");
    assert.deepEqual([unknown.status, unknown.body], [wrong.status, wrong.body]);
    assert.equal((await recover(recoveryCode, "1234567890")).body.error, "password_common");

    const typed = recoveryCode.toLowerCase().replaceAll("-", " ");
    const together = await Promise.all([recover(typed), recover(typed)]);
    assert.deepEqual(together.map((answer) => answer.status).sort(), [200, 401]);
    const done = together.find((answer) => answer.status === 200)!;
    assert.notEqual(done.body.recoveryCode, recoveryCode);

    assert.equal(await phone.user(), null);
    assert.equal(await laptop.user(), null);
    assert.equal((await laptop.logIn("ahmad")).status, 401);
    assert.equal((await laptop.logIn("ahmad", NEW_PASSWORD)).status, 200);
    assert.equal((await recover(recoveryCode)).status, 401);
    assert.equal((await recover(done.body.recoveryCode)).status, 200);
  });

  test("the server command makes a one-hour code", async () => {
    await app.browser().signUp("ahmad");
    const run = (username: string) =>
      promisify(execFile)(process.execPath, ["scripts/db/recovery-code.mjs", username], {
        env: { ...process.env, DATABASE_URL: app.database.url },
      });
    const makeCode = async () => (await run("Ahmad")).stdout.match(/\w{5}(-\w{5}){3}/)![0];
    const recover = (recoveryCode: string) =>
      app.browser().call("recover", { username: "ahmad", recoveryCode, newPassword: NEW_PASSWORD });

    const expired = await makeCode();
    await app.query("UPDATE users SET temp_recovery_expires_at = now() - interval '1 second'");
    assert.equal((await recover(expired)).status, 401);

    const code = await makeCode();
    assert.equal((await recover(code)).status, 200);
    assert.equal((await recover(code)).status, 401);
    await assert.rejects(run("nobody"), /There is no account named nobody/);
    await assert.rejects(run("a b"), /not a valid username/);

    await app.browser().signUp("علیرضا");
    const persian = (await run("عليرضا")).stdout;
    assert.match(persian, /One-time code for علیرضا/);
    const persianCode = persian.match(/\w{5}(-\w{5}){3}/)![0];
    const recovered = await app
      .browser()
      .call("recover", { username: "علی‌رضا", recoveryCode: persianCode, newPassword: NEW_PASSWORD });
    assert.equal(recovered.status, 200);
  });

  test("changing the password needs the old one and signs out other devices", async () => {
    const phone = app.browser();
    const laptop = app.browser("10.0.0.2");
    await phone.signUp("ahmad");
    await laptop.logIn("ahmad");
    const change = (password: string, newPassword: string) =>
      phone.call("account/password", { password, newPassword });
    assert.deepEqual((await change("wrong-password-here", NEW_PASSWORD)).status, 403);
    assert.equal((await change(PASSWORD, "Ahmad123456")).body.error, "password_is_username");
    assert.equal((await change(PASSWORD, NEW_PASSWORD)).status, 200);
    assert.equal((await phone.user())?.username, "ahmad");
    assert.equal(await laptop.user(), null);
    assert.equal((await laptop.logIn("ahmad")).status, 401);
    assert.equal((await laptop.logIn("ahmad", NEW_PASSWORD)).status, 200);
  });

  test("a new recovery code replaces the old one", async () => {
    const phone = app.browser();
    const old = (await phone.signUp("ahmad")).body.recoveryCode;
    assert.equal((await phone.call("account/recovery-code", { password: "wrong" })).status, 403);
    const fresh = (await phone.call("account/recovery-code", { password: PASSWORD })).body.recoveryCode;
    const recover = (recoveryCode: string) =>
      app.browser().call("recover", { username: "ahmad", recoveryCode, newPassword: NEW_PASSWORD });
    assert.equal((await recover(old)).status, 401);
    assert.equal((await recover(fresh)).status, 200);
  });

  test("deleting an account needs the password and removes only that person", async () => {
    const phone = app.browser();
    const friend = app.browser("10.0.0.2");
    await phone.signUp("ahmad");
    await friend.signUp("sara");
    assert.equal((await phone.call("account/delete", { password: "wrong" })).status, 403);
    const deleted = await phone.call("account/delete", { password: PASSWORD });
    assert.deepEqual([deleted.status, phone.cookie], [200, ""]);
    assert.deepEqual(await app.query("SELECT username FROM users"), [{ username: "sara" }]);
    assert.equal((await friend.user())?.username, "sara");
    assert.equal((await phone.logIn("ahmad")).status, 401);
  });

  test("account changes need a session, and guessing the password there is limited", async () => {
    const phone = app.browser();
    for (const name of ["password", "recovery-code", "delete"]) {
      const { status, body } = await phone.call(`account/${name}`, { password: PASSWORD });
      assert.deepEqual([status, body.error], [401, "signed_out"], name);
    }
    await phone.signUp("ahmad");
    for (let i = 0; i < 5; i++) {
      assert.equal((await phone.call("account/delete", { password: `wrong${i}` })).status, 403);
    }
    assert.equal((await phone.call("account/delete", { password: PASSWORD })).status, 429);
    assert.equal((await phone.user())?.username, "ahmad");
  });

  test("a session ends after 60 days without use and is extended by use", async () => {
    const phone = app.browser();
    await phone.signUp("ahmad");
    assert.equal((await phone.call("session")).setCookie, null);

    await app.query(
      "UPDATE sessions SET last_used_at = now() - interval '59 days', expires_at = now() + interval '1 day'",
    );
    const renewed = await phone.call("session");
    assert.equal(renewed.body.user.username, "ahmad");
    assert.match(renewed.setCookie!, /Max-Age=5184000/);
    const [{ days }] = await app.query(
      "SELECT extract(day FROM expires_at - now())::int AS days FROM sessions",
    );
    assert.ok(days >= 59);

    await app.query("UPDATE sessions SET expires_at = now()");
    assert.equal(await phone.user(), null);
  });

  test("requests from other sites or addresses are refused", async () => {
    const phone = app.browser();
    const input = { username: "ahmad", password: PASSWORD, inviteCode: INVITE };
    for (const origin of ["https://evil.example", "null", "http://localhost:3001"]) {
      const { status, body } = await phone.call("signup", input, { origin });
      assert.deepEqual([status, body.error], [403, "wrong_origin"]);
    }
    for (const name of ["signup", "login", "logout", "recover"]) {
      const { status } = await phone.call(name, input, { host: "188.212.98.190" });
      assert.equal(status, 404, name);
    }
    assert.deepEqual((await phone.call("session", undefined, { host: "188.212.98.190" })).body, {
      enabled: false,
    });
    assert.deepEqual(await app.query("SELECT 1 FROM users"), []);
  });

  test("broken and oversized bodies are refused", async () => {
    const phone = app.browser();
    assert.equal((await phone.call("login", "{")).status, 400);
    assert.equal((await phone.call("login", JSON.stringify({ username: "a" }))).status, 400);
    assert.equal((await phone.call("login", "x".repeat(9000))).status, 413);
  });

  test("a database failure is reported without what the user typed", async (t) => {
    const phone = app.browser();
    const log = t.mock.method(console, "error", () => {});
    await app.query("ALTER TABLE users RENAME TO users_away");
    try {
      const { status, body } = await phone.logIn("ahmad", "typed-secret-words");
      assert.deepEqual([status, body], [503, { error: "unavailable" }]);
    } finally {
      await app.query("ALTER TABLE users_away RENAME TO users");
    }
    const logged = JSON.stringify(log.mock.calls.map((call) => call.arguments));
    assert.match(logged, /POST \/api\/auth\/login failed: 42P01/);
    assert.doesNotMatch(logged, /typed-secret-words|ahmad"/);
  });
});
