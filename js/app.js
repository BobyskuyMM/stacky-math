// DOM layer: three views in the work area (the example, the own-example form, the multiplication
// table), the settings and the digit pad. Maps keys and taps to StackyLogic calls.
(function () {
  'use strict';

  var L = StackyLogic;
  var P = StackyPaper;
  var LANG = 'uk';
  var T = StackyStrings[LANG];
  var $ = function (id) { return document.getElementById(id); };

  var SCALES = [0.5, 0.6, 0.7, 0.85, 1, 1.2, 1.4, 1.7, 2];
  var SCALE_KEY = 'stacky-math.scale';
  var COLUMN_SIGNS = { '+': '+', '-': '\u2212', '*': '\u00d7', ':': ':' };
  var LINE_SIGNS = { '+': '+', '-': '\u2212', '*': '\u00b7', ':': ':' };

  var settings = { op: '+', digits: 2, second: 1, regroup: true, remainder: false };
  var scale = loadScale();
  var view = 'paper';   // 'paper' | 'own' | 'table'
  var backTo = 'paper'; // view to return to from the table
  var session;
  var status = '';
  var squares = {};     // "x,y" -> element of the example
  var own = { op: '+', texts: ['', ''], field: 0 };
  var table = { row: 0, col: 0, squares: {} }; // 0, 0 = nothing chosen; 0 in one = whole line

  function fill(text, values) {
    return text.replace(/\{(\w+)\}/g, function (_, name) { return values[name]; });
  }

  function equation(problem, solved) {
    var text = problem.a + ' ' + LINE_SIGNS[problem.op] + ' ' + problem.b;
    if (!solved) return text;
    text += ' = ' + problem.answer;
    return problem.remainder
      ? fill(T.withRemainder, { equation: text, remainder: problem.remainder }) : text;
  }

  // ---- Views ----

  function show(name) {
    if (name === 'table' && view !== 'table') backTo = view;
    view = name;
    ['paper', 'own', 'table'].forEach(function (id) { $(id).hidden = id !== name; });
    $('open-own').setAttribute('aria-pressed', String(name === 'own'));
    $('open-table').setAttribute('aria-pressed', String(name === 'table'));
    closeLevel();
    drawView();
    focusView();
  }

  function focusView() {
    $({ paper: 'grid', own: 'own', table: 'table-grid' }[view]).focus({ preventScroll: true });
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
    } else {
      renderOwn('');
    }
  }

  function setMessage(hint, newStatus) {
    $('hint').textContent = newStatus ? '' : hint;
    $('status').textContent = newStatus || '';
    $('status').classList.toggle('good', view === 'paper' && session.solved);
  }

  function setPad(mainLabel, digitsOn, dotOn) {
    $('check').textContent = mainLabel;
    $('dot').hidden = !dotOn;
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
        if (session.solved) return;
        L.select(session, key);
        render();
      });
    });
  }

  function hint() {
    var problem = session.problem;
    var cell = problem.cells[session.active];
    var done = session.values[session.active] && problem.steps.every(function (key) {
      return session.values[key] || problem.cells[key].optional;
    });
    return done ? T.hintDone : fill(T.hints[cell.kind], { place: T.places[cell.place] });
  }

  function cellLabel(cell, shown, wrong) {
    var inColumns = session.problem.op !== ':';
    return (inColumns ? [T.places[cell.place]] : [])
      .concat(T.cellKinds[cell.kind], shown || T.cellEmpty, wrong ? T.cellWrong : []).join(', ');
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
      square.classList.toggle('faded', session.solved && cell.optional && value === '0');
      square.setAttribute('aria-label', cellLabel(cell, shown, wrong));
    });
    $('grid').classList.toggle('solved', session.solved);
    $('grid').setAttribute('aria-activedescendant', 'cell-' + session.active);
    setMessage(hint(), status);
    setPad(session.solved ? T.next : T.check, true, problem.op === '-');
    P.reveal($('paper'), squares[active.x + ',' + active.y]);
  }

  function start(problem) {
    session = L.createSession(problem);
    status = '';
    show('paper');
  }

  function startGenerated() {
    var previous = session && equation(session.problem);
    var problem;
    do { problem = L.generateProblem(settings); } while (equation(problem) === previous);
    start(problem);
  }

  function typeInput(input) {
    if (session.solved) return;
    var accepted = L.type(session, input);
    var inBorrowCell = session.problem.cells[session.active].kind === 'borrow';
    render(!accepted && inBorrowCell ? T.borrowOnlyDot : '');
  }

  function eraseWith(erase) {
    if (session.solved) return;
    erase(session);
    render();
  }

  function checkOrNext() {
    if (session.solved) return startGenerated();
    var result = L.check(session);
    if (result.solved) render(fill(T.solved, { equation: equation(session.problem, true) }));
    else if (result.wrong.length) render(result.wrong.length === 1 ? T.wrongOne : T.wrongMany);
    else render(T.missing);
  }

  // ---- Own example ----
  // The numbers are not inputs on purpose: a tap must not open the system on-screen keyboard.

  function openOwn() {
    own = { op: session.problem.op, texts: ['', ''], field: 0 };
    show('own');
  }

  function renderOwn(error) {
    ['own-a', 'own-b'].forEach(function (id, i) {
      var selected = own.field === i;
      $(id).textContent = own.texts[i];
      $(id).classList.toggle('active', selected);
      $(id).setAttribute('aria-pressed', String(selected));
      $(id).setAttribute('aria-label', (i ? T.ownSecond : T.ownFirst) + ': ' + (own.texts[i] || T.cellEmpty));
    });
    $('own-op').querySelectorAll('button').forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.op === own.op));
    });
    setMessage(T.ownHint, error);
    setPad(T.show, true, false);
  }

  function typeOwn(digit) {
    var text = (own.texts[own.field] + digit).replace(/^0+(?=\d)/, '');
    if (text.length > L.MAX_DIGITS) return renderOwn(T.ownErrors.tooLong);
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
    var result = L.ownProblem(own.op, own.texts[0], own.texts[1]);
    if (result.error) return renderOwn(T.ownErrors[result.error]);
    settings.op = own.op; // "Next" continues with the same operation
    updateSettings();
    start(result.problem);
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
    setPad(T.close, false, false);
    if (row || col) {
      $('table-grid').setAttribute('aria-activedescendant', 'table-' + row + '-' + col);
      P.reveal($('table'), table.squares[col + ',' + row]);
    }
  }

  // ---- Size ----

  function loadScale() {
    try {
      var saved = Number(localStorage.getItem(SCALE_KEY));
      return SCALES.includes(saved) ? saved : 1;
    } catch (error) { // storage can be switched off
      return 1;
    }
  }

  function changeScale(step) {
    var next = SCALES[SCALES.indexOf(scale) + step];
    if (!next) return;
    scale = next;
    try { localStorage.setItem(SCALE_KEY, String(scale)); } catch (error) { /* works until reload */ }
    updateScaleButtons();
    if (view !== 'own') drawView();
  }

  function updateScaleButtons() {
    $('smaller').disabled = scale === SCALES[0];
    $('bigger').disabled = scale === SCALES[SCALES.length - 1];
  }

  // ---- Keyboard ----

  var ARROWS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
  // The dot key gives different characters depending on the layout and numpad.
  var DOT_KEYS = ['.', ',', '/', '\u044e', '\u042e'];
  // What people type for the operations; the last two of '*' are the Cyrillic letter.
  var OP_KEYS = {
    '+': '+', '=': '+', '-': '-', '\u2212': '-',
    '*': '*', '\u00d7': '*', 'x': '*', 'X': '*', '\u0445': '*', '\u0425': '*',
    ':': ':', '/': ':', '\u00f7': ':'
  };

  // Each view has its own actions; keys without an action are left to the browser.
  var ACTIONS = {
    paper: {
      digit: typeInput,
      arrow: function (direction) {
        if (session.solved) return;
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
    }
  };

  function act(name, argument) {
    if (name !== 'escape') closeLevel();
    ACTIONS[view][name](argument);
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
    if (view === 'own' && OP_KEYS[key]) return function () { chooseOwnOp(OP_KEYS[key]); };
    if (view === 'paper' && DOT_KEYS.includes(key)) return function () { act('digit', '.'); };
    if (OP_KEYS[key] === '+') return function () { changeScale(1); };
    if (OP_KEYS[key] === '-') return function () { changeScale(-1); };
    if (key === ' ') return function () {}; // only stops the page from scrolling
    return null;
  }

  document.addEventListener('keydown', function (event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    if (ARROWS[event.key]) {
      event.preventDefault();
      act('arrow', ARROWS[event.key]);
      return;
    }
    // Enter and Space keep their normal meaning on a focused button.
    if ((event.key === 'Enter' || event.key === ' ') && event.target.closest('button')) return;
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
      $('pad').insertBefore(button, $('dot'));
    });
    onTap('dot', function () { act('digit', '.'); });
    onTap('erase', function () { act('backspace'); });
    onTap('check', function () { act('main'); });
    keepFocus('pad');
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
    onTap('own-back', function () { show('paper'); });
    keepFocus('own');
  }

  var choices = [];

  // A row of buttons for one setting; `choose` runs after the setting has changed.
  function buildChoice(id, name, options, choose) {
    options.forEach(function (option) {
      var button = addButton($(id), option.text, option.label, function () {
        settings[name] = option.value;
        updateSettings();
        choose();
      });
      choices.push({ button: button, name: name, value: option.value });
    });
  }

  function updateSettings() {
    var twoNumbers = settings.op === '*' || settings.op === ':';
    choices.forEach(function (choice) {
      choice.button.setAttribute('aria-pressed', String(settings[choice.name] === choice.value));
    });
    $('digits-label').textContent = twoNumbers ? T.digitsFirst : T.digits;
    $('choice-second').hidden = !twoNumbers;
    $('choice-regroup').hidden = twoNumbers;
    $('choice-remainder').hidden = settings.op !== ':';
  }

  // Shows a new example but leaves the panel open, so that several settings can be changed.
  function startFromPanel() {
    var button = document.activeElement;
    startGenerated();
    openLevel();
    button.focus();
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
    }), startGenerated);
    buildChoice('choice-digits', 'digits', numbers(2, 5), startFromPanel);
    buildChoice('choice-second', 'second', numbers(1, 3), startFromPanel);
    buildChoice('choice-regroup', 'regroup', withOrWithout, startFromPanel);
    buildChoice('choice-remainder', 'remainder', withOrWithout, startFromPanel);
    updateSettings();

    onTap('new', startGenerated);
    onTap('open-own', function () { if (view === 'own') show('paper'); else openOwn(); });
    onTap('open-table', toggleTable);
    onTap('open-level', function () { if ($('level').hidden) openLevel(); else closeLevel(); });
    onTap('smaller', function () { changeScale(-1); focusView(); });
    onTap('bigger', function () { changeScale(1); focusView(); });
    updateScaleButtons();
    function closeOutside(event) {
      if (!event.target.closest('#level, #open-level')) closeLevel();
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
  buildSettings();
  startGenerated();

  // Rotation, window resize, browser zoom: same view and same digits, new paper. Scrollbars do
  // not change the outer size, so drawing cannot trigger itself again.
  var drawnSize = '';
  new ResizeObserver(function () {
    var size = $('work').offsetWidth + 'x' + $('work').offsetHeight;
    if (size === drawnSize) return;
    drawnSize = size;
    if (view !== 'own') drawView();
  }).observe($('work'));
})();
