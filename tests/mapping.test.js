import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCSV } from '../docs/js/csv.js';
import { buildTable } from '../docs/js/infer.js';
import { buildTargets, findOutliers, applyFilter, defaultMapping } from '../docs/js/mapping.js';
import { makeCoffee, makeKentucky, KY_COUNTIES, regionOf, rng } from '../docs/js/datasets.js';
import { encodeState, decodeState } from '../docs/js/share.js';

const tableOf = d => { const p = parseCSV(d.csv); return buildTable(p.header, p.rows); };

test('coffee: 365 days, sensible types', () => {
  const t = tableOf(makeCoffee());
  assert.equal(t.n, 365);
  const ty = Object.fromEntries(t.cols.map(c => [c.name, c.type]));
  assert.equal(ty.date, 'date'); assert.equal(ty.customers, 'num'); assert.equal(ty.weather, 'cat'); assert.equal(ty.promo, 'cat');
});
test('coffee: planted festival days are size outliers', () => {
  const t = tableOf(makeCoffee());
  assert.ok(findOutliers(t, 'customers').length >= 3);
});
test('kentucky: 120 unique counties, sample data is deterministic', () => {
  assert.equal(KY_COUNTIES.length, 120);
  assert.equal(new Set(KY_COUNTIES).size, 120);
  assert.equal(makeKentucky(5).csv, makeKentucky(5).csv);
  assert.equal(regionOf('Pike'), 'Eastern Mountains');
});
test('kentucky: Jefferson is a population outlier', () => {
  const t = tableOf(makeKentucky());
  const o = findOutliers(t, 'population');
  assert.ok(o.length >= 1);
  assert.equal(t.cols[0].raw[o[0]], 'Jefferson');
});
test('rng is seeded', () => { assert.equal(rng(3)(), rng(3)()); assert.notEqual(rng(3)(), rng(4)()); });
test('buildTargets: ranges, colours and schools line up with the table', () => {
  const t = tableOf(makeKentucky());
  const m = { size: 'population', color: 'region', speed: 'unemploymentPct', depth: 'medianIncome', school: 'region' };
  const g = buildTargets(t, m);
  assert.equal(g.size.length, 120);
  for (const v of [...g.size, ...g.speed, ...g.depth]) assert.ok(v >= 0 && v <= 1);
  assert.equal(g.color.length, 360);
  assert.equal(g.legends.color.kind, 'cat');
  assert.equal(g.schoolLevels.length, 7);
  assert.ok(Math.max(...g.school) < 7);
});
test('buildTargets: numeric colour makes a ramp legend; missing column is neutral', () => {
  const t = tableOf(makeKentucky());
  const g = buildTargets(t, { color: 'medianAge', size: '', speed: '', depth: '', school: '' });
  assert.equal(g.legends.color.kind, 'num');
  assert.equal(g.legends.size.kind, 'none');
  assert.equal(g.size[0], 0.5);
});
test('buildTargets: categorical column can drive size (ranked)', () => {
  const t = tableOf(makeKentucky());
  const g = buildTargets(t, { size: 'region', color: '', speed: '', depth: '', school: '' });
  assert.ok(new Set(g.size).size > 1);
});
test('numeric school column buckets into 5', () => {
  const t = tableOf(makeKentucky());
  const g = buildTargets(t, { school: 'population', size: '', color: '', speed: '', depth: '' });
  assert.equal(g.schoolLevels.length, 5);
});
test('filters: category, range, text', () => {
  const t = tableOf(makeKentucky());
  const eastern = applyFilter(t, { col: 'region', kind: 'cat', value: 'Eastern Mountains' });
  assert.ok(eastern.reduce((a, b) => a + b, 0) > 20);
  const rich = applyFilter(t, { col: 'medianIncome', kind: 'range', min: 60000, max: 1e9 });
  assert.ok(rich.reduce((a, b) => a + b, 0) < 60);
  const txt = applyFilter(t, { col: 'county', kind: 'text', text: 'MAD' });
  assert.equal(txt.reduce((a, b) => a + b, 0), 1);
  assert.equal(applyFilter(t, null).every(v => v === 1), true);
});
test('defaultMapping picks real columns', () => {
  const t = tableOf(makeCoffee());
  const m = defaultMapping(t), names = t.cols.map(c => c.name);
  for (const v of Object.values(m)) assert.ok(v === '' || names.includes(v));
  assert.ok(m.size);
});
test('share link round trip, preset tanks only', () => {
  const s = encodeState({ tank: 'coffee', mapping: { size: 'revenue', color: 'weather' }, theme: 'dark' });
  const d = decodeState('#' + s);
  assert.equal(d.tank, 'coffee'); assert.equal(d.mapping.size, 'revenue'); assert.equal(d.theme, 'dark');
  assert.equal(encodeState({ tank: 'custom', mapping: {} }), '');
});
test('share link ignores junk and unknown columns', () => {
  const d = decodeState('tank=evil&size=nope&theme=neon', ['a', 'b']);
  assert.equal(d.tank, null); assert.deepEqual(d.mapping, {}); assert.equal(d.theme, null);
});
test('share link never contains row data', () => {
  const t = tableOf(makeKentucky());
  const s = encodeState({ tank: 'kentucky', mapping: { size: 'population' }, theme: 'light' });
  assert.ok(s.length < 120);
  assert.ok(!s.includes(t.cols[0].raw[0]));
});
test('blank category filter matches only blanks, empty value means all', () => {
  const t = buildTable(['k'], [['a'], [''], ['b'], ['']]);
  assert.deepEqual(Array.from(applyFilter(t, { col: 'k', kind: 'cat', value: '', blank: true })), [0, 1, 0, 1]);
  assert.deepEqual(Array.from(applyFilter(t, { col: 'k', kind: 'cat', value: '' })), [1, 1, 1, 1]);
});
