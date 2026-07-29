/*
 * cat.js - a front-facing chibi cat, redrawn from cat.png.
 *
 * The source is a 36x36 illustration with ~630 colours, so it is heavily
 * anti-aliased rather than clean pixel art; downscaling it would turn to mush.
 * It is redrawn here on the standard 48x48 grid instead, keeping what actually
 * identifies it: the huge dark eyes with their double highlights, tall pointed
 * ears with pink insides, grey-green fur with a white muzzle and chest, and a
 * navy outline.
 *
 * It uses the *biped* rig - the same LymoDraw.poseFor() table as the lemon -
 * because this cat faces the viewer rather than standing side-on. That means
 * it walks, jumps, sits and sleeps exactly like the lemon does, with the same
 * two-legged step and squash, instead of needing a gait of its own.
 *
 * Layout on the grid:
 *
 *      ears   2..12
 *      head   7..27   centred (24, 17), rx 12 ry 10
 *      body  26..38   centred (24, 32), rx 8.5 ry 6
 *      legs  35..40
 */
(function (global) {
  const D = global.LymoDraw;
  const { px, rect, ellipse } = D;

  const GRID = 48;
  const CX = 24;
  const FEET = 40;

  const HEAD_CY = 17;
  const HEAD_RX = 12;
  const HEAD_RY = 10;

  // The body sits high enough that the legs clear its underside - drop it any
  // lower and the feet are swallowed by the belly, which takes the walk cycle
  // with them.
  const BODY_CY = 30;
  const BODY_RX = 8.5;
  const BODY_RY = 5.5;

  const HIT = { x: 8, y: 3, w: 32, h: 38 };

  // Sampled from cat.png.
  const C = {
    outline: [12, 32, 58, 255],
    fur: [175, 185, 176, 255],
    furShade: [133, 145, 152, 255],
    furLight: [214, 220, 216, 255],
    white: [252, 253, 253, 255],
    cream: [255, 236, 193, 255],
    pink: [226, 170, 165, 255],
    nose: [214, 138, 140, 255],
    eye: [16, 38, 66, 255],
    iris: [90, 150, 205, 255],
    dark: [12, 32, 58, 255],
    blush: [244, 168, 172, 255],
  };

  // ------------------------------------------------------------------ ears

  /**
   * Tall pointed ears. The base is tucked a few pixels inside the head, which
   * is drawn afterwards and covers it - so only the triangle above the skull
   * shows, which is what makes them read as ears rather than as horns.
   */
  function drawEars(cy) {
    const base = cy - 7;          // a little inside the top of the head
    const h = 9;

    [-9, 9].forEach((side) => {
      const tipX = CX + side;
      for (let i = 0; i < h; i++) {
        // Narrows towards the tip, and leans outwards a touch.
        const w = Math.max(1, 6 - Math.floor((i * 6) / h));
        const lean = Math.round((i / h) * 2) * (side < 0 ? -1 : 1);
        const x = side < 0 ? tipX - 3 + lean : tipX - 2 + lean;
        rect(x, base - i, w, 1, C.fur);
      }
      // Pink inside, a smaller triangle held within the ear.
      for (let i = 0; i < 5; i++) {
        const w = Math.max(1, 3 - Math.floor((i * 3) / 5));
        const x = side < 0 ? tipX - 2 : tipX - 1;
        rect(x, base - 1 - i, w, 1, C.pink);
      }
    });
  }

  // ------------------------------------------------------------------ head

  function drawHead(cy, pose) {
    const rx = HEAD_RX * pose.sx;
    const ry = HEAD_RY * pose.sy;

    ellipse(CX, cy, rx, ry, (x, y) => {
      // Lit across the top of the skull, shaded under the chin.
      if (y < cy - ry * 0.55) return C.furLight;
      if (y > cy + ry * 0.55) return C.furShade;
      return C.fur;
    });

    // White muzzle patch, wide and low on the face.
    ellipse(CX, cy + Math.round(ry * 0.62), 6.5, 3.4, C.white);
  }

  // ------------------------------------------------------------------ face

  /*
   * The eyes are the whole character: big dark ovals with a large highlight
   * top-left and a small one bottom-right. Everything else on the face is
   * small enough to be decoration.
   */
  function drawEye(cx, cy, kind) {
    switch (kind) {
      case 'closed':
        rect(cx - 2, cy, 5, 1, C.dark);
        px(cx - 3, cy - 1, C.dark);
        px(cx + 3, cy - 1, C.dark);
        break;

      case 'happy':   // upward arc
        rect(cx - 2, cy - 1, 5, 1, C.dark);
        px(cx - 3, cy, C.dark);
        px(cx + 3, cy, C.dark);
        px(cx - 2, cy - 2, C.dark);
        px(cx + 2, cy - 2, C.dark);
        break;

      case 'sleep':   // gentle downward curve
        rect(cx - 2, cy, 5, 1, C.dark);
        px(cx - 3, cy - 1, C.dark);
        px(cx + 3, cy - 1, C.dark);
        px(cx - 1, cy + 1, C.dark);
        px(cx + 1, cy + 1, C.dark);
        break;

      case 'wide':
        ellipse(cx, cy, 3.4, 4.4, C.eye);
        ellipse(cx, cy + 1, 2, 2.4, C.iris);
        rect(cx - 2, cy - 3, 2, 2, C.white);
        px(cx + 2, cy + 2, C.white);
        break;

      default:        // open - the resting anime eye
        ellipse(cx, cy, 3, 4, C.eye);
        px(cx, cy + 2, C.iris);
        px(cx + 1, cy + 2, C.iris);
        rect(cx - 2, cy - 2, 2, 2, C.white);
        px(cx + 2, cy + 1, C.white);
    }
  }

  function drawMouth(cx, y, kind) {
    switch (kind) {
      case 'open':
        rect(cx - 1, y, 3, 2, C.dark);
        px(cx, y + 2, C.dark);
        break;
      case 'yawn':
        ellipse(cx, y + 1, 2.6, 2.6, C.dark);
        rect(cx - 1, y + 2, 3, 1, C.pink);
        break;
      case 'flat':
        rect(cx - 1, y, 3, 1, C.dark);
        break;
      case 'o':
        rect(cx - 1, y, 2, 2, C.dark);
        break;
      default: {      // the cat "w"
        px(cx - 2, y, C.dark);
        px(cx - 1, y + 1, C.dark);
        px(cx, y, C.dark);
        px(cx + 1, y + 1, C.dark);
        px(cx + 2, y, C.dark);
        break;
      }
    }
  }

  function drawFace(cy, pose) {
    const eyeY = cy - 1;
    drawEye(CX - 6, eyeY, pose.eyes);
    drawEye(CX + 6, eyeY, pose.eyes);

    // Nose, then the mouth just under it.
    const noseY = cy + Math.round(HEAD_RY * pose.sy * 0.5);
    rect(CX - 1, noseY, 3, 2, C.nose);
    px(CX, noseY + 2, C.nose);
    drawMouth(CX, noseY + 3, pose.mouth);

    // Whiskers, one pair each side, kept off the muzzle itself.
    rect(CX - 13, noseY, 3, 1, C.furShade);
    rect(CX + 11, noseY, 3, 1, C.furShade);
    rect(CX - 13, noseY + 3, 3, 1, C.furShade);
    rect(CX + 11, noseY + 3, 3, 1, C.furShade);

    if (pose.blush) {
      rect(CX - 10, cy + 3, 3, 2, C.blush);
      rect(CX + 8, cy + 3, 3, 2, C.blush);
    }
  }

  // ------------------------------------------------------------ body, tail

  function drawBody(bodyCy, pose) {
    const rx = BODY_RX * pose.sx;
    const ry = BODY_RY * pose.sy;

    ellipse(CX, bodyCy, rx, ry, (x, y) => (
      y > bodyCy + ry * 0.4 ? C.furShade : C.fur
    ));
    // White chest, echoing the muzzle above it.
    ellipse(CX, bodyCy + 1, rx * 0.55, ry * 0.7, C.white);
  }

  /** Curls out from behind the body and up the right-hand side. */
  function drawTail(bodyCy, pose) {
    const lift = pose.legLeft <= 0 ? 2 : 0;   // tucked round when sitting
    let x = CX + 6;
    let y = bodyCy + 3 - lift;

    for (let i = 0; i < 7; i++) {
      x += i < 4 ? 2 : 1;
      y -= i < 2 ? 1 : 2;
      rect(x, y, 3, 3, i > 4 ? C.furLight : C.fur);
    }
  }

  // ------------------------------------------------------- arms and legs

  function drawArm(x, y, w, capLeft) {
    rect(x, y, w, 3, C.fur);
    rect(capLeft ? x : x + w - 1, y, 1, 3, C.furShade);
    px(capLeft ? x + 1 : x + w - 2, y + 1, C.furLight);
  }

  function drawArms(bodyCy, la, ra) {
    const y = bodyCy - 1;
    const ol = Math.max(0, Math.round(-la * 0.5));
    const or = Math.max(0, Math.round(-ra * 0.5));
    drawArm(CX - BODY_RX - 3 - ol, y + la, 4 + ol, true);
    drawArm(CX + BODY_RX - 1, y + ra, 4 + or, false);
  }

  /**
   * Stubby legs; `len` is the visible length below the body. They are drawn a
   * shade darker than the body and capped with a white paw, because a leg in
   * the same grey as the belly it hangs from is invisible - and an invisible
   * leg means an invisible step.
   */
  function drawLeg(x, top, len) {
    if (len <= 0) return;
    rect(x, top - 3, 4, len + 3, C.furShade);
    rect(x - 1, top + len - 2, 6, 2, C.white);   // paw
  }

  // ------------------------------------------------------------- accessories

  function anchors(cy, bodyCy, pose) {
    const rx = HEAD_RX * pose.sx;
    const ry = HEAD_RY * pose.sy;
    const armOut = Math.max(0, Math.round(-pose.ra * 0.5));
    return {
      // On the skull, between the ears.
      hat: { x: CX, y: Math.round(cy - ry), hw: rx * 0.78 },
      eyeL: { x: CX - 7, y: cy - 2 },
      eyeR: { x: CX + 5, y: cy - 2 },
      hand: { x: CX + BODY_RX + 2 + armOut, y: bodyCy + pose.ra },
    };
  }

  // ------------------------------------------------------------------ draw

  function draw(ctx, state) {
    D.begin(ctx, GRID);
    const pose = D.poseFor(state);
    const cy = HEAD_CY + pose.dy;
    const bodyCy = BODY_CY + pose.dy;

    // Back to front. The tail and legs go down first so the body paints over
    // their inner ends and the silhouette stays clean.
    drawTail(bodyCy, pose);

    const legTop = Math.round(bodyCy + BODY_RY * pose.sy * 0.9);
    drawLeg(CX - 7 + pose.legDx, legTop, pose.legLeft);
    drawLeg(CX + 3 + pose.legDx, legTop, pose.legRight);
    drawArms(bodyCy, pose.la, pose.ra);
    drawBody(bodyCy, pose);

    // Ears before the head: the skull covers their base, leaving the points.
    drawEars(cy);
    drawHead(cy, pose);
    drawFace(cy, pose);

    // One traced silhouette keeps it readable against any wallpaper.
    D.outline(C.outline);

    // After the outline pass - accessories carry their own edge, and running
    // them through it would trace the hat and the head as one blob.
    global.LymoAccessories.draw(state, anchors(cy, bodyCy, pose));

    if (state.dir === -1) D.mirror();
    D.overlays(state, { cx: CX, faceY: cy, itemY: bodyCy - 4 });
    D.blit(ctx);
  }

  global.LymoCharacters.register('cat', {
    label: 'Cat',
    // Parked: kept in the registry and still drawable, but not offered in the
    // picker until the art is finished.
    hidden: true,
    GRID,
    CX,
    HIT,
    FEET,
    BODY_HALF: HEAD_RX + 1,
    draw,
  });
}(window));
