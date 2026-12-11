// How the drawing area shows a drawing: how large, how much of it across,
// and from where, so that a test can put the pointer on a place in the
// drawing, and find that place's pixels, however wide the area is.

import { browser, expect } from "@wdio/globals";
import { unitsPerPixel } from "../../../src/format/record.ts";
import {
  newCenter,
  roomiest,
  zoomScales,
} from "../../../src/editor/ink-view.ts";
import { draw, storedDrafts } from "./editor.ts";
import { room, type Room } from "./room.ts";

/** How the drawing area shows the drawing, as {@link areaShown} reads it. */
export interface AreaShown {
  /** How many CSS pixels a document pixel takes. */
  readonly scale: number;
  /** How many of the bitmap's pixels a document pixel takes. */
  readonly factor: number;
  /** The document's x at the area's left edge, and how much it shows across. */
  readonly left: number;
  readonly across: number;
  /** The area's box, border included, in CSS pixels, and its border. */
  readonly width: number;
  readonly height: number;
  readonly border: number;
}

/**
 * How the drawing area shows the drawing whose x `middle` is in its middle,
 * as a new ink's view starts and a page zoom, a resize or Zoom leaves it.
 */
export async function areaShown(middle = newCenter): Promise<AreaShown> {
  return browser.execute((center) => {
    const doc = activeDocument;
    const canvas = doc.querySelector(".inkline-editor .inkline-surface");
    // Obsidian's check, since a popout's elements can come from either
    // window.
    if (
      canvas?.instanceOf(HTMLCanvasElement) !== true ||
      doc.defaultView === null
    ) {
      throw new Error("no surface");
    }
    // The line box, 192 document pixels tall, fills the area's height.
    const scale =
      Number.parseFloat(
        canvas.style.getPropertyValue("--inkline-surface-height"),
      ) / 192;
    const factor = scale * doc.defaultView.devicePixelRatio;
    const across = canvas.width / factor;
    const { width, height } = canvas.getBoundingClientRect();
    return {
      scale,
      factor,
      // The view starts on a whole document pixel.
      left: Math.round(center - across / 2),
      across,
      width,
      height,
      border: canvas.clientLeft,
    };
  }, middle);
}

/** A place in the drawing as fractions of the area's box, as `draw` takes. */
export function fractionsOf(
  area: AreaShown,
  x: number,
  y: number,
): readonly [number, number] {
  const { scale, left, width, height, border } = area;
  return [(border + (x - left) * scale) / width, (border + y * scale) / height];
}

/**
 * Where the drawing area shows anything across, as fractions of its width,
 * or undefined where it shows nothing: with the guides hidden, and the grid
 * off as a new editor has it, that is the ink alone.
 */
export async function inkAcross(): Promise<
  { left: number; right: number } | undefined
> {
  const span = await browser.execute(() => {
    const surface = document.querySelector(".inkline-editor .inkline-surface");
    if (!(surface instanceof HTMLCanvasElement)) throw new Error("no surface");
    const context = surface.getContext("2d");
    if (context === null) throw new Error("no context");
    const { width, height } = surface;
    const { data } = context.getImageData(0, 0, width, height);
    let left = width;
    let right = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if ((data[(y * width + x) * 4 + 3] ?? 0) > 0) {
          left = Math.min(left, x);
          right = Math.max(right, x + 1);
        }
      }
    }
    // Null, as WebDriver gives undefined back.
    return left < right ? { left: left / width, right: right / width } : null;
  });
  return span ?? undefined;
}

/**
 * How large the drawing area shows the drawing, as the editor has the height
 * for it: as large as its view goes, as small, or between the two.
 */
export type Size = "largest" | "between" | "smallest";

/**
 * Checks that the only editor's drawing area is as wide as its room and shows
 * the drawing at `size` for its `view`, the usual one or Zoom's (#687, #706).
 */
export async function expectScale(
  view: keyof typeof zoomScales,
  size: Size = "largest",
): Promise<Room> {
  const shown = await room();
  const { scale: found } = await areaShown();
  // To the device pixel it is cut to, and the 64ths the layout goes in.
  const off = shown.room - shown.surface.width;
  expect({ off, fills: off >= -0.02 && off < 1.02 }).toEqual({
    off,
    fills: true,
  });
  const least = zoomScales[view];
  const most = roomiest * least;
  const by =
    Math.abs(found - least) < 0.001
      ? "smallest"
      : Math.abs(found - most) < 0.001
        ? "largest"
        : found > least && found < most
          ? "between"
          : "neither";
  expect({ found, by }).toEqual({ found, by: size });
  return shown;
}

/**
 * Taps at a fraction of the drawing area, which draws a dot there, and returns
 * where in the drawing it went, in document pixels.
 */
export async function tap(
  x: number,
  y: number,
): Promise<{ x: number; y: number }> {
  const before = (await storedDrafts())[0]?.strokes.length ?? 0;
  await draw([[x, y]]);
  await browser.waitUntil(
    async () => ((await storedDrafts())[0]?.strokes.length ?? 0) > before,
  );
  const points = (await storedDrafts())[0]?.strokes.at(-1)?.points ?? [];
  return {
    x: (points[0] ?? 0) / unitsPerPixel,
    y: (points[1] ?? 0) / unitsPerPixel,
  };
}
