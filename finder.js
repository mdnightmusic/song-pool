/* Finds the video on YouTube for a song in Apple's catalogue, when someone plays it. Our own small worker (songs/) does the
   asking, because YouTube wants a key that can't be shown to browsers. It answers members only, and shares what it finds, so
   each song is looked up once for everyone. Nothing from YouTube is saved here but a video the person picked themselves. */
const LONGEST = 9000, VIDEO = /^[\w-]{11}$/, clean = (v, most = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, most);
export const numberIn = page => { try { const u = new URL(page), i = u.searchParams.get("i") || u.pathname.split("/").pop(); return /^\d{1,15}$/.test(i) ? i : ""; } catch (_) { return ""; } };
/* "Nitrous by Don Toliver", as songs are kept in a library. */
export function split(name) { const t = clean(name), i = t.toLowerCase().lastIndexOf(" by "); return i > 0 ? { title: t.slice(0, i), by: t.slice(i + 4) } : { title: t, by: "" }; }
/* at: the worker's address. token(): the member's sign-in. single(id, page): the song in Apple's own words, or null. kept: the person's own picks, { get(), set(list) }, a list of [number, video]. */
export function finder({ at, token, single = async () => null, kept = { get: () => [], set() {} }, get = (u, o) => fetch(u, o) }) {
  const mine = new Map((l => Array.isArray(l) ? l.filter(p => Array.isArray(p) && /^\d{1,15}$/.test(p[0]) && VIDEO.test(p[1])) : [])(kept.get())), found = new Map(), asking = new Map();
  async function ask(e, name) {
    const id = numberIn(e.page); let s = e.song; if (!s) { const x = await single(id, e.page).catch(() => null); s = x ? { title: x.title, by: x.by, secs: x.secs } : split(name); } if (!clean(s.title)) return { ids: [], why: "none" };
    let r; try { r = await get(at, { method: "POST", credentials: "omit", referrerPolicy: "origin", headers: { "Content-Type": "application/json", Authorization: "Bearer " + await token() }, body: JSON.stringify({ title: clean(s.title), by: clean(s.by), secs: s.secs || 0 }), signal: AbortSignal.timeout ? AbortSignal.timeout(LONGEST) : undefined }); } catch (_) { return { ids: [], why: "down" }; }
    const d = await r.json().catch(() => null), ids = (d && Array.isArray(d.ids) ? d.ids : []).filter(v => VIDEO.test(v)).slice(0, 3); if (r.ok) { const got = { ids, why: ids.length ? "" : "none" }; found.set(id, got); return got; }
    return { ids: [], why: r.status === 429 ? (d && d.why === "you" ? "you" : "full") : "down" };
  }
  return {
    /* { ids, why }: the best video first. why, when there's none: "none" (not there), "full" (used up for today), "you" (this member has used theirs), "down". */
    find(e, name) {
      const id = numberIn(e.page); if (mine.has(id)) return Promise.resolve({ ids: [mine.get(id)], why: "" }); if (found.has(id)) return Promise.resolve(found.get(id));
      if (!asking.has(id)) asking.set(id, ask(e, name).finally(() => asking.delete(id))); return asking.get(id);
    },
    /* The person's own pick for a song. */
    pick(page, video) { const id = numberIn(page); if (!id || !VIDEO.test(video)) return; mine.delete(id); mine.set(id, video); while (mine.size > 500) mine.delete(mine.keys().next().value); kept.set([...mine]); },
    picked: page => mine.get(numberIn(page)) || ""
  };
}
