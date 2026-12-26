/* Songs kept on this device (offline.js). Files live in this browser's own storage, are wiped on
   sign-out, and go when you're no longer in the project. The player asks localOf() before streaming. */
const DB = "songpool-files", COVERS = "songpool-covers", LIMIT = 2 * 1024 ** 3;
const saved = new Map(); /* src -> { src, title, pid, project, cover, size, at, url } */
let base = null, me = "";
const ask = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const store = mode => base.transaction("files", mode).objectStore("files");
export async function start(who) {
  me = who; for (const f of saved.values()) URL.revokeObjectURL(f.url); saved.clear();
  const open = indexedDB.open(DB, 1); open.onupgradeneeded = () => open.result.createObjectStore("files", { keyPath: "src" }); base = await ask(open);
  base.onversionchange = () => base.close(); /* another tab is signing out */
  for (const f of await ask(store("readonly").getAll())) if (f.me === me) note(f);
}
const note = ({ blob, ...f }) => saved.set(f.src, { ...f, url: URL.createObjectURL(blob) });
export const localOf = src => (saved.get(src) || {}).url || "";
export const has = src => saved.has(src);
export const list = () => [...saved.values()].sort((a, b) => a.project.localeCompare(b.project) || a.at - b.at);
export const total = () => list().reduce((n, f) => n + f.size, 0);
/* Storage only lets a browser copy files once the owner has allowed it there. Until then no Download button shows. */
let asked = null;
export const canSave = src => { try { if (localStorage.getItem("sp_dl") === "1") return Promise.resolve(true); } catch (_) {} return asked || (navigator.onLine ? asked = fetch(src, { headers: { Range: "bytes=0-0" }, cache: "no-store" }).then(r => r.ok, () => false).then(ok => { if (ok) try { localStorage.setItem("sp_dl", "1"); } catch (_) {} else asked = null; return ok; }) /* a no is asked again next time, and never read from the browser's old copy */ : Promise.resolve(false)); };
export async function save(files, step = () => {}) {
  if (!navigator.onLine) throw new Error("You're offline. Download it when you're back.");
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  let n = 0; for (const f of files) {
    step(n++, files.length); if (saved.has(f.src)) continue;
    const r = await fetch(f.src, { cache: "no-store" }); if (!r.ok) throw new Error(`“${f.title}” couldn't be downloaded. Try again.`);
    const blob = await r.blob(); if (total() + blob.size > LIMIT) throw new Error("Downloads are full (2 GB). Remove some in Settings.");
    const row = { src: f.src, title: f.title, pid: f.pid, project: f.project, cover: f.cover || "", size: blob.size, at: Date.now(), me, blob };
    try { await ask(store("readwrite").put(row)); } catch (e) { throw new Error(/quota/i.test(e && e.name) ? "This device is out of space." : "This browser wouldn't keep the file."); }
    note(row); if (f.cover) try { const c = await caches.open(COVERS); if (!await c.match(f.cover)) await c.put(f.cover, await fetch(f.cover)); } catch (_) {}
  }
}
export async function remove(srcs) {
  for (const s of srcs) { const f = saved.get(s); if (!f) continue; await ask(store("readwrite").delete(s)); URL.revokeObjectURL(f.url); saved.delete(s); if (f.cover && !list().some(o => o.cover === f.cover)) try { await (await caches.open(COVERS)).delete(f.cover); } catch (_) {} }
}
/* Not in the project any more: its songs go. Only called with the server's own list. */
export const sweep = pids => remove(list().filter(f => !pids.includes(f.pid)).map(f => f.src));
/* One project's files, from the server: whatever was deleted there goes here too. */
export const tidy = (pid, srcs) => remove(list().filter(f => f.pid === pid && !srcs.includes(f.src)).map(f => f.src));
export async function wipe() {
  for (const f of saved.values()) URL.revokeObjectURL(f.url); saved.clear(); if (base) base.close(); base = null;
  await Promise.all([new Promise(r => { const d = indexedDB.deleteDatabase(DB); d.onsuccess = d.onerror = d.onblocked = r; }), caches.delete(COVERS).catch(() => {})]);
}
/* The Download button, for an album or one song. */
export function button(b, files, x) {
  const paint = () => { const left = files.filter(f => !has(f.src)).length; b.textContent = !left ? "Downloaded" : left < files.length ? `Download ${left} more` : "Download"; b.classList.toggle("dl-on", !left); b.title = left ? "Keep it on this device, to play with no connection" : "Remove it from this device"; };
  b.hidden = !files.length; if (!files.length) return; paint(); if (files.some(f => !has(f.src))) { b.hidden = !files.some(f => has(f.src)); canSave(files[0].src).then(ok => { if (ok) b.hidden = false; }); }
  b.onclick = async () => { if (b.dataset.busy) return; const left = files.filter(f => !has(f.src));
    if (!left.length) { if (!x.confirmClick(b, "Remove?")) return; await remove(files.map(f => f.src)); paint(); return x.changed(); }
    b.dataset.busy = "1"; try { await save(left, (n, of) => { b.textContent = of > 1 ? `Saving ${n + 1} of ${of}` : "Saving…"; }); x.toast(left.length > 1 ? "Downloaded. These play with no connection." : "Downloaded. It plays with no connection."); } catch (e) { x.toast(e.message, true); } delete b.dataset.busy; paint(); x.changed(); };
}
export function settings(box, x) {
  const rows = list(), mb = n => n > 1e9 ? (n / 1e9).toFixed(1) + " GB" : Math.max(1, Math.round(n / 1e6)) + " MB", by = new Map(); rows.forEach(f => by.set(f.pid, [...(by.get(f.pid) || []), f]));
  box.innerHTML = rows.length ? [...by].map(([pid, l]) => `<div class="setrow"><div><div class="setrow-t">${x.esc(l[0].project)}</div><div class="setrow-d">${l.length} ${l.length === 1 ? "song" : "songs"}, ${mb(l.reduce((n, f) => n + f.size, 0))}</div></div><button type="button" class="ghost" data-dlrm="${x.esc(pid)}">Remove</button></div>`).join("") : "";
  box.querySelectorAll("[data-dlrm]").forEach(b => { b.onclick = async () => { if (!x.confirmClick(b, "Remove?")) return; await remove(rows.filter(f => f.pid === b.dataset.dlrm).map(f => f.src)); settings(box, x); x.changed(); }; });
}
