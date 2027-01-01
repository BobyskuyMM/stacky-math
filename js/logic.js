// Column arithmetic and the "typing session" (cursor, entered digits, checking).
// No DOM here. Loaded as a plain <script> in the browser and with require() in tests.
//
// A problem describes its own layout on squared paper, x to the right and y down, in squares:
//   rows, cols  size of the example
//   givens      [{ x, y, text }]   printed digits and signs
//   commas      [{ x, y, with, extra }]  printed commas on the right edge of a square: `with` = only
//               when that cell is filled in, `extra` = not needed once the answer is known
//   lines       [{ y, from, to }]  horizontal lines under row y
//   bar         { x, from, to }    vertical line at the right edge of column x (division only)
//   cells       key -> { x, y, kind, place, expected, optional, related, then, skip, accepts }
//   steps       cell keys in the order a pupil writes them
//   comma       null, or { after, from } if the pupil places the comma in the answer: the key of the
//               cell it follows (null = the answer is whole) and the index in steps when it is due
//   stages      the same work in larger parts, as listed for the pupil: [{ kind, place, keys, ... }],
//               keys = the steps that belong to it; `calculate` needs the other fields
// `related` are the squares the pupil looks at while filling the cell. `then` is set on cells
// that are not needed, and so not in steps: the key where writing continues after them. `skip` is
// where the down arrow leads from an optional cell. `accepts` (borrow marks only) are all the right
// marks, see borrowMarks. `place` is 0 for ones, -1 for tenths.
//
// Numbers are texts with a comma ("2,398"); all arithmetic is on digits and whole numbers.
var StackyLogic = (function () {
  'use strict';

  // Most digits in the first and the second number, a zero before the comma included. The factors
  // may come in either order.
  var LIMITS = { '+': [10, 10], '-': [10, 10], '*': [6, 4], ':': [8, 4] };
  var OLD_LIMIT = 6;      // earlier versions saved examples with up to 6 digits in both numbers
  var MAX_LENGTH = 10;
  var MAX_PLACES = 4;     // division goes on to at most this many digits after the comma
  var DEFAULT_PLACES = 3;
  var OPS = ['+', '-', '*', ':'];
  var VIEWS = ['paper', 'own', 'table', 'sheet'];

  var SIGNS = { '+': ' + ', '-': ' \u2212 ', '*': ' \u00b7 ', ':': ' : ' }; // as in a line of text

  function digitsOf(n) {
    return String(n).split('').reverse().map(Number);
  }

  // ---- Numbers ----
  // A number is { digits, frac }: "0,25" is { digits: "025", frac: 2 }.

  function zeros(count) { return '0'.repeat(Math.max(count, 0)); }

  // Without needless zeros in front; one digit always stays before the comma.
  function makeNumber(digits, frac) {
    digits = digits.padStart(frac + 1, '0');
    return { digits: digits.replace(new RegExp('^0+(?=\\d{' + (frac + 1) + '})'), ''), frac: frac };
  }

  // Accepts a comma or a dot, also with nothing after it. Returns null for anything else.
  function parseNumber(value) {
    var parts = /^(\d+)(?:[.,](\d*))?$/.exec(String(value));
    return parts && makeNumber(parts[1] + (parts[2] || ''), (parts[2] || '').length);
  }

  // Without zeros at the end of the fraction.
  function trimFraction(number) {
    var extra = Math.min(/0*$/.exec(number.digits)[0].length, number.frac);
    return makeNumber(number.digits.slice(0, number.digits.length - extra), number.frac - extra);
  }

  function format(number) {
    var whole = number.digits.length - number.frac;
    return number.digits.slice(0, whole) + (number.frac ? ',' + number.digits.slice(whole) : '');
  }

  function isZero(number) { return /^0+$/.test(number.digits); }

  function isLess(a, b) {
    var frac = Math.max(a.frac, b.frac);
    var texts = [a, b].map(function (n) { return n.digits + zeros(frac - n.frac); });
    var length = Math.max(texts[0].length, texts[1].length);
    return texts[0].padStart(length, '0') < texts[1].padStart(length, '0');
  }

  // Zeros that were typed at the end stay in addition and subtraction ("5,00 - 3,27").
  function readOperand(op, value) {
    var number = parseNumber(value);
    return number && (op === '*' || op === ':') ? trimFraction(number) : number;
  }

  // a, b: whole numbers or texts. places (only for ':'): 0 = whole quotient with a remainder,
  // otherwise division goes on after the comma up to this many digits.
  function createProblem(op, a, b, places) {
    var first = readOperand(op, a);
    var second = readOperand(op, b);
    var valid = OPS.includes(op) && first && second &&
      !(op === '-' && isLess(first, second)) && !(op === ':' && isZero(second));
    if (!valid) throw new RangeError('Unsupported problem: ' + a + ' ' + op + ' ' + b);
    var decimal = first.frac > 0 || second.frac > 0;
    var problem = {
      op: op, a: format(first), b: format(second),
      places: op === ':' ? places || (decimal ? DEFAULT_PLACES : 0) : 0,
      answer: '', remainder: 0,
      endless: false, // division stopped before it came to an end
      moved: null,    // { a, b }: the same division after both commas were moved
      rows: 0, cols: 0, givens: [], commas: [], lines: [], bar: null, cells: {}, steps: [], comma: null,
      stages: []
    };
    if (op === '*') layOutMultiplication(problem, first, second);
    else if (op === ':') layOutDivision(problem, first, second);
    else layOutAddition(problem, first, second);
    return problem;
  }

  function isDecimal(problem) { return (problem.a + problem.b).includes(','); }

  // The cells added from now on belong to this stage.
  function startStage(problem, kind, place, more) {
    problem.stages.push(Object.assign({ kind: kind, place: place, keys: [] }, more));
  }

  // Adds an editable cell; it becomes the next step unless it is a mark that is not needed.
  function addCell(problem, key, cell) {
    problem.cells[key] = cell;
    if (cell.then) return;
    problem.steps.push(key);
    problem.stages[problem.stages.length - 1].keys.push(key);
  }

  function addGiven(problem, x, y, text) {
    problem.givens.push({ x: x, y: y, text: String(text) });
  }

  // value 0 = no mark needed above this column; a pupil may still write one there.
  function addMark(problem, kind, col, place, x, value, related) {
    addCell(problem, 'm' + col, {
      x: x, y: 0, kind: kind, place: place, expected: value ? String(value) : '', optional: true,
      related: related, then: value ? null : 'r' + col, skip: 'r' + col
    });
  }

  // What may be written above a column in subtraction: '1' = the dot, a ten was borrowed from here;
  // '10' = ten was borrowed for this column; '.10' = both; '9' = the same as both, ten less one.
  var BORROW_MARKS = /^(1|9|10|\.10)$/;

  function borrowMarks(lends, receives) {
    return [].concat(lends ? '1' : [], receives ? '10' : [], lends && receives ? ['9', '.10'] : []);
  }

  // Does this mark say that a ten was borrowed from its column?
  function isLent(mark) { return mark === '1' || mark === '9' || mark === '.10'; }

  // ---- Addition and subtraction: marks, two numbers, result ----
  // Columns are counted from the right: 0 = the last digit. Comma stands under comma and is printed
  // in the answer too. Keys: "r<col>" result, "m<col>" mark, "a<col>" and "b<col>" a zero that may
  // be added at the end of the first or the second number.

  function layOutAddition(problem, a, b) {
    var plus = problem.op === '+';
    var frac = Math.max(a.frac, b.frac);
    var aDigits = digitsOf(a.digits + zeros(frac - a.frac));
    var bDigits = digitsOf(b.digits + zeros(frac - b.frac));
    var operandWidth = Math.max(aDigits.length, bDigits.length);
    var answer = [];
    var carries = []; // carry into / borrow from each column
    var regroup = 0;
    for (var i = 0; i < operandWidth || regroup; i++) {
      var value = plus ? (aDigits[i] || 0) + (bDigits[i] || 0) + regroup
        : (aDigits[i] || 0) - (bDigits[i] || 0) - regroup;
      carries.push(regroup);
      answer.push((value + 10) % 10);
      regroup = value > 9 || value < 0 ? 1 : 0;
    }
    var width = answer.length;
    var number = makeNumber(answer.slice().reverse().join(''), frac);
    var extraZeros = frac - trimFraction(number).frac; // "1,5 + 2,5 = 4,0"
    problem.answer = format(trimFraction(number));
    problem.rows = 4;
    problem.cols = width + 1;
    problem.lines.push({ y: 2, from: 0, to: width });
    addGiven(problem, 0, 2, problem.op);

    function addOperand(name, number, digits, y) {
      var missing = frac - number.frac;
      for (var col = digits.length - 1; col >= 0; col--) {
        if (col >= missing) {
          addGiven(problem, width - col, y, digits[col]);
        } else {
          addCell(problem, name + col, {
            x: width - col, y: y, kind: 'appended', place: col - frac, expected: '0', optional: true,
            related: [], then: col ? name + (col - 1) : 'r0'
          });
        }
      }
      if (number.frac) problem.commas.push({ x: width - frac, y: y });
      else if (frac) problem.commas.push({ x: width - frac, y: y, with: name + (frac - 1) });
    }
    addOperand('a', a, aDigits, 1);
    addOperand('b', b, bDigits, 2);
    if (frac) problem.commas.push({ x: width - frac, y: 3, extra: extraZeros === frac });

    for (var col = 0; col < width; col++) {
      var x = width - col;
      var column = [[x, 0], [x, 1], [x, 2], [x, 3]];
      // An extra leading column ("99 + 1") is written straight into the answer, without a mark.
      // The last column lends nothing, but the pupil may write 10 above it.
      if (col < operandWidth && (col > 0 || !plus)) {
        addMark(problem, plus ? 'carry' : 'borrow', col, col - frac, x, carries[col], column);
        if (!plus) problem.cells['m' + col].accepts = borrowMarks(carries[col], carries[col + 1]);
      }
      if (col < operandWidth) {
        startStage(problem, 'column', col - frac, {
          col: col, terms: [aDigits[col], bDigits[col]].filter(function (digit) { return digit !== undefined; })
        });
      }
      addCell(problem, 'r' + col, {
        x: x, y: 3, kind: 'result', place: col - frac, expected: String(answer[col]),
        optional: col >= number.digits.length || col < extraZeros, // zeros that may be left out
        related: column
      });
    }
  }

  // ---- Multiplication ----
  // Zeros at the end of both numbers stand aside to the right and are added to the answer last.
  // One digit left in the multiplier: one answer row with carries on top. Several digits: one
  // partial product per non-zero digit, keys "p<digit index>_<col>", then their sum.
  // Commas are left aside while multiplying: the last digits stand under each other, and the pupil
  // places the comma in the answer. Zeros are added in front if there are too few digits for it.

  function layOutMultiplication(problem, a, b) {
    var product = Number(a.digits) * Number(b.digits);
    var frac = product ? a.frac + b.frac : 0;
    var aZeros = product ? /0*$/.exec(a.digits)[0].length : 0;
    var bZeros = product ? /0*$/.exec(b.digits)[0].length : 0;
    var zeros = aZeros + bZeros;
    var aCore = Number(a.digits) / Math.pow(10, aZeros);
    var aDigits = digitsOf(aCore);
    var bDigits = digitsOf(Number(b.digits) / Math.pow(10, bZeros));
    var answer = makeNumber(String(product), frac);
    var answerDigits = digitsOf(answer.digits);
    var productLength = String(product).length;
    var operandWidth = Math.max(a.digits.length - aZeros, b.digits.length - bZeros) + zeros;
    var width = Math.max(operandWidth, answerDigits.length);
    var single = bDigits.length === 1 || product === 0;
    var aRow = single ? 1 : 0; // the row above is for carries
    var bRow = aRow + 1;
    var resultRow = bRow + 1;
    var col;

    function xOf(col) { return width - col; }
    function addNumber(number, ownZeros, y) {
      var right = zeros - ownZeros;
      digitsOf(number.digits).forEach(function (digit, i) { addGiven(problem, xOf(right + i), y, digit); });
      if (number.frac) problem.commas.push({ x: xOf(right + number.frac), y: y });
    }
    // The two digits that are multiplied: digit i of the first number by digit j of the second.
    function factors(i, j) {
      return [[xOf(zeros + Math.min(i, aDigits.length - 1)), aRow], [xOf(zeros + j), bRow]];
    }
    function addResult(col, kind, related) {
      addCell(problem, 'r' + col, {
        x: xOf(col), y: resultRow, kind: kind, place: col - frac,
        expected: String(answerDigits[col]), optional: false, related: related
      });
    }

    problem.answer = format(trimFraction(answer));
    problem.cols = width + 1;
    addNumber(a, aZeros, aRow);
    addNumber(b, bZeros, bRow);
    addGiven(problem, xOf(operandWidth), bRow, '*');
    problem.lines.push({ y: bRow, from: 0, to: width });

    if (single) {
      var carry = 0;
      for (var i = 0; zeros + i < productLength; i++) {
        col = zeros + i;
        if (i > 0 && i < aDigits.length) addMark(problem, 'carry', col, col - frac, xOf(col), carry, factors(i - 1, 0));
        if (!product) startStage(problem, 'zero', 0);
        else if (i < aDigits.length) {
          startStage(problem, 'column', col - frac, { col: col, terms: [aDigits[i], bDigits[0]] });
        }
        addResult(col, 'result', factors(i, 0));
        carry = Math.floor(((aDigits[i] || 0) * bDigits[0] + carry) / 10);
      }
    } else {
      var widest = 0;
      var partialRows = [];
      bDigits.forEach(function (digit, j) {
        if (digit === 0) return; // a zero row is not written; the next one shifts further left
        partialRows.push(resultRow);
        startStage(problem, 'partial', 0, { digit: digit });
        digitsOf(aCore * digit).forEach(function (value, i) {
          var col = zeros + j + i;
          widest = Math.max(widest, col + 1);
          addCell(problem, 'p' + j + '_' + col, {
            x: xOf(col), y: resultRow, kind: 'partial', place: col - frac, expected: String(value),
            optional: false, related: factors(i, j)
          });
        });
        resultRow++;
      });
      addGiven(problem, xOf(widest), resultRow - 1, '+');
      problem.lines.push({ y: resultRow - 1, from: 0, to: width });
      startStage(problem, 'sum', 0);
      for (col = zeros; col < productLength; col++) {
        addResult(col, 'sum', partialRows.map(function (y) { return [xOf(col), y]; }));
      }
    }
    if (zeros) startStage(problem, 'zeros', 0);
    for (col = zeros - 1; col >= 0; col--) addResult(col, 'zeros', [[xOf(col), aRow], [xOf(col), bRow]]);
    if (productLength < answerDigits.length) startStage(problem, 'leading', 0);
    for (col = productLength; col < answerDigits.length; col++) addResult(col, 'leading', []);
    if (frac) {
      problem.comma = { after: 'r' + frac, from: problem.steps.length };
      startStage(problem, 'comma', 0);
    }
    problem.rows = resultRow + 1;
  }

  // ---- Division "kutochkom" ----
  // Dividend on the left, divisor behind the bar, quotient under the divisor. Keys: "q<i>"
  // quotient digit, "p<y>_<x>" product to subtract, "d<y>_<x>" difference and brought-down digits,
  // "z<x>" zero added to the dividend.
  // A decimal divisor is made whole first: the example as given stands in a row above, the division
  // itself has both commas moved. The pupil places the comma in the quotient. After the last digit of
  // the dividend zeros are brought down until nothing is left or there are enough digits.

  function layOutDivision(problem, a, b) {
    var divisor = String(Number(b.digits));
    var divideBy = Number(divisor);
    var number = b.frac > a.frac ? makeNumber(a.digits + zeros(b.frac - a.frac), 0)
      : makeNumber(a.digits, a.frac - b.frac);
    var dividend = number.digits;
    var length = dividend.length;
    var whole = length - number.frac; // digits before the comma
    var limit = problem.places && Math.max(problem.places, number.frac);
    var top = 0; // row of the dividend
    if (b.frac) {
      problem.moved = { a: format(number), b: divisor };
      top = 1;
      addMovedFrom(problem, a, b);
    }

    // Is there another digit to divide after column `end`, when `rest` is left?
    function goesOn(end, rest) {
      return end < length || (limit > 0 && rest > 0 && end - whole < limit);
    }

    // First part of the dividend that the divisor fits into (all of the whole part if it never fits).
    var wholeLength = String(Math.floor(Number(dividend.slice(0, whole)) / divideBy)).length;
    var end = whole - wholeLength + 1; // x of the last digit in use
    var current = Number(dividend.slice(0, end));

    // Zeros that the dividend itself needs before the first subtraction: "3 : 4" becomes "3,0 : 4".
    var n = end;
    for (var taken = current; taken < divideBy && goesOn(n, taken); n++) {
      taken = taken * 10 + Number(dividend[n] || 0);
    }
    n = Math.max(n, length);

    dividend.split('').forEach(function (digit, i) { addGiven(problem, 1 + i, top, digit); });
    if (number.frac) problem.commas.push({ x: whole, y: top });
    else if (n > length) problem.commas.push({ x: whole, y: top, with: 'z' + (whole + 1) });
    var divisorSquares = divisor.split('').map(function (digit, i) {
      addGiven(problem, n + 1 + i, top, digit);
      return [n + 1 + i, top];
    });
    var currentSquares = [];
    for (var x = 1; x <= end; x++) currentSquares.push([x, top]);
    var row = top; // row where the current number is written
    var quotient = '';
    var commaFrom = -1;

    // Writes a number that ends in column `end` of the current row; returns its squares.
    function addNumber(prefix, value, kind, leftToRight, related) {
      var digits = String(value).split('');
      var squares = digits.map(function (_, k) { return [end - digits.length + 1 + k, row]; });
      var order = digits.map(function (_, k) { return leftToRight ? k : digits.length - 1 - k; });
      order.forEach(function (k) {
        var x = squares[k][0];
        addCell(problem, prefix + row + '_' + x, {
          x: x, y: row, kind: kind, place: whole - x, expected: digits[k],
          optional: kind === 'difference' && value === 0, // "0" before a brought-down digit
          related: related || [[x, row - 2], [x, row - 1]]
        });
      });
      return squares;
    }

    // One stage for each digit of the quotient. From the second on it starts with the digit that is
    // brought down, and the comma is due just before that.
    startStage(problem, 'divide', wholeLength - 1);
    for (var i = 0; ; i++) {
      var digit = Math.floor(current / divideBy);
      var more = goesOn(end, current - digit * divideBy);
      quotient += digit;
      Object.assign(problem.stages[problem.stages.length - 1], { from: currentSquares, divisor: divisor });
      addCell(problem, 'q' + i, {
        x: n + 1 + i, y: top + 1, kind: 'quotient', place: wholeLength - 1 - i, expected: String(digit), optional: false,
        related: currentSquares.concat(divisorSquares)
      });
      // For a zero in the quotient nothing is subtracted, the next digit is just taken.
      if (digit > 0 || (row === top && !more)) {
        var start = end - String(current).length + 1;
        row++;
        addGiven(problem, start - 1, row, '-');
        problem.lines.push({ y: row, from: start, to: end });
        // A one-digit divisor gives a times-table fact, written as it is read. A longer divisor
        // is multiplied digit by digit from the ones.
        addNumber('p', digit * divideBy, 'product', divisor.length === 1,
          [[n + 1 + i, top + 1]].concat(divisorSquares));
        row++;
        current -= digit * divideBy;
        currentSquares = addNumber('d', current, more ? 'difference' : 'remainder', false);
      }
      if (!more) break;
      if (end === whole) {
        commaFrom = problem.steps.length;
        startStage(problem, 'comma', 0);
      }
      startStage(problem, 'divide', wholeLength - 2 - i);
      var added = end >= length; // a zero that the dividend does not have
      var next = added ? 0 : Number(dividend[end]);
      end++;
      if (row > top) {
        addCell(problem, 'd' + row + '_' + end, {
          x: end, y: row, kind: added ? 'bringZero' : 'bring', place: whole - end, expected: String(next),
          optional: current === 0 && next === 0 && end < length,
          related: added ? [] : [[end, top]]
        });
      } else if (added) {
        addCell(problem, 'z' + end, {
          x: end, y: top, kind: 'appended', place: whole - end, expected: '0', optional: true,
          related: [], skip: 'q' + (i + 1)
        });
      }
      currentSquares = currentSquares.concat([[end, row]]);
      current = current * 10 + next;
    }

    var quotientFrac = end - whole;
    var answer = makeNumber(quotient, quotientFrac);
    problem.endless = problem.places > 0 && current > 0;
    problem.answer = format(problem.endless ? answer : trimFraction(answer)); // 1 : 11 = 0,090...
    if (problem.places) {
      problem.comma = { after: quotientFrac ? 'q' + (wholeLength - 1) : null, from: commaFrom };
    } else {
      problem.remainder = current;
    }
    var right = n + Math.max(divisor.length, quotient.length);
    problem.bar = { x: n, from: top, to: top + 1 };
    problem.lines.push({ y: top, from: n + 1, to: right });
    problem.cols = Math.max(problem.cols, right + 1, end + 1);
    problem.rows = row + 1;
  }

  // The row "1,61 : 0,7 =" above the division "16,1 : 7".
  function addMovedFrom(problem, a, b) {
    var x = 1;
    [[a, ':'], [b, '=']].forEach(function (part) {
      var number = part[0];
      number.digits.split('').forEach(function (digit) { addGiven(problem, x++, 0, digit); });
      if (number.frac) problem.commas.push({ x: x - 1 - number.frac, y: 0 });
      addGiven(problem, x++, 0, part[1]);
    });
    problem.cols = x;
  }

  // ---- Choosing problems ----

  function needsRegrouping(problem) {
    return problem.steps.some(function (key) { return key[0] === 'm'; });
  }

  function greatestDivisor(a, b) { return b ? greatestDivisor(b, a % b) : a; }

  // The digits of a whole number with the comma before the last `frac` of them: 57, 2 -> "0,57".
  function withComma(n, frac) { return format(trimFraction(makeNumber(String(n), frac))); }

  // options: { op, digits: 2..10 (first number), second: 1..4 (digits of the second number, for
  // '*' and ':'), regroup: boolean (for '+' and '-'), remainder: boolean (for ':'),
  // decimals: 0..3 (digits after the comma; for ':' in the quotient, which is then exact),
  // secondDecimal: boolean (for '*' and ':' with decimals) }.
  // rng returns [0, 1).
  function generateProblem(options, rng) {
    rng = rng || Math.random;
    var decimals = Math.min(options.decimals || 0, options.digits);
    function between(min, max) { return min + Math.floor(rng() * (max - min + 1)); }
    function withDigits(count) { return between(Math.pow(10, count - 1), Math.pow(10, count) - 1); }

    if (options.op === '*' || options.op === ':') {
      var secondDigits = Math.min(options.second, options.digits);
      for (;;) {
        var first = withDigits(options.digits);
        var other = withDigits(secondDigits);
        if (other < 2) continue;
        if (decimals) {
          var otherFrac = options.secondDecimal ? between(1, Math.min(secondDigits, 2)) : 0;
          if (otherFrac && other % 10 === 0) continue;
          if (options.op === '*') {
            if (first % 10 === 0) continue;
            return createProblem('*', withComma(first, decimals), withComma(other, otherFrac));
          }
          // The quotient gets some of its digits from the dividend and the others from added zeros.
          var firstFrac = between(0, Math.min(decimals, options.digits - otherFrac));
          var scale = Math.pow(10, decimals - firstFrac);
          first -= first % (other / greatestDivisor(other, scale));
          if (String(first).length !== options.digits || first * scale / other % 10 === 0) continue;
          if (firstFrac + otherFrac && first % 10 === 0) continue;
          return createProblem(':', withComma(first, firstFrac + otherFrac), withComma(other, otherFrac),
            decimals);
        }
        if (options.op === '*') return createProblem('*', first, other);
        if (!options.remainder) first -= first % other;
        if (String(first).length !== options.digits || first < other) continue;
        if ((first % other > 0) === options.remainder) return createProblem(':', first, other);
      }
    }

    for (;;) {
      var a = '';
      var b = '';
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
        a += x;
        b += y;
      }
      if (decimals) {
        // Often one number has fewer digits after the comma, to practise comma under comma.
        var cut = between(0, decimals - 1);
        var cutFirst = rng() < 0.5;
        a = withComma(a.slice(0, a.length - (cutFirst ? cut : 0)) || '0', decimals - (cutFirst ? cut : 0));
        b = withComma(b.slice(0, b.length - (cutFirst ? 0 : cut)) || '0', decimals - (cutFirst ? 0 : cut));
        if (Math.max(parseNumber(a).frac, parseNumber(b).frac) !== decimals) continue;
      }
      if (options.op === '-' && !isLess(parseNumber(b), parseNumber(a))) continue;
      var problem = createProblem(options.op, a, b);
      if (needsRegrouping(problem) === options.regroup) return problem;
    }
  }

  // Most digits that can be typed into the first (0) or second (1) number.
  function digitLimit(op, field) { return LIMITS[op][op === '*' ? 0 : field]; }

  function isTooLong(op, a, b, allowed) {
    var lengths = [a.digits.length, b.digits.length];
    if (op === '*') lengths.sort(function (x, y) { return y - x; });
    return lengths.some(function (length, i) { return length > Math.max(LIMITS[op][i], allowed); });
  }

  // The user's own numbers, as typed. Returns { problem } or
  // { error: 'empty' | 'tooLong' | 'negative' | 'zeroDivisor' }.
  // allowed: a length that is accepted even if the operation has a lower limit.
  function ownProblem(op, aText, bText, places, allowed) {
    var a = readOperand(op, aText);
    var b = readOperand(op, bText);
    if (!a || !b) return { error: 'empty' };
    if (isTooLong(op, a, b, allowed || 0)) return { error: 'tooLong' };
    if (op === '-' && isLess(a, b)) return { error: 'negative' };
    if (op === ':' && isZero(b)) return { error: 'zeroDivisor' };
    return { problem: createProblem(op, format(a), format(b), places) };
  }

  // ---- Topics by grade ----
  // Each is a level under the name that a pupil knows from school. `settings` has only what matters for
  // the operation; the other settings stay as they are.

  function topic(id, grade, op, settings) {
    return { id: id, grade: grade, settings: Object.assign({ op: op }, settings) };
  }
  var TOPICS = [
    topic('add', '4', '+', { digits: 5, decimals: 0, regroup: true }),
    topic('subtract', '4', '-', { digits: 5, decimals: 0, regroup: true }),
    topic('multiply1', '4', '*', { digits: 4, second: 1, decimals: 0 }),
    topic('multiply2', '4', '*', { digits: 3, second: 2, decimals: 0 }),
    topic('divide1', '4', ':', { digits: 4, second: 1, decimals: 0, remainder: false }),
    topic('divideRest', '4', ':', { digits: 4, second: 1, decimals: 0, remainder: true }),
    topic('divide2', '4', ':', { digits: 5, second: 2, decimals: 0, remainder: false }),
    topic('multiply3', '5', '*', { digits: 4, second: 3, decimals: 0 }),
    topic('divide3', '5', ':', { digits: 6, second: 3, decimals: 0, remainder: false }),
    topic('addDecimals', '5', '+', { digits: 4, decimals: 2, regroup: true }),
    topic('subtractDecimals', '5', '-', { digits: 4, decimals: 2, regroup: true }),
    topic('multiplyDecimals', '5', '*', { digits: 3, second: 2, decimals: 1, secondDecimal: true }),
    topic('divideDecimalByWhole', '5', ':', { digits: 4, second: 1, decimals: 2, secondDecimal: false }),
    topic('divideByDecimal', '5', ':', { digits: 4, second: 2, decimals: 1, secondDecimal: true }),
    topic('subtractLong', '6', '-', { digits: 6, decimals: 3, regroup: true }),
    topic('multiplyLong', '6', '*', { digits: 4, second: 3, decimals: 2, secondDecimal: true }),
    topic('divideLong', '6', ':', { digits: 5, second: 2, decimals: 3, secondDecimal: true })
  ];

  // The topic that these settings are, or null.
  function topicOf(settings) {
    return TOPICS.find(function (topic) {
      return Object.keys(topic.settings).every(function (name) { return topic.settings[name] === settings[name]; });
    }) || null;
  }

  // ---- Session ----

  function createSession(problem) {
    return {
      problem: problem, values: {},
      wrong: {},  // cells marked by the last check
      erased: {}, // marked cells that were erased and wait for a new digit
      comma: null,       // key of the cell that the pupil's comma follows
      commaWrong: false, // found by the last check
      commaLast: false,  // the comma was the last thing entered, so Backspace removes it
      active: problem.steps[0], solved: false
    };
  }

  // Has the pupil entered anything that would be lost with this example?
  function hasWork(session) {
    return !session.solved && (Object.keys(session.values).length > 0 || session.comma !== null);
  }

  // Place of the active cell in the writing order; a cell that is not needed sits between steps.
  function stepIndex(session) {
    var steps = session.problem.steps;
    var cells = session.problem.cells;
    var key = session.active;
    while (cells[key].then) key = cells[key].then;
    return steps.indexOf(key) - (key === session.active ? 0 : 0.5);
  }

  // Next cell in school order that still needs attention; cells already filled in are skipped,
  // so correcting one digit does not make the child retype the rest.
  function nextCell(session) {
    var problem = session.problem;
    var here = stepIndex(session);
    var then = problem.cells[session.active].then;
    if (then && problem.cells[then].then && !session.values[then]) return then; // zeros at the end
    var later = problem.steps.filter(function (_, i) { return i > here; });
    function isWrong(key) { return session.wrong[key]; }
    function isEmpty(key) { return !session.values[key]; }
    function isNeeded(key) { return isWrong(key) || (isEmpty(key) && !problem.cells[key].optional); }
    return later.find(isWrong) || later.find(isEmpty) || problem.steps.find(isNeeded) || session.active;
  }

  // ---- The pupil's comma ----

  function canHoldComma(problem, key) {
    return Boolean(problem.comma) && key[0] === (problem.op === ':' ? 'q' : 'r');
  }

  // The cell that gets the comma typed now, or null. In a product it is the right edge of the cell
  // at the cursor: digits are written from right to left. A quotient is written from left to right:
  // the comma follows its last digit, or the digit at the cursor.
  function commaTarget(session) {
    var problem = session.problem;
    if (!problem.comma) return null;
    if (problem.op === '*') {
      var key = session.active.replace(/^m/, 'r');
      return canHoldComma(problem, key) ? key : null;
    }
    var here = stepIndex(session);
    return problem.steps.filter(function (key, i) {
      return i <= here && key[0] === 'q' && session.values[key];
    }).pop() || null;
  }

  // The same place again removes the comma.
  function toggleComma(session) {
    var target = commaTarget(session);
    if (!target) return false;
    session.comma = session.comma === target ? null : target;
    session.commaLast = session.comma !== null;
    session.commaWrong = false;
    return true;
  }

  function removeComma(session) {
    session.comma = null;
    session.commaLast = false;
    session.commaWrong = false;
  }

  // Is it time for the comma, and it is not there?
  function needsComma(session) {
    var comma = session.problem.comma;
    if (!comma || !comma.after || session.comma) return false;
    return stepIndex(session) >= comma.from || isWritten(session);
  }

  // Are all the digits there?
  function isWritten(session) {
    return session.problem.steps.every(function (key) {
      return session.values[key] || session.problem.cells[key].optional;
    });
  }

  // input: '0'..'9', ',' or '.'. Both are the comma, but where a borrow dot can stand '.' is the
  // dot; ',' is too if the numbers are whole. There '9' is a 9 and '0' a 10 (one key, because '1' is the
  // dot); a dot and a 10 in the same cell are kept both, until the next key. Returns true if it was accepted.
  function type(session, input) {
    if (session.solved) return false;
    var inBorrow = session.problem.cells[session.active].kind === 'borrow';
    if (inBorrow && (input === '.' || input === '1' || (input === ',' && !isDecimal(session.problem)))) {
      input = borrowMark(session, '1', '10');
    } else if (inBorrow && input === '0') {
      input = borrowMark(session, '10', '1');
    } else if (inBorrow && input === '9') {
      // written as it is
    } else if (input === ',' || input === '.') {
      return toggleComma(session);
    } else if (inBorrow || !/^[0-9]$/.test(input)) {
      return false;
    }
    session.commaLast = false;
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

  // The mark to write: with the other one that is already there, unless that has been marked as wrong.
  // If both are there, the new one replaces them: otherwise a dot made by mistake could not be typed over.
  function borrowMark(session, mark, other) {
    var written = session.values[session.active];
    return !session.wrong[session.active] && written === other ? '.10' : mark;
  }

  function erase(session) {
    if (session.solved) return;
    if (!session.values[session.active] && session.comma === session.active) removeComma(session);
    delete session.values[session.active];
    if (session.wrong[session.active]) session.erased[session.active] = true;
    delete session.wrong[session.active];
  }

  // Backspace: erase this cell, or step back and erase the previous one if this is empty.
  function backspace(session) {
    if (session.solved) return;
    if (session.commaLast || (session.comma === session.active && !session.values[session.active])) {
      return removeComma(session);
    }
    if (!session.values[session.active]) {
      var previous = Math.ceil(stepIndex(session)) - 1;
      if (previous >= 0) session.active = session.problem.steps[previous];
    }
    erase(session);
  }

  function select(session, key) {
    if (!(key in session.problem.cells)) return false;
    session.active = key;
    session.commaLast = false;
    return true;
  }

  // Left and right stay in the row. Up and down prefer the same column, then the closest cell.
  function move(session, direction) {
    var cells = session.problem.cells;
    var from = cells[session.active];
    if (direction === 'down' && from.skip) return select(session, from.skip);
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
    if (cell.accepts) return Boolean(value) && !cell.accepts.includes(value);
    return Boolean(value) && value !== cell.expected && !(value === '0' && !cell.expected);
  }

  // Marks wrong cells and moves the cursor to the first cell to fix. A misplaced comma is found
  // separately: comma is 'wrong', 'missing' (only when all digits are right) or ''.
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
    var digitsRight = !wrong.length && !missing.length;
    var after = problem.comma && problem.comma.after;
    session.commaWrong = session.comma !== null && session.comma !== after;
    session.commaLast = false;
    var comma = session.commaWrong ? 'wrong' : digitsRight && after && !session.comma ? 'missing' : '';
    session.solved = digitsRight && !comma;
    if (!digitsRight) session.active = (wrong.length ? wrong : missing)[0];
    return { solved: session.solved, wrong: wrong, missing: missing, comma: comma };
  }

  // ---- The list of stages ----

  // What the pupil has worked out in a stage, or null if it is not written. Made only of printed
  // digits and of what the pupil wrote, never of expected digits: a right calculation next to a wrong
  // digit would give the mistake away before the check. Returns { form, left, right }; form is
  //   'equals'  7 + 6 = 13, with the carry marks
  //   'written' a mark was skipped, so an equation would look wrong: only what was written below
  //   'taken'   a digit of the quotient
  //   'number'  a partial product or a sum
  function calculate(session, stage) {
    var problem = session.problem;
    var values = session.values;
    var digits = stage.keys.map(function (key) { return values[key] || ''; }).reverse().join('');
    if (stage.kind === 'column') return calculateColumn(session, stage);
    if (stage.kind === 'partial' || stage.kind === 'sum') return digits ? { form: 'number', left: '', right: digits } : null;
    if (stage.kind === 'zero') {
      return digits ? { form: 'equals', left: problem.a + SIGNS['*'] + problem.b, right: digits } : null;
    }
    if (stage.kind !== 'divide') return null;
    var taken = values[stage.keys.find(function (key) { return key[0] === 'q'; })];
    if (!taken) return null;
    var current = stage.from.map(function (xy) { return textAt(session, xy[0], xy[1]); }).join('');
    return { form: 'taken', left: (current.replace(/^0+(?=\d)/, '') || '0') + SIGNS[':'] + stage.divisor, right: taken };
  }

  function calculateColumn(session, stage) {
    var op = session.problem.op;
    var cells = session.problem.cells;
    var values = session.values;
    var inKey = 'm' + stage.col;        // carried into this column or borrowed from it
    var outKey = 'm' + (stage.col + 1); // what this column gave to the next one
    var extraKey = 'r' + (stage.col + 1); // the first digit of the answer, which has no mark
    var digit = values['r' + stage.col];
    if (!digit) return null;
    var terms = stage.terms.slice();
    function markAt(key) { return op === '-' ? Number(isLent(values[key])) : Number(values[key] || 0); }
    var markIn = markAt(inKey);
    var markOut = markAt(outKey);
    var skipped = [inKey, outKey].some(function (key) {
      return cells[key] && cells[key].expected && !(op === '-' ? markAt(key) : values[key]);
    });
    if (op === '-') {
      var top = terms[0] + 10 * markOut - markIn;
      terms[1] = terms[1] || 0;
      if (top < terms[1]) skipped = true;
      if (!skipped) terms[0] = top;
      return { form: skipped ? 'written' : 'equals', left: terms.join(SIGNS[op]), right: digit };
    }
    if (op === '+' && terms.length < 2 && !markIn) terms.push(0);
    if (stage.keys.includes(extraKey)) markOut = Number(values[extraKey] || 0);
    return {
      form: skipped ? 'written' : 'equals',
      left: terms.join(SIGNS[op]) + (markIn ? SIGNS['+'] + markIn : ''),
      right: (markOut && !skipped ? markOut : '') + digit
    };
  }

  // The digit in a square, printed or written by the pupil. A zero that need not be added counts.
  function textAt(session, x, y) {
    var cells = session.problem.cells;
    function isHere(item) { return item.x === x && item.y === y; }
    var given = session.problem.givens.find(isHere);
    var key = Object.keys(cells).find(function (name) { return isHere(cells[name]); });
    if (given) return given.text;
    return session.values[key] || (cells[key].kind === 'appended' ? '0' : '');
  }

  // Index of the stage the pupil is at; stages.length stands for the check.
  function currentStage(session) {
    var stages = session.problem.stages;
    var comma = stages.findIndex(function (stage) { return stage.kind === 'comma'; });
    var anyWrong = Object.keys(session.wrong).length > 0;
    if (session.solved) return stages.length;
    if (!anyWrong && comma >= 0 && (session.commaWrong || needsComma(session))) return comma;
    if (!anyWrong && session.values[session.active] && isWritten(session)) return stages.length;
    var key = session.active;
    while (session.problem.cells[key].then) key = session.problem.cells[key].then;
    return stages.findIndex(function (stage) { return stage.keys.includes(key); });
  }

  // The list for the pupil: { now, stages: [{ kind, place, digit, state, calculation }] } with the
  // check as the last one. state: 'done', 'now', 'next' or 'again' (the last check found a mistake).
  // `calculation` is set only for 'done'.
  function progress(session) {
    var now = currentStage(session);
    function stateOf(stage, i) {
      if (session.solved) return 'done';
      if (i === now) return 'now';
      if (stage.kind === 'comma') return session.commaWrong ? 'again' : session.comma ? 'done' : 'next';
      if (stage.keys.some(function (key) { return session.wrong[key]; })) return 'again';
      var needed = stage.keys.filter(function (key) { return !session.problem.cells[key].optional; });
      var written = (needed.length ? needed : stage.keys).every(function (key) { return session.values[key]; });
      return written || (!needed.length && i < now) ? 'done' : 'next';
    }
    var stages = session.problem.stages.map(function (stage, i) {
      var state = stateOf(stage, i);
      return {
        kind: stage.kind, place: stage.place, digit: stage.digit, state: state,
        calculation: state === 'done' ? calculate(session, stage) : null
      };
    });
    stages.push({
      kind: 'check', place: 0, digit: undefined,
      state: session.solved ? 'done' : now === stages.length ? 'now' : 'next', calculation: null
    });
    return { now: now, stages: stages };
  }

  // ---- Saving: the example with everything entered in it, and the level settings ----

  // The same state always gives the same text, so texts can be compared to find changes.
  function serialize(session, settings) {
    var problem = session.problem;
    var keys = Object.keys(problem.cells);
    var values = {};
    keys.forEach(function (key) { if (session.values[key]) values[key] = session.values[key]; });
    return JSON.stringify({
      op: problem.op, a: problem.a, b: problem.b, places: problem.places, values: values,
      comma: session.comma, commaWrong: session.commaWrong,
      wrong: keys.filter(function (key) { return session.wrong[key]; }),
      erased: keys.filter(function (key) { return session.erased[key]; }),
      active: session.active, solved: session.solved,
      settings: {
        digits: settings.digits, second: settings.second,
        regroup: settings.regroup, remainder: settings.remainder,
        decimals: settings.decimals, secondDecimal: settings.secondDecimal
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
    var op = OPS.includes(saved.op) ? saved.op : '+';
    return {
      op: op,
      digits: number(saved.digits, 2, LIMITS[op][0], 2),
      second: number(saved.second, 1, 4, 1),
      regroup: saved.regroup !== false,
      remainder: saved.remainder === true,
      decimals: number(saved.decimals, 0, 3, 0),
      secondDecimal: saved.secondDecimal === true
    };
  }

  function parsePlaces(value) {
    return Number.isInteger(value) && value > 0 && value <= MAX_PLACES ? value : 0;
  }

  // Returns null if the saved example itself is unusable; single damaged digits are left out.
  function parseSession(saved) {
    // Earlier versions saved whole numbers, not texts.
    function isNumber(value) { return typeof value === 'string' || Number.isInteger(value); }
    if (!OPS.includes(saved.op) || !isNumber(saved.a) || !isNumber(saved.b)) return null;
    var problem = ownProblem(saved.op, saved.a, saved.b, parsePlaces(saved.places), OLD_LIMIT).problem;
    if (!problem) return null;
    var session = createSession(problem);
    var values = objectOr(saved.values);
    var wrong = Array.isArray(saved.wrong) ? saved.wrong : [];
    var erased = Array.isArray(saved.erased) ? saved.erased : [];
    Object.keys(problem.cells).forEach(function (key) {
      var cell = problem.cells[key];
      var value = values[key];
      if (typeof value === 'string' && (cell.kind === 'borrow' ? BORROW_MARKS : /^[0-9]$/).test(value)) {
        session.values[key] = value;
        if (wrong.includes(key) && isMistake(cell, value)) session.wrong[key] = true;
      } else if (erased.includes(key)) {
        session.erased[key] = true;
      }
    });
    if (Object.keys(problem.cells).includes(saved.comma) && canHoldComma(problem, saved.comma)) {
      session.comma = saved.comma;
      session.commaWrong = saved.commaWrong === true && saved.comma !== problem.comma.after;
    }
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
          var digits = typeof texts[i] === 'string' && /^\d+,?\d*$/.test(texts[i]) ? texts[i] : '';
          return digits.replace(',', '').length <= MAX_LENGTH ? digits : '';
        }),
        places: parsePlaces(own.places),
        field: own.field === 1 ? 1 : 0
      }
    };
  }

  return {
    MAX_LENGTH: MAX_LENGTH,
    MAX_PLACES: MAX_PLACES,
    DEFAULT_PLACES: DEFAULT_PLACES,
    TOPICS: TOPICS,
    topicOf: topicOf,
    digitLimit: digitLimit,
    isDecimal: isDecimal,
    createProblem: createProblem,
    generateProblem: generateProblem,
    needsRegrouping: needsRegrouping,
    ownProblem: ownProblem,
    createSession: createSession,
    hasWork: hasWork,
    isWritten: isWritten,
    canHoldComma: canHoldComma,
    needsComma: needsComma,
    type: type,
    erase: erase,
    backspace: backspace,
    select: select,
    move: move,
    check: check,
    progress: progress,
    serialize: serialize,
    parse: parse,
    parseScreen: parseScreen
  };
})();

if (typeof module !== 'undefined') module.exports = StackyLogic;
