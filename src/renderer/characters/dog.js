/*
 * dog.js - a brown pup.
 *
 * Same body as the cat, different signals: floppy ears that hang down over the
 * sides of the head (drawn in front of it, unlike the cat's pointed ones), a
 * short stubby tail that wags hard, a broader snout, and a patch over one eye.
 */
(function (global) {
  const D = global.LymoDraw;
  const { px, rect, ellipse } = D;

  const P = {
    outline: [70, 42, 22, 255],
    fur: [198, 142, 86, 255],
    furDark: [154, 102, 58, 255],
    furLight: [234, 198, 150, 255],
    muzzle: [246, 226, 198, 255],
    inner: [150, 96, 60, 255],
    nose: [58, 40, 30, 255],
    dark: [48, 30, 18, 255],
    white: [255, 255, 255, 255],
    blush: [232, 138, 118, 255],
    tongue: [232, 124, 140, 255],
    patch: [126, 82, 46, 255],
  };

  /**
   * Floppy ears hanging beside the head. They lift a little when perked and
   * swing back when the dog is startled or being carried.
   */
  function drawEars(hx, hy, pose) {
    const perk = pose.ears;
    const drop = perk > 0 ? -1 : (perk < 0 ? 1 : 0);
    const top = hy - 5 + drop;

    // Near ear, then the far one behind the head in shade.
    ellipse(hx + 6, top + 4, 2.6, 4.5, P.furDark);
    ellipse(hx - 5, top + 3, 2.4, 4.2, P.fur);
    ellipse(hx - 5, top + 3, 1.2, 2.4, P.inner);
  }

  /**
   * A short tail, up and wagging. Like the cat's it must clear the rump - the
   * body is painted over the tail, so anything left inside it is invisible.
   */
  function drawTail(bx, by, pose) {
    const raise = pose.tail;
    const wag = Math.round(pose.tailWag * 2);

    let x = bx;
    let y = by;
    for (let i = 0; i < 5; i++) {
      x -= 1;
      y -= Math.round(raise * 2);
      rect(x, y + (i > 2 ? wag : 0), 3, 3, i > 2 ? P.furLight : P.furDark);
    }
  }

  /** A patch over the rump and a lighter chest. */
  function drawMarks(bx, by, pose) {
    ellipse(bx - 6, by - 1, 4.5, 4, P.patch);
    if (!pose.lying) ellipse(bx + 8, by + 3, 3, 3, P.furLight);
  }

  global.LymoCharacters.register('dog', Object.assign(global.LymoQuad.build({
    label: 'Dog',
    P,
    earsInFront: true,      // floppy ears hang over the head
    muzzleWide: true,
    drawEars,
    drawTail,
    drawMarks,
    // Parked: kept in the registry and still drawable, but not offered in the
    // picker until the art is finished.
  }), { hidden: true }));
}(window));
