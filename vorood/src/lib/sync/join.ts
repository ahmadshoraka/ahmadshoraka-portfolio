import type { AccountUser } from "../account/client";
import { buildBackup, profilesDiffer } from "../storage/backup";
import {
  getLocalSnapshot,
  keepCopyBeforeAccount,
  readDamagedCopies,
  updateLocalData,
} from "../storage/local-store";
import type { UserProfile } from "../types";
import { sendSync, syncNow } from "./engine";
import { countUnsendable, queueEverything } from "./state";

export type JoinStep =
  /** Everything is confirmed by the server. `sent` counts the meals this device had. */
  | { name: "done"; sent: number; unsendable: number }
  | { name: "choose-profile"; device: UserProfile; account: UserProfile }
  /** This device still holds data of another account. */
  | { name: "other-data"; username: string }
  /** No room for the copy that is made before anything else. */
  | { name: "no-room" }
  | { name: "failed"; sent: number };

export type JoinChoices = {
  profile?: "device" | "account";
  /** The user has downloaded the copy, so it need not fit in the browser. */
  copyDownloaded?: boolean;
  /** From a failed attempt, so the final count covers every try. */
  sent?: number;
};

/**
 * Connects the data on this device to the account. Safe to run again after any
 * failure: meals are matched by id, and nothing local is removed or replaced
 * unless the account already knows better.
 */
export async function joinAccount(user: AccountUser, choices: JoinChoices = {}): Promise<JoinStep> {
  const before = getLocalSnapshot();
  if (before.sync && before.sync.userId !== user.id) {
    return { name: "other-data", username: before.sync.username };
  }

  const sent = choices.sent ?? (before.sync ? 0 : before.diary.length);
  if (!before.sync) {
    const first = await sendSync({ userId: user.id, epoch: null, since: 0, changes: [] });
    if (!first.ok) return { name: "failed", sent };
    const local = getLocalSnapshot();
    const account = first.answer.profile;
    if (local.profile && account && profilesDiffer(local.profile, account) && !choices.profile) {
      return { name: "choose-profile", device: local.profile, account };
    }
    const hasData = local.profile !== null || local.diary.length > 0 || local.hasDamagedData;
    if (hasData && !choices.copyDownloaded) {
      if (!keepCopyBeforeAccount(buildBackup(local, readDamagedCopies()))) return { name: "no-room" };
    }
    const saved = updateLocalData(
      (current) => ({
        // Joined in another tab meanwhile: keep that queue.
        sync:
          current.sync ??
          queueEverything(current, user, { keepDeviceProfile: choices.profile === "device" }),
      }),
      { source: "sync", discardIfNotSaved: true },
    );
    if (!saved) return { name: "no-room" };
  }

  if ((await syncNow()) !== "idle") return { name: "failed", sent };
  const { sync } = getLocalSnapshot();
  if (sync?.userId !== user.id) return { name: "failed", sent };
  return { name: "done", sent, unsendable: countUnsendable(sync) };
}
