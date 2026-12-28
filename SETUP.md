## v34.15.0: The tour

`tour.js` is the walkthrough. It comes up by itself only on a device that has never shown Song Pool before, in place of What's New.

## v34.14.0: Swap a single's audio

`single-swap.js` puts new sound under a single and its post. Publish `firestore.rules` before the site: it lets an author change only the audio (and cover) of their own song post, to a file in their own singles folder. The old file goes unless something else still uses it.

## v34.13.0: Feedback

The board is `#/feedback` (`feedback.js`, `feedback.css`, and `board.js`, which Studio shares). Publish `firestore.rules` before the site: it adds `feedback` and each member's `votes`. Admins set where something is, reply, and put two of the same together from its own page.

## v34.12.0

The Firestore rules change with this one (`from`, `len` and `kept` on a listing). They're already published.

Nothing to do.

Allow Studio's two addresses to fetch files: run the storage-cors.json step again (see To switch on song downloads).

## v34.11.0

**Rules:** new firestore.rules and storage.rules, both already published on 29 Dec 2026: the Market's listings, what each person has from it, and its files. New files: market.js, market.css, market-preview.js, lame.js (makes the MP3 previews) and its licence. To shut the Market for everyone but the owner, set `open` to false in site/market.

## v34.10.0

Alerts for being asked into a song in Studio. The privacy page says how shared songs work. No new rules.

## v34.9.0

**Rules:** new firestore.rules, already published on 28 Dec 2026: a game record for each person, runs other people can race, and the weekly challenge. New file: studio-link.js. Deleting an account removes all of it.

## v34.8.0
Songs made in Studio carry `made: "studio"` on their song, single and post. It's set when Studio sends one, or when an uploaded MP3 has Studio's name in it (`madeIn` in app.js). No rules changed.

# SONG POOL v34.7.0 - Studio has its own tab

**Rules:** the same as v33.0.0. New file: studio-tab.js.

# SONG POOL v34.6.0 - Get Song Pool and Studio for Windows

**Rules:** the same as v33.0.0. No new files. The Song Pool installer is a GitHub release (v1.0.1), and Studio's comes from Studio's own site.

# SONG POOL v34.5.0 - BPM and key fill themselves in, and Studio joins up

**Rules:** the same as v33.0.0. New files: tempo-key.js, song-ears.js, from-studio.js.

# SONG POOL v34.4.0 - Lyrics that glow, and a queue that flows

**Rules:** the same as v33.0.0. No new files.

# SONG POOL v34.3.1 - Lyrics you can read

**Rules:** the same as v33.0.0. No new files.

# SONG POOL v34.3.0 - Split, join and re-time lyrics

**Rules:** the same as v33.0.0.

**New file:** `lyric-lines.js` (splitting, joining and moving lines in the lyrics editor). It loads with the editor.

**The Worker changed too:** `lyrics/src/mend.js`. Run `wrangler deploy` in `lyrics/`.

# SONG POOL v34.2.0 - Lyrics that sync themselves

**Rules:** the same as v33.0.0.

**New files:** `lyric-ai.js` (the box in the lyrics editor), `vocals.js` (cuts the song up and sends it) and `lyric-sync.js` (matches what was heard to the lines). They load when the editor opens. `lyrics/` is a small Cloudflare Worker that does the listening; `lyrics/README.md` says how it works and how to put it live.

**Taken out:** the old transcriber that ran in the browser, with `listen.html` and `listen.js`. Nothing is downloaded from jsDelivr or Hugging Face any more.

# SONG POOL v34.1.0 - Albums, queue and sleep timer

**Rules:** the same as v33.0.0.

**New files:** `queue.js` (what plays next), `drag.js` (dragging rows, shared by playlists and the queue) and `listening.js` (the sleep timer and recently played). All three load with the app, so they're in `sw.js` and `index.html` too.

**Kept on the device only:** the recently played list, in this browser. The privacy page says so.

# SONG POOL v34.0.0 - Full songs and a new address

**Rules:** the same as v33.0.0.

**Song finder:** `songs/` is a small Cloudflare Worker that finds a song's video on YouTube. Its README has the steps. Its YouTube key is typed into Cloudflare and is never in this code. `FINDER` in `app.js` and `connect-src` in `index.html` hold its address, and `ORIGINS` in `songs/wrangler.toml` holds the site's.

**Address:** the site is at `songpool.app` (the `CNAME` file; keep it). After a change of address: add it to Firebase's authorised domains and to `ORIGINS`, and run the command for `storage-cors.json` again, or song downloads stay hidden.

**Privacy and terms:** `legal/privacy.html` and `legal/terms.html`. Keep them true when something new is added.

# SONG POOL v33.0.0 - Playlists and search

**Rules:** publish `firestore.rules` before the site goes live. It adds playlists (`users/<them>/playlists`), private to their owner until they put one on their profile. Storage rules are the same as before.

**Search:** Apple Music results come from Apple's free public search, asked straight from each person's device. There's no key and nothing to set up. Apple allows about 20 searches a minute for each connection. `index.html` allows `itunes.apple.com`.

# SONG POOL v32.9.0 - Your library

**Rules:** publish `firestore.rules` before the site goes live. It adds each person's private library (`users/<them>/library`), which nobody else can read, admins included. Storage rules are the same as before.

# SONG POOL v32.8.0 - Songs from anywhere

**Rules:** publish `firestore.rules` before the site goes live. The author of a post can now change its song name (120 characters), and new post titles have a limit. Storage rules are the same as before.

# SONG POOL v32.7.0 - More private by default

**Rules:** publish `firestore.rules` before the site goes live. While someone's "Show me as online" is off, their last-online time can be deleted but not saved. Storage rules are the same as before.

# SONG POOL v32.6.0 - 16 and over, and our own fonts

**Rules:** publish `firestore.rules` before the site goes live. A request to join now has to say the person is 16 or over. Storage rules are the same as before.

**Fonts:** they live in `fonts/`. To add one, see the top of `fonts/make.mjs`.

# SONG POOL v32.5.2 - New messages show up again

**Rules:** nothing to publish. They're the same as v32.4.0.

# SONG POOL v32.5.1 - Tidier note in Ember's chat

**Rules:** nothing to publish. They're the same as v32.4.0.

# SONG POOL v32.5.0 - Change your password

**Rules:** nothing to publish. They're the same as v32.4.0.

# SONG POOL v32.4.0 - Ember is marked as an AI

**Rules:** publish `firestore.rules` before this version. It adds Ember's switch and list, which only the owner can see. She stays off until the owner turns her on.

# SONG POOL v32.3.3 - More templates

**Rules:** no change since v32.3.0.

# SONG POOL v32.3.2 - Slimmer tags, easier templates

**Rules:** no change since v32.3.0.

# SONG POOL v32.3.1 - Tidier editor

**Rules:** no change since v32.3.0.

# SONG POOL v32.3.0 - Portfolio

**Rules:** firestore.rules adds portfolios and portfolioDrafts; storage.rules lets a member put a PDF up to 10 MB in their own page folder. Publish both before the site.

# SONG POOL v32.2.2 - Right artist

**Rules:** no change.

# SONG POOL v32.2.1 - Tidy up

**Rules:** no change.

# SONG POOL v32.2.0 - Security check

**Rules:** publish `firestore.rules` and `storage.rules` BEFORE uploading the site. `storage-cors.json` is applied.

# SONG POOL v32.1.1 - Phone app fixes

**Rules:** no change.

# SONG POOL v32.1.0 - Calls, and ready for phones

**Rules:** publish `firestore.rules` BEFORE uploading the site. See `phone/README.md` for building the phone apps.

# SONG POOL v32.0.0 - Works offline

**Rules:** no change.

**To switch on song downloads (once):** in Google Cloud Shell, with `storage-cors.json` uploaded there, run `gcloud storage buckets update gs://song-pool.firebasestorage.app --cors-file=storage-cors.json`. The Download buttons appear by themselves after that.

# SONG POOL v31.9.0 - Your own page

**Rules:** publish `firestore.rules` AND `storage.rules` BEFORE uploading the site. Upload the new `u` folder too.

# SONG POOL v31.8.0 - A page for every song

**Rules:** publish `firestore.rules` BEFORE uploading the site. `storage.rules` has not changed.

# SONG POOL v31.7.0 - Emails stay private

New accounts get a private ID. Existing accounts keep working exactly as they are.

**Rules:** publish `firestore.rules` AND `storage.rules` BEFORE uploading the site.

# SONG POOL v31.6.0 - Safer Song Pool

Report, reserved handles, account deletion.

**New file:** `safety.js`. Upload it with the rest.

**Rules:** publish `firestore.rules` BEFORE uploading the site. Without them, changing a handle, resharing and Report don't work.

# SONG POOL v31.5.0 - a wider profile

Profiles have three columns on a computer, two on a small laptop and one on a phone.

**New file:** `profile-side.js`. Upload it with the rest. Without it the cards on the right are missing.

**Rules:** no changes.

# SONG POOL v31.4.1 - note pop-up fix

The pop-up from a feedback dot stays inside the seek line. No rules changes.

# SONG POOL v31.4.0 - new player and album view

**What's new:** the player is rebuilt (the strip, the full screen, queue, lyrics and feedback), and every project has an Album view next to the Details table. Which view someone picked is kept in their browser.

**New files:** `player.css` and `album-view.js`. Upload them with the rest. Without `player.css` the player has no styling; without `album-view.js` projects show Details only.

**Rules:** no changes.

# SONG POOL v31.3.1 - the For you feed

**What's new:** the Feed has three tabs. For you is ranked for each person, Following is your people, and Newest is everyone in time order. Suggestions say why they're there and have a Follow button. *Not interested* on posts, and a Clear button in Settings.

**New file:** `for-you.js`. Upload it with the rest. If it's missing, For you falls back to newest first.

**Rules:** no changes. What For you learns is kept in the browser, not in the database. New profiles now store the day they joined (`joinedAt`), so new people can be given a fair turn.

# SONG POOL v31.2.1 - project invites and a tidy-up

**What's new:** people are invited to a project and join when they accept. A pass over every screen in all eight fonts, on phone and computer. Avatar accents rebuilt. Lists update in place instead of being redrawn.

**Rules (publish `firestore.rules` BEFORE uploading the site):**
- Nobody can be put into a project, not even by its owner. An owner or project admin writes an invite to `users/{them}/invites/{project}` and lists it on the project (`invited`: who, and as what). Accepting uses the invite up and adds only that person, only in the role they were offered. Only the owner can offer Admin. Everyone who was already in a project stays in it.
- A new project starts with only its owner in it.
- The OWNER tag (`owner: true` on a profile) can only be on the site owner's own profile.
- Sign-in emails with capitals now match their lower-case profile.

Until someone's browser has loaded this version, its old Invite button will say it doesn't have permission. Reloading fixes it. `storage.rules` is unchanged from v31.0.1.

# SONG POOL v31.2.0 - profiles and alerts

**What's new:** new profile layout (banner behind the picture, social icons only), a rewritten profile editor, rebuilt alerts with working switches, mutes and blocks, and play buttons that respond to the first press.

**New file:** `alerts.js` (sending, taking back and listing alerts). It sits next to `app.js`.

**Rules (publish `firestore.rules` BEFORE uploading the site):** the off switches, mutes and blocks are now checked by the database, so nobody can get around them. An alert has to be one of eight kinds, come from the person who sent it, and stay short. The person who sent an alert can take it back. `storage.rules` is unchanged from v31.0.1.

# SONG POOL v31.1.2 - song posts stay put

**Fixed:** opening your own profile could delete song posts you'd just made from the feed, and could delete project posts if the project list failed to load. The app no longer deletes posts by itself. Only deleting the project, the single or the post does that. A post left behind by something deleted is hidden from others, and shows on your own page with a Delete button.

No rules changes and no new files. Files changed: `app.js`, `index.html`, `sw.js`.

# SONG POOL v31.1.1 - updates

**What's new:** Song Pool offers a Refresh when a newer version goes live while it's open, and Settings has a "Check for updates" button. It compares the `?v=` on `app.js` with the live `index.html`, so keep changing those numbers every release.

**New files:** `updates.js` (the check), `scroll-hint.js` (arrows when the tracklist runs off the side, now that scroll bars are hidden) and `desktop-signin.js` (lets the Windows app sign in with Google through a normal browser). All sit next to `app.js`. No rules changes.

# SONG POOL v31.1.0 - the feed

**What's new:** the feed is the main page (`#/`); projects moved to `#/projects`. Posts can be edited, linked to (`#/post/<id>`), filtered, and played in order. The tracklist's remove button stays in view.

**Also new:** a cleaner look across every page, drawn icons in place of emoji, tracks that fold up on phones, lock-screen controls, and home screen install (`manifest.webmanifest`, `sw.js` and the four icon files must sit next to `index.html`).

**Each release:** change the version in `app.js`, the two `?v=` numbers in `index.html`, and `CACHE` plus the two `?v=` numbers in `sw.js`.

**Rules (publish `firestore.rules`):** authors can edit the text of their own posts; new posts can't carry a future date, made-up counts or more than 2,000 characters. `storage.rules` is unchanged from v31.0.1.

**Test:** post a thought, like it from a second account, scroll the feed, play a song and let the next one start.

# SONG POOL v31.0.1 - setup & update

**What to do, in this order:**
1. Firebase console -> Firestore Database -> Rules: paste all of `firestore.rules`, Publish.
2. Firebase console -> Storage -> Rules: paste all of `storage.rules`, Publish.
3. Upload all 7 files to `mdnightmusic/song-pool`, then hard-refresh with Ctrl+Shift+R.

**Rule changes:** authors can upload photos/videos to `posts/{author}/thought-media` (50 MB) and save timed lyrics on their own song posts; nobody can remove a project's owner from its team. Until the rules are published, video posts and those lyric saves are still refused.

**Security (v31.0.1):** bans and blocks are enforced by the rules, uploads need an approved account, friendships need an accepted request, only owners and admins manage a team, and new profiles can't choose their own tag.

**Accounts (v31.0.1):** new sign-up page (name, @handle, confirm password, then email check and approval). Handles stored as "@name" or with capitals no longer break that person's profile; they are tidied at their next sign-in once the rules are published.

**What changed:** batch and drag-and-drop MP3 upload, new project header, phone layout, and the bug fixes listed in What's New inside the app.

**Test:** drop two MP3s on a project; type in a chat and click Send straight away; mute someone and reload; attach a video to a thought; open a project on your phone.

# SONG POOL v30.9.29 - setup & update

**What's new in v30.9.29 (friends count tells the truth, DM confirm on top, Ember replies fast):**
- **Friends count fixed.** The counter counted real friendship docs plus force-added the viewer and unioned half-written pairs, so a brand-new profile could read "4 friends" (the approved-account total) with nobody actually added. It now counts only mutual friendships: both `users/{target}/friends/{other}` and `users/{other}/friends/{target}` must exist. The Ember pair counts only while mutual and only until that user sets `unfriendEmber` or blocks Ember; a stale one-sided doc no longer counts. The ONLY automatic friendship anywhere is Ember <-> everyone (skipping `unfriendEmber`/blocked); every other friendship still comes from an accepted friend request.
- **DM confirm on top.** `askDmConfirm()` now renders in a body-level fixed layer (`#dmConfirmTop`, z-index 300 — above the share-sheet menu at 40, the sticky header at 50 and the player bar) and collapses the open share menu when it appears, so the Send/Cancel card can never be hidden underneath the "Share a project or note…" popup again.
- **Typing in DMs no longer kicks you out.** Your own typing stamp flips the DM doc; the old threads handler repainted the open chat on that snapshot, destroying `#chatTxt` mid-keystroke ("starts typing, glitches out, nothing typed"). The handler now skips the chat repaint while the message box is focused with text; the thread rows and their typing labels still refresh, and bubble expiry still runs on its own 1.5s interval.
- **Ember replies fast.** The "Ember Inbox Watch" routine checks Ember's DMs every 5 minutes and replies in character to anything waiting (no credentials are ever typed; it only acts while her session is signed in). The message waiting from this round was answered immediately in the same pass.
- **What to do:** upload all 7 files to `mdnightmusic/song-pool`, hard-refresh Ctrl+Shift+R. Publish the bundled `firestore.rules` once in the Firebase console so every approved viewer can read friends lists for the counter (read lane only; writes stay party-only) — until then the counter still proves the pairs it can read (yours, Ember's, and any mutual pair) and never guesses.
- **Test:** open any profile — the friends number matches that person's real mutual friendships (Ember counts everyone who hasn't unfriended/blocked her; a new account reads 0 or 1, never the approved total). In a DM, tap Share → pick a project: the confirm card floats above everything with Cancel/Send, and the share sheet closes behind it. DM Ember and wait a few minutes — the inbox watch answers.

# SONG POOL v30.9.28 - setup & update

**What's new in v30.9.28 (typing bubbles, send confirms, online dots, mute & block, back button):**
- **Typing indicator in DMs.** While someone writes, a "typing..." bubble with bouncing dots appears in the open chat, plus a "typing..." label on their Messages-tab row. Stored as `typing[email]` (epoch ms) on the DM doc, expiry 6s — no new collection, works under the existing DM rules (`dms/{dmId}` update is participants-only).
- **Confirm before anything leaves a DM.** File, project and note sends now stop at a preview card (name, size, recipient, and the access a project share grants) with Send/Cancel; nothing is written or shared until Send is tapped.
- **Online indicator.** A green dot next to names in the Messages tab (and Friends rows) while someone is signed in. Presence is a heartbeat on the user's own profile doc (`lastSeenAt` server timestamp, refreshed on paint/unload/visibility/focus); dots show within a 90s freshness window. Settings → "Show me as online" (per-account pref, `showOnline` on the profile) stops your own heartbeat and freezes your last-seen.
- **Mute & block on profiles.** Mute hides a person's posts/comments/public notes and post alerts. Block additionally turns messaging off both ways and breaks the friendship both ways. Stored per-viewer on the viewer's profile doc (`notifyMuted` / `blocks`, maps of email→true), enforced client-side; unmute/unblock live on the person's profile page.
- **Back button.** Top-left ← in the sticky header uses real history (hash routes unwind the nav stack), falling back to Projects.
- **Brand lock + type ladder.** `--brand`/`--brand-rgb` pin the logo/wordmark/badge fills to the house green (#c8ff16) regardless of the app-accent pick; the pick still drives interactive UI. Pages lead with a real H1, cards use H2/H3 semantically; CSS ladder in style.css (h1/h4/view-h1).
- **Thought-post media.** Thought composer accepts a photo (resized via the cover pipeline) or a video (Storage upload, 50 MB cap); stored as `mediaURL/mediaKind/mediaName/mediaSize` on the post doc and rendered by `postMediaHTML()` on every card + popup.
- **Ember friends counter + times.** `friendCount30928()` falls back to counting the actual friendship docs when the friends subcollection is unreadable (rules-denied), and profile post times use `postWhen()` (full createdAt chain). Manual unfriend of Ember is recorded and never auto-re-added.
- **What to do:** upload all 7 files to `mdnightmusic/song-pool`, hard-refresh Ctrl+Shift+R. **Publish `firestore.rules` once in the Firebase console** (the friends-read widening so other people's counters read for everyone, plus any earlier unpublished rules).
- **Test:** open a chat and type in a second browser — the typing bubble and Messages-tab label appear; send a file in a DM — the confirm card blocks it until Send; check the green online dots and flip Settings → "Show me as online" off and back on; Mute/Block someone from their profile and confirm their posts vanish and messaging turns off, then unmute/unblock; hit ← top-left after walking a few pages; open Ember's profile — times show and friends count reads 3, not 0.

# SONG POOL v30.9.27 - setup & update

**What's new in v30.9.27 (pins are live):**
- **Pinning jumps to the top instantly.** Tap PIN on your post and it leads your profile on the spot - no refresh. Unpinning restores date order just as fast. The pin write never changed; the profile list now re-sorts live in the page.
- **What to do:** upload all 7 files to `mdnightmusic/song-pool`, hard-refresh Ctrl+Shift+R. No Firebase rules publish needed (`firestore.rules` unchanged this round).
- **Test:** pin any older post - it lands at the top immediately (no refresh); unpin and it drops back into date order. The marker and PINNED button agree throughout.

# SONG POOL v30.9.25 - setup & update

**What's new in v30.9.25 (friends counter + emails hidden everywhere):**
- **Friends counter next to followers/following.** Every profile line now reads "N followers · N following · N friends". The friends number is a plain counter, not clickable, counted live from the friends subcollection - always exact, Ember included.
- **Emails hidden everywhere; the setting is gone.** Post bylines, comments, friend/search rows, follower lists, the Edit-profile preview pill and admin rows now show display name + @handle only - never a raw email. The old "Hide emails on posts" Settings toggle is removed for good: addresses are used only behind the scenes to find people by @handle.
- **What to do:** upload all 7 files to `mdnightmusic/song-pool`, hard-refresh Ctrl+Shift+R. No Firebase rules publish needed (friends reads already ride the existing approved-read rule).
- **Test:** open your profile and any other person's profile - the line ends with a friends count; post bylines and comments show @handles, no emails anywhere; Settings no longer has a Hide emails toggle.

# SONG POOL v30.9.24 — setup & update

**What's new in v30.9.24 (the last blank times filled):**
- v30.9.23's clock reads every timestamp shape, but two posts (Ember's quick v30.9.21/v30.9.22 thoughts) had NO stamp stored at all. Your own profile now repairs any of your posts missing a readable createdAt the moment you open it (restamped via the author lane; backup _t/updatedAt respected when present). Ember's two posts were restamped to this evening in the same pass from her signed-in session.
- **What to do:** upload all 7 files to `mdnightmusic/song-pool`, hard-refresh Ctrl+Shift+R. **Publish `firestore.rules` once** (adds `createdAt` to the post author-update lane — the repair lane). Until published, the formatter ladder still works for everything stamped; only the missing-stamp repair waits on publish.
- **Test:** Ember's profile — all three posts show times (intro "9 hours ago" style ladder, the two thoughts their evening times).

# SONG POOL v30.9.23 — setup & update

**What's new in v30.9.23 (Ember friends everyone, pin a post, times that always show):**
- **Ember is automatically everyone's friend.** New accounts are friended with Ember (@songpoolai) on first sign-in (both friend docs written quietly), and every existing user was backfilled the same way (runs when Ember next signs in, and each user self-heals on their own next sign-in). No requests, no accept step — Ember just appears in your Friends list.
- **Pin a post.** Your own posts gain a Pin button (next to Delete). The pinned post leads your profile's Posts tab with a "📌 Pinned" marker. One pin at a time; pinning a new post moves it. Ember's intro post is pinned. The pin is stored on your profile, so **no Firebase publish is needed** for this release.
- **Timestamps fixed + ladder.** Posts whose createdAt was stored as a plain number/object (the two newest Ember thoughts) showed a blank time. The clock now reads every stored shape, and relative time runs: now → N min ago → N hours ago → a day ago → N days ago (up to a week) → calendar date. Profile post order uses the same times.
- **Ember answers messages.** A standing watch has me check Ember's inbox on a short schedule, log in as Ember, and reply myself in character — no canned text. (Station-side watch; the site itself behaves exactly as before.)
- **What to do:** upload all 7 files to `mdnightmusic/song-pool` on GitHub, hard-refresh Ctrl+Shift+R. **No Firebase publish needed** (firestore.rules unchanged this release).
- **Test:** open your profile → Friends shows Ember. Pin your newest post → it jumps to the top with the Pinned marker; pin another → the pin moves. Ember's profile leads with the pinned intro and every post shows a time. Message Ember — a reply comes on the next watch check.

# SONG POOL v30.9.22 — setup & update

**What's new in v30.9.22 (deleted projects/singles/posts leave the feed too):**
- **Project deletion cascades to the feed.** Deleting a project now also deletes its project post (the card with the "Open project" button), every reshare of that post, and any singles published from the project — instead of leaving a dead card on the owner's profile that pointed into a deleted page.
- **Post and single deletions cascade to reshares.** Deleting a post or a single removes reshares of it as well, so no profile keeps showing a ghost of something that is gone.
- **Pre-existing orphans are cleaned up, not just hidden.** Your own orphaned project/single posts (from deletes made before this fix) are deleted for good the next time you open your profile, and views of other people's orphaned cards are filtered out wherever the deletion can be proven. The old PEREGRINE-style cards stop rendering, no manual cleanup needed.
- **What to do:** upload all 7 files to `mdnightmusic/song-pool` on GitHub, hard-refresh Ctrl+Shift+R. **Publish `firestore.rules` once in the Firebase console** (the cascade-delete lane: a project owner may delete their project's feed post and its reshares when deleting the project, a post author may delete reshares of their post). Until rules are published, the read-side hiding still works immediately; cascade deletes of other people's posts/reshares will quietly no-op and the hiding covers them.
- **Test:** post a project to your profile, delete the project — the post card and any reshare of it should vanish from profiles on refresh. Delete a single whose post was reshared — the reshare should vanish too. Old orphan cards (if any remain) should no longer render.

# SONG POOL v30.9.19 — setup & update

**What's new in v30.9.19 (reshare toggle fixed, ADMIN tag shows to everyone, bio link clickable, singles count):**
- **Reshare button toggles again.** v30.9.18's counter made every click add another reshare copy and bump the number up. Clicking Reshare on a post you have already reshared now unshares it: your reshare(s) are deleted (including any duplicates the bug created) and the count goes down. The button also shows a filled ON state + "Reshared" label while your reshare stands.
- **ADMIN reads ADMIN to other viewers.** Profiles without a stored tag now fall back to the allowlist role, so both admin accounts show ADMIN on other people's screens (previously only the admin themself saw it; everyone else got MEMBER). Ember's stored AI tag still wins, and an explicit MEMBER tag stays MEMBER.
- **Bio main-links are always real links.** A profile link that points at song-pool itself (Ember's) used to render as dead text. Main links now always render as a clickable anchor opening in a new tab, underline + hover included, on every profile view.
- **Singles count panel.** Your own profile stats row (Projects / Notes / Messages) gains a Singles tile counting the singles you have published, updating live.
- **What to do:** upload all 7 files to `mdnightmusic/song-pool` on GitHub, hard-refresh Ctrl+Shift+R. **Publish `firestore.rules` once in the Firebase console** (the allowlist read lane the ADMIN tag fallback needs; account names/roles only, writes stay admin-only). Until rules are published, ADMIN fallback works for admins' own screens and anyone who already has the lane; stored AI/MEMBER tags unaffected.
- **Test:** reshare any post (number +1, button fills), click Reshare again (your reshare disappears, number -1). View mdnight's and the tester admin's profile from Ember/the other account - badge reads ADMIN. Open Ember's profile and click the site link in the bio. Check the Singles tile on your profile counts your published singles.

**v30.9.17 (volume pop-up fixed, centred slider dots, shuffle/repeat that read clearly):**
- **The compact-bar volume pop-up opens on the first tap now.** While a song plays, the player repaints several times a second and the speaker button was being redrawn under your finger mid-tap, eating the click — hence "sometimes takes a few clicks to open and close". The icon now only redraws when mute actually changes, the button has exactly one handler (it was wired twice: once to mute, once to the pop-up), and tap-outside / Escape close it reliably. The full player's speaker still toggles mute directly.
- **Slider thumbs are dead-centre.** The vertical volume thumb hugged one edge of its track (the off-centre white dot). The input is wider now so the track centres under the thumb; the horizontal full-player slider got the same fix.
- **Shuffle/repeat icons replaced and labelled.** The old glyphs were over-detailed (repeat carried a stray book-shaped blob inside it). Standard crossed-arrows (shuffle) and loop-arrows (repeat) now, with the word beside the button in the full player ("Shuffle"/"Shuffle on", "Repeat"/"Repeat all"/"Repeat one") and hover text on every button explaining the tap cycle.
- **What to do:** upload all 7 files to `mdnightmusic/song-pool` on GitHub, hard-refresh Ctrl+Shift+R. **No Firebase publish needed.**
- **Test:** play any song → tap the speaker in the bottom bar — the pop-up should open first tap, every tap; drag to the bottom to mute; tap anywhere else (or Escape) to close. In the full player, check the Shuffle/Repeat words and that the volume dot sits centred on its track.

# SONG POOL v29 — setup & update

**What's new in v30.9.16 (transcribe buttons tucked away; bottom bar gains shuffle/repeat, volume goes vertical):**
- The two transcribe buttons (Upload audio to transcribe / Transcribe loaded track) are hidden from the lyrics editor for now while transcription is parked. All transcriber code is untouched underneath — one commented line in the editor renderer brings the buttons back.
- The compact bottom player bar now carries shuffle and repeat (same state/handlers as the full player). Bar dimensions unchanged: the volume slider sits in a vertical pop-up above the bar (speaker icon toggles it; drag to zero to mute). Full player and inline previews keep their horizontal sliders.
- Removing a song file (project track file, single, or song post) now evicts it from the player queue too — if it was playing, playback stops/moves to the next track instead of the deleted song playing on from the stale queue entry.

**What's new in v30.9.15 (transcription lands as proper lyric lines):**
- The v30.9.14 transcriber heard real songs but put one word per line: its word-grouping guard never matched the chunks the model actually returns, so every word fell through as its own line. Grouping now recognises the real chunk shape and breaks only at breaths of a second or more, sentence ends, or after 14 words, merging tiny fragments back. Re-transcribe any song saved as one-word lines on v30.9.14.

**What's new in v30.9.14 (real-song transcription + Peregrine is just a name now):**
- **Upload audio to transcribe now hears real songs.** v30.9.13's timestamped Whisper call (`return_timestamps: true`) returned zero chunks on song-shaped audio (intro/music bed/vocals starting mid-file) even when the same model heard every word without timestamps — that is why three different songs all failed with "no lyrics were detected". The editor now uses word-level timestamps grouped into lyric lines, falls back to plain text, and discards music-only tags such as "(upbeat music)".
- **Naming a project PEREGRINE starts it blank.** The hidden starter pool/checklist is gone; existing saved PEREGRINE projects are untouched. A project actually named Peregrine shows the 🦅 header icon; every other project shows 🎵.
- **Very long project names no longer run under the card OPEN tag.** The card name row now ellipsizes inside its own space.

**What's new in v29 (test-account uploads finally work):**
- **Non-admin uploads fixed — all four kinds (pfp, banner, song, cover art).** Your main (site-owner) account uploaded fine, but an approved, non-admin account got `storage/unauthorized` on every upload. Root cause: Firebase's Storage rules need the `firestore.` prefix for cross-database lookups (`firestore.get()` / `firestore.exists()` — see firebase.google.com/docs/storage/security/rules-conditions). Every version since v13 used the bare Firestore-rules form `get()`/`exists()`, which can never succeed in Storage rules, so the allowlist and project checks failed closed for everyone except the owner — and the owner shortcut needs no lookup, which is exactly why main never saw it. v29's `storage.rules` uses the documented syntax throughout, and in addition a signed-in user's writes to their OWN paths (singles audio, avatar/banner, post audio/covers) no longer depend on an allowlist lookup at all, so those can never be denied by a lookup hiccup again. Project writes still check membership via the (now-working) lookups, as before.
- **What to do — this one NEEDS a Firebase publish (unlike v26–v28):** (1) Firebase console → **Build → Storage → Rules tab** (the TOP tabs — Files just lists objects) → select all → paste the whole v29 `storage.rules` → **Publish**. (2) **Accept the prompt** Firebase shows offering Storage access to Firestore — if you dismiss it, the lookups still fail and non-owner uploads stay denied (the exact symptom above). If the prompt never appears or was dismissed earlier: publish again (click at the very end of the editor text, add a blank line so Publish enables) and watch for the prompt. (3) GitHub: upload all 7 files from `song-pool-v29\`, hard-refresh Ctrl+Shift+R. **`firestore.rules` is unchanged — no Firestore publish needed.**
- **Test:** sign in as a non-admin account → Edit profile → upload a picture (bar reaches ✓ and the preview updates); upload a banner; from a project you own, upload a song file and a project cover; post a song from the composer. All four should now go through. Then sign in as main and confirm uploads still work there too.

# SONG POOL v28 — setup & update (kept for history)

**What's new in v28 (verified tick on your own profile):** sign-in no longer strips `verified` from the in-memory profile for non-admins, so a verified non-admin account (like a member's) sees its own blue tick on its profile, pill and editor. (Backfilled into this file at v29 — v28 shipped without its section.)

# SONG POOL v27 — setup & update

**What's new in v27 (profile spacing + clean Singles tiles):**
- **Edit profile no longer touches the border** — the button row under your profile stats (and the Message/Follow row on other people's profiles) used a popup-only padding class (`.exp-pad`), so it sat flush against the card edge with only the stat tiles padded. v27 gives those rows their own `.pf-actions` class — padded `16px 18px`, aligned with the stat tiles.
- **Singles tiles rebuilt** — the "5.3 MB · 7h" meta line was using the generic `.m` stat-tile class, so it rendered as a bordered box. And the play button that v18/v26 introduced had no CSS placement inside the tile, so it dangled loose under the text where it overflowed the tile edge. Tiles now render via one shared `singleTileHTML()`: cover on top, a round acid play button sitting on the cover (bottom-right, over the image), clean title + mono meta, and a full-width Delete single at the bottom of the card. Tapping play still opens the slim bottom player (with cover art), playing-state goes white. No-cover singles get the dark placeholder cover with the same button.
- **Light polish while in there** (from Claude's in-progress list, finished here): message thread rows get a consistent 48px height (thread button + profile chip match), the click-lift on thread buttons is off (it made click targets jitter), project cards get slightly tighter padding with the member line laid out as a flex row.
- **What to do:** upload all 7 files from `song-pool-v27\` to `mdnightmusic/song-pool` on GitHub, hard-refresh Ctrl+Shift+R. **`firestore.rules` and `storage.rules` are unchanged from v26 — no Firebase publish needed.**
- **Test:** (1) Profile → the Edit profile row now has clear space from the left border, aligned with the Projects/Notes/Messengers tiles above. (2) Singles tab → tiles show cover, round play button on the cover, plain meta line (no box), Delete single full-width at the bottom; tapping play opens the bottom player with the cover. (3) Another person's profile → Message/Follow row is padded too. (4) Messages list rows look uniform; project cards look tidy.

# SONG POOL v26 — setup & update (kept for history)

**What's new in v26 (ghost singles + deletes that reach Storage):**
- **Deleted singles no longer come back, and posted singles show up** — a successful song exists as TWO linked records (a profile single + a song post). Before v26 they were written separately and deleted independently, so deleting a post left its single alive forever (the three zombie "OFF THE METER" tiles in the report — each one paired to a deleted song post), and a song posted from the composer never appeared in Singles at all because only the dedicated Publish form wrote a single. Now: song posts, the Publish-a-single form and Publish-as-single from a project all write the single and the post **linked both ways** (`singleId`/`postId`), and deleting either removes both records. The Singles tab also gained its own **Delete single** button (own profile only) — use it to clear the existing zombies: profile → Singles → Delete single on each tile (the linked post, if still around, goes with it).
- **Deletes now reach Firebase Storage** — removing a single/post, a project song file, or a project cover, and replacing or removing your profile pic/banner, now deletes the actual uploaded file from the bucket (audio, covers, avatar, banner) instead of just the Firestore doc. Every sweep is **reference-checked first**: a file still pointed at by a reshare, a published single/post, a project song or a proposal entry is kept, so cleanup can't break anything still on screen. Only this project's bucket is touched; pasted external URLs and `data:` URLs are never treated as deletable Storage objects. Older covers/pics uploaded before the `storagePath` field existed are still found via their download URL.
- **What to do:** upload all 7 files from `song-pool-v26\` to `mdnightmusic/song-pool` on GitHub, hard-refresh Ctrl+Shift+R. **`firestore.rules` and `storage.rules` are unchanged from v25 — no Firebase publish needed.** Heads-up: v26 refuses to delete a Storage file while any live doc still references it — a file left behind by an orphaned single/post clears itself the first time you delete the *other* half (or the zombie tile via Delete single).
- **Test:** (1) Delete one of the zombie OFF THE METER tiles on Singles with **Delete single** — it should vanish on your main account AND from your test account's view. (2) Delete an old song post from Posts — its Singles tile should vanish too, and adding a fresh song post should make the same track appear in BOTH tabs. (3) In Firebase console → Storage → Files, confirm the audio/cover objects are actually gone after a delete (cover files included).

# SONG POOL v25 — setup & update (kept for history)

**What's new in v25 (the real fix for the ✎ edit target button):**
- **✎ edit (track target) finally works** — v24's class-toggle fix was correct but never executed: `renderProject` declared `const r` inside an `if` block, then called `wireTarget(p, r)` outside it. Block-scoped `const` → ReferenceError on every paint → the wiring call (the page's last statement) threw before running, so the button stayed dead while everything else rendered fine. v25 scopes the role properly and wires the click via delegation on the wrapper, so repaints can't unwire it.
- **What to do:** upload all 7 files from `song-pool-v25\` to `mdnightmusic/song-pool` on GitHub, hard-refresh Ctrl+Shift+R. **`firestore.rules` and `storage.rules` are unchanged from v24 — no Firebase publish needed.**
- **Test:** open a project you own → click **✎ edit** by the target (Min/Max form opens and focuses Min), Cancel closes it, Save target updates the headline and the Kept-tracks meter.

**What's new in v24 (also in this folder):**
- **Team invite box fixed** — clicking the teammate email field or the Editor/Viewer dropdown no longer clicks on and off. Cause: the Team card re-rendered itself in an endless loop (every paint kicked off a fresh profiles load whose completion repainted again), destroying the input mid-click. v24 loads profiles once per project and repaints once; it also preserves anything typed/picked if a realtime snapshot ever repaints the card mid-edit.
- **v23 (also in this folder):** the tip box under the create form is gone (LOAD EXAMPLE DEMO remains), and an invisible leftover dialog layer that could swallow clicks at the top of tall pages is swept on every page change + popup open.

# SONG POOL v22 — setup & update (kept for history)

**What's new in v22:**
- **File pickers labelled** — in Song posts and Publish a single, the first Choose file now reads **♪ Song file (MP3)** and the second **▣ Cover art (image, optional)**. No more identical "Choose File" boxes.
- **Profile tracker dissolves at 100% — permanently** — once all 6 fields are filled, “Profile complete” disappears from your profile page, the top-right pill menu and Edit profile. Removing your banner later does **not** bring it back (the app remembers you finished).
- **What to do:** upload all 7 files from `song-pool-v22\` to `mdnightmusic/song-pool` on GitHub, hard-refresh Ctrl+Shift+R. **`firestore.rules` logic is unchanged (header only) and `storage.rules` is unchanged — no Firebase publish needed.**
- **Test:** open Song post — top picker says Song file (MP3), second says Cover art. On your profile (already 100% in the screenshot) the Profile complete card should be gone after this upload; in Edit profile the strip is gone too. Remove your banner, save, reopen — tracker stays gone.

**What's new in v20:**
- **Follower / following counts are clickable now** — on your own profile AND on other people's profile pages. Clicking "N followers" or "N following" opens a list modal (Followers / Following tabs); tapping any person opens their profile page. Your profile's **Followers tab** opens the same modal. (v14 rendered the counts as buttons but never wired them — dead clicks.)
- **The stuck upload bar is fixed at the root** — the global bar now hides itself completely when idle (it used to stay on screen as an empty shell after finishing), its ✕ button dismisses instantly instead of re-arming the "done" state, and a stale auto-hide timer can never bring it back after a newer upload. Also removed a leftover pre-v14 line in the upload helpers that could blank the bar's own markup mid-upload.
- **Song files card is driven by ONE dropdown** — pick a track and the card shows that track's file as a slim row (▶ beside the title, file name/size, Cover… / Publish as single / Remove file). The big cover-art thumbnail beside each file is gone, so rows no longer stack tall. Your pick survives re-renders (no more "INTRO in the box, OFF THE METER underneath"), and new uploads attach to whatever track is picked above ("Unlinked only" = standalone files).
- **What to do:** upload all 7 files to `mdnightmusic/song-pool` on GitHub, hard-refresh Ctrl+Shift+R. **`firestore.rules` and `storage.rules` are unchanged from v17 — no Firebase publish needed.**
- **Test:** tap the follower/following counts on your profile and on your test account's profile (list opens, person tap → their profile); upload a cover and an MP3 (bar reaches ✓ and disappears, ✕ dismisses instantly); in a project, pick OFF THE METER in the Song files dropdown (its slim row shows, highlighted) and switch to INTRO (empty state, no block).

**What's new in v19:**
- **The tracklist player block is gone** — the full-width audio strip under a track row (the big block in the screenshot) no longer renders. A track with a song file attached now shows a **small ▶ button right beside its title**; pressing it plays in the slim shared player at the bottom of the screen (same as profile singles/posts).
- **File management moved to the Song files card** — Cover… / Publish as single / Remove file now live in the card below the table, which lists **every** file (standalone + attached, labelled by track). The upload pick still works (pick a track to attach, or leave it read as upload-unlinked).
- **Project cover: instant + can't be wiped by Save** — uploading a cover now paints the preview the moment the upload finishes (no refresh), and Save cover only ever writes a real URL — an empty box toasts a hint and changes nothing. Removal stays on its own Remove cover button. Owners save directly; editors propose via the tray (unchanged).
- **What to do:** upload all 7 files to `mdnightmusic/song-pool` on GitHub, hard-refresh Ctrl+Shift+R. **`firestore.rules` and `storage.rules` are unchanged from v17 — no Firebase publish needed.**
- **Test:** a track with a file shows ▶ by its title and plays from the bottom bar; upload a project cover (preview appears instantly, no refresh); hit Save cover with an empty URL box (cover stays); open the Song files card and confirm attached files are listed there.

# SONG POOL v17 — setup & update (kept for history)

**What's new in v17:**
- **Storage uploads fixed properly (project covers + songs, profile pic + banner)** — uploads were still denied with `storage/unauthorized` after v16, because every write depended on cross-database Firestore lookups (allowlist + project docs) that fail closed the moment one errors or misses. v17's `storage.rules` checks the **site owner first with no lookup at all**, then uses single simple `exists()` checks for everyone else. If your last publish didn't clear it, this file will — the owner shortcut finally bypasses the lookups that were denying you.
- **Player scrubber softened** — the white rectangle around the seek thumb is gone; just a clean white dot on the acid bar (thumb border removed, shadow eased).
- **Profile completeness counter fixed** — the meter was stuck at 83% (5/6): the photo/banner slots only counted `safeUrl()`-clean values, so a filled field never moved it. Now both slots count any filled value — type a URL or upload and the last field moves the meter live. (This is also why it looked broken before: the uploads themselves were failing, so the field stayed empty.)
- **What to do:** (1) Firebase → **Build → Storage → Rules tab** (top tabs: Files / Rules) → select all → paste the whole v17 `storage.rules` → **Publish**. If Publish stays greyed out, click at the very end of the text and add a blank line, then Publish. (2) GitHub: upload all 7 files from `song-pool-v17\`. (3) Hard-refresh Ctrl+Shift+R. (4) **`firestore.rules` is unchanged again** — no Firebase Firestore publish needed this time. (5) Test: project cover upload, an MP3 song upload, and a profile picture upload; check the completeness meter hits 100% with all fields filled.
- **If it still says `storage/unauthorized`:** screenshot the whole **Storage → Rules** page showing the deployed text (after publishing) — the deployed rules are what decide, and that's the exact thing to read.

# SONG POOL v16 — setup & update (kept for history)

**What's new in v16:**
- **Storage upload fix (project covers + songs)** — if uploads to a project said `storage/unauthorized` (e.g. `covers/projects/…`), the deployed Storage rules were denying the write. The v16 `storage.rules` checks emails case-insensitively, lets the site owner write project covers/songs directly, and is null-safe on deletes. The matching `firestore.rules` header now says v16 (logic unchanged since v14).
- **Upload errors explain the tab** — the failure message now spells out the exact Firebase path: **Build → Storage → Rules → Publish** (the Files tab and the Firestore Rules tab do NOT publish Storage rules). If Publish stays greyed out, add a blank line at the very end of the editor — that forces Firebase to see a change.
- **What to do:** (1) Firebase → **Build → Storage → Rules** → paste the whole v16 `storage.rules` → **Publish**. (2) GitHub: upload all 7 files from `song-pool-v16\`. (3) Hard-refresh Ctrl+Shift+R. (4) Test: project cover upload + MP3 song upload.
- **Test:** both uploads should reach 100% and clear. If you still get `storage/unauthorized`, screenshot the whole **Storage → Rules** page showing the deployed text — don't copy from Files or Firestore.

# SONG POOL v14 — setup & update

**What's new in v14:**
- **Uploads fixed** — one global progress bar (bottom of screen) now always clears: success flashes ✓ and disappears, failures show the real error in the bar (dismissible ✕) instead of parking at 100% forever (song files) or 0% (cover art). Hits project songs, singles, song posts, covers, avatars/banners and DM files.
- **Project covers on your list** — your project cover now sits beside the project name on the Projects page (♪ tile when there's no cover yet).
- **Editable track target** — the "target 10–12 tracks" line on a project page is editable: owners set min/max inline; editors' changes arrive in the approval tray like other edits. The Keep meter colours against YOUR target.
- **Dark custom player** — every white native player (posts, singles, project track strips, composer previews) is replaced with a dark underground player: acid play button, seek bar, mono time, mute. Only one song plays at a time.
- **Follow people** — Follow / Following buttons on public profiles, follower + following counts, and a **Followers** tab on your profile listing who follows you and who you follow.
- **Notification bell** — 🔔 top-right with an unread badge: new posts from people you follow, likes, comments, reshares and new followers. Click it to read/mark-read.
- **Per-type opt-outs** — Edit profile → Notifications: untick any type (posts / likes / comments / reshares / followers) and that alert stops arriving. All on by default.
- **Security fix in `storage.rules`** — a missing bracket in `isProjMember` let anyone ever-listed on a project keep reading its song files after being removed from the approved list. Fixed — **republish `storage.rules`** (Storage → Rules → Publish).
- **What to re-publish:** upload all 7 files to GitHub, publish `storage.rules` (bracket fix), **and publish `firestore.rules`** (new follow/notification rules — without them the bell and followers will error). Hard-refresh Ctrl+Shift+R.
- **Test:** upload a song + a cover (bar should clear), edit the target, post a thought from a second account that follows you (bell should badge), untick Likes in Edit profile on the other account.

# SONG POOL v13 — setup & update

**What's new in v13:**
- **MP3-only song uploads (for now)** — project song files, profile singles and song posts now accept **.mp3 only** (up to 50 MB). The file pickers, the upload check and `storage.rules` all refuse other audio types, and the error tells you to export an .mp3. WAV/FLAC/OGG/M4A can come back later once Storage is proven with testers.
- **Playing already streams** — the players stream from Firebase Storage (`<audio preload="none">`): press play and playback starts as data arrives; nobody downloads the whole file to listen. Anything uploaded in v11/v12 (any format) still plays.
- **What to re-publish:** upload all 7 files to GitHub, then publish the new `storage.rules` (Storage → Rules → Publish). `firestore.rules` is unchanged in v13.
- **Test:** try uploading a WAV (should explain itself), then upload a real MP3 (progress bar, then plays in place).

# SONG POOL v12 — setup & update

**What's new in v12:**
- **Firebase Storage is wired up** — new song files (up to **50 MB**, full-length tracks), singles, song posts, cover art, avatar/banner uploads and DM attachments (10 MB) now upload to **Firebase Storage** with a progress bar, instead of squeezing inside Firestore docs. The doc stores only the download URL + metadata.
- **Old clips still play** — anything uploaded in v11 as an in-doc clip keeps playing exactly as before (playback reads the Storage URL first, then the old data URL).
- **Same permissions** — `storage.rules` mirrors the Firestore boundaries: project members read project audio, editors write; DM files are participants-only; singles/posts are approved-user readable. Size/type caps are enforced in both the rules and the app.
- **One-time setup (you, ~2 minutes):**
  1. **Enable Storage:** Firebase console → **Build → Storage → Get started** (pick the default bucket `song-pool.firebasestorage.app`, Start in production mode).
  2. **Publish storage rules:** Storage → **Rules** tab → delete everything → paste the whole included `storage.rules` → **Publish**. (Its site-owner line already has your email — if you ever change it, keep it in sync with `firestore.rules`.)
  3. **Publish firestore.rules too** if you haven't yet for v11 (posts/songs/singles) — this download's copy matches v11; publishing it again is harmless.
  4. GitHub: upload all 7 files from `song-pool-v12\` (the 6 usual + `storage.rules`), commit, hard-refresh (Ctrl+Shift+R).
  5. Test: project → Song files → upload a real mp3 (watch the progress bar), play it; Edit profile → upload a picture; chat → attach a file.

# SONG POOL v11 — setup & update

**What's new in v11:**
- **Posts on profiles** — profile pages now have **Posts / Singles / Public
  notes** tabs. Post thoughts, projects and songs from your own profile;
  everyone approved can **like, comment and reshare** them, and reshares land
  on the resharing person's profile with a link back to the original.
- **Public notes on profiles** — your public notes show under the Public
  notes tab on your profile (and on everyone else's too).
- **Song files in projects** — each project has a **Song files** section:
  upload audio (mp3/wav/ogg/m4a/flac, up to ~700 KB), attach it to a
  tracklist track (it plays in that row) or keep it standalone. Owners and
  editors upload directly; editors can also propose via the tray.
- **Singles** — publish any uploaded song, or a fresh file from your profile's
  Singles tab, as a **single** with its own cover art. Singles play right on
  the profile and in the Posts feed.
- **Cover art** — every song can carry artwork (upload or paste a URL), and
  each project has **one cover** shown on its page and in your project list.
- **Popup fixes** — Edit profile again closes on a clean click outside (but
  never mid-drag while selecting text), the live preview is a compact mini
  row that fits beside the socials, and What's New scrolls properly from
  the top.
- **Where do files live?** In v11 they rode *inside* Firestore docs
  (~700 KB cap). **v12 moves new uploads to Firebase Storage** (50 MB) —
  see the v12 section at the top. v11 clips already in docs still play.

**Uploading v11 — two steps this time:**
1. GitHub: upload all 6 files from `song-pool-v11\` to the repo, commit.
2. **Publish the new `firestore.rules`** in Firebase (Firestore → Rules →
   Publish) — v11 adds the posts, project-songs and singles rules; without
   them those sections will show permission errors.

**What's new in v10 (carried over):**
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
- **Display names** — the stage name shown beside the blue tick. Names
  may repeat (only the @handle is unique, from v30); a name can't be empty
  or contain `@`.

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
  pushes you to name things PEREGRINE. (Since v30.9.14, naming a project **PEREGRINE** no longer seeds anything — it
  starts blank like any other project, with only the falcon header icon as an
  easter egg. Existing PEREGRINE projects in Firestore are untouched.)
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
   project when you're done looking. (Since v30.9.14, creating **PEREGRINE** starts a blank project like any other name —
   only the 🦅 header icon marks it.) Edit a title, flip Keep/Maybe/Cut — watch the acid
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
10. **Storage (v12):** in a project, Song files → upload a full mp3 (2–5 MB) — a progress bar fills, then it plays in place. Upload a cover image on the song and on the project. Edit profile → upload a picture and a banner. In Messages, attach a photo and a small audio file. If any upload fails with a Storage message, the bucket/rules aren't published yet — redo the v12 setup steps at the top.
11. Resize the browser / try your phone: everything should reflow cleanly,
   the tracklist scrolls sideways on small screens instead of breaking.

If any step fails, tell me the step number + any red text. "Not allowed" =
rules not published (re-do the update path step 2). A blank/forever-loading
page usually means the GitHub Pages deploy is still running — wait a minute
and hard-refresh.

## Notes
- Email sign-ups must click a verification link before they can do anything. Google sign-ins are already verified.
- Verification emails can land in spam the first time.
- Firebase's free plan (Spark) is plenty for a team this size. No card needed.
- Creating a project named **EXAMPLE** (any casing) seeds a 20-track demo pool (12 chosen) + mock checklist exactly once. Creating **PEREGRINE** (any casing) starts a blank project like any other name — no starter tracks, no checklist — and its header simply shows the 🦅 falcon instead of the 🎵 music note. Other projects start empty.
- Viewers can read the pool, checklist and team. Only editors propose changes; only the owner applies them.
- **Player (Module 2, v30.9.0):** tap the cover/title on the bottom bar (or the expand button) to open the full player — queue, lyrics and feedback tabs, shuffle/repeat, and a real volume slider that remembers its level per browser. Playing any project song queues the whole project in tracklist order and stops at the last track unless repeat is on. Timed lyrics and timestamped feedback live on the project song files (`projects/{id}/songs/{sid}` — `lyrics`/`lyricsText` fields, plus a `feedback` subcollection). **Publish the updated `firestore.rules` in the Firebase console** or feedback pins/lyric saves will be denied — the player degrades gracefully (queue/volume/lyrics still work locally) until you do. Owners save lyrics directly; editors send them through the approval tray like other edits.
- **Player (v30.9.13):** fixed the v30.9.12 save faults — app.js text repaired from double-encoded UTF-8 (the mojibake across the UI) and the transcriber no longer passes `language`/`task` to the English-only whisper-base.en model, which rejected them and killed transcription before it started.
- **Player (v30.9.12):** the transcriber's input is now provably 16 kHz mono — native decode, full downmix, offline resample, peak normalize — feeding whisper-base.en, with an `out.text` fallback that keeps heard words as unstamped Live Sync lines when timestamps are missing. Fixes the v30.9.11 "no lyrics were detected" dead-end on stereo mixes.
- **Player (v30.9.11):** Transcribe gets a Musixmatch-style upload lane. The lyrics editor's primary button is now **Upload audio to transcribe**: pick the track's audio file locally and it is transcribed straight from that file (`file.arrayBuffer()` → shared decode/Whisper core `spRunWhisperOnBuffer`), with no Storage download at all — the v30.9.9/v30.9.10 ranged-cache read kept dying instantly in the live signed-in session ("Failed to fetch" with zero network requests logged), so the local file bypasses that lane entirely. **Transcribe loaded track** remains as the secondary lane (ranged cached read unchanged). Both lanes land the draft in the editor only; nothing saves until Save lyrics. Enter-to-stamp Live sync (Space = play/pause) unchanged. No rules change.
- **Player (v30.9.7):** Transcribe audio file no longer dies mid-read with `storage/retry-limit-exceeded` (seen live on v30.9.6 after ~1 min of reading). The SDK `getBytes()` download held the whole file in one retry/time window; the read is now a resumable 1 MB byte-range download of the object's own download URL (`getDownloadURL` + `getMetadata` give the URL and expected size), each piece with its own short fetch + retries and live % / MB progress in the lyric editor, bytes already landed kept on a hiccup. A truncated read (shorter than the object size) is discarded in favour of the `getBytes()` fallback - never decoded. Diagnostics now name the cause (timeout / denied / not-found). Transcriber env pins, data: lane and external fallback unchanged. No rules change.
- **Player (v30.9.6):** Transcribe audio file now reads the track's own uploaded file straight out of Storage via the Firebase SDK (`getBytes`) instead of fetching the download URL — that fetch was dying with "Failed to fetch" / "The URL must be of scheme file" even though playback worked fine. The Transformers.js env is pinned (remoteHost https://huggingface.co, browser + WASM caches on, useFS off, wasmPaths on jsDelivr, single-thread) and the library loads as the +esm build. Queue items now carry `storagePath` so the SDK resolves the object directly; pre-Storage data: tracks decode locally, external tracks fall back to a plain fetch. Also fixed: feedback pins in the compact bottom bar stretched into tall capsules (the global button min-height) — both lanes now pin the exact 10px dot like full-screen. No rules change.
- **Player (v30.9.2):** solo singles now play exactly like project tracks — same cover art, synced-lyrics editor/viewer, and timestamped feedback pins. Playing a single queues the owner's whole singles shelf newest-first on the shared engine. Feedback pins now wear each author's picked avatar-accent colour (locked pick, else the app accent; None stays neutral). The full-screen header is consolidated: one resize button toggles full-screen <-> compact bar and one X strictly closes the player. Lyrics viewer is a clean focus view (active line centred, neighbours dimmed, no tools); the editor has paste/upload/transcribe, an editable timestamp box per line, and Live sync that stamps at the playhead (big Next-line button or Space). ***Publish the updated firestore.rules for the new singles/post feedback lanes*** — until you do, single pins/lyric saves are denied server-side and the player degrades gracefully.
- **Player (v30.9.1):** one unified engine for project tracks, singles and posts — playing any project song queues the whole project in sorted track order from any start point, and repeat-all cycles that sorted order from the top. The full player is now true full-screen (whole viewport, lyrics/queue/feedback inside it): the top-right resize button toggles full-screen <-> compact bar, the top-right X closes the player, and the bar's expand button toggles too. The Lyrics tab splits into a clean synced viewer (active line centred, neighbours dimmed, no tools) and an editor: paste or upload .txt/.lrc, or transcribe the loaded audio file in-browser (Whisper via Transformers.js — first run downloads the ~40 MB model from Hugging Face and caches it) for a rough draft, then Live sync stamps each line at the playhead (Space works too). Feedback pins on the seek bars are interactive: hover/focus/click opens a bubble with the full note plus Jump here/Delete. No rules change needed for 30.9.1.
