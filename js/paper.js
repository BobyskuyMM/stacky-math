// Squared paper: picks the square size, draws whole squares, keeps a square in view.
//
// Every square is a real element that draws its own lines. Digits are text inside those squares,
// so they cannot drift from the lines at any size or zoom level.
var StackyPaper = (function () {
  'use strict';

  var MAX_AUTO = 112;     // largest square chosen automatically; "A+" can go beyond it
  var MIN_SQUARE = 28;
  var MAX_SQUARE = 220;
  var PADDING = 4;        // room for the frame of a cell at the edge, same as in style.css
  var SCROLLBAR = 16;

  // spec: { rows, cols, minAuto, scale, fill }. The content is fitted to the free space, but not
  // below minAuto; then it is scaled. If it no longer fits, the paper scrolls inside itself.
  // With `fill` the content always covers the free space, so there are no squares around it.
  function measure(scroller, spec) {
    var w = scroller.offsetWidth - 2 * PADDING - 1; // 1px for the outer line
    var h = scroller.offsetHeight - 2 * PADDING - 1;
    var fit = Math.min(w / (spec.cols + 1), h / spec.rows); // one spare column when there is room
    if (fit < spec.minAuto) fit = Math.min(w / spec.cols, h / spec.rows, spec.minAuto);
    var square = Math.min(Math.max(fit, spec.minAuto), MAX_AUTO) * spec.scale;
    square = Math.floor(Math.min(Math.max(square, MIN_SQUARE), MAX_SQUARE));
    if (spec.fill) square = Math.max(square, Math.ceil(w / spec.cols), Math.ceil(h / spec.rows));
    var tall = spec.rows * square > h;
    var wide = spec.cols * square > w;
    return {
      square: square,
      cols: Math.max(spec.cols, Math.floor((w - (tall ? SCROLLBAR : 0)) / square)),
      rows: Math.max(spec.rows, Math.floor((h - (wide ? SCROLLBAR : 0)) / square))
    };
  }

  function createSquare() {
    var square = document.createElement('div');
    square.className = 'square';
    square.appendChild(document.createElement('span'));
    return square;
  }

  // Fills `scroller` with paper and the example in the middle of it. Returns a map from "x,y"
  // (squares of the example) to elements.
  function draw(scroller, spec) {
    var grid = scroller.firstElementChild;
    var size = measure(scroller, spec);
    var left = Math.floor((size.cols - spec.cols) / 2);
    var top = Math.floor((size.rows - spec.rows) / 2);
    var squares = {};
    grid.textContent = '';
    grid.style.setProperty('--square', size.square + 'px');
    grid.style.setProperty('--cols', size.cols);
    for (var y = -top; y < size.rows - top; y++) {
      var row = document.createElement('div');
      var inside = y >= 0 && y < spec.rows;
      row.className = 'row';
      if (inside) row.setAttribute('role', 'row');
      else row.setAttribute('aria-hidden', 'true');
      for (var x = -left; x < size.cols - left; x++) {
        var square = createSquare();
        if (inside && x >= 0 && x < spec.cols) {
          square.setAttribute('role', 'gridcell');
          squares[x + ',' + y] = square;
        } else {
          square.setAttribute('aria-hidden', 'true');
        }
        row.appendChild(square);
      }
      grid.appendChild(row);
    }
    return squares;
  }

  function setText(square, text) {
    square.querySelector('span').textContent = text;
  }

  // side: 'under', 'right' or 'left'
  function addLine(square, side) {
    var line = document.createElement('i');
    line.className = 'line ' + side;
    square.appendChild(line);
  }

  // A comma on the right edge of the square; it takes no square of its own. `mark` is a CSS class.
  function setComma(square, on, mark) {
    var comma = square.querySelector('.comma');
    if (comma) comma.remove();
    if (!on) return;
    comma = document.createElement('i');
    comma.className = 'comma ' + (mark || '');
    comma.textContent = ',';
    square.appendChild(comma);
  }

  function clearLines(square) {
    square.querySelectorAll('.line').forEach(function (line) { line.remove(); });
  }

  // Scrolls only the paper, and only as far as needed to see the square and a bit around it.
  function reveal(scroller, square) {
    var view = scroller.getBoundingClientRect();
    var box = square.getBoundingClientRect();
    var marginX = Math.max(0, Math.min(box.width, (view.width - box.width) / 2 - SCROLLBAR));
    var marginY = Math.max(0, Math.min(box.height, (view.height - box.height) / 2 - SCROLLBAR));
    scroller.scrollLeft += Math.min(0, box.left - marginX - view.left) +
      Math.max(0, box.right + marginX - view.right);
    scroller.scrollTop += Math.min(0, box.top - marginY - view.top) +
      Math.max(0, box.bottom + marginY - view.bottom);
  }

  return {
    createSquare: createSquare, draw: draw, setText: setText,
    addLine: addLine, clearLines: clearLines, setComma: setComma, reveal: reveal
  };
})();
