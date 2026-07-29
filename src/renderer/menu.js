/*
 * menu.js - the pet's right-click menu.
 *
 * The overlay window is click-through everywhere except the pet's hit box, so
 * an open menu has to ask the main process to take the whole surface for a
 * moment (`setGrabInput`). That is also how a click anywhere else closes it:
 * a full-screen backdrop sits behind the menu and swallows the next click.
 *
 * Because the overlay is deliberately non-focusable it never receives key
 * events, so the menu is pointer-only - no Escape, no arrow keys. The safety
 * net is AUTO_CLOSE_MS: the desktop must never end up stuck behind a menu
 * that was opened and forgotten.
 */
(function (global) {
  const AUTO_CLOSE_MS = 20000;
  const MARGIN = 6;

  let root = null;
  let backdrop = null;
  let closeTimer = null;
  let onCloseCb = null;

  function build() {
    backdrop = document.createElement('div');
    backdrop.id = 'menu-backdrop';
    backdrop.addEventListener('mousedown', (e) => {
      e.preventDefault();
      close();
    });
    backdrop.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      close();
    });

    root = document.createElement('div');
    root.id = 'menu';
    // Right-clicking the menu itself should dismiss it, not open a second one.
    root.addEventListener('contextmenu', (e) => { e.preventDefault(); close(); });

    document.body.appendChild(backdrop);
    document.body.appendChild(root);
  }

  function isOpen() { return !!root && root.classList.contains('show'); }

  function close() {
    if (!isOpen()) return;
    root.classList.remove('show');
    backdrop.classList.remove('show');
    clearTimeout(closeTimer);
    global.lymo.setGrabInput(false);
    const cb = onCloseCb;
    onCloseCb = null;
    if (cb) cb();
  }

  /**
   * items: array of
   *   { label, action, hint, disabled, danger }
   *   { type: 'separator' }
   *   { type: 'header', label }
   */
  function render(items, onPick) {
    root.innerHTML = '';
    items.forEach((item) => {
      if (item.type === 'separator') {
        const hr = document.createElement('div');
        hr.className = 'menu-sep';
        root.appendChild(hr);
        return;
      }
      if (item.type === 'header') {
        const h = document.createElement('div');
        h.className = 'menu-header';
        h.textContent = item.label;
        root.appendChild(h);
        return;
      }

      const row = document.createElement('div');
      row.className = 'menu-item';
      if (item.disabled) row.classList.add('disabled');
      if (item.danger) row.classList.add('danger');

      const label = document.createElement('span');
      label.className = 'menu-label';
      label.textContent = item.label;
      row.appendChild(label);

      if (item.hint) {
        const hint = document.createElement('span');
        hint.className = 'menu-hint';
        hint.textContent = item.hint;
        row.appendChild(hint);
      }

      if (!item.disabled) {
        // mousedown, not click: the backdrop would otherwise see the press
        // first on some window managers and close the menu underneath us.
        row.addEventListener('mousedown', (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          close();
          onPick(item);
        });
      }
      root.appendChild(row);
    });
  }

  /** Places the menu next to (x, y), flipping it to stay on screen. */
  function place(x, y) {
    root.style.left = '0px';
    root.style.top = '0px';
    const w = root.offsetWidth;
    const h = root.offsetHeight;
    const maxX = window.innerWidth - w - MARGIN;
    const maxY = window.innerHeight - h - MARGIN;

    let left = x;
    let top = y - h;                  // prefer sitting above the pet
    if (top < MARGIN) top = y + 8;    // no room up there - drop it below
    if (left > maxX) left = x - w;

    root.style.left = `${Math.round(Math.max(MARGIN, Math.min(left, maxX)))}px`;
    root.style.top = `${Math.round(Math.max(MARGIN, Math.min(top, maxY)))}px`;
  }

  function open(x, y, items, onPick, onClose) {
    if (!root) build();
    onCloseCb = onClose || null;

    render(items, onPick);
    backdrop.classList.add('show');
    root.classList.add('show');
    place(x, y);

    global.lymo.setGrabInput(true);
    clearTimeout(closeTimer);
    closeTimer = setTimeout(close, AUTO_CLOSE_MS);
  }

  global.LymoMenu = { open, close, isOpen };
}(window));
