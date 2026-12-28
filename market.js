/* The Market: beats, acapellas, loops, drum kits and presets members give each other.
     market/{id}            what's listed. The id counts down in time, so asking for the first ones gives the newest.
     users/{me}/got/{id}    what I have, with the terms as they were that day
     files                  market/{seller}/{id}/preview, cover and full. The full one only opens for people who have it (storage.rules).
   app.js hands in what this needs (`x`). */
import { picker, cut, MOST as MOSTHEARD, WORTH } from "./market-part.js";
const KINDS = [["beat", "Beat", "Beats"], ["acapella", "Acapella", "Acapellas"], ["loop", "Loop", "Loops"], ["kit", "Drum kit", "Drum kits"], ["preset", "Preset", "Presets"]];
const GENRES = ["Hip hop", "Trap", "Drill", "R&B", "Pop", "Afrobeats", "Dancehall", "Reggaeton", "House", "Drum and bass", "Electronic", "Lo-fi", "Rock", "Soul", "Other"];
const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"], KEYS = NOTES.flatMap(n => [n + " maj", n + " min"]);
const TYPES = { mp3: "audio/mpeg", wav: "audio/wav", zip: "application/zip" }, MOST = 100 * 1024 * 1024, PAGE = 40;
const oneOf = k => (KINDS.find(x => x[0] === k) || KINDS[0])[1], endOf = n => (/\.([a-z0-9]+)$/i.exec(String(n || "")) || ["", ""])[1].toLowerCase();
export const freshId = (now = Date.now()) => String(9999999999999 - now).padStart(13, "0") + "-" + Array.from(crypto.getRandomValues(new Uint8Array(8)), b => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
export const tagsOf = s => [...new Set(String(s || "").toLowerCase().split(/[,#]+/).map(t => t.replace(/\s+/g, " ").trim().slice(0, 22)).filter(Boolean))].slice(0, 8);
/* What it says about itself, in the words people search with */
export const fits = (m, v, name) => { const n = +m.bpm || 0, w = String(v.find || "").toLowerCase().split(/\s+/).filter(Boolean), all = [m.title, name, m.genre, m.key, oneOf(m.kind), n ? n + " bpm" : "", ...(m.tags || [])].join(" ").toLowerCase(); return w.every(t => all.includes(t)) && (!v.lo || (n && n >= v.lo)) && (!v.hi || (n && n <= v.hi)); };
/* The terms, in plain words */
export const terms = (g, name) => [g.use === "nonprofit" ? "Use it in anything that doesn't make money." : "Use it in your own music, including songs that make money.", g.credit ? `Credit ${name} wherever you release it.` : "You don't have to credit anyone.", "Don't sell or share the file by itself.", g.samples ? `It has sounds from somewhere else in it: ${g.samples}` : ""].filter(Boolean);

export function setup(x) {
  const { esc, ico, db } = x, col = x.collection(db, "market"), at = id => x.doc(db, "market", id), gotAt = id => x.doc(db, "users", x.me, "got", id), folder = (by, id) => `market/${by}/${id}/`, fullPath = (m, id) => folder(m.by, id) + "full/" + m.file.name;
  let people = {}, mine = null, given = null; const known = new Map(), v = { kind: "", genre: "", key: "", find: "", lo: 0, hi: 0, list: [], last: null, end: false, busy: false, turn: 0, more: false };
  const name = em => x.nameOf(em, people), who = em => `<a href="${esc(x.profileHref(em))}">${esc(name(em))}</a>`, row = d => { const m = { id: d.id, ...d.data() }; known.set(m.id, m); return m; };
  const folk = () => x.profiles().then(m => { people = m; }).catch(() => {});
  /* What I have. Asked for once, then kept up to date from here */
  const have = async () => { if (!mine) { const s = await x.getDocs(x.collection(db, "users", x.me, "got")); mine = new Map(s.docs.map(d => [d.id, { id: d.id, ...d.data() }])); } return mine; };
  const facts = m => [oneOf(m.kind), m.bpm ? m.bpm + " BPM" : "", m.key].filter(Boolean).join(" · "), picture = m => { const u = x.safeUrl(m.coverURL || ""); return u ? `<img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="mk-none" aria-hidden="true">${ico(m.kind === "kit" ? "grid" : "tag")}</span>`; };
  const play = m => { const u = x.safeUrl(m.previewURL || ""); return u ? `<button type="button" class="sp-minibtn mk-play" data-mkplay="${esc(u)}" aria-label="Play a preview of ${esc(m.title)}">${x.playIcon}</button>` : ""; };
  /* A preview plays in its own button, never in the player: { au, src, raf } */
  let on = null; const btns = src => [...document.querySelectorAll("[data-mkplay]")].filter(b => b.dataset.mkplay === src);
  const say = (src, t, d) => btns(src).forEach(b => { const go = t !== null, w = b.parentNode.querySelector(".mk-time"); if (b.classList.contains("playing") !== go) { b.classList.toggle("playing", go); b.innerHTML = go ? x.pauseIcon : x.playIcon; } b.style.setProperty("--at", go && d ? t / d : 0); if (w) w.textContent = go ? `${x.clock(t)} / ${x.clock(d || 0)}` : "Preview"; });
  function quiet() { if (!on) return; const o = on; on = null; cancelAnimationFrame(o.raf); o.au.pause(); o.au.removeAttribute("src"); say(o.src, null); }
  function hearIt(src) { const same = on && on.src === src; quiet(); if (same) return; x.hush(); const au = new Audio(src), me = on = { au, src, raf: 0 }; au.volume = x.volume(); const bad = e => { if (on !== me || (e && e.name === "AbortError")) return; quiet(); x.toast("That preview couldn't be played. Try again.", true); }; au.onerror = () => bad(); au.onended = () => { if (on === me) quiet(); };
    const tick = () => { if (on !== me) return; if (!btns(src).length) return quiet(); say(src, au.currentTime, isFinite(au.duration) ? au.duration : 0); me.raf = requestAnimationFrame(tick); }; tick(); au.play().catch(bad); }
  document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("[data-mkplay]"); if (b) { e.preventDefault(); e.stopImmediatePropagation(); hearIt(b.dataset.mkplay); } }, true);
  document.addEventListener("play", e => { if (!e.target.muted) quiet(); }, true); /* anything else starting takes over */
  const tile = m => `<div class="mk-tile" data-key="${esc(m.id)}"><div class="mk-cover"><a href="#/market/${esc(m.id)}" tabindex="-1" aria-hidden="true">${picture(m)}</a>${play(m)}</div><a class="mk-name" href="#/market/${esc(m.id)}"><b>${esc(m.title)}</b></a><small class="mk-whose">${who(m.by)}<i>Free</i></small><small class="mk-what">${esc(facts(m)).replace(/ · /g, " · <wbr>").replace(/(\d) BPM/, "$1&nbsp;BPM").replace(/([A-G]#?) (maj|min)/, "$1&nbsp;$2")}</small></div>`;
  const loading = '<div class="empty">Loading…</div>', oops = (box, e, again) => { console.warn("market:", e); box.innerHTML = `<div class="empty">${esc(x.errText(e))}<br><button type="button" class="small" data-again>Try again</button></div>`; box.querySelector("[data-again]").onclick = again; };
  const pick = (label, id, list, now, any) => `<label class="mk-pick"><span>${label}</span><select id="${id}"><option value="">${any}</option>${list.map(g => `<option${g === now ? " selected" : ""}>${esc(g)}</option>`).join("")}</select></label>`;

  /* ---- looking round ---- */
  async function fetchSome(fresh) {
    const turn = fresh ? ++v.turn : v.turn; if (fresh) Object.assign(v, { list: [], last: null, end: false }); else if (v.busy || v.end) return; v.busy = true;
    try {
      const want = ["kind", "genre", "key"].filter(k => v[k]).map(k => x.where(k, "==", v[k])); let had = seen().length;
      for (let i = 0; i < 6 && !v.end; i++) { /* words and tempo are looked for here, so a narrow search may need a few helpings */
        const s = await x.getDocs(x.query(col, x.where("status", "==", "up"), ...want, ...(v.last ? [x.startAfter(v.last)] : []), x.limit(PAGE))); if (turn !== v.turn) return;
        v.last = s.docs.at(-1) || v.last; v.end = s.docs.length < PAGE; const old = new Set(v.list.map(m => m.id)); v.list.push(...s.docs.map(row).filter(m => !old.has(m.id))); if (seen().length - had >= 12) break;
      }
    } finally { if (turn === v.turn) v.busy = false; }
  }
  const seen = () => v.list.filter(m => !x.blocked(m.by) && fits(m, v, name(m.by)));
  function browse(box) {
    const narrowed = () => !!(v.genre || v.key || v.lo || v.hi);
    box.innerHTML = `<div class="mk"><div class="lib-top"><h1>Market</h1><div class="mk-do"><a class="button" href="#/market/mine"><button type="button" tabindex="-1">My stuff</button></a><a class="button" href="#/market/new"><button type="button" class="hot" tabindex="-1">Give something away</button></a></div></div>
      <div class="mk-kinds" role="group" aria-label="What are you after?">${[["", "", "All"], ...KINDS].map(([k, , t]) => `<button type="button" data-kind="${k}" aria-pressed="${v.kind === k}">${t}</button>`).join("")}</div>
      <div class="mk-bar"><input type="search" id="mkFind" placeholder="Search the Market" aria-label="Search the Market" value="${esc(v.find)}" autocomplete="off"><button type="button" id="mkMore" aria-expanded="${v.more}" aria-controls="mkTools">Filters</button></div>
      <div class="mk-tools" id="mkTools"${v.more ? "" : " hidden"}>${pick("Genre", "mkGenre", GENRES, v.genre, "Any")}${pick("Key", "mkKey", KEYS, v.key, "Any")}<label class="mk-pick"><span>BPM</span><span class="mk-two"><input id="mkLo" inputmode="numeric" maxlength="3" placeholder="From" aria-label="BPM from" value="${v.lo || ""}"><input id="mkHi" inputmode="numeric" maxlength="3" placeholder="To" aria-label="BPM to" value="${v.hi || ""}"></span></label><button type="button" class="link" id="mkClear">Clear</button></div>
      <div class="mk-grid"></div><div class="mk-end"></div></div>`;
    const $ = s => box.querySelector(s), grid = $(".mk-grid"), end = $(".mk-end");
    const paint = () => { if (!box.isConnected) return; const l = seen(); x.repaint(grid, l.map(tile).join("")); x.wire(grid); $("#mkMore").classList.toggle("on", narrowed()); $("#mkClear").hidden = !narrowed();
      const asked = v.kind || v.find || narrowed(); x.repaint(end, v.busy ? (l.length ? "" : loading) : !l.length ? `<div class="empty">${asked ? "Nothing matches that yet." : "Nothing here yet. Be the first to put something up."}</div>` : v.end ? "" : `<button type="button" class="small" id="mkNext">Show more</button>`); const n = $("#mkNext"); if (n) n.onclick = () => go(false); };
    const go = async fresh => { try { const p = fetchSome(fresh); paint(); await p; paint(); } catch (e) { v.busy = false; if (box.isConnected) oops(end, e, () => go(fresh)); } };
    let t = 0; const later = () => { clearTimeout(t); paint(); t = setTimeout(() => { if (!v.end && seen().length < 12) go(false); }, 250); };
    box.querySelectorAll("[data-kind]").forEach(b => { b.onclick = () => { if (v.kind === b.dataset.kind) return; v.kind = b.dataset.kind; box.querySelectorAll("[data-kind]").forEach(o => o.setAttribute("aria-pressed", o === b)); go(true); }; });
    $("#mkFind").oninput = e => { v.find = e.target.value; later(); }; $("#mkMore").onclick = () => { v.more = !v.more; $("#mkTools").hidden = !v.more; $("#mkMore").setAttribute("aria-expanded", v.more); };
    $("#mkGenre").onchange = e => { v.genre = e.target.value; go(true); }; $("#mkKey").onchange = e => { v.key = e.target.value; go(true); }; for (const [id, k] of [["#mkLo", "lo"], ["#mkHi", "hi"]]) $(id).oninput = e => { e.target.value = e.target.value.replace(/\D/g, ""); v[k] = +e.target.value || 0; later(); };
    $("#mkClear").onclick = () => { Object.assign(v, { genre: "", key: "", lo: 0, hi: 0 }); for (const id of ["#mkGenre", "#mkKey", "#mkLo", "#mkHi"]) $(id).value = ""; go(true); };
    go(true); folk().then(paint); return () => clearTimeout(t);
  }

  /* ---- one listing ---- */
  function one(box, id) {
    let m = null, has = null, gone = false;
    const paint = () => {
      if (!box.isConnected || !m) return; const own = m.by === x.me, nm = name(m.by), g = has || m, size = x.size(m.file.size), sort = endOf(m.file.name).toUpperCase();
      box.innerHTML = `<div class="mk mk-one"><a class="mk-back" href="#/market">${ico("back")}Market</a>${m.status === "up" ? "" : `<p class="mk-off">${m.status === "down" ? "Song Pool took this down." : own ? "This is off the Market. Only you can see it." : "This is off the Market now. You can still download your copy."}</p>`}
        <div class="mk-head"><div class="mk-cover">${picture(m)}</div><div class="mk-info"><h1>${esc(m.title)}</h1><p class="mk-by">${who(m.by)}</p><p class="mk-line">${esc([facts(m), m.genre, m.secs ? x.clock(m.secs) : ""].filter(Boolean).join(" · "))}</p>
          <div class="mk-acts">${m.previewURL ? `<span class="mk-hear">${play(m)}<span class="mk-time">Preview</span></span>` : ""}${own ? `<a class="button" href="#/market/${esc(id)}/edit"><button type="button" tabindex="-1">Edit</button></a><button type="button" data-get>Download</button>${x.moreMenu("More", `${m.status === "down" ? "" : `<button type="button" data-flip>${m.status === "up" ? "Take off the Market" : "Put back up"}</button>`}<button type="button" class="danger" data-bin>Delete</button>`)}` : `<button type="button" class="hot" data-get${m.status === "up" || has ? "" : " disabled"}>${has ? "Download again" : "Get it free"}</button>`}${own ? "" : x.moreMenu("More", `<button type="button" class="danger" data-mkreport>Report</button>`)}</div>
          <p class="note mk-note">${esc([sort, size, m.got ? `${m.got} ${m.got === 1 ? "person has" : "people have"} it` : ""].filter(Boolean).join(" · "))}</p></div></div>
        ${m.about ? `<p class="mk-about">${esc(m.about)}</p>` : ""}${(m.tags || []).length ? `<p class="mk-tags">${m.tags.map(t => `<button type="button" data-tag="${esc(t)}">${esc(t)}</button>`).join("")}</p>` : ""}
        <section class="mk-terms"><h2>What you can do with it</h2><ul>${terms(g, nm).map(t => `<li>${esc(t)}</li>`).join("")}</ul></section>${x.admin && !own && m.status !== "off" ? `<p><button type="button" class="small danger" data-mkdown>${m.status === "down" ? "Put it back up" : "Take it down"}</button></p>` : ""}</div>`;
      x.wire(box); const hear = box.querySelector(".mk-hear"); if (hear) hear.onclick = e => { if (!e.target.closest("button")) hear.querySelector("button").click(); };
      const b = box.querySelector("[data-get]"); b.onclick = () => x.run(b, async () => { if (!own && !has) { await take(m); m = { ...m, got: m.got + 1 }; has = (await have()).get(id); x.toast("It's yours. It's in My stuff too."); } await download(m, id, b); paint(); });
      box.querySelectorAll("[data-tag]").forEach(t => { t.onclick = () => { Object.assign(v, { find: t.dataset.tag, kind: "", genre: "", key: "", lo: 0, hi: 0 }); location.hash = "#/market"; }; });
      const fl = box.querySelector("[data-flip]"), bn = box.querySelector("[data-bin]"); if (fl) fl.onclick = () => x.run(fl, async () => { await flip(m); paint(); }); if (bn) bn.onclick = () => askBin(bn, m, () => { location.hash = "#/market/mine/listed"; });
      const r = box.querySelector("[data-mkreport]"); if (r) r.onclick = () => { r.closest("details").open = false; x.report({ kind: "listing", id, about: m.by, name: nm, text: m.title }); };
      const d = box.querySelector("[data-mkdown]"); if (d) d.onclick = () => { if (x.confirmClick(d)) x.run(d, async () => { const s = m.status === "down" ? "up" : "down"; await x.setStatus(id, s); m = { ...m, status: s }; paint(); }); };
    };
    const go = async () => { box.innerHTML = loading; try {
      const [d, h] = await Promise.all([x.getDoc(at(id)).catch(e => { if (e.code === "permission-denied") return null; throw e; }), have(), folk()]); if (gone) return; has = h.get(id) || null;
      m = d && d.exists() ? row(d) : has ? { ...has, status: "off", about: "", tags: [], got: 0, genre: "", secs: 0 } : null; if (m && !has && m.by !== x.me && (x.blocked(m.by) || m.status === "off")) m = null;
      if (!m) { box.innerHTML = `<div class="empty">That isn't on the Market any more.<br><a href="#/market">Back to the Market</a></div>`; return; } paint();
    } catch (e) { if (!gone) oops(box, e, go); } };
    go(); return () => { gone = true; };
  }
  /* Mine from now on: my own note and one more on its count, in the same write */
  async function take(m) {
    x.needNet(); const g = Object.fromEntries(["by", "title", "kind", "coverURL", "previewURL", "bpm", "key", "credit", "use", "samples", "file", "price"].map(k => [k, m[k]]));
    const b = x.writeBatch(db); b.set(gotAt(m.id), { ...g, at: x.serverTimestamp() }); b.update(at(m.id), { got: x.increment(1) });
    try { await b.commit(); } catch (e) { if (e.code === "permission-denied") throw new Error("That one can't be taken right now. Open it again to see why."); throw e; } (await have()).set(m.id, { id: m.id, ...g, at: Date.now() });
  }
  async function download(m, id, b) {
    x.needNet(); const was = b.textContent; b.textContent = "Downloading…"; try { const file = await x.getFile(fullPath(m, id)); await x.saveFile(file, String(m.title).replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 100) + "." + endOf(m.file.name)); }
    catch (e) { if (/object-not-found/.test(e.code || "")) throw new Error("Its owner has deleted this file."); if (/unauthorized/.test(e.code || "")) throw new Error("This file can't be opened from this account."); throw e; } finally { b.textContent = was; }
  }

  /* ---- my stuff ---- */
  function myStuff(box, tab) {
    let up = null, gone = false; const show = () => {
      if (gone || !box.isConnected) return; const l = tab === "listed" ? up : [...mine.values()].sort((a, b) => x.ms(b.at) - x.ms(a.at));
      const line = m => `<div class="lib-row mk-row" data-key="${esc(m.id)}"><span class="mk-small">${picture(m)}${play(m)}</span><a class="lib-what" href="#/market/${esc(m.id)}"><b>${esc(m.title)}</b><small>${esc(tab === "listed" ? [m.status === "up" ? `${m.got} ${m.got === 1 ? "person has" : "people have"} it` : m.status === "down" ? "Taken down by Song Pool" : "Off the Market", facts(m)].join(" · ") : `${name(m.by)} · ${facts(m)}`)}</small></a>${tab === "listed" ? x.moreMenu("More", `<a href="#/market/${esc(m.id)}/edit">Edit</a>${m.status === "down" ? "" : `<button type="button" data-flip="${esc(m.id)}">${m.status === "up" ? "Take off the Market" : "Put back up"}</button>`}<button type="button" class="danger" data-bin="${esc(m.id)}">Delete</button>`) : `<button type="button" class="small" data-dl="${esc(m.id)}">Download</button>`}</div>`;
      box.querySelector(".mk-rows").innerHTML = l.map(line).join("") || `<div class="empty">${tab === "listed" ? "You haven't put anything up yet." : "Nothing yet. What you get from the Market is kept here."}</div>`; x.wire(box);
      box.querySelectorAll("[data-dl]").forEach(b => { b.onclick = () => x.run(b, () => download(mine.get(b.dataset.dl), b.dataset.dl, b)); });
      box.querySelectorAll("[data-flip]").forEach(b => { b.onclick = () => x.run(b, async () => { await flip(up.find(o => o.id === b.dataset.flip)); show(); }); });
      box.querySelectorAll("[data-bin]").forEach(b => { b.onclick = () => { const m = up.find(o => o.id === b.dataset.bin); askBin(b, m, () => { up = up.filter(o => o !== m); show(); }); }; });
    };
    box.innerHTML = `<div class="mk mk-mine"><a class="mk-back" href="#/market">${ico("back")}Market</a><div class="lib-top"><h1>My stuff</h1><div class="mk-do"><a class="button" href="#/market/new"><button type="button" class="hot" tabindex="-1">Give something away</button></a></div></div><div class="mk-kinds"><a href="#/market/mine"${tab === "listed" ? "" : ' aria-current="page"'}>What I have</a><a href="#/market/mine/listed"${tab === "listed" ? ' aria-current="page"' : ""}>What I've put up</a></div><div class="mk-rows">${loading}</div></div>`;
    const go = async () => { try { await Promise.all([have(), folk(), tab === "listed" && x.getDocs(x.query(col, x.where("by", "==", x.me))).then(s => { up = s.docs.map(row); })]); show(); } catch (e) { if (!gone) oops(box.querySelector(".mk-rows"), e, go); } }; go(); return () => { gone = true; };
  }
  const flip = async m => { const s = m.status === "up" ? "off" : "up"; await x.updateDoc(at(m.id), { status: s, updatedAt: x.serverTimestamp() }); m.status = s; x.toast(s === "up" ? "Back on the Market." : "Off the Market. People who have it keep it."); };
  /* the first press asks, the second does it */
  const askBin = (b, m, then) => { if (x.confirmClick(b, m.got ? "They lose it too. Sure?" : "Sure?")) x.run(b, async () => { await bin(m); x.toast("Deleted."); then(); }); };
  /* The listing goes first, so nobody can take something whose file is on its way out */
  async function bin(m) { x.needNet(); await x.deleteDoc(at(m.id)); known.delete(m.id); await wipeFiles(m); }
  const wipeFiles = m => Promise.all([fullPath(m, m.id), ...[m.previewURL, m.coverURL, ...(m.kept || [])].map(x.pathOf)].filter(p => p && p.startsWith(folder(m.by, m.id))).map(p => x.remove(p).catch(e => console.warn("market file:", e.code || e))));

  /* ---- putting something up, and changing it ---- */
  /* The sound of a file. → { buf, file, secs } */
  async function openSound(file) { const C = window.OfflineAudioContext || window.webkitOfflineAudioContext, s = await new C(2, 1, 44100).decodeAudioData(await file.arrayBuffer()); return { buf: s, file, secs: s.duration }; }
  const shorter = s => new Promise((ok, no) => { const w = new Worker(new URL("./market-preview.js" + new URL(import.meta.url).search, import.meta.url), { type: "module" }), t = setTimeout(() => { w.terminate(); no(new Error("The preview took too long to make. Try again.")); }, 90000), end = f => { clearTimeout(t); w.terminate(); f(); }; w.onmessage = e => end(() => e.data.file ? ok(e.data.file) : no(new Error(e.data.bad))); w.onerror = e => end(() => no(new Error(e.message || "The preview couldn't be made."))); w.postMessage(s, s.ch.map(c => c.buffer)); });
  /* Type and size first, with words for what's wrong. A name's ending can lie, so its first bytes are looked at too */
  async function check(file, only) { const e = endOf(file.name), ok = only || Object.keys(TYPES); if (!ok.includes(e)) throw new Error(only ? "The preview has to be an MP3 or WAV." : "That has to be an MP3, WAV or ZIP. Put a kit or presets in a ZIP first."); if (!file.size) throw new Error("That file is empty."); if (file.size > MOST) throw new Error(`That's ${x.size(file.size)}. The most is ${x.size(MOST)}.`);
    const h = new Uint8Array(await file.slice(0, 12).arrayBuffer()), s = String.fromCharCode(...h), real = e === "zip" ? s.startsWith("PK") : e === "wav" ? /^(RIFF|RF64)/.test(s) && s.slice(8, 12) === "WAVE" : s.startsWith("ID3") || (h[0] === 255 && (h[1] & 224) === 224); if (!real) throw new Error(`That doesn't look like a real ${e.toUpperCase()} file.`); return e; }
  function form(box, id) {
    let file = null, sound = null, demo = null, picks = null, art = null, m = null, gone = false, turn = 0, touched = new Set(); const start = given; if (!id) given = null;
    const draw = () => {
      const o = m || { kind: "beat", credit: true, use: "any", tags: [] }, src = x.safeUrl(o.coverURL || "");
      box.innerHTML = `<div class="mk mk-form"><a class="mk-back" href="${id ? "#/market/" + esc(id) : "#/market"}">${ico("back")}${id ? "Back" : "Market"}</a><h1>${id ? "Edit" : "Give something away"}</h1>
        <form novalidate>${id ? "" : `<label class="mk-drop" id="mkDrop"><input type="file" id="mkFile" accept=".mp3,.wav,.zip,audio/mpeg,audio/wav,application/zip"><b>Choose a file</b><span>MP3, WAV or ZIP, up to 100 MB</span></label>`}
        <div class="mk-rest"${id ? "" : " hidden"}>
          <div class="mk-top"><label class="mk-art" title="Add a cover"><input type="file" id="mkArt" accept="image/*" aria-label="Cover"><span>${src ? `<img src="${esc(src)}" alt="">` : `${ico("plus")}<em>Cover</em>`}</span></label><div><label>Name<input id="mkTitle" maxlength="120" value="${esc(o.title || "")}" autocomplete="off"></label>
            <fieldset><legend>What is it?</legend><div class="mk-kinds">${KINDS.map(([k, t]) => `<label><input type="radio" name="mkKind" value="${k}"${o.kind === k ? " checked" : ""}${id ? " disabled" : ""}><span>${t}</span></label>`).join("")}</div></fieldset></div></div>
          <div class="mk-three">${pick("Genre", "mkGenre", GENRES, o.genre, "None")}<label class="mk-pick"><span>BPM</span><input id="mkBpm" inputmode="numeric" maxlength="3" value="${o.bpm || ""}"></label>${pick("Key", "mkKey", KEYS, o.key, "None")}</div><p class="note" id="mkEars" role="status" hidden></p>
          <label class="mk-demo"${id && endOf(o.file.name) === "zip" ? "" : " hidden"}>${id && o.previewURL ? "Change what people hear it by" : "Something to hear it by (optional)"}<input type="file" id="mkDemo" accept=".mp3,.wav,audio/mpeg,audio/wav"></label>
          <fieldset class="mk-part"${id && endOf(o.file.name) !== "zip" && !(o.secs && o.secs <= WORTH) ? "" : " hidden"}><legend>What people hear in the preview</legend><div id="mkPart">${id ? `<div class="mk-now"><span>${o.len ? `${x.clock(o.from || 0)} to ${x.clock((o.from || 0) + o.len)}` : "An older preview"}</span><button type="button" class="small" id="mkRepick">Pick another part</button></div>` : ""}</div></fieldset>
          <label>About it (optional)<textarea id="mkAbout" maxlength="1000" rows="3">${esc(o.about || "")}</textarea></label><label>Tags (optional)<input id="mkTags" maxlength="200" placeholder="dark, 808, guitar" value="${esc((o.tags || []).join(", "))}" autocomplete="off" autocapitalize="none"></label>
          <fieldset><legend>What can people do with it?</legend><div class="mk-pair"><label><input type="radio" name="mkUse" value="any"${o.use === "any" ? " checked" : ""}><span>Anything, including songs that make money</span></label><label><input type="radio" name="mkUse" value="nonprofit"${o.use === "nonprofit" ? " checked" : ""}><span>Only things that don't make money</span></label></div><label class="mk-tick"><input type="checkbox" id="mkCredit"${o.credit ? " checked" : ""}><span>They have to credit me</span></label></fieldset>
          <fieldset><legend>Any sounds in it from somewhere else?</legend><label class="mk-tick"><input type="checkbox" id="mkSampled"${o.samples ? " checked" : ""}><span>Yes, it has samples or loops I didn't make</span></label><input id="mkSamples" maxlength="300" placeholder="Where they're from" aria-label="Where the samples are from" value="${esc(o.samples || "")}"${o.samples ? "" : " hidden"}></fieldset>
          ${id ? "" : `<label class="mk-tick mk-sure"><input type="checkbox" id="mkSure"><span>I made this, or I'm allowed to give it away</span></label>`}
          <p class="msg" role="alert"></p><button class="hot big">${id ? "Save" : "Put it on the Market"}</button><p class="note">${id ? "People who already have it keep the terms they got it with." : "Everyone hears a shorter, lighter preview. Only people who get it can open the file itself."}</p>${id ? `<div class="mk-bin"><button type="button" class="danger" id="mkBin">Delete it</button><p class="note">${o.got ? `${o.got === 1 ? "One person has" : o.got + " people have"} it, and they'd lose it too. To only hide it, take it off the Market instead.` : "This can't be undone."}</p></div>` : ""}</div></form></div>`;
      wireForm();
    };
    const $ = s => box.querySelector(s), say = t => { const p = $(".msg"); p.textContent = t || ""; p.className = "msg" + (t ? " bad" : ""); if (t) p.scrollIntoView({ block: "nearest" }); };
    const kindNow = () => ($("[name=mkKind]:checked") || {}).value || "beat";
    async function chose(f, extra = {}) {
      const e = await check(f), mineNow = ++turn; file = f; sound = null; demo = null; noPart(); const audio = e !== "zip"; $("#mkDrop b").textContent = f.name; $("#mkDrop span").textContent = `${x.size(f.size)} · Press to change`; $("#mkDrop").classList.add("has"); $(".mk-rest").hidden = false; $(".mk-demo").hidden = audio; $("#mkDemo").value = "";
      if (!touched.has("title")) $("#mkTitle").value = (extra.title || f.name.replace(/\.[a-z0-9]+$/i, "").replace(/_+/g, " ").replace(/[\s([-]*\b\d{2,3}(\.\d+)?\s?bpm\b[\s)\]]*/i, " ").replace(/[\s([-]+[A-G][#b♯♭]?\s?(m|min|maj|minor|major)[)\]]?\s*$/, "")).trim().slice(0, 120); if (!touched.has("kind")) $(`[name=mkKind][value=${audio ? "beat" : "kit"}]`).checked = true;
      if (!audio) return; const ears = $("#mkEars"); ears.hidden = false; ears.textContent = "Listening for the tempo and key…";
      try { sound = await openSound(f); } catch (_) { if (mineNow !== turn) return; file = null; $(".mk-rest").hidden = true; $("#mkDrop").classList.remove("has"); $("#mkDrop b").textContent = "Choose a file"; throw new Error("That sound file couldn't be opened. Try exporting it again."); }
      if (mineNow !== turn || gone) return; showPart(sound);
      const h = extra.bpm || extra.k ? extra : await x.hear(f, sound.secs).catch(() => ({})); if (mineNow !== turn || gone || !box.isConnected) return;
      const said = []; if (h.bpm && !touched.has("bpm") && !$("#mkBpm").value) { $("#mkBpm").value = Math.round(h.bpm); said.push(Math.round(h.bpm) + " BPM"); } if (KEYS.includes(h.k) && !touched.has("key") && !$("#mkKey").value) { $("#mkKey").value = h.k; said.push(h.k); } ears.hidden = !said.length; ears.textContent = said.length ? `Sounds like ${said.join(", ")}. Change it if that's wrong.` : "";
    }
    const noPart = () => { if (picks) picks.stop(); picks = null; $("#mkPart").innerHTML = ""; $(".mk-part").hidden = true; }, showPart = (s, from, len) => { noPart(); if (s.secs <= WORTH) return; $(".mk-part").hidden = false; picks = picker($("#mkPart"), { buf: s.buf, file: s.file, from, len, hush: () => document.querySelectorAll("audio").forEach(a => a.pause()) }); };
    function wireForm() {
      const rp = $("#mkRepick"); if (rp) { rp.onclick = () => x.run(rp, async () => { rp.textContent = "Opening it…"; try { x.needNet(); const s = await openSound(await x.getFile(fullPath(m, id))); if (gone) return; sound = s; showPart(s, m.len ? m.from || 0 : undefined, m.len || undefined); if (!picks) x.toast("It's short, so people hear all of it."); } catch (e) { rp.textContent = "Pick another part"; throw e; } }); /* previews from before 34.12 came out silent: a new one is made on saving */ if (!m.len) rp.click(); }
      const bn = $("#mkBin"); if (bn) bn.onclick = () => askBin(bn, m, () => { location.hash = "#/market/mine/listed"; });
      const trying = async (f, extra) => { say(""); try { await chose(f, extra); } catch (e) { x.toast(e.message, true); } };
      const dr = $("#mkDrop"); if (dr) { $("#mkFile").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) trying(f); }; dr.ondragover = e => { e.preventDefault(); dr.classList.add("over"); }; dr.ondragleave = () => dr.classList.remove("over"); dr.ondrop = e => { e.preventDefault(); dr.classList.remove("over"); const f = e.dataTransfer.files[0]; if (f) trying(f); }; }
      $("#mkArt").onchange = async e => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; try { art = await x.prepareCover(f); const u = URL.createObjectURL(art.blob); $(".mk-art span").innerHTML = `<img src="${u}" alt="">`; } catch (er) { x.toast(er.message, true); } };
      const dm = $("#mkDemo"); if (dm) dm.onchange = async e => { const f = e.target.files[0]; demo = null; noPart(); if (!f) return; try { await check(f, ["mp3", "wav"]); demo = await openSound(f); if (!gone) showPart(demo); } catch (er) { e.target.value = ""; x.toast(er.message, true); } };
      $("#mkTitle").oninput = () => touched.add("title"); $("#mkBpm").oninput = e => { touched.add("bpm"); e.target.value = e.target.value.replace(/\D/g, ""); }; $("#mkKey").onchange = () => touched.add("key"); box.querySelectorAll("[name=mkKind]").forEach(r => { r.onchange = () => touched.add("kind"); });
      $("#mkSampled").onchange = e => { $("#mkSamples").hidden = !e.target.checked; if (e.target.checked) $("#mkSamples").focus(); };
      $("form").onsubmit = ev => { ev.preventDefault(); const b = $("button.big"); if (b.disabled) return; say(""); const bad = wrong(); if (bad) return say(bad); x.run(b, () => save(b).catch(e => { console.error(e); say(x.errText(e)); })); };
    }
    const wrong = () => { const n = +$("#mkBpm").value; if (!id && !file) return "Choose a file first."; if (!id && endOf(file.name) !== "zip" && !sound) return "Still opening your file. Give it a second."; if (!$("#mkTitle").value.trim()) return "Give it a name."; if ($("#mkBpm").value && !(n >= 30 && n <= 300)) return "BPM goes from 30 to 300."; if ($("#mkSampled").checked && !$("#mkSamples").value.trim()) return "Say where the other sounds are from."; if (!id && !$("#mkSure").checked) return "Tick that it's yours to give away."; return ""; };
    async function save(b) {
      x.needNet(); const lid = id || freshId(), dir = folder(x.me, lid), put = [], up = async (p, blob, type) => { put.push(p); return x.upload(p, blob, type); }, word = b.textContent;
      const o = { title: $("#mkTitle").value.trim(), about: $("#mkAbout").value.trim(), genre: $("#mkGenre").value, key: $("#mkKey").value, bpm: +$("#mkBpm").value || 0, tags: tagsOf($("#mkTags").value), credit: $("#mkCredit").checked, use: $("[name=mkUse]:checked").value, samples: $("#mkSampled").checked ? $("#mkSamples").value.trim() : "", updatedAt: x.serverTimestamp() }, hear = async () => { const s = sound || demo; if (!s) return; if (picks) picks.stop(); const p = picks ? picks.value() : { from: 0, len: Math.min(MOSTHEARD, Math.round(s.secs * 100) / 100) }, word = b.textContent; b.textContent = "Making the preview…"; const f = await shorter(cut(s.buf, p.from, p.len)); b.textContent = word; Object.assign(o, p); return f; }, send = async f => { o.previewURL = await up(dir + "preview/" + x.uid() + ".mp3", f, "audio/mpeg"); }, old = [];
      try {
        if (!id) { const kind = kindNow(), e = endOf(file.name), fn = x.safeName(file.name).replace(/^\.+/, "") || "file." + e, pre = await hear();
          b.textContent = "Uploading…"; Object.assign(o, { by: x.me, kind, price: 0, status: "up", got: 0, secs: sound ? Math.round(sound.secs) : 0, file: { name: fn, size: file.size, type: TYPES[e] }, createdAt: x.serverTimestamp(), coverURL: "", previewURL: "" });
          await up(dir + "full/" + fn, file, TYPES[e]); if (pre) await send(pre); }
        else { const now = picks && picks.value(), pre = (demo || (sound && !m.len) || (now && (now.from !== (m.from || 0) || now.len !== m.len))) && await hear(); if (pre) { b.textContent = "Uploading…"; await send(pre); if (m.previewURL) old.push(m.previewURL); } }
        if (art) { b.textContent = "Uploading…"; o.coverURL = await up(dir + "cover/" + x.uid() + ".jpg", art.blob, art.fileType); if (m && m.coverURL) old.push(m.coverURL); }
        /* people who already have it have a note of the old picture and preview, so those stay for them */ const kept = [...((m && m.kept) || []), ...old]; if (old.length) o.kept = kept.slice(-20);
        if (id) await x.updateDoc(at(lid), o); else await x.setDoc(at(lid), o);
      } catch (e) { b.textContent = word; for (const p of put) x.remove(p).catch(() => {}); throw e; }
      if (old.length) { const d = await x.getDoc(at(lid)).catch(() => null); if (d && d.exists() && !d.data().got) for (const u of old) { const p = x.pathOf(u); if (p && p.startsWith(dir)) x.remove(p).catch(() => {}); } } x.toast(id ? "Saved." : "It's on the Market."); if (!gone && box.isConnected) location.hash = "#/market/" + lid;
    }
    if (id) { box.innerHTML = loading; x.getDoc(at(id)).then(d => { if (gone) return; m = d.exists() ? row(d) : null; if (!m || m.by !== x.me || m.status === "down") { box.innerHTML = `<div class="empty">${m && m.status === "down" ? "Song Pool took this down, so it can't be changed." : "That isn't yours to change."}</div>`; return; } draw(); }).catch(e => oops(box, e, () => form(box, id))); }
    else { draw(); if (start) { $("#mkDrop b").textContent = "Getting your song…"; start.file().then(f => gone || chose(f, start)).catch(e => { if (gone) return; $("#mkDrop b").textContent = "Choose a file"; x.toast(x.errText(e), true); }); if (start.cover) start.cover().then(c => { if (gone || art || !c) return; art = c; const u = URL.createObjectURL(c.blob); $(".mk-art span").innerHTML = `<img src="${u}" alt="">`; }).catch(() => {}); } }
    return () => { gone = true; if (picks) picks.stop(); };
  }

  return {
    open: (box, p) => p[1] === "mine" ? myStuff(box, p[2]) : p[1] === "new" ? form(box) : p[1] && p[2] === "edit" ? form(box, p[1]) : p[1] ? one(box, p[1]) : browse(box),
    /* from a song's page: { title, bpm, k, file: () => a File, cover: () => a prepared cover } */
    give: g => { given = g; location.hash = "#/market/new"; },
    has: em => x.getDocs(x.query(col, x.where("status", "==", "up"), x.where("by", "==", em), x.limit(1))).then(s => s.docs.length > 0),
    shop: async (host, em) => { host.innerHTML = loading; try { const [s] = await Promise.all([x.getDocs(x.query(col, x.where("status", "==", "up"), x.where("by", "==", em), x.limit(100))), folk()]); host.innerHTML = s.docs.length ? `<div class="mk-grid">${s.docs.map(row).map(tile).join("")}</div>` : `<div class="empty">Nothing in the shop right now.</div>`; x.wire(host); } catch (e) { oops(host, e, () => { host.innerHTML = ""; }); } }
  };
}
/* Everything of mine on the Market, for Delete my account */
export async function eraseMarket(x) { const s = await x.getDocs(x.query(x.collection(x.db, "market"), x.where("by", "==", x.email))); for (const d of s.docs) { const m = d.data(), dir = `market/${x.email}/${d.id}/`; await x.deleteDoc(d.ref); for (const p of [dir + "full/" + m.file.name, ...x.storagePathsOf([m, { audioUrl: m.previewURL }, ...(m.kept || []).map(u => ({ audioUrl: u }))])]) if (p.startsWith(dir)) await x.deleteStored(p); } const g = await x.getDocs(x.collection(x.db, "users", x.email, "got")); for (const d of g.docs) await x.deleteDoc(d.ref); }
