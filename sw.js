/* Song Pool: keeps a copy of the app's own files so it opens without a wait, or with no signal.
   Always asks the network first, so an update is never hidden. Songs, messages and
   account data go straight to Firebase and are never kept here. */
const CACHE = "songpool-v34.11.1";
const SHELL = ["./", "fonts/app.css?v=34.11.1", "style.css?v=34.11.1", "app.js?v=34.11.1", "players.js?v=34.11.1", "deck.js?v=34.11.1", "queue.js?v=34.11.1", "drag.js?v=34.11.1", "listening.js?v=34.11.1", "library.js?v=34.11.1", "playlists.js?v=34.11.1", "search.js?v=34.11.1", "photos.js?v=34.11.1", "finder.js?v=34.11.1", "studio-tab.js?v=34.11.1", "market.js?v=34.11.1", "market.css?v=34.11.1", "market-preview.js?v=34.11.1", "alerts.js?v=34.11.1", "for-you.js?v=34.11.1", "safety.js?v=34.11.1", "age-gate.js?v=34.11.1", "ember-card.js?v=34.11.1", "profile-side.js?v=34.11.1", "player.css?v=34.11.1", "song-page.js?v=34.11.1", "song-page.css?v=34.11.1", "page-builder.js?v=34.11.1", "page-builder.css?v=34.11.1", "page-view.js?v=34.11.1", "portfolio-editor.js?v=34.11.1", "portfolio-editor.css?v=34.11.1", "portfolio-view.js?v=34.11.1", "portfolio-kit.js?v=34.11.1", "portfolio-page.css?v=34.11.1", "portfolio-frame.html", "offline.js?v=34.11.1", "phone.js?v=34.11.1", "call-core.js?v=34.11.1", "call-ui.js?v=34.11.1", "call.css?v=34.11.1", "lyric-ai.js?v=34.11.1", "lyric-lines.js?v=34.11.1", "lyric-sync.js?v=34.11.1", "vocals.js?v=34.11.1", "phone-files.js?v=34.11.1", "updates.js?v=34.11.1", "scroll-hint.js?v=34.11.1", "album-view.js?v=34.11.1", "tempo-key.js?v=34.11.1", "song-ears.js?v=34.11.1", "from-studio.js?v=34.11.1", "studio-link.js?v=34.11.1", "firebase-config.js", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
const COVERS = "songpool-covers"; /* covers of downloaded songs: offline.js fills it */
const LIBRARY = /^https:\/\/(www\.gstatic\.com\/firebasejs)\//; /* fixed versions */
const LETTERS = "songpool-fonts"; /* a font file never changes under the same name, so a saved one lasts through updates */
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("songpool-") && k !== CACHE && k !== COVERS && k !== LETTERS).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const keep = async (req, res) => { if (res.ok || res.type === "opaque") (await caches.open(CACHE)).put(req, res.clone()); return res; };
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  if (LIBRARY.test(req.url)) { e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => keep(req, res)))); return; }
  if (req.destination === "image" && !navigator.onLine && !req.url.startsWith(self.registration.scope)) { e.respondWith(caches.open(COVERS).then(c => c.match(req.url)).then(hit => hit || fetch(req))); return; }
  if (!req.url.startsWith(self.registration.scope)) return;
  if (/\/fonts\/[\w.-]+\.woff2$/.test(new URL(req.url).pathname)) { e.respondWith(caches.open(LETTERS).then(async c => await c.match(req.url) || fetch(req).then(res => { if (res.ok) c.put(req.url, res.clone()); return res; }))); return; }
  if (["u/", "portfolio/", "legal/"].some(d => new URL(req.url).pathname.startsWith(new URL(d, self.registration.scope).pathname))) return; /* public pages always come fresh, and are never the app's own start page */
  const page = req.mode === "navigate" && !new URL(req.url).pathname.endsWith("/portfolio-frame.html"); /* the editor's canvas is a file, not a page to start from */
  e.respondWith(fetch(req).then(res => keep(page ? "./" : req, res)).catch(async err => {
    const hit = await caches.match(page ? "./" : req);
    if (hit) return hit;
    throw err;
  }));
});
