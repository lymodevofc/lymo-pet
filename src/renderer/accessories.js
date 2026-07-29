/*
 * accessories.js - cosmetic pixel-art overlays worn by any character.
 *
 * Accessories are drawn in the character's own 48x48 grid, *before* the
 * mirror pass, so facing direction is handled for free: art is authored
 * facing right and comes out correct facing left.
 *
 * A character does not need to know what a hat looks like. It publishes an
 * anchor set for the current pose - where the top of the head is, where the
 * eyes sit, where the near hand ended up - and this file positions the art
 * against those anchors. That is what keeps accessories glued to the sprite
 * through the walk cycle, the sit, the climb and the squash of a jump, and
 * what makes the same catalogue work for both Lemon and Violet.
 *
 * Anchors (all in grid pixels, pre-mirror):
 *   hat  { x, y, hw }  x = centre of the head, y = top of it, hw = half width
 *   eyeL { x, y }      top-left of the left eye's 3x3 cell
 *   eyeR { x, y }      top-left of the right eye's 3x3 cell
 *   hand { x, y }      the near (right-facing) hand
 */
(function (global) {
  const D = global.LymoDraw;
  const { px, rect, ellipse } = D;

  const OUT = [30, 22, 36, 255];

  const C = {
    capBody: [216, 62, 62, 255],
    capDark: [156, 32, 40, 255],
    capLight: [242, 122, 112, 255],

    gold: [255, 206, 64, 255],
    goldDark: [198, 142, 18, 255],
    gemA: [216, 54, 122, 255],
    gemB: [86, 164, 232, 255],

    partyA: [92, 196, 214, 255],
    partyB: [247, 238, 120, 255],
    pom: [255, 252, 240, 255],

    felt: [44, 38, 62, 255],
    feltLight: [72, 64, 96, 255],
    band: [196, 58, 92, 255],

    santa: [206, 46, 52, 255],
    santaLight: [236, 88, 88, 255],
    trim: [246, 246, 242, 255],
    witch: [42, 30, 58, 255],
    witchDark: [26, 18, 38, 255],
    witchBand: [122, 74, 168, 255],

    knit: [92, 138, 196, 255],
    knitDark: [66, 106, 160, 255],
    knitBand: [222, 232, 244, 255],

    vine: [96, 168, 84, 255],
    vineDark: [62, 124, 56, 255],
    bloomA: [250, 152, 190, 255],
    bloomB: [252, 236, 140, 255],

    gadget: [58, 58, 70, 255],
    pad: [122, 126, 140, 255],

    bow: [226, 76, 122, 255],
    bowLight: [252, 148, 180, 255],
    bowKnot: [186, 46, 92, 255],

    frame: [64, 52, 40, 255],
    metal: [226, 212, 148, 255],
    lens: [38, 32, 48, 255],
    glint: [255, 255, 255, 255],

    mug: [242, 246, 250, 255],
    mugShade: [196, 204, 214, 255],
    brew: [92, 54, 30, 255],
    steam: [255, 255, 255, 255],

    balloon: [232, 72, 120, 255],
    balloonLight: [255, 156, 186, 255],
    string: [238, 230, 204, 255],

    stem: [86, 150, 60, 255],
    petal: [248, 132, 180, 255],
    pollen: [255, 214, 90, 255],

    wand: [150, 106, 60, 255],
    star: [255, 226, 110, 255],
  };

  const clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));

  // ------------------------------------------------------------------ hats

  /*
   * Hats are sized from `hw` so the same entry reads correctly on the Lemon
   * (whose whole body is the head) and on Violet (a small head on a body),
   * and their height is capped by the headroom left above the sprite so a
   * tall hat is never sliced off by the top of the grid.
   *
   * Everything here obeys one rule: no feature is thinner than 3px. The
   * silhouette outline claims a pixel on each side of a shape, so a 2px-wide
   * spike or a 1px brim comes out as solid outline colour and the art
   * disappears. Three pixels leaves a core that keeps its own colour - and
   * shapes are kept touching each other, so the outline only ever traces the
   * outside of the hat instead of boxing in every part separately.
   */

  function cap(x, y, hw) {
    const w = clamp(Math.round(hw * 1.7), 11, 21);
    const h = clamp(Math.round(w * 0.42), 4, Math.max(3, y - 1));
    const base = y + 1;
    const half = w >> 1;

    // Dome: the top half of an ellipse, lit from the front-left.
    ellipse(x, base, w / 2, h, (ex, ey) => {
      if (ey > base) return null;
      return ex < x - w * 0.16 ? C.capLight : C.capBody;
    });
    rect(x - half, base, w, 2, C.capDark);            // sweatband

    // Peak, facing forward. Three rows so the middle one stays red.
    const bw = Math.max(5, Math.round(w * 0.46));
    rect(x + half - 1, base - 1, bw, 3, C.capBody);
    rect(x + half - 1, base + 1, bw, 1, C.capDark);
  }

  function crown(x, y, hw) {
    const w = clamp(Math.round(hw * 1.45), 11, 17);
    const base = y + 1;
    const x0 = x - (w >> 1);
    const spikeH = clamp(Math.round(w * 0.3), 3, Math.max(3, y - 3));

    rect(x0, base - 3, w, 4, C.gold);                 // band
    rect(x0, base, w, 1, C.goldDark);                 // shaded lower rim

    // Three 3px spikes, sitting on the band so the whole crown outlines as
    // one silhouette and the spikes keep a gold core.
    for (let i = 0; i < 3; i++) {
      const sx = x0 + Math.round((i * (w - 3)) / 2);
      rect(sx, base - 3 - spikeH, 3, spikeH, C.gold);
      px(sx + 1, base - 3 - spikeH, i === 1 ? C.gemA : C.gemB);
    }
    px(x, base - 2, C.gemA);                          // centre stone
  }

  function party(x, y, hw) {
    const w = clamp(Math.round(hw * 1.2), 7, 15);
    const h = clamp(Math.round(w * 0.9), 5, Math.min(9, Math.max(4, y - 1)));
    const base = y + 1;

    // Cone: k counts up from the brim, so the half-width has to shrink as k
    // grows. Getting this backwards builds the hat upside down.
    for (let k = 0; k < h; k++) {
      const half = Math.max(1, Math.round((w / 2) * ((h - k) / h)));
      // Horizontal bands rather than diagonal stripes - at this size diagonals
      // just read as noise once the outline has taken the edges.
      const colour = ((k >> 1) % 2) === 0 ? C.partyA : C.partyB;
      rect(x - half, base - k, half * 2 + 1, 1, colour);
    }
    rect(x - (w >> 1) - 1, base, w + 2, 2, C.partyA); // brim

    const top = base - h + 1;                         // pom-pom
    rect(x - 1, top - 3, 3, 3, C.pom);
  }

  function santaHat(x, y, hw) {
    const w = clamp(Math.round(hw * 1.5), 11, 19);
    const h = clamp(Math.round(w * 0.75), 5, Math.min(10, Math.max(4, y - 2)));
    const base = y + 1;

    // Cone, leaning to one side so the bobble flops over.
    for (let k = 0; k < h; k++) {
      const half = Math.max(1, Math.round((w / 2) * ((h - k) / h)));
      const lean = Math.round((k / h) * (w * 0.35));
      rect(x - half + lean, base - k, half * 2 + 1, 1,
        k > h - 3 ? C.santaLight : C.santa);
    }

    rect(x - (w >> 1) - 1, base, w + 2, 3, C.trim);       // fur brim
    const tipX = x + Math.round(w * 0.35);
    rect(tipX - 1, base - h - 2, 3, 3, C.trim);           // bobble
  }

  function witchHat(x, y, hw) {
    const w = clamp(Math.round(hw * 1.9), 13, 23);
    const h = clamp(Math.round(w * 0.62), 6, Math.min(11, Math.max(5, y - 1)));
    const base = y + 1;
    const cone = Math.max(5, Math.round(w * 0.42));

    for (let k = 0; k < h; k++) {
      const half = Math.max(1, Math.round((cone / 2) * ((h - k) / h)));
      // A slight kink partway up, so it reads as a witch's hat and not a cone.
      const lean = Math.round((k / h) * (k / h) * (w * 0.22));
      rect(x - half + lean, base - k, half * 2 + 1, 1, C.witch);
    }

    rect(x - (w >> 1), base, w, 3, C.witch);              // wide brim
    rect(x - (w >> 1), base + 2, w, 1, C.witchDark);
    rect(x - (cone >> 1) - 1, base - 2, cone + 2, 2, C.witchBand);   // band
    px(x, base - 1, C.gold);                              // buckle
  }

  function beanie(x, y, hw) {
    const w = clamp(Math.round(hw * 1.6), 11, 20);
    const h = clamp(Math.round(w * 0.5), 4, Math.max(3, y - 1));
    const base = y + 1;
    const half = w >> 1;

    ellipse(x, base, w / 2, h, (ex, ey) => {
      if (ey > base) return null;
      // Knitted ribbing: alternating columns of two tones.
      return (ex & 1) === 0 ? C.knit : C.knitDark;
    });
    rect(x - half, base - 1, w, 3, C.knitBand);      // turned-up brim
    rect(x - 1, base - h - 2, 3, 3, C.pom);          // bobble
  }

  function flowerCrown(x, y, hw) {
    const w = clamp(Math.round(hw * 1.6), 11, 21);
    const base = y + 1;
    const x0 = x - (w >> 1);

    rect(x0, base - 1, w, 3, C.vine);                // the band of greenery
    rect(x0, base + 1, w, 1, C.vineDark);

    // Blossoms along it: three petals each, alternating colours.
    const petals = [C.bloomA, C.bloomB, C.bloomA, C.bloomB];
    for (let i = 0; i < 4; i++) {
      const bx = x0 + Math.round((i * (w - 4)) / 3);
      const colour = petals[i];
      rect(bx, base - 4, 4, 3, colour);
      px(bx + 1, base - 3, C.pollen);
      px(bx + 2, base - 3, C.pollen);
    }
  }

  function headphones(x, y, hw) {
    const w = clamp(Math.round(hw * 1.9), 13, 23);
    const half = w >> 1;
    const base = y + 2;
    const arcH = clamp(Math.round(w * 0.34), 3, Math.max(3, y - 1));

    // Headband: the top of an ellipse, three pixels thick so it survives the
    // outline pass with a core of its own.
    ellipse(x, base, w / 2, arcH, (ex, ey) => {
      if (ey > base - arcH * 0.35) return null;
      return C.gadget;
    });
    rect(x - half, base - arcH, w, 2, C.gadget);

    // Ear cups, one either side, each with a padded centre.
    rect(x - half - 1, base - 1, 4, 7, C.gadget);
    rect(x - half, base, 2, 5, C.pad);
    rect(x + half - 2, base - 1, 4, 7, C.gadget);
    rect(x + half - 1, base, 2, 5, C.pad);
  }

  function bow(x, y, hw) {
    const w = clamp(Math.round(hw * 1.1), 9, 17);
    const base = y + 2;
    const wing = Math.max(4, Math.round(w * 0.42));

    // Two loops either side of a knot, worn to one side of the head.
    const cx = x + Math.round(w * 0.18);
    rect(cx - wing - 2, base - 4, wing, 6, C.bow);
    rect(cx + 2, base - 4, wing, 6, C.bow);
    rect(cx - wing - 1, base - 2, wing - 2, 2, C.bowLight);
    rect(cx + 3, base - 2, wing - 2, 2, C.bowLight);
    rect(cx - 2, base - 3, 4, 4, C.bowKnot);         // knot
  }

  function topHat(x, y, hw) {
    const w = clamp(Math.round(hw * 1.35), 9, 17);
    const h = clamp(Math.round(w * 0.62), 4, Math.max(3, y - 1));
    const base = y + 1;
    const cw = Math.max(5, Math.round(w * 0.66));     // crown is narrower
    const chalf = cw >> 1;

    rect(x - (w >> 1) - 1, base, w + 2, 2, C.felt);   // brim
    rect(x - chalf, base - h, cw, h, C.felt);
    rect(x - chalf, base - h, 1, h, C.feltLight);     // lit edge
    rect(x - chalf, base - 2, cw, 2, C.band);         // ribbon
  }

  // -------------------------------------------------------------- glasses

  /*
   * Glasses are drawn *outside* the outline pass. They are small, already
   * dark-rimmed, and sit on top of a face - running them through the stamp
   * turned both lenses into one solid bar that read as a blindfold.
   */

  /** Both lenses plus the bridge; `lens` paints one cell around (cx, cy). */
  function eyewear(eyeL, eyeR, lens) {
    const ly = eyeL.y + 1;
    const ry = eyeR.y + 1;
    lens(eyeL.x + 1, ly);
    lens(eyeR.x + 1, ry);

    const from = eyeL.x + 4;
    const to = eyeR.x - 2;
    if (to >= from) rect(from, Math.round((ly + ry) / 2), to - from + 1, 1, C.frame);
  }

  function roundGlasses(eyeL, eyeR) {
    // Rim only, with nothing inside it. The buffer is painted rather than
    // composited, so a "translucent" lens fill would not tint the eye behind
    // it - it would replace it, and the pet would stop blinking.
    eyewear(eyeL, eyeR, (cx, cy) => {
      rect(cx - 1, cy - 2, 3, 1, C.metal);
      rect(cx - 1, cy + 2, 3, 1, C.metal);
      rect(cx - 2, cy - 1, 1, 3, C.metal);
      rect(cx + 2, cy - 1, 1, 3, C.metal);
      px(cx - 2, cy - 1, C.glint);                    // glint on the rim
    });
    rect(eyeL.x - 3, eyeL.y + 1, 2, 1, C.metal);      // temple arm
  }

  function sunglasses(eyeL, eyeR) {
    eyewear(eyeL, eyeR, (cx, cy) => {
      rect(cx - 2, cy - 1, 5, 3, C.lens);
      rect(cx - 2, cy - 2, 5, 1, C.frame);            // heavy top rail
      px(cx + 1, cy - 1, C.glint);
    });
    rect(eyeL.x - 3, eyeL.y, 2, 1, C.frame);
  }

  // ------------------------------------------------------------ held items

  /*
   * Held items hang off the near hand, drawn on its outward side. They are
   * suppressed while the pet is carrying a clipboard catch, which occupies
   * the same space.
   *
   * `draw` goes through the outline pass and so must stay chunky; `after`
   * is for the thin details - steam, a stem, a wand shaft - that only survive
   * if they are painted on afterwards.
   */

  function coffeeMug(x, y) {
    rect(x, y - 4, 6, 6, C.mug);                      // body
    rect(x + 1, y - 3, 4, 1, C.brew);                 // surface of the drink
    rect(x + 1, y, 4, 1, C.mugShade);
    rect(x + 6, y - 3, 1, 3, C.mug);                  // handle
  }

  function coffeeSteam(x, y) {
    px(x + 1, y - 7, C.steam);
    px(x + 2, y - 8, C.steam);
    px(x + 2, y - 6, C.steam);
    px(x + 4, y - 7, C.steam);
  }

  function balloon(x, y) {
    ellipse(x + 3, y - 14, 4, 4.5, (ex, ey) => (
      ex < x + 2 && ey < y - 15 ? C.balloonLight : C.balloon
    ));
    rect(x + 2, y - 10, 2, 2, C.balloon);             // knot
  }

  function balloonString(x, y) {
    for (let i = 0; i < 6; i++) px(x + 2 + (i % 2), y - 2 - i, C.string);
  }

  function flower(x, y) {
    // Blossom in rows of 3/5/5/5/3 rather than a flat 5x5 - the knocked-off
    // corners are what stop it reading as a pink brick once outlined.
    rect(x + 1, y - 12, 3, 1, C.petal);
    rect(x, y - 11, 5, 3, C.petal);
    rect(x + 1, y - 8, 3, 1, C.petal);
    px(x + 2, y - 10, C.pollen);
  }

  function flowerStem(x, y) {
    // Runs all the way up to the blossom's bottom row; stopping short of it
    // leaves the flower floating a pixel above its own stem.
    for (let i = 0; i < 9; i++) px(x + 2, y - i, C.stem);
    px(x + 1, y - 4, C.stem);
    px(x + 3, y - 6, C.stem);
  }

  function wandStar(x, y) {
    // A diamond, so the outline leaves a gold plus in the middle.
    const sx = x + 8;
    const sy = y - 9;
    rect(sx - 2, sy, 5, 1, C.star);
    rect(sx - 1, sy - 1, 3, 1, C.star);
    rect(sx - 1, sy + 1, 3, 1, C.star);
    px(sx, sy - 2, C.star);
    px(sx, sy + 2, C.star);
  }

  function wandShaft(x, y) {
    for (let i = 0; i < 7; i++) px(x + 1 + i, y - 1 - i, C.wand);
  }

  // ------------------------------------------------------------- catalogue

  /* The catalogue. Everything in it is available from the start. */
  const HATS = {
    none: { label: 'None' },
    cap: { label: 'Cap', draw: cap },
    crown: { label: 'Crown', draw: crown },
    party: { label: 'Party Hat', draw: party },
    tophat: { label: 'Top Hat', draw: topHat },
    santa: { label: 'Santa Hat', draw: santaHat },
    witch: { label: 'Witch Hat', draw: witchHat },
    beanie: { label: 'Beanie', draw: beanie },
    headphones: { label: 'Headphones', draw: headphones },
    flowercrown: { label: 'Flower Crown', draw: flowerCrown },
    bow: { label: 'Bow', draw: bow },
  };

  const GLASSES = {
    none: { label: 'None' },
    round: { label: 'Round', draw: roundGlasses },
    shades: { label: 'Sunglasses', draw: sunglasses },
  };

  const ITEMS = {
    none: { label: 'None' },
    coffee: { label: 'Coffee', draw: coffeeMug, after: coffeeSteam },
    balloon: { label: 'Balloon', draw: balloon, after: balloonString },
    flower: { label: 'Flower', draw: flower, after: flowerStem },
    wand: { label: 'Wand', draw: wandStar, after: wandShaft },
  };

  const DEFAULTS = { hat: 'none', glasses: 'none', item: 'none' };

  const TABLES = { hat: HATS, glasses: GLASSES, item: ITEMS };

  function options(table) {
    return Object.keys(table).map((id) => ({ id, label: table[id].label }));
  }

  /** Normalises a stored selection, dropping ids that no longer exist. */
  function sanitize(acc) {
    const a = Object.assign({}, DEFAULTS, acc || {});
    Object.keys(TABLES).forEach((slot) => {
      if (!TABLES[slot][a[slot]]) a[slot] = 'none';
    });
    return a;
  }

  /**
   * Paints the equipped set onto the current frame. Call from a character's
   * draw() after its own art and before the mirror pass.
   */
  function draw(state, anchors) {
    const acc = state.acc;
    if (!acc || !anchors) return;

    const hat = HATS[acc.hat];
    const glasses = GLASSES[acc.glasses];
    // The clipboard catch is rendered in the same hand, so one has to yield.
    const item = state.holding ? null : ITEMS[acc.item];

    const wantsHat = hat && hat.draw && anchors.hat;
    const wantsGlasses = glasses && glasses.draw && anchors.eyeL && anchors.eyeR;
    const wantsItem = item && item.draw && anchors.hand;
    if (!wantsHat && !wantsGlasses && !wantsItem) return;

    // The slots are independent - a hat, glasses and a held item are all worn
    // at once. They differ only in how they meet the outline pass.

    // Chunky shapes go through the stamp together, so a hat and a mug outline
    // as one silhouette rather than boxing each other in.
    if (wantsHat || wantsItem) {
      D.stamp(() => {
        if (wantsItem) item.draw(anchors.hand.x, anchors.hand.y);
        if (wantsHat) hat.draw(anchors.hat.x, anchors.hat.y, anchors.hat.hw);
      }, OUT);
    }

    // Thin details afterwards: steam, a balloon string, a wand shaft. One pixel
    // wide, so the outline would eat them whole.
    if (wantsItem && item.after) item.after(anchors.hand.x, anchors.hand.y);
    if (wantsGlasses) glasses.draw(anchors.eyeL, anchors.eyeR);
  }

  global.LymoAccessories = {
    draw,
    sanitize,
    DEFAULTS,
    slots: [
      { key: 'hat', label: 'Hat', options: options(HATS) },
      { key: 'glasses', label: 'Glasses', options: options(GLASSES) },
      { key: 'item', label: 'Held item', options: options(ITEMS) },
    ],
  };
}(window));
