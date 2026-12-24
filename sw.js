/* Song Pool: keeps a copy of the app's own files so it opens without a wait, or with no signal.
   Always asks the network first, so an update is never hidden. Songs, messages and
   account data go straight to Firebase and are never kept here. */
const CACHE = "songpool-v31.9.0";
const SHELL = ["./", "style.css?v=31.9.0", "app.js?v=31.9.0", "alerts.js?v=31.9.0", "for-you.js?v=31.9.0", "safety.js?v=31.9.0", "profile-side.js?v=31.9.0", "player.css?v=31.9.0", "song-page.js?v=31.9.0", "song-page.css?v=31.9.0", "page-builder.js?v=31.9.0", "page-builder.css?v=31.9.0", "page-view.js?v=31.9.0", "album-view.js?v=31.9.0", "firebase-config.js", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
const LIBRARY = /^https:\/\/(www\.gstatic\.com\/firebasejs|fonts\.googleapis\.com|fonts\.gstatic\.com)\//; /* fixed versions */
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("songpool-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const keep = async (req, res) => { if (res.ok || res.type === "opaque") (await caches.open(CACHE)).put(req, res.clone()); return res; };
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  if (LIBRARY.test(req.url)) { e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => keep(req, res)))); return; }
  if (!req.url.startsWith(self.registration.scope)) return;
  if (new URL(req.url).pathname.startsWith(new URL("u/", self.registration.scope).pathname)) return; /* public pages always come fresh, and are never the app's own start page */
  const page = req.mode === "navigate";
  e.respondWith(fetch(req).then(res => keep(page ? "./" : req, res)).catch(async err => {
    const hit = await caches.match(page ? "./" : req);
    if (hit) return hit;
    throw err;
  }));
});
