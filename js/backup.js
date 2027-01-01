// The backup file: all sheets, the current example and the settings in one JSON text. No DOM. Loaded
// as a plain <script> in the browser and with require() in tests.
//
// { app, format, version, pages: [{ number, sheet }], current, example, settings: { scale, steps } }
// `sheet` and `example` are what sheet.js and logic.js save. Raise FORMAT when older versions of the app
// could not read the file; files of every older format must stay readable.
//
// A file may come from anywhere. `read` accepts it whole or not at all: if the parsers of sheet.js and
// logic.js would leave anything out, the file counts as damaged, so no work disappears unnoticed.
var StackyBackup = (function (Sheet, Logic) {
  'use strict';

  var APP = 'stacky-math';
  var FORMAT = 2;                  // 2: the sign · on sheets, 9 and 10 above a column in subtraction
  var MAX_SIZE = 12 * 1024 * 1024; // 30 completely filled sheets are about half of this
  var MAX_NUMBER = 1000000;        // of a page; new pages get higher numbers, so leave room

  function isObject(value) { return Boolean(value) && typeof value === 'object' && !Array.isArray(value); }

  // state: { version, pages: [{ number, sheet }], current (a page number), example (text), scale, steps }
  function create(state) {
    return JSON.stringify({
      app: APP, format: FORMAT, version: state.version,
      pages: state.pages.map(function (page) {
        return { number: page.number, sheet: JSON.parse(Sheet.serialize(page.sheet)) };
      }),
      current: state.current,
      example: JSON.parse(state.example),
      settings: { scale: state.scale, steps: state.steps }
    });
  }

  function isSameCell(a, b) {
    var names = Object.keys(a);
    return names.length === Object.keys(b).length && names.every(function (name) { return a[name] === b[name]; });
  }

  function isSameCells(a, b) {
    var keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(function (key) {
      return Object.prototype.hasOwnProperty.call(b, key) && isObject(a[key]) && isSameCell(a[key], b[key]);
    });
  }

  function readPage(saved) {
    if (!isObject(saved) || !isObject(saved.sheet) || !isObject(saved.sheet.cells)) return null;
    if (!Number.isInteger(saved.number) || saved.number < 1 || saved.number > MAX_NUMBER) return null;
    var sheet = Sheet.parse(JSON.stringify(saved.sheet));
    return isSameCells(saved.sheet.cells, sheet.cells) ? { number: saved.number, sheet: sheet } : null;
  }

  function readPages(saved) {
    if (!Array.isArray(saved) || !saved.length || saved.length > Sheet.MAX_PAGES) return null;
    var pages = saved.map(readPage);
    var numbers = pages.map(function (page) { return page && page.number; });
    return pages.every(Boolean) && new Set(numbers).size === numbers.length ? pages : null;
  }

  function readExample(saved) {
    if (!isObject(saved) || !isObject(saved.values)) return null;
    var example = Logic.parse(JSON.stringify(saved));
    if (!example.session || !isSameCell(saved.values, example.session.values)) return null;
    if ((saved.comma || null) !== example.session.comma) return null;
    return example;
  }

  // Returns { pages: [{ number, sheet }], current, example: { session, settings }, scale, steps } or
  // { error: 'foreign' | 'damaged' | 'newer' }. Unknown settings are null: they are not work.
  function read(text) {
    var saved;
    try {
      saved = JSON.parse(text);
    } catch (error) {
      return { error: text.slice(0, 100).includes('"app":"' + APP + '"') ? 'damaged' : 'foreign' };
    }
    if (!isObject(saved) || saved.app !== APP) return { error: 'foreign' };
    if (Number.isInteger(saved.format) && saved.format > FORMAT) return { error: 'newer' };
    var known = Number.isInteger(saved.format) && saved.format >= 1;
    var pages = known && readPages(saved.pages);
    var example = readExample(saved.example);
    if (!pages || !example) return { error: 'damaged' };
    var settings = isObject(saved.settings) ? saved.settings : {};
    return {
      pages: pages, current: saved.current, example: example,
      scale: typeof settings.scale === 'number' ? settings.scale : null,
      steps: settings.steps === '0' || settings.steps === '1' ? settings.steps : null
    };
  }

  // What the file would change. here: { pages: [{ number, sheet }], session }. Returns
  //   sheets, unsolved  work that is here and would disappear if the file replaced everything
  //   add               pages to put beside those that are here: written on and not here yet
  //   fits              is there room for them?
  //   addExample        the example of the file has work, and the one here has none to lose
  function compare(data, here) {
    var used = here.pages.map(function (page) { return page.number; });
    var next = Math.max.apply(null, used.concat(data.pages.map(function (page) { return page.number; }))) + 1;
    var add = data.pages.filter(function (page) {
      return !Sheet.isEmpty(page.sheet) && !here.pages.some(function (own) {
        return isSameCells(own.sheet.cells, page.sheet.cells);
      });
    }).map(function (page) {
      return { number: used.includes(page.number) ? next++ : page.number, sheet: page.sheet };
    });
    return {
      sheets: here.pages.filter(function (page) { return !Sheet.isEmpty(page.sheet); }).length,
      unsolved: Logic.hasWork(here.session),
      add: add, fits: used.length + add.length <= Sheet.MAX_PAGES,
      addExample: Logic.hasWork(data.example.session) && !Logic.hasWork(here.session)
    };
  }

  return { MAX_SIZE: MAX_SIZE, create: create, read: read, compare: compare };
})(typeof module !== 'undefined' ? require('./sheet.js') : StackySheet,
  typeof module !== 'undefined' ? require('./logic.js') : StackyLogic);

if (typeof module !== 'undefined') module.exports = StackyBackup;
