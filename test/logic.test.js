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

// The example as rows of text, with the expected values in the editable cells.
function picture(p) {
  const rows = Array.from({ length: p.rows }, () => Array(p.cols).fill(' '));
  const put = (x, y, text) => {
    assert.ok(x >= 0 && x < p.cols && y >= 0 && y < p.rows, `inside the paper: ${x},${y}`);
    assert.equal(rows[y][x], ' ', `one symbol per square: ${p.a}${p.op}${p.b} at ${x},${y}`);
    rows[y][x] = text;
  };
  p.givens.forEach((g) => put(g.x, g.y, g.text));
  Object.values(p.cells).forEach((c) => put(c.x, c.y, c.expected || '_'));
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
    assert.equal(p.answer, written);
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
  assert.deepEqual([s.problem.answer, s.problem.remainder], [100, 5]);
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
  assert.deepEqual([p.answer, p.remainder], [0, 12]);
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
  assert.deepEqual(L.check(s), { solved: false, wrong: ['r0', 'r2'], missing: [] });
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
  assert.deepEqual(L.check(s), { solved: false, wrong: [], missing: ['r1'] });
  assert.equal(s.active, 'r1');
});

test('borrow cell accepts only the dot or 1', () => {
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
  assert.deepEqual([problem.a, problem.op, problem.b], [304, '-', 178]);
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

const SETTINGS = { op: '-', digits: 3, second: 2, regroup: false, remainder: true };

function assertRestored(session) {
  const text = L.serialize(session, SETTINGS);
  const copy = L.parse(text);
  for (const name of ['values', 'wrong', 'erased', 'active', 'solved']) {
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
  const standard = { op: '+', digits: 2, second: 1, regroup: true, remainder: false };
  assert.deepEqual(settings(undefined), standard);
  assert.deepEqual(settings({ digits: 99, second: '2', regroup: 0, remainder: 1 }), standard);
  assert.deepEqual(settings({ digits: 4, second: 0 }), { ...standard, digits: 4 });
});

test('a damaged or foreign saved example is not used', () => {
  const broken = [null, undefined, '', '{', 'null', '5', '[]', '"x"', '{"op":"+"}', '{"op":"^","a":1,"b":2}',
    '{"op":"+","a":"1","b":2}', '{"op":"+","a":-1,"b":2}', '{"op":"+","a":1.5,"b":2}', '{"op":"-","a":1,"b":2}',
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
  const own = { op: ':', texts: ['738', ''], field: 1 };
  assert.deepEqual(screen({ view: 'table', backTo: 'sheet', own }), { view: 'table', backTo: 'sheet', own });
  assert.equal(L.parseScreen('sheet').view, 'sheet');
  const standard = { view: 'paper', backTo: 'paper', own: { op: '+', texts: ['', ''], field: 0 } };
  for (const text of [null, '', 'x', '{', '[]', '{"view":"x","backTo":"table","own":{"texts":["1234567",5],"op":1}}']) {
    assert.deepEqual(L.parseScreen(text), standard);
  }
});
