import type { FoodCategory, FoodItem } from "../types";
import catalogData from "./catalog-data.json";

/** Row layout written by scripts/foods/build.mjs. Edit the definitions there, not the JSON. */
type CatalogRow = [
  id: string,
  nameFa: string,
  calories: number,
  proteinG: number,
  carbG: number,
  fatG: number,
  servingGrams: number,
  servingLabel: string,
  category: FoodCategory,
  estimated: 0 | 1,
  isBreakfast: 0 | 1,
  aliases: string[],
];

export const FOOD_CATEGORY_FILTERS: { id: FoodCategory | "all"; label: string }[] = [
  { id: "all", label: "همه" },
  { id: "breakfast", label: "صبحانه" },
  { id: "stew", label: "خورش" },
  { id: "rice", label: "برنج و پلو" },
  { id: "kebab", label: "کباب" },
  { id: "soup", label: "آش و سوپ" },
  { id: "dish", label: "کوکو و خوراک" },
  { id: "bread", label: "نان" },
  { id: "dairy", label: "لبنیات" },
  { id: "protein", label: "گوشت و تخم‌مرغ" },
  { id: "fruit", label: "میوه" },
  { id: "veg", label: "سبزی و سالاد" },
  { id: "legume", label: "حبوبات" },
  { id: "nuts", label: "آجیل و خشکبار" },
  { id: "fastfood", label: "فست‌فود" },
  { id: "intl", label: "بین‌المللی" },
  { id: "sweet", label: "شیرینی و دسر" },
  { id: "snack", label: "تنقلات" },
  { id: "drink", label: "نوشیدنی" },
  { id: "pantry", label: "مواد و چاشنی" },
];

const categoryLabels = new Map(FOOD_CATEGORY_FILTERS.map((item) => [item.id, item.label]));

export const FOOD_CATALOG: FoodItem[] = (catalogData as unknown as CatalogRow[]).map(
  ([
    id,
    nameFa,
    calories,
    proteinG,
    carbG,
    fatG,
    servingGrams,
    servingLabel,
    category,
    estimated,
    isBreakfast,
    aliases,
  ]) => ({
    id,
    nameFa,
    aliases,
    category,
    calories,
    proteinG,
    carbG,
    fatG,
    servingGrams,
    servingLabel,
    estimated: estimated === 1,
    tags: [categoryLabels.get(category) ?? "", ...(isBreakfast ? ["صبحانه"] : [])],
  }),
);

export function isInCategory(food: FoodItem, category: FoodCategory | "all"): boolean {
  if (category === "all" || food.category === category) return true;
  return category === "breakfast" && food.tags.includes("صبحانه");
}
