/* One question from the app: is this a member, do we know the song, and if not, what does YouTube have? */
import { pick, bare, seconds } from "./pick.js";
const DAY = 86400, KEEP = 29 * DAY, KEEP_NONE = 3 * DAY, EACH = 40, LONGEST = 6000, YOUTUBE = "https://www.googleapis.com/youtube/v3/";
const line = (v, most) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, most) : "";
const hash = async t => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join("");
/* YouTube's day starts at midnight in California. */
export const today = now => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
const whose = token => { try { return String(JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub || ""); } catch (_) { return ""; } };

export function finder({ fetch, now = Date.now }) {
  const members = new Map(); /* sign-ins that were good a moment ago, in memory only */
  const ask = (url, o = {}) => fetch(url, { ...o, signal: AbortSignal.timeout(LONGEST) });
  /* Only members may read posts. One that doesn't exist answers "not found" to a member and "not allowed" to anyone else. */
  async function member(env, token) {
    const k = await hash(token), t = now(); if ((members.get(k) || 0) > t) return true; for (const [key, till] of members) if (till <= t || members.size > 500) members.delete(key);
    const r = await ask(`https://firestore.googleapis.com/v1/projects/${env.PROJECT}/databases/(default)/documents/posts/is-this-a-member?mask.fieldPaths=kind`, { headers: { Authorization: "Bearer " + token } });
    if (r.status === 404 || r.ok) { members.set(k, t + 10 * 60000); return true; } if (r.status === 401 || r.status === 403) return false; throw new Error("firebase " + r.status);
  }
  async function youtube(env, song) {
    const get = async (what, q) => { const r = await ask(YOUTUBE + what + "?" + new URLSearchParams({ ...q, key: env.YOUTUBE_KEY })), d = await r.json().catch(() => null); if (r.ok) return d; const why = JSON.stringify((d && d.error && d.error.errors) || ""); throw Object.assign(new Error(`youtube ${r.status}`), { full: r.status === 429 || /quota|rateLimit/i.test(why) }); };
    const s = await get("search", { part: "id", type: "video", videoEmbeddable: "true", videoCategoryId: "10", safeSearch: "none", maxResults: "10", fields: "items/id/videoId", q: line(`${bare(song.title)} ${song.by}`, 150) });
    const ids = ((s && s.items) || []).map(i => i && i.id && i.id.videoId).filter(v => /^[\w-]{11}$/.test(v)); if (!ids.length) return [];
    const v = await get("videos", { part: "snippet,contentDetails,status", id: ids.join(","), fields: "items(id,snippet(title,channelTitle,liveBroadcastContent),contentDetails(duration,regionRestriction),status(embeddable,privacyStatus))" });
    const by = new Map(((v && v.items) || []).map(i => [i.id, i]));
    return ids.map(id => by.get(id)).filter(i => i && i.status && i.status.embeddable && i.status.privacyStatus !== "private" && (i.snippet || {}).liveBroadcastContent !== "live").map(i => { const c = i.contentDetails || {}, r = c.regionRestriction || {}; return { id: i.id, title: line(i.snippet.title, 200), channel: line(i.snippet.channelTitle, 100), secs: seconds(c.duration), ...(r.blocked ? { no: r.blocked } : {}), ...(r.allowed ? { only: r.allowed } : {}) }; });
  }
  /* { status, body, did }. did: what happened, for the log. */
  return async function answer(env, { token, body, country }) {
    if (!token || token.length > 5000) return { status: 401, body: {}, did: "no sign-in" }; if (!await member(env, token)) return { status: 403, body: {}, did: "not a member" };
    const song = { title: line(body && body.title, 200), by: line(body && body.by, 200), secs: Math.max(0, Math.min(7200, Math.round(Number(body && body.secs) || 0))) }; if (!bare(song.title)) return { status: 400, body: {}, did: "no name" };
    const reply = list => ({ status: 200, body: { ids: pick(song, list, country) } }), at = "s:" + await hash(`${bare(song.title)}\n${song.by}`.toLowerCase()), had = await env.SEEN.get(at, "json"); if (Array.isArray(had)) return { ...reply(had), did: "known" };
    const day = today(now()), mine = `n:${day}:${await hash(`${env.YOUTUBE_KEY}\n${whose(token)}`)}`, [full, used] = await Promise.all([env.SEEN.get("full:" + day), env.SEEN.get(mine)]); if (full) return { status: 429, body: { why: "full" }, did: "full" }; if (Number(used) >= EACH) return { status: 429, body: { why: "you" }, did: "one member's share" };
    let list; try { list = await youtube(env, song); } catch (e) { if (!e.full) throw e; await env.SEEN.put("full:" + day, "1", { expirationTtl: 2 * DAY }); return { status: 429, body: { why: "full" }, did: "just ran out" }; }
    await Promise.all([env.SEEN.put(at, JSON.stringify(list), { expirationTtl: list.length ? KEEP : KEEP_NONE }), env.SEEN.put(mine, String((Number(used) || 0) + 1), { expirationTtl: 2 * DAY })]); return { ...reply(list), did: list.length ? "found" : "nothing there" };
  };
}
