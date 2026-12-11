// The grid that Snap puts points on: how it lies on the lines of the note's
// font, the point of it nearest another, how Flat ends cuts a stroke along its
// rows, and where its columns passed as a drawing was made, told from where
// the strokes end. Plain functions, so that unit tests can check them.

import {
  unitsPerPixel,
  type Cut,
  type Stroke,
  type StrokeCuts,
} from "../format/record.ts";
import { toUnits, type InkDocument } from "../ink/document.ts";
import { lineBox } from "../ink/geometry.ts";
import type { Guide } from "./guides.ts";
import type { InputPoint } from "./pointer.ts";

/** The grid that Snap puts points on, in document pixels. */
export interface Grid {
  /**
   * How far apart its columns are, a whole number of units so that ends
   * snapped to them keep their place exactly; rows beyond the font's
   * outermost lines are as far apart.
   */
  readonly spacing: number;
  /**
   * How far apart the usual grid's columns are, on a grid finer than that:
   * how often the place of the columns repeats, in either view, so that
   * drawing on this grid leaves the usual one where it was. Without it, this
   * is the usual grid, and that is its `spacing`.
   */
  readonly period?: number;
  /** Where its rows are, top to bottom, in the line box's pixels. */
  readonly rows: readonly number[];
}

/** How many grid cells may span the x-height, fewest and most. */
export const gridCellRange = { min: 2, max: 10 } as const;

/** How many grid cells span the x-height unless the settings say otherwise. */
export const defaultGridCells = 5;

/** The x-height assumed before the note's font is measured: half an em. */
const assumedXHeight = lineBox.pxPerEm / 2;

/**
 * The x-heights the grid follows, in pixels: from a quarter of an em to a
 * whole one, which text fonts keep within, so that a font that measures
 * strangely, as one without an x might, never makes a grid of thousands of
 * rows, nor one of a single cell.
 */
const gridXHeights = {
  min: lineBox.pxPerEm / 4,
  max: lineBox.pxPerEm,
} as const;

/**
 * The grid for a font whose x-height is `xHeight` pixels, with `cells` cells
 * across that height. Its rows pass through the baseline and through each of
 * `lines`, the font's lines chosen to show, and divide the space between two
 * neighbouring ones evenly, into as many cells as come nearest the x-height's
 * own; beyond the outermost, they go on that far apart to the line box's
 * edges. Text-sized symbols can then start and end strokes on every chosen
 * line, which no evenly spaced grid could do for every font. Its columns are
 * as far apart as the x-height's rows, rounded to an even number of units, so
 * that {@link finerGrid} can halve them. An x-height outside a quarter of an
 * em to a whole one counts as the nearer of those.
 */
export function fontGrid(
  lines: readonly Guide[],
  xHeight: number,
  cells: number,
): Grid {
  const count = Number.isFinite(cells)
    ? Math.min(
        gridCellRange.max,
        Math.max(gridCellRange.min, Math.round(cells)),
      )
    : defaultGridCells;
  const followed =
    Number.isFinite(xHeight) && xHeight > 0
      ? Math.min(gridXHeights.max, Math.max(gridXHeights.min, xHeight))
      : assumedXHeight;
  const target = followed / count;
  const spacing = Math.max(
    2 / unitsPerPixel,
    (Math.round((target * unitsPerPixel) / 2) * 2) / unitsPerPixel,
  );
  const { height, baseline } = lineBox;
  const anchors = [...lines.map((line) => line.y), baseline]
    .filter((y) => Number.isFinite(y) && y >= 0 && y <= height)
    .sort((a, b) => a - b)
    .filter((y, index, all) => index === 0 || y - (all[index - 1] ?? 0) > 1e-6);
  const first = anchors[0] ?? baseline;
  const last = anchors.at(-1) ?? baseline;
  const rows: number[] = [];
  for (let y = first - spacing; y >= 0; y -= spacing) rows.unshift(y);
  anchors.forEach((y, index) => {
    rows.push(y);
    const next = anchors[index + 1];
    if (next === undefined) return;
    const band = Math.max(1, Math.round((next - y) / target));
    for (let step = 1; step < band; step++) {
      rows.push(y + ((next - y) * step) / band);
    }
  });
  for (let y = last + spacing; y <= height; y += spacing) rows.push(y);
  return { spacing, rows };
}

/**
 * The grid of a magnified view: `grid` with twice as many cells each way, its
 * columns half as far apart, and a row midway between each two of its rows and
 * past the outermost where the line box has room. Every point of `grid` is a
 * point of this one, so that a drawing started in either view lines up in the
 * other, which a grid laid out anew with twice the cells would not promise, as
 * spacings and the cells between lines are rounded.
 */
export function finerGrid(grid: Grid): Grid {
  const { spacing, rows } = grid;
  const half = spacing / 2;
  const fine = rows.flatMap((y, index) => {
    const next = rows[index + 1];
    return next === undefined ? [y] : [y, (y + next) / 2];
  });
  const first = rows[0];
  const last = rows.at(-1);
  if (first !== undefined && first - half >= 0) fine.unshift(first - half);
  if (last !== undefined && last + half <= lineBox.height) {
    fine.push(last + half);
  }
  return { spacing: half, period: grid.period ?? spacing, rows: fine };
}

/**
 * The grid a session has until its editor lays one out on the note's font:
 * rows and columns 1/8 em, 16 pixels, apart, the rows from the line box's
 * top, so that the baseline, 9 spacings down, lies on it.
 */
export const plainGrid: Grid = {
  spacing: lineBox.pxPerEm / 8,
  rows: Array.from(
    { length: lineBox.height / (lineBox.pxPerEm / 8) + 1 },
    (_, row) => (row * lineBox.pxPerEm) / 8,
  ),
};

/**
 * The grid point nearest `point`, on `grid` with its columns through
 * `originX`: the nearest column, and the nearest of its rows, so that a point
 * beyond the line box snaps to the row at its edge.
 */
export function snapToGrid(
  point: InputPoint,
  grid: Grid = plainGrid,
  originX = 0,
): InputPoint {
  const { spacing, rows } = grid;
  let y = point.y;
  let nearest = Infinity;
  for (const row of rows) {
    const distance = Math.abs(row - point.y);
    if (distance < nearest) {
      nearest = distance;
      y = row;
    }
  }
  return {
    x: Math.round((point.x - originX) / spacing) * spacing + originX,
    y,
  };
}

/** The way a stroke runs out through one of its ends, in units. */
interface EndRun {
  readonly dx: number;
  readonly dy: number;
}

/** The way from the point at `from` in `points` to the end at `at`. */
function runTo(points: readonly number[], at: number, from: number): EndRun {
  return {
    dx: (points[at] ?? 0) - (points[from] ?? 0),
    dy: (points[at + 1] ?? 0) - (points[from + 1] ?? 0),
  };
}

/**
 * The cut for an end that runs out by `run`: down or up across the row
 * through it when it runs at least as steeply as 45°, as an A's legs reach the
 * baseline. An end running more along the row than across it has none, as
 * Flat ends only ever cuts along a row: a line drawn along the baseline stays
 * whole, with its round ends.
 */
function cutOf({ dx, dy }: EndRun): Cut | undefined {
  if (Math.abs(dy) < Math.abs(dx)) return undefined;
  return dy > 0 ? "down" : "up";
}

/**
 * The way the stroke runs out through its end at `at` in `points`, stepping
 * by `step` from it along the stroke: measured from the first point at least
 * `reach` units from it, or else the farthest. Undefined if every point is
 * the end's own.
 */
function endRun(
  points: readonly number[],
  at: number,
  step: number,
  reach: number,
): EndRun | undefined {
  const away = (index: number): number =>
    Math.hypot(
      (points[at] ?? 0) - (points[index] ?? 0),
      (points[at + 1] ?? 0) - (points[index + 1] ?? 0),
    );
  let farthest: number | undefined;
  let most = 0;
  for (
    let index = at + step;
    index >= 0 && index < points.length;
    index += step
  ) {
    const distance = away(index);
    if (distance >= reach) return runTo(points, at, index);
    if (distance > most) {
      most = distance;
      farthest = index;
    }
  }
  return farthest === undefined ? undefined : runTo(points, at, farthest);
}

/**
 * Where a stroke is cut flat, for its `x, y` points in units: each end named
 * in `ends`, which lies on a grid point, along the row through it, on the side
 * away from the stroke, if it crosses that row at 45° or steeper. The way the
 * stroke runs at an end comes from the nearest point at least `reach` units
 * from it, or the farthest one; a stroke that never leaves its end, as a dot,
 * is not cut there.
 *
 * `paths` are the ways each end is measured along, if they got anywhere:
 * the stroke's own points by default; for a freehand stroke, the way the
 * pointer went, from where it was pressed to where it was let go, leaving out
 * the jumps from there to the grid points the stroke starts and ends on,
 * which say nothing of the way it ran.
 *
 * A stroke that ends on the grid point it started on has no end to cut, as a
 * closed loop has none: two ends cut there could also take a short one whole.
 */
export function gridCuts(
  points: readonly number[],
  reach: number,
  ends: { readonly start: boolean; readonly end: boolean },
  paths: {
    readonly start?: readonly number[];
    readonly end?: readonly number[];
  } = {},
): StrokeCuts | undefined {
  const last = points.length - 2;
  if (last < 2) return undefined;
  if (points[0] === points[last] && points[1] === points[last + 1]) {
    return undefined;
  }
  const { start: from = points, end: to = points } = paths;
  const startRun = ends.start
    ? (endRun(from, 0, 2, reach) ?? endRun(points, 0, 2, reach))
    : undefined;
  const lastRun = ends.end
    ? (endRun(to, to.length - 2, -2, reach) ?? endRun(points, last, -2, reach))
    : undefined;
  const start = startRun === undefined ? undefined : cutOf(startRun);
  const end = lastRun === undefined ? undefined : cutOf(lastRun);
  if (start === undefined && end === undefined) return undefined;
  return {
    ...(start === undefined ? {} : { start }),
    ...(end === undefined ? {} : { end }),
  };
}

/** `x`, in pixels, moved by whole spacings to within the first one. */
export function withinSpacing(x: number, spacing: number): number {
  return ((x % spacing) + spacing) % spacing;
}

/**
 * Whether `stroke` is the fill of a filled shape whose sides `next` draws:
 * a stroke of the same tool through the very same points, as a filled
 * ellipse or closed polygon is recorded.
 */
function filledInside(stroke: Stroke, next: Stroke | undefined): boolean {
  if (stroke.kind !== "fill" || next === undefined || next.kind === "fill") {
    return false;
  }
  const { points } = stroke;
  return (
    next.tool === stroke.tool &&
    next.points.length === points.length &&
    points.every((value, index) => value === next.points[index])
  );
}

/**
 * A best guess at where a document's grid columns pass, `columns` pixels
 * apart, in pixels within one spacing, from where its strokes start and end;
 * `fallback` for a document with no strokes. Each stroke's start and end,
 * erasers' too, mark the place within a spacing where they lie, a one-point
 * stroke's once, and a filled shape's on its sides alone, so that it counts
 * as the same shape unfilled does. An eraser's area drawn freehand starts and
 * ends at its way's end, and marks that place twice, as a stroke that started
 * and ended there would. The place marked most often wins; of places marked
 * equally often, the one that reached that count first in stroke order does,
 * so with no place marked twice, it is where the first stroke starts.
 *
 * Ends that Snap put on the grid lie on its columns, and a save moves the
 * drawing by whole pixels, so a drawing made on the grid lines up with it
 * again, however a save cropped it. They lie on the rows of `grid` too, or
 * of its finer grid, where Zoom may have put them, which a freehand end almost
 * never does. So only such ends mark places, and a drawing with none has all
 * its ends mark them: freehand ends would otherwise outvote a few on the grid
 * by chance.
 */
export function gridOriginOf(
  document: InkDocument,
  fallback = 0,
  columns = plainGrid.spacing,
  grid: Grid = plainGrid,
): number {
  const { ends } = gridMarks(document, grid);
  const origin = mostMarked(ends, Math.round(columns * unitsPerPixel));
  return origin === undefined ? fallback : origin / unitsPerPixel;
}

/**
 * The ends of `document`'s strokes that mark where its grid lies, as
 * {@link gridOriginOf} counts them, each by its x in units, in stroke order:
 * those on the rows of `grid`, or of its finer grid, which Snap put there, and
 * whether there are any; with none, every end.
 */
function gridMarks(
  document: InkDocument,
  grid: Grid,
): { readonly ends: readonly number[]; readonly placed: boolean } {
  const { rows } = grid.period === undefined ? finerGrid(grid) : grid;
  const onRows = new Set(rows.map(toUnits));
  const ends: { readonly x: number; readonly y: number }[] = [];
  const { strokes } = document;
  for (const [index, stroke] of strokes.entries()) {
    if (filledInside(stroke, strokes[index + 1])) continue;
    const { points } = stroke;
    const last = points.length - 2;
    for (const at of last > 0 ? [0, last] : [0]) {
      const x = points[at];
      const y = points[at + 1];
      if (x !== undefined && y !== undefined) ends.push({ x, y });
    }
  }
  const placed = ends.filter(({ y }) => onRows.has(y));
  return placed.length > 0
    ? { ends: placed.map(({ x }) => x), placed: true }
    : { ends: ends.map(({ x }) => x), placed: false };
}

/**
 * The place within `spacing` units that `ends` mark most often, in units, as
 * {@link gridOriginOf} says; undefined for no ends.
 */
function mostMarked(
  ends: readonly number[],
  spacing: number,
): number | undefined {
  const counts = new Map<number, number>();
  let origin: number | undefined;
  let most = 0;
  for (const x of ends) {
    const phase = ((x % spacing) + spacing) % spacing;
    const count = (counts.get(phase) ?? 0) + 1;
    counts.set(phase, count);
    if (count > most) {
      most = count;
      origin = phase;
    }
  }
  return origin;
}

/**
 * Whether a grid whose columns pass through `origin`, in pixels, lies apart
 * from the ends Snap put on `document`, as a move with Snap off leaves it
 * (#675): off the columns, in Zoom the finer grid's, that opening the
 * drawing would put the grid on, so that a draft of it keeps a grid that
 * opening the file would not give back. The place opening chooses is
 * {@link gridOriginOf}'s own, counted as the session counts it, by the usual
 * grid's spacing, and only then compared by the finer one's, as ends a half
 * cell apart count apart there. False for a drawing with no end on a row of
 * `grid`, whose grid says nothing of where Snap put anything.
 */
export function gridApart(
  document: InkDocument,
  origin: number,
  grid: Grid,
): boolean {
  if (!gridMarks(document, grid).placed) return false;
  const opened = gridOriginOf(
    document,
    origin,
    grid.period ?? grid.spacing,
    grid,
  );
  const fine = grid.period === undefined ? finerGrid(grid) : grid;
  const spacing = Math.round(fine.spacing * unitsPerPixel);
  const within = (x: number): number => {
    const units = Math.round(x * unitsPerPixel);
    return ((units % spacing) + spacing) % spacing;
  };
  return within(opened) !== within(origin);
}
