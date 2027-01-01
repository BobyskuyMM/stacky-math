// DOM layer: three views on the page (the example, the own-example form, the blank sheets), the
// multiplication table over them, the list of steps, the small windows and the pads. Maps keys and taps to StackyLogic and
// StackySheet calls. Also saves and restores both, and fills the printed page.
(function () {
  'use strict';

  var L = StackyLogic;
  var S = StackySheet;
  var P = StackyPaper;
  var K = StackyKeys;
  var LANG = 'uk';
  var T = StackyStrings[LANG];
  var $ = function (id) { return document.getElementById(id); };

  var SCALES = [0.5, 0.6, 0.7, 0.85, 1, 1.2, 1.4, 1.7, 2];
  var SCALE_KEY = 'stacky-math.scale';
  var VIEW_KEY = 'stacky-math.view';
  var STEPS_KEY = 'stacky-math.steps'; // '1' or '0' once the pupil has opened or closed the list
  var SHORTCUTS_KEY = 'stacky-math.shortcuts'; // '0' once the one-key shortcuts are switched off
  var EXAMPLE_KEY = 'stacky-math.example'; // the example with the entered digits, level settings
  var BOOK_KEY = 'stacky-math.book';
  var PAGE_KEY = 'stacky-math.page.'; // + page number
  var COLUMN_SIGNS = { '+': '+', '-': '\u2212', '*': '\u00d7', ':': ':' };
  var LINE_SIGNS = { '+': '+', '-': '\u2212', '*': '\u00b7', ':': ':' };

  // Widths in the page; the same numbers are in style.css.
  var MARGIN = 168;     // the margin with the hint
  var STEPS_WIDTH = 236; // the list of steps beside the example

  var scale = loadScale();
  var view = 'paper';   // 'paper' | 'own' | 'table' | 'sheet'
  var backTo = 'paper'; // view under the table
  var stepsChoice = ''; // the same as in STEPS_KEY, if the storage is switched off
  var shortcuts = load(SHORTCUTS_KEY) !== '0';
  var panel = '';       // open small window: 'menu', 'level', 'keys', 'guide', 'about', 'notice' or ''
  var returnTo = null;  // where the focus goes after the small window; null = to the work
  var tableReturnTo = null; // the same for the table
  var confirmReturnTo = null; // the same for the question, if the answer is no
  var said = '';        // what the screen reader was last told
  var sayTimer = 0;
  var newExample = '';  // the example to read out with the next message
  var stepsPlace = 'side'; // where the list of steps opens: 'side', 'below' or 'cover' the paper
  var stepsCover = false;  // is it open in place 'cover'? There it is closed by the next key
  var knownExample = load(EXAMPLE_KEY); // what the storage is known to hold
  var restored = L.parse(knownExample);
  var settings = restored.settings;
  var session = restored.session || L.createSession(L.generateProblem(settings));
  var status = '';
  var statusTitle = '';
  var squares = {};     // "x,y" -> element of the example
  var screen = L.parseScreen(load(VIEW_KEY)); // what was open before the reload
  var own = screen.own;
  var table = { row: 0, col: 0, squares: {} }; // 0, 0 = nothing chosen; 0 in one = whole line

  var book = S.parseBook(load(BOOK_KEY), loadPage, storedPages());
  var sheetSquares = {}; // "x,y" -> element of the blank sheet
  var sheetDrawn = {};   // "x,y" -> cell as it is on the screen
  var sheetCheck = null; // { cells, marks: { "x,y": classes }, text }: shown until the cells change
  var sheetMarks = {};   // marks as they are on the screen
  var drawnSize = '';    // of the work area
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

  // Ukrainian: 1, 21 аркуш; 2, 24 аркуші; 5, 12, 30 аркушів.
  function wordForm(number) {
    var ones = number % 10;
    if (number % 100 > 10 && number % 100 < 20) return 2;
    return ones === 1 ? 0 : ones > 1 && ones < 5 ? 1 : 2;
  }

  // {name} is replaced by the value, {name:one|few|many} by the form of a word for that number.
  function fill(text, values) {
    return text.replace(/\{(\w+)(?::([^}]*))?\}/g, function (_, name, forms) {
      var value = values[name];
      return forms ? forms.split('|')[wordForm(value)] : value;
    });
  }

  function icon(name) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'use')).setAttribute('href', '#i-' + name);
    return svg;
  }

  function addElement(parent, tag, className, text) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    parent.appendChild(element);
    return element;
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

  // The view on the page; the table is over it.
  function pageView() { return view === 'table' ? backTo : view; }

  function show(name) {
    if (name === 'table' && view !== 'table') backTo = view;
    view = name;
    var page = pageView();
    ['paper', 'own', 'sheet'].forEach(function (id) {
      $(id).hidden = id !== page;
      $(id + '-head').hidden = id !== page;
    });
    $('table').hidden = name !== 'table';
    $('pad').hidden = page === 'sheet';
    $('sheet-pad').hidden = page !== 'sheet';
    $('choice-op').hidden = page === 'sheet';
    $('tabs').hidden = page !== 'sheet';
    $('foot').hidden = page !== 'paper';
    $('label').hidden = page === 'sheet';
    $('menu-steps').hidden = page !== 'paper';
    $('open-paper').setAttribute('aria-pressed', String(name === 'paper' || name === 'own'));
    $('open-sheet').setAttribute('aria-pressed', String(name === 'sheet'));
    $('open-table').setAttribute('aria-pressed', String(name === 'table'));
    saveScreen();
    stepsCover = false;
    closePanel();
    updateScrim();
    closeConfirm();
    drawView();
    focusView();
  }

  function workSize() { return $('work').offsetWidth + 'x' + $('work').offsetHeight; }

  function saveScreen() { save(VIEW_KEY, JSON.stringify({ view: view, backTo: backTo, own: own })); }

  // The element that has the focus while the pupil writes.
  function workArea() { return $({ paper: 'grid', own: 'own', table: 'table-grid', sheet: 'sheet-grid' }[view]); }

  function focusView() { workArea().focus({ preventScroll: true }); }

  // The element to come back to after a window. Only if it was reached with the keyboard: after a tap
  // the focus goes to the work, or Enter would press the button again instead of checking the answer.
  function focusedByKeyboard() {
    var element = document.activeElement;
    return element && element !== document.body && element.matches(':focus-visible') ? element : null;
  }

  function focusBack(element) {
    if (element && element.isConnected && !element.disabled && element.getClientRects().length) element.focus();
    else focusView();
  }

  function toggleTable() {
    if (view !== 'table') {
      tableReturnTo = focusedByKeyboard();
      return show('table');
    }
    show(backTo);
    focusBack(tableReturnTo);
  }

  // Draws the current view for the current size of the work area. Entered digits are not touched.
  function drawView() {
    var page = pageView();
    if (page === 'paper') {
      drawPaper();
      render(status, statusTitle);
    } else {
      $('steps').hidden = true;
      $('page').className = '';
      if (page === 'sheet') {
        drawSheet();
        renderTabs();
        renderSheet();
      } else {
        renderOwn('');
      }
    }
    if (view === 'table') {
      drawTable();
      renderTable();
    }
    drawnSize = workSize();
  }

  // container: the element with the .hint and .status of a view.
  function setMessage(container, hint, newStatus) {
    $(container).querySelector('.hint').textContent = newStatus ? '' : hint;
    $(container).querySelector('.status').textContent = newStatus || '';
  }

  // Signs between numbers in words: many screen readers skip them.
  function spoken(text) {
    return text.replace(/ ([+\u2212\u00b7:=]) /g, function (_, sign) {
      return ' ' + T.symbols[sign === '\u00b7' ? '\u00d7' : sign] + ' ';
    });
  }

  // Tells a screen reader the hint or the message. Both have several places on the page, some of them
  // hidden by the list of steps or on a small screen, so they are read from one element of their own.
  // The same text is not repeated, unless `said` was cleared because the pupil asked again.
  function say(text) {
    text = spoken(text);
    if (text === said) return;
    said = text;
    $('announce').textContent = '';
    clearTimeout(sayTimer);
    // A pause, or a message with the same words would not count as new.
    sayTimer = setTimeout(function () { $('announce').textContent = text; }, 80);
  }

  // extras: which of the keys "," and the borrow dot can be used now.
  function setPad(mainLabel, mainIcon, extras) {
    $('check').querySelector('span').textContent = mainLabel;
    $('check').querySelector('use').setAttribute('href', '#i-' + mainIcon);
    $('dot').disabled = !extras.includes('dot');
    $('comma').disabled = !extras.includes('comma');
    $('zero').textContent = extras.includes('ten') ? '10' : '0';
  }

  // ---- Small windows: the menu, the level, the list of keys, messages ----

  function openPanel(name) {
    closeConfirm();
    var from = panel ? returnTo : focusedByKeyboard(); // from the menu: back to the button of the menu
    closePanel();
    returnTo = from;
    panel = name;
    $(name).hidden = false;
    $('open-menu').setAttribute('aria-expanded', String(name === 'menu'));
    updateScrim();
    $(name).querySelector('button:not([hidden])').focus();
  }

  function closePanel() {
    if (!panel) return;
    $(panel).hidden = true;
    panel = '';
    $('open-menu').setAttribute('aria-expanded', 'false');
    updateScrim();
    focusBack(returnTo);
    returnTo = null;
  }

  function updateScrim() {
    var covered = Boolean(panel) || view === 'table';
    $('scrim').hidden = !covered;
    $('scrim').classList.toggle('clear', panel === 'menu');
    document.querySelector('header').inert = covered;
    document.querySelector('main').inert = covered;
  }

  // The open window that keeps Tab inside.
  function openWindow() {
    return !$('confirm').hidden ? $('confirm') : panel ? $(panel) : view === 'table' ? $('table') : null;
  }

  function moveInWindow(event) {
    var stops = Array.from(openWindow().querySelectorAll('button, a[href], summary, [tabindex="0"]'))
      .filter(function (element) { return !element.disabled && element.getClientRects().length; });
    event.preventDefault();
    stops[K.nextStop(stops.length, stops.indexOf(document.activeElement), event.shiftKey)].focus();
  }

  function updateShortcuts() {
    $('menu-shortcuts').setAttribute('aria-checked', String(shortcuts));
    $('menu-shortcuts').querySelector('b').textContent = shortcuts ? T.switchedOn : T.switchedOff;
    [['open-table', 'T'], ['open-steps', 'K'], ['sheet-small', 'M'], ['sheet-check', 'P']].forEach(function (item) {
      if (shortcuts) $(item[0]).setAttribute('aria-keyshortcuts', item[1]);
      else $(item[0]).removeAttribute('aria-keyshortcuts');
    });
  }

  function buildPanels() {
    onTap('menu-shortcuts', function () {
      shortcuts = !shortcuts;
      save(SHORTCUTS_KEY, shortcuts ? '1' : '0');
      updateShortcuts();
    });
    updateShortcuts();
    function addKeys(id, rows) {
      rows.forEach(function (row) {
        addElement(addElement($(id), 'dt', ''), 'kbd', '', row[0]);
        addElement($(id), 'dd', '', row[1]);
      });
    }
    addKeys('keys-example', T.keysExample);
    addKeys('keys-sheet', T.keysSheet);
    function addSections(id, sections, folded) {
      sections.forEach(function (section, i) {
        var part = addElement($(id), folded ? 'details' : 'section', '');
        if (folded) part.open = i === 0;
        addElement(part, folded ? 'summary' : 'h3', '', section[0]);
        section[1].forEach(function (text) { addElement(part, 'p', '', text); });
      });
    }
    addSections('guide-text', T.guideSections, true);
    addSections('about-text', T.aboutSections, false);
    onTap('menu-guide', function () { openPanel('guide'); });
    onTap('menu-about', function () { openPanel('about'); });
    onTap('open-menu', function () { openPanel('menu'); });
    onTap('open-level', function () { openPanel('level'); });
    onTap('menu-level', function () { openPanel('level'); });
    onTap('menu-keys', function () { openPanel('keys'); });
    onTap('menu-steps', function () { closePanel(); toggleSteps(); });
    onTap('menu-print', printWork);
    onTap('scrim', function () { if (panel) closePanel(); else toggleTable(); });
    onTap('close-table', toggleTable);
    document.querySelectorAll('.pop .close').forEach(function (button) {
      button.addEventListener('click', closePanel);
    });
  }

  // ---- The example ----

  // Decides where the hint and the list of steps go and how wide the place for the example is. An
  // example that fits beside the list stands there from the start, so opening the list moves nothing.
  function layOutPage(minSquare) {
    var pageWidth = $('page').offsetWidth;
    var width = session.problem.cols * minSquare * scale;
    var landscape = window.matchMedia('(min-width: 640px) and (orientation: landscape)').matches;
    stepsPlace = pageWidth < 560 ? 'cover' : landscape ? 'side' : window.innerHeight < 860 ? 'cover' : 'below';
    var side = stepsPlace === 'side';
    var squeezed = side && width > pageWidth - STEPS_WIDTH && isStepsOpen();
    var margin = pageWidth >= 560 && width <= pageWidth - MARGIN && !squeezed;
    $('page').className = 'steps-' + stepsPlace + (margin ? ' margin' : ' strip') +
      (isStepsOpen() ? ' steps-open' : '') + (squeezed ? ' squeezed' : '');
    $('steps').hidden = !isStepsOpen();
    if (squeezed || (side && width <= pageWidth - STEPS_WIDTH)) return pageWidth - STEPS_WIDTH;
    return margin ? pageWidth - MARGIN : pageWidth;
  }

  function drawPaper() {
    var problem = session.problem;
    var minSquare = $('page').offsetWidth < 500 ? 40 : 56; // comfortable for a finger on a tablet
    $('paper-title').textContent = T.operations[problem.op];
    $('paper-equation').textContent = equation(problem);
    $('page').style.setProperty('--head', $('paper-head').offsetHeight + 'px');
    var width = layOutPage(minSquare);
    squares = P.draw($('paper'), {
      rows: problem.rows, cols: problem.cols, scale: scale, minAuto: minSquare, maxAuto: 96,
      width: width, spareCols: stepsPlace === 'side' ? 3 : 1, middle: stepsPlace !== 'side',
      above: problem.moved ? 0 : 1, below: problem.moved ? 1 : 0 // for the name of the place
    });
    $('grid').setAttribute('aria-label', spoken(fill(T.gridLabel, { equation: equation(problem) })));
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
    statusTitle = checkTitle();
    closeConfirm(); // the question may be about the example that was here
    updateSettings();
    if (pageView() === 'paper') drawView();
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
    return T.hints[cell.kind];
  }

  function placeName(place) { return place < 0 ? T.decimalPlaces[-place - 1] : T.places[place]; }

  // In multiplication and division several rows have cells of the same kind and place.
  function cellLabel(cell, shown, comma, wrong) {
    var op = session.problem.op;
    return [placeName(cell.place)].concat(T.cellKinds[cell.kind],
      op === '*' || op === ':' ? fill(T.cellRow, { row: cell.y + 1 }) : [],
      shown.replace(S.DOT, T.cellDot + ' ').trim() || T.cellEmpty, comma ? T.cellComma : [],
      wrong ? T.cellWrong : []).join(', ');
  }

  // A borrow mark as it looks: the dot, a number or both.
  function shownMark(value) { return value === '1' ? S.DOT : value.replace('.', S.DOT); }

  // title: a word or two above the status; without it the number of the step stands there.
  function render(newStatus, title) {
    status = newStatus || '';
    statusTitle = (status && title) || '';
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
      var shown = cell.kind === 'borrow' ? shownMark(value) : value;
      var wrong = Boolean(session.wrong[key]);
      P.setText(square, shown);
      square.classList.toggle('number-mark', cell.kind === 'borrow' && /\d/.test(shown));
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
    var progress = L.progress(session);
    var shownStatus = status || (lost ? T.notSaved : '');
    setMessage('message', hint(), shownStatus);
    say((newExample ? newExample + '. ' : '') + (statusTitle ? statusTitle.replace(/[^!]$/, '$&.') + ' ' : '') +
      (shownStatus || hint()));
    newExample = '';
    $('step-number').textContent = statusTitle ||
      fill(T.step, { number: Math.min(progress.now + 1, progress.stages.length), count: progress.stages.length });
    $('message').classList.toggle('good', session.solved);
    renderSteps(progress, statusTitle, shownStatus || hint());
    setPad(session.solved ? T.next : T.check, session.solved ? 'right' : 'check',
      [problem.op === '-' ? 'dot' : problem.comma ? 'comma' : '', active.kind === 'borrow' && !session.solved ? 'ten' : '']);
    P.reveal($('paper'), squares[active.x + ',' + active.y]);
    placeNotes();
  }

  // ---- The name of the place, the hint in the margin, the list of steps ----

  // Puts the name of the place at the active column and the hint beside the active row. They stand
  // over the paper, so this is repeated when the paper scrolls.
  function placeNotes() {
    var problem = session.problem;
    var active = problem.cells[session.active];
    var work = $('work').getBoundingClientRect();
    var box = squares[active.x + ',' + active.y].getBoundingClientRect();
    var tag = $('place');
    tag.hidden = session.solved;
    tag.textContent = placeName(active.place);
    // With moved commas the row on top is another example, so the name stands under the column.
    var flipped = Boolean(problem.moved);
    var inQuotient = active.kind === 'quotient';
    var edgeRow = flipped ? (inQuotient ? active.y : problem.rows - 1) : 0;
    var edge = squares[active.x + ',' + edgeRow].getBoundingClientRect();
    var center = box.left + box.width / 2 - work.left;
    var least = flipped && inQuotient ? squares[problem.bar.x + 1 + ',' + edgeRow].getBoundingClientRect().left - work.left + 3 : 4;
    var left = Math.max(least, Math.min(center - tag.offsetWidth / 2, $('paper').offsetWidth - tag.offsetWidth - 4));
    var top = flipped ? Math.min(edge.bottom - work.top + 9, work.height - tag.offsetHeight - 4)
      : Math.max(edge.top - work.top - tag.offsetHeight - 9, 4);
    // On a phone it would cover most of a row when the row it belongs to has scrolled away.
    if (!flipped && box.height < 56 && edge.bottom < work.top + tag.offsetHeight) tag.hidden = true;
    tag.classList.toggle('flipped', flipped);
    tag.style.left = left + 'px';
    tag.style.top = top + 'px';
    tag.style.setProperty('--arrow', center - left + 'px');

    var margin = $('page').classList.contains('margin');
    $('margin-line').style.top = $('work').offsetTop + 'px';
    $('margin-line').style.height = work.height + 'px';
    var note = $('message');
    var lead = $('lead');
    note.style.top = '';
    lead.hidden = !margin || session.solved || !$('steps').hidden && stepsPlace === 'side';
    if (!margin) return;
    var page = $('page').getBoundingClientRect();
    var middle = Math.max(work.top + 70, Math.min(box.top + box.height / 2, work.bottom - 20));
    note.style.top = Math.max(work.top + 60, Math.min(middle - 18, work.bottom - note.offsetHeight - 8)) - page.top + 'px';
    var end = active.x; // the last square in this row that is not empty
    problem.givens.concat(Object.values(problem.cells)).forEach(function (item) {
      if (item.y === active.y) end = Math.max(end, item.x);
    });
    var from = squares[end + ',' + active.y].getBoundingClientRect().right + 8;
    var to = page.right - MARGIN;
    lead.hidden = lead.hidden || to - from < 12;
    lead.style.left = from - page.left + 'px';
    lead.style.width = to - from + 'px';
    lead.style.top = middle - page.top + 'px';
  }

  function stageName(stage) {
    return stage.kind === 'column' || stage.kind === 'divide' ? placeName(stage.place)
      : fill(T.stages[stage.kind], { digit: stage.digit });
  }

  function renderSteps(progress, title, text) {
    var list = $('step-list');
    var open = isStepsOpen();
    var current = Math.min(progress.now, progress.stages.length - 1);
    $('open-steps').setAttribute('aria-expanded', String(open));
    $('open-steps').setAttribute('aria-label', open ? T.stepsClose : T.stepsOpen);
    $('menu-steps').querySelector('span').textContent = open ? T.stepsClose : T.stepsOpen;
    list.textContent = '';
    progress.stages.forEach(function (stage, i) {
      var item = addElement(list, 'li', stage.state + (i === current ? ' current' : ''));
      var mark = addElement(item, 'em', '', stage.state === 'again' ? '?' : stage.state === 'done' ? '' : String(i + 1));
      if (stage.state === 'done') mark.appendChild(icon('check'));
      var body = addElement(item, 'div', '');
      addElement(body, 'b', '', (i === current && stepsPlace !== 'below' && title) || stageName(stage));
      addElement(body, 'span', 'unseen', ', ' + T.stepStates[stage.state] + '. ');
      if (i === current) {
        item.setAttribute('aria-current', 'step');
        addElement(body, 'p', '', text);
      } else if (stage.calculation) {
        addElement(body, 'small', '', fill(T.calculations[stage.calculation.form], stage.calculation));
      }
    });
    if (!open) return;
    var item = list.children[current];
    var itemTop = item.offsetTop - list.offsetTop;
    if (itemTop < list.scrollTop + 54) list.scrollTop = itemTop - 54;
    list.scrollTop = Math.max(list.scrollTop, itemTop + item.offsetHeight - list.clientHeight + 8);
  }

  function isStepsOpen() {
    if (stepsPlace === 'cover') return stepsCover;
    var saved = load(STEPS_KEY) || stepsChoice;
    return saved ? saved === '1' : stepsPlace === 'below'; // upright there is free room for it
  }

  function toggleSteps() {
    if (pageView() !== 'paper') return;
    closeConfirm();
    if (stepsPlace === 'cover') {
      stepsCover = !stepsCover;
    } else {
      stepsChoice = isStepsOpen() ? '0' : '1';
      save(STEPS_KEY, stepsChoice);
    }
    drawView();
    focusView();
  }

  // On a small screen the list covers the paper: the next key goes back to writing.
  function uncoverPaper() {
    if (!stepsCover) return;
    stepsCover = false;
    $('steps').hidden = true;
    $('page').classList.remove('steps-open');
  }

  // Some commas belong to a zero that the pupil may add.
  function isPrinted(comma) { return !comma.with || Boolean(session.values[comma.with]); }

  // Runs the action that puts another example in place of this one. Asks first if something has
  // been written and not solved yet. fromPanel: the level window was under the finger.
  function replaceExample(action, fromPanel) {
    closeConfirm();
    if (tookOver()) return;
    if (!L.hasWork(session)) return action();
    closePanel();
    ask(fill(T.confirmReplace, { equation: equation(session.problem) }), action, fromPanel);
  }

  function start(problem) {
    session = L.createSession(problem);
    newExample = fill(T.gridLabel, { equation: equation(problem) });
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
    if (!accepted) said = '';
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
    said = '';
    if (checkStatus()) render(checkStatus(), checkTitle());
    else render(result.comma === 'missing' ? T.missingComma : T.missing, T.titleMissing);
  }

  function checkTitle() { return session.solved ? T.titleSolved : checkStatus() ? T.titleWrong : ''; }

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
    setMessage('own', T.ownHint, error);
    if (error) said = '';
    say(error || (own.field ? T.ownSecond : T.ownFirst) + ': ' + (own.texts[own.field] || T.cellEmpty) +
      (own.field ? '. ' + T.operations[own.op] : ''));
    setPad(T.show, 'check', ['comma']);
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
    table.squares = P.draw($('table-paper'), { rows: 11, cols: 11, scale: scale, minAuto: 28, maxAuto: 58, exact: true });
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
    setMessage('table', text, '');
    if (row || col) {
      $('table-grid').setAttribute('aria-activedescendant', 'table-' + row + '-' + col);
      P.reveal($('table-paper'), table.squares[col + ',' + row]);
    }
  }

  // ---- Blank sheets ----

  function drawSheet() {
    var scroller = $('sheet');
    sheetSquares = P.draw(scroller, {
      rows: S.ROWS, cols: S.COLS, scale: scale, fill: true,
      minAuto: scroller.offsetWidth < 500 ? 44 : 56, maxAuto: 56
    });
    Object.keys(sheetSquares).forEach(function (at) { sheetSquares[at].dataset.at = at; });
    sheetDrawn = {};
    sheetMarks = {};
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

  // Marks are classes of the square; `misplaced` belongs to its comma.
  function drawSheetMarks() {
    var marks = sheetCheck ? sheetCheck.marks : {};
    Object.keys(Object.assign({}, sheetMarks, marks)).forEach(function (at) {
      var mark = marks[at] || '';
      var square = sheetSquares[at];
      ['wrong', 'right', 'end'].forEach(function (name) { square.classList.toggle(name, mark === name); });
      var comma = square.querySelector('.comma');
      if (comma) comma.classList.toggle('misplaced', mark === 'misplaced');
    });
    sheetMarks = marks;
  }

  // Only shows the result: the sheet, its undo history and what is saved stay as they are.
  function checkSheet() {
    closeConfirm();
    closePanel();
    if (isStale()) refreshFromStorage();
    var cells = S.currentSheet(book).cells;
    var result = StackyChecker.check(cells);
    var marks = {};
    result.records.forEach(function (record) {
      record.keys.forEach(function (at) { if (record.right && !marks[at]) marks[at] = 'right'; });
      if (record.right) marks[record.keys[record.keys.length - 1]] = 'end';
    });
    result.records.forEach(function (record) {
      record.commas.forEach(function (at) { marks[at] = 'misplaced'; });
      record.wrong.forEach(function (at) { marks[at] = 'wrong'; });
    });
    var text = !result.checked ? T.sheetCheck.none :
      fill(result.mistakes ? T.sheetCheck.wrong : T.sheetCheck.right, { count: result.checked }) +
      (result.rest ? T.sheetCheck.rest : '');
    sheetCheck = { cells: cells, marks: marks, text: text, places: mistakePlaces(marks) };
    said = '';
    renderSheet();
    var first = $('sheet-grid').querySelector('.wrong, .misplaced');
    if (first) P.reveal($('sheet'), first.closest('.square'));
  }

  // For a screen reader: where the "?" are. The first ones, a long list cannot be remembered.
  function mistakePlaces(marks) {
    return Object.keys(marks).filter(function (at) { return marks[at] === 'wrong' || marks[at] === 'misplaced'; })
      .map(function (at) { return at.split(',').map(Number); })
      .sort(function (a, b) { return a[1] - b[1] || a[0] - b[0]; }).slice(0, 3)
      .map(function (xy) { return ' ' + fill(T.sheetPlace, { row: xy[1] + 1, col: xy[0] + 1 }) + '.'; }).join('');
  }

  // Redraws only the squares that have changed: the sheet is large.
  function renderSheet(newStatus) {
    var sheet = S.currentSheet(book);
    Object.keys(Object.assign({}, sheetDrawn, sheet.cells)).forEach(function (at) {
      if (sheetDrawn[at] !== sheet.cells[at]) drawSheetCell(at, sheet.cells[at]);
    });
    sheetDrawn = sheet.cells;
    if (sheetCheck && sheetCheck.cells !== sheet.cells) sheetCheck = null;
    drawSheetMarks();

    var grid = $('sheet-grid');
    var active = sheetSquares[sheet.x + ',' + sheet.y];
    var previous = grid.querySelector('.active');
    if (previous) {
      previous.classList.remove('active');
      previous.removeAttribute('id');
      previous.removeAttribute('aria-label'); // it tells what was there before
    }
    var direction = sheet.rtl ? T.rightToLeft : T.leftToRight;
    var cell = sheet.cells[sheet.x + ',' + sheet.y] || {};
    var text = T.symbols[cell.text] || cell.text || (cell.comma || cell.under || cell.left ? [] : T.cellEmpty);
    var mark = sheetMarks[sheet.x + ',' + sheet.y];
    active.classList.add('active');
    active.id = 'sheet-active';
    active.setAttribute('aria-label', fill(T.sheetSquare, {
      row: sheet.y + 1, col: sheet.x + 1, text: [].concat(text, cell.small ? T.cellSmall : [],
        cell.comma ? T.cellComma : [], cell.under ? T.cellUnder : [], cell.left ? T.cellLeft : [],
        mark ? (mark === 'wrong' || mark === 'misplaced' ? T.cellWrong : T.cellRight) : []).join(', ')
    }));
    grid.setAttribute('aria-activedescendant', 'sheet-active');
    grid.classList.toggle('rtl', sheet.rtl);

    $('sheet-title').textContent = fill(T.page, { number: S.currentPage(book).number });
    $('sheet-left').setAttribute('aria-pressed', String(sheet.rtl));
    $('sheet-right').setAttribute('aria-pressed', String(!sheet.rtl));
    $('sheet-small').setAttribute('aria-pressed', String(sheet.small));
    $('sheet-undo').disabled = !sheet.history.length;
    $('sheet-clear').disabled = S.isEmpty(sheet);
    savePage();
    var sheetText = sheet.small ? T.sheetSmallHint : fill(T.sheetHint, { direction: direction });
    var shownStatus = newStatus || (sheetCheck ? sheetCheck.text : book.pages.some(S.isUnsaved) ? T.notSaved : '');
    setMessage('sheet-head', sheetText, shownStatus);
    say((shownStatus || sheetText) + (sheetCheck && !newStatus ? sheetCheck.places : ''));
    P.reveal($('sheet'), active);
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
    if (pageView() !== 'sheet') return;
    renderTabs();
    renderSheet();
  }

  // Runs one StackySheet function on the current sheet.
  function onSheet(change, argument) {
    closeConfirm();
    closePanel();
    if (isStale()) refreshFromStorage();
    var done = change(S.currentSheet(book), argument);
    if (done === false) said = '';
    renderSheet(done === false ? T.sheetEdge : '');
  }

  function setDirection(rtl) {
    if (S.currentSheet(book).rtl !== rtl) onSheet(S.toggleDirection);
  }

  // The question stands over the work, away from the button that opened it, and "yes" does nothing
  // at first, so that a double tap cannot answer it. Any other action closes the question.
  function ask(text, action, fromPanel) {
    closeConfirm();
    confirmReturnTo = focusedByKeyboard();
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

  // The answer "no": back to the button that asked.
  function declineConfirm() {
    closeConfirm();
    focusBack(confirmReturnTo);
  }

  function askToClear() {
    closePanel();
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
    closePanel();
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
    closePanel();
    ask(fill(T.confirmClose, { number: S.currentPage(book).number }), closePage);
  }

  // ---- Backup file and updates ----

  // A message in the middle. text: [title, text under it]; actions: [{ text, run }] stand after the
  // button that only closes it. Like in `ask`, they do nothing at first.
  function notify(text, actions) {
    if (view === 'table') toggleTable(); // it would cover the message
    openPanel('notice');
    askedAt = Date.now();
    $('notice-text').textContent = text[0];
    $('notice-note').textContent = text[1];
    $('notice-close').textContent = actions ? T.cancel : T.understood;
    $('notice-actions').textContent = '';
    (actions || []).forEach(function (action) {
      addButton($('notice-actions'), action.text, '', function () {
        if (Date.now() - askedAt < 400) return;
        closePanel();
        action.run();
      });
    });
    $('notice-close').focus();
  }

  // All pages that are here, also saved ones for which the list had no room.
  function pagesHere() {
    var listed = book.pages.map(function (page) { return page.number; });
    return book.pages.concat(storedPages().filter(function (number) { return !listed.includes(number); })
      .map(function (number) { return { number: number, sheet: S.parse(loadPage(number)) }; }));
  }

  function backupText() {
    return StackyBackup.create({
      version: StackyVersion.number, pages: book.pages, current: S.currentPage(book).number,
      example: L.serialize(session, settings), scale: scale, steps: load(STEPS_KEY) || stepsChoice
    });
  }

  // From the memory, not the storage: this also works when the browser cannot save.
  function saveBackup() {
    closePanel();
    refreshExample();
    if (isStale()) refreshFromStorage();
    var now = new Date();
    var date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(function (part) {
      return String(part).padStart(2, '0');
    }).join('-');
    var file = new File([backupText()], 'stacky-math-' + date + '.json', { type: 'application/json' });
    // On an iPad an app from the home screen has no downloads; there the file goes through "Share".
    if (navigator.standalone && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file] }).catch(function (error) {
        if (error.name !== 'AbortError') download(file);
      });
    } else {
      download(file);
    }
  }

  function download(file) {
    var link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 60000);
  }

  function readBackup(file) {
    if (file.size > StackyBackup.MAX_SIZE) return notify(T.backup.foreign);
    file.text().then(openBackup, function () { notify(T.backup.unreadable); });
  }

  // Replaces what is here only if nothing would be lost; otherwise asks.
  function openBackup(text) {
    var data = StackyBackup.read(text);
    if (data.error) return notify(T.backup[data.error]);
    refreshExample();
    if (isStale()) refreshFromStorage();
    var seen = backupText();
    var change = StackyBackup.compare(data, { pages: pagesHere(), session: session });
    var sameExample = L.serialize(data.example.session, data.example.settings) === L.serialize(session, settings);
    if (!change.sheets && !change.unsolved) return replaceAll(data);
    if (!change.add.length && (sameExample || !L.hasWork(data.example.session))) return notify(T.backup.same);

    // Another window may have written something while the question was open: then ask again.
    function unlessChanged(action) {
      return function () {
        refreshExample();
        if (isStale()) refreshFromStorage();
        if (backupText() === seen) action();
        else openBackup(text);
      };
    }
    var note = (change.sheets ? fill(T.backupHere.sheets, { count: change.sheets }) : '') +
      (change.unsolved ? fill(T.backupHere.example, { equation: equation(session.problem) }) : '');
    var actions = [];
    var add = unlessChanged(function () { addFromBackup(data, change); });
    if (change.add.length && change.fits) {
      note += fill(T.backupAddNote, { count: change.add.length });
      actions.push({ text: T.backupAdd, run: add });
    } else if (change.add.length) {
      note += fill(T.backupFullNote, { max: S.MAX_PAGES });
    } else if (change.addExample) {
      note += T.backupExampleNote;
      actions.push({ text: T.backupExample, run: add });
    }
    actions.push({ text: T.backupReplace, run: unlessChanged(function () { replaceAll(data); }) });
    notify([T.backupAsk, (note + T.backupReplaceNote).trim()], actions);
  }

  // changes: { key: text, or null to remove }. Writes all of them or none.
  function saveAll(changes) {
    var keys = Object.keys(changes);
    var before = {};
    keys.forEach(function (key) { before[key] = load(key); });
    function write(texts) {
      // Removing first makes room, also for putting everything back.
      keys.forEach(function (key) { forget(key); });
      return keys.every(function (key) { return texts[key] === null || save(key, texts[key]); });
    }
    if (write(changes)) return true;
    write(before);
    return false;
  }

  function addFromBackup(data, change) {
    var changes = {};
    change.add.forEach(function (page) { changes[PAGE_KEY + page.number] = S.serialize(page.sheet); });
    var numbers = book.pages.concat(change.add).map(function (page) { return page.number; });
    var first = change.add.length ? change.add[0].number : 0;
    if (first) changes[BOOK_KEY] = JSON.stringify({ numbers: numbers, current: first });
    if (change.addExample) changes[EXAMPLE_KEY] = L.serialize(data.example.session, data.example.settings);
    if (!saveAll(changes)) return notify(T.backup.noRoom);
    refreshExample();
    refreshBook(); // keeps the undo history of the pages that are here
    if (!first) {
      show('paper');
      return notify(T.backup.addedExample);
    }
    S.openPage(book, book.pages.findIndex(function (page) { return page.number === first; }));
    show('sheet');
    notify([T.backup.added[0], fill(T.backup.added[1], { count: change.add.length })]);
  }

  function replaceAll(data) {
    var changes = {};
    pagesHere().forEach(function (page) { changes[PAGE_KEY + page.number] = null; });
    data.pages.forEach(function (page) { changes[PAGE_KEY + page.number] = S.serialize(page.sheet); });
    changes[BOOK_KEY] = JSON.stringify({
      numbers: data.pages.map(function (page) { return page.number; }), current: data.current
    });
    changes[EXAMPLE_KEY] = L.serialize(data.example.session, data.example.settings);
    if (SCALES.includes(data.scale)) changes[SCALE_KEY] = String(data.scale);
    changes[STEPS_KEY] = data.steps;
    if (!saveAll(changes)) return notify(T.backup.noRoom);
    book = S.parseBook(load(BOOK_KEY), loadPage, storedPages());
    refreshExample();
    scale = loadScale();
    stepsChoice = '';
    updateScaleButtons();
    show(pageView() === 'own' ? 'paper' : pageView());
    notify(T.backup.done);
  }

  function updateProgram() {
    closePanel();
    savePage();
    if (!saveExample() || book.pages.some(S.isUnsaved)) return notify(T.updateUnsaved);
    StackyOffline.update(function () { notify(T.updateBusy); });
  }

  function buildBackup() {
    onTap('menu-save', saveBackup);
    onTap('menu-open', function () {
      closePanel();
      $('backup-file').value = ''; // or choosing the same file again would do nothing
      $('backup-file').click();
    });
    $('backup-file').addEventListener('change', function () {
      if (this.files[0]) readBackup(this.files[0]);
    });
    onTap('notice-close', closePanel);
    onTap('menu-update', updateProgram);

    function showVersion(offline) {
      var version = StackyVersion.number + ' (' + (StackyVersion.build || T.versionLocal) + ')';
      ['version', 'about-version'].forEach(function (id) {
        $(id).textContent = fill(T.version, { version: version }) + (offline.ready ? '. ' + T.versionOffline : '');
      });
      $('menu-update').hidden = !offline.waiting;
      $('open-menu').classList.toggle('update', offline.waiting);
      $('open-menu').setAttribute('aria-label', offline.waiting ? T.updateReady : T.more);
    }
    showVersion({ ready: false, waiting: false });
    StackyOffline.start(StackyVersion, showVersion);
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
      square.text = cell.kind === 'borrow' ? shownMark(session.values[key]) : session.values[key];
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
    closePanel();
    closeConfirm();
    focusView(); // or Enter would print again
    if (printsSheet() && S.isEmpty(S.currentSheet(book))) {
      said = '';
      setMessage('sheet-head', '', T.printEmpty);
      return say(T.printEmpty);
    }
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
    document.querySelectorAll('.smaller').forEach(function (button) { button.disabled = scale === SCALES[0]; });
    document.querySelectorAll('.bigger').forEach(function (button) {
      button.disabled = scale === SCALES[SCALES.length - 1];
    });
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
    ',': ',', '\u0431': ',', '\u0411': ',', '.': S.DOT, '\u044e': S.DOT, '\u042e': S.DOT,
    // The key right of L; the last two are its Ukrainian letter.
    '\u00b7': S.TIMES_DOT, ';': S.TIMES_DOT, '\u0436': S.TIMES_DOT, '\u0416': S.TIMES_DOT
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
      escape: function () {}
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
      escape: function () {}
    }
  };

  function act(name, argument) {
    if (name === 'escape' && !$('confirm').hidden) return declineConfirm();
    if (name === 'escape' && panel) return closePanel();
    closeConfirm();
    closePanel();
    uncoverPaper();
    ACTIONS[view][name](argument);
  }

  // Keys that only a blank sheet has.
  function sheetActionFor(event) {
    var key = event.key;
    // The numpad key gives a comma or a dot depending on the system; here it is the decimal comma.
    var symbol = event.code === 'NumpadDecimal' ? ',' : SHEET_KEYS[key];
    if (symbol) return function () { act('digit', symbol); };
    if (key === '_') return function () { onSheet(S.underline); };
    if (key === '|' || key === '\\') return function () { onSheet(S.toggleBar); };
    if (key === ' ') return function () { onSheet(S.skip); };
    if (key === 'PageUp') return function () { openNextPage(-1); };
    if (key === 'PageDown') return function () { openNextPage(1); };
    return null;
  }

  var SHORTCUTS = {
    table: toggleTable,
    steps: toggleSteps,
    small: function () { onSheet(S.toggleSmall); },
    check: checkSheet,
    bigger: function () { changeScale(1); },
    smaller: function () { changeScale(-1); }
  };

  function actionFor(event) {
    return writingActionFor(event) || (shortcuts && SHORTCUTS[K.shortcut(event.key, event.code, view)]) || null;
  }

  function writingActionFor(event) {
    var key = event.key;
    if (/^[0-9]$/.test(key)) return function () { act('digit', key); };
    if (key === 'Backspace') return function () { act('backspace'); };
    if (key === 'Delete') return function () { act('remove'); };
    if (key === 'Enter') return function () { act('main'); };
    if (key === 'Escape') return function () { act('escape'); };
    if (view === 'sheet') return sheetActionFor(event);
    if (view === 'own' && OP_KEYS[key]) return function () { chooseOwnOp(OP_KEYS[key]); };
    if (view === 'own' && DOT_KEYS.concat(COMMA_KEYS).includes(key)) return function () { act('digit', ','); };
    if (view === 'paper' && COMMA_KEYS.includes(key)) return function () { act('digit', ','); };
    if (view === 'paper' && (DOT_KEYS.includes(key) || (key === '/' && session.problem.op === '-'))) {
      return function () { act('digit', '.'); };
    }
    if (key === ' ') return function () {}; // only stops the page from scrolling
    return null;
  }

  document.addEventListener('keydown', function (event) {
    var onButton = (event.key === 'Enter' || event.key === ' ') && event.target.closest('button');
    if (event.key === 'Tab' && openWindow() && !event.ctrlKey && !event.metaKey && !event.altKey) {
      return moveInWindow(event);
    }
    // In a window the keys belong to it: the browser scrolls and presses buttons, nothing is written below.
    if (panel && event.key !== 'Escape') {
      if (onButton && event.repeat) event.preventDefault(); // see below
      return;
    }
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
    if (onButton) {
      // A key still held down must not answer a question that has just opened.
      if (event.repeat) event.preventDefault();
      return;
    }
    if (!K.isAllowed(event.key, shortcuts, workArea().contains(document.activeElement))) return;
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

  // After a tap or click on any button of the page the next key writes, wherever the focus was before.
  // Pressed with the keyboard (detail is 0), a button keeps the focus while it can be pressed again.
  function returnFocus(event) {
    var button = event.target.closest('header button, main button');
    if (!button || openWindow() || document.activeElement === workArea()) return;
    if (event.detail || button.disabled) focusView();
  }

  function buildPad() {
    '1234567890'.split('').forEach(function (digit) {
      var button = addButton($('pad'), digit, '', function () { act('digit', digit); });
      button.className = 'digit';
      if (digit === '0') button.id = 'zero'; // above a column in subtraction it writes 10
      button.style.setProperty('--place', digit === '0' ? 11 : digit);
      button.tabIndex = -1; // the keyboard already has these keys
      $('pad').insertBefore(button, $('comma'));
    });
    onTap('comma', function () { act('digit', ','); });
    onTap('dot', function () { act('digit', '.'); });
    onTap('erase', function () { act('backspace'); });
    onTap('check', function () { act('main'); });
    keepFocus('pad');
  }

  // The pad of the blank sheet: digits, signs, marks. In landscape all buttons share one grid:
  // `tall` is the order in it, `low` the order in a low window, with signs next to the digits.
  function buildSheetPad() {
    var pad = $('sheet-pad');
    var tall = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'erase', '+', '\u2212', '\u00d7', S.TIMES_DOT,
      ':', '=', '(', ')', 'small', 'dot', 'enter', 'underline', 'bar', 'left', 'right', 'check'];
    var low = ['1', '2', '3', '+', '\u2212', '(', '4', '5', '6', '\u00d7', ':', ')', '7', '8', '9', '=', 'enter',
      'erase', ',', '0', 'small', 'dot', 'underline', 'bar', S.TIMES_DOT, 'left', 'right', 'check'];
    var group;

    function add(name, text, label, action) {
      var button = addButton(group, text, label, function () {
        closePanel();
        action();
      });
      button.style.setProperty('--tall', tall.indexOf(name));
      button.style.setProperty('--place', low.indexOf(name));
      return button;
    }
    function symbols(text, className) {
      text.split('').forEach(function (symbol) {
        var button = add(symbol, symbol, T.symbols[symbol], function () { onSheet(S.write, symbol); });
        button.className = className;
        button.tabIndex = -1;
      });
    }
    function tool(name, text, label, action, className) {
      var button = add(name, '', label, action);
      button.className = className;
      button.id = 'sheet-' + name;
      button.appendChild(icon(name));
      if (text) addElement(button, 'span', '', text);
    }

    group = addElement(pad, 'div', 'keys-digits');
    symbols('1234567890', 'digit');
    group = addElement(pad, 'div', 'keys-signs');
    symbols('+\u2212\u00d7' + S.TIMES_DOT + ':=()', 'sign');
    symbols(',', 'sign comma-key');
    tool('erase', '', T.eraseSquare, function () { onSheet(S.backspace); }, 'sign erase-key');
    group = addElement(pad, 'div', 'keys-marks');
    tool('underline', T.underline, T.underlineLabel, function () { onSheet(S.underline); }, 'mark');
    tool('bar', T.bar, T.barLabel, function () { onSheet(S.toggleBar); }, 'mark');
    tool('small', T.small, T.smallLabel, function () { onSheet(S.toggleSmall); }, 'mark');
    tool('dot', T.dotShort, T.symbols[S.DOT], function () { onSheet(S.write, S.DOT); }, 'mark');
    tool('left', T.writeLeft, fill(T.direction, { direction: T.rightToLeft }), function () { setDirection(true); }, 'sign mark way');
    tool('right', T.writeRight, fill(T.direction, { direction: T.leftToRight }), function () { setDirection(false); }, 'sign mark way');
    tool('enter', T.newLine, T.newLineLabel, function () { onSheet(S.newLine); }, 'sign mark');
    tool('check', T.check, T.check, checkSheet, 'sign mark');
    onTap('sheet-undo', function () { onSheet(S.undo); });
    onTap('sheet-clear', askToClear);
    keepFocus('sheet-pad');
    keepFocus('sheet-head');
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
    onTap('confirm-no', declineConfirm);
    onTap('confirm-yes', function () {
      if (Date.now() - askedAt < 400) return; // the second half of a double tap
      var action = onConfirm;
      closeConfirm();
      action();
    });
    keepFocus('tabs');
    window.addEventListener('storage', function (event) {
      if (event.key === EXAMPLE_KEY) refreshExample();
      if (event.key === SHORTCUTS_KEY) {
        shortcuts = event.newValue !== '0';
        updateShortcuts();
      }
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
    onTap('own-show', function () { act('main'); });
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

  function changeLevel(button, inPanel, change) {
    var back = returnTo;
    replaceExample(function () {
      change();
      updateSettings();
      startGenerated();
      if (!inPanel) return;
      openPanel('level'); // several settings can be changed one after another
      returnTo = back;
      button.focus();
    }, inPanel);
  }

  var choices = [];

  // A row of buttons for one setting. The new example is for the new setting, so nothing changes
  // until the pupil agrees to give up the old one.
  function buildChoice(id, name, options, inPanel) {
    options.forEach(function (option) {
      var button = addButton($(id), option.text, option.label, function () {
        changeLevel(button, inPanel, function () { settings[name] = option.value; });
      });
      choices.push({ button: button, name: name, value: option.value });
    });
  }

  // ---- Topics by grade: ready settings with names ----

  var grade = L.TOPICS[0].grade; // whose topics are shown; the settings do not depend on it

  function buildTopics() {
    Object.keys(T.grades).forEach(function (name) {
      addButton($('choice-grade'), T.grades[name], '', function () {
        grade = name;
        updateTopics();
      }).dataset.grade = name;
    });
    L.TOPICS.forEach(function (topic) {
      var name = T.topicNames[topic.id];
      var button = addButton($('topics'), name, fill(T.topicLabel, { grade: T.grades[topic.grade], topic: name }), function () {
        changeLevel(button, true, function () { Object.assign(settings, topic.settings); });
      });
      button.dataset.topic = topic.id;
    });
  }

  function updateTopics() {
    var chosen = L.topicOf(settings);
    $('choice-grade').querySelectorAll('button').forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.grade === grade));
    });
    $('topics').querySelectorAll('button').forEach(function (button, i) {
      button.hidden = L.TOPICS[i].grade !== grade;
      button.setAttribute('aria-pressed', String(L.TOPICS[i] === chosen));
    });
  }

  function updateSettings() {
    var chosen = L.topicOf(settings);
    if (chosen) grade = chosen.grade;
    updateTopics();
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
    $('level-text').textContent = levelText();
  }

  function levelText() {
    var twoNumbers = settings.op === '*' || settings.op === ':';
    var parts = [T.levels.digits];
    if (twoNumbers) parts.push(T.levels.second);
    if (settings.decimals) parts.push(T.levels.decimals);
    else if (!twoNumbers) parts.push(settings.regroup ? T.levels.regroup : T.levels.noRegroup);
    else if (settings.op === ':') parts.push(settings.remainder ? T.levels.remainder : T.levels.noRemainder);
    return fill(parts.join(''), settings);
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
    buildTopics();
    buildChoice('choice-regroup', 'regroup', withOrWithout, true);
    buildChoice('choice-remainder', 'remainder', withOrWithout, true);
    updateSettings();

    onTap('new', function () { replaceExample(startGenerated); });
    onTap('open-own', openOwn);
    onTap('open-paper', function () { if (view !== 'paper') show('paper'); });
    onTap('open-sheet', function () { show(view === 'sheet' ? 'paper' : 'sheet'); });
    onTap('open-table', toggleTable);
    onTap('open-steps', toggleSteps);
    onTap('close-steps', toggleSteps);
    $('paper').addEventListener('scroll', placeNotes);
    document.querySelectorAll('.smaller').forEach(function (button) {
      button.addEventListener('click', function () { resize(-1); });
    });
    document.querySelectorAll('.bigger').forEach(function (button) {
      button.addEventListener('click', function () { resize(1); });
    });
    // From the menu the size can be changed several times.
    function resize(step) {
      changeScale(step);
      if (!panel) focusView();
    }
    updateScaleButtons();
    keepFocus('label');
    document.addEventListener('click', returnFocus); // after the actions of the buttons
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
  buildPanels();
  buildBackup();
  // After a reload the child finds everything as it was.
  saveExample(); // a new example, if there was none
  status = checkStatus();
  statusTitle = checkTitle();
  view = screen.backTo; // for the multiplication table
  show(screen.view);

  // Rotation, window resize, browser zoom: same view and same digits, new paper. Scrollbars do
  // not change the outer size, so drawing cannot trigger itself again.
  new ResizeObserver(function () {
    if (workSize() === drawnSize || !$('work').offsetWidth) return; // no size while printing
    drawView();
  }).observe($('work'));

  // The name of the place and the hint depend on the width of the letters.
  if (document.fonts) document.fonts.ready.then(function () { if (pageView() === 'paper') placeNotes(); });
})();
