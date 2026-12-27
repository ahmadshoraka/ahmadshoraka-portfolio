/**
 * Opens the app without a connection. /sw.js serves this file with `BUILD` in front:
 * { version, pages, files }.
 *
 * Only that fixed list is ever stored, once, while installing, and without cookies. The
 * pages are the same for everybody, so no answer about a person can end up in a cache.
 */
const APP_CACHE = `vorood-app-${BUILD.version}`;
const NETWORK_WAIT_MS = 4000;
const REST_MS = 15_000;

/** After a request that hung, the next ones do not wait as long again. */
let restUntil = 0;

async function store(cache, path, options, isRight = async () => true) {
  const response = await fetch(path, { credentials: "omit", ...options });
  if (!response.ok || response.redirected || !(await isRight(response.clone()))) {
    throw new Error(`cannot store ${path}`);
  }
  await cache.put(path, response);
}

/** Everything or nothing: half a version must never open offline. */
async function install() {
  const cache = await caches.open(APP_CACHE);
  // During a deploy the server may already answer with pages of the next version.
  const isThisVersion = async (response) =>
    (await response.text()).includes(`data-build="${BUILD.version}"`);
  try {
    await Promise.all([
      ...BUILD.pages.map((path) => store(cache, path, { cache: "no-store" }, isThisVersion)),
      ...BUILD.files.map((path) => store(cache, path)),
    ]);
  } catch (error) {
    await caches.delete(APP_CACHE);
    throw error;
  }
  await self.skipWaiting();
}

async function activate() {
  // A tab that is still open may need files of the version before, which the server no
  // longer has.
  const others = (await caches.keys()).filter(
    (name) => name.startsWith("vorood-app-") && name !== APP_CACHE,
  );
  await Promise.all(others.slice(0, -1).map((name) => caches.delete(name)));
  await self.clients.claim();
}

function inTime(response) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => {
      restUntil = Date.now() + REST_MS;
      reject(new Error("too slow"));
    }, NETWORK_WAIT_MS);
  });
  return Promise.race([response, limit]).finally(() => clearTimeout(timer));
}

/** The network first, so a new version shows at once. */
async function openPage(request, path) {
  const saved = await caches.match(path, { cacheName: APP_CACHE, ignoreVary: true });
  if (saved && Date.now() < restUntil) return saved;
  try {
    const response = await (saved ? inTime(fetch(request)) : fetch(request));
    // While the server restarts, nginx answers with an error page.
    return saved && response.status >= 500 ? saved : response;
  } catch {
    return saved ?? Response.redirect("/offline");
  }
}

async function openFile(request) {
  return (await caches.match(request, { ignoreVary: true })) ?? fetch(request);
}

self.addEventListener("install", (event) => event.waitUntil(install()));
self.addEventListener("activate", (event) => event.waitUntil(activate()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== "GET" || origin !== self.location.origin) return;
  if (pathname.startsWith("/api/")) return;
  if (pathname.startsWith("/_next/static/")) {
    event.respondWith(openFile(request));
  } else if (request.mode === "navigate") {
    event.respondWith(openPage(request, pathname));
  } else if (request.headers.has("rsc") && BUILD.pages.includes(pathname)) {
    // Next.js opens the whole page when this fails, and that page is stored.
    const noAnswer = () => new Response(null, { status: 503 });
    event.respondWith(
      Date.now() < restUntil ? noAnswer() : inTime(fetch(request)).catch(noAnswer),
    );
  }
});

self.addEventListener("message", (event) => {
  if (event.data === "version") event.ports[0]?.postMessage(BUILD.version);
});
