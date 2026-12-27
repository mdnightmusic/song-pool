/* Draws one public page. The page itself (u/index.html) and the preview in the builder both use this,
   so they can't differ. A page is made by someone else: everything goes in as text, never as HTML,
   and only plain web, email and phone links get through. */
export const THEMES = [["night", "Night"], ["paper", "Paper"], ["cover", "Cover photo"]], LAYOUTS = [["links", "Links"], ["portfolio", "Portfolio"]];
/* type: [name, fields]. A field is [key, label, kind, hint]. The builder makes its forms from this. */
export const BLOCKS = {
  link: ["Link", [["title", "Title"], ["url", "Address", "url", "https://"]]],
  song: ["Song", [["src", "Song", "song"], ["title", "Title"], ["note", "Under the title", "", "Optional"], ["image", "Cover", "image"]]],
  release: ["Release", [["title", "Title"], ["note", "Year or type", "", "2027, EP"], ["url", "Where to hear it", "url", "https://"], ["image", "Cover", "image"]]],
  photo: ["Photo", [["image", "Photo", "image"], ["title", "Caption", "", "Optional"]]],
  video: ["Video", [["url", "YouTube or Vimeo address", "url", "https://"], ["title", "Title"]]],
  text: ["Text", [["title", "Heading"], ["text", "Text", "area"]]],
  dates: ["Dates", [["title", "Heading", "", "Shows"], ["text", "One per line", "area", "12 Mar 2027, The Zoo, Brisbane"]]],
  credits: ["Credits", [["title", "Heading", "", "Credits"], ["text", "One per line", "area", "Neon Stains, producer"]]],
  contact: ["Contact", [["title", "Button", "", "Bookings"], ["url", "Email, phone or address", "contact", "you@example.com"]]]
};
const cut = (v, n) => typeof v === "string" ? v.slice(0, n) : "";
export const webUrl = v => { try { const u = new URL(cut(v, 2000).trim()); return /^https?:$/.test(u.protocol) && !u.username ? u.href : ""; } catch (_) { return ""; } };
const picture = v => { const u = webUrl(v); return u.startsWith("https:") ? u : ""; };
export function contactUrl(v) {
  const s = cut(v, 300).trim();
  if (/^[^\s@/?&]+@[^\s@/?&]+\.[a-z]{2,}$/i.test(s)) return "mailto:" + s;
  if (/^\+?[\d\s()-]{6,20}$/.test(s)) return "tel:" + s.replace(/[^\d+]/g, "");
  return webUrl(s);
}
export function videoOf(v) {
  let u; try { u = new URL(cut(v, 500).trim()); } catch (_) { return null; }
  const h = u.hostname.replace(/^(www|m|music)\./, ""), yt = h === "youtu.be" ? u.pathname.slice(1) : h === "youtube.com" ? u.searchParams.get("v") || (/^\/(shorts|embed|live)\/([\w-]+)/.exec(u.pathname) || [])[2] : "";
  if (yt && /^[\w-]{11}$/.test(yt)) return { src: `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1`, still: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` };
  const vm = /^vimeo\.com$/.test(h) && /^\/(\d{5,12})/.exec(u.pathname); return vm ? { src: `https://player.vimeo.com/video/${vm[1]}?autoplay=1`, still: "" } : null;
}
/* Whatever comes in, a page with the right shape comes out. */
export function clean(p) {
  p = p && typeof p === "object" ? p : {}; const pick = (v, l) => l.some(x => x[0] === v) ? v : l[0][0];
  return { layout: pick(p.layout, LAYOUTS), theme: pick(p.theme, THEMES), accent: /^#[0-9a-f]{6}$/i.test(p.accent) ? p.accent : "#c8ff16", font: /^[a-z]{2,10}$/.test(p.font) ? p.font : "inter",
    name: cut(p.name, 80), bio: cut(p.bio, 400), photo: picture(p.photo), cover: picture(p.cover),
    socials: (Array.isArray(p.socials) ? p.socials : []).slice(0, 10).map(s => ({ key: cut(s && s.key, 20), label: cut(s && s.label, 40), href: webUrl(s && s.href) })).filter(s => s.href),
    blocks: (Array.isArray(p.blocks) ? p.blocks : []).slice(0, 60).filter(b => b && Object.hasOwn(BLOCKS, b.type)).map(b => ({ id: cut(b.id, 20), type: b.type, off: b.off === true, title: cut(b.title, 120), note: cut(b.note, 160), text: cut(b.text, 4000), url: cut(b.url, 2000), src: picture(b.src), image: picture(b.image), ...(b.type === "song" && b.made === "studio" ? { made: "studio" } : {}) })) };
}
const FACES = { inter: "Inter", grotesk: "Space Grotesk", mono: "JetBrains Mono", archivo: "Archivo", sora: "Sora", dm: "DM Sans", syne: "Syne" };
export const ICON = { instagram: "M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM17.5 6.5h.01", tiktok: "M14 3v11.500a4 4 0 1 1-4-4M14 3c.3 3 2.500 5 5.500 5", twitter: "M4 4l16 16M20 4L4 20", youtube: "M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM10 9.500v5l4.500-2.500z", soundcloud: "M2 13v3M5 11v6M8 9v8M11 7v10h7a3.500 3.500 0 0 0 0-7 6 6 0 0 0-7-3", spotify: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM7 9.500c3.500-1 7-.7 10 1M7.500 12.700c3-.8 5.700-.5 8.200.9M8 15.700c2.400-.6 4.500-.4 6.500.8", website: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2c5 6 5 14 0 20M12 2c-5 6-5 14 0 20" };
export const PLAY = "M8 5l11 7-11 7z", PAUSE = "M8 5v14M16 5v14";
export const lum = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
export function icon(d, fill) { const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); if (fill) s.classList.add("fill"); p.setAttribute("d", d); s.append(p); return s; }
function link(href, cls, text) { const a = el("a", cls, text); a.href = href; if (/^http/.test(href)) { a.target = "_blank"; a.rel = "noopener noreferrer nofollow"; } return a; }
function img(src, cls, alt = "") { const i = el("img", cls); i.src = src; i.alt = alt; i.loading = "lazy"; i.referrerPolicy = "no-referrer"; i.onerror = () => i.remove(); return i; }

const DRAW = {
  link: b => { const u = webUrl(b.url); return u && link(u, "pg-link", b.title || new URL(u).hostname); },
  contact: b => { const u = contactUrl(b.url); return u && link(u, "pg-link", b.title || "Get in touch"); },
  release: b => { const u = webUrl(b.url), e = u ? link(u, "pg-card") : el("div", "pg-card"); if (!b.title && !b.image) return null; const c = el("span", "pg-cover"); if (b.image) c.append(img(b.image)); e.append(c, el("b", "", b.title || "Untitled")); if (b.note) e.append(el("small", "", b.note)); return e; },
  photo: b => { if (!b.image) return null; const f = el("figure", "pg-photo"); f.append(img(b.image, "", b.title)); if (b.title) f.append(el("figcaption", "", b.title)); return f; },
  text: b => { if (!b.title && !b.text) return null; const s = el("section", "pg-text"); if (b.title) s.append(el("h2", "", b.title)); if (b.text) s.append(el("p", "", b.text)); return s; },
  dates: b => lines(b, "Shows"), credits: b => lines(b, "Credits"),
  video: b => { const v = videoOf(b.url); if (!v) return null; const f = el("figure", "pg-video"), p = el("button"); p.type = "button"; p.setAttribute("aria-label", "Play " + (b.title || "video")); if (v.still) p.append(img(v.still)); p.append(icon(PLAY, true));
    p.onclick = () => { const i = el("iframe"); i.src = v.src; i.title = b.title || "Video"; i.allow = "autoplay; fullscreen; encrypted-media; picture-in-picture"; i.allowFullscreen = true; i.referrerPolicy = "strict-origin-when-cross-origin"; p.replaceWith(i); }; f.append(p); if (b.title) f.append(el("figcaption", "", b.title)); return f; },
  song: (b, pg) => { if (!b.src) return null; const d = el("div", "pg-song"), p = el("button"), c = el("span", "pg-cover"), t = el("div"), bar = el("input"), title = b.title || "Untitled"; if (b.image) c.append(img(b.image)); p.type = "button"; bar.type = "range"; bar.min = 0; bar.max = 1000; bar.value = 0; bar.hidden = true; bar.setAttribute("aria-label", "Where in " + title);
    t.append(el("b", "", title)); if (b.note) t.append(el("small", "", b.note)); if (b.made) { const m = el("a", "pg-made", "Made on Song Pool: Studio"); m.href = "https://studio.mdnightmusic.workers.dev/"; m.target = "_blank"; m.rel = "noopener"; t.append(m); } t.append(bar); d.append(c, t, p); const au = pg.audio, mine = () => au.src === b.src;
    const paint = () => { const on = mine() && !au.paused; p.replaceChildren(icon(on ? PAUSE : PLAY, !on)); p.setAttribute("aria-label", (on ? "Pause " : "Play ") + title); d.classList.toggle("on", mine()); bar.hidden = !mine(); if (mine() && au.duration) bar.value = au.currentTime / au.duration * 1000; }; paint();
    p.onclick = () => { if (!mine()) au.src = b.src; if (au.paused) au.play().catch(() => {}); else au.pause(); }; bar.oninput = () => { if (mine() && au.duration) au.currentTime = bar.value / 1000 * au.duration; };
    for (const e of ["play", "pause", "timeupdate", "emptied"]) au.addEventListener(e, paint); au.addEventListener("ended", () => { const n = pg.songs[pg.songs.indexOf(p) + 1]; if (mine() && n) n.click(); }); pg.songs.push(p); return d; }
};
function lines(b, name) {
  const rows = b.text.split("\n").map(l => l.trim()).filter(Boolean).slice(0, 80); if (!rows.length) return null;
  const s = el("section", "pg-lines"), u = el("ul"); s.append(el("h2", "", b.title || name)); rows.forEach(r => { const [first, ...rest] = r.split(","), li = el("li"); li.append(el("b", "", first.trim())); if (rest.length) li.append(el("span", "", rest.join(",").trim())); u.append(li); }); s.append(u); return s;
}
/* Blocks of the same kind in a row sit together: photos and releases as a grid, songs and links as a list. */
export function drawPage(root, raw, { preview = false } = {}) {
  const p = clean(raw), old = root.querySelector("audio"); if (old) old.pause();
  const pg = el("main", `pg pg-${p.layout} pg-${p.theme}${preview ? " pg-preview" : ""}`), wrap = el("div", "pg-wrap"), ctx = { audio: new Audio(), songs: [] }; ctx.audio.preload = "none"; ctx.audio.hidden = true;
  pg.style.setProperty("--ac", p.accent); pg.style.setProperty("--on", lum(p.accent) > .36 ? "#0a0a0b" : "#fff"); if (FACES[p.font]) pg.style.setProperty("--face", `"${FACES[p.font]}"`);
  if (p.cover) { const c = el("div", "pg-top"); c.append(img(p.cover)); pg.append(c); }
  const head = el("header", "pg-head" + (p.cover ? " has-cover" : "")); if (p.photo) head.append(img(p.photo, "pg-face", p.name)); head.append(el("h1", "", p.name || "Untitled")); if (p.bio) head.append(el("p", "", p.bio));
  if (p.socials.length) { const n = el("nav", "pg-social"); n.setAttribute("aria-label", "Social links"); p.socials.forEach(s => { const a = link(s.href); a.setAttribute("aria-label", s.label); a.title = s.label; a.append(icon(ICON[s.key] || ICON.website)); n.append(a); }); head.append(n); }
  wrap.append(head); let run = null, kind = "";
  p.blocks.filter(b => !b.off).forEach(b => { const e = DRAW[b.type](b, ctx); if (!e) return; const k = b.type === "contact" ? "link" : b.type; if (k !== kind || !run) { run = el("div", "pg-run pg-run-" + k); wrap.append(run); kind = k; } run.append(e); });
  const foot = el("footer", "pg-foot"), a = el("a", "", "Made with Song Pool"); a.href = preview ? "#/page" : "../"; foot.append(a); wrap.append(foot); pg.append(wrap, ctx.audio); root.replaceChildren(...root.querySelectorAll("link"), pg); return p;
}
/* Our own copies, in fonts/. Files there go by the portfolio's names for them. */
export const fontHref = k => FACES[k] ? new URL(`fonts/${k === "mono" ? "jetbrains" : k}.css${new URL(import.meta.url).search}`, import.meta.url).href : "";
