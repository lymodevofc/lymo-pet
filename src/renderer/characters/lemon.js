/*
 * Lemon - the original LymoPet character.
 *
 * A procedurally drawn pixel-art lemon: ellipse body with end nubs, a traced
 * outline, stubby limbs and a swappable expression. Poses come from
 * LymoDraw.poseFor(), so this file only decides what the character looks like.
 */
(function (global) {
  const D = global.LymoDraw;
  const { px, rect } = D;

  const GRID = 48;
  const CX = 24;        // body centre x
  const CY = 25;        // body centre y
  const RX = 13;        // body radius x
  const RY = 12;        // body radius y
  const FEET = 40;      // baseline the pet stands on

  // Region of the grid the pet actually occupies - used for mouse hit testing.
  const HIT = { x: 6, y: 8, w: 36, h: 33 };

  const C = {
    outline: [88, 58, 10, 255],
    body: [255, 214, 59, 255],
    shade: [226, 168, 30, 255],
    light: [255, 246, 180, 255],
    dark: [58, 40, 12, 255],
    white: [255, 255, 255, 255],
    leaf: [106, 168, 58, 255],
    stem: [124, 86, 28, 255],
    blush: [247, 145, 118, 255],
  };

  const mask = new Uint8Array(GRID * GRID);

  /** Fills `mask` with the lemon silhouette, then paints it with an outline. */
  function drawBody(o) {
    mask.fill(0);
    const cy = CY + o.dy;
    const rx = RX * o.sx;
    const ry = RY * o.sy;

    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        const nx = (x + 0.5 - CX) / rx;
        const ny = (y + 0.5 - cy) / ry;
        if (nx * nx + ny * ny <= 1) mask[y * GRID + x] = 1;
      }
    }
    // The two little nubs at the ends of a lemon. 3x3 so the middle pixel keeps
    // its body colour instead of being swallowed by the outline pass.
    const nubL = Math.round(CX - rx) - 1;
    const nubR = Math.round(CX + rx) - 1;
    for (let j = -1; j <= 1; j++) {
      for (let i = 0; i < 3; i++) {
        mask[(cy + j) * GRID + nubL + i] = 1;
        mask[(cy + j) * GRID + nubR + i] = 1;
      }
    }

    // Fill: base colour, shaded underside, soft highlight up on the left.
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if (!mask[y * GRID + x]) continue;
        const nx = (x + 0.5 - CX) / rx;
        const ny = (y + 0.5 - cy) / ry;
        const d = nx * nx + ny * ny;
        let c = C.body;
        if (ny > 0.25 && d > 0.42) c = C.shade;
        const hx = (x - (CX - 6)) / 3.2;
        const hy = (y - (cy - 8)) / 2.2;
        if (hx * hx + hy * hy <= 1) c = C.light;
        px(x, y, c);
      }
    }

    // Outline: any body pixel with an empty 4-neighbour.
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if (!mask[y * GRID + x]) continue;
        if (!mask[(y - 1) * GRID + x] || !mask[(y + 1) * GRID + x]
          || !mask[y * GRID + x - 1] || !mask[y * GRID + x + 1]) px(x, y, C.outline);
      }
    }

    // Stem and leaf.
    const topY = Math.round(cy - ry);
    rect(CX - 1, topY - 3, 2, 3, C.stem);
    rect(CX + 1, topY - 4, 3, 1, C.leaf);
    rect(CX + 2, topY - 5, 3, 1, C.leaf);
    px(CX + 4, topY - 4, C.leaf);
  }

  // ------------------------------------------------------------------ face

  function drawEye(x, y, kind) {
    switch (kind) {
      case 'closed':
        rect(x, y + 1, 3, 1, C.dark);
        break;
      case 'happy': // ^
        px(x, y + 1, C.dark); px(x + 1, y, C.dark); px(x + 2, y + 1, C.dark);
        px(x + 1, y + 1, C.dark);
        break;
      case 'sleep': // gentle downward curve
        px(x, y, C.dark); px(x + 1, y + 1, C.dark); px(x + 2, y, C.dark);
        break;
      case 'wide':
        rect(x, y - 1, 3, 4, C.dark);
        rect(x, y - 1, 1, 1, C.white);
        break;
      default: // open
        rect(x, y, 2, 3, C.dark);
        px(x, y, C.white);
    }
  }

  function drawMouth(x, y, kind) {
    switch (kind) {
      case 'smile':
        px(x, y, C.dark); px(x + 1, y + 1, C.dark);
        px(x + 2, y + 1, C.dark); px(x + 3, y, C.dark);
        break;
      case 'open':
        rect(x, y, 4, 2, C.dark);
        px(x, y, C.body); px(x + 3, y, C.body);
        px(x + 1, y + 2, C.dark); px(x + 2, y + 2, C.dark);
        break;
      case 'yawn':
        rect(x - 1, y - 1, 6, 5, C.dark);
        px(x - 1, y - 1, C.body); px(x + 4, y - 1, C.body);
        px(x - 1, y + 3, C.body); px(x + 4, y + 3, C.body);
        rect(x + 1, y + 2, 2, 1, C.blush); // tongue
        break;
      case 'flat':
        rect(x, y + 1, 3, 1, C.dark);
        break;
      case 'o':
        rect(x + 1, y, 2, 2, C.dark);
        break;
      default:
        break;
    }
  }

  function drawFace(cy, pose) {
    const ey = cy - 4;
    drawEye(CX - 7, ey, pose.eyes);
    drawEye(CX + 4, ey, pose.eyes);
    drawMouth(CX - 2, cy + 2, pose.mouth);
    if (pose.blush) {
      rect(CX - 11, cy, 2, 2, C.blush);
      rect(CX + 9, cy, 2, 2, C.blush);
    }
  }

  // ------------------------------------------------------- arms and legs

  function drawArm(x, y, w, capLeft) {
    rect(x, y, w, 3, C.body);
    rect(x, y, w, 1, C.outline);        // top
    rect(x, y + 2, w, 1, C.outline);    // underside
    rect(capLeft ? x : x + w - 1, y, 1, 3, C.outline); // hand end
    px(capLeft ? x + 1 : x + w - 2, y + 1, C.light);   // tiny highlight
  }

  function drawArms(cy, la, ra) {
    const y = cy + 4;
    // Raised arms reach further out, otherwise the narrower top of the body
    // would swallow them entirely.
    const ol = Math.max(0, Math.round(-la * 0.5));
    const or = Math.max(0, Math.round(-ra * 0.5));
    drawArm(CX - RX - 2 - ol, y + la, 4 + ol, true);
    drawArm(CX + RX - 2, y + ra, 4 + or, false);
  }

  /**
   * Legs are drawn before the body so the hip end is tucked underneath it;
   * `len` is the visible length below the body.
   */
  function drawLeg(x, top, len) {
    if (len <= 0) return;
    const total = len + 4;
    rect(x, top - 4, 3, total, C.stem);
    rect(x, top - 4, 1, total, C.outline);
    rect(x - 1, top + len - 1, 5, 1, C.outline); // foot
  }

  // ------------------------------------------------------------- accessories

  /**
   * Where cosmetics attach for this pose. The lemon has no separate head, so
   * hats ride the top of the body ellipse and follow its squash and stretch.
   */
  function anchors(cy, pose) {
    const rx = RX * pose.sx;
    const ry = RY * pose.sy;
    // Matches the outward shift drawArms() gives a raised arm.
    const armOut = Math.max(0, Math.round(-pose.ra * 0.5));
    return {
      hat: { x: CX, y: Math.round(cy - ry), hw: rx },
      eyeL: { x: CX - 7, y: cy - 4 },
      eyeR: { x: CX + 4, y: cy - 4 },
      hand: { x: CX + RX - 1 + armOut, y: cy + 5 + pose.ra },
    };
  }

  // ------------------------------------------------------------------ draw

  function draw(ctx, state) {
    D.begin(ctx, GRID);
    const pose = D.poseFor(state);
    const cy = CY + pose.dy;

    // Limbs go down first so the body silhouette paints over their inner ends
    // and keeps a clean outline.
    const legTop = Math.round(cy + RY * pose.sy * 0.86);
    drawLeg(CX - 7 + pose.legDx, legTop, pose.legLeft);
    drawLeg(CX + 3 + pose.legDx, legTop, pose.legRight);
    drawArms(cy, pose.la, pose.ra);
    drawBody(pose);
    drawFace(cy, pose);
    global.LymoAccessories.draw(state, anchors(cy, pose));

    if (state.dir === -1) D.mirror();
    D.overlays(state, { cx: CX, faceY: cy, itemY: cy + 2 });
    D.blit(ctx);
  }

  global.LymoCharacters.register('lemon', {
    label: 'Lemon',
    GRID,
    CX,
    HIT,
    FEET,
    // Half the silhouette's width (body plus its nub), which is what has to
    // line up with a screen edge when the pet climbs.
    BODY_HALF: RX + 2,
    draw,
  });
}(window));
