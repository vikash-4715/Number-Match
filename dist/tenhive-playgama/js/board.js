/* Number Match: draws the puzzle board and handles dragging, tapping and keys. */
const GameBoard = (() => {
  'use strict';

  const { SIZE, WIDTH, center, corner, edge, findPath, boardBounds } = NumberMatch;
  const EFFECT_MS = 750;

  const hexPoints = (c) =>
    Array.from({ length: 6 }, (_, k) => corner(c, k)).map((p) => `${p.x},${p.y}`).join(' ');

  /** All walls as a single path, so the maze costs one element. */
  function wallsMarkup(board) {
    let d = '';
    for (const cell of board.cells) {
      const c = center(cell);
      board.neighbors[cell.id].forEach((other, dir) => {
        if (other !== -1 && (other < cell.id || board.open[cell.id].includes(other))) return;
        const [p, q] = edge(c, dir);
        d += `M${p.x.toFixed(1)} ${p.y.toFixed(1)}L${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
      });
    }
    return `<path class="walls" d="${d}"/>`;
  }

  /**
   * Builds a board inside `host`. Call update(session, event, coached) after every change;
   * `coached` lists cells to highlight.
   * onConnect(a, b) fires when the player joins two numbers; onPick when one is picked up.
   */
  function create(host, board, { onConnect, onPick }) {
    const centers = board.cells.map(center);
    const b = boardBounds(board.cells);
    const px = WIDTH / 2 + 5;
    const py = SIZE + 5;
    const at = (i) => `translate(${centers[i].x} ${centers[i].y})`;
    const linePoints = (path) => path.map((i) => `${centers[i].x},${centers[i].y}`).join(' ');

    host.innerHTML = `
      <svg class="board" role="group" aria-label="Puzzle board"
        viewBox="${b.minX - px} ${b.minY - py} ${b.maxX - b.minX + px * 2} ${b.maxY - b.minY + py * 2}">
        <g data-layer="lit"></g>
        <g data-layer="coach"></g>
        ${wallsMarkup(board)}
        <polyline class="link" data-layer="preview"/>
        <g class="numbers" data-layer="numbers">
          ${board.cells.map((_, i) => `
            <g data-cell="${i}" transform="${at(i)}" role="button">
              <circle class="focus-ring" r="${SIZE * 0.68}"/><text class="num"></text>
            </g>`).join('')}
        </g>
        <g data-layer="fx" aria-hidden="true"></g>
        <text class="num num--ghost" data-layer="ghost" visibility="hidden" aria-hidden="true"></text>
      </svg>`;

    const svg = host.querySelector('svg');
    const layer = (name) => svg.querySelector(`[data-layer="${name}"]`);
    const [lit, coach, preview, numbers, fx, ghost] =
      ['lit', 'coach', 'preview', 'numbers', 'fx', 'ghost'].map(layer);
    const cellNodes = [...numbers.children];

    let values = [];
    let selected = null;
    let hover = null;
    let drag = null; // { from, selected: what was selected before this press, pointer }
    let shownEvent = 0;
    let shownMarks = '';
    let effectTimer;

    // ---------- Drawing ----------

    function drawSelection() {
      const path = drag && selected !== null && hover !== null && hover !== selected
        ? findPath(board, values, selected, hover)
        : null;
      const cells = path ?? (selected !== null ? [selected] : []);
      lit.innerHTML = cells.map((i) => `<polygon class="cell-lit" points="${hexPoints(centers[i])}"/>`).join('');
      preview.setAttribute('points', path ? linePoints(path) : '');
      svg.classList.toggle('board--dragging', drag !== null);
      cellNodes.forEach((node, i) => {
        node.setAttribute('aria-pressed', String(selected === i));
        node.lastElementChild.classList.toggle('num--lifted', drag !== null && selected === i);
      });
      ghost.setAttribute('visibility', drag ? 'visible' : 'hidden');
      ghost.textContent = selected !== null ? values[selected] : '';
    }

    function drawNumbers() {
      const hadFocus = cellNodes.indexOf(document.activeElement);
      cellNodes.forEach((node, i) => {
        const n = values[i];
        const { row, col } = board.cells[i];
        node.style.display = n === null ? 'none' : '';
        node.lastElementChild.textContent = n ?? '';
        if (n === null) node.removeAttribute('tabindex');
        else {
          node.setAttribute('tabindex', '0');
          node.setAttribute('aria-label', `${n}, row ${row + 1}, column ${col + 1}`);
        }
      });
      // Keyboard players: move on to the closest number that is left.
      if (hadFocus !== -1 && values[hadFocus] === null) {
        const from = centers[hadFocus];
        let best = -1;
        let bestDist = Infinity;
        values.forEach((n, i) => {
          const dist = Math.hypot(centers[i].x - from.x, centers[i].y - from.y);
          if (n !== null && dist < bestDist) [best, bestDist] = [i, dist];
        });
        if (best !== -1) cellNodes[best].focus();
      }
    }

    function drawEffect(event) {
      clearTimeout(effectTimer);
      fx.innerHTML = '';
      fx.setAttribute('class', 'fx');
      numbers.classList.remove('numbers--shuffled');
      if (!event) return;

      if (event.type === 'correct') {
        const { a, b: end, path, sum } = event;
        fx.innerHTML = `
          <polyline class="link link--done" pathLength="1" points="${linePoints(path)}"/>
          <g transform="${at(a)}"><text class="num num--pop">${sum[0]}</text></g>
          <g transform="${at(end)}"><text class="num num--pop">${sum[1]}</text></g>
          <g transform="${at(end)}"><text class="gain">+10</text></g>`;
      } else if (event.type === 'wrong') {
        fx.setAttribute('class', 'fx fx--wrong');
        fx.innerHTML = [event.a, event.b].map((i) =>
          `<g transform="${at(i)}"><circle r="${SIZE * 0.7}"/><text class="num">${values[i]}</text></g>`).join('');
      } else if (event.type === 'shuffle') {
        numbers.getBoundingClientRect(); // Lets the animation start again.
        numbers.classList.add('numbers--shuffled');
      }
      effectTimer = setTimeout(() => drawEffect(null), EFFECT_MS);
    }

    // ---------- Input ----------

    const toBoard = (e) => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());

    function cellAt(p) {
      let best = null;
      let bestDist = SIZE * 0.95;
      centers.forEach((c, i) => {
        const dist = Math.hypot(c.x - p.x, c.y - p.y);
        if (dist < bestDist) [best, bestDist] = [i, dist];
      });
      return best;
    }

    const moveGhost = (p) => ghost.setAttribute('transform', `translate(${p.x} ${p.y - 6})`);

    function select(cell) {
      selected = cell;
      drawSelection();
    }

    function connect(a, b2) {
      select(null);
      onConnect(a, b2);
    }

    svg.addEventListener('pointerdown', (e) => {
      if (drag || e.button !== 0) return;
      const p = toBoard(e);
      const cell = cellAt(p);
      if (cell === null || values[cell] === null) return select(null);
      svg.setPointerCapture(e.pointerId);
      drag = { from: cell, selected, pointer: e.pointerId };
      hover = cell;
      moveGhost(p);
      select(cell);
      onPick();
    });

    svg.addEventListener('pointermove', (e) => {
      if (drag?.pointer !== e.pointerId) return;
      const p = toBoard(e);
      moveGhost(p);
      const cell = cellAt(p);
      if (cell === hover) return;
      hover = cell;
      drawSelection();
    });

    svg.addEventListener('pointerup', (e) => {
      if (drag?.pointer !== e.pointerId) return;
      const { from, selected: before } = drag;
      const cell = cellAt(toBoard(e));
      drag = null;
      hover = null;
      if (cell === from) {
        // A tap: select, deselect, or finish a tap-tap connection.
        if (before === from) select(null);
        else if (before !== null) connect(before, from);
        else drawSelection();
      } else if (cell !== null && values[cell] !== null) connect(from, cell);
      else select(null); // Let go on empty space: cancelled, no penalty.
    });

    svg.addEventListener('pointercancel', (e) => {
      if (drag?.pointer !== e.pointerId) return;
      drag = null;
      hover = null;
      select(null);
    });

    svg.addEventListener('keydown', (e) => {
      const node = e.target.closest('[data-cell]');
      if (!node || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      const cell = Number(node.dataset.cell);
      if (selected === null) {
        select(cell);
        onPick();
      } else if (selected === cell) select(null);
      else connect(selected, cell);
    });

    return {
      update(session, event, coached = []) {
        if (session.values !== values) {
          values = session.values;
          selected = null;
          drawNumbers();
          drawSelection();
        }
        const marks = coached.map((i) => `<polygon class="cell-coach" points="${hexPoints(centers[i])}"/>`).join('');
        if (marks !== shownMarks) coach.innerHTML = shownMarks = marks;
        const id = event?.id ?? 0;
        if (id !== shownEvent) {
          shownEvent = id;
          drawEffect(event);
        }
      },
    };
  }

  return { create, wallsMarkup };
})();
