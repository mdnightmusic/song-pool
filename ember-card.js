/* Admin, Ember: the owner's switch for the AI member, and what she's been doing. x comes from app.js. */
const SAYS = {
  off: "She does nothing. Nobody's words are read.",
  practice: "She reads the feed and writes down what she would do. Only you see it, and she only answers messages from you.",
  on: "She likes, comments, posts now and then, and answers messages, up to her limits for the day."
};
const WRONG = {
  admin: "Ember is an admin, so she won't start. Make her an ordinary member in People first.",
  "ai-limit": "She's used up today's free AI. She'll be back tomorrow.",
  "ai-down": "Her AI didn't answer. She'll try again within the hour."
};
const DAILY = [["comment", 6, "comments"], ["like", 10, "likes"], ["post", 1, "post"], ["dm", 30, "replies"]];

/* How far ahead of UTC it is here, and when that changes over the next two years, like "780|1775311200000:720". */
function clockNow() {
  const off = t => -new Date(t).getTimezoneOffset(), HOUR = 36e5; let t = Date.now(), now = off(t), out = String(now);
  for (let n = 0; n < 2 * 365 * 24 && out.length < 150; n += 24) {
    const day = t + n * HOUR; if (off(day + 24 * HOUR) === now) continue;
    let h = day; while (off(h) === now) h += HOUR; now = off(h); out += `|${h - h % HOUR}:${now}`;
  }
  return out;
}

export function wireEmber(x, box) {
  let people = {}, control = null, state = null, items = null, bad = "";
  const mode = () => control ? control.mode : "off", nameOf = id => `<a href="${x.esc(x.profileHref(id))}">${x.esc(x.nameOf(id, people))}</a>`;
  const line = r => {
    const w = r.mode === "practice", who = r.who ? nameOf(r.who) : "";
    return { look: "Looked at the feed", held: "Held something back", like: `${w ? "Would have liked" : "Liked"} ${who}'s post`, comment: `${w ? "Would have commented" : "Commented"} on ${who}'s post`, post: w ? "Would have posted" : "Posted", message: `Answered ${who}` }[r.act] || "";
  };
  const row = r => {
    const live = r.mode === "on" && (r.act === "post" || r.act === "comment"), k = x.esc(r.id);
    return `<div class="row sf-report" data-key="${k}"><div class="grow"><b>${line(r)}</b><small>${x.esc(x.fmtWhen(r.at))}</small>${r.text ? `<p class="sf-quote">${x.esc(r.text)}</p>` : ""}${r.why ? `<p class="em-why">${x.esc(r.why)}</p>` : ""}</div>
      <div class="sf-acts">${r.post ? `<a class="button" href="#/post/${encodeURIComponent(r.post)}"><button type="button" class="small">Open</button></a>` : ""}${live ? `<button type="button" class="small danger" data-em="remove" data-id="${k}">Delete</button>` : ""}</div></div>`;
  };
  const status = () => {
    if (mode() === "off") return "";
    const at = state ? x.ms(state.at) : 0; if (!at) return "She hasn't woken up yet. She checks in about every half hour.";
    let s = {}; try { s = JSON.parse(state.json); } catch (_) {}
    if (WRONG[s.trouble]) return WRONG[s.trouble];
    if (Date.now() - at > 2 * 36e5) return `Last awake ${x.fmtWhen(state.at)}. She should check in about every half hour, so her timer may have stopped.`;
    const n = s.n || {}; return `Last awake ${x.fmtWhen(state.at)}. Today: ${DAILY.map(([k, max, name]) => `${n[k] || 0} of ${max} ${name}`).join(", ")}.`;
  };
  const paint = () => {
    if (bad) { box.innerHTML = `<p class="msg bad">${x.esc(bad)}</p>`; return; }
    if (!items) return;
    x.repaint(box, `<div class="em-modes" role="group" aria-label="Ember">${["off", "practice", "on"].map(m => `<button type="button" class="small${m === mode() ? " on" : ""}" data-em="${m}" aria-pressed="${m === mode()}" data-key="m-${m}">${m[0].toUpperCase() + m.slice(1)}</button>`).join("")}</div>
      <p class="note em-say">${SAYS[mode()]}</p>${status() ? `<p class="note em-say">${x.esc(status())}</p>` : ""}
      <div class="em-top"><h3>What she's done</h3>${items.length ? `<button type="button" class="small" data-em="clear">Clear list</button>` : ""}</div>
      ${items.map(row).join("") || '<div class="empty">Nothing yet.</div>'}`);
  };
  box.onclick = ev => {
    const b = ev.target.closest("button[data-em]"); if (!b) return;
    const what = b.dataset.em, r = items && items.find(i => i.id === b.dataset.id);
    if (["off", "practice", "on"].includes(what)) {
      if (what === mode() || (what === "on" && !x.confirmClick(b))) return;
      return x.run(b, async () => { await x.setDoc(x.doc(x.db, "ember", "control"), { mode: what, owner: x.email, tz: clockNow(), at: x.serverTimestamp() }); x.toast(what === "off" ? "Ember is off." : what === "on" ? "Ember is on." : "Ember is practising."); });
    }
    if (!x.confirmClick(b)) return;
    x.run(b, async () => {
      if (what === "remove" && r) {
        if (r.act === "comment") await x.deleteDoc(x.doc(x.db, "posts", r.post, "comments", r.comment)); else await x.removePost(r.post);
        await x.deleteDoc(x.doc(x.db, "emberLog", r.id)); x.toast("Deleted.");
      }
      if (what === "clear") for (;;) {
        const old = await x.getDocs(x.query(x.collection(x.db, "emberLog"), x.limit(300))); if (!old.docs.length) break;
        const all = x.writeBatch(x.db); old.docs.forEach(d => all.delete(d.ref)); await all.commit(); if (old.docs.length < 300) break;
      }
    });
  };
  const oops = e => { bad = x.errText(e); paint(); };
  const stops = [
    x.onSnapshot(x.doc(x.db, "ember", "control"), s => { control = s.exists() ? s.data() : null; paint(); }, oops),
    x.onSnapshot(x.doc(x.db, "ember", "state"), s => { state = s.exists() ? s.data() : null; paint(); }, oops),
    x.onSnapshot(x.query(x.collection(x.db, "emberLog"), x.orderBy("at", "desc"), x.limit(60)), s => { items = s.docs.map(d => ({ id: d.id, ...d.data() })); paint(); }, oops)
  ];
  x.loadProfiles().then(m => { people = m; paint(); }).catch(() => {});
  return () => stops.forEach(f => f());
}
