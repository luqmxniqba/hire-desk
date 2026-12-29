/**
 * Escarla's service worker does one thing: when a page can't be reached, it shows a calm page that
 * says so. It never stores pages, messages, photographs or anything else about a member, because a
 * phone can be borrowed or lost.
 */
const cacheName = "escarla-offline-v1";
/** The languages of the site, the default one first. */
const languages = ["en", "es"];
const offlinePage = (language) => `/offline-${language}.html`;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(languages.map(offlinePage))).then(() => self.skipWaiting()));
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
        const named = new URL(event.request.url).pathname.split("/")[1];
        const page = await caches.match(offlinePage(languages.includes(named) ? named : languages[0]));
        return page ?? Response.error();
      }
    })(),
  );
});
