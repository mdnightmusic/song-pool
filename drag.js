/* Dragging rows into a new order: a finger, a mouse or the arrow keys, by a handle marked data-grip in a row with a data-key.
   drop(key, before) puts a row in front of another, or last. state.busy is on while one is held, so nothing repaints under it.
   o.rows: the rows that can move (or all of them). o.box: what scrolls, when it isn't the page. */
export function wireDrag(list, state, drop, o = {}) {
  const all = o.rows || (() => [...list.children].filter(r => r.dataset.key)), slide = (row, before, last) => { const home = row.parentNode; before = before || last.nextSibling; try { home.moveBefore(row, before); } catch (_) { home.insertBefore(row, before); } }; /* only the dragged one moves */
  const at = () => o.box ? o.box.scrollTop : scrollY, ends = () => { const r = o.box && o.box.getBoundingClientRect(); return r ? [r.top + 60, r.bottom - 60] : [130, innerHeight - 130]; };
  let d = null, frame = 0;
  const shift = () => {
    const by = d.y - d.from + at() - d.top, mid = d.tops[d.i] + d.high[d.i] / 2 + by; d.row.style.transform = `translateY(${by}px)`;
    let to = 0; d.rows.forEach((r, i) => { if (i !== d.i && d.tops[i] + d.high[i] / 2 < mid) to++; }); d.to = to;
    d.rows.forEach((r, i) => { if (i !== d.i) r.style.transform = i > d.i && i <= to ? `translateY(${-d.high[d.i]}px)` : i < d.i && i >= to ? `translateY(${d.high[d.i]}px)` : ""; });
  };
  const roll = () => { if (!d) return; const [top, bottom] = ends(), by = d.y < top ? (d.y - top) / 9 : d.y > bottom ? (d.y - bottom) / 9 : 0; if (by) { (o.box || window).scrollBy({ top: by, behavior: "instant" }); shift(); } frame = requestAnimationFrame(roll); };
  const end = keep => {
    if (!d) return; cancelAnimationFrame(frame); const { row, rows: l, i, to } = d; d = null; l.forEach(r => { r.style.transform = ""; r.classList.remove("held"); }); list.classList.remove("sorting"); state.busy = false;
    if (!keep || to === i) return state.paint(); const rest = l.filter(r => r !== row), before = rest[to] || null; slide(row, before, rest.at(-1)); drop(row.dataset.key, before && before.dataset.key);
  };
  list.addEventListener("pointerdown", ev => {
    const g = ev.target.closest("[data-grip]"); if (!g || ev.button || d) return; const row = g.closest("[data-key]"), l = all(); if (!l.includes(row)) return; ev.preventDefault(); g.focus({ preventScroll: true }); g.setPointerCapture(ev.pointerId);
    d = { row, rows: l, i: l.indexOf(row), to: l.indexOf(row), y: ev.clientY, from: ev.clientY, top: at(), tops: l.map(r => r.offsetTop), high: l.map(r => r.offsetHeight), id: ev.pointerId }; state.busy = true; row.classList.add("held"); list.classList.add("sorting"); frame = requestAnimationFrame(roll);
  });
  list.addEventListener("pointermove", ev => { if (d && ev.pointerId === d.id) { d.y = ev.clientY; shift(); } });
  list.addEventListener("pointerup", ev => { if (d && ev.pointerId === d.id) end(true); }); for (const t of ["pointercancel", "lostpointercapture"]) list.addEventListener(t, ev => { if (d && ev.pointerId === d.id) end(false); });
  list.addEventListener("keydown", ev => {
    const g = ev.target.closest("[data-grip]"); if (g && d && ev.key === "Escape") { ev.stopPropagation(); return end(false); } if (!g || d || !/^Arrow(Up|Down)$/.test(ev.key)) return; ev.preventDefault();
    const l = all(), row = g.closest("[data-key]"), i = l.indexOf(row), to = i + (ev.key === "ArrowUp" ? -1 : 1); if (i < 0 || to < 0 || to >= l.length) return;
    const rest = l.filter(r => r !== row), before = rest[to] || null; slide(row, before, rest.at(-1)); g.focus(); row.scrollIntoView({ block: "nearest", behavior: "instant" }); drop(row.dataset.key, before && before.dataset.key);
  });
}
