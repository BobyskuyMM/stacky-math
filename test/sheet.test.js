'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/sheet.js');

function writeAll(sheet, symbols) {
  for (const symbol of symbols) assert.ok(S.write(sheet, symbol), symbol);
}

function at(x, y) {
  const sheet = S.create();
  S.select(sheet, x, y);
  return sheet;
}

// Text of one row between two columns; '_' = empty.
function row(sheet, y, from, to) {
  let text = '';
  for (let x = from; x <= to; x++) text += sheet.cells[`${x},${y}`]?.text ?? '_';
  return text;
}

function lined(sheet, y) {
  return Object.keys(sheet.cells).filter((key) => key.endsWith(`,${y}`) && sheet.cells[key].under)
    .map((key) => parseInt(key, 10)).sort((a, b) => a - b);
}

test('a whole addition: numbers to the right, line, answer to the left', () => {
  const s = at(3, 1);
  writeAll(s, '345');
  S.newLine(s);
  writeAll(s, '278');
  S.underline(s);
  S.toggleDirection(s);
  S.newLine(s);
  assert.deepEqual([s.x, s.y], [5, 3]);
  writeAll(s, '326');
  assert.deepEqual([row(s, 1, 3, 5), row(s, 2, 3, 5), row(s, 3, 3, 5)], ['345', '278', '623']);
  assert.deepEqual(lined(s, 2), [3, 4, 5]);
});

test('Enter goes under the beginning of the line, also after a correction', () => {
  const s = at(3, 1);
  writeAll(s, '345');
  S.move(s, 'left');
  writeAll(s, '6');
  S.newLine(s);
  assert.deepEqual([s.x, s.y], [3, 2]);
  S.newLine(s);
  assert.deepEqual([s.x, s.y], [3, 3]);
});

test('Enter in right-to-left writing goes under the rightmost digit', () => {
  const s = at(8, 1);
  S.toggleDirection(s);
  writeAll(s, '4041');
  S.newLine(s);
  assert.deepEqual([s.x, s.y], [8, 2]);
});

test('small digits and dots keep the cursor in place', () => {
  const s = at(4, 1);
  S.toggleSmall(s);
  writeAll(s, '1');
  assert.deepEqual(s.cells['4,1'], { text: '1', small: true });
  assert.equal(s.x, 4);
  assert.equal(s.small, false);
  S.move(s, 'left');
  writeAll(s, S.DOT);
  assert.deepEqual(s.cells['3,1'], { text: S.DOT, small: true });
  assert.equal(s.x, 3);
});

test('a small mark is replaced by a normal digit', () => {
  const s = at(4, 1);
  writeAll(s, S.DOT);
  writeAll(s, '7');
  assert.deepEqual(s.cells['4,1'], { text: '7' });
});

test('only known symbols are written', () => {
  const s = at(4, 1);
  for (const symbol of ['a', '', '12', '<']) assert.equal(S.write(s, symbol), false);
  assert.ok(S.isEmpty(s));
  writeAll(s, '(1,5+2)\u00d73\u22124:2=');
});

test('the line is as wide as the longer number of the two', () => {
  const s = at(3, 1);
  writeAll(s, '1345');
  S.select(s, 5, 2);
  writeAll(s, '78');
  S.underline(s);
  assert.deepEqual(lined(s, 2), [3, 4, 5, 6]);
});

test('the line is extended outside it and removed inside it', () => {
  const s = at(3, 1);
  writeAll(s, '12');
  S.underline(s);
  S.underline(s);
  assert.deepEqual(lined(s, 1), [3, 4, 5]);
  S.select(s, 3, 1);
  S.underline(s);
  assert.deepEqual(lined(s, 1), [5]);
});

test('on empty paper a line is drawn square by square', () => {
  const s = at(3, 5);
  S.underline(s);
  S.underline(s);
  assert.deepEqual(lined(s, 5), [3, 4]);
  S.newLine(s);
  assert.deepEqual([s.x, s.y], [3, 6]);
});

test('division bar stands left of the cursor and is toggled', () => {
  const s = at(1, 1);
  writeAll(s, '738');
  S.toggleBar(s);
  writeAll(s, '6');
  assert.deepEqual(s.cells['4,1'], { left: true, text: '6' });
  S.select(s, 4, 1);
  S.toggleBar(s);
  assert.deepEqual(s.cells['4,1'], { text: '6' });
});

test('backspace: text here, then lines here, then one square back', () => {
  const s = at(3, 1);
  writeAll(s, '12');
  S.backspace(s);
  assert.deepEqual([row(s, 1, 3, 4), s.x], ['1_', 4]);
  S.backspace(s);
  assert.deepEqual([row(s, 1, 3, 4), s.x], ['__', 3]);
  writeAll(s, '5');
  S.select(s, 3, 1);
  S.underline(s);
  S.backspace(s);
  assert.deepEqual(s.cells['3,1'], { under: true });
  S.backspace(s);
  assert.ok(S.isEmpty(s));
});

test('backspace goes back to the right in right-to-left writing', () => {
  const s = at(5, 1);
  S.toggleDirection(s);
  writeAll(s, '12');
  S.backspace(s);
  assert.deepEqual([row(s, 1, 4, 5), s.x], ['_1', 4]);
});

test('erase removes text and lines of one square', () => {
  const s = at(3, 1);
  writeAll(s, '12');
  S.underline(s);
  S.select(s, 3, 1);
  S.erase(s);
  assert.deepEqual(Object.keys(s.cells), ['4,1']);
});

test('undo takes back every kind of change, also clearing the page', () => {
  const s = at(3, 1);
  const states = [];
  const actions = [
    () => S.write(s, '7'), () => S.underline(s), () => S.toggleBar(s), () => S.backspace(s),
    () => S.write(s, '8'), () => S.clear(s),
  ];
  for (const action of actions) {
    states.push(JSON.stringify([s.cells, s.x, s.y]));
    action();
  }
  assert.ok(S.isEmpty(s));
  while (states.length) {
    S.undo(s);
    assert.equal(JSON.stringify([s.cells, s.x, s.y]), states.pop());
  }
  S.undo(s);
  assert.ok(S.isEmpty(s));
});

test('actions that change nothing do not use up undo steps', () => {
  const s = at(3, 1);
  S.erase(s);
  S.backspace(s);
  S.clear(s);
  assert.equal(s.history.length, 0);
});

test('the cursor stays on the page', () => {
  const s = at(0, 0);
  S.move(s, 'left');
  S.move(s, 'up');
  assert.deepEqual([s.x, s.y], [0, 0]);
  S.select(s, S.COLS - 1, S.ROWS - 1);
  S.move(s, 'right');
  S.move(s, 'down');
  assert.deepEqual([s.x, s.y], [S.COLS - 1, S.ROWS - 1]);
});

test('at both edges the last digit is never replaced by typing on', () => {
  for (const { rtl, x, edge } of [{ rtl: false, x: S.COLS - 2, edge: S.COLS - 1 }, { rtl: true, x: 1, edge: 0 }]) {
    const s = at(x, 1);
    if (rtl) S.toggleDirection(s);
    writeAll(s, '12');
    const written = JSON.stringify(s.cells);
    S.toggleSmall(s);
    for (const symbol of ['3', S.DOT]) assert.equal(S.write(s, symbol), false);
    S.move(s, rtl ? 'left' : 'right');
    S.toggleDirection(s);
    assert.equal(S.write(s, '3'), false);
    S.toggleDirection(s);
    assert.equal(S.write(S.parse(S.serialize(s)), '3'), false, 'also after a reload');
    assert.equal(JSON.stringify(s.cells), written);

    S.backspace(s);
    writeAll(s, '4');
    assert.equal(s.cells[`${edge},1`].text, '4');
    S.undo(s);
    S.undo(s);
    assert.equal(S.write(s, '5'), false, 'undo brings the edge back too');
    S.select(s, edge, 1);
    writeAll(s, '6');
    assert.equal(s.cells[`${edge},1`].text, '6', 'a chosen square can be replaced');
  }
});

test('an empty square at the edge can be written after skipping', () => {
  const s = at(S.COLS - 1, 1);
  S.skip(s);
  writeAll(s, '1');
});

test('Enter on the last line does not go back over it', () => {
  const s = at(4, S.ROWS - 1);
  writeAll(s, '12');
  S.newLine(s);
  writeAll(s, '3');
  assert.equal(row(s, S.ROWS - 1, 4, 6), '123');
});

test('987 x 654 fits from the starting square', () => {
  const s = S.create();
  for (const number of ['987', '654']) {
    writeAll(s, number);
    if (number === '987') S.newLine(s);
  }
  S.toggleDirection(s);
  S.newLine(s);
  writeAll(s, '894546');
  assert.equal(row(s, 3, 3, 8), '645498');
});

test('pages keep their own content, cursor, direction and undo', () => {
  const book = S.createBook();
  writeAll(S.currentSheet(book), '12');
  S.toggleDirection(S.currentSheet(book));
  assert.ok(S.addPage(book));
  assert.ok(S.isEmpty(S.currentSheet(book)));
  writeAll(S.currentSheet(book), '7');
  S.undo(S.currentSheet(book));
  S.undo(S.currentSheet(book));
  S.openPage(book, 0);
  const first = S.currentSheet(book);
  assert.deepEqual([row(first, 1, 6, 7), first.x, first.rtl], ['12', 8, true]);
  S.undo(first);
  assert.equal(row(first, 1, 6, 7), '1_');
  S.openPage(book, 5);
  S.openPage(book, -1);
  assert.equal(book.current, 0);
});

test('closing pages: numbers stay, a neighbour opens, the last page remains', () => {
  const book = S.createBook();
  S.addPage(book);
  S.addPage(book);
  S.openPage(book, 1);
  assert.equal(S.closePage(book).number, 2);
  assert.deepEqual(book.pages.map((p) => p.number), [1, 3]);
  assert.equal(book.current, 1);
  S.addPage(book);
  assert.equal(book.pages[book.current].number, 4);
  S.closePage(book);
  assert.equal(book.pages[book.current].number, 3);
  S.closePage(book);
  assert.equal(S.closePage(book), null);
  assert.equal(book.pages.length, 1);
});

test('the number of pages is limited', () => {
  const book = S.createBook();
  while (S.addPage(book));
  assert.equal(book.pages.length, S.MAX_PAGES);
});

test('a saved book is restored', () => {
  const book = S.createBook();
  const first = S.currentSheet(book);
  writeAll(first, '12+');
  S.underline(first);
  S.toggleBar(first);
  S.toggleDirection(first);
  S.addPage(book);
  writeAll(S.currentSheet(book), '9');
  S.openPage(book, 0);
  const texts = new Map(book.pages.map((p) => [p.number, S.serialize(p.sheet)]));
  const copy = S.parseBook(S.serializeBook(book), (number) => texts.get(number));
  assert.deepEqual(copy.pages.map((p) => p.number), [1, 2]);
  assert.equal(copy.current, 0);
  book.pages.forEach(({ sheet }, i) => {
    const restored = copy.pages[i].sheet;
    assert.deepEqual([restored.cells, restored.x, restored.y, restored.rtl], [sheet.cells, sheet.x, sheet.y, sheet.rtl]);
  });
});

test('damaged saved data never breaks the pages', () => {
  const broken = [null, undefined, '', '{', 'null', '5', '[]', '{"cells":7}', '{"cells":null,"x":"a"}', '{"numbers":{}}'];
  for (const text of broken) {
    assert.ok(S.isEmpty(S.parse(text)), String(text));
    const book = S.parseBook(text, () => text);
    assert.equal(book.pages.length, 1);
    assert.ok(S.isEmpty(S.currentSheet(book)));
  }
  const s = S.parse(JSON.stringify({
    x: 999, y: -5, rtl: 'yes',
    cells: {
      '1,1': { text: '5', evil: 1 }, '2,1': { text: '<b>' }, '3,1': null, '999,1': { text: '1' },
      'a,b': { text: '1' }, '4,1': { text: 3 }, '5,1': { under: true }, '6,1': 'x',
    },
  }));
  assert.deepEqual(s.cells['1,1'].text, '5');
  assert.deepEqual(Object.keys(s.cells), ['1,1', '5,1']);
  assert.deepEqual([s.x, s.y, s.rtl], [S.COLS - 1, 0, false]);
  const book = S.parseBook('{"numbers":[3,3,"x",-1,7],"current":99}', () => null);
  assert.deepEqual([book.pages.map((p) => p.number), book.current], [[3, 7], 0]);
});

// A storage like localStorage, shared by several windows.
function storage() {
  const pages = new Map();
  let list = null;
  return {
    pages,
    get list() { return list; },
    set list(text) { list = text; },
    read: (number) => pages.get(number) ?? null,
    open() { return S.parseBook(list, this.read, [...pages.keys()]); },
    refresh(book) { S.refreshBook(book, list, this.read, [...pages.keys()]); },
    save(book) {
      const page = S.currentPage(book);
      page.text = S.serialize(page.sheet);
      page.saved = page.sheet.cells;
      pages.set(page.number, page.text);
      list = book.text = S.serializeBook(book);
    },
  };
}

test('a damaged page list does not hide or blank saved pages', () => {
  const store = storage();
  const book = store.open();
  writeAll(S.currentSheet(book), '1');
  store.save(book);
  S.addPage(book, [...store.pages.keys()]);
  writeAll(S.currentSheet(book), '2');
  store.save(book);
  for (const list of [null, '{oops', '{"numbers":[1]}', '{"numbers":"x"}']) {
    store.list = list;
    const again = store.open();
    assert.deepEqual(again.pages.map((p) => [p.number, row(p.sheet, 1, 6, 6)]), [[1, '1'], [2, '2']]);
  }
});

test('a new page never takes the number of a saved one', () => {
  const book = S.createBook();
  S.addPage(book, [1, 7]);
  assert.equal(S.currentPage(book).number, 8);
});

test('only changed content counts as unsaved', () => {
  const book = S.createBook();
  const page = S.currentPage(book);
  S.move(page.sheet, 'right');
  S.toggleDirection(page.sheet);
  assert.equal(S.isUnsaved(page), false);
  writeAll(page.sheet, '1');
  assert.equal(S.isUnsaved(page), true);
  S.undo(page.sheet);
  assert.equal(S.isUnsaved(page), false);
});

test('two windows: changes, new and closed pages are taken over', () => {
  const store = storage();
  const a = store.open();
  const b = store.open();
  writeAll(S.currentSheet(a), '12');
  store.save(a);
  S.select(S.currentSheet(b), 9, 9);
  store.refresh(b);
  assert.equal(row(S.currentSheet(b), 1, 6, 7), '12');
  assert.deepEqual([S.currentSheet(b).x, S.currentSheet(b).y], [9, 9], 'own cursor stays');

  S.addPage(a, [...store.pages.keys()]);
  writeAll(S.currentSheet(a), '5');
  store.save(a);
  store.refresh(b);
  assert.deepEqual(b.pages.map((p) => p.number), [1, 2]);
  assert.equal(S.currentPage(b).number, 1, 'own page stays open');

  S.openPage(b, 1);
  store.pages.delete(S.closePage(a).number);
  store.list = a.text = S.serializeBook(a);
  store.refresh(b);
  assert.deepEqual([b.pages.map((p) => p.number), b.current], [[1], 0]);
});

test('refreshing keeps undo of unchanged pages and everything unsaved', () => {
  const store = storage();
  const book = store.open();
  writeAll(S.currentSheet(book), '1');
  store.save(book);
  store.refresh(book);
  assert.equal(S.currentSheet(book).history.length, 1);
  S.addPage(book, []);
  writeAll(S.currentSheet(book), '9');
  store.list = '{"numbers":[1],"current":1}';
  store.refresh(book);
  assert.equal(row(S.currentSheet(book), 1, 6, 6), '9');

  // Storage switched off: nothing can be read, nothing is lost.
  S.addPage(book, []);
  S.refreshBook(book, null, () => null, []);
  assert.deepEqual(book.pages.map((p) => p.number), [1, 2, 3]);
});

test('a comma stands between two squares and takes none', () => {
  const s = at(4, 1);
  writeAll(s, '3,25');
  assert.equal(row(s, 1, 4, 7), '325_');
  assert.deepEqual(s.cells['4,1'], { text: '3', comma: true });
  const answer = at(6, 1); // the same number written from right to left
  S.toggleDirection(answer);
  writeAll(answer, '52,3');
  assert.deepEqual(answer.cells, s.cells);
});

test('a comma goes after a chosen digit, pressed again it disappears', () => {
  const s = at(4, 1);
  writeAll(s, '325');
  S.select(s, 4, 1);
  writeAll(s, ',');
  assert.equal(s.cells['4,1'].comma, true);
  assert.equal(s.x, 4);
  writeAll(s, ',');
  assert.deepEqual(s.cells['4,1'], { text: '3' });
  S.undo(s);
  assert.equal(s.cells['4,1'].comma, true);
});

test('backspace takes back digits and the comma in the order they were written', () => {
  for (const rtl of [false, true]) {
    const s = at(6, 1);
    if (rtl) S.toggleDirection(s);
    const states = [];
    for (const symbol of '3,25') {
      states.push(s.cells);
      writeAll(s, symbol);
    }
    while (states.length) {
      S.backspace(s);
      assert.deepEqual(s.cells, states.pop());
    }
    assert.equal(s.x, 6);
  }
});

test('at the edges of the page', () => {
  const left = at(0, 1);
  assert.equal(S.write(left, ','), false);
  const right = at(S.COLS - 1, 1);
  writeAll(right, '5,');
  assert.deepEqual(right.cells[`${S.COLS - 1},1`], { text: '5', comma: true });
});

test('commas are saved, and old sheets with a comma in its own square still load', () => {
  const s = at(4, 1);
  writeAll(s, '3,2');
  assert.deepEqual(S.parse(S.serialize(s)).cells, s.cells);
  const old = { '4,1': { text: '3' }, '5,1': { text: ',' }, '6,1': { text: '2' } };
  assert.deepEqual(S.parse(JSON.stringify({ cells: old, x: 7, y: 1, rtl: false })).cells, old);
  S.erase(s);
  S.select(s, 4, 1);
  S.erase(s);
  assert.deepEqual(Object.keys(s.cells), ['5,1']);
});
