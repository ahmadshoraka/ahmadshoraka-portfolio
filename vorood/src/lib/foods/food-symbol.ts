import type { FoodCategory } from "../types";
import { joinedKey } from "./normalize";

export type FoodSymbolId =
  | "bread"
  | "egg"
  | "tea"
  | "stew"
  | "rice"
  | "kebab"
  | "soup"
  | "dairy"
  | "fruit"
  | "veg"
  | "protein"
  | "drink"
  | "sweet"
  | "snack"
  | "bowl"
  | "plate";

const NAME_RULES: { id: FoodSymbolId; needles: string[] }[] = [
  { id: "egg", needles: ["تخممرغ", "املت", "نیمرو", "کوکوسبزی"] },
  { id: "tea", needles: ["چای", "قهوه", "نسکافه", "دمنوش"] },
  { id: "bread", needles: ["نان", "بربری", "سنگک", "لواش", "تافتون", "باگت", "نون"] },
  { id: "stew", needles: ["خورش", "خورشت", "قیمه", "قورمه", "فسنجان", "فسنجون", "کرفس"] },
  { id: "rice", needles: ["برنج", "پلو", "چلو", "کته", "دمپخت"] },
  { id: "kebab", needles: ["کباب", "جوجه", "کوبیده"] },
  { id: "soup", needles: ["آش", "سوپ", "حلیم"] },
  { id: "sweet", needles: ["شیرینی", "کیک", "بستنی", "شکلات", "حلوا", "زولبیا", "بامیه"] },
  { id: "dairy", needles: ["ماست", "پنیر", "دوغ", "کشک", "شیر"] },
  { id: "fruit", needles: ["میوه", "سیب", "موز", "پرتقال", "هندوانه", "انگور", "خرما"] },
  { id: "veg", needles: ["سالاد", "سبزی", "خیار", "گوجه", "کاهو"] },
  { id: "protein", needles: ["مرغ", "گوشت", "ماهی", "میگو", "بوقلمون"] },
  { id: "drink", needles: ["آبمیوه", "شربت", "نوشابه"] },
  { id: "snack", needles: ["چیپس", "پفک", "آجیل", "تخمه", "بیسکویت"] },
];

const CATEGORY_SYMBOL: Record<FoodCategory, FoodSymbolId> = {
  stew: "stew",
  rice: "rice",
  kebab: "kebab",
  soup: "soup",
  dish: "bowl",
  bread: "bread",
  breakfast: "plate",
  dairy: "dairy",
  fruit: "fruit",
  veg: "veg",
  nuts: "snack",
  legume: "bowl",
  protein: "protein",
  fastfood: "plate",
  intl: "plate",
  sweet: "sweet",
  snack: "snack",
  drink: "drink",
  pantry: "bowl",
};

/** Pick a drawn food symbol from the meal or catalog name, then category. */
export function foodSymbolId(name: string, category?: FoodCategory): FoodSymbolId {
  const key = joinedKey(name);
  if (key) {
    for (const rule of NAME_RULES) {
      if (rule.needles.some((needle) => key.includes(joinedKey(needle)))) return rule.id;
    }
  }
  if (category) return CATEGORY_SYMBOL[category];
  return "plate";
}
