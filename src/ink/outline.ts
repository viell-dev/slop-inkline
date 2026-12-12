// Stroke outlines: the filled shape each stroke paints, smooth for a stroke
// drawn as the pointer went, and straight-sided pieces for a polygon. Both are
// part of the file format, since reopening a file draws its strokes again:
// changing how either is made changes how saved symbols look, which
// test/unit/ink/outline.test.ts pins.

import {
  unitsPerPixel,
  type PolygonStroke,
  type SmoothStroke,
  type Stroke,
} from "../format/record.ts";
import { freehandShape, type FreehandShape, type Point } from "./freehand.ts";
import type { Bounds } from "./geometry.ts";

/** A polygon's corners, in pixels. */
export type Outline = readonly Point[];

/**
 * What a stroke fills, in pixels: for a stroke drawn as the pointer went, one
 * outline traced as a smooth curve, or a circle if its path never got away from
 * its first point; or straight-sided pieces filled together, which make a
 * polygon stroke.
 */
export type StrokeShape =
  | FreehandShape
  | { readonly kind: "pieces"; readonly pieces: readonly Outline[] };

/**
 * How far a polygon's sharp corner may reach past the corner point, in
 * stroke widths: twice its width, as SVG's default miter limit of 4 allows. A
 * sharper corner's point is cut off square across its bisector there.
 */
export const cornerReach = 2;

/**
 * Cached geometry per immutable {@link Stroke}: panning, zooming, saving, and
 * measuring otherwise recompute every stroke's outline and bounds 3–5× per
 * save and on every editor redraw (5× on 1,000 smooth strokes took ~2,487 ms
 * before caching and ~64 ms after). `WeakMap` entries release automatically
 * with their stroke.
 */
const cachedStrokeShape = new WeakMap<Stroke, StrokeShape>();
const cachedDrawnShape = new WeakMap<Stroke, StrokeShape>();
const cachedRestShape = new WeakMap<Stroke, StrokeShape | null>();
const cachedStrokeBounds = new WeakMap<Stroke, Bounds | null>();

/** A stroke's points, in pixels. */
export function strokePoints(stroke: Stroke): Point[] {
  const count = Math.floor(stroke.points.length / 2);
  const points = new Array<Point>(count);
  for (let index = 0; index < count; index++) {
    const at = index * 2;
    points[index] = [
      (stroke.points[at] ?? 0) / unitsPerPixel,
      (stroke.points[at + 1] ?? 0) / unitsPerPixel,
    ];
  }
  return points;
}

/** What a stroke drawn as the pointer went fills. */
export function smoothShape(stroke: SmoothStroke): FreehandShape {
  return freehandShape(strokePoints(stroke), stroke.size / unitsPerPixel);
}

/**
 * What a stroke fills: a smooth stroke's outline or dot, a polygon's pieces,
 * or a filled stroke's inside, as a single piece that the nonzero rule fills.
 */
export function strokeShape(stroke: Stroke): StrokeShape {
  const cached = cachedStrokeShape.get(stroke);
  if (cached !== undefined) return cached;
  let shape: StrokeShape;
  if (stroke.kind === "fill") {
    shape = { kind: "pieces", pieces: [corners(stroke)] };
  } else if (stroke.kind !== "polygon") {
    shape = smoothShape(stroke);
  } else {
    shape = { kind: "pieces", pieces: polygonPieces(...polygonOf(stroke)) };
  }
  cachedStrokeShape.set(stroke, shape);
  return shape;
}

/**
 * What a stroke fills, as a renderer fills it in one path with the nonzero
 * rule: what {@link strokeShape} gives, but for a polygon, the outlines
 * around its pieces that {@link polygonOutlines} joins them into, so that no
 * seam shows where two pieces meet.
 */
export function drawnShape(stroke: Stroke): StrokeShape {
  if (stroke.kind !== "polygon") return strokeShape(stroke);
  const cached = cachedDrawnShape.get(stroke);
  if (cached !== undefined) return cached;
  const shape: StrokeShape = {
    kind: "pieces",
    pieces: polygonOutlines(...polygonOf(stroke)),
  };
  cachedDrawnShape.set(stroke, shape);
  return shape;
}

/** A polygon stroke's corners, its width, and whether it is closed. */
function polygonOf(
  stroke: PolygonStroke,
): [corners: Point[], width: number, closed: boolean] {
  const points = corners(stroke);
  const closed = isClosed(points);
  return [
    closed ? points.slice(0, -1) : points,
    stroke.size / unitsPerPixel,
    closed,
  ];
}

/** Where a shape's ink can go, or undefined for nowhere. */
function shapeBounds(shape: StrokeShape): Bounds | undefined {
  if (shape.kind === "dot") {
    const { center, radius } = shape;
    const [x, y] = center;
    return {
      left: x - radius,
      top: y - radius,
      right: x + radius,
      bottom: y + radius,
    };
  }
  return outlineBounds(
    shape.kind === "smooth" ? shape.outline : shape.pieces.flat(),
  );
}

/** The smallest box around two boxes, either of which may be nothing. */
function joined(
  a: Bounds | undefined,
  b: Bounds | undefined,
): Bounds | undefined {
  if (a === undefined || b === undefined) return a ?? b;
  return {
    left: Math.min(a.left, b.left),
    top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right),
    bottom: Math.max(a.bottom, b.bottom),
  };
}

/** Where two boxes overlap, if they do. */
function overlap(a: Bounds, b: Bounds): Bounds | undefined {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(a.right, b.right);
  const bottom = Math.min(a.bottom, b.bottom);
  return left < right && top < bottom
    ? { left, top, right, bottom }
    : undefined;
}

/**
 * Where a stroke can leave ink, in pixels, or undefined for nowhere: its
 * shape, and for a cut stroke, the rest of it inside its cut boxes, whose
 * outline is its own and can reach past the whole stroke's.
 */
export function strokeBounds(stroke: Stroke): Bounds | undefined {
  const cached = cachedStrokeBounds.get(stroke);
  if (cached !== undefined) return cached ?? undefined;
  let result: Bounds | undefined;
  if (stroke.kind === "fill") {
    // A fill stroke's bounding box is the min/max of its own vertices; scanning
    // units directly avoids allocating point tuples and deduplicated corners
    // (500 500-point fills took ~22 ms vs ~2 ms).
    const { points } = stroke;
    if (points.length >= 2) {
      let left = Infinity;
      let top = Infinity;
      let right = -Infinity;
      let bottom = -Infinity;
      for (let index = 0; index + 2 <= points.length; index += 2) {
        const x = points[index] ?? 0;
        const y = points[index + 1] ?? 0;
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
      result = {
        left: left / unitsPerPixel,
        top: top / unitsPerPixel,
        right: right / unitsPerPixel,
        bottom: bottom / unitsPerPixel,
      };
    }
  } else {
    const shape = shapeBounds(strokeShape(stroke));
    const rest = restShape(stroke);
    if (rest === undefined) {
      result = shape;
    } else {
      const reach = shapeBounds(rest);
      result =
        reach === undefined
          ? shape
          : cutBoxes(stroke).reduce(
              (bounds, box) => joined(bounds, overlap(reach, box)),
              shape,
            );
    }
  }
  cachedStrokeBounds.set(stroke, result ?? null);
  return result;
}

/** A stroke's points, in pixels, with no point repeated in a row. */
function corners(stroke: Stroke): Point[] {
  return strokePoints(stroke).filter(([x, y], index, points) => {
    const before = points[index - 1];
    return before?.[0] !== x || before[1] !== y;
  });
}

/**
 * Whether a polygon's corners close it: at least three, and the last the
 * first again.
 */
function isClosed(corners: readonly Point[]): boolean {
  const [first] = corners;
  const last = corners.at(-1);
  return (
    corners.length >= 4 &&
    first !== undefined &&
    first[0] === last?.[0] &&
    first[1] === last[1]
  );
}

/**
 * A polygon's orientation made positive, so that pieces filled together add
 * up. Its area is taken about its first corner, which keeps the sign right
 * far from the origin.
 */
function oriented(outline: Point[]): Point[] {
  const [ox, oy] = outline[0] ?? [0, 0];
  let area = 0;
  outline.forEach(([x0, y0], index) => {
    const [x1, y1] = outline[(index + 1) % outline.length] ?? [x0, y0];
    area += (x0 - ox) * (y1 - oy) - (x1 - ox) * (y0 - oy);
  });
  return area < 0 ? outline.reverse() : outline;
}

/**
 * A polygon's side as a rectangle: its corners along one long edge from the
 * side's start to its end, then along the other from its end back to its
 * start.
 */
type Rectangle = readonly [Point, Point, Point, Point];

/**
 * The wedge on the outer side of a polygon's turn at a corner. Its corners
 * are the corner point, the side before's corner on the outer edge, those out
 * beyond the sides, and the side after's corner on the outer edge, in that
 * order. `first` says whether that edge is the one each rectangle starts
 * along.
 */
interface Wedge {
  readonly corners: readonly Point[];
  readonly first: boolean;
}

/**
 * What {@link polygonPieces} makes a polygon's pieces of: a square for a
 * single corner, or else a rectangle for each side, in order, and the wedge
 * at each corner, by its index, where two sides meet and turn.
 */
type PolygonParts =
  | { readonly kind: "dot"; readonly square: Outline }
  | {
      readonly kind: "sides";
      readonly sides: readonly Rectangle[];
      readonly wedges: readonly (Wedge | undefined)[];
      readonly closed: boolean;
    };

/**
 * The parts of a polygon `width` pixels wide through `corners` in pixels, or
 * undefined when there are no corners, as {@link polygonPieces} describes.
 */
function polygonParts(
  corners: readonly Point[],
  width: number,
  closed: boolean,
): PolygonParts | undefined {
  const points = corners.filter(
    ([x, y], index) =>
      index === 0 ||
      corners[index - 1]?.[0] !== x ||
      corners[index - 1]?.[1] !== y,
  );
  const half = width / 2;
  const first = points[0];
  if (first === undefined) return undefined;
  if (points.length === 1) {
    const [x, y] = first;
    return {
      kind: "dot",
      square: [
        [x - half, y - half],
        [x + half, y - half],
        [x + half, y + half],
        [x - half, y + half],
      ],
    };
  }
  const count = points.length;
  const sideCount = closed ? count : count - 1;
  const at = (index: number): Point => points[(index + count) % count] ?? first;
  /** The unit direction of the side from corner `index` to the next. */
  const direction = (index: number): Point => {
    const [x0, y0] = at(index);
    const [x1, y1] = at(index + 1);
    const length = Math.hypot(x1 - x0, y1 - y0);
    return [(x1 - x0) / length, (y1 - y0) / length];
  };
  const sides: Rectangle[] = [];
  for (let side = 0; side < sideCount; side++) {
    const [dx, dy] = direction(side);
    const [x0, y0] = at(side);
    const [x1, y1] = at(side + 1);
    const before = !closed && side === 0 ? half : 0;
    const after = !closed && side === sideCount - 1 ? half : 0;
    const [ax, ay] = [x0 - dx * before, y0 - dy * before];
    const [bx, by] = [x1 + dx * after, y1 + dy * after];
    const [nx, ny] = [-dy * half, dx * half];
    sides.push([
      [ax + nx, ay + ny],
      [bx + nx, by + ny],
      [bx - nx, by - ny],
      [ax - nx, ay - ny],
    ]);
  }
  const reach = cornerReach * width;
  const wedges: (Wedge | undefined)[] = [];
  for (let corner = 0; corner < count; corner++) {
    if (!closed && (corner === 0 || corner === count - 1)) {
      wedges.push(undefined);
      continue;
    }
    const [ix, iy] = direction(corner - 1);
    const [ox, oy] = direction(corner);
    const cross = ix * oy - iy * ox;
    const dot = ix * ox + iy * oy;
    if (cross === 0 && dot > 0) {
      wedges.push(undefined);
      continue;
    }
    // The sides' normals on the outer side of the turn; a side doubling back
    // has two, and either does.
    const turn = cross < 0 ? -1 : 1;
    const [n1x, n1y] = [turn * iy, -turn * ix];
    const [n2x, n2y] = [turn * oy, -turn * ox];
    const [cx, cy] = at(corner);
    const p1: Point = [cx + n1x * half, cy + n1y * half];
    const p2: Point = [cx + n2x * half, cy + n2y * half];
    // The corner points along the bisector between the sides' outer edges:
    // between their normals for a gentle turn, and between their directions,
    // away from the second, for a sharp one, where each sum is well defined.
    const [bx, by] = dot > 0 ? [n1x + n2x, n1y + n2y] : [ix - ox, iy - oy];
    const spread = Math.hypot(bx, by);
    const [ux, uy] = [bx / spread, by / spread];
    const cos = n1x * ux + n1y * uy;
    const tip = cos > 0 ? half / cos : Infinity;
    // Turning this way, the outer edge is the one along the rectangles'
    // first corners, and p1 and p2 are exactly those corners; turning the
    // other way, they are exactly the others.
    const onFirst = turn < 0;
    if (tip <= reach) {
      const corners: Point[] = [
        [cx, cy],
        p1,
        [cx + ux * tip, cy + uy * tip],
        p2,
      ];
      wedges.push({ corners, first: onFirst });
      continue;
    }
    // Each outer edge runs on until it is `reach` along the bisector. A
    // corner is cut only where the edges meet more than four times as far
    // out as they start, so both run well out along it.
    const rest = reach - half * cos;
    const along1 = rest / (ix * ux + iy * uy);
    const along2 = rest / -(ox * ux + oy * uy);
    const corners: Point[] = [
      [cx, cy],
      p1,
      [p1[0] + ix * along1, p1[1] + iy * along1],
      [p2[0] - ox * along2, p2[1] - oy * along2],
      p2,
    ];
    wedges.push({ corners, first: onFirst });
  }
  return { kind: "sides", sides, wedges, closed };
}

/**
 * The pieces a polygon `width` pixels wide fills, through `corners` in
 * pixels: a rectangle along each side, and at each corner where it turns, a
 * wedge on the outer side out to where the sides' outer edges meet, cut off
 * square across the corner's bisector {@link cornerReach} widths from the
 * corner point. `closed` joins the last corner to the first; otherwise those
 * ends are square, reaching half the width past their corner. A single corner
 * is a square dot as wide as the stroke. The pieces all wind one way, so that
 * filling them together with the nonzero rule fills everything any of them
 * covers.
 */
export function polygonPieces(
  corners: readonly Point[],
  width: number,
  closed: boolean,
): Outline[] {
  const parts = polygonParts(corners, width, closed);
  if (parts === undefined) return [];
  if (parts.kind === "dot") return [oriented([...parts.square])];
  const pieces: Point[][] = parts.sides.map((side) => [...side]);
  for (const wedge of parts.wedges) {
    if (wedge !== undefined) pieces.push([...wedge.corners]);
  }
  return pieces.map(oriented);
}

/**
 * The outlines around a polygon's pieces, for a renderer to fill in their
 * place. Every point lies inside as many of them, counting each time one
 * winds round it, as of {@link polygonPieces}, but for slivers that rounding
 * leaves, as below, so the nonzero rule fills the same shape. Pieces that
 * meet share an edge, and antialiasing can leave a faint seam along it, as
 * what a renderer covers of a pixel from either side need not add up to all
 * of it. The outlines have no such edge.
 *
 * One outline runs along every side's first long edge and back along the
 * second; a closed polygon has one each way. At a corner where the sides
 * turn, the edge on the outer side goes round the wedge, and the one on the
 * inner side goes in to the corner point and out again, along the parts of
 * the rectangles' ends that lie inside the other rectangle. Left out are the
 * wedge's two edges from the corner point and the outer halves of the ends
 * they lie along, each traversed once each way, so the count stays the same
 * everywhere. Where the sides go straight on, the edge goes straight across,
 * leaving out both rectangles' ends, which are the same but for rounding.
 *
 * So it does on the inner side where the sides go on in a line at an angle,
 * and their directions round apart in the last bit, which makes a wedge of no
 * width: the ends' inner halves would there be one segment, traversed both
 * ways, and the sliver left out between them, about 1e-15 px², is wound round
 * once rather than twice.
 */
export function polygonOutlines(
  corners: readonly Point[],
  width: number,
  closed: boolean,
): Outline[] {
  const parts = polygonParts(corners, width, closed);
  if (parts === undefined) return [];
  if (parts.kind === "dot") return [oriented([...parts.square])];
  const { sides, wedges } = parts;
  const count = wedges.length;
  /**
   * Where the inner edge goes at a corner, between `end`, the side before's
   * corner on it, and `start`, the side after's: in to the corner point and
   * out again, or straight across where those are one point.
   */
  const inner = (wedge: Wedge, end?: Point, start?: Point): Point[] =>
    end === undefined || start === undefined || onePoint(end, start, width)
      ? []
      : wedge.corners.slice(0, 1);
  const out: Point[] = [];
  const back: Point[] = [];
  sides.forEach(([start, end], side) => {
    extend(out, [start, end]);
    const after = (side + 1) % count;
    const wedge = wedges[after];
    if (wedge === undefined) return;
    extend(
      out,
      wedge.first ? beyond(wedge) : inner(wedge, end, sides[after]?.[0]),
    );
  });
  for (let side = sides.length - 1; side >= 0; side--) {
    const [, , end, start] = sides[side] ?? [];
    extend(back, [end, start]);
    const wedge = wedges[side];
    if (wedge === undefined) continue;
    const before = sides[(side + count - 1) % count];
    extend(
      back,
      wedge.first ? inner(wedge, before?.[2], start) : beyond(wedge).reverse(),
    );
  }
  // Along the first long edges and back winds a rectangle the other way from
  // its piece, which `oriented` turns round.
  return (parts.closed ? [out, back] : [[...out, ...back]]).map((outline) =>
    unclosed(outline).reverse(),
  );
}

/** A wedge's corners out beyond the sides, between theirs on its edge. */
function beyond(wedge: Wedge): Point[] {
  return wedge.corners.slice(2, -1);
}

/**
 * Whether two rectangles' corners, each a corner point and half of `width`
 * along a unit normal, are one point but for rounding: closer than 2^-40 of
 * their size, where rounding moves each by about 2^-52 of it. Sides that turn
 * put them further apart, but for a turn too small to show, where what lies
 * between them is inside both rectangles.
 */
function onePoint([ax, ay]: Point, [bx, by]: Point, width: number): boolean {
  const size = Math.abs(ax) + Math.abs(ay) + width;
  return Math.abs(ax - bx) + Math.abs(ay - by) <= size * 2 ** -40;
}

/** Adds points to an outline, but none that is the one before again. */
function extend(
  outline: Point[],
  points: readonly (Point | undefined)[],
): void {
  for (const point of points) {
    if (point === undefined) continue;
    const last = outline.at(-1);
    if (last?.[0] !== point[0] || last[1] !== point[1]) outline.push(point);
  }
}

/** An outline without a last corner that is its first again. */
function unclosed(outline: Point[]): Point[] {
  const [first] = outline;
  const last = outline.at(-1);
  if (
    outline.length > 1 &&
    first?.[0] === last?.[0] &&
    first?.[1] === last?.[1]
  ) {
    outline.pop();
  }
  return outline;
}

/**
 * The boxes a stroke's cuts take away, in pixels: past the horizontal line
 * through each cut end, as far as the brush reaches from that end and a pixel
 * more for its soft edge. Only the end's own ink goes there:
 * {@link uncutRest} draws the rest of the stroke in them again.
 */
export function cutBoxes(stroke: Stroke): Bounds[] {
  if (stroke.kind !== undefined) return [];
  const { cut, points } = stroke;
  if (cut === undefined) return [];
  const last = points.length - 2;
  const reach = stroke.size / unitsPerPixel + 1;
  const boxes: Bounds[] = [];
  for (const [direction, at] of [
    [cut.start, 0],
    [cut.end, last],
  ] as const) {
    if (direction === undefined || at < 0) continue;
    const x = (points[at] ?? 0) / unitsPerPixel;
    const y = (points[at + 1] ?? 0) / unitsPerPixel;
    const across = { left: x - reach, right: x + reach };
    boxes.push(
      direction === "down"
        ? { ...across, top: y, bottom: y + reach }
        : { ...across, top: y - reach, bottom: y },
    );
  }
  return boxes;
}

/**
 * A cut stroke without the ends that are cut: its points, leaving out from
 * each cut end those less than twice the brush's width from it along the
 * stroke, so that what is left, round ends and all, stays clear of the cut
 * boxes but for other parts of the stroke that pass through them, as when it
 * comes back near an end. Undefined when nothing is left, or the stroke has
 * no cuts.
 */
export function uncutRest(stroke: SmoothStroke): SmoothStroke | undefined {
  const { cut, points } = stroke;
  if (cut === undefined) return undefined;
  const count = points.length / 2;
  const trim = 2 * stroke.size;
  /** The first point, stepping by `step` from `at`, at least `trim` along. */
  const beyond = (at: number, step: number): number => {
    let along = 0;
    let index = at;
    while (along < trim) {
      const next = index + step;
      if (next < 0 || next >= count) return next;
      const dx = (points[next * 2] ?? 0) - (points[index * 2] ?? 0);
      const dy = (points[next * 2 + 1] ?? 0) - (points[index * 2 + 1] ?? 0);
      // Not `Math.hypot`, which rounds differently from one engine to another:
      // a walk can land exactly on `trim`, and this decides which point it is.
      along += Math.sqrt(dx * dx + dy * dy);
      index = next;
    }
    return index;
  };
  const first = cut.start === undefined ? 0 : beyond(0, 1);
  const last = cut.end === undefined ? count - 1 : beyond(count - 1, -1);
  if (first > last || first >= count || last < 0) return undefined;
  return {
    tool: stroke.tool,
    size: stroke.size,
    points: points.slice(first * 2, (last + 1) * 2),
  };
}

/**
 * What a cut stroke fills in its cut boxes: the outline of its
 * {@link uncutRest}. Undefined when nothing is left, or it has no cuts.
 */
export function restShape(stroke: Stroke): StrokeShape | undefined {
  if (stroke.kind !== undefined || stroke.cut === undefined) return undefined;
  const cached = cachedRestShape.get(stroke);
  if (cached !== undefined) return cached ?? undefined;
  const rest = uncutRest(stroke);
  const shape = rest === undefined ? undefined : smoothShape(rest);
  cachedRestShape.set(stroke, shape ?? null);
  return shape;
}

/** The outline's bounding box, or undefined when it has no corners. */
export function outlineBounds(outline: Outline): Bounds | undefined {
  if (outline.length === 0) return undefined;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const point of outline) {
    const x = point[0];
    const y = point[1];
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    if (y > bottom) bottom = y;
  }
  return { left, top, right, bottom };
}

/** Where a path goes: the subset of a canvas context's path methods used. */
export interface PathSink {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
  ): void;
  closePath(): void;
}

/**
 * Adds an outline to a path as a closed, smooth curve: quadratic curves
 * through the midpoints of its edges, with its corners as control points.
 *
 * Uses scalar coordinates in an indexed loop instead of per-vertex `[x, y]`
 * midpoint allocations: runs on every corner of every stroke on every draw
 * (~53 ms -> ~3.5 ms for 1,000 smooth and 100 fill strokes).
 */
export function traceOutline(outline: Outline, path: PathSink): void {
  const count = outline.length;
  const first = outline[0];
  if (first === undefined) return;
  const firstX = first[0];
  const firstY = first[1];
  const second = outline[1] ?? first;
  let currX = second[0];
  let currY = second[1];
  path.moveTo((firstX + currX) / 2, (firstY + currY) / 2);
  for (let index = 1; index < count; index++) {
    const next = outline[index + 1] ?? first;
    const nextX = next[0];
    const nextY = next[1];
    path.quadraticCurveTo(
      currX,
      currY,
      (currX + nextX) / 2,
      (currY + nextY) / 2,
    );
    currX = nextX;
    currY = nextY;
  }
  path.quadraticCurveTo(
    firstX,
    firstY,
    (firstX + second[0]) / 2,
    (firstY + second[1]) / 2,
  );
  path.closePath();
}

/**
 * Adds what a stroke fills to a path: its outline as {@link traceOutline}
 * does, its circle, or each of a polygon's pieces with straight sides.
 */
export function traceShape(shape: StrokeShape, path: PathSink): void {
  if (shape.kind === "smooth") {
    traceOutline(shape.outline, path);
    return;
  }
  if (shape.kind === "dot") {
    const [x, y] = shape.center;
    path.moveTo(x + shape.radius, y);
    path.arc(x, y, shape.radius, 0, 2 * Math.PI);
    path.closePath();
    return;
  }
  for (const piece of shape.pieces) {
    const first = piece[0];
    if (first === undefined) continue;
    path.moveTo(first[0], first[1]);
    // Indexed loop avoids cloning `piece` with `[first, ...rest]` on large
    // freehand eraser fill strokes.
    for (let index = 1; index < piece.length; index++) {
      const point = piece[index];
      if (point !== undefined) path.lineTo(point[0], point[1]);
    }
    path.closePath();
  }
}
