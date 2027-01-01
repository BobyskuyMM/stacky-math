'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const K = require('../js/keys.js');

test('letter shortcuts work in both layouts and only in their view', () => {
  assert.equal(K.shortcut('t', 'KeyT', 'paper'), 'table');
  assert.equal(K.shortcut('е', 'KeyT', 'sheet'), 'table'); // the Ukrainian letter on that key
  assert.equal(K.shortcut('Т', 'KeyN', 'own'), 'table');   // the Cyrillic letter itself
  assert.equal(K.shortcut('k', 'KeyK', 'paper'), 'steps');
  assert.equal(K.shortcut('k', 'KeyK', 'sheet'), '');
  assert.equal(K.shortcut('m', 'KeyM', 'sheet'), 'small');
  assert.equal(K.shortcut('з', 'KeyP', 'sheet'), 'check');
  assert.equal(K.shortcut('п', 'KeyG', 'sheet'), 'check');
  assert.equal(K.shortcut('p', 'KeyP', 'paper'), '');
});

test('plus and minus change the size only where they write nothing', () => {
  for (const view of ['paper', 'table']) {
    assert.equal(K.shortcut('+', 'Equal', view), 'bigger');
    assert.equal(K.shortcut('=', 'Equal', view), 'bigger');
    assert.equal(K.shortcut('-', 'Minus', view), 'smaller');
  }
  for (const view of ['own', 'sheet']) assert.equal(K.shortcut('+', 'Equal', view), '');
});

test('digits and named keys are never shortcuts', () => {
  for (const key of ['5', 'Enter', 'ArrowLeft', 'Tab', ',']) assert.equal(K.shortcut(key, '', 'paper'), '');
});

test('without shortcuts a character works only in the work area, other keys everywhere', () => {
  assert.equal(K.isAllowed('5', true, false), true);
  assert.equal(K.isAllowed('5', false, true), true);
  assert.equal(K.isAllowed('5', false, false), false);
  assert.equal(K.isAllowed('Enter', false, false), true);
});

test('Tab goes round inside a window', () => {
  assert.equal(K.nextStop(3, 0, false), 1);
  assert.equal(K.nextStop(3, 2, false), 0);
  assert.equal(K.nextStop(3, 0, true), 2);
  assert.equal(K.nextStop(3, -1, false), 0);
  assert.equal(K.nextStop(3, -1, true), 2);
  assert.equal(K.nextStop(1, 0, true), 0);
});
