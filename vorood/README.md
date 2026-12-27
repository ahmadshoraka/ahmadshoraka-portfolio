# ورود (Vorood)

PWA تغذیه با محور **ورودی کالری به بدن**.

بازار اول: ایران · بعد: عراق  
بدون بخش ورزش · سه سطح کاربر · ثبت غذا دستی + کاتالوگ + پیشنهاد AI

## اجرای محلی

```bash
cd vorood
npm install
npm run dev
```

باز کن: [http://127.0.0.1:3000](http://127.0.0.1:3000)

## MVP فعلی

1. آنبوردینگ + محاسبه کالری هدف (Mifflin-St Jeor)
2. صفحه امروز: هدف / خورده / مانده
3. ثبت غذا: کاتالوگ ایرانی (بیش از ۷۰۰ غذا + جستجوی فارسی)، دستی، مواد، پیشنهاد AI
4. چت دستیار تغذیه (فعلاً provider fallback سمت سرور)
5. PWA manifest + قابل اجرا در مرورگر بدون نصب اجباری

## مقیاس (مسیر رشد، نه over-engineer امروز)

| لایه امروز | مسیر میلیونی |
| --- | --- |
| `localStorage` پروفایل/دفترچه | Postgres + API احراز هویت |
| کاتالوگ seed در کد | جدول `foods` + CDN/cache جستجو |
| `/api/ai/*` با fallback | LLM واقعی + rate limit + صف |
| یک سرویس Next | جدا کردن web و API در صورت نیاز |

قرارداد APIهای AI پایدار نگه داشته شده تا بدون تغییر کلاینت، provider عوض شود.

## بانک غذا

تعریف غذاها در `scripts/foods` است و خروجی آن `src/lib/foods/catalog-data.json` (این فایل را دستی ویرایش نکن).

| فایل | محتوا |
| --- | --- |
| `sources.json` | رکوردهای مرجع در ۱۰۰ گرم. کلید عددی = شناسه USDA FoodData Central، `fao:` = جدول FAO خاور نزدیک، `bmc:` = مقاله زرشک |
| `ingredients.mjs` | نام کوتاه مواد دستور پخت و رکورد مرجع هرکدام |
| `basics.mjs` و `dishes.mjs` | غذاها: `s` رکورد مستقیم، `p` نزدیک‌ترین رکورد (تخمینی)، `m` جمع مواد یک دستور پخت (تخمینی) |
| `legacy.mjs` | شناسه و نام‌هایی که قبلاً منتشر شده و باید بمانند |

بعد از افزودن غذا:

```bash
npm run foods:build   # ساخت خروجی
npm run test:foods    # بررسی داده؛ قبل از هر build هم خودکار اجرا می‌شود
```

بررسی داده این‌ها را رد می‌کند: شناسه، نام یا مترادف تکراری، کالری غیرمنطقی در ۱۰۰ گرم، ناهماهنگی ماکرو با کالری، و حذف شناسه‌های قبلی. غذای بدون رکورد معتبر را اضافه نکن.

منابع: [USDA FoodData Central](https://fdc.nal.usda.gov/)، [FAO Food composition tables for the Near East](https://www.fao.org/4/x6879e/x6879e00.htm)، [ترکیب زرشک](https://pmc.ncbi.nlm.nih.gov/articles/PMC8902769/).

## تست

```bash
npm run lint
npm run typecheck
npm run test:unit
npm run build && npm start   # در یک ترمینال
npm run test:e2e             # در ترمینال دیگر
```

GitHub همین مراحل را روی هر PR اجرا می‌کند (`.github/workflows/vorood-ci.yml`). هر merge به `main` مستقیم روی سایت زنده منتشر می‌شود، پس فقط با تست سبز merge کنید.

## اطلاعات کاربر

پروفایل، وعده‌ها و گفتگوها فقط در `localStorage` همان مرورگر هستند (`src/lib/storage`). کاربر از صفحه «تنظیمات» فایل پشتیبان می‌گیرد یا برمی‌گرداند. داده‌ای که خوانده نشود با کلید `vorood.damaged.*` کنار گذاشته می‌شود و پاک نمی‌شود.

شکل داده‌های ذخیره‌شده را بدون تبدیل عوض نکنید: `tests/fixtures/old-build-storage.json` داده واقعی نسخه قبلی است و باید همیشه بدون تغییر باز شود.

## سلامت API

`GET /api/health`
