import { describe, expect, it } from "vitest";
import { brushWidths } from "../../../src/editor/brushes.ts";
import { ellipseLine, ellipseTolerance } from "../../../src/editor/ellipse.ts";
import { gridOriginOf, plainGrid } from "../../../src/editor/grid.ts";
import type { InputPoint } from "../../../src/editor/pointer.ts";
import {
  DrawingSession,
  enclosesArea,
  type Shape,
} from "../../../src/editor/session.ts";
import {
  parseRecord,
  serializeRecord,
  unitsPerPixel,
  type Stroke,
  type Tool,
} from "../../../src/format/record.ts";
import { emptyDocument, toUnits } from "../../../src/ink/document.ts";

const boxShapes = ["ellipse", "rectangle"] as const;
const placedShapes = ["polygon", "path"] as const;
const tools = ["pen", "eraser"] as const;

interface Choices {
  readonly tool?: Tool;
  readonly width?: number;
  readonly snap?: boolean;
  readonly fill?: boolean;
  readonly fillOnly?: boolean;
}

/** A session about to draw `shape` as its fill alone. */
function filling(
  shape: Shape,
  {
    tool = "pen",
    width = 12,
    snap = false,
    fill = true,
    fillOnly = true,
  }: Choices = {},
): DrawingSession {
  const session = new DrawingSession(emptyDocument);
  session.shape = shape;
  session.tool = tool;
  session.width = width;
  session.snap = snap;
  session.fill = fill;
  session.fillOnly = fillOnly;
  return session;
}

/** A point, from its coordinates. */
function at([x, y]: readonly [number, number]): InputPoint {
  return { x, y };
}

/** Clicks each of `points` in turn. Returns what the last release did. */
function click(
  session: DrawingSession,
  ...points: readonly (readonly [number, number])[]
): boolean {
  let left = true;
  for (const point of points) {
    session.begin(at(point));
    left = session.end(at(point));
  }
  return left;
}

/** `points`, in pixels, as a fill's in units. */
function units(...points: readonly (readonly [number, number])[]): number[] {
  return points.flat().map(toUnits);
}

/** How far a stroke's points reach, in pixels. */
function reach(stroke: Stroke | undefined): readonly number[] {
  const points = stroke?.points ?? [];
  const xs = points.filter((_, index) => index % 2 === 0);
  const ys = points.filter((_, index) => index % 2 === 1);
  return [
    Math.min(...xs),
    Math.min(...ys),
    Math.max(...xs),
    Math.max(...ys),
  ].map((value) => value / unitsPerPixel);
}

describe("enclosesArea", () => {
  it("is for three points or more that are not all on one line", () => {
    expect(enclosesArea([])).toBe(false);
    expect(enclosesArea([5, 5])).toBe(false);
    expect(enclosesArea([5, 5, 9, 9])).toBe(false);
    expect(enclosesArea([5, 5, 9, 9, 5, 5])).toBe(false);
    expect(enclosesArea([5, 5, 7, 6, 9, 7, 1, 3])).toBe(false);
    expect(enclosesArea([5, 5, 5, 5, 9, 5, 5, 9])).toBe(true);
    // A bow tie, whose two halves go round opposite ways.
    expect(enclosesArea([0, 0, 10, 0, 0, 10, 10, 10])).toBe(true);
  });

  it("is not for points that rounding to units put beside their line", () => {
    for (let degrees = 0; degrees < 360; degrees += 7) {
      const angle = (degrees * Math.PI) / 180;
      // Started in the middle, so that its ends are none of its first points.
      const points = [0, 90.3, -71.7, 13.1, -40.9].flatMap((along) => [
        toUnits(50.3 + along * Math.cos(angle)),
        toUnits(60.7 + along * Math.sin(angle)),
      ]);
      expect({ degrees, area: enclosesArea(points) }).toEqual({
        degrees,
        area: false,
      });
    }
    // An eighth of a pixel high, which is more than rounding can do.
    expect(enclosesArea([0, 0, 900, 0, 450, 2])).toBe(true);
  });
});

describe("a shape dragged with Fill only", () => {
  for (const shape of boxShapes) {
    it(`is one fill exactly across the box, for ${shape}, with the pen and the eraser, whatever the brush, as it shows and as one step`, () => {
      for (const tool of tools) {
        const fills = brushWidths.map((width) => {
          const session = filling(shape, { tool, width });
          session.begin({ x: 30, y: 40 });
          session.extend([{ x: 90, y: 100 }]);
          session.extend([{ x: 70, y: 60 }]);
          const shown = session.activeStrokes;
          expect(session.emptyShape).toBeUndefined();
          expect(session.end({ x: 70, y: 60 })).toBe(true);
          const { strokes } = session.document;
          expect(strokes).toEqual(shown);
          const [fill] = strokes;
          expect(strokes).toHaveLength(1);
          expect(fill).toMatchObject({ tool, kind: "fill" });
          expect(fill).not.toHaveProperty("size");
          expect(reach(fill)).toEqual([30, 40, 70, 60]);
          session.undo();
          expect(session.document.strokes).toEqual([]);
          return fill;
        });
        expect(new Set(fills.map((fill) => JSON.stringify(fill))).size).toBe(1);
      }
    });

    it(`leaves nothing of ${shape} in a box with no width or no height, and shows where it is`, () => {
      for (const to of [
        { x: 30, y: 40 },
        { x: 70, y: 40 },
        { x: 30, y: 60 },
      ]) {
        const session = filling(shape);
        session.begin({ x: 30, y: 40 });
        session.extend([to]);
        expect(session.activeStrokes).toEqual([]);
        const shown = session.emptyShape ?? [];
        expect(shown.length).toBeGreaterThanOrEqual(2);
        expect(shown.slice(0, 2)).toEqual(units([30, 40]));
        expect(shown.slice(-2)).toEqual(toUnitsOf(to));
        expect(session.end(to)).toBe(false);
        expect(session.document.strokes).toEqual([]);
        expect(session.canUndo).toBe(false);
        expect(session.dirty).toBe(false);
      }
    });
  }

  /** `point` in units. */
  function toUnitsOf({ x, y }: InputPoint): number[] {
    return units([x, y]);
  }

  it("is a circle or a square with Shift", () => {
    for (const shape of boxShapes) {
      const session = filling(shape);
      session.begin({ x: 30, y: 40 }, true);
      session.extend([{ x: 70, y: 60 }], true);
      session.end({ x: 70, y: 60 });
      expect(reach(session.document.strokes[0])).toEqual([30, 40, 70, 80]);
    }
  });

  it("keeps an ellipse within the tolerance of a true one, however small or flat, and inside its box", () => {
    for (const [width, height] of [
      [1, 1],
      [4, 4],
      [16, 16],
      [60, 60],
      [180, 180],
      [180, 4],
      [3, 120],
      [300, 1],
    ] as const) {
      const { points, polygon } = ellipseLine(
        { x: 0, y: 0 },
        { x: width, y: height },
        false,
        0,
      );
      expect(polygon).toBe(true);
      expect(reach({ tool: "pen", kind: "fill", points })).toEqual([
        0,
        0,
        width,
        height,
      ]);
      // The middle of each side, where it lies farthest inside, scaled so that
      // the ellipse is a circle of the longer radius.
      const long = Math.max(width, height) / 2;
      const away = (x: number, y: number): number =>
        long *
        Math.abs(1 - Math.hypot((2 * x) / width - 1, (2 * y) / height - 1));
      const scale = (2 * long) / Math.min(width, height);
      const rounding = (Math.SQRT1_2 / unitsPerPixel) * scale;
      for (let index = 0; index + 3 < points.length; index += 2) {
        const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = points
          .slice(index, index + 4)
          .map((value) => value / unitsPerPixel);
        expect(away((x0 + x1) / 2, (y0 + y1) / 2)).toBeLessThanOrEqual(
          ellipseTolerance + rounding,
        );
      }
    }
  });
});

describe("a polygon or path placed with Fill only", () => {
  const corners = [
    [30, 40],
    [90, 40],
    [90, 100],
    [40, 120],
  ] as const;

  for (const shape of placedShapes) {
    for (const tool of tools) {
      it(`shows at each step of placing a ${shape} what a click there and then ending it keeps, with the ${tool}`, () => {
        for (let placed = 1; placed < corners.length; placed++) {
          const session = filling(shape, { tool });
          click(session, ...corners.slice(0, placed));
          const next = corners[placed] ?? [0, 0];
          session.extend([at(next)]);
          const shown = session.activeStrokes;
          const empty = session.emptyShape;
          click(session, next);
          expect(session.placedStrokes).toEqual(shown);
          expect(session.end()).toBe(placed >= 2);
          expect(session.document.strokes).toEqual(shown);
          // One fill, of its tool, once there are three points.
          expect(shown.map(({ kind }) => kind)).toEqual(
            placed >= 2 ? ["fill"] : [],
          );
          for (const stroke of shown) expect(stroke.tool).toBe(tool);
          if (placed >= 2) expect(empty).toBeUndefined();
          else expect(empty?.slice(0, 2)).toEqual(units([30, 40]));
        }
      });
    }

    it(`is the same fill whatever the brush, for a ${shape}`, () => {
      const fills = brushWidths.map((width) => {
        const session = filling(shape, { width });
        click(session, ...corners);
        session.end();
        return session.document.strokes;
      });
      for (const fill of fills) expect(fill).toEqual(fills[0]);
      expect(fills[0]).toMatchObject([{ tool: "pen", kind: "fill" }]);
    });

    it(`fills the points placed when a ${shape} ends open, by a click on its last or without one, and all of it when it closes`, () => {
      const clicked = filling(shape);
      click(clicked, ...corners);
      clicked.extend([at(corners[3])]);
      const last = clicked.activeStrokes;
      click(clicked, corners[3]);
      if (shape === "path") clicked.end();
      expect(clicked.document.strokes).toEqual(last);

      const entered = filling(shape);
      click(entered, ...corners);
      // Wherever the pointer went meanwhile.
      entered.extend([{ x: 150, y: 150 }]);
      entered.end();
      expect(entered.document.strokes).toEqual(last);

      const closed = filling(shape);
      click(closed, ...corners);
      closed.extend([at(corners[0])]);
      const whole = closed.activeStrokes;
      click(closed, corners[0]);
      if (shape === "path") closed.end();
      expect(closed.document.strokes).toEqual(whole);
      expect(closed.document.strokes).toHaveLength(1);
      // The same area: the side back to the first point is the fill's own.
      expect(reach(closed.document.strokes[0])).toEqual(reach(last[0]));
      expect(closed.document.strokes[0]?.points.slice(-2)).toEqual(
        units(corners[0]),
      );
      closed.undo();
      expect(closed.document.strokes).toEqual([]);
    });

    it(`keeps no ink of a ${shape} with one or two points, or with all on one line, and Undo brings it back`, () => {
      for (const points of [
        [[30, 40]],
        [
          [30, 40],
          [90, 40],
        ],
        [
          [30, 40],
          [90, 40],
          [60, 40],
        ],
        // Slanted, where rounding to units puts points beside their line.
        [
          [32, 48],
          [96, 80],
        ],
        [
          [32, 48],
          [53.33, 61.31],
          [74.66, 74.62],
        ],
      ] as const) {
        const session = filling(shape);
        click(session, ...points);
        expect(session.emptyShape).toBeDefined();
        expect(session.placedStrokes).toEqual([]);
        expect(session.end()).toBe(false);
        expect(session.placing).toBe(false);
        expect(session.document.strokes).toEqual([]);
        expect(session.dirty).toBe(false);
        expect(session.undo()).toBe(true);
        expect(session.placing).toBe(true);
        // It goes on from where it was.
        click(session, [60, 120], [20, 110]);
        session.end();
        expect(session.document.strokes).toHaveLength(1);
      }
    });

    it(`gives a ${shape}'s first and last point a small reach, whatever the brush, and no reach of a circle that does not show`, () => {
      const filled = filling(shape, { width: 24 });
      click(filled, ...corners);
      filled.markReach = 2;
      // Within the brush's circle of both, and of no point.
      click(filled, [38, 40], [40, 46]);
      expect(filled.placedStrokes[0]?.points.slice(-2)).toEqual(
        units([40, 46]),
      );
      click(filled, [33, 40]);
      if (shape === "path") expect(filled.pathState).toBe("closed");
      else expect(filled.placing).toBe(false);
      // With its line, the same click closes it.
      const lined = filling(shape, { width: 24, fillOnly: false });
      click(lined, ...corners, [38, 40]);
      if (shape === "path") expect(lined.pathState).toBe("closed");
      else expect(lined.placing).toBe(false);
    });
  }

  it("says that a click that ends or closes a polygon with no area kept nothing", () => {
    const ended = filling("polygon");
    expect(click(ended, [30, 40], [30, 40])).toBe(false);
    const closed = filling("polygon");
    expect(click(closed, [30, 40], [60, 40], [90, 40], [30, 40])).toBe(false);
    // The corner that closed it is not one of those Undo brings back.
    closed.undo();
    expect(closed.emptyShape).toEqual(units([30, 40], [60, 40], [90, 40]));
  });

  it("fills a path's curves through the points its line would go along", () => {
    const strokes = [true, false].map((fillOnly) => {
      const session = filling("path", { fillOnly });
      session.begin({ x: 30, y: 80 });
      session.end({ x: 30, y: 50 });
      session.begin({ x: 90, y: 80 });
      session.end({ x: 90, y: 110 });
      click(session, [30, 80]);
      session.end();
      return session.document.strokes;
    });
    const [alone, lined] = strokes;
    expect(alone).toHaveLength(1);
    expect(alone?.[0]).toEqual(lined?.[0]);
  });
});

describe("turning Fill only on and off", () => {
  it("does nothing to a shape not filled, or to a freehand stroke", () => {
    for (const shape of boxShapes) {
      const [line, plain] = [true, false].map((fillOnly) => {
        const session = filling(shape, { fill: false, fillOnly });
        expect(session.fillsAlone).toBe(false);
        session.begin({ x: 30, y: 40 });
        session.end({ x: 70, y: 60 });
        return session.document.strokes;
      });
      expect(line).toEqual(plain);
      expect(line?.[0]?.kind).toBe("polygon");
    }
    const session = filling("free");
    expect(session.fillsAlone).toBe(false);
    session.begin({ x: 30, y: 40 });
    expect(session.end({ x: 70, y: 60 })).toBe(true);
    expect(session.document.strokes[0]).not.toHaveProperty("kind");
  });

  it("changes the whole shape at once while it is dragged or placed, as if it had been chosen first", () => {
    for (const shape of [...boxShapes, ...placedShapes]) {
      /** Draws the shape up to where the pointer last is. */
      const draw = (session: DrawingSession): void => {
        if (shape === "polygon" || shape === "path") {
          click(session, [30, 40], [60, 40], [60, 52]);
          // On the first point for a brush of 24, and not for a fill alone.
          session.extend([{ x: 38, y: 42 }]);
        } else {
          session.begin({ x: 30, y: 40 });
          // Small enough for the brush to shape an ellipse's line.
          session.extend([{ x: 44, y: 43 }]);
        }
      };
      for (const fillOnly of [true, false]) {
        const before = filling(shape, { width: 24, fillOnly });
        draw(before);
        const meanwhile = filling(shape, { width: 24, fillOnly: !fillOnly });
        draw(meanwhile);
        meanwhile.fillOnly = fillOnly;
        expect(meanwhile.activeStrokes).toEqual(before.activeStrokes);
        before.end();
        meanwhile.end();
        expect(meanwhile.document).toEqual(before.document);
      }
    }
  });
});

describe("a fill alone in a file", () => {
  it("is a record that reads back the same, for every shape", () => {
    for (const shape of [...boxShapes, ...placedShapes]) {
      const session = filling(shape);
      if (shape === "polygon" || shape === "path") {
        click(session, [30, 40], [90, 40], [60, 90]);
        session.end();
      } else {
        session.begin({ x: 30, y: 40 });
        session.end({ x: 70, y: 60 });
      }
      const { strokes } = session.document;
      const record = { width: 120, height: 192, strokes };
      const read = parseRecord(serializeRecord(record));
      expect(read).toMatchObject({ ok: true });
      expect(JSON.stringify(read)).toContain(JSON.stringify(strokes));
    }
  });

  it("lines the grid up again by corners that Snap put on it, as a line through them does", () => {
    const { spacing } = plainGrid;
    for (const shape of ["rectangle", ...placedShapes] as const) {
      for (const fillOnly of [true, false]) {
        const session = filling(shape, { snap: true, fillOnly });
        if (shape === "rectangle") {
          session.begin({ x: 33, y: 47 });
          session.end({ x: 63, y: 97 });
        } else {
          click(session, [33, 47], [63, 47], [63, 97]);
          session.end();
        }
        // As a save, which crops to whole pixels, moves it.
        const moved = session.document.strokes.map((stroke) => ({
          ...stroke,
          points: stroke.points.map((value, index) =>
            index % 2 === 0 ? value - toUnits(5) : value,
          ),
        }));
        expect(gridOriginOf({ strokes: moved })).toBe(spacing - 5);
      }
    }
  });
});
