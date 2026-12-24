/* The browser half of signing in to the Song Pool app with Google.
   The app opens #/desktop/<port>/<one-time code>. After you sign in here, the result is
   posted to the app on this same computer and nowhere else. This tab's own Song Pool
   session is left alone. */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { initializeAuth, inMemoryPersistence, browserPopupRedirectResolver, GoogleAuthProvider, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { firebaseConfig } from "./firebase-config.js";

const LINK = /^#\/desktop\/(\d{4,5})\/([0-9a-f]{48})$/;
export function renderDesktopSignIn(root, brandHTML, errText) {
  const m = LINK.exec(location.hash), port = m ? Number(m[1]) : 0;
  history.replaceState(null, "", location.pathname + "#/desktop");
  root.innerHTML = `<div class="gate"><div class="brandbig">${brandHTML}</div>
    <p class="sub">${m ? "Sign in to the Song Pool app on this computer" : "Open the Song Pool app and choose Continue with Google"}</p>
    <div class="card gate-card">${m ? '<button type="button" class="big hot" id="dg">Continue with Google</button>' : ""}<p id="dmsg" class="msg" role="status"></p></div></div>`;
  if (!m || port < 1024 || port > 65535) return;
  const btn = root.querySelector("#dg"), msg = root.querySelector("#dmsg");
  /* Lets the app see which site is answering. Without it, browsers blank the sender when a
     secure page posts to a local address. Only the site's name is sent, never the link. */
  const ref = document.createElement("meta"); ref.name = "referrer"; ref.content = "origin"; document.head.append(ref);
  const auth = initializeAuth(initializeApp(firebaseConfig, "desktop"), { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });
  btn.onclick = async () => {
    btn.disabled = true; msg.textContent = ""; msg.className = "msg";
    try {
      const credential = GoogleAuthProvider.credentialFromResult(await signInWithPopup(auth, new GoogleAuthProvider()));
      await signOut(auth);
      if (!credential || !credential.idToken) throw new Error("Google didn't finish signing you in. Try again.");
      const form = document.createElement("form");
      form.method = "POST"; form.action = `http://127.0.0.1:${port}/signin`; form.hidden = true;
      for (const [name, value] of [["code", m[2]], ["idToken", credential.idToken], ["accessToken", credential.accessToken || ""]]) {
        const i = document.createElement("input"); i.type = "hidden"; i.name = name; i.value = value; form.append(i);
      }
      document.body.append(form); form.submit(); form.remove();
    } catch (err) { btn.disabled = false; msg.textContent = errText(err); msg.className = "msg bad"; }
  };
}
