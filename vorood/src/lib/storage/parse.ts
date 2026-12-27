import type { ChatMessage, DiaryEntry, UserProfile } from "../types";

export type ParsedList<T> = { items: T[]; skipped: number };

type Fields = Record<string, unknown>;

function isObject(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function parseProfile(value: unknown): UserProfile | null {
  if (!isObject(value)) return null;
  if (typeof value.name !== "string" || !isNumber(value.dailyCalorieTarget)) return null;
  return value as UserProfile;
}

const MACROS = ["proteinG", "carbG", "fatG"] as const;

function parseEntry(value: unknown): DiaryEntry | null {
  if (
    !isObject(value) ||
    typeof value.id !== "string" ||
    !value.id ||
    typeof value.name !== "string" ||
    typeof value.dateKey !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value.dateKey) ||
    !isNumber(value.calories)
  ) {
    return null;
  }
  if (MACROS.every((key) => isNumber(value[key]))) return value as DiaryEntry;
  const fixed = { ...value };
  for (const key of MACROS) if (!isNumber(fixed[key])) fixed[key] = 0;
  return fixed as DiaryEntry;
}

function parseMessage(value: unknown): ChatMessage | null {
  if (
    !isObject(value) ||
    typeof value.id !== "string" ||
    typeof value.content !== "string" ||
    (value.role !== "user" && value.role !== "assistant")
  ) {
    return null;
  }
  return value as ChatMessage;
}

function parseList<T>(value: unknown, parse: (item: unknown) => T | null): ParsedList<T> | null {
  if (!Array.isArray(value)) return null;
  const items = value.map(parse).filter((item): item is NonNullable<typeof item> => item !== null);
  return { items, skipped: value.length - items.length };
}

export function parseDiary(value: unknown): ParsedList<DiaryEntry> | null {
  return parseList(value, parseEntry);
}

export function parseChat(value: unknown): ParsedList<ChatMessage> | null {
  return parseList(value, parseMessage);
}
