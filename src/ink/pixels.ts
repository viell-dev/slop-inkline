// Pixel rules that need no canvas: where the ink is, and how a picture's
// pixels become ink when a file without a record is opened.

import {
  finished,
  finishedSliced,
  slicer,
  type Pausing,
  type Steps,
} from "../format/png.ts";
import { limits, unitsPerPixel } from "../format/record.ts";
import type { Bounds } from "./geometry.ts";
import { inkGrey } from "./render.ts";

/** Pixels as a canvas's `ImageData` holds them: RGBA, row by row. */
export interface RgbaPixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/** The smallest rectangle holding every pixel with any alpha, if any does. */
export function inkBounds(pixels: RgbaPixels): Bounds | undefined {
  const { width, height, data } = pixels;
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((data[(y * width + x) * 4 + 3] ?? 0) === 0) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return right === -1
    ? undefined
    : { left, top, right: right + 1, bottom: bottom + 1 };
}

/** Alpha on a rectangular grid at one pixel per drawing pixel. */
export interface PlacedAlpha {
  /** One value per pixel, row by row. */
  readonly alpha: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
  /** The grid's top left corner, in drawing pixels. */
  readonly left: number;
  readonly top: number;
}

/**
 * What a saved image shows of its base layer, from three drawings of the
 * image, all its own size: `alone`, the base layer drawn alone; `bare`, the
 * strokes drawn without it; and `drawn`, both. It is the base layer's alpha
 * from `alone`, on the image's own pixels, but none where `bare` and `drawn`
 * agree, as the strokes leave nothing of it there: an eraser took it, or a
 * pen covered it. So drawing the record again with this as its base layer
 * gives `drawn` exactly, as each pixel is drawn apart from the others.
 * Cropped to the pixels left, or undefined when none is.
 */
export function shownBase(
  alone: RgbaPixels,
  bare: RgbaPixels,
  drawn: RgbaPixels,
): PlacedAlpha | undefined {
  const { width, height } = alone;
  for (const other of [bare, drawn]) {
    if (other.width !== width || other.height !== height) {
      throw new RangeError("the drawings are not the same size");
    }
  }
  const kept = new Uint8ClampedArray(width * height);
  for (let index = 0; index < kept.length; index++) {
    const at = index * 4 + 3;
    if (bare.data[at] !== drawn.data[at]) kept[index] = alone.data[at] ?? 0;
  }
  return placedAlpha(kept, width);
}

/** First image pixel a source axis can reach, and whether it also reaches the next. */
export interface SampledAxis {
  readonly start: number;
  readonly spread: boolean;
}

/**
 * Clears source pixels that reach none of the visible image pixels. A
 * one-to-one draw can copy a source pixel or share it between the two
 * neighbouring positions along each axis. `shown` already excludes pixels
 * outside the image and ones where the strokes hide the base. The source
 * grid and every remaining alpha value stay the same.
 */
export function clearHiddenSource(
  source: RgbaPixels,
  shown: PlacedAlpha,
  across: SampledAxis,
  down: SampledAxis,
): boolean {
  const hasInk = (x: number, y: number): boolean =>
    x >= 0 &&
    x < shown.width &&
    y >= 0 &&
    y < shown.height &&
    shown.alpha[y * shown.width + x] !== 0;
  let cleared = false;
  for (let y = 0; y < source.height; y++) {
    const row = y + down.start - shown.top;
    for (let x = 0; x < source.width; x++) {
      const at = (y * source.width + x) * 4 + 3;
      if (source.data[at] === 0) continue;
      const column = x + across.start - shown.left;
      if (
        hasInk(column, row) ||
        (across.spread && hasInk(column + 1, row)) ||
        (down.spread &&
          (hasInk(column, row + 1) ||
            (across.spread && hasInk(column + 1, row + 1))))
      ) {
        continue;
      }
      source.data[at] = 0;
      cleared = true;
    }
  }
  return cleared;
}

/** The ink a drawing leaves: its alpha, cropped as {@link placedAlpha} does. */
export function drawnAlpha(pixels: RgbaPixels): PlacedAlpha | undefined {
  const alpha = new Uint8ClampedArray(pixels.width * pixels.height);
  for (let index = 0; index < alpha.length; index++) {
    alpha[index] = pixels.data[index * 4 + 3] ?? 0;
  }
  return placedAlpha(alpha, pixels.width);
}

/**
 * `alpha`, one value per pixel of an image `width` pixels wide, cropped to the
 * pixels above zero, with where they are in it; undefined when none is.
 */
export function placedAlpha(
  alpha: Uint8ClampedArray,
  width: number,
): PlacedAlpha | undefined {
  const bounds = alphaBounds(alpha, width);
  if (bounds === undefined) return undefined;
  return {
    alpha: cropAlpha(alpha, width, bounds),
    width: bounds.right - bounds.left,
    height: bounds.bottom - bounds.top,
    left: bounds.left,
    top: bounds.top,
  };
}

/** How many pixels go by between places to pause, a few milliseconds' work. */
const slicePixels = 256 * 1024;

/** {@link inkAlpha} as steps. */
function* inkAlphaSteps(pixels: RgbaPixels): Steps<Uint8ClampedArray> {
  const { width, height, data } = pixels;
  const alpha = new Uint8ClampedArray(width * height);
  let opaque = true;
  for (let start = 0; start < alpha.length && opaque; start += slicePixels) {
    const end = Math.min(alpha.length, start + slicePixels);
    for (let index = start; index < end; index++) {
      if ((data[index * 4 + 3] ?? 0) !== 255) {
        opaque = false;
        break;
      }
    }
    yield;
  }
  for (let start = 0; start < alpha.length; start += slicePixels) {
    const end = Math.min(alpha.length, start + slicePixels);
    for (let index = start; index < end; index++) {
      const offset = index * 4;
      if (opaque) {
        // Rec. 709 luminance weights on the stored values.
        const luminance =
          0.2126 * (data[offset] ?? 0) +
          0.7152 * (data[offset + 1] ?? 0) +
          0.0722 * (data[offset + 2] ?? 0);
        alpha[index] = 255 - Math.round(luminance);
      } else {
        alpha[index] = data[offset + 3] ?? 0;
      }
    }
    yield;
  }
  return alpha;
}

/**
 * The ink a picture holds, as one alpha value per pixel. A picture with any
 * transparency keeps its alpha. A fully opaque one, such as a screenshot, is
 * dark ink on a light ground: its alpha is 255 minus its luminance, so white
 * becomes empty and black full ink.
 */
export function inkAlpha(pixels: RgbaPixels): Uint8ClampedArray {
  return finished(inkAlphaSteps(pixels));
}

/** {@link inkAlpha} for a large picture, a little at a time. */
export function inkAlphaSliced(
  pixels: RgbaPixels,
  options: Pausing = {},
): Promise<Uint8ClampedArray> {
  return finishedSliced(inkAlphaSteps(pixels), options);
}

/**
 * Sets every pixel's colour to the ink's grey, in place, keeping its alpha:
 * what a canvas holds varies with its rounding, and is black where it is
 * transparent, but a symbol's pixels are all of one grey.
 */
export function greyInk(data: Uint8ClampedArray): void {
  for (let index = 0; index < data.length; index += 4) {
    data[index] = inkGrey;
    data[index + 1] = inkGrey;
    data[index + 2] = inkGrey;
  }
}

/** {@link inkPixels} as steps. */
function* inkPixelsSteps(
  width: number,
  height: number,
  alpha: Uint8ClampedArray,
): Steps<Uint8ClampedArray<ArrayBuffer>> {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let start = 0; start < width * height; start += slicePixels) {
    const end = Math.min(width * height, start + slicePixels);
    data.fill(inkGrey, start * 4, end * 4);
    for (let index = start; index < end; index++) {
      data[index * 4 + 3] = alpha[index] ?? 0;
    }
    yield;
  }
  return data;
}

/** RGBA pixels of grey ink with the given alpha, ready to encode as PNG. */
export function inkPixels(
  width: number,
  height: number,
  alpha: Uint8ClampedArray,
): Uint8ClampedArray<ArrayBuffer> {
  return finished(inkPixelsSteps(width, height, alpha));
}

/** {@link inkPixels} for a large picture, a little at a time. */
export function inkPixelsSliced(
  width: number,
  height: number,
  alpha: Uint8ClampedArray,
  options: Pausing = {},
): Promise<Uint8ClampedArray<ArrayBuffer>> {
  return finishedSliced(inkPixelsSteps(width, height, alpha), options);
}

/**
 * Each pixel's luminance, from 0 for black to 255 for white, with Rec. 709
 * weights on the stored values, as if the picture lay on white: a
 * transparent pixel counts as white, like the paper around dark ink.
 */
export function luminance(pixels: RgbaPixels): Uint8ClampedArray {
  const { width, height, data } = pixels;
  const values = new Uint8ClampedArray(width * height);
  for (let index = 0; index < values.length; index++) {
    const offset = index * 4;
    const alpha = (data[offset + 3] ?? 0) / 255;
    const own =
      0.2126 * (data[offset] ?? 0) +
      0.7152 * (data[offset + 1] ?? 0) +
      0.0722 * (data[offset + 2] ?? 0);
    values[index] = Math.round(own * alpha + 255 * (1 - alpha));
  }
  return values;
}

/**
 * The threshold that best splits `values` into dark and light, by Otsu's
 * method: the one that makes the two groups' means lie furthest apart,
 * weighted by their sizes. Values below it are dark. Where thresholds split
 * equally well, as all between two values with none in between do, the
 * middle one wins, so that the picture's edges ramp evenly across it. A
 * picture of one value throughout gives the middle, 128.
 */
export function otsuThreshold(values: Uint8ClampedArray): number {
  const counts = new Uint32Array(256);
  // eslint-disable-next-line @typescript-eslint/prefer-for-of -- for...of over a typed array is many times slower in V8
  for (let index = 0; index < values.length; index++) {
    const value = values[index] ?? 0;
    counts[value] = (counts[value] ?? 0) + 1;
  }
  const total = values.length;
  let sum = 0;
  for (let value = 0; value < 256; value++) {
    sum += value * (counts[value] ?? 0);
  }
  let darkCount = 0;
  let darkSum = 0;
  let best = -1;
  let first = 128;
  let last = 128;
  for (let value = 0; value < 255; value++) {
    darkCount += counts[value] ?? 0;
    darkSum += value * (counts[value] ?? 0);
    const lightCount = total - darkCount;
    if (darkCount === 0 || lightCount === 0) continue;
    const apart = darkSum / darkCount - (sum - darkSum) / lightCount;
    const between = darkCount * lightCount * apart * apart;
    // Equal but for rounding, as across a run of empty values.
    const tie = 1e-9 * Math.max(1, best);
    if (between > best + tie) {
      best = between;
      first = value + 1;
      last = value + 1;
    } else if (between >= best - tie) {
      last = value + 1;
    }
  }
  return Math.round((first + last) / 2);
}

/**
 * Whether the ink in `values` is likely light on a dark ground, as in many
 * games' screenshots: whether more of it lies below `threshold` than at or
 * above it. Ink is the smaller part of a picture of a symbol.
 */
export function lightInk(
  values: Uint8ClampedArray,
  threshold: number,
): boolean {
  let dark = 0;
  // eslint-disable-next-line @typescript-eslint/prefer-for-of -- for...of over a typed array is many times slower in V8
  for (let index = 0; index < values.length; index++) {
    if ((values[index] ?? 0) < threshold) dark++;
  }
  return dark > values.length - dark;
}

/**
 * The share of a part's border that one side of the threshold needs for
 * {@link borderLightInk} to take it as the ground. A symbol against one edge
 * of a square part, as in a crop that leaves no margin there, covers at most
 * a quarter of it; a part cut through a symbol has more of it mixed.
 */
const groundBorder = 3 / 4;

/**
 * Whether the ink in a part of a picture is light, by the pixels along its
 * four edges. A symbol is cropped or framed with some of its ground around
 * it, so they are almost always ground, and the ink is on the other side of
 * `threshold`, however much of the part it covers. Undefined where neither
 * side holds {@link groundBorder} of them, as where the part is cut through a
 * symbol.
 */
export function borderLightInk(
  part: Luminance,
  threshold: number,
): boolean | undefined {
  const { values, width, height } = part;
  let dark = 0;
  let count = 0;
  for (let y = 0; y < height; y++) {
    // Every pixel of the top and bottom rows, and the two ends of each other.
    const step = y === 0 || y === height - 1 ? 1 : Math.max(1, width - 1);
    const end = (y + 1) * width;
    for (let index = y * width; index < end; index += step) {
      if ((values[index] ?? 0) < threshold) dark++;
      count++;
    }
  }
  const share = dark / count;
  if (share >= groundBorder) return true;
  if (share <= 1 - groundBorder) return false;
  return undefined;
}

/**
 * How many luminance levels a threshold's edge spans in a picture of black
 * and white: pixels within half of it from the threshold get part of an ink's
 * alpha, so that the edges of a picture's shapes stay as smooth as they were.
 * Less contrast narrows it, as {@link traceRegion} says.
 */
export const thresholdEdge = 32;

/**
 * The thresholds the editor offers: half an edge past each end of the values,
 * so that one end leaves no ink and the other makes everything ink.
 */
export const thresholdRange = {
  min: -thresholdEdge / 2,
  max: 256 + thresholdEdge / 2,
} as const;

/**
 * The ink in `values` by a threshold, as one alpha per pixel: dark values
 * become ink, or light ones with `light`, full well past the threshold and
 * none well short of it, with a ramp of `edge` levels across it,
 * {@link thresholdEdge} unless finer samples need a narrower one.
 */
export function thresholdAlpha(
  values: Uint8ClampedArray,
  threshold: number,
  light: boolean,
  edge = thresholdEdge,
): Uint8ClampedArray {
  const table = new Uint8ClampedArray(256);
  for (let value = 0; value < 256; value++) {
    // The middle of the ramp lies halfway between the last dark level and
    // the threshold, the first light one.
    const past = light ? value - threshold + 0.5 : threshold - 0.5 - value;
    table[value] = Math.round((past / edge + 0.5) * 255);
  }
  const alpha = new Uint8ClampedArray(values.length);
  for (let index = 0; index < values.length; index++) {
    alpha[index] = table[values[index] ?? 0] ?? 0;
  }
  return alpha;
}

/**
 * The middle one of the values from `from` up to `to`, by `counts` of each;
 * undefined when none lies there.
 */
function medianBetween(
  counts: Uint32Array,
  from: number,
  to: number,
): number | undefined {
  let total = 0;
  for (let value = from; value < to; value++) total += counts[value] ?? 0;
  let seen = 0;
  for (let value = from; value < to; value++) {
    seen += counts[value] ?? 0;
    if (total > 0 && seen * 2 >= total) return value;
  }
  return undefined;
}

/**
 * How far apart the two sides of `threshold` lie in `values`: the median of
 * those at or above it less the median of those below it, so that a few
 * bright pixels far from the shapes being traced count for little. With none
 * on one side, as for a threshold past all of them, the distance from the
 * threshold to the other side's median, so that moving it on past them fades
 * the ink rather than making more; 255 for no values. From 1 to 255.
 */
export function thresholdContrast(
  values: Uint8ClampedArray,
  threshold: number,
): number {
  return contrastOf(valueCounts(values), threshold);
}

/** How many of `values` there are of each level. */
function valueCounts(values: Uint8ClampedArray): Uint32Array {
  const counts = new Uint32Array(256);
  // eslint-disable-next-line @typescript-eslint/prefer-for-of -- for...of over a typed array is many times slower in V8
  for (let index = 0; index < values.length; index++) {
    const value = values[index] ?? 0;
    counts[value] = (counts[value] ?? 0) + 1;
  }
  return counts;
}

/** {@link thresholdContrast} of the values `counts` holds. */
function contrastOf(counts: Uint32Array, threshold: number): number {
  const middle = Math.min(256, Math.max(0, Math.ceil(threshold)));
  const dark = medianBetween(counts, 0, middle);
  const light = medianBetween(counts, middle, 256);
  const apart =
    dark === undefined
      ? light === undefined
        ? 255
        : light - threshold
      : light === undefined
        ? threshold - dark
        : light - dark;
  return Math.min(255, Math.max(1, apart));
}

/**
 * How many levels a ramp can differ by from the next threshold's. Then each half
 * of it changes by no more than the level the threshold moves, so that ink only
 * ever fades as the slider moves away from it.
 */
const rampStep = 2;

/**
 * The ramp of `threshold` in a part of a picture with these `values`, where
 * `edge` is its ramp in a picture of black and white: that share of its
 * {@link thresholdContrast}, so that a dim picture's edges are as sharp as a
 * bright one's. Contrast can jump from one threshold to the next, as past the
 * brightest of some strokes, with only a label left on the light side, and the
 * jump would make a trace of the strokes come back as the slider moves away
 * from them. So a ramp is also at most {@link rampStep} levels a step wider than
 * those of the thresholds around it. That only ever narrows it, so that no edge
 * is softer for it.
 */
export function thresholdRamp(
  values: Uint8ClampedArray,
  threshold: number,
  edge: number,
): number {
  return rampOf(valueCounts(values), threshold, edge);
}

/** {@link thresholdRamp} of tones already counted. */
function rampOf(counts: Uint32Array, threshold: number, edge: number): number {
  const own = (edge * contrastOf(counts, threshold)) / 255;
  const reach = Math.ceil(own / rampStep);
  let ramp = own;
  for (
    let other = Math.ceil(threshold) - reach;
    other <= threshold + reach;
    other++
  ) {
    const there = (edge * contrastOf(counts, other)) / 255;
    ramp = Math.min(ramp, there + rampStep * Math.abs(threshold - other));
  }
  return ramp;
}

/**
 * The smallest rectangle holding every value above zero in `alpha`, one
 * value per pixel of an image `width` pixels wide, if any is.
 */
export function alphaBounds(
  alpha: Uint8ClampedArray,
  width: number,
): Bounds | undefined {
  const height = width === 0 ? 0 : Math.floor(alpha.length / width);
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    // Only the two edges of the ink on a row can change the bounds.
    const row = y * width;
    let first = 0;
    while (first < width && alpha[row + first] === 0) first++;
    if (first === width) continue;
    let last = width - 1;
    while (last > first && alpha[row + last] === 0) last--;
    left = Math.min(left, first);
    right = Math.max(right, last);
    top = Math.min(top, y);
    bottom = y;
  }
  return right === -1
    ? undefined
    : { left, top, right: right + 1, bottom: bottom + 1 };
}

/** The part of `alpha`, `width` values a row, that `bounds` holds. */
export function cropAlpha(
  alpha: Uint8ClampedArray,
  width: number,
  bounds: Bounds,
): Uint8ClampedArray {
  const across = bounds.right - bounds.left;
  const output = new Uint8ClampedArray(across * (bounds.bottom - bounds.top));
  for (let y = bounds.top; y < bounds.bottom; y++) {
    output.set(
      alpha.subarray(y * width + bounds.left, y * width + bounds.right),
      (y - bounds.top) * across,
    );
  }
  return output;
}

/** Where a picture sits in the document. */
export interface PicturePlace {
  /** Its left and top edges, in document pixels. */
  readonly x: number;
  readonly y: number;
  /** Document pixels per picture pixel. */
  readonly scale: number;
}

/** A picture's luminance, one value per pixel, as {@link luminance} gives. */
export interface Luminance {
  readonly width: number;
  readonly height: number;
  readonly values: Uint8ClampedArray;
  /**
   * Each pixel's own alpha, when any pixel is not fully opaque: its ink is
   * no more opaque than it is, so that a transparent ground stays empty.
   */
  readonly alpha?: Uint8ClampedArray;
}

/**
 * A picture's luminance and, when any pixel is not fully opaque, each
 * pixel's alpha, as {@link traceInk} takes them. With alpha, the luminance
 * is each pixel's own colour's, not laid on white, since the alpha limits
 * the ink by itself: an anti-aliased edge is the glyph's colour, part
 * opaque.
 */
export function pictureLuminance(pixels: RgbaPixels): Luminance {
  const { width, height, data } = pixels;
  const alpha = new Uint8ClampedArray(width * height);
  let opaque = true;
  for (let index = 0; index < alpha.length; index++) {
    const value = data[index * 4 + 3] ?? 0;
    alpha[index] = value;
    if (value !== 255) opaque = false;
  }
  if (opaque) return { width, height, values: luminance(pixels) };
  const values = new Uint8ClampedArray(width * height);
  for (let index = 0; index < values.length; index++) {
    const offset = index * 4;
    values[index] = Math.round(
      0.2126 * (data[offset] ?? 0) +
        0.7152 * (data[offset + 1] ?? 0) +
        0.0722 * (data[offset + 2] ?? 0),
    );
  }
  return { width, height, values, alpha };
}

/**
 * The largest picture the preview traces, in pixels: a larger one is traced
 * from a smaller copy, which is still finer than the surface shows it.
 */
export const maxPreviewPixels = 1024 * 1024;

/**
 * How much smaller, across and down, the copy of a picture of `width` ×
 * `height` pixels that the preview traces is: 1 for one within
 * {@link maxPreviewPixels}.
 */
export function previewFactor(width: number, height: number): number {
  return Math.max(1, Math.ceil(Math.sqrt((width * height) / maxPreviewPixels)));
}

/**
 * `picture` made `factor` times smaller across and down: each alpha the
 * mean of the block it stands for, and each value its mean, weighted by
 * alpha where there is any, so that a transparent pixel's colour counts for
 * nothing. The blocks at the right and bottom edges may be smaller.
 */
export function shrinkLuminance(picture: Luminance, factor: number): Luminance {
  if (factor <= 1) return picture;
  const width = Math.ceil(picture.width / factor);
  const height = Math.ceil(picture.height / factor);
  const own = picture.alpha;
  const values = new Uint8ClampedArray(width * height);
  const alpha =
    own === undefined ? undefined : new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    const top = y * factor;
    const bottom = Math.min(picture.height, top + factor);
    for (let x = 0; x < width; x++) {
      const left = x * factor;
      const right = Math.min(picture.width, left + factor);
      let sum = 0;
      let weight = 0;
      for (let row = top; row < bottom; row++) {
        for (let column = left; column < right; column++) {
          const at = row * picture.width + column;
          const a = own === undefined ? 1 : (own[at] ?? 0);
          sum += (picture.values[at] ?? 0) * a;
          weight += a;
        }
      }
      const count = (bottom - top) * (right - left);
      values[y * width + x] = weight === 0 ? 0 : Math.round(sum / weight);
      if (alpha !== undefined)
        alpha[y * width + x] = Math.round(weight / count);
    }
  }
  return alpha === undefined
    ? { width, height, values }
    : { width, height, values, alpha };
}

/** One way across a base layer: its image's pixels, and where it is drawn. */
export interface BaseSpan {
  /** How many pixels its image has this way. */
  readonly size: number;
  /** Where it starts, in units. */
  readonly start: number;
  /** How long it is drawn, in units. */
  readonly length: number;
}

/** A base layer's ink, reduced by {@link reduceBaseAlpha}. */
export interface ReducedBase {
  /** How many pixels it has each way. */
  readonly width: number;
  readonly height: number;
  /** One alpha value per pixel, row by row. */
  readonly alpha: Uint8ClampedArray;
  /** Where it now goes, in units. */
  readonly across: Pick<BaseSpan, "start" | "length">;
  readonly down: Pick<BaseSpan, "start" | "length">;
}

/** The source pixels one pixel of a reduced span takes in. */
interface SpanPixel {
  /** The first of them. */
  readonly first: number;
  /** How much of it covers that one and each after it. */
  readonly parts: readonly number[];
}

/** Whether a span is drawn smaller than its image. */
function isReduced({ size, length }: BaseSpan): boolean {
  return size * unitsPerPixel > length;
}

/** The whole pixels of the drawing that a span reaches, in units. */
function wholePixels({ start, length }: BaseSpan): {
  start: number;
  length: number;
} {
  const first = Math.floor(start / unitsPerPixel) * unitsPerPixel;
  const end = Math.ceil((start + length) / unitsPerPixel) * unitsPerPixel;
  return { start: first, length: end - first };
}

/**
 * What each whole pixel of the drawing takes in of a span drawn smaller than
 * its image. Lengths are scaled by the image's size, so that a source pixel is
 * `length` long, a pixel of the drawing `unitsPerPixel * size`, and every
 * length here is an exact whole number. At the ends of the span a pixel can be
 * only partly covered, and its parts then add up to less than a whole pixel.
 */
function reducedPixels(span: BaseSpan): SpanPixel[] {
  const { size, start, length } = span;
  const reach = wholePixels(span);
  const pixels: SpanPixel[] = [];
  for (
    let edge = reach.start;
    edge < reach.start + reach.length;
    edge += unitsPerPixel
  ) {
    const from = (Math.max(edge, start) - start) * size;
    const to = (Math.min(edge + unitsPerPixel, start + length) - start) * size;
    const first = Math.floor(from / length);
    const parts: number[] = [];
    for (let pixel = first; pixel * length < to; pixel++) {
      const low = Math.max(from, pixel * length);
      parts.push(Math.min(to, (pixel + 1) * length) - low);
    }
    pixels.push({ first, parts });
  }
  return pixels;
}

/** Each pixel of a span that keeps its own, whole. */
function ownPixels(size: number): SpanPixel[] {
  return Array.from({ length: size }, (_, first) => ({ first, parts: [1] }));
}

/** Whether a base layer drawn across and down is reduced either way. */
export function baseIsReduced(across: BaseSpan, down: BaseSpan): boolean {
  return isReduced(across) || isReduced(down);
}

/**
 * The ink of an image drawn smaller than itself across, down, or both, as the
 * pixels of the drawing it falls on: each the exact mean of the area it
 * covers, in whole-number arithmetic, so that no source pixel is left out and
 * every browser stores the same values. A way it is not reduced keeps the
 * image's own pixels, and its place, for drawing to enlarge as it does.
 *
 * `row` gives one of the image's rows as RGBA, by its number from the top, so
 * that a large image, of up to 64 MiB of pixels, is read a little at a time,
 * with `pause` awaited every few milliseconds to let the page run.
 */
export async function reduceBaseAlpha(
  row: (index: number) => Uint8ClampedArray,
  across: BaseSpan,
  down: BaseSpan,
  { pause }: Pausing = {},
): Promise<ReducedBase> {
  const breather = slicer(pause);
  const columns = isReduced(across)
    ? reducedPixels(across)
    : ownPixels(across.size);
  const rows = isReduced(down) ? reducedPixels(down) : ownPixels(down.size);
  const whole =
    (isReduced(across) ? unitsPerPixel * across.size : 1) *
    (isReduced(down) ? unitsPerPixel * down.size : 1);
  const alpha = new Uint8ClampedArray(columns.length * rows.length);
  const sums = new Float64Array(columns.length);
  for (const [y, { first: top, parts: rowParts }] of rows.entries()) {
    sums.fill(0);
    for (const [index, rowPart] of rowParts.entries()) {
      const line = row(top + index);
      columns.forEach(({ first, parts }, x) => {
        let sum = 0;
        for (let at = 0; at < parts.length; at++) {
          sum += (parts[at] ?? 0) * (line[(first + at) * 4 + 3] ?? 0);
        }
        sums[x] = (sums[x] ?? 0) + rowPart * sum;
      });
      await breather();
    }
    sums.forEach((sum, x) => {
      alpha[y * columns.length + x] = Math.round(sum / whole);
    });
  }
  return {
    width: columns.length,
    height: rows.length,
    alpha,
    across: isReduced(across) ? wholePixels(across) : across,
    down: isReduced(down) ? wholePixels(down) : down,
  };
}

/**
 * Where to start making ink of part of a picture: the threshold by Otsu's
 * method, and whether the ink is light. On an opaque picture the ink is the
 * other side of the threshold from the part's border, as
 * {@link borderLightInk} judges, or where the border is mixed, the smaller
 * part, as {@link lightInk} does. Where the picture has transparency, its
 * fairly opaque pixels are the ink, and their own luminance says whether it
 * is light; where it has none, the smaller part is the ink.
 */
export function inkDefaults(part: Luminance): {
  threshold: number;
  light: boolean;
} {
  const { values, alpha } = part;
  if (alpha === undefined) return opaqueDefaults(part);
  let count = 0;
  // eslint-disable-next-line @typescript-eslint/prefer-for-of -- for...of over a typed array is many times slower in V8
  for (let index = 0; index < alpha.length; index++) {
    if ((alpha[index] ?? 0) >= 128) count++;
  }
  if (count === 0) {
    // Nothing fairly opaque to go by, and a border of clear pixels says
    // nothing of the ground: the smaller part is the ink.
    const threshold = otsuThreshold(values);
    return { threshold, light: lightInk(values, threshold) };
  }
  const ink = new Uint8ClampedArray(count);
  let at = 0;
  for (let index = 0; index < alpha.length; index++) {
    if ((alpha[index] ?? 0) >= 128) ink[at++] = values[index] ?? 0;
  }
  let darkest = 255;
  let lightest = 0;
  let sum = 0;
  // eslint-disable-next-line @typescript-eslint/prefer-for-of -- for...of over a typed array is many times slower in V8
  for (let index = 0; index < ink.length; index++) {
    const value = ink[index] ?? 0;
    darkest = Math.min(darkest, value);
    lightest = Math.max(lightest, value);
    sum += value;
  }
  // Ink of nearly one value, as a glyph of one colour is: a threshold past
  // all of it on the far side makes it all full ink, rather than cutting
  // through it.
  if (lightest - darkest < thresholdEdge) {
    const light = sum / ink.length >= 128;
    return light
      ? {
          threshold: Math.max(thresholdRange.min, darkest - thresholdEdge / 2),
          light,
        }
      : {
          threshold: Math.min(
            thresholdRange.max,
            lightest + thresholdEdge / 2 + 1,
          ),
          light,
        };
  }
  const threshold = otsuThreshold(ink);
  // The ink is all there is: light if most of it is.
  return { threshold, light: !lightInk(ink, threshold) };
}

/** {@link inkDefaults} of a part with no alpha. */
function opaqueDefaults(part: Luminance): {
  threshold: number;
  light: boolean;
} {
  const threshold = otsuThreshold(part.values);
  return {
    threshold,
    light: borderLightInk(part, threshold) ?? lightInk(part.values, threshold),
  };
}

/** Part of a picture's luminance, and where it starts in the picture. */
export interface Region {
  readonly values: Uint8ClampedArray;
  readonly alpha?: Uint8ClampedArray;
  /**
   * The picture's own values in this part, where `values` are finer samples
   * of them: those add values between its tones, not more of them.
   */
  readonly tones?: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly top: number;
}

/**
 * The picture pixels of a picture of `width` × `height` pixels at `place`
 * that lie within `region`, in document pixels, by whole picture pixels;
 * undefined when none do.
 */
export function regionBounds(
  width: number,
  height: number,
  place: PicturePlace,
  region: Bounds,
): Bounds | undefined {
  const { x, y, scale } = place;
  const left = Math.max(0, Math.floor((region.left - x) / scale));
  const right = Math.min(width, Math.ceil((region.right - x) / scale));
  const top = Math.max(0, Math.floor((region.top - y) / scale));
  const bottom = Math.min(height, Math.ceil((region.bottom - y) / scale));
  if (right <= left || bottom <= top) return undefined;
  return { left, top, right, bottom };
}

/**
 * How much smaller a copy of a picture at `place` the preview should trace,
 * for the part of it within `region`: just enough that the part is within
 * {@link maxPreviewPixels}, and 1, the picture itself, when it is already,
 * so that a picture zoomed in on shows as finely as Apply makes it.
 */
export function previewShrink(
  width: number,
  height: number,
  place: PicturePlace,
  region: Bounds,
): number {
  const bounds = regionBounds(width, height, place, region);
  if (bounds === undefined) return 1;
  return previewFactor(bounds.right - bounds.left, bounds.bottom - bounds.top);
}

/**
 * The luminance of the part of a picture at `place` that lies within
 * `region`, in document pixels, by whole picture pixels, with where that
 * part's top left corner is in the picture; undefined when no part does.
 */
export function regionValues(
  picture: Luminance,
  place: PicturePlace,
  region: Bounds,
): Region | undefined {
  const bounds = regionBounds(picture.width, picture.height, place, region);
  if (bounds === undefined) return undefined;
  const { left, top, right, bottom } = bounds;
  const width = right - left;
  const values = cropAlpha(picture.values, picture.width, bounds);
  const part = { values, width, height: bottom - top, left, top };
  return picture.alpha === undefined
    ? part
    : { ...part, alpha: cropAlpha(picture.alpha, picture.width, bounds) };
}

/**
 * How many times finer, across and down, to sample the part of a picture of
 * `width` × `height` pixels at `place` that lies within `region` before
 * making ink of it: enough that a sample is no larger than a document pixel,
 * so that the ink of an enlarged picture has edges as sharp as the document
 * shows, not as soft as one of the picture's pixels. 1, the picture itself,
 * for a picture no larger than the document shows it, or where finer samples
 * would be more than {@link maxPreviewPixels} or more than a base layer
 * holds a side.
 */
export function enlargeFactor(
  width: number,
  height: number,
  place: PicturePlace,
  region: Bounds,
): number {
  if (place.scale <= 1) return 1;
  const bounds = regionBounds(width, height, place, region);
  if (bounds === undefined) return 1;
  const across = bounds.right - bounds.left;
  const down = bounds.bottom - bounds.top;
  return Math.max(
    1,
    Math.min(
      Math.ceil(place.scale),
      Math.floor(limits.baseSize / Math.max(across, down)),
      Math.floor(Math.sqrt(maxPreviewPixels / (across * down))),
    ),
  );
}

/**
 * For samples `from` up to `to` along a side of a picture `size` pixels
 * long, sampled `factor` times finer: the pixels on each side of each
 * sample's centre, the nearest edge pixel standing in past the picture's
 * ends, and how far the sample lies from the first towards the second.
 */
function samplesAlong(
  from: number,
  to: number,
  factor: number,
  size: number,
): { before: Int32Array; after: Int32Array; past: Float64Array } {
  const count = to - from;
  const before = new Int32Array(count);
  const after = new Int32Array(count);
  const past = new Float64Array(count);
  for (let index = 0; index < count; index++) {
    const at = (from + index + 0.5) / factor - 0.5;
    const whole = Math.floor(at);
    before[index] = Math.min(size - 1, Math.max(0, whole));
    after[index] = Math.min(size - 1, Math.max(0, whole + 1));
    past[index] = at - whole;
  }
  return { before, after, past };
}

/**
 * The part of `picture` at `place` that lies within `region`, as
 * {@link regionValues} gives it, but from samples `factor` times finer across
 * and down, with where those samples are and the threshold's ramp for them.
 * Each sample is between the four pixels around it, by how near it is to
 * each: its alpha theirs, and its value theirs weighted by alpha where there
 * is any, so that a transparent pixel's colour counts for nothing. Undefined
 * when no part is in `region`.
 */
export function enlargedRegion(
  picture: Luminance,
  place: PicturePlace,
  region: Bounds,
  factor: number,
): { part: Region; place: PicturePlace; edge: number } | undefined {
  const coarse = regionBounds(picture.width, picture.height, place, region);
  const fine = { ...place, scale: place.scale / factor };
  const bounds = regionBounds(
    picture.width * factor,
    picture.height * factor,
    fine,
    region,
  );
  if (coarse === undefined || bounds === undefined) return undefined;
  // Within the picture pixels the region holds, by which enlargeFactor
  // bounds the samples: dividing by the finer scale can round one past them.
  const left = Math.max(bounds.left, coarse.left * factor);
  const top = Math.max(bounds.top, coarse.top * factor);
  const right = Math.min(bounds.right, coarse.right * factor);
  const bottom = Math.min(bounds.bottom, coarse.bottom * factor);
  if (right <= left || bottom <= top) return undefined;
  const width = right - left;
  const height = bottom - top;
  const columns = samplesAlong(left, right, factor, picture.width);
  const rows = samplesAlong(top, bottom, factor, picture.height);
  const source = picture.values;
  const own = picture.alpha;
  const values = new Uint8ClampedArray(width * height);
  const alpha =
    own === undefined ? undefined : new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    const upper = (rows.before[y] ?? 0) * picture.width;
    const lower = (rows.after[y] ?? 0) * picture.width;
    const down = rows.past[y] ?? 0;
    for (let x = 0; x < width; x++) {
      const across = columns.past[x] ?? 0;
      const near = columns.before[x] ?? 0;
      const far = columns.after[x] ?? 0;
      // Unrolled over the four pixels: this runs for up to a million samples.
      let a = (1 - across) * (1 - down);
      let b = across * (1 - down);
      let c = (1 - across) * down;
      let d = across * down;
      if (own !== undefined) {
        a *= own[upper + near] ?? 0;
        b *= own[upper + far] ?? 0;
        c *= own[lower + near] ?? 0;
        d *= own[lower + far] ?? 0;
      }
      const weight = a + b + c + d;
      const sum =
        a * (source[upper + near] ?? 0) +
        b * (source[upper + far] ?? 0) +
        c * (source[lower + near] ?? 0) +
        d * (source[lower + far] ?? 0);
      const at = y * width + x;
      values[at] = weight === 0 ? 0 : Math.round(sum / weight);
      if (alpha !== undefined) alpha[at] = Math.round(weight);
    }
  }
  const tones = cropAlpha(source, picture.width, coarse);
  const part = { values, tones, width, height, left, top };
  return {
    part: alpha === undefined ? part : { ...part, alpha },
    place: fine,
    // Between two pixels' centres, values change by at most 255 over
    // `factor` samples: a ramp no wider than that keeps an edge to about one
    // sample, however much the picture is enlarged.
    edge: Math.min(thresholdEdge, 255 / factor),
  };
}

/** A picture's ink: one alpha per pixel of part of it, and where that is. */
export interface TracedInk {
  readonly alpha: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
  /** The part's left and top edges, in document pixels. */
  readonly x: number;
  readonly y: number;
}

/**
 * The ink of a picture at `place` by a threshold, as {@link thresholdAlpha}
 * finds it, for the part of the picture that lies within `region`, in
 * document pixels, cropped to its ink; undefined when none is there.
 */
export function traceInk(
  picture: Luminance,
  place: PicturePlace,
  threshold: number,
  light: boolean,
  region: Bounds,
): TracedInk | undefined {
  const part = regionValues(picture, place, region);
  return part && traceRegion(part, place, threshold, light);
}

/** The ink of one part of a picture at a threshold, dark on light or `light`. */
export type RegionTrace = (
  threshold: number,
  light: boolean,
) => TracedInk | undefined;

/**
 * The ink of `part` of a picture at `place`, as {@link traceInk} finds it.
 * `edge` is the threshold's ramp in a black and white picture.
 */
export function traceRegion(
  part: Region,
  place: PicturePlace,
  threshold: number,
  light: boolean,
  edge = thresholdEdge,
): TracedInk | undefined {
  return prepareRegionTrace(part, place, edge)(threshold, light);
}

/**
 * Traces successive thresholds for one part of a picture, as
 * {@link traceRegion} does for one. An opaque picture's ramp is
 * {@link thresholdRamp}'s, from tones counted once, as the whole ramp would span
 * most of the levels between a dim picture's ground and its ink, and leave their
 * edges as soft as they were. A picture with transparency keeps the whole ramp:
 * its own alpha limits its edges, and its colours mean little where that is low.
 */
export function prepareRegionTrace(
  part: Region,
  place: PicturePlace,
  edge = thresholdEdge,
): RegionTrace {
  const own = part.alpha;
  const counts =
    own === undefined ? valueCounts(part.tones ?? part.values) : undefined;

  return (threshold, light) => {
    const ramp = counts === undefined ? edge : rampOf(counts, threshold, edge);
    const alpha = thresholdAlpha(part.values, threshold, light, ramp);
    if (own !== undefined) {
      for (let index = 0; index < alpha.length; index++) {
        alpha[index] = Math.round(
          ((alpha[index] ?? 0) * (own[index] ?? 0)) / 255,
        );
      }
    }
    const bounds = alphaBounds(alpha, part.width);
    if (bounds === undefined) return undefined;
    const { scale } = place;
    return {
      alpha: cropAlpha(alpha, part.width, bounds),
      width: bounds.right - bounds.left,
      height: bounds.bottom - bounds.top,
      x: place.x + (part.left + bounds.left) * scale,
      y: place.y + (part.top + bounds.top) * scale,
    };
  };
}
