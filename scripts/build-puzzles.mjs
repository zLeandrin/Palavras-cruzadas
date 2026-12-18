/**
 * Template-guided CSP arrowword puzzle generator.
 * Produces 18 verified Coquetel-style puzzles (6 themes × 3 difficulties):
 *   - facil:   8 cols × 10 rows
 *   - medio:   10 cols × 12 rows
 *   - dificil: 12 cols × 14 rows
 *
 * Guarantees:
 *   - Every maximal H/V run of >= 2 white cells is mapped to an adjacent clue cell.
 *   - Clue cells hold at most 2 clues (slot: "top" / "bottom" when split).
 *   - Authentic bent arrows (right-down, down-right, left-down) and split clue cells.
 *   - Zero duplicate answers within a puzzle.
 *   - Strong thematic word ratio.
 *   - Passes validatePuzzle(puzzle, { strictRuns: true }) with 0 errors.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeWord } from '../js/utils/text.js';
import { getCandidateStartsForClue, validatePuzzle } from '../js/core/schema.js';
import { THEMES, THEME_WORDS, GENERAL_WORDS } from './lexicon.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const PUZZLES_DIR = path.join(DATA_DIR, 'puzzles');

fs.mkdirSync(PUZZLES_DIR, { recursive: true });

// Coquetel-style templates: '#' = clue cell, '.' = letter cell.
// Row 0 and Col 0 serve as clue borders with staggered interior clue cells
// keeping horizontal and vertical runs in the crisp 2–6 letter sweet spot
// (high density, split clue cells, bent arrows, just like the reference image).
const TEMPLATES = {
  facil: [
    // 8 cols × 10 rows (variant A)
    [
      '##.#.#.#',
      '#...#...',
      '#..#...#',
      '#...#...',
      '##...#..',
      '#...#...',
      '#..#...#',
      '#...#...',
      '#.#...#.',
      '#...#...',
    ],
    // 8 cols × 10 rows (variant B)
    [
      '#.#.#.##',
      '#...#...',
      '#.#...#.',
      '#...#...',
      '#..#...#',
      '#...#...',
      '##...#..',
      '#...#...',
      '#..#...#',
      '#...#...',
    ],
    // 8 cols × 10 rows (variant C)
    [
      '##.#.##.',
      '#...#...',
      '#..#...#',
      '#...#...',
      '#.#...#.',
      '#...#...',
      '#..#...#',
      '#...#...',
      '##...#..',
      '#...#...',
    ],
  ],
  medio: [
    // 10 cols × 12 rows (variant A — closely mirrors uploaded 10×12 image)
    [
      '#.#.#.#.##',
      '#....#...#',
      '#.#...#...',
      '#...#...#.',
      '#..#...#..',
      '#...#...#.',
      '##.#..#...',
      '#...#...#.',
      '#.#...#...',
      '#...#...#.',
      '#..#...#..',
      '#...#...#.',
    ],
    // 10 cols × 12 rows (variant B)
    [
      '##.#.#.#.#',
      '#...#...#.',
      '#.#...#...',
      '#...#...#.',
      '#..#...#..',
      '#...#...#.',
      '#.#...#...',
      '#...#...#.',
      '##...#...#',
      '#...#...#.',
      '#..#...#..',
      '#...#...#.',
    ],
    // 10 cols × 12 rows (variant C)
    [
      '#.#.##.#.#',
      '#...#...#.',
      '#.#...#...',
      '#...#...#.',
      '#..#...#..',
      '#...#...#.',
      '##...#...#',
      '#...#...#.',
      '#.#...#...',
      '#...#...#.',
      '#..#...#..',
      '#...#...#.',
    ],
  ],
  dificil: [
    // 12 cols × 14 rows (variant A)
    [
      '#.#.#.#.#.##',
      '#...#...#...',
      '#..#...#...#',
      '#...#...#...',
      '##...#...#..',
      '#...#...#...',
      '#.#...#...#.',
      '#...#...#...',
      '#..#...#...#',
      '#...#...#...',
      '##...#...#..',
      '#...#...#...',
      '#.#...#...#.',
      '#...#...#...',
    ],
    // 12 cols × 14 rows (variant B)
    [
      '##.#.#.#.#.#',
      '#...#...#...',
      '#.#...#...#.',
      '#...#...#...',
      '#..#...#...#',
      '#...#...#...',
      '##...#...#..',
      '#...#...#...',
      '#.#...#...#.',
      '#...#...#...',
      '#..#...#...#',
      '#...#...#...',
      '##...#...#..',
      '#...#...#...',
    ],
    // 12 cols × 14 rows (variant C)
    [
      '#.#.##.#.#.#',
      '#...#...#...',
      '#..#...#...#',
      '#...#...#...',
      '#.#...#...#.',
      '#...#...#...',
      '##...#...#..',
      '#...#...#...',
      '#..#...#...#',
      '#...#...#...',
      '#.#...#...#.',
      '#...#...#...',
      '##...#...#..',
      '#...#...#...',
    ],
  ],
};

// Seeded deterministic PRNG (Mulberry32)
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rng) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Fix any isolated single white cells or uncluable runs in a template.
 * Returns { grid, slots, clueMap } or null if template cannot assign all runs.
 */
function buildTemplateSlots(rawRows) {
  const rows = rawRows.length;
  const cols = rawRows[0].length;
  const grid = rawRows.map((r) => r.split(''));

  // Convert any orphan white cell (not in any H or V run >= 2) into a clue cell
  let changed = true;
  while (changed) {
    changed = false;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r][c] !== '.') continue;
        const hasH = (c > 0 && grid[r][c - 1] === '.') || (c + 1 < cols && grid[r][c + 1] === '.');
        const hasV = (r > 0 && grid[r - 1][c] === '.') || (r + 1 < rows && grid[r + 1][c] === '.');
        if (!hasH && !hasV) {
          grid[r][c] = '#';
          changed = true;
        }
      }
    }
  }

  // Extract all maximal H and V runs of length >= 2
  const runs = [];
  for (let r = 0; r < rows; r++) {
    let c = 0;
    while (c < cols) {
      if (grid[r][c] === '.') {
        let end = c;
        while (end + 1 < cols && grid[r][end + 1] === '.') end++;
        if (end - c + 1 >= 2) {
          runs.push({
            id: runs.length,
            dir: 'H',
            startRow: r,
            startCol: c,
            len: end - c + 1,
            cells: Array.from({ length: end - c + 1 }, (_, i) => [r, c + i]),
          });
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
      if (grid[r][c] === '.') {
        let end = r;
        while (end + 1 < rows && grid[end + 1][c] === '.') end++;
        if (end - r + 1 >= 2) {
          runs.push({
            id: runs.length,
            dir: 'V',
            startRow: r,
            startCol: c,
            len: end - r + 1,
            cells: Array.from({ length: end - r + 1 }, (_, i) => [r + i, c]),
          });
        }
        r = end + 1;
      } else {
        r++;
      }
    }
  }

  // Find candidate clue cells for each run (prefer straight arrow, allow bent!)
  const clueCandidates = runs.map((run) => {
    const cands = [];
    const { startRow: sr, startCol: sc, dir } = run;
    if (dir === 'H') {
      // Straight right: clue at (sr, sc - 1)
      if (sc - 1 >= 0 && grid[sr][sc - 1] === '#') cands.push({ r: sr, c: sc - 1, pref: 0, arrow: 'right' });
      // Bent down-right: clue at (sr - 1, sc)
      if (sr - 1 >= 0 && grid[sr - 1][sc] === '#') cands.push({ r: sr - 1, c: sc, pref: 1, arrow: 'down-right' });
      // Bent up-right: clue at (sr + 1, sc)
      if (sr + 1 < rows && grid[sr + 1][sc] === '#') cands.push({ r: sr + 1, c: sc, pref: 2, arrow: 'up-right' });
    } else {
      // Straight down: clue at (sr - 1, sc)
      if (sr - 1 >= 0 && grid[sr - 1][sc] === '#') cands.push({ r: sr - 1, c: sc, pref: 0, arrow: 'down' });
      // Bent right-down: clue at (sr, sc - 1)
      if (sc - 1 >= 0 && grid[sr][sc - 1] === '#') cands.push({ r: sr, c: sc - 1, pref: 1, arrow: 'right-down' });
      // Bent left-down: clue at (sr, sc + 1)
      if (sc + 1 < cols && grid[sr][sc + 1] === '#') cands.push({ r: sr, c: sc + 1, pref: 2, arrow: 'left-down' });
    }
    return cands;
  });

  // Backtracking assignment so every run gets a clue cell with capacity <= 2
  const capacity = new Map();
  const assignments = new Array(runs.length).fill(null);
  const order = runs
    .map((_, i) => i)
    .sort((a, b) => clueCandidates[a].length - clueCandidates[b].length);

  if (order.some((i) => clueCandidates[i].length === 0)) {
    return null;
  }

  let nodes = 0;
  function assign(idx) {
    if (idx === order.length) return true;
    if (++nodes > 20000) return false;
    const runIdx = order[idx];
    const cands = [...clueCandidates[runIdx]].sort((a, b) => {
      const capA = capacity.get(`${a.r},${a.c}`) || 0;
      const capB = capacity.get(`${b.r},${b.c}`) || 0;
      // Prefer less-loaded clue cell, then straight arrows, while keeping some bent arrows naturally
      if (capA !== capB) return capA - capB;
      return a.pref - b.pref;
    });

    for (const cand of cands) {
      const key = `${cand.r},${cand.c}`;
      const used = capacity.get(key) || 0;
      if (used >= 2) continue;
      capacity.set(key, used + 1);
      assignments[runIdx] = cand;
      if (assign(idx + 1)) return true;
      capacity.set(key, used);
      assignments[runIdx] = null;
    }
    return false;
  }

  if (!assign(0)) return null;

  // Verify unused '#' cells don't break anything; keep only used clue cells or remove unused by turning them into blocks
  // Note: validator accepts unused empty cells as blocks; let's check if any unused '#' is fine
  // Actually, keeping unused '#' as blocks means no clue entry there — board shows crisp solid dark/gray block cell
  // Better: prefer templates where all '#' are used!
  const slots = runs.map((run, i) => ({
    ...run,
    clueRow: assignments[i].r,
    clueCol: assignments[i].c,
    arrow: assignments[i].arrow,
  }));

  // Assign slot positions ('single' vs 'top'/'bottom') when 2 clues share a cell
  const byCell = new Map();
  for (const s of slots) {
    const key = `${s.clueRow},${s.clueCol}`;
    if (!byCell.has(key)) byCell.set(key, []);
    byCell.get(key).push(s);
  }
  for (const list of byCell.values()) {
    if (list.length === 1) {
      list[0].slot = 'single';
    } else {
      // Put the clue that points higher/right on top, lower/down on bottom for intuitive reading
      list.sort((a, b) => {
        if (a.startRow !== b.startRow) return a.startRow - b.startRow;
        return a.dir === 'H' ? -1 : 1;
      });
      list[0].slot = 'top';
      list[1].slot = 'bottom';
    }
  }

  return { rows, cols, grid, slots, clueCellCount: byCell.size };
}

/**
 * Build deduplicated lexicon buckets indexed by word length for a theme.
 */
function buildThemeLexicon(themeId) {
  const byLen = new Map();
  const seen = new Set();

  const addEntry = (rawWord, clue, isThemeWord) => {
    const answer = normalizeWord(rawWord);
    if (answer.length < 2 || answer.length > 8) return;
    if (seen.has(answer)) return;
    if (!clue || clue.trim().length < 2) return;
    const cleanClue = clue.trim();
    if (cleanClue.length > 42) return;
    seen.add(answer);
    if (!byLen.has(answer.length)) byLen.set(answer.length, []);
    byLen.get(answer.length).push({
      answer,
      displayAnswer: rawWord.trim().toUpperCase(),
      text: cleanClue,
      isThemeWord,
    });
  };

  // Add theme words first so they get priority
  for (const [word, clue] of THEME_WORDS[themeId] || []) {
    addEntry(word, clue, true);
  }
  // Add general words
  for (const [word, clue] of GENERAL_WORDS) {
    addEntry(word, clue, false);
  }
  // Also sprinkle a few words from conhecimentos-gerais for cross-theme connectors
  if (themeId !== 'conhecimentos-gerais') {
    for (const [word, clue] of THEME_WORDS['conhecimentos-gerais'] || []) {
      addEntry(word, clue, false);
    }
  }

  return byLen;
}

/**
 * Fast positional letter index for CSP forward checking.
 */
function buildIndex(byLen) {
  const posIndex = new Map(); // len -> Array<Map<letter, Set<wordIdx>>>
  for (const [len, list] of byLen.entries()) {
    const arr = Array.from({ length: len }, () => new Map());
    list.forEach((entry, idx) => {
      for (let i = 0; i < len; i++) {
        const ch = entry.answer[i];
        if (!arr[i].has(ch)) arr[i].set(ch, []);
        arr[i].get(ch).push(idx);
      }
    });
    posIndex.set(len, arr);
  }
  return posIndex;
}

/**
 * Solve a single template with MRV + forward checking + randomized restarts.
 */
function solveTemplate(template, byLen, posIndex, rng, maxRestarts = 40, maxStepsPerAttempt = 25000) {
  const { rows, cols, slots } = template;

  // Build crossing graph
  const cellToSlots = new Map();
  for (const s of slots) {
    s.cells.forEach(([r, c], pos) => {
      const k = `${r},${c}`;
      if (!cellToSlots.has(k)) cellToSlots.set(k, []);
      cellToSlots.get(k).push({ slotId: s.id, pos });
    });
  }

  const crossings = slots.map((s) =>
    s.cells.map(([r, c]) => {
      const list = cellToSlots.get(`${r},${c}`) || [];
      return list.find((item) => item.slotId !== s.id) || null;
    })
  );

  // Check every slot has words of that length
  for (const s of slots) {
    const pool = byLen.get(s.len);
    if (!pool || pool.length === 0) return null;
  }

  let bestSolution = null;
  let bestThemeCount = -1;

  for (let attempt = 0; attempt < maxRestarts; attempt++) {
    const grid = Array.from({ length: rows }, () => Array(cols).fill(null));
    const assigned = new Array(slots.length).fill(null);
    const usedWords = new Set();

    // Prepare shuffled candidate lists (theme words strongly favored at front!)
    const getCandidates = (slotId) => {
      const s = slots[slotId];
      const pool = byLen.get(s.len);
      const idxArr = posIndex.get(s.len);

      let matches = null;
      for (let pos = 0; pos < s.len; pos++) {
        const [r, c] = s.cells[pos];
        const ch = grid[r][c];
        if (ch !== null) {
          const bucket = idxArr[pos].get(ch);
          if (!bucket || bucket.length === 0) return [];
          if (matches === null) {
            matches = bucket;
          } else {
            const set = new Set(bucket);
            matches = matches.filter((i) => set.has(i));
            if (matches.length === 0) return [];
          }
        }
      }

      if (matches === null) {
        matches = pool.map((_, i) => i);
      }

      const filtered = [];
      for (const idx of matches) {
        const entry = pool[idx];
        if (!usedWords.has(entry.answer)) {
          filtered.push(entry);
        }
      }
      return filtered;
    };

    let steps = 0;

    function pickNextSlot() {
      let bestId = -1;
      let bestCount = Infinity;
      let bestCands = null;

      for (let i = 0; i < slots.length; i++) {
        if (assigned[i] !== null) continue;
        const cands = getCandidates(i);
        if (cands.length === 0) return { slotId: i, cands: [] };
        // Slight preference for longer constrained slots
        const score = cands.length - (slots[i].len >= 5 ? 0.5 : 0);
        if (score < bestCount) {
          bestCount = score;
          bestId = i;
          bestCands = cands;
        }
      }

      return { slotId: bestId, cands: bestCands };
    }

    function backtrack() {
      if (++steps > maxStepsPerAttempt) return false;

      const { slotId, cands } = pickNextSlot();
      if (slotId === -1) return true; // All assigned!
      if (cands.length === 0) return false;

      // Order candidates: theme words first with randomness
      const themeCands = shuffle(cands.filter((x) => x.isThemeWord), rng);
      const genCands = shuffle(cands.filter((x) => !x.isThemeWord), rng);
      const ordered = [...themeCands, ...genCands].slice(0, 60);

      const s = slots[slotId];
      for (const entry of ordered) {
        const saved = [];
        for (let pos = 0; pos < s.len; pos++) {
          const [r, c] = s.cells[pos];
          saved.push(grid[r][c]);
          grid[r][c] = entry.answer[pos];
        }
        assigned[slotId] = entry;
        usedWords.add(entry.answer);

        // Quick forward check on crossing neighbors
        let ok = true;
        for (let pos = 0; pos < s.len; pos++) {
          const cross = crossings[slotId][pos];
          if (cross && assigned[cross.slotId] === null) {
            if (getCandidates(cross.slotId).length === 0) {
              ok = false;
              break;
            }
          }
        }

        if (ok && backtrack()) return true;

        usedWords.delete(entry.answer);
        assigned[slotId] = null;
        for (let pos = 0; pos < s.len; pos++) {
          const [r, c] = s.cells[pos];
          grid[r][c] = saved[pos];
        }
      }
      return false;
    }

    if (backtrack()) {
      const themeCount = assigned.filter((e) => e.isThemeWord).length;
      if (themeCount > bestThemeCount) {
        bestThemeCount = themeCount;
        bestSolution = assigned.slice();
      }
      // Good enough if >= 30% theme words and we already did a few tries
      if (attempt >= 3 && themeCount / slots.length >= 0.3) break;
    }
  }

  return bestSolution;
}

function buildPuzzleObject(theme, difficulty, template, solution) {
  const diffLabels = {
    facil: 'Fácil',
    medio: 'Médio',
    dificil: 'Difícil',
  };

  const clues = template.slots.map((s, i) => {
    const entry = solution[i];
    return {
      row: s.clueRow,
      col: s.clueCol,
      slot: s.slot,
      text: entry.text,
      dir: s.dir,
      startRow: s.startRow,
      startCol: s.startCol,
      answer: entry.answer,
      isThemeWord: entry.isThemeWord,
    };
  });

  return {
    id: `${theme.id}-${difficulty}`,
    title: `${theme.name} — ${diffLabels[difficulty]}`,
    theme: theme.id,
    difficulty,
    cols: template.cols,
    rows: template.rows,
    clues,
  };
}

function main() {
  const startTime = Date.now();
  const difficulties = ['facil', 'medio', 'dificil'];
  const catalogPuzzles = [];
  let failures = 0;

  // Pre-build validated template structures
  const builtTemplates = {};
  for (const diff of difficulties) {
    builtTemplates[diff] = TEMPLATES[diff]
      .map((raw, idx) => {
        const tpl = buildTemplateSlots(raw);
        if (!tpl) {
          console.warn(`Template ${diff}[${idx}] could not assign clue cells.`);
          return null;
        }
        return tpl;
      })
      .filter(Boolean);
    if (builtTemplates[diff].length === 0) {
      console.error(`No valid templates for difficulty: ${diff}`);
      process.exit(1);
    }
  }

  THEMES.forEach((theme, tIdx) => {
    const byLen = buildThemeLexicon(theme.id);
    const posIndex = buildIndex(byLen);

    difficulties.forEach((diff, dIdx) => {
      const tplList = builtTemplates[diff];
      const tplOrder = tplList.map((_, i) => tplList[(i + tIdx + dIdx) % tplList.length]);
      let chosenPuzzle = null;
      let chosenStats = null;

      for (let attemptTpl = 0; attemptTpl < tplOrder.length; attemptTpl++) {
        const tpl = tplOrder[attemptTpl];
        const rng = makeRng(20261218 + tIdx * 1009 + dIdx * 313 + attemptTpl * 77);
        const sol = solveTemplate(tpl, byLen, posIndex, rng, 25, 22000);
        if (!sol) continue;

        const puzzle = buildPuzzleObject(theme, diff, tpl, sol);
        const validation = validatePuzzle(puzzle, { strictRuns: true });
        if (validation.valid) {
          chosenPuzzle = puzzle;
          chosenStats = validation.stats;
          break;
        } else {
          console.warn(`Validation failed for ${puzzle.id}:`, validation.errors.slice(0, 3));
        }
      }

      if (!chosenPuzzle) {
        console.error(`FAILED to generate puzzle: ${theme.id}-${diff}`);
        failures++;
        return;
      }

      const fileName = `${chosenPuzzle.id}.json`;
      const relPath = `data/puzzles/${fileName}`;
      fs.writeFileSync(
        path.join(PUZZLES_DIR, fileName),
        JSON.stringify(chosenPuzzle, null, 2),
        'utf8'
      );

      catalogPuzzles.push({
        id: chosenPuzzle.id,
        title: chosenPuzzle.title,
        theme: theme.id,
        difficulty: diff,
        cols: chosenPuzzle.cols,
        rows: chosenPuzzle.rows,
        wordCount: chosenStats.wordCount,
        themeWords: chosenStats.themeWords,
        splitClueCells: chosenStats.splitClueCells,
        bentArrows: chosenStats.bentArrows,
        path: relPath,
      });

      console.log(
        `OK  ${chosenPuzzle.id.padEnd(28)} ${chosenPuzzle.cols}x${chosenPuzzle.rows}  ` +
          `words=${String(chosenStats.wordCount).padStart(2)}  ` +
          `theme=${String(chosenStats.themeWords).padStart(2)} (${Math.round(chosenStats.themeWordRatio * 100)}%)  ` +
          `split=${chosenStats.splitClueCells}  bent=${chosenStats.bentArrows}`
      );
    });
  });

  const catalog = {
    version: 1,
    generatedAt: new Date().toISOString(),
    themes: THEMES,
    puzzles: catalogPuzzles,
  };

  fs.writeFileSync(path.join(DATA_DIR, 'catalog.json'), JSON.stringify(catalog, null, 2), 'utf8');

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log(`\nGenerated ${catalogPuzzles.length}/${THEMES.length * 3} puzzles in ${elapsed}s.`);
  if (failures > 0) process.exit(1);
}

main();
