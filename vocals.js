/* Listening to a song (vocals.js): makes it small, cuts it where nobody's singing, and sends the pieces to our own small
   server (lyrics/), which answers with the words and their times. Only ever a file the person can already edit. */
export const RATE = 16000;
/* Any audio file, as one channel at 16 kHz. */
export async function soundOf(bytes) {
  const AC = window.AudioContext || window.webkitAudioContext, OC = window.OfflineAudioContext || window.webkitOfflineAudioContext, c = new AC(); let b;
  try { b = await c.decodeAudioData(bytes); } catch (_) { throw new Error("That file couldn't be opened. Try an MP3, WAV or M4A."); } finally { c.close().catch(() => {}); }
  const o = new OC(1, Math.max(1, Math.round(b.duration * RATE)), RATE), n = o.createBufferSource(); n.buffer = b; n.connect(o.destination); n.start(); return (await o.startRendering()).getChannelData(0);
}
/* The same song with the bass out and the voice's range lifted: a second opinion on words a heavy beat covers. */
export async function withoutBass(pcm) {
  const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext, o = new OC(1, pcm.length, RATE), b = o.createBuffer(1, pcm.length, RATE), n = o.createBufferSource(); b.copyToChannel(pcm, 0); n.buffer = b; let at = n;
  for (const [type, frequency, gain, q] of [["highpass", 200, 0, .707], ["highpass", 200, 0, .707], ["peaking", 2200, 5, .7]]) { const f = o.createBiquadFilter(); f.type = type; f.frequency.value = frequency; f.gain.value = gain; f.Q.value = q; at.connect(f); at = f; }
  at.connect(o.destination); n.start(); return (await o.startRendering()).getChannelData(0);
}
const loud = (pcm, a, b) => { let n = 0; for (let i = a; i < b; i++) n += pcm[i] * pcm[i]; return n / Math.max(1, b - a); };
/* Pieces of about half a minute. Each cut goes at the quietest moment nearby, so a word isn't sliced in two. */
export function cuts(pcm, rate = RATE, { aim = 28, slack = 7 } = {}) {
  const out = [], step = Math.round(rate * .02), win = Math.round(rate * .24); let a = 0;
  while ((pcm.length - a) / rate > aim + slack) {
    const lo = a + (aim - slack) * rate, hi = a + (aim + slack) * rate; let best = Infinity, at = a + aim * rate;
    for (let i = lo; i + win < hi; i += step) { const v = loud(pcm, i, i + win); if (v < best) { best = v; at = i + (win >> 1); } }
    out.push([a, Math.round(at)]); a = Math.round(at);
  }
  if ((pcm.length - a) / rate > .3) out.push([a, pcm.length]); return out;
}
export function wavOf(pcm, rate = RATE) {
  const b = new DataView(new ArrayBuffer(44 + pcm.length * 2)), t = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0))); let top = 0; for (const v of pcm) top = Math.max(top, Math.abs(v)); const g = top > .0001 ? .95 / top : 0;
  t(0, "RIFF"); b.setUint32(4, 36 + pcm.length * 2, true); t(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); t(36, "data"); b.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) b.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, pcm[i] * g)) * 32767), true); return new Uint8Array(b.buffer);
}
export const textOf = u => { let s = ""; for (let i = 0; i < u.length; i += 32766) s += btoa(String.fromCharCode(...u.subarray(i, i + 32766))); return s; };
const WHY = { full: "The lyric listener has done all it can for today. Try again tomorrow, or sync by hand.", you: "That's all your listening for today. Try again tomorrow, or sync by hand." };
/* say(done, of) after each piece. alive() false stops it: the song was changed or the person pressed Stop. */
export async function hear(pcm, { at, token, lang = "", say = () => {}, alive = () => true, aim = 28, fetch: ask = (...a) => fetch(...a), wait = ms => new Promise(r => setTimeout(r, ms)) }) {
  const parts = cuts(pcm, RATE, { aim, slack: aim / 4 }), out = new Array(parts.length); let next = 0, done = 0, tongue = lang; if (!parts.length) return []; say(0, parts.length);
  const one = async i => {
    const [a, b] = parts[i], piece = pcm.subarray(a, b); if (loud(piece, 0, piece.length) < 1e-7) return [];
    const body = JSON.stringify({ audio: textOf(wavOf(piece)), lang: tongue });
    for (let go = 0; ; go++) {
      if (!alive()) throw new Error("stopped"); let r; try { r = await ask(at, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + await token() }, body }); } catch (_) { r = null; }
      if (r && r.ok) { const d = await r.json(); if (!tongue && /^[a-z]{2,3}$/.test(d.lang || "")) tongue = d.lang; return (Array.isArray(d.words) ? d.words : []).filter(w => typeof w.w === "string" && isFinite(w.s) && isFinite(w.e)).map(w => ({ ...w, s: w.s + a / RATE, e: w.e + a / RATE })); }
      if (r && r.status === 429) throw new Error(WHY[(await r.json().catch(() => ({}))).why] || WHY.full); if (r && r.status < 500) throw new Error("The lyric listener couldn't take this song."); if (go >= 2) throw new Error("The lyric listener isn't answering. Try again in a minute."); await wait(1500 * (go + 1));
    }
  };
  /* the first piece on its own, because it settles the language, then two at a time */
  const run = async () => { while (next < parts.length) { const i = next++; out[i] = await one(i); say(++done, parts.length); } }; out[0] = await one(next++); say(++done, parts.length); await Promise.all([run(), run()]);
  return out.flat();
}

/* When each line of these lyrics starts. lines() is asked again at the end, in case they were changed meanwhile. A second listen only if the first left a lot to guess. */
export async function timeLines(pcm, lines, opt) {
  const { syncLines } = opt.sync, secs = pcm.length / RATE, say = opt.say || (() => {}), one = await hear(pcm, { ...opt, say: (a, b) => say(a, b) }), a = syncLines(lines(), one, secs), poor = l => l.filter(x => !x.sure).length;
  if (opt.keep) opt.keep(one, secs);
  if (!one.length || !a.length || poor(a) / a.length <= .2) return a;
  let two; try { two = await hear(await withoutBass(pcm), { ...opt, aim: 19, say: (x, y) => say(x, y, true) }); } catch (e) { if (e.message === "stopped") throw e; return a; }
  const again = syncLines(lines(), one, secs), b = syncLines(lines(), two, secs); if (poor(b) >= poor(again)) return again; if (opt.keep) opt.keep(two, secs); return b;
}
/* The words themselves: two listens, side by side, and our server's language model settles which is likelier. */
export async function writeLines(pcm, title, opt) {
  const { linesFrom, pairUp } = opt.sync, say = opt.say || (() => {}), total = cuts(pcm).length + cuts(pcm, RATE, { aim: 19, slack: 19 / 4 }).length; let done = 0; const step = () => say(++done, total + 1); say(0, total + 1);
  const count = () => { let last = 0; return n => { while (last < n) { last++; step(); } }; }, one = await hear(pcm, { ...opt, say: count() }); if (!linesFrom(one).length) return []; if (opt.keep) opt.keep(one, pcm.length / RATE);
  let two = []; try { two = await hear(await withoutBass(pcm), { ...opt, aim: 19, say: count() }); } catch (e) { if (e.message === "stopped") throw e; }
  const pairs = pairUp(one, two), plainly = pairs.map(p => ({ t: p.t, text: p.a || p.b, sure: p.sure && !!p.a })); if (!two.length) return plainly;
  try { const r = await (opt.fetch || ((...a) => fetch(...a)))(opt.at, { method: "POST", ...(AbortSignal.timeout ? { signal: AbortSignal.timeout(90000) } : {}), headers: { "Content-Type": "application/json", Authorization: "Bearer " + await opt.token() }, body: JSON.stringify({ title: String(title || "").slice(0, 100), pairs: pairs.slice(0, 260).map(p => [p.a.slice(0, 200), p.b.slice(0, 200)]) }) }); if (opt.alive && !opt.alive()) throw new Error("stopped"); if (!r.ok) return plainly; const d = await r.json(); return plainly.map((p, i) => { const l = (d.lines || [])[i]; return l && typeof l.text === "string" && l.text.trim() ? { t: p.t, text: l.text.trim().slice(0, 200), sure: l.sure === true } : p; }); }
  catch (e) { if (e.message === "stopped") throw e; return plainly; }
}
