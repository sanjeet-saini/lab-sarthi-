/* Cache contents are identical for every user. Never cache navigations or API responses. */
const SHELL = "lab-sarthi-public-shell-v1";
const assets = new Map([
  ["/offline.html", "text/html"],
  ["/mobile-icons/icon-192.png", "image/png"],
  ["/mobile-icons/icon-512.png", "image/png"],
  ["/mobile-icons/maskable-512.png", "image/png"],
]);
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    await Promise.all(Array.from(assets, async ([path, type]) => {
      const res = await fetch(path, { credentials: "omit", redirect: "error", cache: "reload" });
      if (!res.ok || res.headers.get("content-type")?.split(";")[0] !== type) throw Error("Shell unavailable");
      await cache.put(path, res);
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith("lab-sarthi-public-shell-") && key !== SHELL) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || /^\/(api|r|auth|invite|reset)(\/|$)/.test(url.pathname)) return;
  if (!url.search && assets.has(url.pathname)) {
    event.respondWith(caches.open(SHELL).then(async cache => (await cache.match(url.pathname)) || fetch(req)));
  } else if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(async () => (await (await caches.open(SHELL)).match("/offline.html")) || Response.error()));
  }
});
