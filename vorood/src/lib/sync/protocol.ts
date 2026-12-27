import type { DiaryEntry, UserProfile } from "../types";

/** What devices and the server say to each other in POST /api/sync. */

export const MAX_CHANGES = 100;
export const MAX_ID_LENGTH = 100;

/**
 * How a change treats what the server already has. Without a mode it is a normal
 * edit: it replaces the server's version, but never brings back a deleted meal.
 * - `join`: from a device that just connected; only fills in what is missing.
 * - `restore`: from a backup file the user chose; also brings back deleted meals.
 */
export type ChangeMode = "join" | "restore";

export type EntryChange = {
  /** Unique for every change, so a repeated send is recognised. */
  change: string;
  id: string;
} & (
  | { deleted: true }
  | { entry: DiaryEntry; mode?: ChangeMode }
);

export type SyncRequest = {
  /** Whose data this device holds; refused when someone else is signed in. */
  userId: string;
  /** From the last answer; null when this device has not synced yet. */
  epoch: string | null;
  /** The last revision this device has seen. */
  since: number;
  changes: EntryChange[];
  profile?: { change: string; profile: UserProfile; mode?: ChangeMode };
};

export type SyncAnswer = {
  epoch: string;
  revision: number;
  /** There is more after `revision`; ask again. */
  more: boolean;
  entries: DiaryEntry[];
  deleted: string[];
  profile: UserProfile | null;
  /** Ids the server could not accept. They stay on the device. */
  rejected: string[];
  profileRejected: boolean;
};

const SOURCES = ["manual", "catalog", "ai", "ingredients"];
const SEXES = ["female", "male"];
const ACTIVITIES = ["sedentary", "light", "moderate", "active", "very_active"];
const LEVELS = ["beginner", "intermediate", "pro"];
const PROFILE_NUMBERS = [
  "age",
  "heightCm",
  "weightKg",
  "targetWeightKg",
  "dailyCalorieTarget",
  "proteinTargetG",
  "carbTargetG",
  "fatTargetG",
] as const;

function isText(value: unknown, maxLength: number): value is string {
  // PostgreSQL cannot store the NUL character.
  return typeof value === "string" && value.length <= maxLength && !value.includes("\0");
}

function isAmount(value: unknown): value is number {
  return typeof value === "number" && Math.abs(value) <= 1_000_000;
}

function isTime(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const year = new Date(value).getUTCFullYear();
  return year >= 1970 && year <= 9999;
}

export function isValidId(value: unknown): value is string {
  return isText(value, MAX_ID_LENGTH) && value !== "";
}

/** Shared by both sides, so a device knows by itself which meals cannot be sent. */
export function isValidEntry(value: unknown): value is DiaryEntry {
  const entry = value as DiaryEntry | null;
  return (
    typeof entry === "object" &&
    entry !== null &&
    isValidId(entry.id) &&
    isText(entry.dateKey, 10) &&
    /^\d{4}-\d{2}-\d{2}$/.test(entry.dateKey) &&
    isText(entry.name, 500) &&
    isAmount(entry.calories) &&
    isAmount(entry.proteinG) &&
    isAmount(entry.carbG) &&
    isAmount(entry.fatG) &&
    SOURCES.includes(entry.source) &&
    isTime(entry.createdAt)
  );
}

export function isValidProfile(value: unknown): value is UserProfile {
  const profile = value as UserProfile | null;
  return (
    typeof profile === "object" &&
    profile !== null &&
    isText(profile.id, MAX_ID_LENGTH) &&
    isText(profile.name, 200) &&
    SEXES.includes(profile.sex) &&
    ACTIVITIES.includes(profile.activity) &&
    LEVELS.includes(profile.level) &&
    PROFILE_NUMBERS.every((key) => isAmount(profile[key])) &&
    isTime(profile.createdAt) &&
    isTime(profile.updatedAt)
  );
}
