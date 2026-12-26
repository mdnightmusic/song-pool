/* Album view: a project shown like a record. It only draws; the page hands it the project,
   its tracks and files, and playback goes through the same play buttons as everywhere else.
   No database reads or writes here. */

/* The record is what you've marked Keep. Nothing kept yet: everything that isn't cut. */
export function albumTracks(tracks) {
  const kept = tracks.filter(t => t.pick === "Keep");
  return kept.length ? kept : tracks.filter(t => t.pick !== "Cut");
}
const secs = v => { const m = /^\s*(\d{1,3}):([0-5]?\d)\s*$/.exec(String(v || "")); return m ? +m[1] * 60 + +m[2] : 0; };
const longTime = s => { const h = Math.floor(s / 3600), m = Math.round(s % 3600 / 60); return h ? `${h} hr ${m} min` : `${Math.max(1, m)} min`; };

/* Its songs in order: each track with the version that's current. The Download button uses this too. */
export function albumRows(tracks, songs, srcOf, titleOf) {
  const rows = albumTracks(tracks).map(t => { const own = songs.filter(s => s.trackId === t.id && srcOf(s)), song = own.find(s => s.id === t.cur) || own.at(-1); return { id: t.id, title: t.t || "Untitled", feat: String(t.f || "").trim(), len: secs(t.len) ? String(t.len).trim() : "", song }; });
  if (!tracks.length) songs.forEach(s => { if (srcOf(s)) rows.push({ id: s.id, title: titleOf(s), feat: "", len: "", song: s }); });
  return rows;
}

/* ctx: { project, artist, tracks, songs, canEdit, coverHTML, esc, srcOf, titleOf, icons, playButton, play, shuffle, wire }
   Gives back the running order of what can be played: [{ id: songId, n: number on the record }]. */
export function paintAlbum(box, ctx) {
  const { project: p, esc } = ctx, rows = albumRows(ctx.tracks, ctx.songs, ctx.srcOf, ctx.titleOf);
  const total = rows.reduce((n, r) => n + secs(r.len), 0), ready = rows.filter(r => r.song).length;
  const year = p.createdAt && p.createdAt.toDate ? p.createdAt.toDate().getFullYear() : "";
  const facts = [year, `${rows.length} ${rows.length === 1 ? "track" : "tracks"}`, total ? longTime(total) : ""].filter(Boolean).join(" · ");
  const html = `<div class="al-head"><div class="al-cover">${ctx.coverHTML(p, "al-img")}</div>
      <div class="al-info"><h1>${esc(p.name)}</h1><p class="al-by">${esc(ctx.artist)}</p><p class="al-facts">${esc(facts)}</p>
        <div class="al-acts"><button type="button" class="hot" data-alplay ${ready ? "" : "disabled"}>${ctx.icons.play}Play</button><button type="button" data-alshuffle ${ready ? "" : "disabled"}>${ctx.icons.shuffle}Shuffle</button><button type="button" data-aldl hidden>Download</button></div></div></div>
    ${rows.length ? `<ol class="al-list">${rows.map((r, i) => `<li class="al-row${r.song ? "" : " off"}" data-id="${esc(r.id)}"><span class="al-n"><span>${i + 1}</span>${r.song ? ctx.playButton(r.song, r.title) : ""}</span>
      <span class="al-t">${ctx.pageOf && ctx.tracks.length ? `<b><a href="${esc(ctx.pageOf(r.id))}">${esc(r.title)}</a></b>` : `<b>${esc(r.title)}</b>`}<small>${esc(ctx.artist + (r.feat ? " feat. " + r.feat : ""))}</small></span><span class="al-len">${r.song ? (ctx.kept && ctx.kept(r.song) ? `<i class="al-kept" title="Downloaded" aria-label="Downloaded">↓</i>` : "") + esc(r.len) : "No audio yet"}</span>${r.song && ctx.menu ? ctx.menu(r.song, r.title) : ""}</li>`).join("")}</ol>`
      : `<p class="al-none">${ctx.canEdit ? "No tracks yet. Switch to Details to add some." : "No tracks yet."}</p>`}`;
  const order = rows.map((r, i) => r.song && { id: r.song.id, n: i + 1 }).filter(Boolean);
  const dl = () => { if (ctx.download) ctx.download(box.querySelector("[data-aldl]"), rows.filter(r => r.song)); };
  if (box.dataset.html === html) { dl(); return order; } /* nothing changed: leave the page, focus and playing state alone */
  box.dataset.html = html; box.innerHTML = html;
  const buttons = () => [...box.querySelectorAll(".al-list [data-playbtn]")];
  box.querySelector("[data-alplay]").onclick = () => { const b = buttons(); ctx.play(b.find(x => x.closest(".al-row").classList.contains("now")) || b[0]); };
  box.querySelector("[data-alshuffle]").onclick = () => ctx.shuffle(buttons());
  const ol = box.querySelector(".al-list");
  if (ol) ol.onclick = e => { if (e.target.closest("button,a,details") || String(getSelection() || "")) return; const row = e.target.closest(".al-row"), b = row && row.querySelector("[data-playbtn]"); if (b) b.click(); };
  ctx.wire(box); dl();
  return order;
}
