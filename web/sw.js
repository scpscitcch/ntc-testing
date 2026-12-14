/* NTC 1.0 service worker. Safe by design:
   - only this site's own files are cached (never database, login or admin data: those live on supabase.co and are not touched)
   - network first, so every visit gets the newest version; the cache is only a fallback when offline */
const VERSION = "ntc-v2.17.21";
const SHELL = ["/", "/index.html", "/offline.html", "/manifest.webmanifest", "/src/js/core/pass-card.js", "/src/js/core/share-url.js", "/src/js/vendor/qrcode.min.js", "/public/icons/icon-192.png", "/public/icons/mark-transparent.webp", "/public/images/maze-bg.svg", "/public/images/hero-title.webp", "/public/images/logos/ex-cap.webp", "/public/images/logos/scpsc-it-club.webp", "/public/images/logos/cyber-hub.webp", "/public/images/logos/scpsc-logo.webp"];
// Some hosts drop ".html" with a redirect; store a clean copy so offline pages still open.
const clean = res => res.redirected ? res.blob().then(b => new Response(b, { status: res.status, statusText: res.statusText, headers: res.headers })) : res;
self.addEventListener("install", e => { e.waitUntil(caches.open(VERSION).then(c => Promise.all(SHELL.map(u => fetch(u, { cache: "reload" }).then(clean).then(r => r.ok && c.put(u, r)).catch(() => {}))))
  .then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;           // database, CDNs, uploads: never cached
  if ((url.pathname.startsWith("/admin2k7q") && req.mode !== "navigate") || url.pathname === "/share" || url.pathname.startsWith("/share/")) return; // admin & share preview routes: never intercepted/cached
  e.respondWith(fetch(req).then(res => {
    const cc = res.headers.get("Cache-Control") || "";
    if (res.ok && res.type === "basic" && !res.redirected && !/no-store|private/.test(cc) && !url.pathname.startsWith("/admin2k7q") && url.pathname !== "/share" && !url.pathname.startsWith("/share/")) {
      const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy));
    }
    return res;
  }).catch(async () => {
    const hit = await caches.match(req, { ignoreSearch: req.mode === "navigate" });
    if (hit) return hit;
    if (req.mode === "navigate") return (await caches.match(url.pathname.startsWith("/admin2k7q") ? "/offline.html" : "/")) || caches.match("/offline.html");
    return Response.error();
  }));
});
