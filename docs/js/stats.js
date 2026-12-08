export function mean(a) {
  let s = 0, n = 0;
  for (const v of a) if (Number.isFinite(v)) { s += v; n++; }
  return n ? s / n : NaN;
}

// Population standard deviation (what a z-score on the whole tank means).
export function std(a) {
  const m = mean(a);
  let s = 0, n = 0;
  for (const v of a) if (Number.isFinite(v)) { s += (v - m) ** 2; n++; }
  return n ? Math.sqrt(s / n) : NaN;
}

export function percentile(a, p) {
  const s = Array.from(a).filter(Number.isFinite).sort((x, y) => x - y);
  if (!s.length) return NaN;
  const k = (s.length - 1) * Math.min(1, Math.max(0, p));
  const lo = Math.floor(k), hi = Math.ceil(k);
  return s[lo] + (s[hi] - s[lo]) * (k - lo);
}

export function zscores(a) {
  const m = mean(a), sd = std(a);
  return Array.from(a, v => (Number.isFinite(v) && sd > 0 ? (v - m) / sd : 0));
}

// Indices whose |z| is more than k standard deviations (default 3), most extreme first.
export function outliers(a, k = 3) {
  const z = zscores(a);
  const out = [];
  z.forEach((v, i) => { if (Math.abs(v) > k) out.push(i); });
  return out.sort((i, j) => Math.abs(z[j]) - Math.abs(z[i]));
}
