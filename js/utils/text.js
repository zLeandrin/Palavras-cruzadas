/**
 * Text normalization and formatting helpers (Portuguese-aware).
 */

/**
 * Normalize a single character to an uppercase ASCII letter A-Z.
 * Removes diacritics (ÁÀÂÃ→A, ÉÊ→E, Í→I, ÓÔÕ→O, ÚÜ→U, Ç→C).
 * Returns '' if the character is not a letter.
 */
export function normalizeLetter(ch) {
  if (typeof ch !== 'string' || ch.length === 0) return '';
  const stripped = ch
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  const match = stripped.match(/[A-Z]/);
  return match ? match[0] : '';
}

/**
 * Normalize an entire word/answer string to uppercase ASCII letters A-Z.
 */
export function normalizeWord(str) {
  if (typeof str !== 'string') return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
}

/**
 * Format seconds as MM:SS or H:MM:SS.
 */
export function formatTime(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

/**
 * Escape HTML special characters for safe DOM insertion.
 */
export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Clamp a numeric value between min and max.
 */
export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
