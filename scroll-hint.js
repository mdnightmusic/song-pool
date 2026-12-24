/* Scroll bars are hidden everywhere. Where something still runs off the side, this adds a small
   arrow at the edge, so a mouse can reach the rest too. */
const WHERE = ".tablewrap";
const arrow = (dir, name) => `<button type="button" class="sh-${dir}" aria-label="${name}" tabindex="-1"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${dir === "right" ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7"}"/></svg></button>`;
const resized = new ResizeObserver(all => all.forEach(x => paint(x.target)));
function paint(box) {
  const more = box.scrollWidth - box.clientWidth, x = Math.abs(box.scrollLeft);
  let nav = box.querySelector(":scope>.sh-nav");
  if (more <= 2) { if (nav) nav.remove(); return; }
  if (!nav) {
    nav = document.createElement("div"); nav.className = "sh-nav"; nav.innerHTML = arrow("left", "Scroll left") + arrow("right", "Scroll right");
    nav.onclick = e => { const b = e.target.closest("button"); if (b) box.scrollBy({ left: (b.className === "sh-right" ? 1 : -1) * box.clientWidth * .6, behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }); };
    box.prepend(nav);
  }
  nav.classList.toggle("at-start", x < 3); nav.classList.toggle("at-end", x > more - 3);
}
let queued = false;
function scan() {
  queued = false;
  document.querySelectorAll(WHERE).forEach(box => {
    if (!box.dataset.sh) { box.dataset.sh = "1"; box.addEventListener("scroll", () => paint(box), { passive: true }); resized.observe(box); }
    paint(box);
  });
}
const queue = () => { if (!queued) { queued = true; requestAnimationFrame(scan); } };
new MutationObserver(queue).observe(document.getElementById("app"), { childList: true, subtree: true });
queue();
