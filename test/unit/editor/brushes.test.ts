import { describe, expect, it } from "vitest";
import {
  brushWidths,
  defaultBrushWidth,
  legacyBrushWidths,
  nearestBrushWidth,
  typedBrushWidth,
} from "../../../src/editor/brushes.ts";
import { limits, unitsPerPixel } from "../../../src/format/record.ts";

describe("brushWidths", () => {
  it("runs from 6 to 24 drawing pixels, a pixel apart from 8 to 16", () => {
    expect(brushWidths).toEqual([
      6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 21, 24,
    ]);
  });

  it("is thinnest first, in whole pixels that a stroke records exactly", () => {
    brushWidths.forEach((width, index) => {
      expect(Number.isInteger(width)).toBe(true);
      expect(width).toBeGreaterThan(brushWidths[index - 1] ?? 0);
      // A stroke records its size as a whole number of sixteenths of a
      // pixel, from 1 to the format's limit, so every width is saved as it
      // is, in the file format as it stands.
      expect(unitsPerPixel).toBe(16);
      expect(width * unitsPerPixel).toBeGreaterThanOrEqual(1);
      expect(width * unitsPerPixel).toBeLessThanOrEqual(limits.strokeSize);
    });
  });

  it("holds the default and the four sizes before it", () => {
    expect(brushWidths).toContain(defaultBrushWidth);
    expect(defaultBrushWidth).toBe(11);
    // S, M, L, and XL, by the positions the old setting stored.
    expect(legacyBrushWidths).toEqual([6, 12, 18, 24]);
    for (const width of legacyBrushWidths) expect(brushWidths).toContain(width);
  });
});

describe("nearestBrushWidth", () => {
  it("keeps a width on the scale", () => {
    for (const width of brushWidths) {
      expect(nearestBrushWidth(width)).toBe(width);
    }
  });

  it("goes to the nearest width, and the thicker of two as near", () => {
    expect(nearestBrushWidth(7)).toBe(8);
    expect(nearestBrushWidth(6.9)).toBe(6);
    expect(nearestBrushWidth(12.4)).toBe(12);
    expect(nearestBrushWidth(12.5)).toBe(13);
    expect(nearestBrushWidth(17)).toBe(18);
    expect(nearestBrushWidth(19.4)).toBe(18);
    expect(nearestBrushWidth(19.5)).toBe(21);
    expect(nearestBrushWidth(22.5)).toBe(24);
  });

  it("goes to the nearer end beyond the scale", () => {
    expect(nearestBrushWidth(0)).toBe(6);
    expect(nearestBrushWidth(-40)).toBe(6);
    expect(nearestBrushWidth(25)).toBe(24);
    expect(nearestBrushWidth(1e9)).toBe(24);
  });
});

describe("typedBrushWidth", () => {
  it("reads a typed number as the width it comes to", () => {
    expect(typedBrushWidth("12")).toBe(12);
    expect(typedBrushWidth(" 17 ")).toBe(18);
    expect(typedBrushWidth("9.5")).toBe(10);
    expect(typedBrushWidth("100")).toBe(24);
    expect(typedBrushWidth("1")).toBe(6);
    expect(typedBrushWidth("0")).toBe(6);
  });

  it("reads nothing from text that is not a number", () => {
    for (const text of ["", "   ", "big", "12px", "M", "NaN", "Infinity"]) {
      expect(typedBrushWidth(text), text).toBeUndefined();
    }
  });
});
