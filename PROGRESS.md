# Where the work is up to

Live: v34.4.0 at songpool.app. Voice and video calls with screen sharing, Offline use with song downloads, Portfolio builder (portfolio-editor.js, portfolio-view.js, portfolio-kit.js, portfolio/), Link in bio (page-builder.js, u/), song pages, for you feed, new player, album view, a private library of liked and saved songs (library.js), playlists (playlists.js), a queue you can add to and drag (queue.js, drag.js), album pages (search.js), a sleep timer and recently played (listening.js), search on Song Pool and Apple Music (search.js, photos.js), full songs from YouTube in our own player (finder.js, deck.js, and songs/, a small Cloudflare Worker), lyrics timed or written out from the song (lyric-ai.js, vocals.js, lyric-sync.js, lyric-lines.js for splitting and joining, and lyrics/, another small Cloudflare Worker), privacy policy and terms (legal/), three-column profile, reports, reserved handles, account deletion, private ids for new accounts, the owner's switch for Ember the AI member (ember-card.js, on since 26 Dec 2026), 16 and over check at sign-up (age-gate.js), our own fonts (fonts/), songs from YouTube, Spotify, Apple Music and SoundCloud in posts and chats (players.js, imported by version in app.js).

Phone apps: both build on GitHub (see phone/README.md). Android passes 20 checks on an emulator; iPhone opens to sign-in on a simulator. Neither has been on a real phone.

Security check done in v32.2.0 (rules, site code, apps, packages). Next: store accounts, app registration and a domain (owner). A new domain has to be added in Firebase sign-in, storage-cors.json, the policy in index.html, phone.js and desktop/main.js. Open sign-up comes when the owner says so.

How to work: push after every finished step and update this note.
