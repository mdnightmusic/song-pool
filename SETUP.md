# SONG POOL: setup (about 15–20 minutes, all free)

You need: a Google account, a GitHub account, and these 6 files from me:
`index.html`, `style.css`, `app.js`, `firebase-config.js`, `firestore.rules`, `SETUP.md`.

---

## 1. Make the Firebase project

1. Go to **console.firebase.google.com** and sign in with Google.
2. **Create a project** (or "Add project"). Name it anything, e.g. `song-pool`.
3. Turn **Google Analytics off** (you don't need it). Click Create.

## 2. Turn on logins

1. Left menu: **Build → Authentication → Get started**.
2. **Sign-in method** tab:
   - Click **Google**, switch Enable on, pick your email as the support email, Save.
   - Click **Email/Password**, switch the first toggle on (leave "Email link" off), Save.

## 3. Create the database

1. Left menu: **Build → Firestore Database → Create database**.
2. Pick a location close to you. **This can't be changed later.** `australia-southeast1` (Sydney) is a good pick.
3. Choose **Start in production mode**, then Create.

## 4. Add the security rules (this is what keeps your data private)

1. Open `firestore.rules` in Notepad.
2. Near the top, change `you@example.com` to **your own email, lowercase**. This is the email you'll sign in with, and it makes you the admin.
3. In Firebase: **Firestore Database → Rules** tab. Delete everything in the box, paste the whole file in, click **Publish**.

## 5. Connect the site to Firebase

1. Firebase: click the **gear icon → Project settings**.
2. Scroll to **Your apps**, click the **web icon `</>`**, give it a nickname, and register it. (Skip the hosting checkbox.)
3. It shows a block of code with `firebaseConfig = { ... }`. Copy the values inside the braces.
4. Open `firebase-config.js` in Notepad and replace each `PASTE_...` value with the matching one. Save.
   - You can also change `APP_NAME` there.

## 6. Put it on GitHub Pages

1. On github.com: **New repository**. Name it e.g. `song-pool`. Set it to **Public** (GitHub Pages on free accounts needs this; your data is still protected by the rules, and the Firebase config isn't secret).
2. **Add file → Upload files**, drag in all 6 files, and **Commit changes**.
3. Repo **Settings → Pages**. Under "Build and deployment", set Source to **Deploy from a branch**, Branch **main**, folder **/ (root)**, Save.
4. Wait about a minute. Your site will be at `https://YOUR-GITHUB-USERNAME.github.io/song-pool/`.

## 7. Let Firebase trust your site address

1. Firebase: **Authentication → Settings → Authorized domains → Add domain**.
2. Add `YOUR-GITHUB-USERNAME.github.io` (just that, no `https://` and no repo name).

---

## 8. Test it

1. Open your site and **Continue with Google** using the owner email from step 4. You should land on "Your projects" with an **Admin** link at the top.
2. Create a project. It should open its page.
3. Open the site in a private/incognito window and sign in with a different email. You should see "You're not on the list yet". Press **Request access**.
4. Back in your window: **Admin** → Approve them. In the other window press **Refresh**. They should get in and see no projects (yours is private to you).

If any step fails, tell me what you saw on screen and which step number, and paste any red text.

## Notes

- Email sign-ups have to click a verification link before they can do anything. Google sign-ins are already verified.
- Verification emails can land in spam the first time.
- Firebase's free plan (Spark) is plenty for a team this size. No card needed.
