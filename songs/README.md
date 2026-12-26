# The song finder

A small Cloudflare Worker. The app sends a song's name, artist and length, and gets back up to three YouTube videos of it, best first. YouTube wants a secret key for searching, and a key inside a web page can be read by anyone, so the asking happens here.

- **Members only.** The app sends the member's own sign-in along. The Worker asks Firebase whether that sign-in may read posts, which only members can. It has no admin access.
- **Shared answers.** What's found is kept for 29 days, so a song is searched for once for everyone. YouTube's rules say 30 days at most.
- **Free limits.** YouTube allows 100 searches a day. One member can use 40 of them. When they run out, the app plays songs from Apple Music until the next day (midnight in California).
- **What it keeps:** song names with the videos found, and today's counts under a scrambled number. No names, emails or addresses.
- **What it picks** (`src/pick.js`): the artist's own channel, the same name and the same length. Live, cover, karaoke, sped up and other versions are left out unless the song itself is one.

Test it with `node test/songs-test.mjs`. Nothing leaves the computer: YouTube and Firebase are pretend.

## Putting it live
1. In the Google project Firebase uses, turn on **YouTube Data API v3** and make an API key that only works for that API.
2. `wrangler kv namespace create SEEN`, and put the id it gives into `wrangler.toml`.
3. `wrangler deploy`, then type the key into Cloudflare as a secret called `YOUTUBE_KEY`.
4. Put the Worker's address into `FINDER` in `app.js` and into `connect-src` in `index.html`, and the site's address into `ORIGINS` in `wrangler.toml`.
