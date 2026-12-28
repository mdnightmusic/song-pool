/* One page per song: its versions, votes, lyrics, who gets what share, and release details.
   The song is the row on the project's tracklist (projects/P/tracks/T); its versions are the files
   attached to that row. Added here, all under the track:
     votes/{person}   one vote each. Only you and the owner can read it.
     tally/now        the totals everyone on the project sees, moved in the same write as a vote.
     splits/{n}       a split sheet. Never edited: a change is a new sheet, so old agreements can't be bent.
     splits/{n}/agreed/{key}   "I agree to my share", written by that person only.
     writers/{person} someone credited who isn't on the project, let in by a splitInvites link.
     log/{id}         what happened and when. */
const VOTES = ["Keep", "Maybe", "Cut"];
const STAGES = [["demo", "Demo"], ["pool", "In the pool"], ["kept", "Kept"], ["credits", "Credits agreed"], ["ready", "Ready"], ["released", "Released"]];
const ROLES = ["Composer and author", "Composer", "Author", "Producer", "Performer"];
export const isWriter = role => /composer|author/i.test(role);
export const round = n => Math.round(n * 100) / 100;
export const writersTotal = people => round(people.filter(p => isWriter(p.role)).reduce((n, p) => n + (Number(p.share) || 0), 0));
export const listOf = sheet => Object.entries((sheet && sheet.people) || {}).map(([k, p]) => ({ ...p, k, share: Number(p && p.share) || 0 })).sort((a, b) => (a.i || 0) - (b.i || 0));
/* Where the song is up to. The owner moves it, but it can't claim credits are agreed when they aren't. */
export function stageOf(t, agreed) {
  let i = STAGES.findIndex(s => s[0] === t.stage);
  if (i < 0) i = t.pick === "Keep" ? 2 : 0;
  return i === 5 || agreed ? i : Math.min(i, 2);
}
export const isrcOk = v => /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(v), iswcOk = v => /^T\d{10}$/.test(v);
const tight = v => String(v || "").toUpperCase().replace(/[\s.\-]/g, "");
const secsOf = v => { const m = /^\s*(?:(\d{1,3}):)?([0-5]?\d)\s*$/.exec(String(v || "")); return m ? (+m[1] || 0) * 60 + +m[2] : null; };

/* A box is only redrawn when it changed, and never while someone is typing in it. */
function put(el, html, wire) {
  if (!el || el.dataset.html === html) return;
  const a = document.activeElement;
  if (a && el.contains(a) && a.matches("input:not([type=checkbox]),textarea,select")) {
    if (!el.dataset.waiting) { el.dataset.waiting = "1"; el.addEventListener("focusout", () => { delete el.dataset.waiting; setTimeout(() => el.again && el.again()); }, { once: true }); }
    el.again = () => put(el, html, wire); return;
  }
  el.dataset.html = html; el.innerHTML = html; if (wire) wire(el);
}

/* x: what this file needs from app.js. See songKit() there. */
export function openSong(x, view, pid, tid) {
  const { db, esc, email: me } = x, at = (...p) => ["projects", pid, "tracks", tid, ...p];
  const D = (...p) => x.doc(db, ...at(...p)), C = (...p) => x.collection(db, ...at(...p)), now = () => x.serverTimestamp();
  const s = { track: null, songs: [], got: false, tally: {}, votes: {}, sheet: null, agreed: {}, old: [], log: [], notes: [], invites: {}, people: {}, editing: null, tab: "overview", ver: "" };
  const project = () => x.project(pid), role = () => x.roleOf(project()), owner = () => role() === "owner", canAdd = () => x.hasEditRole(project());
  const $ = q => view.querySelector(q), name = who => x.nameOf(who, s.people);
  const files = () => s.songs.filter(f => x.srcOf(f)), current = () => files().find(f => f.id === s.track.cur) || files().at(-1);
  const people = () => listOf(s.sheet), writers = () => people().filter(p => isWriter(p.role));
  const allAgreed = () => !!s.sheet && s.sheet.total === 100 && writers().every(p => s.agreed[p.k]);
  const note = text => x.addDoc(C("log"), { by: me, text: String(text).slice(0, 200), at: now() }).catch(() => {});
  const save = async (data, says) => { await x.updateDoc(D(), { ...data, updatedBy: me, updatedAt: now() }); if (says) note(says); };
  const link = `#/p/${pid}/song/${tid}`;

  view.innerHTML = `<div class="sg"><a class="back" href="#/p/${esc(pid)}">← ${esc(project().name)}</a><header class="sg-head"></header><div class="sg-stage"></div>
    <nav class="sg-tabs" aria-label="Song sections">${[["overview", "Overview"], ["lyrics", "Lyrics"], ["credits", "Credits"], ["release", "Release"], ["activity", "Activity"]].map(([k, t]) => `<button type="button" data-sgtab="${k}">${t}</button>`).join("")}</nav>
    <div class="sg-body"><div data-sec="overview" class="sg-two"><section class="card sg-versions"></section><div><section class="card sg-votes"></section><section class="card sg-notes"></section></div></div>
      <section data-sec="lyrics" class="card sg-lyrics"></section><section data-sec="credits" class="card sg-credits"></section>
      <section data-sec="release" class="card sg-release"></section><section data-sec="activity" class="card sg-activity"></section></div></div>`;
  const tab = k => { s.tab = k; view.querySelectorAll("[data-sgtab]").forEach(b => { b.classList.toggle("on", b.dataset.sgtab === k); b.setAttribute("aria-pressed", b.dataset.sgtab === k); }); view.querySelectorAll("[data-sec]").forEach(e => e.classList.toggle("on", e.dataset.sec === k)); };
  const show = k => { tab(k); $(`[data-sec=${k}]`).scrollIntoView({ block: "nearest" }); };
  view.querySelectorAll("[data-sgtab]").forEach(b => { b.onclick = () => tab(b.dataset.sgtab); }); tab("overview");

  /* ---- top of the page ---- */
  function head() {
    const t = s.track, cur = current(), cover = x.safeUrl(t.art || "") || x.safeUrl(project().coverURL || "");
    const feat = String(t.f || "").trim(), prod = String(t.p || "").trim().replace(/^TBC$/i, "");
    put($(".sg-head"), `<div class="sg-art">${cover ? `<img src="${esc(cover)}" alt="" referrerpolicy="no-referrer">` : "♪"}</div>
      <div class="sg-info">${owner() ? `<input class="sg-title" value="${esc(t.t || "")}" maxlength="120" aria-label="Song title">` : `<h1 class="sg-title">${esc(t.t || "Untitled")}</h1>`}
        <p class="sg-by">${esc(name(project().owner) + (feat ? " feat. " + feat : ""))}${prod ? `<small>Produced by ${esc(prod)}</small>` : ""}</p>${cur ? x.made(cur) : ""}
        <div class="sg-acts">${cur ? `<span class="sg-play">${x.playButton(cur, t.t, pid, cover)}<span>Play</span></span><button type="button" data-dlsong hidden>Download</button>${x.studio ? `<button type="button" data-tostudio>Open in Studio</button>` : ""}${x.give && x.give() && owner() ? `<button type="button" data-give>Give it away</button>` : ""}` : ""}${canAdd() ? `<button type="button" data-add>${files().length ? "Add a version" : "Add the first version"}</button><input type="file" hidden accept="audio/mpeg,.mp3" aria-label="Song file (MP3)">` : ""}</div></div>`, el => {
      x.wire(el);
      const dl = el.querySelector("[data-dlsong]"); if (dl) x.download(dl, x.project(pid), cur, t.t || "Untitled");
      const st = el.querySelector("[data-tostudio]"); if (st) { st.onpointerenter = st.onfocus = () => x.studio().catch(() => {}); /* ready before the press, so the browser lets the window open */ st.onclick = () => { const go = x.toStudio(cur, t); x.run(st, () => go); }; }
      const gv = el.querySelector("[data-give]"); if (gv) gv.onclick = () => x.give()(cur, t, cover);
      const p = el.querySelector(".sg-play"); if (p) p.onclick = e => { if (!e.composedPath().some(x => x.tagName === "BUTTON")) p.querySelector("button").click(); };
      const ti = el.querySelector("input.sg-title"); if (ti) { ti.onkeydown = e => { if (e.key === "Enter") ti.blur(); }; ti.onchange = () => { const v = ti.value.trim(); if (!v) { ti.value = t.t || ""; return; } x.run(null, () => save({ t: v }, `Renamed to “${v}”`)); }; }
      const f = el.querySelector("[type=file]"), b = el.querySelector("[data-add]"); if (b) { b.onclick = () => f.click(); f.onchange = () => { const file = f.files[0]; f.value = ""; if (file) x.run(b, async () => { await x.addVersion(project(), s.track, file); note(`Added version ${files().length + 1}`); }); }; }
    });
  }
  function missing() {
    const t = s.track, cur = current(), m = [];
    if (!cur) m.push("a version"); else if (!x.lyricsOf(cur)) m.push("lyrics");
    if (!t.art && !project().coverURL) m.push("artwork"); if (!t.date) m.push("a release date"); return m;
  }
  async function move(i) {
    const t = s.track, was = stageOf(t, allAgreed()); if (i === was) return;
    if (i > was) {
      if (i >= 3 && !allAgreed()) { show("credits"); return x.toast(s.sheet ? "Every writer needs to agree to their share first." : "Set who gets what share first.", true); }
      const m = i >= 4 ? missing() : []; if (m.length) { show(m[0] === "lyrics" ? "lyrics" : "release"); return x.toast(`Still needs ${m.join(", ")}.`, true); }
    }
    const pick = i >= 2 ? "Keep" : t.pick === "Keep" ? "Maybe" : t.pick || "Maybe";
    await save({ stage: STAGES[i][0], pick, ...(i === 5 ? { relSplit: t.splitV || 0 } : {}) }, `Moved to ${STAGES[i][1]}`);
  }
  function stage() {
    const t = s.track, i = stageOf(t, allAgreed()), cut = t.pick === "Cut", mine = owner();
    const next = cut ? ["Bring it back", 1] : i === 0 ? ["Put it in the pool", 1] : i === 1 ? ["Keep it", 2] : i === 2 ? (allAgreed() ? ["Credits are agreed", 3] : ["Sort the credits", "credits"]) : i === 3 ? (missing().length ? ["Finish release details", "release"] : ["Mark it ready", 4]) : i === 4 ? ["Mark it released", 5] : null;
    const late = i === 5 && (t.relSplit || 0) !== (t.splitV || 0);
    put($(".sg-stage"), `<ol class="sg-steps${cut ? " cut" : ""}">${STAGES.map(([, l], n) => `<li class="${n < i ? "done" : n === i ? "on" : ""}">${mine ? `<button type="button" data-step="${n}"${n === i ? ' aria-current="step"' : ""}>${l}</button>` : `<span${n === i ? ' aria-current="step"' : ""}>${l}</span>`}</li>`).join("")}</ol>
      <div class="sg-next"><span>${cut ? "Cut from the project" : `Stage ${i + 1} of 6: ${STAGES[i][1]}`}</span>${mine && next ? `<button type="button" class="hot small" data-next>${next[0]}</button>` : ""}</div>
      ${late ? `<p class="sg-warn">Shares changed after release. Update the song with APRA AMCOS too.</p>` : ""}`, el => {
      el.querySelectorAll("[data-step]").forEach(b => { b.onclick = () => x.run(b, () => move(+b.dataset.step)); });
      const b = el.querySelector("[data-next]"); if (b) b.onclick = () => typeof next[1] === "string" ? show(next[1]) : x.run(b, () => cut ? save({ pick: "Maybe", stage: "pool" }, "Brought back from Cut") : move(next[1]));
    });
  }

  /* ---- overview ---- */
  function versions() {
    const list = files(), cur = current();
    put($(".sg-versions"), `<h2>Versions</h2>${list.length ? `<ul>${list.map((f, i) => ({ f, n: i + 1 })).reverse().map(({ f, n }) => `<li class="${f === cur ? "on" : ""}" data-ver="${esc(f.id)}">${x.playButton(f, `${s.track.t} · version ${n}`, pid)}
      <div class="sg-vt"><b>Version ${n}</b><small>${esc([name(f.uploadedBy), x.when(f.createdAt)].filter(Boolean).join(" · "))}</small>${canAdd() ? `<input value="${esc(f.verNote || "")}" placeholder="What changed?" maxlength="120" aria-label="Note for version ${n}">` : f.verNote ? `<p>${esc(f.verNote)}</p>` : ""}</div>
      ${f === cur ? `<span class="sg-now">Current</span>` : owner() ? `<button type="button" class="small" data-cur>Make current</button>` : ""}</li>`).join("")}</ul>` : `<p class="note">${canAdd() ? "No audio yet. Add an MP3 to get going." : "No audio yet."}</p>`}`, el => {
      x.wire(el);
      el.querySelectorAll("[data-ver]").forEach(li => {
        const id = li.dataset.ver, n = list.findIndex(f => f.id === id) + 1, b = li.querySelector("[data-cur]"), i = li.querySelector("input");
        if (b) b.onclick = () => x.run(b, () => save({ cur: id }, `Version ${n} is now the current one`));
        if (i) i.onchange = () => x.run(null, () => x.updateDoc(x.doc(db, "projects", pid, "songs", id), { verNote: i.value.trim().slice(0, 120) }));
      });
    });
  }
  async function vote(v) {
    const was = s.votes[me] || "", b = x.writeBatch(db), t = Object.fromEntries(VOTES.map(k => [k, s.tally[k] || 0]));
    if (was) t[was]--; const next = was === v ? "" : v; if (next) t[next]++;
    if (next) b.set(D("votes", me), { v: next, at: now() }); else b.delete(D("votes", me));
    b.set(D("tally", "now"), t); await b.commit();
  }
  function votes() {
    const mine = s.votes[me] || "", all = VOTES.reduce((n, k) => n + (Number(s.tally[k]) || 0), 0), who = Object.entries(s.votes);
    put($(".sg-votes"), `<h2>Votes</h2><div class="sg-vote" role="group" aria-label="Your vote">${VOTES.map(k => `<button type="button" data-vote="${k}" class="v-${k.toLowerCase()}${mine === k ? " on" : ""}" aria-pressed="${mine === k}"><b>${Number(s.tally[k]) || 0}</b>${k}</button>`).join("")}</div>
      <p class="note">${mine ? "Tap your vote again to take it back." : all ? "Add yours." : "Nobody has voted yet."}${owner() ? "" : " Only the owner sees who voted for what."}</p>
      ${owner() ? `${who.length ? `<details><summary>Who voted</summary><ul class="sg-who">${who.map(([w, v]) => `<li>${esc(name(w))}<span class="v-${esc(String(v).toLowerCase())}">${esc(v)}</span></li>`).join("")}</ul></details>` : ""}
      <div class="sg-call"><span>Your call</span><div class="pick">${VOTES.map(k => `<button type="button" data-call="${k}" class="${k[0].toLowerCase()}${(s.track.pick || "Maybe") === k ? " on" : ""}">${k}</button>`).join("")}</div></div>` : `<p class="sg-call"><span>The owner's call</span><b>${esc(s.track.pick || "Maybe")}</b></p>`}`, el => {
      el.querySelectorAll("[data-vote]").forEach(b => { b.onclick = () => x.run(b, () => vote(b.dataset.vote)); });
      el.querySelectorAll("[data-call]").forEach(b => { b.onclick = () => { const k = b.dataset.call; if (k !== (s.track.pick || "Maybe")) x.run(b, () => save({ pick: k, stage: k === "Keep" ? "kept" : "pool" }, `Final call: ${k}`)); }; });
    });
  }
  let notesOff = null;
  function watchNotes() {
    const cur = current(), id = cur ? cur.id : ""; if (id === s.ver) return; s.ver = id; s.notes = []; if (notesOff) notesOff(); notesOff = null;
    if (id) notesOff = x.onSnapshot(x.collection(db, "projects", pid, "songs", id, "feedback"), q => { s.notes = q.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.at - b.at); if (s.ver === id && view.isConnected) paint(); }, () => {});
  }
  function comments() {
    const cur = current(), n = files().indexOf(cur) + 1;
    put($(".sg-notes"), `<h2>Comments</h2>${cur ? `${s.notes.length ? `<ul>${s.notes.map(c => `<li><button type="button" class="sg-time" data-at="${Number(c.at) || 0}">${x.clock(c.at)}</button><div><b>${esc(name(c.by))}</b><p>${esc(c.text)}</p></div>${c.by === me || owner() ? `<button type="button" class="sg-x" data-gone="${esc(c.id)}" aria-label="Delete this comment">✕</button>` : ""}</li>`).join("")}</ul>` : `<p class="note">Nothing on version ${n} yet.</p>`}
      <form><input class="sg-at" value="0:00" inputmode="numeric" aria-label="Time in the song"><input class="sg-say" placeholder="Comment at this time" maxlength="500" aria-label="Comment"><button class="small hot">Post</button></form>` : `<p class="note">Comments start once there's a version to talk about.</p>`}`, el => {
      el.querySelectorAll("[data-at]").forEach(b => { b.onclick = () => x.playAt(view.querySelector(".sg-play [data-playbtn]"), +b.dataset.at); });
      el.querySelectorAll("[data-gone]").forEach(b => { b.onclick = () => { if (x.confirmClick(b, "Delete?")) x.run(b, () => x.deleteDoc(x.doc(db, "projects", pid, "songs", cur.id, "feedback", b.dataset.gone))); }; });
      const f = el.querySelector("form"); if (!f) return; const t = f.querySelector(".sg-at"), i = f.querySelector(".sg-say");
      i.onfocus = () => { const p = x.playhead(x.srcOf(cur)); if (p !== null && t.value === "0:00") t.value = x.clock(p); };
      f.onsubmit = ev => { ev.preventDefault(); const text = i.value.trim(), sec = secsOf(t.value); if (!text) return i.focus(); if (sec === null) return x.toast("Write the time like 1:23.", true);
        x.run(f.querySelector("button"), async () => { const r = await x.addDoc(x.collection(db, "projects", pid, "songs", cur.id, "feedback"), { at: sec, text, by: me, byName: x.myName(), createdAt: now() }); i.value = ""; t.value = "0:00"; i.blur();
          x.bell("send", project().owner, "comments", { key: r.id, postKind: "feedback", postTitle: `${s.track.t} · ${x.clock(sec)}`, link }); }); };
    });
  }
  function lyrics() {
    const cur = current(), text = cur ? x.lyricsOf(cur) : "";
    put($(".sg-lyrics"), `<h2>Lyrics</h2>${text ? `<div class="sg-words">${esc(text)}</div>` : `<p class="note">${cur ? "No lyrics on this version yet." : "Lyrics start once there's a version."}</p>`}
      ${cur && canAdd() ? `<button type="button" class="small" data-lyr>${text ? "Edit or sync in the player" : "Write or transcribe them in the player"}</button>` : ""}`, el => { const b = el.querySelector("[data-lyr]"); if (b) b.onclick = () => x.openLyrics(view.querySelector(".sg-play [data-playbtn]")); });
  }

  /* ---- who gets what ---- */
  const blank = (who = "", nm = "", share = "") => ({ k: "p" + x.uid().slice(0, 10), who, name: nm, role: ROLES[0], share, apra: false, ipi: "" });
  function startSheet() {
    if (s.sheet) return people().map(p => ({ ...p }));
    const guess = Object.entries(x.splitsFor(s.track, project())), out = guess.map(([n, v], i) => blank(i ? "" : project().owner, i ? n : name(project().owner), round(v))).filter(p => p.name !== "Producer TBC");
    return out.length ? out : [blank(project().owner, name(project().owner), 100)];
  }
  function editor(el) {
    const list = s.editing, members = (project().members || []);
    el.dataset.html = ""; el.innerHTML = `<h2>Credits and shares</h2><p class="note">Composer and author shares have to add up to 100%. Saving asks each writer to agree to theirs.</p>
      <ul class="sg-edit">${list.map((p, i) => `<li data-i="${i}"><label>Person<select data-f="who"><option value="">Someone not on this project</option>${members.map(m => `<option value="${esc(m)}"${m === p.who ? " selected" : ""}>${esc(name(m))}</option>`).join("")}</select></label>
        <label>Credited name<input data-f="name" value="${esc(p.name)}" maxlength="80"></label><label>Role<select data-f="role">${ROLES.map(r => `<option${r === p.role ? " selected" : ""}>${r}</option>`).join("")}</select></label>
        <label class="sg-share"${isWriter(p.role) ? "" : " hidden"}>Share %<input data-f="share" value="${esc(String(p.share ?? ""))}" inputmode="decimal"></label><label>IPI number<input data-f="ipi" value="${esc(p.ipi || "")}" inputmode="numeric" maxlength="11" placeholder="Optional"></label>
        <label class="sg-check"><input type="checkbox" data-f="apra"${p.apra ? " checked" : ""}>APRA AMCOS member</label><button type="button" class="small danger" data-rm>Remove</button></li>`).join("")}</ul>
      <div class="sg-row"><button type="button" class="small" data-more>Add a person</button><button type="button" class="small" data-even>Split evenly</button><b class="sg-total"></b></div>
      <div class="sg-row"><button type="button" class="hot" data-save>Save and ask everyone</button><button type="button" data-cancel>Cancel</button></div>`;
    const total = () => { const t = writersTotal(list), e = el.querySelector(".sg-total"); e.textContent = `Total ${t}%`; e.classList.toggle("bad", t !== 100); }; total();
    el.querySelectorAll("[data-i]").forEach(li => { const p = list[+li.dataset.i];
      li.querySelectorAll("[data-f]").forEach(i => { i.oninput = () => { const f = i.dataset.f; p[f] = f === "apra" ? i.checked : f === "share" ? i.value.replace(",", ".") : i.value;
        if (f === "who" && i.value) { p.name = name(i.value); li.querySelector("[data-f=name]").value = p.name; } if (f === "role") li.querySelector(".sg-share").hidden = !isWriter(p.role); total(); }; });
      li.querySelector("[data-rm]").onclick = () => { list.splice(+li.dataset.i, 1); editor(el); }; });
    el.querySelector("[data-more]").onclick = () => { list.push(blank()); editor(el); el.querySelector("li:last-child select").focus(); };
    el.querySelector("[data-even]").onclick = () => { const w = list.filter(p => isWriter(p.role)), each = Math.floor(10000 / w.length) / 100; w.forEach((p, i) => { p.share = i ? each : round(100 - each * (w.length - 1)); }); editor(el); };
    el.querySelector("[data-cancel]").onclick = () => { s.editing = null; credits(); };
    el.querySelector("[data-save]").onclick = e => x.run(e.currentTarget, saveSheet);
  }
  async function saveSheet() {
    const list = s.editing, w = list.filter(p => isWriter(p.role)), bad = (m) => { x.toast(m, true); };
    if (list.some(p => !p.name.trim())) return bad("Everyone needs a name.");
    if (!w.length) return bad("Add at least one composer or author.");
    if (w.some(p => !(Number(p.share) > 0))) return bad("Every writer needs a share above 0.");
    if (writersTotal(list) !== 100) return bad(`Shares add up to ${writersTotal(list)}%, not 100%.`);
    const whos = list.map(p => p.who).filter(Boolean); if (new Set(whos).size !== whos.length) return bad("Someone is on the list twice.");
    const n = (s.track.splitV || 0) + 1, map = Object.fromEntries(list.map((p, i) => [p.k, { i, who: p.who, name: p.name.trim().slice(0, 80), role: p.role, share: isWriter(p.role) ? round(Number(p.share)) : 0, apra: !!p.apra, ipi: tight(p.ipi).slice(0, 11) }]));
    const b = x.writeBatch(db); b.set(D("splits", String(n)), { n, people: map, total: 100, by: me, at: now() }); b.update(D(), { splitV: n, updatedBy: me, updatedAt: now() });
    Object.values(s.invites).forEach(i => { if (map[i.key]) b.update(x.doc(db, "splitInvites", i.id), { v: n }); });
    await b.commit(); s.editing = null; note(`Set the shares (sheet ${n})`);
    const mine = Object.entries(map).find(([, p]) => p.who === me && isWriter(p.role)); if (mine) await agree(n, mine[0], mine[1].share);
    Object.values(map).forEach(p => { if (p.who && isWriter(p.role)) x.bell("send", p.who, "projects", { key: `split-${tid}-${n}`, postKind: "split", postTitle: s.track.t, link }); });
    x.toast("Saved. Each writer now agrees to their own share."); credits();
  }
  const agree = (n, k, share) => x.setDoc(D("splits", String(n), "agreed", k), { by: me, share, at: now() });
  async function invite(p) {
    let i = Object.values(s.invites).find(v => v.key === p.k);
    if (!i) { const id = x.uid() + x.uid(); i = { by: me, pid, tid, key: p.k, name: p.name, title: String(s.track.t || "").slice(0, 120), from: x.myName(), v: s.sheet.n, claimedBy: "", at: now() }; await x.setDoc(x.doc(db, "splitInvites", id), i); s.invites[id] = i = { ...i, id }; credits(); }
    await x.copyLink("#/split/" + i.id);
  }
  function credits() {
    const el = $(".sg-credits"); if (s.editing) { if (!el.querySelector(".sg-edit")) editor(el); return; }
    const list = people(), w = writers(), yes = w.filter(p => s.agreed[p.k]).length, mine = list.find(p => p.who === me && isWriter(p.role));
    put(el, `<h2>Credits and shares</h2>${s.sheet ? `<p class="sg-count${allAgreed() ? " ok" : ""}">${yes} of ${w.length} agreed</p>
      <ul class="sg-people">${list.map(p => { const a = s.agreed[p.k], inv = Object.values(s.invites).find(i => i.key === p.k); return `<li><div><b>${esc(p.name)}</b><small>${esc([p.role, p.apra && "APRA AMCOS", p.ipi && "IPI " + p.ipi].filter(Boolean).join(" · "))}</small></div>
        ${isWriter(p.role) ? `<span class="sg-pct">${p.share}%</span><span class="sg-yes${a ? " ok" : ""}">${a ? "Agreed " + esc(x.when(a.at)) : inv && inv.claimedBy ? "Link opened" : "Waiting"}</span>` : ""}
        ${!a && !p.who && isWriter(p.role) && owner() ? `<button type="button" class="small" data-inv="${esc(p.k)}">Copy their link</button>` : ""}</li>`; }).join("")}</ul>
      ${mine && !s.agreed[mine.k] ? `<button type="button" class="hot" data-agree>I agree to ${mine.share}%</button>` : ""}
      <p class="note">This keeps a record of what everyone agreed and when. It isn't a contract. APRA AMCOS suggests getting splits in writing before a song comes out.</p>` : `<p class="note">${owner() ? "Set who wrote it and what share each person gets. Everyone agrees to their own." : "The owner hasn't set the shares yet."}</p>`}
      ${owner() ? `<div class="sg-row"><button type="button" class="small${s.sheet ? "" : " hot"}" data-edit>${s.sheet ? "Change shares" : "Set the shares"}</button>${s.sheet ? `<span class="note">A change means everyone agrees again.</span>` : ""}</div>` : ""}
      ${s.old.length ? `<details><summary>Earlier sheets (${s.old.length})</summary>${s.old.map(o => `<p class="sg-old"><b>Sheet ${o.n}</b> ${esc(listOf(o).filter(p => isWriter(p.role)).map(p => `${p.name} ${p.share}%`).join(", "))}<small>${esc(x.when(o.at))}</small></p>`).join("")}</details>` : ""}`, e => {
      const on = (q, fn) => { const b = e.querySelector(q); if (b) b.onclick = () => fn(b); };
      on("[data-edit]", () => { s.editing = startSheet(); editor(el); }); on("[data-agree]", b => x.run(b, async () => { await agree(s.sheet.n, mine.k, mine.share); x.toast("Agreed, and dated."); x.bell("send", project().owner, "projects", { key: `agreed-${tid}-${s.sheet.n}`, postKind: "agreed", postTitle: s.track.t, link }); }));
      e.querySelectorAll("[data-inv]").forEach(b => { b.onclick = () => x.run(b, () => invite(list.find(p => p.k === b.dataset.inv))); });
    });
  }

  /* ---- release details and the APRA AMCOS sheet ---- */
  const FIELDS = [["date", "Release date", "date"], ["perf", "Performer", "text"], ["isrc", "ISRC", "text", "AUABC2600001"], ["iswc", "ISWC", "text", "T-123.456.789-0"], ["dist", "Distributor", "text"]];
  const facts = () => { const t = s.track, cur = current(); return [["Title", t.t], ["Performer", t.perf || name(project().owner)], ["Duration", t.len], ["ISRC", t.isrc], ["ISWC", t.iswc], ["Release date", t.date]].filter(f => f[1] && (cur || f[0] !== "Duration")).concat(writers().map(p => [p.name, `${p.role}, ${p.share}%${p.apra ? ", APRA AMCOS member" : ""}${p.ipi ? ", IPI " + p.ipi : ""}`])); };
  function release() {
    const t = s.track, mine = owner(), f = facts();
    put($(".sg-release"), `<h2>Release details</h2>${mine ? `<div class="sg-form">${FIELDS.map(([k, l, type, ph]) => `<label>${l}<input data-f="${k}" type="${type}" value="${esc(t[k] || "")}" maxlength="80" placeholder="${ph || ""}"></label>`).join("")}</div><div class="sg-row"><button type="button" class="small" data-art>${t.art ? "Change artwork" : "Add artwork"}</button><input type="file" hidden accept="image/*" aria-label="Artwork">${t.art ? "" : `<span class="note">Uses the project cover until you add one.</span>`}</div>`
      : `<dl>${FIELDS.map(([k, l]) => `<dt>${l}</dt><dd>${esc(t[k] || "Not set")}</dd>`).join("")}</dl>`}
      ${mine && current() ? `<h3>Your public page</h3><p class="note">Put the current version on the page anyone can open. Shares, votes and comments never go on it.</p><button type="button" class="small" data-page>Add to your page</button>` : ""}
      <h3>For APRA AMCOS</h3><p class="note">They take songs through their own Writer Portal. Tap a line to copy it across.</p>${s.sheet ? allAgreed() ? "" : `<p class="sg-warn">Not every writer has agreed yet.</p>` : `<p class="sg-warn">The shares aren't set yet.</p>`}
      <ul class="sg-copy">${f.map(([l, v], i) => `<li><button type="button" data-copy="${i}"><small>${esc(l)}</small><span>${esc(v)}</span></button></li>`).join("")}</ul>${s.sheet ? `<button type="button" class="small" data-pdf>Print or save the split sheet</button>` : ""}`, el => {
      el.querySelectorAll("[data-f]").forEach(i => { i.onchange = () => { const k = i.dataset.f; let v = i.value.trim();
        if (k === "isrc" && v) { v = tight(v); if (!isrcOk(v)) return x.toast("An ISRC is 12 letters and numbers, like AUABC2600001.", true); }
        if (k === "iswc" && v) { v = tight(v); if (!iswcOk(v)) return x.toast("An ISWC is a T and 10 numbers, like T-123.456.789-0.", true); v = v.replace(/^T(\d{3})(\d{3})(\d{3})(\d)$/, "T-$1.$2.$3-$4"); }
        x.run(null, () => save({ [k]: v }, `${FIELDS.find(q => q[0] === k)[1]} ${v ? "set to " + v : "cleared"}`)); }; });
      const b = el.querySelector("[data-art]"), a = el.querySelector("[type=file]"); if (b) { b.onclick = () => a.click(); a.onchange = () => { const file = a.files[0]; a.value = ""; if (file) x.run(b, async () => save({ art: await x.uploadArt(file, pid, el) }, "Changed the artwork")); }; }
      el.querySelectorAll("[data-copy]").forEach(c => { c.onclick = async () => { try { await navigator.clipboard.writeText(f[+c.dataset.copy][1]); x.toast("Copied."); } catch (_) { x.toast("Couldn't copy. Select the text instead.", true); } }; });
      const g = el.querySelector("[data-page]"); if (g) g.onclick = () => x.toPage(pid, tid);
      const p = el.querySelector("[data-pdf]"); if (p) p.onclick = printSheet;
    });
  }
  function printSheet() {
    const rows = writers().map(p => `<tr><td>${esc(p.name)}</td><td>${esc(p.role)}</td><td>${p.share}%</td><td>${p.apra ? "Yes" : "No"}</td><td>${esc(p.ipi || "")}</td><td>${s.agreed[p.k] ? esc(new Date(x.ms(s.agreed[p.k].at)).toLocaleString()) : "Not yet"}</td></tr>`).join(""), t = s.track;
    const f = document.createElement("iframe"); f.className = "sg-print"; f.setAttribute("aria-hidden", "true"); f.title = "Split sheet"; document.body.append(f);
    f.contentDocument.write(`<!doctype html><title>Split sheet - ${esc(t.t)}</title><style>body{font:14px/1.5 system-ui,sans-serif;color:#111;margin:40px}h1{margin:0;font-size:26px}p{margin:4px 0;color:#555}table{width:100%;border-collapse:collapse;margin:28px 0}th,td{text-align:left;padding:10px 8px;border-bottom:1px solid #ddd}</style>
      <h1>${esc(t.t)}</h1><p>${esc([t.perf || name(project().owner), t.len, t.isrc && "ISRC " + t.isrc].filter(Boolean).join(" · "))}</p><p>Split sheet ${s.sheet.n}, ${esc(new Date(x.ms(s.sheet.at)).toLocaleDateString())}</p>
      <table><tr><th>Writer</th><th>Role</th><th>Share</th><th>APRA AMCOS</th><th>IPI</th><th>Agreed</th></tr>${rows}</table><p>A record of what each writer agreed to in Song Pool, not a contract.</p>`); f.contentDocument.close();
    f.contentWindow.onafterprint = () => f.remove(); setTimeout(() => f.contentWindow.print(), 100); setTimeout(() => f.remove(), 120000);
  }
  function activity() {
    const all = [...s.log.map(l => ({ at: x.ms(l.at), who: l.by, text: l.text })), ...people().filter(p => s.agreed[p.k]).map(p => ({ at: x.ms(s.agreed[p.k].at), nm: p.name, text: `Agreed to ${s.agreed[p.k].share}%` })), ...files().map((f, i) => ({ at: x.ms(f.createdAt), who: f.uploadedBy, text: `Version ${i + 1} uploaded` }))].filter(l => !/^Added version/.test(l.text)).sort((a, b) => b.at - a.at).slice(0, 60);
    put($(".sg-activity"), `<h2>Activity</h2>${all.length ? `<ul>${all.map(l => `<li><span>${esc(l.text)}</span><small>${esc(l.nm || name(l.who))} · ${esc(x.when(l.at))}</small></li>`).join("")}</ul>` : `<p class="note">Nothing yet.</p>`}`);
  }
  const paint = () => x.later(draw);
  function draw() {
    if (!view.isConnected || !s.track || !s.got || !project()) return; watchNotes();
    head(); stage(); versions(); votes(); comments(); lyrics(); credits(); release(); activity();
  }

  /* ---- what it listens to ---- */
  const rows = q => q.docs.map(d => ({ id: d.id, ...d.data() })), sub = (ref, fn, no) => x.sub(x.onSnapshot(ref, q => { fn(q); paint(); }, no || (() => {})));
  let sheetN = 0;
  function watchSheet(n) {
    if (!n || n === sheetN) return; sheetN = n; s.agreed = {};
    sub(D("splits", String(n)), d => { if (n === sheetN && d.exists()) s.sheet = d.data(); }); sub(C("splits", String(n), "agreed"), q => { if (n === sheetN) s.agreed = Object.fromEntries(rows(q).map(a => [a.id, a])); });
    if (n > 1) x.getDocs(C("splits")).then(q => { s.old = rows(q).filter(o => o.n < sheetN).sort((a, b) => b.n - a.n); paint(); }).catch(() => {});
  }
  sub(D(), d => { if (!d.exists()) { s.track = null; view.innerHTML = `<a class="back" href="#/p/${esc(pid)}">← ${esc(project() ? project().name : "Project")}</a><div class="empty">This song isn't on the tracklist any more.</div>`; return; } s.track = { id: tid, ...d.data() }; watchSheet(s.track.splitV); },
    e => { view.innerHTML = `<div class="empty">${esc(x.errText(e))}</div>`; });
  sub(x.query(x.collection(db, "projects", pid, "songs"), x.where("trackId", "==", tid)), q => { s.songs = rows(q).sort((a, b) => x.ms(a.createdAt) - x.ms(b.createdAt)); s.got = true; });
  sub(D("tally", "now"), d => { s.tally = d.exists() ? d.data() : {}; });
  if (owner()) { sub(C("votes"), q => { s.votes = Object.fromEntries(rows(q).map(v => [v.id, v.v])); }); sub(x.query(x.collection(db, "splitInvites"), x.where("by", "==", me), x.where("tid", "==", tid)), q => { s.invites = Object.fromEntries(rows(q).map(i => [i.id, i])); }); }
  else sub(D("votes", me), d => { s.votes = d.exists() ? { [me]: d.data().v } : {}; });
  sub(x.query(C("log"), x.orderBy("at", "desc"), x.limit(50)), q => { s.log = rows(q); });
  x.sub(() => { if (notesOff) notesOff(); });
  x.profiles().then(p => { s.people = p || {}; paint(); });
  return { paint, role: role() };
}

/* #/split/TOKEN: someone credited who isn't on the project agrees to their share. */
export async function openSplitInvite(x, view, tok) {
  const { db, esc, email: me } = x, ref = x.doc(db, "splitInvites", tok); view.innerHTML = `<div class="empty">Loading…</div>`;
  const no = m => { view.innerHTML = `<div class="empty">${m}</div>`; };
  let i; try { const d = await x.getDoc(ref); if (!d.exists()) return no("This link doesn't work any more. Ask for a new one."); i = d.data(); } catch (e) { return no(esc(x.errText(e))); }
  const T = (...p) => x.doc(db, "projects", i.pid, "tracks", i.tid, ...p);
  if (i.by === me) return no("This is the link for " + esc(i.name) + ". Send it to them.");
  if (i.claimedBy && i.claimedBy !== me) return no("Someone has already used this link. Ask for a new one if it wasn't you.");
  if (!i.claimedBy) {
    view.innerHTML = `<div class="card sg-claim"><h1>${esc(i.title)}</h1><p>${esc(i.from)} credited <b>${esc(i.name)}</b> on this song and wants to agree on the shares.</p><button type="button" class="hot">That's me, show the shares</button><p class="note">Only carry on if this is you. The link works for one account.</p></div>`;
    const b = view.querySelector("button"); b.onclick = () => x.run(b, async () => { const w = x.writeBatch(db); w.update(ref, { claimedBy: me }); w.set(T("writers", me), { key: i.key, tok, at: x.serverTimestamp() }); await w.commit(); return openSplitInvite(x, view, tok); });
    return;
  }
  const got = await Promise.all([x.getDoc(T("splits", String(i.v))), x.getDoc(T("splits", String(i.v), "agreed", i.key))]).catch(() => null);
  if (!got || !got[0].exists() || !got[0].data().people[i.key]) return no("You're not on the latest split sheet for this song. Ask " + esc(i.from) + " about it.");
  const sheet = got[0].data(), mine = { ...sheet.people[i.key], share: Number(sheet.people[i.key].share) || 0 }, done = got[1].exists() ? got[1].data() : null;
  view.innerHTML = `<div class="card sg-claim sg-credits"><h1>${esc(i.title)}</h1><ul class="sg-people">${listOf(sheet).map(p => `<li><div><b>${esc(p.name)}${p.k === i.key ? " (you)" : ""}</b><small>${esc(p.role)}</small></div>${isWriter(p.role) ? `<span class="sg-pct">${p.share}%</span>` : ""}</li>`).join("")}</ul>
    ${done ? `<p class="sg-count ok">You agreed to ${esc(done.share)}% on ${esc(new Date(x.ms(done.at)).toLocaleDateString())}.</p>` : `<button type="button" class="hot">I agree to ${mine.share}%</button>`}<p class="note">This keeps a record of what everyone agreed and when. It isn't a contract. If a share changes, open this link again to agree to the new one.</p></div>`;
  const b = view.querySelector("button"); if (b) b.onclick = () => x.run(b, async () => { await x.setDoc(T("splits", String(i.v), "agreed", i.key), { by: me, share: mine.share, at: x.serverTimestamp() }); x.bell("send", i.by, "projects", { key: `agreed-${i.tid}-${i.v}`, postKind: "agreed", postTitle: i.title, link: `#/p/${i.pid}/song/${i.tid}` }); x.toast("Agreed, and dated."); return openSplitInvite(x, view, tok); });
}

/* Everything kept under a song, for when the song or the whole project is deleted by its owner. */
export async function wipeSong(x, pid, tid) {
  const at = ["projects", pid, "tracks", tid], all = async (...p) => (await x.getDocs(x.collection(x.db, ...at, ...p))).docs, gone = [];
  for (const d of await all("splits")) gone.push(...(await all("splits", d.id, "agreed")).map(a => a.ref), d.ref);
  for (const c of ["votes", "tally", "log", "writers"]) gone.push(...(await all(c)).map(d => d.ref));
  gone.push(...(await x.getDocs(x.query(x.collection(x.db, "splitInvites"), x.where("by", "==", x.email), x.where("tid", "==", tid)))).docs.map(d => d.ref));
  for (let i = 0; i < gone.length; i += 10) { const b = x.writeBatch(x.db); gone.slice(i, i + 10).forEach(r => b.delete(r)); await b.commit(); }
}
/* Takes my votes back out of someone else's project, for when I delete my account. */
export async function takeBackVotes(x, pid) {
  for (const t of (await x.getDocs(x.collection(x.db, "projects", pid, "tracks"))).docs) {
    const v = x.doc(x.db, "projects", pid, "tracks", t.id, "votes", x.email), y = x.doc(x.db, "projects", pid, "tracks", t.id, "tally", "now"), [a, c] = await Promise.all([x.getDoc(v), x.getDoc(y)]);
    if (!a.exists() || !c.exists()) continue; const b = x.writeBatch(x.db), n = c.data(); b.delete(v); b.set(y, { ...n, [a.data().v]: n[a.data().v] - 1 }); await b.commit();
  }
}
