/* The cards beside a profile on a computer: a song to play, your pool at a glance, and people.
   It only draws what the page hands it. No database reads or writes here. */

/* The pinned song leads. Without one, the newest single or song post with sound. */
export function pickSong({ posts, singles, pinnedId }, srcOf, ms) {
  const songs = posts.filter(p => p.kind === "song" && srcOf(p)), pinned = songs.find(p => String(p.id) === String(pinnedId));
  if (pinned) return { ...pinned, label: "Pinned song", postId: pinned.id };
  const newest = [...songs.map(p => ({ ...p, postId: p.id })), ...singles.filter(srcOf).map(s => ({ ...s, singleId: s.id }))].sort((a, b) => ms(b) - ms(a))[0];
  return newest ? { ...newest, label: "Latest song" } : null;
}
/* No pick yet counts as Maybe, the same as in the project's own table. */
export function poolOf(tracks) {
  const by = k => tracks.filter(t => (t.pick || "Maybe") === k);
  return { keep: by("Keep").length, maybe: by("Maybe").length, cut: by("Cut").length, maybes: by("Maybe").slice(0, 3).map(t => t.t || "Untitled") };
}
/* d: { song, pool: {id, name, ...poolOf}, people: {title, note, list: [{email, name, sub}]} } ; ui: { esc, cover, play, avatar } */
export function sideHTML(d, ui) {
  const { esc } = ui, card = (cls, title, body) => `<section class="ps-card ${cls}"><h3>${title}</h3>${body}</section>`, out = [];
  if (d.song) out.push(card("ps-song", d.song.label, `<div class="ps-row">${ui.cover(d.song)}<span class="ps-t"><b>${esc(d.song.title || d.song.fileName || "Untitled")}</b></span>${ui.play(d.song)}</div>`));
  if (d.pool) out.push(card("ps-pool", "Your pool", `<a class="ps-link" href="#/p/${esc(d.pool.id)}"><b class="ps-name">${esc(d.pool.name)}</b>
    <span class="ps-counts"><span class="k"><b>${d.pool.keep}</b>Keep</span><span class="m"><b>${d.pool.maybe}</b>Maybe</span><span class="c"><b>${d.pool.cut}</b>Cut</span></span>
    ${d.pool.maybes.length ? `<span class="ps-maybes"><small>Still deciding</small>${d.pool.maybes.map(t => `<span>${esc(t)}</span>`).join("")}</span>` : ""}</a>`));
  if (d.people) out.push(card("ps-people", d.people.title, (d.people.note ? `<p class="note">${esc(d.people.note)}</p>` : "") + d.people.list.map(u => `<a class="ps-row" href="${esc(u.href)}">${ui.avatar(u)}<span class="ps-t"><b>${esc(u.name)}</b><small>${esc(u.sub)}</small></span></a>`).join("")));
  return out.join("");
}
