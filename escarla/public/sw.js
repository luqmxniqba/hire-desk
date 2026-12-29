/**
 * Escarla's service worker does one thing: when a page can't be reached, it shows a calm page that
 * says so. It never stores pages, messages, photographs or anything else about a member, because a
 * phone can be borrowed or lost.
 */
const cacheName = "escarla-offline-v1";
const offlinePages = ["/offline-en.html", "/offline-es.html"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(offlinePages)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== cacheName).map((name) => caches.delete(name))))
      .then(() => self.registration.navigationPreload?.enable())
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    (async () => {
      try {
        return (await event.preloadResponse) ?? (await fetch(event.request));
      } catch {
        const spanish = new URL(event.request.url).pathname.startsWith("/es");
        const page = await caches.match(spanish ? offlinePages[1] : offlinePages[0]);
        return page ?? Response.error();
      }
    })(),
  );
});
