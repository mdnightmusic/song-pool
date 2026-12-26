/* A song from YouTube, Spotify, SoundCloud or Apple Music, playing in our own bar through the service's own small player.
   To the rest of the player a deck looks like an <audio>: paused, currentTime, duration, play(), pause().
   Their players take and send plain messages. We send the same ones their own scripts would, but never load those scripts:
   one of theirs running in here could see everything a member can. Only the frame we made, at the address we gave it, is
   listened to. If a service ever changes its messages, its own buttons still work, because its player is always in sight. */
const HOME = { YouTube: "https://www.youtube.com", Spotify: "https://open.spotify.com", SoundCloud: "https://w.soundcloud.com", "Apple Music": "https://embed.music.apple.com" };
/* Apple's takes no messages from a website and never says when a song ends. */
export const works = e => e.name !== "Apple Music";
/* What a queue can play through. A whole album or artist never says it's done, so those play by themselves. */
export const queues = e => works(e) && (e.kind === "song" || e.kind === "video");
export const loud = e => e.name === "SoundCloud" || e.name === "YouTube"; /* takes our volume */
const seconds = v => typeof v === "number" && isFinite(v) && v >= 0 ? v / 1000 : 0;
/* What one of their messages means, or null: { ready } { paused, at, long, sure } { done } { failed }. sure: it's under way, even with the time still at nothing (an advert). */
export function heard(name, data) {
  let d = data; if (name === "SoundCloud" || name === "YouTube") { try { d = typeof d === "string" ? JSON.parse(d) : null; } catch (_) { return null; } } if (!d || typeof d !== "object") return null;
  if (name === "Spotify") {
    const p = d.payload; if (d.type === "ready") return { ready: true }; if (d.type === "error") return { failed: true }; if (d.type !== "playback_update" || !p || typeof p !== "object") return null;
    const at = seconds(p.position), long = seconds(p.duration); return long ? { paused: p.isPaused === true, at: Math.min(at, long), long, done: at >= long } : null;
  }
  if (name === "YouTube") {
    const i = d.info; if (d.event === "onReady" || d.event === "initialDelivery") return { ready: true }; if (d.event === "onError") return { failed: true };
    const s = d.event === "onStateChange" ? i : i && typeof i === "object" ? i.playerState : undefined; if (d.event !== "infoDelivery" && d.event !== "onStateChange") return null; if (s === 0) return { done: true }; /* 1 playing, 2 paused, 3 waiting for more of it */
    const n = v => typeof v === "number" && isFinite(v) && v > 0 ? v : 0, o = i && typeof i === "object" ? i : {}, at = typeof o.currentTime === "number" ? n(o.currentTime) : undefined; if (s === undefined && at === undefined) return null;
    return { paused: s === 2 ? true : s === 1 || s === 3 ? false : null, at, long: n(o.duration), sure: s === 1 || s === 3 };
  }
  if (name !== "SoundCloud") return null; const v = d.value && typeof d.value === "object" ? d.value : {}, at = seconds(v.currentPosition), part = v.relativePosition;
  if (d.method === "ready") return { ready: true }; if (d.method === "error") return { failed: true }; if (d.method === "finish") return { done: true };
  if (d.method === "pause") return { paused: true, at }; if (d.method === "play" || d.method === "playProgress") return { paused: d.method === "play" ? false : null, at, long: part > 0.0005 ? at / part : 0 };
  return null;
}
const tube = (func, ...args) => ({ event: "command", func, args });
const SAY = {
  /* knock: it says nothing until it's asked to. */
  YouTube: { knock: { event: "listening", id: 1, channel: "widget" }, play: () => tube("playVideo"), pause: () => tube("pauseVideo"), seek: s => tube("seekTo", s, true), loud: v => tube("setVolume", Math.round(v * 100)), hello: () => ["onStateChange", "onError"].map(n => tube("addEventListener", n)) },
  Spotify: { play: () => ({ command: "resume" }), first: () => ({ command: "play" }), pause: () => ({ command: "pause" }), seek: s => ({ command: "seek", timestamp: s }), hello: () => [{ command: "load_complete_ack" }] },
  SoundCloud: { play: () => ({ method: "play" }), pause: () => ({ method: "pause" }), seek: s => ({ method: "seekTo", value: Math.round(s * 1000) }), loud: v => ({ method: "setVolume", value: Math.round(v * 100) }), hello: () => ["play", "pause", "playProgress", "finish", "error"].map(value => ({ method: "addEventListener", value })) }
};
const KNOCK = 250, SOON = 900, SLOW = 7000, SAID = 3000, QUIET = 2500, TICK = 500;
/* box: where their player goes. make(e): its frame. changed(): something to repaint. ended(): on to the next. stuck(e): it hasn't started, so it wants a press of its own. refused(e): it can't be played here at all. */
export function deck({ box, make, changed, ended, stuck, refused = stuck, now = () => performance.now() }) {
  let e = null, frame = null, ready = false, going = false, begun = false, over = false, at = 0, long = 0, when = 0, last = 0, drawn = 0, hold = 0, holdAt = 0, volume = 1, mute = false, beat = 0, wait = 0, knocks = 0;
  const tell = m => { if (!m || !frame || !frame.contentWindow) return; try { frame.contentWindow.postMessage(e.name === "Spotify" ? m : JSON.stringify(m), HOME[e.name]); } catch (_) { /* it's going away */ } };
  const say = (what, v) => { const s = e && SAY[e.name], f = s && (s[what] || (what === "first" && s.play)); if (f && ready) tell(f(v)); };
  const place = () => going && begun && long ? Math.min(long, at + (now() - when) / 1000) : at, put = v => { at = v; when = now(); }, draw = () => { drawn = now(); changed(); };
  const stop = () => { clearInterval(beat); beat = 0; clearInterval(knocks); knocks = 0; clearTimeout(wait); wait = 0; };
  function finish() { if (over || !queues(e)) return; over = true; put(long || at); going = false; stop(); draw(); ended(); }
  function help() { clearTimeout(wait); going = false; draw(); stuck(e); }
  /* Their updates come about once a second, so the time line moves on by itself in between. One that goes quiet at the very end is over too. */
  function run() { if (!beat) beat = setInterval(() => { if (!going) return; if (long && place() >= long && now() - last > QUIET) return finish(); draw(); }, TICK); }
  const hope = (ms = SLOW) => { clearTimeout(wait); if (!begun) wait = setTimeout(help, ms); };
  /* hold: just after our own press, a message already on its way can still say the opposite. holdAt: the same for a jump. */
  function listen(ev) {
    if (!frame || ev.source !== frame.contentWindow || ev.origin !== HOME[e.name]) return; const m = heard(e.name, ev.data); if (!m) return;
    const t = last = now(), was = going, near = long > 0 && at > long - 2;
    if (m.ready) { if (ready) return; ready = true; clearInterval(knocks); knocks = 0; SAY[e.name].hello().forEach(tell); say("loud", mute ? 0 : volume); if (going) { hold = t + SOON; say("first"); } return; }
    if (m.failed) { if (!begun) { stop(); going = false; draw(); refused(e); } return; }
    if (m.long) long = m.long;
    if (over) { if (m.paused !== false || !(m.at <= long - 2)) return; over = false; } /* started again with their own button */
    if (m.done) { if (t > holdAt && begun) finish(); return; }
    if (m.paused && t > hold && near && queues(e)) return finish(); /* stopped right at the end */
    if (t > holdAt && m.at !== undefined) put(m.at);
    if (m.paused) { if (t > hold) { if (going && !begun) return help(); going = false; } else if (going && !begun) hope(SAID); } /* it says it isn't playing: it may be about to, or the browser may have stopped it */
    else if (going || (m.paused === false && t > hold)) { going = true; if (m.at > 0 || m.sure) { begun = true; clearTimeout(wait); } run(); }
    if (was !== going || t - drawn > 250) draw();
  }
  addEventListener("message", listen);
  const it = {
    dataset: { src: "" }, get src() { return it.dataset.src; }, get e() { return e; }, get paused() { return !going; }, get duration() { return long || NaN; }, get readyState() { return ready ? 4 : 0; }, get works() { return !!e && works(e); }, get loudness() { return !!e && loud(e); },
    get currentTime() { return place(); }, set currentTime(v) { const s = Math.max(0, Number(v) || 0); if (!e || !works(e)) return; put(long ? Math.min(s, Math.max(0, long - 0.3)) : s); over = false; holdAt = now() + SOON + 300; say("seek", at); },
    get volume() { return volume; }, set volume(v) { volume = Math.max(0, Math.min(1, Number(v) || 0)); say("loud", mute ? 0 : volume); }, get muted() { return mute; }, set muted(v) { mute = !!v; say("loud", mute ? 0 : volume); },
    /* as: the address the rest of the player knows it by. A different song means a new frame: changing an old one's address would put a step in the browser's Back button. */
    load(next, start, as = next.src) {
      it.close(); e = next; it.dataset.src = as; frame = make(start ? e : { ...e, onPress: "" }); going = !!start && works(e); when = last = now(); box.replaceChildren(frame); if (going) hope();
      const k = SAY[e.name] && SAY[e.name].knock; if (k) { let n = 0; knocks = setInterval(() => { if (++n > 120) { clearInterval(knocks); return; } tell(k); }, KNOCK); }
    },
    async play() { if (!e || !works(e)) return; if (over) { put(0); say("seek", 0); over = false; holdAt = now() + SOON + 300; } going = true; when = now(); hold = now() + SOON; say(begun ? "play" : "first"); if (begun) run(); else hope(); draw(); },
    pause() { if (!e || !works(e) || !going) return; put(place()); going = false; hold = now() + SOON; clearTimeout(wait); say("pause"); draw(); },
    close() { stop(); if (frame) frame.remove(); frame = e = null; it.dataset.src = ""; ready = going = begun = over = false; at = long = hold = holdAt = 0; }
  };
  return it;
}
