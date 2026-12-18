/**
 * Custom PT-BR Virtual Keyboard using pointerdown for instant, zero-lag touch typing
 * without triggering native mobile keyboards or losing scroll focus.
 */

const ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Ç'],
  [
    { label: 'H/V', action: 'toggle-dir', cls: 'kb-key--fn kb-key--accent', title: 'Alternar direção' },
    'Z', 'X', 'C', 'V', 'B', 'N', 'M',
    { label: '⌫', action: 'backspace', cls: 'kb-key--wide', title: 'Apagar letra' },
  ],
  [
    { label: '◀ Palavra', action: 'prev-word', cls: 'kb-key--fn', title: 'Palavra anterior' },
    { label: 'Conferir', action: 'check', cls: 'kb-key--fn', title: 'Verificar erros' },
    { label: 'Palavra ▶', action: 'next-word', cls: 'kb-key--fn', title: 'Próxima palavra' },
  ],
];

export function createVirtualKeyboard({
  containerEl,
  onLetter,
  onBackspace,
  onToggleDir,
  onPrevWord,
  onNextWord,
  onCheck,
}) {
  containerEl.innerHTML = '';

  ROWS.forEach((row) => {
    const rowEl = document.createElement('div');
    rowEl.className = 'kb-row';

    row.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'kb-key';

      if (typeof item === 'string') {
        btn.textContent = item;
        btn.dataset.key = item;
        btn.setAttribute('aria-label', item);
      } else {
        btn.textContent = item.label;
        btn.dataset.action = item.action;
        if (item.title) btn.title = item.title;
        if (item.cls) btn.className += ` ${item.cls}`;
      }

      const fire = (e) => {
        e.preventDefault();
        btn.classList.add('is-pressed');
        setTimeout(() => btn.classList.remove('is-pressed'), 90);

        if (typeof item === 'string') {
          onLetter(item);
        } else if (item.action === 'backspace') {
          onBackspace();
        } else if (item.action === 'toggle-dir') {
          onToggleDir();
        } else if (item.action === 'prev-word') {
          onPrevWord();
        } else if (item.action === 'next-word') {
          onNextWord();
        } else if (item.action === 'check') {
          onCheck();
        }
      };

      btn.addEventListener('pointerdown', fire);
      rowEl.appendChild(btn);
    });

    containerEl.appendChild(rowEl);
  });

  function setVisible(visible) {
    containerEl.hidden = !visible;
  }

  return { setVisible };
}
