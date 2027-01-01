// The points an ellipse is saved through: the corners of a closed polygon of
// short sides, close enough to the ellipse to look round, or for a very flat
// ellipse, whose ends turn too tightly for that, those of a smooth stroke. An
// ellipse's line and its fill share them. Plain geometry with no canvas, so
// that unit tests can check it.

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
 * How far past the line's outer edge a polygon's corner may reach once its
 * points are rounded, in document pixels. Rounding turns short sides, most at
 * the ends of a flat ellipse, where a corner then comes to a point.
 */
export const cornerOverreach = 1 / 4;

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
   * through them, as it is for a box with no width or no height, which is a
   * straight line or a dot.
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
 * close together, as they do along the inside of a small ring. A very flat
 * ellipse stays a smooth stroke, with round ends: its polygon would take more
 * points than that, or come to a point past the line's edge once rounded.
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
  if (rx === 0 || ry === 0) {
    const end = { x: from.x + dx, y: from.y + dy };
    return { points: inUnits([from, end]), polygon: false };
  }
  const smooth = smoothSides(rx, ry);
  const sides = polygonSides(rx, ry, width / 2);
  if (sides <= smooth) {
    const points = aroundBox(from, dx, dy, sides);
    if (overreach(points, width / 2) <= cornerOverreach) {
      return { points, polygon: true };
    }
  }
  return { points: aroundBox(from, dx, dy, smooth), polygon: false };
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

/**
 * How far the sharpest corner of the closed polygon through `points`, in
 * units, reaches past the outer edge of a line reaching `half` to each side,
 * in document pixels: to where its sides' edges meet, or infinitely far for a
 * side that doubles back, and for points that rounding left no polygon of.
 */
function overreach(points: readonly number[], half: number): number {
  const last = points.length - 2;
  // Three corners, and the first again.
  if (last < 6) return Infinity;
  let least = 1;
  for (let at = 0; at < last; at += 2) {
    const before = at === 0 ? last - 2 : at - 2;
    const inX = (points[at] ?? 0) - (points[before] ?? 0);
    const inY = (points[at + 1] ?? 0) - (points[before + 1] ?? 0);
    const outX = (points[at + 2] ?? 0) - (points[at] ?? 0);
    const outY = (points[at + 3] ?? 0) - (points[at + 1] ?? 0);
    const lengths = Math.hypot(inX, inY) * Math.hypot(outX, outY);
    least = Math.min(least, (inX * outX + inY * outY) / lengths);
  }
  // The cosine of half the turn, from that of the turn.
  return half * (1 / Math.sqrt(Math.max(0, 1 + least) / 2) - 1);
}
