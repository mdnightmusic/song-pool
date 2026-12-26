/* Stand-ins for YouTube, Firebase and Cloudflare's store. What a song is called decides what happens to it:
   nowhere: not on YouTube. mute: found, but never starts. refused: the first video can't play on other sites, the second can. shut: none of them can. quota: used up for today. broken: YouTube is down. */
export const store = () => { const m = new Map(); return { m, get: async (k, t) => m.has(k) ? (t === "json" ? JSON.parse(m.get(k).v) : m.get(k).v) : null, put: async (k, v, o = {}) => void m.set(k, { v, ...o }) }; };
const json = (d, status = 200) => new Response(JSON.stringify(d), { status }), id = (start, n) => (start + n.toString(36).toUpperCase().padStart(11 - start.length, "0")).slice(0, 11);
export function world({ members = () => true, real = null } = {}) {
  const videos = new Map(), asked = []; let n = 0;
  const make = (start, x) => { const i = id(start, ++n); videos.set(i, { id: i, snippet: { title: x.title, channelTitle: x.channel, liveBroadcastContent: "none" }, contentDetails: { duration: `PT${x.secs}S`, ...(x.region ? { regionRestriction: x.region } : {}) }, status: { embeddable: x.embeddable !== false, privacyStatus: "public" } }); return i; };
  async function fetch(url, o = {}) {
    const u = new URL(url), q = u.searchParams; asked.push(u.href);
    if (u.hostname === "firestore.googleapis.com") return members((o.headers || {}).Authorization) ? json({ error: { status: "NOT_FOUND" } }, 404) : json({ error: { status: "PERMISSION_DENIED" } }, 403);
    if (u.pathname.endsWith("/videos")) return json({ items: q.get("ids") || q.get("id").split(",").map(i => videos.get(i)).filter(Boolean) });
    if (!u.pathname.endsWith("/search")) return json({}, 404); const words = q.get("q"), has = w => new RegExp(`\\b${w}\\b`, "i").test(words), give = l => json({ items: l.map(videoId => ({ id: { videoId } })) });
    if (has("quota")) return json({ error: { errors: [{ reason: "quotaExceeded" }] } }, 403); if (has("broken")) return json({}, 500); if (has("nowhere")) return give([]);
    if (real) { const hit = real.find(r => words.toLowerCase().includes(r.title.toLowerCase()) && words.toLowerCase().includes(r.by.toLowerCase())); if (!hit) return give([]); return give(hit.videos.map(v => { videos.set(v.id, { id: v.id, snippet: { title: v.title, channelTitle: v.channel, liveBroadcastContent: "none" }, contentDetails: { duration: `PT${v.secs}S` }, status: { embeddable: true, privacyStatus: "public" } }); return v.id; })); }
    const good = { title: words, channel: words + " - Topic", secs: 180 }, start = has("mute") ? "Mute" : has("shut") ? "Refuse" : has("end3") ? "End3" : "Song";
    return give([make("Bad", { title: words + " karaoke cover", channel: "Sing Along", secs: 181 }), make(has("refused") ? "Refuse" : start, good), make(start, { ...good, channel: words, title: words + " official video" })]);
  }
  return { fetch, asked, videos, make };
}
