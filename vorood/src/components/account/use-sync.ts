"use client";

import { useSyncExternalStore } from "react";
import {
  getLocalSnapshot,
  SERVER_SNAPSHOT,
  subscribeLocalData,
} from "@/lib/storage/local-store";
import { getSyncStatus, subscribeSyncStatus, type SyncStatus } from "@/lib/sync/engine";
import { countUnsendable, countUnsent } from "@/lib/sync/state";

export function useSync() {
  const status = useSyncExternalStore<SyncStatus>(subscribeSyncStatus, getSyncStatus, () => "idle");
  const data = useSyncExternalStore(subscribeLocalData, getLocalSnapshot, () => SERVER_SNAPSHOT);
  return {
    status,
    /** The account this device's data belongs to. */
    owner: data.sync ? { id: data.sync.userId, username: data.sync.username } : null,
    unsent: countUnsent(data.sync),
    unsendable: countUnsendable(data.sync),
    hasDamagedData: data.hasDamagedData,
    hasChat: data.chat.length > 0,
  };
}
