/**
 * Statistics modal displaying global KPIs and per-theme progress.
 */

import { escapeHtml, formatTime } from '../utils/text.js';

export function renderStatsModal({ bodyEl, stats, catalog }) {
  const avgTime =
    stats.totalCompleted > 0 ? Math.round(stats.totalTimeSeconds / stats.totalCompleted) : 0;

  const totalBuiltIn = catalog?.puzzles?.length || 18;

  const themeRows = (catalog?.themes || [])
    .map((theme) => {
      const themePuzzles = (catalog?.puzzles || []).filter((p) => p.theme === theme.id);
      const t = stats.byTheme?.[theme.id] || { completed: 0, totalScore: 0, bestScore: 0, totalTimeSeconds: 0 };
      return `
        <tr>
          <td><strong>${escapeHtml(theme.shortName || theme.name)}</strong></td>
          <td class="num">${t.completed}/${themePuzzles.length}</td>
          <td class="num">${t.bestScore || '—'}</td>
          <td class="num">${t.totalScore || 0}</td>
          <td class="num">${t.completed ? formatTime(Math.round(t.totalTimeSeconds / t.completed)) : '—'}</td>
        </tr>
      `;
    })
    .join('');

  bodyEl.innerHTML = `
    <div class="stats-summary-grid">
      <div class="kpi-card">
        <div class="kpi-value">${stats.totalCompleted}/${totalBuiltIn}</div>
        <div class="kpi-label">Concluídas</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-value">${stats.totalScore}</div>
        <div class="kpi-label">Pontos Totais</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-value">${stats.bestScore || '—'}</div>
        <div class="kpi-label">Recorde</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-value">${avgTime ? formatTime(avgTime) : '—'}</div>
        <div class="kpi-label">Tempo Médio</div>
      </div>
    </div>

    <table class="stats-table">
      <thead>
        <tr>
          <th>Tema</th>
          <th class="num">Feitos</th>
          <th class="num">Recorde</th>
          <th class="num">Total</th>
          <th class="num">Média</th>
        </tr>
      </thead>
      <tbody>
        ${themeRows}
      </tbody>
    </table>

    <p style="margin:0;font-size:0.78rem;color:var(--text-muted);">
      Total de dicas usadas nas partidas concluídas: <strong>${stats.totalHintsUsed}</strong>.
      Pontuação base: Fácil 1000 · Médio 1500 · Difícil 2200 (+ bônus de tempo, descontos justos por ajudas).
    </p>
  `;
}
