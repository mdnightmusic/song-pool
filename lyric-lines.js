/* Splitting, joining and moving lines in the lyrics editor (lyric-lines.js).
   The top half only works on the list, and gives a new one back. The bottom half is the bar of buttons and the keys. */
const has = l => !!l && typeof l.t === "number" && isFinite(l.t), blank = l => !String(l && l.text || "").trim(), size = t => (String(t).match(/[\p{L}\p{N}]/gu) || []).length, r2 = n => Math.round(n * 100) / 100;
const nextTime = (lines, i) => { for (let k = i + 1; k < lines.length; k++) if (has(lines[k])) return lines[k].t; return Infinity; };
const prevTime = (lines, i) => { for (let k = i - 1; k >= 0; k--) if (has(lines[k])) return lines[k].t; return 0; };

/* One line becomes two, at a place in its words. startOf(lines, i) knows when a line was really heard, or says null; then it's worked out from how long the words are, and marked to check.
   At the very start or end there's nothing to split, so an empty line goes there instead. */
export function split(lines, i, from, to = from, startOf = () => null) {
  const l = lines[i], a = l.text.slice(0, from).trim(), b = l.text.slice(to).trim(), end = nextTime(lines, i), room = has(l) ? Math.min(end - l.t, Math.max(.6, size(a + b) / 9)) : 0, put = (...x) => [...lines.slice(0, i), ...x, ...lines.slice(i + 1)];
  if (!a) return { lines: put({ t: has(l) ? r2(Math.max(prevTime(lines, i), l.t - 1.5)) : null, text: "" }, { ...l, text: b }), at: i };
  if (!b) return { lines: put({ ...l, text: a }, { t: has(l) ? r2(l.t + (end === Infinity ? room : (end - l.t) / 2)) : null, text: "" }), at: i + 1 };
  const two = { t: null, text: /^\p{Lu}/u.test(a) ? b[0].toUpperCase() + b.slice(1) : b }, next = put({ ...l, text: a }, two); if (!has(l)) return { lines: next, at: i + 1 };
  const heard = startOf(next, i + 1); if (heard !== null && heard > l.t && heard < end) two.t = r2(heard); else { two.t = r2(l.t + room * size(a) / Math.max(1, size(a + b))); two.ask = true; }
  return { lines: next, at: i + 1 };
}
/* A line goes onto the end of the one above, which keeps its time. An empty one just goes. at: where the cursor belongs. */
export function join(lines, i) {
  if (i < 1 || !lines[i]) return null; const a = lines[i - 1], b = lines[i], ask = (a.ask && !blank(a)) || (b.ask && !blank(b)), text = [a, b].filter(l => !blank(l)).map(l => l.text.trim()).join(" "), t = blank(a) && !blank(b) && has(b) ? b.t : has(a) ? a.t : b.t;
  return { lines: [...lines.slice(0, i - 1), { t: t ?? null, text, ...(ask ? { ask: true } : {}) }, ...lines.slice(i + 1)], at: i - 1, caret: blank(a) ? 0 : a.text.trim().length + (blank(b) ? 0 : 1) };
}
/* Earlier or later, but never past the lines around it. */
export function nudge(lines, i, by) {
  const l = lines[i]; if (!has(l)) return null; const lo = prevTime(lines, i), hi = nextTime(lines, i), t = r2(Math.max(lo, Math.min(hi === Infinity ? 1e6 : hi, Math.round((l.t + by) * 10) / 10))); return lines.map((x, k) => k === i ? { t, text: x.text } : x);
}

const TOOLS = [[["split", "Split", "Split the line where your cursor is (Enter)"], ["join", "Join up", "Join it to the line above (Backspace at the start)"], ["undo", "Undo", "Undo the last change"]], [["back", "Earlier", "Start 0.2 seconds earlier, and hear it"], ["on", "Later", "Start 0.2 seconds later, and hear it"], ["now", "Starts now", "This line starts where the song is now"]]];
/* get(), set(lines): the list. startOf: as above. now(): seconds into the song. play(t). show(i): one row's time changed. paint(): draw it all again. */
export function lineTools({ get, set, startOf, now, play, show, paint, toast }) {
  let key = "", pick = -1, past = [], last = "";
  const root = () => document.querySelector("#spLyrics"), field = i => root()?.querySelector(`[data-lyrtext="${i}"]`);
  const keep = why => { if (why && why === last) return; last = why; past.push(JSON.stringify(get())); if (past.length > 60) past.shift(); state(); };
  const state = () => { const b = root()?.querySelector(".sp-lyr-tools"); if (!b) return; b.querySelectorAll("button").forEach(x => { x.disabled = x.dataset.lt === "undo" ? !past.length : !get()[pick] || x.dataset.lt === "join" && pick < 1; }); root().querySelectorAll(".sp-lyr-rowitem").forEach(r => r.classList.toggle("sp-picked", +r.dataset.lyridx === pick)); };
  const go = (i, caret = 0, type = true) => { pick = i; const f = field(i); if (f) { if (type) { f.focus({ preventScroll: true }); f.setSelectionRange(caret, caret); } f.closest(".sp-lyr-rowitem").scrollIntoView({ block: "nearest" }); } state(); };
  const redraw = (r, caret) => { const box = root(), top = box ? box.scrollTop : 0; set(r.lines); paint(); if (root()) root().scrollTop = top; go(r.at, caret); };
  const cut = (i, a, b) => { if (!get()[i]) return; keep(""); redraw(split(get(), i, a, b, startOf), 0); };
  const glue = (i, caret) => { const r = join(get(), i); if (!r) return; keep(""); redraw(r, caret ?? r.caret); };
  const act = {
    split() { const f = field(pick); cut(pick, f.selectionStart, f.selectionEnd); }, join() { glue(pick); },
    undo() { if (!past.length) return; set(JSON.parse(past.pop())); last = ""; const top = root().scrollTop; paint(); root().scrollTop = top; pick = Math.min(pick, get().length - 1); state(); },
    back() { move(-.2); }, on() { move(.2); }, now() { const l = get()[pick], t = Math.round(now() * 10) / 10; keep(""); const rest = get().map((x, k) => k === pick ? { t, text: l.text } : x), one = rest[pick], order = rest.filter(x => typeof x.t === "number").sort((x, y) => x.t - y.t).concat(rest.filter(x => typeof x.t !== "number")), at = order.indexOf(one); if (at === pick) { set(rest); show(pick); state(); } else redraw({ lines: order, at }, 0); }
  };
  const move = by => { const r = nudge(get(), pick, by); if (!r) return toast("That line has no time yet. Play the song and press Starts now.", true); keep("move" + pick); set(r); show(pick); play(r[pick].t); };
  return {
    keep, /* before any other change to the list, so Undo can bring it back */
    song(k) { if (k !== key) { key = k; pick = -1; past = []; last = ""; } },
    html: () => `<div class="sp-lyr-tools" role="toolbar" aria-label="Change a line">${TOOLS.map(g => `<div>${g.map(([k, name, tip]) => `<button type="button" class="small" data-lt="${k}" title="${tip}" disabled>${name}</button>`).join("")}</div>`).join("")}</div><div class="sp-lyr-tip">Click in a line first. Enter splits it, and Backspace at its start joins it to the one above.</div>`,
    wire(box) {
      box.querySelectorAll("[data-lt]").forEach(b => { b.onpointerdown = b.onmousedown = e => e.preventDefault(); /* the cursor stays in the line */ b.onclick = () => act[b.dataset.lt](); });
      box.querySelectorAll("[data-lyridx]").forEach(row => row.addEventListener("focusin", () => { const i = +row.dataset.lyridx; if (i !== pick) { pick = i; state(); } }));
      box.querySelectorAll("[data-lyrtext]").forEach(f => {
        const i = +f.dataset.lyrtext, edge = () => f.selectionStart === f.selectionEnd ? f.selectionStart : -1;
        f.onkeydown = e => { if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
          if (e.key === "Enter") { e.preventDefault(); cut(i, f.selectionStart, f.selectionEnd); } else if (e.key === "Backspace" && edge() === 0 && i > 0) { e.preventDefault(); glue(i); } else if (e.key === "Delete" && edge() === f.value.length && get()[i + 1]) { e.preventDefault(); glue(i + 1, f.value.trim().length); }
          else if (e.key === "ArrowUp" && edge() === 0 && i > 0) { e.preventDefault(); go(i - 1, get()[i - 1].text.length); } else if (e.key === "ArrowDown" && edge() === f.value.length && get()[i + 1]) { e.preventDefault(); go(i + 1, 0); } };
        /* phone keyboards that don't say which key it was */
        f.addEventListener("beforeinput", e => { if (/^insert(LineBreak|Paragraph)$/.test(e.inputType)) { e.preventDefault(); cut(i, f.selectionStart, f.selectionEnd); } });
      });
      state();
    }
  };
}
