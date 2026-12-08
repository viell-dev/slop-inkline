// How wide the brush cursor's ring is, read from its bitmap alone, so that a
// test can compare it with the size the brush draws at. It needs no browser,
// so the unit tests can check how closely it reads a ring.

/**
 * The diameter of the ring in a square RGBA `bitmap`, `side` pixels across
 * and centred on its middle, in CSS pixels at `ratio` device pixels to each.
 *
 * It reads the ring's coverage, its alpha, whatever its colour, all the way
 * round: the mean of each pixel's distance from the middle, weighted by its
 * coverage over that distance. A band of the ring's width holds more pixels
 * the farther it is from the middle, as its area grows with its radius, so
 * that weighting takes the area's growth back out and gives the middle of the
 * ring's width, not of its area.
 *
 * Read along one row, a ring thinner than a device pixel, as below a page
 * zoom of 1, reads up to three quarters of a CSS pixel off at 80%, by where
 * it falls between the row's pixel centres. All the way round, where it
 * falls changes from place to place and evens out: for a ring at least 7 CSS
 * pixels across, one CSS pixel wide, at 0.8 to 3 device pixels to each, it
 * reads within 0.15 of its diameter, as `e2e-ring.test.ts` checks.
 *
 * It leaves out the centred dot, one CSS pixel round, and the device pixel
 * its edge is smoothed over.
 */
export function ringDiameter(
  bitmap: ArrayLike<number>,
  side: number,
  ratio: number,
): number {
  const middle = side / 2;
  const dot = ratio + 1;
  let coverage = 0;
  let overDistance = 0;
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const amount = (bitmap[(y * side + x) * 4 + 3] ?? 0) / 255;
      if (amount === 0) continue;
      const distance = Math.hypot(x + 0.5 - middle, y + 0.5 - middle);
      if (distance < dot) continue;
      coverage += amount;
      overDistance += amount / distance;
    }
  }
  if (coverage === 0) throw new Error("no ring in the bitmap");
  return (2 * coverage) / overDistance / ratio;
}
