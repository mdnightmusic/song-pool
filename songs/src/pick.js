/* Which of the videos YouTube found is the song. Plain rules, so the same question always gets the same answer. */
const words = t => String(t || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").replace(/\$/g, "s").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const flat = t => words(t).join("");
/* "Song (feat. Someone) [Deluxe]" is called Song. */
export const bare = t => String(t || "").replace(/\s*[([](feat|ft|with|prod)\.? [^)\]]*[)\]]/gi, "").replace(/\s+(feat|ft)\. .*$/i, "").trim();
export const artists = by => String(by || "").split(/\s*(?:,|&|\+|\bx\b|\band\b|\bfeat\.?|\bft\.?|\bwith\b)\s*/i).map(s => s.trim()).filter(Boolean);
/* Other versions of a song. Only right when the song itself is called one. */
const OTHER = /\b(live|cover(ed)?|karaoke|instrumental|remix(ed)?|mashup|sped|speed|slowed|reverb|nightcore|8d|reaction|reacts?|review|tutorial|lesson|loop(ed)?|hours?|acapella|a cappella|acoustic|demo|snippet|teaser|trailer|preview|type beat|remake|parody|chipmunk|bass ?boosted|orchestral|piano|guitar|drums?|dance|choreography|edit|mix|leak(ed)?|unreleased|behind the scenes|making of|interview|fan ?made|ai)\b/gi;
/* The same words in Russian, Japanese and Korean. */
const OTHER_TOO = /кавер|караоке|カバー|歌ってみた|カラオケ|ライブ|커버|노래방|라이브/gi;
/* Channels that only make other versions. */
const REMAKERS = /\b(karaoke|nightcore|8d|slowed|reverb|sped|covers?|remix(es)?|reactions?|instrumentals?)\b/i;
const others = t => new Set([...(words(t).join(" ").match(OTHER) || []), ...(String(t || "").normalize("NFC").match(OTHER_TOO) || [])].map(s => s.toLowerCase()));
/* Apple writes "Yoru ni kakeru" where the artist writes 夜に駆ける. True when a video's name is in another alphabet, with nothing else in it but who it's by. */
const FOREIGN = /(?!\p{Script=Latin})\p{L}/u, FILLER = /^(official|music|video|mv|audio|lyrics?|visuali[sz]er|feat|ft)$/;
const elsewhere = (song, title) => !FOREIGN.test(bare(song.title)) && FOREIGN.test(title) && (by => words(title).every(w => FOREIGN.test(w) || FILLER.test(w) || by.has(w)))(new Set(words(song.by)));
export const seconds = t => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(t || "")); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };
/* How well a video fits, or -1 when it isn't the song. c: { title, channel, secs }. */
export function score(song, c) {
  const want = words(bare(song.title)), has = words(c.title), who = artists(song.by).map(flat).filter(Boolean), chan = flat(c.channel), title = flat(c.title), topic = /\s-\stopic$/i.test(c.channel), first = who[0] || "";
  if (!want.length) return -1;
  if (!want.every(w => has.includes(w)) && !title.includes(flat(bare(song.title)))) { const theirs = first && (topic ? chan === first + "topic" : chan === first); if (!theirs || !song.secs || !c.secs || Math.abs(c.secs - song.secs) > 4 || !elsewhere(song, c.title)) return -1; }
  const own = others(`${song.title} ${song.by}`); for (const o of others(c.title)) if (!own.has(o)) return -1; const theirs = others(c.title); for (const o of own) if (!theirs.has(o) && others(song.title).has(o)) return -1;
  if (REMAKERS.test(words(c.channel).join(" ")) && !REMAKERS.test(`${song.title} ${song.by}`)) return -1;
  const theirChannel = who.some(w => chan.includes(w)), named = who.some(w => title.includes(w)); if (who.length && !theirChannel && !named) return -1;
  let n = 0; if (topic && theirChannel) n += 5; else if (chan === first || chan === first + "vevo" || chan === first + "official") n += 4; else if (theirChannel) n += 3; else if (named) n += 1;
  if (/\bofficial (audio|visuali[sz]er)\b/i.test(c.title)) n += 1; if (/\blyrics?\b/i.test(c.title)) n -= 1; if (/\bclean\b/i.test(c.title) && !/\bclean\b/i.test(song.title)) n -= 3;
  if (song.secs && c.secs) { const d = c.secs - song.secs, off = Math.abs(d); if (d < -Math.max(12, song.secs * .1) || d > Math.max(150, song.secs * .6)) return -1; n += off <= 3 ? 5 : off <= 8 ? 3 : off <= 20 ? 1 : off <= 60 ? 0 : -2; }
  else if (c.secs && (c.secs < 50 || c.secs > 1200)) return -1;
  return n;
}
/* Up to three, best first. country: two letters; some videos only play in some places. */
export function pick(song, list, country = "") {
  const here = c => !country || (!(c.no || []).includes(country) && (!c.only || c.only.includes(country)));
  return list.filter(here).map((c, i) => ({ c, n: score(song, c), i })).filter(x => x.n >= 0).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, 3).map(x => x.c.id);
}
