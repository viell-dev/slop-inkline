import { describe, expect, it } from "vitest";
import { brushWidths } from "../../../src/editor/brushes.ts";
import { rectangleLine } from "../../../src/editor/rectangle.ts";
import { unitsPerPixel, type Stroke } from "../../../src/format/record.ts";
import { strokeShape } from "../../../src/ink/outline.ts";

/** The corners of what a line through `points` fills, in pixels. */
function inkCorners(
  points: readonly number[],
  width: number,
): (readonly [number, number])[] {
  const stroke: Stroke = {
    tool: "pen",
    size: width * unitsPerPixel,
    points,
    kind: "polygon",
  };
  const shape = strokeShape(stroke);
  if (shape.kind !== "pieces") throw new Error("not straight-sided");
  return shape.pieces.flat();
}

describe("rectangleLine", () => {
  it("goes through the box's corners, from the one the drag started on and back to it, whichever way it went", () => {
    const from = { x: 40, y: 40 };
    for (const [x, y] of [
      [70, 60],
      [10, 60],
      [10, 20],
      [70, 20],
    ] as const) {
      const { points, polygon } = rectangleLine(from, { x, y }, false);
      expect(polygon).toBe(true);
      expect(points.map((value) => value / unitsPerPixel)).toEqual(
        [
          [40, 40],
          [x, 40],
          [x, y],
          [40, y],
          [40, 40],
        ].flat(),
      );
    }
  });

  it("is a square towards the pointer, as wide as the box's longer side, to the unit", () => {
    // Places between units, where rounding each corner by itself would leave
    // some sides a unit longer than others.
    const from = { x: 40.03, y: 40.01 };
    for (const [x, y, across, down] of [
      [70.05, 45, 1, 1],
      [35, 9.97, -1, -1],
      [70.05, 35, 1, -1],
      [35, 70.05, -1, 1],
    ] as const) {
      const { points } = rectangleLine(from, { x, y }, true);
      const [x0 = 0, y0 = 0, , , x1 = 0, y1 = 0] = points;
      const side = Math.max(
        Math.abs(Math.round(x * 16) - x0),
        Math.abs(Math.round(y * 16) - y0),
      );
      expect([x1 - x0, y1 - y0]).toEqual([side * across, side * down]);
    }
  });

  it("is an open line along a box with no width or no height, and a corner alone for a tap", () => {
    const from = { x: 40, y: 40 };
    const points = (x: number, y: number): number[] =>
      rectangleLine(from, { x, y }, false).points;
    expect(points(40, 60)).toEqual([640, 640, 640, 960]);
    expect(points(10, 40)).toEqual([640, 640, 160, 640]);
    expect(points(40, 40)).toEqual([640, 640]);
    // As it is once rounded to units, so that no corner is there twice.
    expect(points(40.02, 60)).toEqual([640, 640, 640, 960]);
    expect(points(40.02, 39.98)).toEqual([640, 640]);
  });

  it("is inked to half the brush past its box, with sharp corners, at every size, also with no width or no height", () => {
    const sizes = [0, 1 / 16, 1 / 2, 3, 8, 24, 60];
    for (const width of brushWidths) {
      for (const across of sizes) {
        for (const down of sizes) {
          const to = { x: 100 - across, y: 100 + down };
          const { points } = rectangleLine({ x: 100, y: 100 }, to, false);
          const ink = inkCorners(points, width);
          const half = width / 2;
          const [left, right] = [100 - across - half, 100 + half];
          const [top, bottom] = [100 - half, 100 + down + half];
          const size = `${String(width)}: ${String(across)} by ${String(down)}`;
          // Nothing reaches further, and all four corners are sharp.
          for (const [x, y] of ink) {
            expect(x, size).toBeGreaterThan(left - 1e-9);
            expect(x, size).toBeLessThan(right + 1e-9);
            expect(y, size).toBeGreaterThan(top - 1e-9);
            expect(y, size).toBeLessThan(bottom + 1e-9);
          }
          for (const [x, y] of [
            [left, top],
            [right, top],
            [right, bottom],
            [left, bottom],
          ] as const) {
            const nearest = Math.min(
              ...ink.map(([at, to]) => Math.hypot(at - x, to - y)),
            );
            expect(nearest, size).toBeLessThan(1e-9);
          }
        }
      }
    }
  });
});
