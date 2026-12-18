/**
 * Pure & stateful game engine for Palavras Cruzadas Diretas.
 * Scoring, movement, selection, validation, and reveal helpers are usable in Node tests.
 */

import { normalizeLetter } from '../utils/text.js';

export const DIFFICULTY_BASE_SCORES = {
  facil: 1000,
  medio: 1500,
  dificil: 2200,
};

export const DIFFICULTY_PAR_SECONDS = {
  facil: 300,   // 5 min
  medio: 600,   // 10 min
  dificil: 900, // 15 min
};

/**
 * Calculate fair final score (floor 100).
 */
export function calculateScore({
  difficulty = 'medio',
  elapsedSeconds = 0,
  letterReveals = 0,
  wordReveals = 0,
  checksUsed = 0,
} = {}) {
  const base = DIFFICULTY_BASE_SCORES[difficulty] ?? 1500;
  const par = DIFFICULTY_PAR_SECONDS[difficulty] ?? 600;
  const timeBonus = Math.max(0, Math.round(((par - elapsedSeconds) / par) * 350));
  const penalty = letterReveals * 35 + wordReveals * 120 + checksUsed * 25;
  return Math.max(100, base + timeBonus - penalty);
}

/**
 * Pure check: is every letter cell filled correctly?
 */
export function isGridSolved(board, userGrid) {
  for (const { row, col } of board.letterCoords) {
    const expected = board.cells[row][col].solution;
    const actual = normalizeLetter(userGrid?.[row]?.[col] || '');
    if (actual !== expected) return false;
  }
  return true;
}

/**
 * Pure completion percentage (0..100).
 */
export function getFillProgress(board, userGrid) {
  let filled = 0;
  for (const { row, col } of board.letterCoords) {
    if (normalizeLetter(userGrid?.[row]?.[col] || '')) filled++;
  }
  return {
    filled,
    total: board.totalLetters,
    percent: board.totalLetters > 0 ? Math.round((filled / board.totalLetters) * 100) : 0,
  };
}

/**
 * Create a live game session controller around a compiled board.
 */
export function createGameSession(board, savedProgress = null) {
  const rows = board.rows;
  const cols = board.cols;

  // Initialize user grid & revealed mask
  const grid = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => {
      const saved = savedProgress?.grid?.[r]?.[c];
      return typeof saved === 'string' ? normalizeLetter(saved) : '';
    })
  );

  const revealed = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => Boolean(savedProgress?.revealed?.[r]?.[c]))
  );

  // Validation feedback map: 'correct' | 'wrong' | null
  const marks = Array.from({ length: rows }, () => Array(cols).fill(null));

  let activeWordId = board.orderedWordIds[0] || null;
  let activeDir = activeWordId ? board.wordMap.get(activeWordId).dir : 'H';
  let cursor = { row: 0, col: 0 };

  let elapsedSeconds = Number(savedProgress?.elapsedSeconds) || 0;
  let letterReveals = Number(savedProgress?.letterReveals) || 0;
  let wordReveals = Number(savedProgress?.wordReveals) || 0;
  let checksUsed = Number(savedProgress?.checksUsed) || 0;
  let completed = Boolean(savedProgress?.completed);
  let score = Number(savedProgress?.score) || 0;

  if (activeWordId) {
    const firstWord = board.wordMap.get(activeWordId);
    const firstEmpty = firstWord.cells.find(({ row, col }) => !grid[row][col]);
    cursor = firstEmpty ? { ...firstEmpty } : { ...firstWord.cells[0] };
  }

  function getActiveWord() {
    return activeWordId ? board.wordMap.get(activeWordId) || null : null;
  }

  function selectWordById(wordId, { preferFirstEmpty = true } = {}) {
    const word = board.wordMap.get(wordId);
    if (!word) return false;
    activeWordId = word.id;
    activeDir = word.dir;
    if (preferFirstEmpty) {
      const empty = word.cells.find(({ row, col }) => !grid[row][col]);
      cursor = empty ? { ...empty } : { ...word.cells[0] };
    } else {
      cursor = { ...word.cells[0] };
    }
    return true;
  }

  function selectClue(row, col, slot = null) {
    const cell = board.cells?.[row]?.[col];
    if (!cell || cell.type !== 'clue' || cell.clues.length === 0) return false;
    let clue = cell.clues[0];
    if (slot && cell.clues.length > 1) {
      clue = cell.clues.find((c) => c.slot === slot) || clue;
    } else if (cell.clues.length > 1 && activeWordId === clue.wordId) {
      clue = cell.clues[1];
    }
    return selectWordById(clue.wordId, { preferFirstEmpty: true });
  }

  function selectLetterCell(row, col) {
    const cell = board.cells?.[row]?.[col];
    if (!cell || cell.type !== 'letter') return false;

    const sameCell = cursor.row === row && cursor.col === col;
    const hId = cell.wordIds.H;
    const vId = cell.wordIds.V;

    if (sameCell && hId && vId) {
      activeDir = activeDir === 'H' ? 'V' : 'H';
      activeWordId = cell.wordIds[activeDir];
    } else if (cell.wordIds[activeDir]) {
      activeWordId = cell.wordIds[activeDir];
    } else {
      activeDir = hId ? 'H' : 'V';
      activeWordId = hId || vId;
    }
    cursor = { row, col };
    return true;
  }

  function toggleDirection() {
    const cell = board.cells?.[cursor.row]?.[cursor.col];
    if (!cell || cell.type !== 'letter') return false;
    const other = activeDir === 'H' ? 'V' : 'H';
    if (cell.wordIds[other]) {
      activeDir = other;
      activeWordId = cell.wordIds[other];
      return true;
    }
    return false;
  }

  function advanceCursorInWord(step = 1) {
    const word = getActiveWord();
    if (!word) return;
    const idx = word.cells.findIndex((c) => c.row === cursor.row && c.col === cursor.col);
    if (idx === -1) return;

    if (step > 0) {
      // First look for next empty cell ahead in this word
      for (let i = idx + 1; i < word.cells.length; i++) {
        const next = word.cells[i];
        if (!grid[next.row][next.col]) {
          cursor = { ...next };
          return;
        }
      }
      // Otherwise simply move one cell right/down if possible
      if (idx + 1 < word.cells.length) {
        cursor = { ...word.cells[idx + 1] };
      }
    } else if (idx - 1 >= 0) {
      cursor = { ...word.cells[idx - 1] };
    }
  }

  function checkVictoryNow() {
    if (!completed && isGridSolved(board, grid)) {
      completed = true;
      score = calculateScore({
        difficulty: board.difficulty,
        elapsedSeconds,
        letterReveals,
        wordReveals,
        checksUsed,
      });
      // Mark all cells correct
      for (const { row, col } of board.letterCoords) {
        marks[row][col] = 'correct';
      }
      return true;
    }
    return false;
  }

  function inputLetter(rawCh) {
    if (completed) return { changed: false, solved: true };
    const letter = normalizeLetter(rawCh);
    if (!letter) return { changed: false, solved: false };

    const cell = board.cells?.[cursor.row]?.[cursor.col];
    if (!cell || cell.type !== 'letter') return { changed: false, solved: false };

    if (!revealed[cursor.row][cursor.col]) {
      grid[cursor.row][cursor.col] = letter;
      marks[cursor.row][cursor.col] = null;
    }

    const solved = checkVictoryNow();
    if (!solved) {
      advanceCursorInWord(1);
    }
    return { changed: true, solved };
  }

  function backspace() {
    if (completed) return false;
    const cell = board.cells?.[cursor.row]?.[cursor.col];
    if (!cell || cell.type !== 'letter') return false;

    if (grid[cursor.row][cursor.col] && !revealed[cursor.row][cursor.col]) {
      grid[cursor.row][cursor.col] = '';
      marks[cursor.row][cursor.col] = null;
      return true;
    }

    // Move back one cell and clear it
    const word = getActiveWord();
    if (!word) return false;
    const idx = word.cells.findIndex((c) => c.row === cursor.row && c.col === cursor.col);
    if (idx > 0) {
      const prev = word.cells[idx - 1];
      cursor = { ...prev };
      if (!revealed[prev.row][prev.col]) {
        grid[prev.row][prev.col] = '';
        marks[prev.row][prev.col] = null;
      }
      return true;
    }
    return false;
  }

  function moveArrowKey(key) {
    const deltaMap = {
      ArrowRight: [0, 1, 'H'],
      ArrowLeft: [0, -1, 'H'],
      ArrowDown: [1, 0, 'V'],
      ArrowUp: [-1, 0, 'V'],
    };
    const delta = deltaMap[key];
    if (!delta) return false;
    const [dr, dc, dir] = delta;

    let r = cursor.row + dr;
    let c = cursor.col + dc;
    while (r >= 0 && r < rows && c >= 0 && c < cols) {
      const cell = board.cells[r][c];
      if (cell.type === 'letter') {
        cursor = { row: r, col: c };
        if (cell.wordIds[dir]) {
          activeDir = dir;
          activeWordId = cell.wordIds[dir];
        } else {
          activeDir = cell.wordIds.H ? 'H' : 'V';
          activeWordId = cell.wordIds[activeDir];
        }
        return true;
      }
      r += dr;
      c += dc;
    }
    return false;
  }

  function nextWord(step = 1) {
    const list = board.orderedWordIds;
    if (list.length === 0) return false;
    const idx = Math.max(0, list.indexOf(activeWordId));
    const nextIdx = (idx + step + list.length) % list.length;
    return selectWordById(list[nextIdx], { preferFirstEmpty: true });
  }

  function checkErrors() {
    let wrongCount = 0;
    let correctCount = 0;
    let filledCount = 0;

    for (const { row, col } of board.letterCoords) {
      const val = normalizeLetter(grid[row][col]);
      if (!val) {
        marks[row][col] = null;
        continue;
      }
      filledCount++;
      if (val === board.cells[row][col].solution) {
        marks[row][col] = 'correct';
        correctCount++;
      } else {
        marks[row][col] = 'wrong';
        wrongCount++;
      }
    }
    if (!completed) checksUsed++;
    return { wrongCount, correctCount, filledCount };
  }

  function clearMarks() {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        marks[r][c] = null;
      }
    }
  }

  function revealLetter() {
    if (completed) return { revealed: false, solved: true };
    const cell = board.cells?.[cursor.row]?.[cursor.col];
    if (!cell || cell.type !== 'letter') return { revealed: false, solved: false };

    const alreadyCorrect = grid[cursor.row][cursor.col] === cell.solution;
    grid[cursor.row][cursor.col] = cell.solution;
    revealed[cursor.row][cursor.col] = true;
    marks[cursor.row][cursor.col] = 'correct';
    if (!alreadyCorrect) letterReveals++;

    const solved = checkVictoryNow();
    if (!solved) advanceCursorInWord(1);
    return { revealed: true, solved };
  }

  function revealWord() {
    if (completed) return { revealed: false, solved: true };
    const word = getActiveWord();
    if (!word) return { revealed: false, solved: false };

    let newlyRevealed = 0;
    for (const { row, col } of word.cells) {
      const expected = board.cells[row][col].solution;
      if (grid[row][col] !== expected) newlyRevealed++;
      grid[row][col] = expected;
      revealed[row][col] = true;
      marks[row][col] = 'correct';
    }
    if (newlyRevealed > 0) wordReveals++;

    const solved = checkVictoryNow();
    return { revealed: true, solved };
  }

  function reset() {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        grid[r][c] = '';
        revealed[r][c] = false;
        marks[r][c] = null;
      }
    }
    elapsedSeconds = 0;
    letterReveals = 0;
    wordReveals = 0;
    checksUsed = 0;
    completed = false;
    score = 0;
    if (board.orderedWordIds[0]) {
      selectWordById(board.orderedWordIds[0], { preferFirstEmpty: false });
    }
  }

  function tickSecond() {
    if (!completed) {
      elapsedSeconds += 1;
    }
    return elapsedSeconds;
  }

  function serialize() {
    return {
      grid,
      revealed,
      elapsedSeconds,
      letterReveals,
      wordReveals,
      checksUsed,
      hintsUsed: letterReveals + wordReveals,
      completed,
      score,
      percent: getFillProgress(board, grid).percent,
    };
  }

  return {
    board,
    grid,
    revealed,
    marks,
    get activeWordId() { return activeWordId; },
    get activeDir() { return activeDir; },
    get cursor() { return cursor; },
    get elapsedSeconds() { return elapsedSeconds; },
    get letterReveals() { return letterReveals; },
    get wordReveals() { return wordReveals; },
    get checksUsed() { return checksUsed; },
    get completed() { return completed; },
    get score() { return score; },
    getActiveWord,
    getProgress: () => getFillProgress(board, grid),
    selectWordById,
    selectClue,
    selectLetterCell,
    toggleDirection,
    inputLetter,
    backspace,
    moveArrowKey,
    nextWord,
    prevWord: () => nextWord(-1),
    checkErrors,
    clearMarks,
    revealLetter,
    revealWord,
    reset,
    tickSecond,
    serialize,
  };
}
