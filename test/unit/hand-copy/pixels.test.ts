import { describe, expect, it } from "vitest";
import {
  heightShares,
  localMeasurements,
  measureMask,
  narrowestGap,
  pictureMask,
  position,
  shapes,
} from "../../hand-copy/support/pixels.ts";

/** A mask from rows of text: `#` is ink, `+` faint ink, anything else ground. */
function mask(...rows: string[]): { share: number[]; w: number; h: number } {
  const w = rows[0]?.length ?? 0;
  const share = rows.flatMap((row) =>
    Array.from(row, (cell) => (cell === "#" ? 1 : cell === "+" ? 0.3 : 0)),
  );
  return { share, w, h: rows.length };
}

describe("narrowestGap", () => {
  it("finds the shortest run of ground between ink, either way", () => {
    const { share, w, h } = mask(
      "#...#", //
      ".....",
      "#.#..",
    );
    // Between the top and bottom ink of the first column: one row of ground.
    expect(narrowestGap(share, w, h)).toBe(1);
  });

  it("gives null with no ground bounded by ink", () => {
    expect(narrowestGap(mask("##..", "....").share, 4, 2)).toBeNull();
  });
});

describe("shapes", () => {
  it("measures a stroke's width and a hole's area", () => {
    const { share, w, h } = mask(
      ".......",
      ".#####.",
      ".#...#.",
      ".#...#.",
      ".#####.",
      ".......",
    );
    expect(shapes(share, w, h)).toEqual({
      minimumStroke: 1,
      thinnest: 1,
      median: 1,
      holes: [6],
    });
  });

  it("measures a three-pixel bar as three wide", () => {
    const { share, w, h } = mask(
      ".........",
      ".#######.",
      ".#######.",
      ".#######.",
      ".........",
    );
    expect(shapes(share, w, h).median).toBe(3);
  });

  it("measures a solid shape by its middle, not by its sharp corners", () => {
    // A triangle with its point down, and its top edge two pixels off level.
    const [w, h] = [96, 97];
    const triangle = Array.from({ length: w * h }, (_, i) => {
      const [x, y] = [i % w, Math.floor(i / w)];
      const half = (w / 2) * (1 - y / (h - 1));
      return y >= (2 * x) / w && Math.abs(x + 0.5 - w / 2) <= half ? 1 : 0;
    });
    const measured = shapes(triangle, w, h);
    // The corners are one pixel wide, and the circle in the middle about 60.
    expect(measured.minimumStroke).toBe(1);
    expect(measured.thinnest).toBeGreaterThan(55);
    expect(measured.median).toBeGreaterThan(55);
  });

  it("keeps the thinner of two strokes as the thinnest", () => {
    // A stroke one pixel wide and one three wide, the same length.
    const { share, w, h } = mask(
      ".................",
      ".###############.",
      ".................",
      ".###############.",
      ".###############.",
      ".###############.",
      ".................",
    );
    expect(shapes(share, w, h)).toMatchObject({ thinnest: 1, median: 3 });
  });

  it("gives zeros with no ink", () => {
    expect(shapes([0, 0, 0, 0], 2, 2)).toEqual({
      minimumStroke: 0,
      thinnest: 0,
      median: 0,
      holes: [],
    });
  });
});

describe("measureMask", () => {
  it("bounds the ink that is at least half, moved to the picture's place", () => {
    const { share, w, h } = mask("....", ".##+", ".##.", "....");
    const measured = measureMask(share, w, h, 10, 20);
    expect(measured).toMatchObject({
      inkWidth: 2,
      inkHeight: 2,
      inkTop: 21,
      inkBox: { left: 11, top: 21, right: 13, bottom: 23 },
      coverage: 1,
      faint: 1 / 5,
      narrowestGap: null,
    });
    expect(measured.weight).toBe(measured.median / 2);
    // The centre of mass counts the faint pixel too, which pulls it up.
    expect(measured.centre?.[1]).toBeCloseTo((8.45 / 4.3 - 1) / 2);
  });

  it("gives an empty record with no ink, faint 1 with only faint ink", () => {
    expect(measureMask([0, 0], 2, 1)).toEqual({
      inkWidth: 0,
      inkHeight: 0,
      coverage: 0,
      weight: 0,
      faint: 0,
      thinnest: 0,
      median: 0,
      holes: [],
      inkBox: null,
      narrowestGap: null,
      partGap: 0,
      minimumStroke: 0,
    });
    expect(measureMask([0.3, 0], 2, 1).faint).toBe(1);
  });

  it("measures how far apart parts stand side by side", () => {
    // Two columns stand empty between the parts; the lower gap is bridged.
    const apart = mask(
      "##..#.#", //
      "##..###",
    );
    expect(measureMask(apart.share, apart.w, apart.h).partGap).toBe(2);
    // A gap that ink crosses on any row parts nothing.
    const joined = mask(
      "#..#", //
      "####",
    );
    expect(measureMask(joined.share, joined.w, joined.h).partGap).toBe(0);
  });
});

describe("localMeasurements", () => {
  const { share, w, h } = mask("#..#.", "#..#.", "#.##.");

  it("gives the runs along a row and a column", () => {
    expect(localMeasurements(share, w, h, { row: 0, column: 3 })).toEqual({
      row: {
        y: 0,
        ink: [
          { start: 0, end: 1, width: 1 },
          { start: 3, end: 4, width: 1 },
        ],
        ground: [
          { start: 1, end: 3, width: 2 },
          { start: 4, end: 5, width: 1 },
        ],
      },
      column: { x: 3, ink: [{ start: 0, end: 3, width: 3 }], ground: [] },
    });
  });

  it("finds a box's shortest bounded gap, horizontal first on a tie", () => {
    const { box } = localMeasurements(share, w, h, {
      box: [0, 0, 5, 3],
      brief: true,
    });
    expect(box?.narrowestGap).toEqual({
      direction: "horizontal",
      at: 2,
      start: 1,
      end: 2,
      width: 1,
    });
    expect(box?.runs?.ground).toEqual([
      { start: 1, end: 2, width: 1 },
      { start: 4, end: 5, width: 1 },
    ]);
  });

  it("finds no gap touching the box's edge, and lists no runs then", () => {
    expect(
      localMeasurements(share, w, h, { box: [1, 0, 3, 3], brief: true }).box,
    ).toEqual({ bounds: [1, 0, 3, 3], narrowestGap: null });
  });

  it("refuses a line or a box outside the image", () => {
    expect(() => localMeasurements(share, w, h, { row: 3 })).toThrow(
      "Row or column is outside the 5 × 3 image",
    );
    expect(() => localMeasurements(share, w, h, { column: -1 })).toThrow(
      "outside",
    );
    expect(() => localMeasurements(share, w, h, { box: [0, 0, 6, 3] })).toThrow(
      "Expected a nonempty box inside the 5 × 3 image",
    );
    expect(() => localMeasurements(share, w, h, { box: [2, 0, 2, 3] })).toThrow(
      "nonempty",
    );
  });
});

describe("pictureMask", () => {
  /** RGBA pixels from grey levels and an alpha for all. */
  const picture = (levels: number[], alpha = 255) =>
    levels.flatMap((level) => [level, level, level, alpha]);

  it("measures dark ink against an opaque light ground", () => {
    // A 3 × 3 picture with a white border and a black middle.
    const data = picture([255, 255, 255, 255, 0, 255, 255, 255, 255]);
    expect(Array.from(pictureMask(data, 3, 3))).toEqual([
      0, 0, 0, 0, 1, 0, 0, 0, 0,
    ]);
  });

  it("takes light ink, weighted by alpha, on a transparent border", () => {
    const data = picture([255, 255], 128);
    const [first] = pictureMask(data, 2, 1);
    expect(first).toBeCloseTo(128 / 255);
  });

  it("follows the polarity it is given", () => {
    const data = picture([0, 0, 0, 0, 255, 0, 0, 0, 0]);
    expect(pictureMask(data, 3, 3, "dark")[4]).toBe(0);
    expect(pictureMask(data, 3, 3, "light")[4]).toBe(1);
  });
});

describe("position", () => {
  it("places the ink box against the line and each guide", () => {
    expect(
      position({ left: 0, top: 40, right: 9, bottom: 144 }, 192, {
        cap: 50,
        baseline: 144,
      }),
    ).toEqual({
      lineHeight: 192,
      lineShare: 104 / 192,
      guides: { cap: 50, baseline: 144 },
      inkAgainstGuides: {
        cap: { top: -10, bottom: 94 },
        baseline: { top: -104, bottom: 0 },
      },
    });
  });

  it("gives no share and no offsets without ink", () => {
    expect(position(null, 10, { cap: 1 })).toMatchObject({
      lineShare: 0,
      inkAgainstGuides: null,
    });
  });
});

describe("heightShares", () => {
  it("divides the ink box and strokes by the picture's height", () => {
    const measured = { ...measureMask(mask("..", "#.").share, 2, 2) };
    const shared = heightShares({ ...measured, width: 2, height: 2 });
    expect(shared.lineShare).toBe(0.5);
    expect(shared.heightShares).toEqual({
      inkBox: { left: 0, top: 0.5, right: 0.5, bottom: 1 },
      width: 0.5,
      height: 0.5,
      thinnest: 0.5,
      median: 0.5,
    });
  });
});
