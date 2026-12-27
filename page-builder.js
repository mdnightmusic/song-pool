/* The link in bio (#/page): one short public page for an Instagram or TikTok bio. The portfolio is separate (portfolio-editor.js).
   Your working copy is pageDrafts/{you}, which only you can read. Publish copies it to pages/{handle},
   which anyone can open. Nothing is added to it for you. */
const ADD = ["link", "song", "release", "video", "photo", "text", "dates", "contact"];
export async function openBuilder(x, view) {
  const { esc } = x, V = await x.pageView(); view.innerHTML = `<div class="empty">Loading…</div>`;
  const ref = x.doc(x.db, "pageDrafts", x.email), handle = x.handle(), pub = handle && x.doc(x.db, "pages", handle), here = () => view.isConnected && location.hash.startsWith("#/page");
  let page, live = null, timer = 0, saving = Promise.resolve(), songs = [];
  try {
    const [d, l] = await Promise.all([x.getDoc(ref), pub ? x.getDoc(pub) : null]); live = l && l.exists() ? l.data().data : null;
    page = V.clean(d.exists() ? JSON.parse(d.data().data) : live ? JSON.parse(live) : { ...x.starter(), blocks: [] });
  } catch (e) { view.innerHTML = `<div class="empty">${esc(x.errText(e))}</div>`; return; }
  if (!here()) return;
  page.blocks.forEach(b => { b.id = b.id || x.uid().slice(0, 12); });
  const url = () => new URL(`u/?${handle}`, x.site()).href, text = () => JSON.stringify(V.clean({ ...page, socials: page.showSocials === false ? [] : x.starter().socials }));
  /* Older accounts have their email in the address of some files. Those can't go on a page anyone can open. */
  const leaks = u => { let d = u; try { d = decodeURIComponent(u); } catch (_) {} return !!u && [x.mail, x.seg].some(m => m.includes("@") && d.toLowerCase().includes(m.toLowerCase())); };
  if (leaks(page.photo)) page.photo = ""; if (leaks(page.cover)) page.cover = "";

  view.innerHTML = `<div class="pb"><div class="pb-bar"><div><h1>Link in bio</h1><p class="pb-where"></p></div><div class="pb-acts"><button type="button" class="small pb-eye">Preview</button><button type="button" class="hot" data-pub></button></div></div>
    <div class="pb-two"><div class="pb-edit"><section class="card pb-top"></section><div class="pb-blocks"></div><section class="card pb-add"><h2>Add</h2><div>${ADD.map(t => `<button type="button" class="small" data-new="${t}">${V.BLOCKS[t][0]}</button>`).join("")}<button type="button" class="small" data-port hidden>Link to your portfolio</button></div></section></div>
    <div class="pb-view"><div class="pb-frame"></div></div></div></div>`;
  const $ = q => view.querySelector(q), frame = $(".pb-frame"), shade = frame.attachShadow({ mode: "open" }), css = document.createElement("link"); css.rel = "stylesheet"; css.href = "u/page.css" + x.version; shade.append(css);
  const draw = () => V.drawPage(shade, JSON.parse(text()), { preview: true });
  function bar() {
    const same = live !== null && live === text(), w = $(".pb-where"), b = $("[data-pub]");
    w.innerHTML = !handle ? `Pick a @handle in Edit profile first. It becomes your page's address.` : live === null ? "Not published. Only you can see this." : `${same ? "Live" : "Live, with changes not published yet"} at <a href="${esc(url())}" target="_blank" rel="noopener">${esc(url().replace(/^https?:\/\//, ""))}</a> <button type="button" class="linkbtn" data-copy>Copy</button> <button type="button" class="linkbtn" data-down>Take it down</button>`;
    b.textContent = live === null ? "Publish" : same ? "Published" : "Publish changes"; b.disabled = !handle || same;
    const c = w.querySelector("[data-copy]"), d = w.querySelector("[data-down]");
    if (c) c.onclick = async () => { try { await navigator.clipboard.writeText(url()); x.toast("Link copied."); } catch (_) { x.toast(url()); } };
    if (d) d.onclick = () => { if (x.confirmClick(d, "Take it down?")) x.run(d, async () => { await x.deleteDoc(pub); live = null; bar(); x.toast("Your page is down. What you made here is kept."); }); };
  }
  function changed(redraw = true) {
    if (redraw) draw(); bar(); clearTimeout(timer);
    timer = setTimeout(() => { timer = 0; saving = saving.then(() => x.setDoc(ref, { data: JSON.stringify(page).slice(0, 90000), at: x.serverTimestamp() })).catch(e => x.toast("Your page isn't saving: " + x.errText(e), true)); }, 700);
  }
  $("[data-pub]").onclick = e => x.run(e.currentTarget, async () => {
    const bad = page.blocks.filter(b => !b.off).find(b => leaks(b.src) || leaks(b.image)), data = text();
    if (bad) return x.toast(`“${bad.title || V.BLOCKS[bad.type][0]}” uses a file with your email in its address. Upload it here instead.`, true);
    if (data.length > 60000) return x.toast("Your page is too long to publish. Remove a few things first.", true);
    await x.setDoc(pub, { data, at: x.serverTimestamp() }); live = data; x.toast("Published. Anyone with the link can see it.");
  }).then(bar);
  $(".pb-eye").onclick = e => { const on = $(".pb").classList.toggle("look"); e.currentTarget.textContent = on ? "Edit" : "Preview"; window.scrollTo({ top: 0, behavior: "instant" }); };

  const imageBox = (v, label, key) => `<div class="pb-img" data-img="${key}"><span>${v ? `<img src="${esc(v)}" alt="" referrerpolicy="no-referrer">` : ""}</span><button type="button" class="small">${v ? "Change" : "Add"} ${esc(label.toLowerCase())}</button>${v ? `<button type="button" class="small" data-none>Remove</button>` : ""}<input type="file" hidden accept="image/*" aria-label="${esc(label)}"></div>`;
  function wireImages(el, get, set) {
    el.querySelectorAll("[data-img]").forEach(d => { const k = d.dataset.img, f = d.querySelector("input"), [b, no] = d.querySelectorAll("button"); b.onclick = () => f.click(); if (no) no.onclick = () => set(k, "");
      f.onchange = () => { const file = f.files[0]; f.value = ""; if (file) x.run(b, async () => set(k, await x.uploadImage(file, d))); }; });
  }
  const choice = (name, list, now) => `<div class="pb-pick" role="group" aria-label="${name}"><span>${name}</span>${list.map(([k, l]) => `<button type="button" data-set="${name.toLowerCase()}" data-v="${k}" class="small${k === now ? " on" : ""}" aria-pressed="${k === now}">${l}</button>`).join("")}</div>`;
  function top() {
    const el = $(".pb-top");
    el.innerHTML = `<div class="pb-imgs">${imageBox(page.photo, "Photo", "photo")}${imageBox(page.cover, "Cover photo", "cover")}</div><label>Name<input data-k="name" maxlength="80" value="${esc(page.name)}"></label><label>About<textarea data-k="bio" rows="2" maxlength="400">${esc(page.bio)}</textarea></label>
      ${choice("Theme", V.THEMES, page.theme)}<div class="pb-pick"><label class="pb-colour">Colour<input type="color" data-k="accent" value="${esc(page.accent)}"></label><label class="pb-font">Font<select data-k="font">${x.fonts.map(f => `<option value="${f.key}"${f.key === page.font ? " selected" : ""}>${esc(f.label)}</option>`).join("")}</select></label></div>
      <label class="sg-check"><input type="checkbox" data-soc${page.showSocials === false ? "" : " checked"}>Show the social links from my profile</label>`;
    el.querySelectorAll("[data-k]").forEach(i => { i.oninput = () => { page[i.dataset.k] = i.value; changed(); }; });
    el.querySelectorAll("[data-set]").forEach(b => { b.onclick = () => { page[b.dataset.set] = b.dataset.v; top(); changed(); if (page.theme === "cover" && !page.cover) x.toast("Add a cover photo to see this theme."); }; });
    el.querySelector("[data-soc]").onchange = e => { page.showSocials = e.target.checked; changed(); };
    wireImages(el, k => page[k], (k, v) => { page[k] = v; top(); changed(); });
  }
  const field = (b, [k, label, kind, hint]) => {
    if (kind === "image") return imageBox(b[k], label, k);
    if (kind === "song") return `<label>${label}<select data-song><option value="">Choose one of your songs</option>${songs.map(s => `<option value="${esc(s.id)}"${s.src === b.src ? " selected" : ""}${leaks(s.src) ? " disabled" : ""}>${esc(s.title)}${leaks(s.src) ? " (upload it here instead)" : ""}</option>`).join("")}</select></label><div class="pb-up"><button type="button" class="small" data-mp3>${b.src && !songs.some(s => s.src === b.src) ? "Change the MP3" : "Or upload an MP3"}</button><input type="file" hidden accept="audio/mpeg,.mp3" aria-label="Song file (MP3)"></div><p class="note">Anyone who opens your page can play this, and could save it. Only add songs you're happy to share.</p>`;
    const at = `data-f="${k}" placeholder="${esc(hint || "")}" aria-label="${esc(label)}"`; return `<label>${esc(label)}${kind === "area" ? `<textarea ${at} rows="4" maxlength="4000">${esc(b[k])}</textarea>` : `<input ${at} maxlength="${k === "url" ? 2000 : 160}" value="${esc(b[k])}"${kind === "url" ? ' inputmode="url"' : ""}>`}</label>`;
  };
  const wrong = b => b.type === "video" ? b.url && !V.videoOf(b.url) && "That isn't a YouTube or Vimeo video address." : b.type === "contact" ? b.url && !V.contactUrl(b.url) && "Use an email, a phone number or a web address." : b.url && !V.webUrl(b.url) && "Web addresses start with https://";
  let open = "";
  function blocks() {
    const box = $(".pb-blocks");
    box.innerHTML = page.blocks.map((b, i) => `<section class="card pb-block${b.off ? " off" : ""}" data-b="${esc(b.id)}"><div class="pb-head"><button type="button" class="pb-name" aria-expanded="${open === b.id}"><small>${V.BLOCKS[b.type][0]}</small><b>${esc(b.title || (b.text || b.url).split("\n")[0].slice(0, 60) || "Empty")}</b></button>
      <button type="button" class="iconbtn" data-up aria-label="Move up"${i ? "" : " disabled"}>↑</button><button type="button" class="iconbtn" data-dn aria-label="Move down"${i < page.blocks.length - 1 ? "" : " disabled"}>↓</button></div>
      ${open === b.id ? `<div class="pb-form">${V.BLOCKS[b.type][1].map(f => field(b, f)).join("")}<p class="pb-bad" role="status">${wrong(b) || ""}</p><div class="sg-row"><button type="button" class="small" data-off>${b.off ? "Show on page" : "Hide for now"}</button><button type="button" class="small danger" data-rm>Remove</button></div></div>` : ""}</section>`).join("") || `<p class="note pb-none">Your page is empty. Add a link or a song below to start.</p>`;
    box.querySelectorAll("[data-b]").forEach(el => {
      const i = page.blocks.findIndex(b => b.id === el.dataset.b), b = page.blocks[i], q = s => el.querySelector(s), again = () => { blocks(); changed(); }, name = () => { q(".pb-name b").textContent = b.title || (b.text || b.url).split("\n")[0].slice(0, 60) || "Empty"; };
      const move = (d, s) => { page.blocks.splice(i, 1); page.blocks.splice(i + d, 0, b); again(); const n = box.querySelector(`[data-b="${CSS.escape(b.id)}"] ${s}`); if (n) (n.disabled ? n.closest(".pb-head").querySelector(".pb-name") : n).focus(); };
      q(".pb-name").onclick = () => { open = open === b.id ? "" : b.id; blocks(); }; q("[data-up]").onclick = () => move(-1, "[data-up]"); q("[data-dn]").onclick = () => move(1, "[data-dn]"); if (open !== b.id) return;
      el.querySelectorAll("[data-f]").forEach(f => { f.oninput = () => { b[f.dataset.f] = f.value; name(); changed(); if (!wrong(b)) q(".pb-bad").textContent = ""; }; f.onchange = () => { if (f.dataset.f === "url" && b.type !== "contact" && /^[\w-]+(\.[\w-]+)+/.test(f.value.trim())) { f.value = b.url = "https://" + f.value.trim(); changed(); } q(".pb-bad").textContent = wrong(b) || ""; }; });
      wireImages(el, k => b[k], (k, v) => { b[k] = v; again(); });
      const s = q("[data-song]"), m = q("[data-mp3]"), f = m && m.nextElementSibling; if (s) s.onchange = () => { const g = songs.find(v => v.id === s.value); if (!g) return; Object.assign(b, { src: g.src, made: g.made, title: g.title, note: g.note || b.note, image: leaks(g.cover) ? "" : g.cover || b.image }); again(); };
      if (m) { m.onclick = () => f.click(); f.onchange = () => { const file = f.files[0]; f.value = ""; if (file) x.run(m, async () => { b.made = ""; b.src = await x.uploadSong(file); b.title = b.title || file.name.replace(/\.[^.]+$/, ""); again(); }); }; }
      q("[data-off]").onclick = () => { b.off = !b.off; again(); }; q("[data-rm]").onclick = e => { if (!x.confirmClick(e.currentTarget, "Remove?")) return; page.blocks = page.blocks.filter(o => o !== b); again(); };
    });
  }
  const add = b => { if (page.blocks.length >= 60) return x.toast("That's the most one page can hold: 60 things.", true); const n = { id: x.uid().slice(0, 12), off: false, title: "", note: "", text: "", url: "", src: "", image: "", ...b }; page.blocks.push(n); open = n.id; blocks(); changed(); const el = view.querySelector(`[data-b="${CSS.escape(n.id)}"]`); el.scrollIntoView({ block: "center" }); const f = el.querySelector("select,input:not([type=file]),textarea"); if (f) f.focus({ preventScroll: true }); };
  if (handle) x.getDoc(x.doc(x.db, "portfolios", handle)).then(s => { const b = $("[data-port]"); if (!b || !s.exists()) return; b.hidden = false; b.onclick = () => add({ type: "link", title: "Portfolio", url: new URL("portfolio/?" + handle, x.site()).href }); }).catch(() => {});
  view.querySelectorAll("[data-new]").forEach(b => { b.onclick = () => add({ type: b.dataset.new }); });
  x.sub(() => { if (timer) { clearTimeout(timer); x.setDoc(ref, { data: JSON.stringify(page).slice(0, 90000), at: x.serverTimestamp() }).catch(() => {}); } const a = shade.querySelector("audio"); if (a) a.pause(); });
  top(); blocks(); draw(); bar();
  songs = await x.mySongs().catch(() => []); if (!here()) return; if (open) blocks();
  const want = x.wanted(); if (want) { const s = songs.find(v => v.id === want); if (s && !leaks(s.src)) add({ type: "song", src: s.src, made: s.made, title: s.title, note: s.note || "", image: leaks(s.cover) ? "" : s.cover || "" }); else x.toast("Add that song from the list here.", true); }
}
