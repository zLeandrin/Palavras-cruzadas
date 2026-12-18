/**
 * Arrowword board DOM renderer with crisp inline SVG arrows (including bent arrows
 * and dual-arrow cells), active clue-half highlighting, zoom controls, pinch-to-zoom,
 * and automatic scroll-into-view for the active cell.
 */

import { clamp } from '../utils/text.js';

const ARROW_SVGS = {
  // Straight right arrow entering from the left edge
  right: `<svg viewBox="0 0 10 14" fill="currentColor" aria-hidden="true">
    <path d="M0 3 L0 11 L3 11 L3 13.5 L9.5 7 L3 0.5 L3 3 Z"/>
  </svg>`,
  // Straight down arrow entering from the top edge
  down: `<svg viewBox="0 0 14 10" fill="currentColor" aria-hidden="true">
    <path d="M3 0 L11 0 L11 3 L13.5 3 L7 9.5 L0.5 3 L3 3 Z"/>
  </svg>`,
  // Bent right-down: enters from left edge near top and curves downward
  'right-down': `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M0 3.5 H6.5 V9" stroke="currentColor" stroke-width="2.2" stroke-linecap="square"/>
    <path d="M3 8.5 L6.5 13 L10 8.5 Z" fill="currentColor"/>
  </svg>`,
  // Bent down-right: enters from top edge near left and curves rightward
  'down-right': `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3.5 0 V6.5 H9" stroke="currentColor" stroke-width="2.2" stroke-linecap="square"/>
    <path d="M8.5 3 L13 6.5 L8.5 10 Z" fill="currentColor"/>
  </svg>`,
  // Bent left-down: enters from right edge near top and curves downward
  'left-down': `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M16 3.5 H9.5 V9" stroke="currentColor" stroke-width="2.2" stroke-linecap="square"/>
    <path d="M6 8.5 L9.5 13 L13 8.5 Z" fill="currentColor"/>
  </svg>`,
  // Bent up-right: enters from bottom edge near left and curves rightward
  'up-right': `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3.5 16 V9.5 H9" stroke="currentColor" stroke-width="2.2" stroke-linecap="square"/>
    <path d="M8.5 6 L13 9.5 L8.5 13 Z" fill="currentColor"/>
  </svg>`,
};

export function createBoardRenderer({ viewportEl, stageEl, zoomReadoutEl, onSelectClue, onSelectLetter }) {
  let currentBoard = null;
  let cellEls = [];
  let clueSlotEls = new Map(); // wordId -> button element
  let arrowEls = new Map();    // wordId -> svg wrapper element
  let zoom = 1;
  let fitCellWidth = 44;

  function computeFitCellWidth(board) {
    const availW = Math.max(280, (viewportEl.clientWidth || window.innerWidth) - 24);
    const byWidth = Math.floor((availW - (board.cols + 3)) / board.cols);
    // Keep desktop readable and mobile crisp
    return clamp(byWidth, 31, 66);
  }

  function applySizing() {
    if (!currentBoard) return;
    const cellW = Math.round(fitCellWidth * zoom);
    const cellH = Math.round(cellW * 1.12);
    const letterFont = clamp(Math.round(cellW * 0.5), 14, 34);
    const clueFont = clamp(cellW * 0.175, 6.2, 11.2);
    const clueFontSplit = clamp(cellW * 0.155, 5.6, 9.6);

    const gridEl = stageEl.querySelector('.cw-grid');
    if (gridEl) {
      gridEl.style.setProperty('--cols', String(currentBoard.cols));
      gridEl.style.setProperty('--rows', String(currentBoard.rows));
      gridEl.style.setProperty('--cell-w', `${cellW}px`);
      gridEl.style.setProperty('--cell-h', `${cellH}px`);
      gridEl.style.setProperty('--letter-font', `${letterFont}px`);
      gridEl.style.setProperty('--clue-font', `${clueFont.toFixed(1)}px`);
      gridEl.style.setProperty('--clue-font-split', `${clueFontSplit.toFixed(1)}px`);
    }
    if (zoomReadoutEl) {
      zoomReadoutEl.textContent = `${Math.round(zoom * 100)}%`;
    }
  }

  function setZoom(nextZoom) {
    zoom = clamp(Number(nextZoom) || 1, 0.75, 2.2);
    applySizing();
    return zoom;
  }

  function fitToViewport() {
    if (!currentBoard) return 1;
    fitCellWidth = computeFitCellWidth(currentBoard);
    zoom = 1;
    applySizing();
    viewportEl.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
    return zoom;
  }

  function build(board) {
    currentBoard = board;
    fitCellWidth = computeFitCellWidth(board);
    cellEls = Array.from({ length: board.rows }, () => Array(board.cols).fill(null));
    clueSlotEls = new Map();
    arrowEls = new Map();

    const gridEl = document.createElement('div');
    gridEl.className = 'cw-grid';
    gridEl.setAttribute('role', 'grid');
    gridEl.setAttribute('aria-label', board.title);

    for (let r = 0; r < board.rows; r++) {
      for (let c = 0; c < board.cols; c++) {
        const model = board.cells[r][c];
        const cellEl = document.createElement('div');
        cellEl.className = 'cw-cell';
        cellEl.dataset.row = String(r);
        cellEl.dataset.col = String(c);

        if (model.type === 'block') {
          cellEl.classList.add('cw-cell--block');
          cellEl.setAttribute('aria-hidden', 'true');
        } else if (model.type === 'clue') {
          cellEl.classList.add('cw-cell--clue');
          model.clues.forEach((clue) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `cw-clue-slot cw-clue-slot--${clue.slot}`;
            btn.dataset.wordId = clue.wordId;
            btn.title = clue.text;
            btn.setAttribute('aria-label', `Dica ${clue.dir === 'H' ? 'horizontal' : 'vertical'}: ${clue.text}`);

            const span = document.createElement('span');
            span.className = 'cw-clue-text';
            span.textContent = clue.text;
            btn.appendChild(span);

            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              onSelectClue(r, c, clue.slot);
            });

            cellEl.appendChild(btn);
            clueSlotEls.set(clue.wordId, btn);
          });
        } else {
          cellEl.classList.add('cw-cell--letter');
          cellEl.setAttribute('role', 'gridcell');
          cellEl.tabIndex = -1;

          // Track edge occupancy for subtle letter offset
          let hasTopArrow = false;
          let hasLeftArrow = false;
          for (const arr of model.arrows) {
            if (arr.type === 'down' || arr.type === 'down-right' || arr.type === 'right-down' || arr.type === 'left-down') {
              hasTopArrow = true;
            }
            if (arr.type === 'right' || arr.type === 'right-down' || arr.type === 'down-right' || arr.type === 'up-right') {
              hasLeftArrow = true;
            }
            const arrowWrap = document.createElement('span');
            arrowWrap.className = `cw-arrow cw-arrow--${arr.type}`;
            arrowWrap.innerHTML = ARROW_SVGS[arr.type] || '';
            cellEl.appendChild(arrowWrap);
            arrowEls.set(arr.wordId, arrowWrap);
          }
          if (hasTopArrow) cellEl.classList.add('has-arrow-top');
          if (hasLeftArrow) cellEl.classList.add('has-arrow-left');

          const letterSpan = document.createElement('span');
          letterSpan.className = 'cw-letter';
          cellEl.appendChild(letterSpan);

          cellEl.addEventListener('click', () => {
            onSelectLetter(r, c);
          });
        }

        cellEls[r][c] = cellEl;
        gridEl.appendChild(cellEl);
      }
    }

    stageEl.innerHTML = '';
    stageEl.appendChild(gridEl);
    applySizing();
  }

  function update(session, { scrollToCursor = false } = {}) {
    if (!currentBoard || !session) return;
    const activeWord = session.getActiveWord();
    const activeWordSet = new Set(
      activeWord ? activeWord.cells.map(({ row, col }) => `${row},${col}`) : []
    );

    // Update letters and state classes
    for (const { row, col } of currentBoard.letterCoords) {
      const el = cellEls[row]?.[col];
      if (!el) continue;
      const letterSpan = el.querySelector('.cw-letter');
      const val = session.grid[row][col] || '';
      if (letterSpan && letterSpan.textContent !== val) {
        letterSpan.textContent = val;
      }

      const isCursor = session.cursor.row === row && session.cursor.col === col;
      const isInWord = activeWordSet.has(`${row},${col}`);
      const isRevealed = session.revealed[row][col];
      const mark = session.marks[row][col];

      el.classList.toggle('is-cursor', isCursor);
      el.classList.toggle('is-active-word', isInWord && !isCursor);
      el.classList.toggle('is-revealed', isRevealed);
      el.classList.toggle('is-correct', mark === 'correct' && !isRevealed);
      el.classList.toggle('is-wrong', mark === 'wrong');
      el.setAttribute('aria-selected', isCursor ? 'true' : 'false');
    }

    // Highlight active clue slot & arrow
    for (const [wordId, btn] of clueSlotEls.entries()) {
      btn.classList.toggle('is-active', activeWord?.id === wordId);
    }
    for (const [wordId, arr] of arrowEls.entries()) {
      arr.classList.toggle('is-active', activeWord?.id === wordId);
    }

    if (scrollToCursor) {
      const cursorEl = cellEls[session.cursor.row]?.[session.cursor.col];
      if (cursorEl && typeof cursorEl.scrollIntoView === 'function') {
        const vpRect = viewportEl.getBoundingClientRect();
        const cRect = cursorEl.getBoundingClientRect();
        const outOfView =
          cRect.left < vpRect.left + 16 ||
          cRect.right > vpRect.right - 16 ||
          cRect.top < vpRect.top + 16 ||
          cRect.bottom > vpRect.bottom - 16;
        if (outOfView) {
          cursorEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        }
      }
    }
  }

  // Pinch-to-zoom support on touch devices
  let pinchStartDist = null;
  let pinchStartZoom = 1;
  viewportEl.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 2) {
        pinchStartDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        pinchStartZoom = zoom;
      }
    },
    { passive: true }
  );
  viewportEl.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length === 2 && pinchStartDist) {
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        const factor = dist / pinchStartDist;
        setZoom(pinchStartZoom * factor);
      }
    },
    { passive: true }
  );
  viewportEl.addEventListener(
    'touchend',
    () => {
      pinchStartDist = null;
    },
    { passive: true }
  );

  // Refit cleanly on orientation/resize change
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!currentBoard) return;
      fitCellWidth = computeFitCellWidth(currentBoard);
      applySizing();
    }, 120);
  });

  return {
    build,
    update,
    setZoom,
    getZoom: () => zoom,
    fitToViewport,
  };
}
