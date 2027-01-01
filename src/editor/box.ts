// What the shapes dragged across a box share: the box, from the corner pressed
// to the one let go, and the line each is saved as. ellipse.ts and rectangle.ts
// say how each lies in its box.

import type { InputPoint } from "./pointer.ts";

/** The line of a shape across a box, as it is saved. */
export interface BoxLine {
  /** Its points, `x, y` each, in units. */
  readonly points: number[];
  /**
   * Whether they are a polygon's corners; else the line is a smooth stroke
   * through them.
   */
  readonly polygon: boolean;
}

/**
 * How far across and down the box from `from` to `to` goes. With `equal`, as
 * Shift asks, it is square towards `to`, as wide and as tall as its longer
 * side.
 */
export function boxAcross(
  from: InputPoint,
  to: InputPoint,
  equal: boolean,
): { readonly dx: number; readonly dy: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (!equal) return { dx, dy };
  const side = Math.max(Math.abs(dx), Math.abs(dy));
  return { dx: dx < 0 ? -side : side, dy: dy < 0 ? -side : side };
}
