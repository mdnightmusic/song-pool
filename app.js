// SONG POOL v12 · sign-in, allowlist, projects, live tracklist with owner approvals,
// team invites, Friends (search + avatars), top-right Profile (avatar/banner/bio/socials), Messages, Notes + comments.
// v9 = profile polish: thin divider under email, real brand-logo social icons,
// live repaint after saving (no refresh), Main link accepts bare domains,
// What's New modal, blue verified tick (admin-granted). v10: Main link
// shows in ONE spot only (profile facts line); admins
// can verify their OWN account; every other user is clickable through to a
// public profile page with a Message button; DM share is a dropdown that can
// send projects OR notes; What's New modal restyled (no thick white border).
// v8 notes fixes + public-note links retained.

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, initializeAuth, indexedDBLocalPersistence, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signInWithCredential,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification,
  sendPasswordResetEmail, updatePassword, updateProfile, signOut, deleteUser, reauthenticateWithCredential, reauthenticateWithPopup, EmailAuthProvider
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, clearIndexedDbPersistence, terminate, waitForPendingWrites, DocumentSnapshot,
  doc, getDoc, getDocs, getDocsFromCache, setDoc as fbSet, updateDoc as fbUpdate, deleteDoc as fbDelete, addDoc as fbAdd, collection, Timestamp,
  query, where, orderBy, limit, startAfter, onSnapshot, serverTimestamp, writeBatch as fbBatch, arrayUnion, arrayRemove, increment, getCountFromServer, FieldPath, deleteField
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getStorage, ref as sref, uploadBytesResumable, getDownloadURL, deleteObject, getBlob
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";
import { firebaseConfig, APP_NAME } from "./firebase-config.js";
import { deck as setupDeck, queues, works, loud } from "./deck.js?v=34.15.0"; /* their songs, in our player */
import * as queued from "./queue.js?v=34.15.0"; /* what plays next */
import { wireDrag } from "./drag.js?v=34.15.0";
import { sleeper, lately } from "./listening.js?v=34.15.0"; /* the sleep timer, and recently played */
import { songIn, shortLinkIn, nameIn, kindOf, embedOf, frameOf, video, plain, setup as setupPlayers } from "./players.js?v=34.15.0"; /* loaded with the app, not with part(): posts draw at once, and a wait here would let the page finish loading before the listeners below are on */

/* v32: offline. Firestore keeps a copy of what you've opened on this device, and holds what you write until
   there's a connection. A save then never "finishes", so nothing may sit waiting on it: these stand in for the
   plain ones, and let go once the write is safely on this device. mustLand is for work that has to be certain. */
let mustLand = 0;
const inPhoneApp = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
/* Links people share must point at the website, also when they're made inside the phone app. */
const siteAddress = () => window.songPoolPhone ? window.songPoolPhone.site : location.origin + location.pathname;
function sent(p) {
  if (mustLand) return p;
  let early = false, off, slow; const go = new Promise(r => { off = () => { early = true; r(); }; if (!navigator.onLine) off(); else { addEventListener("offline", off, { once: true }); slow = setTimeout(off, 9000); } });
  p.catch(e => { if (early) toast("Something you did while offline couldn't be saved: " + errText(e), true); }).finally(() => { removeEventListener("offline", off); clearTimeout(slow); });
  return Promise.race([p, go]);
}
const setDoc = (...a) => sent(fbSet(...a)), updateDoc = (...a) => sent(fbUpdate(...a)), deleteDoc = r => sent(fbDelete(r));
const addDoc = (c, d) => { const r = doc(c); return sent(fbSet(r, d)).then(() => r); };
const writeBatch = d => { const b = fbBatch(d), commit = b.commit.bind(b); b.commit = () => sent(commit()); return b; };
const needNet = () => { if (!navigator.onLine) throw new Error("You're offline. This one needs a connection."); };
/* A time the server hasn't stamped yet reads as about now, not as nothing: a message sent offline stays at the bottom. */
if (DocumentSnapshot && DocumentSnapshot.prototype.data) { const plain = DocumentSnapshot.prototype.data; DocumentSnapshot.prototype.data = function (o) { return plain.call(this, { serverTimestamps: "estimate", ...o }); }; }
const kept = { get: k => { try { return localStorage.getItem(k) || ""; } catch (_) { return ""; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (_) {} } };
const keepOffline = () => kept.get("sp_offline") !== "0";
let off = null; /* offline.js, once it's in */
/* sp_kept says whose copy is on this device. "clear" means wipe it before anything opens it. */
async function openStore(fb) {
  const d = keepOffline() ? initializeFirestore(fb, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }) : getFirestore(fb);
  if (kept.get("sp_kept") === "clear") for (let i = 0; i < 8; i++) { try { await clearIndexedDbPersistence(d); kept.set("sp_kept", ""); break; } catch (_) { await new Promise(r => setTimeout(r, 250)); } } /* another tab may still be closing its copy */
  return d;
}
async function forgetDevice() { kept.set("sp_kept", "clear"); kept.set("sp_bin", ""); try { await (off || await part("offline")).wipe(); } catch (e) { console.warn("offline:", e); } await Promise.race([terminate(db).catch(() => {}), new Promise(r => setTimeout(r, 2000))]); location.reload(); }
async function leaveAccount(b) {
  const done = await Promise.race([waitForPendingWrites(db).then(() => true, () => true), new Promise(r => setTimeout(() => r(false), navigator.onLine ? 4000 : 300))]);
  if (!done && b && !confirmClick(b, "Lose unsent changes?")) return toast("Some of what you wrote hasn't been sent yet. Get back online first, or press again to sign out without it.", true);
  recent().clear(); if (lyricBox) lyricBox.stop(); spLyrHeld.clear(); spLyrWas = null; await signOut(auth);
}
function netBar() { document.body.classList.toggle("is-offline", !navigator.onLine); } /* shows the Offline tag beside the bell */
addEventListener("offline", () => { netBar(); if (access) toast("You're offline. What you write sends when you're back."); }); addEventListener("online", () => { netBar(); if (!user || !access) return; if (oldProfile) ensureProfile(); const bin = kept.get("sp_bin"); if (bin) { kept.set("sp_bin", ""); deleteStoredPaths(JSON.parse(bin)).catch(() => {}); } });
let oldProfile = false; /* my profile came from this device's copy: ask again when there's a connection */

/* ---------- helpers ---------- */
/* Loads one of the separate feature files, with the same ?v= as this file so the two always match. */
const VERSION = new URL(import.meta.url).search;
/* A piece of the app, loaded when it's needed. One failed download (a bad moment, or an update going out) gets a second try. */
const part = name => import(`./${name}.js${VERSION}`).catch(() => new Promise(r => setTimeout(r, 1500)).then(() => import(`./${name}.js${VERSION}&again`)));
const $ = (sel, rootEl = document) => rootEl.querySelector(sel);
/* The song finder's address (songs/). Empty: songs from Apple's catalogue play in Apple's own player. */
const FINDER = "https://songs.mdnightmusic.workers.dev";
const LYRICS = "https://lyrics.mdnightmusic.workers.dev";
/* Songs from YouTube, Spotify, Apple Music and SoundCloud, in posts and chats. */
const players = setupPlayers({ esc: s => esc(s), ico: n => ico(n), say: t => toast(t, true), keep: (e, title) => keepBtn(keepLink(e, title), true), at: src => spState.src !== src ? "" : spAu().paused ? "now" : "on", home: e => homeOf(e),
  play: (e, b) => { const c = b.closest("[data-post]"), p = c && postRefs.get(c.dataset.post); if (p) learn("open", p); spPress(b, e); } });
/* Stops whatever Song Pool itself is playing. */
function quietOurs() { document.querySelectorAll("audio,video").forEach(a => { if (!a.paused && !a.srcObject && !a.muted) a.pause(); }); if (theirs) theirs.pause(); if ($("#spAudio")) paintSpBar(); }
/* A voice note or a video starting pauses another service's song. Our own songs never play at the same time as one: spLoadItem sees to that. */
document.addEventListener("play", ev => { if (!ev.target.muted && !ev.target.srcObject && ev.target.id !== "spAudio" && theirs) theirs.pause(); }, true);
/* Pictures that don't load, and links inside things you can press. Done here so the page's HTML never carries code:
   the policy in index.html refuses any that does. */
document.addEventListener("error", e => {
  const i = e.target; if (!i || i.tagName !== "IMG") return;
  if (i.dataset.ini !== undefined) i.parentNode.textContent = i.dataset.ini;
  else if (i.dataset.bad) { const n = document.createElement("span"); n.className = i.dataset.bad; n.setAttribute("aria-hidden", "true"); n.textContent = "♪"; i.replaceWith(n); }
  else if (i.dataset.bad === "") i.remove();
}, true);
document.addEventListener("click", e => {
  const t = e.target.closest && e.target.closest("[data-alone],[data-go]"); if (!t) return;
  if (t.dataset.go) location.hash = t.dataset.go; else e.stopPropagation();
}, true);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const root = $("#app");
document.title = APP_NAME;
const AVG = 159; // 2:39 avg track, for length estimates (from original tracker)
const STATUSES = ['Not made','Being made','Not uploaded','Demo: needs mix/master','Mixed','Mastered'];

let toastTimer;
function toast(msg, bad = false) {
  const t = $("#toast"); t.textContent = msg; t.className = "show" + (bad ? " bad" : "");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = ""), 4200);
}
/* v30.8.13: toast WITH an Undo button — message + button show together for
   ~5s, then both vanish. opts.onUndo runs on click; opts.ms overrides the
   lifetime (default 5000). Any plain toast() call clears a pending Undo. */
function toastUndo(msg, opts = {}) {
  const t = $("#toast"); if (!t) return;
  const ms = Math.max(1500, Number(opts.ms) || 5000);
  t.textContent = "";
  const label = document.createElement("span"); label.textContent = msg;
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "toast-undo"; btn.textContent = "Undo";
  const hide = () => { clearTimeout(toastTimer); t.className = ""; t.innerHTML = ""; };
  btn.onclick = () => { hide(); try { opts.onUndo && opts.onUndo(); } catch (_) {} };
  t.append(label, btn);
  t.className = "show" + (opts.bad ? " bad" : "");
  clearTimeout(toastTimer); toastTimer = setTimeout(hide, ms);
}
/* v31.1.0: one drawn icon set in place of emoji, so they match on every phone. */
const ICONS = { tag: "M3 12.500V4a1 1 0 0 1 1-1h8.500L21 11.500 12.500 20zM7.500 7.500h.01", grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z", call: "M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z", cam: "M3 7a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM16 10l5-3v10l-5-3",
  heart: "M12 20.5S3.5 15.6 3.5 9.4A4.7 4.7 0 0 1 12 6.6a4.7 4.7 0 0 1 8.5 2.8c0 6.2-8.5 11.1-8.5 11.1z",
  up: "M12 19V5.5M6 11.5l6-6 6 6", comment: "M20.5 11.6a8 8 0 0 1-11.8 7L4 20l1.4-4.6a8 8 0 1 1 15.1-3.8z",
  reshare: "M17 3l3.5 3.5L17 10M3.5 12V9.5a3 3 0 0 1 3-3h14M7 21l-3.5-3.5L7 14M20.5 12v2.5a3 3 0 0 1-3 3h-14",
  home: "M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19zM9.5 20.5v-6h5v6",
  disc: "M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0M9.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0",
  people: "M5.5 8a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .8 3.2 2.5 3.6 5.2",
  user: "M8 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M4.5 20.5c.8-4 3.7-6 7.5-6s6.7 2 7.5 6",
  note: "M6 3.5h8.5L19 8v12.5H6zM14.5 3.5V8H19M9 12.5h6.5M9 16.5h4.5",
  music: "M4 18a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0M15 16a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0M9 18V6l11-2.5V16",
  pin: "M12 16.5V21M8 3.5h8M9 3.5v6L6.5 13v3.5h11V13L15 9.5v-6",
  globe: "M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0M3.5 12h17M12 3.5c4.5 5 4.5 12 0 17M12 3.5c-4.5 5-4.5 12 0 17",
  lock: "M6 10.5h12v10H6zM8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5",
  edit: "M4 20l1-4.5L16 4.5 19.5 8l-11 11z",
  image: "M4 4.5h16v15H4zM4 16l4.5-4.5 4 4 2.5-2.5 5 4.5M15.5 8.5h.01",
  clip: "M20 11.5l-8 8a5 5 0 0 1-7-7L13.500 4a3.300 3.300 0 0 1 4.700 4.700L9.800 17a1.700 1.700 0 0 1-2.400-2.400L15 7",
  bell: "M6 9a6 6 0 1 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9M10 20a2.2 2.2 0 0 0 4 0",
  belloff: "M8 4.600A6 6 0 0 1 18 9c0 6 2.500 7 2.500 7h-9M6.200 8C6 15 3.500 16 3.500 16H14M10 20a2.200 2.200 0 0 0 4 0M4 3l16 18",
  back: "M15 5l-7 7 7 7",
  search: "M4.500 10.750a6.250 6.250 0 1 0 12.500 0a6.250 6.250 0 1 0 -12.500 0M15.500 15.500L20 20",
  down: "M6 9.5l6 6 6-6",
  check: "M5 12.5l4.500 4.500L19 7.500",
  share: "M12 15V4M8 7.5l4-4 4 4M5 12.5V20h14v-7.5",
  place: "M12 21s7-6.200 7-11.500a7 7 0 0 0-14 0C5 14.800 12 21 12 21zM9.5 9.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0",
  sliders: "M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M6 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
  shield: "M12 3.500l7.500 3V12c0 4.500-3 7.500-7.500 9-4.500-1.500-7.500-4.500-7.500-9V6.500z",
  spark: "M12 3.500l2 6.500 6.500 2-6.500 2-2 6.500-2-6.500-6.500-2 6.500-2z",
  studio: "M5 5v14M10 8.500v7M14.500 3.500v17M19 9.500v5", getapp: "M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14",
  library: "M4.5 4v16M9 4v16M13.5 4.500l5.500 15", plus: "M12 5v14M5 12h14", list: "M4 6.500h11M4 12h11M4 17.500h6M18.500 17.500V7l2.500 1.500M13.500 17.500a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0 -5 0", grip: "M5 9h14M5 15h14",
  play: "M8 5.5v13l11-6.5z", pause: "M7 5h3.6v14H7zM13.4 5H17v14h-3.6z", open: "M14 4.5h5.5V10M19.5 4.5L11 13M17.5 14v5.5h-13v-13H10",
  out: "M14 4.500H5.500v15H14M10 12h10.500M17 8.500l3.500 3.500-3.500 3.500",
  mail: "M3.500 5.500h17v13h-17zM4 6.500l8 6.500 8-6.500",
  at: "M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M16 8v5a2.500 2.500 0 0 0 4.500 1.500V12a8.500 8.500 0 1 0-3.500 6.900",
  useradd: "M5 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M2 20.500c.8-4 3.500-6 7-6s6.200 2 7 6M19 8v6M16 11h6",
  usercheck: "M5 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M2 20.500c.8-4 3.500-6 7-6s6.200 2 7 6M16 11l2.200 2.200L22.500 9"
};
function ico(name, on) { return `<svg class="ic ic-${name}${on ? " ic-on" : ""}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`; }
/* v31.1.0: keeps a copy of the app itself so it opens straight away from the home screen. Your data is never stored by it. */
if ("serviceWorker" in navigator && !inPhoneApp && (location.protocol === "https:" || /[?&]sw\b/.test(location.search))) window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
(inPhoneApp ? part("phone").catch(e => console.warn("phone:", e)) : Promise.resolve()).then(() => part("updates")).catch(() => {}); /* offers a refresh when a newer version goes live while this one is open */
part("scroll-hint").catch(() => {}); /* arrows where a table runs off the side, since scroll bars are hidden */
function brand() {
  const [first, ...rest] = APP_NAME.split(" ");
  return rest.length ? `${esc(first)}<span>${esc(rest.join(" "))}</span>` : esc(APP_NAME);
}
async function run(btn, fn) {
  /* v31: failures inside a button action are shown to the user instead of
     vanishing, icons inside the button survive, and a two-tap "Sure?" label
     stays up long enough to be read. */
  const label = btn.textContent; btn.disabled = true; btn.dataset.busy = "1";
  try { await fn(); }
  catch (e) { console.error(e); toast(errText(e), true); }
  finally { delete btn.dataset.busy; if (btn.isConnected) { btn.disabled = false; if (!btn.dataset.arm && btn.textContent !== label) btn.textContent = label; } }
}
/* v31: realtime repaints wait until the mouse button or finger is up.
   Leaving a text field can save it, the save triggers a repaint, and a
   repaint between press and release swaps the button out so the click is
   lost. Jobs are keyed, so a burst of snapshots repaints once. */
let pressDown = false;
const pressJobs = new Map();
function afterPress(key, fn) { if (!pressDown) return fn(); pressJobs.set(key, fn); }
function flushPress() {
  pressDown = false;
  if (pressJobs.size) setTimeout(() => {
    if (pressDown) return;
    const jobs = [...pressJobs.values()]; pressJobs.clear();
    jobs.forEach(j => { try { j(); } catch (e) { console.error(e); } });
  }, 60);
}
window.addEventListener("pointerdown", () => { pressDown = true; }, true);
["pointerup", "pointercancel", "blur"].forEach(t => window.addEventListener(t, flushPress, true));
/* Like innerHTML =, for lists that update by themselves: it only touches what changed. A tap that's half way through still lands,
   an open menu stays open, what you're typing stays, and pictures don't flash. Rows that can move or go need a data-key.
   Hook things up afterwards with onclick = (not addEventListener), because the same button can come round again. */
function repaint(el, html) { const t = document.createElement("template"); t.innerHTML = html; patchKids(el, t.content); }
function patchKids(el, next) {
  const key = n => (n.nodeType === 1 && n.dataset.key) || "", want = [...next.childNodes], keep = new Set(want.map(key));
  for (const k of [...el.childNodes]) if (key(k) && !keep.has(key(k))) k.remove();
  const had = new Map([...el.children].filter(key).map(k => [key(k), k]));
  let at = el.firstChild;
  for (const n of want) {
    const same = key(n) ? had.get(key(n)) : at && !key(at) && at.nodeName === n.nodeName ? at : null;
    if (!same) { el.insertBefore(n, at); continue; }
    if (same === at) at = at.nextSibling; else el.insertBefore(same, at);
    patchNode(same, n);
  }
  while (at) { const gone = at; at = at.nextSibling; gone.remove(); }
}
function patchNode(a, b) {
  if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  if (a.dataset.arm) return; /* it's asking "Sure?" */
  if (a.dataset.busy) return a.replaceWith(b); /* what it was doing is done, or will finish on its own */
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && !/^(open|data-up|data-side)$/.test(name) && !(name === "style" && a.className === "post-menu")) a.removeAttribute(name); /* an open menu stays where it was put */
  patchKids(a, b);
  const pick = a.nodeName === "SELECT" && a !== document.activeElement && b.querySelector("option[selected]"); if (pick) a.value = pick.value; /* one you picked yourself is left alone */
}
/* v31: Storage rules compare the folder name with your exact sign-in email,
   so the email must not be altered beyond characters a path cannot hold. */
const myPathSeg = () => String(email || "user").replace(/[\/#?\[\]*]/g, "_");
function confirmClick(btn, label = "Sure?") {
  /* v30: the two-tap "Sure?" arm is itself a settings toggle — users who
     switched confirmDeletes OFF get instant deletes. */
  if (typeof confirmArmed === "function" && !confirmArmed()) return true;
  const back = () => { clearTimeout(btn.armTimer); if (!btn.dataset.arm) return; delete btn.dataset.arm; btn.textContent = btn.armLabel; };
  if (btn.dataset.arm) { back(); return true; }
  btn.dataset.arm = "1"; btn.armLabel = btn.textContent; btn.textContent = label; btn.armTimer = setTimeout(back, 3000);
  return false;
}
const AUTH_MSG = {
  "auth/invalid-credential": "Wrong email or password. (If you normally use Google, use the Google button.)",
  "auth/wrong-password": "Wrong email or password.", "auth/user-not-found": "Wrong email or password.",
  "auth/invalid-email": "That email address doesn't look right.",
  "auth/email-already-in-use": "That email already has an account. Try signing in instead.",
  "auth/weak-password": "That password is too easy to guess. Try a longer one.",
  "auth/too-many-requests": "Too many tries. Wait a few minutes and try again.",
  "auth/popup-closed-by-user": "The Google window was closed before finishing.",
  "auth/cancelled-popup-request": "The Google window was closed before finishing.",
  "auth/network-request-failed": "Network problem. Check your connection.",
  "auth/user-disabled": "This account has been disabled.",
  "auth/unauthorized-domain": "This site's address isn't added in Firebase yet (Authentication → Settings → Authorized domains)."
};
const authErr = e => AUTH_MSG[e.code] || e.message || "Something went wrong.";
const errText = e => e && e.code === "permission-denied"
  ? "You don't have permission to do that." + (access === "admin" ? " If this should work, check that the latest firestore.rules is published in Firebase." : "")
  : (e && e.message) || String(e);
const secs = v => { v = String(v || "").trim(); if (!v) return null; const m = v.match(/^(\d+):(\d{1,2})$/); if (m) return +m[1]*60 + +m[2]; const n = parseFloat(v); return isNaN(n) ? null : Math.round(n*60); };
const fmt = s => { s = Math.round(s); return Math.floor(s/60) + ":" + String(s%60).padStart(2,"0"); };
const initials = s => (String(s || "").trim() || "?").split(/\s+/).slice(0, 2).map(w => [...w][0]).join("").toUpperCase();
const tsOf = d => d && d.createdAt && d.createdAt.toMillis ? d.createdAt.toMillis() : (d && d._t) || (d && d.updatedAt && d.updatedAt.toMillis ? d.updatedAt.toMillis() : 0);
/* v30.9.23: Ember — the site's built-in AI account (@songpoolai). Every
   account is automatically friends with Ember from signup (ensureEmberFriend
   on sign-in); existing users are backfilled by a one-off run as Ember. */
/* v31.7.0: everyone is known by an id. New people get a private one, "u-" and random letters, made when
   they're approved and kept on their allowlist entry. People from before that go by their email until
   they're moved over. The variable `email` is MY id; `mail` is my real address, used only for signing in
   and for my own allowlist entry. A handle can't hold a "-" or an "@", so the three never look alike. */
const isPid = v => /^u-[a-z0-9]{4,24}$/.test(String(v || ""));
const isPersonId = v => isPid(v) || /^[^@\s]+@[^@\s]+$/.test(String(v || ""));
const newPid = () => "u-" + [...crypto.getRandomValues(new Uint8Array(20))].map(n => "abcdefghijkmnpqrstuvwxyz23456789"[n % 32]).join("");
/* What to call someone whose profile hasn't loaded: the start of an old-style id, or nothing. */
const nameBit = v => isPid(v) ? "" : String(v || "").split("@")[0];
let mail = "";
let EMBER_EMAIL = "testwebdesigner2026@gmail.com"; /* becomes "u-ember" once she's moved over */
/* v30.9.23: ms from ANY stored createdAt shape. Firestore hands back a
   Timestamp, but posts created outside the app (the Ember quick posts) were
   saved with a plain epoch-millis number or a {seconds} plain object — the
   old guard read none of those and the card's time came out blank. */
const tsMsAny = v => {
  if (!v) return 0;
  if (typeof v === "number") return isFinite(v) && v > 0 ? (v < 1e11 ? Math.round(v * 1000) : v) : 0; /* a small one is in seconds */
  if (typeof v === "string") return /^\d+(\.\d+)?$/.test(v.trim()) ? tsMsAny(Number(v.trim())) : Math.max(0, Date.parse(v.trim()) || 0);
  if (v instanceof Date) return v.getTime() || 0;
  if (typeof v.toMillis === "function") { try { return v.toMillis() || 0; } catch (_) { return 0; } }
  if (typeof v.toDate === "function") { try { const d = v.toDate(); return d ? d.getTime() || 0 : 0; } catch (_) { return 0; } }
  if (typeof v.seconds === "number") return v.seconds * 1000 + Math.floor((Number(v.nanoseconds) || 0) / 1e6);
  if (typeof v._seconds === "number") return v._seconds * 1000 + Math.floor((Number(v._nanoseconds) || 0) / 1e6);
  return 0;
};
const postCreatedMs = p => tsMsAny(p && p.createdAt) || (p && Number(p._t)) || tsMsAny(p && p.updatedAt) || 0;
/* v30.9.28: a post card's time. Uses the full createdAt chain, so even a
   post stamped only via _t/updatedAt (or the old number/{seconds} shapes)
   shows its time to EVERY viewer instead of going blank. */
const postWhen = p => fmtWhen(postCreatedMs(p) || (p && p.createdAt));
const safeUrl = u => { const s = String(u || "").trim(); return /^https?:\/\//i.test(s) || s.startsWith("data:image/") ? s : ""; };

/* v30.9: banner framing — focal point + zoom, stored as bannerCrop
   {x, y (0..100 focal %), z (>=1 zoom)} on the profile doc and applied
   everywhere the banner shows, so adjusting it needs no re-upload.
   Old/foreign shapes normalise to centre-cover. */
function bannerCropOf(p) {
  const c = (p && p.bannerCrop && typeof p.bannerCrop === "object") ? p.bannerCrop : {};
  const num = v => { const n = Number(v); return isFinite(n) ? n : NaN; };
  let x = num(c.x), y = num(c.y), z = num(c.z);
  if (!isFinite(x)) x = 50; if (!isFinite(y)) y = 50; if (!isFinite(z)) z = 1;
  return { x: Math.max(0, Math.min(100, x)), y: Math.max(0, Math.min(100, y)), z: Math.max(1, Math.min(3, z)) };
}
/* No banner of their own: their picture, blurred, stands in for one. */
const bannerImgHTML = (url, c) => url ? `<img class="pf-banner-img" src="${esc(url)}" alt="" referrerpolicy="no-referrer"${c ? ` style="${bannerCropCSS(c)}"` : ""}>` : "";
const bannerCropCSS = c => `object-position:${c.x}% ${c.y}%;transform:scale(${c.z});transform-origin:${c.x}% ${c.y}%`;
const bannerClass = (url, pic) => "pf-banner" + (url ? "" : pic ? " from-pic" : " is-plain");
function bannerHTML(p, id) {
  const url = p && safeUrl(p.bannerURL), pic = p && safeUrl(p.photoURL);
  return `<div class="${bannerClass(url, pic)}"${id ? ` id="${id}"` : ""}>${bannerImgHTML(url || pic, url ? bannerCropOf(p) : null)}</div>`;
}
/* The top of a profile. Edit profile draws the very same thing, so what you line up there is what people see. */
function profileTopHTML(p, name, em, id) {
  return `<div class="pf-top">${bannerHTML(p, id)}${profileHeadHTML(p, name, em)}</div>`;
}
const profileHeadHTML = (p, name, em) => `<div class="pf-head">${avatarHTML(p, name, "lg")}<div class="pf-meta">${profileNameHTML(p, name, em)}</div></div>`;
function profileNameHTML(p, name, em) {
  return `<span class="pf-nameblock"><b>${nameTickHTML(p, name)}</b><span class="pf-email"><span>${esc(headSubline(em, p))}</span>${tagBadgeHTML(p, em)}${gameTagHTML(p, true)}</span></span>${socialsHTML(p)}`;
}
/* The level somebody's reached in Studio's Game Mode, and on their profile the badges they show. */
const gameOn = () => true, GAME_BADGES = { first: ["First Hit", '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="3"/>'], locked: ["Locked In", '<rect x="5.500" y="10.500" width="13" height="9.500" rx="2.500"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"/>'], ear: ["Gold Ear", '<path d="M7 9.500a5.200 5.200 0 0 1 10.400 0c0 4-3.900 4.500-3.900 7.800a3 3 0 0 1-5.600 1.500"/>'], beat: ["Beat Architect", '<path d="M6 20v-6M12 20V9M18 20V4"/>'], top: ["Top 10 Weekly", '<path d="M7.500 4.500h9v5a4.500 4.500 0 0 1-9 0zM12 14v5.500M8.500 19.500h7"/>'] };
function gameTagHTML(p, full) {
  const g = p && p.game, n = g && Number.isInteger(g.level) && g.level > 0 && g.level <= 1000 ? g.level : 0; if (!n || !gameOn()) return ""; const l = (Array.isArray(g.badges) ? g.badges : []).filter(b => Object.hasOwn(GAME_BADGES, b)).slice(0, 3);
  return `<span class="gtag"><span title="Level ${n} in Studio's Game Mode">LV ${n}</span>${full ? l.map(b => `<i role="img" aria-label="${GAME_BADGES[b][0]}" title="${GAME_BADGES[b][0]}"><svg viewBox="0 0 24 24" aria-hidden="true">${GAME_BADGES[b][1]}</svg></i>`).join("") : ""}</span>`;
}
/* A long name wraps, but never leaves the tick alone on a line. */
function nameTickHTML(p, name) {
  const at = name.lastIndexOf(" ") + 1, last = name.slice(at);
  return p.verified !== true || last.length > 16 ? esc(name) + verifiedTick(p) : `${esc(name.slice(0, at))}<span class="keep">${esc(last)}${verifiedTick(p)}</span>`;
}
function profileFactsHTML(p) {
  const facts = (p.location ? `<span class="pf-fact">${ico("place")}<span>${esc(p.location)}</span></span>` : "") + mainLinkHTML(p);
  return (p.bio ? `<div class="pf-bio">${esc(String(p.bio).replace(/\n{3,}/g, "\n\n"))}</div>` : "") + (facts ? `<div class="pf-facts">${facts}</div>` : "");
}
const followLineHTML = () => `<div class="pf-followline"><button type="button" class="link" id="fcFollowers">Followers</button><button type="button" class="link" id="fcFollowing">Following</button><span id="fcFriends">Friends</span></div>`;
/* The colour an avatar wears. accent "" = none. accent with pfaccentfollow false = picked by hand. Otherwise it matches
   that person's own app accent, on everybody's screen. It fills the circle behind initials, and rings a picture. */
const avatarPick = pr => !pr || !isHex6(pr.accent) ? "none" : pr.pfaccentfollow === false ? pr.accent.toLowerCase() : "match";
const isMe = pr => !!pr && (pr === myProfile || pr._mine === true || (!!email && pr.email === email));
function avatarColour(pr) {
  const pick = avatarPick(pr);
  return pick === "none" ? "" : pick !== "match" ? pick : readableAccent((isMe(pr) ? myAppAccent() : isHex6(pr.appAccent) ? pr.appAccent : "#c8ff16").toLowerCase());
}
const avatarPaint = pr => { const c = avatarColour(pr); return c && `--av:${c};--avink:${brightness(c) > .18 ? "#0a0a0b" : "#fff"}`; };
function avatarHTML(pr, label, cls = "") {
  const url = pr && safeUrl(pr.photoURL), ini = esc(initials(label));
  return `<span class="pf-avatar${pr && pr.accent === "" ? " pf-av-none" : ""} ${esc(cls)}"${isMe(pr) ? ' data-myav="1"' : ""} style="${avatarPaint(pr)}" aria-hidden="true">${url ? `<img src="${esc(url)}" alt="" referrerpolicy="no-referrer" data-ini="${ini}">` : ini}</span>`;
}
function avatarFor(em, profiles = {}, cls = "") {
  const pr = profOf(em, profiles);
  const label = (pr && pr.displayName) || (dmKey(em) === dmKey(email) ? myName : "") || nameBit(em) || "Someone";
  return avatarHTML(pr, label, cls);
}
/* v30.9.25: rows under a name now show the @handle, never the email —
   addresses are only for finding people to add as friends. */
function subLabel(em, profiles = {}) {
  return handleOf(em, profiles) || "";
}
/* v30.9.18: profile TAG — stored on the user doc ('AI' | 'ADMIN' | 'MEMBER'),
   set only by admins (Admin > Ban panel). Falls back to allowlist access for
   the signed-in user themselves when no tag is stored (old docs stay fine). */
function tagTextOf(pr, em) {
  if (em && dmKey(em) === EMBER_EMAIL) return "AI"; /* always, whatever is stored */
  const t = pr && typeof pr.tag === "string" ? pr.tag.trim().toUpperCase() : "";
  if (t === "AI" || t === "ADMIN" || t === "MEMBER") return t;
  /* v30.9.19: no stored tag — fall back to the allowlist role so admins read ADMIN
     on other people's screens too (previously only the signed-in admin themself
     saw ADMIN; everyone else got the plain-member fallback). aiRoles (Ember etc.)
     still win via the stored tag above; an explicit MEMBER tag stays MEMBER. */
  const key = String(em || (pr && pr.email) || "").toLowerCase();
  if (pr && pr.admin === true) return "ADMIN"; /* only a real admin's profile can say so: the rules check */
  if (key && typeof allowlistRoles !== "undefined" && allowlistRoles[key] === "admin") return "ADMIN";
  if (em && dmKey(em) === dmKey(email) && access === "admin") return "ADMIN";
  return "MEMBER";
}
/* Next to an AI's name wherever it speaks: posts, comments, chats and lists of people. */
const aiChip = (pr, em) => tagTextOf(pr, em) === "AI" ? '<span class="badge ai by-name" title="An AI, not a person">AI</span>' : "";
function tagBadgeHTML(pr, em) {
  const t = tagTextOf(pr, em), chip = (cls, word) => `<span class="badge ${cls}">${word}</span>`;
  /* `owner` can only ever be true on the site owner's own profile: the rules refuse it anywhere else. */
  return pr && pr.owner === true ? chip("siteowner", "OWNER") : t === "AI" ? chip("ai", "AI") : t === "ADMIN" ? chip("admin", "ADMIN") : "";
}
/* v30.8 Batch 1 + v30.9.25: what shows under a display name on profile heads is
   ALWAYS the @handle now — never the email. The old "Show email under my name"
   toggle (sprefs.showEmailLine) was removed in v30.8; the last email fallback
   goes away in v30.9.25 (a handleless legacy doc now reads as a plain name
   word, never the raw address). Emails stay private — used only to find
   people by @handle to add as friends. */
function headSubline(em, pr) {
  const h = storedHandle(pr) ? "@" + storedHandle(pr) : handleOf(em, pr ? { [em]: pr } : {});
  return h || nameBit(em);
}
/* v30.8 Batch 1: self-DM is blocked entirely. A thread with yourself can
   never be created or opened (the mobile self-thread bug), and the composer
   never suggests you. Guards live on every entry point below. */
const isSelfDm = em => !!(em && String(em).toLowerCase() === String(email || "").toLowerCase());
/* v30.8.12 Messages tidy-up helpers:
   - Deleted conversations are hidden per-user in localStorage (and the
     thread doc itself is deleted when the published rules allow it), so
     "Delete conversation" works for the old self-thread immediately.
     A newer message from that person (updatedAt after the hide time)
     resurrects the thread, like other messengers.
   - profOf/dmTitle resolve a person CASE-INSENSITIVELY and fall back to
     their @handle (never a raw email) for DM titles. */
const dmKey = em => String(em || "").toLowerCase();
function dmHiddenMap() {
  try { return JSON.parse(localStorage.getItem(`sp_dmhidden_${email || "anon"}`) || "{}") || {}; } catch (_) { return {}; }
}
function dmHiddenAt(other) { return Number(dmHiddenMap()[dmKey(other)]) || 0; }
function dmUpdatedMs(t) {
  const u = t && t.updatedAt;
  return u && u.toMillis ? u.toMillis() : (u && u.seconds ? u.seconds * 1000 : 0);
}
function dmIsHidden(other, t) { const hid = dmHiddenAt(other); return !!hid && dmUpdatedMs(t) <= hid; }
/* v30.8.13: is this thread unread FOR ME? Mirrors recountDmBadge exactly
   (same stamp rule, self/hidden excluded) so the row outline and the
   (N UNREAD) header can never disagree. The open chat counts as read. */
function dmThreadUnread(other, t) {
  if (!other || isSelfDm(other) || dmIsHidden(other, t)) return false;
  const updated = dmUpdatedMs(t);
  if (!updated) return false;
  const seen = Number(dmReadSeen()[dmKey(other)]) || 0;
  const base = String(location.hash || "").split("?")[0];
  const onThisChat = !document.hidden && (base.startsWith("#/messages/" + encodeURIComponent(other)) || base.startsWith("#/messages/" + other)); /* open in a tab nobody's looking at isn't read */
  return updated > seen && !onThisChat;
}
function hideDm(other) {
  if (!other) return;
  try { const m = dmHiddenMap(); m[dmKey(other)] = Date.now(); localStorage.setItem(`sp_dmhidden_${email || "anon"}`, JSON.stringify(m)); } catch (_) {}
}
function unhideDm(other) {
  if (!other) return;
  try { const m = dmHiddenMap(); delete m[dmKey(other)]; localStorage.setItem(`sp_dmhidden_${email || "anon"}`, JSON.stringify(m)); } catch (_) {}
}
function profOf(em, profiles = {}) {
  const k = dmKey(em);
  const pr = (profiles && (profiles[em] || profiles[k])) || null;
  if (pr) return pr;
  return k && k === dmKey(email) ? (myProfile || null) : null;
}
function dmTitle(em, profiles = {}) {
  const pr = profOf(em, profiles);
  return (pr && pr.displayName) || handleOf(em, profiles) || "Someone";
}
/* Resolve a typed @handle (or pasted email, legacy) to a profile email
   using the loaded directory. Returns "" when nobody matches. */
async function personTyped(raw) { /* a handle, or an id picked from a list */
  const t = String(raw || "").trim().toLowerCase(); return !t ? "" : isPersonId(t) && !t.startsWith("@") ? t : await findHandleOwner(normHandle(t)) || "";
}
function emailForHandle(raw, profiles = {}) {
  const q = String(raw || "").trim().toLowerCase().replace(/^@/, "");
  if (!q) return "";
  /* v30.8.15: a pasted email no longer resolves — lookups are @handle
     only (DM composer, invites). Legacy #/messages/<email> deep links
     still work because they carry the email as the route param directly,
     they never pass through here. */
  if (/^\S+@\S+\.\S+$/.test(q)) return "";
  for (const [em, u] of Object.entries(profiles || {})) {
    const h = normHandle((u && u.handle) || "");
    if (h && h === q) return String(u.email || em).toLowerCase();
    const eff = effectiveHandle(u, em);
    if (eff && eff === q) return String(u.email || em).toLowerCase();
  }
  return "";
}
/* Main link: accept a full URL or a bare domain ("instagram.com/@you").
   v8 only rendered values starting with https://, so bare domains typed into
   the box silently never showed on the profile page. */
const linkHref = u => {
  const s = String(u || "").trim(); if (!s) return "";
  if (/^https?:\/\//i.test(s)) return safeUrl(s);
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s)) return "https://" + s;
  return "";
};
/* ---------- v9: socials (handles -> real brand-logo links) ---------- */
/* Inline SVG brand marks (simple-icons style paths, currentColor fill).
   No external requests — the logos always render, even offline. */
const SOCIAL_SVG = {
  instagram: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 2.2c3.2 0 3.6 0 4.9.07 1.2.05 1.8.25 2.2.41.6.23 1 .5 1.4.9.4.4.7.8.9 1.4.16.4.36 1 .41 2.2.06 1.3.07 1.7.07 4.9s0 3.6-.07 4.9c-.05 1.2-.25 1.8-.41 2.2-.23.6-.5 1-.9 1.4-.4.4-.8.7-1.4.9-.4.16-1 .36-2.2.4-1.3.07-1.7.07-4.9.07s-3.6 0-4.9-.07c-1.2-.05-1.8-.25-2.2-.41-.6-.23-1-.5-1.4-.9-.4-.4-.7-.8-.9-1.4-.16-.4-.36-1-.41-2.2C2.2 15.6 2.2 15.2 2.2 12s0-3.6.07-4.9c.05-1.2.25-1.8.41-2.2.23-.6.5-1 .9-1.4.4-.4.8-.7 1.4-.9.4-.16 1-.36 2.2-.41C8.4 2.2 8.8 2.2 12 2.2M12 0C8.7 0 8.3 0 7.1.06 5.9.12 5.1.31 4.3.6c-.8.3-1.4.7-2.1 1.3C1.5 2.6 1.1 3.2.8 4 .5 4.8.3 5.6.24 6.9 0 8.1 0 8.5 0 12s0 3.9.06 5.1c.06 1.2.25 2 .55 2.8.3.8.7 1.4 1.3 2.1.7.7 1.3 1.1 2.1 1.4.8.3 1.6.5 2.8.55C8.3 24 8.7 24 12 24s3.7 0 4.9-.06c1.2-.06 2-.25 2.8-.55.8-.3 1.4-.7 2.1-1.4.6-.7 1-1.3 1.3-2.1.3-.8.5-1.6.55-2.8C24 15.9 24 15.5 24 12s0-3.9-.06-5.1c-.06-1.2-.25-2-.55-2.8-.3-.8-.7-1.4-1.3-2.1-.7-.7-1.3-1.1-2.1-1.4-.8-.3-1.6-.5-2.8-.55C15.7 0 15.3 0 12 0zm0 5.9A6.1 6.1 0 1 0 18.1 12 6.1 6.1 0 0 0 12 5.9zm0 10.1A4 4 0 1 1 16 12a4 4 0 0 1-4 4zm7.8-10.4a1.4 1.4 0 1 1-1.4-1.4 1.4 1.4 0 0 1 1.4 1.4z"/></svg>',
  tiktok: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M19.6 5.8a4.8 4.8 0 0 1-3.5-4.6H12.6v13.9a2.9 2.9 0 1 1-2-2.7V8.9a6.3 6.3 0 1 0 5.5 6.3V8.6a8.3 8.3 0 0 0 4.7 1.4V6.5c-.4 0-.8-.2-1.2-.7z"/></svg>',
  twitter: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M18.9 1.15h3.68l-8.04 9.19L24 22.85h-7.4l-5.8-7.58-6.64 7.58H.47l8.6-9.83L0 1.15h7.6l5.24 6.93zm-1.29 19.5h2.04L6.48 3.24H4.3z"/></svg>',
  youtube: '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.3 31.3 0 0 0 0 12a31.3 31.3 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31.3 31.3 0 0 0 24 12a31.3 31.3 0 0 0-.5-5.8zM9.6 15.6V8.4L15.8 12z"/></svg>',
  soundcloud: '<svg class="wide" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M1 12.600v3.200M3.500 10.500v6.600M6 11v6.200M8.500 8v9.300" fill="none" stroke="currentColor" stroke-width="1.500" stroke-linecap="round"/><path d="M11 7.300c.9-.5 1.900-.8 3-.8 3 0 5.500 2.200 5.800 5.100.3-.1.6-.1.9-.1a3.200 3.200 0 0 1 0 6.400H11z"/></svg>',
  spotify: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24zm5.5 17.3a.75.75 0 0 1-1 .25c-2.8-1.7-6.3-2.1-10.4-1.2a.75.75 0 0 1-.3-1.5c4.5-1 8.3-.5 11.4 1.4.4.2.5.7.3 1zm1.5-3.3a.94.94 0 0 1-1.3.3c-3.2-2-8-2.5-11.7-1.4a.94.94 0 0 1-.5-1.8c4.2-1.3 9.5-.7 13.2 1.6.4.3.5.9.3 1.3zm.2-3.4C15.3 8.3 8.8 7.9 5 9.1a1.1 1.1 0 0 1-.6-2.1c4.4-1.4 11.7-.9 16.4 1.9a1.1 1.1 0 0 1-1.6 1.7z"/></svg>',
  website: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS.globe}"/></svg>`
};
const SOCIAL_DEFS = [
  { key: "instagram", label: "Instagram", base: "https://instagram.com/", icon: "IG", svg: SOCIAL_SVG.instagram },
  { key: "tiktok", label: "TikTok", base: "https://tiktok.com/@", icon: "TT", svg: SOCIAL_SVG.tiktok },
  { key: "twitter", label: "X (Twitter)", base: "https://x.com/", icon: "X", svg: SOCIAL_SVG.twitter },
  { key: "youtube", label: "YouTube", base: "https://youtube.com/@", icon: "YT", svg: SOCIAL_SVG.youtube },
  { key: "soundcloud", label: "SoundCloud", base: "https://soundcloud.com/", icon: "SC", svg: SOCIAL_SVG.soundcloud },
  { key: "spotify", label: "Spotify", base: "https://open.spotify.com/", icon: "SP", svg: SOCIAL_SVG.spotify },
  { key: "website", label: "Website", base: "", icon: "↗", svg: SOCIAL_SVG.website }
];
function socialsOf(p) {
  const s = (p && p.socials && typeof p.socials === "object") ? p.socials : {};
  const out = [];
  SOCIAL_DEFS.forEach(d => {
    let v = String(s[d.key] || "").trim();
    if (!v) return;
    let href = "";
    if (/^https?:\/\//i.test(v)) href = v;
    else if (d.key === "website") href = "https://" + v.replace(/^@/, "");
    else if (d.key === "spotify") href = d.base + v.replace(/^@/, "").replace(/^spotify:/i, "");
    else href = d.base + v.replace(/^@/, "");
    const handle = /^https?:\/\//i.test(v) ? v.replace(/^https?:\/\//i, "").replace(/\/$/, "") : ("@" + v.replace(/^@/, ""));
    out.push({ ...d, value: v, href, handle });
  });
  return out;
}
/* Icons only. The @ shows when you hover, and to screen readers: written out, a full set of them stacks up. */
function socialsHTML(p) {
  const list = socialsOf(p);
  return list.length ? `<span class="pf-socials">${list.map(s => { const t = esc(`${s.label}: ${s.handle}`); return `<a class="pf-social" href="${esc(s.href)}" target="_blank" rel="noopener" title="${t}" aria-label="${t}">${s.svg || ""}</a>`; }).join("")}</span>` : "";
}
function mainLinkHTML(p) {
  /* v30.9.19: ALWAYS a real anchor when a link is stored — including when it
     points at this very site (Ember's bio link = song-pool itself). The old
     build sometimes rendered it as dead text, which read as "not clickable". */
  const href = linkHref(p && p.link);
  if (!href) return "";
  const label = href.replace(/^https?:\/\//i, "").replace(/\/$/, "") || String(p.link || "");
  return `<span class="pf-mainlink">${SOCIAL_SVG.website}<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" title="${esc(href)}" data-alone>${esc(label)}</a></span>`;
}
function cleanSocials(raw) {
  const src = (raw && typeof raw === "object") ? raw : {};
  const out = {};
  SOCIAL_DEFS.forEach(d => { const v = String(src[d.key] || "").trim().slice(0, 120); if (v) out[d.key] = v; });
  return out;
}
function fileToDataUrl(file, maxSide = 512, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", quality || 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Couldn't read that image.")); };
    img.src = url;
  });
}
function fileToDataUrlRaw(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.onerror = () => reject(new Error("Couldn't read that file."));
    r.readAsDataURL(file);
  });
}

/* ---------- v12: Firebase Storage ----------
   New files upload to Storage (resumable, with progress); the Firestore
   doc then stores only the download URL + small metadata. Docs written
   before v12 kept a dataUrl inside the doc — playback code reads
   audioUrl || dataUrl, so those still play untouched.
   Path scheme mirrors the Firestore boundaries in storage.rules:
     projects/{pid}/songs/{fileId}        project members read, editors write
     users/{email}/singles/{fileId}       approved read, owner (+project editors) write
     users/{email}/profile/{kind}         owner only (avatar/banner)
     covers/projects/{pid}/{fileId}       covers for a project (read like the project)
     covers/songs/{pid}/{fileId}          per-song covers (read like the project)
     covers/singles/{email}/{fileId}      single covers (approved read)
     covers/posts/{author}/{fileId}       song-post covers (approved read)
     dms/{dmId}/{fileId}                  DM participants only
   fileId = a Firestore doc id minted client-side (doc(collection).id) so
   the Storage object and its doc line up, and a retried upload overwrites
   the same object instead of duplicating. */
const SONG_MAX_V12 = 50 * 1024 * 1024;
const FILE_MAX_V12 = 10 * 1024 * 1024;
const madeHere = new Set(); /* where the songs made in Studio are, as they're met, so the player knows one when it plays */
const audioSrcOf = d => { const src = (d && (safeUrl(d.audioUrl) || (typeof d.dataUrl === "string" && d.dataUrl.startsWith("data:audio/") ? d.dataUrl : ""))) || ""; if (src && d.made === "studio") madeHere.add(src); return src; };
const madeTag = d => d && d.made === "studio" ? `<a class="made-in" href="${GET.open}" target="_blank" rel="noopener" title="Open Studio">${ico("studio")}<span>Made on Song Pool: Studio</span></a>` : "";
/* Studio writes its name inside every file it exports, at the front or the back */
async function madeIn(file) {
  if (file.made === "studio") return { made: "studio" };
  try { const parts = [file.slice(0, 262144), file.slice(Math.max(262144, file.size - 65536))]; for (const p of parts) if (new TextDecoder("latin1").decode(await p.arrayBuffer()).replace(/\0/g, "").includes("Song Pool Studio")) return { made: "studio" }; } catch (_) { /* then nobody's told */ }
  return {};
}
const fileSrcOf = d => (d && (safeUrl(d.fileUrl) || (typeof d.dataUrl === "string" && d.dataUrl.startsWith("data:") ? d.dataUrl : ""))) || "";
const safeName = s => String(s || "file").replace(/[^\w.\-]+/g, "_").slice(-80) || "file";
const uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "") : Math.random().toString(36).slice(2) + Date.now().toString(36));
function storageReady() { return !!storage; }
function storageErrText(e) {
  const c = (e && e.code) || "";
  const raw = (e && e.message) || String(e || "");
  /* v15: say WHICH failure it is. unauthorized/unauthenticated = rules or
     sign-in; bucket-not-found = Storage was never turned on (no bucket). */
  if (c === "storage/unauthenticated")
    return "Storage: you're not signed in (" + c + "). Sign in again, then retry.";
  if (c === "storage/unauthorized")
    return "Storage rules said no (" + c + "). v29 fix: Firebase console → Build → Storage → Rules tab (the TOP tabs, NOT Files) → select all → paste the included storage.rules → Publish, and ACCEPT the prompt that offers Storage access to Firestore (dismissing it leaves every non-owner upload denied). If Publish stays greyed out, click at the very end of the text and add a blank line, then Publish. Also confirm you're signed in as an approved account. Detail: " + raw;
  if (c === "storage/bucket-not-found" || c === "storage/object-not-found")
    return "No Storage bucket yet (" + c + "). Firebase console → Build → Storage → Get started → Production mode → location us-central1 (creates song-pool.firebasestorage.app), then publish storage.rules and retry.";
  if (c === "storage/quota-exceeded" || c === "storage/retry-limit-exceeded" || c === "storage/maximum-file-size-exceeded")
    return "That upload is over the free-plan storage limit, or the file is too big (" + c + "). Try a smaller file, or check Firebase → Usage and billing. Detail: " + raw;
  if (c === "storage/canceled" || c === "storage/unknown")
    return "Upload didn't finish (" + (c || "unknown") + "). Detail: " + raw;
  return raw;
}
function uploadTo(path, file, onProg, type) {
  return new Promise((resolve, reject) => {
    if (!storage) { showUploadError(new Error("Storage isn't wired up yet — check firebase-config.js (storageBucket) and reload.")); return reject(new Error("Storage isn't wired up yet — check firebase-config.js (storageBucket) and reload.")); }
    const task = uploadBytesResumable(sref(storage, path), file, { contentType: type || file.type || "application/octet-stream" });
    /* v14: paint 0% immediately so small cover uploads never sit invisible,
       ALWAYS resolve the bar (done or error), and let the download-URL
       fetch fail loudly instead of parking forever after 100%. */
    if (onProg) { try { onProg(0, file.size); } catch (_) {} }
    task.on("state_changed",
      snap => { if (onProg) { try { onProg(snap.bytesTransferred, snap.totalBytes); } catch (_) {} } },
      err => { const e2 = new Error(storageErrText(err)); showUploadError(e2); reject(e2); },
      async () => {
        try { const url = await getDownloadURL(task.snapshot.ref); showUploadDone(); resolve(url); }
        catch (e) { const e2 = new Error(storageErrText(e)); showUploadError(e2); reject(e2); }
      });
  });
}
function showUploadError(err) { endGlobalUpload(err); }
function showUploadDone() { endGlobalUpload(null); }
/* v20: dismissing the bar means HIDE it (the old ✕ called endGlobalUpload()
   with no error, which re-armed the "done ✓" state and reset the 1.6s timer —
   the bar appeared to ignore the click). Tokens let a re-render never revive
   a bar after a newer upload already started. */
function hideGlobalUpload() {
  upState.mode = "idle"; upState.name = ""; upState.pct = 0; upState.msg = "";
  clearTimeout(endGlobalUpload._t);
  paintGlobalUpbar();
}
async function deleteStored(urlOrPath) {
  if (!storage || !urlOrPath) return;
  try {
    let r = null;
    if (/^https:\/\//i.test(urlOrPath)) r = sref(storage, urlOrPath);
    else if (String(urlOrPath).startsWith("pages/") || String(urlOrPath).startsWith("market/") || String(urlOrPath).startsWith("users/") || String(urlOrPath).startsWith("projects/") || String(urlOrPath).startsWith("covers/") || String(urlOrPath).startsWith("posts/") || String(urlOrPath).startsWith("dms/")) r = sref(storage, urlOrPath);
    if (r) await deleteObject(r);
  } catch (_) {}
}
/* v26: the STORAGE side of "delete this" — deleting a single/post or replacing
   or removing a profile pic/banner deletes the actual file too, not just the
   Firestore doc that pointed at it. Every call is ref-checked first: a file
   still referenced by any live doc (a reshare snapshot, a single + its linked
   post, a post + its linked single, a proposal tray entry) is kept, so cleanup
   can never break something still on screen. Only OUR bucket's objects are
   touched (Storage download URLs); data: URLs and external links are ignored.
   Covers uploaded before the storagePath field existed only have coverURL
   stored, so those are derived from the URL. */
const OUR_BUCKET = (() => { try { return (storage && storage.app && storage.app.options && storage.app.options.storageBucket) || ""; } catch (_) { return ""; } })();
function bucketPathOf(urlOrPath) {
  if (!urlOrPath) return "";
  const s = String(urlOrPath);
  if (s.startsWith("data:") || /^javascript:/i.test(s)) return "";
  const m = s.match(/\/v0\/b\/([^/]+)\/o\/(.+?)(?:\?|$)/);
  if (m) { if (!OUR_BUCKET || m[1] === OUR_BUCKET) { try { return decodeURIComponent(m[2]); } catch (_) { return m[2]; } } return ""; }
  if (/^https:\/\//i.test(s)) return ""; /* external URL — not ours to delete */
  return s;
}
function storagePathsOf(docs) { /* unique real Storage paths referenced by docs */
  const out = new Set();
  (docs || []).forEach(d => {
    if (!d) return;
    ["storagePath", "audioUrl", "coverURL", "photoURL", "bannerURL", "coverUrl", "fileUrl", "mediaURL"].forEach(k => { const p = bucketPathOf(d[k]); if (p) out.add(p); });
    if (d.reshareOf && typeof d.reshareOf === "object") ["storagePath", "audioUrl", "coverURL", "mediaURL"].forEach(k => { const p = bucketPathOf(d.reshareOf[k]); if (p) out.add(p); });
    if (d.data && typeof d.data === "object") ["storagePath", "audioUrl", "coverURL"].forEach(k => { const p = bucketPathOf(d.data[k]); if (p) out.add(p); });
  });
  return out;
}
async function refCountStoragePaths(paths) {
  const want = new Set(paths);
  if (!want.size) return want;
  const liveRefs = new Set();
  const scan = docs => (docs || []).forEach(d => storagePathsOf([d]).forEach(p => liveRefs.add(p)));
  /* v31: this used to stop on an undefined variable, so files were never
     removed. It now fails safe: if any place that could still use the file
     can't be read, nothing is deleted. */
  const shelves = new Set([email, ...projects.map(p => p.owner)].filter(Boolean));
  const jobs = [
    getDocs(collection(db, "posts")),
    getDocs(collection(db, "users")),
    ...[...shelves].map(u => getDocs(collection(db, "users", u, "singles"))),
    ...projects.flatMap(p => [getDocs(collection(db, "projects", p.id, "songs")), getDocs(collection(db, "projects", p.id, "proposals"))])
  ];
  scan(projects);
  try { (await Promise.all(jobs)).forEach(q => scan(q.docs.map(d => d.data()))); }
  catch (e) { console.warn("Storage cleanup skipped", e); return new Set(); }
  return new Set([...want].filter(p => !liveRefs.has(p)));
}
async function deleteStoredPaths(paths) {
  if (!navigator.onLine) { const l = [...paths]; if (l.length) kept.set("sp_bin", JSON.stringify([...JSON.parse(kept.get("sp_bin") || "[]"), ...l])); return l; } /* later, when what still uses them can be checked */
  const dead = [...await refCountStoragePaths(paths)];
  await Promise.all(dead.map(p => deleteStored(p)));
  return dead;
}
async function deletePostMedia(post) {
  if (!post) return;
  const paths = storagePathsOf([post]);
  if (!paths.size) return;
  /* delete the LINKED single (same song, written alongside the post) first,
     so the ref-check sees the surviving picture accurately. */
  if (authorIsMine(post.authorEmail)) {
    try {
      const snap = await getDocs(query(collection(db, "users", email, "singles")));
      const linked = snap.docs.filter(d => { const s = d.data(); return (post.singleId && d.id === post.singleId) || (s.postId && s.postId === post.id) || (s.storagePath && post.storagePath && s.storagePath === post.storagePath) || (!post.singleId && !s.postId && s.fileName === post.fileName && s.fileSize === post.fileSize); });
      for (const d of linked) { try { await deleteDoc(doc(db, "users", email, "singles", d.id)); } catch (_) {} }
    } catch (_) {}
  }
  await deleteStoredPaths(paths);
}
function authorIsMine(em) { return String(em || "").toLowerCase() === String(email || "").toLowerCase(); }
const profileMediaPaths = p => storagePathsOf([p || {}]);
/* v14: ONE global upload bar lives outside #view so a re-render can never
   strand it: uploadTo() paints through showGlobalUpload() and ALWAYS calls
   endGlobalUpload() on success AND error — the old slot-mounted bar only
   cleared on success, which is exactly why it sat at 100% forever when the
   final doc write failed, and parked at 0% while small files raced through
   onStateChanged before the bar was ever painted. Failures now surface in
   the bar itself (dismissible) plus the toast, instead of vanishing. */
const upState = { name: "", pct: 0, mode: "idle", msg: "" };
function ensureUpBar() {
  let bar = $("#globalUpbar");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "globalUpbar"; bar.setAttribute("data-upbar", "1");
    bar.innerHTML = `<div class="upbar" role="status" aria-live="polite"><span class="upbar-name"></span><span class="upbar-track"><i style="width:0%"></i></span><span class="upbar-pct"></span><button type="button" class="upbar-x" aria-label="Dismiss upload message">✕</button></div>`;
    document.body.appendChild(bar);
    bar.querySelector(".upbar-x").onclick = () => hideGlobalUpload();
  }
  return bar;
}
function paintGlobalUpbar() {
  const bar = ensureUpBar();
  bar.classList.toggle("err", upState.mode === "error");
  bar.classList.toggle("done", upState.mode === "done");
  /* v20: the container is ALWAYS in the DOM (created once on <body>), so it must
     hide itself when idle — otherwise an empty bar shell sits at the bottom of
     every screen forever (the "loading bar doesn't go away" bug). */
  bar.style.display = upState.mode === "idle" ? "none" : "";
  bar.querySelector(".upbar-name").textContent = upState.mode === "error" ? upState.msg : upState.name;
  bar.querySelector(".upbar-track i").style.width = upState.pct + "%";
  bar.querySelector(".upbar-pct").textContent = upState.mode === "uploading" ? upState.pct + "%" : (upState.mode === "done" ? "✓" : "");
  bar.querySelector(".upbar-x").style.display = upState.mode === "idle" ? "none" : "";
}
function showGlobalUpload(name, done, total) {
  upState.mode = "uploading"; upState.name = name || "file";
  upState.pct = total ? Math.min(100, Math.max(0, Math.round(done / total * 100))) : 0;
  upState.msg = "";
  paintGlobalUpbar();
}
function endGlobalUpload(err) {
  if (err) { upState.mode = "error"; upState.msg = "Upload failed — " + (err.message || String(err)); upState.pct = 0; }
  else { upState.mode = "done"; upState.pct = 100; upState.msg = ""; }
  paintGlobalUpbar();
  clearTimeout(endGlobalUpload._t);
  endGlobalUpload._seq = (endGlobalUpload._seq || 0) + 1;
  const token = endGlobalUpload._seq;
  endGlobalUpload._t = setTimeout(() => {
    if (token !== endGlobalUpload._seq || upState.mode === "idle") return;
    upState.mode = "idle"; upState.name = ""; upState.pct = 0; upState.msg = "";
    paintGlobalUpbar();
  }, err ? 12000 : 1600);
}
function paintUpBar(slotEl, fileName, done, total) {
  /* v14: slotEl is accepted for call-site compatibility but ignored — the
     global bar can never be wiped by a re-render mid-upload. */
  showGlobalUpload(fileName, done, total);
}
function clearUpBar() { /* v20: legacy alias — success lifecycle is owned by endGlobalUpload()/hideGlobalUpload() */ }
/* Image -> Blob (keeps the v11 in-browser resize; the blob goes to
   Storage instead of a data URL going into the doc). Falls back to the
   raw file when the image can't be decoded. */
function imageToBlob(file, maxSide, quality) {
  return new Promise(resolve => {
    if (!file || !file.type || !file.type.startsWith("image/")) return resolve(file);
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(b => resolve(b || file), "image/jpeg", quality || 0.82);
      } catch (_) { URL.revokeObjectURL(url); resolve(file); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}

const fmtSize = n => !n ? "0 B" : n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(1) + " MB";
/* DM file limits: Firestore docs cap at ~1MiB and whole docs are pulled by
   every listener, so attachments ride as data URLs with a hard size cap.
   Images are resized/compressed (in their own thread); audio/text are
   sent as-is up to the cap and stay downloadable in the chat. */
const DM_FILE_MAX = FILE_MAX_V12; /* v12: attachments go to Storage (10 MB), not inside the message doc */
async function prepareDmFile(file, dmPath, slotEl) {
  if (!file) throw new Error("No file selected.");
  const isImg = !!(file.type && file.type.startsWith("image/"));
  if (!isImg && file.size > DM_FILE_MAX) throw new Error(`“${file.name}” is ${fmtSize(file.size)} — attachments cap at ${fmtSize(DM_FILE_MAX)}. Compress it or send a smaller file.`);
  const blob = isImg ? await imageToBlob(file, 1280) : file;
  if (blob.size > DM_FILE_MAX) throw new Error(`“${file.name}” is still ${fmtSize(blob.size)} after resizing — attachments cap at ${fmtSize(DM_FILE_MAX)}.`);
  const path = `dms/${dmPath}/${uid()}_${safeName(file.name || "file")}`;
  const url = await uploadTo(path, blob, (d, t) => paintUpBar(slotEl, file.name, d, t));
  /* v20: the global bar's lifecycle is owned by endGlobalUpload()/hideGlobalUpload().
     The pre-v14 line below used to blank a slot-mounted bar; with the bar now on
     <body> it could match (and wipe) the real bar — removed. */
  return { fileName: file.name || "file", fileType: blob.type || file.type || "application/octet-stream", fileSize: blob.size, isImage: isImg, fileUrl: url, storagePath: path };
}

/* ---------- v11: posts, song files & cover art ----------
   Posts live in a top-level `posts` collection (kind: thought|project|song|direct),
   each with `likes` (emails array) and a `comments` subcollection. Reshares are
   posts with kind "reshare" pointing at `reshareOf`. Song audio files ride in
   projects/{id}/songs and users/{email}/singles as compressed data URLs —
   same pattern the DM attachments use (Firestore docs cap at ~1MiB, so songs
   here are deliberately short/lo-fi sized). Covers are resized images. */
const SONG_MAX = SONG_MAX_V12; /* v12: songs live in Storage — 50 MB cap, real tracks fit */
const COVER_MAX_SIDE = 640;
const fmtDay = t => { const d = new Date(t); return d.toLocaleDateString([], { day: "numeric", month: "short", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) }); };
const timeOfDay = t => t ? new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
const dayName = t => { const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return days <= 0 ? "Today" : days === 1 ? "Yesterday" : fmtDay(t); };
const fmtWhen = ts => {
  /* v30.9.23: accepts every stored shape (Timestamp, Date, epoch ms,
     {seconds}) so no post ever renders a blank time again. Ladder:
     now / N min ago / N hours ago / a day ago / N days ago (under a week) /
     calendar date. */
  const t = tsMsAny(ts);
  if (!t) return "";
  const diff = Date.now() - t;
  if (diff < 60000) return "now";
  if (diff < 3600000) return Math.floor(diff / 60000) + " min ago";
  if (diff < 86400000) { const h = Math.floor(diff / 3600000); return h + (h === 1 ? " hour ago" : " hours ago"); }
  if (diff < 604800000) { const dd = Math.floor(diff / 86400000); return dd === 1 ? "a day ago" : dd + " days ago"; }
  return fmtDay(t);
};
const AUDIO_MIME_OK = t => /audio\/mpeg/i.test(String(t || "")) || /\.mp3$/i.test(String(t || ""));
async function prepareSongFile(file, pathPrefix, slotEl) {
  needNet();
  if (!file) throw new Error("No file selected.");
  if (!AUDIO_MIME_OK(file.type) && !AUDIO_MIME_OK(file.name)) throw new Error("MP3 only for now — export your track as .mp3 and try again.");
  if (file.size > SONG_MAX) throw new Error(`“${file.name}” is ${fmtSize(file.size)} — song uploads cap at ${fmtSize(SONG_MAX)} (Storage free tier). Export a shorter/lower-bitrate version and try again.`);
  const made = await madeIn(file);
  if (!storageReady()) return { ...made, fileName: file.name || "song.mp3", fileType: file.type || "audio/mpeg", fileSize: file.size, dataUrl: await fileToDataUrlRaw(file), legacy: true };
  const path = `${pathPrefix}/${uid()}_${safeName(file.name || "song.mp3")}`;
  const url = await uploadTo(path, file, (d, t) => paintUpBar(slotEl, file.name, d, t), "audio/mpeg"); /* v31.0.1: some systems leave an MP3's type blank; the rules need it */
  /* v20: (removed pre-v14 slot wipe — see prepareDmFile note.) */
  return { ...made, fileName: file.name || "song.mp3", fileType: file.type || "audio/mpeg", fileSize: file.size, audioUrl: url, storagePath: path };
}
async function prepareCover(file) {
  if (!file) return "";
  if (file.type && !file.type.startsWith("image/")) throw new Error("Cover art must be an image.");
  const blob = await imageToBlob(file, COVER_MAX_SIDE);
  return { blob, fileName: file.name || "cover.jpg", fileType: blob.type || "image/jpeg", fileSize: blob.size };
}
async function uploadCover(prepped, pathPrefix, slotEl) {
  needNet();
  if (!prepped) return "";
  if (!storageReady()) return await fileToDataUrlRaw(prepped.blob);
  const path = `${pathPrefix}/${uid()}_${safeName(prepped.fileName || "cover.jpg")}`;
  const url = await uploadTo(path, prepped.blob, (d, t) => paintUpBar(slotEl, prepped.fileName || "cover", d, t), prepped.fileType);
  /* v20: (removed pre-v14 slot wipe — see prepareDmFile note.) */
  return url;
}
const coverPreviewUrl = c => !c ? "" : (typeof c === "string" ? c : URL.createObjectURL(c.blob));
const coverOf = d => (d && safeUrl(d.coverURL)) || "";
/* ---------- v14: dark themed player (replaces the white native strip) ----------
   A tiny custom player — acid play button, seek bar, time, mute — bound to a
   hidden <audio>. One global click pauses every other player so two songs
   never play at once. Falls back gracefully if a src is missing. */
/* v18: ONE slim player bar pinned to the bottom of the screen for every
   song (project tracks AND profile singles/posts). In-row spots show only
   a small play button; clicking it loads the bar and plays. The bar is
   created once OUTSIDE #view/#app re-renders, so playback never dies when
   a realtime paint rebuilds the page. */
/* ---------- Module 2 (v30.9.2): unified player engine, queue, volume,
   timed lyrics (clean synced viewer + authoring editor with audio-file
   transcriber and live-sync stamping), interactive timestamped feedback ----------
   The slim bottom bar stays the home surface. Clicking the cover/title (or
   the expand button) opens the full view: big transport, volume, and three
      tabs — Queue, Lyrics, Feedback. Playing any project song queues the whole
   project in tracklist order (track rows first, then unlinked files) and
   auto-advances; it stops at the last track unless repeat is on. Singles,
   posts and reshares queue their OWNER's whole singles shelf in newest-first
   order (v30.9.2 parity: cover art, synced lyrics and feedback pins work on
   them exactly like project tracks). Volume persists per
   browser (localStorage sp_volume) so it survives reloads. */
let spState = { src: "", title: "", lastSrc: "", lastTitle: "", playing: false };
let spNow = null;        // the item in the bar. out: what it is on another service
let spSinglesShelf = []; // owner's singles, newest first when a single plays (v30.9.2)
/* What's making the sound: our own <audio>, or another service's player (deck.js), which answers to the same names. */
let theirs = null;
/* Where a song plays from. Spotify's rules don't let its songs run into anyone else's by themselves, so a queue plays on
   through songs from one place. The first from another place is lined up in the bar and waits for a press. */
const homeOf = e => finds(e) ? "YouTube" : e.name, spHome = it => !it || !it.out ? "Song Pool" : (spVia.get(it.src) || { name: homeOf(it.out) }).name;
/* A song in Apple's catalogue plays from its video on YouTube, which finder.js looks up when it's played. */
const spVia = new Map(), spPoor = new Set(); /* a song's address: the player it was found in. poor: only till it's pressed again */
const finds = e => !!FINDER && e.name === "Apple Music" && e.kind === "song", plays = e => finds(e) || queues(e);
const appleSong = async (id, page) => { const m = await part("search"), at = ((/^\/([a-z]{2})\//i.exec(new URL(page).pathname) || [])[1] || "us").toUpperCase(); return (appleSong[at] || (appleSong[at] = m.apple({ country: at }))).single(id); };
let finderUp = null;
const finding = () => finderUp || (finderUp = part("finder").then(m => m.finder({ at: FINDER, token: () => auth.currentUser.getIdToken(), single: appleSong, kept: { get: () => { try { return JSON.parse(localStorage.getItem("sp_video_" + email)) || []; } catch (_) { return []; } }, set: l => { try { localStorage.setItem("sp_video_" + email, JSON.stringify(l)); } catch (_) { /* this visit only */ } } } })).catch(e => { finderUp = null; throw e; }));
const spAu = () => { const bar = $("#spBar"); return theirs && spNow && spNow.out ? theirs : bar && bar.querySelector("#spAudio"); };
let spQueue = [];        // [{src,title,cover,projectId,songId,trackId,label,singleOwner,singleId,postId}]
let spIndex = -1;        // index into spQueue of the loaded item
let spRepeat = "off";    // "off" | "all" | "one"
let spShuffle = false;
let spPlayOrder = [];    // visit order (indices into spQueue)
let spOrderPos = -1;     // position inside spPlayOrder
let spLyrics = [];       // [{t (seconds), text}]
let spLyricKey = null;   // "projectId/songId" whose lyrics are loaded
let spFeedback = [];     // [{id, at, text, by, byName, createdAt}]
let spFeedbackKey = null;
let spProfiles = {};     // directory snapshot for feedback-pin avatar colours (v30.9.2)
let spPinColorNote = ""; // stderr-free guard so the pin-colour fallback note shows once
let spLyrMode = "view";  // "view" | "edit" (v30.9.1 viewer/editor split)
let spLyrOverride = null;
let spSyncOn = false;
let spSyncIdx = -1;
function fmtClock(sec) {
  if (!isFinite(sec)) return "0:00";
  sec = Math.max(0, Math.floor(sec));
  const m = Math.floor(sec / 60), s = sec % 60;
  return m + ":" + String(s).padStart(2, "0");
}
function spIco(p) { return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${p}" fill="currentColor"/></svg>`; }
const SP_PLAY = "M8 5.5v13l11-6.5z";
const SP_PAUSE = "M7 5h3.6v14H7zM13.4 5H17v14h-3.6z";
const SP_VOL = "M4 9.2v5.6h3.4L12 18.6V5.4L7.4 9.2H4zm12.2.1l-.7.7a4.5 4.5 0 0 1 0 4l.7.7a5.6 5.6 0 0 0 0-5.4zm1.7-2.3l-.7.7a7.9 7.9 0 0 1 0 6.6l.7.7a9 9 0 0 0 0-8z";
const SP_MUTE = "M4 9.2v5.6h3.4L12 18.6V5.4L7.4 9.2H4zm13.9 2.1 2.2-2.2-1.4-1.4-2.2 2.2-2.2 2.2 1.4 1.4 2.2 2.2 1.4 1.4 2.2 2.2z";
const SP_NEXT = "M6 5.5v13l9-6.5zM16 5h2.5v14H16z";
const SP_PREV = "M18 5.5v13l-9-6.5zM5.5 5H8v14H5.5z";
const SP_SHUFFLE = "M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z";
const SP_REPEAT = "M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z";
const SP_UP = "M7.4 15.4 12 10.8l4.6 4.6L18 14l-6-6-6 6z";
const SP_DOWN = "M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z";
const SP_X = "M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z";
const SP_NOTE = "M12 3v10.55A4 4 0 1 0 14 17V7h4V3z";
function spVolStored() {
  try { const s = localStorage.getItem("sp_volume"), v = Number(s); if (s && isFinite(v) && v >= 0 && v <= 1) return v; } catch (_) {}
  return 0.85;
}
function spVolSave(v) { try { localStorage.setItem("sp_volume", String(Math.round(v * 100) / 100)); } catch (_) {} }
function spSetVolume(v) {
  const bar = $("#spBar"); const au = spAu();
  const vol = Math.max(0, Math.min(1, Number(v) || 0));
  spVolSave(vol);
  if (au) { au.volume = vol; if (vol > 0) au.muted = false; }
  paintSpBar();
}
function spParseMeta(btn) {
  try {
    const el = btn ? btn.querySelector("[data-spmetajson]") : null;
    const raw = el ? el.getAttribute("data-spmetajson") : (btn && btn.dataset.from) || "";
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return null;
}
function spPlayBtnHTML(src, title, metaStr, coverUrl) {
  const meta = metaStr ? `<span hidden data-spmetajson="${esc(metaStr)}"></span>` : "";
  const cov = coverUrl ? ` data-cover="${esc(coverUrl)}"` : "";
  return `<button type="button" class="sp-minibtn" data-playbtn data-src="${esc(src)}" data-title="${esc(title || "")}"${cov} aria-label="Play ${esc(title || "song")}">${meta}${spIco(SP_PLAY)}</button>`;
}
function playerHTML(d, opts = {}) {
  const src = opts.src || audioSrcOf(d);
  const title = opts.title || (d && (d.title || d.fileName)) || "song";
  if (!src) return "";
  /* v30.9.2 parity: song posts/singles carry their cover and single meta
     into the shared bar, so cover art, lyrics and pins unlock for them. */
  const meta = { q: "single", owner: (d && d.authorEmail) || (d && d.ownerEmail) || "", pidDoc: (d && d.id) || "", sid: (d && d.singleId) || "" };
  return spPlayBtnHTML(src, title, JSON.stringify(meta), coverOf(d));
}
function spProjectQueue(p, tracksList, songsList) {
  if (!p) return [];
  const onOpen = typeof pj !== "undefined" && pj && pj.id === p.id;
  const trks = Array.isArray(tracksList) ? tracksList : (onOpen ? (pj.tracks || []) : []);
  const sngs = Array.isArray(songsList) ? songsList : (onOpen ? (pj.songs || []) : []);
  const trkMap = {}; trks.forEach(t => { trkMap[t.id] = t; });
  const out = [];
  const name = p.name || "";
  const cover = p.coverURL ? safeUrl(p.coverURL) : "";
  const sortedTracks = trks.slice().sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
  sortedTracks.forEach((t, ti) => {
    sngs.filter(s => s.trackId === t.id).forEach(s => {
      const src = audioSrcOf(s);
      if (!src) return;
      out.push({ src, storagePath: s.storagePath || "", title: songLabel(s) || s.fileName || "song", cover: coverOf(s) || cover, projectId: p.id, songId: s.id, trackId: t.id, label: name + " · Track " + (ti + 1) });
    });
  });
  sngs.forEach(s => {
    if (s.trackId && trkMap[s.trackId]) return;
    const src = audioSrcOf(s);
    if (!src) return;
    out.push({ src, storagePath: s.storagePath || "", title: songLabel(s) || s.fileName || "song", cover: coverOf(s) || cover, projectId: p.id, songId: s.id, trackId: s.trackId || null, label: name + " · Unlinked file" });
  });
  return out;
}
function spSetQueue(list, startSrc, startSongId) {
  spQueue = Array.isArray(list) ? list.slice() : [];
  spIndex = -1;
  spPlayOrder = spQueue.map((_, i) => i);
  spOrderPos = -1;
  if (startSrc || startSongId) {
    let idx = -1;
    if (startSongId) idx = spQueue.findIndex(q => q.songId === startSongId);
    if (idx < 0 && startSrc) idx = spQueue.findIndex(q => q.src === startSrc);
    if (idx >= 0) { spIndex = idx; spOrderPos = idx; }
  }
  if (spShuffle && spQueue.length) spShuffleOrder(spIndex);
}
function spShuffleOrder(startIdx) {
  const n = spQueue.length;
  if (!n) { spPlayOrder = []; spOrderPos = -1; return; }
  const order = spQueue.map((_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
  if (startIdx >= 0 && startIdx < n) {
    const at = order.indexOf(startIdx);
    if (at > 0) { order.splice(at, 1); order.unshift(startIdx); }
  }
  spPlayOrder = order;
  spOrderPos = 0;
}
function spWrapRepeat(dir) {
  /* v30.9.1: repeat-all always cycles the project's SORTED track order
     from the top — never back to wherever the session happened to start.
     With shuffle on, each repeat pass is a fresh shuffle anchored at the
     sorted first track. Going backwards wraps to the end of the order. */
  if (dir > 0) {
    if (spShuffle) spShuffleOrder(0);
    else { spPlayOrder = spQueue.map((_, i) => i); spOrderPos = 0; }
  } else {
    if (!(spShuffle && spPlayOrder.length === spQueue.length)) spPlayOrder = spQueue.map((_, i) => i);
    spOrderPos = spPlayOrder.length - 1;
  }
  spIndex = spPlayOrder[spOrderPos];
  return spQueue[spIndex];
}
/* One song may run straight into the next, wherever each is from. Only Spotify's rules forbid it: theirs never runs into anyone else's, or the other way. */
const spFlows = (a, b) => a === b || (a !== "Spotify" && b !== "Spotify");
/* Someone pressed Next on the last song: round to the first one in the queue, repeat or not. A queue that runs out by itself still stops. */
function spRound() { if (!spPlayOrder.length) return null; spOrderPos = 0; spIndex = spPlayOrder[0]; return spQueue[spIndex]; }
function spStep(dir) {
  if (!spQueue.length) return null;
  if (spIndex < 0 || spOrderPos < 0) {
    spOrderPos = dir > 0 ? 0 : spPlayOrder.length - 1;
    if (spOrderPos < 0) return null;
    spIndex = spPlayOrder[spOrderPos];
    return spQueue[spIndex];
  }
  const nextPos = spOrderPos + dir;
  if (nextPos < 0 || nextPos >= spPlayOrder.length) {
    if (spRepeat === "all" && spPlayOrder.length) return spWrapRepeat(dir);
    return null;
  }
  spOrderPos = nextPos;
  spIndex = spPlayOrder[spOrderPos];
  return spQueue[spIndex];
}
async function spResolveItem(btn, wanted, out) {
  const setQueue = (...a) => { if (wanted()) spNewQueue(...a); };
  /* v30.9.1 unified engine: one resolver for every play button. Project
     buttons queue the whole project in sorted track order from ANY start
     point (fast path on the open project page, otherwise tracks+songs are
     fetched for that project). Singles/posts carry no project meta and
     play as a one-track queue on the same engine. */
  const src = btn && btn.dataset ? btn.dataset.src : "";
  if (!src) return null;
  const meta = spParseMeta(btn);
  const title = (btn.dataset.title || "song");
    const base = out ? outItem(out, btn.dataset.title, btn.dataset.by) : { src, title, cover: btn.dataset.cover || "", projectId: "", songId: "", trackId: null, label: "", singleOwner: "", singleId: "", postId: "" };
  if (!out && feed && btn.closest && btn.closest("#feedList")) { /* v31.1.0: play on through the feed */
    const fq = feedSongQueue(), fhit = fq.find(x => x.src === src);
    if (fhit) { setQueue(fq, src); return fhit; }
  }
  if (meta && meta.q === "library") {
    try { const q = await (await library()).queue(src), hit = q.find(x => x.src === src); if (hit) { setQueue(q, src); return hit; } } catch (_) { /* plays by itself */ }
  }
  if (meta && meta.q === "search") {
    try { const q = await (await searching()).queue(src), hit = q.find(x => x.src === src); if (hit) { setQueue(q, src); return hit; } } catch (_) { /* plays by itself */ }
  }
  if (meta && meta.q === "playlist") {
    try { const q = await (await playlists()).queue(meta, src), hit = q.find(x => x.src === src); if (hit) { setQueue(q, src); return hit; } } catch (_) { /* plays by itself */ }
  }
  if (meta && meta.q === "album") {
    const q = spAlbumQueue(meta.pid), hit = q.find(x => x.songId === meta.sid);
    if (hit) { setQueue(q, src, meta.sid); return hit; }
  }
  if (meta && meta.q === "project") {
    let pid = meta.pid || "";
    if (!pid && typeof curProject === "function") { try { const cp = curProject(); if (cp && cp.id) pid = cp.id; } catch (_) {} }
    const sid = meta.sid || "";
    if (pid) {
      const p = Array.isArray(projects) ? projects.find(x => x.id === pid) : null;
      base.projectId = pid; base.songId = sid; base.label = p ? (p.name || "") : "";
      if (p && p.coverURL) base.cover = base.cover || safeUrl(p.coverURL);
      try {
        let trks = null, sngs = null;
        if (p && typeof pj !== "undefined" && pj && pj.id === pid && (pj.tracks || []).length && (pj.songs || []).length) { trks = pj.tracks; sngs = pj.songs; }
        else {
          const [tSnap, sSnap] = await Promise.all([
            getDocs(query(collection(db, "projects", pid, "tracks"), orderBy("order"))),
            getDocs(query(collection(db, "projects", pid, "songs"), orderBy("createdAt", "asc")))
          ]);
          trks = tSnap.docs.map(d => ({ id: d.id, ...d.data() }));
          sngs = sSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        }
        const q = spProjectQueue(p || { id: pid }, trks, sngs);
        const hit = q.find(x => (sid && x.songId === sid) || x.src === src);
        if (hit) { setQueue(q, src, sid); return hit; }
      } catch (_) { /* fall through to the single-track base */ }
    }
  }
    if (meta && meta.q === "single") {
    /* v30.9.2: singles queue the owner's shelf (newest first) on the same
       engine. meta.pidDoc = the posts/{id} doc; meta.sid = the linked
       users/{owner}/singles/{id} when known. */
    const ownerEm = String(meta.owner || "").toLowerCase();
    const postDocId = String(meta.pidDoc || "");
    const singleDocId = String(meta.sid || "");
    base.singleOwner = ownerEm; base.postId = postDocId; base.singleId = singleDocId;
    base.label = "Single";
    base.cover = base.cover || "";
    if (ownerEm) {
      try {
        const snap = await getDocs(query(collection(db, "users", ownerEm, "singles"), orderBy("createdAt", "desc")));
        spSinglesShelf = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        const q = spSingleQueueItems(ownerEm, postDocId);
        const hit = q.find(x => (singleDocId && x.singleId === singleDocId) || (postDocId && x.postId === postDocId) || x.src === src)
          || q.find(x => x.src === src);
        if (hit && q.length) { setQueue(q, src, hit.singleId || undefined); return hit; }
      } catch (_) { /* fall through to the post-doc lane below */ }
      /* Shelf unreachable (rare): play the post doc itself, lyrics/pins on it. */
      base.singleId = singleDocId;
      setQueue([base], src);
      return base;
    }
  }
  setQueue([base], src);
  return base;
}
/* Was this press on one of these? The button's own work may have redrawn its icon by now, and then e.target is no longer inside it. */
const pressedIn = (e, what) => e.composedPath().some(x => x.matches && x.matches(what));
/* One press, one result. The sound starts or stops at once; what to queue after it
   (which can mean asking the database) is worked out behind it. spAsk is the latest
   press, so a slow answer to an older one can't take over the player. */
let spAsk = 0;
async function spPress(b, out) {
  const src = b.dataset.src; if (!src) return;
  if (spState.src === src) return theirs && theirs.e && !works(theirs.e) ? spOpenFull(true) : spToggle();
  spLoadItem(out ? outItem(out, b.dataset.title, b.dataset.by) : { src, title: b.dataset.title || "song", cover: b.dataset.cover || "" }, true);
  const ask = spAsk, item = await spResolveItem(b, () => ask === spAsk, out);
  if (item && ask === spAsk) spLoadItem(item, false);
}
function spToggle() {
  const bar = $("#spBar"), au = bar && spAu(); if (!au || bar.classList.contains("finding")) return;
  if (au.paused) { const p = au.play(); if (p) p.catch(() => paintSpBar()); } else au.pause();
  paintSpBar();
}
/* v31.1.0: title, cover and controls on the phone's lock screen, headphones and car. */
function spLockScreen(item, bar, au) {
  const ms = navigator.mediaSession;
  if (!ms || typeof MediaMetadata === "undefined") return;
  if (item.out) { /* their player shows its own */ ms.metadata = null; for (const n of ["play", "pause", "previoustrack", "nexttrack", "seekto"]) try { ms.setActionHandler(n, null); } catch (_) { /* not one it has */ } return; }
  try {
    const cover = safeUrl(item.cover), proj = item.projectId ? projects.find(x => x.id === item.projectId) : null;
    const who = proj ? proj.owner : item.singleOwner, artist = who && (proj || spProfiles[who]) ? displayLabel(who, spProfiles) : item.label;
    ms.metadata = new MediaMetadata({ title: item.title || "song", artist: artist || "Song Pool", album: (proj && proj.name) || "Song Pool", artwork: cover ? [{ src: cover }] : [{ src: new URL("icon-512.png", document.baseURI).href, sizes: "512x512", type: "image/png" }] });
    const act = (name, fn) => { try { ms.setActionHandler(name, fn); } catch (_) {} };
    act("play", () => { au.play().catch(() => {}); }); act("pause", () => au.pause());
    act("previoustrack", () => bar.querySelector("#spPrev").click()); act("nexttrack", () => bar.querySelector("#spNext").click());
    act("seekto", d => { if (isFinite(d.seekTime)) au.currentTime = d.seekTime; });
  } catch (_) {}
}
/* The title, and the line under it: the project and track, or whose song it is. */
function spSubFor(it) {
  if (!it) return "";
  if (it.projectId) return it.label || "";
  const who = it.singleOwner && spProfiles[it.singleOwner] ? displayLabel(it.singleOwner, spProfiles) : "", label = it.label && it.label !== "Single" ? it.label : "";
  return who ? (label && !label.includes(who) ? who + " · " + label : who) : label;
}
/* A song from another service, as something the player can play. named: what it's called when it's kept. */
const outItem = (e, title, by, named) => ({ src: e.src, out: e, title: title || kindOf(e), named: named || title || "", cover: "", projectId: "", songId: "", trackId: null, label: by && by !== kindOf(e) ? `${by} · ${homeOf(e)}` : homeOf(e), singleOwner: "", singleId: "", postId: "" });
/* Their player sits where the cover goes, in the strip and in the full player. It's laid over that spot instead of being put
   in it: moving a frame from one place in the page to another starts it again. */
function spOutLook(e) {
  const bar = $("#spBar"), on = !!e; if (!bar) return; bar.classList.toggle("out", on); bar.dataset.from = on ? e.name : ""; bar.classList.toggle("nokeys", on && !works(e)); bar.classList.toggle("many", on && !["song", "episode", "video"].includes(e.kind)); bar.classList.toggle("noloud", on && !loud(e)); bar.classList.toggle("video", on && e.name === "YouTube");
  if (on) bar.style.setProperty("--theirs", (e.name === "Spotify" ? 352 : e.h) + "px"); document.body.classList.toggle("sp-out", on); if (on) document.body.style.setProperty("--strip", ({ Spotify: 80, SoundCloud: 116, YouTube: 200 }[e.name] || 150) + "px"); const full = bar.querySelector("#spFull"); if (on && full.dataset.tab && full.dataset.tab !== "queue") spSetTab("queue"); spPlaceOut();
}
function spPlaceOut() {
  const bar = $("#spBar"), out = bar && bar.querySelector("#spOut"); if (!out || bar.hidden || !bar.classList.contains("out")) return;
  /* A video needs 200 pixels. Where there's room it stands on the strip, so the strip can stay as low as ever (up). */
  const big = bar.classList.contains("is-full"), up = bar.classList.contains("video") && matchMedia("(min-width:641px)").matches; bar.classList.toggle("up", up); document.body.classList.toggle("sp-up", up);
  const b = bar.getBoundingClientRect(), at = up && !big ? { left: document.documentElement.clientWidth - 370, top: b.top - 208, width: 356, height: 200 } : bar.querySelector(big ? "#spFvCover" : "#spBarMetaTap").getBoundingClientRect(); if (!at.width) return;
  for (const [k, v] of Object.entries({ left: at.left - b.left, top: at.top - b.top, width: at.width, height: at.height })) out.style[k] = Math.round(v) + "px";
}
/* What's playing, as the library would keep it. A project's songs stay in the project. */
const spEntry = it => it.out ? keepLink(it.out, it.named) : it.projectId ? null : it.postId || (it.singleId && it.singleOwner) ? { ...(it.postId ? { id: "p_" + it.postId, postId: it.postId } : { id: "s_" + it.singleId, singleId: it.singleId }), title: it.title || "", owner: it.singleOwner || "" } : null;
/* Recently played: five seconds in, once each time it comes on. This browser only. */
const recent = () => lately(kept, "sp_lately_" + email); let spNoted = "";
function spNote(au) { if (!spNow || au.paused || !(au.currentTime >= 5) || spNoted === spNow.src) return; spNoted = spNow.src; const s = spEntry(spNow); if (s && email) recent().add(s); }
/* Sleep timer. A player that can't be paused from here is closed. */
const sleepy = sleeper(() => { const au = spAu(); if (!au || au.paused) return; if ($("#spBar").classList.contains("nokeys")) hideSpBar(true); else au.pause(); toast("Sleep timer: the music's paused."); });
document.addEventListener("visibilitychange", () => { sleepy.check(); });
const SLEEP = [[15, "15 minutes"], [30, "30 minutes"], [45, "45 minutes"], [60, "1 hour"], ["end", "End of this song"]];
/* The full player's own menu, written each time it's opened. timer: the sleep timer's choices. */
function spMenu(timer) {
  const it = spNow || {}, s = spEntry(it), says = sleepy.says(), who = !it.out && lowerEm(it.singleOwner);
  if (timer) return `<p class="note sp-sleeps">${says || "Pause the music after"}</p>${SLEEP.map(([k, t]) => `<button type="button" data-spsleep="${k}">${t}</button>`).join("")}${says ? '<button type="button" data-spsleep="off">Turn off</button>' : ""}`;
  return `${s ? `<button type="button" data-tolist="${esc(keepable(s))}">Add to playlist</button>${placeBtns(s)}` : ""}${who && who !== email ? `<a href="${esc(profileHref(who))}">View profile</a>` : ""}${it.projectId ? `<a href="#/p/${esc(it.projectId)}">Go to project</a>` : ""}<button type="button" data-spsleep="">Sleep timer${says ? `<small>${says}</small>` : ""}</button>`;
}
function wireSpMenu(bar) {
  const d = bar.querySelector(".sp-more .post-more"), m = d.querySelector(".post-menu"), fit = () => { m.style.maxHeight = ""; const over = m.getBoundingClientRect().bottom - (innerHeight - 8); if (over > 0) m.style.maxHeight = Math.max(120, Math.round(m.offsetHeight - over)) + "px"; };
  const lit = () => d.classList.toggle("on", sleepy.on());
  d.querySelector("summary").addEventListener("click", () => { if (!d.open) m.innerHTML = spMenu(); }); d.addEventListener("toggle", () => { lit(); if (d.open) fit(); });
  m.addEventListener("click", ev => {
    const b = ev.target.closest("button,a"); if (!b || b.dataset.tolist !== undefined) return; const k = b.dataset.spsleep;
    if (k === undefined) { d.open = false; return void spOpenFull(false); } /* off to another page: the player steps aside */
    if (k === "") { ev.stopPropagation(); m.innerHTML = spMenu(true); fit(); return void m.querySelector("button").focus(); }
    d.open = false; if (k === "off") sleepy.off(); else if (k === "end") sleepy.atEnd(); else sleepy.after(+k); lit(); toast(k === "off" ? "Sleep timer's off." : sleepy.says() + ".");
  });
}
function paintSpNames() {
  const bar = $("#spBar"), it = spNow; if (!bar || !it) return;
  const put = (s, v) => { const el = bar.querySelector(s); if (el && el.textContent !== v) el.textContent = v; };
  const p = it.projectId && projects.find(x => x.id === it.projectId);
  put("#spBarTitle", it.title || "song"); put("#spFvTitle", it.title || "song");
  const k = bar.querySelector("#spKeep"), s = spEntry(it); k.hidden = !s; if (s) { k.dataset.keep = keepable(s); paintKeep(k); }
  put("#spBarSub", spSubFor(it)); put("#spFvSub", spSubFor(it)); { const m = bar.querySelector("#spFvMade"); if (m) m.hidden = !madeHere.has(it.src); } spWrongShow(false); put("#spFvFrom", p ? p.name || "" : it.out ? (bar.classList.contains("finding") ? "Finding it on " : "Playing from ") + spHome(it) : "Now playing");
}
/* The album view plays its own running order: one file a track, nothing that was cut. */
function spAlbumQueue(pid) {
  const p = projects.find(x => x.id === pid); if (!p || pj.id !== pid || !pj.album) return [];
  const all = spProjectQueue(p, pj.tracks, pj.songs);
  return pj.album.map(a => { const it = all.find(x => x.songId === a.id); return it && { ...it, label: (p.name || "") + " · Track " + a.n }; }).filter(Boolean);
}
/* What an outside song is playing in. Until its video is found, the space for it. */
const SPACE = { name: "YouTube", kind: "video", h: 200 }, spFrom = it => !it.out ? null : spVia.get(it.src) || (finds(it.out) ? SPACE : it.out);
const NO_VIDEO = { none: "It isn't on YouTube, so this one's from Apple Music.", full: "Today's YouTube lookups are used up, so this one's from Apple Music. More tomorrow.", you: "You've looked up a lot of new songs today, so this one's from Apple Music. More tomorrow.", down: "Couldn't look it up on YouTube, so this one's from Apple Music." };
let spLooks = 0, spSpare = [], spSkips = 0, spOnward = false, spCame = false; /* spare: other videos of the same song. onward, came: the queue got here by itself */
async function spBring(item, start) {
  const bar = $("#spBar"), turn = ++spLooks, e = spFrom(item); spCame = spOnward; spOnward = false; if (!spCame) spSkips = 0; bar.classList.remove("finding"); spSpare = [];
  if (e !== SPACE) return theirs.load(e, start, item.src);
  theirs.close(); theirs.dataset.src = item.src; bar.classList.add("finding"); const say = document.createElement("p"); say.className = "sp-finding"; say.textContent = "Finding it on YouTube…"; bar.querySelector("#spOut").replaceChildren(say);
  let got; try { got = await (await finding()).find(item.out, item.named || item.title); } catch (_) { got = { ids: [], why: "down" }; }
  if (turn !== spLooks || spState.src !== item.src) return; bar.classList.remove("finding");
  if (got.ids.length) { spSpare = got.ids.slice(1); spVia.set(item.src, video(got.ids[0])); spShowVia(item, start); } else spNoVideo(item, got.why);
}
function spShowVia(item, start) { spOutLook(spFrom(item)); theirs.load(spFrom(item), start, item.src); theirs.volume = spVolStored(); if (start) theirs.play(); paintSpNames(); paintSpBar(); paintSpQueue(); }
/* A queue goes on to the next. One someone pressed opens in Apple's own player. */
function spNoVideo(item, why) {
  if (spCame && spSkips++ < 3) { const from = spHome(item), next = spStep(1); if (next) { toast(why === "none" ? `Skipped ${item.title}. It isn't on YouTube.` : `Skipped ${item.title}. It couldn't be looked up.`); spOnward = true; spLoadItem(next, spFlows(from, spHome(next))); return; } }
  if (!finds(item.out)) return toast("YouTube doesn't let that one play here. Open it on YouTube instead.", true);
  spVia.set(item.src, item.out); spPoor.add(item.src); toast(NO_VIDEO[why] || NO_VIDEO.down); spShowVia(item, false);
}
/* Wrong song? The person pastes the right video, and this device remembers it. */
function spWrongShow(open) {
  const bar = $("#spBar"), b = bar.querySelector("#spWrong"), had = bar.querySelector("#spRight"), it = spNow; b.hidden = !it || !it.out || !finds(it.out); b.setAttribute("aria-expanded", !!open);
  if (!open || b.hidden) { if (had && (b.hidden || open === null || had.dataset.src !== it.src)) had.remove(); return; } if (had) return;
  const f = document.createElement("form"); f.id = "spRight"; f.dataset.src = it.src; f.innerHTML = `<label>Paste the right video's link<input type="text" inputmode="url" maxlength="1000" placeholder="youtube.com/…" autocomplete="off" spellcheck="false"></label><p class="msg bad" role="status" hidden></p><a href="https://www.youtube.com/results?search_query=${encodeURIComponent(it.named || it.title)}" target="_blank" rel="noopener noreferrer">Find it on YouTube</a>`; b.after(f);
  const input = f.querySelector("input"), says = f.querySelector(".msg"); input.focus({ preventScroll: true }); f.onsubmit = ev => ev.preventDefault();
  input.oninput = async () => {
    const e = embedOf(input.value.trim()), ok = e && e.name === "YouTube" && e.kind === "video", id = ok && new URL(e.page).searchParams.get("v"); says.hidden = ok || !input.value.trim(); says.textContent = "That isn't a link to a video on YouTube."; if (!ok || spNow !== it) return;
    (await finding()).pick(it.out.page, id); spLooks++; spSpare = []; spVia.set(it.src, video(id)); spPoor.delete(it.src); $("#spBar").classList.remove("finding"); spShowVia(it, true); spWrongShow(null); toast("Got it. This device will play that one from now on.");
  };
}
/* Its owner doesn't let that video play on other sites. */
function spRefused() { const item = spNow; if (!item || !item.out) return; const id = spSpare.shift(); if (id) { spVia.set(item.src, video(id)); return spShowVia(item, true); } spNoVideo(item, "none"); }
function spLoadItem(item, autoplay) {
  if (!item || !item.src) return; spLyrSet();
  if (autoplay !== false) spAsk++;
  const bar = ensureSpBar();
  const own = bar.querySelector("#spAudio"), au = item.out ? theirs : own; /* one or the other, never both */
  if (!item.out) theirs.close(); else if (own.dataset.src) { own.pause(); own.dataset.src = ""; own.removeAttribute("src"); own.load(); } /* emptied, so a keyboard's play key can't start it under theirs */
  if (au.dataset.src !== item.src) { spLyrOverride = null; spSyncOn = false; spSyncIdx = -1; }
  spLyrics = []; spLyricKey = null;
  spFeedback = []; spFeedbackKey = null;
    if (item.projectId && item.songId) {
    spLyricKey = item.projectId + "/" + item.songId;
    spFeedbackKey = spLyricKey;
  } else if (item.singleOwner && item.singleId) {
    /* v30.9.2: singles key like "@owner/singleId" — lyrics + feedback load
       from the singles doc, exactly the parity project songs have. */
    spLyricKey = "@" + item.singleOwner + "/" + item.singleId;
    spFeedbackKey = spLyricKey;
  } else if (item.singleOwner && item.postId) {
    spLyricKey = "post/" + item.postId;
    spFeedbackKey = spLyricKey;
  }
  if (spLyricKey || item.singleOwner) spEnsurePinProfiles().then(paintSpNames); /* names, and pins in their author's colour */
  spState.lastSrc = item.src; spState.lastTitle = item.title || "song";
  spState.src = item.src; spState.title = item.title || "song";
  spNow = item; paintSpNames();
  const art = item.cover ? `<img src="${esc(item.cover)}" alt="" referrerpolicy="no-referrer">` : `<span class="emptycover">${(item.out && SOCIAL_SVG[spHome(item).toLowerCase()]) || "♪"}</span>`;
  ["#spBarCover", "#spFvCover"].forEach(s => { const el = bar.querySelector(s); if (el && el._art !== art) { el._art = art; el.innerHTML = art; } });
  const glow = bar.querySelector("#spGlow"); if (glow._art !== item.cover) { glow._art = item.cover; glow.innerHTML = item.cover ? `<img src="${esc(item.cover)}" alt="" referrerpolicy="no-referrer">` : ""; }
  bar.hidden = false; if (item.out && theirs.dataset.src !== item.src && spPoor.delete(item.src)) spVia.delete(item.src); spOutLook(spFrom(item));
  document.body.classList.add("sp-on");
  if (au.dataset.src !== item.src) {
    if (item.out) spBring(item, autoplay !== false); else { au.src = (off && off.localOf(item.src)) || item.src; au.dataset.src = item.src; }
    ["#spSeek", "#spSeekFull"].forEach(sel => { const s = bar.querySelector(sel); if (s) { s.value = "0"; s.style.setProperty("--fill", "0%"); } });
  }
  au.volume = spVolStored();
    if (spLyricKey) {
    const parts = spLyricKey.split("/");
    spLoadLyrics(parts[0], parts[1]);
    spLoadFeedback(parts[0], parts[1]);
  } else { paintSpLyrics(); paintSpFeedback(); } /* v30.9.2: single lanes branch inside spLoadLyrics/spLoadFeedback */
  paintSpBar(); paintSpQueue(); spShowCurrent();
  spLockScreen(item, bar, au);
  if (autoplay !== false) {
    au.play().then(() => { spState.playing = true; paintSpBar(); }).catch(() => { spState.playing = false; paintSpBar(); });
  }
}
/* v30.9.16: a song file was removed/deleted (project song, single or post)
   while it sat in the player queue. The queue item carried the old Storage
   URL and the <audio> element kept happily streaming it, so the "removed"
   song played on - and skipping away and back replayed it from the stale
   queue entry. Purge every queue item for this song: if the removed song
   is the one loaded, playback stops and the NEXT track takes its place
   (or the player closes when nothing is left); if it's queued later, it
   simply leaves the queue. Matches by song identity first, then by src,
   so both lanes (project song doc id / single+post ids) are covered. */
function spPurgeQueueForSong(match) {
  if (!match || !spQueue.length) return;
  const sameSong = it => (match.songId && it.songId === match.songId)
    || (match.singleId && it.singleId === match.singleId)
    || (match.postId && it.postId === match.postId)
    || (match.src && it.src && it.src === match.src);
  const hits = spQueue.map((it, i) => sameSong(it) ? i : -1).filter(i => i >= 0);
  if (!hits.length) return;
  const wasCurrent = hits.includes(spIndex);
  const wasPlaying = (() => { const b = $("#spBar"); const a = b && spAu(); return !!(a && !a.paused); })();
  spQueue = spQueue.filter(it => !sameSong(it));
  if (!spQueue.length) { hideSpBar(true); return; }
  if (wasCurrent) {
    const nextIdx = Math.min(Math.max(spIndex, 0), spQueue.length - 1);
    spIndex = -1; /* force spLoadItem's src-swap branch */
    spSetQueue(spQueue, spQueue[nextIdx].src);
    spLoadItem(spQueue[nextIdx], wasPlaying);
    try { paintSpQueue(); } catch (_) {}
    return;
  }
  /* removed song was elsewhere in the queue: keep the loaded track, fix indices */
  const curSrc = spQueue.findIndex(it => it.src === spState.src);
  if (curSrc >= 0) spIndex = curSrc;
  spPlayOrder = spPlayOrder.filter(pos => !hits.includes(pos)).map(pos => pos - hits.filter(h => h < pos).length);
  if (spPlayOrder.length !== spQueue.length) spPlayOrder = spQueue.map((_, i) => i);
  const posOfCur = spPlayOrder.indexOf(spIndex);
  spOrderPos = posOfCur >= 0 ? posOfCur : spIndex;
  try { paintSpQueue(); paintSpBar(); } catch (_) {}
}
function playSong(src, title, coverUrl) {
  if (!src) return;
    spNewQueue([{ src, title: title || "song", cover: coverUrl || "", projectId: "", songId: "", trackId: null, label: "", singleOwner: "", singleId: "", postId: "" }], src);
  spLoadItem(spQueue[spIndex], true);
}
function ensureSpBar() {
  let bar = $("#spBar");
  if (bar) return bar;
  bar = document.createElement("div");
  bar.id = "spBar";
  bar.className = "sp-bar";
  bar.hidden = true;
  const btn = (id, cls, label, ico, extra = "") => `<button type="button" class="${cls}" id="${id}" aria-label="${label}" title="${label}"${extra}>${spIco(ico)}</button>`;
  const seek = (id, pins) => `<span class="sp-seekwrap"><input type="range" class="sp-seek" id="${id}" min="0" max="100" value="0" step="0.1" aria-label="Seek"><span class="sp-fb-pins" id="${pins}"></span><div class="sp-pin-pop" hidden></div></span>`;
  bar.innerHTML = `<div class="sp-mini">
      <div class="sp-bar-meta" id="spBarMetaTap" role="button" tabindex="0" aria-label="Open full player"><span class="sp-bar-cover" id="spBarCover"></span><span class="sp-bar-text"><span class="sp-bar-title" id="spBarTitle"></span><span class="sp-bar-sub" id="spBarSub"></span></span></div>
      <div class="sp-mid">
        <div class="sp-btns">${btn("spShuffleMini", "sp-mode sp-mode-mini", "Shuffle", SP_SHUFFLE, ' aria-pressed="false"')}${btn("spPrev", "sp-nav", "Previous track", SP_PREV)}${btn("spPlay", "sp-play", "Play", SP_PLAY)}${btn("spNext", "sp-nav", "Next track", SP_NEXT)}${btn("spRepeatMini", "sp-mode sp-mode-mini", "Repeat off", SP_REPEAT)}</div>
        <div class="sp-line"><span class="sp-time" id="spTime">0:00</span>${seek("spSeek", "spPinsMini")}<span class="sp-time" id="spDur">0:00</span></div>
      </div>
      <div class="sp-side-btns">
        <span class="sp-volwrap">${btn("spMute", "sp-mute", "Mute", SP_VOL, ' aria-haspopup="true" aria-expanded="false"')}<span class="sp-volbox" id="spVolBoxMini" hidden><input type="range" class="sp-vol sp-vol-vert" id="spVol" min="0" max="100" value="85" step="1" aria-label="Volume"><span class="sp-volhint">0 = mute</span></span></span>
        ${btn("spExpand", "sp-expand", "Open full player", SP_UP)}${btn("spClose", "sp-close", "Close player", SP_X)}
      </div>
    </div>
    <div class="sp-full" id="spFull" data-tab="" hidden>
      <div class="sp-glow" id="spGlow" aria-hidden="true"></div>
      <div class="sp-full-top">${btn("spResizeBtn", "sp-icon", "Minimise player", SP_DOWN)}<span class="sp-full-from" id="spFvFrom"></span>${btn("spFullCloseBtn", "sp-icon", "Close player", SP_X)}</div>
      <div class="sp-full-body">
        <div class="sp-now">
          <div class="sp-full-cover" id="spFvCover"><span class="emptycover">♪</span></div>
          <div class="sp-full-meta"><div class="sp-full-title" id="spFvTitle"></div><div class="sp-full-sub" id="spFvSub"></div><div id="spFvMade" hidden>${madeTag({ made: "studio" })}</div><button type="button" class="keep-ic" id="spKeep" data-keep="" data-keepicon hidden></button><button type="button" class="link sp-wrong" id="spWrong" aria-expanded="false" aria-controls="spRight" hidden>Wrong song?</button><span class="sp-more">${moreMenu("More about this song", "")}</span></div>
          <div class="sp-seekrow">${seek("spSeekFull", "spPinsFull")}<div class="sp-times"><span class="sp-time" id="spTimeFull">0:00</span><span class="sp-time" id="spDurFull">0:00</span></div></div>
          <div class="sp-full-transport">${btn("spShuffleBtn", "sp-mode", "Shuffle", SP_SHUFFLE, ' aria-pressed="false"')}${btn("spPrevFull", "sp-navbig", "Previous track", SP_PREV)}${btn("spPlayFull", "sp-playbig", "Play", SP_PLAY)}${btn("spNextFull", "sp-navbig", "Next track", SP_NEXT)}${btn("spRepeatBtn", "sp-mode", "Repeat off", SP_REPEAT)}</div>
          <div class="sp-volrow">${btn("spMuteFull", "sp-mute", "Mute", SP_VOL)}<input type="range" class="sp-vol sp-volfull" id="spVolFull" min="0" max="100" value="85" step="1" aria-label="Volume"></div>
        </div>
        <div class="sp-side">
          <div class="sp-tabs" role="tablist"><button type="button" class="sp-tab" data-sptab="queue" role="tab">Queue</button><button type="button" class="sp-tab" data-sptab="lyrics" role="tab">Lyrics</button><button type="button" class="sp-tab" data-sptab="feedback" role="tab">Feedback</button></div>
          <div class="sp-queue sp-panel" id="spQueue" hidden></div>
          <div class="sp-lyr-top" id="spLyrTop" hidden></div>
          <div class="sp-lyrics sp-panel" id="spLyrics" hidden></div>
          <div class="sp-feedback sp-panel" id="spFeedback" hidden></div>
        </div>
      </div>
    </div>
    <div class="sp-out" id="spOut"></div>
    <audio id="spAudio" preload="metadata"></audio>`;
  document.body.appendChild(bar);
  wireSpBar(bar);
  return bar;
}
const spWide = () => window.matchMedia("(min-width:801px)").matches; /* room for a list beside the song */
function spOpenFull(open) {
  const bar = $("#spBar"), full = bar && bar.querySelector("#spFull");
  if (!full) return;
  const want = open === undefined ? full.hidden : !!open;
  full.hidden = !want;
  bar.classList.toggle("is-full", want);
  document.body.classList.toggle("sp-full-open", want);
  spHidePinPops(bar);
  if (!want) return spPlaceOut();
  spSetTab(full.dataset.tab || (spWide() ? "queue" : "")); spPlaceOut();
  paintSpBar(); paintSpQueue(); paintSpLyrics(); paintSpFeedback(); spShowCurrent();
}
window.addEventListener("resize", () => { const full = $("#spFull"); if (full && !full.hidden && !full.dataset.tab && spWide()) spSetTab("queue"); });
function spLiveSyncEnterKeydown(ev) {
  if (!spSyncOn || spSyncIdx < 0 || ev.key !== "Enter") return;
  const t = ev.target;
  const tag = (t && t.tagName) || "";
  if ((tag === "TEXTAREA" && !t.matches(".sp-lyr-text")) || tag === "SELECT" || (t && t.isContentEditable)) return;
  const bar = $("#spBar"); const lyr = bar ? bar.querySelector("#spLyrics") : null;
  if (!bar || bar.hidden || !lyr || lyr.hidden) return;
  ev.preventDefault(); ev.stopPropagation();
  spStampAtPlayhead(spSyncIdx);
}
document.addEventListener("keydown", spLiveSyncEnterKeydown, { capture: true });
/* v30.9.4: Space = play/pause, everywhere on the site (when a track is
   loaded and you're not typing). v30.9.10: Enter is the Live sync stamp key
   (spLiveSyncEnterKeydown above) and Space stays play/pause even while
   syncing, so pausing mid-sync never stamps a line by accident.
   Space on a focused BUTTON still clicks that button (native behaviour),
   so this only fires from neutral targets; range sliders keep native
   arrow keys. */
function spSpacePlayPause(ev) {
  if (ev.key !== " " && ev.code !== "Space") return;
  const bar = $("#spBar"); if (!bar || bar.hidden) return;
  const au = spAu(); if (!au || !au.src) return;
  const el = ev.target;
  const tag = (el && el.tagName) || "";
  if (tag === "INPUT" || tag === "TEXTAREA" || (el && el.isContentEditable)) return;
  if (tag === "BUTTON" || tag === "A" || (el && el.closest && el.closest("button,a"))) return;
  ev.preventDefault();
  spToggle();
}
document.addEventListener("keydown", spSpacePlayPause);
function spSetTab(tab) {
  const bar = $("#spBar"), full = bar && bar.querySelector("#spFull"); if (!full) return;
  full.dataset.tab = tab; /* "" is the big cover, on phones */
  bar.querySelectorAll("[data-sptab]").forEach(b => { const on = b.dataset.sptab === tab; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
  [["queue", "#spQueue"], ["lyrics", "#spLyrics"], ["feedback", "#spFeedback"]].forEach(([k, s]) => { bar.querySelector(s).hidden = k !== tab; });
  spPlaceOut(); if (tab === "queue") { paintSpQueue(); spShowCurrent(); }
  if (tab === "lyrics") paintSpLyrics(); else spLyrTopShow("");
  if (tab === "feedback") { paintSpFeedback(); paintSpBar(); } /* pins repaint in the author's colour */
}
function spPinKey() {
  const bar0 = $("#spBar"); const au0 = bar0 && spAu();
  const dur0 = au0 && isFinite(au0.duration) ? Math.round(au0.duration) : 0;
    const bucket = dur0 ? Math.round(dur0 / 5) : 0; /* v30.9.2: duration settles within a few seconds — repaint once it buckets up so pins land at true positions */
  return bucket + "|" + (spFeedback || []).map(f => f.id).join(",");
}
function spHidePinPops(bar) {
  (bar || $("#spBar") || document).querySelectorAll(".sp-pin-pop").forEach(p => { p.hidden = true; p.innerHTML = ""; });
}
function spShowPinPop(bar, wrap, f) {
  const pop = wrap ? wrap.querySelector(".sp-pin-pop") : null;
  if (!pop || !f) return;
  const au = spAu();
  const p = spLyricProject();
    const canDel = spMediaDeleteAuth(f); /* v30.9.2: author or parent owner (project owner / single owner) */
  pop.innerHTML = `<div class="sp-pin-pop-time">${esc(fmtClock(Number(f.at) || 0))}</div><div class="sp-pin-pop-body"><div class="sp-fb-who">${esc(f.byName || f.by || "")} <span>· ${esc(fmtWhen(f.createdAt))}</span></div><div class="sp-pin-pop-text">${esc(f.text || "")}</div></div><div class="sp-pin-pop-btns"><button type="button" class="small hot" data-pinpopjump>Jump here</button>${canDel ? `<button type="button" class="small danger" data-pinpopdel>Delete</button>` : ""}</div>`;
  pop.hidden = false;
  const at = Number(f.at) || 0;
  const dur = au && isFinite(au.duration) ? au.duration : 0;
  let left = dur ? (at / dur) * 100 : 50;
  /* centred on its dot, but never past either end of the line: the column beside it cuts off what sticks out */
  const line = wrap.getBoundingClientRect(), half = pop.offsetWidth / 2;
  const edge = line.width >= pop.offsetWidth ? [half, line.width - half] : [8 + half - line.left, window.innerWidth - 8 - half - line.left];
  pop.style.left = Math.max(edge[0], Math.min(edge[1], line.width * left / 100)) + "px";
  const jump = pop.querySelector("[data-pinpopjump]");
  if (jump) jump.onclick = () => { if (au) { au.currentTime = at; paintSpBar(); } spHidePinPops(bar); };
  const del = pop.querySelector("[data-pinpopdel]");
  if (del) del.onclick = async () => {
    if (!spLyricKey || !confirmClick(del, "Delete this note?")) return;
        const fid = f.id;
    try {
      await deleteDoc(spFeedbackRef(fid)); bell("drop", spFeedbackAbout(fid)[0], "comments", { key: fid });
      spFeedback = spFeedback.filter(x => x.id !== fid);
      spHidePinPops(bar); paintSpFeedback(); paintSpBar();
      toast("Note deleted.");
    } catch (e) { toast(errText(e), true); }
  };
}
function spPaintPins(bar) {
  /* v30.9.1: pins are interactive markers. Hover/focus/click opens a
     bubble with the full note (Jump here seeks, Delete for author/owner).
     Rebuilt only when the feedback set or duration changes — paint() runs
     every timeupdate tick and must not wipe a bubble mid-hover. */
  const au = spAu();
  const key = spPinKey();
  if (bar._pinKey === key) return;
  bar._pinKey = key;
  const dur = au && isFinite(au.duration) ? au.duration : 0;
  ["#spPinsMini", "#spPinsFull"].forEach(sel => {
    const pins = bar.querySelector(sel);
    if (!pins) return;
    const wrap = pins.closest(".sp-seekwrap");
    pins.innerHTML = (spFeedback || []).map(f => {
      const at = Number(f.at) || 0;
      if (!dur) return "";
      const left = Math.max(0, Math.min(100, (at / dur) * 100));
            return `<button type="button" class="sp-fb-pin" style="left:${left}%;--pin:${spAvatarColor(f.by)}" data-fbpin="${esc(f.id || "")}" data-fbat="${at}" aria-label="Feedback at ${esc(fmtClock(at))}: ${esc((f.text || "").slice(0, 60))}" title="Feedback at ${esc(fmtClock(at))}"></button>`;
    }).join("");
    pins.querySelectorAll("[data-fbpin]").forEach(b => {
      const f = (spFeedback || []).find(x => x.id === b.dataset.fbpin) || { at: Number(b.dataset.fbat) || 0, text: "", by: "", id: b.dataset.fbpin };
      let hideTimer = null;
      const show = () => { if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; } spHidePinPops(bar); spShowPinPop(bar, wrap, f); };
      b.onmouseenter = show;
      b.onfocus = show;
      b.onmouseleave = () => { hideTimer = setTimeout(() => spHidePinPops(bar), 350); };
      b.onblur = () => { hideTimer = setTimeout(() => spHidePinPops(bar), 350); };
      b.onclick = ev => { ev.stopPropagation(); show(); const t = Number(b.dataset.fbat); if (isFinite(t) && au) { au.currentTime = t; paintSpBar(); } };
      const pop = wrap ? wrap.querySelector(".sp-pin-pop") : null;
      if (pop) {
        pop.onmouseenter = () => { if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; } };
        pop.onmouseleave = () => { hideTimer = setTimeout(() => spHidePinPops(bar), 250); };
      }
    });
  });
}
function paintSpBar() {
  const bar = $("#spBar"); if (!bar || !bar._paint) return;
  bar._paint();
}
function wireSpBar(bar) {
  const own = bar.querySelector("#spAudio"), au = new Proxy(own, { get: (_, k) => { const a = spAu() || own, v = a[k]; return typeof v === "function" ? v.bind(a) : v; }, set: (_, k, v) => { (spAu() || own)[k] = v; return true; } }), playBtn = bar.querySelector("#spPlay"),
    seek = bar.querySelector("#spSeek"), seekF = bar.querySelector("#spSeekFull"),
    time = bar.querySelector("#spTime"), timeF = bar.querySelector("#spTimeFull"),
    muteBtn = bar.querySelector("#spMute"), muteBtnF = bar.querySelector("#spMuteFull"),
    vol = bar.querySelector("#spVol"), volF = bar.querySelector("#spVolFull"),
    closeBtn = bar.querySelector("#spClose"), expandBtn = bar.querySelector("#spExpand"),
    metaTap = bar.querySelector("#spBarMetaTap");
  au.volume = spVolStored();
  const paint = () => {
    const dur = isFinite(au.duration) ? au.duration : 0;
    const pct = dur ? (au.currentTime / dur) * 100 : 0;
    const put = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };
    put(time, fmtClock(au.currentTime)); put(timeF, fmtClock(au.currentTime)); put(bar.querySelector("#spDur"), fmtClock(dur)); put(bar.querySelector("#spDurFull"), fmtClock(dur));
    bar.classList.toggle("paused", au.paused);
    if (seek) { if (dur && document.activeElement !== seek) seek.value = String(pct); seek.style.setProperty("--fill", pct + "%"); }
    if (seekF) { if (dur && document.activeElement !== seekF) seekF.value = String(pct); seekF.style.setProperty("--fill", pct + "%"); }
    if (playBtn) { const _pp = au.paused ? 1 : 0; if (playBtn._spPlay !== _pp) { playBtn._spPlay = _pp; playBtn.innerHTML = spIco(_pp ? SP_PLAY : SP_PAUSE); } playBtn.setAttribute("aria-label", au.paused ? "Play" : "Pause"); }
    const playFull = bar.querySelector("#spPlayFull");
    if (playFull) { const _ppF = au.paused ? 1 : 0; if (playFull._spPlay !== _ppF) { playFull._spPlay = _ppF; playFull.innerHTML = spIco(_ppF ? SP_PLAY : SP_PAUSE); } playFull.setAttribute("aria-label", au.paused ? "Play" : "Pause"); }
    const volPct = Math.round((au.muted ? 0 : au.volume) * 100);
    { /* v30.9.17: only repaint the speaker icon when the muted state changes.
         paint() runs on every timeupdate; rewriting innerHTML each time thrashed
         the button's SVG child mid-tap and ate clicks ("needs a few clicks"). */
      const _mutedNow = !!(au.muted || au.volume === 0);
      [muteBtn, muteBtnF].forEach(b => {
        if (!b) return;
        if (b._spMuted !== _mutedNow) {
          b._spMuted = _mutedNow;
          b.innerHTML = spIco(_mutedNow ? SP_MUTE : SP_VOL);
          b.classList.toggle("is-muted", _mutedNow);
        }
        b.setAttribute("aria-label", au.muted ? "Unmute" : "Mute");
      });
    }
    [vol, volF].forEach(v => { if (v && document.activeElement !== v) v.value = String(volPct); if (v) v.style.setProperty("--vfill", volPct + "%"); });
    const sh = bar.querySelector("#spShuffleBtn");
    if (sh) { sh.classList.toggle("on", !!spShuffle); sh.setAttribute("aria-pressed", spShuffle ? "true" : "false"); sh.title = spShuffle ? "Shuffle on — random order" : "Shuffle off — tap for random order"; const _sl = sh.querySelector(".sp-mode-label"); if (_sl && _sl.textContent !== (spShuffle ? "Shuffle on" : "Shuffle")) _sl.textContent = spShuffle ? "Shuffle on" : "Shuffle"; }
    const shM = bar.querySelector("#spShuffleMini");
    if (shM) { shM.classList.toggle("on", !!spShuffle); shM.setAttribute("aria-pressed", spShuffle ? "true" : "false"); shM.title = spShuffle ? "Shuffle on — random order" : "Shuffle off — tap for random order"; }
    const rp = bar.querySelector("#spRepeatBtn");
    if (rp) {
      rp.classList.toggle("on", spRepeat !== "off");
      rp.classList.toggle("one", spRepeat === "one");
      rp.setAttribute("aria-label", spRepeat === "one" ? "Repeat one" : spRepeat === "all" ? "Repeat all" : "Repeat off");
      rp.title = spRepeat === "one" ? "Repeating this track — tap for off" : spRepeat === "all" ? "Repeat queue — tap for this track" : "Repeat off — tap to loop the queue";
      const _rl = rp.querySelector(".sp-mode-label"); const _rt = spRepeat === "one" ? "Repeat one" : spRepeat === "all" ? "Repeat all" : "Repeat";
      if (_rl && _rl.textContent !== _rt) _rl.textContent = _rt;
    }
    const rpM = bar.querySelector("#spRepeatMini");
    if (rpM) {
      rpM.classList.toggle("on", spRepeat !== "off");
      rpM.classList.toggle("one", spRepeat === "one");
      rpM.setAttribute("aria-label", spRepeat === "one" ? "Repeat one" : spRepeat === "all" ? "Repeat all" : "Repeat off");
      rpM.title = spRepeat === "one" ? "Repeating this track — tap for off" : spRepeat === "all" ? "Repeat queue — tap for this track" : "Repeat off — tap to loop the queue";
    }
    const qbox = bar.querySelector("#spQueue");
    if (qbox) qbox.querySelectorAll("[data-qi]").forEach(row => row.classList.toggle("on", Number(row.dataset.qi) === spIndex));
    spPaintPins(bar); spNote(au);
    spLyricsHighlight();
    document.querySelectorAll("[data-playbtn]").forEach(b => {
      const on = !!spState.src && b.dataset.src === spState.src && !au.paused;
      if (b._on === on) return;
      b._on = on;
      const lbl = b.querySelector(".rsplay-label"), metaEl = b.querySelector("[data-spmetajson]");
      b.classList.toggle("playing", on);
      b.innerHTML = spIco(on ? SP_PAUSE : SP_PLAY) + (lbl ? `<span class="rsplay-label">${esc(lbl.textContent)}</span>` : "") + (metaEl ? metaEl.outerHTML : "");
      b.setAttribute("aria-label", (on ? "Pause " : "Play ") + (b.dataset.title || "song"));
    });
    /* the album view marks the song that's on, and its big button follows */
    players.paint();
    document.querySelectorAll(".al-row,.lib-row").forEach(r => { const b = r.querySelector("[data-playbtn],.xs-go"); r.classList.toggle("now", !!b && !!spState.src && b.dataset.src === spState.src); });
    const ap = document.querySelector("[data-alplay]");
    if (ap) { const on = !au.paused && !!document.querySelector(".al-row.now,.lib-row.now"); if (ap._on !== on) { ap._on = on; ap.innerHTML = spIco(on ? SP_PAUSE : SP_PLAY) + (on ? "Pause" : "Play"); } }
  };
  [playBtn, bar.querySelector("#spPlayFull")].forEach(b => { if (b) b.onclick = e => { e.stopPropagation(); spToggle(); }; });
  [seek, seekF].forEach(s => {
    if (s) s.oninput = () => { if (isFinite(au.duration) && au.duration) au.currentTime = (s.value / 100) * au.duration; paint(); };
  });
  [vol, volF].forEach(v => {
    if (v) v.oninput = () => spSetVolume(Number(v.value) / 100);
  });
  if (muteBtnF) muteBtnF.onclick = () => { au.muted = !au.muted; paint(); }; /* v30.9.17: full-player speaker mutes; the compact speaker toggles the volume pop-up (wired once, below) */
  const goNext = () => {
    const item = spStep(1) || spRound(); if (item) spGoTo(item, item.src === spState.src);
  };
  const goPrev = () => {
    if (au.currentTime > 3) { au.currentTime = 0; paint(); return; }
    const was = spIndex, item = spStep(-1);
    if (item) spGoTo(item, item.src === spState.src && spIndex !== was);
    else { au.currentTime = 0; paint(); }
  };
  const n1 = bar.querySelector("#spNext"), n2 = bar.querySelector("#spNextFull");
  const p1 = bar.querySelector("#spPrev"), p2 = bar.querySelector("#spPrevFull");
  if (n1) n1.onclick = goNext;
  if (n2) n2.onclick = goNext;
  if (p1) p1.onclick = goPrev;
  if (p2) p2.onclick = goPrev;
  const toggleShuffle = () => {
    spShuffle = !spShuffle;
    spTake(queued.shuffle(spQ(), spShuffle)); paint();
    toast(spShuffle ? "Shuffle on — the queue plays in a random order." : "Shuffle off — back to tracklist order.");
  };
  const shBtn = bar.querySelector("#spShuffleBtn");
  if (shBtn) shBtn.onclick = toggleShuffle;
  const shBtnM = bar.querySelector("#spShuffleMini");
  if (shBtnM) shBtnM.onclick = toggleShuffle;
  const toggleRepeat = () => {
    spRepeat = spRepeat === "off" ? "all" : spRepeat === "all" ? "one" : "off";
    paintSpQueue(); paint();
    toast(spRepeat === "one" ? "Repeat one — this track loops." : spRepeat === "all" ? "Repeat all — the queue loops." : "Repeat off.");
  };
  const rpBtn = bar.querySelector("#spRepeatBtn");
  if (rpBtn) rpBtn.onclick = toggleRepeat;
  const rpBtnM = bar.querySelector("#spRepeatMini");
  if (rpBtnM) rpBtnM.onclick = toggleRepeat;
  /* v30.9.16: compact-bar volume is a vertical pop-up (rises above the bar)
     so shuffle/repeat fit without widening the bar. The speaker button
     toggles it; mute itself moves to dragging the slider to zero (the old
     button click muted). Full player keeps its horizontal slider + mute. */
  const volWrap = bar.querySelector(".sp-volwrap");
  const volBoxMini = bar.querySelector("#spVolBoxMini");
  const setVolPopup = open => {
    if (!volBoxMini || !muteBtn) return;
    volBoxMini.hidden = !open;
    muteBtn.setAttribute("aria-expanded", open ? "true" : "false");
  };
  if (muteBtn && volBoxMini) {
    /* v30.9.17 — popup toggle, rewritten for one-tap reliability:
       - pointerdown in CAPTURE phase (fires before any bar handler), and the
         speaker is explicitly excluded from the outside-close check, so a tap
         can never open-then-instantly-close;
       - stopPropagation keeps the tap away from the bar's own pointerdown
         listeners (pin pops etc.);
       - outside-close listens on the DOCUMENT, so taps anywhere (not just on
         the bar) close it, and it ignores presses inside the wrap;
       - slider pointerdown/click are stopped so dragging never closes it. */
    const toggleVolPopup = ev => {
      ev.stopPropagation();
      ev.preventDefault();
      setVolPopup(volBoxMini.hidden);
    };
    muteBtn.addEventListener("pointerdown", toggleVolPopup, true);
    muteBtn.addEventListener("click", ev => { ev.stopPropagation(); ev.preventDefault(); });
    const onEl = volBoxMini.querySelector("input[type=range]");
    if (onEl) {
      onEl.addEventListener("pointerdown", ev => ev.stopPropagation());
      onEl.addEventListener("click", ev => ev.stopPropagation());
    }
    volBoxMini.addEventListener("pointerdown", ev => { if (!onEl || !onEl.contains(ev.target)) ev.stopPropagation(); });
    document.addEventListener("pointerdown", ev => {
      if (volBoxMini.hidden) return;
      const t = ev.target;
      if (t === muteBtn || (muteBtn && muteBtn.contains(t))) return; /* the toggle handled it */
      if (volWrap && volWrap.contains(t)) return;
      if (!bar.contains(t)) { setVolPopup(false); return; }
      setVolPopup(false);
    }, true);
    document.addEventListener("keydown", ev => { if (ev.key === "Escape" && !volBoxMini.hidden) setVolPopup(false); });
  }
  if (expandBtn) expandBtn.onclick = () => spOpenFull(true);
    const resizeBtn = bar.querySelector("#spResizeBtn");
  if (resizeBtn) resizeBtn.onclick = ev => { ev.stopPropagation(); spOpenFull(false); }; /* back to the strip, still playing */
  document.addEventListener("keydown", ev => {
    if (ev.key !== "Escape" || !bar.classList.contains("is-full") || (volBoxMini && !volBoxMini.hidden)) return;
    const el = ev.target; if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.type !== "range") return;
    spOpenFull(false);
  });
  const fullCloseBtn = bar.querySelector("#spFullCloseBtn");
  if (fullCloseBtn) fullCloseBtn.onclick = ev => { ev.stopPropagation(); hideSpBar(true); }; /* v30.9.2: the full-screen header X strictly closes the player */
  bar.addEventListener("pointerdown", ev => {
    const pop = bar.querySelector(".sp-seekwrap .sp-pin-pop:not([hidden])");
    if (pop && !pop.contains(ev.target) && !ev.target.closest("[data-fbpin]")) spHidePinPops(bar);
  });
  if (metaTap) {
    metaTap.onclick = () => spOpenFull(true);
    metaTap.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); spOpenFull(true); } };
  }
  /* on a phone, pressing the open list's tab again goes back to the big cover */
  bar.querySelectorAll("[data-sptab]").forEach(b => { b.onclick = () => spSetTab(!spWide() && bar.querySelector("#spFull").dataset.tab === b.dataset.sptab ? "" : b.dataset.sptab); });
  if (closeBtn) closeBtn.onclick = () => hideSpBar(true);
  own.addEventListener("error", () => { /* say so, and let the next press try again */
    if (!own.dataset.src || bar.hidden) return;
    own.dataset.src = ""; spState.src = ""; spState.playing = false;
    toast("That song didn't load. Check your connection and try again.", true); paint();
  });
  own.addEventListener("loadedmetadata", paint);
  own.addEventListener("timeupdate", paint);
  /* Fifteen seconds in counts as listening, for For you. Once per song, until another one plays. */
  let heard = "";
  own.addEventListener("timeupdate", () => { const it = spQueue[spIndex]; if (it && !it.out && it.src !== heard && own.currentTime >= 15) { heard = it.src; if (it.singleOwner) learn("play", { kind: "song", authorEmail: it.singleOwner }); } });
  own.addEventListener("play", paint);
  own.addEventListener("pause", paint);
  own.addEventListener("volumechange", paint);
  const ended = () => {
    if (sleepy.ended()) { spState.playing = false; own.pause(); toast("Sleep timer: the music's paused."); return paint(); }
    if (spRepeat === "one") { au.currentTime = 0; au.play().catch(() => {}); paint(); return; }
    if (spLyrOverride === "edit" && $("#spLyrics") && $("#spLyrics").offsetWidth) { spState.playing = false; return paint(); } /* writing lyrics: stay on this song */
    const from = spHome(spNow), item = spStep(1), on = item && spFlows(from, spHome(item));
    if (item) { spOnward = true; spGoTo(item, item.src === spState.src, on); spOnward = false; if (!on) toast(`Next is from ${spHome(item)}. Press play when you're ready.`); }
    else { spState.playing = false; paint(); }
  };
  own.addEventListener("ended", ended); wireSpMenu(bar);
  bar.querySelector("#spWrong").onclick = () => spWrongShow(bar.querySelector("#spRight") ? null : true);
  theirs = setupDeck({ box: bar.querySelector("#spOut"), make: e => frameOf({ ...e, src: e.src + ({ SoundCloud: "&show_artwork=false&buying=false&sharing=false&liking=false&download=false&show_playcount=false", YouTube: "&origin=" + encodeURIComponent(location.origin) }[e.name] || "") }), changed: paint, ended, stuck: e => toast(e.name === "YouTube" ? "If it hasn't started, press play on the video." : `Press play on ${e.name}'s player in the bar to start it.`), refused: spRefused });
  const seen = new ResizeObserver(spPlaceOut); ["#spBarMetaTap", "#spFvCover", ".sp-full-meta", ".sp-now"].forEach(s => seen.observe(bar.querySelector(s)));
  ["wheel", "touchmove"].forEach(t => bar.querySelector("#spLyrics").addEventListener(t, spLyrLook, { passive: true }));
  bar.addEventListener("scroll", spPlaceOut, true); window.addEventListener("resize", spPlaceOut);
  bar._paint = paint;
  paint();
}
function hideSpBar(stop) {
  const bar = $("#spBar"); if (!bar) return;
  const au = spAu(); spLyrSet();
  if (stop && au) { try { au.pause(); au.currentTime = 0; } catch (_) {} } if (theirs) theirs.close(); /* v30.9.5 patch: closing the player resets playback — the next play starts from 0:00, never resumes mid-track */
    spSyncOn = false; spSyncIdx = -1; spLyrOverride = null; spPinColorNote = ""; spHidePinPops(bar);
  bar.hidden = true; spAsk++; spLooks++; bar.classList.remove("finding"); spOutLook(null);
  bar.classList.remove("is-full");
  const full = bar.querySelector("#spFull");
  if (full) full.hidden = true;
  document.body.classList.remove("sp-on");
  document.body.classList.remove("sp-full-open");
  spState.src = ""; spState.playing = false; if (spNow && spNow.out) spNow = null;
  spQueue = []; spIndex = -1; spPlayOrder = []; spOrderPos = -1;
  spLyrics = []; spLyricKey = null; spFeedback = []; spFeedbackKey = null;
  paintSpBar();
}
/* ---- timed lyrics ---- */
function spSortLyrics() {
  /* v30.9.1: editor lines may be unstamped (t:null) until Live sync stamps
     them — keep them, sorting stamped lines by time and leaving unstamped
     lines in place after the last stamp. */
  const clean = (spLyrics || []).filter(l => l && (typeof l.text === "string" || l.text != null)).map(l => {
    const hasT = typeof l.t === "number" && isFinite(l.t);
    const ask = l.ask ? { ask: true } : {}; /* a line to check */
    return hasT ? { t: Math.max(0, Number(l.t)), text: String(l.text || ""), ...ask } : { t: null, text: String(l.text || ""), ...(typeof l.was === "number" ? { was: l.was } : {}), ...ask };
  });
  const stamped = clean.filter(l => l.t === null ? false : true).sort((a, b) => a.t - b.t);
  const plain = clean.filter(l => l.t === null);
  spLyrics = stamped.concat(plain);
}
function spLyricsToText() {
  return (spLyrics || []).map(l => "[" + fmtClock(typeof l.t === "number" ? l.t : 0) + "] " + (l.text || "")).join("\n");
}
function spParseLrcTime(s) {
  const m = String(s || "").trim().match(/^\[(\d{1,2}):(\d{1,2})(?:\.(\d{1,3}))?\]/);
  if (!m) return null;
  const sec = Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number(m[3]) / Math.pow(10, m[3].length) : 0);
  return { t: sec, rest: String(s).slice(m[0].length) };
}
function spParsePastedLyrics(text) {
  const out = [];
  let lastT = 0;
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = spParseLrcTime(line);
    if (m) { out.push({ t: m.t, text: m.rest.trim() }); lastT = m.t; continue; }
    const mm = line.match(/^(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\s+(.+)$/);
    if (mm) { const t = Number(mm[1]) * 60 + Number(mm[2]) + (mm[3] ? Number(mm[3]) / Math.pow(10, mm[3].length) : 0); out.push({ t, text: mm[4] }); lastT = t; continue; }
    out.push({ t: lastT, text: line });
  }
  return out;
}
function spLyricProject() {
  if (!spLyricKey) return null;
  const pid = spLyricKey.split("/")[0];
  if (pid && pid.charAt(0) === "@") return null; /* v30.9.2: a single key ("@owner/singleId") has no project */
  return Array.isArray(projects) ? projects.find(x => x.id === pid) : null;
}
function spCanEditLyrics() {
  if (spSingleKey()) return spIsSingleOwner(); /* v30.9.2: the single's owner edits its lyrics */
  const p = spLyricProject();
  if (p) return typeof hasEditRole === "function" ? hasEditRole(p) : ["owner", "admin", "editor"].includes(roleOf(p));
  /* v30.9.4 project parity: a project song played from Home/feed (project
     doc not in the loaded list yet) still owns its lyric editor lane —
     the queue item proves it's a project song. Save still enforces
     hasEditRole/rules server-side; this gate only decides VISIBILITY so
     project tracks never strand editors in "No synced lyrics yet". */
  const it = spQueue[spIndex];
  return !!(it && it.projectId && it.songId);
}
/* ---- v30.9.2: solo-single parity ------------------------------
   A single (posts/{id} kind:"song", or users/{owner}/singles/{id}) plays
   through the exact same engine as a project track. Queue item:
   {src,title,cover,projectId:"",songId:"",trackId:null,label,
    singleOwner, singleId, postId}. Lyric/feedback paths branch on
    spSingleKey() = "@owner/singleId" (singles doc) or "post/postId"
    (post doc, used when the single shelf is unreachable). */
function spSingleKey() {
  if (!spLyricKey) return "";
  return spLyricKey.charAt(0) === "@" ? spLyricKey : "";
}
function spIsSingleOwner() {
  const k = spSingleKey();
  if (k) return k.slice(1).split("/")[0].toLowerCase() === String(email || "").toLowerCase();
  if (spLyricKey && spLyricKey.indexOf("post/") === 0) {
    const it = spQueue[spIndex];
    return !!(it && it.singleOwner && it.singleOwner.toLowerCase() === String(email || "").toLowerCase());
  }
  return false;
}
function spMediaKey() { return spLyricKey || ""; }
function spFeedbackRef(fid) {
  const k = spMediaKey();
  if (k.charAt(0) === "@") { const p = k.slice(1).split("/"); return doc(db, "users", p[0], "singles", p[1], "feedback", fid); }
  if (k.indexOf("post/") === 0) return doc(db, "posts", k.slice(5), "feedback", fid);
  const p = k.split("/"); return doc(db, "projects", p[0], "songs", p[1], "feedback", fid);
}
/* Whose song is playing, and what an alert about feedback on it says. */
function spFeedbackAbout(fid, at) {
  const it = spQueue[spIndex] || {}, proj = !it.singleOwner && projects.find(p => p.id === it.projectId);
  return [it.singleOwner || (proj && proj.owner) || "", { key: fid, postId: it.singleOwner ? it.postId : "", postKind: "feedback", postTitle: `${it.title || "your song"} · ${fmtClock(at || 0)}`, link: proj ? "#/p/" + proj.id : "#/profile" }];
}
function spFeedbackCollection() {
  const k = spMediaKey();
  if (k.charAt(0) === "@") { const p = k.slice(1).split("/"); return collection(db, "users", p[0], "singles", p[1], "feedback"); }
  if (k.indexOf("post/") === 0) return collection(db, "posts", k.slice(5), "feedback");
  const p = k.split("/"); return collection(db, "projects", p[0], "songs", p[1], "feedback");
}
function spMediaDeleteAuth(f) {
  if (!f) return false;
  if (f.by === email) return true;
  const sk = spSingleKey();
  if (sk) return sk.slice(1).split("/")[0].toLowerCase() === String(email || "").toLowerCase();
  if (spLyricKey && spLyricKey.indexOf("post/") === 0) {
    const it = spQueue[spIndex];
    return !!(it && it.singleOwner && it.singleOwner.toLowerCase() === String(email || "").toLowerCase());
  }
  const p = spLyricProject();
  return !!(p && p.owner === email);
}
function spAvatarColor(byEmail) { /* pins on the seek bar wear their author's avatar colour */
  const em = String(byEmail || "").toLowerCase(), pr = !em ? null : em === email ? myProfile : profOf(em, spProfiles);
  return avatarColour(pr) || (pr && pr.accent === "" ? "#cfcfd2" : "var(--acc,#d4ff00)");
}
async function spEnsurePinProfiles() {
  /* Best-effort refresh of the directory so pin colours are right even for
     authors whose profile has not been painted this session. */
  try {
    if (typeof loadProfiles === "function") {
      const m = await loadProfiles();
      if (m && typeof m === "object") spProfiles = { ...(spProfiles || {}), ...m };
    }
  } catch (_) {}
}
function spSingleQueueItems(ownerEm, postIdHint) {
  /* The owner's whole singles shelf, newest first — the single-play queue.
     Cards render shelf order (createdAt desc); the queue mirrors it so the
     row you tapped is immediately followed by the next tile down. */
  const list = Array.isArray(spSinglesShelf) ? spSinglesShelf : [];
  const out = [];
  list.forEach(s => {
    const src = audioSrcOf(s);
    if (!src) return;
    out.push({
      src, title: s.title || s.fileName || "song",
      storagePath: s.storagePath || "",
      cover: coverOf(s) || "",
      projectId: "", songId: "", trackId: null,
      label: (s.projectName ? s.projectName + " · " : "") + "Single",
      singleOwner: ownerEm || s.ownerEmail || "",
      singleId: s.id || "", postId: s.postId || (s.id === (postIdHint || "") ? postIdHint : "")
    });
  });
  return out;
}
async function spLoadLyrics(projectId, songId) {
  const key = projectId + "/" + songId;
  spLyrics = [];
  paintSpLyrics();
  if (spSingleKey()) { /* v30.9.2: single lyrics ride on the singles doc */
    try {
      const parts = spSingleKey().slice(1).split("/");
      const snap = await getDoc(doc(db, "users", parts[0], "singles", parts[1]));
      if (spLyricKey !== key) return;
      if (snap.exists()) {
        const d = snap.data() || {};
        if (Array.isArray(d.lyrics)) { spLyrics = d.lyrics; spSortLyrics(); }
        else if (typeof d.lyricsText === "string" && d.lyricsText.trim()) { spLyrics = spParsePastedLyrics(d.lyricsText); spSortLyrics(); }
      }
    } catch (_) {}
    spLyricsIn(key);
    return;
  }
  if (spLyricKey && spLyricKey.indexOf("post/") === 0) { /* v30.9.2: post-only lane */
    try {
      const snap = await getDoc(doc(db, "posts", spLyricKey.slice(5)));
      if (spLyricKey !== key) return;
      if (snap.exists()) {
        const d = snap.data() || {};
        if (Array.isArray(d.lyrics)) { spLyrics = d.lyrics; spSortLyrics(); }
        else if (typeof d.lyricsText === "string" && d.lyricsText.trim()) { spLyrics = spParsePastedLyrics(d.lyricsText); spSortLyrics(); }
      }
    } catch (_) {}
    spLyricsIn(key);
    return;
  }
  try {
    const snap = await getDoc(doc(db, "projects", projectId, "songs", songId));
    if (spLyricKey !== key) return;
    if (!snap.exists()) { paintSpLyrics(); return; }
    const d = snap.data() || {};
    if (Array.isArray(d.lyrics)) { spLyrics = d.lyrics; spSortLyrics(); }
    else if (typeof d.lyricsText === "string" && d.lyricsText.trim()) {
      spLyrics = spParsePastedLyrics(d.lyricsText);
      spSortLyrics();
    }
  } catch (_) {}
  spLyricsIn(key);
}
/* True once it's really saved. */
async function spSaveLyrics() {
  if (!spLyricKey) { toast("Open a song to save lyrics.", true); return false; }
  spSyncRest(); spLyrics = spLyrics.filter(l => typeof l.t === "number" && isFinite(l.t));
  spSortLyrics();
  const payload = { lyrics: spLyrics.map(l => ({ t: Number(l.t), text: String(l.text || "") })), lyricsText: spLyricsToText(), lyricsUpdatedAt: serverTimestamp(), lyricsUpdatedBy: email };
  if (spSingleKey()) { /* v30.9.2: the single's owner saves directly on the singles doc */
    if (!spIsSingleOwner()) { toast("Only the single's owner can save its lyrics.", true); return; }
    const parts = spSingleKey().slice(1).split("/");
    try {
      await updateDoc(doc(db, "users", parts[0], "singles", parts[1]), payload);
      toast("Timed lyrics saved."); return true;
    } catch (e) { toast(errText(e), true); }
    return false;
  }
  if (spLyricKey.indexOf("post/") === 0) { /* v30.9.2: post-only lane — author saves on the post doc */
    if (!spIsSingleOwner()) { toast("Only the single's owner can save its lyrics.", true); return; }
    try {
      await updateDoc(doc(db, "posts", spLyricKey.slice(5)), payload);
      toast("Timed lyrics saved."); return true;
    } catch (e) { toast(errText(e), true); }
    return false;
  }
  const parts = spLyricKey.split("/");
  const pid = parts[0], sid = parts[1];
  const p = spLyricProject();
  if (!p) { toast("Project not found.", true); return; }
  if (!spCanEditLyrics()) { toast("Only project editors can save lyrics.", true); return; }
    try {
    if (roleOf(p) === "owner") {
      await updateDoc(doc(db, "projects", pid, "songs", sid), payload);
      toast("Timed lyrics saved.");
    } else {
      await submitProposal(p, { type: "lyrics", trackId: null, data: { songId: sid, lyrics: payload.lyrics, lyricsText: payload.lyricsText }, summary: "Update timed lyrics" });
      toast("Lyrics sent to the owner for approval.");
    }
    return true;
  } catch (e) { toast(errText(e), true); }
  return false;
}
function spLyrTopShow(html) { const t = $("#spLyrTop"), b = $("#spLyrics"); if (!t || !b) return; const on = !!html && !b.hidden; t.hidden = !on; t.innerHTML = on ? html : ""; b.classList.toggle("has-top", on); b.classList.toggle("words", !b.hidden && spLyrMode === "view" && !!spLyricKey); }
/* Reading along: the line being sung is sharp and the rest go softer the further away they are. Scrolling by hand sharpens them all for a moment, and nothing jumps while that lasts. */
let spLyrHand = 0; const SP_HAND = 3500;
function spLyrLook() { spLyrHand = Date.now(); const b = $("#spLyrics"); if (!b || spLyrMode !== "view") return; b.classList.add("by-hand"); clearTimeout(spLyrLook.t); spLyrLook.t = setTimeout(() => { b.classList.remove("by-hand"); }, SP_HAND); }
function spLyricsHighlight() {
  const bar = $("#spBar"); if (!bar) return;
  const au = spAu();
  const box = bar.querySelector("#spLyrics");
  if (!au || !box || box.hidden) return;
  const t = isFinite(au.currentTime) ? au.currentTime : 0;
    let active = -1;
  spLyrics.forEach((l, i) => { if (typeof l.t === "number" && l.t <= t) active = i; });
  if (active < 0 && spLyrics.length) active = 0; /* v30.9.2: before the first stamp the first line is the focus */
  box.querySelectorAll("[data-lyridx]").forEach(row => {
    const on = Number(row.dataset.lyridx) === active;
    if (row.classList.contains("on") !== on) {
      row.classList.toggle("on", on);
      /* v30.9.1 viewer: keep the active line centred (Musixmatch focus). */
      if (on && spLyrMode === "view") {
        const br = box.getBoundingClientRect(), rr = row.getBoundingClientRect(), top = box.scrollTop + (rr.top - br.top) - (box.clientHeight / 2 - rr.height / 2), far = Math.abs(top - box.scrollTop) > box.clientHeight;
        if (Date.now() - spLyrHand > SP_HAND) box.scrollTo({ top, behavior: far || document.documentElement.classList.contains("sp-nomotion") || matchMedia("(prefers-reduced-motion:reduce)").matches ? "instant" : "smooth" });
      }
    }
  });
  if (spLyrMode === "view" && box._near !== active + "/" + box.childElementCount + spLyricKey) { box._near = active + "/" + box.childElementCount + spLyricKey; const l = [...box.querySelectorAll(".sp-lyr-vline")], at = l.findIndex(x => x.classList.contains("on")); l.forEach((x, i) => x.style.setProperty("--off", Math.min(4, Math.abs(i - at)))); }
  if (spSyncOn) {
    box.querySelectorAll("[data-lyrsync]").forEach(row => row.classList.toggle("sync", Number(row.dataset.lyrsync) === spSyncIdx));
  }
}
/* ---- auto sync, and lyrics written from the song: the box is lyric-ai.js, and it asks our own small server (lyrics/) ---- */
let lyricBox = null, lyricLines = null, lyricBoxAsked = false; /* lyricLines: splitting, joining and moving lines (lyric-lines.js) */
function lyricHelp() {
  if (lyricBox || lyricBoxAsked) return lyricBox; lyricBoxAsked = true;
  Promise.all([part("lyric-ai"), part("lyric-lines")]).then(([m, k]) => {
    lyricLines = k.lineTools({ get: () => spLyrics, set: l => { spLyrics = l; spSyncIdx = spNextUnstamped(); }, startOf: (l, i) => lyricBox.startOf(spLyricKey, l.map(x => x.text || ""), i), now: () => (spAu() || {}).currentTime || 0, play: t => { const au = spAu(); if (au) { au.currentTime = t; if (au.paused) au.play().catch(() => {}); } }, show: spLineTime, paint: () => paintSpLyrics(), toast });
    lyricBox = m.lyricAI({ at: LYRICS, token: () => auth.currentUser.getIdToken(), ears: () => part("vocals"), sync: () => part("lyric-sync"), esc, toast, confirmClick, paint: () => paintSpLyrics(),
      bytes: async it => { const r = await fetch((off && off.localOf(it.src)) || it.src, { cache: "no-store" }).catch(() => null); if (!r || !r.ok) throw new Error("The song couldn't be opened. Try again in a minute."); return r.arrayBuffer(); },
      done: (key, title) => { if (spLyricKey === key) spLyricsIn(key); else toast(`The lyrics for “${title}” are ready. Play it and open Lyrics to check them.`); } });
    paintSpLyrics();
  }).catch(() => { lyricBoxAsked = false; });
  return null;
}
/* 0:12.7: to a tenth, because that's how far a line gets moved. */
const spClock = t => { const n = Math.round(Math.max(0, t) * 10); return fmtClock(Math.floor(n / 10)) + (n % 10 ? "." + n % 10 : ""); };
const spAskText = () => { const n = spLyrics.filter(l => l.ask).length; return n ? `${n === 1 ? "1 line" : n + " lines"} to check, marked in orange. Press ▶ to hear it.` : ""; };
/* One row changed: its time, and whether it's still to check. */
function spLineTime(i) {
  const row = document.querySelector(`#spLyrics [data-lyridx="${i}"]`), l = spLyrics[i], note = document.querySelector("#spLyrics .sp-lyr-ask"); if (!row || !l) return;
  row.querySelector(".sp-lyr-timein").value = typeof l.t === "number" ? spClock(l.t) : ""; row.classList.toggle("ask", !!l.ask); if (note) { note.textContent = spAskText(); note.hidden = !note.textContent; }
}
/* Lyrics that were changed and not saved yet are held while another song plays, and come back with their song. */
const spLyrHeld = new Map(); let spLyrWas = null; /* what's saved, to tell */
const spLyrSum = () => JSON.stringify(spLyrics.map(l => [l.t, l.text])), spLyrDirty = () => !!spLyricKey && spLyrWas !== null && spLyrSum() !== spLyrWas;
function spLyrSet() { if (spLyrDirty() && spCanEditLyrics()) { spSyncRest(); spLyrHeld.set(spLyricKey, spLyrics); } spLyrWas = null; }
/* And through a refresh, in this tab only. */
addEventListener("pagehide", () => { try { const all = new Map(spLyrHeld); if (spLyrDirty() && spCanEditLyrics()) all.set(spLyricKey, spLyrics); if (email && all.size) sessionStorage.setItem("sp_lyrics", JSON.stringify([email, [...all]])); else sessionStorage.removeItem("sp_lyrics"); } catch (_) {} });
function spLyrBack() { try { const [who, all] = JSON.parse(sessionStorage.getItem("sp_lyrics") || "[]"); sessionStorage.removeItem("sp_lyrics"); if (who === email) for (const [k, l] of all) if (!spLyrHeld.has(k)) spLyrHeld.set(k, l); } catch (_) {} }
/* The song's lyrics are in. A draft that was finished meanwhile goes on top, to check and save. */
function spLyricsIn(key) {
  if (spLyricKey !== key) return; spLyrBack(); spLyrWas = spLyrSum(); const can = spCanEditLyrics(), draft = lyricBox && can && lyricBox.take(key), mine = can && spLyrHeld.get(key); spLyrHeld.delete(key);
  if (!draft && mine) { spLyrics = mine; spLyrOverride = "edit"; spSyncIdx = spNextUnstamped(); toast("Your unsaved lyrics are still here. Press Save lyrics to keep them."); }
  if (draft) { if (lyricLines) { lyricLines.song(key); lyricLines.keep(""); } spLyrics = draft; spSortLyrics(); spSyncOn = false; spSyncIdx = spNextUnstamped(); spLyrOverride = "edit"; toast("Done. Check the lines, then press Save lyrics."); }
  paintSpLyrics();
}
const spWords = () => spLyrics.filter(l => /[\p{L}\p{N}]/u.test(l.text || "")).length;
function spParsePlainLines(text) {
  /* A blank intro line sits on top for the instrumental. It starts at 0:00 by itself, so the first
     Enter in Live sync lands on the first real line, not on the blank (that put every line one late). */
  const body = String(text || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  return [{ t: 0, text: "" }].concat(body.map(txt => ({ t: null, text: txt })));
}
function spLyricsLinesFromText(text) {
  const raw = String(text || "");
  if (/^\s*\[\d{1,2}:\d{1,2}/m.test(raw)) return spParsePastedLyrics(raw);
  return spParsePlainLines(raw);
}
function spNextUnstamped() {
  return spLyrics.findIndex(l => typeof l.t !== "number");
}
/* Live sync on. A song that's already synced starts again from the top; each line remembers the time it had. */
function spSyncStart() {
  const again = spLyrics.length > 0 && spNextUnstamped() < 0;
  if (again) spLyrics = spLyrics.map((l, i) => !i && !String(l.text || "").trim() ? { t: 0, text: "" } : { t: null, text: l.text, was: l.t });
  spSyncOn = true; spSyncIdx = spNextUnstamped(); paintSpLyrics();
  if (again) toast("Syncing again from the top. Nothing changes until you save.");
}
/* Lines that weren't reached this time get their old time back, never before the last one that was. */
function spSyncRest() {
  let last = 0;
  spLyrics.forEach(l => { if (typeof l.t !== "number" && typeof l.was === "number") l.t = Math.max(l.was, last); if (typeof l.t === "number") last = Math.max(last, l.t); });
  spSyncIdx = spNextUnstamped();
}
function spStampAtPlayhead(idx) {
  const bar = $("#spBar"); const au = spAu();
  if (!au || !spLyrics[idx]) return;
  spLyrics[idx].t = Math.round((isFinite(au.currentTime) ? au.currentTime : 0) * 10) / 10;
  spSortLyrics();
  spSyncIdx = spNextUnstamped();
  paintSpLyrics();
}
/* ---- Lyrics tab: clean synced viewer vs authoring editor (v30.9.1) ----
   Viewer (default for non-editors, toggleable for editors): synced lines
   only, active line centred and bright, neighbours dimmed — no tools.
   Editor: paste/upload/transcribe a draft, edit lines, then Live-sync
   stamps each line at the playhead as the track plays. */
function paintSpLyrics() {
  const bar = $("#spBar"); const box = bar ? bar.querySelector("#spLyrics") : null;
  if (!box) return;
  const au = spAu();
  const canEd = spCanEditLyrics();
  const has = !!spLyricKey;
  spLyrMode = spLyrOverride || "view";
  const seekTo = i => { if (spLyrics[i] && typeof spLyrics[i].t === "number" && au) { au.currentTime = spLyrics[i].t; paintSpBar(); } };
    if (spLyrMode === "view") {
    /* synced lines only; draft lines without a time stay in the editor */
    const synced = spLyrics.map((l, i) => ({ l, i })).filter(x => typeof x.l.t === "number");
    const editable = has && (canEd || !!(spQueue[spIndex] && spQueue[spIndex].projectId && spQueue[spIndex].songId));
    spLyrTopShow(editable ? `<button type="button" class="small" id="spLyrEditBtn">Edit lyrics</button>` : "");
    box.innerHTML = (!has ? `<div class="sp-lyr-empty">Play a song to read its lyrics here.</div>`
        : synced.length ? `<div class="sp-lyr-view">${synced.map(x => `<button type="button" class="sp-lyr-vline" data-lyridx="${x.i}" data-lyrseek="${x.i}"><span class="sp-lyr-vtext">${esc(x.l.text || "")}</span></button>`).join("")}</div>`
        : `<div class="sp-lyr-empty">No lyrics on this song yet.</div>`);
    box.querySelectorAll("[data-lyrseek]").forEach(el => { el.onclick = () => seekTo(Number(el.dataset.lyrseek)); });
    const eb = bar.querySelector("#spLyrEditBtn");
    if (eb) eb.onclick = () => { spLyrOverride = "edit"; paintSpLyrics(); };
    spLyricsHighlight();
    return;
  }
  /* editor */
  spLyrTopShow(""); let html = `<div class="sp-lyr-edittools"><span class="sp-lyr-meta">${spLyrics.length} line${spLyrics.length === 1 ? "" : "s"}</span>`; /* v30.9.2: editor-only tools row (viewer is tool-free) */
  if (has) {
    html += `<button type="button" class="small" id="spLyrViewBtn" title="Back to the lyrics">Done</button>`;
    html += `<button type="button" class="small${spSyncOn ? " hot" : ""}" id="spLyrSyncToggle">${spSyncOn ? "Stop live sync" : "Live sync"}</button>`;
    html += `<button type="button" class="small hot" id="spLyrSave">Save lyrics</button>`;
  }
  html += `</div>`;
    if (!has) {
    html += `<div class="sp-lyr-empty">Play a song to edit its lyrics here.</div>`;
    box.innerHTML = html;
    return;
  }
  const help = lyricHelp(), item = spQueue[spIndex] || {}, ai = { key: spLyricKey, item, title: item.title || "", words: spWords(), timed: spLyrics.length > 0 && spNextUnstamped() < 0, lines: (k => () => spLyricKey === k ? spLyrics.map(l => l.text || "") : null)(spLyricKey) };
  /* The lines come first once they're timed; until then, whatever gets them timed does. While syncing by hand there's nothing else to see. */
  const cur = spLyrics[spSyncIdx], tools = lyricLines && !spSyncOn && spLyrics.length ? lyricLines : null, listHTML = spLyrics.length ? `<div class="sp-lyr-list">` + spLyrics.map((l, i) => `<div class="sp-lyr-rowitem${spSyncOn && i === spSyncIdx ? " sync" : ""}${l.ask ? " ask" : ""}" data-lyridx="${i}" data-lyrsync="${i}"><input type="text" class="sp-lyr-timein" data-lyrtimein="${i}" value="${typeof l.t === "number" ? spClock(l.t) : ""}" placeholder="m:ss" aria-label="When line ${i + 1} starts (m:ss)" inputmode="numeric"><button type="button" class="sp-lyr-time" data-lyrtime="${i}" aria-label="${spSyncOn ? "Line " + (i + 1) + " starts now" : "Play from line " + (i + 1)}">${!spSyncOn ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.500v13l11-6.500z"/></svg>` : typeof l.t === "number" ? spClock(l.t) : "––:––"}</button><textarea rows="1" class="sp-lyr-text" data-lyrtext="${i}" aria-label="Lyric line ${i + 1}">${esc(l.text || "")}</textarea><button type="button" class="small danger" data-lyrdel="${i}" aria-label="Delete line">×</button></div>`).join("") + `</div>` : "", workHTML = tools ? `<div class="sp-lyr-work">${tools.html()}${listHTML}</div>` : listHTML, helpHTML = help ? help.html(ai) : "";
  const pasteHTML = `<label class="sp-lyr-paste"><span>${ai.words ? "This replaces the lines above. " : "Or paste them yourself. "}Lines that start with a time, like [0:12], keep it.</span><textarea id="spLyrPaste" rows="3" placeholder="[0:12] First line&#10;[0:18] Second line&#10;or plain lyric lines…"></textarea></label><div class="sp-lyr-rowbtns"><button type="button" class="small" id="spLyrApplyPaste">Use this text</button><label class="small sp-lyr-upload">Upload .txt / .lrc<input type="file" id="spLyrFile" accept=".txt,.lrc,text/plain" hidden></label><span class="note">${spSingleKey() || (spLyricKey && spLyricKey.indexOf("post/") === 0) ? "You own this single — Save writes straight to it." : "Owners save live; editors' lyrics go to the owner for approval."}</span></div>`;
  if (spSyncOn) html += `<div class="sp-lyr-syncbar"><div class="sp-lyr-syncinfo"><span class="sp-lyr-synclabel">Press Enter, or the button, when this line starts. Space pauses.</span><span class="sp-lyr-synctext">${esc(cur ? (cur.text || "(empty line)") : "All lines stamped ✓")}</span></div><button type="button" class="small hot sp-lyr-stampbig" id="spLyrStampNext" ${cur ? "" : "disabled"}>This line starts now</button></div>` + listHTML;
  else html += (spAskText() ? `<div class="sp-lyr-ask" role="status">${spAskText()}</div>` : "") + (ai.timed ? workHTML + helpHTML : helpHTML + workHTML) + (ai.words ? `<details class="sp-lyr-swap"><summary>Use different lyrics</summary>${pasteHTML}</details>` : pasteHTML);
  const was = box.querySelector("#spLyrPaste"), typed = was && box.dataset.song === spLyricKey ? was.value : ""; box.dataset.song = spLyricKey;
  box.innerHTML = html; if (typed && box.querySelector("#spLyrPaste")) box.querySelector("#spLyrPaste").value = typed;
  const viewBtn = box.querySelector("#spLyrViewBtn");
  if (viewBtn) viewBtn.onclick = () => { if (spSyncOn) { spSyncOn = false; spSyncRest(); } spLyrOverride = "view"; paintSpLyrics(); };
  if (help && !spSyncOn) help.wire(box, ai);
  const syncBtn = box.querySelector("#spLyrSyncToggle");
  if (syncBtn) syncBtn.onclick = () => {
    if (!spSyncOn) return spSyncStart();
    spSyncOn = false; spSyncRest(); paintSpLyrics();
  };
  const saveBtn = box.querySelector("#spLyrSave");
  if (saveBtn) saveBtn.onclick = async () => {
    /* v30.9.3: Save is the explicit commit — nothing auto-saves on tab
       switches. The button confirms in place: "Saved ✓" for 2.5s. */
    const prev = saveBtn.textContent;
    saveBtn.disabled = true; saveBtn.textContent = "Saving…";
    try {
      const had = spLyrics, song = spLyricKey, before = (spLyrics || []).length;
      if (!await spSaveLyrics()) { if (spLyricKey === song) spLyrics = had; saveBtn.textContent = "Not saved"; setTimeout(() => { if (saveBtn.isConnected) { saveBtn.textContent = prev; saveBtn.disabled = false; } }, 2500); return; }
      if (spLyricKey === song) spLyrWas = spLyrSum(); spLyrHeld.delete(song); const kept = (spLyrics || []).length;
      saveBtn.textContent = "Saved ✓";
      if (kept < before) toast((before - kept) + " unstamped line(s) were left out — stamp them with Live sync, then Save again.");
      setTimeout(() => { if (saveBtn.isConnected) { saveBtn.textContent = prev; saveBtn.disabled = false; } }, 2500);
    } catch (_) { saveBtn.textContent = prev; saveBtn.disabled = false; }
  };
  const applyBtn = box.querySelector("#spLyrApplyPaste"); const pasteEl = box.querySelector("#spLyrPaste");
  if (applyBtn && pasteEl) applyBtn.onclick = () => {
    const lines = spLyricsLinesFromText(pasteEl.value);
    if (!lines.length) { toast("Paste some lyrics first.", true); return; }
    if (tools) tools.keep(""); pasteEl.value = ""; spLyrics = lines; spSortLyrics(); spSyncIdx = spNextUnstamped(); paintSpLyrics();
    toast(spNextUnstamped() < 0 ? "Lines loaded, with their times. Press Save lyrics to keep them." : "Lines loaded. Press Auto sync to time them, or Live sync to do it by hand.");
  };
  const fileEl = box.querySelector("#spLyrFile");
  if (fileEl) fileEl.onchange = async () => {
    const f = fileEl.files && fileEl.files[0]; if (!f) return;
    try {
      const txt = await f.text();
      const lines = spLyricsLinesFromText(txt);
      if (!lines.length) { toast("That file has no lyric lines.", true); return; }
      spLyrics = lines; spSortLyrics(); spSyncIdx = spNextUnstamped(); paintSpLyrics();
      toast("Loaded " + lines.length + " lines from " + f.name + ".");
    } catch (_) { toast("Could not read that file.", true); }
  };
  const stampNext = box.querySelector("#spLyrStampNext");
  if (stampNext) stampNext.onclick = () => { if (spSyncIdx >= 0) spStampAtPlayhead(spSyncIdx); try { stampNext.blur(); } catch (_) {} }; /* v30.9.10: blur so a later Enter stamps once, never double-fires this button */
  /* Long lines wrap so all of it can be read, but each is still one line. Enter splits it (lyric-lines.js). */
  const fits = CSS.supports("field-sizing", "content"), fit = t => { if (!fits) { t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; } };
  box.querySelectorAll("[data-lyrtext]").forEach(inp => { fit(inp); inp.oninput = () => { const i = Number(inp.dataset.lyrtext); if (/\n/.test(inp.value)) inp.value = inp.value.replace(/\s*\n\s*/g, " "); fit(inp); if (!spLyrics[i]) return; if (tools) tools.keep("type" + i); spLyrics[i].text = inp.value; if (spLyrics[i].ask) { delete spLyrics[i].ask; spLineTime(i); } }; });
  if (tools) { tools.song(spLyricKey); tools.wire(box); }
  box.querySelectorAll("[data-lyrdel]").forEach(b => { b.onclick = () => { const i = Number(b.dataset.lyrdel); if (tools) tools.keep(""); if (i >= 0) spLyrics.splice(i, 1); spSyncIdx = spNextUnstamped(); paintSpLyrics(); }; });
    box.querySelectorAll("[data-lyrtimein]").forEach(inp => { inp.onchange = () => { const i = Number(inp.dataset.lyrtimein); if (!spLyrics[i]) return; const v = String(inp.value || "").trim(); if (tools) tools.keep(""); if (!v) { spLyrics[i].t = null; } else { const m = v.match(/^(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?$/); if (m) spLyrics[i].t = Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number(m[3]) / Math.pow(10, m[3].length) : 0); else { toast("Use m:ss (e.g. 0:12).", true); inp.value = typeof spLyrics[i].t === "number" ? spClock(spLyrics[i].t) : ""; return; } } spSortLyrics(); paintSpLyrics(); }; });
  box.querySelectorAll("[data-lyrtime]").forEach(b => {
    b.onclick = ev => {
      ev.preventDefault();
      const i = Number(b.dataset.lyrtime);
      if (spSyncOn) spStampAtPlayhead(i);
      else { seekTo(i); if (au && au.paused && spLyrics[i] && typeof spLyrics[i].t === "number") au.play().catch(() => {}); }
    };
  });
  spLyricsHighlight();
}
/* ---- timestamped feedback (projects/{pid}/songs/{sid}/feedback) ---- */
async function spLoadFeedback(projectId, songId) {
  const key = projectId + "/" + songId;
  spFeedback = [];
  paintSpFeedback();
  /* v30.9.2: feedback loads from the same lane the lyrics use — project
     song, single doc, or post doc — so singles get pins too. */
  try {
    const snap = await getDocs(query(spFeedbackCollection(), orderBy("at", "asc")));
    if (spFeedbackKey !== key) return;
    spFeedback = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (_) {}
  if (spFeedbackKey === key) { paintSpFeedback(); paintSpBar(); }
}
function spFeedbackCanPost() {
  if (!email) return false;
  if (spSingleKey() || (spLyricKey && spLyricKey.indexOf("post/") === 0)) return true; /* v30.9.2: any signed-in listener may pin a single (rules: approved) */
  const p = spLyricProject();
  /* Project pins — v30.9.5 patch. Singles return true above (any signed-in
     listener). Project lanes previously gated on (p.members || []).includes
     and then on isMember(p) — members[] is only the invited-viewer list
     (owner/admins/editors are NOT in it), so the composer kept vanishing on
     project tracks while singles posted fine. roleOf() defaults EVERYONE
     else to "viewer", so no role list can distinguish a participant either.
     Parity fix: any signed-in user with a project song loaded sees the
     composer — exactly like singles. Firestore rules still enforce the
     actual write to project participants; a denial shows an honest toast. */
  if (p) return true;
  /* Project doc not loaded yet (song played from Home/feed): the queue
     item proves it's a project song, so show the composer — Firestore
     rules still gate the write to participants, and a server denial
     surfaces as an honest toast. */
  const it = spQueue[spIndex];
  return !!(it && it.projectId && it.songId);
}
function paintSpFeedback() {
  const bar = $("#spBar"); const box = bar ? bar.querySelector("#spFeedback") : null;
  if (!box) return;
  const au = spAu();
  const curT = au && isFinite(au.currentTime) ? au.currentTime : 0;
  /* v30.9.1: don't rebuild the notes list while a pin bubble is open (it would close it). */
  if (bar.querySelector(".sp-pin-pop:not([hidden])")) return;
  const canPost = spFeedbackCanPost();
  const items = (spFeedback || []).slice().sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0));
  let html = canPost ? `<div class="sp-fb-form"><button type="button" class="small" id="spFbAtPlayhead" title="Use the moment that's playing now">Pin at ${esc(fmtClock(curT))}</button><input type="text" id="spFbText" maxlength="500" placeholder="Add a note" aria-label="Feedback note"><button type="button" class="small hot" id="spFbPost">Add</button></div>` : "";
  if (!items.length) {
    html += `<div class="sp-fb-empty">${canPost ? "No notes yet. Stop where something needs work and add one." : "Play a song to see the notes pinned to it."}</div>`;
  } else {
    html += items.map(f => {
      const mine = f.by === email;
            const pc = spAvatarColor(f.by);
      return `<div class="sp-fb-row"><button type="button" class="sp-fb-time" style="--pin:${pc}" data-fbseek="${esc(f.at)}" aria-label="Seek to ${esc(fmtClock(Number(f.at) || 0))}">${esc(fmtClock(Number(f.at) || 0))}</button><span class="sp-fb-ava${safeUrl((spProfiles && spProfiles[f.by] && spProfiles[f.by].photoURL) || "") ? " has-photo" : ""}" style="--pin:${pc}" aria-hidden="true">${safeUrl((spProfiles && spProfiles[f.by] && spProfiles[f.by].photoURL) || "") ? `<img src="${esc(safeUrl(spProfiles[f.by].photoURL))}" alt="" referrerpolicy="no-referrer" data-ini="${esc((f.byName || f.by || "?").slice(0, 1).toUpperCase())}">` : esc((f.byName || f.by || "?").slice(0, 1).toUpperCase())}</span><div class="sp-fb-body"><span class="sp-fb-who" style="--pin:${pc}">${esc(f.byName || f.by || "")}</span><span class="sp-fb-inline">${esc(f.text || "")}</span><span class="sp-fb-when">· ${esc(fmtWhen(f.createdAt))}</span></div>${mine || spMediaDeleteAuth(f) ? `<button type="button" class="small danger" data-fbdel="${esc(f.id)}" aria-label="Delete note">×</button>` : ""}</div>`;
    }).join("");
  }
  box.innerHTML = html;
  box.querySelectorAll("[data-fbseek]").forEach(b => {
    b.onclick = () => { const t = Number(b.dataset.fbseek); if (isFinite(t) && au) { au.currentTime = t; paintSpBar(); } };
  });
    box.querySelectorAll("[data-fbdel]").forEach(b => {
    b.onclick = async () => {
      if (!spLyricKey || !confirmClick(b, "Delete this note?")) return;
      try {
        await deleteDoc(spFeedbackRef(b.dataset.fbdel)); bell("drop", spFeedbackAbout(b.dataset.fbdel)[0], "comments", { key: b.dataset.fbdel });
        spFeedback = spFeedback.filter(x => x.id !== b.dataset.fbdel);
        paintSpFeedback(); paintSpBar();
        toast("Note deleted.");
      } catch (e) { toast(errText(e), true); }
    };
  });
  const atBtn = box.querySelector("#spFbAtPlayhead");
  const txt = box.querySelector("#spFbText");
  const postBtn = box.querySelector("#spFbPost");
  if (atBtn && txt) atBtn.onclick = () => { const t2 = au && isFinite(au.currentTime) ? au.currentTime : 0; txt.dataset.at = String(Math.round(t2)); txt.focus(); atBtn.textContent = "Pin at " + fmtClock(t2); };
  /* v30.9.3: refresh the pin timestamp from the playhead every time the
     Feedback tab paints (opening the tab, seeking, after posting), so the
     "Pin at" button never shows a stale time. */
  if (txt) txt.dataset.at = String(Math.round(curT));
  if (atBtn) atBtn.textContent = "Pin at " + fmtClock(curT);
  if (postBtn && txt) postBtn.onclick = async () => {
    const text = txt.value.trim();
        if (!text) { toast("Write the note first.", true); txt.focus(); return; }
    if (!spLyricKey) { toast("Play a song first.", true); return; }
    const at = Math.max(0, Math.round(Number(txt.dataset.at) || (au && isFinite(au.currentTime) ? au.currentTime : 0)));
    try {
      const ref = await addDoc(spFeedbackCollection(), { at, text, by: email, byName: myName || email, createdAt: serverTimestamp() });
      const [owner, about] = spFeedbackAbout(ref.id, at); bell("send", owner, "comments", about);
      spFeedback.push({ id: ref.id, at, text, by: email, byName: myName || email, createdAt: null });
      spFeedback.sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0));
      paintSpFeedback(); paintSpBar();
      toast("Note pinned at " + fmtClock(at) + ".");
    } catch (e) { toast(errText(e), true); }
  };
}
/* ---- queue list ---- */
/* A name for each song in the queue, so a repaint keeps its row. The same song twice has two. */
const spKeys = new WeakMap(); let spKeyed = 0; const spKey = it => { if (!spKeys.has(it)) spKeys.set(it, "q" + ++spKeyed); return spKeys.get(it); };
function spQueueRowHTML(it, at, toCome) {
  const art = it.cover ? `<img src="${esc(it.cover)}" alt="" referrerpolicy="no-referrer">` : (it.out && SOCIAL_SVG[spHome(it).toLowerCase()]) || spIco(SP_NOTE), title = esc(it.title || "song");
  return `<div class="spq-row${at === spOrderPos ? " on" : ""}" data-key="${spKey(it)}" data-qi="${at}">${toCome ? `<button type="button" class="pl-grip" data-grip aria-label="Move ${title}. Drag, or use the up and down arrow keys">${ico("grip")}</button>` : ""}<div class="spq-go" role="button" tabindex="0" aria-label="Play ${title}"><span class="spq-ico">${art}</span><span class="spq-meta"><span class="spq-title">${title}</span><span class="spq-sub">${esc(spSubFor(it))}</span></span><span class="spq-eq" aria-hidden="true"><i></i><i></i><i></i></span></div>${toCome ? `<button type="button" class="spq-out" data-qout aria-label="Take ${title} out of the queue">${spIco(SP_X)}</button>` : ""}</div>`;
}
const spDrag = { busy: false, paint: () => paintSpQueue() };
function paintSpQueue() {
  const bar = $("#spBar"); const box = bar ? bar.querySelector("#spQueue") : null;
  if (!box || spDrag.busy) return; wireSpQueue(box);
  if (!spQueue.length) return repaint(box, `<div class="spq-empty">Nothing lined up yet. Play a song, or choose Add to queue in a song's menu, and what comes next shows here.</div>`);
  if (spPlayOrder.length !== spQueue.length) { spPlayOrder = spQueue.map((_, i) => i); spOrderPos = spIndex; }
  const rows = (from, to, toCome) => spPlayOrder.slice(from, to).map((i, n) => spQueueRowHTML(spQueue[i], from + n, toCome)).join("");
  const head = (title, note) => `<div class="spq-head"><span>${title}</span>${note ? `<span class="spq-status">${note}</span>` : ""}</div>`;
  const how = [spShuffle ? "Shuffled" : "", spRepeat === "all" ? "Repeating all" : spRepeat === "one" ? "Repeating this song" : ""].filter(Boolean).join(" · ");
  const at = spOrderPos, left = spPlayOrder.length - 1 - at;
  repaint(box, at < 0 ? `<section data-key="all">${head("Queue", how)}${rows(0)}</section>`
    : (at ? `<section data-key="played">${head("Played")}${rows(0, at)}</section>` : "") + `<section class="spq-now" data-key="now">${head("Now playing", how)}${rows(at, at + 1)}</section>`
    + (left ? `<section class="spq-next" data-key="next">${head("Next up", `${left} song${left === 1 ? "" : "s"} <button type="button" class="link" data-qclear>Clear</button>`)}${rows(at + 1, undefined, true)}</section>` : ""));
}
function wireSpQueue(box) {
  if (box._wired) return; box._wired = true;
  const at = key => spPlayOrder.findIndex(i => spQueue[i] && spKey(spQueue[i]) === key), go = row => { const n = Number(row.dataset.qi), i = spPlayOrder[n]; if (!spQueue[i]) return; const again = spQueue[i].src === spState.src && n !== spOrderPos; spIndex = i; spOrderPos = n; spGoTo(spQueue[i], again); };
  box.addEventListener("click", ev => {
    const row = ev.target.closest("[data-qi]"); if (ev.target.closest("[data-qclear]")) return spTake(queued.clear(spQ(), spShuffle)); if (!row || ev.target.closest("[data-grip]")) return;
    if (!ev.target.closest("[data-qout]")) return go(row); const n = Number(row.dataset.qi); spTake(queued.drop(spQ(), n, spShuffle)); const l = box.querySelectorAll("[data-qout]"), next = l[Math.min(n - spOrderPos - 1, l.length - 1)]; if (next) next.focus({ preventScroll: true });
  });
  box.addEventListener("keydown", ev => { if ((ev.key === "Enter" || ev.key === " ") && ev.target.matches(".spq-go")) { ev.preventDefault(); go(ev.target.closest("[data-qi]")); } });
  wireDrag(box, spDrag, (key, before) => { const from = at(key), to = before ? at(before) : spQueue.length; spTake(queued.move(spQ(), from, to > from ? to - 1 : to, spShuffle)); }, { rows: () => [...box.querySelectorAll(".spq-next>[data-key]")], box });
}
/* The queue as queue.js knows it, and back. */
const spQ = () => ({ list: spQueue, order: spPlayOrder, pos: spOrderPos });
function spTake(q) { spQueue = q.list; spPlayOrder = q.order; spOrderPos = q.pos; spIndex = q.pos < 0 ? -1 : q.order[q.pos]; paintSpQueue(); paintSpBar(); }
/* Something else was played: what was added by hand still comes next. */
function spNewQueue(list, src, songId) { const held = queued.waiting(spQ(), src); spSetQueue(list, src, songId); if (held.length && spOrderPos >= 0) spTake(queued.add(spQ(), held, true, spShuffle)); }
/* On to a song in the queue. again: it's the one that just played, so it starts over. */
function spGoTo(item, again, start = true) { if (again) { const au = spAu(); try { au.currentTime = 0; } catch (_) { /* nothing loaded */ } } spLoadItem(item, start); }
/* Play next, and Add to queue. s: a song or an album, as the library knows it. */
const albumOf = e => e && e.name === "Apple Music" ? (/\/album\/(?:[^/]+\/)?(\d+)/.exec(e.page) || [])[1] || "" : ""; /* the album a link of Apple's is for, or is on */
const albumLink = e => !!FINDER && e.name === "Apple Music" && e.kind === "album", queueable = s => !s.link || (e => !!e && (plays(e) || albumLink(e)))(embedOf(s.link));
async function spItems(s) { const e = s.link && embedOf(s.link); if (e && albumLink(e)) return (await searching()).albumItems(e.page); if (s.item) return [s.item]; return (await library()).rows.queueOf([s], ""); }
const spEnqueue = async (s, next) => spLineUp(await spItems(s), next);
/* Puts these next, or after what's already been added. Says what happened. */
function spLineUp(l, next) {
  const many = l.length > 1; if (!l.length) throw new Error("That one can't be played any more.");
  if (spState.src && spOrderPos < 0 && spNow) spSetQueue([spNow], spNow.src); /* pressed a moment ago: what follows it is still being worked out */
  if (!spState.src || spOrderPos < 0) { spSetQueue(l.map(x => ({ ...x })), l[0].src); spLoadItem(spQueue[0], true); return "Nothing was playing, so it's on now."; }
  spTake(queued.add(spQ(), l, next, spShuffle)); return many ? `${l.length} songs ${next ? "play next." : "added to the queue."}` : next ? "Plays next." : "Added to the queue.";
}
document.addEventListener("click", ev => {
  const b = ev.target.closest && ev.target.closest("[data-toqueue]"), s = b && keepables.get(b.dataset.toqueue), menu = b && b.closest("details"); if (!s || b.disabled) return;
  if (menu) menu.open = false; b.disabled = true; spEnqueue(s, b.dataset.next !== undefined).then(t => toast(t), e => { console.error(e); toast(errText(e), true); }).finally(() => { b.disabled = false; });
});
/* What's playing sits at the top of the list; what's been played is a scroll up. */
function spShowCurrent() {
  const box = $("#spQueue"), now = box && box.querySelector(".spq-now");
  if (now && !box.hidden) box.scrollTop = now.offsetTop - 2;
}
/* Composer previews (momentary File/blob URLs) keep a compact INLINE
   preview player — they aren't published yet, so the shared bottom bar
   can't own them. Same borderless seek styling as the bar. Volume slider
   added in Module 2 so previews match the bar. */
function prevPlayerHTML(d, opts = {}) {
  const src = opts.src || audioSrcOf(d);
  const title = opts.title || (d && (d.title || d.fileName)) || "song";
  if (!src) return "";
  return `<div class="sp-prev" data-player data-prevplayer data-src="${esc(src)}" data-title="${esc(title)}">
    <button type="button" class="sp-minibtn" data-play aria-label="Preview play">${spIco(SP_PLAY)}</button>
    <span class="sp-time">0:00 / 0:00</span>
    <span class="sp-seekwrap"><input type="range" class="sp-seek" min="0" max="100" value="0" step="0.1" aria-label="Preview seek"></span>
    <span class="sp-volbox"><input type="range" class="sp-vol" data-volmini min="0" max="100" value="85" step="1" aria-label="Preview volume"></span>
    <button type="button" class="sp-mute" data-mute aria-label="Mute preview">${spIco(SP_VOL)}</button>
    <span hidden data-icos data-paused-ico="${esc(spIco(SP_PLAY))}" data-playing-ico="${esc(spIco(SP_PAUSE))}" data-vol-ico="${esc(spIco(SP_VOL))}" data-mute-ico="${esc(spIco(SP_MUTE))}"></span>
    <audio preload="metadata" src="${esc(src)}"></audio>
  </div>`;
}
function spMiniHTML(src, title) { return spPlayBtnHTML(src, title); }
function wirePlayer(rootEl) {
  /* Play buttons hand off to the shared bottom bar (inline previews marked
     data-prevplayer still play in place, below). */
  (rootEl || document).querySelectorAll("[data-playbtn]").forEach(b => { if (b.dataset.wired) return; b.dataset.wired = "1"; b.onclick = () => spPress(b); });
  paintSpBar();
  (rootEl || document).querySelectorAll("[data-player]").forEach(box => {
    if (box.dataset.wired) return; box.dataset.wired = "1";
    const au = box.querySelector("audio"); if (!au) return;
    const playBtn = box.querySelector(".sp-play"), seek = box.querySelector(".sp-seek"),
      time = box.querySelector(".sp-time"), muteBtn = box.querySelector(".sp-mute"),
      volMini = box.querySelector("[data-volmini]");
    const icoBox = box.querySelector("[data-icos]");
    au.volume = spVolStored();
    const paint = () => {
      const dur = isFinite(au.duration) ? au.duration : 0;
      const pct = dur ? (au.currentTime / dur) * 100 : 0;
      if (time) time.textContent = fmtClock(au.currentTime) + " / " + fmtClock(dur);
      if (seek) { if (dur && document.activeElement !== seek) seek.value = String(pct); seek.style.setProperty("--fill", pct + "%"); }
      if (playBtn && playBtn._paused !== au.paused) {
        playBtn._paused = au.paused;
        if (icoBox) playBtn.innerHTML = au.paused ? (icoBox.dataset.pausedIco || "") : (icoBox.dataset.playingIco || "");
        else playBtn.textContent = au.paused ? "▶" : "❚❚";
        playBtn.setAttribute("aria-label", au.paused ? "Play" : "Pause");
      }
      if (muteBtn && muteBtn._muted !== au.muted) {
        muteBtn._muted = au.muted;
        if (icoBox) muteBtn.innerHTML = au.muted ? (icoBox.dataset.muteIco || "") : (icoBox.dataset.volIco || "");
        else muteBtn.textContent = au.muted ? "🔇" : "🔊";
        muteBtn.classList.toggle("is-muted", !!au.muted);
        muteBtn.setAttribute("aria-label", au.muted ? "Unmute" : "Mute");
      }
      if (volMini && document.activeElement !== volMini) {
        const vp = Math.round((au.muted ? 0 : au.volume) * 100);
        volMini.value = String(vp);
        volMini.style.setProperty("--vfill", vp + "%");
      }
    };
    if (playBtn) playBtn.onclick = async () => {
      if (au.paused) {
        const sau = $("#spBar") && spAu();
        if (sau && !sau.paused) { try { sau.pause(); } catch (_) {} }
        document.querySelectorAll("[data-player] audio").forEach(o => { if (o !== au && !o.paused) o.pause(); });
        try { await au.play(); } catch (_) {}
      } else au.pause();
      paint();
    };
    if (seek) seek.oninput = () => { if (isFinite(au.duration) && au.duration) au.currentTime = (seek.value / 100) * au.duration; paint(); };
    if (volMini) volMini.oninput = () => { au.volume = Number(volMini.value) / 100; if (au.volume > 0) au.muted = false; spVolSave(au.volume); paint(); };
    if (muteBtn) muteBtn.onclick = () => { au.muted = !au.muted; paint(); };
    au.addEventListener("loadedmetadata", paint);
    au.addEventListener("timeupdate", paint);
    au.addEventListener("play", paint);
    au.addEventListener("pause", paint);
    au.addEventListener("volumechange", paint);
    au.addEventListener("ended", paint);
    paint();
  });
}
function coverHTML(d, cls = "songcover") {
  const url = coverOf(d);
  if (url) return `<img class="${esc(cls)}" src="${esc(url)}" alt="" referrerpolicy="no-referrer" data-bad="${esc(cls)} emptycover">`;
  return `<span class="emptycover ${esc(cls)}" aria-hidden="true">♪</span>`;
}
function authorOf(em, profiles = {}) {
  const pr = profiles[em] || (em === email ? myProfile : null);
  return { name: (pr && pr.displayName) || (em === email ? myName : "") || nameBit(em) || "Someone", pr };
}
/* ---------- v30: reshares you can open, with the original's socials ----------
   v30.3: the quoted box itself is the open-original control — clicking
   anywhere on it (except its own buttons) opens the post popup for the
   ORIGINAL post. Play is a real data-playbtn (shared bottom bar), like /
   comment buttons act on the original live (not the reshare doc), and
   the author line is a clean two-line stack: display name (one badge)
   over @handle. Deleted originals say so; legacy reshares without a
   stored postId open the author's profile when clicked. */
/* ---------- v30: @handles ----------
   handle = lowercase a–z, 0–9, _ and . only; 3–30 chars; can't start or
   end with . or _; no consecutive dots; unique case-insensitively (checked
   across users/*). The display name stays
   the pretty Stage Name; the handle is the @identity shown everywhere.
   Legacy accounts without one fall back to a tidied email local-part.
   v30.1: you may change your @ once every 30 days (the clock starts at
   your last change). The handle you change AWAY from is held for you —
   only you can claim it — for 30 days, and changing back inside that
   window is allowed even on cooldown (it counts as a change).
   v30.3: the FIRST manual change is always free — even after an earlier
   (v30.1-era) change stamped the clock — because the seeded starter
   handle was never picked. manualChanges counts real manual picks;
   while it is 0 the cooldown does not block. firestore.rules re-checks
   the same conditions server-side (handleChangeOk). */
const HANDLE_RE = /^[a-z0-9_][a-z0-9_.]{1,28}[a-z0-9_]$/;
function normHandle(s) {
  let h = String(s || "").trim().toLowerCase().replace(/^@+/, "");
  h = h.replace(/[^a-z0-9_.]/g, "").replace(/\.{2,}/g, ".").replace(/^[._]+|[._]+$/g, "");
  return h.slice(0, 30);
}
/* v31.0.1: the one way to read a stored handle. Older profiles can hold "@name"
   or capitals; every screen treats those as plain "name". */
function storedHandle(p) { const h = normHandle((p && p.handle) || ""); return isValidHandle(h) ? h : ""; }
/* First handle for a brand-new profile: the one they asked for, or the closest free one. */
async function pickStartHandle(wanted) {
  let base = normHandle(wanted); if (!isValidHandle(base)) base = normHandle(nameBit(email) || user.displayName);
  if (!isValidHandle(base)) base = normHandle(base + "_sp") ; if (!isValidHandle(base)) base = "artist";
  const taken = new Set();
  try { (await getDocs(collection(db, "users"))).docs.forEach(d => { if (d.id === email) return; const u = d.data(); taken.add(effectiveHandle(u, d.id)); if (handleHoldDaysLeft(u) > 0) taken.add(prevHandleOf(u)); }); } catch (_) {}
  const free = async h => !taken.has(h) && !await handleReserved(h);
  if (await free(base)) return base;
  for (let i = 2; i < 500; i++) { const h = base.slice(0, 26) + i; if (await free(h)) return h; }
  return base;
}
/* v31.6.0: every handle in use has a slip at handles/<handle>. One slip, one person, so two people
   can't end up with the same one. Only its holder can open it: being refused means it's taken. */
const handleRef = h => doc(db, "handles", h);
async function handleReserved(h) {
  try { const s = await getDoc(handleRef(h)); if (!s.exists()) return false; const d = s.data(); return d.by !== email && !(d.freeAt > 0 && d.freeAt <= Date.now()); }
  catch (e) { return e.code === "permission-denied"; }
}
const holdHandle = (b, h) => b.set(handleRef(h), { by: email, at: serverTimestamp(), freeAt: 0 });
/* The old one stays theirs for 30 days, then anyone can take it. */
const letGoHandle = (b, h) => b.update(handleRef(h), { freeAt: Date.now() + HANDLE_COOLDOWN_MS });
function isValidHandle(h) { return typeof h === "string" && HANDLE_RE.test(h) && !h.includes(".."); }
async function findHandleOwner(handle, exact) {
  const target = String(handle || "").toLowerCase(); if (!target) return null;
  try {
    const hit = await getDocs(query(collection(db, "users"), where("handle", "in", [target, "@" + target]), limit(1)));
    if (hit.size) return hit.docs[0].id;
    if (exact) return null;
    const snap = await getDocs(collection(db, "users")); /* someone who never picked an @ goes by the start of their email */
    for (const d of snap.docs) {
      const u = d.data();
      const existing = storedHandle(u);
      const legacy = nameBit(u.email || d.id).replace(/[^a-z0-9_]/gi, "").toLowerCase();
      if (existing === target || legacy === target) return u.email || d.id;
    }
    const joined = Object.keys(allowlistRoles).find(em => nameBit(em).replace(/[^a-z0-9_]/gi, "") === target); /* approved, no profile saved yet */
    if (joined) return joined;
  } catch (_) {}
  return null;
}
/* v30.1/v30.3: the 30-day handle clock. handleChangeAt (ms) = when your
   handle last actually changed. manualChanges = how many times you have
   hand-picked a different handle (v30.3 stamps it on every real change;
   accounts from v30.1 that never picked one read 0). While manualChanges
   is 0 the FIRST manual change is free whenever — no cooldown blocks it.
   prevHandle + prevHandleAt record the handle you last changed away
   from: for 30 days nobody else may take it, and you may reclaim it
   even on cooldown. */
const HANDLE_DAY_MS = 86400000, HANDLE_COOLDOWN_MS = 30 * HANDLE_DAY_MS;
const tsMs = v => { try { if (v && typeof v.toMillis === "function") return v.toMillis(); if (v instanceof Date) return v.getTime(); const n = Number(v); return isFinite(n) ? n : 0; } catch (_) { return 0; } };
const handleChangedAtOf = p => { try { const n = Number((p || {}).handleChangeAt) || 0; return n > 0 ? n : Math.max(tsMs((p || {}).handleChangeAt), tsMs((p || {}).handleChangedAt)); } catch (_) { return 0; } };
const manualChangesOf = p => { try { const n = Number((p || {}).manualChanges) || 0; return n > 0 ? Math.floor(n) : 0; } catch (_) { return 0; } };
/* True while your first-ever manual handle pick is still available. */
const firstHandleChangeFree = p => manualChangesOf(p) === 0;
const prevHandleOf = p => { const h = normHandle((p || {}).prevHandle || ""); return isValidHandle(h) ? h : ""; };
const prevHandleAtOf = p => { try { const n = Number((p || {}).prevHandleAt) || 0; return n > 0 ? n : Math.max(tsMs((p || {}).prevHandleAt), tsMs((p || {}).prevHandleChangedAt)); } catch (_) { return 0; } };
const handleDaysLeft = (at, now = Date.now()) => { const until = (Number(at) || 0) + HANDLE_COOLDOWN_MS; return until > now ? Math.ceil((until - now) / HANDLE_DAY_MS) : 0; };
const handleHoldDaysLeft = (p, now = Date.now()) => prevHandleOf(p) ? handleDaysLeft(prevHandleAtOf(p), now) : 0;
/* Current effective handle of a profile doc, incl. the legacy email
   local-part fallback findHandleOwner treats as taken. */
function effectiveHandle(u, id) {
  const stored = normHandle(u && u.handle || "");
  if (isValidHandle(stored)) return stored;
  return normHandle(nameBit((u && u.email) || id));
}
async function assertHandleAvailable(raw) {
  const h = normHandle(raw);
  if (!h) throw new Error("Pick a handle — lowercase letters, numbers, _ and . (e.g. yourname).");
  if (!isValidHandle(h)) throw new Error(`“@${h}” isn't a valid handle. Use 3–30 lowercase letters, numbers, _ or . — no spaces, can't start or end with . or _, and no consecutive dots. Try “${h.replace(/\s+/g, "_")}”.`);
  const me = (myProfile && myProfile.email) || email; /* eslint-disable-line no-redeclare */
  const cur = normHandle((myProfile && myProfile.handle) || handleOf(email));
  if (h === cur) return h; /* unchanged — no cooldown, no hold-check */
  const changedAt = handleChangedAtOf(myProfile);
  const cdLeft = handleDaysLeft(changedAt);
  const isReclaim = prevHandleOf(myProfile) === h && handleHoldDaysLeft(myProfile) > 0;
  /* v30.3: your first manual pick is free — the cooldown only starts
     after you have actually hand-picked a handle once. */
  if (cdLeft > 0 && !isReclaim && !firstHandleChangeFree(myProfile)) throw new Error(`You can change your @handle again in ${cdLeft} day${cdLeft === 1 ? "" : "s"} — handles change once every 30 days (changing back to your last @ inside its hold window is always allowed).`);
  /* every other profile: who (if anyone) currently holds @h, and does
     anyone hold it as their reclaim reservation inside its 30 days? */
  let takenMsg = "";
  try {
    const snap = await getDocs(collection(db, "users"));
    for (const d of snap.docs) {
      if (d.id === me) continue;
      const u = d.data();
      const otherEmail = String(u.email || d.id);
      if (effectiveHandle(u, d.id) === h) { takenMsg = "@" + h + " is already taken by someone else. Try another."; break; }
      if (prevHandleOf(u) === h && handleHoldDaysLeft(u) > 0) {
        takenMsg = "@" + h + " was " + ((u.displayName || nameBit(otherEmail)) || "someone") + "'s handle until recently — it's held for them for " + handleHoldDaysLeft(u) + " more day" + (handleHoldDaysLeft(u) === 1 ? "" : "s") + ". Try another.";
        break;
      }
    }
  } catch (_) {}
  if (!takenMsg && await handleReserved(h)) takenMsg = "@" + h + " is already taken by someone else. Try another.";
  if (takenMsg) throw new Error(takenMsg);
  return h;
}
function handleOf(em, profiles = {}) {
  const pr = profOf(em, profiles);
  if (storedHandle(pr)) return "@" + storedHandle(pr);
  /* legacy fallback: tidied email local-part */
  if (isPid(em)) return "";
  const local = nameBit(em).replace(/[^a-z0-9_]/gi, "").toLowerCase();
  if (local) return "@" + local;
  const nm = displayLabel(em, profiles).split(/\s+/)[0].replace(/[^a-z0-9_]/gi, "");
  return nm ? "@" + nm.toLowerCase() : "";
}
async function copyLink(hash) {
  const link = siteAddress() + hash;
  try { await navigator.clipboard.writeText(link); toast("Link copied. Members can open it."); } catch (_) { window.prompt("Copy this link", link); }
}
/* Someone's own link uses their @, never their email. */
const copyProfile = (em, p) => copyLink("#/profile/" + encodeURIComponent(headSubline(em, p).replace(/^@/, "")));
function profilePostHref(authorEmail, postId) {
  return "#/profile/" + encodeURIComponent(String(authorEmail || "").toLowerCase()) + "/post/" + encodeURIComponent(postId || "");
}
/* Resolve the LIVE original behind a reshare snapshot. postRefs first
   (the page we are on may already hold it), then Firestore — the snapshot
   copy is only the fallback for render-while-loading. */
async function liveOriginalOf(origId, snapshot) {
  if (!origId) return null;
  const known = postRefs.get(origId);
  if (known) return known;
  try {
    const snap = await getDoc(doc(db, "posts", origId));
    if (snap.exists()) { const d = { id: snap.id, ...snap.data() }; postRefs.set(snap.id, d); return d; }
  } catch (_) {}
  return null;
}
/* v30.6: LEGACY reshares were created before reshareOf.postId existed, so
   they have a full snapshot but no id to open — every tap fell back to the
   author profile, which is exactly the bug reported against v30.5. Resolve
   them by matching the snapshot against the live posts of that author
   (postRefs first, then one Firestore query by authorEmail): same storage
   path wins, else same title/fileName + text. Only ever returns a post by
   the ORIGINAL author, so a lookalike from someone else can never steal
   the tap. Found ids are cached on the box element. */
let legacyOrigCache = new Map();
async function resolveLegacyOriginalId(snapshot, boxEl) {
  if (!snapshot || !snapshot.authorEmail) return "";
  const ce = String(snapshot.createdAt || "");
  const key = snapshot.authorEmail + "|" + ce + "|" + (snapshot.title || snapshot.fileName || "") + "|" + (snapshot.storagePath || snapshot.audioUrl || "");
  if (legacyOrigCache.has(key)) return legacyOrigCache.get(key);
  const sig = p => {
    const paths = [p.storagePath, p.audioUrl].filter(Boolean).map(String);
    const snapPaths = [snapshot.storagePath, snapshot.audioUrl].filter(Boolean).map(String);
    const pathHit = snapPaths.length && paths.some(x => snapPaths.includes(x));
    const says = snapshot.title || snapshot.fileName || snapshot.text; /* a photo with no words would match any other post with no title */
    const titleHit = says && (!snapshot.kind || snapshot.kind === p.kind) && (p.title || p.fileName || "") === (snapshot.title || snapshot.fileName || "") && (!snapshot.text || (p.text || "") === snapshot.text);
    return pathHit || titleHit;
  };
  let found = "";
  const known = [...postRefs.values()].filter(p => p && p.authorEmail === snapshot.authorEmail && p.kind !== "reshare");
  const hit = known.find(sig);
  if (hit) found = hit.id;
  if (!found) {
    try {
      const snap = await getDocs(query(collection(db, "posts"), where("authorEmail", "==", snapshot.authorEmail)));
      const docs = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => p.kind !== "reshare");
      docs.forEach(p => postRefs.set(p.id, p));
      const h2 = docs.find(sig);
      if (h2) found = h2.id;
    } catch (_) {}
  }
  legacyOrigCache.set(key, found);
  if (found && boxEl) { boxEl.dataset.rstarget = found; boxEl.setAttribute("data-rstarget", found); }
  return found;
}
function reshareTargetHTML(post, profiles = {}, opts = {}) {
  const t = post.reshareOf;
  if (!t || !t.authorEmail) return "";
  const handle = handleOf(t.authorEmail, profiles);
  const kindWord = t.kind === "song" ? "song" : t.kind === "project" ? "project" : "post";
  const snapTitle = t.title || (t.kind === "song" ? t.fileName || "song" : "");
  const origId = t.postId || "";
  /* v30.5: render from the LIVE original when this page already holds
     it (postRefs), else the reshare-time snapshot; wireReshareBoxes
     then hydrates the live values in right after render. The frozen
     snapshot showed 0 likes / 0 comments forever, hence the old
     "likes & comments live on the original" cop-out — gone now: the
     box shows the original's real counts and its buttons act on the
     original post, so liking/commenting from a reshare just works. */
  const live = origId ? postRefs.get(origId) : null;
  const eff = live || t;
  const effTitle = (eff && (eff.title || eff.fileName)) || snapTitle;
  const likeCount = Array.isArray(eff.likes) ? eff.likes.length : (eff.likeCount || 0);
  const likedOrig = Array.isArray(eff.likes) && eff.likes.includes(email);
  const commentCount = Number(eff.commentCount) || 0;
  const src = audioSrcOf(eff), said = { kind: t.kind, title: (live || t).title, text: (live || t).text };
  /* Play = a real data-playbtn (shared bottom bar). v30.5 fix for the
     invisible button: paintSpBar() rewrites every [data-playbtn]'s
     innerHTML to a bare icon svg, and .rsplay svg had no size rule —
     an un-sized svg glyph. CSS sizes it now, and paintSpBar preserves
     the .rsplay-label text. */
  const playBtn = src ? spPlayBtnHTML(src, effTitle || "song", JSON.stringify({ q: "single", owner: t.authorEmail || "", pidDoc: origId, sid: (eff && eff.singleId) || "" }), coverOf(eff)) : "";
  const projBtn = t.kind === "project" ? postProjectHTML(t) : "";
  /* v30.5: avatar + display name open the ORIGINAL post popup too.
     They used to be <a> profile links — the reason "clicking into a
     reshare just goes to the author's page". Legacy reshares (no
     stored original id) keep the profile link, the only honest
     target left for them. One tick only (displayNameHTML), name over
     @handle, as before. */
  /* v30.6: legacy reshares (no stored id) ALSO get the open-original
     spans — wireReshareBoxes resolves the id from the snapshot on tap,
     so avatar/name/box all land on the post popup, never the profile.
     The profile link survives only as the last-resort fallback when
     the original genuinely cannot be found. */
  const avHTML = `<span class="rsav-open" data-rsopenorig="1" role="button" tabindex="0" title="Open the original ${esc(kindWord)}" aria-label="Open the original ${esc(kindWord)}">${avatarFor(t.authorEmail, profiles)}</span>`;
  const nameHTML = `<span class="rsname-open" data-rsopenorig="1" role="button" tabindex="0" title="Open the original ${esc(kindWord)}">${displayNameHTML(t.authorEmail, profiles)}</span>`;
  const socials = origId
    ? `<button type="button" class="small ${likedOrig ? "on" : ""}" data-rslike="${esc(origId)}" data-rsfor="${esc(post.id)}" aria-label="Like the original post">${ico("heart", likedOrig)} <span data-rsccount="${esc(origId)}">${likeCount}</span></button>
          <button type="button" class="small" data-rscomments="${esc(origId)}" data-rsfor="${esc(post.id)}" aria-label="Comments on the original post">${ico("comment")} <span data-rscomcount="${esc(origId)}">${commentCount}</span></button>`
    : `<button type="button" class="small" data-rsopenorigbtn="${esc(post.id)}" aria-label="Open the original post">${ico("heart")} <span data-rsccount="${esc(post.id)}">${likeCount}</span></button>
          <button type="button" class="small" data-rsopenorigbtn="${esc(post.id)}" aria-label="Open the original post">${ico("comment")} <span data-rscomcount="${esc(post.id)}">${commentCount}</span></button>`;
  /* v30.6: the snapshot is stashed on the box (base64 of its JSON) so
     wireReshareBoxes can resolve legacy reshares on tap and hydrate
     their counts — no extra render pass needed. */
  const snapB64 = (() => { try { return btoa(unescape(encodeURIComponent(JSON.stringify(t)))); } catch (_) { return ""; } })();
  return `<div class="post-reshareof is-link" data-rsbox="${esc(post.id)}" data-rstarget="${esc(origId)}" data-rsauthor="${esc(t.authorEmail)}" data-rssnap="${esc(snapB64)}" role="link" tabindex="0" title="Open the original ${esc(kindWord)}">
    <div class="post-reshareof-main">${avHTML}
      <div class="grow">
        <div class="rsby"><span class="rsname-line"><b>${nameHTML}</b></span>${handle ? `<span class="rshandle">${esc(handle)}</span>` : ""}<span class="rstime">· ${esc(fmtWhen(t.createdAt))}</span></div>
        ${t.kind === "song" || t.kind === "project" ? `<div class="post-song">${coverHTML(eff)}<div class="grow"><b>${esc(effTitle || "Untitled")}</b><small>${t.kind === "song" ? "Song" : "Project"}</small>${t.kind === "song" ? madeTag(eff || t) : ""}</div>${playBtn}${projBtn}</div>` : effTitle && !outsideOf(said) ? `<div style="font-weight:700;margin-top:2px">${esc(effTitle)}</div>` : ""}
        ${wordsOf(said) ? `<div class="rsbody">${postTextHTML(wordsOf(said).slice(0, 600))}</div>` : ""}
        ${outsideHTML(said)}${postMediaHTML(eff)}
        <div class="rsrow" data-rsrow="${esc(post.id)}">
          ${socials}${opts.feed && origId ? reshareBtnHTML(live || { id: origId, reshareCount: t.reshareCount || 0 }) : ""}
        </div>
        <div class="rscomments" data-rscommentslist="${esc(post.id)}" style="display:none"></div>
      </div>
    </div></div>`;
}
/* Wire one reshare box: tap anywhere on the box (except its buttons/links)
   opens the ORIGINAL post's popup; its like/comment buttons act on the
   original live. Called from wirePostCards for every rendered card. */
function wireReshareBoxes(rootEl, profiles = {}, repaint = null) {
  if (!rootEl) return;
  /* --- tap-through: click the box → the original post popup --- */
  rootEl.querySelectorAll("[data-rsbox]").forEach(box => {
    const snapOf = () => {
      try { return box.dataset.rssnap ? JSON.parse(decodeURIComponent(escape(atob(box.dataset.rssnap)))) : null; } catch (_) { return null; }
    };
    const go = async () => {
      /* v30.6: legacy reshares (no stored postId) resolve their original
         from the snapshot instead of falling back to the profile — the
         exact bug reported against v30.5. Profile is now ONLY the
         last resort when the original truly cannot be found. */
      let origId = box.dataset.rstarget || "";
      if (!origId) origId = await resolveLegacyOriginalId(snapOf(), box);
      if (!origId) { location.hash = profileHref(box.dataset.rsauthor); return; }
      const live = await liveOriginalOf(origId, null);
      if (!live) { toast("That original post was deleted.", true); return; }
      openPostPopup(live.id);
    };
    box.addEventListener("click", e => {
      if (pressedIn(e, "button,a,input,textarea,select,video,form,.rscomments,[data-playbtn]") || String(window.getSelection() || "")) return;
      go();
    });
    box.addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.target.closest("button,a,input,textarea,select")) { e.preventDefault(); go(); }
    });
    /* v30.5: avatar + display name are part of the box now — they open
       the original post popup (they used to be profile <a> links, the
       exact reason clicking a reshare landed on the author's page).
       Enter/Space on them opens it too. */
    box.querySelectorAll("[data-rsopenorig]").forEach(el => {
      el.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); go(); });
      el.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); go(); }
      });
    });
    /* v30.6 legacy reshares (no stored original id): the like/comment
       buttons now RESOLVE the original from the snapshot and act on it
       live, exactly like id-carrying reshares. Profile only if the
       original can't be found anywhere. */
    box.querySelectorAll("[data-rsopenorigbtn]").forEach(b => {
      b.addEventListener("click", async e => {
        e.stopPropagation();
        const isLike = b.hasAttribute("data-rsopenorigbtn") && !!b.querySelector(".ic-heart");
        let origId = box.dataset.rstarget || "";
        if (!origId) origId = await resolveLegacyOriginalId(snapOf(), box);
        if (!origId) { location.hash = profileHref(box.dataset.rsauthor); return; }
        if (isLike) {
          const likeBtn = box.querySelector("[data-rslike]");
          if (likeBtn) { likeBtn.click(); return; }
          /* first tap upgrades the box: re-render via repaint if we have one */
          try {
            const next = await toggleLike(origId); if (!next) return;
            b.innerHTML = `${ico("heart", next.includes(email))} <span data-rsccount="${CSS.escape(origId)}">${next.length}</span>`;
            b.classList.toggle("on", next.includes(email));
          } catch (err) { toast(errText(err), true); }
        } else {
          /* comment button: open the comments panel inside THIS box,
             scoped to the reshare card — never the first [data-comments]
             elsewhere on the page (the v30.5 open/close bug). */
          toggleReshareComments(origId, box.dataset.rsbox, profiles, box.closest("[data-post]") || box);
        }
      });
    });
    /* v30.6: legacy boxes also hydrate their counts once the original
       resolves, so the ♡/💬 numbers stop showing reshare-time zeros. */
    if (!box.dataset.rstarget) {
      resolveLegacyOriginalId(snapOf(), box).then(found => {
        if (!found) return;
        liveOriginalOf(found, null).then(d => {
          if (!d) return;
          const likes = Array.isArray(d.likes) ? d.likes : [];
          box.querySelectorAll("[data-rsccount]").forEach(x => x.textContent = likes.length);
          box.querySelectorAll("[data-rscomcount]").forEach(x => x.textContent = d.commentCount || 0);
          const pb = box.querySelector("[data-playbtn]");
          const src = audioSrcOf(d);
          if (pb && src) { pb.dataset.src = src; pb.dataset.title = d.title || d.fileName || "song"; pb.dataset.cover = coverOf(d) || ""; }
        }).catch(() => {});
      }).catch(() => {});
    }
  });
  /* --- v30.5: hydrate LIVE counts onto every reshare box. The box
     renders from the snapshot taken at reshare time (0 likes, 0
     comments forever); now each box with a stored original id is
     refreshed from postRefs or one getDoc of the original, and its
     play button re-pointed at the live audio. One getDoc per distinct
     original per paint. --- */
  (function hydrateReshares() {
    const ids = new Set();
    rootEl.querySelectorAll("[data-rstarget]").forEach(b => { if (b.dataset.rstarget) ids.add(b.dataset.rstarget); });
    ids.forEach(id => {
      const paint = d => {
        if (!d) return;
        const likes = Array.isArray(d.likes) ? d.likes : [];
        const liked = likes.includes(email);
        document.querySelectorAll(`[data-rslike="${CSS.escape(id)}"]`).forEach(x => {
          x.classList.toggle("on", liked);
          x.innerHTML = `${ico("heart", liked)} <span data-rsccount="${CSS.escape(id)}">${likes.length}</span>`;
          x.setAttribute("aria-label", "Like the original post");
        });
        document.querySelectorAll(`[data-rsccount="${CSS.escape(id)}"]`).forEach(x => { x.textContent = likes.length; });
        document.querySelectorAll(`[data-rscomcount="${CSS.escape(id)}"]`).forEach(x => { x.textContent = d.commentCount || 0; });
        /* older reshares didn't carry the photo or video along */
        if (safeUrl(d.mediaURL)) document.querySelectorAll(`[data-rsbox][data-rstarget="${CSS.escape(id)}"]`).forEach(b => { if (!b.querySelector(".post-media")) b.querySelector(".rsrow").insertAdjacentHTML("beforebegin", postMediaHTML(d)); });
        const src = audioSrcOf(d);
        document.querySelectorAll(`[data-rsbox][data-rstarget="${CSS.escape(id)}"] [data-playbtn]`).forEach(pb => {
          if (src) pb.dataset.src = src;
          pb.dataset.title = d.title || d.fileName || "song";
          pb.dataset.cover = coverOf(d) || "";
        });
      };
      const known = postRefs.get(id);
      if (known) { paint(known); return; }
      liveOriginalOf(id, null).then(paint).catch(() => {});
    });
  })();
  /* --- live like on the original post --- */
  rootEl.querySelectorAll("[data-rslike]").forEach(b => b.onclick = async e => {
    e.stopPropagation();
    const id = b.dataset.rslike;
    try {
      const next = await toggleLike(id); if (!next) return;
      document.querySelectorAll(`[data-rslike="${CSS.escape(id)}"]`).forEach(x => {
        x.classList.toggle("on", next.includes(email));
        x.innerHTML = `${ico("heart", next.includes(email))} <span data-rsccount="${CSS.escape(id)}">${next.length}</span>`;
      });
      document.querySelectorAll(`[data-like="${CSS.escape(id)}"]`).forEach(x => {
        x.classList.toggle("on", next.includes(email));
        x.innerHTML = `${ico("heart", next.includes(email))} ${next.length}`;
      });
    } catch (err) { toast(errText(err), true); }
  });
  /* --- live comments on the original post --- */
  rootEl.querySelectorAll("[data-rscomments]").forEach(b => b.onclick = e => {
    e.stopPropagation();
    /* v30.6: scoped to this reshare's own card (the popup-aware root) so
       the panel opens HERE, not wherever the first matching box sits. */
    toggleReshareComments(b.dataset.rscomments, b.dataset.rsfor, profiles, b.closest("[data-post]") || b);
  });
}
/* v30.6.1: comment counts hydrate WITHOUT opening the comments panel.
     commentCount is created at 0 and (until now) only ever corrected
     in-memory after someone opened the thread — so every card read 0
     until YOU opened it. Rules forbid updating another user's post doc
     (update = likes-only), so the count is NEVER persisted; instead each
     visible count hydrates its own subcollection once, and the true
     number is cached in postRefs (which then paints into every render).
     One getDocs per distinct post on screen; deduped via _ccHydrating.
     Also reloads just-closed panels so reopening shows fresh comments
     without re-subscribing. */
const _ccHydrating = new Set();
function syncCommentCountDom(postId, n) {
  document.querySelectorAll('[data-ccount="' + CSS.escape(postId) + '"]').forEach(x => x.textContent = n);
  document.querySelectorAll('[data-rscomcount="' + CSS.escape(postId) + '"]').forEach(x => x.textContent = n);
  const ref = postRefs.get(postId);
  if (ref) ref.commentCount = n;
}
async function hydrateCommentCount(postId) {
  if (!postId || !db) return;
  if (_ccHydrating.has(postId)) return;
  _ccHydrating.add(postId);
  try {
    const thread = collection(db, "posts", postId, "comments");
    const n = await getCountFromServer(thread).then(r => r.data().count, async () => (await getDocs(thread)).size);
    syncCommentCountDom(postId, n);
  } catch (_) { /* leave the stored number; panel open still updates it */ }
  finally { setTimeout(() => _ccHydrating.delete(postId), 4000); }
}
async function hydrateCommentCountsIn(rootEl) {
  if (!rootEl || !rootEl.querySelectorAll) return;
  const ids = new Set();
  rootEl.querySelectorAll("[data-ccount]").forEach(el => { const v = el.dataset.ccount; if (v) ids.add(v); });
  rootEl.querySelectorAll("[data-rscomcount]").forEach(el => { const v = el.dataset.rscomcount; if (v) ids.add(v); });
  ids.forEach(id => hydrateCommentCount(id));
}
/* When a comments panel closes, forget its loaded state so the next
   open re-reads (a comment posted elsewhere while closed would
   otherwise be invisible until a full route change). */
const _ccObserver = (typeof MutationObserver !== "undefined") ? new MutationObserver(muts => {
  try {
    muts.forEach(m => {
      if (m.type === "attributes" && m.attributeName === "style") {
        const el = m.target;
        if (el && el.style && el.style.display === "none") { delete el.dataset.ccLoaded; delete el.dataset.loaded; }
      }
    });
  } catch (_) {}
}) : null;
function armCommentsCloseObserver() {
  if (!_ccObserver || !document.body) return;
  try { _ccObserver.observe(document.body, { attributes: true, attributeFilter: ["style"], subtree: true }); } catch (_) {}
}
function ensureCommentsFresh(wrap, postId) {
  if (!wrap) return;
  if (wrap.dataset.ccWired) return;
  wrap.dataset.ccWired = "1";
  wrap.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("button");
    if (!b) return;
    if (b.querySelector(".ic-comment")) { delete wrap.dataset.ccLoaded; }
  }, true);
}
function toggleReshareComments(origId, reshareId, profiles = {}, scopeRoot = null) {
  /* v30.6: when a scope root is given (the reshare card / popup body),
     only THAT card's comments panel toggles. The old document-wide
     querySelector grabbed the first matching panel on the page — with
     the same post reshared twice, or a reshare + its original both on
     screen, the wrong one opened and the button looked dead. */
  const wrap = scopeRoot
    ? scopeRoot.querySelector(`[data-rscommentslist="${CSS.escape(reshareId)}"]`)
    : document.querySelector(`[data-rscommentslist="${CSS.escape(reshareId)}"]`);
  if (!wrap) return;
  ensureCommentsFresh(wrap, origId);
  if (wrap.style.display !== "none" && wrap.dataset.open) { wrap.style.display = "none"; wrap.dataset.open = ""; wrap.innerHTML = ""; return; }
  if (wrap.dataset.ccLoaded === "1") { wrap.innerHTML = ""; }
  wrap.style.display = ""; wrap.dataset.open = "1";
  /* v30.3: the reply form + “No comments yet” line render IMMEDIATELY —
     “Loading comments…” only shows if the snapshot has not landed in
     1.2s, and the first snapshot always replaces it. (v30 kept a
     permanent Loading div above the list that nothing ever removed.)
     Replies post to the ORIGINAL post. */
  wrap.innerHTML = `<div class="rscload empty" style="display:none">Loading comments…</div>
    <div class="rsclist"><div class="empty">No comments yet — be the first.</div></div>
    <form class="post-commentform" data-rscform="${esc(origId)}"><input maxlength="500" required placeholder="Reply to the original…" aria-label="Reply to original"><button class="hot">Post</button></form>`;
  wireReply(wrap.querySelector("form"), text => addComment(origId, text));
  const listEl = wrap.querySelector(".rsclist");
  const loadEl = wrap.querySelector(".rscload");
  const slowTimer = setTimeout(() => { if (loadEl && !wrap.dataset.loaded) loadEl.style.display = ""; }, 1200);
  const unsub = onSnapshot(query(collection(db, "posts", origId, "comments"), orderBy("createdAt", "asc")), snap => {
    wrap.dataset.loaded = "1"; clearTimeout(slowTimer);
    if (loadEl) loadEl.style.display = "none";
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(c => !isHiddenAuthor(c.authorEmail));
    wrap.dataset.ccLoaded = "1";
    listEl.innerHTML = items.length ? items.map(c => {
      const mine = c.authorEmail === email;
      const ca = authorOf(c.authorEmail, profiles);
      const chandle = handleOf(c.authorEmail, profiles);
      return `<div class="post-comment">${avatarLink(c.authorEmail, profiles)}<div class="grow"><b>${nameLink(c.authorEmail, profiles) || esc(ca.name)}</b>${chandle ? ` <span class="cchandle">${esc(chandle)}</span>` : ""}<small>${esc(fmtWhen(c.createdAt))}</small><br>${esc(c.text)}</div>${mine ? `<button type="button" class="small danger" data-rsdelcomment="${esc(c.id)}" data-rspid="${esc(origId)}">✕</button>` : ""}</div>`;
    }).join("") : '<div class="empty">No comments on the original yet — be the first.</div>';
    syncCommentCountDom(origId, items.length);
    listEl.querySelectorAll("[data-rsdelcomment]").forEach(b2 => b2.onclick = async () => {
      try { await removeComment(origId, b2.dataset.rsdelcomment); }
      catch (err) { toast(errText(err), true); }
    });
  }, e => { clearTimeout(slowTimer); loadEl.style.display = "none"; listEl.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; });
  routeSubs.push(unsub);
}
/* Scroll a post card into view and flash it (reshare tap-through landing). */
function focusPostById(postId) {
  if (!postId) return;
  const tryFocus = () => {
    const card = document.querySelector(`[data-post="${CSS.escape(postId)}"]`);
    if (!card) return false;
    card.scrollIntoView({ behavior: document.documentElement.classList.contains("sp-nomotion") ? "auto" : "smooth", block: "center" });
    card.classList.add("post-flash");
    setTimeout(() => card.classList.remove("post-flash"), 2600);
    return true;
  };
  if (tryFocus()) return;
  let tries = 0;
  const iv = setInterval(() => { if (tryFocus() || ++tries > 20) clearInterval(iv); }, 250);
  setTimeout(() => clearInterval(iv), 6000);
}
/* ---------- v30.3: post popup (the post's own little page) ----------
   Clicking any post card body — or a reshare box — opens this modal with
   the FULL original post (reshares resolve to their original), its own
   player, live like button, and the comments thread underneath. Delete
   inside is for the author only. “View on profile ↓” jumps to the card in
   the feed/profile list (scroll + flash) and closes the popup. */
let postPopupCleanup = null;
function closePostPopup() {
  const pop = $("#postPop"); if (pop) pop.remove();
  if (postPopupCleanup) { postPopupCleanup(); postPopupCleanup = null; }
}
async function openPostPopup(postId, opts = {}) {
  if (!postId) return;
  closePostPopup();
  sweepStaleDialogs();
  let post = postRefs.get(postId) || null;
  if (!post) {
    try {
      const snap = await getDoc(doc(db, "posts", postId));
      if (!snap.exists()) { toast("That post was deleted.", true); return; }
      post = { id: snap.id, ...snap.data() }; postRefs.set(post.id, post);
    } catch (err) { toast(errText(err), true); return; }
  }
  learn("open", post);
  /* A reshare's popup IS the original post. */
  if (post.kind === "reshare" && post.reshareOf && post.reshareOf.postId) {
    const orig = await liveOriginalOf(post.reshareOf.postId, post.reshareOf);
    if (orig) post = orig;
  }
  let profiles = feed && feed.ready ? feed.profiles : {};
  if (!Object.keys(profiles).length) { try { profiles = await loadProfiles(); } catch (_) {} }
  const wrap = document.createElement("div");
  wrap.id = "postPop"; wrap.className = "exp open postpop"; wrap.setAttribute("role", "dialog"); wrap.setAttribute("aria-modal", "true"); wrap.setAttribute("aria-label", "Post");
  wrap.innerHTML = `<div class="expbox postbox" role="document">
    <div class="wn-head"><h2>Post</h2>
      <button type="button" class="small win-close" id="postPopClose" aria-label="Close">Close ✕</button></div>
    <div id="postPopBody">${postCardHTML(post, profiles, { popup: true })}</div>
  </div>`;
  document.body.appendChild(wrap);
  const close = () => {
    wrap.remove();
    document.removeEventListener("keydown", onKey);
    wrap.removeEventListener("click", onClick);
    wrap.removeEventListener("mousedown", onDown);
    if (postPopupCleanup === close) postPopupCleanup = null;
  };
  postPopupCleanup = close;
  const onKey = e => { if (e.key === "Escape") close(); };
  let downPt = null;
  const onDown = e => { downPt = (e.target === wrap) ? { x: e.clientX, y: e.clientY } : null; };
  const onClick = e => {
    if (e.target !== wrap || !downPt) return;
    if (Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) <= 6) close();
    downPt = null;
  };
  document.addEventListener("keydown", onKey); wrap.addEventListener("click", onClick); wrap.addEventListener("mousedown", onDown);
  const body = wrap.querySelector("#postPopBody");
  const repaintPopup = () => {
    const cur = postRefs.get(post.id) || post;
    body.innerHTML = postCardHTML(cur, profiles, { popup: true });
    wirePostCards(body, profiles, null);
    postPopupWireExtras(wrap, cur, profiles);
  };
  wirePostCards(body, profiles, null);
  postPopupWireExtras(wrap, post, profiles);
  const closeBtn = wrap.querySelector("#postPopClose");
  if (closeBtn) closeBtn.onclick = close;
  /* Live: keep the popup's like count + player honest if the post changes
     underneath (e.g. liked from a reshare behind it). */
  const unsubPost = onSnapshot(doc(db, "posts", post.id), snap => {
    if (!snap.exists()) { close(); toast("That post was deleted.", true); return; }
    /* v30.9.22: if the project/single behind this post was deleted while the
       popup sat open, close it instead of repainting a dead card. */
    { const d0 = { id: snap.id, ...snap.data() }; if (!postLooksAlive30922(d0)) { close(); toast("That project or single was deleted, so this post is gone too.", true); return; } }
    const d = { id: snap.id, ...snap.data() }, same = postSig(d) === postSig(post);
    if (post.commentCount) d.commentCount = post.commentCount;
    postRefs.set(d.id, d); post = d;
    if (document.body.contains(wrap)) { if (same) paintPostCounts(d); else repaintPopup(); }
  }, () => {});
  routeSubs.push(unsubPost);
  const prevClose = postPopupCleanup;
  postPopupCleanup = () => { try { unsubPost(); } catch (_) {} if (prevClose) prevClose(); };
}
function postPopupWireExtras(wrap, post, profiles = {}) {
  const body = wrap.querySelector("#postPopBody"); if (!body) return;
  if (!wrap.querySelector("[data-postpop-jump]")) {
    const jump = document.createElement("button");
    jump.type = "button"; jump.className = "small"; jump.dataset.postpopJump = post.id; jump.textContent = "View on profile";
    wrap.querySelector("#postPopClose").before(jump);
    jump.onclick = () => {
      closePostPopup();
      const href = profilePostHref(post.authorEmail, post.id);
      if (location.hash === href) { try { route(); } catch (_) {} requestAnimationFrame(() => focusPostById(post.id)); }
      else location.hash = href;
    };
  }
  /* Auto-open the thread inside the popup so the post page reads as one
     page: post on top, comments straight underneath — no extra tap. */
  const cwrap = body.querySelector(`[data-comments="${CSS.escape(post.id)}"]`);
  if (cwrap && !cwrap.dataset.open) togglePostComments(post.id, profiles, null, body);
}
/* A post about a deleted project or single is hidden from here, never deleted. These lists
   can be behind: up to v31.1.1 that wiped song posts minutes after they were made.
   Deleting the project or the single is what takes its posts with it. */
let projectsSure = false;   /* the server has sent my whole project list */
const shelves = new Map();  /* owner -> ids of their singles, while their profile is open */
function goneForSure(p) {
  const who = String(p.authorEmail || "").toLowerCase();
  if (p.kind === "project" && p.projectId) return who === email && projectsSure && !projects.some(x => x.id === p.projectId);
  if (p.kind === "song" && p.singleId) return shelves.has(who) && !shelves.get(who).has(String(p.singleId));
  return false;
}
function postLooksAlive30922(post) { return !!post && !goneForSure(post) && !(post.kind === "reshare" && post.reshareOf && goneForSure(post.reshareOf)); }
/* One cascade for every lane: delete the given post docs (fan-out: the posts
   resharing them, and the linked single doc when the author is the deleter),
   then purge the local caches + player queue and repaint. */
async function deleteFeedPostsCascade30922(postIds) {
  const ids = [...new Set((postIds || []).filter(Boolean).map(String))];
  if (!ids.length) return 0;
  const doomed = [];
  const seen = new Set(ids);
  try {
    const snap = await getDocs(query(collection(db, "posts"), where("kind", "==", "reshare")));
    snap.docs.forEach(d => {
      const p = { id: d.id, ...d.data() };
      const target = p.reshareOf && p.reshareOf.postId ? String(p.reshareOf.postId) : "";
      if (target && seen.has(target) && !doomed.includes(p.id)) doomed.push(p.id);
    });
  } catch (_) {}
  const all = [...ids, ...doomed];
  const batch = writeBatch(db);
  all.forEach(id => batch.delete(doc(db, "posts", id)));
  await batch.commit();
  all.forEach(id => postRefs.delete(id));
  try { const q = spQueue.filter(it => ids.includes(String(it.postId || ""))); if (q.length) spPurgeQueueForSong({ postId: ids[0] }); } catch (_) {}
  return all.length;
}
function postCardHTML(post, profiles = {}, opts = {}) {
  const a = authorOf(post.authorEmail, profiles);
  const likes = Array.isArray(post.likes) ? post.likes : [];
  const liked = likes.includes(email);
  const kindLabel = post.kind === "song" ? "Song" : post.kind === "project" ? "Project" : post.kind === "reshare" ? "Reshare" : "Thought";
  /* v30.9.23: pinned state. The pin lives on the AUTHOR's profile doc
     (pinnedPostId) — one pin per profile by construction, and only the
     owner can move it under the existing profile-update rules, so pinning
     needs no rules change. Resolved before the gone-stub below so the
     marker can render there too. */
  const authorProf30923 = (profiles && (profiles[post.authorEmail] || profiles[String(post.authorEmail || "").toLowerCase()])) || (String(post.authorEmail || "").toLowerCase() === String(email || "").toLowerCase() ? myProfile : null) || {};
  const pinned30923 = !!authorProf30923.pinnedPostId && String(authorProf30923.pinnedPostId) === String(post.id);
  /* v30.9.22: a post whose project/single was deleted renders a quiet stub —
     never a dead "Open project" button into a missing page. */
  if (!postLooksAlive30922(post)) {
    return `<article class="postcard postgone" data-postgone="${esc(post.id)}">
      <div class="p-author">${avatarLink(post.authorEmail, profiles)}<div class="grow"><b>${nameLink(post.authorEmail, profiles)}</b><small>${esc(postWhen(post))}</small></div>
        ${pinned30923 ? '<span class="post-pinned">Pinned</span>' : ""}<span class="post-kind">${kindLabel}</span></div>
      <div class="post-text" style="color:var(--mute)">This ${kindLabel === "Reshare" ? "post" : post.kind === "project" ? "project" : "single"} was deleted, so only you can see this.</div>
      ${String(post.authorEmail || "").toLowerCase() === email ? `<div class="post-actions"><button type="button" class="small" data-delpost="${esc(post.id)}">Delete</button></div>` : ""}
    </article>`;
  }
  const when = [postCreatedMs(post) && `<span data-when="${postCreatedMs(post)}">${esc(postWhen(post))}</span>`, post.editedAt && "edited"].filter(Boolean).join(" · ");
  const menu = postMenuHTML(post, opts, pinned30923);
  /* v30.3: in the feed/list the whole card body opens the post popup
     (controls excluded in wirePostCards); inside the popup itself the
     card is static — no nested popup. */
  const open = `<article class="postcard${opts.popup ? "" : " is-clickable"}${opts.feed ? " in-feed" : ""}" data-post="${esc(post.id)}"${opts.popup ? "" : ` data-openpost="${esc(post.id)}"`}>`;
  /* v31.1.0: a reshare in the feed is the original with one line saying who passed it on. */
  if (opts.feed && post.kind === "reshare") return `${open}<div class="rs-head"><span class="grow">${ico("reshare")} ${nameLink(post.authorEmail, profiles)} reshared${when ? " · " + when : ""}</span>${menu}</div>${reshareTargetHTML(post, profiles, { feed: true })}</article>`;
  const text = wordsOf(post);
  let body = "";
  if (post.kind === "song") body += `<div class="post-song">${coverHTML(post)}<div class="grow"><b>${esc(post.title || post.fileName || "Untitled song")}</b><small>${esc(displayLabel(post.authorEmail, profiles))}</small>${madeTag(post)}</div>${audioSrcOf(post) ? playerHTML(post, { title: post.title || post.fileName || "" }) : ""}</div>`;
  if (post.kind === "project") body += `<div class="post-song">${coverHTML(post)}<div class="grow"><b>${esc(post.title || post.projectName || "Project")}</b><small>Project</small></div>${postProjectHTML(post)}</div>`;
  if (text) body += `<div class="post-text">${postTextHTML(text)}</div>`;
  body += outsideHTML(post) + postMediaHTML(post);
  if (post.kind === "reshare") body += reshareTargetHTML(post, profiles);
  return `${open}
    <div class="p-author">${avatarLink(post.authorEmail, profiles)}<div class="grow"><b>${nameLink(post.authorEmail, profiles)}${gameTagHTML(authorProf30923)}</b><small class="p-sub"><span>${esc(handleOf(post.authorEmail, profiles))}</span>${when ? `<span class="p-when">${post.kind === "reshare" ? "reshared " : ""}${when}</span>` : ""}</small></div>
      ${pinned30923 && !opts.feed ? '<span class="post-pinned">Pinned</span>' : ""}${menu}</div>
    ${body}
    <div class="post-actions">
      <button type="button" class="small ${liked ? "on" : ""}" data-like="${esc(post.id)}" aria-label="Like">${ico("heart", liked)} ${likes.length}</button>
      <button type="button" class="small" data-comments-btn="${esc(post.id)}" aria-label="Comments">${ico("comment")} <span data-ccount="${esc(post.id)}">${Number(post.commentCount) || 0}</span></button>
      ${reshareBtnHTML(post)}
    </div>
    <div class="post-comments" data-comments="${esc(post.id)}" style="display:none"></div>
  </article>`;
}
function reshareBtnHTML(post) {
  const on = resharedByMe(post.id), id = esc(post.id);
  return `<button type="button" class="small${on ? " on" : ""}" data-reshare="${id}">${ico("reshare")} <span data-rslbl class="sr-only">${on ? "Reshared" : "Reshare"}</span> <span data-rscount="${id}">${displayReshareCount(post)}</span></button>`;
}
/* Projects are private to their team, so only members get an Open button. */
function postProjectHTML(p) {
  if (!p.projectId) return "";
  if (projectsLoaded && !projects.some(x => x.id === p.projectId)) return '<span class="note" style="margin:0">Team only</span>';
  return `<a class="button" href="#/p/${esc(p.projectId)}"><button type="button" class="small hot">Open</button></a>`;
}
/* Wire like/comment/reshare/delete on a rendered list of post cards. */
/* v30.9.20: the reshare count is DERIVED from the actual reshare docs —
   the stored reshareCount field is only a cache, and it was missing on
   every post whose reshare predated the counter (render showed 0 while
   the button correctly read RESHARED). Legacy reshares (no reshareOf.
   postId) resolve through resolveLegacyOriginalId. When a derived count
   disagrees with the stored field, the stored field is healed by whoever
   is looking at the post (one updateDoc, rules already allow a
   reshareCount-only touch), so later screens read it straight. */
function reshareTargetIdOf(p) {
  if (!p || p.kind !== "reshare") return "";
  if (p.reshareOf && p.reshareOf.postId) return String(p.reshareOf.postId);
  return "";
}
function knownResharesByTarget() {
  const counts = {};
  if (typeof postRefs === "undefined") return counts;
  postRefs.forEach(p => {
    const t = reshareTargetIdOf(p);
    if (t) counts[t] = (counts[t] || 0) + 1;
  });
  return counts;
}
function displayReshareCount(post) {
  const stored = post ? (Number(post.reshareCount) || 0) : 0;
  const derived = post ? (knownResharesByTarget()[post.id] || 0) : 0;
  return Math.max(stored, derived);
}
/* Ids whose legacy reshares are still being resolved — never double-run. */
const legacyCountInFlight = new Set();
/* v30.9.20: one session-cached load of EVERY reshare doc. The on-screen
   pool alone misses reshares that live on another page (e.g. mdnight
   viewing Ember's profile: mdnight's reshare doc sits on mdnight's own
   profile, so this page's derived count was still 0). Loading all
   reshare docs once per session makes every view derive the truth. */
let allResharesLoaded30920 = false;
let allResharesLoading30920 = null;
function ensureAllResharesLoaded() {
  if (allResharesLoaded30920) return Promise.resolve();
  if (allResharesLoading30920) return allResharesLoading30920;
  allResharesLoading30920 = getDocs(query(collection(db, "posts"), where("kind", "==", "reshare")))
    .then(snap => {
      snap.docs.forEach(d => {
        if (!postRefs.has(d.id)) postRefs.set(d.id, { id: d.id, ...d.data() });
      });
      allResharesLoaded30920 = true;
    })
    .catch(() => {})
    .finally(() => { allResharesLoading30920 = null; });
  return allResharesLoading30920;
}
function healReshareCountsIn(rootEl) {
  try {
    if (!rootEl || !rootEl.querySelectorAll || typeof postRefs === "undefined") return;
    const ids = new Set();
    rootEl.querySelectorAll("[data-rscount]").forEach(el => { if (el.dataset.rscount) ids.add(el.dataset.rscount); });
    if (!ids.size) return;
    const paintCount = (targetId, n) => {
      document.querySelectorAll('[data-rscount="' + CSS.escape(targetId) + '"]').forEach(x => { x.textContent = n; });
    };
    /* Legacy reshares on screen (or recently visited): resolve their
       originals, then register them so the derived counts see them. */
    const legacy = [];
    postRefs.forEach(p => {
      if (p && p.kind === "reshare" && !reshareTargetIdOf(p) && p.reshareOf && p.reshareOf.authorEmail) legacy.push(p);
    });
    const finish = () => {
      const counts = knownResharesByTarget();
      ids.forEach(id => {
        const ref = postRefs.get(id);
        const stored = ref ? (Number(ref.reshareCount) || 0) : 0;
        const derived = counts[id] || 0;
        const n = Math.max(stored, derived);
        if (n > 0) paintCount(id, n);
      });
    };
    /* v30.9.20: finish runs ONCE, after the one-time all-reshares load —
       so derived counts see reshares that live on other pages too. */
    let finished30920 = false;
    const finishOnce = () => {
      if (finished30920) return;
      finished30920 = true;
      ensureAllResharesLoaded().then(() => finish()).catch(() => finish());
    };
    if (!legacy.length) { finishOnce(); return; }
    const pending = legacy.filter(p => !legacyCountInFlight.has(p.id));
    if (!pending.length) { finishOnce(); return; }
    pending.forEach(p => legacyCountInFlight.add(p.id));
    Promise.all(pending.map(p => resolveLegacyOriginalId(p.reshareOf, null).catch(() => "")))
      .then(results => {
        results.forEach((origId, i) => {
          const p = pending[i];
          legacyCountInFlight.delete(p.id);
          if (origId && p.reshareOf && !p.reshareOf.postId) p.reshareOf.postId = origId;
        });
        finishOnce();
      })
      .catch(() => { pending.forEach(p => legacyCountInFlight.delete(p.id)); finishOnce(); });
  } catch (_) {}
}
function hydrateReshareCountsIn(rootEl) { healReshareCountsIn(rootEl); }
/* What an alert says about a post. */
const aboutPost = (p, id) => ({ postId: id, postKind: p.kind || "", postTitle: p.title || p.fileName || plain(p.text).slice(0, 80) });
/* Likes or unlikes a post and tells its author. Gives back who likes it now, or nothing if the post is gone. */
async function toggleLike(id, p) {
  if (!p) { const snap = await getDoc(doc(db, "posts", id)); if (!snap.exists()) { toast("That original post was deleted.", true); return null; } p = snap.data(); }
  const cur = Array.isArray(p.likes) ? p.likes : [], on = !cur.includes(email), next = on ? [...cur, email] : cur.filter(x => x !== email);
  await updateDoc(doc(db, "posts", id), { likes: on ? arrayUnion(email) : arrayRemove(email) });
  p.likes = next; const ref = postRefs.get(id); if (ref) ref.likes = next;
  learn(on ? "like" : "unlike", p);
  const song = keepOf({ ...p, id }); if (song) library().then(l => l.heart(song, id, on)).catch(e => console.warn("library:", e)); /* by itself: trouble there never stops a like */
  if (on) bell("send", p.authorEmail, "likes", aboutPost(p, id)); else bell("drop", p.authorEmail, "likes", { postId: id });
  return next;
}
/* The library (library.js), fetched once someone's in. keepOf says which song a post holds, keepLink one from another service. */
let libraryUp = null;
const songKeeping = () => ({
  db, me: email, doc, collection, query, where, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, onSnapshot, arrayUnion, arrayRemove, stamp: serverTimestamp, time: ms => Timestamp.fromMillis(ms), fromDevice: c => getDocsFromCache(c),
  esc, ico, toast, errText, repaint, ms: tsMsAny, postMs: postCreatedMs, embedOf, nameIn, kindOf, songIn, keepOf, keepLink, keepBtn: s => keepBtn(s), wireOutside, shortHelp: t => shortLinkIn(t) && shortLinkHelp(shortLinkIn(t)), card: (...a) => players.card(...a),
  moreMenu, coverHTML, coverOf, srcOf: audioSrcOf, profileHref, people: peopleBy, nameOf: displayLabel, blocked: who => isBlockedNow(lowerEm(who)), openPost: openPostPopup, wirePlayer, wireDrag, outItem, homeOf, queues: plays, tube: !!FINDER, icons: { play: spIco(SP_PLAY), shuffle: spIco(SP_SHUFFLE) },
  playButton: (src, title, cover, from) => spPlayBtnHTML(src, title, JSON.stringify(from), cover), listBtn: s => listBtn(s), listIcon: s => `<button type="button" class="lib-ic se-plus" data-tolist="${esc(keepable(s))}" aria-label="Add to playlist" title="Add to playlist">${ico("plus")}</button>`,
  albumPage: e => e.kind === "album" && albumOf(e) ? "#/search/album/" + albumOf(e) : "", albumTiles: (host, l) => searching().then(x => x.tiles(host, l)).catch(e => console.warn("albums:", e)), enqueue: async (l, next) => spLineUp(l, next), lists: host => playlists().then(l => l.tiles(host)).catch(e => toast(errText(e), true)),
  play: b => { if (b.dataset.src !== spState.src) spShuffle = false; b.click(); }, shuffle: shuffleFrom,
  copy: async link => { try { await navigator.clipboard.writeText(link); toast("Link copied."); } catch (_) { window.prompt("Copy this link", link); } },
  /* An entry's song as it is now; null when it's been deleted. */
  read: async s => {
    if (s.postId && postRefs.has(s.postId)) return postRefs.get(s.postId);
    const d = await getDoc(s.postId ? doc(db, "posts", s.postId) : doc(db, "users", s.owner, "singles", s.singleId));
    if (!d.exists()) { if (d.metadata.fromCache) throw new Error("offline"); return null; }
    const p = { id: d.id, ...d.data() }; if (s.postId) postRefs.set(d.id, p); return p;
  },
  like: async (id, on) => { const d = await getDoc(doc(db, "posts", id)); if (d.exists() && (d.data().likes || []).includes(email) !== on) await toggleLike(id, d.data()); },
  changed: () => document.querySelectorAll("[data-keep]").forEach(paintKeep)
});
const library = () => libraryUp || (libraryUp = part("library").then(m => m.setup(songKeeping())).then(l => { libraryNow = l; document.querySelectorAll("[data-keep]").forEach(paintKeep); return l; }).catch(e => { libraryUp = null; throw e; }));
/* Playlists (playlists.js), built on the library's rows. */
let listsUp = null;
const playlists = () => listsUp || (listsUp = Promise.all([part("playlists"), library(), part("safety")]).then(([m, l, s]) => m.setup({
  ...songKeeping(), deleteField, confirmClick, dialog: (title, body) => s.dialog({ esc, sweepStaleDialogs }, title, body),
  findSongs: w => searching().then(l => l.songs(w)),
  listLink: (em, m, id) => siteAddress() + "#/profile/" + encodeURIComponent(headSubline(em, m).replace(/^@/, "")) + "/playlist/" + encodeURIComponent(id)
}, l.rows)).catch(e => { listsUp = null; throw e; }));
/* Search (search.js): Song Pool's own songs and people, then Apple's catalogue, which plays from YouTube. photos.js has the artists' pictures. */
let searchUp = null;
const searching = () => searchUp || (searchUp = Promise.all([part("search"), library(), part("photos")]).then(([m, l, x]) => m.setup({
  ...songKeeping(), photos: x.finder({ plain: html => new DOMParser().parseFromString(String(html), "text/html").body.textContent }), langs: navigator.languages || [navigator.language], recent: () => recent().list().map(s => s.link ? (e => e ? { ...s, ...keepLink(e, s.title) } : null)(embedOf(s.link)) : s).filter(Boolean), forget: () => recent().clear(), songs: w => songsNamed(w, m.starts(w)), members: w => membersNamed(w, m.starts(w)),
  person: em => { const ps = Object.fromEntries(peopleSeen); return `<a class="lib-row se-who" data-key="${esc(em)}" href="${esc(profileHref(em))}">${avatarFor(em, ps)}<span class="lib-what">${rowNameHTML(em, ps)}<small>${esc(subLabel(em, ps) || " ")}</small></span></a>`; }
}, l.rows)).catch(e => { searchUp = null; throw e; }));
/* Things in a collection whose field starts with any of these. The database can't look inside words. */
const startingWith = (col, field, any, most) => Promise.all(any.filter(Boolean).map(w => getDocs(query(collection(db, col), where(field, ">=", w), where(field, "<", w + "\uf8ff"), orderBy(field), limit(most))).then(s => s.docs, () => []))).then(l => l.flat());
const hasWords = (t, words) => { const low = t.toLowerCase(); return words.toLowerCase().split(" ").every(w => low.includes(w)); };
const startFirst = (words, name) => (a, b) => name(b).toLowerCase().startsWith(words.toLowerCase()) - name(a).toLowerCase().startsWith(words.toLowerCase());
async function songsNamed(words, spellings) {
  (await startingWith("posts", "title", spellings, 10)).forEach(d => { if (!postRefs.has(d.id)) postRefs.set(d.id, { id: d.id, ...d.data() }); });
  const ps = Object.fromEntries(peopleSeen), by = p => displayLabel(lowerEm(p.authorEmail), ps), l = [...postRefs.values()].filter(p => p && p.kind === "song" && audioSrcOf(p) && !isBlockedNow(lowerEm(p.authorEmail)) && hasWords(`${p.title || p.fileName || ""} ${by(p)}`, words));
  return l.sort((a, b) => postCreatedMs(b) - postCreatedMs(a)).sort(startFirst(words, p => String(p.title || p.fileName || ""))).slice(0, 40).map(keepOf).filter(Boolean);
}
async function membersNamed(words, spellings) {
  const h = normHandle(words), name = em => String((peopleSeen.get(em) || {}).displayName || "");
  (await Promise.all([startingWith("users", "handle", h ? [h, "@" + h] : [], 8), startingWith("users", "displayName", spellings.map(s => s.replace(/^@/, "")), 8)])).flat().forEach(d => peopleSeen.set(d.id, d.data()));
  return [...peopleSeen].filter(([em, u]) => isPersonId(em) && u && (u.displayName || u.handle) && !isBlockedNow(em) && (hasWords(name(em), words) || (h && storedHandle(u).includes(h)))).map(([em]) => em).sort(startFirst(words, name)).slice(0, 20);
}
function renderSearch(p) {
  const v = $("#view"), from = location.hash; v.dataset.pid = ""; v.innerHTML = '<div class="empty">Loading…</div>';
  searching().then(l => { if (location.hash === from && v.isConnected) routeSubs.push(/^(album|artist)$/.test(p[1]) && p[2] ? l.openOne(v, p[1], p[2]) : l.open(v, p[1] || "")); }).catch(e => { console.error(e); if (location.hash === from) v.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; });
}
const queueBtns = s => s && queueable(s) ? `<button type="button" data-toqueue="${esc(keepable(s))}" data-next>Play next</button><button type="button" data-toqueue="${esc(keepable(s))}">Add to queue</button>` : "";
/* Where a song of Apple's lives: its album and who made it. */
const placeBtns = s => { const e = s.link && embedOf(s.link), al = albumOf(e), here = "#/search/album/" + al; return !al ? "" : `${e.kind === "song" && location.hash !== here ? `<a href="${here}">Go to album</a>` : ""}<button type="button" data-toartist="${esc(e.page)}">Go to artist</button>`; };
const listBtn = s => s ? `${queueBtns(s)}<button type="button" data-tolist="${esc(keepable(s))}">Add to playlist</button>${placeBtns(s)}` : "";
document.addEventListener("click", ev => {
  const b = ev.target.closest && ev.target.closest("[data-toartist]"), menu = b && b.closest("details"); if (!b || b.disabled) return;
  if (menu) menu.open = false; b.disabled = true; const from = location.hash; searching().then(l => l.artistPage(b.dataset.toartist)).then(to => { if (location.hash === from) location.hash = to; }, e => toast(errText(e), true)).finally(() => { b.disabled = false; });
});
document.addEventListener("click", ev => {
  const b = ev.target.closest && ev.target.closest("[data-tolist]"), s = b && keepables.get(b.dataset.tolist), menu = b && b.closest("details"); if (!s) return;
  const e = s.link && embedOf(s.link); /* an album goes in as its songs */
  if (menu) menu.open = false; playlists().then(async l => e && albumLink(e) ? l.pick(await searching().then(x => x.albumSongs(e.page)), s.title) : l.pick(s)).catch(e => { console.error(e); toast(errText(e), true); });
});
function renderPlaylist(who, id) {
  const v = $("#view"), from = location.hash; v.dataset.pid = ""; v.innerHTML = '<div class="empty">Loading…</div>';
  (async () => {
    let em = who === undefined ? email : lowerEm(who); if (!isPersonId(em)) em = await findHandleOwner(normHandle(em)); const l = await playlists(); if (location.hash !== from || !v.isConnected) return;
    if (!em || (em !== email && isBlockedNow(em))) { v.innerHTML = `<div class="empty"><b>${em ? "You've blocked this person." : "That playlist isn't there any more."}</b></div>`; return; }
    routeSubs.push(l.open(v, em, id));
  })().catch(e => { console.error(e); if (location.hash === from) v.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; });
}
let libraryNow = null; const keepables = new Map(), keepable = s => { const had = keepables.get(s.id); keepables.set(s.id, s.item || !had || !had.item ? s : { ...s, item: had.item }); return s.id; };
const keepLink = (e, title) => ({ id: "x_" + encodeURIComponent(e.page.replace(/^https:\/\/|\/$/g, "")), title: String(title || "").trim() || nameIn(e), link: e.page });
function keepOf(p) {
  const id = p && p.kind === "reshare" ? reshareTargetIdOf(p) : p && p.id, s = p && p.kind === "reshare" ? postRefs.get(id) || p.reshareOf : p; if (!s || !id) return null;
  if (s.kind === "song") return { id: "p_" + id, title: s.title || s.fileName || "Untitled", owner: lowerEm(s.authorEmail), postId: id };
  const o = outsideOf(s); return o ? keepLink(o.e, s.title) : null;
}
/* Add to library: words in a menu, or a plus that turns into a tick. */
const keepBtn = (s, icon) => s ? `<button type="button" data-keep="${esc(keepable(s))}"${icon ? ' data-keepicon class="keep-ic"' : ""}${keepSays(!!(libraryNow && libraryNow.has(s.id)), icon)}</button>` : "";
const keepSays = (on, icon) => icon ? ` aria-pressed="${on}" aria-label="${on ? "In your library. Remove it" : "Add to library"}" title="${on ? "In your library" : "Add to library"}">${ico(on ? "check" : "plus")}` : `>${on ? "Remove from library" : "Add to library"}`;
function paintKeep(b) {
  const on = !!(libraryNow && libraryNow.has(b.dataset.keep)), icon = b.dataset.keepicon !== undefined; if (b._keeps === on + b.dataset.keep) return; b._keeps = on + b.dataset.keep;
  const t = document.createElement("template"); t.innerHTML = `<button${keepSays(on, icon)}</button>`; const n = t.content.firstChild;
  b.innerHTML = n.innerHTML; for (const a of n.attributes) b.setAttribute(a.name, a.value);
}
document.addEventListener("click", async ev => {
  const b = ev.target.closest && ev.target.closest("[data-keep]"), s = b && keepables.get(b.dataset.keep); if (!s || b.disabled) return;
  b.disabled = true; const was = !!(libraryNow && libraryNow.has(s.id)), menu = b.closest("details.post-more");
  try { toast(await (await library()).keep(s, !was)); } catch (e) { console.error(e); toast(errText(e), true); } finally { b.disabled = false; if (menu) menu.open = false; }
});
/* A reply box works from the moment it shows, even while the comments above it are still loading. */
function wireReply(form, send) {
  form.onsubmit = ev => {
    ev.preventDefault(); const inp = form.querySelector("input"), text = inp.value.trim(); if (!text) return;
    run(form.querySelector("button"), async () => { await send(text); if (inp.value.trim() === text) inp.value = ""; });
  };
}
document.addEventListener("submit", ev => ev.preventDefault()); /* no form may ever reload the page and lose what was typed */
/* Adds a comment, then tells the author and anyone it mentions. */
async function addComment(postId, text) {
  const c = await addDoc(collection(db, "posts", postId, "comments"), { text, authorEmail: email, authorName: myName || email, createdAt: serverTimestamp() });
  const p = postRefs.get(postId); if (!p) return;
  learn("comment", p);
  const about = { ...aboutPost(p, postId), key: c.id };
  bell("send", p.authorEmail, "comments", about); bell("mention", text, about, [lowerEm(p.authorEmail)]);
}
async function removeComment(postId, id) {
  await deleteDoc(doc(db, "posts", postId, "comments", id));
  const p = postRefs.get(postId); if (p) bell("drop", p.authorEmail, "comments", { key: id });
}
function wirePostCards(rootEl, profiles, repaint) {
  if (!rootEl) return;
  hydrateCommentCountsIn(rootEl); /* v30.6.1: true counts without opening comments */
  hydrateReshareCountsIn(rootEl); /* v30.9.18: reshare counts */
  wirePlayer(rootEl); /* v14: dark custom players inside song posts */
  wirePostMenus(rootEl); /* v31.1.0: copy link, edit */
  wireReshareBoxes(rootEl, profiles, repaint); /* v30: tap-through + live original likes/comments */
  /* v30.3: click a post card's body (not its buttons/links/inputs) → its
     own popup page. Reshare boxes handle themselves in wireReshareBoxes
     (they resolve to the original); clicks inside a reshare box are
     skipped here so exactly one popup opens. */
  rootEl.querySelectorAll("[data-openpost]").forEach(card => {
    if (card.dataset.wiredopen) return; card.dataset.wiredopen = "1";
    card.addEventListener("click", e => {
      if (pressedIn(e, "button,a,input,textarea,select,video,details,form,.post-comments,[data-rsbox]")) return;
      if (String(window.getSelection() || "")) return; /* selecting text isn't a click */
      openPostPopup(card.dataset.openpost);
    });
  });
  rootEl.querySelectorAll("[data-like]").forEach(b => b.onclick = async () => {
    const id = b.dataset.like;
    if (!postRefs.get(id) || b.dataset.busy) return;
    b.dataset.busy = "1"; setTimeout(() => { delete b.dataset.busy; }, 400);
    let next; try { next = await toggleLike(id, postRefs.get(id)); } catch (err) { toast(errText(err), true); }
    if (!next) return;
    /* v30.5: keep reshare boxes of this post in step (they show the
       original's live like state). */
    document.querySelectorAll(`[data-rslike="${CSS.escape(id)}"]`).forEach(x => {
      x.classList.toggle("on", next.includes(email));
      x.innerHTML = `${ico("heart", next.includes(email))} <span data-rsccount="${CSS.escape(id)}">${next.length}</span>`;
    });
    if (repaint) repaint(); else b.className = "small " + (next.includes(email) ? "on" : ""), b.innerHTML = `${ico("heart", next.includes(email))} ${next.length}`;
  });
  /* v30.9.19: reshare is a TOGGLE again (v30.9.18 broke the off-switch — every
     click added a duplicate doc and bumped the count). Clicking Reshare when
     you've already reshared this post now UNSPREADS: every reshare doc of
     yours for this post (even the inflated duplicates the bug created) is
     deleted and the count drops by how many were removed. The lookup runs
     against Firestore directly, so it works from any screen, reshared or not. */
  const myResharesOf = async (postId) => {
    const mine = [];
    if (typeof postRefs !== "undefined") postRefs.forEach(p => { if (p && p.kind === "reshare" && p.authorEmail === email && p.reshareOf && p.reshareOf.postId === postId) mine.push(p.id); });
    try {
      const snap = await getDocs(query(collection(db, "posts"), where("authorEmail", "==", email)));
      snap.docs.forEach(d => { const p = d.data(); if (p && p.kind === "reshare" && p.authorEmail === email && p.reshareOf && p.reshareOf.postId === postId && !mine.includes(d.id)) mine.push(d.id); });
    } catch (_) {}
    return mine;
  };
  /* v30.9.20: recount a post's reshares from the docs themselves. The
     stored reshareCount is only a cache — every toggle now rewrites it
     from this true count, so a stale/missing field can never drift the
     number away from reality again. Counting: every postId-carrying
     reshare doc in Firestore, plus any legacy reshare (no postId) that
     resolves to this post — resolved via the known pool first, then one
     author query, and stamped with the postId so it counts directly
     from now on. */
  const recountResharesOf = async (postId) => {
    let count = 0;
    const seen = new Set();
    try {
      const snap = await getDocs(query(collection(db, "posts"), where("kind", "==", "reshare")));
      snap.docs.forEach(d => {
        if (seen.has(d.id)) return;
        const p = d.data();
        if (!p || p.kind !== "reshare") return;
        if (p.reshareOf && String(p.reshareOf.postId || "") === String(postId)) { seen.add(d.id); count++; }
      });
    } catch (_) {}
    /* legacy reshares without reshareOf.postId: known pool first */
    const legacyKnown = [];
    if (typeof postRefs !== "undefined") {
      postRefs.forEach(p => {
        if (p && p.kind === "reshare" && !seen.has(p.id) && p.reshareOf && !p.reshareOf.postId && p.reshareOf.authorEmail) legacyKnown.push(p);
      });
    }
    /* then the original author's posts are already the query we need for
       a full scan — resolve each legacy candidate once */
    const candidates = legacyKnown.slice();
    if (candidates.length) {
      const results = await Promise.all(candidates.map(p => resolveLegacyOriginalId(p.reshareOf, null).catch(() => "")));
      results.forEach((origId, i) => {
        const p = candidates[i];
        if (origId && p.reshareOf && !p.reshareOf.postId) p.reshareOf.postId = origId;
        if (origId && String(origId) === String(postId) && !seen.has(p.id)) { seen.add(p.id); count++; }
      });
    }
    /* register what we read so the on-screen derived counts stay true */
    try {
      const snap2 = await getDocs(query(collection(db, "posts"), where("kind", "==", "reshare")));
      snap2.docs.forEach(d => { if (!postRefs.has(d.id)) { const p = { id: d.id, ...d.data() }; postRefs.set(d.id, p); } });
    } catch (_) {}
    return count;
  };
  /* My mark under a post I reshared. The rules only move the count along with one of these. */
  const reshareMark = postId => doc(db, "posts", postId, "reshares", email);
  const showReshareCount = (postId, n) => {
    const ref = postRefs.get(postId);
    if (ref) ref.reshareCount = n;
    document.querySelectorAll('[data-rscount="' + CSS.escape(postId) + '"]').forEach(x => { x.textContent = n; });
  };
  const paintReshareBtns = (postId, on) => {
    document.querySelectorAll('[data-reshare="' + CSS.escape(postId) + '"]').forEach(x => {
      x.classList.toggle("on", on);
      const lbl = x.querySelector("[data-rslbl]");
      if (lbl) lbl.textContent = on ? "Reshared" : "Reshare";
    });
  };
  rootEl.querySelectorAll("[data-reshare]").forEach(b => b.onclick = async () => {
    const id = b.dataset.reshare;
    const src = postRefs.get(id); if (!src) return;
    /* already reshared by me? clicking again unshares */
    const mine = await myResharesOf(id).catch(() => []);
    if (mine.length) {
      try {
        const batch = writeBatch(db), mark = reshareMark(id), counted = (await getDoc(mark).catch(() => null))?.exists();
        mine.forEach(rid => batch.delete(doc(db, "posts", rid)));
        if (counted) { batch.delete(mark); batch.update(doc(db, "posts", id), { reshareCount: increment(-1) }); }
        await batch.commit();
        mine.forEach(rid => postRefs.delete(rid));
        bell("drop", src.authorEmail, "reshares", { key: id });
        /* v30.9.20: rewrite the count from the docs, never blind maths. */
        const trueCount = await recountResharesOf(id).catch(() => Math.max(0, (displayReshareCount(src) || 0) - mine.length));
        showReshareCount(id, trueCount);
        paintReshareBtns(id, false); learn("unreshare", src);
        toast("Removed your reshare.");
      } catch (err) { toast(errText(err), true); }
      return;
    }
    const snapshot = {
      postId: id,
      authorEmail: src.authorEmail, kind: src.kind, title: src.title || "", text: src.text || "",
      likeCount: Array.isArray(src.likes) ? src.likes.length : 0, likes: Array.isArray(src.likes) ? src.likes : [], commentCount: src.commentCount || 0,
      made: src.made || "", fileName: src.fileName || "", fileType: src.fileType || "", fileSize: src.fileSize || 0, dataUrl: src.dataUrl || "", audioUrl: src.audioUrl || "", storagePath: src.storagePath || "",
            coverURL: src.coverURL || "", projectId: src.projectId || "", projectName: src.projectName || "", singleId: src.singleId || "",
      mediaURL: src.mediaURL || "", mediaKind: src.mediaKind || "", mediaName: src.mediaName || "",
      createdAt: src.createdAt && src.createdAt.toMillis ? src.createdAt.toMillis() : Date.now()
    };
    try {
      const newRef = doc(collection(db, "posts")), batch = writeBatch(db), mark = reshareMark(id), counted = (await getDoc(mark).catch(() => null))?.exists();
      batch.set(newRef, {
        kind: "reshare", authorEmail: email, authorName: myName || email, text: "", title: "", reshareOf: snapshot,
        likes: [], commentCount: 0, createdAt: serverTimestamp()
      });
      if (!counted) { batch.set(mark, { at: serverTimestamp() }); batch.update(doc(db, "posts", id), { reshareCount: increment(1) }); }
      await batch.commit();
      postRefs.set(newRef.id, { id: newRef.id, kind: "reshare", authorEmail: email, reshareOf: snapshot, likes: [], commentCount: 0 });
      /* The alert opens their reshare. If they undo it, it opens your post instead. */
      bell("again", src.authorEmail, "reshares", { ...aboutPost(src, newRef.id), key: id, link: "#/post/" + id });
      /* v30.9.20: rewrite the original's count from the docs — no blind
         increment, so the number can never disagree with the reshares
         that actually exist (the v30.9.19 "RESHARED · 0" bug). */
      try {
        const trueCount = await recountResharesOf(id).catch(() => (Number(src.reshareCount) || 0) + 1);
        showReshareCount(id, trueCount);
      } catch (_) { /* count is a nicety; the reshare itself already landed */ }
      paintReshareBtns(id, true); learn("reshare", src);
      toast("Reshared to your profile.");
    } catch (err) { toast(errText(err), true); }
  });
  /* v30.9.23: Pin / Unpin (author only). Writes pinnedPostId on MY profile
     doc — one pin at a time by construction, no rules change needed. The
     in-memory profile + the profiles map passed to this wiring are updated
     too, so the repaint shows the marker + new order immediately. */
  rootEl.querySelectorAll("[data-pinpost]").forEach(b => b.onclick = async () => {
    const id = b.dataset.pinpost;
    const cur = postRefs.get(id);
    if (!cur || String(cur.authorEmail || "").toLowerCase() !== String(email || "").toLowerCase()) return;
    const myProfRef30923 = (profiles && (profiles[email] || profiles[String(email || "").toLowerCase()])) || null;
    const curPin30923 = (myProfile && myProfile.pinnedPostId) || (myProfRef30923 && myProfRef30923.pinnedPostId) || "";
    const nextPin30923 = String(curPin30923) === String(id) ? "" : id;
    try {
      await updateDoc(doc(db, "users", email), { pinnedPostId: nextPin30923, updatedAt: serverTimestamp() });
      if (myProfile) myProfile.pinnedPostId = nextPin30923;
      if (myProfRef30923) myProfRef30923.pinnedPostId = nextPin30923;
      /* v30.9.26: LIVE re-sort. The pin lives on the PROFILE doc, but the
         profile-posts listener only fires on POST changes — so until now the
         repaint re-rendered in the old order and pinning only "took" after a
         refresh. Re-sort the owner's post cards in the DOM right away (live
         on my own profile page AND on my public profile when others view it:
         the cards carry data-post and the data-postlist container is found
         either way). Repaints then rebuild + rewire as usual. */
      document.querySelectorAll("[data-postlist]").forEach(list30926 => {
        list30926.querySelectorAll(".postcard[data-post]").forEach(card30926 => {
          card30926.style.order = (nextPin30923 && String(card30926.getAttribute("data-post")) === String(nextPin30923)) ? "-1" : "";
        });
        /* belt-and-braces: physically move the pinned card first too, so the
           order holds even before the flex rule paints a frame. */
        if (nextPin30923) {
          const pinCard30926 = list30926.querySelector(`.postcard[data-post="${CSS.escape(String(nextPin30923))}"]`);
          if (pinCard30926 && list30926.firstElementChild !== pinCard30926) list30926.insertBefore(pinCard30926, list30926.firstElementChild);
        }
      });
      toast(nextPin30923 ? "Pinned to your profile." : "Unpinned.");
      document.querySelectorAll("[data-pinpost]").forEach(x => { x.textContent = x.dataset.pinpost === nextPin30923 ? "Unpin from profile" : "Pin to profile"; });
      if (repaint) repaint();
    } catch (err) { toast(errText(err), true); }
  });
  rootEl.querySelectorAll("[data-delpost]").forEach(b => b.onclick = async () => {
    if (!confirmClick(b, "Delete post?")) return;
    const id = b.dataset.delpost;
    /* v26: snapshot the media BEFORE the batch, then delete the post, its
       linked single, and (if nothing else still references them) the actual
       audio/cover files in Storage. */
    const gone = postRefs.get(id);
    try {
      const cmts = await getDocs(collection(db, "posts", id, "comments"));
      /* v30.9.22: reshares of this post go with it — a reshare of a deleted
         original is a dead card. (Own reshares keep their own Delete.) */
      let reshareIds30922 = [];
      try {
        const rSnap = await getDocs(query(collection(db, "posts"), where("kind", "==", "reshare")));
        rSnap.docs.forEach(d => { const p = d.data(); if (p && p.reshareOf && String(p.reshareOf.postId || "") === String(id)) reshareIds30922.push(d.id); });
      } catch (_) {}
      const bch = writeBatch(db);
      cmts.docs.forEach(d => bch.delete(d.ref));
      reshareIds30922.forEach(rid => bch.delete(doc(db, "posts", rid)));
      bch.delete(doc(db, "posts", id));
      await bch.commit();
      reshareIds30922.forEach(rid => postRefs.delete(rid));
    } catch (err) { toast(errText(err), true); return; }
    try { await deletePostMedia(gone); } catch (_) {}
    spPurgeQueueForSong({ postId: id, singleId: (gone && gone.singleId) || "", src: gone ? (gone.audioUrl || gone.dataUrl || "") : "" }); /* v30.9.16: deleting a song post also evicts it from the player queue */
    postRefs.delete(id);
    /* v30.9.23: if that was my pinned post, clear the pin so the profile
       pointer never dangles at a deleted post. */
    try { if (myProfile && myProfile.pinnedPostId === id) { await updateDoc(doc(db, "users", email), { pinnedPostId: "", updatedAt: serverTimestamp() }); myProfile.pinnedPostId = ""; if (profiles && profiles[email]) profiles[email].pinnedPostId = ""; } } catch (_) {}
    closePostPopup(); /* v30.3: deleting from inside the popup closes it */
    toast("Post deleted.");
    if (repaint) repaint();
  });
  /* v30.6: scope the toggle to the button's OWN card. Document-wide it
     grabbed the first [data-comments] for that id on the page — with the
     popup open over the feed (same post in both), or the same post
     rendered twice, the wrong panel opened/closed. */
  rootEl.querySelectorAll("[data-comments-btn]").forEach(b => b.onclick = () => togglePostComments(b.dataset.commentsBtn, profiles, repaint, b.closest("[data-post]") || b));
  rootEl.querySelectorAll("[data-delcomment]").forEach(b => b.onclick = async () => {
    const wrap = b.closest("[data-comments]"); const pid = wrap && wrap.dataset.comments;
    if (!pid) return;
    try { await deleteDoc(doc(db, "posts", pid, "comments", b.dataset.delcomment)); }
    catch (err) { toast(errText(err), true); }
  });
}
const postRefs = new Map();
/* v30.9.19: has the signed-in user already reshared this post? (drives the button's on-state) */
function resharedByMe(postId) {
  let found = false;
  postRefs.forEach(p => { if (p && p.kind === "reshare" && p.authorEmail === email && p.reshareOf && p.reshareOf.postId === postId) found = true; });
  return found;
}
function registerPosts(list) { list.forEach(p => postRefs.set(p.id, p)); }
function togglePostComments(postId, profiles = {}, repaint = null, scopeRoot = null) {
  /* v30.6: scoped lookup — only the comments panel inside scopeRoot
     (the clicked card / popup body) toggles. Falls back to the old
     document-wide search when no scope is given (postPopupWireExtras). */
  const wrap = scopeRoot
    ? scopeRoot.querySelector(`[data-comments="${CSS.escape(postId)}"]`)
    : document.querySelector(`[data-comments="${CSS.escape(postId)}"]`);
  if (!wrap) return;
  ensureCommentsFresh(wrap, postId);
  if (wrap.style.display !== "none" && wrap.dataset.open) { wrap.style.display = "none"; wrap.dataset.open = ""; wrap.innerHTML = ""; return; }
  if (wrap.dataset.ccLoaded === "1") { wrap.innerHTML = ""; }
  wrap.style.display = ""; wrap.dataset.open = "1";
  /* v30.3: form + “No comments yet” render instantly; “Loading…” only
     appears if Firestore hasn't answered in 1.2s, and the first snapshot
     always clears it. (v30 left a permanent Loading div — the prepended
     list covered it visually but the node stayed, and on empty/cached
     threads it read as “stuck on loading”.) */
  wrap.innerHTML = `<div class="rscload empty" style="display:none">Loading comments…</div>
    <div class="rsclist"><div class="empty">No comments yet — be the first.</div></div>
    <form class="post-commentform" data-cform="${esc(postId)}"><input maxlength="500" required placeholder="Reply…" aria-label="Reply"><button class="hot">Post</button></form>`;
  wireReply(wrap.querySelector("form"), text => addComment(postId, text));
  const listEl = wrap.querySelector(".rsclist");
  const loadEl = wrap.querySelector(".rscload");
  const slowTimer = setTimeout(() => { if (loadEl && !wrap.dataset.loaded) loadEl.style.display = ""; }, 1200);
  const unsub = onSnapshot(query(collection(db, "posts", postId, "comments"), orderBy("createdAt", "asc")), snap => {
    wrap.dataset.loaded = "1"; clearTimeout(slowTimer);
    if (loadEl) loadEl.style.display = "none";
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(c => !isHiddenAuthor(c.authorEmail));
    wrap.dataset.ccLoaded = "1";
    listEl.innerHTML = items.length ? items.map(c => {
      const ca = authorOf(c.authorEmail, profiles);
      const mine = c.authorEmail === email;
      const chandle = handleOf(c.authorEmail, profiles);
      return `<div class="post-comment">${avatarLink(c.authorEmail, profiles)}<div class="grow"><b>${nameLink(c.authorEmail, profiles) || esc(ca.name)}</b>${chandle ? ` <span class="cchandle">${esc(chandle)}</span>` : ""}<small>${esc(fmtWhen(c.createdAt))}</small><br>${esc(c.text)}</div>${mine ? `<button type="button" class="small danger" data-delcomment="${esc(c.id)}">✕</button>` : ""}</div>`;
    }).join("") : '<div class="empty">No comments yet — be the first.</div>';
    syncCommentCountDom(postId, items.length);
    listEl.querySelectorAll("[data-delcomment]").forEach(b2 => b2.onclick = async () => {
      try { await removeComment(postId, b2.dataset.delcomment); }
      catch (err) { toast(errText(err), true); }
    });
  }, e => { clearTimeout(slowTimer); if (loadEl) loadEl.style.display = "none"; listEl.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; });
  routeSubs.push(unsub);
  if (wrap._stop) wrap._stop();
  wrap._stop = unsub;
}
/* Composer: thought / project / song. `onPosted` refreshes the host section. */
function composerHTML(opts = {}) {
  const kinds = opts.kinds || ["thought", "project", "song"];
  const projOpts = (projects || []).map(p => `<option value="${esc(p.id)}">${esc(p.name)}${p.owner === email ? "" : " (shared)"}</option>`).join("");
  return `<div class="composer${opts.feed ? " feed-composer" : ""}" data-composer>
    <div class="c-kinds">${kinds.map((k, i) => `<button type="button" data-ckind="${k}" class="${i === 0 ? "on" : ""}">${k === "thought" ? "Thought" : k === "project" ? "Project" : "Song"}</button>`).join("")}</div>
    <textarea data-ctext rows="3" maxlength="600" placeholder="${opts.feed ? "Share something, or paste a song link" : "What's on your mind? You can paste a song link too"}" aria-label="Write a post"></textarea>
    <div class="c-out" data-cout hidden></div>
    <div class="c-row" data-cmediarow style="display:none;flex-direction:column;align-items:stretch;gap:6px">
      <div class="filepick"><span class="filepick-label">Photo or video (optional)</span><input type="file" data-cmediafile accept="image/*,video/*" aria-label="Photo or video for this thought"></div>
      <div data-cmediaprev></div>
    </div>
    <div class="c-row" data-cprojrow style="display:none">
      <select data-cproj aria-label="Project to post">${projOpts || '<option value="">No projects yet</option>'}</select>
    </div>
    <div class="c-row" data-csongrow style="display:none;flex-direction:column;align-items:stretch">
      <p class="note" style="margin:0">Choose an MP3, or paste a YouTube, Spotify, Apple Music or SoundCloud link above.</p>
      <div class="filepick"><span class="filepick-label">Song file (MP3)</span><input type="file" data-csongfile accept="audio/mpeg,.mp3" aria-label="Song file (MP3)"></div>
      <div class="filepick"><span class="filepick-label">Cover art (image, optional)</span><div class="coverpick"><img data-ccoverimg alt="" style="display:none"><input type="file" data-ccoverfile accept="image/*" aria-label="Cover art (optional)"><input type="text" data-ccoverurl placeholder="…or cover image URL" style="flex:1;min-width:150px"></div></div>
      <div data-csongprev></div>
    </div>
    <div class="c-row"><button type="button" class="hot" data-cpost>Post</button><span class="note" style="margin:0">${opts.feed ? "Everyone in Song Pool can see this." : "Posts show in the feed and on your profile."}</span></div>
  </div>`;
}
function wireComposer(box, onPosted) {
  if (!box) return;
  let kind = "thought", songData = null, coverData = "", thoughtMedia = null;
  const txt = box.querySelector("[data-ctext]");
  const showOutside = () => { box.querySelector("[data-cout]").style.display = kind === "project" || (kind === "song" && songData) ? "none" : ""; }; /* where a link would be used */
  const setKind = k => {
    kind = k;
    box.querySelectorAll("[data-ckind]").forEach(b => b.classList.toggle("on", b.dataset.ckind === k));
    box.querySelector("[data-cprojrow]").style.display = k === "project" ? "" : "none";
    const sel = box.querySelector("[data-cproj]"); /* projects can arrive after this box was drawn */
    if (k === "project" && sel && !sel.value && (projects || []).length) sel.innerHTML = projects.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
    box.querySelector("[data-csongrow]").style.display = k === "song" ? "" : "none";
    const mr = box.querySelector("[data-cmediarow]"); if (mr) mr.style.display = k === "thought" ? "" : "none";
    showOutside();
  };
  box.querySelectorAll("[data-ckind]").forEach(b => b.onclick = () => setKind(b.dataset.ckind));
  /* v30.9.28: thought media — photo (resized via prepareCover path) or short
     video (uploaded as-is, capped at THOUGHT_MEDIA_MAX). Stored on the post
     as mediaURL/mediaKind/mediaName so every post card + popup renders it. */
  const mf = box.querySelector("[data-cmediafile]"), mprev = box.querySelector("[data-cmediaprev]");
  const paintThoughtMediaPrev = () => {
    if (!mprev) return;
    if (!thoughtMedia) { mprev.innerHTML = ""; return; }
    const url = thoughtMedia.mediaURL || "";
    mprev.innerHTML = thoughtMedia.mediaKind === "video"
      ? `<video class="post-media-vid" src="${esc(url)}" controls playsinline muted></video><div class="note" style="margin-top:4px">${esc(thoughtMedia.mediaName || "video")} · ${esc(fmtSize(thoughtMedia.mediaSize || 0))}</div>`
      : `<img class="post-media-img" src="${esc(url)}" alt="${esc(thoughtMedia.mediaName || "photo")}"><div class="note" style="margin-top:4px">${esc(thoughtMedia.mediaName || "photo")} · ${esc(fmtSize(thoughtMedia.mediaSize || 0))}</div>`;
  };
  if (mf) mf.onchange = async () => {
    const f = mf.files && mf.files[0]; if (!f) return;
    try { thoughtMedia = await prepareThoughtMedia(f, box); paintThoughtMediaPrev(); toast(thoughtMedia.mediaKind === "video" ? "Video attached." : "Photo attached."); }
    catch (err) { toast(err.message || String(err), true); mf.value = ""; thoughtMedia = null; paintThoughtMediaPrev(); }
  };
  setKind("thought");
  const outside = wireOutside(box.querySelector("[data-cout]"), txt);
  const sf = box.querySelector("[data-csongfile]");
  if (sf) sf.onchange = async () => {
    const f = sf.files && sf.files[0]; if (!f) return;
    try {
      songData = await prepareSongFile(f, `posts/${myPathSeg()}/audio`, box);
      songData._file = f; showOutside();
      const prev = box.querySelector("[data-csongprev]");
      if (prev) prev.innerHTML = `${prevPlayerHTML(songData, { src: audioSrcOf(songData) || URL.createObjectURL(f), title: songData.fileName })}<div class="note" style="margin-top:4px">${esc(songData.fileName)} · ${esc(fmtSize(songData.fileSize))}</div>`;
      wirePlayer(prev);
    } catch (err) { toast(err.message || String(err), true); sf.value = ""; songData = null; }
  };
  const cf = box.querySelector("[data-ccoverfile]"), cu = box.querySelector("[data-ccoverurl]"), ci = box.querySelector("[data-ccoverimg]");
  const showCover = url => { if (ci) { ci.src = url || ""; ci.style.display = url ? "" : "none"; } };
  if (cf) cf.onchange = async () => {
    const f = cf.files && cf.files[0]; if (!f) return;
    try { coverData = await prepareCover(f); if (cu) cu.value = ""; showCover(coverPreviewUrl(coverData)); }
    catch (err) { toast(err.message || String(err), true); }
  };
  if (cu) cu.oninput = () => { coverData = ""; showCover(cu.value.trim()); };
  box.querySelector("[data-cpost]").onclick = async ev => {
    const btn = ev.currentTarget;
    const text = (txt.value || "").trim().slice(0, 600);
    await run(btn, async () => {
      const linked = kind !== "project" && !(kind === "song" && songData) && songIn(text); /* a song from YouTube, Spotify, Apple Music or SoundCloud */
      const post = { kind: linked ? "thought" : kind, authorEmail: email, authorName: myName || email, text, likes: [], commentCount: 0, createdAt: serverTimestamp() };
      if (linked) post.title = outside.name();
      if (post.kind === "thought") {
        if (!text && !thoughtMedia) throw new Error("Write the thought first (or attach a photo/video).");
        if (thoughtMedia && kind === "thought") { post.mediaURL = thoughtMedia.mediaURL; post.mediaKind = thoughtMedia.mediaKind; post.mediaName = thoughtMedia.mediaName; post.mediaSize = thoughtMedia.mediaSize; }
      } else if (kind === "project") {
        const sel = box.querySelector("[data-cproj]");
        const pid = sel && sel.value; const pr = (projects || []).find(p => p.id === pid);
        if (!pr) throw new Error("Pick a project to post (create one first if you have none).");
        post.projectId = pr.id; post.projectName = pr.name; post.title = pr.name;
        post.coverURL = safeUrl(pr.coverURL);
      } else if (kind === "song") {
        if (!songData) throw new Error(shortLinkIn(text) ? shortLinkHelp(shortLinkIn(text)) : "Choose an MP3 (up to " + fmtSize(SONG_MAX) + "), or paste a song link.");
        const title = text.split("\n")[0].trim().slice(0, 120) || songData.fileName.replace(/\.[^.]+$/, "");
        post.title = title;
        if (songData.made) post.made = songData.made; post.fileName = songData.fileName; post.fileType = songData.fileType; post.fileSize = songData.fileSize;
        if (songData.audioUrl) { post.audioUrl = songData.audioUrl; post.storagePath = songData.storagePath || ""; }
        if (songData.dataUrl) post.dataUrl = songData.dataUrl;
        const cv = (coverData && typeof coverData === "object") ? await uploadCover(coverData, `covers/posts/${myPathSeg()}`, box) : (coverData || safeUrl(cu ? cu.value.trim() : ""));
        post.coverURL = cv;
        post.text = text;
        /* v26: a song published from the composer IS a single — write the
           profile single alongside the post (linked both ways), so it shows
           in the Singles tab, and deleting either removes both. */
        try {
          const sRef = await addDoc(collection(db, "users", email, "singles"), { title, text, made: post.made || "", fileName: post.fileName, fileType: post.fileType, fileSize: post.fileSize, dataUrl: post.dataUrl || "", audioUrl: post.audioUrl || "", storagePath: post.storagePath || "", coverURL: post.coverURL || "", ownerEmail: email, postId: null, createdAt: serverTimestamp() });
          post.singleId = sRef.id;
        } catch (_) {}
      }
      let postId = "";
      await addDoc(collection(db, "posts"), post).then(async ref => {
        postId = ref.id;
        if (post.singleId) { try { await updateDoc(doc(db, "users", email, "singles", post.singleId), { postId: ref.id }); } catch (_) {} }
      });
      const about = aboutPost(post, postId); bell("followers", about); bell("mention", post.text, about);
      toast("Posted.");
      txt.value = ""; songData = null; coverData = ""; thoughtMedia = null; paintThoughtMediaPrev(); outside.clear(); showOutside();
      if (sf) sf.value = ""; if (cf) cf.value = ""; if (cu) cu.value = ""; showCover("");
      const mf2 = box.querySelector("[data-cmediafile]"); if (mf2) mf2.value = "";
      const prev = box.querySelector("[data-csongprev]"); if (prev) prev.innerHTML = "";
      if (onPosted) onPosted();
    });
  };
}

/* A song link in the post box: what it'll look like, and a place to say what it is. Spotify's links don't carry a name. */
const shortLinkHelp = from => `That's a short ${from} link, so the song can't be shown. Open it, then copy the full address of its page.`;
function wireOutside(el, txt, was = "") {
  let shown = "", typed = was;
  const input = () => el.querySelector("input"), paint = () => {
    const s = songIn(txt.value), short = s ? "" : shortLinkIn(txt.value), now = s ? s.e.src : short;
    if (now === shown) return; shown = now; el.hidden = !now;
    if (!s) { el.innerHTML = short ? `<p class="note">${esc(shortLinkHelp(short))}</p>` : ""; return; }
    el.innerHTML = `<label>What is it? <input type="text" maxlength="120" placeholder="Song and artist" autocomplete="off"></label><div></div>`;
    const card = () => { el.lastElementChild.innerHTML = players.card(s.e, input().value); };
    input().value = typed || nameIn(s.e); input().oninput = () => { typed = input().value; card(); }; card();
  };
  txt.addEventListener("input", paint); paint();
  return { name: () => (input() ? input().value.trim().slice(0, 120) : ""), clear: () => { typed = ""; paint(); } };
}
/* What a post says, apart from a link that's shown as a card. */
const outsideOf = p => p && p.kind === "thought" ? songIn(p.text) : null;
const wordsOf = p => { const s = outsideOf(p); return s ? s.rest : postBodyText(p); };
const outsideHTML = p => { const s = outsideOf(p); return s ? players.card(s.e, p.title, true) : ""; };

/* v30.9.28: thought media prep — photos go through the cover pipeline
   (resized to COVER_MAX_SIDE, uploaded to Storage); videos upload as-is
   (short clips keep this snappy — THOUGHT_MEDIA_MAX = same 50 MB cap as
   songs). Falls back to a data URL only when Storage is unavailable and
   the file is small enough for a Firestore doc. */
const THOUGHT_MEDIA_MAX = 50 * 1024 * 1024;
async function prepareThoughtMedia(file, slotEl) {
  if (!file) throw new Error("No file picked.");
  const isImg = (file.type || "").startsWith("image/");
  const isVid = (file.type || "").startsWith("video/");
  if (!isImg && !isVid) throw new Error("Thought attachments must be a photo or a video.");
  if (file.size > THOUGHT_MEDIA_MAX) throw new Error(`“${file.name}” is ${fmtSize(file.size)} — thought media caps at ${fmtSize(THOUGHT_MEDIA_MAX)}.`);
  const who = myPathSeg();
  if (isImg) {
    const prepped = await prepareCover(file);
    const url = await uploadCover(prepped, `covers/posts/${who}`, slotEl);
    return { mediaURL: url, mediaKind: "image", mediaName: prepped.fileName || file.name, mediaSize: prepped.fileSize || url.length };
  }
  if (!storageReady()) {
    if (file.size > 900 * 1024) throw new Error("Video uploads need Storage — this file is too big to embed in a post doc.");
  }
  const path = `posts/${who}/thought-media/${uid()}_${safeName(file.name || "video")}`;
  const url = storageReady() ? await uploadTo(path, file, (d, t) => paintUpBar(slotEl, file.name, d, t)) : await fileToDataUrlRaw(file);
  return { mediaURL: url, mediaKind: "video", mediaName: file.name, mediaSize: file.size };
}
/* Renders a thought's photo/video inside a post card (and the popup card,
   which reuses postCardHTML). Videos get native controls + playsinline. */
function postMediaHTML(post) {
  const url = post && safeUrl(post.mediaURL);
  if (!url) return "";
  if (post.mediaKind === "video") return `<div class="post-media"><video class="post-media-vid" src="${esc(url)}" controls playsinline preload="metadata"></video></div>`;
  return `<div class="post-media"><img class="post-media-img" src="${esc(url)}" alt="${esc(post.mediaName || "attached photo")}" loading="lazy"></div>`;
}

function splitsFor(r) {
  const R = arguments[1] || splitRulesFor(null);
  const out = {}; const feat = String(r.f || "").trim();
  out[R.artist] = feat ? R.artistFeatPct : R.artistPct;
  if (feat) out[feat] = (out[feat] || 0) + R.featPct;
  const pool = feat ? R.prodFeatPct : R.prodPct;
  const prods = String(r.p || "").split(/\s+x\s+/i).map(x => x.trim()).filter(x => x && x.toUpperCase() !== 'TBC');
  if (prods.length) prods.forEach(p => out[p] = (out[p] || 0) + pool/prods.length); else out['Producer TBC'] = pool;
  return out;
}
/* Per-project split rules (stored on the project doc as splitRules).
   Defaults reproduce the original math: artist 50 solo / 25 with a feature,
   feature 25, producers take whatever is left. */
/* v30.8 Batch 1: the default artist is the project creator's @handle
   (without the @), not a hardcoded name. splitRulesFor falls back to this
   so existing projects keep working; new projects store the creator's
   handle explicitly and it stays editable in Split rules. */
const DEFAULT_SPLIT_RULES = { artist: "", artistPct: 50, artistFeatPct: 25, featPct: 25 };
function defaultArtistFor(p) {
  if (p && p.splitRules && String(p.splitRules.artist || "").trim()) return String(p.splitRules.artist).trim();
  const pr = (p && p.owner && p.owner === email && myProfile) ? myProfile : null;
  const h = storedHandle(pr) || normHandle(handleOf(p && p.owner ? p.owner : email).replace(/^@/, ""));
  return h || "artist";
}
function rulePct(v, dflt) {
  const n = parseFloat(v);
  return (isFinite(n) && n >= 0 && n <= 100) ? n : dflt;
}
function splitRulesFor(p) {
  const r = (p && p.splitRules && typeof p.splitRules === "object") ? p.splitRules : {};
  const artist = String(r.artist || "").trim() || defaultArtistFor(p);
  const artistPct = rulePct(r.artistPct, DEFAULT_SPLIT_RULES.artistPct);
  const artistFeatPct = rulePct(r.artistFeatPct, DEFAULT_SPLIT_RULES.artistFeatPct);
  const featPct = rulePct(r.featPct, DEFAULT_SPLIT_RULES.featPct);
  return {
    artist, artistPct, artistFeatPct, featPct,
    prodPct: Math.max(0, 100 - artistPct),
    prodFeatPct: Math.max(0, 100 - artistFeatPct - featPct)
  };
}
/* v30.9.14: the PEREGRINE starter-pool/checklist data was removed. Naming a
   project PEREGRINE creates a normal blank project; the falcon header icon is
   the only PEREGRINE easter egg. Existing saved projects are untouched. */
/* EXAMPLE demo project — created by naming a project "EXAMPLE". 20 fictional
   tracks, 12 picked Keep, so new users see the meters, splits, checklist and
   editor flow working before touching real songs. */
const EXAMPLE_SEED = [
  {t:'COLD OPEN',p:'Nova Wren',f:'',bpm:'92',k:'A min',len:'1:04',s:'Being made',pick:'Keep'},
  {t:'NEON STAINS',p:'Nova Wren x Kade Sol',f:'',bpm:'138',k:'G min',len:'2:41',s:'Mixed',pick:'Keep'},
  {t:'SECOND SKIN',p:'Juno Park',f:'',bpm:'127',k:'F# min',len:'2:58',s:'Demo: needs mix/master',pick:'Keep'},
  {t:'HALF LIGHT',p:'Nova Wren',f:'Vale',bpm:'118',k:'C maj',len:'3:12',s:'Demo: needs mix/master',pick:'Keep'},
  {t:'STATIC BLOOM',p:'Kade Sol',f:'',bpm:'150',k:'D min',len:'2:33',s:'Being made',pick:'Keep'},
  {t:'PAPER CUTS',p:'Juno Park',f:'',bpm:'104',k:'E min',len:'2:47',s:'Mixed',pick:'Keep'},
  {t:'GLITTER ROT',p:'Nova Wren x Ren Ito',f:'',bpm:'132',k:'A# min',len:'2:29',s:'Demo: needs mix/master',pick:'Keep'},
  {t:'LOWTIDE',p:'Ren Ito',f:'',bpm:'96',k:'F maj',len:'3:05',s:'Being made',pick:'Keep'},
  {t:'OVEREXPOSED',p:'Kade Sol',f:'Vale',bpm:'144',k:'G# min',len:'2:52',s:'Demo: needs mix/master',pick:'Keep'},
  {t:'BARE WIRE',p:'Juno Park x Ren Ito',f:'',bpm:'122',k:'D maj',len:'2:38',s:'Not uploaded',pick:'Keep'},
  {t:'VELVET STATIC',p:'Nova Wren',f:'',bpm:'135',k:'C min',len:'2:44',s:'Being made',pick:'Keep'},
  {t:'LAST TRAIN OUT',p:'Ren Ito',f:'',bpm:'110',k:'E maj',len:'3:01',s:'Demo: needs mix/master',pick:'Keep'},
  {t:'GHOST FREQUENCY',p:'TBC',f:'',bpm:'128',k:'B min',len:'',s:'Not made',pick:'Maybe'},
  {t:'SUGAR DAMAGE',p:'Milo Frost',f:'',bpm:'141',k:'F min',len:'',s:'Not made',pick:'Maybe'},
  {t:'HALFWAY HAUNTED',p:'Juno Park',f:'',bpm:'115',k:'A min',len:'',s:'Not made',pick:'Maybe'},
  {t:'AFTERGLOW FM',p:'Nova Wren x Milo Frost',f:'',bpm:'98',k:'G maj',len:'',s:'Not made',pick:'Maybe'},
  {t:'CRASH TEST',p:'Kade Sol',f:'Ren Ito',bpm:'148',k:'D# min',len:'',s:'Not made',pick:'Maybe'},
  {t:'FIELD RECORDING',p:'Ren Ito',f:'',bpm:'84',k:'',len:'',s:'Not made',pick:'Maybe'},
  {t:'DELETE ME LATER',p:'Milo Frost',f:'',bpm:'130',k:'C# min',len:'',s:'Not made',pick:'Cut'},
  {t:'SCRAP REEL',p:'TBC',f:'Vale',bpm:'120',k:'',len:'',s:'Not made',pick:'Cut'}
];
const EXAMPLE_CHECKLIST = [
  'This is a demo checklist — edit or delete these items to make it yours',
  'Lock the intro: COLD OPEN runs under a minute — keep it that sharp',
  'Send SECOND SKIN + PAPER CUTS to Juno Park for a bounce-back',
  'Confirm features: Vale on HALF LIGHT and OVEREXPOSED',
  'Book the mix session — the Mixed tracks go first',
  'Cut the pool to 10–12, sign split sheets, then master'
];

/* ---------- alerts ----------
   Sending them, the bell and its list live in alerts.js. An alert goes into the
   other person's inbox (users/{them}/notifications), and firestore.rules refuses it
   if they switched that kind off (notifyPrefs), turned off alerts for just this
   person's posts (notifyOff), muted them (notifyMuted) or blocked them (blocks). */
const NOTIF_TYPES = [
  { key: "posts", label: "New posts", desc: "Someone you follow posts" },
  { key: "likes", label: "Likes", desc: "Someone likes your post" },
  { key: "comments", label: "Comments", desc: "Someone comments on your post" },
  { key: "mentions", label: "Mentions", desc: "Someone writes your @ in a post or comment" },
  { key: "reshares", label: "Reshares", desc: "Someone reshares your post" },
  { key: "follows", label: "New followers", desc: "Someone follows you" },
  { key: "friends", label: "Friend requests", desc: "Someone asks to be friends, or says yes" },
  { key: "projects", label: "Project invites", desc: "Someone invites you to a project, or says yes to yours" }
];
const alerts = part("alerts").then(m => m.setup({
  $, esc, ico, errText, toast, repaint, get db() { return db; }, get me() { return email; }, get name() { return myName || email; },
  hidden: em => isHiddenAuthor(em), ownerOf: h => findHandleOwner(h, true), people: list => peopleBy(list), avatar: (p, name, size) => avatarHTML(p, name, size),
  when: t => fmtWhen(t), profile: em => profileHref(em), go: hash => { location.hash = hash; }, settings: () => openSettingsPop("alerts"),
  openPost: async id => { if (!await liveOriginalOf(id, null)) return false; openPostPopup(id); return true; }
}));
/* bell("send", who, "likes", about) and so on. Never holds up, or breaks, what the person was doing. */
const bell = (what, ...args) => alerts.then(a => a[what](...args)).catch(e => console.warn("alerts:", e));
/* Just these people's profiles, remembered while the page is open. Far cheaper than loading everyone. */
const peopleSeen = new Map();
async function peopleBy(list) {
  await Promise.all([...new Set(list.map(lowerEm))].filter(em => em && !peopleSeen.has(em)).map(em => getDoc(doc(db, "users", em)).then(d => peopleSeen.set(em, d.exists() ? d.data() : {}), () => {})));
  return Object.fromEntries(peopleSeen);
}
function notifyPrefsOf(p) {
  const src = (p && p.notifyPrefs) || {};
  const out = {};
  NOTIF_TYPES.forEach(t => { out[t.key] = src[t.key] !== false; });
  return out;
}
/* ---------- v30: settings (per-account, stored on users/{email}) ----------
   sprefs = { reduceMotion, compactPosts, confirmDeletes, defaultTab }
   · reduceMotion    — kill animations/transitions site-wide (html.sp-nomotion).
   · compactPosts    — tighter post cards (html.sp-compact).
   · (removed v30.9.25) hideEmails — emails are ALWAYS hidden now; the toggle went.
   · confirmDeletes  — two-tap "Sure?" arm on delete buttons (default ON).
   · defaultTab      — which tab your profile opens on (posts/singles/notes).
   Applied instantly via <html> classes + a localStorage mirror per email;
   Firestore stays the source of truth, same fields on the user doc. */
const FONTS = [
  { key: "inter", label: "Inter", stack: '"Inter",system-ui,sans-serif', mono: '"JetBrains Mono",ui-monospace,Consolas,monospace' },
  { key: "grotesk", label: "Space Grotesk", stack: '"Space Grotesk",system-ui,sans-serif', mono: '"JetBrains Mono",ui-monospace,Consolas,monospace' },
  { key: "system", label: "System", stack: 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif', mono: 'ui-monospace,"Cascadia Mono",Consolas,monospace' },
  { key: "mono", label: "JetBrains Mono", stack: '"JetBrains Mono",ui-monospace,Consolas,monospace', mono: '"JetBrains Mono",ui-monospace,Consolas,monospace' },
  { key: "archivo", label: "Archivo", stack: '"Archivo",system-ui,sans-serif', mono: '"JetBrains Mono",ui-monospace,Consolas,monospace' },
  { key: "sora", label: "Sora", stack: '"Sora",system-ui,sans-serif', mono: '"JetBrains Mono",ui-monospace,Consolas,monospace' },
  { key: "dm", label: "DM Sans", stack: '"DM Sans",system-ui,sans-serif', mono: '"JetBrains Mono",ui-monospace,Consolas,monospace' },
  { key: "syne", label: "Syne", stack: '"Syne",system-ui,sans-serif', mono: '"JetBrains Mono",ui-monospace,Consolas,monospace' }
];
const fontOf = k => FONTS.find(f => f.key === k) || FONTS[0];
const DEFAULT_SPREFS = { reduceMotion: false, compactPosts: false, confirmDeletes: true, defaultTab: "posts", font: "inter", look: 2 };
function sprefsOf(p) {
  const src = (p && (p.sprefs || p)) || {};
  return {
    reduceMotion: src.reduceMotion === true,
    compactPosts: src.compactPosts === true,
    /* v30.9.25: hideEmails dropped — emails are always hidden; the old
       stored value (if a doc still carries it) is ignored, never read. */
    confirmDeletes: src.confirmDeletes !== false,
    defaultTab: ["posts", "singles", "notes"].includes(src.defaultTab) ? src.defaultTab : "posts",
    /* v31.1.0: Inter is the default. Space Grotesk saved before "look 2" was the old default, not a pick. */
    font: FONTS.some(f => f.key === src.font) && (src.font !== "grotesk" || src.look === 2) ? src.font : "inter",
    look: 2
  };
}
function cachedSprefs() {
  try {
    const raw = localStorage.getItem("sp_prefs_" + (email || "anon"));
    return raw ? sprefsOf(JSON.parse(raw)) : { ...DEFAULT_SPREFS };
  } catch (_) { return { ...DEFAULT_SPREFS }; }
}
function mySprefs() {
  const fromProfile = myProfile && myProfile.sprefs ? sprefsOf(myProfile) : null;
  return fromProfile || cachedSprefs();
}
function applyAppFont(key) {
  const f = fontOf(key);
  try {
    const st = document.documentElement.style;
    st.setProperty("--display", f.stack);
    st.setProperty("--sans", f.stack);
    st.setProperty("--mono", f.stack); /* v31.0.1: small text follows the chosen typeface */
  } catch (_) {}
  return f.key;
}
function applySprefs(prefs) {
  const p = prefs || mySprefs();
  try {
    const st = document.documentElement.classList;
    st.toggle("sp-nomotion", !!p.reduceMotion);
    st.toggle("sp-compact", !!p.compactPosts);
  } catch (_) {}
  applyAppFont(p.font);
  try { localStorage.setItem("sp_prefs_" + (email || "anon"), JSON.stringify(p)); } catch (_) {}
  return p;
}
function confirmArmed() { return mySprefs().confirmDeletes !== false; }
/* My lists of people: notifyMuted, notifyOff and blocks, each { id: true }.
   Adds or removes one person without rewriting the rest, so two devices can't undo each other. */
const PRIVATE_LISTS = ["blocks", "notifyMuted", "notifyOff", "notifyPrefs"];
let myPrivate = false; /* true: my lists are in users/<me>/private/lists, not on my profile */
const privateRef = () => doc(db, "users", email, "private", "lists");
const listsRef = () => myPrivate ? privateRef() : doc(db, "users", email);
async function setMark(list, target, on) {
  await updateDoc(listsRef(), new FieldPath(list, target), on ? true : deleteField(), "updatedAt", serverTimestamp());
  const next = { ...((myProfile && myProfile[list]) || {}) };
  if (on) next[target] = true; else delete next[target];
  if (myProfile) myProfile[list] = next;
}
/* Back after a while away: pick up mutes, blocks and alert settings changed on another device. */
async function refreshMyLists() {
  const d = (await getDoc(listsRef())).data(); if (!d || !myProfile) return;
  PRIVATE_LISTS.forEach(k => { myProfile[k] = d[k] || {}; });
  refreshMyMuted(); refreshMyBlocked();
}
const marked = (p, list) => Object.keys((p && p[list]) || {}).filter(k => p[list][k] === true);
const isMutedFor = (p, q) => !!((p && p.notifyMuted) || {})[q];
let myMuted = new Set();
function refreshMyMuted() { myMuted = new Set(marked(myProfile, "notifyMuted")); bell("paintBadge"); }
async function setNotifyMuted(target, muted) {
  if (!target || target === email) return;
  await setMark("notifyMuted", target, muted);
  refreshMyMuted();
}
const mutedBtnHTML = (target, muted) => `<button type="button" data-mute-btn="${esc(target)}" aria-pressed="${muted}">${muted ? "Unmute" : "Mute"}</button>`;
function wireMuteButtons(rootEl, after) {
  rootEl.querySelectorAll("[data-mute-btn]").forEach(b => b.onclick = () => run(b, async () => {
    const target = b.dataset.muteBtn, was = b.getAttribute("aria-pressed") === "true";
    await setNotifyMuted(target, !was);
    toast(was ? "Unmuted. Their posts and comments are back." : "Muted. You won't see their posts or comments, or get their alerts.");
    if (after) after();
  }));
}
/* The bell on someone's profile: alerts for their posts. Only for people you follow. Mute hides them completely. */
function paintFollowBell(target, following) {
  const slot = $("#pfBell"); if (!slot) return;
  const off = !!((myProfile && myProfile.notifyOff) || {})[target], says = off ? "Alerts for their posts are off" : "Alerts for their posts are on";
  slot.innerHTML = following ? `<button type="button" class="iconbtn" aria-pressed="${!off}" aria-label="${says}" title="${says}">${ico(off ? "belloff" : "bell")}</button>` : "";
  const b = slot.firstElementChild;
  if (b) b.onclick = () => run(b, async () => {
    await setMark("notifyOff", target, !off);
    toast(off ? "You'll get an alert when they post." : "No more alerts when they post. You'll still see their posts.");
    paintFollowBell(target, true);
  });
}

/* ---------- v30.9.28: blocks, presence + typing, Ember friends repair ----------
   Blocks live on MY profile (users/{me}.blocks = { [email]: true }): a
   blocked person disappears from here — their posts/comments/singles/notes
   are filtered, their messages never land notification-wise, DM send is off
   both ways (enforced client-side in sendDm + paintChat), and the friendship
   docs are removed. Unblock on their profile restores everything.
   Mutes (v18 notifyMuted above) now also hide content (see isHiddenAuthor).
   Presence: users/{me}.lastSeenMs (epoch ms, updated while signed in,
   unless showOnline is off in Settings) + typing: dms/{id}.typing
   { [email]: epochMs } / lastSeen (server) stamps, written by typing and
   read live by the other side; stamps older than 6s count as stopped. */
let myBlocked = new Set();
const isBlockedFor = (p, q) => !!((p && p.blocks) || {})[q];
const isMutedNow = q => myMuted.has(q);
const isBlockedNow = q => myBlocked.has(q);
const isHiddenAuthor = q => { const t = String(q || "").toLowerCase(); return isMutedNow(t) || isBlockedNow(t); };
function refreshMyBlocked() { myBlocked = new Set(marked(myProfile, "blocks")); bell("paintBadge"); paintInvites(); }
async function setBlocked(target, on) {
  if (!target || target === email) return;
  await setMark("blocks", target, on);
  if (on && target === EMBER_EMAIL) { try { await updateDoc(doc(db, "users", email), { unfriendEmber: true }); if (myProfile) myProfile.unfriendEmber = true; } catch (_) {} }
  /* Blocking removes the friendship both ways (Ember's auto-friend will
     NOT re-add a blocked person — see ensureEmberFriend30928). */
  if (on) {
    try { await deleteDoc(doc(db, "users", email, "friends", target)); } catch (_) {}
    try { await deleteDoc(doc(db, "users", target, "friends", email)); } catch (_) {}
    try { await deleteDoc(doc(db, "friendRequests", friendReqId(email, target))); } catch (_) {}
    /* Nobody follows anybody any more, either way. */
    for (const [a, b] of [[email, target], [target, email]]) {
      try { await deleteDoc(followEdgePath(a, b)); } catch (_) {}
      try { await deleteDoc(followerEdgePath(b, a)); } catch (_) {}
    }
    unhideDm(target);
  }
  refreshMyBlocked();
}
const blockedBtnHTML = (target, blocked) => `<button type="button"${blocked ? "" : ' class="danger"'} data-block-btn="${esc(target)}" aria-pressed="${blocked}">${blocked ? "Unblock" : "Block"}</button>`;
function wireBlockButtons(rootEl, after) {
  rootEl.querySelectorAll("[data-block-btn]").forEach(b => b.onclick = () => {
    const target = b.dataset.blockBtn, was = b.getAttribute("aria-pressed") === "true";
    if (!was && !confirmClick(b, "Tap again to block")) return;
    run(b, async () => {
      await setBlocked(target, !was);
      toast(was ? "Unblocked." : "Blocked. You won't see each other's posts, and you can't message each other.");
      if (after) after();
    });
  });
}
/* Presence + typing */
const PRESENCE_ONLINE_MS = 90000;
let presenceTimer = null;
function showOnlineOn() { return !myProfile || myProfile.showOnline !== false; }
function paintPresence() {
  try {
    if (!db || !email || document.hidden || !showOnlineOn()) return; /* nothing is saved from a tab nobody is looking at */
    const now = Date.now(), me = email;
    updateDoc(doc(db, "users", me), { lastSeenMs: now }).then(() => { if (email === me) myProfile.lastSeenMs = now; }, async err => {
      if (err.code !== "permission-denied") return; /* refused: they switched it off on another device */
      const p = (await getDoc(doc(db, "users", me))).data(); if (email === me && p && p.showOnline === false) myProfile.showOnline = false;
    }).catch(() => {});
  } catch (_) {}
}
/* With "Show me as online" off, neither time that says when they were last here stays on their profile. */
const noLastSeen = () => ({ lastSeenMs: deleteField(), updatedAt: deleteField() });
function startPresence() {
  if (presenceTimer) { paintPresence(); return; }
  paintPresence();
  presenceTimer = setInterval(paintPresence, 45000);
  let left = 0;
  const vis = () => {
    if (document.hidden) { left = Date.now(); return; }
    paintPresence();
    if (left && Date.now() - left > 60000) refreshMyLists().catch(() => {});
  };
  document.addEventListener("visibilitychange", vis);
}
function isOnlineProfile(pr) {
  try {
    const t = pr && pr.showOnline !== false ? Number(pr.lastSeenMs || 0) : 0;
    return !!(t && (Date.now() - t) < PRESENCE_ONLINE_MS);
  } catch (_) { return false; }
}
function presenceDotHTML(pr) {
  return isOnlineProfile(pr) ? ' <span class="pres-dot" title="Online now" aria-label="Online now"></span>' : "";
}
function typingDotsHTML() { return '<span class="tdots" aria-hidden="true"><i></i><i></i><i></i></span>'; }
function typingOn(dm, other) {
  try {
    const t = dm && dm.typing && dm.typing[String(other || "").toLowerCase()];
    const ms = tsMsAny(t) || Number(t) || 0;
    return !!(ms && (Date.now() - ms) < 6000);
  } catch (_) { return false; }
}
async function setTyping(dmIdVal, on) {
  if (!dmIdVal || !email) return;
  try { await setDoc(doc(db, "dms", dmIdVal), on ? { typing: { [email]: Date.now() } } : { typing: { [email]: 0 } }, { merge: true }); } catch (_) {}
}
/* v30.9.28: DM send confirm — file/project/note sends stop at a preview card
   (name, size, recipient, what access it grants) with Send / Cancel. Nothing
   is written or shared until Send is tapped; Cancel just clears the card. */
function dmConfirmCardHTML(kindLabel, title, detail) {
  return `<div class="dm-confirm-in" role="alertdialog" aria-label="Confirm send">
    <div class="dm-confirm-t">${esc(kindLabel)}</div>
    <div class="dm-confirm-name">${esc(title)}</div>
    ${detail ? `<div class="dm-confirm-d">${esc(detail)}</div>` : ""}
    <div class="dm-confirm-acts"><button type="button" class="small danger" data-dmconfirm-cancel>Cancel</button><button type="button" class="small hot" data-dmconfirm-send>Send</button></div></div>`;
}
/* v30.9.29: the confirm lives in its own fixed top layer (body-level,
   z-index above the share menu, header and player bar) so it can never
   slide UNDER the "Share a project or note…" sheet again. Opening it
   also collapses any open share menu: one decision surface at a time. */
function dmConfirmHost30929() {
  let host = document.getElementById("dmConfirmTop");
  if (!host) {
    host = document.createElement("div");
    host.id = "dmConfirmTop";
    host.className = "dm-confirm-top";
    host.style.display = "none";
    document.body.appendChild(host);
  }
  return host;
}
function askDmConfirm(kindLabel, title, detail, onSend) {
  const host = dmConfirmHost30929();
  const inlineHost = $("#dmConfirm");
  if (inlineHost) { inlineHost.innerHTML = ""; inlineHost.style.display = "none"; }
  const shareMenuEl = $("#shareDdMenu");
  if (shareMenuEl) shareMenuEl.style.display = "none";
  const shareBtnEl = $("#shareDdBtn");
  if (shareBtnEl) shareBtnEl.setAttribute("aria-expanded", "false");
  host.style.display = "";
  host.innerHTML = dmConfirmCardHTML(kindLabel, title, detail);
  const sendB = host.querySelector("[data-dmconfirm-send]");
  const cancelB = host.querySelector("[data-dmconfirm-cancel]");
  if (cancelB) cancelB.onclick = () => { host.innerHTML = ""; host.style.display = "none"; const ct = $("#chatTxt"); if (ct) ct.focus(); };
  if (sendB) sendB.onclick = async () => {
    host.innerHTML = ""; host.style.display = "none";
    await run(sendB, async () => { try { await onSend(); } catch (err) { toast(err.message || errText(err), true); } });
  };
  if (sendB) sendB.focus();
  return true;
}
async function repairEmberFriends30928() {
  if (!email || email !== EMBER_EMAIL) return;
  try {
    const key = "sp_emberrepair30928";
    if (localStorage.getItem(key)) return;
    const all = await getDocs(collection(db, "users"));
    const targets = all.docs
      .map(d => String(d.id || "").toLowerCase())
      .filter(id => id && id !== EMBER_EMAIL);
    let fixed = 0;
    for (let i = 0; i < targets.length; i += 150) {
      const chunk = targets.slice(i, i + 150);
      const b = writeBatch(db);
      let dirty = false;
      for (const u of chunk) {
        const p = all.docs.find(d => String(d.id).toLowerCase() === u);
        const data = p ? p.data() : {};
        if (isBlockedFor(data, EMBER_EMAIL) || data.unfriendEmber === true) continue;
        const a = await getDoc(doc(db, "users", EMBER_EMAIL, "friends", u));
        const c = await getDoc(doc(db, "users", u, "friends", EMBER_EMAIL));
        if (!a.exists()) { b.set(doc(db, "users", EMBER_EMAIL, "friends", u), { email: u, since: serverTimestamp(), auto: "ember" }); dirty = true; }
        if (!c.exists()) { b.set(doc(db, "users", u, "friends", EMBER_EMAIL), { email: EMBER_EMAIL, since: serverTimestamp(), auto: "ember" }); dirty = true; }
        if (!a.exists() || !c.exists()) fixed++;
      }
      if (dirty) await b.commit();
    }
    try { localStorage.setItem(key, "1"); } catch (_) {}
    if (fixed) console.info("Ember friends repaired:", fixed);
  } catch (_) {}
}
function followEdgePath(a, b) { return doc(db, "users", a, "following", b); }
function followerEdgePath(a, b) { return doc(db, "users", a, "followers", b); }
async function followPerson(target, name = displayLabel(target, spProfiles || {})) {
  if (!target || target === email) return;
  const batch = writeBatch(db);
  batch.set(followEdgePath(email, target), { email: target, since: serverTimestamp() });
  batch.set(followerEdgePath(target, email), { email, since: serverTimestamp() });
  await batch.commit();
  bell("send", target, "follows");
  toast(`Following ${name}.`);
}
async function unfollowPerson(target, name = displayLabel(target, spProfiles || {})) {
  if (!target || target === email) return;
  const batch = writeBatch(db);
  batch.delete(followEdgePath(email, target));
  batch.delete(followerEdgePath(target, email));
  await batch.commit();
  bell("drop", target, "follows");
  toast(`Unfollowed ${name}.`);
}
const followBtnHTML = (following, target) => `<button type="button" class="${following ? "on" : "hot"}" data-follow-btn="${esc(target)}">${following ? "Following" : "Follow"}</button>`;
function wireFollowButton(target, following) {
  const b = document.querySelector(`[data-follow-btn="${CSS.escape(target)}"]`); if (!b) return;
  b.onclick = () => run(b, async () => {
    if (following) await unfollowPerson(target); else await followPerson(target);
    b.outerHTML = followBtnHTML(!following, target);
    wireFollowButton(target, !following); paintFollowBell(target, !following); refreshFollowCounts(target);
  });
}
async function refreshFollowCounts(target) {
  const [followers, following, friends] = await Promise.all(["followers", "following", "friends"].map(list => getCountFromServer(collection(db, "users", target, list)).then(r => r.data().count, () => 0)));
  const put = (id, n, word) => { const el = $(id); if (el) el.innerHTML = `<b>${n.toLocaleString()}</b> ${word}`; };
  put("#fcFollowers", followers, followers === 1 ? "follower" : "followers"); put("#fcFollowing", following, "following"); put("#fcFriends", friends, friends === 1 ? "friend" : "friends");
}
function wireFollowLine(target) {
  $("#fcFollowers").onclick = () => openFollowList(target, "followers"); $("#fcFollowing").onclick = () => openFollowList(target, "following");
  refreshFollowCounts(target);
}
/* v20: follower / following lists. The count buttons on every profile were
   rendered but never wired to anything (v14 only wired the tab on YOUR
   profile), so the counts looked dead. One modal serves both pages: it
   fetches that person's two subcollections once, renders clickable rows
   (avatar + name → their public profile at #/profile/<email>), and follows
   the same drag-safe backdrop-close + Esc pattern as What's New. */
let followModalCleanup = null;
/* v23 belt-and-braces: the dialog wrappers (follow list, profile editor,
   What's New) all reuse the .exp class. If any close path were ever missed
   (e.g. removing listeners off a detached node), a full-screen wrapper
   could linger invisibly — .exp has NO background when it lacks .open, so
   nothing shows, but the layer still swallows every click below it (the
   "invite box isn't clickable" bug: it only bit content near the top of
   the viewport on tall pages). sweepStaleDialogs() runs on every route
   change and removes any .exp/.expbox.popup left in the DOM that is not
   the dialog currently open for business. */
function sweepStaleDialogs(except) {
  document.querySelectorAll(".exp, .expbox.popup").forEach(el => {
    if (except && (el === except || el.contains(except))) return;
    el.remove();
  });
}
async function openFollowList(target, kind) {
  closeProfilePop();
  sweepStaleDialogs();
  if (followModalCleanup) { followModalCleanup(); followModalCleanup = null; }
  const t = String(target || "").toLowerCase();
  const wrap = document.createElement("div");
  wrap.className = "exp open"; wrap.setAttribute("role", "dialog"); wrap.setAttribute("aria-modal", "true");
  const who = t === email ? "Your" : "Their";
  wrap.innerHTML = `<div class="expbox follbox" role="document" style="width:min(440px,100%)">
    <div class="wn-head"><h2 id="follTitle">${kind === "following" ? "Following" : "Followers"}</h2>
      <button type="button" class="small wn-close" id="follClose" aria-label="Close">Close ✕</button></div>
    <div class="exp-pad" id="follBody"><div class="empty">Loading…</div></div>
  </div>`;
  document.body.appendChild(wrap);
  const close = () => {
    wrap.remove();
    document.removeEventListener("keydown", onKey);
    wrap.removeEventListener("click", onClick);
    wrap.removeEventListener("mousedown", onDown);
    if (followModalCleanup === close) followModalCleanup = null;
  };
  followModalCleanup = close;
  const onKey = e => { if (e.key === "Escape") close(); };
  let downPt = null;
  const onDown = e => { downPt = (e.target === wrap) ? { x: e.clientX, y: e.clientY } : null; };
  const onClick = e => {
    if (e.target !== wrap || !downPt) return;
    if (Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) <= 6) close();
    downPt = null;
  };
  document.addEventListener("keydown", onKey); wrap.addEventListener("click", onClick); wrap.addEventListener("mousedown", onDown);
  $("#follClose").onclick = close;
  wrap.querySelectorAll(".folltabs button").forEach(b => b.onclick = () => paint(b.dataset.folltab));
  wrap.addEventListener("click", e => {
    const row = e.target.closest("[data-follrow]");
    if (!row) return;
    close();
    location.hash = profileHref(row.dataset.follrow);
  });
  const body = $("#follBody", wrap);
  let profiles = {};
  try { profiles = await loadProfiles(); } catch (_) {}
  let followers = [], following = [];
  try { followers = (await getDocs(collection(db, "users", t, "followers"))).docs.map(d => d.id).sort(); } catch (_) {}
  try { following = (await getDocs(collection(db, "users", t, "following"))).docs.map(d => d.id).sort(); } catch (_) {}
  if (!document.body.contains(wrap)) return;
  const rowHTML = em => `<a class="followrow follrow-link" href="${esc(profileHref(em))}" data-follrow="${esc(em)}" title="View profile">${avatarLink(em, profiles)}<div class="grow"><b>${nameLink(em, profiles)}</b>${subLabel(em, profiles) ? `<small>${esc(subLabel(em, profiles))}</small>` : ""}</div></a>`;
  const paint = tab => {
    const titleEl = $("#follTitle", wrap); if (titleEl) titleEl.textContent = tab === "following" ? "Following" : "Followers";
    wrap.querySelectorAll(".folltabs button").forEach(x => x.classList.toggle("on", x.dataset.folltab === tab));
    const list = tab === "following" ? following : followers;
    body.innerHTML = `<div class="folltabs"><button type="button" data-folltab="followers" class="${tab === "followers" ? "on" : ""}">Followers (${followers.length})</button><button type="button" data-folltab="following" class="${tab === "following" ? "on" : ""}">Following (${following.length})</button></div>`
      + (list.length ? list.map(rowHTML).join("") : `<div class="empty">${tab === "following" ? (t === email ? "You're not following anyone yet. Tap Follow on a profile and they'll show up here." : "Not following anyone yet.") : (t === email ? "No followers yet — share your profile so people can find and follow you." : "No followers yet.")}</div>`);
    body.querySelectorAll(".folltabs button").forEach(b => b.onclick = () => paint(b.dataset.folltab));
  };
  paint(kind === "following" ? "following" : "followers");
}
/* ---------- state ---------- */
let auth, db, storage;
let user = null, email = "", access = null;
/* v30.9.19: email(lower) -> allowlist role, filled at sign-in. Drives the ADMIN
   tag fallback in tagTextOf for profiles viewed by other accounts. */
let allowlistRoles = {};
let projects = [], projectsLoaded = false, unsubProjects = null;
let routeSubs = [], authSeq = 0;
let myName = "";
let myProfile = {};
let navUnsub = [];

if (!firebaseConfig.apiKey || String(firebaseConfig.apiKey).startsWith("PASTE")) {
  renderSetupNeeded();
} else {
  const fb = initializeApp(firebaseConfig);
  auth = inPhoneApp ? initializeAuth(fb, { persistence: indexedDBLocalPersistence }) : getAuth(fb); /* the usual way waits for a pop-up helper that never loads in an iPhone app */ storage = getStorage(fb); netBar();
  /* v30.9.20: boot paints the DEFAULT house green only — a signed-out
     login screen must never wear the last sign-in's app accent. The
     signed-in accent/prefs paint from the profile once it loads (and
     from the local cache only as a flash-free preview, never as truth). */
  try { applyAppAccent("#c8ff16"); } catch (_) {}
  if (/^#\/desktop(\/|$)/.test(location.hash)) part("desktop-signin").then(d => d.renderDesktopSignIn(root, brand(), authErr)).catch(renderFatal);
  else {
    openStore(fb).then(d => { db = d; onAuthStateChanged(auth, onAuth);
    window.addEventListener("hashchange", route); }).catch(renderFatal);
  }
}
function stopAll() { friendAsks = 0; keepables.clear(); if (libraryUp) { libraryUp.then(l => l.stop(), () => {}); libraryUp = libraryNow = null; } if (listsUp) { listsUp.then(l => l.stop(), () => {}); listsUp = null; } searchUp = null; if (unsubProjects) { unsubProjects(); unsubProjects = null; } navUnsub.forEach(u => u()); navUnsub = []; clearRouteSubs(); }
function clearRouteSubs() { routeSubs.forEach(u => u()); routeSubs = []; }

async function onAuth(u) {
  const seq = ++authSeq; stopAll(); if (!u) hideSpBar(true); calls.then(m => m.stop()).catch(() => {});
  user = u; access = null; email = mail = ""; myPrivate = false; myName = ""; myProfile = {};
  projects = []; projectsLoaded = projectsSure = false; shelves.clear();
  /* v30.9.20: signed out = default green. The boot/login/verify screens
     never wear the previous session's app accent. */
  const had = kept.get("sp_kept"); if (had && had !== "clear" && had !== (u && u.uid)) return forgetDevice();
  if (!u) { if (ageGate) ageGate.forget(); try { applyAppAccent("#c8ff16"); } catch (_) {} const told = kept.get("sp_age_told"); if (told) kept.set("sp_age_told", ""); return renderLogin(told ? "up" : "in"); }
  if (!u.emailVerified) return renderVerify();
  email = mail = (u.email || "").toLowerCase();
  root.innerHTML = '<div class="boot">LOADING…</div>';
  try { access = await resolveAccess(); } catch (e) { if (seq !== authSeq) return; return renderFatal(e); }
  if (seq !== authSeq) return;
  if (!access) return renderNoAccess(seq);
  kept.set("sp_kept", u.uid); if (!off) part("offline").then(async m => { await m.start(email); off = m; repaintDownloads(); }).catch(e => console.warn("offline:", e));
  if (await ensureProfile() === "age") return renderAge(seq);
  startProjects(); route(); calls.then(m => { if (seq === authSeq) m.start(callKit()); }).catch(e => console.warn("calls:", e));
  /* v9: first-run What's New — one modal per new release, then never again
     (until the next version bumps). Also reopenable from the profile popover. */
  try {
    const seen = localStorage.getItem("sp_whatsnew_" + APP_VERSION);
    /* somebody brand new has no use for a list of changes: they get the tour (tour.js) */
    const isNew = !localStorage.getItem("sp_toured") && !Object.keys(localStorage).some(k => k.startsWith("sp_whatsnew_"));
    if (isNew) { localStorage.setItem("sp_whatsnew_" + APP_VERSION, "1"); setTimeout(() => firstTour(seq), 900); }
    else if (!seen) setTimeout(() => { if (seq === authSeq) openWhatsNew(true); }, 650);
  } catch (_) {}
}
const idOfEntry = a => String((a && (a.id || a.email)) || "").toLowerCase();
async function resolveAccess() {
  const ref = doc(db, "allowlist", mail);
  let snap = await getDoc(ref);
  /* v30.9.19: cache every allowlist role (admin-set) so profile tags render
     correctly for ANY signed-in viewer, not just the admin themself. */
  try { const _all = await getDocs(collection(db, "allowlist")); allowlistRoles = {}; _all.docs.forEach(d => { const r = d.data(); if (r && r.email) allowlistRoles[idOfEntry(r)] = r.role || "member"; }); } catch (_) {}
  if (!snap.exists() && !snap.metadata.fromCache) {
    try { await setDoc(ref, { email: mail, role: "admin", addedBy: mail, addedAt: serverTimestamp() }); snap = await getDoc(ref); } catch (_) {}
  }
  /* v30.9.18: banned accounts are kept out entirely (Admin > Ban panel). */
  allowEntry = snap.exists() ? snap.data() : {}; accountBanned = allowEntry.banned === true;
  if (accountBanned) return null;
  if (isPid(allowEntry.id)) email = allowEntry.id;
  try { if ((await getDoc(doc(db, "users", "u-ember"))).exists()) EMBER_EMAIL = "u-ember"; } catch (_) {}
  return snap.exists() ? snap.data().role : null;
}
let allowEntry = {}, accountBanned = false, storedHandleRaw = "";
async function ensureProfile() {
  try {
    const ref = doc(db, "users", email);
    const snap = await getDoc(ref);
    oldProfile = !!(snap.metadata && snap.metadata.fromCache); if (oldProfile && !snap.exists()) throw new Error("offline");
    const existing = snap.exists() ? snap.data() : {};
    const photo = safeUrl(existing.photoURL) || safeUrl(user.photoURL);
    /* v31.0.1: a new profile starts with the name and handle asked for at sign-up. */
    const fresh = !snap.exists(), pend = fresh ? pendingSignup(mail) : {};
    if (fresh && allowEntry.of16 !== true && !oldEnough()) return "age"; /* an admin added them by email, so nobody has asked yet */
    const wantedH = fresh ? normHandle(allowEntry.wantedHandle || pend.handle || "") : "";
    const startHandle = storedHandle(existing) || (fresh ? await pickStartHandle(wantedH) : normHandle(nameBit(email) || existing.displayName));
    /* Blocks, mutes and alert settings: where only I can read them. Older profiles still carry their own. */
    const priv = await getDoc(privateRef()).catch(() => null);
    myPrivate = fresh || oldProfile || !!(priv && priv.exists());
    if (priv && priv.exists()) PRIVATE_LISTS.forEach(k => { existing[k] = priv.data()[k] || {}; });
    const data = {
      email,
      displayName: existing.displayName || (fresh && (allowEntry.wantedName || pend.name)) || user.displayName || nameBit(email) || "New member",
      /* v30: @handle — seeded from the stored value, else the email
         local-part (tidied). Users can claim their own in Edit profile.
         v30.1: carry the 30-day clock fields through sign-in untouched —
         a seeded starter handle has no clock, so the first manual change
         stays immediate, and a plain sign-in never restarts a cooldown. */
      handle: startHandle,
      handleChangeAt: handleChangedAtOf(existing),
      prevHandle: existing.prevHandle || "",
      prevHandleAt: prevHandleAtOf(existing),
      verified: existing.verified === true,
      /* v30.9.18: carry the admin-set tag into the in-memory copy (merge keeps it in Firestore; without this the own-profile view falls back to the role, the v28 verified-tick trap). */
      tag: (existing.tag && typeof existing.tag === "string") ? existing.tag : "",
      owner: existing.owner === true,
      admin: access === "admin",
      /* v30.9.23: the profile carries the pinned-post pointer (see
         postCardHTML). Carried through sign-in like the tag above. */
      pinnedPostId: typeof existing.pinnedPostId === "string" ? existing.pinnedPostId : "",
      bio: existing.bio || "", location: existing.location || "",
      link: existing.link || "", photoURL: photo, bannerURL: safeUrl(existing.bannerURL),
      /* v30.9: banner framing carried through sign-in (merge keeps the
         stored map regardless — this keeps the in-memory copy honest). */
      bannerCrop: bannerCropOf(existing),
      socials: cleanSocials(existing.socials),
      /* v30.8.13: unset avatar accent means NONE — a brand-new profile stores
         "" here (neutral bubble) instead of forcing the house lime. An
         explicitly cleared "" is preserved as-is; only a stored hex keeps. */
      accent: (existing.accent && /^#[0-9a-f]{6}$/i.test(existing.accent)) ? existing.accent : "",
      /* v30: app accent (whole site) + avatar-follow link flag. The avatar
         `accent` stays the hand-picked colour; pfaccentfollow defaults true
         so a first-time user simply follows their app accent. */
      appAccent: (existing.appAccent && /^#[0-9a-f]{6}$/i.test(existing.appAccent)) ? existing.appAccent.toLowerCase() : "",
      pfaccentfollow: existing.pfaccentfollow !== false,
      /* v30: carry notifyPrefs through the sign-in write (merge:true already
         preserved the stored map, but keep the in-memory copy honest). */
      notifyPrefs: (existing.notifyPrefs && typeof existing.notifyPrefs === "object") ? existing.notifyPrefs : {},
      /* v30: settings pack (reduce motion, compact posts, confirm-on-delete,
         default profile tab). */
      sprefs: sprefsOf(existing),
      /* v31: these four were missing, so mutes, blocks and "Show me as
         online" silently reset on every reload. */
      notifyMuted: (existing.notifyMuted && typeof existing.notifyMuted === "object") ? existing.notifyMuted : {},
      notifyOff: (existing.notifyOff && typeof existing.notifyOff === "object") ? existing.notifyOff : {},
      blocks: (existing.blocks && typeof existing.blocks === "object") ? existing.blocks : {},
      showOnline: existing.showOnline !== false,
      unfriendEmber: existing.unfriendEmber === true,
      /* v22: once the profile hits 100% the tracker dissolves for good. */
      profileCompleteDismissed: existing.profileCompleteDismissed === true,
      updatedAt: serverTimestamp()
    };
    /* v22: anyone already at 100% on upgrade locks the dismissal in on
       sign-in, so clearing a field later can never resurrect the tracker. */
    data.profileCompleteDismissed = data.profileCompleteDismissed === true || profileCompleteness(data).pct >= 100;
    /* v9.1: never re-grant or strip the tick from a normal sign-in write.
       Only an admin (Admin → Verify accounts) can change `verified`.
       v28: strip `verified` from the WRITE only — never from the in-memory
       profile the UI renders from. Deleting it from `data` before
       `myProfile = data` meant non-admins (and test accounts) lost
       their tick on their OWN views (pill, profile page, editor, popover)
       while other accounts reading Firestore straight still saw it. */
    const writeData = { ...data };
    if (access !== "admin") delete writeData.verified;
    /* v30.1: the sign-in write never stamps or resets the handle clock
       either — only a genuine change in saveMyProfile writes these, and
       the rules lock them to account owners on their own doc. */
    delete writeData.handleChangeAt; delete writeData.prevHandle; delete writeData.prevHandleAt; delete writeData.manualChanges;
    ["notifyMuted", "notifyOff", "blocks", "showOnline", "unfriendEmber"].forEach(k => delete writeData[k]); /* read-only here */
    if (existing.showOnline === false) Object.assign(writeData, noLastSeen());
    if (myPrivate) delete writeData.notifyPrefs;
    if (data.admin === (existing.admin === true)) delete writeData.admin;
    if (fresh) writeData.joinedAt = serverTimestamp(); /* v31.3.1: so For you can give new people a fair turn */
    /* v30.9.20: the PROFILE is the only source of truth for appAccent,
       sprefs and the avatar accent. The localStorage copies are a paint
       cache only and must never be written back over the profile on
       sign-in — a stale cache from an old browser/session previously
       overwrote the saved values (the "accent keeps changing" glitch).
       First-ever sign-in (no stored values yet) seeds from the cache so
       nothing a user picked pre-profile is lost. */
    const hadStoredPrefs = !!(existing && existing.sprefs);
    const hadStoredAppAccent = !!(existing && isHex6(existing.appAccent));
    if (!hadStoredAppAccent) delete writeData.appAccent;
    delete writeData.owner; /* only ever read, never written by the app */
    if (!hadStoredPrefs) delete writeData.sprefs;
    /* v31.0.1: the profile is usable even if this write is refused. A handle
       stored as "@name" used to fail here and leave the person's profile blank. */
    if (existing.game && typeof existing.game === "object") data.game = existing.game; /* shown, never written: Studio keeps this one */
    myName = data.displayName; myProfile = data;
    storedHandleRaw = data.handle;
    if (oldProfile) { applyAppAccent(isHex6(data.appAccent) ? data.appAccent : "#c8ff16"); applySprefs(data.sprefs); return; } /* offline: nothing to write */
    try {
      const b = writeBatch(db); b.set(ref, writeData, { merge: true });
      if (fresh && data.handle) holdHandle(b, data.handle);
      if (fresh) b.set(privateRef(), Object.fromEntries(PRIVATE_LISTS.map(k => [k, {}])));
      await b.commit();
    }
    catch (err) {
      if (!existing.handle || existing.handle === data.handle) throw err;
      storedHandleRaw = existing.handle; /* older rules won't let sign-in tidy it: leave it, show it clean */
      await setDoc(ref, { ...writeData, handle: existing.handle }, { merge: true });
    }
    if (!fresh && isValidHandle(data.handle)) keepMyHandle(data.handle);
    if (fresh) { clearSignup(mail); if (wantedH && wantedH !== data.handle) toast(`@${wantedH} was taken, so you're @${data.handle}. You can change it in Edit profile.`); }
    /* v30.9.20: profile wins. Only when the profile has none yet do we
       fall back to the local cache (and seed the profile with it). */
    if (isHex6(data.appAccent)) {
      applyAppAccent(data.appAccent);
    } else {
      const cached = cachedAppAccent();
      if (cached) {
        applyAppAccent(cached);
        try { await updateDoc(ref, { appAccent: cached, updatedAt: serverTimestamp() }); myProfile.appAccent = cached; } catch (_) {}
      } else {
        applyAppAccent("#c8ff16");
      }
    }
    if (hadStoredPrefs) {
      applySprefs(data.sprefs);
    } else {
      const cachedPrefs = cachedSprefs();
      const seeded = sprefsOf(cachedPrefs);
      applySprefs(seeded);
      try { await updateDoc(ref, { sprefs: seeded, updatedAt: serverTimestamp() }); myProfile.sprefs = seeded; } catch (_) {}
    }
    /* v18: seed the mute map from the stored profile whenever I sign in */
    refreshMyMuted();
    /* v30.9.28: seed blocks + presence, and run the one-time Ember friends repair */
    refreshMyBlocked();
    startPresence();
    try { repairEmberFriends30928(); } catch (_) {}
    /* v30.9.23: Ember is friends with everyone, automatically. On my own
       sign-in I quietly add Ember <-> me if the pair is not there yet
       (covers brand-new accounts and anyone a backfill has not reached).
       Rules already let either side of the friendship write both docs; a
       failed write is silent and simply retries next sign-in. */
    try { await ensureEmberFriend30923(); } catch (_) {}
  } catch (_) { if (!myProfile || !myProfile.email) { myName = user.displayName || email; myProfile = { email, displayName: myName, photoURL: safeUrl(user.photoURL) }; } refreshMyMuted(); refreshMyBlocked(); }
}
/* v30.9.23: make Ember and the signed-in user friends (both docs), once.
   Idempotent + self-healing: reads both sides first, writes only what is
   missing. Never toasts, never blocks sign-in. When EMBER herself signs
   in, the same routine backfills every existing user (throttled to once a
   day per browser; the per-user sign-in path above covers any gaps). */
async function ensureEmberFriend30923() {
  if (!email) return;
  /* v30.9.28: a manual unfriend or a block is always respected — auto-friend
     never re-adds someone who opted out (Ember's own sign-in repair skips
     them too). */
  try {
    const myDoc = await getDoc(doc(db, "users", email));
    if (myDoc.exists()) {
      const md = myDoc.data() || {};
      if (md.unfriendEmber === true || ((md.blocks || {})[EMBER_EMAIL] === true)) return;
    }
  } catch (_) {}
  if (email === EMBER_EMAIL) {
    try {
      const dayKey = "sp_emberbf_" + new Date().toISOString().slice(0, 10);
      if (localStorage.getItem(dayKey)) return;
      const all = await getDocs(collection(db, "users"));
      const targets = all.docs.map(d => String(d.id || "")).filter(id => id && id.toLowerCase() !== EMBER_EMAIL);
      if (targets.length) {
        const checks = await Promise.all(targets.map(async u => {
          const pair = await Promise.all([
            getDoc(doc(db, "users", EMBER_EMAIL, "friends", u)),
            getDoc(doc(db, "users", u, "friends", EMBER_EMAIL))
          ]);
          return { u, a: pair[0].exists(), b: pair[1].exists() };
        }));
        const need = checks.filter(c => !c.a || !c.b);
        for (let i = 0; i < need.length; i += 200) {
          const batch = writeBatch(db);
          need.slice(i, i + 200).forEach(c => {
            if (!c.a) batch.set(doc(db, "users", EMBER_EMAIL, "friends", c.u), { email: c.u, since: serverTimestamp(), auto: "ember" });
            if (!c.b) batch.set(doc(db, "users", c.u, "friends", EMBER_EMAIL), { email: EMBER_EMAIL, since: serverTimestamp(), auto: "ember" });
          });
          await batch.commit();
        }
      }
      try { localStorage.setItem(dayKey, "1"); } catch (_) {}
    } catch (_) {}
    return;
  }
  const mineRef = doc(db, "users", email, "friends", EMBER_EMAIL);
  const emberRef = doc(db, "users", EMBER_EMAIL, "friends", email);
  const pair = await Promise.all([getDoc(mineRef), getDoc(emberRef)]);
  if (pair[0].exists() && pair[1].exists()) return;
  const b = writeBatch(db);
  if (!pair[0].exists()) b.set(mineRef, { email: EMBER_EMAIL, since: serverTimestamp(), auto: "ember" });
  if (!pair[1].exists()) b.set(emberRef, { email, since: serverTimestamp(), auto: "ember" });
  await b.commit();
}
/* People from before slips existed get theirs the next time they sign in. */
async function keepMyHandle(h) {
  try { if ((await getDoc(handleRef(h))).exists()) return; const b = writeBatch(db); holdHandle(b, h); await b.commit(); }
  catch (e) { console.warn("handle slip:", e.code || e); }
}
async function saveMyProfile(patch) {
  needNet();
  const wantedName = String(patch.displayName ?? myName).trim().slice(0, 60) || myName;
  /* v30: @handle — Instagram rules (see normHandle). Validated + unique.
     A missing handle keeps the stored one, or derives one from the
     display name so new accounts show a sensible @ from day one. */
  const wantedHandle = patch.handle !== undefined ? await assertHandleAvailable(patch.handle)
    : storedHandle(myProfile) ? storedHandle(myProfile)
    : normHandle(myName || wantedName);
  /* v30.1: stamp the 30-day clock on an actual change only. The replaced
     handle becomes prevHandle (held for its ex-holder for 30 days — the
     reclaim window); reclaiming counts as a change, so the clock restarts
     and the handle just given up becomes the new held one. An unchanged
     handle carries the stored clock through untouched. */
  const curStoredHandle = normHandle(myProfile.handle || "") || normHandle(handleOf(email));
  const handleChanged = !!wantedHandle && wantedHandle !== curStoredHandle;
  const cleanNow = Date.now();
  const stampMs = v => { try { const n = Number(v); return isFinite(n) ? n : tsMs(v); } catch (_) { return 0; } };
  /* v30.8: on an UNCHANGED handle the clock fields are omitted from the
     write entirely (handled below where clean is built) so a legacy
     Timestamp-shaped stamp can never mismatch the rules type check. */
  const handleClock = handleChanged
    ? { handleChangeAt: stampMs(cleanNow), prevHandle: storedHandleRaw || curStoredHandle, prevHandleAt: stampMs(cleanNow), manualChanges: manualChangesOf(myProfile) + 1 }
    : null;
  /* v30.8: display names may repeat — only the @handle is unique. This
     keeps the empty/length/@ guards; nothing is written on a bad name. */
  await assertNameAvailable(wantedName);
  const clean = {
    displayName: wantedName,
    handle: wantedHandle,
    bio: String(patch.bio ?? "").slice(0, 280),
    location: String(patch.location ?? "").slice(0, 60),
    link: String(patch.link ?? "").slice(0, 200),
    /* v21: keep typed URLs intact. safeUrl() only accepts https:// or
       data:image/, so a pasted "example.com/pic.jpg" (or www.…/http://)
       was silently stored as "" — the field looked filled, saved empty,
       and the completeness meter never moved (stuck 83%). Any non-empty
       typed value is kept (trimmed); rendering still uses safeUrl(), so
       script-y schemes never display or link. Only scheme-like values
       (javascript:, data:text/html …) are dropped. */
    photoURL: (() => { const v = String(patch.photoURL ?? myProfile.photoURL ?? "").trim(); return /^(javascript:|vbscript:|data:(?!image\/))/i.test(v) ? safeUrl(v) : v; })(),
    bannerURL: (() => { const v = String(patch.bannerURL ?? myProfile.bannerURL ?? "").trim(); return /^(javascript:|vbscript:|data:(?!image\/))/i.test(v) ? safeUrl(v) : v; })(),
    /* v30.9: banner framing — only an explicit patch object moves it,
       sanitised to focal % + zoom; absent patch carries the stored crop. */
    bannerCrop: patch.bannerCrop !== undefined ? bannerCropOf({ bannerCrop: patch.bannerCrop }) : bannerCropOf(myProfile),
    socials: cleanSocials(patch.socials ?? myProfile.socials),
    /* v30.8.13: an explicit "" in the patch means the user REMOVED their
       avatar accent — store "" (None). Anything else keeps the stored pick,
       with "" (None) preserved rather than re-seeded back to lime. */
    accent: patch.accent === "" ? "" : ((patch.accent && /^#[0-9a-f]{6}$/i.test(patch.accent)) ? patch.accent : (myProfile.accent === "" ? "" : (myProfile.accent || ""))),
    /* v30: app accent + avatar-follow link. Hand-picking an avatar colour
       (patch carries accentLocked) flips follow off and locks the bubble;
       leaving both out carries the stored values through untouched. */
    appAccent: (patch.appAccent && /^#[0-9a-f]{6}$/i.test(patch.appAccent)) ? patch.appAccent.toLowerCase() : (myProfile.appAccent || ""),
    pfaccentfollow: patch.accentLocked === true ? false : (patch.pfaccentfollow === true ? true : (patch.pfaccentfollow === false ? false : (myProfile.pfaccentfollow !== false))),
    /* v30: settings pack — carried through every profile save so the
       editor (which doesn't own these) can never wipe them. */
    sprefs: patch.sprefs ? sprefsOf(patch.sprefs) : sprefsOf(myProfile)
  };
  /* v22: profile-completion tracker stays dismissed forever once earned. */
  clean.profileCompleteDismissed = myProfile.profileCompleteDismissed === true || profileCompleteness(clean).pct >= 100;
  /* The tick is admin-granted only — a profile save must never set it. */
  /* v30.8: stamp the handle clock ONLY on a real change; an unchanged
     handle omits the four fields so the stored values pass through the
     merge untouched (any stored type survives), and the rules lane-1
     check compares the merged post-write values. */
  if (handleClock) Object.assign(clean, handleClock);
  clean.tag = (myProfile && typeof myProfile.tag === "string" && myProfile.tag) || "";
  clean.verified = myProfile.verified === true;
  /* v26: replacing or removing a profile pic/banner deletes the OLD Storage
     file too (ref-checked, ours only — external URLs are left alone). */
  const oldMedia = storagePathsOf([myProfile || {}]);
  const cleanWrite = { ...clean };
  if (!handleChanged) delete cleanWrite.handle; /* unchanged: leave whatever is stored alone */
  const old = handleChanged && isValidHandle(curStoredHandle) ? await getDoc(handleRef(curStoredHandle)).catch(() => null) : null, b = writeBatch(db);
  const [myPage, myPortfolio, myDraft] = handleChanged && isValidHandle(curStoredHandle) ? await Promise.all([["pages", curStoredHandle], ["portfolios", curStoredHandle], ["pageDrafts", email]].map(at => getDoc(doc(db, ...at)).catch(() => null))) : [];
  const relink = t => t.replaceAll(`/portfolio/?${curStoredHandle}"`, `/portfolio/?${clean.handle}"`); /* the link in bio's button to my portfolio */
  b.set(doc(db, "users", email), { email, ...cleanWrite, updatedAt: serverTimestamp() }, { merge: true });
  if (handleChanged) { holdHandle(b, clean.handle); if (old && old.exists()) letGoHandle(b, curStoredHandle); }
  if (myPage && myPage.exists()) { b.set(doc(db, "pages", clean.handle), { data: relink(myPage.data().data), at: serverTimestamp() }); b.delete(doc(db, "pages", curStoredHandle)); } /* the public pages move with me */
  if (myPortfolio && myPortfolio.exists()) { b.set(doc(db, "portfolios", clean.handle), { data: myPortfolio.data().data, at: serverTimestamp() }); b.delete(doc(db, "portfolios", curStoredHandle)); }
  if (myDraft && myDraft.exists() && relink(myDraft.data().data) !== myDraft.data().data) b.set(doc(db, "pageDrafts", email), { data: relink(myDraft.data().data), at: serverTimestamp() });
  await b.commit();
  if (handleChanged) storedHandleRaw = clean.handle;
  /* v31: a merge can't remove entries from a map, so a cleared social link came back. */
  await updateDoc(doc(db, "users", email), { socials: clean.socials });
  myName = clean.displayName; myProfile = { ...myProfile, ...clean };
  applySprefs(clean.sprefs);
  const newMedia = storagePathsOf([clean]);
  const replaced = [...oldMedia].filter(p => !newMedia.has(p));
  if (replaced.length) { try { await deleteStoredPaths(replaced); } catch (_) {} }
  paintWho();
  paintMyAvatars();
  const at = parts(); if (at[0] === "profile" && !at[1]) renderMyProfilePage();
}

/* v7 profile helpers: completeness + accent swatches + display initials.
   v17 counter fix: the two image slots counted only safeUrl()-clean
   values, so a filled-in photo/banner field (typed URL, paste, or an
   upload that hadn't saved yet) never moved the meter — it sat at 83%
   no matter what was typed. The meter now counts any non-empty field,
   which is what the editor preview passes in, so filling the last
   field moves it live. Uploads failing (storage/unauthorized) also
   left the field empty — v17's storage.rules rewrite fixes that side. */
function profileCompleteness(p) {
  p = p || {};
  const has = { "a name": p.displayName, "a bio": p.bio, "a location": p.location, "a link": p.link || socialsOf(p).length, "a picture": p.photoURL, "a banner": p.bannerURL };
  const missing = Object.keys(has).filter(k => !String(has[k] || "").trim()), done = 6 - missing.length;
  return { done, total: 6, pct: Math.round(done / 6 * 100), missing };
}
/* ---------- v30: accents (app vs avatar), settings pop ----------
   Two independent colours, per account, stored on users/{email}:
   · appAccent — the whole site's accent (CSS vars --acid/--acid-d/--acc-rgb).
   · accent (existing field, reused) — the avatar initials bubble colour.
   · pfaccentfollow — true (default) = avatar FOLLOWS the app accent;
     hand-picking an avatar colour sets it false and the avatar stays locked
     even if the app accent changes later. "Match app accent" links them again.
   A localStorage mirror (per email) lets the colour paint instantly on
   reload, before Firestore resolves; Firestore remains the source of truth. */
const APP_SWATCHES = [
  ["#c8ff16", "Acid"], ["#ff5a2a", "Ember"], ["#ffb224", "Gold"],
  ["#3dff7a", "Mint"], ["#7dd3fc", "Ice"], ["#f2f2e9", "Paper"]
];
const isHex6 = v => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const shadeHex = (hex, f) => {
  const n = parseInt(hex.slice(1), 16);
  const c = v => Math.max(0, Math.min(255, Math.round(v * f)));
  const r = c((n >> 16) & 255), g = c((n >> 8) & 255), b = c(n & 255);
  return "#" + [r, g, b].map(x => x.toString(16).padStart(2, "0")).join("");
};
const rgbOf = hex => { const n = parseInt(hex.slice(1), 16); return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`; };
/* A dark pick is mixed with white until it can be read on the black page. Black text on top of it reads too, then. */
const brightness = hex => rgbOf(hex).split(",").reduce((sum, v, i) => { v /= 255; return sum + [.2126, .7152, .0722][i] * (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); }, 0);
const readableAccent = hex => { let h = hex; for (let i = 0; i < 24 && brightness(h) < .21; i++) h = "#" + rgbOf(h).split(",").map(v => Math.round(+v + (255 - v) * .08).toString(16).padStart(2, "0")).join(""); return h; };
function applyAppAccent(hex) {
  const picked = isHex6(hex) ? hex.toLowerCase() : "#c8ff16", h = readableAccent(picked);
  try {
    const st = document.documentElement.style;
    st.setProperty("--acid", h);
    /* v30.5: ALSO set --acc — the notification panel, bell, player bar,
       seek tracks and upload bars read var(--acc,#d4ff00) (the FALLBACK
       lime) while applyAppAccent only ever set --acid/--acc-rgb. That is
       why the notifications box border never followed the app accent:
       it was pinned to the fallback lime forever. */
    st.setProperty("--acc", h);
    st.setProperty("--acid-d", shadeHex(h, 0.8));
    st.setProperty("--acc-rgb", rgbOf(h));
    /* v30.9.28: BRAND LOCK — the logo wordmark (.brandbig/.brand span),
       the "//" heading marks, and the core badge/active-nav fills stay the
       fixed Song Pool acid (#c8ff16) no matter what app accent is picked,
       so the brand reads the same on every account. The pick still drives
       every interactive surface (buttons, links, player, focus rings) via
       --acid/--acc above; only --brand + its rgb twin are pinned here. */
    st.setProperty("--brand", "#c8ff16");
    st.setProperty("--brand-rgb", "200,255,22");
  } catch (_) {}
  try { localStorage.setItem("sp_appaccent_" + (email || "anon"), picked); } catch (_) {}
  return picked;
}
function cachedAppAccent() {
  try { const v = localStorage.getItem("sp_appaccent_" + (email || "anon")); return isHex6(v) ? v : ""; } catch (_) { return ""; }
}
function myAppAccent() {
  const fromProfile = myProfile && isHex6(myProfile.appAccent) ? myProfile.appAccent : "";
  return fromProfile || cachedAppAccent() || "#c8ff16";
}
/* ---------- v30: full colour picker (hue wheel + hex + giant palette) ----------
   The Commander asked for "a shit tonne of hex to choose from, not just a
   standard 5–10 colour picker" — so instead of a handful of swatches, each
   accent gets a proper picker panel: a 36-step hue wheel, lightness steps,
   a 12×12=144-cell preset grid (12 hues × 12 values), a native <input type=
   "color"> for literally any hex, and a typed-hex box you can paste into. */
const normHex = v => {
  let s = String(v || "").trim().replace(/\s+/g, "").toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(s)) s = "#" + s.slice(1).split("").map(c => c + c).join("");
  return isHex6(s) ? s : "";
};
const hsvToHex = (h, s, v) => {
  h = ((h % 360) + 360) % 360; const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
  const p = n => Math.round((n + m) * 255).toString(16).padStart(2, "0");
  return "#" + p(r) + p(g) + p(b);
};
const HUES12 = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];
const TONES12 = [[1, .28], [1, .42], [1, .56], [1, .7], [1, .85], [1, 1], [.84, 1], [.68, 1], [.54, 1], [.41, 1], [.29, 1], [.18, 1]];
/* The whole 144-colour preset grid, generated once. */
const PALETTE144 = (() => {
  const out = [];
  HUES12.forEach(h => TONES12.forEach(([s, v]) => out.push(hsvToHex(h, s, v))));
  return out;
})();
/* The picker panel markup. kind = "app" | "avatar". current = hex6. */
function colourPickerHTML(kind, current) {
  const cur = (isHex6(current) ? current : "#c8ff16").toLowerCase();
  const wheel = Array.from({ length: 36 }, (_, i) => hsvToHex(i * 10, 1, 1));
  const cells = PALETTE144.map(c => `<button type="button" class="cp-cell${c === cur ? " cur" : ""}" data-cpcell="${kind}:${c}" style="background:${c}" title="${c}" aria-label="Colour ${c}"></button>`).join("");
  return `<details class="cpick-more"><summary>Custom colour</summary><div class="cpick" data-cpicker="${kind}">
    <div class="cpick-top">
      <span class="cpick-now" style="background:${cur}"></span>
      <span class="cpick-hexwrap"><span class="cpick-hash">#</span><input class="cpick-hex" data-cphex="${kind}" maxlength="7" value="${esc(cur.slice(1))}" spellcheck="false" aria-label="Hex colour"></span>
      <label class="cpick-native" title="Any colour at all">Any colour…<input type="color" data-cpnative="${kind}" value="${esc(cur)}" aria-label="Custom colour picker"></label>
    </div>
    <div class="cpick-wheel">${wheel.map((c, i) => `<button type="button" class="cp-wheel" data-cpwheel="${kind}:${c}" style="background:${c}" title="Hue ${i * 10}°" aria-label="Hue ${i * 10}"></button>`).join("")}</div>
    <div class="cpick-grid">${cells}</div>
  </div></details>`;
}
/* Wire one picker instance. onPick(hex) fires live as colours are chosen.
   v30.3 FIX (why the 144 cells + hue ring did nothing while the top-6 and
   “More colours…” worked): fire() looked the current cell up with
   box.querySelector(`[data-cpcell="${kind}:${h}"]`) — e.g. [data-cpcell=
   "app:#ff0000"]. The # inside the quoted attribute value is legal CSS,
   but the selector as built was invalid in practice and threw a
   DOMException BEFORE onPick ran, so native/hex (which only call onPick)
   worked while every cell/hue tap died silently. The lookup now scans
   the buttons' dataset directly — no selector string is ever built from
   the colour. The wireColourPicker call sites also pass an onSwatchSync
   hook so the top-6 row's “on” ring follows palette picks. */
function wireColourPicker(rootEl, kind, onPick) {
  const box = rootEl.querySelector(`[data-cpicker="${kind}"]`); if (!box) return;
  const hexIn = box.querySelector(`[data-cphex="${kind}"]`);
  const nowSw = box.querySelector(".cpick-now");
  const native = box.querySelector(`[data-cpnative="${kind}"]`);
  const fire = (raw, fromNative) => {
    const h = normHex(raw); if (!h) return;
    if (nowSw) nowSw.style.background = h;
    if (hexIn && document.activeElement !== hexIn) hexIn.value = h.slice(1);
    if (native) native.value = h;
    box.querySelectorAll(".cp-cell.cur").forEach(x => x.classList.remove("cur"));
    box.querySelectorAll("[data-cpcell]").forEach(x => { if (x.dataset.cpcell === kind + ":" + h) x.classList.add("cur"); });
    box.dataset.cur = h;
    onPick(h);
  };
  /* v30.5 ROOT CAUSE (presets + hue ring dead, top-6/More-colours fine):
     cells carry data-cpcell="app:#ff0000" — the KIND prefix is part of the
     value — and fire() fed that whole string to normHex(), which rejects
     "app:#ff0000" and returned "" before onPick could ever run. The top-6
     swatches split on ":" first; these never did. Strip "kind:" (and any
     bare "#" handling) so the hex reaches onPick. */
  box.querySelectorAll("[data-cpcell],[data-cpwheel]").forEach(b => b.onclick = () => {
    const raw = b.dataset.cpcell || b.dataset.cpwheel || "";
    const hexPart = raw.includes(":") ? raw.slice(raw.indexOf(":") + 1) : raw;
    fire(hexPart, false);
  });
  if (native) { native.addEventListener("input", () => fire(native.value, true)); native.addEventListener("change", () => fire(native.value, true)); }
  if (hexIn) {
    /* The # is printed in front of the box, so it works with or without typing one. Three letters count once you leave the box. */
    const typed = () => normHex(hexIn.value.trim().replace(/^#?/, "#"));
    hexIn.addEventListener("input", () => { if (hexIn.value.trim().replace("#", "").length === 6 && typed()) fire(typed()); });
    hexIn.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); hexIn.blur(); } });
    hexIn.addEventListener("blur", () => { const h = typed(); if (h && h !== box.dataset.cur) fire(h); hexIn.value = (h || box.dataset.cur || "").replace("#", ""); });
  }
  box.dataset.cur = (isHex6(native ? native.value : "") ? native.value : "#c8ff16").toLowerCase();
}
/* ---------- choosing an accent: the same row in Settings and in Edit profile ----------
   One choice is always lit: a colour, None, or Match app accent. */
const accentNote = (kind, pick) => kind === "app" ? `Now <b>${esc(pick)}</b>` : pick === "none" ? "No colour and no ring." : pick === "match" ? "Always the same as your app accent." : `Always <b>${esc(pick)}</b>, whatever the app accent is.`;
function swatchRowHTML(kind, pick) {
  const custom = isHex6(pick) && !APP_SWATCHES.some(s => s[0] === pick), what = kind === "app" ? "App accent" : "Avatar accent";
  const chip = (v, more = "") => `<button type="button" class="swatch${more}${pick === v ? " on" : ""}" data-setswatch="${kind}:${v}" aria-pressed="${pick === v}"`;
  const dots = APP_SWATCHES.map(([v, name]) => `${chip(v)} style="background:${v}" aria-label="${what}: ${name}" title="${name}"></button>`).join("");
  const own = `${chip(custom ? pick : "")} data-own${custom ? ` style="background:${pick}"` : " hidden"} aria-label="${what}: your colour" title="Your colour"></button>`;
  const words = kind === "avatar" ? `${chip("none", " word")}>None</button>${chip("match", " word")} data-setfollow>Match app accent</button>` : "";
  return `<div class="swatches" data-kind="${kind}">${dots}${own}${words}</div>${colourPickerHTML(kind, isHex6(pick) ? pick : myAppAccent())}`;
}
function syncAccentRow(root, kind, pick) {
  const row = root.querySelector(`.swatches[data-kind="${kind}"]`), own = row.querySelector("[data-own]"), box = root.querySelector(`[data-cpicker="${kind}"]`), note = root.querySelector(`[data-setnote="${kind}"]`);
  own.hidden = !isHex6(pick) || APP_SWATCHES.some(s => s[0] === pick);
  if (!own.hidden) { own.dataset.setswatch = `${kind}:${pick}`; own.style.background = pick; }
  row.querySelectorAll("[data-setswatch]").forEach(b => { const on = !b.hidden && b.dataset.setswatch === `${kind}:${pick}`; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
  if (note) note.innerHTML = accentNote(kind, pick);
  if (!box || !isHex6(pick)) return;
  box.querySelectorAll("[data-cpcell]").forEach(x => x.classList.toggle("cur", x.dataset.cpcell === `${kind}:${pick}`));
  box.querySelector(".cpick-now").style.background = box.dataset.cur = pick; box.querySelector(`[data-cpnative="${kind}"]`).value = pick;
  const hexIn = box.querySelector(`[data-cphex="${kind}"]`); if (document.activeElement !== hexIn) hexIn.value = pick.slice(1);
}
/* Every avatar of mine on the page, at once: from my profile, or from the draft while Edit profile is open. */
function paintMyAvatars(pr = myProfile) {
  const spare = document.createElement("template");
  document.querySelectorAll('.pf-avatar[data-myav="1"]').forEach(el => {
    if (pr === myProfile && el.closest("#profilePop")) return; /* the editor shows its draft */
    spare.innerHTML = avatarHTML(pr, (pr && pr.displayName) || myName || email, [...el.classList].filter(c => c !== "pf-avatar" && c !== "pf-av-none").join(" "));
    const now = spare.content.firstChild; if (now.dataset) now.dataset.myav = "1";
    if (el.innerHTML === now.innerHTML) { el.className = now.className; el.style.cssText = now.style.cssText; } else el.replaceWith(now);
  });
}
/* The profile changes first, so everything moves the moment you tap. Saving comes after. */
function applyAvAccent(state) {
  if (!myProfile) myProfile = {};
  for (const k of ["accent", "pfaccentfollow", "appAccent"]) if (state && k in state) myProfile[k] = state[k];
  paintMyAvatars();
}

function paintWho() {
  const el = $("#whoPill"); if (!el) return;
  const name = myName || email;
  el.innerHTML = `${avatarHTML(myProfile, name, "own-pill")}<span class="pf-who-txt"><span class="pf-name">${esc(name)}${verifiedTick(myProfile)}</span><span class="pf-sub">${esc(handleOf(email))}</span></span><span class="pf-chev">${ico("down")}</span>`;
}
/* ---------- v9.1: verified tick (v30.8: display names no longer unique) ---------- */
const VERIFIED_SVG = '<svg class="pf-verified-svg" viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 1.8 14.5 4l3.3-.3 1 3.1 3 1.4-1.1 3.1 1.1 3-3 1.4-1 3.2-3.3-.4L12 20.8 9.5 18.5l-3.3.4-1-3.2-3-1.4 1.1-3L2.2 8.2l3-1.4 1-3.1L9.5 4zM10.6 15.5l7.6-7.6-1.8-1.8-5.8 5.8-2.8-2.8-1.8 1.8z"/></svg>';
function verifiedTick(pr) {
  return (pr && pr.verified === true)
    ? `<span class="pf-verified" title="Verified account" aria-label="Verified account">${VERIFIED_SVG}</span>`
    : "";
}
const normName = s => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
/* v30.8: display names may repeat — only the @handle is unique (like
   Instagram/X). Two members can both be "Alex"; their @handles tell them
   apart. Kept from the old uniqueness check: the name guards only. */
async function assertNameAvailable(name) {
  const clean = String(name || "").trim();
  if (!clean) throw new Error("Display name can't be empty.");
  if (clean.length > 60) throw new Error("Display name is too long.");
  if (/@/.test(clean)) throw new Error("Display names can't contain @ — that's the @handle field. Pick a name without it.");
  return clean;
}
function displayLabel(em, profiles = {}) {
  const pr = profOf(em, profiles);
  if (pr && pr.displayName) return pr.displayName;
  if (dmKey(em) && dmKey(em) === dmKey(email) && myName) return myName;
  /* v30.8.12: never fall back to a raw email for a label — the tidied
     handle leads instead, without its @, so it reads as a name. (handleOf only recurses into displayLabel
     when the local part is empty, which this guard excludes.) */
  const local = nameBit(em).replace(/[^a-z0-9_]/gi, "").toLowerCase();
  return local || "Someone";
}
function displayNameHTML(em, profiles = {}) {
  const pr = profOf(em, profiles);
  return `${esc(displayLabel(em, profiles))}${verifiedTick(pr)}${aiChip(pr, em)}`;
}
/* For a one-line row in a list of people: a long name is cut short, its badges never are. */
function rowNameHTML(em, profiles = {}) {
  const pr = profOf(em, profiles);
  return `<b class="row-name"><span>${esc(displayLabel(em, profiles))}</span>${verifiedTick(pr)}${aiChip(pr, em)}</b>`;
}
/* ---------- v10: clickable people ----------
   Every other user (you excluded) links through to their public profile
   page at #/profile/<email>. Helpers: a link wrapping a name/avatar, and
   the href itself. The profile page offers Message + Add friend. */
const profileHref = em => "#/profile/" + encodeURIComponent(String(em || "").toLowerCase());
function personLink(em, innerHTML, profiles = {}) {
  const target = String(em || "").toLowerCase();
  if (!target || target === email) return innerHTML;
  return `<a class="personlink" href="${esc(profileHref(target))}" title="View profile">${innerHTML}</a>`;
}
function avatarLink(em, profiles = {}, cls = "") {
  /* v30.8.15: personLink passes my own email through unwrapped, so the
     marker from avatarFor survives on team rows too. */
  return personLink(em, avatarFor(em, profiles, cls), profiles);
}
function nameLink(em, profiles = {}) {
  return personLink(em, displayNameHTML(em, profiles), profiles);
}
function startProjects() {
  const q = query(collection(db, "projects"), where("members", "array-contains", email));
  unsubProjects = onSnapshot(q, snap => {
    const prev = pj.id ? projects.find(x => x.id === pj.id) : null;
    projects = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => tsOf(b) - tsOf(a));
    projectsLoaded = true; projectsSure = !snap.metadata.fromCache; if (projectsSure && off) off.sweep(projects.map(p => p.id)).catch(() => {});
    projects.forEach(p => answering.delete(p.id));
    // If YOUR role on the open project was just promoted/demoted by the owner,
    // repaint the whole page so editable fields appear/disappear immediately.
    const now = pj.id ? projects.find(x => x.id === pj.id) : null;
    onProjects(prev && now && roleOf(prev) !== roleOf(now) ? "full" : "light");
  }, err => { console.error(err); projectsLoaded = true; projectsSure = false; toast("Couldn't load projects: " + errText(err), true); onProjects(); });
}

/* ---------- logged-out screens (unchanged behaviour) ---------- */
function renderSetupNeeded() {
  root.innerHTML = `<div class="gate"><div class="brandbig">${brand()}</div>
    <div class="card" style="margin-top:20px"><h1>Not connected to Firebase yet</h1>
    <p>Open <code>firebase-config.js</code>, paste in the config from your Firebase project, then reload this page.</p>
    <p class="note">Full steps are in <code>SETUP.md</code>.</p></div></div>`;
}
/* What someone typed on the sign-up form, kept until they're approved and
   their profile is created. Never holds the password. */
const signupKey = em => "sp_signup_" + String(em || "").trim().toLowerCase();
function pendingSignup(em) { try { return JSON.parse(localStorage.getItem(signupKey(em)) || "null") || {}; } catch (_) { return {}; } }
function clearSignup(em) { try { localStorage.removeItem(signupKey(em)); } catch (_) {} }
function pwToggle(btn, inputs) {
  btn.onclick = () => {
    const show = inputs[0].type === "password";
    inputs.forEach(i => { i.type = show ? "text" : "password"; });
    btn.textContent = show ? "Hide" : "Show"; btn.setAttribute("aria-pressed", String(show));
  };
}
/* Live @handle box: tidies as you type and says what's wrong. */
function wireHandleBox(input, hint, onEdit) {
  const paint = () => {
    const h = input.value;
    hint.textContent = !h ? "Letters, numbers, _ and . only. You can change it later."
      : isValidHandle(h) ? "You'll be @" + h + ". If it's taken, you'll get the closest free one."
      : "Needs at least 3 characters, and can't start or end with a dot.";
    hint.classList.toggle("bad", !!h && !isValidHandle(h));
  };
  input.addEventListener("input", () => {
    input.value = input.value.toLowerCase().replace(/[^a-z0-9_.]/g, "").replace(/\.{2,}/g, ".").slice(0, 30);
    if (onEdit) onEdit(); paint();
  });
  paint(); return paint;
}
/* ---------- 16 and over (age-gate.js) ---------- */
let ageGate = null;
const loadAgeGate = () => ageGate ? Promise.resolve(ageGate) : part("age-gate").then(m => ageGate = m);
/* Answered on this visit, or on the sign-up form before their email was verified. */
const oldEnough = () => !!(ageGate && ageGate.passed()) || pendingSignup(mail).of16 === true;
/* Signed in already, but new and never asked: Google sign-ups, and people an admin added. */
async function renderAge(seq) {
  try { await loadAgeGate(); } catch (e) { if (seq === authSeq) renderFatal(e); return; }
  if (seq !== authSeq) return;
  const no = ageGate.held();
  root.innerHTML = `<div class="gate"><div class="brandbig">${brand()}</div><div class="card gate-card" style="margin-top:20px">
    ${no ? ageGate.tooYoung() : `<h1>One quick question</h1><p>You're signed in as <b>${esc(user.email)}</b>.</p>
    <form id="ageF" novalidate>${ageGate.ageBoxes()}<button class="big hot">Continue</button></form>`}
    <div class="links"><button class="link" id="out">Sign out / use another account</button></div></div></div>`;
  if (!no) $("#ageF").onsubmit = ev => { ev.preventDefault(); if (ageGate.answer(root, turnAway)) onAuth(auth.currentUser); };
  $("#out").onclick = e => leaveAccount(e.currentTarget);
}
/* Under 16. A sign-in made today is theirs from this sign-up and holds nothing else, so it goes. An older one is only signed out. */
async function turnAway() {
  const u = auth.currentUser, made = Date.parse((u && u.metadata && u.metadata.creationTime) || "") || 0;
  kept.set("sp_age_told", "1"); clearSignup(mail); /* signing out can reload the page: this is how the next one knows to say why */ root.innerHTML = '<div class="boot">LOADING…</div>';
  if (Date.now() - made < 864e5) try { await deleteUser(u); } catch (e) { console.warn("age:", e.code || e); }
  if (auth.currentUser) await signOut(auth);
}
/* The privacy policy and the terms (legal/). They open beside the app, so nothing being typed is lost. */
const legalLink = (page, words) => `<a href="legal/${page}.html" target="_blank" rel="noopener">${words}</a>`;
/* The two Windows programs. Song Pool's comes from this project's releases and is offered in the top bar; Studio's comes from its own site and is offered in the Studio tab. Neither in the phone app, and Song Pool's not inside itself. */
const GET = { pool: "https://github.com/mdnightmusic/song-pool/releases/download/v1.0.1/Song-Pool-Setup-1.0.1.exe", studio: "https://studio.mdnightmusic.workers.dev/get/Song-Pool-Studio-Setup.exe", open: "https://studio.mdnightmusic.workers.dev/" };
const getLink = (href, words, name, cls = "ghost") => `<a class="${cls}" href="${href}" target="_blank" rel="noopener" aria-label="${name}">${words}</a>`, inPoolApp = () => !!window.songPoolApp;
const appButton = () => inPhoneApp || inPoolApp() ? "" : `<a class="bellbtn getapp" id="getApp" href="${GET.pool}" target="_blank" rel="noopener" aria-label="Download Song Pool for Windows" title="Download Song Pool for Windows (108 MB)">${ico("getapp")}</a>`;
/* Windows asks about programs it hasn't met. Said as the download starts, which is when it's useful. */
document.addEventListener("click", e => { if (e.target.closest && e.target.closest("#getApp")) toast("Downloading. If Windows doesn't know it yet, press More info, then Run anyway."); });
const studioTab = () => { const v = $("#view"); v.dataset.pid = ""; v.innerHTML = '<div class="empty">Loading…</div>'; part("studio-tab").then(m => { if (parts()[0] === "studio" && v.isConnected) m.open(v, { web: GET.open, app: inPhoneApp ? "" : GET.studio }); }).catch(e => toast(errText(e), true)); };
/* The Market (market.js). It's open unless site/market says it isn't: then only Song Pool's owner sees it. */
let marketUp = null, marketOpen = true, marketAsked = "";
const marketOn = () => marketOpen || !!(myProfile && myProfile.owner === true);
const paintMarket = () => document.querySelectorAll('nav a[data-nav="market"],[data-ptab="shop"][data-has]').forEach(a => { a.hidden = !marketOn(); });
function marketAsk() { if (marketAsked === email) return; const who = marketAsked = email; marketOpen = true; marketUp = null; getDoc(doc(db, "site", "market")).then(d => { if (who !== email) return; marketOpen = !d.exists() || d.data().open === true; paintMarket(); if (!marketOpen && parts()[0] === "market") route(); }).catch(() => { if (who === email) marketAsked = ""; }); }
const market = () => marketUp || (marketUp = part("market").then(m => m.setup({
  db, me: email, admin: access === "admin", doc, collection, query, where, limit, startAfter, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, increment, serverTimestamp,
  esc, ico, run, toast, errText, confirmClick, repaint, safeUrl, needNet, uid, safeName, size: fmtSize, clock: fmtClock, ms: tsMsAny, moreMenu, profileHref, prepareCover, profiles: loadProfiles, nameOf: displayLabel, wire: wirePlayer,
  blocked: who => isBlockedNow(lowerEm(who)), playIcon: spIco(SP_PLAY), pauseIcon: spIco(SP_PAUSE), hush: quietOurs, volume: spVolStored, hear: async (f, secs) => (await part("song-ears")).hear(f, secs),
  upload: (path, file, type) => uploadTo(path, file, (d, t) => paintUpBar(null, file.name || "preview", d, t), type), remove: deleteStored, pathOf: u => bucketPathOf(u) || "", getFile: path => getBlob(sref(storage, path)),
  saveFile: async (blob, name) => { if (inPhoneApp) { const f = new File([blob], name, { type: blob.type }); if (navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f] }).catch(e => { if (e.name !== "AbortError") throw e; }); } const a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); },
  setStatus: marketStatus, report: what => safetyKit().then(({ m, x }) => m.openReport(x, what)).catch(e => toast(errText(e), true))
})).catch(e => { marketUp = null; throw e; }));
const marketStatus = (id, status) => updateDoc(doc(db, "market", id), { status, updatedAt: serverTimestamp() });
function marketTab(p) { const v = $("#view"); v.dataset.pid = ""; if (!marketOn()) { v.innerHTML = '<div class="empty">The Market isn\'t open yet.</div>'; return; } v.innerHTML = '<div class="empty">Loading…</div>'; const here = location.hash; market().then(m => { if (location.hash === here && v.isConnected) { const box = document.createElement("div"); v.replaceChildren(box); routeSubs.push(m.open(box, p)); } }).catch(e => toast(errText(e), true)); }
/* A song on its way there from its own page: its file and cover are copied, so changing the project later changes nothing for the people who have it */
/* Feedback (feedback.js): bugs and features people send in and vote for */
/* new sound under a single that's already out (single-swap.js) */
let swapUp = null; const swapper = () => swapUp || (swapUp = part("single-swap").then(m => m.setup({ db, me: email, doc, getDoc, writeBatch, needNet, run, toast, seg: myPathSeg, prepare: prepareSongFile, pathsOf: storagePathsOf, clear: deleteStoredPaths, forget: spPurgeQueueForSong })).catch(e => { swapUp = null; throw e; }));
let boardUp = null; const board = () => boardUp || (boardUp = part("feedback").then(m => m.setup({
  db, me: email, admin: access === "admin", doc, collection, query, limit, getDocs, updateDoc, writeBatch, increment, serverTimestamp, esc, ico, run, toast, errText, confirmClick, repaint, needNet, moreMenu, profiles: loadProfiles, nameOf: displayLabel, when: fmtWhen, blocked: who => isBlockedNow(lowerEm(who)),
  version: () => `Song Pool ${APP_VERSION.slice(1)}, ${window.songPoolApp ? "Windows app" : inPhoneApp ? "phone app" : innerWidth < 760 ? "phone" : "browser"}`, report: what => safetyKit().then(({ m, x }) => m.openReport(x, what)).catch(e => toast(errText(e), true))
})).catch(e => { boardUp = null; throw e; }));
function feedbackTab(p) { const v = $("#view"); v.dataset.pid = ""; v.innerHTML = '<div class="empty">Loading…</div>'; const here = location.hash; board().then(m => { if (location.hash !== here || !v.isConnected) return; const box = document.createElement("div"); v.replaceChildren(box); routeSubs.push(m.open(box, p)); }).catch(e => toast(errText(e), true)); }
const giveSong = (f, t, cover) => market().then(m => m.give({ title: t.t || "Song", bpm: t.bpm, k: t.k, file: async () => { const r = await fetch(audioSrcOf(f), { cache: "no-store" }); if (!r.ok) throw new Error("That song couldn't be opened."); return new File([await r.blob()], String(t.t || "Song").replace(/[\\/:*?"<>|]+/g, " ") + ".mp3", { type: "audio/mpeg" }); }, cover: cover && (async () => { const r = await fetch(cover, { cache: "no-store" }); return r.ok ? prepareCover(new File([await r.blob()], "cover.jpg", { type: r.headers.get("content-type") || "image/jpeg" })) : null; }) })).catch(e => toast(errText(e), true));
const appsLine = () => inPhoneApp ? "" : `<p class="gate-get"><span>For Windows</span>${inPoolApp() ? "" : getLink(GET.pool, "Song Pool", "Download Song Pool for Windows", "")}${getLink(GET.studio, "Studio", "Download Song Pool Studio for Windows", "")}</p>`;
function renderLogin(mode = "in", keepEmail = "") {
  if (mode === "up" && !ageGate) return void loadAgeGate().then(() => { if (!user) renderLogin(mode, keepEmail); }, () => { if (!$("#f")) renderLogin("in", keepEmail); toast("That didn't load. Check your connection and try again.", true); });
  loadAgeGate().catch(() => {}); /* ready before they press Create account */
  const up = mode === "up", no = up && ageGate.held();
  root.innerHTML = `<div class="gate"><div class="brandbig">${brand()}</div>
    <p class="sub">${up ? "Join the workspace" : "Private workspace · approved team only"}</p>
    <div class="card gate-card">
      <div class="gate-tabs"><button type="button" class="${up ? "" : "on"}" id="tabIn" aria-pressed="${!up}">Sign in</button><button type="button" class="${up ? "on" : ""}" id="tabUp" aria-pressed="${up}">Create account</button></div>
      ${up ? `<ol class="gate-steps"><li class="on"><b>1</b>Your details</li><li><b>2</b>Verify email</li><li><b>3</b>Get approved</li></ol>${ageGate.ageBoxes("f")}` : ""}
      <button id="g" class="big" type="button">${up ? "Sign up with Google" : "Continue with Google"}</button>
      ${inPhoneApp && !up ? `<p class="gate-hint">Joined with Google? Press Forgot password to set one for the app.</p>` : ""}
      <div class="or">or use email</div>
      <form id="f">
        ${up ? `<label>Artist or display name<input id="suName" required maxlength="60" autocomplete="nickname" placeholder="The name people will see"></label>
        <label>Handle<span class="handlebox"><i aria-hidden="true">@</i><input id="suHandle" required maxlength="30" autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="suHandleHint"></span></label>
        <p class="gate-hint" id="suHandleHint"></p>` : ""}
        <label>Email<input id="em" type="email" required autocomplete="email" value="${esc(keepEmail)}"></label>
        <label for="pw">Password</label>
        <span class="pwbox"><input id="pw" type="password" required minlength="${up ? 8 : 6}" autocomplete="${up ? "new-password" : "current-password"}"><button type="button" id="pwShow" aria-pressed="false" aria-label="Show password">Show</button></span>
        ${up ? `<p class="gate-hint">At least 8 characters.</p>
        <label>Confirm password<input id="pw2" type="password" required autocomplete="new-password"></label>` : ""}
        <p id="msg" class="msg" role="status"></p>
        <button id="go" class="big hot">${up ? "Create account" : "Sign in"}</button>
      </form>
      ${up ? `<p class="gate-hint gate-foot">Song Pool is invite-only. Once your email is verified, an admin approves your account before you can get in.</p>`
        : `<div class="links"><button type="button" class="link" id="fg">Forgot password?</button></div>`}
    </div><p class="gate-legal">${legalLink("privacy", "Privacy")}${legalLink("terms", "Terms")}</p>${appsLine()}</div>`;
  const msg = (t, bad = true) => { const m = $("#msg"); if (!m) return; m.textContent = t; m.className = "msg" + (bad ? " bad" : " ok"); }, typed = () => { const e = $("#em"); return e ? e.value.trim() : keepEmail; };
  $("#tabIn").onclick = () => { if (up) renderLogin("in", typed()); };
  $("#tabUp").onclick = () => { if (!up) renderLogin("up", typed()); };
  if (no) { [...root.querySelector(".gate-card").children].forEach(x => { if (!x.matches(".gate-tabs")) x.remove(); }); root.querySelector(".gate-card").insertAdjacentHTML("beforeend", ageGate.tooYoung()); root.querySelector(".sub").remove(); scrollTo(0, 0); return; }
  const ageOk = () => !up || ageGate.answer(root, () => renderLogin("up", typed()));
  $("#g").onclick = e => ageOk() && run(e.currentTarget, async () => {
    const provider = new GoogleAuthProvider();
    try { await signInWithPopup(auth, provider); }
    catch (err) { if (err.code === "auth/popup-blocked") return signInWithRedirect(auth, provider); msg(authErr(err)); }
  });
  if (window.songPoolApp) $("#g").onclick = async () => { if (!ageOk()) return; /* the Windows app: Google only signs in from a real browser, which hands the result back */
    msg("Finish in your browser, then come back here. Closed it? Click the button again.", false);
    try {
      const t = await window.songPoolApp.googleSignIn();
      await signInWithCredential(auth, GoogleAuthProvider.credential(t.idToken, t.accessToken || null));
    } catch (err) {
      if (/new sign-in/.test(err.message)) return; /* they clicked again: the newer try has taken over */
      msg(err.code ? authErr(err) : String(err.message).replace(/^Error invoking remote method '[^']*': (Error: )?/, ""));
    }
  };
  pwToggle($("#pwShow"), [$("#pw"), $("#pw2")].filter(Boolean));
  if (up) {
    const nameEl = $("#suName"), hEl = $("#suHandle"); let picked = false;
    const paintHint = wireHandleBox(hEl, $("#suHandleHint"), () => { picked = !!hEl.value; });
    nameEl.addEventListener("input", () => { if (!picked) { hEl.value = normHandle(nameEl.value); paintHint(); } });
  }
  $("#f").onsubmit = ev => { ev.preventDefault(); if (ageOk()) run($("#go"), async () => {
    const em = $("#em").value.trim(), pw = $("#pw").value;
    try {
      if (!up) { await signInWithEmailAndPassword(auth, em, pw); return; }
      const name = $("#suName").value.trim().slice(0, 60), handle = normHandle($("#suHandle").value);
      if (!name) return msg("Add the name people will see.");
      if (!isValidHandle(handle)) return msg("Pick a handle with at least 3 letters or numbers.");
      if (pw.length < 8) return msg("Use a password with at least 8 characters.");
      if (pw !== $("#pw2").value) return msg("Those passwords don't match.");
      const c = await createUserWithEmailAndPassword(auth, em, pw);
      try { localStorage.setItem(signupKey(em), JSON.stringify({ name, handle, of16: true })); } catch (_) {}
      try { await updateProfile(c.user, { displayName: name }); } catch (_) {}
      await sendEmailVerification(c.user);
    } catch (err) { if ($("#msg")) msg(authErr(err)); else toast(authErr(err), true); }
  }); };
  const fg = $("#fg");
  if (fg) fg.onclick = async () => {
    const e = $("#em").value.trim(); if (!e) return msg("Type your email in the box above first.");
    try { await sendPasswordResetEmail(auth, e); msg("If that email has an account, a reset link is on its way.", false); } catch (err) { msg(authErr(err)); }
  };
}
function renderVerify() {
  root.innerHTML = `<div class="gate"><div class="brandbig">${brand()}</div><div class="card gate-card" style="margin-top:20px">
    <ol class="gate-steps"><li class="done"><b>✓</b>Your details</li><li class="on"><b>2</b>Verify email</li><li><b>3</b>Get approved</li></ol>
    <h1>Check your inbox</h1>
    <p>We sent a verification link to <b>${esc(user.email)}</b>. Click it, then come back and press the button below. (Check spam if it isn't there.)</p>
    <button id="ok" class="big hot">I've verified, continue</button>
    <div class="links"><button class="link" id="re">Resend email</button><button class="link" id="out">Sign out</button></div>
    <p id="msg" class="msg"></p></div></div>`;
  const msg = (t, bad = true) => { const m = $("#msg"); m.textContent = t; m.className = "msg" + (bad ? " bad" : " ok"); };
  $("#ok").onclick = e => run(e.currentTarget, async () => {
    await user.reload(); if (!user.emailVerified) return msg("Not verified yet. Click the link in the email first.");
    await user.getIdToken(true); await onAuth(user);
  });
  $("#re").onclick = async () => { try { await sendEmailVerification(user); msg("Sent again.", false); } catch (err) { msg(authErr(err)); } };
  $("#out").onclick = e => leaveAccount(e.currentTarget);
}
async function renderNoAccess(seq) {
  let requested = false;
  try { requested = (await getDoc(doc(db, "access_requests", mail))).exists(); } catch (_) {}
  if (seq !== authSeq) return;
  if (!requested && !accountBanned && !oldEnough()) return renderAge(seq);
  const pend = pendingSignup(email);
  const send = async (name, handle) => setDoc(doc(db, "access_requests", mail), { email: mail, of16: true, name: String(name || "").trim().slice(0, 60), handle: isValidHandle(handle) ? handle : "", requestedAt: serverTimestamp() });
  /* Came through the sign-up form: they've already answered everything, so send it. */
  if (!requested && pend.name && !accountBanned) { try { await send(pend.name, pend.handle); requested = true; } catch (_) {} if (seq !== authSeq) return; }
  const startName = pend.name || user.displayName || "";
  root.innerHTML = `<div class="gate"><div class="brandbig">${brand()}</div><div class="card gate-card" style="margin-top:20px">
    ${accountBanned ? `<h1>This account is blocked</h1><p>An admin has blocked <b>${esc(email)}</b> from this workspace.</p>`
      : requested ? `<ol class="gate-steps"><li class="done"><b>✓</b>Your details</li><li class="done"><b>✓</b>Verify email</li><li class="on"><b>3</b>Get approved</li></ol>
    <h1>Waiting for approval</h1><p>Your request is in for <b>${esc(email)}</b>. An admin needs to approve it before you can get in. Check back later and press the button below.</p>
    <button id="rf" class="big hot">Check again</button>`
      : `<h1>Request access</h1><p>You're signed in as <b>${esc(email)}</b>. Song Pool is invite-only, so an admin approves each account.</p>
    <form id="rqF"><label>Artist or display name<input id="suName" required maxlength="60" autocomplete="nickname" value="${esc(startName)}"></label>
      <label>Handle<span class="handlebox"><i aria-hidden="true">@</i><input id="suHandle" required maxlength="30" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(pend.handle || normHandle(startName))}"></span></label>
      <p class="gate-hint" id="suHandleHint"></p><p id="msg" class="msg" role="status"></p>
      <button id="rq" class="big hot">Request access</button></form>`}
    <div class="links">${requested || accountBanned ? "" : '<button class="link" id="rf">I\'ve been approved</button>'}<button class="link" id="out">Sign out / use another account</button></div></div></div>`;
  const f = $("#rqF");
  if (f) {
    wireHandleBox($("#suHandle"), $("#suHandleHint"));
    f.onsubmit = ev => { ev.preventDefault(); run($("#rq"), async () => {
      const m = t => { const el = $("#msg"); el.textContent = t; el.className = "msg bad"; };
      const name = $("#suName").value.trim(), handle = normHandle($("#suHandle").value);
      if (!name) return m("Add the name people will see.");
      if (!isValidHandle(handle)) return m("Pick a handle with at least 3 letters or numbers.");
      try { await send(name, handle); try { localStorage.setItem(signupKey(email), JSON.stringify({ name, handle, of16: true })); } catch (_) {} renderNoAccess(authSeq); }
      catch (err) { m(errText(err)); }
    }); };
  }
  if ($("#rf")) $("#rf").onclick = e => run(e.currentTarget, () => onAuth(auth.currentUser));
  $("#out").onclick = e => leaveAccount(e.currentTarget);
}
function renderFatal(e) {
  console.error(e);
  root.innerHTML = `<div class="gate"><div class="brandbig">${brand()}</div><div class="card" style="margin-top:20px">
    <h1>Couldn't load</h1><p class="msg bad">${esc(errText(e))}</p>
    <p class="note">Usual causes: Firestore database not created yet, the new rules from <code>firestore.rules</code> haven't been published, or this domain isn't in Firebase → Authentication → Settings → Authorized domains.</p>
    <div class="links"><button class="link" id="rf">Try again</button><button class="link" id="out">Sign out</button></div></div></div>`;
  $("#rf").onclick = () => onAuth(auth.currentUser); $("#out").onclick = e => leaveAccount(e.currentTarget);
}

/* ---------- layout + routing ---------- */
let profilePopCleanup = null;
function closeProfilePop() {
  const pop = $("#profilePop"); if (pop) pop.remove();
  if (profilePopCleanup) { profilePopCleanup(); profilePopCleanup = null; }
}
/* Edit profile. The top is the real header, so whatever lines up here lines up on the page.
   Nothing changes until Save, not even an upload: close it and your old pictures are still there. */
function profileEditorHTML(p) {
  const val = v => esc(v || "");
  const media = (label, id) => `<div class="pf-media"><b>${label}</b><button type="button" id="${id}Pick">Upload</button><button type="button" id="${id}Clear">Remove</button><input id="${id}File" type="file" accept="image/*" hidden></div>`;
  return `<div class="wn-head"><b class="pm-name">Edit profile</b><button type="button" class="small win-close" id="pfCancel">Close ✕</button></div>
    <form id="pfEditF" class="pf-edit">
      ${profileTopHTML(p, myName || email, email, "pfCropPrev")}
      <div class="exp-pad"><div data-upbar-slot></div>
        <div class="pf-medias">${media("Banner", "pfBanner")}${media("Picture", "pfPhoto")}
          <label class="pf-zoom">Zoom<input type="range" id="pfCropZoom" min="100" max="300" step="1"><button type="button" id="pfCropReset">Reset</button></label></div>
        <p class="note">Drag the banner to line it up with your picture. It looks exactly like this on every phone and computer. 1500&nbsp;×&nbsp;500 fits perfectly.</p>
        <p class="note" id="pfMissing"></p>
        <label>Display name<input id="pfName" maxlength="60" value="${val(myName)}" required></label>
        <label>@ Handle<input id="pfHandle" maxlength="30" value="${esc(storedHandle(p) || normHandle(handleOf(email)))}" autocomplete="off" autocapitalize="none" spellcheck="false"></label>
        <p class="note" id="pfHandleWarn" role="status" hidden></p>
        <label>Bio<textarea id="pfBio" rows="3" maxlength="280" placeholder="Who are you, what do you make?">${val(p.bio)}</textarea></label>
        <label>Location<input id="pfLoc" maxlength="60" value="${val(p.location)}" placeholder="City, country"></label>
        <label>Main link<input id="pfLink" maxlength="200" value="${val(p.link)}" placeholder="yoursite.com"></label>
        <h3>Socials</h3>
        <p class="note">Your @ or a full link. Only the icon shows on your profile.</p>
        ${SOCIAL_DEFS.map(d => `<label class="pf-soc-row"><span class="pf-social">${d.svg || ""}</span><span>${esc(d.label)}</span><input id="pfSoc_${d.key}" maxlength="120" value="${val((p.socials || {})[d.key])}" placeholder="${d.key === "website" ? "yoursite.com" : "@you"}" autocapitalize="none" spellcheck="false"></label>`).join("")}
        <details><summary>Avatar accent</summary><p class="note">The colour behind your initials, and the ring around your picture.</p><div id="pfSwatches">${swatchRowHTML("avatar", avatarPick(p))}</div></details>
        <details><summary>Use picture links instead of uploading</summary>
          <label>Picture link<input id="pfPhoto" maxlength="600" value="${val(p.photoURL)}" placeholder="https://"></label>
          <label>Banner link<input id="pfBanner" maxlength="600" value="${val(p.bannerURL)}" placeholder="https://"></label></details>
      </div>
      <div class="pf-save"><p id="pfMsg" class="msg" role="status"></p><button type="submit" class="hot">Save profile</button></div>
    </form>`;
}
/* What changing your @ to this one would mean, or nothing if it isn't changing. */
function handleNote(next, cur) {
  if (!next || !cur || next === cur) return "";
  const days = n => `${n} day${n === 1 ? "" : "s"}`, held = handleHoldDaysLeft(myProfile), old = held > 0 ? prevHandleOf(myProfile) : "", wait = handleDaysLeft(handleChangedAtOf(myProfile));
  const kept = `@${cur} stays yours for 30 days in case you want it back.`;
  if (old && next === old) return `You're going back to @${next}. ${kept}`;
  if (firstHandleChangeFree(myProfile)) return `Your first change is free. After that it's once every 30 days. ${kept}`;
  if (wait > 0) return `You can change your @ again in ${days(wait)}.${old ? ` You can still go back to @${old} for ${days(held)}.` : ""}`;
  return `You can change your @ once every 30 days. ${kept}`;
}
function openProfileEditor() {
  closeProfilePop();
  sweepStaleDialogs();
  const p = myProfile || {}, wrap = document.createElement("div"), files = {}; /* pictures picked but not saved */
  wrap.id = "profilePop"; wrap.className = "exp open"; wrap.setAttribute("role", "dialog"); wrap.setAttribute("aria-modal", "true"); wrap.setAttribute("aria-label", "Edit profile");
  wrap.innerHTML = `<div class="expbox" role="document">${profileEditorHTML(p)}</div>`;
  document.body.appendChild(wrap);
  const val = id => $("#" + id).value.trim(), banner = $("#pfCropPrev"), zoom = $("#pfCropZoom");
  const socials = () => cleanSocials(Object.fromEntries(SOCIAL_DEFS.map(d => [d.key, val("pfSoc_" + d.key)])));
  const crop = bannerCropOf(p);
  let accent = isHex6(p.accent) ? p.accent : "", follow = p.pfaccentfollow !== false;

  /* ---- the header, as it will look ---- */
  const shown = id => files[id] ? files[id].src : val(id);
  const draft = () => ({ ...p, displayName: val("pfName") || myName, bio: val("pfBio"), location: val("pfLoc"), link: val("pfLink"), socials: socials(), photoURL: shown("pfPhoto"), bannerURL: shown("pfBanner"), accent, pfaccentfollow: follow, _mine: true });
  const paint = () => {
    const d = draft(), missing = profileCompleteness(d).missing;
    wrap.querySelector(".pf-head .pf-avatar").outerHTML = avatarHTML(d, d.displayName, "lg");
    wrap.querySelector(".pf-head .pf-meta").innerHTML = profileNameHTML(d, d.displayName, email);
    $("#pfMissing").textContent = missing.length ? `Still to add: ${missing.join(", ").replace(/, ([^,]*)$/, " and $1")}.` : "";
    const url = safeUrl(d.bannerURL), src = url || safeUrl(d.photoURL);
    if (banner.dataset.src !== src || banner.dataset.own !== String(!!url)) { banner.innerHTML = bannerImgHTML(src, url ? crop : null); banner.dataset.src = src; }
    banner.dataset.own = String(!!url); banner.className = bannerClass(url, src);
    zoom.disabled = $("#pfCropReset").disabled = !url; banner.tabIndex = url ? 0 : -1;
    paintCrop();
  };
  const paintCrop = () => { const img = banner.firstElementChild; if (img && banner.dataset.own === "true") img.style.cssText = bannerCropCSS(crop); zoom.value = Math.round(crop.z * 100); };

  /* ---- moving the banner: it follows the finger exactly ---- */
  const move = (dx, dy, from) => {
    const img = banner.firstElementChild, w = banner.clientWidth, h = banner.clientHeight; if (!img || !img.naturalWidth) return;
    const fit = Math.max(w / img.naturalWidth, h / img.naturalHeight) * crop.z, spare = [img.naturalWidth * fit - w, img.naturalHeight * fit - h];
    const go = (at, d, room) => room < 1 ? at : Math.max(0, Math.min(100, at - d / room * 100));
    crop.x = go(from.x, dx, spare[0]); crop.y = go(from.y, dy, spare[1]); paintCrop();
  };
  let drag = null;
  banner.setAttribute("aria-label", "Your banner. Drag it, or use the arrow keys, to move it.");
  banner.onpointerdown = e => { if (banner.dataset.own !== "true") return; drag = { x: e.clientX, y: e.clientY, from: { ...crop } }; banner.setPointerCapture(e.pointerId); banner.classList.add("dragging"); };
  banner.onpointermove = e => { if (drag) move(e.clientX - drag.x, e.clientY - drag.y, drag.from); };
  banner.onpointerup = banner.onpointercancel = () => { drag = null; banner.classList.remove("dragging"); };
  banner.onkeydown = e => { const d = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key]; if (d && banner.dataset.own === "true") { e.preventDefault(); move(...d, crop); } };
  zoom.oninput = () => { crop.z = Number(zoom.value) / 100; paintCrop(); };
  $("#pfCropReset").onclick = () => { Object.assign(crop, { x: 50, y: 50, z: 1 }); paintCrop(); };

  /* ---- pictures ---- */
  const picker = (id, size, quality) => {
    $(`#${id}Pick`).onclick = () => $(`#${id}File`).click();
    $(`#${id}File`).onchange = async e => {
      const f = e.target.files[0]; e.target.value = ""; if (!f) return;
      try { files[id] = { blob: await imageToBlob(f, size, quality), src: await fileToDataUrl(f, size, quality) }; }
      catch (err) { return toast(errText(err), true); }
      if (id === "pfBanner") Object.assign(crop, { x: 50, y: 50, z: 1 });
      paint();
    };
    $(`#${id}Clear`).onclick = () => { delete files[id]; $("#" + id).value = ""; paint(); };
    $("#" + id).addEventListener("input", () => { delete files[id]; });
  };
  picker("pfBanner", 2560, 0.88); picker("pfPhoto", 512);
  const store = async (id, name) => {
    const f = files[id]; if (!f) return val(id);
    /* A new name each time: the old picture keeps working until the new one is saved. */
    return storageReady() ? uploadTo(`users/${myPathSeg()}/profile/${name}-${Date.now()}`, f.blob) : f.src;
  };

  /* ---- avatar accent ---- */
  const setAccent = v => {
    follow = v === "none" || v === "match"; accent = v === "none" ? "" : v === "match" ? accent || myAppAccent() : v;
    const d = draft(); syncAccentRow(wrap, "avatar", avatarPick(d)); paint(); paintMyAvatars(d);
  };
  $("#pfSwatches").addEventListener("click", e => { const b = e.target.closest("[data-setswatch]"); if (b) setAccent(b.dataset.setswatch.slice("avatar:".length)); });
  wireColourPicker(wrap, "avatar", setAccent);

  /* ---- closing and saving ---- */
  let saved = false, pressed = false, armed = "";
  const close = () => { if (!saved) applyAvAccent({}); wrap.remove(); document.removeEventListener("keydown", onKey); if (profilePopCleanup === close) profilePopCleanup = null; };
  const onKey = e => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  wrap.onpointerdown = e => { pressed = e.target === wrap; }; /* dragging out of a text box isn't a click outside */
  wrap.onclick = e => { if (pressed && e.target === wrap) close(); };
  profilePopCleanup = close;
  $("#pfCancel").onclick = close;
  const curHandle = normHandle(p.handle || handleOf(email));
  $("#pfHandle").addEventListener("input", e => {
    e.target.value = normHandle(e.target.value);
    const note = handleNote(e.target.value, curHandle), el = $("#pfHandleWarn"); el.hidden = !note; el.textContent = note;
  });
  $("#pfEditF").addEventListener("input", paint);
  $("#pfEditF").onsubmit = ev => { ev.preventDefault(); run(ev.target.querySelector("[type=submit]"), async () => {
    const say = (t, bad) => { $("#pfMsg").textContent = t; $("#pfMsg").className = "msg" + (bad ? " bad" : ""); };
    const handle = normHandle(val("pfHandle"));
    if (handle && handle !== curHandle && armed !== handle) { armed = handle; return say(`Change @${curHandle} to @${handle}? Tap Save again to confirm.`, true); }
    try {
      say(files.pfPhoto || files.pfBanner ? "Uploading…" : "");
      const [photoURL, bannerURL] = await Promise.all([store("pfPhoto", "avatar"), store("pfBanner", "banner")]);
      await saveMyProfile({ displayName: val("pfName"), handle, bio: $("#pfBio").value, location: val("pfLoc"), link: val("pfLink"), socials: socials(), photoURL, bannerURL, bannerCrop: crop, accent, pfaccentfollow: follow });
      saved = true; toast("Profile saved."); close();
    } catch (err) { say(errText(err), true); }
  }); };
  paint();
  if (matchMedia("(hover:hover)").matches) $("#pfName").focus({ preventScroll: true });
}
const tour = () => part("tour").then(m => m.start({ esc })).catch(e => toast(errText(e), true));
/* not over something that's already open */
function firstTour(seq, n = 0) { if (seq !== authSeq || n > 60) return; if (!$("#whoPill") || document.querySelector(".exp")) return void setTimeout(() => firstTour(seq, n + 1), 1000); tour(); }
function openProfileMenu() {
  closeProfilePop();
  sweepStaleDialogs();
  const pill = $("#whoPill"); if (!pill) return;
  const rect = pill.getBoundingClientRect();
  const pop = document.createElement("div");
  pop.id = "profilePop"; pop.className = "expbox popup";
  pop.style.cssText = `position:fixed;top:${Math.round(rect.bottom + 8)}px;right:${Math.max(8, Math.round(window.innerWidth - rect.right))}px;z-index:98;width:min(320px,calc(100vw - 24px))`;
  const comp = profileCompleteness(myProfile);
  pop.innerHTML = `
    <div class="pm-head">
      ${avatarHTML(myProfile, myName || email, "md")}
      <div class="pm-who"><b class="pm-name">${esc(myName || email)}${verifiedTick(myProfile)}</b>
      <small class="pm-email">${esc(headSubline(email, myProfile))}</small>
      ${(!myProfile.profileCompleteDismissed && comp.pct < 100) ? `<div class="pm-comp">PROFILE ${comp.done}/6 — ${comp.pct}%</div>
      <div class="bar" style="max-width:170px;margin-top:4px"><i style="width:${comp.pct}%"></i></div>` : ""}</div></div>
    <button type="button" class="p-row" id="pmSettings">${ico("sliders")}<span>Settings<small>accents, notifications, display</small></span></button>
    <button type="button" class="p-row" id="pmEdit">${ico("edit")}<span>Edit profile<small>picture, banner, bio, socials</small></span></button>
    <a class="p-row" href="#/profile" style="text-decoration:none" id="pmView">${ico("user")}<span>View public profile<small>what members see</small></span></a>
    ${access === "admin" ? `<button type="button" class="p-row" id="pmVerify">${ico("shield")}<span>${myProfile.verified ? "Verified ✓" : "Verify my account"}<small>admins only — the blue tick</small></span></button>` : ""}
    <button type="button" class="p-row" id="pmWhatsNew">${ico("spark")}<span>What's New<small>latest updates &amp; fixes</small></span></button>
    <button type="button" class="p-row" id="pmTour">${ico("play")}<span>Take the tour<small>where everything is</small></span></button>
    <a class="p-row" href="#/feedback" style="text-decoration:none">${ico("comment")}<span>Feedback<small>bugs, features, votes</small></span></a>
    ${access === "admin" ? `<a class="p-row" href="#/admin" style="text-decoration:none">${ico("shield")}<span>Admin<small>members, approvals</small></span></a>` : ""}
    <button type="button" class="p-row danger-item" id="pmOut">${ico("out")}<span>Sign out<small>${esc(email)}</small></span></button>`;
  document.body.appendChild(pop);
  const cleanup = () => { pop.remove(); document.removeEventListener("click", onDoc); document.removeEventListener("keydown", onKey); if (profilePopCleanup === cleanup) profilePopCleanup = null; const p2 = $("#whoPill"); if (p2) p2.setAttribute("aria-expanded", "false"); };
  const onDoc = e => { if (!pop.contains(e.target) && !pill.contains(e.target)) cleanup(); };
  const onKey = e => { if (e.key === "Escape") cleanup(); };
  setTimeout(() => { document.addEventListener("click", onDoc); document.addEventListener("keydown", onKey); }, 0);
  profilePopCleanup = cleanup;
  $("#pmSettings").onclick = () => { cleanup(); openSettingsPop(); }; /* v30.6: Settings is a CENTRED POPUP again (over any page), not a route and not the little top-right box */
  $("#pmEdit").onclick = () => { cleanup(); openProfileEditor(); };
  $("#pmTour").onclick = () => { cleanup(); tour(); };
  $("#pmWhatsNew").onclick = () => { cleanup(); openWhatsNew(false); };
  const pmVerify = $("#pmVerify");
  if (pmVerify) pmVerify.onclick = e => run(e.currentTarget, async () => {
    /* v10: admins can verify their own account from the profile pill.
       Only reachable when access === "admin" (row only renders then);
       the rules enforce the same boundary server-side. */
    const on = myProfile.verified !== true;
    try {
      await updateDoc(doc(db, "users", email), { verified: on, verifiedBy: email, verifiedAt: serverTimestamp() });
      myProfile.verified = on; paintWho(); cleanup();
      toast(on ? "You're verified ✓ blue tick live everywhere." : "Tick removed.");
      const p = parts(); if (p[0] === "profile" && !p[1]) renderMyProfilePage();
    } catch (err) { toast(errText(err), true); }
  });
  pop.querySelectorAll("a[href]").forEach(a => a.onclick = cleanup);
  $("#pmOut").onclick = async e => { const b = e.currentTarget; await leaveAccount(b); if (!auth.currentUser) { cleanup(); hideSpBar(true); } };
}
/* ---------- v30: settings pop (top-right, from the pill menu) ----------
   One panel, everything about how YOUR account looks and behaves:
   · App accent — recolors the whole site instantly (live preview, debounced
     save). Full picker: hue wheel + 144-colour grid + hex box + More colours…
   · Avatar accent — the initials bubble. By default it FOLLOWS the app
     accent; hand-pick anything and it locks ("Locked — tap to follow app").
   · Notifications — the five bell types (same map Edit profile writes).
   · Display & behaviour — reduce motion, compact posts, two-tap delete
     confirms, default tab on your profile. (Emails always hidden.)
   Every control saves straight to users/{email} and applies live. */
/* v30.6: Settings is a CENTRED POPUP again — over whatever page you are
   on, dismissed with Close / Escape / backdrop tap, and the page under
   it never navigates away. Same controls and wiring as the v30.5 page.
   The #/settings route is kept only as a legacy deep-link: route()
   still renders this popup over the home view if someone lands there. */
let settingsPopCleanup = null;
function closeSettingsPop() { if (settingsPopCleanup) { settingsPopCleanup(); settingsPopCleanup = null; } }
function renderSettingsPage() { openSettingsPop(); }
function openSettingsPop(at) {
  closeSettingsPop();
  sweepStaleDialogs();
  closeProfilePop();
  const wrap = document.createElement("div");
  wrap.id = "settingsPop"; wrap.className = "exp open setpopwrap"; wrap.setAttribute("role", "dialog"); wrap.setAttribute("aria-modal", "true"); wrap.setAttribute("aria-label", "Settings");
  const pop = document.createElement("div");
  pop.className = "expbox setpopbox";
  const p = myProfile || {};
  const appCur = myAppAccent().toLowerCase(), avCur = avatarPick(p);
  const np = notifyPrefsOf(p);
  const sp = mySprefs();
  const tgl = (key, title, desc, on) => `<div class="setrow"><div><div class="setrow-t">${esc(title)}</div><div class="setrow-d">${esc(desc)}</div></div><span class="setlink-wrap"><button type="button" class="setlink switch${on ? " on" : ""}" aria-label="${esc(title)}" data-settgl="${key}" aria-pressed="${on ? "true" : "false"}">${on ? "On" : "Off"}</button></span></div>`;
  pop.innerHTML = `
    <div class="wn-head setpop-head"><h2>Settings</h2>
      <button type="button" class="small win-close" id="setPopClose" aria-label="Close settings">Close ✕</button></div>
    <div class="setpop-body">
      <div class="setsec">Appearance</div>
      <div class="setrow" style="display:block">
        <div><div class="setrow-t">App accent</div><div class="setrow-d">Recolours buttons, links and the player. Saves as you pick.</div></div>
        <div data-setkind="app">${swatchRowHTML("app", appCur)}</div>
        <div class="setnote" data-setnote="app">${accentNote("app", appCur)}</div>
      </div>
      <div class="setrow" style="display:block">
        <div class="setrow-face"><div><div class="setrow-t">Avatar accent</div><div class="setrow-d">The colour behind your initials, and the ring around your picture.</div></div>${avatarHTML(myProfile, myName || email, "md")}</div>
        <div data-setkind="avatar">${swatchRowHTML("avatar", avCur)}</div>
        <div class="setnote" data-setnote="avatar">${accentNote("avatar", avCur)}</div>
      </div>
      <div class="setsec">Typeface</div>
      <div class="setrow" style="display:block">
        <div><div class="setrow-t">Font</div><div class="setrow-d">Changes the whole app as you tap.</div></div>
        <div class="fontgrid">
          ${FONTS.map(f => `<button type="button" class="fontbtn${sp.font === f.key ? " on" : ""}" data-setfont="${f.key}" aria-pressed="${sp.font === f.key ? "true" : "false"}"><span class="fontbtn-prev" style="font-family:${f.stack}">Aa</span><span class="fontbtn-name" style="font-family:${f.stack}">${esc(f.label)}</span><span class="fontbtn-sample" style="font-family:${f.stack}">Song Pool · 123</span></button>`).join("")}
        </div>
        <div class="setnote" data-setnote="font">Now <b>${esc(fontOf(sp.font).label)}</b></div>
      </div>
      <div class="setsec">Display &amp; behaviour</div>
      ${tgl("reduceMotion", "Reduce motion", "Calms animations and transitions down across the site.", sp.reduceMotion)}
      ${tgl("compactPosts", "Compact posts", "Tighter post cards — more posts per screen.", sp.compactPosts)}
      ${tgl("confirmDeletes", "Confirm deletes", "Two-tap “Sure?” before a delete actually happens (recommended).", sp.confirmDeletes)}
      <div class="setsec">Feed</div>
      <div class="setrow"><div><div class="setrow-t">What For you has learned</div><div class="setrow-d">It picks posts from what you play, like and read. That stays on this device, and nobody else can see it.</div></div><button type="button" class="ghost" id="setFyClear">Clear</button></div>
      <div class="setsec">Messages &amp; presence</div>
      <div class="setrow"><div><div class="setrow-t">Show me as online</div><div class="setrow-d">A green dot next to your name in Messages while Song Pool is open in front of you. Turn it off and nobody sees you as online, and the time you were last here is deleted.</div></div><span class="setlink-wrap"><button type="button" class="setlink switch${showOnlineOn() ? " on" : ""}" aria-label="Show me as online" data-setonline aria-pressed="${showOnlineOn() ? "true" : "false"}">${showOnlineOn() ? "On" : "Off"}</button></span></div>
      <div class="setrow"><div><div class="setrow-t">Profile opens on</div><div class="setrow-d">Which tab your profile shows first.</div></div>
        <span class="setlink-wrap">${[["posts", "Posts"], ["singles", "Singles"], ["notes", "Public notes"]].map(([k, lb]) => `<button type="button" class="setlink${sp.defaultTab === k ? " on" : ""}" data-settab="${k}" aria-pressed="${sp.defaultTab === k ? "true" : "false"}">${lb}</button>`).join("")}</span></div>
      <div class="setsec" id="setAlerts">Notifications</div>
      ${NOTIF_TYPES.map(t => tgl("np:" + t.key, t.label, t.desc, np[t.key])).join("")}
      <p class="setnote" style="padding:10px 0 2px">Everything here saves as you tap, on all your devices. To stop alerts from one person, use the bell on their profile.</p>
      <div class="setsec">Muted and blocked people</div>
      <div id="setPeople"></div>
      <div class="setsec">Offline</div>
      <div class="setrow"><div><div class="setrow-t">Keep my things on this device</div><div class="setrow-d">Open your projects, notes and recent messages with no connection. What you write sends when you're back. Signing out removes it all.</div></div><button type="button" class="setlink switch${keepOffline() ? " on" : ""}" aria-label="Keep my things on this device" id="setOffline" aria-pressed="${keepOffline() ? "true" : "false"}">${keepOffline() ? "On" : "Off"}</button></div>
      <div id="setDl"></div>
      <div class="setsec">Updates</div>
      <div class="setrow"><div><div class="setrow-t">Song Pool ${esc(APP_VERSION)}${window.songPoolApp ? ` · Windows app ${esc(window.songPoolApp.version)}` : ""}</div><div class="setrow-d" id="setUpMsg" role="status">Updates arrive on their own.</div></div><button type="button" class="ghost" id="setUpdate">Check for updates</button></div>
      <div class="setrow"><div><div class="setrow-t">Feedback</div><div class="setrow-d">Tell us what's broken or missing, and vote for what gets built next.</div></div><button type="button" class="ghost" id="setFb">Open</button></div>
      <div class="setsec">Privacy and terms</div>
      <div class="setrow"><div><div class="setrow-t">What Song Pool keeps, and the rules</div><div class="setrow-d setlegal">${legalLink("privacy", "Privacy policy")}${legalLink("terms", "Terms")}</div></div></div>
      <div class="setsec">Account</div>
      <div class="setrow"><div><div class="setrow-t">Password</div><div class="setrow-d">${hasPassword() ? "Change the password you sign in with." : "You sign in with Google, so Song Pool has no password for you."}</div></div>${hasPassword() ? '<button type="button" class="ghost" id="setPw">Change</button>' : ""}</div>
      ${p.owner === true ? "" : `<div class="setrow"><div><div class="setrow-t">Delete my account</div><div class="setrow-d">Removes your profile and everything you've posted. It can't be undone.</div></div><button type="button" class="ghost danger" id="setGone">Delete</button></div>`}
    </div>`;
  wrap.appendChild(pop);
  pop.querySelector("#setFb").onclick = () => { closeSettingsPop(); location.hash = "#/feedback"; };
  document.body.appendChild(wrap);
  /* ---- popup lifecycle: Close button, Escape, backdrop tap (small
     movement only, like the post popup). Toggling any setting NEVER
     closes it and never navigates — the page underneath stays put. ---- */
  const close = () => {
    wrap.remove();
    document.removeEventListener("keydown", onKey);
    wrap.removeEventListener("click", onClick);
    wrap.removeEventListener("mousedown", onDown);
    if (settingsPopCleanup === close) settingsPopCleanup = null;
  };
  settingsPopCleanup = close;
  const onKey = e => { if (e.key === "Escape") close(); };
  let downPt = null;
  const onDown = e => { downPt = (e.target === wrap) ? { x: e.clientX, y: e.clientY } : null; };
  const onClick = e => {
    if (e.target !== wrap || !downPt) return;
    if (Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) <= 6) close();
    downPt = null;
  };
  document.addEventListener("keydown", onKey); wrap.addEventListener("click", onClick); wrap.addEventListener("mousedown", onDown);
  const closeBtn = pop.querySelector("#setPopClose");
  if (closeBtn) closeBtn.onclick = close;
  pop.querySelector("#setFyClear").onclick = e => { if (confirmClick(e.currentTarget, "Clear it?")) tastes.then(t => { t().clear(); forYouAgain(); toast("Cleared. For you is starting fresh."); }).catch(err => toast(errText(err), true)); };
  const pwBtn = pop.querySelector("#setPw");
  if (pwBtn) pwBtn.onclick = () => { closeSettingsPop(); safetyKit().then(({ m, x }) => m.openChangePassword(x)).catch(err => toast(errText(err), true)); };
  const goneBtn = pop.querySelector("#setGone");
  if (goneBtn) goneBtn.onclick = () => { closeSettingsPop(); safetyKit().then(({ m, x }) => m.openDeleteAccount(x)).catch(err => toast(errText(err), true)); };
  if (off) off.settings(pop.querySelector("#setDl"), dlKit());
  pop.querySelector("#setOffline").onclick = e => run(e.currentTarget, async () => {
    if (!keepOffline()) { kept.set("sp_offline", ""); return location.reload(); }
    needNet(); await waitForPendingWrites(db); kept.set("sp_offline", "0"); await forgetDevice(); /* off: what's here goes too */
  });
  pop.querySelector("#setUpdate").onclick = e => run(e.currentTarget, async () => {
    const say = pop.querySelector("#setUpMsg"); say.textContent = "Checking…";
    say.textContent = await (await part("updates")).checkNow();
  });
  /* ---- persistence helpers ---- */
  let saveTimer = null;
  let pendingPatch = null;
  const kept = { appAccent: myAppAccent(), accent: p.accent || "", pfaccentfollow: p.pfaccentfollow !== false }; /* what is really saved */
  const persist = async patch => {
    try { await updateDoc(doc(db, "users", email), { ...patch, updatedAt: serverTimestamp() }); Object.assign(kept, patch); }
    catch (err) { /* it didn't save, so the screen goes back to what is */
      toast(errText(err), true); applyAppAccent(kept.appAccent); applyAvAccent(kept);
      if (pop.isConnected) { syncAccentRow(pop, "app", kept.appAccent.toLowerCase()); syncAccentRow(pop, "avatar", avatarPick(kept)); }
    }
  };
  const persistSoon = (patch) => {
    pendingPatch = { ...(pendingPatch || {}), ...patch };
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { const p = pendingPatch; pendingPatch = null; if (p) persist(p); }, 450);
  };
  /* v30.9.20: closing the popup (or the page navigating away) flushes a
     debounced save immediately — a pick must never die in the 450ms gap. */
  const flushPersist = () => {
    clearTimeout(saveTimer);
    if (pendingPatch) { const p = pendingPatch; pendingPatch = null; persist(p); }
  };
  /* v30.9.20: every close path funnels through closeSettingsPop() →
     settingsPopCleanup — flush any pending pick there so closing fast
     can never lose the 450ms-debounced save. */
  const origClose = close;
  const closeWithFlush = () => { flushPersist(); origClose(); };
  settingsPopCleanup = closeWithFlush;
  if (closeBtn) closeBtn.onclick = closeWithFlush;
  /* ---- the two accents ---- */
  const setAccent = (kind, v) => {
    const mine = myProfile || {}, patch = kind === "app" ? { appAccent: v } : v === "none" ? { accent: "", pfaccentfollow: true } : v === "match" ? { accent: isHex6(mine.accent) ? mine.accent : myAppAccent(), pfaccentfollow: true } : { accent: v, pfaccentfollow: false };
    if (kind === "app") applyAppAccent(v);
    applyAvAccent(patch); syncAccentRow(pop, kind, v); persistSoon(patch);
  };
  for (const kind of ["app", "avatar"]) {
    wireColourPicker(pop, kind, h => setAccent(kind, h));
    pop.querySelector(`.swatches[data-kind="${kind}"]`).onclick = e => { const b = e.target.closest("[data-setswatch]"); if (b) setAccent(kind, b.dataset.setswatch.slice(kind.length + 1)); };
  }
  /* ---- switches ----
     The screen changes first, then only that one setting is saved, so two quick taps (or two
     devices) can't undo each other. If the save fails, the switch goes back. */
  const save = async (map, changes) => {
    const old = {}, put = v => { myProfile[map] = { ...(myProfile[map] || {}), ...v }; if (map === "sprefs") applySprefs(sprefsOf(myProfile)); };
    Object.keys(changes).forEach(k => { old[k] = (myProfile[map] || {})[k]; });
    put(changes);
    try { await updateDoc(map === "notifyPrefs" ? listsRef() : doc(db, "users", email), ...Object.entries(changes).flatMap(([k, v]) => [new FieldPath(map, k), v]), "updatedAt", serverTimestamp()); return true; }
    catch (err) { put(old); toast(errText(err), true); return false; }
  };
  const press = (b, on) => { b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); };
  const flip = (b, on) => { press(b, on); b.textContent = on ? "On" : "Off"; };
  const isOn = b => b.getAttribute("aria-pressed") === "true";
  pop.querySelectorAll("[data-settgl]").forEach(b => b.onclick = async () => {
    const key = b.dataset.settgl, on = !isOn(b), alert = key.startsWith("np:");
    flip(b, on);
    if (!await save(alert ? "notifyPrefs" : "sprefs", { [alert ? key.slice(3) : key]: on })) flip(b, !on);
  });
  const choose = (attr, key, after) => pop.querySelectorAll(`[${attr}]`).forEach(b => b.onclick = async () => {
    const all = [...pop.querySelectorAll(`[${attr}]`)], was = all.find(isOn), show = x => { all.forEach(y => press(y, y === x)); if (after && x) after(x.getAttribute(attr)); };
    show(b);
    if (!await save("sprefs", { [key]: b.getAttribute(attr), look: 2 })) show(was);
  });
  choose("data-setfont", "font", f => { pop.querySelector('[data-setnote="font"]').innerHTML = `Now <b>${esc(fontOf(f).label)}</b>`; });
  choose("data-settab", "defaultTab");
  /* Whether others see you online. Off also deletes the time you were last here. */
  const online = pop.querySelector("[data-setonline]");
  online.onclick = async () => {
    const on = !isOn(online);
    flip(online, on); myProfile.showOnline = on;
    try { await updateDoc(doc(db, "users", email), { showOnline: on, ...(on ? {} : noLastSeen()) }); if (on) paintPresence(); else delete myProfile.lastSeenMs; }
    catch (err) { flip(online, !on); myProfile.showOnline = !on; toast(errText(err), true); }
  };
  const paintPeople = async () => {
    const box = pop.querySelector("#setPeople"), list = [...new Set([...myBlocked, ...myMuted])], people = await peopleBy(list);
    box.innerHTML = list.map(em => {
      const pr = people[em] || {}, at = headSubline(em, pr), nm = pr.displayName || at;
      return `<div class="row">${avatarHTML(pr, nm, "sm")}<div class="grow"><b>${esc(nm)}</b><small>${esc(at)}</small></div>${myBlocked.has(em) ? blockedBtnHTML(em, true) : ""}${myMuted.has(em) ? mutedBtnHTML(em, true) : ""}</div>`;
    }).join("") || '<p class="setnote">Nobody. The ⋯ menu on someone\'s profile lets you mute or block them.</p>';
    wireMuteButtons(box, paintPeople); wireBlockButtons(box, paintPeople);
  };
  paintPeople();
  if (at === "alerts") pop.querySelector("#setAlerts").scrollIntoView();
}
/* ---------- v9: What's New (patch notes) ---------- */
/* Add a release block at the top of WHATS_NEW each version. The modal
   auto-shows once per browser per release (localStorage key below the
   version) and stays reopenable from the profile popover. No build step —
   edit this list, bump APP_VERSION + the storage key, ship it. */
const APP_VERSION = "v34.15.0";
const WHATS_NEW = [
{
  "version": "v34.15.0 - Take the tour",
  "date": "29 Dec 2026",
  "items": [
    "<b>A tour for new people</b> — a few short cards that show where everything is, the first time somebody opens Song Pool. Skip it whenever you like.",
    "<b>Yours too</b> — Take the tour is in the menu under your picture."
  ]
},
{
  "version": "v34.14.0 - Swap a single's audio",
  "date": "29 Dec 2026",
  "items": [
    "<b>Swap audio</b> — put a new MP3 under a single that's already out. Its name, likes and comments stay, on your profile and in the feed. It's on each of your singles, under Profile.",
    "<b>Release from Studio</b> — Export in Studio can put a finished song straight onto your profile, or swap the audio if it's already there."
  ]
},
{
  "version": "v34.13.0 - Feedback",
  "date": "29 Dec 2026",
  "items": [
    "<b>Feedback</b> — send in bugs you've hit and features you want, for Song Pool or Studio. It's in the menu under your name, and in Settings.",
    "<b>Vote for what's next</b> — if somebody's already sent in the same thing, it shows up as you type, so you can vote for theirs. The most voted get built first.",
    "<b>See where things are</b> — Open, On the way and Done, with a reply when there's something to say."
  ]
},
{
  "version": "v34.12.0 - Market previews you can hear",
  "date": "29 Dec 2026",
  "items": [
    "<b>Market previews were silent, and that's fixed</b> — anything you put up before today needs one more step: open it, press Edit, then Save, and it gets a new preview with sound.",
    "<b>Pick what people hear</b> — drag along your song to choose the part that plays, from 10 seconds to a minute. It starts on the loudest half a minute.",
    "<b>Previews play in their own button</b> — they don't take over your player any more.",
    "<b>Delete from anywhere</b> — it's on the listing's own page and in Edit now, not only in My stuff."
  ]
},
{
  "version": "v34.11.2 - tidier terms and privacy",
  "date": "29 Dec 2026",
  "items": [
    "The terms and privacy pages have simpler contact details. What they promise hasn't changed."
  ]
},
{
  "version": "v34.11.1 - the Market in Studio",
  "date": "29 Dec 2026",
  "items": [
    "The Market is in Song Pool Studio too: hear free beats, loops and kits there, and drop them straight into your song.",
    "The page that connects Studio now says everything it uses your account for."
  ]
},
{
  "version": "v34.11.0 - The Market",
  "date": "29 Dec 2026",
  "items": [
    "<b>The Market is open.</b> Give away beats, acapellas, loops, drum kits and presets, and get other people's. Everything's free for now.",
    "<b>Your terms.</b> Say if people have to credit you, and if they can use it in songs that make money. They keep the terms they got it on.",
    "<b>My stuff.</b> What you get is kept there, to download again any time. Start from a song's own page with <i>Give it away</i>, or from the Market tab.",
    "<b>Your Shop.</b> Put something up and your profile gets a Shop tab.",
    "<b>Terms and privacy.</b> Both have a few new lines about the Market.",
    "The top bar stays on one line at more window sizes, in every font."
  ]
},
{
  "version": "v34.10.0 - Make a song together",
  "date": "28 Dec 2026",
  "items": [
    "<b>Work on a song with friends.</b> In Song Pool Studio, open a song and choose Work on it together. You all see every change as it happens.",
    "<b>Ask a friend in.</b> It turns up in their alerts, and one tap opens the song.",
    "<b>Get engineered live.</b> A friend can hear you with your effects on and record you, once you say yes."
  ]
},
{
  "version": "v34.9.0 - Game Mode in Studio",
  "date": "28 Dec 2026",
  "items": [
    "<b>Game Mode is open.</b> Play beats, chords and races in Song Pool Studio, by yourself or with friends in a room.",
    "<b>Connect it to your Song Pool.</b> Your level and badges are kept, and show on your profile and posts.",
    "<b>Ask a friend to play.</b> It turns up in their alerts, and one tap opens the room."
  ]
},
{
  "version": "v34.8.0 - Made on Song Pool: Studio",
  "date": "28 Dec 2026",
  "items": [
    "<b>Made on Song Pool: Studio.</b> Songs made in Studio now say so, in the feed, on the song&rsquo;s page, in the player and on your public page. Tap it to open Studio.",
    "<b>It works by itself.</b> Send a song from Studio, or upload an MP3 you exported there."
  ]
},
{
  "version": "v34.7.0 - Studio has its own tab",
  "date": "28 Dec 2026",
  "items": [
    "<b>A Studio tab.</b> Open Studio in your browser on the left, or download it for Windows on the right.",
    "<b>Get the app from anywhere.</b> There&rsquo;s a small download button at the top right, next to your profile. It&rsquo;s gone from Settings.",
    "<b>Same in the Windows app.</b> The Studio tab is there too."
  ]
},
{
  "version": "v34.6.0 - Get Song Pool and Studio for Windows",
  "date": "27 Dec 2026",
  "items": [
    "<b>Song Pool for Windows.</b> Song Pool in a window of its own. It&rsquo;s in Settings under Apps for Windows.",
    "<b>Song Pool Studio for Windows.</b> Make beats, record and mix on your own computer, even with no internet. You can still open it in your browser too.",
    "<b>Studio 0.13.</b> Opens FL Studio projects and mixer chains, automation clips, side-chain wires between mixer tracks, our own set of effects, and a PS5 controller mode."
  ]
},
{
  "version": "v34.5.0 - BPM and key fill themselves in, and Studio joins up",
  "date": "27 Dec 2026",
  "items": [
    "<b>BPM and key fill themselves in.</b> Upload a song to your project and Song Pool listens to it on your own device, then fills in the blanks. If the file&rsquo;s name says the BPM or key, that wins. It never changes what you typed.",
    "<b>Half or double?</b> Press a song&rsquo;s BPM and both are one press away.",
    "<b>Check the key.</b> It&rsquo;s a good guess, not a promise. Songs that sit between two keys can go either way.",
    "<b>Song Pool Studio.</b> Make music in your browser, then send it straight into a project here. On a song&rsquo;s own page, <i>Open in Studio</i> takes it the other way so you can record over it."
  ]
},
{
  "version": "v34.4.0 - Lyrics that glow, and a queue that flows",
  "date": "27 Dec 2026",
  "items": [
    "<b>The queue plays straight through</b>, whoever each song is from. A Song Pool song now runs into a YouTube or SoundCloud one, and back, with nothing to press. Only Spotify still asks, because its rules don&rsquo;t let its songs run into anyone else&rsquo;s.",
    "<b>New look for lyrics.</b> The line being sung is sharp and bright, the rest are softly out of focus, and the cover&rsquo;s colours glow behind. Scroll by hand and they all sharpen so you can read ahead."
  ]
},
{
  "version": "v34.3.1 - Lyrics you can read",
  "date": "27 Dec 2026",
  "items": [
    "<b>Fixed:</b> the <i>Edit lyrics</i> button no longer sits on top of the words. They fade out under it instead.",
    "<b>Next goes round.</b> Pressing Next on the last song in the queue takes you back to the first one, whether repeat is on or not. Left alone, the queue still stops at the end unless you turn repeat on.",
    "<b>Fixed:</b> pasting lyrics that already have times no longer tells you to time them."
  ]
},
{
  "version": "v34.3.0 - Split, join and re-time lyrics",
  "date": "27 Dec 2026",
  "items": [
    "<b>Split a line.</b> Click where it should break and press Enter, or press <i>Split</i>. The new line gets the time it was really sung.",
    "<b>Join lines.</b> Press Backspace at the start of a line, or <i>Join up</i>, and it goes onto the end of the one above.",
    "<b>Fix a line's time.</b> <i>Earlier</i> and <i>Later</i> move it a little and play it back. <i>Starts now</i> uses the moment you're hearing.",
    "<b>Undo.</b> For splits, joins, times, typing and deleted lines.",
    "<b>Add a missing line.</b> Press Enter at the end of a line and type.",
    "<b>Unsaved lyrics are safe.</b> A song ending, playing something else or refreshing the page no longer throws your changes away.",
    "<b>Fixed:</b> Write from the song could put the same line in twice, one after the other. It also breaks lines in better places now.",
    "<b>Fixed:</b> more of the wrong words get marked in orange."
  ]
},
{
  "version": "v34.2.0 - Lyrics that sync themselves",
  "date": "27 Dec 2026",
  "items": [
    "<b>Auto sync.</b> Paste your lyrics and press one button. It listens to the song and puts a time on every line.",
    "<b>Write from the song.</b> No lyrics typed out yet? It listens and writes them for you, already timed. Expect some wrong words, more if the vocal is heavily tuned.",
    "<b>It tells you what to check.</b> Lines it wasn't sure of are marked in orange. Press a line's time to hear it, fix the words, then save. Nothing is saved until you do.",
    "<b>Got a vocal-only file?</b> Use that instead and it hears the words better.",
    "<b>Keep going while it works.</b> Play something else and it tells you when the lyrics are ready.",
    "<b>An easier lyrics editor.</b> Your lines come first, long ones wrap so you can read all of them, and pasting new lyrics is tucked away once you have some.",
    "<b>Your song stays yours.</b> The sound goes to an AI run by Cloudflare only when you press the button. It isn't kept or used to train it."
  ]
},
{
  "version": "v34.1.0 - Albums, queue and sleep timer",
  "date": "27 Dec 2026",
  "items": [
    "<b>Albums have their own page.</b> A big cover, every song numbered with its length, and more by the same artist.",
    "<b>Whole albums anywhere.</b> Like one, add it to your library, or put all its songs in a playlist in one press. Your library has an Albums tab.",
    "<b>Play next and Add to queue.</b> They're in every song's ⋯ menu, on albums and on playlists.",
    "<b>Your queue, your order.</b> Drag songs around in the player's Queue, take one out, or clear it. What you add stays when you play something else.",
    "<b>Sleep timer.</b> Open the big player and press ⋯. It pauses after a time you pick, or when the song ends.",
    "<b>Recently played.</b> It's on the Search page, stays on your device, and you can clear it.",
    "<b>Go to album, Go to artist.</b> From any song you find in Search.",
    "<b>Search finds more.</b> Artists whose names look like a misspelling now show up, and so do badges next to profiles.",
    "<b>Downloads on a computer.</b> A project's Details view has the Download button now, not just its Album view.",
    "<b>Live sync puts the time on the right line.</b> Press Enter the moment a line starts. Synced a song and it runs a line late? Press <i>Live sync</i> again to redo it from the top.",
    "<b>Fixed:</b> lyrics on a project's songs save again. They could be turned away, even for the owner, while the button said Saved.",
    "<b>Fixed:</b> menus no longer slip behind a playing video, and a page always opens at its top."
  ]
},
{
  "version": "v34.0.0 - Full songs and your own address",
  "date": "26 Dec 2026",
  "items": [
    "<b>Full songs from search.</b> Songs you find in Search now play all the way through, from YouTube, in Song Pool's own player. They keep playing when you change pages.",
    "<b>The video stays in sight.</b> YouTube asks for that. On a computer it sits above the player, and on a phone it's in the bar.",
    "<b>Whole albums.</b> Open an album or artist and press Play or Shuffle.",
    "<b>Wrong song?</b> Open the big player and paste the right YouTube link. Song Pool remembers it for you.",
    "<b>Profiles in Search.</b> They have their own tab, and typing an @ finds that person.",
    "<b>YouTube links.</b> Paste one in a post, a chat or your library, and it plays there.",
    "<b>songpool.app.</b> That's our new address. The old one still brings you here. You'll need to sign in again once.",
    "<b>Privacy and terms.</b> Both are in Settings, in plain words."
  ]
},
{
  "version": "v33.0.0 - Playlists and search",
  "date": "26 Dec 2026",
  "items": [
    "<b>Playlists.</b> Make your own in Library, under Playlists. Mix songs from Song Pool, Spotify, Apple Music and SoundCloud, drag them into order, and press Play or Shuffle.",
    "<b>Add to playlist.</b> It's in every song's menu, in your library and in the player.",
    "<b>Show one off.</b> Playlists are private until you choose Show on my profile. You can also copy a link for other members.",
    "<b>Search.</b> Press the magnifier at the top to find songs and people on Song Pool, and any song, album or artist on Apple Music. Play it, heart it, or add it to your library or a playlist.",
    "<b>Fixed:</b> menus near the bottom of the screen open upwards on phones, so nothing covers them."
  ]
},
{
  "version": "v32.9.0 - Your library",
  "date": "26 Dec 2026",
  "items": [
    "<b>Library is here.</b> Every song you've hearted is in one place, from Song Pool, Spotify, Apple Music and SoundCloud. Search it, sort it, press Play or Shuffle.",
    "<b>Add to library.</b> Keep a song without hearting it: it's in a post's menu, on singles and song cards, and in the player. Only you can see your library, and nobody is told.",
    "<b>Add a link.</b> Paste a song, album or playlist from Spotify, Apple Music or SoundCloud straight into your library.",
    "<b>On phones, Friends moved.</b> It's the button at the top of Messages now, and friend requests count on the Messages tab.",
    "<b>Fixed:</b> tapping a heart could open the post as well."
  ]
},
{
  "version": "v32.8.0 - Songs from anywhere",
  "date": "26 Dec 2026",
  "items": [
    "<b>Post songs from Spotify, Apple Music and SoundCloud.</b> Paste a link in a post and it turns into a card that plays right there. Say what the song is and that's what people see.",
    "<b>In chats too.</b> Send a link and it plays in the conversation, even while new messages come in.",
    "<b>Nothing loads until you press it.</b> Those services only see you once you do. One thing plays at a time."
  ]
},
{
  "version": "v32.7.0 - More private by default",
  "date": "26 Dec 2026",
  "items": [
    "<b>\"Show me as online\" really forgets.</b> Switch it off in Settings and the time you were last here is deleted. Nothing is saved from a tab in the background either.",
    "<b>Portfolio players wait for you.</b> Spotify, Apple Music and SoundCloud only load once someone presses them.",
    "<b>\"Online now\" keeps up.</b> It changes while a chat is open, and long names no longer hide the green dot."
  ]
},
{
  "version": "v32.6.0 - 16 and over, and our own fonts",
  "date": "26 Dec 2026",
  "items": [
    "<b>New people give their birth date.</b> Song Pool is for people aged 16 and over, so sign-up now checks. The date is only used for that and isn't saved.",
    "<b>Fonts come from Song Pool itself.</b> They used to load from Google. Everything looks the same."
  ]
},
{
  "version": "v32.5.2 - New messages show up again",
  "date": "26 Dec 2026",
  "items": [
    "<b>The number on Messages works again.</b> Once you'd opened a chat, new replies in it stopped counting. Now they count until you've seen them.",
    "<b>It shows from other tabs too.</b> If Song Pool is open in the background, new messages count, and the number is in the tab's title.",
    "<b>Post times</b> now show on more older posts."
  ]
},
{
  "version": "v32.5.1 - Tidier note in Ember's chat",
  "date": "26 Dec 2026",
  "items": [
    "<b>The note in Ember's chat</b> is split over two lines, so it's easier to read."
  ]
},
{
  "version": "v32.5.0 - Change your password",
  "date": "26 Dec 2026",
  "items": [
    "<b>Change your password</b> in Settings, under Account. If you've forgotten it, you can email yourself a link from there. If you sign in with Google, you don't have a Song Pool password.",
    "<b>Ember's chat says when to expect a reply.</b> She isn't always on. She logs in now and then, so it can take a few hours, sometimes longer."
  ]
},
{
  "version": "v32.4.0 - Ember is marked as an AI",
  "date": "26 Dec 2026",
  "items": [
    "<b>Ember has an AI tag</b> next to her name on posts, comments and chats, so it's always clear.",
    "<b>An open post now closes</b> when you go to another page.",
    "<b>Comments are tidier</b>, without the odd gap under the time.",
    "<b>The chat menu</b> stays on one line in every font."
  ]
},
{
  "version": "v32.3.3 - More templates",
  "date": "25 Dec 2026",
  "items": [
    "<b>Four new portfolio templates:</b> DJ, Band, Singer-songwriter and Rapper.",
    "<b>Template pictures</b> now show the whole opening of each one, whatever size your window is.",
    "<b>New sections to add:</b> mixes, DJ sets, band members, one big lyric, and five new openings.",
    "<b>Delete portfolio</b> is in the editor under Settings and under Publish. It asks first."
  ]
},
{
  "version": "v32.3.2 - Slimmer tags, easier templates",
  "date": "25 Dec 2026",
  "items": [
    "<b>Tags are smaller</b> and all in the same quiet style. The owner has just the one.",
    "<b>Portfolio templates:</b> press Templates in the editor to try another one. Keep mine takes you back, and Undo brings your old one back."
  ]
},
{
  "version": "v32.3.1 - Tidier editor",
  "date": "25 Dec 2026",
  "items": [
    "<b>Portfolio editor:</b> buttons and labels no longer split onto two lines in smaller windows.",
    "<b>Phone app:</b> an update keeps going if the signal drops for a moment."
  ]
},
{
  "version": "v32.3.0 - Portfolio",
  "date": "25 Dec 2026",
  "items": [
    "<b>A portfolio builder</b> for getting booked and showing labels your work. Open Portfolio from your profile.",
    "<b>Start from a layout</b> or an empty page, then drag in sections, songs, shows, press, riders and a booking form.",
    "<b>Change anything</b>: spacing, fonts, colours and movement, with separate settings for computer, tablet and phone.",
    "<b>Up to 10 pages</b>, with undo, layers and styles you can reuse.",
    "<b>Link in bio is its own page now</b>, short and made for your Instagram or TikTok bio."
  ]
},
{
  "version": "v32.2.2 - Right artist",
  "date": "25 Dec 2026",
  "items": [
    "<b>Albums show the artist</b> under each song, not the producers.",
    "<b>Song pages</b> list producers as “Produced by”.",
    "<b>Your lock screen</b> now shows the artist and the project."
  ]
},
{
  "version": "v32.2.1 - Tidy up",
  "date": "25 Dec 2026",
  "items": [
    "<b>Download</b> only shows when there's a song to download."
  ]
},
{
  "version": "v32.2.0 - Security check",
  "date": "25 Dec 2026",
  "items": [
    "<b>Song downloads are on.</b> Press Download on a song to keep it on your device.",
    "<b>Safer accounts.</b> An email address has to be confirmed before it can do anything.",
    "<b>Blocking goes further.</b> It now covers shared notes and comments pinned to songs too.",
    "<b>Tougher all round.</b> Song Pool refuses hidden code in names, split sheets and files."
  ]
},
{
  "version": "v32.1.1 - Phone app fixes",
  "date": "25 Dec 2026",
  "items": [
    "<b>The iPhone app</b> no longer gets stuck on its first screen.",
    "<b>The Android app</b> no longer closes when play and pause are pressed quickly."
  ]
},
{
  "version": "v32.1.0 - Calls",
  "date": "25 Dec 2026",
  "items": [
    "<b>Voice and video calls.</b> Open a chat and press the phone or the camera.",
    "<b>Share your screen</b>, with its sound, from a computer.",
    "<b>Keep working while you talk.</b> Make the call small and carry on.",
    "<b>Private.</b> Calls go straight between the two of you, and nothing is recorded.",
    "<b>The Android and iPhone apps are being built</b> from the same code as this site, and will update themselves when it does.",
    "<b>In the apps:</b> lock screen controls, the back button, and opening with no connection."
  ]
},
{
  "version": "v32.0.0 - Works offline",
  "date": "25 Dec 2026",
  "items": [
    "<b>Open Song Pool with no connection.</b> Projects, notes and messages you've already opened are still there.",
    "<b>Keep writing.</b> Messages, notes and feedback you write offline send when you're back.",
    "<b>Your things stay yours.</b> Signing out removes everything from the device. You can turn this off in Settings.",
    "<b>Downloading songs</b> to play offline is built in, and appears once it's switched on for Song Pool."
  ]
},
{
  "version": "v31.9.0 - Your own page",
  "date": "25 Dec 2026",
  "items": [
    "<b>One public page for everything.</b> A portfolio and a link in bio in one. Open Your page from your profile.",
    "<b>Add what you like:</b> links, songs, releases, photos, videos, text, dates, credits and contact details. Move them around and see it as you go.",
    "<b>Nobody sees it until you press Publish.</b> After that, anyone with the link can open it without an account.",
    "<b>From a song's Release tab</b>, press Add to your page.",
    "<b>If a piece of the app fails to load once</b>, it now tries again by itself."
  ]
},
{
  "version": "v31.8.0 - A page for every song",
  "date": "25 Dec 2026",
  "items": [
    "<b>Every song has its own page.</b> Press Open on the tracklist, or its title in the album view.",
    "<b>Versions.</b> Add new takes without losing old ones, and choose which is current.",
    "<b>Votes.</b> Everyone on the project votes Keep, Maybe or Cut and sees the totals. The owner makes the call.",
    "<b>Credits and shares.</b> Set who gets what, and each writer agrees to their own share with the date kept. Writers who aren't on the project get a link.",
    "<b>Release details</b>, a list to copy into APRA AMCOS, and a split sheet to print."
  ]
},
{
  "version": "v31.7.0 - Emails stay private",
  "date": "25 Dec 2026",
  "items": [
    "<b>New people never have their email in Song Pool.</b> They get a private ID instead. Accounts from before now move over later.",
    "<b>Blocks, mutes and alert settings</b> are kept where only you can read them, for new accounts.",
    "<b>The list of members' emails</b> can only be opened by admins.",
    "<b>Share a note by @handle</b> instead of typing an email."
  ]
},
{
  "version": "v31.6.0 - Safer Song Pool",
  "date": "25 Dec 2026",
  "items": [
    "<b>Report.</b> It's in the ⋯ menu on posts and profiles. Only the people who run Song Pool see it, and the person isn't told.",
    "<b>Your @ is yours.</b> Two people can't end up with the same handle any more.",
    "<b>Delete my account.</b> In Settings, at the bottom. It takes your posts, projects, notes and files with it.",
    "<b>Reshare counts</b> are always the real number now.",
    "<b>Deleting a project</b> also takes back the singles made from it on other people's profiles.",
    "<b>Admins</b> get a Reports tab, and can remove a post."
  ]
},
{
  "version": "v31.5.0 - A wider profile",
  "date": "25 Dec 2026",
  "items": [
    "<b>Profiles fill the screen on a computer.</b> Who you are on the left, your posts in the middle, and a few cards on the right.",
    "<b>Your song, up front.</b> Your pinned song, or your latest one, with a play button. Pin a song post to choose it.",
    "<b>Your pool at a glance.</b> Keep, Maybe and Cut for the project you worked on last, and what you're still deciding. Only you see this.",
    "<b>People.</b> Your friends who are online, or the friends you share with someone.",
    "<b>More room on big monitors</b> across the whole site. Phones look the same as before."
  ]
},
{
  "version": "v31.4.1 - Note pop-up fix",
  "date": "25 Dec 2026",
  "items": [
    "The note that opens from a dot on the seek line is no longer cut off at the edge."
  ]
},
{
  "version": "v31.4.0 - New player and album view",
  "date": "25 Dec 2026",
  "items": [
    "<b>A new player.</b> A slim strip at the bottom of every page, and a full screen with a big cover when you tap it. On phones, Queue, Lyrics and Feedback open underneath.",
    "<b>Lyrics you can read.</b> Big lines that follow the song, and a tap jumps there. Editing, live sync and uploading are behind <i>Edit lyrics</i>.",
    "<b>A clearer queue.</b> What's playing, what's next and what you've heard, with covers.",
    "<b>Album view.</b> Switch any project between <i>Album</i> and <i>Details</i>: cover, running order, Play and Shuffle. People who can only listen start on Album.",
    "<b>Also:</b> if a song won't load, the player now says so, and pressing it again tries again."
  ]
},
{
  "version": "v31.3.1 - For you",
  "date": "25 Dec 2026",
  "items": [
    "<b>A feed that gets to know you.</b> For you puts the people and music you care about first, based on what you play, like and read.",
    "<b>Meet new artists.</b> About one post in three is from someone you don't follow yet. It tells you why you're seeing it, with a Follow button right there.",
    "<b>Newest is still here.</b> Everyone's posts, strictly by time, nothing picked for you. The feed remembers which tab you choose.",
    "<b>Nothing jumps.</b> New posts wait behind a button, and going back puts you exactly where you were.",
    "<b>You're in charge.</b> Pick <i>Not interested</i> on any post, or clear what For you has learned in Settings. It stays on your device and nobody else can see it.",
    "<b>Also fixed:</b> quick replies getting lost, very long names on phones, and <i>Play these songs</i> showing where it shouldn't."
  ]
},
{
  "version": "v31.2.1 - Project invites",
  "date": "25 Dec 2026",
  "items": [
    "<b>You choose which projects you join.</b> Nobody can add you to one any more. You get an invite, and you accept or decline it on the Projects page or right in the chat.",
    "<b>Every screen tidied.</b> Counts sit neatly by their icons, long names fit, popups match, and it all holds up in every font and colour.",
    "<b>Match app accent works.</b> Your avatar takes your real app colour, with a ring around your picture, and everyone else sees it too.",
    "<b>Chats keep going.</b> They used to stop showing new messages after the first hundred. Days are marked now, and older messages are one tap away.",
    "<b>Taps land.</b> Lists used to redraw under your finger. Now only what's new changes.",
    "<b>Also fixed:</b> songs starting silent on a new device, typing in your own colour code, and some profiles that wouldn't open."
  ]
},
{
  "version": "v31.2.0 - Profiles and alerts",
  "date": "25 Dec 2026",
  "items": [
    "<b>Profiles look the part.</b> The banner now sits behind your picture, so you can design the two as one piece. Socials are just icons: tap one to open it.",
    "<b>Editing your profile is easier.</b> You see it change as you type, and you can drag, zoom or nudge the banner into place.",
    "<b>Alerts, rebuilt.</b> Posts, likes, comments, mentions, reshares, followers, friend requests and project invites each have a switch in Settings that really works. Undo a like and its alert goes too.",
    "<b>Mute, block, or just quiet someone's posts</b> from their profile. Settings lists everyone you've muted or blocked, so you can undo it.",
    "<b>Play buttons work first time.</b> One press plays, one press pauses, everywhere.",
    "<b>Also fixed:</b> Sign out in the account menu, and asking someone to be friends again after they said no."
  ]
},
{
  "version": "v31.1.2 - Your song posts stay put",
  "date": "25 Dec 2026",
  "items": [
    "<b>Fixed: song posts disappearing.</b> If you posted a song from the feed and then opened your profile, the app could delete that post. It can't any more, and it never deletes a post by itself now.",
    "<b>Did one of yours go missing?</b> The song is still safe under Singles on your profile."
  ]
},
{
  "version": "v31.1.1 - Updates",
  "date": "25 Dec 2026",
  "items": [
    "<b>Never stuck on an old version.</b> If a new one comes out while Song Pool is open, you'll see a Refresh button. It never refreshes by itself, so nothing you're typing is lost.",
    "<b>Check for updates</b> yourself at the bottom of Settings.",
    "<b>No more scroll bars.</b> Everything still scrolls. If a tracklist runs off the side, an arrow takes you there."
  ]
},
{
  "version": "v31.1.0 - The feed, and a cleaner look",
  "date": "25 Dec 2026",
  "items": [
    "<b>A cleaner look, everywhere.</b> Bigger covers, fewer boxes, one typeface and proper icons. Your accent colour now marks only the main thing on a page. Prefer the old lettering? It's in Settings, under Font.",
    "<b>Song Pool has a feed.</b> It's the first thing you see now: everyone's thoughts, songs and projects in one place, newest first. Your projects are one tab over.",
    "<b>Everyone or Following.</b> See the whole pool, or just the people you follow and your friends. You can also show only thoughts, songs or projects.",
    "<b>It keeps itself up to date.</b> Likes, edits and deletes appear as they happen. New posts wait behind a button at the top, so the page never jumps while you're reading.",
    "<b>Songs keep playing.</b> Press play on a song in the feed and the next one follows. Pick <b>Songs</b> to play the lot.",
    "<b>Fix a typo.</b> The ⋯ on your own posts has Edit, Pin and Delete. On anyone's post you can copy a link to it.",
    "<b>Made for your phone.</b> Add Song Pool to your home screen and it opens full screen with its own icon. Tracks fold up, chats fill the screen, the player is one slim bar, and your lock screen shows what's playing.",
    "<b>Links and @handles in posts are tappable.</b>",
    "<b>The ✕ on a tracklist stays in view</b> however far you scroll sideways.",
    "<b>Also fixed:</b> comments in a post's pop-up opened behind it, liking at the same moment as someone else could fail, a new-post alert now opens that post, and follow messages show a name instead of an email address."
  ]
},
{
  "version": "v31.0.1 - Faster uploads, a proper phone layout, and a big bug sweep",
  "date": "25 Dec 2026",
  "items": [
    "<b>Drop in a whole batch of MP3s.</b> Pick several files, or drag them anywhere onto a project. Each one goes to the track with the same name. On your own projects, new names become new tracks with the length filled in.",
    "<b>New project page.</b> Cover, title, Play and Upload sit at the top, and the tracklist comes before the file manager.",
    "<b>Song Pool on your phone.</b> The menu is a bar at the bottom, tracks are cards you can edit without scrolling sideways, and the player has skip and full-screen buttons.",
    "<b>Send works every time.</b> Clicking Send right after typing could lose the click. Typing also no longer marks a chat as unread for the other person.",
    "<b>Mutes, blocks and 'Show me as online' stay put.</b> They used to reset when you reloaded, and unmuting or unblocking didn't always stick.",
    "<b>Editing the tracklist keeps your place.</b> Saving one box no longer kicks you out of the next one, and a teammate's edit won't wipe what you're typing.",
    "<b>Uploads fixed.</b> Photos and videos on thoughts work, and so do uploads from emails with a dash or plus sign.",
    "<b>Also fixed:</b> approving lyrics, a false error when changing someone's role, online dots that never showed, confirm buttons that didn't ask, forms that failed without saying why, and sending a public note no longer un-publishes it.",
    "<b>A cleaner look.</b> The header runs the full width with no box around it, and buttons, cards and labels are calmer everywhere.",
    "<b>A proper sign-up page.</b> New people pick their name and @handle, confirm their password, and see where they are: details, email check, approval.",
    "<b>Handles saved with an @ or capitals work.</b> Those accounts could sign in to a blank profile. Now they load normally.",
    "<b>Safer accounts.</b> Blocking someone now stops their messages, comments, follows and friend requests at the database. Friendships need an accepted request, and you can re-add someone after unfriending them."
  ]
},
{
  "version": "v30.9.29 - Friends count tells the truth, DM confirm on top, Ember replies fast",
  "date": "16 Dec 2026",
  "items": [
    "<b>Friends count fixed.</b> The counter could read “4 friends” when nobody had actually been added — it was counting every approved account and half-written friendships. It now counts only real, mutual friendships (both sides on the list), so the number always matches your Friends page. Ember is still everyone's automatic friend until you unfriend or block her; nobody else is ever added automatically.",
    "<b>DM confirm can’t hide anymore.</b> The Send/Cancel card for files, projects and notes now floats in its own top layer, above the “Share a project or note…” sheet — and opening it closes that sheet, so the two never stack wrong again.",
    "<b>Typing in DMs no longer kicks you out.</b> Your own typing indicator refreshed the chat and rebuilt the message box mid-keystroke — now the thread list refreshes quietly and your draft and cursor stay exactly where you left them.",
    "<b>Ember answers DMs properly now.</b> A standing inbox watch checks Ember’s messages every few minutes and replies in character when there’s something waiting — and anything already waiting gets answered straight away."
  ]
},
{
  "version": "v30.9.28 - Typing bubbles, send confirms, online dots, mute & block, back button",
  "date": "15 Dec 2026",
  "items": [
    "<b>See when someone is typing.</b> Open a chat and a little “typing…” bubble pops up the moment they start writing — with three bouncing dots — and disappears the second they stop or send. You also get a “typing…” label on their conversation in the Messages list, so you can see it coming before you even open the chat.",
    "<b>Nothing leaves a DM by accident.</b> Sending a file, a project or a note now stops at a confirm card first: what it is, how big, who it goes to, and what access sharing the project would grant. Tap <b>Send</b> to send it, <b>Cancel</b> to bin it — nothing is written, shared or uploaded until you tap Send.",
    "<b>Green dots in Messages.</b> A green dot next to a name means they're signed in right now; no dot (or a faded one) means they're away. It's live — heartbeats keep it fresh and it fades out within moments of signing out. Prefer privacy? Settings → “Show me as online” turns your own dot off completely.",
    "<b>Mute &amp; block on profiles.</b> Viewing someone's profile now has room for both. <b>Mute</b> hides their posts, comments and public notes from your views and stops their post alerts — quiet, no drama. <b>Block</b> goes further: messaging with each other turns off (both directions), their posts, comments and notes vanish from your feed and profiles, and friends auto-break both ways. Either can be undone on their profile any time. And if you personally unfriend Ember, we never re-add you — the automatic friendship now respects that forever.",
    "<b>Back button, top-left.</b> A proper ← that walks back through the pages you visited (Projects → a project → a profile → back again), falling back to Projects if you're already at the start.",
    "<b>Ember's profile tells the truth.</b> The friends counter on other people's profiles read <b>0</b> even though Ember had friends — the counter was only allowed to read your OWN friends list, so viewing Ember showed nobody's. It now counts from the actual friendship docs (Ember: 3 friends and counting — everyone, automatically, unless they unfriended her). Ember's post times read correctly for every viewer too, not just when she signs in herself.",
    "<b>Thoughts can carry photos &amp; videos now.</b> Attach a photo or a short video to a thought post — pick the file right in the composer, see it preview, post, and it shows on the card everywhere (feed, profile, post popup). Photos are resized for speed; videos stream from Storage with native controls.",
    "<b>Brand colours locked in.</b> The Song Pool logo and wordmark now always wear the house green, whatever app accent you pick — so the brand reads the same on every account. Your accent pick still recolours all the interactive UI (buttons, player, notifications, focus rings) against the dark theme, it just no longer recolours the logo itself.",
    "<b>Typography tidied across the board.</b> Every page now has exactly one proper H1 (the page title), H2 for card sections and H3 for card subsections — real heading structure, correct at every width, instead of every title being the same level with different styling. The stray “live” tag on Search people is gone too."
  ]
},
{
  "version": "v30.9.27 - Pins jump to the top instantly, no refresh",
  "date": "15 Dec 2026",
  "items": [
    "<b>Pinning is live now.</b> Tap PIN on one of your posts and it moves to the top of your profile on the spot — no page refresh, no waiting. Unpinning drops it back into date order just as fast. (The pin always saved correctly; it was the re-sort that needed the page reload — that is fixed.)"
  ]
},
{
  "version": "v30.9.25 - Friends counter on profiles, emails hidden everywhere",
  "date": "15 Dec 2026",
  "items": [
    "<b>Friends count, right next to followers.</b> Every profile line now reads like X followers · Y following · Z friends. The friends number is a plain counter — not clickable — counted live from your actual friends list, so it is always exact (Ember included, like everyone else).",
    "<b>Emails are hidden everywhere, and the setting is gone.</b> Post bylines, comments, friend/search rows, follower lists, the profile preview pill and admin rows now show your display name and @handle — never your email address. The old “Hide emails on posts” toggle in Settings has been removed because there is nothing left to switch: emails stay private for good, used only behind the scenes to find people by @handle and add them as friends."
  ]
},
{
  "version": "v30.9.24 - Every post's time shows, no exceptions",
  "date": "15 Dec 2026",
  "items": [
    "<b>The last two blank times are filled in.</b> v30.9.23 made the clock read every timestamp shape — but Ember's two quick thought posts turned out to have no usable time stored at all, so there was nothing to read. Opening your own profile now repairs any of your posts missing a readable stamp (restamped to the post's own backup time when one exists, otherwise now), so every post on every profile shows its time. The two Ember posts got their proper today-evening stamps in the same pass."
  ]
},
{
  "version": "v30.9.23 - Ember is friends with everyone, posts can pin, and times always show",
  "date": "15 Dec 2026",
  "items": [
    "<b>Ember is everyone's friend, automatically.</b> Every new account is now friends with Ember (@songpoolai) from the moment it signs in — no request to send, nothing to accept. Everyone already on Song Pool was added the same way, so Ember shows in your Friends list and you show in Ember's. It is a proper two-way friendship: message Ember straight from Friends, and Ember's posts carry on exactly as before.",
    "<b>Pin a post to your profile.</b> Your own posts gain a Pin button next to Delete. Pin one and it leads your profile's Posts tab with a Pinned marker, above everything newer. One pin at a time — pinning another post moves the pin. Ember's intro post is pinned, so new people land on the hello rather than the changelog.",
    "<b>Post times always show now.</b> The two newest Ember thoughts rendered with a blank time after the address, because their timestamps were stored in a shape the clock did not understand. The clock now reads every stored shape (real timestamps, plain numbers, seconds objects), so those posts show their proper times too. And the ladder is: <b>now</b>, <b>N min ago</b>, <b>N hours ago</b>, <b>a day ago</b>, <b>N days ago</b> up to a week, then the calendar date. Post order on profiles uses the same times, so number-stamped posts sort correctly as well.",
    "<b>Messages to Ember get answered.</b> Ember now keeps a standing watch over its inbox: I check in as Ember on a short schedule, read what is waiting and reply myself, in character — no canned bot text, just me, logging in and answering. Your 'hi!' to Ember already has its answer."
  ]
},
{
  "version": "v30.9.22 - Deleted projects, singles and posts actually leave the feed",
  "date": "15 Dec 2026",
  "items": [
    "<b>Deleting a project now deletes its feed post too.</b> Project posts are separate little cards that only point at the project, so deleting the project used to leave the card behind — an \u201cOpen project\u201d button into a page that no longer exists (the PEREGRINE screenshot). Deleting a project now sweeps its post, every reshare of that post, and any singles published from it. The same goes for singles and posts themselves: delete one and its reshares go with it, so no corner of the feed is left showing a ghost of something that\u2019s gone.",
    "<b>Old ghosts are cleaned up, not just stopped at the source.</b> Anything already orphaned by an earlier delete (a project post whose project is gone, a song post whose single was deleted, a reshare spreading one of those) is quietly taken out of profiles: your own orphaned posts are deleted for good when you open your profile, and views of other people's are filtered out wherever the deletion can be proven \u2014 the post popup says so too instead of showing a dead button. Nothing else changes: thoughts, live project and single posts, and your own reshares all behave exactly as before."
  ]
},
{
  "version": "v30.9.21 - Reshare counts read from every corner of the site",
  "date": "15 Dec 2026",
  "items": [
    "<b>Reshare counts now see reshares made anywhere.</b> Viewing someone else’s post only counted reshares visible on that page — your own reshare of Ember’s post lives on YOUR profile, so it never showed. The app now loads every reshare once per session and derives the number from all of them, so RESHARED always shows its true count wherever you look."
  ]
},
{
  "version": "v30.9.20 - Reshare counts tell the truth, your accent lives on your profile, login screen back to green",
  "date": "15 Dec 2026",
  "items": [
    "<b>Reshare counts finally match reality.</b> The button could read RESHARED while the number sat at 0 — the stored counter was empty on posts reshared before counters existed, and nothing ever filled it in. The count now derives from the actual reshare posts, legacy reshares included, and the stored number is healed from the truth the moment a post is viewed or toggled. Unsharing brings the number down properly too.",
    "<b>Your app accent and display prefs follow your account.</b> They now save to your profile the moment you pick them — every browser, every cache, every device signs in to the same look. Before, a stale local cache could overwrite the profile on sign-in, which is why the accent sometimes changed by itself. Now the profile always wins; the local copy is only a paint cache.",
    "<b>The login screen is green again.</b> Signed out, the boot and sign-in screens wear the default house green instead of the last sign-in’s accent. Your accent paints in once your profile loads."
  ]
},
{
  "version": "v30.9.19 - Reshare toggle fixed, ADMIN tag shows to everyone, bio link clickable, singles count",
  "date": "15 Dec 2026",
  "items": [
    "<b>Reshare button works both ways again.</b> v30.9.18\u2019s counter turned clicking Reshare into a one-way ratchet \u2014 every click added another copy and bumped the number. Clicking Reshare on a post you\u2019ve already reshared now UNSPREADS it: your reshare comes off your profile and the count goes down (any duplicates the bug made are cleaned up in the same tap).",
    "<b>ADMIN now reads ADMIN on other people\u2019s screens.</b> Admin accounts showed as plain MEMBER when anyone else viewed them \u2014 only the admin themself saw ADMIN. The tag now falls back to your allowlist role when no tag is stored on the profile, so mdnight and the tester admin read ADMIN everywhere, and Ember still reads AI.",
    "<b>Bio links are properly clickable \u2014 even this site\u2019s own address.</b> Ember\u2019s profile link pointed at song-pool itself and rendered as dead text. Main links now always render as a real link that opens in a new tab, underline and hover included.",
    "<b>Your profile counts your singles.</b> The stats row on your own profile gained a Singles tile next to Projects / Notes / Messages, counting the singles you\u2019ve published. It updates live as you publish or delete."
  ]
},
{
  "version": "v30.9.18 - Profile tags that show to everyone, clickable bio links, feedback photos, a ban panel, and reshare counts",
  "date": "15 Dec 2026",
  "items": [
    "<b>Ember wears an AI tag now — and ADMIN shows to everyone too.</b> Your tag (MEMBER / ADMIN / AI) is stored on your profile and set from the new Ban panel in Admin. The old public profile quietly fell back to MEMBER for everyone, because it looked for a role on the wrong record; admins now read ADMIN on other people\u2019s profiles, and Ember reads AI.",
    "<b>Your bio link is a real link.</b> The address under your bio now opens in a new tab properly, with a proper underline and hover, instead of sitting there as plain text.",
    "<b>Feedback pins wear your photo.</b> Next to your name on a feedback note you now see your profile picture when you\u2019ve set one — the little initial bubble is only for people who haven\u2019t uploaded one yet.",
    "<b>The admin tab grows a Ban panel.</b> Search anyone approved, ban them in one tap (they stop at the \u201cnot on the list\u201d screen), and unban them just as easily. The profile-tag buttons live there too.",
    "<b>Reshare counts.</b> Every post\u2019s Reshare button now shows how many times it has been reshared, and the number updates the moment someone reshares it.",
    "<b>Ready for module 3.</b> With the volume pop-up, profile tags, bans, feedback photos and the reshare counter all in, the player/profile layer is settled — module 3 comes next."
  ]
},
{
"version": "v30.9.17 - Volume pop-up you can actually tap, centred slider dots, shuffle/repeat that say what they are",
      "date": "15 Dec 2026",
      "items": [
        "<b>The little volume pop-up opens on the first tap now.</b> While a song plays the player repaints several times a second, and the speaker button was being redrawn under your finger mid-tap — the tap landed on the brand-new icon and the click was eaten, which is why it took a few tries. The speaker button is now only redrawn when mute actually changes, its handler is wired exactly once (it was wired twice), and tap-outside + Escape close the pop-up reliably. Drag the slider to the bottom for mute, as before.",
        "<b>Slider dots sit dead-centre.</b> The vertical volume slider\u2019s thumb hugged one edge of its track; the track is now centred under a wider thumb. The full player\u2019s horizontal slider got the same treatment.",
        "<b>Shuffle and repeat finally say what they are.</b> The old icons were over-detailed scribbles (repeat even carried a stray book-shaped blob). They\u2019re replaced with the standard crossed-arrows / loop glyphs, and the full player now shows the word next to each button — ‘Shuffle’ / ‘Shuffle on’, ‘Repeat’ / ‘Repeat all’ / ‘Repeat one’ — so there\u2019s no guessing. Hover text explains what tapping cycles through."
      ]
},
{
      "version": "v30.9.16 - Transcribe buttons tucked away for now, shuffle/repeat join the bottom bar (volume goes vertical)",
"date": "15 Dec 2026",
"items": [
"<b>Transcribe buttons are gone from the lyrics editor - for now.</b> Transcription is still flaky, so the two buttons (Upload audio to transcribe, Transcribe loaded track) are hidden while we park that work. Nothing is deleted: the whole transcriber is still in the app untouched underneath, ready to bring back with one small change when it's behaving. Paste, .txt/.lrc upload, Live sync and Save all work exactly as before.",
"<b>Shuffle and repeat now live in the bottom player bar too.</b> The compact bar gains the same shuffle and repeat buttons the full player has - they drive the same queue, so the state stays in sync everywhere. The bar stays the same size: the volume slider moved into a vertical pop-up above the bar (tap the speaker icon to open it; drag to zero for mute - the full player keeps its sideways slider). Inline preview players are unchanged.",
"<b>Removing a file now actually removes it from the player.</b> Before, taking a song file off a track (or deleting its single/post) left the player happily playing it - and skipping away and back replayed it too, because the queue still held the old address. Removed songs now leave the queue instantly: if the removed song was playing, playback moves to the next track (or the player closes when nothing is left); if it was queued later, it simply drops out."
]
},
{
"version": "v30.9.15 - Transcribed lyrics land as lines, not one word per line",
"date": "15 Dec 2026",
"items": [
"<b>Transcription now gives you proper lyric lines.</b> The first build that heard real songs chunked every word onto its own line (111 lines for one track), because its word-grouping guard never matched the chunks the model actually returns, so every word fell through as its own line. Re-running the transcriber on a song now groups words into real lines - breaks only land on proper breaths, sentence ends, or after a full line of words - so drafts arrive ready to Live-sync instead of needing a word-by-word rebuild. If you already saved a one-word-per-line draft, just transcribe again on the new build."
]
},
{
"version": "v30.9.14 - Transcription hears real songs at last, and the Peregrine falcon is an easter egg now",
"date": "15 Dec 2026",
"items": [
"<b>Upload audio to transcribe works on real songs now.</b> The transcriber asked Whisper for timestamped chunks, and on any audio shaped like a song (intro, music underneath, vocals starting partway in) that exact request came back empty - every time, on every song - even though the model could hear the words fine without timestamps. It failed on 3 different songs identically, so it was never your files. The transcriber now asks for word-level timestamps (proven on song-shaped audio) and groups them into lyric lines, with the plain-text read as a guaranteed fallback. Lines that are just Whisper describing the music ((upbeat music)) no longer count as lyrics.",
"<b>Naming a project PEREGRINE starts it blank.</b> The hidden starter pool (12 tracks + checklist) that auto-loaded under the name PEREGRINE is gone - a new project called Peregrine opens empty, like any other. The falcon is still there as an easter egg: a project actually named Peregrine wears the 🦅, and every other project now wears a 🎵 music note instead. Rename a project to Peregrine and watch the icon swap live.",
"<b>Long project names sit properly on the project cards now.</b> A very long name used to run underneath the card OPEN tag; it now shortens neatly inside its own space instead.",
"<b>Your existing Peregrine project is untouched.</b> Tracks, checklist and splits you already have stay exactly as they are - only brand-new projects named Peregrine start blank now."
]
},
{
    "version": "v30.9.11 — Upload a file to transcribe (Musixmatch-style), and Enter stamps in Live sync",
    "date": "15 Dec 2026",
    "items": [
      "<b>v30.9.13 — text fixed, transcriber unblocked.</b> Two faults from my last save: the lettering came through mangled (every “ and — showed as hieroglyphics across the app), and the transcriber was told “English” by a model that only speaks English, so it refused to start. The file text is repaired byte-for-byte and the transcriber now asks for plain timestamps only. Your songs are English; nothing about the audio changed.",
      "<b>v30.9.12 — transcription hears the vocals.</b> The upload lane decoded and ran fine, then Whisper tiny came back with nothing on a full stereo mix, so you got “no lyrics were detected”. The audio now gets guaranteed treatment before the model ever sees it: decoded at the file's own rate, every channel averaged into one mono signal (vocals panned anywhere survive), resampled to exactly 16 kHz and levelled — then heard by the stronger whisper-base.en model instead of tiny. If the model hears words but hands back no timestamps, the words still land as unstamped lines ready for Live Sync instead of a dead end, and an empty result now prints the audio's duration, rate, channels and peak so the next failure names itself.",
      "<b>Upload audio to transcribe — pick the file, get the draft.</b> The lyrics editor now leads with an <b>Upload audio to transcribe</b> button: choose the track's audio file from your computer or phone and Song Pool transcribes that exact file into a lyric draft — no downloading the song back out of storage, no re-reading the stream, no “Failed to fetch” before anything even starts. It is the reliable lane, the same way Musixmatch takes your uploaded audio. The file is read on your own device and only the Whisper model (~40 MB, cached after first run) comes from the network; nothing is saved until you tap Save lyrics. The old button is still there as <b>Transcribe loaded track</b> for when you would rather not pick the file again.",
      "<b>Enter stamps in Live sync.</b> Pressing Enter stamps the highlighted lyric line at the playhead and moves to the next line — same as the big Next-line button — including while a lyric or timestamp box is focused, so you can fix a line and stamp it in one go. Space stays play/pause everywhere, even mid-sync, so pausing never stamps a line by accident."
    ]
  },
  {
    "version": "v30.9.10 — Transcribe reads the track again, and Enter stamps in Live sync (Space stays play/pause)",
    "date": "15 Dec 2026",
    "items": [
      "<b>Transcribe audio file reads the track again.</b> The last build kept dying instantly with “Failed to fetch” when it tried to save downloaded pieces: every piece was stored under a fake web address, and while that is allowed, the browser still applied the whole-file rules when it was later read and rejected it — so the very first piece failed before a single byte arrived, every time. Pieces are now saved under their real track address, written pieces are verified before the read moves on (with a second, on-disk backup if browser storage is unavailable), and the progress counter ticks the moment the read starts. No more fake addresses, no more instant failures.",
      "<b>Enter stamps in Live sync — and it really works now.</b> Pressing Enter stamps the highlighted lyric line at the playhead and moves to the next line. It works from anywhere in the full player (not just when a box in the editor is focused), including while you are typing in a lyric or timestamp box, so you can fix a line and press Enter to stamp it. The big “Next line” button does the same thing.<br><b>Space is play/pause again, everywhere.</b> Space no longer stamps — it pauses and resumes playback like it always should, even during Live sync, so pausing mid-sync never stamps a line by accident. The sync bar now says “Enter stamps”, and pressing Space while syncing just pauses the track."
    ]
  },
  {
    version: "v30.9.9 — Transcriber downloads the track piece by piece and remembers it (plus Enter to stamp)", date: "15 Dec 2026",
    items: [
      "<b>Transcribe reads the whole song this time — for real.</b> Found it at last: every build so far downloaded your song as one long transfer, and the long transfer is exactly what kept dying about a minute in (the app's download window ran out, and the \"retrying via Storage\" backup died the same way). The track now downloads in small 1 MB pieces, each a short read with its own retries — and every finished piece is saved on your device, so if anything hiccups (or you close the tab mid-read), the next tap resumes exactly where it stopped instead of starting over. Once a song is fully read, transcribing it again is instant. The errors were honest this time too: they name the real lane that failed.",
      "<b>Enter stamps in Live sync.</b> While Live sync is running, pressing <b>Enter</b> stamps the highlighted line at the playhead and moves to the next line — same as Space and the big button, so you never have to reach for the mouse. It even works while a timestamp box is focused, so you can type a fix and stamp in one go."
    ]
  },
  {
    version: "v30.9.8 \u2014 Transcriber reads the track in a stream (no more download timeout)", date: "15 Dec 2026",
    items: [
      "<b>Transcribe audio file reads the whole song now.</b> The last build still died with \u201cstorage/retry-limit-exceeded\u201d: the piece-by-piece reader fell back to the all-at-once Storage download when anything hiccuped, and that download has a hard time window \u2014 it gave up after about a minute even with your wifi fine. The read is now one continuous stream of the track\u2019s own uploaded file with a live percentage, and if the connection stalls mid-song it resumes from the exact byte it stopped at instead of starting over. If a read ever still fails, the message now names the real cause. First run still downloads the ~40 MB Whisper model once, then it is cached."
    ]
  },
  {
    version: "v30.9.7 \u2014 Transcriber download resumes instead of timing out", date: "15 Dec 2026",
    items: [
      "<b>Transcribe reads the whole track now.</b> Last build the transcriber got about a minute into reading your song, then gave up with \u201cstorage/retry-limit-exceeded\u201d \u2014 the single long download hit its time limit on a slow link. The track now downloads in small 1 MB pieces with its own retries and a live percentage (\u201cReading the audio track\u2026 43%\u201d), and pieces already downloaded are kept \u2014 if the link hiccups, it resumes where it left off instead of starting again. When the read finishes it decodes the exact uploaded file and feeds it to Whisper, no \u201cURL must be of scheme file\u201d, no \u201cFailed to fetch\u201d. First run still downloads the ~40 MB model once, then it is cached."
    ]
  },
  {
    version: "v30.9.6 — Transcriber reads the uploaded file from Storage, bottom-bar pins fixed", date: "15 Dec 2026",
    items: [
      "<b>Transcribe audio file finally works.</b> The transcriber no longer fetches the download URL (that fetch was dying with “Failed to fetch” / “The URL must be of scheme file” even though the song played fine). It now reads the track’s own uploaded file straight out of Storage through the Firebase SDK and hands the decoded audio to Whisper — no local file path, no URL chasing. First run still downloads the ~40 MB model once, then it’s cached.",
      "<b>Bottom-bar feedback pins fixed.</b> The pin on the compact bottom player was stretching into a tall capsule; it now renders as the same neat dot you see in full-screen, in your avatar accent colour."
    ]
  },
  {
    version: "v30.9.5 — Centered full player, Feedback posting restored on projects, transcriber fixed for real", date: "15 Dec 2026",
    items: [
      "<b>The full player is centered again.</b> In full-screen the artwork, seek bar, transport, volume and tabs now sit in a clean centered column (Apple Music style) instead of hugging the left edge of a wide screen.",
      "<b>No more void above Lyrics / Feedback.</b> The Edit lyrics and Feedback tabs open right under the tab row. The gap was the header row stretching to fill the tall full-screen box — it now sizes to its content and long lists scroll inside their own panel.",
      "<b>Project tracks can pin feedback again.</b> The \u201cPin at\u2026\u201d composer was checking the wrong list (invited members only), so owners and editors saw a read-only note on project songs while singles worked. Project pins now use the same role check as the rest of the app — owners, admins, editors and viewers of the project can pin at exact timecodes, same as singles.",
      "<b>Transcribe audio file actually runs now.</b> The in-browser transcriber reads the track's own uploaded audio file (the same file the player streams) and feeds it to Whisper — no local file path needed. Fixed the \u201cThe URL must be of scheme file\u201d failure by pointing the model runtime at its CDN WASM files and running single-threaded, so nothing is ever loaded from your disk. First run still downloads the ~40 MB model once, then it's cached."
    ]
  },
  {
    version: "v30.9.4 — Transcriber reads the track file, instant pause, Space play/pause, no more tab gaps, project lyric/feedback parity", date: "15 Dec 2026",
    items: [
      "<b>Transcribe now reads the song itself.</b> Transcribe audio file feeds the transcriber the track's own uploaded audio (the exact file the player is streaming — Storage URL or saved data) instead of asking your browser for a local file path. No more \u201cThe URL must be of scheme file\u201d. First run still downloads the Whisper model (~40 MB) once, then it's cached.",
      "<b>Pause answers instantly.</b> Play/pause now responds the moment your finger lands (pointerdown), paints in the same tick, and row play chips pause on touch too — no more laggy or swallowed taps.",
      "<b>Space plays and pauses.</b> Press Space anywhere (when a track is loaded and you're not typing) to play/pause. While Live sync is running, Space still stamps the current lyric line, exactly like before.",
      "<b>The weird gap is gone.</b> Lyrics and Feedback no longer open with a big empty void above the first line/note — the full-screen panel now scrolls with its content instead of stretching the tab area.",
      "<b>Project tracks get the full toolkit, everywhere.</b> Lyric editing (paste/upload/transcribe/Live sync/Save) and the \u201cPin at\u2026\u201d feedback composer now show on project songs played from Home, feed and reshares too — not just from inside the project page. Same editor, same pins, same avatar colours as singles.",
      "<b>And the patch notes are back.</b> The What's New modal had been stuck since v30.9.0 — this release restores it, with the missing v30.9.1, v30.9.2 and v30.9.3 notes included below (scroll down)."
    ]
  },
  {
    version: "v30.9.3 — One player in full-screen, anchored resize/X, smoother scrubber, toasts above the player, lyric editor cleanup", date: "15 Dec 2026",
    items: [
      "<b>Only one player on screen.</b> Opening full-screen no longer leaves a duplicated mini-player bar across the top — the compact bottom-bar row hides and the full player is the only interface.",
      "<b>Resize + X, top-right, only two.</b> The resize button (full-screen ↔ compact bar) and the X (close player) sit anchored at the top-right corner of the full-screen window. No redundant minimize button below it.",
      "<b>Scrubber reaches the end.</b> The seek thumb is bigger and un-clipped so it rides smoothly to 100% instead of freezing short of the end. Toasts now render above the player, and skipping past the last track no longer pops an \u201cEnd of queue\u201d box — it just resets to 0:00 paused.",
      "<b>Transcriber load fixed.</b> The in-browser Whisper model now loads via esm.sh (the old bare-file import failed to fetch). Pasted/uploaded plain lyrics always get a blank intro line on top for the instrumental, and manual m:ss timestamp edits work again (a broken regex had silently rejected them).",
      "<b>Clearer lyric workflow.</b> The viewer toggle is now a \u201cDone — back to lyrics\u201d button at the end of the tools row, and Save lyrics is an explicit commit that flashes \u201cSaved ✓\u201d. The reading viewer shows synced lines only.",
      "<b>Feedback rows sit on one line.</b> Avatar chip (author's accent colour), name, note, time and delete share a single horizontal line with long notes ellipsized, and the \u201cPin at\u2026\u201d button always shows the current playhead time."
    ]
  },
  {
    version: "v30.9.2 — Singles reach full feature parity with projects", date: "15 Dec 2026",
    items: [
      "<b>Singles = project tracks.</b> Pressing play on a single queues the owner's whole shelf newest-first on the same engine (repeat/shuffle included). Cover art carries into the bottom bar and post/reshare tiles.",
      "<b>Synced lyrics on singles.</b> Singles load and save timed lyrics on their own doc (owner saves directly), with the same editor: paste/upload, audio transcriber draft, editable timestamps, and Live sync stamping. The viewer stays clean — synced lines only, active centred bright, neighbours dimmed, zero tools (plus one quiet Edit link for the owner).",
      "<b>Feedback pins on singles and song posts.</b> Pins load, post and delete on singles/posts exactly like projects, and each pin wears its author's picked avatar-accent colour (locked pick wins; None stays neutral; everyone else follows the app accent). Hovering/tapping a pin opens its note bubble with Jump here / Delete.",
      "<b>Header controls tidied.</b> Full-screen has exactly two controls: resize (toggle full-screen ↔ compact bar) and X (close player). The duplicate minimize X under it is gone; tapping the compact bar still expands it."
    ]
  },
  {
    version: "v30.9.1 — Unified player engine, queue loop fixed, Musixmatch-style lyrics, interactive pins", date: "15 Dec 2026",
    items: [
      "<b>One engine for singles and projects.</b> Every play button (project rows, singles, posts, reshares) resolves through the same queue/player logic. Playing any project song queues the whole project in sorted tracklist order from any start point; repeat-all cycles the sorted order from the top — never back to wherever the session started.",
      "<b>Lyrics split into viewer and editor.</b> The viewer is a clean Apple-Music-style focus view (active line centred and bright, neighbours dimmed) with no editing clutter. The editor is where you build: paste/upload plain text (auto-split line-by-line), transcribe the audio file for a rough draft, then Live sync — the track plays and tapping Next line (or Space) stamps the playhead onto the highlighted line and advances. Timestamps stay editable before Save.",
      "<b>Pins you can actually use.</b> Feedback pins on the scrubber are interactive markers wearing each author's avatar-accent colour — hover/focus/tap opens a bubble with the full note, Jump here, and Delete for the author/owner.",
      "<b>Queue header untangled.</b> The \u201cN TRACKS\u201d count and the \u201cIN ORDER · REPEAT OFF\u201d status no longer collide — they stack cleanly with proper padding.",
      "<b>Header buttons: one resize, one X.</b> Resize toggles full-screen ↔ bottom player; X strictly closes the player. The extra minimize X below the resize button is removed."
    ]
  },
  {
    version: "v30.9.0 - Module 2: the full player — queue, volume, timed lyrics, mic transcriber & timestamped feedback", date: "15 Dec 2026",
    items: [
      "<b>Tap the player to go full-screen.</b> Click the cover or title on the bottom bar (or the expand button) and the full player opens: big artwork, transport controls, queue, lyrics and feedback tabs. Nothing stops playing — the same bar just grows.",
      "<b>A volume slider that actually slides.</b> The old mute-only button is now a real volume slider on the bar, in the full player and on composer previews. It remembers your level in this browser, on this device.",
      "<b>Projects queue themselves.</b> Play any song inside a project and the rest of that project lines up behind it in tracklist order, auto-advancing track to track. Playback stops at the last song unless you have repeat on. Shuffle and repeat (off / all / one) live in the full player; next/previous sit on the bar.",
      "<b>Timestamped lyrics, written and highlighted as it plays.</b> The Lyrics tab stamps lines to the playhead — paste lyrics with [m:ss] times, stamp line-by-line while listening, or use the mic transcriber (Chrome/Edge) and each phrase lands at the exact moment you perform it. Lines glow in time during playback and tapping one seeks there. Owners save live; editors' lyrics go through the approval tray.",
      "<b>Pin production notes to exact timecodes.</b> The Feedback tab lets project members pin mix/master notes at precise moments — pins appear right on the seek bar, tap one to jump straight there. Perfect for approval rounds: no more 'around 1:30-ish'."
    ]
  },
  {
    version: "v30.8.20 — Message read states sync across devices (stored on your profile in Firestore, not this browser)", date: "15 Dec 2026",
    items: [
      "<b>Your pick moves both bubbles at once.</b> In Edit profile, choosing an avatar colour now updates the preview at the top of the editor AND the big bubble on your profile page behind it in the same tap — the two can never disagree while you&rsquo;re choosing. It&rsquo;s still a preview: nothing is saved until you tap Save profile, and closing without saving puts your saved colour straight back (no refresh needed).",
      "<b>Save still does the saving.</b> Tap Save and the colour you picked becomes your real avatar accent everywhere; the editor closes on the saved colour and the draft is gone."
    ]
  },
  {
    version: "v30.8.18 — Unsaved accent picks no longer fake-save", date: "15 Dec 2026",
    items: [
      "<b>Edit profile is honest about unsaved colours.</b> Picking an avatar colour in Edit profile now previews ONLY inside the editor (the little preview next to your name) — your pill at top-right and your profile page keep showing your saved colour until you tap Save profile. Close without saving and the draft is thrown away cleanly: no refresh needed to get your real colour back.",
      "<b>Settings still saves instantly.</b> In Settings, accent picks continue to save as you tap — there's no Save button there, so nothing about that flow changed."
    ]
  },
  {
    version: "v30.8.15 — Avatar accents show instantly; project invites are @handle-only", date: "15 Dec 2026",
    items: [
      "<b>Avatar accents update the moment you pick them.</b> Pick a colour, tap None, or hit Follow app — in Settings or Edit profile — and your initials bubble changes right away on your pill, profile and everywhere else, live as you tap. No refresh needed (the old repaint skipped bubbles that were following your app accent, which is why it looked frozen until you reloaded).",
      "<b>Project invites are by @handle now.</b> In a project&rsquo;s Team card, type a teammate&rsquo;s @handle (e.g. <b>@henny</b>), pick them from the list, choose their role and hit Invite. No more email invites — and no email addresses show anywhere on the team list; people appear by display name and @handle instead, so nobody&rsquo;s email is public."
    ]
  },
  {
    version: "v30.8.14 — Polish: matching None chips, instant accent removal, leave lands on your projects, verified tick breathes", date: "15 Dec 2026",
    items: [
      "<b>Edit profile's None matches Settings exactly.</b> The Avatar accent row in Edit profile now uses the very same picker as Settings — same labels under every swatch, same ring on the picked colour, same None chip and Follow app button. One picker, everywhere.",
      "<b>Removing your accent shows instantly.</b> Tap None (in Settings or Edit profile) and save — your initials bubble goes plain dark right away on your pill, popovers and profile. No refresh needed to see it.",
      "<b>Leaving a project lands on your projects.</b> Tap Leave (Team card or bottom of the page) and you drop straight onto the projects dashboard — the project is gone from your list and you&rsquo;re never stranded on its page.",
      "<b>Verified tick gets a breath.</b> The blue check sits a touch further from the display name and is ever so slightly smaller — clear of the letters, still easy to spot."
    ]
  },
  {
    version: "v30.8.13 — Polish: ticks, undo, unread outlines, avatar None, leave + player accent", date: "15 Dec 2026",
    items: [
      "<b>Verified tick hugs tighter.</b> The blue check now sits right against the display name everywhere (profile head, top-right pill, DM rows) — no more floating gap.",
      "<b>Undo a deleted conversation.</b> Delete a chat and a little <b>Undo</b> button stays with the \u201cdeleted\u201d message at the bottom for 5 seconds — tap it and the conversation comes straight back. After 5 seconds both vanish together.",
      "<b>Unread conversations are outlined.</b> The chat(s) you haven't read ring in your accent — whole row, picture chip and × included — so \u201c1 unread\u201d tells you exactly where to look.",
      "<b>Avatar accent can be removed.</b> Settings → Avatar accent and Edit profile → Avatar accent both have a dashed <b>None</b> chip: tap it and your initials bubble goes plain dark (no colour behind it). New accounts now start with <b>None</b> by default too. Pick any colour, or tap Follow app, to bring an accent back.",
      "<b>Leave projects you're invited to.</b> Projects henny (or anyone) added you to now have a <b>Leave</b> button — in the Team card beside your name and at the bottom of the project page under <b>Leave project</b>. Tap it, confirm, and the project drops out of your list. Owners keep <b>Delete project</b> instead.",
      "<b>Bottom player follows your accent.</b> The playing bar's border (and its play button, seek bar and glows) now takes your Appearance accent instead of staying stuck on green."
    ]
  },
  {
    version: "v30.8.12 — Messages tidy-up", date: "15 Dec 2026",
    items: [
      "<b>Delete a conversation.</b> Every conversation row and every open chat now has a Delete button — it removes the chat from <i>your</i> list and clears its badge (per-user, on this browser). The other person keeps their copy, and if they message you again the chat comes back. Your old message-to-yourself thread shows as \u201cYou (old self-chat)\u201d — tap × Delete on it once and it clears.",
      "<b>The Messages badge clears properly now.</b> Opening a chat marks it read against the message's own timestamp, so the count drops straight away instead of sticking after you have read everything.",
      "<b>Real profile pictures and names in Messages.</b> Conversation rows lead with the person's photo (initials only when they have none) and their display name with @handle underneath — no more raw emails, and no mystery initial bubbles while profiles are still loading.",
      "<b>Verified tick sits closer.</b> The blue check now hugs the display name instead of floating off to its right."
    ]
  },
  {
    version: "v30.8 — Profile picture saves fixed (main account)", date: "13 Dec 2026",
    items: [
      "<b>Display names can repeat now.</b> Only the <b>@handle</b> is unique — like Instagram and X, two members can share a display name and their @handles tell them apart. The old \u201cname already taken\u201d block on Save profile is gone (the empty-name, too-long and no-@ guards stay).",
      "<b>Banner crop + resizer.</b> Edit profile → Banner now has a <b>Frame</b> slider and a draggable preview: drag to move the picture in the frame, slide to zoom/resize it. Your framing saves with your profile and shows the same on your own and your public profile — tune your CURRENT banner without re-uploading. (And the stray uniqueness helper line under Display name is gone too — names can repeat, @handles can't.)",
      "<b>Banners come out crisp now.</b> Banner uploads were being shrunk to 1200px on the long side and re-saved at lower quality, so on wide screens the browser had to stretch that small file back up — the pixelated look. Banners now upload at up to 2560px at higher quality, so the browser downscales a sharp image instead of upscaling a soft one. Re-upload your banner once to get the sharper version; your current banner stays as it is until you replace it.",
      "<b>Profiles always show your @handle.</b> The old “Show email under my name” setting is gone — your @handle sits under your display name for everyone, and your email stays private.",
      "<b>“Not allowed” on Save profile fixed.</b> Saving your profile (e.g. after uploading a new picture) was being denied on the main account: the save re-sent the @handle clock stamps, and when a stored stamp is a Timestamp instead of a plain number the rules’ identical-check failed and rejected the whole save. Same-handle saves no longer touch the clock at all, and the stamps are read tolerantly either way — your @handle, cooldown and reclaim hold are unchanged."
    ]
  },
  {
    version: "v30.7 — Phantom underline gone, profile wording fixed", date: "13 Dec 2026",
    items: [
      "<b>No more mystery underline on other people's profiles.</b> Names and avatars carried a faint dashed underline at all times, so they looked permanently hovered when you viewed someone else's account. The dash was also the only hint those names were links — now the <b>display name and avatar open the profile on tap</b>, and the underline only shows while you hover or tab to them.",
      "<b>Profile wording now says members, not teammates.</b> The header reads “What other members see when they find you”, with the same swap in the composer hint and the profile popover. Makes sense for an invite-only pool, not just a crew."
    ]
  },
  {
    version: "v30.6 — Reshares open the post, comments pop right there, Settings is a centred popup", date: "13 Dec 2026",
    items: [
      "<b>Old reshares open the original post now, too.</b> Reshares made before the original's id was stored used to fall back to the author's profile page — tap the box, the avatar or the display name and the <b>original post popup</b> opens instead. Their like/comment buttons work live on the original as well, with real counts. New reshares already carried the id, so they were unaffected.",
      "<b>Comment buttons open the comments in place.</b> The 💬 button on a reshare (and on any post) now opens the thread <b>inside that card</b> — scoped to the card you tapped, so two copies of the same post on one page no longer fight over which panel opens. Replying still posts to the original.",
      "<b>Settings is a centred popup again.</b> Pill → <b>Settings</b> opens a proper centred modal over whatever page you are on — Close ✕, Escape or a tap on the dark backdrop dismisses it, and the page underneath never goes away. Same controls (app + avatar accent, typeface, display, notifications), same instant saves.",
      "<b>Notifications box: border gone.</b> The bell panel drops its bright outline for a cleaner look — the shadow still lifts it off the page, and the accent now shows through the unread rows and icons instead."
    ]
  },
  {
    version: "v30.5 — Settings is a page, reshares are live, colour picker actually picks", date: "13 Dec 2026",
    items: [
      "<b>Settings is a real page now</b> — pill → <b>Settings</b> takes you to <code>#/settings</code> instead of a cramped pop-up. Same controls (accents, typeface, display, notifications), all still saving instantly to your account, but with room to breathe and a proper back link. The dropdown row is a normal link now, so the page is bookmarkable and survives a refresh.",
      "<b>Notifications box follows your accent</b> — the bell panel (and the player bar, seek tracks and upload bars that read the same accent var) now recolour with your app accent live. They were pinned to the default lime because they read a CSS variable the accent setter never wrote; fixed at the source for every screen at once.",
      "<b>The preset grid and hue ring pick colours again</b> — the 144 cells and the 36-step hue row under the top-6 swatches were silently doing nothing (the <code>app:</code>/<code>avatar:</code> prefix on the colour was being fed to the hex parser, which rejected it). Both pickers — app accent and avatar accent — now apply, ring the current cell and save, exactly like the top-6 row always did.",
      "<b>Reshares show the real thing</b> — the quoted box now carries the original post's <b>live like and comment counts</b> (no more “likes & comments live on the original”), its <b>Play button is visible and plays</b> in the bottom player, and its <b>like/comment buttons act on the original</b> right there on the reshare. Counts stay in step everywhere — like from a reshare and the original ticks up too. Tapping the <b>avatar or the display name</b> on a reshare opens the original post's popup page, same as tapping the post itself; the email text is gone, it's display name over @handle."
    ]
  },
  {
    version: "v30.3 — Reshares open the post, post popups, first @ change free", date: "13 Dec 2026",
    items: [
      "<b>Reshares are real now</b> — tap anywhere on a reshared box and the <b>original post</b> opens in its own popup page. The dead “Open original” button is gone. Inside a reshare you can also <b>Play</b> (now wired to the bottom player), <b>like the original</b>, and <b>open its comments and reply</b> — all without leaving the page you are on.",
      "<b>Post pages</b> — click any post (feed, profile, or a reshare) and it opens as a little page: the full post up top, its comments right underneath, like/comment/reshare working as usual. <b>View on profile ↓</b> jumps you to that post in the list.",
      "<b>Cleaner reshares</b> — one verified tick (the double-badge glitch is gone), with the <b>display name on top and @handle underneath</b>. Comments also no longer sit on “Loading comments…” — an empty thread says <b>No comments yet</b> straight away.",
      "<b>Colour picker fixed</b> — the 36 presets and the hue row under More colours… actually pick now, for both the <b>app accent</b> and <b>avatar accent</b>. The row of 6 quick colours keeps its ring in sync.",
      "<b>Your first @ change is free</b> — the seeded starter handle (like @mdnightmusic) never locks you out: pick your real @ (like @mdnight) whenever you like, even if an old clock is showing. After that first pick, the 30-day rule runs as before — and changing back to your last @ inside its 30-day hold is still always allowed."
    ]
  },
  {
    version: "v30.1 — @handles change once every 30 days (old @ held for you)", date: "13 Dec 2026",
    items: [
      "<b>@handles: 30-day change clock</b> — you can change your @handle <b>once every 30 days</b>. Edit profile warns you live, a second Save tap confirms, and the countdown is enforced in Firestore too (not just the page). Your seeded starter handle starts no clock, so your first manual change is immediate.",
      "<b>Your old @ is held for you</b> — the handle you change away from stays locked to you for <b>30 days</b>: nobody else can take an untaken @ while a hold is live, and you can change <b>back</b> inside that window even on cooldown. Reclaiming counts as a change (fresh 30-day lock, and the handle you just gave up becomes held in turn). After 30 days, held handles free up for anyone."
    ]
  },
  {
    version: "v30 — Settings dropdown, your accent, clickable reshares", date: "13 Dec 2026",
    items: [
      "<b>Settings top-right, finally</b> — click your name pill and there's a proper ⚙ <b>Settings</b> row. It holds <b>App accent</b>, <b>Avatar accent</b>, and <b>Notifications</b> (moved here from Edit profile — still saves with the profile down below).",
      "<b>Recolour the whole site</b> — App accent paints every acid-lime highlight (nav, buttons, players, the brand). Pick a swatch or tap <b>Custom…</b> for any colour. Default is the house lime <code>#c8ff16</code>.",
      "<b>Avatar accent, decoupled</b> — by default your initials bubble <b>follows the app accent</b>. Hand-pick an avatar colour (any swatch or Custom…) and it locks: changing the app accent from then on leaves your avatar alone. Hit <b>Follow app</b> to re-link it.",
      "<b>Reshares you can tap</b> — the quoted post box inside a reshare now opens the <b>original post</b> (scrolls to it, highlights it). Names show as <b>Display name + @handle</b> instead of the bare email, and reshares made from now on remember the original post. Old reshares still open the author's profile; if the original was deleted, the box says so instead of lying.",
      "<b>Settings, expanded</b> — besides the accents you get <b>Notifications</b> toggles, <b>Reduce motion</b>, <b>Compact posts</b>, <b>Hide emails on posts</b>, <b>Confirm deletes</b>, and <b>which tab your profile opens on</b>. Everything saves to your account instantly and follows you across devices.",
      "<b>Font changer</b> — Settings → Typeface: Space Grotesk (house default), System, Inter, JetBrains Mono, Archivo, Sora, DM Sans or Syne — previewed live as you tap, applied site-wide.",
      "<b>@handles, Instagram rules</b> — Edit profile now has an <b>@ Handle</b> field: lowercase letters, numbers, _ and . only, 3–30 chars, no spaces, unique to you. It's shown on bylines, reshares and the pill; your display name stays the pretty stage name. Everyone starts with their email local-part — claim yours before someone else does. (v30.1 adds the 30-day clock: one change per 30 days, old handle held for reclaim.)"
    ]
  },
  {
    version: "v29 — Uploads work on every account, not just the owner's", date: "13 Dec 2026",
    items: [
      "<b>Test-account uploads fixed (pfp, banner, songs, covers)</b> — non-admin accounts (like a member's) were getting storage/unauthorized on every upload while the owner account worked. The Storage rules were looking up the allowlist and project docs with the wrong function syntax for Storage, so every check for a non-owner silently failed — and the owner's shortcut needs no lookup, which is why main never saw it. The rules now use the syntax Firebase's Storage docs actually require."
    ]
  },
  {
    version: "v28 — Verified tick shows on your own profile", date: "13 Dec 2026",
    items: [
      "<b>Your blue tick is back on your own views</b> — a verified non-admin account (like a member's) wasn't seeing its tick on its own profile page, top-right pill, or Edit profile, even though everyone else could see it. Sign-in was stripping the tick out of what the page renders from. Fixed: the tick now survives sign-in everywhere it should — no re-verifying needed."
    ]
  },
  {
    version: "v27 — Profile spacing + clean Singles tiles", date: "13 Dec 2026",
    items: [
      "<b>Edit profile no longer touches the border</b> — the button rows under your stats (and on other people's profiles) used a popup-only padding class, so they sat flush against the card edge. They have their own in-page padding now, aligned with the stat tiles above them.",
      "<b>Singles tiles rebuilt</b> — the meta line (5.3 MB · 7h) was accidentally styled like a stat tile (border box), and the play button dangled loose under the text. Tiles now show cover, a round play button on the cover, clean title + mono meta, and a full-width Delete single. Tapping play still opens the slim bottom player, cover included."
    ]
  },
  {
    version: "v26 — Ghost singles exorcised, real deletes reach Storage", date: "13 Dec 2026",
    items: [
      "<b>Deleted songs stop haunting your Singles tab</b> — Singles/Posts were two separate copies of a song, and deleting one left the other alive. Now they're linked: posting a song creates ONE single+post pair, and deleting either removes both. Those three “OFF THE METER” zombies are its leftovers — hit <b>Delete single</b> on the tile (your profile → Singles) and they're gone for good.",
      "<b>Delete means delete — files included</b> — removing a single/post, a project song, a project cover, or replacing/removing your profile pic or banner now deletes the actual file from Storage too. Anything still referenced elsewhere (a reshare, a published single, the project file) is kept, so nothing on screen can break."
    ]
  },
  {
    version: "v25 — Target edit button finally wired", date: "13 Dec 2026",
    items: [
      "<b>✎ edit by the track target works now</b> — owners get the Min/Max form, editors get Suggest. v24's fix never actually ran: one line referenced a variable outside its block, so the button's wiring threw on every page load. Fixed at the root, plus the click handler now lives on the wrapper so repaints can't un-wire it."
    ]
  },
  {
    version: "v24 — Team invite box fixed", date: "13 Dec 2026",
    items: [
      "<b>Team invite box clicks properly now</b> — the teammate email field and Editor/Viewer dropdown no longer flick on/off when you click them. The Team card was repainting itself in a loop and destroying the input mid-click; it loads profiles once now, and keeps anything you've typed if a snapshot repaints mid-edit."
    ]
  },
  {
    version: "v23 — Tip box gone, dead-click fix", date: "13 Dec 2026",
    items: [
      "<b>Projects tip box removed</b> — the hint under the create form is gone; <b>LOAD EXAMPLE DEMO</b> still sits below it, so nothing's lost.",
      "<b>Invite box clickable again</b> — an invisible leftover popup layer could sit over the top of tall pages swallowing clicks. v23 sweeps any leftover layer on page change, so bottom-of-page fields stay reachable."
    ]
  },
  {
    version: "v22 — Labelled file pickers, profile tracker dissolves at 100%", date: "13 Dec 2026",
    items: [
      "<b>Song post + Singles pickers are labelled now</b> — the top Choose file reads <b>♪ Song file (MP3)</b> and the second reads <b>▣ Cover art (image, optional)</b>, so you can tell them apart at a glance. No more guessing which is which.",
      "<b>Profile complete dissolves at 100% — for good</b> — the moment all 6 fields are filled, the tracker vanishes from your profile page, your top-right pill menu and the editor. Removing your banner later won't bring it back: once you've hit 100% it's done."
    ]
  },
  {
    version: "v21 — Other people's public notes fixed, slim play button, profile counter unstuck", date: "13 Dec 2026",
    items: [
      "<b>Public notes on other people's profiles work again</b> — the tab now reads the public lane and filters to that person, instead of asking Firestore for notes it couldn't prove you may list (the red “Not allowed” you saw on everyone else's profile).",
      "<b>Song Files play button slimmed way down</b> — the chunky circle is now a small inline ▶ sitting on the title line, no more bulky blob in the file row.",
      "<b>Profile completeness actually moves now</b> — the meter was stuck at 83% because pasted image URLs that didn't start with https:// were silently saved as empty. Typed values now stick, and the counter counts what you actually filled in.",
      "<b>No more Notify Me on your own profile</b> — mute toggles live on each person's profile (and Edit profile → Notifications), not on yours."
    ]
  },
  {
    version: "v20 — Clickable followers, upload bar that clears, slim Song files", date: "13 Dec 2026",
    items: [
      "<b>Follower / following counts are clickable everywhere</b> — on your profile AND other people's. They open a list (Followers / Following tabs) and tapping a person opens their profile. Your Followers tab opens the same list.",
      "<b>The upload bar clears for real now</b> — when idle the bottom bar hides itself completely (it used to linger as an empty shell), its ✕ actually dismisses it, and a late timer can never resurrect it after a cover or MP3 upload.",
      "<b>Song files card: one dropdown drives it</b> — pick a track and the card shows that track's file (slim row, no cover art beside it): ▶ beside the title, Publish as single / Remove file. The pick sticks through re-renders, and uploads attach to whatever track is picked. (The old per-file Cover… button is gone in v21 — covers live on the project and on posted singles now.)"
    ]
  },
  {
    version: "v19 — Play buttons by titles, covers that stay put", date: "13 Dec 2026",
    items: [
      "<b>No more player blocks in the tracklist</b> — the big full-width player under a track is gone. Tracks with a song file attached now show a small ▶ right beside the title; pressing it plays in the slim player at the bottom of the screen.",
      "<b>Song files all in one card</b> — Cover… / Publish as single / Remove file moved into the Song files card below the table, for attached and standalone files alike.",
      "<b>Project covers fix</b> — uploading a cover now shows instantly (no refresh), and Save cover can only ever save a real URL — an empty box just hints and changes nothing. Removing still has its own button."
    ]
  },
  {
    version: "v18 — One player, fixed covers, per-person mutes", date: "13 Dec 2026",
    items: [
      "<b>Project covers no longer vanish</b> — hitting Save cover with an empty URL box used to wipe the cover. Now Save only saves a real URL (or an upload), and removing a cover has its own explicit <b>Remove cover</b> button.",
      "<b>One player at the bottom</b> — songs in projects and singles on profiles now show a small ▶ button beside the title. Press it and a slim player bar appears at the bottom of the screen and keeps playing while you navigate. The ugly white rectangle around the scrubber is gone everywhere.",
      "<b>Mute people individually</b> — on anyone's profile, next to Follow, hit <b>🔕 Muted</b> and you stop getting post alerts from them only. Unmute the same way, or from Edit profile → Notifications → Muted people. Your global notification types still apply on top."
    ]
  },
  {
    version: "v17 — Storage uploads fixed properly + scrubber softened", date: "13 Dec 2026",
    items: [
      "<b>Project covers, songs, profile pic + banner uploads fixed</b> — the Storage rules are rewritten owner-first: your site-owner account now passes with NO database lookup, so the allowlist/project checks can never trip you up again..",
      "<b>Player scrubber cleaned up</b> — the white rectangle around the seek thumb is gone; just a clean white dot on the acid bar.",
      "<b>Profile counter fixed</b> — the completeness meter now moves when you fill the last field (it was stuck at 83% while the upload itself was failing)."
    ]
  },
  {
    version: "v16 — Storage uploads fixed + player revamp", date: "13 Dec 2026",
    items: [
      "<b>Project covers and song uploads fixed</b> — the Storage rules now check your email case-insensitively and let the site owner upload to project covers/songs without tripping a membership lookup..",
      "<b>Player revamped</b> — softer pill player that blends into profile cards (no more black block), centered SVG play/mute icons, and a thin acid seek bar."
    ]
  },
  {
    version: "v15 — Profile menu fixed + clearer upload errors", date: "13 Dec 2026",
    items: [
      "<b>Profile pill works again</b> — clicking your name top-right now opens the dropdown (Edit profile, View public profile, What's New, Sign out). It was missing its click wiring in v14.",
      "<b>Upload errors say the real reason</b> — Storage failures now name the cause: rules not published, not signed in, or no bucket yet.."
    ]
  },
  {
    version: "v14 — Follow, notifications + upload fixes", date: "13 Dec 2026",
    items: [
      "<b>Follow people</b> — Follow / Following buttons on profiles, plus Followers and Following counts. Anyone you follow shows in a <b>Followers</b> tab on your profile.",
      "<b>Notification bell</b> — the bell up top counts unread alerts: new posts from people you follow, followers, likes, comments and reshares. Click it to read them all.",
      "<b>Your inbox, your rules</b> — Edit profile → Notifications: switch each type on or off — or mute everything. Changes apply straight away.",
      "<b>Uploads fixed</b> — the progress bar is now one global bar that always clears (with your error shown if something fails). No more stuck at 0% or 100%.",
      "<b>Project covers on your list</b> — your project cover now sits beside the project name on the Projects page, and the track target (10–12) is editable on the project page.",
      "<b>Themed player</b> — audio players are now dark underground instead of the bright white browser default."
    ]
  },
  {
    version: "v13 — MP3-only uploads (for now)", date: "13 Dec 2026",
    items: [
      "<b>Song uploads are MP3-only for now</b> — project songs, singles and song posts accept .mp3 (up to 50 MB). Picking a WAV/FLAC/OGG now explains itself instead of failing quietly later. Files you already uploaded in any format keep playing.",
      "<b>Playing already streams</b> — press play and your browser streams the file from Storage; nobody has to download the whole track first. Cover art, avatars, banners and chat attachments are unchanged."
    ]
  },
  {
    version: "v12 — Firebase Storage (real song uploads)", date: "13 Dec 2026",
    items: [
      "<b>Real tracks now</b> — song files upload to <b>Firebase Storage</b> (up to 50 MB) instead of squeezing into the database. Full-length mp3s/wavs work, with an upload progress bar. Same for singles, song posts, covers, avatar/banner and chat attachments (10 MB).",
      "<b>Nothing breaks</b> — songs you uploaded in v11 (short clips) still play exactly as before; new uploads just land in Storage."
    ]
  },
  {
    version: "v11 — Posts, songs & cover art", date: "13 Dec 2026",
    items: [
      "<b>Post from your profile</b> — thoughts, projects and songs, right from the Profile tab. Others can like, comment and reshare them, and reshares land on their own profile.",
      "<b>Song files in projects</b> — open a project and hit Upload song file: attach the audio to a track, or add it unlisted. Play it back in the project, or publish it as a <b>single</b> on your profile.",
      "<b>Cover art everywhere</b> — every song can carry its own artwork, and each project gets one cover shown on its page and in your project list. Upload an image or paste a URL.",
      "<b>Public notes on profiles</b> — your public notes now sit on your profile page (and everyone else's), one tap from the note itself.",
      "<b>Polished popups</b> — Edit profile closes on a clean click outside again (but never mid-drag while you're selecting text), the live preview is a compact mini row, and What's New scrolls properly from the top."
    ]
  },
  {
    version: "v10 — Profiles you can tap, share dropdown", date: "13 Dec 2026",
    items: [
      "<b>Tap anyone to see their profile</b> — names and avatars in Friends, search, requests, chats, project teams and note authors now open that person's public profile (banner, bio, socials) with a Message button, Add friend, and — for admins — a Verify shortcut.",
      "<b>Message sharing got a dropdown</b> — inside any chat, hit <b>Share</b> to pick from your projects <i>and</i> your notes in one list, then send. Note shares land as a tappable card in the chat.",
      "<b>Verify your own account</b> — admins can now tick themselves (Admin → Verify accounts, or straight from your profile menu). Regular members still can't grant themselves a tick — the rules enforce it.",
      "<b>Main link in one place</b> — it was showing twice on your profile; now it lives only in the facts line at the bottom, beside location and member status.",
      "<b>Polished panels</b> — What's New lost its heavy white border, and dragging text in the Edit profile modal no longer closes it by accident (a clean click outside still does)."
    ]
  },
  {
    version: "v9.1 — Verified tick", date: "13 Dec 2026",
    items: [
      "<b>Blue verified tick</b> — authentic accounts get a blue ✓ beside their name everywhere (profile pill, profile page, Friends, chats, team). It's granted by an admin only, from the <b>Admin → Verify accounts</b> panel — nobody can tick themselves.",
      "<b>Display names</b> — your stage name, shown beside your blue tick. Names can repeat — only the @handle is unique (that came later, in v30) — and a name just can't be empty or contain @.",
      "<b>Everything from v9</b> — real social logos, instant profile updates, Main link that actually shows, thin divider, and this panel."
    ]
  },
  {
    version: "v9 — Profile polish", date: "13 Dec 2026",
    items: [
      "<b>Socials are real logos now</b> — Instagram, TikTok, X, YouTube, SoundCloud, Spotify and website show as proper brand icons (with your @handle beside them on your profile). No more IG/TT text chips.",
      "<b>Socials update instantly</b> — save your profile and the new icons (plus your Main link) appear right away. No hard refresh needed.",
      "<b>Main link finally shows</b> — paste a full URL <i>or</i> a bare domain like yoursite.com; it renders as a clickable link on your profile with the real address.",
      "<b>Thinner divider</b> — the heavy line under your email in the profile popover and banner is now a light hairline.",
      "<b>This What's New panel</b> — new updates land here first time you sign in after a release, and you can reopen it anytime from your profile pill (top right)."
    ]
  },
  {
    version: "v8 — Notes + profile socials", date: "13 Dec 2026",
    items: [
      "<b>Notes delete instantly</b> — no more refreshing the page; the card vanishes and the list rebuilds live. Deletes also clean up the note's comments first.",
      "<b>Public note share links</b> — make a note public and copy its link to send to friends; opening it lands on the highlighted note.",
      "<b>Profile socials + spacing</b> — @handle fields for the major platforms, shown as clickable icons; display name and email now breathe properly everywhere."
    ]
  }
];
function openWhatsNew(markSeen = true) {
  closeProfilePop();
  sweepStaleDialogs();
  if (markSeen) { try { localStorage.setItem("sp_whatsnew_" + APP_VERSION, "1"); } catch (_) {} }
  const wrap = document.createElement("div");
  wrap.className = "exp open"; wrap.setAttribute("role", "dialog"); wrap.setAttribute("aria-modal", "true");
  wrap.innerHTML = `<div class="expbox wn-box" role="document">
    <div class="wn-head"><h2>What's New</h2>
      <button type="button" class="small wn-close" id="wnClose" aria-label="Close">Close ✕</button></div>
    <div class="wn-body">
    ${WHATS_NEW.map(r => `<section class="wn-rel"><div class="wn-relhead"><span class="wn-badge">${esc(r.version)}</span><span class="wn-date">${esc(r.date)}</span></div>
      <ul class="wn-list">${r.items.map(i => `<li>${i}</li>`).join("")}</ul></section>`).join("")}
    </div>
    <div class="wn-foot"><button type="button" class="hot" id="wnGotIt">Got it</button></div>
  </div>`;
  document.body.appendChild(wrap);
  const close = () => { wrap.remove(); document.removeEventListener("keydown", onKey); wrap.removeEventListener("click", onClick); wrap.removeEventListener("mousedown", onDown); };
  const onKey = e => { if (e.key === "Escape") close(); };
  /* v11 drag fix (same endpoint tracking as the profile editor): close
     only when the press started AND ended on the backdrop. */
  let downPt = null;
  const onDown = e => { downPt = (e.target === wrap) ? { x: e.clientX, y: e.clientY } : null; };
  const onClick = e => {
    if (e.target !== wrap || !downPt) return;
    if (Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) <= 6) close();
    downPt = null;
  };
  document.addEventListener("keydown", onKey); wrap.addEventListener("click", onClick); wrap.addEventListener("mousedown", onDown);
  profilePopCleanup = close;
  $("#wnClose").onclick = close;
  $("#wnGotIt").onclick = close;
  /* v11: fixed head/foot, only .wn-body scrolls. Reset to the TOP on open
     and don't focus the button (it scrolled the box to the bottom). */
  const wnBox = wrap.querySelector(".wn-box");
  if (wnBox) { const b = wnBox.querySelector(".wn-body"); if (b) b.scrollTop = 0; wnBox.scrollTop = 0; }
  const got = $("#wnGotIt"); if (got) got.focus();
}

function renderLayout() {
  root.innerHTML = `<div class="wrap">
    <header class="top">
      <button type="button" class="backbtn" id="topBackBtn" aria-label="Go back" title="Go back">${ico("back")}</button>
      <a class="brand" href="#/">${brand()}</a>
      <nav>
        <a href="#/" data-nav="feed">${ico("home")}<span>Feed</span><span class="navcount" id="navFeed" style="display:none">0</span></a>
        <a href="#/projects" data-nav="projects">${ico("disc")}<span>Projects</span><span class="navcount" id="navProjects" style="display:none">0</span></a>
        <a href="#/library" data-nav="library">${ico("library")}<span>Library</span></a>
        <a href="#/market" data-nav="market"${marketOn() ? "" : " hidden"}>${ico("tag")}<span>Market</span></a>
        <a href="#/friends" data-nav="friends">${ico("people")}<span>Friends</span><span class="navcount" id="navFriends" style="display:none">0</span></a>
        <a href="#/messages" data-nav="messages">${ico("comment")}<span>Messages</span><span class="navcount" id="navMessages" style="display:none">0</span></a>
        <a href="#/notes" data-nav="notes">${ico("note")}<span>Notes</span></a>
        <a href="#/studio" data-nav="studio">${ico("studio")}<span>Studio</span></a>
        ${access === "admin" ? `<a href="#/admin" data-nav="admin">${ico("shield")}<span>Admin</span></a>` : ""}
      </nav>
      <div class="who"><span id="netBar" role="status">Offline</span><a class="bellbtn" id="findBtn" href="#/search" aria-label="Search" title="Search">${ico("search")}</a><button type="button" class="bellbtn" id="bellBtn" aria-label="Notifications" title="Notifications"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9M10 20a2.2 2.2 0 0 0 4 0"/></svg><span class="bellcount" id="bellCount" style="display:none">0</span></button><button type="button" class="pf-pill" id="whoPill" aria-haspopup="menu" aria-label="Your profile"></button>${appButton()}</div>
    </header><main id="view"></main></div>`;
  /* v18: the shared bottom player lives on <body>, outside this layout's
     innerHTML, so navigating/re-rendering never kills playback. */
  marketAsk();
  ensureSpBar();
  armCommentsCloseObserver(); /* v30.6.1: closed panels forget loaded state */
  /* v30.9.28: top-left back button — real history back (in-app pages are
     hash routes, so this unwinds the nav stack the Commander walked);
     at the very first page it falls back to the feed. */
  const backBtn = $("#topBackBtn");
  if (backBtn) backBtn.onclick = () => {
    try {
      if (window.history.length > 1) { history.back(); return; }
    } catch (_) {}
    location.hash = "#/";
  };
  paintWho();
  $("#bellBtn").onclick = e => bell("toggle", e.currentTarget);
  /* v15: the profile pill was never wired in v14 — clicks did nothing.
     Toggle the menu on click; keep aria-expanded honest. */
  const pill = $("#whoPill");
  if (pill) pill.onclick = e => {
    e.stopPropagation();
    const wasOpen = !!$("#profilePop");
    closeProfilePop();
    if (!wasOpen) openProfileMenu();
    pill.setAttribute("aria-expanded", wasOpen ? "false" : "true");
  };
  document.querySelectorAll('nav a[data-nav="feed"],.top .brand').forEach(a => { a.onclick = () => { feedMemory = null; if (feed) feedShowNew(); }; });
  bell("watch").then(stop => { if (stop) navUnsub.push(stop); });
  wireDmBadge();
  wireFeedBadge();
  navUnsub.push(watchInvites());
  setTimeout(() => { if (user && access) library().catch(() => {}); }, 1200); /* so songs already kept show their tick */
  navUnsub.push(onSnapshot(query(collection(db, "friendRequests"), where("to", "==", email), where("status", "==", "pending")), snap => {
    friendAsks = snap.size; paintDmBadge();
  }, () => {}));
}
/* ---------- v30.8.20: message read states live in Firestore, ON YOUR
   PROFILE (users/{me}/dmReads/{partnerEmail}), not in this browser's
   localStorage. Reading a chat on your laptop therefore marks it read on
   your phone instantly — and vice versa. The old per-browser stamps are
   migrated up exactly once (first signed-in load) so nothing resurrects
   as unread on another device. A live listener keeps this device's badge
   and outlines in step with writes from any other device. */
let dmUnread = 0, friendAsks = 0; /* people asking to be friends */
const phoneBar = matchMedia("(max-width:800px)"); phoneBar.addEventListener("change", () => paintDmBadge());
let repaintThreads = null; // v31: set while the Messages page is open
let dmReadServer = null; // null = listener not loaded yet (use legacy mirror)
function dmReadLegacyMap() {
  try { return JSON.parse(localStorage.getItem(`sp_dmread_${email || "anon"}`) || "{}") || {}; } catch (_) { return {}; }
}
function dmReadSeen() {
  return dmReadServer !== null ? dmReadServer : dmReadLegacyMap();
}
function dmReadRef(other) { return doc(db, "users", email, "dmReads", dmKey(other)); }
/* v30.8.12 stamp rule kept: newest seen message time (+1ms), never the
   wall clock — a lagging device clock could land behind the server
   timestamp and leave the thread unread forever. */
function markDmRead(other, uptoMs) {
  if (!other || isSelfDm(other)) return;
  const k = dmKey(other);
  const stamp = Number(uptoMs) ? Number(uptoMs) + 1 : Date.now();
  const cur = Number(dmReadSeen()[k]) || 0;
  if (stamp <= cur) { recountDmBadge(); return; }
  if (dmReadServer !== null) dmReadServer[k] = stamp; // optimistic: this device paints read now
  try { // legacy mirror: also seeds the one-time migration on signed-out/old paths
    const m = dmReadLegacyMap(); m[k] = Math.max(Number(m[k]) || 0, stamp);
    localStorage.setItem(`sp_dmread_${email || "anon"}`, JSON.stringify(m));
  } catch (_) {}
  recountDmBadge();
  try {
    setDoc(dmReadRef(other), { seenAt: stamp, updatedAt: serverTimestamp() }, { merge: true })
      .catch(() => { /* offline/rules pending: the local mirror still carries it */ });
  } catch (_) {}
}
/* One-time migration: any thread already read in this browser starts read
   everywhere. Runs once the dmReads listener lands; guarded so a second
   device never needs it (its server map is already authoritative). */
let dmReadMigrated = false;
function maybeMigrateDmReads() {
  if (dmReadMigrated || dmReadServer === null) return;
  let legacy = {};
  try { legacy = JSON.parse(localStorage.getItem(`sp_dmread_${email || "anon"}`) || "{}") || {}; } catch (_) {}
  const fresh = Object.entries(legacy).filter(([k, v]) => Number(v) > (Number(dmReadServer[k]) || 0) && !isSelfDm(k));
  if (fresh.length) {
    const b = writeBatch(db);
    fresh.forEach(([k, v]) => { dmReadServer[k] = Number(v); b.set(doc(db, "users", email, "dmReads", k), { seenAt: Number(v), updatedAt: serverTimestamp() }, { merge: true }); });
    b.commit().catch(() => {});
  }
  dmReadMigrated = true;
}
function paintDmBadge() {
  const put = (el, n) => { if (el) { el.style.display = n > 0 ? "" : "none"; el.textContent = n > 99 ? "99+" : String(n); } };
  put($("#navMessages"), dmUnread + (phoneBar.matches ? friendAsks : 0)); put($("#navFriends"), friendAsks); put($("#msgAsks"), friendAsks); /* phones have no Friends tab: its number counts on Messages */
  document.title = (dmUnread > 0 ? `(${dmUnread > 99 ? "99+" : dmUnread}) ` : "") + APP_NAME; /* so it shows from another tab too */
  const tEl = $("#dmUnreadTotal"); if (tEl) tEl.textContent = dmUnread > 0 ? `(${dmUnread > 99 ? "99+" : dmUnread} unread)` : "";
}
let dmBadgeDocs = []; // last badge snapshot, kept so markDmRead can recount now
function recountDmBadge() {
  let n = 0;
  dmBadgeDocs.forEach(t => {
    const other = (t.participants || []).find(x => x !== email);
    /* v30.8.13: same dmThreadUnread() the row outline uses — count and
       outline share one rule and can never disagree. */
    if (dmThreadUnread(other, t)) n++;
  });
  dmUnread = n;
  paintDmBadge();
}
function wireDmBadge() {
  const stop = onSnapshot(query(collection(db, "dms"), where("participants", "array-contains", email)), snap => {
    dmBadgeDocs = snap.docs.map(d => d.data());
    recountDmBadge();
  }, () => {});
  navUnsub.push(stop, () => { dmBadgeDocs = []; dmUnread = 0; paintDmBadge(); });
  /* v30.8.20: live read-state sync. Any device that opens a chat writes
     users/{me}/dmReads/{partner}; this listener repaints the badge and
     outlines here without a refresh. */
  dmReadServer = null;
  navUnsub.push(onSnapshot(collection(db, "users", email, "dmReads"), snap => {
    dmReadServer = {};
    snap.docs.forEach(d => { const v = Number((d.data() || {}).seenAt) || 0; if (v) dmReadServer[d.id] = v; });
    maybeMigrateDmReads();
    recountDmBadge();
    if (repaintThreads) { try { afterPress("threads", repaintThreads); } catch (_) {} }
  }, () => {}));
}
const parts = () => location.hash.replace(/^#/, "").split("/").filter(Boolean).map(x => { try { return decodeURIComponent(x); } catch (_) { return x; } });
/* A new page opens at its top. If the last one was still gliding when it closed, the glide would push this one
   down, so it's held there for two frames, unless something picks a spot (the feed's own, or a linked post). */
let topHold = 0;
function pageTop(once) {
  const top = () => window.scrollTo({ top: 0, behavior: "instant" }), mine = ++topHold; top(); if (once) return;
  let left = 2; const again = () => { if (mine !== topHold) return; if (window.scrollY) top(); if (--left) requestAnimationFrame(again); };
  requestAnimationFrame(again);
}
function route() {
  if (!user || !access) return;
  if (!$("#view")) renderLayout();
  closeProfilePop(); bell("close");
  /* v30: reshare tap-through lands on #/profile/<email>/post/<id> — stash
     the target, render the author's profile, then scroll + flash to it. */
  /* v30.6: Settings is a centred popup, not a route. Navigating must
     never sweep #settingsPop (an .exp.open layer over
     the page underneath) — closeSettingsPop runs only from its own
     Close/Escape/backdrop handlers, and openSettingsPop sweeps before
     opening. The #/settings deep-link branch below opens the popup over
     the current view instead of replacing it. */
  if (parts()[0] !== "settings") closeSettingsPop();
  leaveFeed();
  clearRouteSubs();
  const p = parts();
  const here = p.slice(0, p[2] === "song" ? 4 : 2).join("/"); /* v31.1.0: a new page opens at its top; the feed puts its own spot back */
  if (route.at !== undefined && route.at !== here) { pageTop(p.includes("post")); closePostPopup(); } /* an open post belongs to the page it was opened on */
  route.at = here;
  const seg = p[0] === "people" ? "friends" : p[0];
  const key = ["studio", "admin", "friends", "library", "market", "search", "messages", "settings", "notes", "profile", "feedback"].includes(seg) ? seg : seg === "page" || seg === "portfolio" ? "profile" : seg === "projects" || seg === "p" || seg === "from-studio" ? "projects" : "feed";
  document.querySelectorAll("nav a").forEach(a => { a.classList.toggle("on", a.dataset.nav === key); a.classList.toggle("near", key === "friends" && a.dataset.nav === "messages"); }); /* near: phones reach Friends through Messages */
  if (p[0] === "p" && p[1] && p[2] === "song" && p[3]) return renderSong(p[1], p[3]);
  if (p[0] === "page") { const v = $("#view"); v.dataset.pid = ""; v.innerHTML = '<div class="empty">Loading…</div>'; const box = document.createElement("div"); part("page-builder").then(m => { if (parts()[0] !== "page") return; v.replaceChildren(box); return m.openBuilder(pageKit(), box); }).catch(e => toast(errText(e), true)); return; }
  if (p[0] === "portfolio") { const v = $("#view"); v.dataset.pid = ""; v.innerHTML = '<div class="empty">Loading…</div>'; part("portfolio-editor").then(m => { if (parts()[0] === "portfolio") return m.openEditor(portfolioKit()); }).catch(e => toast(errText(e), true)); return; }
  if (p[0] === "studio-link") { const v = $("#view"); v.dataset.pid = ""; v.innerHTML = '<div class="empty">Loading…</div>'; part("studio-link").then(m => { if (parts()[0] === "studio-link" && v.isConnected) m.open(v, { esc, on: gameOn(), id: email, name: displayLabel(email), handle: handleOf(email, { [email]: myProfile }), face: avatarHTML(myProfile, displayLabel(email)), key: firebaseConfig.apiKey, refresh: () => (auth.currentUser || {}).refreshToken || "" }); }).catch(e => toast(errText(e), true)); return; }
  if (p[0] === "from-studio") { const v = $("#view"); v.dataset.pid = ""; v.innerHTML = '<div class="empty">Loading…</div>'; if (projectsLoaded) studioPart().then(m => { if (parts()[0] === "from-studio" && v.isConnected) routeSubs.push(m.open(v, studioKit())); }).catch(e => toast(errText(e), true)); return; }
  if (p[0] === "split" && p[1]) { const v = $("#view"); v.dataset.pid = ""; songPage.then(m => m.openSplitInvite(songKit(), v, p[1])).catch(e => toast(errText(e), true)); return; }
  if (p[0] === "p" && p[1]) return renderProject(p[1]);
  if (p[0] === "studio") return studioTab();
  if (p[0] === "market") return marketTab(p);
  if (p[0] === "feedback") return feedbackTab(p);
  if (p[0] === "projects") return renderHome();
  if (p[0] === "search") return renderSearch(p);
  if (p[0] === "library" && p[1] === "playlist" && p[2]) return renderPlaylist(undefined, p[2]);
  if (p[0] === "library") { const v = $("#view"); v.dataset.pid = ""; v.innerHTML = '<div class="empty">Loading…</div>'; library().then(l => { if (parts()[0] === "library" && v.isConnected) routeSubs.push(l.open(v, p[1] === "playlists" ? "lists" : "")); }).catch(e => toast(errText(e), true)); return; }
  if (p[0] === "post" && p[1]) { /* a copied link: the post, with the feed behind it */
    history.replaceState(null, "", "#/"); route.at = ""; renderFeed(); openPostPopup(p[1]); return;
  }
  if (p[0] === "people" || p[0] === "friends") return renderFriends();
  if (p[0] === "profile") {
    if (p[1] && p[2] === "playlist" && p[3]) return renderPlaylist(p[1], p[3]);
    if (p[1]) renderPublicProfile(p[1]); else renderMyProfilePage();
    if (p[2] === "post" && p[3]) focusPostById(p[3]);
    return;
  }
  /* v30.6: #/settings deep-link (old bookmark) — open the centred popup
     over the feed; never replace the page underneath. */
  if (p[0] === "settings") { renderFeed(); openSettingsPop(); return; }
  if (p[0] === "messages") return renderMessages(p[1] || null);
  if (p[0] === "notes") return renderNotes(p[1] || null);
  if (p[0] === "admin") { if (access !== "admin") { location.hash = "#/"; return; } return renderAdmin(); }
  /* v31.1.0: the feed is the main page. Projects live at #/projects. */
  if (location.hash !== "#/") history.replaceState(null, "", "#/");
  renderFeed();
}
function onProjects(mode = "full") {
  if (!user || !access || !$("#view")) return;
  const p = parts();
  if (p[0] === "p" && p[2] === "song" && p[3]) {
    const pr = projects.find(q => q.id === p[1]);
    if (songOpen && pr && songOpen.key === p[1] + "/" + p[3] && songOpen.role === roleOf(pr)) songOpen.paint(); else route();
  }
  else if (p[0] === "from-studio") { if ($("#view .fs")) studioPart().then(m => m.repaint()).catch(() => {}); else route(); }
  else if (p[0] === "p" && p[1]) {
    if ($("#view").dataset.pid === p[1]) {
      if (mode === "full") { const keep = pj.filter; renderProject(p[1]); pj.filter = keep; paintTracks(); }
      else paintTeam(p[1]);
    } else renderProject(p[1]);
  }
  else if (p[0] !== "admin") paintProjectList();
  if (feed) { feed.meet(); paintFeed(); } /* project cards learn whether they're mine to open */
  if (repaintChat) repaintChat();
  const cnt = document.querySelector("[data-myprojects]"); if (cnt) cnt.textContent = projects.length; /* v31: profile opened before projects loaded */
}
/* v30.8 Batch 1: roles are owner > admin > editor > viewer.
   `admins` is a new array on the project doc; ids match editors/viewers. */
const roleOf = (p, em = email) => p.owner === em ? "owner" : (p.admins || []).includes(em) ? "admin" : (p.editors || []).includes(em) ? "editor" : "viewer";
const isMember = (p, em = email) => (p.members || []).includes(em) || p.owner === em;
/* Editor-level powers (edit content, propose changes, send projects/notes
   in DMs) are held by owner, admin and editor. */
const hasEditRole = (p, em = email) => ["owner", "admin", "editor"].includes(roleOf(p, em));
/* Team-management powers (invite/remove, change roles) are held by owner
   and admins only. */
const hasManageRole = (p, em = email) => ["owner", "admin"].includes(roleOf(p, em));

/* ---------- project invites ----------
   Nobody is put into a project. They're asked, and they're in once they say yes. The database rules hold to that too.
   The invite waits at users/{them}/invites/{project}. The project lists who's been asked, and as what, in `invited`. */
let invites = [];
let repaintChat = null; /* set while a chat is open */
const asRole = r => r === "admin" ? "an admin" : r === "viewer" ? "a viewer" : "an editor";
const askedAs = (p, em) => (!isMember(p, em) && (p.invited || {})[em]) || "";
const myInvites = () => invites.filter(i => !isBlockedFor(myProfile, i.from));
const inviteRef = (em, pid) => doc(db, "users", em, "invites", pid);
async function invite(p, em, role) {
  const b = writeBatch(db), cover = String(p.coverURL || "");
  b.update(doc(db, "projects", p.id), new FieldPath("invited", em), role);
  b.set(inviteRef(em, p.id), { projectName: p.name, coverURL: /^https:/.test(cover) && cover.length <= 1000 ? cover : "", role, from: email, fromName: String(myName || "").slice(0, 100), createdAt: serverTimestamp() });
  try { await b.commit(); }
  catch (e) { throw e && e.code === "permission-denied" ? new Error("That didn't send. They may not be accepting invites from you.") : e; }
}
async function uninvite(p, em) {
  const b = writeBatch(db);
  b.update(doc(db, "projects", p.id), new FieldPath("invited", em), deleteField());
  b.delete(inviteRef(em, p.id));
  await b.commit();
  bell("drop", em, "projects", { key: p.id });
}
/* A project I own goes, and everything of it goes first: feed posts and their reshares, singles
   put on anyone's profile from it, invites, songs, tracks and suggestions. */
async function wipeProject(p) {
  needNet();
  const id = p.id, docsOf = async q => (await getDocs(q)).docs;
  const wipe = async refs => { for (let i = 0; i < refs.length; i += 10) { const b = writeBatch(db); refs.slice(i, i + 10).forEach(r => b.delete(r)); await b.commit(); } };
  try { await deleteFeedPostsCascade30922((await docsOf(query(collection(db, "posts"), where("projectId", "==", id)))).filter(d => d.data().kind === "project").map(d => d.id)); } catch (_) {}
  await Promise.all([...new Set([p.owner, ...(p.members || [])])].map(async em => {
    try { await wipe((await docsOf(query(collection(db, "users", em, "singles"), where("projectId", "==", id)))).map(d => d.ref)); } catch (_) {}
  }));
  await Promise.all(Object.keys(p.invited || {}).map(em => uninvite(p, em).catch(() => {})));
  try { const m = await songPage; for (const t of await docsOf(collection(db, "projects", id, "tracks"))) await m.wipeSong(songKit(), id, t.id); } catch (e) { console.warn("song pages:", e); }
  for (const list of ["songs", "tracks", "proposals"]) { try { await wipe((await docsOf(collection(db, "projects", id, list))).map(d => d.ref)); } catch (_) {} }
  await deleteDoc(doc(db, "projects", id));
}
const answering = new Set(); /* after a yes, until the project itself turns up */
async function answerInvite(pid, yes) {
  const i = invites.find(x => x.id === pid); if (!i || answering.has(pid)) return;
  answering.add(pid);
  const lists = !yes ? [] : i.role === "admin" ? ["members", "editors", "admins"] : i.role === "viewer" ? ["members"] : ["members", "editors"];
  const b = writeBatch(db);
  b.update(doc(db, "projects", pid), new FieldPath("invited", email), deleteField(), ...lists.flatMap(l => [l, arrayUnion(email)]));
  b.delete(inviteRef(email, pid));
  try {
    await b.commit();
    bell("done", i.from, "projects", { key: pid });
    if (!yes) { answering.delete(pid); return toast("Invite declined."); }
    bell("again", i.from, "projects", { key: pid, postKind: "accepted", postTitle: i.projectName, link: "#/p/" + pid });
    toast(`You're in “${i.projectName}”.`);
  } catch (e) {
    answering.delete(pid);
    if (!["permission-denied", "not-found"].includes(e && e.code)) return toast(errText(e), true);
    await deleteDoc(inviteRef(email, pid)).catch(() => {}); /* the project's gone, or they took it back */
    bell("done", i.from, "projects", { key: pid });
    toast(yes ? "That invite has ended." : "Invite declined.", yes);
  }
}
document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("[data-invite]"); if (b) run(b, () => answerInvite(b.dataset.invite, !!b.dataset.yes)); });
const inviteActs = pid => `<span class="invite-acts"><button type="button" class="small hot" data-invite="${esc(pid)}" data-yes="1">Accept</button><button type="button" class="small" data-invite="${esc(pid)}">Decline</button></span>`;
const invitesHTML = list => list.length ? `<div class="card flush invites"><h3>${list.length === 1 ? "Project invite" : `Project invites <small>${list.length}</small>`}</h3>${list.map(i => `<div class="row invite" data-key="${esc(i.id)}"><span class="invite-cover">${i.coverURL ? `<img src="${esc(i.coverURL)}" alt="" referrerpolicy="no-referrer" data-bad="">` : ""}</span>
    <div class="grow"><b>${esc(i.projectName)}</b><small><a href="${esc(profileHref(i.from))}">${esc(i.fromName || "Someone")}</a> invited you as ${asRole(i.role)}</small></div>${inviteActs(i.id)}</div>`).join("")}</div>` : "";
function paintInvites() {
  const mine = myInvites(), n = $("#navProjects"), el = $("#invites");
  if (n) { n.style.display = mine.length ? "" : "none"; n.textContent = mine.length; }
  if (el) repaint(el, invitesHTML(mine));
}
function watchInvites() {
  invites = [];
  return onSnapshot(collection(db, "users", email, "invites"), snap => {
    invites = snap.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => tsOf(b) - tsOf(a));
    paintInvites();
    const at = parts(); if (at[0] === "p" && at[1] && at[2] !== "song" && $("#view") && $("#view").dataset.pid !== at[1]) renderProject(at[1]); /* they opened the project's link */
    if (repaintChat) repaintChat();
  }, () => {});
}
/* A project sent in a chat. */
function projectCardHTML(m, other) {
  const p = projects.find(x => x.id === m.projectId), out = projectsLoaded && !p, mine = m.from === email;
  const asked = out && !mine && myInvites().find(i => i.id === m.projectId);
  return `<span class="bub-kind">Project</span>${out ? `<b class="projlink">${esc(m.projectName)}</b>` : `<a class="projlink" href="#/p/${esc(m.projectId)}">${esc(m.projectName)}</a>`}${
    asked ? `<small>Invited you as ${asRole(asked.role)}</small>${inviteActs(asked.id)}` : out && answering.has(m.projectId) ? "<small>Joining…</small>" : out ? "<small>You don't have access to this one</small>" : mine && p && askedAs(p, other) ? "<small>Waiting for them to accept</small>" : ""}`;
}
/* DM-share rights: only projects you own or admin may be sent as a card. */
const canShareInDm = (p, em = email) => ["owner", "admin"].includes(roleOf(p, em));
/* Land on your projects after leaving or deleting one. */
function goProjectsDashboard() { location.hash = "#/projects"; }
/* Notes you may send in a DM: only your own notes. */
const canShareNoteInDm = (n, em = email) => !!n && String(n.ownerEmail || "").toLowerCase() === String(em || "").toLowerCase();

/* ---------- projects list ---------- */
function renderHome() {
  $("#view").dataset.pid = "";
  $("#view").innerHTML = `
    <h1>Your projects</h1><p class="sub" id="homeStats">Albums, EPs, singles. Each one has its own team.</p>
    <div id="invites"></div>
    <form id="np" class="inline">
      <input id="pname" maxlength="80" placeholder="Name a new project" aria-label="New project name" required>
      <button class="hot">+ Create project</button>
      <button type="button" class="link" id="mkExample" hidden>Try a demo project</button>
    </form>
    <div id="plist"></div>`;
  $("#np").onsubmit = ev => { ev.preventDefault(); run($("#np button"), async () => {
    const name = $("#pname").value.trim(); if (!name) return;
    try {
      const artist = defaultArtistFor({ owner: email });
      const ref = await addDoc(collection(db, "projects"), { name, owner: email, members: [email], editors: [email], admins: [], splitRules: { artist, artistPct: 50, artistFeatPct: 25, featPct: 25 }, createdAt: serverTimestamp() });
      location.hash = "#/p/" + ref.id;
    } catch (err) { toast(errText(err), true); }
  }); };
  const mkEx = $("#mkExample");
  if (mkEx) mkEx.onclick = () => { $("#pname").value = "EXAMPLE"; $("#np").requestSubmit(); };
  paintInvites();
  paintProjectList();
}
function paintProjectList() {
  const el = $("#plist"); if (!el) return;
  const stats = $("#homeStats");
  if (stats) {
    const owned = projects.filter(p => p.owner === email).length;
    const mates = new Set(projects.flatMap(p => p.members || []).filter(m => m !== email)).size;
    if (projectsLoaded && projects.length) stats.textContent = `${projects.length} project${projects.length === 1 ? "" : "s"}, ${owned} yours. ${mates ? `${mates} teammate${mates === 1 ? "" : "s"}.` : "Invite someone from a project's Team card."}`;
    const demo = $("#mkExample"); if (demo) demo.hidden = !projectsLoaded || projects.length > 2 || projects.some(p => String(p.name).trim().toUpperCase() === "EXAMPLE");
  }
  if (!projectsLoaded) { el.innerHTML = '<div class="empty">Loading…</div>'; return; }
  if (!projects.length) { el.innerHTML = '<div class="empty">No projects yet. Create your first one above.</div>'; return; }
  el.innerHTML = `<div class="grid">${projects.map(p => {
    const r = roleOf(p), n = (p.members || []).length;
    /* v14: cover sits BESIDE the name (Commander request) — a thumb on the
       left, name + member line tight on its right. No cover yet = ♪ tile. */
    return `<a class="pcard" href="#/p/${esc(p.id)}"><span class="pcard-row">${p.coverURL ? `<img class="pcard-cover" src="${esc(p.coverURL)}" alt="" referrerpolicy="no-referrer" data-bad="pcard-cover emptycover">` : `<span class="pcard-cover emptycover">♪</span>`}<span class="pcard-meta"><span class="pn">${esc(p.name)}</span>
      <span class="pm"><span class="badge ${r}">${r}</span> &nbsp;${n} member${n === 1 ? "" : "s"}</span></span></span></a>`;
  }).join("")}</div>`;
}

/* ---------- PROJECT PAGE — original PEREGRINE layout, live ---------- */
let pj = { id: null, tracks: [], proposals: [], songs: [], filter: "all", seeded: false };
function renderProject(id) {
  const view = $("#view");
  if (!projectsLoaded) { view.innerHTML = '<div class="empty">Loading…</div>'; return; }
  const p = projects.find(x => x.id === id);
  if (!p) { view.dataset.pid = ""; view.innerHTML = `<a class="back" href="#/projects">← All projects</a>${invitesHTML(myInvites().filter(i => i.id === id)) || `<div class="empty">${answering.has(id) ? "Joining…" : "Project not found, or you're not a member of it."}</div>`}`; return; }
  if (view.dataset.pid !== id || !$("#rows")) {
    pj = { id, tracks: [], proposals: [], songs: [], filter: "all", seeded: false, got: {} };
    view.dataset.pid = id;
    /* v25 FIX: r is scoped to the whole function (was const inside this if-block,
       so wireTarget(p, r) at the bottom threw ReferenceError every paint and the
       ✎ edit button was never wired — the real reason it "did nothing"). */
    var r = roleOf(p);
    const canEdit = r === "owner" || r === "admin" || r === "editor";
    view.innerHTML = `
      <div class="pj-top"><a class="back" href="#/projects">← All projects</a>
        <div class="pj-view" role="group" aria-label="How to show this project"><button type="button" data-pjview="album">Album</button><button type="button" data-pjview="details">Details</button></div></div>
      <div id="pjAlbum" hidden></div>
      <div id="pjDetails" hidden>
      <div class="pj-head">
        <div id="projCoverSlot"></div>
        <div class="pj-info"><div class="pj-kick"><span class="badge ${r}">${r}</span> ${esc(p.owner === email ? "Your project" : "Shared with you")}</div>
        <h1>${esc(p.name)}</h1>
        <div class="sub">Target <span id="targetWrap">${targetHTML(p, r)}</span></div>
        <div class="pj-acts"><button type="button" class="hot" id="pjPlay" disabled>${spIco(SP_PLAY)} Play</button>${canEdit ? '<button type="button" id="pjUpload">Upload MP3s</button>' : ""}<button type="button" id="pjDl" hidden>Download</button></div></div>
        <div class="${String(p.name).trim().toUpperCase() === "PEREGRINE" ? "falcon" : "pj-icon"}" aria-hidden="true" title="${String(p.name).trim().toUpperCase() === "PEREGRINE" ? "Peregrine" : "Music"}">${String(p.name).trim().toUpperCase() === "PEREGRINE" ? "🦅" : "🎵"}</div>
      </div>

      <div id="traySlot"></div>

      <section class="meters" aria-label="Pool meters">
        <div class="m"><label>Kept</label><div class="v warn-t" id="mKeep">–</div><div class="h" id="mKeepH">Loading…</div>
          <div class="bar"><i id="mKeepBar" style="width:0%"></i><b style="left:71.4%"></b><b style="left:85.7%"></b></div></div>
        <div class="m"><label>Length</label><div class="v" id="mLen">–</div><div class="h" id="mLenH">—</div></div>
        <div class="m"><label>In the pool</label><div class="v" id="mPool">–</div><div class="h" id="mPoolH">—</div></div>
        <div class="m"><label>To do</label><div class="v" id="mTodo">–</div><div class="h">tracks not made or not uploaded</div></div>
      </section>

      <div class="tools">
        ${canEdit ? '<button id="addSong">+ Add song</button>' : '<span class="badge">viewer — ask the owner for editor access to suggest songs</span>'}
        <details class="post-more toolmenu"><summary>Export ${ico("down")}</summary><div class="post-menu"><button type="button" id="expCsv">Download for Sheets (.csv)</button><button type="button" id="expCopy">Copy table</button><button type="button" id="expPrint">Print</button></div></details>
        <span class="filter" id="filters">
          <button data-f="all" class="on">All</button><button data-f="Keep">Keep</button><button data-f="Maybe">Maybe</button><button data-f="Cut">Cut</button>
        </span>
        <span class="tip">${r === "owner" ? "Edits save live for the whole team. Producers: separate with “ x ”." : canEdit ? "Your edits go to the owner for approval (tray below). Producers: “ x ”." : "You can view the pool. Editors’ changes wait for the owner’s approval."}</span>
      </div>

      <div class="tablewrap"><table id="trackTable">
        <colgroup id="trackCols"></colgroup>
        <thead><tr><th>#</th><th>Track</th><th>Producer(s)</th><th>Feature</th><th>BPM</th><th>Key</th><th>Length</th><th>Status</th><th>Pick</th><th>Splits</th><th${canEdit ? ' class="delcell" aria-label="Remove"' : ""}></th></tr></thead>
        <tbody id="rows"><tr><td colspan="11" class="empty">Loading tracklist…</td></tr></tbody>
      </table></div>
      <p class="note coltip">Drag a column’s right edge to resize it. Widths save in this browser; double-click an edge resets that column.</p>

      <div id="projectSongsSlot"></div>

      <section class="lower">
        <div class="card flush"><h2><span id="checkTitle">${esc(checklistTitleFor(p))}</span> <small id="checkScope"></small></h2><!-- v30.9.28: card sections are H2 under the project-name H1 --><div id="checklist"></div>
          <div id="checklistEditor"></div>
          <p class="note">${canEdit ? (r === "owner" ? "Tick items off — saves live. Edit title/items below." : "Your checklist changes go to the owner for approval (tray above).") : "Checklist is read-only for viewers."}</p></div>
        <div class="card flush"><h2>Split rules</h2>
          <div class="rules">
            <div id="splitRulesView"></div>
          </div>
          <div id="splitRulesEditor"></div>
          <h2 style="margin-top:16px">Who's on what <small>(whole pool, minus cuts)</small></h2>
          <div id="shares"><div class="note">No producers or features yet.</div></div>
        </div>
      </section>

      <div class="card" id="teamCard"></div>
      ${r === "owner" ? '<div class="dz"><button id="delProj" class="danger">Delete project</button></div>' : '<div class="dz"><button id="leaveProj" class="danger">Leave project</button></div>'}
      </div>`;
    wireProject(p);
    view.querySelectorAll("[data-pjview]").forEach(b => { b.onclick = () => { try { localStorage.setItem("sp_pjview_" + email, b.dataset.pjview); } catch (_) {} paintPjView(); }; });
  }
  paintTeam(id);
  paintTracks(); paintStats(); paintChecklist(); paintSplitRules(); paintTray(); paintProjectSongs(); paintProjectCover(); wireTarget(p, r); paintPjView();
}
/* A project as a record (album-view.js) or as the working table. People who can only listen start on the record. */
const albumView = part("album-view"); albumView.catch(() => {});
function pjViewFor(p) {
  let v = ""; try { v = localStorage.getItem("sp_pjview_" + email) || ""; } catch (_) {}
  return v === "album" || v === "details" ? v : hasEditRole(p) ? "details" : "album";
}
/* The Download button in Details, for the same songs as the album view's. */
function paintPjDl(p) {
  const b = $("#pjDl"); if (!b || !off || !pj.got.tracks || !pj.got.songs) return;
  albumView.then(m => { if (pj.id === p.id && b.isConnected && !b.dataset.busy) off.button(b, m.albumRows(pj.tracks, pj.songs, audioSrcOf, s => songLabel(s) || s.fileName || "Untitled").filter(r => r.song).map(r => dlFile(p, r.song, r.title)).filter(f => /^https:/.test(f.src)), dlKit()); }).catch(() => {});
}
function paintPjView() {
  const p = curProject(), box = $("#pjAlbum"), rest = $("#pjDetails"); if (!p || !box || !rest) return;
  const v = pjViewFor(p);
  document.querySelectorAll("[data-pjview]").forEach(b => { const on = b.dataset.pjview === v; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
  box.hidden = v !== "album"; rest.hidden = v === "album";
  if (v !== "album") return paintPjDl(p);
  if (!pj.got.tracks || !pj.got.songs) { if (!box.firstChild) box.innerHTML = '<div class="empty">Loading…</div>'; return; }
  const id = p.id;
  Promise.all([albumView, pj.people || (pj.people = loadProfiles())]).then(([m, people]) => {
    if (pj.id !== id || box !== $("#pjAlbum") || box.hidden) return;
    spProfiles = { ...spProfiles, ...people };
    pj.album = m.paintAlbum(box, {
      project: curProject() || p, artist: displayLabel(p.owner, people), tracks: pj.tracks, songs: pj.songs, canEdit: hasEditRole(p), esc, coverHTML, srcOf: audioSrcOf, titleOf: s => songLabel(s) || s.fileName || "Untitled", pageOf: tid => `#/p/${id}/song/${tid}`,
      icons: { play: spIco(SP_PLAY), shuffle: spIco(SP_SHUFFLE) },
      menu: (s, title) => { const item = spProjectQueue(p, pj.tracks || [], pj.songs || []).find(x => x.songId === s.id); return item ? moreMenu("More about " + title, queueBtns({ id: `t_${id}_${s.id}`, item })) : ""; },
      playButton: (s, title) => spPlayBtnHTML(audioSrcOf(s), title, JSON.stringify({ q: "album", pid: id, sid: s.id }), coverOf(s) || safeUrl(p.coverURL || "")),
      play: b => { if (b.dataset.src !== spState.src) spShuffle = false; b.click(); },
      shuffle: shuffleFrom,
      wire: el => wirePlayer(el), kept: s => !!off && off.has(audioSrcOf(s)), download: (b, list) => { if (off) off.button(b, list.map(r => dlFile(p, r.song, r.title)).filter(f => /^https:/.test(f.src)), dlKit()); }
    });
    paintSpBar();
  }).catch(e => { console.warn("album view:", e); if (box === $("#pjAlbum")) { box.hidden = true; rest.hidden = false; document.querySelector(".pj-view").hidden = true; } });
}
/* Starts on any of these play buttons, with shuffle on. */
function shuffleFrom(buttons) { const fresh = buttons.filter(b => b.dataset.src !== spState.src), list = fresh.length ? fresh : buttons; spShuffle = true; list[Math.floor(Math.random() * list.length)].click(); paintSpBar(); }
/* v32.1.0: calls. call-ui.js has the screens, call-core.js the connection. */
const calls = part("call-ui"); calls.catch(() => {});
const callKit = () => ({
  db, me: email, doc, collection, query, where, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp, esc, toast, blocked: who => isBlockedFor(myProfile, who),
  pause: quietOurs,
  nameOf: async who => displayLabel(who, await loadProfiles()), avatar: async who => avatarFor(who, await loadProfiles()),
  /* One line in the chat, from the person who rang. */
  record: async (other, c) => {
    const kind = c.kind === "video" ? "video call" : "voice call", text = c.since ? `${kind[0].toUpperCase() + kind.slice(1)}, ${c.secs < 60 ? c.secs + " sec" : Math.round(c.secs / 60) + " min"}` : "Missed " + kind, b = writeBatch(db), id = [email, other].sort().join("__");
    b.set(doc(db, "dms", id), { participants: [email, other].sort(), lastMessage: text, updatedAt: serverTimestamp() }, { merge: true });
    b.set(doc(collection(db, "dms", id, "messages")), { type: "text", text, call: true, from: email, createdAt: serverTimestamp() }); await b.commit();
  }
});
/* v31.8.0: a page for each song. song-page.js draws it; this is what it's allowed to use. */
/* Downloads: what one song needs kept with it, and the button for it. */
const dlFile = (p, f, title) => ({ src: audioSrcOf(f), title, pid: p.id, project: p.name || "Untitled", cover: coverOf(f) || safeUrl(p.coverURL || "") });
const dlKit = () => ({ esc, toast, confirmClick, changed: repaintDownloads });
function repaintDownloads() { if (!off) return; if (pj.id) paintPjView(); const b = $("[data-dlsong]"); if (b && b._files) off.button(b, b._files, dlKit()); }
const songPage = part("song-page"); songPage.catch(() => {});
let songOpen = null;
const songKit = () => ({
  db, email, doc, collection, query, where, orderBy, limit, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, writeBatch, onSnapshot, serverTimestamp,
  esc, toast, confirmClick, errText, safeUrl, copyLink, uid, bell, roleOf, later: fn => afterPress("song", fn),
  run: async (b, fn) => { if (b) return run(b, fn); try { await fn(); } catch (e) { console.error(e); toast(errText(e), true); } }, /* no button: a field that saves when you leave it */
  hasEditRole, nameOf: displayLabel, when: fmtWhen, ms: tsMsAny, clock: fmtClock, wire: wirePlayer, srcOf: audioSrcOf,
  myName: () => myName || "", project: pid => projects.find(p => p.id === pid), profiles: loadProfiles, sub: off => routeSubs.push(off), splitsFor: (t, p) => splitsFor(t, splitRulesFor(p)),
  playButton: (f, title, pid, cover) => spPlayBtnHTML(audioSrcOf(f), title, JSON.stringify({ q: "project", pid, sid: f.id }), coverOf(f) || cover || ""),
  lyricsOf: f => (Array.isArray(f.lyrics) && f.lyrics.length ? f.lyrics.map(l => l.text).join("\n") : String(f.lyricsText || "")).trim(),
  download: (b, p, f, title) => { b._files = [dlFile(p, f, title)].filter(d => /^https:/.test(d.src)); if (off) off.button(b, b._files, dlKit()); },
  toPage: (pid, tid) => { pageSong = pid + "/" + tid; location.hash = "#/page"; },
  give: () => marketOn() ? giveSong : null, made: madeTag, studio: window.songPoolApp || inPhoneApp ? null : studioPart, toStudio: async (f, t) => (await studioPart()).toStudio({ src: audioSrcOf(f), title: t.t || "Song", bpm: t.bpm, k: t.k }),
  addVersion: async (p, t, file, facts) => {
    const len = await fileSeconds(file), ready = await prepareSongFile(file, `projects/${p.id}/songs`, null);
    const ref = await addDoc(collection(db, "projects", p.id, "songs"), { ...ready, title: t.t || ready.fileName, trackId: t.id, projectId: p.id, coverURL: "", uploadedBy: email, uploadedByName: myName || email, createdAt: serverTimestamp() });
    if (roleOf(p) === "owner") await updateDoc(doc(db, "projects", p.id, "tracks", t.id), { cur: ref.id, ...(len ? { len: fmt(len) } : {}), updatedBy: email, updatedAt: serverTimestamp() });
    toast("Version added."); if (roleOf(p) === "owner") songFacts(p, t.id, file, len, facts);
  },
  uploadArt: async (file, pid, el) => uploadCover(await prepareCover(file), `covers/projects/${pid}`, el),
  playhead: src => { const au = $("#spAudio"); return au && spState.src === src && isFinite(au.currentTime) ? au.currentTime : null; },
  playAt: (b, sec) => { if (!b) return; const go = () => { const au = $("#spAudio"); if (au) au.currentTime = sec; }, au = $("#spAudio"); if (au && spState.src === b.dataset.src && au.readyState) { go(); if (au.paused) b.click(); return; } b.click(); const a2 = $("#spAudio"); if (a2) a2.addEventListener("loadedmetadata", go, { once: true }); },
  openLyrics: b => { if (!b) return; if (spState.src !== b.dataset.src) b.click(); setTimeout(() => { spOpenFull(true); spSetTab("lyrics"); }, 250); }
});
function renderSong(pid, tid) {
  const view = $("#view"), p = projects.find(x => x.id === pid); view.dataset.pid = ""; songOpen = null;
  if (!projectsLoaded) { view.innerHTML = '<div class="empty">Loading…</div>'; return; }
  if (!p) return renderProject(pid);
  view.innerHTML = '<div class="empty">Loading…</div>'; const box = document.createElement("div"), key = pid + "/" + tid;
  songPage.then(m => { if (parts()[1] !== pid || parts()[3] !== tid || !view.isConnected || songOpen) return; view.replaceChildren(box); songOpen = { key, ...m.openSong(songKit(), box, pid, tid) }; }).catch(e => { view.innerHTML = `<div class="empty">${esc(errText(e))}</div>`; });
}
/* v31.9.0: the public page. page-builder.js makes it, page-view.js draws it, u/index.html shows it to the world. */
let pageSong = ""; /* a song on its way there from its own page */
const myHandle = () => { const h = storedHandle(myProfile); return isValidHandle(h) && h === storedHandleRaw ? h : ""; };
const pageFolder = () => "pages/" + (isPid(email) ? email : myHandle());
const pageKit = () => ({ ...songKit(), mail, seg: myPathSeg(), version: VERSION, site: siteAddress, fonts: FONTS, handle: myHandle, pageView: () => part("page-view"),
  wanted: () => { const w = pageSong; pageSong = ""; return w; },
  starter: () => ({ name: myName || "", bio: myProfile.bio || "", photo: safeUrl(myProfile.photoURL || ""), accent: myProfile.appAccent || "", font: sprefsOf(myProfile).font, socials: socialsOf(myProfile).map(s => ({ key: s.key, label: s.label, href: s.href })) }),
  uploadImage: async (file, el) => { if (!myHandle()) throw new Error("Pick a @handle in Edit profile first."); return uploadCover(await prepareCover(file), pageFolder(), el); },
  uploadSong: async file => { if (!myHandle()) throw new Error("Pick a @handle in Edit profile first."); return audioSrcOf(await prepareSongFile(file, pageFolder(), null)); },
  mySongs: async () => {
    const out = [], own = projects.filter(p => p.owner === email);
    await Promise.all(own.map(async p => {
      const [ts, ss] = await Promise.all(["tracks", "songs"].map(async c => (await getDocs(collection(db, "projects", p.id, c))).docs.map(d => ({ id: d.id, ...d.data() }))));
      ts.sort((a, b) => (a.order || 0) - (b.order || 0)).forEach(t => { const files = ss.filter(s => s.trackId === t.id && audioSrcOf(s)).sort((a, b) => tsMsAny(a.createdAt) - tsMsAny(b.createdAt)), f = files.find(s => s.id === t.cur) || files.at(-1); if (f) out.push({ id: p.id + "/" + t.id, src: audioSrcOf(f), title: t.t || "Untitled", made: f.made || "", note: t.f ? "feat. " + t.f : "", cover: safeUrl(t.art || "") || coverOf(f) || safeUrl(p.coverURL || "") }); });
    }));
    (await getDocs(collection(db, "users", email, "singles"))).docs.forEach(d => { const s = d.data(), src = audioSrcOf(s); if (src && !out.some(o => o.src === src)) out.push({ id: "single/" + d.id, src, title: s.title || s.fileName || "Untitled", made: s.made || "", note: "", cover: coverOf(s) || "" }); });
    return out;
  }
});
/* v32.3.0: the portfolio. portfolio-editor.js makes it, portfolio-view.js draws it, portfolio/ shows it to the world. */
const portfolioKit = () => ({ ...pageKit(), portView: () => part("portfolio-view"), portKit: () => part("portfolio-kit"), needNet, deleteFile: deleteStored,
  uploadDoc: async (file, el) => { if (!myHandle()) throw new Error("Pick a @handle in Edit profile first."); if (file.type !== "application/pdf") throw new Error("That needs to be a PDF."); if (file.size > 10 * 1024 * 1024) throw new Error("That PDF is over 10 MB."); needNet(); return uploadTo(`${pageFolder()}/${uid()}_${safeName(file.name || "file.pdf")}`, file, (d, t) => paintUpBar(el, file.name, d, t), "application/pdf"); }
});
const COL_DEFAULTS = [40, 190, 158, 96, 66, 82, 70, 142, 190, 128, 56];
const COL_KEY = "sp-track-cols-v7"; /* v31: new widths so Keep / Maybe / Cut no longer overlap */
function loadColWidths() {
  try { const v = JSON.parse(localStorage.getItem(COL_KEY) || "null"); return Array.isArray(v) && v.length === COL_DEFAULTS.length ? v : COL_DEFAULTS.slice(); }
  catch (_) { return COL_DEFAULTS.slice(); }
}
function saveColWidths(w) { try { localStorage.setItem(COL_KEY, JSON.stringify(w)); } catch (_) {} }
function wireColumnResize() {
  const table = $("#trackTable"); if (!table || table.dataset.wired) return; table.dataset.wired = "1";
  const cg = $("#trackCols"); const ths = [...table.querySelectorAll("thead th")];
  let widths = loadColWidths();
  const apply = () => {
    cg.innerHTML = widths.map(w => `<col style="width:${Math.round(w)}px">`).join("");
    ths.forEach((th, i) => {
      if (!th.querySelector(".resizer")) {
        const rz = document.createElement("span"); rz.className = "resizer"; rz.title = "Drag to resize · double-click to reset"; th.appendChild(rz);
      }
      th.style.position = "sticky";
    });
  };
  apply();
  ths.forEach((th, i) => {
    const rz = th.querySelector(".resizer"); if (!rz) return;
    rz.addEventListener("pointerdown", ev => {
      ev.preventDefault(); ev.stopPropagation();
      const startX = ev.clientX, startW = widths[i] || th.getBoundingClientRect().width;
      document.body.classList.add("colresizing");
      const move = e => { widths[i] = Math.max(44, Math.min(520, startW + (e.clientX - startX))); apply(); };
      const up = () => { document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up); document.body.classList.remove("colresizing"); saveColWidths(widths); };
      document.addEventListener("pointermove", move); document.addEventListener("pointerup", up);
    });
    rz.addEventListener("dblclick", ev => { ev.preventDefault(); widths[i] = COL_DEFAULTS[i] || 120; saveColWidths(widths); apply(); });
  });
}
function wireProject(p) {
  const id = p.id, r0 = roleOf(p);
  routeSubs.push(onSnapshot(query(collection(db, "projects", id, "tracks"), orderBy("order")), snap => {
    pj.tracks = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => (a.order ?? 999) - (b.order ?? 999));
    pj.got.tracks = true;
    maybeSeed(id);
    afterPress("tracks", () => { paintTracks(); paintStats(); }); afterPress("album", paintPjView);
  }, e => { $("#rows").innerHTML = `<tr><td colspan="11" class="empty">${esc(errText(e))}<br>Publish the new firestore.rules, then reload.</td></tr>`; }));
  routeSubs.push(onSnapshot(query(collection(db, "projects", id, "proposals"), where("status", "==", "pending")), snap => {
    pj.proposals = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => tsOf(a) - tsOf(b));
    afterPress("tray", paintTray); afterPress("tracks", () => { paintTracks(); paintStats(); });
  }, () => {}));
  routeSubs.push(onSnapshot(query(collection(db, "projects", id, "songs"), orderBy("createdAt", "asc")), snap => {
    pj.songs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    pj.got.songs = true;
    afterPress("songs", paintProjectSongs); afterPress("tracks", () => { paintTracks(); paintStats(); }); afterPress("album", paintPjView);
  }, () => {}));
  $("#filters").onclick = ev => {
    const b = ev.target.closest("button[data-f]"); if (!b) return;
    pj.filter = b.dataset.f;
    document.querySelectorAll("#filters button").forEach(x => x.classList.toggle("on", x.dataset.f === pj.filter));
    paintTracks();
  };
  /* v31: Play starts the first track that has a file; Upload opens the same picker as the Song files card. */
  const playBtn = $("#pjPlay");
  if (playBtn) playBtn.onclick = () => { const b = $("#rows [data-playbtn]") || $("#songList [data-playbtn]"); if (b) b.click(); };
  const heroUp = $("#pjUpload");
  if (heroUp) heroUp.onclick = () => { const f = $("#songUploadFile"); if (f) f.click(); };
  const addBtn = $("#addSong");
  if (addBtn) addBtn.onclick = e => run(e.currentTarget, async () => { await addSongFlow(id); });
  $("#expCsv").onclick = () => downloadText(p.name.replace(/[^\w-]+/g,"-") + " song pool.csv", "text/csv", tracksTable().map(r => r.map(c => '"' + String(c).replace(/"/g,'""') + '"').join(",")).join("\n"));
  $("#expCopy").onclick = async e => {
    const txt = tracksTable().map(r => r.join("\t")).join("\n");
    try { await navigator.clipboard.writeText(txt); e.target.textContent = "Copied ✓"; }
    catch (_) { e.target.textContent = "Use Download CSV"; }
    setTimeout(() => { if (e.target.isConnected) e.target.textContent = "Copy table"; }, 2000);
  };
  $("#expPrint").onclick = () => window.print();
  const del = $("#delProj");
  if (del) del.onclick = async () => {
    if (!confirmClick(del, "Really delete? No undo")) return;
    try {
      await wipeProject(projects.find(x => x.id === id) || p);
      goProjectsDashboard(); toast("Project deleted.");
    }
    catch (err) { toast(errText(err), true); }
  };
  /* v30.8.13: bottom-of-page Leave for invited members (mirrors the Team
     card row button; same self-only write, rules-pinned). */
  const leaveBtn = $("#leaveProj");
  if (leaveBtn) leaveBtn.onclick = () => {
    if (!confirmClick(leaveBtn, "Leave?")) return;
    run(leaveBtn, async () => {
      const fresh = projects.find(x => x.id === id) || p;
      if (roleOf(fresh) === "owner") { toast("Owners can't leave — use Delete project.", true); return; }
      await updateDoc(doc(db, "projects", id), {
        members: (fresh.members || []).filter(x => x !== email),
        editors: (fresh.editors || []).filter(x => x !== email),
        admins: (fresh.admins || []).filter(x => x !== email)
      });
      toast(`You left “${fresh.name}”.`);
      goProjectsDashboard();
    });
  };
  wireColumnResize();
  void r0;
}
async function maybeSeed(id) {
  if (pj.seeded) return;
  const p = projects.find(x => x.id === id); if (!p) return;
  if (pj.tracks.length || p.tracksSeeded) { pj.seeded = true; return; }
  if (p.owner !== email) { pj.seeded = true; return; }
  const pname = String(p.name).trim().toUpperCase();
  const isExample = pname === "EXAMPLE"; /* v30.9.14: naming a project PEREGRINE no longer seeds anything - it starts blank like any other project; the falcon is only an icon easter egg (see renderProject) */
  if (!isExample) { pj.seeded = true; return; }
  pj.seeded = true;
  try {
    const seed = EXAMPLE_SEED;
    const checklist = EXAMPLE_CHECKLIST;
    const b = writeBatch(db);
    seed.forEach((row, i) => {
      const ref = doc(collection(db, "projects", id, "tracks"));
      b.set(ref, { ...row, order: i + 1, createdAt: serverTimestamp(), updatedBy: email });
    });
    b.update(doc(db, "projects", id), {
      tracksSeeded: true,
      checklist: checklist.map(text => ({ text, done: false })),
      checklistTitle: "Launch checklist"
    });
    await b.commit();
    toast("EXAMPLE loaded — 20 demo tracks, 12 chosen, mock checklist included.");
  } catch (e) { console.warn("seed", e); }
}
/* ---------- v11: project song files + covers ----------
   Audio lives in projects/{id}/songs (data URL, ≤SONG_MAX). A song linked
   to a tracklist row (trackId) renders in that row's audio strip; unlinked
   files list in the Song files card. Any song can be published as a single
   on the project owner's profile (copied to users/{owner}/singles + a song
   post). The project itself carries one coverURL. */
function trackById(tid) { return pj.tracks.find(t => t.id === tid) || null; }
function songLabel(s) {
  const t = s.trackId ? trackById(s.trackId) : null;
  return s.title || (t && t.t) || String(s.fileName || "").replace(/\.[^.]+$/, "") || "Untitled song";
}
function audioStripHTML(s, canEdit, focus = false) {
  /* v19: no inline player block (the Commander screenshot showed the old
     full-width strip). Just a small play button beside the title — playback
     goes to the shared bottom bar, like singles/posts. */
  const src = audioSrcOf(s);
  return `<div class="songfilerow${focus ? " focus" : ""}" data-songstrip="${esc(s.id)}" data-songfocus="${focus ? "1" : ""}">
    ${src ? spPlayBtnHTML(src, songLabel(s), JSON.stringify({ q: "project", pid: (curProject() || {}).id || "", sid: s.id })) : ""}
    <div class="grow"><b>${esc(songLabel(s))}</b><small>${esc(fmtSize(s.fileSize || 0))} · ${esc(s.fileName || "")}</small></div>
    ${canEdit ? `<span class="sf-acts"><button type="button" class="small" data-song-single="${esc(s.id)}">Publish as single</button><button type="button" class="small danger" data-song-del="${esc(s.id)}" aria-label="Remove file">Remove</button></span>` : ""}
    </div>`;
}
async function setSongCoverFlow(songId, file) {
  /* v21: per-file covers removed from Song files — covers now live on the
     PROJECT (project cover art) and on posted singles only. Kept as a no-op
     so nothing else in the app can resurrect a per-song cover write. */
  void songId; void file;
}
async function publishSongAsSingle(songId) {
  const song = pj.songs.find(s => s.id === songId); if (!song) return;
  const p = curProject(); if (!p) return;
  const owner = p.owner;
  try {
    /* v26: linked both ways (singleId/postId) so deleting the post OR the
       single removes both — no more zombies in the other collection. */
        const sRef = await addDoc(collection(db, "users", owner, "singles"), {
      title: songLabel(song), made: song.made || "", fileName: song.fileName || "", fileType: song.fileType || "", fileSize: song.fileSize || 0,
      dataUrl: song.dataUrl || "", audioUrl: song.audioUrl || "", storagePath: song.storagePath || "", coverURL: (song.coverURL || p.coverURL || ""), ownerEmail: owner, projectId: p.id, projectName: p.name,
      /* v30.9.2 parity: the single inherits the song's timed lyrics + art so
         the published single plays with cover, synced lyrics and pins. */
      lyrics: Array.isArray(song.lyrics) ? song.lyrics : [], lyricsText: song.lyricsText || "",
      createdAt: serverTimestamp()
    });
    if (owner === email) { try { const pRef = await addDoc(collection(db, "posts"), { kind: "song", authorEmail: owner, authorName: myName || owner, title: songLabel(song), text: "", made: song.made || "", fileName: song.fileName || "", fileType: song.fileType || "", fileSize: song.fileSize || 0, dataUrl: song.dataUrl || "", audioUrl: song.audioUrl || "", storagePath: song.storagePath || "", coverURL: (song.coverURL || p.coverURL || ""), lyrics: Array.isArray(song.lyrics) ? song.lyrics : [], lyricsText: song.lyricsText || "", singleId: sRef.id, likes: [], commentCount: 0, createdAt: serverTimestamp() }); try { await updateDoc(sRef, { postId: pRef.id }); } catch (_) {} } catch (_) {} }
    toast("Published as a single on the project owner's profile.");
  } catch (err) { toast(errText(err), true); }
}
function wireSongStripActions(rootEl, p, canEdit) {
  wirePlayer(rootEl); /* v14: dark players in track strips + standalone list */
  rootEl.querySelectorAll("[data-song-single]").forEach(b => b.onclick = async () => { await run(b, () => publishSongAsSingle(b.dataset.songSingle)); });
  rootEl.querySelectorAll("[data-song-del]").forEach(b => b.onclick = async () => {
    if (!confirmClick(b, "Remove file?")) return;
    try { const gone = pj.songs.find(x => x.id === b.dataset.songDel); await deleteDoc(doc(db, "projects", p.id, "songs", b.dataset.songDel)); /* v26: Storage file goes too — but only if nothing else (a published single/post) still references it. */ if (gone && gone.storagePath) await deleteStoredPaths([gone.storagePath]); spPurgeQueueForSong({ songId: b.dataset.songDel, src: gone ? (gone.audioUrl || gone.dataUrl || "") : "" }); /* v30.9.16: a removed file must stop haunting the player queue */ toast("Song file removed."); }
    catch (err) { toast(errText(err), true); }
  });
}
function paintProjectSongs() {
  const slot = $("#projectSongsSlot"); if (!slot) return;
  const p = curProject(); if (!p) return;
  const r = roleOf(p), canEdit = r === "owner" || r === "admin" || r === "editor";
  const orphans = pj.songs.filter(s => !s.trackId || !trackById(s.trackId));
  /* v20: ONE dropdown drives the whole card (the Commander's screenshot: the
     pick said INTRO while the block underneath showed OFF THE METER).
       · "Attach uploads to" — the TRACK a new upload lands on (or Unlinked).
       · The file list below shows every file as a slim row (▶ + title +
         Cover/Publish/Remove), no cover thumb, and changing the dropdown
         highlights the row for the file on that track. State lives in
         pj.songPick (trackId | "__none" | "all") and survives re-renders,
         so a snapshot repaint never resets your pick back to song #1. */
  if (pj.songPick === undefined) pj.songPick = "all";
  const playBtn = $("#pjPlay"); if (playBtn) playBtn.disabled = !pj.songs.some(s => audioSrcOf(s));
  const attachedList = pj.songs.filter(s => s.trackId && trackById(s.trackId));
  const pick = pj.songPick;
  const trackOpts = pj.tracks.map(t => `<option value="${esc(t.id)}"${t.id === pick ? " selected" : ""}>${esc(t.t || "Untitled track")}</option>`).join("");
  const visibleSongs = pick === "all" ? [...orphans, ...attachedList]
    : pick === "__none" ? orphans
    : [...orphans, ...attachedList.filter(s => s.trackId === pick)];
  const focusId = pick !== "all" && pick !== "__none" ? (attachedList.find(s => s.trackId === pick) || {}).id : "";
  slot.innerHTML = `<div class="card flush" style="margin-top:16px"><h2>Song files <small>${pj.songs.length} attached</small></h2>
    <div style="display:flex;gap:9px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
      <label class="files-for"><span>Show</span>
        <select id="songAttachTrack" aria-label="Show files for track">${pj.tracks.length ? `<option value="all"${pick === "all" ? " selected" : ""}>All files (${pj.songs.length})</option>${trackOpts}<option value="__none"${pick === "__none" ? " selected" : ""}>Not on a track (${orphans.length})</option>` : '<option value="all">All files</option>'}</select>
      </label>
      ${canEdit ? `<button type="button" id="songUploadBtn" class="hot">Upload MP3s</button>
      <input type="file" id="songUploadFile" multiple accept="audio/mpeg,.mp3" style="display:none" aria-label="Song file (MP3)">
      <span class="note" style="margin:0">MP3 only, up to ${esc(fmtSize(SONG_MAX))} each. Pick several, or drop them anywhere on this page. ${r === "owner" ? "Files match tracks by name, and new names become new tracks." : "Files match tracks by name; the rest stay unlinked."}</span>` : ""}
    </div>
    <div id="songList" data-songlist>${visibleSongs.length ? visibleSongs.map(s => audioStripHTML(s, canEdit, s.id === focusId)).join("") : `<div class="empty">${canEdit ? "No song file for this pick yet — upload one above." : "No song files."}</div>`}</div>
  </div>`;
  const pickSel = slot.querySelector("#songAttachTrack");
  if (pickSel) pickSel.onchange = () => { pj.songPick = pickSel.value; paintProjectSongs(); };
  const upBtn = slot.querySelector("#songUploadBtn"), upFile = slot.querySelector("#songUploadFile");
  if (upBtn && upFile) upBtn.onclick = () => upFile.click();
  if (upFile) upFile.onchange = async () => {
    const files = [...(upFile.files || [])]; upFile.value = "";
    if (files.length) await run(upBtn, () => addSongFiles(p, files));
  };
  wireSongStripActions(slot, p, canEdit);
}
/* v31: one lane for the picker and drag-and-drop. With one track picked, a
   single file goes on that track. Otherwise files match tracks by name, and
   for the owner an unknown name becomes a new track with its length filled in. */
const songKey = s => String(s || "").replace(/\.[^.]+$/, "").toLowerCase().replace(/[_\-\s]+/g, " ").replace(/^\d{1,2}[.)]? (?=\S)/, "").trim();
function fileSeconds(file) {
  return new Promise(res => {
    const a = new Audio(), u = URL.createObjectURL(file);
    const done = v => { clearTimeout(t); URL.revokeObjectURL(u); res(v); };
    const t = setTimeout(() => done(0), 4000);
    a.preload = "metadata"; a.onloadedmetadata = () => done(isFinite(a.duration) ? a.duration : 0); a.onerror = () => done(0); a.src = u;
  });
}
/* A track's BPM and key, worked out after the upload so nobody waits for it. Only ever fills a blank: what someone typed stays. */
let earLine = Promise.resolve(), earsBusy = 0, earsDid = [];
function songFacts(p, tid, file, len, given) {
  const ref = doc(db, "projects", p.id, "tracks", tid), me = email, blank = v => !String(v || "").trim(), now = async () => { const s = await getDoc(ref); return s.exists() ? s.data() : null; }; earsBusy++;
  earLine = earLine.then(async () => {
    let t = await now(); if (!t || (!blank(t.bpm) && !blank(t.k))) return; const h = given && given.bpm && given.k ? given : { ...await (await part("song-ears")).hear(file, len), ...(given && given.bpm ? { bpm: given.bpm } : {}), ...(given && given.k ? { k: given.k } : {}) };
    t = await now(); if (!t || me !== email) return; const set = { ...(h.bpm && blank(t.bpm) ? { bpm: h.bpm } : {}), ...(h.k && blank(t.k) ? { k: h.k } : {}) }; if (!Object.keys(set).length) return;
    await updateDoc(ref, { ...set, updatedBy: email, updatedAt: serverTimestamp() }); if (!given && !h.named) earsDid.push({ ref, set, t: t.t || "It" });
  }).catch(e => console.warn("tempo and key:", e.message || e)).then(() => {
    if (--earsBusy || !earsDid.length) return; const did = earsDid, one = did[0].set; earsDid = [];
    toastUndo(did.length === 1 ? `${did[0].t} sounds like ${[one.bpm && one.bpm + " BPM", one.k].filter(Boolean).join(", ")}.` : `BPM and key filled in for ${did.length} songs.`, { ms: 9000, onUndo: () => Promise.all(did.map(d => updateDoc(d.ref, { ...Object.fromEntries(Object.keys(d.set).map(k => [k, ""])), updatedBy: email, updatedAt: serverTimestamp() }))).catch(e => toast(errText(e), true)) });
  });
}
document.addEventListener("focusin", e => { const i = e.target; if (i && i.matches && i.matches('input[data-k="bpm"]') && !i.disabled && i.value) part("song-ears").then(m => { if (document.activeElement === i) m.halves(i); }).catch(() => {}); });
/* What the Studio page needs from here. */
let studioMod = null; const studioPart = () => studioMod ||= part("from-studio").catch(e => { studioMod = null; throw e; });
const studioKit = () => ({
  esc, run, clock: fmt, play: spIco(SP_PLAY), pause: spIco(SP_PAUSE), hush: () => { const a = $("#spAudio"); if (a && !a.paused) a.pause(); },
  projects: () => projects.filter(p => hasEditRole(p)).map(p => ({ id: p.id, name: p.name || "Untitled", cover: safeUrl(p.coverURL || ""), note: roleOf(p) === "owner" ? "Yours" : "With " + displayLabel(p.owner) })),
  put: async (to, file, title, facts) => {
    needNet(); let p = projects.find(q => q.id === to);
    if (to === "new") { const d = { name: title.slice(0, 80), owner: email, members: [email], editors: [email], admins: [], splitRules: { artist: defaultArtistFor({ owner: email }), artistPct: 50, artistFeatPct: 25, featPct: 25 }, createdAt: serverTimestamp() }, ref = await addDoc(collection(db, "projects"), d); p = { id: ref.id, ...d }; }
    if (!p) throw new Error("That project isn't there any more.");
    const tracks = to === "new" ? [] : (await getDocs(collection(db, "projects", p.id, "tracks"))).docs.map(d => ({ id: d.id, ...d.data() })), same = tracks.find(t => songKey(t.t) === songKey(title));
    if (same) await songKit().addVersion(p, same, file, facts); else if (!await addSongFiles(p, [file], { tracks, facts })) throw new Error("It didn't upload. Try again.");
    return { id: p.id, name: p.name || "Untitled" };
  }
});
let songUploadBusy = false;
async function addSongFiles(p, files, o = {}) {
  if (songUploadBusy) { toast("Hold on — the last upload is still going.", true); return; }
  songUploadBusy = true;
  const owner = roleOf(p) === "owner", pick = o.tracks ? "all" : pj.songPick, failed = []; let ok = 0;
  const tracks = o.tracks || (pj.id === p.id ? pj.tracks.slice() : []);
  let order = tracks.reduce((m, t) => Math.max(m, t.order || 0), 0);
  try {
    for (const f of files) {
      try {
        const len = await fileSeconds(f);
        const prepared = await prepareSongFile(f, `projects/${p.id}/songs`, null);
        const name = prepared.fileName.replace(/\.[^.]+$/, "").replace(/_+/g, " ").trim();
        let track = null;
        if (pick && pick !== "all" && pick !== "__none" && files.length === 1) track = tracks.find(t => t.id === pick) || null;
        else if (pick !== "__none") {
          track = tracks.find(t => songKey(t.t) === songKey(name)) || null;
          if (!track && owner) {
            const fresh = { t: name.slice(0, 120), p: "", f: "", bpm: "", k: "", len: len ? fmt(len) : "", s: "Being made", pick: "Maybe", order: ++order };
            const tRef = await addDoc(collection(db, "projects", p.id, "tracks"), { ...fresh, createdAt: serverTimestamp(), updatedBy: email });
            track = { id: tRef.id, ...fresh }; tracks.push(track);
          }
        }
        if (track && owner && len && !String(track.len || "").trim()) await updateDoc(doc(db, "projects", p.id, "tracks", track.id), { len: fmt(len), updatedBy: email, updatedAt: serverTimestamp() });
        await addDoc(collection(db, "projects", p.id, "songs"), { ...prepared, title: (track && track.t) || name, trackId: track ? track.id : null, projectId: p.id, coverURL: "", uploadedBy: email, uploadedByName: myName || email, createdAt: serverTimestamp() });
        ok++; if (track && owner) songFacts(p, track.id, f, len, o.facts);
      } catch (e) { console.error(e); failed.push(errText(e)); }
    }
  } finally { songUploadBusy = false; }
  if (failed.length) toast(`${ok} of ${files.length} uploaded. ${failed[0]}`, true);
  else toast(ok === 1 ? "Song uploaded." : `${ok} songs uploaded.`);
  return ok;
}
/* Drop MP3s anywhere on a project page. */
const dropProject = ev => {
  if (![...((ev.dataTransfer && ev.dataTransfer.types) || [])].includes("Files")) return null;
  const v = $("#view"), p = v && v.dataset.pid && parts()[0] === "p" ? curProject() : null;
  return p && hasEditRole(p) ? p : null;
};
document.addEventListener("dragover", ev => { if (dropProject(ev)) { ev.preventDefault(); document.body.classList.add("dropping"); } });
document.addEventListener("dragleave", ev => { if (!ev.relatedTarget) document.body.classList.remove("dropping"); });
document.addEventListener("drop", ev => {
  document.body.classList.remove("dropping");
  const p = dropProject(ev); if (!p) return;
  ev.preventDefault();
  const files = [...ev.dataTransfer.files]; if (files.length) void addSongFiles(p, files);
});
function paintProjectCover() {
  const slot = $("#projCoverSlot"); if (!slot) return;
  const p = curProject(); if (!p) return;
  const canEdit = hasEditRole(p);
  slot.innerHTML = `<div class="projcover-edit">${coverHTML(p)}
    ${canEdit ? `<input type="file" id="projCoverFile" accept="image/*" style="display:none" aria-label="Project cover file">
      <button type="button" class="small" id="projCoverUpload">${p.coverURL ? "Change cover" : "Add cover"}</button>
      <details class="cover-more"><summary>Use a link${p.coverURL ? " or remove" : ""}</summary>
        <input type="text" id="projCoverUrl" placeholder="https://…" value="${esc(p.coverURL || "")}" aria-label="Project cover URL">
        <button type="button" class="small hot" id="projCoverSave">Save cover</button>
        ${p.coverURL ? `<button type="button" class="small danger" id="projCoverRemove">Remove cover</button>` : ""}</details>` : ""}
  </div>`;
  const up = slot.querySelector("#projCoverUpload"), fi = slot.querySelector("#projCoverFile");
  if (up && fi) up.onclick = () => fi.click();
  /* v19 — two cover bugs, both fixed at the root:
     (1) STALE PREVIEW: paintProjectCover() re-renders on every realtime
         snapshot of the projects list. If the FIRST snapshot after the
         upload lands BEFORE the coverURL write commits (or the "light"
         paint is skipped), the box re-rendered blank and the new cover
         preview never appeared until refresh. Fix: paint the new cover
         IMMEDIATELY after a successful save/upload (optimistic local
         update), then let the snapshot repaint confirm it. Also re-point
         the URL input so it shows the saved URL without a refresh.
     (2) SAVE WIPES IT: when the (stale) URL box reads empty, Save used to
         write coverURL:"". v18 toasted instead, but the stale/blank box made
         the whole control feel broken. Now: Save is a pure setter — it only
         ever writes a non-empty, validated URL; an empty box is a friendly
         no-op toast and NEVER touches the stored cover. Removal is only via
         the explicit Remove cover button. */
  const saveCoverUrl = async url => {
    const clean = safeUrl(String(url || "").trim());
    if (!clean) { toast("Paste an image URL (https://…) or use Upload image — your current cover is unchanged.", true); return false; }
    if (roleOf(p) === "editor" || roleOf(p) === "admin") {
      await submitProposal(p, { type: "cover", trackId: null, data: { coverURL: clean }, summary: "Set project cover" });
      return true;
    }
    await updateDoc(doc(db, "projects", p.id), { coverURL: clean });
    p.coverURL = clean; /* optimistic: the very same object the previews read */
    paintProjectCover(); /* instant repaint — no waiting for the snapshot */
    toast("Project cover saved.");
    return true;
  };
  const saveBtn = slot.querySelector("#projCoverSave");
  if (saveBtn) saveBtn.onclick = e => run(e.currentTarget, async () => {
    const inp = slot.querySelector("#projCoverUrl");
    await saveCoverUrl(inp ? inp.value : "");
  });
  if (fi) fi.onchange = async () => { const f = fi.files && fi.files[0]; fi.value = ""; if (!f) return;
    await run(saveBtn, async () => {
      const prepped = await prepareCover(f);
      const url = await uploadCover(prepped, `covers/projects/${p.id}`, slot);
      if (!url) throw new Error("Upload returned no URL — try again, or paste an image URL instead.");
      /* instant preview from the just-uploaded blob, then save */
      const preview = slot.querySelector(".projcover-edit .songcover, .projcover-edit .emptycover");
      if (preview) {
        const img = document.createElement("img");
        img.className = "songcover"; img.src = url; img.alt = ""; img.referrerPolicy = "no-referrer";
        preview.replaceWith(img);
      }
      const inp = slot.querySelector("#projCoverUrl"); if (inp) inp.value = url;
      await saveCoverUrl(url); /* validates (Storage URLs pass), writes, repaints with the saved URL */
    }); };
  /* v18: removing a cover is now its own explicit button (confirm-gated) —
     Save cover can no longer clear it by accident. */
  const rmBtn = slot.querySelector("#projCoverRemove");
  if (rmBtn) rmBtn.onclick = () => {
    if (!confirmClick(rmBtn, "Remove cover?")) return;
    void (async () => {
      if (roleOf(p) === "owner") {
        try { const oldCover = p.coverURL; await updateDoc(doc(db, "projects", p.id), { coverURL: "" }); p.coverURL = ""; paintProjectCover(); toast("Cover removed."); /* v26: the removed (our-bucket) cover file goes too */ { const cp = bucketPathOf(oldCover); if (cp) void deleteStoredPaths([cp]); } }
        catch (err) { toast(errText(err), true); }
      } else {
        await submitProposal(p, { type: "cover", trackId: null, data: { coverURL: "" }, summary: "Remove project cover" });
      }
    })();
  };
}
function curProject() { return projects.find(x => x.id === pj.id); }
function tracksTable() {
  const R = splitRulesFor(curProject());
  const head = ['#','Track','Producer(s)','Feature','BPM','Key','Length','Status','Pick',R.artist + ' %','Splits'];
  return [head].concat(pj.tracks.map((r,i) => { const sp = splitsFor(r, R); return [i+1, r.t||"", r.p||"", r.f||"", r.bpm||"", r.k||"", r.len||"", r.s||"", r.pick||"", sp[R.artist] ?? "", Object.entries(sp).map(([n,v]) => n + " " + (+v.toFixed(1)) + "%").join("; ")]; }));
}
function downloadText(name, type, text) {
  try { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
  catch (e) { toast("Download blocked — use Copy table instead.", true); }
}
function paintTracks() {
  const tb = $("#rows"); if (!tb) return;
  const p = curProject(); if (!p) return;
  const r = roleOf(p), canEdit = r === "owner" || r === "admin" || r === "editor";
  /* v31: a repaint keeps the cell you're typing in, with its text and cursor. */
  const cell = document.activeElement && tb.contains(document.activeElement) && document.activeElement.matches("input[data-k]") ? document.activeElement : null;
  const keep = cell && { id: cell.closest("tr").dataset.tid, k: cell.dataset.k, v: cell.value, dirty: !!cell.dataset.dirty || cell.value !== cell.defaultValue, a: cell.selectionStart, b: cell.selectionEnd };
  const keepRow = keep && pj.tracks.find(t => t.id === keep.id);
  const pendingIds = new Set(pj.proposals.filter(x => x.trackId).map(x => x.trackId));
  const openRows = pj.openRows || (pj.openRows = new Set()); /* v31.1.0: rows unfolded on a phone */
  if (!pj.tracks.length) {
    tb.innerHTML = `<tr><td colspan="11"><div class="empty">${"Pool is empty." /* v30.9.14: the PEREGRINE seed is gone, so there is no "loading the original pool" state anymore */}${canEdit ? ' Press <b>+ Add song</b> to start.' : ""}</div></td></tr>`;
  } else {
    tb.innerHTML = "";
    pj.tracks.forEach((row, i) => {
      if (pj.filter !== "all" && row.pick !== pj.filter) return;
      const tr = document.createElement("tr");
      tr.dataset.tid = row.id;
      tr.className = (row.pick || "Maybe").toLowerCase() === "cut" ? "cutrow cut" : (row.pick || "").toLowerCase();
      if (pendingIds.has(row.id)) tr.classList.add("pendingprop");
      if (openRows.has(row.id)) tr.classList.add("open");
      const rules = splitRulesFor(p);
      const sp = splitsFor(row, rules);
      const locked = !canEdit;
      /* v19: a tiny play button right after the title when this track has a
         song file — playback hands off to the shared bottom bar. The old
         full-width audio strip row under the track is GONE; file management
         (cover / publish as single / remove) lives in the Song files card. */
      const rowSongs = pj.songs.filter(s => s.trackId === row.id);
      const rowPlay = rowSongs.map(s => { const src = audioSrcOf(s); return src ? spPlayBtnHTML(src, songLabel(s), JSON.stringify({ q: "project", pid: p.id, sid: s.id })) : ""; }).join("");
      tr.innerHTML = `<td class="num">${i+1}</td>
        <td class="title"><span class="titlecell"><input data-k="t" value="${esc(row.t)}" ${locked ? "disabled" : ""} aria-label="Track title">${rowPlay}<a class="sg-open small" href="#/p/${esc(p.id)}/song/${esc(row.id)}" aria-label="Open the song page for ${esc(row.t || "track")}">Open</a><button type="button" class="trkmore" aria-expanded="${openRows.has(row.id)}" aria-label="Details for ${esc(row.t || "track")}">${ico("down")}</button></span></td>
        <td><input data-k="p" value="${esc(row.p)}" ${locked ? "disabled" : ""} aria-label="Producers"></td>
        <td><input data-k="f" value="${esc(row.f)}" placeholder="none" ${locked ? "disabled" : ""} aria-label="Feature"></td>
        <td style="width:64px"><input data-k="bpm" value="${esc(row.bpm)}" ${locked ? "disabled" : ""} aria-label="BPM"></td>
        <td style="width:86px"><input data-k="k" value="${esc(row.k)}" ${locked ? "disabled" : ""} aria-label="Key"></td>
        <td style="width:76px"><input data-k="len" value="${esc(row.len)}" placeholder="m:ss" ${locked ? "disabled" : ""} aria-label="Length"></td>
        <td style="width:190px"><select data-k="s" ${locked ? "disabled" : ""} aria-label="Status">${STATUSES.map(s => `<option${s === row.s ? " selected" : ""}>${esc(s)}</option>`).join("")}</select></td>
        <td><div class="pick">${['Keep','Maybe','Cut'].map(pk => `<button class="${pk[0].toLowerCase()}${row.pick === pk ? " on" : ""}" data-pick="${pk}" ${locked ? "disabled" : ""}>${pk}</button>`).join("")}</div></td>
        <td class="split" data-split>${Object.entries(sp).map(([n,v]) => n === rules.artist ? `<em>${esc(n)} ${+v.toFixed(1)}</em>` : `${esc(n)} ${+v.toFixed(1)}`).join(" · ")}</td>
        <td${canEdit ? ' class="delcell"' : ""}>${pendingIds.has(row.id) ? '<span class="prowtag">approval</span>' : ""}${canEdit ? `<button class="del" title="Remove track" aria-label="Remove ${esc(row.t || "track")}">✕</button>` : ""}</td>`;
      tr.querySelectorAll("[data-k]").forEach(el => {
        el.addEventListener("input", () => { row[el.dataset.k] = el.value; paintStats(); const cell = tr.querySelector("[data-split]"); if (cell) { const s2 = splitsFor(row, splitRulesFor(p)); cell.innerHTML = Object.entries(s2).map(([n,v]) => n === splitRulesFor(p).artist ? `<em>${esc(n)} ${+v.toFixed(1)}</em>` : `${esc(n)} ${+v.toFixed(1)}`).join(" · "); } });
        el.addEventListener("change", () => { if (el.matches("input")) { el.defaultValue = el.value; delete el.dataset.dirty; } saveTrackField(p, row, el.dataset.k, el.value); });
      });
      tr.querySelectorAll("[data-pick]").forEach(b => b.onclick = () => saveTrackField(p, row, "pick", b.dataset.pick));
      const more = tr.querySelector(".trkmore");
      more.onclick = () => { const on = tr.classList.toggle("open"); more.setAttribute("aria-expanded", String(on)); if (on) openRows.add(row.id); else openRows.delete(row.id); };
      const delBtn = tr.querySelector(".del");
      if (delBtn) delBtn.onclick = () => deleteTrackFlow(p, row, delBtn);
      tb.appendChild(tr);
    });
    if (!tb.children.length) tb.innerHTML = `<tr><td colspan="11"><div class="empty">No ${esc(pj.filter)} tracks.</div></td></tr>`;
  }
  if (keepRow) {
    const again = tb.querySelector(`tr[data-tid="${CSS.escape(keep.id)}"] [data-k="${keep.k}"]`);
    if (again) {
      again.focus({ preventScroll: true });
      if (keep.dirty) { again.dataset.dirty = "1"; again.value = keep.v; keepRow[keep.k] = keep.v; again.addEventListener("blur", () => { if (again.isConnected && again.dataset.dirty && again.value === keep.v) saveTrackField(p, keepRow, keep.k, keep.v); }, { once: true }); }
      try { again.setSelectionRange(keep.a, keep.b); } catch (_) {}
    }
  }
  wirePlayer(tb); /* v19: wire the in-title play buttons to the bottom bar */
}
async function saveTrackField(p, row, key, value) {
  const r = roleOf(p);
  const data = { [key]: value };
  if (r === "owner") {
    try { await updateDoc(doc(db, "projects", p.id, "tracks", row.id), { ...data, updatedBy: email, updatedAt: serverTimestamp() }); }
    catch (err) { toast(errText(err), true); }
  } else if (r === "editor" || r === "admin") {
    await submitProposal(p, { type: "edit", trackId: row.id, data: { t: row.t||"", p: row.p||"", f: row.f||"", bpm: row.bpm||"", k: row.k||"", len: row.len||"", s: row.s||"", pick: row.pick||"Maybe" }, summary: `Edit “${row.t || "track"}” — ${key} → “${value || "—"}”` });
  }
}
async function addSongFlow(id) {
  const p = curProject(); if (!p) return;
  const fresh = { t: "NEW SONG", p: "", f: "", bpm: "", k: "", len: "", s: "Not made", pick: "Maybe", order: (pj.tracks.reduce((m,t) => Math.max(m, t.order||0), 0) + 1) };
  if (roleOf(p) === "owner") {
    try { await addDoc(collection(db, "projects", id, "tracks"), { ...fresh, createdAt: serverTimestamp(), updatedBy: email }); }
    catch (err) { toast(errText(err), true); }
  } else {
    await submitProposal(p, { type: "add", trackId: null, data: fresh, summary: "Add new song “NEW SONG” to the pool" });
  }
}
async function deleteTrackFlow(p, row, btn) {
  if (!confirmClick(btn, "Sure?")) return;
  const r = roleOf(p);
  if (r === "owner") {
    try { needNet(); await (await songPage).wipeSong(songKit(), p.id, row.id); await deleteDoc(doc(db, "projects", p.id, "tracks", row.id)); toast("Track removed."); }
    catch (err) { toast(errText(err), true); }
  } else {
    await submitProposal(p, { type: "delete", trackId: row.id, data: { t: row.t||"" }, summary: `Remove “${row.t || "track"}” from the pool` });
  }
}
async function submitProposal(p, prop) {
  try {
    await addDoc(collection(db, "projects", p.id, "proposals"), { ...prop, by: email, byName: myName || email, status: "pending", createdAt: serverTimestamp() });
    toast("Sent to the project owner for approval.");
  } catch (err) { toast(errText(err), true); }
}
/* ---------- v14: editable track target (owner saves, editors propose) ----------
   Target lives on the project doc: targetMin/targetMax (defaults 10/12).
   Owners set it inline; editors' changes ride the same proposal tray as
   split rules and track edits. */
function targetRange(p) {
  const mn = Number(p && p.targetMin), mx = Number(p && p.targetMax);
  const lo = (isFinite(mn) && mn > 0) ? Math.round(mn) : 10;
  const hi = (isFinite(mx) && mx >= lo) ? Math.round(mx) : 12;
  return { lo, hi };
}
function targetHTML(p, role) {
  const { lo, hi } = targetRange(p);
  const label = lo === hi ? `${lo} tracks` : `${lo}–${hi} tracks`;
  /* v24: the hidden form now uses a class, not an inline style. v23 hid it with
     style="display:none" and toggled by reading that style — but the `.inline`
     class sets display:flex, so after the first paint the inline style and the
     computed style disagreed and the toggle could set "none" forever: edit
     looked clickable, nothing opened. Class toggle can never desync. */
  if (role === "owner") return `<b id="targetLabel">${esc(label)}</b> <button type="button" class="link" id="targetEditBtn" title="Change the track target">Edit</button><form id="targetForm" class="inline target-form" style="margin:6px 0 0"><label style="margin:0">Min tracks<input id="targetMin" type="number" min="1" max="99" value="${lo}" style="width:80px"></label><label style="margin:0">Max tracks<input id="targetMax" type="number" min="1" max="99" value="${hi}" style="width:80px"></label><button type="submit" class="small hot">Save target</button><button type="button" class="small" id="targetCancel">Cancel</button></form>`;
  if (role === "editor") return `<b>${esc(label)}</b> <button type="button" class="link" id="targetEditBtn" title="Suggest a different target to the owner">Suggest</button><form id="targetForm" class="inline target-form" style="margin:6px 0 0"><label style="margin:0">Min tracks<input id="targetMin" type="number" min="1" max="99" value="${lo}" style="width:80px"></label><label style="margin:0">Max tracks<input id="targetMax" type="number" min="1" max="99" value="${hi}" style="width:80px"></label><button type="submit" class="small hot">Suggest</button><button type="button" class="small" id="targetCancel">Cancel</button></form>`;
  return `<b>${esc(label)}</b>`;
}
function wireTarget(p, role) {
  const btn = $("#targetEditBtn"); if (!btn) return;
  /* v25: delegation on the wrapper — survives renderProject repaints and the
     wrap.innerHTML swaps after save. Only one listener (guarded). */
  const wrapEl = $("#targetWrap") || btn.parentElement;
  if (wrapEl && !wrapEl.dataset.targetWired) {
    wrapEl.dataset.targetWired = "1";
    wrapEl.addEventListener("click", ev => {
      if (ev.target.closest("#targetEditBtn")) {
        const f = $("#targetForm"); if (!f) return;
        const open = f.classList.toggle("target-open");
        if (open) { const m = $("#targetMin"); if (m) m.focus(); }
      }
    });
  }
  const cancel = $("#targetCancel");
  if (cancel) cancel.onclick = () => { const f = $("#targetForm"); if (f) f.classList.remove("target-open"); };
  const form = $("#targetForm");
  if (!form) return;
  form.onsubmit = async ev => {
    ev.preventDefault();
    const lo = Math.max(1, Math.round(Number($("#targetMin").value) || 10));
    const hi = Math.max(lo, Math.round(Number($("#targetMax").value) || lo));
    if (role === "owner") {
      await run(form.querySelector("button[type=submit]"), async () => {
        try {
          await updateDoc(doc(db, "projects", p.id), { targetMin: lo, targetMax: hi, updatedBy: email, updatedAt: serverTimestamp() });
          p.targetMin = lo; p.targetMax = hi;
          const wrap = $("#targetWrap"); if (wrap) wrap.innerHTML = targetHTML(p, role);
          wireTarget(p, role); paintStats();
          toast(`Target set to ${lo}–${hi} tracks.`);
        } catch (err2) { toast(errText(err2), true); }
      });
      return;
    }
    await run(form.querySelector("button[type=submit]"), async () => {
      try {
        await addDoc(collection(db, "projects", p.id, "proposals"), {
          type: "target", label: `Change target to ${lo}–${hi} tracks`,
          targetMin: lo, targetMax: hi,
          byEmail: email, byName: myName || email, createdAt: serverTimestamp()
        });
        form.classList.remove("target-open");
        toast("Target change sent to the owner for approval.");
      } catch (err2) { toast(errText(err2), true); }
    });
  };
}
function paintStats() {
  const kept = pj.tracks.filter(r => r.pick === "Keep"), n = kept.length;
  const set = (id, v) => { const el = $("#" + id); if (el) el.textContent = v; };
  /* v14: honest colouring against THIS project's editable target. */
  const { lo: tLo, hi: tHi } = targetRange(curProject());
  const mk = $("#mKeep"); if (mk) mk.className = "v " + (n >= tLo && n <= tHi ? "ok-t" : n > tHi ? "bad-t" : "warn-t");
  set("mKeep", n);
  set("mKeepH", n < tLo ? `Need ${tLo-n}–${tHi-n} more to hit ${tLo}–${tHi}` : n > tHi ? `${n-tHi} over the max of ${tHi}` : `In the ${tLo}–${tHi} sweet spot`);
  const bar = $("#mKeepBar"); if (bar) bar.style.width = Math.min(100, n / (tHi + 2) * 100) + "%"; /* v31: scales to this project's target */
  document.querySelectorAll("#mKeepBar ~ b").forEach((b, i) => { b.style.left = ((i ? tHi : tLo) / (tHi + 2) * 100) + "%"; });
  let known = 0, est = 0; kept.forEach(r => { const s = secs(r.len); if (s == null) est++; else known += s; });
  set("mLen", (est ? "~" : "") + fmt(known + est*AVG));
  set("mLenH", est ? `${est} without a length yet, estimated at 2:39 each` : kept.length ? "All lengths entered" : "Nothing kept yet");
  set("mPool", pj.tracks.length);
  set("mPoolH", `${pj.tracks.filter(r => r.pick === "Maybe").length} maybe · ${pj.tracks.filter(r => r.pick === "Cut").length} cut`);
  set("mTodo", pj.tracks.filter(r => ['Not made','Being made','Not uploaded'].includes(r.s)).length);
  const sh = $("#shares"); if (!sh) return;
  const list = pj.tracks.filter(r => r.pick !== "Cut");
  const R = splitRulesFor(curProject());
  const prod = {}, feat = {};
  list.forEach(r => { const sp = splitsFor(r, R), f = String(r.f||"").trim(); Object.entries(sp).forEach(([k,v]) => { if (k === R.artist || k === 'Producer TBC') return; const bin = (k === f) ? feat : prod; (bin[k] = bin[k] || []).push([r.t, v]); }); });
  sh.innerHTML = "";
  const block = (title, obj) => {
    const e = Object.entries(obj); if (!e.length) return;
    sh.insertAdjacentHTML("beforeend", `<div class="grp">${title}</div>`);
    e.sort((a,b) => b[1].length - a[1].length).forEach(([k,ts]) => {
      sh.insertAdjacentHTML("beforeend", `<div class="person"><div class="pn-t">${esc(k)} <small>${ts.length} track${ts.length > 1 ? "s" : ""}</small></div><div class="pt">${ts.map(([t,v]) => `<span>${esc(t)} <b>${+v.toFixed(1)}%</b></span>`).join("")}</div></div>`);
    });
  };
  block("Producers", prod); block("Features", feat);
  if (!sh.innerHTML) sh.innerHTML = '<div class="note">No producers or features yet.</div>';
}

/* ---------- checklist helpers ---------- */
function checklistTitleFor(p) {
  if (p.checklistTitle && String(p.checklistTitle).trim()) return String(p.checklistTitle).trim();
  const n = String(p.name || "").trim().toUpperCase();
  if (n === "EXAMPLE") return "Launch checklist";
  if (n === "PEREGRINE") return "Checklist"; /* v30.9.14: PEREGRINE is just a name now - no special checklist title */
  return "Project checklist";
}
function currentChecklist(p) {
  if (Array.isArray(p.checklist) && p.checklist.length) return p.checklist;
  const n = String(p.name || "").trim().toUpperCase();
  if (n === "PEREGRINE") return []; /* v30.9.14: a project named PEREGRINE starts with a blank checklist, like any other new project */
  if (n === "EXAMPLE") return EXAMPLE_CHECKLIST.map(text => ({ text, done: false }));
  return [];
}
async function saveChecklist(p, next, opts = {}) {
  const clean = (Array.isArray(next) ? next : []).filter(c => c && String(c.text || "").trim()).map(c => ({ text: String(c.text).trim().slice(0, 220), done: !!c.done }));
  const title = String(opts.title ?? (p.checklistTitle || checklistTitleFor(p))).trim().slice(0, 80) || "Project checklist";
  const summary = opts.summary || "Checklist update";
  const r = roleOf(p);
  if (r === "owner") {
    try { await updateDoc(doc(db, "projects", p.id), { checklist: clean, checklistTitle: title }); toast("Checklist saved."); }
    catch (err) { toast(errText(err), true); }
  } else if (r === "editor" || r === "admin") {
    await submitProposal(p, { type: "checklist", trackId: null, data: { checklist: clean, checklistTitle: title }, summary });
  }
}
function paintSplitRules() {
  const view = $("#splitRulesView"); if (!view) return;
  const p = curProject(); if (!p) return;
  const r = roleOf(p), canEdit = r === "owner" || r === "admin" || r === "editor";
  const R = splitRulesFor(p);
  view.innerHTML = `
    <div><b>1 producer</b><span>${esc(R.artist)} ${+R.artistPct.toFixed(1)} · producer ${+R.prodPct.toFixed(1)}</span></div>
    <div><b>2+ producers</b><span>${esc(R.artist)} ${+R.artistPct.toFixed(1)} · producers split ${+R.prodPct.toFixed(1)}</span></div>
    <div><b>+ any feature</b><span>${esc(R.artist)} ${+R.artistFeatPct.toFixed(1)} · feature ${+R.featPct.toFixed(1)} · producers split ${+R.prodFeatPct.toFixed(1)}</span></div>`;
  const ed = $("#splitRulesEditor"); if (!ed) return;
  if (!canEdit) { ed.innerHTML = '<p class="note">Only the owner can change split rules. Editors can propose a change.</p>'; return; }
  ed.innerHTML = `
    <details class="split-edit">
      <summary>${r === "owner" ? "Edit split rules" : "Propose split-rule change"} <small>(producers take the rest)</small></summary>
      <form id="splitRulesF" class="split-form">
        <label>Artist name<input id="srArtist" maxlength="40" value="${esc(R.artist)}" required></label>
        <label>Artist % (no feature)<input id="srArtistPct" type="number" min="0" max="100" step="0.5" value="${R.artistPct}" required></label>
        <label>Artist % (with feature)<input id="srArtistFeatPct" type="number" min="0" max="100" step="0.5" value="${R.artistFeatPct}" required></label>
        <label>Feature %<input id="srFeatPct" type="number" min="0" max="100" step="0.5" value="${R.featPct}" required></label>
        <div class="split-preview" id="splitPreview"></div>
        <button class="hot" type="submit">${r === "owner" ? "Save split rules" : "Send to owner for approval"}</button>
      </form>
    </details>`;
  const f = $("#splitRulesF");
  const preview = () => {
    const a = String($("#srArtist").value || "").trim() || "artist";
    const ap = rulePct($("#srArtistPct").value, R.artistPct);
    const afp = rulePct($("#srArtistFeatPct").value, R.artistFeatPct);
    const fp = rulePct($("#srFeatPct").value, R.featPct);
    const pp = Math.max(0, 100 - ap), pfp = Math.max(0, 100 - afp - fp);
    $("#splitPreview").textContent = `Solo: ${a} ${ap}% · producer ${pp}% — With feature: ${a} ${afp}% · feature ${fp}% · producers ${pfp}%`;
    $("#splitPreview").classList.toggle("bad", afp + fp > 100);
  };
  ["srArtist", "srArtistPct", "srArtistFeatPct", "srFeatPct"].forEach(id => $("#" + id).addEventListener("input", preview));
  preview();
  f.onsubmit = ev => { ev.preventDefault(); run(f.querySelector("button"), async () => {
    const artist = $("#srArtist").value.trim().slice(0, 40);
    const artistPct = rulePct($("#srArtistPct").value, NaN);
    const artistFeatPct = rulePct($("#srArtistFeatPct").value, NaN);
    const featPct = rulePct($("#srFeatPct").value, NaN);
    if (!artist || !isFinite(artistPct) || !isFinite(artistFeatPct) || !isFinite(featPct)) return toast("Fill in the artist name and all three percentages.", true);
    if (artistFeatPct + featPct > 100) return toast("With-feature percentages add up to more than 100%. Producers take the rest — lower artist or feature %.", true);
    await saveSplitRules(p, { artist, artistPct, artistFeatPct, featPct });
  }); };
}
/* ---------- split-rules helpers ---------- */
function splitRulesSummary(R) {
  return `${esc(R.artist)} ${+R.artistPct.toFixed(1)} solo · ${esc(R.artist)} ${+R.artistFeatPct.toFixed(1)} + feature ${+R.featPct.toFixed(1)} (producers take the rest)`;
}
async function saveSplitRules(p, rules) {
  const r = roleOf(p);
  if (r === "owner") {
    try { await updateDoc(doc(db, "projects", p.id), { splitRules: rules }); toast("Split rules saved."); }
    catch (err) { toast(errText(err), true); }
  } else if (r === "editor" || r === "admin") {
    await submitProposal(p, { type: "splitRules", trackId: null, data: { splitRules: rules }, summary: `Split rules → ${rules.artist} ${rules.artistPct}% solo, ${rules.artistFeatPct}% + feature ${rules.featPct}%` });
  }
}
function paintChecklist() {
  const el = $("#checklist"); if (!el) return;
  const p = curProject(); if (!p) return;
  const r = roleOf(p), canEdit = r === "owner" || r === "admin" || r === "editor";
  const items = currentChecklist(p);
  const titleEl = $("#checkTitle"); if (titleEl) titleEl.textContent = checklistTitleFor(p);
  const scopeEl = $("#checkScope");
  const doneN = items.filter(c => c.done).length;
  if (scopeEl) scopeEl.textContent = items.length ? `${doneN}/${items.length} done` : "";
  const ed = $("#checklistEditor");
  if (canEdit && ed) {
    const edited = ed.dataset.editing === "1";
    if (!edited) {
      ed.innerHTML = `<button type="button" class="small" id="checkEditBtn">Edit checklist</button>
        <span class="note" style="margin:0 0 0 8px">${r === "owner" ? "Add, edit, delete or retitle items." : "Sends your changes to the owner for approval."}</span>`;
      $("#checkEditBtn").onclick = () => { ed.dataset.editing = "1"; paintEditor(); };
    }
    function paintEditor() {
      const cur = currentChecklist(p).map(c => ({ text: c.text, done: !!c.done }));
      let rows = cur.length ? cur : [{ text: "", done: false }];
      const renderRows = () => {
        ed.innerHTML = `
          <label>Checklist title<input id="ckTitle" maxlength="80" value="${esc(checklistTitleFor(p))}"></label>
          <div id="ckRows">${rows.map((c, i) => `
            <div class="ck-row">
              <input type="checkbox" data-ckdone="${i}" ${c.done ? "checked" : ""} aria-label="Mark done">
              <input data-cktext="${i}" maxlength="220" value="${esc(c.text)}" placeholder="Checklist item ${i + 1}…" aria-label="Checklist item ${i + 1}">
              <button type="button" class="small danger" data-ckdel="${i}" title="Remove item">✕</button>
            </div>`).join("")}</div>
          <div class="ck-actions">
            <button type="button" class="small" id="ckAdd">+ Add item</button>
            <button type="button" class="small hot" id="ckSave">${r === "owner" ? "Save checklist" : "Send to owner"}</button>
            <button type="button" class="small" id="ckCancel">Cancel</button>
          </div>
          <p class="note" style="margin-top:6px">Ticking an item in the list above still saves instantly — this editor is for the wording and order of items.</p>`;
        const collect = () => rows.map((c, i) => ({ text: ($("#ckRows").querySelector(`[data-cktext="${i}"]`) || {}).value ?? c.text, done: ($("#ckRows").querySelector(`[data-ckdone="${i}"]`) || {}).checked ?? c.done }));
        ed.querySelectorAll("[data-ckdel]").forEach(b => b.onclick = () => { rows = collect(); rows.splice(+b.dataset.ckdel, 1); if (!rows.length) rows = [{ text: "", done: false }]; renderRows(); });
        $("#ckAdd").onclick = () => { rows = collect(); rows.push({ text: "", done: false }); renderRows(); const last = ed.querySelectorAll("[data-cktext]"); if (last.length) last[last.length - 1].focus(); };
        $("#ckCancel").onclick = () => { ed.dataset.editing = ""; paintChecklist(); };
        $("#ckSave").onclick = e => run(e.currentTarget, async () => {
          const next = collect();
          await saveChecklist(p, next, { title: $("#ckTitle").value, summary: r === "editor" ? "Checklist edited (title/items)" : undefined });
          ed.dataset.editing = ""; paintChecklist();
        });
      };
      renderRows();
    }
    if (edited) paintEditor();
  } else if (ed) { ed.innerHTML = ""; ed.dataset.editing = ""; }
  el.innerHTML = items.length ? items.map((c, i) => `
    <label class="checkline ${c.done ? "done" : ""}" style="text-transform:none;letter-spacing:0;color:var(--ink);font-size:14px;margin:0">
      <input type="checkbox" data-i="${i}" ${c.done ? "checked" : ""} ${canEdit ? "" : "disabled"}><span>${esc(c.text)}</span>
    </label>`).join("")
    : (canEdit ? '<div class="empty">No checklist yet — hit Edit checklist to add the first item.</div>' : '<div class="empty">No checklist yet for this project.</div>');
  el.querySelectorAll("input[data-i]").forEach(cb => cb.onchange = async () => {
    const next = currentChecklist(p).map((c, i) => i === +cb.dataset.i ? { ...c, done: cb.checked } : c);
    await saveChecklist(p, next, { summary: `Checklist: “${next[+cb.dataset.i].text}” → ${cb.checked ? "done" : "not done"}` });
  });
}
function paintTray() {
  const slot = $("#traySlot"); if (!slot) return;
  const p = curProject(); if (!p) return;
  const r = roleOf(p);
  const mine = pj.proposals.filter(x => x.by === email);
  const showAll = r === "owner";
  const list = showAll ? pj.proposals : mine;
  if (!list.length) { slot.innerHTML = ""; return; }
  slot.innerHTML = `<div class="tray">
    <h3>${showAll ? `Approval tray — ${list.length} waiting` : `Your suggestions — ${list.length} waiting on the owner`}</h3>
    <p class="note" style="margin-top:0">${showAll ? "Editors’ tracklist changes land here. Nothing changes in the pool until you approve." : "The owner sees these in their approval tray. The pool stays unchanged until they approve."}</p>
    ${list.map(pr => `<div class="prop">
      <div><b>${esc(pr.summary || pr.type)}</b> <small style="color:var(--mute)">by ${esc(pr.byName || pr.by)} · ${esc(fmtWhen(pr.createdAt))}</small></div>
      ${pr.type !== "delete" && pr.data ? `<div class="diff">${propDiff(pr)}</div>` : ""}
      ${showAll ? `<div class="acts"><button class="small ok" data-approve="${esc(pr.id)}">Approve</button><button class="small danger" data-reject="${esc(pr.id)}">Reject</button></div>` : ""}
    </div>`).join("")}
  </div>`;
  if (showAll) slot.querySelectorAll("[data-approve]").forEach(b => b.onclick = e => run(e.currentTarget, () => decideProposal(p, b.dataset.approve, true)));
  if (showAll) slot.querySelectorAll("[data-reject]").forEach(b => b.onclick = e => run(e.currentTarget, () => decideProposal(p, b.dataset.reject, false)));
}
function propDiff(pr) {
  const d = pr.data || {};
  if (pr.type === "checklist") {
    const items = d.checklist || [];
    const head = d.checklistTitle ? `“${esc(d.checklistTitle)}” — ` : "";
    const lines = items.map(c => `${c.done ? "☑" : "☐"} ${esc(c.text)}`).join("<br>");
    return `${head}Checklist becomes ${items.filter(c => c.done).length} done · ${items.length} total${lines ? `<br>${lines}` : ""}`;
  }
  if (pr.type === "splitRules") {
    const R = splitRulesFor({ splitRules: d.splitRules });
    return `Split rules become: ${splitRulesSummary(R)}`;
  }
  if (pr.type === "songfile") return `Song file: <b>${esc(d.fileName || "file")}</b> (${esc(fmtSize(d.fileSize || 0))})${pr.trackId ? "" : " · unlisted"}`;
  if (pr.type === "cover") return d.coverURL ? `Project cover becomes the new artwork.` : `Project cover is removed.`;
  if (pr.type === "lyrics") { const ls = Array.isArray(d.lyrics) ? d.lyrics : []; return "Timed lyrics: <b>" + ls.length + " line" + (ls.length === 1 ? "" : "s") + "</b>" + (ls.length ? "<br>" + ls.slice(0, 3).map(l => "[" + fmtClock(Number(l.t) || 0) + "] " + esc(l.text || "")).join("<br>") + (ls.length > 3 ? "<br>…" : "") : ""); }
  if (pr.type === "target") return `Track target becomes <b>${esc(pr.targetMin)}–${esc(pr.targetMax)} tracks</b>`;
  const parts = [];
  [['t','Track'],['p','Producer(s)'],['f','Feature'],['bpm','BPM'],['k','Key'],['len','Length'],['s','Status'],['pick','Pick']].forEach(([k,label]) => { if (d[k] !== undefined && d[k] !== "") parts.push(`${label}: <b>${esc(d[k])}</b>`); });
  return parts.join(" · ") || esc(JSON.stringify(d));
}
async function decideProposal(p, propId, approve) {
  const pr = pj.proposals.find(x => x.id === propId); if (!pr) return;
  try {
    if (approve) {
      const d = pr.data || {}; /* v31: lyric approvals read d, which didn't exist */
      if (pr.type === "add") await addDoc(collection(db, "projects", p.id, "tracks"), { ...pr.data, createdAt: serverTimestamp(), updatedBy: pr.by });
      else if (pr.type === "edit" && pr.trackId) await updateDoc(doc(db, "projects", p.id, "tracks", pr.trackId), { ...pr.data, updatedBy: pr.by, updatedAt: serverTimestamp() });
      else if (pr.type === "delete" && pr.trackId) { needNet(); await (await songPage).wipeSong(songKit(), p.id, pr.trackId); await deleteDoc(doc(db, "projects", p.id, "tracks", pr.trackId)); }
      else if (pr.type === "checklist") await updateDoc(doc(db, "projects", p.id), { checklist: pr.data.checklist || [], checklistTitle: pr.data.checklistTitle || checklistTitleFor(p) });
      else if (pr.type === "splitRules") await updateDoc(doc(db, "projects", p.id), { splitRules: pr.data.splitRules || { artist: defaultArtistFor(p), artistPct: 50, artistFeatPct: 25, featPct: 25 } });
      else if (pr.type === "songfile") await addDoc(collection(db, "projects", p.id, "songs"), { ...pr.data, trackId: pr.trackId || null, createdAt: serverTimestamp() });
      else if (pr.type === "cover") await updateDoc(doc(db, "projects", p.id), { coverURL: pr.data.coverURL || "" });
      else if (pr.type === "target") await updateDoc(doc(db, "projects", p.id), { targetMin: pr.targetMin, targetMax: pr.targetMax, updatedBy: pr.byEmail, updatedAt: serverTimestamp() });
      else if (pr.type === "lyrics" && d.songId) await updateDoc(doc(db, "projects", p.id, "songs", d.songId), { lyrics: d.lyrics || [], lyricsText: d.lyricsText || "", lyricsUpdatedAt: serverTimestamp(), lyricsUpdatedBy: pr.by });
    }
    await updateDoc(doc(db, "projects", p.id, "proposals", propId), { status: approve ? "approved" : "rejected", reviewedBy: email, reviewedAt: serverTimestamp() });
    toast(approve ? "Approved — applied." : "Rejected.");
  } catch (err) { toast(errText(err), true); }
}
let teamProfiles = {};
let teamProfilesPromise = null, teamProfilesFor = "";
/* v30.8.15: team rows show display name + @handle, NEVER a raw email.
     (subLabel() still prints emails on Friends/DM rows — those are being
     tidied separately; the Team card is the privacy-sensitive surface:
     it lists everyone on a project.) */
function teamSublabel(m, profiles) {
  const pr = profOf(m, profiles);
  const h = storedHandle(pr) ? "@" + storedHandle(pr) : "";
  if (h) return h;
  /* No profile loaded yet / legacy handle: fall back to the tidied
     local-part handle (same rule handleOf uses) — never the email. */
  const local = nameBit(m).replace(/[^a-z0-9_]/gi, "").toLowerCase();
  return local ? "@" + local : "";
}
function paintTeam(id) {
  const card = $("#teamCard"); if (!card) return;
  const p = projects.find(x => x.id === id) || curProject(); if (!p) return;
  const r = roleOf(p);
  /* v24: load profiles ONCE per project. v23 called loadProfiles().then(paintTeam)
     on every paint, so each repaint spawned a fresh Firestore read whose
     completion repainted again — an endless rebuild loop. The invite input
     and role dropdown were destroyed/recreated mid-click ("clicks and clicks
     off"). Now: fetch once, repaint once with the loaded names. */
  const loadKey = email + "|" + id;
  if (!teamProfilesPromise || teamProfilesFor !== loadKey) {
    teamProfilesFor = loadKey;
    teamProfilesPromise = loadProfiles().then(m => { teamProfiles = m; if ($("#teamCard") && $("#view") && $("#view").dataset.pid === id) paintTeam(id); }).catch(() => { teamProfilesPromise = null; });
  }
  const canManage = hasManageRole(p);
  const rows = (p.members || []).map(m => {
    const mr = roleOf(p, m), self = m === email;
    const nm = displayLabel(m, teamProfiles);
    /* Admins manage the team too, but only the owner can demote an admin. */
    const canTouch = canManage && m !== p.owner && !(mr === "admin" && r !== "owner");
    const roleCtl = canTouch
      ? `<select class="team-role-sel" data-rolesel="${esc(m)}" aria-label="Role for ${esc(nm)}">
          ${r === "owner" ? `<option value="admin"${mr === "admin" ? " selected" : ""}>Admin</option>` : ""}
          <option value="editor"${mr === "editor" ? " selected" : ""}>Editor</option>
          <option value="viewer"${mr === "viewer" ? " selected" : ""}>Viewer</option>
        </select>`
      : `<span class="badge ${mr}">${mr}</span>`;
    return `<div class="row" data-key="${esc(m)}">${avatarLink(m, teamProfiles)}<div class="grow"><b>${nameLink(m, teamProfiles)}</b><small class="team-handle">${esc([teamSublabel(m, teamProfiles), self ? "you" : ""].filter(Boolean).join(" · "))}</small></div>${roleCtl}
      ${canTouch ? `<button class="small danger" data-remove="${esc(m)}">Remove</button>` : ""}
      ${(self && r !== "owner" && isMember(p)) ? `<button class="small danger" data-leave="1">Leave</button>` : ""}</div>`;
  }).join("");
  const asked = Object.keys(p.invited || {}).filter(em => askedAs(p, em));
  const waiting = asked.map(em => `<div class="row" data-key="asked ${esc(em)}">${avatarLink(em, teamProfiles)}<div class="grow"><b>${nameLink(em, teamProfiles)}</b><small class="team-handle">Invited as ${asRole(p.invited[em])}</small></div>
      ${canManage ? `<button class="small" data-uninvite="${esc(em)}">Cancel</button>` : '<span class="badge pending">Invited</span>'}</div>`).join("");
  repaint(card, `<h3>Team <small>${(p.members || []).length} ${(p.members || []).length === 1 ? "member" : "members"}${asked.length ? `, ${asked.length} invited` : ""}</small></h3>${rows}${waiting}
    ${canManage ? `<form id="inviteF" class="inline" style="position:relative">
      <span class="invite-pick"><input id="inviteHandle" type="text" placeholder="@handle" aria-label="Invite by @handle" autocomplete="off" spellcheck="false"><span id="inviteSug" class="suggest invite-sug" style="display:none"></span></span>
      <select id="inviteRole" aria-label="Role"><option value="editor">Editor</option><option value="viewer">Viewer</option>${r === "owner" ? '<option value="admin">Admin</option>' : ""}</select>
      <button class="hot">Invite</button></form>
      <p class="note">Invite by <b>@handle</b>. They're in once they accept. Admins manage the team. Editors add and edit songs, and each change waits for approval at the top of this page. Viewers look and listen.</p>`
    : `<p class="note">Only the owner or an admin can manage this team. Message them from Messages to ask for access.</p>`}`);
  card.querySelectorAll("[data-uninvite]").forEach(b => b.onclick = () => run(b, async () => {
    try { await uninvite(p, b.dataset.uninvite); toast("Invite cancelled."); } catch (err) { toast(errText(err), true); }
  }));
  card.querySelectorAll("[data-rolesel]").forEach(sel => sel.onchange = () => run(sel, async () => {
    const m = sel.dataset.rolesel;
    const want = sel.value;
    const editors = new Set(p.editors || []);
    const admins = new Set(p.admins || []);
    admins.delete(m); editors.delete(m);
    if (want === "admin") { admins.add(m); editors.add(m); }
    else if (want === "editor") { editors.add(m); }
    try { await updateDoc(doc(db, "projects", p.id), { editors: [...editors], admins: [...admins] }); toast(`${displayLabel(m, teamProfiles)} is now ${asRole(want)}.`); }
    catch (err) { toast(errText(err), true); }
  }));
  /* v30.8.13: Leave — a non-owner member removes ONLY themselves from
     members/editors/admins (rules pin each list to old-minus-me). The
     realtime projects snapshot drops the card, and we route home. Owners
     never see this (they keep Delete project below the team card). */
  const leaveProject = async () => {
    const fresh = projects.find(x => x.id === p.id) || p;
    if (roleOf(fresh) === "owner") { toast("Owners can't leave — Delete project is below instead.", true); return; }
    await updateDoc(doc(db, "projects", fresh.id), {
      members: (fresh.members || []).filter(x => x !== email),
      editors: (fresh.editors || []).filter(x => x !== email),
      admins: (fresh.admins || []).filter(x => x !== email)
    });
    toast(`You left “${fresh.name}”.`);
    goProjectsDashboard();
  };
  card.querySelectorAll("[data-leave]").forEach(b => b.onclick = () => { if (confirmClick(b, "Leave?")) run(b, leaveProject); });
  card.querySelectorAll("[data-remove]").forEach(b => b.onclick = async () => {
    if (!confirmClick(b, "Remove?")) return;
    const m = b.dataset.remove;
    try {
      if (hasManageRole(p)) {
        await updateDoc(doc(db, "projects", p.id), { members: (p.members||[]).filter(x => x !== m), editors: (p.editors||[]).filter(x => x !== m), admins: (p.admins||[]).filter(x => x !== m) });
      } else {
        /* Editors may only remove themselves (members/editors lane — the
           rules forbid an editor writing the admins list). */
        await updateDoc(doc(db, "projects", p.id), { members: (p.members||[]).filter(x => x !== m), editors: (p.editors||[]).filter(x => x !== m) });
      }
      toast(`${displayLabel(m, teamProfiles)} removed from this project.`);
    } catch (err) { toast(errText(err), true); }
  });
  /* v30.8.15: invite by @handle. Typing filters the directory (loaded by
     loadProfiles above) to people whose @handle/display name matches;
     picking one fills the field with their @handle and remembers the
     resolved email. Submit resolves handle -> email (emailForHandle,
     which now REJECTS a pasted email — invites are handle-only) and
     writes the SAME email-keyed member lists the rules/query expect.
     The email never renders anywhere in this card. */
  const hInp = $("#inviteHandle"), hSug = $("#inviteSug");
  let inviteDeb = null, inviteResolved = "";
  const renderInviteSug = () => {
    if (!hInp || !hSug) return;
    const q = hInp.value.trim().toLowerCase().replace(/^@/, "");
    if (!q || /@/.test(q)) { hSug.style.display = "none"; hSug.innerHTML = ""; return; }
    const hits = Object.entries(teamProfiles || {})
      .filter(([em]) => em.toLowerCase() !== String(email || "").toLowerCase())
      .filter(([em, u]) => {
        if ((p.members || []).some(x => String(x).toLowerCase() === em.toLowerCase())) return false;
        const h = effectiveHandle(u, em);
        return h.startsWith(q) || (u.displayName || "").toLowerCase().includes(q) || nameBit(em).includes(q);
      })
      .slice(0, 8);
    if (!hits.length) { hSug.style.display = "none"; hSug.innerHTML = ""; return; }
    hSug.innerHTML = hits.map(([em, u]) => `<button type="button" class="s-row" data-invitepick="${esc(em.toLowerCase())}">${avatarHTML(u, u.displayName || em, "sm")}<span style="min-width:0">${rowNameHTML(em, { [em]: u })}<small>${esc(handleOf(em.toLowerCase(), teamProfiles))}</small></span></button>`).join("");
    hSug.style.display = "";
    hSug.querySelectorAll("[data-invitepick]").forEach(b => b.onclick = () => {
      const em = String(b.dataset.invitepick || "").toLowerCase();
      const u = (teamProfiles || {})[em] || {};
      inviteResolved = em;
      if (hInp) hInp.value = handleOf(em, teamProfiles);
      hSug.style.display = "none"; hSug.innerHTML = "";
    });
  };
  if (hInp) {
    hInp.oninput = () => { inviteResolved = ""; clearTimeout(inviteDeb); inviteDeb = setTimeout(renderInviteSug, 150); };
    hInp.onblur = () => setTimeout(() => { if (hSug) hSug.style.display = "none"; }, 200);
  }
  const f = $("#inviteF");
  if (f) f.onsubmit = ev => { ev.preventDefault(); run(f.querySelector("button"), async () => {
    const raw = $("#inviteHandle").value.trim();
    /* A pasted email is rejected outright — invites are @handle only, so
       nobody's email is ever typed, stored in the card, or shown. */
    if (/^\S+@\S+\.\S+$/.test(raw)) return toast("Invite by @handle, not email — emails stay private. Type their @handle and pick them from the list.", true);
    const em = (inviteResolved && hInp && hInp.value.trim().toLowerCase() === handleOf(inviteResolved, teamProfiles).toLowerCase()) ? inviteResolved : emailForHandle(raw, teamProfiles);
    if (!em) return toast("No one with that @handle yet — check the spelling, or find them in Friends first.", true);
    if (isSelfDm(em)) return toast("That's you — you're already on this team.", true);
    if ((p.members||[]).some(x => String(x).toLowerCase() === em.toLowerCase())) return toast("Already on this team.");
    try {
      await invite(p, lowerEm(em), $("#inviteRole").value);
      bell("again", lowerEm(em), "projects", { key: p.id, postKind: "invite", postTitle: p.name, link: "#/projects" });
      toast(`Invite sent to ${displayLabel(em, teamProfiles)}. They're in once they accept.`);
      inviteResolved = ""; f.reset();
    }
    catch (err) { toast(errText(err), true); }
  }); };
}

/* ---------- PEOPLE: search, friends ---------- */
function friendReqId(a, b) { return [a, b].sort().join("__"); }
async function sendFriendRequest(to) {
  const ref = doc(db, "friendRequests", friendReqId(email, to));
  /* An answered request (accepted once, or declined) blocks a new one, so clear it first. */
  try { const old = await getDoc(ref); if (old.exists() && old.data().status !== "pending") await deleteDoc(ref); } catch (_) {}
  await setDoc(ref, { from: email, to, participants: [email, to], status: "pending", createdAt: serverTimestamp() });
  bell("again", to, "friends", { key: "request", postKind: "request" });
}
async function acceptFriend(other) {
  const b = writeBatch(db);
  b.update(doc(db, "friendRequests", friendReqId(other, email)), { status: "accepted", respondedAt: serverTimestamp() });
  b.set(doc(db, "users", email, "friends", other), { email: other, since: serverTimestamp() });
  b.set(doc(db, "users", other, "friends", email), { email, since: serverTimestamp() });
  await b.commit();
  bell("done", other, "friends", { key: "request" });
  bell("again", other, "friends", { key: "accepted", postKind: "accepted" });
  toast("Friends! Say hi from Messages.");
}
async function unfriend(other) {
  await deleteDoc(doc(db, "users", email, "friends", other));
  try { await deleteDoc(doc(db, "users", other, "friends", email)); } catch (_) {}
  /* The old accepted request goes too. Left behind, it stopped either person sending a new one. */
  try { await deleteDoc(doc(db, "friendRequests", friendReqId(email, other))); } catch (_) {}
  if (other === EMBER_EMAIL) try { await updateDoc(doc(db, "users", email), { unfriendEmber: true, updatedAt: serverTimestamp() }); if (myProfile) myProfile.unfriendEmber = true; } catch (_) {}
  toast("Unfriended.");
}
const unfriendAsk = other => other === EMBER_EMAIL ? "Unfriend Ember? She won't be auto-added back." : "Unfriend this person?";
async function loadProfiles() {
  const map = {};
  try { const snap = await getDocs(collection(db, "users")); snap.docs.forEach(d => map[d.id] = d.data()); } catch (_) {}
  return map;
}
function renderFriends() {
  $("#view").innerHTML = `
    <h1>Friends</h1>
    <div class="grid2">
      <div class="card flush"><h3>Search people</h3>
        <form id="searchF" class="inline" style="margin-top:0"><input id="q" placeholder="Name or @handle" aria-label="Search people by name or handle" autocomplete="off"><button>Search</button></form>
        <div id="suggest" class="suggest" style="display:none"></div>
        <div id="results"></div>
      </div>
      <div>
        <div class="card flush"><h3>Friend requests <small id="reqCount"></small></h3><div id="incoming"><div class="empty">Loading…</div></div></div>
        <div class="card"><h3>Your friends</h3><div id="friends"><div class="empty">Loading…</div></div></div>
      </div>
    </div>`;
  let myFriends = new Set(), reqs = [];
  const profiles = {};
  let profilesReady = loadProfiles().then(m => Object.assign(profiles, m));
  const paintFriends = () => {
    const el = $("#friends"); if (!el) return;
    repaint(el, myFriends.size ? [...myFriends].sort().map(em => `<div class="row" data-key="${esc(em)}">${avatarFor(em, profiles)}
      <div class="grow"><b class="who">${nameLink(em, profiles)}${presenceDotHTML(profiles[em] || {})}</b>${subLabel(em, profiles) ? `<small>${esc(subLabel(em, profiles))}</small>` : ""}</div>
      <a class="button" href="#/messages/${encodeURIComponent(em)}"><button class="small">Message</button></a>${moreMenu("More about " + displayLabel(em, profiles), `<a href="${esc(profileHref(em))}">View profile</a><button type="button" class="danger" data-unfriend="${esc(em)}">Unfriend</button>`)}</div>`).join("")
      : '<div class="empty">No friends yet. Search for someone and send a request.</div>');
    el.querySelectorAll("[data-unfriend]").forEach(b => b.onclick = () => { if (confirmClick(b, unfriendAsk(b.dataset.unfriend))) run(b, () => unfriend(b.dataset.unfriend)); });
  };
  const paintIncoming = () => {
    const el = $("#incoming"); if (!el) return;
    const inc = reqs.filter(r => r.to === email && r.status === "pending");
    const out = reqs.filter(r => r.from === email && r.status === "pending");
    $("#reqCount").textContent = inc.length ? `(${inc.length})` : "";
    repaint(el, (inc.map(r => `<div class="row" data-key="${esc(r.from)}">${avatarFor(r.from, profiles)}
        <div class="grow"><b>${nameLink(r.from, profiles)}</b>${subLabel(r.from, profiles) ? `<small>${esc(subLabel(r.from, profiles))}</small>` : ""}</div>
        <button class="small ok" data-accept="${esc(r.from)}">Accept</button><button class="small" data-decline="${esc(r.from)}">Decline</button></div>`).join("")
      + out.map(r => `<div class="row" data-key="${esc(r.to)}">${avatarFor(r.to, profiles)}<div class="grow"><b>${nameLink(r.to, profiles)}</b>${subLabel(r.to, profiles) ? `<small>${esc(subLabel(r.to, profiles))}</small>` : ""}</div><span class="badge pending">Requested</span></div>`).join(""))
      || '<div class="empty">No requests waiting.</div>');
    el.querySelectorAll("[data-accept]").forEach(b => b.onclick = e => run(e.currentTarget, () => acceptFriend(b.dataset.accept)));
    el.querySelectorAll("[data-decline]").forEach(b => b.onclick = e => run(e.currentTarget, async () => {
      try { await updateDoc(doc(db, "friendRequests", friendReqId(email, b.dataset.decline)), { status: "declined" }); bell("done", b.dataset.decline, "friends", { key: "request" }); } catch (err) { toast(errText(err), true); }
    }));
  };
  routeSubs.push(onSnapshot(collection(db, "users", email, "friends"), snap => { myFriends = new Set(snap.docs.map(d => d.id)); profilesReady.then(() => { paintFriends(); paintIncoming(); }); }, () => {}));
  routeSubs.push(onSnapshot(query(collection(db, "friendRequests"), where("participants", "array-contains", email)), snap => {
    reqs = snap.docs.map(d => d.data()); profilesReady.then(() => { paintFriends(); paintIncoming(); });
  }, () => {}));
  $("#searchF").onsubmit = async ev => { ev.preventDefault(); run(ev.target.querySelector("button"), async () => {
    const q = $("#q").value.trim().toLowerCase(); const out = $("#results");
    clearTimeout(debounce); sugEl.style.display = "none";
    if (!q) return;
    out.innerHTML = '<div class="empty">Searching…</div>';
    let all = {};
    try { const snap = await getDocs(collection(db, "users")); snap.docs.forEach(d => all[d.id] = d.data()); } catch (err) { out.innerHTML = `<p class="msg bad">${esc(errText(err))}</p>`; return; }
    Object.assign(profiles, all);
    const hits = Object.values(all).filter(u => u.email !== email && ((u.displayName||"").toLowerCase().includes(q) || effectiveHandle(u, u.email).includes(normHandle(q) || "\u0000"))).slice(0, 30);
    if (!hits.length) { out.innerHTML = '<div class="empty">No one matches. They need an approved account first (Admin approves sign-ups).</div>'; return; }
    out.innerHTML = hits.map(u => {
      const em = u.email.toLowerCase(); const isFriend = myFriends.has(em);
      const pendingOut = reqs.some(r => r.from === email && r.to === em && r.status === "pending");
      const pendingIn = reqs.some(r => r.to === email && r.from === em && r.status === "pending");
      const btn = isFriend ? `<a href="#/messages/${encodeURIComponent(em)}"><button class="small">Message</button></a>`
        : pendingIn ? `<button class="small ok" data-accept2="${esc(em)}">Accept request</button>`
        : pendingOut ? `<span class="badge pending">Requested</span>`
        : `<button class="small hot" data-add="${esc(em)}">Add friend</button>`;
      return `<div class="row">${avatarHTML(u, u.displayName || em)}
        <div class="grow"><b>${nameLink(em, profiles)}</b>${handleOf(em, profiles) ? `<small>${esc(handleOf(em, profiles))}</small>` : ""}</div>${btn}</div>`;
    }).join("");
    out.querySelectorAll("[data-add]").forEach(b => b.onclick = e => run(e.currentTarget, async () => {
      const other = b.dataset.add;
      try { await sendFriendRequest(other); toast("Friend request sent."); }
      catch (err) { toast(errText(err), true); }
    }));
    out.querySelectorAll("[data-accept2]").forEach(b => b.onclick = e => run(e.currentTarget, () => acceptFriend(b.dataset.accept2)));
  }); };
  // Live suggestions: search by display name OR email as you type (loads directory once).
  let dirPromise = null, debounce = null;
  const ensureDir = () => { if (!dirPromise) dirPromise = loadProfiles().then(m => { Object.assign(profiles, m); return m; }); return dirPromise; };
  const qEl = $("#q"), sugEl = $("#suggest");
  const renderSuggest = async () => {
    const q = qEl.value.trim().toLowerCase();
    if (!q) { sugEl.style.display = "none"; sugEl.innerHTML = ""; return; }
    const all = await ensureDir();
    const hits = Object.values(all).filter(u => u.email !== email && ((u.displayName || "").toLowerCase().includes(q) || effectiveHandle(u, u.email).includes(normHandle(q) || "\u0000"))).slice(0, 8);
    if (!hits.length) { sugEl.style.display = "none"; return; }
    /* v10: suggestion tap opens their public profile (search still runs on
       Enter/Search; the small "view" affordance is the personlink href). */
    sugEl.innerHTML = hits.map(u => `<button type="button" class="s-row" data-sug="${esc(u.email.toLowerCase())}">${avatarHTML(u, u.displayName || u.email, "sm")}<span style="min-width:0">${rowNameHTML(u.email, { [u.email]: u })}<small>@${esc(effectiveHandle(u, u.email))}</small></span><span class="pf-helper" style="margin-left:auto">View</span></button>`).join("");
    sugEl.style.display = "";
    sugEl.querySelectorAll("[data-sug]").forEach(b => b.onclick = () => { sugEl.style.display = "none"; location.hash = profileHref(b.dataset.sug); });
  };
  qEl.addEventListener("input", () => { clearTimeout(debounce); debounce = setTimeout(renderSuggest, 180); });
  qEl.addEventListener("blur", () => { setTimeout(() => { sugEl.style.display = "none"; }, 200); });
  ensureDir();
}

function renderMyProfilePage() {
  const p = myProfile || {}, missing = p.profileCompleteDismissed ? [] : profileCompleteness(p).missing;
  const stat = (label, id, n) => `<span><b ${id}>${n}</b>${label}</span>`;
  $("#view").dataset.pid = "";
  $("#view").innerHTML = `
    <h1 class="sr-only">Profile</h1>
    <div class="card flush rise pf-page">
      <div class="pf-top">${bannerHTML(p)}</div>
      <div class="pf-side">${profileHeadHTML(p, myName || email, email)}
      ${profileFactsHTML(p)}
      ${missing.length ? `<p class="note pf-missing">Still to add: ${missing.join(", ").replace(/, ([^,]*)$/, " and $1")}.</p>` : ""}
      ${followLineHTML()}
      <div class="pf-actions"><button type="button" id="viewEditBtn">Edit profile</button><button type="button" data-go="#/portfolio">Portfolio</button><button type="button" data-go="#/page">Link in bio</button><button type="button" id="pfCopy">Copy link</button></div>
      <div class="pf-stats">${stat("Projects", "data-myprojects", projectsLoaded ? projects.length : "…")}${stat("Singles", 'id="pfSingleCount"', "…")}${stat("Notes", 'id="pfNoteCount"', "…")}${stat("Chats", 'id="pfDmCount"', "…")}</div></div>
      <div class="pf-main">${profileSectionsHTML(email, true)}</div>
      <aside class="pf-right" id="pfRight" aria-label="More from this profile"></aside>
    </div>`;
  $("#viewEditBtn").onclick = openProfileEditor;
  $("#pfCopy").onclick = () => copyProfile(email, p);
  wireProfileSections(email, { isMine: true, profiles: { [email]: p } });
  wireFollowLine(email);
  const count = (id, q) => getCountFromServer(q).then(r => { const el = $(id); if (el) el.textContent = r.data().count; }, () => {});
  count("#pfSingleCount", collection(db, "users", email, "singles"));
  count("#pfNoteCount", query(collection(db, "notes"), where("ownerEmail", "==", email)));
  count("#pfDmCount", query(collection(db, "dms"), where("participants", "array-contains", email)));
}

/* ---------- v31.1.0: the feed ----------
   Three tabs. For you is ranked by for-you.js. Following is the people you follow and your friends,
   newest first. Newest is everyone, strictly by time. The tab you pick is remembered on this device.
   Each page of posts is a live query, so likes, edits and deletes show up as they happen. Cards are
   kept and reused between paints: an open comment thread, a half-typed reply or a playing video
   survives someone else liking a post. New posts from other people wait behind a button instead of
   pushing the page around. */
const FEED_PAGE = 12, FEED_POOL = 36; /* For you needs more to choose from */
const FEED_TABS = [["foryou", "For you"], ["following", "Following"], ["newest", "Newest"]];
const FEED_KINDS = [["all", "Everything"], ["thought", "Thoughts"], ["song", "Songs"], ["project", "Projects"]];
let feed = null;        // state while the Feed page is open
let feedMemory = null;  // where you were, so Back returns you there
const lowerEm = em => String(em || "").toLowerCase();
const feedMs = p => Math.min(postCreatedMs(p), Date.now());
const feedKindOf = p => p.kind === "reshare" ? ((p.reshareOf && p.reshareOf.kind) || "thought") : p.kind;
function feedAllows(f, p) {
  if (!postLooksAlive30922(p) || (p.kind === "reshare" && !(p.reshareOf && p.reshareOf.authorEmail))) return false;
  const who = lowerEm(p.authorEmail);
  if (isHiddenAuthor(who) || (p.kind === "reshare" && isHiddenAuthor(p.reshareOf.authorEmail))) return false;
  if (f.scope === "following" && who !== email && !f.following.has(who) && !f.friends.has(who)) return false;
  return f.kind === "all" || feedKindOf(p) === f.kind || (f.kind === "song" && !!outsideOf(p.kind === "reshare" ? p.reshareOf : p));
}
/* For you: what's in place so far, for the kind of post being looked at. Its order only changes when you ask for a fresh look. */
const isForYou = f => f.scope === "foryou" && !!f.taste;
const forYouShows = (f, p) => !!p && feedAllows(f, p) && !f.taste.hides(p);
const forYouList = f => f.order.get(f.kind) || f.order.set(f.kind, []).get(f.kind);
const forYouRows = f => forYouList(f).filter(e => e.mark || (!f.waiting.has(e.id) && forYouShows(f, f.items.get(e.id))));
function feedVisible(f, withWaiting = false) {
  if (isForYou(f)) return forYouRows(f).filter(e => e.id).map(e => f.items.get(e.id));
  const spread = new Set();
  return [...f.items.values()]
    .filter(p => (withWaiting || !f.waiting.has(p.id)) && feedAllows(f, p))
    .sort((a, b) => feedMs(b) - feedMs(a))
    /* five people resharing one song is one card, not five */
    .filter(p => { const t = reshareTargetIdOf(p); if (!t) return true; if (spread.has(t)) return false; spread.add(t); return true; });
}
/* What a card shows apart from its counts. Same signature = keep the card. */
const postSig = p => JSON.stringify([p.kind, reshareTargetIdOf(p), p.text || "", p.title || "", p.coverURL || "", p.mediaURL || "", p.audioUrl || "", !!p.editedAt,
  p.kind === "project" || (p.reshareOf && p.reshareOf.kind === "project") ? projectsLoaded && projects.some(x => x.id === (p.projectId || p.reshareOf.projectId)) : 0]);
/* Repaint like and reshare numbers everywhere this post is on screen. */
function paintPostCounts(p) {
  const likes = Array.isArray(p.likes) ? p.likes : [], on = likes.includes(email), id = CSS.escape(p.id);
  document.querySelectorAll(`[data-like="${id}"]`).forEach(x => { x.classList.toggle("on", on); x.innerHTML = `${ico("heart", on)} ${likes.length}`; });
  document.querySelectorAll(`[data-rslike="${id}"]`).forEach(x => { x.classList.toggle("on", on); x.innerHTML = `${ico("heart", on)} <span data-rsccount="${esc(p.id)}">${likes.length}</span>`; });
  document.querySelectorAll(`[data-rscount="${id}"]`).forEach(x => { x.textContent = displayReshareCount(p); });
}
function renderFeed() {
  const view = $("#view"); view.dataset.pid = "";
  const back = feedMemory && Date.now() - feedMemory.at < 15 * 60000 ? feedMemory : null;
  feedMemory = null;
  let scope = "foryou"; try { const was = localStorage.getItem("sp_feed_scope_" + email); if (was) scope = was === "all" ? "newest" : was; } catch (_) {}
  if (!FEED_TABS.some(t => t[0] === scope)) scope = "foryou";
  const ranked = scope === "foryou", kept = ranked && back && back.order; /* Back: the same order, at the same spot */
  const f = feed = { scope, kind: back ? back.kind : "all", profiles: {}, following: new Set(), friends: new Set(), items: new Map(), waiting: new Set(),
    quiet: new Set(), nodes: new Map(), pages: [], loading: false, tracing: 0, done: false, loaded: false, error: "", dry: 0, shown: 0, first: Math.max(back ? back.size : 0, ranked ? FEED_POOL : FEED_PAGE), y: back ? back.y : 0,
    taste: null, met: false, meet: () => {}, order: kept || new Map(), seed: kept ? back.seed : Date.now() % 1e9, since: kept ? back.newest : 0, near: new Set(), eye: null };
  view.innerHTML = `<div class="feed-wrap" data-tab="${scope}"><div class="feed-main">
      <h1>Feed</h1>
      ${composerHTML({ feed: true })}
      <div class="feed-bar">
        <div class="feed-scope" role="group" aria-label="Which feed">${FEED_TABS.map(([k, l]) => `<button type="button" data-fscope="${k}">${l}</button>`).join("")}</div>
        <div class="feed-kinds" role="group" aria-label="Kind of post">${FEED_KINDS.map(([k, l]) => `<button type="button" data-fkind="${k}">${l}</button>`).join("")}</div>
      </div>
      <button type="button" class="hot" id="feedPlay" hidden>${spIco(SP_PLAY)} Play these songs</button>
      <div class="feed-newwrap"><button type="button" class="hot" id="feedNew" hidden></button></div>
      <div id="feedList"></div>
      <div id="feedEnd" aria-live="polite"></div>
    </div>
    <aside class="feed-side" id="feedSide" hidden></aside></div>`;
  const comp = view.querySelector("[data-composer]");
  wireComposer(comp, () => comp.classList.remove("open"));
  comp.addEventListener("focusin", () => comp.classList.add("open"));
  const reset = () => { f.dry = 0; f.shown = 0; paintFeed(); feedMaybeMore(); };
  view.querySelectorAll("[data-fscope]").forEach(b => b.onclick = () => { f.scope = b.dataset.fscope; view.firstElementChild.dataset.tab = f.scope; try { localStorage.setItem("sp_feed_scope_" + email, f.scope); } catch (_) {} reset(); });
  view.querySelectorAll("[data-fkind]").forEach(b => b.onclick = () => { f.kind = b.dataset.fkind; reset(); });
  $("#feedNew").onclick = feedShowNew;
  $("#feedPlay").onclick = () => { const q = feedSongQueue(); if (q.length) { spSetQueue(q, q[0].src); spLoadItem(q[0], true); } };
  paintFeed();
  /* For you waits a moment to find out who your people are. It never waits long. */
  const asked = new Set(["following", "friends"]);
  f.meet = late => { if (feed !== f || f.met || (!late && (asked.size || !projectsLoaded))) return; f.met = true; if (f.scope === "foryou") feedMaybeMore(); };
  const edge = name => routeSubs.push(onSnapshot(collection(db, "users", email, name), snap => {
    if (feed !== f) return; f[name] = new Set(snap.docs.map(d => lowerEm(d.id))); if (f.loaded) { paintFeed(); feedMaybeMore(); }
    if (!snap.metadata.fromCache || snap.size) { asked.delete(name); f.meet(); }
  }, () => { asked.delete(name); f.meet(); }));
  edge("following"); edge("friends");
  const late = setTimeout(() => f.meet(true), 2500);
  Promise.all([loadProfiles(), tastes.then(t => t(), e => { console.warn("for you:", e); return null; })]).then(([m, t]) => { if (feed !== f) return; f.profiles = m; f.taste = t; f.ready = true; feedLoadMore(); });
  /* What you stop on. A post you've looked at drops down next time, and reading one counts a little. */
  if (window.IntersectionObserver) f.eye = new IntersectionObserver(seen => seen.forEach(s => f.near[s.isIntersecting ? "add" : "delete"](s.target)), { rootMargin: "-25% 0px -25% 0px" });
  const look = setInterval(() => {
    if (!f.taste || document.hidden || document.querySelector(".exp.open") || document.body.classList.contains("sp-full-open")) return;
    const seen = [];
    f.near.forEach(card => { const p = f.items.get(card.dataset.post); if (!p) return; card._eye = (card._eye || 0) + 1; if (card._eye === 2) seen.push(p); if (card._eye === 8) f.taste.note("read", p); });
    if (seen.length) f.taste.seen(seen);
  }, 1000);
  const onScroll = () => { if (feed === f) feedMaybeMore(); };
  window.addEventListener("scroll", onScroll, { passive: true }); window.addEventListener("resize", onScroll);
  const clock = setInterval(() => document.querySelectorAll("#feedList [data-when]").forEach(x => { x.textContent = fmtWhen(Number(x.dataset.when)); }), 60000);
  routeSubs.push(() => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); clearInterval(clock); clearInterval(look); clearTimeout(late); if (f.eye) f.eye.disconnect(); });
}
/* Called when leaving the page: remember the spot, start the next page at its top. */
function leaveFeed() {
  if (!feed) return;
  feedMemory = { at: Date.now(), y: window.scrollY, kind: feed.kind, size: Math.min(isForYou(feed) ? 96 : 60, Math.max(FEED_PAGE, feed.items.size)) };
  if (isForYou(feed) && feedVisible(feed).length) Object.assign(feedMemory, { order: feed.order, seed: feed.seed, newest: Math.max(...[...feed.items.values()].map(postCreatedMs)) });
  feed = null;
  window.scrollTo({ top: 0, behavior: "instant" });
}
function feedShowNew() {
  const f = feed; if (!f) return;
  if (isForYou(f)) {
    const fresh = [...f.waiting].map(id => f.items.get(id)).filter(p => forYouShows(f, p)); f.waiting.clear();
    if (fresh.length) f.order.set(f.kind, [...forYouPick(f, fresh, [{ mark: "caught" }], fresh.length).add, ...forYouList(f)]);
    else if (window.scrollY < 40) forYouAgain(); /* tapping Feed at the top is asking for a fresh look */
  }
  f.waiting.clear(); paintFeed(); feedMaybeMore();
  window.scrollTo({ top: 0, behavior: document.documentElement.classList.contains("sp-nomotion") ? "instant" : "smooth" });
}
/* ---- For you ----
   for-you.js decides the order, and learns on this device only. These hand it what it needs. */
const tastes = part("for-you").then(m => { let t = null; return () => t && t.me === email ? t : (t = m.forYou(email)); });
const learn = (what, p) => { tastes.then(t => t().note(what, p)).catch(() => {}); };
tastes.catch(() => {}); /* if it can't load, For you shows everyone, newest first */
function forYouPick(f, posts, placed, n) {
  const all = [...f.items.values()], mates = new Set(projects.flatMap(p => [p.owner, ...(p.members || [])]).map(lowerEm)); mates.delete(email); mates.delete("");
  return f.taste.arrange(posts, { placed, n, seed: f.seed, team: mates, friends: f.friends, following: f.following, all, ms: feedMs, hidden: isHiddenAuthor,
    people: [...mates, ...f.friends, ...f.following].some(em => em !== EMBER_EMAIL), /* Ember is everyone's friend from the start */
    joined: em => tsMsAny((f.profiles[em] || {}).joinedAt),
    live: id => f.items.get(id) || postRefs.get(id), opens: id => projects.some(p => p.id === id),
    reaches: f.done || f.dry > 4 || Math.min(...all.map(feedMs)) < Date.now() - 14 * 864e5 });
}
/* Loaded, but not in place yet. My own reshares never are. */
function forYouRest(f) {
  const placed = new Set(forYouList(f).map(e => e.root));
  return [...f.items.values()].filter(p => !f.waiting.has(p.id) && forYouShows(f, p) && !placed.has(reshareTargetIdOf(p) || p.id) && !(p.kind === "reshare" && lowerEm(p.authorEmail) === email));
}
/* Puts the next few in place under what's already there, loading further back when there's too little to choose from. */
function forYouMore(f) {
  if (!f.met || f.tracing) return paintFeedEnd();
  const list = forYouList(f), rest = forYouRest(f);
  if (f.done || rest.length >= 20 || f.dry >= 3) {
    const { add } = forYouPick(f, rest, list, FEED_PAGE);
    if (add.length) {
      list.push(...add); f.dry = 0;
      const meetSpot = list.length > 4 && !list.some(e => e.mark === "people") && f.following.size + f.friends.size < 10 ? feedPeople(f).slice(0, 3) : [];
      if (meetSpot.length) list.splice(list.findIndex((e, i) => i > 3 && e.id), 0, { mark: "people", who: meetSpot });
      paintFeed(); return feedMaybeMore();
    }
  }
  if (f.done || f.dry >= 6) return paintFeedEnd();
  f.dry++; feedLoadMore();
}
/* A fresh look: everything is ranked again, and what you've just seen drops down. */
function forYouAgain() {
  const f = feed; if (!f || !isForYou(f)) return;
  f.order.clear(); f.seed = Date.now() % 1e9; f.dry = 0; f.nodes.forEach(n => { n._eye = 0; });
  forYouMore(f);
}
/* Why a post by someone you don't know is here, and a way to follow them. */
function forYouWhy(f, why) {
  const who = (why.who || []).map(em => displayLabel(em, f.profiles));
  return why.t === "liked" ? "Liked by " + (why.more ? `${who.join(", ")} and ${why.more} more` : who.join(" and ")) : { new: "New to the feed", popular: "Popular right now", song: "A song you might like" }[why.t] || "Suggested for you";
}
function forYouDress(f, card, p, why) {
  const text = why ? forYouWhy(f, why) : ""; if ((card._why || "") === text) return;
  card._why = text; card.querySelectorAll(".fy-why,.fy-follow").forEach(x => x.remove()); if (!text) return;
  card.insertAdjacentHTML("afterbegin", `<p class="fy-why">${ico("spark")}<span>${esc(text)}</span></p>`);
  const menu = card.querySelector(".p-author>.post-more,.rs-head>.post-more"); if (menu) menu.insertAdjacentHTML("beforebegin", followSpotHTML(lowerEm(p.authorEmail)));
}
function forYouMark(f, e) {
  const box = document.createElement("div");
  if (e.mark === "caught") { box.className = "fy-mark"; box.innerHTML = `${ico("check")}<b>You're all caught up</b><p>You've seen everything new from your people. Here's more from Song Pool.</p>`; }
  else { box.className = "fy-people"; box.innerHTML = `<h3>People to follow</h3>${e.who.map(em => `<div class="row">${avatarLink(em, f.profiles)}<div class="grow"><b>${nameLink(em, f.profiles)}</b><small>${esc(handleOf(em, f.profiles))}</small></div>${followSpotHTML(em)}</div>`).join("")}`; }
  return box;
}
/* Follow buttons inside the feed stay put and turn into Following. */
const followSpotHTML = em => `<button type="button" class="small fy-follow" data-fyfollow="${esc(em)}">Follow</button>`;
function paintFollowSpots(f) {
  document.querySelectorAll("#feedList [data-fyfollow]").forEach(b => {
    const em = b.dataset.fyfollow, on = f.following.has(em); b.textContent = on ? "Following" : "Follow"; b.setAttribute("aria-pressed", on);
    b.onclick = async () => { if (b.disabled) return; b.disabled = true; try { await (f.following.has(em) ? unfollowPerson : followPerson)(em, displayLabel(em, f.profiles)); } catch (e) { toast(errText(e), true); } b.disabled = false; };
  });
}
function feedLoadMore() {
  const f = feed; if (!f || !f.ready || f.loading || f.done) return;
  f.loading = true; f.error = ""; paintFeedEnd();
  const prev = f.pages[f.pages.length - 1];
  const page = { ids: new Set(), last: null, live: false, newest: 0, size: prev ? isForYou(f) ? FEED_PAGE * 2 : FEED_PAGE : f.first };
  f.pages.push(page);
  const q = query(collection(db, "posts"), orderBy("createdAt", "desc"), ...(prev ? [startAfter(prev.last)] : []), limit(page.size));
  /* includeMetadataChanges: the first answer can be a partial one from cache; only the server's counts as the page. */
  routeSubs.push(onSnapshot(q, { includeMetadataChanges: true }, snap => { if (feed === f) feedTake(f, page, snap); }, e => {
    if (feed !== f) return;
    if (!page.live) f.pages = f.pages.filter(x => x !== page);
    f.loading = false; f.error = errText(e); paintFeedEnd();
  }));
}
/* Reshares from before v30.5 don't say which post they're of. It's looked up once and filled in,
   so a post and its reshare never both show in For you, and the reshare gets the real counts. */
const tracedReshares = new Map();
function traceReshares(f, docs) {
  const lost = docs.filter(p => p.kind === "reshare" && p.reshareOf && !p.reshareOf.postId), fill = p => { const id = tracedReshares.get(p.id); if (id && p.reshareOf && !p.reshareOf.postId) p.reshareOf.postId = id; };
  lost.forEach(fill);
  const ask = lost.filter(p => !tracedReshares.has(p.id)); if (!ask.length) return;
  f.tracing++;
  const found = ask.map(p => resolveLegacyOriginalId(p.reshareOf, null).catch(() => "").then(id => { tracedReshares.set(p.id, id); fill(p); const now = f.items.get(p.id); if (now) fill(now); }));
  Promise.race([Promise.all(found), new Promise(r => setTimeout(r, 2500))]).then(() => { f.tracing--; if (feed !== f) return; paintFeed(); feedMaybeMore(); });
}
function feedTake(f, page, snap) {
  const cached = !!snap.metadata.fromCache;
  const docs = snap.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }));
  const ids = new Set(docs.map(d => d.id)), any = feedVisible(f).length > 0;
  docs.forEach(p => {
    const old = postRefs.get(p.id);
    if (old && old.commentCount) p.commentCount = old.commentCount; /* counted from the thread, the stored number is always 0 */
    if (!f.items.has(p.id) && (page.live ? postCreatedMs(p) > page.newest : f.since && postCreatedMs(p) > f.since)) {
      if (lowerEm(p.authorEmail) !== email) { if (any || !page.live) f.waiting.add(p.id); }
      else if (p.kind === "reshare") f.quiet.add(p.id); /* my own reshare: the button already says so */
      else f.order.forEach((list, kind) => { if (list.length && (kind === "all" || p.kind === kind)) list.unshift({ id: p.id, root: p.id, by: email, from: email, why: null }); }); /* what I post goes straight to the top */
    }
    postRefs.set(p.id, p);
    if (f.quiet.has(p.id)) return;
    if (f.items.has(p.id)) paintPostCounts(p);
    f.items.set(p.id, p);
  });
  if (cached) { ids.forEach(id => page.ids.add(id)); if (f.items.size) paintFeed(); return; }
  /* Gone from this page: deleted, unless newer posts just pushed it past the page's end. */
  const tail = docs.length ? postCreatedMs(docs[docs.length - 1]) : 0;
  page.ids.forEach(id => {
    if (ids.has(id) || f.pages.some(o => o !== page && o.ids.has(id))) return;
    const p = f.items.get(id);
    if (p && docs.length >= page.size && postCreatedMs(p) <= tail) return;
    f.items.delete(id); f.waiting.delete(id); f.nodes.delete(id); postRefs.delete(id);
  });
  page.ids = ids;
  if (docs.length) page.last = snap.docs[docs.length - 1];
  if (!page.live) {
    page.live = true; page.newest = docs.reduce((m, p) => Math.max(m, postCreatedMs(p)), 0);
    f.loading = false; f.loaded = true; f.done = docs.length < page.size;
  }
  traceReshares(f, docs);
  paintFeed();
  if (f.y) { const y = f.y; f.y = 0; topHold++; window.scrollTo({ top: y, behavior: "instant" }); }
  feedMaybeMore();
}
function feedMaybeMore() {
  const f = feed, end = $("#feedEnd");
  if (!f || !end || !f.loaded || f.loading || f.error) return;
  if (end.getBoundingClientRect().top > window.innerHeight + 900) return;
  if (isForYou(f)) return forYouMore(f);
  if (f.done || f.dry >= 6) return;
  const n = feedVisible(f).length;
  f.dry = n > f.shown ? 0 : f.dry + 1; f.shown = n; /* a filter that matches nothing stops after a few pages */
  if (f.dry >= 6) return paintFeedEnd();
  feedLoadMore();
}
function paintFeed() {
  const f = feed, list = $("#feedList"); if (!f || !list) return;
  document.querySelectorAll("[data-fscope]").forEach(b => { const on = b.dataset.fscope === f.scope; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
  document.querySelectorAll("[data-fkind]").forEach(b => { const on = b.dataset.fkind === f.kind; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
  const ranked = f.ready && isForYou(f) ? forYouRows(f) : null, want = f.ready ? feedVisible(f) : [], fresh = document.createElement("div");
  want.forEach(p => {
    const sig = postSig(p), had = f.nodes.get(p.id);
    if (had && had._sig === sig) return;
    fresh.insertAdjacentHTML("beforeend", postCardHTML(p, f.profiles, { feed: true }));
    const card = fresh.lastElementChild; card._sig = sig; f.nodes.set(p.id, card);
    if (had && f.eye) f.eye.unobserve(had);
    if (f.eye) f.eye.observe(card);
  });
  if (fresh.children.length) { wirePostCards(fresh, f.profiles, null); wireFeedMenus(fresh); }
  const why = new Map((ranked || []).map(e => [e.id, e.why])); want.forEach(p => forYouDress(f, f.nodes.get(p.id), p, why.get(p.id)));
  const keep = new Set((ranked || want).map(e => e.mark ? e.box || (e.box = forYouMark(f, e)) : f.nodes.get(e.id)));
  [...list.children].forEach(n => { if (!keep.has(n)) n.remove(); });
  let at = list.firstElementChild;
  keep.forEach(n => { if (n === at) at = at.nextElementSibling; else list.insertBefore(n, at); });
  paintSpBar(); paintFollowSpots(f);
  const waiting = isForYou(f) ? [...f.waiting].filter(id => forYouShows(f, f.items.get(id))).length : feedVisible(f, true).length - want.length, pill = $("#feedNew");
  pill.hidden = waiting < 1; pill.textContent = `↑ ${waiting} new post${waiting === 1 ? "" : "s"}`;
  $("#feedPlay").hidden = f.kind !== "song" || feedSongQueue().length < 2;
  if (f.loaded) { markFeedSeen((ranked ? [...f.items.values()].filter(p => !f.waiting.has(p.id)) : want).reduce((m, p) => Math.max(m, feedMs(p)), 0)); paintFeedSide(); }
  paintFeedEnd();
}
function paintFeedEnd() {
  const f = feed, end = $("#feedEnd"); if (!f || !end) return;
  const n = $("#feedList").querySelectorAll(".postcard").length;
  if (f.error) { end.innerHTML = `<div class="feed-note"><p class="msg bad">The feed didn't load. ${esc(f.error)}</p><button type="button" class="small" data-fretry>Try again</button></div>`; end.querySelector("[data-fretry]").onclick = () => { f.error = ""; feedLoadMore(); }; return; }
  if (!f.loaded || f.loading || (isForYou(f) && (!f.met || f.tracing))) { end.innerHTML = n ? '<div class="feed-note">Loading more…</div>' : '<div class="feed-skel" aria-label="Loading posts"><i></i><b></b><b></b></div>'.repeat(3); return; }
  if (isForYou(f) && forYouRest(f).length) { end.innerHTML = ""; return; } /* there's more, it's put in place as you get there */
  if (!f.done && f.dry >= 6) { end.innerHTML = '<div class="feed-note"><p>Nothing else recent matches.</p><button type="button" class="small" data-fdeeper>Look further back</button></div>'; end.querySelector("[data-fdeeper]").onclick = () => { f.dry = isForYou(f) ? 3 : 0; feedLoadMore(); }; return; }
  if (!f.done) { end.innerHTML = ""; return; }
  if (n) { end.innerHTML = `<div class="feed-note">${isForYou(f) ? "That's everything for now." : "You're all caught up."}</div>`; return; }
  const what = { all: "posts", thought: "thoughts", song: "songs", project: "projects" }[f.kind];
  if (f.scope === "following") {
    end.innerHTML = `<div class="feed-empty"><b>No ${what} from people you follow yet.</b><p>This shows posts from people you follow and your friends.</p>${feedPeopleHTML(f)}</div>`;
    wireFeedPeople(end);
  } else end.innerHTML = `<div class="feed-empty"><b>No ${what} yet.</b><p>${f.kind === "song" ? "Post an MP3 or paste a song link above, and it plays right here for everyone." : f.kind === "project" ? "Share one of your projects above." : "Be the first. Write something above."}</p></div>`;
}
/* ---- people to follow ---- */
function feedPeople(f) {
  const known = Object.keys(allowlistRoles).length > 0, latest = {};
  f.items.forEach(p => { const a = lowerEm(p.authorEmail); latest[a] = Math.max(latest[a] || 0, feedMs(p)); });
  return Object.keys(f.profiles).map(lowerEm)
    .filter(em => em !== email && !f.following.has(em) && !isHiddenAuthor(em) && (!known || allowlistRoles[em]))
    .sort((a, b) => (latest[b] || 0) - (latest[a] || 0) || displayLabel(a, f.profiles).localeCompare(displayLabel(b, f.profiles))).slice(0, 5);
}
function feedPeopleHTML(f) {
  return feedPeople(f).map(em => `<div class="row">${avatarLink(em, f.profiles)}<div class="grow"><b>${nameLink(em, f.profiles)}</b><small>${esc(handleOf(em, f.profiles))}</small></div><button type="button" class="small" data-ffollow="${esc(em)}">Follow</button></div>`).join("");
}
function wireFeedPeople(box) {
  box.querySelectorAll("[data-ffollow]").forEach(b => b.onclick = () => run(b, () => followPerson(b.dataset.ffollow, displayLabel(b.dataset.ffollow, feed ? feed.profiles : {}))));
}
function paintFeedSide() {
  const side = $("#feedSide"); if (!side || !feed) return;
  const html = feedPeopleHTML(feed); if (side._html === html) return;
  side._html = html; side.hidden = !html;
  side.innerHTML = html ? `<div class="card flush"><h3>People to follow</h3>${html}<p class="note"><a href="#/friends">Find someone else</a></p></div>` : "";
  wireFeedPeople(side);
}
/* ---- follow / mute inside a card's ⋯ menu ---- */
function wireFeedMenus(box) {
  box.querySelectorAll("details.post-more").forEach(d => d.addEventListener("toggle", () => {
    const b = d.querySelector("[data-feedfollow]");
    if (d.open && b && feed) b.textContent = (feed.following.has(b.dataset.feedfollow) ? "Unfollow " : "Follow ") + displayLabel(b.dataset.feedfollow, feed.profiles);
  }));
  box.querySelectorAll("[data-feedfollow]").forEach(b => b.onclick = () => run(b, async () => {
    const em = b.dataset.feedfollow, name = displayLabel(em, feed ? feed.profiles : {});
    if (feed && feed.following.has(em)) await unfollowPerson(em, name); else await followPerson(em, name);
    const d = b.closest("details"); if (d) d.open = false;
  }));
  box.querySelectorAll("[data-feedless]").forEach(b => b.onclick = () => {
    const f = feed, p = f && f.items.get(b.dataset.feedless); if (!p || !f.taste) return;
    b.closest("details").open = false; const undo = f.taste.less(p); paintFeed(); feedMaybeMore();
    toastUndo("You'll see less like this.", { ms: 7000, onUndo: () => { undo(); paintFeed(); } });
  });
  box.querySelectorAll("[data-feedmute]").forEach(b => b.onclick = () => run(b, async () => {
    const em = b.dataset.feedmute, name = displayLabel(em, feed ? feed.profiles : {});
    await setNotifyMuted(em, true); paintFeed();
    toastUndo(`Muted ${name}. Their posts and alerts are hidden.`, { ms: 7000, onUndo: () => setNotifyMuted(em, false).then(paintFeed).catch(e => toast(errText(e), true)) });
  }));
}
/* Songs in the feed play on into the next song in the feed. */
function feedSongQueue() {
  if (!feed) return [];
  const seen = new Set(), out = [];
  feedVisible(feed).forEach(p => {
    const id = p.kind === "reshare" ? reshareTargetIdOf(p) : p.id;
    const s = p.kind === "reshare" ? (postRefs.get(id) || p.reshareOf) : p;
    const src = s && s.kind === "song" ? audioSrcOf(s) : "";
    if (!src || seen.has(src)) return; seen.add(src);
    out.push({ src, title: s.title || s.fileName || "song", storagePath: s.storagePath || "", cover: coverOf(s) || "", projectId: "", songId: "", trackId: null,
      label: displayLabel(s.authorEmail, feed.profiles), singleOwner: lowerEm(s.authorEmail), singleId: s.singleId || "", postId: id || "" });
  });
  return out;
}
/* ---- unseen count on the Feed tab ---- */
let feedLatest = [];
const feedSeenAt = () => { try { return Number(localStorage.getItem("sp_feedseen_" + email)) || 0; } catch (_) { return 0; } };
function markFeedSeen(ms) {
  if (ms > feedSeenAt()) { try { localStorage.setItem("sp_feedseen_" + email, String(ms)); } catch (_) {} }
  paintFeedBadge();
}
function paintFeedBadge() {
  const el = $("#navFeed"); if (!el) return;
  const seen = feedSeenAt(), n = feedLatest.filter(p => lowerEm(p.authorEmail) !== email && !isHiddenAuthor(p.authorEmail) && feedMs(p) > seen).length;
  el.style.display = n ? "" : "none"; el.textContent = n > 9 ? "9+" : n;
}
function wireFeedBadge() {
  navUnsub.push(onSnapshot(query(collection(db, "posts"), orderBy("createdAt", "desc"), limit(10)), snap => {
    feedLatest = snap.docs.map(d => d.data({ serverTimestamps: "estimate" })); paintFeedBadge();
  }, () => {}));
}
/* ---- shared by every post card: links, menu, edit ---- */
function postTextHTML(text) {
  return String(text || "").split(/(https?:\/\/[^\s<>"]+|@[a-z0-9_.]{3,30})/gi).map((bit, i, all) => {
    if (i % 2 === 0 || (bit[0] === "@" && /[\w.@/]$/.test(all[i - 1]))) return esc(bit); /* "me@site.com" isn't a mention */
    const tail = (bit.match(/[.,!?;:)'\]]+$/) || [""])[0], core = tail ? bit.slice(0, -tail.length) : bit;
    return (core.startsWith("@") ? `<a href="#/profile/${encodeURIComponent(core.toLowerCase())}">${esc(core)}</a>` : `<a href="${esc(core)}" target="_blank" rel="noopener noreferrer">${esc(core)}</a>`) + esc(tail);
  }).join("");
}
/* A song posted from the composer keeps its title as the first line of its text. */
function postBodyText(p) {
  const t = String(p.text || "");
  if (p.kind !== "song" || !p.title) return t;
  const nl = t.indexOf("\n"), first = (nl < 0 ? t : t.slice(0, nl)).trim();
  return first.slice(0, 120) === String(p.title).trim() ? (nl < 0 ? "" : t.slice(nl + 1).trim()) : t;
}
const moreMenu = (label, items) => `<details class="post-more"><summary aria-label="${esc(label)}" title="More">⋯</summary><div class="post-menu">${items}</div></details>`;
function postMenuHTML(post, opts, pinned) {
  const id = esc(post.id), mine = lowerEm(post.authorEmail) === email, who = esc(lowerEm(post.authorEmail));
  return `<details class="post-more"><summary aria-label="More for this post" title="More">⋯</summary><div class="post-menu">
    <button type="button" data-copypost="${esc(reshareTargetIdOf(post) || post.id)}">Copy link</button>
    ${keepBtn(keepOf(post))}${listBtn(keepOf(post))}
    ${mine && post.kind !== "reshare" ? `<button type="button" data-editpost="${id}">Edit text</button>` : ""}
    ${mine ? `<button type="button" data-pinpost="${id}">${pinned ? "Unpin from profile" : "Pin to profile"}</button><button type="button" class="danger" data-delpost="${id}">Delete</button>` : ""}
    ${!mine && opts.feed ? `<button type="button" data-feedless="${id}">Not interested</button><button type="button" data-feedfollow="${who}">Follow</button><button type="button" data-feedmute="${who}">Mute</button>` : ""}
    ${mine ? "" : `<button type="button" data-report="${id}">Report</button>`}
  </div></details>`;
}
/* Safety (safety.js): Report, the reports list, Change password, Delete my account. Fetched when first used. */
const hasPassword = () => user.providerData ? user.providerData.some(p => p.providerId === "password") : true;
/* Admins only: someone's allowlist entry, from their id. */
async function entryRefOf(who) {
  if (!isPid(who)) return doc(db, "allowlist", who);
  const hit = await getDocs(query(collection(db, "allowlist"), where("id", "==", who), limit(1)));
  if (!hit.size) throw new Error("They're not on the list any more."); return hit.docs[0].ref;
}
/* Banning someone takes their public page down too. */
async function pageDown(who) { try { const u = await getDoc(doc(db, "users", who)), h = u.exists() && storedHandle(u.data()); if (isValidHandle(h)) await Promise.all(["pages", "portfolios"].map(c => deleteDoc(doc(db, c, h)))); } catch (e) { console.warn("page:", e); } }
const safetyKit = () => part("safety").then(m => ({ m, x: {
  certain: async fn => { needNet(); mustLand++; try { return await fn(); } finally { mustLand--; } }, /* no "saved for later" here */
  db, user, email, mail, projects, doc, collection, query, where, getDoc, getDocs, setDoc, updateDoc, deleteDoc, deleteUser, writeBatch, increment, onSnapshot, serverTimestamp, arrayRemove,
  esc, run, toast, repaint, confirmClick, errText, authErr, fmtWhen, loadProfiles, profileHref, storedHandle, sweepStaleDialogs, storagePathsOf, deleteStored, wipeProject, lower: lowerEm, ms: tsMsAny,
  takeDown: id => marketStatus(id, "down"), eraseMarket: async x => (await part("market")).eraseMarket(x), eraseFeedback: async x => (await part("feedback")).eraseFeedback(x), dropFeedback: id => deleteDoc(doc(db, "feedback", id)), nameOf: displayLabel, removePost: id => deleteFeedPostsCascade30922([id]), ban: async who => { await pageDown(who); return updateDoc(await entryRefOf(who), { banned: true, bannedAt: serverTimestamp(), bannedBy: email }); },
  leave: async p => { await (await songPage).takeBackVotes(songKit(), p.id).catch(() => {}); return updateDoc(doc(db, "projects", p.id), Object.fromEntries(["members", "editors", "admins"].map(k => [k, (p[k] || []).filter(e => e !== email)]))); },
  decline: pid => { const b = writeBatch(db); b.update(doc(db, "projects", pid), new FieldPath("invited", email), deleteField()); b.delete(inviteRef(email, pid)); return b.commit(); },
  hasPassword: hasPassword(), newPassword: pw => updatePassword(user, pw), resetMail: () => sendPasswordResetEmail(auth, user.email),
  proveItsMe: async pw => {
    if (pw !== null) return reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, pw));
    if (!window.songPoolApp) return reauthenticateWithPopup(user, new GoogleAuthProvider());
    const t = await window.songPoolApp.googleSignIn(); return reauthenticateWithCredential(user, GoogleAuthProvider.credential(t.idToken, t.accessToken || null));
  },
  pause: () => { stopAll(); clearInterval(presenceTimer); presenceTimer = null; myProfile = { ...myProfile, showOnline: false }; },
  gone: () => { try { Object.keys(localStorage).filter(k => k.startsWith("sp_")).forEach(k => localStorage.removeItem(k)); } catch (_) {} location.hash = ""; renderLogin(); toast("Your account is deleted."); }
} }));
document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest("[data-report]"), p = b && postRefs.get(b.dataset.report); if (!p) return;
  b.closest("details").open = false; const who = lowerEm(p.authorEmail);
  safetyKit().then(({ m, x }) => m.openReport(x, { kind: "post", id: p.id, about: who, name: p.authorName || displayLabel(who, {}), text: p.text || p.title || "" })).catch(err => toast(errText(err), true));
});
document.addEventListener("click", e => document.querySelectorAll("details.post-more[open]").forEach(d => { if (!d.contains(e.target)) d.open = false; }));
/* A menu near the bottom opens upwards, so the bar and the player never cover it, and one near an edge opens away from it.
   With no room for it above or below, it slides to where it fits. */
document.addEventListener("toggle", ev => {
  const d = ev.target, m = d.matches && d.matches("details.post-more") && d.querySelector(".post-menu"); if (!m) return; delete d.dataset.up; delete d.dataset.side; m.style.marginTop = m.style.maxHeight = ""; if (!d.open || d.closest(".sp-more")) return; /* the player's own never goes up, over a video */
  const bars = [".top nav", "#spBar"].map(s => document.querySelector(s)).filter(b => b && !b.contains(d) && getComputedStyle(b).position === "fixed").map(b => b.getBoundingClientRect()).filter(r => r.height && r.top > innerHeight / 2);
  const r = m.getBoundingClientRect(), film = document.querySelector("#spOut iframe"), v = film && !film.closest(".is-full") && film.getBoundingClientRect(); if (v && v.height && v.left < r.right && v.right > r.left) bars.push(v); /* a video floats above the bar */
  const floor = Math.min(innerHeight, ...bars.map(b => b.top)), roof = 64; if (r.bottom > floor - 4) { if (d.getBoundingClientRect().top - r.height > roof) d.dataset.up = "1"; else if (!d.closest("#spBar,dialog,.exp")) { m.style.marginTop = Math.round(Math.max(roof - r.top, floor - 8 - r.bottom)) + "px"; if (r.height > floor - 8 - roof) m.style.maxHeight = Math.round(floor - 8 - roof) + "px"; } } if (r.right > innerWidth - 2) d.dataset.side = "right"; else if (r.left < 2) d.dataset.side = "left";
}, true);
document.addEventListener("keydown", e => { if (e.key === "Escape") document.querySelectorAll("details.post-more[open]").forEach(d => { d.open = false; }); });
function wirePostMenus(rootEl) {
  rootEl.querySelectorAll("[data-copypost]").forEach(b => b.onclick = () => { b.closest("details").open = false; copyLink("#/post/" + encodeURIComponent(b.dataset.copypost)); });
  rootEl.querySelectorAll("[data-editpost]").forEach(b => b.onclick = () => {
    const card = b.closest("[data-post]"), p = postRefs.get(b.dataset.editpost); if (!card || !p) return;
    b.closest("details").open = false;
    const open = card.querySelector(".post-edit"); if (open) { open.querySelector("textarea").focus(); return; }
    const old = card.querySelector(".post-text"), form = document.createElement("form"); form.className = "post-edit";
    form.innerHTML = `<textarea maxlength="600" rows="4" aria-label="Edit your post"></textarea>${p.kind === "thought" ? '<div class="c-out" hidden></div>' : ""}<div class="c-row"><button class="hot small">Save</button><button type="button" class="small" data-canceledit>Cancel</button></div>`;
    const box = form.querySelector("textarea"); box.value = postBodyText(p); const outside = p.kind === "thought" ? wireOutside(form.querySelector(".c-out"), box, p.title || "") : null;
    const cardNow = outside && card.querySelector(":scope > .xs"); if (cardNow) cardNow.hidden = true;
    if (old) { old.hidden = true; old.after(form); } else card.querySelector(".p-author").after(form);
    const shut = () => { form.remove(); if (old) old.hidden = false; if (cardNow) cardNow.hidden = false; };
    form.querySelector("[data-canceledit]").onclick = shut;
    form.onsubmit = ev => { ev.preventDefault(); run(form.querySelector(".hot"), async () => {
      const text = box.value.trim();
      if (!text && p.kind === "thought" && !p.mediaURL) throw new Error("A thought needs some text. Delete the post if you don't want it.");
      const title = outside ? outside.name() : p.title || "", named = title !== (p.title || "");
      if (named || text !== postBodyText(p)) { await updateDoc(doc(db, "posts", p.id), { text, ...(named ? { title } : {}), editedAt: serverTimestamp() }); toast("Post updated."); }
      shut();
    }); };
    box.focus(); box.setSelectionRange(box.value.length, box.value.length);
  });
}

/* ---------- v11: profile feed sections ----------
   Shared by my profile and public profiles. Each section subscribes live:
   posts (where authorEmail==target), singles (users/{target}/singles),
   public notes (where ownerEmail==target — filtered client-side to visible public). */
function profileSectionsHTML(target, isMine) {
  /* v30: my own profile opens on the tab picked in Settings → Profile
     opens on (defaultTab). Other people's profiles always open on Posts. */
  const startTab = isMine ? (mySprefs().defaultTab || "posts") : "posts";
  const on = t => startTab === t ? " on" : "";
  const disp = t => startTab === t ? "" : ' style="display:none"';
  return `<div class="pf-tabs" role="tablist">
      <button type="button" data-ptab="posts" class="${on("posts").trim()}">Posts</button>
      <button type="button" data-ptab="singles" class="${on("singles").trim()}">Singles</button>
      <button type="button" data-ptab="playlists">Playlists</button>
      <button type="button" data-ptab="shop" hidden>Shop</button>
      <button type="button" data-ptab="notes" class="${on("notes").trim()}">Public notes</button>
      ${isMine ? `<button type="button" data-ptab="followers">Followers</button>` : ""}
    </div>
    ${isMine ? `<div class="pf-sec" data-psec="followers" style="display:none"><div data-followlist><div class="empty">Loading…</div></div></div>` : ""}
    <div class="pf-sec" data-psec="posts"${disp("posts")}>
      ${isMine ? composerHTML() : ""}
      <div data-postlist><div class="empty">Loading posts…</div></div>
    </div>
    <div class="pf-sec" data-psec="singles"${disp("singles")}>
      ${isMine ? `<div class="composer"><h3 style="margin-top:0">Publish a single</h3>
        <input type="text" data-single-title maxlength="120" placeholder="Single title (defaults to file name)" style="width:100%;margin-bottom:10px">
        <div class="filepick"><span class="filepick-label">Song file (MP3)</span><input type="file" data-single-file accept="audio/mpeg,.mp3" aria-label="Song file (MP3)" style="width:100%"></div>
        <div class="filepick"><span class="filepick-label">Cover art (image, optional)</span><div class="coverpick"><img data-single-coverimg alt="" style="display:none"><input type="file" data-single-coverfile accept="image/*" aria-label="Cover art (optional)"><input type="text" data-single-coverurl placeholder="…or cover image URL" style="flex:1;min-width:150px"></div></div>
        <div data-single-prev></div>
        <div class="c-row" style="margin-top:11px"><button type="button" class="hot" data-single-post>Publish single</button><span class="note" style="margin:0">MP3 only · up to ${esc(fmtSize(SONG_MAX))} · cover optional.</span></div>
      </div>` : ""}
      <div data-singlelist><div class="empty">Loading singles…</div></div>
    </div>
    <div class="pf-sec" data-psec="playlists" style="display:none"><div data-pflists></div></div>
    <div class="pf-sec" data-psec="shop" style="display:none"><div data-pfshop></div></div>
    <div class="pf-sec" data-psec="notes"${disp("notes")}>
      <div data-notelist><div class="empty">Loading public notes…</div></div>
    </div>`;
}
/* v27 (suggested by Claude, finished here): one clean tile row for singles —
   cover, a proper round play button, title + mono meta, delete. The play
   button carries the cover so the shared bottom bar shows it too. */
function singleTileHTML(s, isMine, owner = "") {
  const title = s.title || s.fileName || "Untitled";
  const src = audioSrcOf(s);
    const play = src ? `<button type="button" class="songtile-play" data-playbtn data-src="${esc(src)}" data-title="${esc(title)}" data-cover="${esc(coverOf(s) || "")}" aria-label="Play ${esc(title)}"><span hidden data-spmetajson="${esc(JSON.stringify({ q: "single", owner: s.ownerEmail || "", pidDoc: s.postId || "", sid: s.id || "" }))}"></span>${spIco(SP_PLAY)}</button>` : "";
  return `<div class="songtile">${coverHTML(s)}${play}${isMine || !src ? "" : keepBtn({ id: s.postId ? "p_" + s.postId : "s_" + s.id, title, owner: lowerEm(s.ownerEmail || owner), postId: s.postId || "", singleId: s.id }, true)}<div class="songtile-body"><div class="t">${esc(title)}</div><div class="songtile-meta">${esc(fmtSize(s.fileSize || 0))} · ${esc(fmtWhen(s.createdAt))}</div>${madeTag(s)}${isMine ? `<div class="songtile-actions"><button type="button" class="small" data-swapsingle="${esc(s.id)}" title="Put a new MP3 under it. Likes and comments stay">Swap audio</button><button type="button" class="small danger" data-delsingle="${esc(s.id)}">Delete</button></div>` : ""}</div></div>`;
}
function noteCardHTML(n, profiles = {}) {
  return `<a class="notecardmini" href="#/notes/${encodeURIComponent(n.id)}">
    <div class="meta">public · by ${esc((profiles[n.ownerEmail] && profiles[n.ownerEmail].displayName) || (n.ownerName && !n.ownerName.includes("@") ? n.ownerName : "a teammate"))} · ${esc(fmtWhen(n.createdAt))}</div>
    <h4>${esc(n.title || "Untitled")}</h4>
    <div class="prev">${esc(n.body || "")}</div></a>`;
}
/* The cards beside a profile (profile-side.js), on screens with room for them. Nothing is read for them on a phone.
   Your pool only ever shows on your own page. */
const sideCards = part("profile-side"); sideCards.catch(() => {});
let poolSeen = null; /* the last pool looked up, kept two minutes */
function wireProfileSide(target, isMine, profiles) {
  const box = $("#pfRight"), wide = window.matchMedia("(min-width:900px)"), d = { posts: [], singles: [], pinnedId: "", known: false }, shown = {};
  if (!box || isHiddenAuthor(target)) return () => {};
  let asked = false;
  const here = () => box.isConnected;
  const paint = () => sideCards.then(m => {
    if (!here() || !wide.matches) return;
    shown.song = m.pickSong(d, audioSrcOf, x => tsMsAny(x.createdAt));
    const page = box.closest(".pf-page"); page.classList.toggle("no-side", !isMine && !!shown.asked && !shown.song && !shown.people);
    repaint(box, m.sideHTML(shown, {
      esc, cover: s => coverHTML(s, "songcover"), avatar: u => avatarFor(u.email, profiles, "sm"),
      play: s => spPlayBtnHTML(audioSrcOf(s), s.title || s.fileName || "song", JSON.stringify({ q: "single", owner: target, pidDoc: s.postId || "", sid: s.singleId || "" }), coverOf(s))
    }));
    wirePlayer(box); paintSpBar();
  }).catch(e => console.warn("profile cards:", e));
  const pool = async m => {
    const at = p => tsMsAny(p.updatedAt) || tsMsAny(p.createdAt), p = [...projects].sort((a, b) => at(b) - at(a))[0];
    if (!p) return;
    if (!poolSeen || poolSeen.id !== p.id || Date.now() - poolSeen.when > 120000) {
      const snap = await getDocs(collection(db, "projects", p.id, "tracks"));
      poolSeen = { id: p.id, when: Date.now(), ...m.poolOf(snap.docs.map(x => x.data()).sort((a, b) => (a.order ?? 999) - (b.order ?? 999))), size: snap.size };
    }
    if (poolSeen.size) shown.pool = { ...poolSeen, name: p.name || "Untitled" };
  };
  const people = async () => {
    const ids = who => getDocs(collection(db, "users", who, "friends")).then(s => s.docs.map(x => lowerEm(x.id)));
    const mine = await ids(email), theirs = isMine ? null : new Set(await ids(target));
    const list = mine.filter(em => !isHiddenAuthor(em) && em !== target && (isMine ? isOnlineProfile(profOf(em, profiles)) : theirs.has(em)));
    if (!list.length && !isMine) return;
    const row = em => ({ email: em, name: displayLabel(em, profiles), sub: handleOf(em, profiles), href: profileHref(em) });
    shown.people = { title: isMine ? "Friends online" : `${list.length} mutual friend${list.length === 1 ? "" : "s"}`, note: isMine && !list.length ? (mine.length ? "Nobody's online right now." : "Friends you add show up here.") : "", list: list.slice(0, 6).map(row) };
  };
  const ask = async () => {
    if (asked || !d.known || !here() || !wide.matches) return;
    asked = true;
    people().catch(() => {}).then(() => { shown.asked = true; paint(); });
    if (!isMine) return;
    const m = await sideCards, end = Date.now() + 8000;
    while (!projectsLoaded && here() && Date.now() < end) await new Promise(r => setTimeout(r, 200));
    pool(m).then(paint, () => {});
  };
  /* A column taller than the window sticks by its bottom, so all of it can be reached. */
  const stick = () => [box, box.parentNode.querySelector(".pf-side")].forEach(x => x.style.setProperty("--stick", Math.min(76, window.innerHeight - x.offsetHeight - 110) + "px"));
  if (window.ResizeObserver) { const o = new ResizeObserver(stick); o.observe(box); o.observe(box.parentNode.querySelector(".pf-side")); o.observe(document.documentElement); routeSubs.push(() => o.disconnect()); }
  window.addEventListener("resize", stick); routeSubs.push(() => window.removeEventListener("resize", stick));
  const change = () => { ask(); paint(); };
  wide.addEventListener("change", change); routeSubs.push(() => wide.removeEventListener("change", change));
  return more => { Object.assign(d, more); change(); };
}
function wireProfileSections(target, opts = {}) {
  const isMine = !!opts.isMine;
  /* v30.6.2: profile posts/comments need EVERYONE'S profile docs, not just
     the profile owner's — with only {owner: pr} every name falls back to the
     raw email and verifiedTick() gets undefined, so commenters' names + ticks
     vanished on the profile page (the popup worked because it awaits
     loadProfiles()). Enrich the one map once; paintPosts repaints with it. */
  const profiles = opts.profiles || {};
  const side = wireProfileSide(target, isMine, profiles);
  loadProfiles().then(m => {
    Object.assign(profiles, m);
    if (opts.profiles) Object.assign(opts.profiles, m);
    side({ known: true });
    if (typeof paintPosts === "function") paintPosts();
    if (typeof paintSingles === "function") paintSingles();
  }).catch(() => {});
  const tabsWrap = document.querySelector(".pf-tabs"); if (!tabsWrap) return;
  if (marketOn() && !isHiddenAuthor(target)) market().then(m => m.has(target)).then(has => { const b = tabsWrap.querySelector('[data-ptab="shop"]'); if (has && b) { b.dataset.has = "1"; b.hidden = false; } }).catch(() => {});
  tabsWrap.querySelectorAll("[data-ptab]").forEach(b => b.onclick = () => {
    /* v20: the Followers tab opens the shared list modal instead of an
       in-page section (counts on BOTH profile views open it too). */
    if (isHiddenAuthor(target) && b.dataset.ptab !== "posts") return;
    if (b.dataset.ptab === "followers") { openFollowList(target, "followers"); return; }
    tabsWrap.querySelectorAll("[data-ptab]").forEach(x => x.classList.toggle("on", x === b));
    const lists = b.dataset.ptab === "playlists" && document.querySelector("[data-pflists]"); if (lists && !lists.firstChild) { lists.innerHTML = '<div class="empty">Loading…</div>'; playlists().then(l => l.shownBy(lists, target)).catch(e => { lists.textContent = errText(e); }); }
    const shop = b.dataset.ptab === "shop" && document.querySelector("[data-pfshop]"); if (shop && !shop.firstChild) market().then(m => m.shop(shop, target)).catch(e => { shop.textContent = errText(e); });
    document.querySelectorAll("[data-psec]").forEach(s => s.style.display = s.dataset.psec === b.dataset.ptab ? "" : "none");
  });
  /* posts */
  const postList = document.querySelector("[data-postlist]");
  let postListData = [];
  const paintPosts = () => {
    if (!postList) return;
    /* v30.9.24: timestamp repair. Any of MY posts whose time was saved in an odd shape is saved
       properly, once per page load on my own profile. One with no time at all is left alone: "now"
       would be a lie, and would push it to the top of the feed. Failures are silent and retry next visit. */
    if (isMine && !paintPosts._tsRepair30924) {
      paintPosts._tsRepair30924 = true;
      postListData.forEach(p => {
        if (!p || p.kind === "reshare") return;
        const raw30924 = p.createdAt;
        const isTs30924 = !!(raw30924 && typeof raw30924.toMillis === "function");
        const alt30924 = postCreatedMs(p);
        if (isTs30924 || typeof raw30924 === "number" || !alt30924) return;
        updateDoc(doc(db, "posts", p.id), { createdAt: Timestamp.fromMillis(alt30924) }).catch(() => {});
        p.createdAt = alt30924;
      });
    }
    /* Posts about something deleted are left out, except on my own page. */
    const shown = postListData.filter(p => !isHiddenAuthor(p.authorEmail) && (isMine || postLooksAlive30922(p)));
    /* v30.9.27: sort HERE (not only in the snapshot handler) so a pin/unpin
       repaint re-orders live — the snapshot only re-fires on POST changes,
       and the pin lives on the profile doc. Reads the same sources the
       handler used: my in-memory profile first, then the profiles map. */
    const livePinned30927 = (isMine ? ((myProfile && myProfile.pinnedPostId) || "") : "") || (profiles && profiles[target] && profiles[target].pinnedPostId) || (profiles && profiles[String(target).toLowerCase()] && profiles[String(target).toLowerCase()].pinnedPostId) || "";
    shown.sort((a, b) => (((livePinned30927 && String(b.id) === String(livePinned30927)) ? 1 : 0) - ((livePinned30927 && String(a.id) === String(livePinned30927)) ? 1 : 0)) || (postCreatedMs(b) - postCreatedMs(a)));
    registerPosts(shown);
    side({ posts: shown, pinnedId: livePinned30927 });
    if (!shown.length) { postList.innerHTML = `<div class="empty">${isMine ? "Nothing posted yet — write your first thought above." : "No posts yet."}</div>`; return; }
    postList.innerHTML = shown.map(p => postCardHTML(p, profiles)).join("");
    wirePostCards(postList, profiles, paintPosts);
  };
  const unsubPosts = onSnapshot(query(collection(db, "posts"), where("authorEmail", "==", target)), snap => {
    /* v30.9.23: pinned post leads the profile, then newest first. Sorting
       uses postCreatedMs so number-shaped createdAt posts order correctly
       too (they previously sorted as time 0). */
    const pinnedId30923 = (isMine ? ((myProfile && myProfile.pinnedPostId) || "") : "") || (profiles && profiles[target] && profiles[target].pinnedPostId) || (profiles && profiles[String(target).toLowerCase()] && profiles[String(target).toLowerCase()].pinnedPostId) || "";
    postListData = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (((pinnedId30923 && String(b.id) === String(pinnedId30923)) ? 1 : 0) - ((pinnedId30923 && String(a.id) === String(pinnedId30923)) ? 1 : 0)) || (postCreatedMs(b) - postCreatedMs(a)));
    paintPosts();
  }, e => { if (postList) postList.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; });
  routeSubs.push(unsubPosts);
  if (isMine) {
    const comp = document.querySelector("[data-composer]");
    if (comp) wireComposer(comp, paintPosts);
  }
  /* singles */
  const singleList = document.querySelector("[data-singlelist]");
  let singles = [];
  const delSingleDoc = async s => {
    /* v26: deleting a single removes its linked post (if any) AND the actual
       Storage files — ref-checked, so a reshare or the project song file
       pointing at the same audio keeps it alive. */
    try { await deleteDoc(doc(db, "users", target, "singles", s.id)); } catch (_) {}
    if (s.postId) { try { await deleteFeedPostsCascade30922([s.postId]); } catch (_) { try { await deleteDoc(doc(db, "posts", s.postId)); } catch (_) {} } }
    await deleteStoredPaths(storagePathsOf([s]));
    spPurgeQueueForSong({ singleId: s.id, postId: s.postId || "", src: s.audioUrl || s.dataUrl || "" }); /* v30.9.16: stop the player haunting a deleted single */
  };
  const paintSingles = () => {
    if (!singleList) return;
    if (!singles.length) { singleList.innerHTML = `<div class="empty">${isMine ? "No singles yet — publish one above and it'll live here." : "No singles published yet."}</div>`; return; }
    /* v27: clean tiles via singleTileHTML (the old inline row put the bare
       .m stat-tile class on the meta line and dropped the play button loose
       with no placement — the "messed up" tile in the Commander's shot). */
    singleList.innerHTML = `<div class="songgrid">${singles.map(s => singleTileHTML(s, isMine, target)).join("")}</div>`;
    wirePlayer(singleList);
    if (isMine) swapper().then(m => m.wire(singleList, id => singles.find(x => x.id === id))).catch(() => {});
    if (isMine) singleList.querySelectorAll("[data-delsingle]").forEach(b => b.onclick = async () => {
      if (!confirmClick(b, "Delete this single?")) return;
      const s = singles.find(x => x.id === b.dataset.delsingle); if (!s) return;
      try { await delSingleDoc(s); toast("Single deleted — file removed from storage too."); paintSingles(); }
      catch (err) { toast(errText(err), true); }
    });
  };
  const unsubSingles = onSnapshot(query(collection(db, "users", target, "singles"), orderBy("createdAt", "desc")), snap => {
    singles = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    side({ singles });
    if (!snap.metadata.fromCache) {
      const alive = () => postListData.filter(postLooksAlive30922).length, before = alive();
      shelves.set(String(target).toLowerCase(), new Set(snap.docs.map(d => d.id)));
      if (alive() !== before) paintPosts();
    }
    paintSingles();
  }, e => { if (singleList) singleList.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; });
  routeSubs.push(unsubSingles, () => shelves.delete(String(target).toLowerCase()));
  if (isMine) {
    let sData = null, sCover = "";
    const sTitle = document.querySelector("[data-single-title]");
    const sFile = document.querySelector("[data-single-file]");
    const sPrev = document.querySelector("[data-single-prev]");
    const sCf = document.querySelector("[data-single-coverfile]");
    const sCu = document.querySelector("[data-single-coverurl]");
    const sCi = document.querySelector("[data-single-coverimg]");
    const showC = u => { if (sCi) { sCi.src = u || ""; sCi.style.display = u ? "" : "none"; } };
    if (sFile) sFile.onchange = async () => { const f = sFile.files && sFile.files[0]; if (!f) return;
      try { sData = await prepareSongFile(f, `users/${myPathSeg()}/singles`, document.querySelector("[data-singlebox]") || document.body); if (sPrev) { sPrev.innerHTML = `${prevPlayerHTML(sData, { src: audioSrcOf(sData) || URL.createObjectURL(f), title: sData.fileName })}<div class="note">${esc(sData.fileName)} · ${esc(fmtSize(sData.fileSize))}</div>`; wirePlayer(sPrev); } }
      catch (err) { toast(err.message || String(err), true); sFile.value = ""; sData = null; } };
    if (sCf) sCf.onchange = async () => { const f = sCf.files && sCf.files[0]; if (!f) return;
      try { sCover = await prepareCover(f); if (sCu) sCu.value = ""; showC(coverPreviewUrl(sCover)); } catch (err) { toast(err.message || String(err), true); } };
    if (sCu) sCu.oninput = () => { sCover = ""; showC(sCu.value.trim()); };
    const sBtn = document.querySelector("[data-single-post]");
    if (sBtn) sBtn.onclick = async () => {
      await run(sBtn, async () => {
        if (!sData) throw new Error("Choose an audio file first.");
        const title = ((sTitle && sTitle.value) || "").trim().slice(0, 120) || sData.fileName.replace(/\.[^.]+$/, "");
        const cover = sCover || safeUrl(sCu ? sCu.value.trim() : "");
        const coverUrl = (sCover && typeof sCover === "object") ? await uploadCover(sCover, `covers/singles/${myPathSeg()}`) : cover;
        /* v26: single + post written as ONE linked pair (singleId/postId), so
           deleting either removes both — and the Storage file with them. */
        const sRef = await addDoc(collection(db, "users", email, "singles"), {
          title, made: sData.made || "", fileName: sData.fileName, fileType: sData.fileType, fileSize: sData.fileSize, dataUrl: sData.dataUrl || "", audioUrl: sData.audioUrl || "", storagePath: sData.storagePath || "",
          coverURL: coverUrl, ownerEmail: email, createdAt: serverTimestamp()
        });
        let singlePost = "";
        try { const pRef = await addDoc(collection(db, "posts"), { kind: "song", authorEmail: email, authorName: myName || email, title, text: "", made: sData.made || "", fileName: sData.fileName, fileType: sData.fileType, fileSize: sData.fileSize, dataUrl: sData.dataUrl || "", audioUrl: sData.audioUrl || "", storagePath: sData.storagePath || "", coverURL: coverUrl, singleId: sRef.id, likes: [], commentCount: 0, createdAt: serverTimestamp() }); singlePost = pRef.id; try { await updateDoc(sRef, { postId: pRef.id }); } catch (_) {} } catch (_) {}
        if (singlePost) bell("followers", { postId: singlePost, postKind: "song", postTitle: title });
        toast("Single published.");
        sData = null; sCover = "";
        if (sTitle) sTitle.value = ""; if (sFile) sFile.value = ""; if (sCf) sCf.value = ""; if (sCu) sCu.value = "";
        if (sPrev) sPrev.innerHTML = ""; showC("");
      });
    };
  }
  /* public notes — v21: query the PUBLIC lane (provable by the list rule),
     then filter to this person client-side. The old query filtered by
     ownerEmail==target on SOMEONE ELSE's profile, which no list rule can
     prove from the query alone, so Firestore denied the whole listener
     ("Not allowed" on other people's profiles; own profile worked because
     ownerEmail==me() IS provable). Own profile keeps the owner lane so it
     still counts every note I own. */
  const noteList = document.querySelector("[data-notelist]");
  const notesQ = isMine
    ? query(collection(db, "notes"), where("ownerEmail", "==", target))
    : query(collection(db, "notes"), where("visibility", "==", "public"));
  const unsubNotes = onSnapshot(notesQ, snap => {
    const pub = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(n => n.visibility === "public" && (n.ownerEmail || "").toLowerCase() === String(target).toLowerCase() && !isHiddenAuthor(n.ownerEmail)).sort((a, b) => tsOf(b) - tsOf(a));
    if (!noteList) return;
    noteList.innerHTML = pub.length ? pub.map(n => noteCardHTML(n, profiles)).join("")
      : `<div class="empty">${isMine ? "No public notes yet — make one public in Notes and it'll show up here." : "No public notes yet."}</div>`;
  }, e => { if (noteList) noteList.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; });
  routeSubs.push(unsubNotes);
  /* v14: my Followers tab — live list of who follows me and who I follow */
  if (isMine) {
    const fl = document.querySelector("[data-followlist]");
    if (fl) {
      const row = (em, kind) => `<div class="followrow">${avatarLink(em, profiles)}<div class="grow"><b>${nameLink(em, profiles)}</b>${handleOf(em, profiles) ? `<small>${esc(handleOf(em, profiles))}</small>` : ""}</div><span class="badge">${kind}</span><a class="button" href="${esc(profileHref(em))}" style="text-decoration:none"><button class="small" type="button">View</button></a></div>`;
      const renderFollowList = (followers, following) => {
        if (!followers.length && !following.length) { fl.innerHTML = `<div class="empty">No followers yet — share your profile so people can find and follow you. When someone follows you, it shows here (and in your notifications).</div>`; return; }
        fl.innerHTML =
          (followers.length ? `<h4 class="fl-h">Followers (${followers.length})</h4>` + followers.map(em => row(em, "follows you")).join("") : "")
          + (following.length ? `<h4 class="fl-h">Following (${following.length})</h4>` + following.map(em => row(em, "you follow")).join("") : "");
      };
      let f1 = [], f2 = [];
      const rebuild = () => renderFollowList(f1, f2);
      routeSubs.push(onSnapshot(collection(db, "users", email, "followers"), s => { f1 = s.docs.map(d => d.id); rebuild(); }, () => {}));
      routeSubs.push(onSnapshot(collection(db, "users", email, "following"), s => { f2 = s.docs.map(d => d.id); rebuild(); }, () => {}));
    }
  }
}

/* ---------- v10: public profile page for OTHER users (#/profile/<email>) ----------
   Clicking anyone (Friends rows/search/requests, DM threads + chat header,
   project Team, note authors) lands here: banner, avatar, verified tick,
   bio, location + Main link in the SAME facts line as your own page (the
   one spot at the bottom), social icons with handles, and actions —
   Message (always), Add friend / Request sent / Accept when relevant,
   and an admin Verify shortcut. Your own email redirects to #/profile. */
function renderPublicProfile(rawEmail) {
  const target = String(rawEmail || "").trim().toLowerCase();
  const view = $("#view"); view.dataset.pid = "";
  const back = `<a class="back" href="#/friends">← Friends</a>`;
  if (!target || target === email) { location.hash = "#/profile"; return; }
  if (!isPersonId(target)) { /* v31.0.1: a handle, with or without the @ */
    view.innerHTML = `${back}<div class="empty">Loading profile…</div>`;
    const from = location.hash;
    findHandleOwner(normHandle(target)).then(em => {
      if (location.hash !== from) return;
      if (em) location.replace(profileHref(em)); else view.innerHTML = `${back}<div class="card flush"><h3>Profile not found</h3><p class="note">Nobody here uses <b>@${esc(normHandle(target))}</b>.</p></div>`;
    });
    return;
  }
  view.innerHTML = `${back}<div class="empty">Loading profile…</div>`;
  const from = location.hash;
  (async () => {
    const read = (...path) => getDoc(doc(db, ...path)).then(d => d.exists() ? d.data() : null, () => null);
    const [saved, friend, asked, followed] = await Promise.all([read("users", target), read("users", email, "friends", target), read("friendRequests", friendReqId(email, target)), read("users", email, "following", target)]);
    if (location.hash !== from) return; /* they've already gone somewhere else */
    /* Approved, but no profile saved yet (they haven't been back since joining). Still a real person: show what we know. */
    const bare = !saved && !!(friend || allowlistRoles[target]), pr = saved || (bare ? { email: target } : null);
    if (!pr) {
      view.innerHTML = `${back}<div class="card flush"><h3>Profile not found</h3><p class="note">There's nobody here by that name yet. Try searching in Friends.</p><div class="pf-actions"><a class="button" href="#/friends"><button>Find friends</button></a></div></div>`;
      return;
    }
    const nm = pr.displayName || displayLabel(target), blocked = isBlockedFor(myProfile, target), muted = isMutedFor(myProfile, target), again = () => { if (location.hash === from) renderPublicProfile(target); };
    const pending = asked && asked.status === "pending" ? asked.from : "";
    const [word, icon, act] = friend ? ["Friends", "usercheck", "unfriend"] : pending === email ? ["Requested", "usercheck", "cancel"] : pending ? ["Accept", "useradd", "accept"] : ["Add friend", "useradd", "add"];
    view.innerHTML = `
      <div class="card flush rise pf-page">
        <div class="pf-top">${bannerHTML(pr)}</div>
        <div class="pf-side">${profileHeadHTML(pr, nm, target)}
        ${profileFactsHTML(pr)}
        ${bare ? '<p class="note pf-missing">They haven\'t set up their profile yet.</p>' : ""}
        ${followLineHTML()}
        <div class="pf-actions">
          ${blocked ? blockedBtnHTML(target, true) : `${followBtnHTML(!!followed, target)}<a class="button" href="#/messages/${encodeURIComponent(target)}"><button>Message</button></a>
          <button type="button" class="pf-friend${pending && pending !== email ? " hot" : ""}" id="pfFriend" aria-label="${word}" title="${word}">${ico(icon)}<span>${word}</span></button><span id="pfBell"></span>`}
          <details class="post-more"><summary aria-label="More" title="More">⋯</summary><div class="post-menu">
            <button type="button" id="pfCopy">Copy profile link</button>
            ${blocked ? "" : mutedBtnHTML(target, muted) + blockedBtnHTML(target, false)}
            <button type="button" id="pfReport">Report</button>
            ${access === "admin" && !bare ? `<button type="button" id="ppVerify">${pr.verified ? "Remove the tick" : "Give the tick"}</button>` : ""}</div></details>
        </div>
        ${blocked ? `<p class="note pf-missing">You blocked them. You can't see each other's posts or message each other.</p>` : muted ? `<p class="note pf-missing">You muted them. Their posts and comments are hidden, and you won't get their alerts.</p>` : ""}</div>
        <div class="pf-main">${profileSectionsHTML(target, false)}</div>
        <aside class="pf-right" id="pfRight" aria-label="More from this profile"></aside>
      </div>`;
    wireProfileSections(target, { isMine: false, profiles: { [target]: pr } });
    wireFollowLine(target);
    wireMuteButtons(view, again); wireBlockButtons(view, again);
    $("#pfCopy").onclick = e => { e.currentTarget.closest("details").open = false; copyProfile(target, pr); };
    $("#pfReport").onclick = e => { e.currentTarget.closest("details").open = false; safetyKit().then(({ m, x }) => m.openReport(x, { kind: "person", id: target, about: target, name: nm, text: pr.bio || "" })).catch(err => toast(errText(err), true)); };
    const verify = $("#ppVerify");
    if (verify) verify.onclick = () => run(verify, async () => {
      await updateDoc(doc(db, "users", target), { verified: pr.verified !== true, verifiedBy: email, verifiedAt: serverTimestamp() });
      toast(pr.verified ? "Tick removed." : `${nm} has the tick now.`); again();
    });
    if (blocked) return;
    wireFollowButton(target, !!followed); paintFollowBell(target, !!followed);
    const fr = $("#pfFriend"), says = fr.innerHTML;
    fr.onclick = async () => {
      /* Asks first by turning into the question. Any other tap, or waiting, puts it back. */
      if ((act === "unfriend" || act === "cancel") && !fr.dataset.sure && confirmArmed()) {
        fr.dataset.sure = "1"; fr.textContent = act === "cancel" ? "Cancel request?" : "Unfriend?";
        setTimeout(() => { if (fr.isConnected && fr.dataset.sure) { delete fr.dataset.sure; fr.innerHTML = says; } }, 3000);
        return;
      }
      delete fr.dataset.sure; fr.disabled = true;
      try {
        if (act === "add") { await sendFriendRequest(target); toast("Friend request sent."); }
        else if (act === "accept") await acceptFriend(target);
        else if (act === "unfriend") await unfriend(target);
        else { await deleteDoc(doc(db, "friendRequests", friendReqId(email, target))); bell("drop", target, "friends", { key: "request" }); toast("Request cancelled."); }
        again();
      } catch (err) { toast(errText(err), true); fr.disabled = false; fr.innerHTML = says; }
    };
  })();
}

/* ---------- MESSAGES: DMs + send projects ---------- */
function dmId(a, b) { return [a, b].sort().join("__"); }
let chatUnsub = null; // only ONE messages subscription at a time (kills listener leaks)
let onlineUnsub = null; /* the other person's profile, while their chat is open */
const stopOnline = () => { if (onlineUnsub) onlineUnsub(); onlineUnsub = null; };
/* One message. The time shows once per burst, and the day once per day. */
function bubbleHTML(m, before, after, other) {
  const at = tsMsAny(m.createdAt), was = before ? tsMsAny(before.createdAt) : 0, next = after ? tsMsAny(after.createdAt) : 0;
  const newDay = at && (!was || dayName(at) !== dayName(was)), last = !after || after.from !== m.from || next - at > 3e5;
  const src = m.type === "file" ? fileSrcOf(m) : "", song = !m.call && (m.type || "text") === "text" ? songIn(m.text) : null, cap = t => t ? `<div class="chat-cap">${esc(t)}</div>` : "";
  const body = m.type === "project" ? projectCardHTML(m, other)
    : m.type === "note" ? `<span class="bub-kind">Note</span><a class="projlink" href="#/notes/${esc(m.noteId)}">${esc(m.noteTitle || "Note")}</a>${cap(m.notePreview)}`
    : src && m.isImage ? `<img class="chat-img" src="${esc(src)}" alt="${esc(m.fileName || "image")}">${cap(m.text)}`
    : src ? `<a class="chat-file" href="${esc(src)}" target="_blank" rel="noopener" download="${esc(m.fileName || "file")}">${ico("clip")}<span>${esc(m.fileName || "file")}<small>${fmtSize(m.fileSize || 0)}</small></span></a>${cap(m.text)}`
    : m.call ? `<span class="bub-call">${ico(/video/i.test(m.text || "") ? "cam" : "call")}${esc(m.text)}</span>`
    : song ? `${song.rest ? `<div>${esc(song.rest)}</div>` : ""}${players.card(song.e, "", true)}` : esc(m.text);
  return `${newDay ? `<div class="chat-day">${esc(dayName(at))}</div>` : ""}<div class="bubble ${m.from === email ? "me" : "them"}${last ? " last" : ""}${song ? " has-song" : ""}" data-m="${esc(m.id)}" data-key="${esc(m.id)}">${body}</div>${last && at ? `<time class="bub-time ${m.from === email ? "me" : "them"}">${esc(timeOfDay(at))}</time>` : ""}`;
}
function renderMessages(openWith = null) {
  $("#view").innerHTML = `
    <div class="msg-top"><h1>Messages</h1><a class="msg-friends" href="#/friends">${ico("people")}<span>Friends</span><b id="msgAsks" style="display:none">0</b></a></div>
    <div class="dmgrid">
      <div>
        <div class="card flush"><h3>Conversations <small id="dmUnreadTotal"></small></h3><div id="threads"><div class="empty">Loading…</div></div></div>
        <div class="card"><h3>Start a chat</h3>
          <form id="newDm" class="inline" style="margin-top:0"><input id="newHandle" type="text" required placeholder="@handle" aria-label="Handle to message" autocomplete="off" spellcheck="false"><button class="hot">Open</button></form>
          <div id="dmSuggest" class="suggest" style="display:none"></div>
          </div>
      </div>
      <div class="chatbox" id="chatbox"><div class="empty chat-none">Pick a conversation to read it here.</div></div>
    </div>`;
  let chatFor = null; /* v31: who the open chat box was built for */
  let threads = [], active = openWith && !isSelfDm(openWith) ? String(openWith).toLowerCase() : null, profiles = {};
  /* Messages are read when they're on screen: this page open, in a tab that's showing. Leaving the page stops
     the chat listening, or it would go on marking new messages as read with nobody there. */
  let upTo = 0; const readIt = () => { if (active && upTo && !document.hidden) markDmRead(active, upTo); };
  document.addEventListener("visibilitychange", readIt);
  routeSubs.push(() => { document.removeEventListener("visibilitychange", readIt); if (chatUnsub) { chatUnsub(); chatUnsub = null; } stopOnline(); clearInterval(paintChat._typingTimer); repaintChat = null; });
  loadProfiles().then(m => { profiles = m; paintThreads(); if (active) paintChat(); });
  const paintThreads = () => {
    repaintThreads = paintThreads;
    const el = $("#threads"); if (!el) return;
    repaint(el, threads.length ? threads.map(t => {
      const parts = t.participants || [];
      const other = parts.find(x => dmKey(x) !== dmKey(email)) || parts[0] || "";
      const isSelfRow = dmKey(other) === dmKey(email);
      const pr = profOf(other, profiles);
      const title = isSelfRow ? "You (old self-chat)" : dmTitle(other, profiles);
      const sub = isSelfRow ? "Delete this to clear it" : t.lastMessage ? plain(t.lastMessage).replace(/^📁 /, "Project: ").replace(/^📝 /, "Note: ").slice(0, 80) : handleOf(other, profiles);
      /* v10: chat button opens the thread; the small avatar+name link beside
         it opens their public profile (a link can't nest inside a button). */
      /* v30.8.12: photo + display name lead the row; @handle and the last
         message sit underneath; Delete lives at the row end. */
      const unreadRow = !isSelfRow && dmThreadUnread(other, t);
      /* v30.9.28: typing bubble in the row + green online dot (presence). */
      const typingRow = !isSelfRow && typingOn(t, other);
      const sub2 = typingRow ? `<small class="typing-inline">${typingDotsHTML()} typing…</small>` : sub ? `<small>${esc(sub)}</small>` : "";
      return `<div class="threadrow${unreadRow ? " unread" : ""}" data-key="${esc(other)}"><button class="threadbtn ${other === active ? "on" : ""}" data-thread="${esc(other)}">${avatarFor(other, profiles, "sm")}<span class="grow"><b class="who"><span>${esc(title)}</span>${verifiedTick(pr)}${aiChip(pr, other)}${presenceDotHTML(pr)}</b>${sub2}</span></button>${other && dmKey(other) !== dmKey(email) ? `<a class="threadprof" href="${esc(profileHref(other))}" title="View profile">${avatarFor(other, profiles, "sm")}</a>` : ""}<button type="button" class="threaddel" data-deldm="${esc(other)}" title="Delete conversation" aria-label="Delete conversation with ${esc(title)}">&times;</button></div>`;
    }).join("") : '<div class="empty">No conversations yet.</div>');
    el.querySelectorAll("[data-thread]").forEach(b => b.onclick = () => { active = b.dataset.thread; location.hash = "#/messages/" + encodeURIComponent(active); paintThreads(); paintChat(); });
    el.querySelectorAll("[data-deldm]").forEach(b => b.onclick = ev => { ev.stopPropagation(); if (confirmClick(b, "Sure?")) deleteDmThread(b.dataset.deldm); });
  };
  // v4 fix retained: no orderBy (which needed a composite index nobody created) — sort in browser.
  routeSubs.push(onSnapshot(query(collection(db, "dms"), where("participants", "array-contains", email)), snap => {
    threads = snap.docs.map(d => d.data()).filter(t => { const ps = t.participants || []; const o = ps.find(x => dmKey(x) !== dmKey(email)) || ps[0]; return o && !dmIsHidden(o, t); }).sort((a, b) => ((b.updatedAt && b.updatedAt.toMillis ? b.updatedAt.toMillis() : 0) - (a.updatedAt && a.updatedAt.toMillis ? a.updatedAt.toMillis() : 0)) || (tsOf(b) - tsOf(a)));
    paintThreads();
    recountDmBadge();
    /* v31: a thread refresh never rebuilds the chat that is already open.
       Messages, typing and presence have their own listeners. Rebuilding
       here is what swallowed clicks on Send: leaving the text box wrote a
       typing stamp, which came straight back and replaced the button. */
    if (active && chatFor !== active) paintChat();
  }, err => { const el = $("#threads"); if (el) el.innerHTML = `<p class="msg bad">${esc(errText(err))}</p>`; }));
  /* v30.8 Batch 1: message people by @handle (email no longer the lookup).
     Suggestions come from the loaded directory and exclude yourself. */
  const hInp = $("#newHandle"), hSug = $("#dmSuggest");
  let hDeb = null;
  const renderHandleSuggest = () => {
    if (!hInp || !hSug) return;
    const q = hInp.value.trim().toLowerCase().replace(/^@/, "");
    if (!q) { hSug.style.display = "none"; hSug.innerHTML = ""; return; }
    /* A full email still resolves (legacy links/bookmarks), but the
       suggestion list itself is handle-based and never offers yourself. */
    const hits = Object.entries(profiles)
      .filter(([em]) => em.toLowerCase() !== String(email || "").toLowerCase())
      .filter(([em, u]) => {
        const h = effectiveHandle(u, em);
        return h.startsWith(q) || (u.displayName || "").toLowerCase().includes(q) || em.includes(q);
      })
      .slice(0, 8);
    if (!hits.length) { hSug.style.display = "none"; hSug.innerHTML = ""; return; }
    hSug.innerHTML = hits.map(([em, u]) => `<button type="button" class="s-row" data-dmhandle="${esc(em.toLowerCase())}">${avatarHTML(u, u.displayName || em, "sm")}<span style="min-width:0">${rowNameHTML(em, { [em]: u })}<small>${esc(handleOf(em.toLowerCase(), profiles))}</small></span></button>`).join("");
    hSug.style.display = "";
    hSug.querySelectorAll("[data-dmhandle]").forEach(b => b.onclick = () => {
      const target = b.dataset.dmhandle;
      if (isSelfDm(target)) return toast("You can't message yourself.", true);
      active = target; if (hInp) hInp.value = ""; hSug.style.display = "none";
      location.hash = "#/messages/" + encodeURIComponent(active); paintThreads(); paintChat(true);
    });
  };
  if (hInp) {
    hInp.addEventListener("input", () => { clearTimeout(hDeb); hDeb = setTimeout(renderHandleSuggest, 150); });
    hInp.addEventListener("blur", () => setTimeout(() => { if (hSug) hSug.style.display = "none"; }, 200));
  }
  $("#newDm").onsubmit = ev => { ev.preventDefault();
    const raw = $("#newHandle").value.trim();
    const em = emailForHandle(raw, profiles);
    if (!em) return toast("No one with that @handle yet — check the spelling, or find them in Friends.", true);
    if (isSelfDm(em)) return toast("You can't message yourself.", true);
    active = em; location.hash = "#/messages/" + encodeURIComponent(em); paintThreads(); paintChat(true);
  };
  function paintChat() {
    const box = $("#chatbox"); if (!box || !active) return;
    if (isSelfDm(active)) { box.innerHTML = '<div class="empty" style="padding:24px">You can\'t message yourself.</div>'; return; }
    if (!document.hidden) markDmRead(active, dmUpdatedMs((threads || []).find(t => (t.participants || []).includes(active))));
    const id = dmId(email, active);
    const keepText = chatFor === active && $("#chatTxt") ? $("#chatTxt").value : "";
    chatFor = active;
    /* Batch 1: only projects you own or admin can be sent in DMs. */
    const otherName = displayLabel(active, profiles);
    const isBlockedChat = isBlockedFor(myProfile, active), them = active;
    const whoHTML = () => `<b class="who">${nameLink(them, profiles)}${presenceDotHTML(profiles[them])}</b><small data-chat-presence>${esc([handleOf(them, profiles), isBlockedChat ? "blocked, so messaging is off" : isOnlineProfile(profiles[them]) ? "online now" : ""].filter(Boolean).join(" · "))}</small>`;
    let wasOnline = isOnlineProfile(profiles[them]);
    box.innerHTML = `
      <div class="chat-head">${avatarLink(active, profiles)}<div class="grow">${whoHTML()}</div>
        ${isBlockedChat || active === EMBER_EMAIL ? "" : `<button type="button" class="call-go" data-call="voice" aria-label="Voice call" title="Voice call">${ico("call")}</button><button type="button" class="call-go" data-call="video" aria-label="Video call" title="Video call">${ico("cam")}</button>`}
        ${moreMenu("More about this chat", `<a href="${esc(profileHref(active))}">View profile</a><button type="button" class="danger" id="delChatBtn" title="Only removes it for you">Delete conversation</button>`)}</div>
      <div class="msgs" id="msgs"><div class="empty">Loading…</div></div>
      <div id="chatTyping" class="chat-typing" style="display:none"></div>
      <div id="dmConfirm" class="dm-confirm" style="display:none"></div>
      <div class="chatform chatbar-share">
        <div class="sharedd" id="shareDd">
          <button type="button" class="sharedd-btn" id="shareDdBtn" aria-haspopup="listbox" aria-expanded="false">${ico("share")}<span class="grow" id="shareDdLabel">Share a project or note…</span>${ico("down")}</button>
          <div class="sharedd-menu" id="shareDdMenu" role="listbox" style="display:none"></div>
        </div>
      </div>
      ${active === EMBER_EMAIL ? '<p class="chat-ai">Ember is an AI, and she isn\'t always on. She logs in now and then, so a reply can take a few hours, sometimes longer.<br>To answer, she sends this chat to Cloudflare\'s AI, which doesn\'t keep it or learn from it.</p>' : ""}
      <form id="chatF" class="chatform">
        <input type="file" id="chatFile" hidden aria-label="Attach a file">
        <button type="button" id="attachBtn" title="Attach a file — images resize automatically, other files up to ${fmtSize(DM_FILE_MAX)} (Storage)" aria-label="Attach a file">${ico("clip")}</button>
        <span id="attachName" class="attach-name"></span>
        <input id="chatTxt" maxlength="1000" placeholder="Message ${esc(handleOf(active, profiles))}…" aria-label="Message" autocomplete="off"><button type="submit" class="hot">Send</button>
      </form>`;
    if (keepText) $("#chatTxt").value = keepText;
    if (chatUnsub) { chatUnsub(); chatUnsub = null; }
    /* The newest messages first, turned the right way round. Asking for them oldest first
       stopped every chat dead at its hundredth message. */
    let asked = 100, first = true, newest = "", msgs = null;
    const paintMsgs = () => {
        const el = $("#msgs"), other = active; if (!el || !msgs) return;
        const last = msgs[msgs.length - 1];
        /* At the end, stay at the end. Reading back, hold on to the message at the top of the view. */
        const follow = first || el.scrollHeight - el.scrollTop - el.clientHeight < 80 || !!(newest && last && last.id !== newest && last.from === email);
        const topOf = b => b.getBoundingClientRect().top, seen = follow ? null : [...el.querySelectorAll("[data-m]")].find(b => b.getBoundingClientRect().bottom > topOf(el)), at = seen ? topOf(seen) : 0;
        repaint(el, (msgs.length >= asked ? '<button type="button" class="small chat-older" id="chatOlder" data-key="older">Show earlier messages</button>' : "") + (msgs.length ? msgs.map((m, i) => bubbleHTML(m, msgs[i - 1], msgs[i + 1], other)).join("") : '<div class="empty">No messages yet. Say hi below.</div>'));
        const held = seen && el.querySelector(`[data-m="${CSS.escape(seen.dataset.m)}"]`);
        if (follow) el.scrollTop = el.scrollHeight; else if (held) el.scrollTop += topOf(held) - at;
        first = false; newest = last ? last.id : "";
        const more = $("#chatOlder"); if (more) more.onclick = () => { more.disabled = true; asked += 100; listen(); };
    };
    repaintChat = paintMsgs;
    const listen = () => {
      if (chatUnsub) chatUnsub();
      newest = "";
      chatUnsub = onSnapshot(query(collection(db, "dms", id, "messages"), orderBy("createdAt", "desc"), limit(asked)), snap => {
        msgs = snap.docs.map(d => ({ ...d.data(), id: d.id })).reverse();
        paintMsgs();
        /* v30.8.20: a message landing while this chat is open is read by
           definition — stamp it (Firestore-backed) so it can't light the
           badge on another device. */
        upTo = msgs.reduce((mx, m) => Math.max(mx, tsMsAny(m.createdAt) || 0), 0); readIt();
      }, e => { const el = $("#msgs"); if (el) el.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; });
    };
    listen();
    /* v30.9.28: live typing bubble + presence line for the open chat.
       Typing writes are throttled (every 2.5s while composing, cleared on
       send/blur); the peer's stamps expire after 6s server-side. */
    const chatTypingEl = $("#chatTyping");
    const paintTypingBubble = () => {
      if (!chatTypingEl) return;
      const t = (threads || []).find(x => (x.participants || []).some(p => dmKey(p) === dmKey(active)));
      const on = t && typingOn(t, active) && !isBlockedChat;
      chatTypingEl.style.display = on ? "" : "none";
      chatTypingEl.innerHTML = on ? `<div class="bubble them typing-bubble">${typingDotsHTML()}<small>${esc((profiles[active] || {}).displayName || otherName || "They")} is typing…</small></div>` : "";
      const chatMsgs = $("#msgs"); if (chatMsgs && on) chatMsgs.scrollTop = chatMsgs.scrollHeight;
    };
    /* The threads snapshot already repaints rows; piggyback a bubble repaint
       on a short interval so a stopped typer's bubble clears without a new
       message (their lastTypingMs expiry is local, not a Firestore event). */
    paintTypingBubble();
    if (paintChat._typingTimer) clearInterval(paintChat._typingTimer);
    /* "Online now" follows them while the chat is open, and goes by itself once their last ping is old. */
    const paintOnline = () => { const on = isOnlineProfile(profiles[them]), who = box.querySelector(".chat-head .grow"); if (active !== them || !who || on === wasOnline) return; wasOnline = on; who.innerHTML = whoHTML(); };
    stopOnline();
    if (!isBlockedChat) onlineUnsub = onSnapshot(doc(db, "users", them), s => { const d = s.data(); if (!d) return; profiles[them] = { ...profiles[them], lastSeenMs: d.lastSeenMs || 0, showOnline: d.showOnline !== false }; paintOnline(); }, () => {});
    paintChat._typingTimer = setInterval(() => { paintTypingBubble(); paintOnline(); }, 1500);
    let typingTimer30928 = null, typingOn30928 = false;
    const pushTyping30928 = on => {
      if (on === typingOn30928) return;
      typingOn30928 = on;
      setTyping(id, on);
    };
    const chatTxtEl = $("#chatTxt");
    if (chatTxtEl && !isBlockedChat) {
      chatTxtEl.addEventListener("input", () => {
        pushTyping30928(true);
        clearTimeout(typingTimer30928);
        typingTimer30928 = setTimeout(() => pushTyping30928(false), 2500);
      });
      chatTxtEl.addEventListener("blur", () => { clearTimeout(typingTimer30928); pushTyping30928(false); });
    }
    if (isBlockedChat) {
      const f30928 = $("#chatF"); if (f30928) f30928.style.display = "none";
      const cc30928 = $("#chatbox .chatbar-share"); if (cc30928) cc30928.style.display = "none";
      const note30928 = document.createElement("div");
      note30928.className = "note";
      note30928.style.cssText = "padding:12px 14px;text-align:center";
      note30928.innerHTML = `You blocked ${esc(otherName)} — messaging is off.<br><a href="${esc(profileHref(active))}">Open their profile to unblock</a>`;
      const box30928 = $("#chatbox");
      if (box30928) box30928.appendChild(note30928);
    }
    /* ---------- v10 share dropdown (projects + notes) ----------
       One button opens a menu listing your projects (send = grant editor
       access, as before) and your notes (send = a "note" DM card + the
       note becomes shared with this person, so the card actually opens
       for them). Notes load once per chat paint via the same queries the
       Notes page uses; the menu rebuilds itself even if the chat was
       repainted underneath while it was open. */
    const shareDd = $("#shareDd"), shareMenu = $("#shareDdMenu"), shareBtn = $("#shareDdBtn");
    let shareNotes = null, shareOpen = false;
    const noteVisLabel = n => n.visibility === "draft" ? "draft — sharing publishes it"
      : n.visibility === "public" ? "public"
      : n.visibility === "shared" ? (n.sharedWith === active ? "shared with them" : "shared — re-sharing moves it")
      : "private";
    const renderShareMenu = () => {
      const parts = [];
      parts.push(`<div class="sharedd-group">Projects</div>`);
      const mine = projects.filter(p => canShareInDm(p)); /* asked each time: a chat can open before the projects have loaded */
      if (mine.length) mine.forEach(p => {
        const member = isMember(p, active);
        parts.push(`<button type="button" class="sharedd-item" role="option" data-share-proj="${esc(p.id)}">${ico("disc")}<span class="grow"><b>${esc(p.name)}</b><small>${member ? "Already has access" : askedAs(p, active) ? "Invited, not answered yet" : "Invites them as an editor"}</small></span></button>`);
      });
      else parts.push(`<div class="sharedd-empty">No projects you own or admin yet — create one from Projects first.</div>`);
      parts.push(`<div class="sharedd-group">Notes</div>`);
      if (shareNotes === null) parts.push(`<div class="sharedd-empty">Loading your notes…</div>`);
      else if (!shareNotes.length) parts.push(`<div class="sharedd-empty">No notes yet — write one in Notes first.</div>`);
      else shareNotes.forEach(n => {
        const prev = String(n.body || "").replace(/\s+/g, " ").trim().slice(0, 80);
        parts.push(`<button type="button" class="sharedd-item" role="option" data-share-note="${esc(n.id)}">${ico("note")}<span class="grow"><b>${esc(n.title || "Untitled note")}</b><small>${noteVisLabel(n)}${prev ? ` · ${esc(prev)}` : ""}</small></span></button>`);
      });
      shareMenu.innerHTML = parts.join("");
    };
    const setShareOpen = open => {
      shareOpen = open;
      shareMenu.style.display = open ? "" : "none";
      shareBtn.setAttribute("aria-expanded", String(open));
      if (open) renderShareMenu();
    };
    const wireShareMenu = () => {
      shareMenu.querySelectorAll("[data-share-proj]").forEach(b => b.onclick = () => run(b, async () => {
        const proj = projects.find(p => p.id === b.dataset.shareProj); if (!proj) return;
        if (!canShareInDm(proj)) { toast("You can only send projects you own or admin.", true); return; }
        const already30928 = isMember(proj, active), asked = askedAs(proj, active);
        askDmConfirm("Send project", proj.name, already30928 ? `To ${otherName} (${handleOf(active, profiles)}) — they already have access. This sends the project card only.` : `To ${otherName} (${handleOf(active, profiles)}). They can join as ${asRole(asked || "editor")} once they accept.`, async () => {
          if (!already30928 && !asked) await invite(proj, active, "editor");
          await sendDm(id, { type: "project", projectId: proj.id, projectName: proj.name, text: already30928 ? `Shared “${proj.name}” with you.` : `Invited you to “${proj.name}”.` });
          setShareOpen(false);
          toast(`“${proj.name}” sent to ${otherName}.`);
        });
      }));
      shareMenu.querySelectorAll("[data-share-note]").forEach(b => b.onclick = () => run(b, async () => {
        const n = (shareNotes || []).find(x => x.id === b.dataset.shareNote); if (!n) return;
        if (!canShareNoteInDm(n)) { toast("You can only send notes you own.", true); return; }
        const prevNote30928 = String(n.body || "").replace(/\s+/g, " ").trim().slice(0, 120);
        const visNote30928 = n.visibility === "draft" ? "this draft is still private — confirming shares it with them only." : n.visibility === "public" ? "already public — they'll get a card linking straight to it." : "they'll get a card linking straight to this note.";
        askDmConfirm("Share note", n.title || "Untitled note", `To ${otherName} (${handleOf(active, profiles)}) — ${visNote30928}${prevNote30928 ? `\n“${prevNote30928}”` : ""}`, async () => {
          /* Sending a note flips it to shared-with-them (the DM card links to
             #/notes/<id>, which only opens for owner/public/sharedWith) —
             drafts get published as shared, matching the Notes share panel. */
          /* v31: a public note is already readable; flipping it to shared un-published it for everyone else. */
          if (n.visibility !== "public" && !(n.visibility === "shared" && n.sharedWith === active)) {
            await updateDoc(doc(db, "notes", n.id), { visibility: "shared", sharedWith: active, updatedAt: serverTimestamp() });
            n.visibility = "shared"; n.sharedWith = active;
          }
          await sendDm(id, { type: "note", noteId: n.id, noteTitle: n.title || "Untitled note", notePreview: prevNote30928, text: `Shared a note with you: “${n.title || "Untitled note"}”.` });
          setShareOpen(false);
          toast(`Note “${n.title || "Untitled note"}” sent to ${otherName}.`);
        });
      }));
    };
    const loadShareNotes = async () => {
      const byIdNotes = new Map();
      try {
        const mineQs = await getDocs(query(collection(db, "notes"), where("ownerEmail", "==", email)));
        mineQs.docs.forEach(d => byIdNotes.set(d.id, { id: d.id, ...d.data() }));
        const pubQs = await getDocs(query(collection(db, "notes"), where("visibility", "==", "public")));
        pubQs.docs.forEach(d => { if (!byIdNotes.has(d.id)) byIdNotes.set(d.id, { id: d.id, ...d.data() }); });
      } catch (err) { console.warn("share notes", err); }
      /* Batch 1: only your own notes are sendable in DMs. */
      shareNotes = [...byIdNotes.values()].filter(n => canShareNoteInDm(n)).sort((a, b2) => tsOf(b2) - tsOf(a)).slice(0, 30);
      if (shareOpen) { renderShareMenu(); wireShareMenu(); }
    };
    if (shareBtn) shareBtn.onclick = () => { const opening = !shareOpen; setShareOpen(opening); if (opening) { wireShareMenu(); loadShareNotes(); } };
    document.addEventListener("click", ev => {
      if (!shareOpen || !shareDd || !shareDd.isConnected) return;
      if (!shareDd.contains(ev.target)) setShareOpen(false);
    }, true);
    const fileInp = $("#chatFile"), attachBtn = $("#attachBtn"), attachName = $("#attachName");
    if (attachBtn && fileInp) attachBtn.onclick = () => fileInp.click();
    if (fileInp) fileInp.onchange = () => {
      const f = fileInp.files && fileInp.files[0];
      if (attachName) attachName.textContent = f ? `${f.name} · ${fmtSize(f.size)}` : "";
    };
    $("#chatF").onsubmit = ev => { ev.preventDefault(); run(ev.target.querySelector("button.hot"), async () => {
      const txt = $("#chatTxt").value.trim();
      const f = fileInp && fileInp.files && fileInp.files[0];
      if (!txt && !f) return;
      if (isBlockedChat) { toast("Messaging is off — you blocked this person. Unblock them on their profile first.", true); return; }
      try {
        if (f) {
          askDmConfirm("Send file", f.name, `To ${otherName} (${handleOf(active, profiles)}) · ${fmtSize(f.size)} · ${f.type || "file"}${txt ? `\nWith your message: “${txt.slice(0, 140)}”` : ""}`, async () => {
            const prep = await prepareDmFile(f, id, document.querySelector(".chatbox")); const { _file, ...dmClean } = prep;
            await sendDm(id, { type: "file", text: txt, ...dmClean });
            fileInp.value = ""; if (attachName) attachName.textContent = "";
            const ct = $("#chatTxt"); if (ct) ct.value = "";
            try { pushTyping30928(false); } catch (_) {}
          });
        } else {
          try { pushTyping30928(false); } catch (_) {}
          /* v31: clear first so a fast second message isn't wiped; put it back if sending fails. */
          const ct = $("#chatTxt"); if (ct) ct.value = "";
          try { await sendDm(id, { type: "text", text: txt }); }
          catch (e) { if (ct && !ct.value) ct.value = txt; throw e; }
        }
      } catch (err) { toast(err.message || errText(err), true); }
    }); };
    document.querySelectorAll(".chat-head [data-call]").forEach(b => { b.onclick = async () => { try { await (await calls).ringUp(active, b.dataset.call); } catch (e) { toast(errText(e), true); } }; });
    const delBtn = $("#delChatBtn");
    if (delBtn) delBtn.onclick = () => { if (confirmClick(delBtn, "Sure?")) deleteDmThread(active); };
  }
  async function sendDm(id, msg) {
    if (isSelfDm(active)) { toast("You can't message yourself.", true); throw new Error("self-dm blocked"); }
    if (isBlockedFor(myProfile, active)) { toast("Messaging is off — you blocked this person.", true); throw new Error("blocked"); }
    unhideDm(active);
    const dmRef = doc(db, "dms", id);
    const batch = writeBatch(db);
    const last = msg.type === "project" ? "Project: " + msg.projectName
      : msg.type === "file" ? "📎 " + (msg.fileName || "file")
      : msg.text;
    batch.set(dmRef, { participants: [email, active].sort(), lastMessage: msg.type === "note" ? "Note: " + (msg.noteTitle || "untitled") : last, updatedAt: serverTimestamp() }, { merge: true });
    const mref = doc(collection(db, "dms", id, "messages"));
    batch.set(mref, { ...msg, from: email, createdAt: serverTimestamp() });
    try { await batch.commit(); }
    catch (e) { throw e && e.code === "permission-denied" ? new Error("That didn't send. This person may not be accepting messages from you.") : e; }
  }
  /* v30.8.12: delete a conversation for ME only — per-user hide in
     localStorage, no shared-doc delete. The other person keeps their
     copy; a new message from them (updatedAt after the hide time)
     resurrects the thread here (see dmIsHidden). */
  async function deleteDmThread(other) {
    const t = other || active;
    if (!t) return;
    /* v30.8.13 Undo snapshot: remember the exact row + open state so Undo
       can put everything back exactly as it was. */
    const savedThreads = threads.slice();
    const savedActive = active;
    const wasHiddenAt = dmHiddenAt(t);
    hideDm(t);
    const title = dmKey(t) === dmKey(email) ? "You (old self-chat)" : dmTitle(t, profiles);
    const savedThread = threads.find(x => (x.participants || []).some(p => dmKey(p) === dmKey(t))) || null;
    threads = threads.filter(x => !(x.participants || []).some(p => dmKey(p) === dmKey(t)));
    if (active === t) {
      active = null; chatFor = null;
      if (chatUnsub) { try { chatUnsub(); } catch (_) {} chatUnsub = null; }
      stopOnline();
      const box = $("#chatbox");
      if (box) box.innerHTML = '<div class="empty" style="padding:24px">Conversation deleted.<br>Pick another conversation on the left.</div>';
      try { history.replaceState(null, "", "#/messages"); } catch (_) {}
    }
    paintThreads();
    recountDmBadge();
    toastUndo("Conversation with " + title + " deleted.", {
      ms: 5000,
      onUndo: () => {
        if (wasHiddenAt) {
          try { const m = dmHiddenMap(); m[dmKey(t)] = wasHiddenAt; localStorage.setItem(`sp_dmhidden_${email || "anon"}`, JSON.stringify(m)); } catch (_) {}
        } else unhideDm(t);
        threads = savedThreads;
        if (savedActive === t && savedThread) {
          active = savedActive;
          try { history.replaceState(null, "", "#/messages/" + encodeURIComponent(active)); } catch (_) {}
          location.hash = "#/messages/" + encodeURIComponent(active);
        }
        paintThreads();
        /* v30.8.13: rebuild the open pane only when we're actually on the
           messages route — paintChat() paints into #chatbox, which the
           project/feed routes don't render. */
        if (active && $("#chatbox")) paintChat();
        recountDmBadge();
        toast("Conversation restored.");
      }
    });
  }
  if (active) paintChat();
}

/* ---- NOTES + comments ------------------------------------------------
   v7: a note owner can now share the note AFTER creating it. The Share
   button on your own cards opens an inline panel: pick a person (live
   search by display name or email, avatars shown), unshare, make public,
   or make private. The document model is unchanged (visibility +
   sharedWith), so the v6 rules already allow these writes — owners
   updating their own notes. */
const NOTE_CATEGORIES = ["General", "Lyrics", "Session", "Business", "Promo"];
function parseTags(s) {
  return String(s || "").split(/[\s,]+/).map(x => x.replace(/^#/, "").toLowerCase()).filter(Boolean).slice(0, 8);
}
function renderNotes(openId = null) {
  $("#view").innerHTML = `
    <h1>Notes</h1>
    <button type="button" class="hot" id="noteNew">New note</button>
    <div class="grid2">
      <div class="card flush" id="noteFormCard"><h3 id="noteFormTitle">New note</h3>
        <form id="noteF">
          <input type="hidden" id="nId">
          <label>Title<input id="nTitle" maxlength="120" required placeholder="Give your note a title…"></label>
          <label>Note<textarea id="nBody" rows="5" maxlength="4000" required placeholder="Write it here…"></textarea></label>
          <div class="inline" style="margin:0 0 10px">
            <label style="flex:1;min-width:140px;margin:0">Category
              <select id="nCat">${NOTE_CATEGORIES.map(c => `<option>${c}</option>`).join("")}</select></label>
            <label style="flex:1;min-width:160px;margin:0">Project (optional)
              <select id="nProj"><option value="">None</option>${projects.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></label>
          </div>
          <label>Tags (space or comma separated)<input id="nTags" maxlength="120" placeholder="e.g. hook, demo, gw"></label>
          <label>Who can see it?
            <select id="nVis"><option value="private">Private — only me</option><option value="public">Public — everyone on the site</option><option value="shared">Shared — one person (below)</option><option value="draft">Draft — only me, not finished</option></select></label>
          <label id="nToWrap" style="display:none">Share with<input id="nTo" placeholder="@handle" autocomplete="off" autocapitalize="none" spellcheck="false"></label>
          <div class="links" style="margin-top:4px">
            <button type="button" class="link" id="nCancelEdit" style="display:none">Cancel edit</button>
            <span></span>
          </div>
          <button id="nSaveBtn" class="hot big" type="submit">Save note</button>
          <p class="note" id="draftHint" style="margin-top:8px"></p>
        </form>
      </div>
      <div>
        <div class="inline" style="margin:0 0 6px">
          <input id="noteSearch" type="search" placeholder="Search notes" aria-label="Search notes">
          <select id="noteCatF" aria-label="Filter by category" style="flex:none;width:auto;max-width:56%">
            <option value="">All categories</option>${NOTE_CATEGORIES.map(c => `<option>${c}</option>`).join("")}
          </select>
        </div>
        <div class="tabs" id="noteTabs" style="margin-top:4px">
          <button data-t="all" class="on">All</button><button data-t="pinned">Pinned</button><button data-t="mine">Mine</button><button data-t="public">Public</button><button data-t="shared">Shared</button><button data-t="drafts">Drafts</button>
        </div>
        <div id="noteList"><div class="empty">Loading notes…</div></div>
      </div>
    </div>`;
  /* v31.1.0: on a phone the form stays folded until you ask for it. */
  $("#noteNew").onclick = () => { if ($("#noteFormCard").classList.toggle("open")) $("#nTitle").focus(); };
  /* v8: public-note link helpers. A public note's link is this page URL with
     #/notes/<id> appended — anyone approved who opens it lands here with that
     note scrolled into view (and expanded). No unauthenticated access: the
     link still requires sign-in + allowlist, like every other page. */
  const noteLink = id => siteAddress() + "#/notes/" + encodeURIComponent(id);
  const copyText = async txt => {
    try { await navigator.clipboard.writeText(txt); return true; }
    catch (_) {
      const ta = document.createElement("textarea");
      ta.value = txt; ta.style.cssText = "position:fixed;opacity:0";
      document.body.appendChild(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (_) {}
      ta.remove();
      return ok;
    }
  };
  const focusNote = id => {
    if (!id) return;
    let tries = 0;
    const attempt = () => {
      const card = document.querySelector(`[data-note="${CSS.escape(id)}"]`);
      if (card) {
        card.classList.add("note-flash");
        card.scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => card.classList.remove("note-flash"), 2600);
      } else if (++tries < 12) setTimeout(attempt, 250);
    };
    attempt();
  };
  // v6 FIX: the old handler called run(form.querySelector("button[type=submit]"))
  // but the save button had no explicit type and (inside the form) the lookup
  // happened against the form element, not #noteF's button — in the shipped
  // build the selector returned null and run() threw before any write, so
  // Save silently did nothing. The button is now #nSaveBtn with type="submit"
  // and referenced directly; every failure now surfaces via toast either way.
  let tab = "all";
  const byId = new Map();
  const noteById = id => byId.get(id);
  const projName = pid => { const p = projects.find(x => x.id === pid); return p ? p.name : ""; };
  const catOf = n => NOTE_CATEGORIES.includes(n.category) ? n.category : "General";
  const tagsOf = n => Array.isArray(n.tags) ? n.tags : parseTags(n.tags || "");
  const isDraft = n => n.visibility === "draft";
  const setDraftHint = () => {
    const h = $("#draftHint");
    if (h) h.textContent = $("#nVis").value === "draft" ? "Drafts are private to you and parked under the Drafts tab until you publish them." : "";
  };
  const resetForm = () => { $("#noteFormCard").classList.remove("open");
    $("#nId").value = "";
    $("#noteF").reset();
    $("#nToWrap").style.display = "none";
    $("#noteFormTitle").textContent = "New note";
    $("#nSaveBtn").textContent = "Save note";
    const ce = $("#nCancelEdit"); if (ce) ce.style.display = "none";
    setDraftHint();
  };
  /* v8 delete: remove comments first (so nothing is orphaned under a note
     only its owner could read), then the note itself — and drop it from the
     local map immediately so the card vanishes without a page refresh while
     the realtime listeners catch up. */
  const deleteNoteFlow = async (btn, noteId) => {
    if (!confirmClick(btn, "Delete note?")) return;
    const card = btn.closest("[data-note]");
    try {
      const cSnap = await getDocs(query(collection(db, "notes", noteId, "comments")));
      if (!cSnap.empty) {
        const b = writeBatch(db);
        cSnap.docs.forEach(d => b.delete(d.ref));
        await b.commit();
      }
      await deleteDoc(doc(db, "notes", noteId));
      byId.delete(noteId);
      paint();
      toast("Note deleted.");
    } catch (err) { toast(errText(err), true); }
    void card;
  };
  const startEdit = n => { $("#noteFormCard").classList.add("open");
    $("#nId").value = n.id;
    $("#nTitle").value = n.title || "";
    $("#nBody").value = n.body || "";
    $("#nCat").value = catOf(n);
    $("#nProj").value = n.projectId || "";
    $("#nTags").value = tagsOf(n).join(", ");
    $("#nVis").value = n.visibility || "private";
    $("#nTo").value = n.sharedWith ? handleOf(n.sharedWith, noteProfiles) : "";
    $("#nToWrap").style.display = n.visibility === "shared" ? "" : "none";
    $("#noteFormTitle").textContent = "Edit note";
    $("#nSaveBtn").textContent = "Update note";
    const ce = $("#nCancelEdit"); if (ce) ce.style.display = "";
    setDraftHint();
    $("#nTitle").focus();
    $("#view").scrollIntoView({ behavior: "smooth", block: "start" });
  };
  $("#nCancelEdit").onclick = resetForm;
  $("#nVis").onchange = e => { $("#nToWrap").style.display = e.target.value === "shared" ? "" : "none"; setDraftHint(); };
  setDraftHint();
  const paint = () => {
    const el = $("#noteList"); if (!el) return;
    const q = ($("#noteSearch") && $("#noteSearch").value || "").trim().toLowerCase();
    const catF = ($("#noteCatF") && $("#noteCatF").value) || "";
    let notes = [...byId.values()].sort((a, b) => tsOf(b) - tsOf(a));
    if (tab === "mine") notes = notes.filter(n => n.ownerEmail === email && !isDraft(n));
    if (tab === "public") notes = notes.filter(n => n.visibility === "public");
    if (tab === "shared") notes = notes.filter(n => n.sharedWith === email && n.ownerEmail !== email);
    if (tab === "pinned") notes = notes.filter(n => n.pinned && n.ownerEmail === email);
    if (tab === "drafts") notes = notes.filter(n => isDraft(n) && n.ownerEmail === email);
    if (tab === "all") notes = notes.filter(n => !isDraft(n) || n.ownerEmail === email);
    /* v8 deep link: #/notes/<id> must show that note even if it's under a
       different tab than the one currently selected. */
    if (openId && !notes.some(n => n.id === openId)) {
      const hit = byId.get(openId);
      if (hit) notes = [hit, ...notes];
    }
    if (catF) notes = notes.filter(n => catOf(n) === catF);
    if (q) notes = notes.filter(n => `${n.title || ""} ${n.body || ""} ${tagsOf(n).join(" ")} ${catOf(n)}`.toLowerCase().includes(q));
    notes.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || tsOf(b) - tsOf(a));
    el.innerHTML = notes.length ? notes.map(n => `
      <article class="note-card ${n.pinned ? "pinned" : ""}" data-note="${esc(n.id)}">
        <div class="meta">${n.pinned ? "pinned · " : ""}${n.visibility === "public" ? "public" : n.visibility === "shared" ? "shared with " + esc(displayLabel(n.sharedWith, noteProfiles)) : isDraft(n) ? "draft" : "private"} · ${esc(catOf(n))}${n.projectId && projName(n.projectId) ? ` · <a href="#/p/${esc(n.projectId)}">${esc(projName(n.projectId))}</a>` : ""} · by ${esc(n.ownerEmail === email ? "you" : (n.ownerName && !n.ownerName.includes("@") ? n.ownerName : "a teammate"))}${n.updatedAt && n.updatedAt.toDate ? " · edited " + esc(fmtWhen(n.updatedAt)) : n.createdAt && n.createdAt.toDate ? " · " + esc(fmtWhen(n.createdAt)) : ""}</div>
        <h3>${esc(n.title)}</h3>
        <div class="note-body">${esc(n.body)}</div>
        ${tagsOf(n).length ? `<div class="note-tags">${tagsOf(n).map(t => `<button type="button" class="tag" data-tag="${esc(t)}">#${esc(t)}</button>`).join("")}</div>` : ""}
        ${n.visibility === "public" ? `<div class="note-linkrow"><span class="note-link">${esc(noteLink(n.id))}</span><button type="button" class="small" data-copylink="${esc(n.id)}">Copy link</button></div>` : ""}
        <div class="links" style="margin-top:10px">
          <button class="small" data-open="${esc(n.id)}">Comments</button>
          ${(() => { const oe = String(n.ownerEmail || "").toLowerCase(); return (oe && oe !== email) ? `<a class="button" href="${esc(profileHref(oe))}"><button class="small" type="button">View author</button></a>` : ""; })()}
          ${n.ownerEmail === email ? `<button class="small" data-pin="${esc(n.id)}">${n.pinned ? "Unpin" : "Pin"}</button>
          <button class="small ${n.visibility === "shared" ? "hot" : ""}" data-share="${esc(n.id)}">${n.visibility === "shared" ? "Shared — manage" : "Share"}</button>
          <button class="small" data-edit="${esc(n.id)}">Edit</button>
          ${isDraft(n) ? `<button class="small ok" data-publish="${esc(n.id)}">Publish</button>` : ""}
          <button class="small danger" data-del="${esc(n.id)}">Delete</button>` : ""}
        </div>
        <div data-sharepanel="${esc(n.id)}" style="display:none"></div>
        <div data-comments="${esc(n.id)}" style="display:none"></div>
      </article>`).join("")
      : `<div class="empty">${q || catF ? "No notes match that search." : tab === "drafts" ? "No drafts yet — pick Draft in the form to park one here." : tab === "pinned" ? "Nothing pinned yet — pin a note to keep it at the top." : "No notes here yet. Write your first one on the left."}</div>`;
    el.querySelectorAll("[data-del]").forEach(b => b.onclick = () => deleteNoteFlow(b, b.dataset.del));
    el.querySelectorAll("[data-copylink]").forEach(b => b.onclick = async () => {
      const ok = await copyText(noteLink(b.dataset.copylink));
      toast(ok ? "Link copied — send it to a friend." : "Copy failed — long-press the link above to copy it.", !ok);
    });
    el.querySelectorAll("[data-share]").forEach(b => b.onclick = () => toggleSharePanel(b.dataset.share));
    el.querySelectorAll("[data-pin]").forEach(b => b.onclick = async () => {
      const n = noteById(b.dataset.pin); if (!n) return;
      try { await updateDoc(doc(db, "notes", n.id), { pinned: !n.pinned, updatedAt: serverTimestamp() }); } catch (err) { toast(errText(err), true); }
    });
    el.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => { const n = noteById(b.dataset.edit); if (n) startEdit(n); });
    el.querySelectorAll("[data-publish]").forEach(b => b.onclick = async () => {
      try { await updateDoc(doc(db, "notes", b.dataset.publish), { visibility: "private", updatedAt: serverTimestamp() }); toast("Draft published as private. Change visibility by editing it."); } catch (err) { toast(errText(err), true); }
    });
    el.querySelectorAll("[data-tag]").forEach(b => b.onclick = () => {
      const s = $("#noteSearch"); if (s) { s.value = b.dataset.tag; paint(); }
    });
    el.querySelectorAll("[data-open]").forEach(b => b.onclick = () => toggleComments(b.dataset.open));
  };
  /* v8: each listener now REBUILDS its own lane instead of only adding.
     The old code only ever set() docs, so a deleted note lingered in the
     map until a full page refresh (Commander's report). docChanges() is
     not used because three listeners feed one map — each lane tracks its
     own id set and pruning is exact per lane. */
  const sub = (lane, q) => {
    const seen = new Set();
    return routeSubs.push(onSnapshot(q, snap => {
      const now = new Set();
      snap.docs.forEach(d => { now.add(d.id); byId.set(d.id, { id: d.id, ...d.data(), _t: tsOf(d.data()) }); });
      seen.forEach(id => { if (!now.has(id)) byId.delete(id); });
      seen.clear(); now.forEach(id => seen.add(id));
      paint();
      if (openId) focusNote(openId);
    }, e => { const el = $("#noteList"); if (el && !byId.size) el.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; }));
  };
  sub("mine", query(collection(db, "notes"), where("ownerEmail", "==", email)));
  sub("public", query(collection(db, "notes"), where("visibility", "==", "public")));
  sub("shared", query(collection(db, "notes"), where("sharedWith", "==", email)));
  /* v8 deep link: also fetch the linked note directly, so landing on
     #/notes/<id> works even when it matches none of the three lanes above
     (e.g. it's your own public note already in "mine" — harmless duplicate). */
  if (openId) {
    getDoc(doc(db, "notes", openId)).then(snap => {
      if (snap.exists()) byId.set(snap.id, { id: snap.id, ...snap.data(), _t: tsOf(snap.data()) });
      paint(); focusNote(openId);
    }).catch(() => {});
  }
  $("#noteTabs").onclick = ev => {
    const b = ev.target.closest("button[data-t]"); if (!b) return; tab = b.dataset.t;
    document.querySelectorAll("#noteTabs button").forEach(x => x.classList.toggle("on", x === b)); paint();
  };
  let searchT;
  $("#noteSearch").addEventListener("input", () => { clearTimeout(searchT); searchT = setTimeout(paint, 160); });
  $("#noteCatF").onchange = paint;
  $("#noteF").onsubmit = ev => { ev.preventDefault(); run($("#nSaveBtn"), async () => {
    const vis = $("#nVis").value;
    const typed = $("#nTo").value.trim(), sharedWith = vis === "shared" ? await personTyped(typed) : null;
    if (vis === "shared" && !sharedWith) return toast(typed ? `Nobody here uses ${typed}. Check the spelling.` : "Type the @handle of the person you're sharing with.", true);
    if (vis === "shared" && sharedWith === email) return toast("That's you — pick Private instead.", true);
    const title = $("#nTitle").value.trim();
    const body = $("#nBody").value.trim();
    if (!title || !body) return toast("Give the note a title and some content first.", true);
    const fields = {
      title, body,
      category: $("#nCat").value,
      projectId: $("#nProj").value || null,
      projectName: $("#nProj").value ? projName($("#nProj").value) : null,
      tags: parseTags($("#nTags").value),
      visibility: vis,
      sharedWith,
      updatedAt: serverTimestamp()
    };
    const editId = $("#nId").value;
    try {
      if (editId) {
        await updateDoc(doc(db, "notes", editId), fields);
        toast(vis === "draft" ? "Draft saved." : "Note updated.");
      } else {
        await addDoc(collection(db, "notes"), { ...fields, ownerEmail: email, ownerName: myName || email, pinned: false, createdAt: serverTimestamp() });
        toast(vis === "draft" ? "Draft saved." : "Note saved.");
      }
      resetForm();
    } catch (err) { toast(errText(err), true); }
  }); };

  /* --- v7 share panel (share/unshare an existing note) --- */
  let noteProfiles = {}, noteProfilesPromise = null;
  const ensureNoteProfiles = () => {
    if (!noteProfilesPromise) noteProfilesPromise = loadProfiles().then(m => { noteProfiles = m; }).catch(() => {});
    return noteProfilesPromise;
  };
  const noteById2 = id => byId.get(id);
  async function setNoteSharing(noteId, patch, msg) {
    const n = noteById2(noteId);
    try {
      await updateDoc(doc(db, "notes", noteId), { ...patch, updatedAt: serverTimestamp() });
      if (n) Object.assign(n, patch);
      toast(msg);
      paint();
      return true;
    } catch (err) { toast(errText(err), true); return false; }
  }
  function sharePanelEl(noteId) { return document.querySelector(`[data-sharepanel="${CSS.escape(noteId)}"]`); }
  function closeSharePanel(noteId) {
    const p = sharePanelEl(noteId);
    if (p) { p.style.display = "none"; p.innerHTML = ""; }
  }
  function toggleSharePanel(noteId) {
    const n = noteById2(noteId); if (!n) return;
    const panel = sharePanelEl(noteId); if (!panel) return;
    if (panel.style.display !== "none" && panel.innerHTML) { closeSharePanel(noteId); return; }
    panel.style.display = "";
    renderSharePanel(n);
  }
  function renderSharePanel(n) {
    const panel = sharePanelEl(n.id); if (!panel) return;
    const shared = n.visibility === "shared";
    const who = shared && n.sharedWith ? noteProfiles[n.sharedWith] : null;
    panel.innerHTML = `
      <div class="sharepanel">
        <div class="sharepanel-h">SHARE THIS NOTE</div>
        ${shared ? `<div class="share-now">${avatarFor(n.sharedWith, noteProfiles)}<div class="grow"><b>${esc((who && who.displayName) || handleOf(n.sharedWith, noteProfiles))}${verifiedTick(who)}</b><small>${esc(handleOf(n.sharedWith, noteProfiles))}</small></div>
          <button type="button" class="small danger" data-unshare>Unshare</button></div>
          <p class="note" style="margin-top:8px">Shared only with them. To change who sees it, unshare first, then share with someone else.</p>`
          : n.visibility === "public" ? `<p class="note" style="margin-top:0">This note is <b>public</b> \u2014 every approved member can see it. Sharing with one person makes it private to just them.</p>`
          : isDraft(n) ? `<p class="note" style="margin-top:0">Drafts stay private until published. Share one and it leaves Drafts as a shared note.</p>`
          : `<p class="note" style="margin-top:0">Currently private \u2014 only you can see it.</p>`}
        ${n.visibility === "public" ? `<div class="note-linkrow" style="margin:10px 0 2px"><span class="note-link">${esc(noteLink(n.id))}</span><button type="button" class="small" data-copylink2>Copy link</button></div><p class="note" style="margin-top:6px">Send that link to a friend — anyone approved who opens it lands right here on this note. It still needs a Song Pool sign-in.</p>` : ""}
        <form class="shareform">
          <input type="search" data-shareq placeholder="Name or @handle" aria-label="Search people to share with" autocomplete="off">
          <button type="submit" class="hot">Share</button>
        </form>
        <div class="suggest" data-sharesug style="display:none"></div>
        <div class="share-actions">
          ${n.visibility !== "public" ? `<button type="button" class="small" data-make-public>\u{1F310} Make public</button>` : ""}
          ${n.visibility !== "private" ? `<button type="button" class="small" data-make-private>\u{1F512} Make private</button>` : ""}
          <button type="button" class="small" data-share-msg>Open in Messages</button>
        </div>
        <p class="msg" data-sharemsg></p>
      </div>`;
    const qEl = panel.querySelector("[data-shareq]");
    const sugEl = panel.querySelector("[data-sharesug]");
    const msgEl = panel.querySelector("[data-sharemsg]");
    const setMsg = (t, bad = true) => { if (msgEl) { msgEl.textContent = t; msgEl.className = "msg" + (bad ? " bad" : " ok"); } };
    let debounce = null;
    const doShare = async em => {
      const target = await personTyped(em);
      if (!target) return setMsg("Nobody here uses that handle. Pick a person from the list.");
      if (target === email) return setMsg("That's you \u2014 this note is already yours.");
      setMsg("");
      const ok = await setNoteSharing(n.id, { visibility: "shared", sharedWith: target }, `Shared with ${handleOf(target, noteProfiles)}. They'll see it under "Shared".`);
      if (!ok) setMsg("Couldn't save the share. Check your connection and try again.");
      closeSharePanel(n.id);
    };
    const renderSug = async () => {
      const q = qEl.value.trim().toLowerCase();
      if (!q) { sugEl.style.display = "none"; sugEl.innerHTML = ""; return; }
      await ensureNoteProfiles();
      const hits = Object.values(noteProfiles).filter(u => u.email !== email && (((u.displayName || "").toLowerCase().includes(q)) || effectiveHandle(u, u.email).includes(normHandle(q) || "\u0000"))).slice(0, 6);
      if (!hits.length) { sugEl.style.display = "none"; sugEl.innerHTML = ""; return; }
      sugEl.innerHTML = hits.map(u => { const em = (u.email || "").toLowerCase(); const hd = handleOf(em, noteProfiles); return `<button type="button" class="s-row" data-pick="${esc(em)}">${avatarHTML(u, u.displayName || em, "sm")}<span style="min-width:0">${rowNameHTML(em, { [em]: u })}${hd ? `<small>${esc(hd)}</small>` : ""}</span></button>`; }).join("");
      sugEl.style.display = "";
      sugEl.querySelectorAll("[data-pick]").forEach(b => b.onclick = () => doShare(b.dataset.pick));
    };
    qEl.addEventListener("input", () => { clearTimeout(debounce); debounce = setTimeout(renderSug, 180); });
    qEl.addEventListener("keydown", e => { if (e.key === "Escape") { sugEl.style.display = "none"; sugEl.innerHTML = ""; } });
    qEl.addEventListener("blur", e => { if (e.relatedTarget && sugEl.contains(e.relatedTarget)) return; setTimeout(() => { if (document.activeElement !== qEl) sugEl.style.display = "none"; }, 250); });
    panel.querySelector(".shareform").onsubmit = ev => { ev.preventDefault(); doShare(qEl.value); };
    const un = panel.querySelector("[data-unshare]");
    if (un) un.onclick = async () => { await setNoteSharing(n.id, { visibility: "private", sharedWith: null }, "Unshared \u2014 back to private."); closeSharePanel(n.id); };
    const pub = panel.querySelector("[data-make-public]");
    if (pub) pub.onclick = async () => {
      const ok = await setNoteSharing(n.id, { visibility: "public", sharedWith: null }, "Note is now public — copy its link from the card to send it to a friend.");
      if (ok) {
        const got = await copyText(noteLink(n.id));
        if (got) toast("Public link copied to your clipboard.");
        closeSharePanel(n.id);
      }
    };
    const priv = panel.querySelector("[data-make-private]");
    if (priv) priv.onclick = async () => { await setNoteSharing(n.id, { visibility: "private", sharedWith: null }, "Note is now private."); closeSharePanel(n.id); };
    const cp2 = panel.querySelector("[data-copylink2]");
    if (cp2) cp2.onclick = async () => {
      const ok = await copyText(noteLink(n.id));
      if (ok) setMsg("Link copied — paste it to a friend.", false);
      else setMsg("Copy failed — long-press the link above to copy it.");
    };
    const msgBtn = panel.querySelector("[data-share-msg]");
    if (msgBtn) msgBtn.onclick = async () => {
      const target = (n.visibility === "shared" && n.sharedWith) ? n.sharedWith : await personTyped(qEl.value);
      if (target && isSelfDm(target)) { setMsg("You can't message yourself."); return; }
      if (target) { location.hash = "#/messages/" + encodeURIComponent(target); }
      else setMsg("Pick a person first, then open Messages.");
    };
    /* v7.1 FIX: this used to re-call renderSharePanel from inside its own
       .then() — every render queued another render, rebuilding the panel
       DOM forever, so clicks never landed (frozen "pressable" cursor).
       Now the profiles refresh runs exactly once per Notes visit and
       repaints whichever panel is open at that moment. */
    if (!renderSharePanel._profilesWired) {
      renderSharePanel._profilesWired = true;
      ensureNoteProfiles().then(() => {
        document.querySelectorAll("[data-sharepanel]").forEach(pp => {
          if (pp.style.display === "none" || !pp.innerHTML) return;
          const holder = pp.closest("[data-note]");
          const nn = holder && noteById2(holder.dataset.note);
          if (!nn) return;
          const qNow = pp.querySelector("[data-shareq]");
          const qVal = qNow ? qNow.value : "";
          renderSharePanel(nn);
          const np = sharePanelEl(nn.id);
          const q2 = np && np.querySelector("[data-shareq]");
          if (q2) { if (qVal) q2.value = qVal; try { q2.focus({ preventScroll: true }); } catch (_) { q2.focus(); } }
        });
      });
    }
  }

  function toggleComments(noteId) {
    const wrap = document.querySelector(`[data-comments="${CSS.escape(noteId)}"]`); if (!wrap) return;
    if (wrap.style.display !== "none") { wrap.style.display = "none"; wrap.innerHTML = ""; return; }
    wrap.style.display = "";
    wrap.innerHTML = `<div data-clist="${esc(noteId)}"><div class="empty">Loading comments…</div></div>
      <form class="commentform" data-cform="${esc(noteId)}"><input maxlength="1000" required placeholder="Comment on this note…" aria-label="Comment"><button class="hot">Post</button></form>`;
    const listEl = wrap.firstElementChild;
    wireReply(wrap.querySelector("form"), async text => {
      const note = noteById2(noteId) || {}, owner = lowerEm(note.ownerEmail);
      const c = await addDoc(collection(db, "notes", noteId, "comments"), { text, authorEmail: email, authorName: myName || email, createdAt: serverTimestamp() });
      const about = { key: c.id, postKind: "note", postTitle: note.title, link: "#/notes/" + noteId };
      bell("send", owner, "comments", about);
      if (note.visibility === "public") bell("mention", text, about, [owner]); /* a private note's title stays private */
    });
    const unsub = onSnapshot(query(collection(db, "notes", noteId, "comments"), orderBy("createdAt", "asc")), snap => {
      const items = snap.docs.map(d => d.data());
      listEl.innerHTML = items.length ? items.map(c => `<div class="comment"><b>${esc(c.authorName || c.authorEmail)}</b> <small>${esc(fmtWhen(c.createdAt))}</small><br>${esc(c.text)}</div>`).join("") : '<div class="empty">No comments yet — be the first.</div>';
    }, e => { listEl.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; });
    routeSubs.push(unsub);
  }
}

/* ---------- ADMIN (as before) ---------- */
function renderAdmin() {
  const iAmOwner = !!(myProfile && myProfile.owner === true);
  $("#view").innerHTML = `
    <h1>Admin</h1><p class="sub">Who is allowed in</p>
    <div class="tabs" id="adminTabs">
      <button type="button" data-atab="people" class="on">People</button>
      <button type="button" data-atab="verify">Ticks</button>
      <button type="button" data-atab="ban">Bans and tags</button>
      <button type="button" data-atab="reports">Reports <small id="repN"></small></button>
      ${iAmOwner ? '<button type="button" data-atab="ember">Ember</button>' : ""}
    </div>
    ${iAmOwner ? '<div id="adminEmber" style="display:none"><div class="card flush"><h3>Ember, the AI member</h3><div id="emberBox"><div class="empty">Loading…</div></div></div></div>' : ""}
    <div id="adminReports" style="display:none"><div class="card flush"><h3>Reports</h3><div id="reports"><div class="empty">Loading…</div></div></div></div>
    <div id="adminPeople">
    <div class="grid2">
      <div class="card flush"><h3>Access requests <small id="rc"></small></h3><div id="reqs"><div class="empty">Loading…</div></div></div>
      <div class="card flush"><h3>Approved people</h3>
        <form id="addf" class="inline" style="margin-top:0"><input id="aem" type="email" placeholder="email to approve" required><button class="hot">Approve</button></form>
        <div id="allow"><div class="empty">Loading…</div></div>
      </div>
    </div>
    <p class="note">Only people on this list can see anything. Removing someone doesn't delete their projects, it just locks them out. Your own account can't be removed or demoted.</p>
    </div>
    <div id="adminVerify" style="display:none">
      <div class="card flush"><h3>Give a tick</h3>
        <p class="note" style="margin-top:0">It shows next to their name everywhere. Only admins can give or remove one.</p>
        <form id="verifyF" class="inline" style="margin-top:0"><input id="vq" placeholder="Name" aria-label="Search for someone to give a tick"><button class="hot">Search</button></form>
        <div id="vresults"></div>
      </div>
      <div class="card"><h3>People with a tick</h3><div id="vlist"><div class="empty">Loading…</div></div></div>
    </div>
    <div id="adminBan" style="display:none"><div id="admBanPanel"><div class="empty">Loading…</div></div></div>`;
  $("#adminTabs").onclick = ev => {
    const b = ev.target.closest("button[data-atab]"); if (!b) return;
    document.querySelectorAll("#adminTabs button").forEach(x => x.classList.toggle("on", x === b));
    $("#adminPeople").style.display = b.dataset.atab === "people" ? "" : "none";
    $("#adminVerify").style.display = b.dataset.atab === "verify" ? "" : "none";
    $("#adminBan").style.display = b.dataset.atab === "ban" ? "" : "none";
    $("#adminReports").style.display = b.dataset.atab === "reports" ? "" : "none";
    if (iAmOwner) $("#adminEmber").style.display = b.dataset.atab === "ember" ? "" : "none";
  };
  if (iAmOwner) { const box = $("#emberBox"); Promise.all([safetyKit(), part("ember-card")]).then(([{ x }, m]) => { if (box.isConnected) routeSubs.push(m.wireEmber({ ...x, orderBy, limit }, box)); }).catch(e => { box.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; }); }
  { const box = $("#reports"); safetyKit().then(({ m, x }) => { if (box.isConnected) routeSubs.push(m.wireReports(x, box, $("#repN"))); }).catch(e => { box.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; }); }
  const reqEl = $("#reqs"), allowEl = $("#allow"); let allowed = [];
  let asks = {};
  const approve = async em => {
    const b = writeBatch(db), ask = asks[em] || {}, wantedHandle = normHandle(ask.handle || "");
    if (!allowed.some(a => a.email === em)) b.set(doc(db, "allowlist", em), { email: em, id: newPid(), role: "member", addedBy: mail, addedAt: serverTimestamp(), ...(ask.of16 === true ? { of16: true } : {}), wantedName: String(ask.name || "").slice(0, 60), wantedHandle: isValidHandle(wantedHandle) ? wantedHandle : "" });
    b.delete(doc(db, "access_requests", em)); await b.commit();
  };
  routeSubs.push(onSnapshot(collection(db, "access_requests"), snap => {
    const items = snap.docs.map(d => ({ ...d.data(), email: d.id })).sort((a,b) => a.email.localeCompare(b.email));
    asks = Object.fromEntries(items.map(r => [r.email, r]));
    $("#rc").textContent = items.length ? `(${items.length})` : "";
    repaint(reqEl, items.length ? items.map(r => `<div class="row" data-key="${esc(r.email)}"><div class="grow"><b>${esc(r.email)}</b>${r.name || r.handle ? `<small>${esc(r.name || "")}${r.handle ? " @" + esc(normHandle(r.handle)) : ""}</small>` : ""}</div>
      <button class="small ok" data-act="approve" data-email="${esc(r.email)}">Approve</button><button class="small" data-act="dismiss" data-email="${esc(r.email)}">Dismiss</button></div>`).join("") : '<div class="empty">No one waiting.</div>');
  }, e => { reqEl.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; }));
  routeSubs.push(onSnapshot(collection(db, "allowlist"), snap => {
    allowed = snap.docs.map(d => d.data()).sort((a,b) => a.email.localeCompare(b.email));
    repaint(allowEl, allowed.map(a => { const self = a.email === mail; return `<div class="row admin-row" data-key="${esc(a.email)}">
      <div class="grow"><b>${esc(a.email)}</b>${a.addedBy && a.addedBy !== a.email ? `<small>added by ${esc(a.addedBy)}</small>` : ""}</div>
      <span class="badge ${esc(a.role)}">${esc(a.role)}</span>
      ${self ? "" : `<button class="small" data-act="role" data-email="${esc(a.email)}" data-role="${a.role === "admin" ? "member" : "admin"}">${a.role === "admin" ? "Make member" : "Make admin"}</button><button class="small danger" data-act="ban" data-email="${esc(a.email)}">${a.banned ? "Unban" : "Ban"}</button><button class="small" data-act="remove" data-email="${esc(a.email)}">Remove</button>`}${a.banned ? '<span class="badge banned">banned</span>' : ""}</div>`; }).join("") || '<div class="empty">Nobody yet.</div>');
    renderBanPanel();
  }, e => { allowEl.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; }));
  reqEl.onclick = async ev => { const b = ev.target.closest("button[data-act]"); if (!b) return;
    try { if (b.dataset.act === "approve") { await approve(b.dataset.email); toast(`${b.dataset.email} approved.`); } else await deleteDoc(doc(db, "access_requests", b.dataset.email)); }
    catch (err) { toast(errText(err), true); } };
  allowEl.onclick = async ev => { const b = ev.target.closest("button[data-act]"); if (!b) return;
    try {
      if (b.dataset.act === "role") {
        await updateDoc(doc(db, "allowlist", b.dataset.email), { role: b.dataset.role });
        const who = idOfEntry(allowed.find(x => x.email === b.dataset.email)); /* so the tag on their profile changes now, not when they next sign in */
        await updateDoc(doc(db, "users", who), { admin: b.dataset.role === "admin" }).catch(() => {});
      }
      else if (b.dataset.act === "remove") { if (!confirmClick(b)) return; await deleteDoc(doc(db, "allowlist", b.dataset.email)); toast(`${b.dataset.email} removed.`); }
      else if (b.dataset.act === "ban") { const cur = allowed.find(x => x.email === b.dataset.email); const on = !(cur && cur.banned === true); if (on && !confirmClick(b)) return; if (on) await pageDown(idOfEntry(cur)); await updateDoc(doc(db, "allowlist", b.dataset.email), on ? { banned: true, bannedAt: serverTimestamp(), bannedBy: email } : { banned: false }); toast(on ? `${b.dataset.email} banned.` : `${b.dataset.email} unbanned.`); }
    } catch (err) { toast(errText(err), true); } };
  $("#addf").onsubmit = async ev => { ev.preventDefault();
    const em = $("#aem").value.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(em)) return toast("That email doesn't look right.", true);
    if (allowed.some(a => a.email === em)) return toast("Already approved.");
    try { await approve(em); $("#aem").value = ""; toast(`${em} approved.`); } catch (err) { toast(errText(err), true); } };
  /* v9.1: Verify accounts — search by display name or email, toggle the tick. */
  const vRes = $("#vresults"), vList = $("#vlist");
  let vProfiles = {};
  const renderVList = () => {
    const verified = Object.entries(vProfiles).filter(([, p]) => p && p.verified === true)
      .map(([em, p]) => ({ em, p })).sort((a, b) => normName(a.p.displayName || a.em).localeCompare(normName(b.p.displayName || b.em)));
    repaint(vList, verified.length ? verified.map(({ em, p }) => `<div class="row" data-key="${esc(em)}">${avatarHTML(p, p.displayName || em)}
      <div class="grow"><b>${esc(p.displayName || em)}${verifiedTick(p)}</b>${handleOf(em, { [em]: p }) ? `<small>${esc(handleOf(em, { [em]: p }))}</small>` : ""}</div>
      <button class="small" data-unverify="${esc(em)}">Remove tick</button></div>`).join("")
      : '<div class="empty">Nobody yet.</div>');
    vList.querySelectorAll("[data-unverify]").forEach(b => b.onclick = e => run(e.currentTarget, async () => {
      const target = b.dataset.unverify;
      try {
        await updateDoc(doc(db, "users", target), { verified: false, verifiedBy: email, verifiedAt: serverTimestamp() });
        if (target === email) { myProfile.verified = false; paintWho(); }
        if (vProfiles[target]) vProfiles[target].verified = false;
        renderVList(); toast("Tick removed.");
      } catch (err) { toast(errText(err), true); }
    }));
  };
  loadProfiles().then(m => { vProfiles = m; renderVList(); }).catch(() => { if (vList) vList.innerHTML = '<div class="empty">Couldn\'t load accounts.</div>'; });
  routeSubs.push(onSnapshot(collection(db, "users"), snap => {
    vProfiles = {}; snap.docs.forEach(d => { vProfiles[d.id] = d.data(); }); renderVList();
  }, () => {}));
  $("#verifyF").onsubmit = ev => { ev.preventDefault(); run(ev.target.querySelector("button"), async () => {
    const q = $("#vq").value.trim().toLowerCase(); if (!q) return;
    vRes.innerHTML = '<div class="empty">Searching…</div>';
    try { vProfiles = await loadProfiles(); } catch (err) { vRes.innerHTML = `<p class="msg bad">${esc(errText(err))}</p>`; return; }
    renderVList();
    const hits = Object.entries(vProfiles)
      .filter(([em, p]) => nameBit(em).includes(q) || normName((p && p.displayName) || "").includes(normName(q)))
      .map(([em, p]) => ({ em, p: p || {} }))
      .sort((a, b) => normName(a.p.displayName || a.em).localeCompare(normName(b.p.displayName || b.em))).slice(0, 20);
    if (!hits.length) { vRes.innerHTML = '<div class="empty">No approved accounts match that. They need a profile first (sign in once).</div>'; return; }
    vRes.innerHTML = hits.map(({ em, p }) => {
      const isV = p.verified === true;
      /* v10: admins MAY verify their own account — the old "that's you"
         badge blocked it (Commander's report). The rules already allow an
         admin editing their own doc to move the tick; regular members
         still can't grant themselves one. */
      return `<div class="row">${avatarHTML(p, p.displayName || em)}
        <div class="grow"><b>${esc(p.displayName || em)}${verifiedTick(p)}</b>${handleOf(em, { [em]: p }) ? `<small>${esc(handleOf(em, { [em]: p }))}</small>` : ""}${p.verifiedBy ? `<small>verified by ${esc(displayLabel(p.verifiedBy, {}))}</small>` : ""}</div>
        ${isV
          ? `<button class="small" data-unverify2="${esc(em)}">Remove tick</button>`
          : `<button class="small hot" data-verify="${esc(em)}">Verify ✓</button>`}</div>`;
    }).join("");
    const toggleV = async (target, on) => {
      await updateDoc(doc(db, "users", target), { verified: on, verifiedBy: email, verifiedAt: serverTimestamp() });
      if (target === email) { myProfile.verified = on; paintWho(); }
      if (vProfiles[target]) vProfiles[target].verified = on;
      renderVList();
      toast(on ? `${(vProfiles[target] && vProfiles[target].displayName) || target} verified ✓` : "Tick removed.");
    };
    vRes.querySelectorAll("[data-verify]").forEach(b => b.onclick = e => run(e.currentTarget, () => toggleV(b.dataset.verify, true)));
    vRes.querySelectorAll("[data-unverify2]").forEach(b => b.onclick = e => run(e.currentTarget, () => toggleV(b.dataset.unverify2, false)));
  }); };
  /* ---- bans and profile tags (own tab) ---- */
  const banHost = $("#admBanPanel");
  let banProfiles = {}, banFind = "";
  function renderBanPanel() {
    if (!banHost.isConnected) return;
    const banned = allowed.filter(a => a.banned === true), find = banFind.trim().toLowerCase();
    const hits = allowed.filter(a => !find || a.email.toLowerCase().includes(find) || String((banProfiles[idOfEntry(a)] || {}).displayName || "").toLowerCase().includes(find)).slice(0, 60);
    const rowHTML = a => {
      const em = idOfEntry(a), p = banProfiles[em] || {}, name = p.displayName || displayLabel(em, banProfiles), tag = tagTextOf(p, em);
      return `<div class="row admin-row" data-key="${esc(em)}">${avatarHTML(p, name)}<div class="grow"><b>${esc(name)}${verifiedTick(p)}</b><small>${esc(a.email)}</small></div>
        <select class="adm-tag" data-admtag="${esc(em)}" aria-label="Tag on ${esc(name)}'s profile"${banProfiles[em] ? "" : " disabled"}>${[["MEMBER", "Member"], ["AI", "AI"], ["ADMIN", "Admin"]].map(([v, says]) => `<option value="${v}"${tag === v ? " selected" : ""}>${says}</option>`).join("")}</select>
        ${em === email ? "" : `<button type="button" class="small ${a.banned ? "" : "danger"}" data-banrow="${esc(em)}">${a.banned ? "Unban" : "Ban"}</button>`}</div>`;
    };
    repaint(banHost, `<div class="card flush"><h3>Bans and tags</h3><p class="note" style="margin-top:0">A ban locks someone out until you undo it. The tag shows on their profile.</p>
      <div>${banned.length ? `<h4>Banned</h4>${banned.map(rowHTML).join("")}<h4>Everyone</h4>` : ""}</div>
      <input type="search" id="admBanSearch" placeholder="Name or email" aria-label="Filter people" maxlength="120" style="width:100%">
      <div id="admBanList">${hits.length ? hits.map(rowHTML).join("") : '<div class="empty">No one matches.</div>'}</div></div>`);
    $("#admBanSearch").oninput = e => { banFind = e.target.value; renderBanPanel(); };
    wireBanRowButtons(banHost);
  }
  const wireBanRowButtons = rootEl => {
    if (!rootEl) return;
    rootEl.querySelectorAll("[data-banrow]").forEach(b => b.onclick = async () => {
      const em = String(b.dataset.banrow || "").toLowerCase();
      const cur = allowed.find(x => idOfEntry(x) === em);
      const on = !(cur && cur.banned === true);
      if (on && !confirmClick(b, "Sure?")) return;
      try { if (on) await pageDown(idOfEntry(cur)); await updateDoc(doc(db, "allowlist", cur.email), on ? { banned: true, bannedAt: serverTimestamp(), bannedBy: email } : { banned: false }); toast(on ? "Banned." : "Unbanned."); }
      catch (e) { toast(errText(e), true); }
    });
    rootEl.querySelectorAll("[data-admtag]").forEach(s => s.onchange = async () => {
      try { await updateDoc(doc(db, "users", s.dataset.admtag), { tag: s.value }); toast("Tag changed."); }
      catch (e) { toast(errText(e), true); renderBanPanel(); }
    });
  };
  loadProfiles().then(m => { banProfiles = m; renderBanPanel(); }).catch(() => {});
  routeSubs.push(onSnapshot(collection(db, "users"), snap => { banProfiles = {}; snap.docs.forEach(d => { banProfiles[d.id] = d.data(); }); renderBanPanel(); }, () => {}));
  renderBanPanel();
}
