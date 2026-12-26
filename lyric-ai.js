/* Auto sync, and lyrics written from the song (lyric-ai.js): the box in the lyrics editor, and the one job it can have going.
   The listening is in vocals.js, the matching in lyric-sync.js. Nothing is saved here: what comes back is a draft to check. */
const LONGEST = 600;
export function lyricAI({ at, token, ears, sync, bytes, esc, toast, confirmClick, paint, done }) {
  let job = null; /* { key, kind, title, done, of, off } */
  const ready = new Map(); /* finished drafts, by song, until that song's editor takes them */
  const heard = new Map(); let match = null; /* the words each song was heard to have, with their times. In memory only, so changed lines can be timed again without another listen */
  const says = () => !job ? "" : job.of ? job.done >= job.of - 1 && job.kind === "write" ? "Sorting out the words…" : `Listening… ${Math.min(job.of, job.done + 1)} of ${job.of}` : "Opening the song…";
  const show = () => { const b = document.querySelector("#spAi"); if (!b || !job) return; const t = b.querySelector(".sp-ai-t"), i = b.querySelector(".sp-ai-bar i"); if (t) t.textContent = says() + (b.dataset.key === job.key ? "" : ` (${job.title})`); if (i) i.style.width = (job.of ? Math.round(job.done / job.of * 100) : 4) + "%"; };

  async function run(kind, { key, title, file, lines, item }) {
    if (job) return toast("It's still listening to another song. Give it a minute.", true); if (!navigator.onLine) return toast("This needs a connection.", true);
    let held = lines(); const now = () => held = lines() || held; /* this song's lines, even if another one is playing by the end */
    const mine = job = { key, kind, title: title || "this song", done: 0, of: 0, off: false }; paint();
    try {
      const [E, sy] = await Promise.all([ears(), sync()]); match = sy.syncLines;
      const known = kind === "sync" && !file && heard.get(key), again = known && known.src === item.src ? sy.syncLines(now(), known.words, known.secs) : []; if (again.length && again.filter(l => !l.sure).length / again.length <= .2) { finish(again); return; }
      const pcm = await E.soundOf(file ? await file.arrayBuffer() : await bytes(item)), alive = () => !mine.off; if (!alive()) return;
      if (pcm.length / E.RATE > LONGEST) throw new Error("That's over 10 minutes, which is too long for this.");
      const opt = { at, token, sync: sy, alive, keep: (words, secs) => heard.set(key, { words, secs, src: item.src }), say: (n, of) => { mine.done = n; mine.of = of; show(); } }, got = kind === "sync" ? await E.timeLines(pcm, now, opt) : await E.writeLines(pcm, title, opt); if (!alive()) return;
      if (!got.length || kind === "sync" && !got.some(l => l.sure && !l.label)) throw new Error(kind === "sync" ? "It couldn't match these lyrics to the song. Try a vocal-only file, or Live sync." : "It didn't hear any singing. Try a vocal-only file.");
      finish(got);
    } catch (e) { if (job === mine) job = null; if (!mine.off) toast(/^[A-Z].*\.$/.test(e && e.message) ? e.message : "That didn't work. Try again in a minute.", true); paint(); }
    finally { if (job === mine) { job = null; paint(); } }
    function finish(got) {
      const out = got.map(l => ({ t: l.t, text: l.text, ...(l.sure ? {} : { ask: true }) })); if (out[0].t > 1 && out[0].text) out.unshift({ t: 0, text: "" });
      ready.set(key, out); job = null; done(key, mine.title);
    }
  }

  return {
    take(key) { const l = ready.get(key); ready.delete(key); return l || null; },
    /* When line i was heard to start, or null. */
    startOf(key, lines, i) { const h = heard.get(key); if (!h || !match) return null; const r = match(lines, h.words, h.secs), l = r[lines.slice(0, i).filter(x => String(x).trim()).length]; return l && l.sure && !l.label ? l.t : null; },
    /* Signed out: whatever was going stops, and nothing is kept. */
    stop() { if (job) job.off = true; job = null; ready.clear(); heard.clear(); },
    /* words: how many lines with words the song has now. timed: they all have a time. */
    html({ key, words, timed }) {
      if (job) return `<div class="sp-ai" id="spAi" data-key="${esc(key)}"><div class="sp-ai-top"><div class="sp-ai-t" role="status">${esc(says() + (job.key === key ? "" : ` (${job.title})`))}</div><button type="button" class="small" id="spAiStop">Stop</button></div><div class="sp-ai-bar"><i style="width:${job.of ? Math.round(job.done / job.of * 100) : 4}%"></i></div><div class="sp-ai-d">You can keep using Song Pool while it works.</div></div>`;
      return `<div class="sp-ai" id="spAi" data-key="${esc(key)}">
        <div class="sp-ai-t">${!words ? "Write the lyrics for you" : timed ? "Times not right?" : "Time these lines for you"}</div>
        <div class="sp-ai-d">${words ? "It listens to the song and works out when each line starts." : "It listens to the song and writes what it hears. Expect some wrong words, more if the vocal is heavily tuned."}</div>
        <div class="sp-ai-b"><button type="button" class="${timed && words ? "small" : "hot"}" id="spAiGo">${words ? "Auto sync" : "Write from the song"}</button><label class="small sp-lyr-upload">Use a vocal-only file<input type="file" id="spAiFile" accept="audio/*,.mp3,.wav,.m4a" hidden></label>${words ? '<button type="button" class="small" id="spAiAgain">Write from the song</button>' : ""}</div>
        <div class="sp-ai-n">The sound goes to an AI run by Cloudflare. It isn't kept or used to train it.</div></div>`;
    },
    wire(box, ctx) {
      const q = s => box.querySelector(s), kind = ctx.words ? "sync" : "write", go = q("#spAiGo"), file = q("#spAiFile"), again = q("#spAiAgain"), stop = q("#spAiStop");
      if (go) go.onclick = () => run(kind, ctx); if (again) again.onclick = () => { if (confirmClick(again, "Replace these lines?")) run("write", ctx); };
      if (file) file.onchange = () => { const f = file.files && file.files[0]; file.value = ""; if (f) run(kind, { ...ctx, file: f }); };
      if (stop) stop.onclick = () => { if (job) job.off = true; job = null; paint(); };
    }
  };
}
