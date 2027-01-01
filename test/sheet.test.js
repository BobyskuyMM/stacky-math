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

// ---- The direction that changes by itself ----

// Plays keys: '>' '<' 'v' '^' arrows, 'N' Enter, '_' line, '|' bar, '~' the direction button.
function play(sheet, keys) {
  const arrows = { '>': 'right', '<': 'left', v: 'down', '^': 'up' };
  for (const key of keys.replaceAll('-', '\u2212').replaceAll('*', '\u00d7')) {
    if (arrows[key]) S.move(sheet, arrows[key]);
    else if (key === 'N') S.newLine(sheet);
    else if (key === '_') S.underline(sheet);
    else if (key === '|') S.toggleBar(sheet);
    else if (key === '~') S.toggleDirection(sheet);
    else assert.ok(S.write(sheet, key), key);
  }
  return sheet;
}
const where = (s) => [s.x, s.y, s.rtl ? 'left' : 'right'];

test('a line under a column with a sign leads to the answer, written to the left', () => {
  for (const sign of '+-*') {
    const s = play(at(3, 1), `345N<${sign}278_`);
    assert.deepEqual(where(s), [5, 3, 'left'], sign);
    play(s, '326');
    assert.equal(row(s, 3, 3, 5), '623');
  }
});

test('the sign may stand apart, and the numbers may be of different length', () => {
  assert.deepEqual(where(play(at(3, 1), '1345Nv^<*>>>6_')), [6, 3, 'left']);
  assert.deepEqual(where(play(at(3, 1), '12N<+>3_')), [4, 3, 'left']);
  const s = play(at(3, 1), '12,5N<+>3,25_'); // the last digit, not the last digit before the comma
  assert.deepEqual(where(s), [6, 3, 'left']);
  assert.deepEqual(lined(s, 2), [3, 4, 5, 6]);
});

test('without a sign, without a second number or in one row nothing changes', () => {
  assert.equal(play(at(3, 1), '345N278_').rtl, false);
  assert.equal(play(at(3, 1), '+345_').rtl, false);
  assert.equal(play(at(3, 1), '12+3=15N4+5=9_').rtl, false);
});

test('partial products: Enter goes one column to the left, the line back to the ones', () => {
  const s = play(at(5, 1), '247N<*>36_');
  assert.deepEqual(where(s), [7, 3, 'left']);
  play(s, '2841N');
  assert.deepEqual(where(s), [6, 4, 'left']);
  play(s, '147_');
  assert.deepEqual(where(s), [7, 5, 'left']);
  assert.deepEqual(lined(s, 4), [4, 5, 6, 7]);
  play(s, '2988N');
  assert.equal(row(s, 5, 4, 7), '8892');
  assert.equal(s.rtl, false); // the answer is there, a new record begins
  assert.equal(s.y, 6);
});

test('three partial products', () => {
  const s = play(at(8, 1), '123N456_');
  S.undo(s); // the line: without a sign it is only a line
  S.select(s, 7, 2);
  play(s, '*');
  S.select(s, 11, 2);
  play(s, '_837N516N294_');
  assert.deepEqual([row(s, 3, 8, 10), row(s, 4, 7, 9), row(s, 5, 6, 8)], ['738', '615', '492']);
  assert.deepEqual(where(s), [10, 6, 'left']);
  assert.deepEqual(lined(s, 5), [6, 7, 8, 9, 10]);
});

test('division stays left to right', () => {
  const s = play(at(3, 1), '738|6');
  S.select(s, 2, 2);
  play(s, '-6_');
  assert.equal(s.rtl, false);
  assert.equal(s.y, 2);
  S.select(s, 3, 3);
  play(s, '13N<-12_');
  assert.equal(s.rtl, false);
  S.select(s, 6, 1);
  play(s, '_');
  assert.equal(s.rtl, false);
});

test('away from the column writing goes right again, back in it left', () => {
  const s = play(at(5, 3), '45N<+38_3');
  S.select(s, 6, 3);
  assert.equal(s.rtl, true, 'correcting a digit of the column');
  S.select(s, 6, 5);
  assert.equal(s.rtl, true);
  S.select(s, 15, 3);
  assert.equal(s.rtl, false);
  S.select(s, 5, 5);
  assert.equal(s.rtl, true);
  play(s, 'vv');
  assert.equal(s.rtl, false);
});

test('the direction button overrides the automatic direction', () => {
  const s = play(at(5, 3), '45N<+38_~');
  assert.equal(s.rtl, false);
  S.select(s, 5, 5);
  assert.equal(s.rtl, false);
  S.toggleDirection(s);
  S.select(s, 20, 9);
  assert.equal(s.rtl, true, 'chosen by hand: it stays everywhere');
});

test('a line under a finished answer does not move the cursor onto it', () => {
  const s = play(at(5, 3), '45N<+38');
  S.select(s, 5, 5);
  play(s, '83');
  S.select(s, 7, 4);
  play(s, '_');
  assert.deepEqual(where(s), [7, 4, 'right']);
});

test('undo of the line brings back the cursor and the direction', () => {
  const s = play(at(5, 3), '45N<+38');
  const before = where(s);
  play(s, '_');
  S.undo(s);
  assert.deepEqual(where(s), before);
  play(s, '_3');
  S.clear(s);
  assert.equal(s.rtl, false);
  S.undo(s);
  assert.deepEqual(where(s), [5, 5, 'left']);
});

test('the automatic direction survives saving; old and damaged pages load', () => {
  const s = S.parse(S.serialize(play(at(5, 3), '45N<+38_')));
  assert.deepEqual(where(s), [6, 5, 'left']);
  S.select(s, 20, 9);
  assert.equal(s.rtl, false);
  for (const work of [5, {}, { from: 'a', to: 1, top: 1, bottom: 2 }, null]) {
    assert.equal(S.parse(JSON.stringify({ cells: {}, x: 1, y: 1, rtl: true, work })).work, null);
  }
});

// ---- A sign at the beginning of a line ----

test('a sign after Enter steps left, so the digits stand in columns', () => {
  for (const sign of '+-*') {
    const s = play(at(6, 1), `345N${sign}`);
    assert.deepEqual(where(s), [6, 2, 'right'], sign);
    play(s, '278_');
    assert.equal(row(s, 2, 5, 8), `${sign}278`.replace('-', '\u2212').replace('*', '\u00d7'));
    assert.deepEqual(where(s), [8, 3, 'left']);
  }
  const decimal = play(at(6, 1), '12,5N+13,7_');
  assert.deepEqual([row(decimal, 1, 5, 8), row(decimal, 2, 5, 8)], ['_125', '+137']);
  assert.equal(decimal.cells['7,2'].comma, true);
  assert.deepEqual(where(decimal), [8, 3, 'left']);
});

test('three addends, with a sign at each or only at one', () => {
  for (const keys of ['123N+456N+789_', '123N+456N789_', '123N456N+789_']) {
    const s = play(at(6, 1), keys);
    assert.deepEqual([row(s, 1, 6, 9), row(s, 2, 6, 9), row(s, 3, 6, 9)], ['123_', '456_', '789_'], keys);
    assert.deepEqual(where(s), [8, 4, 'left'], keys);
  }
});

test('a sign stays where the pupil has put it', () => {
  const byArrow = play(at(6, 1), '345N<+278N+');
  assert.deepEqual([row(byArrow, 2, 4, 8), row(byArrow, 3, 4, 8)], ['_+278', '_+___']);
  const byTap = play(at(6, 1), '345');
  S.select(byTap, 6, 2);
  play(byTap, '+78');
  assert.equal(row(byTap, 2, 5, 8), '_+78');
  const inside = play(at(6, 1), '345N2+3');
  assert.equal(row(inside, 2, 5, 8), '_2+3');
});

test('rows with "=" and a minus with nothing above are written as before', () => {
  assert.equal(row(play(at(6, 1), '2+3=5N-2+5=3'), 2, 5, 11), '_\u22122+5=3');
  assert.equal(row(play(at(6, 1), '-2+5=3'), 1, 5, 11), '_\u22122+5=3');
  assert.equal(row(play(at(6, 1), '345NN-2'), 3, 5, 7), '_\u22122');
});

test('a stepping sign never leaves the page and never overwrites', () => {
  const edge = play(at(0, 1), '345N+2');
  assert.equal(row(edge, 2, 0, 2), '+2_');
  for (const mark of ['7', S.DOT]) {
    const s = at(5, 2);
    play(s, mark);
    S.select(s, 6, 1);
    play(s, '345N+2');
    assert.equal(row(s, 2, 5, 7), `${mark}+2`);
  }
});

test('backspace and undo after a sign that stepped left', () => {
  const s = play(at(6, 1), '345N');
  const before = JSON.stringify([s.cells, where(s)]);
  play(s, '+');
  S.undo(s);
  assert.equal(JSON.stringify([s.cells, where(s)]), before);
  play(s, '+');
  assert.equal(row(s, 2, 5, 6), '+_', 'again after undo');
  S.backspace(s);
  assert.deepEqual([row(s, 2, 5, 6), s.x], ['__', 5]);
  play(s, '-278');
  assert.equal(row(s, 2, 4, 8), '_\u2212278', 'no second step');
});

test('the multiplication sign \u00b7 takes a square and moves on, unlike the dot above a digit', () => {
  const s = S.create();
  const x = s.x;
  for (const symbol of ['3', S.TIMES_DOT, '4']) assert.ok(S.write(s, symbol));
  assert.equal(s.x, x + 3);
  assert.deepEqual(s.cells[`${x + 1},${s.y}`], { text: S.TIMES_DOT });
  assert.deepEqual(S.parse(S.serialize(s)).cells, s.cells);
  assert.notEqual(S.TIMES_DOT, S.DOT);
});
