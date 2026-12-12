// The outline of a stroke drawn as the pointer went: the polygon its ink fills.
// It is part of the file format, as reopening a file draws its strokes again,
// so docs/file-format.md specifies it step by step, and a change here changes
// how saved symbols look, which test/unit/ink/outline.test.ts pins.
//
// Adapted from `getStroke` of perfect-freehand 1.2.3, by Steve Ruiz, under the
// MIT licence in freehand.LICENSE.txt, for the one set of options the format
// uses: a constant width, round ends, and no tapers. It lives here so that no
// package update can change what a saved symbol looks like. It differs from
// that version in three ways. A stroke that never leaves its first point is a
// round dot on that point. Every comparison below comes out the same in any
// reader, as docs/file-format.md requires: a length is a plain square root
// rather than `Math.hypot`, a vector is divided by its length rather than
// multiplied by a reciprocal, and a side's place after a half circle is not
// worked out with a sine. And the steps run from the stroke's first point, so
// that a comparison comes out the same wherever the stroke lies. Keep those
// operations, and their order, as the steps there give them. Only `Math.sin`
// and `Math.cos` may differ between engines, and no comparison depends on them.

/** A point, in pixels. */
export type Point = readonly [number, number];

/** How far each point moves towards the next one. */
const pull = 0.575;

/** Half a turn, and a little more, as the outline has always turned. */
const halfTurn = Math.PI + 0.0001;

/** How near the stroke's end, in pixels, points are left out as noise. */
const endNoise = 3;

/** Steps in the half circle of a stroke's start, and of a sharp corner. */
const roundSteps = 13;

/** Steps in the turn and a half that draws the stroke's end. */
const endSteps = 29;

/** What a stroke drawn as the pointer went fills. */
export type FreehandShape =
  /** A circle: the stroke's path never got away from its first point. */
  | { readonly kind: "dot"; readonly center: Point; readonly radius: number }
  /**
   * A polygon, to be traced as a closed curve through its sides' midpoints,
   * and filled with the nonzero rule, since an outline crosses itself wherever
   * its stroke does. Empty without points.
   */
  | { readonly kind: "smooth"; readonly outline: readonly Point[] };

/**
 * What a stroke `size` pixels wide fills along `points`, in pixels. The steps
 * run on the points measured from the first, which is exact, and the result
 * moves back at the end, so that no rounding in them depends on where the
 * stroke lies: moving it, as saving's crop does, cannot change its shape.
 *
 * Uses scalar coordinates and parallel unboxed number arrays instead of
 * per-point `[x, y]` tuples and helper objects: allocating tuples for each
 * vector operation made 1,000 60-point strokes take ~270 ms instead of ~31 ms.
 * Every floating-point operation and its order match docs/file-format.md bit
 * for bit; revisit only if the engine eliminates short-lived tuple allocations
 * across helper calls without regressing this path.
 */
export function freehandShape(
  points: readonly Point[],
  size: number,
): FreehandShape {
  const [origin, second] = points;
  if (origin === undefined) return { kind: "smooth", outline: [] };
  const [ox, oy] = origin;

  // Smoothed path measured from the first point. Two points get three more
  // between them, so that the path has a middle.
  const pathX: number[] = [0];
  const pathY: number[] = [0];
  const pathVx: number[] = [0];
  const pathVy: number[] = [0];
  const pathRun: number[] = [0];
  let prevX = 0;
  let prevY = 0;
  let running = 0;
  let steady = false;

  const twoPoints = points.length === 2 && second !== undefined;
  const secondX = twoPoints ? second[0] - ox : 0;
  const secondY = twoPoints ? second[1] - oy : 0;
  const lastInput = twoPoints ? 4 : points.length - 1;

  for (let index = 1; index <= lastInput; index++) {
    let targetX: number;
    let targetY: number;
    if (twoPoints) {
      const along = index / 4;
      targetX = 0 + (secondX - 0) * along;
      targetY = 0 + (secondY - 0) * along;
    } else {
      const target = points[index];
      targetX = target === undefined ? 0 : target[0] - ox;
      targetY = target === undefined ? 0 : target[1] - oy;
    }
    const px = index === lastInput ? targetX : prevX + (targetX - prevX) * pull;
    const py = index === lastInput ? targetY : prevY + (targetY - prevY) * pull;
    const awayX = prevX - px;
    const awayY = prevY - py;
    const distance = Math.sqrt(awayX * awayX + awayY * awayY);
    // The length, not the points: squaring a tiny step can underflow to 0
    // between points that differ, and dividing by that gives no direction.
    if (distance === 0) continue;
    running += distance;
    if (index < lastInput && !steady) {
      if (running < size) continue;
      steady = true;
    }
    pathX.push(px);
    pathY.push(py);
    pathVx.push(awayX / distance);
    pathVy.push(awayY / distance);
    pathRun.push(running);
    prevX = px;
    prevY = py;
  }

  const radius = size / 2;
  const pathLength = pathX.length;
  if (pathLength === 1)
    return { kind: "dot", center: [0 + ox, 0 + oy], radius };

  // The first point has no point before it: it goes the way the second does.
  pathVx[0] = pathVx[1] ?? 0;
  pathVy[0] = pathVy[1] ?? 0;

  const endIndex = pathLength - 1;
  const endPx = pathX[endIndex] ?? 0;
  const endPy = pathY[endIndex] ?? 0;
  const endVx = pathVx[endIndex] ?? 0;
  const endVy = pathVy[endIndex] ?? 0;
  const endRun = pathRun[endIndex] ?? 0;

  const nearest = radius * radius;
  const leftX: number[] = [];
  const leftY: number[] = [];
  const rightX: number[] = [];
  const rightY: number[] = [];
  let prevVx = pathVx[0];
  let prevVy = pathVy[0];
  let prevLeftX = 0;
  let prevLeftY = 0;
  let prevRightX = 0;
  let prevRightY = 0;
  let afterCorner = false;

  for (let index = 0; index < pathLength; index++) {
    const last = index === endIndex;
    const run = pathRun[index] ?? 0;
    if (!last && endRun - run < endNoise) continue;
    const px = pathX[index] ?? 0;
    const py = pathY[index] ?? 0;
    const vx = pathVx[index] ?? 0;
    const vy = pathVy[index] ?? 0;
    const nextVx = last ? endVx : (pathVx[index + 1] ?? endVx);
    const nextVy = last ? endVy : (pathVy[index + 1] ?? endVy);
    const nextTurn = last ? 1 : vx * nextVx + vy * nextVy;
    const corner = vx * prevVx + vy * prevVy < 0 && !afterCorner;
    const nextCorner = nextTurn < 0;
    if (corner || nextCorner) {
      // A sharp corner: a half circle round it on each side.
      const offX = prevVy * radius;
      const offY = -prevVx * radius;
      const leftStartX = px - offX;
      const leftStartY = py - offY;
      const rightStartX = px + offX;
      const rightStartY = py + offY;
      // Preserve the exact subtraction before rotation, as docs/file-format.md.
      const lx = leftStartX - px;
      const ly = leftStartY - py;
      const rx = rightStartX - px;
      const ry = rightStartY - py;
      for (let step = 0; step <= roundSteps; step++) {
        const angle = (halfTurn * step) / roundSteps;
        const sinL = Math.sin(angle);
        const cosL = Math.cos(angle);
        leftX.push(lx * cosL - ly * sinL + px);
        leftY.push(lx * sinL + ly * cosL + py);
        const sinR = Math.sin(-angle);
        const cosR = Math.cos(-angle);
        rightX.push(rx * cosR - ry * sinR + px);
        rightY.push(rx * sinR + ry * cosR + py);
      }
      // Where each side's half circle ended, near enough: the distance from
      // here decides what comes next, which must not depend on a sine.
      prevLeftX = rightStartX;
      prevLeftY = rightStartY;
      prevRightX = leftStartX;
      prevRightY = leftStartY;
      if (nextCorner) afterCorner = true;
      continue;
    }
    afterCorner = false;
    if (last) {
      const offX = vy * radius;
      const offY = -vx * radius;
      leftX.push(px - offX);
      leftY.push(py - offY);
      rightX.push(px + offX);
      rightY.push(py + offY);
      continue;
    }
    const betweenVx = nextVx + (vx - nextVx) * nextTurn;
    const betweenVy = nextVy + (vy - nextVy) * nextTurn;
    const offX = betweenVy * radius;
    const offY = -betweenVx * radius;
    const onLeftX = px - offX;
    const onLeftY = py - offY;
    const dlx = prevLeftX - onLeftX;
    const dly = prevLeftY - onLeftY;
    if (index <= 1 || dlx * dlx + dly * dly > nearest) {
      leftX.push(onLeftX);
      leftY.push(onLeftY);
      prevLeftX = onLeftX;
      prevLeftY = onLeftY;
    }
    const onRightX = px + offX;
    const onRightY = py + offY;
    const drx = prevRightX - onRightX;
    const dry = prevRightY - onRightY;
    if (index <= 1 || drx * drx + dry * dry > nearest) {
      rightX.push(onRightX);
      rightY.push(onRightY);
      prevRightX = onRightX;
      prevRightY = onRightY;
    }
    prevVx = vx;
    prevVy = vy;
  }

  const leftCount = leftX.length;
  const rightCount = rightX.length;
  const outline = new Array<Point>(
    leftCount + endSteps + rightCount + roundSteps,
  );
  let out = 0;

  for (let index = 0; index < leftCount; index++) {
    outline[out++] = [(leftX[index] ?? 0) + ox, (leftY[index] ?? 0) + oy];
  }

  const negEndVx = endVx * -1;
  const negEndVy = endVy * -1;
  const tipX = endPx + negEndVy * radius;
  const tipY = endPy + -negEndVx * radius;
  const tipDx = tipX - endPx;
  const tipDy = tipY - endPy;
  for (let step = 0; step < endSteps; step++) {
    const angle = (3 * halfTurn * (step + 1)) / endSteps;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    outline[out++] = [
      tipDx * cos - tipDy * sin + endPx + ox,
      tipDx * sin + tipDy * cos + endPy + oy,
    ];
  }

  for (let index = rightCount - 1; index >= 0; index--) {
    outline[out++] = [(rightX[index] ?? 0) + ox, (rightY[index] ?? 0) + oy];
  }

  const firstRightX = rightCount > 0 ? (rightX[0] ?? 0) : 0;
  const firstRightY = rightCount > 0 ? (rightY[0] ?? 0) : 0;
  const startDx = firstRightX - 0;
  const startDy = firstRightY - 0;
  for (let step = 0; step < roundSteps; step++) {
    const angle = (halfTurn * (step + 1)) / roundSteps;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    outline[out++] = [
      startDx * cos - startDy * sin + 0 + ox,
      startDx * sin + startDy * cos + 0 + oy,
    ];
  }

  return { kind: "smooth", outline };
}
