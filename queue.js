/* What plays next, and changes to it by hand. Only the list: no page and no sound here, so it's tested by itself.
   A queue is { list, order, pos }: the songs, their places in the list in the order they play, and where in that order we are.
   Nothing here changes the queue it's given; each gives back a new one.
   hand: a song someone put there themselves. Those wait their turn even when something else is played. */
export const MOST = 1000;
const playing = q => (q.order.length === q.list.length ? q.order : q.list.map((_, i) => i)).map(i => q.list[i]);
/* The same songs in the order they'll play now. Shuffled, the list keeps the order it had, for when shuffle goes off again;
   new songs sit after the one that's playing. */
function made(q, songs, shuffled) {
  const pos = q.pos; if (!shuffled) return { list: songs, order: songs.map((_, i) => i), pos };
  const had = new Set(q.list), has = new Set(songs), list = q.list.filter(x => has.has(x)); list.splice(list.indexOf(songs[pos]) + 1, 0, ...songs.filter(x => !had.has(x)));
  const at = new Map(list.map((x, i) => [x, i])); return { list, order: songs.map(x => at.get(x)), pos };
}
/* next: straight after this song. Otherwise after the ones already added by hand, and before the rest. */
export function add(q, items, next, shuffled) {
  const songs = playing(q); let at = q.pos + 1; if (!next) while (at < songs.length && songs[at].hand) at++;
  songs.splice(at, 0, ...items.slice(0, Math.max(0, MOST - songs.length)).map(x => ({ ...x, hand: true }))); return made(q, songs, shuffled);
}
/* Places are places in the playing order. Only songs still to come can move, go, or be moved among. */
export function move(q, from, to, shuffled) {
  const songs = playing(q), first = q.pos + 1; if (from < first || from >= songs.length) return q;
  const [x] = songs.splice(from, 1); songs.splice(Math.max(first, Math.min(to, songs.length)), 0, x); return made(q, songs, shuffled);
}
export function drop(q, at, shuffled) { const songs = playing(q); if (at <= q.pos || at >= songs.length) return q; songs.splice(at, 1); return made(q, songs, shuffled); }
export const clear = (q, shuffled) => made(q, playing(q).slice(0, q.pos + 1), shuffled);
/* Songs added by hand that haven't had their turn. src: one that's being played now anyway. */
export function waiting(q, src) { const l = playing(q).slice(q.pos + 1).filter(x => x.hand), i = l.findIndex(x => x.src === src); if (i >= 0) l.splice(i, 1); return l; }
/* Shuffle on or off. Songs added by hand stay next either way; the rest are mixed, or go back to the order they came in. */
export function shuffle(q, on, random = Math.random) {
  const now = q.pos < 0 ? null : playing(q)[q.pos], held = waiting(q), rest = q.list.filter(x => x !== now && !held.includes(x));
  if (!on) { const list = q.list.filter(x => !held.includes(x)); list.splice(now ? list.indexOf(now) + 1 : 0, 0, ...held); return { list, order: list.map((_, i) => i), pos: now ? list.indexOf(now) : -1 }; }
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  return { list: q.list, order: [...now ? [now] : [], ...held, ...rest].map(x => q.list.indexOf(x)), pos: now ? 0 : -1 };
}
