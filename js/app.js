// DOM layer: four views in the work area (the example, the own-example form, the multiplication
// table, the blank sheets), the settings and the pads. Maps keys and taps to StackyLogic and
// StackySheet calls. Also saves and restores both, and fills the printed page.
(function () {
  'use strict';

  var L = StackyLogic;
  var S = StackySheet;
  var P = StackyPaper;
  var LANG = 'uk';
  var T = StackyStrings[LANG];
  var $ = function (id) { return document.getElementById(id); };

  var SCALES = [0.5, 0.6, 0.7, 0.85, 1, 1.2, 1.4, 1.7, 2];
  var SCALE_KEY = 'stacky-math.scale';
  var VIEW_KEY = 'stacky-math.view';
  var EXAMPLE_KEY = 'stacky-math.example'; // the example with the entered digits, level settings
  var BOOK_KEY = 'stacky-math.book';
  var PAGE_KEY = 'stacky-math.page.'; // + page number
  var COLUMN_SIGNS = { '+': '+', '-': '\u2212', '*': '\u00d7', ':': ':' };
  var LINE_SIGNS = { '+': '+', '-': '\u2212', '*': '\u00b7', ':': ':' };

  var scale = loadScale();
  var view = 'paper';   // 'paper' | 'own' | 'table' | 'sheet'
  var backTo = 'paper'; // view to return to from the table
  var knownExample = load(EXAMPLE_KEY); // what the storage is known to hold
  var restored = L.parse(knownExample);
  var settings = restored.settings;
  var session = restored.session || L.createSession(L.generateProblem(settings));
  var status = '';
  var squares = {};     // "x,y" -> element of the example
  var screen = L.parseScreen(load(VIEW_KEY)); // what was open before the reload
  var own = screen.own;
  var table = { row: 0, col: 0, squares: {} }; // 0, 0 = nothing chosen; 0 in one = whole line

  var book = S.parseBook(load(BOOK_KEY), loadPage, storedPages());
  var sheetSquares = {}; // "x,y" -> element of the blank sheet
  var sheetDrawn = {};   // "x,y" -> cell as it is on the screen
  var onConfirm = null;  // what to do after "yes"
  var askedAt = 0;

  // Storage can be switched off or full: then everything works until the page is closed.
  function load(key) {
    try { return localStorage.getItem(key); } catch (error) { return null; }
  }

  // Returns false if the text could not be saved.
  function save(key, text) {
    try {
      localStorage.setItem(key, text);
      return true;
    } catch (error) {
      return false;
    }
  }

  function forget(key) {
    try { localStorage.removeItem(key); } catch (error) { /* see above */ }
  }

  function loadPage(number) { return load(PAGE_KEY + number); }

  // Numbers of all saved pages, also of those that are missing in the list of pages.
  function storedPages() {
    try {
      return Object.keys(localStorage).map(function (key) {
        return key.startsWith(PAGE_KEY) ? Number(key.slice(PAGE_KEY.length)) : 0;
      }).filter(Boolean).sort(function (a, b) { return a - b; });
    } catch (error) {
      return [];
    }
  }

  function fill(text, values) {
    return text.replace(/\{(\w+)\}/g, function (_, name) { return values[name]; });
  }

  function equation(problem, solved) {
    var text = problem.a + ' ' + LINE_SIGNS[problem.op] + ' ' + problem.b;
    if (!solved) return text;
    text += ' = ' + problem.answer;
    if (problem.endless) return fill(T.endless, { equation: text });
    return problem.remainder
      ? fill(T.withRemainder, { equation: text, remainder: problem.remainder }) : text;
  }

  // ---- Views ----

  function show(name) {
    if (name === 'table' && view !== 'table') backTo = view;
    view = name;
    ['paper', 'own', 'table', 'sheet'].forEach(function (id) { $(id).hidden = id !== name; });
    $('pad').hidden = name === 'sheet';
    $('sheet-pad').hidden = name !== 'sheet';
    document.body.classList.toggle('on-sheet', name === 'sheet');
    $('open-sheet').setAttribute('aria-pressed', String(name === 'sheet'));
    $('open-own').setAttribute('aria-pressed', String(name === 'own'));
    $('open-table').setAttribute('aria-pressed', String(name === 'table'));
    saveScreen();
    closeLevel();
    closeConfirm();
    drawView();
    focusView();
  }

  function saveScreen() { save(VIEW_KEY, JSON.stringify({ view: view, backTo: backTo, own: own })); }

  function focusView() {
    $({ paper: 'grid', own: 'own', table: 'table-grid', sheet: 'sheet-grid' }[view])
      .focus({ preventScroll: true });
  }

  function toggleTable() { show(view === 'table' ? backTo : 'table'); }

  // Draws the current view for the current size of the work area. Entered digits are not touched.
  function drawView() {
    if (view === 'paper') {
      drawPaper();
      render(status);
    } else if (view === 'table') {
      drawTable();
      renderTable();
    } else if (view === 'sheet') {
      drawSheet();
      renderTabs();
      renderSheet();
    } else {
      renderOwn('');
    }
  }

  function setMessage(hint, newStatus) {
    $('hint').textContent = newStatus ? '' : hint;
    $('status').textContent = newStatus || '';
    $('status').classList.toggle('good', view === 'paper' && session.solved);
  }

  // extra: 'dot', 'comma' or '' - the button next to the digits.
  function setPad(mainLabel, digitsOn, extra) {
    $('check').textContent = mainLabel;
    $('dot').hidden = extra !== 'dot';
    $('comma').hidden = extra !== 'comma';
    $('pad').querySelectorAll('.digit, #erase').forEach(function (button) { button.disabled = !digitsOn; });
  }

  // ---- The example ----

  function drawPaper() {
    var problem = session.problem;
    squares = P.draw($('paper'), {
      rows: problem.rows, cols: problem.cols, scale: scale,
      minAuto: $('paper').offsetWidth < 500 ? 40 : 56 // comfortable for a finger on a tablet
    });
    $('grid').setAttribute('aria-label', fill(T.gridLabel, { equation: equation(problem) }));
    problem.givens.forEach(function (given) {
      P.setText(squares[given.x + ',' + given.y], COLUMN_SIGNS[given.text] || given.text);
    });
    problem.lines.forEach(function (line) {
      for (var x = line.from; x <= line.to; x++) P.addLine(squares[x + ',' + line.y], 'under');
    });
    if (problem.bar) {
      for (var y = problem.bar.from; y <= problem.bar.to; y++) {
        P.addLine(squares[problem.bar.x + ',' + y], 'right');
      }
    }
    Object.keys(problem.cells).forEach(function (key) {
      var cell = problem.cells[key];
      var square = squares[cell.x + ',' + cell.y];
      square.id = 'cell-' + key;
      square.classList.add('editable', cell.kind);
      square.addEventListener('click', function () {
        closeConfirm();
        if (session.solved || tookOver()) return;
        L.select(session, key);
        render();
      });
    });
  }

  // ---- Saving the example ----
  // Every change is saved at once. All windows share one example: before anything changes here,
  // newer work of another window is taken over, so an old window cannot write over it.

  function isExampleStale() {
    var text = load(EXAMPLE_KEY);
    return text !== null && text !== knownExample;
  }

  // Returns false if what is on the screen is not in the storage.
  function saveExample() {
    var text = L.serialize(session, settings);
    if (text === knownExample) return true;
    if (isExampleStale() || !save(EXAMPLE_KEY, text)) return false;
    knownExample = text;
    return true;
  }

  function refreshExample() {
    if (!isExampleStale()) return;
    knownExample = load(EXAMPLE_KEY);
    var saved = L.parse(knownExample);
    if (!saved.session) return; // damaged: keep the example that is here
    session = saved.session;
    settings = saved.settings;
    status = checkStatus();
    closeConfirm(); // the question may be about the example that was here
    updateSettings();
    if (view === 'paper') drawView();
  }

  // For the start of every action on the example. True: there was newer work, look at it first;
  // the key was meant for what was on the screen before.
  function tookOver() {
    if (!isExampleStale()) return false;
    refreshExample();
    if (view === 'own') {
      renderOwn(T.otherWindow);
    } else {
      if (view !== 'paper') show('paper');
      render(T.otherWindow);
    }
    return true;
  }

  function hint() {
    var problem = session.problem;
    var cell = problem.cells[session.active];
    if (L.needsComma(session)) return problem.op === '*' ? T.hintProductComma : T.hintQuotientComma;
    if (session.values[session.active] && L.isWritten(session)) return T.hintDone;
    if (problem.moved && session.active === problem.steps[0]) {
      return fill(T.hintMoved, { before: equation(problem), after: equation(Object.assign({}, problem, problem.moved)) });
    }
    return fill(T.hints[cell.kind], { place: placeName(cell.place) });
  }

  function placeName(place) { return place < 0 ? T.decimalPlaces[-place - 1] : T.places[place]; }

  function cellLabel(cell, shown, comma, wrong) {
    var inColumns = session.problem.op !== ':';
    return (inColumns ? [placeName(cell.place)] : [])
      .concat(T.cellKinds[cell.kind], shown || T.cellEmpty, comma ? T.cellComma : [], wrong ? T.cellWrong : [])
      .join(', ');
  }

  function render(newStatus) {
    status = newStatus || '';
    var problem = session.problem;
    var active = problem.cells[session.active];

    Object.keys(squares).forEach(function (position) { squares[position].classList.remove('related'); });
    if (!session.solved) {
      active.related.forEach(function (xy) { squares[xy.join(',')].classList.add('related'); });
    }
    Object.keys(problem.cells).forEach(function (key) {
      var cell = problem.cells[key];
      var square = squares[cell.x + ',' + cell.y];
      var value = session.values[key] || '';
      var shown = value && cell.kind === 'borrow' ? '\u2022' : value;
      var wrong = Boolean(session.wrong[key]);
      P.setText(square, shown);
      square.classList.toggle('active', key === session.active && !session.solved);
      square.classList.toggle('wrong', wrong);
      square.classList.toggle('faded', session.solved && cell.optional && value === '0' &&
        cell.kind !== 'appended');
      var comma = session.comma === key;
      P.setComma(square, comma, session.commaWrong ? 'misplaced' : '');
      square.setAttribute('aria-label', cellLabel(cell, shown, comma, wrong || (comma && session.commaWrong)));
    });
    problem.commas.forEach(function (comma) {
      P.setComma(squares[comma.x + ',' + comma.y], isPrinted(comma), session.solved && comma.extra ? 'extra' : '');
    });
    $('grid').classList.toggle('solved', session.solved);
    $('grid').setAttribute('aria-activedescendant', 'cell-' + session.active);
    var lost = !saveExample() && L.hasWork(session);
    setMessage(hint(), status || (lost ? T.notSaved : ''));
    setPad(session.solved ? T.next : T.check, true, problem.op === '-' ? 'dot' : problem.comma ? 'comma' : '');
    P.reveal($('paper'), squares[active.x + ',' + active.y]);
  }

  // Some commas belong to a zero that the pupil may add.
  function isPrinted(comma) { return !comma.with || Boolean(session.values[comma.with]); }

  // Runs the action that puts another example in place of this one. Asks first if something has
  // been written and not solved yet. fromPanel: the level panel was under the finger.
  function replaceExample(action, fromPanel) {
    closeConfirm();
    if (tookOver()) return;
    if (!L.hasWork(session)) return action();
    closeLevel();
    ask(fill(T.confirmReplace, { equation: equation(session.problem) }), action, fromPanel);
  }

  function start(problem) {
    session = L.createSession(problem);
    status = '';
    show('paper');
  }

  function startGenerated() {
    if (tookOver()) return;
    var previous = equation(session.problem);
    var problem;
    do { problem = L.generateProblem(settings); } while (equation(problem) === previous);
    start(problem);
  }

  function typeInput(input) {
    if (session.solved || tookOver()) return;
    var accepted = L.type(session, input);
    render(accepted ? '' : refusal(input));
  }

  // Why the key did nothing.
  function refusal(input) {
    var problem = session.problem;
    var isComma = input === ',' || input === '.';
    if (isComma && problem.comma) return problem.op === '*' ? T.commaInAnswer : T.commaTooEarly;
    if (isComma && L.isDecimal(problem)) return T.commaPrinted;
    return problem.cells[session.active].kind === 'borrow' ? T.borrowOnlyDot : '';
  }

  function eraseWith(erase) {
    if (session.solved || tookOver()) return;
    erase(session);
    render();
  }

  function checkOrNext() {
    if (session.solved) return startGenerated();
    if (tookOver()) return;
    var result = L.check(session);
    render(checkStatus() || (result.comma === 'missing' ? T.missingComma : T.missing));
  }

  // What the last check has found, also after a reload.
  function checkStatus() {
    if (session.solved) {
      return fill(T.solved, { equation: equation(session.problem, true) }).replace('\u2026.', '\u2026');
    }
    var wrong = Object.keys(session.wrong).length;
    if (session.commaWrong) {
      return wrong ? T.wrongCommaToo : L.isWritten(session) ? T.wrongComma : T.wrongCommaMissing;
    }
    return wrong ? (wrong === 1 ? T.wrongOne : T.wrongMany) : '';
  }

  // ---- Own example ----
  // The numbers are not inputs on purpose: a tap must not open the system on-screen keyboard.

  function openOwn() {
    own = { op: session.problem.op, texts: ['', ''], places: session.problem.places, field: 0 };
    show('own');
  }

  function renderOwn(error) {
    ['own-a', 'own-b'].forEach(function (id, i) {
      var selected = own.field === i;
      $(id).textContent = own.texts[i];
      $(id).classList.toggle('long', own.texts[i].length > 8);
      $(id).classList.toggle('active', selected);
      $(id).setAttribute('aria-pressed', String(selected));
      $(id).setAttribute('aria-label', (i ? T.ownSecond : T.ownFirst) + ': ' + (own.texts[i] || T.cellEmpty));
    });
    $('own-op').querySelectorAll('button').forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.op === own.op));
    });
    var decimal = ownIsDecimal();
    var places = ownPlaces();
    $('own-places').hidden = own.op !== ':';
    $('own-places').querySelectorAll('button').forEach(function (button) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.places) === places));
      button.disabled = decimal && button.dataset.places === '0';
    });
    saveScreen();
    setMessage(T.ownHint, error);
    setPad(T.show, true, 'comma');
  }

  // Numbers with a comma are never divided with a remainder, even "7,0" that reads as 7.
  function ownIsDecimal() { return own.texts.join('').includes(','); }
  function ownPlaces() { return own.places || (ownIsDecimal() ? L.DEFAULT_PLACES : 0); }

  function typeOwn(input) {
    var text = own.texts[own.field];
    if (input === ',') {
      if (text.includes(',')) return renderOwn('');
      text = (text || '0') + ',';
    } else {
      text = (text + input).replace(/^0+(?=\d)/, '');
    }
    // The first number is typed before the operation is chosen, so its own limit is checked at the end.
    var limit = own.field ? L.digitLimit(own.op, 1) : L.MAX_LENGTH;
    if (text.replace(',', '').length > limit) {
      return renderOwn(T.ownErrors.tooLong[own.op]);
    }
    own.texts[own.field] = text;
    renderOwn('');
  }

  function eraseOwn(whole) {
    if (!own.texts[own.field]) own.field = 0;
    else own.texts[own.field] = whole ? '' : own.texts[own.field].slice(0, -1);
    renderOwn('');
  }

  function selectOwn(field) {
    own.field = field;
    renderOwn('');
  }

  function chooseOwnOp(op) {
    own.op = op;
    selectOwn(own.texts[0] ? 1 : 0);
  }

  function submitOwn() {
    if (own.field === 0 && own.texts[0] && !own.texts[1]) return selectOwn(1);
    var result = L.ownProblem(own.op, own.texts[0], own.texts[1], ownPlaces());
    if (result.error === 'tooLong') return renderOwn(T.ownErrors.tooLong[own.op]);
    if (result.error) return renderOwn(T.ownErrors[result.error]);
    replaceExample(function () {
      if (tookOver()) return;
      settings.op = own.op; // "Next" continues with the same operation
      updateSettings();
      start(result.problem);
    });
  }

  // ---- Multiplication table ----

  function drawTable() {
    table.squares = P.draw($('table'), { rows: 11, cols: 11, scale: scale, minAuto: 28 });
    Object.keys(table.squares).forEach(function (position) {
      var square = table.squares[position];
      var col = Number(position.split(',')[0]);
      var row = Number(position.split(',')[1]);
      var header = !row || !col;
      square.id = 'table-' + row + '-' + col;
      P.setText(square, row && col ? row * col : row || col || '\u00d7');
      square.classList.toggle('header', header);
      if (row && col) square.setAttribute('aria-label', row + ' \u00d7 ' + col + ' = ' + row * col);
      square.addEventListener('click', function () { selectInTable(row, col); });
    });
  }

  function selectInTable(row, col) {
    table.row = row;
    table.col = col;
    renderTable();
  }

  function moveInTable(direction) {
    if (!table.row && !table.col) return selectInTable(1, 1);
    var row = table.row + (direction === 'down') - (direction === 'up');
    var col = table.col + (direction === 'right') - (direction === 'left');
    if (row < 0 || col < 0 || row > 10 || col > 10 || (!row && !col)) return;
    selectInTable(row, col);
  }

  function renderTable() {
    var row = table.row;
    var col = table.col;
    Object.keys(table.squares).forEach(function (position) {
      var square = table.squares[position];
      var x = Number(position.split(',')[0]);
      var y = Number(position.split(',')[1]);
      var inLine = (row && y === row) || (col && x === col);
      square.classList.toggle('related', Boolean(inLine));
      square.classList.toggle('chosen', Boolean(inLine && (!x || !y)));
      square.classList.toggle('active', Boolean(row || col) && x === col && y === row);
    });
    var text = T.tableHint;
    if (row && col) text = row + ' \u00d7 ' + col + ' = ' + row * col;
    else if (row || col) text = fill(T.tableLine, { number: row || col });
    setMessage(text, '');
    setPad(T.close, false, '');
    if (row || col) {
      $('table-grid').setAttribute('aria-activedescendant', 'table-' + row + '-' + col);
      P.reveal($('table'), table.squares[col + ',' + row]);
    }
  }

  // ---- Blank sheets ----

  function drawSheet() {
    var scroller = $('sheet-paper');
    sheetSquares = P.draw(scroller, {
      rows: S.ROWS, cols: S.COLS, scale: scale, fill: true,
      minAuto: scroller.offsetWidth < 450 ? 44 : 64
    });
    Object.keys(sheetSquares).forEach(function (at) { sheetSquares[at].dataset.at = at; });
    sheetDrawn = {};
  }

  function drawSheetCell(at, cell) {
    var square = sheetSquares[at];
    P.setText(square, cell ? cell.text || '' : '');
    P.setComma(square, cell && cell.comma);
    P.clearLines(square);
    if (cell && cell.under) P.addLine(square, 'under');
    if (cell && cell.left) P.addLine(square, 'left');
    square.classList.toggle('small', Boolean(cell && cell.small));
  }

  // Redraws only the squares that have changed: the sheet is large.
  function renderSheet(newStatus) {
    var sheet = S.currentSheet(book);
    Object.keys(Object.assign({}, sheetDrawn, sheet.cells)).forEach(function (at) {
      if (sheetDrawn[at] !== sheet.cells[at]) drawSheetCell(at, sheet.cells[at]);
    });
    sheetDrawn = sheet.cells;

    var grid = $('sheet-grid');
    var active = sheetSquares[sheet.x + ',' + sheet.y];
    var previous = grid.querySelector('.active');
    if (previous) {
      previous.classList.remove('active');
      previous.removeAttribute('id');
    }
    var direction = sheet.rtl ? T.rightToLeft : T.leftToRight;
    var cell = sheet.cells[sheet.x + ',' + sheet.y] || {};
    var text = T.symbols[cell.text] || cell.text || T.cellEmpty;
    active.classList.add('active');
    active.id = 'sheet-active';
    active.setAttribute('aria-label', fill(T.sheetSquare, {
      row: sheet.y + 1, col: sheet.x + 1, text: cell.comma ? text + ', ' + T.cellComma : text
    }));
    grid.setAttribute('aria-activedescendant', 'sheet-active');
    grid.classList.toggle('rtl', sheet.rtl);

    $('sheet-direction').textContent = sheet.rtl ? T.writeLeft : T.writeRight;
    $('sheet-direction').setAttribute('aria-label', fill(T.direction, { direction: direction }));
    $('sheet-small').setAttribute('aria-pressed', String(sheet.small));
    $('sheet-undo').disabled = !sheet.history.length;
    $('sheet-clear').disabled = S.isEmpty(sheet);
    savePage();
    setMessage(sheet.small ? T.sheetSmallHint : fill(T.sheetHint, { direction: direction }),
      newStatus || (book.pages.some(S.isUnsaved) ? T.notSaved : ''));
    P.reveal($('sheet-paper'), active);
  }

  // Saves only what was written here. Moving the cursor or resizing must not save, or a window
  // that was left open would put its old copy over newer work.
  function savePage() {
    var page = S.currentPage(book);
    if (!S.isUnsaved(page)) return;
    var text = S.serialize(page.sheet);
    if (!save(PAGE_KEY + page.number, text)) return;
    page.text = text;
    page.saved = page.sheet.cells;
  }

  function saveBook() {
    var text = S.serializeBook(book);
    if (save(BOOK_KEY, text)) book.text = text;
  }

  // Has another window changed the list of pages or the open page?
  function isStale() {
    var page = S.currentPage(book);
    var list = load(BOOK_KEY);
    var text = loadPage(page.number);
    return (list !== null && list !== book.text) || (text !== null && text !== page.text);
  }

  function refreshBook() { S.refreshBook(book, load(BOOK_KEY), loadPage, storedPages()); }

  // Another window has saved something, or this one was asleep and may have missed it.
  function refreshFromStorage() {
    refreshBook();
    closeConfirm(); // the question may be about content that has changed
    if (view !== 'sheet') return;
    renderTabs();
    renderSheet();
  }

  // Runs one StackySheet function on the current sheet.
  function onSheet(change, argument) {
    closeConfirm();
    if (isStale()) refreshFromStorage();
    var done = change(S.currentSheet(book), argument);
    renderSheet(done === false ? T.sheetEdge : '');
  }

  function setDirection(rtl) {
    if (S.currentSheet(book).rtl !== rtl) onSheet(S.toggleDirection);
  }

  // The question stands over the work, away from the button that opened it, and "yes" does nothing
  // at first, so that a double tap cannot answer it. Any other action closes the question.
  function ask(text, action, fromPanel) {
    onConfirm = action;
    askedAt = Date.now();
    $('confirm').classList.toggle('aside', Boolean(fromPanel));
    $('confirm-text').textContent = text;
    $('confirm').hidden = false;
    $('confirm-no').focus();
  }

  function closeConfirm() {
    if ($('confirm').hidden) return;
    $('confirm').hidden = true;
    onConfirm = null;
    focusView();
  }

  function askToClear() {
    closeLevel();
    ask(T.confirmClear, function () { onSheet(S.clear); });
  }

  function renderTabs() {
    var list = $('tab-list');
    list.textContent = '';
    book.pages.forEach(function (page, index) {
      var current = index === book.current;
      var tab = addButton(list, String(page.number), fill(T.page, { number: page.number }), function () {
        openPage(page.number);
      });
      tab.setAttribute('aria-pressed', String(current));
      if (current) tab.scrollIntoView({ block: 'nearest' });
    });
    $('tab-add').disabled = book.pages.length >= S.MAX_PAGES;
    $('tab-close').disabled = book.pages.length === 1;
  }

  // After a page was opened, added or removed.
  function pagesChanged() {
    closeConfirm();
    closeLevel();
    saveBook();
    renderTabs();
    renderSheet();
    focusView();
  }

  function openPage(number) {
    refreshBook();
    S.openPage(book, book.pages.findIndex(function (page) { return page.number === number; }));
    pagesChanged();
  }

  function openNextPage(step) {
    var page = book.pages[book.current + step];
    if (page) openPage(page.number);
  }

  function addPage() {
    refreshBook();
    S.addPage(book, storedPages());
    pagesChanged();
  }

  function closePage() {
    if (isStale()) return refreshFromStorage(); // look at the new content before closing it
    var removed = S.closePage(book);
    if (removed) forget(PAGE_KEY + removed.number);
    pagesChanged();
  }

  function askToClosePage() {
    if (isStale()) refreshFromStorage();
    if (S.isEmpty(S.currentSheet(book))) return closePage();
    closeLevel();
    ask(fill(T.confirmClose, { number: S.currentPage(book).number }), closePage);
  }

  // ---- Printing ----
  // Prints the work as it was written. What the check has found, hints and colours stay on the
  // screen: on paper the teacher marks it.

  function exampleToPrint() {
    var problem = session.problem;
    var cells = {};
    function at(x, y) {
      var key = x + ',' + y;
      return cells[key] || (cells[key] = { lines: [] });
    }
    problem.givens.forEach(function (given) {
      at(given.x, given.y).text = COLUMN_SIGNS[given.text] || given.text;
    });
    problem.lines.forEach(function (line) {
      for (var x = line.from; x <= line.to; x++) at(x, line.y).lines.push('under');
    });
    for (var y = 0; problem.bar && y <= problem.bar.to; y++) {
      if (y >= problem.bar.from) at(problem.bar.x, y).lines.push('right');
    }
    problem.commas.filter(isPrinted).forEach(function (comma) { at(comma.x, comma.y).comma = true; });
    if (session.comma) at(problem.cells[session.comma].x, problem.cells[session.comma].y).comma = true;
    Object.keys(session.values).forEach(function (key) {
      var cell = problem.cells[key];
      var square = at(cell.x, cell.y);
      square.text = cell.kind === 'borrow' ? S.DOT : session.values[key];
      square.small = cell.kind === 'borrow' || cell.kind === 'carry';
    });
    return {
      cols: problem.cols, rows: problem.rows, maxSquare: 10,
      cellAt: function (x, y) { return cells[x + ',' + y] || null; }
    };
  }

  function sheetToPrint() {
    var sheet = S.currentSheet(book);
    var area = S.filledArea(sheet);
    return area && {
      cols: area.cols, rows: area.rows, maxSquare: 8,
      cellAt: function (x, y) {
        var cell = sheet.cells[(area.x + x) + ',' + (area.y + y)];
        return cell ? {
          text: cell.text, small: cell.small, comma: cell.comma,
          lines: ['under', 'left'].filter(function (side) { return cell[side]; })
        } : null;
      }
    };
  }

  // The form and the multiplication table are not work: then the work behind them is printed.
  function printsSheet() { return (view === 'table' ? backTo : view) === 'sheet'; }

  function preparePrint() {
    StackyPrint.build($('print'), printsSheet() ? sheetToPrint() : exampleToPrint(), {
      name: T.printName, date: T.printDate, empty: T.printEmpty,
      page: function (page, pages) { return fill(T.printPage, { page: page, pages: pages }); }
    });
  }

  function printWork() {
    closeLevel();
    closeConfirm();
    focusView(); // or Enter would print again
    if (printsSheet() && S.isEmpty(S.currentSheet(book))) return setMessage('', T.printEmpty);
    preparePrint();
    window.print();
  }

  function buildPrint() {
    onTap('print-work', printWork);
    // Ctrl+P, Cmd+P and the browser menu. The second way is for browsers that skip the event.
    window.addEventListener('beforeprint', preparePrint);
    window.matchMedia('print').addEventListener('change', function (event) {
      if (event.matches) preparePrint();
    });
  }

  // ---- Size ----

  function loadScale() {
    var saved = Number(load(SCALE_KEY));
    return SCALES.includes(saved) ? saved : 1;
  }

  function changeScale(step) {
    var next = SCALES[SCALES.indexOf(scale) + step];
    if (!next) return;
    scale = next;
    save(SCALE_KEY, String(scale));
    updateScaleButtons();
    if (view !== 'own') drawView();
  }

  function updateScaleButtons() {
    $('smaller').disabled = scale === SCALES[0];
    $('bigger').disabled = scale === SCALES[SCALES.length - 1];
  }

  // ---- Keyboard ----

  var ARROWS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
  // The dot and comma keys, also in the Ukrainian layout. The dot key stands for the comma too where
  // no borrow dot is possible.
  var DOT_KEYS = ['.', '\u044e', '\u042e'];
  var COMMA_KEYS = [',', '\u0431', '\u0411'];
  // What people type for the operations; the last two of '*' are the Cyrillic letter.
  var OP_KEYS = {
    '+': '+', '=': '+', '-': '-', '\u2212': '-',
    '*': '*', '\u00d7': '*', 'x': '*', 'X': '*', '\u0445': '*', '\u0425': '*',
    ':': ':', '/': ':', '\u00f7': ':'
  };

  // What the keys write on a blank sheet, in Latin and Ukrainian layouts.
  var SHEET_KEYS = {
    '+': '+', '-': '\u2212', '\u2212': '\u2212', '=': '=', '(': '(', ')': ')',
    '*': '\u00d7', '\u00d7': '\u00d7', 'x': '\u00d7', 'X': '\u00d7', '\u0445': '\u00d7', '\u0425': '\u00d7',
    ':': ':', '/': ':', '\u00f7': ':',
    ',': ',', '\u0431': ',', '\u0411': ',', '.': S.DOT, '\u044e': S.DOT, '\u042e': S.DOT
  };

  // Each view has its own actions; keys without an action are left to the browser.
  var ACTIONS = {
    paper: {
      digit: typeInput,
      arrow: function (direction) {
        if (session.solved || tookOver()) return;
        L.move(session, direction);
        render();
      },
      backspace: function () { eraseWith(L.backspace); },
      remove: function () { eraseWith(L.erase); },
      main: checkOrNext,
      escape: closeLevel
    },
    own: {
      digit: typeOwn,
      arrow: function (direction) { selectOwn(direction === 'right' || direction === 'down' ? 1 : 0); },
      backspace: function () { eraseOwn(false); },
      remove: function () { eraseOwn(true); },
      main: submitOwn,
      escape: function () { show('paper'); }
    },
    table: {
      digit: function () {},
      arrow: moveInTable,
      backspace: function () {},
      remove: function () {},
      main: toggleTable,
      escape: toggleTable
    },
    sheet: {
      digit: function (symbol) { onSheet(S.write, symbol); },
      arrow: function (direction) { onSheet(S.move, direction); },
      backspace: function () { onSheet(S.backspace); },
      remove: function () { onSheet(S.erase); },
      main: function () { onSheet(S.newLine); },
      escape: function () { closeLevel(); closeConfirm(); }
    }
  };

  function act(name, argument) {
    if (name === 'escape' && !$('confirm').hidden) return closeConfirm();
    closeConfirm();
    if (name !== 'escape') closeLevel();
    ACTIONS[view][name](argument);
  }

  // Keys that only a blank sheet has; all its other letters do nothing.
  function sheetActionFor(event) {
    var key = event.key;
    // The numpad key gives a comma or a dot depending on the system; here it is the decimal comma.
    var symbol = event.code === 'NumpadDecimal' ? ',' : SHEET_KEYS[key];
    if (symbol) return function () { act('digit', symbol); };
    if (key === '_') return function () { onSheet(S.underline); };
    if (key === '|' || key === '\\') return function () { onSheet(S.toggleBar); };
    if (event.code === 'KeyM' || ['m', '\u043c'].includes(key.toLowerCase())) {
      return function () { onSheet(S.toggleSmall); };
    }
    if (key === ' ') return function () { onSheet(S.skip); };
    if (key === 'PageUp') return function () { openNextPage(-1); };
    if (key === 'PageDown') return function () { openNextPage(1); };
    return null;
  }

  function actionFor(event) {
    var key = event.key;
    if (/^[0-9]$/.test(key)) return function () { act('digit', key); };
    if (key === 'Backspace') return function () { act('backspace'); };
    if (key === 'Delete') return function () { act('remove'); };
    if (key === 'Enter') return function () { act('main'); };
    if (key === 'Escape') return function () { act('escape'); };
    // The T key, in any layout, or the letter itself (Latin or Cyrillic).
    if (event.code === 'KeyT' || ['t', '\u0442'].includes(key.toLowerCase())) return toggleTable;
    if (view === 'sheet') return sheetActionFor(event);
    if (view === 'own' && OP_KEYS[key]) return function () { chooseOwnOp(OP_KEYS[key]); };
    if (view === 'own' && DOT_KEYS.concat(COMMA_KEYS).includes(key)) return function () { act('digit', ','); };
    if (view === 'paper' && COMMA_KEYS.includes(key)) return function () { act('digit', ','); };
    if (view === 'paper' && (DOT_KEYS.includes(key) || (key === '/' && session.problem.op === '-'))) {
      return function () { act('digit', '.'); };
    }
    if (OP_KEYS[key] === '+') return function () { changeScale(1); };
    if (OP_KEYS[key] === '-') return function () { changeScale(-1); };
    if (key === ' ') return function () {}; // only stops the page from scrolling
    return null;
  }

  document.addEventListener('keydown', function (event) {
    // Ctrl+Z or Cmd+Z, also with the Ukrainian letter on that key.
    if (view === 'sheet' && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey &&
        ['z', '\u044f'].includes(event.key.toLowerCase())) {
      event.preventDefault();
      onSheet(S.undo);
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    if (view === 'sheet' && event.shiftKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      setDirection(event.key === 'ArrowLeft');
      return;
    }
    if (ARROWS[event.key]) {
      event.preventDefault();
      act('arrow', ARROWS[event.key]);
      return;
    }
    // Enter and Space keep their normal meaning on a focused button.
    if ((event.key === 'Enter' || event.key === ' ') && event.target.closest('button')) {
      // A key still held down must not answer a question that has just opened.
      if (event.repeat) event.preventDefault();
      return;
    }
    var action = actionFor(event);
    if (!action) return;
    event.preventDefault();
    // A key held down for too long must not fill several cells.
    if (!event.repeat) action();
  });

  // ---- Controls ----

  function addButton(parent, text, label, onClick) {
    var button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    if (label) button.setAttribute('aria-label', label);
    button.addEventListener('click', onClick);
    parent.appendChild(button);
    return button;
  }

  function onTap(id, action) {
    $(id).addEventListener('click', action);
  }

  // Pressing these must not take keyboard focus away from the work area.
  function keepFocus(id) {
    $(id).addEventListener('mousedown', function (event) { event.preventDefault(); });
  }

  function buildPad() {
    '1234567890'.split('').forEach(function (digit) {
      var button = addButton($('pad'), digit, '', function () { act('digit', digit); });
      button.className = 'digit';
      button.tabIndex = -1; // the keyboard already has these keys
      $('pad').insertBefore(button, $('comma'));
    });
    onTap('comma', function () { act('digit', ','); });
    onTap('dot', function () { act('digit', '.'); });
    onTap('erase', function () { act('backspace'); });
    onTap('check', function () { act('main'); });
    keepFocus('pad');
  }

  // The pad of the blank sheet. In portrait the buttons go in this order; `place` is the position
  // in landscape, where signs stand next to the digits like on a calculator.
  function buildSheetPad() {
    var pad = $('sheet-pad');
    var places = ['1', '2', '3', '+', '4', '5', '6', '\u2212', '7', '8', '9', '\u00d7', '0', ',', '=', ':',
      '(', ')', S.DOT, 'small', 'underline', 'bar', 'undo', 'erase', 'direction', 'clear', 'enter'];

    function add(name, text, label, action, className) {
      var button = addButton(pad, text, label, function () {
        closeLevel();
        action();
      });
      button.className = className || '';
      button.style.setProperty('--place', places.indexOf(name));
      return button;
    }
    function tool(name, text, label, action, className) {
      add(name, text, label, action, 'tool ' + (className || '')).id = 'sheet-' + name;
    }

    ('1234567890+\u2212\u00d7:=,()' + S.DOT).split('').forEach(function (symbol) {
      add(symbol, symbol, T.symbols[symbol], function () { onSheet(S.write, symbol); }).tabIndex = -1;
    });
    tool('small', T.small, T.smallLabel, function () { onSheet(S.toggleSmall); });
    tool('underline', '', T.underline, function () { onSheet(S.underline); }, 'icon');
    tool('bar', '', T.bar, function () { onSheet(S.toggleBar); }, 'icon');
    tool('direction', '', '', function () { onSheet(S.toggleDirection); }, 'double');
    tool('undo', T.undo, T.undoLabel, function () { onSheet(S.undo); });
    tool('erase', '\u232b', T.eraseSquare, function () { onSheet(S.backspace); }, 'sign');
    tool('clear', T.clear, '', askToClear, 'double');
    tool('enter', T.newLine, T.newLineLabel, function () { onSheet(S.newLine); }, 'double');
    keepFocus('sheet-pad');
  }

  function buildSheet() {
    buildSheetPad();
    $('sheet-grid').addEventListener('click', function (event) {
      var square = event.target.closest('.square');
      if (!square) return;
      var at = square.dataset.at.split(',');
      onSheet(function (sheet) { S.select(sheet, Number(at[0]), Number(at[1])); });
    });
    onTap('tab-add', addPage);
    onTap('tab-close', askToClosePage);
    onTap('confirm-no', closeConfirm);
    onTap('confirm-yes', function () {
      if (Date.now() - askedAt < 400) return; // the second half of a double tap
      var action = onConfirm;
      closeConfirm();
      action();
    });
    keepFocus('tabs');
    window.addEventListener('storage', function (event) {
      if (event.key === EXAMPLE_KEY) refreshExample();
      if (event.key === BOOK_KEY || (event.key && event.key.startsWith(PAGE_KEY))) refreshFromStorage();
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      refreshExample();
      if (isStale()) refreshFromStorage();
    });
  }

  function buildOwn() {
    ['own-a', 'own-b'].forEach(function (id, field) {
      onTap(id, function () { selectOwn(field); });
    });
    Object.keys(COLUMN_SIGNS).forEach(function (op) {
      addButton($('own-op'), COLUMN_SIGNS[op], T.operations[op], function () {
        chooseOwnOp(op);
        focusView();
      }).dataset.op = op;
    });
    for (var places = 0; places <= L.MAX_PLACES; places++) addPlacesButton(places);
    onTap('own-back', function () { show('paper'); });
    keepFocus('own');
  }

  function addPlacesButton(places) {
    addButton($('own-places'), places ? '0,' + '0'.repeat(places - 1) + '1' : T.ownRemainder,
      places ? fill(T.ownUpToLabel, { places: places }) : '', function () {
        own.places = places;
        renderOwn('');
        focusView();
      }).dataset.places = places;
  }

  var choices = [];

  // A row of buttons for one setting. The new example is for the new setting, so nothing changes
  // until the pupil agrees to give up the old one.
  function buildChoice(id, name, options, inPanel) {
    options.forEach(function (option) {
      var button = addButton($(id), option.text, option.label, function () {
        replaceExample(function () {
          settings[name] = option.value;
          updateSettings();
          startGenerated();
          if (!inPanel) return;
          openLevel(); // several settings can be changed one after another
          button.focus();
        }, inPanel);
      });
      choices.push({ button: button, name: name, value: option.value });
    });
  }

  function updateSettings() {
    var twoNumbers = settings.op === '*' || settings.op === ':';
    var limit = L.digitLimit(settings.op, 0);
    settings.digits = Math.min(settings.digits, limit);
    choices.forEach(function (choice) {
      choice.button.hidden = choice.name === 'digits' && choice.value > limit;
      choice.button.setAttribute('aria-pressed', String(settings[choice.name] === choice.value));
    });
    $('digits-label').textContent = twoNumbers ? T.digitsFirst : T.digits;
    $('choice-second').hidden = !twoNumbers;
    $('choice-regroup').hidden = twoNumbers;
    $('choice-remainder').hidden = settings.op !== ':' || settings.decimals > 0;
    $('decimals-label').textContent = settings.op === ':' ? T.decimalsQuotient : T.decimals;
    $('choice-secondDecimal').hidden = !twoNumbers || !settings.decimals;
  }

  function openLevel() {
    $('level').hidden = false;
    $('open-level').setAttribute('aria-expanded', 'true');
  }

  function closeLevel() {
    var hadFocus = !$('level').hidden && document.activeElement &&
      document.activeElement.closest('#level, #open-level');
    $('level').hidden = true;
    $('open-level').setAttribute('aria-expanded', 'false');
    // Otherwise Enter would press the button again instead of checking the answer.
    if (hadFocus) focusView();
  }

  function buildSettings() {
    function numbers(from, to) {
      var options = [];
      for (var n = from; n <= to; n++) options.push({ value: n, text: String(n) });
      return options;
    }
    var withOrWithout = [{ value: false, text: T.without }, { value: true, text: T.with }];
    buildChoice('choice-op', 'op', Object.keys(COLUMN_SIGNS).map(function (op) {
      return { value: op, text: COLUMN_SIGNS[op], label: T.operations[op] };
    }), false);
    buildChoice('choice-digits', 'digits', numbers(2, 10), true);
    buildChoice('choice-second', 'second', numbers(1, 4), true);
    buildChoice('choice-decimals', 'decimals', [{ value: 0, text: T.without }].concat(numbers(1, 3)), true);
    buildChoice('choice-secondDecimal', 'secondDecimal',
      [{ value: false, text: T.wholeNumber }, { value: true, text: T.decimalNumber }], true);
    buildChoice('choice-regroup', 'regroup', withOrWithout, true);
    buildChoice('choice-remainder', 'remainder', withOrWithout, true);
    updateSettings();

    onTap('new', function () { replaceExample(startGenerated); });
    onTap('open-own', function () { if (view === 'own') show('paper'); else openOwn(); });
    onTap('open-sheet', function () { show(view === 'sheet' ? 'paper' : 'sheet'); });
    onTap('open-table', toggleTable);
    onTap('open-level', function () { closeConfirm(); if ($('level').hidden) openLevel(); else closeLevel(); });
    onTap('smaller', function () { changeScale(-1); focusView(); });
    onTap('bigger', function () { changeScale(1); focusView(); });
    updateScaleButtons();
    function closeOutside(event) {
      if (!event.target.closest('#level, #open-level, #confirm')) closeLevel();
    }
    // pointerdown too: iOS Safari sends no click for blank areas.
    document.addEventListener('click', closeOutside);
    document.addEventListener('pointerdown', closeOutside);
  }

  function translatePage() {
    document.documentElement.lang = LANG;
    document.title = 'Stacky Math — ' + T.tagline;
    document.querySelectorAll('[data-t]').forEach(function (el) { el.textContent = T[el.dataset.t]; });
    document.querySelectorAll('[data-t-label]').forEach(function (el) {
      el.setAttribute('aria-label', T[el.dataset.tLabel]);
    });
  }

  translatePage();
  buildPad();
  buildOwn();
  buildSheet();
  buildSettings();
  buildPrint();
  // After a reload the child finds everything as it was.
  saveExample(); // a new example, if there was none
  status = checkStatus();
  view = screen.backTo; // for the multiplication table
  show(screen.view);

  // Rotation, window resize, browser zoom: same view and same digits, new paper. Scrollbars do
  // not change the outer size, so drawing cannot trigger itself again.
  var drawnSize = '';
  new ResizeObserver(function () {
    var size = $('work').offsetWidth + 'x' + $('work').offsetHeight;
    if (size === drawnSize || !$('work').offsetWidth) return; // no size while printing
    drawnSize = size;
    if (view !== 'own') drawView();
  }).observe($('work'));
})();
