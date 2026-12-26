/* Two small things about listening, apart from the player so they can be tested alone: the sleep timer, and what was played lately. */

/* Pauses the music after some minutes, or when the song that's on ends. pause: what stops it. */
export function sleeper(pause, { now = () => Date.now(), set = setTimeout, clear = clearTimeout } = {}) {
  let at = 0, end = false, id = 0;
  const off = () => { clear(id); id = 0; at = 0; end = false; };
  /* Looks at the clock instead of trusting one long wait: a sleeping computer stops the wait, not the clock. */
  const check = () => { if (!at || now() < at) return false; off(); pause(); return true; };
  const wait = () => { id = set(() => { if (!check() && at) wait(); }, Math.min(60000, Math.max(20, at - now()))); };
  return {
    off, check,
    after(min) { off(); at = now() + min * 60000; wait(); },
    atEnd() { off(); end = true; },
    /* A song ended by itself. True when it was to be the last. */
    ended() { if (!end) return false; off(); return true; },
    on: () => end || at > 0,
    says: () => end ? "Stops after this song" : at ? `Stops in ${Math.max(1, Math.ceil((at - now()) / 60000))} min` : ""
  };
}

/* What was played lately, newest first, in this browser only. keep: { get, set } for its words. */
export const LATELY = 30;
const word = (v, most) => typeof v === "string" ? v.slice(0, most) : "";
export function lately(keep, key) {
  const read = () => { let l = []; try { l = JSON.parse(keep.get(key) || "[]"); } catch (_) { /* not ours any more */ } return (Array.isArray(l) ? l : []).filter(s => s && typeof s === "object" && typeof s.id === "string" && (typeof s.link === "string" || typeof s.postId === "string" || typeof s.singleId === "string")).slice(0, LATELY); };
  return {
    list: read,
    add(s) { const one = { id: s.id }; for (const k of ["title", "owner", "postId", "singleId", "link"]) if (s[k]) one[k] = word(s[k], k === "link" ? 1000 : 300); keep.set(key, JSON.stringify([one, ...read().filter(x => x.id !== s.id)].slice(0, LATELY))); },
    clear() { keep.set(key, ""); }
  };
}
