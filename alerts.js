// Alerts: the bell, what's in it, and sending them to other people.
// The database rules have the last word. They drop an alert if the person turned that
// kind off, muted the sender or blocked them, so nothing here has to check first.
import {
  collection, doc, getDocs, setDoc, deleteDoc, onSnapshot, query, where, orderBy, limit, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const SAYS = {
  posts: n => n.postKind === "song" ? "posted a song" : n.postKind === "project" ? "shared a project" : "posted",
  likes: () => "liked your post",
  comments: n => n.postKind === "feedback" ? "left feedback on your song" : n.postKind === "note" ? "commented on your note" : "commented on your post",
  mentions: () => "mentioned you",
  reshares: () => "reshared your post",
  follows: () => "started following you",
  friends: n => n.postKind === "room" ? "wants to play with you in Studio" : n.postKind === "daw" ? "asked you into a song in Studio" : n.postKind === "accepted" ? "accepted your friend request" : "wants to be friends",
  projects: n => n.postKind === "invite" ? "invited you to a project" : n.postKind === "accepted" ? "joined your project" : n.postKind === "split" ? "asked you to agree to your share of a song" : n.postKind === "agreed" ? "agreed to their share of a song" : "added you to a project"
};
const ICON = { posts: "edit", likes: "heart", comments: "comment", mentions: "at", reshares: "reshare", follows: "user", friends: "people", projects: "disc" };

/* Several likes on one post are one line, not five. Newest first, as they arrive. */
export function grouped(list) {
  const out = [], likes = new Map();
  for (const n of list) {
    const had = n.type === "likes" && n.postId && likes.get(n.postId);
    if (had) { if (!had.from.includes(n.fromEmail)) had.from.push(n.fromEmail); had.unread = had.unread || n.unread; continue; }
    const g = { n, from: [n.fromEmail], unread: n.unread }; out.push(g);
    if (n.type === "likes" && n.postId) likes.set(n.postId, g);
  }
  return out;
}
/* The @names in a text. An email address or a link with an @ in it doesn't count. */
export function handlesIn(text) {
  const found = [...String(text || "").matchAll(/(^|[^\w.@/])@([a-z0-9_.]{3,30})/gi)].map(m => m[2].toLowerCase().replace(/\.+$/, ""));
  return [...new Set(found)].slice(0, 10);
}

/* app: what this file needs from app.js. See where it's called there. */
export function setup(app) {
  const inbox = em => collection(app.db, "users", em, "notifications");

  /* ---- sending ---- */
  /* One like, follow or comment always has the same id: doing it twice can't alert twice, and undoing it takes the alert back. */
  const idOf = (type, about, from = app.me) => [type, about.key || about.postId || "", from].join("_");
  async function send(to, type, about = {}) {
    if (!to || to === app.me) return;
    const cut = (v, n) => String(v || "").slice(0, n);
    try {
      await setDoc(doc(inbox(to), idOf(type, about)), {
        type, fromEmail: app.me, fromName: cut(app.name, 100), postId: cut(about.postId, 100), postKind: cut(about.postKind, 20),
        postTitle: cut(about.postTitle, 200), link: cut(about.link, 200), read: false, createdAt: serverTimestamp()
      });
    } catch (_) { /* they don't want it, or already have it */ }
  }
  async function drop(to, type, about = {}) {
    if (!to || to === app.me) return;
    try { await deleteDoc(doc(inbox(to), idOf(type, about))); } catch (_) {}
  }
  /* I've dealt with something they sent me, like answering a friend request. */
  const done = async (from, type, about) => { try { await deleteDoc(doc(inbox(app.me), idOf(type, about, from))); } catch (_) {} };
  /* Asking again (a second friend request, a second invite) replaces the first alert. */
  const again = async (to, type, about) => { await drop(to, type, about); await send(to, type, about); };
  async function mention(text, about, skip = []) {
    for (const h of handlesIn(text)) {
      const em = await app.ownerOf(h).catch(() => null);
      if (em && !skip.includes(em)) await send(em, "mentions", about);
    }
  }
  async function followers(about) {
    const snap = await getDocs(collection(app.db, "users", app.me, "followers")).catch(() => null);
    if (snap) await Promise.all(snap.docs.map(d => send(d.id, "posts", about)));
  }

  /* ---- the number on the bell ---- */
  let unread = [];
  function paintBadge() {
    const el = app.$("#bellCount"), n = unread.filter(x => !app.hidden(x.fromEmail)).length; if (!el) return;
    el.style.display = n ? "" : "none"; el.textContent = n > 99 ? "99+" : n;
    app.$("#bellBtn").classList.toggle("has-unread", n > 0);
  }
  const watch = () => onSnapshot(query(inbox(app.me), where("read", "==", false), limit(100)), snap => { unread = snap.docs.map(d => d.data()); paintBadge(); }, () => {});
  async function markRead() {
    for (;;) {
      const snap = await getDocs(query(inbox(app.me), where("read", "==", false), limit(400)));
      if (!snap.size) return;
      const b = writeBatch(app.db); snap.docs.forEach(d => b.update(d.ref, { read: true })); await b.commit();
    }
  }

  /* ---- the list ---- */
  let close = null;
  function toggle(btn) {
    if (close) return close();
    const box = document.createElement("div"), at = btn.getBoundingClientRect(), fresh = new Set(); let marking = false;
    box.className = "notifpanel"; box.tabIndex = -1; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Notifications");
    box.style.top = `${Math.round(at.bottom + 8)}px`; /* under the bell, but always on the screen */
    box.style.right = `${Math.max(12, Math.round(Math.min(innerWidth - at.right, innerWidth - 12 - Math.min(390, innerWidth - 24))))}px`;
    box.innerHTML = `<div class="notif-head"><b>Notifications</b><button type="button" class="iconbtn" aria-label="Notification settings" title="Notification settings">${app.ico("sliders")}</button></div><div class="notif-list"><div class="empty">Loading…</div></div>`;
    document.body.append(box); btn.setAttribute("aria-expanded", "true"); box.focus({ preventScroll: true });
    const list = box.querySelector(".notif-list");
    const stop = onSnapshot(query(inbox(app.me), orderBy("createdAt", "desc"), limit(50)), async snap => {
      const all = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(n => !app.hidden(n.fromEmail));
      all.forEach(n => { if (!n.read) fresh.add(n.id); n.unread = fresh.has(n.id); }); /* stays highlighted until the list closes */
      const groups = grouped(all), people = await app.people(groups.map(g => g.n.fromEmail));
      if (!box.isConnected) return;
      app.repaint(list, groups.map(g => row(g, people)).join("") || '<div class="empty">Nothing yet. Likes, comments, followers and posts from people you follow show up here.</div>');
      list.querySelectorAll(".notifrow").forEach((b, i) => { b.onclick = () => { if (close) close(); open(groups[i].n); }; });
      if (!marking && all.some(n => !n.read)) { marking = true; await markRead().catch(() => {}); marking = false; }
    }, e => { list.innerHTML = `<p class="msg bad">${app.esc(app.errText(e))}</p>`; });
    const outside = e => { if (!box.contains(e.target) && !btn.contains(e.target)) close(); }, key = e => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", outside); document.addEventListener("keydown", key);
    close = () => { close = null; stop(); box.remove(); btn.setAttribute("aria-expanded", "false"); document.removeEventListener("mousedown", outside); document.removeEventListener("keydown", key); };
    box.querySelector(".notif-head button").onclick = () => { close(); app.settings(); };
  }
  function row({ n, from, unread: isNew }, people) {
    const pr = people[n.fromEmail] || {}, name = pr.displayName || n.fromName || "Someone";
    const others = from.length - 1, title = n.postTitle ? `<span>“${app.esc(n.postTitle)}”</span>` : "";
    return `<button type="button" class="notifrow${isNew ? " unread" : ""}" data-key="${app.esc(n.id)}"><span class="notif-who">${app.avatar(pr, name, "md")}<span class="notif-ic">${app.ico(ICON[n.type] || "bell", n.type === "likes")}</span></span>
      <span class="grow"><span class="notif-line"><b>${app.esc(name)}</b>${others ? ` and ${others} other${others === 1 ? "" : "s"}` : ""} ${app.esc((SAYS[n.type] || (() => "did something"))(n))}</span><small>${title}<time>${app.esc(app.when(n.createdAt))}</time></small></span></button>`;
  }
  /* An alert opens what it's about. */
  async function open(n) {
    const link = String(n.link || "");
    /* only the room's letters are used, never a link they sent */ if (n.type === "friends" && (n.postKind === "room" || n.postKind === "daw")) { if (/^[A-Z]{5}$/.test(n.postTitle || "")) window.open(`https://studio.mdnightmusic.workers.dev/?${n.postKind === "daw" ? "song" : "room"}=${n.postTitle}`, "_blank", "noopener"); return; }
    if (n.type === "friends") return app.go(n.postKind === "accepted" ? app.profile(n.fromEmail) : "#/friends");
    if (!n.postId) return app.go(n.type !== "follows" && link.startsWith("#/") ? link : app.profile(n.fromEmail));
    if (await app.openPost(n.postId)) return;
    if (n.type === "reshares" && link.startsWith("#/post/")) return app.go(link); /* they undid the reshare: show your post */
    app.toast("That post was deleted.");
  }
  return { send, drop, done, again, mention, followers, watch, paintBadge, toggle, close: () => { if (close) close(); } };
}
