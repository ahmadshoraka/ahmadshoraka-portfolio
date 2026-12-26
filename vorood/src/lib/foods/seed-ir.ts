import type { FoodCategory, FoodItem } from "../types";
import { FOOD_CATALOG } from "./catalog-ir";
import { normalizeFa } from "./normalize";

export { FOOD_CATALOG, FOOD_CATEGORY_FILTERS } from "./catalog-ir";

function foodHaystacks(food: FoodItem): string[] {
  return [food.nameFa, ...(food.aliases ?? []), ...food.tags].map(normalizeFa);
}

function scoreFood(food: FoodItem, query: string): number {
  const name = normalizeFa(food.nameFa);
  const aliases = (food.aliases ?? []).map(normalizeFa);
  const tags = food.tags.map(normalizeFa);

  if (name === query || aliases.includes(query)) return 100;
  if (name.startsWith(query)) return 90;
  if (aliases.some((alias) => alias.startsWith(query))) return 80;
  if (name.includes(query)) return 70;
  if (aliases.some((alias) => alias.includes(query))) return 60;
  if (tags.some((tag) => tag === query || tag.includes(query))) return 40;
  return 0;
}

export function searchFoods(
  query: string,
  category: FoodCategory | "all" = "all",
): FoodItem[] {
  const pool =
    category === "all"
      ? FOOD_CATALOG
      : FOOD_CATALOG.filter((food) => food.category === category);
  const q = normalizeFa(query);
  if (!q) return pool;

  return pool
    .map((food) => ({ food, score: scoreFood(food, q) }))
    .filter((row) => row.score > 0 || foodHaystacks(row.food).some((h) => h.includes(q)))
    .sort((a, b) => b.score - a.score || a.food.nameFa.localeCompare(b.food.nameFa, "fa"))
    .map((row) => row.food);
}

export function findFoodById(id: string): FoodItem | undefined {
  return FOOD_CATALOG.find((food) => food.id === id);
}
