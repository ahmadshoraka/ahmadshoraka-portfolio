import { computeDailyTargets } from "./calories";
import type { ActivityLevel, Sex, UserLevel, UserProfile } from "./types";

/** Same fields collected on first-time setup. */
export type ProfileInput = {
  name: string;
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number;
  activity: ActivityLevel;
  level: UserLevel;
};

export const PROFILE_SEX: { id: Sex; label: string }[] = [
  { id: "female", label: "زن" },
  { id: "male", label: "مرد" },
];

export const PROFILE_ACTIVITY: { id: ActivityLevel; label: string }[] = [
  { id: "sedentary", label: "کم‌تحرک" },
  { id: "light", label: "سبک" },
  { id: "moderate", label: "متوسط" },
  { id: "active", label: "فعال" },
  { id: "very_active", label: "خیلی فعال" },
];

export const PROFILE_LEVELS: { id: UserLevel; label: string; hint: string }[] = [
  { id: "beginner", label: "مبتدی", hint: "فقط کالری روزانه، ساده و شفاف" },
  { id: "intermediate", label: "متوسط", hint: "کالری + پروتئین/کرب/چربی" },
  { id: "pro", label: "حرفه‌ای", hint: "جزئیات بیشتر برای کنترل دقیق" },
];

/** Limits and empty-field fallbacks used by first-time setup and later edits. */
export const PROFILE_LIMITS = {
  age: { min: 14, max: 90, fallback: 28 },
  heightCm: { min: 120, max: 230, fallback: 165 },
  weightKg: { min: 35, max: 250, fallback: 70 },
  targetWeightKg: { min: 35, max: 250, fallback: 65 },
} as const;

export function sexLabel(sex: Sex): string {
  return PROFILE_SEX.find((item) => item.id === sex)?.label ?? sex;
}

export function activityLabel(activity: ActivityLevel): string {
  return PROFILE_ACTIVITY.find((item) => item.id === activity)?.label ?? activity;
}

export function levelLabel(level: UserLevel): string {
  return PROFILE_LEVELS.find((item) => item.id === level)?.label ?? level;
}

export function profileInputFrom(profile: UserProfile): ProfileInput {
  return {
    name: profile.name,
    sex: profile.sex,
    age: profile.age,
    heightCm: profile.heightCm,
    weightKg: profile.weightKg,
    targetWeightKg: profile.targetWeightKg,
    activity: profile.activity,
    level: profile.level,
  };
}

/** Empty names become «کاربر», the same as first-time setup. */
export function normalizeProfileInput(input: ProfileInput): ProfileInput {
  return { ...input, name: input.name.trim() || "کاربر" };
}

/**
 * Writes an edit onto the stored profile: keeps id and createdAt, recomputes
 * the daily calorie and macro targets, and stamps updatedAt.
 */
export function applyProfileEdit(
  current: UserProfile,
  input: ProfileInput,
  now = new Date().toISOString(),
): UserProfile {
  const next = normalizeProfileInput(input);
  return {
    ...current,
    ...next,
    ...computeDailyTargets(next),
    updatedAt: now,
  };
}
