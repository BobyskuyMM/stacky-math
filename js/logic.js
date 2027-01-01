// Column arithmetic and the "typing session" (cursor, entered digits, checking).
// No DOM here. Loaded as a plain <script> in the browser and with require() in tests.
//
// A problem describes its own layout on squared paper, x to the right and y down, in squares:
//   rows, cols  size of the example
//   givens      [{ x, y, text }]   printed digits and signs
//   lines       [{ y, from, to }]  horizontal lines under row y
//   bar         { x, from, to }    vertical line at the right edge of column x (division only)
//   cells       key -> { x, y, kind, place, expected, optional, related, then }
//   steps       cell keys in the order a pupil writes them
// `related` are the squares the pupil looks at while filling the cell. `then` is set on marks
// that are not needed, and so not in steps: the key where writing continues after them.
var StackyLogic = (function () {
  'use strict';

  var MAX_DIGITS = 6;
  var OPS = ['+', '-', '*', ':'];
  var VIEWS = ['paper', 'own', 'table', 'sheet'];

  function digitsOf(n) {
    return String(n).split('').reverse().map(Number);
  }

  function createProblem(op, a, b) {
    var valid = OPS.includes(op) && Number.isInteger(a) && Number.isInteger(b) &&
      a >= 0 && b >= 0 && !(op === '-' && a < b) && !(op === ':' && b === 0);
    if (!valid) throw new RangeError('Unsupported problem: ' + a + ' ' + op + ' ' + b);
    var problem = {
      op: op, a: a, b: b, answer: 0, remainder: 0,
      rows: 0, cols: 0, givens: [], lines: [], bar: null, cells: {}, steps: []
    };
    if (op === '*') layOutMultiplication(problem);
    else if (op === ':') layOutDivision(problem);
    else layOutAddition(problem);
    return problem;
  }

  // Adds an editable cell; it becomes the next step unless it is a mark that is not needed.
  function addCell(problem, key, cell) {
    problem.cells[key] = cell;
    if (!cell.then) problem.steps.push(key);
  }

  function addGiven(problem, x, y, text) {
    problem.givens.push({ x: x, y: y, text: String(text) });
  }

  // value 0 = no mark needed above this column; a pupil may still write one there.
  function addMark(problem, kind, col, x, value, related) {
    addCell(problem, 'm' + col, {
      x: x, y: 0, kind: kind, place: col, expected: value ? String(value) : '', optional: true,
      related: related, then: value ? null : 'r' + col
    });
  }

  // ---- Addition and subtraction: marks, two numbers, result ----
  // Columns are counted from the right: 0 = ones. Keys: "r<col>" result, "m<col>" mark.

  function layOutAddition(problem) {
    var plus = problem.op === '+';
    var aDigits = digitsOf(problem.a);
    var bDigits = digitsOf(problem.b);
    problem.answer = plus ? problem.a + problem.b : problem.a - problem.b;
    var answerLength = String(problem.answer).length;
    var operandWidth = Math.max(aDigits.length, bDigits.length);
    var width = Math.max(operandWidth, answerLength);
    var regroup = 0; // carry into / borrow from the current column
    problem.rows = 4;
    problem.cols = width + 1;
    problem.lines.push({ y: 2, from: 0, to: width });
    addGiven(problem, 0, 2, problem.op);

    for (var col = 0; col < width; col++) {
      var x = width - col;
      var column = [[x, 0], [x, 1], [x, 2], [x, 3]];
      // An extra leading column ("99 + 1") is written straight into the answer, without a mark.
      if (col > 0 && col < operandWidth) addMark(problem, plus ? 'carry' : 'borrow', col, x, regroup, column);
      if (col < aDigits.length) addGiven(problem, x, 1, aDigits[col]);
      if (col < bDigits.length) addGiven(problem, x, 2, bDigits[col]);
      var top = aDigits[col] || 0;
      var bottom = bDigits[col] || 0;
      var value = plus ? top + bottom + regroup : top - bottom - regroup;
      regroup = value > 9 || value < 0 ? 1 : 0;
      addCell(problem, 'r' + col, {
        x: x, y: 3, kind: 'result', place: col, expected: String((value + 10) % 10),
        optional: col >= answerLength, // leading zero
        related: column
      });
    }
  }

  // ---- Multiplication ----
  // Zeros at the end of both numbers stand aside to the right and are added to the answer last.
  // One digit left in the multiplier: one answer row with carries on top. Several digits: one
  // partial product per non-zero digit, keys "p<digit index>_<col>", then their sum.

  function layOutMultiplication(problem) {
    var a = problem.a;
    var b = problem.b;
    problem.answer = a * b;
    var aZeros = problem.answer ? /0*$/.exec(String(a))[0].length : 0;
    var bZeros = problem.answer ? /0*$/.exec(String(b))[0].length : 0;
    var zeros = aZeros + bZeros;
    var aCore = a / Math.pow(10, aZeros);
    var aDigits = digitsOf(aCore);
    var bDigits = digitsOf(b / Math.pow(10, bZeros));
    var answerDigits = digitsOf(problem.answer);
    var operandWidth = Math.max(aDigits.length, bDigits.length) + zeros;
    var width = Math.max(operandWidth, answerDigits.length);
    var single = bDigits.length === 1 || problem.answer === 0;
    var aRow = single ? 1 : 0; // the row above is for carries
    var bRow = aRow + 1;
    var resultRow = bRow + 1;
    var col;

    function xOf(col) { return width - col; }
    function addNumber(n, ownZeros, y) {
      digitsOf(n).forEach(function (digit, i) { addGiven(problem, xOf(zeros - ownZeros + i), y, digit); });
    }
    // The two digits that are multiplied: digit i of the first number by digit j of the second.
    function factors(i, j) {
      return [[xOf(zeros + Math.min(i, aDigits.length - 1)), aRow], [xOf(zeros + j), bRow]];
    }
    function addResult(col, kind, related) {
      addCell(problem, 'r' + col, {
        x: xOf(col), y: resultRow, kind: kind, place: col,
        expected: String(answerDigits[col]), optional: false, related: related
      });
    }

    problem.cols = width + 1;
    addNumber(a, aZeros, aRow);
    addNumber(b, bZeros, bRow);
    addGiven(problem, xOf(operandWidth), bRow, '*');
    problem.lines.push({ y: bRow, from: 0, to: width });

    if (single) {
      var carry = 0;
      for (var i = 0; zeros + i < answerDigits.length; i++) {
        col = zeros + i;
        if (i > 0 && i < aDigits.length) addMark(problem, 'carry', col, xOf(col), carry, factors(i - 1, 0));
        addResult(col, 'result', factors(i, 0));
        carry = Math.floor(((aDigits[i] || 0) * bDigits[0] + carry) / 10);
      }
    } else {
      var widest = 0;
      var partialRows = [];
      bDigits.forEach(function (digit, j) {
        if (digit === 0) return; // a zero row is not written; the next one shifts further left
        partialRows.push(resultRow);
        digitsOf(aCore * digit).forEach(function (value, i) {
          var col = zeros + j + i;
          widest = Math.max(widest, col + 1);
          addCell(problem, 'p' + j + '_' + col, {
            x: xOf(col), y: resultRow, kind: 'partial', place: col, expected: String(value),
            optional: false, related: factors(i, j)
          });
        });
        resultRow++;
      });
      addGiven(problem, xOf(widest), resultRow - 1, '+');
      problem.lines.push({ y: resultRow - 1, from: 0, to: width });
      for (col = zeros; col < answerDigits.length; col++) {
        addResult(col, 'sum', partialRows.map(function (y) { return [xOf(col), y]; }));
      }
    }
    for (col = zeros - 1; col >= 0; col--) addResult(col, 'zeros', [[xOf(col), aRow], [xOf(col), bRow]]);
    problem.rows = resultRow + 1;
  }

  // ---- Division "kutochkom" ----
  // Dividend on the left, divisor behind the bar, quotient under the divisor. Keys: "q<i>"
  // quotient digit, "p<y>_<x>" product to subtract, "d<y>_<x>" difference and brought-down digits.

  function layOutDivision(problem) {
    var dividend = String(problem.a);
    var divisor = String(problem.b);
    var n = dividend.length;
    problem.answer = Math.floor(problem.a / problem.b);
    problem.remainder = problem.a % problem.b;
    var quotientLength = String(problem.answer).length;
    problem.cols = 1 + n + Math.max(divisor.length, quotientLength);
    problem.bar = { x: n, from: 0, to: 1 };
    problem.lines.push({ y: 0, from: n + 1, to: problem.cols - 1 });

    dividend.split('').forEach(function (digit, i) { addGiven(problem, 1 + i, 0, digit); });
    var divisorSquares = divisor.split('').map(function (digit, i) {
      addGiven(problem, n + 1 + i, 0, digit);
      return [n + 1 + i, 0];
    });

    // First part of the dividend that the divisor fits into (all of it if it never fits).
    var end = n - quotientLength + 1; // x of the last digit in use
    var current = Number(dividend.slice(0, end));
    var currentSquares = [];
    for (var x = 1; x <= end; x++) currentSquares.push([x, 0]);
    var row = 0; // row where the current number is written

    // Writes a number that ends in column `end` of the current row; returns its squares.
    function addNumber(prefix, value, kind, leftToRight, related) {
      var digits = String(value).split('');
      var squares = digits.map(function (_, k) { return [end - digits.length + 1 + k, row]; });
      var order = digits.map(function (_, k) { return leftToRight ? k : digits.length - 1 - k; });
      order.forEach(function (k) {
        var x = squares[k][0];
        addCell(problem, prefix + row + '_' + x, {
          x: x, y: row, kind: kind, place: 0, expected: digits[k],
          optional: kind === 'difference' && value === 0, // "0" before a brought-down digit
          related: related || [[x, row - 2], [x, row - 1]]
        });
      });
      return squares;
    }

    for (var i = 0; ; i++) {
      var digit = Math.floor(current / problem.b);
      addCell(problem, 'q' + i, {
        x: n + 1 + i, y: 1, kind: 'quotient', place: 0, expected: String(digit), optional: false,
        related: currentSquares.concat(divisorSquares)
      });
      // For a zero inside the quotient nothing is subtracted, the next digit is just brought down.
      if (digit > 0 || i === 0) {
        var start = end - String(current).length + 1;
        row++;
        addGiven(problem, start - 1, row, '-');
        problem.lines.push({ y: row, from: start, to: end });
        // A one-digit divisor gives a times-table fact, written as it is read. A longer divisor
        // is multiplied digit by digit from the ones.
        addNumber('p', digit * problem.b, 'product', divisor.length === 1,
          [[n + 1 + i, 1]].concat(divisorSquares));
        row++;
        current -= digit * problem.b;
        currentSquares = addNumber('d', current, end === n ? 'remainder' : 'difference', false);
      }
      if (end === n) break;
      var next = Number(dividend[end]);
      end++;
      addCell(problem, 'd' + row + '_' + end, {
        x: end, y: row, kind: 'bring', place: 0, expected: String(next),
        optional: current === 0 && next === 0 && end < n,
        related: [[end, 0]]
      });
      currentSquares = currentSquares.concat([[end, row]]);
      current = current * 10 + next;
    }
    problem.rows = row + 1;
  }

  // ---- Choosing problems ----

  function needsRegrouping(problem) {
    return problem.steps.some(function (key) { return key[0] === 'm'; });
  }

  // options: { op, digits: 2..6 (first number), second: 1..3 (digits of the second number, for
  // '*' and ':'), regroup: boolean (for '+' and '-'), remainder: boolean (for ':') }.
  // rng returns [0, 1).
  function generateProblem(options, rng) {
    rng = rng || Math.random;
    function between(min, max) { return min + Math.floor(rng() * (max - min + 1)); }
    function withDigits(count) { return between(Math.pow(10, count - 1), Math.pow(10, count) - 1); }

    if (options.op === '*' || options.op === ':') {
      for (;;) {
        var first = withDigits(options.digits);
        var other = withDigits(Math.min(options.second, options.digits));
        if (other < 2) continue;
        if (options.op === '*') return createProblem('*', first, other);
        if (!options.remainder) first -= first % other;
        if (String(first).length !== options.digits || first < other) continue;
        if ((first % other > 0) === options.remainder) return createProblem(':', first, other);
      }
    }

    for (;;) {
      var a = 0;
      var b = 0;
      for (var i = 0; i < options.digits; i++) {
        var min = i === 0 ? 1 : 0;
        var x, y;
        if (options.regroup) {
          x = between(min, 9);
          y = between(min, 9);
        } else if (options.op === '+') {
          x = between(min, 9 - min);
          y = between(min, 9 - x);
        } else {
          x = between(min, 9);
          y = between(min, x);
        }
        a = a * 10 + x;
        b = b * 10 + y;
      }
      if (options.op === '-' && a <= b) continue;
      var problem = createProblem(options.op, a, b);
      if (needsRegrouping(problem) === options.regroup) return problem;
    }
  }

  // The user's own numbers, as typed. Returns { problem } or
  // { error: 'empty' | 'tooLong' | 'negative' | 'zeroDivisor' }.
  function ownProblem(op, aText, bText) {
    if (!/^\d+$/.test(aText) || !/^\d+$/.test(bText)) return { error: 'empty' };
    var a = Number(aText);
    var b = Number(bText);
    if (Math.max(a, b) >= Math.pow(10, MAX_DIGITS)) return { error: 'tooLong' };
    if (op === '-' && a < b) return { error: 'negative' };
    if (op === ':' && b === 0) return { error: 'zeroDivisor' };
    return { problem: createProblem(op, a, b) };
  }

  // ---- Session ----

  function createSession(problem) {
    return {
      problem: problem, values: {},
      wrong: {},  // cells marked by the last check
      erased: {}, // marked cells that were erased and wait for a new digit
      active: problem.steps[0], solved: false
    };
  }

  // Place of the active cell in the writing order; a mark that is not needed sits between steps.
  function stepIndex(session) {
    var steps = session.problem.steps;
    var then = session.problem.cells[session.active].then;
    return then ? steps.indexOf(then) - 0.5 : steps.indexOf(session.active);
  }

  // Next cell in school order that still needs attention; cells already filled in are skipped,
  // so correcting one digit does not make the child retype the rest.
  function nextCell(session) {
    var problem = session.problem;
    var here = stepIndex(session);
    var later = problem.steps.filter(function (_, i) { return i > here; });
    function isWrong(key) { return session.wrong[key]; }
    function isEmpty(key) { return !session.values[key]; }
    function isNeeded(key) { return isWrong(key) || (isEmpty(key) && !problem.cells[key].optional); }
    return later.find(isWrong) || later.find(isEmpty) || problem.steps.find(isNeeded) || session.active;
  }

  // input: '0'..'9', or '.' for the borrow dot. Returns true if it was accepted.
  function type(session, input) {
    if (session.solved) return false;
    if (session.problem.cells[session.active].kind === 'borrow') {
      if (input !== '.' && input !== '1') return false;
      input = '1';
    } else if (!/^[0-9]$/.test(input)) {
      return false;
    }
    session.values[session.active] = input;
    var fixed = session.wrong[session.active] || session.erased[session.active];
    delete session.wrong[session.active];
    delete session.erased[session.active];
    // After the last mistake is fixed, do not move to a mark that was skipped on purpose.
    var done = fixed && !session.problem.steps.some(function (key) {
      var optional = session.problem.cells[key].optional;
      return session.wrong[key] || (!session.values[key] && !optional);
    });
    if (!done) session.active = nextCell(session);
    return true;
  }

  function erase(session) {
    if (session.solved) return;
    delete session.values[session.active];
    if (session.wrong[session.active]) session.erased[session.active] = true;
    delete session.wrong[session.active];
  }

  // Backspace: erase this cell, or step back and erase the previous one if this is empty.
  function backspace(session) {
    if (session.solved) return;
    if (!session.values[session.active]) {
      var previous = Math.ceil(stepIndex(session)) - 1;
      if (previous >= 0) session.active = session.problem.steps[previous];
    }
    erase(session);
  }

  function select(session, key) {
    if (!(key in session.problem.cells)) return false;
    session.active = key;
    return true;
  }

  // Left and right stay in the row. Up and down prefer the same column, then the closest cell.
  function move(session, direction) {
    var cells = session.problem.cells;
    var from = cells[session.active];
    var best = null;
    var bestDistance = Infinity;
    Object.keys(cells).forEach(function (key) {
      var dx = cells[key].x - from.x;
      var dy = cells[key].y - from.y;
      var ahead = { left: dy === 0 && dx < 0, right: dy === 0 && dx > 0, up: dy < 0, down: dy > 0 };
      if (!ahead[direction]) return;
      var distance = Math.abs(dy) + Math.abs(dx) + (dy && dx ? 1000 : 0);
      if (distance < bestDistance) {
        best = key;
        bestDistance = distance;
      }
    });
    return best !== null && select(session, best);
  }

  // A zero where no mark is needed is not a mistake.
  function isMistake(cell, value) {
    return Boolean(value) && value !== cell.expected && !(value === '0' && !cell.expected);
  }

  // Marks wrong cells and moves the cursor to the first cell to fix.
  function check(session) {
    var problem = session.problem;
    var wrong = [];
    var missing = [];
    session.wrong = {};
    session.erased = {};
    var extraMarks = Object.keys(problem.cells).filter(function (key) { return problem.cells[key].then; });
    problem.steps.concat(extraMarks).forEach(function (key) {
      var cell = problem.cells[key];
      var value = session.values[key];
      if (!value) {
        if (!cell.optional) missing.push(key);
      } else if (isMistake(cell, value)) {
        wrong.push(key);
        session.wrong[key] = true;
      }
    });
    session.solved = !wrong.length && !missing.length;
    if (!session.solved) session.active = (wrong.length ? wrong : missing)[0];
    return { solved: session.solved, wrong: wrong, missing: missing };
  }

  // ---- Saving: the example with everything entered in it, and the level settings ----

  // The same state always gives the same text, so texts can be compared to find changes.
  function serialize(session, settings) {
    var problem = session.problem;
    var keys = Object.keys(problem.cells);
    var values = {};
    keys.forEach(function (key) { if (session.values[key]) values[key] = session.values[key]; });
    return JSON.stringify({
      op: problem.op, a: problem.a, b: problem.b, values: values,
      wrong: keys.filter(function (key) { return session.wrong[key]; }),
      erased: keys.filter(function (key) { return session.erased[key]; }),
      active: session.active, solved: session.solved,
      settings: {
        digits: settings.digits, second: settings.second,
        regroup: settings.regroup, remainder: settings.remainder
      }
    });
  }

  function objectOr(value) { return value && typeof value === 'object' ? value : {}; }

  function parseObject(text) {
    try { return objectOr(JSON.parse(text)); } catch (error) { return {}; }
  }

  function parseSettings(saved) {
    function number(value, min, max, otherwise) {
      return Number.isInteger(value) && value >= min && value <= max ? value : otherwise;
    }
    return {
      op: OPS.includes(saved.op) ? saved.op : '+',
      digits: number(saved.digits, 2, 5, 2),
      second: number(saved.second, 1, 3, 1),
      regroup: saved.regroup !== false,
      remainder: saved.remainder === true
    };
  }

  // Returns null if the saved example itself is unusable; single damaged digits are left out.
  function parseSession(saved) {
    if (!OPS.includes(saved.op) || !Number.isInteger(saved.a) || !Number.isInteger(saved.b)) return null;
    var problem = ownProblem(saved.op, String(saved.a), String(saved.b)).problem;
    if (!problem) return null;
    var session = createSession(problem);
    var values = objectOr(saved.values);
    var wrong = Array.isArray(saved.wrong) ? saved.wrong : [];
    var erased = Array.isArray(saved.erased) ? saved.erased : [];
    Object.keys(problem.cells).forEach(function (key) {
      var cell = problem.cells[key];
      var value = values[key];
      if (typeof value === 'string' && (cell.kind === 'borrow' ? /^1$/ : /^[0-9]$/).test(value)) {
        session.values[key] = value;
        if (wrong.includes(key) && isMistake(cell, value)) session.wrong[key] = true;
      } else if (erased.includes(key)) {
        session.erased[key] = true;
      }
    });
    if (Object.keys(problem.cells).includes(saved.active)) session.active = saved.active;
    if (saved.solved === true) {
      var copy = Object.assign({}, session);
      session.solved = check(copy).solved; // never trusted: a solved example cannot be edited
    }
    return session;
  }

  // Returns { session, settings }: session is null if there is no usable example, settings are
  // always usable.
  function parse(text) {
    var saved = parseObject(text);
    var session = parseSession(saved);
    return {
      session: session,
      settings: parseSettings(Object.assign({}, objectOr(saved.settings), { op: session && session.problem.op }))
    };
  }

  // What is open: { view, backTo, own }; `backTo` is the view under the multiplication table, `own`
  // the numbers typed into the own-example form. Earlier versions saved only the name of the view.
  function parseScreen(text) {
    var saved = VIEWS.includes(text) ? { view: text } : parseObject(text);
    var own = objectOr(saved.own);
    var texts = Array.isArray(own.texts) ? own.texts : [];
    return {
      view: VIEWS.includes(saved.view) ? saved.view : 'paper',
      backTo: VIEWS.includes(saved.backTo) && saved.backTo !== 'table' ? saved.backTo : 'paper',
      own: {
        op: OPS.includes(own.op) ? own.op : '+',
        texts: [0, 1].map(function (i) {
          return typeof texts[i] === 'string' && /^\d{1,6}$/.test(texts[i]) ? texts[i] : '';
        }),
        field: own.field === 1 ? 1 : 0
      }
    };
  }

  return {
    MAX_DIGITS: MAX_DIGITS,
    createProblem: createProblem,
    generateProblem: generateProblem,
    needsRegrouping: needsRegrouping,
    ownProblem: ownProblem,
    createSession: createSession,
    type: type,
    erase: erase,
    backspace: backspace,
    select: select,
    move: move,
    check: check,
    serialize: serialize,
    parse: parse,
    parseScreen: parseScreen
  };
})();

if (typeof module !== 'undefined') module.exports = StackyLogic;
