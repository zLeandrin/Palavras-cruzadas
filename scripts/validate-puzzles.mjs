/**
 * Strict structural AND editorial quality validator for data/catalog.json and all puzzle JSON files.
 * Imports the exact same schema module used by the browser app.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePuzzle } from '../js/core/schema.js';
import { normalizeWord } from '../js/utils/text.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CATALOG_PATH = path.join(ROOT, 'data', 'catalog.json');

const FORBIDDEN_CLUE_RE = /\((não|abr\.|arc\.|poét\.|var\.|ant\.|esp\.|fr\.|alem\.|ingl\.)\)/i;

if (!fs.existsSync(CATALOG_PATH)) {
  console.error('catalog.json not found. Run scripts/build-puzzles.mjs first.');
  process.exit(1);
}

const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
let totalErrors = 0;
let validCount = 0;

console.log(
  'Puzzle ID'.padEnd(30),
  'Size'.padEnd(6),
  'Words',
  'AvgLen',
  '2L',
  'Theme',
  'Split',
  'Bent',
  'Fill',
  'Status'
);
console.log('-'.repeat(98));

for (const entry of catalog.puzzles) {
  const fullPath = path.join(ROOT, entry.path);
  if (!fs.existsSync(fullPath)) {
    console.error(`MISSING: ${entry.path}`);
    totalErrors++;
    continue;
  }

  const puzzle = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  const result = validatePuzzle(puzzle, { strictRuns: true });

  if (!result.valid) {
    console.error(`FAIL ${entry.id}:`);
    for (const err of result.errors) {
      console.error(`   - ${err}`);
    }
    totalErrors += result.errors.length;
    continue;
  }

  const qualityErrors = [];

  // Check duplicate answers
  const answers = puzzle.clues.map((c) => normalizeWord(c.answer));
  const dupCount = answers.length - new Set(answers).size;
  if (dupCount > 0) {
    qualityErrors.push(`${dupCount} duplicate answer(s) found.`);
  }

  // Editorial checks on clues
  let totalLen = 0;
  let twoLetterCount = 0;
  for (const c of puzzle.clues) {
    const ans = normalizeWord(c.answer);
    totalLen += ans.length;
    if (ans.length === 2) twoLetterCount++;

    if (FORBIDDEN_CLUE_RE.test(c.text)) {
      qualityErrors.push(`Forbidden marker in clue for ${ans}: "${c.text}"`);
    }

    if (ans.length >= 3) {
      const normClue = c.text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, ' ');
      if (normClue.split(' ').includes(ans)) {
        qualityErrors.push(`Tautology in clue for ${ans}: "${c.text}"`);
      }
    }
  }

  if (qualityErrors.length > 0) {
    console.error(`FAIL ${entry.id} (editorial):`);
    for (const err of qualityErrors) {
      console.error(`   - ${err}`);
    }
    totalErrors += qualityErrors.length;
    continue;
  }

  validCount++;
  const s = result.stats;
  const avgLen = (totalLen / puzzle.clues.length).toFixed(2);
  console.log(
    entry.id.padEnd(30),
    `${s.cols}x${s.rows}`.padEnd(6),
    String(s.wordCount).padStart(5),
    String(avgLen).padStart(6),
    String(twoLetterCount).padStart(2),
    `${String(s.themeWords).padStart(2)} (${String(Math.round(s.themeWordRatio * 100)).padStart(2)}%)`,
    String(s.splitClueCells).padStart(4),
    String(s.bentArrows).padStart(4),
    `${Math.round(s.fillRatio * 100)}%`.padStart(4),
    '  OK'
  );
}

console.log('-'.repeat(98));
console.log(`Validated ${validCount}/${catalog.puzzles.length} puzzles. Total errors: ${totalErrors}.`);

if (totalErrors > 0 || validCount !== catalog.puzzles.length) {
  process.exit(1);
}
