import { FOOD_CATALOG } from "./seed-ir";
import { normalizeFa, toAsciiDigits } from "./normalize";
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

function foodKeys(food: FoodItem): string[] {
  return [food.nameFa, ...(food.aliases ?? [])]
    .map((key) => normalizeFa(key.split("(")[0] ?? key))
    .filter(Boolean);
}

function matchFood(namePart: string): FoodItem | undefined {
  const n = normalizeFa(namePart);
  if (!n) return undefined;

  let contained: { food: FoodItem; len: number } | null = null;
  let partial: { food: FoodItem; len: number } | null = null;

  for (const food of FOOD_CATALOG) {
    for (const key of foodKeys(food)) {
      if (n.includes(key)) {
        if (!contained || key.length > contained.len) {
          contained = { food, len: key.length };
        }
      } else if (n.length >= 2 && key.includes(n)) {
        if (!partial || key.length < partial.len) {
          partial = { food, len: key.length };
        }
      }
    }
  }

  return contained?.food ?? partial?.food;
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
