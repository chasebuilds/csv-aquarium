import { isNumeric } from './infer.js';
import { makeNumScale, makeCatScale, rampColor, paletteColor, RAMP } from './scale.js';
import { outliers } from './stats.js';

export const CHANNELS = ['size', 'color', 'speed', 'depth', 'school'];

// Turns "which column drives which channel" into per-fish targets (all 0..1 except colour and school).
export function buildTargets(table, mapping) {
  const n = table.n;
  const colOf = ch => table.cols.find(c => c.name === mapping[ch]);
  const out = {
    size: new Float32Array(n).fill(0.5), speed: new Float32Array(n).fill(0.5), depth: new Float32Array(n).fill(0.5),
    color: new Float32Array(n * 3), school: new Int32Array(n), legends: {}, schoolLevels: ['All'],
  };
  const unitFor = (ch, arr, opts) => {
    const col = colOf(ch);
    if (!col) { out.legends[ch] = { kind: 'none' }; return; }
    if (isNumeric(col)) {
      const s = makeNumScale(col.num, opts);
      for (let i = 0; i < n; i++) arr[i] = s.norm(col.num[i]);
      out.legends[ch] = { kind: 'num', lo: s.lo, hi: s.hi, log: s.log, mode: s.mode, date: col.type === 'date' };
    } else {
      const s = makeCatScale(col.raw, 8);
      const d = Math.max(1, s.levels.length - 1);
      for (let i = 0; i < n; i++) arr[i] = s.index(col.raw[i]) / d;
      out.legends[ch] = { kind: 'cat', levels: s.levels };
    }
  };
  unitFor('size', out.size);
  unitFor('speed', out.speed);
  unitFor('depth', out.depth, { mode: 'rank' }); // spread fish evenly through the water

  const cc = colOf('color');
  if (!cc) {
    out.legends.color = { kind: 'none' };
    for (let i = 0; i < n; i++) out.color.set(rampColor(0.55), i * 3);
  } else if (isNumeric(cc)) {
    const s = makeNumScale(cc.num);
    for (let i = 0; i < n; i++) out.color.set(rampColor(s.norm(cc.num[i])), i * 3);
    out.legends.color = { kind: 'num', lo: s.lo, hi: s.hi, log: s.log, mode: s.mode, date: cc.type === 'date', ramp: RAMP };
  } else {
    const s = makeCatScale(cc.raw, 8);
    const oi = s.other ? s.levels.length - 1 : -1;
    for (let i = 0; i < n; i++) out.color.set(paletteColor(s.index(cc.raw[i]), oi), i * 3);
    out.legends.color = { kind: 'cat', levels: s.levels, other: oi };
  }

  const sc = colOf('school');
  if (!sc) out.legends.school = { kind: 'none' };
  else if (isNumeric(sc)) {
    // numbers school by quintile
    const s = makeNumScale(sc.num);
    for (let i = 0; i < n; i++) out.school[i] = Math.min(4, Math.floor(s.norm(sc.num[i]) * 5));
    out.schoolLevels = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'];
    out.legends.school = { kind: 'cat', levels: out.schoolLevels };
  } else {
    const s = makeCatScale(sc.raw, 8);
    for (let i = 0; i < n; i++) out.school[i] = s.index(sc.raw[i]);
    out.schoolLevels = s.levels;
    out.legends.school = { kind: 'cat', levels: s.levels };
  }
  return out;
}

// Outlier fish are those more than 3 standard deviations from the mean on the size column.
export function findOutliers(table, sizeName) {
  const col = table.cols.find(c => c.name === sizeName);
  if (!col || !isNumeric(col)) return [];
  return outliers(col.num, 3);
}

// Filters: { col, kind:'cat'|'range'|'text', value | min,max | text } -> Uint8Array of 1 (match) / 0
export function applyFilter(table, f) {
  const n = table.n, ok = new Uint8Array(n).fill(1);
  if (!f) return ok;
  const col = table.cols.find(c => c.name === f.col);
  if (!col) return ok;
  for (let i = 0; i < n; i++) {
    if (f.kind === 'cat') ok[i] = (f.value === '' && !f.blank) || col.raw[i] === f.value ? 1 : 0;
    else if (f.kind === 'range') { const v = col.num[i]; ok[i] = v >= f.min && v <= f.max ? 1 : 0; }
    else ok[i] = col.raw[i].toLowerCase().includes(String(f.text || '').toLowerCase()) ? 1 : 0;
  }
  return ok;
}

// Sensible first mapping for any table: pick columns by type.
export function defaultMapping(table) {
  const num = table.cols.filter(isNumeric);
  const cat = table.cols.filter(c => c.type === 'cat').sort((a, b) => new Set(a.raw).size - new Set(b.raw).size);
  const pick = (arr, k) => arr[k % Math.max(1, arr.length)]?.name || '';
  const nonDate = num.filter(c => c.type === 'num');
  return {
    size: pick(nonDate.length ? nonDate : num, 0),
    color: cat.length ? pick(cat, 0) : pick(nonDate, 1),
    speed: pick(nonDate.length ? nonDate : num, 1),
    depth: pick(nonDate.length ? nonDate : num, 2),
    school: cat.length ? pick(cat.filter(c => new Set(c.raw).size >= 2 && new Set(c.raw).size <= 12), 0) || pick(cat, 0) : '',
  };
}
