import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCSV, parseRows, toCSV, sniffDelimiter } from '../docs/js/csv.js';

test('parses a simple table', () => {
  const t = parseCSV('a,b\n1,2\n3,4\n');
  assert.deepEqual(t.header, ['a', 'b']);
  assert.deepEqual(t.rows, [['1', '2'], ['3', '4']]);
});
test('quoted fields keep commas', () => assert.deepEqual(parseRows('"a,b",c\n'), [['a,b', 'c']]));
test('escaped quotes', () => assert.deepEqual(parseRows('"say ""hi""",x\n'), [['say "hi"', 'x']]));
test('embedded newline in quotes', () => assert.deepEqual(parseRows('"a\nb",c\n'), [['a\nb', 'c']]));
test('CRLF and trailing newline', () => assert.equal(parseCSV('a,b\r\n1,2\r\n').rows.length, 1));
test('BOM is stripped', () => assert.equal(parseCSV('﻿name,x\nA,1').header[0], 'name'));
test('ragged rows are padded and cut', () => {
  const t = parseCSV('a,b,c\n1\n1,2,3,4\n');
  assert.deepEqual(t.rows, [['1', '', ''], ['1', '2', '3']]);
});
test('duplicate and empty headers become unique', () => {
  assert.deepEqual(parseCSV('x,x,\n1,2,3').header, ['x', 'x (2)', 'column 3']);
});
test('blank lines are skipped', () => assert.equal(parseCSV('a,b\n\n1,2\n\n').rows.length, 1));
test('tab and semicolon delimiters are sniffed', () => {
  assert.equal(sniffDelimiter('a\tb\n1\t2'), '\t');
  assert.equal(sniffDelimiter('a;b;c\n1;2;3'), ';');
  assert.deepEqual(parseCSV('a;b\n1;2').rows, [['1', '2']]);
});
test('delimiter inside quotes does not fool the sniffer', () => assert.equal(sniffDelimiter('"a;b;c;d",x,y\n1,2,3'), ','));
test('empty input', () => assert.deepEqual(parseCSV(''), { header: [], rows: [] }));
test('last line without newline', () => assert.deepEqual(parseCSV('a,b\n1,2').rows, [['1', '2']]));
test('toCSV round-trips awkward values', () => {
  const h = ['n', 'note'], rows = [['1', 'a,b'], ['2', 'say "x"'], ['3', 'l1\nl2']];
  assert.deepEqual(parseCSV(toCSV(h, rows)), { header: h, rows });
});

test('maxRows stops parsing and flags truncation', () => {
  const text = 'a\n' + Array.from({ length: 50 }, (_, i) => i).join('\n');
  const t = parseCSV(text, undefined, 10);
  assert.equal(t.rows.length, 10);
  assert.equal(t.truncated, true);
});
test('maxRows leaves short files alone', () => {
  const t = parseCSV('a\n1\n2\n', undefined, 10);
  assert.equal(t.rows.length, 2);
  assert.equal(t.truncated, undefined);
});
test('exactly maxRows rows is not truncated', () => {
  assert.equal(parseCSV('a\n1\n2\n3\n', undefined, 3).truncated, undefined);
});
