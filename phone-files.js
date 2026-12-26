/* Which files make up the app, and the one change a phone needs: Google's Firebase code comes from the app
   itself, so it opens with no connection. Used when the app is built (phone/prepare.mjs) and when it updates. */
export const LIB = "https://www.gstatic.com/firebasejs/", LIBS = ["app", "auth", "firestore", "storage"];
export const listOf = sw => [...new Set(["index.html", ...(/const SHELL = (\[[^\]]*\])/.exec(sw) ? JSON.parse(/const SHELL = (\[[^\]]*\])/.exec(sw)[1]) : []).map(f => f.split("?")[0]).filter(f => f !== "./")])].filter(f => /^(fonts\/)?[\w.-]+$/.test(f));
export const fontsIn = json => JSON.parse(json).filter(f => /^[\w.-]+\.(css|woff2)$/.test(f)).map(f => "fonts/" + f); /* fonts/files.json: every font, so all of them work with no connection */
export const versionOf = html => (/app\.js\?v=([\w.-]+)/.exec(html) || [])[1] || "";
export const libBase = app => (/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\//.exec(app) || [])[0] || "";
export const isText = f => /\.(js|css|html|webmanifest)$/.test(f);
export const forPhone = (text, inLib) => text.replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\//g, inLib ? "./" : "./lib/");
