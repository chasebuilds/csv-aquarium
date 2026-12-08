import test from 'node:test';
import assert from 'node:assert/strict';
import { mean, std, percentile, zscores, outliers } from '../docs/js/stats.js';
import { makeNumScale, makeCatScale, rampColor, paletteColor, OTHER_COLOR, hex, fromHex, mix } from '../docs/js/scale.js';

test('mean and std ignore NaN', () => {
  assert.equal(mean([1, 2, 3, NaN]), 2);
  assert.ok(Math.abs(std([2, 4, 4, 4, 5, 5, 7, 9]) - 2) < 1e-9);
});
test('percentile interpolates', () => {
  assert.equal(percentile([1, 2, 3, 4, 5], 0.5), 3);
  assert.equal(percentile([0, 10], 0.25), 2.5);
});
test('zscores are zero for constant data', () => assert.deepEqual(zscores([5, 5, 5]), [0, 0, 0]));
test('outliers: only values past 3 sd, most extreme first', () => {
  const a = Array.from({ length: 200 }, (_, i) => 100 + (i % 7));
  a.push(400); a.push(-250);
  const o = outliers(a, 3);
  assert.deepEqual(o, [201, 200]);
});
test('outliers: none in tame data', () => assert.deepEqual(outliers([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), []));
test('numeric scale normalises to 0..1 and clamps', () => {
  const s = makeNumScale(Array.from({ length: 101 }, (_, i) => i));
  assert.equal(s.norm(-50), 0);
  assert.equal(s.norm(500), 1);
  assert.ok(Math.abs(s.norm(50) - 0.5) < 0.02);
});
test('numeric scale goes log for heavy skew only', () => {
  const skew = Array.from({ length: 100 }, (_, i) => Math.exp(i / 10));
  assert.equal(makeNumScale(skew).log, true);
  assert.equal(makeNumScale([1, 2, 3, 4, 5, 6]).log, false);
});
test('numeric scale survives constants and empties', () => {
  assert.equal(makeNumScale([4, 4, 4]).norm(4), 0.5);
  assert.equal(makeNumScale([]).norm(1), 0.5);
});
test('category scale keeps top 8 and folds the rest into Other', () => {
  const raw = [];
  for (let i = 0; i < 12; i++) for (let k = 0; k < 12 - i; k++) raw.push('c' + i);
  const s = makeCatScale(raw, 8);
  assert.equal(s.levels.length, 9);
  assert.equal(s.levels[8], 'Other');
  assert.equal(s.index('c0'), 0);
  assert.equal(s.index('c11'), 8);
  assert.equal(s.count.reduce((a, b) => a + b, 0), raw.length);
});
test('category scale: blank is its own level, no Other when few', () => {
  const s = makeCatScale(['a', '', 'a'], 8);
  assert.deepEqual(s.levels, ['a', '(blank)']);
  assert.equal(s.other, false);
});
test('colour helpers', () => {
  assert.equal(hex(fromHex('#12ab34')), '#12ab34');
  assert.deepEqual(mix([0, 0, 0], [10, 20, 30], 0.5), [5, 10, 15]);
  assert.deepEqual(rampColor(0), rampColor(-4));
  assert.deepEqual(paletteColor(3, 3), OTHER_COLOR);
});
test('rank scale spreads out data that piles up in one corner', () => {
  const v = [...Array(90).fill(1), ...Array.from({ length: 10 }, (_, i) => 2 + i * 6)];
  const s = makeNumScale(v);
  assert.equal(s.mode, 'rank');
  assert.ok(s.norm(1) < 0.5 && s.norm(56) > 0.9);
  assert.ok(s.norm(2) > s.norm(1));
});
test('mode can be forced', () => assert.equal(makeNumScale([1, 2, 3, 4], { mode: 'linear' }).mode, 'linear'));
test('flat p1..p99 span falls back to min..max so a lone extreme is bigger', () => {
  const v = [...Array(200).fill(5), 80];
  const s = makeNumScale(v, { mode: 'linear' });
  assert.equal(s.hi, 80);
  assert.equal(s.norm(5), 0);
  assert.equal(s.norm(80), 1);
});
test('tables of 10 rows or fewer cannot have a 3 SD outlier', () => {
  assert.deepEqual(outliers([1, 1, 1, 1, 1, 1, 1, 1, 1, 1000], 3), []);
});
