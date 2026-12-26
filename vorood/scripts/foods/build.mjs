/**
 * Builds src/lib/foods/catalog-data.json from the definitions and source records,
 * and checks the result. `--check` fails instead of writing when the file is stale.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { basics } from "./basics.mjs";
import { dishes } from "./dishes.mjs";
import { ingredients } from "./ingredients.mjs";
import { legacyFoods } from "./legacy.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const outFile = path.join(here, "../../src/lib/foods/catalog-data.json");
const sources = JSON.parse(fs.readFileSync(path.join(here, "sources.json"), "utf8"));
const checkOnly = process.argv.includes("--check");

const problems = [];
const fail = (id, message) => problems.push(`${id}: ${message}`);

const CATEGORY_ORDER = [
  "stew", "rice", "kebab", "soup", "dish", "bread", "breakfast", "dairy", "fruit", "veg",
  "nuts", "legume", "protein", "fastfood", "intl", "sweet", "snack", "drink", "pantry",
];

/** Shown first in the unfiltered list. */
const EVERYDAY = [
  "rice-plate", "bread-sangak", "egg-boiled", "chicken-breast", "yogurt", "cheese-feta",
  "gheymeh", "ghormeh", "kabab-koobideh", "tea", "apple", "banana", "milk", "dates", "walnut",
];

/** Foods from other categories that also belong under the breakfast filter. */
const BREAKFAST = new Set([
  "bread-sangak", "bread-barbari", "bread-lavash", "bread-taftoon", "bread-toast",
  "bread-toast-whole", "bread-baguette", "bread-barley", "bread-sabos", "bread-shirmal",
  "bread-croissant", "bread-rusk", "milk", "milk-low", "cheese-feta", "cheese-lighvan",
  "cheese-tabriz", "cheese-cream", "kaleh-pacheh", "dates", "walnut", "tahini", "date-syrup",
  "tea", "tea-unsweet", "coffee",
]);

/** kcal per 100 g that a category can plausibly reach. */
const KCAL_RANGE = {
  stew: [50, 280], rice: [100, 420], kebab: [15, 360], soup: [15, 220], dish: [40, 340],
  bread: [200, 430], breakfast: [50, 730], dairy: [25, 520], fruit: [25, 370], veg: [8, 230],
  nuts: [220, 730], legume: [60, 480], protein: [50, 340], fastfood: [90, 370], intl: [70, 450],
  sweet: [50, 530], snack: [230, 610], drink: [0, 150], pantry: [0, 910],
};

const groups = { ...dishes, ...basics };
const foods = CATEGORY_ORDER.flatMap((category) =>
  (groups[category] ?? []).map((food) => ({ ...food, category })),
);
for (const category of Object.keys(groups)) {
  if (!CATEGORY_ORDER.includes(category)) fail(category, "category is not in CATEGORY_ORDER");
}
const byId = new Map(foods.map((food) => [food.id, food]));
const NUTRIENTS = ["kcal", "protein", "carb", "fat", "fibre", "alcohol"];
const zero = () => Object.fromEntries(NUTRIENTS.map((key) => [key, 0]));

function addScaled(total, values, factor) {
  for (const key of NUTRIENTS) total[key] += (values[key] ?? 0) * factor;
}

/** Nutrients and ingredient weight of one serving. */
function serving(food, trail = []) {
  const total = { ...zero(), weight: 0 };
  if (trail.includes(food.id)) {
    fail(food.id, `recipe refers to itself through ${trail.join(" > ")}`);
    return total;
  }
  if (food.kind === "single") {
    const record = sources[food.source];
    if (!record) fail(food.id, `no source record ${food.source}`);
    else addScaled(total, record, food.grams / 100);
    total.weight = food.grams;
    return total;
  }
  for (const part of food.recipe.split(/\s+/)) {
    const reuse = part.match(/^@([\w-]+)(?:\*([\d.]+))?$/);
    if (reuse) {
      const other = byId.get(reuse[1]);
      if (!other) {
        fail(food.id, `recipe refers to unknown food ${reuse[1]}`);
        continue;
      }
      const inner = serving(other, [...trail, food.id]);
      const factor = Number(reuse[2] ?? 1);
      addScaled(total, inner, factor);
      total.weight += inner.weight * factor;
      continue;
    }
    const [key, grams] = part.split(":");
    const record = sources[ingredients[key]];
    if (!record || !(Number(grams) > 0)) {
      fail(food.id, `bad ingredient "${part}"`);
      continue;
    }
    addScaled(total, record, Number(grams) / 100);
    total.weight += Number(grams);
  }
  return total;
}

const round1 = (value) => Math.round(value * 10) / 10;
const faNumber = (value) => new Intl.NumberFormat("fa-IR", { useGrouping: false }).format(value);

/** Keep in step with joinedKey in src/lib/foods/normalize.ts, so duplicates are what search would see. */
const nameKey = (text) =>
  text
    .replace(/[\u200c\u0640\u064b-\u065f\u0670\s()،,.\-]/g, "")
    .replace(/[يىئ]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[ةۀ]/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ء/g, "")
    .replace(/خورشت(?!ی)/g, "خورش")
    .replace(/[أإآ]/g, "ا");

function checkFood(food, total) {
  const { id, category, grams } = food;
  const { kcal, protein, carb, fat, fibre, alcohol } = total;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) fail(id, "id must be lowercase kebab-case");
  if (!food.name.trim() || !food.label.trim() || !(grams > 0)) fail(id, "missing name, label or grams");

  const per100 = (kcal / grams) * 100;
  const [min, max] = KCAL_RANGE[category];
  if (per100 < min || per100 > max) {
    fail(id, `${per100.toFixed(0)} kcal/100 g is outside ${min}-${max} for ${category}`);
  }
  if (protein + carb + fat > grams * 1.03) fail(id, "macros weigh more than the serving");

  // Fibre yields 0-4 kcal/g depending on the source's convention, so accept the whole span.
  const high = protein * 4 + carb * 4 + fat * 9 + alcohol * 7;
  const low = high - fibre * 4;
  const slack = Math.max(6, kcal * 0.12);
  if (kcal > high + slack || kcal < low - slack) {
    fail(id, `${kcal.toFixed(0)} kcal does not match macros (${low.toFixed(0)}-${high.toFixed(0)})`);
  }

  if (food.kind === "mixed") {
    // Soups, porridges and puddings take up water that recipes do not list.
    const maxGain = ["soup", "breakfast", "sweet"].includes(category) ? 4 : 2;
    if (grams > total.weight * maxGain) fail(id, "serving is much heavier than its ingredients");
  }
}

const seenIds = new Set();
const owners = new Map();
const rows = new Map();
for (const food of foods) {
  if (seenIds.has(food.id)) fail(food.id, "duplicate id");
  seenIds.add(food.id);

  const total = serving(food);
  checkFood(food, total);

  const own = new Set();
  const aliases = [];
  for (const text of [food.name, ...food.aliases]) {
    const key = nameKey(text);
    if (own.has(key)) continue;
    own.add(key);
    if (text !== food.name) aliases.push(text);
    if (owners.has(key)) fail(food.id, `"${text}" is already used by ${owners.get(key)}`);
    else owners.set(key, food.id);
  }

  const label = food.label.endsWith("گرم") ? food.label : `${food.label}، ${faNumber(food.grams)} گرم`;
  rows.set(food.id, [
    food.id, food.name, Math.round(total.kcal), round1(total.protein), round1(total.carb),
    round1(total.fat), food.grams, label, food.category, food.estimated ? 1 : 0,
    BREAKFAST.has(food.id) ? 1 : 0, aliases,
  ]);
}

for (const [id, name] of legacyFoods) {
  if (!rows.has(id)) fail(id, "a shipped id is missing; saved data and links rely on it");
  else if (owners.get(nameKey(name)) !== id) fail(id, `shipped name "${name}" no longer finds this food`);
}
for (const id of [...EVERYDAY, ...BREAKFAST]) if (!rows.has(id)) fail(id, "listed for display but not defined");

const used = new Set();
for (const food of foods) {
  if (food.kind === "single") used.add(String(food.source));
  else for (const part of food.recipe.split(/\s+/)) used.add(String(ingredients[part.split(":")[0]]));
}
for (const key of Object.keys(sources)) if (!used.has(key)) fail(key, "source record is not used");

if (problems.length) {
  console.error(`FAIL: ${problems.length} food data problem(s)\n- ${problems.join("\n- ")}`);
  process.exit(1);
}

const everyday = new Set(EVERYDAY);
const ordered = [
  ...EVERYDAY.map((id) => rows.get(id)),
  ...[...rows.values()].filter(([id]) => !everyday.has(id)),
];
const output = `[\n${ordered.map((row) => JSON.stringify(row)).join(",\n")}\n]\n`;

if (checkOnly) {
  // Git on Windows may check the file out with CRLF line endings.
  if (fs.readFileSync(outFile, "utf8").replace(/\r\n/g, "\n") !== output) {
    console.error("FAIL: catalog-data.json is stale. Run: npm run foods:build");
    process.exit(1);
  }
} else {
  fs.writeFileSync(outFile, output);
}

const estimated = foods.filter((food) => food.estimated).length;
console.log(`OK: ${foods.length} foods, ${estimated} estimated, ${Object.keys(sources).length} source records`);
for (const category of CATEGORY_ORDER) {
  const list = foods.filter((food) => food.category === category);
  console.log(`  ${category}: ${list.length} (${list.filter((food) => food.estimated).length} estimated)`);
}
