import type { ChatMessage, DiaryEntry, UserProfile } from "../types";
import { parseSync, queueForStored, queueLocalChanges, type SyncedData } from "../sync/state";
import { BEFORE_ACCOUNT_KEY, DAMAGED_PREFIX, MOVED_KEY, STORAGE_KEYS } from "./keys";
import { parseChat, parseDiary, parseProfile } from "./parse";

export type LocalData = {
  profile: UserProfile | null;
  diary: DiaryEntry[];
  chat: ChatMessage[];
};

export type LocalSnapshot = SyncedData & {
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
  sync: null,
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

function readStorage(): SyncedData {
  return {
    profile: readJson(STORAGE_KEYS.profile, parseProfile),
    diary: readJson(STORAGE_KEYS.diary, parseDiary)?.items ?? [],
    chat: readJson(STORAGE_KEYS.chat, parseChat)?.items ?? [],
    sync: readJson(STORAGE_KEYS.sync, parseSync),
  };
}

/**
 * Two keys cannot be written as one step. The queue goes first for the user's own
 * changes and last for the server's, so a stop in between never loses a change.
 * Returns the first part that did not fit; the parts before it are stored.
 */
function writeStorage(
  change: Partial<SyncedData>,
  queueFirst: boolean,
): keyof SyncedData | null {
  const order = queueFirst
    ? (["sync", "diary", "chat", "profile"] as const)
    : (["diary", "chat", "profile", "sync"] as const);
  for (const name of order) {
    const value = change[name];
    try {
      if (value) window.localStorage.setItem(STORAGE_KEYS[name], JSON.stringify(value));
      else if (value === null) window.localStorage.removeItem(STORAGE_KEYS[name]);
    } catch {
      return name;
    }
  }
  return null;
}

/** Puts back the exact text from before a change that only half fitted. */
function undoWrite(before: Map<string, string | null>): void {
  try {
    for (const key of before.keys()) window.localStorage.removeItem(key);
    for (const [key, raw] of before) if (raw !== null) window.localStorage.setItem(key, raw);
  } catch {
    // The old values fitted a moment ago, so this is not expected.
  }
}

function publish(data: SyncedData, saveFailed: boolean): void {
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

/** What is stored now, even if another tab changed it a moment ago. */
export function readLatestData(): SyncedData {
  const shown = getLocalSnapshot();
  return shown.saveFailed ? shown : readStorage();
}

export type UpdateOptions = {
  discardIfNotSaved?: boolean;
  /**
   * `user` and `move` changes are queued for the account this device is connected
   * to; what was moved here only fills gaps in it. `sync` changes come from the
   * account and are not sent back.
   */
  source?: "user" | "move" | "sync";
};

/**
 * Applies a change on top of what is stored now, not what this tab last saw,
 * so two open tabs do not erase each other's meals.
 * Returns false when the browser could not store it.
 */
export function updateLocalData(
  change: (current: SyncedData) => Partial<SyncedData>,
  { discardIfNotSaved = false, source = "user" }: UpdateOptions = {},
): boolean {
  const before = getLocalSnapshot();
  const current = readLatestData();
  const patch = change(current);
  if (patch.chat) patch.chat = patch.chat.slice(-CHAT_LIMIT);
  const next: SyncedData = {
    profile: patch.profile === undefined ? current.profile : patch.profile,
    diary: patch.diary ?? current.diary,
    chat: patch.chat ?? current.chat,
    sync: patch.sync === undefined ? current.sync : patch.sync,
  };
  if (source !== "sync" && current.sync && (patch.diary || patch.profile)) {
    next.sync = patch.sync = queueLocalChanges(current.sync, current, next, source === "move");
  }
  // After a failed save, earlier changes are also missing from storage.
  const toWrite = before.saveFailed ? next : patch;
  const rawBefore = new Map(Object.values(STORAGE_KEYS).map((key) => [key, readRaw(key)]));
  const storedSync = toWrite.sync ? readJson(STORAGE_KEYS.sync, parseSync) : null;
  const failedPart = writeStorage(toWrite, source !== "sync");
  const saved = failedPart === null;
  if (!saved && discardIfNotSaved) {
    undoWrite(rawBefore);
    publish(before.saveFailed ? before : readStorage(), before.saveFailed);
    return false;
  }
  if (!saved && failedPart !== "sync" && source !== "sync" && toWrite.sync && storedSync) {
    const sync = queueForStored(storedSync, toWrite.sync, failedPart !== "diary");
    writeStorage({ sync }, true);
  }
  publish(next, !saved);
  return saved;
}

export function keepCopyBeforeAccount(copy: string): boolean {
  try {
    window.localStorage.setItem(BEFORE_ACCOUNT_KEY, copy);
    return true;
  } catch {
    return false;
  }
}

/** The data stays on this device but no longer belongs to an account. */
export function disconnectAccount(): void {
  updateLocalData(() => ({ sync: null }), { source: "sync" });
  window.localStorage.removeItem(BEFORE_ACCOUNT_KEY);
}

/** Removes everything personal from this browser. */
export function eraseLocalData(): void {
  const keys = [...Object.values(STORAGE_KEYS), BEFORE_ACCOUNT_KEY, MOVED_KEY];
  for (const key of [...keys, ...listDamagedKeys()]) {
    window.localStorage.removeItem(key);
  }
  publish(readStorage(), false);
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
