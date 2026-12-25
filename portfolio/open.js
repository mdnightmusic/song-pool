/* Opens the portfolio for the handle in the address: /portfolio/?handle or /portfolio/?handle/page. One read, no sign-in, none of the main app. */
import { firebaseConfig } from "../firebase-config.js";
const V = await import("../portfolio-view.js" + new URL(import.meta.url).search);
const where = () => { let q = location.search.slice(1).split("&")[0]; try { q = decodeURIComponent(q); } catch (_) {} const [h, s = ""] = q.replace(/^@/, "").replace(/=$/, "").toLowerCase().split("/"); return [h, s.replace(/=$/, "")]; }, [handle] = where();
const none = (title, text) => { const d = document.createElement("main"), h = document.createElement("h1"), p = document.createElement("p"); d.className = "pf-none"; h.textContent = title; p.textContent = text; d.append(h, p); document.body.replaceChildren(d); };
try {
  if (!/^[a-z0-9_.]{3,30}$/.test(handle)) throw 404;
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/portfolios/${handle}?key=${firebaseConfig.apiKey}`);
  if (!r.ok) throw r.status;
  const d = V.publicOf(JSON.parse((await r.json()).fields.data.stringValue)), address = p => "?" + handle + (p.slug ? "/" + p.slug : ""), name = d.site.name || "@" + handle;
  const meta = (k, v) => { if (!v) return; const m = document.createElement("meta"); m.name = k; m.content = v; document.head.append(m); }; meta("description", d.site.desc); if (d.site.hide) meta("robots", "noindex");
  if (d.site.icon) document.querySelector("link[rel=icon]").href = d.site.icon;
  let on = null; const show = () => { const slug = where()[1], page = d.pages.find(p => p.slug === slug) || d.pages[0]; if (page === on) return; on = page; document.title = page === d.pages[0] ? name : page.name + " · " + name; V.drawPage(document, d, { page, address, open: u => { location.href = u; } }); const at = location.hash && document.getElementById(location.hash.slice(1)); if (at) at.scrollIntoView(); };
  addEventListener("popstate", show); show();
  document.addEventListener("click", e => { const a = e.target.closest("a[data-page]"); if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; e.preventDefault(); if (a.href !== location.href) history.pushState(null, "", a.href); show(); scrollTo({ top: 0, behavior: "instant" }); });
} catch (e) { if (e === 404) none("Nothing here", "This portfolio doesn't exist, or it's been taken down."); else { console.warn(e); none("Couldn't open this portfolio", "Check your connection and try again."); } }
