# Song Pool for Android and iPhone

The app is the website's own files inside a small native shell (Capacitor 8). `phone.js` in the main folder is the only phone-only part.

- **Updates:** after a release goes live, the app offers it, downloads it and switches. If the new one doesn't start, closing and opening the app goes back. A new store version is only needed when something in this folder changes.
- **Build:** `npm ci`, `node prepare.mjs`, `npx cap add android` (or `ios`), `npx capacitor-assets generate`, `node native.mjs`, `npx cap sync`. The `android/` and `ios/` folders are made fresh each time and aren't kept.
- **Check:** push a branch called `phone-check/anything`. GitHub builds both apps and starts them on a pretend Android phone and a pretend iPhone. No app files are published.

Before the stores:

1. A Google Play account (one-off fee) and an Apple Developer account (yearly fee), made by the owner.
2. The app's permanent id: `io.github.mdnightmusic.songpool`. It can't change after the first upload.
3. Android and iPhone apps added in Firebase, for notifications and Google sign-in.
4. Signing keys, kept as GitHub secrets, never in these files.
5. A privacy policy and terms.
