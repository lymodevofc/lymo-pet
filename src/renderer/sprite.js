/*
 * sprite.js - shared pixel-art toolkit and the character registry.
 *
 * Every character paints into one reusable ImageData buffer, one pixel at a
 * time, and is blitted with putImageData - so nothing is ever anti-aliased.
 * The pose table lives here too, which is what lets a character be swapped
 * without the state machine knowing: `poseFor(state)` turns an animation name
 * plus its progress into the same posture knobs for everyone.
 */
(function (global) {
  let img = null;
  let data = null;
  let grid = 0;

  // ------------------------------------------------------------- buffer

  /** Starts a frame: allocates (once) and clears the buffer. */
  function begin(ctx, size) {
    if (!img || grid !== size) {
      img = ctx.createImageData(size, size);
      data = img.data;
      grid = size;
    }
    data.fill(0);
  }

  function px(x, y, c, alpha) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= grid || y >= grid) return;
    const at = y * grid + x;
    const i = at * 4;
    const a = alpha === undefined ? c[3] : alpha;
    data[i] = c[0];
    data[i + 1] = c[1];
    data[i + 2] = c[2];
    data[i + 3] = a;
    // While a stamp is open, record what it painted. See stamp() for why the
    // shape has to be tracked as it is drawn rather than worked out afterwards.
    if (collecting && a > 0) stampMask[at] = 1;
  }

  function opaque(x, y) {
    if (x < 0 || y < 0 || x >= grid || y >= grid) return false;
    return data[(y * grid + x) * 4 + 3] > 0;
  }

  function rect(x, y, w, h, c, alpha) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(x + i, y + j, c, alpha);
  }

  /** Solid ellipse; `shade` may return a colour per pixel or a flat colour. */
  function ellipse(cx, cy, rx, ry, shade) {
    const x0 = Math.floor(cx - rx) - 1, x1 = Math.ceil(cx + rx) + 1;
    const y0 = Math.floor(cy - ry) - 1, y1 = Math.ceil(cy + ry) + 1;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const nx = (x + 0.5 - cx) / rx;
        const ny = (y + 0.5 - cy) / ry;
        const d = nx * nx + ny * ny;
        if (d > 1) continue;
        const c = typeof shade === 'function' ? shade(x, y, d) : shade;
        if (c) px(x, y, c);
      }
    }
  }

  /** Traces the silhouette of everything drawn so far in `colour`. */
  function outline(colour) {
    const edge = [];
    for (let y = 0; y < grid; y++) {
      for (let x = 0; x < grid; x++) {
        if (!opaque(x, y)) continue;
        if (!opaque(x, y - 1) || !opaque(x, y + 1)
          || !opaque(x - 1, y) || !opaque(x + 1, y)) edge.push(x, y);
      }
    }
    for (let i = 0; i < edge.length; i += 2) px(edge[i], edge[i + 1], colour);
  }

  function mirror() {
    for (let y = 0; y < grid; y++) {
      const row = y * grid * 4;
      for (let x = 0; x < grid / 2; x++) {
        const a = row + x * 4;
        const b = row + (grid - 1 - x) * 4;
        for (let k = 0; k < 4; k++) {
          const t = data[a + k];
          data[a + k] = data[b + k];
          data[b + k] = t;
        }
      }
    }
  }

  function blit(ctx) { ctx.putImageData(img, 0, 0); }

  /**
   * Runs `fn` and traces an outline around the shape it drew, leaving
   * everything drawn before it untouched. Accessories use this so a hat gets
   * the same hard edge as the body without re-outlining the whole character.
   *
   * `stampMask` records the pixels `fn` painted, which px() fills in as it
   * goes. The obvious cheaper test - "opaque now but transparent before" -
   * is wrong: where a hat sits over the head, those pixels were already
   * opaque, so the hat's own brim would not count as part of it. The traced
   * boundary then ran between the part of the hat above the body and the part
   * over it, which is the body's silhouette - a dark line straight through the
   * middle of the hat.
   */
  let stampMask = null;
  let collecting = false;

  function stamp(fn, colour) {
    const n = grid * grid;
    if (!stampMask || stampMask.length !== n) stampMask = new Uint8Array(n);
    stampMask.fill(0);

    collecting = true;
    try {
      fn();
    } finally {
      // The outline below is painted through px() too, and must not be
      // collected as part of the shape it is tracing.
      collecting = false;
    }

    const drawn = (x, y) => {
      if (x < 0 || y < 0 || x >= grid || y >= grid) return false;
      return stampMask[y * grid + x] === 1;
    };

    const edge = [];
    for (let y = 0; y < grid; y++) {
      for (let x = 0; x < grid; x++) {
        if (!drawn(x, y)) continue;
        if (!drawn(x, y - 1) || !drawn(x, y + 1)
          || !drawn(x - 1, y) || !drawn(x + 1, y)) edge.push(x, y);
      }
    }
    for (let i = 0; i < edge.length; i += 2) px(edge[i], edge[i + 1], colour);
  }

  // ------------------------------------------------------------- poses

  /**
   * The shared posture table. Returns:
   *   dy, sx, sy      body offset and squash/stretch
   *   eyes, mouth     expression keys every character implements
   *   blush           cheeks on/off
   *   la, ra          arm offsets, negative = raised
   *   legLeft/Right   visible leg length, 0 = sitting
   *   legDx           horizontal step offset
   */
  function poseFor(state) {
    const p = state.phase || 0;
    const t = state.t || 0;
    const pose = {
      dy: 0, sx: 1, sy: 1,
      eyes: 'open', mouth: 'smile', blush: false,
      la: 0, ra: 0, legLeft: 5, legRight: 5, legDx: 0,
    };

    switch (state.anim) {
      case 'walk': {
        const s = Math.sin(p * Math.PI * 2);
        pose.dy = Math.abs(s) > 0.5 ? -1 : 0;
        pose.legLeft = 5 - Math.round(2 * Math.max(0, s));
        pose.legRight = 5 - Math.round(2 * Math.max(0, -s));
        pose.legDx = Math.round(s);
        pose.la = Math.round(-s);
        pose.ra = Math.round(s);
        break;
      }
      case 'jump': {
        // Squash on take-off and landing, stretch at the top of the arc.
        const up = Math.sin(p * Math.PI);
        const land = (p < 0.12 || p > 0.88);
        pose.sy = 1 + 0.10 * up - (land ? 0.12 : 0);
        pose.sx = 1 - 0.08 * up + (land ? 0.10 : 0);
        pose.la = -4; pose.ra = -4;
        pose.legLeft = 3; pose.legRight = 3;
        pose.eyes = 'happy';
        pose.mouth = 'open';
        break;
      }
      case 'fall':
        pose.la = -5; pose.ra = -5;
        pose.legLeft = 4; pose.legRight = 4;
        pose.eyes = 'wide';
        pose.mouth = 'o';
        break;
      case 'drag':
        pose.sy = 1.05; pose.sx = 0.96;
        pose.la = -5; pose.ra = -5;
        pose.legLeft = 6; pose.legRight = 6;
        pose.eyes = 'wide';
        pose.mouth = 'o';
        break;
      case 'climb': {
        const s = Math.sin(p * Math.PI * 2);
        pose.la = -6 + Math.round(2 * s);
        pose.ra = -6 - Math.round(2 * s);
        pose.legLeft = 3 + Math.round(s);
        pose.legRight = 3 - Math.round(s);
        pose.mouth = 'flat';
        break;
      }
      case 'hang':
        pose.la = -7; pose.ra = -7;
        pose.legLeft = 6; pose.legRight = 6;
        pose.dy = 1;
        pose.eyes = state.blink ? 'closed' : 'open';
        break;
      case 'yawn': {
        // wind up, wide open, settle
        const open = p < 0.2 ? p / 0.2 : (p > 0.8 ? (1 - p) / 0.2 : 1);
        pose.eyes = open > 0.4 ? 'closed' : 'open';
        pose.mouth = open > 0.4 ? 'yawn' : 'open';
        pose.dy = Math.round(open);
        pose.sy = 1 + 0.04 * open;
        pose.la = -Math.round(3 * open);
        pose.ra = -Math.round(3 * open);
        break;
      }
      case 'sleep':
        pose.dy = 5 + (Math.sin(t * 1.6) > 0 ? 0 : 1);  // slow breathing
        pose.sx = 1.05; pose.sy = 0.95;
        pose.eyes = 'sleep';
        pose.mouth = 'flat';
        pose.la = 2; pose.ra = 2;
        pose.legLeft = 0; pose.legRight = 0;
        break;
      case 'sit':
        pose.dy = 5; pose.sx = 1.05; pose.sy = 0.95;
        pose.la = 2; pose.ra = 2;
        pose.legLeft = 0; pose.legRight = 0;
        break;
      case 'happy': {
        const b = Math.abs(Math.sin(p * Math.PI * 3));
        pose.dy = -Math.round(2 * b);
        pose.sy = 1 + 0.06 * b;
        pose.eyes = 'happy';
        pose.mouth = 'open';
        pose.blush = true;
        pose.la = -6; pose.ra = -6;
        pose.legLeft = 4; pose.legRight = 4;
        break;
      }
      case 'catch': {
        const reach = Math.sin(Math.min(1, p) * Math.PI);
        pose.la = -7;
        pose.ra = -7 - Math.round(2 * reach);
        pose.eyes = 'wide';
        pose.mouth = 'open';
        pose.legLeft = 4; pose.legRight = 4;
        pose.dy = -Math.round(reach);
        break;
      }
      default: { // idle
        const breathe = Math.sin(t * 2) > 0 ? 0 : 1;
        pose.dy = breathe;
        pose.sy = 1 - 0.015 * breathe;
        pose.eyes = state.blink ? 'closed' : 'open';
        break;
      }
    }
    return pose;
  }

  // -------------------------------------------------- quadruped poses

  /**
   * The four-legged equivalent of poseFor(). Same job - turn an animation name
   * and its progress into posture knobs - but for an animal built side-on with
   * a head out front, four legs and a tail, so none of the biped table's
   * arms-and-two-legs vocabulary applies.
   *
   * Legs are ordered [backFar, frontFar, backNear, frontNear]. Each has a
   * `lift` (pixels off the ground) and a `dx` (stride offset). The gait is
   * diagonal, which is what a real cat or dog does at a walk: the near front
   * paw swings with the far back paw, and vice versa. Getting that pairing
   * wrong is the difference between a walk and a hobble.
   *
   *   dy, sx, sy    body offset and squash/stretch
   *   headDx/Dy     head offset, for bobbing and craning
   *   ears          -1 flat back, 0 neutral, 1 perked
   *   tail          0 tucked .. 1 held high
   *   tailWag       -1..1 sideways sway
   *   frontUp       0..1 front paws lifted off the ground
   *   sitting       back end down, front legs straight
   *   lying         whole body down, legs tucked
   *   eyes, mouth, blush   same expression keys the biped uses
   */
  function poseQuadFor(state) {
    const p = state.phase || 0;
    const t = state.t || 0;

    const leg = (lift, dx) => ({ lift: lift || 0, dx: dx || 0 });
    const pose = {
      dy: 0, sx: 1, sy: 1,
      headDx: 0, headDy: 0,
      ears: 0, tail: 0.5, tailWag: 0,
      frontUp: 0, sitting: false, lying: false,
      eyes: 'open', mouth: 'smile', blush: false,
      legs: [leg(), leg(), leg(), leg()],
    };

    switch (state.anim) {
      case 'walk': {
        const s = Math.sin(p * Math.PI * 2);
        const c = Math.cos(p * Math.PI * 2);
        const lift = 2;
        const stride = 2;
        // Diagonal pairs: (frontNear, backFar) and (frontFar, backNear).
        pose.legs = [
          leg(Math.max(0, s) * lift, Math.round(c * stride)),        // backFar
          leg(Math.max(0, -s) * lift, Math.round(-c * stride)),      // frontFar
          leg(Math.max(0, -s) * lift, Math.round(-c * stride)),      // backNear
          leg(Math.max(0, s) * lift, Math.round(c * stride)),        // frontNear
        ];
        pose.dy = Math.abs(s) > 0.6 ? -1 : 0;
        pose.headDy = Math.round(-Math.abs(s) * 0.6);
        pose.tail = 0.9;
        pose.tailWag = s * 0.6;
        break;
      }

      case 'jump': {
        const up = Math.sin(p * Math.PI);
        const land = (p < 0.12 || p > 0.88);
        pose.sy = 1 + 0.10 * up - (land ? 0.12 : 0);
        pose.sx = 1 - 0.08 * up + (land ? 0.10 : 0);
        // Legs tucked up under the body at the top of the arc.
        pose.legs = [leg(3 * up + 1), leg(3 * up + 1), leg(3 * up + 1), leg(3 * up + 1)];
        pose.ears = -1;
        pose.tail = 1;
        pose.headDy = -1;
        pose.eyes = 'happy';
        pose.mouth = 'open';
        break;
      }

      case 'fall':
        pose.legs = [leg(2, -2), leg(2, 2), leg(3, -2), leg(3, 2)];   // splayed
        pose.ears = -1;
        pose.tail = 1;
        pose.eyes = 'wide';
        pose.mouth = 'o';
        break;

      case 'drag':
        pose.sy = 1.06; pose.sx = 0.96;
        pose.legs = [leg(-2, 0), leg(-2, 0), leg(-2, 0), leg(-2, 0)];  // dangling
        pose.ears = -1;
        pose.tail = 0.1;
        pose.eyes = 'wide';
        pose.mouth = 'o';
        pose.headDy = 1;
        break;

      case 'climb': {
        // Clinging to a wall: legs reach out and paw alternately.
        const s = Math.sin(p * Math.PI * 2);
        pose.legs = [
          leg(1 + Math.max(0, s) * 2, 3),
          leg(1 + Math.max(0, -s) * 2, 3),
          leg(1 + Math.max(0, -s) * 2, 4),
          leg(1 + Math.max(0, s) * 2, 4),
        ];
        pose.ears = -1;
        pose.tail = 0.15;
        pose.mouth = 'flat';
        pose.headDy = -1;
        break;
      }

      case 'hang':
        pose.legs = [leg(0, 3), leg(0, 3), leg(0, 4), leg(0, 4)];
        pose.dy = 1;
        pose.ears = -1;
        pose.tail = 0.1;
        pose.eyes = state.blink ? 'closed' : 'open';
        break;

      case 'yawn': {
        const open = p < 0.2 ? p / 0.2 : (p > 0.8 ? (1 - p) / 0.2 : 1);
        pose.sitting = true;
        pose.eyes = open > 0.4 ? 'closed' : 'open';
        pose.mouth = open > 0.4 ? 'yawn' : 'open';
        pose.headDy = -Math.round(2 * open);    // head tips back
        pose.ears = -Math.round(open);
        pose.tail = 0.3;
        break;
      }

      case 'sit':
        pose.sitting = true;
        pose.dy = 2;
        pose.tail = 0.25;
        pose.tailWag = Math.sin(t * 1.4) * 0.4;
        break;

      case 'sleep':
        pose.lying = true;
        pose.dy = 6 + (Math.sin(t * 1.6) > 0 ? 0 : 1);   // slow breathing
        pose.sx = 1.08; pose.sy = 0.9;
        pose.eyes = 'sleep';
        pose.mouth = 'flat';
        pose.ears = -1;
        pose.tail = 0;
        pose.headDy = 2;
        break;

      case 'happy': {
        const b = Math.abs(Math.sin(p * Math.PI * 3));
        pose.dy = -Math.round(2 * b);
        pose.sy = 1 + 0.06 * b;
        pose.legs = [leg(b * 2), leg(b * 2), leg(b * 2), leg(b * 2)];
        pose.ears = 1;
        pose.tail = 1;
        pose.tailWag = Math.sin(t * 14) * 0.9;    // enthusiastic wagging
        pose.eyes = 'happy';
        pose.mouth = 'open';
        pose.blush = true;
        pose.headDy = -Math.round(b);
        break;
      }

      case 'catch': {
        const reach = Math.sin(Math.min(1, p) * Math.PI);
        pose.sitting = true;
        pose.frontUp = 0.6 + 0.4 * reach;        // up on the back legs, pawing
        pose.dy = -Math.round(reach);
        pose.ears = 1;
        pose.tail = 0.8;
        pose.eyes = 'wide';
        pose.mouth = 'open';
        break;
      }

      default: { // idle
        const breathe = Math.sin(t * 2) > 0 ? 0 : 1;
        pose.dy = breathe;
        pose.sy = 1 - 0.015 * breathe;
        // Held high enough to clear the body - a tail sunk into the rump just
        // reads as a missing tail.
        pose.tail = 0.85;
        pose.tailWag = Math.sin(t * 1.1) * 0.5;
        pose.eyes = state.blink ? 'closed' : 'open';
        // An ear flicks now and then, which is most of what makes it read alive.
        pose.ears = (t % 7) < 0.25 ? 1 : 0;
        break;
      }
    }
    return pose;
  }

  // -------------------------------------------------------- decorations

  const WHITE = [255, 255, 255, 255];
  const OUT = [40, 30, 45, 255];
  const PAPER = [244, 244, 236, 255];
  const INK = [120, 130, 150, 255];
  const PHOTO = [110, 190, 235, 255];
  const PHOTO_SUN = [255, 226, 92, 255];
  const FRAME = [70, 80, 100, 255];
  const LEAF = [106, 168, 58, 255];

  const Z_GLYPH = ['11111', '....1', '..11.', '.1...', '11111'];

  function drawZ(x, y, alpha) {
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        if (Z_GLYPH[r][c] === '1') px(x + c, y + r, WHITE, alpha);
      }
    }
  }

  function drawSparkle(x, y, alpha) {
    px(x, y - 1, WHITE, alpha);
    px(x, y + 1, WHITE, alpha);
    px(x - 1, y, WHITE, alpha);
    px(x + 1, y, WHITE, alpha);
    px(x, y, WHITE, alpha);
  }

  const ENVELOPE = [236, 232, 220, 255];
  const ENVELOPE_SHADE = [198, 192, 176, 255];
  const SEAL = [214, 74, 82, 255];

  /**
   * Paints a small pattern. '.' leaves the pixel alone; every other character
   * is looked up in `pal`. Authoring the carried icons this way rather than as
   * a pile of rect() calls means the shape is visible in the source, which at
   * nine pixels across matters more than it sounds.
   */
  function art(x, y, rows, pal) {
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < row.length; c++) {
        const colour = pal[row[c]];
        if (colour) px(x + c, y + r, colour);
      }
    }
  }

  // ------------------------------------------------------- carried items

  /*
   * What the pet holds after a catch. Every icon is authored as a solid shape
   * with no outline of its own: overlays() runs the chosen one through stamp(),
   * so they all get the same hard edge for free and none of them has to
   * hand-place a border.
   */
  const ICON = {
    paper: PAPER,
    ink: INK,
    photo: PHOTO,
    sun: PHOTO_SUN,
    frame: FRAME,
    leaf: LEAF,
    env: ENVELOPE,
    envShade: ENVELOPE_SHADE,
    seal: SEAL,
    cup: [246, 246, 242, 255],
    lid: [186, 92, 62, 255],
    sleeve: [154, 104, 62, 255],
    book: [196, 72, 72, 255],
    spine: [140, 44, 44, 255],
    title: [255, 214, 90, 255],
    note: [86, 74, 132, 255],
    heart: [230, 78, 104, 255],
    star: [255, 206, 64, 255],
    gift: [92, 152, 212, 255],
    ribbon: [246, 246, 242, 255],
  };

  const CARRY = {
    doc: {
      label: 'Document',
      rows: [
        'PPPPPPP',
        'PPPPPPP',
        'PIIIIIP',
        'PPPPPPP',
        'PIIIIIP',
        'PPPPPPP',
        'PIIIPPP',
        'PPPPPPP',
        'PIIIIIP',
        'PPPPPPP',
      ],
      pal: { P: ICON.paper, I: ICON.ink },
    },
    photo: {
      label: 'Photo',
      rows: [
        'FFFFFFFFF',
        'FSSHHHHHF',
        'FSSHHHHHF',
        'FHHHHLHHF',
        'FHHHLLLHF',
        'FHHLLLLLF',
        'FLLLLLLLF',
        'FFFFFFFFF',
      ],
      pal: { F: ICON.frame, H: ICON.photo, S: ICON.sun, L: ICON.leaf },
    },
    envelope: {
      label: 'Envelope',
      rows: [
        'EEEEEEEEEE',
        'SEEEEEEEES',
        'ESEEEEEESE',
        'EESEEEESEE',
        'EEESEESEEE',
        'EEEERREEEE',
        'EEEEEEEEEE',
      ],
      pal: { E: ICON.env, S: ICON.envShade, R: ICON.seal },
    },
    coffee: {
      label: 'Coffee',
      rows: [
        'LLLLLLLLL',
        'LLLLLLLLL',
        '.CCCCCCC.',
        '.CCCCCCC.',
        '.CSSSSSC.',
        '.CSSSSSC.',
        '.CCCCCCC.',
        '..CCCCC..',
        '..CCCCC..',
      ],
      pal: { L: ICON.lid, C: ICON.cup, S: ICON.sleeve },
    },
    book: {
      label: 'Book',
      rows: [
        'SSBBBBBBP',
        'SSBBBBBBP',
        'SSBTTTTBP',
        'SSBBBBBBP',
        'SSBTTTBBP',
        'SSBBBBBBP',
        'SSBBBBBBP',
        'SSBBBBBBP',
      ],
      pal: { S: ICON.spine, B: ICON.book, T: ICON.title, P: ICON.paper },
    },
    note: {
      label: 'Music',
      rows: [
        '....NN.',
        '....NNN',
        '....NNN',
        '....NN.',
        '....NN.',
        '....NN.',
        '....NN.',
        '.NNNNN.',
        'NNNNNN.',
        'NNNNNN.',
        '.NNNN..',
      ],
      pal: { N: ICON.note },
    },
    heart: {
      label: 'Heart',
      rows: [
        '.HH.HH.',
        'HHHHHHH',
        'HHHHHHH',
        '.HHHHH.',
        '..HHH..',
        '...H...',
      ],
      pal: { H: ICON.heart },
    },
    star: {
      label: 'Star',
      rows: [
        '....S....',
        '...SSS...',
        'SSSSSSSSS',
        '.SSSSSSS.',
        '..SSSSS..',
        '..SS.SS..',
        '.SS...SS.',
      ],
      pal: { S: ICON.star },
    },
    gift: {
      label: 'Gift',
      rows: [
        '..R...R..',
        '...RRR...',
        'GGGGRGGGG',
        'GGGGRGGGG',
        '.GGGRGGG.',
        '.GGGRGGG.',
        '.GGGRGGG.',
        '.GGGRGGG.',
        '.GGGGGGG.',
      ],
      pal: { G: ICON.gift, R: ICON.ribbon },
    },
  };

  /** Ids of everything the pet can be given to hold. */
  function carryIds() { return Object.keys(CARRY); }

  function drawCarry(id, x, y) {
    const icon = CARRY[id] || CARRY.doc;
    // One stamp per icon, so each gets the same silhouette edge as the sprite.
    stamp(() => art(x, y, icon.rows, icon.pal), OUT);
  }

  /**
   * Zzz, sparkles and the carried item. Drawn after the character has been
   * mirrored, so glyphs never come out backwards.
   *
   * anchors: { cx, faceY, itemY, headX?, itemX? }
   *
   * headX and itemX default to cx, which is right for a character whose head
   * is over its middle. A quadruped's head is out at the front, so it passes
   * them separately - otherwise it sleeps with the Zzz drifting off its ribs
   * and carries its dinner behind its own shoulder. Both are given already
   * flipped for the current facing, because this runs after the mirror.
   */
  function overlays(state, anchors) {
    const t = state.t || 0;
    const p = state.phase || 0;
    const { cx, faceY, itemY } = anchors;
    const headX = anchors.headX === undefined ? cx : anchors.headX;
    const itemX = anchors.itemX === undefined ? cx : anchors.itemX;

    if (state.anim === 'sleep') {
      for (let i = 0; i < 2; i++) {
        const q = ((t * 0.28) + i / 2) % 1;
        const a = Math.round(255 * Math.sin(q * Math.PI));
        if (a > 8) drawZ(headX + 6 + Math.round(q * 8), Math.round(faceY - 10 - q * 16), a);
      }
    }

    if (state.anim === 'happy' || state.anim === 'catch') {
      for (let i = 0; i < 4; i++) {
        const q = (p * 1.4 + i / 4) % 1;
        const a = Math.round(255 * (1 - q));
        const ang = (i / 4) * Math.PI * 2 + p * 2;
        drawSparkle(
          Math.round(cx + Math.cos(ang) * (12 + q * 8)),
          Math.round(faceY - 4 + Math.sin(ang) * (10 + q * 6)),
          a,
        );
      }
    }

    if (state.holding && state.anim !== 'sleep' && state.anim !== 'catch') {
      const x = state.dir === 1 ? itemX + 8 : itemX - 18;
      drawCarry(state.holding, x, itemY);
    }
  }

  // ------------------------------------------------------------- shadow

  /**
   * The blob under the pet, painted straight onto its own small canvas with
   * integer fillRects rather than through the shared buffer - it lives at the
   * surface, not on the sprite, so it needs a canvas of its own that stays put
   * while the pet leaps away from it.
   *
   * `rx`/`ry` are radii in device pixels and `alpha` fades the whole thing;
   * the caller shrinks and fades it as the pet climbs away from the ground.
   */
  function shadow(ctx, rx, ry, alpha) {
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (rx < 1 || ry < 0.5 || alpha <= 0.01) return;

    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = `rgba(20, 16, 28, ${Math.min(0.55, alpha).toFixed(3)})`;

    // One fillRect per row keeps the edge stepped instead of anti-aliased.
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      const ny = (y + 0.5 - cy) / ry;
      const inside = 1 - ny * ny;
      if (inside <= 0) continue;
      const half = Math.round(rx * Math.sqrt(inside));
      if (half <= 0) continue;
      ctx.fillRect(Math.round(cx - half), y, half * 2, 1);
    }
  }

  // ---------------------------------------------------------- registry

  const characters = {};
  const order = [];

  function register(id, character) {
    characters[id] = Object.assign({ id }, character);
    if (order.indexOf(id) === -1) order.push(id);
  }

  /*
   * A character registered with `hidden: true` stays in the registry and keeps
   * working if you ask for it by name, but is not offered anywhere in the UI.
   * That is how a work-in-progress character is parked without deleting it -
   * and why get() falls back to the first visible one, so a settings file
   * still naming a hidden character does not leave the pet invisible.
   */
  function firstVisible() {
    const id = order.find((key) => !characters[key].hidden);
    return characters[id] || characters[order[0]];
  }

  function get(id) {
    const found = characters[id];
    return found && !found.hidden ? found : firstVisible();
  }

  function list() {
    return order
      .filter((id) => !characters[id].hidden)
      .map((id) => ({ id, label: characters[id].label }));
  }

  global.LymoDraw = {
    begin, px, rect, ellipse, outline, mirror, blit, stamp, art,
    poseFor, poseQuadFor, overlays, shadow,
    carryIds, drawCarry, CARRY,
  };
  global.LymoCharacters = { register, get, list };
}(window));
