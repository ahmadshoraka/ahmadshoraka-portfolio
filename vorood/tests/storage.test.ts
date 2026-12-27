import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { buildBackup, mergeBackup, parseBackup, profilesDiffer } from "@/lib/storage/backup";
import { buildRequest } from "@/lib/sync/state";
import type { DiaryEntry } from "@/lib/types";

type Store = typeof import("@/lib/storage/local-store");

const PROFILE = "vorood.profile.v1";
const DIARY = "vorood.diary.v1";
const CHAT = "vorood.chat.v1";

/** localStorage as written by the build that was live before this module existed. */
const oldBuild: Record<string, string> = JSON.parse(
  readFileSync(new URL("./fixtures/old-build-storage.json", import.meta.url), "utf8"),
);

let quota = Infinity;
let values: Map<string, string>;
let storageListener: ((event: { key: string | null }) => void) | null;
let loads = 0;

/** A plain object with own keys, because the store lists keys with Object.keys. */
function fakeLocalStorage() {
  const methods = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      let used = value.length;
      for (const [other, text] of values) if (other !== key) used += text.length;
      if (used > quota) throw new DOMException("full", "QuotaExceededError");
      values.set(key, value);
    },
    removeItem: (key: string) => values.delete(key),
  };
  return new Proxy(methods, {
    ownKeys: () => [...values.keys()],
    getOwnPropertyDescriptor: (_, key) =>
      values.has(String(key)) ? { enumerable: true, configurable: true, value: "" } : undefined,
  });
}

/** Each call is a freshly opened tab over the same storage. */
async function openTab(): Promise<Store> {
  loads += 1;
  return import(`@/lib/storage/local-store?tab=${loads}`);
}

function meal(id: string, extra: Partial<DiaryEntry> = {}): DiaryEntry {
  return {
    id,
    dateKey: "2026-12-20",
    name: "نان",
    calories: 100,
    proteinG: 1.5,
    carbG: 20,
    fatG: 1,
    source: "manual",
    createdAt: "2026-12-20T08:00:00.000Z",
    ...extra,
  };
}

function damagedCopies(): string[] {
  return [...values].filter(([key]) => key.startsWith("vorood.damaged.")).map(([, raw]) => raw);
}

beforeEach(() => {
  quota = Infinity;
  values = new Map();
  storageListener = null;
  Object.assign(globalThis, {
    window: {
      localStorage: fakeLocalStorage(),
      addEventListener: (_: string, listener: typeof storageListener) => {
        storageListener = listener;
      },
      removeEventListener: () => {
        storageListener = null;
      },
    },
  });
});

test("data from the previous build loads and stays byte for byte the same", async () => {
  values = new Map(Object.entries(oldBuild));
  const tab = await openTab();
  const data = tab.getLocalSnapshot();
  assert.deepEqual(data.profile, JSON.parse(oldBuild[PROFILE]));
  assert.deepEqual(data.diary, JSON.parse(oldBuild[DIARY]));
  assert.deepEqual(data.chat, JSON.parse(oldBuild[CHAT]));
  assert.ok(data.diary.length > 0 && data.chat.length > 0);
  assert.equal(data.hasDamagedData, false);
  assert.deepEqual(Object.fromEntries(values), oldBuild);
});

test("adding a meal keeps every older meal, past the former 2000 limit", async () => {
  const old = Array.from({ length: 2500 }, (_, i) => meal(`m${i}`));
  values.set(DIARY, JSON.stringify(old));
  const tab = await openTab();
  tab.updateLocalData((current) => ({ diary: [meal("new"), ...current.diary] }));
  const stored = JSON.parse(values.get(DIARY)!);
  assert.equal(stored.length, 2501);
  assert.deepEqual(stored.slice(1), old);
});

test("two tabs do not erase each other's meals", async () => {
  const [first, second] = [await openTab(), await openTab()];
  first.getLocalSnapshot();
  second.getLocalSnapshot();
  first.updateLocalData((current) => ({ diary: [meal("a"), ...current.diary] }));
  second.updateLocalData((current) => ({ diary: [meal("b"), ...current.diary] }));
  assert.deepEqual(
    second.getLocalSnapshot().diary.map((entry) => entry.id),
    ["b", "a"],
  );

  first.subscribeLocalData(() => {});
  storageListener!({ key: DIARY });
  assert.equal(first.getLocalSnapshot().diary.length, 2);
});

test("unreadable data is copied aside before a save replaces it", async () => {
  values.set(DIARY, '[{"id":"a"');
  const tab = await openTab();
  assert.deepEqual(tab.getLocalSnapshot().diary, []);
  assert.equal(tab.getLocalSnapshot().hasDamagedData, true);
  tab.updateLocalData(() => ({ diary: [meal("new")] }));
  assert.deepEqual(damagedCopies(), ['[{"id":"a"']);

  await openTab().then((next) => next.getLocalSnapshot());
  assert.equal(damagedCopies().length, 1);
});

test("one broken meal does not hide the good ones", async () => {
  const raw = JSON.stringify([meal("a"), { id: "b", name: "?" }, meal("c", { fatG: null as never })]);
  values.set(DIARY, raw);
  const tab = await openTab();
  const { diary } = tab.getLocalSnapshot();
  assert.deepEqual(diary, [meal("a"), meal("c", { fatG: 0 })]);
  assert.deepEqual(damagedCopies(), [raw]);
});

test("a full browser keeps the change in memory and saves it once there is room", async () => {
  values.set(DIARY, JSON.stringify([meal("a")]));
  const tab = await openTab();
  tab.getLocalSnapshot();
  quota = values.get(DIARY)!.length + 10;
  assert.equal(
    tab.updateLocalData((current) => ({ diary: [meal("b"), ...current.diary] })),
    false,
  );
  assert.equal(tab.getLocalSnapshot().saveFailed, true);
  assert.equal(tab.getLocalSnapshot().diary.length, 2);
  assert.equal(JSON.parse(values.get(DIARY)!).length, 1);

  quota = Infinity;
  tab.updateLocalData((current) => ({ diary: [meal("c"), ...current.diary] }));
  assert.equal(tab.getLocalSnapshot().saveFailed, false);
  assert.equal(JSON.parse(values.get(DIARY)!).length, 3);
});

test("a restore that does not fit changes nothing", async () => {
  values.set(DIARY, JSON.stringify([meal("a")]));
  const before = new Map(values);
  const tab = await openTab();
  tab.getLocalSnapshot();
  quota = values.get(DIARY)!.length + 10;
  const saved = tab.updateLocalData(() => ({ diary: [meal("a"), meal("b")] }), {
    discardIfNotSaved: true,
  });
  assert.equal(saved, false);
  assert.deepEqual(values, before);
  assert.deepEqual(tab.getLocalSnapshot().diary, [meal("a")]);
  assert.equal(tab.getLocalSnapshot().saveFailed, false);
});

test("a backup restores everything on an empty device", () => {
  const data = {
    profile: JSON.parse(oldBuild[PROFILE]),
    diary: JSON.parse(oldBuild[DIARY]),
    chat: JSON.parse(oldBuild[CHAT]),
  };
  const parsed = parseBackup(buildBackup(data, {}));
  assert.ok(parsed.ok);
  const { addedMeals, ...restored } = mergeBackup(
    { profile: null, diary: [], chat: [] },
    parsed.content,
    { replaceProfile: false },
  );
  assert.equal(addedMeals, data.diary.length);
  assert.deepEqual(restored.profile, data.profile);
  assert.deepEqual(
    new Map(restored.diary.map((entry) => [entry.id, entry])),
    new Map(data.diary.map((entry: DiaryEntry) => [entry.id, entry])),
  );
  assert.deepEqual(restored.chat, data.chat);
});

test("restoring joins by id, keeps local edits and is safe to repeat", () => {
  const profile = JSON.parse(oldBuild[PROFILE]);
  const local = { profile, diary: [meal("a", { calories: 250 })], chat: [] };
  const backup = {
    profile: { ...profile, weightKg: profile.weightKg + 3 },
    diary: [meal("a"), meal("b"), meal("b")],
    chat: [],
  };
  assert.equal(profilesDiffer(local.profile, backup.profile), true);

  const merged = mergeBackup(local, backup, { replaceProfile: false });
  assert.equal(merged.addedMeals, 1);
  assert.equal(merged.diary.find((entry) => entry.id === "a")?.calories, 250);
  assert.equal(merged.profile, profile);
  assert.equal(mergeBackup(merged, backup, { replaceProfile: true }).addedMeals, 0);
  assert.equal(
    mergeBackup(local, backup, { replaceProfile: true }).profile?.weightKg,
    profile.weightKg + 3,
  );
});

test("files that are not a usable backup are refused", () => {
  for (const text of ["", "null", "[]", "{}", '{"app":"vorood","version":1}', "سلام"]) {
    assert.deepEqual(parseBackup(text), { ok: false, reason: "not_backup" });
  }
  assert.deepEqual(parseBackup('{"app":"vorood","version":2,"diary":[],"chat":[]}'), {
    ok: false,
    reason: "newer_version",
  });
});

const connected = {
  userId: "u1",
  username: "ahmad",
  epoch: "e1",
  since: 5,
  outbox: [],
  profileChange: null,
  unsendable: [],
  profileUnsendable: false,
};
const SYNC = "vorood.sync.v1";

test("on a connected device, only the user's own changes are queued for the account", async () => {
  values.set(DIARY, JSON.stringify([meal("a"), meal("b"), meal("c")]));
  values.set(SYNC, JSON.stringify(connected));
  const tab = await openTab();
  tab.updateLocalData(({ diary }) => ({
    diary: [meal("new"), { ...diary[0], calories: 5 }, diary[2]],
  }));
  const queue = () =>
    JSON.parse(values.get(SYNC)!).outbox.map((item: { id: string; deleted?: true }) =>
      item.deleted ? `-${item.id}` : item.id,
    );
  assert.deepEqual(queue(), ["new", "a", "-b"]);
  tab.updateLocalData(() => ({ diary: [meal("from-server")] }), { source: "sync" });
  assert.deepEqual(queue(), ["new", "a", "-b"]);
});

test("without an account nothing about sync is stored", async () => {
  const tab = await openTab();
  tab.updateLocalData(() => ({ diary: [meal("a")] }));
  assert.equal(values.has(SYNC), false);
});

test("an answer from the account that does not fit leaves this device as it was", async () => {
  values.set(DIARY, JSON.stringify([meal("a")]));
  values.set(SYNC, JSON.stringify(connected));
  const tab = await openTab();
  const before = new Map(values);
  // Room for the longer diary, but not for the sync state written after it.
  const longer = [meal("a", { name: "x".repeat(200) })];
  quota = JSON.stringify(longer).length + values.get(SYNC)!.length;
  const saved = tab.updateLocalData(
    () => ({ diary: longer, sync: { ...connected, since: 6, unsendable: ["some-meal"] } }),
    { source: "sync", discardIfNotSaved: true },
  );
  assert.equal(saved, false);
  assert.deepEqual(values, before);
  assert.equal(tab.getLocalSnapshot().sync?.since, 5);
});

/** Room for a longer queue, but not for a longer diary. */
const fillBrowser = () => {
  quota = [...values.values()].join("").length + 300;
};
const editMeal = (tab: Store, extra: Partial<DiaryEntry>) =>
  tab.updateLocalData(({ diary }) => ({
    diary: diary.map((entry) => (entry.id === "a" ? { ...entry, ...extra } : entry)),
  }));
/** What a reopened app would send to the account. */
async function sentAfterReload() {
  const { sync, ...data } = (await openTab()).getLocalSnapshot();
  const { changes, profile } = buildRequest(data, sync!).request;
  const meals = changes.map((item) => ("entry" in item ? item.entry : null));
  return { changes, meals, profile };
}

test("an edit that does not fit is not sent in its old version after a reload", async () => {
  values.set(DIARY, JSON.stringify([meal("a"), meal("b")]));
  values.set(SYNC, JSON.stringify(connected));
  const tab = await openTab();
  fillBrowser();
  const before = new Map(values);
  assert.equal(editMeal(tab, { name: "x".repeat(400) }), false);
  assert.deepEqual(values, before);
  assert.deepEqual((await sentAfterReload()).changes, []);

  // The open app still has the edit, and saves and queues it once there is room.
  assert.equal(tab.getLocalSnapshot().diary[0].name.length, 400);
  assert.deepEqual(tab.getLocalSnapshot().sync?.outbox.map((item) => item.id), ["a"]);
  quota = Infinity;
  tab.updateLocalData(({ chat }) => ({ chat: [...chat] }));
  assert.deepEqual((await sentAfterReload()).meals.map((entry) => entry?.name.length), [400]);
});

test("an older unsent edit cannot replace a newer one that was sent from memory", async () => {
  values.set(DIARY, JSON.stringify([meal("a"), meal("b")]));
  values.set(SYNC, JSON.stringify(connected));
  const tab = await openTab();
  editMeal(tab, { calories: 200 });
  fillBrowser();
  assert.equal(editMeal(tab, { name: "x".repeat(400) }), false);
  const { changes, meals } = await sentAfterReload();
  assert.deepEqual(meals.map((entry) => entry?.calories), [200]);
  assert.equal(changes[0].change, tab.getLocalSnapshot().sync?.outbox[0].change);
});

test("an edit that was stored stays queued when only the chat does not fit", async () => {
  values.set(DIARY, JSON.stringify([meal("a")]));
  values.set(SYNC, JSON.stringify(connected));
  const tab = await openTab();
  fillBrowser();
  assert.equal(editMeal(tab, { name: "x".repeat(400) }), false);
  quota += 400;
  const message = { id: "m", role: "user" as const, content: "y".repeat(900), createdAt: "2026-12-20" };
  assert.equal(tab.updateLocalData(() => ({ chat: [message] })), false);
  assert.deepEqual((await sentAfterReload()).meals.map((entry) => entry?.name.length), [400]);
});

test("a profile that does not fit is not queued, and an older unsent one still is", async () => {
  const profile = JSON.parse(oldBuild[PROFILE]);
  const rename = (tab: Store, name: string) =>
    tab.updateLocalData((current) => ({ profile: { ...current.profile!, name } }));
  values.set(PROFILE, JSON.stringify(profile));
  values.set(SYNC, JSON.stringify(connected));
  const tab = await openTab();
  fillBrowser();
  assert.equal(rename(tab, "x".repeat(400)), false);
  assert.equal((await sentAfterReload()).profile, undefined);

  quota = Infinity;
  rename(tab, "older");
  fillBrowser();
  assert.equal(rename(tab, "x".repeat(400)), false);
  const sent = (await sentAfterReload()).profile;
  assert.equal(sent?.profile.name, "older");
  assert.equal(sent?.change, tab.getLocalSnapshot().sync?.profileChange?.change);
});

test("leaving removes everything personal from the browser", async () => {
  for (const [key, value] of Object.entries(oldBuild)) values.set(key, value);
  values.set(SYNC, JSON.stringify(connected));
  values.set("vorood.damaged.vorood.diary.v1.1", "[");
  const tab = await openTab();
  tab.keepCopyBeforeAccount("{}");
  tab.eraseLocalData();
  assert.deepEqual([...values.keys()], []);
  assert.equal(tab.getLocalSnapshot().profile, null);
});
