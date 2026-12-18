/**
 * Strict validator for data/catalog.json and all puzzle JSON files.
 * Imports the exact same schema module used by the browser app.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePuzzle } from '../js/core/schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CATALOG_PATH = path.join(ROOT, 'data', 'catalog.json');

if (!fs.existsSync(CATALOG_PATH)) {
  console.error('catalog.json not found. Run scripts/build-puzzles.mjs first.');
  process.exit(1);
}

const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
let totalErrors = 0;
let validCount = 0;

console.log('Puzzle ID'.padEnd(30), 'Size'.padEnd(7), 'Words', 'Theme', 'Split', 'Bent', 'Fill', 'Status');
console.log('-'.repeat(85));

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

  // Check duplicate answers
  const answers = puzzle.clues.map((c) => c.answer.toUpperCase());
  const dupCount = answers.length - new Set(answers).size;
  if (dupCount > 0) {
    console.error(`FAIL ${entry.id}: ${dupCount} duplicate answer(s) found.`);
    totalErrors += dupCount;
    continue;
  }

  validCount++;
  const s = result.stats;
  console.log(
    entry.id.padEnd(30),
    `${s.cols}x${s.rows}`.padEnd(7),
    String(s.wordCount).padStart(5),
    `${String(s.themeWords).padStart(2)} (${String(Math.round(s.themeWordRatio * 100)).padStart(2)}%)`,
    String(s.splitClueCells).padStart(4),
    String(s.bentArrows).padStart(4),
    `${Math.round(s.fillRatio * 100)}%`.padStart(4),
    '  OK'
  );
}

console.log('-'.repeat(85));
console.log(`Validated ${validCount}/${catalog.puzzles.length} puzzles. Total errors: ${totalErrors}.`);

if (totalErrors > 0 || validCount !== catalog.puzzles.length) {
  process.exit(1);
}
