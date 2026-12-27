import type { ChatMessage, DiaryEntry, UserProfile } from "../types";
import { DAMAGED_PREFIX, STORAGE_KEYS } from "./keys";
import { parseChat, parseDiary, parseProfile } from "./parse";

export type LocalData = {
  profile: UserProfile | null;
  diary: DiaryEntry[];
  chat: ChatMessage[];
};

export type LocalSnapshot = LocalData & {
  ready: boolean;
  /** The last change is only in memory because the browser refused to store it. */
  saveFailed: boolean;
  /** Some stored data could not be read; the original text was kept aside. */
  hasDamagedData: boolean;
};

const CHAT_LIMIT = 40;

export const SERVER_SNAPSHOT: LocalSnapshot = {
  profile: null,
  diary: [],
  chat: [],
  ready: false,
  saveFailed: false,
  hasDamagedData: false,
};

let snapshot: LocalSnapshot | null = null;
const listeners = new Set<() => void>();

function readRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function listDamagedKeys(): string[] {
  try {
    return Object.keys(window.localStorage).filter((key) => key.startsWith(DAMAGED_PREFIX));
  } catch {
    return [];
  }
}

export function readDamagedCopies(): Record<string, string> {
  return Object.fromEntries(listDamagedKeys().map((key) => [key, readRaw(key) ?? ""]));
}

function keepDamagedCopy(key: string, raw: string): void {
  if (listDamagedKeys().some((saved) => readRaw(saved) === raw)) return;
  try {
    window.localStorage.setItem(`${DAMAGED_PREFIX}${key}.${Date.now()}`, raw);
  } catch {
    // No room for a copy; the original stays in place until the next save.
  }
}

function readJson<T>(key: string, parse: (value: unknown) => T | null): T | null {
  const raw = readRaw(key);
  if (raw === null) return null;
  let parsed: T | null = null;
  try {
    parsed = parse(JSON.parse(raw));
  } catch {
    // Handled below together with values of the wrong shape.
  }
  const skipped = (parsed as { skipped?: number } | null)?.skipped ?? 0;
  if (parsed === null || skipped > 0) keepDamagedCopy(key, raw);
  return parsed;
}

function readStorage(): LocalData {
  return {
    profile: readJson(STORAGE_KEYS.profile, parseProfile),
    diary: readJson(STORAGE_KEYS.diary, parseDiary)?.items ?? [],
    chat: readJson(STORAGE_KEYS.chat, parseChat)?.items ?? [],
  };
}

function writeStorage(change: Partial<LocalData>): boolean {
  try {
    if (change.diary) {
      window.localStorage.setItem(STORAGE_KEYS.diary, JSON.stringify(change.diary));
    }
    if (change.chat) window.localStorage.setItem(STORAGE_KEYS.chat, JSON.stringify(change.chat));
    if (change.profile) {
      window.localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(change.profile));
    } else if (change.profile === null) {
      window.localStorage.removeItem(STORAGE_KEYS.profile);
    }
    return true;
  } catch {
    return false;
  }
}

function publish(data: LocalData, saveFailed: boolean): void {
  snapshot = { ...data, ready: true, saveFailed, hasDamagedData: listDamagedKeys().length > 0 };
  listeners.forEach((listener) => listener());
}

export function getLocalSnapshot(): LocalSnapshot {
  if (!snapshot) {
    const data = readStorage();
    snapshot = {
      ...data,
      ready: true,
      saveFailed: false,
      hasDamagedData: listDamagedKeys().length > 0,
    };
  }
  return snapshot;
}

/**
 * Applies a change on top of what is stored now, not what this tab last saw,
 * so two open tabs do not erase each other's meals.
 * Returns false when the browser could not store it.
 */
export function updateLocalData(
  change: (current: LocalData) => Partial<LocalData>,
  options: { discardIfNotSaved?: boolean } = {},
): boolean {
  const before = getLocalSnapshot();
  const current = before.saveFailed ? before : readStorage();
  const patch = change(current);
  if (patch.chat) patch.chat = patch.chat.slice(-CHAT_LIMIT);
  const next: LocalData = {
    profile: patch.profile === undefined ? current.profile : patch.profile,
    diary: patch.diary ?? current.diary,
    chat: patch.chat ?? current.chat,
  };
  // After a failed save, earlier changes are also missing from storage.
  const saved = writeStorage(before.saveFailed ? next : patch);
  if (!saved && options.discardIfNotSaved) {
    publish(before.saveFailed ? before : readStorage(), before.saveFailed);
    return false;
  }
  publish(next, !saved);
  return saved;
}

function onStorage(event: StorageEvent): void {
  const ours = event.key === null || Object.values<string>(STORAGE_KEYS).includes(event.key);
  if (ours && !getLocalSnapshot().saveFailed) publish(readStorage(), false);
}

export function subscribeLocalData(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}
