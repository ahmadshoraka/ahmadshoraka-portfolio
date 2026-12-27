import { buildCopy, mergeCopy, parseCopy } from "./storage/copy";
import { MOVED_KEY } from "./storage/keys";
import { readLatestData, updateLocalData } from "./storage/local-store";

/**
 * Browsers keep saved data per address. To take it along, the old address opens
 * /move on the new one and hands the data over inside the browser: it is in no
 * link, no request and no server log. Nothing is ever removed from the old address.
 */

export type MoveResult =
  /** `meals`: how many of the sent meals are now at the new address. */
  { ok: true; meals: number } | { ok: false; reason: "unreadable" | "no-room" | "other-account" };

type Message =
  /** New address: "I am listening." Carries nothing, so it may go to anyone. */
  | { type: "vorood-move-ready" }
  /** Old address: everything it has. */
  | { type: "vorood-move-data"; copy: string }
  /** New address: sent only after the data is stored, or could not be. */
  | { type: "vorood-move-result"; result: MoveResult };

/** Saves what is missing here. A meal or profile that is already here is never changed. */
export function receiveCopy(text: unknown): MoveResult {
  const sent = parseCopy(text);
  if (!sent) return { ok: false, reason: "unreadable" };
  const here = readLatestData();
  // Until the account knows about a deletion, only this queue does. The copy must not undo it.
  const deleted = new Set(here.sync?.outbox.filter((item) => item.deleted).map((item) => item.id));
  const copy = { ...sent, diary: sent.diary.filter((entry) => !deleted.has(entry.id)) };
  if (here.sync && copy.sync && here.sync.userId !== copy.sync.userId) {
    return { ok: false, reason: "other-account" };
  }
  // An empty browser takes over the connection to the account as well, so edits that
  // had not reached it yet are sent after signing in here.
  const isEmpty = !here.sync && !here.profile && here.diary.length === 0;
  const saved =
    isEmpty && copy.sync
      ? updateLocalData((current) => ({ ...mergeCopy(current, copy), sync: copy.sync }), {
          source: "sync",
          discardIfNotSaved: true,
        })
      : updateLocalData((current) => mergeCopy(current, copy), {
          source: "move",
          discardIfNotSaved: true,
        });
  return saved ? { ok: true, meals: copy.diary.length } : { ok: false, reason: "no-room" };
}

/** On the new address. Returns a function that stops listening, or null without an old tab. */
export function listenForMove(
  oldOrigins: string[],
  onResult: (result: MoveResult) => void,
): (() => void) | null {
  const oldTab = window.opener as Window | null;
  if (!oldTab) return null;
  let result: MoveResult | null = null;
  const ask = () => oldTab.postMessage({ type: "vorood-move-ready" } satisfies Message, "*");

  function onMessage(event: MessageEvent<Message>) {
    if (event.source !== oldTab || !oldOrigins.includes(event.origin)) return;
    if (event.data?.type !== "vorood-move-data") return;
    clearInterval(timer);
    if (!result) {
      result = receiveCopy(event.data.copy);
      onResult(result);
    }
    oldTab!.postMessage({ type: "vorood-move-result", result } satisfies Message, event.origin);
  }
  window.addEventListener("message", onMessage);
  // A phone may pause the old tab for a moment, so one question is not enough.
  const timer = setInterval(ask, 500);
  ask();
  return () => {
    clearInterval(timer);
    window.removeEventListener("message", onMessage);
  };
}

/** On the old address, from a tap. Returns a function that stops waiting, or null if no tab opened. */
export function startMove(
  newOrigin: string,
  onResult: (result: MoveResult) => void,
): (() => void) | null {
  const newTab = window.open(`${newOrigin}/move`, "_blank");
  if (!newTab) return null;
  function onMessage(event: MessageEvent<Message>) {
    if (event.source !== newTab || event.origin !== newOrigin) return;
    if (event.data?.type === "vorood-move-ready") {
      const message: Message = { type: "vorood-move-data", copy: buildCopy(readLatestData()) };
      newTab!.postMessage(message, newOrigin);
    } else if (event.data?.type === "vorood-move-result") {
      const { result } = event.data;
      if (result.ok) rememberMove(newOrigin, result.meals);
      onResult(result);
    }
  }
  window.addEventListener("message", onMessage);
  return () => window.removeEventListener("message", onMessage);
}

function rememberMove(to: string, meals: number): void {
  try {
    window.localStorage.setItem(MOVED_KEY, JSON.stringify({ to, meals }));
  } catch {
    // Only means that the offer to move is shown again.
  }
}

/** How many meals are known to have arrived at that address, or null. */
export function readMove(to: string): number | null {
  try {
    const moved = JSON.parse(window.localStorage.getItem(MOVED_KEY) ?? "null");
    return moved?.to === to && typeof moved.meals === "number" ? moved.meals : null;
  } catch {
    return null;
  }
}
