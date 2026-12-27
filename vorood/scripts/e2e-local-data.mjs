import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:3000";
const outDir = process.env.E2E_OUT_DIR || "/opt/cursor/artifacts";
fs.mkdirSync(outDir, { recursive: true });

const oldBuild = JSON.parse(
  fs.readFileSync(new URL("../tests/fixtures/old-build-storage.json", import.meta.url), "utf8"),
);
const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(new Date());

const browser = await chromium.launch({ headless: true });
const errors = [];

async function openContext(storage, options = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "fa-IR",
    ...options,
  });
  context.on("weberror", (event) => errors.push(String(event.error())));
  context.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/manifest.webmanifest`);
  await page.evaluate((data) => {
    for (const [key, value] of Object.entries(data)) localStorage.setItem(key, value);
  }, storage);
  return { context, page };
}

const readStorage = (page) => page.evaluate(() => ({ ...localStorage }));
const readDiary = async (page) => JSON.parse((await readStorage(page))["vorood.diary.v1"] ?? "[]");
const shot = (page, name) =>
  page.screenshot({ path: path.join(outDir, `${name}.png`), fullPage: true });

async function addManualMeal(page, name) {
  await page.goto(`${BASE}/log`, { waitUntil: "networkidle" });
  await page.getByRole("tab", { name: "دستی" }).click();
  await page.getByLabel("نام غذا").fill(name);
  await page.getByLabel("کالری").fill("100");
  await page.locator('.log-form-actions button[type="submit"]').click();
  await page.waitForURL("**/today");
}

// Data written by the previous build opens unchanged after the update.
const { page } = await openContext(oldBuild);
for (const route of ["/today", "/log", "/chat", "/settings"]) {
  await page.goto(BASE + route, { waitUntil: "networkidle" });
  assert.deepEqual(await readStorage(page), oldBuild, `${route} changed existing data`);
}
await page.goto(`${BASE}/chat`, { waitUntil: "networkidle" });
await page.locator(".bubble.user").filter({ hasText: "شام چی بخورم؟" }).waitFor();

// The same meals moved to today show up in the list.
const oldDiary = JSON.parse(oldBuild["vorood.diary.v1"]);
await page.evaluate(
  ([diary]) => localStorage.setItem("vorood.diary.v1", diary),
  [JSON.stringify(oldDiary.map((entry) => ({ ...entry, dateKey: todayKey })))],
);
await page.goto(`${BASE}/today`, { waitUntil: "networkidle" });
for (const entry of oldDiary) {
  await page.locator(".meal-item").filter({ hasText: entry.name }).waitFor();
}

// Two open tabs keep each other's meals, and the idle tab updates by itself.
const second = await page.context().newPage();
await second.goto(`${BASE}/today`, { waitUntil: "networkidle" });
await addManualMeal(page, "وعده تب اول");
await second.locator(".meal-item").filter({ hasText: "وعده تب اول" }).waitFor();
await addManualMeal(second, "وعده تب دوم");
await page.locator(".meal-item").filter({ hasText: "وعده تب دوم" }).waitFor();
assert.equal((await readDiary(page)).length, oldDiary.length + 2);
await second.close();

// Backup on one device, restore on an empty one.
await page.getByRole("link", { name: "تنظیمات" }).click();
await page.waitForURL("**/settings");
const [download] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("button", { name: "دانلود فایل پشتیبان" }).click(),
]);
assert.equal(download.suggestedFilename(), `vorood-backup-${todayKey}.json`);
const backupFile = path.join(outDir, "vorood-e2e-backup.json");
await download.saveAs(backupFile);

const { context: freshContext, page: fresh } = await openContext({});
await fresh.goto(BASE, { waitUntil: "networkidle" });
await shot(fresh, "vorood-landing-restore");
await fresh.getByRole("link", { name: "فایل پشتیبان دارم" }).click();
await fresh.waitForURL("**/settings");
await fresh.locator('input[type="file"]').setInputFiles(backupFile);
await fresh.getByRole("status").filter({ hasText: "وعده از فایل اضافه شد" }).waitFor();
await shot(fresh, "vorood-settings-restored");
const [source, restored] = [await readStorage(page), await readStorage(fresh)];
for (const key of ["vorood.profile.v1", "vorood.chat.v1"]) {
  assert.deepEqual(JSON.parse(restored[key]), JSON.parse(source[key]));
}
const byId = (entries) => new Map(entries.map((entry) => [entry.id, entry]));
assert.deepEqual(byId(await readDiary(fresh)), byId(await readDiary(page)));
await fresh.getByRole("link", { name: "برو به امروز" }).click();
await fresh.locator(".meal-item").filter({ hasText: "وعده تب دوم" }).waitFor();
await freshContext.close();

// Different profiles: the user chooses, and restoring again adds nothing twice.
const mealsBefore = await readDiary(page);
const edited = JSON.parse(fs.readFileSync(backupFile, "utf8"));
edited.profile.name = "سارا";
edited.diary.push({ ...edited.diary[0], id: "ent_from_other_phone", name: "وعده گوشی دیگر" });
const editedFile = path.join(outDir, "vorood-e2e-backup-edited.json");
fs.writeFileSync(editedFile, JSON.stringify(edited));
await page.locator('input[type="file"]').setInputFiles(editedFile);
await page.getByRole("heading", { name: "کدام پروفایل بماند؟" }).waitFor();
assert.deepEqual(await readDiary(page), mealsBefore);
await shot(page, "vorood-settings-profile-choice");
await page.getByRole("button", { name: /^این دستگاه/ }).click();
await page.getByRole("status").waitFor();
assert.equal((await readDiary(page)).length, mealsBefore.length + 1);
assert.equal(JSON.parse((await readStorage(page))["vorood.profile.v1"]).name, "آزما");
await page.locator('input[type="file"]').setInputFiles(editedFile);
await page.getByRole("button", { name: /^فایل/ }).click();
await page.getByRole("status").filter({ hasText: "از قبل روی این دستگاه بود" }).waitFor();
assert.equal((await readDiary(page)).length, mealsBefore.length + 1);
assert.equal(JSON.parse((await readStorage(page))["vorood.profile.v1"]).name, "سارا");

// A wrong file is refused without touching anything.
const beforeBadFile = await readStorage(page);
await page.locator('input[type="file"]').setInputFiles({
  name: "photo.json",
  mimeType: "application/json",
  buffer: Buffer.from("not a backup"),
});
await page.getByRole("alert").filter({ hasText: "پشتیبان ورود نیست" }).waitFor();
assert.deepEqual(await readStorage(page), beforeBadFile);
await shot(page, "vorood-settings-wrong-file");
await page.context().close();

// A full browser warns and still shows the meal.
const { context: fullContext, page: full } = await openContext(oldBuild);
await full.evaluate(() => {
  for (let size = 1024 * 1024; size >= 1; size = Math.floor(size / 2)) {
    try {
      for (let i = 0; ; i++) localStorage.setItem(`fill.${size}.${i}`, "x".repeat(size));
    } catch {}
  }
});
await full.goto(`${BASE}/log`, { waitUntil: "networkidle" });
await full.getByRole("tab", { name: "دستی" }).click();
await full.getByLabel("نام غذا").fill("وعده بدون جا");
await full.getByLabel("کالری").fill("100");
await full.locator('.log-form-actions button[type="submit"]').click();
await full.waitForURL("**/today");
await full.getByRole("alert").filter({ hasText: "حافظه مرورگر پر است" }).waitFor();
await full.locator(".meal-item").filter({ hasText: "وعده بدون جا" }).waitFor();
assert.deepEqual(await readDiary(full), oldDiary);
await shot(full, "vorood-storage-full");
await fullContext.close();

// Damaged data is kept aside and announced.
const { context: damagedContext, page: damaged } = await openContext(
  { ...oldBuild, "vorood.diary.v1": '[{"id":"ent_1"' },
  { colorScheme: "dark" },
);
await damaged.goto(`${BASE}/settings`, { waitUntil: "networkidle" });
await damaged.getByRole("heading", { name: "بخشی از اطلاعات خوانده نشد" }).waitFor();
await addManualMeal(damaged, "وعده تازه");
const kept = Object.entries(await readStorage(damaged)).filter(([key]) =>
  key.startsWith("vorood.damaged."),
);
assert.deepEqual(
  kept.map(([, raw]) => raw),
  ['[{"id":"ent_1"'],
);
await damaged.goto(`${BASE}/settings`, { waitUntil: "networkidle" });
await shot(damaged, "vorood-settings-damaged-dark");
await damagedContext.close();

assert.deepEqual(errors, []);
await browser.close();
console.log("E2E LOCAL DATA PASS");
