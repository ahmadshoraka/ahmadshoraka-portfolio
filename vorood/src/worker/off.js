/**
 * Takes the place of an installed worker and removes it together with everything it
 * stored. Without a fetch handler, every request goes to the server again, even while
 * a page that was still open has registered it once more.
 */
self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = (await caches.keys()).filter((name) => name.startsWith("vorood-"));
      await Promise.all(names.map((name) => caches.delete(name)));
      await self.registration.unregister();
    })(),
  );
});
