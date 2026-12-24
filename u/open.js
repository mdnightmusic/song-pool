/* Opens the page for the handle in the address: /u/?handle. One read, no sign-in, none of the main app. */
import { firebaseConfig } from "../firebase-config.js";
const { drawPage, fontHref } = await import("../page-view.js" + new URL(import.meta.url).search);
const box = document.getElementById("page"), handle = decodeURIComponent(location.search.slice(1).split("&")[0]).replace(/^@|=$/g, "").toLowerCase();
const none = (title, text) => { const d = document.createElement("main"), h = document.createElement("h1"), p = document.createElement("p"); d.className = "pg pg-none"; h.textContent = title; p.textContent = text; d.append(h, p); box.replaceChildren(d); };
try {
  if (!/^[a-z0-9_.]{3,30}$/.test(handle)) throw 404;
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/pages/${handle}?key=${firebaseConfig.apiKey}`);
  if (!r.ok) throw r.status;
  const p = drawPage(box, JSON.parse((await r.json()).fields.data.stringValue)); document.title = p.name || "@" + handle;
  const f = fontHref(p.font); if (f) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = f; document.head.append(l); }
} catch (e) { if (e === 404) none("Nothing here", "This page doesn't exist, or it's been taken down."); else none("Couldn't open this page", "Check your connection and try again."); }
