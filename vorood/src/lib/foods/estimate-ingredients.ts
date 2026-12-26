import { FOOD_CATALOG, searchFoods } from "./seed-ir";
import { joinedKey, normalizeFa, toAsciiDigits } from "./normalize";
import type { FoodItem } from "../types";

export type IngredientLineResult = {
  raw: string;
  matched: boolean;
  foodId?: string;
  name: string;
  quantity: number;
  assumption: string;
  calories: number;
  proteinG: number;
  carbG: number;
  fatG: number;
};

export type IngredientsEstimate = {
  lines: IngredientLineResult[];
  totals: {
    calories: number;
    proteinG: number;
    carbG: number;
    fatG: number;
  };
  suggestedName: string;
  unmatchedCount: number;
};

type Quantity = { grams?: number; count?: number; unit?: string; rest: string };

const UNITS =
  "کف ?دست|عدد|دانه|تا|سیخ|بشقاب|کفگیر|قاشق|پرس|لیوان|استکان|فنجان|پیمانه|کاسه|برش|مشت|تکه|ورق|اسکوپ|حبه|بسته|قوطی|حلقه";
const SPOON_SIZES = "غذا ?خوری|سوپ ?خوری|مربا ?خوری|چای ?خوری";
const NUMBER = "\\d+(?:[./]\\d+)?";
const NUMBER_WORDS: Record<string, number> = {
  نیم: 0.5,
  نصف: 0.5,
  یک: 1,
  دو: 2,
  سه: 3,
  چهار: 4,
  پنج: 5,
};

/** Persian decimals are often typed as 1/5 for 1.5; 1/2 and 1/4 are read as fractions. */
function toNumber(text: string): number {
  if (text === "1/2") return 0.5;
  if (text === "1/4") return 0.25;
  return Number(text.replace("/", "."));
}

function parseQuantity(line: string): Quantity {
  const text = toAsciiDigits(line)
    .replace(/٫/g, ".")
    .replace(/\u200c/g, " ")
    .replace(/(^|\s)(نیم|نصف|یک|دو|سه|چهار|پنج)(?=\s)/g, (_, gap, word) => `${gap}${NUMBER_WORDS[word]}`)
    .trim();
  const without = (part: string) => text.replace(part, " ").replace(/\s+/g, " ").trim();

  const weight = text.match(new RegExp(`(${NUMBER})\\s*(کیلو ?گرم|کیلو|kg|گرم|gram|gr|g)(?![\\p{L}])`, "iu"));
  if (weight) {
    const grams = toNumber(weight[1]) * (/کیلو|kg/i.test(weight[2]) ? 1000 : 1);
    return { grams, rest: without(weight[0]) };
  }

  const count = text.match(
    new RegExp(`(${NUMBER})(?:\\s*(${UNITS})(?:\\s+(?:${SPOON_SIZES}))?(?![\\p{L}]))?`, "u"),
  );
  if (count && toNumber(count[1]) > 0) {
    const small = /چای ?خوری|مربا ?خوری/.test(count[0]);
    const unit = count[2];
    return {
      count: toNumber(count[1]),
      unit: small ? "قاشق کوچک" : unit === "تا" || unit === "دانه" ? "عدد" : unit,
      rest: without(count[0]),
    };
  }
  return { rest: text };
}

const formatFa = (value: number) => new Intl.NumberFormat("fa-IR").format(value);

/** A label such as "۲ قاشق غذاخوری، ۲۵ گرم" already describes several units. */
function labelCount(food: FoodItem): { count: number; unit: string } {
  const head = toAsciiDigits(food.servingLabel).split("،")[0].replace(/^نصف(?=\s)/, "0.5");
  const match = head.match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
  if (!match) return { count: 1, unit: "" };
  return { count: Number(match[1]) || 1, unit: joinedKey(match[2]) };
}

function servingsFor(quantity: Quantity, food: FoodItem): { servings: number; note: string } {
  if (quantity.grams != null) {
    return { servings: quantity.grams / food.servingGrams, note: `${formatFa(quantity.grams)} گرم` };
  }
  if (quantity.count == null) {
    return { servings: 1, note: "۱ وعده مرجع (مقدار ذکر نشده)" };
  }
  const { count, unit = "عدد" } = quantity;
  const label = labelCount(food);
  if (quantity.unit === "عدد" && /^(مشت|خوشه|کاسه|پیمانه|لیوان|قاشق|کفگیر)/.test(label.unit)) {
    return { servings: 1, note: "وزن هر عدد معلوم نیست، ۱ وعده مرجع حساب شد" };
  }
  const smallSpoonLabel = /چایخوری|مرباخوری/.test(label.unit);
  if (unit === "قاشق" || unit === "قاشق کوچک") {
    const sameSpoon = label.unit.startsWith("قاشق") && smallSpoonLabel === (unit === "قاشق کوچک");
    if (!sameSpoon) {
      const spoonGrams = unit === "قاشق" ? 15 : 5;
      return {
        servings: (count * spoonGrams) / food.servingGrams,
        note: `${formatFa(count)} قاشق، هر کدام حدود ${formatFa(spoonGrams)} گرم`,
      };
    }
  }
  const perPiece = unit === "عدد" || label.unit.startsWith(joinedKey(unit).replace("کوچک", ""));
  return { servings: perPiece ? count / label.count : count, note: `${formatFa(count)} ${unit}` };
}

const FOOD_BY_KEY = new Map<string, FoodItem>();
for (const food of FOOD_CATALOG) {
  for (const text of [food.nameFa, food.nameFa.split("(")[0], ...(food.aliases ?? [])]) {
    const key = joinedKey(text);
    if (key && !FOOD_BY_KEY.has(key)) FOOD_BY_KEY.set(key, food);
  }
}

/** Longest run of whole words that is a known name, so "سیر" never matches inside "سیرابی". */
function matchFood(text: string): FoodItem | undefined {
  const words = normalizeFa(text).split(" ").filter(Boolean);
  for (let size = words.length; size > 0; size -= 1) {
    for (let start = 0; start + size <= words.length; start += 1) {
      const food = FOOD_BY_KEY.get(words.slice(start, start + size).join(""));
      if (food) return food;
    }
  }
  return joinedKey(text).length >= 2 ? searchFoods(text)[0] : undefined;
}

function splitIngredientLines(text: string): string[] {
  return text
    .split(/[\n,،;؛]+/)
    .map((l) => l.trim())
    .filter(Boolean);
}

export function estimateFromIngredientsText(text: string): IngredientsEstimate {
  const rawLines = splitIngredientLines(text);
  const lines: IngredientLineResult[] = rawLines.map((raw) => {
    const quantity = parseQuantity(raw);
    const food = matchFood(quantity.rest || raw);
    if (!food) {
      return {
        raw,
        matched: false,
        name: quantity.rest || raw,
        quantity: 0,
        assumption: "در کاتالوگ پیدا نشد — از جمع کل حذف شد",
        calories: 0,
        proteinG: 0,
        carbG: 0,
        fatG: 0,
      };
    }

    const { servings: scale, note } = servingsFor(quantity, food);
    return {
      raw,
      matched: true,
      foodId: food.id,
      name: food.nameFa,
      quantity: Math.round(scale * 100) / 100,
      assumption: `${note} · مرجع: ${food.servingLabel}`,
      calories: Math.round(food.calories * scale),
      proteinG: Math.round(food.proteinG * scale * 10) / 10,
      carbG: Math.round(food.carbG * scale * 10) / 10,
      fatG: Math.round(food.fatG * scale * 10) / 10,
    };
  });

  const matched = lines.filter((l) => l.matched);
  const totals = matched.reduce(
    (acc, l) => ({
      calories: acc.calories + l.calories,
      proteinG: acc.proteinG + l.proteinG,
      carbG: acc.carbG + l.carbG,
      fatG: acc.fatG + l.fatG,
    }),
    { calories: 0, proteinG: 0, carbG: 0, fatG: 0 },
  );

  totals.calories = Math.round(totals.calories);
  totals.proteinG = Math.round(totals.proteinG * 10) / 10;
  totals.carbG = Math.round(totals.carbG * 10) / 10;
  totals.fatG = Math.round(totals.fatG * 10) / 10;

  const suggestedName =
    matched.length === 0
      ? "غذای خانگی"
      : matched.length <= 2
        ? matched.map((m) => m.name.split("(")[0].trim()).join(" + ")
        : `غذای خانگی (${matched.length} ماده)`;

  return {
    lines,
    totals,
    suggestedName,
    unmatchedCount: lines.length - matched.length,
  };
}
