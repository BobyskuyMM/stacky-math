'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/logic.js');

// Small seeded generator so that failures can be reproduced.
function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

// The example as rows of text, with the expected values in the editable cells. Commas are left out,
// because they take no square; zeros that the pupil may add are shown as "o".
function picture(p) {
  const rows = Array.from({ length: p.rows }, () => Array(p.cols).fill(' '));
  const put = (x, y, text) => {
    assert.ok(x >= 0 && x < p.cols && y >= 0 && y < p.rows, `inside the paper: ${x},${y}`);
    assert.equal(rows[y][x], ' ', `one symbol per square: ${p.a}${p.op}${p.b} at ${x},${y}`);
    rows[y][x] = text;
  };
  p.givens.forEach((g) => put(g.x, g.y, g.text));
  Object.values(p.cells).forEach((c) => put(c.x, c.y, c.kind === 'appended' ? 'o' : c.expected || '_'));
  return rows.map((row) => row.join('').trimEnd());
}

function typeAll(session, keys) {
  for (const key of keys) assert.ok(L.type(session, key), `"${key}" accepted in ${session.active}`);
}

// Follows the cursor and types the expected value, as a child who makes no mistakes would.
function solve(session) {
  for (const key of session.problem.steps) {
    assert.equal(session.active, key);
    typeAll(session, [session.problem.cells[key].expected]);
  }
}

test('addition with carries goes result, carry, next column', () => {
  const p = L.createProblem('+', 478, 356);
  assert.deepEqual(p.steps, ['r0', 'm1', 'r1', 'm2', 'r2']);
  const s = L.createSession(p);
  typeAll(s, '41318');
  assert.ok(L.check(s).solved);
});

test('extra leading column is written without a carry mark', () => {
  const p = L.createProblem('+', 99, 1);
  assert.deepEqual(p.steps, ['r0', 'm1', 'r1', 'r2']);
  assert.ok(!('m2' in p.cells));
  const s = L.createSession(p);
  typeAll(s, '0101');
  assert.ok(L.check(s).solved);
});

test('borrowing across zeros marks every column that lends', () => {
  const p = L.createProblem('-', 1000, 345);
  assert.deepEqual(p.steps, ['r0', 'm1', 'r1', 'm2', 'r2', 'm3', 'r3']);
  const s = L.createSession(p);
  typeAll(s, '5.5.6.');
  assert.ok(L.check(s).solved, 'leading zero may stay empty');
});

test('leading zeros may also be written', () => {
  const s = L.createSession(L.createProblem('-', 1000, 999));
  typeAll(s, '1.0.0.0');
  assert.ok(L.check(s).solved);
});

test('zero answer needs one zero', () => {
  const s = L.createSession(L.createProblem('-', 55, 55));
  assert.deepEqual(L.check(s).missing, ['r0']);
  typeAll(s, '0');
  assert.ok(L.check(s).solved);
});

test('layout and answer are right for many problems of every operation', () => {
  const rng = seeded(1);
  for (let i = 0; i < 8000; i++) {
    const x = Math.floor(rng() * 10 ** (1 + (i % 6)));
    const y = Math.floor(rng() * 10 ** (1 + (i % 5)));
    const op = '+-*:'[Math.floor(rng() * 4)];
    if (op === ':' && y === 0) continue;
    const [a, b] = op === '-' ? [Math.max(x, y), Math.min(x, y)] : [x, y];
    const p = L.createProblem(op, a, b);
    picture(p);
    const read = (cells) => Number(cells.sort((c, d) => c.x - d.x).map((c) => c.expected).join(''));
    const prefix = op === ':' ? 'q' : 'r';
    const written = read(Object.keys(p.cells).filter((k) => k[0] === prefix).map((k) => p.cells[k]));
    assert.equal(written, { '+': a + b, '-': a - b, '*': a * b, ':': Math.floor(a / b) }[op]);
    assert.equal(p.answer, String(written));
    if (op === ':') {
      const lastRow = Object.values(p.cells).filter((c) => c.y === p.rows - 1);
      assert.equal(read(lastRow), a % b, `remainder of ${a}:${b}`);
    }
    const s = L.createSession(p);
    solve(s);
    assert.ok(L.check(s).solved);
  }
});

test('multiplication by one digit: answer digit, then carry', () => {
  const p = L.createProblem('*', 234, 6);
  assert.deepEqual(picture(p), [
    '  22',
    '  234',
    ' *  6',
    ' 1404',
  ]);
  const s = L.createSession(p);
  typeAll(s, '420241');
  assert.ok(L.check(s).solved);
});

test('multiplication by several digits: shifted partial products, then the sum', () => {
  const p = L.createProblem('*', 234, 56);
  assert.deepEqual(picture(p), [
    '   234',
    '  * 56',
    '  1404',
    '+1170',
    ' 13104',
  ]);
  const s = L.createSession(p);
  typeAll(s, '4041' + '0711' + '40131');
  assert.ok(L.check(s).solved);
});

test('zero inside the multiplier: no zero row, bigger shift', () => {
  const p = L.createProblem('*', 204, 306);
  assert.deepEqual(picture(p), [
    '   204',
    '  *306',
    '  1224',
    '+612',
    ' 62424',
  ]);
  const s = L.createSession(p);
  typeAll(s, '4221' + '216' + '42426');
  assert.ok(L.check(s).solved);
});

test('zeros at the end stand aside and are written last', () => {
  const p = L.createProblem('*', 2400, 30);
  assert.deepEqual(picture(p), [
    ' 1',
    ' 2400',
    '* 30',
    ' 72000',
  ]);
  const s = L.createSession(p);
  typeAll(s, '217000');
  assert.ok(L.check(s).solved);
});

test('multiplying by zero gives one zero', () => {
  for (const [a, b] of [[105, 0], [0, 56], [0, 0]]) {
    const s = L.createSession(L.createProblem('*', a, b));
    typeAll(s, '0');
    assert.ok(L.check(s).solved);
  }
});

test('division goes quotient digit, product, difference, bring down', () => {
  const p = L.createProblem(':', 738, 6);
  assert.deepEqual(picture(p), [
    ' 7386',
    '-6  123',
    ' 13',
    '-12',
    '  18',
    ' -18',
    '   0',
  ]);
  const s = L.createSession(p);
  typeAll(s, '1613' + '21218' + '3180');
  assert.ok(L.check(s).solved);
});

test('zero inside the quotient: nothing is subtracted, next digit comes down', () => {
  const p = L.createProblem(':', 612, 6);
  assert.deepEqual(picture(p), [
    ' 6126',
    '-6  102',
    ' 012',
    ' -12',
    '   0',
  ]);
  const s = L.createSession(p);
  typeAll(s, '1601' + '02' + '2120');
  assert.ok(L.check(s).solved);
});

test('a zero difference before a brought-down digit may be skipped', () => {
  const s = L.createSession(L.createProblem(':', 612, 6));
  typeAll(s, '16');
  assert.equal(s.active, 'd2_1');
  L.move(s, 'right');
  typeAll(s, '1022120');
  assert.ok(L.check(s).solved);
});

test('zeros at the end of the quotient, with and without a remainder', () => {
  const s = L.createSession(L.createProblem(':', 605, 6));
  assert.deepEqual([s.problem.answer, s.problem.remainder], ['100', 5]);
  typeAll(s, '1600050');
  assert.ok(L.check(s).solved);
  const even = L.createSession(L.createProblem(':', 600, 6));
  typeAll(even, '1600000');
  assert.ok(L.check(even).solved);
});

test('a divisor of several digits is multiplied from the ones', () => {
  const p = L.createProblem(':', 1234, 56);
  assert.deepEqual(picture(p), [
    ' 123456',
    '-112 22',
    '  114',
    ' -112',
    '    2',
  ]);
  const s = L.createSession(p);
  typeAll(s, '2211' + '114' + '2211' + '2');
  assert.ok(L.check(s).solved);
});

test('dividend smaller than the divisor: quotient 0, all of it remains', () => {
  const p = L.createProblem(':', 12, 15);
  assert.deepEqual([p.answer, p.remainder], ['0', 12]);
  const s = L.createSession(p);
  typeAll(s, '0021');
  assert.ok(L.check(s).solved);
});

test('division by zero is refused', () => {
  assert.throws(() => L.createProblem(':', 5, 0), RangeError);
});

test('arrows lead from the quotient to the work and back', () => {
  const s = L.createSession(L.createProblem(':', 738, 6));
  L.move(s, 'down');
  assert.equal(s.problem.cells[s.active].y, 2);
  L.move(s, 'up');
  L.move(s, 'right');
  assert.equal(s.active, 'q0');
});

test('generator of multiplication and division respects its options', () => {
  const rng = seeded(3);
  for (const digits of [2, 3, 4, 5]) {
    for (const second of [1, 2, 3]) {
      for (const remainder of [true, false]) {
        for (let i = 0; i < 100; i++) {
          const m = L.generateProblem({ op: '*', digits, second }, rng);
          const d = L.generateProblem({ op: ':', digits, second, remainder }, rng);
          for (const p of [m, d]) {
            assert.equal(String(p.a).length, digits);
            assert.equal(String(p.b).length, Math.min(digits, second));
            assert.ok(p.b > 1 && p.answer > 0);
          }
          assert.equal(d.remainder > 0, remainder);
        }
      }
    }
  }
});

test('generator respects operation, length and regrouping', () => {
  const rng = seeded(7);
  for (const op of ['+', '-']) {
    for (const digits of [2, 3, 4, 5]) {
      for (const regroup of [true, false]) {
        for (let i = 0; i < 200; i++) {
          const p = L.generateProblem({ op, digits, regroup }, rng);
          assert.equal(p.op, op);
          assert.equal(String(p.a).length, digits);
          assert.equal(String(p.b).length, digits);
          assert.equal(L.needsRegrouping(p), regroup);
          assert.ok(p.answer > 0);
        }
      }
    }
  }
});

test('marks may be skipped when the answer is right', () => {
  const s = L.createSession(L.createProblem('+', 57, 68));
  typeAll(s, '5');
  assert.equal(s.active, 'm1');
  L.move(s, 'down');
  typeAll(s, '21');
  assert.ok(L.check(s).solved);
});

test('a mark where none is needed is pointed out, a zero is not', () => {
  const s = L.createSession(L.createProblem('+', 12, 13));
  typeAll(s, '52');
  L.select(s, 'm1');
  typeAll(s, '1');
  assert.deepEqual(L.check(s).wrong, ['m1']);
  typeAll(s, '0');
  assert.ok(L.check(s).solved);
});

test('wrong cells are fixed by retyping, without retyping the rest', () => {
  const s = L.createSession(L.createProblem('+', 478, 356));
  typeAll(s, '51319');
  assert.deepEqual(L.check(s), { solved: false, wrong: ['r0', 'r2'], missing: [], comma: '' });
  assert.equal(s.active, 'r0');
  typeAll(s, '4');
  assert.equal(s.active, 'r2');
  typeAll(s, '8');
  assert.ok(L.check(s).solved);
});

test('erasing a wrong digit before retyping it does not lead to a skipped mark', () => {
  for (const erase of [L.backspace, L.erase]) {
    const s = L.createSession(L.createProblem('+', 57, 68));
    typeAll(s, '4');
    L.move(s, 'down');
    typeAll(s, '21');
    assert.deepEqual(L.check(s).wrong, ['r0']);
    erase(s);
    typeAll(s, '5');
    assert.equal(s.active, 'r0');
    assert.ok(L.check(s).solved);
  }
});

test('check on an unfinished example reports and selects the first empty cell', () => {
  const s = L.createSession(L.createProblem('+', 12, 13));
  typeAll(s, '5');
  assert.deepEqual(L.check(s), { solved: false, wrong: [], missing: ['r1'], comma: '' });
  assert.equal(s.active, 'r1');
});

// What the check says about one mark of a - b, next to a right answer.
function checkMark(a, b, col, ...keys) {
  const s = L.createSession(L.createProblem('-', a, b));
  s.problem.steps.forEach((key) => { if (key[0] === 'r') s.values[key] = s.problem.cells[key].expected; });
  for (const key of keys) {
    L.select(s, 'm' + col);
    assert.ok(L.type(s, key));
  }
  const result = L.check(s);
  assert.deepEqual(result.wrong, result.solved ? [] : ['m' + col]);
  return [s.values['m' + col], result.solved];
}

test('9 and 10 above a column, as in textbooks, are right where a ten was borrowed', () => {
  assert.deepEqual(checkMark(502, 137, 0, '0'), ['10', true]);
  assert.deepEqual(checkMark(502, 137, 1, '9'), ['9', true]);
  assert.deepEqual(checkMark(502, 137, 1, '0'), ['10', true]);
  assert.deepEqual(checkMark(502, 137, 2, '.'), ['1', true]);
  for (const keys of ['.0', '0.']) assert.deepEqual(checkMark(532, 178, 1, ...keys), ['.10', true], keys);
  assert.deepEqual(checkMark('5,02', '1,37', 1, '9'), ['9', true]);
});

test('a key pressed where the dot and 10 are already written replaces them', () => {
  assert.deepEqual(checkMark(502, 137, 0, '.', '0', '0'), ['10', true]);
  assert.deepEqual(checkMark(502, 137, 2, '.', '0', '.'), ['1', true]);
  assert.deepEqual(checkMark(502, 137, 1, '.', '0', '9'), ['9', true]);
});

test('9 and 10 in a wrong place are marked', () => {
  assert.deepEqual(checkMark(502, 137, 2, '9'), ['9', false]);
  assert.deepEqual(checkMark(502, 137, 2, '0'), ['10', false]);
  assert.deepEqual(checkMark(502, 137, 2, '.', '0'), ['.10', false]);
  assert.deepEqual(checkMark(502, 137, 0, '9'), ['9', false]);
  assert.deepEqual(checkMark(502, 137, 0, '.'), ['1', false]);
  assert.deepEqual(checkMark(58, 17, 0, '0'), ['10', false]);
  const s = L.createSession(L.createProblem('-', 502, 137));
  typeAll(s, '5969');
  assert.deepEqual(L.check(s).wrong, ['m2']);
  typeAll(s, '.');
  assert.equal(s.values.m2, '1', 'a wrong mark is replaced, not added to');
});

test('writing goes on after 9 and 10, and they are saved', () => {
  const s = L.createSession(L.createProblem('-', 502, 137));
  L.select(s, 'm0');
  typeAll(s, '0');
  assert.equal(s.active, 'r0');
  typeAll(s, '596.3');
  const settings = L.parse('').settings;
  const restored = L.parse(L.serialize(s, settings)).session;
  assert.deepEqual(restored.values, { m0: '10', r0: '5', m1: '9', r1: '6', m2: '1', r2: '3' });
  assert.ok(L.check(restored).solved);
  assert.deepEqual(L.progress(s).stages.slice(0, 3).map((stage) => stage.calculation),
    [['12 \u2212 7', '5'], ['9 \u2212 3', '6'], ['4 \u2212 1', '3']].map(([left, right]) => ({ form: 'equals', left, right })));
});

test('topics by grade are levels that give examples of their kind', () => {
  const rng = seeded(9);
  const defaults = L.parse('').settings;
  for (const topic of L.TOPICS) {
    const settings = { ...defaults, ...topic.settings };
    assert.equal(L.topicOf(settings), topic, topic.id);
    for (let i = 0; i < 40; i++) {
      const problem = L.generateProblem(settings, rng);
      assert.equal(problem.op, settings.op);
      const restored = L.parse(L.serialize(L.createSession(problem), settings));
      assert.equal(restored.session.problem.a, problem.a);
      assert.deepEqual(restored.settings, settings);
    }
  }
  assert.equal(L.topicOf({ ...defaults, digits: 7 }), null);
});

test('borrow cell accepts only the dot, 1, 9 and 0 for 10', () => {
  const s = L.createSession(L.createProblem('-', 52, 17));
  typeAll(s, '5');
  assert.equal(L.type(s, '3'), false);
  assert.equal(s.active, 'm1');
  typeAll(s, '13');
  assert.ok(L.check(s).solved);
});

test('backspace erases here first, then steps back', () => {
  const s = L.createSession(L.createProblem('+', 57, 68));
  typeAll(s, '51');
  L.backspace(s);
  assert.equal(s.active, 'm1');
  assert.deepEqual(s.values, { r0: '5' });
  L.backspace(s);
  assert.equal(s.active, 'r0');
  assert.deepEqual(s.values, {});
  L.backspace(s);
  assert.equal(s.active, 'r0');
});

test('arrows stay inside the editable cells', () => {
  const s = L.createSession(L.createProblem('+', 57, 68));
  assert.equal(L.move(s, 'right'), false);
  assert.equal(L.move(s, 'down'), false);
  L.move(s, 'left');
  L.move(s, 'up');
  assert.equal(s.active, 'm1');
  assert.equal(L.move(s, 'left'), false);
  L.move(s, 'down');
  assert.equal(s.active, 'r1');
});

test('a solved example is locked', () => {
  const s = L.createSession(L.createProblem('+', 1, 2));
  typeAll(s, '3');
  L.check(s);
  assert.equal(L.type(s, '4'), false);
  L.backspace(s);
  assert.equal(s.values.r0, '3');
});

test('own numbers are validated', () => {
  const { problem } = L.ownProblem('-', '0304', '178');
  assert.deepEqual([problem.a, problem.op, problem.b], ['304', '-', '178']);
  assert.equal(L.ownProblem('+', '12', '').error, 'empty');
  assert.equal(L.ownProblem('-', '3', '5').error, 'negative');
  assert.equal(L.ownProblem(':', '3', '0').error, 'zeroDivisor');
  assert.equal(L.ownProblem('*', '1234567', '1').error, 'tooLong');
});

test('fixing the last mistake leaves the cursor where it is', () => {
  const session = L.createSession(L.createProblem('+', 27, 15));
  L.type(session, '3');
  L.move(session, 'down'); // skip the carry on purpose
  L.type(session, '4');
  L.check(session);
  session.active = 'r0';
  L.type(session, '2');
  assert.equal(session.active, 'r0');
  assert.equal(L.check(session).solved, true);
});

// ---- Saving ----

const SETTINGS = {
  op: '-', digits: 3, second: 2, regroup: false, remainder: true, decimals: 2, secondDecimal: true,
};

function assertRestored(session) {
  const text = L.serialize(session, SETTINGS);
  const copy = L.parse(text);
  for (const name of ['values', 'wrong', 'erased', 'comma', 'commaWrong', 'active', 'solved']) {
    assert.deepEqual(copy.session[name], session[name], name);
  }
  assert.deepEqual(copy.session.problem, session.problem);
  assert.equal(L.serialize(copy.session, copy.settings), text, 'same state, same text');
  return copy.session;
}

test('a saved example comes back in every state', () => {
  const s = L.createSession(L.createProblem('-', 52, 17));
  assertRestored(s);
  typeAll(s, '4.');
  L.move(s, 'up');
  assertRestored(s);
  L.select(s, 'r1');
  typeAll(s, '3');
  L.check(s);
  assert.deepEqual(Object.keys(s.wrong), ['r0']);
  assertRestored(s);
  L.erase(s);
  assert.deepEqual(s.erased, { r0: true });
  const copy = assertRestored(s);
  typeAll(copy, '5');
  assert.ok(L.check(copy).solved);
  const solved = assertRestored(copy);
  assert.equal(L.type(solved, '1'), false);
});

test('every operation comes back while it is being solved', () => {
  for (const [op, a, b] of [['+', 478, 356], ['*', 407, 230], [':', 738, 6], ['*', 999999, 999999]]) {
    let s = L.createSession(L.createProblem(op, a, b));
    for (const key of s.problem.steps) {
      assert.equal(s.active, key);
      typeAll(s, [s.problem.cells[key].expected]);
      s = assertRestored(s);
    }
    assert.ok(L.check(s).solved);
  }
});

test('level settings come back, damaged ones are replaced one by one', () => {
  const s = L.createSession(L.createProblem('-', 52, 17));
  assert.deepEqual(L.parse(L.serialize(s, SETTINGS)).settings, SETTINGS);
  const settings = (value) => L.parse(JSON.stringify({ settings: value })).settings;
  const standard = {
    op: '+', digits: 2, second: 1, regroup: true, remainder: false, decimals: 0, secondDecimal: false,
  };
  assert.deepEqual(settings(undefined), standard);
  assert.deepEqual(settings({ digits: 99, second: '2', regroup: 0, remainder: 1, decimals: 4, secondDecimal: 1 }), standard);
  assert.deepEqual(settings({ digits: 4, second: 0 }), { ...standard, digits: 4 });
});

test('a damaged or foreign saved example is not used', () => {
  const broken = [null, undefined, '', '{', 'null', '5', '[]', '"x"', '{"op":"+"}', '{"op":"^","a":1,"b":2}',
    '{"op":"+","a":"1,2,3","b":"2"}', '{"op":"+","a":"","b":"2"}', '{"op":"+","a":[1],"b":"2"}',
    '{"op":"+","a":-1,"b":2}', '{"op":"+","a":1.5,"b":2}', '{"op":"-","a":1,"b":2}',
    '{"op":":","a":1,"b":0}', '{"op":"*","a":1e9,"b":2}', '{"op":"+","a":1e300,"b":2}', '{"op":["+"],"a":1,"b":2}'];
  for (const text of broken) {
    const { session, settings } = L.parse(text);
    assert.equal(session, null, String(text));
    assert.ok(L.generateProblem(settings));
  }
});

test('damaged parts of a saved example are left out', () => {
  const load = (changes) => L.parse(JSON.stringify({ op: '-', a: 52, b: 17, ...changes })).session;
  const s = load({
    values: { r0: '4', r1: 3, m1: '7', evil: '1', constructor: '1' },
    wrong: ['r0', 'r1', 'evil', 5], erased: ['r0', 'm1'], active: 'constructor', solved: true,
  });
  assert.deepEqual([s.values, s.wrong, s.erased], [{ r0: '4' }, { r0: true }, { m1: true }]);
  assert.deepEqual([s.active, s.solved], ['r0', false]);
  assert.deepEqual(load({ values: { r0: '5' }, wrong: ['r0'] }).wrong, {}, 'a right digit is not marked');
  for (const bad of [null, 5, 'x', []]) assert.ok(load({ values: bad, wrong: bad, erased: bad, settings: bad }));
});

test('the open view comes back, also from the old format', () => {
  const screen = (value) => L.parseScreen(JSON.stringify(value));
  const own = { op: ':', texts: ['73,8', '5,'], places: 2, field: 1 };
  assert.deepEqual(screen({ view: 'table', backTo: 'sheet', own }), { view: 'table', backTo: 'sheet', own });
  assert.equal(L.parseScreen('sheet').view, 'sheet');
  const standard = { view: 'paper', backTo: 'paper', own: { op: '+', texts: ['', ''], places: 0, field: 0 } };
  for (const text of [null, '', 'x', '{', '[]', '{"view":"x","backTo":"table","own":{"texts":["12345678901",5],"places":9,"op":1}}']) {
    assert.deepEqual(L.parseScreen(text), standard);
  }
  assert.deepEqual(screen({ view: 'own', own: { op: ':', texts: ['738', ''], field: 1 } }).own.texts, ['738', '']);
});

// ---- Decimals ----

// The example with all its commas, as a pupil sees it at the end: "3,6" is "3," and "6".
function written(p) {
  const rows = picture(p).map((row) => [...row.padEnd(p.cols)]);
  const at = new Set(p.commas.filter((c) => !c.extra).map((c) => `${c.x},${c.y}`));
  if (p.comma && p.comma.after) at.add(`${p.cells[p.comma.after].x},${p.cells[p.comma.after].y}`);
  return rows.map((row, y) => row.map((text, x) => text + (at.has(`${x},${y}`) ? ',' : '')).join('').trimEnd());
}

// Types everything as a child who makes no mistakes, the comma when it is due.
function solveDecimal(session) {
  const p = session.problem;
  for (const key of p.steps) {
    assert.equal(session.active, key);
    if (L.needsComma(session)) typeAll(session, ',');
    typeAll(session, [p.cells[key].expected]);
  }
  if (L.needsComma(session)) {
    L.select(session, p.comma.after);
    typeAll(session, ',');
  }
  assert.ok(L.check(session).solved, `${p.a} ${p.op} ${p.b}`);
}

test('addition: comma under comma, different numbers of digits after it', () => {
  const p = L.createProblem('+', '2,398', '14,8');
  assert.deepEqual(written(p), [
    ' _1__',
    '  2,398',
    '+14,8oo',
    ' 17,198',
  ]);
  assert.equal(p.answer, '17,198');
  solveDecimal(L.createSession(p));
});

test('subtraction from a number with fewer digits after the comma; added zeros are optional', () => {
  const p = L.createProblem('-', '1,5', '0,627');
  assert.deepEqual(written(p).slice(1), [' 1,5oo', '-0,627', ' 0,873']);
  const s = L.createSession(p);
  typeAll(s, '3.7.8.0');
  assert.ok(L.check(s).solved, 'without the zeros');
  const withZeros = L.createSession(p);
  L.select(withZeros, 'a1');
  typeAll(withZeros, '00');
  assert.equal(withZeros.active, 'r0', 'then the answer');
  typeAll(withZeros, '3.7.8.0');
  assert.ok(L.check(withZeros).solved);
  const wrong = L.createSession(p);
  L.select(wrong, 'a1');
  typeAll(wrong, '5');
  assert.deepEqual(L.check(wrong).wrong, ['a1']);
});

test('a whole number gets its comma only together with the added zeros', () => {
  const p = L.createProblem('-', 5, '3,27');
  assert.deepEqual(p.commas[0], { x: 1, y: 1, with: 'a1' });
  solveDecimal(L.createSession(p));
});

test('zeros at the end of a decimal answer are optional, the one before the comma is not', () => {
  const s = L.createSession(L.createProblem('+', '1,5', '2,5'));
  assert.equal(s.problem.answer, '4');
  L.select(s, 'r1');
  typeAll(s, '4');
  assert.ok(L.check(s).solved);
  const small = L.createSession(L.createProblem('-', '1,2', '0,5'));
  typeAll(small, '7');
  assert.deepEqual(L.check(small).missing, ['r1']);
  assert.equal(L.createProblem('-', '5,00', '3,27').a, '5,00', 'typed zeros stay');
});

test('arrow down from an optional mark leads to the answer, not to an added zero', () => {
  const s = L.createSession(L.createProblem('-', '1,5', '0,627'));
  typeAll(s, '3');
  assert.equal(s.active, 'm1');
  L.move(s, 'down');
  assert.equal(s.active, 'r1');
});

test('multiplication of decimals: last digits under each other, comma by the pupil', () => {
  const p = L.createProblem('*', '2,5', '1,3');
  assert.deepEqual(written(p), ['  2,5', ' *1,3', '  75', '+25', ' 3,25']);
  const s = L.createSession(p);
  typeAll(s, '57' + '52' + '523');
  assert.deepEqual(L.check(s), { solved: false, wrong: [], missing: [], comma: 'missing' });
  assert.equal(s.active, 'r2', 'the cursor stays');
  typeAll(s, ',');
  assert.ok(L.check(s).solved);
});

test('zeros are added in front when the product has too few digits', () => {
  const p = L.createProblem('*', '0,25', '0,3');
  assert.deepEqual(written(p).slice(1), ['  0,25', ' * 0,3', ' 0,075']);
  solveDecimal(L.createSession(p));
});

test('a comma mistake is reported apart from wrong digits', () => {
  const s = L.createSession(L.createProblem('*', '2,5', 3));
  typeAll(s, '5');
  typeAll(s, '1,7');
  assert.equal(s.comma, 'r1', 'typed while the cursor was on the mark above that digit');
  L.select(s, 'r0');
  typeAll(s, ',');
  assert.deepEqual(L.check(s), { solved: false, wrong: [], missing: [], comma: 'wrong' });
  assertRestored(s);
  L.select(s, 'r0');
  typeAll(s, '4');
  assert.deepEqual(L.check(s), { solved: false, wrong: ['r0'], missing: [], comma: 'wrong' });
  typeAll(s, '5');
  L.select(s, 'r1');
  typeAll(s, '.');
  assert.ok(L.check(s).solved);
  assertRestored(s);
  assert.equal(L.type(s, ','), false, 'locked');
});

test('division of a decimal goes on after the comma', () => {
  const p = L.createProblem(':', '10,5', 3);
  assert.deepEqual(written(p), [' 10,53', '- 9 3,5', '  15', ' -15', '   0']);
  assert.equal(p.answer, '3,5');
  const s = L.createSession(p);
  typeAll(s, '391,5');
  assert.equal(s.comma, 'q0');
  solveDecimal(L.createSession(p));
});

test('division adds zeros: 3,6 : 8 = 0,45 and 3 : 4 = 0,75', () => {
  const p = L.createProblem(':', '3,6', 8);
  assert.deepEqual(written(p), [' 3,68', '-320,45', '  40', ' -40', '   0']);
  const s = L.createSession(p);
  typeAll(s, '0,43240' + '5400');
  assert.ok(L.check(s).solved);
  const q = L.createProblem(':', 3, 4, 2);
  assert.deepEqual(written(q), [' 3,o4', '-280,75', '  20', ' -20', '   0']);
  const t = L.createSession(q);
  typeAll(t, '0,');
  assert.equal(t.active, 'z2');
  L.move(t, 'down'); // the zero in the dividend may be left out
  typeAll(t, '728205200');
  assert.ok(L.check(t).solved);
  solveDecimal(L.createSession(q));
});

test('division that does not end stops at the chosen number of digits', () => {
  for (const [places, answer] of [[1, '0,6'], [2, '0,66'], [4, '0,6666']]) {
    const p = L.createProblem(':', 2, 3, places);
    assert.deepEqual([p.answer, p.endless, p.remainder], [answer, true, 0]);
    solveDecimal(L.createSession(p));
  }
  assert.equal(L.createProblem(':', 1, 11, 3).answer, '0,090', 'the last zero is a digit of 0,0909...');
  assert.equal(L.createProblem(':', 1, 8, 4).answer, '0,125');
  assert.equal(L.createProblem(':', 1, 8, 4).endless, false);
  assert.deepEqual([L.createProblem(':', 7, 2).answer, L.createProblem(':', 7, 2).remainder], ['3', 1]);
});

test('division by a decimal shows the example with both commas moved', () => {
  const p = L.createProblem(':', '1,61', '0,7');
  assert.deepEqual(p.moved, { a: '16,1', b: '7' });
  assert.deepEqual(written(p).slice(0, 3), [' 1,61:0,7=', ' 16,17', '-14 2,3']);
  assert.equal(p.answer, '2,3');
  solveDecimal(L.createSession(p));
  assert.deepEqual(L.createProblem(':', '1,2', '0,05').moved, { a: '120', b: '5' });
  assert.deepEqual(L.createProblem(':', '0,0161', '0,7').moved, { a: '0,161', b: '7' });
});

test('a comma in a whole quotient is a mistake', () => {
  const s = L.createSession(L.createProblem(':', '1,5', '0,5'));
  typeAll(s, '3,');
  typeAll(s, '150');
  assert.equal(L.check(s).comma, 'wrong');
  L.select(s, 'q0');
  typeAll(s, ',');
  assert.equal(s.comma, null);
  assert.ok(L.check(s).solved);
});

test('backspace removes the comma that was just typed, then the digit', () => {
  const s = L.createSession(L.createProblem(':', '10,5', 3));
  typeAll(s, '3,');
  L.backspace(s);
  assert.deepEqual([s.comma, s.values], [null, { q0: '3' }]);
  const m = L.createSession(L.createProblem('*', '2,5', 3));
  typeAll(m, '51,');
  L.select(m, 'r1');
  L.backspace(m);
  assert.deepEqual([m.comma, m.values], [null, { r0: '5', m1: '1' }]);
});

test('the same keys are a borrow dot or a comma', () => {
  for (const key of ['.', ',']) {
    const whole = L.createSession(L.createProblem('-', 52, 17));
    typeAll(whole, ['5', key]);
    assert.equal(whole.values.m1, '1');
  }
  const s = L.createSession(L.createProblem('-', '5,2', '1,7'));
  typeAll(s, '5');
  assert.equal(L.type(s, ','), false, 'here it must not become a borrow dot');
  typeAll(s, '.3');
  assert.ok(L.check(s).solved);
});

test('a comma before the quotient or in a partial product is refused', () => {
  assert.equal(L.type(L.createSession(L.createProblem(':', '10,5', 3)), ','), false);
  assert.equal(L.type(L.createSession(L.createProblem('*', '2,5', '1,3')), ','), false);
  assert.equal(L.type(L.createSession(L.createProblem('*', 25, 13)), ','), false);
});

test('work is there from the first digit or comma until the example is solved', () => {
  const s = L.createSession(L.createProblem('+', 1, 2));
  assert.equal(L.hasWork(s), false);
  typeAll(s, '4');
  assert.equal(L.hasWork(s), true);
  L.erase(s);
  assert.equal(L.hasWork(s), false);
  typeAll(s, '3');
  L.check(s);
  assert.equal(L.hasWork(s), false);
});

test('limits of length depend on the operation', () => {
  const error = (op, a, b) => L.ownProblem(op, a, b).error;
  assert.equal(error('+', '9999999999', '0,123456789'), undefined);
  assert.equal(error('-', '12345678901', '1'), 'tooLong');
  assert.equal(error(':', '41403600', '1800'), undefined);
  assert.equal(error(':', '123456789', '5'), 'tooLong');
  assert.equal(error(':', '5', '12345'), 'tooLong');
  assert.equal(error('*', '123456', '1234'), undefined);
  assert.equal(error('*', '1234', '123456'), undefined);
  assert.equal(error('*', '12345', '12345'), 'tooLong');
  assert.equal(error(':', '1', '0,00'), 'zeroDivisor');
  assert.equal(error('-', '1,09', '1,1'), 'negative');
  assert.equal(L.ownProblem('+', '5,', '05.20').problem.b, '5,20');
  assert.equal(L.ownProblem('+', '5,', '1').problem.a, '5');
});

// The same arithmetic done independently, with BigInt: n = value * 10 ** frac.
const big = (text) => {
  const [whole, frac = ''] = text.split(',');
  return { n: BigInt(whole + frac), frac: frac.length };
};
const trim = (value) => (value.includes(',') ? value.replace(/,?0*$/, '') : value);
const text = (n, frac) => {
  const digits = String(n).padStart(frac + 1, '0');
  const at = digits.length - frac;
  return frac ? `${digits.slice(0, at)},${digits.slice(at)}` : digits;
};

function expectedAnswer(op, aText, bText, places) {
  const a = big(aText);
  const b = big(bText);
  const frac = Math.max(a.frac, b.frac);
  const x = a.n * 10n ** BigInt(frac - a.frac);
  const y = b.n * 10n ** BigInt(frac - b.frac);
  if (op === '+') return trim(text(x + y, frac));
  if (op === '-') return trim(text(x - y, frac));
  if (op === '*') return trim(text(a.n * b.n, a.frac + b.frac));
  const scaled = x * 10n ** BigInt(places);
  const quotient = text(scaled / y, places);
  return scaled % y ? quotient : trim(quotient);
}

// What the pupil writes in the answer row, with the comma.
function answerRow(p) {
  const prefix = p.op === ':' ? 'q' : 'r';
  const keys = Object.keys(p.cells).filter((k) => k[0] === prefix).sort((k, m) => p.cells[k].x - p.cells[m].x);
  const last = p.cells[keys[0]].y;
  const printed = p.commas.find((c) => c.y === last && '+-'.includes(p.op));
  const after = p.comma ? p.comma.after : printed && keys.find((k) => p.cells[k].x === printed.x);
  return keys.map((k) => p.cells[k].expected + (k === after ? ',' : '')).join('')
    .replace(/^0+(?=\d)/, '');
}

test('random decimals of every operation agree with independent arithmetic', () => {
  const rng = seeded(11);
  const between = (min, max) => min + Math.floor(rng() * (max - min + 1));
  const number = (max) => {
    const digits = Array.from({ length: between(1, max) }, () => between(0, 9)).join('');
    const frac = between(0, digits.length - 1);
    const whole = digits.slice(0, digits.length - frac).replace(/^0+(?=\d)/, '');
    return frac ? `${whole},${digits.slice(-frac)}` : whole;
  };
  const limits = { '+': [10, 10], '-': [10, 10], '*': [6, 4], ':': [8, 4] };
  const solvedCount = { '+': 0, '-': 0, '*': 0, ':': 0 };
  for (let i = 0; i < 20000; i++) {
    const op = '+-*:'[i % 4];
    const [a, b] = limits[op].map(number);
    const places = between(1, 4);
    const result = L.ownProblem(op, a, b, places);
    if (result.error) {
      assert.ok(result.error === 'negative' || result.error === 'zeroDivisor', `${a}${op}${b} ${result.error}`);
      continue;
    }
    const p = result.problem;
    picture(p);
    const name = `${a} ${op} ${b} (${places})`;
    // Digits that the dividend has after its comma was moved are always used.
    const moved = op === ':' ? Math.max(places, big(p.a).frac - big(p.b).frac) : 0;
    const expected = expectedAnswer(op, a, b, moved);
    assert.equal(p.answer, expected, name);
    assert.equal(p.endless ? answerRow(p) : trim(answerRow(p)), expected, name);
    if (op === ':') {
      const exact = big(expected).n * big(b).n * 10n ** BigInt(big(a).frac) ===
        big(a).n * 10n ** BigInt(big(b).frac + big(expected).frac);
      assert.equal(p.endless, !exact, name);
    }
    for (const c of p.commas) assert.ok(c.x >= 0 && c.x < p.cols && c.y < p.rows, name);
    const s = L.createSession(p);
    solveDecimal(s);
    solvedCount[op]++;
    if (i % 20 < 4) assertRestored(s);
  }
  for (const op of '+-*:') assert.ok(solvedCount[op] > 2000, op);
});

test('generated decimals respect their options and can be saved', () => {
  const rng = seeded(5);
  const fraction = (value) => (value.split(',')[1] || '').length;
  for (const decimals of [1, 2, 3]) {
    for (const digits of [2, 3, 5, 6]) {
      for (const flag of [true, false]) {
        for (let i = 0; i < 40; i++) {
          const common = { digits, decimals, regroup: flag, secondDecimal: flag, second: 1 + (i % 4), remainder: flag };
          for (const op of '+-*:') {
            const p = L.generateProblem({ op, ...common }, rng);
            const name = `${p.a} ${op} ${p.b}`;
            const places = Math.min(decimals, digits);
            if (op === ':') {
              assert.equal(fraction(p.answer), places, name);
              assert.equal(p.endless, false, name);
            } else if (op === '*') {
              assert.equal(fraction(p.a), places, name);
            } else {
              assert.equal(Math.max(fraction(p.a), fraction(p.b)), places, name);
              assert.equal(L.needsRegrouping(p), flag, name);
            }
            if (op === '*' || op === ':') assert.equal(p.b.includes(','), flag, name);
            assert.notEqual(p.answer, '0', name);
            assertRestored(L.createSession(p));
          }
        }
      }
    }
  }
});

test('the longest generated examples can be made and saved', () => {
  const rng = seeded(9);
  for (const [op, digits] of [['+', 10], ['-', 10], ['*', 6], [':', 8]]) {
    for (const decimals of [0, 3]) {
      for (let i = 0; i < 50; i++) {
        const options = { op, digits, second: 4, decimals, regroup: true, secondDecimal: true, remainder: false };
        const s = L.createSession(L.generateProblem(options, rng));
        solveDecimal(s);
        assertRestored(s);
      }
    }
  }
});

test('an example saved by an earlier version still loads', () => {
  const old = (value) => L.parse(JSON.stringify(value));
  const { session, settings } = old({
    op: ':', a: 738, b: 6, values: { q0: '1', p1_1: '6', d2_1: '2' }, wrong: ['d2_1'], erased: [],
    active: 'd2_1', solved: false, settings: { digits: 3, second: 1, regroup: true, remainder: false },
  });
  assert.deepEqual([session.problem.a, session.problem.b, session.active], ['738', '6', 'd2_1']);
  assert.deepEqual(session.values, { q0: '1', p1_1: '6', d2_1: '2' });
  assert.deepEqual(session.wrong, { d2_1: true });
  assert.deepEqual([settings.digits, settings.decimals], [3, 0]);
  for (const op of ['*', ':']) assert.ok(old({ op, a: 999999, b: 123456 }).session, 'longer than allowed now');
});

// ---- The list of steps ----

// States as letters, calculations as text: "d7 + 9 = 16" is a finished stage.
function stages(session) {
  const text = { equals: ' = ', written: ' -> ', taken: ' takes ', number: '' };
  return L.progress(session).stages.map(({ state, calculation: c }) =>
    state[0] + (c ? c.left + text[c.form] + c.right : ''));
}

// Writes the expected digits of the first `count` steps; `instead` replaces some of them.
function write(session, count, instead = {}) {
  for (const key of session.problem.steps.slice(0, count)) {
    L.select(session, key);
    const value = key in instead ? instead[key] : session.problem.cells[key].expected;
    if (value) L.type(session, value);
  }
  return session;
}

const begin = (...args) => L.createSession(L.createProblem(...args));

test('steps of addition: a place is done when its digit and carry are written', () => {
  const session = begin('+', '458,7', '264,9');
  assert.deepEqual(L.progress(session).stages.map((s) => [s.kind, s.place]),
    [['column', -1], ['column', 0], ['column', 1], ['column', 2], ['check', 0]]);
  write(session, 1);
  assert.deepEqual(stages(session), ['n', 'n', 'n', 'n', 'n']);
  assert.equal(L.progress(session).now, 0); // the carry still belongs to the tenths
  write(session, 4);
  assert.deepEqual(stages(session), ['d7 + 9 = 16', 'd8 + 4 + 1 = 13', 'n', 'n', 'n']);
  write(session, 99);
  assert.equal(L.progress(session).now, 4);
  L.check(session);
  assert.deepEqual(stages(session), ['d7 + 9 = 16', 'd8 + 4 + 1 = 13', 'd5 + 6 + 1 = 12', 'd4 + 2 + 1 = 7', 'd']);
});

test('steps of the other operations', () => {
  assert.deepEqual(stages(write(begin('-', 603, 247), 99)), ['d13 − 7 = 6', 'd9 − 4 = 5', 'd5 − 2 = 3', 'n']);
  assert.deepEqual(stages(write(begin('+', 99, 1), 99)), ['d9 + 1 = 10', 'd9 + 1 = 10', 'n']);
  assert.deepEqual(stages(write(begin('*', 247, 6), 99)), ['d7 · 6 = 42', 'd4 · 6 + 4 = 28', 'd2 · 6 + 2 = 14', 'n']);
  assert.deepEqual(stages(write(begin('*', 247, 36), 99)), ['d1482', 'd741', 'd8892', 'n']);
  assert.deepEqual(stages(write(begin('*', 25, 0), 99)), ['d25 · 0 = 0', 'n']);
  assert.deepEqual(stages(write(begin(':', 738, 6), 99)),
    ['d7 : 6 takes 1', 'd13 : 6 takes 2', 'd18 : 6 takes 3', 'n']);
});

test('the comma is a step of its own, when it is due', () => {
  const division = begin(':', 3, 4, 3);
  write(division, 1);
  L.select(division, 'z2');
  assert.equal(L.progress(division).stages[L.progress(division).now].kind, 'comma');
  L.select(division, 'q0');
  L.type(division, ',');
  write(division, 99, { z2: '' }); // the zero in "3,0" is optional
  assert.deepEqual(stages(division), ['d3 : 4 takes 0', 'd', 'd30 : 4 takes 7', 'd20 : 4 takes 5', 'n']);

  const product = write(begin('*', '0,2', '0,3'), 99);
  assert.deepEqual(L.progress(product).stages.map((s) => s.kind), ['column', 'leading', 'comma', 'check']);
  assert.equal(L.progress(product).now, 2);
  L.select(product, 'r1');
  L.type(product, ',');
  assert.equal(L.progress(product).now, 3);
  L.check(product);
  assert.equal(L.progress(product).now, 2);
});

test('a done step shows what the pupil wrote, right or wrong, until the check', () => {
  const session = write(begin('+', 47, 38), 99, { r0: '4', m1: '2' });
  assert.deepEqual(stages(session), ['d7 + 8 = 24', 'd4 + 3 + 2 = 8', 'n']);
  L.check(session);
  assert.deepEqual(stages(session), ['n', 'd4 + 3 + 2 = 8', 'n']);
  L.select(session, 'r1');
  assert.equal(stages(session)[0], 'a');
});

test('a skipped mark is not given away', () => {
  assert.deepEqual(stages(write(begin('+', 47, 38), 99, { m1: '' })), ['d7 + 8 -> 5', 'd4 + 3 -> 8', 'n']);
  assert.deepEqual(stages(write(begin('-', 52, 38), 99, { m1: '' })), ['d2 − 8 -> 4', 'd5 − 3 -> 1', 'n']);
});

test('the list never depends on the right digits', () => {
  const rng = seeded(5);
  const digit = () => String(Math.floor(rng() * 10));
  const numbers = { '+': [4, 3], '-': [4, 3], '*': [4, 2], ':': [5, 2] };
  for (let i = 0; i < 400; i++) {
    const op = '+-*:'[i % 4];
    const [a, b] = numbers[op].map((length) => 1 + Math.floor(rng() * (10 ** length - 1)));
    const places = i % 8 > 3 ? 2 : 0;
    const make = () => begin(op, op === '-' ? Math.max(a, b) : a, op === '-' ? Math.min(a, b) : b, places);
    const session = make();
    const keys = session.problem.steps.slice(0, Math.floor(rng() * (session.problem.steps.length + 1)));
    const typed = Object.fromEntries(keys.map((key) => [key, digit()]));
    write(session, keys.length, typed);
    const other = make();
    Object.values(other.problem.cells).forEach((cell) => {
      if (cell.expected && !cell.optional) cell.expected = digit();
    });
    write(other, keys.length, typed);
    assert.deepEqual(L.progress(session), L.progress(other), `${a} ${op} ${b}`);
    for (const stage of L.progress(session).stages) {
      if (stage.state !== 'done') assert.equal(stage.calculation, null);
    }
  }
});

test('the places of a division follow the dividend and the quotient', () => {
  const { cells } = L.createProblem(':', '73,8', 6);
  assert.deepEqual(['q0', 'q1', 'q2'].map((key) => cells[key].place), [1, 0, -1]);
  assert.deepEqual(['d2_1', 'd2_2', 'd4_3'].map((key) => cells[key].place), [1, 0, -1]);
});
