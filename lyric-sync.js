/* Matching lyrics to what was heard (lyric-sync.js). Nothing here touches the page or the network.
   heard: [{ w, s, e }], one per word, in seconds. A mishearing is fine: words are matched in order, by how alike they are. */
export const plain = w => String(w || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]/gu, "");
const wordsOf = line => String(line || "").split(/[\s\-–—/]+/).map(plain).filter(Boolean);
/* "[Chorus]", "(Verse 2)", "Hook:" on their own line are labels, not words anyone sings. */
const LABEL = /^\s*(?:\[[^\]]*\]|[(]?\s*(?:intro|verse|pre-?chorus|chorus|post-?chorus|hook|bridge|refrain|interlude|break|outro)\s*\d*\s*(?:x\s*\d+)?\s*[):]?)\s*$/i;
export const isLabel = line => LABEL.test(String(line || ""));

/* 1 the same, 0 nothing alike. */
export function alike(a, b) {
  if (a === b) return 1; const n = a.length, m = b.length; if (!n || !m || Math.abs(n - m) > Math.max(n, m) * .6) return 0;
  let row = Array.from({ length: m + 1 }, (_, i) => i);
  for (let i = 1; i <= n; i++) { let was = row[0]; row[0] = i; for (let j = 1; j <= m; j++) { const up = row[j]; row[j] = Math.min(up + 1, row[j - 1] + 1, was + (a[i - 1] === b[j - 1] ? 0 : 1)); was = up; } }
  return 1 - row[m] / Math.max(n, m);
}

/* Which heard word each lyric word is, or -1. The best match of the whole song at once, so one bad patch can't push the rest out. */
export function match(want, heard) {
  const n = want.length, m = heard.length, SKIP = .45, W = m + 1, best = new Float32Array((n + 1) * W), from = new Uint8Array((n + 1) * W), seen = new Map();
  const like = (a, b) => { const k = a + " " + b; let v = seen.get(k); if (v === undefined) { v = alike(a, b); seen.set(k, v); } return v; };
  for (let i = 1; i <= n; i++) { best[i * W] = -i * SKIP; from[i * W] = 1; }
  for (let j = 1; j <= m; j++) { best[j] = -j * SKIP * .5; from[j] = 2; }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const a = like(want[i - 1], heard[j - 1]), both = best[(i - 1) * W + j - 1] + (a >= .5 ? a * 2 - .6 + Math.min(want[i - 1].length, 6) * .05 : -1.2), miss = best[(i - 1) * W + j] - SKIP, extra = best[i * W + j - 1] - SKIP * .5;
    const v = Math.max(both, miss, extra); best[i * W + j] = v; from[i * W + j] = v === both ? 3 : v === miss ? 1 : 2;
  }
  const out = new Array(n).fill(-1); let i = n, j = m;
  while (i > 0 || j > 0) { const f = from[i * W + j]; if (f === 3) { i--; j--; if (like(want[i], heard[j]) >= .5) out[i] = j; } else if (f === 1) i--; else j--; }
  return out;
}

/* When each line starts. sure: false where the line was worked out from its neighbours, so a person should listen. */
export function syncLines(lines, heard, length = 0) {
  const ears = sung(heard).filter(h => plain(h.w) && isFinite(h.s)).sort((a, b) => a.s - b.s), want = [], first = [];
  lines.forEach((l, i) => { first[i] = want.length; if (!isLabel(l)) want.push(...wordsOf(l)); }); first.push(want.length);
  const hit = match(want, ears.map(h => plain(h.w))), pace = ears.length > 1 ? Math.min(.6, Math.max(.12, ears.reduce((n, h) => n + Math.max(.05, h.e - h.s), 0) / ears.length)) : .3;
  const out = lines.map((text, i) => {
    const from = first[i], to = first[i + 1]; if (from === to) return { text, t: null, sure: false, empty: true };
    let k = from; while (k < to && hit[k] < 0) k++; if (k === to) return { text, t: null, sure: false };
    const got = hit.slice(from, to).filter(x => x >= 0).length; let taken = -1; for (let q = from - 1; q >= 0 && taken < 0; q--) taken = hit[q];
    /* its first words were misheard: go back over the sounds that were there, then guess the rest, but never into the word before */
    let j = hit[k], left = k - from; while (left > 0 && j - 1 > taken && ears[j].s - ears[j - 1].e < .5) { j--; left--; }
    const h = ears[j], before = j > 0 ? ears[j - 1].e : 0;
    return { text, t: left ? Math.max(Math.min(before, h.s), h.s - left * pace) : h.s, sure: got / (to - from) >= .5 && k - from <= 2 };
  });
  /* lines nobody heard: spread between their neighbours by how many words they have */
  const real = out.filter(l => !l.empty), size = l => Math.max(1, wordsOf(l.text).length);
  for (let i = 0; i < real.length; i++) {
    if (real[i].t !== null) continue; let j = i; while (j < real.length && real[j].t === null) j++;
    const a = i ? real[i - 1] : null, start = a ? a.t : 0, end = j < real.length ? real[j].t : Math.max(start, length || start + (j - i + 1) * 3), gap = real.slice(a ? i - 1 : i, j), all = gap.reduce((n, l) => n + size(l), 0);
    let done = a ? size(a) : 0; for (let k = i; k < j; k++) { real[k].t = start + (end - start) * done / Math.max(1, all); done += size(real[k]); } i = j;
  }
  let last = 0; for (const l of real) { l.t = Math.round(Math.max(last, l.t) * 100) / 100; last = l.t; }
  /* a label isn't sung: it goes with the line after it */
  let after = last; for (let i = out.length - 1; i >= 0; i--) { if (out[i].empty) { out[i].t = after; out[i].sure = out[i].label = true; } else after = out[i].t; }
  return out.filter(l => String(l.text || "").trim()).map(({ text, t, sure, label }) => ({ text, t, sure, ...(label ? { label } : {}) }));
}

/* What Whisper writes when nobody's singing. Only taken out when it stands alone, with quiet on both sides. */
const PHANTOM = /^(?:(?:and )?well be (?:right|back|seeing|right back).*|thank ?(?:you|s)(?: (?:so|very) much)?|thanks? (?:you )?for (?:watching|listening)|(?:please )?(?:like and )?subscribe|bye(?: bye)?|you|see you (?:next time|in the next (?:one|video))|subtitles? by.*|amaraorg.*|music|applause)$/;
export function sung(heard, quiet = 2.5) {
  const out = []; let a = 0; while (a < heard.length) { let b = a; while (b + 1 < heard.length && heard[b + 1].s - heard[b].e < quiet) b++; const l = heard.slice(a, b + 1), t = l.map(h => String(h.w).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").trim()).join(" ").trim(); if (!(l.length <= 7 && PHANTOM.test(t))) out.push(...l); a = b + 1; }
  return out;
}
/* Lines out of nothing but heard words. Every way of cutting it is weighed at once: a held or paused word, the end of a
   sentence or a capital says "new line", and so does a line getting long. A line never ends on "the" or "my" if it can help it. */
const WEAK = new Set("a an the and but or to of in on at my your our his her their its for with from by i im ive we you is are was were that this if so than as".split(" "));
/* Words a line often starts with. With a capital and no full stop before it, it's a new line, not a name. */
const STARTS = new Set("got get see like been just you yeah and but when what where how why who she he they we my this that it its no not dont cant let give tell told said say if so now baby uh oh ooh keep come look know never all every too one she's he's they're we're you're could would should had have has did do was were ain't gonna gotta wanna tryna still still then there for with from all put run take make made".split(" ").map(plain));
export function linesFrom(heard, { aim = 36, most = 58, breath = 1.4 } = {}) {
  const ears = sung(heard).filter(h => plain(h.w)).map(h => ({ ...h, w: String(h.w).trim() })), out = [], small = new Set(ears.filter(h => /^\p{Ll}/u.test(h.w)).map(h => plain(h.w))); /* a word that's also there without a capital isn't a name */
  const pause = i => ears[i + 1].s - ears[i].s - .1 - Math.min(9, ears[i].w.length) * .05; /* how much longer than it needed */
  const worth = i => { const w = ears[i].w, next = ears[i + 1].w; return Math.max(0, Math.min(1, Math.max(pause(i), (ears[i + 1].s - ears[i].e) * 1.5))) * 5 + (/[.!?]$/.test(w) ? 2.5 : /[,;:]$/.test(w) ? 1.4 : 0) + (ears[i + 1].n ? 6 : /^\p{Lu}/u.test(next) && !/^I\b/.test(next) ? (!/[.,;:!?]$/.test(w) && (small.has(plain(next)) || STARTS.has(plain(next))) ? 5 : 1) : 0) - (WEAK.has(plain(w)) ? 2 : 0); };
  let a = 0; while (a < ears.length) { /* a real silence always ends a line, so each stretch between them is worked out on its own */
    let b = a; while (b + 1 < ears.length && ears[b + 1].s - ears[b].e < breath) b++; const n = b - a + 1, best = new Array(n + 1).fill(-Infinity), back = new Array(n + 1).fill(0); best[0] = 0;
    for (let j = 1; j <= n; j++) { let len = -1; for (let i = j - 1; i >= 0; i--) { len += ears[a + i].w.length + 1; if (len > most && i < j - 1) break; const v = best[i] - Math.abs(len - aim) ** 1.5 / 55 + (j < n ? worth(a + j - 1) : 0) - 1.5; if (v > best[j]) { best[j] = v; back[j] = i; } } }
    const ends = []; for (let j = n; j > 0; j = back[j]) ends.unshift([back[j], j]); for (const [i, j] of ends) out.push(ears.slice(a + i, a + j)); a = b + 1;
  }
  return out.map(l => { const t = l.map(h => h.w).join(" ").replace(/[,;.]$/, ""); return { text: t[0].toUpperCase() + t.slice(1), t: Math.round(l[0].s * 100) / 100, e: l.at(-1).e, sure: l.filter(h => h.sure === false).length * 3 < l.length }; });
}
/* Two listens side by side, line by line. What only the second one caught becomes lines of its own. */
export function pairUp(one, two) {
  const lines = linesFrom(one).map(l => ({ ...l, b: [] })), left = [];
  for (const h of sung(two)) { const m = (h.s + h.e) / 2, l = lines.find((x, i) => m >= x.t - .25 && m < Math.max(x.e + .25, Math.min(lines[i + 1] ? lines[i + 1].t - .25 : x.e + .6, x.e + .6))); (l ? l.b : left).push(h); }
  const more = linesFrom(left).filter(l => l.text.split(" ").length > 1).map(l => ({ ...l, text: "", b: [{ w: l.text }] }));
  return [...lines, ...more].sort((x, y) => x.t - y.t).map(l => ({ t: l.t, a: l.text, b: l.b.map(h => String(h.w).trim()).join(" "), sure: l.sure }));
}
