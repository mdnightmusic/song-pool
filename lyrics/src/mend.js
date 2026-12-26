/* Two listens to the same song, put together. The model only chooses between what was heard: a line that sounds like neither is thrown away. */
import { alike, plain } from "./alike.js";
const RULES = `You fix automatic transcripts of songs. You get the same song heard twice. Each numbered line has what the first listen heard (A) and what the second heard (B). A dash means that listen caught nothing there. Both contain mishearings.
For every number give ONE line: what the artist most likely sang. A and B are the same few seconds, so never give both.
- Most words are already right. If both listens agree on a word and it makes sense there, keep it exactly.
- Change a word only for one that SOUNDS nearly the same and makes more sense. Never write new lyrics, and never swap in a word just because it fits the topic.
- Keep dropped endings as sung (countin', makin').
- Hooks and choruses repeat. When lines are clearly the same line sung again, use the version that makes the most sense every time.
- It is often rap, trap or R&B: slang, drug, money, brand and sex references, swearing and "ain't", "finna", "tryna" are normal. Keep them. Never censor.
- If a line makes no sense in both and you can't tell, keep A as it is and put ? at the end.
Answer with only the lines, one each, as "number | text". No other words.`;
const flat = t => t.replace(/[|\s]+/g, " ").trim();
const squash = t => String(t || "").split(/\s+/).map(plain).join("");
/* A word that sounds like nothing in either listen is a guess, and a person should check it. */
const guessed = (t, heard) => { const h = heard.split(/\s+/).map(plain).filter(Boolean), two = h.map((w, i) => w + (h[i + 1] || "")); return t.split(/\s+/).map(plain).filter(w => w.length > 2 && ![...h, ...two].some(x => alike(w, x) >= .5)).length > 0; };
/* Now and then it hands back both listens instead of choosing. The part that's neither is its answer; with none, the first listen stays, to be checked. */
const onePart = (t, a, b) => { const parts = t.split("|").map(x => x.trim().replace(/^[AB]:\s*/, "")).filter(x => x && x !== "-"); if (parts.length < 2) return (parts[0] || "").slice(0, 200); const own = parts.filter(x => ![a, b].some(y => squash(x) === squash(y))); return own.length ? own.at(-1).slice(0, 200) : a && b && near(a, b) >= .9 ? a : (a || b) + "?"; };
const words = t => t.split(/\s+/).filter(w => plain(w)).length;
/* Both listens run together is no answer either: it can't be much longer than what was heard. */
const tooLong = (t, a, b) => words(t) > Math.max(words(a), words(b)) * 1.3 + 2;
const near = (a, b) => { const x = squash(a), y = squash(b); return x && y ? alike(x, y) : 0; };
/* The two listens heard quite different things: whatever it picked, a person should check it. */
const torn = (a, b) => words(a) > 2 && words(b) > 2 && near(a, b) < .5;
export async function mend(ai, model, pairs, title = "") {
  const r = await ai.run(model, { messages: [{ role: "system", content: RULES }, { role: "user", content: (title ? `Song: ${title.replace(/\s+/g, " ").slice(0, 100)}\n` : "") + pairs.map(([a, b], i) => `${i + 1}\nA: ${flat(a) || "-"}\nB: ${flat(b) || "-"}`).join("\n") }], max_tokens: 6000, temperature: .2, reasoning_effort: "low" });
  const text = String(r?.response ?? r?.choices?.[0]?.message?.content ?? r?.output?.flatMap?.(o => o.content || []).map(c => c.text || "").join("") ?? ""), said = new Map();
  for (const l of text.split("\n")) { const m = /^\s*(\d+)\s*\|\s*(.*?)\s*$/.exec(l); if (m && !said.has(+m[1])) said.set(+m[1], onePart(m[2], ...(pairs[m[1] - 1] || ["", ""]))); }
  if (!said.size) throw new Error("nothing back");
  return pairs.map(([a, b], i) => { const v = said.get(i + 1) || "", unsure = /\?\s*$/.test(v) && !/\?\s*$/.test(a + b), t = unsure ? v.replace(/\s*\?\s*$/, "") : v; const ok = t && !tooLong(t, a, b) && Math.max(near(t, a), near(t, b)) >= .5; return ok ? { text: t, sure: !unsure && !torn(a, b) && !guessed(t, a + " " + b) } : { text: a || b, sure: false }; });
}
