import { describe, expect, it, vi } from "vitest";
import { noise, paused, sameBytes } from "../../support/slices.ts";
import {
  alphaBounds,
  baseIsReduced,
  borderLightInk,
  clearHiddenSource,
  drawnAlpha,
  enlargeFactor,
  enlargedRegion,
  inkDefaults,
  maxPreviewPixels,
  pictureLuminance,
  previewFactor,
  previewShrink,
  reduceBaseAlpha,
  regionBounds,
  shownBase,
  shrinkLuminance,
  thresholdRange,
  cropAlpha,
  inkAlpha,
  inkAlphaSliced,
  inkBounds,
  inkPixels,
  inkPixelsSliced,
  lightInk,
  luminance,
  otsuThreshold,
  thresholdAlpha,
  thresholdContrast,
  regionValues,
  thresholdEdge,
  traceInk,
  traceRegion,
  type BaseSpan,
  type ReducedBase,
  type RgbaPixels,
} from "../../../src/ink/pixels.ts";
import { limits } from "../../../src/format/record.ts";
import { inkGrey } from "../../../src/ink/render.ts";
import { dimH, dimLevels } from "../../support/dim-picture.ts";

function pixels(width: number, height: number, rgba: number[]): RgbaPixels {
  return { width, height, data: Uint8ClampedArray.from(rgba) };
}

const clear = [0, 0, 0, 0];

describe("inkBounds", () => {
  it("finds the rectangle around every pixel with alpha", () => {
    const image = pixels(3, 3, [
      ...clear,
      ...clear,
      ...clear,
      ...clear,
      9,
      9,
      9,
      1,
      ...clear,
      ...clear,
      ...clear,
      0,
      0,
      0,
      255,
    ]);
    expect(inkBounds(image)).toEqual({ left: 1, top: 1, right: 3, bottom: 3 });
  });

  it("finds nothing in a transparent image", () => {
    expect(
      inkBounds(pixels(2, 1, [...clear, 255, 255, 255, 0])),
    ).toBeUndefined();
  });
});

/** Pixels from one alpha value each, row by row, in the ink's grey. */
function alphas(width: number, values: number[]): RgbaPixels {
  return pixels(
    width,
    values.length / width,
    values.flatMap((alpha) => [inkGrey, inkGrey, inkGrey, alpha]),
  );
}

describe("shownBase", () => {
  it("keeps the base layer where the strokes leave any of it, cropped", () => {
    // Four by three: the base layer in the middle two columns; a pen stroke
    // covers the second row's left half, an eraser the third row's right.
    const alone = alphas(4, [0, 200, 100, 0, 0, 200, 100, 0, 0, 200, 100, 0]);
    const bare = alphas(4, [0, 0, 0, 0, 255, 255, 0, 0, 0, 0, 0, 0]);
    const drawn = alphas(4, [0, 200, 100, 0, 255, 255, 100, 0, 0, 200, 0, 0]);
    expect(shownBase(alone, bare, drawn)).toEqual({
      alpha: Uint8ClampedArray.from([200, 100, 0, 100, 200, 0]),
      width: 2,
      height: 3,
      left: 1,
      top: 0,
    });
  });

  it("keeps a pixel a partial stroke leaves some of", () => {
    const alone = alphas(2, [255, 255]);
    // A pen of half coverage over the first, an eraser of half the second.
    const bare = alphas(2, [128, 0]);
    const drawn = alphas(2, [255, 127]);
    expect(shownBase(alone, bare, drawn)?.alpha).toEqual(
      Uint8ClampedArray.from([255, 255]),
    );
  });

  it("finds nothing when the strokes leave nothing of it", () => {
    const alone = alphas(3, [0, 90, 255]);
    const bare = alphas(3, [0, 255, 0]);
    const drawn = alphas(3, [0, 255, 0]);
    expect(shownBase(alone, bare, drawn)).toBeUndefined();
    expect(
      shownBase(alphas(2, [0, 0]), alphas(2, [0, 0]), alphas(2, [0, 0])),
    ).toBeUndefined();
  });

  it("refuses drawings of different sizes", () => {
    expect(() =>
      shownBase(alphas(2, [1, 1]), alphas(1, [1]), alphas(2, [1, 1])),
    ).toThrow(RangeError);
  });
});

describe("clearHiddenSource", () => {
  it.each([
    [false, false, [0, 0, 0, 0, 70, 0, 0, 0, 0]],
    [true, false, [0, 0, 0, 60, 70, 0, 0, 0, 0]],
    [false, true, [0, 40, 0, 0, 70, 0, 0, 0, 0]],
    [true, true, [1, 40, 0, 60, 70, 0, 0, 0, 0]],
  ] as const)(
    "uses the visible image footprint with spread across %s and down %s",
    (across, down, expected) => {
      const source = alphas(3, [1, 40, 50, 60, 70, 80, 90, 100, 110]);
      const shown = {
        alpha: Uint8ClampedArray.of(0, 10, 0, 0),
        width: 2,
        height: 2,
        left: 3,
        top: 5,
      };
      expect(
        clearHiddenSource(
          source,
          shown,
          { start: 3, spread: across },
          { start: 4, spread: down },
        ),
      ).toBe(true);
      expect(Array.from(source.data).filter((_, i) => i % 4 === 3)).toEqual(
        expected,
      );
      expect(
        clearHiddenSource(
          source,
          shown,
          { start: 3, spread: across },
          { start: 4, spread: down },
        ),
      ).toBe(false);
    },
  );
});

describe("drawnAlpha", () => {
  it("keeps a drawing's alpha, cropped to the pixels it leaves any on", () => {
    const drawing = alphas(3, [0, 0, 0, 0, 9, 0, 0, 255, 1]);
    expect(drawnAlpha(drawing)).toEqual({
      alpha: Uint8ClampedArray.from([9, 0, 255, 1]),
      width: 2,
      height: 2,
      left: 1,
      top: 1,
    });
  });

  it("finds nothing in a drawing that leaves nothing", () => {
    expect(drawnAlpha(alphas(2, [0, 0, 0, 0]))).toBeUndefined();
  });
});

describe("inkAlpha", () => {
  it("keeps the alpha of a picture with transparency", () => {
    const image = pixels(2, 1, [255, 0, 0, 255, 0, 0, 255, 100]);
    expect([...inkAlpha(image)]).toEqual([255, 100]);
  });

  it("turns an opaque picture's darkness into ink", () => {
    const image = pixels(
      4,
      1,
      [
        255, 255, 255, 255, 0, 0, 0, 255, 128, 128, 128, 255,
        // Pure green is bright: little ink.
        0, 255, 0, 255,
      ],
    );
    expect([...inkAlpha(image)]).toEqual([0, 255, 127, 73]);
  });

  it("converts opaque grey pictures exactly", () => {
    const greys = [255, 254, 200, 3, 0];
    const image = pixels(
      greys.length,
      1,
      greys.flatMap((grey) => [grey, grey, grey, 255]),
    );
    expect([...inkAlpha(image)]).toEqual(greys.map((grey) => 255 - grey));
  });
});

describe("inkPixels", () => {
  it("makes grey ink with the given alpha", () => {
    expect([...inkPixels(2, 1, Uint8ClampedArray.of(0, 200))]).toEqual([
      inkGrey,
      inkGrey,
      inkGrey,
      0,
      inkGrey,
      inkGrey,
      inkGrey,
      200,
    ]);
  });
});

describe("a large picture's ink, a little at a time", () => {
  const width = 1021;
  const height = 601;
  const data = new Uint8ClampedArray(noise(width * height * 4));
  /** The same picture, opaque but for its last pixel, or wholly. */
  const opaque = (last: number): Uint8ClampedArray => {
    const pixels = data.slice();
    for (let index = 3; index < pixels.length; index += 4) pixels[index] = 255;
    pixels[pixels.length - 1] = last;
    return pixels;
  };

  it.each([
    ["with transparency", data],
    ["opaque", opaque(255)],
    ["opaque but for its last pixel", opaque(254)],
  ])("finds the same ink, %s", async (_, pixels) => {
    const picture = { width, height, data: pixels };
    const { result, pauses } = await paused((pause) =>
      inkAlphaSliced(picture, { pause }),
    );
    expect(sameBytes(result, inkAlpha(picture))).toBe(true);
    expect(pauses).toBeGreaterThanOrEqual(2);
  });

  it("makes the same pixels of it", async () => {
    const alpha = inkAlpha({ width, height, data });
    const { result, pauses } = await paused((pause) =>
      inkPixelsSliced(width, height, alpha, { pause }),
    );
    expect(sameBytes(result, inkPixels(width, height, alpha))).toBe(true);
    expect(pauses).toBeGreaterThanOrEqual(2);
  });
});

describe("luminance", () => {
  it("weighs the channels as Rec. 709 does, on white where transparent", () => {
    const image = pixels(4, 1, [
      ...[255, 255, 255, 255],
      ...[0, 0, 0, 255],
      ...[0, 255, 0, 255],
      ...[0, 0, 0, 0],
    ]);
    expect([...luminance(image)]).toEqual([
      255,
      0,
      Math.round(0.7152 * 255),
      255,
    ]);
  });

  it("lays half-transparent black on white as mid grey", () => {
    expect([...luminance(pixels(1, 1, [0, 0, 0, 128]))]).toEqual([127]);
  });
});

describe("otsuThreshold", () => {
  it("splits two groups between them", () => {
    const values = Uint8ClampedArray.from([
      ...new Array<number>(30).fill(40),
      ...new Array<number>(70).fill(200),
    ]);
    const threshold = otsuThreshold(values);
    expect(threshold).toBeGreaterThan(40);
    expect(threshold).toBeLessThanOrEqual(200);
  });

  it("puts each value of a two-value picture on its own side", () => {
    const values = Uint8ClampedArray.from([10, 10, 11, 11]);
    expect(otsuThreshold(values)).toBe(11);
  });

  it("takes the middle of thresholds that split equally well", () => {
    const values = Uint8ClampedArray.from([0, 0, 255, 255, 255]);
    expect(otsuThreshold(values)).toBe(128);
  });

  it("gives the middle for a picture of one value", () => {
    expect(otsuThreshold(Uint8ClampedArray.from([90, 90, 90]))).toBe(128);
  });
});

describe("reduceBaseAlpha", () => {
  const image = (width: number, alpha: readonly number[]): RgbaPixels => ({
    width,
    height: alpha.length / width,
    data: Uint8ClampedArray.from(
      alpha.flatMap((value) => [126, 126, 126, value]),
    ),
  });
  /** A row of `size` pixels, all empty but one. */
  const impulse = (size: number, at: number): RgbaPixels =>
    image(
      size,
      Array.from({ length: size }, (_, index) => (index === at ? 255 : 0)),
    );
  /** The rows of pixels held whole, as a canvas gives them one at a time. */
  const rowsOf =
    ({ width, data }: RgbaPixels) =>
    (row: number): Uint8ClampedArray =>
      data.subarray(row * width * 4, (row + 1) * width * 4);
  const reduce = (
    pixels: RgbaPixels,
    across: BaseSpan,
    down: BaseSpan,
  ): Promise<ReducedBase> => reduceBaseAlpha(rowsOf(pixels), across, down);
  const oneRow = { size: 1, start: 0, length: 16 };
  /** How much of a span's source pixel a whole pixel covers, in that pixel. */
  const overlap = (
    { size, start, length }: BaseSpan,
    source: number,
    pixel: number,
  ): number => {
    const from = (start + (source * length) / size) / 16;
    const to = (start + ((source + 1) * length) / size) / 16;
    return Math.max(0, Math.min(to, pixel + 1) - Math.max(from, pixel));
  };

  it("takes in a source pixel at an odd size", async () => {
    const reduced = await reduce(
      image(9, [0, 0, 0, 0, 0, 255, 0, 0, 0]),
      { size: 9, start: 160, length: 48 },
      oneRow,
    );
    expect([...reduced.alpha]).toEqual([0, 85, 0]);
    expect(reduced.across).toEqual({ start: 160, length: 48 });
  });

  it("shares a source pixel between the pixels it falls on", async () => {
    // Five pixels drawn three wide: the second spans 0.6 to 1.2.
    const reduced = await reduce(
      impulse(5, 1),
      { size: 5, start: 0, length: 48 },
      oneRow,
    );
    expect([...reduced.alpha]).toEqual([102, 51, 0]);
  });

  // This checks every size, not how fast: it took 0.3 seconds alone and past
  // 5.2 under load, Vitest's default being five (#362).
  it("gives every pixel the mean of what it covers, whatever the sizes", async () => {
    let worst = 0;
    let checked = 0;
    for (let size = 2; size <= 24; size++) {
      for (const length of [16, 23, 16 * size - 1, 8 * size + 3, 5 * size]) {
        if (length >= 16 * size) continue;
        for (const start of [0, 5, 16, -37]) {
          const span = { size, start, length };
          for (let at = 0; at < size; at++) {
            const { width, alpha, across } = await reduce(
              impulse(size, at),
              span,
              oneRow,
            );
            expect(across.length).toBe(16 * width);
            for (let x = 0; x < width; x++) {
              const covered = overlap(span, at, across.start / 16 + x) * 255;
              worst = Math.max(worst, Math.abs((alpha[x] ?? 0) - covered));
              checked++;
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(10_000);
    expect(worst).toBeLessThan(0.5001);
  }, 30_000);

  it("counts a pixel the rectangle only partly covers for that part", async () => {
    // Four full pixels drawn a pixel and a half wide, from a quarter of the way
    // into one: three quarters of the first, and three quarters of the second.
    const reduced = await reduce(
      image(4, [255, 255, 255, 255]),
      { size: 4, start: 4, length: 24 },
      oneRow,
    );
    expect([...reduced.alpha]).toEqual([191, 191]);
    expect(reduced.across).toEqual({ start: 0, length: 32 });
  });

  it("reduces each way on its own", async () => {
    const stripes = image(4, [255, 0, 255, 0, 0, 0, 0, 0]);
    const across = { size: 4, start: 3, length: 32 };
    const down = { size: 2, start: 5, length: 160 };
    const reduced = await reduce(stripes, across, down);
    expect(reduced.height).toBe(2);
    expect(reduced.down).toMatchObject({ start: 5, length: 160 });
    expect(reduced.across).toEqual({ start: 0, length: 48 });
    expect(reduced.width).toBe(3);
    // A source pixel is half a pixel wide, starting 3 sixteenths along.
    expect([...reduced.alpha]).toEqual([128, 128, 0, 0, 0, 0]);
  });

  it("reads each row it needs in order, and an image only as far as it must", async () => {
    const pixels = image(2, [10, 20, 30, 40, 50, 60, 70, 80]);
    const read: number[] = [];
    const rows = rowsOf(pixels);
    const reduced = await reduceBaseAlpha(
      (row) => {
        read.push(row);
        return rows(row);
      },
      { size: 2, start: 0, length: 16 },
      { size: 4, start: 0, length: 32 },
    );
    expect(reduced.height).toBe(2);
    expect([...reduced.alpha]).toEqual([25, 65]);
    expect(read).toEqual([0, 1, 2, 3]);
  });

  it("pauses between rows once it has worked long enough, to the same result", async () => {
    const size = 64;
    const pixels = image(
      size,
      Array.from({ length: size * size }, (_, index) => (index * 37) % 256),
    );
    const across = { size, start: 5, length: 16 * 21 };
    const down = { size, start: -3, length: 16 * 17 };
    const whole = await reduce(pixels, across, down);
    // Every look at the clock finds the slice over.
    let now = 0;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => {
      now += 100;
      return now;
    });
    let pauses = 0;
    const sliced = await reduceBaseAlpha(rowsOf(pixels), across, down, {
      pause: () => {
        pauses++;
        return Promise.resolve();
      },
    });
    clock.mockRestore();
    expect(pauses).toBeGreaterThanOrEqual(size);
    expect([...sliced.alpha]).toEqual([...whole.alpha]);
    expect(sliced.across).toEqual(whole.across);
    expect(sliced.down).toEqual(whole.down);
  });

  it("knows when neither way is reduced", () => {
    const same = { size: 4, start: 3, length: 64 };
    const smaller = { size: 4, start: 3, length: 63 };
    expect(baseIsReduced(same, same)).toBe(false);
    expect(baseIsReduced(same, smaller)).toBe(true);
    expect(baseIsReduced(smaller, same)).toBe(true);
  });

  it("stays exact at the largest image, on a base layer at the limit", async () => {
    const size = 4096;
    const row = new Array<number>(size).fill(255);
    const reduced = await reduce(
      image(size, row),
      { size, start: 2 ** 24 - 65_535, length: 65_535 },
      oneRow,
    );
    expect(reduced.width).toBe(4096);
    // Fifteen sixteenths of the first pixel, and all of the rest.
    expect(reduced.alpha[0]).toBe(239);
    expect(reduced.alpha.slice(1).every((value) => value === 255)).toBe(true);
  });
});

describe("lightInk", () => {
  it("takes the smaller part of the picture as the ink", () => {
    const darkGround = Uint8ClampedArray.from([0, 0, 0, 255]);
    const lightGround = Uint8ClampedArray.from([255, 255, 255, 0]);
    expect(lightInk(darkGround, 128)).toBe(true);
    expect(lightInk(lightGround, 128)).toBe(false);
  });
});

describe("thresholdAlpha", () => {
  it("makes dark values ink, with a ramp across the threshold", () => {
    const values = Uint8ClampedArray.from([0, 99, 100, 255]);
    const alpha = [...thresholdAlpha(values, 100, false)];
    expect(alpha[0]).toBe(255);
    expect(alpha[3]).toBe(0);
    // Either side of the threshold, about half: the ramp's middle is between.
    expect(alpha[1]).toBeGreaterThan(127);
    expect(alpha[2]).toBeLessThan(128);
    expect((alpha[1] ?? 0) + (alpha[2] ?? 0)).toBe(255);
  });

  it("makes light values ink with light", () => {
    const values = Uint8ClampedArray.from([0, 255]);
    expect([...thresholdAlpha(values, 100, true)]).toEqual([0, 255]);
  });

  it("is full or empty beyond half the edge from the threshold", () => {
    const half = thresholdEdge / 2;
    const values = Uint8ClampedArray.from([100 - half - 1, 100 + half]);
    expect([...thresholdAlpha(values, 100, false)]).toEqual([255, 0]);
  });
});

describe("thresholdContrast", () => {
  it("is the median at or above the threshold less the median below it", () => {
    const values = Uint8ClampedArray.from([8, 8, 9, 50, 50, 51]);
    expect(thresholdContrast(values, 29)).toBe(42);
    // A value at the threshold is on its light side.
    expect(thresholdContrast(values, 50)).toBe(42);
  });

  it("gives a few bright pixels little weight", () => {
    const values = Uint8ClampedArray.from([8, 8, 8, 50, 50, 50, 255]);
    expect(thresholdContrast(values, 29)).toBe(42);
  });

  it("is how far the threshold is from the other side with nothing on one", () => {
    // From the independent review of #146: 255 there made a threshold moved
    // past the ink's brightest level make more ink, not less.
    const values = Uint8ClampedArray.from([8, 50]);
    expect(thresholdContrast(values, 51)).toBe(43);
    expect(thresholdContrast(values, 100)).toBe(92);
    expect(thresholdContrast(values, thresholdRange.min)).toBe(
      8 - thresholdRange.min,
    );
    // At least 1, and at most the whole range.
    expect(thresholdContrast(values, 8)).toBe(1);
    expect(thresholdContrast(values, thresholdRange.max)).toBe(255);
    expect(thresholdContrast(new Uint8ClampedArray(), 128)).toBe(255);
  });

  it("fades the ink as the threshold moves past its brightest level", () => {
    // Light strokes on a dark ground, dim, with soft edges.
    const picture = {
      width: 8,
      height: 1,
      values: Uint8ClampedArray.from([8, 8, 20, 40, 50, 50, 40, 20]),
    };
    const place = { x: 0, y: 0, scale: 4 };
    const region = { left: 0, top: 0, right: 32, bottom: 1 };
    const enlarged = enlargedRegion(picture, place, region, 4);
    if (enlarged === undefined) throw new Error("no part");
    const ink = (threshold: number): number =>
      [
        ...(traceRegion(enlarged.part, enlarged.place, threshold, true)
          ?.alpha ?? []),
      ].reduce((sum, value) => sum + value, 0);
    let before = ink(30);
    for (let threshold = 31; threshold <= 80; threshold++) {
      const now = ink(threshold);
      expect(now, `threshold ${String(threshold)}`).toBeLessThanOrEqual(before);
      before = now;
    }
  });
});

describe("alphaBounds and cropAlpha", () => {
  const alpha = Uint8ClampedArray.from([
    ...[0, 0, 0, 0],
    ...[0, 9, 0, 0],
    ...[0, 0, 7, 0],
  ]);

  it("finds the rectangle around every value above zero", () => {
    expect(alphaBounds(alpha, 4)).toEqual({
      left: 1,
      top: 1,
      right: 3,
      bottom: 3,
    });
    expect(alphaBounds(new Uint8ClampedArray(6), 3)).toBeUndefined();
  });

  it("matches scanning each pixel, including empty rows and the image edges", () => {
    let seed = 41;
    for (const width of [1, 3, 10, 61]) {
      for (const density of [0, 1, 16, 127, 256]) {
        const height = 13;
        const alpha = Uint8ClampedArray.from({ length: width * height }, () => {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          return seed >>> 24 < density ? 1 + (seed % 255) : 0;
        });
        const points = [];
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            if (alpha[y * width + x] !== 0) points.push({ x, y });
          }
        }
        expect(alphaBounds(alpha, width)).toEqual(
          points.length === 0
            ? undefined
            : {
                left: Math.min(...points.map(({ x }) => x)),
                right: 1 + Math.max(...points.map(({ x }) => x)),
                top: Math.min(...points.map(({ y }) => y)),
                bottom: 1 + Math.max(...points.map(({ y }) => y)),
              },
        );
      }
    }
  });

  it("crops to a rectangle", () => {
    expect([
      ...cropAlpha(alpha, 4, { left: 1, top: 1, right: 3, bottom: 3 }),
    ]).toEqual([9, 0, 0, 7]);
  });
});

describe("traceInk", () => {
  // A 4 × 4 picture: white, with a black 2 × 2 square in its middle.
  const white = [255, 255, 255, 255];
  const black = [0, 0, 0, 255];
  const picture = pixels(4, 4, [
    ...white,
    ...white,
    ...white,
    ...white,
    ...white,
    ...black,
    ...black,
    ...white,
    ...white,
    ...black,
    ...black,
    ...white,
    ...white,
    ...white,
    ...white,
    ...white,
  ]);
  const values = { width: 4, height: 4, values: luminance(picture) };
  const everywhere = { left: -1e6, top: -1e6, right: 1e6, bottom: 1e6 };

  it("crops to the ink, and says where it sits", () => {
    const ink = traceInk(
      values,
      { x: 100, y: 50, scale: 2 },
      128,
      false,
      everywhere,
    );
    expect(ink).toEqual({
      alpha: Uint8ClampedArray.from([255, 255, 255, 255]),
      width: 2,
      height: 2,
      x: 102,
      y: 52,
    });
  });

  it("keeps only what lies in the region, by whole picture pixels", () => {
    // The region ends inside the square's first column, which it keeps.
    const ink = traceInk(values, { x: 0, y: 0, scale: 10 }, 128, false, {
      left: 0,
      top: 0,
      right: 15,
      bottom: 40,
    });
    expect(ink).toMatchObject({ width: 1, height: 2, x: 10, y: 10 });
  });

  it("takes the light ground as ink with light", () => {
    const ink = traceInk(
      values,
      { x: 0, y: 0, scale: 1 },
      128,
      true,
      everywhere,
    );
    expect(ink?.width).toBe(4);
    expect(
      [...(ink?.alpha ?? [])].filter((value) => value === 255),
    ).toHaveLength(12);
  });

  it("finds nothing outside the picture or without ink", () => {
    const place = { x: 0, y: 0, scale: 1 };
    expect(
      traceInk(values, place, 128, false, {
        left: 10,
        top: 0,
        right: 20,
        bottom: 4,
      }),
    ).toBeUndefined();
    // The top row is all ground.
    expect(
      traceInk(values, place, 128, false, {
        left: 0,
        top: 0,
        right: 4,
        bottom: 1,
      }),
    ).toBeUndefined();
  });
});

describe("regionValues", () => {
  it("cuts out the part in the region, and says where it starts", () => {
    const picture = {
      width: 3,
      height: 2,
      values: Uint8ClampedArray.from([1, 2, 3, 4, 5, 6]),
    };
    const part = regionValues(
      picture,
      { x: 10, y: 0, scale: 2 },
      {
        left: 12,
        top: 0,
        right: 16,
        bottom: 4,
      },
    );
    expect(part).toEqual({
      values: Uint8ClampedArray.from([2, 3, 5, 6]),
      width: 2,
      height: 2,
      left: 1,
      top: 0,
    });
  });
});

describe("thresholdRange", () => {
  const all = Uint8ClampedArray.from([0, 15, 128, 240, 255]);

  it("leaves no ink at one end, and makes everything ink at the other", () => {
    expect([...thresholdAlpha(all, thresholdRange.min, false)]).toEqual([
      0, 0, 0, 0, 0,
    ]);
    expect([...thresholdAlpha(all, thresholdRange.max, false)]).toEqual([
      255, 255, 255, 255, 255,
    ]);
    expect([...thresholdAlpha(all, thresholdRange.min, true)]).toEqual([
      255, 255, 255, 255, 255,
    ]);
    expect([...thresholdAlpha(all, thresholdRange.max, true)]).toEqual([
      0, 0, 0, 0, 0,
    ]);
  });
});

describe("pictureLuminance", () => {
  it("keeps each pixel's alpha only when the picture has transparency", () => {
    const opaque = pixels(1, 1, [0, 0, 0, 255]);
    expect(pictureLuminance(opaque)).toEqual({
      width: 1,
      height: 1,
      values: Uint8ClampedArray.from([0]),
    });
    const clear = pixels(2, 1, [255, 255, 255, 255, 0, 0, 0, 0]);
    expect(pictureLuminance(clear).alpha).toEqual(
      Uint8ClampedArray.from([255, 0]),
    );
  });
});

describe("previewFactor and shrinkLuminance", () => {
  it("shrinks only a picture beyond the preview's size", () => {
    expect(previewFactor(1024, 1024)).toBe(1);
    expect(maxPreviewPixels).toBe(1024 * 1024);
    expect(previewFactor(3840, 2160)).toBe(3);
    expect(previewFactor(4096, 4096)).toBe(4);
  });

  it("takes each block's mean, weighted by alpha, with smaller blocks at the edges", () => {
    const picture = {
      width: 3,
      height: 2,
      values: Uint8ClampedArray.from([0, 10, 100, 20, 30, 200]),
      alpha: Uint8ClampedArray.from([255, 255, 0, 255, 255, 0]),
    };
    expect(shrinkLuminance(picture, 2)).toEqual({
      width: 2,
      height: 1,
      // A transparent block's colours count for nothing.
      values: Uint8ClampedArray.from([15, 0]),
      alpha: Uint8ClampedArray.from([255, 0]),
    });
    expect(shrinkLuminance(picture, 1)).toBe(picture);
  });
});

/**
 * The luminance of an opaque picture `width` × `height` of `ground`, with
 * whatever `cover` gives, from 0 to 1, of `ink` at each pixel.
 */
function opaquePart(
  width: number,
  height: number,
  cover: (x: number, y: number) => number,
  { ground = 255, ink = 0 } = {},
) {
  const values = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      values[y * width + x] = ground + (ink - ground) * cover(x, y);
    }
  }
  return { width, height, values };
}

/**
 * Covers a square `side` pixels across in the middle of a picture `width` ×
 * `height`, its edges ramping over `soft` pixels, as a soft brush leaves them.
 */
function centredSquare(width: number, height: number, side: number, soft = 0) {
  const covered = (at: number, from: number) => {
    const inside = Math.min(at + 0.5 - from, from + side - at - 0.5);
    return soft === 0
      ? Number(inside > 0)
      : Math.min(1, Math.max(0, inside / soft + 0.5));
  };
  return (x: number, y: number) =>
    Math.min(covered(x, (width - side) / 2), covered(y, (height - side) / 2));
}

describe("inkDefaults", () => {
  it("takes the other side of the threshold from an opaque picture's border as the ink", () => {
    // A dark square cropped close, 79% of the picture: still the ink.
    expect(inkDefaults(opaquePart(72, 72, centredSquare(72, 72, 64)))).toEqual({
      threshold: 128,
      light: false,
    });
    expect(
      inkDefaults(
        opaquePart(72, 72, centredSquare(72, 72, 64), { ground: 0, ink: 255 }),
      ).light,
    ).toBe(true);
  });

  it("starts each of the pictures that #535 measured with the square as ink", () => {
    // Width, height, the square's side, and how soft its edges are: the
    // square covers 79%, 21%, 75% and 34% of them.
    const measured = [
      [72, 72, 64, 0],
      [160, 120, 64, 0],
      [667, 600, 547, 0],
      [667, 600, 547, 16],
      [407, 600, 287, 0],
      [407, 600, 287, 16],
    ] as const;
    for (const [width, height, side, soft] of measured) {
      const cover = centredSquare(width, height, side, soft);
      const name = `${String(width)} × ${String(height)}, ${String(side)}, ${String(soft)}`;
      expect(inkDefaults(opaquePart(width, height, cover)).light, name).toBe(
        false,
      );
      const lightOnDark = opaquePart(width, height, cover, {
        ground: 0,
        ink: 255,
      });
      expect(inkDefaults(lightOnDark).light, name).toBe(true);
    }
  });

  it("keeps a margin of a single pixel as the ground", () => {
    expect(
      inkDefaults(opaquePart(66, 66, centredSquare(66, 66, 64))).light,
    ).toBe(false);
  });

  it("keeps a small symbol with wide margins as it was", () => {
    const cover = centredSquare(80, 80, 20);
    expect(inkDefaults(opaquePart(80, 80, cover)).light).toBe(false);
    const lightOnDark = opaquePart(80, 80, cover, { ground: 30, ink: 230 });
    expect(inkDefaults(lightOnDark).light).toBe(true);
  });

  it("keeps the ground where a symbol reaches the edges", () => {
    // A square as large as a close crop's, against the left edge: under a
    // quarter of the border.
    const atEdge = (x: number, y: number) => Number(x < 64 && y >= 4 && y < 68);
    expect(inkDefaults(opaquePart(72, 72, atEdge)).light).toBe(false);
    // Strokes of a cross that run off all four edges.
    const cross = (x: number, y: number) =>
      Number(Math.abs(x - 29.5) < 4 || Math.abs(y - 29.5) < 4);
    expect(inkDefaults(opaquePart(60, 60, cross)).light).toBe(false);
    const lightCross = opaquePart(60, 60, cross, { ground: 20, ink: 250 });
    expect(inkDefaults(lightCross).light).toBe(true);
  });

  it("takes the smaller part as the ink where the border is mixed", () => {
    // A light bar along the top and the left of a dark part, as where the
    // drawing area cuts through a light symbol: half of the border, and a
    // fifth of the part.
    const corner = (x: number, y: number) => Number(x < 4 || y < 4);
    const part = opaquePart(40, 40, corner, { ground: 20, ink: 250 });
    expect(borderLightInk(part, otsuThreshold(part.values))).toBeUndefined();
    expect(inkDefaults(part).light).toBe(true);
  });

  it("takes a transparent picture's opaque pixels as the ink", () => {
    // A light glyph, then a dark one, each on a transparent ground that
    // counts as white.
    const alpha = Uint8ClampedArray.from([255, 0, 0, 0]);
    expect(
      inkDefaults({
        values: Uint8ClampedArray.from([250, 255, 255, 255]),
        alpha,
        width: 4,
        height: 1,
      }).light,
    ).toBe(true);
    expect(
      inkDefaults({
        values: Uint8ClampedArray.from([5, 255, 255, 255]),
        alpha,
        width: 4,
        height: 1,
      }).light,
    ).toBe(false);
  });

  it("judges a transparent picture by its opaque pixels, not its border", () => {
    // A dark square covering most of a clear ground, stored as transparent
    // black: by the border, the ground would be dark and the ink light.
    const cover = centredSquare(72, 72, 64);
    const { values } = opaquePart(72, 72, cover, { ground: 0, ink: 20 });
    const alpha = opaquePart(72, 72, cover, { ground: 0, ink: 255 }).values;
    expect(inkDefaults({ values, alpha, width: 72, height: 72 }).light).toBe(
      false,
    );
  });

  it("takes the smaller part as the ink where no pixel is fairly opaque", () => {
    // A faint light outline along the edge of a clear picture, which is also
    // its border: by the border, the ground would be light, and nothing ink.
    const side = 72;
    const edge = (x: number, y: number) =>
      Number(x === 0 || y === 0 || x === side - 1 || y === side - 1);
    const { values } = opaquePart(side, side, edge, { ground: 0, ink: 255 });
    const alpha = opaquePart(side, side, edge, { ground: 0, ink: 100 }).values;
    expect(
      inkDefaults({ values, alpha, width: side, height: side }).light,
    ).toBe(true);
  });

  it("leaves a capture with clear corners or a shadow as it was (#148)", () => {
    // A light window with dark strokes, its corners clear, then with a faint
    // shadow round it. Its fairly opaque pixels are the ink, mostly the
    // window's ground, as docs/limits.md says; Light ink swaps them.
    const side = 48;
    const stroke = (x: number, y: number) =>
      Number(Math.abs(x - 23.5) < 3 && y > 10 && y < 38);
    const { values } = opaquePart(side, side, stroke, { ground: 240, ink: 20 });
    const corners = opaquePart(
      side,
      side,
      (x, y) =>
        Number(Math.min(x, side - 1 - x) + Math.min(y, side - 1 - y) >= 3),
      { ground: 0, ink: 255 },
    ).values;
    expect(
      inkDefaults({ values, alpha: corners, width: side, height: side }).light,
    ).toBe(true);
    // Inside the shadow, four pixels wide, the window is opaque.
    const inWindow = (x: number, y: number) =>
      Math.min(x, side - 1 - x, y, side - 1 - y) >= 4;
    const shadowed = Uint8ClampedArray.from(values, (value, index) =>
      inWindow(index % side, Math.floor(index / side)) ? value : 0,
    );
    const shadow = opaquePart(
      side,
      side,
      (x, y) => (inWindow(x, y) ? 1 : 0.2),
      {
        ground: 0,
        ink: 255,
      },
    ).values;
    expect(
      inkDefaults({
        values: shadowed,
        alpha: shadow,
        width: side,
        height: side,
      }).light,
    ).toBe(true);
  });
});

describe("borderLightInk", () => {
  /** A part 4 × 4 with its first `dark` border pixels dark, and inside dark. */
  function part(dark: number) {
    const border = [0, 1, 2, 3, 4, 7, 8, 11, 12, 13, 14, 15];
    const values = new Uint8ClampedArray(16);
    border.forEach((index, at) => {
      values[index] = at < dark ? 0 : 255;
    });
    return { values, width: 4, height: 4 };
  }

  it("takes a side as the ground once it holds three quarters of the border", () => {
    expect(borderLightInk(part(12), 128)).toBe(true);
    expect(borderLightInk(part(9), 128)).toBe(true);
    expect(borderLightInk(part(8), 128)).toBeUndefined();
    expect(borderLightInk(part(4), 128)).toBeUndefined();
    // The dark inside counts for nothing.
    expect(borderLightInk(part(3), 128)).toBe(false);
    expect(borderLightInk(part(0), 128)).toBe(false);
  });

  it("counts each pixel of a part one pixel wide or high once", () => {
    // Three of five dark, which is mixed: counted at both ends of their rows,
    // the middle three of a column would make three quarters.
    const line = { values: Uint8ClampedArray.from([255, 0, 0, 0, 255]) };
    expect(
      borderLightInk({ ...line, width: 1, height: 5 }, 128),
    ).toBeUndefined();
    expect(
      borderLightInk({ ...line, width: 5, height: 1 }, 128),
    ).toBeUndefined();
  });
});

describe("traceInk with transparency", () => {
  it("leaves a transparent ground empty, even as light ink", () => {
    // A white square on a transparent ground, 2 × 1.
    const picture = pictureLuminance(
      pixels(2, 1, [255, 255, 255, 255, 0, 0, 0, 0]),
    );
    const ink = traceInk(picture, { x: 0, y: 0, scale: 1 }, 128, true, {
      left: 0,
      top: 0,
      right: 2,
      bottom: 1,
    });
    expect(ink).toEqual({
      alpha: Uint8ClampedArray.from([255]),
      width: 1,
      height: 1,
      x: 0,
      y: 0,
    });
  });
});

describe("inkDefaults for a glyph of one grey", () => {
  it("makes all of it full ink, light or dark", () => {
    const alpha = Uint8ClampedArray.from([255, 255, 0, 0]);
    for (const grey of [40, 128, 200]) {
      const values = Uint8ClampedArray.from([grey, grey + 3, 255, 255]);
      const { threshold, light } = inkDefaults({
        values,
        alpha,
        width: 4,
        height: 1,
      });
      const ink = thresholdAlpha(values.subarray(0, 2), threshold, light);
      expect([...ink]).toEqual([255, 255]);
    }
  });
});

describe("regionBounds and previewShrink", () => {
  const place = { x: 0, y: 0, scale: 0.5 };
  it("finds the picture pixels in a region", () => {
    expect(
      regionBounds(100, 100, place, { left: 10, top: 0, right: 20, bottom: 5 }),
    ).toEqual({ left: 20, top: 0, right: 40, bottom: 10 });
    expect(
      regionBounds(100, 100, place, { left: 60, top: 0, right: 70, bottom: 5 }),
    ).toBeUndefined();
  });

  it("traces the picture itself when what is in view is small enough", () => {
    const small = { left: 0, top: 0, right: 10, bottom: 10 };
    const large = { left: 0, top: 0, right: 2000, bottom: 2000 };
    const middling = { left: 0, top: 0, right: 700, bottom: 700 };
    expect(previewShrink(4000, 4000, place, small)).toBe(1);
    // 1400 × 1400 picture pixels in view: twice smaller is enough.
    expect(previewShrink(4000, 4000, place, middling)).toBe(2);
    expect(previewShrink(4000, 4000, place, large)).toBe(4);
  });
});

describe("anti-aliased glyphs on a transparent ground", () => {
  it("keep each pixel's own colour, so that only the alpha thins the edges", () => {
    // A black core with a half-transparent black edge, on a clear ground.
    const picture = pictureLuminance(
      pixels(3, 1, [0, 0, 0, 255, 0, 0, 0, 128, 0, 0, 0, 0]),
    );
    expect([...picture.values]).toEqual([0, 0, 0]);
    expect([...(picture.alpha ?? [])]).toEqual([255, 128, 0]);
    const { threshold, light } = inkDefaults(picture);
    const ink = traceInk(picture, { x: 0, y: 0, scale: 1 }, threshold, light, {
      left: 0,
      top: 0,
      right: 3,
      bottom: 1,
    });
    expect([...(ink?.alpha ?? [])]).toEqual([255, 128]);
  });

  it("shrink by colour weighted by alpha", () => {
    const picture = {
      width: 2,
      height: 1,
      values: Uint8ClampedArray.from([100, 200]),
      alpha: Uint8ClampedArray.from([255, 85]),
    };
    expect(shrinkLuminance(picture, 2)).toEqual({
      width: 1,
      height: 1,
      values: Uint8ClampedArray.from([125]),
      alpha: Uint8ClampedArray.from([170]),
    });
  });
});

describe("enlargeFactor", () => {
  const all = { left: 0, top: 0, right: 10000, bottom: 10000 };

  it("samples a picture finer only where it is enlarged", () => {
    expect(enlargeFactor(16, 16, { x: 0, y: 0, scale: 1 }, all)).toBe(1);
    expect(enlargeFactor(16, 16, { x: 0, y: 0, scale: 0.5 }, all)).toBe(1);
    // Enough that a sample is no larger than a document pixel.
    expect(enlargeFactor(16, 16, { x: 0, y: 0, scale: 5.75 }, all)).toBe(6);
    expect(enlargeFactor(16, 16, { x: 0, y: 0, scale: 2 }, all)).toBe(2);
    // None of it in the region.
    expect(
      enlargeFactor(
        16,
        16,
        { x: 0, y: 0, scale: 4 },
        {
          left: 100,
          top: 0,
          right: 200,
          bottom: 10,
        },
      ),
    ).toBe(1);
  });

  it("stays within the preview's pixels and a base layer's sides", () => {
    // 400 × 400 picture pixels twice finer are 640,000 samples; three times
    // finer would be more than the preview's million.
    expect(enlargeFactor(400, 400, { x: 0, y: 0, scale: 4 }, all)).toBe(2);
    expect(enlargeFactor(600, 600, { x: 0, y: 0, scale: 4 }, all)).toBe(1);
    // A long strip, few samples, but too long a side to be twice finer.
    const long = limits.baseSize / 2 + 1;
    expect(enlargeFactor(long, 1, { x: 0, y: 0, scale: 3 }, all)).toBe(1);
    expect(enlargeFactor(long - 1, 1, { x: 0, y: 0, scale: 3 }, all)).toBe(2);
  });

  it("counts only the part in the region", () => {
    // 600 × 600 is too many to enlarge, but only 100 × 100 is in view.
    const place = { x: 0, y: 0, scale: 4 };
    expect(
      enlargeFactor(600, 600, place, {
        left: 0,
        top: 0,
        right: 400,
        bottom: 400,
      }),
    ).toBe(4);
  });
});

describe("enlargedRegion", () => {
  it("is the region's own pixels when one sample is one pixel", () => {
    const picture = {
      width: 3,
      height: 2,
      values: Uint8ClampedArray.from([1, 2, 3, 4, 5, 6]),
    };
    const place = { x: 10, y: 0, scale: 2 };
    const region = { left: 12, top: 0, right: 16, bottom: 4 };
    const own = regionValues(picture, place, region);
    expect(enlargedRegion(picture, place, region, 1)).toEqual({
      part: { ...own, tones: own?.values },
      place,
      edge: thresholdEdge,
    });
  });

  it("samples between pixel centres, the nearest edge pixel past the ends", () => {
    const picture = {
      width: 2,
      height: 1,
      values: Uint8ClampedArray.from([0, 255]),
    };
    // From the second sample on, the picture's right half, four document
    // pixels wide, then only the second pixel's right half.
    const enlarged = enlargedRegion(
      picture,
      { x: 10, y: 0, scale: 4 },
      { left: 14, top: 0, right: 100, bottom: 1 },
      4,
    );
    expect(enlarged).toEqual({
      part: {
        values: Uint8ClampedArray.from([159, 223, 255, 255]),
        tones: Uint8ClampedArray.from([255]),
        width: 4,
        height: 1,
        left: 4,
        top: 0,
      },
      place: { x: 10, y: 0, scale: 1 },
      edge: thresholdEdge,
    });
    const whole = enlargedRegion(
      picture,
      { x: 10, y: 0, scale: 4 },
      { left: 0, top: 0, right: 100, bottom: 1 },
      4,
    );
    expect([...(whole?.part.values ?? [])]).toEqual([
      0, 0, 32, 96, 159, 223, 255, 255,
    ]);
  });

  it("samples between all four pixels around each sample", () => {
    const picture = {
      width: 2,
      height: 2,
      values: Uint8ClampedArray.from([0, 255, 255, 255]),
    };
    const enlarged = enlargedRegion(
      picture,
      { x: 0, y: 0, scale: 2 },
      { left: 0, top: 0, right: 4, bottom: 4 },
      2,
    );
    expect([...(enlarged?.part.values ?? [])]).toEqual([
      0, 64, 191, 255, 64, 112, 207, 255, 191, 207, 239, 255, 255, 255, 255,
      255,
    ]);
  });

  it("weights colours by alpha, so a transparent ground's colour counts for nothing", () => {
    // A white pixel beside a clear black one.
    const picture = {
      width: 2,
      height: 1,
      values: Uint8ClampedArray.from([255, 0]),
      alpha: Uint8ClampedArray.from([255, 0]),
    };
    const enlarged = enlargedRegion(
      picture,
      { x: 0, y: 0, scale: 4 },
      { left: 0, top: 0, right: 8, bottom: 1 },
      4,
    );
    expect([...(enlarged?.part.values ?? [])]).toEqual([
      255, 255, 255, 255, 255, 255, 0, 0,
    ]);
    expect([...(enlarged?.part.alpha ?? [])]).toEqual([
      255, 255, 223, 159, 96, 32, 0, 0,
    ]);
  });

  it("is undefined when no part of the picture is in the region", () => {
    const picture = { width: 2, height: 1, values: new Uint8ClampedArray(2) };
    expect(
      enlargedRegion(
        picture,
        { x: 0, y: 0, scale: 4 },
        { left: 20, top: 0, right: 30, bottom: 4 },
        4,
      ),
    ).toBeUndefined();
  });

  it("makes ink of an enlarged sharp edge with no partly covered pixels", () => {
    // A black pixel beside a white one, six document pixels each.
    const picture = {
      width: 2,
      height: 1,
      values: Uint8ClampedArray.from([0, 255]),
    };
    const place = { x: 0, y: 0, scale: 6 };
    const region = { left: 0, top: 0, right: 12, bottom: 6 };
    const factor = enlargeFactor(2, 1, place, region);
    expect(factor).toBe(6);
    const enlarged = enlargedRegion(picture, place, region, factor);
    if (enlarged === undefined) throw new Error("no part");
    const ink = traceRegion(
      enlarged.part,
      enlarged.place,
      128,
      false,
      enlarged.edge,
    );
    // The black pixel's own six document pixels, every row full ink.
    expect(ink?.x).toBe(0);
    expect(ink?.width).toBe(6);
    expect(ink?.height).toBe(6);
    expect(new Set(ink?.alpha)).toEqual(new Set([255]));
    // Ink at the picture's own resolution, as before, is one pixel to be
    // enlarged six times over, softening its edge across them.
    const coarse = traceInk(picture, place, 128, false, region);
    expect(coarse?.width).toBe(1);
  });

  it("narrows the threshold's ramp to about one sample however enlarged", () => {
    // A black pixel beside a white one, sixteen document pixels each: the
    // full ramp would spread the edge over two samples.
    const picture = {
      width: 2,
      height: 1,
      values: Uint8ClampedArray.from([0, 255]),
    };
    const place = { x: 0, y: 0, scale: 16 };
    const region = { left: 0, top: 0, right: 32, bottom: 1 };
    const enlarged = enlargedRegion(picture, place, region, 16);
    if (enlarged === undefined) throw new Error("no part");
    expect(enlarged.edge).toBeCloseTo(255 / 16);
    const partial = (edge: number) =>
      [
        ...(traceRegion(enlarged.part, enlarged.place, 128, false, edge)
          ?.alpha ?? []),
      ].filter((value) => value > 0 && value < 255);
    // The edge falls between two samples: nearly full and nearly empty, where
    // the full ramp leaves both well short.
    expect(partial(enlarged.edge)).toEqual([248, 8]);
    expect(partial(thresholdEdge)).toEqual([187, 68]);
  });

  it("keeps to the picture pixels in the region, however the division rounds", () => {
    // Picture pixels 70 and 71 lie in the region; dividing its left edge by
    // the finer scale rounds down to a sample of pixel 69.
    const picture = {
      width: 115,
      height: 1,
      values: new Uint8ClampedArray(115),
    };
    const place = { x: 5.6, y: 0, scale: 2.33 };
    const region = {
      left: 5.6 + 70 * 2.33,
      top: 0,
      right: 5.6 + 72 * 2.33,
      bottom: 1,
    };
    expect(regionBounds(115, 1, place, region)).toMatchObject({
      left: 70,
      right: 72,
    });
    const enlarged = enlargedRegion(picture, place, region, 3);
    expect(enlarged?.part.left).toBe(210);
    expect(enlarged?.part.width).toBe(6);
  });
});

describe("ink of a dim picture", () => {
  const side = 38;
  const place = { x: 0, y: 0, scale: 2.4 };
  const region = { left: 0, top: 0, right: 92, bottom: 92 };

  /** The finer samples of a picture of `values`, as its enlargement takes. */
  function samples(values: Uint8ClampedArray) {
    const picture = { width: side, height: side, values };
    const factor = enlargeFactor(side, side, place, region);
    const enlarged = enlargedRegion(picture, place, region, factor);
    if (enlarged === undefined) throw new Error("no part");
    return enlarged;
  }

  /** The ink of a picture of `values` at `threshold`, by its finer samples. */
  function ink(values: Uint8ClampedArray, threshold: number, light = true) {
    const { part, place: fine, edge } = samples(values);
    const traced = traceRegion(part, fine, threshold, light, edge);
    if (traced === undefined) throw new Error("no ink");
    return traced.alpha;
  }

  /** The share of the inked pixels in `alpha` that are partly covered. */
  function partial(alpha: Uint8ClampedArray): number {
    const inked = alpha.filter((value) => value > 0);
    return inked.filter((value) => value < 255).length / inked.length;
  }

  it("has edges as sharp as the same picture in full contrast", () => {
    const dim = dimH(side);
    const defaults = inkDefaults({ values: dim, width: side, height: side });
    expect(defaults.light).toBe(true);
    const bright = dimH(side, { ground: 0, ink: 255 });
    const { threshold } = inkDefaults({
      values: bright,
      width: side,
      height: side,
    });
    const brightShare = partial(ink(bright, threshold));
    expect(brightShare).toBeLessThan(0.16);
    expect(partial(ink(dim, defaults.threshold))).toBeLessThan(
      brightShare + 0.02,
    );
  });

  it("is sharper than the whole ramp, which spans most of its levels", () => {
    const values = dimH(side);
    const { threshold } = inkDefaults({ values, width: side, height: side });
    const whole = thresholdAlpha(samples(values).part.values, threshold, true);
    expect(partial(whole)).toBeGreaterThan(0.45);
    expect(partial(ink(values, threshold))).toBeLessThan(0.16);
  });

  it("keeps its edges sharp past a bright element, by a threshold set by hand", () => {
    const values = dimH(side);
    const middle = (dimLevels.ground + dimLevels.ink) / 2;
    const plain = partial(ink(values, middle));
    // A bright label in a corner, which the default threshold would go to.
    for (let y = 0; y < 3; y++) values.fill(255, y * side, y * side + 6);
    expect(partial(ink(values, middle))).toBeCloseTo(plain, 2);
  });

  it("starts with light ink, with a bright label on its border too", () => {
    // The H's stems run off its top and bottom: an eighth of its border.
    const values = dimH(side);
    expect(inkDefaults({ values, width: side, height: side }).light).toBe(true);
    for (let y = 0; y < 3; y++) values.fill(255, y * side, y * side + 6);
    expect(inkDefaults({ values, width: side, height: side }).light).toBe(true);
  });

  it("sharpens a picture shown at its own pixels too", () => {
    const values = dimH(side);
    const { threshold } = inkDefaults({ values, width: side, height: side });
    const traced = traceInk(
      { width: side, height: side, values },
      { x: 0, y: 0, scale: 1 },
      threshold,
      true,
      { left: 0, top: 0, right: side, bottom: side },
    );
    const whole = thresholdAlpha(values, threshold, true);
    expect(partial(traced?.alpha ?? new Uint8ClampedArray())).toBeLessThan(
      partial(whole) / 2,
    );
  });

  it("leaves a picture of black and white as the whole ramp makes it", () => {
    const values = Uint8ClampedArray.from([0, 0, 120, 255, 255, 255, 0, 255]);
    const picture = { width: 8, height: 1, values };
    const traced = traceInk(picture, { x: 0, y: 0, scale: 1 }, 128, false, {
      left: 0,
      top: 0,
      right: 8,
      bottom: 1,
    });
    const whole = thresholdAlpha(values, 128, false);
    expect(traced?.alpha).toEqual(whole.subarray(0, 7));
  });

  it("keeps the whole ramp for a picture with transparency", () => {
    // Dim tones, and one within the ramp, in a glyph on a clear ground.
    const values = Uint8ClampedArray.from([8, 8, 40, 50, 50]);
    const alpha = Uint8ClampedArray.from([0, 255, 255, 255, 255]);
    const traced = traceInk(
      { width: 5, height: 1, values, alpha },
      { x: 0, y: 0, scale: 1 },
      29,
      true,
      { left: 0, top: 0, right: 5, bottom: 1 },
    );
    // A ramp narrowed to the 42 levels' share would make the 40 full ink.
    expect([...(traced?.alpha ?? [])]).toEqual([219, 255, 255]);
  });

  it("still gives no ink and all ink at the threshold's ends", () => {
    const part = {
      values: dimH(side),
      width: side,
      height: side,
      left: 0,
      top: 0,
    };
    const own = { x: 0, y: 0, scale: 1 };
    expect(traceRegion(part, own, thresholdRange.max, true)).toBeUndefined();
    const all = traceRegion(part, own, thresholdRange.min, true);
    expect(new Set(all?.alpha)).toEqual(new Set([255]));
  });
});
