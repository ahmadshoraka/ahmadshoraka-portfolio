import { FOOD_CATALOG, findFoodById } from "./seed-ir";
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

/** Persian/common aliases → catalog food id */
const ALIASES: { keys: string[]; foodId: string }[] = [
  { keys: ["برنج", "پلو", "چلو"], foodId: "rice-plate" },
  { keys: ["نان", "سنگک", "بربری", "لواش"], foodId: "bread-sangak" },
  { keys: ["تخم مرغ", "تخم‌مرغ", "تخممرغ"], foodId: "egg-boiled" },
  { keys: ["مرغ", "سینه مرغ", "جوجه"], foodId: "chicken-breast" },
  { keys: ["ماست"], foodId: "yogurt" },
  { keys: ["خیار"], foodId: "cucumber" },
  { keys: ["گوجه", "گوجه‌فرنگی", "گوجه فرنگی"], foodId: "tomato" },
  { keys: ["سیب"], foodId: "apple" },
  { keys: ["موز"], foodId: "banana" },
  { keys: ["قیمه", "خورش قیمه"], foodId: "gheymeh" },
  { keys: ["قورمه", "قورمه‌سبزی", "قورمه سبزی"], foodId: "ghormeh" },
  { keys: ["کباب", "کوبیده"], foodId: "kabab-koobideh" },
  { keys: ["آش", "آش رشته"], foodId: "ash-reshteh" },
  { keys: ["املت"], foodId: "omelette" },
  { keys: ["سالاد شیرازی", "شیرازی"], foodId: "salad-shirazi" },
  { keys: ["حمص", "حُمص"], foodId: "hummus" },
  { keys: ["خرما"], foodId: "dates" },
  { keys: ["عدس", "سوپ عدس"], foodId: "lentil-soup" },
  { keys: ["پنیر"], foodId: "cheese-feta" },
  { keys: ["گردو"], foodId: "walnut" },
  { keys: ["روغن", "روغن مایع", "روغن زیتون"], foodId: "cooking-oil" },
  { keys: ["پیاز"], foodId: "onion" },
];

function toAsciiDigits(input: string): string {
  return input.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
}

function normalize(text: string): string {
  return toAsciiDigits(text)
    .replace(/\u200c/g, "")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .trim()
    .toLowerCase();
}

function parseQuantity(line: string): { quantity: number; rest: string; note: string } {
  const normalized = toAsciiDigits(line).trim();
  const grams = normalized.match(
    /(\d+(?:\.\d+)?)\s*(?:گرم|g|gr|gram)/i,
  );
  if (grams) {
    const g = Number(grams[1]);
    const rest = normalized.replace(grams[0], " ").replace(/\s+/g, " ").trim();
    // Most catalog protein items are per ~100g; staples differ — treat 100g ≈ 1 serving.
    const quantity = Math.max(0.25, Math.round((g / 100) * 100) / 100);
    return {
      quantity,
      rest,
      note: `${g} گرم ≈ ${quantity} برابر وعده مرجع کاتالوگ`,
    };
  }

  const count = normalized.match(
    /(\d+(?:\.\d+)?)\s*(?:عدد|سیخ|بشقاب|قاشق|پرس)?/,
  );
  if (count && Number(count[1]) > 0) {
    const quantity = Number(count[1]);
    const rest = normalized.replace(count[0], " ").replace(/\s+/g, " ").trim();
    return {
      quantity,
      rest: rest || normalized.replace(count[1], "").trim(),
      note: `${quantity} برابر وعده مرجع`,
    };
  }

  return { quantity: 1, rest: normalized, note: "۱ وعده مرجع (مقدار ذکر نشده)" };
}

function matchFood(namePart: string): FoodItem | undefined {
  const n = normalize(namePart);
  if (!n) return undefined;

  for (const alias of ALIASES) {
    for (const key of alias.keys) {
      if (n.includes(normalize(key))) {
        return findFoodById(alias.foodId);
      }
    }
  }

  return FOOD_CATALOG.find((f) => {
    const fname = normalize(f.nameFa);
    return fname.includes(n) || n.includes(fname.split("(")[0].trim());
  });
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
    const { quantity, rest, note } = parseQuantity(raw);
    const food = matchFood(rest || raw);
    if (!food) {
      return {
        raw,
        matched: false,
        name: rest || raw,
        quantity,
        assumption: "در کاتالوگ پیدا نشد — از جمع کل حذف شد",
        calories: 0,
        proteinG: 0,
        carbG: 0,
        fatG: 0,
      };
    }

    const scale = quantity;
    return {
      raw,
      matched: true,
      foodId: food.id,
      name: food.nameFa,
      quantity: scale,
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
