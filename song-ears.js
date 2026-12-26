/* A song's tempo and key, for the columns nobody likes filling in. What the file's own name says wins. Otherwise the first
   couple of minutes are listened to right here on the device (tempo-key.js): nothing is sent anywhere. */
const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"], STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, SOME = 165;
export const keyText = k => k ? `${NOTES[k.root]} ${k.minor ? "min" : "maj"}` : "";
/* "E♭ minor", "F#m" or "g min" to the way the Key column is written */
export function keyOf(text) { const m = /^\s*([A-Ga-g])\s*(#|♯|b|♭)?\s*-?\s*(minor|min|major|maj|m)?\s*$/.exec(String(text || "").replace(/(minor|major|min|maj)/i, w => w.toLowerCase())); return m && m[3] ? keyText({ root: (STEP[m[1].toUpperCase()] + (/[#♯]/.test(m[2] || "") ? 1 : m[2] ? 11 : 0)) % 12, minor: m[3].startsWith("m") && !m[3].startsWith("maj") }) : ""; }
export const bpmText = v => { v = Math.round(+v * 100) / 100; return v >= 40 && v <= 300 ? String(v) : ""; };
export function fromName(file) {
  const s = " " + String(file || "").replace(/\.[a-z0-9]{2,4}$/i, "").replace(/[_()[\]{},|]+/g, " ").replace(/\s+/g, " ") + " ", b = /[^\d.](\d{2,3}(?:\.\d{1,2})?)[\s-]?bpm\b/i.exec(s) || /\bbpm[\s:-]{0,2}(\d{2,3}(?:\.\d{1,2})?)(?![\d.])/i.exec(s), bpm = b ? bpmText(b[1]) : "";
  /* "A Minor Setback" is a title, not a key: a key counts with a BPM beside it, or as the last thing in the name. "F#m" is always one. */
  const long = /[^A-Za-z]([A-G]\s?[#♯b♭]?\s?-?(?:minor|major|min|maj))(?=[^A-Za-z])/i, k = bpm ? long.exec(s) || /[^A-Za-z]([A-G][#♯b♭]?m)(?=[^A-Za-z])/.exec(s) : new RegExp(long.source + "\\s*$", "i").exec(s) || /[^A-Za-z]([A-G][#♯b♭]m)(?=[^A-Za-z])/.exec(s);
  return { bpm, k: k ? keyOf(k[1]) : "" };
}
/* Enough of the file to hear the song by. An MP3 can be cut anywhere, so a long one never has to be opened whole. */
async function someOf(file, secs) { if (!(secs > SOME * 1.1)) return file; const h = new Uint8Array(await file.slice(0, 10).arrayBuffer()), tag = h[0] === 73 && h[1] === 68 && h[2] === 51 ? 10 + (h[6] << 21 | h[7] << 14 | h[8] << 7 | h[9]) : 0; return file.slice(0, tag + Math.ceil((file.size - tag) / secs * SOME)); }
export async function hear(file, secs) {
  const said = fromName(file.name); if (said.bpm && said.k) return { ...said, named: true }; if (secs > 1500) return said; /* a mix or a podcast, not a song */
  const C = window.OfflineAudioContext || window.webkitOfflineAudioContext, sound = await new C(1, 1, 22050).decodeAudioData(await (await someOf(file, secs)).arrayBuffer()), add = Array.from({ length: Math.min(2, sound.numberOfChannels) }, (_, i) => sound.getChannelData(i).slice(0, 22050 * 160));
  const w = new Worker(new URL("./tempo-key.js" + new URL(import.meta.url).search, import.meta.url), { type: "module" });
  try { const got = await new Promise((ok, no) => { const t = setTimeout(() => no(new Error("took too long")), 40000); w.onmessage = e => { clearTimeout(t); ok(e.data); }; w.onerror = e => { clearTimeout(t); no(new Error(e.message || "couldn't listen")); }; w.postMessage({ add, sr: 22050 }, add.map(a => a.buffer)); w.postMessage({ sr: 22050, id: 1 }); }); return { bpm: said.bpm || (got.tempo && got.tempo.sure > .3 ? bpmText(got.tempo.bpm) : ""), k: said.k || (got.key && got.key.sure > .05 ? keyText(got.key) : "") }; } finally { w.terminate(); }
}
/* A tempo can be right and still be counted at half or double. While the BPM box is open, both are one press away. */
let box = null, off = null;
export function halves(input) {
  shut(); const v = +input.value; if (!(v >= 40 && v <= 300)) return; const list = [[v / 2, "Half"], [v * 2, "Double"]].filter(([n]) => n >= 50 && n <= 220); if (!list.length) return;
  box = document.createElement("div"); box.className = "halves"; box.innerHTML = list.map(([n, t]) => `<button type="button" tabindex="-1" data-n="${bpmText(n)}">${t} <b>${bpmText(n)}</b></button>`).join(""); document.body.append(box);
  /* it follows the box, since opening one on a phone moves the page up to fit the keyboard */
  const place = () => { if (!box) return; const r = input.getBoundingClientRect(), b = box.getBoundingClientRect(), low = window.visualViewport ? visualViewport.height + visualViewport.offsetTop : innerHeight; if (!input.isConnected) return shut(); box.style.visibility = r.bottom < 0 || r.top > low ? "hidden" : ""; box.style.left = Math.max(8, Math.min(r.left, innerWidth - b.width - 8)) + "px"; box.style.top = (r.bottom + 8 + b.height < low - 8 ? r.bottom + 8 : r.top - b.height - 8) + "px"; }; addEventListener("scroll", place, true); addEventListener("resize", place); off = () => { removeEventListener("scroll", place, true); removeEventListener("resize", place); }; place();
  box.onpointerdown = e => e.preventDefault(); box.onclick = e => { const t = e.target.closest("[data-n]"); if (!t) return; input.value = t.dataset.n; shut(); input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true })); input.blur(); };
  input.addEventListener("blur", shut, { once: true }); input.addEventListener("input", shut, { once: true });
}
export function shut() { if (box) { box.remove(); box = null; off(); } }
