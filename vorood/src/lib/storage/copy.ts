import { parseSync, type SyncedData, type SyncState } from "../sync/state";
import type { UserProfile } from "../types";
import type { LocalData } from "./local-store";
import { parseChat, parseDiary, parseProfile } from "./parse";

const APP = "vorood";
const VERSION = 1;

/** Everything this app keeps in a browser, as text: for safekeeping and for moving to another address. */
export function buildCopy(
  data: LocalData & { sync?: SyncState | null },
  damaged: Record<string, string> = {},
): string {
  return JSON.stringify({
    app: APP,
    version: VERSION,
    exportedAt: new Date().toISOString(),
    profile: data.profile,
    diary: data.diary,
    chat: data.chat,
    ...(data.sync ? { sync: data.sync } : {}),
    ...(Object.keys(damaged).length > 0 ? { damaged } : {}),
  });
}

/** Null when the text is not a usable copy. */
export function parseCopy(text: unknown): SyncedData | null {
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(String(text));
  } catch {
    return null;
  }
  if (value?.app !== APP || value.version !== VERSION) return null;
  const diary = parseDiary(value.diary);
  const chat = parseChat(value.chat);
  if (!diary || !chat) return null;
  return {
    profile: parseProfile(value.profile),
    diary: diary.items,
    chat: chat.items,
    sync: parseSync(value.sync),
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

/** Adds what is missing and never removes or changes what is already on the device. */
export function mergeCopy(current: LocalData, copy: LocalData): LocalData {
  const mealIds = new Set(current.diary.map((entry) => entry.id));
  const newMeals = copy.diary.filter((entry) => !mealIds.has(entry.id) && mealIds.add(entry.id));
  const messageIds = new Set(current.chat.map((message) => message.id));
  const newMessages = copy.chat.filter(
    (message) => !messageIds.has(message.id) && messageIds.add(message.id),
  );
  return {
    profile: current.profile ?? copy.profile,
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
  };
}
