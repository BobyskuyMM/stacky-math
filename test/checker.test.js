'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/sheet.js');
const C = require('../js/checker.js');
const L = require('../js/logic.js');

// A page from a drawing, one character per square, from column 5 and row 2. '-' and '*' are the minus
// and the multiplication sign, 'a'..'i' small digits 1..9, '.' a dot. ',' and '|' take no square: the
// comma goes after the last digit, the bar before the next one. A row of '_' is a line under the row above.
function draw(...rows) {
  const cells = {};
  let y = 1;
  const at = (x) => (cells[`${x},${y}`] ??= {});
  for (const text of rows) {
    if (/^[ _]*_[ _]*$/.test(text)) {
      [...text].forEach((c, i) => { if (c === '_') at(5 + i).under = true; });
      continue;
    }
    y++;
    let x = 5;
    for (const c of text) {
      if (c === ',') { at(x - 1).comma = true; continue; }
      if (c === '|') { at(x).left = true; continue; }
      if (c >= 'a' && c <= 'i') Object.assign(at(x), { text: String(c.charCodeAt(0) - 96), small: true });
      else if (c === '.') Object.assign(at(x), { text: S.DOT, small: true });
      else if (c !== ' ') at(x).text = c.replace('-', '\u2212').replace('*', '\u00d7');
      x++;
    }
  }
  return cells;
}

// 'right', 'wrong' or 'none' for a page with one record.
function verdict(...rows) {
  const result = C.check(draw(...rows));
  if (!result.checked) return 'none';
  assert.equal(result.checked, 1, rows.join('\n'));
  return result.mistakes ? 'wrong' : 'right';
}
function marks(...rows) {
  return C.check(draw(...rows)).records.flatMap((r) => r.wrong).sort();
}

test('the sign \u00b7 is multiplication, in a row and in a column', () => {
  const withDots = (...rows) => {
    const cells = draw(...rows);
    for (const cell of Object.values(cells)) if (cell.text === '\u00d7') cell.text = S.TIMES_DOT;
    const result = C.check(cells);
    return !result.checked ? 'none' : result.mistakes ? 'wrong' : 'right';
  };
  assert.equal(withDots('3*4=12'), 'right');
  assert.equal(withDots('3*4=13'), 'wrong');
  assert.equal(withDots('(1,5+2)*3=10,5'), 'right');
  assert.equal(withDots(' 24', '* 3', '___', ' 72'), 'right');
  assert.equal(withDots(' 24', '* 3', '___', ' 73'), 'wrong');
});

test('rows with an equals sign', () => {
  const right = ['2+3=5', '7-10=-3', '3*4=12', '12:4=3', '(1,5+2)*3-4:2=8,5', '2+3*4=14', '2+3=5=4+1', '5=2+3',
    '0,1+0,2=0,3', '1,50=1,5', '10:4=2,5', '-2+5=3', '((2+3)*2)=10', '2 + 3 = 5', '20-5-3=12', '24:4:2=3', '1:3=2:6',
    '12345678901*99999=1234555544421099'];
  for (const text of right) assert.equal(verdict(text), 'right', text);
  const wrong = ['2+3=6', '7-10=3', '3*4=13', '12:4=4', '2+3*4=20', '0,1+0,2=0,4', '2+3=5=4+2', '10:4=3,5'];
  for (const text of wrong) assert.equal(verdict(text), 'wrong', text);
});

test('rows that are unfinished or not understood are not checked', () => {
  const none = ['2+3=', '2+3', '=5', '12*12=1', '12*12=14', '1,5+1,7=3', '1,5+1,7=3,', '2+=5', '(2+3=5', '5:0=0',
    '2:3=0,67', '2:3=0,66', '2:3=0,7', '2++3=5', ')2+3(=5', '()=0', '2+3=5+1=6', '()+2=2', '1,2,3=1'];
  for (const text of none) assert.equal(verdict(text), 'none', text);
});

test('two records in one row are read separately', () => {
  const result = C.check(draw('2+3=5   4+4=9'));
  assert.deepEqual([result.checked, result.mistakes, result.rest], [2, 1, false]);
  assert.equal(C.check(draw('2+3=5 4+4=8')).mistakes, 0);
});

test('only the wrong result is marked', () => {
  assert.deepEqual(marks('2+3=6'), ['9,2']);
  assert.deepEqual(marks('2+3=5=7'), ['11,2']);
});

test('columns with plus and minus', () => {
  assert.equal(verdict(' 345', '+278', ' ___', ' 623'), 'right');
  assert.equal(verdict(' 345', '-278', ' ___', '  67'), 'right');
  assert.equal(verdict(' 345', '-278', ' ___', ' 067'), 'right');
  assert.equal(verdict(' 12,5', '+ 3,25', ' ____', ' 15,75'), 'right');
  assert.equal(verdict(' 99', '+ 1', '___', '100'), 'right');
  assert.equal(verdict(' 345', '', ''), 'none');
  assert.equal(verdict(' 345', '+278', ' ___', ' 633'), 'wrong');
  assert.deepEqual(marks(' 345', '+278', ' ___', ' 633'), ['7,4']);
  assert.equal(verdict(' 12', ' 13', '+14', ' __', ' 39'), 'right');
  assert.equal(verdict('+12', '+13', ' 14', ' __', ' 38'), 'wrong');
});

test('small carry digits and dots do not matter', () => {
  assert.equal(verdict(' aa', ' 345', '+278', ' ___', ' 623'), 'right');
  assert.equal(verdict(' . ', ' 345', '-278', ' ___', '  67'), 'right');
  assert.equal(verdict(' aa', ' 345', '+278', ' ___', ' 613'), 'wrong');
});

test('unfinished columns and lines without a sign are not checked', () => {
  assert.equal(verdict(' 345', '+278', ' ___'), 'none');
  assert.equal(verdict(' 345', '+278', ' ___', '   3'), 'none');
  assert.equal(verdict(' 345', '+278', ' ___', '  23'), 'none');
  assert.equal(verdict(' 345', ' 278', ' ___', ' 111'), 'none');
  assert.equal(verdict(' 345', '-400', ' ___', '  55'), 'none');
  assert.equal(C.check(draw(' 345', '+278', ' ___', '  23')).rest, true);
});

test('a wrong comma is marked at the comma', () => {
  const [record] = C.check(draw(' 1,25', '+2,50', ' ___', ' 37,5')).records;
  assert.equal(record.right, false);
  assert.deepEqual(record.wrong, []);
  assert.deepEqual(record.commas, ['7,4']);
});

test('multiplication by one digit', () => {
  assert.equal(verdict(' 247', '*  6', ' ___', '1482'), 'right');
  assert.equal(verdict(' 2,5', '* 4', ' __', '10,0'), 'right');
  assert.equal(verdict(' 2,5', '* 4', ' __', ' 10'), 'right');
  assert.equal(verdict(' 247', '*  6', ' ___', '1472'), 'wrong');
  assert.equal(verdict(' 247', '*  6', ' ___', '  82'), 'none');
});

test('multiplication with partial products', () => {
  assert.equal(verdict('  247', '*  36', '  ___', ' 1482', ' 741', '_____', ' 8892'), 'right');
  assert.equal(verdict('  247', '*  36', '  ___', ' 1482', '+7410', '_____', ' 8892'), 'right');
  assert.equal(verdict('  247', '*  36', '  ___', ' 1482', ' 741', '_____', ' 8893'), 'wrong');
  assert.equal(verdict('  247', '*  36', '  ___', ' 1482', ' 741'), 'none');
  assert.equal(verdict('  247', '*  36', '  ___', ' 1482'), 'none');
  assert.equal(verdict('  247', '*  36', '  ___', ' 8892'), 'right', 'the answer at once');
  assert.deepEqual(marks('  247', '*  36', '  ___', ' 1472', ' 741'), ['8,4']);
  assert.equal(verdict('  205', '* 104', '  ___', '  820', '205', '_____', '21320'), 'right');
  assert.equal(verdict('  2,4', '* 1,5', '  ___', '  120', '  24', ' ____', '  3,60'), 'right');
});

test('a multiplication without the line above the sum', () => {
  assert.equal(verdict('  12', '* 12', '  __', '  24', ' 12', ' 144'), 'right');
  assert.equal(verdict('  12', '* 12', '  __', '  24', ' 12', ' 144', ' ___'), 'right', 'the line is under the sum');
  assert.equal(verdict('  12', '* 12', '  __', '  24', ' 12', '  44'), 'none', 'unfinished');
  assert.equal(verdict('  123', '* 456', '  ___', '  738', ' 615', '492', '56088'), 'right');
  assert.equal(verdict('  205', '* 104', '  ___', '  820', '205', '21320'), 'right');
  assert.equal(verdict('  2,4', '* 1,5', '  ___', '  120', '  24', '  3,60'), 'right');
  assert.equal(verdict('   88', '*  61', '   __', '  528', ' 5368'), 'none', 'a product is left out');
  assert.deepEqual(marks('  12', '* 12', '  __', '  24', ' 12', ' 145'), ['8,6']);
  assert.deepEqual(marks('  12', '* 12', '  __', '  25', ' 12', ' 144'), ['8,4']);
  assert.equal(verdict('  12', '* 12', '  __', '  24', ' 12', ' 144', '  35', '  __', '  35'), 'none');
});

test('division with a bar', () => {
  assert.equal(verdict(' 738|6', '-6  |123', ' _', ' 13', '-12', ' __', '  18', ' -18', '  __', '   0'), 'right');
  assert.equal(verdict(' 738|6', '-6  |124', ' _', ' 13'), 'wrong');
  assert.equal(verdict(' 738|6', '-6  |12', ' _', ' 13'), 'none');
  assert.equal(verdict(' 738|6', '    |123'), 'right');
  assert.equal(verdict(' 738|6'), 'none');
  assert.equal(verdict(' 10|4', '   |2,5'), 'right');
  assert.equal(verdict(' 10|4', '   |2'), 'none');
  assert.equal(verdict(' 17|5', '-15|3', ' __', '  2'), 'right', 'with a remainder');
  assert.equal(verdict(' 17|5', '-15|3', ' __', '  3'), 'wrong', 'a wrong remainder');
});

test('a wrong step of a division is marked', () => {
  assert.deepEqual(marks(' 738|6', '-6  |1', ' _', ' 23'), ['6,4']);
});

test('the check changes nothing and reports an empty page', () => {
  const cells = draw(' 345', '+278', ' ___', ' 633', '2+2=5');
  const before = JSON.stringify(cells);
  C.check(cells);
  assert.equal(JSON.stringify(cells), before);
  assert.deepEqual(C.check({}), { records: [], checked: 0, mistakes: 0, rest: false });
  assert.deepEqual([C.check(draw('123')).checked, C.check(draw('123')).rest], [0, true]);
});

// ---- Right work is never called wrong, at any moment while it is being written ----

let seed = 7;
function random(max) { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * max); }
const int = (digits) => 10 ** (digits - 1) + random(9 * 10 ** (digits - 1));

function never(cells, what) {
  const result = C.check(cells);
  assert.equal(result.mistakes, 0, `${what}\n${JSON.stringify(result.records)}\n${JSON.stringify(cells)}`);
  return result;
}
// Writes text so that its last digit is in column `right`, in the order of the digits or backwards.
function put(s, right, y, text, rtl, what) {
  const items = [...text.matchAll(/(.)(,?)/g)];
  const order = items.map((_, i) => i);
  if (rtl) order.reverse();
  for (const i of order) {
    s[`${right - items.length + 1 + i},${y}`] = {
      ...s[`${right - items.length + 1 + i},${y}`], text: items[i][1], ...(items[i][2] && { comma: true }),
    };
    never(s, what);
  }
}
function line(s, y, from, to) { for (let x = from; x <= to; x++) s[`${x},${y}`] = { ...s[`${x},${y}`], under: true }; }
function decimal(n, scale) {
  const text = String(n).padStart(scale + 1, '0');
  return scale ? `${text.slice(0, -scale)},${text.slice(-scale)}` : text;
}

test('right sums and differences are never wrong', () => {
  for (let i = 0; i < 150; i++) {
    const scale = random(3);
    let [a, b] = [int(1 + random(5)), int(1 + random(5))];
    const plus = random(2);
    if (!plus && a < b) [a, b] = [b, a];
    const s = {};
    const what = `${a} ${plus ? '+' : '-'} ${b} scale ${scale}`;
    put(s, 15, 3, decimal(a, scale), false, what);
    s['8,4'] = { text: plus ? '+' : '\u2212' };
    put(s, 15, 4, decimal(b, scale), false, what);
    line(s, 4, 9, 15);
    put(s, 15, 5, decimal(plus ? a + b : a - b, scale), random(4) > 0, what);
    assert.equal(never(s, what).checked, 1, what);
  }
});

test('right multiplications are never wrong', () => {
  for (let i = 0; i < 150; i++) {
    const [a, b] = [int(1 + random(4)), int(1 + random(3))];
    const [p, q] = [random(2), random(2)];
    const s = {};
    const what = `${a} * ${b} scales ${p} ${q}`;
    put(s, 20, 3, decimal(a, p), false, what);
    s['13,4'] = { text: '\u00d7' };
    put(s, 20, 4, decimal(b, q), false, what);
    line(s, 4, 14, 20);
    const digits = [...String(b)].reverse();
    let y = 5;
    if (digits.length > 1) {
      digits.forEach((digit, place) => {
        if (digit === '0' && random(2)) return;
        put(s, 20 - place, y++, String(a * digit), random(4) > 0, what);
      });
      if (y <= 6) continue;
      if (i % 2) line(s, y - 1, 12, 20); // every second time the line is forgotten
    }
    put(s, 20, y, decimal(a * b, p + q), random(4) > 0, what);
    assert.equal(never(s, what).checked, 1, what);
  }
});

test('right divisions are never wrong', () => {
  for (let i = 0; i < 150; i++) {
    const divisor = random(3) ? 2 + random(8) : int(2);
    const dividend = random(3) ? divisor * int(1 + random(3)) : Math.max(divisor, int(1 + random(4)));
    const s = {};
    const what = `${dividend} : ${divisor}`;
    const text = String(dividend);
    put(s, 9 + text.length, 3, text, false, what);
    const bar = 10 + text.length;
    s[`${bar},3`] = { left: true };
    put(s, bar + String(divisor).length - 1, 3, String(divisor), false, what);
    s[`${bar},4`] = { left: true };
    let y = 4;
    let rest = 0;
    let quotient = '';
    [...text].forEach((digit, place) => {
      rest = rest * 10 + Number(digit);
      const column = 10 + place;
      if (quotient && y > 4) put(s, column, y - 1, rest >= 10 || random(2) ? String(rest) : digit, false, what);
      const by = Math.floor(rest / divisor);
      if (!quotient && !by) return;
      quotient += by;
      put(s, bar + quotient.length - 1, 4, quotient, false, what);
      if (!by && random(2)) return;
      const product = String(by * divisor);
      s[`${column - product.length},${y}`] = { text: '\u2212' };
      put(s, column, y, product, random(2), what);
      line(s, y, column - product.length + 1, column);
      rest -= by * divisor;
      if (rest || place === text.length - 1) put(s, column, y + 1, String(rest), false, what);
      y += 2;
    });
    never(s, what);
    if (dividend % divisor === 0) assert.equal(C.check(s).checked, 1, what);
  }
});

test('right rows are never wrong', () => {
  for (let i = 0; i < 200; i++) {
    const [a, b, c] = [int(1 + random(3)), int(1 + random(2)), 1 + random(9)];
    const text = [`${a}+${b}*${c}=${a + b * c}`, `(${a}+${b})*${c}=${(a + b) * c}`, `${a * c}:${c}-${b}=${a - b}`,
      `${decimal(a, 2)}+${decimal(b, 2)}=${decimal(a + b, 2)}`][random(4)];
    for (let n = 1; n <= text.length; n++) never(draw(text.slice(0, n)), text.slice(0, n));
    assert.equal(verdict(text), 'right', text);
  }
});

test('one wrong digit in a finished sum is found', () => {
  for (let i = 0; i < 100; i++) {
    const [a, b] = [int(3), int(3)];
    const answer = [...String(a + b)];
    const at = random(answer.length);
    answer[at] = String((Number(answer[at]) + 1 + random(9)) % 10);
    if (answer[0] === '0') continue;
    const s = draw(`  ${a}`, `+ ${b}`, '  ___', answer.join('').padStart(5));
    const [record] = C.check(s).records;
    assert.equal(record.right, false);
    assert.deepEqual(record.wrong, [`${5 + 5 - answer.length + at},4`]);
  }
});

// ---- Cases found in review ----

test('a dot between numbers is the multiplication sign', () => {
  for (const text of ['3.4=12', '3 . 4=12', '2.3+4=10', '2.(3+4)=14']) assert.equal(verdict(text), 'right', text);
  assert.equal(verdict('3.4=13'), 'wrong');
  assert.equal(verdict('2.2+3=5'), 'none', 'exercise number 2');
});

test('small digits in a row with an equals sign are not checked', () => {
  for (const text of ['5b=25', '3b+4b=25', '5b=26']) assert.equal(verdict(text), 'none', text);
});

test('thousands written apart are never wrong', () => {
  for (const text of ['1 000+500=1 500', '2 500*2=5000', '999+1=1 000', '1 200-200=1 000', '1 000 000-1=999 999', '1 234,5+1=1 235,5', '1 200,50-200=1 000,50']) {
    assert.equal(verdict(text), 'right', text);
  }
  assert.equal(verdict('1 000+500=1 600'), 'none');
  assert.equal(C.check(draw('2+3=5 4+4=8')).checked, 2);
  const two = C.check(draw('2+3=5 123+4=128'));
  assert.deepEqual([two.checked, two.mistakes], [2, 1]);
  assert.equal(verdict(' 1 500|5', '      |300'), 'none');
  assert.equal(verdict(' 1 500', '+  700', '______', ' 2 200'), 'none');
});

test('a difference of a division in wrong squares is not checked', () => {
  const crooked = C.check(draw(' 486|9', '-45 |54', ' __', ' 36', ' -36', '  __', '   0'));
  assert.equal(crooked.mistakes, 0);
});

test('wrong partial products with a right answer are marked', () => {
  const [record] = C.check(draw('  247', '*  36', '  ___', ' 1482', ' 999', '_____', ' 8892')).records;
  assert.equal(record.right, false);
  assert.ok(record.wrong.length && record.wrong.every((key) => key.endsWith(',5')));
});

test('a forgotten addend is not called right, carry digits written large are fine', () => {
  assert.equal(verdict('  12', '  13', '+ 14', '  __', '  27'), 'none');
  assert.equal(verdict('  12', '  13', '+ 14', '  __', '  39'), 'right');
  assert.equal(verdict('  1 ', '  18', '+ 14', '  __', '  32'), 'right');
  assert.equal(verdict('  1 ', '  52', '- 17', '  __', '  35'), 'right');
});

test('records on two lines, several factors in a column and clock time are not checked', () => {
  assert.equal(verdict('12+13+', '14=39'), 'none');
  assert.equal(verdict('50-12', '-14=24'), 'none');
  assert.equal(verdict('  2', '* 3', '* 4', '  _', ' 24'), 'none');
  assert.equal(verdict('  2', '  3', '* 4', '  _', ' 24'), 'none');
  assert.equal(verdict('2:30+1:15=3:45'), 'none');
});

test('work with a row out of place or a partial product left out is not called wrong', () => {
  assert.equal(C.check(draw(' 18|9', ' -18|2', ' __', '  0')).mistakes, 0);
  assert.equal(C.check(draw(' 36|6', '-36|6', ' __', '  0')).mistakes, 0);
  assert.equal(C.check(draw('    88', '*   61', '  ____', '  528', '______', '  5368')).mistakes, 0);
});

test('a division with a product that does not fit is not called right', () => {
  assert.equal(verdict(' 15|5', '-10|3', ' __', '  0'), 'wrong');
  assert.deepEqual(marks(' 15|5', '-10|3', ' __', '  0'), ['7,3']);
  assert.equal(verdict(' 15|5', '-10|3', ' __', '  5'), 'none');
});

test('steps of a division without its bar are not called wrong', () => {
  assert.equal(C.check(draw(' 738  6', '-6    123', ' _', ' 13', '-12', ' __', '  18', ' -18', '  __', '   0')).mistakes, 0);
});

// ---- Wrong work is never called right ----

// An example written as the program itself lays it out: [{ x, y, ...what to write }] in writing order.
// Small carry marks are left out. Nothing is written for a 0 that is not needed.
function written(op, a, b, places) {
  const problem = L.createProblem(op, a, b, places);
  const { bar, cells } = problem;
  const list = [];
  const put = (x, y, what) => list.push({ x: x + 6, y: y + 4, ...what });
  const comma = (x, y) => (problem.commas.some((c) => c.x === x && c.y === y && !c.with) ? { comma: true } : {});
  const sign = (text) => text.replace('-', '\u2212').replace('*', '\u00d7');
  for (const { x, y, text } of problem.givens) {
    if (bar && bar.from === 1 && y === 0) continue; // the same division before the commas were moved
    put(x, y, { text: sign(text), ...comma(x, y) });
  }
  if (bar) for (let y = bar.from; y <= bar.to; y++) put(bar.x + 1, y, { left: true });
  for (const { y, from, to } of problem.lines) {
    for (let x = from; x <= to; x++) if (!bar || from <= bar.x) put(x, y, { under: true });
  }
  for (const key of problem.steps) {
    const { x, y, kind, expected } = cells[key];
    if (!expected || /carry|borrow|appended/.test(kind)) continue;
    put(x, y, { text: expected, ...comma(x, y), ...(problem.comma && problem.comma.after === key && { comma: true }) });
  }
  return list;
}
function pageOf(list) {
  const cells = {};
  for (const { x, y, ...what } of list) cells[`${x},${y}`] = { ...cells[`${x},${y}`], ...what };
  return cells;
}
// The same work with one row moved, an empty row or a line with a hole.
function crooked(list, bar) {
  const y = list[random(list.length)].y;
  const by = random(2) ? 1 : -1;
  const kind = random(3);
  if (kind === 0 && !(bar && y <= 5)) return list.map((one) => (one.y === y && !one.under ? { ...one, x: one.x + by } : one));
  if (kind === 1) return list.map((one) => (one.y > y ? { ...one, y: one.y + 1 } : one));
  const hole = list.filter((one) => one.under)[random(list.filter((one) => one.under).length)];
  return list.filter((one) => one !== hole);
}

const withZeros = (n) => (random(3) ? n : Number([...String(n)].map((c, i) => (i && random(2) ? '0' : c)).join('')));
const some = (digits) => withZeros(int(1 + random(digits)));
const EXAMPLES = {
  sums: () => ['+', decimal(some(5), random(3)), decimal(some(5), random(3))],
  differences: () => { const [a, scale] = [some(5) + 1, random(3)]; return ['-', decimal(a, scale), decimal(1 + random(a), scale)]; },
  'products by one digit': () => ['*', decimal(some(4), random(3)), String(2 + random(8))],
  'products of several digits': () => ['*', decimal(some(4), random(3)), decimal(withZeros(int(2 + random(2))), random(2))],
  quotients: () => { const by = 2 + random(random(2) ? 8 : 60); return [':', String(by * some(4)), String(by)]; },
  'decimal quotients': () => { const by = 2 + random(8); return [':', decimal(by * some(3), 1 + random(2)), decimal(by, random(2)), 4]; },
  'quotients with a remainder': () => [':', String(some(4)), String(2 + random(20))],
};

for (const [name, make] of Object.entries(EXAMPLES)) {
  test(`one wrong digit anywhere is never called right, right work never wrong: ${name}`, () => {
    for (let i = 0; i < 25; i++) {
      const example = make();
      const what = example.join(' ');
      const right = written(...example);
      for (let n = 1; n <= right.length; n++) never(pageOf(right.slice(0, n)), what);
      const moved = crooked(right, example[0] === ':');
      for (let n = 1; n <= moved.length; n++) never(pageOf(moved.slice(0, n)), `crooked ${what}`);
      for (const [cells, all] of [[pageOf(right), true], [pageOf(moved), false]]) {
        for (const key of Object.keys(cells).filter((one) => /\d/.test(cells[one].text))) {
          for (let digit = all ? 0 : random(10); digit < 10; digit += all ? 1 : 10) {
            if (String(digit) === cells[key].text) continue;
            const result = C.check({ ...cells, [key]: { ...cells[key], text: String(digit) } });
            assert.ok(!result.checked || result.mistakes, `${what}: ${digit} in ${key} is called right`);
          }
        }
      }
    }
  });
}

test('a partial product with a wrong digit is not called right', () => {
  assert.deepEqual(marks('  505', '*  25', '  ___', ' 0525', '1010', '_____', '12625'), ['6,4']);
  assert.equal(verdict('  505', '*  25', '  ___', ' 2525', '1010', '_____', '12625'), 'right');
  assert.equal(verdict('  100', '*  25', '  ___', '  200', ' 200', '_____', ' 2500'), 'none', 'the same product twice');
  assert.equal(verdict('  350', '*  04', '  ___', ' 1400', '1750', '_____', '18900'), 'none');
});

test('a division is right only with all its steps right', () => {
  assert.deepEqual(marks(' 738|6', '-6  |123', ' _', ' 13', '-12', ' __', '  18', ' -12', '  __', '   0'), ['8,7']);
  assert.deepEqual(marks(' 738|6', '-6  |123', ' _', ' 03', '-12', ' __', '  18', ' -18', '  __', '   0'), ['6,4']);
  assert.equal(verdict(' 738|6', '-6  |123', ' _', ' 13'), 'none', 'the work is not finished');
  assert.equal(verdict(' 51|82', '- 0|0', '  _', ' 51'), 'none', 'never wrong');
  assert.equal(verdict(' 1,12|7', '- 7 |0,16', '  _', '  42', ' -42', '  __', '   0'), 'right');
  const under = C.check(draw(' 15|5', '-15|3', ' __', '  0', '123'));
  assert.deepEqual([under.checked, under.mistakes, under.rest], [1, 0, true]);
});

test('a difference without the next digit beside it is not called wrong', () => {
  assert.equal(verdict(' 124|2', '-12 |62', ' __', '  0', '  -4', '   _', '   0'), 'none');
  for (const by of [2, 4, 8]) {
    for (let n = by * 11; n < 3000; n += by) {
      const digits = [...String(n)];
      const rows = [` ${n}|${by}`];
      let left = 0;
      digits.forEach((digit, i) => {
        const minuend = left * 10 + Number(digit);
        left = minuend % by;
        if (minuend < by) return;
        const product = String(minuend - left);
        rows.push(`-${product}`.padStart(i + 2), '_'.repeat(product.length).padStart(i + 2), String(left).padStart(i + 2));
      });
      rows[1] = `${rows[1].padEnd(digits.length + 1)}|${n / by}`;
      assert.equal(C.check(draw(...rows)).mistakes, 0, rows.join('\n'));
    }
  }
});

test('a right answer with a partial product left out is not checked', () => {
  const all = ['  738', ' 615', '492'];
  const product = (...rows) => verdict('  123', '* 456', '  ___', ...rows, '_____', '56088');
  assert.equal(product(...all), 'right');
  for (const row of all) assert.equal(product(...all.filter((one) => one !== row)), 'none', row);
  assert.equal(verdict('  123', '* 406', '  ___', '  738', '492', '_____', '49938'), 'right', 'zeros left out');
  assert.equal(verdict('  123', '* 406', '  ___', '  738', ' 000', '492', '_____', '49938'), 'right', 'zeros written');
});

test('carry digits written large must be the right ones', () => {
  assert.equal(verdict(' 10 ', ' 331', '+475', '____', ' 806'), 'right');
  assert.equal(verdict(' 10 ', ' 321', '+475', '____', ' 806'), 'none');
  assert.equal(verdict(' 11 ', ' 331', '+475', '____', ' 806'), 'none');
});

test('the sum of a long product may be written in any order, also apart from its factors', () => {
  assert.equal(C.check(draw('  350', '*  54', '  ___', ' 1400', '1750', '_____', '   90')).mistakes, 0);
  assert.equal(verdict('  350', '*  54', '  ___', '  140', ' 175', '_____', '  90'), 'none');
  assert.equal(C.check(draw('   0,8', '* 0,58', '  ___', '', '   64', '+ 40', ' ____', ' 0464')).mistakes, 0);
});
