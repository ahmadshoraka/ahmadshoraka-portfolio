import type { FoodCategory, FoodItem } from "../types";
import { FOOD_CATALOG, isInCategory } from "./catalog-ir";
import { joinedKey, normalizeFa, soundKey } from "./normalize";

export { FOOD_CATALOG, FOOD_CATEGORY_FILTERS } from "./catalog-ir";

type IndexedFood = {
  food: FoodItem;
  name: string;
  spacedName: string;
  nameWords: string[];
  aliases: string[];
  tagWords: string[];
  all: string;
  sounds: string[];
};

const INDEX: IndexedFood[] = FOOD_CATALOG.map((food) => {
  const texts = [food.nameFa, ...(food.aliases ?? [])];
  return {
    food,
    name: joinedKey(food.nameFa),
    spacedName: normalizeFa(food.nameFa),
    nameWords: normalizeFa(food.nameFa).split(" "),
    aliases: (food.aliases ?? []).map(joinedKey),
    // "گوشت" and "تخم‌مرغ" share one category, so its label would match every fish and sausage.
    tagWords: food.category === "protein" ? [] : food.tags.flatMap((tag) => normalizeFa(tag).split(" ")),
    all: texts.map(joinedKey).join("|"),
    sounds: texts.map(soundKey),
  };
});

function scoreFood(item: IndexedFood, joined: string, words: string[], sound: string): number {
  if (item.name === joined || item.aliases.includes(joined)) return 100;
  if (item.spacedName.startsWith(`${words.join(" ")} `)) return 95;
  if (item.name.startsWith(joined)) return 90;
  if (item.nameWords.some((word) => word.startsWith(joined))) return 85;
  if (item.aliases.some((alias) => alias.startsWith(joined))) return 80;
  if (item.name.includes(joined)) return 70;
  if (item.aliases.some((alias) => alias.includes(joined))) return 60;
  if (words.length > 1 && words.every((word) => item.all.includes(word))) return 50;
  if (item.tagWords.includes(joined)) return 40;
  if (joined.length >= 4 && item.sounds.some((text) => text.startsWith(sound))) return 30;
  return 0;
}

/** Best matches first; equal scores keep the catalog order, which starts with everyday foods. */
export function searchFoods(
  query: string,
  category: FoodCategory | "all" = "all",
): FoodItem[] {
  const pool = INDEX.filter((item) => isInCategory(item.food, category));
  const normalized = normalizeFa(query);
  if (!normalized) return pool.map((item) => item.food);

  const joined = joinedKey(query);
  const words = normalized.split(" ");
  const sound = soundKey(query);
  const direct = pool
    .map((item) => ({ food: item.food, score: scoreFood(item, joined, words, sound) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score);
  if (direct.length > 0) return direct.map((row) => row.food);

  const sounds = words.map(soundKey).filter(Boolean);
  if (joined.length < 3 || sounds.length === 0) return [];
  return pool
    .filter((item) => sounds.every((part) => item.sounds.some((text) => text.includes(part))))
    .map((item) => item.food);
}

export function findFoodById(id: string): FoodItem | undefined {
  return FOOD_CATALOG.find((food) => food.id === id);
}
