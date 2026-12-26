/* Only runs inside the Android and iPhone apps. Back button, lock screen, and staying up to date:
   a new version of the site is fetched, put beside the one in use, and switched to. If it doesn't start,
   closing and opening the app goes back to the one before. */
import { listOf, fontsIn, versionOf, libBase, forPhone, isText, LIBS } from "./phone-files.js";
export const SITE = "https://mdnightmusic.github.io/song-pool/";
const cap = window.Capacitor, P = cap.Plugins, android = cap.getPlatform() === "android", ROOT = "NoCloud/ionic_built_snapshots";
const mine = versionOf((document.querySelector('script[type="module"][src*="app.js"]') || {}).outerHTML || "");
document.documentElement.classList.add("is-phone-app");

const get = async (u, tries = 3) => { const r = await fetch(u, { cache: "no-store" }).catch(e => { if (tries < 2) throw e; }); if (!r) { await new Promise(done => setTimeout(done, 1500)); return get(u, tries - 1); } /* one dropped file on a weak signal used to end the whole update */ if (!r.ok) throw new Error("The update didn't download. Try again."); return r; };
/* A font file never changes under the same name, so one that's already in the app isn't downloaded again. */
const have = async f => { if (!f.endsWith(".woff2")) return null; try { const r = await fetch(new URL(f, import.meta.url)), b = await r.clone().blob(); return r.ok && await b.slice(0, 4).text() === "wOF2" ? r : null; } catch (_) { return null; } };
const b64 = blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.split(",")[1]); f.onerror = no; f.readAsDataURL(blob); });
let going = null;
export const update = () => going || (going = (async () => {
  const html = await (await get(SITE + "index.html")).text(), v = versionOf(html); if (!/^[\w.-]{3,20}$/.test(v)) throw new Error("The update looks wrong, so it wasn't used.");
  const sw = await (await get(SITE + "sw.js")).text(); if (!sw.includes(`songpool-v${v}"`)) throw new Error("The update is still going out. Try again in a few minutes.");
  const dir = `${ROOT}/web-${v}`, put = (f, data, text) => P.Filesystem.writeFile({ path: `${dir}/${f}`, data, directory: "LIBRARY", recursive: true, ...(text ? { encoding: "utf8" } : {}) });
  const files = [...new Set([...listOf(sw), ...fontsIn(await (await get(`${SITE}fonts/files.json?v=${v}`)).text())])], got = await Promise.all(files.map(async f => { const r = await have(f) || await get(`${SITE}${f}?v=${v}`); return [f, isText(f) ? forPhone(await r.text()) : await b64(await r.blob()), isText(f)]; })), app = got.find(g => g[0] === "app.js");
  if (!app || !app[1].includes(`"v${v}"`) || !files.includes("phone.js")) throw new Error("The update is still going out. Try again in a few minutes.");
  const base = libBase(await (await get(`${SITE}app.js?v=${v}`)).text()); await Promise.all(LIBS.map(async n => got.push([`lib/firebase-${n}.js`, forPhone(await (await get(`${base}firebase-${n}.js`)).text(), true), true])));
  for (const [f, data, text] of got) await put(f, data, text);
  const { uri } = await P.Filesystem.getUri({ path: dir, directory: "LIBRARY" });
  localStorage.setItem("sp_phone_try", v); await P.WebView.setServerBasePath({ path: decodeURIComponent(uri.replace(/^file:\/\//, "")) }); /* this reloads the app */
})().finally(() => { going = null; }));

/* The new version drew its first screen: keep it, and clear out older ones. */
async function settle() {
  if (localStorage.getItem("sp_phone_try") !== mine) return;
  for (let i = 0; i < 60; i++) { if (document.querySelector("#view, .gate")) break; await new Promise(r => setTimeout(r, 500)); }
  if (!document.querySelector("#view, .gate")) return;
  await P.WebView.persistServerBasePath(); localStorage.removeItem("sp_phone_try");
  const { files } = await P.Filesystem.readdir({ path: ROOT, directory: "LIBRARY" }); for (const f of files) if (f.name !== "web-" + mine) await P.Filesystem.rmdir({ path: `${ROOT}/${f.name}`, directory: "LIBRARY", recursive: true });
}
settle().catch(e => console.warn("phone:", e));

/* Android's back button closes what's open, then goes back, then leaves the app without ending the music. */
if (android) P.App.addListener("backButton", ({ canGoBack }) => {
  const open = [...document.querySelectorAll(".exp, .expbox, #spFull:not([hidden])")].some(e => e.offsetParent || e.getClientRects().length);
  if (open) document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); else if (canGoBack && !/^#\/?(feed)?$/.test(location.hash)) history.back(); else P.App.minimizeApp();
});
/* Android's web view has no lock screen controls of its own. The player already speaks this language, so it's answered here. */
if (android && P.MediaSession) {
  const M = P.MediaSession, quiet = p => Promise.resolve(p).catch(() => {}); let meta = null, state = "none";
  window.MediaMetadata = window.MediaMetadata || class { constructor(m) { Object.assign(this, m); } };
  Object.defineProperty(navigator, "mediaSession", { configurable: true, value: {
    get metadata() { return meta; }, set metadata(m) { meta = m; if (m) quiet(M.setMetadata({ title: m.title, artist: m.artist, album: m.album, artwork: [...(m.artwork || [])].map(a => ({ src: a.src, sizes: a.sizes || "512x512", type: a.type || "image/jpeg" })) })); },
    get playbackState() { return state; }, set playbackState(s) { state = s; quiet(M.setPlaybackState({ playbackState: s })); },
    setActionHandler: (action, fn) => quiet(M.setActionHandler({ action }, fn)), setPositionState: s => quiet(M.setPositionState(s || {})) } });
  const say = e => { if (e.target && e.target.id === "spAudio") { const a = e.target; navigator.mediaSession.playbackState = a.paused ? "paused" : "playing"; if (isFinite(a.duration)) navigator.mediaSession.setPositionState({ duration: a.duration, position: a.currentTime, playbackRate: a.playbackRate }); } };
  for (const n of ["play", "pause", "seeked", "loadedmetadata"]) document.addEventListener(n, say, true);
}
window.songPoolPhone = { site: SITE, update, version: mine };
