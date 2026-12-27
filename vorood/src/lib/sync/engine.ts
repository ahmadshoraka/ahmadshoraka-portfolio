import { refreshAccount } from "../account/client";
import { getLocalSnapshot, subscribeLocalData, updateLocalData } from "../storage/local-store";
import type { SyncAnswer, SyncRequest } from "./protocol";
import { applyAnswer, buildRequest, countUnsent, queueEverything } from "./state";

export type SyncStatus =
  /** Everything the server can store is confirmed. Also used before the first run. */
  | "idle"
  | "syncing"
  /** The server cannot be reached or cannot answer; retried by itself. */
  | "offline"
  | "signed-out"
  /** Someone else is signed in; nothing is sent until that is resolved. */
  | "other-account"
  /** The browser has no room for what the account holds. */
  | "no-room";

const SEND_DELAY_MS = 400;
const REQUEST_TIMEOUT_MS = 20_000;
const FIRST_RETRY_MS = 5_000;
const LAST_RETRY_MS = 5 * 60_000;

let status: SyncStatus = "idle";
let running: Promise<SyncStatus> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let retryMs = FIRST_RETRY_MS;
const listeners = new Set<() => void>();

function setStatus(next: SyncStatus): void {
  if (status === next) return;
  status = next;
  listeners.forEach((listener) => listener());
}

export function getSyncStatus(): SyncStatus {
  return status;
}

export function subscribeSyncStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export type SyncReply = { ok: true; answer: SyncAnswer } | { ok: false; error: string };

export async function sendSync(request: SyncRequest): Promise<SyncReply> {
  try {
    const response = await fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const body = await response.json();
    if (response.ok) return { ok: true, answer: body };
    if (body.error === "signed_out") void refreshAccount();
    return { ok: false, error: String(body.error) };
  } catch {
    return { ok: false, error: "unreachable" };
  }
}

async function run(): Promise<SyncStatus> {
  for (;;) {
    const data = getLocalSnapshot();
    if (!data.sync) return "idle";
    const sent = buildRequest(data, data.sync);
    const reply = await sendSync(sent.request);

    if (!reply.ok) {
      if (reply.error === "signed_out") return "signed-out";
      if (reply.error === "other_account") return "other-account";
      if (reply.error !== "server_restored") return "offline";
      const saved = updateLocalData(
        (current) =>
          current.sync
            ? {
                sync: queueEverything(
                  current,
                  { id: current.sync.userId, username: current.sync.username },
                  { previous: current.sync },
                ),
              }
            : {},
        { source: "sync", discardIfNotSaved: true },
      );
      if (!saved) return "no-room";
      continue;
    }

    const { answer } = reply;
    let applied = false;
    const saved = updateLocalData(
      (current) => {
        const patch = applyAnswer(current, sent, answer);
        applied = patch !== null;
        return patch ?? {};
      },
      { source: "sync", discardIfNotSaved: true },
    );
    if (!saved) return "no-room";
    if (applied && !answer.more && countUnsent(getLocalSnapshot().sync) === 0) return "idle";
  }
}

/** Sends everything waiting and fetches everything new. Calls made meanwhile join the same run. */
export function syncNow(): Promise<SyncStatus> {
  clearTimeout(timer);
  running ??= (async () => {
    setStatus("syncing");
    let result: SyncStatus = "offline";
    try {
      result = await run();
    } finally {
      running = null;
      if (result === "idle") retryMs = FIRST_RETRY_MS;
      if (result === "offline") {
        timer = setTimeout(syncNow, retryMs);
        retryMs = Math.min(retryMs * 3, LAST_RETRY_MS);
      }
      setStatus(result);
    }
    return result;
  })();
  return running;
}

function onLocalChange(): void {
  if (running || status === "signed-out" || status === "other-account" || status === "no-room") return;
  if (countUnsent(getLocalSnapshot().sync) === 0) return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, SEND_DELAY_MS);
}

function onReturn(): void {
  if (document.visibilityState === "visible" && getLocalSnapshot().sync) void syncNow();
}

/** Keeps this tab in step with the account for as long as the app is open. */
export function startSync(): () => void {
  onReturn();
  const unsubscribe = subscribeLocalData(onLocalChange);
  document.addEventListener("visibilitychange", onReturn);
  window.addEventListener("online", onReturn);
  return () => {
    clearTimeout(timer);
    unsubscribe();
    document.removeEventListener("visibilitychange", onReturn);
    window.removeEventListener("online", onReturn);
  };
}
