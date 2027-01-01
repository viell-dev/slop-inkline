// The points an ellipse is saved through: the corners of a closed polygon of
// short sides, close enough to the ellipse to look round, or for one too flat or
// too small for that, those of a smooth stroke. An ellipse's line and its fill
// share them. Plain geometry with no canvas, so that unit tests can check it.

import { toUnits } from "../ink/document.ts";
import type { InputPoint } from "./pointer.ts";

/**
 * How far an ellipse's line, drawn along its polygon, may lie from the same
 * line along the ellipse itself, in document pixels, before its points are
 * rounded to units: a unit, as an eraser's area has it, which is under a fifth
 * of a CSS pixel where the editor shows the drawing largest. Half as much
 * would take two fifths more sides, for less than rounding moves them.
 */
export const ellipseTolerance = 1 / 16;

/**
 * How tightly an ellipse's ends may bend for it to be a polygon: the radius
 * they bend in, over half the brush's width. At an eighth, rounding its
 * corners to units leaves each within two thirds of a pixel of the line's edge,
 * and most within a quarter. The tighter the ends, the shorter their sides, and
 * the more rounding turns them, until a corner comes to a point.
 */
const tightestEnds = 1 / 8;

/** How far apart a smooth ellipse's points are on average, in document pixels. */
const smoothSpacing = 1;

/** An ellipse as it is saved. */
export interface EllipseLine {
  /**
   * Its points, `x, y` each, in units: closed, clockwise, from the side of the
   * box that the drag started on and back to it.
   */
  readonly points: number[];
  /**
   * Whether they are a polygon's corners; else the line is a smooth stroke
   * through them, which for a box with no width or no height is a straight
   * line or a dot.
   */
  readonly polygon: boolean;
}

/**
 * The line of an ellipse across the box from `from` to `to`, `width` wide, all
 * in document pixels. With `circle`, the box is made square towards `to`, as
 * wide and as tall as its longer side.
 *
 * It is a polygon, whose line keeps its width all the way round and its hole
 * however small (#527), where a smooth stroke's outline drops points that lie
 * close together, as they do along the inside of a small ring. One whose ends
 * bend tighter than {@link tightestEnds} says is a smooth stroke, with round
 * ends: a very flat ellipse; or if it is shorter than half the brush, when the
 * outline of a smooth stroke round it would be a dot, a straight line along
 * it.
 *
 * All this goes by the box and the brush alone, and not by how the points
 * happen to round, so that a box whose shorter side grows becomes a polygon
 * once. A drag that grows both sides can still go back and forth, as first one
 * and then the other is a pixel longer. That shows while the box is about as
 * narrow as the brush or narrower, where a smooth stroke falls short of its
 * ends. In one wider than the brush both ways, the edges that the drag leaves
 * still move less than two and a half pixels then (#774).
 */
export function ellipseLine(
  from: InputPoint,
  to: InputPoint,
  circle: boolean,
  width: number,
): EllipseLine {
  let dx = to.x - from.x;
  let dy = to.y - from.y;
  if (circle) {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    dx = dx < 0 ? -side : side;
    dy = dy < 0 ? -side : side;
  }
  const rx = Math.abs(dx) / 2;
  const ry = Math.abs(dy) / 2;
  const long = Math.max(rx, ry);
  const short = Math.min(rx, ry);
  const half = width / 2;
  if (short > 0 && short ** 2 / long >= tightestEnds * half) {
    const sides = polygonSides(rx, ry, half);
    return { points: aroundBox(from, dx, dy, sides), polygon: true };
  }
  if (short > 0 && 2 * long > half) {
    const sides = smoothSides(rx, ry);
    return { points: aroundBox(from, dx, dy, sides), polygon: false };
  }
  const line =
    rx < ry
      ? [
          { x: from.x + dx / 2, y: from.y },
          { x: from.x + dx / 2, y: from.y + dy },
        ]
      : [
          { x: from.x, y: from.y + dy / 2 },
          { x: from.x + dx, y: from.y + dy / 2 },
        ];
  return { points: inUnits(line), polygon: false };
}

/**
 * How many sides a polygon through an ellipse of radii `rx` and `ry` needs to
 * keep a line reaching `half` to each side within {@link ellipseTolerance}.
 * Its corners are at even steps of the ellipse's angle, each side spanning
 * twice `step`. A side then lies at most `1 - cos(step)` of the longer radius
 * inside the ellipse. A corner turns most at the ellipse's ends, by twice
 * `step` times the longer radius over the shorter, and its point reaches past
 * the line's edge by about an eighth of `half` times that turn squared.
 */
function polygonSides(rx: number, ry: number, half: number): number {
  const long = Math.max(rx, ry);
  const short = Math.min(rx, ry);
  const inside = Math.acos(1 - Math.min(ellipseTolerance / long, 1));
  const past = Math.sqrt((2 * ellipseTolerance) / half) * (short / long);
  return inFours(Math.PI / Math.min(inside, past));
}

/**
 * How many points a smooth stroke along the ellipse needs, by Ramanujan's
 * approximation of its perimeter. Points at even angles lie at most π/2 times
 * the mean distance apart, within the gap a stroke's points may leave.
 */
function smoothSides(rx: number, ry: number): number {
  const h = ((rx - ry) / (rx + ry)) ** 2;
  const perimeter =
    Math.PI * (rx + ry) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
  return Math.max(16, inFours(perimeter / smoothSpacing));
}

/**
 * `count` rounded up to a multiple of four, which puts points on the box's
 * four sides, so that an ellipse drawn on the grid touches its lines.
 */
function inFours(count: number): number {
  return 4 * Math.ceil(count / 4);
}

/**
 * `count` points at even angles round the ellipse in the box `dx` by `dy` from
 * `from`, and the first again, in units. They start on the side of the box
 * `from` is on, whose x is a grid column's when the drag started on the grid,
 * so that the grid a drawing's stroke ends suggest, as when it is opened
 * again, stays where it was.
 */
function aroundBox(
  from: InputPoint,
  dx: number,
  dy: number,
  count: number,
): number[] {
  const [rx, ry] = [Math.abs(dx) / 2, Math.abs(dy) / 2];
  const [cx, cy] = [from.x + dx / 2, from.y + dy / 2];
  const start = dx < 0 ? 0 : Math.PI;
  return inUnits(
    Array.from({ length: count + 1 }, (_, step) => {
      // The last is the first exactly, whatever the sine of a whole turn.
      const angle = start + (2 * Math.PI * (step % count)) / count;
      return { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) };
    }),
  );
}

/** `points` in units, `x, y` each, with none repeated in a row. */
function inUnits(points: readonly InputPoint[]): number[] {
  const units: number[] = [];
  for (const point of points) {
    const x = toUnits(point.x);
    const y = toUnits(point.y);
    if (units.at(-2) !== x || units.at(-1) !== y) units.push(x, y);
  }
  return units;
}
