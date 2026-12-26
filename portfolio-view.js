/* What a portfolio can contain, how it's made safe, and how it's drawn. The public page (portfolio/) and the
   editor's canvas both use this, so they can't differ. A portfolio is made by someone else: it is a tree of
   known parts, never HTML. Text goes in as text, and every style value has to match a list or a number here. */
const { webUrl, contactUrl, videoOf, ICON, PLAY, PAUSE, icon, lum } = await import("./page-view.js" + new URL(import.meta.url).search);
export { webUrl, contactUrl, videoOf, ICON };
export const MAX = 300000, SIZES = [["d", "Desktop", 1280], ["t", "Tablet", 768, 991], ["m", "Phone", 390, 600]];
/* key: [name, CSS name, weights Google has] */
export const FONTS = { inter: ["Inter", "sans-serif", 1], grotesk: ["Space Grotesk", "sans-serif", 1], dm: ["DM Sans", "sans-serif", 1], manrope: ["Manrope", "sans-serif", 1], poppins: ["Poppins", "sans-serif", 1], sora: ["Sora", "sans-serif", 1], syne: ["Syne", "sans-serif", 1], archivo: ["Archivo", "sans-serif", 1], oswald: ["Oswald", "sans-serif", 1], unbounded: ["Unbounded", "sans-serif", 1], bebas: ["Bebas Neue", "sans-serif"], anton: ["Anton", "sans-serif"], playfair: ["Playfair Display", "serif", 1], fraunces: ["Fraunces", "serif", 1], cormorant: ["Cormorant Garamond", "serif", 1], instrument: ["Instrument Serif", "serif"], abril: ["Abril Fatface", "serif"], jetbrains: ["JetBrains Mono", "monospace", 1], spacemono: ["Space Mono", "monospace", 2] };
export const INKS = [["bg", "Background"], ["text", "Text"], ["accent", "Accent"], ["surface", "Panel"], ["on", "On accent"]];

/* ---- styles ---- */
const o = (...l) => l.map(v => Array.isArray(v) ? v : [v, v[0].toUpperCase() + v.slice(1)]);
/* key: { css, name, kind } kinds: pick, len, num, ink, img, cols. `mix` ones are built together further down. */
export const STYLE = {
  disp: { css: "display", name: "Display", pick: o(["block", "Stack"], ["flex", "Flex"], ["grid", "Grid"], ["none", "Hidden"]) },
  dir: { css: "flex-direction", name: "Direction", pick: o(["row", "Across"], ["column", "Down"], ["row-reverse", "Across, reversed"], ["column-reverse", "Down, reversed"]) },
  wrap: { css: "flex-wrap", name: "Wrap", pick: o(["wrap", "Wrap"], ["nowrap", "One line"]) },
  just: { css: "justify-content", name: "Spread", pick: o(["flex-start", "Start"], ["center", "Centre"], ["flex-end", "End"], ["space-between", "Apart"], ["space-around", "Around"]) },
  align: { css: "align-items", name: "Line up", pick: o(["stretch", "Stretch"], ["flex-start", "Start"], ["center", "Centre"], ["flex-end", "End"], ["baseline", "Baseline"]) },
  gap: { css: "gap", name: "Gap", len: 1 }, cols: { css: "grid-template-columns", name: "Columns", cols: 1 },
  span: { css: "grid-column", name: "Columns wide", num: [1, 12] }, self: { css: "align-self", name: "Itself", pick: o(["auto", "Auto"], ["flex-start", "Start"], ["center", "Centre"], ["flex-end", "End"], ["stretch", "Stretch"]) },
  grow: { css: "flex", name: "Fill space", pick: o(["none", "No"], ["1 1 0", "Yes"]) }, order: { css: "order", name: "Order", num: [-20, 20] },
  w: { css: "width", name: "Width", len: 1, auto: 1 }, maxw: { css: "max-width", name: "Most", len: 1, auto: "none" }, h: { css: "height", name: "Height", len: 1, auto: 1 }, minh: { css: "min-height", name: "Least height", len: 1 },
  ar: { css: "aspect-ratio", name: "Shape", pick: o(["auto", "Natural"], ["1/1", "Square"], ["4/5", "4:5"], ["3/4", "3:4"], ["2/3", "2:3"], ["3/2", "3:2"], ["16/9", "16:9"], ["21/9", "21:9"]) },
  of: { css: "object-fit", name: "Picture", pick: o(["cover", "Fill"], ["contain", "Fit"]) }, ov: { css: "overflow", name: "Spill over", pick: o(["visible", "Show"], ["hidden", "Hide"]) },
  mt: { css: "margin-top", len: 1, auto: 1 }, mr: { css: "margin-right", len: 1, auto: 1 }, mb: { css: "margin-bottom", len: 1, auto: 1 }, ml: { css: "margin-left", len: 1, auto: 1 },
  pt: { css: "padding-top", len: 1 }, pr: { css: "padding-right", len: 1 }, pb: { css: "padding-bottom", len: 1 }, pl: { css: "padding-left", len: 1 },
  pos: { css: "position", name: "Position", pick: o(["static", "Normal"], ["relative", "Nudge"], ["sticky", "Stick on scroll"], ["absolute", "Free"]) },
  top: { css: "top", name: "Top", len: 1, auto: 1 }, right: { css: "right", name: "Right", len: 1, auto: 1 }, bottom: { css: "bottom", name: "Bottom", len: 1, auto: 1 }, left: { css: "left", name: "Left", len: 1, auto: 1 }, z: { css: "z-index", name: "In front", num: [0, 50] },
  font: { css: "font-family", name: "Font", font: 1 }, fs: { css: "font-size", name: "Size", len: 1 }, fw: { css: "font-weight", name: "Weight", pick: o(["400", "Regular"], ["500", "Medium"], ["600", "Semi bold"], ["700", "Bold"]) },
  lh: { css: "line-height", name: "Line height", num: [.7, 3] }, ls: { css: "letter-spacing", name: "Letter space", len: 1 }, ta: { css: "text-align", name: "Align", pick: o("left", ["center", "Centre"], "right") },
  tt: { css: "text-transform", name: "Case", pick: o(["none", "As typed"], ["uppercase", "UPPER"], ["lowercase", "lower"], ["capitalize", "Title"]) }, fst: { css: "font-style", name: "Slant", pick: o(["normal", "None"], ["italic", "Italic"]) }, deco: { css: "text-decoration", name: "Line", pick: o(["none", "None"], ["underline", "Under"], ["line-through", "Through"]) },
  col: { css: "color", name: "Text colour", ink: 1 },
  bg: { mix: "bg", name: "Colour", ink: 1 }, bg2: { mix: "bg", name: "Fade to", ink: 1 }, ang: { mix: "bg", name: "Fade angle", num: [0, 360] }, img: { mix: "bg", name: "Picture", img: 1 }, over: { mix: "bg", name: "Tint over picture", ink: 1 }, bgs: { mix: "bg", name: "Picture size", pick: o(["cover", "Fill"], ["contain", "Fit"], ["auto", "Actual"]) }, bgp: { mix: "bg", name: "Picture position", pick: o(["center", "Centre"], "top", "bottom", "left", "right") },
  bw: { mix: "bd", name: "Thickness", len: 1 }, bst: { mix: "bd", name: "Line", pick: o("solid", "dashed", "dotted") }, bc: { mix: "bd", name: "Colour", ink: 1 }, bsd: { mix: "bd", name: "Sides", pick: o("all", "top", "bottom", ["y", "Top and bottom"], "left") }, br: { css: "border-radius", name: "Round corners", len: 1 },
  op: { css: "opacity", name: "Opacity %", num: [0, 100], as: v => v / 100 }, sh: { css: "box-shadow", name: "Shadow", pick: o("none", "soft", "deep", "glow"), as: v => ({ none: "none", soft: "0 8px 30px rgba(0,0,0,.18)", deep: "0 30px 80px rgba(0,0,0,.45)", glow: "0 0 60px color-mix(in srgb,var(--accent) 45%,transparent)" })[v] },
  blur: { css: "backdrop-filter", name: "Blur behind", num: [0, 60], as: v => `blur(${v}px)` }, flt: { css: "filter", name: "Picture effect", pick: o("none", ["gray", "Black and white"], ["dim", "Darker"], ["warm", "Warm"], ["contrast", "Punchy"]), as: v => ({ none: "none", gray: "grayscale(1)", dim: "brightness(.6)", warm: "sepia(.35) saturate(1.2)", contrast: "contrast(1.25)" })[v] },
  rot: { mix: "tf", name: "Turn °", num: [-180, 180] }, sc: { mix: "tf", name: "Scale %", num: [10, 300] }, tx: { mix: "tf", name: "Move across", len: 1 }, ty: { mix: "tf", name: "Move down", len: 1 }
};
const LEN = /^-?\d{1,4}(\.\d{1,3})?(px|%|em|rem|vw|vh|ch)$/, INK = /^(#[0-9a-f]{6}([0-9a-f]{2})?|none|@(bg|text|accent|surface|on)(\/\d{1,3})?)$/i, TRACK = /^(\d(\.\d{1,2})?fr|\d{2,4}px|auto)( (\d(\.\d{1,2})?fr|\d{2,4}px|auto)){0,7}$/;
/* The value if it's allowed here, or undefined. This is the only way into the stylesheet. */
export function fit(k, v) {
  const p = Object.hasOwn(STYLE, k) ? STYLE[k] : null; if (!p || (typeof v !== "string" && typeof v !== "number")) return undefined; v = String(v).trim();
  if (p.pick) return p.pick.some(x => x[0] === v) ? v : undefined;
  if (p.num) { const n = Number(v); return v !== "" && isFinite(n) && n >= p.num[0] && n <= p.num[1] ? n : undefined; }
  if (p.len) return v === "0" || (p.auto && v === "auto") || LEN.test(v) ? v : undefined;
  if (p.ink) return INK.test(v) ? v : undefined;
  if (p.font) return v === "@head" || v === "@body" || Object.hasOwn(FONTS, v) ? v : undefined;
  if (p.cols) return /^([1-9]|1[0-2])$/.test(v) || TRACK.test(v) ? v : undefined;
  if (p.img) { const u = webUrl(v); return u.startsWith("https:") ? u : undefined; }
}
export const inkCss = v => { if (!v || v === "none") return "transparent"; if (v[0] === "#") return v; const [k, a] = v.slice(1).split("/"); return a ? `color-mix(in srgb,var(--${k}) ${Math.min(100, +a)}%,transparent)` : `var(--${k})`; };
const face = k => k[0] === "@" ? `var(--${k.slice(1)})` : `"${FONTS[k][0]}",${FONTS[k][1]}`;
const cssUrl = u => `url("${u.replace(/[\\"'()\s<>]/g, c => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"))}")`;
const MIX = {
  bg: s => { const l = []; if (s.over && s.over !== "none") l.push(`linear-gradient(${inkCss(s.over)},${inkCss(s.over)})`); if (s.img) l.push(`${cssUrl(s.img)} ${s.bgp || "center"}/${s.bgs || "cover"} no-repeat`); if (s.bg2 && s.bg2 !== "none") l.push(`linear-gradient(${s.ang ?? 180}deg,${inkCss(s.bg)},${inkCss(s.bg2)})`); return `background:${l.length ? l.join(",") + (s.bg && !s.bg2 ? "," : "") : ""}${s.bg2 && l.length ? "" : s.bg || !l.length ? `${l.length ? `linear-gradient(${inkCss(s.bg)},${inkCss(s.bg)})` : inkCss(s.bg)}` : ""}`; },
  bd: s => { const w = s.bw || "1px", v = `${w} ${s.bst || "solid"} ${s.bc ? inkCss(s.bc) : "color-mix(in srgb,currentColor 18%,transparent)"}`, d = s.bsd || "all"; return d === "all" ? `border:${v}` : `border:0;` + (d === "y" ? `border-top:${v};border-bottom:${v}` : `border-${d}:${v}`); },
  tf: s => `transform:translate(${s.tx || 0},${s.ty || 0}) rotate(${s.rot || 0}deg) scale(${(s.sc ?? 100) / 100})`
};
/* One set of styles as CSS. `all` is everything that applies at this width, for the ones built from several parts. */
function decl(s, all) {
  const out = [], mixed = new Set();
  for (const [k, v] of Object.entries(s)) { const p = STYLE[k]; if (p.mix) { mixed.add(p.mix); continue; }
    out.push(p.css + ":" + (p.ink ? inkCss(v) : p.font ? face(v) : p.cols ? (/^\d+$/.test(v) ? `repeat(${v},minmax(0,1fr))` : v.replace(/(\d(\.\d+)?fr)/g, "minmax(0,$1)")) : k === "span" ? `span ${v}` : v === "auto" && typeof p.auto === "string" ? p.auto : p.as ? p.as(v) : v)); }
  mixed.forEach(m => out.push(MIX[m](all))); return out.join(";");
}
const TIERS = [["d", ""], ["t", "@media(max-width:991px)"], ["m", "@media(max-width:600px)"]];
export const upto = (s, size) => Object.assign({}, ...TIERS.slice(0, TIERS.findIndex(t => t[0] === size) + 1).map(t => s[t[0]] || {}));
const rules = (list, tier) => list.map(([sel, s]) => s[tier] && Object.keys(s[tier]).length ? `${sel}{${decl(s[tier], upto(s, tier))}}` : "").join("");
export function cssOf(site, page) {
  const list = [], hov = []; const add = (sel, s) => { if (!s) return; list.push([sel, s]); if (s.h && Object.keys(s.h).length) hov.push(`${sel}:hover{${decl(s.h, { ...upto(s, "d"), ...s.h })}}`); };
  site.looks.forEach(l => add(".pf .l-" + l.id, l.s)); walk(page.kids, n => add(".pf .n-" + n.id, n.s));
  return TIERS.map(([k, q]) => { const r = rules(list, k); return q ? `${q}{${r}}` : r; }).join("") + `@media(hover:hover){${hov.join("")}}`;
}

/* ---- parts ----  box: holds other parts. f: what you can fill in: [key, label, kind, extra] */
const LOOK = (...l) => ["look", "Style", "pick", l];
export const PARTS = {
  section: { name: "Section", box: 1, f: [["inner", "Content width", "pick", [["page", "Page width"], ["full", "Edge to edge"]]]] },
  box: { name: "Box", box: 1, f: [["link", "Link", "link"]] },
  heading: { name: "Heading", f: [["text", "Text", "area"], ["lvl", "Level", "pick", [["h1", "Biggest (one per page)"], ["h2", "Section"], ["h3", "Small"], ["h4", "Label"]]]] },
  text: { name: "Text", f: [["text", "Text", "area", "**bold**, _slanted_, [a link](https://…)"]] },
  button: { name: "Button", f: [["text", "Text"], ["link", "Goes to", "link"], LOOK(["solid", "Solid"], ["line", "Outline"], ["bare", "Plain"])] },
  image: { name: "Picture", f: [["image", "Picture", "image"], ["alt", "Describe it, for people who can't see it"], ["link", "Link", "link"]] },
  gallery: { name: "Gallery", f: [["items", "Pictures", "list", [["image", "Picture", "image"], ["title", "Caption"]]], LOOK(["grid", "Grid"], ["wall", "Wall"], ["row", "Sideways scroll"], ["logos", "Logos"])] },
  video: { name: "Video", f: [["url", "YouTube or Vimeo address", "url"], ["title", "Title"]] },
  embed: { name: "Spotify, Apple, SoundCloud", f: [["url", "Address of the song, album or playlist", "url"]] },
  songs: { name: "Song player", f: [["items", "Songs", "list", [["src", "Song", "song"], ["title", "Title"], ["note", "Under the title"], ["image", "Cover", "image"]]], LOOK(["list", "List"], ["cards", "Covers"])] },
  releases: { name: "Releases", f: [["items", "Releases", "list", [["title", "Title"], ["note", "Year or type"], ["url", "Where to hear it", "url"], ["image", "Cover", "image"]]]] },
  shows: { name: "Shows", f: [["items", "Shows", "list", [["date", "Date", "date"], ["title", "Venue or event"], ["note", "City"], ["url", "Tickets", "url"], ["tag", "Label, like Sold out"]]], ["btn", "Ticket button"], ["none", "When there are no shows"], ["past", "Past shows", "pick", [["hide", "Hide by themselves"], ["show", "Keep showing"]]]] },
  credits: { name: "Credits", f: [["items", "Credits", "list", [["title", "Song or project"], ["who", "Artist"], ["note", "What you did"], ["date", "Year"], ["url", "Link", "url"]]]] },
  form: { name: "Booking form", f: [["email", "Send enquiries to", "email"], ["btn", "Button"], ["ask", "Ask for", "ticks", [["date", "Date"], ["place", "Venue and city"], ["fee", "Budget"], ["set", "Set length"], ["company", "Company"]]]] },
  files: { name: "Downloads", f: [["items", "Files", "list", [["title", "Name"], ["note", "What it is"], ["url", "File", "file"]]]] },
  socials: { name: "Social links", f: [["items", "Links", "list", [["key", "Icon", "pick", Object.keys(ICON).map(k => [k, k === "twitter" ? "X" : k[0].toUpperCase() + k.slice(1)])], ["url", "Address", "url"]]], LOOK(["icons", "Icons"], ["names", "Names"])] },
  fold: { name: "Questions", f: [["items", "Questions", "list", [["title", "Question"], ["text", "Answer", "area"]]]] },
  ticker: { name: "Moving text", f: [["text", "Words, split with commas"], ["speed", "Speed", "pick", [["mid", "Medium"], ["slow", "Slow"], ["fast", "Fast"]]]] },
  menu: { name: "Menu", f: [["text", "Name on the left"], ["image", "Or a logo", "image"], ["pages", "Show my pages", "pick", [["yes", "Yes"], ["no", "No"]]], ["items", "Other links", "list", [["title", "Text"], ["link", "Goes to", "link"]]]] },
  line: { name: "Line", f: [] }
};
export const MOVES = [["", "None"], ["fade", "Fade in"], ["up", "Rise"], ["down", "Drop"], ["left", "From the left"], ["right", "From the right"], ["zoom", "Grow"], ["blur", "Focus"]];
const cut = (v, n) => typeof v === "string" ? v.slice(0, n) : typeof v === "number" ? String(v) : "", ID = /^[a-z][a-z0-9]{2,11}$/, pic = v => { const u = webUrl(cut(v, 2000)); return u.startsWith("https:") ? u : ""; };
export const newId = () => "e" + Array.from(crypto.getRandomValues(new Uint8Array(8)), b => (b % 36).toString(36)).join("");
export const walk = (kids, fn, up = null) => kids.forEach((n, i) => { fn(n, up, i); if (n.kids) walk(n.kids, fn, n); });
const field = ([k, , kind, extra], v) => kind === "image" || kind === "song" ? pic(v) : kind === "pick" ? (extra.some(x => x[0] === v) ? v : extra[0][0]) : kind === "ticks" ? (Array.isArray(v) ? extra.map(x => x[0]).filter(x => v.includes(x)) : extra.map(x => x[0]).slice(0, 3))
  : kind === "list" ? (Array.isArray(v) ? v : []).slice(0, 80).filter(i => i && typeof i === "object").map(i => ({ ...Object.fromEntries(extra.map(f => [f[0], field(f, i[f[0]])])), ...(i.eg ? { eg: 1 } : {}) })) : cut(v, kind === "area" ? 6000 : kind ? 2000 : 200);
const styles = s => { const out = {}; if (s && typeof s === "object") for (const t of ["d", "t", "m", "h"]) if (s[t] && typeof s[t] === "object") { const r = {}; for (const [k, v] of Object.entries(s[t])) { const ok = fit(k, v); if (ok !== undefined) r[k] = ok; } if (Object.keys(r).length) out[t] = r; } return out; };
/* Whatever comes in, a portfolio with the right shape comes out. */
export function clean(d) {
  d = d && typeof d === "object" ? d : {}; const st = d.site && typeof d.site === "object" ? d.site : {}, hex = (v, or) => /^#[0-9a-f]{6}$/i.test(v) ? v : or, num = (v, a, b, or) => typeof v === "number" && v >= a && v <= b ? v : or, used = new Set(); let left = 1500;
  const id = v => { let i = ID.test(v) && !used.has(v) ? v : newId(); while (used.has(i)) i = newId(); used.add(i); return i; };
  const looks = (Array.isArray(d.looks) ? d.looks : []).slice(0, 60).filter(l => l && ID.test(l.id)).map(l => ({ id: l.id, name: cut(l.name, 40) || "Style", s: styles(l.s) }));
  const node = (n, deep) => { if (!n || typeof n !== "object" || !Object.hasOwn(PARTS, n.t) || deep > 14 || left-- <= 0 || (deep > 0 && n.t === "section")) return null; const p = PARTS[n.t], c = n.c && typeof n.c === "object" ? n.c : {};
    const r = { id: id(n.id), t: n.t, c: Object.fromEntries(p.f.map(f => [f[0], field(f, c[f[0]])])), s: styles(n.s) }; if (p.box) r.kids = (Array.isArray(n.kids) ? n.kids : []).map(k => node(k, deep + 1)).filter(Boolean);
    if (n.name) r.name = cut(n.name, 40); if (n.off === true) r.off = true; if (n.eg) r.eg = 1; if (looks.some(l => l.id === n.look)) r.look = n.look; if (n.an && MOVES.some(m => m[0] && m[0] === n.an.k)) r.an = { k: n.an.k, wait: num(n.an.wait, 0, 3000, 0) }; return r; };
  const slugs = new Set(), pages = (Array.isArray(d.pages) ? d.pages : []).slice(0, 10).filter(p => p && typeof p === "object").map((p, i) => { let slug = i ? cut(p.slug, 30).toLowerCase().replace(/[^a-z0-9-]/g, "") || "page-" + (i + 1) : ""; while (slugs.has(slug)) slug += "-2"; slugs.add(slug);
    return { id: id(p.id), name: cut(p.name, 40) || (i ? "Page " + (i + 1) : "Home"), slug, ...(p.off === true ? { off: true } : {}), kids: (Array.isArray(p.kids) ? p.kids : []).filter(n => n && n.t === "section").map(n => node(n, 0)).filter(Boolean) }; });
  if (!pages.length) pages.push({ id: id(), name: "Home", slug: "", kids: [] });
  return { v: 1, site: { name: cut(st.name, 80), desc: cut(st.desc, 300), icon: pic(st.icon), hide: st.hide === true, bg: hex(st.bg, "#0b0b0d"), text: hex(st.text, "#f5f4ef"), accent: hex(st.accent, "#c8ff16"), surface: hex(st.surface, "#17171b"), head: Object.hasOwn(FONTS, st.head) ? st.head : "inter", body: Object.hasOwn(FONTS, st.body) ? st.body : "inter", base: num(st.base, 13, 22, 16), wide: num(st.wide, 640, 1800, 1160), round: num(st.round, 0, 60, 14), pill: num(st.pill, 0, 60, 60) }, looks, pages };
}
/* What goes live: hidden parts and anything still showing sample words are left out, and so is a heading left with nothing under it. */
export function publicOf(d) {
  const p = clean(d); const trim = kids => { let lost = false; const out = kids.filter(n => { if (n.off) return false; if (n.eg) { lost = true; return false; } if (Array.isArray(n.c.items)) { const had = n.c.items.length; n.c.items = n.c.items.filter(i => !i.eg); if (had && !n.c.items.length && !(n.t === "shows" && n.c.none) && n.t !== "menu") { lost = true; return false; } }
    if (n.kids && n.kids.length) { const r = trim(n.kids); n.kids = r.out; if (r.lost && !r.out.some(k => !["heading", "line"].includes(k.t))) { lost = true; return false; } if (r.lost) lost = true; } delete n.name; return true; }); return { out, lost }; };
  p.pages = p.pages.filter((g, i) => !i || !g.off); p.pages.forEach(g => { g.kids = g.kids.map(s => trim([s]).out).flat(); }); return p;
}
export const samples = d => { let n = 0; d.pages.forEach(p => walk(p.kids, x => { if (x.eg && !x.off) n++; if (Array.isArray(x.c.items)) n += x.c.items.filter(i => i.eg).length; })); return n; };

/* ---- drawing ---- */
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
function img(src, alt = "", cls = "") { const i = el("img", cls); i.src = src; i.alt = alt; i.loading = "lazy"; i.decoding = "async"; i.referrerPolicy = "no-referrer"; i.draggable = false; return i; }
/* **bold**, _slanted_ and [links](…), built as elements */
function rich(into, text, ctx) {
  const re = /\*\*([^*\n]+)\*\*|(?<![\w])_([^_\n]+)_(?![\w])|\[([^\]\n]+)\]\(([^)\s]+)\)/g; let at = 0, m;
  while ((m = re.exec(text))) { into.append(text.slice(at, m.index)); if (m[1]) into.append(el("b", "", m[1])); else if (m[2]) into.append(el("i", "", m[2])); else { const a = go(el("a", "", m[3]), m[4], ctx); into.append(a); } at = m.index + m[0].length; }
  into.append(text.slice(at)); return into;
}
/* A link goes to another page here (page:id), a part of this page (part:id), or a web, email or phone address. */
export const linkOf = (v, ctx) => { if (!v) return ""; if (v.startsWith("page:")) { const p = ctx.doc.pages.find(p => p.id === v.slice(5)); return p ? ctx.address(p) : ""; } if (v.startsWith("part:")) return ID.test(v.slice(5)) ? "#" + v.slice(5) : ""; return contactUrl(v); };
function go(a, v, ctx) { const h = linkOf(v, ctx); if (!h) return a; a.href = h; if (/^https?:/.test(h)) { a.target = "_blank"; a.rel = "noopener noreferrer nofollow"; } else if (v.startsWith("page:")) a.dataset.page = v.slice(5); return a; }
export function embedOf(v) {
  let u; try { u = new URL(cut(v, 1000).trim()); } catch (_) { return null; } if (u.protocol !== "https:") return null; const h = u.hostname; let m;
  if (h === "open.spotify.com" && (m = /^\/(?:intl-\w+\/)?(?:embed\/)?(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]{10,40})/.exec(u.pathname))) return { src: `https://open.spotify.com/embed/${m[1]}/${m[2]}`, h: /track|episode/.test(m[1]) ? 152 : 380, name: "Spotify", kind: { track: "song", show: "podcast" }[m[1]] || m[1] };
  if (h === "music.apple.com" && /^\/[a-z]{2}\/(album|playlist|song|artist)\/[\w%./-]+$/i.test(u.pathname)) { const i = u.searchParams.get("i"); return { src: "https://embed.music.apple.com" + u.pathname + (/^\d+$/.test(i || "") ? "?i=" + i : ""), h: i || /\/song\//.test(u.pathname) ? 175 : 450, name: "Apple Music", kind: i ? "song" : u.pathname.split("/")[2] }; }
  if (/^(www\.|m\.)?soundcloud\.com$/.test(h) && /^\/[\w-]+(\/[\w-]+){0,3}\/?$/.test(u.pathname)) return { src: "https://w.soundcloud.com/player/?visual=false&show_teaser=false&url=" + encodeURIComponent("https://soundcloud.com" + u.pathname), h: /^\/[\w-]+\/[\w-]+\/?$/.test(u.pathname) ? 166 : 400, name: "SoundCloud", kind: /\/sets\//.test(u.pathname) ? "playlist" : /^\/[\w-]+\/?$/.test(u.pathname) ? "artist" : "song", onPress: "&auto_play=true" };
  return null;
}
/* Spotify, Apple Music and SoundCloud see everyone who loads their player, so our own card stands in until it's pressed. It's as tall as the player, so nothing jumps.
   Only SoundCloud starts playing from that press (onPress). The other two want a press inside their own player, so theirs says Load. */
export function playerCard(e) {
  const f = el("div", "pf-embed"), b = el("button", "pf-load" + (e.h > 200 ? " pf-tall" : "")), dot = el("i"), t = el("span"); b.type = "button"; b.style.minHeight = e.h + "px"; dot.append(icon(PLAY, true));
  t.append(el("b", "", `${e.onPress ? "Play" : "Load"} this ${e.kind} from ${e.name}`), el("small", "", `${e.name} can see your visit once it loads.`)); b.append(dot, t);
  b.onclick = () => { const i = el("iframe"); i.src = e.src + (e.onPress || ""); i.title = e.name + " player"; i.height = e.h; i.allow = "autoplay; encrypted-media; fullscreen"; i.referrerPolicy = "strict-origin-when-cross-origin"; b.replaceWith(i); i.focus({ preventScroll: true }); };
  f.append(b); return f;
}
const day = v => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(v); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const empty = (t, ctx) => ctx.edit ? el("div", "pf-empty", t) : null;
function songRow(i, ctx, cards) {
  const d = el("div", "pf-song"), b = el("button"), c = el("span", "pf-cover"), t = el("div", "pf-songt"), bar = el("input"), title = i.title || "Untitled", au = ctx.audio; if (i.image) c.append(img(i.image)); b.type = "button"; bar.type = "range"; bar.min = 0; bar.max = 1000; bar.value = 0; bar.hidden = true; bar.setAttribute("aria-label", "Where in " + title);
  t.append(el("b", "", title)); if (i.note) t.append(el("small", "", i.note)); t.append(bar); if (cards) { c.append(b); d.append(c, t); } else d.append(c, t, b); const mine = () => i.src && au.src === i.src;
  const paint = () => { const on = mine() && !au.paused; b.replaceChildren(icon(on ? PAUSE : PLAY, !on)); b.setAttribute("aria-label", (on ? "Pause " : "Play ") + title); d.classList.toggle("on", !!mine()); bar.hidden = !mine(); if (mine() && au.duration) bar.value = au.currentTime / au.duration * 1000; }; paint();
  b.onclick = () => { if (!i.src) return; if (!mine()) au.src = i.src; if (au.paused) au.play().catch(() => {}); else au.pause(); }; bar.oninput = () => { if (mine() && au.duration) au.currentTime = bar.value / 1000 * au.duration; };
  for (const e of ["play", "pause", "timeupdate", "emptied"]) au.addEventListener(e, paint); au.addEventListener("ended", () => { const n = ctx.songs[ctx.songs.indexOf(b) + 1]; if (mine() && n) n.click(); }); ctx.songs.push(b); return d;
}
const DRAW = {
  section: (c, n) => el("section", "pf-sec" + (c.inner === "full" ? "" : " pf-in")),
  box: (c, n, x) => c.link && linkOf(c.link, x) ? go(el("a", "pf-box"), c.link, x) : el("div", "pf-box"),
  heading: (c, n, x) => c.text || x.edit ? el(c.lvl, "pf-h pf-" + c.lvl, c.text || "Heading") : null,
  text: (c, n, x) => c.text || x.edit ? rich(el("div", "pf-text"), c.text || "Text", x) : null,
  button: (c, n, x) => { const h = linkOf(c.link, x); if (!c.text && !x.edit || !h && !x.edit) return null; return go(el("a", "pf-btn pf-" + c.look, c.text || "Button"), c.link, x); },
  image: (c, n, x) => { if (!c.image) { const e = empty("Picture", x); if (e) e.classList.add("pf-img"); return e; } const i = img(c.image, c.alt, "pf-img"); if (!c.link || !linkOf(c.link, x)) return i; const a = go(el("a", "pf-imga"), c.link, x); a.append(i); return a; },
  gallery: (c, n, x) => { const l = c.items.filter(i => i.image || x.edit); if (!l.length) return empty("Gallery: add some pictures", x); const g = el("div", "pf-gal pf-gal-" + c.look); l.forEach(i => { const f = el("figure"); f.append(i.image ? img(i.image, i.title) : el("div", "pf-empty", "Picture")); if (i.title && c.look !== "logos") f.append(el("figcaption", "", i.title)); g.append(f); }); return g; },
  video: (c, n, x) => { const v = videoOf(c.url); if (!v) return empty(c.url ? "That isn't a YouTube or Vimeo address" : "Video: add its address", x); const f = el("div", "pf-video"), b = el("button"); b.type = "button"; b.setAttribute("aria-label", "Play " + (c.title || "video")); if (v.still) b.append(img(v.still)); b.append(icon(PLAY, true));
    b.onclick = () => { const i = el("iframe"); i.src = v.src; i.title = c.title || "Video"; i.allow = "autoplay; fullscreen; encrypted-media; picture-in-picture"; i.allowFullscreen = true; i.referrerPolicy = "strict-origin-when-cross-origin"; b.replaceWith(i); }; f.append(b); return f; },
  embed: (c, n, x) => { const e = embedOf(c.url); if (!e) return empty(c.url ? "Use a Spotify, Apple Music or SoundCloud address" : "Player: add an address", x); return playerCard(e); },
  songs: (c, n, x) => { const l = c.items.filter(i => i.src || x.edit); if (!l.length) return empty("Song player: add your songs", x); const d = el("div", "pf-songs pf-songs-" + c.look); l.forEach(i => d.append(songRow(i, x, c.look === "cards"))); return d; },
  releases: (c, n, x) => { const l = c.items.filter(i => i.title || i.image); if (!l.length) return empty("Releases: add one", x); const d = el("div", "pf-rels"); l.forEach(i => { const u = webUrl(i.url), a = el(u ? "a" : "div", "pf-rel"), v = el("span", "pf-cover"); if (u) go(a, u, x); if (i.image) v.append(img(i.image)); a.append(v, el("b", "", i.title || "Untitled")); if (i.note) a.append(el("small", "", i.note)); d.append(a); }); return d; },
  shows: (c, n, x) => { const now = new Date(); now.setHours(0, 0, 0, 0); const l = c.items.filter(i => i.title || i.date).filter(i => c.past === "show" || !day(i.date) || day(i.date) >= now).sort((a, b) => (a.date || "9") < (b.date || "9") ? -1 : 1); if (!l.length) return c.none ? el("p", "pf-text", c.none) : empty("Shows: add a date", x); const u = el("ul", "pf-rows pf-shows");
    l.forEach(i => { const li = el("li"), d = day(i.date), h = webUrl(i.url), t = el("div"); li.append(el("time", "", d ? d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : i.date || "TBA")); t.append(el("b", "", i.title || "TBA")); if (i.note) t.append(el("small", "", i.note)); li.append(t); if (i.tag) li.append(el("em", "", i.tag)); if (h) li.append(go(el("a", "pf-btn pf-line", c.btn || "Tickets"), h, x)); u.append(li); }); return u; },
  credits: (c, n, x) => { const l = c.items.filter(i => i.title || i.who); if (!l.length) return empty("Credits: add one", x); const u = el("ul", "pf-rows pf-creds"); l.forEach(i => { const li = el("li"), t = el("div"), h = webUrl(i.url); const b = el(h ? "a" : "b", "", i.title || "Untitled"); if (h) go(b, h, x); t.append(b); if (i.who) t.append(el("small", "", i.who)); li.append(t, el("span", "", i.note)); if (i.date) li.append(el("time", "", i.date)); u.append(li); }); return u; },
  form: (c, n, x) => { const to = contactUrl(c.email); if (!to.startsWith("mailto:")) return empty("Booking form: add the email it goes to", x); const f = el("form", "pf-form"), names = { date: "Date", place: "Venue and city", fee: "Budget", set: "Set length", company: "Company" }, put = (k, label, kind) => { const l = el("label", kind === "area" ? "wide" : "", label), i = el(kind === "area" ? "textarea" : "input"); i.name = k; if (kind === "area") i.rows = 5; if (k === "name") i.required = true; i.maxLength = kind === "area" ? 1500 : 150; l.append(i); f.append(l); };
    put("name", "Your name"); c.ask.forEach(k => put(k, names[k])); put("msg", "Anything else", "area"); const b = el("button", "pf-btn pf-solid", c.btn || "Send enquiry"); b.type = "submit"; f.append(b, el("small", "wide", "Opens your email app with this filled in."));
    f.onsubmit = e => { e.preventDefault(); if (x.edit) return; const v = k => (f.elements.namedItem(k) || {}).value || "", body = [["Name", v("name")], ...c.ask.map(k => [names[k], v(k)])].filter(r => r[1]).map(r => r.join(": ")).join("\n") + (v("msg") ? "\n\n" + v("msg") : ""); x.open(`${to}?subject=${encodeURIComponent("Enquiry from " + v("name"))}&body=${encodeURIComponent(body)}`); }; return f; },
  files: (c, n, x) => { const l = c.items.filter(i => i.title && (webUrl(i.url) || x.edit)); if (!l.length) return empty("Downloads: add a rider or press kit", x); const u = el("ul", "pf-rows pf-files"); l.forEach(i => { const li = el("li"), t = el("div"), h = webUrl(i.url); t.append(el("b", "", i.title)); if (i.note) t.append(el("small", "", i.note)); li.append(t); if (h) li.append(go(el("a", "pf-btn pf-line", "Open"), h, x)); u.append(li); }); return u; },
  socials: (c, n, x) => { const l = c.items.filter(i => webUrl(i.url)); if (!l.length) return empty("Social links: add one", x); const d = el("nav", "pf-soc"); d.setAttribute("aria-label", "Social links"); l.forEach(i => { const name = i.key === "twitter" ? "X" : i.key[0].toUpperCase() + i.key.slice(1), a = go(el("a"), i.url, x); if (c.look === "names") a.textContent = name; else { a.setAttribute("aria-label", name); a.title = name; a.append(icon(ICON[i.key])); } d.append(a); }); return d; },
  fold: (c, n, x) => { const l = c.items.filter(i => i.title); if (!l.length) return empty("Questions: add one", x); const d = el("div", "pf-folds"); l.forEach(i => { const q = el("details"); q.append(el("summary", "", i.title), rich(el("div", "pf-text"), i.text, x)); d.append(q); }); return d; },
  ticker: (c, n, x) => { const l = c.text.split(",").map(t => t.trim()).filter(Boolean); if (!l.length) return empty("Moving text: add some words", x); const d = el("div", "pf-tick pf-" + c.speed), run = el("div"); const reps = Math.max(2, Math.ceil(24 / l.length)); for (let r = 0; r < 2; r++) { const s = el("span"); if (r) s.setAttribute("aria-hidden", "true"); for (let k = 0; k < reps; k++) l.forEach(t => s.append(el("b", "", t), el("i", "", "•"))); run.append(s); } d.append(run); return d; },
  menu: (c, n, x) => { const h = el("header", "pf-menu"), a = go(el("a", "pf-brand"), "page:" + x.doc.pages[0].id, x), nav = el("nav"), b = el("button"); if (c.image) a.append(img(c.image, x.doc.site.name)); else a.textContent = c.text || x.doc.site.name || "Home"; if (c.pages !== "no" && x.doc.pages.length > 1) x.doc.pages.filter(p => !p.off).forEach(p => { const k = go(el("a", p.id === x.page.id ? "on" : "", p.name), "page:" + p.id, x); nav.append(k); }); c.items.forEach(i => { if (i.title) nav.append(go(el("a", "", i.title), i.link, x)); });
    b.type = "button"; b.setAttribute("aria-label", "Menu"); b.setAttribute("aria-expanded", "false"); b.append(icon("M4 7h16M4 12h16M4 17h16")); b.onclick = () => b.setAttribute("aria-expanded", h.classList.toggle("open")); nav.addEventListener("click", () => { h.classList.remove("open"); b.setAttribute("aria-expanded", "false"); }); h.append(a); if (nav.childElementCount) h.append(b, nav); return h; },
  line: () => el("hr", "pf-hr")
};
export function drawNode(n, ctx) {
  if (n.off) return null; const e = DRAW[n.t](n.c, n, ctx); if (!e) return null; e.classList.add("n-" + n.id); if (n.look) e.classList.add("l-" + n.look); if (ctx.edit) { e.dataset.n = n.id; if (n.eg || (n.c.items || []).some(i => i.eg)) e.dataset.eg = ""; } else e.id = n.id;
  if (n.an && !ctx.edit) { e.classList.add("an", "an-" + n.an.k); e.style.transitionDelay = n.an.wait + "ms"; }
  if (n.kids) { n.kids.forEach(k => { const c = drawNode(k, ctx); if (c) e.append(c); }); if (ctx.edit && !n.kids.length) e.append(el("div", "pf-drop", n.t === "section" ? "Empty section. Drag something in." : "Empty box")); }
  return e;
}
/* The colours, fonts and sizes that everything else is built from */
export function dress(root, site) {
  const v = { bg: site.bg, text: site.text, accent: site.accent, surface: site.surface, on: lum(site.accent) > .36 ? "#0a0a0b" : "#ffffff", head: face(site.head), body: face(site.body), base: site.base + "px", wide: site.wide + "px", round: site.round + "px", pill: site.pill + "px" };
  for (const [k, x] of Object.entries(v)) root.style.setProperty("--" + k, x); root.classList.toggle("pf-light", lum(site.bg) > .4);
}
export const fontsOf = d => { const s = new Set([d.site.head, d.site.body]), look = x => Object.values(x || {}).forEach(t => { if (t.font && t.font[0] !== "@") s.add(t.font); }); d.looks.forEach(l => look(l.s)); d.pages.forEach(p => walk(p.kids, n => look(n.s))); return [...s]; };
export const fontHref = k => new URL(`fonts/${k}.css${new URL(import.meta.url).search}`, import.meta.url).href; /* our own copies: see fonts/README.md */
export function loadFonts(d, target) { fontsOf(d).forEach(k => { const h = fontHref(k); if ([...target.head.querySelectorAll("link")].some(l => l.href === h)) return; const l = target.createElement("link"); l.rel = "stylesheet"; l.href = h; target.head.append(l); }); }
/* Draws one page of a cleaned portfolio into a document. */
export function drawPage(target, d, { page = d.pages[0], edit = false, address = () => "#", open = () => {} } = {}) {
  const old = target.querySelector("audio"), root = el("div", "pf" + (edit ? " pf-edit" : "")); if (old) old.pause(); const ctx = { doc: d, page, edit, address, open, audio: new Audio(), songs: [] }; ctx.audio.preload = "none"; ctx.audio.hidden = true; dress(root, d.site);
  let css = target.getElementById("pf-css"); if (!css) { css = target.createElement("style"); css.id = "pf-css"; target.head.append(css); } css.textContent = cssOf(d, page); loadFonts(d, target);
  page.kids.forEach(n => { const e = drawNode(n, ctx); if (e) root.append(e); });
  if (!edit) { const f = el("footer", "pf-made"), a = el("a", "", "Made with Song Pool"); a.href = "../"; f.append(a); root.append(f); } root.append(ctx.audio);
  target.body.replaceChildren(root); if (!edit) entrances(target); return root;
}
export function entrances(target) {
  const list = [...target.querySelectorAll(".an")], show = e => e.classList.add("in"), W = target.defaultView; if (!W.IntersectionObserver || W.matchMedia("(prefers-reduced-motion:reduce)").matches) return list.forEach(show);
  const ob = new W.IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { show(e.target); ob.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" }); list.forEach(e => ob.observe(e));
}
