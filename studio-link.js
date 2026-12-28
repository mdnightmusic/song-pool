/* Connecting Studio, for its Market, Game Mode and working together. You say yes here, and only then is Studio signed in as you, straight from this page. It's the whole account, not a smaller key, so the page says so:
   to the window that asked, or to the app on this same computer. Nothing passes through a server, and your password never leaves here. */
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname), STUDIO = LOCAL ? "http://localhost:5181" : "https://studio.mdnightmusic.workers.dev", LINK = /^#\/studio-link\/(\d{4,5})\/([0-9a-f]{48})$/;
let way = null;
/* read once, and then out of the address bar */
export function from() { const m = LINK.exec(location.hash); if (m && +m[1] >= 1024 && +m[1] <= 65535) { way = { port: +m[1], code: m[2] }; history.replaceState(null, "", location.pathname + "#/studio-link"); } else if (!way && window.opener) way = { opener: window.opener }; return way; }
/* x: { esc, name, handle, id, face, key, refresh(), on } */
export function open(view, x) {
  const w = from(), can = x.on && w; view.innerHTML = `<div class="fs sl"><h1>Connect Studio</h1>${can ? `<div class="sl-who">${x.face}<div><b>${x.esc(x.name)}</b><small>${x.esc(x.handle)}</small></div></div><p class="sub">This signs Studio in as you, so only do it on a computer that's yours. Studio uses it to open the Market, to work on songs with your friends, and to save your Game Mode level and badges and show them on your profile.</p><div class="sl-do"><button type="button" class="hot" id="slYes">Connect</button><button type="button" id="slNo">Not now</button></div>` : `<p class="sub">${x.on ? "Start this from Studio: open the Market there and press Connect Song Pool." : "Game Mode isn't open to everybody yet."}</p>`}</div>`;
  if (!can) return () => {}; const say = t => { view.querySelector(".sl").innerHTML = `<h1>${t}</h1>`; };
  view.querySelector("#slNo").onclick = () => { way = null; if (w.opener) window.close(); say("Nothing was connected"); };
  view.querySelector("#slYes").onclick = () => { const d = { id: x.id, name: x.name, handle: x.handle.replace(/^@/, ""), refresh: x.refresh(), key: x.key }; way = null; if (!d.refresh) return say("Sign in again, then try once more");
    if (w.opener) { try { w.opener.postMessage({ songpool: 1, t: "account", ...d }, STUDIO); say("Studio is connected"); } catch (_) { say("Studio's window has gone. Start again from there"); } return; }
    const ref = document.createElement("meta"); ref.name = "referrer"; ref.content = "origin"; document.head.append(ref); const f = document.createElement("form"); f.method = "POST"; f.action = `http://127.0.0.1:${w.port}/signin`; f.hidden = true; for (const [k, v] of Object.entries({ code: w.code, ...d })) { const i = document.createElement("input"); i.type = "hidden"; i.name = k; i.value = v; f.append(i); } document.body.append(f); f.submit(); f.remove(); };
  return () => {};
}
