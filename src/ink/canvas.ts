// Opening and saving symbols with the browser's own image decoder and canvas;
// the format module encodes the pixels. Everything here needs a browser; the
// rules it applies live in modules that unit tests can run.

import {
  carriedChunks,
  preservableChunks,
  readInk,
  writeInkFile,
  type CarriedChunk,
} from "../format/ink-file.ts";
import {
  encodeRgba,
  imageHeader,
  readChunks,
  readChunksSliced,
  slicer,
  writeChunks,
  type Pausing,
} from "../format/png.ts";
import {
  limits,
  unitsPerPixel,
  type BaseLayer,
  type InkRecord,
  type Stroke,
} from "../format/record.ts";
import {
  fitsFormat,
  moveDocument,
  recordFromDocument,
  type InkDocument,
} from "./document.ts";
import { crop, lineBox, type Bounds } from "./geometry.ts";
import { strokeBounds } from "./outline.ts";
import {
  baseIsReduced,
  clearHiddenSource,
  drawnAlpha,
  greyInk,
  inkAlphaSliced,
  inkBounds,
  inkPixels,
  inkPixelsSliced,
  reduceBaseAlpha,
  shownBase,
  type PlacedAlpha,
  type RgbaPixels,
  type SampledAxis,
  type TracedInk,
} from "./pixels.ts";
import { drawInk, inkColor, type DrawableBase } from "./render.ts";

/** The largest picture opened without a record, in pixels a side. */
export const maxPictureSize = limits.baseSize;

/** The widest canvas drawn on at once while looking for the ink. */
const tileWidth = 4096;

/** How many rows of a reduced base layer go onto its canvas at a time. */
const reducedRows = 64;

/** How many rows of a decoded image are drawn at a time. */
const bandRows = 128;

/**
 * Lets frames and input run, in a task of their own. A timer would too, but a
 * hidden window's timers are held back to about one a second, and a save of a
 * large symbol pauses hundreds of times.
 */
export function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(undefined);
  });
}

function canvas(width: number, height: number) {
  const surface = new OffscreenCanvas(width, height);
  const context = surface.getContext("2d", { willReadFrequently: true });
  if (context === null) throw new Error("no 2D canvas context");
  return { surface, context };
}

/**
 * Decodes a PNG file, after checking its structure and that it is at most
 * `maxSize` pixels a side, so that a crafted file cannot claim a huge image.
 * Colour profiles and gamma are ignored, and so is `eXIf`, whose orientation
 * Chromium would apply: the stored values are used as they are, as the format
 * specifies, whichever way a browser's defaults go. The image comes
 * premultiplied, as a canvas stores it: all that is read from it is its alpha,
 * and its colours where it is opaque, which that leaves as they are, and
 * Chromium 120 otherwise converts all of it again for each part that is drawn.
 */
export async function decodePng(
  bytes: Uint8Array,
  maxSize = maxPictureSize,
): Promise<ImageBitmap> {
  // What a CRC found would change nothing here: a browser's decoder has its say.
  const chunks = readChunks(bytes, () => false);
  const { width, height } = imageHeader(chunks);
  if (width > maxSize || height > maxSize) {
    throw new RangeError(
      `image is ${String(width)}×${String(height)}, larger than ${String(maxSize)} pixels a side`,
    );
  }
  const plain = chunks.some(({ type }) => type === "eXIf")
    ? writeChunks(chunks.filter(({ type }) => type !== "eXIf"))
    : bytes.slice();
  return createImageBitmap(new Blob([plain], { type: "image/png" }), {
    premultiplyAlpha: "premultiply",
    colorSpaceConversion: "none",
  });
}

/** An image's pixels, as RGBA. */
export function readPixels(image: ImageBitmap | OffscreenCanvas): RgbaPixels {
  const { surface, context } = canvas(image.width, image.height);
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, surface.width, surface.height);
}

/** {@link readPixels} for a large image, a band of rows at a time. */
async function readPixelsSliced(image: ImageBitmap): Promise<RgbaPixels> {
  const { width, height } = image;
  const { context } = canvas(width, Math.min(bandRows, height));
  const data = new Uint8ClampedArray(width * height * 4);
  const breather = slicer(nextTask);
  for (let top = 0; top < height; top += bandRows) {
    const rows = Math.min(bandRows, height - top);
    context.clearRect(0, 0, width, rows);
    context.drawImage(image, 0, top, width, rows, 0, 0, width, rows);
    data.set(context.getImageData(0, 0, width, rows).data, top * width * 4);
    await breather();
  }
  return { width, height, data };
}

/**
 * Encodes RGBA pixels as a PNG file. The format module does it rather than
 * the canvas: Chromium can hold a canvas's encoding back for seconds, until
 * the window has time to spare.
 */
export function encodePixels(pixels: RgbaPixels): Promise<Uint8Array> {
  return encodeRgba(pixels.width, pixels.height, pixels.data, {
    pause: nextTask,
  });
}

/** A drawing ready to edit: the document, and its base layer decoded. */
export interface EditableInk {
  readonly kind: "editable";
  readonly document: InkDocument;
  readonly base?: DrawableBase;
  /** The file's chunks to keep when it is saved again: text and the like. */
  readonly carried: readonly CarriedChunk[];
  /** How wide the symbol shows in the line box, in pixels, from 0. */
  readonly width: number;
  /** Whether this is a file's pixels, as it held no strokes to open. */
  readonly picture?: boolean;
}

/**
 * A file with a record that this version cannot use, which must not be edited,
 * since saving would replace it: one that a later version of Inkline wrote, or
 * one that is damaged, or breaks the format.
 */
export type UnusableInk =
  | { readonly kind: "newer-version"; readonly detail: string }
  | { readonly kind: "damaged"; readonly detail: string };

/**
 * A base layer for drawing. Its pixels are tinted to the ink's grey, keeping
 * their alpha, since a base layer's ink is its alpha whatever its colours. It
 * goes a band of rows at a time, as one draw of the largest takes half a second.
 */
export async function drawableBase(base: BaseLayer): Promise<DrawableBase> {
  const bitmap = await decodePng(base.png, limits.baseSize);
  try {
    const { width, height } = bitmap;
    const { surface, context } = canvas(width, height);
    const breather = slicer(nextTask);
    context.fillStyle = inkColor;
    for (let top = 0; top < height; top += bandRows) {
      const rows = Math.min(bandRows, height - top);
      context.save();
      // `source-in` clears whatever it does not cover, but for a clip.
      context.beginPath();
      context.rect(0, top, width, rows);
      context.clip();
      context.drawImage(bitmap, 0, top, width, rows, 0, top, width, rows);
      context.globalCompositeOperation = "source-in";
      context.fillRect(0, top, width, rows);
      context.restore();
      // A canvas puts off what it is asked to draw until something needs it,
      // which would leave all of this for one call, and no pause in it.
      context.getImageData(0, top, 1, 1);
      await breather();
    }
    return { ...base, image: surface };
  } finally {
    bitmap.close();
  }
}

/** A size in pixels as whole units, at least one. */
function drawnSize(pixels: number): number {
  return Math.max(1, Math.round(pixels * unitsPerPixel));
}

/**
 * A base layer from a picture's pixels: their ink, kept at the picture's own
 * resolution and scaled to fill the line box's height. Throws a `RangeError`
 * for a picture too large to open, or whose ink encodes to more bytes than a
 * base layer can hold.
 */
export async function baseFromPicture(
  bytes: Uint8Array,
): Promise<{ layer: BaseLayer; drawable: DrawableBase }> {
  const bitmap = await decodePng(bytes);
  let pixels: RgbaPixels;
  try {
    pixels = await readPixelsSliced(bitmap);
  } finally {
    bitmap.close();
  }
  const { width, height } = pixels;
  const options = { pause: nextTask };
  const alpha = await inkAlphaSliced(pixels, options);
  const png = await encodePixels({
    width,
    height,
    data: await inkPixelsSliced(width, height, alpha, options),
  });
  // A base layer that a record could not hold could never be saved.
  if (png.length > limits.baseBytes) {
    throw new RangeError(
      `a ${String(width)}×${String(height)} picture's ink takes ${String(png.length)} bytes, more than a base layer can hold (${String(limits.baseBytes)})`,
    );
  }
  const layer: BaseLayer = {
    x: 0,
    y: 0,
    width: drawnSize((width * lineBox.height) / height),
    height: drawnSize(lineBox.height),
    png,
  };
  return { layer, drawable: await drawableBase(layer) };
}

/**
 * A traced picture's ink, as `traceInk` finds it at `scale` document pixels
 * per pixel traced, ready to draw as a base layer at once: to preview it
 * while the threshold changes, without encoding it.
 */
export function previewInk(ink: TracedInk, scale: number): DrawableBase {
  const { surface, context } = canvas(ink.width, ink.height);
  context.putImageData(
    new ImageData(inkPixels(ink.width, ink.height, ink.alpha), ink.width),
    0,
    0,
  );
  return {
    x: Math.round(ink.x * unitsPerPixel),
    y: Math.round(ink.y * unitsPerPixel),
    width: drawnSize(ink.width * scale),
    height: drawnSize(ink.height * scale),
    image: surface,
  };
}

/**
 * A base layer of a traced picture's ink, as `traceInk` finds it at `scale`
 * document pixels per pixel traced. Throws a `RangeError` when the ink is
 * larger than a base layer can be, or encodes to more bytes than one can
 * hold.
 */
export async function baseFromInk(
  ink: TracedInk,
  scale: number,
): Promise<{ layer: BaseLayer; drawable: DrawableBase }> {
  const { width, height } = ink;
  if (width > limits.baseSize || height > limits.baseSize) {
    throw new RangeError(
      `the picture's ink is ${String(width)}×${String(height)} pixels, larger than a base layer can be (${String(limits.baseSize)} a side)`,
    );
  }
  const png = await encodePixels({
    width,
    height,
    data: inkPixels(width, height, ink.alpha),
  });
  if (png.length > limits.baseBytes) {
    throw new RangeError(
      `the picture's ink takes ${String(png.length)} bytes, more than a base layer can hold (${String(limits.baseBytes)})`,
    );
  }
  const layer: BaseLayer = {
    x: Math.round(ink.x * unitsPerPixel),
    y: Math.round(ink.y * unitsPerPixel),
    width: drawnSize(width * scale),
    height: drawnSize(height * scale),
    png,
  };
  return { layer, drawable: await drawableBase(layer) };
}

/** Ink made of a picture, put over the strokes it was made over. */
export interface InkOverStrokes {
  readonly layer: BaseLayer;
  readonly drawable: DrawableBase;
  /** How many strokes the drawing had, all under the ink. */
  readonly under: number;
  /** Those of them that stay strokes, drawn over the base layer. */
  readonly strokes: readonly Stroke[];
}

/**
 * Ink made of a picture, `made`, put over a drawing's `strokes` as its
 * preview shows it: whole, as none of the strokes, all drawn before it, erase
 * it, and with each stroke looking as it did. A base layer goes under every
 * stroke, so where an eraser stroke would take any of the ink away, the
 * strokes up to the last one that would are drawn, with the ink over them,
 * into a new base layer, on the document's own pixels within the line box, as
 * a save keeps it, and only those after them stay strokes. Otherwise the ink
 * goes under the strokes as they are. Throws a `RangeError` when what the
 * strokes drawn into the base layer leave makes it wider than one can be, or
 * more bytes than one can hold.
 */
export async function inkOverStrokes(
  made: { layer: BaseLayer; drawable: DrawableBase },
  strokes: readonly Stroke[],
): Promise<InkOverStrokes> {
  const under = strokes.length;
  // Only an eraser can cut the ink, so without one there is nothing to check.
  if (!strokes.some((stroke) => stroke.tool === "eraser")) {
    return { ...made, under, strokes };
  }
  const ink = await reducedBase(made.drawable, { pause: nextTask });
  const last = await lastCutting(ink, strokes);
  if (last === undefined) return { ...made, under, strokes };
  const joined = strokes.slice(0, last + 1);
  // What the strokes leave, measured a tile at a time, so that a stroke
  // erased far away takes no room; a little more, as a pixel at an edge of
  // the ink can depend on where on a canvas it is drawn.
  const left = Math.floor(pixelsOf(ink.x));
  const right = Math.ceil(pixelsOf(ink.x + ink.width));
  const shown = measureInk({ strokes: joined }, undefined)?.ink;
  const from = Math.min(left, (shown?.left ?? left) - joinMargin);
  const to = Math.max(right, (shown?.right ?? right) + joinMargin);
  tooWide(to - from - 2 * joinMargin);
  const { context } = canvas(to - from, lineBox.height);
  drawInk(context, joined, undefined, -from);
  drawInk(context, [], ink, -from);
  const placed = drawnAlpha(
    context.getImageData(0, 0, to - from, lineBox.height),
  );
  if (placed === undefined) return { ...made, under, strokes };
  tooWide(placed.width);
  const layer = await placedLayer(placed, from);
  if (layer.png.length > limits.baseBytes) {
    throw new RangeError(
      `with the strokes under it, the ink takes ${String(layer.png.length)} bytes, more than a base layer can hold (${String(limits.baseBytes)})`,
    );
  }
  return {
    layer,
    drawable: await drawableBase(layer),
    under,
    strokes: strokes.slice(last + 1),
  };
}

/** How far past the ink the strokes joined with it are measured to leave. */
const joinMargin = 2;

/**
 * Throws a `RangeError` for ink joined with the strokes under it `width`
 * pixels across, wider than a base layer can be.
 */
function tooWide(width: number): void {
  if (width > limits.baseSize) {
    throw new RangeError(
      `with the strokes under it, the ink is ${String(width)} pixels across, wider than a base layer can be (${String(limits.baseSize)})`,
    );
  }
}

/** A place in units as pixels. */
function pixelsOf(units: number): number {
  return units / unitsPerPixel;
}

/**
 * Which of `strokes` is the last eraser stroke to take any of `ink` away, on
 * the document's own pixels, if any is.
 */
async function lastCutting(
  ink: DrawableBase,
  strokes: readonly Stroke[],
): Promise<number | undefined> {
  const left = Math.floor(pixelsOf(ink.x));
  const right = Math.ceil(pixelsOf(ink.x + ink.width));
  const { context } = canvas(right - left, lineBox.height);
  const drawn = (over: readonly Stroke[]): Uint8ClampedArray => {
    context.clearRect(0, 0, right - left, lineBox.height);
    drawInk(context, over, ink, -left);
    return context.getImageData(0, 0, right - left, lineBox.height).data;
  };
  const alone = drawn([]);
  const breather = slicer(nextTask);
  for (let index = strokes.length - 1; index >= 0; index--) {
    const stroke = strokes[index];
    if (stroke?.tool !== "eraser") continue;
    // Within a pixel of its outline, as an edge pixel takes in some of it.
    const bounds = strokeBounds(stroke);
    if (
      bounds === undefined ||
      bounds.right < left - 1 ||
      bounds.left > right + 1
    ) {
      continue;
    }
    const cut = drawn([stroke]);
    for (let at = 3; at < cut.length; at += 4) {
      if (cut[at] !== alone[at]) return index;
    }
    await breather();
  }
  return undefined;
}

/**
 * A base layer of `placed`, on whole pixels from document x `left`, at one
 * pixel of its image to each.
 */
async function placedLayer(
  placed: PlacedAlpha,
  left: number,
): Promise<BaseLayer> {
  const { width, height } = placed;
  const png = await encodePixels({
    width,
    height,
    data: inkPixels(width, height, placed.alpha),
  });
  return {
    x: (left + placed.left) * unitsPerPixel,
    y: placed.top * unitsPerPixel,
    width: width * unitsPerPixel,
    height: height * unitsPerPixel,
    png,
  };
}

/**
 * Opens a file's pixels for editing as a base layer, whatever record it holds,
 * which saving would then replace: for a file without one, or to start a new
 * symbol from one whose record cannot be used.
 */
export async function openPicture(bytes: Uint8Array): Promise<EditableInk> {
  const { layer, drawable } = await baseFromPicture(bytes);
  return {
    kind: "editable",
    document: { strokes: [], base: layer },
    base: drawable,
    carried: carriedChunks(bytes),
    width: Math.round(layer.width / unitsPerPixel),
    picture: true,
  };
}

/**
 * Opens a symbol file for editing. With a usable record, its strokes and base
 * layer are edited exactly. Without any record, the file's pixels become the
 * base layer. A record that cannot be used is reported, not opened, so that
 * saving does not replace it: {@link openPicture} can make a new symbol of the
 * file's pixels. Throws when the file is not a PNG that can be decoded. A large
 * file takes seconds, in slices short enough for the page to go on answering.
 * While it does, whatever asked must expect the world to move on: the file may
 * change, and whoever wanted it may be gone.
 */
export async function openInk(
  bytes: Uint8Array,
): Promise<EditableInk | UnusableInk> {
  const options = { pause: nextTask };
  const chunks = await readChunksSliced(bytes, options);
  const source = await readInk(chunks, options);
  if (source.kind === "pixels") {
    if (source.reason === "none") return openPicture(bytes);
    return { kind: source.reason, detail: source.detail };
  }
  const { record: document, width } = source;
  const carried = preservableChunks(chunks);
  if (document.base === undefined) {
    return { kind: "editable", document, carried, width };
  }
  let base: DrawableBase;
  try {
    base = await drawableBase(document.base);
  } catch (error) {
    return { kind: "damaged", detail: String(error) };
  }
  return { kind: "editable", document, base, carried, width };
}

/** The decoded base layer placed where a record's base layer is. */
function placedBase(
  drawable: DrawableBase | undefined,
  layer: BaseLayer | undefined,
): DrawableBase | undefined {
  return drawable === undefined || layer === undefined
    ? undefined
    : {
        ...drawable,
        x: layer.x,
        y: layer.y,
        width: layer.width,
        height: layer.height,
      };
}

/**
 * A base layer for drawing into a saved image: where it is drawn smaller than
 * its image, that image brought down to the pixels it falls on, so that each
 * takes in every source pixel it covers, as the format requires. A browser's
 * smoothing does not: Chromium 120's "high" misses most of a thin line reduced
 * five times, and bilinear halving leaves out pixels at an odd size. The
 * layer's place grows to whole pixels, where a draw copies them as they are,
 * and it stays right through a move by whole pixels, as saving's crop is. The
 * image is read and the result written a little at a time, with `pause` awaited
 * every few milliseconds, as a large one takes hundreds.
 */
export async function reducedBase(
  base: DrawableBase,
  { pause }: Pausing = {},
): Promise<DrawableBase> {
  const { image, x, y, width, height } = base;
  const across = { size: image.width, start: x, length: width };
  const down = { size: image.height, start: y, length: height };
  if (!baseIsReduced(across, down)) return base;
  const source = image.getContext("2d");
  if (source === null) throw new Error("no 2D canvas context");
  const reduced = await reduceBaseAlpha(
    (row) => source.getImageData(0, row, image.width, 1).data,
    across,
    down,
    { pause },
  );
  const { surface, context } = canvas(reduced.width, reduced.height);
  const breather = slicer(pause);
  for (let top = 0; top < reduced.height; top += reducedRows) {
    const rows = Math.min(reducedRows, reduced.height - top);
    const alpha = reduced.alpha.subarray(
      top * reduced.width,
      (top + rows) * reduced.width,
    );
    context.putImageData(
      new ImageData(inkPixels(reduced.width, rows, alpha), reduced.width),
      0,
      top,
    );
    await breather();
  }
  return {
    x: reduced.across.start,
    y: reduced.down.start,
    width: reduced.across.length,
    height: reduced.down.length,
    image: surface,
  };
}

/** Whether a vertical span in pixels reaches into the line box. */
function inLineBox(top: number, bottom: number): boolean {
  return bottom > 0 && top < lineBox.height;
}

/**
 * Where pen strokes and the base layer could leave ink, in pixels, from
 * `outlines`, each stroke's bounds in turn.
 */
function inkAreas(
  document: InkDocument,
  outlines: readonly (Bounds | undefined)[],
  base: DrawableBase | undefined,
): Bounds[] {
  const areas: Bounds[] = [];
  document.strokes.forEach((stroke, index) => {
    const bounds = outlines[index];
    if (
      stroke.tool === "pen" &&
      bounds !== undefined &&
      inLineBox(bounds.top, bounds.bottom)
    ) {
      areas.push(bounds);
    }
  });
  if (base !== undefined) {
    const left = base.x / unitsPerPixel;
    const top = base.y / unitsPerPixel;
    const bottom = top + base.height / unitsPerPixel;
    if (inLineBox(top, bottom)) {
      areas.push({
        left,
        top,
        right: left + base.width / unitsPerPixel,
        bottom,
      });
    }
  }
  return areas;
}

/** What measuring a drawing found, and how it was measured. */
export interface InkMeasure {
  /** The ink the drawing leaves in the line box, if any. */
  readonly ink: Bounds | undefined;
  /** The document x its tiles start from, every {@link tileWidth} pixels. */
  readonly origin: number;
}

/** `found` with the ink of a tile `left` pixels along the document. */
function joinInk(
  found: Bounds | undefined,
  tile: Bounds | undefined,
  left: number,
): Bounds | undefined {
  if (tile === undefined) return found;
  return {
    left: Math.min(found?.left ?? Infinity, tile.left + left),
    top: Math.min(found?.top ?? Infinity, tile.top),
    right: Math.max(found?.right ?? -Infinity, tile.right + left),
    bottom: Math.max(found?.bottom ?? -Infinity, tile.bottom),
  };
}

/**
 * Measures the ink a document leaves in the line box, drawing it in tiles at
 * most {@link tileWidth} wide, each with only the strokes that reach it, so
 * that geometry far away or erased costs time but never a huge canvas.
 * Undefined when nothing in it could leave ink there.
 */
export function measureInk(
  document: InkDocument,
  base: DrawableBase | undefined,
): InkMeasure | undefined {
  const outlines = document.strokes.map(strokeBounds);
  const areas = inkAreas(document, outlines, base);
  if (areas.length === 0) return undefined;
  const origin = Math.floor(Math.min(...areas.map((area) => area.left))) - 2;
  const end = Math.ceil(Math.max(...areas.map((area) => area.right))) + 2;
  let ink: Bounds | undefined;
  for (let left = origin; left < end; left += tileWidth) {
    const width = Math.min(tileWidth, end - left);
    const reaching = document.strokes.filter((_, index) => {
      const bounds = outlines[index];
      return (
        bounds !== undefined &&
        bounds.right >= left - 1 &&
        bounds.left <= left + width + 1
      );
    });
    const { surface, context } = canvas(width, lineBox.height);
    drawInk(context, reaching, base, -left);
    ink = joinInk(
      ink,
      inkBounds(context.getImageData(0, 0, surface.width, surface.height)),
      left,
    );
  }
  return { ink, origin };
}

/** The ink a document leaves in the line box, as {@link measureInk} finds it. */
export function findInk(
  document: InkDocument,
  base: DrawableBase | undefined,
): Bounds | undefined {
  return measureInk(document, base)?.ink;
}

/**
 * What {@link measureInk} would find with a pen stroke added last to the
 * drawing `measure` is of, without drawing the rest: a pen only adds ink, so
 * the ink is what it was and what the stroke leaves. The stroke is drawn just
 * where a full measurement would draw it, at the same place in the same tiles,
 * as a shape's edge pixels depend a little on where it falls on a canvas; one
 * measured on a tile of its own could end a pixel away. Undefined when the
 * stroke reaches left of where the tiles start, which would move them all.
 */
export function measureAdded(
  measure: InkMeasure,
  stroke: Stroke,
): InkMeasure | undefined {
  const bounds = strokeBounds(stroke);
  if (bounds === undefined || !inLineBox(bounds.top, bounds.bottom)) {
    return measure;
  }
  const { origin } = measure;
  const start = Math.floor(bounds.left) - 2;
  if (start < origin) return undefined;
  const end = Math.ceil(bounds.right) + 2;
  const first = origin + Math.floor((start - origin) / tileWidth) * tileWidth;
  let { ink } = measure;
  for (let left = first; left < end; left += tileWidth) {
    const width = Math.min(tileWidth, end - left);
    const { context } = canvas(width, lineBox.height);
    drawInk(context, [stroke], undefined, -left);
    // Only the part of the tile that the stroke can reach.
    const from = Math.max(0, start - left);
    ink = joinInk(
      ink,
      inkBounds(context.getImageData(from, 0, width - from, lineBox.height)),
      left + from,
    );
  }
  return { ink, origin };
}

/**
 * The base layer to save with a record whose image is `drawn`, as drawn on
 * `context` from `strokes` over `base`, `start` pixels from the canvas's left
 * edge: what the image shows of it, as `shownBase` finds it, on the image's
 * own pixels and cropped to them, or undefined when the image shows none of
 * it. So the file keeps no finer copy of a picture than its image, nothing
 * outside the image, and nothing the strokes erased or covered. The canvas is
 * drawn on again for the base layer alone and the strokes alone, just as it
 * was for the image, so that each of their pixels is the image's own.
 */
function savedBase(
  context: OffscreenCanvasRenderingContext2D,
  strokes: readonly Stroke[],
  base: DrawableBase,
  start: number,
  drawn: RgbaPixels,
): PlacedAlpha | undefined {
  const { width, height } = drawn;
  const redraw = (
    some: readonly Stroke[],
    under: DrawableBase | undefined,
  ): RgbaPixels => {
    context.clearRect(0, 0, context.canvas.width, context.canvas.height);
    drawInk(context, some, under);
    return context.getImageData(start, 0, width, height);
  };
  if (strokes.length === 0) return drawnAlpha(drawn);
  return shownBase(redraw([], base), redraw(strokes, undefined), drawn);
}

/**
 * A one-to-one canvas draw can round the translation to whole pixels
 * (Chromium 120) or interpolate between neighbours (Chromium 156). Read
 * the footprint of an interior opaque pixel at the placement to tell.
 */
function sampledAxis(
  position: number,
  across: boolean,
): SampledAxis | undefined {
  const start = Math.floor(position);
  const fraction = position - start;
  if (fraction === 0) return { start, spread: false };
  const source = canvas(5, 5);
  source.context.fillRect(2, 2, 1, 1);
  const { context } = canvas(6, 6);
  context.imageSmoothingQuality = "high";
  context.drawImage(
    source.surface,
    across ? fraction : 0,
    across ? 0 : fraction,
  );
  const { data } = context.getImageData(
    across ? 1 : 2,
    across ? 2 : 1,
    across ? 4 : 1,
    across ? 1 : 4,
  );
  if (data[3] !== 0 || data[15] !== 0) return undefined;
  const first = data[7] ?? 0;
  const second = data[11] ?? 0;
  if (first === 255 && second === 0) return { start, spread: false };
  if (first === 0 && second === 255) return { start: start + 1, spread: false };
  if (
    Math.abs(first - (1 - fraction) * 255) <= 1 &&
    Math.abs(second - fraction * 255) <= 1
  ) {
    return { start, spread: true };
  }
  return undefined;
}

/**
 * Keeps a fractionally placed, one-to-one layer on its original pixel grid.
 * Also keeps its transparent edges, since changing a bitmap edge can change
 * how the canvas samples it. Check any clears against the original image, so
 * that a different sampler can fall back to the whole-pixel reduction.
 */
function nativeBase(
  context: OffscreenCanvasRenderingContext2D,
  strokes: readonly Stroke[],
  base: DrawableBase,
  start: number,
  image: RgbaPixels,
  shown: PlacedAlpha,
):
  | { layer: Omit<BaseLayer, "png">; pixels: RgbaPixels; ink: PlacedAlpha }
  | undefined {
  const { width, height } = base.image;
  const { x, y } = base;
  if (
    base.width !== width * unitsPerPixel ||
    base.height !== height * unitsPerPixel ||
    (x % unitsPerPixel === 0 && y % unitsPerPixel === 0)
  ) {
    return undefined;
  }
  const left = pixelsOf(x) - start;
  const top = pixelsOf(y);
  const across = sampledAxis(left, true);
  const down = sampledAxis(top, false);
  if (across === undefined || down === undefined) return undefined;
  const source = base.image.getContext("2d");
  if (source === null) return undefined;
  const pixels = source.getImageData(0, 0, width, height);
  if (clearHiddenSource(pixels, shown, across, down)) {
    const replacement = canvas(width, height);
    replacement.context.putImageData(pixels, 0, 0);
    context.clearRect(0, 0, context.canvas.width, context.canvas.height);
    drawInk(context, strokes, { ...base, image: replacement.surface });
    const check = context.getImageData(
      start,
      0,
      image.width,
      image.height,
    ).data;
    for (let at = 3; at < check.length; at += 4) {
      if (check[at] !== image.data[at]) return undefined;
    }
  }
  const ink = drawnAlpha(pixels);
  if (ink === undefined) return undefined;
  return {
    layer: {
      x: x - start * unitsPerPixel,
      y,
      width: base.width,
      height: base.height,
    },
    pixels,
    ink: { ...ink, left: ink.left + left, top: ink.top + top },
  };
}

/** How far past a trial crop to look for ink, in pixels. */
const cropMargin = 64;

/** The widest canvas a save draws on, in pixels. */
const widestDraw = 16384;

/** Pixels past a stroke's bounds on the save canvas. */
const drawMargin = 2;

/**
 * Where a save draws a record, in pixels from the image's left edge: all of
 * `width` and the margin, and every stroke that reaches the line box. A browser
 * flattens a curve differently where a canvas's side cuts it, so a side that
 * moved with the crop would change the pixels of strokes an edit left alone,
 * such as a line whose far end was erased, which runs past the image's edge.
 * A drawing too wide for this keeps to the crop. The record alone decides, so
 * that saving it again draws it just the same.
 */
function drawnSpan(
  outlines: readonly (Bounds | undefined)[],
  width: number,
): { from: number; to: number } {
  const cropped = { from: 0, to: width + cropMargin };
  let { from, to } = cropped;
  for (const bounds of outlines) {
    if (bounds === undefined || !inLineBox(bounds.top, bounds.bottom)) continue;
    from = Math.min(from, Math.floor(bounds.left) - drawMargin);
    to = Math.max(to, Math.ceil(bounds.right) + drawMargin);
  }
  return to - from > widestDraw ? cropped : { from, to };
}

/**
 * Clearance from all earlier pen strokes and from the saved base, including
 * outside the image and where a later stroke hides a cut. In Chromium 120,
 * 156, and 159, strokes drew less than one pixel past strokeBounds. At 2×
 * with a fractional move, a base pixel spread up to 1.44 pixels in Chromium
 * 120. So two strokes reach less than two pixels towards each other, and a
 * base and a stroke less than two and a half.
 */
const trimGap = 3;

/** Finds any nontransparent base pixel whose footprint meets an area. */
function baseInkIn(base: PlacedAlpha): (area: Bounds) => boolean {
  const rows: Uint16Array[] = [];
  // A fractional source pixel can reach the neighbouring image pixel.
  const across = Number.isInteger(base.left) ? 0 : 1;
  const down = Number.isInteger(base.top) ? 0 : 1;
  return ({ left, top, right, bottom }) => {
    const from = Math.max(0, Math.ceil(left - base.left - across) - 1);
    const to = Math.min(base.width, Math.floor(right - base.left + across) + 1);
    if (from >= to) return false;
    const first = Math.max(0, Math.ceil(top - base.top - down) - 1);
    const end = Math.min(base.height, Math.floor(bottom - base.top + down) + 1);
    for (let y = first; y < end; y++) {
      let row = rows[y];
      if (row === undefined) {
        // Count occupied pixels up to each column, once per row we inspect.
        row = rows[y] = new Uint16Array(base.width + 1);
        let count = 0;
        for (let x = 0; x < base.width; x++) {
          if (base.alpha[y * base.width + x] !== 0) count++;
          row[x + 1] = count;
        }
      }
      if (row[from] !== row[to]) return true;
    }
    return false;
  };
}

/** Indices of idle erasers that can be omitted from this save. */
function idleErasers(
  strokes: readonly Stroke[],
  outlines: readonly (Bounds | undefined)[],
  base: PlacedAlpha | undefined,
  width: number,
): ReadonlySet<number> {
  const idle = new Set<number>();
  const pens: Bounds[] = [];
  const baseInk = base === undefined ? undefined : baseInkIn(base);
  for (const [index, stroke] of strokes.entries()) {
    const bounds = outlines[index];
    if (bounds === undefined) continue;
    if (stroke.tool === "pen") {
      pens.push(bounds);
      continue;
    }
    const area = {
      left: bounds.left - trimGap,
      top: bounds.top - trimGap,
      right: bounds.right + trimGap,
      bottom: bounds.bottom + trimGap,
    };
    if (
      !pens.some(
        (pen) =>
          pen.right >= area.left &&
          pen.left <= area.right &&
          pen.bottom >= area.top &&
          pen.top <= area.bottom,
      ) &&
      baseInk?.(area) !== true
    ) {
      idle.add(index);
    }
  }
  if (idle.size === 0) return idle;

  // Pens and the base set the measurement span. Keep erasers that would
  // extend the save canvas beyond the rest, so its span and the crop from
  // its unchanged pixels stay the same even when several erasers are idle.
  const { from, to } = drawnSpan(
    outlines.filter((_, index) => !idle.has(index)),
    width,
  );
  for (const index of idle) {
    const bounds = outlines[index];
    if (
      bounds !== undefined &&
      inLineBox(bounds.top, bounds.bottom) &&
      (bounds.left < from + drawMargin || bounds.right > to - drawMargin)
    ) {
      idle.delete(index);
    }
  }
  return idle;
}

/**
 * Saves a document: crops it to its ink with a side bearing on each side,
 * draws the image from the cropped record itself, so that its pixels are what
 * the record draws, and writes both. It leaves out erasers safely separated
 * from earlier ink and keeps only what the image shows of the base layer
 * ({@link savedBase}). It keeps the `carried` chunks from {@link openInk}.
 * Returns the file's bytes, its record, the document x the image starts at
 * (`left`), its `width`, and the retained strokes in editor coordinates.
 *
 * The crop is confirmed in the record's own coordinates, so that saving a
 * file again unchanged gives the same record and the same pixels. The
 * document's base layer gives its position and scale; `base` is its decoded
 * pixels, and must be given when the document has one. Throws a `RangeError`
 * when the ink is wider than an image can be, or when the crop would move a
 * far stroke past the format's coordinate limit, which only a record made
 * elsewhere can come near, and a `RecordError` when the record would be
 * refused on reading.
 */
export async function saveInk(
  document: InkDocument,
  base: DrawableBase | undefined,
  carried: readonly CarriedChunk[] = [],
): Promise<{
  bytes: Uint8Array;
  record: InkRecord;
  left: number;
  width: number;
  keptStrokes: readonly Stroke[];
}> {
  if (document.base !== undefined && base === undefined) {
    throw new Error("the document's base layer has not been decoded");
  }
  // The document says where its base layer is; the decoded layer supplies
  // only its pixels.
  const placedAtFirst = placedBase(base, document.base);
  const reduced =
    placedAtFirst === undefined
      ? undefined
      : await reducedBase(placedAtFirst, { pause: nextTask });
  let { left, width } = crop(findInk(document, reduced));
  for (let attempt = 0; ; attempt++) {
    if (width > limits.width) {
      throw new RangeError(
        `the ink is ${String(width)} pixels wide with its side bearings, wider than ${String(limits.width)}`,
      );
    }
    const record = recordFromDocument(document, left);
    if (!fitsFormat(record)) {
      throw new RangeError(
        "a stroke lies so far from the ink that cropping would move it past the format's coordinate limit",
      );
    }
    const outlines = record.strokes.map(strokeBounds);
    const { from, to } = drawnSpan(outlines, width);
    const { context } = canvas(to - from, lineBox.height);
    // The strokes move, rather than the canvas's origin, so that a shape past
    // the image's edge has the same 32-bit coordinates wherever the crop lies.
    const strokes = moveDocument(record, -from).strokes;
    const drawnBase =
      reduced === undefined
        ? undefined
        : { ...reduced, x: reduced.x - (left + from) * unitsPerPixel };
    drawInk(context, strokes, drawnBase);
    const next = crop(
      inkBounds(
        context.getImageData(-from, 0, width + cropMargin, lineBox.height),
      ),
    );
    // The ink is where the trial crop expects it, or the search has not
    // settled, which keeps the last crop: its pixels still match its record.
    if ((next.left === 0 && next.width === width) || attempt === 3) {
      const image = context.getImageData(-from, 0, width, lineBox.height);
      const shown =
        drawnBase === undefined
          ? undefined
          : savedBase(context, strokes, drawnBase, -from, image);
      const native =
        shown === undefined ||
        drawnBase === undefined ||
        reduced !== placedAtFirst
          ? undefined
          : nativeBase(context, strokes, drawnBase, -from, image, shown);
      let base: BaseLayer | undefined;
      if (native !== undefined) {
        greyInk(native.pixels.data);
        base = { ...native.layer, png: await encodePixels(native.pixels) };
      } else if (shown !== undefined) {
        base = await placedLayer(shown, 0);
      }
      const idle = idleErasers(
        record.strokes,
        outlines,
        native?.ink ?? shown,
        width,
      );
      // Cropping moves strokes without changing their order or indexes.
      const keep = (_: Stroke, index: number): boolean => !idle.has(index);
      const savedStrokes =
        idle.size === 0 ? record.strokes : record.strokes.filter(keep);
      const keptStrokes =
        idle.size === 0 ? document.strokes : document.strokes.filter(keep);
      const saved: InkRecord =
        base === undefined
          ? { strokes: savedStrokes }
          : { strokes: savedStrokes, base };
      greyInk(image.data);
      const bytes = await writeInkFile(
        await encodePixels(image),
        saved,
        carried,
        { pause: nextTask },
      );
      return { bytes, record: saved, left, width, keptStrokes };
    }
    left += next.left;
    width = next.width;
  }
}
