// The corners a rectangle is saved through, which its line and its fill share.
// Plain geometry with no canvas, so that unit tests can check it.

import { toUnits } from "../ink/document.ts";
import { boxAcross, type BoxLine } from "./box.ts";
import type { InputPoint } from "./pointer.ts";

/**
 * The line of a rectangle across the box from `from` to `to`, in document
 * pixels: a closed polygon through the box's corners. With `square`, the box
 * is made square, as {@link boxAcross} says, after its corners are rounded to
 * units, so that the square's sides are equal to the unit.
 *
 * It starts and ends on `from`, which Snap puts on the grid whatever Shift
 * does to the corners after it, so that the grid a drawing's stroke ends
 * suggest, as when it is opened again, stays where it was.
 *
 * In a box with no width or no height it is an open polygon along the box,
 * from `from`: its ends are square and reach half the brush past the box, and
 * a polygon of one corner is a square as wide as the brush. So the ink there
 * is what the line of a box a little wider comes down to, and a shape does not
 * jump as a drag passes through such a box. A fill has nothing to cover there.
 */
export function rectangleLine(
  from: InputPoint,
  to: InputPoint,
  square: boolean,
): BoxLine {
  const [x, y] = [toUnits(from.x), toUnits(from.y)];
  const across = { x: toUnits(to.x), y: toUnits(to.y) };
  const { dx, dy } = boxAcross({ x, y }, across, square);
  if (dx === 0 && dy === 0) return { points: [x, y], polygon: true };
  const [farX, farY] = [x + dx, y + dy];
  if (dx === 0 || dy === 0) {
    return { points: [x, y, farX, farY], polygon: true };
  }
  return {
    points: [x, y, farX, y, farX, farY, x, farY, x, y],
    polygon: true,
  };
}
