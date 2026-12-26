/* Playlists: my own lists of songs, in my own order. Kept in users/<me>/playlists. Private until I show one on my profile.
     { name, about, shown, songs: { key: { title, owner, postId, singleId, link, at } }, order: [keys], at, changedAt }
   Songs and their order are kept apart, so a song added on one device and a drag on another both survive. Like the library,
   a Song Pool song is read from its post each time, and anyone else's is its link and what the person called it.
   Someone else's list is never trusted: every link goes through the same check as a post, and every word is escaped. */
export const MOST = 500, MOST_LISTS = 200;
const PAGE = 40, own = (o, k) => Object.prototype.hasOwnProperty.call(o, k), isMap = v => !!v && typeof v === "object" && !Array.isArray(v);
/* A song's key comes from the song, so adding it on two devices still makes one. */
export function keyOf(id) {
  let a = 0x811c9dc5, b = 0x9e3779b9; for (const ch of String(id)) { const n = ch.codePointAt(0); a = Math.imul(a ^ n, 0x01000193); b = Math.imul(b ^ n, 0x5bd1e995); b ^= b >>> 15; }
  return "k" + (a >>> 0).toString(36).padStart(7, "0") + (b >>> 0).toString(36).padStart(7, "0");
}
/* The keys in order. One that isn't in the order yet goes last, oldest first. */
export function keysOf(p, order = p.order) {
  const all = isMap(p.songs) ? p.songs : {}, seen = new Set(), when = k => (isMap(all[k]) && Number(all[k].at)) || 0;
  for (const k of Array.isArray(order) ? order : []) if (typeof k === "string" && own(all, k)) seen.add(k);
  return [...seen, ...Object.keys(all).filter(k => !seen.has(k)).sort((a, b) => when(a) - when(b))];
}
const words = (v, most) => typeof v === "string" ? v.slice(0, most) : "", part = v => typeof v === "string" && v.length <= 200 && !/[/\s]/.test(v) && !/^\.\.?$|^__/.test(v) ? v : "";
/* What an entry says, checked. Nothing when it isn't a song. */
export function songOf(key, v, linkOf) {
  if (!isMap(v)) return null; const title = words(v.title, 300), at = Number(v.at) || 0;
  if (v.link) { const s = typeof v.link === "string" && linkOf(v.link, title); return s ? { ...s, title: title || s.title, key, at } : null; }
  const owner = part(v.owner).toLowerCase(), postId = part(v.postId), singleId = part(v.singleId); if (!postId && !(singleId && owner)) return null;
  return { id: postId ? "p_" + postId : "s_" + singleId, title, owner, postId, singleId, key, at };
}

/* My playlists, and every change to them. app: the database and the like. */
export function store(app, changed) {
  const mine = new Map(), over = new Map(); /* over: orders on their way to the database, so a quick second move starts from the first */
  let stopWatch = null, sure = false, failed = "";
  const col = () => app.collection(app.db, "users", app.me, "playlists"), at = id => app.doc(app.db, "users", app.me, "playlists", id);
  const take = snap => { mine.clear(); snap.docs.forEach(d => mine.set(d.id, { id: d.id, ...d.data() })); changed(); };
  function watch() {
    if (stopWatch) return;
    if (!mine.size) app.fromDevice(col()).then(s => { if (!sure) take(s); }).catch(() => {});
    stopWatch = app.onSnapshot(col(), snap => { sure = !snap.metadata.fromCache; failed = ""; take(snap); }, e => { failed = app.errText(e); stopWatch = null; sure = false; changed(); });
  }
  const need = id => { const p = mine.get(id); if (!p) throw new Error("That playlist isn't there any more."); return p; };
  const keys = p => keysOf(p, over.has(p.id) ? over.get(p.id).order : p.order), edit = (id, what) => app.updateDoc(at(id), { ...what, changedAt: app.stamp() });
  const entry = s => ({ ...Object.fromEntries(["title", "owner", "postId", "singleId", "link"].filter(k => s[k]).map(k => [k, k === "title" ? String(s.title).slice(0, 300) : s[k]])), at: Date.now() });
  const named = v => { const t = String(v || "").trim().slice(0, 120); if (!t) throw new Error("Give it a name first."); return t; };
  /* An order still on its way hears about songs coming and going too. */
  const heard = (id, f) => { const o = over.get(id); if (o) o.order = f(o.order); };
  const has = (id, s) => { const p = mine.get(id); return !!p && isMap(p.songs) && own(p.songs, keyOf(s.id)); };
  return {
    mine, watch, keys, has, waiting: () => !sure && !failed, failed: () => failed, count: p => keysOf(p).length,
    async create(name, s) {
      const title = named(name); if (mine.size >= MOST_LISTS) throw new Error(`You can have up to ${MOST_LISTS} playlists.`);
      const r = app.doc(col()), k = s && keyOf(s.id), p = { name: title, about: "", shown: false, songs: s ? { [k]: entry(s) } : {}, order: s ? [k] : [] };
      await app.setDoc(r, { ...p, at: app.stamp(), changedAt: app.stamp() }); return r.id;
    },
    async add(id, s) {
      const p = need(id), k = keyOf(s.id); if (has(id, s)) return `Already in ${p.name}.`;
      if (keysOf(p).length >= MOST) throw new Error(`A playlist holds up to ${MOST} songs.`);
      const sent = edit(id, { ["songs." + k]: entry(s), order: (p.order || []).length > MOST + 50 ? [...keys(p), k] : app.arrayUnion(k) }); heard(id, o => [...o.filter(x => x !== k), k]); await sent; return `Added to ${p.name}.`;
    },
    async remove(id, k) { const p = need(id), sent = edit(id, { ["songs." + k]: app.deleteField(), order: app.arrayRemove(k) }); heard(id, o => o.filter(x => x !== k)); await sent; return `Removed from ${p.name}.`; },
    /* Puts one song at a place in the list. Gives back the order it makes. */
    async move(id, k, to) {
      const p = need(id), l = keys(p), from = l.indexOf(k); if (from < 0) return; const next = l.filter(x => x !== k); next.splice(Math.max(0, Math.min(to, next.length)), 0, k); if (next.join() === l.join()) return;
      const o = over.get(id) || { n: 0 }; o.order = next; o.n++; over.set(id, o); changed();
      try { await edit(id, { order: next }); } finally { if (!--o.n) over.delete(id); changed(); }
    },
    async details(id, name, about) { need(id); await edit(id, { name: named(name), about: String(about || "").trim().slice(0, 300) }); },
    async show(id, on) { need(id); await edit(id, { shown: on }); return on ? "It's on your profile now. Members can see it." : "Only you can see it now."; },
    async drop(id) { await app.deleteDoc(at(id)); },
    stop() { if (stopWatch) stopWatch(); stopWatch = null; sure = false; }
  };
}

/* The pages. rows: the library's way of reading, naming and drawing a song. */
export function setup(app, rows) {
  const { esc, ico } = app, on = new Set(), others = new Map(), changed = () => [...on].forEach(f => f());
  const my = store(app, changed), linkOf = (u, title) => { const e = app.embedOf(u); return e ? app.keepLink(e, title) : null; };
  const nameOf = p => words(p.name, 120).trim() || "Untitled", many = n => n === 1 ? "1 song" : n + " songs", blocked = s => { const o = rows.ownerOf(s); return !!o && app.blocked(o); };
  const songsOf = (p, keys = keysOf(p)) => keys.map(k => songOf(k, p.songs[k], linkOf)).filter(s => s && !blocked(s));
  const plain = s => ({ id: s.id, title: rows.titleOf(s), owner: rows.ownerOf(s), postId: s.postId || "", singleId: s.singleId || "", link: s.link || "" });
  const sorted = () => [...my.mine.values()].sort((a, b) => app.ms(b.changedAt) - app.ms(a.changedAt));
  /* Repaints while el is on the page, then lets go. */
  const follow = (el, f) => { const g = () => el.isConnected ? f() : on.delete(g); on.add(g); my.watch(); f(); return () => on.delete(g); };

  /* ---- tiles: in my library, and on a profile ---- */
  const firstOurs = p => { for (const k of keysOf(p)) { const s = isMap(p.songs[k]) && !p.songs[k].link && songOf(k, p.songs[k], linkOf); if (s && !blocked(s)) return s; } };
  const cover = s => { const d = s && rows.read(s); return d && app.coverOf(d) ? app.coverHTML(d, "") : ico("list"); };
  const tile = (p, href, note) => `<a class="pl-tile" data-key="${esc(p.id)}" href="${esc(href)}"><span class="pl-cover">${cover(firstOurs(p))}</span><b>${esc(nameOf(p))}</b><small>${many(keysOf(p).length)}${note}</small></a>`;
  const drawTiles = (el, list, href, note, again) => { app.repaint(el, list.map(p => tile(p, href(p), note(p))).join("")); rows.look(list.slice(0, PAGE).map(firstOurs).filter(Boolean)).then(more => { if (more && el.isConnected) again(); }); };
  function tiles(host) {
    if (host.firstElementChild) return;
    host.innerHTML = `<div class="lib-acts"><button type="button" class="hot" id="plNew">${ico("plus")}New playlist</button><span class="note"></span></div><div class="pl-tiles"></div><div class="empty" hidden></div>`;
    host.querySelector("#plNew").onclick = () => named("New playlist", "Create", {}, async name => { const id = await my.create(name); location.hash = "#/library/playlist/" + id; });
    const box = host.querySelector(".pl-tiles"), none = host.querySelector(".empty");
    follow(host, function paint() {
      const l = sorted(); host.querySelector(".note").textContent = l.length ? l.length === 1 ? "1 playlist" : l.length + " playlists" : "";
      none.hidden = !!l.length; none.innerHTML = my.failed() ? esc(my.failed()) : my.waiting() && navigator.onLine ? "Loading…" : "<b>No playlists yet</b><br>Make one, then add songs from your library, from a post's menu or by pasting a link. Only you can see it unless you put it on your profile.";
      drawTiles(box, l, p => "#/library/playlist/" + p.id, p => p.shown ? " · Shared" : "", paint);
    });
  }
  /* The ones someone shows on their profile. */
  async function shownBy(host, who) {
    const mine = who === app.me; host.innerHTML = `<div class="pl-tiles"></div><div class="empty">Loading…</div>`; const box = host.querySelector(".pl-tiles"), none = host.querySelector(".empty");
    const draw = l => { none.hidden = !!l.length; none.textContent = mine ? "Nothing here yet. Open a playlist in your library and choose Show on my profile." : "No playlists yet."; drawTiles(box, l, p => `${app.profileHref(who)}/playlist/${encodeURIComponent(p.id)}`, () => "", () => draw(l)); };
    if (mine) return void follow(host, () => { if (my.waiting() && navigator.onLine && !my.mine.size) return; draw(sorted().filter(p => p.shown)); });
    try { const got = await app.getDocs(app.query(app.collection(app.db, "users", who, "playlists"), app.where("shown", "==", true))); draw(got.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => app.ms(b.changedAt) - app.ms(a.changedAt))); }
    catch (e) { none.textContent = app.errText(e); }
  }

  /* ---- small windows ---- */
  async function named(title, button, was, done) {
    const about = "about" in was, d = await app.dialog(title, `<form class="sf-form"><label>Name<input id="plName" maxlength="120" value="${esc(was.name || "")}" autocomplete="off" required></label>${about ? `<label>About it (optional)<textarea id="plAbout" rows="3" maxlength="300">${esc(was.about)}</textarea></label>` : ""}<p class="msg bad" role="status"></p><button class="big hot">${button}</button></form>`);
    d.$("#plName").focus();
    d.$("form").onsubmit = async ev => { ev.preventDefault(); const b = d.$("button.big"); b.disabled = true; try { await done(d.$("#plName").value, about ? d.$("#plAbout").value : ""); d.close(); } catch (e) { d.$(".msg").textContent = app.errText(e); b.disabled = false; } };
  }
  const tick = (is, title, attr) => `<button type="button" class="keep-ic" ${attr} aria-pressed="${is}" aria-label="${esc((is ? "Take out " : "Add ") + title)}">${ico(is ? "check" : "plus")}</button>`;
  /* Add to playlist: which one? */
  async function pick(song) {
    const d = await app.dialog("Add to playlist", `<div class="pl-win"><p class="pl-song">${esc(song.title || "Untitled")}</p><form class="pl-quick" id="plQuick"><input id="plName" maxlength="120" placeholder="New playlist" aria-label="Name a new playlist" autocomplete="off"><button class="hot">Create</button></form><input type="search" id="plFind" placeholder="Find a playlist" aria-label="Find a playlist" autocomplete="off" hidden><div class="pl-list" id="plPicks"></div></div>`);
    const box = d.$("#plPicks"), find = d.$("#plFind"), paint = () => {
      const l = sorted(), w = find.value.trim().toLowerCase(), some = l.filter(p => nameOf(p).toLowerCase().includes(w)); find.hidden = l.length < 9;
      app.repaint(box, some.map(p => { const is = my.has(p.id, song); return `<button type="button" class="pl-pick" data-key="${esc(p.id)}" data-pick="${esc(p.id)}" aria-pressed="${is}"><span class="lib-what"><b>${esc(nameOf(p))}</b><small>${many(keysOf(p).length)}</small></span>${ico(is ? "check" : "plus")}</button>`; }).join("") || `<div class="empty">${w ? "Nothing matches that." : my.waiting() && navigator.onLine ? "Loading…" : "You haven't made one yet. Name it above."}</div>`);
    };
    find.oninput = paint; follow(box, paint);
    box.onclick = ev => { const b = ev.target.closest("[data-pick]"); if (b) rows.act(b, () => my.has(b.dataset.pick, song) ? my.remove(b.dataset.pick, keyOf(song.id)) : my.add(b.dataset.pick, song)); };
    d.$("#plQuick").onsubmit = ev => { ev.preventDefault(); const i = d.$("#plName"), name = i.value.trim(); rows.act(ev.target.querySelector("button"), async () => { await my.create(name, song); i.value = ""; return `Added to ${name}.`; }); };
  }
  /* Songs from my library, a search or a link, straight into this one. Apple is only asked when someone presses for it. */
  async function addSongs(id) {
    const d = await app.dialog("Add songs", `<div class="pl-win"><form id="plSeek"><input type="search" id="plFind" maxlength="100" placeholder="Search songs" aria-label="Search songs" autocomplete="off" enterkeyhint="search"></form><button type="button" class="link" id="plLink" aria-expanded="false">Paste a link instead</button>${rows.linkForm("Add to playlist")}<div class="pl-list" id="plFrom"></div><div id="plEvery"></div></div>`);
    let have = [], every = null; const box = d.$("#plFrom"), far = d.$("#plEvery"), find = d.$("#plFind"), pool = new Map();
    const line = (s, title, by) => { pool.set(s.id, s); return `<div class="pl-from" data-key="${esc(s.id)}"><span class="lib-what"><b>${esc(title)}</b><small>${esc(by || " ")}</small></span>${tick(my.has(id, s), title, `data-put="${esc(s.id)}"`)}</div>`; };
    const paint = () => {
      if (!box.isConnected) return; const said = find.value.replace(/\s+/g, " ").trim(), w = said.toLowerCase().split(" ").filter(Boolean), l = have.filter(s => !rows.isGone(s) && w.every(x => `${rows.titleOf(s)} ${rows.artistOf(s)}`.toLowerCase().includes(x)));
      if (every && every.words !== said) every = null;
      app.repaint(box, l.slice(0, 60).map(s => { const e = s.link && app.embedOf(s.link); return line(plain(s), rows.titleOf(s), e ? app.homeOf(e) : rows.artistOf(s)); }).join("") + (l.length > 60 ? '<p class="note" data-key="more">Search to find the rest.</p>' : "")
        || `<div class="empty">${w.length ? "Nothing in your library matches." : "Your library is empty. Search for a song above, or paste a link."}</div>`);
      const near = new Set(l.slice(0, 60).map(s => s.id)), part = (key, name, all, list = all.filter(x => !near.has(x.s.id))) => list.length ? `<section data-key="${key}"><h3>${name}</h3>${list.map(x => line(x.s, x.title, x.by)).join("")}</section>` : "";
      app.repaint(far, !w.length ? "" : !every ? `<button type="button" id="plWide" data-key="wide">${ico("search")}<span>Search everywhere for “${esc(said)}”</span></button><p class="note" data-key="note">Looks on Song Pool, then in Apple Music's catalogue. Apple sees what you search for.</p>` : !every.got ? '<div class="empty" data-key="wait">Searching…</div>'
        : part("ours", "On Song Pool", every.got.ours) + part("theirs", every.got.name || "All music", every.got.theirs) + (every.got.says ? `<div class="empty" data-key="says">${esc(every.got.says)}</div>` : every.got.ours.length || every.got.theirs.length ? "" : `<div class="empty" data-key="none">Nothing found for “${esc(said)}”.</div>`));
      rows.look(l.slice(0, 60).map(s => ({ owner: s.owner, link: "-" }))).then(more => { if (more) paint(); });
    };
    const wide = async () => {
      const said = find.value.replace(/\s+/g, " ").trim(); if (!said || (every && every.words === said && !(every.got && every.got.says))) return; const mine = every = { words: said, got: null }; paint();
      try { mine.got = await app.findSongs(said); } catch (e) { mine.got = { ours: [], theirs: [], says: app.errText(e) }; } paint();
    };
    find.oninput = paint; d.$("#plSeek").onsubmit = ev => { ev.preventDefault(); wide(); }; follow(box, paint); rows.listen(l => { have = l; paint(); }); rows.wireLink(d.$, d.$("#plLink"), s => my.add(id, s));
    d.$(".pl-win").addEventListener("click", ev => {
      if (ev.target.closest("#plWide")) return void wide();
      const b = ev.target.closest("[data-put]"), s = b && pool.get(b.dataset.put); if (s) rows.act(b, () => my.has(id, s) ? my.remove(id, keyOf(s.id)) : my.add(id, plain(s)));
    });
    if (matchMedia("(hover:hover)").matches) find.focus();
  }

  /* ---- dragging: a finger, a mouse or the arrow keys. drop(key, before) puts it in front of another, or last. ---- */
  function wireDrag(list, state, drop) {
    const all = () => [...list.children].filter(r => r.dataset.key), slide = (row, before) => { try { list.moveBefore(row, before); } catch (_) { list.insertBefore(row, before); } }; /* only the dragged one moves */
    let d = null, frame = 0;
    const shift = () => {
      const by = d.y - d.from + scrollY - d.top, mid = d.tops[d.i] + d.high[d.i] / 2 + by; d.row.style.transform = `translateY(${by}px)`;
      let to = 0; d.rows.forEach((r, i) => { if (i !== d.i && d.tops[i] + d.high[i] / 2 < mid) to++; }); d.to = to;
      d.rows.forEach((r, i) => { if (i !== d.i) r.style.transform = i > d.i && i <= to ? `translateY(${-d.high[d.i]}px)` : i < d.i && i >= to ? `translateY(${d.high[d.i]}px)` : ""; });
    };
    const roll = () => { if (!d) return; const edge = 130, by = d.y < edge ? (d.y - edge) / 9 : d.y > innerHeight - edge ? (d.y - innerHeight + edge) / 9 : 0; if (by) { scrollBy({ top: by, behavior: "instant" }); shift(); } frame = requestAnimationFrame(roll); };
    const end = keep => {
      if (!d) return; cancelAnimationFrame(frame); const { row, rows: l, i, to } = d; d = null; l.forEach(r => { r.style.transform = ""; r.classList.remove("held"); }); list.classList.remove("sorting"); state.busy = false;
      if (!keep || to === i) return state.paint(); const before = l.filter(r => r !== row)[to] || null; slide(row, before); drop(row.dataset.key, before && before.dataset.key);
    };
    list.addEventListener("pointerdown", ev => {
      const g = ev.target.closest("[data-grip]"); if (!g || ev.button || d) return; const row = g.closest("[data-key]"), l = all(); ev.preventDefault(); g.focus({ preventScroll: true }); g.setPointerCapture(ev.pointerId);
      d = { row, rows: l, i: l.indexOf(row), to: l.indexOf(row), y: ev.clientY, from: ev.clientY, top: scrollY, tops: l.map(r => r.offsetTop), high: l.map(r => r.offsetHeight), id: ev.pointerId }; state.busy = true; row.classList.add("held"); list.classList.add("sorting"); frame = requestAnimationFrame(roll);
    });
    list.addEventListener("pointermove", ev => { if (d && ev.pointerId === d.id) { d.y = ev.clientY; shift(); } });
    list.addEventListener("pointerup", ev => { if (d && ev.pointerId === d.id) end(true); }); for (const t of ["pointercancel", "lostpointercapture"]) list.addEventListener(t, ev => { if (d && ev.pointerId === d.id) end(false); });
    list.addEventListener("keydown", ev => {
      const g = ev.target.closest("[data-grip]"); if (g && d && ev.key === "Escape") { ev.stopPropagation(); return end(false); } if (!g || d || !/^Arrow(Up|Down)$/.test(ev.key)) return; ev.preventDefault();
      const l = all(), row = g.closest("[data-key]"), i = l.indexOf(row), to = i + (ev.key === "ArrowUp" ? -1 : 1); if (to < 0 || to >= l.length) return;
      const before = l.filter(r => r !== row)[to] || null; slide(row, before); g.focus(); row.scrollIntoView({ block: "nearest", behavior: "instant" }); drop(row.dataset.key, before && before.dataset.key);
    });
  }

  /* ---- one playlist ---- */
  function open(box, who, id) {
    const mine = who === app.me, tag = who + "/" + id; let p = mine ? null : others.get(tag) || null, gone = "", shown = PAGE, people = {}, off = () => {};
    box.innerHTML = `<div class="lib pl"><div class="pl-head" id="plHead"></div>
      <div class="lib-acts" id="plActs" hidden><button type="button" class="hot" data-alplay>${app.icons.play}Play</button><button type="button" id="plShuffle" aria-label="Shuffle">${app.icons.shuffle}<span>Shuffle</span></button>${mine ? `<button type="button" id="plAdd" aria-label="Add songs">${ico("plus")}<span>Add<i> songs</i></span></button>` : ""}<span class="pl-menu" id="plMenu"></span></div>
      <p class="note pl-mix" id="plMix" hidden></p><div class="lib-list" id="plList"><div class="empty">Loading…</div></div><button type="button" class="lib-more" id="plAll" hidden>Show more</button><span class="sr-only" role="status" id="plSays"></span></div>`;
    const $ = s => box.querySelector(s), list = $("#plList"), state = { busy: false, paint: () => paint() };
    const grip = s => mine ? `<button type="button" class="pl-grip" data-grip aria-label="${esc("Move " + rows.titleOf(s))}. Drag, or use the up and down arrow keys">${ico("grip")}</button>` : "";
    const row = s => rows.rowHTML(s, { key: s.key, first: grip(s), play: { q: "playlist", owner: who, id }, drop: mine ? `<button type="button" class="small" data-plout="${esc(s.key)}">Remove</button>` : "",
      own: app.keepBtn(plain(s)) + app.listBtn(plain(s)) + (mine ? `<button type="button" data-pltop="${esc(s.key)}">Move to top</button><button type="button" data-plout="${esc(s.key)}">Remove from playlist</button>` : "") });
    function paint() {
      if (!list.isConnected || state.busy) return;
      if (mine) p = my.mine.get(id) || null;
      if (!p) { $("#plActs").hidden = true; const wait = mine ? my.waiting() && navigator.onLine : !gone; app.repaint($("#plHead"), ""); return app.repaint(list, `<div class="empty">${wait ? "Loading…" : `<b>${esc(gone || my.failed() || "That playlist isn't there any more.")}</b><br><a href="${mine ? "#/library/playlists" : esc(app.profileHref(who))}">${mine ? "Go to your playlists" : "Go to their profile"}</a>`}</div>`); }
      const l = songsOf(p, mine ? my.keys(p) : keysOf(p)).filter(s => mine || !rows.isGone(s)), some = l.slice(0, shown), about = words(p.about, 300).trim(), goes = l.filter(s => !s.link || rows.playable(s)).length, face = l.find(s => { const x = rows.read(s); return x && app.coverOf(x); });
      app.repaint($("#plHead"), `<span class="pl-cover">${cover(face)}</span><div class="pl-words"><h1>${esc(nameOf(p))}</h1><small>${mine ? "" : `<a href="${esc(app.profileHref(who))}">${esc(app.nameOf(who, people))}</a> · `}${many(l.length)}${mine ? p.shown ? " · On your profile" : " · Only you can see this" : ""}</small></div>${about ? `<p>${esc(about)}</p>` : ""}`);
      app.repaint($("#plMenu"), app.moreMenu("More about this playlist", `${mine ? `<button type="button" data-pldo="edit">Edit details</button><button type="button" data-pldo="show">${p.shown ? "Take off my profile" : "Show on my profile"}</button>` : ""}${!mine || p.shown ? '<button type="button" data-pldo="link">Copy link</button>' : ""}${mine ? '<button type="button" class="danger" data-pldo="drop">Delete playlist</button>' : ""}`));
      $("#plActs").hidden = false; $("[data-alplay]").hidden = $("#plShuffle").hidden = !some.some(rows.playable); $("#plAll").hidden = l.length <= shown;
      $("#plMix").hidden = !goes || goes === l.length; $("#plMix").textContent = `Play skips ${app.tube ? "" : "the ones from Apple Music, and "}whole albums, playlists and artists. Press one to play it by itself.`;
      app.repaint(list, some.map(row).join("") || `<div class="empty">${mine ? "<b>Nothing in it yet</b><br>Press Add, or choose Add to playlist in any song's menu." : "Nothing in it yet."}</div>`);
      app.wirePlayer(list); rows.look(some).then(more => { if (more) paint(); });
    }
    const plays = () => { const keys = new Set(songsOf(p, mine ? my.keys(p) : keysOf(p)).filter(rows.playable).map(s => s.key)); return [...list.children].filter(r => keys.has(r.dataset.key)).map(r => r.querySelector("[data-playbtn],.xs-go")).filter(Boolean); };
    $("[data-alplay]").onclick = () => { const b = list.querySelector(".lib-row.now :is([data-playbtn],.xs-go)") || plays()[0]; if (b) app.play(b); }; $("#plShuffle").onclick = () => { if (plays().length) app.shuffle(plays()); };
    $("#plAll").onclick = () => { shown += PAGE; paint(); }; if (mine) $("#plAdd").onclick = () => addSongs(id);
    /* key goes in front of before, or after the last one on show */
    const put = (key, before) => { const l = my.keys(p).filter(k => k !== key), last = [...list.children].filter(r => r.dataset.key && r.dataset.key !== key).pop(), to = before ? l.indexOf(before) : last ? l.indexOf(last.dataset.key) + 1 : 0; $("#plSays").textContent = `Moved to ${to + 1} of ${l.length + 1}.`; my.move(id, key, to).catch(e => { console.error(e); app.toast(app.errText(e), true); }); };
    if (mine) wireDrag(list, state, put);
    box.firstElementChild.addEventListener("click", ev => {
      const b = ev.target.closest("button"), d = b ? b.dataset : {}, shut = () => { const m = b.closest("details"); if (m) m.open = false; };
      if (d.plout) return void rows.act(b, () => my.remove(id, d.plout));
      if (d.pltop) { shut(); const r = [...list.children].find(x => x.dataset.key === d.pltop); if (r) { const to = [...list.children].find(x => x.dataset.key && x !== r); if (to && r !== list.children[0]) put(d.pltop, to.dataset.key); } return; }
      if (d.pldo === "edit") { shut(); return void named("Edit details", "Save", { name: nameOf(p), about: words(p.about, 300) }, (n, a) => my.details(id, n, a)); }
      if (d.pldo === "show") { shut(); return void rows.act(b, () => my.show(id, !p.shown)); }
      if (d.pldo === "link") { shut(); return void app.people([who]).then(m => app.copy(app.listLink(who, m, id))); }
      if (d.pldo === "drop") { if (!app.confirmClick(b, "Delete it?")) return; const name = nameOf(p); location.hash = "#/library/playlists"; return void my.drop(id).then(() => app.toast(`${name} is deleted. Its songs are still where they were.`), e => app.toast(app.errText(e), true)); }
      rows.pressed(ev);
    });
    if (mine) off = follow(list, paint);
    else { paint(); app.people([who]).then(m => { people = m; paint(); }).catch(() => {}); off = app.onSnapshot(app.doc(app.db, "users", who, "playlists", id), s => { p = s.exists() ? { id, ...s.data() } : null; if (p && !isMap(p.songs)) p.songs = {}; others.set(tag, p); gone = p ? "" : "That playlist isn't there any more."; paint(); }, e => { p = null; others.delete(tag); gone = e.code === "permission-denied" ? "That playlist is private, or it's been deleted." : app.errText(e); paint(); }); }
    return () => off();
  }
  /* What plays after a press in one: the whole of it, in order. */
  async function queue(meta, src) { const p = meta.owner === app.me ? my.mine.get(meta.id) : others.get(meta.owner + "/" + meta.id); return p ? rows.queueOf(songsOf(p, meta.owner === app.me ? my.keys(p) : keysOf(p)), src) : []; }
  return { open, tiles, shownBy, pick, queue, stop() { my.stop(); on.clear(); others.clear(); } };
}
