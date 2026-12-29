import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { SyncAnswer } from "@/lib/sync/protocol";
import {
  applyAnswer,
  buildRequest,
  countUnsent,
  queueEverything,
  queueLocalChanges,
  type SyncedData,
} from "@/lib/sync/state";
import type { DiaryEntry, UserProfile } from "@/lib/types";
import { startTestApp, type Answer, type TestApp } from "./test-app";
import { skipWithoutDatabase } from "./test-database";

const PROFILE: UserProfile = {
  id: "usr_1",
  name: "احمد",
  sex: "male",
  age: 30,
  heightCm: 178.5,
  weightKg: 80.2,
  targetWeightKg: 75,
  activity: "light",
  level: "beginner",
  dailyCalorieTarget: 2000,
  proteinTargetG: 120,
  carbTargetG: 200,
  fatTargetG: 60,
  createdAt: "2026-12-01T08:00:00.000Z",
  updatedAt: "2026-12-01T08:00:00.000Z",
};

function meal(id: string, extra: Partial<DiaryEntry> = {}): DiaryEntry {
  return {
    id,
    dateKey: "2026-12-20",
    name: "نان بربری",
    calories: 247.3,
    proteinG: 7.4,
    carbG: 51.6,
    fatG: 0.5,
    source: "catalog",
    createdAt: "2026-12-20T08:00:00.000Z",
    ...extra,
  };
}

describe("diary sync", { skip: skipWithoutDatabase }, () => {
  let app: TestApp;
  before(async () => {
    app = await startTestApp("http://localhost:3000");
  });
  after(() => app.stop());
  beforeEach(() => app.query("TRUNCATE users, sessions, auth_attempts CASCADE"));

  type Browser = ReturnType<TestApp["browser"]>;

  /** The client's own rules over the real route, with a connection that can break. */
  function createDevice(browser: Browser, diary: DiaryEntry[] = [], profile: UserProfile | null = null) {
    let data: SyncedData = { diary, profile, chat: [], sync: null };
    const change = (patch: Partial<SyncedData>, moved = false) => {
      const next = { ...data, ...patch };
      if (data.sync) next.sync = queueLocalChanges(data.sync, data, next, moved);
      data = next;
    };
    const device = {
      get data() {
        return data;
      },
      get meals() {
        return data.diary.map((entry) => entry.id).sort();
      },
      find: (id: string) => data.diary.find((entry) => entry.id === id),
      join: async (keepDeviceProfile = false) => {
        data = { ...data, sync: queueEverything(data, (await browser.user())!, { keepDeviceProfile }) };
      },
      add: (...entries: DiaryEntry[]) => change({ diary: [...entries, ...data.diary] }),
      /** Meals that arrive from the old address of the app. */
      moveIn: (...entries: DiaryEntry[]) => change({ diary: [...entries, ...data.diary] }, true),
      edit: (id: string, patch: Partial<DiaryEntry>) =>
        change({ diary: data.diary.map((e) => (e.id === id ? { ...e, ...patch } : e)) }),
      remove: (id: string) => change({ diary: data.diary.filter((e) => e.id !== id) }),
      setProfile: (next: UserProfile) => change({ profile: next }),
      prepare: () => buildRequest(data, data.sync!),
      receive: (sent: ReturnType<typeof buildRequest>, answer: SyncAnswer) => {
        const patch = applyAnswer(data, sent, answer);
        data = { ...data, ...patch };
        return patch !== null;
      },
      /** One exchange; "answer-lost" reaches the server but the device never hears back. */
      exchange: async (connection: "ok" | "answer-lost" = "ok"): Promise<Answer> => {
        const sent = device.prepare();
        const reply = await browser.call("/sync", sent.request);
        if (connection === "ok" && reply.status === 200) device.receive(sent, reply.body);
        return reply;
      },
      sync: async () => {
        for (let round = 1; ; round++) {
          assert.ok(round < 50, "sync does not settle");
          const reply = await device.exchange();
          assert.equal(reply.status, 200, JSON.stringify(reply.body));
          if (!reply.body.more && countUnsent(data.sync) === 0) return round;
        }
      },
    };
    return device;
  }

  async function twoDevices() {
    const phoneBrowser = app.browser();
    await phoneBrowser.signUp("ahmad");
    const laptopBrowser = app.browser("10.0.0.2");
    await laptopBrowser.logIn("ahmad");
    return {
      phoneBrowser,
      laptopBrowser,
      phone: createDevice(phoneBrowser),
      laptop: createDevice(laptopBrowser),
    };
  }

  const serverMeals = () =>
    app.query("SELECT id, name FROM diary_entries WHERE deleted_at IS NULL ORDER BY id");

  test("everything arrives on a second device exactly as it was", async () => {
    const { phoneBrowser, laptop } = await twoDevices();
    const diary = [meal("b", { createdAt: "2026-12-21T08:00:00.000Z" }), meal("a", { proteinG: 0.1 })];
    const phone = createDevice(phoneBrowser, diary, PROFILE);
    await phone.join();
    await phone.sync();
    assert.deepEqual(phone.data.diary, diary);

    await laptop.join();
    await laptop.sync();
    assert.deepEqual(laptop.data.diary, diary);
    assert.deepEqual(laptop.data.profile, PROFILE);
  });

  test("a full diary survives a connection that keeps breaking", async () => {
    const { phoneBrowser, laptop } = await twoDevices();
    const diary = Array.from({ length: 1250 }, (_, i) =>
      meal(`m${i}`, { createdAt: new Date(1_790_000_000_000 - i * 60_000).toISOString() }),
    );
    const phone = createDevice(phoneBrowser, diary, PROFILE);
    await phone.join();
    let round = 0;
    while (countUnsent(phone.data.sync) > 0) {
      assert.ok(round < 60);
      await phone.exchange(round++ % 2 === 0 ? "answer-lost" : "ok");
    }
    await phone.sync();
    assert.deepEqual(phone.data.diary, diary);
    assert.equal((await serverMeals()).length, 1250);

    await laptop.join();
    assert.ok((await laptop.sync()) >= 3, "large diaries come in pages");
    assert.deepEqual(laptop.data.diary, diary);
  });

  test("joining adds the diaries together and never replaces what the account has", async () => {
    const { phone, laptopBrowser } = await twoDevices();
    await phone.join();
    phone.add(meal("same", { name: "نسخه حساب" }), meal("deleted"), meal("phone"));
    phone.setProfile(PROFILE);
    await phone.sync();
    phone.remove("deleted");
    await phone.sync();

    const old = [meal("same", { name: "نسخه قدیمی" }), meal("deleted"), meal("laptop")];
    const laptop = createDevice(laptopBrowser, old, { ...PROFILE, name: "قدیمی" });
    await laptop.join();
    await laptop.sync();
    assert.deepEqual(laptop.meals, ["laptop", "phone", "same"]);
    assert.equal(laptop.find("same")?.name, "نسخه حساب");
    assert.equal(laptop.data.profile?.name, "احمد");
    await phone.sync();
    assert.deepEqual(phone.meals, ["laptop", "phone", "same"]);
  });

  test("editing the profile on one device updates the other", async () => {
    const { phone, laptop } = await twoDevices();
    await phone.join();
    phone.setProfile(PROFILE);
    await phone.sync();
    await laptop.join();
    await laptop.sync();
    assert.deepEqual(laptop.data.profile, PROFILE);

    const edited = {
      ...PROFILE,
      weightKg: 76,
      targetWeightKg: 72,
      dailyCalorieTarget: 2140,
      proteinTargetG: 137,
      carbTargetG: 210,
      fatTargetG: 67,
      updatedAt: "2026-12-29T10:00:00.000Z",
    };
    phone.setProfile(edited);
    await phone.sync();
    await laptop.sync();
    assert.deepEqual(laptop.data.profile, edited);
    assert.equal(phone.data.sync?.profileChange, null);
  });

  test("the profile of the device wins when the user picks it", async () => {
    const { phone, laptopBrowser } = await twoDevices();
    await phone.join();
    phone.setProfile(PROFILE);
    await phone.sync();
    const laptop = createDevice(laptopBrowser, [], { ...PROFILE, name: "تازه" });
    await laptop.join(true);
    await laptop.sync();
    await phone.sync();
    assert.equal(phone.data.profile?.name, "تازه");
  });

  test("the last change to reach the server stays, and deleting beats editing", async () => {
    const { phone, laptop } = await twoDevices();
    await phone.join();
    await laptop.join();
    phone.add(meal("a"), meal("b"));
    await phone.sync();
    await laptop.sync();

    phone.edit("a", { calories: 100 });
    laptop.edit("a", { calories: 200 });
    phone.remove("b");
    laptop.edit("b", { calories: 300 });
    await phone.sync();
    await laptop.sync();
    await phone.sync();
    for (const device of [phone, laptop]) {
      assert.deepEqual(device.meals, ["a"]);
      assert.equal(device.find("a")?.calories, 200);
    }
  });

  test("a late repeat does not undo a newer change from another device", async () => {
    const { phone, laptop } = await twoDevices();
    await phone.join();
    await laptop.join();
    phone.add(meal("a", { calories: 100 }), meal("b"));
    await phone.exchange("answer-lost");
    await laptop.sync();
    laptop.edit("a", { calories: 999 });
    laptop.remove("b");
    await laptop.sync();

    await phone.sync();
    assert.deepEqual(phone.meals, ["a"]);
    assert.equal(phone.find("a")?.calories, 999);
    await laptop.sync();
    assert.equal(laptop.find("a")?.calories, 999);
  });

  test("a change made while an answer is on its way is not lost", async () => {
    const { phoneBrowser, phone, laptop } = await twoDevices();
    await phone.join();
    await laptop.join();
    phone.add(meal("a", { calories: 100 }));
    const sent = phone.prepare();
    phone.edit("a", { calories: 150 });
    phone.add(meal("b"));
    phone.receive(sent, (await phoneBrowser.call("/sync", sent.request)).body);
    assert.equal(phone.find("a")?.calories, 150);
    assert.equal(countUnsent(phone.data.sync), 2);
    await phone.sync();
    await laptop.sync();
    assert.equal(laptop.find("a")?.calories, 150);
    assert.deepEqual(laptop.meals, ["a", "b"]);
  });

  test("an older answer is ignored once a newer one was applied", async () => {
    const { phoneBrowser, phone, laptop } = await twoDevices();
    await phone.join();
    await laptop.join();
    await phone.sync();
    laptop.add(meal("a", { calories: 100 }));
    await laptop.sync();
    const sent = phone.prepare();
    const older = (await phoneBrowser.call("/sync", sent.request)).body;
    laptop.edit("a", { calories: 200 });
    await laptop.sync();
    await phone.sync();
    assert.equal(phone.receive(sent, older), false);
    assert.equal(phone.find("a")?.calories, 200);
  });

  test("a meal missing from a device is not deleted from the account", async () => {
    const { phoneBrowser, phone } = await twoDevices();
    await phone.join();
    phone.add(meal("a"), meal("b"));
    await phone.sync();
    const emptied = createDevice(phoneBrowser);
    await emptied.join();
    await emptied.sync();
    assert.deepEqual(emptied.meals, ["a", "b"]);
  });

  test("moving in from an old address fills gaps, but revives and overwrites nothing", async () => {
    const { phone, laptop } = await twoDevices();
    await phone.join();
    await laptop.join();
    phone.add(meal("a"));
    await phone.sync();
    phone.remove("a");
    await phone.sync();
    const [row] = await app.query("SELECT name, calories::int FROM diary_entries");
    assert.deepEqual(row, { name: "", calories: 0 }, "a deleted meal keeps no content");
    laptop.add(meal("b", { calories: 700 }));
    await laptop.sync();
    phone.moveIn(meal("a"), meal("b", { calories: 5 }), meal("c"));
    await phone.sync();
    await laptop.sync();
    for (const device of [phone, laptop]) {
      assert.deepEqual(device.meals, ["b", "c"]);
      assert.equal(device.find("b")?.calories, 700);
    }
  });

  test("a meal the server cannot store stays on the device and blocks nothing", async () => {
    const { phoneBrowser } = await twoDevices();
    const broken = [
      meal("long", { name: "x".repeat(501) }),
      meal("source", { source: "other" as DiaryEntry["source"] }),
      meal("date", { createdAt: "yesterday" }),
      meal("i".repeat(101)),
      meal("nul", { name: "a\0b" }),
    ];
    const phone = createDevice(phoneBrowser, [...broken, meal("good")], { ...PROFILE, age: "30" as never });
    await phone.join();
    await phone.sync();
    assert.deepEqual(await serverMeals(), [{ id: "good", name: "نان بربری" }]);
    assert.equal(phone.data.diary.length, 6);
    assert.equal(phone.data.sync!.unsendable.length, 5);
    assert.equal(phone.data.sync!.profileUnsendable, true);

    phone.edit("long", { name: "کوتاه" });
    phone.remove("i".repeat(101));
    phone.setProfile(PROFILE);
    await phone.sync();
    assert.equal(phone.data.sync!.unsendable.length, 3);
    assert.equal(phone.data.sync!.profileUnsendable, false);
    assert.deepEqual((await serverMeals()).map((row) => row.id), ["good", "long"]);

    // The server decides for itself; it does not rely on the device's check.
    const { request } = phone.prepare();
    const forced = await phoneBrowser.call("/sync", {
      ...request,
      changes: [
        { change: "c1", id: "bad", entry: { ...meal("bad"), calories: "many" } },
        { change: "c2", id: "x", entry: meal("y") },
        { change: "c3", id: "fine", entry: meal("fine") },
      ],
    });
    assert.deepEqual(forced.body.rejected, ["bad", "x"]);
    assert.ok((await serverMeals()).some((row) => row.id === "fine"));
  });

  test("after restoring an older server backup, devices send back what was lost", async () => {
    const { phone, laptop } = await twoDevices();
    await phone.join();
    await laptop.join();
    phone.add(meal("kept", { calories: 1 }), meal("lost"));
    phone.setProfile(PROFILE);
    await phone.sync();
    await app.query("DELETE FROM diary_entries WHERE id = 'lost'");
    await app.query("DELETE FROM profiles");
    await app.query("UPDATE users SET data_epoch = gen_random_uuid(), data_revision = 1");
    await app.query("UPDATE diary_entries SET revision = 1, calories = 5");

    const refused = await phone.exchange();
    assert.deepEqual([refused.status, refused.body.error], [409, "server_restored"]);
    phone.add(meal("new"));
    const { sync } = phone.data;
    const rejoined = queueEverything(phone.data, { id: sync!.userId, username: "ahmad" }, { previous: sync! });
    Object.assign(phone.data, { sync: rejoined });
    await phone.sync();
    assert.deepEqual((await serverMeals()).map((row) => row.id), ["kept", "lost", "new"]);
    assert.equal(phone.find("kept")?.calories, 5);
    assert.equal((await app.query("SELECT 1 FROM profiles")).length, 1);
  });

  test("nobody can read or change another person's data", async () => {
    const { phone } = await twoDevices();
    await phone.join();
    phone.add(meal("a"));
    await phone.sync();

    const stranger = app.browser("10.0.0.9");
    const { request } = phone.prepare();
    assert.equal((await stranger.call("/sync", request)).status, 401);
    await stranger.signUp("sara");
    const mixed = await stranger.call("/sync", request);
    assert.deepEqual([mixed.status, mixed.body.error], [409, "other_account"]);

    const sara = createDevice(stranger, [meal("a", { name: "غذای سارا" })]);
    await sara.join();
    await sara.sync();
    await phone.sync();
    assert.equal(phone.find("a")?.name, "نان بربری");
    assert.equal(sara.find("a")?.name, "غذای سارا");
    const elsewhere = await stranger.call("/sync", request, { origin: "https://evil.example" });
    assert.equal(elsewhere.status, 403);
  });

  test("deleting the account removes its diary and profile", async () => {
    const { phone, phoneBrowser } = await twoDevices();
    await phone.join();
    phone.add(meal("a"));
    phone.setProfile(PROFILE);
    await phone.sync();
    const { PASSWORD } = await import("./test-app");
    assert.equal((await phoneBrowser.call("account/delete", { password: PASSWORD })).status, 200);
    assert.deepEqual(await app.query("SELECT 1 FROM diary_entries UNION ALL SELECT 1 FROM profiles"), []);
  });

  test("malformed requests are refused", async () => {
    const { phone, phoneBrowser } = await twoDevices();
    await phone.join();
    const { request } = phone.prepare();
    const many = Array.from({ length: 101 }, (_, i) => ({ change: `${i}`, id: `${i}`, deleted: true }));
    for (const bad of [
      { since: -1 },
      { changes: many },
      { changes: [{ id: "a", deleted: true }] },
      { changes: [{ change: "c", id: "", deleted: true }] },
    ]) {
      assert.equal((await phoneBrowser.call("/sync", { ...request, ...bad })).status, 400);
    }
    assert.equal((await phoneBrowser.call("/sync", "x".repeat(1024 * 1024 + 1))).status, 413);
  });

  test("three devices always end up the same, whatever order things happen in", async () => {
    let seed = 20_261_227;
    const random = (below: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % below;
    };
    const { phone, laptop, phoneBrowser } = await twoDevices();
    const tablet = createDevice(phoneBrowser, [meal("t1"), meal("t2")]);
    const devices = [phone, laptop, tablet];
    for (const device of devices) await device.join();

    for (let step = 0; step < 250; step++) {
      const device = devices[random(3)];
      const target = device.data.diary[random(Math.max(1, device.data.diary.length))]?.id;
      const action = random(8);
      if (action < 2) device.add(meal(`s${step}`));
      else if (action === 2 && target) device.edit(target, { calories: step });
      else if (action === 3 && target) device.remove(target);
      else if (action === 4) await device.exchange("answer-lost");
      else if (action === 5) device.setProfile({ ...PROFILE, age: step });
      else await device.exchange();
    }
    for (let round = 0; round < 2; round++) for (const device of devices) await device.sync();
    const view = (device: (typeof devices)[number]) => ({
      profile: device.data.profile,
      diary: [...device.data.diary].sort((a, b) => a.id.localeCompare(b.id)),
    });
    assert.deepEqual(view(laptop), view(phone));
    assert.deepEqual(view(tablet), view(phone));
    assert.equal((await serverMeals()).length, phone.data.diary.length);
    assert.ok(phone.data.diary.length > 5);
  });

  test("devices of one account sending at the same moment lose nothing", async () => {
    const { phone, laptop } = await twoDevices();
    await phone.join();
    await laptop.join();
    for (let i = 0; i < 20; i++) {
      phone.add(meal(`p${i}`));
      laptop.add(meal(`l${i}`));
      await Promise.all([phone.exchange(), laptop.exchange()]);
    }
    await phone.sync();
    await laptop.sync();
    await phone.sync();
    assert.equal(phone.data.diary.length, 40);
    assert.deepEqual(laptop.meals, phone.meals);
  });
});
