/* Songs from YouTube, Spotify, Apple Music and SoundCloud. Posts, chats and portfolios all check links and make players here.
   They see everyone who loads their player, so nothing of theirs is asked for until someone presses.
   Only the link and the person's own words are kept: never a cover, or details from them. */
const cut = (v, n) => String(v ?? "").slice(0, n);
const NOT_PEOPLE = /^\/(you|discover|search|stream|feed|upload|settings|messages|notifications|library|charts|stations|tags|pages|people|popular|pro|mobile|jobs|imprint|logout|signin|terms-of-use)(\/|$)/, LISTS = /^\/[\w-]+\/(tracks|popular-tracks|albums|sets|likes|reposts|followers|following|comments)\/?$/;

/* What a link is, or null when it isn't one of theirs. Someone else typed it, so the player's address is built here from the parts that match. */
export function embedOf(v) {
  let u; try { u = new URL(cut(v, 1000).trim()); } catch (_) { return null; } if (u.protocol !== "https:") return null; const h = u.hostname; let m;
  if (h === "open.spotify.com" && (m = /^\/(?:intl-\w+\/)?(?:embed\/)?(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]{10,40})/.exec(u.pathname))) return { src: `https://open.spotify.com/embed/${m[1]}/${m[2]}`, page: `https://open.spotify.com/${m[1]}/${m[2]}`, h: /track|episode/.test(m[1]) ? 152 : 380, name: "Spotify", kind: { track: "song", show: "podcast" }[m[1]] || m[1] };
  if (h === "music.apple.com" && /^\/[a-z]{2}\/(album|playlist|song|artist)\/[\w%./-]+$/i.test(u.pathname)) { const i = /^\d+$/.test(u.searchParams.get("i") || "") ? "?i=" + u.searchParams.get("i") : ""; return { src: "https://embed.music.apple.com" + u.pathname + i, page: "https://music.apple.com" + u.pathname + i, h: i || /\/song\//.test(u.pathname) ? 175 : 450, name: "Apple Music", kind: i ? "song" : u.pathname.split("/")[2].toLowerCase() }; }
  if (/^(www\.|m\.)?soundcloud\.com$/.test(h) && /^\/[\w-]+(\/[\w-]+){0,3}\/?$/.test(u.pathname) && !NOT_PEOPLE.test(u.pathname)) {
    const page = "https://soundcloud.com" + u.pathname, one = /^\/[\w-]+\/[\w-]+(\/s-\w+)?\/?$/.test(u.pathname) && !LISTS.test(u.pathname); /* s-…: a private link */
    return { src: "https://w.soundcloud.com/player/?visual=false&show_teaser=false&url=" + encodeURIComponent(page), page, h: one ? 166 : 400, name: "SoundCloud", kind: one ? "song" : /\/sets\/[\w-]/.test(u.pathname) ? "playlist" : "artist", onPress: "&auto_play=true" };
  }
  if (/^((www|m|music)\.)?youtube\.com$/.test(h) || h === "youtu.be") {
    const v = h === "youtu.be" ? u.pathname.slice(1) : (/^\/(?:shorts|live|embed)\/([\w-]{11})$/.exec(u.pathname) || [])[1] || (u.pathname === "/watch" ? u.searchParams.get("v") : ""), l = u.pathname === "/playlist" ? u.searchParams.get("list") : "";
    if (/^[\w-]{11}$/.test(v || "")) return video(v); if (/^[\w-]{13,60}$/.test(l || "")) return { ...TUBE, src: `https://www.youtube.com/embed/videoseries?list=${l}&${ASKS}`, page: `https://www.youtube.com/playlist?list=${l}`, kind: "playlist" };
  }
  return null;
}
/* YouTube's player has to be 200 pixels tall or more, and in sight. enablejsapi: it answers messages (deck.js). */
const TUBE = { h: 200, name: "YouTube", onPress: "&autoplay=1" }, ASKS = "enablejsapi=1&playsinline=1&rel=0";
export const video = id => ({ ...TUBE, src: `https://www.youtube.com/embed/${id}?${ASKS}`, page: `https://www.youtube.com/watch?v=${id}`, kind: "video" });
/* onPress makes it play from the press that loads it. Spotify has no such thing: in the player bar, deck.js tells it to start. */
export function frameOf(e) {
  const i = document.createElement("iframe"); i.src = e.src + (e.onPress || ""); i.title = e.name + " player"; i.height = e.h;
  i.allow = "autoplay; encrypted-media; fullscreen"; i.referrerPolicy = "strict-origin-when-cross-origin"; return i;
}

/* ---- posts and chats ---- */
const LINK = /https:\/\/[^\s<>"]+/gi, SHORT = /https:\/\/(on\.soundcloud\.com|spotify\.link|spotify\.app\.link)\/\w+/i;
/* The first link in some words that plays: { e, rest }. rest is the words without it. */
export function songIn(text) {
  const t = String(text || "");
  for (const m of t.matchAll(LINK)) {
    const url = m[0].replace(/[.,!?;:)'\]]+$/, ""), e = embedOf(url);
    if (e) return { e, rest: (t.slice(0, m.index).replace(/[ \t]+$/, "") + (/^\s/.test(t.slice(m.index + url.length)) || !m.index ? "" : " ") + t.slice(m.index + url.length)).trim() };
  }
  return null;
}
/* A short share link says nothing about the song, and their players don't take them. */
export const shortLinkIn = text => { const m = SHORT.exec(String(text || "")); return m ? (/soundcloud/i.test(m[1]) ? "SoundCloud" : "Spotify") : ""; };
/* A name from the link's own words. Spotify's links have none. */
export function nameIn(e) {
  const p = new URL(e.page).pathname.split("/").filter(Boolean), say = s => { let w = s || ""; try { w = decodeURIComponent(w); } catch (_) {} w = w.replace(/[-_]+/g, " ").trim(); return cut(w && w[0].toUpperCase() + w.slice(1), 120); };
  if (e.name === "Apple Music") return p.length > 3 ? say(p[2]) : "";
  if (e.name !== "SoundCloud") return "";
  return e.kind === "artist" ? say(p[0]) : `${say(e.kind === "playlist" ? p[2] : p[1])} by ${say(p[0])}`;
}
export const kindOf = e => `${e.name} ${e.kind}`;
/* For a line of plain words, like the last message in a list of chats. */
export const plain = text => { const s = songIn(text); return s ? [s.rest, kindOf(s.e)].filter(Boolean).join(" · ") : String(text || ""); };

/* home(e): where it plays from, which for a song in Apple's catalogue is YouTube. play(e, card's button): puts it in the player bar, where it keeps playing from page to page. at(address): "", "now" when it's the one in the bar, or "on" while it plays. */
export function setup({ esc, ico, say, keep, play, at, home = e => e.name }) {
  const known = new Map(); /* player address: what it is */
  document.addEventListener("click", ev => {
    const b = ev.target.closest?.(".xs-go"), x = b && b.closest(".xs"), e = x && known.get(x.dataset.xs); if (!e) return;
    if (!navigator.onLine) { say(`You're offline. This one plays from ${home(e)}, so it needs a connection.`); return; }
    play(e, b);
  });
  /* Apple Music's player only starts from a press inside it. */
  const does = e => home(e) === "Apple Music" ? "Load" : "Play";
  return {
    /* The card. plus: with an Add to library button. by: whose it is, in place of where it's from. cover: a picture, which nothing may sit on top of. from: the list it's in, for what plays next. */
    card(e, title, plus, by, cover, from, n) { /* n: its number on an album */
      known.set(e.src, e); const name = String(title || "").trim() || nameIn(e) || kindOf(e), is = at(e.src), icon = ico(is === "on" ? "pause" : "play");
      return `<div class="xs${is ? " now" : ""}" data-xs="${esc(e.src)}"><button type="button" class="xs-go" data-src="${esc(e.src)}" data-title="${esc(name)}"${by ? ` data-by="${esc(by)}"` : ""}${from ? ` data-from="${esc(JSON.stringify(from))}"` : ""} aria-label="${esc(`${does(e)} ${name} from ${home(e)}`)}"><i${cover ? ` class="art"><img src="${esc(cover)}" alt="" referrerpolicy="no-referrer" data-bad="nopic">` : n ? ` class="num"><em>${n}</em>${icon}` : `>${icon}`}</i><span><b>${esc(name)}</b><small>${cover ? icon : ""}${esc(by || `${does(e)}s from ${home(e)}`)}</small></span></button>${plus ? keep(e, title) : ""}<a class="xs-out" href="${esc(e.page)}" target="_blank" rel="noopener noreferrer" aria-label="${esc("Open in " + e.name)}" title="${esc("Open in " + e.name)}">${ico("open")}</a></div>`;
    },
    /* Shows which card is playing. */
    paint() {
      document.querySelectorAll(".xs").forEach(x => { const is = at(x.dataset.xs), v = x.querySelector(".xs-go svg"), n = is === "on" ? "pause" : "play"; x.classList.toggle("now", !!is); if (v && !v.classList.contains("ic-" + n)) v.outerHTML = ico(n); });
    }
  };
}
