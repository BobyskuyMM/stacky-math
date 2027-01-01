// The blank sheets: free writing on squared paper, like in a notebook. What is written is checked
// in checker.js, and only when the pupil asks.
// No DOM. Loaded as a plain <script> in the browser and with require() in tests.
//
// A book is { pages, current, text }, a page is { number, sheet, text, saved }. `text` is what the
// storage is known to hold (null = nothing), `saved` are the cells in that text. A sheet has its
// own cells, cursor, writing direction and undo history.
// cells: "x,y" -> { text, small, under, left, comma }. `small` is a carry digit or a dot, `under` the
// horizontal line under the square, `left` the vertical line at its left edge (division bar), `comma`
// a decimal comma on its right edge. Sheets of earlier versions may have a comma as `text`.
// cells is never changed in place, so an undo step is just the previous object.
//
// The writing direction changes by itself. Writing goes to the right; a line drawn under a column with
// +, − or × puts the cursor under its last digit and turns the writing to the left. `work` is the area
// of that column: outside it writing goes to the right again. The direction button ends this until the
// next such line.
var StackySheet = (function () {
  'use strict';

  var COLS = 40;
  var ROWS = 60;
  var DOT = '\u2022';
  var TIMES_DOT = '\u00b7'; // the multiplication sign in a line; DOT stands above a digit
  var SYMBOLS = '0123456789+\u2212\u00d7:=,()' + TIMES_DOT + DOT;
  var START = { x: 6, y: 1 }; // room on the left for an answer longer than the numbers
  var MAX_UNDO = 200;
  var MAX_PAGES = 30;

  function create() {
    return {
      cells: {}, x: START.x, y: START.y,
      rtl: false,    // writing direction: false = left to right
      work: null,    // { from, to, top, bottom } while the direction follows a column, see above
      small: false,  // the next digit is a small one
      lineX: null,   // column where the current line began; null = nothing written in it yet
      entered: null, // "x,y" where Enter has put the cursor; see signBeside
      atEdge: false, // the cursor should have moved on, but the page ends here
      history: []
    };
  }

  function clamp(value, max) { return Math.min(Math.max(value, 0), max); }
  function step(sheet) { return sheet.rtl ? -1 : 1; }
  function cellAt(sheet, x, y) { return sheet.cells[x + ',' + y] || {}; }

  function advance(sheet) {
    var x = clamp(sheet.x + step(sheet), COLS - 1);
    sheet.atEdge = x === sheet.x;
    sheet.x = x;
  }

  function remember(sheet) {
    sheet.history.push({ cells: sheet.cells, x: sheet.x, y: sheet.y, lineX: sheet.lineX, entered: sheet.entered, atEdge: sheet.atEdge });
    if (sheet.history.length > MAX_UNDO) sheet.history.shift();
    sheet.cells = Object.assign({}, sheet.cells);
  }

  // Changes some properties of a square; a square with nothing in it is removed.
  function patch(sheet, x, y, changes) {
    var key = x + ',' + y;
    var cell = Object.assign({}, sheet.cells[key], changes);
    Object.keys(cell).forEach(function (name) { if (!cell[name]) delete cell[name]; });
    if (!cell.text) delete cell.small;
    if (Object.keys(cell).length) sheet.cells[key] = cell;
    else delete sheet.cells[key];
  }

  // ---- Writing ----

  // A small digit or a dot does not move the cursor: the pupil goes back down to the same column.
  // Returns false if nothing was written: at the edge the last digit is not replaced, only after
  // the pupil has chosen that square again.
  function write(sheet, symbol) {
    if (symbol.length !== 1 || !SYMBOLS.includes(symbol)) return false;
    if (symbol === ',') return toggleComma(sheet);
    if (sheet.atEdge && cellAt(sheet, sheet.x, sheet.y).text) return false;
    var small = symbol === DOT || (sheet.small && /\d/.test(symbol));
    remember(sheet);
    if (signBeside(sheet, symbol)) {
      patch(sheet, sheet.x - 1, sheet.y, { text: symbol, small: false });
      sheet.small = false;
      sheet.lineX = sheet.x; // the number begins here, and so does the next line
      return true;
    }
    patch(sheet, sheet.x, sheet.y, { text: symbol, small: small });
    sheet.small = false;
    if (small) return true;
    if (sheet.lineX === null) sheet.lineX = sheet.x;
    advance(sheet);
    return true;
  }

  // After Enter the cursor is under the first digit of the number above. A sign typed there goes one
  // square to the left, and the cursor stays, so that the digits stand in columns. Only if that square
  // is free, and only right after Enter: a square the pupil has chosen is used as it is.
  function signBeside(sheet, symbol) {
    var x = sheet.x;
    var y = sheet.y;
    if (!COLUMN_SIGNS.includes(symbol) || sheet.rtl || sheet.lineX !== null || x === 0) return false;
    if (sheet.entered !== x + ',' + y || cellAt(sheet, x, y).text) return false;
    var beside = cellAt(sheet, x - 1, y);
    if (beside.text || beside.comma) return false;
    var above = numberInRow(sheet.cells, y - 1, x, x);
    return Boolean(above && above.plain && above.from === x);
  }

  // The comma stands between two squares and the cursor stays. It follows the digit in this square;
  // on an empty square it comes between the last written digit and the next one. Pressed again:
  // removes it.
  function toggleComma(sheet) {
    var x = sheet.rtl || cellAt(sheet, sheet.x, sheet.y).text ? sheet.x : sheet.x - 1;
    if (x < 0) return false;
    remember(sheet);
    patch(sheet, x, sheet.y, { comma: !cellAt(sheet, x, sheet.y).comma });
    return true;
  }

  function toggleSmall(sheet) { sheet.small = !sheet.small; }

  function select(sheet, x, y) {
    sheet.x = clamp(x, COLS - 1);
    sheet.y = clamp(y, ROWS - 1);
    sheet.lineX = null;
    sheet.entered = null;
    sheet.atEdge = false;
    followColumn(sheet);
  }

  function followColumn(sheet) {
    var work = sheet.work;
    if (!work) return;
    sheet.rtl = sheet.x >= work.from && sheet.x <= work.to && sheet.y >= work.top && sheet.y <= work.bottom;
  }

  // Moving along the line keeps its beginning, so a digit can be fixed before pressing Enter.
  function move(sheet, direction) {
    var x = sheet.x + (direction === 'right') - (direction === 'left');
    var y = sheet.y + (direction === 'down') - (direction === 'up');
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return;
    if (y !== sheet.y) return select(sheet, x, y);
    sheet.x = x;
    sheet.atEdge = false;
    followColumn(sheet);
  }

  // Next line, under the square where the current one began. After a partial product it is the place
  // for the next one, a column further to the left; after the answer of a column, a new record.
  function newLine(sheet) {
    if (sheet.y === ROWS - 1) return; // the page ends here; do not write over this line
    select(sheet, nextLineX(sheet), sheet.y + 1);
    sheet.entered = sheet.x + ',' + sheet.y;
  }

  function nextLineX(sheet) {
    var answer = sheet.work && sheet.rtl && runAt(sheet, sheet.lineX === null ? sheet.x : sheet.lineX, sheet.y);
    if (answer) {
      var above = columnAbove(sheet.cells, sheet.y, answer.from, answer.to);
      if (above.partial > 0 && answer.to > 0) return answer.to - 1;
      if (above.finished) return above.from;
    }
    return sheet.lineX === null ? sheet.x : sheet.lineX;
  }

  // The line in progress now begins at its other end: after "278" written to the right, switching
  // to right-to-left and pressing Enter leads under the ones, ready for the answer.
  function toggleDirection(sheet) {
    if (sheet.lineX !== null) {
      var full = cellAt(sheet, sheet.x, sheet.y).text; // at the edge the cursor cannot move on
      sheet.lineX = full ? sheet.x : clamp(sheet.x - step(sheet), COLS - 1);
    }
    sheet.rtl = !sheet.rtl;
    sheet.work = null;
  }

  // ---- Columns of numbers ----

  var COLUMN_SIGNS = '+\u2212\u00d7' + TIMES_DOT;

  // Both multiplication signs mean the same.
  function signOf(text) { return text === TIMES_DOT ? '\u00d7' : text; }

  function isWritten(cell) { return Boolean(cell && cell.text && !cell.small); }

  // The number that stands in row y at the columns from..to, perhaps only in some of them:
  // { y, from, to, sign, bar } or null. from and to are its first and last digit, `sign` stands left of
  // it, maybe a few squares away. `plain`: nothing but one number and its sign.
  function numberInRow(cells, y, from, to) {
    function at(x) { return cells[x + ',' + y]; }
    var first = null;
    var last = null;
    for (var x = from; x <= to; x++) {
      if (!isWritten(at(x))) continue;
      if (first === null) first = x;
      last = x;
    }
    if (first === null) return null;
    while (isWritten(at(first - 1))) first--;
    while (isWritten(at(last + 1))) last++;
    var row = { y: y, from: first, to: last, sign: '', plain: true, bar: false };
    for (x = first; x <= last + 1; x++) if (at(x) && at(x).left) row.bar = true;
    if (COLUMN_SIGNS.includes(at(first).text)) {
      row.sign = signOf(at(first).text);
      do row.from++; while (row.from <= last && !isWritten(at(row.from)));
    } else {
      for (x = first - 1; x >= Math.min(first, from) - 3 && !isWritten(at(x));) x--;
      if (isWritten(at(x)) && COLUMN_SIGNS.includes(at(x).text) && !isWritten(at(x - 1))) row.sign = signOf(at(x).text);
    }
    if (row.from > last) return null; // only a sign
    for (x = row.from; x <= last; x++) {
      if (!isWritten(at(x)) || !/[\d,]/.test(at(x).text)) row.plain = false;
    }
    return row;
  }

  // The column of numbers that ends in row y: { rows (from the top), from, to, sign, line, division }.
  // It begins under the nearest line above (`line` = its row, or null) or under the first row that is
  // not one number. `division`: somewhere above is a division bar, so these are steps of a division.
  function columnAt(cells, y, from, to) {
    var column = { rows: [], from: from, to: to, sign: '', line: null, division: false };
    function hasLine(y) {
      for (var x = column.from; x <= column.to; x++) if ((cells[x + ',' + y] || {}).under) return true;
      return false;
    }
    // Short partial products stand like stairs: the one above may begin right of this one.
    function rowAt(y) {
      return numberInRow(cells, y, column.from, column.to) ||
        (column.rows.length && !column.sign ? numberInRow(cells, y, column.to + 1, column.to + 1) : null);
    }
    for (var row; y >= 0 && (row = rowAt(y)); y--) {
      if (column.rows.length && hasLine(y)) {
        column.line = y;
        break;
      }
      column.division = column.division || row.bar;
      if (!row.plain) break;
      column.rows.unshift(row);
      column.from = column.rows.length === 1 ? row.from : Math.min(column.from, row.from);
      column.to = column.rows.length === 1 ? row.to : Math.max(column.to, row.to);
      column.sign = column.sign || row.sign;
    }
    if (column.line !== null && !column.division) {
      column.division = columnAt(cells, column.line, column.from, column.to).division;
    }
    return column;
  }

  function digitCount(cells, row) {
    var count = 0;
    for (var x = row.from; x <= row.to; x++) if (/\d/.test(cells[x + ',' + row.y].text)) count++;
    return count;
  }

  // Can the line under this column be followed by an answer? Returns '+', '−', '×' or ''. The sum of
  // partial products needs no sign.
  function operationOf(cells, column) {
    if (column.rows.length < 2 || column.division) return '';
    if (column.sign) return column.sign;
    return column.line !== null && partialsUnder(cells, column) ? '+' : '';
  }

  // How many partial products belong under the line above this column; 0 if it is no multiplication.
  function partialsUnder(cells, column) {
    var above = columnAt(cells, column.line, column.from, column.to);
    if (above.division || above.rows.length < 2 || above.sign !== '\u00d7') return 0;
    var digits = digitCount(cells, above.rows[above.rows.length - 1]);
    return digits > 1 ? digits : 0;
  }

  // What the number in row y, columns from..to, is in the column above it: a partial product with
  // more to come (`partial` = how many) or the answer (`finished`; the column begins at `from`).
  function columnAbove(cells, y, from, to) {
    var column = columnAt(cells, y, from, to);
    if (column.line === null) return { partial: 0, finished: false, from: from };
    var partials = partialsUnder(cells, column);
    var above = columnAt(cells, column.line, column.from, column.to);
    return {
      partial: Math.max(0, partials - column.rows.length),
      finished: !partials && Boolean(operationOf(cells, above)), from: Math.min(above.from, column.from)
    };
  }

  // ---- Lines ----

  // Neighbouring squares with text (marks do not count) around x: { from, to } or null.
  function runAt(sheet, x, y) {
    function written(x) {
      var cell = cellAt(sheet, x, y);
      return cell.text && !cell.small;
    }
    if (!written(x)) return null;
    var run = { from: x, to: x };
    while (written(run.from - 1)) run.from--;
    while (written(run.to + 1)) run.to++;
    return run;
  }

  // The number at the cursor or next to it: { from, to } or null.
  function runNearby(sheet) {
    return runAt(sheet, sheet.x, sheet.y) || runAt(sheet, sheet.x - step(sheet), sheet.y) ||
      runAt(sheet, sheet.x + step(sheet), sheet.y);
  }

  // Columns of the number at the cursor or next to it, widened to the numbers above it.
  function columnsToUnderline(sheet, run, column) {
    var y = sheet.y;
    if (!run) return [];
    var from = column ? Math.min(run.from, column.from) : run.from;
    var to = column ? Math.max(run.to, column.to) : run.to;
    for (var x = run.from; x <= run.to; x++) {
      var above = runAt(sheet, x, y - 1);
      if (above) {
        from = Math.min(from, above.from);
        to = Math.max(to, above.to);
      }
    }
    var columns = [];
    for (x = from; x <= to; x++) columns.push(x);
    return columns;
  }

  // Draws the line under the whole number. Pressed again on the number: removes it. Next to a
  // finished line, or with no number nearby: one square, and the cursor moves on. Under a column the
  // cursor goes to where the answer begins, if nothing is written there yet.
  function underline(sheet) {
    function isLined(x) { return Boolean(cellAt(sheet, x, sheet.y).under); }
    var run = runNearby(sheet);
    var column = run && columnAt(sheet.cells, sheet.y, run.from, run.to);
    var operation = column ? operationOf(sheet.cells, column) : '';
    var columns = columnsToUnderline(sheet, run, operation && column);
    var single = columns.every(isLined) && !columns.includes(sheet.x);
    if (single) columns = [sheet.x];
    var on = !columns.every(isLined);
    remember(sheet);
    columns.forEach(function (x) { patch(sheet, x, sheet.y, { under: on }); });
    if (!single) {
      if (on && operation) goToAnswer(sheet, column, operation);
      return;
    }
    if (sheet.lineX === null) sheet.lineX = sheet.x;
    advance(sheet);
  }

  function goToAnswer(sheet, column, operation) {
    if (sheet.y === ROWS - 1 || isWritten(cellAt(sheet, column.to, sheet.y + 1))) return;
    var last = column.rows[column.rows.length - 1];
    var more = operation === '\u00d7' ? digitCount(sheet.cells, last) : 1; // the answer is longer
    var previous = sheet.history[sheet.history.length - 1];
    previous.turned = { rtl: sheet.rtl, work: sheet.work };
    sheet.work = {
      from: column.from - more - 1, to: column.to + 1,
      top: column.rows[0].y - 1, // with the row for carry digits
      bottom: sheet.y + (more > 1 ? more + 1 : 1)
    };
    select(sheet, column.to, sheet.y + 1);
  }

  function toggleBar(sheet) {
    var on = !cellAt(sheet, sheet.x, sheet.y).left;
    remember(sheet);
    patch(sheet, sheet.x, sheet.y, { left: on });
  }

  // ---- Erasing ----

  // Erases everything in the square: text and lines.
  function erase(sheet) {
    if (!sheet.cells[sheet.x + ',' + sheet.y]) return;
    remember(sheet);
    patch(sheet, sheet.x, sheet.y, { text: '', under: false, left: false, comma: false });
  }

  // Erases the text here, or else the comma or the lines here; on an empty square goes one back and
  // erases the text there. Writing to the right, the comma after that text goes first.
  function backspace(sheet) {
    var here = cellAt(sheet, sheet.x, sheet.y);
    var before = cellAt(sheet, sheet.x - 1, sheet.y);
    if (!here.text && (here.comma || (!sheet.rtl && before.comma))) {
      remember(sheet);
      return patch(sheet, here.comma ? sheet.x : sheet.x - 1, sheet.y, { comma: false });
    }
    if (!here.text && (here.under || here.left)) return erase(sheet);
    var x = here.text ? sheet.x : clamp(sheet.x - step(sheet), COLS - 1);
    if (cellAt(sheet, x, sheet.y).text) {
      remember(sheet);
      patch(sheet, x, sheet.y, { text: '' });
    }
    sheet.x = x;
  }

  function isEmpty(sheet) { return Object.keys(sheet.cells).length === 0; }

  // The part of the sheet with something in it and one free square around: { x, y, cols, rows };
  // null for an empty sheet.
  function filledArea(sheet) {
    if (isEmpty(sheet)) return null;
    var places = Object.keys(sheet.cells).map(function (key) { return key.split(',').map(Number); });
    function range(axis, size) {
      var all = places.map(function (place) { return place[axis]; });
      var from = clamp(Math.min.apply(null, all) - 1, size - 1);
      return { from: from, count: clamp(Math.max.apply(null, all) + 1, size - 1) - from + 1 };
    }
    var columns = range(0, COLS);
    var rows = range(1, ROWS);
    return { x: columns.from, y: rows.from, cols: columns.count, rows: rows.count };
  }

  // Can be undone like any other change.
  function clear(sheet) {
    if (isEmpty(sheet)) return;
    remember(sheet);
    sheet.history[sheet.history.length - 1].turned = { rtl: sheet.rtl, work: sheet.work };
    sheet.cells = {};
    if (sheet.work) sheet.rtl = false;
    sheet.work = null;
    select(sheet, START.x, START.y);
  }

  function undo(sheet) {
    var previous = sheet.history.pop();
    if (!previous) return;
    var turned = previous.turned || {};
    delete previous.turned;
    Object.assign(sheet, previous, turned);
  }

  // ---- Pages ----

  function createPage(number, text) {
    var sheet = parse(text);
    return { number: number, sheet: sheet, text: text, saved: sheet.cells };
  }

  function createBook() {
    return { pages: [createPage(1, null)], current: 0, text: null };
  }

  function currentPage(book) { return book.pages[book.current]; }

  // Has content that the storage does not have.
  function isUnsaved(page) { return page.sheet.cells !== page.saved; }

  function numbersOf(book) { return book.pages.map(function (page) { return page.number; }); }

  function currentSheet(book) { return currentPage(book).sheet; }

  // Adds a blank page at the end and opens it. Numbers stay with their pages when others close.
  // stored: numbers that have a saved page, in the book or not; they are never used again.
  function addPage(book, stored) {
    if (book.pages.length >= MAX_PAGES) return false;
    var number = Math.max.apply(null, numbersOf(book).concat(stored || [])) + 1;
    book.pages.push(createPage(number, null));
    book.current = book.pages.length - 1;
    return true;
  }

  // Opens another page, if there is one at this index.
  function openPage(book, index) {
    if (book.pages[index]) book.current = index;
  }

  // Removes the current page and returns it. The last page always stays: null.
  function closePage(book) {
    if (book.pages.length === 1) return null;
    var removed = book.pages.splice(book.current, 1)[0];
    book.current = Math.min(book.current, book.pages.length - 1);
    return removed;
  }

  // ---- Saving: one text for the list of pages and one for each page ----

  function serializeBook(book) {
    return JSON.stringify({
      numbers: numbersOf(book),
      current: currentPage(book).number
    });
  }

  function serialize(sheet) {
    return JSON.stringify({ cells: sheet.cells, x: sheet.x, y: sheet.y, rtl: sheet.rtl, work: sheet.work || undefined });
  }

  function parseObject(text) {
    try {
      var value = JSON.parse(text);
      return value && typeof value === 'object' ? value : {};
    } catch (error) {
      return {};
    }
  }

  // Always returns a usable sheet: anything damaged or unknown in the saved text is left out.
  function parse(text) {
    var sheet = create();
    var saved = parseObject(text);
    var cells = saved.cells && typeof saved.cells === 'object' ? saved.cells : {};
    Object.keys(cells).forEach(function (key) {
      var at = /^(\d{1,3}),(\d{1,3})$/.exec(key);
      var cell = cells[key];
      if (!at || Number(at[1]) >= COLS || Number(at[2]) >= ROWS || !cell) return;
      var known = typeof cell.text === 'string' && cell.text.length === 1 && SYMBOLS.includes(cell.text);
      patch(sheet, Number(at[1]), Number(at[2]), {
        text: known ? cell.text : '', small: cell.small === true,
        under: cell.under === true, left: cell.left === true, comma: cell.comma === true
      });
    });
    if (Number.isInteger(saved.x) && Number.isInteger(saved.y)) select(sheet, saved.x, saved.y);
    sheet.rtl = saved.rtl === true;
    var work = saved.work;
    if (work && ['from', 'to', 'top', 'bottom'].every(function (side) { return Number.isInteger(work[side]); })) {
      sheet.work = { from: work.from, to: work.to, top: work.top, bottom: work.bottom };
    }
    sheet.atEdge = sheet.x === (sheet.rtl ? 0 : COLS - 1);
    return sheet;
  }

  function unique(numbers) {
    return numbers.filter(function (number, i) {
      return Number.isInteger(number) && number > 0 && numbers.indexOf(number) === i;
    });
  }

  // Page numbers in a saved list; empty if the list is damaged.
  function listedNumbers(saved) {
    return unique(Array.isArray(saved.numbers) ? saved.numbers : []).slice(0, MAX_PAGES);
  }

  // Saved pages that are missing in the list (it may be damaged) are added to it, not lost.
  function withStored(numbers, stored) {
    return unique(numbers.concat(stored)).slice(0, Math.max(numbers.length, MAX_PAGES));
  }

  // readPage(number) returns the saved text of a page or null; stored: numbers of saved pages.
  function parseBook(text, readPage, stored) {
    var saved = parseObject(text);
    var numbers = withStored(listedNumbers(saved), stored || []);
    if (!numbers.length) numbers = [1];
    return {
      pages: numbers.map(function (number) { return createPage(number, readPage(number)); }),
      current: Math.max(0, numbers.indexOf(saved.current)),
      text: text
    };
  }

  // Takes over what another window has saved. Pages that did not change there keep their undo;
  // changed ones keep the cursor of this window. Pages closed there disappear here, unless they
  // hold something unsaved.
  function refreshBook(book, text, readPage, stored) {
    var own = numbersOf(book);
    var open = currentPage(book).number;
    var listed = text === null || text === book.text ? own : listedNumbers(parseObject(text));
    if (!listed.length) listed = own;
    listed = listed.concat(book.pages.filter(isUnsaved).map(function (page) { return page.number; }));
    var numbers = withStored(unique(listed), stored);
    book.pages = numbers.map(function (number) {
      var old = book.pages[own.indexOf(number)];
      var pageText = readPage(number);
      if (old && (pageText === null || pageText === old.text)) return old;
      var page = createPage(number, pageText);
      if (old) {
        select(page.sheet, old.sheet.x, old.sheet.y);
        page.sheet.rtl = old.sheet.rtl;
        page.sheet.work = old.sheet.work;
        page.sheet.atEdge = old.sheet.atEdge;
      }
      return page;
    });
    var index = numbers.indexOf(open);
    book.current = index >= 0 ? index : Math.min(book.current, numbers.length - 1);
    if (text !== null) book.text = text;
  }

  return {
    COLS: COLS, ROWS: ROWS, DOT: DOT, TIMES_DOT: TIMES_DOT, MAX_PAGES: MAX_PAGES,
    create: create,
    write: write,
    skip: advance,
    toggleSmall: toggleSmall,
    select: select,
    move: move,
    newLine: newLine,
    toggleDirection: toggleDirection,
    underline: underline,
    toggleBar: toggleBar,
    numberInRow: numberInRow,
    columnAt: columnAt,
    erase: erase,
    backspace: backspace,
    isEmpty: isEmpty,
    filledArea: filledArea,
    clear: clear,
    undo: undo,
    createBook: createBook,
    currentPage: currentPage,
    currentSheet: currentSheet,
    isUnsaved: isUnsaved,
    addPage: addPage,
    openPage: openPage,
    closePage: closePage,
    serialize: serialize,
    parse: parse,
    serializeBook: serializeBook,
    parseBook: parseBook,
    refreshBook: refreshBook
  };
})();

if (typeof module !== 'undefined') module.exports = StackySheet;
