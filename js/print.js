// The printed page: squared paper in millimetres, without anything that belongs to the screen.
// Only splitRows is free of DOM code; it is exported for the tests.
var StackyPrint = (function () {
  'use strict';

  // Millimetres. Smaller than A4 inside the margins of style.css, because browsers may use wider
  // margins of their own.
  var WIDTH = 180;
  var HEIGHT = 250;
  var NAME_HEIGHT = 18;  // the line for the name and date, first page only; same in style.css
  var LABEL_HEIGHT = 8;  // "page 1 of 2"; same in style.css

  // Divides rows 0..count-1 into pages of at most `first` and then `rest` rows. A page ends before
  // an empty row if there is one in its second half, so that an example stays in one piece. Pages
  // with nothing on them are left out. Returns [{ from, to }], `to` not included.
  function splitRows(count, first, rest, isEmpty) {
    var pages = [];
    for (var from = 0, limit = first; from < count; limit = rest) {
      var to = Math.min(from + limit, count);
      if (to < count) {
        for (var y = to; y > from + limit / 2; y--) {
          if (isEmpty(y)) {
            to = y;
            break;
          }
        }
      }
      for (var used = from; used < to && isEmpty(used);) used++;
      if (used < to) pages.push({ from: from, to: to });
      from = to;
    }
    return pages;
  }

  function addText(parent, className, text) {
    var element = document.createElement('div');
    element.className = className;
    element.textContent = text;
    parent.appendChild(element);
    return element;
  }

  // work: { cols, rows, maxSquare, cellAt } or null if there is nothing to print;
  // cellAt(x, y) returns { text, small, lines, comma } or null for an empty square.
  // texts: { name, date, empty, page(number, count) }.
  function build(container, work, texts) {
    container.textContent = '';
    var name = addText(container, 'print-name', '');
    addText(name, '', texts.name);
    addText(name, 'blank', '');
    addText(name, '', texts.date);
    addText(name, 'blank date', '');
    if (!work) return addText(container, '', texts.empty);

    function isEmptyRow(y) {
      for (var x = 0; x < work.cols; x++) if (work.cellAt(x, y)) return false;
      return true;
    }
    var size = Math.min(work.maxSquare, WIDTH / work.cols);
    var pages = splitRows(work.rows, Math.floor((HEIGHT - NAME_HEIGHT - LABEL_HEIGHT) / size),
      Math.floor((HEIGHT - LABEL_HEIGHT) / size), isEmptyRow);
    container.style.setProperty('--square', size + 'mm');
    pages.forEach(function (page, i) {
      var section = addText(container, 'print-page', '');
      if (pages.length > 1) addText(section, 'print-label', texts.page(i + 1, pages.length));
      var grid = addText(section, 'print-grid', '');
      for (var y = page.from; y < page.to; y++) {
        var row = addText(grid, 'print-row', '');
        for (var x = 0; x < work.cols; x++) row.appendChild(createCell(work.cellAt(x, y)));
      }
    });
  }

  function createCell(cell) {
    var square = StackyPaper.createSquare();
    if (!cell) return square;
    StackyPaper.setText(square, cell.text || '');
    square.classList.toggle('small', Boolean(cell.small));
    cell.lines.forEach(function (side) { StackyPaper.addLine(square, side); });
    StackyPaper.setComma(square, cell.comma);
    return square;
  }

  return { build: build, splitRows: splitRows };
})();

if (typeof module !== 'undefined') module.exports = StackyPrint;
