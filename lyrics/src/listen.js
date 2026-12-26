/* One piece of a song in, its words and their times out. Or two listens of a whole song in, and the likelier words out (mend.js). */
import { mend } from "./mend.js";
const PIECE = 45, RATE = 32000, MEND = 120; /* seconds a piece can be; bytes in a second of 16-bit, 16 kHz, one channel; what settling the words costs, as seconds of listening */
const hash = async t => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
const whose = token => { try { return String(JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).user_id || ""); } catch (_) { return ""; } };
export const day = ms => new Date(ms).toISOString().slice(0, 10);
export const secondsOf = audio => Math.max(0, (Math.floor(audio.length * 3 / 4) - 44) / RATE);

export function listener({ fetch: ask, now = Date.now }) {
  const members = new Map(); /* sign-ins that were good a moment ago, in memory only */
  /* Only members may read posts. One that doesn't exist answers "not found" to a member and "not allowed" to anyone else. */
  async function member(env, token) {
    const k = await hash(token), t = now(); if ((members.get(k) || 0) > t) return true; for (const [key, till] of members) if (till <= t || members.size > 500) members.delete(key);
    const r = await ask(`https://firestore.googleapis.com/v1/projects/${env.PROJECT}/databases/(default)/documents/posts/is-this-a-member?mask.fieldPaths=kind`, { headers: { Authorization: "Bearer " + token } });
    if (r.status === 404 || r.ok) { members.set(k, t + 10 * 60000); return true; } if (r.status === 401 || r.status === 403) return false; throw new Error("firebase " + r.status);
  }
  /* Takes the cost off today's share, does the work, and gives it back if the work failed. */
  async function paid(env, token, cost, work) {
    if (!await member(env, token)) return { status: 403, body: {}, did: "not a member" };
    const today = day(now()), who = await hash("lyrics\n" + whose(token)), meter = env.METER.get(env.METER.idFromName("today")), may = await meter.use(today, who, cost, Number(env.EACH), Number(env.ALL));
    if (may !== "ok") return { status: 429, body: { why: may }, did: "limit: " + may };
    try { return await work(); }
    catch (e) { await meter.use(today, who, -cost, 1e9, 1e9); const m = String(e && e.message); if (/neuron|allocation|4006|3036/i.test(m)) return { status: 429, body: { why: "full" }, did: "free allowance used up" }; throw new Error("ai " + (/\b\d{3,4}\b/.exec(m) || ["failed"])[0]); }
  }
  return async (env, { token, body }) => {
    if (!token || token.length > 5000) return { status: 401, body: {}, did: "no sign-in" }; if (!body || typeof body !== "object") return { status: 400, body: {}, did: "bad question" };
    if (body.pairs !== undefined) {
      const { pairs, title = "" } = body; if (!Array.isArray(pairs) || !pairs.length || pairs.length > 260 || typeof title !== "string" || !pairs.every(p => Array.isArray(p) && p.length === 2 && p.every(t => typeof t === "string" && t.length <= 200))) return { status: 400, body: {}, did: "bad question" };
      return paid(env, token, MEND, async () => ({ status: 200, body: { lines: await mend(env.AI, env.PICKER, pairs, title) }, did: "settled" }));
    }
    const { audio, lang = "" } = body; if (typeof audio !== "string" || !audio.startsWith("UklGR") || !/^[A-Za-z0-9+/]+=*$/.test(audio.slice(0, 200)) || typeof lang !== "string" || !/^([a-z]{2,3})?$/.test(lang)) return { status: 400, body: {}, did: "bad question" };
    const secs = secondsOf(audio); if (secs < .3 || secs > PIECE + .5) return { status: 413, body: {}, did: "wrong size" };
    return paid(env, token, secs, async () => {
      const r = await env.AI.run(env.MODEL, { audio, task: "transcribe", ...(lang ? { language: lang } : {}), condition_on_previous_text: false, vad_filter: false, beam_size: 5 });
      return { status: 200, body: { words: wordsOf(r), lang: (r && r.transcription_info && r.transcription_info.language) || lang }, did: "listened", secs: Math.round(secs) };
    });
  };
}

/* The model makes things up in the quiet parts: the same bit over and over, or words where nobody sings. Those pieces are left out. */
export function wordsOf(r) {
  const out = [];
  for (const s of (r && r.segments) || []) {
    if (Number(s.no_speech_prob) > .85 && Number(s.avg_logprob) < -.8 || Number(s.compression_ratio) > 2.8) continue;
    const sure = Number(s.avg_logprob ?? 0) > -.7;
    let first = true; /* it starts a line of its own where a singer would */
    for (const w of s.words || []) { const t = String(w.word || "").trim(), a = Number(w.start), b = Number(w.end); if (t && isFinite(a) && isFinite(b)) out.push({ w: t.slice(0, 60), s: Math.round(a * 100) / 100, e: Math.round(Math.max(a, b) * 100) / 100, ...(first ? { n: 1 } : {}), ...(sure ? {} : { sure: false }) }), first = false; }
  }
  return out;
}

/* Seconds used today. One small counter for everybody, so two pieces at once can't slip past the limit. */
export function count(store) {
  return (today, who, secs, each, all) => {
    let d = store.get("d"); if (!d || d.day !== today) d = { day: today, all: 0, by: {} };
    const mine = d.by[who] || 0; if (secs > 0 && d.all + secs > all) return "full"; if (secs > 0 && mine + secs > each) return "you";
    d.by[who] = Math.max(0, mine + secs); d.all = Math.max(0, d.all + secs); store.put("d", d); return "ok";
  };
}
