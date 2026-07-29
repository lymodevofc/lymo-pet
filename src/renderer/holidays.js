/*
 * holidays.js - themed days.
 *
 * On a matching date the pet puts on themed accessories (which win over
 * whatever is equipped, for that day only) and mixes themed lines into its
 * chatter.
 *
 * Adding a day means adding one entry to THEMES. `match(date, cfg)` gets the
 * local date and the settings object, so a theme can be fixed to a calendar
 * date, span a range, or read a date the user configured - which is all the
 * birthday entry is.
 */
(function (global) {
  /** Convenience: true when `date` falls on month/day (1-based month). */
  const on = (date, month, day) => date.getMonth() + 1 === month && date.getDate() === day;

  /** True when date is within [m1/d1 .. m2/d2] inclusive, same year. */
  function between(date, m1, d1, m2, d2) {
    const key = (date.getMonth() + 1) * 100 + date.getDate();
    return key >= m1 * 100 + d1 && key <= m2 * 100 + d2;
  }

  const THEMES = [
    {
      id: 'newyear',
      label: 'New Year',
      match: (d) => on(d, 1, 1) || on(d, 12, 31),
      accessories: { hat: 'party' },
      greeting: 'Happy New Year!',
      lines: [
        'Happy New Year!',
        'New year, new me. Same hat.',
        'Did you make any resolutions?',
        "Here's to the next one!",
        'I stayed up. Mostly.',
      ],
    },
    {
      id: 'halloween',
      label: 'Halloween',
      // The last few days of October, so the hat is not a one-day surprise.
      match: (d) => between(d, 10, 29, 10, 31),
      accessories: { hat: 'witch' },
      greeting: 'Trick or treat!',
      lines: [
        'Trick or treat!',
        'Boo!',
        'Spooky season.',
        'I am a very scary lemon.',
        'Got any candy?',
      ],
    },
    {
      id: 'christmas',
      label: 'Christmas',
      match: (d) => between(d, 12, 20, 12, 26),
      accessories: { hat: 'santa' },
      greeting: 'Merry Christmas!',
      lines: [
        'Merry Christmas!',
        'Ho ho ho!',
        'Have you been good this year?',
        'Something smells like cinnamon.',
        'Happy holidays!',
      ],
    },
    {
      id: 'birthday',
      label: 'Birthday',
      // cfg.birthday is "MM-DD", or empty to switch this theme off.
      match: (d, cfg) => {
        const raw = cfg && cfg.birthday;
        if (!raw) return false;
        const m = /^(\d{1,2})-(\d{1,2})$/.exec(String(raw).trim());
        if (!m) return false;
        return on(d, Number(m[1]), Number(m[2]));
      },
      accessories: { hat: 'party' },
      greeting: 'Happy birthday!',
      lines: [
        'Happy birthday!',
        'It is your day!',
        'I got you a hat. I am wearing it.',
        'Make a wish!',
        'Cake time?',
      ],
    },
  ];

  /**
   * The theme for a given day, or null. The birthday wins over a calendar
   * holiday that lands on the same date - it is the more personal of the two.
   */
  function active(cfg, date) {
    const d = date || new Date();
    const hits = THEMES.filter((t) => {
      try {
        return t.match(d, cfg || {});
      } catch {
        return false;
      }
    });
    if (!hits.length) return null;
    return hits.find((t) => t.id === 'birthday') || hits[0];
  }

  /** A YYYY-MM-DD stamp, used to notice the date rolling over. */
  function dayKey(date) {
    const d = date || new Date();
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  }

  global.LymoHolidays = { active, dayKey, THEMES };
}(window));
