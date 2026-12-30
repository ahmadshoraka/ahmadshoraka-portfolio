import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { createTempDatabase } from "./db/temp-database.mjs";
import { startServer } from "./e2e-server.mjs";

const adminUrl = process.env.TEST_DATABASE_URL;
if (!adminUrl) {
  assert.ok(!process.env.CI, "TEST_DATABASE_URL is required in CI");
  console.log("E2E SYNC SKIPPED: TEST_DATABASE_URL is not set");
  process.exit(0);
}

const PORT = 3109;
const BASE = `http://localhost:${PORT}`;
const INVITE = "e2e-invite";
const PASSWORD = "nan-o-panir-sabzi";
const outDir = process.env.E2E_OUT_DIR || "/opt/cursor/artifacts";
fs.mkdirSync(outDir, { recursive: true });
const oldBuild = JSON.parse(
  fs.readFileSync(new URL("../tests/fixtures/old-build-storage.json", import.meta.url), "utf8"),
);
const oldMeals = JSON.parse(oldBuild["vorood.diary.v1"]);

const database = await createTempDatabase(adminUrl);
const server = await startServer(PORT, {
  VOROOD_AUTH: "on",
  APP_ORIGIN: BASE,
  DATABASE_URL: database.url,
  VOROOD_INVITE_CODE: INVITE,
});
const browser = await chromium.launch({ headless: true });

try {
  const errors = [];
  async function openDevice(stored = {}) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: "fa-IR",
    });
    context.on("weberror", (event) => errors.push(String(event.error())));
    const page = await context.newPage();
    await page.goto(`${BASE}/manifest.webmanifest`);
    await page.evaluate((data) => {
      for (const [key, value] of Object.entries(data)) localStorage.setItem(key, value);
    }, stored);
    return page;
  }
  const field = (page, label) => page.getByLabel(label, { exact: true });
  const press = (page, name) => page.getByRole("button", { name, exact: true }).click();
  const heading = (page, name) => page.getByRole("heading", { name }).waitFor();
  const stored = (page, key) =>
    page.evaluate((name) => JSON.parse(localStorage.getItem(name)), `vorood.${key}.v1`);
  const names = async (page) => (await stored(page, "diary")).map((meal) => meal.name).sort();

  async function until(what, check) {
    for (let attempt = 0; ; attempt++) {
      if (await check()) return;
      assert.ok(attempt < 60, `timed out: ${what}`);
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  async function signUp(page, username) {
    await page.goto(`${BASE}/signup`, { waitUntil: "networkidle" });
    await field(page, "کد دعوت").fill(INVITE);
    await field(page, "نام کاربری").fill(username);
    await field(page, "رمز").fill(PASSWORD);
    await press(page, "حساب بساز");
    await heading(page, "حسابت ساخته شد");
    await page.getByRole("checkbox").check();
    await press(page, "ادامه");
  }
  async function logIn(page, username) {
    await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
    await field(page, "نام کاربری").fill(username);
    await field(page, "رمز").fill(PASSWORD);
    await press(page, "وارد شو");
    await page.waitForURL("**/connect");
  }
  async function addMeal(page, name, calories) {
    await page.goto(`${BASE}/log`, { waitUntil: "networkidle" });
    await logMeal(page, name, calories);
  }
  async function logMeal(page, name, calories) {
    await page.getByRole("tab", { name: "دستی", exact: true }).click();
    await page.getByLabel("نام غذا").fill(name);
    await page.getByLabel("کالری", { exact: true }).fill(String(calories));
    await press(page, "ثبت دستی");
    await until("meal is stored", async () => (await names(page)).includes(name));
  }

  // An existing diary moves to a new account over a connection that breaks half way.
  const phone = await openDevice(oldBuild);
  let sent = 0;
  await phone.route("**/api/sync", async (route) => {
    sent += 1;
    if (sent !== 2) return route.continue();
    await route.fetch();
    return route.abort();
  });
  await signUp(phone, "ahmad");
  await heading(phone, "هنوز کامل وصل نشد");
  assert.deepEqual(await stored(phone, "diary"), oldMeals);
  await press(phone, "دوباره امتحان کن");
  await heading(phone, "این دستگاه به حسابت وصل شد");
  await phone.getByText("۴ وعده این دستگاه در حسابت ذخیره شده است.").waitFor();
  assert.deepEqual(await stored(phone, "diary"), oldMeals);
  assert.deepEqual((await stored(phone, "before-account")).diary, oldMeals);
  await press(phone, "برو به امروز");
  await phone.waitForURL("**/today");

  // An empty second device opens with the same diary and profile, without onboarding.
  const laptop = await openDevice();
  await logIn(laptop, "ahmad");
  await laptop.waitForURL("**/today");
  assert.deepEqual(await names(laptop), oldMeals.map((meal) => meal.name).sort());
  assert.deepEqual(await stored(laptop, "profile"), JSON.parse(oldBuild["vorood.profile.v1"]));

  // Editing the profile is stored on the account and arrives on the other device.
  const targetBefore = (await stored(phone, "profile")).dailyCalorieTarget;
  await phone.goto(`${BASE}/today`, { waitUntil: "networkidle" });
  await phone.getByRole("link", { name: "پروفایل", exact: true }).click();
  await phone.waitForURL("**/profile");
  await phone.getByRole("button", { name: "ویرایش اطلاعات" }).click();
  await field(phone, "وزن فعلی").fill("80");
  await press(phone, "ذخیره تغییرات");
  await phone.getByText("پروفایل ذخیره شد").waitFor();
  await until("profile is sent", async () => (await stored(phone, "sync")).profileChange === null);
  const edited = await stored(phone, "profile");
  assert.equal(edited.weightKg, 80);
  assert.notEqual(edited.dailyCalorieTarget, targetBefore);
  await laptop.reload({ waitUntil: "networkidle" });
  await until("laptop has the new profile", async () => (await stored(laptop, "profile")).weightKg === 80);
  assert.equal((await stored(laptop, "profile")).dailyCalorieTarget, edited.dailyCalorieTarget);

  // Meals logged without a connection are kept, then sent on their own.
  await phone.goto(`${BASE}/log`, { waitUntil: "networkidle" });
  await phone.context().setOffline(true);
  await logMeal(phone, "املت بی‌اینترنت", 310);
  await until("offline meal is queued", async () => (await stored(phone, "sync")).outbox.length === 1);
  await phone.context().setOffline(false);
  await until("queue is sent", async () => (await stored(phone, "sync")).outbox.length === 0);
  await laptop.reload({ waitUntil: "networkidle" });
  await until("laptop has it", async () => (await names(laptop)).includes("املت بی‌اینترنت"));

  // Deleting on one device deletes on the other.
  await laptop.getByRole("button", { name: "کارهای املت بی‌اینترنت" }).click();
  await laptop.getByRole("menuitem", { name: "حذف املت بی‌اینترنت" }).click();
  await until("deleted here", async () => !(await names(laptop)).includes("املت بی‌اینترنت"));
  await until("deletion is sent", async () => (await stored(laptop, "sync")).outbox.length === 0);
  await phone.reload({ waitUntil: "networkidle" });
  await until("deleted there", async () => !(await names(phone)).includes("املت بی‌اینترنت"));

  // A different profile is never replaced without asking.
  const tablet = await openDevice({
    "vorood.profile.v1": JSON.stringify({
      ...JSON.parse(oldBuild["vorood.profile.v1"]),
      name: "تبلت",
    }),
    "vorood.diary.v1": JSON.stringify([{ ...oldMeals[0], id: "ent_tablet", name: "سوپ تبلت" }]),
  });
  await logIn(tablet, "ahmad");
  await heading(tablet, "کدام پروفایل بماند؟");
  assert.equal(await stored(tablet, "sync"), null, "nothing is connected before the choice");
  await tablet.getByRole("button", { name: /^حساب:/ }).click();
  await heading(tablet, "این دستگاه به حسابت وصل شد");
  assert.equal((await stored(tablet, "profile")).name, "آزما");
  assert.equal((await stored(tablet, "diary")).length, 5);

  // Signing out with something unsent warns first, then leaves nothing behind.
  await tablet.goto(`${BASE}/log`, { waitUntil: "networkidle" });
  await tablet.route("**/api/sync", (route) => route.abort());
  await logMeal(tablet, "ناهار نرسیده", 500);
  await tablet.goto(`${BASE}/account`, { waitUntil: "networkidle" });
  await press(tablet, "خروج از حساب");
  await tablet.getByRole("alert").filter({ hasText: "۱ تغییر هنوز در حساب نیست" }).waitFor();
  await press(tablet, "انصراف");
  await tablet.unroute("**/api/sync");
  await press(tablet, "خروج از حساب");
  await press(tablet, "خارج شو و پاک کن");
  await tablet.waitForURL("**/login");
  assert.deepEqual(await tablet.evaluate(() => Object.keys(localStorage)), []);
  await phone.reload({ waitUntil: "networkidle" });
  await until("sent before leaving", async () => (await names(phone)).includes("ناهار نرسیده"));

  // A device whose session ended keeps its meals, and another account cannot mix with them.
  await laptop.context().clearCookies();
  await laptop.goto(`${BASE}/today`, { waitUntil: "networkidle" });
  await laptop.getByText("از حسابت خارج شده‌ای").waitFor();
  await addMeal(laptop, "چای بعد از خروج", 20);
  await signUp(laptop, "sara");
  await heading(laptop, "این دستگاه مال حساب دیگری است");
  await laptop.getByRole("button", { name: "پاک کردن داده‌های ahmad" }).click();
  await laptop.getByRole("alert").filter({ hasText: "۱ تغییر هنوز در حساب نیست" }).waitFor();
  await laptop.context().clearCookies();
  await logIn(laptop, "ahmad");
  await laptop.waitForURL("**/today");
  await until("sent after returning", async () => (await stored(laptop, "sync")).outbox.length === 0);
  await phone.reload({ waitUntil: "networkidle" });
  await until("kept meal arrives", async () => (await names(phone)).includes("چای بعد از خروج"));

  // The other account sees none of it.
  const friend = await openDevice();
  await logIn(friend, "sara");
  await friend.waitForURL("**/onboarding");
  assert.equal(await stored(friend, "diary"), null);

  // Deleting the account keeps the diary on this device.
  const before = await stored(phone, "diary");
  await phone.goto(`${BASE}/account`, { waitUntil: "networkidle" });
  await phone.getByRole("button", { name: "حذف حساب" }).click();
  await field(phone, "رمز فعلی").fill(PASSWORD);
  await press(phone, "حسابم را برای همیشه حذف کن");
  await phone.waitForURL("**/settings");
  await phone.getByRole("link", { name: "ورود به حساب" }).waitFor();
  assert.deepEqual(await stored(phone, "diary"), before);
  assert.equal(await stored(phone, "sync"), null);

  assert.deepEqual(errors, []);
  console.log("E2E SYNC PASS");
} catch (error) {
  for (const [index, page] of browser.contexts().flatMap((context) => context.pages()).entries()) {
    await page.screenshot({ path: path.join(outDir, `sync-failure-${index}.png`) });
  }
  throw error;
} finally {
  await browser.close();
  await server.stop();
  await database.drop();
}
