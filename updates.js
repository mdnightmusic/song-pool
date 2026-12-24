/* Keeps Song Pool current while it stays open, for example in the Windows app's tray or on a
   phone's home screen. It checks by itself and only ever offers: refreshing on its own could
   lose what someone is typing or uploading. Settings and the app's menu can check on demand. */
const GAP = 10 * 60000, LATER = 4 * 3600000;
const phone = window.songPoolPhone; /* only there inside the phone apps */
const shell = window.songPoolApp || {}; /* only there inside the Windows app */
const buildIn = html => (/app\.js\?v=([\w.-]+)/.exec(html) || [])[1] || "";
const running = buildIn((document.querySelector('script[type="module"][src*="app.js"]') || {}).src || "");
let last = Date.now(), quietUntil = 0, busy = false;

async function siteIsNewer() {
  last = Date.now();
  const res = await fetch((phone ? phone.site : "") + "index.html", { cache: "no-store" });
  if (!res.ok) throw new Error("couldn't check");
  const live = buildIn(await res.text());
  return !!live && !!running && live !== running;
}
async function check() {
  if (busy || document.hidden || !navigator.onLine || Date.now() - last < GAP || Date.now() < quietUntil || document.getElementById("upbar")) return;
  busy = true;
  try { if (await siteIsNewer()) offerSite(); } catch (_) { /* no signal: try again next time */ }
  busy = false;
}
/* "Check for updates": always checks, always answers. */
export async function checkNow() {
  try { if (await siteIsNewer()) { offerSite(); return "A new version is ready."; } }
  catch (_) { return "Couldn't check. Look at your internet connection and try again."; }
  if (!shell.checkForUpdates) return "You're up to date.";
  const r = await shell.checkForUpdates().catch(() => ({ state: "error" }));
  if (r.state === "ready") { offerApp(); return "A new version of the Windows app is ready."; }
  if (r.state === "downloading") return "Downloading a new version of the Windows app. You'll be asked to restart when it's ready.";
  if (r.state === "error") return "Song Pool is up to date, but the Windows app couldn't check itself. Try again later.";
  return "You're up to date.";
}
function show(text, label, act) {
  const old = document.getElementById("upbar"); if (old) old.remove();
  const bar = document.createElement("div"); bar.id = "upbar"; bar.setAttribute("role", "status");
  bar.innerHTML = `<span></span>${act ? '<button type="button" class="hot"></button>' : ""}<button type="button" class="upbar-later">${act ? "Later" : "OK"}</button>`;
  bar.firstChild.textContent = text;
  if (act) { const go = bar.querySelector(".hot"); go.textContent = label; go.onclick = act; }
  bar.querySelector(".upbar-later").onclick = () => { if (act) quietUntil = Date.now() + LATER; bar.remove(); };
  document.body.append(bar);
  if (!act) setTimeout(() => bar.remove(), 6000);
}
const offerSite = () => show("A new version of Song Pool is ready.", phone ? "Update" : "Refresh", async e => { if (!phone) return location.reload(); const b = e.currentTarget; b.disabled = true; b.textContent = "Updating…"; try { await phone.update(); } catch (err) { show(err.message); } });
const offerApp = () => show("A new version of the Windows app is ready.", "Restart", () => shell.restart());

document.addEventListener("visibilitychange", check);
window.addEventListener("focus", check);
setInterval(check, GAP);
if (shell.onUpdateReady) shell.onUpdateReady(offerApp);
if (shell.onCheck) shell.onCheck(async () => { const text = await checkNow(); if (!document.getElementById("upbar")) show(text); });
