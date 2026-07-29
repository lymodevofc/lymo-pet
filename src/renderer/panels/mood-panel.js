/*
 * mood-panel.js - a live read-out of the three stats.
 *
 * The numbers are owned by the pet window and pushed through main; this panel
 * only displays them. It borrows the shared mood module purely for label(),
 * so the one-word summary cannot drift from the one the menu shows.
 */
(function () {
  const labelEl = document.getElementById('label');
  const whoEl = document.getElementById('who');
  const stats = {};

  document.querySelectorAll('.stat').forEach((el) => {
    stats[el.dataset.key] = {
      fill: el.querySelector('.fill'),
      value: el.querySelector('.val'),
    };
  });

  function render(mood) {
    if (!mood) return;
    window.LymoMood.set(mood);
    const current = window.LymoMood.get();

    Object.keys(stats).forEach((key) => {
      const n = Math.round(current[key]);
      stats[key].fill.style.width = `${n}%`;
      stats[key].value.textContent = n;
    });

    labelEl.textContent = window.LymoMood.label();
  }

  document.getElementById('close').addEventListener('click', () => window.lymo.closeWindow());

  window.lymo.onMood(render);
  window.lymo.getMood().then(render);
  window.lymo.getSettings().then((s) => {
    whoEl.textContent = (s && String(s.petName || '').trim()) || 'Lymo';
  });
  window.lymo.onSettings((s) => {
    whoEl.textContent = (s && String(s.petName || '').trim()) || 'Lymo';
  });
}());
