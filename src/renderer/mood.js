/*
 * mood.js - happiness, energy and boredom.
 *
 * Three 0-100 stats that drift on their own and jump on interaction. They are
 * deliberately slow: the point is that the pet feels different an hour from
 * now, not that a stat bar visibly moves while you watch it.
 *
 * The stats do not drive the pet directly - they produce a `profile()` of
 * weights and multipliers that app.js consults when it picks the next thing to
 * do. That keeps the behaviour table in one place and the numbers in another.
 */
(function (global) {
  const clamp = (v) => (v < 0 ? 0 : (v > 100 ? 100 : v));

  // Per-second drift. Tuned so a neglected pet is thoroughly bored in about
  // fifteen minutes and a sleeping one is fully rested in about three.
  const RATE = {
    boredIdle: 0.11,        // climbing while nothing happens
    boredBusy: -0.9,        // doing something interesting
    boredAsleep: -0.05,

    energyMoving: -0.16,
    energyStill: -0.05,
    energySitting: 0.2,
    energyAsleep: 0.55,

    happyDecay: 0.02,       // pulled towards NEUTRAL at this rate
  };

  const NEUTRAL = 50;

  // What each interaction is worth.
  const REWARD = {
    click: 7,
    pet: 4,          // repeated clicks in quick succession
    catch: 5,
    notification: 4,
    game: 6,
    accessory: 5,
    holiday: 10,
    ignoredTooLong: -4,
  };

  const stats = { happiness: 60, energy: 80, boredom: 20 };

  // Animations that count as "doing something", for boredom purposes.
  const ENGAGING = ['jump', 'climb', 'climbDown', 'hang', 'catch', 'happy', 'drag', 'fall'];
  const RESTING = ['sit', 'sleep'];

  function get() {
    return { ...stats };
  }

  function set(next) {
    if (!next) return;
    ['happiness', 'energy', 'boredom'].forEach((k) => {
      if (typeof next[k] === 'number' && isFinite(next[k])) stats[k] = clamp(next[k]);
    });
  }

  /** Applies an interaction reward by name; unknown names are ignored. */
  function reward(kind) {
    const amount = REWARD[kind];
    if (amount === undefined) return;

    stats.happiness = clamp(stats.happiness + amount);
    if (amount > 0) {
      // Anything worth rewarding was, by definition, something happening.
      stats.boredom = clamp(stats.boredom - amount * 2.5);
    }
  }

  /**
   * The per-frame drift. `anim` is the current animation name and `dt` is in
   * seconds.
   */
  function update(dt, anim) {
    const asleep = anim === 'sleep';
    const resting = RESTING.indexOf(anim) !== -1;
    const engaging = ENGAGING.indexOf(anim) !== -1;
    const moving = engaging || anim === 'walk';

    if (asleep) stats.boredom = clamp(stats.boredom + RATE.boredAsleep * dt);
    else if (engaging) stats.boredom = clamp(stats.boredom + RATE.boredBusy * dt);
    else stats.boredom = clamp(stats.boredom + RATE.boredIdle * dt);

    if (asleep) stats.energy = clamp(stats.energy + RATE.energyAsleep * dt);
    else if (resting) stats.energy = clamp(stats.energy + RATE.energySitting * dt);
    else if (moving) stats.energy = clamp(stats.energy + RATE.energyMoving * dt);
    else stats.energy = clamp(stats.energy + RATE.energyStill * dt);

    // Happiness always leaks back towards neutral, from either direction.
    const towards = stats.happiness > NEUTRAL ? -1 : 1;
    if (Math.abs(stats.happiness - NEUTRAL) > 0.1) {
      stats.happiness = clamp(stats.happiness + towards * RATE.happyDecay * dt);
    }
  }

  /**
   * How the stats should colour the pet's behaviour right now.
   *
   *   speed        multiplier on walk/run speed
   *   weights      per-behaviour multipliers for the idle choice
   *   chatterBias  per-mood multipliers for phrase selection
   *   sleepFactor  scales the idle-before-sleep delay (tired pets nod off sooner)
   */
  function profile() {
    const { happiness, energy, boredom } = stats;

    const tired = energy < 30;
    const weary = energy < 55;
    const cheerful = happiness > 70;
    const glum = happiness < 30;
    const restless = boredom > 70;

    const weights = {
      walk: 1,
      idle: 1,
      yawn: 1,
      jump: 1,
      climb: 1,
    };

    // High happiness: bouncy and playful.
    if (cheerful) { weights.jump *= 2.2; weights.climb *= 1.4; weights.idle *= 0.6; }
    if (glum) { weights.jump *= 0.4; weights.idle *= 1.5; }

    // High boredom: pacing about, looking for something to do.
    if (restless) { weights.walk *= 1.8; weights.idle *= 1.4; weights.climb *= 1.3; }

    // Low energy: less bouncing, much more yawning.
    if (weary) { weights.jump *= 0.5; weights.climb *= 0.5; weights.yawn *= 2.2; }
    if (tired) { weights.jump *= 0.3; weights.climb *= 0.2; weights.yawn *= 2.5; weights.walk *= 0.6; }

    return {
      speed: 0.62 + 0.38 * (energy / 100),
      weights,
      chatterBias: {
        bored: restless ? 3 : 0.7,
        sleepy: tired ? 3.5 : (weary ? 1.6 : 0.5),
        playful: cheerful ? 2.5 : 0.8,
        encouraging: cheerful ? 1.4 : 1,
        curious: restless ? 1.4 : 1,
      },
      // A tired or very bored pet gives up on the day sooner.
      sleepFactor: tired ? 0.4 : (boredom > 85 ? 0.6 : 1),
    };
  }

  /** A one-word summary for the panel and the tray. */
  function label() {
    const { happiness, energy, boredom } = stats;
    if (energy < 25) return 'Exhausted';
    if (happiness > 75 && boredom < 40) return 'Delighted';
    if (boredom > 80) return 'Restless';
    if (happiness < 30) return 'Grumpy';
    if (energy < 45) return 'Tired';
    if (boredom > 60) return 'Bored';
    if (happiness > 60) return 'Happy';
    return 'Content';
  }

  global.LymoMood = { get, set, reward, update, profile, label, REWARD };
}(window));
