/**
 * Main application controller for Palavras Cruzadas Diretas (PWA).
 */

import { formatTime, normalizeLetter } from './utils/text.js';
import { compileBoard, validatePuzzle } from './core/schema.js';
import {
  getPreferences,
  savePreferences,
  getLastPuzzleId,
  setLastPuzzleId,
  getPuzzleProgress,
  savePuzzleProgress,
  clearPuzzleProgress,
  getAllProgressMap,
  getStats,
  recordCompletion,
  resetStats,
  getCustomPuzzles,
  saveCustomPuzzle,
  deleteCustomPuzzle,
} from './core/storage.js';
import { createGameSession } from './core/gameEngine.js';
import { createBoardRenderer } from './ui/boardRenderer.js';
import { createClueBar } from './ui/clueBar.js';
import { createVirtualKeyboard } from './ui/keyboard.js';
import { renderThemeSelector } from './ui/themeSelector.js';
import { renderStatsModal } from './ui/statsModal.js';
import { createEditorModal } from './ui/editorModal.js';

const state = {
  catalog: { themes: [], puzzles: [] },
  customPuzzles: [],
  currentPuzzle: null,
  session: null,
  view: 'home', // 'home' | 'game'
  timerHandle: null,
  deferredInstallPrompt: null,
  prefs: getPreferences(),
};

let editorModal = null;

// DOM References
const homeView = document.getElementById('home-view');
const gameView = document.getElementById('game-view');
const backBtn = document.getElementById('btn-back-home');
const themeToggleBtn = document.getElementById('btn-theme-toggle');
const installBtn = document.getElementById('btn-install-pwa');
const statsBtn = document.getElementById('btn-open-stats');
const helpBtn = document.getElementById('btn-open-help');
const editorBtn = document.getElementById('btn-open-editor');
const gameTitleEl = document.getElementById('game-title');
const timerEl = document.getElementById('game-timer');
const progressEl = document.getElementById('game-progress');
const kbToggleBtn = document.getElementById('btn-toggle-kb');
const checkBtn = document.getElementById('btn-check');
const helpsMenuBtn = document.getElementById('btn-helps-menu');
const helpsMenu = document.getElementById('helps-dropdown');
const toastContainer = document.getElementById('toast-container');

function showToast(message, type = 'info', duration = 2600) {
  const el = document.createElement('div');
  el.className = `toast is-${type}`;
  el.textContent = message;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s';
    setTimeout(() => el.remove(), 220);
  }, duration);
}

// Color scheme management
function applyColorScheme(scheme) {
  const resolved =
    scheme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme', resolved);
  themeToggleBtn.setAttribute(
    'aria-label',
    resolved === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'
  );
  themeToggleBtn.innerHTML =
    resolved === 'dark'
      ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`
      : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
}

function toggleColorScheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  state.prefs = savePreferences({ colorScheme: next });
  applyColorScheme(next);
}

// Modals
function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.hidden = false;
  closeHelpsMenu();
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.hidden = true;
}

function isAnyModalOpen() {
  return Boolean(document.querySelector('.modal-backdrop:not([hidden])'));
}

function closeHelpsMenu() {
  helpsMenu.hidden = true;
  helpsMenuBtn.setAttribute('aria-expanded', 'false');
}

// Virtual keyboard visibility logic
function shouldShowKeyboard() {
  if (state.prefs.virtualKeyboardMode === 'always') return true;
  if (state.prefs.virtualKeyboardMode === 'hidden') return false;
  return window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 768;
}

// UI Components
const boardRenderer = createBoardRenderer({
  viewportEl: document.getElementById('board-viewport'),
  stageEl: document.getElementById('board-zoom-stage'),
  zoomReadoutEl: document.getElementById('zoom-readout'),
  onSelectClue: (r, c, slot) => {
    if (!state.session) return;
    state.session.selectClue(r, c, slot);
    syncGameUI({ scrollToCursor: true });
  },
  onSelectLetter: (r, c) => {
    if (!state.session) return;
    state.session.selectLetterCell(r, c);
    syncGameUI({ scrollToCursor: false });
  },
});

const clueBar = createClueBar({
  containerEl: document.getElementById('clue-bar'),
  onPrev: () => {
    if (!state.session) return;
    state.session.prevWord();
    syncGameUI({ scrollToCursor: true });
  },
  onNext: () => {
    if (!state.session) return;
    state.session.nextWord();
    syncGameUI({ scrollToCursor: true });
  },
  onToggleDir: () => {
    if (!state.session) return;
    if (state.session.toggleDirection()) {
      syncGameUI({ scrollToCursor: false });
    }
  },
});

const virtualKb = createVirtualKeyboard({
  containerEl: document.getElementById('virtual-keyboard'),
  onLetter: (ch) => handleLetterInput(ch),
  onBackspace: () => handleBackspace(),
  onToggleDir: () => {
    if (!state.session) return;
    if (state.session.toggleDirection()) {
      syncGameUI({ scrollToCursor: false });
    }
  },
  onPrevWord: () => {
    if (!state.session) return;
    state.session.prevWord();
    syncGameUI({ scrollToCursor: true });
  },
  onNextWord: () => {
    if (!state.session) return;
    state.session.nextWord();
    syncGameUI({ scrollToCursor: true });
  },
  onCheck: () => handleCheckErrors(),
});

function persistCurrentProgress() {
  if (!state.session || !state.currentPuzzle) return;
  savePuzzleProgress(state.currentPuzzle.id, state.session.serialize());
}

function updateTopStats() {
  if (!state.session) return;
  timerEl.textContent = formatTime(state.session.elapsedSeconds);
  const prog = state.session.getProgress();
  progressEl.textContent = `${prog.percent}%`;
}

function syncGameUI({ scrollToCursor = false } = {}) {
  if (!state.session) return;
  boardRenderer.update(state.session, { scrollToCursor });
  clueBar.update(state.session);
  updateTopStats();
  persistCurrentProgress();
}

function handleVictory() {
  if (!state.session || !state.currentPuzzle) return;
  stopTimer();
  const s = state.session.serialize();
  recordCompletion({
    puzzleId: state.currentPuzzle.id,
    theme: state.currentPuzzle.theme,
    score: s.score,
    elapsedSeconds: s.elapsedSeconds,
    hintsUsed: s.hintsUsed,
  });

  document.getElementById('victory-subtitle').textContent = state.currentPuzzle.title;
  document.getElementById('victory-score').textContent = String(s.score);
  document.getElementById('victory-time').textContent = formatTime(s.elapsedSeconds);
  document.getElementById('victory-hints').textContent = String(s.hintsUsed);
  document.getElementById('victory-checks').textContent = String(s.checksUsed);
  openModal('victory-modal');
}

function handleLetterInput(ch) {
  if (!state.session || state.view !== 'game' || isAnyModalOpen()) return;
  const res = state.session.inputLetter(ch);
  if (!res.changed) return;
  syncGameUI({ scrollToCursor: true });
  if (res.solved) {
    handleVictory();
  }
}

function handleBackspace() {
  if (!state.session || state.view !== 'game' || isAnyModalOpen()) return;
  if (state.session.backspace()) {
    syncGameUI({ scrollToCursor: true });
  }
}

function handleCheckErrors() {
  if (!state.session) return;
  closeHelpsMenu();
  const { wrongCount, filledCount } = state.session.checkErrors();
  syncGameUI();
  if (filledCount === 0) {
    showToast('Preencha algumas letras primeiro.', 'info');
  } else if (wrongCount === 0) {
    showToast('Nenhum erro nas letras preenchidas! ✓', 'success');
  } else {
    showToast(
      `${wrongCount} ${wrongCount === 1 ? 'letra incorreta destacada' : 'letras incorretas destacadas'}.`,
      'warning'
    );
  }
}

function handleRevealLetter() {
  if (!state.session) return;
  closeHelpsMenu();
  const res = state.session.revealLetter();
  if (!res.revealed) return;
  syncGameUI({ scrollToCursor: true });
  if (res.solved) handleVictory();
  else showToast('Letra revelada.', 'info');
}

function handleRevealWord() {
  if (!state.session) return;
  closeHelpsMenu();
  const res = state.session.revealWord();
  if (!res.revealed) return;
  syncGameUI({ scrollToCursor: true });
  if (res.solved) handleVictory();
  else showToast('Palavra revelada.', 'info');
}

// Timer
function startTimer() {
  stopTimer();
  state.timerHandle = setInterval(() => {
    if (
      state.view !== 'game' ||
      !state.session ||
      state.session.completed ||
      document.hidden ||
      isAnyModalOpen()
    ) {
      return;
    }
    state.session.tickSecond();
    updateTopStats();
    if (state.session.elapsedSeconds % 5 === 0) {
      persistCurrentProgress();
    }
  }, 1000);
}

function stopTimer() {
  if (state.timerHandle) {
    clearInterval(state.timerHandle);
    state.timerHandle = null;
  }
}

function openEditor(tab = 'import') {
  if (!editorModal) return;
  editorModal.open(tab);
  openModal('editor-modal');
}

function openStats() {
  renderStatsModal({
    bodyEl: document.getElementById('stats-modal-body'),
    stats: getStats(),
    catalog: state.catalog,
  });
  openModal('stats-modal');
}

function downloadJson(filename, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Views
function showHomeView() {
  stopTimer();
  persistCurrentProgress();
  state.view = 'home';
  homeView.hidden = false;
  gameView.hidden = true;
  backBtn.hidden = true;

  const allIds = [
    ...(state.catalog?.puzzles || []).map((p) => p.id),
    ...state.customPuzzles.map((p) => p.id),
  ];
  const progressMap = getAllProgressMap(allIds);

  renderThemeSelector({
    containerEl: homeView,
    catalog: state.catalog,
    customPuzzles: state.customPuzzles,
    progressMap,
    lastPuzzleId: getLastPuzzleId(),
    onPlayPuzzle: (id) => playPuzzleById(id),
    onOpenEditor: () => openEditor('import'),
    onExportCustom: (id) => {
      const p = state.customPuzzles.find((x) => x.id === id);
      if (p) downloadJson(`${p.id}.json`, p);
    },
    onDeleteCustom: (id) => {
      deleteCustomPuzzle(id);
      state.customPuzzles = getCustomPuzzles();
      showToast('Tabuleiro personalizado excluído.', 'info');
      showHomeView();
    },
  });
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function startPuzzleByObject(puzzle) {
  const valid = validatePuzzle(puzzle, { strictRuns: !puzzle.isCustom });
  if (!valid.valid) {
    showToast('Erro ao carregar tabuleiro: formato inválido.', 'error');
    return;
  }

  state.currentPuzzle = puzzle;
  const board = compileBoard(puzzle);
  const saved = getPuzzleProgress(puzzle.id);
  state.session = createGameSession(board, saved);
  setLastPuzzleId(puzzle.id);

  state.view = 'game';
  homeView.hidden = true;
  gameView.hidden = false;
  backBtn.hidden = false;

  gameTitleEl.textContent = puzzle.title;
  boardRenderer.build(board);
  virtualKb.setVisible(shouldShowKeyboard());
  syncGameUI({ scrollToCursor: false });
  startTimer();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

async function playPuzzleById(id) {
  const custom = state.customPuzzles.find((p) => p.id === id);
  if (custom) {
    startPuzzleByObject(custom);
    return;
  }

  const entry = state.catalog?.puzzles?.find((p) => p.id === id);
  if (!entry) {
    showToast('Tabuleiro não encontrado.', 'error');
    return;
  }

  try {
    const res = await fetch(`./${entry.path}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const puzzle = await res.json();
    startPuzzleByObject(puzzle);
  } catch (err) {
    showToast('Não foi possível abrir este tabuleiro offline ainda.', 'error');
    console.error(err);
  }
}

// Physical keyboard handling
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const open = document.querySelector('.modal-backdrop:not([hidden])');
    if (open) {
      open.hidden = true;
      return;
    }
    closeHelpsMenu();
    return;
  }

  if (state.view !== 'game' || !state.session || isAnyModalOpen()) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  const target = e.target;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
    return;
  }

  if (e.key === 'Backspace' || e.key === 'Delete') {
    e.preventDefault();
    handleBackspace();
    return;
  }
  if (e.key === 'Tab') {
    e.preventDefault();
    if (e.shiftKey) state.session.prevWord();
    else state.session.nextWord();
    syncGameUI({ scrollToCursor: true });
    return;
  }
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    if (state.session.toggleDirection()) syncGameUI();
    return;
  }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault();
    if (state.session.moveArrowKey(e.key)) syncGameUI({ scrollToCursor: true });
    return;
  }
  if (e.key.length === 1) {
    const norm = normalizeLetter(e.key);
    if (norm) {
      e.preventDefault();
      handleLetterInput(norm);
    }
  }
});

// Wire global UI controls
backBtn.addEventListener('click', showHomeView);
themeToggleBtn.addEventListener('click', toggleColorScheme);
statsBtn.addEventListener('click', openStats);
helpBtn.addEventListener('click', () => openModal('help-modal'));
editorBtn.addEventListener('click', () => openEditor('import'));
checkBtn.addEventListener('click', handleCheckErrors);

kbToggleBtn.addEventListener('click', () => {
  const isCurrentlyVisible = !document.getElementById('virtual-keyboard').hidden;
  const nextMode = isCurrentlyVisible ? 'hidden' : 'always';
  state.prefs = savePreferences({ virtualKeyboardMode: nextMode });
  virtualKb.setVisible(!isCurrentlyVisible);
});

helpsMenuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const willOpen = helpsMenu.hidden;
  helpsMenu.hidden = !willOpen;
  helpsMenuBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
});

document.addEventListener('click', (e) => {
  if (!helpsMenu.hidden && !helpsMenu.contains(e.target) && e.target !== helpsMenuBtn) {
    closeHelpsMenu();
  }
});

document.getElementById('btn-reveal-letter').addEventListener('click', handleRevealLetter);
document.getElementById('btn-reveal-word').addEventListener('click', handleRevealWord);
document.getElementById('btn-clear-marks').addEventListener('click', () => {
  closeHelpsMenu();
  if (!state.session) return;
  state.session.clearMarks();
  syncGameUI();
  showToast('Marcações limpas.', 'info');
});
document.getElementById('btn-reset-puzzle').addEventListener('click', () => {
  closeHelpsMenu();
  openModal('confirm-reset-modal');
});

document.getElementById('btn-confirm-reset').addEventListener('click', () => {
  closeModal('confirm-reset-modal');
  if (!state.session || !state.currentPuzzle) return;
  state.session.reset();
  clearPuzzleProgress(state.currentPuzzle.id);
  syncGameUI({ scrollToCursor: true });
  startTimer();
  showToast('Tabuleiro reiniciado.', 'info');
});

document.getElementById('btn-reset-stats').addEventListener('click', () => {
  resetStats();
  openStats();
  showToast('Estatísticas zeradas.', 'info');
});

// Zoom controls
document.getElementById('zoom-out').addEventListener('click', () => {
  boardRenderer.setZoom(boardRenderer.getZoom() - 0.15);
});
document.getElementById('zoom-in').addEventListener('click', () => {
  boardRenderer.setZoom(boardRenderer.getZoom() + 0.15);
});
document.getElementById('zoom-fit').addEventListener('click', () => {
  boardRenderer.fitToViewport();
});

// Victory modal actions
document.getElementById('btn-victory-home').addEventListener('click', () => {
  closeModal('victory-modal');
  showHomeView();
});
document.getElementById('btn-victory-replay').addEventListener('click', () => {
  closeModal('victory-modal');
  if (!state.session || !state.currentPuzzle) return;
  state.session.reset();
  clearPuzzleProgress(state.currentPuzzle.id);
  syncGameUI({ scrollToCursor: true });
  startTimer();
});

// Close buttons & backdrop click for all modals
document.addEventListener('click', (e) => {
  const closeBtn = e.target.closest('[data-close-modal]');
  if (closeBtn) {
    closeModal(closeBtn.dataset.closeModal);
    return;
  }
  if (e.target.classList.contains('modal-backdrop')) {
    e.target.hidden = true;
  }
});

// PWA install prompt
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  state.deferredInstallPrompt = e;
  installBtn.hidden = false;
});

installBtn.addEventListener('click', async () => {
  if (!state.deferredInstallPrompt) return;
  state.deferredInstallPrompt.prompt();
  const choice = await state.deferredInstallPrompt.userChoice;
  if (choice.outcome === 'accepted') {
    showToast('App instalado com sucesso!', 'success');
  }
  state.deferredInstallPrompt = null;
  installBtn.hidden = true;
});

window.addEventListener('appinstalled', () => {
  installBtn.hidden = true;
  state.deferredInstallPrompt = null;
});

// Service Worker registration
async function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('./sw.js', { scope: './' });
  } catch (err) {
    console.warn('Service worker registration skipped:', err);
  }
}

window.addEventListener('resize', () => {
  if (state.view === 'game') {
    virtualKb.setVisible(shouldShowKeyboard());
  }
});

window.addEventListener('beforeunload', () => {
  persistCurrentProgress();
});

async function init() {
  applyColorScheme(state.prefs.colorScheme);
  state.customPuzzles = getCustomPuzzles();

  try {
    const res = await fetch('./data/catalog.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.catalog = await res.json();
  } catch (err) {
    console.error('Failed to load catalog.json:', err);
    showToast('Erro ao carregar catálogo de tabuleiros.', 'error');
    state.catalog = { themes: [], puzzles: [] };
  }

  editorModal = createEditorModal({
    bodyEl: document.getElementById('editor-modal-body'),
    footerEl: document.getElementById('editor-modal-footer'),
    catalog: state.catalog,
    getCurrentPuzzle: () => state.currentPuzzle,
    onSaveAndPlay: (puzzle) => {
      saveCustomPuzzle(puzzle);
      state.customPuzzles = getCustomPuzzles();
      closeModal('editor-modal');
      showToast(`Tabuleiro "${puzzle.title}" salvo!`, 'success');
      startPuzzleByObject(puzzle);
    },
    onToast: showToast,
  });

  showHomeView();
  registerSW();
}

init();
