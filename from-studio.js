/* Songs to and from Song Pool Studio. The two sites talk window to window on this device: each names exactly who it's talking
   to and ignores everyone else. Nothing passes through a server, and Studio never sees who's signed in here. */
import { keyOf, bpmText } from "./song-ears.js";
const STUDIO = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "http://localhost:5181" : "https://studio.mdnightmusic.workers.dev", line = (v, most) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, most);
let song = null, draw = null, asked = false, home = null;
/* ---- a song on its way here ---- */
function ask() { if (asked || !window.opener) return; asked = true; home = window.opener;
  addEventListener("message", e => { const d = e.data; if (e.origin !== STUDIO || e.source !== home || !d || d.studio !== 1 || d.t !== "song" || !(d.file instanceof Blob) || d.file.size < 1000 || d.file.type !== "audio/mpeg") return; if (song && song.sent) return; song = { file: d.file, name: line(d.name, 120) || "New song", bpm: bpmText(d.bpm), k: keyOf(d.key), secs: d.secs > 0 && d.secs < 36000 ? +d.secs : 0 }; if (draw) draw(); });
  try { home.postMessage({ songpool: 1, t: "ready" }, STUDIO); } catch (_) {} }
export function open(view, x) {
  let busy = false; ask(); const waitedFrom = Date.now(); draw = () => { if (!view.isConnected) return;
    if (!song) { view.innerHTML = `<div class="fs"><h1>From Studio</h1><p class="sub">${window.opener && Date.now() - waitedFrom < 9000 ? "Waiting for your song…" : `Nothing's on its way here. In Studio, press Export, then Song Pool.`}</p>${window.opener && Date.now() - waitedFrom < 9000 ? "" : `<button type="button" class="hot" id="fsOpen">Open Studio</button>`}</div>`; const o = view.querySelector("#fsOpen"); if (o) o.onclick = () => window.open(STUDIO + "/", "_blank", "noopener"); return; }
    if (busy) return; const typing = document.activeElement && document.activeElement.id === "fsName" ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null; const list = x.projects(); const facts = [song.bpm && song.bpm + " BPM", song.k, song.secs && x.clock(song.secs)].filter(Boolean).join(" · ");
    view.innerHTML = `<div class="fs"><h1>From Studio</h1><p class="sub">Pick a project. If it already has a song with this name, this becomes the newest version.</p>
      <div class="fs-song"><button type="button" class="fs-play" aria-label="Play">${x.play}</button><div><input id="fsName" maxlength="120" value="${x.esc(song.name)}" aria-label="Song name" autocomplete="off"><small>${x.esc(facts)}</small></div></div>
      <div class="fs-list">${list.map(p => `<div class="fs-pick">${p.cover ? `<img src="${x.esc(p.cover)}" alt="" referrerpolicy="no-referrer">` : `<span class="fs-art">♪</span>`}<span class="fs-what"><b>${x.esc(p.name)}</b><small>${x.esc(p.note)}</small></span><button type="button" class="small" data-to="${x.esc(p.id)}" aria-label="Add to ${x.esc(p.name)}">Add</button></div>`).join("")}<div class="fs-pick"><span class="fs-art">+</span><span class="fs-what"><b>New project</b><small>Named after the song</small></span><button type="button" class="small" data-to="new" aria-label="Add to a new project">Add</button></div></div></div>`;
    const name = view.querySelector("#fsName"); if (typing) { name.focus({ preventScroll: true }); name.setSelectionRange(...typing); } name.oninput = () => { song.name = line(name.value, 120); };
    const pl = view.querySelector(".fs-play"), a = song.audio ||= new Audio(URL.createObjectURL(song.file)), face = () => { pl.innerHTML = a.paused ? x.play : x.pause; pl.setAttribute("aria-label", a.paused ? "Play" : "Pause"); }; a.onplay = a.onpause = a.onended = face; face(); pl.onclick = () => { if (a.paused) { x.hush(); a.play().catch(() => {}); } else a.pause(); };
    view.querySelectorAll("[data-to]").forEach(b => { b.onclick = () => { if (busy) return; busy = true; a.pause(); x.run(b, async () => { b.textContent = "Adding…"; try { const title = song.name || "New song", to = await x.put(b.dataset.to, Object.assign(new File([song.file], title.replace(/[\\/:*?"<>|]+/g, " ").trim() + ".mp3", { type: "audio/mpeg" }), { made: "studio" }), title, { bpm: song.bpm, k: song.k }); song.sent = true; URL.revokeObjectURL(a.src); try { home.postMessage({ songpool: 1, t: "added", where: to.name }, STUDIO); } catch (_) {} song = null; draw = null; location.hash = "#/p/" + to.id; } finally { busy = false; } }); }; });
  }; draw(); if (!song) setTimeout(() => { if (draw && !song) draw(); }, 9100);
  return () => { if (song && song.audio) song.audio.pause(); draw = null; };
}
/* the list of projects changed */
export const repaint = () => { if (draw && song) draw(); };
/* ---- a song on its way to Studio ---- */
export function toStudio(d, x) {
  const w = window.open(STUDIO + "/#from-songpool", "_blank"); if (!w) return Promise.reject(new Error("Your browser stopped Studio from opening. Allow pop-ups for Song Pool and try again."));
  const files = fetch(d.src, { cache: "no-store" }).then(r => { if (!r.ok) throw new Error("no"); return r.blob(); }), k = /^([A-G]#?) (min|maj)$/.exec(keyOf(d.k) || ""), names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  files.catch(() => {}); /* said once Studio asks */
  return new Promise((ok, no) => { let heard = false; const say = m => { try { w.postMessage({ songpool: 1, ...m }, STUDIO); } catch (_) {} }, end = f => { clearTimeout(t); removeEventListener("message", hear); f(); }, t = setTimeout(() => end(() => no(new Error("Studio didn't answer. Try again."))), 90000), hear = e => { if (e.origin !== STUDIO || e.source !== w || !e.data || e.data.studio !== 1 || e.data.t !== "ready" || heard) return; heard = true; say({ t: "wait" }); files.then(b => { say({ t: "songs", name: line(d.title, 80), bpm: +bpmText(d.bpm) || 0, key: k ? { root: names.indexOf(k[1]), minor: k[2] === "min" } : null, files: [{ name: line(d.title, 90) + ".mp3", blob: b }] }); end(ok); }, () => { say({ t: "none" }); end(() => no(new Error("That song couldn't be fetched. Try again."))); }); }; addEventListener("message", hear); });
}
