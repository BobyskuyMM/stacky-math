'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../js/backup.js');
const S = require('../js/sheet.js');
const L = require('../js/logic.js');

const SETTINGS = { op: '+', digits: 2, second: 1, regroup: true, remainder: false, decimals: 0, secondDecimal: false };

function page(number, symbols) {
  const sheet = S.create();
  for (const symbol of symbols) S.write(sheet, symbol);
  return { number, sheet };
}

function example(op, a, b, typed) {
  const session = L.createSession(L.ownProblem(op, a, b, 2).problem);
  for (const input of typed) L.type(session, input);
  return session;
}

function file(changes) {
  return B.create({
    version: '1.0.0', pages: [page(1, '2+3=5'), page(4, '1,5')], current: 4,
    example: L.serialize(example('+', '47', '38', '5'), SETTINGS), scale: 1.2, steps: '0', ...changes
  });
}

// The file with one change in it.
function edited(change) {
  const data = JSON.parse(file());
  change(data);
  return B.read(JSON.stringify(data));
}

test('everything comes back from the file', () => {
  const data = B.read(file());
  assert.deepEqual(data.pages.map((p) => p.number), [1, 4]);
  assert.deepEqual(data.pages[0].sheet.cells, page(1, '2+3=5').sheet.cells);
  assert.deepEqual(data.pages[1].sheet.cells, page(4, '1,5').sheet.cells);
  assert.deepEqual([data.current, data.scale, data.steps], [4, 1.2, '0']);
  assert.equal(L.serialize(data.example.session, data.example.settings), L.serialize(example('+', '47', '38', '5'), SETTINGS));
});

test('a sheet with lines, marks and a column direction survives', () => {
  const own = page(1, '345');
  S.newLine(own.sheet);
  for (const symbol of '+278') S.write(own.sheet, symbol);
  S.underline(own.sheet);
  S.toggleSmall(own.sheet);
  S.write(own.sheet, '1');
  S.toggleBar(own.sheet);
  const sheet = B.read(file({ pages: [own], current: 1 })).pages[0].sheet;
  assert.equal(S.serialize(sheet), S.serialize(own.sheet));
});

test('examples of all operations survive in any state', () => {
  for (const [op, a, b, typed] of [['-', '42', '17', '5.9'], ['*', '1,2', '34', '8,46'], [':', '2', '3', '0,6'], ['+', '1', '1', '2']]) {
    const session = example(op, a, b, typed);
    L.check(session);
    const text = L.serialize(session, { ...SETTINGS, op });
    const data = B.read(file({ example: text }));
    assert.equal(data.error, undefined, text);
    assert.equal(L.serialize(data.example.session, data.example.settings), text);
  }
});

test('a full book is under the size limit', () => {
  const sheet = S.create();
  for (let x = 0; x < S.COLS; x++) for (let y = 0; y < S.ROWS; y++) {
    sheet.cells[`${x},${y}`] = { text: '1', small: true, under: true, left: true, comma: true };
  }
  const pages = Array.from({ length: S.MAX_PAGES }, (_, i) => ({ number: i + 1, sheet }));
  const text = file({ pages, current: 1 });
  assert.ok(text.length < B.MAX_SIZE);
  assert.equal(B.read(text).pages.length, S.MAX_PAGES);
});

test('foreign files are refused', () => {
  for (const text of ['', 'hello', 'null', '5', '[]', '{}', '{"app":"other"}', '<html></html>']) {
    assert.deepEqual(B.read(text), { error: 'foreign' }, text);
  }
});

test('a cut off file is damaged at every length', () => {
  const text = file();
  for (let length = 30; length < text.length; length += 7) {
    assert.deepEqual(B.read(text.slice(0, length)), { error: 'damaged' });
  }
});

test('a file of a newer format is not guessed at', () => {
  assert.deepEqual(edited((data) => { data.format = 3; }), { error: 'newer' });
});

test('files of the first format still open', () => {
  assert.equal(edited((data) => { data.format = 1; }).error, undefined);
});

test('anything that would be left out makes the whole file damaged', () => {
  const changes = {
    'no format': (d) => { delete d.format; },
    'no pages': (d) => { d.pages = []; },
    'pages are text': (d) => { d.pages = 'x'; },
    'an empty page entry': (d) => { d.pages[0] = null; },
    'the same number twice': (d) => { d.pages[1].number = 1; },
    'number as a key': (d) => { d.pages[0].number = '__proto__'; },
    'negative number': (d) => { d.pages[0].number = -1; },
    'huge number': (d) => { d.pages[0].number = 1e21; },
    'no cells': (d) => { delete d.pages[0].sheet.cells; },
    'cells are a list': (d) => { d.pages[0].sheet.cells = []; },
    'text instead of a symbol': (d) => { d.pages[0].sheet.cells['6,1'].text = '<img src=x>'; },
    'a cell outside the sheet': (d) => { d.pages[0].sheet.cells['40,1'] = { text: '1' }; },
    'a cell with a strange key': (d) => { d.pages[0].sheet.cells['06,1'] = { text: '1' }; },
    'a cell that is nothing': (d) => { d.pages[0].sheet.cells['9,9'] = null; },
    'an unknown property': (d) => { d.pages[0].sheet.cells['6,1'].colour = 'red'; },
    'too many pages': (d) => { d.pages = Array.from({ length: 31 }, (_, i) => ({ ...d.pages[0], number: i + 1 })); },
    'no example': (d) => { delete d.example; },
    'an impossible example': (d) => { d.example.b = 'abc'; },
    'a digit that is no digit': (d) => { Object.keys(d.example.values).forEach((key) => { d.example.values[key] = 'x'; }); },
    'a cell the example does not have': (d) => { d.example.values.nothing = '1'; }
  };
  for (const [name, change] of Object.entries(changes)) assert.deepEqual(edited(change), { error: 'damaged' }, name);
});

test('a key like __proto__ among the cells does no harm', () => {
  const text = file().replace('"cells":{', '"cells":{"__proto__":{"text":"1"},');
  assert.deepEqual(B.read(text), { error: 'damaged' });
  assert.equal({}.text, undefined);
});

test('unknown settings are ignored', () => {
  for (const settings of [undefined, null, 'x', { scale: '1', steps: 7 }]) {
    const data = edited((d) => { d.settings = settings; });
    assert.deepEqual([data.scale, data.steps], [null, null]);
  }
});

test('an untouched device has nothing to lose', () => {
  const change = B.compare(B.read(file()), { pages: [page(1, '')], session: example('+', '11', '22', '') });
  assert.deepEqual([change.sheets, change.unsolved], [0, false]);
});

test('added sheets never take the number of one that is here', () => {
  const change = B.compare(B.read(file()), { pages: [page(1, '9'), page(7, '')], session: example('+', '11', '22', '3') });
  assert.deepEqual(change.add.map((p) => p.number), [8, 4]);
  assert.deepEqual([change.sheets, change.unsolved, change.fits, change.addExample], [1, true, true, false]);
});

test('sheets that are already here and empty ones are not added', () => {
  const data = B.read(file({ pages: [page(1, '2+3=5'), page(2, ''), page(3, '7')], current: 1 }));
  const change = B.compare(data, { pages: [page(5, '2+3=5')], session: example('+', '11', '22', '') });
  assert.deepEqual(change.add.map((p) => p.number), [3]);
  assert.equal(change.addExample, true);
});

test('no more sheets than the book can hold', () => {
  const here = (count) => ({
    pages: Array.from({ length: count }, (_, i) => page(i + 1, '8')), session: example('+', '11', '22', '')
  });
  assert.equal(B.compare(B.read(file()), here(28)).fits, true);
  assert.equal(B.compare(B.read(file()), here(29)).fits, false);
});
