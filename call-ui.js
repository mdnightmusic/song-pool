/* Calls: ringing, the call window and its buttons. call-core.js does the connecting. */
import { openCall, canCall, canShare, mediaError } from "./call-core.js";
const I = { phone: "M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z", video: "M3 7a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM16 10l5-3v10l-5-3", mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3", screen: "M3 5h18v11H3zM8 20h8M12 16v4", flip: "M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4", small: "M5 12h14", more: "M5 12h.01M12 12h.01M19 12h.01", end: "M3 14c5-5 13-5 18 0l-2.500 3-4-1.500v-3a12 12 0 0 0-5 0v3l-4 1.500z" };
export const icon = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${I[k]}"/></svg>`;
const clock = s => `${s >= 3600 ? Math.floor(s / 3600) + ":" : ""}${String(Math.floor(s % 3600 / 60)).padStart(s >= 3600 ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`;
const WHY = { declined: "They can't talk right now.", missed: "No answer.", busy: "They're on another call.", lost: "The connection was lost.", failed: "Couldn't connect. One of your networks may block direct calls: try another Wi-Fi or mobile data." };
let x = null, call = null, busy = false, dialing = "", ring = null, offList = () => {}, tone = null;

/* Two soft notes, made here so there's no sound file to load. */
function sound(kind) {
  if (tone) { clearInterval(tone.t); tone.c.close().catch(() => {}); tone = null; } if (!kind) return;
  try { const c = new AudioContext(), beep = (f, at, d) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0, c.currentTime + at); g.gain.linearRampToValueAtTime(kind === "in" ? .16 : .05, c.currentTime + at + .03); g.gain.exponentialRampToValueAtTime(.001, c.currentTime + at + d); o.connect(g).connect(c.destination); o.start(c.currentTime + at); o.stop(c.currentTime + at + d); }, go = () => { if (kind === "in") { beep(660, 0, .5); beep(880, .28, .7); } else beep(440, 0, 1); }; go(); tone = { c, t: setInterval(go, kind === "in" ? 2200 : 3200) }; } catch (_) {}
}
export function start(kit) {
  x = kit; offList(); let first = true, seen = new Set();
  offList = x.onSnapshot(x.query(x.collection(x.db, "calls"), x.where("to", "==", x.me)), s => {
    const list = s.docs.map(d => d.data()), now = Date.now();
    if (ring && !list.some(c => c.cid === ring.cid && c.state === "ringing")) stopRing(); /* cancelled, or answered on another device */
    if (!(s.metadata && s.metadata.fromCache)) for (const c of list) { if (c.state !== "ringing" || seen.has(c.cid)) continue; seen.add(c.cid); if (first && c.at && c.at.toMillis && now - c.at.toMillis() > 45000) { x.deleteDoc(x.doc(x.db, "calls", c.from)).catch(() => {}); continue; } incoming(c); }
    if (!(s.metadata && s.metadata.fromCache)) first = false;
  }, e => console.warn("calls:", e));
}
export function stop() { offList(); offList = () => {}; stopRing(); if (call) call.hang(); }
const refuse = (c, why) => x.updateDoc(x.doc(x.db, "calls", c.from), { state: "ended", why, by: x.me }).catch(() => {});
async function incoming(c) {
  if (x.blocked(c.from)) return; /* they only hear it ring */
  for (let i = 0; i < 80 && busy && dialing === c.from; i++) await new Promise(r => setTimeout(r, 100)); /* you're ringing them this very moment: let that finish first */
  if (call && call.out && call.other === c.from && call.state === "ringing") { if (x.me < c.from) return; const old = call; call = null; old.hang("merged"); return answer(c, c.kind === "video"); } /* you rang each other: one of the two calls wins, the same one on both sides */
  if (call || busy || ring) return refuse(c, "busy");
  ring = c; x.pause(); sound("in"); const name = await x.nameOf(c.from); if (ring !== c) return;
  const el = document.createElement("div"); el.id = "callRing"; el.setAttribute("role", "alertdialog"); el.setAttribute("aria-label", `${name} is calling`);
  el.innerHTML = `${await x.avatar(c.from)}<div class="grow"><b>${x.esc(name)}</b><small>${c.kind === "video" ? "Video call" : "Voice call"}</small></div><button type="button" class="call-no" data-no aria-label="Decline">${icon("end")}</button>${c.kind === "video" ? `<button type="button" class="call-voice" data-voice aria-label="Answer with voice only">${icon("phone")}</button>` : ""}<button type="button" class="call-yes" data-yes aria-label="Answer">${icon(c.kind === "video" ? "video" : "phone")}</button>`;
  if (ring !== c) return; document.body.append(el);
  el.querySelector("[data-no]").onclick = () => { stopRing(); refuse(c, "declined"); }; el.querySelector("[data-yes]").onclick = () => answer(c, c.kind === "video"); const v = el.querySelector("[data-voice]"); if (v) v.onclick = () => answer(c, false); el.querySelector("[data-yes]").focus({ preventScroll: true });
  if (document.hidden && window.Notification && Notification.permission === "granted") try { const nt = new Notification(`${name} is calling`, { tag: "call", icon: "icon-192.png" }); nt.onclick = () => { window.focus(); nt.close(); }; ring.note = nt; } catch (_) {}
  ring.t = setTimeout(stopRing, 50000);
}
function stopRing() { if (!ring) return; clearTimeout(ring.t); if (ring.note) ring.note.close(); ring = null; sound(); const el = document.getElementById("callRing"); if (el) el.remove(); }
const askMic = async () => { try { return (await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })).getAudioTracks()[0]; } catch (e) { throw new Error(mediaError(e, "microphone")); } };
async function answer(c, video) {
  stopRing(); if (busy) return; busy = true;
  try { const mic = await askMic(); await begin(await openCall(x, { from: c.from, to: c.to, cid: c.cid, kind: c.kind, offer: c.offer, mic }).catch(e => { mic.stop(); throw e && e.code === "permission-denied" ? new Error("That call has ended, or was answered on another device.") : e; }), video); }
  catch (e) { x.toast(e.message, true); if (/microphone/.test(e.message)) refuse(c, "declined"); } finally { busy = false; }
}
export async function ringUp(other, kind) {
  if (!canCall()) return x.toast("This browser can't make calls.", true); if (!navigator.onLine) return x.toast("You're offline. This one needs a connection.", true);
  if (call || busy) return x.toast("You're already on a call.", true); if (ring && ring.from === other) return answer(ring, kind === "video"); busy = true; dialing = other; x.pause(); x.toast("Calling…");
  try { const mic = await askMic(), cid = crypto.randomUUID(); await begin(await openCall(x, { from: x.me, to: other, cid, kind, mic }).catch(e => { mic.stop(); throw e && e.code === "permission-denied" ? new Error("You can't call this person. Send them a message first, or they may not be taking calls from you.") : e; }), kind === "video"); }
  catch (e) { x.toast(e.message, true); } finally { busy = false; dialing = ""; }
}
async function begin(c, video) {
  call = c; const name = await x.nameOf(c.other), face = await x.avatar(c.other), el = document.createElement("section"); el.id = "callBox"; el.setAttribute("aria-label", `Call with ${name}`); if (call !== c) return;
  const b = (k, ic, label) => `<button type="button" data-${k} aria-label="${label}" title="${label}">${icon(ic)}</button>`;
  el.innerHTML = `<div class="call-top">${b("small", "small", "Make it small")}<div class="grow"><b>${x.esc(name)}</b><small role="status"></small></div></div><video class="call-them" autoplay playsinline></video><audio class="call-screen" autoplay></audio><div class="call-face">${face}</div><video class="call-me" autoplay playsinline muted></video>
    <div class="call-set" hidden></div><div class="call-acts">${b("mic", "mic", "Mute")}${b("cam", "video", "Turn camera on")}${b("flip", "flip", "Switch camera")}${canShare() ? b("share", "screen", "Share your screen") : ""}${b("more", "more", "Microphone and camera")}<button type="button" class="call-end" data-end aria-label="Hang up" title="Hang up">${icon("end")}</button></div>`;
  document.body.append(el); document.body.classList.add("in-call"); const q = s => el.querySelector(s), them = q(".call-them"), mine = q(".call-me"), scr = q(".call-screen"), touch = matchMedia("(pointer:coarse)").matches;
  const act = (k, what, f) => { const n = q(`[data-${k}]`); if (n) n.onclick = async () => { if (n.dataset.busy) return; n.dataset.busy = "1"; try { await f(n); } catch (e) { if (!(k === "share" && e.name === "NotAllowedError")) x.toast(mediaError(e, what), true); } delete n.dataset.busy; }; };
  const small = on => { el.classList.toggle("small", on); q("[data-small]").setAttribute("aria-label", on ? "Make it big" : "Make it small"); }; q("[data-small]").onclick = e => { e.stopPropagation(); small(!el.classList.contains("small")); }; el.onclick = e => { if (el.classList.contains("small") && !e.target.closest("button")) small(false); };
  act("mic", "microphone", () => c.setMic(!c.mic)); act("cam", "camera", () => c.setCam(!c.cam)); act("flip", "camera", () => c.flip()); act("share", "screen", () => c.share(!c.screen)); act("end", "", () => { c.quit = true; c.hang(c.state === "ringing" ? "missed" : "ended"); });
  act("more", "devices", async () => { const box = q(".call-set"); if (!box.hidden) { box.hidden = true; return; } const all = await navigator.mediaDevices.enumerateDevices(), pick = (kind, label, k) => { const l = all.filter(d => d.kind === kind && d.deviceId); return l.length ? `<label>${label}<select data-dev="${k}">${l.map((d, i) => `<option value="${x.esc(d.deviceId)}">${x.esc(d.label || label + " " + (i + 1))}</option>`).join("")}</select></label>` : ""; };
    box.innerHTML = pick("audioinput", "Microphone", "mic") + pick("videoinput", "Camera", "cam") + (them.setSinkId ? pick("audiooutput", "Speaker", "out") : "") + `<p>Calls go straight between your two devices, so each can see the other's internet address. Nothing is recorded.</p>`; box.hidden = false; const now = c.micTrack && c.micTrack.getSettings().deviceId, m = box.querySelector("[data-dev=mic]"); if (m && now) m.value = now;
    box.querySelectorAll("select").forEach(s => { s.onchange = async () => { try { if (s.dataset.dev === "mic") await c.useMic(s.value); else if (s.dataset.dev === "cam") await c.useCam(s.value); else { await them.setSinkId(s.value); await scr.setSinkId(s.value); } } catch (e) { x.toast(mediaError(e, "device"), true); } }; }); });
  if (c.out) sound("out"); let rang = c.out; const say = q(".call-top small"), put = (v, s) => { if (v.srcObject !== s) { v.srcObject = s; if (s) v.play().catch(() => {}); } };
  const tick = () => { say.textContent = c.state === "ringing" ? "Ringing…" : c.state === "joining" ? "Connecting…" : c.state === "again" ? "Reconnecting…" : clock(Math.floor((Date.now() - c.since) / 1000)) + (c.them.mic ? "" : " · muted") + (c.them.screen ? " · sharing their screen" : ""); }, t = setInterval(tick, 1000);
  const leave = e => { e.preventDefault(); }, gone = () => c.hang(c.state === "ringing" ? "missed" : "ended"); addEventListener("beforeunload", leave); addEventListener("pagehide", gone);
  c.on(() => {
    if (c.state !== "ringing" && rang) { rang = false; sound(); }
    if (c.state === "ended") { clearInterval(t); sound(); removeEventListener("beforeunload", leave); removeEventListener("pagehide", gone); el.remove(); document.body.classList.remove("in-call"); if (call === c) call = null; if (WHY[c.why] && !(c.why === "declined" && !c.out) && c.why !== "merged") x.toast(c.why === "missed" && c.quit ? "Call cancelled." : WHY[c.why], c.why === "failed" || c.why === "lost"); if (c.out && c.why !== "merged") x.record(c.other, c).catch(e => console.warn("call record:", e)); return; }
    put(them, c.remote); put(scr, c.remoteScreen); put(mine, c.local); el.classList.toggle("them-on", c.them.cam || c.them.screen); el.classList.toggle("them-screen", c.them.screen); el.classList.toggle("me-on", !!c.local); mine.classList.toggle("mirror", c.cam && !c.screen && !c.back);
    const set = (k, on, label) => { const n = q(`[data-${k}]`); if (n) { n.classList.toggle("on", on); n.setAttribute("aria-pressed", on); n.setAttribute("aria-label", label); n.title = label; } }; set("mic", !c.mic, c.mic ? "Mute" : "Unmute"); set("cam", c.cam, c.cam ? "Turn camera off" : "Turn camera on"); set("share", c.screen, c.screen ? "Stop sharing" : "Share your screen"); q("[data-flip]").hidden = !(c.cam && touch); tick();
  });
  if (video) c.setCam(true).catch(e => x.toast(mediaError(e, "camera"), true));
}
export const onCall = () => !!(call || busy);
