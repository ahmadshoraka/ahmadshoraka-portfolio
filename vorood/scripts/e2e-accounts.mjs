import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { createTempDatabase } from "./db/temp-database.mjs";
import { startServer } from "./e2e-server.mjs";

const adminUrl = process.env.TEST_DATABASE_URL;
if (!adminUrl) {
  assert.ok(!process.env.CI, "TEST_DATABASE_URL is required in CI");
  console.log("E2E ACCOUNTS SKIPPED: TEST_DATABASE_URL is not set");
  process.exit(0);
}

const PORT = 3106;
const BASE = `http://localhost:${PORT}`;
const INVITE = "e2e-invite";
const PASSWORD = "nan-o-panir-sabzi";
const SECOND_PASSWORD = "chai-ba-nabat-dagh";
const outDir = process.env.E2E_OUT_DIR || "/opt/cursor/artifacts";
fs.mkdirSync(outDir, { recursive: true });
const oldBuild = JSON.parse(
  fs.readFileSync(new URL("../tests/fixtures/old-build-storage.json", import.meta.url), "utf8"),
);

const database = await createTempDatabase(adminUrl);
const server = await startServer(PORT, {
  VOROOD_AUTH: "on",
  APP_ORIGIN: BASE,
  DATABASE_URL: database.url,
  VOROOD_INVITE_CODE: INVITE,
});
const serverWithoutAccounts = await startServer(PORT + 1, {});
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
    const page = await context.newPage();
    return page;
  }
  const field = (page, label) => page.getByLabel(label, { exact: true });
  const submit = (page, name) => page.getByRole("button", { name, exact: true }).click();
  const alert = (page, text) => page.getByRole("alert").filter({ hasText: text }).waitFor();
  const username = async (page) =>
    (await page.evaluate(() => fetch("/api/auth/session").then((r) => r.json()))).user?.username;
  const noSidewaysScroll = async (page) =>
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `${page.url()} scrolls sideways`,
    );

  // Sign up from the first page, with every kind of mistake on the way.
  const phone = await openDevice();
  await phone.goto(BASE, { waitUntil: "networkidle" });
  await phone.getByRole("link", { name: "حساب دارم" }).click();
  await phone.waitForURL("**/login");
  await phone.getByRole("link", { name: "ساخت حساب" }).click();
  await phone.waitForURL("**/signup");
  await field(phone, "کد دعوت").fill("wrong");
  await field(phone, "نام کاربری").fill("Ahmad");
  await field(phone, "رمز").fill(PASSWORD);
  await submit(phone, "حساب بساز");
  await alert(phone, "کد دعوت درست نیست");
  await field(phone, "کد دعوت").fill(INVITE);
  await field(phone, "رمز").fill("1234567890");
  await submit(phone, "حساب بساز");
  await alert(phone, "راحت می‌شود حدس زد");
  await noSidewaysScroll(phone);
  await field(phone, "رمز").fill(PASSWORD);
  await submit(phone, "حساب بساز");

  // The recovery code must be saved before moving on.
  await phone.getByRole("heading", { name: "حسابت ساخته شد" }).waitFor();
  const code = (await phone.locator(".recovery-code").innerText()).trim();
  assert.match(code, /^\w{5}(-\w{5}){3}$/);
  await noSidewaysScroll(phone);
  assert.ok(await phone.getByRole("button", { name: "ادامه" }).isDisabled());
  const [codeFile] = await Promise.all([
    phone.waitForEvent("download"),
    phone.getByRole("button", { name: "دانلود فایل" }).click(),
  ]);
  assert.equal(codeFile.suggestedFilename(), "vorood-recovery-ahmad.txt");
  assert.ok(fs.readFileSync(await codeFile.path(), "utf8").includes(code));
  await phone.getByRole("checkbox").check();
  await phone.getByRole("button", { name: "ادامه" }).click();
  await phone.waitForURL("**/onboarding");
  assert.equal(await username(phone), "ahmad");
  const cookies = await phone.context().cookies();
  assert.deepEqual(
    cookies.map(({ name, httpOnly, sameSite }) => ({ name, httpOnly, sameSite })),
    [{ name: "vorood_session", httpOnly: true, sameSite: "Lax" }],
  );

  // A second device with its own diary: wrong password, then recovery with the code.
  const laptop = await openDevice({ colorScheme: "dark" });
  await laptop.goto(`${BASE}/manifest.webmanifest`);
  await laptop.evaluate((data) => {
    for (const [key, value] of Object.entries(data)) localStorage.setItem(key, value);
  }, oldBuild);
  await laptop.goto(`${BASE}/settings`, { waitUntil: "networkidle" });
  await laptop.getByRole("link", { name: "ورود به حساب" }).click();
  await laptop.waitForURL("**/login");
  await field(laptop, "نام کاربری").fill("ahmad");
  await field(laptop, "رمز").fill("wrong-password-here");
  await submit(laptop, "وارد شو");
  await alert(laptop, "نام کاربری یا رمز درست نیست");
  await laptop.getByRole("link", { name: "رمزم را فراموش کرده‌ام" }).click();
  await laptop.waitForURL("**/recover");
  await submit(laptop, "رمز را عوض کن");
  await alert(laptop, "همه خانه‌ها را پر کن");
  await field(laptop, "نام کاربری").fill("ahmad");
  await field(laptop, "کد بازیابی").fill(code.toLowerCase());
  await field(laptop, "رمز تازه").fill(SECOND_PASSWORD);
  await submit(laptop, "رمز را عوض کن");
  await laptop.getByRole("heading", { name: "رمزت عوض شد" }).waitFor();
  assert.notEqual((await laptop.locator(".recovery-code").innerText()).trim(), code);
  await laptop.getByRole("checkbox").check();
  await laptop.getByRole("button", { name: "ادامه" }).click();
  await laptop.getByRole("button", { name: "برو به امروز" }).click();
  await laptop.waitForURL("**/today");
  assert.equal(await username(phone), undefined, "recovery signs out the first device");

  // Change the password, then log out and in again.
  await laptop.goto(`${BASE}/settings`, { waitUntil: "networkidle" });
  await laptop.getByRole("link", { name: "مدیریت حساب" }).click();
  await laptop.waitForURL("**/account");
  await laptop.getByRole("button", { name: "تغییر رمز" }).click();
  await field(laptop, "رمز فعلی").fill("wrong-password-here");
  await field(laptop, "رمز تازه").fill(PASSWORD);
  await submit(laptop, "رمز را عوض کن");
  await alert(laptop, "رمز فعلی درست نیست");
  await field(laptop, "رمز فعلی").fill(SECOND_PASSWORD);
  await submit(laptop, "رمز را عوض کن");
  await laptop.getByRole("status").filter({ hasText: "رمزت عوض شد" }).waitFor();
  await noSidewaysScroll(laptop);
  await submit(laptop, "خروج از حساب");
  await submit(laptop, "خارج شو و پاک کن");
  await laptop.waitForURL("**/login");
  assert.equal(await username(laptop), undefined);
  await field(laptop, "نام کاربری").fill("ahmad");
  await field(laptop, "رمز").fill(PASSWORD);
  await submit(laptop, "وارد شو");
  await laptop.waitForURL("**/today");

  // Delete the account; the diary that came back from it stays on this device.
  await laptop.goto(`${BASE}/account`, { waitUntil: "networkidle" });
  await laptop.getByRole("button", { name: "حذف حساب" }).click();
  await field(laptop, "رمز فعلی").fill(PASSWORD);
  await submit(laptop, "حسابم را برای همیشه حذف کن");
  await laptop.waitForURL("**/settings");
  await laptop.getByRole("link", { name: "ورود به حساب" }).waitFor();
  const left = await laptop.evaluate(() => ({ ...localStorage }));
  assert.deepEqual(Object.keys(left).sort(), ["vorood.diary.v1", "vorood.profile.v1"]);
  for (const key of Object.keys(left)) assert.deepEqual(JSON.parse(left[key]), JSON.parse(oldBuild[key]));
  await laptop.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await field(laptop, "نام کاربری").fill("ahmad");
  await field(laptop, "رمز").fill(PASSWORD);
  await submit(laptop, "وارد شو");
  await alert(laptop, "نام کاربری یا رمز درست نیست");

  // A Persian name: an invisible mark is refused, while the same name typed with a
  // half-space and Persian digits is accepted, and logs in typed that way or from an
  // Arabic keyboard. In dark, then light.
  const typedName = "علی\u200cرضا_۸۵";
  const persian = await openDevice({ colorScheme: "dark" });
  await persian.goto(`${BASE}/signup`, { waitUntil: "networkidle" });
  await field(persian, "کد دعوت").fill(INVITE);
  await field(persian, "نام کاربری").fill("علی\u200cرضا\u200f_۸۵");
  await field(persian, "رمز").fill(PASSWORD);
  await submit(persian, "حساب بساز");
  await alert(persian, "فقط حرف فارسی، عربی یا انگلیسی");
  await field(persian, "نام کاربری").fill(typedName);
  assert.equal(await field(persian, "نام کاربری").inputValue(), typedName);
  assert.ok(await field(persian, "نام کاربری").evaluate((input) => input.matches(":dir(rtl)")));
  await submit(persian, "حساب بساز");
  await persian.getByRole("heading", { name: "حسابت ساخته شد" }).waitFor();
  await persian.getByText("نام کاربری: علیرضا_85").waitFor();
  await noSidewaysScroll(persian);
  await persian.screenshot({ path: path.join(outDir, "accounts-persian-name-created-dark.png") });
  await persian.getByRole("checkbox").check();
  await persian.getByRole("button", { name: "ادامه" }).click();
  await persian.waitForURL("**/onboarding");
  assert.equal(await username(persian), "علیرضا_85");

  for (const typed of [typedName, "عليرضا_٨٥"]) {
    const device = await openDevice({ colorScheme: "light" });
    await device.goto(`${BASE}/login`, { waitUntil: "networkidle" });
    await field(device, "نام کاربری").fill(typed);
    await field(device, "رمز").fill(PASSWORD);
    await submit(device, "وارد شو");
    await device.waitForURL(/\/(today|onboarding)$/);
    assert.equal(await username(device), "علیرضا_85", typed);
    if (typed !== typedName) continue;
    await device.goto(`${BASE}/account`, { waitUntil: "networkidle" });
    await device.getByText("حساب علیرضا_85").waitFor();
    await noSidewaysScroll(device);
    await device.screenshot({ path: path.join(outDir, "accounts-persian-name-light.png") });
  }

  // While accounts are off, nothing on screen mentions them.
  const visitor = await openDevice();
  for (const [page, landmark] of [
    ["/", "شروع کن"],
    ["/settings", "اطلاعات این دستگاه"],
  ]) {
    await visitor.goto(`http://localhost:${PORT + 1}${page}`, { waitUntil: "networkidle" });
    const text = await visitor.locator("body").innerText();
    assert.ok(text.includes(landmark), page);
    assert.ok(!text.includes("حساب"), page);
  }

  assert.deepEqual(errors, []);
  console.log("E2E ACCOUNTS PASS");
} catch (error) {
  for (const [index, page] of browser.contexts().flatMap((context) => context.pages()).entries()) {
    await page.screenshot({ path: path.join(outDir, `accounts-failure-${index}.png`) });
  }
  throw error;
} finally {
  await browser.close();
  await server.stop();
  await serverWithoutAccounts.stop();
  await database.drop();
}
