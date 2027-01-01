// A drawing session: the document being edited, its undo history, the
// current brush, and the stroke being drawn. Plain state with no canvas or
// Obsidian, so that unit tests can drive it.

import { unitsPerPixel, type Stroke, type Tool } from "../format/record.ts";
import {
  documentMover,
  moveDocumentInUnits,
  toUnits,
  type InkDocument,
} from "../ink/document.ts";
import { History } from "../ink/history.ts";
import type { BoxLine } from "./box.ts";
import { defaultBrushWidth } from "./brushes.ts";
import { ellipseLine } from "./ellipse.ts";
import {
  gridCuts,
  gridOriginOf,
  plainGrid,
  snapToGrid,
  withinSpacing,
  type Grid,
} from "./grid.ts";
import {
  PathPlacer,
  pathParts,
  type PathMarks,
  type PathNode,
  type PathPointer,
  type PathReach,
  type PathState,
} from "./path.ts";
import type { InputPoint } from "./pointer.ts";
import { rectangleLine } from "./rectangle.ts";
import { sweptStroke, SweepWay } from "./sweep.ts";

/**
 * The longest gap left between two recorded points, in document pixels. A
 * fast stroke reports few points, and perfect-freehand's streamline, which
 * pulls each point towards the one before, would then cut its corners, so
 * longer gaps are filled with points along the straight line between. An
 * eraser's sweep, which follows straight lines between its points exactly,
 * needs none.
 */
export const maxGap = 2;

/** How far Move's drag moves the drawing, in units each way. */
export interface DragOffset {
  readonly dxUnits: number;
  readonly dyUnits: number;
}

/**
 * Where a straight segment that Shift draws starts, and how many values of
 * the stroke's points lead up to there, the start included.
 */
interface StraightAnchor {
  readonly point: InputPoint;
  readonly length: number;
}

/**
 * How far Move moves the drawing when a drag's pointer has moved `dx` and `dy`
 * document pixels from where it was pressed, or a step asks for as much: to
 * the nearest whole pixel each way, or with `cell`, the grid's spacing, by
 * the nearest whole number of cells. Whole pixels keep a save's pixels and
 * record what they were, as a save crops on whole pixels, and they keep a
 * base layer on its pixels. A cell is a whole number of units, but often not
 * of pixels: across too, the drawing goes by exactly that, so that the grid's
 * columns, which go with it, land on columns, and the grid stays where it
 * shows.
 */
export function dragOffset(dx: number, dy: number, cell?: number): DragOffset {
  // Adding 0 makes the -0 that rounding a small negative number gives 0.
  if (cell === undefined) {
    return {
      dxUnits: toUnits(Math.round(dx)) + 0,
      dyUnits: toUnits(Math.round(dy)) + 0,
    };
  }
  const units = toUnits(cell);
  return {
    dxUnits: Math.round(dx / cell) * units + 0,
    dyUnits: Math.round(dy / cell) * units + 0,
  };
}

/**
 * The whole drawing being dragged with Move: the document and the grid's
 * columns as the press took hold of them, where the pointer was pressed and
 * last was, in document pixels, how far that moves the drawing, whether by
 * whole grid cells, and the document moved so far, which the session shows as
 * its own until the drag ends.
 */
interface DrawingDrag extends DrawingMove {
  from: InkDocument;
  gridOrigin: number;
  start: InputPoint;
  at: InputPoint;
  moved: InkDocument;
}

/**
 * How far Move moves the drawing, by a drag or a step, and whether it goes by
 * whole grid cells.
 */
interface DrawingMove {
  offset: DragOffset;
  byCells: boolean;
}

/**
 * How far the grid's columns go across with the drawing as `move` moves it,
 * in pixels: as far as the drawing while it goes by whole cells, which lands
 * each column on another, so that the grid shows still and what Snap put on
 * it stays there; and nowhere while it moves freely, by pixels, as the grid
 * then stays where it shows and the drawing moves over it (#675).
 */
function columnsMoved({ offset, byCells }: DrawingMove): number {
  return byCells ? offset.dxUnits / unitsPerPixel : 0;
}

/**
 * `stroke` as a stroke for each of its parts, if it is a smooth stroke:
 * `joins` are where one part ends and the next starts, each the index in its
 * points of that point's `x`. Each part has the stroke's tool and size, and
 * its points from one join to the next, both included, so that it starts on
 * the point the part before it ends on, and their round ends meet there as
 * the brush leaves a corner. One smooth stroke turning sharply on a point
 * would not: its outline is made for the way a pointer goes, and bulges and
 * folds there (#647). The stroke's cut start goes with the first part and its
 * cut end with the last, so that a corner between parts is never cut. A join
 * not between the stroke's ends, or not after the one before, is passed
 * over, so that each part leaves its first point. Any other stroke, and a
 * stroke with no joins, stays as it is.
 */
export function splitStroke(
  stroke: Stroke,
  joins: readonly number[],
): Stroke[] {
  if (stroke.kind !== undefined) return [stroke];
  const { tool, size, points, cut } = stroke;
  const last = points.length - 2;
  const bounds = [0];
  for (const at of joins) {
    if (at > (bounds.at(-1) ?? 0) && at < last) bounds.push(at);
  }
  if (bounds.length === 1) return [stroke];
  bounds.push(last);
  const final = bounds.length - 2;
  return bounds.slice(1).map((end, index) => {
    const part = { tool, size, points: points.slice(bounds[index], end + 2) };
    const start = index === 0 ? cut?.start : undefined;
    const stop = index === final ? cut?.end : undefined;
    if (start === undefined && stop === undefined) return part;
    return {
      ...part,
      cut: {
        ...(start === undefined ? {} : { start }),
        ...(stop === undefined ? {} : { end: stop }),
      },
    };
  });
}

/**
 * How far the points of a shape along one straight line may lie from it, in
 * units, once each is rounded to whole units: a point moves by up to half the
 * root of two, and so does the line between two others. It is under a tenth of
 * a pixel, so a fill this thin would hardly show.
 */
const straightTolerance = 1.5;

/**
 * Whether `points`, a shape's in units, `x, y` each, enclose any area for a
 * fill: three or more, not all on one line, to {@link straightTolerance}. A
 * fill of fewer is none that a file can hold, and one of points along a line
 * shows nothing.
 */
export function enclosesArea(points: readonly number[]): boolean {
  // Of points along a line, the one farthest from any is at an end of it.
  const from = farthestFrom(points, 0);
  const to = farthestFrom(points, from);
  const x = points[from] ?? 0;
  const y = points[from + 1] ?? 0;
  const dx = (points[to] ?? 0) - x;
  const dy = (points[to + 1] ?? 0) - y;
  const beside = straightTolerance * Math.hypot(dx, dy);
  for (let index = 0; index + 1 < points.length; index += 2) {
    const across =
      dx * ((points[index + 1] ?? 0) - y) - dy * ((points[index] ?? 0) - x);
    if (Math.abs(across) > beside) return true;
  }
  return false;
}

/**
 * The index of the `x` of the point of `points`, `x, y` each, that is farthest
 * from the one at `from`, or `from` itself if none is anywhere else.
 */
function farthestFrom(points: readonly number[], from: number): number {
  const x = points[from] ?? 0;
  const y = points[from + 1] ?? 0;
  let farthest = from;
  let most = 0;
  for (let index = 0; index + 1 < points.length; index += 2) {
    const away = Math.hypot(
      (points[index] ?? 0) - x,
      (points[index + 1] ?? 0) - y,
    );
    if (away > most) [farthest, most] = [index, away];
  }
  return farthest;
}

/** What undo and redo step through: the drawing, and where its grid lies. */
interface SessionState {
  readonly document: InkDocument;
  /**
   * An x the grid's columns pass through, in pixels, or undefined where the
   * document's strokes say, on whatever grid the session has, as for the
   * drawing it opened with.
   */
  readonly gridOrigin: number | undefined;
}

/**
 * A stroke being drawn: its brush and its points so far, in units, `x, y`
 * each.
 */
interface ActiveStroke {
  readonly tool: Tool;
  readonly size: number;
  readonly points: number[];
  /** Whether its ends are cut flat where Snap put them on the grid. */
  readonly flat: boolean;
  /** Whether Snap started it on the grid, so that its start is cut flat. */
  readonly onGrid: boolean;
  /** Whether it is a polygon, whose points are the corners placed so far. */
  readonly polygon: boolean;
  /**
   * For a shape dragged across a box, what gives its line there; undefined for
   * anything else.
   */
  readonly boxLine: BoxLineOf | undefined;
  /**
   * For a shape dragged across a box, whether its points are now a polygon's
   * corners, as {@link BoxLine} says; false for anything else.
   */
  sided: boolean;
  /**
   * For a path, its points and handles as they are placed; its points here
   * stay empty, as its stroke is made from the curve through them.
   */
  readonly path: PathPlacer | undefined;
  /**
   * Whether it is an eraser's stroke drawn as the pointer goes, started
   * without Flat ends and the grid both on. Its freehand way is simplified
   * while it is drawn. One started with both on is a smooth stroke instead.
   */
  readonly sweep: SweepWay | undefined;
}

/** The point `along` the way from `from` to `to`. */
function between(from: InputPoint, to: InputPoint, along: number): InputPoint {
  return {
    x: from.x + (to.x - from.x) * along,
    y: from.y + (to.y - from.y) * along,
  };
}

/** A polygon's corners `points`, and the first again, which closes it. */
function closedOnFirst(points: readonly number[]): number[] {
  return [...points, ...points.slice(0, 2)];
}

/** Neither end of a stroke is cut, as for a polygon. */
const uncut = { start: false, end: false } as const;

/**
 * What the pointer draws on the drawing area: a stroke as it goes, an ellipse
 * or a rectangle across the box dragged, a polygon with a corner at each
 * click, or a path, a curve placed by its points.
 */
export type Shape = "free" | "ellipse" | "rectangle" | "polygon" | "path";

/**
 * What gives the line of a shape across the box from one point to another, in
 * document pixels: with `equal`, the box is made square, as Shift makes it,
 * and the line is `width` wide, or 0 for the edge of a fill alone.
 */
type BoxLineOf = (
  from: InputPoint,
  to: InputPoint,
  equal: boolean,
  width: number,
) => BoxLine;

/** The shapes dragged across a box, and what gives each one's line. */
const boxLines: Readonly<Partial<Record<Shape, BoxLineOf>>> = {
  ellipse: ellipseLine,
  rectangle: rectangleLine,
};

/**
 * How far apart the points along a path's curve are saved, at most, in
 * document pixels: close enough that the smoothing of {@link Stroke}s without
 * a kind keeps to the curve.
 */
const curveSpacing = maxGap / 2;

/**
 * How near a release must be to a polygon's first corner, in document pixels,
 * to close it there, when it is not on the grid: the brush's radius, or this
 * if that is smaller.
 */
const closingReachMin = 4;

export class DrawingSession {
  readonly #history: History<SessionState>;
  #saved: InkDocument;
  #active: ActiveStroke | undefined;
  /**
   * The way the pointer went for the stroke being drawn, in units: where it
   * was pressed and each point it reported, before any went to the grid, with
   * a straight segment as where the pointer is at its end now. Empty for an
   * eraser's sweep, whose ends are not cut.
   */
  #pointer: number[] = [];
  /** Whether the last of {@link #pointer} is a straight segment's end. */
  #pointerStraight = false;
  /**
   * Whether the stroke being drawn went straight from its first move, from
   * the grid point it starts on, whose start then goes by its ink.
   */
  #straightStart = false;
  /** The last input point of the stroke being drawn, before rounding. */
  #last: InputPoint | undefined;
  /** Where a straight segment of the stroke being drawn starts. */
  #anchor: StraightAnchor | undefined;
  /**
   * Where each straight part of the stroke being drawn starts and ends
   * between its ends, in order: the index in its points of each such point's
   * `x`. The stroke is saved as a stroke for each part between two of them,
   * as {@link splitStroke} says.
   */
  #joins: number[] = [];
  /** Where an ellipse or a rectangle being drawn started, a box's corner. */
  #corner: InputPoint | undefined;
  /**
   * Whether the box of the ellipse or rectangle being drawn is square, as
   * Shift makes it, for a circle or a square.
   */
  #equal = false;
  /**
   * Whether the pointer has moved since the press: an eraser's sweep that has
   * not is the brush's circle at the point the press placed, however Shift
   * and Snap change before it does.
   */
  #left = false;
  /**
   * Whether Shift is down now, as the last pointer event or {@link holdShift}
   * said: for a move that the pointer did not report, as {@link follow}
   * takes.
   */
  #shiftNow = false;
  /**
   * Where the pointer last was for the stroke being drawn, before it went to
   * the grid: where it was pressed, last moved to, or let go.
   */
  #at: InputPoint | undefined;
  /**
   * Where the pointer is for the polygon being placed, before snapping: its
   * next corner goes there, or with Snap to the grid point nearest it.
   */
  #next: InputPoint | undefined;
  /** Whether the press that started the polygon being placed is still down. */
  #starting = false;
  /**
   * Whether Snap put each corner of the polygon being placed on the grid, for
   * clicks on it, as Snap can be turned on or off between them.
   */
  #snaps: boolean[] = [];
  /**
   * The polygon or path that {@link drop} dropped, with its corners' snaps,
   * for {@link undo} to bring back, until anything else is drawn, the
   * drawing or its history changes, or another shape is chosen; and whether
   * {@link clear} dropped it with the drawing, in the step that cleared it,
   * which Undo then takes back with it.
   */
  #dropped:
    | {
        readonly active: ActiveStroke;
        readonly snaps: readonly boolean[];
        readonly cleared: boolean;
      }
    | undefined;
  tool: Tool = "pen";
  #shape: Shape = "free";
  #fill = false;
  #fillOnly = false;
  /**
   * The brush width, in drawing pixels, that the pen or the eraser draws
   * with; the editor sets it for the tool chosen, as tools.ts says.
   */
  width = defaultBrushWidth;

  /** What dragging draws, with the pen or the eraser. */
  get shape(): Shape {
    return this.#shape;
  }

  /**
   * Chooses what dragging draws. Another shape forgets one that {@link drop}
   * dropped, as {@link undo} would otherwise bring back a shape not chosen.
   */
  set shape(shape: Shape) {
    if (shape !== this.#shape) this.#dropped = undefined;
    this.#shape = shape;
  }

  /**
   * Whether an ellipse, a rectangle, or a polygon or a path closed on its first
   * point is drawn filled, as it is drawn and placed: its line at the brush's
   * width, as without fill, and everything inside it; or with {@link fillOnly}
   * on, its fill alone.
   */
  get fill(): boolean {
    return this.#fill;
  }

  set fill(fill: boolean) {
    if (fill === this.#fill) return;
    this.#fill = fill;
    this.#placeAgain();
  }

  /**
   * Whether {@link fill} draws a shape as its fill alone: exactly the area
   * within its points, or within the box dragged, with nothing along them, so
   * that the brush has no part in it. A polygon or a path left open is then
   * the area through the points it has, as a fill has no open form.
   */
  get fillOnly(): boolean {
    return this.#fillOnly;
  }

  set fillOnly(fillOnly: boolean) {
    if (fillOnly === this.#fillOnly) return;
    this.#fillOnly = fillOnly;
    this.#placeAgain();
  }

  /** Whether the shape chosen is drawn as its fill alone, as its toggles say. */
  get fillsAlone(): boolean {
    return this.fill && this.fillOnly && this.shape !== "free";
  }

  /**
   * How near a press must be to the mark of a path's point, other than its
   * first, or of a handle's end, to take hold of it, in document pixels: about
   * as near as the mark is drawn, which the editor sets as the drawing area's
   * scale changes, since the marks keep their size on the screen. A polygon's
   * last corner is as near, though it has no mark: see {@link #endingReach}.
   */
  markReach = closingReachMin;
  /**
   * Whether points go to the grid, as the editor's Grid and Snap both on say:
   * every point the pointer places, a stroke's start and end, the end of a
   * straight part, the corners of an ellipse's or a rectangle's box, a
   * polygon's corners, and a path's points and handles' ends, goes to the grid
   * point nearest it, and Move's drag, and Up and Down ({@link moveStep}), go
   * by whole cells. Shift has nothing to do with it.
   */
  #snap = false;
  /**
   * Whether strokes drawn as the pointer goes from now on stop flush with the
   * row through an end that Snap put on the grid, rather than rounding past
   * it. Shapes never do: an ellipse and a rectangle have no ends, and a
   * polygon keeps its square ones.
   */
  flatEnds = false;
  #grid: Grid = plainGrid;
  /** A grid laid out while a stroke was being drawn, for when it ends. */
  #nextGrid: Grid | undefined;
  /**
   * What the last {@link moveDrawing} made, as moves in a row are one step,
   * until anything else happens to the history or the saved drawing.
   */
  #moved: InkDocument | undefined;
  /** The whole drawing being dragged with Move ({@link startDrag}). */
  #drag: DrawingDrag | undefined;
  /** The last guess at a document's grid, for {@link gridOrigin}. */
  #guessed:
    | {
        document: InkDocument;
        spacing: number;
        readonly rows: readonly number[];
        origin: number;
      }
    | undefined;

  constructor(initial: InkDocument) {
    this.#history = new History({ document: initial, gridOrigin: undefined });
    this.#saved = initial;
  }

  /** The grid that Snap puts points on, which the editor lays out on its font. */
  get grid(): Grid {
    return this.#grid;
  }

  /**
   * Lays out another grid, as when the font is measured again. While a
   * stroke is being drawn, it waits until the stroke ends, so that a stroke
   * starts and ends on one grid, and the grid shown is the one it snaps to.
   */
  set grid(grid: Grid) {
    if (this.#active === undefined) {
      this.#grid = grid;
      this.#nextGrid = undefined;
    } else {
      this.#nextGrid = grid;
    }
  }

  /** Takes up a grid laid out while the stroke just ended was drawn. */
  #takeNextGrid(): void {
    if (this.#nextGrid === undefined) return;
    this.#grid = this.#nextGrid;
    this.#nextGrid = undefined;
  }

  /**
   * How far apart the usual grid's columns are, on a finer grid too: the
   * spacing that {@link gridOrigin} is kept within, so that it means the same
   * in either view, and strokes on a finer grid leave the usual one in place.
   */
  get #period(): number {
    return this.grid.period ?? this.grid.spacing;
  }

  /**
   * Where the grid's columns pass, in document pixels within one spacing of
   * the usual grid, as columns of a finer one pass there too. It moves with
   * the drawing when a save moves that, as the view does, with a restored
   * one, and with a move by whole cells, but not with a move by pixels.
   */
  get gridOrigin(): number {
    const period = this.#period;
    const drag = this.#drag;
    if (drag !== undefined) {
      return withinSpacing(drag.gridOrigin + columnsMoved(drag), period);
    }
    const { document, gridOrigin } = this.#history.present;
    if (gridOrigin !== undefined) return withinSpacing(gridOrigin, period);
    const { grid } = this;
    const guessed = this.#guessed;
    // The editor lays out an equal grid afresh for every frame it renders.
    if (
      guessed?.document === document &&
      guessed.spacing === period &&
      guessed.rows.length === grid.rows.length &&
      guessed.rows.every((row, index) => row === grid.rows[index])
    ) {
      return guessed.origin;
    }
    const origin = this.#guessOrigin(document);
    this.#guessed = { document, spacing: period, rows: grid.rows, origin };
    return origin;
  }

  #guessOrigin(document: InkDocument): number {
    return gridOriginOf(document, 0, this.#period, this.grid);
  }

  /** Whether points go to the grid, as {@link #snap} says. */
  get snap(): boolean {
    return this.#snap;
  }

  /**
   * Turns snapping on or off, and places again at once what the pointer is
   * placing, as {@link #placeAgain} says, or the drawing being dragged with
   * Move.
   */
  set snap(snap: boolean) {
    if (snap === this.#snap) return;
    this.#snap = snap;
    if (this.#drag !== undefined) {
      this.#placeDrag(this.#drag);
      return;
    }
    this.#placeAgain();
  }

  /**
   * Places again what the pointer is placing, from where it last was, as Snap
   * or the fill changes, so that what shows is what a release there would
   * leave: the corner of an ellipse's or a rectangle's box, the end of a
   * straight part, and a path's next point or what a press on it drags.
   * Nothing is added: a freehand stroke's end goes to the grid only as it is
   * let go, and a polygon's next corner and an eraser's sweep are worked out
   * afresh each time they show.
   */
  #placeAgain(): void {
    const active = this.#active;
    if (active?.path !== undefined) {
      if (this.#next !== undefined) {
        active.path.move(this.#pathPointer(this.#next), this.#reach(active));
      }
      return;
    }
    const at = this.#at;
    if (active === undefined || active.polygon || at === undefined) return;
    if (this.#corner !== undefined) this.#drawBox(active, this.#corner, at);
    else if (this.#anchor !== undefined) {
      this.#drawSegment(active, this.#anchor, at);
    }
  }

  /** Where `point` goes: on the grid while snapping, and else where it is. */
  #snapped(point: InputPoint): InputPoint {
    return this.snap ? snapToGrid(point, this.grid, this.gridOrigin) : point;
  }

  /** The drawing: as Move's drag has moved it so far, while it is dragged. */
  get document(): InkDocument {
    return this.#drag?.moved ?? this.#history.present.document;
  }

  /** The document as last saved, or as opened. */
  get saved(): InkDocument {
    return this.#saved;
  }

  /** The stroke size for the current brush, in units: its diameter. */
  get size(): number {
    return toUnits(this.width);
  }

  get canUndo(): boolean {
    return (
      this.#active === undefined &&
      this.#drag === undefined &&
      (this.#dropped !== undefined || this.#history.canUndo)
    );
  }

  get canRedo(): boolean {
    return (
      this.#active === undefined &&
      this.#drag === undefined &&
      this.#history.canRedo
    );
  }

  /** Whether the document differs from the last saved one. */
  get dirty(): boolean {
    return this.document !== this.#saved || this.#active !== undefined;
  }

  get drawing(): boolean {
    return this.#active !== undefined;
  }

  /** Whether Move is dragging the whole drawing ({@link startDrag}). */
  get dragging(): boolean {
    return this.#drag !== undefined;
  }

  /**
   * Whether a polygon or a path is being placed, a point at a time, a path
   * that has ended and waits to be made ink too.
   */
  get placing(): boolean {
    return this.#active?.polygon === true || this.placingPath;
  }

  /** Whether a path is being placed, or has ended and waits to be made ink. */
  get placingPath(): boolean {
    return this.#active?.path !== undefined;
  }

  /**
   * Where a path stands before it is made ink, as {@link PathState} says, or
   * undefined while there is none.
   */
  get pathState(): PathState | undefined {
    return this.#active?.path?.state;
  }

  /**
   * Whether a path has ended or closed, and waits for its points and handles
   * to be adjusted until it is made ink.
   */
  get adjustingPath(): boolean {
    const state = this.pathState;
    return state !== undefined && state !== "placing";
  }

  /**
   * The points and handles of a path being placed or adjusted, and what a
   * press would take hold of, for the drawing area to show; undefined for
   * anything else.
   */
  get pathMarks(): PathMarks | undefined {
    return this.#active?.path?.marks;
  }

  /** The captured brush diameter, without copying the active stroke's points. */
  get activeSize(): number | undefined {
    return this.#active?.size;
  }

  /**
   * A polygon or a path being placed, or a path waiting to be made ink, as
   * the ink it would be now: just what {@link end} commits without a release,
   * as when saving, with the points it has, open, or closed if it closed. So
   * a draft keeps it as a finished stroke is kept. None while there is none,
   * and for a stroke being dragged, which the pointer has yet to finish.
   */
  get placedStrokes(): readonly Stroke[] {
    const active = this.#active;
    return active === undefined ? [] : this.#placedInk(active);
  }

  /**
   * What `active` commits when it ends without a release, if it is a polygon
   * or a path being placed: the corners or points it has, open, or closed for
   * a path that closed. None for anything else.
   */
  #placedInk(active: ActiveStroke): Stroke[] {
    if (active.polygon) return this.#strokes(active, uncut, false);
    const { path } = active;
    if (path === undefined) return [];
    return this.#pathStrokes(active, path.nodes, path.state === "closed");
  }

  /**
   * The strokes being drawn, as they would be committed now: one, a filled
   * shape's two, or a stroke for each part of one that Shift drew straight
   * parts in. None while nothing is being drawn. A stroke is cut at
   * its start if that is on the grid, and its end comes to the grid only as
   * it is let go; but an eraser's sweep is just what {@link end} commits,
   * with the pointer let go where it is. A polygon or a path being placed is
   * shown as a click where the pointer is would leave it, and a path that has
   * ended as it is.
   */
  get activeStrokes(): readonly Stroke[] {
    const active = this.#active;
    if (active === undefined) return [];
    if (active.path !== undefined) {
      const { nodes, closed } = active.path.shown;
      return this.#pathStrokes(active, nodes, closed);
    }
    if (active.polygon) {
      const { points, closed } = this.#shownPolygon(active);
      return this.#strokes({ ...active, points }, uncut, closed && this.fill);
    }
    if (active.sweep !== undefined) return this.#ending(active, this.#at);
    return this.#strokes(
      active,
      { start: active.onGrid, end: false },
      this.#corner !== undefined && this.fill,
      { start: this.#straightStart ? undefined : this.#path() },
    ).flatMap((stroke) => splitStroke(stroke, this.#joins));
  }

  /**
   * The points of the shape being drawn as its fill alone, in units, while
   * they enclose no area, so that {@link activeStrokes} has nothing of it: for
   * the drawing area to show where it is. Undefined for anything else.
   */
  get emptyShape(): readonly number[] | undefined {
    const active = this.#active;
    if (active === undefined || !this.#leavesFill(active)) return undefined;
    let { points }: { readonly points: readonly number[] } = active;
    if (active.polygon) ({ points } = this.#shownPolygon(active));
    if (active.path !== undefined) {
      const { nodes, closed } = active.path.shown;
      points = this.#pathCurves(active, nodes, closed).whole;
    }
    return enclosesArea(points) ? undefined : points;
  }

  /**
   * The corners of the polygon `active` as a click where the pointer is would
   * leave them: with the next one there; or closed, on its first corner; or
   * ended, on its last. Those it has, until the pointer is known to be
   * anywhere.
   */
  #shownPolygon(active: ActiveStroke): { points: number[]; closed: boolean } {
    const points = [...active.points];
    const next = this.#next;
    const landing =
      next === undefined ? undefined : this.#landing(active, next);
    if (next !== undefined && landing === undefined) {
      this.#record({ ...active, points }, this.#snapped(next));
    }
    if (landing !== "first") return { points, closed: false };
    return { points: closedOnFirst(points), closed: true };
  }

  /**
   * The way the pointer went, in units, as {@link gridCuts} takes it: from
   * the press to `release`, or as far as it has gone; undefined if it
   * reported nowhere but the press, as for a tap, which then has only its
   * points to go by.
   */
  #path(release?: InputPoint): readonly number[] | undefined {
    if (this.#pointer.length <= 2) return undefined;
    // A copy, as the stroke's end goes on to change the pointer's own.
    const way = [...this.#pointer];
    if (release === undefined) return way;
    const x = toUnits(release.x);
    const y = toUnits(release.y);
    // A release where the pointer last was adds nothing to measure.
    if (way.at(-2) !== x || way.at(-1) !== y) way.push(x, y);
    return way;
  }

  /**
   * The strokes that ending `active` now would commit, let go at `release`
   * if that is known: made afresh without changing anything, for
   * {@link end} to push and an eraser's preview to show. They follow from
   * these alone:
   *
   * - the points drawn so far, where each straight part that Shift drew
   *   starts and ends, the straight segment Shift is drawing, and the way the
   *   pointer went, which measures a cut end;
   * - `release`, and the last point the pointer moved to;
   * - Snap: whether it is on, and the grid point it puts the end on, from a
   *   grid that one laid out while drawing replaces only at the end;
   * - Flat ends, and whether the start is on the grid, as the stroke began;
   * - for an ellipse or a rectangle, its box's first corner, whether Shift
   *   made the box square at the last move, and Fill.
   *
   * With Snap on, the end goes to the grid point nearest the release, or
   * without a release to the grid point nearest the last point; a straight
   * segment runs to it, and the end is cut with Flat ends. Otherwise it goes
   * to the release.
   *
   * A smooth stroke with straight parts is a stroke for each part between
   * where one starts or ends, as {@link splitStroke} makes them, with the
   * cuts of the whole stroke on its two ends; an eraser's sweep stays whole.
   */
  #ending(active: ActiveStroke, release: InputPoint | undefined): Stroke[] {
    if (active.points.length === 0) return [];
    const onGrid = this.snap;
    const corner = this.#corner;
    const anchor = this.#anchor;
    const straight = corner === undefined ? anchor !== undefined : this.#equal;
    const end = onGrid ? (release ?? this.#last) : release;
    const ended = { ...active, points: [...active.points] };
    // A sweep is the circle where the press put it until the pointer moves.
    const still = active.sweep !== undefined && !this.#left;
    if (end !== undefined && !still) {
      const placed = onGrid ? this.#snapped(end) : end;
      if (corner !== undefined) {
        this.#layBox(ended, corner, placed, straight);
      } else if (anchor === undefined) {
        this.#append(ended, this.#last, placed);
      } else {
        // The straight segment runs again from its start to the end.
        ended.points.length = anchor.length;
        this.#append(ended, anchor.point, this.#snapped(placed));
      }
    }
    // The start goes by the way the pointer went, and so does the end, but
    // for a straight segment, which runs as it does right to its end. A
    // sweep's ends are not cut.
    const pointer =
      active.sweep !== undefined || (this.#straightStart && straight)
        ? undefined
        : this.#path(straight ? undefined : release);
    return this.#strokes(
      ended,
      { start: active.onGrid, end: onGrid && active.flat },
      corner !== undefined && this.fill,
      {
        start: this.#straightStart ? undefined : pointer,
        end: straight ? undefined : pointer,
      },
    ).flatMap((stroke) => splitStroke(stroke, this.#joins));
  }

  /**
   * What `active` leaves, as {@link #stroke} makes it, with `fill`, if it has
   * three points to enclose any, filled inside: the fill and then the line
   * round it, which keeps the brush's width, so that a filled shape has the
   * outer edge of the same shape unfilled. They are a single step of Undo.
   * A shape drawn as its fill alone is that, closed or not, as {@link #area}
   * says.
   */
  #strokes(
    active: ActiveStroke,
    ends: { readonly start: boolean; readonly end: boolean },
    fill: boolean,
    paths?: {
      readonly start?: readonly number[] | undefined;
      readonly end?: readonly number[] | undefined;
    },
  ): Stroke[] {
    if (this.#leavesFill(active)) return this.#area(active.tool, active.points);
    const line = this.#stroke(active, ends, paths);
    if (!fill || active.points.length < 6) return [line];
    const { tool } = active;
    return [{ tool, points: [...active.points], kind: "fill" }, line];
  }

  /** Whether `active` is a shape that leaves its fill alone. */
  #leavesFill(active: ActiveStroke): boolean {
    const { polygon, boxLine, path } = active;
    const shape = polygon || boxLine !== undefined || path !== undefined;
    return shape && this.fill && this.fillOnly;
  }

  /**
   * A shape's fill alone: one stroke, the area within its points, the last
   * joined back to the first. None where they enclose no area.
   */
  #area(tool: Tool, points: readonly number[]): Stroke[] {
    if (!enclosesArea(points)) return [];
    return [{ tool, points: [...points], kind: "fill" }];
  }

  /**
   * The points along a path through `nodes`, `closed` or not: of each part
   * between two corners, as {@link pathParts} gives them, and of the whole.
   */
  #pathCurves(
    active: ActiveStroke,
    nodes: readonly PathNode[],
    closed: boolean,
  ): { readonly parts: ActiveStroke[]; readonly whole: number[] } {
    const parts = pathParts(nodes, closed, curveSpacing).map((part) => {
      const curve: ActiveStroke = { ...active, points: [], path: undefined };
      for (const point of part) this.#record(curve, point);
      return curve;
    });
    // The whole path's points, each once: each part starts on the point the
    // one before it ends on.
    const whole = parts.flatMap(({ points }, index) =>
      index === 0 ? points : points.slice(2),
    );
    return { parts, whole };
  }

  /**
   * What a path through `nodes` leaves, `closed` or not: a stroke without a
   * kind along each part between two corners, as {@link pathParts} gives them,
   * so that it draws as the pen would along each part, with round ends that
   * join them at the corners. Closed, it is filled with Fill on, as
   * {@link #strokes} fills a shape: a fill round the whole path, then its
   * strokes. Open, its ends that Snap put on the grid are cut with Flat ends
   * and Snap on, as a freehand stroke's are, measured along the whole path.
   * As its fill alone, it is the area within the whole path, as
   * {@link #area} says.
   */
  #pathStrokes(
    active: ActiveStroke,
    nodes: readonly PathNode[],
    closed: boolean,
  ): Stroke[] {
    const { parts, whole } = this.#pathCurves(active, nodes, closed);
    if (this.#leavesFill(active)) return this.#area(active.tool, whole);
    const flat = this.flatEnds && this.snap && !closed;
    const last = parts.length - 1;
    const lines = parts.map((part, index) =>
      this.#stroke(
        part,
        {
          start: index === 0 && flat && nodes[0]?.onGrid === true,
          end: index === last && flat && nodes.at(-1)?.onGrid === true,
        },
        { start: whole, end: whole },
      ),
    );
    if (!closed || !this.fill || whole.length < 6) return lines;
    return [{ tool: active.tool, points: whole, kind: "fill" }, ...lines];
  }

  /** Where the pointer is, for a path: on the grid while snapping. */
  #pathPointer(point: InputPoint): PathPointer {
    return { at: point, placed: this.#snapped(point), onGrid: this.snap };
  }

  /**
   * How near a release must be to a polygon's first corner to close it there,
   * in document pixels: within the brush's circle, or {@link closingReachMin}
   * for a smaller brush, or for a fill alone, which has none. A press on a
   * path's first point is as near.
   */
  #closingReach(active: ActiveStroke): number {
    return Math.max(this.#lineWidth(active) / 2, closingReachMin);
  }

  /**
   * How wide the line that `active` draws is, in document pixels: its brush's
   * width, or 0 for a shape that leaves its fill alone.
   */
  #lineWidth(active: ActiveStroke): number {
    return this.#leavesFill(active) ? 0 : active.size / unitsPerPixel;
  }

  /**
   * How near a release must be to a polygon's last corner to end it there, in
   * document pixels: a few pixels on the screen, as a double-click can move,
   * whatever the brush, since no side can be shorter (#542). That is as
   * {@link markReach} says, but never farther than closing takes, so that a
   * thin brush still places the shortest sides in a small window.
   */
  #endingReach(active: ActiveStroke): number {
    return Math.min(this.markReach, this.#closingReach(active));
  }

  /**
   * How near a press must be to a point or handle of the path being placed
   * to take hold of it, as {@link PathReach} says: to the first point, as to
   * a polygon's first corner; to the others, and to the handles' ends, as
   * {@link markReach} says.
   */
  #reach(active: ActiveStroke): PathReach {
    return { first: this.#closingReach(active), marks: this.markReach };
  }

  /**
   * `active` as a stroke, cut flat at the ends named, which are on the grid.
   * The way a cut end runs is measured over at least a cell of the grid and
   * twice the brush's width, so that the small turns near an end that a hand
   * makes, and the jump to a grid point at its start, don't decide it;
   * `paths` are the ways each end is measured along, as for {@link gridCuts}.
   * An eraser's sweep is the area its brush swept, as {@link sweptStroke}
   * makes it, and never cut.
   */
  #stroke(
    active: ActiveStroke,
    ends: { readonly start: boolean; readonly end: boolean },
    paths: {
      readonly start?: readonly number[] | undefined;
      readonly end?: readonly number[] | undefined;
    } = {},
  ): Stroke {
    const { tool, size } = active;
    if (active.polygon || active.sided) {
      return { tool, size, points: [...active.points], kind: "polygon" };
    }
    if (active.sweep !== undefined) {
      return sweptStroke(tool, size, active.points);
    }
    const reach = Math.max(2 * active.size, toUnits(this.grid.spacing));
    const cut = gridCuts(active.points, reach, ends, {
      ...(paths.start === undefined ? {} : { start: paths.start }),
      ...(paths.end === undefined ? {} : { end: paths.end }),
    });
    const stroke = { tool, size, points: [...active.points] };
    return cut === undefined ? stroke : { ...stroke, cut };
  }

  /**
   * Starts a stroke with the current brush, an ellipse or a rectangle with one
   * corner of its box here, a polygon with its first corner here, or a path
   * with its first point here, on the grid while snapping, with Shift down as
   * `shift` says. An ellipse and a rectangle are closed, with no ends to cut.
   * While a polygon is being placed, a press only moves where its next corner
   * would go, which its release places; while a path is, a press takes hold of
   * a point or a handle's end, or places a point, as {@link PathPlacer} says.
   * Returns whether the press does anything: not for one that takes hold of
   * nothing on a path that has ended and waits to be made ink.
   */
  begin(point: InputPoint, shift = false): boolean {
    this.#shiftNow = shift;
    const placing = this.#active;
    if (placing?.polygon === true) {
      this.#next = point;
      return true;
    }
    if (placing?.path !== undefined) {
      this.#next = point;
      return placing.path.press(this.#pathPointer(point), this.#reach(placing));
    }
    // Something else is drawn now, which a dropped shape would not come back
    // over.
    this.#dropped = undefined;
    if (this.shape === "path") {
      this.#beginPath(point);
      return true;
    }
    const boxLine = boxLines[this.shape];
    const polygon = this.shape === "polygon";
    const flat = this.flatEnds && this.shape === "free";
    const onGrid = this.snap;
    const start = this.#snapped(point);
    const points: number[] = [];
    this.#active = {
      tool: this.tool,
      size: this.size,
      points,
      flat,
      onGrid: onGrid && flat,
      polygon,
      boxLine,
      sided: false,
      path: undefined,
      sweep:
        this.tool === "eraser" &&
        this.shape === "free" &&
        !(this.flatEnds && this.snap)
          ? new SweepWay(points)
          : undefined,
    };
    this.#last = undefined;
    this.#anchor = undefined;
    this.#joins = [];
    this.#corner = boxLine === undefined ? undefined : start;
    this.#equal = false;
    this.#starting = polygon;
    this.#snaps = polygon ? [onGrid] : [];
    // No place yet, so that the stroke's first point is never taken for a
    // report at the place the pointer already was.
    this.#at = undefined;
    this.extend([start]);
    this.#shiftNow = shift;
    this.#left = false;
    // After the grid point the stroke starts on, which the pointer never was.
    this.#pointer =
      this.#active.sweep !== undefined
        ? []
        : [toUnits(point.x), toUnits(point.y)];
    this.#at = point;
    this.#pointerStraight = false;
    this.#straightStart = false;
    if (polygon) this.#record(this.#active, start);
    return true;
  }

  /**
   * Starts a path with its first point at a press here, with the current
   * brush, which it takes again as the brush changes while it is placed.
   */
  #beginPath(point: InputPoint): void {
    this.#next = point;
    this.#last = undefined;
    this.#anchor = undefined;
    this.#joins = [];
    this.#corner = undefined;
    this.#pointer = [];
    this.#at = point;
    const active: ActiveStroke = {
      tool: this.tool,
      size: this.size,
      points: [],
      flat: false,
      onGrid: false,
      polygon: false,
      boxLine: undefined,
      sided: false,
      path: undefined,
      sweep: undefined,
    };
    this.#active = {
      ...active,
      path: new PathPlacer(this.#pathPointer(point), this.#reach(active)),
    };
  }

  /**
   * Adds points to the stroke being drawn, filling gaps longer than
   * {@link maxGap} and skipping exact repeats. While `shift` says Shift is
   * down, the stroke runs straight from where it was when that began to the
   * latest point, which goes to the grid while snapping; what it drew before
   * stays as it is, and so does the segment once Shift is up. Each straight
   * part starts and ends a part of the stroke that is saved as a stroke of
   * its own, as {@link #ending} says. An ellipse is a circle, and a
   * rectangle a square, while Shift is down.
   */
  extend(points: readonly InputPoint[], shift = false): void {
    const active = this.#active;
    if (active === undefined) return;
    this.#shiftNow = shift;
    if (active.polygon) {
      const latest = points.at(-1);
      if (latest !== undefined) this.#next = latest;
      return;
    }
    if (active.path !== undefined) {
      const latest = points.at(-1);
      if (latest === undefined) return;
      this.#next = latest;
      active.path.move(this.#pathPointer(latest), this.#reach(active));
      return;
    }
    const corner = this.#corner;
    if (corner !== undefined) {
      const latest = points.at(-1);
      if (latest === undefined) return;
      this.#equal = shift;
      this.#drawBox(active, corner, latest);
      this.#last = latest;
      this.#at = latest;
      return;
    }
    // The way the pointer went measures cut ends, which a sweep has none of.
    const measured = active.sweep === undefined;
    for (const point of points) {
      // Until the pointer first moves, a sweep is its tap's circle: a report
      // at the very place it was, as a browser can send, is not a move.
      if (
        active.sweep !== undefined &&
        !this.#left &&
        point.x === this.#at?.x &&
        point.y === this.#at.y
      ) {
        continue;
      }
      this.#at = point;
      this.#left = true;
      if (!shift) {
        // A straight part ends where the pointer goes on freehand.
        if (this.#anchor !== undefined) this.#join(active);
        this.#anchor = undefined;
        if (measured) this.#pointer.push(toUnits(point.x), toUnits(point.y));
        this.#pointerStraight = false;
        if (active.sweep === undefined) {
          this.#append(active, this.#last, point);
        } else {
          active.sweep.add(toUnits(point.x), toUnits(point.y));
        }
        this.#last = point;
        continue;
      }
      if (measured) {
        if (this.#pointer.length <= 2) this.#straightStart = true;
        if (this.#pointerStraight) this.#pointer.length -= 2;
        this.#pointer.push(toUnits(point.x), toUnits(point.y));
      }
      this.#pointerStraight = true;
      if (this.#anchor === undefined) this.#join(active);
      const anchor = (this.#anchor ??= {
        point: this.#last ?? point,
        length: active.points.length,
      });
      this.#drawSegment(active, anchor, point);
    }
  }

  /**
   * Takes the last of `active`'s points as where a part of it ends and the
   * next starts, as where a straight part starts or ends: not its first
   * point, which starts it, nor one already taken, as when one straight part
   * ends where the next starts.
   */
  #join(active: ActiveStroke): void {
    if (active.sweep !== undefined) {
      active.sweep.fixEnd();
      return;
    }
    const at = active.points.length - 2;
    if (at > 0 && this.#joins.at(-1) !== at) this.#joins.push(at);
  }

  /**
   * Draws the ellipse or rectangle being drawn again across its box, from
   * `corner` to `latest`, which Snap puts on the grid. While Shift makes it a
   * circle or a square, that is as wide as the box's longer side, from that
   * corner, so its far corner need not be on the grid: the font's grid divides
   * the space between two of its lines into cells of their own, so its rows
   * are not always as far apart as its columns, nor as one another.
   */
  #drawBox(active: ActiveStroke, corner: InputPoint, latest: InputPoint): void {
    this.#layBox(active, corner, this.#snapped(latest), this.#equal);
  }

  /**
   * Makes `active` the line of its shape across the box from `from` to `to`,
   * as wide as {@link #lineWidth} says, as {@link boxLines} gives it.
   */
  #layBox(
    active: ActiveStroke,
    from: InputPoint,
    to: InputPoint,
    equal: boolean,
  ): void {
    const line = active.boxLine?.(from, to, equal, this.#lineWidth(active));
    if (line === undefined) return;
    active.points.length = 0;
    active.points.push(...line.points);
    active.sided = line.polygon;
  }

  /**
   * Draws the straight segment that Shift is drawing again from its start
   * to `point`, which Snap puts on the grid, as for each new point.
   */
  #drawSegment(
    active: ActiveStroke,
    anchor: StraightAnchor,
    point: InputPoint,
  ): void {
    active.points.length = anchor.length;
    const end = this.#snapped(point);
    this.#append(active, anchor.point, end);
    this.#last = end;
  }

  /**
   * Takes the pointer as having moved to `point`, with Shift as last known,
   * as when the drawing moves under a pointer that stays still: as
   * {@link extend} does for a move there.
   */
  follow(point: InputPoint): void {
    this.extend([point], this.#shiftNow);
  }

  /**
   * Records a point among `active`'s, and points along the gap to it from
   * `previous`, the last point recorded before rounding, if there is one,
   * but for an eraser's sweep, which a straight line between them draws
   * exactly.
   */
  #append(
    active: ActiveStroke,
    previous: InputPoint | undefined,
    point: InputPoint,
  ): void {
    if (previous !== undefined && active.sweep === undefined) {
      const gap = Math.hypot(point.x - previous.x, point.y - previous.y);
      const steps = Math.ceil(gap / maxGap);
      for (let step = 1; step < steps; step++) {
        this.#record(active, between(previous, point, step / steps));
      }
    }
    this.#record(active, point);
  }

  /** Records a point among `active`'s, but not where the last one is. */
  #record(active: ActiveStroke, point: InputPoint): void {
    const x = toUnits(point.x);
    const y = toUnits(point.y);
    const { points } = active;
    if (points.length >= 2 && points.at(-2) === x && points.at(-1) === y) {
      return;
    }
    points.push(x, y);
  }
  /**
   * Commits the stroke being drawn, a filled shape's two, or the parts of a
   * stroke with straight parts, as one undoable step, ending it at `release`,
   * where the pointer was let go, when that is known. A polygon being placed
   * takes a release as a corner, and commits only when that closes or ends
   * it; without a release, it commits with the corners it has, as when
   * saving. A path takes a release as its point, its move, or its ending or
   * closing, as {@link PathPlacer} says, and so never commits at a release;
   * without one, it commits with the points it has, open, or closed if it
   * closed, whether it is being placed or adjusted.
   *
   * Snap puts what the release places on the grid while it is on, whatever
   * Shift does, so the order in which Shift and the button are let go does
   * not matter. A straight part that Shift drew runs to the release, as it
   * ran to the last move.
   *
   * A stroke dragged commits just what {@link #ending} makes. An eraser's
   * sweep commits just what it shows: a release where the pointer moved
   * counts as its last move, with Shift as the editor last knew it, from the
   * pointer and the keys, whatever the release says, so that a key it missed
   * can change nothing it showed.
   *
   * The drawing being dragged with Move stays where it shows, as
   * {@link endDrag} leaves it, as when a save ends what the pointer is doing.
   *
   * Returns whether it left all it ended: false for a shape drawn as its fill
   * alone that encloses no area, which leaves no ink. A polygon or a path is
   * then dropped, as {@link drop} drops it, for {@link undo} to bring back.
   */
  end(release?: InputPoint): boolean {
    if (this.#drag !== undefined) {
      this.endDrag();
      return true;
    }
    const placed = this.#active;
    if (placed?.polygon === true) {
      return release === undefined
        ? this.#commit(this.#placedInk(placed))
        : this.#place(placed, release);
    }
    const path = placed?.path;
    if (placed !== undefined && path !== undefined) {
      if (release === undefined) return this.#commit(this.#placedInk(placed));
      this.#next = release;
      path.release(this.#pathPointer(release), this.#reach(placed));
      return true;
    }
    if (placed?.sweep !== undefined && release !== undefined) {
      // As the point itself, which the grid places, not as it is saved.
      const at = this.#at;
      const moved = at?.x !== release.x || at.y !== release.y;
      if (moved) this.extend([release], this.#shiftNow);
    }
    const strokes =
      placed === undefined
        ? []
        : this.#ending(placed, placed.sweep !== undefined ? this.#at : release);
    this.#active = undefined;
    this.#at = undefined;
    this.#anchor = undefined;
    this.#joins = [];
    this.#corner = undefined;
    this.#next = undefined;
    this.#starting = false;
    if (strokes.length > 0) {
      // On the grid it was drawn on, which a waiting one then replaces.
      this.#push({
        ...this.document,
        strokes: [...this.document.strokes, ...strokes],
      });
    }
    this.#takeNextGrid();
    return placed === undefined || strokes.length > 0;
  }

  /**
   * Ends a path being placed where it is, open, as Enter does: it then waits
   * for its points and handles to be adjusted until {@link end} makes it ink.
   * Returns whether there was one being placed.
   */
  endPath(): boolean {
    const path = this.#active?.path;
    if (path?.state !== "placing") return false;
    path.end();
    return true;
  }

  /**
   * Places a polygon's corner where a press is released: on its first
   * corner, once it has three, closing it; on its last, ending it there, but
   * for the press that started it; anywhere else, adding a corner there.
   * Returns false if it ended with no ink to leave, as {@link #commit} does.
   */
  #place(active: ActiveStroke, release: InputPoint): boolean {
    const starting = this.#starting;
    this.#starting = false;
    this.#next = release;
    const landing = this.#landing(active, release);
    if (landing === "first") {
      const points = closedOnFirst(active.points);
      return this.#commit(
        this.#strokes({ ...active, points }, uncut, this.fill),
      );
    }
    if (landing === "last") {
      return starting || this.#commit(this.#placedInk(active));
    }
    const count = active.points.length;
    this.#record(active, this.#snapped(release));
    if (active.points.length > count) this.#snaps.push(this.snap);
    return true;
  }

  /**
   * Which corner of the polygon `active` a click at `pointer` lands on, if
   * either: its first, which closes it, once it has three, or its last, which
   * ends it. On both, as where they are close together, it is the nearer.
   */
  #landing(
    active: ActiveStroke,
    pointer: InputPoint,
  ): "first" | "last" | undefined {
    const { points } = active;
    const first =
      points.length >= 6
        ? this.#cornerAway(active, pointer, 0, this.#closingReach(active))
        : Infinity;
    const last = this.#cornerAway(
      active,
      pointer,
      points.length - 2,
      this.#endingReach(active),
    );
    if (first === Infinity && last === Infinity) return undefined;
    return first <= last ? "first" : "last";
  }

  /**
   * How far `pointer` is from a polygon's corner whose `x` is at `index` in
   * its points, or Infinity if it is not on it: on a corner that Snap put on
   * the grid, while snapping, where it snaps to it, and on any other within
   * `reach`.
   */
  #cornerAway(
    active: ActiveStroke,
    pointer: InputPoint,
    index: number,
    reach: number,
  ): number {
    const x = active.points[index];
    const y = active.points[index + 1];
    if (x === undefined || y === undefined) return Infinity;
    const away = Math.hypot(
      pointer.x - x / unitsPerPixel,
      pointer.y - y / unitsPerPixel,
    );
    if (this.snap && this.#snaps[index / 2] === true) {
      const at = this.#snapped(pointer);
      return toUnits(at.x) === x && toUnits(at.y) === y ? away : Infinity;
    }
    return away <= reach ? away : Infinity;
  }

  /**
   * Commits a polygon or a path being placed as one undoable step, or drops it
   * where it leaves no ink. Returns whether it left any.
   */
  #commit(strokes: readonly Stroke[]): boolean {
    if (strokes.length === 0) {
      this.drop();
      return false;
    }
    this.#active = undefined;
    this.#next = undefined;
    this.#starting = false;
    this.#snaps = [];
    this.#push({
      ...this.document,
      strokes: [...this.document.strokes, ...strokes],
    });
    this.#takeNextGrid();
    return true;
  }

  /**
   * Gives a polygon or a path being placed, or a path being adjusted, the
   * tool and brush size chosen now, as when they change meanwhile; a stroke
   * being dragged keeps its own.
   */
  rebrush(): void {
    const active = this.#active;
    if (active === undefined || !this.placing) return;
    this.#active = { ...active, tool: this.tool, size: this.size };
  }

  /**
   * Takes back the last corner of the polygon being placed, and the polygon
   * with its first; or the last step of the path being placed or adjusted,
   * a point placed, a drag, or its ending or closing, or the press being held
   * on it, and the path with its first point. Returns whether there was one.
   */
  undoCorner(): boolean {
    const active = this.#active;
    if (active?.path !== undefined) {
      if (!active.path.undo()) this.cancel();
      return true;
    }
    if (active?.polygon !== true) return false;
    active.points.length -= 2;
    this.#snaps.pop();
    if (active.points.length === 0) this.cancel();
    return true;
  }

  /**
   * Drops a polygon or a path being placed, or a path waiting to be made ink,
   * as Esc does, keeping it for {@link undo} to bring back as it was, until
   * anything else is drawn or changed. A press being held on a path is let go
   * as it shows first, as Enter lets go of one. Returns whether there was one.
   */
  drop(): boolean {
    const active = this.#active;
    if (active === undefined || !this.placing) return false;
    active.path?.letGoAsShown();
    const snaps = this.#snaps;
    this.cancel();
    this.#dropped = { active, snaps, cleared: false };
    return true;
  }

  /**
   * Takes back what the press being held did, as when the pointer is
   * cancelled: a stroke being dragged goes, but a polygon or a path being
   * placed keeps everything placed and adjusted before the press, and loses
   * only a point it placed or what it moved, as Undo would take back, so that
   * nothing goes that the person did not ask to drop. A polygon's first press
   * is all of it, and so is a path's.
   */
  cancelPress(): void {
    const active = this.#active;
    const path = active?.path;
    if (path !== undefined) {
      if (path.held && !path.undo()) this.cancel();
      return;
    }
    if (active?.polygon === true && !this.#starting) return;
    this.cancel();
  }

  /** Drops the stroke being drawn, as when the pointer is cancelled. */
  cancel(): void {
    this.#active = undefined;
    this.#at = undefined;
    this.#anchor = undefined;
    this.#joins = [];
    this.#corner = undefined;
    this.#next = undefined;
    this.#starting = false;
    this.#snaps = [];
    this.#takeNextGrid();
  }

  /**
   * Takes Shift as pressed or let go, with the pointer still, as a key event
   * says, for a move the pointer does not report ({@link follow}).
   */
  holdShift(down: boolean): void {
    this.#shiftNow = down;
  }

  /**
   * Takes back the last change, while nothing is being drawn: first a shape
   * that {@link drop} dropped, which comes back as it was, with the tool and
   * size chosen now, as a shape being placed takes them, and with the drawing
   * that {@link clear} took with it; else the last step of the history.
   * Returns whether there was one.
   */
  undo(): boolean {
    this.#moved = undefined;
    if (this.#active !== undefined || this.#drag !== undefined) return false;
    const dropped = this.#dropped;
    if (dropped === undefined) return this.#history.undo();
    this.#dropped = undefined;
    // Clear's step is still the last: any later one forgot the shape.
    if (dropped.cleared) this.#history.undo();
    this.#active = { ...dropped.active, tool: this.tool, size: this.size };
    this.#snaps = [...dropped.snaps];
    // Where the pointer is goes back to it at its next move.
    this.#next = undefined;
    return true;
  }

  redo(): boolean {
    this.#moved = undefined;
    if (this.#active !== undefined || this.#drag !== undefined) return false;
    const redone = this.#history.redo();
    if (redone) this.#dropped = undefined;
    return redone;
  }

  /**
   * Removes every stroke and the base layer, as one undoable step, and drops
   * a polygon or a path being placed, or a path waiting to be made ink, as
   * {@link drop} does, for one {@link undo} to bring back with the drawing.
   * A shape that drop dropped before is forgotten as the drawing changes, and
   * kept with nothing to remove, as nothing changes then. A stroke being
   * dragged keeps everything, and so does the drawing being dragged.
   */
  clear(): void {
    if ((this.drawing && !this.placing) || this.dragging) return;
    const placed = this.drop() ? this.#dropped : undefined;
    const { strokes, base } = this.document;
    if (strokes.length === 0 && base === undefined) return;
    this.#push({ strokes: [] });
    if (placed !== undefined) this.#dropped = { ...placed, cleared: true };
  }

  /**
   * Moves the whole drawing by `across` steps right and `down` steps down, as
   * Move's drag would take it ({@link #moveBy}): a step is a grid cell while
   * snapping, in Zoom the finer grid's, and else a pixel. It is one undoable
   * step with the moves just before it, so that one undo takes back a key
   * held down. Returns whether there was a drawing to move: a stroke being
   * drawn, or the drawing being dragged, keeps everything.
   */
  moveDrawing(across: number, down: number): boolean {
    const { document } = this;
    if (
      this.#active !== undefined ||
      this.#drag !== undefined ||
      (document.strokes.length === 0 && document.base === undefined)
    ) {
      return false;
    }
    const step = this.snap ? this.grid.spacing : 1;
    const move = this.#moveBy(across * step, down * step);
    const { dxUnits, dyUnits } = move.offset;
    const moved = moveDocumentInUnits(document, dxUnits, dyUnits);
    const state = {
      document: moved,
      gridOrigin: this.gridOrigin + columnsMoved(move),
    };
    if (document === this.#moved) this.#history.amend(state);
    else this.#history.push(state);
    this.#moved = moved;
    this.#dropped = undefined;
    return true;
  }

  /**
   * Takes hold of the whole drawing to drag it with Move, from `at`, where
   * the pointer is pressed. Until {@link endDrag} or {@link cancelDrag}, the
   * drawing is shown where {@link dragTo} takes it, and nothing else changes
   * it: what would, waits, as for a stroke being drawn, and what ends a
   * stroke first, as a save does, ends the drag ({@link end}). Returns
   * whether there was a drawing to take: not while a stroke is being drawn or
   * a shape placed.
   */
  startDrag(at: InputPoint): boolean {
    const { document } = this;
    if (
      this.#active !== undefined ||
      this.#drag !== undefined ||
      (document.strokes.length === 0 && document.base === undefined)
    ) {
      return false;
    }
    this.#drag = {
      from: document,
      gridOrigin: this.gridOrigin,
      start: at,
      at,
      offset: { dxUnits: 0, dyUnits: 0 },
      byCells: this.snap,
      moved: document,
    };
    return true;
  }

  /**
   * Moves the drawing being dragged as far as the pointer, now at `to`, has
   * moved from where it was pressed, as {@link dragOffset} says: by grid
   * cells while snapping. Shift changes nothing. Returns whether the drawing
   * moved.
   */
  dragTo(to: InputPoint): boolean {
    const drag = this.#drag;
    if (drag === undefined) return false;
    drag.at = to;
    return this.#placeDrag(drag);
  }

  /**
   * How Move moves the drawing by `dx` and `dy` document pixels, as
   * {@link dragOffset} says: by grid cells while snapping.
   */
  #moveBy(dx: number, dy: number): DrawingMove {
    const byCells = this.snap;
    const cell = byCells ? this.grid.spacing : undefined;
    return { offset: dragOffset(dx, dy, cell), byCells };
  }

  /**
   * Moves the drawing being dragged to where the pointer last was, by cells
   * while snapping. Returns whether it moved.
   */
  #placeDrag(drag: DrawingDrag): boolean {
    const { start, at, offset } = drag;
    const move = this.#moveBy(at.x - start.x, at.y - start.y);
    drag.byCells = move.byCells;
    const { dxUnits, dyUnits } = move.offset;
    if (dxUnits === offset.dxUnits && dyUnits === offset.dyUnits) {
      return false;
    }
    drag.offset = move.offset;
    drag.moved =
      dxUnits === 0 && dyUnits === 0
        ? drag.from
        : moveDocumentInUnits(drag.from, dxUnits, dyUnits);
    return true;
  }

  /**
   * Leaves the drawing being dragged where it is, as one undoable step of its
   * own, with the grid's columns moved across with it if it went by cells
   * ({@link columnsMoved}). Returns whether it moved: a drag that ends where
   * it started changes nothing.
   */
  endDrag(): boolean {
    const drag = this.#drag;
    if (drag === undefined) return false;
    this.#drag = undefined;
    this.#moved = undefined;
    if (drag.moved === drag.from) return false;
    this.#dropped = undefined;
    this.#history.push({
      document: drag.moved,
      gridOrigin: drag.gridOrigin + columnsMoved(drag),
    });
    return true;
  }

  /**
   * Puts the drawing being dragged back where the press took hold of it, as
   * Esc and a cancelled pointer do. Returns whether one was being dragged.
   */
  cancelDrag(): boolean {
    const dragged = this.#drag !== undefined;
    this.#drag = undefined;
    return dragged;
  }

  /**
   * Replaces the document as one undoable step, as when restoring a draft,
   * with the grid's columns through `gridOrigin`, or by default where the
   * document's strokes suggest. Undoing the step puts the grid back too.
   */
  replace(
    document: InkDocument,
    gridOrigin = gridOriginOf(
      document,
      this.gridOrigin,
      this.#period,
      this.grid,
    ),
  ): void {
    if (this.#active !== undefined || this.#drag !== undefined) return;
    this.#moved = undefined;
    this.#dropped = undefined;
    this.#history.push({ document, gridOrigin });
  }

  /**
   * Moves everything by a whole number of pixels: every state to undo or
   * redo, the saved one, and the stroke being drawn. After a save, this puts
   * the session in the saved file's coordinates, so that what it keeps lines
   * up with the file.
   */
  rebase(dxPixels: number): void {
    this.#moved = undefined;
    if (dxPixels === 0) return;
    // States share most of their strokes; they still do once moved. The grid
    // moves with each, so that it stays where each was drawn on it, the grid
    // the strokes say too, which may have no strokes to say it after this.
    const move = documentMover(dxPixels);
    this.#history.map(({ document, gridOrigin }) => ({
      document: move(document),
      gridOrigin: (gridOrigin ?? this.#guessOrigin(document)) + dxPixels,
    }));
    this.#saved = move(this.#saved);
    // A drag that started during the save goes on from where it is now.
    const drag = this.#drag;
    if (drag !== undefined) {
      const along = (point: InputPoint): InputPoint => ({
        ...point,
        x: point.x + dxPixels,
      });
      drag.from = move(drag.from);
      drag.moved = move(drag.moved);
      drag.gridOrigin += dxPixels;
      drag.start = along(drag.start);
      drag.at = along(drag.at);
    }
    // A shape that Esc or Clear dropped comes back where it was over the
    // drawing.
    for (const active of [this.#active, this.#dropped?.active]) {
      if (active === undefined) continue;
      const dx = toUnits(dxPixels);
      for (let index = 0; index < active.points.length; index += 2) {
        active.points[index] = (active.points[index] ?? 0) + dx;
      }
      active.sweep?.moveAcross(dx);
      active.path?.moveAcross(dxPixels);
    }
    for (let index = 0; index < this.#pointer.length; index += 2) {
      this.#pointer[index] = (this.#pointer[index] ?? 0) + toUnits(dxPixels);
    }
    if (this.#last !== undefined) {
      this.#last = { ...this.#last, x: this.#last.x + dxPixels };
    }
    if (this.#at !== undefined) {
      this.#at = { ...this.#at, x: this.#at.x + dxPixels };
    }
    if (this.#anchor !== undefined) {
      const { point, length } = this.#anchor;
      this.#anchor = { point: { ...point, x: point.x + dxPixels }, length };
    }
    if (this.#corner !== undefined) {
      this.#corner = { ...this.#corner, x: this.#corner.x + dxPixels };
    }
    if (this.#next !== undefined) {
      this.#next = { ...this.#next, x: this.#next.x + dxPixels };
    }
  }

  /**
   * Puts `written` in place of `document` wherever the session holds it, to
   * undo to, redo, or as the drawing, as no step of its own: the same drawing
   * as a save wrote it, with only the base layer and strokes it kept, so that
   * the session keeps the drawing the file holds. {@link markSaved} records
   * it saved.
   */
  adopt(document: InkDocument, written: InkDocument): void {
    if (written === document) return;
    this.#history.map((state) => {
      if (state.document !== document) return state;
      // Pin the open grid: an omitted stroke can have voted for its origin.
      const gridOrigin =
        state.gridOrigin ??
        (written.strokes === document.strokes
          ? undefined
          : this.#guessOrigin(document));
      return { document: written, gridOrigin };
    });
  }

  /** Records `document` as saved, so that it is no longer dirty. */
  markSaved(document: InkDocument): void {
    this.#saved = document;
    this.#moved = undefined;
  }

  /** Records `document` as one undoable step, keeping the grid. */
  #push(document: InkDocument): void {
    this.#dropped = undefined;
    this.#history.push({ document, gridOrigin: this.gridOrigin });
  }
}
