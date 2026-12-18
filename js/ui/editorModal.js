/**
 * Create / Import JSON Modal:
 *   Tab 1: Import JSON (file upload, paste, validate, download template, export current)
 *   Tab 2: Visual Creator (click cells, single or split clues, live validation & preview)
 */

import { escapeHtml, normalizeWord } from '../utils/text.js';
import { validatePuzzle, getCandidateStartsForClue } from '../core/schema.js';

export const REAL_TEMPLATE_PUZZLE = {
  id: 'modelo-cruzadas-5x5',
  title: 'Modelo Palavras Cruzadas (5×5)',
  theme: 'conhecimentos-gerais',
  difficulty: 'facil',
  cols: 5,
  rows: 5,
  clues: [
    { row: 0, col: 1, slot: 'single', text: 'Moradia habitual', dir: 'V', startRow: 1, startCol: 1, answer: 'CASA' },
    { row: 0, col: 2, slot: 'single', text: 'Sentimento de afeto', dir: 'V', startRow: 1, startCol: 2, answer: 'AMOR' },
    { row: 0, col: 3, slot: 'single', text: 'Única; sem par', dir: 'V', startRow: 1, startCol: 3, answer: 'SOLA' },
    { row: 0, col: 4, slot: 'single', text: 'Preparar a terra', dir: 'V', startRow: 1, startCol: 4, answer: 'ARAR' },
    { row: 1, col: 0, slot: 'single', text: 'Lar familiar', dir: 'H', startRow: 1, startCol: 1, answer: 'CASA' },
    { row: 2, col: 0, slot: 'single', text: 'Paixão serena', dir: 'H', startRow: 2, startCol: 1, answer: 'AMOR' },
    { row: 3, col: 0, slot: 'single', text: 'Base do sapato', dir: 'H', startRow: 3, startCol: 1, answer: 'SOLA' },
    { row: 4, col: 0, slot: 'single', text: 'Lavrar o campo', dir: 'H', startRow: 4, startCol: 1, answer: 'ARAR' },
  ],
};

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

export function createEditorModal({ bodyEl, footerEl, catalog, getCurrentPuzzle, onSaveAndPlay, onToast }) {
  let activeTab = 'import'; // 'import' | 'creator'
  let importText = JSON.stringify(REAL_TEMPLATE_PUZZLE, null, 2);

  // Visual Creator state
  let creator = {
    title: 'Meu Tabuleiro',
    theme: 'conhecimentos-gerais',
    difficulty: 'facil',
    cols: 8,
    rows: 10,
    clues: [],
    selectedCell: { row: 0, col: 1 },
  };

  function buildCreatorPuzzle() {
    const slug = creator.title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'custom';
    return {
      id: `custom-${slug}-${creator.cols}x${creator.rows}`,
      title: creator.title.trim() || 'Tabuleiro Personalizado',
      theme: creator.theme,
      difficulty: creator.difficulty,
      cols: creator.cols,
      rows: creator.rows,
      clues: creator.clues.map((c) => ({ ...c })),
    };
  }

  function renderValidationHtml(result) {
    if (!result) return '';
    if (result.valid) {
      const s = result.stats;
      return `
        <div class="validation-box is-valid">
          <strong>✓ Tabuleiro válido!</strong>
          ${s.cols}×${s.rows} · ${s.wordCount} palavras · ${s.splitClueCells} células divididas · ${s.bentArrows} setas curvas · ${Math.round(s.fillRatio * 100)}% preenchido.
        </div>
      `;
    }
    const items = result.errors.slice(0, 8).map((e) => `<li>${escapeHtml(e)}</li>`).join('');
    const extra = result.errors.length > 8 ? `<li>... e mais ${result.errors.length - 8} erro(s).</li>` : '';
    return `
      <div class="validation-box is-invalid">
        <strong>⚠ Encontramos ${result.errors.length} problema(s):</strong>
        <ul>${items}${extra}</ul>
      </div>
    `;
  }

  function renderImportTab() {
    let parsed = null;
    let parseErr = null;
    try {
      parsed = JSON.parse(importText);
    } catch (e) {
      parseErr = e.message;
    }

    const validation = parseErr
      ? { valid: false, errors: [`JSON inválido: ${parseErr}`] }
      : validatePuzzle(parsed, { strictRuns: true });

    const currentPuzzle = getCurrentPuzzle();

    bodyEl.innerHTML = `
      <div class="editor-tabs">
        <button type="button" class="editor-tab is-active" data-tab="import">Importar JSON</button>
        <button type="button" class="editor-tab" data-tab="creator">Criador Visual</button>
      </div>

      <div class="inline-row">
        <label class="btn btn-sm" for="json-file-input">📂 Carregar arquivo .json</label>
        <input id="json-file-input" class="file-input-hidden" type="file" accept=".json,application/json">
        <button type="button" class="btn btn-sm" data-action="load-sample">Usar modelo 5×5</button>
        <button type="button" class="btn btn-sm" data-action="download-sample">⬇ Baixar modelo</button>
        ${currentPuzzle ? `<button type="button" class="btn btn-sm" data-action="export-current">⬇ Exportar partida atual</button>` : ''}
      </div>

      <div class="field">
        <label for="json-textarea">Cole ou edite o JSON do tabuleiro:</label>
        <textarea id="json-textarea" spellcheck="false">${escapeHtml(importText)}</textarea>
      </div>

      <div id="import-validation-box">${renderValidationHtml(validation)}</div>
    `;

    footerEl.innerHTML = `
      <button type="button" class="btn" data-close-modal="editor-modal">Fechar</button>
      <button type="button" class="btn btn-primary" data-action="save-import" ${validation.valid ? '' : 'disabled'}>Salvar e Jogar</button>
    `;

    wireTabSwitch();

    const textarea = bodyEl.querySelector('#json-textarea');
    const valBox = bodyEl.querySelector('#import-validation-box');
    const saveBtn = footerEl.querySelector('[data-action="save-import"]');

    const refreshValidation = () => {
      importText = textarea.value;
      try {
        const obj = JSON.parse(importText);
        const res = validatePuzzle(obj, { strictRuns: true });
        valBox.innerHTML = renderValidationHtml(res);
        saveBtn.disabled = !res.valid;
      } catch (e) {
        valBox.innerHTML = renderValidationHtml({ valid: false, errors: [`JSON inválido: ${e.message}`] });
        saveBtn.disabled = true;
      }
    };

    textarea.addEventListener('input', refreshValidation);

    bodyEl.querySelector('#json-file-input').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        textarea.value = String(reader.result || '');
        refreshValidation();
        onToast('Arquivo JSON carregado.', 'info');
      };
      reader.readAsText(file);
    });

    bodyEl.querySelector('[data-action="load-sample"]').addEventListener('click', () => {
      textarea.value = JSON.stringify(REAL_TEMPLATE_PUZZLE, null, 2);
      refreshValidation();
    });

    bodyEl.querySelector('[data-action="download-sample"]').addEventListener('click', () => {
      downloadJson('modelo-cruzadas-5x5.json', REAL_TEMPLATE_PUZZLE);
    });

    const expBtn = bodyEl.querySelector('[data-action="export-current"]');
    if (expBtn && currentPuzzle) {
      expBtn.addEventListener('click', () => {
        downloadJson(`${currentPuzzle.id}.json`, currentPuzzle);
      });
    }

    saveBtn.addEventListener('click', () => {
      try {
        const obj = JSON.parse(importText);
        const res = validatePuzzle(obj, { strictRuns: true });
        if (!res.valid) {
          onToast('Corrija os erros do JSON antes de salvar.', 'error');
          return;
        }
        onSaveAndPlay(obj);
      } catch {
        onToast('JSON inválido.', 'error');
      }
    });
  }

  function renderCreatorTab() {
    const puzzle = buildCreatorPuzzle();
    const validation = creator.clues.length > 0
      ? validatePuzzle(puzzle, { strictRuns: false })
      : { valid: false, errors: ['Adicione pelo menos uma dica clicando em uma célula da grade.'] };

    // Build preview matrix
    const letters = Array.from({ length: creator.rows }, () => Array(creator.cols).fill(''));
    const clueCounts = new Map();
    for (const c of creator.clues) {
      const k = `${c.row},${c.col}`;
      clueCounts.set(k, (clueCounts.get(k) || 0) + 1);
      const ans = normalizeWord(c.answer);
      for (let i = 0; i < ans.length; i++) {
        const r = c.dir === 'V' ? c.startRow + i : c.startRow;
        const col = c.dir === 'H' ? c.startCol + i : c.startCol;
        if (r >= 0 && r < creator.rows && col >= 0 && col < creator.cols) {
          letters[r][col] = ans[i];
        }
      }
    }

    const themeOptions = (catalog.themes || [])
      .map(
        (t) =>
          `<option value="${escapeHtml(t.id)}" ${creator.theme === t.id ? 'selected' : ''}>${escapeHtml(t.name)}</option>`
      )
      .join('');

    let gridCellsHtml = '';
    for (let r = 0; r < creator.rows; r++) {
      for (let c = 0; c < creator.cols; c++) {
        const count = clueCounts.get(`${r},${c}`) || 0;
        const isSel = creator.selectedCell.row === r && creator.selectedCell.col === c;
        let cls = 'creator-cell';
        if (count > 0) cls += ' is-clue';
        if (count === 2) cls += ' is-split';
        if (isSel) cls += ' is-selected';
        const label = count === 2 ? 'D½' : count === 1 ? 'D' : letters[r][c];
        gridCellsHtml += `<button type="button" class="${cls}" data-er="${r}" data-ec="${c}" title="(${r},${c})">${escapeHtml(label)}</button>`;
      }
    }

    const sel = creator.selectedCell;
    const cellClues = creator.clues
      .map((clue, index) => ({ clue, index }))
      .filter(({ clue }) => clue.row === sel.row && clue.col === sel.col);

    const clueCardsHtml = cellClues
      .map(({ clue, index }) => {
        const cands = getCandidateStartsForClue(clue.row, clue.col, clue.dir).filter(
          (pt) => pt.startRow >= 0 && pt.startRow < creator.rows && pt.startCol >= 0 && pt.startCol < creator.cols
        );
        const startOpts = cands
          .map((pt) => {
            const val = `${pt.startRow},${pt.startCol}`;
            const active = clue.startRow === pt.startRow && clue.startCol === pt.startCol;
            const arrowLbl = {
              right: '→ Direita',
              down: '↓ Baixo',
              'down-right': '↳ Curva p/ direita',
              'right-down': '↴ Curva p/ baixo',
              'left-down': '↵ Curva esq./baixo',
              'up-right': '↱ Curva cima/direita',
            }[pt.arrow] || pt.arrow;
            return `<option value="${val}" ${active ? 'selected' : ''}>${arrowLbl} (${pt.startRow},${pt.startCol})</option>`;
          })
          .join('');

        return `
          <div class="clue-slot-card">
            <div class="clue-slot-card-header">
              <span>Slot: ${clue.slot === 'top' ? 'Superior' : clue.slot === 'bottom' ? 'Inferior' : 'Único'}</span>
              <button type="button" class="btn btn-danger btn-sm" data-del-clue="${index}">Remover</button>
            </div>
            <div class="field">
              <label>Texto da dica</label>
              <input type="text" data-clue-field="text" data-idx="${index}" value="${escapeHtml(clue.text)}" placeholder="Ex.: Astro do dia">
            </div>
            <div class="form-grid">
              <div class="field">
                <label>Resposta</label>
                <input type="text" data-clue-field="answer" data-idx="${index}" value="${escapeHtml(clue.answer)}" placeholder="SOL">
              </div>
              <div class="field">
                <label>Direção</label>
                <select data-clue-field="dir" data-idx="${index}">
                  <option value="H" ${clue.dir === 'H' ? 'selected' : ''}>Horizontal (H)</option>
                  <option value="V" ${clue.dir === 'V' ? 'selected' : ''}>Vertical (V)</option>
                </select>
              </div>
            </div>
            <div class="field">
              <label>Seta / Início da palavra</label>
              <select data-clue-field="start" data-idx="${index}">
                ${startOpts || '<option value="">Sem espaço válido</option>'}
              </select>
            </div>
          </div>
        `;
      })
      .join('');

    bodyEl.innerHTML = `
      <div class="editor-tabs">
        <button type="button" class="editor-tab" data-tab="import">Importar JSON</button>
        <button type="button" class="editor-tab is-active" data-tab="creator">Criador Visual</button>
      </div>

      <div class="form-grid">
        <div class="field">
          <label for="cr-title">Título do tabuleiro</label>
          <input id="cr-title" type="text" value="${escapeHtml(creator.title)}">
        </div>
        <div class="field">
          <label for="cr-theme">Tema</label>
          <select id="cr-theme">${themeOptions}</select>
        </div>
        <div class="field">
          <label for="cr-size">Tamanho da grade</label>
          <select id="cr-size">
            <option value="6x6" ${creator.cols === 6 && creator.rows === 6 ? 'selected' : ''}>Compacto 6×6</option>
            <option value="8x10" ${creator.cols === 8 && creator.rows === 10 ? 'selected' : ''}>Fácil 8×10</option>
            <option value="10x12" ${creator.cols === 10 && creator.rows === 12 ? 'selected' : ''}>Médio 10×12</option>
            <option value="12x14" ${creator.cols === 12 && creator.rows === 14 ? 'selected' : ''}>Difícil 12×14</option>
          </select>
        </div>
      </div>

      <div class="creator-layout">
        <div class="creator-grid-wrap">
          <div class="creator-grid" style="--ecols:${creator.cols}; --erows:${creator.rows};">
            ${gridCellsHtml}
          </div>
        </div>

        <div class="creator-panel">
          <h4>Célula selecionada: linha ${sel.row}, coluna ${sel.col}</h4>
          ${clueCardsHtml || '<p style="margin:0;font-size:0.8rem;color:var(--text-muted);">Nenhuma dica nesta célula ainda. Adicione até 2 dicas (célula dividida).</p>'}
          ${
            cellClues.length < 2
              ? `<button type="button" class="btn btn-sm btn-primary" data-action="add-clue">+ Adicionar dica${cellClues.length === 1 ? ' (dividir célula)' : ''}</button>`
              : ''
          }
          ${renderValidationHtml(validation)}
        </div>
      </div>
    `;

    footerEl.innerHTML = `
      <button type="button" class="btn" data-action="creator-export">⬇ Exportar JSON</button>
      <button type="button" class="btn" data-close-modal="editor-modal">Fechar</button>
      <button type="button" class="btn btn-primary" data-action="creator-save" ${validation.valid ? '' : 'disabled'}>Salvar e Jogar</button>
    `;

    wireTabSwitch();

    bodyEl.querySelector('#cr-title').addEventListener('input', (e) => {
      creator.title = e.target.value;
    });
    bodyEl.querySelector('#cr-theme').addEventListener('change', (e) => {
      creator.theme = e.target.value;
    });
    bodyEl.querySelector('#cr-size').addEventListener('change', (e) => {
      const [c, r] = e.target.value.split('x').map(Number);
      creator.cols = c;
      creator.rows = r;
      creator.difficulty = c <= 8 ? 'facil' : c <= 10 ? 'medio' : 'dificil';
      creator.clues = creator.clues.filter((cl) => cl.row < r && cl.col < c && cl.startRow < r && cl.startCol < c);
      creator.selectedCell = { row: 0, col: Math.min(1, c - 1) };
      renderCreatorTab();
    });

    bodyEl.querySelectorAll('[data-er]').forEach((btn) => {
      btn.addEventListener('click', () => {
        creator.selectedCell = { row: Number(btn.dataset.er), col: Number(btn.dataset.ec) };
        renderCreatorTab();
      });
    });

    const addBtn = bodyEl.querySelector('[data-action="add-clue"]');
    if (addBtn) {
      addBtn.addEventListener('click', () => {
        const existing = creator.clues.filter((c) => c.row === sel.row && c.col === sel.col);
        if (existing.length === 1) {
          existing[0].slot = 'top';
        }
        const defaultDir = sel.row === 0 ? 'V' : 'H';
        const cands = getCandidateStartsForClue(sel.row, sel.col, defaultDir).filter(
          (pt) => pt.startRow >= 0 && pt.startRow < creator.rows && pt.startCol >= 0 && pt.startCol < creator.cols
        );
        const pick = cands[0] || { startRow: sel.row, startCol: Math.min(creator.cols - 1, sel.col + 1) };
        creator.clues.push({
          row: sel.row,
          col: sel.col,
          slot: existing.length === 1 ? 'bottom' : 'single',
          text: 'Nova dica',
          dir: defaultDir,
          startRow: pick.startRow,
          startCol: pick.startCol,
          answer: 'SOL',
        });
        renderCreatorTab();
      });
    }

    bodyEl.querySelectorAll('[data-del-clue]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.delClue);
        const removed = creator.clues.splice(idx, 1)[0];
        const remaining = creator.clues.filter((c) => c.row === removed.row && c.col === removed.col);
        if (remaining.length === 1) remaining[0].slot = 'single';
        renderCreatorTab();
      });
    });

    bodyEl.querySelectorAll('[data-clue-field]').forEach((input) => {
      const idx = Number(input.dataset.idx);
      const field = input.dataset.clueField;
      input.addEventListener(field === 'text' || field === 'answer' ? 'change' : 'change', () => {
        const clue = creator.clues[idx];
        if (!clue) return;
        if (field === 'text') clue.text = input.value;
        if (field === 'answer') clue.answer = normalizeWord(input.value);
        if (field === 'dir') {
          clue.dir = input.value;
          const cands = getCandidateStartsForClue(clue.row, clue.col, clue.dir).filter(
            (pt) => pt.startRow >= 0 && pt.startRow < creator.rows && pt.startCol >= 0 && pt.startCol < creator.cols
          );
          if (cands[0]) {
            clue.startRow = cands[0].startRow;
            clue.startCol = cands[0].startCol;
          }
        }
        if (field === 'start') {
          const [sr, sc] = input.value.split(',').map(Number);
          if (Number.isInteger(sr) && Number.isInteger(sc)) {
            clue.startRow = sr;
            clue.startCol = sc;
          }
        }
        renderCreatorTab();
      });
    });

    footerEl.querySelector('[data-action="creator-export"]').addEventListener('click', () => {
      const p = buildCreatorPuzzle();
      downloadJson(`${p.id}.json`, p);
    });

    footerEl.querySelector('[data-action="creator-save"]').addEventListener('click', () => {
      const p = buildCreatorPuzzle();
      const res = validatePuzzle(p, { strictRuns: false });
      if (!res.valid) {
        onToast('Corrija os erros antes de salvar.', 'error');
        return;
      }
      onSaveAndPlay(p);
    });
  }

  function wireTabSwitch() {
    bodyEl.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.tab;
        render();
      });
    });
  }

  function render() {
    if (activeTab === 'import') renderImportTab();
    else renderCreatorTab();
  }

  return {
    open(tab = 'import') {
      activeTab = tab;
      render();
    },
  };
}
