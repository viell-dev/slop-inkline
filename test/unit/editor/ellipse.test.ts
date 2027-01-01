import { describe, expect, it } from "vitest";
import { brushWidths } from "../../../src/editor/brushes.ts";
import { ellipseLine, ellipseTolerance } from "../../../src/editor/ellipse.ts";
import { maxGap } from "../../../src/editor/session.ts";
import { unitsPerPixel, type Stroke } from "../../../src/format/record.ts";
import {
  strokeBounds,
  strokeShape,
  type Outline,
} from "../../../src/ink/outline.ts";

/** The points of an ellipse's line, in pixels. */
function pairs(points: readonly number[]): [number, number][] {
  const out: [number, number][] = [];
  for (let at = 0; at + 1 < points.length; at += 2) {
    out.push([
      (points[at] ?? 0) / unitsPerPixel,
      (points[at + 1] ?? 0) / unitsPerPixel,
    ]);
  }
  return out;
}

/** The box that points lie in, in pixels. */
function boxOf(points: readonly number[]): number[] {
  const xs = pairs(points).map(([x]) => x);
  const ys = pairs(points).map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** An ellipse `across` by `down` from (40, 40), unfilled, `width` wide. */
function ellipse(
  across: number,
  down: number,
  width: number,
): { stroke: Stroke; polygon: boolean } {
  const { points, polygon } = ellipseLine(
    { x: 40, y: 40 },
    { x: 40 + across, y: 40 + down },
    false,
    width,
  );
  const line = { tool: "pen" as const, size: width * unitsPerPixel, points };
  return {
    stroke: polygon ? { ...line, kind: "polygon" } : line,
    polygon,
  };
}

/**
 * How far past the edges it should have an ellipse's line is drawn, in pixels,
 * or short of them if less than none: half the brush out from each side of its
 * box, `across` by `down` from (40, 40).
 */
function edgesOff(
  across: number,
  down: number,
  width: number,
): {
  polygon: boolean;
  left: number;
  top: number;
  right: number;
  bottom: number;
} {
  const { stroke, polygon } = ellipse(across, down, width);
  const shape = strokeShape(stroke);
  const edge: (readonly [number, number])[] = [];
  if (shape.kind === "pieces") edge.push(...shape.pieces.flat());
  else if (shape.kind === "smooth") {
    // The edge runs from the middle of one side of the outline to the middle
    // of the next, curved by the corner between them.
    const { outline } = shape;
    outline.forEach(([x, y], index) => {
      const [x0, y0] = outline.at(index - 1) ?? [x, y];
      const [x1, y1] = outline[(index + 1) % outline.length] ?? [x, y];
      edge.push(
        [(x0 + x) / 2, (y0 + y) / 2],
        [(x0 + 6 * x + x1) / 8, (y0 + 6 * y + y1) / 8],
      );
    });
  } else {
    const [x, y] = shape.center;
    const radius = width / 2;
    edge.push([x - radius, y - radius], [x + radius, y + radius]);
  }
  const xs = edge.map(([x]) => x);
  const ys = edge.map(([, y]) => y);
  const half = width / 2;
  return {
    polygon,
    left: 40 - half - Math.min(...xs),
    top: 40 - half - Math.min(...ys),
    right: Math.max(...xs) - (40 + across + half),
    bottom: Math.max(...ys) - (40 + down + half),
  };
}

/** Whether a point is in one of a polygon stroke's pieces, which are convex. */
function inked(pieces: readonly Outline[], x: number, y: number): boolean {
  return pieces.some((piece) =>
    piece.every(([x0, y0], index) => {
      const [x1, y1] = piece[(index + 1) % piece.length] ?? [x0, y0];
      return (x1 - x0) * (y - y0) - (y1 - y0) * (x - x0) >= 0;
    }),
  );
}

describe("ellipseLine", () => {
  it("goes round the box once, clockwise, from the side the drag started on", () => {
    const right = ellipseLine({ x: 10, y: 20 }, { x: 70, y: 40 }, false, 11);
    expect(right.polygon).toBe(true);
    expect(boxOf(right.points)).toEqual([10, 20, 70, 40]);
    expect(right.points.slice(0, 2)).toEqual([160, 480]);
    expect(right.points.slice(-2)).toEqual([160, 480]);
    // Clockwise on screen: up from the left side.
    expect(right.points[3]).toBeLessThan(480);
    // Dragged leftwards, it starts on the right side, where the drag began.
    const left = ellipseLine({ x: 70, y: 20 }, { x: 10, y: 40 }, false, 11);
    expect(boxOf(left.points)).toEqual([10, 20, 70, 40]);
    expect(left.points.slice(0, 2)).toEqual([1120, 480]);
    expect(left.points.slice(-2)).toEqual([1120, 480]);
  });

  it("makes a circle as wide as the box's longer side, towards the pointer", () => {
    const { points } = ellipseLine({ x: 50, y: 50 }, { x: 20, y: 90 }, true, 6);
    expect(boxOf(points)).toEqual([10, 50, 50, 90]);
  });

  it("gives a smooth stroke's dot or straight line for a box without area", () => {
    const at = { x: 5, y: 5 };
    expect(ellipseLine(at, at, false, 11)).toEqual({
      points: [80, 80],
      polygon: false,
    });
    expect(ellipseLine(at, { x: 25, y: 5 }, false, 11)).toEqual({
      points: [80, 80, 400, 80],
      polygon: false,
    });
  });

  it("keeps a smooth stroke's round dot for a box that rounds to a point", () => {
    for (const width of brushWidths) {
      for (const size of [0.01, 0.03, 0.06]) {
        const { stroke, polygon } = ellipse(size, size, width);
        expect(polygon && stroke.points.length < 8).toBe(false);
      }
    }
    expect(ellipse(0.02, 0.02, 6).stroke).toEqual({
      tool: "pen",
      size: 96,
      points: [640, 640],
    });
  });

  it("keeps the line its width all the way round, and its hole, however small the ring (#527)", () => {
    // Off the ellipse by the tolerance, by rounding, and by what rounding
    // turns a corner; each less than this together.
    const slack = ellipseTolerance + 0.1;
    for (const width of brushWidths) {
      const half = width / 2;
      for (const [across, down] of [
        [width + 1, width + 1],
        [width + 4, width + 4],
        [1.5 * width, 1.5 * width],
        [1.5 * width, 2.5 * width],
        [3 * width, 2 * width],
        [180, 150],
      ] as const) {
        const { stroke, polygon } = ellipse(across, down, width);
        const shape = strokeShape(stroke);
        const what = `${String(across)} by ${String(down)} at ${String(width)}`;
        expect(polygon, what).toBe(true);
        if (shape.kind !== "pieces") throw new Error("no polygon");
        const [cx, cy] = [40 + across / 2, 40 + down / 2];
        const [rx, ry] = [across / 2, down / 2];
        const around = Array.from({ length: 720 }, (_, step) => {
          const angle = (step * Math.PI) / 360;
          return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)];
        });
        /** How far a point is from the ellipse, within a hundredth or so. */
        const away = (x: number, y: number): number =>
          Math.min(
            ...around.map(([ex = 0, ey = 0]) => Math.hypot(x - ex, y - ey)),
          );
        for (let step = 0; step < 90; step++) {
          const angle = ((step + 0.37) * Math.PI) / 45;
          // Out from the ellipse along its normal, and in.
          const length = Math.hypot(ry * Math.cos(angle), rx * Math.sin(angle));
          const nx = (ry * Math.cos(angle)) / length;
          const ny = (rx * Math.sin(angle)) / length;
          const place = (out: number): [number, number] => [
            cx + rx * Math.cos(angle) + nx * out,
            cy + ry * Math.sin(angle) + ny * out,
          ];
          for (const out of [half - slack, slack - half, 0]) {
            expect(inked(shape.pieces, ...place(out)), what).toBe(true);
          }
          expect(inked(shape.pieces, ...place(half + slack)), what).toBe(false);
          // In the hole, unless the line's other side is there.
          const inside = place(-half - slack);
          if (away(...inside) >= half + slack - 0.02) {
            expect(inked(shape.pieces, ...inside), what).toBe(false);
          }
        }
        expect(inked(shape.pieces, cx, cy), what).toBe(false);
      }
    }
  });

  it("takes fewer points than a smooth stroke's, about one a pixel", () => {
    for (const width of brushWidths) {
      for (let size = width + 1; size <= 200; size += 7) {
        const { stroke } = ellipse(size, size, width);
        expect(stroke.points.length / 2).toBeLessThan(Math.PI * size);
      }
    }
    const count = (size: number, width: number): number =>
      ellipse(size, size, width).stroke.points.length / 2;
    expect([count(16, 11), count(40, 11), count(120, 11)]).toEqual([
      29, 41, 73,
    ]);
  });

  it("keeps the edges still that a drag does not move (#774)", () => {
    // Each of these was smooth or a polygon by turns, and 4 or 2 pixels apart.
    for (const [across, down] of [
      [8, 8],
      [9, 9],
      [240, 29],
      [240, 30],
      [240, 31],
    ] as const) {
      const off = edgesOff(across, down, 24);
      const what = `${String(across)} by ${String(down)}`;
      expect(off.polygon, what).toBe(true);
      for (const edge of [off.left, off.top, off.right, off.bottom]) {
        expect(Math.abs(edge), what).toBeLessThan(0.2);
      }
    }
  });

  it("moves the edges a drag leaves still under 2.5 pixels in a box wider than the brush, even where it changes back and forth (#774)", () => {
    let changes = 0;
    for (const width of brushWidths) {
      let most = { moved: 0, across: 0, down: 0 };
      // Only one over eight times as long as it is wide is a smooth stroke.
      for (const degrees of [6, 82, 83, 84]) {
        const slope = (degrees * Math.PI) / 180;
        let before: ReturnType<typeof edgesOff> | undefined;
        for (let length = width; length <= 260; length++) {
          const across = Math.round(length * Math.cos(slope));
          const down = Math.round(length * Math.sin(slope));
          if (Math.min(across, down) <= width) continue;
          const now = edgesOff(across, down, width);
          before ??= now;
          const moved = Math.max(
            Math.abs(now.left - before.left),
            Math.abs(now.top - before.top),
          );
          if (moved > most.moved) most = { moved, across, down };
          if (now.polygon !== before.polygon) changes++;
          before = now;
        }
      }
      const what = `${String(most.across)} by ${String(most.down)} at ${String(width)}`;
      expect(most.moved, what).toBeLessThan(2.5);
    }
    expect(changes).toBeGreaterThan(brushWidths.length);
  });

  it("becomes a polygon at one size as a box's shorter side grows, with little change to the edges left still (#774)", () => {
    for (const width of brushWidths) {
      // A circle growing from its top left, and boxes growing down.
      for (const across of [
        undefined,
        width / 4,
        width / 2,
        0.6 * width,
        20,
        40,
        100,
        240,
      ]) {
        const limit = Math.min(across ?? 30, 30);
        let before = edgesOff(across ?? 1 / 16, 1 / 16, width);
        expect(before.polygon).toBe(false);
        let changes = 0;
        for (let down = 0.5; down <= limit; down += 0.5) {
          const now = edgesOff(across ?? down, down, width);
          const moved = Math.max(
            Math.abs(now.left - before.left),
            Math.abs(now.top - before.top),
            across === undefined ? 0 : Math.abs(now.right - before.right),
          );
          const what = `${String(across ?? down)} by ${String(down)} at ${String(width)}`;
          if (now.polygon !== before.polygon) {
            changes++;
            expect(moved, what).toBeLessThan(3.25);
          } else if (now.polygon) expect(moved, what).toBeLessThan(0.5);
          before = now;
        }
        expect(before.polygon).toBe(true);
        expect(changes).toBe(1);
      }
    }
  });

  it("gives a flat box shorter than half the brush a straight line along it, as long as it is", () => {
    const line = (across: number, down: number) =>
      ellipseLine(
        { x: 40, y: 40 },
        { x: 40 + across, y: 40 + down },
        false,
        24,
      );
    // A smooth stroke round it would be a dot, however long it is.
    expect(line(8, 3)).toEqual({
      points: [640, 664, 768, 664],
      polygon: false,
    });
    expect(line(-3, -8)).toEqual({
      points: [616, 640, 616, 512],
      polygon: false,
    });
    expect(Math.abs(edgesOff(8, 3, 24).right)).toBeLessThan(0.25);
  });

  it("gives a very flat ellipse a smooth stroke's points: closed, in its box, and within maxGap", () => {
    for (const width of brushWidths) {
      const { stroke, polygon } = ellipse(400, 4, width);
      expect(polygon).toBe(false);
      expect(boxOf(stroke.points)).toEqual([40, 40, 440, 44]);
      const points = pairs(stroke.points);
      expect(points[0]).toEqual([40, 42]);
      expect(points.at(-1)).toEqual(points[0]);
      for (const [index, [x, y]] of points.entries()) {
        const next = points[index + 1];
        if (next === undefined) continue;
        const gap = Math.hypot(next[0] - x, next[1] - y);
        expect(gap).toBeGreaterThan(0);
        expect(gap).toBeLessThanOrEqual(maxGap);
      }
    }
  });

  it("never lets a corner come to a point past the line's edge, however flat the ellipse", () => {
    // What rounding turns a corner by where the ends bend tightest.
    const overreach = 2 / 3;
    let [polygons, smooth] = [0, 0];
    for (const width of brushWidths) {
      for (const across of [3, 20, 61.3, 140, 400.7]) {
        for (let down = 1 / 16; down < 40; down = down * 1.3 + 1 / 16) {
          const { stroke, polygon } = ellipse(across, down, width);
          if (!polygon) {
            smooth++;
            continue;
          }
          polygons++;
          const bounds = strokeBounds(stroke);
          if (bounds === undefined) throw new Error("no ink");
          const reach = width / 2 + overreach;
          expect(40 - bounds.left).toBeLessThanOrEqual(reach);
          expect(40 - bounds.top).toBeLessThanOrEqual(reach);
          expect(bounds.right - 40 - across).toBeLessThanOrEqual(reach);
          expect(bounds.bottom - 40 - down).toBeLessThanOrEqual(reach);
        }
      }
    }
    expect(polygons).toBeGreaterThan(100);
    expect(smooth).toBeGreaterThan(100);
  });
});
