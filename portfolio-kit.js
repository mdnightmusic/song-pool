/* Ready-made sections, whole starting points, and colour sets for the portfolio editor. Only data: every piece is
   made of the same parts you can add by hand, so anything here can be taken apart and changed.
   eg: sample words. They show in the editor, marked as samples, and never go live until you change them. */
const n = (t, c = {}, s = {}, kids) => ({ t, c, s, ...(kids ? { kids } : {}) }), eg = x => ({ ...x, eg: 1 });
const D = (d, m, t) => ({ d, ...(t ? { t } : {}), ...(m ? { m } : {}) });
const H = (text, lvl = "h2", s = {}) => n("heading", { text, lvl }, s), T = (text, s = {}) => n("text", { text }, s), B = (text, look = "solid", link = "", s = {}) => n("button", { text, look, link }, s);
const box = (kids, s = {}, c = {}) => n("box", c, s, kids), sec = (name, kids, s = {}, inner = "page") => ({ ...n("section", { inner }, s, kids), name });
const row = (kids, s = {}, m) => box(kids, D({ dir: "row", wrap: "wrap", align: "center", gap: "14px", ...s }, m)), grid = (cols, kids, s = {}, m = "1") => box(kids, D({ disp: "grid", cols, gap: "28px", ...s }, { cols: m }));
const move = (x, k, wait = 0) => ({ ...x, an: { k, wait } }), dim = { d: { op: 72 } };
const soc = me => n("socials", { items: me.socials.map(s => ({ key: s.key, url: s.href })), look: "icons" });
const soon = days => { const d = new Date(Date.now() + days * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const songs = (me, look, most = 5) => n("songs", { look, items: me.songs.slice(0, most).map(s => ({ src: s.src, title: s.title, note: s.note || "", image: s.cover || "" })) });
const about = me => me.bio ? T(me.bio, { d: { fs: "20px" } }) : eg(T("Two or three sentences about you: where you're from, what you sound like, and the biggest thing you've done so far.", { d: { fs: "20px" } }));

/* [key, name, group, make(me)] */
export const SECTIONS = [
  ["menu", "Menu bar", "Top", me => sec("Menu", [n("menu", { text: me.name })], { d: { pt: "14px", pb: "14px", pos: "sticky", top: "0", z: 20, bg: "@bg/80", blur: 14 } })],
  ["hero-photo", "Full photo", "Top", me => sec("Hero", [move(H(me.name, "h1"), "up"), move(me.bio ? T(me.bio.slice(0, 140), { d: { fs: "20px", maxw: "46ch" } }) : eg(T("Your one line: genre, city, what you're known for.", { d: { fs: "20px" } })), "up", 120), move(row([B("Book now"), B("Listen", "line")]), "up", 240)], D({ minh: "92vh", just: "flex-end", pb: "72px", gap: "20px", bg: "@surface", ...(me.photo ? { img: me.photo, over: "@bg/45" } : { bg2: "@accent/22", ang: 200 }) }, { minh: "86vh", pb: "44px" }))],
  ["hero-split", "Words and photo", "Top", me => sec("Hero", [grid("1.1fr 1fr", [box([move(H(me.name, "h1"), "up"), move(me.bio ? T(me.bio.slice(0, 180), { d: { fs: "19px" } }) : eg(T("Your one line: genre, city, what you're known for.", { d: { fs: "19px" } })), "up", 100), move(row([B("Get in touch"), B("Listen", "line")]), "up", 200), soc(me)], { d: { gap: "24px" } }), move(n("image", { image: me.photo, alt: me.name }, { d: { ar: "4/5" } }), "zoom", 150)], { align: "center", gap: "64px" })], D({ minh: "88vh", just: "center" }, { minh: "0" }))],
  ["hero-type", "Huge name", "Top", me => sec("Hero", [move(H(me.name, "h1", D({ fs: "17vw", lh: .84, ls: "-0.04em" }, { fs: "21vw" })), "blur"), row([me.bio ? T(me.bio.slice(0, 160), { d: { maxw: "42ch" } }) : eg(T("Your one line: genre, city, what you're known for.")), B("Book now")], { just: "space-between" })], D({ minh: "90vh", just: "space-between", pt: "40px", pb: "48px" }, { minh: "80vh" }))],
  ["songs", "Songs", "Music", me => sec("Music", [H("Listen"), songs(me, "list")])],
  ["songs-cards", "Songs as covers", "Music", me => sec("Music", [H("Selected work"), songs(me, "cards", 8)])],
  ["feature", "One big release", "Music", me => sec("Latest release", [grid("1fr 1fr", [n("image", { image: (me.songs[0] || {}).cover || "", alt: "Cover" }, { d: { ar: "1/1" } }), box([T("Out now", { d: { col: "@accent", fw: "600" } }), eg(H("Your latest release")), eg(T("A line or two about it. What's the story, who's on it?")), songs(me, "list", 1), row([B("Listen everywhere")])], { d: { gap: "18px" } })], { align: "center", gap: "56px" })], { d: { bg: "@surface" } })],
  ["releases", "Releases", "Music", () => sec("Releases", [H("Releases"), n("releases", { items: [eg({ title: "Release name", note: "2026, EP" }), eg({ title: "Another one", note: "2025, single" }), eg({ title: "First single", note: "2024" })] })])],
  ["embed", "Spotify or Apple", "Music", () => sec("Streaming", [H("On Spotify"), n("embed", { url: "" })])],
  ["video", "Live video", "Music", () => sec("Video", [H("See it live"), n("video", { url: "", title: "Live" })])],
  ["shows", "Shows", "Booking", () => sec("Shows", [H("Shows"), n("shows", { btn: "Tickets", none: "New dates soon.", past: "hide", items: [eg({ date: soon(30), title: "Venue name", note: "City" }), eg({ date: soon(48), title: "Festival name", note: "City", tag: "Sold out" })] })])],
  ["book", "Booking form", "Booking", () => sec("Booking", [grid("1fr 1.3fr", [box([H("Book a show"), T("Tell me the date, the room and the budget, and I'll get back to you.", dim)]), n("form", { email: "", btn: "Send enquiry", ask: ["date", "place", "fee"] })], { gap: "56px" })], { d: { bg: "@surface" } })],
  ["tech", "Rider and press kit", "Booking", () => sec("For venues", [H("For venues"), n("files", { items: [eg({ title: "Tech rider", note: "PDF" }), eg({ title: "Stage plot", note: "PDF" }), eg({ title: "Press photos", note: "High resolution" })] })])],
  ["offer", "What you can book", "Booking", () => sec("Live sets", [H("Live sets"), grid("3", [["Solo set", "30 to 45 minutes. One vocal mic and a stereo feed."], ["Full band", "45 to 75 minutes. Four people on stage."], ["DJ set", "One to three hours. Two decks and a mixer."]].map(([a, b]) => eg(box([H(a, "h3"), T(b, dim)], { d: { bg: "@surface", pt: "28px", pb: "28px", pl: "28px", pr: "28px", br: "14px" } }))), {}, "1")])],
  ["press", "Press quotes", "Proof", () => sec("Press", [H("Press"), grid("2", [["“The line from a review you'd want a label to read first.”", "Publication"], ["“Another short one. Two is plenty.”", "Radio station"]].map(([q, w]) => eg(box([T(q, { d: { fs: "26px", lh: 1.3, font: "@head" } }), T(w, dim)], { d: { bw: "2px", bsd: "left", bc: "@accent", pl: "24px" } }))), { gap: "48px" })])],
  ["numbers", "Numbers", "Proof", () => sec("Numbers", [grid("4", [["0", "Monthly listeners"], ["0", "Streams"], ["0", "Shows played"], ["0", "Biggest crowd"]].map(([a, b]) => eg(box([H(a, "h2", D({ fs: "56px" }, { fs: "38px" })), T(b, dim)], { d: { gap: "4px" } }))), {}, "2")])],
  ["credits", "Credits", "Proof", () => sec("Credits", [H("Credits"), n("credits", { items: [eg({ title: "Song name", who: "Artist", note: "Producer, mixer", date: "2026" }), eg({ title: "Song name", who: "Artist", note: "Writer", date: "2025" })] })])],
  ["logos", "Logos", "Proof", () => sec("As seen on", [T("Played by and featured on", { d: { op: 60, ta: "center", self: "center" } }), n("gallery", { look: "logos" }, { d: { just: "center" } })], { d: { pt: "56px", pb: "56px" } })],
  ["about", "About", "About", me => sec("About", [grid("1fr 1.4fr", [n("image", { image: me.photo, alt: me.name }, { d: { ar: "4/5" } }), box([H("About"), about(me), soc(me)], { d: { gap: "20px" } })], { align: "center", gap: "64px" })])],
  ["about-text", "About, words only", "About", me => sec("About", [me.bio ? T(me.bio, D({ fs: "34px", lh: 1.35, font: "@head", maxw: "30em" }, { fs: "23px" })) : eg(T("Two or three sentences about you, set large. Say where you're from, what you sound like, and the biggest thing you've done so far.", D({ fs: "34px", lh: 1.35, font: "@head", maxw: "30em" }, { fs: "23px" })))])],
  ["photos", "Photos", "About", () => sec("Photos", [H("Photos"), n("gallery", { look: "wall" })])],
  ["photos-row", "Photos, sideways", "About", () => sec("Photos", [n("gallery", { look: "row" })], {}, "full")],
  ["ticker", "Moving text", "Extras", me => sec("Moving text", [n("ticker", { text: me.name + ", Booking now", speed: "mid" })], { d: { pt: "28px", pb: "28px", pl: "0", pr: "0" } }, "full")],
  ["team", "Your team", "Contact", () => sec("Team", [H("Contact"), grid("3", [["Bookings", "name@example.com"], ["Management", "name@example.com"], ["Press", "name@example.com"]].map(([a, b]) => eg(box([H(a, "h4", { d: { op: 60 } }), T(b, { d: { fs: "19px" } })], { d: { gap: "4px" } }))))])],
  ["contact", "Big contact", "Contact", me => sec("Contact", [H("Let's talk", "h2", D({ fs: "88px" }, { fs: "48px" })), eg(B("name@example.com", "solid", "name@example.com")), soc(me)], { d: { align: "center", ta: "center", pt: "140px", pb: "140px" } })],
  ["faq", "Questions", "Extras", () => sec("Questions", [H("Questions"), n("fold", { items: [eg({ title: "How far do you travel?", text: "Your answer." }), eg({ title: "What do you need on stage?", text: "Your answer." })] })])],
  ["blank", "Empty section", "Extras", () => sec("Section", [])],
  ["two", "Two columns", "Extras", () => sec("Two columns", [grid("2", [box([]), box([])])])],
  ["three", "Three columns", "Extras", () => sec("Three columns", [grid("3", [box([]), box([]), box([])])])]
];
/* Single parts: [part, name, group, make] */
export const PIECES = [
  ["heading", "Heading", "Basics", () => H("Heading")], ["text", "Text", "Basics", () => T("Write something here.")], ["button", "Button", "Basics", () => B("Button")], ["image", "Picture", "Basics", () => n("image")], ["line", "Line", "Basics", () => n("line")],
  ["box", "Box", "Layout", () => box([], { d: { pt: "24px", pb: "24px", pl: "24px", pr: "24px", bg: "@surface", br: "14px" } })], ["row", "Row", "Layout", () => row([])], ["cols", "Columns", "Layout", () => grid("2", [box([]), box([])])],
  ["songs", "Song player", "Music", me => songs(me, "list")], ["releases", "Releases", "Music", () => n("releases")], ["embed", "Spotify and more", "Music", () => n("embed")], ["video", "Video", "Music", () => n("video")], ["credits", "Credits", "Music", () => n("credits")],
  ["shows", "Shows", "Booking", () => n("shows", { btn: "Tickets", none: "New dates soon." })], ["form", "Booking form", "Booking", () => n("form", { btn: "Send enquiry", ask: ["date", "place", "fee"] })], ["files", "Downloads", "Booking", () => n("files")],
  ["gallery", "Gallery", "More", () => n("gallery")], ["socials", "Social links", "More", me => soc(me)], ["fold", "Questions", "More", () => n("fold")], ["ticker", "Moving text", "More", me => n("ticker", { text: me.name + ", Booking now" })], ["menu", "Menu", "More", me => n("menu", { text: me.name })]
];
export const COLOURS = [
  ["Night", { bg: "#0b0b0d", text: "#f5f4ef", accent: "#c8ff16", surface: "#17171b" }], ["Paper", { bg: "#f5f3ee", text: "#17171a", accent: "#17171a", surface: "#e9e6de" }], ["Ember", { bg: "#140b09", text: "#fbeee6", accent: "#ff5a2b", surface: "#23130f" }], ["Tide", { bg: "#071417", text: "#e4f4f3", accent: "#38d6c4", surface: "#0e2226" }],
  ["Rose", { bg: "#fbeff1", text: "#2b1017", accent: "#d81e5b", surface: "#f5dfe4" }], ["Violet", { bg: "#0f0b1c", text: "#efeaff", accent: "#a58bff", surface: "#1b152e" }], ["Bone", { bg: "#1a1a18", text: "#ece7d8", accent: "#ece7d8", surface: "#262622" }], ["Signal", { bg: "#ffffff", text: "#0a0a0a", accent: "#ff2e17", surface: "#f2f2f2" }], ["Moss", { bg: "#0e1410", text: "#eaf2e6", accent: "#9bd36a", surface: "#18211a" }], ["Gold", { bg: "#0d0c0a", text: "#f6f0e2", accent: "#e2b34a", surface: "#1a1814" }]
];
export const PAIRS = [["inter", "inter", "Clean"], ["bebas", "inter", "Poster"], ["anton", "dm", "Loud"], ["syne", "dm", "Art school"], ["playfair", "inter", "Classic"], ["instrument", "inter", "Editorial"], ["unbounded", "manrope", "Future"], ["oswald", "archivo", "Tour"], ["jetbrains", "jetbrains", "Terminal"], ["fraunces", "dm", "Warm"]];
const S = (k, me) => SECTIONS.find(s => s[0] === k)[3](me), colour = k => COLOURS.find(c => c[0] === k)[1];
const page = (name, slug, me, list) => ({ name, slug, kids: list.map(k => S(k, me)) });
export const STARTERS = [
  ["shows", "Get booked", "For promoters and venues. Live video, dates, what you play, rider and a booking form.", me => ({ site: { ...colour("Ember"), head: "bebas", body: "inter", round: 6, pill: 6 }, pages: [page("Home", "", me, ["menu", "hero-photo", "numbers", "video", "songs", "shows", "press", "offer", "tech", "book"])] })],
  ["label", "Show labels", "Music first. Your best songs, releases, numbers and press, with your story on its own page.", me => ({ site: { ...colour("Night"), head: "syne", body: "dm", round: 12 }, pages: [page("Home", "", me, ["menu", "hero-split", "songs", "feature", "releases", "numbers", "press", "contact"]), page("About", "about", me, ["menu", "about", "photos", "team"])] })],
  ["studio", "Producer or writer", "Selected work and credits, for artists and publishers looking for a collaborator.", me => ({ site: { ...colour("Paper"), head: "instrument", body: "inter", round: 2, pill: 2 }, pages: [page("Work", "", me, ["menu", "about-text", "songs-cards", "credits", "logos", "contact"])] })],
  ["poster", "One big page", "Your name, huge. A few songs, the next shows and a way to reach you.", me => ({ site: { ...colour("Signal"), head: "anton", body: "dm", round: 0, pill: 0 }, pages: [page("Home", "", me, ["hero-type", "ticker", "songs", "shows", "photos-row", "contact"])] })],
  ["empty", "Start empty", "A blank page and every tool.", () => ({ site: colour("Night"), pages: [{ name: "Home", slug: "", kids: [sec("Section", [])] }] })]
];
/* Links inside a starter that need the finished ids: "Book now" goes to the booking section, "Listen" to the music. */
export function joinUp(d) {
  const all = []; const go = (kids, p) => kids.forEach(k => { all.push([k, p]); if (k.kids) go(k.kids, p); }); d.pages.forEach(p => go(p.kids, p));
  const find = (...names) => names.map(x => all.find(([k]) => k.t === "section" && k.name === x)).find(Boolean); const book = find("Booking", "Contact"), listen = find("Music", "Latest release");
  all.forEach(([k]) => { if (k.t !== "button" || k.c.link) return; const to = /book|touch/i.test(k.c.text) ? book : /listen$/i.test(k.c.text) ? listen : null; if (to) k.c.link = "part:" + to[0].id; });
  all.forEach(([k, p]) => { if (k.t !== "menu" || d.pages.length > 1) return; k.c.items = p.kids.filter(s => ["Music", "Shows", "Credits", "Booking", "Contact"].includes(s.name)).map(s => ({ title: s.name, link: "part:" + s.id })); });
  return d;
}
/* What you already made in the old single page, turned into sections. */
export function fromPage(p, me) {
  const of = (...t) => p.blocks.filter(b => !b.off && t.includes(b.type)), kids = [S("menu", me), S(me.photo ? "hero-split" : "hero-type", me)], put = (name, part) => kids.push(sec(name, [H(name), part]));
  if (of("song").length) put("Music", n("songs", { items: of("song").map(b => ({ src: b.src, title: b.title, note: b.note, image: b.image })) })); if (of("release").length) put("Releases", n("releases", { items: of("release").map(b => ({ title: b.title, note: b.note, url: b.url, image: b.image })) }));
  of("video").forEach(b => kids.push(sec("Video", [H(b.title || "Video"), n("video", { url: b.url, title: b.title })]))); of("text").forEach(b => kids.push(sec(b.title || "About", [...(b.title ? [H(b.title)] : []), T(b.text)])));
  const rows = b => b.text.split("\n").map(l => l.split(",").map(x => x.trim())).filter(r => r[0]), when = v => { const d = new Date(v + " 12:00"); return isNaN(d) ? "" : d.toISOString().slice(0, 10); };
  of("dates").forEach(b => put("Shows", n("shows", { btn: "Tickets", items: rows(b).map(r => when(r[0]) ? { date: when(r[0]), title: r[1] || "", note: r.slice(2).join(", ") } : { title: r[0], note: r.slice(1).join(", ") }) }))); of("credits").forEach(b => put("Credits", n("credits", { items: rows(b).map(r => ({ title: r[0], note: r.slice(1).join(", ") })) })));
  if (of("photo").length) put("Photos", n("gallery", { look: "wall", items: of("photo").map(b => ({ image: b.image, title: b.title })) })); if (of("contact", "link").length) kids.push(sec("Contact", [H("Contact"), row(of("contact", "link").map((b, i) => B(b.title || b.url, i ? "line" : "solid", b.url)))]));
  return { site: { ...colour(p.theme === "paper" ? "Paper" : "Night"), accent: p.accent, head: p.font === "mono" ? "jetbrains" : p.font, body: p.font === "mono" ? "jetbrains" : "inter" }, pages: [{ name: "Home", slug: "", kids }] };
}
