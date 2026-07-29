/*
 * quadruped.js - the side-on four-legged body.
 *
 * A side-on animal is a body with a head out front, four legs on a diagonal
 * gait, and a tail. What distinguishes one species from another at 48 pixels
 * is the ear shape, the tail shape, the muzzle and the markings - so those are
 * the only things a species supplies, and everything else (legs, body,
 * sitting, lying, the accessory anchors) lives here once.
 *
 * Only the dog uses this today; the cat is drawn front-facing on the biped rig
 * instead. It stays parameterised anyway, so a second four-legged animal is a
 * small file rather than a rewrite.
 *
 * The rig faces right and is mirrored for the other direction, exactly like
 * the biped. Poses come from LymoDraw.poseQuadFor().
 *
 * Layout on the 48x48 grid, facing right:
 *
 *        ears  8..14
 *        head  13..26   centred (33, 19)
 *        body  19..33   centred (21, 26), rx 11 ry 7
 *        legs  31..40
 *        tail  behind the body, from about x=10
 */
(function (global) {
  const D = global.LymoDraw;
  const { px, rect, ellipse } = D;

  const GRID = 48;
  const CX = 24;          // horizontal centre used for positioning
  const FEET = 40;        // baseline the animal stands on
  const HIT = { x: 6, y: 7, w: 36, h: 34 };
  const BODY_HALF = 15;

  const BODY_CX = 21;
  const BODY_CY = 26;
  const BODY_RX = 11;
  const BODY_RY = 7;

  const HEAD_CX = 33;
  const HEAD_CY = 19;
  const HEAD_R = 6.5;

  const LEG_TOP = 30;
  const LEG_LEN = 9;

  // Leg x positions, in the order poseQuadFor returns them.
  // [backFar, frontFar, backNear, frontNear]
  const LEG_X = [13, 26, 16, 29];

  /**
   * Builds a character from a species spec:
   *
   *   label            name in the picker
   *   P                palette: fur, furDark, furLight, outline, nose,
   *                    muzzle, inner (ear inside), dark (eyes/mouth)
   *   earsInFront      floppy ears hang over the head; pointed ones sit behind
   *   drawEars(hx, hy, pose, P)
   *   drawTail(bx, by, pose, P)
   *   drawMarks(bx, by, pose, P)   optional stripes, patches, spots
   *   muzzleWide       dogs get a longer snout than cats
   */
  function build(spec) {
    const P = spec.P;

    // ------------------------------------------------------------- legs

    /**
     * One leg. `far` legs are painted in the shade colour so the near pair
     * reads as being on this side of the body - the cheapest possible depth
     * cue, and the only one that survives at this size.
     */
    function drawLeg(x, top, pose, index) {
      const l = pose.legs[index];
      const far = index < 2;
      const lift = Math.round(l.lift);
      const dx = l.dx;
      const len = LEG_LEN - lift;
      if (len <= 0) return;

      const colour = far ? P.furDark : P.fur;
      rect(x + dx, top, 4, len, colour);
      // Paw, a touch wider than the leg.
      rect(x + dx - 1, top + len - 2, 6, 2, far ? P.furDark : P.furLight);
    }

    function drawLegs(pose, dy) {
      const top = LEG_TOP + dy;
      if (pose.lying) return;                       // curled up, legs tucked

      if (pose.sitting) {
        // Back end down, front legs straight: the classic sit. The back legs
        // become a folded haunch drawn with the body instead.
        const up = Math.round(pose.frontUp * 7);
        rect(LEG_X[1], top + 1 - up, 4, LEG_LEN - 1, P.furDark);
        rect(LEG_X[3], top + 1 - up, 4, LEG_LEN - 1, P.fur);
        rect(LEG_X[3] - 1, top + LEG_LEN - 2 - up, 6, 2, P.furLight);
        return;
      }

      for (let i = 0; i < 4; i++) drawLeg(LEG_X[i], top, pose, i);
    }

    // ------------------------------------------------------------- body

    function drawBody(pose, dy) {
      const cy = BODY_CY + dy + (pose.lying ? 3 : 0);
      const rx = BODY_RX * pose.sx * (pose.lying ? 1.12 : 1);
      const ry = BODY_RY * pose.sy * (pose.lying ? 0.82 : 1);

      ellipse(BODY_CX, cy, rx, ry, (x, y) => {
        // Lit along the top, shaded underneath: enough shape for a blob.
        if (y < cy - ry * 0.45) return P.furLight;
        if (y > cy + ry * 0.35) return P.furDark;
        return P.fur;
      });

      // Haunch: a rounded rump so a sitting animal has somewhere to sit.
      if (pose.sitting) {
        ellipse(BODY_CX - 3, cy + 4, 7, 6, (x, y) => (
          y > cy + 6 ? P.furDark : P.fur
        ));
      }

      if (spec.drawMarks) spec.drawMarks(BODY_CX, cy, pose, P);
    }

    // ------------------------------------------------------------- head

    function drawHead(pose, dy) {
      const hx = HEAD_CX + pose.headDx;
      const hy = HEAD_CY + dy + pose.headDy;

      ellipse(hx, hy, HEAD_R, HEAD_R, (x, y) => (
        y < hy - HEAD_R * 0.5 ? P.furLight : P.fur
      ));

      // Muzzle, a paler patch pushed forward from the face.
      const mw = spec.muzzleWide ? 5 : 4;
      ellipse(hx + 3, hy + 3, mw * 0.6, 2.6, P.muzzle);

      return { hx, hy };
    }

    function drawEye(x, y, kind) {
      switch (kind) {
        case 'closed':
          rect(x, y + 1, 3, 1, P.dark);
          break;
        case 'happy':
          px(x, y + 1, P.dark); px(x + 1, y, P.dark);
          px(x + 2, y + 1, P.dark); px(x + 1, y + 1, P.dark);
          break;
        case 'sleep':
          px(x, y, P.dark); px(x + 1, y + 1, P.dark); px(x + 2, y, P.dark);
          break;
        case 'wide':
          rect(x, y - 1, 3, 4, P.dark);
          px(x, y - 1, P.white);
          break;
        default: // open
          rect(x, y, 2, 3, P.dark);
          px(x, y, P.white);
      }
    }

    function drawMouth(x, y, kind) {
      switch (kind) {
        case 'open':
          rect(x, y, 3, 2, P.dark);
          px(x + 1, y + 2, P.dark);
          break;
        case 'yawn':
          rect(x - 1, y - 1, 5, 4, P.dark);
          px(x - 1, y - 1, P.muzzle); px(x + 3, y - 1, P.muzzle);
          px(x - 1, y + 2, P.muzzle); px(x + 3, y + 2, P.muzzle);
          rect(x, y + 1, 2, 1, P.tongue);
          break;
        case 'flat':
          rect(x, y + 1, 2, 1, P.dark);
          break;
        case 'o':
          rect(x, y, 2, 2, P.dark);
          break;
        default: // smile - the little animal "w"
          px(x - 1, y, P.dark); px(x, y + 1, P.dark);
          px(x + 1, y, P.dark); px(x + 2, y + 1, P.dark);
          px(x + 3, y, P.dark);
      }
    }

    function drawFace(hx, hy, pose) {
      // Eyes sit forward on the face, toward the muzzle.
      drawEye(hx - 3, hy - 1, pose.eyes);
      drawEye(hx + 2, hy - 1, pose.eyes);

      rect(hx + 2, hy + 2, 2, 2, P.nose);              // nose
      drawMouth(hx + 2, hy + 4, pose.mouth);

      if (pose.blush) {
        rect(hx - 5, hy + 2, 2, 2, P.blush);
        rect(hx + 5, hy + 2, 2, 2, P.blush);
      }
    }

    // -------------------------------------------------------- accessories

    /** Anchors for hats, glasses and carried things. */
    function anchors(pose, dy) {
      const hx = HEAD_CX + pose.headDx;
      const hy = HEAD_CY + dy + pose.headDy;
      return {
        hat: { x: hx, y: Math.round(hy - HEAD_R), hw: HEAD_R },
        eyeL: { x: hx - 3, y: hy - 1 },
        eyeR: { x: hx + 2, y: hy - 1 },
        // Held in the mouth, out in front of the face.
        hand: { x: hx + 4, y: hy + 5 },
      };
    }

    // --------------------------------------------------------------- draw

    function draw(ctx, state) {
      D.begin(ctx, GRID);
      const pose = D.poseQuadFor(state);
      const dy = pose.dy;

      // Back to front: tail, far legs, body, near legs, ears (if pointed),
      // head, ears (if floppy), face.
      spec.drawTail(BODY_CX - BODY_RX, BODY_CY + dy, pose, P);

      if (!pose.lying && !pose.sitting) {
        drawLeg(LEG_X[0], LEG_TOP + dy, pose, 0);
        drawLeg(LEG_X[1], LEG_TOP + dy, pose, 1);
      }

      drawBody(pose, dy);

      if (!pose.lying && !pose.sitting) {
        drawLeg(LEG_X[2], LEG_TOP + dy, pose, 2);
        drawLeg(LEG_X[3], LEG_TOP + dy, pose, 3);
      } else {
        drawLegs(pose, dy);
      }

      const head = { hx: HEAD_CX + pose.headDx, hy: HEAD_CY + dy + pose.headDy };
      if (!spec.earsInFront) spec.drawEars(head.hx, head.hy, pose, P);
      drawHead(pose, dy);
      if (spec.earsInFront) spec.drawEars(head.hx, head.hy, pose, P);
      drawFace(head.hx, head.hy, pose);

      // One traced silhouette, so the animal reads against any wallpaper.
      D.outline(P.outline);

      // Accessories carry their own outline; running them through the pass
      // above would trace the hat and the head as a single blob.
      global.LymoAccessories.draw(state, anchors(pose, dy));

      if (state.dir === -1) D.mirror();

      // Anchors below are in post-mirror screen space: the head is out front,
      // so which side of centre it is on depends on the facing.
      const headScreenX = state.dir === 1 ? HEAD_CX : GRID - HEAD_CX;
      // overlays() draws the carried icon starting 8px beyond itemX, and an
      // icon is up to 10 wide. Anchoring that on the head itself pushes it off
      // the right-hand edge of the grid, so it is pulled back far enough that
      // the icon lands at the mouth and still fits.
      const itemAnchor = HEAD_CX - 4;
      D.overlays(state, {
        // The body is off-centre on the grid too, so its anchor flips as well;
        // otherwise the happy sparkles burst from the wrong end facing left.
        cx: state.dir === 1 ? BODY_CX : GRID - BODY_CX,
        headX: headScreenX,
        itemX: state.dir === 1 ? itemAnchor : GRID - itemAnchor,
        faceY: HEAD_CY + dy + pose.headDy,
        itemY: HEAD_CY + dy + pose.headDy + 4,
      });
      D.blit(ctx);
    }

    return {
      label: spec.label,
      GRID,
      CX,
      HIT,
      FEET,
      BODY_HALF,
      draw,
    };
  }

  global.LymoQuad = { build, GRID, HEAD_R };
}(window));
