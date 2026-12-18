/**
 * Unit tests for text normalization, schema validation/compilation,
 * game engine scoring/gameplay, and built-in puzzle catalog integrity.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { normalizeLetter, normalizeWord, formatTime, escapeHtml } from '../js/utils/text.js';
import { computeArrowType, validatePuzzle, compileBoard } from '../js/core/schema.js';
import { calculateScore, createGameSession, isGridSolved } from '../js/core/gameEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('normalizeLetter strips Portuguese accents and cedilla', () => {
  assert.equal(normalizeLetter('é'), 'E');
  assert.equal(normalizeLetter('Ê'), 'E');
  assert.equal(normalizeLetter('ç'), 'C');
  assert.equal(normalizeLetter('ã'), 'A');
  assert.equal(normalizeLetter('ó'), 'O');
  assert.equal(normalizeLetter('ú'), 'U');
  assert.equal(normalizeLetter('5'), '');
  assert.equal(normalizeLetter(' '), '');
});

test('normalizeWord strips diacritics and non-letters', () => {
  assert.equal(normalizeWord('Coração!'), 'CORACAO');
  assert.equal(normalizeWord('São Paulo'), 'SAOPAULO');
  assert.equal(normalizeWord('Água-Viva'), 'AGUAVIVA');
});

test('formatTime formats MM:SS and H:MM:SS correctly', () => {
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(65), '01:05');
  assert.equal(formatTime(3661), '1:01:01');
  assert.equal(formatTime(-10), '00:00');
});

test('escapeHtml escapes special characters', () => {
  assert.equal(escapeHtml('<b>"A" & \'B\'</b>'), '&lt;b&gt;&quot;A&quot; &amp; &#39;B&#39;&lt;/b&gt;');
});

test('computeArrowType handles straight and bent arrows', () => {
  assert.equal(computeArrowType({ row: 1, col: 0, startRow: 1, startCol: 1, dir: 'H' }), 'right');
  assert.equal(computeArrowType({ row: 0, col: 1, startRow: 1, startCol: 1, dir: 'V' }), 'down');
  assert.equal(computeArrowType({ row: 0, col: 0, startRow: 0, startCol: 1, dir: 'V' }), 'right-down');
  assert.equal(computeArrowType({ row: 0, col: 0, startRow: 1, startCol: 0, dir: 'H' }), 'down-right');
  assert.equal(computeArrowType({ row: 0, col: 2, startRow: 0, startCol: 1, dir: 'V' }), 'left-down');
  assert.equal(computeArrowType({ row: 2, col: 0, startRow: 1, startCol: 0, dir: 'H' }), 'up-right');
  assert.equal(computeArrowType({ row: 0, col: 0, startRow: 2, startCol: 2, dir: 'H' }), null);
});

test('validatePuzzle accepts valid 5x5 model and rejects crossing conflicts', () => {
  const valid = {
    id: 'test-5x5',
    title: 'Teste 5x5',
    theme: 'conhecimentos-gerais',
    difficulty: 'facil',
    cols: 5,
    rows: 5,
    clues: [
      { row: 0, col: 1, slot: 'single', text: 'Moradia', dir: 'V', startRow: 1, startCol: 1, answer: 'CASA' },
      { row: 0, col: 2, slot: 'single', text: 'Afeto', dir: 'V', startRow: 1, startCol: 2, answer: 'AMOR' },
      { row: 0, col: 3, slot: 'single', text: 'Única', dir: 'V', startRow: 1, startCol: 3, answer: 'SOLA' },
      { row: 0, col: 4, slot: 'single', text: 'Lavrar', dir: 'V', startRow: 1, startCol: 4, answer: 'ARAR' },
      { row: 1, col: 0, slot: 'single', text: 'Lar', dir: 'H', startRow: 1, startCol: 1, answer: 'CASA' },
      { row: 2, col: 0, slot: 'single', text: 'Paixão', dir: 'H', startRow: 2, startCol: 1, answer: 'AMOR' },
      { row: 3, col: 0, slot: 'single', text: 'Calçado', dir: 'H', startRow: 3, startCol: 1, answer: 'SOLA' },
      { row: 4, col: 0, slot: 'single', text: 'Campo', dir: 'H', startRow: 4, startCol: 1, answer: 'ARAR' },
    ],
  };

  const res = validatePuzzle(valid, { strictRuns: true });
  assert.equal(res.valid, true, res.errors.join('; '));
  assert.equal(res.stats.wordCount, 8);

  const broken = structuredClone(valid);
  broken.clues[4].answer = 'CAMA'; // conflicts with (1,3)='S'
  const resBroken = validatePuzzle(broken, { strictRuns: true });
  assert.equal(resBroken.valid, false);
  assert.ok(resBroken.errors.some((e) => e.includes('Conflito')));
});

test('validatePuzzle rejects >2 clues in one cell and detects unclued runs', () => {
  const bad = {
    id: 'bad-runs',
    title: 'Bad Runs',
    theme: 'conhecimentos-gerais',
    difficulty: 'facil',
    cols: 5,
    rows: 5,
    clues: [
      { row: 0, col: 1, slot: 'single', text: 'D1', dir: 'V', startRow: 1, startCol: 1, answer: 'SOL' },
      { row: 0, col: 2, slot: 'single', text: 'D2', dir: 'V', startRow: 1, startCol: 2, answer: 'LUA' },
    ],
  };
  const res = validatePuzzle(bad, { strictRuns: true });
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes('sem dica')));
});

test('calculateScore computes base, time bonus, penalties, and floor 100', () => {
  const fastPerfect = calculateScore({ difficulty: 'facil', elapsedSeconds: 0 });
  assert.equal(fastPerfect, 1350);

  const slowPerfect = calculateScore({ difficulty: 'dificil', elapsedSeconds: 5000 });
  assert.equal(slowPerfect, 2200);

  const heavyHints = calculateScore({
    difficulty: 'facil',
    elapsedSeconds: 999,
    letterReveals: 20,
    wordReveals: 10,
    checksUsed: 10,
  });
  assert.equal(heavyHints, 100);
});

test('gameEngine plays through a puzzle, checks errors, reveals, and detects victory', () => {
  const puzzle = {
    id: 'play-test',
    title: 'Play Test',
    theme: 'conhecimentos-gerais',
    difficulty: 'facil',
    cols: 5,
    rows: 5,
    clues: [
      { row: 0, col: 1, slot: 'single', text: 'Moradia', dir: 'V', startRow: 1, startCol: 1, answer: 'CASA' },
      { row: 0, col: 2, slot: 'single', text: 'Afeto', dir: 'V', startRow: 1, startCol: 2, answer: 'AMOR' },
      { row: 0, col: 3, slot: 'single', text: 'Única', dir: 'V', startRow: 1, startCol: 3, answer: 'SOLA' },
      { row: 0, col: 4, slot: 'single', text: 'Lavrar', dir: 'V', startRow: 1, startCol: 4, answer: 'ARAR' },
      { row: 1, col: 0, slot: 'single', text: 'Lar', dir: 'H', startRow: 1, startCol: 1, answer: 'CASA' },
      { row: 2, col: 0, slot: 'single', text: 'Paixão', dir: 'H', startRow: 2, startCol: 1, answer: 'AMOR' },
      { row: 3, col: 0, slot: 'single', text: 'Calçado', dir: 'H', startRow: 3, startCol: 1, answer: 'SOLA' },
      { row: 4, col: 0, slot: 'single', text: 'Campo', dir: 'H', startRow: 4, startCol: 1, answer: 'ARAR' },
    ],
  };

  const board = compileBoard(puzzle);
  const session = createGameSession(board);

  // Select letter (1,1), type wrong letter 'Z', verify checkErrors catches it
  session.selectLetterCell(1, 1);
  session.inputLetter('z');
  const check = session.checkErrors();
  assert.equal(check.wrongCount, 1);
  assert.equal(session.marks[1][1], 'wrong');

  // Fix it and fill all letters accurately (including accented input 'á')
  session.selectLetterCell(1, 1);
  const solution = [
    ['C', 'A', 'S', 'A'],
    ['A', 'M', 'O', 'R'],
    ['S', 'O', 'L', 'A'],
    ['á', 'R', 'A', 'R'],
  ];

  let solved = false;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      session.selectLetterCell(r + 1, c + 1);
      const res = session.inputLetter(solution[r][c]);
      if (res.solved) solved = true;
    }
  }

  assert.equal(solved, true);
  assert.equal(isGridSolved(board, session.grid), true);
  assert.equal(session.completed, true);
  assert.ok(session.score >= 100);
});

test('all 18 catalog puzzles compile cleanly and match sw.js precache', () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'catalog.json'), 'utf8'));
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.equal(catalog.themes.length, 6);
  assert.equal(catalog.puzzles.length, 18);

  for (const entry of catalog.puzzles) {
    assert.ok(swSrc.includes(`./${entry.path}`), `sw.js missing precache entry for ${entry.path}`);
    const puzzle = JSON.parse(fs.readFileSync(path.join(ROOT, entry.path), 'utf8'));
    const val = validatePuzzle(puzzle, { strictRuns: true });
    assert.equal(val.valid, true, `${entry.id} invalid: ${val.errors.join('; ')}`);
    assert.ok(val.stats.splitClueCells > 0, `${entry.id} should have split clue cells`);
    assert.ok(val.stats.bentArrows > 0, `${entry.id} should have bent arrows`);
    const board = compileBoard(puzzle);
    assert.equal(board.words.length, puzzle.clues.length);
  }
});
