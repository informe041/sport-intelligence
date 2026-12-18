const CACHE = "sport-intel-v62-accounts";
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
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map(url=>new Request(url,{cache:"reload"})))).then(()=>self.skipWaiting())),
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
      ).then(()=>self.clients.claim()),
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
    fetch(e.request,{cache:e.request.mode==="navigate"?"no-store":/\.(js|css)$/.test(u.pathname)?"reload":"default"}).then(response=>{if(response.ok && /\.[0-9a-f]{12}\.(js|css)$/.test(u.pathname)){const copy=response.clone();caches.open(CACHE).then(c=>c.put(e.request,copy)).catch(()=>{});}return response;}).catch(() =>
      caches.match(e.request).then((r) => r || Response.error()),
    ),
  );
});
self.addEventListener("push",e=>{
 e.waitUntil(self.registration.showNotification("Sport Intelligence · NBA",{
  body:"Hay novedades de disponibilidad o de análisis. Abre la campana para consultarlas.",
  tag:"si-nba-update",icon:new URL("./assets/icon-192.png",self.registration.scope).href
 }));
});
self.addEventListener("notificationclick",e=>{
 e.notification.close();
 e.waitUntil(self.clients.openWindow(new URL("./app.html#alerts",self.registration.scope).href));
});
