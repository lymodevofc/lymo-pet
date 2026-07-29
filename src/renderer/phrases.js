/*
 * phrases.js - everything the pet says.
 *
 * Grouped by mood. Idle chatter picks a mood by weight, and the mood system
 * biases those weights, so a bored pet actually complains about being bored
 * and a tired one talks about naps. The contextual sets are chosen by whatever
 * just happened instead.
 *
 * "{name}" in a line is replaced with whatever the user called their pet, which
 * is how it can refer to itself in the third person without a second copy of
 * every line.
 */
(function (global) {
  const LINES = {
    bored: [
      "I'm bored...",
      'Nothing to do down here.',
      '*taps foot*',
      'Is it break time yet?',
      'So... this is the desktop.',
      'I have counted all the pixels.',
      'Entertain me?',
      '{name} is bored...',
      '{name} needs a hobby.',
    ],
    curious: [
      'Are you still working?',
      'Whatcha doing?',
      'What does this button do?',
      'Ooh, what is that?',
      'Is that code or poetry?',
      'How long have you been at this?',
      'Any snacks up there?',
      'What is behind that window?',
    ],
    encouraging: [
      'You got this!',
      'Almost there!',
      'That looks great.',
      "Don't forget to save.",
      'Small steps count.',
      'Ship it!',
      'Take a sip of water.',
      'Proud of you.',
      '{name} believes in you.',
    ],
    playful: [
      'Hey there!',
      'Boop!',
      'Catch me if you can!',
      'I climbed the whole screen once.',
      'Wanna play a game?',
      '*does a little dance*',
      'Psst. Down here.',
      '{name} wants to play!',
      'Bet I can sit on that window.',
    ],
    sleepy: [
      '*yawn*',
      'Five more minutes...',
      'Is it late already?',
      'My eyes are heavy.',
      'Nap time soon?',
      'Zzz... huh? I am awake!',
      '{name} is running low...',
    ],
  };

  // Contextual lines - fired by an event rather than by the idle timer.
  const CONTEXT = {
    clipboard: [
      'Got it!',
      'Caught one!',
      'I will hold that for you.',
      'Ooh, shiny.',
      'Safe with me.',
    ],
    notification: [
      'You have mail!',
      'Something came in!',
      'Message for you!',
      'Ooh, a notification.',
      'Click me to read it.',
    ],
    wake: [
      'Oh! Hi.',
      'I am up, I am up.',
      'That was a good nap.',
      '*stretches*',
      'What did I miss?',
    ],
    drag: [
      'Wheee!',
      'Put me down!',
      'Flying!',
      'Careful, careful!',
      'Where are we going?',
    ],
    pet: [
      '*happy wiggle*',
      'That is the spot.',
      'Hehe!',
      'More please.',
      '{name} is pleased.',
    ],
    water: [
      'Water break! Go drink something.',
      'Hydrate! Right now.',
      'When did you last have water?',
      'Glass of water? For me?',
      '{name} says: drink up!',
    ],
    posture: [
      "You've been at it a while - stretch!",
      'Look away from the screen for 20 seconds.',
      'Sit up straight! And blink.',
      'Time to stand up and move.',
      'Give your eyes a rest.',
    ],
    workStart: [
      'Focus time. I will be quiet.',
      'Let us get to work.',
      'Timer running. You got this.',
    ],
    workEnd: [
      'Break time!',
      'Time to stretch!',
      'Session done - go get water.',
      'Well done! Rest a bit.',
    ],
    breakEnd: [
      'Break is over!',
      'Back to it?',
      'Refreshed? Let us go.',
    ],
    reminderSet: [
      'Noted!',
      'I will remember that.',
      'Consider it done.',
    ],
    gameWin: [
      'I win! Ha!',
      'Too easy.',
      'Beginner luck... mine.',
    ],
    gameLose: [
      'You win!',
      'No fair!',
      'Rematch. Now.',
    ],
    gameDraw: [
      'Great minds.',
      'A tie!',
      'Again?',
    ],
    landed: [
      'I am on top of the world!',
      'Nice view from up here.',
      'Do not close this window.',
      'Made it!',
    ],
  };

  // Idle mood weights - the pet is more often bored and curious than anything
  // else, which is what makes it feel like a pet and not a fortune cookie.
  // The mood system nudges these; see bias() below.
  const BASE_WEIGHTS = {
    bored: 3,
    curious: 3,
    playful: 2,
    encouraging: 2,
    sleepy: 1,
  };

  const MOODS = Object.keys(BASE_WEIGHTS);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];

  let petName = 'Lymo';
  function setName(name) {
    petName = String(name || '').trim() || 'Lymo';
  }

  const fill = (line) => line.replace(/\{name\}/g, petName);

  // Avoids repeating a line the pet has just used.
  let recent = [];
  function fresh(list) {
    for (let i = 0; i < 6; i++) {
      const line = pick(list);
      if (recent.indexOf(line) === -1) {
        recent.push(line);
        if (recent.length > 5) recent.shift();
        return fill(line);
      }
    }
    return fill(pick(list));
  }

  /**
   * A random idle line, plus the mood it came from (which drives the pose).
   * `bias` is an optional per-mood multiplier, e.g. { bored: 3, sleepy: 2 }.
   */
  function idle(bias) {
    const weights = MOODS.map((m) => {
      const factor = bias && bias[m] !== undefined ? bias[m] : 1;
      return [m, Math.max(0, BASE_WEIGHTS[m] * factor)];
    });

    const total = weights.reduce((sum, [, w]) => sum + w, 0);
    if (total <= 0) return { text: fresh(LINES.curious), mood: 'curious' };

    let roll = Math.random() * total;
    let mood = weights[0][0];
    for (let i = 0; i < weights.length; i++) {
      roll -= weights[i][1];
      if (roll <= 0) { mood = weights[i][0]; break; }
    }
    return { text: fresh(LINES[mood]), mood };
  }

  /** A line for a specific event, or null if that event has nothing to say. */
  function context(key) {
    return CONTEXT[key] ? fresh(CONTEXT[key]) : null;
  }

  /** Runs a one-off line (e.g. a holiday's) through the same name filling. */
  function format(line) {
    return line ? fill(line) : null;
  }

  global.LymoPhrases = { idle, context, format, setName, MOODS };
}(window));
