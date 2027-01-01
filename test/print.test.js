'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { splitRows } = require('../js/print.js');
const S = require('../js/sheet.js');

// 'x' = a row with writing, '.' = an empty row
const split = (rows, first, rest) =>
  splitRows(rows.length, first, rest, (y) => rows[y] === '.').map((p) => rows.slice(p.from, p.to));

test('work that fits stays on one page', () => {
  assert.deepEqual(split('.xxx.', 5, 9), ['.xxx.']);
});

test('no row is lost or repeated when there is no place to break', () => {
  assert.deepEqual(split('xxxxxxxxxxx', 3, 5), ['xxx', 'xxxxx', 'xxx']);
});

test('a page ends before an empty row, so that an example is not divided', () => {
  assert.deepEqual(split('xxx.xxx', 5, 5), ['xxx', '.xxx']);
  assert.deepEqual(split('x.xxxxxxx', 6, 6), ['x.xxxx', 'xxx'], 'but not if most of the page stays free');
});

test('pages with nothing on them are left out', () => {
  assert.deepEqual(split('xxxx.', 4, 4), ['xxxx']);
  assert.deepEqual(split('xx........x', 2, 4), ['xx', '.x']);
});

test('the filled area has one free square around it, inside the sheet', () => {
  const s = S.create();
  assert.equal(S.filledArea(s), null);
  S.select(s, 5, 3);
  S.write(s, '1');
  S.toggleBar(s); // at 6,3
  assert.deepEqual(S.filledArea(s), { x: 4, y: 2, cols: 4, rows: 3 });
  S.select(s, 0, 0);
  S.write(s, '1');
  S.select(s, S.COLS - 1, S.ROWS - 1);
  S.write(s, '1');
  assert.deepEqual(S.filledArea(s), { x: 0, y: 0, cols: S.COLS, rows: S.ROWS });
});
