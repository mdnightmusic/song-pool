/* The Studio tab: into the web version on the left, the Windows app on the right. */
const ROWS = [["#c8ff16", [[0, 22], [24, 22], [50, 34]]], ["#a78bfa", [[8, 16], [34, 28], [66, 20]]], ["#5ee0ff", [[0, 46], [50, 20]]], ["#ff7ab6", [[18, 26], [50, 12], [66, 26]]], ["#f5f5f2", [[34, 14], [58, 34]]]];
const picture = () => `<svg class="stt-pic" viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true">${ROWS.map(([c, l], y) => l.map(([x, w]) => `<rect x="${x + 2}" y="${2 + y * 6.2}" width="${w}" height="5" rx=".7" fill="${c}"/>`).join("")).join("")}</svg><i class="stt-line" aria-hidden="true"></i>`;
/* o.web, o.app: where each goes. o.app is empty where a Windows program is no use, like the phone app. */
export function open(box, o) {
  box.innerHTML = `<section class="stt"><div class="stt-top"><div class="stt-art">${picture()}</div><h1>Studio</h1><p>Make beats, record and mix. What you make can come straight into your projects.</p></div>
    <div class="stt-ways${o.app ? "" : " one"}"><a class="stt-way go" href="${o.web}" target="_blank" rel="noopener"><b>Enter</b><span>Opens in your browser. Nothing to install.</span></a>${o.app ? `<a class="stt-way" href="${o.app}" target="_blank" rel="noopener" data-winapp><b>Download</b><span>The Windows app. 4 MB, works with no internet and runs your plugins.</span></a>` : ""}</div>
    ${o.app ? `<p class="stt-note">Windows may say it doesn't know who made it yet. Press <b>More info</b>, then <b>Run anyway</b>.</p>` : ""}</section>`;
}
