// Keyboard rules that need no DOM: the one-key shortcuts that can be switched off, and the order of Tab
// inside a window. Loaded as a plain <script> in the browser and with require() in tests.
var StackyKeys = (function () {
  'use strict';

  // By the place on the keyboard, in any layout, or by the letter itself (Latin or Cyrillic).
  // P is also the first letter of the word on its button.
  var LETTERS = [
    { action: 'table', code: 'KeyT', letters: ['t', '\u0442'], views: ['paper', 'own', 'table', 'sheet'] },
    { action: 'steps', code: 'KeyK', letters: ['k', '\u043a'], views: ['paper'] },
    { action: 'small', code: 'KeyM', letters: ['m', '\u043c'], views: ['sheet'] },
    { action: 'check', code: 'KeyP', letters: ['p', '\u043f'], views: ['sheet'] }
  ];
  var SIZES = { '+': 'bigger', '=': 'bigger', '-': 'smaller', '\u2212': 'smaller' };

  // The action of a key that writes nothing: 'table', 'steps', 'small', 'check', 'bigger', 'smaller'
  // or ''. Ask only after the keys that write, some of them are letters too.
  function shortcut(key, code, view) {
    var found = LETTERS.find(function (item) {
      return item.views.includes(view) && (code === item.code || item.letters.includes(key.toLowerCase()));
    });
    if (found) return found.action;
    return (view === 'paper' || view === 'table') && SIZES[key] || '';
  }

  // May this key do anything? With the shortcuts switched off a single character works only while the
  // focus is where it writes, so that a stray or dictated letter changes nothing.
  function isAllowed(key, shortcutsOn, focusInWork) {
    return shortcutsOn || key.length > 1 || focusInWork;
  }

  // Which of `count` controls of a window Tab goes to. index: the focused one, -1 = none of them.
  function nextStop(count, index, back) {
    if (index < 0) return back ? count - 1 : 0;
    return (index + (back ? count - 1 : 1)) % count;
  }

  return { shortcut: shortcut, isAllowed: isAllowed, nextStop: nextStop };
})();

if (typeof module !== 'undefined') module.exports = StackyKeys;
