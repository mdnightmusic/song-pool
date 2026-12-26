# The lyrics listener

A small Cloudflare Worker. The app sends it a piece of a song, up to 45 seconds, and gets back the words it heard and when each one starts. The app uses that to time lyrics (Auto sync) or to write them (Write from the song). It runs on Cloudflare's own AI, so there's no key.

- **Members only.** The app sends the member's own sign-in along. The Worker asks Firebase whether that sign-in may read posts, which only members can. It has no admin access.
- **Nothing is kept.** No sound and no words, in storage or in the log. Only how many seconds were used today, under a scrambled number.
- **Two listens.** To write lyrics, the app sends the song once as it is and once with the bass out. A language model then picks the likelier words (`src/mend.js`). It can only choose between what was heard: a line that sounds like neither is thrown away, and a guess is marked for a person to check.
- **Free limits.** Cloudflare gives 10,000 units a day, and Ember needs about 6,000. `ALL` in `wrangler.toml` keeps this to about 3,500: around 9 three-minute songs written out, or 25 timed. `EACH` is one member's share.

The rest is in the app: `lyric-ai.js` (the box in the editor), `vocals.js` (cutting the song up and sending it) and `lyric-sync.js` (matching what was heard to the lines).

Test it with `node test/lyrics-test.mjs`. Nothing leaves the computer: the AI and Firebase are pretend.

## Putting it live
1. `wrangler deploy`
2. Put the Worker's address into `LYRICS` in `app.js` and into `connect-src` in `index.html`, and the site's address into `ORIGINS` in `wrangler.toml`.
