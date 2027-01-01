import { describe, expect, it } from "vitest";
import {
  brushWidths,
  defaultBrushWidth,
  legacyBrushWidths,
} from "../../../src/editor/brushes.ts";
import {
  gridOriginOf,
  plainGrid,
  snapToGrid,
  finerGrid,
  fontGrid,
  type Grid,
} from "../../../src/editor/grid.ts";
import type { InputPoint } from "../../../src/editor/pointer.ts";
import {
  DrawingSession,
  dragOffset,
  splitStroke,
} from "../../../src/editor/session.ts";
import { sweptStroke } from "../../../src/editor/sweep.ts";
import type { BaseLayer, Stroke } from "../../../src/format/record.ts";
import {
  emptyDocument,
  toUnits,
  type InkDocument,
} from "../../../src/ink/document.ts";
import { smoothShape } from "../../../src/ink/outline.ts";

/**
 * A session over `document` with its brush 12 wide, the width of the old M,
 * which these tests' sizes and distances were worked out for. The width a new
 * session starts with is the editor's default, tested on its own.
 */
function sessionOf(document: InkDocument): DrawingSession {
  const session = new DrawingSession(document);
  session.width = legacyBrushWidths[1] ?? 12;
  return session;
}

/**
 * The stroke a session is drawing, which is the only one: only a filled
 * shape draws two.
 */
function drawn(session: DrawingSession): Stroke | undefined {
  const strokes = session.activeStrokes;
  expect(strokes.length).toBeLessThanOrEqual(1);
  return strokes[0];
}

/** Whether a fill's `x, y` points, in units, cover the point (x, y). */
function covers(points: readonly number[], x: number, y: number): boolean {
  let turns = 0;
  for (let index = 0; index + 1 < points.length; index += 2) {
    const x0 = points[index] ?? 0;
    const y0 = points[index + 1] ?? 0;
    const next = (index + 2) % points.length;
    const x1 = points[next] ?? 0;
    const y1 = points[next + 1] ?? 0;
    const side = (x1 - x0) * (y - y0) - (x - x0) * (y1 - y0);
    if (y0 <= y) {
      if (y1 > y && side > 0) turns++;
    } else if (y1 <= y && side < 0) {
      turns--;
    }
  }
  return turns !== 0;
}

/** A stroke's points, in pixels. */
function pixels(stroke: Stroke | undefined): InputPoint[] {
  const points = stroke?.points ?? [];
  const out: InputPoint[] = [];
  for (let index = 0; index + 1 < points.length; index += 2) {
    out.push({
      x: (points[index] ?? 0) / 16,
      y: (points[index + 1] ?? 0) / 16,
    });
  }
  return out;
}

/** Corners in document pixels, joined by straight lines. */
type Corners = readonly (readonly [number, number])[];

/**
 * A V, an L, a gentle turn, and an N, by their corners, which the tests of
 * corners draw with Path's clicks and with Draw's straight parts.
 */
const cornerShapes: readonly Corners[] = [
  [
    [20, 150],
    [50, 40],
    [80, 150],
  ],
  [
    [110, 40],
    [110, 150],
    [190, 150],
  ],
  [
    [220, 150],
    [250, 60],
    [320, 30],
  ],
  [
    [350, 150],
    [350, 40],
    [420, 150],
    [420, 40],
  ],
];

/** How far (x, y) is from the nearest of the lines between `corners`. */
function awayFromLines(x: number, y: number, corners: Corners): number {
  let nearest = Infinity;
  for (let index = 1; index < corners.length; index++) {
    const [x0, y0] = corners[index - 1] ?? [0, 0];
    const [x1, y1] = corners[index] ?? [0, 0];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const t = Math.min(
      1,
      Math.max(0, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy)),
    );
    nearest = Math.min(nearest, Math.hypot(x - x0 - t * dx, y - y0 - t * dy));
  }
  return nearest;
}

/**
 * The points around each corner between the ends of `corners` that
 * `strokes`, smooth strokes `width` wide, ink wrongly: points nearer the
 * lines than half the brush's width that they leave without ink, and points
 * further that they ink, more than a quarter of a pixel either way, on a grid
 * of half pixels. One stroke turning at a corner bulges and folds by pixels
 * there. Each stroke's outline is taken as straight edges; the renderer draws
 * curves through their midpoints, which the end-to-end tests check in saved
 * pixels.
 */
function inkedWrongAtCorners(
  strokes: readonly Stroke[],
  corners: Corners,
  width: number,
): string[] {
  const outlines = strokes.map((stroke) => {
    if (stroke.kind !== undefined) throw new Error("not smooth");
    expect(stroke.size).toBe(width * 16);
    const shape = smoothShape(stroke);
    return shape.kind === "smooth" ? shape.outline.flat() : [];
  });
  const half = width / 2;
  const wrong: string[] = [];
  for (const [cx, cy] of corners.slice(1, -1)) {
    for (let x = cx - 3 * half; x <= cx + 3 * half; x += 0.5) {
      for (let y = cy - 3 * half; y <= cy + 3 * half; y += 0.5) {
        const off = awayFromLines(x, y, corners) - half;
        if (Math.abs(off) <= 0.25) continue;
        const inked = outlines.some((outline) => covers(outline, x, y));
        if (inked !== off < 0) wrong.push(`(${String(x)}, ${String(y)})`);
      }
    }
  }
  return wrong;
}

/**
 * Draws `corners` in one stroke with Draw: pressed on the first, then to
 * each of the others with Shift down, let go of Shift there with the pointer
 * still, and let go of the button on the last, as the review of #646 drew a
 * V.
 */
function drawStraightParts(session: DrawingSession, corners: Corners): void {
  const [first, ...rest] = corners.map(([x, y]) => ({ x, y }));
  if (first === undefined) return;
  session.begin(first);
  for (const corner of rest) {
    session.extend([corner], true);
    session.extend([corner], false);
  }
  session.end(rest.at(-1) ?? first);
}

describe("DrawingSession", () => {
  it("starts the brush at the default width", () => {
    expect(new DrawingSession(emptyDocument).width).toBe(defaultBrushWidth);
  });

  it("draws with the width it is given, with the pen or the eraser", () => {
    // The editor gives it the width of the tool chosen, as tools.ts says.
    const session = sessionOf(emptyDocument);
    session.width = 6;
    session.begin({ x: 0, y: 0 });
    expect(drawn(session)).toMatchObject({ tool: "pen", size: 96 });
    session.end();
    session.tool = "eraser";
    expect(session.width).toBe(6);
    session.width = 24;
    session.begin({ x: 0, y: 0 });
    expect(drawn(session)).toMatchObject({ tool: "eraser", kind: "fill" });
    expect(session.activeSize).toBe(384);
    session.end();
  });

  it("commits a stroke with the current brush, in units", () => {
    const session = sessionOf(emptyDocument);
    session.width = 18;
    session.begin({ x: 10, y: 20 });
    session.extend([{ x: 10.5, y: 21 }]);
    session.end();
    expect(session.document.strokes).toEqual([
      { tool: "pen", size: 288, points: [160, 320, 168, 336] },
    ]);
  });

  it("records each width on the scale exactly, in sixteenths of a pixel", () => {
    for (const width of brushWidths) {
      const session = sessionOf(emptyDocument);
      session.width = width;
      session.begin({ x: 10, y: 20 });
      session.extend([{ x: 30, y: 20 }]);
      session.end();
      expect(session.document.strokes[0]?.size).toBe(width * 16);
    }
  });

  it("skips repeated points", () => {
    const session = sessionOf(emptyDocument);
    session.begin({ x: 1, y: 1 });
    session.extend([
      { x: 1, y: 1 },
      { x: 1.01, y: 1 },
      { x: 2, y: 1 },
    ]);
    session.end();
    expect(session.document.strokes[0]?.points).toEqual([16, 16, 32, 16]);
  });

  it("fills gaps longer than 2 px along the straight line", () => {
    const session = sessionOf(emptyDocument);
    session.begin({ x: 0, y: 0 });
    session.extend([{ x: 10, y: 0 }]);
    session.end();
    expect(session.document.strokes[0]?.points).toEqual([
      0, 0, 32, 0, 64, 0, 96, 0, 128, 0, 160, 0,
    ]);
  });

  it("follows a pointer the drawing moved under as a move there, with Shift as last known", () => {
    /**
     * A drag with `tool` from (0, 0) through (4, 2), taken on to (10, 2) by
     * `last`, with Shift down throughout as `shift` says, and let go there.
     */
    const drag = (
      tool: "pen" | "eraser",
      last: (session: DrawingSession, point: InputPoint) => void,
      shift: boolean,
    ): readonly Stroke[] => {
      const session = sessionOf(emptyDocument);
      session.tool = tool;
      session.begin({ x: 0, y: 0 });
      // With Shift, a straight segment from the press, which goes on to
      // the place followed from there.
      session.extend([{ x: 4, y: 2 }], shift);
      last(session, { x: 10, y: 2 });
      // Shown before the release as it is saved.
      const shown = session.activeStrokes;
      session.end({ x: 10, y: 2 });
      expect(session.document.strokes).toEqual(shown);
      return session.document.strokes;
    };
    for (const tool of ["pen", "eraser"] as const) {
      for (const shift of [false, true]) {
        const followed = drag(
          tool,
          (session, at) => {
            session.follow(at);
          },
          shift,
        );
        const moved = drag(
          tool,
          (session, at) => {
            session.extend([at], shift);
          },
          shift,
        );
        expect([tool, shift, followed]).toEqual([tool, shift, moved]);
        // It went on to the place followed, where an area ends too.
        expect(followed[0]?.points.slice(-2)).toEqual([160, 32]);
      }
    }
    // An eraser's tap that the drawing moves under is carried along, as a
    // move takes it, rather than staying the brush's circle.
    const tap = sessionOf(emptyDocument);
    tap.tool = "eraser";
    tap.begin({ x: 10, y: 10 });
    tap.follow({ x: 30, y: 10 });
    tap.end();
    const swept = sessionOf(emptyDocument);
    swept.tool = "eraser";
    swept.begin({ x: 10, y: 10 });
    swept.extend([{ x: 30, y: 10 }]);
    swept.end();
    expect(tap.document.strokes).toEqual(swept.document.strokes);
  });

  it("does not fill a gap between strokes", () => {
    const session = sessionOf(emptyDocument);
    session.begin({ x: 0, y: 0 });
    session.end();
    session.begin({ x: 100, y: 0 });
    session.end();
    expect(session.document.strokes[1]?.points).toEqual([1600, 0]);
  });

  it("shows the stroke being drawn and drops a cancelled one", () => {
    const session = sessionOf(emptyDocument);
    session.begin({ x: 0, y: 0 });
    expect(drawn(session)?.points).toEqual([0, 0]);
    expect(session.drawing).toBe(true);
    session.cancel();
    expect(drawn(session)).toBeUndefined();
    expect(session.document.strokes).toEqual([]);
  });

  it("undoes, redoes, and clears as single steps", () => {
    const session = sessionOf(emptyDocument);
    for (const x of [1, 2]) {
      session.begin({ x, y: 0 });
      session.end();
    }
    expect(session.undo()).toBe(true);
    expect(session.document.strokes).toHaveLength(1);
    expect(session.redo()).toBe(true);
    session.clear();
    expect(session.document.strokes).toEqual([]);
    expect(session.undo()).toBe(true);
    expect(session.document.strokes).toHaveLength(2);
  });

  it("does not undo while a stroke is being drawn", () => {
    const session = sessionOf(emptyDocument);
    session.begin({ x: 0, y: 0 });
    session.end();
    session.begin({ x: 1, y: 0 });
    expect(session.canUndo).toBe(false);
    expect(session.undo()).toBe(false);
  });

  it("is dirty until saved, and again after a change, even one made during a save", () => {
    const session = sessionOf(emptyDocument);
    expect(session.dirty).toBe(false);
    session.begin({ x: 0, y: 0 });
    session.end();
    expect(session.dirty).toBe(true);
    const saving = session.document;
    session.begin({ x: 1, y: 1 });
    session.end();
    session.markSaved(saving);
    expect(session.dirty).toBe(true);
    session.markSaved(session.document);
    expect(session.dirty).toBe(false);
    session.undo();
    expect(session.dirty).toBe(true);
  });

  it("puts a save's drawing in place of the one it saved, as no step of its own", () => {
    const base = { x: 0, y: 0, width: 32, height: 32, png: Uint8Array.of(1) };
    const session = sessionOf({ strokes: [], base });
    session.begin({ x: 0, y: 0 });
    session.end();
    const saving = session.document;
    session.begin({ x: 1, y: 1 });
    session.end();
    const written = {
      strokes: saving.strokes,
      base: { ...base, width: 16, png: Uint8Array.of(2) },
    };
    session.adopt(saving, written);
    // The drawing after it stays; the one saved, to undo to, is the save's.
    expect(session.document.base).toBe(base);
    session.markSaved(written);
    expect(session.dirty).toBe(true);
    expect(session.undo()).toBe(true);
    expect(session.document).toBe(written);
    expect(session.dirty).toBe(false);
    // The drawing before it is as it was.
    expect(session.undo()).toBe(true);
    expect(session.document.base).toBe(base);
    expect(session.document.strokes).toHaveLength(0);
  });

  it("keeps the open grid when an omitted eraser would have moved it on reopening", () => {
    const pen: Stroke = { tool: "pen", size: 192, points: [1024, 1024] };
    const eraser = sweptStroke("eraser", 192, [1664, 1536]);
    const document = { strokes: [pen, eraser] };
    const written = { strokes: [pen] };
    const session = sessionOf(document);
    const origin = session.gridOrigin;
    expect(sessionOf(written).gridOrigin).not.toBe(origin);
    session.adopt(document, written);
    session.markSaved(written);
    expect(session.gridOrigin).toBe(origin);
  });

  it("counts a stroke being drawn as unsaved", () => {
    const session = sessionOf(emptyDocument);
    session.begin({ x: 0, y: 0 });
    expect(session.dirty).toBe(true);
  });

  it("replaces the document as one undoable change", () => {
    const session = sessionOf(emptyDocument);
    const restored = {
      strokes: [{ tool: "pen", size: 16, points: [0, 0] }],
    } as const;
    session.replace(restored);
    expect(session.document).toBe(restored);
    expect(session.dirty).toBe(true);
    expect(session.undo()).toBe(true);
    expect(session.document).toBe(emptyDocument);
  });

  it("moves every state, the saved one, and the stroke being drawn", () => {
    const session = sessionOf(emptyDocument);
    session.begin({ x: 10, y: 0 });
    session.end();
    const saved = session.document;
    session.markSaved(saved);
    session.begin({ x: 20, y: 0 });
    session.rebase(-5);
    session.extend([{ x: 16, y: 0 }]);
    session.end();
    expect(session.document.strokes.map((stroke) => stroke.points)).toEqual([
      [80, 0],
      [240, 0, 256, 0],
    ]);
    session.undo();
    expect(session.dirty).toBe(false);
    expect(session.document.strokes[0]?.points).toEqual([80, 0]);
    session.undo();
    expect(session.document).toEqual(emptyDocument);
  });

  it("keeps the states' shared strokes and base layer shared when moving them", () => {
    const png = Uint8Array.of(1);
    const session = sessionOf({
      strokes: [],
      base: { x: 0, y: 0, width: 16, height: 16, png },
    });
    for (let index = 0; index < 50; index++) {
      session.begin({ x: index, y: 0 });
      session.extend([{ x: index, y: 40 }]);
      session.end();
    }
    session.rebase(-5);
    const states = [session.document];
    while (session.undo()) states.push(session.document);
    const first = states.map((state) => state.strokes[0]);
    const bases = states.map((state) => state.base);
    // Each state but the first shares the first stroke, moved once.
    expect(new Set(first.slice(0, -1)).size).toBe(1);
    expect(first[0]?.points.slice(0, 2)).toEqual([-80, 0]);
    expect(new Set(bases).size).toBe(1);
    expect(bases[0]).toEqual({ x: -80, y: 0, width: 16, height: 16, png });
    expect(session.saved).toBe(states.at(-1));
  });

  it("ends a stroke where the pointer was let go", () => {
    const session = sessionOf(emptyDocument);
    session.begin({ x: 0, y: 0 });
    session.extend([{ x: 1, y: 0 }]);
    session.end({ x: 4, y: 0 });
    expect(session.document.strokes[0]?.points).toEqual([
      0, 0, 16, 0, 40, 0, 64, 0,
    ]);
    session.begin({ x: 0, y: 32 });
    session.end({ x: 0, y: 32 });
    expect(session.document.strokes[1]?.points).toEqual([0, 512]);
  });

  it("draws a straight segment while straight, from where it began", () => {
    const session = sessionOf(emptyDocument);
    session.begin({ x: 0, y: 0 });
    session.extend([{ x: 4, y: 0 }]);
    // Straight from (4, 0), wherever the pointer wanders on the way.
    session.extend(
      [
        { x: 9, y: 7 },
        { x: 4, y: 12 },
        { x: 4, y: 8 },
      ],
      true,
    );
    // Freehand to (4, 0), then straight down to (4, 8) only, a stroke of its
    // own from where the freehand one ends.
    const [freehand, straight, ...more] = session.activeStrokes;
    expect(more).toEqual([]);
    expect(freehand?.points).toEqual([0, 0, 32, 0, 64, 0]);
    const points = straight?.points ?? [];
    const xs = points.filter((_, index) => index % 2 === 0);
    const ys = points.filter((_, index) => index % 2 === 1);
    expect(xs.every((x) => x === 64)).toBe(true);
    expect(ys[0]).toBe(0);
    expect(ys.at(-1)).toBe(128);
    expect(Math.max(...ys)).toBe(128);
    // Freehand again once it stops, from where the segment ended.
    session.extend([{ x: 6, y: 8 }]);
    session.end();
    const parts = session.document.strokes;
    expect(parts).toHaveLength(3);
    expect(parts[2]?.points).toEqual([64, 128, 96, 128]);
  });

  it("ends a stroke that is straight at its release, straight", () => {
    const session = sessionOf(emptyDocument);
    session.begin({ x: 0, y: 0 });
    session.extend([{ x: 3, y: 5 }], true);
    session.end({ x: 0, y: 6 });
    const points = session.document.strokes[0]?.points ?? [];
    expect(points.filter((_, index) => index % 2 === 0)).toEqual([0, 0, 0, 0]);
    expect(points.slice(-2)).toEqual([0, 96]);
  });

  it("saves a stroke for each straight part that Shift draws, which their round ends join as the brush would", () => {
    // A V, an L, a gentle turn, and an N, each drawn in one stroke with Shift
    // pressed for each straight part and let go at its corner, the button
    // held throughout, at the thinnest brush, at 12, and at the thickest, as
    // #646's test of Path draws them with clicks. The check is against each
    // stroke's outline taken as straight edges; the renderer draws curves
    // through their midpoints, which drawing.e2e.ts checks in saved pixels.
    for (const width of [6, 12, 24]) {
      for (const corners of cornerShapes) {
        const session = sessionOf(emptyDocument);
        session.width = width;
        drawStraightParts(session, corners);
        const { strokes } = session.document;
        expect(strokes).toHaveLength(corners.length - 1);
        const wrong = inkedWrongAtCorners(strokes, corners, width);
        expect(wrong, `${String(width)}: ${corners.join(" ")}`).toEqual([]);
        // One step of Undo takes back the whole stroke.
        session.undo();
        expect(session.document.strokes).toEqual([]);
      }
    }
  });

  it("saves the freehand way between two straight parts as a stroke of its own, and a freehand stroke's own turns as they are", () => {
    const session = sessionOf(emptyDocument);
    // Straight up, freehand along a little, and straight down.
    session.begin({ x: 20, y: 150 });
    session.extend([{ x: 50, y: 40 }], true);
    session.extend([
      { x: 60, y: 45 },
      { x: 70, y: 40 },
    ]);
    session.extend([{ x: 100, y: 150 }], true);
    session.end({ x: 100, y: 150 });
    const parts = session.document.strokes.map(pixels);
    expect(parts.map((part) => [part[0], part.at(-1)])).toEqual([
      [
        { x: 20, y: 150 },
        { x: 50, y: 40 },
      ],
      [
        { x: 50, y: 40 },
        { x: 70, y: 40 },
      ],
      [
        { x: 70, y: 40 },
        { x: 100, y: 150 },
      ],
    ]);
    expect(parts[1]).toContainEqual({ x: 60, y: 45 });
    // A V drawn freehand turns in one stroke, as the pointer went, and so
    // does a line drawn straight with Shift from its start.
    session.begin({ x: 120, y: 150 });
    session.extend([{ x: 150, y: 40 }]);
    session.extend([{ x: 180, y: 150 }]);
    session.end({ x: 180, y: 150 });
    session.begin({ x: 200, y: 150 });
    session.extend([{ x: 230, y: 40 }], true);
    session.end({ x: 230, y: 40 });
    expect(session.document.strokes).toHaveLength(5);
    // Each drawing is one step of Undo.
    session.undo();
    session.undo();
    expect(session.document.strokes).toHaveLength(3);
    session.undo();
    expect(session.document.strokes).toEqual([]);
  });

  it("shows the straight parts being drawn as the strokes letting go would save", () => {
    const session = sessionOf(emptyDocument);
    session.begin({ x: 20, y: 150 });
    session.extend([{ x: 50, y: 40 }], true);
    session.extend([{ x: 50, y: 40 }]);
    session.extend([{ x: 80, y: 150 }], true);
    const shown = structuredClone([...session.activeStrokes]);
    expect(shown).toHaveLength(2);
    session.end({ x: 80, y: 150 });
    expect(session.document.strokes).toEqual(shown);
  });

  it("cuts only the two ends of a stroke drawn in straight parts with Flat ends, not the corners between them", () => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.flatEnds = true;
    // Down from a row, across, and up to a row: a U.
    drawStraightParts(session, [
      [32, 64],
      [32, 144],
      [96, 144],
      [96, 64],
    ]);
    expect(session.document.strokes.map(({ cut }) => cut)).toEqual([
      { start: "up" },
      undefined,
      { end: "up" },
    ]);
    // A triangle back to the grid point it started on has no end to cut, as
    // one stroke round it had none.
    drawStraightParts(session, [
      [160, 64],
      [160, 144],
      [224, 144],
      [160, 64],
    ]);
    const triangle = session.document.strokes.slice(3);
    expect(triangle).toHaveLength(3);
    expect(triangle.map(({ cut }) => cut)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("splits an eraser's smooth stroke at its straight parts as the pen's, and leaves its sweep whole", () => {
    const corners: Corners = [
      [32, 64],
      [32, 144],
      [96, 144],
    ];
    // Flat ends and Snap on make a smooth stroke, which Flat ends can cut.
    const smooth = sessionOf(emptyDocument);
    smooth.tool = "eraser";
    smooth.snap = true;
    smooth.flatEnds = true;
    drawStraightParts(smooth, corners);
    expect(smooth.document.strokes).toHaveLength(2);
    expect(
      smooth.document.strokes.map(({ tool, kind }) => [tool, kind]),
    ).toEqual([
      ["eraser", undefined],
      ["eraser", undefined],
    ]);
    // The sweep is one fill even when Shift draws several straight parts.
    const sweep = sessionOf(emptyDocument);
    sweep.tool = "eraser";
    drawStraightParts(sweep, corners);
    expect(sweep.document.strokes).toEqual([
      sweptStroke(
        "eraser",
        sweep.size,
        corners.flatMap(([x, y]) => [toUnits(x), toUnits(y)]),
      ),
    ]);
  });

  it("keeps the original circle for an eraser tap", () => {
    const session = sessionOf(emptyDocument);
    session.tool = "eraser";
    session.snap = false;
    session.begin({ x: 30, y: 80 });
    session.end({ x: 30, y: 80 });
    expect(session.document.strokes).toEqual([
      sweptStroke("eraser", session.size, [toUnits(30), toUnits(80)]),
    ]);
  });

  it("erases the far end of a freehand sweep that turns straight back", () => {
    const session = sessionOf(emptyDocument);
    session.tool = "eraser";
    session.snap = false;
    session.width = 6;
    session.begin({ x: 30, y: 80 });
    session.extend([
      { x: 38, y: 80 },
      { x: 34, y: 80 },
    ]);
    session.end();
    const [stroke] = session.document.strokes;
    expect(stroke?.kind).toBe("fill");
    expect(covers(stroke?.points ?? [], 38 * 16, 80 * 16)).toBe(true);
    expect(stroke?.points.slice(-2)).toEqual([34 * 16, 80 * 16]);
  });

  it("keeps a Shift segment's end when the eraser goes on freehand", () => {
    const session = sessionOf(emptyDocument);
    session.tool = "eraser";
    session.snap = false;
    session.width = 6;
    session.begin({ x: 20, y: 80 });
    session.extend([{ x: 22.5, y: 80 + 1 / 16 }]);
    session.extend([{ x: 25, y: 80 }], true);
    session.extend([{ x: 30, y: 83.75 }]);
    session.end();
    expect(session.document.strokes).toEqual([
      sweptStroke("eraser", 96, [320, 1280, 360, 1281, 400, 1280, 480, 1340]),
    ]);
  });

  it("stays within the exact sweep's edge band after rebasing a provisional segment", () => {
    const session = sessionOf(emptyDocument);
    session.tool = "eraser";
    session.snap = false;
    session.width = 6;
    session.begin({ x: 20, y: 80 });
    session.extend([{ x: 25, y: 80 + 15 / 16 }]);
    session.rebase(-10);
    session.extend([{ x: 30, y: 81.25 }]);
    session.end();
    const [stroke] = session.document.strokes;
    const exact: Corners = [
      [160, 1280],
      [240, 1295],
      [480, 1300],
    ];
    const outline = stroke?.points ?? [];
    // The rebased turn covers this sample. Dropping the turn leaves it
    // over seven units outside the shortened sweep.
    expect(awayFromLines(240, 1341.5, exact)).toBeLessThan(48);
    expect(covers(outline, 240, 1341.5)).toBe(true);
    let disagreements = 0;
    for (let y = 1224.25; y < 1360; y += 3.5) {
      for (let x = 104.25; x < 540; x += 3.5) {
        const edge = awayFromLines(x, y, exact) - 48;
        if (Math.abs(edge) > 7 && covers(outline, x, y) !== edge < 0) {
          disagreements++;
        }
      }
    }
    expect(disagreements).toBe(0);
  });

  it("commits the eraser preview at every prefix of a scrub with a straight part", () => {
    const way = Array.from({ length: 42 }, (_, at) => ({
      x: 30 + (at < 23 ? at : 46 - at),
      y: 80 + Math.floor(at / 23) * 6 + (at % 2) / 8,
    }));
    for (let end = 0; end < way.length; end++) {
      const session = sessionOf(emptyDocument);
      session.tool = "eraser";
      session.snap = false;
      const start = way[0];
      if (start === undefined) throw new Error("no start");
      session.begin(start);
      way.slice(1, end + 1).forEach((point, index) => {
        session.extend([point], index >= 25 && index < 32);
        if (index === 12) session.rebase(8);
      });
      const shown = session.activeStrokes;
      session.end();
      expect(session.document.strokes).toEqual(shown);
    }
  });

  it("splits a smooth stroke at its joins, giving its cut start to the first part and its cut end to the last", () => {
    const stroke: Stroke = {
      tool: "pen",
      size: 192,
      points: [0, 0, 16, 0, 32, 0, 32, 16, 32, 32, 48, 32],
      cut: { start: "up", end: "down" },
    };
    expect(splitStroke(stroke, [4, 8])).toEqual([
      {
        tool: "pen",
        size: 192,
        points: [0, 0, 16, 0, 32, 0],
        cut: { start: "up" },
      },
      { tool: "pen", size: 192, points: [32, 0, 32, 16, 32, 32] },
      {
        tool: "pen",
        size: 192,
        points: [32, 32, 48, 32],
        cut: { end: "down" },
      },
    ]);
    // Joins at its ends, repeated, or out of order are passed over.
    expect(splitStroke(stroke, [0, 4, 4, 2, 10])).toEqual([
      {
        tool: "pen",
        size: 192,
        points: [0, 0, 16, 0, 32, 0],
        cut: { start: "up" },
      },
      {
        tool: "pen",
        size: 192,
        points: [32, 0, 32, 16, 32, 32, 48, 32],
        cut: { end: "down" },
      },
    ]);
    expect(splitStroke(stroke, [])).toEqual([stroke]);
    expect(splitStroke(stroke, [10])).toEqual([stroke]);
    // Only a smooth stroke has parts.
    const fill: Stroke = {
      tool: "eraser",
      kind: "fill",
      points: stroke.points,
    };
    expect(splitStroke(fill, [4])).toEqual([fill]);
  });

  it("starts and ends strokes on the grid while snapping", () => {
    expect(plainGrid.spacing).toBe(16);
    expect(plainGrid.rows).toHaveLength(13);
    expect(snapToGrid({ x: 7, y: 9 })).toEqual({ x: 0, y: 16 });
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.begin({ x: 7, y: 9 }, true);
    session.extend([{ x: 20, y: 18 }], true);
    session.end(undefined);
    const points = session.document.strokes[0]?.points ?? [];
    expect(points.slice(0, 2)).toEqual([0, 256]);
    expect(points.slice(-2)).toEqual([256, 256]);
    // A straight segment's end follows the grid as it is drawn.
    session.begin({ x: 0, y: 0 }, true);
    session.extend([{ x: 25, y: 2 }], true);
    expect(drawn(session)?.points.slice(-2)).toEqual([512, 0]);
  });

  it("records a tap on the grid as one point with the pen, and the eraser's circle about it", () => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.begin({ x: 7, y: 9 }, true);
    session.end({ x: 7, y: 9 });
    session.begin({ x: 7, y: 9 }, true);
    session.end({ x: 7.4, y: 9.2 });
    session.tool = "eraser";
    session.begin({ x: 7, y: 9 }, true);
    session.end({ x: 7, y: 9 });
    const [first, second, eraser] = session.document.strokes;
    expect([first?.points, second?.points]).toEqual([
      [0, 256],
      [0, 256],
    ]);
    // Marked at the grid point, where it starts and ends.
    expect(eraser?.kind).toBe("fill");
    expect(eraser?.points.slice(0, 2)).toEqual([0, 256]);
    expect(eraser?.points.slice(-2)).toEqual([0, 256]);
  });

  it("keeps the grid's place in the drawing when a save moves it", () => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.begin({ x: 7, y: 9 }, true);
    session.end({ x: 7, y: 9 });
    // A save cropped 5 pixels on the left, so everything moves left by 5.
    session.rebase(-5);
    expect(session.gridOrigin).toBe(11);
    // The same place on screen is now 5 pixels further left.
    session.begin({ x: 2, y: 9 }, true);
    session.end({ x: 2, y: 9 });
    const [first, second] = session.document.strokes;
    expect(second?.points).toEqual(first?.points);
    expect(first?.points).toEqual([-80, 256]);
  });

  it("keeps a straight segment on the grid through a save", () => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.begin({ x: 0, y: 0 });
    session.extend([{ x: 20, y: 2 }], true);
    expect(drawn(session)?.points.slice(-2)).toEqual([256, 0]);
    session.rebase(-5);
    session.extend([{ x: 15, y: 2 }], true);
    expect(drawn(session)?.points.slice(-2)).toEqual([176, 0]);
  });

  it("lines the grid up with where an opened drawing's strokes end", () => {
    const stroke = (...xs: number[]) => ({
      tool: "pen" as const,
      size: 16,
      points: xs.flatMap((x) => [x, 0]),
    });
    expect(gridOriginOf(emptyDocument)).toBe(0);
    // With no end shared, where the first stroke starts: 145.5 and -2.5
    // pixels.
    expect(gridOriginOf({ strokes: [stroke(2328, 100)] })).toBe(1.5);
    expect(gridOriginOf({ strokes: [stroke(-40)] })).toBe(13.5);
    // A first stroke drawn without the grid, 6.25 and 14.5 pixels into a
    // spacing, then one on the grid, both ends 1.5 pixels into one.
    expect(
      gridOriginOf({
        strokes: [stroke(100, 1000), stroke(280, 300, 536)],
      }),
    ).toBe(1.5);
    const session = sessionOf({ strokes: [stroke(2328)] });
    session.snap = true;
    // Nearest to 161.5, one spacing on from the first stroke's start.
    session.begin({ x: 160, y: 0 }, true);
    session.end();
    expect(session.document.strokes[1]?.points).toEqual([2328 + 256, 0]);
  });

  it("goes by the ends on the grid's rows, however many others share a place", () => {
    const line = (...points: number[]) => ({
      tool: "pen" as const,
      size: 24,
      points,
    });
    // Three freehand ends share a place 5 px into a cell, off every row, and
    // a line put on the grid has both ends 3 px into one, on rows.
    const row = (plainGrid.rows[3] ?? 0) * 16;
    const other = (plainGrid.rows[5] ?? 0) * 16;
    const freehand = line(80, 101, 80 + 256, 133, 80, 171);
    const onGrid = line(48, row, 48 + 512, other);
    expect(gridOriginOf({ strokes: [freehand, freehand, onGrid] })).toBe(3);
    // Halfway between two rows, as Zoom's finer grid puts an end, counts too.
    const halfway =
      (((plainGrid.rows[3] ?? 0) + (plainGrid.rows[4] ?? 0)) / 2) * 16;
    const half = line(48, halfway, 48 + 512, halfway);
    expect(gridOriginOf({ strokes: [freehand, freehand, half] })).toBe(3);
    // With no end on a row, the most shared place, as ever.
    expect(gridOriginOf({ strokes: [freehand, freehand] })).toBe(5);
  });

  it("ends a straight part on the release's grid point, whenever Shift lifts", () => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.begin({ x: 16, y: 64 }, true);
    session.extend([{ x: 47, y: 66 }], true);
    expect(drawn(session)?.points.slice(-2)).toEqual([48 * 16, 64 * 16]);
    // Let go 9 px further on, past the middle of a cell, with no move between:
    // the straight part runs on to the grid point nearest the release.
    session.end({ x: 41, y: 73 });
    const points = session.document.strokes[0]?.points ?? [];
    expect(points.slice(0, 2)).toEqual([16 * 16, 64 * 16]);
    expect(points.slice(-2)).toEqual([48 * 16, 80 * 16]);
  });

  it("puts a polygon's corner on the release's grid point, too", () => {
    const polygon = sessionOf(emptyDocument);
    polygon.snap = true;
    polygon.shape = "polygon";
    polygon.begin({ x: 7, y: 9 }, true);
    polygon.end({ x: 7, y: 9 });
    polygon.begin({ x: 47, y: 66 }, true);
    polygon.end({ x: 41, y: 73 });
    expect(drawn(polygon)?.points.slice(-2)).toEqual([48 * 16, 80 * 16]);
  });

  it("picks the most shared place for the grid, the first of a tie", () => {
    const stroke = (...xs: number[]) => ({
      tool: "pen" as const,
      size: 16,
      points: xs.flatMap((x) => [x, 0]),
    });
    // A tap on the grid at 16 pixels, and a freehand stroke that starts and
    // ends at 7: the freehand ends outnumber it.
    expect(gridOriginOf({ strokes: [stroke(256), stroke(112, 112)] })).toBe(7);
    // 6.25 and 1.5 pixels into a spacing, twice each: 6.25 got there first.
    expect(
      gridOriginOf({
        strokes: [stroke(100), stroke(24), stroke(356), stroke(280)],
      }),
    ).toBe(6.25);
    // A one-point stroke marks its place once.
    expect(gridOriginOf({ strokes: [stroke(100), stroke(24, 280)] })).toBe(1.5);
    // An eraser's ends mark theirs, as a pen's do.
    expect(
      gridOriginOf({
        strokes: [stroke(24), { ...stroke(100, 356), tool: "eraser" }],
      }),
    ).toBe(6.25);
    expect(gridOriginOf(emptyDocument, 3)).toBe(3);
  });

  it("puts the grid where a restored drawing has it, and back on undo", () => {
    const stroke = (x: number) =>
      ({ tool: "pen", size: 16, points: [x, 0] }) as const;
    // 145.5 pixels, so 1.5 into a spacing.
    const session = sessionOf({ strokes: [stroke(2328)] });
    session.replace({ strokes: [stroke(0)] }, 11);
    expect(session.gridOrigin).toBe(11);
    session.undo();
    expect(session.gridOrigin).toBe(1.5);
    // A save's move shifts both, so that each stays where it was.
    session.rebase(-5);
    expect(session.gridOrigin).toBe(12.5);
    session.redo();
    expect(session.gridOrigin).toBe(6);
    // Without one given, from the strokes' ends; with none, as it was.
    session.replace({ strokes: [stroke(40)] });
    expect(session.gridOrigin).toBe(2.5);
    session.replace({ strokes: [] });
    expect(session.gridOrigin).toBe(2.5);
    session.replace({ strokes: [] }, -3);
    expect(session.gridOrigin).toBe(13);
    // Strokes and clearing keep the grid, and so does undoing them.
    session.begin({ x: 0, y: 0 });
    session.end();
    session.clear();
    session.undo();
    session.undo();
    expect(session.gridOrigin).toBe(13);
  });

  it("snaps to the nearest of a grid's rows, and the edge rows beyond it", () => {
    const grid: Grid = { spacing: 14, rows: [6, 20, 35.5, 50.875, 144, 189] };
    expect(snapToGrid({ x: 22, y: 43 }, grid)).toEqual({ x: 28, y: 35.5 });
    expect(snapToGrid({ x: 22, y: 44 }, grid, 3)).toEqual({ x: 17, y: 50.875 });
    expect(snapToGrid({ x: 0, y: -40 }, grid)).toEqual({ x: 0, y: 6 });
    expect(snapToGrid({ x: 0, y: 400 }, grid)).toEqual({ x: 0, y: 189 });
    const session = sessionOf(emptyDocument);
    session.grid = grid;
    session.snap = true;
    session.begin({ x: 22, y: 43 }, true);
    session.end({ x: 41, y: 140 });
    const points = session.document.strokes[0]?.points ?? [];
    expect(points.slice(0, 2)).toEqual([28 * 16, 35.5 * 16]);
    expect(points.slice(-2)).toEqual([42 * 16, 144 * 16]);
  });

  it("keeps a stroke on the grid it started on when another is laid out", () => {
    // As when the font loads while the pointer is down: a tap stays a dot.
    const before: Grid = { spacing: 12.8125, rows: [96, 102.5, 108] };
    const after: Grid = { spacing: 14, rows: [95, 101, 109] };
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.grid = before;
    session.begin({ x: 100, y: 100 }, true);
    session.grid = after;
    expect(session.grid).toBe(before);
    session.end({ x: 100, y: 100 });
    expect(session.document.strokes[0]?.points).toEqual([
      102.5 * 16,
      102.5 * 16,
    ]);
    // Then the grid laid out meanwhile takes over.
    expect(session.grid).toBe(after);
    session.begin({ x: 100, y: 100 }, true);
    session.grid = before;
    session.cancel();
    expect(session.grid).toBe(before);
  });

  it("lines an opened drawing up with the grid the editor lays out", () => {
    // Taps on columns 14 pixels apart, through 3 pixels: 45 and 59.
    const tap = (x: number) =>
      ({
        tool: "pen",
        size: 16,
        points: [x * 16, 0],
      }) as const;
    const session = sessionOf({ strokes: [tap(45), tap(59), tap(8)] });
    // On the plain grid, 45 and 59 lie at 13 and 11 within a spacing.
    expect(session.gridOrigin).toBe(13);
    session.grid = { spacing: 14, rows: [0] };
    expect(session.gridOrigin).toBe(3);
    // A save's move takes the guess with the strokes.
    session.rebase(-5);
    expect(session.gridOrigin).toBe(12);
    // A stroke keeps the grid it was drawn on, whatever the strokes say.
    session.snap = true;
    session.begin({ x: 100, y: 0 }, true);
    session.end();
    expect(session.document.strokes.at(-1)?.points).toEqual([96 * 16, 0]);
    session.grid = { spacing: 10, rows: [0] };
    expect(session.gridOrigin).toBe(2);
  });

  describe("on a grid finer than the usual one, as in Zoom", () => {
    const usual: Grid = { spacing: 14, rows: [0, 14, 28, 42, 56] };
    const fine = finerGrid(usual);
    /** A session on the usual grid, with its columns through 9 pixels. */
    const onGrid = (): DrawingSession => {
      const session = sessionOf(emptyDocument);
      session.snap = true;
      session.grid = usual;
      session.replace(emptyDocument, 9);
      return session;
    };
    const stroke = (session: DrawingSession, x: number): void => {
      session.begin({ x, y: 7 }, true);
      session.end({ x: x + 30, y: 7 });
    };

    it("snaps to points of the finer grid, among those of the usual one", () => {
      const session = onGrid();
      session.grid = fine;
      // Columns through 9, 7 pixels apart: 30 is one of the finer grid's
      // alone, and 23 is one of the usual grid's as well.
      session.begin({ x: 31, y: 8 }, true);
      session.end({ x: 24, y: 20 });
      const points = session.document.strokes[0]?.points ?? [];
      expect(points.slice(0, 2)).toEqual([30 * 16, 7 * 16]);
      expect(points.slice(-2)).toEqual([23 * 16, 21 * 16]);
      // A point drawn on the usual grid stays one.
      const point = snapToGrid({ x: 23, y: 14 }, usual, session.gridOrigin);
      expect(snapToGrid(point, fine, session.gridOrigin)).toEqual(point);
    });

    it("leaves the usual grid's columns where they were, however many strokes it draws", () => {
      const session = onGrid();
      session.grid = fine;
      // 9 is past the finer spacing: kept within that, the usual grid's
      // columns would come back half a cell away.
      expect(session.gridOrigin).toBe(9);
      for (const x of [20, 30, 40]) stroke(session, x);
      expect(session.gridOrigin).toBe(9);
      session.grid = usual;
      expect(session.gridOrigin).toBe(9);
      session.begin({ x: 8, y: 0 }, true);
      session.end({ x: 8, y: 0 });
      expect(session.document.strokes.at(-1)?.points).toEqual([9 * 16, 0]);
    });

    it("keeps them through undo and redo across the views", () => {
      const session = onGrid();
      stroke(session, 20);
      session.grid = fine;
      stroke(session, 30);
      stroke(session, 40);
      session.grid = usual;
      for (const step of ["undo", "undo", "undo", "redo", "redo"] as const) {
        session[step]();
        expect(session.gridOrigin).toBe(9);
      }
      session.grid = fine;
      session.undo();
      expect(session.gridOrigin).toBe(9);
      session.grid = usual;
      session.redo();
      expect(session.gridOrigin).toBe(9);
    });

    it("keeps them through a save's move", () => {
      const session = onGrid();
      stroke(session, 20);
      session.grid = fine;
      stroke(session, 30);
      // A save cropped 11 pixels on the left, while zoomed.
      session.rebase(-11);
      expect(session.gridOrigin).toBe(12);
      session.grid = usual;
      expect(session.gridOrigin).toBe(12);
      session.undo();
      expect(session.gridOrigin).toBe(12);
      session.grid = fine;
      session.undo();
      expect(session.gridOrigin).toBe(12);
    });

    it("guesses an opened drawing's columns by the usual grid's spacing", () => {
      const tap = (x: number) =>
        ({
          tool: "pen",
          size: 16,
          points: [x * 16, 0],
        }) as const;
      // Taps on columns 14 pixels apart, through 11 pixels, which is more
      // than the finer grid's spacing: 39 and 53, with one at 8.
      const opened = { strokes: [tap(39), tap(53), tap(8)] };
      const session = sessionOf(opened);
      session.grid = usual;
      expect(session.gridOrigin).toBe(11);
      session.grid = fine;
      expect(session.gridOrigin).toBe(11);
      // A save's move while zoomed takes the guess with the strokes.
      session.rebase(-5);
      expect(session.gridOrigin).toBe(6);
      session.grid = usual;
      expect(session.gridOrigin).toBe(6);
      // And so does a drawing put in place while zoomed.
      session.grid = fine;
      session.replace(opened);
      session.grid = usual;
      expect(session.gridOrigin).toBe(11);
    });

    it("waits until a stroke ends, whichever way the view changes", () => {
      const session = onGrid();
      session.begin({ x: 31, y: 8 }, true);
      session.grid = fine;
      expect(session.grid).toBe(usual);
      session.end({ x: 31, y: 8 });
      expect(session.document.strokes[0]?.points).toEqual([37 * 16, 14 * 16]);
      expect(session.grid).toBe(fine);
      session.begin({ x: 31, y: 8 }, true);
      session.grid = usual;
      expect(session.grid).toBe(fine);
      session.end({ x: 31, y: 8 });
      expect(session.document.strokes[1]?.points).toEqual([30 * 16, 7 * 16]);
      expect(session.grid).toBe(usual);
    });

    it("keeps a polygon on the grid it started on until it ends", () => {
      const session = onGrid();
      session.shape = "polygon";
      session.begin({ x: 9, y: 0 }, true);
      session.end({ x: 9, y: 0 });
      // Zoom goes on with a corner placed: the view changes, the grid waits.
      session.grid = fine;
      expect(session.grid).toBe(usual);
      expect(session.placing).toBe(true);
      session.begin({ x: 31, y: 8 }, true);
      session.end({ x: 31, y: 8 });
      const corners = [9 * 16, 0, 37 * 16, 14 * 16];
      expect(drawn(session)?.points).toEqual(corners);
      // A click on that last corner ends it, on the same grid.
      session.begin({ x: 31, y: 8 }, true);
      session.end({ x: 31, y: 8 });
      expect(session.placing).toBe(false);
      expect(session.grid).toBe(fine);
      expect(session.document.strokes[0]?.points).toEqual(corners);
      expect(session.gridOrigin).toBe(9);
      // And one started zoomed keeps its finer grid when zoomed out.
      session.begin({ x: 31, y: 8 }, true);
      session.end({ x: 31, y: 8 });
      expect(drawn(session)?.points).toEqual([30 * 16, 7 * 16]);
      session.grid = usual;
      expect(session.grid).toBe(fine);
      session.undoCorner();
      expect(session.placing).toBe(false);
      expect(session.grid).toBe(usual);
    });
  });

  it("does not record clearing an empty drawing", () => {
    const session = sessionOf(emptyDocument);
    session.clear();
    expect(session.canUndo).toBe(false);
  });
});

describe("DrawingSession's moveDrawing", () => {
  /** `x` within one `spacing`, from 0. */
  const phaseOf = (x: number, spacing: number): number =>
    ((x % spacing) + spacing) % spacing;
  const withStroke = (): DrawingSession => {
    const session = sessionOf(emptyDocument);
    session.begin({ x: 10, y: 20 });
    session.end({ x: 30, y: 40 });
    return session;
  };

  it("moves the drawing, taking moves in a row as one step", () => {
    const session = withStroke();
    const before = session.document;
    expect(session.moveDrawing(0, -1)).toBe(true);
    session.moveDrawing(0, -1);
    session.moveDrawing(0, 3);
    const ys = session.document.strokes[0]?.points.filter(
      (_, index) => index % 2 === 1,
    );
    expect(ys?.[0]).toBe(20 * 16 + 16);
    expect(session.dirty).toBe(true);
    session.undo();
    expect(session.document).toBe(before);
    session.redo();
    expect(session.document.strokes[0]?.points[1]).toBe(20 * 16 + 16);
  });

  it("makes a new step after anything else", () => {
    const session = withStroke();
    session.moveDrawing(0, 1);
    session.begin({ x: 50, y: 20 });
    session.end({ x: 60, y: 40 });
    const drawn = session.document;
    session.moveDrawing(0, 1);
    session.undo();
    expect(session.document).toBe(drawn);
  });

  it("starts a new step after a save, so that Undo stops at what was saved", () => {
    // From the independent review of #139.
    const session = withStroke();
    session.moveDrawing(0, 1);
    session.moveDrawing(0, 1);
    const saved = session.document;
    session.markSaved(saved);
    session.moveDrawing(0, 1);
    expect(session.dirty).toBe(true);
    session.undo();
    expect(session.document).toBe(saved);
    expect(session.dirty).toBe(false);
    session.redo();
    expect(session.document).not.toBe(saved);
  });

  it("starts a new step after Undo and Redo, or a save that moves the drawing", () => {
    const session = withStroke();
    session.moveDrawing(0, 1);
    session.begin({ x: 50, y: 20 });
    session.end({ x: 60, y: 40 });
    session.undo();
    const moved = session.document;
    session.moveDrawing(0, 1);
    session.undo();
    expect(session.document).toBe(moved);
    session.redo();
    const again = session.document;
    session.moveDrawing(0, 1);
    session.undo();
    expect(session.document).toBe(again);
    session.rebase(0);
    session.moveDrawing(0, 1);
    session.undo();
    expect(session.document).toBe(again);
  });

  it("steps a pixel, or a grid cell's width while snapping, finer in Zoom", () => {
    const session = withStroke();
    /** How far one step down moves the drawing, in units. */
    const stepped = (): number => {
      const before = session.document.strokes[0]?.points[1] ?? Number.NaN;
      session.moveDrawing(0, 1);
      return (session.document.strokes[0]?.points[1] ?? Number.NaN) - before;
    };
    expect(stepped()).toBe(16);
    session.snap = true;
    const { spacing } = session.grid;
    expect(spacing).not.toBe(1);
    // As far down as Move's drag goes for one cell.
    expect(stepped()).toBe(dragOffset(0, spacing, spacing).dyUnits);
    session.grid = finerGrid(plainGrid);
    expect(stepped()).toBe(toUnits(plainGrid.spacing / 2));
    session.snap = false;
    expect(stepped()).toBe(16);
  });

  it("keeps the grid where it was", () => {
    const session = withStroke();
    session.snap = true;
    const origin = session.gridOrigin;
    session.moveDrawing(0, 2);
    expect(session.gridOrigin).toBe(origin);
    session.undo();
    expect(session.gridOrigin).toBe(origin);
  });

  // As #675 has Move's drag: by cells, which take the grid's columns along
  // onto columns, or by pixels over a grid that stays.
  const views = [
    { view: "the usual view", grid: plainGrid },
    { view: "Zoom", grid: finerGrid(plainGrid) },
  ];

  it.each(views)(
    "steps across by whole cells, the columns going with the drawing, with Snap on in $view",
    ({ grid }) => {
      const session = sessionOf(emptyDocument);
      session.grid = grid;
      session.snap = true;
      session.begin({ x: 40.3, y: 20 }, true);
      session.end({ x: 70.6, y: 20 });
      const start = session.document;
      const origin = session.gridOrigin;
      const [x = 0, y = 0] = start.strokes[0]?.points ?? [];
      const steps = [1, 1, 1, -1, -1, -1, -1];
      let at = 0;
      for (const step of steps) {
        session.moveDrawing(step, 0);
        at += step;
        expect(session.document.strokes[0]?.points.slice(0, 2)).toEqual([
          x + at * toUnits(grid.spacing),
          y,
        ]);
        // The columns went as far: onto columns, the grid showing still.
        expect(phaseOf(session.gridOrigin - origin, grid.spacing)).toBe(0);
        const period = grid.period ?? grid.spacing;
        expect(session.gridOrigin).toBe(
          phaseOf(origin + at * grid.spacing, period),
        );
      }
      // A stroke snapped now shares the columns of the one moved.
      session.begin({ x: 23.9, y: 20 }, true);
      session.end({ x: 23.9, y: 20 });
      const [moved = 0, added = 0] = session.document.strokes.map(
        (stroke) => stroke.points[0],
      );
      expect(phaseOf(added - moved, toUnits(grid.spacing))).toBe(0);
      session.undo();
      session.undo();
      expect(session.document).toBe(start);
      expect(session.gridOrigin).toBe(origin);
    },
  );

  it.each(views)(
    "steps across by a pixel, leaving the columns where they are, with Snap off in $view",
    ({ grid }) => {
      const session = sessionOf(emptyDocument);
      session.grid = grid;
      session.snap = true;
      session.begin({ x: 40.3, y: 20 }, true);
      session.end({ x: 70.6, y: 20 });
      const start = session.document;
      const origin = session.gridOrigin;
      const [x = 0, y = 0] = start.strokes[0]?.points ?? [];
      session.snap = false;
      let at = 0;
      for (const step of [1, 1, 1, -1, -1, -1, -1, -1]) {
        session.moveDrawing(step, 0);
        at += step;
        expect(session.document.strokes[0]?.points.slice(0, 2)).toEqual([
          x + at * 16,
          y,
        ]);
        expect(session.gridOrigin).toBe(origin);
      }
      // A stroke snapped now goes on the columns where they stayed.
      session.snap = true;
      session.begin({ x: 23.9, y: 20 }, true);
      session.end({ x: 23.9, y: 20 });
      const added = session.document.strokes[1]?.points[0] ?? Number.NaN;
      expect(phaseOf(added - toUnits(origin), toUnits(grid.spacing))).toBe(0);
      session.undo();
      session.undo();
      expect(session.document).toBe(start);
      expect(session.gridOrigin).toBe(origin);
      session.redo();
      expect(session.gridOrigin).toBe(origin);
    },
  );

  it("takes the columns along only for the steps by cells, as Snap changes between moves that are one step", () => {
    const session = withStroke();
    const start = session.document;
    const origin = session.gridOrigin;
    // The finer grid's cells, so that the columns by the usual grid's tell
    // a move of a cell from none.
    session.grid = finerGrid(plainGrid);
    const { spacing } = session.grid;
    session.snap = true;
    session.moveDrawing(1, 0);
    const byCell = phaseOf(origin + spacing, plainGrid.spacing);
    expect(byCell).not.toBe(origin);
    expect(session.gridOrigin).toBe(byCell);
    session.snap = false;
    session.moveDrawing(1, 0);
    session.moveDrawing(0, 1);
    expect(session.gridOrigin).toBe(byCell);
    session.snap = true;
    session.moveDrawing(1, 0);
    expect(session.gridOrigin).toBe(origin);
    expect(session.document.strokes[0]?.points.slice(0, 2)).toEqual([
      10 * 16 + 2 * toUnits(spacing) + 16,
      20 * 16 + 16,
    ]);
    session.undo();
    expect(session.document).toBe(start);
    expect(session.gridOrigin).toBe(origin);
  });

  const ways = [
    { way: "right", across: 1, down: 0 },
    { way: "left", across: -1, down: 0 },
    { way: "down", across: 0, down: 1 },
    { way: "up", across: 0, down: -1 },
  ];
  it.each(
    views.flatMap(({ view, grid }) =>
      ways.flatMap((way) =>
        [true, false].map((snap) => ({ ...way, view, grid, snap })),
      ),
    ),
  )(
    "leaves what Move's drag as far $way leaves, with Snap $snap in $view",
    ({ across, down, grid, snap }) => {
      const open = (): DrawingSession => {
        const session = withStroke();
        session.grid = grid;
        session.snap = snap;
        return session;
      };
      const stepped = open();
      stepped.moveDrawing(across, down);
      stepped.moveDrawing(across, down);
      const dragged = open();
      const by = 2 * (snap ? grid.spacing : 1);
      dragged.startDrag({ x: 0, y: 0 });
      dragged.dragTo({ x: across * by, y: down * by });
      dragged.endDrag();
      expect(stepped.document).toEqual(dragged.document);
      expect(stepped.gridOrigin).toBe(dragged.gridOrigin);
      for (const session of [stepped, dragged]) session.undo();
      expect(stepped.document).toEqual(dragged.document);
      expect(stepped.gridOrigin).toBe(dragged.gridOrigin);
    },
  );

  it("moves nothing while drawing, or with nothing drawn", () => {
    const empty = sessionOf(emptyDocument);
    expect(empty.moveDrawing(0, 1)).toBe(false);
    expect(empty.canUndo).toBe(false);
    const session = withStroke();
    session.begin({ x: 50, y: 20 });
    expect(session.moveDrawing(0, 1)).toBe(false);
  });
});

describe("dragOffset", () => {
  it("moves by the nearest whole pixel each way, in units", () => {
    expect(dragOffset(10.4, -3.6)).toEqual({ dxUnits: 160, dyUnits: -64 });
    expect(dragOffset(-0.4, 0.4)).toEqual({ dxUnits: 0, dyUnits: 0 });
  });

  it("moves by the nearest whole number of cells with one, in units", () => {
    // Cells of 12.5 pixels, 200 units: two across, and one down.
    expect(dragOffset(30, 10, 12.5)).toEqual({
      dxUnits: 400,
      dyUnits: 200,
    });
    expect(dragOffset(-6, -6.5, 12.5)).toEqual({
      dxUnits: 0,
      dyUnits: -200,
    });
    // Three cells of 10.3 pixels each way are three times what Up and Down
    // move for a cell, 165 units, across too, rather than the nearest whole
    // pixel, which would leave the grid's columns off its columns.
    expect(dragOffset(31, 31, 10.3)).toEqual({
      dxUnits: 495,
      dyUnits: 495,
    });
  });
});

describe("DrawingSession's drag", () => {
  const withStroke = (): DrawingSession => {
    const session = sessionOf(emptyDocument);
    session.begin({ x: 10, y: 20 });
    session.end({ x: 30, y: 40 });
    return session;
  };
  const firstPoint = (session: DrawingSession) =>
    session.document.strokes[0]?.points.slice(0, 2);

  it("shows the drawing moved with the pointer, and keeps it as one step", () => {
    const session = withStroke();
    const before = session.document;
    expect(session.startDrag({ x: 100, y: 50 })).toBe(true);
    expect(session.dragging).toBe(true);
    expect(session.dragTo({ x: 103.2, y: 49 })).toBe(true);
    expect(session.dragTo({ x: 103.4, y: 48.6 })).toBe(false);
    expect(session.dragTo({ x: 90, y: 62.4 })).toBe(true);
    expect(firstPoint(session)).toEqual([0, 32 * 16]);
    expect(session.dirty).toBe(true);
    // Nothing is a step until the drag ends, and nothing is undone meanwhile.
    expect(session.canUndo).toBe(false);
    expect(session.undo()).toBe(false);
    expect(session.endDrag()).toBe(true);
    expect(session.dragging).toBe(false);
    expect(firstPoint(session)).toEqual([0, 32 * 16]);
    session.undo();
    expect(session.document).toBe(before);
    session.redo();
    expect(firstPoint(session)).toEqual([0, 32 * 16]);
  });

  it("moves strokes and a base layer alike, and keeps every other field", () => {
    const base: BaseLayer = {
      png: new Uint8Array([1, 2, 3]),
      x: 16,
      y: 32,
      width: 160,
      height: 160,
    };
    const strokes = [{ tool: "pen" as const, size: 24, points: [16, 16] }];
    const session = sessionOf({ strokes, base });
    session.startDrag({ x: 0, y: 0 });
    session.dragTo({ x: 2, y: -1 });
    session.endDrag();
    expect(session.document).toEqual({
      strokes: [{ tool: "pen", size: 24, points: [16 + 32, 0] }],
      base: { ...base, x: 16 + 32, y: 32 - 16 },
    });
  });

  it("goes by grid cells while snapping, and at once as Snap changes", () => {
    const session = withStroke();
    const { spacing } = session.grid;
    session.snap = true;
    session.startDrag({ x: 0, y: 0 });
    session.dragTo({ x: spacing * 0.6, y: spacing * 1.4 });
    expect(firstPoint(session)).toEqual([
      (10 + Math.round(spacing)) * 16,
      20 * 16 + Math.round(spacing * 16),
    ]);
    // Snap turned off with the pointer still: back to where the pointer is.
    session.snap = false;
    expect(firstPoint(session)).toEqual([
      (10 + Math.round(spacing * 0.6)) * 16,
      (20 + Math.round(spacing * 1.4)) * 16,
    ]);
    session.snap = true;
    session.endDrag();
    expect(firstPoint(session)).toEqual([
      (10 + Math.round(spacing)) * 16,
      20 * 16 + Math.round(spacing * 16),
    ]);
  });

  it("goes both ways whatever Shift does, with Snap off or on", () => {
    const session = withStroke();
    session.holdShift(true);
    session.startDrag({ x: 0, y: 0 });
    session.dragTo({ x: 7, y: 3 });
    expect(firstPoint(session)).toEqual([17 * 16, 23 * 16]);
    // Let go and pressed again with the pointer still: nothing moves.
    const shown = session.document;
    session.holdShift(false);
    session.holdShift(true);
    expect(session.document).toBe(shown);
    const { spacing } = session.grid;
    session.snap = true;
    session.dragTo({ x: spacing * 2.2, y: spacing * 0.8 });
    session.endDrag();
    expect(firstPoint(session)).toEqual([
      (10 + Math.round(spacing * 2)) * 16,
      20 * 16 + toUnits(spacing),
    ]);
  });

  it("goes by the finer grid's cells in Zoom", () => {
    const session = withStroke();
    session.grid = finerGrid(plainGrid);
    session.snap = true;
    const { spacing } = session.grid;
    expect(spacing).toBe(plainGrid.spacing / 2);
    session.startDrag({ x: 0, y: 0 });
    session.dragTo({ x: spacing * 0.4, y: spacing * 1.2 });
    session.endDrag();
    expect(firstPoint(session)).toEqual([10 * 16, (20 + spacing) * 16]);
  });

  describe("on a grid whose cells are not whole pixels", () => {
    // Every Grid size on a font whose x-height is 68 pixels, as the editor
    // lays them out, and each one's finer grid, as Zoom shows: 13.625 pixels
    // apart for 5 cells, and 6.8125 in Zoom.
    const grids = Array.from({ length: 9 }, (_, index) => index + 2).flatMap(
      (cells) => {
        const usual = fontGrid([], 68, cells);
        return [
          { name: `${String(cells)} cells`, grid: usual },
          { name: `${String(cells)} cells in Zoom`, grid: finerGrid(usual) },
        ];
      },
    );
    /** Where a column passes within one of `grid`'s cells, in pixels. */
    const phase = (x: number, { spacing }: Grid): number =>
      ((x % spacing) + spacing) % spacing;

    it("includes such cells", () => {
      expect(grids.some(({ grid }) => !Number.isInteger(grid.spacing))).toBe(
        true,
      );
    });

    it.each(grids)(
      "leaves the columns where they show while snapping, with $name",
      ({ grid }) => {
        const session = sessionOf(emptyDocument);
        session.grid = grid;
        session.snap = true;
        session.begin({ x: 40.3, y: 20 }, true);
        session.end({ x: 70.6, y: 20 });
        const origin = phase(session.gridOrigin, grid);
        const before = session.document.strokes[0]?.points[0] ?? 0;
        session.startDrag({ x: 0, y: 0 });
        for (const cells of [1, 2, 3, -1, -4, 7]) {
          session.dragTo({ x: (cells + 0.3) * grid.spacing, y: 0 });
          expect(phase(session.gridOrigin, grid)).toBe(origin);
          // The drawing went by exactly that many cells, in units.
          expect(session.document.strokes[0]?.points[0]).toBe(
            before + cells * toUnits(grid.spacing),
          );
        }
        session.endDrag();
        expect(phase(session.gridOrigin, grid)).toBe(origin);
        // A stroke snapped after the move shares the columns of the one
        // before it, which went with the drawing.
        session.begin({ x: 23.9, y: 20 }, true);
        session.end({ x: 23.9, y: 20 });
        const [moved, added] = session.document.strokes.map(
          (stroke) => stroke.points[0] ?? 0,
        );
        const apart = ((added ?? 0) - (moved ?? 0)) / toUnits(grid.spacing);
        expect(Number.isInteger(apart)).toBe(true);
        session.undo();
        session.undo();
        expect(phase(session.gridOrigin, grid)).toBe(origin);
      },
    );

    it.each(grids)(
      "leaves the columns where they are as it moves freely, with $name",
      ({ grid }) => {
        const session = sessionOf(emptyDocument);
        session.grid = grid;
        session.snap = true;
        session.begin({ x: 40.3, y: 20 }, true);
        session.end({ x: 70.6, y: 20 });
        const origin = session.gridOrigin;
        const before = session.document.strokes[0]?.points[0] ?? 0;
        session.snap = false;
        session.startDrag({ x: 0, y: 0 });
        for (const dx of [5.4, -3.2, 17.7, 5]) {
          session.dragTo({ x: dx, y: 0 });
          expect(session.gridOrigin).toBe(origin);
          // By whole pixels, as far as the pointer went.
          expect(session.document.strokes[0]?.points[0]).toBe(
            before + toUnits(Math.round(dx)),
          );
        }
        session.endDrag();
        expect(session.gridOrigin).toBe(origin);
        // Opened again, as after a save, the grid lines up with the ends
        // Snap put on the drawing, which moved off the columns with it.
        const reopened = sessionOf(session.document);
        reopened.grid = grid;
        expect(phase(reopened.gridOrigin, grid)).toBe(phase(origin + 5, grid));
        // A save moves the drawing and the view by whole pixels, and the
        // columns with them, so that they stay where they show.
        session.rebase(-3);
        expect(session.gridOrigin).toBe(withinPeriod(origin - 3, grid));
        session.rebase(3);
        expect(session.gridOrigin).toBe(origin);
        // A stroke snapped after the move goes on the columns where they
        // stayed.
        session.snap = true;
        session.begin({ x: 23.9, y: 20 }, true);
        session.end({ x: 23.9, y: 20 });
        const added = session.document.strokes[1]?.points[0] ?? 0;
        expect((added - toUnits(origin)) % toUnits(grid.spacing)).toBe(0);
        session.undo();
        session.undo();
        expect(session.gridOrigin).toBe(origin);
      },
    );

    it.each(grids)(
      "takes the columns along only while it goes by cells, as Snap changes during a drag, with $name",
      ({ grid }) => {
        const session = sessionOf(emptyDocument);
        session.grid = grid;
        session.snap = true;
        session.begin({ x: 40.3, y: 20 }, true);
        session.end({ x: 70.6, y: 20 });
        const origin = session.gridOrigin;
        const before = session.document.strokes[0]?.points[0] ?? 0;
        session.startDrag({ x: 0, y: 0 });
        session.dragTo({ x: 3.3 * grid.spacing, y: 0 });
        const byCells = before + 3 * toUnits(grid.spacing);
        expect(session.document.strokes[0]?.points[0]).toBe(byCells);
        expect(phase(session.gridOrigin, grid)).toBe(phase(origin, grid));
        // Snap off with the pointer still: the drawing goes to where the
        // pointer is, and the columns back to where they were.
        session.snap = false;
        expect(session.document.strokes[0]?.points[0]).toBe(
          before + toUnits(Math.round(3.3 * grid.spacing)),
        );
        expect(session.gridOrigin).toBe(origin);
        session.snap = true;
        expect(session.document.strokes[0]?.points[0]).toBe(byCells);
        session.endDrag();
        // As #662 left it: the columns went with the drawing by whole cells.
        expect(session.gridOrigin).toBe(
          withinPeriod(origin + 3 * grid.spacing, grid),
        );
      },
    );
  });

  /** `x` within one spacing of the usual grid, as `gridOrigin` keeps it. */
  function withinPeriod(x: number, grid: Grid): number {
    const period = grid.period ?? grid.spacing;
    return ((x % period) + period) % period;
  }

  it("leaves the grid's columns and rows where they are as it moves by pixels", () => {
    const session = withStroke();
    const origin = session.gridOrigin;
    const { spacing } = session.grid;
    session.startDrag({ x: 0, y: 0 });
    session.dragTo({ x: 5, y: 7 });
    expect(session.gridOrigin).toBe(origin);
    session.endDrag();
    expect(firstPoint(session)).toEqual([15 * 16, 27 * 16]);
    expect(session.gridOrigin).toBe(origin);
    // A point Snap puts on the grid there lies on its columns.
    session.snap = true;
    session.begin({ x: 60.2, y: 20 });
    expect(((session.activeStrokes[0]?.points[0] ?? 0) / 16) % spacing).toBe(
      origin,
    );
    session.cancel();
    session.undo();
    expect(session.gridOrigin).toBe(origin);
  });

  it("leaves the columns where they are as it moves freely in Zoom", () => {
    const session = withStroke();
    session.grid = finerGrid(plainGrid);
    const origin = session.gridOrigin;
    session.startDrag({ x: 0, y: 0 });
    session.dragTo({ x: -9.6, y: 2 });
    expect(session.gridOrigin).toBe(origin);
    session.endDrag();
    expect(session.gridOrigin).toBe(origin);
    // And on zooming out, the usual grid is where it was too.
    session.grid = plainGrid;
    expect(session.gridOrigin).toBe(origin);
  });

  it("is a step of its own, apart from Up and Down before or after it", () => {
    const session = withStroke();
    session.moveDrawing(0, 1);
    const up = session.document;
    session.startDrag({ x: 0, y: 0 });
    session.dragTo({ x: 4, y: 0 });
    session.endDrag();
    const dragged = session.document;
    session.moveDrawing(0, 1);
    session.undo();
    expect(session.document).toBe(dragged);
    session.undo();
    expect(session.document).toBe(up);
  });

  it("changes nothing when it ends where it started", () => {
    const session = withStroke();
    const before = session.document;
    session.markSaved(before);
    session.startDrag({ x: 0, y: 0 });
    session.dragTo({ x: 30, y: 0 });
    session.dragTo({ x: 0.3, y: -0.2 });
    expect(session.document).toBe(before);
    expect(session.endDrag()).toBe(false);
    expect(session.document).toBe(before);
    expect(session.dirty).toBe(false);
    session.undo();
    expect(session.document.strokes).toEqual([]);
  });

  it("puts the drawing back when cancelled", () => {
    const session = withStroke();
    const before = session.document;
    session.markSaved(before);
    const origin = session.gridOrigin;
    session.startDrag({ x: 0, y: 0 });
    session.dragTo({ x: 40, y: 40 });
    expect(session.cancelDrag()).toBe(true);
    expect(session.document).toBe(before);
    expect(session.gridOrigin).toBe(origin);
    expect(session.dirty).toBe(false);
    // The pointer moving on does nothing, nor does its release.
    expect(session.dragTo({ x: 50, y: 50 })).toBe(false);
    expect(session.endDrag()).toBe(false);
    expect(session.cancelDrag()).toBe(false);
    expect(session.document).toBe(before);
  });

  it("takes hold of nothing with nothing drawn, or while a stroke is drawn", () => {
    expect(sessionOf(emptyDocument).startDrag({ x: 0, y: 0 })).toBe(false);
    const session = withStroke();
    session.begin({ x: 50, y: 20 });
    expect(session.startDrag({ x: 0, y: 0 })).toBe(false);
    expect(session.dragging).toBe(false);
  });

  it("holds everything else while dragged, and a save's end leaves it where it shows", () => {
    const session = withStroke();
    const before = session.document;
    session.startDrag({ x: 0, y: 0 });
    session.dragTo({ x: 0, y: 3 });
    const shown = session.document;
    expect(session.moveDrawing(0, 1)).toBe(false);
    session.clear();
    session.replace(emptyDocument);
    expect(session.redo()).toBe(false);
    expect(session.canRedo).toBe(false);
    expect(session.document).toBe(shown);
    session.end();
    expect(session.dragging).toBe(false);
    expect(session.document).toBe(shown);
    session.undo();
    expect(session.document).toBe(before);
  });

  it("goes on through a save that moves the drawing", () => {
    const session = withStroke();
    session.startDrag({ x: 0, y: 0 });
    session.dragTo({ x: 2, y: 0 });
    session.markSaved(session.saved);
    // The save cropped the drawing at 8: the pointer, still where it was on
    // the screen, is 8 pixels further left in the drawing.
    session.rebase(-8);
    session.dragTo({ x: 3 - 8, y: 0 });
    session.endDrag();
    expect(firstPoint(session)).toEqual([(10 - 8 + 3) * 16, 20 * 16]);
    session.undo();
    expect(firstPoint(session)).toEqual([(10 - 8) * 16, 20 * 16]);
  });
});

describe("DrawingSession while snapping", () => {
  /** A session snapping to the plain grid, 16 pixels between its points. */
  const onGrid = (): DrawingSession => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    return session;
  };
  /**
   * The first and last point of the session's latest stroke, in pixels, or
   * of the latest `parts` strokes, as a stroke with straight parts is saved.
   */
  const ends = (session: DrawingSession, parts = 1): number[] => {
    const { strokes } = session.document;
    const first = strokes.at(-parts)?.points ?? [];
    const last = strokes.at(-1)?.points ?? [];
    return [first[0], first[1], last.at(-2), last.at(-1)].map(
      (value) => (value ?? 0) / 16,
    );
  };

  it("puts each press and release on the grid, with the pen or the eraser, without Shift", () => {
    const session = onGrid();
    session.begin({ x: 7, y: 9 });
    session.end({ x: 7, y: 9 });
    expect(session.document.strokes[0]?.points).toEqual([0, 256]);
    session.begin({ x: 7, y: 9 });
    session.extend([{ x: 20, y: 25 }]);
    // Freehand between, from the grid point to the pointer.
    expect(drawn(session)?.points.slice(0, 2)).toEqual([0, 256]);
    expect(drawn(session)?.points.slice(-2)).toEqual([20 * 16, 25 * 16]);
    session.end({ x: 41, y: 71 });
    expect(ends(session)).toEqual([0, 16, 48, 64]);
    // Without a release to go by, on the grid point nearest its last point.
    session.begin({ x: 7, y: 9 });
    session.extend([{ x: 41, y: 71 }]);
    session.end();
    expect(ends(session)).toEqual([0, 16, 48, 64]);
    // An eraser's area ends on the grid point, and reaches the brush's
    // radius, 6 pixels, past the one it starts on.
    session.tool = "eraser";
    session.begin({ x: 7, y: 9 });
    session.extend([{ x: 20, y: 25 }]);
    session.end({ x: 41, y: 71 });
    const points = session.document.strokes.at(-1)?.points ?? [];
    expect(ends(session).slice(2)).toEqual([48, 64]);
    const xs = points.filter((_, at) => at % 2 === 0);
    expect(Math.min(...xs) / 16).toBeCloseTo(-6, 1);
  });

  it("takes Shift for a straight part alone, which ends on the grid", () => {
    const session = onGrid();
    session.begin({ x: 7, y: 9 });
    session.extend([{ x: 20, y: 25 }], true);
    // Straight from the grid point it starts on to the one nearest the
    // pointer.
    const points = drawn(session)?.points ?? [];
    expect(points.slice(0, 2)).toEqual([0, 16 * 16]);
    expect(points.slice(-2)).toEqual([16 * 16, 32 * 16]);
    expect(points.filter((_, at) => at % 2 === 0)).toEqual(
      points.filter((_, at) => at % 2 === 1).map((y) => y - 16 * 16),
    );
    session.end({ x: 20, y: 25 });
    expect(ends(session)).toEqual([0, 16, 16, 32]);
  });

  it("keeps what was drawn when Shift comes part way, and goes straight from there", () => {
    const session = onGrid();
    session.begin({ x: 7, y: 9 });
    session.extend([{ x: 21, y: 9 }]);
    session.extend([{ x: 41, y: 71 }], true);
    // Freehand to where Shift came, then straight from there to a grid point,
    // a stroke of its own.
    const [freehand, straight, ...more] = session.activeStrokes;
    expect(more).toEqual([]);
    expect(freehand?.points.slice(0, 2)).toEqual([0, 16 * 16]);
    expect(freehand?.points.slice(-2)).toEqual([21 * 16, 9 * 16]);
    expect(straight?.points.slice(0, 2)).toEqual([21 * 16, 9 * 16]);
    expect(straight?.points.slice(-2)).toEqual([48 * 16, 64 * 16]);
    session.end({ x: 41, y: 71 });
    expect(session.document.strokes).toHaveLength(2);
    expect(ends(session, 2)).toEqual([0, 16, 48, 64]);
  });

  it("keeps a straight part when Shift goes part way, goes on freehand, and ends on the grid", () => {
    const session = onGrid();
    session.begin({ x: 7, y: 9 }, true);
    session.extend([{ x: 41, y: 9 }], true);
    session.extend([{ x: 45, y: 13 }]);
    // Along the row to the grid point, then on to the pointer, a stroke of
    // its own.
    const [straight, freehand, ...more] = session.activeStrokes;
    expect(more).toEqual([]);
    expect(straight?.points.slice(0, 2)).toEqual([0, 16 * 16]);
    expect(straight?.points.slice(-2)).toEqual([48 * 16, 16 * 16]);
    expect(freehand?.points.slice(0, 2)).toEqual([48 * 16, 16 * 16]);
    expect(freehand?.points.slice(-2)).toEqual([45 * 16, 13 * 16]);
    session.end({ x: 45, y: 13 });
    expect(session.document.strokes).toHaveLength(2);
    expect(ends(session, 2)).toEqual([0, 16, 48, 16]);
  });

  it("ends on the release's grid point however Shift and the button are let go", () => {
    const session = onGrid();
    // Shift up with no move between.
    session.begin({ x: 7, y: 9 }, true);
    session.extend([{ x: 41, y: 71 }], true);
    session.end({ x: 41, y: 71 });
    expect(ends(session)).toEqual([0, 16, 48, 64]);
    // A tap is a dot on its grid point.
    session.begin({ x: 7, y: 9 }, true);
    session.end({ x: 7, y: 9 });
    expect(session.document.strokes.at(-1)?.points).toEqual([0, 256]);
    // Shift up with a move since, however small, which goes on freehand from
    // the straight part's end, and back to it.
    session.begin({ x: 7, y: 9 }, true);
    session.extend([{ x: 41, y: 71 }], true);
    session.extend([{ x: 41.5, y: 71 }]);
    session.end({ x: 41.5, y: 71 });
    expect(ends(session, 2)).toEqual([0, 16, 48, 64]);
    expect(ends(session)).toEqual([48, 64, 48, 64]);
  });

  it("puts each end on the grid as Snap is when it is placed", () => {
    const session = onGrid();
    session.begin({ x: 7, y: 9 });
    session.snap = false;
    session.extend([{ x: 41, y: 71 }]);
    session.end({ x: 41, y: 71 });
    expect(ends(session)).toEqual([0, 16, 41, 71]);
    session.begin({ x: 7, y: 9 });
    session.snap = true;
    session.end({ x: 41, y: 71 });
    expect(ends(session)).toEqual([7, 9, 48, 64]);
  });

  it("puts nothing on the grid with Snap off, wherever Shift comes", () => {
    const session = sessionOf(emptyDocument);
    session.flatEnds = true;
    session.begin({ x: 7, y: 9 }, true);
    session.end({ x: 7, y: 9 });
    expect(session.document.strokes[0]?.points).toEqual([7 * 16, 9 * 16]);
    session.begin({ x: 7, y: 9 });
    session.extend([{ x: 41, y: 71 }]);
    session.end({ x: 41, y: 71 });
    expect(ends(session)).toEqual([7, 9, 41, 71]);
    expect(session.document.strokes[1]).not.toHaveProperty("cut");
    session.begin({ x: 7, y: 9 }, true);
    session.extend([{ x: 41, y: 71 }], true);
    session.end({ x: 41, y: 71 });
    expect(ends(session)).toEqual([7, 9, 41, 71]);
    expect(session.document.strokes[2]).not.toHaveProperty("cut");
  });

  it("keeps the grid's place through strokes off it, undo, and a save's move", () => {
    const session = onGrid();
    session.replace(emptyDocument, 5);
    // Strokes off the grid say nothing of where it lies, while it is open.
    session.snap = false;
    session.begin({ x: 7, y: 9 });
    session.extend([{ x: 41, y: 71 }]);
    session.end({ x: 41, y: 71 });
    session.snap = true;
    expect(session.gridOrigin).toBe(5);
    session.undo();
    expect(session.gridOrigin).toBe(5);
    session.redo();
    expect(session.gridOrigin).toBe(5);
    session.rebase(-3);
    expect(session.gridOrigin).toBe(2);
    session.begin({ x: 3, y: 9 }, true);
    session.end({ x: 3, y: 9 });
    expect(session.document.strokes.at(-1)?.points).toEqual([2 * 16, 16 * 16]);
  });
});

describe("DrawingSession as Snap changes with the pointer still", () => {
  /** A point between the plain grid's, whose nearest is (80, 80). */
  const still = { x: 77, y: 83 };
  /** The strokes being drawn as they show now, copied. */
  const shown = (session: DrawingSession): Stroke[] =>
    structuredClone([...session.activeStrokes]);

  for (const [from, to] of [
    [false, true],
    [true, false],
  ] as const) {
    const turned = to ? "on" : "off";

    it(`shows a straight part ending where letting go there would, with Snap turned ${turned}`, () => {
      const session = sessionOf(emptyDocument);
      session.snap = from;
      session.begin({ x: 16, y: 16 });
      session.extend([still], true);
      session.snap = to;
      const [line] = shown(session);
      expect(line?.points.slice(-2)).toEqual(
        to ? [80 * 16, 80 * 16] : [77 * 16, 83 * 16],
      );
      session.end(still);
      expect(session.document.strokes).toEqual([line]);
    });

    it(`shows an ellipse, a circle, a rectangle, and a square as letting go there would, with Snap turned ${turned}`, () => {
      for (const shape of ["ellipse", "rectangle"] as const) {
        for (const shift of [false, true]) {
          const session = sessionOf(emptyDocument);
          session.shape = shape;
          session.snap = from;
          session.begin({ x: 16, y: 16 });
          session.extend([still], shift);
          session.snap = to;
          const [line] = shown(session);
          session.end(still);
          expect(session.document.strokes).toEqual([line]);
        }
      }
    });

    it(`shows a path's next point, and a handle being dragged, as a click or a release there would, with Snap turned ${turned}`, () => {
      const session = sessionOf(emptyDocument);
      session.shape = "path";
      session.snap = from;
      session.begin({ x: 32, y: 32 });
      session.end({ x: 32, y: 32 });
      // The next point, following the pointer.
      session.extend([still]);
      session.snap = to;
      const next = shown(session);
      session.begin(still);
      session.end(still);
      expect(shown(session)).toEqual(next);
      // A smooth point dragged out, its handle's end where the pointer is.
      session.snap = from;
      session.begin({ x: 48, y: 120 });
      session.extend([{ x: 60, y: 100 }, still]);
      session.snap = to;
      const dragged = structuredClone(session.pathMarks?.nodes);
      session.end(still);
      expect(session.pathMarks?.nodes).toEqual(dragged);
    });
  }

  it("leaves a freehand stroke as drawn, as its end goes to the grid only as it is let go", () => {
    const session = sessionOf(emptyDocument);
    session.begin({ x: 16, y: 16 });
    session.extend([{ x: 40, y: 50 }, still]);
    const before = shown(session);
    session.snap = true;
    expect(shown(session)).toEqual(before);
    session.snap = false;
    expect(shown(session)).toEqual(before);
  });
});

describe("DrawingSession's cuts", () => {
  it("leaves every end round until Flat ends is turned on", () => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.begin({ x: 0, y: 16 }, true);
    session.extend([{ x: 1, y: 80 }]);
    expect(drawn(session)).not.toHaveProperty("cut");
    session.end({ x: 0, y: 144 });
    expect(session.document.strokes[0]).not.toHaveProperty("cut");
  });

  it("takes Flat ends as it was when the stroke began", () => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.flatEnds = true;
    session.begin({ x: 0, y: 16 }, true);
    session.flatEnds = false;
    session.end({ x: 0, y: 144 });
    expect(session.document.strokes[0]?.cut).toEqual({
      start: "up",
      end: "down",
    });
    session.begin({ x: 0, y: 16 }, true);
    session.flatEnds = true;
    session.end({ x: 0, y: 144 });
    expect(session.document.strokes[1]).not.toHaveProperty("cut");
  });

  it("cuts a steep leg across its row, whatever the jump to the grid point it ends on", () => {
    // The owner's §3: a leg down to the baseline, released left of a grid
    // point, so that the stroke jumps sideways to it at the end.
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.flatEnds = true;
    session.begin({ x: 0, y: 16 }, true);
    session.extend([
      { x: 2, y: 60 },
      { x: 4, y: 100 },
      { x: 6, y: 140 },
    ]);
    session.end({ x: 7, y: 142 });
    const [stroke] = session.document.strokes;
    expect(stroke?.points.slice(-2)).toEqual([0, 144 * 16]);
    expect(stroke?.cut?.end).toBe("down");
    // From the same path, the grid point to its right, and a hook there the
    // hand made, which a brush's width alone would take for the way it ran.
    session.begin({ x: 0, y: 16 }, true);
    session.extend([
      { x: 2, y: 60 },
      { x: 4, y: 100 },
      { x: 6, y: 138 },
      { x: 12, y: 140 },
    ]);
    session.end({ x: 15, y: 143 });
    const hooked = session.document.strokes[1];
    expect(hooked?.points.slice(-2)).toEqual([16 * 16, 144 * 16]);
    expect(hooked?.cut?.end).toBe("down");
  });

  it("cuts the ends Snap put on the grid, and not ones drawn with it off", () => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.flatEnds = true;
    session.begin({ x: 0, y: 16 }, true);
    session.extend([{ x: 1, y: 80 }]);
    // While it is drawn, only its start is on the grid.
    expect(drawn(session)?.cut).toEqual({ start: "up" });
    session.end({ x: 0, y: 144 });
    expect(session.document.strokes[0]?.cut).toEqual({
      start: "up",
      end: "down",
    });
    session.snap = false;
    session.begin({ x: 0, y: 16 }, true);
    session.extend([{ x: 1, y: 80 }]);
    session.end({ x: 0, y: 144 });
    expect(session.document.strokes[1]).not.toHaveProperty("cut");
  });

  it("leaves a freehand end round, as Snap did not put it on a grid line", () => {
    const session = sessionOf(emptyDocument);
    session.flatEnds = true;
    // On a grid point both, as it happens, but not put there by Snap.
    session.begin({ x: 0, y: 16 });
    session.extend([{ x: 1, y: 80 }]);
    expect(drawn(session)).not.toHaveProperty("cut");
    session.end({ x: 0, y: 144 });
    expect(session.document.strokes[0]).not.toHaveProperty("cut");
    // Snap at the press alone cuts the start, and at the release the end.
    session.snap = true;
    session.begin({ x: 3, y: 18 });
    session.snap = false;
    session.extend([{ x: 1, y: 80 }]);
    session.end({ x: 3, y: 141 });
    session.begin({ x: 3, y: 18 });
    session.extend([{ x: 1, y: 80 }]);
    session.snap = true;
    session.end({ x: 3, y: 141 });
    expect(session.document.strokes[1]?.cut).toEqual({ start: "up" });
    expect(session.document.strokes[2]?.cut).toEqual({ end: "down" });
  });

  it("leaves a line along a row uncut, straight or freehand", () => {
    // The owner's simplest case in #150: along the baseline, left to right.
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.flatEnds = true;
    session.begin({ x: 34, y: 142 });
    session.extend([{ x: 80, y: 144 }]);
    session.end({ x: 126, y: 143 });
    session.begin({ x: 34, y: 142 }, true);
    session.extend([{ x: 126, y: 143 }], true);
    session.end({ x: 126, y: 143 });
    const [plain, shifted] = session.document.strokes;
    expect(plain).not.toHaveProperty("cut");
    expect(shifted).not.toHaveProperty("cut");
    expect(shifted?.points.slice(0, 2)).toEqual([32 * 16, 144 * 16]);
    expect(shifted?.points.slice(-2)).toEqual([128 * 16, 144 * 16]);
  });

  it("cuts a leg's steep end and leaves its foot, flaring along the row, round", () => {
    // As an A's foot: down to the row, then a stretch along it.
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.flatEnds = true;
    session.begin({ x: 0, y: 16 }, true);
    session.extend([{ x: 0, y: 144 }], true);
    session.extend([{ x: 48, y: 145 }]);
    session.end({ x: 64, y: 144 });
    expect(session.document.strokes[0]?.cut).toEqual({ start: "up" });
  });

  it("leaves a stroke that ends on the grid point it started on uncut", () => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.flatEnds = true;
    session.begin({ x: 64, y: 64 }, true);
    session.extend([{ x: 64, y: 74 }]);
    session.end({ x: 64, y: 64 });
    expect(session.document.strokes[0]).not.toHaveProperty("cut");
    // From the independent review of #137: a short mark that snaps back to
    // its start would have been cut away whole, from both sides of the row.
    session.begin({ x: 71, y: 71 }, true);
    session.extend([{ x: 71, y: 66 }]);
    session.end({ x: 71, y: 66 });
    const mark = session.document.strokes[1];
    expect(mark?.points.slice(0, 2)).toEqual(mark?.points.slice(-2));
    expect(mark).not.toHaveProperty("cut");
  });

  it("judges a stroke's start by the pointer, whatever the jump to its grid point", () => {
    // From the independent review of #137: pressed 7.8 pixels right of and
    // below a grid point, up and to the right at 50°, which is steep, though
    // from the grid point it runs flatter than 45°.
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.flatEnds = true;
    const press = { x: 71.8, y: 71.8 };
    session.begin(press, true);
    const steps = Array.from({ length: 30 }, (_, step) => ({
      x: press.x + (step + 1) * 2 * Math.cos((50 * Math.PI) / 180),
      y: press.y - (step + 1) * 2 * Math.sin((50 * Math.PI) / 180),
    }));
    session.extend(steps);
    // While drawn, as when saved.
    expect(drawn(session)?.cut?.start).toBe("down");
    session.end(steps.at(-1));
    expect(session.document.strokes[0]?.cut?.start).toBe("down");
  });

  it("judges the start by the pointer when the stroke ends straight", () => {
    // From the follow-up review of #137: freehand at 50° for 40 pixels from a
    // press off the grid point, then straight with Shift to 60.
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.flatEnds = true;
    const press = { x: 71.8, y: 71.8 };
    const along = (distance: number): InputPoint => ({
      x: press.x + distance * Math.cos((50 * Math.PI) / 180),
      y: press.y - distance * Math.sin((50 * Math.PI) / 180),
    });
    session.begin(press, true);
    session.extend(
      Array.from({ length: 20 }, (_, step) => along(step * 2 + 2)),
    );
    session.extend([along(50), along(60)], true);
    // The straight part is a stroke of its own, and the start is the first's.
    expect(session.activeStrokes).toHaveLength(2);
    expect(session.activeStrokes[0]?.cut?.start).toBe("down");
    session.end(along(60));
    expect(session.document.strokes).toHaveLength(2);
    expect(session.document.strokes[0]?.cut?.start).toBe("down");
  });

  it("judges a short stroke's end by the pointer, not by the jump from the grid point", () => {
    // From the follow-up review of #137: pressed off a grid point, which the
    // stroke jumps from, and 20 pixels up and to the right at 35°, shorter
    // than the M brush's reach.
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.flatEnds = true;
    const press = { x: 56.1, y: 56.1 };
    const along = (distance: number): InputPoint => ({
      x: press.x + distance * Math.cos((35 * Math.PI) / 180),
      y: press.y - distance * Math.sin((35 * Math.PI) / 180),
    });
    session.begin(press, true);
    session.extend(
      Array.from({ length: 10 }, (_, step) => along(step * 2 + 2)),
    );
    session.end(along(20));
    // From grid point to grid point it runs at 45°, which would be cut.
    const [stroke] = session.document.strokes;
    expect(stroke?.points.slice(0, 2)).toEqual([64 * 16, 64 * 16]);
    expect(stroke?.points.slice(-2)).toEqual([80 * 16, 48 * 16]);
    expect(stroke).not.toHaveProperty("cut");
  });

  it("goes by its points for a tap released elsewhere, with no move between", () => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.flatEnds = true;
    // The pointer went more across than down, and the grid points straight
    // down, which is what there is to go by.
    session.begin({ x: 71.8, y: 71.8 }, true);
    session.end({ x: 64, y: 79 });
    expect(session.document.strokes[0]?.cut).toEqual({
      start: "up",
      end: "down",
    });
  });

  it("judges both ends of a line straight from its first move by its ink", () => {
    // From the third review of #137: the pointer runs at 35°, but the line,
    // from the grid point the press snapped to, at 56°.
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.flatEnds = true;
    session.begin({ x: 41.9, y: 72.1 }, true);
    session.extend([{ x: 87.9, y: 39.9 }], true);
    expect(drawn(session)?.cut?.start).toBe("down");
    session.end({ x: 87.9, y: 39.9 });
    expect(session.document.strokes[0]?.cut).toEqual({
      start: "down",
      end: "up",
    });
  });

  it("measures a stroke that is straight from its start along its segment", () => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.flatEnds = true;
    session.begin({ x: 71, y: 71 }, true);
    session.extend([{ x: 128, y: 144 }], true);
    expect(drawn(session)?.cut?.start).toBe("up");
    session.end({ x: 128, y: 144 });
    expect(session.document.strokes[0]?.cut).toEqual({
      start: "up",
      end: "down",
    });
  });

  it("cuts only the end of a stroke the grid came on for", () => {
    const session = sessionOf(emptyDocument);
    session.flatEnds = true;
    session.begin({ x: 3, y: 16 }, true);
    session.extend([{ x: 4, y: 60 }]);
    session.snap = true;
    session.end({ x: 3, y: 64 });
    expect(session.document.strokes[0]?.cut).toEqual({ end: "down" });
  });

  it("keeps an eraser stroke started with Flat ends and Snap on 1.0.1's smooth stroke, as the pen's", () => {
    // Its kind is the one its press chose: shown and saved as the pen's
    // stroke through the same drag, which 1.0.1's eraser's was, cuts and a
    // tap's dot included, whatever Snap does later. The first review's
    // drag on #381 among them: pressed on the grid, then freehand
    // back across the row it started on.
    const drags: {
      begin: InputPoint;
      shift: boolean;
      way: readonly InputPoint[];
      off?: boolean;
      release?: InputPoint;
    }[] = [
      {
        begin: { x: 80, y: 80 },
        shift: true,
        way: [
          { x: 80, y: 160 },
          { x: 160, y: 160 },
          { x: 160, y: 60 },
        ],
        release: { x: 160, y: 60 },
      },
      {
        begin: { x: 0, y: 16 },
        shift: true,
        way: [],
        release: { x: 0, y: 144 },
      },
      { begin: { x: 7, y: 9 }, shift: true, way: [] },
      {
        begin: { x: 3, y: 16 },
        shift: true,
        way: [{ x: 4, y: 60 }],
        off: true,
        release: { x: 3, y: 64 },
      },
    ];
    for (const [index, drag] of drags.entries()) {
      const run = (tool: "pen" | "eraser") => {
        const session = sessionOf(emptyDocument);
        session.tool = tool;
        session.width = 12;
        session.snap = true;
        session.flatEnds = true;
        session.begin(drag.begin, drag.shift);
        const shown = [session.activeStrokes];
        for (const point of drag.way) {
          session.extend([point]);
          shown.push(session.activeStrokes);
        }
        if (drag.off === true) session.snap = false;
        session.end(drag.release);
        return { shown, saved: session.document.strokes };
      };
      const asEraser = (strokes: readonly Stroke[]) =>
        strokes.map((stroke) => ({ ...stroke, tool: "eraser" }));
      const pen = run("pen");
      const eraser = run("eraser");
      const name = `drag ${String(index)}`;
      expect(eraser.saved, name).toEqual(asEraser(pen.saved));
      expect(eraser.shown, name).toEqual(pen.shown.map(asEraser));
      expect(
        eraser.saved.every((stroke) => stroke.kind === undefined),
        name,
      ).toBe(true);
    }
  });

  it("keeps an eraser stroke started otherwise a fill, never cut, whatever Snap and Flat ends do later", () => {
    // Flat ends on and Snap off at the press, then Shift to near the row at
    // 64 pixels, and Snap on, which puts the end on its grid point:
    // still the area swept, its end round.
    const session = sessionOf(emptyDocument);
    session.flatEnds = true;
    session.tool = "eraser";
    session.width = 24;
    session.begin({ x: 3, y: 16 });
    session.extend([{ x: 4, y: 40 }]);
    session.extend([{ x: 3, y: 64 }], true);
    session.snap = true;
    const shown = session.activeStrokes;
    session.end({ x: 3, y: 64 });
    const [stroke] = session.document.strokes;
    expect(stroke?.kind).toBe("fill");
    expect(session.document.strokes).toEqual(shown);
    // It ends on the grid point on the row at 64 pixels, and reaches 12
    // pixels below it there.
    expect(stroke?.points.slice(-2)).toEqual([0, 1024]);
    expect(covers(stroke?.points ?? [], 0, 1024 + 180)).toBe(true);
  });

  it("saves an eraser's stroke as the area its brush swept, as it was shown", () => {
    const session = sessionOf(emptyDocument);
    session.tool = "eraser";
    session.width = 24;
    session.begin({ x: 10, y: 50 });
    // A tap so far is the brush's circle, marked at its centre.
    const [dot] = session.activeStrokes;
    expect(dot?.kind).toBe("fill");
    expect(dot?.points.slice(0, 2)).toEqual([160, 800]);
    expect(covers(dot?.points ?? [], 160, 800 + 188)).toBe(true);
    expect(covers(dot?.points ?? [], 160, 800 + 196)).toBe(false);
    session.extend([
      { x: 20, y: 52 },
      { x: 30, y: 60 },
      { x: 35, y: 80 },
    ]);
    const shown = session.activeStrokes;
    expect(shown).toHaveLength(1);
    expect(shown[0]?.kind).toBe("fill");
    // To the stroke's last point, for the grid's guess.
    expect(shown[0]?.points.slice(-2)).toEqual([560, 1280]);
    session.end({ x: 35, y: 80 });
    expect(session.document.strokes).toEqual(shown);
    // One step to undo, as any stroke.
    session.undo();
    expect(session.document.strokes).toEqual([]);
    session.redo();
    expect(session.document.strokes).toEqual(shown);
  });

  it("keeps a pen's stroke smooth, and an eraser's ellipse a line", () => {
    const session = sessionOf(emptyDocument);
    session.begin({ x: 10, y: 50 });
    session.extend([{ x: 30, y: 60 }]);
    session.end();
    expect(session.document.strokes[0]).not.toHaveProperty("kind");
    session.tool = "eraser";
    session.shape = "ellipse";
    session.begin({ x: 10, y: 50 });
    session.extend([{ x: 40, y: 90 }]);
    session.end();
    expect(session.document.strokes[1]).toMatchObject({
      tool: "eraser",
      size: 192,
      kind: "polygon",
    });
  });

  it("draws an eraser's straight line with Shift as the area along it", () => {
    const session = sessionOf(emptyDocument);
    session.tool = "eraser";
    session.begin({ x: 10, y: 50 });
    session.extend([{ x: 60, y: 51 }], true);
    session.extend([{ x: 80, y: 50 }], true);
    session.end({ x: 80, y: 50 });
    const [stroke] = session.document.strokes;
    expect(stroke?.kind).toBe("fill");
    expect(stroke?.points.slice(-2)).toEqual([1280, 800]);
    const ys = (stroke?.points ?? []).filter((_, at) => at % 2 === 1);
    // A straight line 12 pixels wide, along y = 50, and nothing more.
    expect(Math.min(...ys)).toBe(800 - 96);
    expect(Math.max(...ys)).toBe(800 + 96);
  });

  // This checks the areas, not how fast: its strokes took 0.4 seconds alone
  // and past 6.2 under load, Vitest's default being five (#362).
  it("saves an eraser's area in whole units, however it is drawn", () => {
    // Seeded strokes of every brush, on the grid and off, freehand and
    // straight, cut and not, as the long drawing's end-to-end run draws them.
    let state = 115;
    const random = (): number => {
      state = (state * 16807) % 2147483647;
      return state / 2147483647;
    };
    const between = (from: number, to: number): number =>
      from + (to - from) * random();
    for (let trial = 0; trial < 400; trial++) {
      const session = sessionOf(emptyDocument);
      session.tool = "eraser";
      session.width =
        brushWidths[Math.floor(between(0, brushWidths.length))] ?? 12;
      session.flatEnds = random() < 0.5;
      session.snap = random() < 0.5;
      const straight = random() < 0.2;
      let at = { x: between(0, 500), y: between(-30, 222) };
      session.begin(at, session.snap);
      const moves = Math.floor(between(0, 25));
      for (let move = 0; move < moves; move++) {
        at = { x: at.x + between(-16, 24), y: at.y + between(-12, 12) };
        session.extend([at], straight);
        for (const stroke of session.activeStrokes) {
          expect(stroke.points.every(Number.isInteger)).toBe(true);
        }
      }
      session.end(at);
      for (const stroke of session.document.strokes) {
        expect(stroke.points.every(Number.isInteger)).toBe(true);
      }
    }
  }, 30_000);

  it("guesses the grid of a drawing 1.0.0 saved as 1.0.1 does", () => {
    // The fifth review of #381: a pen tap put on the grid at (16, 16),
    // and an eraser ellipse filled from (21, 16) to (53, 48), which 1.0.0
    // saved as its fill alone, a closed area. 1.0.1 guesses 5 pixels from
    // the two ends of that area, which start and end on a row.
    const document = {
      strokes: [
        { tool: "pen" as const, size: 192, points: [256, 256] },
        {
          tool: "eraser" as const,
          kind: "fill" as const,
          points: [
            336, 512, 336, 497, 338, 481, 340, 466, 343, 451, 348, 436, 353,
            421, 359, 407, 365, 393, 373, 380, 381, 367, 390, 354, 400, 342,
            411, 331, 422, 320, 434, 310, 447, 301, 460, 293, 473, 285, 487,
            279, 501, 273, 516, 268, 531, 263, 546, 260, 561, 258, 577, 256,
            592, 256, 607, 256, 623, 258, 638, 260, 653, 263, 668, 268, 683,
            273, 697, 279, 711, 285, 724, 293, 737, 301, 750, 310, 762, 320,
            773, 331, 784, 342, 794, 354, 803, 367, 811, 380, 819, 393, 825,
            407, 831, 421, 836, 436, 841, 451, 844, 466, 846, 481, 848, 497,
            848, 512, 848, 527, 846, 543, 844, 558, 841, 573, 836, 588, 831,
            603, 825, 617, 819, 631, 811, 644, 803, 657, 794, 670, 784, 682,
            773, 693, 762, 704, 750, 714, 737, 723, 724, 731, 711, 739, 697,
            745, 683, 751, 668, 756, 653, 761, 638, 764, 623, 766, 607, 768,
            592, 768, 577, 768, 561, 766, 546, 764, 531, 761, 516, 756, 501,
            751, 487, 745, 473, 739, 460, 731, 447, 723, 434, 714, 422, 704,
            411, 693, 400, 682, 390, 670, 381, 657, 373, 644, 365, 631, 359,
            617, 353, 603, 348, 588, 343, 573, 340, 558, 338, 543, 336, 527,
            336, 512,
          ],
        },
      ],
    };
    expect(gridOriginOf(document)).toBe(5);
  });

  it("guesses the grid from an eraser's area by its end, twice", () => {
    // The first review's case on #381: a pen dot Snap put on the grid, and
    // an eraser drawn freehand that happens to end on a row, 5 pixels into a
    // column. Its area starts and ends there, as a stroke started and ended
    // there would, and marks it twice, so the end wins where 1.0.1's smooth
    // stroke, whose start was off the rows, tied with the dot at 0.
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.begin({ x: 16, y: 16 });
    session.end({ x: 16, y: 16 });
    session.snap = false;
    session.tool = "eraser";
    session.begin({ x: 20, y: 20 });
    session.extend([{ x: 21, y: 32 }]);
    session.end({ x: 21, y: 32 });
    const [, eraser] = session.document.strokes;
    expect(eraser?.kind).toBe("fill");
    expect(gridOriginOf(session.document)).toBe(5);
  });

  it("ends the pen's strokes, ellipses, and rectangles by Next as letting go there would, whatever Shift does with the pointer still", () => {
    // The fourth review of #381: with Snap on throughout, a drag ended by
    // Mod+Shift+Enter, whose Shift the editor hears, saves what letting go
    // where the pointer last was saves: a shape just what it showed, and
    // a stroke with its end on the grid point nearest there.
    const last = { x: 32 + 117, y: 176 - 107 };
    for (const shape of ["free", "ellipse", "rectangle"] as const) {
      const drag = (): DrawingSession => {
        const session = sessionOf(emptyDocument);
        session.shape = shape;
        session.snap = true;
        session.flatEnds = true;
        session.begin({ x: 32, y: 176 });
        for (let step = 1; step <= 20; step++) {
          session.extend([
            { x: 32 + (117 * step) / 20, y: 176 - (107 * step) / 20 },
          ]);
        }
        return session;
      };
      const next = drag();
      const shown = next.activeStrokes;
      next.holdShift(true);
      next.end();
      const released = drag();
      released.end(last);
      expect(next.document.strokes, shape).toEqual(released.document.strokes);
      if (shape !== "free") expect(next.document.strokes).toEqual(shown);
      else {
        expect(next.document.strokes[0]?.points.slice(-2)).toEqual([
          144 * 16,
          64 * 16,
        ]);
      }
    }
  });

  it("saves just the area it shows, however its drag ends, and whatever Shift does with the pointer still", () => {
    // Width 24 with Snap on and Flat ends off: freehand down and across, then
    // with Shift to near the grid point (144, 64), which it goes to. The
    // release where the pointer is, with Shift held or let go, Next, and a
    // lost capture all save what was shown.
    const drag = (known: boolean) => {
      const session = sessionOf(emptyDocument);
      session.tool = "eraser";
      session.width = 24;
      session.snap = true;
      session.begin({ x: 32, y: 32 });
      session.extend([{ x: 32, y: 144 }]);
      session.extend([{ x: 144, y: 144 }]);
      session.extend([{ x: 149, y: 69 }], true);
      session.holdShift(known);
      return { session, shown: session.activeStrokes };
    };
    const last = { x: 149, y: 69 };
    const ends = {
      release: (session: DrawingSession) => {
        session.end(last);
      },
      "Next, or a lost capture": (session: DrawingSession) => {
        session.end();
      },
    };
    for (const known of [true, false]) {
      for (const [name, end] of Object.entries(ends)) {
        const label = `${name}, Shift known ${known ? "down" : "up"}`;
        const { session, shown } = drag(known);
        expect(
          shown.map((stroke) => stroke.kind),
          label,
        ).toEqual(["fill"]);
        expect(shown[0]?.points.slice(-2), label).toEqual([144 * 16, 64 * 16]);
        end(session);
        expect(session.document.strokes, label).toEqual(shown);
      }
    }
    // A freehand move to a point off the grid shows and saves its end on
    // the grid point nearest it, as Snap puts it there.
    const session = sessionOf(emptyDocument);
    session.tool = "eraser";
    session.snap = true;
    session.begin({ x: 32, y: 32 });
    session.extend([{ x: 69, y: 75 }]);
    const shown = session.activeStrokes;
    session.end({ x: 69, y: 75 });
    expect(session.document.strokes).toEqual(shown);
    expect(shown[0]?.points.slice(-2)).toEqual([64 * 16, 80 * 16]);
  });

  it("takes a release where the pointer moved as its last move", () => {
    // Moved by whole pixels, and by a fiftieth of one that the grid puts on
    // another column though the file would round both to one unit, as in
    // the sixth review of #381: with Shift, from (39.99, 64) to (40.01, 64).
    const cases: {
      way: readonly { at: InputPoint; shift: boolean }[];
      release: InputPoint;
      end?: readonly number[];
    }[] = [
      {
        way: [{ at: { x: 60, y: 40 }, shift: false }],
        release: { x: 75, y: 50 },
      },
      {
        way: [{ at: { x: 39.99, y: 64 }, shift: true }],
        release: { x: 40.01, y: 64 },
        end: [48 * 16, 64 * 16],
      },
    ];
    for (const [index, { way, release, end }] of cases.entries()) {
      const drawn = (session: DrawingSession) => {
        session.tool = "eraser";
        session.snap = true;
        session.begin({ x: 16, y: 16 });
        for (const { at, shift } of way) session.extend([at], shift);
      };
      const last = way.at(-1)?.shift ?? false;
      const moved = sessionOf(emptyDocument);
      drawn(moved);
      moved.extend([release], last);
      const shown = moved.activeStrokes;
      const released = sessionOf(emptyDocument);
      drawn(released);
      // The move a release makes keeps Shift as last known.
      released.end(release);
      const name = `case ${String(index)}`;
      expect(released.document.strokes, name).toEqual(shown);
      if (end !== undefined) {
        expect(shown[0]?.points.slice(-2), name).toEqual(end);
      }
    }
  });

  it("keeps a tap the brush's circle where the press put it, until the pointer moves", () => {
    // The sixth review of #381: the S eraser with Flat ends off, pressed at
    // (39, 39) and let go there. Snap turned on or off, or Shift pressed,
    // with the pointer still leaves the circle where the press put it: on
    // (32, 32) if Snap was on then, and else where it was pressed.
    const tap = (
      snap: boolean,
      change: (session: DrawingSession) => void,
      way: readonly InputPoint[] = [],
      wayShift = false,
    ) => {
      const session = sessionOf(emptyDocument);
      session.tool = "eraser";
      session.width = 6;
      session.snap = snap;
      session.begin({ x: 39, y: 39 });
      for (const at of way) session.extend([at], wayShift);
      change(session);
      const shown = session.activeStrokes;
      session.end({ x: 39, y: 39 });
      expect(session.document.strokes).toEqual(shown);
      return shown;
    };
    const circle = (x: number, y: number) => [
      sweptStroke("eraser", 96, [x * 16, y * 16]),
    ];
    const snapOn = (session: DrawingSession): void => {
      session.snap = true;
    };
    const snapOff = (session: DrawingSession): void => {
      session.snap = false;
    };
    const shiftDown = (session: DrawingSession): void => {
      session.holdShift(true);
    };
    expect(tap(true, shiftDown)).toEqual(circle(32, 32));
    expect(tap(true, snapOff)).toEqual(circle(32, 32));
    expect(tap(false, snapOn)).toEqual(circle(39, 39));
    // The final check of #381: a report at the press's own place, as a
    // browser can send with no move, is still no move, with Shift up or held.
    expect(tap(false, snapOn, [{ x: 39, y: 39 }])).toEqual(circle(39, 39));
    expect(tap(true, snapOff, [{ x: 39, y: 39 }], true)).toEqual(
      circle(32, 32),
    );
    // Moved away and back, the pointer has left the press: Snap then puts
    // the end on the grid point, and the area runs there.
    const back = tap(false, snapOn, [
      { x: 45, y: 45 },
      { x: 39, y: 39 },
    ]);
    expect(back[0]?.points.slice(-2)).toEqual([32 * 16, 32 * 16]);
    expect(covers(back[0]?.points ?? [], 35 * 16, 35 * 16)).toBe(true);
  });

  it("saves the eraser's stroke it showed last, across seeded drags", () => {
    // Freehand and with Shift by turns, with Snap on and off, with Flat ends
    // and without, often coming back near where they started, with Shift
    // pressed or let go and Snap turned on or off while the pointer is
    // still, ended by a release where the pointer was last, with Shift as it
    // is or let go just before, or by Next. A fill, started without Flat
    // ends and Snap both on, always saves the stroke it showed last; one
    // started with both on is the pen's stroke through the same drag, shown
    // and saved, as 1.0.1's eraser's was.
    let state = 341;
    const random = (): number => {
      state = (state * 16807) % 2147483647;
      return state / 2147483647;
    };
    const between = (from: number, to: number): number =>
      from + (to - from) * random();
    const seen = {
      fills: 0,
      smooth: 0,
      stillShift: 0,
      stillGrid: 0,
    };
    type Step =
      | { kind: "move"; at: InputPoint; shift: boolean }
      | { kind: "key"; down: boolean }
      | { kind: "grid" }
      | { kind: "end"; at?: InputPoint };
    for (let trial = 0; trial < 600; trial++) {
      const size =
        brushWidths[Math.floor(between(0, brushWidths.length))] ?? 12;
      const flat = random() < 0.6;
      const snap = random() < 0.6;
      let shift = random() < 0.4;
      const pressShift = shift;
      const start = { x: between(0, 200), y: between(0, 120) };
      let at = start;
      const steps: Step[] = [];
      /** Shift pressed or let go, or Snap switched, with the pointer still. */
      const still = (): void => {
        if (random() < 0.2) {
          shift = !shift;
          steps.push({ kind: "key", down: shift });
          seen.stillShift++;
        }
        if (random() < 0.1) {
          steps.push({ kind: "grid" });
          seen.stillGrid++;
        }
      };
      const moves = Math.floor(between(0, 30));
      for (let move = 0; move < moves; move++) {
        still();
        if (random() < 0.15) shift = !shift;
        at =
          random() < 0.1
            ? { x: start.x + between(-8, 8), y: start.y + between(-8, 8) }
            : { x: at.x + between(-24, 24), y: at.y + between(-24, 24) };
        steps.push({ kind: "move", at, shift });
      }
      still();
      const how = random();
      if (how < 0.4) steps.push({ kind: "end", at });
      else if (how < 0.7) {
        // Shift let go just before the button, as the key comes up first.
        steps.push({ kind: "key", down: false });
        steps.push({ kind: "end", at });
      } else steps.push({ kind: "end" });
      const run = (tool: "pen" | "eraser") => {
        const session = sessionOf(emptyDocument);
        session.tool = tool;
        session.width = size;
        session.flatEnds = flat;
        session.snap = snap;
        session.begin(start, pressShift);
        let shown = session.activeStrokes;
        for (const step of steps) {
          if (step.kind === "move") session.extend([step.at], step.shift);
          else if (step.kind === "key") session.holdShift(step.down);
          else if (step.kind === "grid") session.snap = !session.snap;
          else if (step.at === undefined) session.end();
          else session.end(step.at);
          if (step.kind !== "end") shown = session.activeStrokes;
        }
        return { shown, saved: session.document.strokes };
      };
      const label = `trial ${String(trial)}`;
      const eraser = run("eraser");
      if (flat && snap) {
        seen.smooth++;
        const pen = run("pen");
        const asEraser = (strokes: readonly Stroke[]) =>
          strokes.map((stroke) => ({ ...stroke, tool: "eraser" }));
        expect(eraser.saved, label).toEqual(asEraser(pen.saved));
        expect(eraser.shown, label).toEqual(asEraser(pen.shown));
      } else {
        seen.fills++;
        expect(
          eraser.saved.map((stroke) => stroke.kind),
          label,
        ).toEqual(["fill"]);
        expect(eraser.saved, label).toEqual(eraser.shown);
      }
    }
    // The drags cover both kinds, and changes made with the pointer still.
    expect(seen.fills).toBeGreaterThan(300);
    expect(seen.smooth).toBeGreaterThan(150);
    expect(seen.stillShift).toBeGreaterThan(500);
    expect(seen.stillGrid).toBeGreaterThan(250);
    // About a second alone, and several under a full run on a busy machine.
  }, 30_000);

  describe("shows what letting go or Next saves, as what it depends on changes with the pointer still", () => {
    /**
     * An eraser 24 wide, with Snap on unless `grid` says not, and Flat ends
     * off, drawn freehand from (32, 176) across to (144, 176), then with
     * Shift, or without as `shift` says, up to `last`, near the grid point
     * (144, 64).
     */
    const drawn = (
      last: InputPoint,
      shift: boolean,
      grid = true,
    ): DrawingSession => {
      const session = sessionOf(emptyDocument);
      session.tool = "eraser";
      session.width = 24;
      session.snap = grid;
      session.begin({ x: 32, y: 176 });
      session.extend([{ x: 144, y: 176 }]);
      session.extend([last], shift);
      return session;
    };
    /**
     * The strokes shown once `change` is made to a drag as `drawn` makes it,
     * after checking that letting go where the pointer is, and Next, each
     * save just them, a fill.
     */
    const shownAfter = (
      make: () => DrawingSession,
      change: (session: DrawingSession) => void,
      last: InputPoint,
    ): readonly Stroke[] => {
      const ends = {
        release: (session: DrawingSession) => {
          session.end(last);
        },
        next: (session: DrawingSession) => {
          session.end();
        },
      };
      let shown: readonly Stroke[] = [];
      for (const [name, end] of Object.entries(ends)) {
        const session = make();
        change(session);
        shown = session.activeStrokes;
        end(session);
        expect(session.document.strokes, name).toEqual(shown);
      }
      expect(shown.map((stroke) => stroke.kind)).toEqual(["fill"]);
      return shown;
    };
    /** The stroke's last point, in document pixels. */
    const endOf = (shown: readonly Stroke[]): number[] =>
      (shown[0]?.points.slice(-2) ?? []).map((value) => value / 16);
    /** Whether the stroke's area reaches above the row at y = 64. */
    const round = (shown: readonly Stroke[]): boolean =>
      covers(shown[0]?.points ?? [], 144 * 16, 60 * 16);

    it("Shift pressed", () => {
      // Snap puts the end on the grid point, round, and Shift changes
      // nothing until the pointer moves.
      const last = { x: 149, y: 69 };
      const before = drawn(last, false).activeStrokes;
      expect(endOf(before)).toEqual([144, 64]);
      const shown = shownAfter(
        () => drawn(last, false),
        (session) => {
          session.holdShift(true);
        },
        last,
      );
      expect(shown).toEqual(before);
      expect(round(shown)).toBe(true);
    });

    it("Shift let go", () => {
      const last = { x: 149, y: 69 };
      const before = drawn(last, true).activeStrokes;
      const shown = shownAfter(
        () => drawn(last, true),
        (session) => {
          session.holdShift(false);
        },
        last,
      );
      expect(shown).toEqual(before);
      expect(endOf(shown)).toEqual([144, 64]);
    });

    it("Snap turned on", () => {
      // Shift drew the last move with Snap off, and the end goes to the grid
      // once it is on.
      const last = { x: 149, y: 69 };
      expect(endOf(drawn(last, true, false).activeStrokes)).toEqual([149, 69]);
      const shown = shownAfter(
        () => drawn(last, true, false),
        (session) => {
          session.snap = true;
        },
        last,
      );
      expect(endOf(shown)).toEqual([144, 64]);
    });

    it("Snap turned off", () => {
      // The end Snap put on the grid goes back to where the pointer is.
      const last = { x: 149, y: 69 };
      expect(endOf(drawn(last, true).activeStrokes)).toEqual([144, 64]);
      const shown = shownAfter(
        () => drawn(last, true),
        (session) => {
          session.snap = false;
        },
        last,
      );
      expect(endOf(shown)).toEqual([149, 69]);
    });

    it("a grid laid out anew", () => {
      // As when the font is measured again: it waits for the stroke's end.
      const last = { x: 149, y: 69 };
      const before = drawn(last, true).activeStrokes;
      const coarse: Grid = {
        spacing: 48,
        rows: [0, 48, 96, 144, 192],
      };
      const shown = shownAfter(
        () => drawn(last, true),
        (session) => {
          session.grid = coarse;
        },
        last,
      );
      expect(shown).toEqual(before);
    });

    it("Flat ends switched on", () => {
      // A stroke keeps the kind it began as, and its end stays round.
      const last = { x: 144, y: 64 };
      const before = drawn(last, true).activeStrokes;
      const shown = shownAfter(
        () => drawn(last, true),
        (session) => {
          session.flatEnds = true;
        },
        last,
      );
      expect(shown).toEqual(before);
      expect(round(shown)).toBe(true);
    });
  });

  it("moves an eraser's area with the drawing", () => {
    const session = sessionOf(emptyDocument);
    session.tool = "eraser";
    session.begin({ x: 10, y: 50 });
    session.extend([{ x: 30, y: 60 }]);
    session.end();
    const [before] = session.document.strokes;
    session.moveDrawing(0, 2);
    const [after] = session.document.strokes;
    expect(after?.points).toEqual(
      before?.points.map((value, at) => (at % 2 === 1 ? value + 32 : value)),
    );
  });

  it("keeps a stroke's cuts through undo and redo", () => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.flatEnds = true;
    session.begin({ x: 0, y: 16 }, true);
    session.end({ x: 0, y: 144 });
    const [stroke] = session.document.strokes;
    session.undo();
    expect(session.document.strokes).toEqual([]);
    session.redo();
    expect(session.document.strokes).toEqual([stroke]);
    expect(stroke?.cut).toEqual({ start: "up", end: "down" });
  });
});

describe("DrawingSession's ellipses", () => {
  it("draws an ellipse across the box dragged, as one undoable stroke", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "ellipse";
    session.begin({ x: 10, y: 20 });
    session.extend([{ x: 40, y: 30 }]);
    session.extend([{ x: 70, y: 40 }]);
    session.end({ x: 70, y: 40 });
    const [stroke] = session.document.strokes;
    expect(session.document.strokes).toHaveLength(1);
    const xs = (stroke?.points ?? []).filter((_, at) => at % 2 === 0);
    const ys = (stroke?.points ?? []).filter((_, at) => at % 2 === 1);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([160, 1120]);
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([320, 640]);
    // A closed loop, with no ends to cut.
    expect(stroke?.points.slice(0, 2)).toEqual(stroke?.points.slice(-2));
    expect(stroke).not.toHaveProperty("cut");
    session.undo();
    expect(session.document.strokes).toEqual([]);
  });

  it("puts the box's corners on the grid while snapping, a circle's too, and draws a dot for a tap", () => {
    const box = (session: DrawingSession, at: number): number[] => {
      const points = session.document.strokes[at]?.points ?? [];
      const xs = points.filter((_, index) => index % 2 === 0);
      const ys = points.filter((_, index) => index % 2 === 1);
      return [
        Math.min(...xs) / 16,
        Math.min(...ys) / 16,
        Math.max(...xs) / 16,
        Math.max(...ys) / 16,
      ];
    };
    const session = sessionOf(emptyDocument);
    session.shape = "ellipse";
    session.snap = true;
    session.tool = "eraser";
    session.begin({ x: 7, y: 9 });
    session.extend([{ x: 40, y: 70 }]);
    expect(drawn(session)?.points.length).toBeGreaterThan(8);
    // The release puts the corner on its own grid point.
    session.end({ x: 41, y: 75 });
    const [shape] = session.document.strokes;
    expect(shape?.tool).toBe("eraser");
    expect(box(session, 0)).toEqual([0, 16, 48, 80]);
    expect(shape).not.toHaveProperty("cut");
    // With Shift, a circle squared from the corner on the grid. On this
    // plain grid, whose rows are as far apart as its columns, its far corner
    // is on the grid too; on a font's grid it need not be, as below.
    session.begin({ x: 7, y: 9 });
    session.extend([{ x: 70, y: 41 }], true);
    session.end({ x: 70, y: 41 });
    expect(box(session, 1)).toEqual([0, 16, 64, 80]);
    session.begin({ x: 7, y: 9 });
    session.end({ x: 7, y: 9 });
    expect(session.document.strokes[2]?.points).toEqual([0, 256]);
  });

  it("sizes a circle on a font's grid by its box's longer side, though its far corner then misses the columns", () => {
    // Two cells between the cap height and the x-height, 12.5 pixels each,
    // and columns 12.75 apart, from 5 cells across an x-height of 64.
    const grid = fontGrid(
      [
        { name: "cap height", y: 55 },
        { name: "x-height", y: 80 },
      ],
      64,
      5,
    );
    expect(grid.spacing).toBe(12.75);
    expect(grid.rows).toEqual(expect.arrayContaining([55, 67.5, 80]));
    const session = sessionOf(emptyDocument);
    session.grid = grid;
    session.shape = "ellipse";
    session.snap = true;
    session.begin({ x: 0, y: 55 });
    session.extend([{ x: 12, y: 80 }], true);
    session.end({ x: 12, y: 80 });
    const points = session.document.strokes[0]?.points ?? [];
    const xs = points.filter((_, index) => index % 2 === 0);
    const ys = points.filter((_, index) => index % 2 === 1);
    // Snap put the corners on (0, 55) and (12.75, 80); the circle is as
    // wide as that box is tall, 25 pixels, which is no number of columns.
    expect([Math.min(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([
      0,
      55 * 16,
      80 * 16,
    ]);
    expect(Math.max(...xs)).toBe(25 * 16);
    expect((25 / grid.spacing) % 1).not.toBe(0);
  });

  it("puts each of the box's corners on the grid as Snap is when it is placed", () => {
    const box = (session: DrawingSession, at: number): number[] => {
      const points = session.document.strokes[at]?.points ?? [];
      const xs = points.filter((_, index) => index % 2 === 0);
      const ys = points.filter((_, index) => index % 2 === 1);
      return [
        Math.min(...xs) / 16,
        Math.min(...ys) / 16,
        Math.max(...xs) / 16,
        Math.max(...ys) / 16,
      ];
    };
    const session = sessionOf(emptyDocument);
    session.shape = "ellipse";
    // Neither: the grid is a guide alone.
    session.begin({ x: 7, y: 9 });
    session.extend([{ x: 41, y: 71 }], true);
    session.extend([{ x: 41, y: 71 }]);
    session.end({ x: 41, y: 71 });
    expect(box(session, 0)).toEqual([7, 9, 41, 71]);
    // The first, with Snap turned off part way.
    session.snap = true;
    session.begin({ x: 7, y: 9 });
    session.extend([{ x: 30, y: 40 }]);
    session.snap = false;
    session.extend([{ x: 41, y: 71 }]);
    session.end({ x: 41, y: 71 });
    expect(box(session, 1)).toEqual([0, 16, 41, 71]);
    // The second, with Snap turned on part way: the first stays where it is.
    session.begin({ x: 7, y: 9 });
    session.extend([{ x: 30, y: 40 }]);
    session.snap = true;
    session.extend([{ x: 41, y: 71 }]);
    session.end({ x: 41, y: 71 });
    expect(box(session, 2)).toEqual([7, 9, 48, 64]);
  });

  it("makes a circle with Shift as it goes", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "ellipse";
    const circle = (): { across: number; down: number } => {
      const points = drawn(session)?.points ?? [];
      const xs = points.filter((_, at) => at % 2 === 0);
      const ys = points.filter((_, at) => at % 2 === 1);
      return {
        across: Math.max(...xs) - Math.min(...xs),
        down: Math.max(...ys) - Math.min(...ys),
      };
    };
    session.begin({ x: 10, y: 10 });
    session.extend([{ x: 70, y: 30 }], true);
    expect(circle()).toEqual({ across: 960, down: 960 });
    session.extend([{ x: 70, y: 30 }]);
    expect(circle()).toEqual({ across: 960, down: 320 });
    session.extend([{ x: 70, y: 30 }], true);
    // The release keeps it.
    session.end({ x: 70, y: 30 });
    expect(session.document.strokes[0]?.points.length).toBeGreaterThan(8);
    const points = session.document.strokes[0]?.points ?? [];
    const ys = points.filter((_, at) => at % 2 === 1);
    expect(Math.max(...ys) - Math.min(...ys)).toBe(960);
  });

  it("leaves the grid where it was for a drawing opened again, however many columns an ellipse spans", () => {
    for (const [from, to] of [
      [
        { x: 0, y: 32 },
        { x: 48, y: 96 },
      ],
      [
        { x: 48, y: 32 },
        { x: 0, y: 96 },
      ],
    ] as const) {
      const session = sessionOf(emptyDocument);
      session.shape = "ellipse";
      session.snap = true;
      session.begin(from, true);
      session.end(to);
      // Three columns across: its top is between two of them.
      expect(sessionOf(session.document).gridOrigin).toBe(0);
      session.rebase(5);
      expect(sessionOf(session.document).gridOrigin).toBe(5);
      // Copy from puts a copy in another editor, whose grid is elsewhere.
      const copying = sessionOf(emptyDocument);
      copying.replace(session.document);
      expect(copying.gridOrigin).toBe(5);
    }
  });

  it("keeps an ellipse's corner where it was when a save moves the drawing", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "ellipse";
    session.begin({ x: 10, y: 20 });
    session.rebase(-5);
    session.end({ x: 65, y: 40 });
    const xs = (session.document.strokes[0]?.points ?? []).filter(
      (_, at) => at % 2 === 0,
    );
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([80, 1040]);
  });
});

describe("DrawingSession's rectangles", () => {
  /** A session about to draw a rectangle, with the brush at 12. */
  const rectangles = (
    options: {
      readonly tool?: "pen" | "eraser";
      readonly fill?: boolean;
      readonly snap?: boolean;
    } = {},
  ): DrawingSession => {
    const session = sessionOf(emptyDocument);
    session.shape = "rectangle";
    session.tool = options.tool ?? "pen";
    session.fill = options.fill ?? false;
    session.snap = options.snap ?? false;
    return session;
  };

  it("draws a rectangle across the box dragged, filled or not, with the pen or the eraser, as it shows and as one step", () => {
    const points = [160, 320, 1120, 320, 1120, 640, 160, 640, 160, 320];
    for (const tool of ["pen", "eraser"] as const) {
      const line: Stroke = { tool, size: 192, points, kind: "polygon" };
      for (const fill of [false, true]) {
        const session = rectangles({ tool, fill });
        session.begin({ x: 10, y: 20 });
        session.extend([
          { x: 90, y: 90 },
          { x: 70, y: 40 },
        ]);
        const shown = session.activeStrokes;
        session.end({ x: 70, y: 40 });
        expect(session.document.strokes).toEqual(
          fill ? [{ tool, points, kind: "fill" }, line] : [line],
        );
        expect(shown).toEqual(session.document.strokes);
        expect(session.undo()).toBe(true);
        expect(session.document.strokes).toEqual([]);
        expect(session.canUndo).toBe(false);
        // Ended without a release, as a save ends it, it is the same.
        session.begin({ x: 10, y: 20 });
        session.extend([{ x: 70, y: 40 }]);
        session.end();
        expect(session.document.strokes).toEqual(shown);
      }
    }
  });

  it("is the same stroke as a polygon closed through the same corners", () => {
    const session = rectangles();
    session.begin({ x: 10, y: 20 });
    session.end({ x: 70, y: 40 });
    session.shape = "polygon";
    for (const [x, y] of [
      [10, 20],
      [70, 20],
      [70, 40],
      [10, 40],
      [10, 20],
    ] as const) {
      session.begin({ x, y });
      session.end({ x, y });
    }
    const [rectangle, polygon] = session.document.strokes;
    expect(rectangle).toEqual(polygon);
  });

  it("makes a square with Shift as it goes, on the grid from the corner pressed, or off it", () => {
    const session = rectangles();
    session.begin({ x: 10, y: 10 });
    session.extend([{ x: 70, y: 30 }], true);
    expect(drawn(session)?.points.slice(4, 6)).toEqual([1120, 1120]);
    session.extend([{ x: 70, y: 30 }]);
    expect(drawn(session)?.points.slice(4, 6)).toEqual([1120, 480]);
    session.extend([{ x: 70, y: 30 }], true);
    // The release keeps it.
    session.end({ x: 70, y: 30 });
    expect(session.document.strokes[0]?.points.slice(4, 6)).toEqual([
      1120, 1120,
    ]);
    // With Snap, from the grid point nearest the press, as wide as the box
    // between grid points is long: 64 across, where the pointer went 63.
    session.snap = true;
    session.begin({ x: 7, y: 9 });
    session.extend([{ x: 70, y: 41 }], true);
    session.end({ x: 70, y: 41 });
    expect(session.document.strokes[1]?.points.map((at) => at / 16)).toEqual([
      0, 16, 64, 16, 64, 80, 0, 80, 0, 16,
    ]);
  });

  it("puts each corner on the nearest grid point while snapping", () => {
    const session = rectangles({ snap: true, fill: true });
    session.begin({ x: 7, y: 9 });
    session.extend([{ x: 40, y: 70 }]);
    session.end({ x: 41, y: 75 });
    const points = [0, 16, 48, 16, 48, 80, 0, 80, 0, 16].map((at) => at * 16);
    expect(session.document.strokes).toEqual([
      { tool: "pen", points, kind: "fill" },
      { tool: "pen", size: 192, points, kind: "polygon" },
    ]);
  });

  it("draws a line with square ends across a box with no width or no height, and a square for a tap, filled or not", () => {
    for (const fill of [false, true]) {
      const session = rectangles({ fill });
      for (const [x, y] of [
        [10, 60],
        [70, 20],
        [10, 20],
      ] as const) {
        session.begin({ x: 10, y: 20 });
        session.extend([{ x, y }]);
        const shown = session.activeStrokes;
        const count = session.document.strokes.length;
        session.end({ x, y });
        expect(session.document.strokes.slice(count)).toEqual(shown);
      }
      // The line alone: there is nothing inside it to fill.
      const line = { tool: "pen", size: 192, kind: "polygon" };
      expect(session.document.strokes).toEqual([
        { ...line, points: [160, 320, 160, 960] },
        { ...line, points: [160, 320, 1120, 320] },
        { ...line, points: [160, 320] },
      ]);
    }
  });

  it("leaves the grid where it was for a drawing opened again, whichever way it was dragged", () => {
    const [near, far] = [
      { x: 16, y: 32 },
      { x: 64, y: 96 },
    ] as const;
    for (const [from, to] of [
      [near, far],
      [far, near],
    ] as const) {
      for (const shift of [false, true]) {
        const session = rectangles({ snap: true, fill: true });
        session.begin(from, shift);
        session.end(to);
        session.rebase(5);
        expect(sessionOf(session.document).gridOrigin).toBe(5);
      }
    }
  });

  it("keeps its first corner where it was when a save moves the drawing", () => {
    const session = rectangles();
    session.begin({ x: 10, y: 20 });
    session.rebase(-5);
    session.end({ x: 65, y: 40 });
    expect(session.document.strokes[0]?.points.slice(0, 6)).toEqual([
      80, 320, 1040, 320, 1040, 640,
    ]);
  });
});

describe("DrawingSession's fill", () => {
  /** Clicks at each corner of a polygon: a press and a release there. */
  const clicks = (
    session: DrawingSession,
    ...corners: readonly (readonly [number, number])[]
  ): void => {
    for (const [x, y] of corners) {
      session.begin({ x, y });
      session.end({ x, y });
    }
  };

  /** A triangle's corners, and its first again, which closes it. */
  const triangle = [
    [10, 20],
    [40, 20],
    [25, 50],
    [10, 20],
  ] as const;

  it("fills an ellipse, and a polygon closed on its first corner, but no other stroke", () => {
    const session = sessionOf(emptyDocument);
    session.fill = true;
    session.begin({ x: 0, y: 0 });
    session.end({ x: 20, y: 20 });
    expect(session.document.strokes.map(({ kind }) => kind)).toEqual([
      undefined,
    ]);
    session.shape = "ellipse";
    session.begin({ x: 10, y: 20 });
    session.extend([{ x: 70, y: 40 }]);
    expect(session.activeStrokes.map(({ kind }) => kind)).toEqual([
      "fill",
      "polygon",
    ]);
    session.end({ x: 70, y: 40 });
    expect(session.document.strokes.map(({ kind }) => kind)).toEqual([
      undefined,
      "fill",
      "polygon",
    ]);
    // A tap draws a dot, with nothing inside to fill.
    session.begin({ x: 5, y: 5 });
    session.end({ x: 5, y: 5 });
    expect(session.document.strokes).toHaveLength(4);
    expect(session.document.strokes[3]?.kind).toBeUndefined();
    session.shape = "polygon";
    clicks(session, ...triangle.slice(0, 3));
    session.end();
    expect(session.document.strokes).toHaveLength(5);
    expect(session.document.strokes[4]?.kind).toBe("polygon");
    // Nor when it is ended on its last corner.
    clicks(session, ...triangle.slice(0, 3), [25, 50]);
    expect(session.document.strokes).toHaveLength(6);
    expect(session.document.strokes[5]?.points).toHaveLength(6);
    expect(session.document.strokes[5]?.kind).toBe("polygon");
  });

  it("fills a closed polygon as Fill is when it closes, and shows it so", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    clicks(session, ...triangle.slice(0, 3));
    session.extend([{ x: 10, y: 20 }]);
    expect(drawn(session)?.kind).toBe("polygon");
    session.fill = true;
    expect(session.activeStrokes.map(({ kind }) => kind)).toEqual([
      "fill",
      "polygon",
    ]);
    // A side to a new corner is not closed, and shows no fill.
    session.extend([{ x: 60, y: 60 }]);
    expect(drawn(session)?.kind).toBe("polygon");
    clicks(session, [10, 20]);
    const points = [160, 320, 640, 320, 400, 800, 160, 320];
    expect(session.document.strokes).toEqual([
      { tool: "pen", points, kind: "fill" },
      { tool: "pen", size: 192, points, kind: "polygon" },
    ]);
  });

  it("keeps the brush's width round a filled polygon: the polygon unfilled, with its inside, as one step", () => {
    const unfilled = sessionOf(emptyDocument);
    unfilled.shape = "polygon";
    clicks(unfilled, ...triangle);
    const [sides] = unfilled.document.strokes;
    expect(sides).toMatchObject({ size: 192, kind: "polygon" });
    if (sides === undefined) throw new Error("no polygon");

    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    session.fill = true;
    // Hovering the first corner shows what the click there leaves.
    clicks(session, ...triangle.slice(0, 3));
    session.extend([{ x: 11, y: 21 }]);
    const shown = session.activeStrokes;
    clicks(session, [11, 21]);
    expect(session.document.strokes).toEqual([
      { tool: "pen", points: sides.points, kind: "fill" },
      sides,
    ]);
    expect(shown).toEqual(session.document.strokes);
    // One step of Undo, and of Redo.
    expect(session.undo()).toBe(true);
    expect(session.document.strokes).toEqual([]);
    expect(session.canUndo).toBe(false);
    expect(session.redo()).toBe(true);
    expect(session.document.strokes).toHaveLength(2);
  });

  it("closes a filled polygon on the grid where Snap puts a click on its first corner, and shows it so", () => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.shape = "polygon";
    session.fill = true;
    for (const [x, y] of [
      [17, 15],
      [47, 17],
      [33, 63],
    ] as const) {
      session.begin({ x, y }, true);
      session.end({ x, y });
    }
    // Two pixels from the first corner, which Snap puts it on.
    session.extend([{ x: 18, y: 18 }], true);
    const shown = session.activeStrokes;
    session.begin({ x: 18, y: 18 }, true);
    session.end({ x: 18, y: 18 });
    expect(session.placing).toBe(false);
    const points = [256, 256, 768, 256, 512, 1024, 256, 256];
    expect(session.document.strokes).toEqual([
      { tool: "pen", points, kind: "fill" },
      { tool: "pen", size: 192, points, kind: "polygon" },
    ]);
    expect(shown).toEqual(session.document.strokes);
  });

  it("keeps the brush's width round a filled ellipse: the ring of the ellipse unfilled, with its inside, as one step", () => {
    const unfilled = sessionOf(emptyDocument);
    unfilled.shape = "ellipse";
    unfilled.begin({ x: 10, y: 20 });
    unfilled.extend([{ x: 70, y: 40 }]);
    unfilled.end({ x: 70, y: 40 });
    const [ring] = unfilled.document.strokes;
    expect(ring).toMatchObject({ size: 192 });
    if (ring === undefined) throw new Error("no ellipse");

    const session = sessionOf(emptyDocument);
    session.shape = "ellipse";
    session.fill = true;
    session.begin({ x: 10, y: 20 });
    session.extend([
      { x: 40, y: 60 },
      { x: 70, y: 40 },
    ]);
    // While dragging, it shows what letting go leaves.
    const shown = session.activeStrokes;
    session.end({ x: 70, y: 40 });
    expect(session.document.strokes).toEqual([
      { tool: "pen", points: ring.points, kind: "fill" },
      ring,
    ]);
    expect(shown).toEqual(session.document.strokes);
    expect(session.undo()).toBe(true);
    expect(session.document.strokes).toEqual([]);
    expect(session.canUndo).toBe(false);
    // Ended without a release, as a save ends it, it is filled the same.
    session.begin({ x: 10, y: 20 });
    session.extend([{ x: 70, y: 40 }]);
    session.end();
    expect(session.document.strokes).toEqual([
      { tool: "pen", points: ring.points, kind: "fill" },
      ring,
    ]);
  });

  it("erases a filled shape's line at the eraser's width, as well as its inside", () => {
    const session = sessionOf(emptyDocument);
    session.tool = "eraser";
    session.width = 24;
    session.fill = true;
    session.shape = "ellipse";
    session.begin({ x: 10, y: 20 });
    session.end({ x: 70, y: 40 });
    session.shape = "polygon";
    clicks(session, ...triangle);
    expect(
      session.document.strokes.map(({ tool, size, kind }) => ({
        tool,
        size,
        kind,
      })),
    ).toEqual([
      { tool: "eraser", size: undefined, kind: "fill" },
      { tool: "eraser", size: 384, kind: "polygon" },
      { tool: "eraser", size: undefined, kind: "fill" },
      { tool: "eraser", size: 384, kind: "polygon" },
    ]);
  });

  it("gives a polygon the tool and size chosen while it is placed, its fill too", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    session.fill = true;
    clicks(session, ...triangle.slice(0, 3));
    session.tool = "eraser";
    session.width = 6;
    session.rebrush();
    clicks(session, [10, 20]);
    expect(session.document.strokes).toMatchObject([
      { tool: "eraser", kind: "fill" },
      { tool: "eraser", size: 96, kind: "polygon" },
    ]);
  });

  it("puts the grid of a reopened drawing where the same drawing unfilled would", () => {
    // A line on a row, 3 px into a cell at both ends; then a triangle closed
    // on a corner 5 px into one, filled or not. Each shape's ends mark their
    // place twice, so the line, first, wins the tie.
    const y = (plainGrid.rows[2] ?? 0) * 16;
    const line: Stroke = {
      tool: "pen",
      size: 192,
      points: [48, y, 48 + 1024, y],
    };
    const points = [80, y, 592, y, 336, y + 256, 80, y];
    const sides: Stroke = { tool: "pen", size: 192, points, kind: "polygon" };
    const fill: Stroke = { tool: "pen", points, kind: "fill" };
    expect(gridOriginOf({ strokes: [line, sides] })).toBe(3);
    expect(gridOriginOf({ strokes: [line, fill, sides] })).toBe(3);
    // A fill with no sides after it, as Inkline 1.0.0 drew a filled shape,
    // marks its place itself, as does one before a stroke elsewhere, 2 px on,
    // or of the other tool.
    expect(gridOriginOf({ strokes: [fill, line] })).toBe(5);
    const elsewhere: Stroke = {
      ...sides,
      points: points.map((value, index) =>
        index % 2 === 0 ? value + 32 : value,
      ),
    };
    expect(gridOriginOf({ strokes: [fill, elsewhere, line] })).toBe(5);
    const erased: Stroke = { ...sides, tool: "eraser" };
    expect(gridOriginOf({ strokes: [line, fill, erased] })).toBe(5);
  });
});

describe("DrawingSession's polygons", () => {
  /**
   * A click at `x`, `y`, with Snap on for it as `snap` says, as Snap can be
   * switched between clicks.
   */
  const click = (
    session: DrawingSession,
    x: number,
    y: number,
    snap = false,
  ): void => {
    session.snap = snap;
    session.begin({ x, y });
    session.end({ x, y });
  };

  it("places a corner at each click, and closes on the first corner as one undoable stroke", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    click(session, 10, 20);
    expect(session.placing).toBe(true);
    expect(session.drawing).toBe(true);
    expect(session.canUndo).toBe(false);
    // Between clicks, the next side follows the pointer.
    session.extend([{ x: 40, y: 22 }]);
    expect(drawn(session)).toEqual({
      tool: "pen",
      size: 192,
      points: [160, 320, 640, 352],
      kind: "polygon",
    });
    click(session, 40, 20);
    click(session, 25, 50);
    // Near the first corner, the shape shows closed.
    session.extend([{ x: 12, y: 21 }]);
    expect(drawn(session)?.points).toEqual([
      160, 320, 640, 320, 400, 800, 160, 320,
    ]);
    expect(session.document.strokes).toEqual([]);
    click(session, 12, 21);
    expect(session.placing).toBe(false);
    expect(session.document.strokes).toEqual([
      {
        tool: "pen",
        size: 192,
        points: [160, 320, 640, 320, 400, 800, 160, 320],
        kind: "polygon",
      },
    ]);
    session.undo();
    expect(session.document.strokes).toEqual([]);
  });

  it("ends a polygon open on its last corner, and a dot on a corner clicked twice", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    click(session, 10, 20);
    click(session, 40, 20);
    // A double-click: the second click lands on the last corner.
    click(session, 40, 20);
    expect(session.placing).toBe(false);
    expect(session.document.strokes[0]?.points).toEqual([160, 320, 640, 320]);
    click(session, 70, 70);
    click(session, 70, 70);
    expect(session.document.strokes[1]?.points).toEqual([1120, 1120]);
  });

  it("closes only with three corners, and adds a corner at the first otherwise", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    click(session, 10, 20);
    click(session, 40, 20);
    click(session, 10, 20);
    expect(session.placing).toBe(true);
    session.end();
    expect(session.document.strokes[0]?.points).toEqual([
      160, 320, 640, 320, 160, 320,
    ]);
  });

  it("draws the first side when the first press is dragged", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    session.begin({ x: 10, y: 20 });
    session.extend([{ x: 30, y: 20 }]);
    session.end({ x: 40, y: 20 });
    expect(session.placing).toBe(true);
    expect(drawn(session)?.points).toEqual([160, 320, 640, 320]);
  });

  it("ends with the corners it has when ended without a release, as on saving", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    click(session, 10, 20);
    click(session, 40, 20);
    session.extend([{ x: 60, y: 60 }]);
    session.end();
    expect(session.placing).toBe(false);
    expect(session.document.strokes[0]?.points).toEqual([160, 320, 640, 320]);
  });

  it("closes within the brush's radius of the first corner off the grid, and no farther", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    // M is 12 px wide, so 6 px reaches; a corner 7 px away is a new one.
    click(session, 10, 20);
    click(session, 40, 20);
    click(session, 40, 50);
    click(session, 10, 27);
    expect(session.placing).toBe(true);
    click(session, 16, 20);
    expect(session.placing).toBe(false);
    expect(session.document.strokes[0]?.points).toEqual([
      160, 320, 640, 320, 640, 800, 160, 432, 160, 320,
    ]);
  });

  it("places a side shorter than the brush's radius, and ends only as near as a mark (#542)", () => {
    for (const width of brushWidths) {
      const session = sessionOf(emptyDocument);
      session.shape = "polygon";
      session.width = width;
      session.markReach = 4;
      // A step of 5 px, at the start of the shape and in the middle of it.
      click(session, 10, 20);
      click(session, 15, 20);
      click(session, 60, 20);
      session.extend([{ x: 60, y: 25 }]);
      const sides = [160, 320, 240, 320, 960, 320, 960, 400];
      expect(drawn(session)?.points, String(width)).toEqual(sides);
      click(session, 60, 25);
      expect(session.placing, String(width)).toBe(true);
      // Hovering 4 px from the last corner shows it ended, as a click does.
      session.extend([{ x: 64, y: 25 }]);
      expect(drawn(session)?.points, String(width)).toEqual(sides);
      click(session, 64, 25);
      expect(session.placing, String(width)).toBe(false);
      expect(session.document.strokes[0]?.points).toEqual(sides);
    }
  });

  it("ends as near on the screen whatever the scale, but never farther than it closes", () => {
    /** Whether a click `away` from the last corner ends the polygon. */
    const ends = (width: number, markReach: number, away: number): boolean => {
      const session = sessionOf(emptyDocument);
      session.shape = "polygon";
      session.width = width;
      session.markReach = markReach;
      click(session, 10, 20);
      click(session, 60, 20);
      click(session, 60, 20 + away);
      return !session.placing;
    };
    // At 3 CSS px to a document pixel, and at 1, the marks reach 2 and 6 px.
    expect(ends(24, 2, 2)).toBe(true);
    expect(ends(24, 2, 2.5)).toBe(false);
    expect(ends(24, 6, 6)).toBe(true);
    expect(ends(24, 6, 6.5)).toBe(false);
    // The thinnest brush closes within 4 px, and ends no farther away.
    expect(ends(6, 6, 4)).toBe(true);
    expect(ends(6, 6, 4.5)).toBe(false);
  });

  it("goes by the nearer corner where a click is on both the first and the last", () => {
    /** The points left by a click at `x`, with corners at 0 and 8 on a row. */
    const leftBy = (x: number): readonly number[] | undefined => {
      const session = sessionOf(emptyDocument);
      session.shape = "polygon";
      session.width = 24;
      session.markReach = 4;
      click(session, 0, 20);
      click(session, 40, 20);
      // Within the brush's radius, 12 px, of the first corner.
      click(session, 8, 20);
      expect(session.placing).toBe(true);
      session.extend([{ x, y: 20 }]);
      const shown = drawn(session)?.points;
      click(session, x, 20);
      expect(session.placing).toBe(false);
      const left = session.document.strokes[0]?.points;
      expect(shown).toEqual(left);
      return left;
    };
    const open = [0, 320, 640, 320, 128, 320];
    expect(leftBy(8)).toEqual(open);
    expect(leftBy(5)).toEqual(open);
    expect(leftBy(4)).toEqual([...open, 0, 320]);
    expect(leftBy(1)).toEqual([...open, 0, 320]);
  });

  it("snaps corners to the grid and is never cut, even with Flat ends on", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    session.snap = true;
    session.flatEnds = true;
    click(session, 1, 15, true);
    click(session, 31, 15, true);
    click(session, 33, 143, true);
    // In the last corner's cell, it snaps to that corner and ends there.
    // Hovering where a click ends it shows it as the click would leave it.
    session.extend([{ x: 30, y: 140 }], true);
    const preview = drawn(session);
    click(session, 30, 140, true);
    expect(preview).toEqual(session.document.strokes[0]);
    expect(session.document.strokes[0]).toEqual({
      tool: "pen",
      size: 192,
      points: [0, 256, 512, 256, 512, 2304],
      kind: "polygon",
    });
    click(session, 1, 15, true);
    click(session, 31, 15, true);
    click(session, 33, 47, true);
    click(session, 2, 17, true);
    expect(session.document.strokes[1]?.points).toEqual([
      0, 256, 512, 256, 512, 768, 0, 256,
    ]);
    expect(session.document.strokes[1]).not.toHaveProperty("cut");
  });

  it("treats its corners as they were put, whatever the grid is when the shape ends", () => {
    // From the independent review of #121.
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    click(session, 10, 20);
    click(session, 40, 20);
    session.snap = true;
    session.end();
    click(session, 1, 15, true);
    click(session, 31, 15, true);
    session.snap = false;
    session.end();
    expect(session.document.strokes).toHaveLength(2);
    // Hovering on the last corner, off the grid, shows no side to where the
    // grid would put the pointer, as a click there adds none.
    click(session, 10, 20);
    click(session, 40, 20);
    session.snap = true;
    session.extend([{ x: 40, y: 20 }], true);
    expect(drawn(session)?.points).toEqual([160, 320, 640, 320]);
    click(session, 40, 20, true);
    expect(session.document.strokes[2]?.points).toEqual([160, 320, 640, 320]);
    session.snap = false;
    // A corner off the grid is still clicked within the brush's radius once
    // the grid is on, so the shape closes on it.
    click(session, 10, 20);
    click(session, 40, 20);
    session.snap = true;
    click(session, 33, 47, true);
    click(session, 15, 22, true);
    expect(session.document.strokes[3]?.points).toEqual([
      160, 320, 640, 320, 512, 768, 160, 320,
    ]);
  });

  it("puts each corner on the grid as Snap is at its click, one by one", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    session.snap = true;
    click(session, 7, 9);
    click(session, 41, 9, true);
    click(session, 41, 71);
    click(session, 7, 71, true);
    session.end();
    expect(session.document.strokes[0]?.points).toEqual([
      7 * 16,
      9 * 16,
      48 * 16,
      16 * 16,
      41 * 16,
      71 * 16,
      0,
      64 * 16,
    ]);
  });

  it("shows the next corner as a click there would put it, as Snap is now, whatever Shift does", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    click(session, 7, 9);
    session.extend([{ x: 41, y: 71 }]);
    expect(drawn(session)?.points.slice(-2)).toEqual([41 * 16, 71 * 16]);
    session.snap = true;
    expect(drawn(session)?.points.slice(-2)).toEqual([48 * 16, 64 * 16]);
    session.extend([{ x: 41, y: 71 }], true);
    expect(drawn(session)?.points.slice(-2)).toEqual([48 * 16, 64 * 16]);
    session.begin({ x: 41, y: 71 });
    expect(drawn(session)?.points.slice(-2)).toEqual([48 * 16, 64 * 16]);
    session.end({ x: 41, y: 71 });
  });

  it("puts a corner on the grid point nearest its release, wherever it was pressed, Shift held or not", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    click(session, 7, 9);
    session.snap = true;
    session.begin({ x: 41, y: 9 }, true);
    session.end({ x: 41, y: 9 });
    // A press dragged on puts it where it is let go.
    session.begin({ x: 90, y: 9 });
    session.extend([{ x: 100, y: 71 }]);
    session.end({ x: 100, y: 71 });
    session.end();
    expect(session.document.strokes[0]?.points).toEqual([
      7 * 16,
      9 * 16,
      48 * 16,
      16 * 16,
      96 * 16,
      64 * 16,
    ]);
  });

  it("closes on a corner by the brush's reach with Snap off, and by its grid point with it on", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    // M is 12 px wide, so 6 px reaches. With Snap off, a click 7 px off the
    // corner on the grid is a new corner, though it would snap to it.
    click(session, 16, 16, true);
    click(session, 64, 16, true);
    click(session, 64, 64, true);
    click(session, 23, 16);
    expect(session.placing).toBe(true);
    expect(drawn(session)?.points).toHaveLength(8);
    // With Snap on, the same click snaps to it and closes.
    session.undoCorner();
    click(session, 23, 16, true);
    expect(session.placing).toBe(false);
    expect(session.document.strokes[0]?.points).toEqual([
      256, 256, 1024, 256, 1024, 1024, 256, 256,
    ]);
    // With Snap off, a click within reach of it closes.
    click(session, 16, 16, true);
    click(session, 64, 16, true);
    click(session, 64, 64, true);
    click(session, 20, 18);
    expect(session.placing).toBe(false);
    expect(session.document.strokes[1]?.points).toEqual([
      256, 256, 1024, 256, 1024, 1024, 256, 256,
    ]);
    // And hovering there shows what the click would do.
    click(session, 16, 16, true);
    click(session, 64, 16, true);
    click(session, 64, 64, true);
    session.snap = false;
    session.extend([{ x: 23, y: 16 }]);
    expect(drawn(session)?.points).toHaveLength(8);
    expect(drawn(session)?.points.slice(-2)).toEqual([23 * 16, 256]);
    session.snap = true;
    expect(drawn(session)?.points.slice(-2)).toEqual([256, 256]);
  });

  it("reaches a corner placed off the grid by how near it is, Snap on or off", () => {
    // Off the grid, no click snaps to such a corner, so only reach can.
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    session.snap = true;
    click(session, 10, 20);
    click(session, 40, 20);
    click(session, 25, 50);
    click(session, 12, 21, true);
    expect(session.placing).toBe(false);
    expect(session.document.strokes[0]?.points).toEqual([
      160, 320, 640, 320, 400, 800, 160, 320,
    ]);
    // And the last corner the same way, which ends it there.
    click(session, 10, 20);
    click(session, 40, 20);
    click(session, 42, 21, true);
    expect(session.placing).toBe(false);
    expect(session.document.strokes[1]?.points).toEqual([160, 320, 640, 320]);
  });

  it("drops a polygon being placed when the drawing is cleared, which Undo brings back with it", () => {
    // From the independent review of #121, and #501.
    const session = sessionOf(emptyDocument);
    session.begin({ x: 0, y: 0 });
    session.end({ x: 10, y: 0 });
    session.shape = "polygon";
    click(session, 10, 20);
    click(session, 40, 20);
    session.clear();
    expect(session.placing).toBe(false);
    expect(session.document.strokes).toEqual([]);
    session.undo();
    expect(session.document.strokes).toHaveLength(1);
    expect(session.placing).toBe(true);
    session.end();
    // A stroke being dragged keeps everything.
    session.shape = "free";
    session.begin({ x: 0, y: 0 });
    session.clear();
    expect(session.drawing).toBe(true);
    session.end({ x: 5, y: 5 });
    expect(session.document.strokes).toHaveLength(3);
  });

  it("takes back corners one at a time with undoCorner, and the polygon with its first", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    expect(session.undoCorner()).toBe(false);
    click(session, 10, 20);
    click(session, 40, 20);
    expect(session.undoCorner()).toBe(true);
    // The next side still follows the pointer, from the corner before.
    expect(drawn(session)?.points).toEqual([160, 320, 640, 320]);
    click(session, 25, 50);
    expect(session.undoCorner()).toBe(true);
    expect(session.undoCorner()).toBe(true);
    expect(session.placing).toBe(false);
    expect(drawn(session)).toBeUndefined();
    expect(session.document.strokes).toEqual([]);
    click(session, 10, 20);
    click(session, 40, 20);
    session.undoCorner();
    click(session, 25, 50);
    click(session, 25, 50);
    expect(session.document.strokes[0]?.points).toEqual([160, 320, 400, 800]);
  });

  it("drops a polygon on cancel, and takes a brush chosen while it is placed", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    click(session, 10, 20);
    session.cancel();
    expect(session.placing).toBe(false);
    click(session, 10, 20);
    session.tool = "eraser";
    session.width = 24;
    // Until it is given the brush, it keeps the one it started with.
    expect(drawn(session)).toMatchObject({ tool: "pen", size: 192 });
    session.rebrush();
    expect(session.activeSize).toBe(384);
    click(session, 40, 20);
    click(session, 40, 20);
    expect(session.document.strokes[0]).toMatchObject({
      tool: "eraser",
      size: 384,
      kind: "polygon",
    });
    // A stroke being dragged keeps its own.
    session.shape = "free";
    session.tool = "pen";
    session.begin({ x: 10, y: 20 });
    session.tool = "eraser";
    session.rebrush();
    session.end({ x: 30, y: 20 });
    expect(session.document.strokes[1]?.tool).toBe("pen");
  });

  it("keeps its corners and the next where they were when a save moves the drawing", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    click(session, 10, 20);
    session.extend([{ x: 40, y: 20 }]);
    session.rebase(-5);
    expect(drawn(session)?.points).toEqual([80, 320, 560, 320]);
    click(session, 35, 20);
    click(session, 35, 20);
    expect(session.document.strokes[0]?.points).toEqual([80, 320, 560, 320]);
  });
});

describe("DrawingSession's paths", () => {
  /**
   * A click at `x`, `y`, with Snap on for it as `snap` says, as Snap can be
   * switched between clicks.
   */
  const click = (
    session: DrawingSession,
    x: number,
    y: number,
    snap = false,
  ): void => {
    session.snap = snap;
    session.begin({ x, y });
    session.end({ x, y });
  };

  /**
   * A press at `from`, dragged to `to`, and let go there, with Snap on for it
   * as `snap` says.
   */
  const drag = (
    session: DrawingSession,
    from: InputPoint,
    to: InputPoint,
    snap = false,
  ): void => {
    session.snap = snap;
    session.begin(from);
    session.extend([{ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, to]);
    session.end(to);
  };

  /**
   * A quarter circle of radius 50 about (100, 100), from (50, 100) up and
   * round to (100, 50): its start dragged upwards, its end to the right,
   * each by 0.5523 times the radius, ended on its last point, and made ink.
   */
  const quarter = (session: DrawingSession): void => {
    const k = 0.5523 * 50;
    drag(session, { x: 50, y: 100 }, { x: 50, y: 100 - k });
    drag(session, { x: 100, y: 50 }, { x: 100 + k, y: 50 });
    click(session, 100, 50);
    session.end();
  };

  it("saves a curve as one smooth stroke through points along it, as one undoable step", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "path";
    const k = 0.5523 * 50;
    drag(session, { x: 50, y: 100 }, { x: 50, y: 100 - k });
    expect(session.placing).toBe(true);
    expect(session.placingPath).toBe(true);
    expect(session.drawing).toBe(true);
    expect(session.canUndo).toBe(false);
    drag(session, { x: 100, y: 50 }, { x: 100 + k, y: 50 });
    expect(session.document.strokes).toEqual([]);
    expect(session.pathState).toBe("placing");
    expect(session.adjustingPath).toBe(false);
    // Ended on its last point, it waits to be adjusted, and is not ink yet.
    click(session, 100, 50);
    expect(session.pathState).toBe("ended");
    expect(session.adjustingPath).toBe(true);
    expect(session.placing).toBe(true);
    expect(session.drawing).toBe(true);
    expect(session.dirty).toBe(true);
    expect(session.canUndo).toBe(false);
    expect(session.document.strokes).toEqual([]);
    const shown = session.activeStrokes;
    session.end();
    expect(session.placing).toBe(false);
    expect(session.pathState).toBeUndefined();
    expect(session.document.strokes).toEqual(shown);
    const [stroke] = session.document.strokes;
    expect(stroke).toMatchObject({ tool: "pen", size: 192 });
    expect(stroke).not.toHaveProperty("kind");
    expect(stroke).not.toHaveProperty("cut");
    const points = pixels(stroke);
    expect(points[0]).toEqual({ x: 50, y: 100 });
    expect(points.at(-1)).toEqual({ x: 100, y: 50 });
    // About a quarter of 2π × 50 long, with a point at least every pixel,
    // each on the circle to within the rounding to units.
    expect(points.length).toBeGreaterThanOrEqual(79);
    expect(points.length).toBeLessThanOrEqual(81);
    for (const [index, { x, y }] of points.entries()) {
      expect(Math.abs(Math.hypot(x - 100, y - 100) - 50)).toBeLessThan(0.06);
      const next = points[index + 1];
      if (next !== undefined) {
        expect(Math.hypot(next.x - x, next.y - y)).toBeLessThanOrEqual(1.1);
      }
    }
    session.undo();
    expect(session.document.strokes).toEqual([]);
  });

  it("places a point nearer the last than the brush's radius, and ends as near as its mark (#542)", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "path";
    session.width = 24;
    session.markReach = 4;
    click(session, 10, 20);
    click(session, 15, 20);
    click(session, 60, 20);
    click(session, 60, 25);
    expect(session.pathState).toBe("placing");
    const nodes = [
      { x: 10, y: 20 },
      { x: 15, y: 20 },
      { x: 60, y: 20 },
      { x: 60, y: 25 },
    ];
    expect(session.pathMarks?.nodes).toMatchObject(nodes);
    click(session, 60, 29);
    expect(session.pathState).toBe("ended");
    expect(session.pathMarks?.nodes).toHaveLength(4);
    // The first point still closes it within the brush's radius.
    session.undoCorner();
    click(session, 10, 32);
    expect(session.pathState).toBe("closed");
  });

  it("draws the curve at the brush's width at every size, its sides along it", () => {
    for (const width of brushWidths) {
      const session = sessionOf(emptyDocument);
      session.shape = "path";
      session.width = width;
      quarter(session);
      const [stroke] = session.document.strokes;
      if (stroke === undefined || stroke.kind !== undefined) {
        throw new Error("no smooth stroke");
      }
      const shape = smoothShape(stroke);
      if (shape.kind !== "smooth") throw new Error("a dot");
      const half = width / 2;
      // Every corner of the outline away from the round ends lies the brush's
      // half width inside or outside the circle, to within a quarter of a
      // pixel, at 0.21 pixels for the largest brush. These are the outline's
      // corners: the edge drawn through the midpoints of its sides lies
      // further in on a bend, as any smooth stroke's does, an ellipse's too.
      let sides = 0;
      for (const [x, y] of shape.outline) {
        const fromEnds = Math.min(
          Math.hypot(x - 50, y - 100),
          Math.hypot(x - 100, y - 50),
        );
        if (fromEnds <= half + 1) continue;
        const off = Math.abs(Math.hypot(x - 100, y - 100) - 50);
        expect(Math.abs(off - half), String(width)).toBeLessThan(0.25);
        sides++;
      }
      expect(sides, String(width)).toBeGreaterThan(4);
    }
  });

  it("saves a stroke for each part between two corners, which their round ends join as the brush would", () => {
    // A V, an L, a gentle turn, and an N, each of corners clicked, at the
    // thinnest brush, at 12, and at the thickest. The check is against each
    // stroke's outline taken as straight edges; the renderer draws curves
    // through their midpoints, which path.e2e.ts checks in saved pixels.
    for (const width of [6, 12, 24]) {
      for (const corners of cornerShapes) {
        const session = sessionOf(emptyDocument);
        session.shape = "path";
        session.width = width;
        for (const [x, y] of corners) click(session, x, y);
        session.end();
        const { strokes } = session.document;
        expect(strokes).toHaveLength(corners.length - 1);
        expect(session.canUndo).toBe(true);
        const wrong = inkedWrongAtCorners(strokes, corners, width);
        expect(wrong, `${String(width)}: ${corners.join(" ")}`).toEqual([]);
        session.undo();
        expect(session.document.strokes).toEqual([]);
      }
    }
  });

  it("fills a closed path of corners round the whole path, then a stroke for each side, as one undoable step", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "path";
    session.fill = true;
    click(session, 20, 20);
    click(session, 80, 20);
    click(session, 50, 70);
    click(session, 20, 20);
    expect(session.pathState).toBe("closed");
    session.end();
    const { strokes } = session.document;
    expect(strokes.map(({ kind }) => kind)).toEqual([
      "fill",
      undefined,
      undefined,
      undefined,
    ]);
    const [inside, ...sides] = strokes;
    // The sides run round from the first point back to it, each from the
    // corner where the one before it ends, and the fill goes round through
    // all their points.
    expect(sides.map((side) => [pixels(side)[0], pixels(side).at(-1)])).toEqual(
      [
        [
          { x: 20, y: 20 },
          { x: 80, y: 20 },
        ],
        [
          { x: 80, y: 20 },
          { x: 50, y: 70 },
        ],
        [
          { x: 50, y: 70 },
          { x: 20, y: 20 },
        ],
      ],
    );
    expect(inside?.points).toEqual(
      sides.flatMap(({ points }, index) =>
        index === 0 ? points : points.slice(2),
      ),
    );
    expect(covers(inside?.points ?? [], 50 * 16, 35 * 16)).toBe(true);
    session.undo();
    expect(session.document.strokes).toEqual([]);
  });

  it("cuts only the path's two ends with Flat ends, not the corners between its parts", () => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.flatEnds = true;
    session.shape = "path";
    // Down from a row, across, and up to a row: a U.
    for (const [x, y] of [
      [32, 64],
      [32, 144],
      [96, 144],
      [96, 64],
    ] as const) {
      click(session, x, y, true);
    }
    session.end();
    const { strokes } = session.document;
    expect(strokes).toHaveLength(3);
    expect(strokes.map(({ cut }) => cut)).toEqual([
      { start: "up" },
      undefined,
      { end: "up" },
    ]);
  });

  it("shows the next curve to the pointer, closed on the first point, and ended on the last", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "path";
    click(session, 10, 20);
    session.extend([{ x: 40, y: 20 }]);
    const shown = pixels(drawn(session));
    expect(shown[0]).toEqual({ x: 10, y: 20 });
    expect(shown.at(-1)).toEqual({ x: 40, y: 20 });
    expect(session.pathMarks?.nodes).toEqual([{ x: 10, y: 20, onGrid: false }]);
    click(session, 40, 20);
    // Closed on the first point, it comes back from the corner at the second
    // point as a stroke of its own.
    session.extend([{ x: 11, y: 21 }]);
    expect(session.activeStrokes).toHaveLength(2);
    expect(pixels(session.activeStrokes.at(-1)).at(-1)).toEqual({
      x: 10,
      y: 20,
    });
    expect(session.pathMarks?.target).toEqual({ kind: "point", index: 0 });
    session.extend([{ x: 41, y: 20 }]);
    expect(pixels(drawn(session)).at(-1)).toEqual({ x: 40, y: 20 });
    // A click there ends it: no curve follows the pointer any more, and its
    // controls stay until it is made ink.
    click(session, 41, 20);
    session.extend([{ x: 70, y: 60 }]);
    expect(pixels(drawn(session)).at(-1)).toEqual({ x: 40, y: 20 });
    expect(session.pathMarks?.nodes).toHaveLength(2);
    session.end();
    expect(session.placing).toBe(false);
    expect(session.pathMarks).toBeUndefined();
    expect(pixels(session.document.strokes[0])).toHaveLength(31);
  });

  it("closes on its first point, filled with Fill on, as the polygon's fill and line", () => {
    for (const fill of [false, true]) {
      const session = sessionOf(emptyDocument);
      session.shape = "path";
      session.fill = fill;
      click(session, 10, 50);
      drag(session, { x: 60, y: 50 }, { x: 60, y: 80 });
      click(session, 10, 50);
      expect(session.pathState).toBe("closed");
      session.end();
      const { strokes } = session.document;
      const line = strokes.at(-1);
      expect(line).not.toHaveProperty("kind");
      const points = pixels(line);
      expect(points[0]).toEqual({ x: 10, y: 50 });
      expect(points.at(-1)).toEqual({ x: 10, y: 50 });
      if (!fill) {
        expect(strokes).toHaveLength(1);
        continue;
      }
      expect(strokes).toHaveLength(2);
      expect(strokes[0]).toEqual({
        tool: "pen",
        points: line?.points,
        kind: "fill",
      });
      // The pointed oval it closes holds its middle.
      expect(covers(strokes[0]?.points ?? [], 50 * 16, 50 * 16)).toBe(true);
      session.undo();
      expect(session.document.strokes).toEqual([]);
    }
  });

  it("shows the close a click on the first point makes after a smooth point, filled", () => {
    for (const fill of [false, true]) {
      const session = sessionOf(emptyDocument);
      session.shape = "path";
      session.fill = fill;
      click(session, 10, 50);
      drag(session, { x: 60, y: 50 }, { x: 60, y: 80 });
      // The next curve follows the pointer after the drag.
      session.extend([{ x: 40, y: 20 }]);
      expect(pixels(session.activeStrokes.at(-1)).at(-1)).toEqual({
        x: 40,
        y: 20,
      });
      session.extend([{ x: 11, y: 51 }]);
      const shown = session.activeStrokes;
      expect(shown).toHaveLength(fill ? 2 : 1);
      // Closed, it shows the same wherever the pointer goes, and is made
      // ink as it shows.
      click(session, 11, 51);
      session.extend([{ x: 40, y: 20 }]);
      expect(session.activeStrokes).toEqual(shown);
      session.end();
      expect(session.placing).toBe(false);
      expect(session.document.strokes).toEqual(shown);
    }
  });

  it("fills nothing open, and leaves a dot for a point clicked twice", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "path";
    session.fill = true;
    click(session, 10, 50);
    drag(session, { x: 60, y: 50 }, { x: 60, y: 80 });
    session.end();
    expect(session.document.strokes).toHaveLength(1);
    expect(session.document.strokes[0]?.kind).toBeUndefined();
    click(session, 30, 30);
    click(session, 30, 30);
    session.end();
    expect(session.document.strokes[1]).toEqual({
      tool: "pen",
      size: 192,
      points: [480, 480],
    });
  });

  it("puts points and handles on the grid with Snap, and cuts its ends there with Flat ends", () => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.shape = "path";
    // From a row, out to the right and down to the baseline, coming in
    // straight down: an end cut down there, with Flat ends on.
    const ends = (flat: boolean) => {
      session.flatEnds = flat;
      drag(session, { x: 33, y: 63 }, { x: 62, y: 66 }, true);
      drag(session, { x: 95, y: 143 }, { x: 97, y: 170 }, true);
      click(session, 95, 143, true);
      session.end();
      return session.document.strokes.at(-1);
    };
    const round = ends(false);
    expect(round).not.toHaveProperty("cut");
    const points = pixels(round);
    expect(points[0]).toEqual({ x: 32, y: 64 });
    expect(points.at(-1)).toEqual({ x: 96, y: 144 });
    const cut = ends(true);
    expect(cut?.points).toEqual(round?.points);
    expect(cut).toMatchObject({ cut: { end: "down" } });
    expect(cut?.cut).not.toHaveProperty("start");
    // With Snap off, Flat ends cuts nothing.
    session.snap = false;
    drag(session, { x: 32, y: 64 }, { x: 64, y: 64 });
    drag(session, { x: 96, y: 144 }, { x: 96, y: 176 });
    click(session, 96, 144);
    session.end();
    expect(session.document.strokes.at(-1)).not.toHaveProperty("cut");
  });

  it("shows its ends cut as Flat ends is while it is placed", () => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.shape = "path";
    click(session, 96, 64, true);
    click(session, 96, 144, true);
    session.extend([{ x: 96, y: 144 }], true);
    expect(drawn(session)).not.toHaveProperty("cut");
    session.flatEnds = true;
    expect(drawn(session)?.cut).toEqual({ start: "up", end: "down" });
    session.end();
    expect(session.document.strokes[0]?.cut).toEqual({
      start: "up",
      end: "down",
    });
  });

  it("puts a handle's end on the grid point nearest its release, whatever Shift does", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "path";
    click(session, 32, 64, true);
    session.begin({ x: 96, y: 64 }, true);
    session.extend([{ x: 113, y: 70 }], true);
    session.end({ x: 113, y: 70 });
    expect(session.pathMarks?.nodes.at(-1)).toEqual({
      x: 96,
      y: 64,
      handle: { x: 16, y: 0 },
      onGrid: true,
    });
  });

  it("takes back a point or a move with undoCorner, and the path with its first point", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "path";
    click(session, 10, 20);
    drag(session, { x: 40, y: 20 }, { x: 50, y: 20 });
    // The smooth point moved down, and that move taken back.
    drag(session, { x: 40, y: 20 }, { x: 40, y: 40 });
    expect(session.pathMarks?.nodes.at(-1)).toMatchObject({ x: 40, y: 40 });
    expect(session.undoCorner()).toBe(true);
    expect(session.pathMarks?.nodes.at(-1)).toMatchObject({ x: 40, y: 20 });
    expect(session.undoCorner()).toBe(true);
    expect(session.undoCorner()).toBe(true);
    expect(session.placing).toBe(false);
    expect(session.undoCorner()).toBe(false);
    expect(session.document.strokes).toEqual([]);
    // Ended, a move of a point and then the ending are taken back, back to
    // placing it.
    click(session, 10, 20);
    click(session, 40, 20);
    click(session, 40, 20);
    drag(session, { x: 40, y: 20 }, { x: 40, y: 50 });
    expect(session.pathMarks?.nodes.at(-1)).toMatchObject({ x: 40, y: 50 });
    expect(session.undoCorner()).toBe(true);
    expect(session.pathMarks?.nodes.at(-1)).toMatchObject({ x: 40, y: 20 });
    expect(session.pathState).toBe("ended");
    expect(session.undoCorner()).toBe(true);
    expect(session.pathState).toBe("placing");
    expect(session.pathMarks?.nodes).toHaveLength(2);
    // Undo after it is ink takes back the whole path.
    click(session, 40, 20);
    session.end();
    expect(session.document.strokes).toHaveLength(1);
    expect(session.undoCorner()).toBe(false);
    expect(session.undo()).toBe(true);
    expect(session.document.strokes).toEqual([]);
  });

  it("drops a path on cancel and on clear, and takes a brush chosen while it is placed", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "path";
    click(session, 10, 20);
    session.cancel();
    expect(session.placing).toBe(false);
    click(session, 10, 20);
    click(session, 30, 20);
    session.clear();
    expect(session.placing).toBe(false);
    expect(session.document.strokes).toEqual([]);
    click(session, 10, 20);
    session.tool = "eraser";
    session.width = 24;
    expect(drawn(session)).toMatchObject({ tool: "pen", size: 192 });
    session.rebrush();
    expect(drawn(session)).toMatchObject({ tool: "eraser", size: 384 });
    click(session, 40, 20);
    click(session, 40, 20);
    // Ended, it takes a brush chosen meanwhile too.
    session.width = 18;
    session.rebrush();
    session.end();
    expect(session.document.strokes[0]).toMatchObject({
      tool: "eraser",
      size: 288,
    });
    expect(session.document.strokes[0]).not.toHaveProperty("kind");
    // And it drops on cancel and on clear once ended or closed.
    session.tool = "pen";
    click(session, 10, 20);
    click(session, 10, 20);
    expect(session.adjustingPath).toBe(true);
    session.cancel();
    expect(session.placing).toBe(false);
    expect(session.document.strokes).toHaveLength(1);
    click(session, 10, 20);
    click(session, 30, 20);
    click(session, 10, 20);
    expect(session.pathState).toBe("closed");
    session.clear();
    expect(session.placing).toBe(false);
    expect(session.document.strokes).toEqual([]);
  });

  it("waits once ended, as Enter ends it, for its points and handles to move, and does nothing at a press beside it", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "path";
    // Enter ends nothing while no path is placed.
    expect(session.endPath()).toBe(false);
    expect(session.begin({ x: 10, y: 20 })).toBe(true);
    session.end({ x: 10, y: 20 });
    drag(session, { x: 40, y: 20 }, { x: 50, y: 20 });
    session.extend([{ x: 70, y: 60 }]);
    expect(session.endPath()).toBe(true);
    expect(session.pathState).toBe("ended");
    // Once ended, Enter has nothing more to end.
    expect(session.endPath()).toBe(false);
    // No curve to where the pointer was.
    expect(pixels(drawn(session)).at(-1)).toEqual({ x: 40, y: 20 });
    // A press beside it takes hold of nothing and does nothing, its drag
    // and its release too.
    const nodes = session.pathMarks?.nodes;
    expect(session.begin({ x: 90, y: 60 })).toBe(false);
    session.extend([{ x: 100, y: 70 }]);
    session.end({ x: 100, y: 70 });
    expect(session.pathMarks?.nodes).toBe(nodes);
    expect(session.pathState).toBe("ended");
    // A press on the first point drags it, and a click there closes nothing.
    expect(session.begin({ x: 10, y: 20 })).toBe(true);
    session.end({ x: 10, y: 20 });
    expect(session.pathState).toBe("ended");
    drag(session, { x: 10, y: 20 }, { x: 10, y: 40 });
    expect(session.pathMarks?.nodes[0]).toEqual({
      x: 10,
      y: 40,
      onGrid: false,
    });
    expect(session.document.strokes).toEqual([]);
    // Made ink, open, from where the moved point now is.
    session.end();
    expect(pixels(session.document.strokes[0])[0]).toEqual({ x: 10, y: 40 });
    expect(pixels(session.document.strokes[0]).at(-1)).toEqual({
      x: 40,
      y: 20,
    });
  });

  it("is ink closed when it ends without a release once closed, filled with Fill on", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "path";
    session.fill = true;
    click(session, 10, 50);
    drag(session, { x: 60, y: 50 }, { x: 60, y: 80 });
    click(session, 10, 50);
    // Fill turned off while it waits decides for it, as it shows.
    session.fill = false;
    expect(session.activeStrokes).toHaveLength(1);
    session.fill = true;
    const shown = session.activeStrokes;
    expect(shown).toHaveLength(2);
    // As on saving, or on choosing another shape.
    session.end();
    expect(session.document.strokes).toEqual(shown);
    const points = pixels(session.document.strokes[1]);
    expect(points.at(-1)).toEqual(points[0]);
  });

  it("commits with the points it has when it ends without a release, as on saving", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "path";
    click(session, 10, 20);
    // A handle being dragged out from the second point, when Save comes.
    session.begin({ x: 40, y: 20 });
    session.extend([{ x: 40, y: 40 }]);
    session.end();
    expect(session.placing).toBe(false);
    const points = pixels(session.document.strokes[0]);
    expect(points.at(-1)).toEqual({ x: 40, y: 20 });
    // Its handle bowed the curve up from the straight line.
    expect(Math.min(...points.map(({ y }) => y))).toBeLessThan(19);
  });

  it("keeps its points where they were when a save moves the drawing", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "path";
    click(session, 10, 20);
    session.extend([{ x: 40, y: 20 }]);
    session.rebase(-5);
    expect(session.pathMarks?.nodes).toEqual([{ x: 5, y: 20, onGrid: false }]);
    expect(pixels(drawn(session)).at(-1)).toEqual({ x: 35, y: 20 });
    click(session, 35, 20);
    click(session, 35, 20);
    // Ended, it moves with the drawing too, and Undo takes it back to
    // placing where it now is.
    session.rebase(-5);
    expect(session.pathMarks?.nodes).toEqual([
      { x: 0, y: 20, onGrid: false },
      { x: 30, y: 20, onGrid: false },
    ]);
    session.undoCorner();
    expect(session.pathState).toBe("placing");
    expect(session.pathMarks?.nodes.at(-1)).toEqual({
      x: 30,
      y: 20,
      onGrid: false,
    });
    session.endPath();
    session.end();
    const points = pixels(session.document.strokes[0]);
    expect(points[0]).toEqual({ x: 0, y: 20 });
    expect(points.at(-1)).toEqual({ x: 30, y: 20 });
  });

  it("keeps the grid it started on until it is ink, once ended too", () => {
    const session = sessionOf(emptyDocument);
    session.snap = true;
    session.shape = "path";
    click(session, 33, 63, true);
    session.grid = finerGrid(plainGrid);
    click(session, 41, 63, true);
    expect(session.pathMarks?.nodes.at(-1)).toMatchObject({ x: 48, y: 64 });
    // Ended, a point moved with Snap still goes to the usual grid.
    session.endPath();
    drag(session, { x: 48, y: 64 }, { x: 57, y: 63 }, true);
    expect(session.pathMarks?.nodes.at(-1)).toMatchObject({ x: 64, y: 64 });
    session.end();
    click(session, 41, 63, true);
    expect(session.pathMarks?.nodes.at(-1)).toMatchObject({ x: 40, y: 64 });
  });
});

describe("DrawingSession's shapes being placed, as drafts keep them and Esc drops them", () => {
  /** Clicks at a point: a press and a release there. */
  const click = (session: DrawingSession, x: number, y: number): void => {
    session.begin({ x, y });
    session.end({ x, y });
  };

  /** A press at `from`, dragged to `to`, and let go there. */
  const drag = (
    session: DrawingSession,
    from: InputPoint,
    to: InputPoint,
  ): void => {
    session.begin(from);
    session.extend([{ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, to]);
    session.end(to);
  };

  /** The last of a stroke's points, in pixels. */
  const lastOf = (stroke: Stroke | undefined): InputPoint => {
    const points = stroke?.points ?? [];
    return { x: (points.at(-2) ?? 0) / 16, y: (points.at(-1) ?? 0) / 16 };
  };

  it("gives a path being placed, ended, or closed, and a polygon being placed, as the ink ending it now commits", () => {
    const session = sessionOf(emptyDocument);
    expect(session.placedStrokes).toEqual([]);
    // A stroke being dragged is the pointer's to finish.
    session.begin({ x: 5, y: 5 });
    session.extend([{ x: 20, y: 20 }]);
    expect(session.placedStrokes).toEqual([]);
    session.end({ x: 20, y: 20 });
    session.shape = "path";
    session.fill = true;
    click(session, 10, 50);
    drag(session, { x: 60, y: 50 }, { x: 60, y: 80 });
    // Not the next curve, which follows the pointer to where a click goes.
    session.extend([{ x: 90, y: 20 }]);
    const placing = session.placedStrokes;
    expect(placing).toHaveLength(1);
    expect(lastOf(placing[0])).toEqual({ x: 60, y: 50 });
    // Ended, it is the same, open.
    session.endPath();
    expect(session.placedStrokes).toEqual(placing);
    // A point being dragged while it waits is where the drag shows it, as
    // ending it then would leave it.
    session.begin({ x: 60, y: 50 });
    session.extend([{ x: 60, y: 40 }]);
    const dragging = session.placedStrokes;
    expect(lastOf(dragging[0])).toEqual({ x: 60, y: 40 });
    session.end({ x: 60, y: 40 });
    expect(session.placedStrokes).toEqual(dragging);
    // Closed, with Fill on, it is the fill and its line.
    session.undoCorner();
    session.undoCorner();
    expect(session.pathState).toBe("placing");
    click(session, 10, 50);
    expect(session.pathState).toBe("closed");
    const closed = session.placedStrokes;
    expect(closed.map(({ kind }) => kind)).toEqual(["fill", undefined]);
    session.end();
    expect(session.document.strokes.slice(1)).toEqual(closed);
    expect(session.placedStrokes).toEqual([]);
    // A polygon being placed: its corners so far, open and unfilled.
    session.shape = "polygon";
    click(session, 10, 20);
    click(session, 40, 20);
    session.extend([{ x: 40, y: 60 }]);
    const polygon = session.placedStrokes;
    expect(polygon).toEqual([
      { tool: "pen", size: 192, points: [160, 320, 640, 320], kind: "polygon" },
    ]);
    session.end();
    expect(session.document.strokes.at(-1)).toEqual(polygon[0]);
  });

  it("drops a shape being placed for Undo to bring back as it was, with its own steps", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "path";
    expect(session.drop()).toBe(false);
    click(session, 10, 20);
    drag(session, { x: 40, y: 20 }, { x: 50, y: 20 });
    click(session, 40, 20);
    expect(session.pathState).toBe("ended");
    // Its last point dragged down while it waits.
    drag(session, { x: 40, y: 20 }, { x: 40, y: 50 });
    const nodes = session.pathMarks?.nodes;
    const ink = session.placedStrokes;
    expect(session.canUndo).toBe(false);
    expect(session.drop()).toBe(true);
    expect(session.placing).toBe(false);
    expect(session.placedStrokes).toEqual([]);
    expect(session.document.strokes).toEqual([]);
    // Nothing is left unsaved: Esc dropped it on purpose.
    expect(session.dirty).toBe(false);
    expect(session.canUndo).toBe(true);
    expect(session.undo()).toBe(true);
    expect(session.pathState).toBe("ended");
    expect(session.pathMarks?.nodes).toEqual(nodes);
    expect(session.placedStrokes).toEqual(ink);
    expect(session.canUndo).toBe(false);
    // Its own steps come back with it: the drag, then the ending.
    expect(session.undoCorner()).toBe(true);
    expect(session.pathMarks?.nodes.at(-1)).toMatchObject({ x: 40, y: 20 });
    expect(session.undoCorner()).toBe(true);
    expect(session.pathState).toBe("placing");
    // Dropped again, it comes back with the brush chosen meanwhile, as a
    // path being placed takes it.
    session.drop();
    session.tool = "eraser";
    session.width = 24;
    session.rebrush();
    session.undo();
    expect(session.placedStrokes[0]).toMatchObject({
      tool: "eraser",
      size: 384,
    });
    // A press being held as Esc comes is let go as it shows, so that what it
    // placed comes back, as a step of its own, and its release does nothing.
    session.begin({ x: 70, y: 20 });
    session.extend([{ x: 80, y: 20 }]);
    session.drop();
    session.end({ x: 80, y: 30 });
    expect(session.document.strokes).toEqual([]);
    session.undo();
    expect(session.pathMarks?.nodes).toHaveLength(3);
    expect(session.pathMarks?.nodes.at(-1)).toMatchObject({
      x: 70,
      y: 20,
      handle: { x: 10, y: 0 },
    });
    expect(session.undoCorner()).toBe(true);
    expect(session.pathMarks?.nodes).toHaveLength(2);
    // A polygon too, with its corners, which it goes on from.
    session.end();
    session.shape = "polygon";
    click(session, 10, 60);
    click(session, 40, 60);
    session.drop();
    expect(session.placing).toBe(false);
    session.undo();
    click(session, 25, 90);
    click(session, 10, 60);
    expect(session.document.strokes.at(-1)?.points).toEqual([
      160, 960, 640, 960, 400, 1440, 160, 960,
    ]);
  });

  it("forgets a dropped shape once anything else is drawn or changed, or another shape is chosen, and moves it with a save", () => {
    /**
     * A session with two strokes drawn and the second undone, for Redo, and
     * a path ended on its second point and dropped.
     */
    const dropped = (): DrawingSession => {
      const session = sessionOf(emptyDocument);
      for (const x of [100, 120]) {
        session.begin({ x, y: 10 });
        session.end({ x, y: 40 });
      }
      session.undo();
      session.shape = "path";
      click(session, 10, 20);
      click(session, 40, 20);
      click(session, 40, 20);
      session.drop();
      return session;
    };
    const changes: readonly [string, (session: DrawingSession) => void][] = [
      [
        "a press that starts something else",
        (session) => {
          session.begin({ x: 80, y: 80 });
          session.cancel();
        },
      ],
      [
        "Redo",
        (session) => {
          session.redo();
        },
      ],
      [
        "Clear",
        (session) => {
          session.clear();
        },
      ],
      [
        "a move of the drawing",
        (session) => {
          session.moveDrawing(0, 1);
        },
      ],
      [
        "a restored draft",
        (session) => {
          session.replace({ strokes: [] });
        },
      ],
      [
        "another shape",
        (session) => {
          session.shape = "ellipse";
          session.shape = "path";
        },
      ],
    ];
    for (const [what, change] of changes) {
      const session = dropped();
      change(session);
      session.undo();
      expect(session.placing, what).toBe(false);
    }
    // The same shape chosen again is no other.
    const same = dropped();
    same.shape = "path";
    same.undo();
    expect(same.pathState).toBe("ended");
    // A save that moves the drawing moves it too.
    const saved = dropped();
    saved.rebase(-5);
    saved.undo();
    expect(saved.pathMarks?.nodes).toEqual([
      { x: 5, y: 20, onGrid: false },
      { x: 35, y: 20, onGrid: false },
    ]);
  });

  it("drops a shape being placed with the drawing on Clear, and one Undo brings back both as they were", () => {
    // Clear lost it for good, where Esc's drop can be taken back (#501).
    const session = sessionOf(emptyDocument);
    session.shape = "polygon";
    click(session, 10, 20);
    click(session, 40, 20);
    const corners = session.placedStrokes;
    // With nothing else drawn, Clear drops it as Esc does, and Undo brings it
    // back, to go on from its corners.
    session.clear();
    expect(session.placing).toBe(false);
    expect(session.dirty).toBe(false);
    expect(session.canUndo).toBe(true);
    expect(session.undo()).toBe(true);
    expect(session.placedStrokes).toEqual(corners);
    click(session, 40, 60);
    click(session, 40, 60);
    const polygon = session.document.strokes;
    expect(polygon).toHaveLength(1);
    expect(polygon[0]?.points).toEqual([160, 320, 640, 320, 640, 960]);
    // Over a drawing, with a path ended and its last point dragged as it
    // waits, Clear takes all of it as one change, and one Undo brings back
    // both, the path waiting as it was, with its own steps.
    session.shape = "path";
    click(session, 10, 80);
    drag(session, { x: 40, y: 80 }, { x: 50, y: 80 });
    click(session, 40, 80);
    drag(session, { x: 40, y: 80 }, { x: 40, y: 100 });
    expect(session.pathState).toBe("ended");
    const nodes = session.pathMarks?.nodes;
    const ink = session.placedStrokes;
    session.clear();
    expect(session.placing).toBe(false);
    expect(session.document.strokes).toEqual([]);
    expect(session.canUndo).toBe(true);
    expect(session.undo()).toBe(true);
    expect(session.document.strokes).toEqual(polygon);
    expect(session.pathState).toBe("ended");
    expect(session.pathMarks?.nodes).toEqual(nodes);
    expect(session.placedStrokes).toEqual(ink);
    expect(session.undoCorner()).toBe(true);
    expect(session.pathMarks?.nodes.at(-1)).toMatchObject({ x: 40, y: 80 });
    // Undo took back Clear's step with it: made ink, the path is the next
    // step to take back, and then the polygon.
    session.end();
    expect(session.document.strokes).toHaveLength(2);
    expect(session.undo()).toBe(true);
    expect(session.document.strokes).toEqual(polygon);
    expect(session.undo()).toBe(true);
    expect(session.document.strokes).toEqual([]);
    // A shape that Esc dropped stays for Undo when Clear has nothing to take
    // away, as nothing else changed; over a drawing, Clear forgets it, as any
    // change to the drawing does.
    const dropped = sessionOf(emptyDocument);
    dropped.shape = "polygon";
    click(dropped, 10, 20);
    click(dropped, 40, 20);
    dropped.drop();
    dropped.clear();
    expect(dropped.undo()).toBe(true);
    expect(dropped.placedStrokes).toEqual(corners);
  });

  it("loses only what a cancelled press did, never the shape it was placing or adjusting", () => {
    const session = sessionOf(emptyDocument);
    session.shape = "path";
    click(session, 10, 20);
    click(session, 40, 20);
    // A point placed by the press goes, and the path stays.
    session.begin({ x: 70, y: 20 });
    session.cancelPress();
    session.end({ x: 70, y: 20 });
    expect(session.pathMarks?.nodes).toHaveLength(2);
    expect(session.pathState).toBe("placing");
    click(session, 40, 20);
    expect(session.pathState).toBe("ended");
    // A drag of a point while it waits goes back to before the press.
    session.begin({ x: 40, y: 20 });
    session.extend([{ x: 40, y: 50 }]);
    session.cancelPress();
    expect(session.pathMarks?.nodes.at(-1)).toMatchObject({ x: 40, y: 20 });
    expect(session.pathState).toBe("ended");
    // A cancel with nothing pressed changes nothing.
    session.cancelPress();
    expect(session.pathState).toBe("ended");
    expect(session.pathMarks?.nodes).toHaveLength(2);
    session.end();
    // A path's first press is all of it.
    session.begin({ x: 10, y: 60 });
    session.cancelPress();
    expect(session.placing).toBe(false);
    // A polygon keeps its corners at a later press, which only shows where
    // the next goes, and goes at its first.
    session.shape = "polygon";
    click(session, 10, 60);
    click(session, 40, 60);
    session.begin({ x: 60, y: 60 });
    session.cancelPress();
    expect(session.placedStrokes[0]?.points).toEqual([160, 960, 640, 960]);
    session.end();
    session.begin({ x: 10, y: 90 });
    session.cancelPress();
    expect(session.placing).toBe(false);
    // A stroke being dragged goes, as before.
    session.shape = "free";
    session.begin({ x: 10, y: 20 });
    session.extend([{ x: 30, y: 20 }]);
    session.cancelPress();
    expect(session.drawing).toBe(false);
    expect(session.document.strokes).toHaveLength(2);
  });
});
