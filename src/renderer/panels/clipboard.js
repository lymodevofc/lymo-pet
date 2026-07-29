/*
 * clipboard.js - the last few things you copied, newest first.
 *
 * The list is a view onto the main process's in-memory ring; clicking a row
 * asks main to put that entry back on the system clipboard. Nothing here ever
 * holds the payload itself, only the preview.
 */
(function () {
  const list = document.getElementById('list');

  function ago(ts) {
    const secs = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (secs < 45) return 'just now';
    const mins = Math.round(secs / 60);
    if (mins < 60) return `${mins} min ago`;
    const hrs = Math.round(mins / 60);
    return `${hrs}h ago`;
  }

  function flash(node) {
    node.classList.add('flash');
    setTimeout(() => node.classList.remove('flash'), 450);
  }

  function row(entry) {
    const el = document.createElement('div');
    el.className = 'entry clickable';

    const kind = document.createElement('span');
    kind.className = 'kind';
    kind.textContent = entry.type === 'image' ? 'img' : 'txt';
    el.appendChild(kind);

    const main = document.createElement('div');
    main.className = 'main';

    if (entry.type === 'image') {
      const img = document.createElement('img');
      img.src = entry.preview;
      main.appendChild(img);
      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = `${entry.width}×${entry.height} · ${ago(entry.at)}`;
      main.appendChild(meta);
    } else {
      const preview = document.createElement('div');
      preview.className = 'preview';
      // Collapsed to one line's worth of whitespace so a copied code block
      // does not push everything else off the panel.
      preview.textContent = entry.preview.replace(/\s+/g, ' ').trim() || '(whitespace)';
      main.appendChild(preview);
      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = `${entry.length} chars · ${ago(entry.at)}`;
      main.appendChild(meta);
    }

    el.appendChild(main);

    el.addEventListener('click', async () => {
      const ok = await window.lymo.restoreClipboard(entry.id);
      if (ok) flash(el);
    });

    return el;
  }

  function render(entries) {
    list.innerHTML = '';
    if (!entries || !entries.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'Nothing copied yet.';
      list.appendChild(empty);
      return;
    }
    entries.forEach((e) => list.appendChild(row(e)));
  }

  document.getElementById('close').addEventListener('click', () => window.lymo.closeWindow());
  document.getElementById('clear').addEventListener('click', () => {
    window.lymo.clearClipboardHistory();
    render([]);
  });

  window.lymo.onClipboardHistory(render);
  window.lymo.getClipboardHistory().then(render);
}());
