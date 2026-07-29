/*
 * strawberry.js - the lemon's rig, a different fruit.
 *
 * Same two-legged build and the same shared pose table, so this file only
 * decides what it looks like: a red body that tapers to a point at the bottom
 * rather than an ellipse, a green calyx of leaves across the top instead of a
 * stem, and a scatter of seeds.
 */
(function (global) {
  const D = global.LymoDraw;
  const { px, rect } = D;

  const GRID = 48;
  const CX = 24;
  const CY = 24;
  const RX = 13;
  const RY = 13;
  const FEET = 40;

  const HIT = { x: 6, y: 7, w: 36, h: 34 };

  const C = {
    outline: [104, 22, 30, 255],
    body: [230, 58, 68, 255],
    shade: [186, 34, 48, 255],
    light: [255, 138, 138, 255],
    dark: [58, 20, 22, 255],
    white: [255, 255, 255, 255],
    leaf: [92, 168, 72, 255],
    leafDark: [58, 124, 48, 255],
    stem: [122, 84, 40, 255],
    seed: [255, 226, 150, 255],
    blush: [255, 150, 160, 255],
  };

  const mask = new Uint8Array(GRID * GRID);

  // Seeds, as offsets from the body centre in normalised units, so they stay
  // put on the fruit when it squashes and stretches.
  const SEEDS = [
    [-0.55, -0.30], [0.05, -0.42], [0.58, -0.26],
    [-0.30, 0.05], [0.32, 0.08],
    [-0.52, 0.38], [0.04, 0.34], [0.50, 0.40],
    [-0.20, 0.66], [0.26, 0.68],
  ];

  /**
   * A strawberry is an ellipse that narrows towards the bottom. Squaring the
   * vertical term below the middle is what pulls the silhouette into a point
   * instead of leaving it round like the lemon.
   */
  function bodyShape(x, y, cx, cy, rx, ry) {
    const ny = (y + 0.5 - cy) / ry;
    // Taper: the lower half loses width as it descends.
    const taper = ny > 0 ? 1 - 0.55 * ny * ny : 1 + 0.06 * ny;
    const nx = (x + 0.5 - cx) / (rx * Math.max(0.2, taper));
    return nx * nx + ny * ny;
  }

  function drawBody(o) {
    mask.fill(0);
    const cy = CY + o.dy;
    const rx = RX * o.sx;
    const ry = RY * o.sy;

    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if (bodyShape(x, y, CX, cy, rx, ry) <= 1) mask[y * GRID + x] = 1;
      }
    }

    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if (!mask[y * GRID + x]) continue;
        const d = bodyShape(x, y, CX, cy, rx, ry);
        const ny = (y + 0.5 - cy) / ry;
        let c = C.body;
        if (ny > 0.2 && d > 0.4) c = C.shade;
        const hx = (x - (CX - 6)) / 3.4;
        const hy = (y - (cy - 7)) / 2.4;
        if (hx * hx + hy * hy <= 1) c = C.light;
        px(x, y, c);
      }
    }

    // Seeds, skipped where the highlight is so they do not muddy it.
    SEEDS.forEach(([sx, sy]) => {
      const x = Math.round(CX + sx * rx * 0.82);
      const y = Math.round(cy + sy * ry * 0.82);
      if (mask[y * GRID + x]) px(x, y, C.seed);
    });

    // Outline: any body pixel with an empty 4-neighbour.
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if (!mask[y * GRID + x]) continue;
        if (!mask[(y - 1) * GRID + x] || !mask[(y + 1) * GRID + x]
          || !mask[y * GRID + x - 1] || !mask[y * GRID + x + 1]) px(x, y, C.outline);
      }
    }

    drawCalyx(Math.round(cy - ry));
  }

  /** The green crown of leaves, spread across the top of the fruit. */
  function drawCalyx(topY) {
    rect(CX - 1, topY - 4, 2, 4, C.stem);
    px(CX - 1, topY - 4, C.leafDark);

    // Five leaves fanning outwards, the outer ones shorter and darker.
    const leaves = [
      [-8, 1, 4], [-5, -1, 5], [-1, -2, 5], [3, -1, 5], [6, 1, 4],
    ];
    leaves.forEach(([dx, dy, w], i) => {
      const y = topY + dy;
      const outer = i === 0 || i === leaves.length - 1;
      rect(CX + dx, y, w, 2, outer ? C.leafDark : C.leaf);
      rect(CX + dx + 1, y + 2, Math.max(1, w - 2), 1, C.leafDark);
    });
  }

  // ------------------------------------------------------------------ face

  function drawEye(x, y, kind) {
    switch (kind) {
      case 'closed':
        rect(x, y + 1, 3, 1, C.dark);
        break;
      case 'happy':
        px(x, y + 1, C.dark); px(x + 1, y, C.dark);
        px(x + 2, y + 1, C.dark); px(x + 1, y + 1, C.dark);
        break;
      case 'sleep':
        px(x, y, C.dark); px(x + 1, y + 1, C.dark); px(x + 2, y, C.dark);
        break;
      case 'wide':
        rect(x, y - 1, 3, 4, C.dark);
        rect(x, y - 1, 1, 1, C.white);
        break;
      default:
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
        rect(x + 1, y + 2, 2, 1, C.blush);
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
    const ey = cy - 3;
    drawEye(CX - 7, ey, pose.eyes);
    drawEye(CX + 4, ey, pose.eyes);
    drawMouth(CX - 2, cy + 3, pose.mouth);
    if (pose.blush) {
      rect(CX - 11, cy + 1, 2, 2, C.blush);
      rect(CX + 9, cy + 1, 2, 2, C.blush);
    }
  }

  // ------------------------------------------------------- arms and legs

  function drawArm(x, y, w, capLeft) {
    rect(x, y, w, 3, C.body);
    rect(x, y, w, 1, C.outline);
    rect(x, y + 2, w, 1, C.outline);
    rect(capLeft ? x : x + w - 1, y, 1, 3, C.outline);
    px(capLeft ? x + 1 : x + w - 2, y + 1, C.light);
  }

  function drawArms(cy, la, ra) {
    const y = cy + 3;
    const ol = Math.max(0, Math.round(-la * 0.5));
    const or = Math.max(0, Math.round(-ra * 0.5));
    drawArm(CX - RX - 1 - ol, y + la, 4 + ol, true);
    drawArm(CX + RX - 3, y + ra, 4 + or, false);
  }

  function drawLeg(x, top, len) {
    if (len <= 0) return;
    const total = len + 4;
    rect(x, top - 4, 3, total, C.stem);
    rect(x, top - 4, 1, total, C.outline);
    rect(x - 1, top + len - 1, 5, 1, C.outline);
  }

  // ------------------------------------------------------------- accessories

  function anchors(cy, pose) {
    const rx = RX * pose.sx;
    const ry = RY * pose.sy;
    const armOut = Math.max(0, Math.round(-pose.ra * 0.5));
    return {
      // Sits above the calyx, so a hat crowns the leaves rather than the fruit.
      hat: { x: CX, y: Math.round(cy - ry) - 3, hw: rx * 0.85 },
      eyeL: { x: CX - 7, y: cy - 3 },
      eyeR: { x: CX + 4, y: cy - 3 },
      hand: { x: CX + RX - 2 + armOut, y: cy + 4 + pose.ra },
    };
  }

  // ------------------------------------------------------------------ draw

  function draw(ctx, state) {
    D.begin(ctx, GRID);
    const pose = D.poseFor(state);
    const cy = CY + pose.dy;

    const legTop = Math.round(cy + RY * pose.sy * 0.74);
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

  global.LymoCharacters.register('strawberry', {
    label: 'Strawberry',
    GRID,
    CX,
    HIT,
    FEET,
    BODY_HALF: RX + 1,
    draw,
  });
}(window));
