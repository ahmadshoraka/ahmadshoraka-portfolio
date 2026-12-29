import assert from "node:assert/strict";
import { test } from "node:test";
import { computeDailyTargets } from "@/lib/calories";
import { applyProfileEdit, normalizeProfileInput } from "@/lib/profile";
import { isValidProfile } from "@/lib/sync/protocol";
import type { UserProfile } from "@/lib/types";

const stored: UserProfile = {
  id: "usr_keep",
  name: "آزما",
  sex: "female",
  age: 28,
  heightCm: 165,
  weightKg: 70,
  targetWeightKg: 65,
  activity: "light",
  level: "beginner",
  dailyCalorieTarget: 1467,
  proteinTargetG: 126,
  carbTargetG: 137,
  fatTargetG: 46,
  createdAt: "2026-12-27T07:30:26.655Z",
  updatedAt: "2026-12-27T07:30:26.655Z",
};

test("an empty name becomes the same default as first-time setup", () => {
  assert.equal(normalizeProfileInput({ ...stored, name: "   " }).name, "کاربر");
});

test("editing the profile keeps its id and start time, and recomputes the daily target", () => {
  const now = "2026-12-29T10:00:00.000Z";
  const next = applyProfileEdit(
    stored,
    {
      name: "سارا",
      sex: "female",
      age: 30,
      heightCm: 165,
      weightKg: 80,
      targetWeightKg: 70,
      activity: "moderate",
      level: "intermediate",
    },
    now,
  );
  const targets = computeDailyTargets(next);
  assert.equal(next.id, stored.id);
  assert.equal(next.createdAt, stored.createdAt);
  assert.equal(next.updatedAt, now);
  assert.equal(next.name, "سارا");
  assert.equal(next.weightKg, 80);
  assert.equal(next.level, "intermediate");
  assert.deepEqual(
    {
      dailyCalorieTarget: next.dailyCalorieTarget,
      proteinTargetG: next.proteinTargetG,
      carbTargetG: next.carbTargetG,
      fatTargetG: next.fatTargetG,
    },
    targets,
  );
  assert.notEqual(next.dailyCalorieTarget, stored.dailyCalorieTarget);
  assert.equal(isValidProfile(next), true);
});
