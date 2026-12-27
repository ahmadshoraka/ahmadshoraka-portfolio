import type { LocalData } from "../storage/local-store";
import type { DiaryEntry } from "../types";
import {
  isValidEntry,
  isValidId,
  isValidProfile,
  MAX_CHANGES,
  type ChangeMode,
  type SyncAnswer,
  type SyncRequest,
} from "./protocol";

type QueuedChange = { id: string; change: string; deleted?: true; mode?: ChangeMode };

/**
 * Stored next to the diary. Its presence means the data on this device belongs
 * to that account; without it the data belongs to nobody yet.
 */
export type SyncState = {
  userId: string;
  username: string;
  epoch: string | null;
  since: number;
  /** Not confirmed by the server yet. The meal itself is read from the diary when sending. */
  outbox: QueuedChange[];
  profileChange: { change: string; mode?: ChangeMode } | null;
  /** Meals the server cannot store. They stay on this device until edited or deleted. */
  unsendable: string[];
  profileUnsendable: boolean;
};

export type SyncedData = LocalData & { sync: SyncState | null };

export type Sent = {
  request: SyncRequest;
  /** Every queued change this request takes care of, by meal id. */
  handled: Map<string, string>;
  profileHandled: string | null;
  invalid: string[];
  profileInvalid: boolean;
};

const newChange = () => crypto.randomUUID();

export function countUnsent(sync: SyncState | null): number {
  if (!sync) return 0;
  return sync.outbox.length + (sync.profileChange ? 1 : 0);
}

export function countUnsendable(sync: SyncState | null): number {
  if (!sync) return 0;
  return sync.unsendable.length + (sync.profileUnsendable ? 1 : 0);
}

/** Queues what one user action changed. Only a meal removed by that action counts as deleted. */
export function queueLocalChanges(
  sync: SyncState,
  before: LocalData,
  after: LocalData,
  fromBackup: boolean,
): SyncState {
  const outbox = new Map(sync.outbox.map((item) => [item.id, item]));
  const unsendable = new Set(sync.unsendable);
  if (after.diary !== before.diary) {
    const known = new Set(before.diary);
    const beforeIds = new Set(before.diary.map((entry) => entry.id));
    const afterIds = new Set(after.diary.map((entry) => entry.id));
    for (const entry of after.diary) {
      if (known.has(entry)) continue;
      const restoring =
        (fromBackup && !beforeIds.has(entry.id)) || outbox.get(entry.id)?.mode === "restore";
      outbox.set(entry.id, {
        id: entry.id,
        change: newChange(),
        ...(restoring ? { mode: "restore" as const } : {}),
      });
      unsendable.delete(entry.id);
    }
    for (const id of beforeIds) {
      if (afterIds.has(id)) continue;
      outbox.set(id, { id, change: newChange(), deleted: true });
      unsendable.delete(id);
    }
  }
  const profileChanged = after.profile !== before.profile && after.profile !== null;
  return {
    ...sync,
    outbox: [...outbox.values()],
    unsendable: [...unsendable],
    profileChange: profileChanged ? { change: newChange() } : sync.profileChange,
    profileUnsendable: profileChanged ? false : sync.profileUnsendable,
  };
}

/**
 * The queue to store after a save that did not fit completely. It may only name what is
 * stored: a meal whose edit did not fit would be sent in its old version after a reload,
 * and could replace a newer edit from another device.
 *
 * What was already waiting keeps waiting, but under its latest change id. If the newer
 * version was sent from memory, the server then ignores the older one.
 */
export function queueForStored(
  stored: SyncState,
  latest: SyncState,
  diarySaved: boolean,
): SyncState {
  const latestChange = new Map(latest.outbox.map((item) => [item.id, item.change]));
  return {
    ...stored,
    outbox: diarySaved
      ? latest.outbox
      : stored.outbox.map((item) => ({ ...item, change: latestChange.get(item.id) ?? item.change })),
    unsendable: diarySaved ? latest.unsendable : stored.unsendable,
    // The profile is written last, so after a failure it is never the new one.
    profileChange: stored.profileChange && {
      ...stored.profileChange,
      change: latest.profileChange?.change ?? stored.profileChange.change,
    },
  };
}

/** Offers everything on this device to the account, without replacing what is already there. */
export function queueEverything(
  data: LocalData,
  user: { id: string; username: string },
  options: { keepDeviceProfile?: boolean; previous?: SyncState } = {},
): SyncState {
  const waiting = options.previous?.outbox ?? [];
  const waitingIds = new Set(waiting.map((item) => item.id));
  const ids = new Set(data.diary.map((entry) => entry.id));
  const profileChange = options.keepDeviceProfile
    ? { change: newChange() }
    : { change: newChange(), mode: "join" as const };
  return {
    userId: user.id,
    username: user.username,
    epoch: null,
    since: 0,
    outbox: [
      ...waiting,
      ...[...ids]
        .filter((id) => !waitingIds.has(id))
        .map((id) => ({ id, change: newChange(), mode: "join" as const })),
    ],
    profileChange: options.previous?.profileChange ?? (data.profile ? profileChange : null),
    unsendable: [],
    profileUnsendable: false,
  };
}

export function buildRequest(data: LocalData, sync: SyncState): Sent {
  const entries = new Map(data.diary.map((entry) => [entry.id, entry]));
  const handled = new Map<string, string>();
  const invalid: string[] = [];
  const changes: SyncRequest["changes"] = [];
  for (const { id, change, deleted, mode } of sync.outbox) {
    if (changes.length === MAX_CHANGES) break;
    handled.set(id, change);
    const entry = entries.get(id);
    if (deleted) {
      if (isValidId(id)) changes.push({ change, id, deleted });
    } else if (entry && isValidEntry(entry)) {
      changes.push({ change, id, entry, ...(mode ? { mode } : {}) });
    } else if (entry) {
      invalid.push(id);
    }
    // A queued meal that is gone without a deletion was never saved here. Nothing to send.
  }
  const profile = sync.profileChange ? data.profile : null;
  const profileValid = isValidProfile(profile);
  return {
    request: {
      userId: sync.userId,
      epoch: sync.epoch,
      since: sync.since,
      changes,
      ...(sync.profileChange && profileValid ? { profile: { ...sync.profileChange, profile } } : {}),
    },
    handled,
    profileHandled: sync.profileChange?.change ?? null,
    invalid,
    profileInvalid: profile !== null && !profileValid,
  };
}

/** Null when this device moved on in another tab and the answer no longer fits. */
export function applyAnswer(
  current: SyncedData,
  sent: Sent,
  answer: SyncAnswer,
): Partial<SyncedData> | null {
  const { sync } = current;
  const { request } = sent;
  if (
    sync?.userId !== request.userId ||
    sync.since !== request.since ||
    sync.epoch !== request.epoch
  ) {
    return null;
  }

  // A meal changed again while the request was on its way has a new change id and stays queued.
  const outbox = sync.outbox.filter((item) => sent.handled.get(item.id) !== item.change);
  const queued = new Set(outbox.map((item) => item.id));
  const unsendable = new Set(sync.unsendable);
  for (const id of [...sent.invalid, ...answer.rejected]) if (!queued.has(id)) unsendable.add(id);

  const localWins = (id: string) => queued.has(id) || unsendable.has(id);
  const incoming = new Map<string, DiaryEntry>(
    answer.entries.filter((entry) => !localWins(entry.id)).map((entry) => [entry.id, entry]),
  );
  const deleted = new Set(answer.deleted.filter((id) => !localWins(id)));
  const patch: Partial<SyncedData> = {};
  if (incoming.size > 0 || deleted.size > 0) {
    const known = new Set(current.diary.map((entry) => entry.id));
    const added = [...incoming.values()].filter((entry) => !known.has(entry.id));
    const diary = current.diary
      .filter((entry) => !deleted.has(entry.id))
      .map((entry) => incoming.get(entry.id) ?? entry);
    patch.diary =
      added.length === 0
        ? diary
        : [...diary, ...added].sort((a, b) =>
            String(b.createdAt).localeCompare(String(a.createdAt)),
          );
  }

  const profileHandled =
    sync.profileChange !== null && sync.profileChange.change === sent.profileHandled;
  const profileChange = profileHandled ? null : sync.profileChange;
  const profileUnsendable =
    sync.profileUnsendable || (profileHandled && (sent.profileInvalid || answer.profileRejected));
  if (answer.profile && !profileChange && !profileUnsendable) patch.profile = answer.profile;

  patch.sync = {
    ...sync,
    epoch: answer.epoch,
    since: answer.revision,
    outbox,
    profileChange,
    unsendable: [...unsendable],
    profileUnsendable,
  };
  return patch;
}

export function parseSync(value: unknown): SyncState | null {
  const state = value as SyncState | null;
  const ok =
    typeof state === "object" &&
    state !== null &&
    typeof state.userId === "string" &&
    typeof state.username === "string" &&
    (state.epoch === null || typeof state.epoch === "string") &&
    Number.isInteger(state.since) &&
    Array.isArray(state.outbox) &&
    state.outbox.every((item) => typeof item?.id === "string" && typeof item.change === "string") &&
    Array.isArray(state.unsendable);
  return ok ? state : null;
}
