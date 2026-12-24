/* For you: decides the order of the feed. There are no screens and no database in here, so it can
   be tested with made-up people. What it learns about you is kept in this browser, under your own
   account, and is never sent anywhere. */
const DAY = 864e5;
export const FRESH = 14 * DAY; /* how far back "new from your people" goes */
/* How much each thing you do says about the person who posted. */
const WORTH = { like: 2, unlike: -2, comment: 3, reshare: 4, unreshare: -4, play: 2, open: .5, read: .5, less: -5, undoless: 5 };
const low = s => String(s || "").toLowerCase();
/* A post and everyone's reshares of it are one thing: you only need to see it once. */
export const rootOf = p => p.kind === "reshare" && p.reshareOf && p.reshareOf.postId ? String(p.reshareOf.postId) : p.id;
const inner = p => p.kind === "reshare" && p.reshareOf ? p.reshareOf : p;
/* A small, fixed bit of luck for each post on each visit, so two visits don't look the same. */
const luck = (seed, id) => { let h = seed >>> 0; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0; return (h >>> 8) % 1000 / 1000; };

export function forYou(me, store = localStorage, clock = Date.now) {
  const KEY = "sp_foryou_" + me;
  /* who and kind: { name: [weight, when] }. seen: { post: [times, when] }. no: { post: when }. */
  const load = () => { let m = null; try { m = JSON.parse(store.getItem(KEY)); } catch (_) {} return { who: {}, kind: {}, seen: {}, no: {}, ...(m && typeof m === "object" ? m : {}) }; };
  const save = () => { try { store.setItem(KEY, JSON.stringify(m)); } catch (_) {} };
  let m = load();
  const when = v => Array.isArray(v) ? v[1] : v;
  const trim = (map, most) => { const all = Object.keys(map); if (all.length > most) all.sort((a, b) => when(map[a]) - when(map[b])).slice(0, all.length - most).forEach(k => delete map[k]); };
  /* A taste fades by half every 30 days, so the feed follows what you like now. */
  const left = v => v ? v[0] * .5 ** (Math.max(0, clock() - v[1]) / (30 * DAY)) : 0;
  const add = (map, key, n) => { map[key] = [Math.round((left(map[key]) + n) * 100) / 100, clock()]; };
  const taste = em => { const w = left(m.who[em]); return w > 0 ? 3 * (1 - Math.exp(-w / 8)) : Math.max(-4, w / 2); };
  const kindTaste = k => Math.max(-1, Math.min(1.5, left(m.kind[k]) / 3));

  const self = {
    me,
    note(what, p) {
      const o = p && inner(p), who = low(o && o.authorEmail), n = WORTH[what];
      if (!n || !who || who === me) return;
      m = load(); add(m.who, who, n); trim(m.who, 300);
      if (o.kind && Math.abs(n) >= 2) add(m.kind, o.kind, n / 4);
      save();
    },
    /* These went past while you were looking. Next visit they drop down. */
    seen(posts) {
      m = load(); posts.forEach(p => { const k = rootOf(p); m.seen[k] = [((m.seen[k] || [0])[0] || 0) + 1, clock()]; });
      trim(m.seen, 600); save();
    },
    /* Not interested. Gives back a function that undoes it. */
    less(p) {
      const k = rootOf(p); self.note("less", p); m = load(); m.no[k] = clock(); trim(m.no, 400); save();
      return () => { self.note("undoless", p); m = load(); delete m.no[k]; save(); };
    },
    hides: p => !!m.no[rootOf(p)],
    clear() { m = { who: {}, kind: {}, seen: {}, no: {} }; try { store.removeItem(KEY); } catch (_) {} },

    /* Picks the next c.n cards out of `pool`. What's in c.placed is already on the page and never moves.
       c: { placed, n, seed, team, friends, following (sets of people), all (every loaded post), reaches (is the last
       two weeks all here?), people (is there anyone to be caught up with?), ms(post), joined(person), live(id),
       opens(projectId), hidden(person) }.
       Gives back { add, more }. add holds cards { id, root, by, from, why } and at most one { mark: "caught" }.
       `why` is only there for people you don't know yet. `more` means: load further back, then ask again. */
    arrange(pool, c) {
      const now = clock(), sets = [c.team, c.friends, c.following], people = c.people === undefined ? sets.some(s => s.size) : c.people, known = em => sets.some(s => s.has(em));
      const close = em => (c.team.has(em) ? 3.2 : c.friends.has(em) ? 3 : c.following.has(em) ? 2.4 : 0) + (sets.filter(s => s.has(em)).length > 1 ? .6 : 0);
      const first = {}; c.all.forEach(p => { const a = low(p.authorEmail), t = c.ms(p); if (!(first[a] <= t)) first[a] = t; });
      const began = Math.min(...Object.values(first)); /* when everything here is recent, nobody in it is "new" */

      const look = p => {
        const o = inner(p), rs = o !== p, now_ = rs && c.live(o.postId) || o, by = low(p.authorEmail), from = low(o.authorEmail), mine = by === me;
        const likes = (Array.isArray(now_.likes) ? now_.likes : []).map(low).filter(em => em !== from && em !== by && !c.hidden(em));
        const mates = likes.filter(em => em !== me && known(em)), age = Math.max(0, now - c.ms(p)), seen = (m.seen[rootOf(p)] || [0])[0];
        const newcomer = now - (c.joined && c.joined(by) || (c.reaches && first[by] - began > FRESH ? first[by] : 0)) < FRESH, buzz = likes.length + 2 * (Number(now_.reshareCount) || 0);
        let s = 1 + (mine ? age < DAY ? .5 : 0 : close(by) + taste(by)) + kindTaste(o.kind); /* you've read your own */
        if (rs && from !== me) s += (close(from) + taste(from)) / 2;
        s += Math.min(3, Math.log2(1 + buzz) * .6) + (mates.length ? Math.min(2, .7 + .4 * mates.length) : 0);
        if (!mine && !known(by)) s += (newcomer ? 1.5 : 0) + (!likes.length && age < 3 * DAY ? .8 : 0); /* new artists get a fair turn */
        if (o.kind === "project" && !c.opens(o.projectId)) s -= 1; /* a project only its team can open */
        s = Math.max(.15, s) / (1 + age / (30 * 36e5)) ** 1.15; /* older fades */
        if (mine && age >= DAY) s *= .1;
        if (seen) s *= seen > 1 ? .08 : .2;
        if (likes.includes(me)) s *= .5;
        return { p, id: p.id, root: rootOf(p), by, from, rs, mine, known: mine || known(by), seen, likes: likes.length, mates, newcomer, kind: o.kind,
          top: !seen && (mine ? age < DAY : known(by) && age < FRESH), score: s * (.88 + .24 * luck(c.seed, p.id)) };
      };
      /* One card per post: someone you know posted it, someone you know passed it on, or just the post. */
      const used = new Set(c.placed.map(e => e.root)), best = new Map(), rank = x => (x.known ? 2 : 0) + (x.rs ? 0 : 1);
      pool.forEach(p => {
        if (used.has(rootOf(p)) || (p.kind === "reshare" && low(p.authorEmail) === me)) return;
        const x = look(p), y = best.get(x.root);
        if (!y || rank(x) > rank(y) || (rank(x) === rank(y) && x.score > y.score)) best.set(x.root, x);
      });
      let rest = [...best.values()], more = false;
      const hot = Math.max(5, rest.map(x => x.likes).sort((a, b) => b - a)[Math.floor(rest.length / 5)] || 0);
      const why = x => x.mates.length ? { t: "liked", who: x.mates.slice(0, 2), more: Math.max(0, x.mates.length - 2) }
        : x.newcomer ? { t: "new" } : x.likes >= hot ? { t: "popular" } : x.kind === "song" && kindTaste("song") > .5 ? { t: "song" } : { t: "pick" };

      const on = c.placed.filter(e => e.id), out = [], cards = () => out.filter(e => e.id).length;
      let caught = c.placed.some(e => e.mark === "caught");
      while (cards() < c.n && rest.length) {
        const top = rest.filter(x => x.top), line = [...on, ...out.filter(e => e.id)], last = line[line.length - 1], lately = line.slice(-3);
        if (!caught && !top.length && people) {
          if (!c.reaches) { more = true; break; } /* there may be more from your people further back */
          out.push({ mark: "caught" }); caught = true; continue;
        }
        /* About one in three is someone you don't know yet. Every second one of those goes to somebody without many likes. */
        const strangers = rest.filter(x => !x.known && !x.seen), quiet = strangers.filter(x => x.likes < 3);
        const turn = line.filter(e => e.why).length, gap = line.length - 1 - line.map(e => !!e.why).lastIndexOf(true);
        const lane = caught || !top.length ? rest : gap >= 2 && strangers.length ? turn % 2 && quiet.length ? quiet : strangers : top;
        const twice = x => !!last && [last.by, last.from].some(em => em === x.by || em === x.from);
        const pick = list => list.reduce((a, x) => { const v = x.score * (lately.some(e => e.by === x.by) ? .6 : 1); return !a || v > a.v ? { x, v } : a; }, null);
        const got = pick(lane.filter(x => !twice(x))) || pick(rest.filter(x => !twice(x) && !x.seen)) || pick(lane), x = got.x;
        rest = rest.filter(y => y !== x);
        out.push({ id: x.id, root: x.root, by: x.by, from: x.from, why: x.known ? null : why(x) });
      }
      return { add: out, more };
    }
  };
  return self;
}
