/* Pictures and names to go with a search. All of it is free and public, asked from the person's own device, remembered for
   the visit and never saved. Anything that fails just means no picture: the search works without it.
     Wikidata: whether there's a photo of an artist, by Apple's number for them. Wikimedia Commons: that photo, and who to
     credit. Spotify's and YouTube's oEmbed: the name (and Spotify's cover) of a link someone pasted. */
const WIKI = "https://query.wikidata.org/sparql?format=json&query=", PHOTOS = "https://commons.wikimedia.org/w/api.php?", LONGEST = 5000, IN_ONE = 100;
const OEMBED = { Spotify: "https://open.spotify.com/oembed?url=", YouTube: "https://www.youtube.com/oembed?format=json&url=" };
const number = v => /^\d{1,15}$/.test(String(v)) ? String(v) : "", line = (v, most) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, most);
/* Their pictures, from their own servers only. */
function picture(v, hosts) { try { const u = new URL(String(v)); return u.protocol === "https:" && hosts.some(h => u.hostname === h || u.hostname.endsWith("." + h)) ? u.href : ""; } catch (_) { return ""; } }
/* Wikidata's answer, checked: Apple's number to a file's name. */
export function wikiRead(d) {
  const out = new Map();
  for (const r of (d && d.results && Array.isArray(d.results.bindings) ? d.results.bindings : [])) {
    const v = k => r && r[k] && typeof r[k].value === "string" ? r[k].value : "", a = number(v("artist")); let file = "";
    try { file = decodeURIComponent((/\/Special:FilePath\/([^?#]+)$/.exec(v("img")) || [])[1] || "").replace(/_/g, " "); } catch (_) { /* no photo */ }
    if (a && file && !/[|#<>[\]{}]/.test(file) && !out.has(a)) out.set(a, file);
  }
  return out;
}
/* Only photos that are free to use with a credit, or without one. */
export function photoRead(d, plain) {
  const out = new Map(), said = (m, k) => m && m[k] && m[k].value !== undefined ? m[k].value : "";
  for (const p of Object.values((d && d.query && d.query.pages) || {})) {
    const i = p && Array.isArray(p.imageinfo) && p.imageinfo[0]; if (!i) continue; const m = i.extmetadata, terms = line(said(m, "LicenseShortName"), 40), src = picture(i.thumburl, ["wikimedia.org"]);
    if (!src || !/^(CC BY(-SA)?|CC0|Public domain)\b/i.test(terms) || /\b(NC|ND)\b/i.test(terms)) continue;
    out.set(String(p.title).replace(/^File:/, "").replace(/_/g, " "), { src, by: line(plain(said(m, "Artist")), 80) || "Unknown", terms, page: picture(i.descriptionurl, ["wikimedia.org"]), law: picture(said(m, "LicenseUrl"), ["creativecommons.org"]) });
  }
  return out;
}
export function finder({ get = (u, o) => fetch(u, o), plain = t => String(t) } = {}) {
  const photos = new Map(), looked = new Set(), names = new Map(); /* looked: artists asked about already */
  const ask = async url => { const r = await get(url, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout ? AbortSignal.timeout(LONGEST) : undefined }); if (!r.ok) throw Object.assign(new Error("no answer"), { status: r.status }); return r.json(); };
  return {
    photoOf: x => { const p = photos.get(x.id); return p && p.src ? p : null; },
    /* Photos of the artists on the page. more() is told when they're in. Nothing is asked for twice, and nothing here ever fails. */
    async look(list, more) {
      const ids = [...new Set(list.filter(x => x && x.kind === "musicArtist").map(x => number(x.id)))].filter(i => i && !looked.has(i)).slice(0, IN_ONE); if (!ids.length) return; ids.forEach(i => looked.add(i));
      try {
        const files = wikiRead(await ask(WIKI + encodeURIComponent(`SELECT ?artist ?img WHERE { VALUES ?artist { ${ids.map(i => `"${i}"`).join(" ")} } ?i wdt:P2850 ?artist; wdt:P18 ?img } LIMIT 500`))), have = ids.filter(i => files.has(i)).slice(0, 50); if (!have.length) return;
        const got = photoRead(await ask(PHOTOS + new URLSearchParams({ action: "query", format: "json", origin: "*", prop: "imageinfo", iiprop: "url|extmetadata", iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl", iiurlwidth: "250", titles: have.map(i => "File:" + files.get(i)).join("|") })), plain);
        have.forEach(i => { const p = got.get(files.get(i)); if (p) photos.set(i, p); }); if (got.size) more();
      } catch (e) { console.warn("photos:", e && e.message); }
    },
    /* What a pasted link is called: { title, cover }, or null. */
    async shown(e) {
      if (!OEMBED[e.name]) return null; if (names.has(e.page)) return names.get(e.page);
      try { const d = await ask(OEMBED[e.name] + encodeURIComponent(e.page)), it = { title: line(d && d.title, 200), cover: e.name === "Spotify" ? picture(d && d.thumbnail_url, ["scdn.co", "spotifycdn.com"]) : "" }; names.set(e.page, it); return it; } catch (x) { if (x && x.status === 404) names.set(e.page, null); return null; }
    }
  };
}
