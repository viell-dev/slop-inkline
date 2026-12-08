import { describe, expect, it } from "vitest";
import { ringDiameter } from "../e2e/support/ring.ts";

/** Samples across and down each pixel, for the area a shape covers there. */
const samples = 8;

/**
 * A brush cursor as geometry alone says it looks, not as the editor paints
 * it: a ring one CSS pixel wide whose middle is `diameter` CSS pixels
 * across, and a dot one CSS pixel round, at `ratio` device pixels to a CSS
 * pixel. Each pixel's alpha is the share of its area they cover, in 8 bits,
 * and its colour is left black.
 */
function idealRing(
  diameter: number,
  ratio: number,
): { bitmap: Uint8ClampedArray; side: number } {
  const side = 2 * Math.ceil((diameter / 2 + 2) * ratio);
  const middle = side / 2;
  const radius = (diameter * ratio) / 2;
  const half = ratio / 2;
  const covered = (x: number, y: number): boolean => {
    const distance = Math.hypot(x - middle, y - middle);
    return Math.abs(distance - radius) <= half || distance <= ratio;
  };
  const bitmap = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      // A pixel more than a pixel from both shapes covers none of them.
      const distance = Math.hypot(x + 0.5 - middle, y + 0.5 - middle);
      if (Math.abs(distance - radius) > half + 1 && distance > ratio + 1) {
        continue;
      }
      let inside = 0;
      for (let j = 0; j < samples; j++) {
        for (let i = 0; i < samples; i++) {
          if (covered(x + (i + 0.5) / samples, y + (j + 0.5) / samples)) {
            inside++;
          }
        }
      }
      bitmap[(y * side + x) * 4 + 3] = Math.round(
        (255 * inside) / samples ** 2,
      );
    }
  }
  return { bitmap, side };
}

describe("ringDiameter", () => {
  // The page zooms the brush cursor's test uses, and 3, with rings from 7
  // CSS pixels, under the smallest the end-to-end tests measure, to 40. The
  // step is no simple fraction of a pixel, so the rings fall across pixels at
  // many offsets.
  it("reads a ring within 0.15 CSS pixels at every density", () => {
    for (const ratio of [0.8, 1, 1.25, 1.5, 2, 3]) {
      for (let diameter = 7; diameter <= 40; diameter += 0.37) {
        const { bitmap, side } = idealRing(diameter, ratio);
        const read = ringDiameter(bitmap, side, ratio);
        expect({
          ratio,
          diameter,
          close: Math.abs(read - diameter) < 0.15,
        }).toEqual({ ratio, diameter, close: true });
      }
    }
  });

  it("refuses a bitmap with no ring", () => {
    expect(() =>
      ringDiameter(new Uint8ClampedArray(16 * 16 * 4), 16, 1),
    ).toThrow("no ring in the bitmap");
  });
});
