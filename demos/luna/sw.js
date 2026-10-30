/* Luna Booking Demo service worker */

self.addEventListener("install", function () {
    self.skipWaiting();
});

self.addEventListener("activate", function (event) {
    event.waitUntil(self.clients.claim());
});

/* Keep requests network-first so new salon data is always current. */
self.addEventListener("fetch", function () {
    return;
});
