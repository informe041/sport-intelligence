const CACHE = "sport-intel-v18-stat-center-r1";
const SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./research.js",
  "./pregame.js",
  "./quality.js",
  "./assets/approved.png",
  "./assets/logo.svg",
  "./assets/icon-192.png",
  "./manifest.json",
];
self.addEventListener("install", (e) =>
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("sport-intel-") && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      ),
  ),
);
self.addEventListener("fetch", (e) => {
  let u = new URL(e.request.url);
  if (
    e.request.method !== "GET" ||
    u.origin !== location.origin ||
    (u.pathname.endsWith(".json") && !u.pathname.endsWith("manifest.json"))
  )
    return;
  e.respondWith(
    fetch(e.request).catch(() =>
      caches.match(e.request).then((r) => r || Response.error()),
    ),
  );
});
