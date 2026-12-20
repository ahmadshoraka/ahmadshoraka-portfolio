import type { FoodCategory, FoodItem } from "../types";

type CatalogRow = [
  id: string,
  nameFa: string,
  calories: number,
  proteinG: number,
  carbG: number,
  fatG: number,
  servingLabel: string,
  category: FoodCategory,
  tags: string[],
  aliases?: string[],
];

/**
 * Household-portion estimates for everyday Iranian logging.
 * Values are approximate and meant for daily calorie tracking, not lab labels.
 */
const ROWS: CatalogRow[] = [
  // staples / existing ids kept stable for saved meals and ingredient matching
  ["rice-plate", "برنج سفید (یک بشقاب)", 320, 6, 70, 1, "۱ بشقاب (~200g پخته)", "meal", ["staple", "lunch", "dinner", "برنج", "چلو"], ["چلو", "پلو", "برنج"]],
  ["bread-sangak", "نان سنگک", 145, 5, 28, 1, "۱ کف دست", "breakfast", ["staple", "breakfast", "نان"], ["سنگک", "نان"]],
  ["egg-boiled", "تخم‌مرغ آب‌پز", 78, 6, 1, 5, "۱ عدد", "breakfast", ["protein", "breakfast"], ["تخم مرغ", "تخممرغ"]],
  ["chicken-breast", "سینه مرغ کبابی", 165, 31, 0, 4, "۱۰۰ گرم", "meal", ["protein", "lunch", "dinner"], ["مرغ", "سینه مرغ"]],
  ["yogurt", "ماست کم‌چرب", 70, 6, 8, 2, "۱ کاسه کوچک", "snack", ["dairy", "side", "ماست"], ["ماست"]],
  ["cucumber", "خیار", 16, 1, 4, 0, "۱ عدد متوسط", "snack", ["veg", "snack"], ["خیار"]],
  ["tomato", "گوجه فرنگی", 22, 1, 5, 0, "۱ عدد متوسط", "ingredient", ["veg"], ["گوجه", "گوجه‌فرنگی"]],
  ["apple", "سیب", 95, 0, 25, 0, "۱ عدد متوسط", "snack", ["fruit", "snack"], ["سیب"]],
  ["banana", "موز", 105, 1, 27, 0, "۱ عدد متوسط", "snack", ["fruit", "snack"], ["موز"]],
  ["gheymeh", "خورش قیمه (با برنج)", 520, 22, 55, 22, "۱ پرس معمولی", "meal", ["iranian", "lunch", "dinner"], ["قیمه", "خورش قیمه"]],
  ["ghormeh", "قورمه سبزی (با برنج)", 540, 24, 48, 26, "۱ پرس معمولی", "meal", ["iranian", "lunch", "dinner"], ["قورمه", "قورمه سبزی", "قورمه‌سبزی"]],
  ["kabab-koobideh", "کباب کوبیده", 280, 20, 2, 21, "۱ سیخ", "meal", ["iranian", "protein", "dinner"], ["کوبیده", "کباب"]],
  ["ash-reshteh", "آش رشته", 310, 12, 42, 10, "۱ کاسه", "meal", ["iranian", "lunch"], ["آش رشته"]],
  ["omelette", "املت گوجه‌ای", 220, 12, 8, 16, "۱ پرس", "breakfast", ["breakfast"], ["املت"]],
  ["salad-shirazi", "سالاد شیرازی", 45, 1, 8, 1, "۱ کاسه", "snack", ["veg", "side"], ["شیرازی"]],
  ["hummus", "حمص", 170, 8, 14, 10, "۴ قاشق غذاخوری", "snack", ["snack", "protein"], ["حمص", "حُمص"]],
  ["dates", "خرما", 66, 0, 18, 0, "۲ عدد", "snack", ["iranian", "snack"], ["خرما"]],
  ["lentil-soup", "سوپ عدس", 190, 11, 28, 4, "۱ کاسه", "meal", ["lunch", "protein"], ["عدسی سوپ"]],
  ["cheese-feta", "پنیر سفید", 90, 6, 1, 7, "۳۰ گرم", "breakfast", ["breakfast", "dairy"], ["پنیر"]],
  ["walnut", "گردو", 100, 2, 2, 10, "۴ عدد نیمه", "snack", ["snack"], ["گردو"]],
  ["cooking-oil", "روغن پخت‌وپز", 120, 0, 0, 14, "۱ قاشق غذاخوری (~14g)", "ingredient", ["cooking", "fat"], ["روغن", "روغن مایع"]],
  ["onion", "پیاز", 40, 1, 9, 0, "۱ عدد متوسط", "ingredient", ["veg", "cooking"], ["پیاز"]],

  // breads
  ["bread-barbari", "نان بربری", 260, 8, 50, 2, "۱ عدد متوسط", "breakfast", ["staple", "breakfast", "نان"], ["بربری"]],
  ["bread-lavash", "نان لواش", 90, 3, 18, 1, "۱ عدد", "breakfast", ["staple", "breakfast", "نان"], ["لواش"]],
  ["bread-taftoon", "نان تافتون", 160, 5, 32, 1, "۱ عدد", "breakfast", ["staple", "breakfast", "نان"], ["تافتون"]],
  ["bread-toast", "نان تست", 80, 3, 14, 1, "۱ برش", "breakfast", ["breakfast", "نان"], ["تست"]],
  ["bread-baguette", "نان باگت", 180, 6, 35, 1, "نصف باگت", "breakfast", ["breakfast", "نان"], ["باگت"]],

  // rice and polo
  ["rice-kateh", "کته", 280, 5, 60, 2, "۱ بشقاب", "meal", ["iranian", "staple", "lunch"], ["کته"]],
  ["rice-tahdig", "ته‌دیگ", 180, 3, 28, 6, "۱ تکه متوسط", "meal", ["iranian", "side"], ["ته دیگ", "تهدیگ"]],
  ["polo-adas", "عدس‌پلو", 430, 16, 62, 12, "۱ بشقاب", "meal", ["iranian", "lunch"], ["عدس پلو"]],
  ["polo-lubia", "لوبیاپلو", 480, 18, 58, 16, "۱ بشقاب", "meal", ["iranian", "lunch", "dinner"], ["لوبیا پلو"]],
  ["polo-baghali", "باقالی‌پلو", 450, 14, 64, 14, "۱ بشقاب", "meal", ["iranian", "lunch"], ["باقالی پلو", "باقلاپلو"]],
  ["polo-sabzi-mahi", "سبزی‌پلو با ماهی", 560, 28, 58, 20, "۱ پرس", "meal", ["iranian", "lunch", "dinner"], ["سبزی پلو", "سبزی پلو با ماهی"]],
  ["polo-zereshk-morgh", "زرشک‌پلو با مرغ", 620, 32, 68, 22, "۱ پرس", "meal", ["iranian", "lunch", "dinner"], ["زرشک پلو", "زرشک پلو با مرغ"]],
  ["polo-estamboli", "استانبولی‌پلو", 470, 16, 62, 16, "۱ بشقاب", "meal", ["iranian", "lunch"], ["استانبولی", "دمپخت"]],
  ["polo-kalam", "کلم‌پلو", 440, 14, 60, 14, "۱ بشقاب", "meal", ["iranian", "lunch"], ["کلم پلو"]],

  // stews and home meals
  ["khoresh-fesenjan", "فسنجان (با برنج)", 610, 20, 52, 34, "۱ پرس معمولی", "meal", ["iranian", "lunch", "dinner"], ["فسنجان", "خورش فسنجان"]],
  ["khoresh-karafs", "خورش کرفس (با برنج)", 500, 22, 50, 22, "۱ پرس معمولی", "meal", ["iranian", "lunch", "dinner"], ["کرفس", "خورش کرفس"]],
  ["khoresh-bademjan", "خورش بادمجان (با برنج)", 530, 18, 50, 26, "۱ پرس معمولی", "meal", ["iranian", "lunch", "dinner"], ["بادمجان", "خورش بادمجان"]],
  ["khoresh-gheymeh-bademjan", "قیمه بادمجان (با برنج)", 560, 20, 52, 28, "۱ پرس معمولی", "meal", ["iranian", "lunch", "dinner"], ["قیمه بادمجان"]],
  ["khoresh-aloo", "خورش آلو اسفناج (با برنج)", 510, 20, 50, 24, "۱ پرس معمولی", "meal", ["iranian", "lunch"], ["آلو اسفناج"]],
  ["abgoosht", "آبگوشت", 480, 28, 32, 24, "۱ کاسه با گوشت", "meal", ["iranian", "lunch"], ["دیزی"]],
  ["kotlet", "کتلت", 240, 14, 16, 14, "۲ عدد", "meal", ["iranian", "lunch", "dinner"], ["کتلت"]],
  ["kuku-sabzi", "کوکو سبزی", 210, 10, 8, 16, "۲ برش", "meal", ["iranian", "lunch"], ["کوکو"]],
  ["kuku-sibzamini", "کوکو سیب‌زمینی", 230, 8, 18, 14, "۲ برش", "meal", ["iranian", "lunch"], ["کوکو سیب زمینی"]],
  ["dolmeh", "دلمه برگ مو", 280, 8, 32, 14, "۴ عدد", "meal", ["iranian", "lunch"], ["دلمه"]],
  ["mirza-ghasemi", "میرزاقاسمی", 220, 6, 12, 16, "۱ کاسه کوچک", "meal", ["iranian", "side"], ["میرزا قاسمی"]],
  ["kashk-bademjan", "کشک بادمجان", 260, 10, 16, 18, "۱ کاسه کوچک", "meal", ["iranian", "side"], ["کشک بادمجان"]],
  ["ash-jo", "آش جو", 240, 9, 38, 6, "۱ کاسه", "meal", ["iranian", "lunch"], ["آش جو"]],
  ["ash-doogh", "آش دوغ", 230, 10, 28, 8, "۱ کاسه", "meal", ["iranian", "lunch"], ["آش دوغ"]],
  ["halim", "حلیم", 320, 16, 40, 10, "۱ کاسه", "breakfast", ["iranian", "breakfast"], ["حلیم"]],
  ["adasi", "عدسی", 220, 12, 32, 5, "۱ کاسه", "breakfast", ["iranian", "breakfast", "protein"], ["عدسی"]],
  ["mast-khiar", "ماست و خیار", 90, 5, 8, 4, "۱ کاسه کوچک", "snack", ["iranian", "side"], ["ماست خیار"]],
  ["mast-musir", "ماست موسیر", 110, 6, 8, 6, "۱ کاسه کوچک", "snack", ["iranian", "side"], ["موسیر"]],
  ["salad-olvieh", "سالاد الویه", 280, 8, 16, 20, "۴ قاشق غذاخوری", "snack", ["side"], ["الویه"]],
  ["pasta-simple", "ماکارونی", 420, 16, 58, 12, "۱ بشقاب", "meal", ["lunch", "dinner"], ["پاستا", "ماکارونی"]],
  ["soup-jo", "سوپ جو", 180, 8, 26, 5, "۱ کاسه", "meal", ["lunch"], ["سوپ"]],
  ["kaleh-pacheh", "کله‌پاچه", 450, 32, 4, 34, "۱ پرس کوچک", "breakfast", ["iranian", "breakfast"], ["کله پاچه"]],

  // kebabs and proteins
  ["kabab-barg", "کباب برگ", 320, 34, 1, 19, "۱ سیخ", "meal", ["iranian", "protein", "dinner"], ["برگ"]],
  ["kabab-joojeh", "جوجه کباب", 260, 32, 2, 13, "۱ سیخ", "meal", ["iranian", "protein", "dinner"], ["جوجه", "جوجه کباب"]],
  ["kabab-soltani", "کباب سلطانی", 620, 48, 3, 44, "۱ پرس (برگ و کوبیده)", "meal", ["iranian", "protein", "dinner"], ["سلطانی"]],
  ["chenjeh", "چنجه", 340, 32, 2, 22, "۱ سیخ", "meal", ["iranian", "protein", "dinner"], ["چنجه"]],
  ["fish-grilled", "ماهی کبابی", 220, 28, 0, 11, "۱ تکه متوسط", "meal", ["protein", "lunch", "dinner"], ["ماهی"]],
  ["ground-beef", "گوشت چرخ‌کرده پخته", 250, 22, 0, 18, "۱۰۰ گرم", "meal", ["protein"], ["گوشت چرخ کرده", "چرخکرده"]],
  ["lamb-stew-meat", "گوشت خورشتی پخته", 240, 26, 0, 15, "۱۰۰ گرم", "meal", ["protein"], ["گوشت"]],
  ["chicken-fried", "مرغ سوخاری", 290, 22, 12, 16, "۲ تکه", "meal", ["protein", "dinner"], ["سوخاری"]],
  ["egg-fried", "نیمرو", 180, 12, 1, 14, "۲ عدد", "breakfast", ["breakfast", "protein"], ["نیمرو"]],
  ["tuna-canned", "تن ماهی", 160, 24, 0, 7, "نصف قوطی", "meal", ["protein"], ["تن", "تون"]],
  ["sausage", "سوسیس", 180, 8, 3, 15, "۱ عدد", "meal", ["dinner"], ["سوسیس"]],

  // breakfast extras
  ["butter", "کره", 75, 0, 0, 8, "۱ قاشق مرباخوری", "breakfast", ["breakfast", "fat"], ["کره"]],
  ["jam", "مربا", 50, 0, 13, 0, "۱ قاشق غذاخوری", "breakfast", ["breakfast"], ["مربا"]],
  ["honey", "عسل", 64, 0, 17, 0, "۱ قاشق غذاخوری", "breakfast", ["breakfast"], ["عسل"]],
  ["cream", "سرشیر", 90, 1, 2, 9, "۱ قاشق غذاخوری", "breakfast", ["breakfast", "dairy"], ["سرشیر", "خامه"]],
  ["noon-panir", "نان و پنیر و گردو", 320, 12, 32, 16, "۱ وعده", "breakfast", ["breakfast", "iranian"], ["نان پنیر"]],
  ["halva", "حلوا شکری", 180, 2, 22, 10, "۲ قاشق غذاخوری", "breakfast", ["breakfast", "iranian"], ["حلوا"]],

  // fast food common in Iran
  ["pizza-slice", "پیتزا", 285, 12, 32, 12, "۱ برش", "meal", ["dinner"], ["پیتزا"]],
  ["hamburger", "همبرگر", 450, 22, 38, 22, "۱ عدد", "meal", ["dinner"], ["برگر"]],
  ["falafel-sandwich", "ساندویچ فلافل", 420, 14, 48, 18, "۱ عدد", "meal", ["lunch", "dinner"], ["فلافل"]],
  ["bandari", "ساندویچ بندری", 480, 16, 46, 24, "۱ عدد", "meal", ["lunch", "dinner", "iranian"], ["بندری"]],
  ["samboseh", "سمبوسه", 160, 5, 16, 8, "۱ عدد", "snack", ["snack"], ["سمبوسه"]],
  ["hotdog", "هات‌داگ", 390, 14, 36, 20, "۱ عدد", "meal", ["dinner"], ["هات داگ"]],
  ["fried-potato", "سیب‌زمینی سرخ‌کرده", 280, 3, 34, 14, "۱ پرس کوچک", "snack", ["snack"], ["سیب زمینی سرخ کرده"]],
  ["felafel-plate", "فلافل", 330, 13, 32, 16, "۵ عدد", "meal", ["lunch"], ["فلافل بشقاب"]],

  // dairy and drinks
  ["milk", "شیر", 120, 8, 12, 5, "۱ لیوان", "drink", ["dairy", "drink"], ["شیر"]],
  ["doogh", "دوغ", 70, 3, 6, 3, "۱ لیوان", "drink", ["iranian", "drink", "dairy"], ["دوغ"]],
  ["tea", "چای شیرین", 40, 0, 10, 0, "۱ استکان با ۲ حبه قند", "drink", ["drink"], ["چای"]],
  ["tea-unsweet", "چای بدون قند", 2, 0, 0, 0, "۱ استکان", "drink", ["drink"], ["چای تلخ"]],
  ["cola", "نوشابه", 140, 0, 35, 0, "۱ قوطی", "drink", ["drink"], ["نوشابه", "کوکا"]],
  ["orange-juice", "آبمیوه پرتقال", 110, 2, 26, 0, "۱ لیوان", "drink", ["drink"], ["آب پرتقال"]],
  ["coffee", "قهوه با شیر", 60, 3, 5, 3, "۱ فنجان", "drink", ["drink"], ["قهوه", "نسکافه"]],
  ["yogurt-drink", "ماست نوشیدنی", 110, 5, 14, 3, "۱ بطری کوچک", "drink", ["drink", "dairy"], ["دوغ گازدار"]],

  // fruit and veg
  ["orange", "پرتقال", 62, 1, 15, 0, "۱ عدد متوسط", "snack", ["fruit"], ["پرتقال"]],
  ["grape", "انگور", 104, 1, 27, 0, "۱ خوشه کوچک", "snack", ["fruit"], ["انگور"]],
  ["watermelon", "هندوانه", 85, 2, 21, 0, "۲ برش", "snack", ["fruit"], ["هندوانه"]],
  ["pomegranate", "انار", 120, 2, 27, 2, "۱ عدد متوسط", "snack", ["fruit"], ["انار"]],
  ["peach", "هلو", 60, 1, 14, 0, "۱ عدد متوسط", "snack", ["fruit"], ["هلو"]],
  ["kiwi", "کیوی", 42, 1, 10, 0, "۱ عدد", "snack", ["fruit"], ["کیوی"]],
  ["pear", "گلابی", 100, 1, 27, 0, "۱ عدد متوسط", "snack", ["fruit"], ["گلابی"]],
  ["melon", "طالبی", 60, 1, 14, 0, "۲ برش", "snack", ["fruit"], ["طالبی", "خربزه"]],
  ["potato-boiled", "سیب‌زمینی آب‌پز", 130, 3, 30, 0, "۱ عدد متوسط", "meal", ["veg"], ["سیب زمینی"]],
  ["carrot", "هویج", 25, 1, 6, 0, "۱ عدد متوسط", "snack", ["veg"], ["هویج"]],
  ["lettuce", "کاهو", 10, 1, 2, 0, "۱ بشقاب کوچک", "snack", ["veg"], ["کاهو"]],
  ["corn", "ذرت پخته", 90, 3, 19, 1, "۱ عدد", "snack", ["veg"], ["ذرت", "بلال"]],
  ["spinach", "اسفناج پخته", 40, 5, 7, 0, "۱ پیمانه", "ingredient", ["veg"], ["اسفناج"]],
  ["green-beans", "لوبیا سبز پخته", 44, 2, 10, 0, "۱ پیمانه", "ingredient", ["veg"], ["لوبیا سبز"]],

  // snacks
  ["chips", "چیپس", 160, 2, 15, 10, "۱ بسته کوچک", "snack", ["snack"], ["چیپس"]],
  ["biscuit", "بیسکویت", 140, 2, 20, 6, "۳ عدد", "snack", ["snack"], ["بیسکویت"]],
  ["pistachio", "پسته", 160, 6, 8, 13, "۳۰ گرم", "snack", ["snack"], ["پسته"]],
  ["almond", "بادام", 170, 6, 6, 15, "۳۰ گرم", "snack", ["snack"], ["بادام"]],
  ["ice-cream", "بستنی", 180, 3, 22, 9, "۱ اسکوپ", "snack", ["snack"], ["بستنی"]],
  ["chocolate", "شکلات", 150, 2, 17, 9, "۳ تکه", "snack", ["snack"], ["شکلات"]],
  ["cake-slice", "کیک", 220, 3, 30, 10, "۱ برش", "snack", ["snack"], ["کیک"]],
  ["popcorn", "پاپ‌کورن", 120, 3, 18, 4, "۲ پیمانه", "snack", ["snack"], ["پاپ کورن", "پف فیل"]],
  ["sunflower-seeds", "تخمه", 170, 6, 6, 14, "۳۰ گرم", "snack", ["snack"], ["تخمه"]],
  ["cookie", "کلوچه", 200, 3, 28, 8, "۲ عدد", "snack", ["snack", "iranian"], ["کلوچه"]],
  ["gaz", "گز", 120, 2, 22, 3, "۲ عدد", "snack", ["snack", "iranian"], ["گز"]],
  ["sohan", "سوهان", 160, 3, 18, 9, "۱ تکه", "snack", ["snack", "iranian"], ["سوهان"]],

  // cooking ingredients used by the ingredients tab
  ["olive-oil", "روغن زیتون", 120, 0, 0, 14, "۱ قاشق غذاخوری", "ingredient", ["cooking", "fat"], ["روغن زیتون"]],
  ["rice-cooked-100", "برنج پخته", 130, 3, 28, 0, "۱۰۰ گرم", "ingredient", ["staple"], ["برنج صد گرم"]],
  ["beans-cooked", "لوبیا پخته", 140, 9, 25, 1, "۱ پیمانه", "ingredient", ["protein"], ["لوبیا"]],
  ["chickpeas-cooked", "نخود پخته", 160, 9, 27, 3, "۱ پیمانه", "ingredient", ["protein"], ["نخود"]],
  ["lentil-cooked", "عدس پخته", 115, 9, 20, 0, "۱ پیمانه", "ingredient", ["protein"], ["عدس"]],
  ["sugar", "شکر", 50, 0, 12, 0, "۱ قاشق غذاخوری", "ingredient", ["cooking"], ["شکر"]],
  ["kashk", "کشک", 70, 5, 4, 4, "۲ قاشق غذاخوری", "ingredient", ["dairy"], ["کشک"]],
  ["olive", "زیتون", 50, 0, 2, 5, "۵ عدد", "snack", ["snack"], ["زیتون"]],
  ["torshi", "ترشی", 20, 0, 4, 0, "۱ قاشق غذاخوری", "snack", ["side"], ["ترشی"]],
  ["noon-khamei", "نون خامه‌ای", 250, 4, 28, 14, "۱ عدد", "snack", ["snack"], ["نان خامه ای"]],
];

export const FOOD_CATALOG: FoodItem[] = ROWS.map(
  ([
    id,
    nameFa,
    calories,
    proteinG,
    carbG,
    fatG,
    servingLabel,
    category,
    tags,
    aliases,
  ]) => ({
    id,
    nameFa,
    calories,
    proteinG,
    carbG,
    fatG,
    servingLabel,
    category,
    tags,
    aliases,
  }),
);

export const FOOD_CATEGORY_FILTERS: { id: FoodCategory | "all"; label: string }[] =
  [
    { id: "all", label: "همه" },
    { id: "breakfast", label: "صبحانه" },
    { id: "meal", label: "غذا" },
    { id: "snack", label: "میان‌وعده" },
    { id: "drink", label: "نوشیدنی" },
    { id: "ingredient", label: "مواد" },
  ];
