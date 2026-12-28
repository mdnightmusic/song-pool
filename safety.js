/* Keeping people safe: Report, the reports list in Admin, Change password, and Delete my account.
   app.js hands in what this needs (`x`): the database calls and a few shared helpers. */

const REASONS = ["Spam or a scam", "Bullying or hate", "Sexual or violent", "Someone else's music or pictures", "Pretending to be someone", "Something else"];

export function dialog(x, title, body) {
  x.sweepStaleDialogs();
  const wrap = document.createElement("div");
  wrap.className = "exp open"; wrap.setAttribute("role", "dialog"); wrap.setAttribute("aria-modal", "true"); wrap.setAttribute("aria-label", title);
  wrap.innerHTML = `<div class="expbox sf-box"><div class="wn-head"><h2>${x.esc(title)}</h2><button type="button" class="small win-close" aria-label="Close">Close ✕</button></div>${body}</div>`;
  const close = () => { wrap.remove(); document.removeEventListener("keydown", key); }, key = e => { if (e.key === "Escape" && !wrap.dataset.busy) close(); };
  let down = null; wrap.onmousedown = e => { down = e.target; };
  wrap.onclick = e => { if (e.target === wrap && down === wrap && !wrap.dataset.busy) close(); };
  wrap.querySelector(".win-close").onclick = close; document.addEventListener("keydown", key);
  document.body.appendChild(wrap);
  return { wrap, close, $: s => wrap.querySelector(s) };
}

/* ---- Report ---- */
/* what: { kind: "post" | "person" | "listing" | "feedback", id, about, name, text } */
export function openReport(x, what) {
  const d = dialog(x, what.kind === "post" ? "Report this post" : what.kind === "listing" ? "Report this listing" : what.kind === "feedback" ? "Report this" : `Report ${what.name}`, `<form class="sf-form">
    <p class="note">Only the people who run Song Pool see this. ${x.esc(what.name)} isn't told.</p>
    <div class="sf-why" role="radiogroup" aria-label="What's wrong?">${REASONS.map((r, i) => `<label><input type="radio" name="why" value="${i}" required><span>${r}</span></label>`).join("")}</div>
    <label>Anything else? (optional)<textarea maxlength="500" rows="3"></textarea></label>
    <button class="hot big">Send report</button></form>`);
  d.$("form").onsubmit = ev => { ev.preventDefault(); x.run(d.$("button.hot"), async () => {
    const id = [x.email, what.kind, what.id].join("~");
    try {
      await x.setDoc(x.doc(x.db, "reports", id), { by: x.email, kind: what.kind, target: what.id, about: what.about, reason: REASONS[+d.$("input:checked").value],
        note: d.$("textarea").value.trim().slice(0, 500), text: String(what.text || "").slice(0, 300), createdAt: x.serverTimestamp() });
      x.toast("Thanks. We'll take a look.");
    } catch (e) { if (e.code !== "permission-denied") throw e; x.toast("You've already reported this. We'll take a look."); }
    d.close();
  }); };
}

/* ---- Admin: reports waiting ---- */
export function wireReports(x, box, count) {
  let people = {}, items = null;
  const paint = () => {
    if (!items) return;
    count.textContent = items.length ? items.length : "";
    x.repaint(box, items.map(r => {
      const who = em => `<a href="${x.esc(x.profileHref(em))}">${x.esc(x.nameOf(em, people))}</a>`, k = x.esc(r.id);
      return `<div class="row sf-report" data-key="${k}"><div class="grow"><b>${x.esc(r.reason)}</b><small>${r.kind === "post" ? "A post by" : r.kind === "listing" ? "A Market listing by" : r.kind === "feedback" ? "Feedback from" : "The account"} ${who(r.about)}, reported by ${who(r.by)} · ${x.esc(x.fmtWhen(r.createdAt))}</small>
        ${r.text ? `<p class="sf-quote">${x.esc(r.text)}</p>` : ""}${r.note ? `<p>${x.esc(r.note)}</p>` : ""}</div>
        <div class="sf-acts">${r.kind === "post" ? `<a class="button" href="#/post/${encodeURIComponent(r.target)}"><button type="button" class="small">Open</button></a><button type="button" class="small danger" data-rp="remove" data-id="${k}">Remove post</button>` : r.kind === "listing" ? `<a class="button" href="#/market/${encodeURIComponent(r.target)}"><button type="button" class="small">Open</button></a><button type="button" class="small danger" data-rp="down" data-id="${k}">Take down</button>` : r.kind === "feedback" ? `<a class="button" href="#/feedback/${encodeURIComponent(r.target)}"><button type="button" class="small">Open</button></a><button type="button" class="small danger" data-rp="drop" data-id="${k}">Delete</button>` : ""}
        ${r.about === x.email ? "" : `<button type="button" class="small danger" data-rp="ban" data-id="${k}">Ban</button>`}<button type="button" class="small ok" data-rp="done" data-id="${k}">Done</button></div></div>`;
    }).join("") || '<div class="empty">Nothing reported.</div>');
  };
  box.onclick = ev => {
    const b = ev.target.closest("button[data-rp]"), r = b && items.find(i => i.id === b.dataset.id); if (!r) return;
    const what = b.dataset.rp; if (what !== "done" && !x.confirmClick(b)) return;
    x.run(b, async () => {
      if (what === "remove") { await x.removePost(r.target); x.toast("Post removed."); }
      if (what === "down") { try { await x.takeDown(r.target); x.toast("Taken down."); } catch (e) { if (e.code !== "not-found") throw e; x.toast("Its owner already deleted it."); } }
      if (what === "drop") { await x.dropFeedback(r.target); x.toast("Deleted."); }
      if (what === "ban") { await x.ban(r.about); return x.toast("Banned. They're locked out until you undo it."); }
      /* everyone's report about the same thing goes with it */
      const b2 = x.writeBatch(x.db); items.filter(i => i.kind === r.kind && i.target === r.target).forEach(i => b2.delete(x.doc(x.db, "reports", i.id))); await b2.commit();
    });
  };
  x.loadProfiles().then(m => { people = m; paint(); }).catch(() => {});
  return x.onSnapshot(x.collection(x.db, "reports"), snap => { items = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => x.ms(b.createdAt) - x.ms(a.createdAt)); paint(); },
    e => { box.innerHTML = `<p class="msg bad">${x.esc(x.errText(e))}</p>`; });
}

/* ---- Change password ---- */
export function openChangePassword(x) {
  /* the hidden address is for password managers, so they save the new one in the right place */
  const d = dialog(x, "Change your password", `<form class="sf-form">
    <input type="email" autocomplete="username" value="${x.esc(x.mail)}" hidden readonly>
    <label>Current password<input id="pwNow" type="password" autocomplete="current-password" required></label>
    <label>New password<input id="pwNew" type="password" autocomplete="new-password" required></label>
    <label>New password again<input id="pwTwo" type="password" autocomplete="new-password" required></label>
    <p class="note">At least 8 characters. Your other devices will need to sign in again.</p>
    <p class="msg" role="status"></p><button class="big hot">Change password</button>
    <button type="button" class="link" id="pwForgot">Forgot it? Email me a link</button></form>`);
  const say = (t, bad) => { const m = d.$(".msg"); m.textContent = t; m.className = "msg" + (bad ? " bad" : t ? " ok" : ""); };
  const wrong = e => /wrong-password|invalid-credential|invalid-login/.test(e.code || "") ? "That isn't your current password." : x.authErr(e);
  d.$("form").onsubmit = ev => { ev.preventDefault(); x.run(d.$("button.big"), async () => {
    const now = d.$("#pwNow").value, next = d.$("#pwNew").value;
    if (next.length < 8) return say("Use at least 8 characters.", true);
    if (next !== d.$("#pwTwo").value) return say("The new passwords don't match.", true);
    if (next === now) return say("That's the one you have now. Pick a new one.", true);
    say("Checking it's you…");
    try { await x.certain(async () => { await x.proveItsMe(now); await x.newPassword(next); }); } catch (e) { return say(wrong(e), true); }
    d.close(); x.toast("Password changed. Your other devices will need to sign in again.");
  }); };
  d.$("#pwForgot").onclick = e => x.run(e.currentTarget, async () => {
    try { await x.certain(() => x.resetMail()); say(`Sent to ${x.mail}. Check spam if it isn't there.`); } catch (err) { say(x.authErr(err), true); }
  });
}

/* ---- Delete my account ---- */
export function openDeleteAccount(x) {
  const mine = x.projects.filter(p => p.owner === x.email), shared = mine.filter(p => (p.members || []).length > 1), pw = x.hasPassword;
  const d = dialog(x, "Delete your account", `<form class="sf-form">
    <p>This removes your profile, posts, singles, notes, comments, friends and ${mine.length ? `<b>${mine.length} project${mine.length === 1 ? "" : "s"}</b> you own` : "alerts"}, with their files. It can't be undone.</p>
    ${shared.length ? `<p class="sf-warn">Other people are in ${shared.slice(0, 4).map(p => `<b>${x.esc(p.name || "Untitled")}</b>`).join(", ")}${shared.length > 4 ? ` and ${shared.length - 4} more` : ""}. They'll lose ${shared.length === 1 ? "it" : "them"} too.</p>` : ""}
    <p class="note">Messages you've sent, and songs you added to other people's projects, stay with them. Download anything you want to keep first.</p>
    <label>Type DELETE to confirm<input id="sfWord" autocomplete="off" autocapitalize="characters" spellcheck="false" required pattern="\\s*[Dd][Ee][Ll][Ee][Tt][Ee]\\s*"></label>
    ${pw ? '<label>Your password<input id="sfPw" type="password" autocomplete="current-password" required></label>' : '<p class="note">You\'ll be asked to sign in with Google once more.</p>'}
    <p class="msg" role="status"></p><button class="danger big">Delete my account</button></form>`);
  const say = (t, bad) => { const m = d.$(".msg"); m.textContent = t; m.className = "msg" + (bad ? " bad" : ""); };
  d.$("form").onsubmit = ev => { ev.preventDefault(); x.run(d.$("button.big"), async () => {
    say("Checking it's you…");
    try { await x.proveItsMe(pw ? d.$("#sfPw").value : null); } catch (e) { return say(x.authErr(e), true); }
    d.wrap.dataset.busy = "1"; d.$(".win-close").disabled = true;
    try { await x.certain(() => eraseAccount(x, t => say(t))); }
    catch (e) { console.error(e); delete d.wrap.dataset.busy; d.$(".win-close").disabled = false; return say(`It stopped part way: ${x.errText(e)} Press the button again to carry on.`, true); }
    d.close(); x.gone();
  }); };
}

/* Everything of mine, in an order that can be run again if it stops: what hangs off a thing
   goes before the thing, and the sign-in itself goes last. */
export async function eraseAccount(x, say) {
  const { db, email: me } = x, col = (...p) => x.collection(db, ...p), at = (...p) => x.doc(db, ...p), all = async q => (await x.getDocs(q)).docs, mineIn = (c, field = "authorEmail") => all(x.query(col(...c), x.where(field, "==", me)));
  const files = new Set(), note = docs => x.storagePathsOf(docs.map(s => s.data())).forEach(p => files.add(p));
  const wipe = async refs => { for (let i = 0; i < refs.length; i += 10) { const b = x.writeBatch(db); refs.slice(i, i + 10).forEach(r => b.delete(r)); await b.commit(); } };
  const wipeUnder = async (parent, names) => { for (const n of names) await wipe((await all(col(...parent, n))).map(s => s.ref)); };
  x.pause();
  say("Removing your posts…");
  for (const s of await mineIn(["posts"])) { note([s]); await wipeUnder(["posts", s.id], ["comments", "feedback", "reshares"]); await wipe([s.ref]); }
  const others = await all(col("posts"));
  for (const s of others) {
    const p = s.data(), of = p.reshareOf || {};
    if (p.kind === "reshare" && x.lower(of.authorEmail) === me) { await wipe([s.ref]); continue; }
    if (p.commentCount) await wipe((await mineIn(["posts", s.id, "comments"])).map(c => c.ref));
    if ((p.likes || []).includes(me)) await x.updateDoc(s.ref, { likes: x.arrayRemove(me) });
  }
  say("Removing your notes and singles…");
  for (const s of await mineIn(["notes"], "ownerEmail")) { await wipeUnder(["notes", s.id], ["comments"]); await wipe([s.ref]); }
  for (const s of await all(col("users", me, "singles"))) { note([s]); await wipeUnder(["users", me, "singles", s.id], ["feedback"]); await wipe([s.ref]); }
  say("Removing what you put on the Market…"); await x.eraseMarket(x);
  say("Removing your feedback and votes…"); await x.eraseFeedback(x);
  say("Removing your projects…");
  for (const p of x.projects) {
    if (p.owner !== me) { await wipe((await mineIn(["projects", p.id, "proposals"], "by")).map(s => s.ref)); await x.leave(p); continue; }
    note(await all(col("projects", p.id, "songs"))); note([{ data: () => p }]);
    await x.wipeProject(p);
  }
  say("Removing your friends and alerts…");
  for (const [list, back] of [["friends", "friends"], ["following", "followers"], ["followers", "following"]]) for (const s of await all(col("users", me, list))) { await wipe([at("users", s.id, back, me)]); await wipe([s.ref]); }
  await wipe((await all(x.query(col("friendRequests"), x.where("participants", "array-contains", me)))).map(s => s.ref));
  for (const s of await all(col("users", me, "invites"))) await x.decline(s.id).catch(() => {});
  await x.deleteDoc(at("calls", me)).catch(() => {});
  await wipeUnder(["users", me], ["notifications", "dmReads", "invites", "library", "playlists", "private"]);
  /* Studio's Game Mode: the level, the runs other people race, and the weekly scores */
  await wipe(["profile", "start"].map(d => at("users", me, "game", d)));
  await wipe(["warm-up", "night-shift"].flatMap(c => [1, 2, 3].flatMap(v => ["easy", "normal", "hard"].map(l => at("ghosts", `${c}_${v}_${l}`, "runs", me)))));
  await wipe((await all(col("weekly"))).map(w => at("weekly", w.id, "entries", me)));
  say("Removing your files and profile…");
  const prof = await x.getDoc(at("users", me)); if (prof.exists()) note([prof]);
  for (const p of files) await x.deleteStored(p);
  const h = prof.exists() && x.storedHandle(prof.data());
  const made = await Promise.all([at("pageDrafts", me), at("portfolioDrafts", me), ...(h ? [at("pages", h), at("portfolios", h)] : [])].map(r => x.getDoc(r).catch(() => null)));
  for (const d of made) if (d && d.exists()) { for (const m of d.data().data.matchAll(/\/o\/(pages%2F[^?"\\]+)/g)) await x.deleteStored(decodeURIComponent(m[1])); await x.deleteDoc(d.ref); }
  if (h) await x.deleteDoc(at("handles", h)).catch(() => {});
  await wipe([at("users", me)]);
  say("Closing your sign-in…");
  await wipe([at("allowlist", x.mail)]).catch(e => { if (e.code !== "permission-denied") throw e; });
  await x.deleteUser(x.user);
}
