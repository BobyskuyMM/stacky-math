// Checks what is written on a blank sheet: rows with "=", columns with +, − or ×, division with a
// bar. No DOM. Loaded as a plain <script> in the browser and with require() in tests.
//
// The rule that decides every doubtful case: right work is never called wrong. A record is wrong only
// if it is recognised completely and no reading of it is right; anything unfinished, misplaced or
// unusual counts as "not checked". And wrong work is never called right: a record is right only if every
// number in it, also every partial product and every step of a division, is exactly what belongs there.
// Small digits and dots are ignored.
// Numbers are fractions of whole BigInt numbers { n, d }, so nothing is rounded.
var StackyChecker = (function (Sheet) {
  'use strict';

  var MINUS = '\u2212';
  var TIMES = '\u00d7';
  var WIDE = Sheet.COLS - 1;

  // ---- Numbers ----

  function fraction(n, d) { return { n: BigInt(n), d: BigInt(d) }; }
  function isSame(a, b) { return a.n * b.d === b.n * a.d; }
  function calculate(sign, a, b) {
    if (sign === '+') return { n: a.n * b.d + b.n * a.d, d: a.d * b.d };
    if (sign === MINUS) return { n: a.n * b.d - b.n * a.d, d: a.d * b.d };
    if (sign === TIMES) return { n: a.n * b.n, d: a.d * b.d };
    if (b.n === 0n) return null;
    return b.n < 0n ? { n: -a.n * b.d, d: -a.d * b.n } : { n: a.n * b.d, d: a.d * b.n };
  }

  function power(count) { return 10n ** BigInt(count); }

  // Digits of a fraction that is not negative: { whole, rest }, at most `count` after the comma;
  // `exact` = nothing is left.
  function expand(value, count) {
    var whole = value.n / value.d;
    var left = value.n % value.d;
    var rest = '';
    while (left && rest.length < count) {
      left *= 10n;
      rest += left / value.d;
      left %= value.d;
    }
    return { whole: String(whole), rest: rest, exact: left === 0n };
  }

  // A decimal that has been rounded, like 2 : 3 = 0,67.
  function isRounded(value, written) {
    if (value.n < 0n || written.value.n < 0n || expand(value, 60).exact) return false;
    var scale = power(written.rest.length);
    return (value.n * scale * 2n + value.d) / (value.d * 2n) === BigInt(written.whole + written.rest);
  }

  function isWritten(cell) { return Boolean(cell && cell.text && !cell.small); }

  // The number in the squares from..to of row y: { value, whole, rest, hasComma, places }, or null if it
  // is not one number. places: [{ x, power }], the digits from left to right; power 0 = ones.
  function readNumber(cells, y, from, to) {
    var digits = '';
    var columns = [];
    var comma = -1;
    for (var x = from; x <= to; x++) {
      var cell = cells[x + ',' + y];
      if (!isWritten(cell)) return null;
      if (/\d/.test(cell.text)) {
        digits += cell.text;
        columns.push(x);
      } else if (cell.text !== ',') {
        return null;
      }
      if (cell.comma || cell.text === ',') {
        if (comma >= 0) return null;
        comma = digits.length;
      }
    }
    if (!digits || comma === 0) return null;
    var hasComma = comma >= 0 && comma < digits.length;
    var whole = hasComma ? digits.slice(0, comma) : digits;
    return {
      y: y, from: from, to: to, whole: whole, rest: hasComma ? digits.slice(comma) : '', hasComma: hasComma,
      commaAt: hasComma ? columns[comma - 1] : null,
      value: fraction(digits, power(digits.length - whole.length)),
      places: columns.map(function (x, i) { return { x: x, digit: digits[i], power: whole.length - 1 - i }; })
    };
  }

  function keysOf(number) {
    return number.places.map(function (place) { return place.x + ',' + number.y; });
  }

  // ---- A written result against the right one ----

  function withoutZeros(text) { return text.replace(/^0+(?=.)/, ''); }

  // Returns { state: 'right' }, { state: 'unfinished' } or { state: 'wrong', wrong: [keys], comma: key }.
  // value: not negative and a finite decimal; scale: most digits after the comma it may be written with.
  function compare(number, value, scale) {
    if (isSame(number.value, value)) return { state: 'right' };
    var right = expand(value, scale);
    var full = right.rest.padEnd(scale, '0');
    var all = withoutZeros(right.whole + full);
    var written = withoutZeros(number.whole + number.rest);
    var readings = [all, withoutZeros(right.whole + right.rest)];
    // The zeros at the end may be written last.
    for (var cut = all; /.0$/.test(cut);) readings.push(cut = cut.slice(0, -1));
    if (!number.hasComma) {
      // Still being written, from either side, or the comma is missing.
      if (readings.some(function (text) {
        return text.startsWith(written) || text.endsWith(number.whole);
      }) || (right.whole + full).startsWith(number.whole)) return { state: 'unfinished' };
    } else {
      var restFits = full.startsWith(number.rest) || withoutEnd(number.rest) === right.rest;
      if (restFits && right.whole.length > number.whole.length && right.whole.endsWith(number.whole)) {
        return { state: 'unfinished' };
      }
      if (number.whole === right.whole && full.startsWith(number.rest)) return { state: 'unfinished' };
      if (readings.includes(written)) return { state: 'wrong', wrong: [], comma: number.commaAt + ',' + number.y };
    }
    // Without a comma the last digit stands for the last place.
    var shift = number.hasComma ? 0 : scale;
    var wrong = number.places.filter(function (place) {
      var at = place.power - shift;
      var expected = at >= 0 ? right.whole[right.whole.length - 1 - at] || '0' : full[-at - 1] || '0';
      return place.digit !== expected;
    }).map(function (place) { return place.x + ',' + number.y; });
    return { state: 'wrong', wrong: wrong.length ? wrong : keysOf(number), comma: null };
  }

  function withoutEnd(text) { return text.replace(/0+$/, ''); }

  // ---- The page ----
  // `taken` are squares of a division: they are not read in any other way. `used` are squares of records
  // that were checked, `records` is [{ right, keys, wrong, commas }]: squares of the record (the last one is
  // the end of the answer), of wrong digits and of digits with a misplaced comma.

  // The sign · is read as ×.
  function withOneTimesSign(cells) {
    var copy = Object.assign({}, cells);
    Object.keys(copy).forEach(function (key) {
      if (copy[key].text === Sheet.TIMES_DOT) copy[key] = Object.assign({}, copy[key], { text: TIMES });
    });
    return copy;
  }

  function check(cells) {
    cells = withOneTimesSign(cells);
    var page = { cells: cells, taken: {}, used: {}, records: [] };
    findBars(page).forEach(function (bar) { checkDivision(page, bar); });
    checkColumns(page);
    for (var y = 0; y < Sheet.ROWS; y++) checkRow(page, y);
    return {
      records: page.records,
      checked: page.records.length,
      mistakes: page.records.filter(function (record) { return !record.right; }).length,
      // Is there anything that was not checked?
      rest: Object.keys(cells).some(function (key) { return isWritten(cells[key]) && !page.used[key]; })
    };
  }

  function addRecord(page, keys, wrong, commas) {
    keys.forEach(function (key) { page.used[key] = true; });
    page.records.push({ right: !wrong.length && !commas.length, keys: keys, wrong: wrong, commas: commas });
  }

  function unique(keys) { return Array.from(new Set(keys)); }

  // ---- Columns ----

  // Lines drawn under the squares: [{ y, from, to }] from the top of the page.
  function findLines(page) {
    var lines = [];
    for (var y = 0; y < Sheet.ROWS; y++) {
      for (var x = 0; x < Sheet.COLS; x++) {
        if (!(page.cells[x + ',' + y] || {}).under) continue;
        var from = x;
        while ((page.cells[x + 1 + ',' + y] || {}).under) x++;
        lines.push({ y: y, from: from, to: x });
      }
    }
    return lines;
  }

  function checkColumns(page) {
    var done = []; // lines under partial products, already checked with the multiplication: { y, from, to }
    findLines(page).forEach(function (line) {
      if (done.some(function (one) { return one.y === line.y && line.from <= one.to && line.to >= one.from; })) return;
      var column = Sheet.columnAt(page.cells, line.y, line.from, line.to);
      if (column.rows.length < 2 || column.division || isTaken(page, column.rows)) return;
      var numbers = column.rows.map(function (row) { return readRow(page, row); });
      var answer = Sheet.numberInRow(page.cells, line.y + 1, column.from, column.to);
      if (numbers.includes(null) || !answer || !answer.plain || isTaken(page, [answer])) return;
      if (column.rows.concat(answer).some(function (row) { return hasThousands(page, row); })) return;
      answer.number = readRow(page, answer);
      if (!answer.number) return;
      if (signOf(column) === TIMES) checkMultiplication(page, column, numbers, answer, done);
      else checkSum(page, column, numbers, answer);
    });
  }

  function isTaken(page, rows) {
    return rows.some(function (row) {
      for (var x = row.from; x <= row.to; x++) if (page.taken[x + ',' + row.y]) return true;
      return false;
    });
  }

  // Is there a number apart by one empty square, so that both may be one: "1 500"?
  function isThousands(page, y, x) {
    function isDigit(x) { var cell = page.cells[x + ',' + y]; return isWritten(cell) && /\d/.test(cell.text); }
    var before = 0; // digits
    while (isDigit(x - 1 - before)) before++;
    if (isWritten(page.cells[x + ',' + y]) || before < 1 || before > 3) return false;
    return isDigit(x + 1) && isDigit(x + 2) && isDigit(x + 3) &&
      // A comma takes no square, so the decimals of "1 234,5" follow the third digit at once.
      (!isDigit(x + 4) || Boolean(page.cells[x + 3 + ',' + y].comma || page.cells[x + 4 + ',' + y].left));
  }

  function hasThousands(page, row) {
    return isThousands(page, row.y, row.from - 1) || isThousands(page, row.y, row.to + 1);
  }

  function readRow(page, row) { return readNumber(page.cells, row.y, row.from, row.to); }

  // The sign nearest to the line.
  function signOf(column) {
    return column.rows.map(function (row) { return row.sign; }).filter(Boolean).pop() || '';
  }

  // Keys of a row with its sign.
  function rowKeys(page, row) {
    var keys = [];
    for (var x = row.from; x <= row.to; x++) keys.push(x + ',' + row.y);
    if (!row.sign) return keys;
    for (x = row.from - 1; x >= 0; x--) {
      if (!isWritten(page.cells[x + ',' + row.y])) continue;
      keys.push(x + ',' + row.y);
      break;
    }
    return keys;
  }

  function columnKeys(page, column, rows) {
    return column.rows.concat(rows).reduce(function (all, row) { return all.concat(rowKeys(page, row)); }, []);
  }

  function scaleOf(numbers) {
    return Math.max.apply(null, numbers.map(function (number) { return number.rest.length; }));
  }

  // Can the top row be carry digits written large? They never stand above the last digit.
  function isCarries(row, number, next) { return !row.sign && !number.hasComma && row.to < next.to; }

  // Are these the digits carried in a + b, each above the column it is added to? In subtraction only 1 is
  // possible, and its place is not checked.
  function areCarries(carries, a, b, sign) {
    if (sign !== '+') return /^1+$/.test(carries.whole);
    function digitAt(number, x) {
      var place = number.places.find(function (one) { return one.x === x; });
      return place ? Number(place.digit) : 0;
    }
    var carried = 0;
    var expected = {};
    for (var x = Math.max(a.to, b.to); x >= Math.min(a.from, b.from, carries.from); x--) {
      expected[x] = carried;
      carried = digitAt(a, x) + digitAt(b, x) + carried > 9 ? 1 : 0;
    }
    return carries.places.every(function (place) { return Number(place.digit) === expected[place.x]; });
  }

  // All ways to read the numbers above the line: the top one may be carry digits written large, or the
  // number of the exercise.
  function sumReadings(column, numbers) {
    var signs = column.rows.map(function (row) { return row.sign; });
    var known = signs.filter(Boolean);
    function total(from) {
      var value = numbers[from].value;
      for (var i = from + 1; i < numbers.length; i++) value = calculate(signs[i] || sign, value, numbers[i].value);
      return { value: value, scale: scaleOf(numbers.slice(from)) };
    }
    var sign = known[0];
    if (!sign) return [];
    var last = numbers.length - 1;
    if (last === 1) return [total(0)];
    var allPlus = known.every(function (one) { return one === '+'; });
    var complete = allPlus || signs.slice(1).every(Boolean);
    var readings = complete ? [total(0)] : [];
    for (var from = 1; from < last; from++) {
      if (allPlus || signs.slice(from + 1).every(Boolean)) readings.push(total(from));
    }
    if (!complete) readings.unsure = true;
    return readings;
  }

  function checkSum(page, column, numbers, answer) {
    if (column.rows.some(function (row) { return row.sign === TIMES; })) return;
    var readings = sumReadings(column, numbers);
    if (!readings.length || readings.some(function (reading) { return reading.value.n < 0n; })) return;
    var results = readings.map(function (reading) { return compare(answer.number, reading.value, reading.scale); });
    var keys = columnKeys(page, column, [answer]);
    var states = results.map(function (result) { return result.state; });
    if (states.includes('right')) {
      // Right only without the top number: perhaps it was forgotten. And what looks like carry digits must
      // be the right ones, even if the sum comes out with them as a number.
      var maybeCarries = numbers.length === 3 && isCarries(column.rows[0], numbers[0], column.rows[1]) &&
        /^[012]+$/.test(numbers[0].whole);
      if (maybeCarries ? states[states.length - 1] === 'right' && areCarries(numbers[0], numbers[1], numbers[2], column.sign)
        : results[0].state === 'right' && !readings.unsure) addRecord(page, keys, [], []);
      return;
    }
    if (states.includes('unfinished') || readings.unsure || !isAligned(numbers, answer.number)) return;
    if (isProductAbove(page, column, answer.number)) return;
    addResult(page, keys, results);
  }

  // Whole numbers that do not end in one column: perhaps partial products, or steps of a division without
  // its bar, so it is not clear what was meant.
  function isAligned(numbers, answer) {
    return numbers.some(function (number) { return number.hasComma; }) ||
      numbers.every(function (number) { return number.to === answer.to; });
  }

  // Is this the product of the factors higher up, or a part of it still being written? Then the numbers
  // above the line are partial products, apart from their factors because of an empty row or a missing line.
  function isProductAbove(page, column, number) {
    for (var y = column.rows[0].y - 1; y > 0; y--) {
      var second = Sheet.numberInRow(page.cells, y, column.from, column.to);
      if (!second || second.sign !== TIMES) continue;
      var first = Sheet.numberInRow(page.cells, y - 1, column.from, column.to) ||
        (y > 1 && Sheet.numberInRow(page.cells, y - 2, column.from, column.to));
      var a = first && readRow(page, first);
      var b = readRow(page, second);
      if (!a || !b) return false;
      var product = String(BigInt(a.whole + a.rest) * BigInt(b.whole + b.rest));
      var written = withoutZeros(number.whole + number.rest);
      return product.startsWith(written) || product.endsWith(number.whole + number.rest) ||
        withoutEnd(product).endsWith(withoutEnd(written)) || core(number) === BigInt(withoutEnd(product) || '0');
    }
    return false;
  }

  // Marks what is wrong in every reading, or else what is wrong in the first one.
  function addResult(page, keys, results) {
    var common = results[0].wrong.filter(function (key) {
      return results.every(function (result) { return result.wrong.includes(key); });
    });
    var commas = results[0].comma ? [results[0].comma] : [];
    addRecord(page, keys, common.length || commas.length ? common : keysOfAnswer(results), commas);
  }

  function keysOfAnswer(results) {
    return unique(results.reduce(function (all, result) { return all.concat(result.wrong); }, []));
  }

  // Digits of a number as a whole number, without the zeros at its end: "0,240" -> 24.
  function core(number) { return BigInt(withoutEnd(number.whole + number.rest) || '0'); }

  function checkMultiplication(page, column, numbers, answer, done) {
    if (numbers.length > 2) { // carry digits written large above, or else several factors
      if (numbers.length > 3 || !isCarries(column.rows[0], numbers[0], column.rows[1]) || column.rows[1].sign) return;
      column = Object.assign({}, column, { rows: column.rows.slice(-2) });
      numbers = numbers.slice(-2);
    }
    var a = numbers[0];
    var b = numbers[1];
    var value = calculate(TIMES, a.value, b.value);
    var scale = a.rest.length + b.rest.length;
    var direct = compare(answer.number, value, scale);
    var second = linePartials(page, column, answer);
    if (second) done.push(second.line);
    if (direct.state === 'right') {
      // More numbers under it: then it is a partial product that only looks like the answer.
      var under = b.places.length > 1 && Sheet.numberInRow(page.cells, answer.y + 1, column.from - 1, column.to);
      if (second || (under && under.plain && (!under.sign || under.sign === '+') && !isTaken(page, [under]))) return;
      return addRecord(page, columnKeys(page, column, [answer]), [], []);
    }

    if (BigInt(b.whole + b.rest) <= 9n && !second) {
      if (direct.state === 'wrong') addRecord(page, columnKeys(page, column, [answer]), direct.wrong, commasOf(direct));
      return;
    }

    // Partial products, perhaps not all of them yet.
    var rows = second ? second.rows : [answer];
    if (!second) {
      for (var y = answer.y + 1, row; (row = Sheet.numberInRow(page.cells, y, column.from - 1, column.to)); y++) {
        if (!row.plain || isTaken(page, [row]) || (row.sign && row.sign !== '+')) break;
        if (isLinedAnywhere(page, rows[rows.length - 1])) return; // a product is missing above the line
        rows.push(row);
      }
    }
    var partials = rows.map(function (row) { return readRow(page, row); });
    if (partials.includes(null)) return;
    var marks = partials.map(function (partial) { return wrongInPartial(a, b, partial, column.to); });
    var wrong = marks.reduce(function (all, keys) { return all.concat(keys); }, []);
    if (rows.length === 1) { // a partial product or the whole answer at once: wrong only if it is neither
      if (!wrong.length || direct.state !== 'wrong') return;
      return addResult(page, columnKeys(page, column, rows), [direct, { wrong: wrong }]);
    }
    var final = second && second.answer;
    var result = final ? compare(final.number, value, scale) : { state: 'unfinished' };
    var keys = columnKeys(page, column, rows.concat(final || []));
    if (result.state !== 'right') {
      // The line above the sum may be missing, then the sum stands among the partial products.
      var sums = partials.map(function (partial) { return compare(partial, value, scale); });
      // The last one: a partial product may look like the sum, as in 111 × 1,0.
      var at = sums.map(function (sum, i) { return sum.state === 'right' && (!final || marks[i].length > 0); }).lastIndexOf(true);
      if (at > 0 && final) return; // and it is not clear what stands under the line
      var last = partials.length - 1;
      if (at < 0 && !final && marks[last].length &&
        (sums[last].state === 'unfinished' || addsUp(partials.slice(0, last), a, b, column.to))) at = last;
      if (at > 0) {
        result = sums[at];
        keys = columnKeys(page, column, rows.slice(0, at + 1));
        partials = partials.slice(0, at);
        wrong = marks.slice(0, at).reduce(function (all, keys) { return all.concat(keys); }, []);
      }
    }
    if (result.state === 'right') {
      // A strange partial product in a sum that is right was perhaps meant so.
      if (wrong.length ? addsUp(partials, a, b, column.to) : !areProducts(partials, a, b)) return;
      return addRecord(page, keys, unique(wrong), []);
    }
    if (result.state === 'wrong') wrong = wrong.concat(result.wrong);
    if (!wrong.length && result.state !== 'wrong') return;
    addRecord(page, keys, unique(wrong), commasOf(result));
  }

  // Is every row a whole product of one number by another digit of the other, zeros at the end aside? Their
  // places and order do not matter. Only products with 0 may be left out.
  function areProducts(partials, a, b) {
    return [[a, b], [b, a]].some(function (pair) {
      var left = (pair[1].whole + pair[1].rest).split('').map(function (digit) {
        return withoutEnd(String(core(pair[0]) * BigInt(digit)));
      });
      return partials.every(function (partial) {
        var at = left.indexOf(withoutEnd(String(core(partial))));
        if (at >= 0) left.splice(at, 1);
        return at >= 0;
      }) && !left.some(Boolean);
    });
  }

  // Do the partial products, each at its place, give the product of the digits?
  function addsUp(partials, a, b, right) {
    var sum = partials.reduce(function (all, partial) {
      return all + BigInt(partial.whole + partial.rest) * power(Math.max(0, right - partial.to));
    }, 0n);
    return sum === BigInt(a.whole + a.rest) * BigInt(b.whole + b.rest);
  }

  function commasOf(result) { return result.comma ? [result.comma] : []; }

  // The second line of a multiplication, with the partial products above it and the sum below:
  // { rows, line: { y, from, to }, answer } or null. The products stand like stairs, in any order.
  function linePartials(page, column, answer) {
    var rows = [];
    var from = column.from;
    for (var y = answer.y; y < Sheet.ROWS; y++) {
      var row = Sheet.numberInRow(page.cells, y, column.from - 1, column.to) ||
        Sheet.numberInRow(page.cells, y, column.from - 4, column.to);
      if (!row || !row.plain || isTaken(page, [row]) || (row.sign && row.sign !== '+')) return null;
      rows.push(row);
      from = Math.min(from, row.from);
      var line = -1;
      for (var x = from; x <= column.to && line < 0; x++) if ((page.cells[x + ',' + y] || {}).under) line = x;
      if (line < 0) continue;
      if (rows.length < 2) return null;
      while ((page.cells[line - 1 + ',' + y] || {}).under) line--;
      var sum = Sheet.numberInRow(page.cells, y + 1, from, column.to);
      if (sum && sum.plain && !isTaken(page, [sum])) sum.number = readRow(page, sum);
      // The line may have holes, so it counts as one over the whole width.
      return { rows: rows, line: { y: y, from: Math.min(line, from), to: column.to }, answer: sum && sum.number ? sum : null };
    }
    return null;
  }

  // Keys of wrong digits in a partial product. It may be any of the products of one number by a digit
  // of the other, with or without zeros at its end, and in any order.
  function wrongInPartial(a, b, partial, right) {
    var written = withoutZeros(partial.whole + partial.rest);
    var products = [];
    [[a, b], [b, a]].forEach(function (pair) {
      var number = BigInt(pair[0].whole + pair[0].rest);
      (pair[1].whole + pair[1].rest).split('').forEach(function (digit) {
        products.push(String(number * BigInt(digit)), String(core(pair[0]) * BigInt(digit)));
      });
    });
    var short = withoutEnd(written);
    var digitsWritten = partial.whole + partial.rest;
    // Written from the right, perhaps with zeros in the empty places. A zero in front is a digit like any
    // other here: "0525" is not the end of 2525.
    var zeros = '0'.repeat(Math.max(a.places.length, b.places.length));
    if (products.some(function (product) {
      if (withoutEnd(product) === short || product.startsWith(written)) return true;
      for (var i = 0; i <= zeros.length; i++) if ((product + zeros.slice(i)).endsWith(digitsWritten)) return true;
      return false;
    })) return [];
    // Compared with the product that belongs at this place, if the multiplier has a digit there.
    var digits = b.places.map(function (place) { return place.digit; }).reverse();
    var digit = digits[right - partial.to];
    if (digit === undefined) return keysOf(partial);
    var expected = String(BigInt(a.whole + a.rest) * BigInt(digit));
    var wrong = partial.places.slice().reverse().filter(function (place, i) {
      return place.digit !== (expected[expected.length - 1 - i] || '0');
    }).map(function (place) { return place.x + ',' + partial.y; });
    return wrong.length ? wrong : keysOf(partial);
  }

  // ---- Division ----

  // The upper square of every vertical line: [{ x, y }].
  function findBars(page) {
    return Object.keys(page.cells).filter(function (key) { return page.cells[key].left; }).map(function (key) {
      var at = key.split(',').map(Number);
      return { x: at[0], y: at[1] };
    }).filter(function (bar) { return !(page.cells[bar.x + ',' + (bar.y - 1)] || {}).left; })
      .sort(function (a, b) { return a.y - b.y || a.x - b.x; });
  }

  // The written squares in row y that touch the columns from..to, kept between the limits.
  function rowBetween(page, y, from, to, least, most) {
    var first = null;
    var last = null;
    function at(x) { return x >= least && x <= most && isWritten(page.cells[x + ',' + y]); }
    for (var x = from; x <= to; x++) {
      if (!at(x)) continue;
      if (first === null) first = x;
      last = x;
    }
    if (first === null) return null;
    while (at(first - 1)) first--;
    while (at(last + 1)) last++;
    return { y: y, from: first, to: last };
  }

  function checkDivision(page, bar) {
    var beside = rowBetween(page, bar.y, bar.x - 2, bar.x - 1, 0, bar.x - 1);
    var behind = rowBetween(page, bar.y, bar.x, bar.x + 1, bar.x, WIDE);
    var below = rowBetween(page, bar.y + 1, bar.x, bar.x + 2, bar.x, WIDE);
    var work = [];
    // Nothing that stands under the dividend may be read as a column of its own.
    for (var y = bar.y + 1, near = beside; near && y < Sheet.ROWS; y++) {
      var most = work.length ? WIDE : bar.x - 1;
      var next = rowBetween(page, y, near.from - 2, near.to + 2, 0, most);
      // There may be an empty row before a difference, or before a product with its minus.
      if (!next && (work.length % 2 || isProductAt(page, near, y + 1, most))) {
        next = rowBetween(page, ++y, near.from - 2, near.to + 2, 0, most);
      }
      near = next;
      if (near && hasEquals(page, near)) near = null;
      if (near) work.push(near);
    }
    var squares = [beside, behind].concat(work, below).filter(Boolean);
    var keys = unique(squares.reduce(function (all, row) { return all.concat(rowKeys(page, row)); }, []));
    keys.forEach(function (key) { page.taken[key] = true; });
    if (!beside || !behind || !below || isCrooked(page, bar)) return;
    if (Sheet.numberInRow(page.cells, beside.y, beside.from, beside.to).sign) return; // a step, not a dividend
    var dividend = readNumber(page.cells, beside.y, beside.from, beside.to);
    var divisor = readNumber(page.cells, behind.y, behind.from, behind.to);
    var quotient = readNumber(page.cells, below.y, below.from, below.to);
    if (!dividend || !divisor || !quotient || divisor.value.n === 0n) return;
    // The bar stands between the numbers, so only their outer sides matter.
    if (isThousands(page, beside.y, beside.from - 1)) return;
    if ([behind, below].some(function (row) { return isThousands(page, row.y, row.to + 1); })) return;

    var wrongSteps = checkSteps(page, dividend, divisor, work);
    var proven = provenRows(page, bar, dividend, divisor, quotient, work);
    var result = compareQuotient(quotient, calculate(':', dividend.value, divisor.value));
    if (result.state === 'unfinished' && isWithRemainder(dividend, divisor, quotient, proven)) {
      result = { state: 'right' };
    }
    if (!wrongSteps.length && result.state === 'right' && proven) wrongSteps = proven.wrong;
    if (!wrongSteps.length && result.state !== 'wrong') {
      if (result.state !== 'right' || proven === null) return;
      // What stands right under the finished work does not belong to it.
      var rest = work.slice(proven.rows).reduce(function (all, row) { return all.concat(rowKeys(page, row)); }, []);
      keys = keys.filter(function (key) { return !rest.includes(key); });
    }
    var wrong = result.state === 'wrong' ? result.wrong : [];
    addRecord(page, keys, unique(wrongSteps.concat(wrong)), commasOf(result));
  }

  // Is the work under the dividend the whole division that gives this quotient? Returns { rows: how many of
  // its rows that takes, wrong: [keys] }, or null if it is not clear: numbers that do not fit or no end.
  // Only the numbers count, not their places or the lines: a crooked division may be right too.
  function provenRows(page, bar, dividend, divisor, quotient, work) {
    if (!work.length) return { rows: 0, wrong: [] };
    var by = BigInt(divisor.whole + divisor.rest);
    var digits = dividend.whole + dividend.rest;
    var count = withoutZeros(quotient.whole + quotient.rest).length;
    // One step for every digit of the quotient, from the first that is not 0.
    var steps = [];
    var left = 0n;
    for (var i = 0; i < digits.length || steps.length < count; i++) {
      var minuend = left * 10n + BigInt(digits[i] || '0');
      left = minuend % by;
      if (steps.length || minuend >= by) steps.push({ minuend: minuend, product: minuend - left, left: left });
      if (!steps.length && i > digits.length + count) return null;
    }
    var rows = work.map(function (one, i) {
      var row = Sheet.numberInRow(page.cells, one.y, one.from, one.to);
      if (row && i === 0) row.to = Math.min(row.to, bar.x - 1); // the quotient may touch the first product
      if (!row || (row.sign && (i % 2 || row.sign !== MINUS))) return null;
      return readNumber(page.cells, row.y, row.from, row.to);
    });
    if (!steps.length) return null;
    var expected = [];
    // bad: a row that only needs as many digits as the right number, or -1. It is not bad if it is `bare`,
    // the difference without the next digit beside it: 124 : 2 with 0 under 12 and then −4.
    function fits(at, value, bad, bare) {
      if (!rows[at]) return false;
      expected[at] = String(value);
      var number = BigInt(rows[at].whole + rows[at].rest);
      return at === bad ? rows[at].places.length === expected[at].length && number !== bare : number === value;
    }
    // at: the row with the product of this step.
    function prove(at, step, bad) {
      if (at + 1 >= rows.length || !fits(at, steps[step].product, bad)) return null;
      // Steps with a 0 in the quotient may be written or left out.
      for (var next = step + 1; next < steps.length; next++) {
        if (fits(at + 1, steps[next].minuend, bad, steps[step].left)) {
          var end = prove(at + 2, next, bad);
          if (end !== null) return end;
        }
        if (steps[next].product !== 0n) return null;
      }
      return fits(at + 1, left, bad) ? at + 2 : null;
    }
    var found = prove(0, 0, -1);
    if (found !== null) return { rows: found, wrong: [] };
    // All rows but one are right, and that one has as many digits as it should: it is wrong.
    for (i = 0; i < rows.length; i++) {
      if (prove(0, 0, i) !== rows.length) continue;
      return { rows: 0, wrong: rows[i].places.filter(function (place, k) { return place.digit !== expected[i][k]; })
        .map(function (place) { return place.x + ',' + rows[i].y; }) };
    }
    return null;
  }

  // Is there a number with a minus in row y, up to the column `most`?
  function isProductAt(page, near, y, most) {
    var place = rowBetween(page, y, near.from - 2, near.to, 0, most);
    var row = place && Sheet.numberInRow(page.cells, y, place.from, place.to);
    return Boolean(row && row.sign === MINUS && !hasEquals(page, place));
  }

  // Is there another vertical line next to this one in the row above or below? Then the work is out of
  // place and the quotient may stand elsewhere.
  function isCrooked(page, bar) {
    for (var x = bar.x - 2; x <= bar.x + 2; x++) {
      if (x === bar.x) continue;
      if ((page.cells[x + ',' + (bar.y + 1)] || {}).left || (page.cells[x + ',' + (bar.y - 1)] || {}).left) return true;
    }
    return false;
  }

  function hasEquals(page, row) {
    for (var x = row.from; x <= row.to; x++) if ((page.cells[x + ',' + row.y] || {}).text === '=') return true;
    return false;
  }

  // proven: the steps are right up to the remainder.
  function isWithRemainder(dividend, divisor, quotient, proven) {
    if (!proven || !proven.rows || dividend.hasComma || divisor.hasComma || quotient.hasComma) return false;
    var left = dividend.value.n - quotient.value.n * divisor.value.n;
    return left >= 0n && left < divisor.value.n;
  }

  // A quotient is written from left to right, so the beginning of the right one is unfinished.
  function compareQuotient(quotient, value) {
    if (isSame(quotient.value, value)) return { state: 'right' };
    if (isRounded(value, quotient)) return { state: 'unfinished' };
    var right = expand(value, quotient.places.length + 1);
    var key = quotient.commaAt + ',' + quotient.y;
    function firstWrong(written, expected, from) {
      for (var i = 0; i < written.length; i++) {
        if (written[i] !== (expected[i] || '0')) {
          return quotient.places.slice(from + i).map(function (place) { return place.x + ',' + quotient.y; });
        }
      }
      return [];
    }
    if (!quotient.hasComma) {
      var zeros = quotient.whole.length - withoutZeros(quotient.whole).length;
      var written = withoutZeros(quotient.whole);
      var all = withoutZeros(right.whole + right.rest);
      if (written === '0' && right.whole === '0') return { state: 'unfinished' }; // 0 before the comma
      // More digits than the answer has, and only zeros among them: the comma may be missing.
      var wrong = firstWrong(written, all, zeros);
      return wrong.length ? { state: 'wrong', wrong: wrong, comma: null } : { state: 'unfinished' };
    }
    var whole = withoutZeros(quotient.whole);
    if (whole === right.whole) {
      var inRest = firstWrong(quotient.rest, right.rest, quotient.whole.length);
      return inRest.length ? { state: 'wrong', wrong: inRest, comma: null } : { state: 'unfinished' };
    }
    var digits = withoutZeros(quotient.whole + quotient.rest);
    var expected = withoutZeros(right.whole + expand(value, 2 * quotient.places.length).rest);
    if (expected.padEnd(digits.length, '0').startsWith(digits)) return { state: 'wrong', wrong: [], comma: key };
    var inWhole = firstWrong(whole.padStart(right.whole.length, '0'), right.whole, 0);
    return { state: 'wrong', wrong: inWhole.length === quotient.places.length ? inWhole : keysOf(quotient), comma: null };
  }

  // The steps under the dividend: a product with a minus and a line, then the difference with the next
  // digit beside it. Only steps written exactly like that are checked.
  // Returns the keys of wrong digits.
  function checkSteps(page, dividend, divisor, work) {
    var by = BigInt(divisor.whole + divisor.rest);
    var wrong = [];
    // The number in the squares of a row up to column `end`, or null.
    function upTo(row, end) {
      if (row.from > end) return null;
      return readNumber(page.cells, row.y, row.from, Math.min(row.to, end));
    }
    function whole(number) { return BigInt(number.whole + number.rest); }
    // The right difference, alone or with the digits brought down, in wrong squares; or squares where no
    // difference belongs.
    function isMisplaced(row, left, end) {
      if (row.to < end || row.to > end + 1) return true;
      var number = readNumber(page.cells, row.y, row.from, row.to);
      if (!number) return true;
      var down = dividend.places.filter(function (place) { return place.x > end; })
        .map(function (place) { return place.digit; }).join('') + '0000';
      var written = withoutZeros(number.whole + number.rest);
      for (var i = 0; i <= down.length; i++) {
        var right = withoutZeros(left + down.slice(0, i));
        if (right === written || right.endsWith(number.whole + number.rest)) return true; // perhaps not finished
      }
      return false;
    }
    var current = { y: dividend.y, from: dividend.from, to: dividend.to };
    for (var i = 0; i < work.length; i += 2) {
      var row = Sheet.numberInRow(page.cells, work[i].y, work[i].from, work[i].to);
      if (i === 0 && row) row.to = Math.min(row.to, dividend.to);
      if (!row || row.sign !== MINUS) break;
      var product = readNumber(page.cells, row.y, row.from, row.to);
      var minuend = upTo(current, row.to);
      if (!product || !minuend || current.to < row.to || !hasLine(page, row)) break;
      var above = whole(minuend);
      var below = whole(product);
      if (above < by || above >= by * 10n) break;
      if (below % by !== 0n) {
        if (!String(above / by * by).startsWith(product.whole) && !String(above / by * by).endsWith(product.whole)) {
          wrong = wrong.concat(keysOf(product));
        }
        break;
      }
      var left = above - below;
      var next = work[i + 1];
      if (!next || left < 0n || left >= by) break;
      var nextRow = Sheet.numberInRow(page.cells, next.y, next.from, next.to);
      if (!nextRow || nextRow.sign) break;
      current = { y: nextRow.y, from: nextRow.from, to: nextRow.to };
      var difference = upTo(current, row.to);
      if (!difference) {
        if (left !== 0n) break; // a zero before the next digit may be left out
      } else if (whole(difference) !== left) {
        var text = String(left);
        if (isMisplaced(nextRow, text, row.to)) break;
        if (difference.whole.length >= text.length || !(text.startsWith(difference.whole) || text.endsWith(difference.whole))) {
          wrong = wrong.concat(keysOf(difference));
        }
        break;
      }
    }
    return wrong;
  }

  function isLinedAnywhere(page, row) {
    for (var x = row.from; x <= row.to; x++) if ((page.cells[x + ',' + row.y] || {}).under) return true;
    return false;
  }

  function hasLine(page, row) {
    for (var x = row.from; x <= row.to; x++) if (!(page.cells[x + ',' + row.y] || {}).under) return false;
    return true;
  }

  // ---- Rows with "=" ----

  // Groups of squares in a row: a gap of one square is allowed next to a sign, but not between two
  // numbers, unless they may be one: "1 500". A dot between numbers is the sign ×. Returns
  // [[{ x, text, comma, gap, thousands, small, dot }]], gap = an empty square before it, `small` = a small
  // digit or a dot that is no sign.
  function groupsInRow(page, y) {
    var groups = [];
    var group = [];
    for (var x = 0; x <= Sheet.COLS; x++) {
      var key = x + ',' + y;
      var cell = page.cells[key];
      if (!cell || !cell.text || page.taken[key]) continue;
      var last = group[group.length - 1];
      var gap = last ? x - last.x - 1 : 0;
      var thousands = gap === 1 && isThousands(page, y, x - 1);
      var apart = gap > 0 && !thousands && !cell.small && !last.small && /[\d,)]/.test(last.text) && /[\d,(]/.test(cell.text);
      if (last && (gap > 1 || apart || isBlocked(page, y, last.x, x))) {
        groups.push(group);
        group = [];
      }
      group.push({
        x: x, text: cell.text, comma: Boolean(cell.comma), gap: group.length > 0 && gap > 0,
        thousands: group.length > 0 && thousands, small: Boolean(cell.small)
      });
    }
    groups = group.length ? groups.concat([group]) : groups;
    groups.forEach(function (group) {
      group.forEach(function (item, i) {
        if (item.text !== Sheet.DOT || !group[i - 1] || !group[i + 1]) return;
        if (!/[\d)]/.test(group[i - 1].text) || !/[\d(]/.test(group[i + 1].text)) return;
        item.text = TIMES;
        item.small = false;
        item.dot = true;
      });
    });
    return groups;
  }

  // Is there a square of a division between two columns?
  function isBlocked(page, y, from, to) {
    for (var x = from + 1; x < to; x++) if (page.taken[x + ',' + y]) return true;
    return false;
  }

  function checkRow(page, y) {
    groupsInRow(page, y).forEach(function (group) {
      if (!group.some(function (item) { return item.text === '='; })) return;
      if (group.some(function (item) { return page.used[item.x + ',' + y]; })) return;
      if (group.some(function (item) { return item.small; }) || isContinued(page, y, group)) return;
      var result = checkEquation(group);
      if (result.state !== 'right' && group.some(function (item) { return item.thousands; })) {
        // Two records, if each has its own "="; otherwise it is not clear where the numbers end.
        var records = split(group, 'thousands');
        if (!records.every(function (part) { return part.some(function (item) { return item.text === '='; }); })) return;
        return records.forEach(function (part) { addRow(page, y, part, checkEquation(part)); });
      }
      if (result.state === 'wrong' && (isTime(group) || isNumbered(group))) return;
      if (result.state === 'wrong' && group.some(function (item) { return item.gap; })) {
        // Perhaps two records side by side.
        var parts = split(group, 'gap');
        if (parts.some(function (part) { return checkEquation(part).state === 'right'; })) return;
      }
      addRow(page, y, group, result);
    });
  }

  function addRow(page, y, group, result) {
    if (result.state === 'unknown') return;
    addRecord(page, group.map(function (item) { return item.x + ',' + y; }),
      (result.wrong || []).map(function (x) { return x + ',' + y; }), []);
  }

  // Cuts a group before every square that has this property.
  function split(group, name) {
    var parts = [[]];
    group.forEach(function (item) {
      if (item[name]) parts.push([]);
      parts[parts.length - 1].push(item);
    });
    return parts;
  }

  // Does the row above end with a sign, or this one begin with a sign: a long record on two lines?
  function isContinued(page, y, group) {
    var above = [];
    for (var x = 0; x < Sheet.COLS; x++) {
      var key = x + ',' + (y - 1);
      if (isWritten(page.cells[key]) && !page.used[key] && !page.taken[key]) above.push(page.cells[key].text);
    }
    if (!above.length) return false;
    return /[+\u2212\u00d7:(]/.test(above[above.length - 1]) ||
      (/[+\u2212\u00d7:]/.test(group[0].text) && !above.includes('='));
  }

  // Clock time on both sides: "2:30+1:15=3:45".
  function isTime(group) {
    return group.map(function (item) { return item.text; }).join('').split('=').every(function (side) {
      return /^\d{1,2}:[0-5]\d([+\u2212]\d{1,2}:[0-5]\d)*$/.test(side);
    });
  }

  // "1•2+3=5" may be exercise 1. It is wrong only if it is wrong without the number too.
  function isNumbered(group) {
    var i = 0;
    while (/\d/.test(group[i].text)) i++;
    return i > 0 && Boolean(group[i].dot) && checkEquation(group.slice(i + 1)).state !== 'wrong';
  }

  // Returns { state: 'right' | 'wrong' | 'unknown', wrong: [columns] }.
  function checkEquation(group) {
    var sides = [[]];
    group.forEach(function (item) {
      if (item.text === '=') sides.push([]);
      else sides[sides.length - 1].push(item);
    });
    var values = sides.map(evaluate);
    if (sides.length < 2 || values.includes(null)) return { state: 'unknown' };
    var wrong = [];
    for (var i = 1; i < sides.length; i++) {
      if (isSame(values[i].value, values[0].value)) continue;
      if (isUnfinished(values[0].value, values[i], i === sides.length - 1)) return { state: 'unknown' };
      // "2+3=5+1=6" goes on with the result; it is not a good record, but every result in it is right.
      if (isSame(values[i].first, values[i - 1].value)) return { state: 'unknown' };
      wrong = wrong.concat(sides[i].map(function (item) { return item.x; }));
    }
    return wrong.length ? { state: 'wrong', wrong: wrong } : { state: 'right' };
  }

  // A single number at the end that is the beginning of the right one, or a rounded one.
  function isUnfinished(value, side, isLast) {
    if (!side.single) return false;
    if (isRounded(value, side.single)) return true;
    if (!isLast || (value.n < 0n) !== (side.value.n < 0n)) return false;
    var size = value.n < 0n ? { n: -value.n, d: value.d } : value;
    var right = expand(size, side.single.rest.length + 1);
    var text = right.whole + (right.rest ? ',' + right.rest : '');
    return text.startsWith(side.single.whole + (side.single.hasComma ? ',' + side.single.rest : ''));
  }

  // Numbers, signs and brackets of one side: [{ sign } | { number, value }], or null.
  function tokens(items) {
    var list = [];
    var number = null;
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (/\d/.test(item.text)) {
        if (!number) list.push(number = { text: '' });
        number.text += item.text + (item.comma ? ',' : '');
      } else if (item.text === ',') {
        if (!number) return null;
        number.text += ',';
      } else {
        if (item.comma) return null;
        number = null;
        list.push({ sign: item.text });
      }
    }
    return list.every(function (token) {
      if (token.sign) return true;
      var parts = /^(\d+)(?:,(\d*))?$/.exec(token.text);
      if (!parts || parts[2] === '') return false; // "5," is not finished
      token.number = { whole: parts[1], rest: parts[2] || '', hasComma: parts[2] !== undefined };
      token.value = fraction(parts[1] + (parts[2] || ''), power((parts[2] || '').length));
      return true;
    }) ? list : null;
  }

  // Returns { value, first, single }: the value of the side, its first number, and its only number if
  // there is nothing else; null if it cannot be read.
  function evaluate(items) {
    var list = tokens(items);
    var at = 0;
    if (!list || !list.length) return null;

    function isSign(signs) { return at < list.length && list[at].sign && signs.includes(list[at].sign); }
    function binary(signs, operand) {
      var value = operand();
      while (value && isSign(signs)) {
        var sign = list[at++].sign;
        var other = operand();
        value = other && calculate(sign, value, other);
      }
      return value;
    }
    function sum() {
      var negative = isSign(MINUS);
      if (negative) {
        at++;
        var value = product();
        if (!value) return null;
        list.splice(0, at, { value: { n: -value.n, d: value.d } });
        at = 0;
      }
      return binary('+' + MINUS, product);
    }
    function product() { return binary(TIMES + ':', single); }
    function single() {
      if (at >= list.length) return null;
      if (list[at].value) return list[at++].value;
      if (list[at].sign !== '(') return null;
      // The part in brackets is read on its own.
      var depth = 0;
      for (var end = at; end < list.length; end++) {
        if (list[end].sign === '(') depth++;
        if (list[end].sign === ')' && --depth === 0) break;
      }
      if (end === list.length) return null;
      var inside = list.slice(at + 1, end);
      var outer = list;
      var after = end + 1;
      list = inside;
      at = 0;
      var value = list.length ? sum() : null;
      if (at < list.length) value = null;
      list = outer;
      at = after;
      return value;
    }

    var numbers = list.filter(function (token) { return token.value; });
    var first = list[0].value || null;
    var only = numbers.length === 1 && list.every(function (token, i) {
      return token.value || (i === 0 && token.sign === MINUS);
    }) ? numbers[0].number : null;
    var value = sum();
    if (!value || at < list.length) return null;
    return {
      value: value, first: first || fraction(-1, 1), hasFirst: Boolean(first),
      single: only && Object.assign({ value: value }, only)
    };
  }

  return { check: check };
})(typeof module !== 'undefined' ? require('./sheet.js') : StackySheet);

if (typeof module !== 'undefined') module.exports = StackyChecker;
