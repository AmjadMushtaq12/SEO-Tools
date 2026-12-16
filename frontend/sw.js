"use strict";
/* Offline shell: cache static assets, always fetch API calls live. */
const CACHE = "seo-tools-v3.4.0";
const ASSETS = ["./", "index.html", "styles.css?v=3.4.0", "app.js?v=3.4.0",
  "favicon.svg", "manifest.webmanifest", "og-image.svg"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE)
      .map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.pathname.startsWith("/api/")) {
    return; // API + POSTs always go to the network
  }
  const isPage = event.request.mode === "navigate" ||
    url.pathname.endsWith("/") || url.pathname.endsWith(".html");
  if (isPage) {
    // Network-first for pages: always show the newest version online.
    event.respondWith(fetch(event.request)
      .then(response => {
        const copy = response.clone();
        caches.open(CACHE).then(cache => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request)
        .then(cached => cached || caches.match("index.html"))));
    return;
  }
  event.respondWith(
    caches.match(event.request).then(cached => cached || fetch(event.request)
      .then(response => {
        const copy = response.clone();
        caches.open(CACHE).then(cache => cache.put(event.request, copy));
        return response;
      })));
});
