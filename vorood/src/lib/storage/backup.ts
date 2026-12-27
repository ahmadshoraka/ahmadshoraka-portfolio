import type { UserProfile } from "../types";
import type { LocalData } from "./local-store";
import { parseChat, parseDiary, parseProfile } from "./parse";

const BACKUP_APP = "vorood";
const BACKUP_VERSION = 1;

export type BackupContent = LocalData & { skipped: number };

export type BackupResult =
  | { ok: true; content: BackupContent }
  | { ok: false; reason: "not_backup" | "newer_version" };

export function buildBackup(data: LocalData, damaged: Record<string, string>): string {
  return JSON.stringify(
    {
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      profile: data.profile,
      diary: data.diary,
      chat: data.chat,
      ...(Object.keys(damaged).length > 0 ? { damaged } : {}),
    },
    null,
    1,
  );
}

export function parseBackup(text: string): BackupResult {
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return { ok: false, reason: "not_backup" };
  }
  if (value?.app !== BACKUP_APP || typeof value.version !== "number") {
    return { ok: false, reason: "not_backup" };
  }
  if (value.version > BACKUP_VERSION) return { ok: false, reason: "newer_version" };

  const diary = parseDiary(value.diary);
  const chat = parseChat(value.chat);
  if (!diary || !chat) return { ok: false, reason: "not_backup" };
  return {
    ok: true,
    content: {
      profile: parseProfile(value.profile),
      diary: diary.items,
      chat: chat.items,
      skipped: diary.skipped + chat.skipped,
    },
  };
}

const PROFILE_FIELDS = [
  "name",
  "sex",
  "age",
  "heightCm",
  "weightKg",
  "targetWeightKg",
  "activity",
  "level",
  "dailyCalorieTarget",
] as const satisfies readonly (keyof UserProfile)[];

export function profilesDiffer(a: UserProfile | null, b: UserProfile | null): boolean {
  if (!a || !b) return false;
  return PROFILE_FIELDS.some((field) => a[field] !== b[field]);
}

/** Adds what is missing and never removes or changes a meal already on the device. */
export function mergeBackup(
  current: LocalData,
  backup: LocalData,
  options: { replaceProfile: boolean },
): LocalData & { addedMeals: number } {
  const mealIds = new Set(current.diary.map((entry) => entry.id));
  const newMeals = backup.diary.filter((entry) => !mealIds.has(entry.id) && mealIds.add(entry.id));
  const messageIds = new Set(current.chat.map((message) => message.id));
  const newMessages = backup.chat.filter(
    (message) => !messageIds.has(message.id) && messageIds.add(message.id),
  );
  return {
    profile:
      backup.profile && (options.replaceProfile || !current.profile)
        ? backup.profile
        : current.profile,
    diary:
      newMeals.length === 0
        ? current.diary
        : [...current.diary, ...newMeals].sort((a, b) =>
            String(b.createdAt).localeCompare(String(a.createdAt)),
          ),
    chat:
      newMessages.length === 0
        ? current.chat
        : [...current.chat, ...newMessages].sort((a, b) =>
            String(a.createdAt).localeCompare(String(b.createdAt)),
          ),
    addedMeals: newMeals.length,
  };
}
