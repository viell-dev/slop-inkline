// How the drawing area shows a drawing: how large, how much of it across,
// and from where, so that a test can put the pointer on a place in the
// drawing, and find that place's pixels, however wide the area is.

import { browser, expect } from "@wdio/globals";
import { magnification, visibleWidth } from "../../../src/editor/view.ts";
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

/** The document x in the middle of a new ink's drawing area. */
export const newMiddle = visibleWidth / 2;

/**
 * How the drawing area shows the drawing whose x `middle` is in its middle,
 * as a new ink's view starts and a page zoom, a resize or Zoom leaves it.
 */
export async function areaShown(middle = newMiddle): Promise<AreaShown> {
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
 * What keeps the drawing area from showing the drawing any larger: how large
 * it may be at most, the room's width, or the room's height.
 */
export type Limit = "most" | "width" | "height";

/**
 * Checks that the only editor's drawing area follows #687's rule, and that
 * `limit` is what decides its size: as wide as its room, at most a symbol's
 * image tall, or twice that with Zoom, and showing at least 4.5 em of the
 * drawing across, or half of that with Zoom, for a drawing no wider.
 */
export async function expectSize(limit: Limit, zoomed: boolean): Promise<Room> {
  const shown = await room();
  const { scale, across } = await areaShown();
  const most = zoomed ? magnification : 1;
  const least = zoomed ? visibleWidth / magnification : visibleWidth;
  // To the device pixel it is cut to, and the 64ths the layout goes in.
  const off = shown.room - shown.surface.width;
  expect({ off, fills: off >= -0.02 && off < 1.02 }).toEqual({
    off,
    fills: true,
  });
  const limits = {
    most: Math.abs(scale - most) < 0.001,
    width: Math.abs(across - least) < 0.01,
    height: scale < most - 0.01 && across > least + 1,
  };
  expect({ scale, across, ...limits }).toEqual({
    scale,
    across,
    most: limit === "most",
    width: limit === "width",
    height: limit === "height",
  });
  return shown;
}
