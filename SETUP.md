# SONG POOL v5 — setup & update guide

You need: a Google account, a GitHub account, and these 6 files:
`index.html`, `style.css`, `app.js`, `firebase-config.js`, `firestore.rules`, `SETUP.md`.

**What's new in v5 (this update):**
- **Full underground redesign** — near-black charcoal, acid-lime accent, harsh borders,
  grain + scanline texture, Space Grotesk / JetBrains Mono type. The PEREGRINE page keeps
  the layout you liked (big title → meters → tools → tracklist → checklist/splits → team),
  now with drag-to-resize columns.
- **Profile lives top-right** — click your avatar pill (top-right) → **Edit profile**:
  display name, bio, location, link, profile picture and banner image (paste a URL or
  upload a file; uploads are resized in your browser). **View public profile** shows the
  banner + avatar + bio card friends/teammates see.
- **Friends is its own section** (renamed from People, old `#/people` links still work).
  Search matches **display name OR email** with live suggestions as you type, and every
  result/friend/request/DM/team row shows the person's profile picture (initials fallback).
  Profile settings are **not** in Friends anymore.
- **Carried-over v4 fixes**: DM conversation list no longer stalls on "Loading…"
  (no composite-index query), emails are no longer shown twice under a display name,
  tracklist columns resize by dragging their edge, neutral notes placeholder.
- **Rules unchanged in logic** — no new Firebase setup needed for v5. If you already
  published the v3 rules you can skip that step this time.

Features (unchanged):
- **Project page**: live PEREGRINE-style tracklist, meters, splits, checklist.
- **Team**: owner invites by email, editor/viewer roles with avatars. Editors propose changes;
  the owner approves them in the **approval tray** before anything hits the pool.
- **Friends**: search approved users by name/email, send/accept friend requests.
- **Messages**: DM a friend (avatars in thread list + chat header), **Send project** shares as viewer/editor.
- **Notes**: private, public, or shared with one person — with comments.

---

## If you already have v1–v4 set up — the short update path (5 minutes)

1. **GitHub**: open your `song-pool` repo → **Add file → Upload files** →
   drag in all 6 files from `song-pool-v5` → **Commit changes**.
   (Same filenames — they replace the old ones. Make sure it's
   `firebase-config.js`, not `firebase-config (1).js`.)
2. **Firebase rules**: logic is unchanged from v3 — if you already published
   the v3/v4 rules you can skip this. (Fresh installs: change `you@example.com`
   in `firestore.rules` to your own email, then Firebase → Firestore → Rules →
   paste all → Publish.)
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
   with the new underground look and **Friends / Messages / Notes / Admin** in the top bar,
   plus your avatar pill top-right.
2. Click the top-right pill → **Edit profile**: set a display name, bio, location, link,
   paste/upload a profile picture and a banner, Save. Then **View public profile** —
   banner + avatar + bio should show. Your Google photo carries over automatically if set.
3. Create a project named **PEREGRINE** → it opens in the original layout,
   pre-loaded with your 12 tracks and checklist. Edit a title, flip Keep/Maybe/Cut —
   watch the acid `SAVED n/n` stamp. Drag a column edge to resize it; double-click resets.
4. **The add-a-person test:** in a private/incognito window sign in with a second
   email → "Request access". As owner, **Admin → Approve**. Refresh the other window; they should get in.
5. In PEREGRINE: **Team → Invite** the second account as **Editor**. In their window,
   edit a song and add one — both say "waiting for approval". As owner, the
   **approval tray** shows them; approve one, reject one.
6. **Friends**: search for the other account by part of their display name and by part of
   their email — both should find them, with their profile picture. **Add friend**;
   accept it from the other window. Friends list should show avatars.
7. **Messages**: open a chat (avatar in the header), send a message, then **Send project**
   (pick a fresh project, share as viewer) — it should appear in their project list.
   The conversation list should load (not stick on "Loading…").
8. **Notes**: write a private note, a public one, and one shared with the other
   account. Comment on their note from your window.
9. Resize the browser / try your phone: everything should reflow cleanly,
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
