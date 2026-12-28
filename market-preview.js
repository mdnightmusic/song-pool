/* The preview everyone hears of something on the Market: the part the seller picked, a minute at most, as a smaller MP3, made on the seller's own device.
   A worker, so the page stays smooth. The MP3 itself is made by LAME (https://lame.sourceforge.net), in lame.js, under the LGPL: see lame-LICENSE.txt. */
import lame from "./lame.js";
/* e.data: { ch: [Float32Array], sr, fade: it stops before the end, head: it starts part way in } */
self.onmessage = e => {
  try {
    const { ch, sr, fade, head } = e.data, n = ch[0].length, tail = fade ? Math.min(n / 2, sr * 3) : 0, lead = head ? Math.min(n / 4, sr * .15) : 0, enc = new lame.Mp3Encoder(ch.length, sr, 96), out = [], step = 1152; /* one frame at a time: LAME loses the sound when it is given more */
    const whole = ch.map(x => { const o = new Int16Array(n); for (let i = 0; i < n; i++) { const g = tail && i > n - tail ? (n - i) / tail : i < lead ? i / lead : 1; o[i] = Math.max(-1, Math.min(1, x[i])) * 32767 * g; } return o; });
    for (let i = 0; i < n; i += step) { const b = enc.encodeBuffer(...whole.map(x => x.subarray(i, i + step))); if (b.length) out.push(new Uint8Array(b)); }
    const last = enc.flush(); if (last.length) out.push(new Uint8Array(last));
    self.postMessage({ file: new Blob(out, { type: "audio/mpeg" }) });
  } catch (err) { self.postMessage({ bad: String(err && err.message || err) }); }
};
