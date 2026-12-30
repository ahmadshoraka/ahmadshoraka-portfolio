import { chromium } from "playwright";
import fs from "fs";
import path from "path";

const outDir = process.env.E2E_OUT_DIR || "/opt/cursor/artifacts";
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  locale: "fa-IR",
});

const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});

const nav = () => page.locator("nav.bottom-nav");

await page.goto("http://127.0.0.1:3000/", { waitUntil: "networkidle" });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: "networkidle" });
await page.getByRole("link", { name: "شروع کن" }).click();
await page.waitForURL("**/onboarding");

// #18: clearing numeric input should stay empty, not sticky 0
const age = page.locator("#age");
await age.fill("28");
await age.fill("");
const ageAfterClear = await age.inputValue();
if (ageAfterClear !== "") {
  console.error("FAIL: age input sticky zero/value after clear:", ageAfterClear);
  process.exit(1);
}
await age.fill("28");

await page.getByRole("textbox", { name: "نام" }).fill("آزما");
await page.getByRole("button", { name: "ادامه" }).click();
await page.getByRole("button", { name: "ادامه" }).click();
await page.getByRole("button", { name: "برو به امروز" }).click();
await page.waitForURL("**/today");
await page.screenshot({
  path: path.join(outDir, "vorood-header-today.png"),
  fullPage: true,
});

const headerBox = await page.locator("header.topbar").boundingBox();
if (!headerBox || headerBox.width < 380) {
  console.error("FAIL: header not near full mobile width", headerBox);
  process.exit(1);
}

// Profile can be opened from today, edited, and the daily target updates.
const targetBefore = await page.locator(".panel-hero .stat strong").first().innerText();
await page.getByRole("link", { name: "پروفایل", exact: true }).click();
await page.waitForURL("**/profile");
await page.getByRole("heading", { name: "اطلاعات فعلی" }).waitFor();
await page.getByText("آزما", { exact: true }).waitFor();
await page.getByRole("button", { name: "ویرایش اطلاعات" }).click();
await page.getByLabel("وزن فعلی").fill("82");
await page.getByRole("button", { name: "ذخیره تغییرات" }).click();
await page.getByText("پروفایل ذخیره شد").waitFor();
await page.getByRole("link", { name: "برو به امروز" }).click();
await page.waitForURL("**/today");
const targetAfter = await page.locator(".panel-hero .stat strong").first().innerText();
if (!targetAfter || targetAfter === targetBefore) {
  console.error("FAIL: today calorie target did not change after profile edit", {
    targetBefore,
    targetAfter,
  });
  process.exit(1);
}
await page.reload({ waitUntil: "networkidle" });
const targetAfterReload = await page.locator(".panel-hero .stat strong").first().innerText();
if (targetAfterReload !== targetAfter) {
  console.error("FAIL: edited calorie target did not survive reload", {
    targetAfter,
    targetAfterReload,
  });
  process.exit(1);
}
await page.screenshot({ path: path.join(outDir, "vorood-profile-target-updated.png") });

// #23: today sections must have vertical gap on mobile
const todayGaps = await page.evaluate(() => {
  const layout = document.querySelector(".today-layout");
  if (!layout) return null;
  const style = getComputedStyle(layout);
  const children = [...layout.children];
  if (children.length < 2) return { gap: style.gap, childCount: children.length };
  const a = children[0].getBoundingClientRect();
  const b = children[1].getBoundingClientRect();
  return {
    gap: style.gap,
    spaceBetween: Math.round(b.top - a.bottom),
    childCount: children.length,
  };
});
if (!todayGaps || todayGaps.spaceBetween < 12) {
  console.error("FAIL: /today mobile section spacing too tight", todayGaps);
  process.exit(1);
}
await page.screenshot({ path: path.join(outDir, "vorood-today-section-gaps.png") });

await nav().getByRole("link", { name: "ثبت غذا" }).click();
await page.waitForURL("**/log");

// #21: info + search stay put; only the food list scrolls
const searchBox = page.locator("#q");
await searchBox.waitFor({ timeout: 5000 });
const beforeScroll = await page.evaluate(() => {
  const sticky = document.querySelector(".log-sticky");
  const scroll = document.querySelector(".log-scroll");
  const search = document.querySelector("#q");
  if (!sticky || !scroll || !search) return null;
  scroll.scrollTop = scroll.scrollHeight;
  const sr = search.getBoundingClientRect();
  return {
    searchTop: Math.round(sr.top),
    searchVisible: sr.top >= 0 && sr.bottom <= window.innerHeight,
    scrollTop: scroll.scrollTop,
    canScroll: scroll.scrollHeight > scroll.clientHeight + 4,
    bodyOverflow: document.documentElement.scrollHeight - window.innerHeight,
    frameHeight: Math.round(
      document.querySelector(".app-frame.log-mode")?.getBoundingClientRect().height ?? 0,
    ),
    viewportHeight: window.innerHeight,
  };
});
if (
  !beforeScroll ||
  !beforeScroll.searchVisible ||
  !beforeScroll.canScroll ||
  beforeScroll.bodyOverflow > 4 ||
  Math.abs(beforeScroll.frameHeight - beforeScroll.viewportHeight) > 4
) {
  console.error("FAIL: /log sticky search / list scroll layout", beforeScroll);
  process.exit(1);
}
await page.screenshot({ path: path.join(outDir, "vorood-e2e-log-sticky.png") });

// #24: ingredients → estimate → editable totals → save
await page.getByRole("tab", { name: "مواد" }).click();
await page.locator("#iingredients").fill("برنج ۱ بشقاب\nسینه مرغ ۱۰۰ گرم\nروغن ۱ قاشق");
await page.locator(".log-form-actions").getByRole("button", { name: "محاسبه کالری و ماکرو" }).click();
await page.locator("#ecal").waitFor({ timeout: 8000 });
const estimatedCal = await page.locator("#ecal").inputValue();
if (!estimatedCal || Number(estimatedCal) < 100) {
  console.error("FAIL: ingredients estimate too low/empty", estimatedCal);
  process.exit(1);
}
await page.locator("#ename").fill("ناهار تست مواد");
await page.screenshot({ path: path.join(outDir, "vorood-ingredients-estimate.png") });
await page.locator(".log-form-actions").getByRole("button", { name: "ثبت این وعده" }).click();
await page.waitForURL("**/today");
const ingredientsMeal = page.locator(".list-item").filter({ hasText: "ناهار تست مواد" });
await ingredientsMeal.waitFor({ timeout: 5000 });
const ingredientsSource = await page.evaluate(() => {
  const diary = JSON.parse(localStorage.getItem("vorood.diary.v1") || "[]");
  return diary.find((entry) => entry.name === "ناهار تست مواد")?.source ?? null;
});
if (ingredientsSource !== "ingredients") {
  console.error("FAIL: ingredients entry not saved with ingredients source", ingredientsSource);
  process.exit(1);
}
if (await ingredientsMeal.locator(".badge").count()) {
  console.error("FAIL: today meal row still shows a category chip");
  process.exit(1);
}
await page.screenshot({ path: path.join(outDir, "vorood-ingredients-saved.png") });

await nav().getByRole("link", { name: "ثبت غذا" }).click();
await page.waitForURL("**/log");

// #22: mobile scrollbars should be visually hidden (scroll still works)
const mobileScrollbars = await page.evaluate(() => {
  const log = document.querySelector(".log-scroll");
  if (!log) return null;
  const style = getComputedStyle(log);
  return {
    scrollbarWidth: style.scrollbarWidth,
    canScroll: log.scrollHeight > log.clientHeight + 4,
  };
});
if (!mobileScrollbars?.canScroll || mobileScrollbars.scrollbarWidth !== "none") {
  console.error("FAIL: /log mobile scrollbar should be hidden", mobileScrollbars);
  process.exit(1);
}

await page.getByRole("tab", { name: "کاتالوگ" }).click();
const catalogCountText = await page.locator(".log-catalog-count").innerText();
if (!catalogCountText.includes("غذا در بانک")) {
  console.error("FAIL: catalog count missing", catalogCountText);
  process.exit(1);
}
await page.locator("#q").fill("بربری");
await page.locator(".list-item").filter({ hasText: "نان بربری" }).waitFor({ timeout: 5000 });
const barbariCount = await page.locator(".list-item").count();
if (barbariCount < 1) {
  console.error("FAIL: search بربری returned no catalog rows");
  process.exit(1);
}
await page.locator("#q").fill("كباب");
await page.locator(".list-item").filter({ hasText: "کباب" }).first().waitFor({ timeout: 5000 });
await page.locator("#q").fill("");
await page.getByRole("button", { name: "صبحانه", exact: true }).click();
await page.locator(".list-item").filter({ hasText: "نان سنگک" }).waitFor({ timeout: 5000 });
const breakfastHasStew = await page.locator(".list-item").filter({ hasText: "خورش قیمه" }).count();
if (breakfastHasStew) {
  console.error("FAIL: breakfast filter still shows lunch stew");
  process.exit(1);
}
await page.getByRole("button", { name: "همه", exact: true }).click();
await page.screenshot({ path: path.join(outDir, "vorood-e2e-catalog-search.png") });

// Spelling variants, half-spaces and colloquial forms must reach the same food
for (const [typed, expected] of [
  ["تخم مرغ آب پز", "تخم‌مرغ آب‌پز"],
  ["غرمه سبزی", "قورمه سبزی"],
  ["خورشت کرفس", "خورش کرفس"],
  ["فسنجون", "فسنجان"],
  ["زرشک پلو", "زرشک‌پلو با مرغ"],
  ["میرزا قاسمی", "میرزاقاسمی"],
]) {
  await page.locator("#q").fill(typed);
  await page
    .locator(".list-item")
    .first()
    .filter({ hasText: expected })
    .waitFor({ timeout: 5000 })
    .catch(() => {
      console.error(`FAIL: search "${typed}" does not put "${expected}" first`);
      process.exit(1);
    });
}
await page.locator("#q").fill("");

// The long list renders in steps, and scrolling reaches the last food
await page.getByText("غذا در بانک").waitFor({ timeout: 5000 });
const catalogTotal = Number(
  catalogCountText.replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d)).replace(/\D/g, ""),
);
const firstRows = await page.locator(".list-item").count();
if (catalogTotal < 500 || firstRows > 120) {
  console.error("FAIL: catalog too small or fully rendered at once", { catalogTotal, firstRows });
  process.exit(1);
}
await page
  .waitForFunction(
    (total) => {
      const scroll = document.querySelector(".log-scroll");
      scroll.scrollTop = scroll.scrollHeight;
      return document.querySelectorAll(".log-scroll .list-item").length === total;
    },
    catalogTotal,
    { timeout: 15000 },
  )
  .catch(() => {
    console.error("FAIL: scrolling does not reach the end of the catalog");
    process.exit(1);
  });
const chipRow = await page.locator(".log-catalog-filters").boundingBox();
if (!chipRow || chipRow.height > 60) {
  console.error("FAIL: category chips take more than one row on mobile", chipRow);
  process.exit(1);
}
const eggRow = page.locator(".list-item").filter({ hasText: "تخم‌مرغ آب‌پز" });
await eggRow.getByRole("button", { name: "افزودن" }).click();
await page.waitForURL("**/today");
const eatenText = await page.locator(".stat").nth(1).innerText();
const eggLogged = await page
  .locator(".list-item")
  .filter({ hasText: "تخم‌مرغ" })
  .count();
await page.screenshot({
  path: path.join(outDir, "vorood-e2e-after-add.png"),
  fullPage: true,
});

// #7: edit opens the matching log tab, then copy yesterday's meals onto today
await page.getByRole("button", { name: "کارهای تخم‌مرغ آب‌پز" }).click();
await page.getByRole("menuitem", { name: "ویرایش تخم‌مرغ آب‌پز" }).click();
await page.waitForURL(/\/log\?edit=/);
await page.getByRole("tab", { name: "کاتالوگ", selected: true }).waitFor({ timeout: 5000 });
await page.getByText("در حال ویرایش").waitFor({ timeout: 5000 });
await page.getByRole("button", { name: "جایگزین" }).first().waitFor({ timeout: 5000 });
await page.screenshot({ path: path.join(outDir, "vorood-e2e-edit-meal.png") });
await page.getByRole("tab", { name: "دستی" }).click();
await page.getByLabel("نام غذا").fill("تخم‌مرغ آب‌پز");
await page.getByLabel("کالری").fill("90");
await page.screenshot({ path: path.join(outDir, "vorood-e2e-edit-manual.png") });
await page.getByRole("button", { name: "ذخیره تغییرات" }).click();
await page.waitForURL("**/today");
const editedEgg = page.locator(".list-item").filter({ hasText: "تخم‌مرغ آب‌پز" });
await editedEgg.waitFor({ timeout: 5000 });
const editedEggText = await editedEgg.innerText();
if (!editedEggText.includes("۹۰") && !editedEggText.includes("90")) {
  console.error("FAIL: edited meal calories not reflected", editedEggText);
  process.exit(1);
}

await page.evaluate(() => {
  const key = "vorood.diary.v1";
  const diary = JSON.parse(localStorage.getItem(key) || "[]");
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [year, month, day] = today.split("-").map(Number);
  const yesterdayDate = new Date(Date.UTC(year, month - 1, day - 1));
  const yesterday = `${yesterdayDate.getUTCFullYear()}-${String(yesterdayDate.getUTCMonth() + 1).padStart(2, "0")}-${String(yesterdayDate.getUTCDate()).padStart(2, "0")}`;
  diary.unshift({
    id: "ent_yesterday_test",
    dateKey: yesterday,
    name: "نان و پنیر",
    calories: 220,
    proteinG: 10,
    carbG: 28,
    fatG: 8,
    source: "manual",
    createdAt: new Date().toISOString(),
  });
  localStorage.setItem(key, JSON.stringify(diary));
});
await page.reload({ waitUntil: "networkidle" });
page.once("dialog", (dialog) => dialog.accept());
await page.getByRole("button", { name: "کپی از دیروز" }).click();
await page.getByText("نان و پنیر").waitFor({ timeout: 5000 });
await page.screenshot({ path: path.join(outDir, "vorood-e2e-copy-yesterday.png") });
const copiedMeal = await page.locator(".list-item").filter({ hasText: "نان و پنیر" }).count();
if (copiedMeal < 1) {
  console.error("FAIL: yesterday meal was not copied");
  process.exit(1);
}

await nav().getByRole("link", { name: "ثبت غذا" }).click();
await page.waitForURL("**/log");
await page.getByRole("tab", { name: "AI" }).click();
await page.getByText("تازه‌سازی پیشنهادها").waitFor({ timeout: 10000 });
await page.locator(".list-item").first().waitFor({ timeout: 10000 });
await page.screenshot({ path: path.join(outDir, "vorood-e2e-ai.png") });
const aiOk = (await page.locator(".list-item").count()) > 0;

await nav().getByRole("link", { name: "دستیار" }).click();
await page.waitForURL("**/chat");
const composer = page.locator(".chat-composer-dock");
await composer.waitFor({ timeout: 5000 });
const composerBox = await composer.boundingBox();
const viewport = page.viewportSize();
if (!composerBox || !viewport || composerBox.y + composerBox.height > viewport.height + 2) {
  console.error("FAIL: composer not fully visible in viewport", composerBox, viewport);
  process.exit(1);
}
const frameBox = await page.locator(".app-frame.chat-mode").boundingBox();
if (!frameBox || !viewport || Math.abs(frameBox.height - viewport.height) > 4) {
  console.error("FAIL: chat frame height does not match viewport", frameBox, viewport);
  process.exit(1);
}
const nestedScroll = await page.locator(".chat-log").count();
if (nestedScroll !== 0) {
  console.error("FAIL: nested chat-log scroll container still present");
  process.exit(1);
}
await page.getByRole("button", { name: "شام چی بخورم؟" }).click();
await page.locator(".bubble.user").filter({ hasText: "شام چی بخورم؟" }).waitFor({ timeout: 5000 });
await page
  .locator(".bubble.assistant")
  .filter({ hasText: "کالری" })
  .waitFor({ timeout: 10000 });
await page.screenshot({ path: path.join(outDir, "vorood-e2e-chat.png") });
const bubbles = await page.locator(".bubble.assistant").count();
const chatScrollbars = await page.evaluate(() => {
  const suggestions = document.querySelector(".chat-suggestions");
  const thread = document.querySelector(".chat-thread");
  if (!suggestions || !thread) return null;
  return {
    suggestionsScrollbar: getComputedStyle(suggestions).scrollbarWidth,
    threadScrollbar: getComputedStyle(thread).scrollbarWidth,
  };
});
if (
  !chatScrollbars ||
  chatScrollbars.suggestionsScrollbar !== "none" ||
  chatScrollbars.threadScrollbar !== "none"
) {
  console.error("FAIL: /chat mobile scrollbars should be hidden", chatScrollbars);
  process.exit(1);
}
const chatFit = await page.evaluate(() => {
  const frame = document.querySelector(".app-frame.chat-mode");
  const composer = document.querySelector(".chat-composer-dock");
  if (!frame || !composer) return null;
  const fr = frame.getBoundingClientRect();
  const cr = composer.getBoundingClientRect();
  return {
    frameHeight: Math.round(fr.height),
    viewportHeight: window.innerHeight,
    composerBottom: Math.round(cr.bottom),
    bodyOverflow: document.documentElement.scrollHeight - window.innerHeight,
  };
});

// #20: desktop content should span the viewport, not a 480px phone column
await page.setViewportSize({ width: 1280, height: 800 });
await page.goto("http://127.0.0.1:3000/today", { waitUntil: "networkidle" });
const desktopToday = await page.evaluate(() => {
  const frame = document.querySelector(".app-frame");
  const nav = document.querySelector("nav.bottom-nav");
  if (!frame || !nav) return null;
  const fr = frame.getBoundingClientRect();
  const nr = nav.getBoundingClientRect();
  return {
    frameWidth: Math.round(fr.width),
    navWidth: Math.round(nr.width),
    viewportWidth: window.innerWidth,
  };
});
await page.screenshot({ path: path.join(outDir, "vorood-desktop-today.png") });
await page.goto("http://127.0.0.1:3000/log", { waitUntil: "networkidle" });
const desktopLog = await page.evaluate(() => {
  const frame = document.querySelector(".app-frame");
  const list = document.querySelector(".log-scroll .list");
  if (!frame || !list) return null;
  const styles = getComputedStyle(list);
  return {
    frameWidth: Math.round(frame.getBoundingClientRect().width),
    listColumns: styles.gridTemplateColumns.split(" ").filter(Boolean).length,
    viewportWidth: window.innerWidth,
  };
});
await page.screenshot({ path: path.join(outDir, "vorood-desktop-log.png") });

// #22 desktop: scrollbars may remain visible (do not force-hide)
const desktopScrollbar = await page.evaluate(() => {
  const log = document.querySelector(".log-scroll");
  if (!log) return null;
  return getComputedStyle(log).scrollbarWidth;
});

// #20 follow-up: onboarding zones — intro top, actions near bottom
await page.evaluate(() => localStorage.clear());
await page.goto("http://127.0.0.1:3000/onboarding", { waitUntil: "networkidle" });
await page.waitForSelector(".form-actions");
const desktopForm = await page.evaluate(() => {
  const intro = document.querySelector(".form-intro");
  const body = document.querySelector(".form-screen-body");
  const actions = document.querySelector(".form-actions");
  if (!intro || !body || !actions) return null;
  const ir = intro.getBoundingClientRect();
  const br = body.getBoundingClientRect();
  const ar = actions.getBoundingClientRect();
  return {
    introTop: Math.round(ir.top),
    bodyTop: Math.round(br.top),
    actionsBottom: Math.round(ar.bottom),
    viewportHeight: window.innerHeight,
    actionsNearBottom: ar.bottom > window.innerHeight * 0.75,
    introAboveBody: ir.bottom <= br.top + 8,
  };
});
await page.screenshot({ path: path.join(outDir, "vorood-desktop-onboarding.png") });
if (
  !desktopForm ||
  !desktopForm.actionsNearBottom ||
  !desktopForm.introAboveBody
) {
  console.error("FAIL: desktop onboarding form zones", desktopForm);
  process.exit(1);
}

// #20 follow-up: log manual/ingredients actions sit in bottom form-actions
await page.evaluate(() => {
  localStorage.setItem(
    "vorood.profile.v1",
    JSON.stringify({
      id: "e2e",
      name: "آزما",
      sex: "female",
      age: 28,
      heightCm: 165,
      weightKg: 70,
      targetWeightKg: 65,
      activity: "light",
      level: "beginner",
      dailyCalorieTarget: 1467,
      proteinTargetG: 0,
      carbTargetG: 0,
      fatTargetG: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
  );
  localStorage.setItem("vorood.diary.v1", "[]");
  localStorage.setItem("vorood.chat.v1", "[]");
});
await page.goto("http://127.0.0.1:3000/log", { waitUntil: "networkidle" });
await page.getByRole("tab", { name: "دستی" }).click();
const desktopManual = await page.evaluate(() => {
  const actions = document.querySelector(".log-form-actions");
  const body = document.querySelector(".log-form-body");
  const intro = document.querySelector(".form-intro");
  if (!actions || !body || !intro) return null;
  const ar = actions.getBoundingClientRect();
  const br = body.getBoundingClientRect();
  const ir = intro.getBoundingClientRect();
  return {
    introAboveBody: ir.bottom <= br.top + 12,
    bodyAboveActions: br.top < ar.top,
    actionsNearBottom: ar.bottom > window.innerHeight * 0.7,
    submitInActions: !!actions.querySelector('button[type="submit"]'),
  };
});
await page.screenshot({ path: path.join(outDir, "vorood-desktop-log-manual.png") });
await page.getByRole("tab", { name: "مواد" }).click();
const desktopIngredients = await page.evaluate(() => {
  const actions = document.querySelector(".log-form-actions");
  const body = document.querySelector(".log-form-body");
  if (!actions || !body) return null;
  const ar = actions.getBoundingClientRect();
  return {
    actionsNearBottom: ar.bottom > window.innerHeight * 0.7,
    estimateInActions: /محاسبه/.test(actions.textContent || ""),
  };
});
await page.screenshot({ path: path.join(outDir, "vorood-desktop-log-ingredients.png") });
if (
  !desktopManual?.introAboveBody ||
  !desktopManual?.bodyAboveActions ||
  !desktopManual?.actionsNearBottom ||
  !desktopManual?.submitInActions ||
  !desktopIngredients?.actionsNearBottom ||
  !desktopIngredients?.estimateInActions
) {
  console.error("FAIL: desktop log form zones", { desktopManual, desktopIngredients });
  process.exit(1);
}

const result = {
  ageAfterClear,
  headerWidth: headerBox.width,
  todayGaps,
  eatenText,
  logSticky: beforeScroll,
  mobileScrollbars,
  chatScrollbars,
  aiOk,
  assistantBubbles: bubbles,
  chatFit,
  desktopToday,
  desktopLog,
  desktopForm,
  desktopManual,
  desktopIngredients,
  desktopScrollbar,
  pageErrors: errors,
};
console.log(JSON.stringify(result, null, 2));
if (!eggLogged) {
  console.error("FAIL: egg not logged on today", eatenText);
  process.exit(1);
}
const eatenDigits = eatenText.replace(/[^\d۰-۹]/g, "");
if (!eatenDigits) {
  console.error("FAIL: eaten calories missing", eatenText);
  process.exit(1);
}
if (!aiOk || bubbles < 1) {
  console.error("FAIL: AI or chat incomplete");
  process.exit(1);
}
if (
  !desktopToday ||
  desktopToday.frameWidth < 1100 ||
  desktopToday.navWidth < 1100 ||
  !desktopLog ||
  desktopLog.frameWidth < 1100 ||
  desktopLog.listColumns < 2
) {
  console.error("FAIL: desktop full-width layout", { desktopToday, desktopLog });
  process.exit(1);
}
if (desktopScrollbar === "none") {
  console.error("FAIL: desktop scrollbar should not be force-hidden", desktopScrollbar);
  process.exit(1);
}
if (errors.length) {
  console.error("FAIL: page errors", errors);
  process.exit(1);
}

const stored = await page.evaluate(() => ({
  profile: localStorage.getItem("vorood.profile.v1"),
  diary: localStorage.getItem("vorood.diary.v1"),
}));
const darkPage = await browser.newPage({
  viewport: { width: 390, height: 844 },
  locale: "fa-IR",
  colorScheme: "dark",
});
const darkCdp = await darkPage.context().newCDPSession(darkPage);
await darkCdp.send("Emulation.setAutoDarkModeOverride", { enabled: true });
await darkPage.goto("http://127.0.0.1:3000/", { waitUntil: "domcontentloaded" });
await darkPage.evaluate((data) => {
  if (data.profile) localStorage.setItem("vorood.profile.v1", data.profile);
  if (data.diary) localStorage.setItem("vorood.diary.v1", data.diary);
}, stored);
await darkPage.goto("http://127.0.0.1:3000/today", { waitUntil: "networkidle" });
const darkContrast = await darkPage.evaluate(() => {
  const parse = (value) => {
    const m = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (!m) return null;
    return (Number(m[1]) * 299 + Number(m[2]) * 587 + Number(m[3]) * 114) / 1000;
  };
  const body = getComputedStyle(document.body);
  const panel = document.querySelector(".panel");
  const muted = document.querySelector(".muted, .topbar-title, .stat span");
  return {
    colorScheme: getComputedStyle(document.documentElement).colorScheme,
    bodyLum: parse(body.color),
    panelBg: panel ? getComputedStyle(panel).backgroundColor : null,
    panelLum: panel ? parse(getComputedStyle(panel).backgroundColor) : null,
    mutedLum: muted ? parse(getComputedStyle(muted).color) : null,
    ink: body.color,
  };
});
await darkPage.screenshot({
  path: path.join(outDir, "vorood-dark-today.png"),
  fullPage: true,
});
await darkPage.goto("http://127.0.0.1:3000/log", { waitUntil: "networkidle" });
await darkPage.screenshot({ path: path.join(outDir, "vorood-dark-log.png") });
await darkPage.close();
if (
  !darkContrast.colorScheme.includes("dark") ||
  darkContrast.bodyLum == null ||
  darkContrast.bodyLum < 180 ||
  darkContrast.panelLum == null ||
  darkContrast.panelLum > 70 ||
  darkContrast.mutedLum == null ||
  darkContrast.mutedLum < 150
) {
  console.error("FAIL: dark mode contrast", darkContrast);
  process.exit(1);
}

// A page that does not exist: Persian, in the app's colors, with a way back to today.
for (const colorScheme of ["light", "dark"]) {
  const lost = await browser.newPage({
    viewport: { width: 390, height: 844 },
    locale: "fa-IR",
    colorScheme,
  });
  const lostErrors = [];
  lost.on("pageerror", (e) => lostErrors.push(String(e)));
  await lost.goto("http://127.0.0.1:3000/", { waitUntil: "domcontentloaded" });
  await lost.evaluate((data) => {
    localStorage.setItem("vorood.profile.v1", data.profile);
  }, stored);
  const answer = await lost.goto("http://127.0.0.1:3000/no-such-page", {
    waitUntil: "networkidle",
  });
  const heading = lost.getByRole("heading", { name: "این صفحه پیدا نشد" });
  const notFound = await lost.evaluate(() => {
    const card = document.querySelector(".not-found-card");
    const m = card && getComputedStyle(card).backgroundImage.match(/(\d+),\s*(\d+),\s*(\d+)/);
    return {
      dir: document.documentElement.dir,
      title: document.title,
      bottomNav: Boolean(document.querySelector(".bottom-nav")),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      cardLum: m ? (Number(m[1]) * 299 + Number(m[2]) * 587 + Number(m[3]) * 114) / 1000 : null,
    };
  });
  await lost.screenshot({ path: path.join(outDir, `vorood-not-found-${colorScheme}.png`) });
  const dark = colorScheme === "dark";
  if (
    answer.status() !== 404 ||
    !(await heading.isVisible()) ||
    notFound.dir !== "rtl" ||
    notFound.title !== "صفحه پیدا نشد | ورود" ||
    notFound.bottomNav ||
    notFound.overflow > 1 ||
    notFound.cardLum == null ||
    (dark ? notFound.cardLum > 70 : notFound.cardLum < 200)
  ) {
    console.error("FAIL: not-found page", colorScheme, answer.status(), notFound);
    process.exit(1);
  }
  await lost.getByRole("link", { name: "برو به امروز" }).click();
  await lost.waitForURL("**/today");
  await lost.locator("nav.bottom-nav").getByRole("link", { name: "امروز" }).waitFor();
  if (lostErrors.length) {
    console.error("FAIL: not-found page errors", lostErrors);
    process.exit(1);
  }
  await lost.close();
}

await browser.close();
console.log("E2E PASS");
