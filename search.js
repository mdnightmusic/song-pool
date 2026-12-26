/* Finding songs, albums, artists and people. Song Pool's own come first, then Apple Music's, through Apple's free public
   search. It's asked from the person's own device. Its covers are shown beside its own badge, as it asks, and nothing of
   Apple's is kept but the link and name of something someone chooses to keep. The songs play from YouTube (finder.js). */
const APPLE = "https://itunes.apple.com/", MINUTE = 6e4, MOST = 18, ALL = "song,album,musicArtist"; /* Apple allows about 20 a minute */
/* Whose shop to look in: the country in the browser's language, or America's. */
export function region(langs) { for (const l of langs || []) { const m = /[-_]([A-Za-z]{2})(?:$|[-_])/.exec(String(l)); if (m) return m[1].toUpperCase(); } return "US"; }
/* "media=music" is left out on purpose: with it, Apple sends iPhones off to its Music app and the search fails. */
export const searchAt = (words, kind, country) => APPLE + "search?" + new URLSearchParams({ term: words, entity: kind || ALL, limit: 50, country });
export const insideAt = (id, kind, country) => APPLE + "lookup?" + new URLSearchParams({ id, entity: kind, limit: kind === "song" ? 200 : 60, ...(kind === "album" ? { sort: "recent" } : {}), country });
const text = (v, most = 200) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, most) : "", number = v => /^\d{1,15}$/.test(String(v)) ? String(v) : "", count = v => Number.isInteger(v) && v > 0 ? v : 0;
function linkOf(v) { try { const u = new URL(String(v)); if (u.protocol !== "https:" || u.hostname !== "music.apple.com") return ""; const i = u.searchParams.get("i"); return u.origin + u.pathname + (/^\d+$/.test(i || "") ? "?i=" + i : ""); } catch (_) { return ""; } }
function coverOf(v) { try { const u = new URL(String(v)); return u.protocol === "https:" && u.hostname.endsWith(".mzstatic.com") ? u.href : ""; } catch (_) { return ""; } }
/* One of theirs, as ours: { kind, id, title, by, link, cover, clean … }, or null. */
function one(r) {
  if (!r || typeof r !== "object") return null; const by = text(r.artistName), artist = number(r.artistId); let x = null;
  if (r.wrapperType === "track" && r.kind === "song") x = { kind: "song", id: number(r.trackId), title: text(r.trackName), by, artist, album: text(r.collectionName), link: linkOf(r.trackViewUrl), clean: r.trackExplicitness === "cleaned", plays: r.isStreamable !== false, secs: Math.round(count(r.trackTimeMillis) / 1000), place: count(r.discNumber) * 1000 + count(r.trackNumber) };
  else if (r.wrapperType === "collection" && r.collectionType === "Album") x = { kind: "album", id: number(r.collectionId), title: text(r.collectionName), by, artist, link: linkOf(r.collectionViewUrl), clean: r.collectionExplicitness === "cleaned", year: (/^\d{4}/.exec(text(r.releaseDate)) || [""])[0], songs: count(r.trackCount) };
  else if (r.wrapperType === "artist" && r.artistType === "Artist") x = { kind: "musicArtist", id: artist, title: by, by: "", artist, link: linkOf(r.artistLinkUrl || r.artistViewUrl), clean: false };
  if (x) x.cover = coverOf(r.artworkUrl100); return x && x.id && x.title && x.link ? x : null;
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
  /* An artist's songs, the most played first. */
  const top = async id => read(await ask(c => insideAt(number(id), "song", c))).filter(x => x.kind === "song" && x.artist === number(id)).slice(0, 10);
  /* A search sometimes has only the clean copy of an album. The original is in its artist's list, so it takes that place. */
  async function originals(list) {
    const out = [...list], who = [...new Set(out.filter(x => x.kind === "album" && x.clean && x.artist).slice(0, 4).map(x => x.artist))].slice(0, 2);
    await Promise.all(who.map(async a => { const theirs = await inside(a, "album").catch(() => null); if (theirs) out.forEach((x, i) => { const real = x.kind === "album" && x.clean && x.artist === a && theirs.list.find(y => !y.clean && y.title.toLowerCase() === x.title.toLowerCase()); if (real) out[i] = real; }); }));
    return out;
  }
  /* Just the one thing a link is for. */
  const single = async id => (d => (d && Array.isArray(d.results) ? d.results : []).map(one).find(x => x && x.id === number(id)) || null)(await ask(c => APPLE + "lookup?" + new URLSearchParams({ id: number(id), country: c })));
  return { single, search: async (words, kind) => read(await ask(c => searchAt(words, kind, c))).filter(x => !kind || x.kind === kind), inside, top, originals, at: () => where };
}
export const isLink = v => /^\s*https?:\/\//i.test(String(v || ""));
export const tidy = v => String(v || "").replace(/\s+/g, " ").trim().slice(0, isLink(v) ? 1000 : 100);
/* Which of Apple's things a link is for: the number in it. */
export const appleId = link => { try { const u = new URL(link); return number(u.searchParams.get("i")) || number(u.pathname.split("/").pop()); } catch (_) { return ""; } };
/* "@name" is someone here, so Apple isn't asked about it. */
export const named = v => String(v || "").startsWith("@");
/* Song Pool can only be asked for names that start a certain way, exactly as they're written, so it's asked the likely ways. */
export function starts(words) { const low = words.toLowerCase(), cap = s => s.replace(/(^|\s)\S/g, c => c.toUpperCase()); return [...new Set([words, low, cap(low), low.charAt(0).toUpperCase() + low.slice(1), words.toUpperCase()])]; }

/* The page. rows: the library's way of drawing a song. app.songs and app.members look on Song Pool. app.tube: songs play from YouTube. */
export function setup(app, rows) {
  const { esc, ico, photos } = app, shop = apple({ country: region(app.langs) }), NAMES = { song: "Songs", album: "Albums", musicArtist: "Artists" }, TABS = [["", "All"], ["person", "Profiles"], ...Object.entries(NAMES)], SOME = { song: 6, album: 4, musicArtist: 3 };
  /* now: what's on the page. ours and theirs are null until they've been found. link: what a pasted link is for. */
  const now = { words: "", tab: "", ours: null, theirs: null, all: {}, says: "", y: 0, turn: 0, link: null };
  /* song: its name, artist and length in Apple's words, which is what finds it on YouTube. */
  const full = x => x.by ? `${x.title} by ${x.by}` : x.title, embed = x => { const e = app.embedOf(x.link); return e && x.kind === "song" ? { ...e, song: { title: x.title, by: x.by, secs: x.secs } } : e; };
  const entry = x => { const e = embed(x); return e && app.keepLink(e, full(x)); };
  /* What plays on after a press: the songs on the page, as they were last drawn. */
  let onPage = []; const plays = x => x.kind === "song" && (e => !!e && app.queues(e))(embed(x)), following = () => onPage.filter(plays).map(x => app.outItem(embed(x), x.title, x.by, full(x)));
  const ask = async (words, kind) => { if (!navigator.onLine) throw offline(); return shop.originals(await shop.search(words, kind)); }, offline = () => new Error("You're offline. Finding music needs a connection.");

  /* ---- rows ---- */
  const clean = x => x.clean && !app.tube ? " · Clean" : "", /* on YouTube it may not be the clean one */ img = src => `<img src="${esc(src)}" alt="" referrerpolicy="no-referrer" data-bad="nopic">`;
  const picture = x => x.kind === "musicArtist" ? (photos.photoOf(x) || {}).src || "" : x.cover;
  const go = (icon, x, small) => { const src = picture(x); return `<a class="se-go" href="#/search/${x.kind === "album" ? "album" : "artist"}/${x.id}"><i${src ? ' class="art"' : ""}>${src ? img(src) : ico(icon)}</i><span><b>${esc(x.title)}</b><small>${esc(small)}</small></span></a>`; };
  function row(x, at) {
    const s = entry(x); if (!s) return "";
    const named = x.kind === "album" ? go("disc", x, [x.by, x.year].filter(Boolean).join(" · ") + clean(x)) : x.kind === "musicArtist" ? go("user", x, "Artist") : app.card(embed(x), x.title, false, (at === "album" || !x.album || x.album.replace(/ - Single$/, "") === x.title ? x.by : `${x.by} · ${x.album}`) + clean(x), at === "album" ? "" : picture(x), { q: "search" });
    return rows.rowHTML(s, { named, tail: rows.heartBtn(s), own: app.keepBtn(s) + app.listBtn(s) });
  }
  const ourRow = s => rows.rowHTML(s, { play: { q: "search" }, tail: rows.heartBtn(s), own: app.keepBtn(s) + app.listBtn(s) });
  const block = (key, name, inner, kind = "", more = "", under = "") => `<section class="se-part" data-key="${key}">${name}${kind ? `<div class="se-head"><h3>${kind}</h3>${more}</div>` : ""}<div class="lib-list">${inner}</div>${under}</section>`;
  /* Apple's covers have to sit by its badge. */
  const badge = link => `<a class="se-badge" href="${esc(link)}" target="_blank" rel="noopener noreferrer"><img src="https://toolbox.marketingtools.apple.com/api/v2/badges/listen-on-apple-music/badge/en-us" alt="Listen on Apple Music" referrerpolicy="no-referrer" data-bad="">Apple Music</a>`;
  const appleSearch = () => `https://music.apple.com/${shop.at().toLowerCase()}/search?term=${encodeURIComponent(now.words)}`, ours = "<h2>On Song Pool</h2>", ALL_MUSIC = app.tube ? "All music" : "On Apple Music", theirName = link => `<div class="se-name"><h2>${ALL_MUSIC}</h2>${badge(link)}</div>`;
  /* Who took the photos on show. Their licences ask for it. */
  const credit = p => `<a href="${esc(p.page)}" target="_blank" rel="noopener noreferrer">${esc(p.by)}</a>, ${p.law ? `<a href="${esc(p.law)}" target="_blank" rel="noopener noreferrer">${esc(p.terms)}</a>` : esc(p.terms)}`;
  const credits = l => { const some = l.filter(x => x.kind === "musicArtist" && photos.photoOf(x)); return some.length ? `<details class="se-credit" data-key="credit"><summary>Photo credits</summary>${some.map(x => `<p>${esc(x.title)}: ${credit(photos.photoOf(x))}</p>`).join("")}</details>` : ""; };
  /* Theirs, by kind. */
  function theirBlocks(list, few, link, named = true) {
    const shown = [], html = groups(list).map(([kind, of], i) => { const some = of.slice(0, few ? SOME[kind] : 60), rest = few && of.length > some.length; shown.push(...some); return block("g-" + kind, i ? "" : theirName(link), some.map(x => row(x)).join(""), named ? NAMES[kind] : "", rest ? `<button type="button" class="link" data-setab="${kind}" aria-label="All ${NAMES[kind].toLowerCase()}">See all</button>` : "", credits(some)); }).join("");
    return { html, shown };
  }
  /* Photos come after the names, so nothing waits for them. */
  const dress = (list, paint) => { if (navigator.onLine) photos.look(list.slice(0, 60), paint); };
  const out = (href, t) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${t}</a>`, FROM = app.tube ? `Songs play from YouTube, under ${out("https://www.youtube.com/t/terms", "YouTube's terms")} and ${out("https://policies.google.com/privacy", "Google's privacy policy")}. ` : "", NOTE = `${FROM}Apple finds them, so it sees what you search for. Artist photos come from Wikimedia.`;

  /* ---- a pasted link ---- */
  function linkHTML() {
    const l = now.link; if (!l) return `<div class="empty" data-key="wait">Looking…</div>`; if (l.says) return `<div class="empty" data-key="none">${esc(l.says)}</div>`;
    if (l.x) return theirBlocks([l.x], false, l.x.link, false).html;
    const s = app.keepLink(l.e, l.name);
    return block("link", l.e.name === "Apple Music" ? `<div class="se-name"><h2>On Apple Music</h2>${badge(l.e.page)}</div>` : `<h2>On ${esc(l.e.name)}</h2>`, rows.rowHTML(s, { named: app.card(l.e, l.name, false, l.name ? app.kindOf(l.e) : "", l.cover), tail: rows.heartBtn(s), own: app.keepBtn(s) + app.listBtn(s) }), "", "", `<label class="se-call">Name it for your library<input type="text" id="seCall" maxlength="120" value="${esc(l.name)}" placeholder="Song and artist" autocomplete="off"></label>`);
  }
  async function readLink(turn, paint) {
    const s = app.songIn(now.words), mine = () => turn === now.turn; if (!s) { now.link = { says: app.shortHelp(now.words) || "That isn't a link from YouTube, Spotify, Apple Music or SoundCloud." }; return paint(); }
    const l = { e: s.e, name: app.nameIn(s.e), cover: "", x: null }; now.link = null; paint();
    if (navigator.onLine) try {
      if (s.e.name === "Apple Music") { if (appleId(s.e.page)) l.x = await shop.single(appleId(s.e.page)); }
      else { const d = await photos.shown(s.e); if (d) { l.name = d.title; l.cover = d.cover; } }
    } catch (_) { /* it still plays, just without its name */ }
    if (mine()) { now.link = l; paint(); }
  }

  /* ---- searching ---- */
  function open(box, words) {
    const again = !!words && tidy(words) === now.words && (now.ours || now.link); let wait = 0;
    if (!again) Object.assign(now, { words: "", ours: null, theirs: null, all: {}, says: "", y: 0, tab: "", link: null }, { turn: now.turn + 1 });
    box.innerHTML = `<div class="lib se"><div class="lib-top"><h1>Search</h1></div><form class="se-form" id="seForm" role="search"><input type="search" id="seFind" maxlength="1000" placeholder="Songs or a link" aria-label="Search songs, albums, artists and profiles, or paste a link" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="search">${ico("search")}</form>
      <div class="lib-bar"><div class="feed-scope" id="seTabs" role="group" aria-label="Show" hidden>${TABS.map(([k, t]) => `<button type="button" data-setab="${k}">${t}</button>`).join("")}</div></div>
      <div id="seOut" aria-live="polite"></div><p class="note se-note" id="seNote"></p></div>`;
    const $ = s => box.querySelector(s), find = $("#seFind"), out = $("#seOut");
    const paint = () => {
      if (!out.isConnected) return; const pasted = isLink(now.words); $("#seTabs").hidden = !now.words || pasted; app.repaint($("#seNote"), `<span data-key="n">${!pasted || (now.link && now.link.x) ? NOTE : now.link && now.link.e && now.link.e.name !== "SoundCloud" ? `${now.link.e.name === "YouTube" ? FROM : ""}${now.link.e.name} is asked for this link's name.` : ""}</span>`);
      box.querySelectorAll("[data-setab]").forEach(b => { const on = b.dataset.setab === now.tab; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
      if (!now.words) return app.repaint(out, `<div class="empty"><b>Find something to play</b><br>Any song, album or artist, and profiles on Song Pool by name or @. You can also paste a link from YouTube, Spotify, Apple Music or SoundCloud.</div>`);
      if (pasted) { onPage = now.link && now.link.x ? [now.link.x] : []; app.repaint(out, linkHTML()); app.wirePlayer(out); if (now.link && now.link.x) dress([now.link.x], paint); return; }
      const tab = now.tab, here = now.ours || { people: [], songs: [] }, few = !tab, songs = tab === "" || tab === "song" ? here.songs.filter(s => !rows.isGone(s)).slice(0, few ? 5 : 40) : [], people = tab === "" || tab === "person" ? here.people.slice(0, few ? 3 : 20) : [];
      const list = tab ? now.all[tab] || (now.theirs || []).filter(x => x.kind === tab) : now.theirs || [], says = tab === "person" ? "" : now.says, waiting = `<div class="empty">Searching…</div>`, looking = !now.ours && (!tab || tab === "person" || tab === "song"), asking = !now.theirs && !now.says && tab !== "person";
      const all = (k, t, n, some) => few && n > some.length ? `<button type="button" class="link" data-setab="${k}" aria-label="All ${t.toLowerCase()} on Song Pool">See all</button>` : "";
      const mine = (people.length ? block("ours-people", ours, people.map(app.person).join(""), few ? "Profiles" : "", all("person", "Profiles", here.people.length, people)) : "") + (songs.length ? block("ours", people.length ? "" : ours, songs.map(ourRow).join(""), few ? "Songs" : "", all("song", "Songs", here.songs.length, songs)) : ""), got = says || !list.length ? { html: "", shown: [] } : theirBlocks(list, few, appleSearch(), few);
      const theirs = says ? block("theirs", `<h2>${ALL_MUSIC}</h2>`, `<div class="empty">${esc(says)}<br><button type="button" class="small" id="seAgain">Try again</button></div>`) : got.html;
      onPage = got.shown; app.repaint(out, mine + theirs + (looking || asking ? waiting.replace("<div", '<div data-key="wait"') : mine || theirs ? "" : `<div class="empty" data-key="none">${tab === "person" || named(now.words) ? `Nobody on Song Pool goes by “${esc(now.words)}”.` : `Nothing found for “${esc(now.words)}”.`}</div>`));
      app.wirePlayer(out); rows.look(songs).then(more => { if (more) paint(); }); dress(got.shown, paint);
    };
    /* Only the newest search may fill the page. */
    async function theirs(turn) { now.says = ""; if (named(now.words)) { now.theirs = []; return paint(); } now.theirs = null; paint(); try { const l = await ask(now.words); if (turn === now.turn) now.theirs = l; } catch (e) { if (turn === now.turn) now.says = e.message; } if (turn === now.turn) paint(); }
    async function more(kind) { const turn = now.turn; if (!NAMES[kind] || now.all[kind] || now.says || named(now.words)) return; try { const l = await ask(now.words, kind); if (turn === now.turn && l.length) { now.all[kind] = l; paint(); } } catch (_) { /* what was already found stays */ } }
    function run(v) {
      clearTimeout(wait); const s = app.songIn(v), words = s ? s.e.page : tidy(v); if (words === now.words) return; const turn = ++now.turn; Object.assign(now, { words, ours: null, theirs: null, all: {}, says: "", link: null });
      history.replaceState(history.state, "", "#/search" + (words ? "/" + encodeURIComponent(words) : "")); if (!words) return paint(); if (isLink(words)) return void readLink(turn, paint);
      theirs(turn).then(() => { if (turn === now.turn) more(now.tab); });
      Promise.all([app.members(words), app.songs(words)]).catch(() => [[], []]).then(([people, songs]) => { if (turn === now.turn) { now.ours = { people, songs }; paint(); } });
    }
    find.oninput = () => { clearTimeout(wait); const v = tidy(find.value); if (!v || app.songIn(v)) return run(v); if (v.length > 1) wait = setTimeout(() => run(v), 700); };
    find.onpaste = () => setTimeout(() => run(find.value)); /* nothing more is coming, so there's nothing to wait for */
    $("#seForm").onsubmit = ev => { ev.preventDefault(); run(find.value); if (!matchMedia("(hover:hover)").matches) find.blur(); };
    out.addEventListener("input", ev => { if (ev.target.id === "seCall" && now.link) { now.link.name = ev.target.value; paint(); } });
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
    box.innerHTML = `<div class="lib se"><div id="seOne"><div class="empty">Loading…</div></div><p class="note se-note">${NOTE}</p></div>`; const out = box.querySelector("#seOne");
    const paint = () => {
      if (!out.isConnected) return; const it = got && got.it, s = it && entry(it);
      if (!s) return app.repaint(out, says || got ? `<div class="empty"><b>${esc(says || `Apple Music doesn't have that ${what} any more.`)}</b><br>${says ? '<button type="button" class="small" id="seAgain">Try again</button>' : '<a href="#/search">Search again</a>'}</div>` : `<div class="empty">Loading…</div>`);
      const e = embed(it), n = got.list.length, photo = !album && photos.photoOf(it), face = album ? it.cover.replace("/100x100bb.", "/300x300bb.") : picture(it), rest = album || !n ? null : theirBlocks(got.list, false, it.link, false); onPage = album ? got.list : got.top;
      const can = onPage.some(plays), keep = `${rows.heartBtn(s)}${app.moreMenu("More about " + it.title, app.keepBtn(s) + app.listBtn(s) + rows.linkMenu(e))}`;
      app.repaint(out, `<div class="se-one" data-key="head"><span class="se-face${face ? " art" : ""}${album ? "" : " round"}">${face ? img(face) : ico(album ? "disc" : "user")}</span><div class="pl-words"><h1>${esc(it.title)}</h1><small>${album ? `${it.artist ? `<a href="#/search/artist/${it.artist}">${esc(it.by)}</a>` : esc(it.by)}${it.year ? " · " + it.year : ""}${n ? ` · ${n === 1 ? "1 song" : n + " songs"}` : ""}${clean(it)}` : "Artist"}</small><div class="se-links">${badge(it.link)}</div>${photo ? `<small class="se-by">Photo: ${credit(photo)}</small>` : ""}</div></div>
        ${can ? `<div class="lib-acts se-acts" data-key="acts"><button type="button" class="hot" data-alplay>${app.icons.play}Play</button><button type="button" id="seShuffle">${app.icons.shuffle}Shuffle</button>${keep}</div>` : `<div class="lib-row theirs se-play" data-key="play">${app.card(e, album ? "Play album" : "Top songs", false)}${keep}</div>`}
        ${album ? (n ? `<div class="lib-list" data-key="in">${got.list.map(x => row(x, what)).join("")}</div>` : `<div class="empty" data-key="none">Its songs aren't listed. Play it above.</div>`) : (got.top.length ? `<section class="se-part" data-key="top"><h2>Top songs</h2><div class="lib-list">${got.top.map(x => row(x)).join("")}</div></section>` : "") + (rest ? `<section class="se-part" data-key="albums"><h2>Albums</h2><div class="lib-list">${rest.shown.map(x => row(x)).join("")}</div></section>` : `<div class="empty" data-key="none">No albums listed.</div>`)}`);
      const ap = out.querySelector("[data-alplay]"); if (ap) ap._on = undefined; app.wirePlayer(out); dress([it], paint);
    };
    async function load() { says = ""; got = null; paint(); try { if (!navigator.onLine) throw offline(); const [g, top] = await Promise.all([shop.inside(id, album ? "song" : "album"), album ? [] : shop.top(id).catch(() => [])]); got = { ...g, top }; } catch (e) { says = e.message; } paint(); }
    box.firstElementChild.addEventListener("click", ev => { if (ev.target.closest("#seAgain")) return void load();
      const go = () => [...out.querySelectorAll(".lib-list .xs-go")].filter(b => onPage.some(x => plays(x) && embed(x).src === b.dataset.src)); if (ev.target.closest("[data-alplay]")) { const b = out.querySelector(".lib-list .lib-row.now .xs-go") || go()[0]; if (b) app.play(b); return; } if (ev.target.closest("#seShuffle")) { const l = go(); if (l.length) app.shuffle(l); return; }
      rows.pressed(ev); });
    const off = rows.listen(paint); load(); return off;
  }
  return {
    open, openOne, queue: async src => { const l = following(); return l.some(x => x.src === src) ? l : rows.queueOf((now.ours || { songs: [] }).songs, src); },
    /* Songs only, for a playlist's Add songs window: [{ s, title, by }], Song Pool's first. */
    async songs(words) {
      const w = tidy(words), mine = await app.songs(w).catch(() => []); await rows.look(mine); let l = [], says = ""; try { l = await ask(w, "song"); } catch (e) { says = e.message; }
            return { says, ours: mine.filter(s => !rows.isGone(s)).slice(0, 10).map(s => ({ s, title: rows.titleOf(s), by: rows.artistOf(s) })), theirs: l.map(x => ({ s: entry(x), title: x.title, by: x.by + clean(x) })).filter(x => x.s), name: ALL_MUSIC };
    }
  };
}
