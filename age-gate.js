/* Nobody under 16 can join. A new person gives a birth date, the sum is done here on their device, and the
   date is forgotten straight away. All that's ever kept is that they said they're old enough, or, on this
   device for a day, that they were turned away. The age matches the terms of service: change both together. */
export const MIN_AGE = 16;
const HOLD = "sp_age_hold", DAY = 864e5, MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/* "ok", "young", or a few words on what's wrong with the date */
export function ageCheck(day, month, year, now = new Date()) {
  const [d, m, y] = [day, month, year].map(x => /^\d{1,4}$/.test(String(x).trim()) ? +x : NaN);
  if (!String(day).trim() || !String(month).trim() || !String(year).trim()) return "Add your birth date first.";
  if (y < 1000 || Number.isNaN(y)) return "Write the year in full, like 1998.";
  const born = new Date(y, m - 1, d), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (born.getFullYear() !== y || born.getMonth() !== m - 1 || born.getDate() !== d) return "That date doesn't exist. Check the day and month.";
  if (born > today || y < today.getFullYear() - 120) return "Check the year.";
  return new Date(y + MIN_AGE, m - 1, d) <= today ? "ok" : "young";
}

/* Yes lasts until they sign out or close the page. No lasts a day, so a new date can't be tried straight away. */
let yes = false;
export const passed = () => yes;
export const forget = () => { yes = false; };
export function held(now = Date.now()) { try { const t = Number(localStorage.getItem(HOLD)); return t > now && t <= now + DAY; } catch (_) { return false; } }
export function hold() { yes = false; try { localStorage.setItem(HOLD, String(Date.now() + DAY)); } catch (_) {} }

/* Everyone who joins is asked this, so it's also where the terms are. */
const TERMS = `<p class="gate-hint gate-terms">By joining, you agree to the <a href="legal/terms.html" target="_blank" rel="noopener">terms</a> and the <a href="legal/privacy.html" target="_blank" rel="noopener">privacy policy</a>.</p>`;
/* The three boxes. `form` ties them to a form they sit outside of, so Enter still works. */
export const ageBoxes = (form = "") => {
  const f = form ? ` form="${form}"` : "";
  return `<fieldset class="agebox" id="ageBox" aria-describedby="ageHint"><legend>Birth date</legend>
    <input id="ageD"${f} inputmode="numeric" maxlength="2" autocomplete="bday-day" placeholder="Day" aria-label="Day">
    <select id="ageM"${f} autocomplete="bday-month" aria-label="Month"><option value="">Month</option>${MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join("")}</select>
    <input id="ageY"${f} inputmode="numeric" maxlength="4" autocomplete="bday-year" placeholder="Year" aria-label="Year">
  </fieldset><p class="gate-hint" id="ageHint" role="status">Only used to check your age. It isn't saved.</p>${TERMS}`;
};
/* Reads the boxes. True: carry on. False: it has said why, or called `young`. */
export function answer(box, young) {
  const $ = id => box.querySelector("#" + id), says = ageCheck($("ageD").value, $("ageM").value, $("ageY").value), hint = $("ageHint");
  if (says === "ok") { yes = true; hint.classList.remove("bad"); return true; }
  if (says === "young") { hold(); young(); return false; }
  hint.textContent = says; hint.classList.add("bad");
  (["ageD", "ageM", "ageY"].map($).find(i => !i.value.trim()) || (/year/i.test(says) ? $("ageY") : $("ageD"))).focus();
  return false;
}
export const tooYoung = () => `<h1>You can't join yet</h1><p>You need to be at least ${MIN_AGE} to use Song Pool, so we haven't made you an account. The date you gave wasn't saved.</p>
  <p class="gate-hint">Typed it wrong? You can try again on this device tomorrow.</p>`;
