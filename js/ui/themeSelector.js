/**
 * Home / Theme Selection screen renderer.
 * Displays Resume banner, 6 themed cards with difficulty buttons & completion bars,
 * and a "Meus Tabuleiros" section for user-created/imported puzzles.
 */

import { escapeHtml, formatTime } from '../utils/text.js';

const THEME_ICONS = {
  'globe-book': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>`,
  atom: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1.8" fill="currentColor"/><ellipse cx="12" cy="12" rx="10" ry="4.2"/><ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(-60 12 12)"/></svg>`,
  'compass-leaf': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>`,
  'film-note': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,
  column: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 18h18M3 21h18M12 3l9 3H3l9-3z"/></svg>`,
  trophy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4a2 2 0 0 1-2-2V5h4M18 9h2a2 2 0 0 0 2-2V5h-4M6 4h12v5a6 6 0 0 1-12 0V4zM12 15v4M8 21h8M9 19h6"/></svg>`,
};

const DIFF_LABELS = {
  facil: 'Fácil',
  medio: 'Médio',
  dificil: 'Difícil',
};

export function renderThemeSelector({
  containerEl,
  catalog,
  customPuzzles,
  progressMap,
  lastPuzzleId,
  onPlayPuzzle,
  onOpenEditor,
  onExportCustom,
  onDeleteCustom,
}) {
  const themes = catalog.themes || [];
  const allPuzzles = [...(catalog.puzzles || []), ...(customPuzzles || [])];
  const lastEntry = lastPuzzleId ? allPuzzles.find((p) => p.id === lastPuzzleId) : null;
  const lastProgress = lastEntry ? progressMap.get(lastEntry.id) : null;

  let resumeHtml = '';
  if (lastEntry && lastProgress && !lastProgress.completed && lastProgress.percent > 0) {
    resumeHtml = `
      <div class="resume-banner">
        <div class="resume-info">
          <span class="resume-eyebrow">Continuar partida</span>
          <span class="resume-title">${escapeHtml(lastEntry.title)}</span>
          <span class="resume-meta">${lastProgress.percent}% preenchido · Tempo ${formatTime(lastProgress.elapsedSeconds)}</span>
        </div>
        <button type="button" class="btn btn-amber" data-play="${escapeHtml(lastEntry.id)}">Retomar ▶</button>
      </div>
    `;
  }

  const themeCardsHtml = themes
    .map((theme) => {
      const puzzles = (catalog.puzzles || []).filter((p) => p.theme === theme.id);
      const completedCount = puzzles.filter((p) => progressMap.get(p.id)?.completed).length;
      const pct = puzzles.length > 0 ? Math.round((completedCount / puzzles.length) * 100) : 0;

      const diffButtons = ['facil', 'medio', 'dificil']
        .map((diff) => {
          const entry = puzzles.find((p) => p.difficulty === diff);
          if (!entry) return '';
          const prog = progressMap.get(entry.id);
          let cls = 'diff-btn';
          let status = `${entry.wordCount} pal.`;
          if (prog?.completed) {
            cls += ' is-done';
            status = `✓ ${prog.score} pts`;
          } else if (prog && prog.percent > 0) {
            cls += ' is-in-progress';
            status = `${prog.percent}%`;
          }
          return `
            <button type="button" class="${cls}" data-play="${escapeHtml(entry.id)}">
              <span class="diff-name">${DIFF_LABELS[diff]}</span>
              <span class="diff-size">${entry.cols}×${entry.rows}</span>
              <span class="diff-status">${escapeHtml(status)}</span>
            </button>
          `;
        })
        .join('');

      return `
        <article class="theme-card">
          <div class="theme-card-top">
            <div class="theme-icon" style="background: ${escapeHtml(theme.color)};">
              ${THEME_ICONS[theme.icon] || THEME_ICONS['globe-book']}
            </div>
            <div class="theme-meta">
              <h3>${escapeHtml(theme.name)}</h3>
              <p>${escapeHtml(theme.description)}</p>
            </div>
          </div>
          <div class="theme-progress-row">
            <div class="progress-track">
              <div class="progress-fill" style="width:${pct}%; background:${escapeHtml(theme.accent)};"></div>
            </div>
            <span class="progress-label">${completedCount}/${puzzles.length}</span>
          </div>
          <div class="diff-list">
            ${diffButtons}
          </div>
        </article>
      `;
    })
    .join('');

  let customHtml = '';
  if (customPuzzles && customPuzzles.length > 0) {
    const cards = customPuzzles
      .map((p) => {
        const prog = progressMap.get(p.id);
        const statusText = prog?.completed
          ? `Concluído (${prog.score} pts)`
          : prog?.percent
          ? `${prog.percent}% preenchido`
          : 'Não iniciado';
        return `
          <article class="custom-card">
            <div>
              <h3 class="custom-card-title">${escapeHtml(p.title)}</h3>
              <div class="custom-card-meta">${p.cols}×${p.rows} · ${p.clues?.length || 0} dicas · ${escapeHtml(statusText)}</div>
            </div>
            <div class="custom-card-actions">
              <button type="button" class="btn btn-primary btn-sm" data-play="${escapeHtml(p.id)}">Jogar</button>
              <button type="button" class="btn btn-sm" data-export-custom="${escapeHtml(p.id)}">Exportar</button>
              <button type="button" class="btn btn-danger btn-sm" data-delete-custom="${escapeHtml(p.id)}">Excluir</button>
            </div>
          </article>
        `;
      })
      .join('');

    customHtml = `
      <section class="custom-section">
        <div class="section-header">
          <h2>Meus Tabuleiros (${customPuzzles.length})</h2>
          <button type="button" class="btn btn-sm" data-action="open-editor">+ Criar / Importar</button>
        </div>
        <div class="custom-grid">${cards}</div>
      </section>
    `;
  }

  containerEl.innerHTML = `
    <section class="hero-card">
      <div class="hero-copy">
        <h1>Palavras Cruzadas Diretas</h1>
        <p>Escolha um tema e a dificuldade para jogar no padrão clássico com dicas na grade, células divididas e setas direcionais. 100% offline.</p>
      </div>
      <div class="hero-badges">
        <span class="hero-pill">6 Temas</span>
        <span class="hero-pill">18 Tabuleiros</span>
        <span class="hero-pill">Sem Acentos</span>
        <span class="hero-pill">PWA Offline</span>
      </div>
    </section>

    ${resumeHtml}

    <div class="section-header">
      <h2>Escolha o tema da partida</h2>
      <button type="button" class="btn btn-sm" data-action="open-editor">+ Criar / Importar JSON</button>
    </div>

    <section class="themes-grid">
      ${themeCardsHtml}
    </section>

    ${customHtml}
  `;

  containerEl.querySelectorAll('[data-play]').forEach((btn) => {
    btn.addEventListener('click', () => onPlayPuzzle(btn.dataset.play));
  });
  containerEl.querySelectorAll('[data-action="open-editor"]').forEach((btn) => {
    btn.addEventListener('click', onOpenEditor);
  });
  containerEl.querySelectorAll('[data-export-custom]').forEach((btn) => {
    btn.addEventListener('click', () => onExportCustom(btn.dataset.exportCustom));
  });
  containerEl.querySelectorAll('[data-delete-custom]').forEach((btn) => {
    btn.addEventListener('click', () => onDeleteCustom(btn.dataset.deleteCustom));
  });
}
