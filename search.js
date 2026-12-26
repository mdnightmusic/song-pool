/* Finding songs, albums, artists and people. Song Pool's own come first, then Apple Music's, through Apple's free public
   search. It's asked from the person's own device, and only names and links are used: no covers, no previews. Nothing of
   Apple's is kept but the link and name of something someone chooses to keep. */
const APPLE = "https://itunes.apple.com/", MINUTE = 6e4, MOST = 18, ALL = "song,album,musicArtist"; /* Apple allows about 20 a minute */
/* Whose shop to look in: the country in the browser's language, or America's. */
export function region(langs) { for (const l of langs || []) { const m = /[-_]([A-Za-z]{2})(?:$|[-_])/.exec(String(l)); if (m) return m[1].toUpperCase(); } return "US"; }
/* "media=music" is left out on purpose: with it, Apple sends iPhones off to its Music app and the search fails. */
export const searchAt = (words, kind, country) => APPLE + "search?" + new URLSearchParams({ term: words, entity: kind || ALL, limit: 50, country });
export const insideAt = (id, kind, country) => APPLE + "lookup?" + new URLSearchParams({ id, entity: kind, limit: kind === "song" ? 200 : 60, ...(kind === "album" ? { sort: "recent" } : {}), country });
const text = (v, most = 200) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, most) : "", number = v => /^\d{1,15}$/.test(String(v)) ? String(v) : "", count = v => Number.isInteger(v) && v > 0 ? v : 0;
function linkOf(v) { try { const u = new URL(String(v)); if (u.protocol !== "https:" || u.hostname !== "music.apple.com") return ""; const i = u.searchParams.get("i"); return u.origin + u.pathname + (/^\d+$/.test(i || "") ? "?i=" + i : ""); } catch (_) { return ""; } }
/* One of theirs, as ours: { kind, id, title, by, link, clean … }, or null. */
function one(r) {
  if (!r || typeof r !== "object") return null; const by = text(r.artistName), artist = number(r.artistId); let x = null;
  if (r.wrapperType === "track" && r.kind === "song") x = { kind: "song", id: number(r.trackId), title: text(r.trackName), by, artist, album: text(r.collectionName), link: linkOf(r.trackViewUrl), clean: r.trackExplicitness === "cleaned", plays: r.isStreamable !== false, place: count(r.discNumber) * 1000 + count(r.trackNumber) };
  else if (r.wrapperType === "collection" && r.collectionType === "Album") x = { kind: "album", id: number(r.collectionId), title: text(r.collectionName), by, artist, link: linkOf(r.collectionViewUrl), clean: r.collectionExplicitness === "cleaned", year: (/^\d{4}/.exec(text(r.releaseDate)) || [""])[0], songs: count(r.trackCount) };
  else if (r.wrapperType === "artist" && r.artistType === "Artist") x = { kind: "musicArtist", id: artist, title: by, by: "", artist, link: linkOf(r.artistLinkUrl || r.artistViewUrl), clean: false };
  return x && x.id && x.title && x.link ? x : null;
}
const same = x => x.kind + "\n" + (x.kind === "musicArtist" ? x.id : x.title + "\n" + x.by).toLowerCase();
/* Which of two copies to show: the original over a clean one, one that plays, then the fullest. */
const better = (x, y) => (y.clean - x.clean) || (x.plays !== false) - (y.plays !== false) || (x.songs || 0) - (y.songs || 0);
/* What came back. The same thing twice is listed once, the better copy in the first one's place. */
export function read(data) {
  const good = (data && Array.isArray(data.results) ? data.results : []).map(one).filter(Boolean), best = new Map();
  for (const x of good) { const had = best.get(same(x)); if (!had || better(x, had) > 0) best.set(same(x), x); }
  return [...best.values()];
}
/* By kind, whichever Apple put first coming first: it knows whether the words sound more like an album or an artist. */
export function groups(list) { const m = new Map(); for (const x of list) m.set(x.kind, [...(m.get(x.kind) || []), x]); return [...m]; }
/* Asks Apple, once for each question, and never more often than it allows. */
export function apple({ get = (u, o) => fetch(u, o), now = Date.now, country = "US" } = {}) {
  const known = new Map(), asked = []; let where = country;
  const busy = () => new Error("That's a lot of searching. Apple lets us look again in a minute."), down = () => new Error("Apple's search isn't answering just now. Try again soon.");
  async function ask(make) {
    const url = make(where); if (known.has(url)) return known.get(url);
    while (asked.length && now() - asked[0] > MINUTE) asked.shift(); if (asked.length >= MOST) throw busy(); asked.push(now());
    let r, d; try { r = await get(url, { credentials: "omit", referrerPolicy: "no-referrer" }); } catch (_) { throw new Error("Couldn't reach Apple Music's search. Check your connection and try again."); }
    if (r.status === 400 && where !== "US") { where = "US"; return ask(make); } /* a country Apple has no shop in */
    if (r.status === 403 || r.status === 429) { while (asked.length < MOST) asked.push(now()); throw busy(); }
    if (!r.ok) throw down(); try { d = await r.json(); } catch (_) { throw down(); }
    if (known.size > 200) known.delete(known.keys().next().value); known.set(url, d); return d;
  }
  /* An album or an artist, and what's in it: { it, list }. */
  async function inside(id, kind) {
    const d = await ask(c => insideAt(number(id), kind, c)), it = (d && Array.isArray(d.results) ? d.results : []).map(one).find(x => x && x.id === number(id) && x.kind !== kind) || null;
    const list = kind === "album" ? read(d).filter(x => x.kind === "album") : (d && Array.isArray(d.results) ? d.results : []).map(one).filter(x => x && x.kind === "song").sort((a, b) => a.place - b.place);
    return { it, list };
  }
  /* A search sometimes has only the clean copy of an album. The original is in its artist's list, so it takes that place. */
  async function originals(list) {
    const out = [...list], who = [...new Set(out.filter(x => x.kind === "album" && x.clean && x.artist).slice(0, 4).map(x => x.artist))].slice(0, 2);
    await Promise.all(who.map(async a => { const theirs = await inside(a, "album").catch(() => null); if (theirs) out.forEach((x, i) => { const real = x.kind === "album" && x.clean && x.artist === a && theirs.list.find(y => !y.clean && y.title.toLowerCase() === x.title.toLowerCase()); if (real) out[i] = real; }); }));
    return out;
  }
  return { search: async (words, kind) => read(await ask(c => searchAt(words, kind, c))).filter(x => !kind || x.kind === kind), inside, originals, at: () => where };
}
export const tidy = v => String(v || "").replace(/\s+/g, " ").trim().slice(0, 100);
/* Song Pool can only be asked for names that start a certain way, exactly as they're written, so it's asked the likely ways. */
export function starts(words) { const low = words.toLowerCase(), cap = s => s.replace(/(^|\s)\S/g, c => c.toUpperCase()); return [...new Set([words, low, cap(low), low.charAt(0).toUpperCase() + low.slice(1), words.toUpperCase()])]; }

/* The page. rows: the library's way of drawing a song. app.songs and app.members look on Song Pool. */
export function setup(app, rows) {
  const { esc, ico } = app, shop = apple({ country: region(app.langs) }), NAMES = { song: "Songs", album: "Albums", musicArtist: "Artists" }, SOME = { song: 6, album: 4, musicArtist: 3 };
  /* now: what's on the page. ours and theirs are null until they've been found. */
  const now = { words: "", tab: "", ours: null, theirs: null, all: {}, says: "", y: 0, turn: 0 };
  const entry = x => { const e = app.embedOf(x.link); return e && app.keepLink(e, x.by ? `${x.title} by ${x.by}` : x.title); };
  const offline = () => new Error("You're offline. Apple Music's results need a connection.");
  const ask = async (words, kind) => { if (!navigator.onLine) throw offline(); return shop.originals(await shop.search(words, kind)); };

  /* ---- rows ---- */
  const clean = x => x.clean ? " · Clean" : "", go = (icon, x, small) => `<a class="se-go" href="#/search/${x.kind === "album" ? "album" : "artist"}/${x.id}"><i>${ico(icon)}</i><span><b>${esc(x.title)}</b><small>${esc(small)}</small></span></a>`;
  function row(x, at) {
    const s = entry(x); if (!s) return "";
    const named = x.kind === "album" ? go("disc", x, [x.by, x.year].filter(Boolean).join(" · ") + clean(x)) : x.kind === "musicArtist" ? go("user", x, "Artist") : app.card(app.embedOf(x.link), x.title, false, (at === "album" || !x.album || x.album.replace(/ - Single$/, "") === x.title ? x.by : `${x.by} · ${x.album}`) + clean(x));
    return rows.rowHTML(s, { named, tail: rows.heartBtn(s), own: app.keepBtn(s) + app.listBtn(s) });
  }
  const ourRow = s => rows.rowHTML(s, { play: { q: "search" }, tail: rows.heartBtn(s), own: app.keepBtn(s) + app.listBtn(s) });
  const block = (key, name, inner, kind = "", more = "") => `<section class="se-part" data-key="${key}">${name ? `<h2>${name}</h2>` : ""}${kind ? `<div class="se-head"><h3>${kind}</h3>${more}</div>` : ""}<div class="lib-list">${inner}</div></section>`;

  /* ---- searching ---- */
  function open(box, words) {
    const again = !!words && tidy(words) === now.words && now.ours; let wait = 0;
    if (!again) Object.assign(now, { words: "", ours: null, theirs: null, all: {}, says: "", y: 0, tab: "" }, { turn: now.turn + 1 });
    box.innerHTML = `<div class="lib se"><div class="lib-top"><h1>Search</h1></div><form class="se-form" id="seForm" role="search"><input type="search" id="seFind" maxlength="100" placeholder="Songs and artists" aria-label="Search songs, albums, artists and people" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="search">${ico("search")}</form>
      <div class="lib-bar" id="seTabs" hidden><div class="feed-scope" role="group" aria-label="Show">${[["", "All"], ...Object.entries(NAMES)].map(([k, t]) => `<button type="button" data-setab="${k}">${t}</button>`).join("")}</div></div>
      <div id="seOut" aria-live="polite"></div><p class="note se-note">Apple Music's results come from Apple, so Apple sees what you search for.</p></div>`;
    const $ = s => box.querySelector(s), find = $("#seFind"), out = $("#seOut");
    const paint = () => {
      if (!out.isConnected) return; $("#seTabs").hidden = !now.words;
      box.querySelectorAll("[data-setab]").forEach(b => { const on = b.dataset.setab === now.tab; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
      if (!now.words) return app.repaint(out, `<div class="empty"><b>Find something to play</b><br>Songs and people on Song Pool, and any song, album or artist on Apple Music.</div>`);
      const tab = now.tab, ours = now.ours || { people: [], songs: [] }, few = !tab, songs = tab === "" || tab === "song" ? ours.songs.filter(s => !rows.isGone(s)).slice(0, few ? 5 : 40) : [], people = tab === "" || tab === "musicArtist" ? ours.people.slice(0, few ? 3 : 20) : [];
      const list = tab ? now.all[tab] || (now.theirs || []).filter(x => x.kind === tab) : now.theirs || [], shown = groups(list), waiting = `<div class="empty">Searching…</div>`, looking = !now.ours && tab !== "album";
      const mine = people.length || songs.length ? block("ours", "On Song Pool", people.map(app.person).join("") + songs.map(ourRow).join("")) : "";
      const theirs = now.says ? block("theirs", "On Apple Music", `<div class="empty">${esc(now.says)}<br><button type="button" class="small" id="seAgain">Try again</button></div>`) : now.theirs ? shown.map(([kind, l], i) => block("g-" + kind, i ? "" : "On Apple Music", l.slice(0, few ? SOME[kind] : 50).map(x => row(x)).join(""), tab ? "" : NAMES[kind], few && l.length > SOME[kind] ? `<button type="button" class="link" data-setab="${kind}" aria-label="All ${NAMES[kind].toLowerCase()}">See all</button>` : "")).join("") : "";
      app.repaint(out, mine + theirs + (looking || (!now.theirs && !now.says) ? waiting.replace("<div", '<div data-key="wait"') : mine || theirs ? "" : `<div class="empty" data-key="none">Nothing found for “${esc(now.words)}”.</div>`));
      app.wirePlayer(out); rows.look(songs).then(more => { if (more) paint(); });
    };
    /* Only the newest search may fill the page. */
    async function theirs(turn) { now.says = ""; now.theirs = null; paint(); try { const l = await ask(now.words); if (turn === now.turn) now.theirs = l; } catch (e) { if (turn === now.turn) now.says = e.message; } if (turn === now.turn) paint(); }
    async function more(kind) { const turn = now.turn; if (!kind || now.all[kind] || now.says) return; try { const l = await ask(now.words, kind); if (turn === now.turn && l.length) { now.all[kind] = l; paint(); } } catch (_) { /* what was already found stays */ } }
    function run(v) {
      clearTimeout(wait); const words = tidy(v); if (words === now.words) return; const turn = ++now.turn; Object.assign(now, { words, ours: null, theirs: null, all: {}, says: "" });
      history.replaceState(history.state, "", "#/search" + (words ? "/" + encodeURIComponent(words) : "")); if (!words) return paint();
      theirs(turn).then(() => { if (turn === now.turn) more(now.tab); });
      Promise.all([app.members(words), app.songs(words)]).catch(() => [[], []]).then(([people, songs]) => { if (turn === now.turn) { now.ours = { people, songs }; paint(); } });
    }
    find.oninput = () => { clearTimeout(wait); const v = tidy(find.value); if (!v) return run(""); if (v.length > 1) wait = setTimeout(() => run(v), 700); };
    $("#seForm").onsubmit = ev => { ev.preventDefault(); run(find.value); if (!matchMedia("(hover:hover)").matches) find.blur(); };
    box.firstElementChild.addEventListener("click", ev => {
      const b = ev.target.closest("button"); if (b && b.dataset.setab !== undefined) { now.tab = b.dataset.setab; paint(); more(now.tab); if (b.closest(".se-head")) scrollTo({ top: 0, behavior: "instant" }); return; }
      if (b && b.id === "seAgain") return void theirs(now.turn); rows.pressed(ev);
    });
    const off = rows.listen(paint);
    if (words) { find.value = tidy(words); if (again) { paint(); scrollTo({ top: now.y, behavior: "instant" }); } else run(words); } else { paint(); find.focus({ preventScroll: true }); }
    return () => { now.y = scrollY; clearTimeout(wait); off(); };
  }

  /* ---- one album, or one artist ---- */
  function openOne(box, what, id) {
    const album = what === "album"; let got = null, says = "";
    box.innerHTML = `<div class="lib se"><div id="seOne"><div class="empty">Loading…</div></div></div>`; const out = box.querySelector("#seOne");
    const paint = () => {
      if (!out.isConnected) return; const it = got && got.it, s = it && entry(it);
      if (!s) return app.repaint(out, says || got ? `<div class="empty"><b>${esc(says || `Apple Music doesn't have that ${what} any more.`)}</b><br>${says ? '<button type="button" class="small" id="seAgain">Try again</button>' : '<a href="#/search">Search again</a>'}</div>` : `<div class="empty">Loading…</div>`);
      const e = app.embedOf(it.link), n = got.list.length;
      app.repaint(out, `<div class="se-one" data-key="head"><span class="se-face">${ico(album ? "disc" : "user")}</span><div class="pl-words"><h1>${esc(it.title)}</h1><small>${album ? `${it.artist ? `<a href="#/search/artist/${it.artist}">${esc(it.by)}</a>` : esc(it.by)}${it.year ? " · " + it.year : ""}${n ? ` · ${n === 1 ? "1 song" : n + " songs"}` : ""}${clean(it)}` : "Artist on Apple Music"}</small></div></div>
        <div class="lib-row theirs se-play" data-key="play">${app.card(e, album ? "Play album" : "Top songs")}${rows.heartBtn(s)}${app.moreMenu("More about " + it.title, app.keepBtn(s) + app.listBtn(s) + rows.linkMenu(e))}</div>
        ${n ? `<div class="lib-list" data-key="in">${got.list.map(x => row(x, what)).join("")}</div>` : `<div class="empty" data-key="none">${album ? "Its songs aren't listed. Play it above." : "No albums listed."}</div>`}`);
    };
    async function load() { says = ""; got = null; paint(); try { if (!navigator.onLine) throw offline(); got = await shop.inside(id, album ? "song" : "album"); } catch (e) { says = e.message; } paint(); }
    box.firstElementChild.addEventListener("click", ev => { if (ev.target.closest("#seAgain")) return void load(); rows.pressed(ev); });
    const off = rows.listen(paint); load(); return off;
  }
  return {
    open, openOne, queue: src => rows.queueOf((now.ours || { songs: [] }).songs, src),
    /* Songs only, for a playlist's Add songs window: [{ s, title, by }], Song Pool's first. */
    async songs(words) {
      const w = tidy(words), ours = await app.songs(w).catch(() => []); await rows.look(ours); let l = [], says = ""; try { l = await ask(w, "song"); } catch (e) { says = e.message; }
      return { says, ours: ours.filter(s => !rows.isGone(s)).slice(0, 10).map(s => ({ s, title: rows.titleOf(s), by: rows.artistOf(s) })), theirs: l.map(x => ({ s: entry(x), title: x.title, by: x.by + clean(x) })).filter(x => x.s) };
    }
  };
}
