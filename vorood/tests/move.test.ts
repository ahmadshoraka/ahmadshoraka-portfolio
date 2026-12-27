import assert from "node:assert/strict";
import { test } from "node:test";
import { listenForMove, readMove, receiveCopy, startMove } from "@/lib/move";
import { buildCopy } from "@/lib/storage/copy";
import type { SyncState } from "@/lib/sync/state";
import type { DiaryEntry } from "@/lib/types";

const OLD = "http://188.212.98.190";
const NEW = "https://188.212.98.190";

type Listener = (event: { data: unknown; origin: string; source: unknown }) => void;

/** One browser tab with storage of its own, and only what lib/move uses. */
function fakeTab(origin: string, stored: Record<string, string> = {}, quota = Infinity) {
  const values = new Map(Object.entries(stored));
  const listeners = new Set<Listener>();
  const methods = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (value.length > quota) throw new DOMException("full", "QuotaExceededError");
      values.set(key, value);
    },
    removeItem: (key: string) => values.delete(key),
  };
  const localStorage = new Proxy(methods, {
    ownKeys: () => [...values.keys()],
    getOwnPropertyDescriptor: (_, key) =>
      values.has(String(key)) ? { enumerable: true, configurable: true, value: "" } : undefined,
  });
  const tab = {
    origin,
    values,
    opener: null as unknown,
    open: (): unknown => null,
    localStorage,
    addEventListener: (_: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_: string, listener: Listener) => listeners.delete(listener),
    /** Delivers like a browser: only to the origin the sender named. */
    deliver(data: unknown, target: string, from: { origin: string; source: unknown }) {
      if (target !== "*" && target !== origin) return;
      for (const listener of [...listeners]) inTab(tab, () => listener({ data, ...from }));
    },
  };
  return tab;
}
type Tab = ReturnType<typeof fakeTab>;

function inTab<T>(tab: Tab, action: () => T): T {
  const before = (globalThis as { window?: unknown }).window;
  Object.assign(globalThis, { window: tab });
  try {
    return action();
  } finally {
    Object.assign(globalThis, { window: before });
  }
}

/** What one tab holds when it has a reference to another one. */
const handle = (to: Tab, from: Tab, back: () => unknown) => ({
  postMessage: (data: unknown, target: string) =>
    to.deliver(data, target, { origin: from.origin, source: back() }),
});

const read = (tab: Tab, key: string) => JSON.parse(tab.values.get(`vorood.${key}.v1`) ?? "null");

function meal(id: string, calories = 100): DiaryEntry {
  return {
    id,
    dateKey: "2026-12-20",
    name: "نان",
    calories,
    proteinG: 1,
    carbG: 1,
    fatG: 1,
    source: "manual",
    createdAt: "2026-12-20T08:00:00.000Z",
  };
}

test("data goes only between the two addresses, and success is reported after saving", () => {
  const stored = { "vorood.diary.v1": JSON.stringify([meal("a"), meal("b")]) };
  const oldTab = fakeTab(OLD, stored);
  const newTab = fakeTab(NEW);
  const toNew: object = handle(newTab, oldTab, () => toOld);
  const toOld: object = handle(oldTab, newTab, () => toNew);
  oldTab.open = () => toNew;
  newTab.opener = toOld;

  const seen: unknown[] = [];
  inTab(oldTab, () => startMove(NEW, (result) => seen.push(result)));
  // A stranger's page cannot ask for the diary, even with a reference to this tab.
  let leaked = false;
  const stranger = { postMessage: () => (leaked = true) };
  oldTab.deliver({ type: "vorood-move-ready" }, "*", { origin: "https://evil.example", source: stranger });
  oldTab.deliver({ type: "vorood-move-ready" }, "*", { origin: "https://evil.example", source: toNew });
  assert.equal(leaked, false);
  assert.equal(newTab.values.size, 0);

  const stop = inTab(newTab, () => listenForMove([OLD], (result) => seen.push(result)));
  inTab(newTab, () => stop!());
  assert.deepEqual(seen, [
    { ok: true, meals: 2 },
    { ok: true, meals: 2 },
  ]);
  assert.deepEqual(read(newTab, "diary").map((entry: DiaryEntry) => entry.id), ["a", "b"]);
  assert.equal(oldTab.values.get("vorood.diary.v1"), stored["vorood.diary.v1"]);
  assert.equal(inTab(oldTab, () => readMove(NEW)), 2);
  assert.equal(inTab(oldTab, () => readMove("https://vorood.example")), null);
});

test("the new address accepts nothing from other pages or other tabs", () => {
  const newTab = fakeTab(NEW);
  const opener = { postMessage: () => {} };
  newTab.opener = opener;
  const seen: unknown[] = [];
  const stop = inTab(newTab, () => listenForMove([OLD], (result) => seen.push(result)));
  const data = { type: "vorood-move-data", copy: buildCopy({ profile: null, diary: [meal("a")], chat: [] }) };
  newTab.deliver(data, "*", { origin: "https://evil.example", source: opener });
  newTab.deliver(data, "*", { origin: OLD, source: {} });
  inTab(newTab, () => stop!());
  newTab.deliver(data, "*", { origin: OLD, source: opener });
  assert.deepEqual(seen, []);
  assert.equal(newTab.values.size, 0);
  newTab.opener = null;
  assert.equal(inTab(newTab, () => listenForMove([OLD], () => {})), null);
});

const syncOf = (userId: string, outbox: SyncState["outbox"] = []): SyncState => ({
  userId,
  username: userId,
  epoch: "e",
  since: 3,
  outbox,
  profileChange: null,
  unsendable: [],
  profileUnsendable: false,
});
const copyOf = (diary: DiaryEntry[], sync: SyncState | null = null) =>
  buildCopy({ profile: null, diary, chat: [], sync });

test("what is already at the new address stays as it is", () => {
  const here = fakeTab(NEW, { "vorood.diary.v1": JSON.stringify([meal("a", 999)]) });
  const result = inTab(here, () => receiveCopy(copyOf([meal("a"), meal("b")])));
  assert.deepEqual(result, { ok: true, meals: 2 });
  assert.deepEqual(
    read(here, "diary").map((entry: DiaryEntry) => [entry.id, entry.calories]).sort(),
    [["a", 999], ["b", 100]],
  );
});

test("a full browser and unreadable data change nothing and are reported", () => {
  const stored = { "vorood.diary.v1": JSON.stringify([meal("a", 999)]) };
  for (const [text, reason] of [
    [copyOf([meal("b"), meal("c")]), "no-room"],
    ["{", "unreadable"],
  ]) {
    const full = fakeTab(NEW, stored, stored["vorood.diary.v1"].length);
      assert.deepEqual(inTab(full, () => receiveCopy(text)), { ok: false, reason });
    assert.deepEqual(Object.fromEntries(full.values), stored);
  }
});

test("edits that had not reached the account yet move along with its connection", () => {
  const empty = fakeTab(NEW);
  const waiting = [{ id: "a", change: "c1" }, { id: "gone", change: "c2", deleted: true as const }];
  inTab(empty, () => receiveCopy(copyOf([meal("a")], syncOf("u1", waiting))));
  assert.deepEqual(read(empty, "sync"), syncOf("u1", waiting));
});

test("on a connected device, moved meals only fill gaps in the account", () => {
  const here = fakeTab(NEW, {
    "vorood.diary.v1": JSON.stringify([meal("a")]),
    "vorood.sync.v1": JSON.stringify(syncOf("u1")),
  });
  inTab(here, () => receiveCopy(copyOf([meal("a", 5), meal("b")])));
  const { outbox } = read(here, "sync");
  assert.deepEqual(outbox.map(({ id, mode }: { id: string; mode: string }) => [id, mode]), [["b", "join"]]);

  const other = inTab(here, () => receiveCopy(copyOf([meal("x")], syncOf("u2"))));
  assert.deepEqual(other, { ok: false, reason: "other-account" });
  assert.equal(read(here, "diary").length, 2);
});

test("a meal deleted here stays deleted, even before the account knows", () => {
  const waiting = [{ id: "a", change: "c1", deleted: true as const }];
  const here = fakeTab(NEW, {
    "vorood.diary.v1": JSON.stringify([meal("b")]),
    "vorood.sync.v1": JSON.stringify(syncOf("u1", waiting)),
  });
  const result = inTab(here, () => receiveCopy(copyOf([meal("a"), meal("b"), meal("c")])));
  assert.deepEqual(result, { ok: true, meals: 2 });
  assert.deepEqual(read(here, "diary").map((entry: DiaryEntry) => entry.id).sort(), ["b", "c"]);
  const { outbox } = read(here, "sync");
  assert.deepEqual(outbox[0], waiting[0]);
  assert.deepEqual(outbox.slice(1).map(({ id, mode }: { id: string; mode: string }) => [id, mode]), [["c", "join"]]);
});
