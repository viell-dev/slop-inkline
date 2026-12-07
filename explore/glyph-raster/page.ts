// The page side of the glyph-raster comparison (#599): draws synthetic inks
// with Inkline's own code, shows them in lines of text under each way of
// drawing them, and measures the pixels of a screenshot. Bundled by run.ts.
//
// Investigation only: nothing here is part of the plugin.

import { decodePng, readPixels, saveInk } from "../../src/ink/canvas.ts";
import { drawInk } from "../../src/ink/render.ts";
import { lineBox, sideBearing } from "../../src/ink/geometry.ts";
import {
  unitsPerPixel,
  type InkRecord,
  type SmoothStroke,
} from "../../src/format/record.ts";

type Point = readonly [number, number];

/** Drawing y of the cap height (0.7 em) and x-height (0.5 em). */
const capTop = lineBox.baseline - 0.7 * lineBox.pxPerEm;
const xTop = lineBox.baseline - 0.5 * lineBox.pxPerEm;
const base = lineBox.baseline;

/** The brush widths of #555's provisional scale, in drawing pixels. */
export const widths = [6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 21, 24];

/** Points every 2 drawing pixels along straight segments between `points`. */
function dense(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i]!;
    const [x1, y1] = points[i + 1]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      out.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
    }
  }
  out.push(points[points.length - 1]!);
  return out;
}

function stroke(points: readonly Point[], width: number): SmoothStroke {
  return {
    tool: "pen",
    size: width * unitsPerPixel,
    points: dense(points).flatMap(([x, y]) => [
      Math.round(x * unitsPerPixel),
      Math.round(y * unitsPerPixel),
    ]),
  };
}

function arc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  from: number,
  to: number,
): Point[] {
  const out: Point[] = [];
  const steps = 48;
  for (let k = 0; k <= steps; k++) {
    const a = from + ((to - from) * k) / steps;
    out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return out;
}

/** A vertical stroke from the cap height to the baseline, caps included. */
function stem(width: number): InkRecord {
  const x = 40;
  return {
    strokes: [
      stroke(
        [
          [x, capTop + width / 2],
          [x, base - width / 2],
        ],
        width,
      ),
    ],
  };
}

/** Letter-like inks, all at today's default brush, M (12). */
function letters(width: number): Record<string, InkRecord> {
  const h = width / 2;
  return {
    H: {
      strokes: [
        stroke(
          [
            [30, capTop + h],
            [30, base - h],
          ],
          width,
        ),
        stroke(
          [
            [92, capTop + h],
            [92, base - h],
          ],
          width,
        ),
        stroke(
          [
            [30, 100],
            [92, 100],
          ],
          width,
        ),
      ],
    },
    n: {
      strokes: [
        stroke(
          [
            [30, xTop + h],
            [30, base - h],
          ],
          width,
        ),
        stroke(
          [...arc(58, 112, 28, 26, Math.PI, 2 * Math.PI), [86, base - h]],
          width,
        ),
      ],
    },
    o: {
      strokes: [
        stroke(
          arc(
            60,
            (xTop + base) / 2,
            30,
            (base - xTop - width) / 2,
            0,
            2 * Math.PI,
          ),
          width,
        ),
      ],
    },
    glyph: {
      strokes: [
        stroke(
          [
            [24, base - h],
            [58, capTop + h],
            [92, base - h],
          ],
          width,
        ),
        stroke(
          [
            [46, 118],
            [70, 118],
          ],
          width,
        ),
        stroke(arc(104, 72, 7, 7, 0, 2 * Math.PI), width),
      ],
    },
  };
}

/** A symbol file made by Inkline's own save, and what is needed to draw it. */
interface Ink {
  readonly url: string;
  /** The image's width, in drawing pixels. */
  readonly width: number;
  /** Its alpha, 0–1, row by row. */
  readonly alpha: Float64Array;
  /** The record as saved, in the image's own coordinates. */
  readonly record: InkRecord;
}

async function makeInk(document: InkRecord): Promise<Ink> {
  const { bytes, record, width } = await saveInk(document, undefined);
  const pixels = readPixels(await decodePng(bytes));
  const alpha = new Float64Array(pixels.width * pixels.height);
  for (let i = 0; i < alpha.length; i++)
    alpha[i] = pixels.data[i * 4 + 3]! / 255;
  const url = URL.createObjectURL(
    new Blob([bytes.slice()], { type: "image/png" }),
  );
  return { url, width, alpha, record };
}

// ---------------------------------------------------------------------------
// Themes and coverage

export type ThemeName = "light" | "dark";

/** Obsidian's default text and background colours (1.15), as greys. */
const themes: Record<
  ThemeName,
  { fg: number; bg: number; css: [string, string] }
> = {
  light: { fg: 0x22 / 255, bg: 1, css: ["#222222", "#ffffff"] },
  dark: { fg: 0xda / 255, bg: 0x1c / 255, css: ["#dadada", "#1c1c1c"] },
};

const linear = (s: number): number =>
  s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
const encoded = (l: number): number =>
  l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;

/**
 * The mask value that makes Chromium's blend, which mixes the encoded sRGB
 * values, show the colour that mixing in linear light would give for
 * coverage `c`: what "gamma-aware coverage" means here. It depends on the
 * text and background colours, so a mask made this way belongs to a theme.
 */
function gammaAware(c: number, theme: ThemeName): number {
  const { fg, bg } = themes[theme];
  const target = encoded(c * linear(fg) + (1 - c) * linear(bg));
  return Math.min(1, Math.max(0, (target - bg) / (fg - bg)));
}

/** A mild darkening curve: thin, partly covered pixels gain the most. */
export const darkening = 0.7;

// ---------------------------------------------------------------------------
// Options

export type OptionId = "today" | "snap" | "area" | "areaDark" | "fill";

export const optionLabels: Record<OptionId, string> = {
  today: "Today: PNG as CSS mask",
  snap: "1: box and baseline snapped",
  area: "2: area filter, gamma-aware",
  areaDark: "2 + darkening",
  fill: "3: filled from strokes",
};

/** Where an ink lands on the device-pixel grid at a text size. */
function grid(fontSize: number, dpr: number, inkWidth: number) {
  const height = Math.round(1.5 * fontSize * dpr);
  const scale = height / lineBox.height;
  // The baseline row and the ink's left bearing, moved onto whole pixels.
  const baseRow = Math.round((lineBox.baseline / lineBox.height) * height);
  const dy = baseRow - (lineBox.baseline / lineBox.height) * height;
  const dx = Math.round(sideBearing * scale) - sideBearing * scale;
  const width = Math.ceil(inkWidth * scale + dx);
  return { height, width, scale, baseRow, dx, dy };
}

/**
 * Shrinks the alpha with an exact area (box) filter: each device pixel is the
 * mean of the source over its footprint, partial source pixels weighted by
 * their overlap, after moving the source by `dx`, `dy` device pixels.
 */
function areaFilter(ink: Ink, g: ReturnType<typeof grid>): Float64Array {
  const sw = ink.width;
  const sh = lineBox.height;
  const weights = (n: number, sn: number, shift: number) =>
    Array.from({ length: n }, (_, i) => {
      const from = (i - shift) / g.scale;
      const to = (i + 1 - shift) / g.scale;
      const taps: [number, number][] = [];
      for (let s = Math.floor(from); s < Math.ceil(to); s++) {
        if (s < 0 || s >= sn) continue;
        const overlap = Math.min(to, s + 1) - Math.max(from, s);
        if (overlap > 0) taps.push([s, overlap * g.scale]);
      }
      return taps;
    });
  const wx = weights(g.width, sw, g.dx);
  const wy = weights(g.height, sh, g.dy);
  const rows = new Float64Array(sh * g.width);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < g.width; x++) {
      let sum = 0;
      for (const [s, w] of wx[x]!) sum += ink.alpha[y * sw + s]! * w;
      rows[y * g.width + x] = sum;
    }
  }
  const out = new Float64Array(g.width * g.height);
  for (let y = 0; y < g.height; y++) {
    for (let x = 0; x < g.width; x++) {
      let sum = 0;
      for (const [s, w] of wy[y]!) sum += rows[s * g.width + x]! * w;
      out[y * g.width + x] = Math.min(1, sum);
    }
  }
  return out;
}

/** Fills the record's strokes at the device-pixel size, with Inkline's drawInk. */
function fillAtSize(ink: Ink, g: ReturnType<typeof grid>): Float64Array {
  const canvas = new OffscreenCanvas(g.width, g.height);
  const context = canvas.getContext("2d")!;
  context.setTransform(g.scale, 0, 0, g.scale, g.dx, g.dy);
  drawInk(context, ink.record.strokes, undefined);
  const data = context.getImageData(0, 0, g.width, g.height).data;
  const out = new Float64Array(g.width * g.height);
  for (let i = 0; i < out.length; i++) out[i] = data[i * 4 + 3]! / 255;
  return out;
}

/** Each computed mask's values and size, to check the screen shows them 1:1. */
const masks = new WeakMap<
  HTMLImageElement,
  { values: Uint8ClampedArray; width: number; height: number }
>();

/**
 * The smallest number of device pixels, at least `n`, that is a whole number
 * of CSS pixels, for the mask and its box: see applyOption.
 */
function wholeCssPixels(n: number, dpr: number): number {
  for (let css = Math.ceil(n / dpr); ; css++) {
    const device = css * dpr;
    if (Math.abs(device - Math.round(device)) < 1e-6) return Math.round(device);
  }
}

function maskUrl(
  img: HTMLImageElement,
  coverage: Float64Array,
  g: ReturnType<typeof grid>,
  map: (c: number) => number,
): { url: string; width: number; height: number } {
  const dpr = window.devicePixelRatio;
  const width = wholeCssPixels(g.width, dpr);
  const height = wholeCssPixels(g.height, dpr);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  const image = context.createImageData(width, height);
  const values = new Uint8ClampedArray(coverage.length);
  for (let y = 0; y < g.height; y++) {
    for (let x = 0; x < g.width; x++) {
      const i = y * g.width + x;
      values[i] = Math.round(map(coverage[i]!) * 255);
      image.data[(y * width + x) * 4 + 3] = values[i]!;
    }
  }
  masks.set(img, { values, width: g.width, height: g.height });
  context.putImageData(image, 0, 0);
  return { url: canvas.toDataURL("image/png"), width, height };
}

/** Gives an image of `ink` in a line of `fontSize` text the option's drawing. */
function applyOption(
  img: HTMLImageElement,
  ink: Ink,
  option: OptionId,
  fontSize: number,
  theme: ThemeName,
): void {
  const dpr = window.devicePixelRatio;
  img.src = ink.url;
  img.classList.add("inkline-symbol");
  img.style.setProperty("--inkline-mask", `url("${ink.url}")`);
  img.style.setProperty("--inkline-ratio", String(ink.width / lineBox.height));
  if (option === "today") return;
  const g = grid(fontSize, dpr, ink.width);
  const px = (device: number) => `${String(device / dpr)}px`;
  img.style.width = px(g.width);
  img.style.height = px(g.height);
  img.style.verticalAlign = `-${px(g.height - g.baseRow)}`;
  if (option === "snap") {
    img.style.maskSize = `${px(ink.width * g.scale)} ${px(g.height)}`;
    img.style.maskPosition = `${px(g.dx)} ${px(g.dy)}`;
    return;
  }
  const coverage = option === "fill" ? fillAtSize(ink, g) : areaFilter(ink, g);
  const map =
    option === "areaDark"
      ? (c: number) => gammaAware(c, theme) ** darkening
      : (c: number) => gammaAware(c, theme);
  const mask = maskUrl(img, coverage, g, map);
  img.style.setProperty("--inkline-mask", `url("${mask.url}")`);
  // The box too is a whole number of CSS pixels: with a box of 5.5 × 19.5 px
  // at a pixel ratio of 2, Chromium drew even a whole-pixel mask half a pixel
  // blurred both ways. The baseline row stays where the mask puts it. The
  // width is rounded to the nearest CSS pixel rather than up, which leaves no
  // gap after the ink and clips at most half a pixel of the right side
  // bearing, which is wider than that and empty.
  img.style.width = `${String(Math.max(1, Math.round(g.width / dpr)))}px`;
  img.style.height = px(mask.height);
  img.style.verticalAlign = `-${px(mask.height - g.baseRow)}`;
  // An explicit size in whole CSS pixels, not 100%: Chromium paints the mask
  // from the box's origin snapped to a device pixel, so the mask's pixels are
  // the screen's, whatever the box's own snapped size comes to.
  img.style.maskSize = `${px(mask.width)} ${px(mask.height)}`;
  img.style.maskPosition = "0 0";
}

// ---------------------------------------------------------------------------
// Scenes

const fontStack =
  'ui-sans-serif, -apple-system, BlinkMacSystemFont, system-ui, "Segoe UI", "Google Sans Flex", Roboto, "Inter Variable", "Inter", "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", sans-serif';

let inks:
  | {
      letters: Record<string, Ink>;
      stems: Map<number, Ink>;
    }
  | undefined;

async function prepare(): Promise<void> {
  if (inks !== undefined) return;
  const letterInks: Record<string, Ink> = {};
  for (const [name, record] of Object.entries(letters(12))) {
    letterInks[name] = await makeInk(record);
  }
  const stems = new Map<number, Ink>();
  for (const w of widths) stems.set(w, await makeInk(stem(w)));
  inks = { letters: letterInks, stems };
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}

/** A line of note text in Obsidian's default font stack. */
function textLine(fontSize: number): HTMLDivElement {
  const line = el("div", "text-line");
  line.style.font = `${String(fontSize)}px/1.5 ${fontStack}`;
  return line;
}

function themeBlock(theme: ThemeName): HTMLDivElement {
  const block = el("div", `theme theme-${theme}`);
  block.style.color = themes[theme].css[0];
  block.style.background = themes[theme].css[1];
  return block;
}

interface Pending {
  img: HTMLImageElement;
  ink: Ink;
  option: OptionId;
  fontSize: number;
  theme: ThemeName;
}

function inkImg(pending: Pending[], p: Omit<Pending, "img">): HTMLImageElement {
  const img = document.createElement("img");
  img.alt = "";
  pending.push({ ...p, img });
  return img;
}

export interface SceneSpec {
  readonly kind: "letters" | "widths" | "measure";
  readonly themes: readonly ThemeName[];
  readonly sizes: readonly number[];
  readonly options: readonly OptionId[];
}

/** Builds a scene in #stage, returns once every image has its mask. */
export async function build(spec: SceneSpec): Promise<void> {
  await prepare();
  const stage = document.getElementById("stage")!;
  stage.replaceChildren();
  const pending: Pending[] = [];
  for (const theme of spec.themes) {
    const block = themeBlock(theme);
    block.dataset.theme = theme;
    const table = el("table", "grid");
    if (spec.kind !== "measure") {
      const head = el("tr", "");
      head.append(el("th", "label", ""));
      for (const size of spec.sizes) {
        head.append(el("th", "label", `${String(size)} px text`));
      }
      table.append(head);
    }
    for (const option of spec.options) {
      const row = el("tr", "");
      row.append(el("th", "label", optionLabels[option]));
      for (const fontSize of spec.sizes) {
        const cell = el("td", "");
        const line = textLine(fontSize);
        const p = { option, fontSize, theme };
        if (spec.kind === "letters") {
          line.append("HHH ");
          for (const name of ["H", "n", "o", "glyph"]) {
            line.append(inkImg(pending, { ...p, ink: inks!.letters[name]! }));
          }
          line.append(" Hamburg");
        } else {
          const ref = el("span", "ref", "H");
          line.append(ref, " ");
          for (const w of widths) {
            const img = inkImg(pending, { ...p, ink: inks!.stems.get(w)! });
            img.dataset.width = String(w);
            line.append(img, " ");
          }
          if (spec.kind === "widths") line.append("H");
          line.dataset.option = option;
          line.dataset.size = String(fontSize);
          line.dataset.theme = theme;
        }
        cell.append(line);
        row.append(cell);
      }
      table.append(row);
    }
    block.append(table);
    stage.append(block);
  }
  if (spec.kind === "widths") {
    const legend = el(
      "div",
      "legend",
      `Brush widths, in drawing pixels: ${widths.join(", ")}, each between H's.`,
    );
    stage.append(legend);
  }
  for (const { img, ink, option, fontSize, theme } of pending) {
    applyOption(img, ink, option, fontSize, theme);
  }
  await Promise.all(
    [...stage.querySelectorAll("img")].map((img) => img.decode()),
  );
  await document.fonts.ready;
}

// ---------------------------------------------------------------------------
// Measuring a screenshot

/** CIE L* of an sRGB pixel, from its luminance. */
function lightness(r: number, g: number, b: number): number {
  const y =
    0.2126 * linear(r / 255) +
    0.7152 * linear(g / 255) +
    0.0722 * linear(b / 255);
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
}

export interface StemMeasure {
  /** Mean darkness summed across a row, in CSS pixels: the stroke's weight. */
  readonly weight: number;
  /** Mean of each row's darkest pixel, 0–1. */
  readonly peak: number;
}

/**
 * Measures the vertical strokes inside `rect` of a screenshot. Darkness is a
 * pixel's place between the background and the text colour on the L* scale,
 * 0 to 1; a row's weight is its darkness summed, in device pixels. Only the
 * rows from 15% to 35% of the ink's height are read: below the cap and above
 * an H's crossbar, so that an H is read by its stems alone.
 */
function measureRect(
  data: ImageData,
  rect: { x: number; y: number; width: number; height: number },
  theme: ThemeName,
  dpr: number,
  stems: number,
): StemMeasure {
  const [fgCss, bgCss] = themes[theme].css;
  const grey = (hex: string) => parseInt(hex.slice(1, 3), 16);
  const lf = lightness(grey(fgCss), grey(fgCss), grey(fgCss));
  const lb = lightness(grey(bgCss), grey(bgCss), grey(bgCss));
  const x0 = Math.floor(rect.x * dpr);
  const x1 = Math.ceil((rect.x + rect.width) * dpr);
  const y0 = Math.floor(rect.y * dpr);
  const y1 = Math.ceil((rect.y + rect.height) * dpr);
  const dark = (x: number, y: number) => {
    const i = (y * data.width + x) * 4;
    const d =
      (lightness(data.data[i]!, data.data[i + 1]!, data.data[i + 2]!) - lb) /
      (lf - lb);
    return Math.min(1, Math.max(0, d));
  };
  const inked: number[] = [];
  for (let y = y0; y < y1; y++) {
    let sum = 0;
    for (let x = x0; x < x1; x++) sum += dark(x, y);
    if (sum > 0.2) inked.push(y);
  }
  const top = inked[0]!;
  const bottom = inked[inked.length - 1]!;
  const from = Math.round(top + 0.15 * (bottom - top));
  const to = Math.max(from, Math.round(top + 0.35 * (bottom - top)));
  let weight = 0;
  let peak = 0;
  for (let y = from; y <= to; y++) {
    let sum = 0;
    let max = 0;
    for (let x = x0; x < x1; x++) {
      const d = dark(x, y);
      sum += d;
      max = Math.max(max, d);
    }
    weight += sum;
    peak += max;
  }
  const rows = to - from + 1;
  return { weight: weight / rows / stems / dpr, peak: peak / rows };
}

/**
 * How far the screen is from each computed mask blended by hand, in 0–255
 * levels, at the best offset within a pixel of the box's snapped origin: 0–1
 * means the mask's pixels are the screen's, unscaled.
 */
function maskError(data: ImageData, dpr: number): number {
  let worst = 0;
  for (const img of document.querySelectorAll<HTMLImageElement>("#stage img")) {
    const mask = masks.get(img);
    if (mask === undefined) continue;
    const theme = (img.closest(".theme") as HTMLElement).dataset
      .theme as ThemeName;
    const [fgCss, bgCss] = themes[theme].css;
    const fg = parseInt(fgCss.slice(1, 3), 16);
    const bg = parseInt(bgCss.slice(1, 3), 16);
    const rect = img.getBoundingClientRect();
    const x0 = Math.round(rect.left * dpr);
    const y0 = Math.round(rect.top * dpr);
    let best = Infinity;
    for (let oy = -3; oy <= 3; oy++) {
      for (let ox = -3; ox <= 3; ox++) {
        let max = 0;
        for (let y = 0; y < mask.height; y++) {
          for (let x = 0; x < mask.width; x++) {
            const m = mask.values[y * mask.width + x]! / 255;
            const expected = m * fg + (1 - m) * bg;
            const i = ((y0 + oy + y) * data.width + (x0 + ox + x)) * 4;
            max = Math.max(max, Math.abs(data.data[i + 1]! - expected));
          }
        }
        best = Math.min(best, max);
      }
    }
    if (best > worst) {
      worst = best;
      const line = img.closest<HTMLElement>(".text-line")!;
      console.log(
        `mask error ${String(best)}: ${String(line.dataset.option)} ${String(line.dataset.theme)} ${String(line.dataset.size)} px, width ${String(img.dataset.width)}, mask ${String(mask.width)}x${String(mask.height)}`,
      );
    }
  }
  return worst;
}

export interface LineMeasure {
  readonly option: OptionId;
  readonly size: number;
  readonly theme: ThemeName;
  readonly h: StemMeasure;
  readonly stems: Record<string, StemMeasure>;
}

/** Measures every measuring line in #stage from a screenshot of the page. */
export async function measure(
  pngBase64: string,
): Promise<{ lines: LineMeasure[]; maskError: number }> {
  const dpr = window.devicePixelRatio;
  const bytes = Uint8Array.from(atob(pngBase64), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(
    new Blob([bytes], { type: "image/png" }),
    {
      colorSpaceConversion: "none",
      premultiplyAlpha: "none",
    },
  );
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d")!;
  context.drawImage(bitmap, 0, 0);
  const data = context.getImageData(0, 0, bitmap.width, bitmap.height);
  const out: LineMeasure[] = [];
  for (const line of document.querySelectorAll<HTMLElement>(".text-line")) {
    const theme = line.dataset.theme as ThemeName;
    const ref = line.querySelector(".ref")!.getBoundingClientRect();
    const stems: Record<string, StemMeasure> = {};
    for (const img of line.querySelectorAll<HTMLImageElement>("img")) {
      stems[img.dataset.width!] = measureRect(
        data,
        img.getBoundingClientRect(),
        theme,
        dpr,
        1,
      );
    }
    out.push({
      option: line.dataset.option as OptionId,
      size: Number(line.dataset.size),
      theme,
      h: measureRect(data, ref, theme, dpr, 2),
      stems,
    });
  }
  return { lines: out, maskError: maskError(data, dpr) };
}

Object.assign(window, { glyph: { build, measure } });
