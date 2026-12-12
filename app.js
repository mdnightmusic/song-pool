// SONG POOL · sign-in, allowlist, projects, live PEREGRINE-style tracklist with owner approvals,
// team invites, People (search + friends), Messages (DMs + send projects), Notes + comments.

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification,
  sendPasswordResetEmail, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection,
  query, where, orderBy, limit, onSnapshot, serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, APP_NAME } from "./firebase-config.js";

/* ---------- helpers ---------- */
const $ = (sel, rootEl = document) => rootEl.querySelector(sel);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const root = $("#app");
document.title = APP_NAME;
const AVG = 159; // 2:39 avg track, for length estimates (from original tracker)
const STATUSES = ['Not made','Being made','Not uploaded','Demo: needs mix/master','Mixed','Mastered'];

let toastTimer;
function toast(msg, bad = false) {
  const t = $("#toast"); t.textContent = msg; t.className = "show" + (bad ? " bad" : "");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = ""), 4200);
}
function brand() {
  const [first, ...rest] = APP_NAME.split(" ");
  return rest.length ? `${esc(first)}<span>${esc(rest.join(" "))}</span>` : esc(APP_NAME);
}
async function run(btn, fn) {
  const label = btn.textContent; btn.disabled = true;
  try { await fn(); } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = label; } }
}
function confirmClick(btn, label = "Sure?") {
  if (btn.dataset.arm) return true;
  btn.dataset.arm = "1"; const old = btn.textContent; btn.textContent = label;
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.arm; btn.textContent = old; } }, 3000);
  return false;
}
const AUTH_MSG = {
  "auth/invalid-credential": "Wrong email or password. (If you normally use Google, use the Google button.)",
  "auth/wrong-password": "Wrong email or password.", "auth/user-not-found": "Wrong email or password.",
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
  ? "Not allowed. Publish the firestore.rules file from this download in Firebase (Firestore → Rules → Publish), then try again."
  : (e && e.message) || String(e);
const secs = v => { v = String(v || "").trim(); if (!v) return null; const m = v.match(/^(\d+):(\d{1,2})$/); if (m) return +m[1]*60 + +m[2]; const n = parseFloat(v); return isNaN(n) ? null : Math.round(n*60); };
const fmt = s => { s = Math.round(s); return Math.floor(s/60) + ":" + String(s%60).padStart(2,"0"); };
const initials = s => String(s || "?").trim().split(/\s+/).map(w => w[0]).join("").slice(0,2).toUpperCase();
const tsOf = d => d && d.createdAt && d.createdAt.toMillis ? d.createdAt.toMillis() : (d && d._t) || 0;

function splitsFor(r) {
  const out = {}; const feat = String(r.f || "").trim();
  out['mdnight'] = feat ? 25 : 50; if (feat) out[feat] = 25;
  const prods = String(r.p || "").split(/\s+x\s+/i).map(x => x.trim()).filter(x => x && x.toUpperCase() !== 'TBC');
  if (prods.length) prods.forEach(p => out[p] = (out[p] || 0) + 50/prods.length); else out['Producer TBC'] = 50;
  return out;
}
const PEREGRINE_SEED = [
  {t:'INTRO',p:'SlayingIbis',f:'',bpm:'',k:'',len:'',s:'Being made',pick:'Keep'},
  {t:"DON'T CRASH",p:'Chrismarek x SlayingIbis',f:'',bpm:'145',k:'G min',len:'',s:'Demo: needs mix/master',pick:'Maybe'},
  {t:'HONESTLY',p:'SlayingIbis',f:'',bpm:'',k:'',len:'',s:'Demo: needs mix/master',pick:'Maybe'},
  {t:'IF U WANT',p:'SlayingIbis',f:'',bpm:'150',k:'F# min',len:'',s:'Demo: needs mix/master',pick:'Maybe'},
  {t:'ANOTHERONE',p:'Chrismarek x SlayingIbis',f:'',bpm:'155',k:'G min',len:'',s:'Demo: needs mix/master',pick:'Maybe'},
  {t:'CONNECTION',p:'SlayingIbis',f:'',bpm:'154',k:'C major',len:'',s:'Demo: needs mix/master',pick:'Maybe'},
  {t:'DUCK',p:'Chrismarek x SlayingIbis',f:'',bpm:'159',k:'Db min',len:'',s:'Demo: needs mix/master',pick:'Maybe'},
  {t:'LONG TIME',p:'SlayingIbis',f:'',bpm:'150',k:'F min',len:'',s:'Demo: needs mix/master',pick:'Maybe'},
  {t:'OUTTA CONTROL !',p:'Chrismarek x SlayingIbis',f:'',bpm:'153',k:'Db min',len:'',s:'Demo: needs mix/master',pick:'Maybe'},
  {t:"I DON'T UNDERSTAND",p:'Henny',f:'',bpm:'',k:'',len:'',s:'Demo: needs mix/master',pick:'Maybe'},
  {t:'OFF THE METER',p:'Henny',f:'',bpm:'',k:'',len:'',s:'Not uploaded',pick:'Maybe'},
  {t:'NEW SONG (VANNI*)',p:'TBC',f:'Vanni*',bpm:'',k:'',len:'',s:'Not made',pick:'Keep'}
];
const PEREGRINE_CHECKLIST = [
  'Intro: SlayingIbis is making it','Upload OFF THE METER (other untitled account)',
  'Vanni* track: new song, or OFF THE METER as the backup','Phi11a: maybe, still to decide',
  'Make the rest of the pool (about 10 more songs)','Cut down to 10–12, then sign split sheets',
  'Final mix & master in the studio in Australia (bringing laptop + setup)',
  'After signing: DistroKid splits + APRA AMCOS registration'
];

/* ---------- state ---------- */
let auth, db;
let user = null, email = "", access = null;
let projects = [], projectsLoaded = false, unsubProjects = null;
let routeSubs = [], authSeq = 0;
let myName = "";
let navUnsub = [];

if (!firebaseConfig.apiKey || String(firebaseConfig.apiKey).startsWith("PASTE")) {
  renderSetupNeeded();
} else {
  const fb = initializeApp(firebaseConfig);
  auth = getAuth(fb); db = getFirestore(fb);
  onAuthStateChanged(auth, onAuth);
  window.addEventListener("hashchange", route);
}
function stopAll() { if (unsubProjects) { unsubProjects(); unsubProjects = null; } navUnsub.forEach(u => u()); navUnsub = []; clearRouteSubs(); }
function clearRouteSubs() { routeSubs.forEach(u => u()); routeSubs = []; }

async function onAuth(u) {
  const seq = ++authSeq; stopAll();
  user = u; access = null; email = ""; myName = "";
  projects = []; projectsLoaded = false;
  if (!u) return renderLogin();
  if (!u.emailVerified) return renderVerify();
  email = (u.email || "").toLowerCase();
  root.innerHTML = '<div class="boot">LOADING…</div>';
  try { access = await resolveAccess(); } catch (e) { if (seq !== authSeq) return; return renderFatal(e); }
  if (seq !== authSeq) return;
  if (!access) return renderNoAccess(seq);
  await ensureProfile();
  startProjects(); route();
}
async function resolveAccess() {
  const ref = doc(db, "allowlist", email);
  let snap = await getDoc(ref);
  if (!snap.exists()) {
    try { await setDoc(ref, { email, role: "admin", addedBy: email, addedAt: serverTimestamp() }); snap = await getDoc(ref); } catch (_) {}
  }
  return snap.exists() ? snap.data().role : null;
}
async function ensureProfile() {
  try {
    const ref = doc(db, "users", email);
    const snap = await getDoc(ref);
    const data = { email, displayName: (snap.exists() && snap.data().displayName) || user.displayName || email.split("@")[0], updatedAt: serverTimestamp() };
    await setDoc(ref, data, { merge: true });
    myName = data.displayName;
  } catch (_) { myName = user.displayName || email; }
}
function displayLabel(em, profiles = {}) {
  const pr = profiles[em]; return (pr && pr.displayName) || (em === email ? myName : "") || em;
}
// Second line under a name: the email ONLY when it adds info (i.e. the
// label isn't already the email). Stops "name@email.com / name@email.com".
function subLabel(em, profiles = {}) {
  const label = displayLabel(em, profiles);
  return label !== em ? em : "";
}
function startProjects() {
  const q = query(collection(db, "projects"), where("members", "array-contains", email));
  unsubProjects = onSnapshot(q, snap => {
    const prev = pj.id ? projects.find(x => x.id === pj.id) : null;
    projects = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => tsOf(b) - tsOf(a));
    projectsLoaded = true;
    // If YOUR role on the open project was just promoted/demoted by the owner,
    // repaint the whole page so editable fields appear/disappear immediately.
    const now = pj.id ? projects.find(x => x.id === pj.id) : null;
    onProjects(prev && now && roleOf(prev) !== roleOf(now) ? "full" : "light");
  }, err => { console.error(err); projectsLoaded = true; toast("Couldn't load projects: " + errText(err), true); onProjects(); });
}

/* ---------- logged-out screens (unchanged behaviour) ---------- */
function renderSetupNeeded() {
  root.innerHTML = `<div class="gate"><div class="brandbig">${brand()}</div>
    <div class="card" style="margin-top:20px"><h3>Not connected to Firebase yet</h3>
    <p>Open <code>firebase-config.js</code>, paste in the config from your Firebase project, then reload this page.</p>
    <p class="note">Full steps are in <code>SETUP.md</code>.</p></div></div>`;
}
function renderLogin() {
  let signup = false;
  root.innerHTML = `<div class="gate"><div class="brandbig">${brand()}</div>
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
      </div><p id="msg" class="msg"></p>
    </div></div>`;
  const msg = (t, bad = true) => { const m = $("#msg"); m.textContent = t; m.className = "msg" + (bad ? " bad" : " ok"); };
  $("#g").onclick = e => run(e.currentTarget, async () => {
    const provider = new GoogleAuthProvider();
    try { await signInWithPopup(auth, provider); }
    catch (err) { if (err.code === "auth/popup-blocked") return signInWithRedirect(auth, provider); msg(authErr(err)); }
  });
  $("#tg").onclick = () => {
    signup = !signup;
    $("#go").textContent = signup ? "Create account" : "Sign in";
    $("#tg").textContent = signup ? "Already have an account? Sign in" : "New here? Create an account";
    $("#pw").autocomplete = signup ? "new-password" : "current-password"; msg("", false);
  };
  $("#f").onsubmit = ev => { ev.preventDefault(); run($("#go"), async () => {
    try {
      if (signup) { const c = await createUserWithEmailAndPassword(auth, $("#em").value.trim(), $("#pw").value); await sendEmailVerification(c.user); }
      else await signInWithEmailAndPassword(auth, $("#em").value.trim(), $("#pw").value);
    } catch (err) { msg(authErr(err)); }
  }); };
  $("#fg").onclick = async () => {
    const e = $("#em").value.trim(); if (!e) return msg("Type your email in the box above first.");
    try { await sendPasswordResetEmail(auth, e); msg("If that email has an account, a reset link is on its way.", false); } catch (err) { msg(authErr(err)); }
  };
}
function renderVerify() {
  root.innerHTML = `<div class="gate"><div class="brandbig">${brand()}</div><div class="card" style="margin-top:20px">
    <h3>Check your inbox</h3>
    <p>We sent a verification link to <b>${esc(user.email)}</b>. Click it, then come back and press the button below. (Check spam if it isn't there.)</p>
    <button id="ok" class="big hot">I've verified, continue</button>
    <div class="links"><button class="link" id="re">Resend email</button><button class="link" id="out">Sign out</button></div>
    <p id="msg" class="msg"></p></div></div>`;
  const msg = (t, bad = true) => { const m = $("#msg"); m.textContent = t; m.className = "msg" + (bad ? " bad" : " ok"); };
  $("#ok").onclick = e => run(e.currentTarget, async () => {
    await user.reload(); if (!user.emailVerified) return msg("Not verified yet. Click the link in the email first.");
    await user.getIdToken(true); await onAuth(user);
  });
  $("#re").onclick = async () => { try { await sendEmailVerification(user); msg("Sent again.", false); } catch (err) { msg(authErr(err)); } };
  $("#out").onclick = () => signOut(auth);
}
async function renderNoAccess(seq) {
  let requested = false;
  try { requested = (await getDoc(doc(db, "access_requests", email))).exists(); } catch (_) {}
  if (seq !== authSeq) return;
  root.innerHTML = `<div class="gate"><div class="brandbig">${brand()}</div><div class="card" style="margin-top:20px">
    <h3>You're not on the list yet</h3><p>You're signed in as <b>${esc(email)}</b>, but this workspace is invite-only.</p>
    ${requested ? '<p class="msg ok">Request sent. Once an admin approves you, press Refresh.</p>' : '<button id="rq" class="big hot">Request access</button><p id="msg" class="msg"></p>'}
    <div class="links"><button class="link" id="rf">Refresh</button><button class="link" id="out">Sign out / use another account</button></div></div></div>`;
  const rq = $("#rq");
  if (rq) rq.onclick = e => run(e.currentTarget, async () => {
    try { await setDoc(doc(db, "access_requests", email), { email, name: (user.displayName || "").slice(0,100), requestedAt: serverTimestamp() }); renderNoAccess(authSeq); }
    catch (err) { const m = $("#msg"); m.textContent = errText(err); m.className = "msg bad"; }
  });
  $("#rf").onclick = () => onAuth(auth.currentUser);
  $("#out").onclick = () => signOut(auth);
}
function renderFatal(e) {
  console.error(e);
  root.innerHTML = `<div class="gate"><div class="brandbig">${brand()}</div><div class="card" style="margin-top:20px">
    <h3>Couldn't load</h3><p class="msg bad">${esc(errText(e))}</p>
    <p class="note">Usual causes: Firestore database not created yet, the new rules from <code>firestore.rules</code> haven't been published, or this domain isn't in Firebase → Authentication → Settings → Authorized domains.</p>
    <div class="links"><button class="link" id="rf">Try again</button><button class="link" id="out">Sign out</button></div></div></div>`;
  $("#rf").onclick = () => onAuth(auth.currentUser); $("#out").onclick = () => signOut(auth);
}

/* ---------- layout + routing ---------- */
function renderLayout() {
  root.innerHTML = `<div class="wrap">
    <header class="top">
      <a class="brand" href="#/">${brand()}</a>
      <nav>
        <a href="#/" data-nav="home">Projects</a>
        <a href="#/people" data-nav="people">People<span class="navcount" id="navFriends" style="display:none">0</span></a>
        <a href="#/messages" data-nav="messages">Messages</a>
        <a href="#/notes" data-nav="notes">Notes</a>
        ${access === "admin" ? '<a href="#/admin" data-nav="admin">Admin</a>' : ""}
      </nav>
      <div class="who"><span>${esc(myName ? myName + " · " : "")}${esc(email)}</span><button id="out" class="small">Sign out</button></div>
    </header><main id="view"></main></div>`;
  $("#out").onclick = () => signOut(auth);
  navUnsub.push(onSnapshot(query(collection(db, "friendRequests"), where("to", "==", email), where("status", "==", "pending")), snap => {
    const el = $("#navFriends"); if (!el) return;
    el.style.display = snap.empty ? "none" : ""; el.textContent = snap.size;
  }, () => {}));
}
const parts = () => location.hash.replace(/^#/, "").split("/").filter(Boolean).map(decodeURIComponent);
function route() {
  if (!user || !access) return;
  if (!$("#view")) renderLayout();
  clearRouteSubs();
  const p = parts();
  const key = p[0] === "admin" ? "admin" : p[0] === "people" ? "people" : p[0] === "messages" ? "messages" : p[0] === "notes" ? "notes" : "home";
  document.querySelectorAll("nav a").forEach(a => a.classList.toggle("on", a.dataset.nav === key));
  if (p[0] === "p" && p[1]) return renderProject(p[1]);
  if (p[0] === "people") return renderPeople();
  if (p[0] === "messages") return renderMessages(p[1] || null);
  if (p[0] === "notes") return renderNotes();
  if (p[0] === "admin") { if (access !== "admin") { location.hash = "#/"; return; } return renderAdmin(); }
  renderHome();
}
function onProjects(mode = "full") {
  if (!user || !access || !$("#view")) return;
  const p = parts();
  if (p[0] === "p" && p[1]) {
    if ($("#view").dataset.pid === p[1]) {
      if (mode === "full") { const keep = pj.filter; renderProject(p[1]); pj.filter = keep; paintTracks(); }
      else paintTeam(p[1]);
    } else renderProject(p[1]);
  }
  else if (p[0] !== "admin") paintProjectList();
}
const roleOf = (p, em = email) => p.owner === em ? "owner" : (p.editors || []).includes(em) ? "editor" : "viewer";
const isMember = (p, em = email) => (p.members || []).includes(em) || p.owner === em;

/* ---------- home ---------- */
function renderHome() {
  $("#view").dataset.pid = "";
  $("#view").innerHTML = `
    <h2>Your projects</h2><p class="sub">Albums, EPs, singles. Each one has its own team.</p>
    <form id="np" class="inline">
      <input id="pname" maxlength="80" placeholder="New project name (e.g. PEREGRINE)" required>
      <button class="hot">+ Create project</button>
    </form>
    <div class="hintbox">Tip: name a project <b>PEREGRINE</b> and it starts with the original 12-track pool + checklist, ready to edit. Use <b>People</b> to find friends, <b>Messages</b> to send them a project, and <b>Notes</b> for private or public notes.</div>
    <div id="plist"></div>`;
  $("#np").onsubmit = ev => { ev.preventDefault(); run($("#np button"), async () => {
    const name = $("#pname").value.trim(); if (!name) return;
    try {
      const ref = await addDoc(collection(db, "projects"), { name, owner: email, members: [email], editors: [email], createdAt: serverTimestamp() });
      location.hash = "#/p/" + ref.id;
    } catch (err) { toast(errText(err), true); }
  }); };
  paintProjectList();
}
function paintProjectList() {
  const el = $("#plist"); if (!el) return;
  if (!projectsLoaded) { el.innerHTML = '<div class="empty">Loading…</div>'; return; }
  if (!projects.length) { el.innerHTML = '<div class="empty">No projects yet. Create your first one above.</div>'; return; }
  el.innerHTML = `<div class="grid">${projects.map(p => {
    const r = roleOf(p), n = (p.members || []).length;
    return `<a class="pcard" href="#/p/${esc(p.id)}"><div class="pn">${esc(p.name)}</div>
      <div class="pm"><span class="badge ${r}">${r}</span> &nbsp;${n} member${n === 1 ? "" : "s"}</div></a>`;
  }).join("")}</div>`;
}

/* ---------- PROJECT PAGE — original PEREGRINE layout, live ---------- */
let pj = { id: null, tracks: [], proposals: [], filter: "all", seeded: false };
function renderProject(id) {
  const view = $("#view");
  if (!projectsLoaded) { view.innerHTML = '<div class="empty">Loading…</div>'; return; }
  const p = projects.find(x => x.id === id);
  if (!p) { view.dataset.pid = ""; view.innerHTML = `<a class="back" href="#/">← All projects</a><div class="empty">Project not found, or you're not a member of it.</div>`; return; }
  if (view.dataset.pid !== id || !$("#rows")) {
    pj = { id, tracks: [], proposals: [], filter: "all", seeded: false };
    view.dataset.pid = id;
    const r = roleOf(p);
    const canEdit = r === "owner" || r === "editor";
    view.innerHTML = `
      <a class="back" href="#/">← All projects</a>
      <div class="pj-head">
        <div><h1>${esc(p.name.toUpperCase())}</h1>
        <div class="sub" style="margin-top:10px">${esc(p.owner === email ? "your project" : "shared with you")} · song pool &amp; tracklist picker · target 10–12 tracks · <span class="badge ${r}">${r}</span></div></div>
        <div class="falcon" aria-hidden="true">🦅</div>
        <div class="stamp" id="pjStamp">LOADING</div>
      </div>

      <div id="traySlot"></div>

      <section class="meters" aria-label="Pool meters">
        <div class="m"><label>Kept tracks</label><div class="v warn-t" id="mKeep">–</div><div class="h" id="mKeepH">Loading…</div>
          <div class="bar"><i id="mKeepBar" style="width:0%"></i><b style="left:71.4%"></b><b style="left:85.7%"></b></div></div>
        <div class="m"><label>Album length (kept)</label><div class="v" id="mLen">–</div><div class="h" id="mLenH">—</div></div>
        <div class="m"><label>Pool size</label><div class="v" id="mPool">–</div><div class="h" id="mPoolH">—</div></div>
        <div class="m"><label>Still to do</label><div class="v" id="mTodo">–</div><div class="h">tracks not made or not uploaded</div></div>
      </section>

      <div class="tools">
        ${canEdit ? '<button id="addSong" class="hot">+ Add song</button>' : '<span class="badge">viewer — ask the owner for editor access to suggest songs</span>'}
        <button id="expCsv">Download for Sheets (.csv)</button>
        <button id="expCopy">Copy table</button>
        <button id="expPrint">Print</button>
        <span class="filter" id="filters">
          <button data-f="all" class="on">All</button><button data-f="Keep">Keep</button><button data-f="Maybe">Maybe</button><button data-f="Cut">Cut</button>
        </span>
        <span class="tip">${r === "owner" ? "Edits save live for the whole team. Producers: separate with “ x ”." : canEdit ? "Your edits go to the owner for approval (tray below). Producers: “ x ”." : "You can view the pool. Editors’ changes wait for the owner’s approval."}</span>
      </div>

      <p class="note" style="margin:0 0 8px">Tip: drag a column edge to resize it — widths save in this browser. Double-click an edge to reset.</p>
      <div class="tablewrap" id="tableWrap"><table class="trk" id="trkTable">
        <thead><tr><th>#</th><th data-col="t">Track</th><th data-col="p">Producer(s)</th><th data-col="f">Feature</th><th data-col="bpm">BPM</th><th data-col="k">Key</th><th data-col="len">Length</th><th data-col="s">Status</th><th data-col="pick">Pick</th><th data-col="split">Splits</th><th></th></tr></thead>
        <tbody id="rows"><tr><td colspan="11" class="empty">Loading tracklist…</td></tr></tbody>
      </table></div>

      <section class="lower">
        <div class="card flush"><h2>Before the Gold Coast move <small id="checkScope"></small></h2><div id="checklist"></div>
          <p class="note">${canEdit ? (r === "owner" ? "Tick items off — saves live." : "Ticking sends the checklist to the owner for approval.") : "Checklist is read-only for viewers."}</p></div>
        <div class="card flush"><h2>Split rules</h2>
          <div class="rules">
            <div><b>1 producer</b><span>mdnight 50 · producer 50</span></div>
            <div><b>2 producers</b><span>mdnight 50 · producers 25 each</span></div>
            <div><b>+ any feature</b><span>mdnight 25 · feature 25 · producers still split 50</span></div>
          </div>
          <h2 style="margin-top:16px">Who's on what <small>(whole pool, minus cuts)</small></h2>
          <div id="shares"><div class="note">No producers or features yet.</div></div>
        </div>
      </section>

      <div class="card" id="teamCard"></div>
      ${r === "owner" ? '<div class="dz"><button id="delProj" class="danger">Delete project</button></div>' : ""}`;
    wireProject(p);
  }
  paintTeam(id);
  paintTracks(); paintStats(); paintChecklist(); paintTray();
}
function wireProject(p) {
  const id = p.id, r0 = roleOf(p);
  routeSubs.push(onSnapshot(query(collection(db, "projects", id, "tracks"), orderBy("order")), snap => {
    pj.tracks = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => (a.order ?? 999) - (b.order ?? 999));
    maybeSeed(id);
    paintTracks(); paintStats();
  }, e => { $("#rows").innerHTML = `<tr><td colspan="11" class="empty">${esc(errText(e))}<br>Publish the new firestore.rules, then reload.</td></tr>`; }));
  routeSubs.push(onSnapshot(query(collection(db, "projects", id, "proposals"), where("status", "==", "pending")), snap => {
    pj.proposals = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => tsOf(a) - tsOf(b));
    paintTray(); paintTracks();
  }, () => {}));
  $("#filters").onclick = ev => {
    const b = ev.target.closest("button[data-f]"); if (!b) return;
    pj.filter = b.dataset.f;
    document.querySelectorAll("#filters button").forEach(x => x.classList.toggle("on", x.dataset.f === pj.filter));
    paintTracks();
  };
  const addBtn = $("#addSong");
  if (addBtn) addBtn.onclick = e => run(e.currentTarget, async () => { await addSongFlow(id); });
  $("#expCsv").onclick = () => downloadText(p.name.replace(/[^\w-]+/g,"-") + " song pool.csv", "text/csv", tracksTable().map(r => r.map(c => '"' + String(c).replace(/"/g,'""') + '"').join(",")).join("\n"));
  $("#expCopy").onclick = async e => {
    const txt = tracksTable().map(r => r.join("\t")).join("\n");
    try { await navigator.clipboard.writeText(txt); e.target.textContent = "Copied ✓"; }
    catch (_) { e.target.textContent = "Use Download CSV"; }
    setTimeout(() => { if (e.target.isConnected) e.target.textContent = "Copy table"; }, 2000);
  };
  $("#expPrint").onclick = () => window.print();
  const del = $("#delProj");
  if (del) del.onclick = async () => {
    if (!confirmClick(del, "Really delete? No undo")) return;
    try { await deleteDoc(doc(db, "projects", id)); location.hash = "#/"; toast("Project deleted."); }
    catch (err) { toast(errText(err), true); }
  };
  void r0;
  wireColumnResize();
}
/* ---------- resizable tracklist columns (per-browser, saved) ---------- */
const COL_DEFAULTS = { t: 190, p: 200, f: 130, bpm: 72, k: 96, len: 84, s: 196, pick: 150, split: 210 };
let colWidths = {};
try { colWidths = JSON.parse(localStorage.getItem("sp_colwidths_v4") || "{}") || {}; } catch (_) { colWidths = {}; }
COL_DEFAULTS && Object.entries(COL_DEFAULTS).forEach(([k, d]) => { if (!colWidths[k]) colWidths[k] = d; });
function saveColWidths() { try { localStorage.setItem("sp_colwidths_v4", JSON.stringify(colWidths)); } catch (_) {} applyColWidths(); }
function applyColWidths() {
  const table = $("#trkTable"); if (!table) return;
  const parts = ["44px"];
  ["t","p","f","bpm","k","len","s","pick","split"].forEach(k => parts.push((colWidths[k] || COL_DEFAULTS[k]) + "px"));
  parts.push("44px");
  table.style.width = "max-content";
  table.style.minWidth = "100%";
  const colgroup = table.querySelector("colgroup");
  if (colgroup) [...colgroup.children].forEach((c, i) => { c.style.width = parts[i] || ""; });
  else {
    const cg = document.createElement("colgroup");
    parts.forEach(w => { const c = document.createElement("col"); c.style.width = w; cg.appendChild(c); });
    table.insertBefore(cg, table.firstChild);
  }
}
function wireColumnResize() {
  applyColWidths();
  const table = $("#trkTable"); if (!table || table.dataset.resizeWired) return;
  table.dataset.resizeWired = "1";
  const keys = ["t","p","f","bpm","k","len","s","pick","split"];
  table.querySelectorAll("th[data-col]").forEach(th => {
    const key = th.dataset.col, idx = keys.indexOf(key);
    const handle = document.createElement("span");
    handle.className = "colhandle"; handle.title = "Drag to resize · double-click to reset"; handle.setAttribute("aria-hidden", "true");
    th.appendChild(handle);
    handle.addEventListener("pointerdown", ev => {
      ev.preventDefault(); ev.stopPropagation();
      const startX = ev.clientX, startW = colWidths[key] || COL_DEFAULTS[key];
      handle.setPointerCapture && ev.pointerId != null && handle.setPointerCapture(ev.pointerId);
      const move = e2 => { colWidths[key] = Math.max(52, Math.min(560, Math.round(startW + (e2.clientX - startX)))); applyColWidths(); };
      const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); saveColWidths(); };
      window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
      void idx;
    });
    handle.addEventListener("dblclick", ev => { ev.preventDefault(); colWidths[key] = COL_DEFAULTS[key]; saveColWidths(); });
  });
}
async function maybeSeed(id) {
  if (pj.seeded) return;
  const p = projects.find(x => x.id === id); if (!p) return;
  if (pj.tracks.length || p.tracksSeeded) { pj.seeded = true; return; }
  if (p.owner !== email || String(p.name).trim().toUpperCase() !== "PEREGRINE") { pj.seeded = true; return; }
  pj.seeded = true;
  try {
    for (let i = 0; i < PEREGRINE_SEED.length; i++)
      await addDoc(collection(db, "projects", id, "tracks"), { ...PEREGRINE_SEED[i], order: i + 1, createdAt: serverTimestamp(), updatedBy: email });
    await updateDoc(doc(db, "projects", id), { tracksSeeded: true, checklist: PEREGRINE_CHECKLIST.map(text => ({ text, done: false })) });
    toast("PEREGRINE pool loaded — 12 tracks from your original tracker.");
  } catch (e) { console.warn("seed", e); }
}
function curProject() { return projects.find(x => x.id === pj.id); }
function tracksTable() {
  const head = ['#','Track','Producer(s)','Feature','BPM','Key','Length','Status','Pick','mdnight %','Splits'];
  return [head].concat(pj.tracks.map((r,i) => { const sp = splitsFor(r); return [i+1, r.t||"", r.p||"", r.f||"", r.bpm||"", r.k||"", r.len||"", r.s||"", r.pick||"", sp.mdnight, Object.entries(sp).map(([n,v]) => n + " " + (+v.toFixed(1)) + "%").join("; ")]; }));
}
function downloadText(name, type, text) {
  try { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
  catch (e) { toast("Download blocked — use Copy table instead.", true); }
}
function paintTracks() {
  const tb = $("#rows"); if (!tb) return;
  const p = curProject(); if (!p) return;
  const r = roleOf(p), canEdit = r === "owner" || r === "editor";
  const pendingIds = new Set(pj.proposals.filter(x => x.trackId).map(x => x.trackId));
  if (!pj.tracks.length) {
    tb.innerHTML = `<tr><td colspan="11"><div class="empty">${p.owner === email && String(p.name).trim().toUpperCase() === "PEREGRINE" ? "Loading the original PEREGRINE pool…" : "Pool is empty."}${canEdit ? ' Press <b>+ Add song</b> to start.' : ""}</div></td></tr>`;
  } else {
    tb.innerHTML = "";
    pj.tracks.forEach((row, i) => {
      if (pj.filter !== "all" && row.pick !== pj.filter) return;
      const tr = document.createElement("tr");
      tr.className = (row.pick || "Maybe").toLowerCase() === "cut" ? "cutrow cut" : (row.pick || "").toLowerCase();
      if (pendingIds.has(row.id)) tr.classList.add("pendingprop");
      const sp = splitsFor(row);
      const locked = !canEdit;
      tr.innerHTML = `<td class="num">${i+1}</td>
        <td class="title"><input data-k="t" value="${esc(row.t)}" ${locked ? "disabled" : ""} aria-label="Track title"></td>
        <td><input data-k="p" value="${esc(row.p)}" ${locked ? "disabled" : ""} aria-label="Producers"></td>
        <td><input data-k="f" value="${esc(row.f)}" placeholder="none" ${locked ? "disabled" : ""} aria-label="Feature"></td>
        <td style="width:64px"><input data-k="bpm" value="${esc(row.bpm)}" ${locked ? "disabled" : ""} aria-label="BPM"></td>
        <td style="width:86px"><input data-k="k" value="${esc(row.k)}" ${locked ? "disabled" : ""} aria-label="Key"></td>
        <td style="width:76px"><input data-k="len" value="${esc(row.len)}" placeholder="m:ss" ${locked ? "disabled" : ""} aria-label="Length"></td>
        <td style="width:190px"><select data-k="s" ${locked ? "disabled" : ""} aria-label="Status">${STATUSES.map(s => `<option${s === row.s ? " selected" : ""}>${esc(s)}</option>`).join("")}</select></td>
        <td><div class="pick">${['Keep','Maybe','Cut'].map(pk => `<button class="${pk[0].toLowerCase()}${row.pick === pk ? " on" : ""}" data-pick="${pk}" ${locked ? "disabled" : ""}>${pk}</button>`).join("")}</div></td>
        <td class="split" data-split>${Object.entries(sp).map(([n,v]) => n === 'mdnight' ? `<em>${esc(n)} ${+v.toFixed(1)}</em>` : `${esc(n)} ${+v.toFixed(1)}`).join(" · ")}</td>
        <td>${pendingIds.has(row.id) ? '<span class="prowtag">approval</span>' : ""}${canEdit ? '<button class="del" title="Remove track">✕</button>' : ""}</td>`;
      tr.querySelectorAll("[data-k]").forEach(el => {
        el.addEventListener("input", () => { row[el.dataset.k] = el.value; paintStats(); const cell = tr.querySelector("[data-split]"); if (cell) { const s2 = splitsFor(row); cell.innerHTML = Object.entries(s2).map(([n,v]) => n === 'mdnight' ? `<em>${esc(n)} ${+v.toFixed(1)}</em>` : `${esc(n)} ${+v.toFixed(1)}`).join(" · "); } });
        el.addEventListener("change", () => saveTrackField(p, row, el.dataset.k, el.value));
      });
      tr.querySelectorAll("[data-pick]").forEach(b => b.onclick = () => saveTrackField(p, row, "pick", b.dataset.pick));
      const delBtn = tr.querySelector(".del");
      if (delBtn) delBtn.onclick = () => deleteTrackFlow(p, row, delBtn);
      tb.appendChild(tr);
    });
    if (!tb.children.length) tb.innerHTML = `<tr><td colspan="11"><div class="empty">No ${esc(pj.filter)} tracks.</div></td></tr>`;
  }
  const st = $("#pjStamp"); if (st) st.textContent = "SAVED " + pj.tracks.length + "/" + pj.tracks.length;
}
async function saveTrackField(p, row, key, value) {
  const r = roleOf(p);
  const data = { [key]: value };
  if (r === "owner") {
    try { await updateDoc(doc(db, "projects", p.id, "tracks", row.id), { ...data, updatedBy: email, updatedAt: serverTimestamp() }); }
    catch (err) { toast(errText(err), true); }
  } else if (r === "editor") {
    await submitProposal(p, { type: "edit", trackId: row.id, data: { t: row.t||"", p: row.p||"", f: row.f||"", bpm: row.bpm||"", k: row.k||"", len: row.len||"", s: row.s||"", pick: row.pick||"Maybe" }, summary: `Edit “${row.t || "track"}” — ${key} → “${value || "—"}”` });
  }
}
async function addSongFlow(id) {
  const p = curProject(); if (!p) return;
  const fresh = { t: "NEW SONG", p: "", f: "", bpm: "", k: "", len: "", s: "Not made", pick: "Maybe", order: (pj.tracks.reduce((m,t) => Math.max(m, t.order||0), 0) + 1) };
  if (roleOf(p) === "owner") {
    try { await addDoc(collection(db, "projects", id, "tracks"), { ...fresh, createdAt: serverTimestamp(), updatedBy: email }); }
    catch (err) { toast(errText(err), true); }
  } else {
    await submitProposal(p, { type: "add", trackId: null, data: fresh, summary: "Add new song “NEW SONG” to the pool" });
  }
}
async function deleteTrackFlow(p, row, btn) {
  if (!confirmClick(btn, "Sure?")) return;
  const r = roleOf(p);
  if (r === "owner") {
    try { await deleteDoc(doc(db, "projects", p.id, "tracks", row.id)); toast("Track removed."); }
    catch (err) { toast(errText(err), true); }
  } else {
    await submitProposal(p, { type: "delete", trackId: row.id, data: { t: row.t||"" }, summary: `Remove “${row.t || "track"}” from the pool` });
  }
}
async function submitProposal(p, prop) {
  try {
    await addDoc(collection(db, "projects", p.id, "proposals"), { ...prop, by: email, byName: myName || email, status: "pending", createdAt: serverTimestamp() });
    toast("Sent to the project owner for approval.");
  } catch (err) { toast(errText(err), true); }
}
function paintStats() {
  const kept = pj.tracks.filter(r => r.pick === "Keep"), n = kept.length;
  const set = (id, v) => { const el = $("#" + id); if (el) el.textContent = v; };
  const mk = $("#mKeep"); if (mk) mk.className = "v " + (n >= 10 && n <= 12 ? "ok-t" : n > 12 ? "bad-t" : "warn-t");
  set("mKeep", n);
  set("mKeepH", n < 10 ? `Need ${10-n}–${12-n} more to hit 10–12` : n > 12 ? `${n-12} over the max of 12` : "In the 10–12 sweet spot");
  const bar = $("#mKeepBar"); if (bar) bar.style.width = Math.min(100, n/14*100) + "%";
  let known = 0, est = 0; kept.forEach(r => { const s = secs(r.len); if (s == null) est++; else known += s; });
  set("mLen", (est ? "~" : "") + fmt(known + est*AVG));
  set("mLenH", est ? `${est} without a length yet, estimated at 2:39 each` : "All lengths entered");
  set("mPool", pj.tracks.length);
  set("mPoolH", `${pj.tracks.filter(r => r.pick === "Maybe").length} maybe · ${pj.tracks.filter(r => r.pick === "Cut").length} cut`);
  set("mTodo", pj.tracks.filter(r => ['Not made','Being made','Not uploaded'].includes(r.s)).length);
  const sh = $("#shares"); if (!sh) return;
  const list = pj.tracks.filter(r => r.pick !== "Cut");
  const prod = {}, feat = {};
  list.forEach(r => { const sp = splitsFor(r), f = String(r.f||"").trim(); Object.entries(sp).forEach(([k,v]) => { if (k === 'mdnight' || k === 'Producer TBC') return; const bin = (k === f) ? feat : prod; (bin[k] = bin[k] || []).push([r.t, v]); }); });
  sh.innerHTML = "";
  const block = (title, obj) => {
    const e = Object.entries(obj); if (!e.length) return;
    sh.insertAdjacentHTML("beforeend", `<div class="grp">${title}</div>`);
    e.sort((a,b) => b[1].length - a[1].length).forEach(([k,ts]) => {
      sh.insertAdjacentHTML("beforeend", `<div class="person"><div class="pn-t">${esc(k)} <small>${ts.length} track${ts.length > 1 ? "s" : ""}</small></div><div class="pt">${ts.map(([t,v]) => `<span>${esc(t)} <b>${+v.toFixed(1)}%</b></span>`).join("")}</div></div>`);
    });
  };
  block("Producers", prod); block("Features", feat);
  if (!sh.innerHTML) sh.innerHTML = '<div class="note">No producers or features yet.</div>';
}
function currentChecklist(p) {
  if (Array.isArray(p.checklist) && p.checklist.length) return p.checklist;
  if (String(p.name).trim().toUpperCase() === "PEREGRINE") return PEREGRINE_CHECKLIST.map(text => ({ text, done: false }));
  return [];
}
function paintChecklist() {
  const el = $("#checklist"); if (!el) return;
  const p = curProject(); if (!p) return;
  const r = roleOf(p), canEdit = r === "owner" || r === "editor";
  const items = currentChecklist(p);
  el.innerHTML = items.length ? items.map((c, i) => `
    <label class="checkline ${c.done ? "done" : ""}" style="text-transform:none;letter-spacing:0;color:var(--ink);font-size:14px;margin:0">
      <input type="checkbox" data-i="${i}" ${c.done ? "checked" : ""} ${canEdit ? "" : "disabled"}><span>${esc(c.text)}</span>
    </label>`).join("")
    : '<div class="empty">No checklist yet for this project.</div>';
  el.querySelectorAll("input[data-i]").forEach(cb => cb.onchange = async () => {
    const next = currentChecklist(p).map((c, i) => i === +cb.dataset.i ? { ...c, done: cb.checked } : c);
    if (r === "owner") { try { await updateDoc(doc(db, "projects", p.id), { checklist: next }); } catch (err) { toast(errText(err), true); } }
    else await submitProposal(p, { type: "checklist", trackId: null, data: { checklist: next }, summary: `Checklist: “${next[+cb.dataset.i].text}” → ${cb.checked ? "done" : "not done"}` });
  });
}
function paintTray() {
  const slot = $("#traySlot"); if (!slot) return;
  const p = curProject(); if (!p) return;
  const r = roleOf(p);
  const mine = pj.proposals.filter(x => x.by === email);
  const showAll = r === "owner";
  const list = showAll ? pj.proposals : mine;
  if (!list.length) { slot.innerHTML = ""; return; }
  slot.innerHTML = `<div class="tray">
    <h3>${showAll ? `Approval tray — ${list.length} waiting` : `Your suggestions — ${list.length} waiting on the owner`}</h3>
    <p class="note" style="margin-top:0">${showAll ? "Editors’ tracklist changes land here. Nothing changes in the pool until you approve." : "The owner sees these in their approval tray. The pool stays unchanged until they approve."}</p>
    ${list.map(pr => `<div class="prop">
      <div><b>${esc(pr.summary || pr.type)}</b> <small style="color:var(--mute)">by ${esc(pr.byName || pr.by)} · ${pr.createdAt && pr.createdAt.toDate ? esc(pr.createdAt.toDate().toLocaleString()) : ""}</small></div>
      ${pr.type !== "delete" && pr.data ? `<div class="diff">${propDiff(pr)}</div>` : ""}
      ${showAll ? `<div class="acts"><button class="small ok" data-approve="${esc(pr.id)}">Approve</button><button class="small danger" data-reject="${esc(pr.id)}">Reject</button></div>` : ""}
    </div>`).join("")}
  </div>`;
  if (showAll) slot.querySelectorAll("[data-approve]").forEach(b => b.onclick = e => run(e.currentTarget, () => decideProposal(p, b.dataset.approve, true)));
  if (showAll) slot.querySelectorAll("[data-reject]").forEach(b => b.onclick = e => run(e.currentTarget, () => decideProposal(p, b.dataset.reject, false)));
}
function propDiff(pr) {
  const d = pr.data || {};
  if (pr.type === "checklist") return `Checklist becomes: ${(d.checklist||[]).filter(c => c.done).length} done · ${(d.checklist||[]).length} total`;
  const parts = [];
  [['t','Track'],['p','Producer(s)'],['f','Feature'],['bpm','BPM'],['k','Key'],['len','Length'],['s','Status'],['pick','Pick']].forEach(([k,label]) => { if (d[k] !== undefined && d[k] !== "") parts.push(`${label}: <b>${esc(d[k])}</b>`); });
  return parts.join(" · ") || esc(JSON.stringify(d));
}
async function decideProposal(p, propId, approve) {
  const pr = pj.proposals.find(x => x.id === propId); if (!pr) return;
  try {
    if (approve) {
      if (pr.type === "add") await addDoc(collection(db, "projects", p.id, "tracks"), { ...pr.data, createdAt: serverTimestamp(), updatedBy: pr.by });
      else if (pr.type === "edit" && pr.trackId) await updateDoc(doc(db, "projects", p.id, "tracks", pr.trackId), { ...pr.data, updatedBy: pr.by, updatedAt: serverTimestamp() });
      else if (pr.type === "delete" && pr.trackId) await deleteDoc(doc(db, "projects", p.id, "tracks", pr.trackId));
      else if (pr.type === "checklist") await updateDoc(doc(db, "projects", p.id), { checklist: pr.data.checklist || [] });
    }
    await updateDoc(doc(db, "projects", p.id, "proposals", propId), { status: approve ? "approved" : "rejected", reviewedBy: email, reviewedAt: serverTimestamp() });
    toast(approve ? "Approved — pool updated." : "Rejected.");
  } catch (err) { toast(errText(err), true); }
}
function paintTeam(id) {
  const card = $("#teamCard"); if (!card) return;
  const p = projects.find(x => x.id === id) || curProject(); if (!p) return;
  const r = roleOf(p);
  const rows = (p.members || []).map(m => {
    const mr = roleOf(p, m), self = m === email;
    return `<div class="row"><div class="grow"><b>${esc(m)}</b>${self ? ' <small>you</small>' : ""}</div><span class="badge ${mr}">${mr}</span>
      ${r === "owner" && m !== p.owner ? `<button class="small" data-role="${esc(m)}">${mr === "editor" ? "Make viewer" : "Make editor"}</button><button class="small danger" data-remove="${esc(m)}">Remove</button>` : ""}</div>`;
  }).join("");
  card.innerHTML = `<h3>Team <small>${(p.members||[]).length} member(s)</small></h3>${rows}
    ${r === "owner" ? `<form id="inviteF" class="inline">
      <input id="inviteEmail" type="email" required placeholder="Teammate’s email (must be approved on the site)" aria-label="Invite by email">
      <select id="inviteRole" style="flex:0 1 160px;min-width:130px" aria-label="Role"><option value="editor">Editor — can suggest changes</option><option value="viewer">Viewer — can only look</option></select>
      <button class="hot">Invite</button></form>
      <p class="note">Editors add/edit songs in the pool, but every change waits in your <b>approval tray</b> at the top of this page. You can also send this project from <b>Messages</b>.</p>`
    : `<p class="note">Only the owner (${esc(p.owner)}) can invite people here. Ask them by email, or message them from Messages.</p>`}`;
  card.querySelectorAll("[data-role]").forEach(b => b.onclick = e => run(e.currentTarget, async () => {
    const m = b.dataset.role; const editors = new Set(p.editors || []);
    const edited = roleOf(p, m) === "editor"; edited ? editors.delete(m) : editors.add(m);
    try { await updateDoc(doc(db, "projects", p.id), { editors: [...editors] }); toast(`${m} is now ${edited ? "a viewer" : "an editor"}.`); }
    catch (err) { toast(errText(err), true); }
  }));
  card.querySelectorAll("[data-remove]").forEach(b => b.onclick = async () => {
    if (!confirmClick(b, "Remove?")) return;
    const m = b.dataset.remove;
    try {
      await updateDoc(doc(db, "projects", p.id), { members: (p.members||[]).filter(x => x !== m), editors: (p.editors||[]).filter(x => x !== m) });
      toast(`${m} removed from this project.`);
    } catch (err) { toast(errText(err), true); }
  });
  const f = $("#inviteF");
  if (f) f.onsubmit = ev => { ev.preventDefault(); run(f.querySelector("button"), async () => {
    const em = $("#inviteEmail").value.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(em)) return toast("That email doesn't look right.", true);
    if ((p.members||[]).includes(em)) return toast("Already on this team.");
    const members = [...(p.members||[]), em];
    const editors = $("#inviteRole").value === "editor" ? [...(p.editors||[]), em] : (p.editors||[]);
    try { await updateDoc(doc(db, "projects", p.id), { members, editors }); toast(`${em} added to ${p.name}.`); f.reset(); }
    catch (err) { toast(errText(err), true); }
  }); };
}

/* ---------- PEOPLE: search, friends ---------- */
function friendReqId(a, b) { return [a, b].sort().join("__"); }
async function loadProfiles() {
  const map = {};
  try { const snap = await getDocs(collection(db, "users")); snap.docs.forEach(d => map[d.id] = d.data()); } catch (_) {}
  return map;
}
function renderPeople() {
  $("#view").innerHTML = `
    <h2>People</h2><p class="sub">Find teammates, add friends, then message or share projects</p>
    <div class="grid2">
      <div class="card flush"><h3>Your profile</h3>
        <form id="profF" class="inline" style="margin-top:0">
          <input id="profName" maxlength="60" value="${esc(myName)}" placeholder="Display name people search for" aria-label="Display name">
          <button class="hot">Save</button></form>
        <p class="note">Signed in as <b>${esc(email)}</b>. People find you by this name or your email.</p>
        <h3 style="margin-top:18px">Search people</h3>
        <form id="searchF" class="inline" style="margin-top:0"><input id="q" placeholder="Name or email…" aria-label="Search people"><button>Search</button></form>
        <div id="results"><div class="empty">Search above — try part of a name or email.</div></div>
      </div>
      <div>
        <div class="card flush"><h3>Friend requests <small id="reqCount"></small></h3><div id="incoming"><div class="empty">Loading…</div></div></div>
        <div class="card"><h3>Your friends</h3><div id="friends"><div class="empty">Loading…</div></div></div>
      </div>
    </div>`;
  $("#profF").onsubmit = ev => { ev.preventDefault(); run(ev.target.querySelector("button"), async () => {
    const name = $("#profName").value.trim(); if (!name) return toast("Name can't be empty.", true);
    try { await setDoc(doc(db, "users", email), { email, displayName: name.slice(0,60), updatedAt: serverTimestamp() }, { merge: true }); myName = name; toast("Profile saved."); }
    catch (err) { toast(errText(err), true); }
  }); };
  let myFriends = new Set(), reqs = [];
  const profiles = {};
  let profilesReady = loadProfiles().then(m => Object.assign(profiles, m));
  const paintFriends = () => {
    const el = $("#friends"); if (!el) return;
    el.innerHTML = myFriends.size ? [...myFriends].sort().map(em => `<div class="row"><span class="avatar">${esc(initials(displayLabel(em, profiles)))}</span>
      <div class="grow"><b>${esc(displayLabel(em, profiles))}</b>${subLabel(em, profiles) ? `<small>${esc(subLabel(em, profiles))}</small>` : ""}</div>
      <a class="button" href="#/messages/${encodeURIComponent(em)}"><button class="small">Message</button></a></div>`).join("")
      : '<div class="empty">No friends yet. Search on the left and send a request.</div>';
  };
  const paintIncoming = () => {
    const el = $("#incoming"); if (!el) return;
    const inc = reqs.filter(r => r.to === email && r.status === "pending");
    const out = reqs.filter(r => r.from === email && r.status === "pending");
    $("#reqCount").textContent = inc.length ? `(${inc.length})` : "";
    el.innerHTML = (inc.map(r => `<div class="row"><span class="avatar">${esc(initials(displayLabel(r.from, profiles)))}</span>
        <div class="grow"><b>${esc(displayLabel(r.from, profiles))}</b>${subLabel(r.from, profiles) ? `<small>${esc(subLabel(r.from, profiles))}</small>` : ""}</div>
        <button class="small ok" data-accept="${esc(r.from)}">Accept</button><button class="small" data-decline="${esc(r.from)}">Decline</button></div>`).join("")
      + out.map(r => `<div class="row"><div class="grow"><b>${esc(displayLabel(r.to, profiles))}</b><small>request sent · ${esc(r.to)}</small></div><span class="badge pending">waiting</span></div>`).join(""))
      || '<div class="empty">No requests waiting.</div>';
    el.querySelectorAll("[data-accept]").forEach(b => b.onclick = e => run(e.currentTarget, () => acceptFriend(b.dataset.accept)));
    el.querySelectorAll("[data-decline]").forEach(b => b.onclick = e => run(e.currentTarget, async () => {
      try { await updateDoc(doc(db, "friendRequests", friendReqId(email, b.dataset.decline)), { status: "declined" }); } catch (err) { toast(errText(err), true); }
    }));
  };
  routeSubs.push(onSnapshot(collection(db, "users", email, "friends"), snap => { myFriends = new Set(snap.docs.map(d => d.id)); profilesReady.then(() => { paintFriends(); paintIncoming(); }); }, () => {}));
  routeSubs.push(onSnapshot(query(collection(db, "friendRequests"), where("participants", "array-contains", email)), snap => {
    reqs = snap.docs.map(d => d.data()); profilesReady.then(() => { paintFriends(); paintIncoming(); });
  }, () => {}));
  async function acceptFriend(other) {
    const b = writeBatch(db);
    b.update(doc(db, "friendRequests", friendReqId(other, email)), { status: "accepted", respondedAt: serverTimestamp() });
    b.set(doc(db, "users", email, "friends", other), { email: other, since: serverTimestamp() });
    b.set(doc(db, "users", other, "friends", email), { email, since: serverTimestamp() });
    try { await b.commit(); toast("Friends! Say hi from Messages."); } catch (err) { toast(errText(err), true); }
  }
  $("#searchF").onsubmit = async ev => { ev.preventDefault(); run(ev.target.querySelector("button"), async () => {
    const q = $("#q").value.trim().toLowerCase(); const out = $("#results");
    if (!q) return;
    out.innerHTML = '<div class="empty">Searching…</div>';
    let all = {};
    try { const snap = await getDocs(collection(db, "users")); snap.docs.forEach(d => all[d.id] = d.data()); } catch (err) { out.innerHTML = `<p class="msg bad">${esc(errText(err))}</p>`; return; }
    Object.assign(profiles, all);
    const hits = Object.values(all).filter(u => u.email !== email && ((u.displayName||"").toLowerCase().includes(q) || u.email.includes(q))).slice(0, 30);
    if (!hits.length) { out.innerHTML = '<div class="empty">No one matches. They need an approved account first (Admin approves sign-ups).</div>'; return; }
    out.innerHTML = hits.map(u => {
      const em = u.email.toLowerCase(); const isFriend = myFriends.has(em);
      const pendingOut = reqs.some(r => r.from === email && r.to === em && r.status === "pending");
      const pendingIn = reqs.some(r => r.to === email && r.from === em && r.status === "pending");
      const btn = isFriend ? `<a href="#/messages/${encodeURIComponent(em)}"><button class="small">Message</button></a>`
        : pendingIn ? `<button class="small ok" data-accept2="${esc(em)}">Accept request</button>`
        : pendingOut ? `<span class="badge pending">Request sent</span>`
        : `<button class="small hot" data-add="${esc(em)}">Add friend</button>`;
      return `<div class="row"><span class="avatar">${esc(initials(u.displayName || em))}</span>
        <div class="grow"><b>${esc(u.displayName || em)}</b><small>${esc(em)}</small></div>${btn}</div>`;
    }).join("");
    out.querySelectorAll("[data-add]").forEach(b => b.onclick = e => run(e.currentTarget, async () => {
      const other = b.dataset.add;
      try { await setDoc(doc(db, "friendRequests", friendReqId(email, other)), { from: email, to: other, participants: [email, other], status: "pending", createdAt: serverTimestamp() }); toast("Friend request sent."); }
      catch (err) { toast(errText(err), true); }
    }));
    out.querySelectorAll("[data-accept2]").forEach(b => b.onclick = e => run(e.currentTarget, () => acceptFriend(b.dataset.accept2)));
  }); };
}

/* ---------- MESSAGES: DMs + send projects ---------- */
function dmId(a, b) { return [a, b].sort().join("__"); }
let chatUnsub = null; // only ONE messages subscription at a time (kills listener leaks)
function renderMessages(openWith = null) {
  $("#view").innerHTML = `
    <h2>Messages</h2><p class="sub">Direct messages · send a project to a friend in one tap</p>
    <div class="dmgrid">
      <div>
        <div class="card flush"><h3>Conversations</h3><div id="threads"><div class="empty">Loading…</div></div></div>
        <div class="card"><h3>Start a chat</h3>
          <form id="newDm" class="inline" style="margin-top:0"><input id="newEmail" type="email" required placeholder="Person’s email" aria-label="Email to message"><button class="hot">Open</button></form>
          <p class="note">Or add them as a friend in <a href="#/people">People</a> first.</p></div>
      </div>
      <div class="chatbox" id="chatbox"><div class="empty" style="padding:24px">Pick a conversation on the left,<br>or open a chat with someone.</div></div>
    </div>`;
  let threads = [], active = openWith ? String(openWith).toLowerCase() : null, profiles = {};
  loadProfiles().then(m => profiles = m);
  const paintThreads = () => {
    const el = $("#threads"); if (!el) return;
    el.innerHTML = threads.length ? threads.map(t => {
      const other = t.participants.find(x => x !== email) || "";
      const sub = subLabel(other, profiles);
      return `<button class="threadbtn ${other === active ? "on" : ""}" data-thread="${esc(other)}"><b>${esc(displayLabel(other, profiles))}</b>${sub ? `<br><small>${esc(sub)}</small>` : ""}${t.lastMessage ? `<br><small>${sub ? "" : ""}${esc(String(t.lastMessage).slice(0,40))}</small>` : ""}</button>`;
    }).join("") : '<div class="empty">No conversations yet.</div>';
    el.querySelectorAll("[data-thread]").forEach(b => b.onclick = () => { active = b.dataset.thread; location.hash = "#/messages/" + encodeURIComponent(active); paintThreads(); paintChat(); });
  };
  // NOTE: no orderBy() here on purpose. A where("participants","array-contains")
  // + orderBy("updatedAt") query needs a composite Firestore index; without it
  // the listener errored silently and the list sat on "Loading…" forever.
  // We sort client-side instead — correct at this app's scale, zero setup.
  routeSubs.push(onSnapshot(query(collection(db, "dms"), where("participants", "array-contains", email)), snap => {
    threads = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => ((b.updatedAt && b.updatedAt.toMillis ? b.updatedAt.toMillis() : tsOf(b)) - (a.updatedAt && a.updatedAt.toMillis ? a.updatedAt.toMillis() : tsOf(a))));
    paintThreads();
    if (active) paintChat(false);
  }, e => {
    console.warn("dms list", e);
    const el = $("#threads");
    if (el) el.innerHTML = `<div class="empty">Couldn't load conversations (${esc(e.code || e.message || "error")}).<br>Publish the new <b>firestore.rules</b> from this download, then reload.</div>`;
  }));
  $("#newDm").onsubmit = ev => { ev.preventDefault();
    const em = $("#newEmail").value.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(em)) return toast("That email doesn't look right.", true);
    if (em === email) return toast("That's you.", true);
    active = em; location.hash = "#/messages/" + encodeURIComponent(em); paintThreads(); paintChat(true);
  };
  function paintChat() {
    const box = $("#chatbox"); if (!box || !active) return;
    const id = dmId(email, active);
    const mine = projects.filter(p => isMember(p));
    box.innerHTML = `
      <div style="padding:12px 14px;border-bottom:3px solid var(--ink)"><b>${esc(displayLabel(active, profiles))}</b>${subLabel(active, profiles) ? ` <small style="color:var(--mute)">${esc(subLabel(active, profiles))}</small>` : ""}</div>
      <div class="msgs" id="msgs"><div class="empty">Loading…</div></div>
      <form id="shareF" class="chatform" style="border-top:2px dashed #bbb">
        <select id="shareProj" aria-label="Project to send" style="flex:1;min-width:120px">${mine.map(p => `<option value="${esc(p.id)}">${esc(p.name)}${roleOf(p) === "owner" ? " (yours)" : ""}</option>`).join("") || '<option value="">No projects yet</option>'}</select>
        <select id="shareRole" aria-label="Access to give" style="flex:0 1 130px;min-width:110px"><option value="editor">As editor</option><option value="viewer">As viewer</option></select>
        <button type="submit" class="hot">Send project</button>
      </form>
      <form id="chatF" class="chatform"><input id="chatTxt" maxlength="1000" placeholder="Message ${esc(active.split("@")[0])}…" aria-label="Message" autocomplete="off"><button class="hot">Send</button></form>`;
    if (chatUnsub) { chatUnsub(); chatUnsub = null; }
    chatUnsub = onSnapshot(query(collection(db, "dms", id, "messages"), orderBy("createdAt", "asc"), limit(100)), snap => {
      const el = $("#msgs"); if (!el) return;
      const msgs = snap.docs.map(d => d.data());
      el.innerHTML = msgs.length ? msgs.map(m => m.type === "project"
        ? `<div class="bubble ${m.from === email ? "me" : "them"}">📁 sent a project<br><a class="projlink" href="#/p/${esc(m.projectId)}">${esc(m.projectName)}</a><small>${esc(displayLabel(m.from, profiles))} · ${m.createdAt && m.createdAt.toDate ? esc(m.createdAt.toDate().toLocaleString()) : ""}</small></div>`
        : `<div class="bubble ${m.from === email ? "me" : "them"}">${esc(m.text)}<small>${m.createdAt && m.createdAt.toDate ? esc(m.createdAt.toDate().toLocaleString()) : ""}</small></div>`).join("")
        : '<div class="empty">No messages yet — say hi below.</div>';
      el.scrollTop = el.scrollHeight;
    }, e => { const el = $("#msgs"); if (el) el.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; });
    $("#shareProj").closest("form").onsubmit = ev => ev.preventDefault();
    const shareForm = $("#shareF");
    shareForm.onsubmit = ev => { ev.preventDefault(); run(shareForm.querySelector("button"), async () => {
      const pid = $("#shareProj").value, role = $("#shareRole").value;
      const proj = projects.find(p => p.id === pid);
      if (!proj) return toast("Create a project first.", true);
      try {
        if (!isMember(proj, active) && (roleOf(proj) === "owner" || roleOf(proj) === "editor")) {
          const members = [...(proj.members||[]), active];
          const editors = role === "editor" ? [...new Set([...(proj.editors||[]), active])] : (proj.editors||[]);
          await updateDoc(doc(db, "projects", pid), { members, editors });
        }
        await sendDm(id, { type: "project", projectId: pid, projectName: proj.name, text: `Shared “${proj.name}” with you as ${role}.` });
        toast(`“${proj.name}” sent to ${active}.`);
      } catch (err) { toast(errText(err), true); }
    }); };
    $("#chatF").onsubmit = ev => { ev.preventDefault(); run(ev.target.querySelector("button"), async () => {
      const txt = $("#chatTxt").value.trim(); if (!txt) return;
      try { await sendDm(id, { type: "text", text: txt }); $("#chatTxt").value = ""; }
      catch (err) { toast(errText(err), true); }
    }); };
  }
  async function sendDm(id, msg) {
    const dmRef = doc(db, "dms", id);
    const batch = writeBatch(db);
    batch.set(dmRef, { participants: [email, active].sort(), lastMessage: msg.type === "project" ? "📁 " + msg.projectName : msg.text, updatedAt: serverTimestamp() }, { merge: true });
    const mref = doc(collection(db, "dms", id, "messages"));
    batch.set(mref, { ...msg, from: email, createdAt: serverTimestamp() });
    await batch.commit();
  }
  if (active) paintChat();
}

/* ---------- NOTES + comments ---------- */
function renderNotes() {
  $("#view").innerHTML = `
    <h2>Notes</h2><p class="sub">Private to you, public to everyone approved, or shared with one person</p>
    <div class="grid2">
      <div class="card flush"><h3>New note</h3>
        <form id="noteF">
          <label>Title<input id="nTitle" maxlength="120" required placeholder="Give your note a title…"></label>
          <label>Note<textarea id="nBody" rows="4" maxlength="4000" required placeholder="Write it here…"></textarea></label>
          <label>Who can see it?
            <select id="nVis"><option value="private">Private — only me</option><option value="public">Public — everyone on the site</option><option value="shared">Shared — one person (below)</option></select></label>
          <label id="nToWrap" style="display:none">Share with (email)<input id="nTo" type="email" placeholder="teammate@example.com"></label>
          <button class="hot big">Save note</button>
        </form>
      </div>
      <div>
        <div class="tabs" id="noteTabs">
          <button data-t="all" class="on">All I can see</button><button data-t="mine">Mine</button><button data-t="public">Public</button><button data-t="shared">Shared with me</button>
        </div>
        <div id="noteList"><div class="empty">Loading notes…</div></div>
      </div>
    </div>`;
  let tab = "all";
  const byId = new Map();
  const paint = () => {
    const el = $("#noteList"); if (!el) return;
    let notes = [...byId.values()].sort((a,b) => tsOf(b) - tsOf(a));
    if (tab === "mine") notes = notes.filter(n => n.ownerEmail === email);
    if (tab === "public") notes = notes.filter(n => n.visibility === "public");
    if (tab === "shared") notes = notes.filter(n => n.sharedWith === email && n.ownerEmail !== email);
    el.innerHTML = notes.length ? notes.map(n => `
      <article class="note-card" data-note="${esc(n.id)}">
        <div class="meta">${n.visibility === "public" ? "🌐 public" : n.visibility === "shared" ? "✉ shared with " + esc(n.sharedWith || "") : "🔒 private"} · by ${esc(n.ownerName || n.ownerEmail)}${n.createdAt && n.createdAt.toDate ? " · " + esc(n.createdAt.toDate().toLocaleString()) : ""}</div>
        <h3>${esc(n.title)}</h3>
        <div class="note-body">${esc(n.body)}</div>
        <div class="links" style="margin-top:10px">
          <button class="small" data-open="${esc(n.id)}">Comments</button>
          ${n.ownerEmail === email ? `<button class="small" data-del="${esc(n.id)}">Delete</button>` : ""}
        </div>
        <div data-comments="${esc(n.id)}" style="display:none"></div>
      </article>`).join("")
      : '<div class="empty">No notes here yet. Write your first one on the left.</div>';
    el.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => {
      if (!confirmClick(b, "Delete note?")) return;
      try { await deleteDoc(doc(db, "notes", b.dataset.del)); toast("Note deleted."); } catch (err) { toast(errText(err), true); }
    });
    el.querySelectorAll("[data-open]").forEach(b => b.onclick = () => toggleComments(b.dataset.open));
  };
  const sub = (q, mapFn) => routeSubs.push(onSnapshot(q, snap => { snap.docs.forEach(d => byId.set(d.id, { id: d.id, ...d.data(), _t: tsOf(d.data()) })); paint(); }, e => { const el = $("#noteList"); if (el && !byId.size) el.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; }));
  sub(query(collection(db, "notes"), where("ownerEmail", "==", email)), null);
  sub(query(collection(db, "notes"), where("visibility", "==", "public")), null);
  sub(query(collection(db, "notes"), where("sharedWith", "==", email)), null);
  $("#noteTabs").onclick = ev => {
    const b = ev.target.closest("button[data-t]"); if (!b) return; tab = b.dataset.t;
    document.querySelectorAll("#noteTabs button").forEach(x => x.classList.toggle("on", x === b)); paint();
  };
  $("#nVis").onchange = e => { $("#nToWrap").style.display = e.target.value === "shared" ? "" : "none"; };
  $("#noteF").onsubmit = ev => { ev.preventDefault(); run(ev.target.querySelector("button[type=submit]"), async () => {
    const vis = $("#nVis").value;
    const sharedWith = vis === "shared" ? $("#nTo").value.trim().toLowerCase() : null;
    if (vis === "shared" && !/^\S+@\S+\.\S+$/.test(sharedWith || "")) return toast("Type the email of the person you're sharing with.", true);
    if (vis === "shared" && sharedWith === email) return toast("That's you — pick Private instead.", true);
    try {
      await addDoc(collection(db, "notes"), { title: $("#nTitle").value.trim(), body: $("#nBody").value.trim(), visibility: vis, sharedWith, ownerEmail: email, ownerName: myName || email, createdAt: serverTimestamp() });
      $("#noteF").reset(); $("#nToWrap").style.display = "none"; toast("Note saved.");
    } catch (err) { toast(errText(err), true); }
  }); };
  function toggleComments(noteId) {
    const wrap = document.querySelector(`[data-comments="${CSS.escape(noteId)}"]`); if (!wrap) return;
    if (wrap.style.display !== "none") { wrap.style.display = "none"; wrap.innerHTML = ""; return; }
    wrap.style.display = "";
    wrap.innerHTML = `<div class="empty">Loading comments…</div>
      <form class="commentform" data-cform="${esc(noteId)}"><input maxlength="1000" required placeholder="Comment on this note…" aria-label="Comment"><button class="hot">Post</button></form>`;
    const listEl = document.createElement("div"); listEl.dataset.clist = noteId; wrap.prepend(listEl);
    const unsub = onSnapshot(query(collection(db, "notes", noteId, "comments"), orderBy("createdAt", "asc")), snap => {
      const items = snap.docs.map(d => d.data());
      listEl.innerHTML = items.length ? items.map(c => `<div class="comment"><b>${esc(c.authorName || c.authorEmail)}</b> <small>${c.createdAt && c.createdAt.toDate ? esc(c.createdAt.toDate().toLocaleString()) : ""}</small><br>${esc(c.text)}</div>`).join("") : '<div class="empty">No comments yet — be the first.</div>';
      const f = wrap.querySelector("form[data-cform]");
      if (f && !f.dataset.wired) { f.dataset.wired = "1"; f.onsubmit = ev => { ev.preventDefault(); const inp = f.querySelector("input"); run(f.querySelector("button"), async () => {
        try { await addDoc(collection(db, "notes", noteId, "comments"), { text: inp.value.trim(), authorEmail: email, authorName: myName || email, createdAt: serverTimestamp() }); inp.value = ""; }
        catch (err) { toast(errText(err), true); }
      }); }; }
    }, e => { listEl.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; });
    routeSubs.push(unsub);
  }
}

/* ---------- ADMIN (as before) ---------- */
function renderAdmin() {
  $("#view").innerHTML = `
    <h2>Admin</h2><p class="sub">Who is allowed in</p>
    <div class="grid2">
      <div class="card flush"><h3>Access requests <small id="rc"></small></h3><div id="reqs"><div class="empty">Loading…</div></div></div>
      <div class="card flush"><h3>Approved people</h3>
        <form id="addf" class="inline" style="margin-top:0"><input id="aem" type="email" placeholder="email to approve" required><button class="hot">Approve</button></form>
        <div id="allow"><div class="empty">Loading…</div></div>
      </div>
    </div>
    <p class="note">Only people on this list can see anything. Removing someone doesn't delete their projects, it just locks them out. Your own account can't be removed or demoted.</p>`;
  const reqEl = $("#reqs"), allowEl = $("#allow"); let allowed = [];
  const approve = async em => {
    const b = writeBatch(db);
    if (!allowed.some(a => a.email === em)) b.set(doc(db, "allowlist", em), { email: em, role: "member", addedBy: email, addedAt: serverTimestamp() });
    b.delete(doc(db, "access_requests", em)); await b.commit();
  };
  routeSubs.push(onSnapshot(collection(db, "access_requests"), snap => {
    const items = snap.docs.map(d => d.data()).sort((a,b) => a.email.localeCompare(b.email));
    $("#rc").textContent = items.length ? `(${items.length})` : "";
    reqEl.innerHTML = items.length ? items.map(r => `<div class="row"><div class="grow"><b>${esc(r.email)}</b>${r.name ? `<small>${esc(r.name)}</small>` : ""}</div>
      <button class="small ok" data-act="approve" data-email="${esc(r.email)}">Approve</button><button class="small" data-act="dismiss" data-email="${esc(r.email)}">Dismiss</button></div>`).join("") : '<div class="empty">No one waiting.</div>';
  }, e => { reqEl.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; }));
  routeSubs.push(onSnapshot(collection(db, "allowlist"), snap => {
    allowed = snap.docs.map(d => d.data()).sort((a,b) => a.email.localeCompare(b.email));
    allowEl.innerHTML = allowed.map(a => { const self = a.email === email; return `<div class="row">
      <div class="grow"><b>${esc(a.email)}</b>${a.addedBy && a.addedBy !== a.email ? `<small>added by ${esc(a.addedBy)}</small>` : ""}</div>
      <span class="badge ${a.role}">${esc(a.role)}</span>
      ${self ? "" : `<button class="small" data-act="role" data-email="${esc(a.email)}" data-role="${a.role === "admin" ? "member" : "admin"}">${a.role === "admin" ? "Make member" : "Make admin"}</button><button class="small" data-act="remove" data-email="${esc(a.email)}">Remove</button>`}</div>`; }).join("") || '<div class="empty">Nobody yet.</div>';
  }, e => { allowEl.innerHTML = `<p class="msg bad">${esc(errText(e))}</p>`; }));
  reqEl.onclick = async ev => { const b = ev.target.closest("button[data-act]"); if (!b) return;
    try { if (b.dataset.act === "approve") { await approve(b.dataset.email); toast(`${b.dataset.email} approved.`); } else await deleteDoc(doc(db, "access_requests", b.dataset.email)); }
    catch (err) { toast(errText(err), true); } };
  allowEl.onclick = async ev => { const b = ev.target.closest("button[data-act]"); if (!b) return;
    try {
      if (b.dataset.act === "role") await updateDoc(doc(db, "allowlist", b.dataset.email), { role: b.dataset.role });
      else if (b.dataset.act === "remove") { if (!confirmClick(b)) return; await deleteDoc(doc(db, "allowlist", b.dataset.email)); toast(`${b.dataset.email} removed.`); }
    } catch (err) { toast(errText(err), true); } };
  $("#addf").onsubmit = async ev => { ev.preventDefault();
    const em = $("#aem").value.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(em)) return toast("That email doesn't look right.", true);
    if (allowed.some(a => a.email === em)) return toast("Already approved.");
    try { await approve(em); $("#aem").value = ""; toast(`${em} approved.`); } catch (err) { toast(errText(err), true); } };
}
