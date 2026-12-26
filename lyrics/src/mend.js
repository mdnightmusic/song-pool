/* Two listens to the same song, put together. The model only chooses between what was heard: a line that sounds like neither is thrown away. */
import { alike, plain } from "./alike.js";
const RULES = `You fix automatic transcripts of songs. You get the same song heard twice, as lines "number | first listen | second listen". A blank means that listen caught nothing there. Both contain mishearings.
For every number give the line the artist most likely sang.
- Most words are already right. If both listens agree on a word and it makes sense there, keep it exactly.
- Change a word only for one that SOUNDS nearly the same and makes more sense. Never write new lyrics, and never swap in a word just because it fits the topic.
- Keep dropped endings as sung (countin', makin').
- Hooks and choruses repeat. When lines are clearly the same line sung again, use the version that makes the most sense every time.
- It is often rap, trap or R&B: slang, drug, money, brand and sex references, swearing and "ain't", "finna", "tryna" are normal. Keep them. Never censor.
- If a line makes no sense in both and you can't tell, keep the first listen as it is and put ? at the end.
Answer with only the lines, one each, as "number | text". No other words.`;
const flat = t => t.replace(/[|\s]+/g, " ").trim();
const squash = t => String(t || "").split(/\s+/).map(plain).join("");
/* A word that sounds like nothing in either listen is a guess, and a person should check it. */
const guessed = (t, heard) => { const h = heard.split(/\s+/).map(plain).filter(Boolean), two = h.map((w, i) => w + (h[i + 1] || "")); return t.split(/\s+/).map(plain).filter(w => w.length > 2 && ![...h, ...two].some(x => alike(w, x) >= .5)).length > 0; };
const near = (a, b) => { const x = squash(a), y = squash(b); return x && y ? alike(x, y) : 0; };
export async function mend(ai, model, pairs, title = "") {
  const r = await ai.run(model, { messages: [{ role: "system", content: RULES }, { role: "user", content: (title ? `Song: ${title.replace(/\s+/g, " ").slice(0, 100)}\n` : "") + pairs.map(([a, b], i) => `${i + 1} | ${flat(a)} | ${flat(b)}`).join("\n") }], max_tokens: 6000, temperature: .2, reasoning_effort: "low" });
  const text = String(r?.response ?? r?.choices?.[0]?.message?.content ?? r?.output?.flatMap?.(o => o.content || []).map(c => c.text || "").join("") ?? ""), said = new Map(); for (const l of text.split("\n")) { const m = /^\s*(\d+)\s*\|\s*(.*?)\s*$/.exec(l); if (m && !said.has(+m[1])) said.set(+m[1], m[2].replace(/\|/g, "").trim().slice(0, 200)); }
  if (!said.size) throw new Error("nothing back");
  return pairs.map(([a, b], i) => { const v = said.get(i + 1) || "", unsure = /\?\s*$/.test(v) && !/\?\s*$/.test(a + b), t = unsure ? v.replace(/\s*\?\s*$/, "") : v; const ok = t && Math.max(near(t, a), near(t, b)) >= .5; return ok ? { text: t, sure: !unsure && !guessed(t, a + " " + b) } : { text: a || b, sure: false }; });
}
