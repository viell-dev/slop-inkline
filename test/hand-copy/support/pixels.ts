// Measurements of ink in pixels: of saved symbols, of pictures, and of
// screenshots. The functions that read pixels run in Obsidian's window, as
// its canvas decodes the pictures, and the same functions run in Node.js for
// the tests: each stands alone, using only the page's globals and the other
// measuring functions, which withMeasurement defines beside it.

import type { Page, PageFunction } from "./cdp.ts";

export const pixelMethod = {
  bounds: "At least half ink. Right and bottom edges are exclusive.",
  stroke:
    "Diameter on local ridges of an 8-neighbour chamfer distance transform (2d - 1). Reports the minimum, and the tenth percentile and median with each ridge pixel counted by its diameter.",
  gap: "Shortest horizontal or vertical run of ground bounded by ink at both ends. Null if there is no such run. Corners and holes can set the minimum.",
  partGap:
    "Widest run of columns without ink between the ink's left and right edges. 0 if every column between them has ink.",
};

/** A rectangle of pixels, with its right and bottom edges exclusive. */
export interface InkBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Stroke widths in a mask, and the areas of its holes, smallest first. */
export interface Shapes {
  minimumStroke: number;
  thinnest: number;
  median: number;
  holes: number[];
}

/** What {@link measureMask} gives for a picture's ink. */
export interface MaskMeasurement extends Shapes {
  inkWidth: number;
  inkHeight: number;
  /** The top of the ink, absent where there is none. */
  inkTop?: number;
  inkBox: InkBox | null;
  coverage: number;
  /** The centre of mass, as shares of the ink box, absent with no ink. */
  centre?: [number, number];
  /** The ink's mass over the ink box, absent with no ink. */
  mass?: number;
  faint: number;
  weight: number;
  narrowestGap: number | null;
  /**
   * How far apart the ink's parts stand side by side: the widest run of
   * columns without ink between its left and right edges, 0 with none.
   */
  partGap: number;
}

/** A run of ink or of ground along a row or a column. */
export interface Run {
  start: number;
  end: number;
  width: number;
}

export interface Runs {
  ink: Run[];
  ground: Run[];
}

/** The shortest gap in a box, and where it is. */
export interface BoxGap extends Run {
  direction: "horizontal" | "vertical";
  at: number;
}

/** What to measure along a line or in a box, as measure.ts asks. */
export interface Selection {
  row?: number | undefined;
  column?: number | undefined;
  /** x0, y0, x1, y1, with x1 and y1 exclusive. */
  box?: readonly number[] | undefined;
  /** Whether to give the runs across a box's shortest gap. */
  brief?: boolean | undefined;
  /** How much to enlarge a picture of the image, if one is wanted. */
  zoom?: number | undefined;
}

export interface LocalMeasurements {
  row?: { y: number } & Runs;
  column?: { x: number } & Runs;
  box?: { bounds: readonly number[]; narrowestGap: BoxGap | null; runs?: Runs };
}

/** The rows of a font's guides in a picture, from its top. */
export type Guides = Record<string, number>;

/** The shortest run of ground between ink along a row or a column. */
export function narrowestGap(
  mask: ArrayLike<number>,
  width: number,
  height: number,
): number | null {
  let least = Infinity;
  // Rows, then columns: how many lines, their length, and the steps from one
  // line's start to the next and along a line.
  const passes: [number, number, number, number][] = [
    [height, width, width, 1],
    [width, height, 1, width],
  ];
  for (const [lines, length, start, step] of passes) {
    for (let line = 0; line < lines; line++) {
      let previous = -1;
      for (let at = 0; at < length; at++) {
        if (!mask[line * start + at * step]) continue;
        const gap = at - previous - 1;
        if (previous >= 0 && gap > 0) least = Math.min(least, gap);
        previous = at;
      }
    }
  }
  return Number.isFinite(least) ? least : null;
}

/** Shapes in a binary mask: the stroke widths and the holes. */
export function shapes(mask: ArrayLike<number>, w: number, h: number): Shapes {
  const distance = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) distance[i] = mask[i] ? 1e9 : 0;
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= w || y >= h ? 0 : (distance[y * w + x] ?? 0);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      distance[i] = Math.min(
        at(x, y),
        at(x - 1, y) + 1,
        at(x, y - 1) + 1,
        at(x - 1, y - 1) + Math.SQRT2,
        at(x + 1, y - 1) + Math.SQRT2,
      );
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (!mask[i]) continue;
      distance[i] = Math.min(
        at(x, y),
        at(x + 1, y) + 1,
        at(x, y + 1) + 1,
        at(x + 1, y + 1) + Math.SQRT2,
        at(x - 1, y + 1) + Math.SQRT2,
      );
    }
  }
  const widths: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = at(x, y);
      if (d === 0) continue;
      let ridge = true;
      for (let dy = -1; dy <= 1 && ridge; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((dx !== 0 || dy !== 0) && at(x + dx, y + dy) > d) {
            ridge = false;
            break;
          }
        }
      }
      if (ridge) widths.push(2 * d - 1);
    }
  }
  widths.sort((a, b) => a - b);
  // Each ridge pixel counts by its width, the ink it stands for. Counted one
  // each, the single pixel at the middle of a solid shape is outnumbered by
  // the pixels of width 1 at its sharp corners.
  const total = widths.reduce((sum, width) => sum + width, 0);
  const quantile = (q: number) => {
    let below = 0;
    for (const width of widths) {
      below += width;
      if (below > q * total) return width;
    }
    return widths[widths.length - 1] ?? 0;
  };
  // Holes: ground not joined to the outside, 4-connected.
  const seen = new Uint8Array(w * h);
  const holes: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (mask[start] || seen[start]) continue;
    const stack = [start];
    seen[start] = 1;
    let area = 0;
    let outside = false;
    for (let i = stack.pop(); i !== undefined; i = stack.pop()) {
      area++;
      const x = i % w;
      const y = Math.floor(i / w);
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) outside = true;
      const neighbours: [number, number][] = [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ];
      for (const [nx, ny] of neighbours) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (mask[j] || seen[j]) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    if (!outside) holes.push(area);
  }
  holes.sort((a, b) => a - b);
  return {
    minimumStroke: quantile(0),
    thinnest: quantile(0.1),
    median: quantile(0.5),
    holes,
  };
}

/**
 * Measures ink given as a share from 0 to 1 for each pixel: what is at least
 * half ink is the ink, and (x, y) moves the ink box to the picture's place.
 */
export function measureMask(
  share: ArrayLike<number>,
  w: number,
  h: number,
  x = 0,
  y = 0,
): MaskMeasurement {
  const mask = new Uint8Array(w * h);
  const inkedColumns = new Uint8Array(w);
  let [left, top, right, bottom] = [w, h, -1, -1];
  let inked = 0;
  let faint = 0;
  let some = 0;
  let mass = 0;
  let massX = 0;
  let massY = 0;
  for (let i = 0; i < w * h; i++) {
    const value = share[i] ?? 0;
    mass += value;
    massX += ((i % w) + 0.5) * value;
    massY += (Math.floor(i / w) + 0.5) * value;
    if (value > 0.1) some++;
    if (value > 0.1 && value < 0.5) faint++;
    if (value >= 0.5) {
      mask[i] = 1;
      inked++;
      const column = i % w;
      const row = Math.floor(i / w);
      inkedColumns[column] = 1;
      left = Math.min(left, column);
      right = Math.max(right, column);
      top = Math.min(top, row);
      bottom = Math.max(bottom, row);
    }
  }
  if (right < 0) {
    return {
      inkWidth: 0,
      inkHeight: 0,
      coverage: 0,
      weight: 0,
      faint: some === 0 ? 0 : 1,
      thinnest: 0,
      median: 0,
      holes: [],
      inkBox: null,
      narrowestGap: null,
      partGap: 0,
      minimumStroke: 0,
    };
  }
  const bw = right - left + 1;
  const bh = bottom - top + 1;
  const shape = shapes(mask, w, h);
  let partGap = 0;
  let empty = 0;
  for (let column = left; column <= right; column++) {
    empty = inkedColumns[column] ? 0 : empty + 1;
    partGap = Math.max(partGap, empty);
  }
  return {
    inkWidth: bw,
    inkHeight: bh,
    inkTop: top + y,
    inkBox: {
      left: left + x,
      top: top + y,
      right: right + x + 1,
      bottom: bottom + y + 1,
    },
    coverage: inked / (bw * bh),
    centre: [(massX / mass - left) / bw, (massY / mass - top) / bh],
    mass: mass / (bw * bh),
    faint: some === 0 ? 0 : faint / some,
    ...shape,
    weight: shape.median / bh,
    narrowestGap: narrowestGap(mask, w, h),
    partGap,
  };
}

/** Runs along a row, a column, or across a box's shortest gap. */
export function localMeasurements(
  share: ArrayLike<number>,
  width: number,
  height: number,
  { row, column, box, brief }: Selection,
): LocalMeasurements {
  const scan = (
    length: number,
    inkAt: (i: number) => boolean,
    offset = 0,
  ): Runs => {
    const ink: Run[] = [];
    const ground: Run[] = [];
    let start = 0;
    for (let i = 1; i <= length; i++) {
      if (i < length && inkAt(i) === inkAt(start)) continue;
      (inkAt(start) ? ink : ground).push({
        start: start + offset,
        end: i + offset,
        width: i - start,
      });
      start = i;
    }
    return { ink, ground };
  };
  if (
    (row !== undefined && (row < 0 || row >= height)) ||
    (column !== undefined && (column < 0 || column >= width))
  )
    throw new Error(
      `Row or column is outside the ${String(width)} × ${String(height)} image`,
    );
  const result: LocalMeasurements = {};
  const inkAt = (x: number, y: number) => (share[y * width + x] ?? 0) >= 0.5;
  if (row !== undefined)
    result.row = { y: row, ...scan(width, (x) => inkAt(x, row)) };
  if (column !== undefined)
    result.column = { x: column, ...scan(height, (y) => inkAt(column, y)) };
  if (box) {
    const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = box;
    if (x0 < 0 || y0 < 0 || x1 > width || y1 > height || x0 >= x1 || y0 >= y1)
      throw new Error(
        `Expected a nonempty box inside the ${String(width)} × ${String(height)} image`,
      );
    const search = (
      found: BoxGap | null,
      direction: BoxGap["direction"],
      begin: number,
      end: number,
      start: number,
      length: number,
      point: (at: number, i: number) => boolean,
    ): BoxGap | null => {
      let narrowest = found;
      for (let at = begin; at < end; at++) {
        const { ground } = scan(length, (i) => point(at, i + start), start);
        for (const gap of ground) {
          if (gap.start === start || gap.end === start + length) continue;
          if (!narrowest || gap.width < narrowest.width)
            narrowest = { direction, at, ...gap };
        }
      }
      return narrowest;
    };
    const narrowest = search(
      search(null, "horizontal", y0, y1, x0, x1 - x0, (y, x) => inkAt(x, y)),
      "vertical",
      x0,
      x1,
      y0,
      y1 - y0,
      inkAt,
    );
    result.box = { bounds: box, narrowestGap: narrowest };
    if (brief && narrowest) {
      const { at, direction } = narrowest;
      result.box.runs =
        direction === "horizontal"
          ? scan(x1 - x0, (i) => inkAt(x0 + i, at), x0)
          : scan(y1 - y0, (i) => inkAt(at, y0 + i), y0);
    }
  }
  return result;
}

/** Where ink stands against a line's height and its font's guides. */
export interface Position<G extends Guides = Guides> {
  lineHeight: number;
  lineShare: number;
  guides: G;
  inkAgainstGuides: Record<string, { top: number; bottom: number }> | null;
}

export function position<G extends Guides>(
  box: InkBox | null | undefined,
  lineHeight: number,
  guides: G,
): Position<G> {
  return {
    lineHeight,
    lineShare: box ? (box.bottom - box.top) / lineHeight : 0,
    guides,
    inkAgainstGuides: box
      ? Object.fromEntries(
          Object.entries(guides).map(([name, y]) => [
            name,
            { top: box.top - y, bottom: box.bottom - y },
          ]),
        )
      : null,
  };
}

/** The measuring functions, which run in the page beside one another. */
const measuringFunctions: [typeof measureMask, ...PageFunction[]] = [
  // First, as the function measured with gets it after its argument.
  measureMask,
  narrowestGap,
  shapes,
  localMeasurements,
  fontGuides,
  pictureMask,
  pictureZoom,
];

/**
 * Runs `fn` in the page, where the measuring functions are defined beside it
 * under their own names, and measureMask is also its second argument. Use
 * the same functions on file and screenshot pixels in Obsidian.
 */
export function withMeasurement<A, R>(
  page: Page,
  fn: (argument: A, measure: typeof measureMask) => R,
  argument: A,
): Promise<Awaited<R>> {
  return page.evaluate<A, typeof measuringFunctions, R>(
    fn,
    argument,
    measuringFunctions,
  );
}

/** Which way a picture's ink differs from its ground. */
export type InkPolarity = "light" | "dark";

/**
 * The share of ink in each pixel of RGBA data. Prepared pictures have a
 * flat, opaque margin. For transparent pictures keep the luminance weighted
 * by alpha without subtracting a ground.
 */
export function pictureMask(
  data: ArrayLike<number>,
  width: number,
  height: number,
  ink?: InkPolarity,
): Float32Array {
  const channel = (i: number) => data[i] ?? 0;
  const luminance = (i: number) =>
    (0.2126 * channel(i) + 0.7152 * channel(i + 1) + 0.0722 * channel(i + 2)) /
    255;
  const border: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x !== 0 && x !== width - 1 && y !== 0 && y !== height - 1) continue;
      const i = (y * width + x) * 4;
      if (channel(i + 3) === 255) border.push(luminance(i));
    }
  }
  border.sort((a, b) => a - b);
  const ground =
    border.length >= width + height - 2
      ? border[Math.floor(border.length / 2)]
      : undefined;
  const light =
    (ink ?? (ground !== undefined && ground > 0.5 ? "dark" : "light")) ===
    "light";
  const background = ground ?? (light ? 0 : 1);
  const direction = light ? 1 : -1;
  const span = Math.max(1 / 255, light ? 1 - background : background);
  const shares = new Float32Array(width * height);
  for (let i = 0; i < shares.length; i++) {
    const j = i * 4;
    const value = (direction * (luminance(j) - background)) / span;
    shares[i] = (Math.min(1, Math.max(0, value)) * channel(j + 3)) / 255;
  }
  return shares;
}

/**
 * Runs in the page: a picture enlarged by `scale`, as PNG in base64. At 4×
 * it has rulers on its top and left, and the guides as faint rows.
 */
export async function pictureZoom(
  canvas: OffscreenCanvas,
  guides: Guides | null,
  scale: number,
): Promise<string> {
  const ruled = scale === 4;
  const margin = ruled ? 36 : 0;
  const big = new OffscreenCanvas(
    canvas.width * scale + margin,
    canvas.height * scale + margin,
  );
  const context = big.getContext("2d");
  if (!context) throw new Error("No 2D context for a zoomed picture");
  if (ruled) {
    context.fillStyle = "#fff8d0";
    context.fillRect(0, 0, big.width, margin);
    context.fillRect(0, margin, margin, big.height - margin);
  }
  context.imageSmoothingEnabled = false;
  context.drawImage(
    canvas,
    margin,
    margin,
    big.width - margin,
    big.height - margin,
  );
  if (ruled) {
    context.font = "11px monospace";
    context.fillStyle = "#333";
    for (let x = 0; x < canvas.width; x += 5) {
      const at = margin + x * scale;
      context.fillRect(at, margin - 5, 1, 5);
      if (x % 10 === 0) context.fillText(String(x), at, margin - 8);
    }
    for (let y = 0; y < canvas.height; y += 5) {
      const at = margin + y * scale;
      context.fillRect(margin - 5, at, 5, 1);
      if (y % 10 === 0) context.fillText(String(y), 2, at + 10);
    }
    context.fillStyle = "rgba(110, 125, 145, .28)";
    for (const y of Object.values(guides ?? {})) {
      if (y >= 0 && y < canvas.height)
        context.fillRect(
          margin,
          margin + Math.round(y * scale),
          big.width - margin,
          1,
        );
    }
  }
  const blob = await big.convertToBlob({ type: "image/png" });
  let text = "";
  for (const byte of new Uint8Array(await blob.arrayBuffer()))
    text += String.fromCharCode(byte);
  return btoa(text);
}

export interface FontGuides {
  font: string;
  guides: {
    ascender: number;
    cap: number;
    xheight: number;
    baseline: number;
    descender: number;
  };
}

/**
 * Runs in the page: the rows of the note's font's guides in a picture
 * `height` tall, with the baseline at three quarters of it, as Inkline puts
 * them, for the text given or the active note's.
 */
export function fontGuides(height: number, text?: Element | null): FontGuides {
  text ??= document.querySelector(
    ".workspace-leaf.mod-active .markdown-reading-view p, " +
      ".workspace-leaf.mod-active .cm-line",
  );
  const style = getComputedStyle(text ?? document.body);
  const family = text
    ? style.fontFamily
    : style.getPropertyValue("--font-text").trim();
  const context = new OffscreenCanvas(1, 1).getContext("2d");
  if (!context) throw new Error("No 2D context to measure the font");
  const usableFamily = family.replace(/"\?\?",\s*/g, "");
  context.font = `${style.fontStyle} ${style.fontWeight} ${String(height / 1.5)}px ${usableFamily}`;
  const baseline = 0.75 * height;
  const cap = context.measureText("H");
  return {
    font: context.font,
    guides: {
      ascender: baseline - cap.fontBoundingBoxAscent,
      cap: baseline - cap.actualBoundingBoxAscent,
      xheight: baseline - context.measureText("x").actualBoundingBoxAscent,
      baseline,
      descender: baseline + cap.fontBoundingBoxDescent,
    },
  };
}

/** A saved symbol's measurements, as the page gives them. */
export interface SavedSymbolSource
  extends MaskMeasurement, LocalMeasurements, FontGuides {
  path: string;
  width: number;
  height: number;
  /** The colour of its most opaque pixel, as RGB. */
  color: number[];
  zoom?: string | undefined;
}

export type SavedSymbol = SavedSymbolSource & Position<FontGuides["guides"]>;

/** Runs in the page: reads saved symbols from the vault and measures them. */
async function source({
  names,
  selection,
}: {
  names: readonly string[];
  selection: Selection;
}): Promise<Record<string, SavedSymbolSource>> {
  await document.fonts.ready;
  const out: [string, SavedSymbolSource][] = [];
  const files = window.app.vault.getFiles();
  for (const name of names) {
    const matches = files.filter(
      (f) => f.name.toLowerCase() === `${name.toLowerCase()}.ink.png`,
    );
    const [file] = matches;
    if (matches.length !== 1 || file === undefined)
      throw new Error(
        `Expected one vault symbol named ${name}.ink.png, found ${String(matches.length)}`,
      );
    const bytes = await window.app.vault.adapter.readBinary(file.path);
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const { width, height } = bitmap;
    const canvas = new OffscreenCanvas(width, height);
    const pixels = canvas.getContext("2d", { willReadFrequently: true });
    if (!pixels) throw new Error("No 2D context to read a symbol");
    pixels.drawImage(bitmap, 0, 0);
    bitmap.close();
    const { data } = pixels.getImageData(0, 0, width, height);
    const share = new Float32Array(width * height);
    let color: number[] | undefined;
    let peak = 0;
    for (let i = 0; i < share.length; i++) {
      const offset = i * 4;
      const alpha = (data[offset + 3] ?? 0) / 255;
      share[i] = alpha;
      if (alpha > peak) {
        color = Array.from(data.subarray(offset, offset + 3));
        peak = alpha;
      }
    }
    const { font, guides } = fontGuides(height);
    out.push([
      name,
      {
        path: file.path,
        width,
        height,
        color: color ?? [0, 0, 0],
        guides,
        font,
        zoom: selection.zoom
          ? await pictureZoom(canvas, guides, selection.zoom)
          : undefined,
        ...measureMask(share, width, height),
        ...localMeasurements(share, width, height, selection),
      },
    ]);
  }
  return Object.fromEntries(out);
}

/** Measures saved symbols, found by name in the vault. */
export async function savedSymbols(
  page: Page,
  names: readonly string[],
  selection: Selection = {},
): Promise<Record<string, SavedSymbol>> {
  const symbols = await withMeasurement(page, source, { names, selection });
  return Object.fromEntries(
    Object.entries(symbols).map(([name, file]) => [
      name,
      { ...file, ...position(file.inkBox, file.height, file.guides) },
    ]),
  );
}

/** A picture's measurements, as the page gives them. */
export interface PictureSource extends MaskMeasurement, LocalMeasurements {
  width: number;
  height: number;
  zoom?: string | undefined;
  /** The measurements of what is not ink, where asked for. */
  negative?: MaskMeasurement | undefined;
}

/** A picture's measurements, with its ink against its height. */
export interface Picture extends PictureSource {
  lineShare: number;
  heightShares: {
    inkBox: Record<string, number> | null;
    width: number;
    height: number;
    thinnest: number;
    median: number;
  };
}

/** Runs in the page: decodes a picture and measures it. */
async function picture({
  base64,
  ink,
  selection,
}: {
  base64: string;
  ink: InkPolarity | undefined;
  selection: Selection & { negative?: boolean };
}): Promise<PictureSource> {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const { width, height } = bitmap;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D context to read a picture");
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { data } = context.getImageData(0, 0, width, height);
  const share = pictureMask(data, width, height, ink);
  const negative = selection.negative
    ? measureMask(
        share.map((value, i) => (data[i * 4 + 3] ?? 0) / 255 - value),
        width,
        height,
      )
    : undefined;
  return {
    width,
    height,
    zoom: selection.zoom
      ? await pictureZoom(canvas, null, selection.zoom)
      : undefined,
    negative,
    ...measureMask(share, width, height),
    ...localMeasurements(share, width, height, selection),
  };
}

/** A picture's ink box, width, height, and strokes as shares of its height. */
export function heightShares(result: PictureSource): Picture {
  const shares = Object.fromEntries(
    Object.entries(result.inkBox ?? {}).map(([edge, value]) => [
      edge,
      value / result.height,
    ]),
  );
  return {
    ...result,
    lineShare: result.inkHeight / result.height,
    heightShares: {
      inkBox: result.inkBox ? shares : null,
      width: result.inkWidth / result.height,
      height: result.inkHeight / result.height,
      thinnest: result.thinnest / result.height,
      median: result.median / result.height,
    },
  };
}

/** Measures a picture given as PNG in base64. */
export async function picturePixels(
  page: Page,
  base64: string,
  ink?: InkPolarity,
  selection: Selection & { negative?: boolean } = {},
): Promise<Picture> {
  return heightShares(
    await withMeasurement(page, picture, { base64, ink, selection }),
  );
}
