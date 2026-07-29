/*
 * app.js - behaviour, physics and the render loop.
 *
 * Coordinates are window-relative CSS pixels. `pet.x` is the horizontal centre
 * of the sprite and `pet.y` is the baseline its feet stand on.
 */
(function () {
  // The active character. Everything below reads its metrics through `S`, so
  // switching characters is just reassigning this.
  let S = window.LymoCharacters.get('lemon');
  const el = document.getElementById('pet');
  const cv = document.getElementById('canvas');
  const bubble = document.getElementById('bubble');
  const speech = document.getElementById('speech');
  const speechText = document.getElementById('speech-text');
  const progress = document.getElementById('progress');
  const pgMode = document.getElementById('pg-mode');
  const pgTime = document.getElementById('pg-time');
  const pgFill = document.getElementById('pg-fill');
  const shadowEl = document.getElementById('shadow');
  const shadowCv = document.getElementById('shadow-canvas');
  const shadowCtx = shadowCv.getContext('2d');
  const ctx = cv.getContext('2d');
  cv.width = S.GRID;
  cv.height = S.GRID;

  const GRAVITY = 900;       // px/s^2
  const WALK_SPEED = 34;     // px/s at speed = 1
  const RUN_SPEED = 105;
  const CLIMB_SPEED = 34;
  const EDGE_MARGIN = 2;
  const TOP_MARGIN = 40;     // how close to the top of the screen it may climb

  const SPEECH_MS = 4000;    // how long an idle bubble stays up
  const DRAG_TALK_COOLDOWN = 8;  // seconds between "wheee!"s

  // Traces behaviour transitions to the console and to
  // %APPDATA%/LymoPet/lymopet-debug.log (tray menu -> Open debug log).
  const DEBUG = true;

  function dbg(msg) {
    if (!DEBUG) return;
    const line = `[${now.toFixed(1)}s] ${msg}`;
    console.log('[LymoPet]', line);
    if (window.lymo.debug) window.lymo.debug(line);
  }

  let cfg = {
    character: 'lemon',
    scale: 2,
    speed: 1,
    sleepAfterMinutes: 2,
    clipboardEnabled: true,
    climbEnabled: true,
    jumpEnabled: true,
    speechEnabled: true,
    speechEveryMinutes: 3,
    shadowEnabled: true,
    petName: 'Lymo',
    birthday: '',
    accessories: { hat: 'none', glasses: 'none', item: 'none' },
  };

  let geo = {
    width: window.innerWidth,
    height: window.innerHeight,
    ground: window.innerHeight,
  };

  const pet = {
    x: 160,
    y: 0,
    vx: 0,
    vy: 0,
    dir: 1,
    holding: null,      // 'text' | 'image' | 'notification'
    item: null,         // last clipboard payload or notification
    blink: false,
    // Id of the application window it is standing on, or null for the floor.
    platformId: null,
    platformX: 0,       // that window's last known left edge, to ride it sideways
  };

  /*
   * Top edges of real application windows, newest snapshot from the main
   * process. Empty (or unsupported) just means the floor is the only surface,
   * which is exactly how the pet behaved before this existed.
   */
  let platforms = [];
  let windowsSupported = true;

  let st = { name: 'idle', t0: 0, dur: 1.5, data: {} };
  let now = 0;                 // seconds since load
  let lastInteraction = 0;     // seconds - drives the sleep timer
  let pendingItem = null;      // clipboard payload waiting to be caught

  // Timer/reminder state mirrored from the main process.
  let pomo = { active: false };
  let reminders = [];
  /** Text of a reminder that has fired and is waiting for the pet to arrive. */
  let pendingReminderText = null;

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];

  /** Half the pet's body width, so it can hug a screen edge when climbing. */
  function halfWidth() { return S.BODY_HALF * cfg.scale; }

  // ------------------------------------------------------- surfaces

  /*
   * The pet stands on a "surface", which is either the floor or the top edge
   * of an application window. Everything that used to read `geo.ground`
   * directly now goes through here, so a window is a first-class piece of
   * ground rather than a special case bolted on.
   */

  function platformById(id) {
    if (!id) return null;
    for (let i = 0; i < platforms.length; i++) if (platforms[i].id === id) return platforms[i];
    return null;
  }

  /** The y of whatever the pet is currently standing on. */
  function surfaceY() {
    const p = platformById(pet.platformId);
    return p ? p.y : geo.ground;
  }

  /** Horizontal limits of the current surface, in pet-centre coordinates. */
  function minX() {
    const p = platformById(pet.platformId);
    if (p) return Math.max(EDGE_MARGIN + halfWidth(), p.x + 2);
    return EDGE_MARGIN + halfWidth();
  }

  function maxX() {
    const p = platformById(pet.platformId);
    if (p) return Math.min(geo.width - EDGE_MARGIN - halfWidth(), p.x + p.w - 2);
    return geo.width - EDGE_MARGIN - halfWidth();
  }

  /**
   * The first surface a fall from (x, y) would meet. Used for the shadow and
   * for settling the pet after it has been dropped.
   */
  function landingBelow(x, y) {
    let best = { y: geo.ground, id: null };
    for (let i = 0; i < platforms.length; i++) {
      const p = platforms[i];
      if (p.y < y - 0.5) continue;                 // above us: not a landing
      if (x < p.x || x > p.x + p.w) continue;
      if (p.y < best.y) best = { y: p.y, id: p.id };
    }
    return best;
  }

  /**
   * A surface crossed while moving downward from prevY to newY. This is what
   * makes jumping (or being thrown) onto a window work without any pathing:
   * whatever the pet passes through on the way down is what it lands on.
   */
  function landingCross(prevY, newY, x) {
    if (newY <= prevY) return null;
    let best = null;
    for (let i = 0; i < platforms.length; i++) {
      const p = platforms[i];
      if (p.y < prevY - 0.5 || p.y > newY) continue;
      // Needs to actually be over the edge, not clipping its corner.
      if (x < p.x + 3 || x > p.x + p.w - 3) continue;
      if (!best || p.y < best.y) best = p;
    }
    return best;
  }

  function standOn(platform) {
    const wasOnFloor = !pet.platformId;
    pet.platformId = platform ? platform.id : null;
    pet.platformX = platform ? platform.x : 0;
    pet.y = platform ? platform.y : geo.ground;
    if (platform && wasOnFloor) {
      dbg(`landed on window "${platform.title}" at y=${platform.y | 0}`);
      if (Math.random() < 0.5) say(window.LymoPhrases.context('landed'));
    }
  }

  /** Loses the current footing and starts falling. */
  function dropOff(reason) {
    if (!pet.platformId) return;
    dbg(`dropped off window: ${reason}`);
    pet.platformId = null;
    pet.vy = 0;
    pet.vx = 0;
    setState('fall', 0);
  }

  /**
   * Keeps the pet honest about the window under its feet: windows close, get
   * minimised, and get dragged around while it is standing on them.
   */
  function checkFooting() {
    if (!pet.platformId) return;
    const p = platformById(pet.platformId);
    if (!p) { dropOff('window gone'); return; }

    // Ride the window sideways when it is dragged.
    const shift = p.x - pet.platformX;
    if (shift) {
      pet.x += shift;
      pet.platformX = p.x;
    }
    if (pet.x < p.x - 6 || pet.x > p.x + p.w + 6) { dropOff('window moved out from under it'); return; }

    const airborne = ['jump', 'fall', 'drag', 'climb', 'climbDown', 'hang'];
    if (airborne.indexOf(st.name) === -1) pet.y = p.y;
  }

  /** True while a work session is counting down: the pet stays put and quiet. */
  function focusMode() {
    return pomo.active && pomo.mode === 'work' && !pomo.paused;
  }

  // ------------------------------------------------------------- states

  function setState(name, dur, data) {
    st = { name, t0: now, dur: dur || 0.8, data: data || {} };
  }

  function phase() {
    return st.dur > 0 ? clamp((now - st.t0) / st.dur, 0, 1) : 0;
  }

  function weightedPick(table) {
    const keys = Object.keys(table);
    let total = 0;
    keys.forEach((k) => { total += Math.max(0, table[k]); });
    if (total <= 0) return 'idle';

    let roll = Math.random() * total;
    for (let i = 0; i < keys.length; i++) {
      roll -= Math.max(0, table[keys[i]]);
      if (roll <= 0) return keys[i];
    }
    return 'idle';
  }

  /** Picks the next idle behaviour. Called whenever an action finishes. */
  function chooseNext() {
    if (pendingItem) { startCatch(); return; }

    // While the menu is open the pet waits where it is - wandering off from
    // under its own menu looks broken.
    if (window.LymoMenu.isOpen()) { setState('idle', 30); return; }

    // A work session means sitting still and letting the human concentrate.
    if (focusMode()) {
      setState(Math.random() < 0.12 ? 'yawn' : 'sit', rand(3, 7));
      return;
    }

    // A tired or thoroughly bored pet turns in earlier than a fresh one.
    const idleFor = now - lastInteraction;
    if (idleFor > cfg.sleepAfterMinutes * 60 * moodProfile.sleepFactor) { startSleep(); return; }

    const onWindow = !!pet.platformId;
    const hop = findHop();

    // Base rates, then the mood multipliers on top: this is the one place the
    // stats actually reach the behaviour.
    const base = {
      walk: 3,
      idle: 2,
      yawn: 1,
      jump: cfg.jumpEnabled ? 1.2 : 0,
      // Climbing a screen edge only makes sense from the floor.
      climb: (cfg.climbEnabled && !onWindow) ? 1 : 0,
      hopUp: hop ? 1.6 : 0,
      hopOff: onWindow ? 0.5 : 0,
    };

    const table = {};
    Object.keys(base).forEach((k) => {
      const factor = moodProfile.weights[k] === undefined ? 1 : moodProfile.weights[k];
      table[k] = base[k] * factor;
    });

    const choice = weightedPick(table);
    dbg(`behaviour: ${choice}`);

    switch (choice) {
      case 'walk': {
        const target = clamp(pet.x + rand(-260, 260) * (Math.random() < 0.5 ? 1 : -1),
          minX(), maxX());
        walkTo(target, 1, null);
        break;
      }
      case 'jump':
        startJump();
        break;
      case 'yawn':
        setState('yawn', rand(1.5, 2.2));
        break;
      case 'climb':
        walkTo(Math.random() < 0.5 ? minX() : maxX(), 1, 'climb');
        break;
      case 'hopUp':
        startHopUp(hop);
        break;
      case 'hopOff':
        startHopOff();
        break;
      default:
        setState('idle', rand(0.8, 2.4));
    }
  }

  // --------------------------------------------------- hopping on windows

  const MAX_HOP = 72;   // px of rise a jump can clear, with margin

  /** A window edge within jumping reach that the pet is not already on. */
  function findHop() {
    if (!platforms.length) return null;
    const surface = surfaceY();
    const candidates = [];

    for (let i = 0; i < platforms.length; i++) {
      const p = platforms[i];
      const rise = surface - p.y;
      if (rise < 14 || rise > MAX_HOP) continue;
      if (p.w < 90) continue;

      // It has to be able to stand under the edge and still be on screen.
      const lo = Math.max(EDGE_MARGIN + halfWidth(), p.x + 6);
      const hi = Math.min(geo.width - EDGE_MARGIN - halfWidth(), p.x + p.w - 6);
      if (hi <= lo) continue;
      if (Math.abs((lo + hi) / 2 - pet.x) > 420) continue;   // not across the desk

      candidates.push({ p, lo, hi });
    }
    return candidates.length ? pick(candidates) : null;
  }

  function launchHop(p) {
    const rise = Math.max(12, surfaceY() - p.y);
    // Exactly enough to clear the edge, plus a little headroom.
    pet.vy = -Math.sqrt(2 * GRAVITY * (rise + 18));
    pet.vx = 0;
    dbg(`hopping onto "${p.title}" (rise ${rise | 0}px)`);
    setState('jump', 1.4);
  }

  function startHopUp(target) {
    if (!target) { setState('idle', rand(0.5, 1.2)); return; }
    const spot = clamp(pet.x, target.lo, target.hi);
    if (Math.abs(spot - pet.x) < 6) {
      launchHop(target.p);
    } else {
      walkTo(spot, 1, 'hopUp');
      st.data.plat = target.p;
    }
  }

  /** Steps off the edge of a window and drops back to whatever is below. */
  function startHopOff() {
    dbg('stepping off a window');
    pet.vy = -180;
    pet.vx = pet.dir * 60 * cfg.speed;
    setState('jump', 1.2);
  }

  /** Runs whatever a walk was headed towards once it arrives. */
  function beginThen(then, data) {
    if (then === 'climb') startClimb();
    else if (then === 'catch') setState('catch', 0.8, { item: (data && data.item) || pet.item });
    else if (then === 'alert') startAlert();
    else if (then === 'hopUp') {
      // The window may have moved or closed during the walk over to it.
      const p = data && data.plat ? platformById(data.plat.id) : null;
      if (p) launchHop(p); else setState('idle', rand(0.5, 1.2));
    } else setState('idle', rand(0.6, 2.0));
  }

  function walkTo(target, speedMul, then) {
    if (Math.abs(target - pet.x) < 4) {
      // Already standing where we were headed - run the follow-up straight away
      // rather than dropping it on the floor.
      if (then) beginThen(then, { item: pet.item });
      else setState('idle', rand(0.5, 1.2));
      return;
    }
    pet.dir = target > pet.x ? 1 : -1;
    setState('walk', 0.5, { target, speedMul: speedMul || 1, then: then || null });
  }

  function startClimb() {
    pet.dir = pet.x < geo.width / 2 ? -1 : 1;    // face the wall
    const top = clamp(rand(geo.ground * 0.2, geo.ground * 0.55), TOP_MARGIN, geo.ground - 60);
    dbg(`CLIMB ENTER: wall=${pet.dir < 0 ? 'left' : 'right'} x=${pet.x | 0} `
      + `y=${pet.y | 0} -> top=${top | 0} (ground=${geo.ground | 0})`);
    setState('climb', 0.6, { top });
  }

  function startJump() {
    pet.vy = -rand(260, 330);
    pet.vx = pet.dir * rand(30, 70) * cfg.speed;
    setState('jump', 0.9);
  }

  function startSleep() {
    setState('sit', 0.6, { then: 'sleep' });
  }

  // ------------------------------------------------- what it carries

  /*
   * Which little icon the pet holds after a catch. Text gets a document and an
   * image gets a photo, but matching a keyword in the content is more fun than
   * either, and a small chance of something unrelated keeps it from feeling
   * mechanical.
   */
  const CARRY_FUN = ['heart', 'star', 'gift', 'note', 'coffee', 'book'];
  const CARRY_KEYWORDS = [
    [/coffee|espresso|\btea\b|brew|break/i, 'coffee'],
    [/music|song|album|track|playlist|spotify/i, 'note'],
    [/gift|present|birthday|reward|congrat/i, 'gift'],
    [/love|heart|thank you|thanks|\bxoxo\b/i, 'heart'],
    [/star|favourite|favorite|award|winner|shipped/i, 'star'],
    [/book|chapter|article|\bread\b|docs?\b/i, 'book'],
  ];

  function matchKeyword(text) {
    if (!text) return null;
    for (let i = 0; i < CARRY_KEYWORDS.length; i++) {
      if (CARRY_KEYWORDS[i][0].test(text)) return CARRY_KEYWORDS[i][1];
    }
    return null;
  }

  function carryIconFor(item) {
    if (!item) return 'doc';

    if (item.type === 'notification') {
      return matchKeyword(`${item.title || ''} ${item.body || ''}`) || 'envelope';
    }
    if (item.type === 'image') return 'photo';

    return matchKeyword(item.preview)
      || (Math.random() < 0.18 ? pick(CARRY_FUN) : 'doc');
  }

  function startCatch() {
    const item = pendingItem;
    pendingItem = null;
    // Run somewhere clearly visible before doing the catch animation.
    const spot = clamp(geo.width * rand(0.25, 0.75), minX(), maxX());
    pet.item = item;
    if (Math.abs(spot - pet.x) < 60) {
      setState('catch', 0.8, { item });
    } else {
      walkTo(spot, 3, 'catch');
      st.data.item = item;
    }
  }

  /**
   * The celebration used when a timer ends: a hop, then a long excited bounce.
   * `then: 'happy'` is picked up by the landing branch of the jump handler.
   */
  function celebrate(dur) {
    hideBubble();
    pet.vy = -rand(300, 360);
    pet.vx = 0;
    setState('jump', 0.9, { then: 'happy', dur: dur || 1.8 });
  }

  /**
   * Arrival at centre screen for a reminder: hop, then wave about, and raise
   * the sticky bubble. Raising it here rather than when the reminder fires is
   * what syncs the words to the hop instead of to the run across the screen.
   */
  function startAlert() {
    pet.vy = -340;
    pet.vx = 0;
    setState('jump', 0.85, { then: 'happy', dur: 3.2 });
    if (pendingReminderText) {
      say(`⏰ ${pendingReminderText}`, { sticky: true });
      pendingReminderText = null;
    }
  }

  /** Climbing can also end because the user or the clipboard interrupted it. */
  function noteClimbInterrupt(reason) {
    if (st.name === 'climb' || st.name === 'climbDown' || st.name === 'hang') {
      dbg(`CLIMB EXIT: interrupted by ${reason} at y=${pet.y | 0}`);
    }
  }

  function wake(reason) {
    const wasAsleep = st.name === 'sleep' || st.name === 'sit';
    lastInteraction = now;
    hideBubble();
    if (wasAsleep) {
      setState('happy', reason === 'click' ? 1.0 : 0.7);
      if (reason !== 'clipboard') say(window.LymoPhrases.context('wake'));
    }
  }

  // ------------------------------------------------------------- update

  function update(dt) {
    // Energy shows up here: a tired pet moves noticeably slower.
    const speed = cfg.speed * moodProfile.speed;

    switch (st.name) {
      case 'walk': {
        const sp = (st.data.speedMul >= 2 ? RUN_SPEED : WALK_SPEED) * speed;
        pet.x = clamp(pet.x + pet.dir * sp * dt, minX(), maxX());
        const reached = pet.dir > 0
          ? pet.x >= st.data.target - 0.5
          : pet.x <= st.data.target + 0.5;
        // Only counts as arriving at an edge if we are walking into it - the
        // undirected test fired immediately when starting a walk away from a
        // wall, which teleported the pet to its target and cancelled the walk.
        const atWall = (pet.dir < 0 && pet.x <= minX() + 0.5)
          || (pet.dir > 0 && pet.x >= maxX() - 0.5);
        if (reached || atWall) {
          if (!atWall) pet.x = clamp(st.data.target, minX(), maxX());
          beginThen(st.data.then, st.data);
        } else if (cfg.jumpEnabled && Math.random() < dt * 0.25) {
          // The occasional hop mid-stroll. It has to carry the follow-up along,
          // otherwise a hop on the way to a wall quietly cancels the climb.
          pet.vy = -rand(200, 280);
          pet.vx = pet.dir * WALK_SPEED * speed;
          setState('jump', 0.8, {
            then: 'walk',
            target: st.data.target,
            after: st.data.then,
            speedMul: st.data.speedMul,
            item: st.data.item,
          });
        }
        break;
      }

      case 'jump':
      case 'fall': {
        const prevY = pet.y;
        pet.vy += GRAVITY * dt;
        pet.y += pet.vy * dt;
        // Airborne, so the screen is the only limit - the platform it left
        // must not fence it in mid-flight.
        pet.x = clamp(pet.x + pet.vx * dt,
          EDGE_MARGIN + halfWidth(), geo.width - EDGE_MARGIN - halfWidth());

        // A window edge crossed on the way down is caught before the floor.
        const hit = landingCross(prevY, pet.y, pet.x);
        if (hit || pet.y >= geo.ground) {
          pet.vy = 0;
          pet.vx = 0;
          standOn(hit || null);
          if (st.data.then === 'walk') {
            walkTo(st.data.target, st.data.speedMul || 1, st.data.after || null);
          } else if (st.data.then === 'happy') {
            setState('happy', st.data.dur || 1.4);
          } else {
            setState('idle', rand(0.3, 0.9));
          }
        }
        break;
      }

      case 'climb': {
        pet.y -= CLIMB_SPEED * speed * dt;
        if (pet.y <= st.data.top || pet.y <= TOP_MARGIN) {
          pet.y = Math.max(pet.y, TOP_MARGIN);
          const secs = rand(2.5, 6);
          dbg(`CLIMB: reached top y=${pet.y | 0}, hanging ${secs.toFixed(1)}s`);
          setState('hang', secs);
        }
        break;
      }

      case 'climbDown':
        pet.y += CLIMB_SPEED * 1.4 * speed * dt;
        if (pet.y >= geo.ground) {
          pet.y = geo.ground;
          dbg(`CLIMB EXIT: climbed back down at x=${pet.x | 0}`);
          setState('idle', rand(0.4, 1.2));
        }
        break;

      case 'hopUp':
        // Purely a launcher: the jump handler takes over on the next tick.
        break;

      case 'hang':
        if (phase() >= 1) {
          if (Math.random() < 0.5) {
            dbg(`CLIMB: hang over at y=${pet.y | 0}, climbing back down`);
            setState('climbDown', 0.6);
          } else {
            dbg(`CLIMB EXIT: letting go at y=${pet.y | 0}, falling`);
            pet.vy = 0;
            pet.vx = -pet.dir * 20;   // shove away from the wall, not into it
            setState('fall', 0);
          }
        }
        break;

      case 'catch':
        if (phase() >= 1) {
          const caught = st.data.item;
          pet.holding = caught ? carryIconFor(caught) : pet.holding;
          lastInteraction = now;
          setState('happy', 0.9);
          const isNote = caught && caught.type === 'notification';
          window.LymoMood.reward(isNote ? 'notification' : 'catch');
          say(window.LymoPhrases.context(isNote ? 'notification' : 'clipboard'));
        }
        break;

      case 'sit':
        if (phase() >= 1) {
          if (st.data.then === 'sleep') setState('sleep', 0);
          else chooseNext();
        }
        break;

      case 'sleep':
        // Stays until woken by a click or by the clipboard.
        if (pendingItem) { wake('clipboard'); }
        break;

      case 'drag':
        break;

      default: // idle, yawn, happy
        if (phase() >= 1) chooseNext();
    }

    // Anything not attached to a wall or airborne settles onto its surface.
    const airborne = ['climb', 'climbDown', 'hang', 'drag', 'jump', 'fall'];
    if (airborne.indexOf(st.name) === -1) {
      checkFooting();
      const surface = surfaceY();
      if (pet.y !== surface) {
        if (pet.y < surface - 1) {
          pet.vy = 0;
          setState('fall', 0);
        } else {
          pet.y = surface;
        }
      }
    }
  }

  // ------------------------------------------------------------- blinking

  let nextBlink = 2;
  function updateBlink() {
    if (now >= nextBlink) {
      pet.blink = true;
      if (now >= nextBlink + 0.12) {
        pet.blink = false;
        nextBlink = now + rand(2.5, 6);
      }
    }
  }

  // ------------------------------------------------------------- rendering

  let lastSig = '';
  let lastTransform = '';
  let lastBoxSent = 0;
  let lastBox = null;

  function spriteState() {
    // Gaits loop off elapsed time; one-shot animations use their own progress.
    // (climb used phase(), which clamps at 1, so the limbs froze after 0.6 s.)
    const looping = st.name === 'walk' ? (st.data.speedMul >= 2 ? 4 : 2)
      : (st.name === 'climb' || st.name === 'climbDown' ? 1.6 : 0);
    return {
      anim: st.name === 'climbDown' ? 'climb' : st.name,
      phase: looping ? ((now - st.t0) * looping) % 1 : phase(),
      dir: pet.dir,
      holding: pet.holding,
      blink: pet.blink,
      acc: accNow,
      t: now,
    };
  }

  // ------------------------------------------------------------- shadow

  /*
   * The shadow lives on the surface, not on the sprite, so it gets its own
   * canvas: when the pet is 300px up a screen edge, its shadow is still down
   * on the floor. It shrinks and fades with height, which is most of what
   * sells the height in the first place.
   */
  const SHADOW_ROWS = 8;        // grid pixels tall
  const SHADOW_FADE = 260;      // px of height at which it has all but gone

  let lastShadowSig = '';

  function renderShadow() {
    if (!cfg.shadowEnabled) {
      if (shadowEl.style.display !== 'none') shadowEl.style.display = 'none';
      return;
    }
    if (shadowEl.style.display === 'none') shadowEl.style.display = 'block';

    const under = landingBelow(pet.x, pet.y);
    const height = Math.max(0, under.y - pet.y);
    const t = clamp(height / SHADOW_FADE, 0, 1);

    // Radii in grid pixels, so the blob stays as chunky as the sprite.
    const rx = (S.BODY_HALF - 2) * (1 - 0.55 * t);
    const ry = 2.6 * (1 - 0.5 * t);
    const alpha = 0.42 * (1 - 0.88 * t);

    const cssW = S.GRID * cfg.scale;
    const cssH = SHADOW_ROWS * cfg.scale;
    if (shadowCv.width !== S.GRID) {
      shadowCv.width = S.GRID;
      shadowCv.height = SHADOW_ROWS;
    }
    if (shadowEl.style.width !== cssW + 'px') {
      shadowEl.style.width = cssW + 'px';
      shadowEl.style.height = cssH + 'px';
    }

    shadowEl.style.transform = `translate3d(${Math.round(pet.x - cssW / 2)}px, `
      + `${Math.round(under.y - cssH / 2)}px, 0)`;

    // Only repaint when the blob visibly changes, not every frame.
    const sig = `${Math.round(rx * 2)}|${Math.round(ry * 4)}|${Math.round(alpha * 40)}`;
    if (sig !== lastShadowSig) {
      lastShadowSig = sig;
      window.LymoDraw.shadow(shadowCtx, rx, ry, alpha);
    }
  }

  /** Top of the sprite in window coordinates - everything floats above this. */
  function petTop() {
    return pet.y - S.FEET * cfg.scale;
  }

  function render() {
    const size = S.GRID * cfg.scale;
    if (el.style.width !== size + 'px') {
      el.style.width = size + 'px';
      el.style.height = size + 'px';
    }

    const left = Math.round(pet.x - (S.CX * cfg.scale));
    const top = Math.round(pet.y - (S.FEET * cfg.scale));
    const transform = `translate3d(${left}px, ${top}px, 0)`;
    if (transform !== lastTransform) {
      el.style.transform = transform;
      lastTransform = transform;
    }

    const s = spriteState();
    // Redraw only when the visible frame actually changes.
    const acc = s.acc || {};
    const sig = [
      s.anim, s.dir, s.holding, s.blink,
      Math.round(s.phase * 12),
      (s.anim === 'sleep' || s.anim === 'idle') ? Math.round(now * 6) : 0,
      acc.hat, acc.glasses, acc.item,
    ].join('|');
    if (sig !== lastSig) {
      lastSig = sig;
      S.draw(ctx, s);
    }

    // Publish the hit box so the main process knows when to stop click-through.
    if (now - lastBoxSent > 0.08) {
      lastBoxSent = now;
      let box = {
        x: left + S.HIT.x * cfg.scale,
        y: top + S.HIT.y * cfg.scale,
        w: S.HIT.w * cfg.scale,
        h: S.HIT.h * cfg.scale,
      };
      // A reminder bubble waits for a click, so it has to be clickable - widen
      // the published box to cover it rather than grabbing the whole screen.
      if (speechRect) box = union(box, speechRect);

      if (!lastBox || Math.abs(box.x - lastBox.x) >= 2 || Math.abs(box.y - lastBox.y) >= 2
        || box.w !== lastBox.w || box.h !== lastBox.h) {
        lastBox = box;
        window.lymo.setPetBox(box);
      }
    }

    renderShadow();

    if (bubble.classList.contains('show')) positionBubble();
    if (speech.classList.contains('show')) positionSpeech();
    if (progress.classList.contains('show')) positionProgress();
  }

  function union(a, b) {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    return {
      x,
      y,
      w: Math.max(a.x + a.w, b.x + b.w) - x,
      h: Math.max(a.y + a.h, b.y + b.h) - y,
    };
  }

  // ------------------------------------------------------------- main loop

  let last = performance.now();

  /*
   * The mood profile is a derived object, so it is rebuilt twice a second
   * rather than every frame - the stats cannot move far in 500 ms, and this
   * keeps the render loop free of garbage.
   */
  let moodProfile = window.LymoMood.profile();
  let nextProfileAt = 0;
  let nextMoodReport = 0;

  function frame(ts) {
    requestAnimationFrame(frame);

    // Sleeping and standing still do not need 60 fps.
    const budget = (st.name === 'sleep') ? 100 : (st.name === 'idle' ? 55 : 32);
    const elapsed = ts - last;
    if (elapsed < budget) return;
    last = ts;

    const dt = Math.min(0.1, elapsed / 1000);
    now += dt;

    window.LymoMood.update(dt, st.name);
    if (now >= nextProfileAt) {
      moodProfile = window.LymoMood.profile();
      nextProfileAt = now + 0.5;
    }
    if (now >= nextMoodReport) {
      nextMoodReport = now + 5;
      window.lymo.setMood(window.LymoMood.get());
    }

    updateBlink();
    update(dt);
    updateChatter();
    updateTheme();
    render();
  }
  requestAnimationFrame(frame);

  // ------------------------------------------------------- clipboard bubble

  let bubbleTimer = null;

  /** Vertical room taken by the timer readout, which sits closest to the pet. */
  function stackOffset() {
    return progress.classList.contains('show') ? progress.offsetHeight + 4 : 0;
  }

  function positionBubble() {
    const size = S.GRID * cfg.scale;
    const left = pet.x - bubble.offsetWidth / 2;
    const top = pet.y - size - bubble.offsetHeight - 4 - stackOffset();
    bubble.style.transform =
      `translate3d(${Math.round(clamp(left, 8, geo.width - bubble.offsetWidth - 8))}px, ${Math.round(Math.max(8, top))}px, 0)`;
  }

  function showBubble() {
    if (!pet.item) return;
    hideSpeech();
    bubble.innerHTML = '';
    const title = document.createElement('div');
    title.className = 'bubble-title';

    if (pet.item.type === 'notification') {
      title.textContent = 'notification';
      const head = document.createElement('div');
      head.className = 'bubble-head';
      head.textContent = pet.item.title;
      bubble.appendChild(title);
      bubble.appendChild(head);
      if (pet.item.body) {
        const body = document.createElement('div');
        body.className = 'bubble-text';
        body.textContent = pet.item.body;
        bubble.appendChild(body);
      }
      bubble.classList.add('show');
      positionBubble();
      clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(hideBubble, 9000);
      return;
    }

    if (pet.item.type === 'image') {
      title.textContent = `image · ${pet.item.width}×${pet.item.height}`;
      const im = document.createElement('img');
      im.src = pet.item.preview;
      bubble.appendChild(title);
      bubble.appendChild(im);
    } else {
      title.textContent = `text · ${pet.item.length} chars`;
      const pre = document.createElement('div');
      pre.className = 'bubble-text';
      pre.textContent = pet.item.preview;
      bubble.appendChild(title);
      bubble.appendChild(pre);
    }
    bubble.classList.add('show');
    positionBubble();
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(hideBubble, 5000);
  }

  function hideBubble() {
    bubble.classList.remove('show');
    clearTimeout(bubbleTimer);
  }

  // ---------------------------------------------------------- speech bubble

  /*
   * The chatter bubble. Idle lines fade in, sit for SPEECH_MS and fade out.
   * A sticky bubble (a fired reminder) skips the timer and waits to be
   * clicked, and while one is up its rectangle is folded into the pet's hit
   * box so the click can actually land.
   */
  let speechTimer = null;
  let speechRect = null;
  let nextChatter = 0;
  let lastDragTalk = -99;

  function positionSpeech() {
    const size = S.GRID * cfg.scale;
    const w = speech.offsetWidth;
    const h = speech.offsetHeight;
    const left = clamp(pet.x - w / 2, 8, Math.max(8, geo.width - w - 8));
    const top = Math.max(8, pet.y - size - h - 6 - stackOffset());
    speech.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;

    // The tail points down at the pet, and slides along the bubble when the
    // bubble has been pushed sideways to stay on screen.
    const tailX = clamp(pet.x - left, 12, Math.max(12, w - 12));
    speech.style.setProperty('--tail-x', `${Math.round(tailX)}px`);

    speechRect = speech.classList.contains('sticky')
      ? { x: Math.round(left), y: Math.round(top), w, h: h + 6 }
      : null;
  }

  /** Shows a line. `opts.sticky` waits for a click instead of timing out. */
  function say(text, opts) {
    if (!text) return;
    const o = opts || {};
    hideBubble();
    speechText.textContent = text;
    speech.classList.toggle('sticky', !!o.sticky);
    speech.classList.add('show');
    positionSpeech();

    clearTimeout(speechTimer);
    if (!o.sticky) speechTimer = setTimeout(hideSpeech, o.ms || SPEECH_MS);
    // Chatter is quiet for a while after any line, however it was triggered.
    scheduleChatter();
  }

  function hideSpeech() {
    if (!speech.classList.contains('show')) return;
    speech.classList.remove('show');
    speech.classList.remove('sticky');
    speechRect = null;
    clearTimeout(speechTimer);
  }

  function speechVisible() { return speech.classList.contains('show'); }

  /**
   * Makes a scene without running anywhere: a hop on the spot plus a bubble
   * that hangs around. Used by the water and posture nudges, which should be
   * hard to miss but do not warrant a sprint across the desktop.
   */
  function getAttention(text, ms) {
    hideBubble();
    const busy = ['drag', 'climb', 'climbDown', 'hang'].indexOf(st.name) !== -1;
    if (!busy) {
      pet.vy = -300;
      pet.vx = 0;
      setState('jump', 0.9, { then: 'happy', dur: 1.6 });
    }
    say(text, { ms: ms || 9000 });
  }

  // ------------------------------------------------------- themed days

  /*
   * On a themed day the pet wears the theme's accessories over whatever is
   * equipped, and mixes the theme's lines into its chatter. The date is only
   * re-read once a minute - it is a calendar, not a stopwatch - but a settings
   * change forces a re-check, because the birthday lives in settings.
   */
  let theme = null;
  let themeId = null;
  let themeDay = '';
  let nextThemeCheck = 0;
  let accNow = { hat: 'none', glasses: 'none', item: 'none' };

  function refreshAccessories() {
    accNow = theme && theme.accessories
      ? { ...cfg.accessories, ...theme.accessories }
      : cfg.accessories;
    lastSig = '';   // the sprite has to be redrawn with the new set
  }

  function updateTheme() {
    if (now < nextThemeCheck) return;
    nextThemeCheck = now + 60;

    const day = window.LymoHolidays.dayKey();
    const next = window.LymoHolidays.active(cfg);
    const nextId = next ? next.id : null;
    if (nextId === themeId && day === themeDay) return;

    themeDay = day;
    themeId = nextId;
    theme = next;
    refreshAccessories();

    if (theme) {
      dbg(`theme: ${theme.label}`);
      window.LymoMood.reward('holiday');
      say(window.LymoPhrases.format(theme.greeting), { ms: 6000 });
      setState('happy', 1.4);
    }
  }

  function scheduleChatter() {
    const base = Math.max(0.5, Number(cfg.speechEveryMinutes) || 3) * 60;
    nextChatter = now + base * rand(0.7, 1.35);
  }

  /** The idle-chatter tick: only speaks when the pet is genuinely loafing. */
  function updateChatter() {
    if (!cfg.speechEnabled) return;
    if (now < nextChatter) return;

    const calm = ['idle', 'walk', 'sit', 'yawn'].indexOf(st.name) !== -1;
    const busy = speechVisible() || bubble.classList.contains('show')
      || window.LymoMenu.isOpen() || focusMode() || st.name === 'sleep';
    if (!calm || busy) {
      // Not a good moment - look again shortly rather than skipping the slot.
      nextChatter = now + 8;
      return;
    }

    // On a themed day some of the chatter is about the day.
    if (theme && theme.lines && theme.lines.length && Math.random() < 0.35) {
      say(window.LymoPhrases.format(pick(theme.lines)));
      return;
    }

    const line = window.LymoPhrases.idle(moodProfile.chatterBias);
    say(line.text);
    if (line.mood === 'playful' && st.name !== 'walk') setState('happy', 0.9);
  }

  // ------------------------------------------------------- timer readout

  function fmtClock(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function positionProgress() {
    const size = S.GRID * cfg.scale;
    const w = progress.offsetWidth;
    const left = clamp(pet.x - w / 2, 8, Math.max(8, geo.width - w - 8));
    const top = Math.max(4, pet.y - size - progress.offsetHeight - 4);
    progress.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
  }

  function renderProgress() {
    if (!pomo.active) {
      progress.classList.remove('show');
      return;
    }
    progress.classList.add('show');
    progress.classList.toggle('break', pomo.mode === 'break');
    progress.classList.toggle('paused', !!pomo.paused);
    pgMode.textContent = pomo.paused ? 'PAUSED' : (pomo.mode === 'work' ? 'FOCUS' : 'BREAK');
    pgTime.textContent = fmtClock(pomo.leftMs);
    const done = pomo.totalMs > 0 ? 1 - (pomo.leftMs / pomo.totalMs) : 0;
    pgFill.style.width = `${Math.round(clamp(done, 0, 1) * 100)}%`;
    positionProgress();
  }

  // ------------------------------------------------------------- menu

  function relativeTime(at) {
    const ms = at - Date.now();
    if (ms <= 0) return 'now';
    const mins = Math.round(ms / 60000);
    if (mins < 1) return 'in <1 min';
    if (mins < 60) return `in ${mins} min`;
    const hrs = Math.floor(mins / 60);
    const rest = mins % 60;
    return rest ? `in ${hrs}h ${rest}m` : `in ${hrs}h`;
  }

  function menuItems() {
    const items = [
      { label: 'Talk to me', action: 'talk' },
    ];

    if (pomo.active) {
      const which = pomo.mode === 'work' ? 'Work' : 'Break';
      items.push(pomo.paused
        ? { label: 'Resume Timer', action: 'pomo-resume', hint: fmtClock(pomo.leftMs) }
        : { label: 'Pause Timer', action: 'pomo-pause', hint: fmtClock(pomo.leftMs) });
      items.push({ label: `Stop ${which} Timer`, action: 'pomo-stop', danger: true });
    } else {
      items.push({ label: 'Start Timer', action: 'pomo-start', hint: `${cfg.workMinutes || 25} min` });
    }

    items.push(
      { label: 'Set Reminder', action: 'reminder' },
      { label: 'Clipboard History', action: 'clipboard' },
      { label: 'Play a Game', action: 'game' },
      { label: 'Accessories', action: 'accessories' },
      { label: 'Mood', action: 'mood', hint: window.LymoMood.label() },
      { type: 'separator' },
      st.name === 'sleep'
        ? { label: 'Wake Up', action: 'wake' }
        : { label: 'Sleep', action: 'sleep' },
      { label: 'Hide', action: 'hide' },
      { label: 'Settings', action: 'settings' },
    );

    if (reminders.length) {
      items.push({ type: 'separator' });
      items.push({ type: 'header', label: `Reminders (${reminders.length})` });
      reminders.slice(0, 4).forEach((r) => {
        items.push({
          label: r.text.length > 24 ? `${r.text.slice(0, 23)}…` : r.text,
          hint: relativeTime(r.at),
          action: 'reminder',
        });
      });
    }
    return items;
  }

  function runMenuAction(action) {
    lastInteraction = now;
    switch (action) {
      case 'talk':
        say(window.LymoPhrases.idle(moodProfile.chatterBias).text);
        setState('happy', 0.9);
        break;
      case 'pomo-start': window.lymo.pomodoro('start-work'); break;
      case 'pomo-pause': window.lymo.pomodoro('pause'); break;
      case 'pomo-resume': window.lymo.pomodoro('resume'); break;
      case 'pomo-stop': window.lymo.pomodoro('stop'); break;
      case 'reminder': window.lymo.openPanel('reminder'); break;
      case 'clipboard': window.lymo.openPanel('clipboard'); break;
      case 'game': window.lymo.openPanel('game'); break;
      case 'accessories': window.lymo.openPanel('accessories'); break;
      case 'mood': window.lymo.openPanel('mood'); break;
      case 'sleep':
        hideSpeech();
        startSleep();
        break;
      case 'wake': wake('click'); break;
      case 'hide': window.lymo.togglePet(); break;
      case 'settings': window.lymo.openSettings(); break;
      default: break;
    }
  }

  function openMenu(clientX, clientY) {
    hideSpeech();
    lastInteraction = now;
    // Hold position while the menu is up (see chooseNext).
    const airborne = ['climb', 'climbDown', 'hang', 'jump', 'fall'];
    if (airborne.indexOf(st.name) === -1 && st.name !== 'sleep') setState('idle', 30);

    window.LymoMenu.open(
      clientX,
      clientY,
      menuItems(),
      (item) => runMenuAction(item.action),
      () => { if (st.name === 'idle') chooseNext(); },
    );
  }

  // ------------------------------------------------------------- input

  let drag = null;

  el.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    window.lymo.setGrabInput(true);
    drag = {
      dx: pet.x - e.clientX,
      dy: pet.y - e.clientY,
      moved: false,
      lastX: e.clientX,
      lastY: e.clientY,
      lastT: performance.now(),
      vx: 0,
      vy: 0,
    };
    lastInteraction = now;
  });

  window.addEventListener('mousemove', (e) => {
    if (!drag) return;
    if (Math.abs(e.clientX - drag.lastX) + Math.abs(e.clientY - drag.lastY) > 3) {
      drag.moved = true;
      if (st.name !== 'drag') {
        noteClimbInterrupt('drag');
        hideBubble();
        hideSpeech();
        // Picked up, so it is no longer standing on anything - without this
        // the window it was sitting on would still fence in its x.
        pet.platformId = null;
        setState('drag', 0);
        if (now - lastDragTalk > DRAG_TALK_COOLDOWN) {
          lastDragTalk = now;
          say(window.LymoPhrases.context('drag'), { ms: 2200 });
        }
      }
    }
    const t = performance.now();
    const dt = Math.max(8, t - drag.lastT) / 1000;
    drag.vx = (e.clientX - drag.lastX) / dt;
    drag.vy = (e.clientY - drag.lastY) / dt;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    drag.lastT = t;

    if (drag.moved) {
      pet.x = clamp(e.clientX + drag.dx, minX(), maxX());
      pet.y = clamp(e.clientY + drag.dy, 20, geo.ground);
      pet.dir = drag.vx >= 0 ? 1 : -1;
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (!drag) return;
    const wasDrag = drag.moved;
    const vx = drag.vx;
    const vy = drag.vy;
    drag = null;
    // A menu opened mid-drag keeps the grab for itself.
    if (!window.LymoMenu.isOpen()) window.lymo.setGrabInput(false);
    lastInteraction = now;

    if (wasDrag) {
      // Dropped: throw it a little and let gravity take over.
      pet.vx = clamp(vx * 0.35, -260, 260);
      pet.vy = clamp(vy * 0.35, -300, 400);
      setState('fall', 0);
    } else {
      onClick(e);
    }
  });

  let lastClickAt = -99;

  function onClick() {
    // A bubble on screen means the click is dismissing it, nothing else.
    if (speechVisible()) {
      hideSpeech();
      lastInteraction = now;
      return;
    }
    if (st.name === 'sleep' || st.name === 'sit') {
      wake('click');
      return;
    }
    noteClimbInterrupt('click');
    lastInteraction = now;

    // Clicks in quick succession read as petting rather than as prodding.
    const petting = now - lastClickAt < 1.2;
    lastClickAt = now;
    window.LymoMood.reward(petting ? 'pet' : 'click');

    if (pet.holding && pet.item) {
      // One click shows what it caught and puts it down. The bubble is built
      // from pet.item before this clears it. Right-click opens the menu these
      // days, so without this there is no way to stop the icon following the
      // pet around forever.
      showBubble();
      pet.holding = null;
      pet.item = null;
      setState('happy', 0.8);
    } else {
      hideBubble();
      setState('happy', rand(0.8, 1.2));
      if (petting && Math.random() < 0.4) say(window.LymoPhrases.context('pet'), { ms: 2400 });
    }
  }

  // Clicking the reminder bubble itself dismisses it too.
  speech.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    hideSpeech();
    lastInteraction = now;
  });

  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    openMenu(e.clientX, e.clientY);
  });

  el.addEventListener('mouseenter', () => { el.classList.add('hover'); });
  el.addEventListener('mouseleave', () => { el.classList.remove('hover'); });

  // ------------------------------------------------------------- ipc

  window.lymo.onGeometry((g) => {
    geo = g;
    pet.x = clamp(pet.x, minX(), maxX());
    pet.y = clamp(pet.y, 0, geo.ground);
    // Settle onto whatever it is standing on - which may be a window, not the
    // floor, so this cannot just snap to geo.ground.
    if (st.name === 'idle' || st.name === 'walk') pet.y = surfaceY();
  });

  window.lymo.onSettings((s) => {
    const before = cfg.character;
    cfg = { ...cfg, ...s };
    cfg.accessories = window.LymoAccessories.sanitize(cfg.accessories);
    window.LymoPhrases.setName(cfg.petName);

    if (cfg.character !== before) {
      S = window.LymoCharacters.get(cfg.character);
      dbg(`character: ${S.id} (${S.label})`);
      cv.width = S.GRID;
      cv.height = S.GRID;
      // Metrics differ between characters: a wider one may now be overlapping
      // an edge, and a different FEET means a different resting height.
      pet.x = clamp(pet.x, minX(), maxX());
      pet.y = surfaceY();
    }
    // The birthday lives in settings, so a change here can change the theme.
    nextThemeCheck = 0;
    refreshAccessories();
    lastSig = '';        // force a redraw at the new scale
    lastBox = null;
    lastTransform = '';
    lastShadowSig = '';
  });

  window.lymo.onClipboard((item) => {
    if (!cfg.clipboardEnabled) return;
    lastInteraction = now;
    pendingItem = item;
    pet.item = item;
    hideBubble();
    hideSpeech();
    if (st.name === 'sleep' || st.name === 'sit') {
      // Wake up first, the catch happens right after the stretch.
      setState('happy', 0.6);
    } else if (st.name !== 'drag' && st.name !== 'catch') {
      noteClimbInterrupt('clipboard');
      startCatch();
    }
  });

  window.lymo.onHover((on) => { el.classList.toggle('hover', !!on); });

  // --- pomodoro -------------------------------------------------------------

  window.lymo.onPomodoro((state) => {
    const wasFocus = focusMode();
    pomo = state || { active: false };
    renderProgress();
    // Entering focus: settle down now instead of finishing a lap of the screen.
    if (!wasFocus && focusMode() && ['idle', 'walk', 'yawn'].indexOf(st.name) !== -1) {
      setState('sit', rand(3, 6));
    }
  });

  window.lymo.onPomodoroEvent((ev) => {
    lastInteraction = now;
    switch (ev.type) {
      case 'start':
        if (ev.mode === 'work') say(window.LymoPhrases.context('workStart'));
        break;
      case 'work-end':
        celebrate(2.2);
        say(window.LymoPhrases.context('workEnd'), { ms: 6000 });
        break;
      case 'break-end':
        celebrate(1.8);
        say(window.LymoPhrases.context('breakEnd'), { ms: 6000 });
        break;
      default:
        break;
    }
  });

  // --- reminders ------------------------------------------------------------

  window.lymo.onReminders((list) => { reminders = list || []; });

  window.lymo.onReminderFire((r) => {
    lastInteraction = now;
    hideBubble();
    dbg(`reminder fired: ${r.text}`);
    pendingReminderText = r.text;
    // Run to the middle of the screen where it cannot be missed, then make a
    // scene. walkTo() goes straight to startAlert if we are already there.
    walkTo(clamp(geo.width / 2, minX(), maxX()), 3, 'alert');
  });

  // --- notifications from other apps ---------------------------------------

  window.lymo.onNotification((note) => {
    if (!note) return;
    lastInteraction = now;
    dbg(`notification: ${note.title}`);

    const item = {
      type: 'notification',
      title: note.title,
      body: note.body,
      at: note.at,
    };
    pendingItem = item;
    pet.item = item;
    hideBubble();
    hideSpeech();

    if (st.name === 'sleep' || st.name === 'sit') {
      setState('happy', 0.6);       // wake first, catch right after
    } else if (st.name !== 'drag' && st.name !== 'catch') {
      noteClimbInterrupt('notification');
      startCatch();
    }
  });

  // --- water and posture nudges --------------------------------------------

  window.lymo.onHealth((ev) => {
    if (!ev) return;
    lastInteraction = now;
    const kind = ev.kind === 'water' ? 'water' : 'posture';
    dbg(`health nudge: ${kind}`);
    getAttention(window.LymoPhrases.context(kind));
  });

  // --- application window edges --------------------------------------------

  window.lymo.onWindows((payload) => {
    if (!payload) return;
    if (payload.supported === false && windowsSupported) {
      windowsSupported = false;
      dbg('window tracking unavailable - screen edges only');
    }
    platforms = Array.isArray(payload.list) ? payload.list : [];
    // Footing is re-checked on the next tick, which handles the window the pet
    // happened to be standing on having just closed.
  });

  // --- said by another window ----------------------------------------------

  window.lymo.onPetSay((payload) => {
    if (!payload || !payload.text) return;
    lastInteraction = now;
    say(payload.text, { ms: payload.ms });
    if (payload.mood === 'happy') setState('happy', 1.1);
  });

  window.addEventListener('resize', () => {
    geo.width = window.innerWidth;
    geo.height = window.innerHeight;
  });

  // Start standing on the floor.
  pet.y = geo.ground;
  lastInteraction = 0;
  scheduleChatter();
  refreshAccessories();
  window.lymo.getPomodoro().then((state) => {
    pomo = state || { active: false };
    renderProgress();
  });
  window.lymo.getReminders().then((list) => { reminders = list || []; });
  // Mood carries over between runs, aged for the time the app was closed.
  window.lymo.getMood().then((m) => {
    window.LymoMood.set(m);
    moodProfile = window.LymoMood.profile();
  });
}());
