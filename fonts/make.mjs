// Fills this folder with the fonts Song Pool uses, exactly as Google Fonts hands them out, so the site never has to ask Google.
// To add a font: put it in FONTS in portfolio-view.js (and in APP below if the app itself uses it), then run: node fonts/make.mjs
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import { FONTS } from "../portfolio-view.js";
const here = path.dirname(fileURLToPath(import.meta.url)), API = "https://fonts.googleapis.com/css2?";
// Google sends Windows a copy that's tuned for its screens. Everything else ignores the tuning, so that's the one to keep.
const UA = { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36" };
const W = ":wght@400;500;600;700", APP = ["Archivo" + W, "DM Sans:opsz,wght@9..40,400..700", "Inter" + W, "JetBrains Mono" + W, "Sora" + W, "Space Grotesk" + W, "Syne" + W];
const sheets = { app: APP, ...Object.fromEntries(Object.entries(FONTS).map(([k, [name, , weights]]) => [k, [name + (weights === 1 ? W : weights === 2 ? ":wght@400;700" : "")]])) };
const ask = async (url, as) => { const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error(`${r.status} ${url}`); return as === "text" ? r.text() : Buffer.from(await r.arrayBuffer()); };
const files = new Map(), names = new Map(), families = new Set(), css = {};
for (const [key, list] of Object.entries(sheets)) {
  let text; // now and then Google hands out a second version of a font, at an address with skey= in it, that draws a little differently: ask again until it's the usual one
  for (let i = 0; !text || text.includes("skey="); i++) { if (i > 7) throw new Error("Google keeps sending its other version of " + key); text = await ask(`${API}${list.map(f => "family=" + f.replace(/ /g, "+")).join("&")}&display=swap`, "text"); }
  const faces = [...text.matchAll(/\/\* ([\w-]+) \*\/\s*(@font-face \{[^}]+\})/g)].map(([, alphabet, rule]) => {
    const url = /url\((https:[^)]+)\)/.exec(rule)[1], [, dir, v] = /\/s\/([a-z0-9]+)\/(v\d+)\//.exec(url); families.add(dir); return { alphabet, rule, url, dir, v, weight: /font-weight: ([\d ]+)/.exec(rule)[1].replace(" ", "-") };
  });
  if (faces.length !== (text.match(/@font-face/g) || []).length) throw new Error("Google's stylesheet has changed shape: " + key);
  for (const f of faces) if (!files.has(f.url)) { // one file can serve every weight; where it doesn't, the weight goes in the name
    const each = new Set(faces.filter(x => x.dir === f.dir && x.alphabet === f.alphabet).map(x => x.url)).size > 1, name = [f.dir + (key === "app" && f.dir === "dmsans" ? "-sized" : ""), f.v, ...(each ? [f.weight] : []), f.alphabet].join("-") + ".woff2";
    if (names.has(name)) throw new Error("Two files want the name " + name); names.set(name, f.url); files.set(f.url, name);
  }
  css[key] = faces.map(f => f.rule.replace(f.url, files.get(f.url)).replace(/\s*\n\s*/g, "").replace(/([:,;{]) /g, "$1").replace(/ \{/, "{").replace(/;\}/, "}")).join("\n") + "\n";
}
let bytes = 0;
for (const [url, name] of files) { const b = await ask(url); if (b.toString("latin1", 0, 4) !== "wOF2") throw new Error("Not a font: " + url); bytes += b.length; fs.writeFileSync(path.join(here, name), b); }
for (const [key, text] of Object.entries(css)) fs.writeFileSync(path.join(here, key + ".css"), text);
for (const dir of families) { const t = await ask(`https://raw.githubusercontent.com/google/fonts/main/ofl/${dir}/OFL.txt`, "text"); if (!/SIL OPEN FONT LICENSE/i.test(t)) throw new Error("No open licence: " + dir); fs.writeFileSync(path.join(here, "licences", dir + ".txt"), t); }
const list = [...Object.keys(css).map(k => k + ".css"), ...files.values()].sort(); fs.writeFileSync(path.join(here, "files.json"), JSON.stringify(list, null, 1) + "\n"); // the phone app reads this to know what to carry
const extra = fs.readdirSync(here).filter(f => /\.(css|woff2)$/.test(f) && !list.includes(f));
console.log(`${files.size} font files, ${Math.round(bytes / 1024)} KB, ${Object.keys(css).length} stylesheets, ${families.size} licences.`, extra.length ? "No longer used: " + extra.join(", ") : "");
