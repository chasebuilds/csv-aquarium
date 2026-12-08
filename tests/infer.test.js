import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNumber, parseDate, buildTable, isNumeric, formatValue } from '../docs/js/infer.js';

test('parseNumber handles currency, commas, percent, parens', () => {
  assert.equal(parseNumber('$1,234.50'), 1234.5);
  assert.equal(parseNumber('45%'), 45);
  assert.equal(parseNumber('(12)'), -12);
  assert.equal(parseNumber('-3e2'), -300);
});
test('parseNumber rejects words and blanks', () => {
  assert.ok(Number.isNaN(parseNumber('abc')));
  assert.ok(Number.isNaN(parseNumber('')));
  assert.ok(Number.isNaN(parseNumber('12abc')));
});
test('parseDate reads ISO dates only', () => {
  assert.equal(parseDate('2025-01-02'), Date.UTC(2025, 0, 2));
  assert.ok(Number.isNaN(parseDate('1/2/2025')));
});
test('types: num, date, cat, text', () => {
  const rows = Array.from({ length: 60 }, (_, i) => [`item ${i}`, String(i * 3), ['a', 'b', 'c'][i % 3], `2025-01-${String((i % 28) + 1).padStart(2, '0')}`]);
  const t = buildTable(['name', 'qty', 'kind', 'day'], rows);
  assert.deepEqual(t.cols.map(c => c.type), ['text', 'num', 'cat', 'date']);
  assert.equal(t.label, 0);
});
test('id-like column names are never numeric', () => {
  const rows = Array.from({ length: 30 }, (_, i) => [String(1000 + i)]);
  assert.equal(buildTable(['gbifKey'], rows).cols[0].type, 'text');
});
test('mostly numeric column with a few blanks is numeric', () => {
  const rows = Array.from({ length: 20 }, (_, i) => [i === 3 ? '' : String(i)]);
  const c = buildTable(['v'], rows).cols[0];
  assert.equal(c.type, 'num');
  assert.ok(Number.isNaN(c.num[3]));
});
test('isNumeric and formatValue', () => {
  const t = buildTable(['d'], [['2025-03-04'], ['2025-03-05']]);
  assert.ok(isNumeric(t.cols[0]));
  assert.equal(formatValue(t.cols[0], 1), '2025-03-05');
});
