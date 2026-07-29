(function () {
  const RANGES = [
    'scale', 'speed', 'sleepAfterMinutes',
    'speechEveryMinutes', 'workMinutes', 'breakMinutes',
    'waterEveryMinutes', 'postureAfterMinutes', 'postureIdleResetMinutes',
  ];
  const CHECKS = [
    'clipboardEnabled', 'climbEnabled', 'jumpEnabled', 'shadowEnabled',
    'windowWalkEnabled', 'speechEnabled', 'pomodoroLoop',
    'waterEnabled', 'postureEnabled',
  ];
  const TEXTS = ['petName', 'birthday'];

  const minutes = (v) => `${v} min`;
  const fmt = {
    scale: (v) => `${v}x`,
    speed: (v) => `${Number(v).toFixed(1)}x`,
    sleepAfterMinutes: (v) => (v < 1 ? `${v * 60}s` : `${v} min`),
    speechEveryMinutes: (v) => `~${v} min`,
    workMinutes: minutes,
    breakMinutes: minutes,
    waterEveryMinutes: (v) => (v >= 60 && v % 60 === 0 ? `${v / 60}h` : `${v} min`),
    postureAfterMinutes: minutes,
    postureIdleResetMinutes: minutes,
  };

  const characterSelect = document.getElementById('character');
  window.LymoCharacters.list().forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = c.label;
    characterSelect.appendChild(opt);
  });
  characterSelect.addEventListener('change', () => {
    window.lymo.setSettings({ character: characterSelect.value });
  });

  function apply(s) {
    if (s.character) {
      characterSelect.value = s.character;
      // A settings file naming a parked character has no matching option, and
      // the select would go blank. Show what the pet is actually drawing.
      if (!characterSelect.value) {
        characterSelect.value = window.LymoCharacters.get(s.character).id;
      }
    }
    RANGES.forEach((k) => {
      const input = document.getElementById(k);
      input.value = s[k];
      document.getElementById(k + 'Out').textContent = fmt[k](s[k]);
    });
    CHECKS.forEach((k) => { document.getElementById(k).checked = !!s[k]; });
    TEXTS.forEach((k) => {
      const input = document.getElementById(k);
      // Do not yank the field out from under someone mid-type.
      if (document.activeElement !== input) input.value = s[k] === undefined ? '' : s[k];
    });
  }

  RANGES.forEach((k) => {
    const input = document.getElementById(k);
    input.addEventListener('input', () => {
      const v = Number(input.value);
      document.getElementById(k + 'Out').textContent = fmt[k](v);
      window.lymo.setSettings({ [k]: v });
    });
  });

  CHECKS.forEach((k) => {
    document.getElementById(k).addEventListener('change', (e) => {
      window.lymo.setSettings({ [k]: e.target.checked });
    });
  });

  const petName = document.getElementById('petName');
  petName.addEventListener('input', () => {
    window.lymo.setSettings({ petName: petName.value.slice(0, 24) });
  });

  /*
   * The birthday is only sent once it is a complete MM-DD, so half-typed
   * input never turns the theme on and off while you are still typing it.
   */
  const birthday = document.getElementById('birthday');
  birthday.addEventListener('input', () => {
    const raw = birthday.value.trim();
    birthday.classList.remove('bad');
    if (!raw) {
      window.lymo.setSettings({ birthday: '' });
      return;
    }
    const m = /^(\d{1,2})-(\d{1,2})$/.exec(raw);
    if (!m) { birthday.classList.add('bad'); return; }

    const month = Number(m[1]);
    const day = Number(m[2]);
    if (month < 1 || month > 12 || day < 1 || day > 31) {
      birthday.classList.add('bad');
      return;
    }
    window.lymo.setSettings({ birthday: raw });
  });

  document.getElementById('reset').addEventListener('click', () => {
    window.lymo.resetSettings();
  });

  window.lymo.onSettings(apply);
  window.lymo.getSettings().then(apply);
}());
