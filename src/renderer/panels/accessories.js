/*
 * accessories.js (panel) - the cosmetics picker.
 *
 * The preview is the real character drawn by the real sprite code, cycling
 * through poses and both facings, because that is the only honest way to show
 * whether a hat stays on its head through a walk cycle.
 */
(function () {
  const cv = document.getElementById('preview');
  const ctx = cv.getContext('2d');
  const slotsEl = document.getElementById('slots');
  const whoEl = document.getElementById('who');

  let character = window.LymoCharacters.get('lemon');
  let acc = { ...window.LymoAccessories.DEFAULTS };

  cv.width = character.GRID;
  cv.height = character.GRID;
  whoEl.textContent = character.label;

  // ------------------------------------------------------------- preview

  // A short tour of the poses an accessory has to survive.
  const REEL = [
    { anim: 'idle', dur: 2.4, loop: 0 },
    { anim: 'walk', dur: 3.0, loop: 2 },
    { anim: 'happy', dur: 1.8, loop: 1 },
    { anim: 'sit', dur: 1.6, loop: 0 },
  ];
  const REEL_TOTAL = REEL.reduce((sum, s) => sum + s.dur, 0);

  let t0 = performance.now();
  let lastFrame = 0;

  function currentShot(t) {
    let at = t % REEL_TOTAL;
    for (let i = 0; i < REEL.length; i++) {
      if (at < REEL[i].dur) return { shot: REEL[i], into: at, index: i };
      at -= REEL[i].dur;
    }
    return { shot: REEL[0], into: 0, index: 0 };
  }

  function tick(ts) {
    requestAnimationFrame(tick);
    // 12 fps is plenty for a preview and keeps the panel close to free.
    if (ts - lastFrame < 83) return;
    lastFrame = ts;

    const t = (ts - t0) / 1000;
    const { shot, into, index } = currentShot(t);
    const phase = shot.loop ? (into * shot.loop) % 1 : into / shot.dur;

    ctx.clearRect(0, 0, cv.width, cv.height);
    character.draw(ctx, {
      anim: shot.anim,
      phase,
      // Flip on every other lap so mirroring gets shown off too.
      dir: Math.floor(t / REEL_TOTAL) % 2 === 0 ? 1 : -1,
      holding: null,
      blink: index === 0 && into > 1.9,
      acc,
      t,
    });
  }
  requestAnimationFrame(tick);

  // --------------------------------------------------------------- slots

  const buttons = {};

  function buildSlots() {
    window.LymoAccessories.slots.forEach((slot) => {
      const wrap = document.createElement('div');
      wrap.className = 'slot';

      const h = document.createElement('h2');
      h.textContent = slot.label;
      wrap.appendChild(h);

      const options = document.createElement('div');
      options.className = 'options';
      buttons[slot.key] = {};

      slot.options.forEach((opt) => {
        const b = document.createElement('button');
        b.textContent = opt.label;
        b.title = opt.label;
        b.addEventListener('click', () => equip(slot.key, opt.id));
        options.appendChild(b);
        buttons[slot.key][opt.id] = b;
      });

      wrap.appendChild(options);
      slotsEl.appendChild(wrap);
    });
  }

  function equip(key, id) {
    acc = { ...acc, [key]: id };
    paintSelection();
    // Only the changed slot goes over the wire; main merges it in.
    window.lymo.setSettings({ accessories: { [key]: id } });
  }

  function paintSelection() {
    Object.keys(buttons).forEach((key) => {
      Object.keys(buttons[key]).forEach((id) => {
        buttons[key][id].classList.toggle('on', acc[key] === id);
      });
    });
  }

  // ----------------------------------------------------------------- wire

  function apply(s) {
    if (!s) return;
    acc = window.LymoAccessories.sanitize(s.accessories);

    if (s.character) {
      const next = window.LymoCharacters.get(s.character);
      if (next !== character) {
        character = next;
        cv.width = character.GRID;
        cv.height = character.GRID;
      }
      whoEl.textContent = character.label;
    }
    paintSelection();
  }

  document.getElementById('close').addEventListener('click', () => window.lymo.closeWindow());
  document.getElementById('clear').addEventListener('click', () => {
    acc = { ...window.LymoAccessories.DEFAULTS };
    paintSelection();
    window.lymo.setSettings({ accessories: acc });
  });

  buildSlots();
  window.lymo.onSettings(apply);
  window.lymo.getSettings().then(apply);
}());
