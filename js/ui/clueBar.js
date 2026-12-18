/**
 * Enlarged Active Clue Bar with live letter pattern (e.g., M _ R _ E)
 * for comfortable, unambiguous reading on desktop and mobile.
 */

export function createClueBar({ containerEl, onPrev, onNext, onToggleDir }) {
  containerEl.innerHTML = `
    <button type="button" class="clue-nav-btn" data-action="prev" title="Palavra anterior" aria-label="Palavra anterior">◀</button>
    <div class="clue-body">
      <div class="clue-tags">
        <button type="button" class="clue-dir-badge" data-action="dir" title="Alternar direção (H/V)">
          <span data-field="dir-label">→ Horizontal</span>
        </button>
        <span data-field="length-label">0 letras</span>
        <span class="clue-pattern" data-field="pattern-label" hidden></span>
        <span class="clue-theme-tag" data-field="theme-flag" hidden>★ Tema</span>
      </div>
      <div class="clue-text" data-field="clue-text">Selecione uma dica ou célula</div>
    </div>
    <button type="button" class="clue-nav-btn" data-action="next" title="Próxima palavra" aria-label="Próxima palavra">▶</button>
  `;

  const dirLabelEl = containerEl.querySelector('[data-field="dir-label"]');
  const lenLabelEl = containerEl.querySelector('[data-field="length-label"]');
  const patternEl = containerEl.querySelector('[data-field="pattern-label"]');
  const themeFlagEl = containerEl.querySelector('[data-field="theme-flag"]');
  const textEl = containerEl.querySelector('[data-field="clue-text"]');

  containerEl.querySelector('[data-action="prev"]').addEventListener('click', onPrev);
  containerEl.querySelector('[data-action="next"]').addEventListener('click', onNext);
  containerEl.querySelector('[data-action="dir"]').addEventListener('click', onToggleDir);

  function update(session) {
    const word = session?.getActiveWord();
    if (!word) {
      dirLabelEl.textContent = '—';
      lenLabelEl.textContent = '';
      patternEl.hidden = true;
      themeFlagEl.hidden = true;
      textEl.textContent = 'Selecione uma célula ou dica';
      return;
    }

    dirLabelEl.textContent = word.dir === 'H' ? '→ Horiz.' : '↓ Vert.';
    lenLabelEl.textContent = `${word.length} letras`;

    const pattern = word.cells
      .map(({ row, col }) => session.grid?.[row]?.[col] || '_')
      .join(' ');
    patternEl.textContent = pattern;
    patternEl.hidden = false;

    themeFlagEl.hidden = !word.isThemeWord;
    textEl.textContent = word.text;
  }

  return { update };
}
