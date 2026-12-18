/**
 * Shared Arrowword (Palavras Cruzadas Diretas) schema validator & board compiler.
 * Used identically by the browser app and Node.js build/validation scripts.
 */

import { normalizeWord } from '../utils/text.js';

export const VALID_DIRS = new Set(['H', 'V']);
export const VALID_SLOTS = new Set(['single', 'top', 'bottom']);
export const MIN_COLS = 5;
export const MAX_COLS = 18;
export const MIN_ROWS = 5;
export const MAX_ROWS = 20;

/**
 * Compute arrow type connecting a clue cell (row, col) to the word start cell
 * (startRow, startCol) and reading direction ('H' or 'V').
 *
 * Returns one of:
 *   'right' | 'down' | 'right-down' | 'down-right' | 'left-down' | 'up-right' | null
 */
export function computeArrowType(clue) {
  if (!clue || !VALID_DIRS.has(clue.dir)) return null;
  const dr = clue.startRow - clue.row;
  const dc = clue.startCol - clue.col;

  if (clue.dir === 'H') {
    if (dr === 0 && dc === 1) return 'right';
    if (dr === 1 && dc === 0) return 'down-right';
    if (dr === -1 && dc === 0) return 'up-right';
    return null;
  }

  // clue.dir === 'V'
  if (dr === 1 && dc === 0) return 'down';
  if (dr === 0 && dc === 1) return 'right-down';
  if (dr === 0 && dc === -1) return 'left-down';
  return null;
}

/**
 * List of coordinate offsets around a clue cell that form valid arrow geometries.
 */
export function getCandidateStartsForClue(row, col, dir) {
  if (dir === 'H') {
    return [
      { startRow: row, startCol: col + 1, arrow: 'right' },
      { startRow: row + 1, startCol: col, arrow: 'down-right' },
      { startRow: row - 1, startCol: col, arrow: 'up-right' },
    ];
  }
  return [
    { startRow: row + 1, startCol: col, arrow: 'down' },
    { startRow: row, startCol: col + 1, arrow: 'right-down' },
    { startRow: row, startCol: col - 1, arrow: 'left-down' },
  ];
}

/**
 * Compute the exact ordered cells occupied by a clue's answer.
 */
export function getWordCells(clue) {
  const answer = normalizeWord(clue.answer);
  const cells = [];
  for (let i = 0; i < answer.length; i++) {
    cells.push({
      row: clue.dir === 'V' ? clue.startRow + i : clue.startRow,
      col: clue.dir === 'H' ? clue.startCol + i : clue.startCol,
      letter: answer[i],
    });
  }
  return cells;
}

/**
 * Validate a puzzle JSON object strictly.
 * Returns { valid, errors, stats }.
 */
export function validatePuzzle(puzzle, { strictRuns = true } = {}) {
  const errors = [];

  if (!puzzle || typeof puzzle !== 'object' || Array.isArray(puzzle)) {
    return { valid: false, errors: ['O tabuleiro deve ser um objeto JSON válido.'], stats: null };
  }

  for (const field of ['id', 'title', 'theme', 'difficulty']) {
    if (typeof puzzle[field] !== 'string' || puzzle[field].trim() === '') {
      errors.push(`Campo obrigatório ausente ou inválido: "${field}".`);
    }
  }

  const cols = Number(puzzle.cols);
  const rows = Number(puzzle.rows);
  if (!Number.isInteger(cols) || cols < MIN_COLS || cols > MAX_COLS) {
    errors.push(`"cols" deve ser um inteiro entre ${MIN_COLS} e ${MAX_COLS}.`);
  }
  if (!Number.isInteger(rows) || rows < MIN_ROWS || rows > MAX_ROWS) {
    errors.push(`"rows" deve ser um inteiro entre ${MIN_ROWS} e ${MAX_ROWS}.`);
  }

  if (!Array.isArray(puzzle.clues) || puzzle.clues.length === 0) {
    errors.push('"clues" deve ser uma lista não vazia de dicas.');
  }

  if (errors.length > 0) {
    return { valid: false, errors, stats: null };
  }

  // Track clue cell occupancy and slots
  const clueCellMap = new Map();
  const clueCellsSet = new Set();
  const normalizedClues = [];

  puzzle.clues.forEach((raw, idx) => {
    const label = `Dica #${idx + 1}`;
    if (!raw || typeof raw !== 'object') {
      errors.push(`${label}: objeto inválido.`);
      return;
    }

    const { row, col, dir, startRow, startCol } = raw;
    const text = typeof raw.text === 'string' ? raw.text.trim() : '';
    const answerRaw = typeof raw.answer === 'string' ? raw.answer.trim() : '';
    const answer = normalizeWord(answerRaw);
    const slot = raw.slot ?? 'single';

    if (!Number.isInteger(row) || row < 0 || row >= rows || !Number.isInteger(col) || col < 0 || col >= cols) {
      errors.push(`${label}: coordenada da célula de dica (${row}, ${col}) fora dos limites.`);
      return;
    }
    if (!VALID_DIRS.has(dir)) {
      errors.push(`${label}: direção inválida "${dir}". Use "H" ou "V".`);
      return;
    }
    if (!VALID_SLOTS.has(slot)) {
      errors.push(`${label}: slot inválido "${slot}". Use "single", "top" ou "bottom".`);
      return;
    }
    if (!text) {
      errors.push(`${label}: texto da dica vazio.`);
      return;
    }
    if (answer.length < 2) {
      errors.push(`${label}: resposta "${answerRaw}" deve ter pelo menos 2 letras.`);
      return;
    }
    if (!Number.isInteger(startRow) || startRow < 0 || startRow >= rows || !Number.isInteger(startCol) || startCol < 0 || startCol >= cols) {
      errors.push(`${label}: célula inicial (${startRow}, ${startCol}) fora dos limites.`);
      return;
    }

    const arrow = computeArrowType({ row, col, startRow, startCol, dir });
    if (!arrow) {
      errors.push(`${label}: geometria de seta inválida de (${row},${col}) para (${startRow},${startCol}) dir=${dir}.`);
      return;
    }

    const endRow = dir === 'V' ? startRow + answer.length - 1 : startRow;
    const endCol = dir === 'H' ? startCol + answer.length - 1 : startCol;
    if (endRow >= rows || endCol >= cols) {
      errors.push(`${label} ("${answer}"): ultrapassa os limites da grade.`);
      return;
    }

    const key = `${row},${col}`;
    if (!clueCellMap.has(key)) clueCellMap.set(key, []);
    clueCellMap.get(key).push({ idx, slot });
    clueCellsSet.add(key);

    normalizedClues.push({
      idx,
      row,
      col,
      slot,
      text,
      dir,
      startRow,
      startCol,
      answer,
      displayAnswer: answerRaw.toUpperCase(),
      arrow,
      isThemeWord: Boolean(raw.isThemeWord),
    });
  });

  // Validate clue cell slot rules (max 2 clues per cell, top + bottom when 2)
  let splitClueCells = 0;
  for (const [key, list] of clueCellMap.entries()) {
    if (list.length > 2) {
      errors.push(`Célula de dica (${key}) possui ${list.length} dicas (máximo permitido: 2).`);
    } else if (list.length === 2) {
      const slots = new Set(list.map((x) => x.slot));
      if (!(slots.has('top') && slots.has('bottom'))) {
        errors.push(`Célula de dica dividida (${key}) deve usar slots "top" e "bottom".`);
      }
      splitClueCells++;
    }
  }

  // Validate letter grid intersections & clue-cell overlap
  const letterGrid = Array.from({ length: rows }, () => Array(cols).fill(null));
  const wordStartSet = new Set();
  const hWordCells = new Set();
  const vWordCells = new Set();

  let bentArrows = 0;
  let themeWords = 0;

  for (const c of normalizedClues) {
    if (c.arrow !== 'right' && c.arrow !== 'down') bentArrows++;
    if (c.isThemeWord) themeWords++;

    const startKey = `${c.startRow},${c.startCol},${c.dir}`;
    if (wordStartSet.has(startKey)) {
      errors.push(`Palavra duplicada na posição inicial (${c.startRow},${c.startCol}) direção ${c.dir}.`);
      continue;
    }
    wordStartSet.add(startKey);

    const wCells = getWordCells(c);
    for (const cell of wCells) {
      const key = `${cell.row},${cell.col}`;
      if (clueCellsSet.has(key)) {
        errors.push(`Palavra "${c.answer}" sobrepõe uma célula de dica em (${cell.row},${cell.col}).`);
        continue;
      }
      const existing = letterGrid[cell.row][cell.col];
      if (existing !== null && existing !== cell.letter) {
        errors.push(
          `Conflito de cruzamento em (${cell.row},${cell.col}): "${existing}" ≠ "${cell.letter}" (palavra "${c.answer}").`
        );
      } else {
        letterGrid[cell.row][cell.col] = cell.letter;
      }
      if (c.dir === 'H') hWordCells.add(key);
      else vWordCells.add(key);
    }
  }

  // Validate word boundaries (no adjacent letter immediately before/after word)
  for (const c of normalizedClues) {
    const beforeR = c.dir === 'V' ? c.startRow - 1 : c.startRow;
    const beforeC = c.dir === 'H' ? c.startCol - 1 : c.startCol;
    const afterR = c.dir === 'V' ? c.startRow + c.answer.length : c.startRow;
    const afterC = c.dir === 'H' ? c.startCol + c.answer.length : c.startCol;

    if (beforeR >= 0 && beforeC >= 0 && letterGrid[beforeR][beforeC] !== null) {
      errors.push(`Palavra "${c.answer}" em (${c.startRow},${c.startCol}) possui letra adjacente antes do início (${beforeR},${beforeC}).`);
    }
    if (afterR < rows && afterC < cols && letterGrid[afterR][afterC] !== null) {
      errors.push(`Palavra "${c.answer}" em (${c.startRow},${c.startCol}) possui letra adjacente após o fim (${afterR},${afterC}).`);
    }
  }

  // Strict run check: every maximal H or V run of >= 2 letter cells must be a clued word
  if (strictRuns) {
    for (let r = 0; r < rows; r++) {
      let c = 0;
      while (c < cols) {
        if (letterGrid[r][c] !== null) {
          let end = c;
          while (end + 1 < cols && letterGrid[r][end + 1] !== null) end++;
          const len = end - c + 1;
          if (len >= 2) {
            const key = `${r},${c},H`;
            if (!wordStartSet.has(key)) {
              errors.push(`Sequência horizontal sem dica detectada em (${r},${c}) com ${len} letras.`);
            }
          }
          c = end + 1;
        } else {
          c++;
        }
      }
    }

    for (let c = 0; c < cols; c++) {
      let r = 0;
      while (r < rows) {
        if (letterGrid[r][c] !== null) {
          let end = r;
          while (end + 1 < rows && letterGrid[end + 1][c] !== null) end++;
          const len = end - r + 1;
          if (len >= 2) {
            const key = `${r},${c},V`;
            if (!wordStartSet.has(key)) {
              errors.push(`Sequência vertical sem dica detectada em (${r},${c}) com ${len} letras.`);
            }
          }
          r = end + 1;
        } else {
          r++;
        }
      }
    }
  }

  let letterCellCount = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (letterGrid[r][c] !== null) letterCellCount++;
    }
  }

  const totalCells = rows * cols;
  const clueCellCount = clueCellMap.size;
  const blockCellCount = totalCells - letterCellCount - clueCellCount;

  const stats = {
    rows,
    cols,
    totalCells,
    letterCells: letterCellCount,
    clueCells: clueCellCount,
    splitClueCells,
    blockCells: blockCellCount,
    wordCount: normalizedClues.length,
    themeWords,
    themeWordRatio: normalizedClues.length > 0 ? themeWords / normalizedClues.length : 0,
    bentArrows,
    fillRatio: totalCells > 0 ? (letterCellCount + clueCellCount) / totalCells : 0,
  };

  return {
    valid: errors.length === 0,
    errors,
    stats,
  };
}

/**
 * Compile a puzzle JSON object into a fast renderable board structure.
 */
export function compileBoard(puzzle) {
  const rows = Number(puzzle.rows);
  const cols = Number(puzzle.cols);

  const cells = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => ({
      row: r,
      col: c,
      type: 'block', // 'clue' | 'letter' | 'block'
      clues: [],
      solution: null,
      wordIds: { H: null, V: null },
      arrows: [], // [{ type, wordId, dir, clueRow, clueCol, slot }]
    }))
  );

  const words = [];

  puzzle.clues.forEach((raw, idx) => {
    const answer = normalizeWord(raw.answer);
    const arrow = computeArrowType(raw);
    const wordId = `w${idx}`;
    const slot = raw.slot ?? 'single';

    const coordList = [];
    for (let i = 0; i < answer.length; i++) {
      const r = raw.dir === 'V' ? raw.startRow + i : raw.startRow;
      const c = raw.dir === 'H' ? raw.startCol + i : raw.startCol;
      coordList.push({ row: r, col: c });
    }

    const wordObj = {
      id: wordId,
      index: idx,
      text: raw.text.trim(),
      dir: raw.dir,
      clueRow: raw.row,
      clueCol: raw.col,
      slot,
      startRow: raw.startRow,
      startCol: raw.startCol,
      answer,
      displayAnswer: (raw.displayAnswer || raw.answer).toUpperCase(),
      length: answer.length,
      arrow,
      isThemeWord: Boolean(raw.isThemeWord),
      cells: coordList,
    };
    words.push(wordObj);

    const clueCell = cells[raw.row][raw.col];
    clueCell.type = 'clue';
    clueCell.clues.push({
      wordId,
      slot,
      text: wordObj.text,
      dir: wordObj.dir,
      arrow,
      startRow: raw.startRow,
      startCol: raw.startCol,
    });

    coordList.forEach(({ row, col }, i) => {
      const target = cells[row][col];
      target.type = 'letter';
      target.solution = answer[i];
      target.wordIds[raw.dir] = wordId;
      if (i === 0 && arrow) {
        target.arrows.push({
          type: arrow,
          wordId,
          dir: raw.dir,
          clueRow: raw.row,
          clueCol: raw.col,
          slot,
        });
      }
    });
  });

  // Sort split clues consistently: top before bottom
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = cells[r][c];
      if (cell.clues.length === 2) {
        cell.clues.sort((a, b) => (a.slot === 'top' ? -1 : b.slot === 'top' ? 1 : 0));
      }
    }
  }

  // Sort words in reading order (startRow, startCol, H before V)
  const orderedWordIds = [...words]
    .sort((a, b) => {
      if (a.startRow !== b.startRow) return a.startRow - b.startRow;
      if (a.startCol !== b.startCol) return a.startCol - b.startCol;
      return a.dir === 'H' ? -1 : 1;
    })
    .map((w) => w.id);

  const wordMap = new Map(words.map((w) => [w.id, w]));

  const letterCoords = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (cells[r][c].type === 'letter') {
        letterCoords.push({ row: r, col: c });
      }
    }
  }

  return {
    id: puzzle.id,
    title: puzzle.title,
    theme: puzzle.theme,
    difficulty: puzzle.difficulty,
    rows,
    cols,
    cells,
    words,
    wordMap,
    orderedWordIds,
    letterCoords,
    totalLetters: letterCoords.length,
  };
}
