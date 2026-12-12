# SONG POOL v4 — setup & update guide

**What's new in v4 (this update — the touch-ups from Claude's screenshot pass):**
- **Messages list stuck on "Loading…" — FIXED.** The conversations query asked
  Firestore to sort by `updatedAt` server-side, which needs a composite index
  that was never created, so it errored silently forever. v4 sorts in the
  browser instead (no index, no Firebase console visit needed) and now shows a
  real error message if loading ever fails again.
- **DM header showed the email twice** (name line + same email underneath) —
  now the email only appears when it's different from the display name.
  Same fix applied to thread list, friends list and friend requests.
- **Tracklist columns are resizable.** Drag any column's right edge in the
  header to make it wider/narrower (Track, Producer(s), Feature, BPM, Key,
  Length, Status, Pick, Splits). Widths save in your browser; double-click an
  edge to reset that column. The table no longer squeezes columns off-screen.
- **Notes title placeholder** no longer says "Chorus idea for DUCK" — neutral
  "Give your note a title…".

Everything else is unchanged from v3: same dark studio look, same PEREGRINE
layout, approval tray for editors, People/friends, send-project DMs, notes.

You need: a Google account, a GitHub account, and these 6 files:
`index.html`, `style.css`, `app.js`, `firebase-config.js`, `firestore.rules`, `SETUP.md`.

**What's new in v3 (this update):**
- **Brand-new look** — dark studio theme, falcon-orange accent, clean rounded cards.
  The PEREGRINE project page keeps the exact layout you liked
  (big title → meters → tools → tracklist table → checklist/splits → team),
  just prettier and easier to scan. No more cramped newspaper-y styling.
- **"Not allowed" when adding a person — FIXED.** The old rules only let you
  create *your own* allowlist entry, so approving/adding anyone else was denied.
  The new `firestore.rules` lets admins approve other people, lets editors update
  project teams (so "Send project" works), and fixes friend-request accept/decline.

Features (unchanged from v2, all working against the new rules):
- **Project page**: live PEREGRINE-style tracklist, meters, splits, checklist.
- **Team**: owner invites by email, editor/viewer roles. Editors propose changes;
  the owner approves them in the **approval tray** before anything hits the pool.
- **People**: search approved users by name/email, send/accept friend requests.
- **Messages**: DM a friend, and **Send project** shares a project as viewer/editor.
- **Notes**: private, public, or shared with one person — with comments.

---

## If you already have v3 set up — the short update path (5 minutes)

1. **GitHub**: open your `song-pool` repo → **Add file → Upload files** →
   drag in all 6 files from `song-pool-v4` → **Commit changes**.
   (Same filenames — they replace the old ones. Make sure it's
   `firebase-config.js`, not `firebase-config (1).js`.)
2. **Firebase rules**: v4 rules are unchanged from v3, so if you already
   published the v3 `firestore.rules` you can skip re-publishing. If you
   never did (or aren't sure), open `firestore.rules`, make sure your own
   email is in it where `you@example.com` was (all lowercase), then
   Firebase Console → **Firestore Database → Rules** → delete everything
   in the box → paste the whole file → **Publish**.
3. Hard-refresh the site (Ctrl+Shift+R). Done — no new Firebase project needed,
   your existing projects, team and notes carry over.

Then run the test in §8 below. If you still see "Not allowed" on any step,
the rules almost certainly weren't published — re-do step 2 and tell me
which numbered test step fails.

## First-time setup (only if you're starting from scratch)

### 1. Make the Firebase project
1. Go to **console.firebase.google.com** and sign in with Google.
2. **Create a project** (or "Add project"). Name it anything, e.g. `song-pool`.
3. Turn **Google Analytics off**. Click Create.

### 2. Turn on logins
1. Left menu: **Build → Authentication → Get started**.
2. **Sign-in method** tab:
   - Click **Google**, switch Enable on, pick your email as the support email, Save.
   - Click **Email/Password**, switch the first toggle on (leave "Email link" off), Save.

### 3. Create the database
1. Left menu: **Build → Firestore Database → Create database**.
2. Pick a location close to you. **This can't be changed later.** `australia-southeast1` (Sydney) is a good pick.
3. Choose **Start in production mode**, then Create.

### 4. Add the security rules
1. Open `firestore.rules` in Notepad.
2. Near the top, change `you@example.com` to **your own email, lowercase**.
3. In Firebase: **Firestore Database → Rules** tab. Delete everything in the box, paste the whole file in, click **Publish**.

### 5. Connect the site to Firebase
1. Firebase: click the **gear icon → Project settings**.
2. Scroll to **Your apps**, click the **web icon `</>`**, give it a nickname, register it. (Skip the hosting checkbox.)
3. Copy the values from the `firebaseConfig = { ... }` block it shows.
4. Open `firebase-config.js` in Notepad and put those values in. Save.
   - You can also change `APP_NAME` there.

### 6. Put it on GitHub Pages
1. On github.com: **New repository**. Name it e.g. `song-pool`. Set it to **Public**.
2. **Add file → Upload files**, drag in all 6 files, **Commit changes**.
3. Repo **Settings → Pages**: Source **Deploy from a branch**, Branch **main**, folder **/ (root)**, Save.
4. Wait about a minute. Your site will be at `https://YOUR-GITHUB-USERNAME.github.io/song-pool/`.

### 7. Let Firebase trust your site address
1. Firebase: **Authentication → Settings → Authorized domains → Add domain**.
2. Add `YOUR-GITHUB-USERNAME.github.io` (just that — no `https://`, no repo name).

---

## 8. Test it (do this after updating — covers the bug you hit)

1. Open your site, sign in with the owner email. You should land on "Your projects"
   with the new dark look and **People / Messages / Notes / Admin** in the top bar.
2. Create a project named **PEREGRINE** → it opens in the original layout,
   pre-loaded with your 12 tracks and checklist. Edit a title, flip Keep/Maybe/Cut —
   watch the orange `SAVED n/n` stamp.
3. **The add-a-person test:** in a private/incognito window sign in with a second
   email → "Request access". As owner, **Admin → Approve**. (v2 failed here with
   "Not allowed" — v3 rules fix it.) Refresh the other window; they should get in.
4. In PEREGRINE: **Team → Invite** the second account as **Editor**. In their window,
   edit a song and add one — both say "waiting for approval". As owner, the
   **approval tray** shows them; approve one, reject one.
5. **People**: set your display name, search for the other account, **Add friend**;
   accept it from the other window.
6. **Messages**: open a chat, send a message, then **Send project** (pick a fresh
   project, share as viewer) — it should appear in their project list.
7. **Notes**: write a private note, a public one, and one shared with the other
   account. Comment on their note from your window.
8. Resize the browser / try your phone: everything should reflow cleanly,
   the tracklist scrolls sideways on small screens instead of breaking.

If any step fails, tell me the step number + any red text. "Not allowed" =
rules not published (re-do the update path step 2). A blank/forever-loading
page usually means the GitHub Pages deploy is still running — wait a minute
and hard-refresh.

## Notes
- Email sign-ups must click a verification link before they can do anything. Google sign-ins are already verified.
- Verification emails can land in spam the first time.
- Firebase's free plan (Spark) is plenty for a team this size. No card needed.
- Creating a project named **PEREGRINE** (any casing) seeds the original 12-track pool + checklist exactly once. Other projects start empty.
- Viewers can read the pool, checklist and team. Only editors propose changes; only the owner applies them.
