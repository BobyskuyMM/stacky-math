// Squared paper: picks the square size, draws whole squares, keeps a square in view.
//
// Every square is a real element that draws its own lines. Digits are text inside those squares,
// so they cannot drift from the lines at any size or zoom level.
var StackyPaper = (function () {
  'use strict';

  var MIN_SQUARE = 28;
  var MAX_SQUARE = 220;
  var SCROLLBAR = 16;

  // spec: { rows, cols, minAuto, scale, ... }. The content is fitted to the free space, but not
  // below minAuto; then it is scaled. If it no longer fits, the paper scrolls inside itself.
  //   maxAuto     largest square chosen automatically; "A+" can go beyond it
  //   spareCols   empty columns to leave room for beside the content
  //   above, below  rows that belong to the content but have no squares in the returned map
  //   width       the content stands in this part of the paper, from the left (default: all of it)
  //   middle      centre the content vertically, otherwise it stands at the top
  //   exact       no squares around the content
  //   fill        the content always covers the free space, so there are no squares around it
  // Otherwise the squares go on to the edges of the paper, the last ones cut off as in a notebook.
  function measure(scroller, spec) {
    var w = scroller.offsetWidth;
    var h = scroller.offsetHeight;
    var room = Math.min(spec.width || w, w);
    var rows = spec.rows + (spec.above || 0) + (spec.below || 0);
    var fit = Math.min(room / (spec.cols + (spec.spareCols || 0)), h / rows);
    if (fit < spec.minAuto) fit = Math.min(room / spec.cols, h / rows, spec.minAuto);
    var square = Math.min(Math.max(fit, spec.minAuto), spec.maxAuto) * spec.scale;
    square = Math.floor(Math.min(Math.max(square, MIN_SQUARE), MAX_SQUARE));
    if (spec.fill) square = Math.max(square, Math.ceil(w / spec.cols), Math.ceil(h / spec.rows));
    var wide = spec.cols * square > room;
    var tall = rows * square > h - (wide ? SCROLLBAR : 0);
    var around = !spec.exact && !spec.fill;
    return {
      square: square, wide: wide, tall: tall,
      cols: Math.max(spec.cols, around ? Math.ceil(w / square) : 0),
      rows: Math.max(rows, around ? Math.ceil(h / square) : 0),
      left: wide || !around ? 0 : Math.round((Math.floor(room / square) - spec.cols) / 2),
      top: (spec.above || 0) + (tall || !spec.middle ? 0 : Math.floor((Math.floor(h / square) - rows) / 2))
    };
  }

  function createSquare() {
    var square = document.createElement('div');
    square.className = 'square';
    square.appendChild(document.createElement('span'));
    return square;
  }

  // Fills `scroller` with paper and the example on it. Returns a map from "x,y" (squares of the
  // example) to elements.
  function draw(scroller, spec) {
    var grid = scroller.querySelector('.grid');
    var size = measure(scroller, spec);
    var left = size.left;
    var top = size.top;
    var squares = {};
    // Cut off squares at the edges must not make the paper scroll.
    scroller.style.overflowX = size.wide ? 'auto' : 'hidden';
    scroller.style.overflowY = size.tall ? 'auto' : 'hidden';
    if (!size.wide) scroller.scrollLeft = 0;
    if (!size.tall) scroller.scrollTop = 0;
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
    square.classList.toggle('dot', text === '\u2022'); // stands over the digit below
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
    if (scroller.style.overflowX !== 'hidden') {
      scroller.scrollLeft += Math.min(0, box.left - marginX - view.left) +
        Math.max(0, box.right + marginX - view.right);
    }
    if (scroller.style.overflowY !== 'hidden') {
      scroller.scrollTop += Math.min(0, box.top - marginY - view.top) +
        Math.max(0, box.bottom + marginY - view.bottom);
    }
  }

  return {
    createSquare: createSquare, draw: draw, setText: setText,
    addLine: addLine, clearLines: clearLines, setComma: setComma, reveal: reveal
  };
})();
