/* ====================================================================
   THE DURRELL EXPEDITION — service worker (offline support)
   --------------------------------------------------------------------
   Strategy:
     • App shell + assets are pre-cached on install (works fully offline).
     • Navigations and same-origin GETs use "cache first, then network",
       and new responses are added to the cache for next time.
   When you change app files, bump CACHE_VERSION below so devices update.
   ==================================================================== */

const CACHE_VERSION = "durrell-v2.0.0";

// Files needed for the app to run with no network.
const PRECACHE = [
  "./",
  "index.html",
  "css/style.css",
  "js/app.js",
  "manifest.webmanifest",
  "data/game.json",
  "assets/svg/gecko.svg",
  "assets/svg/nikos.svg",
  "assets/svg/map_corfu_symbolic.svg",
  "assets/svg/stamp_look.svg",
  "assets/svg/stamp_listen.svg",
  "assets/svg/stamp_ask.svg",
  "assets/svg/stamp_care.svg",
  "assets/svg/stamp_protect.svg",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/icons/icon-maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) =>
      // Add individually so one missing file doesn't fail the whole install.
      Promise.all(PRECACHE.map((url) =>
        cache.add(url).catch((err) => console.warn("Precache skipped:", url, err))
      ))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // leave external links alone

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        // Cache successful basic responses for next time.
        if (res && res.status === 200 && res.type === "basic") {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(() => {
        // Offline fallback: serve the app shell for navigations.
        if (req.mode === "navigate") return caches.match("index.html");
        return new Response("", { status: 504, statusText: "Offline" });
      });
    })
  );
});
