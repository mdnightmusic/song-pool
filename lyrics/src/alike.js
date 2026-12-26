export const plain = w => String(w || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]/gu, "");
/* 1 the same, 0 nothing alike. */
export function alike(a, b) {
  if (a === b) return 1; const n = a.length, m = b.length; if (!n || !m || Math.abs(n - m) > Math.max(n, m) * .6) return 0;
  let row = Array.from({ length: m + 1 }, (_, i) => i);
  for (let i = 1; i <= n; i++) { let was = row[0]; row[0] = i; for (let j = 1; j <= m; j++) { const up = row[j]; row[j] = Math.min(up + 1, row[j - 1] + 1, was + (a[i - 1] === b[j - 1] ? 0 : 1)); was = up; } }
  return 1 - row[m] / Math.max(n, m);
}
