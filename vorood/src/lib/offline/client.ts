const CHECK_EVERY_MS = 30 * 60_000;
const CONTACT_CACHE = "vorood-contact";
const LONG_AGO_MS = 7 * 24 * 60 * 60_000;

let updateReady = false;
const listeners = new Set<() => void>();

export const getUpdateReady = () => updateReady;

export function subscribeUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The version of the worker in charge. The one that only removes itself never answers. */
function askVersion(worker: ServiceWorker): Promise<string> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (event) => resolve(event.data);
    worker.postMessage("version", [port2]);
  });
}

/**
 * Keeps the offline copy up to date. Browsers look for a new worker when a page loads,
 * but an installed app can stay open for days, so it also looks when it comes back.
 */
export function startOffline(): () => void {
  // Missing on plain HTTP, where the app keeps working without it. The compiler takes
  // navigator.serviceWorker for always present and would drop a check of its value.
  if (!("serviceWorker" in navigator)) return () => {};
  const workers = navigator.serviceWorker;

  const check = () => {
    if (document.visibilityState !== "visible") return;
    // Fails without a connection; the next check tries again.
    workers.register("/sw.js", { updateViaCache: "none" }).then((r) => r.update()).catch(() => {});
  };
  const onChange = async () => {
    const worker = workers.controller;
    // Usually the page is already the new one, because pages come from the network first.
    if (!worker || (await askVersion(worker)) === document.documentElement.dataset.build) return;
    updateReady = true;
    listeners.forEach((listener) => listener());
  };
  check();
  const timer = setInterval(check, CHECK_EVERY_MS);
  workers.addEventListener("controllerchange", onChange);
  document.addEventListener("visibilitychange", check);
  window.addEventListener("online", check);
  return () => {
    clearInterval(timer);
    workers.removeEventListener("controllerchange", onChange);
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("online", check);
  };
}

/** Remembers only when the server last answered. */
export async function rememberContact(): Promise<void> {
  try {
    const cache = await window.caches?.open(CONTACT_CACHE);
    await cache?.put("/last-contact", new Response(String(Date.now())));
  } catch {
    // Only means that a long silence is not noticed.
  }
}

/**
 * An app that opens without the server looks fine even when its address is gone for
 * good, so a long silence must be told apart from a lost connection.
 */
export async function isLongSinceContact(): Promise<boolean> {
  try {
    const saved = await window.caches?.match("/last-contact", { cacheName: CONTACT_CACHE });
    return saved ? Date.now() - Number(await saved.text()) > LONG_AGO_MS : false;
  } catch {
    return false;
  }
}
