/* global caches, self */

// Keep this URL available so browsers with the former worker can unregister it.
self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.allSettled([caches.delete(`workbox-precache-v2-${self.registration.scope}`)]).then(() =>
      self.registration.unregister(),
    ),
  );
});
