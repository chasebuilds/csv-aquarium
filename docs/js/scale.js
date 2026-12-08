import { percentile } from './stats.js';

// Numeric scale: clamps to the 1st..99th percentile so one giant value cannot flatten everyone else.
// Heavily skewed positive data goes on a log scale; data that piles up in one corner (most frogs have
// one name language) goes on a rank scale so the fish still spread out. opts.mode forces 'linear'|'log'|'rank'.
export function makeNumScale(values, opts = {}) {
  const v = Array.from(values).filter(Number.isFinite).sort((x, y) => x - y);
  if (!v.length) return { lo: 0, hi: 1, log: false, mode: 'linear', norm: () => 0.5 };
  const clip = opts.clip ?? 0.01;
  let lo = percentile(v, clip), hi = percentile(v, 1 - clip);
  if (opts.exact || hi - lo <= 0) { lo = v[0]; hi = v[v.length - 1]; } // flat p1..p99 span: fall back to min..max so a lone extreme still stands out
  const p5 = percentile(v, 0.05), p95 = percentile(v, 0.95), med = percentile(v, 0.5);
  let mode = opts.mode;
  if (!mode) {
    if (lo > 0 && p5 > 0 && p95 / p5 > 30) mode = 'log';
    else if (hi > lo && (med - lo) / (hi - lo) < 0.12) mode = 'rank';
    else mode = 'linear';
  }
  const log = mode === 'log';
  if (mode === 'rank') {
    const n = v.length;
    const norm = x => {
      if (!Number.isFinite(x) || n < 2) return 0.5;
      let a = 0, b = n; while (a < b) { const m = (a + b) >> 1; if (v[m] < x) a = m + 1; else b = m; }
      const first = a; b = n; while (a < b) { const m = (a + b) >> 1; if (v[m] <= x) a = m + 1; else b = m; }
      return Math.min(1, Math.max(0, ((first + a - 1) / 2) / (n - 1)));
    };
    return { lo, hi, log: false, mode, norm };
  }
  const f = log ? Math.log : (x => x);
  const flo = f(lo), fhi = f(hi), span = fhi - flo;
  const norm = x => {
    if (!Number.isFinite(x) || span <= 0) return 0.5;
    const t = (f(Math.max(x, log ? lo || 1e-12 : -Infinity)) - flo) / span;
    return t < 0 ? 0 : t > 1 ? 1 : t;
  };
  return { lo, hi, log, mode, norm };
}

// Category scale: the `max` most common values keep their own slot, everything else is "Other".
export function makeCatScale(raw, max = 8) {
  const counts = new Map();
  for (const r of raw) { const k = r === '' ? '(blank)' : r; counts.set(k, (counts.get(k) || 0) + 1); }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const keep = ranked.slice(0, max).map(e => e[0]);
  const other = ranked.length > max;
  const levels = other ? [...keep, 'Other'] : keep;
  const slot = new Map(keep.map((k, i) => [k, i]));
  const index = r => { const k = r === '' ? '(blank)' : r; return slot.has(k) ? slot.get(k) : keep.length; };
  const count = levels.map((l, i) => (l === 'Other' && other ? ranked.slice(max).reduce((s, e) => s + e[1], 0) : counts.get(l)));
  return { levels, other, index, count };
}

export const hex = c => '#' + c.map(x => Math.round(x).toString(16).padStart(2, '0')).join('');
export function fromHex(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export const RAMP = ['#3a36c9', '#1aa7d6', '#47d6a0', '#ffd23f', '#ff7a3d', '#e8344f'].map(fromHex);
export function rampColor(t, stops = RAMP) {
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  return mix(stops[i], stops[i + 1], x - i);
}

export const PALETTE = ['#ff6b4a', '#ffc233', '#2fd5b0', '#3aa0ff', '#b46bff', '#ff5fa8', '#8be04a', '#ff9a3d'].map(fromHex);
export const OTHER_COLOR = fromHex('#8fa3b5');
export function paletteColor(i, otherIndex = -1) {
  return i === otherIndex ? OTHER_COLOR : PALETTE[i % PALETTE.length];
}
