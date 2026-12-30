import assert from "node:assert/strict";
import { test } from "node:test";
import { foodSymbolId } from "@/lib/foods/food-symbol";

test("named meals pick the matching drawn symbol", () => {
  assert.equal(foodSymbolId("نان بربری"), "bread");
  assert.equal(foodSymbolId("تخم‌مرغ آب‌پز"), "egg");
  assert.equal(foodSymbolId("چای شیرین"), "tea");
  assert.equal(foodSymbolId("خورش قیمه (با برنج)"), "stew");
});

test("catalog category is the fallback when the name has no match", () => {
  assert.equal(foodSymbolId("غذای خانگی", "stew"), "stew");
  assert.equal(foodSymbolId("وعده آزمایشی"), "plate");
});
