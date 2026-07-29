/*
 * reminder.js - the reminder composer.
 *
 * The interesting part is parseWhen(), which takes what a person would
 * actually type - "20 min", "1h30m", "14:30", "9pm" - and turns it into an
 * absolute timestamp. Everything is resolved here rather than in the main
 * process so the panel can show, live, exactly when the reminder will fire.
 */
(function () {
  const textInput = document.getElementById('text');
  const whenInput = document.getElementById('when');
  const preview = document.getElementById('preview');
  const addBtn = document.getElementById('add');
  const active = document.getElementById('active');

  const UNITS = {
    h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600,
    m: 60, min: 60, mins: 60, minute: 60, minutes: 60,
    s: 1, sec: 1, secs: 1, second: 1, seconds: 1,
  };

  /** A clock time like "14:30", "2:30 pm" or "9pm" - today, else tomorrow. */
  function parseClock(s) {
    const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/)
      || s.match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;

    let hours = Number(m[1]);
    const mins = m[2] === undefined ? 0 : Number(m[2]);
    const meridiem = m[3];

    if (mins > 59) return null;
    if (meridiem) {
      if (hours < 1 || hours > 12) return null;
      if (meridiem === 'pm' && hours < 12) hours += 12;
      if (meridiem === 'am' && hours === 12) hours = 0;
    } else if (hours > 23) {
      return null;
    }

    const at = new Date();
    at.setHours(hours, mins, 0, 0);
    // A time that has already gone by today means tomorrow.
    if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 1);
    return at.getTime();
  }

  /** A duration like "20", "20 min", "1h30m", "1.5 hours", "90 seconds". */
  function parseDuration(s) {
    // Spaces carry no meaning here, and dropping them makes "1h 30m" and
    // "1h30m" the same input.
    const tight = s.replace(/\s+/g, '');
    const re = /(\d+(?:\.\d+)?)([a-z]*)/g;
    let total = 0;
    let consumed = 0;
    let hit = false;
    let m;

    while ((m = re.exec(tight)) !== null) {
      // A bare number means minutes, which is what people mean by "10".
      const secs = m[2] === '' ? 60 : UNITS[m[2]];
      if (secs === undefined) return null;
      total += Number(m[1]) * secs;
      consumed += m[0].length;
      hit = true;
    }

    // Every character had to be part of a number+unit pair, so "soonish" and
    // "next tuesday" are rejected rather than silently read as zero.
    if (!hit || consumed !== tight.length || total <= 0) return null;
    return Date.now() + total * 1000;
  }

  function parseWhen(raw) {
    const s = String(raw || '').trim().toLowerCase().replace(/^(in|at)\s+/, '');
    if (!s) return null;
    const clock = parseClock(s);
    return clock !== null ? clock : parseDuration(s);
  }

  // ------------------------------------------------------------- formatting

  function clockOf(ts) {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function relative(ts) {
    const ms = ts - Date.now();
    if (ms <= 0) return 'now';
    const mins = Math.round(ms / 60000);
    if (mins < 1) return 'in under a minute';
    if (mins < 60) return `in ${mins} min`;
    const hrs = Math.floor(mins / 60);
    const rest = mins % 60;
    return rest ? `in ${hrs}h ${rest}m` : `in ${hrs}h`;
  }

  // ------------------------------------------------------------------- form

  let parsed = null;

  function refresh() {
    parsed = parseWhen(whenInput.value);
    const hasWhen = whenInput.value.trim().length > 0;

    preview.classList.remove('ok', 'bad');
    if (!hasWhen) {
      preview.innerHTML = '&nbsp;';
    } else if (parsed) {
      preview.textContent = `Fires at ${clockOf(parsed)} — ${relative(parsed)}`;
      preview.classList.add('ok');
    } else {
      preview.textContent = 'Not sure what that time means.';
      preview.classList.add('bad');
    }

    addBtn.disabled = !parsed || !textInput.value.trim();
  }

  async function submit() {
    refresh();
    if (addBtn.disabled) return;
    await window.lymo.addReminder(textInput.value.trim(), parsed);
    window.lymo.petSay(window.LymoPhrases.context('reminderSet'), 'happy');
    textInput.value = '';
    whenInput.value = '';
    refresh();
    textInput.focus();
  }

  // ---------------------------------------------------------- active list

  function render(list) {
    active.innerHTML = '';
    if (!list || !list.length) return;

    const title = document.createElement('div');
    title.className = 'section-title';
    title.textContent = `Active (${list.length})`;
    active.appendChild(title);

    list.forEach((r) => {
      const row = document.createElement('div');
      row.className = 'entry';

      const main = document.createElement('div');
      main.className = 'main';

      const line = document.createElement('div');
      line.className = 'preview';
      line.textContent = r.text;
      main.appendChild(line);

      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = `${clockOf(r.at)} · ${relative(r.at)}`;
      main.appendChild(meta);

      row.appendChild(main);

      const kill = document.createElement('button');
      kill.className = 'kill';
      kill.title = 'Cancel';
      kill.textContent = '×';
      kill.addEventListener('click', () => window.lymo.cancelReminder(r.id));
      row.appendChild(kill);

      active.appendChild(row);
    });
  }

  // ------------------------------------------------------------------ wire

  [textInput, whenInput].forEach((input) => {
    input.addEventListener('input', refresh);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submit();
    });
  });

  document.querySelectorAll('.presets button').forEach((b) => {
    b.addEventListener('click', () => {
      whenInput.value = b.dataset.when;
      refresh();
      if (!textInput.value.trim()) textInput.focus();
    });
  });

  document.getElementById('add').addEventListener('click', submit);
  document.getElementById('close').addEventListener('click', () => window.lymo.closeWindow());

  window.lymo.onReminders(render);
  window.lymo.getReminders().then(render);

  // Keeps the "in 12 min" lines honest while the panel sits open.
  setInterval(() => {
    if (parsed) refresh();
    window.lymo.getReminders().then(render);
  }, 30000);

  refresh();
  textInput.focus();
}());
