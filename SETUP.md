# SONG POOL v10 — setup & update

**What's new in v10:**
- **Tap anyone to view their profile** — display names (and avatars in most
  rows) in Friends search, your friends list, friend requests, project Team
  rows, chat headers/thread stamps and note authors are now links to that
  person's public profile page (`#/profile/<email>`): banner, avatar, blue
  tick, bio, location + Main link in the facts line, social icons — plus a
  **Message** button, **Add friend / Accept** when relevant, and an admin
  **Verify** shortcut. In Messages the thread list keeps its chat button;
  the little avatar beside it opens the profile.
- **DM Share dropdown (projects + notes)** — the old Send-project bar is
  gone. Inside any chat, **⇪ Share a project or note…** opens a menu with
  **Projects** (sends as editor, as before) and **Notes** (your notes +
  public ones). Sending a note flips it to shared-with-them — drafts
  publish — and drops a tappable note card into the chat preview thread.
- **Verify your own account** — as an admin you can now tick yourself:
  Admin → Verify accounts search shows **Verify ✓** for you too, and your
  profile pill menu (top right) has a **Verify my account** row. Regular
  members still can't grant themselves a tick; the rules enforce that.
  (The v10 rules file is comment-only — logic unchanged — publish it anyway
  so what's deployed matches this download.)
- **Main link in ONE spot** — it was rendering twice on your profile
  (under your email *and* in the facts line). Now it lives only in the
  facts line at the bottom, beside location and member status.
- **What's New restyle** — no more thick white border: slim 1px edge, acid
  halo, gradient head, acid bullet markers, and a tidy bottom-right Got it.
  Plus a drag fix: selecting text in the Edit profile modal (or What's
  New) and releasing the mouse outside no longer closes it — only a clean
  click outside does.

**What's new in v9.1 (carried over):**
- **Blue verified tick** — admins (and you as site owner) get a new
  **Admin → Verify accounts** tab: search by display name or email, hit
  **Verify ✓**, and that account shows a blue tick beside its name
  everywhere (top-right pill, profile page, Friends, Messages threads,
  project Team). **Remove tick** takes it away. Only admins can grant it —
  the `firestore.rules` enforce that a normal profile save can never set
  or strip `verified`, so **publish the new rules for this one**.
- **Unique display names** — like a @ handle, only one person can own an
  exact name (case-insensitive). Saving a taken name shows a clear error
  and writes nothing; names containing `@` are rejected too (that's the
  email field). Existing duplicate names keep working until someone
  re-saves — whoever saves first keeps the name.

**What's new in v9 (carried over):**
- **Profile polish pack** — the divider under your email in the profile
  popover and banner is now a thin hairline (it was a heavy 2px ink line).
  Socials render as **real brand logos** (Instagram, TikTok, X, YouTube,
  SoundCloud, Spotify, website) with your @handle beside them on your profile
  page — tap an icon to open that profile. Saving your profile now repaints
  the profile page live, so new socials show **immediately, no refresh**.
  The **SIGN-IN provider label is gone** from the profile facts line.
- **Main link actually shows now** — v8 only rendered values starting with
  `https://`, so a bare domain like `instagram.com/@you` silently vanished.
  It now accepts a full URL or a bare domain and renders as a clickable
  link (⤴ icon + real address) in the profile facts + under your email in
  the editor preview.
- **What's New patch notes** — a modal listing release notes pops up once
  per browser after each update (dismiss with Got it), and stays reachable
  anytime from your profile pill (top right → **What's New**). To add notes
  for a future release, edit the `WHATS_NEW` list near the top of `app.js`
  and bump `APP_VERSION`.
- v9 itself needed no rules change; **v9.1 does** (the verified-tick guard).

**What's new in v8 (carried over):**
- **Deleting a note now drops it instantly** — deleting a note used to leave the
  card on screen until you refreshed the page (the app only ever *added* notes
  from its realtime listeners). Each listener now rebuilds its own lane, so
  deletes, unshares and visibility changes update the list live. Delete also
  removes the note's comments first, and the rules check ownership
  case-insensitively — older notes created via Google sign-in could carry a
  capitalised `ownerEmail` and lock the owner out of their own delete.
  **Publish the new `firestore.rules`** for this one.
- **Public notes get a real share link** — make a note public and its card shows
  a copyable link (`…/#/notes/<id>`) with a **Copy link** button; the Share
  panel shows it too, and *Make public* copies it for you automatically.
  Anyone approved who opens the link lands on the Notes page with that note
  scrolled into view and highlighted. It still needs a sign-in + allowlist —
  the link is a shortcut, not a back door.
- **Profile socials that actually show** — Edit profile now has @handle fields
  for Instagram, TikTok, X, YouTube, SoundCloud, Spotify and a website. Filled
  ones appear as clickable icons on your profile page (and in your Friends
  list row), with the @handle beside them on the profile page. Paste a full URL
  instead of a handle if you prefer — either works. The lone **Main link**
  field still shows in the profile facts line.
- **Name/email spacing fixed** — display name and email were crushed together
  in the top-right pill, the profile popover, the profile page head and friend
  rows. They now stack with proper breathing room everywhere.


You need: a Google account, a GitHub account, and these 6 files:
`index.html`, `style.css`, `app.js`, `firebase-config.js`, `firestore.rules`, `SETUP.md`.

**What's new in v7 (this update):**
- **Share a note AFTER creating it** — your own note cards now have a **Share**
  button. Just tap
  **Share** on any of your notes, search a person by display name or email
  (avatars shown), and tap them — the note becomes shared with just that
  person, live in their **Shared with me** tab. The same panel shows who it's
  currently shared with (with **Unshare**), plus **Make public** / **Make
  private**, and an **Open in Messages** shortcut. Works on drafts too
  (sharing one publishes it as a shared note).
- **Deleting a note now works** — the old rules read `request.resource`
  (which is null on a delete), so *every* note delete was denied with
  "Not allowed". Split into separate update/delete rules; owners can delete
  their notes (and remove comments on them). **Publish the new
  `firestore.rules`** for this one too — code alone can't change it.
- **Profile revamp** — top-right pill dropdown gets a completeness meter and
  quick-jump rows (Edit profile / View profile / Friends / Messages / Notes).
  The editor now has a **live preview** (banner + pill as you type), an
  **avatar accent colour** picker (your initials get a coloured background
  when you have no picture; acid lime is the house default), a **Remove
  banner** button, and a **completeness bar**. The Profile page itself adds a
  stats strip — completeness %, projects, notes and messages counts — plus
  your role badge and sign-in provider, and an inline "add a bio" prompt when
  your bio is empty. Existing profiles (picture/banner/bio) carry over.

**What's new in v6 (previous update):**
- **Messages "Not allowed" FIXED** — the conversation list rule demanded proof of
  the doc ID, which a list query physically cannot provide, so Firestore denied the
  whole pane. The rule now only requires "you are a participant" (provable from the
  query itself). **You MUST publish the new `firestore.rules`** for this fix to apply —
  code alone can't change it. Firebase → Firestore → Rules → paste all → Publish.
- **EXAMPLE demo project** — name a project `EXAMPLE` (or hit "Load EXAMPLE demo" on
  the Projects page) and it seeds a 20-track demo pool with 12 tracks chosen (Keep),
  6 Maybe, 2 Cut, plus a mock "Launch checklist". The old Projects tip no longer
  pushes you to name things PEREGRINE. (PEREGRINE still seeds your real 12 tracks
  silently if you create one — existing PEREGRINE projects are untouched.)
- **Editable checklists** — every project page now has an Edit checklist button:
  retitle the checklist, add/edit/delete items. Title + progress (n/m done) show at
  the top of the card. Owners save live; editors' edits land in the approval tray.
- **Editable split rules** — "Edit split rules" under the Split rules card: artist
  name, artist % solo, artist % with feature, feature %. Producers always take the
  rest, live preview shows the math, and every track's Splits column + "Who's on
  what" update instantly. Owners save live; editors propose via the tray.
- **Notes FIXED + revamped** — Save used to silently do nothing (the handler looked
  up a `button[type=submit]` that didn't exist and threw before any write). Notes now
  also support: **edit, pin, search, tags (clickable), category, attach to a project,
  and Drafts** (a private "not finished" state under its own tab, publish when ready).
- **Send files in DMs** — the 📎 button next to the message box attaches a file to
  your chat. Images resize automatically and show inline; audio/text files up to
  ~700 KB download from the chat. Bigger files get a clear error toast instead of
  a silent failure (Firestore stores the file inside the message, ~1 MB doc cap).

**What's new in v5 (previous update):**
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


Features (unchanged):
- **Project page**: live PEREGRINE-style tracklist, meters, splits, checklist.
- **Team**: owner invites by email, editor/viewer roles with avatars. Editors propose changes;
  the owner approves them in the **approval tray** before anything hits the pool.
- **Friends**: search approved users by name/email, send/accept friend requests.
- **Messages**: DM a friend (avatars in thread list + chat header, names tap
  through to that person's profile). Inside a chat, **⇪ Share** sends a
  project (as editor) or a note from one dropdown.
- **Notes**: private, public, or shared with one person — with comments.

---

## If you already have v1–v9 set up — the short update path (5 minutes)

1. **GitHub**: open your `song-pool` repo → **Add file → Upload files** →
   drag in all 6 files from `song-pool-v10` → **Commit changes**.
   (Same filenames — they replace the old ones. Make sure it's
   `firebase-config.js`, not `firebase-config (1).js`.)
2. **Firebase rules — keep in sync.** v10's rules logic is unchanged
   (v9.1 comment block updated) — publish anyway so the deployed copy
   matches this download exactly: open `firestore.rules`, make sure
   `you@example.com` near the top is still YOUR email, then Firebase
   console → Firestore Database → Rules → select all → paste → **Publish**.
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
3. Click **Load EXAMPLE demo** (or create a project named **EXAMPLE**) → it opens with
   a 20-track demo pool (12 chosen), a mock checklist, and live meters/splits.
   Try **Edit checklist** (retitle it, add an item) and **Edit split rules**
   (change the artist % — watch every Splits cell update). Then delete the EXAMPLE
   project when you're done looking. (Creating **PEREGRINE** still seeds your real
   12 tracks + checklist.) Edit a title, flip Keep/Maybe/Cut — watch the acid
   `SAVED n/n` stamp. Drag a column edge to resize it; double-click resets.
4. **The add-a-person test:** in a private/incognito window sign in with a second
   email → "Request access". As owner, **Admin → Approve**. Refresh the other window; they should get in.
5. In PEREGRINE: **Team → Invite** the second account as **Editor**. In their window,
   edit a song and add one — both say "waiting for approval". As owner, the
   **approval tray** shows them; approve one, reject one.
6. **Friends**: search for the other account by part of their display name and by part of
   their email — both should find them, with their profile picture. **Add friend**;
   accept it from the other window. Friends list should show avatars.
7. **Messages + profiles**: the conversation list should load (not "Not allowed",
   not stuck). Open a chat (avatar in the header), send a message, then tap
   **⇪ Share** — the dropdown lists your projects (pick one; it should appear
   in their project list as editor) and your notes (pick one; they get a
   tappable note card in the chat, and the note shows under their
   "Shared with me"). Then tap **📎**, attach a photo (it should show inline
   in the chat) and a small audio/text file (it should appear as a download
   link). A file over ~700 KB should explain itself with a toast, not fail
   silently. Tap the other person's **name in the chat header** (or the small
   avatar beside a thread) — their public profile should open with Message +
   Add friend buttons. In a fresh look, also tap a name in Friends search /
   friends list and a Team row on a project.
8. **Notes**: write a private note and **Save** — it must appear in the list with a
   toast. Pin it, edit it, add tags, set a category, link it to a project, search for
   a word in it. Save one as a **Draft** (check the Drafts tab), then Publish it.
   Write a public one and one shared with the other account. Comment on their note.
   Then, on a private note of yours, tap **Share** (no editing needed): search
   the other account by name, tap them — it should disappear from your private
   view as "shared with …" and show up in their **Shared with me** tab. Unshare
   it from the same panel and confirm it's private again. On the public note,
   **Copy link**, paste it into a new tab — you should land back on Notes with
   that note highlighted. Finally **Delete** a throwaway note of yours — it
   should vanish from the list immediately (no refresh, no "Not allowed").
   Then check your profile: Edit profile → fill in an Instagram **@handle** →
   Save → **View public profile** — the IG icon should sit under your email and
   open your Instagram. Name and email should now have clear space between them.
   Also while you're in Edit profile: start dragging to select text and
   release the mouse *outside* the modal — it should stay open with your
   selection intact. **Admin → Verify accounts:** search your own email —
   **Verify ✓** should be offered on your own row now, and the blue tick
   appears beside your name everywhere.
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
- Creating a project named **EXAMPLE** (any casing) seeds a 20-track demo pool (12 chosen) + mock checklist exactly once. Creating **PEREGRINE** seeds your real 12 tracks + checklist exactly once. Other projects start empty.
- Viewers can read the pool, checklist and team. Only editors propose changes; only the owner applies them.
