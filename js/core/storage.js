/**
 * localStorage persistence layer for Palavras Cruzadas Diretas.
 * Stores puzzle progress, preferences, statistics, and custom puzzles.
 */

const PREFIX = 'cruzadas_diretas_v1_';
const KEYS = {
  PREFS: `${PREFIX}prefs`,
  STATS: `${PREFIX}stats`,
  CUSTOM_PUZZLES: `${PREFIX}custom_puzzles`,
  PROGRESS_PREFIX: `${PREFIX}prog_`,
  LAST_PUZZLE: `${PREFIX}last_puzzle`,
};

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function getPreferences() {
  const defaults = {
    colorScheme: null, // null = follow system preference; 'light' | 'dark'
    virtualKeyboardMode: 'auto', // 'auto' | 'always' | 'hidden'
    zoom: 1,
  };
  return { ...defaults, ...readJSON(KEYS.PREFS, {}) };
}

export function savePreferences(partial) {
  const next = { ...getPreferences(), ...partial };
  writeJSON(KEYS.PREFS, next);
  return next;
}

export function getLastPuzzleId() {
  try {
    return localStorage.getItem(KEYS.LAST_PUZZLE) || null;
  } catch {
    return null;
  }
}

export function setLastPuzzleId(id) {
  try {
    if (id) localStorage.setItem(KEYS.LAST_PUZZLE, id);
    else localStorage.removeItem(KEYS.LAST_PUZZLE);
  } catch {
    // ignore storage errors
  }
}

export function getPuzzleProgress(puzzleId) {
  if (!puzzleId) return null;
  return readJSON(`${KEYS.PROGRESS_PREFIX}${puzzleId}`, null);
}

export function savePuzzleProgress(puzzleId, state) {
  if (!puzzleId || !state) return false;
  return writeJSON(`${KEYS.PROGRESS_PREFIX}${puzzleId}`, {
    ...state,
    lastPlayedAt: new Date().toISOString(),
  });
}

export function clearPuzzleProgress(puzzleId) {
  try {
    localStorage.removeItem(`${KEYS.PROGRESS_PREFIX}${puzzleId}`);
  } catch {
    // ignore
  }
}

export function getAllProgressMap(puzzleIds) {
  const map = new Map();
  for (const id of puzzleIds) {
    const p = getPuzzleProgress(id);
    if (p) map.set(id, p);
  }
  return map;
}

export function getStats() {
  const defaults = {
    totalCompleted: 0,
    totalScore: 0,
    bestScore: 0,
    totalTimeSeconds: 0,
    totalHintsUsed: 0,
    byTheme: {}, // themeId -> { completed, totalScore, bestScore, totalTimeSeconds }
    completedIds: [],
  };
  return { ...defaults, ...readJSON(KEYS.STATS, {}) };
}

export function recordCompletion({ puzzleId, theme, score, elapsedSeconds, hintsUsed }) {
  const stats = getStats();
  const alreadyCompleted = stats.completedIds.includes(puzzleId);

  if (!alreadyCompleted) {
    stats.completedIds.push(puzzleId);
    stats.totalCompleted += 1;
    stats.totalScore += score;
    stats.totalTimeSeconds += elapsedSeconds;
    stats.totalHintsUsed += hintsUsed;
  } else {
    // Update best score if replayed better
    stats.totalScore = Math.max(stats.totalScore, stats.totalScore);
  }

  stats.bestScore = Math.max(stats.bestScore, score);

  if (!stats.byTheme[theme]) {
    stats.byTheme[theme] = {
      completed: 0,
      totalScore: 0,
      bestScore: 0,
      totalTimeSeconds: 0,
    };
  }
  const t = stats.byTheme[theme];
  if (!alreadyCompleted) {
    t.completed += 1;
    t.totalScore += score;
    t.totalTimeSeconds += elapsedSeconds;
  }
  t.bestScore = Math.max(t.bestScore, score);

  writeJSON(KEYS.STATS, stats);
  return stats;
}

export function resetStats() {
  writeJSON(KEYS.STATS, {
    totalCompleted: 0,
    totalScore: 0,
    bestScore: 0,
    totalTimeSeconds: 0,
    totalHintsUsed: 0,
    byTheme: {},
    completedIds: [],
  });
}

// Custom puzzles CRUD
export function getCustomPuzzles() {
  const list = readJSON(KEYS.CUSTOM_PUZZLES, []);
  return Array.isArray(list) ? list : [];
}

export function saveCustomPuzzle(puzzle) {
  const list = getCustomPuzzles();
  const idx = list.findIndex((p) => p.id === puzzle.id);
  const entry = { ...puzzle, isCustom: true, savedAt: new Date().toISOString() };
  if (idx >= 0) list[idx] = entry;
  else list.unshift(entry);
  writeJSON(KEYS.CUSTOM_PUZZLES, list);
  return entry;
}

export function deleteCustomPuzzle(id) {
  const list = getCustomPuzzles().filter((p) => p.id !== id);
  writeJSON(KEYS.CUSTOM_PUZZLES, list);
  clearPuzzleProgress(id);
  if (getLastPuzzleId() === id) setLastPuzzleId(null);
  return list;
}
