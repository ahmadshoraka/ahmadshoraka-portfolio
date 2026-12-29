import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { createTempDatabase } from "./db/temp-database.mjs";
import { startServer } from "./e2e-server.mjs";

/** Opening without a connection, moving to a new version, and removing the worker. */
const adminUrl = process.env.TEST_DATABASE_URL;
if (!adminUrl) {
  assert.ok(!process.env.CI, "TEST_DATABASE_URL is required in CI");
  console.log("E2E OFFLINE SKIPPED: TEST_DATABASE_URL is not set");
  process.exit(0);
}

const PORT = 3111;
const BASE = `http://localhost:${PORT}`;
const INVITE = "e2e-invite";
const PASSWORD = "nan-o-panir-sabzi";
const outDir = process.env.E2E_OUT_DIR || "/opt/cursor/artifacts";
fs.mkdirSync(outDir, { recursive: true });
const oldBuild = JSON.parse(
  fs.readFileSync(new URL("../tests/fixtures/old-build-storage.json", import.meta.url), "utf8"),
);

const VERSION = fs.readFileSync(".next/BUILD_ID", "utf8").trim();
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "vorood-builds-"));

/** The same build under another id, with one renamed script, as a deploy would leave it. */
function copyBuild(version) {
  assert.equal(version.length, VERSION.length);
  const folder = path.join(temp, version);
  const skip = [".next/cache", ".next/dev"].map((name) => path.resolve(name));
  for (const name of [".next", "public", "src/worker", "next.config.ts", "package.json"]) {
    fs.cpSync(name, path.join(folder, name), {
      recursive: true,
      filter: (source) => !skip.includes(path.resolve(source)),
    });
  }
  fs.symlinkSync(path.resolve("node_modules"), path.join(folder, "node_modules"));
  const scripts = fs
    .readFileSync(path.join(folder, ".next/server/app/today.html"), "utf8")
    .match(/static\/chunks\/[\w~-]+\.js/g);
  const script = path.basename(scripts[0], ".js");
  const renamed = `${script.slice(0, -4)}${version.slice(-4)}`;
  const change = (text) => text.replaceAll(VERSION, version).replaceAll(script, renamed);
  const entries = fs.readdirSync(path.join(folder, ".next"), { recursive: true, withFileTypes: true });
  for (const entry of entries.filter((item) => item.isFile())) {
    const file = path.join(entry.parentPath, entry.name);
    const text = fs.readFileSync(file, "latin1");
    if (change(text) !== text) fs.writeFileSync(file, change(text), "latin1");
  }
  for (const entry of entries.toReversed()) {
    if (change(entry.name) === entry.name) continue;
    fs.renameSync(path.join(entry.parentPath, entry.name), path.join(entry.parentPath, change(entry.name)));
  }
  return { folder, script: `/_next/static/chunks/${renamed}.js` };
}

const database = await createTempDatabase(adminUrl);
const settings = {
  VOROOD_AUTH: "on",
  APP_ORIGIN: BASE,
  DATABASE_URL: database.url,
  VOROOD_INVITE_CODE: INVITE,
};
let server = await startServer(PORT, settings);
async function deploy(folder, changes = {}) {
  await server.stop();
  server = await startServer(PORT, { ...settings, ...changes }, folder);
}
const browser = await chromium.launch({ headless: true });

try {
  const errors = [];
  async function openDevice(options = {}) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: "fa-IR",
      ...options,
    });
    context.on("weberror", (event) => errors.push(String(event.error())));
    return context.newPage();
  }
  const field = (page, label) => page.getByLabel(label, { exact: true });
  const press = (page, name) => page.getByRole("button", { name, exact: true }).click();
  const read = (page, key) =>
    page.evaluate((name) => JSON.parse(localStorage.getItem(name)), `vorood.${key}.v1`);
  const names = async (page) => (await read(page, "diary")).map((meal) => meal.name);
  const build = (page) => page.evaluate(() => document.documentElement.dataset.build);
  const shot = (page, name) => page.screenshot({ path: path.join(outDir, `${name}.png`) });
  const offlineNote = (page) => page.getByText("الان به سرور وصل نیستیم");

  async function until(what, check) {
    for (let attempt = 0; ; attempt++) {
      if (await check()) return;
      assert.ok(attempt < 60, `timed out: ${what}`);
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  const savedVersion = (page) =>
    page.evaluate(async () => {
      const worker = navigator.serviceWorker.controller;
      if (!worker || worker.state !== "activated") return null;
      const { port1, port2 } = new MessageChannel();
      worker.postMessage("version", [port2]);
      return new Promise((resolve) => {
        port1.onmessage = (event) => resolve(event.data);
        setTimeout(() => resolve(null), 200);
      });
    });
  /**
   * Browsers stop an idle worker to let its replacement start. Chromium does not while a
   * debugger is attached, and Playwright attaches one to every worker.
   */
  async function letWorkerStart(page) {
    const waiting = () =>
      page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting));
    if (!(await waiting())) return;
    const debug = await page.context().newCDPSession(page);
    await debug.send("ServiceWorker.enable");
    await debug.send("ServiceWorker.stopAllWorkers");
    await debug.detach();
  }
  async function untilWorker(what, page, check) {
    await until(what, async () => {
      await letWorkerStart(page);
      return check();
    });
  }
  const untilUpdateReady = (page) =>
    untilWorker("update is announced", page, () =>
      page.getByText("نسخه تازه ورود آماده است").isVisible(),
    );
  const cached = (page) =>
    page.evaluate(async () => {
      const found = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          const text = await (await cache.match(request, { ignoreVary: true })).text();
          found.push({ name, path: new URL(request.url).pathname, text });
        }
      }
      return found;
    });
  async function logMeal(page, name) {
    await page.getByRole("tab", { name: "دستی", exact: true }).click();
    await page.getByLabel("نام غذا").fill(name);
    await field(page, "کالری").fill("310");
    await press(page, "ثبت دستی");
    await page.waitForURL("**/today");
    await page.locator(".meal-item").filter({ hasText: name }).waitFor();
  }

  // One visit, with an account and a diary.
  const phone = await openDevice();
  await phone.goto(`${BASE}/api/health`);
  await phone.evaluate((data) => {
    for (const [key, value] of Object.entries(data)) localStorage.setItem(key, value);
  }, oldBuild);
  await phone.goto(`${BASE}/signup`);
  await field(phone, "کد دعوت").fill(INVITE);
  await field(phone, "نام کاربری").fill("ahmadtest");
  await field(phone, "رمز").fill(PASSWORD);
  await press(phone, "حساب بساز");
  await phone.getByRole("checkbox").check();
  await press(phone, "ادامه");
  await press(phone, "برو به امروز");
  await phone.waitForURL("**/today");
  await until("worker is ready", async () => (await savedVersion(phone)) === VERSION);
  assert.equal(await phone.getByText("نسخه تازه ورود").count(), 0, "a first visit is not an update");

  // The app is closed and opened again without a connection: every page works.
  const context = phone.context();
  await phone.close();
  await context.setOffline(true);
  const offline = await context.newPage();
  await offline.goto(`${BASE}/`);
  await offline.waitForURL("**/today");
  await offlineNote(offline).waitFor();
  await offline.getByText("بعد خودشان به حسابت می‌روند").waitFor();
  for (const [link, address] of [["دستیار", "/chat"], ["ثبت غذا", "/log"]]) {
    await offline.getByRole("navigation").getByRole("link", { name: link }).click();
    await offline.waitForURL(`**${address}`);
  }
  await logMeal(offline, "املت بی‌اینترنت");
  await shot(offline, "offline-today");
  await offline.goto(`${BASE}/log?edit=${(await read(offline, "diary"))[0].id}`);
  await until("the edited meal opens", async () =>
    (await offline.getByLabel("نام غذا").inputValue()) === "املت بی‌اینترنت");
  await offline.goto(`${BASE}/settings`);
  await offline.getByText("۱ تغییر هنوز به حسابت نرسیده").waitFor();
  await offline.goto(`${BASE}/profile`);
  await offline.getByRole("heading", { name: "اطلاعات فعلی" }).waitFor();
  await offline.getByRole("button", { name: "ویرایش اطلاعات" }).click();
  await offline.getByLabel("وزن فعلی").fill("71");
  await press(offline, "ذخیره تغییرات");
  await offline.getByText("پروفایل ذخیره شد").waitFor();
  await until("offline profile is queued", async () => (await read(offline, "sync")).profileChange !== null);
  await offline.goto(`${BASE}/account`);
  await offline.waitForURL("**/offline");
  await offline.getByRole("heading", { name: "این صفحه اینترنت می‌خواهد" }).waitFor();
  await shot(offline, "offline-page");
  await offline.getByRole("link", { name: "برو به امروز" }).click();
  await offline.waitForURL("**/today");
  // Without the server there is no telling whether an unknown page exists.
  await offline.goto(`${BASE}/no-such-page`);
  await offline.waitForURL("**/offline");
  await offline.goto(`${BASE}/today`);
  await offline.locator(".meal-item").filter({ hasText: "املت بی‌اینترنت" }).waitFor();

  // Back online, the meal reaches the account by itself.
  await context.setOffline(false);
  await until("meal is sent", async () => (await read(offline, "sync")).outbox.length === 0);
  await until("profile is sent", async () => (await read(offline, "sync")).profileChange === null);
  await until("the note goes away", async () => (await offlineNote(offline).count()) === 0);
  const laptop = await openDevice();
  await laptop.goto(`${BASE}/login`);
  await field(laptop, "نام کاربری").fill("ahmadtest");
  await field(laptop, "رمز").fill(PASSWORD);
  await press(laptop, "وارد شو");
  await laptop.waitForURL("**/today");
  assert.ok((await names(laptop)).includes("املت بی‌اینترنت"));
  assert.equal((await read(laptop, "profile")).weightKg, 71);

  // Nothing about a person is in any cache, before or after signing out.
  async function assertNothingPersonal(page) {
    const items = await cached(page);
    assert.ok(items.length > 10);
    const allowed = /^\/(today|log|chat|settings|profile|onboarding|offline|last-contact|_next\/static\/.+)?$/;
    for (const item of items) {
      assert.match(item.path, allowed);
      for (const secret of ["ahmadtest", "املت بی‌اینترنت", "آزما"]) {
        assert.ok(!item.text.includes(secret), `${secret} in ${item.path}`);
      }
    }
  }
  // With the worker in charge, a missing page still reaches the server and is never stored.
  const missing = await offline.goto(`${BASE}/no-such-page`, { waitUntil: "networkidle" });
  assert.equal(missing.status(), 404);
  await offline.getByRole("heading", { name: "این صفحه پیدا نشد" }).waitFor();
  assert.ok(await offline.evaluate(() => Boolean(navigator.serviceWorker.controller)));
  await offline.goto(`${BASE}/account`, { waitUntil: "networkidle" });
  await assertNothingPersonal(offline);
  await press(offline, "خروج از حساب");
  await press(offline, "خارج شو و پاک کن");
  await offline.waitForURL("**/login");
  await assertNothingPersonal(offline);
  assert.deepEqual(await offline.evaluate(() => Object.keys(localStorage)), []);
  await context.setOffline(true);
  await offline.goto(`${BASE}/today`);
  await offline.waitForURL("**/onboarding");
  await context.setOffline(false);
  await context.close();

  // A server that is down or restarting looks like a lost connection.
  await laptop.goto(`${BASE}/today`, { waitUntil: "networkidle" });
  await until("worker is ready", async () => (await savedVersion(laptop)) === VERSION);
  await server.stop();
  await laptop.reload();
  await offlineNote(laptop).waitFor();

  // A connection that hangs does not hold the app back for long.
  const sockets = new Set();
  const silent = net.createServer((socket) => sockets.add(socket.on("error", () => {})));
  await new Promise((resolve) => silent.listen(PORT, resolve));
  const start = Date.now();
  await laptop.reload({ waitUntil: "domcontentloaded" });
  await laptop.getByRole("navigation").getByRole("link", { name: "ثبت غذا" }).click();
  await laptop.waitForURL("**/log");
  await laptop.getByRole("tab", { name: "دستی", exact: true }).waitFor();
  assert.ok(Date.now() - start < 9000, `took ${Date.now() - start} ms`);
  for (const socket of sockets) socket.destroy();
  await new Promise((resolve) => silent.close(resolve));
  server = await startServer(PORT, settings);
  await laptop.goto(`${BASE}/today`, { waitUntil: "networkidle" });
  await until("the note goes away", async () => (await offlineNote(laptop).count()) === 0);

  // A deploy: an open app hears about it when the user comes back to it.
  const second = copyBuild("versiontwo".slice(0, VERSION.length).padEnd(VERSION.length, "2"));
  await deploy(second.folder);
  const secondVersion = fs.readFileSync(path.join(second.folder, ".next/BUILD_ID"), "utf8").trim();
  await laptop.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await untilUpdateReady(laptop);
  assert.equal(await build(laptop), VERSION, "the page waits for the user");
  await shot(laptop, "offline-update-ready");
  await press(laptop, "تازه کن");
  await until("new version is open", async () => (await build(laptop)) === secondVersion);
  assert.equal(await laptop.getByText("نسخه تازه ورود").count(), 0);
  await laptop.context().setOffline(true);
  await laptop.reload();
  assert.equal(await build(laptop), secondVersion, "the new version is also the one saved");
  await laptop.locator(".meal-item, .empty-state, h2").first().waitFor();
  await laptop.context().setOffline(false);

  // Another deploy: whoever just opens the app gets it at once, without any message.
  const third = copyBuild("versionthree".slice(0, VERSION.length - 1) + "3");
  const thirdVersion = fs.readFileSync(path.join(third.folder, ".next/BUILD_ID"), "utf8").trim();
  await deploy(third.folder);
  await laptop.goto(`${BASE}/today`, { waitUntil: "networkidle" });
  assert.equal(await build(laptop), thirdVersion);
  await untilWorker("worker followed", laptop, async () => (await savedVersion(laptop)) === thirdVersion);
  assert.equal(await laptop.getByText("نسخه تازه ورود").count(), 0);
  const kept = new Set((await cached(laptop)).map((item) => item.name));
  assert.deepEqual([...kept].sort(), [
    `vorood-app-${secondVersion}`,
    `vorood-app-${thirdVersion}`,
    "vorood-contact",
  ].sort(), "only the version before is kept");

  // Whoever ignores the message gets the new version with the next tap.
  await deploy(second.folder);
  await laptop.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await untilUpdateReady(laptop);
  await laptop.getByRole("navigation").getByRole("link", { name: "دستیار" }).click();
  await laptop.waitForURL("**/chat");
  await until("version follows", async () => (await build(laptop)) === secondVersion);

  // A week without the server is not an ordinary lost connection.
  await laptop.waitForLoadState("networkidle");
  await laptop.context().setOffline(true);
  await laptop.evaluate(async () => {
    const cache = await caches.open("vorood-contact");
    await cache.put("/last-contact", new Response(String(Date.now() - 8 * 24 * 60 * 60_000)));
  });
  await laptop.goto(`${BASE}/today`);
  await laptop.getByText("شاید نشانی ورود عوض شده").waitFor();
  await shot(laptop, "offline-long");
  await laptop.context().setOffline(false);

  // Switched off on the server: the worker and everything it stored disappear.
  const tablet = await openDevice();
  await tablet.goto(`${BASE}/api/health`);
  await tablet.evaluate((data) => {
    for (const [key, value] of Object.entries(data)) localStorage.setItem(key, value);
  }, oldBuild);
  await tablet.goto(`${BASE}/today`, { waitUntil: "networkidle" });
  await until("worker is ready", async () => (await savedVersion(tablet)) === secondVersion);
  const meals = await names(tablet);
  await deploy(second.folder, { VOROOD_OFFLINE: "off" });
  await tablet.goto(`${BASE}/today`, { waitUntil: "networkidle" });
  await untilWorker("stored copy is gone", tablet, () =>
    tablet.evaluate(async () =>
      (await caches.keys()).every((name) => !name.startsWith("vorood-app-")),
    ));
  assert.deepEqual(await names(tablet), meals, "the diary is not part of it");
  await tablet.context().setOffline(true);
  await assert.rejects(tablet.reload());

  assert.deepEqual(errors, []);
  console.log("E2E OFFLINE PASS");
} catch (error) {
  for (const [index, page] of browser.contexts().flatMap((context) => context.pages()).entries()) {
    await page.screenshot({ path: path.join(outDir, `offline-failure-${index}.png`) }).catch(() => {});
  }
  throw error;
} finally {
  await browser.close();
  await server.stop();
  await database.drop();
  fs.rmSync(temp, { recursive: true, force: true });
}
