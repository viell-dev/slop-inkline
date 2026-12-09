import { describe, expect, it } from "vitest";
import {
  measuredAlone,
  missesDrawing,
  surfaceScale,
  toMeasureAlone,
} from "../../../src/editor/view.ts";
import type { Stroke } from "../../../src/format/record.ts";
import { addedStrokes } from "../../../src/ink/document.ts";

const pen: Stroke = { tool: "pen", size: 192, points: [0, 0, 160, 0] };
const fill: Stroke = {
  tool: "eraser",
  points: [0, 0, 160, 0, 80, 160, 0, 0],
  kind: "fill",
};
const sides: Stroke = {
  tool: "eraser",
  size: 192,
  points: [0, 0, 160, 0, 80, 160, 0, 0],
  kind: "polygon",
};
const png = new Uint8Array([1, 2, 3]);

describe("surfaceScale", () => {
  // How much of a drawing up to 3.5 em wide the usual view shows at least,
  // and Zoom of any drawing, in document pixels.
  const usual = { most: 1, least: 576 };
  const zoomed = { most: 2, least: 288 };
  const tall = Number.POSITIVE_INFINITY;

  it("shows a drawing at its own size at most, and twice that with Zoom", () => {
    for (const width of [576, 803, 1600, 3840]) {
      expect(surfaceScale({ width, height: tall }, usual)).toBe(1);
      expect(surfaceScale({ width, height: tall }, zoomed)).toBe(2);
    }
  });

  it("shows it smaller where the line box would not fit the height, however wide the room", () => {
    for (const width of [803, 3840]) {
      expect(surfaceScale({ width, height: 144 }, usual)).toBe(0.75);
      expect(surfaceScale({ width, height: 288 }, zoomed)).toBe(1.5);
      // With less height than the usual view is tall, Zoom makes no odds.
      expect(surfaceScale({ width, height: 144 }, zoomed)).toBe(0.75);
    }
  });

  it("shows it smaller where the width would show less than the least across", () => {
    expect(surfaceScale({ width: 432, height: tall }, usual)).toBe(0.75);
    expect(surfaceScale({ width: 432, height: tall }, zoomed)).toBe(1.5);
    // All of a wider drawing, as on opening and after Fit.
    expect(
      surfaceScale({ width: 1600, height: tall }, { most: 1, least: 2000 }),
    ).toBe(0.8);
  });

  it("is never smaller with Zoom than without", () => {
    for (const width of [100, 300, 576, 1200]) {
      for (const height of [20, 192, 300, 900]) {
        expect(surfaceScale({ width, height }, zoomed)).toBeGreaterThanOrEqual(
          surfaceScale({ width, height }, usual),
        );
      }
    }
  });
});

describe("toMeasureAlone", () => {
  const penFill: Stroke = { ...fill, tool: "pen" };
  const penSides: Stroke = { ...sides, tool: "pen" };

  it("measures a pen stroke, or a filled shape's two, each alone", () => {
    expect(measuredAlone).toBe(2);
    expect(
      toMeasureAlone(addedStrokes({ strokes: [] }, { strokes: [pen] })),
    ).toEqual([pen]);
    expect(
      toMeasureAlone(
        addedStrokes({ strokes: [pen] }, { strokes: [pen, penFill, penSides] }),
      ),
    ).toEqual([penFill, penSides]);
  });

  it("measures everything again for the eraser's, or for any other change", () => {
    expect(
      toMeasureAlone(
        addedStrokes({ strokes: [pen] }, { strokes: [pen, fill, sides] }),
      ),
    ).toBeUndefined();
    expect(toMeasureAlone(undefined)).toBeUndefined();
  });

  it("measures everything again for a draft of many strokes restored over a picture alone", () => {
    // A symbol that is only its base layer, then a pen-only draft of 500
    // strokes put over it in one step: one full measurement, not 500.
    const layer = { x: 0, y: 0, width: 16, height: 16, png };
    const restored = Array.from({ length: 500 }, (_, index): Stroke => ({
      ...pen,
      points: [index * 16, 0, index * 16 + 160, 0],
    }));
    const added = addedStrokes(
      { strokes: [], base: layer },
      { strokes: restored, base: layer },
    );
    expect(added).toHaveLength(500);
    expect(toMeasureAlone(added)).toBeUndefined();
    // So is a frame that finds three pen strokes together.
    expect(toMeasureAlone([pen, penFill, penSides])).toBeUndefined();
  });
});

describe("missesDrawing", () => {
  // 288 pixels of the drawing, from 144 to 432: what Zoom shows about the
  // middle of a new symbol's usual view, where the window allows it.
  const view = { left: 144, right: 432 };
  /** A sixteenth of a pixel, the finest step of a stroke's points. */
  const step = 1 / 16;

  it("leaves a view that shows the whole drawing, up to its edges", () => {
    expect(missesDrawing(view, { left: 200, right: 300 })).toBe(false);
    expect(missesDrawing(view, { left: 144, right: 200 })).toBe(false);
    expect(missesDrawing(view, { left: 300, right: 432 })).toBe(false);
    expect(missesDrawing(view, view)).toBe(false);
  });

  it("moves a view that shows none of the drawing, however wide it is", () => {
    expect(missesDrawing(view, { left: 20, right: 90 })).toBe(true);
    expect(missesDrawing(view, { left: 500, right: 560 })).toBe(true);
    // Up to an edge from outside, which shows nothing of it.
    expect(missesDrawing(view, { left: 20, right: 144 })).toBe(true);
    expect(missesDrawing(view, { left: 432, right: 500 })).toBe(true);
    expect(missesDrawing(view, { left: -1000, right: 144 })).toBe(true);
  });

  it("moves a view that cuts a drawing it has room for, by any part of a pixel", () => {
    // A sliver in view, as of a symbol drawn at the left (#541).
    expect(missesDrawing(view, { left: 50, right: 150 })).toBe(true);
    expect(missesDrawing(view, { left: 144 - step, right: 200 })).toBe(true);
    expect(missesDrawing(view, { left: 300, right: 432 + step })).toBe(true);
    // Exactly as wide as the view.
    expect(missesDrawing(view, { left: 144 + step, right: 432 + step })).toBe(
      true,
    );
  });

  it("leaves a view that cuts a drawing wider than itself, which no view shows whole", () => {
    expect(missesDrawing(view, { left: 144 - step, right: 432 })).toBe(false);
    expect(missesDrawing(view, { left: 20, right: 440 })).toBe(false);
    expect(missesDrawing(view, { left: 0, right: 576 })).toBe(false);
  });
});
