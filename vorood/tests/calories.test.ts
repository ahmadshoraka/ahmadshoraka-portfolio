import assert from "node:assert/strict";
import { test } from "node:test";
import { computeDailyTargets, shiftDateKey } from "@/lib/calories";

const person = {
  sex: "female",
  age: 28,
  heightCm: 165,
  weightKg: 70,
  targetWeightKg: 65,
  activity: "light",
} as const;

test("losing weight cuts 500 calories from maintenance", () => {
  const lose = computeDailyTargets(person);
  const maintain = computeDailyTargets({ ...person, targetWeightKg: 70 });
  assert.equal(maintain.dailyCalorieTarget - lose.dailyCalorieTarget, 500);
});

test("the daily target never goes below 1200", () => {
  const small = computeDailyTargets({
    ...person,
    age: 80,
    heightCm: 145,
    weightKg: 40,
    targetWeightKg: 36,
    activity: "sedentary",
  });
  assert.equal(small.dailyCalorieTarget, 1200);
});

test("date keys shift across month, year and leap-day edges", () => {
  assert.equal(shiftDateKey("2026-03-01", -1), "2026-02-28");
  assert.equal(shiftDateKey("2028-03-01", -1), "2028-02-29");
  assert.equal(shiftDateKey("2026-12-31", 1), "2027-01-01");
});
