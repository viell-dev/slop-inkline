import { describe, expect, it } from "vitest";
import {
  measuredAlone,
  missesDrawing,
  roomiest,
  surfaceScale,
  toMeasureAlone,
  zoomScales,
} from "../../../src/editor/ink-view.ts";
import type { Stroke } from "../../../src/format/record.ts";
import { addedStrokes } from "../../../src/ink/document.ts";
import { lineBox } from "../../../src/ink/geometry.ts";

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
  // Twice Zoom's too, as a larger zoom scale follows the same rule.
  for (const least of [...Object.values(zoomScales), 4]) {
    const most = roomiest * least;

    it(`is ${String(most)} at most at a zoom scale of ${String(least)}`, () => {
      for (const height of [most * lineBox.height, Number.POSITIVE_INFINITY]) {
        expect(surfaceScale(least, height)).toBe(most);
      }
    });

    it(`fits the line box to the height from ${String(least)} to ${String(most)}`, () => {
      const between = (least + most) / 2;
      expect(surfaceScale(least, between * lineBox.height)).toBe(between);
    });

    it(`is never smaller than ${String(least)}, however little height there is`, () => {
      for (const height of [least * lineBox.height, 20, 0, -50]) {
        expect(surfaceScale(least, height)).toBe(least);
      }
    });
  }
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
  // 288 pixels of the drawing, from 144 to 432.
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
