/* The library: songs someone hearted, and ones they kept. Kept in users/<me>/library, where only they can look.
   An entry says which song it is. A Song Pool song is read from its post each time, so one that's been changed or
   deleted shows as it is now. A YouTube, Spotify, Apple Music or SoundCloud one is its link and what the person called it.
     { title, owner, postId, singleId, link, likes: [posts of it I hearted, or "me"], saved, at } */
const PAGE = 40, WEEK = 7 * 864e5, MOST_LIKES = 20, QUEUE = 300;
const PLAYS = "[data-playbtn],.xs-go"; /* what starts a song in a row: ours, and other services' */
const SELF = "me"; /* among the likes: a heart on a song from somewhere else that nobody here has posted. Post ids are longer, so it is never one. */
const FROM = ["Song Pool", "YouTube", "Spotify", "Apple Music", "SoundCloud"];

export function setup(app) {
  const { esc, ico } = app, all = new Map(), songs = new Map(); /* songs: an entry's post or single as it is now, null once it's gone */
  let stopWatch = null, sure = false, page = null, people = {}, filling = false, failed = "", editing = "";
  const view = { tab: "all", sort: "new", from: "", find: "", shown: PAGE };
  const col = () => app.collection(app.db, "users", app.me, "library"), at = id => app.doc(app.db, "users", app.me, "library", id);
  const liked = s => (s.likes || []).length > 0, has = id => !!(all.get(id) || {}).saved;
  const fields = s => Object.fromEntries(["title", "owner", "postId", "singleId", "link"].filter(k => s[k]).map(k => [k, k === "title" ? String(s.title).slice(0, 300) : s[k]]));

  /* ---- what's in it ---- */
  function take(snap) { all.clear(); snap.docs.forEach(d => all.set(d.id, { id: d.id, ...d.data() })); changed(); }
  function changed() { app.changed(); if (page) page(); }
  /* This device's own copy says what's already kept, without asking the database. */
  app.fromDevice(col()).then(s => { if (!stopWatch) take(s); }).catch(() => {});
  function watch() {
    if (stopWatch) return;
    stopWatch = app.onSnapshot(col(), snap => {
      const first = !sure; sure = !snap.metadata.fromCache; failed = ""; take(snap);
      if (first && sure) { filling = true; if (page) page(); fill().catch(e => console.warn("library:", e)).finally(() => { filling = false; if (page) page(); }); }
    }, e => { failed = app.errText(e); stopWatch = null; sure = false; if (page) page(); });
  }
  /* The entry as it is now. The device's copy can be behind another device's. */
  async function now(id) {
    if (!sure) try { const d = await app.getDoc(at(id)); if (d.exists()) all.set(id, { id, ...d.data() }); else all.delete(id); } catch (_) { /* offline */ }
    return all.get(id);
  }
  const wrote = (id, v) => { if (sure) return; if (v) all.set(id, { ...all.get(id), id, ...v }); else all.delete(id); changed(); };
  /* One change at a time, in the order they were pressed: a heart given and taken straight back must end up taken back, however slow the connection. */
  let line = Promise.resolve(); const inLine = f => (...a) => { const p = line.then(() => f(...a)); line = p.catch(() => {}); return p; };
  /* Keeps a song, or takes it out. Hearts stay as they are. Returns what happened, in words. */
  async function keep(s, on) {
    const have = await now(s.id);
    if (on && have && have.saved) { changed(); return "Already in your library."; }
    if (on) { const what = have && have.title ? {} : fields(s); await app.setDoc(at(s.id), { ...what, saved: true, at: app.stamp() }, { merge: true }); wrote(s.id, { ...what, saved: true, at: app.time(Date.now()) }); return "Added to your library."; }
    if (have && liked(have)) { await app.setDoc(at(s.id), { saved: false }, { merge: true }); wrote(s.id, { saved: false }); }
    else { await app.deleteDoc(at(s.id)); wrote(s.id, null); }
    return have && liked(have) ? "Removed. You like this one, so it's still under Liked." : "Removed from your library.";
  }
  /* A heart given or taken back anywhere on Song Pool. */
  async function heart(s, postId, on) {
    const have = await now(s.id);
    if (on) { const what = have && have.title ? {} : fields(s); await app.setDoc(at(s.id), { ...what, likes: app.arrayUnion(postId), at: app.stamp() }, { merge: true }); return wrote(s.id, { ...what, likes: [...new Set([...((have || {}).likes || []), postId])], at: app.time(Date.now()) }); }
    if (have) await unheart(have, postId);
  }
  async function unheart(s, postId) {
    const left = (s.likes || []).filter(x => x !== postId); if (left.length === (s.likes || []).length) return;
    if (!s.saved && !left.length) { await app.deleteDoc(at(s.id)); wrote(s.id, null); } else { await app.updateDoc(at(s.id), { likes: app.arrayRemove(postId) }); wrote(s.id, { likes: left }); }
  }
  /* Songs hearted before there was a library, and any heart that didn't reach it. Looked for once a week at most. */
  async function fill() {
    const mark = app.doc(app.db, "users", app.me, "private", "library"), was = await app.getDoc(mark);
    if (was.exists() && Date.now() - app.ms(was.data().filledAt) < WEEK) return;
    const snap = await app.getDocs(app.query(app.collection(app.db, "posts"), app.where("likes", "array-contains", app.me))); if (snap.metadata.fromCache) return;
    const found = new Map(), hearted = new Set(snap.docs.map(d => d.id)), jobs = [];
    snap.docs.forEach(d => {
      const p = { id: d.id, ...d.data() }, s = app.keepOf(p); if (!s) return;
      const f = found.get(s.id) || { ...s, likes: [], at: 0 }; if (f.likes.length < MOST_LIKES) f.likes.push(d.id); f.at = Math.max(f.at, app.postMs(p)); found.set(s.id, f);
    });
    found.forEach((f, id) => {
      const have = all.get(id);
      if (!have) jobs.push([id, { ...fields(f), likes: f.likes, saved: false, at: app.time(f.at || Date.now()) }]);
      else f.likes.filter(x => !(have.likes || []).includes(x)).forEach(x => jobs.push([id, { likes: app.arrayUnion(x) }]));
    });
    while (jobs.length) { const b = app.writeBatch(app.db); jobs.splice(0, 400).forEach(([id, v]) => b.set(at(id), v, { merge: true })); await b.commit(); }
    for (const s of [...all.values()]) for (const id of s.likes || []) if (id !== SELF && !hearted.has(id) && (await app.getDoc(app.doc(app.db, "posts", id))).exists()) await unheart(all.get(s.id) || s, id);
    await app.setDoc(mark, { filledAt: app.stamp() });
  }

  /* ---- what each one is ---- */
  const theirs = s => s.link ? app.embedOf(s.link) : null, from = s => { const e = theirs(s); return e ? app.homeOf(e) : "Song Pool"; }; /* a song in Apple's catalogue plays from YouTube */
  const titleOf = s => { const e = theirs(s), n = songs.get(s.id); return (n && (n.title || n.fileName)) || s.title || (e ? app.nameIn(e) || app.kindOf(e) : "Untitled"); };
  const ownerOf = s => { const d = songs.get(s.id); return String((d && (d.authorEmail || d.ownerEmail)) || s.owner || "").toLowerCase(); }, artistOf = s => ownerOf(s) ? app.nameOf(ownerOf(s), people) : "";
  const byName = f => (a, b) => f(a).localeCompare(f(b), undefined, { sensitivity: "base", numeric: true }) || app.ms(b.at) - app.ms(a.at);
  const SORT = { new: (a, b) => app.ms(b.at) - app.ms(a.at), title: byName(titleOf), artist: byName(s => artistOf(s) || "\uffff") };
  const kept = () => [...all.values()].filter(s => (s.saved || liked(s)) && (s.link ? theirs(s) : s.postId || s.singleId) && !(s.owner && app.blocked(s.owner)));
  function list() {
    const words = view.find.toLowerCase().split(/\s+/).filter(Boolean);
    return kept().filter(s => (view.tab === "liked" ? liked(s) : view.tab === "saved" ? s.saved : view.tab === "albums" ? isAlbum(s) : true) && (!view.from || from(s) === view.from)
      && (!words.length || (t => words.every(w => t.includes(w)))(`${titleOf(s)} ${artistOf(s)} ${from(s)}`.toLowerCase()))).sort(SORT[view.sort]);
  }
  /* Reads the ones that haven't been looked at yet. True when that changed anything. */
  async function look(some) {
    const ask = some.filter(s => !s.link && !songs.has(s.id)), who = [...new Set(some.map(s => s.owner).filter(o => o && !people[o]))];
    if (!ask.length && !who.length) return false;
    let got = 0;
    await Promise.all([...ask.map(async s => { try { songs.set(s.id, await app.read(s)); got++; } catch (_) { /* offline, and never opened here */ } }),
      who.length && app.people(who).then(p => { who.forEach(o => { if (p[o]) got++; }); people = { ...people, ...p }; })]);
    const late = [...new Set(ask.map(ownerOf).filter(o => o && !people[o]))]; if (late.length) { const p = await app.people(late).catch(() => ({})); people = { ...people, ...p }; got++; }
    return got > 0;
  }
  const isAlbum = s => (e => !!e && e.kind === "album")(theirs(s)), pageOf = s => (e => e ? app.albumPage(e) : "")(theirs(s)); /* one in Apple's catalogue has a page here */
  const playable = s => s.link ? (e => !!e && app.queues(e))(theirs(s)) : songs.get(s.id) && app.srcOf(songs.get(s.id));
  /* What plays after a press in a list: the list, in the order it's in. */
  async function queueOf(entries, src) {
    const l = entries.filter(s => !s.link || playable(s)), i = Math.max(0, l.findIndex(s => s.link ? theirs(s).src === src : songs.get(s.id) && app.srcOf(songs.get(s.id)) === src)), some = l.slice(l.length > QUEUE ? i : 0).slice(0, QUEUE);
    await look(some);
    return some.filter(playable).map(s => { if (s.link) return app.outItem(theirs(s), titleOf(s)); const d = songs.get(s.id); return { src: app.srcOf(d), title: titleOf(s), storagePath: d.storagePath || "", cover: app.coverOf(d), projectId: "", songId: "", trackId: null, label: artistOf(s), singleOwner: ownerOf(s), singleId: d.singleId || s.singleId || "", postId: s.postId || "" }; });
  }
  const queue = src => queueOf(list(), src);

  /* ---- the page ---- */
  const shown = new Map(); /* songs with a heart button on the page, in the library or not */
  const heartBtn = s => { const on = liked(all.get(s.id) || {}); shown.set(s.id, s); return `<button type="button" class="lib-ic${on ? " on" : ""}" data-libheart="${esc(s.id)}" aria-pressed="${on}" aria-label="${esc((on ? "Unlike " : "Like ") + titleOf(s))}">${ico("heart", on)}</button>`; };
  async function hearted(id) {
    const s = all.get(id) || shown.get(id); if (!s) return; const have = all.get(id);
    if (!have || !liked(have)) return void await (s.link ? inLine(heart)(s, SELF, true) : app.like(s.postId, true));
    for (const p of [...have.likes]) { if (p !== SELF) await app.like(p, false); await inLine(async () => { const left = all.get(id); if (left) await unheart(left, p); })(); }
  }
  const linkMenu = e => `<button type="button" data-libcopy="${esc(e.page)}">Copy link</button><a href="${esc(e.page)}" target="_blank" rel="noopener noreferrer">Open in ${esc(e.name)}</a>`;
  const isGone = s => { const d = songs.get(s.id); return !s.link && (d === null || !!(d && !app.srcOf(d))); };
  /* A row, here and in a playlist. o: first (before the cover), play (what the play button queues), named (a form in place of the name), tail (after the name), own (more in its menu), drop (the button on one that's gone). */
  function rowHTML(s, o) {
    const e = theirs(s), title = titleOf(s), d = songs.get(s.id), post = s.postId || (s.likes || []).find(x => x !== SELF), key = esc(o.key || s.id), who = ownerOf(s), first = o.first || "";
    if (isGone(s)) return `<div class="lib-row gone" data-key="${key}">${first}<span class="lib-cover"><span class="emptycover" aria-hidden="true">♪</span></span><div class="lib-what"><b>${esc(title)}</b><small>No longer on Song Pool</small></div>${o.drop || ""}</div>`;
    const menu = app.moreMenu("More about " + title, `${post ? `<button type="button" data-libpost="${esc(post)}">Go to post</button>` : ""}${who && who !== app.me ? `<a href="${esc(app.profileHref(who))}">View profile</a>` : ""}${o.own || ""}${e ? `${o.rename || ""}${linkMenu(e)}` : ""}`);
    if (e) return `<div class="lib-row theirs" data-key="${key}">${first}${o.named || (pageOf(s) ? `<a class="se-go" href="${esc(pageOf(s))}"><i>${ico("disc")}</i><span><b>${esc(title)}</b><small>Album</small></span></a>` : app.card(e, title, false, "", "", o.play))}${o.tail || ""}${menu}</div>`;
    return `<div class="lib-row ours" data-key="${key}">${first}<span class="lib-cover">${app.coverHTML(d || {}, "")}${d ? app.playButton(app.srcOf(d), title, app.coverOf(d), o.play) : ""}</span><div class="lib-what"><b>${esc(title)}</b><small>${esc(artistOf(s) || " ")}</small></div>${o.tail || ""}${menu}</div>`;
  }
  const myRow = s => rowHTML(s, { play: { q: "library" }, tail: heartBtn(s), drop: `<button type="button" class="small" data-libdrop="${esc(s.id)}">Remove</button>`,
    named: editing === s.id ? `<form class="lib-name" data-libname="${esc(s.id)}"><input type="text" maxlength="120" value="${esc(s.title || titleOf(s))}" aria-label="What it's called"><button class="small hot">Save</button></form>` : "",
    rename: `<button type="button" data-librename="${esc(s.id)}">Rename</button>`, own: `${app.listBtn({ ...fields(s), id: s.id, title: titleOf(s) })}${s.saved ? app.keepBtn(s) : ""}` });
  /* Presses every row answers to. True when it was one. */
  function pressed(ev) {
    const t = ev.target, b = t.closest("button"), d = b ? b.dataset : {}, shut = () => { const m = b.closest("details"); if (m) m.open = false; };
    if (d.libpost) { shut(); app.openPost(d.libpost); return true; }
    if (d.libcopy) { shut(); app.copy(d.libcopy); return true; }
    if (d.libheart) { act(b, () => hearted(d.libheart)); return true; }
    const row = t.closest(".lib-row.ours"); if (!row || t.closest("button,a,summary,details,input,form") || String(getSelection() || "")) return false;
    const p = row.querySelector("[data-playbtn]"); if (p) p.click(); return !!p;
  }
  /* A box to paste a link into. done(song) says what happened, in words. */
  const linkForm = says => `<form class="lib-add" id="libForm" hidden><label>Paste a song's link<input type="text" id="libLink" inputmode="url" maxlength="1000" placeholder="From YouTube, Spotify, Apple Music or SoundCloud" autocomplete="off" spellcheck="false"></label><div class="c-out" id="libOut" hidden></div><p class="msg bad" id="libSays" hidden></p><button class="hot">${says}</button></form>`;
  function wireLink($, opener, done) {
    const form = $("#libForm"), link = $("#libLink"), outside = app.wireOutside($("#libOut"), link), says = t => { $("#libSays").textContent = t; $("#libSays").hidden = !t; };
    const show = on => { form.hidden = !on; opener.setAttribute("aria-expanded", on); if (on) link.focus(); else says(""); };
    link.oninput = () => says(""); opener.onclick = () => show(form.hidden);
    form.onsubmit = ev => {
      ev.preventDefault(); const s = app.songIn(link.value);
      if (!s) return says(app.shortHelp(link.value) || "That isn't a song link from YouTube, Spotify, Apple Music or SoundCloud.");
      act(form.querySelector(".hot"), async () => { const t = await done(app.keepLink(s.e, outside.name())); link.value = ""; outside.clear(); show(false); return t; });
    };
  }
  const act = async (b, f) => { b.disabled = true; try { const t = await f(); if (t) app.toast(t); } catch (e) { console.error(e); app.toast(app.errText(e), true); } finally { b.disabled = false; } };
  const NOTHING = {
    all: ["Nothing here yet", "Heart a song anywhere on Song Pool and it shows up here. You can also add a song without liking it, or paste a link from YouTube, Spotify, Apple Music or SoundCloud."],
    liked: ["No liked songs yet", "Heart a song anywhere on Song Pool and it shows up here."],
    saved: ["Nothing saved yet", "Choose Add to library on a song, or add a link. Only you can see what you save."],
    albums: ["No albums yet", "Search for an album, then heart it or choose Add to library in its menu."]
  };
  function open(box, tab) {
    Object.assign(view, { find: "", shown: PAGE }, tab && { tab }); editing = "";
    box.innerHTML = `<div class="lib"><div class="lib-top"><h1>Library</h1><button type="button" id="libAdd" aria-expanded="false">${ico("plus")}<span>Add a link</span></button></div>
      ${linkForm("Add to library")}
      <div class="lib-bar" id="libBar"><div class="feed-scope" role="group" aria-label="Show">${[["all", "All"], ["liked", "Liked"], ["saved", "Saved"], ["albums", "Albums"], ["lists", "Playlists"]].map(([k, t]) => `<button type="button" data-libtab="${k}">${t}</button>`).join("")}</div>
        <div class="lib-tools" id="libTools"><input type="search" id="libFind" placeholder="Search your library" aria-label="Search your library" autocomplete="off"><select id="libFrom" aria-label="Where it's from"></select><select id="libSort" aria-label="Order"><option value="new">Newest</option><option value="title">By title</option><option value="artist">By artist</option></select></div></div>
      <div class="lib-acts" id="libActs"><button type="button" class="hot" data-alplay>${app.icons.play}Play</button><button type="button" id="libShuffle">${app.icons.shuffle}Shuffle</button><span class="note" id="libCount"></span></div>
      <div id="libLists" hidden></div><div id="libAlbums" hidden></div><div class="lib-list" id="libList"><div class="empty">Loading…</div></div><button type="button" class="lib-more" id="libMore" hidden>Show more</button></div>`;
    const $ = s => box.querySelector(s), rows = $("#libList");
    const paint = () => {
      if (!rows.isConnected) return;
      const have = kept(), l = list(), some = l.slice(0, view.shown), places = FROM.filter(f => have.some(s => from(s) === f));
      if (view.from && !places.includes(view.from)) { view.from = ""; return paint(); }
      const lists = view.tab === "lists", albums = view.tab === "albums", covers = albums ? l.filter(pageOf) : []; for (const id of ["libTools", "libAdd", "libList"]) $("#" + id).hidden = lists; $("#libLists").hidden = !lists; if (lists) $("#libForm").hidden = true; $("#libAlbums").hidden = !covers.length;
      box.querySelectorAll("[data-libtab]").forEach(b => { const on = b.dataset.libtab === view.tab; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
      if (lists) { $("#libActs").hidden = $("#libMore").hidden = true; return void app.lists($("#libLists")); }
      $("#libBar").hidden = false; $("#libTools").hidden = !have.length; $("#libFrom").hidden = places.length < 2; $("#libSort").value = view.sort;
      app.repaint($("#libFrom"), `<option value="">Anywhere</option>${places.map(f => `<option>${f}</option>`).join("")}`); $("#libFrom").value = view.from;
      const [head, help] = NOTHING[view.tab], waiting = !sure && !failed && navigator.onLine;
      if (covers.length) app.albumTiles($("#libAlbums"), covers.map(s => ({ link: s.link, title: titleOf(s) })));
      app.repaint(rows, some.length ? some.filter(s => !covers.includes(s)).map(myRow).join("") : failed ? `<p class="msg bad">${esc(failed)}</p>` : filling || waiting ? `<div class="empty">Loading…</div>`
        : view.find || view.from ? `<div class="empty">Nothing matches that.</div>` : `<div class="empty"><b>${head}</b><br>${help}</div>`);
      $("#libActs").hidden = !l.length || albums; $("#libCount").textContent = l.length === 1 ? "1 song" : l.length + " songs";
      const ours = some.some(playable); $("[data-alplay]").hidden = $("#libShuffle").hidden = !ours; $("#libMore").hidden = l.length <= view.shown;
      app.wirePlayer(rows);
      look([...some, ...(view.find || view.sort === "artist" ? have.map(s => ({ owner: s.owner, link: "-" })) : [])]).then(more => { if (more) paint(); });
    };
    wireLink($, $("#libAdd"), one => inLine(keep)(one, true));
    $("#libFind").oninput = ev => { view.find = ev.target.value; view.shown = PAGE; paint(); };
    $("#libFrom").onchange = ev => { view.from = ev.target.value; view.shown = PAGE; paint(); };
    $("#libSort").onchange = ev => { view.sort = ev.target.value; view.shown = PAGE; paint(); };
    $("#libMore").onclick = () => { view.shown += PAGE; paint(); };
    const plays = () => [...rows.children].filter(r => playable(all.get(r.dataset.key) || {})).map(r => r.querySelector(PLAYS)).filter(Boolean);
    $("[data-alplay]").onclick = () => { const on = rows.querySelector(`.lib-row.now :is(${PLAYS})`), b = on || plays()[0]; if (b) app.play(b); };
    $("#libShuffle").onclick = () => { if (plays().length) app.shuffle(plays()); };
    box.firstElementChild.addEventListener("submit", ev => {
      const f = ev.target.closest("[data-libname]"); if (!f) return; ev.preventDefault();
      const id = f.dataset.libname, title = f.querySelector("input").value.trim(); if (!title) return;
      act(f.querySelector("button"), async () => { await app.updateDoc(at(id), { title }); editing = ""; paint(); });
    });
    box.firstElementChild.addEventListener("keydown", ev => { if (ev.key === "Escape" && ev.target.closest("[data-libname]")) { editing = ""; paint(); } });
    box.firstElementChild.addEventListener("click", ev => {
      const t = ev.target, b = t.closest("button"), d = b ? b.dataset : {}, shut = () => { const m = b.closest("details"); if (m) m.open = false; };
      if (d.libtab) { view.tab = d.libtab; view.shown = PAGE; return paint(); }
      if (d.librename) { shut(); editing = d.librename; paint(); const i = rows.querySelector(".lib-name input"); if (i) { i.focus(); i.select(); } return; }
      if (d.libdrop) return act(b, async () => { await app.deleteDoc(at(d.libdrop)); });
      pressed(ev);
    });
    page = paint; watch(); paint();
    return () => { if (page === paint) page = null; };
  }
  /* What playlists share: how a song is read, named and drawn. listen: my library, now and whenever it changes. */
  const rows = { titleOf, artistOf, ownerOf, look, queueOf, rowHTML, heartBtn, linkMenu, isGone, pressed, linkForm, wireLink, act, playable, read: s => songs.get(s.id), listen(f) { const g = () => f(kept().sort(SORT.new)); page = g; watch(); g(); return () => { if (page === g) page = null; }; } };
  return { open, has, keep: inLine(keep), heart: inLine(heart), queue, rows, stop() { if (stopWatch) stopWatch(); stopWatch = null; sure = false; page = null; } };
}
