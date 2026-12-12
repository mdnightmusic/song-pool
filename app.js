// SONG POOL · section 1: sign-in, approve list, projects shell, admin screen.
// Section 2 adds the tracklist inside each project.

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification,
  sendPasswordResetEmail, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection,
  query, where, onSnapshot, serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, APP_NAME } from "./firebase-config.js";

/* ---------- tiny helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const root = $("#app");
document.title = APP_NAME;

let toastTimer;
function toast(msg, bad = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "show" + (bad ? " bad" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = ""), 3800);
}

function brand() {
  const [first, ...rest] = APP_NAME.split(" ");
  return rest.length ? `${esc(first)}<span>${esc(rest.join(" "))}</span>` : esc(APP_NAME);
}

// Disable a button while an async action runs, so nothing gets double-submitted.
async function run(btn, fn) {
  const label = btn.textContent;
  btn.disabled = true;
  try { await fn(); }
  finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = label; } }
}

// Two-click confirm. Returns true on the second click.
function confirmClick(btn, label = "Sure?") {
  if (btn.dataset.arm) return true;
  btn.dataset.arm = "1";
  const old = btn.textContent;
  btn.textContent = label;
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.arm; btn.textContent = old; } }, 3000);
  return false;
}

const AUTH_MSG = {
  "auth/invalid-credential": "Wrong email or password. (If you normally use Google, use the Google button.)",
  "auth/wrong-password": "Wrong email or password.",
  "auth/user-not-found": "Wrong email or password.",
  "auth/invalid-email": "That email address doesn't look right.",
  "auth/email-already-in-use": "That email already has an account. Try signing in instead.",
  "auth/weak-password": "Password needs at least 6 characters.",
  "auth/too-many-requests": "Too many tries. Wait a few minutes and try again.",
  "auth/popup-closed-by-user": "The Google window was closed before finishing.",
  "auth/cancelled-popup-request": "The Google window was closed before finishing.",
  "auth/network-request-failed": "Network problem. Check your connection.",
  "auth/user-disabled": "This account has been disabled.",
  "auth/unauthorized-domain": "This site's address isn't added in Firebase yet (Authentication → Settings → Authorized domains)."
};
const authErr = e => AUTH_MSG[e.code] || e.message || "Something went wrong.";
const errText = e => e && e.code === "permission-denied"
  ? "Not allowed. If this looks wrong, check the Firestore rules are published."
  : (e && e.message) || String(e);

/* ---------- state ---------- */
let auth, db;
let user = null;          // Firebase user
let email = "";           // lowercased email of the signed-in user
let access = null;        // "admin" | "member" | null (not approved)
let projects = [];
let projectsLoaded = false;
let unsubProjects = null;
let routeSubs = [];       // snapshot listeners that belong to the current page
let authSeq = 0;          // guards against stale async results after a sign-out

/* ---------- boot ---------- */
if (!firebaseConfig.apiKey || String(firebaseConfig.apiKey).startsWith("PASTE")) {
  renderSetupNeeded();
} else {
  const fb = initializeApp(firebaseConfig);
  auth = getAuth(fb);
  db = getFirestore(fb);
  onAuthStateChanged(auth, onAuth);
  window.addEventListener("hashchange", route);
}

function stopAll() {
  if (unsubProjects) { unsubProjects(); unsubProjects = null; }
  clearRouteSubs();
}
function clearRouteSubs() {
  routeSubs.forEach(u => u());
  routeSubs = [];
}

async function onAuth(u) {
  const seq = ++authSeq;
  stopAll();
  user = u; access = null; email = "";
  projects = []; projectsLoaded = false;

  if (!u) return renderLogin();
  if (!u.emailVerified) return renderVerify();

  email = (u.email || "").toLowerCase();
  root.innerHTML = '<div class="boot">LOADING…</div>';
  try {
    access = await resolveAccess();
  } catch (e) {
    if (seq !== authSeq) return;
    return renderFatal(e);
  }
  if (seq !== authSeq) return;
  if (!access) return renderNoAccess(seq);
  startProjects();
  route();
}

// Is this person on the approved list? Returns "admin", "member" or null.
async function resolveAccess() {
  const ref = doc(db, "allowlist", email);
  let snap = await getDoc(ref);
  if (!snap.exists()) {
    // First-run bootstrap: the Firestore rules only allow this write for the owner email
    // written in firestore.rules. Everyone else gets "permission denied", which we ignore.
    try {
      await setDoc(ref, { email, role: "admin", addedBy: email, addedAt: serverTimestamp() });
      snap = await getDoc(ref);
    } catch (_) { /* not the owner, that's fine */ }
  }
  return snap.exists() ? snap.data().role : null;
}

function startProjects() {
  const q = query(collection(db, "projects"), where("members", "array-contains", email));
  const t = p => p.createdAt && p.createdAt.toMillis ? p.createdAt.toMillis() : Date.now();
  unsubProjects = onSnapshot(q, snap => {
    projects = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => t(b) - t(a));
    projectsLoaded = true;
    onProjects();
  }, err => {
    console.error(err);
    projectsLoaded = true;
    toast("Couldn't load projects: " + errText(err), true);
    onProjects();
  });
}

/* ---------- logged-out screens ---------- */
function renderSetupNeeded() {
  root.innerHTML = `<div class="gate"><div class="brandbig">${brand()}</div>
    <div class="card" style="margin-top:20px"><h3>Not connected to Firebase yet</h3>
    <p>Open <code>firebase-config.js</code>, paste in the config from your Firebase project, then reload this page.</p>
    <p class="note">Full steps are in <code>SETUP.md</code>.</p></div></div>`;
}

function renderLogin() {
  let signup = false;
  root.innerHTML = `<div class="gate">
    <div class="brandbig">${brand()}</div>
    <p class="sub">Private workspace · approved team only</p>
    <div class="card">
      <button id="g" class="big">Continue with Google</button>
      <div class="or">or use email</div>
      <form id="f">
        <label>Email<input id="em" type="email" required autocomplete="email"></label>
        <label>Password<input id="pw" type="password" required minlength="6" autocomplete="current-password"></label>
        <button id="go" class="big hot">Sign in</button>
      </form>
      <div class="links">
        <button type="button" class="link" id="tg">New here? Create an account</button>
        <button type="button" class="link" id="fg">Forgot password?</button>
      </div>
      <p id="msg" class="msg"></p>
    </div></div>`;

  const msg = (t, bad = true) => { const m = $("#msg"); m.textContent = t; m.className = "msg" + (bad ? " bad" : " ok"); };

  $("#g").onclick = e => run(e.currentTarget, async () => {
    const provider = new GoogleAuthProvider();
    try { await signInWithPopup(auth, provider); }
    catch (err) {
      if (err.code === "auth/popup-blocked") return signInWithRedirect(auth, provider);
      msg(authErr(err));
    }
  });

  $("#tg").onclick = () => {
    signup = !signup;
    $("#go").textContent = signup ? "Create account" : "Sign in";
    $("#tg").textContent = signup ? "Already have an account? Sign in" : "New here? Create an account";
    $("#pw").autocomplete = signup ? "new-password" : "current-password";
    msg("", false);
  };

  $("#f").onsubmit = ev => {
    ev.preventDefault();
    run($("#go"), async () => {
      const e = $("#em").value.trim(), p = $("#pw").value;
      try {
        if (signup) {
          const c = await createUserWithEmailAndPassword(auth, e, p);
          await sendEmailVerification(c.user);
        } else {
          await signInWithEmailAndPassword(auth, e, p);
        }
      } catch (err) { msg(authErr(err)); }
    });
  };

  $("#fg").onclick = async () => {
    const e = $("#em").value.trim();
    if (!e) return msg("Type your email in the box above first.");
    try {
      await sendPasswordResetEmail(auth, e);
      msg("If that email has an account, a reset link is on its way.", false);
    } catch (err) { msg(authErr(err)); }
  };
}

function renderVerify() {
  root.innerHTML = `<div class="gate"><div class="brandbig">${brand()}</div>
    <div class="card" style="margin-top:20px">
      <h3>Check your inbox</h3>
      <p>We sent a verification link to <b>${esc(user.email)}</b>. Click it, then come back and press the button below. (Check spam if it isn't there.)</p>
      <button id="ok" class="big hot">I've verified, continue</button>
      <div class="links"><button class="link" id="re">Resend email</button><button class="link" id="out">Sign out</button></div>
      <p id="msg" class="msg"></p>
    </div></div>`;
  const msg = (t, bad = true) => { const m = $("#msg"); m.textContent = t; m.className = "msg" + (bad ? " bad" : " ok"); };

  $("#ok").onclick = e => run(e.currentTarget, async () => {
    await user.reload();
    if (!user.emailVerified) return msg("Not verified yet. Click the link in the email first.");
    await user.getIdToken(true); // refresh so the "email verified" flag reaches the database rules
    await onAuth(user);
  });
  $("#re").onclick = async () => {
    try { await sendEmailVerification(user); msg("Sent again.", false); }
    catch (err) { msg(authErr(err)); }
  };
  $("#out").onclick = () => signOut(auth);
}

async function renderNoAccess(seq) {
  let requested = false;
  try { requested = (await getDoc(doc(db, "access_requests", email))).exists(); } catch (_) {}
  if (seq !== authSeq) return;
  root.innerHTML = `<div class="gate"><div class="brandbig">${brand()}</div>
    <div class="card" style="margin-top:20px">
      <h3>You're not on the list yet</h3>
      <p>You're signed in as <b>${esc(email)}</b>, but this workspace is invite-only.</p>
      ${requested
        ? '<p class="msg ok">Request sent. Once an admin approves you, press Refresh.</p>'
        : '<button id="rq" class="big hot">Request access</button><p id="msg" class="msg"></p>'}
      <div class="links"><button class="link" id="rf">Refresh</button><button class="link" id="out">Sign out / use another account</button></div>
    </div></div>`;
  const rq = $("#rq");
  if (rq) rq.onclick = e => run(e.currentTarget, async () => {
    try {
      await setDoc(doc(db, "access_requests", email), {
        email, name: (user.displayName || "").slice(0, 100), requestedAt: serverTimestamp()
      });
      renderNoAccess(authSeq);
    } catch (err) { const m = $("#msg"); m.textContent = errText(err); m.className = "msg bad"; }
  });
  $("#rf").onclick = () => onAuth(auth.currentUser);
  $("#out").onclick = () => signOut(auth);
}

function renderFatal(e) {
  console.error(e);
  root.innerHTML = `<div class="gate"><div class="brandbig">${brand()}</div>
    <div class="card" style="margin-top:20px"><h3>Couldn't load</h3>
    <p class="msg bad">${esc(errText(e))}</p>
    <p class="note">Usual causes: Firestore database not created yet, or the rules from <code>firestore.rules</code> haven't been published.</p>
    <div class="links"><button class="link" id="rf">Try again</button><button class="link" id="out">Sign out</button></div></div></div>`;
  $("#rf").onclick = () => onAuth(auth.currentUser);
  $("#out").onclick = () => signOut(auth);
}

/* ---------- signed-in layout + routing ---------- */
function renderLayout() {
  root.innerHTML = `<div class="wrap">
    <header class="top">
      <a class="brand" href="#/">${brand()}</a>
      <nav>
        <a href="#/" data-nav="home">Projects</a>
        ${access === "admin" ? '<a href="#/admin" data-nav="admin">Admin</a>' : ""}
      </nav>
      <div class="who"><span>${esc(email)}</span><button id="out" class="small">Sign out</button></div>
    </header>
    <main id="view"></main>
  </div>`;
  $("#out").onclick = () => signOut(auth);
}

const parts = () => location.hash.replace(/^#/, "").split("/").filter(Boolean);

function route() {
  if (!user || !access) return;
  if (!$("#view")) renderLayout();
  clearRouteSubs();
  const p = parts();
  document.querySelectorAll("nav a").forEach(a => a.classList.toggle("on", a.dataset.nav === (p[0] === "admin" ? "admin" : "home")));
  if (p[0] === "p" && p[1]) return renderProject(p[1]);
  if (p[0] === "admin") {
    if (access !== "admin") { location.hash = "#/"; return; }
    return renderAdmin();
  }
  renderHome();
}

// Called whenever the project list changes (without re-rendering forms the person might be typing in).
function onProjects() {
  if (!user || !access || !$("#view")) return;
  const p = parts();
  if (p[0] === "p" && p[1]) renderProject(p[1]);
  else if (p[0] !== "admin") paintProjectList();
}

const roleOf = p => p.owner === email ? "owner" : (p.editors || []).includes(email) ? "editor" : "viewer";

/* ---------- home: project list ---------- */
function renderHome() {
  $("#view").innerHTML = `
    <h2>Your projects</h2>
    <p class="sub">Albums, EPs, singles. Each one has its own team.</p>
    <form id="np" class="inline">
      <input id="pname" maxlength="80" placeholder="New project name (e.g. PEREGRINE)" required>
      <button class="hot">+ Create project</button>
    </form>
    <div id="plist"></div>`;
  $("#np").onsubmit = ev => {
    ev.preventDefault();
    const btn = $("#np button");
    run(btn, async () => {
      const name = $("#pname").value.trim();
      if (!name) return;
      try {
        const ref = await addDoc(collection(db, "projects"), {
          name, owner: email, members: [email], editors: [email], createdAt: serverTimestamp()
        });
        location.hash = "#/p/" + ref.id;
      } catch (err) { toast(errText(err), true); }
    });
  };
  paintProjectList();
}

function paintProjectList() {
  const el = $("#plist");
  if (!el) return;
  if (!projectsLoaded) { el.innerHTML = '<div class="empty">Loading…</div>'; return; }
  if (!projects.length) { el.innerHTML = '<div class="empty">No projects yet. Create your first one above.</div>'; return; }
  el.innerHTML = `<div class="grid">${projects.map(p => {
    const r = roleOf(p), n = (p.members || []).length;
    return `<a class="pcard" href="#/p/${esc(p.id)}">
      <div class="pn">${esc(p.name)}</div>
      <div class="pm"><span class="badge ${r}">${r}</span> &nbsp;${n} member${n === 1 ? "" : "s"}</div>
    </a>`;
  }).join("")}</div>`;
}

/* ---------- project page (tracklist arrives in section 2) ---------- */
function renderProject(id) {
  const view = $("#view");
  if (!projectsLoaded) { view.innerHTML = '<div class="empty">Loading…</div>'; return; }
  const p = projects.find(x => x.id === id);
  if (!p) {
    view.innerHTML = `<a class="back" href="#/">← All projects</a>
      <div class="empty">Project not found, or you're not a member of it.</div>`;
    return;
  }
  const r = roleOf(p);
  const members = (p.members || []).map(m => {
    const mr = m === p.owner ? "owner" : (p.editors || []).includes(m) ? "editor" : "viewer";
    return `<div class="row"><div class="grow">${esc(m)}</div><span class="badge ${mr}">${mr}</span></div>`;
  }).join("");
  view.innerHTML = `
    <a class="back" href="#/">← All projects</a>
    <div class="phead"><h2>${esc(p.name)}</h2><span class="badge ${r}">${r}</span></div>
    <div class="grid2">
      <div class="card"><h3>Tracklist</h3>
        <div class="soon">Section 2: the song pool, splits and Keep / Maybe / Cut picker, shared live with everyone on this project.</div></div>
      <div class="card"><h3>Team</h3>${members}
        <div class="soon" style="margin-top:12px">Section 3: invite people and set who can edit.</div></div>
    </div>
    ${r === "owner" ? '<div class="dz"><button id="del" class="danger">Delete project</button></div>' : ""}`;
  const del = $("#del");
  if (del) del.onclick = async () => {
    if (!confirmClick(del, "Really delete? No undo")) return;
    // Note for section 2: songs will live in a subcollection, so deleting will also need to clear those.
    try { await deleteDoc(doc(db, "projects", p.id)); location.hash = "#/"; toast("Project deleted."); }
    catch (err) { toast(errText(err), true); }
  };
}

/* ---------- admin: approve list ---------- */
function renderAdmin() {
  $("#view").innerHTML = `
    <h2>Admin</h2>
    <p class="sub">Who is allowed in</p>
    <div class="grid2">
      <div class="card"><h3>Access requests <small id="rc"></small></h3><div id="reqs"><div class="empty">Loading…</div></div></div>
      <div class="card"><h3>Approved people</h3>
        <form id="addf" class="inline" style="margin-top:0">
          <input id="aem" type="email" placeholder="email to approve" required>
          <button class="hot">Approve</button>
        </form>
        <div id="allow"><div class="empty">Loading…</div></div>
      </div>
    </div>
    <p class="note">Only people on this list can see anything. Removing someone doesn't delete their projects, it just locks them out. Your own account can't be removed or demoted.</p>`;

  const reqEl = $("#reqs"), allowEl = $("#allow");
  let allowed = [];

  const approve = async em => {
    const b = writeBatch(db);
    if (!allowed.some(a => a.email === em)) {
      b.set(doc(db, "allowlist", em), { email: em, role: "member", addedBy: email, addedAt: serverTimestamp() });
    }
    b.delete(doc(db, "access_requests", em));
    await b.commit();
  };

  routeSubs.push(onSnapshot(collection(db, "access_requests"), snap => {
    const items = snap.docs.map(d => d.data()).sort((a, b) => a.email.localeCompare(b.email));
    $("#rc").textContent = items.length ? `(${items.length})` : "";
    reqEl.innerHTML = items.length ? items.map(r => `<div class="row">
        <div class="grow"><b>${esc(r.email)}</b>${r.name ? `<small>${esc(r.name)}</small>` : ""}</div>
        <button class="small ok" data-act="approve" data-email="${esc(r.email)}">Approve</button>
        <button class="small" data-act="dismiss" data-email="${esc(r.email)}">Dismiss</button></div>`).join("")
      : '<div class="empty">No one waiting.</div>';
  }, e => { reqEl.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; }));

  routeSubs.push(onSnapshot(collection(db, "allowlist"), snap => {
    allowed = snap.docs.map(d => d.data()).sort((a, b) => a.email.localeCompare(b.email));
    allowEl.innerHTML = allowed.map(a => {
      const self = a.email === email;
      return `<div class="row">
        <div class="grow"><b>${esc(a.email)}</b>${a.addedBy && a.addedBy !== a.email ? `<small>added by ${esc(a.addedBy)}</small>` : ""}</div>
        <span class="badge ${a.role}">${esc(a.role)}</span>
        ${self ? "" : `<button class="small" data-act="role" data-email="${esc(a.email)}" data-role="${a.role === "admin" ? "member" : "admin"}">${a.role === "admin" ? "Make member" : "Make admin"}</button>
        <button class="small" data-act="remove" data-email="${esc(a.email)}">Remove</button>`}
      </div>`;
    }).join("") || '<div class="empty">Nobody yet.</div>';
  }, e => { allowEl.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; }));

  reqEl.onclick = async ev => {
    const b = ev.target.closest("button[data-act]");
    if (!b) return;
    const em = b.dataset.email;
    try {
      if (b.dataset.act === "approve") { await approve(em); toast(`${em} approved.`); }
      else await deleteDoc(doc(db, "access_requests", em));
    } catch (err) { toast(errText(err), true); }
  };

  allowEl.onclick = async ev => {
    const b = ev.target.closest("button[data-act]");
    if (!b) return;
    const em = b.dataset.email;
    try {
      if (b.dataset.act === "role") await updateDoc(doc(db, "allowlist", em), { role: b.dataset.role });
      else if (b.dataset.act === "remove") {
        if (!confirmClick(b)) return;
        await deleteDoc(doc(db, "allowlist", em));
        toast(`${em} removed.`);
      }
    } catch (err) { toast(errText(err), true); }
  };

  $("#addf").onsubmit = async ev => {
    ev.preventDefault();
    const em = $("#aem").value.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(em)) return toast("That email doesn't look right.", true);
    if (allowed.some(a => a.email === em)) return toast("Already approved.");
    try { await approve(em); $("#aem").value = ""; toast(`${em} approved.`); }
    catch (err) { toast(errText(err), true); }
  };
}
