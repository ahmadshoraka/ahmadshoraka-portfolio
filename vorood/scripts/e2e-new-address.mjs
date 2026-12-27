import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { createTempDatabase } from "./db/temp-database.mjs";
import { startServer } from "./e2e-server.mjs";

/**
 * The real nginx files with a real browser, in the order people will live it:
 * a diary on http://IP, moved to https://IP where accounts exist, then to a domain.
 */
const adminUrl = process.env.TEST_DATABASE_URL;
if (!adminUrl) {
  if (process.env.CI) throw new Error("TEST_DATABASE_URL is not set");
  console.log("E2E NEW ADDRESS SKIPPED: TEST_DATABASE_URL is not set");
  process.exit(0);
}

const APP_PORT = 3108;
const HTTP_PORT = 3180;
const HTTPS_PORT = 3443;
const DOMAIN = "vorood.example";
const IP = "188.212.98.190";
const HTTP_IP = `http://${IP}`;
const HTTPS_IP = `https://${IP}`;
const HTTPS_DOMAIN = `https://${DOMAIN}`;
const INVITE = "e2e-invite-code";
const PASSWORD = "nan-o-panir-sabzi";
const outDir = process.env.E2E_OUT_DIR || "/opt/cursor/artifacts";
fs.mkdirSync(outDir, { recursive: true });
const shot = (page, name) =>
  page.screenshot({ path: path.join(outDir, `${name}.png`), fullPage: true });

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vorood-nginx-"));
fs.chmodSync(dir, 0o755);
const deployFile = (name) =>
  fs.readFileSync(new URL(`../deploy/nginx/${name}`, import.meta.url), "utf8");
const names = `subjectAltName=DNS:${DOMAIN},IP:${IP}`;
execFileSync(
  "openssl",
  ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes"].concat(
    ["-days", "1", "-subj", `/CN=${DOMAIN}`, "-addext", names],
    ["-keyout", path.join(dir, "privkey.pem"), "-out", path.join(dir, "fullchain.pem")],
  ),
  { stdio: "ignore" },
);
fs.mkdirSync(path.join(dir, "snippets"));
fs.writeFileSync(
  path.join(dir, "snippets/vorood-proxy.conf"),
  deployFile("vorood-proxy.conf").replace("127.0.0.1:3000", `127.0.0.1:${APP_PORT}`),
);
fs.mkdirSync(path.join(dir, "acme/.well-known/acme-challenge"), { recursive: true });
fs.writeFileSync(path.join(dir, "acme/.well-known/acme-challenge/token"), "proof");

/** Only ports and paths differ from the server. */
async function startNginx(siteFile) {
  const site = deployFile(siteFile)
    .replace(/^\s*listen \[::\].*\n/gm, "")
    .replaceAll("listen 80", `listen 127.0.0.1:${HTTP_PORT}`)
    .replaceAll("listen 443", `listen 127.0.0.1:${HTTPS_PORT}`)
    .replace(/\/etc\/letsencrypt\/live\/[^/]+/g, dir)
    .replaceAll("/var/www/letsencrypt", path.join(dir, "acme"));
  const temp = ["client_body", "proxy", "fastcgi", "uwsgi", "scgi"]
    .map((name) => `${name}_temp_path ${dir}/${name};`)
    .join("\n");
  const config = path.join(dir, "nginx.conf");
  fs.writeFileSync(
    config,
    `daemon off;\npid ${dir}/nginx.pid;\nerror_log ${dir}/error.log;\nevents {}\n` +
      `http {\naccess_log ${dir}/access.log;\n${temp}\n${site}\n}\n`,
  );
  const args = ["-p", dir, "-c", config, "-e", path.join(dir, "error.log")];
  const env = { ...process.env, PATH: `${process.env.PATH}:/usr/sbin` };
  execFileSync("nginx", ["-t", ...args], { env, stdio: "pipe" });
  const nginx = spawn("nginx", args, { env, stdio: "ignore" });
  for (let attempt = 0; ; attempt++) {
    try {
      await send({ host: IP });
      return () =>
        new Promise((resolve) => {
          nginx.once("exit", resolve);
          nginx.kill();
        });
    } catch (error) {
      if (attempt > 40) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}

/** @param {{ secure?: boolean, host: string, path?: string, body?: object, headers?: object }} options */
function send({ secure = false, host, path: url = "/api/auth/session", body, headers = {} }) {
  return new Promise((resolve, reject) => {
    const request = (secure ? https : http).request(
      {
        host: "127.0.0.1",
        port: secure ? HTTPS_PORT : HTTP_PORT,
        // As in browsers: an IP address is not sent as a server name.
        servername: host === IP ? "" : host,
        rejectUnauthorized: false,
        path: url,
        method: body ? "POST" : "GET",
        headers: { host, "content-type": "application/json", ...headers },
      },
      (response) => {
        let text = "";
        response.on("data", (chunk) => (text += chunk));
        response.on("end", () =>
          resolve({ status: response.statusCode, headers: response.headers, text }),
        );
      },
    );
    request.on("error", reject);
    request.end(body && JSON.stringify(body));
  });
}

const session = async (options) => JSON.parse((await send(options)).text);
const field = (page, label) => page.getByLabel(label, { exact: true });
const press = (page, name) => page.getByRole("button", { name, exact: true }).click();
const heading = (page, name) => page.getByRole("heading", { name }).waitFor();
const notice = (page) => page.getByRole("region", { name: "نشانی تازه ورود" });
const readAll = (page) => page.evaluate(() => ({ ...localStorage }));
const read = (page, key) =>
  page.evaluate((name) => JSON.parse(localStorage.getItem(name)), `vorood.${key}.v1`);
const sorted = (meals) => [...meals].sort((a, b) => a.id.localeCompare(b.id));
const diary = async (page) => sorted((await read(page, "diary")) ?? []);

async function until(what, check) {
  for (let attempt = 0; ; attempt++) {
    if (await check()) return;
    assert.ok(attempt < 60, `timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
const savedApps = (page) =>
  page.evaluate(async () => (await caches.keys()).filter((name) => name.startsWith("vorood-app-")));
async function store(page, origin, data) {
  await page.goto(`${origin}/manifest.webmanifest`);
  await page.evaluate((entries) => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, data);
}
async function logIn(page, origin) {
  await page.goto(`${origin}/login`, { waitUntil: "networkidle" });
  await field(page, "نام کاربری").fill("ahmad");
  await field(page, "رمز").fill(PASSWORD);
  await press(page, "وارد شو");
  await page.waitForURL("**/today");
}
async function openMove(page, button) {
  const [opened] = await Promise.all([
    page.waitForEvent("popup"),
    notice(page).getByRole("button", { name: button }).click(),
  ]);
  await heading(opened, "وعده‌هایت رسید");
  return opened;
}

const database = await createTempDatabase(adminUrl);
const accounts = { VOROOD_AUTH: "on", DATABASE_URL: database.url, VOROOD_INVITE_CODE: INVITE };
let app = await startServer(APP_PORT, { ...accounts, APP_ORIGIN: HTTPS_IP });
let stopNginx = await startNginx("vorood-ip-https.conf");
const rules = [IP, DOMAIN].flatMap((host) => [
  `MAP ${host}:443 127.0.0.1:${HTTPS_PORT}`,
  `MAP ${host}:80 127.0.0.1:${HTTP_PORT}`,
]);
const browser = await chromium.launch({
  // Service workers do not follow ignoreHTTPSErrors.
  args: [`--host-resolver-rules=${rules.join(", ")}`, "--ignore-certificate-errors"],
});

try {
  const errors = [];
  const requests = [];
  async function openDevice(options = {}) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: "fa-IR",
      ignoreHTTPSErrors: true,
      ...options,
    });
    context.on("weberror", (event) => errors.push(String(event.error())));
    context.on("request", (request) => requests.push(`${request.url()} ${request.postData()}`));
    return context.newPage();
  }

  // Same host, other scheme: plain HTTP serves the app without a redirect, points to
  // HTTPS, and never gets accounts, whatever the visitor claims.
  assert.deepEqual(await session({ secure: true, host: IP }), {
    enabled: true,
    user: null,
    signupOpen: true,
  });
  const forged = { "x-forwarded-proto": "https", "x-forwarded-host": IP };
  for (const headers of [{}, forged]) {
    assert.deepEqual(await session({ host: IP, headers }), { enabled: false, newAddress: HTTPS_IP });
  }
  const login = { username: "somebody", password: "wrong password" };
  const overHttp = { host: IP, path: "/api/auth/login", body: login };
  assert.equal((await send({ ...overHttp, headers: { ...forged, origin: HTTPS_IP } })).status, 404);
  assert.equal((await send({ host: IP, path: "/today" })).status, 200);
  const challenge = "/.well-known/acme-challenge/token";
  assert.equal((await send({ host: IP, path: challenge })).text, "proof");

  // Someone without data only hears where the app is now.
  const phone = await openDevice();
  await phone.goto(`${HTTP_IP}/`);
  await phone.getByText("نشانی ورود عوض شده").waitFor();
  assert.equal(await notice(phone).count(), 0);
  assert.equal(await phone.evaluate(() => "serviceWorker" in navigator), false);

  // One tap moves the diary. A meal that is newer at the new address stays as it is.
  const old = JSON.parse(
    fs.readFileSync(new URL("../tests/fixtures/old-build-storage.json", import.meta.url), "utf8"),
  );
  const oldMeals = sorted(JSON.parse(old["vorood.diary.v1"]));
  const newer = { ...oldMeals[0], calories: 987 };
  const expected = [newer, ...oldMeals.slice(1)];
  await store(phone, HTTPS_IP, { "vorood.diary.v1": JSON.stringify([newer]) });
  await store(phone, HTTP_IP, old);
  await phone.goto(`${HTTP_IP}/today`);
  await notice(phone).waitFor();
  await shot(phone, "new-address-notice");
  const secure = await openMove(phone, "انتقال به نشانی تازه");
  assert.equal(secure.url(), `${HTTPS_IP}/move`);
  await secure.getByRole("link", { name: "ساخت حساب" }).waitFor();
  await shot(secure, "new-address-arrived");
  assert.deepEqual(await diary(secure), expected);
  assert.deepEqual(await read(secure, "profile"), JSON.parse(old["vorood.profile.v1"]));
  assert.deepEqual(await read(secure, "chat"), JSON.parse(old["vorood.chat.v1"]));

  // The old copy is untouched, and nothing of it was in any request.
  await notice(phone).getByText("وعده در نشانی تازه ذخیره شده").waitFor();
  await shot(phone, "new-address-notice-done");
  const { "vorood.moved.v1": moved, ...kept } = await readAll(phone);
  assert.deepEqual(kept, old);
  assert.equal(JSON.parse(moved).to, HTTPS_IP);
  const accessLog = fs.readFileSync(path.join(dir, "access.log"), "utf8").split("\n");
  // Not part of the move: the edit links on /today carry the random id of a meal.
  const traffic = [...requests, ...accessLog]
    .filter((line) => !line.includes("/log?edit="))
    .map((line) => decodeURIComponent(line))
    .join("\n");
  assert.ok(traffic.includes("/move"));
  for (const text of oldMeals.flatMap((meal) => [meal.id, meal.name])) {
    assert.ok(!traffic.includes(text), `${text} left the browser`);
  }

  // Sign up at the new address; the moved diary goes into the account.
  await secure.getByRole("link", { name: "ساخت حساب" }).click();
  await secure.waitForURL("**/signup");
  await field(secure, "کد دعوت").fill(INVITE);
  await field(secure, "نام کاربری").fill("ahmad");
  await field(secure, "رمز").fill(PASSWORD);
  await press(secure, "حساب بساز");
  await heading(secure, "حسابت ساخته شد");
  await secure.getByRole("checkbox").check();
  await press(secure, "ادامه");
  await heading(secure, "این دستگاه به حسابت وصل شد");
  const cookies = await secure.context().cookies();
  assert.deepEqual(
    cookies.map(({ name, secure: only, httpOnly, domain }) => [name, only, httpOnly, domain]),
    [["__Host-vorood_session", true, true, IP]],
  );

  // A second browser gets everything; signing out and in again brings it back.
  const laptop = await openDevice({ colorScheme: "dark" });
  await logIn(laptop, HTTPS_IP);
  assert.deepEqual(await diary(laptop), expected);
  await secure.goto(`${HTTPS_IP}/account`, { waitUntil: "networkidle" });
  await press(secure, "خروج از حساب");
  await press(secure, "خارج شو و پاک کن");
  await secure.waitForURL("**/login");
  assert.deepEqual(await readAll(secure), {});
  await logIn(secure, HTTPS_IP);
  assert.deepEqual(await diary(secure), expected);
  await secure.reload({ waitUntil: "networkidle" });

  // Moving again adds nothing twice and does not bring back a deleted meal.
  const deleted = expected[1];
  await laptop.evaluate(async (id) => {
    const state = JSON.parse(localStorage.getItem("vorood.sync.v1"));
    const changes = [{ change: crypto.randomUUID(), id, deleted: true }];
    const answer = await fetch("/api/sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: state.userId, epoch: state.epoch, since: state.since, changes }),
    });
    if (!answer.ok) throw new Error(await answer.text());
  }, deleted.id);
  const left = expected.filter((meal) => meal !== deleted);
  await secure.reload({ waitUntil: "networkidle" });
  await until("deletion arrives", async () => (await diary(secure)).length === left.length);
  const again = await openMove(phone, "دوباره منتقل کن");
  await until("deletion wins", async () => (await diary(again)).length === left.length);
  await until("all sent", async () => (await read(again, "sync")).outbox.length === 0);
  assert.deepEqual(await diary(again), left);
  await again.close();

  // Later: a domain. The app at the old address is stored for offline use, and one meal
  // has not reached the account when the address changes.
  await secure.route("**/api/sync", (route) => route.abort());
  await secure.goto(`${HTTPS_IP}/log`, { waitUntil: "networkidle" });
  await secure.getByRole("tab", { name: "دستی", exact: true }).click();
  await secure.getByLabel("نام غذا").fill("املت نرسیده");
  await secure.getByLabel("کالری", { exact: true }).fill("310");
  await press(secure, "ثبت دستی");
  await secure.waitForURL("**/today");
  await until("app is stored", async () => (await savedApps(secure)).length === 1);
  await stopNginx();
  await app.stop();
  app = await startServer(APP_PORT, {
    ...accounts,
    APP_ORIGIN: HTTPS_DOMAIN,
    OLD_ORIGINS: `${HTTP_IP} ${HTTPS_IP}`,
  });
  stopNginx = await startNginx("vorood-https.conf");
  for (const secureOld of [false, true]) {
    assert.deepEqual(await session({ secure: secureOld, host: IP, headers: forged }), {
      enabled: false,
      newAddress: HTTPS_DOMAIN,
    });
  }
  await secure.unroute("**/api/sync");
  await secure.goto(`${HTTPS_IP}/today`, { waitUntil: "networkidle" });
  await until("old address is no longer stored", async () => (await savedApps(secure)).length === 0);
  await shot(secure, "new-address-notice-domain");
  const domain = await openMove(secure, "انتقال به نشانی تازه");
  assert.equal(domain.url(), `${HTTPS_DOMAIN}/move`);
  await logIn(domain, HTTPS_DOMAIN);
  await until("queue is sent", async () => (await read(domain, "sync")).outbox.length === 0);
  assert.equal((await diary(domain)).length, left.length + 1);
  assert.equal((await diary(secure)).length, left.length + 1);

  // Without moving, signing in at the domain is enough.
  await logIn(laptop, HTTPS_DOMAIN);
  assert.deepEqual(await diary(laptop), await diary(domain));

  // Plain HTTP on the domain only redirects, except for certificate renewal.
  const redirect = await send({ host: DOMAIN, path: "/today?a=1", headers: forged });
  assert.equal(redirect.status, 301);
  assert.equal(redirect.headers.location, `${HTTPS_DOMAIN}/today?a=1`);
  assert.equal((await send({ host: DOMAIN, path: challenge })).text, "proof");

  // Inventing another address for every try does not get around the limit of 30.
  const statuses = [];
  for (let i = 0; i < 31; i++) {
    const answer = await send({
      secure: true,
      host: DOMAIN,
      path: "/api/auth/login",
      headers: { origin: HTTPS_DOMAIN, "x-forwarded-for": `203.0.113.${i}` },
      body: { username: `nobody${i}`, password: "wrong password" },
    });
    statuses.push(answer.status);
  }
  assert.deepEqual(statuses, [...Array(30).fill(401), 429]);
  assert.deepEqual(errors, []);
  console.log("E2E NEW ADDRESS PASS");
} catch (error) {
  for (const [index, page] of browser.contexts().flatMap((context) => context.pages()).entries()) {
    await page.screenshot({ path: path.join(outDir, `new-address-failure-${index}.png`) });
  }
  throw error;
} finally {
  await browser.close();
  await stopNginx();
  await app.stop();
  await database.drop();
  fs.rmSync(dir, { recursive: true, force: true });
}
