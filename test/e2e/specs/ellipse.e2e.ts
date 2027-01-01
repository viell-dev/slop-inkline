import { browser, expect } from "@wdio/globals";
import { loadModules } from "../support/browser.ts";
import { useTheme } from "../support/capture.ts";
import { pressed, save, stepBrushSize } from "../support/editing.ts";
import {
  draw,
  drawHoldingShift,
  settledSurface,
  storedDrafts,
  waitForEditor,
} from "../support/editor.ts";
import { openAtMarker } from "../support/notes.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";

/** A stroke's points as `x, y` pairs, in units. */
function pairs(points: readonly number[]): [number, number][] {
  const out: [number, number][] = [];
  for (let at = 0; at + 1 < points.length; at += 2) {
    out.push([points[at] ?? 0, points[at + 1] ?? 0]);
  }
  return out;
}

/** The box a stroke's points fill, and how far each is off its ellipse. */
function fit(points: readonly number[]): {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** The most any point is off the ellipse filling the box, as a fraction. */
  off: number;
  closed: boolean;
} {
  const all = pairs(points);
  const xs = all.map(([x]) => x);
  const ys = all.map(([, y]) => y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  const cx = (left + right) / 2;
  const cy = (top + bottom) / 2;
  const rx = (right - left) / 2;
  const ry = (bottom - top) / 2;
  const off = Math.max(
    ...all.map(([x, y]) =>
      Math.abs(Math.hypot((x - cx) / rx, (y - cy) / ry) - 1),
    ),
  );
  const [first] = all;
  const last = all.at(-1);
  return {
    left,
    right,
    top,
    bottom,
    off,
    closed: first?.[0] === last?.[0] && first?.[1] === last?.[1],
  };
}

/** A stroke of the saved symbol, and the hole its image shows in it. */
interface Ring {
  readonly kind: string | undefined;
  /** The brush's width, and how wide the box it was dragged across is. */
  readonly width: number;
  readonly size: number;
  /** How much of its image is bare, across and down from the box's middle. */
  readonly across: number;
  readonly down: number;
}

/**
 * The hole of each stroke of the saved symbol, each drawn as a ring apart from
 * the others, in the symbol's pixels: from the middle of its box out to where
 * its line is fully inked, a partly inked pixel counting for the part of it
 * that is bare.
 */
async function savedRings(): Promise<Ring[]> {
  return browser.executeObsidian(async ({ app }) => {
    const file = app.vault.getFileByPath("001.ink.png");
    if (file === null) throw new Error("no saved ink");
    const bytes = new Uint8Array(await app.vault.readBinary(file));
    const { canvas } = window.inklineTest;
    const opened = await canvas.openInk(bytes);
    if (opened.kind !== "editable") throw new Error("not editable");
    const bitmap = await canvas.decodePng(bytes);
    const { width, data } = canvas.readPixels(bitmap);
    bitmap.close();
    return opened.document.strokes.map((stroke) => {
      if (stroke.kind === "fill") throw new Error("a fill has no hole");
      const xs = stroke.points.filter((_, index) => index % 2 === 0);
      const ys = stroke.points.filter((_, index) => index % 2 === 1);
      const [left, right] = [Math.min(...xs), Math.max(...xs)];
      const x = Math.floor((left + right) / 32);
      const y = Math.floor((Math.min(...ys) + Math.max(...ys)) / 32);
      /** How much is bare from the middle on, by `dx` and `dy` at a time. */
      const bare = (dx: number, dy: number): number => {
        let sum = 0;
        for (let step = dx + dy > 0 ? 0 : 1; step < 192; step++) {
          const at = (y + step * dy) * width + x + step * dx;
          const alpha = data[at * 4 + 3] ?? 255;
          if (alpha > 250) break;
          sum += 1 - alpha / 255;
        }
        return sum;
      };
      return {
        kind: stroke.kind,
        width: stroke.size / 16,
        size: (right - left) / 16,
        across: bare(1, 0) + bare(-1, 0),
        down: bare(0, 1) + bare(0, -1),
      };
    });
  });
}

async function openEditor(): Promise<void> {
  await openAtMarker("Editor.md", "HERE");
  await browser.executeObsidianCommand("inkline:insert-symbol");
  await waitForEditor();
  await settledSurface();
}

/** The strokes of the editor's draft, once it holds `count` of them. */
async function draftStrokes(
  count: number,
): Promise<{ tool: string; points: readonly number[] }[]> {
  await browser.waitUntil(
    async () => ((await storedDrafts())[0]?.strokes.length ?? 0) === count,
  );
  const [draft] = await storedDrafts();
  return draft?.strokes ?? [];
}

/** The rings that {@link savedRings} measures: brush widths and box sizes. */
const rings = [
  { width: 6, size: 9 },
  { width: 11, size: 16.5 },
  { width: 24, size: 36 },
  { width: 24, size: 90 },
] as const;

describe("Ellipse", function () {
  before(async function () {
    await loadModules();
  });
  beforeEach(async function () {
    await startOver();
  });
  it("draws an ellipse across the box dragged with O, then freehand again", async function () {
    await openEditor();
    await browser.keys("o");
    expect(await pressed("ellipse")).toBe("true");
    expect(await pressed("draw")).toBe("false");
    // It draws, rather than erases, until its Toggle erase is on.
    expect(await pressed("erasing")).toBe("false");
    await draw([
      [0.3, 0.3],
      [0.45, 0.4],
      [0.6, 0.7],
    ]);
    await saveScreenshot("ellipse", browser.$(".inkline-editor"));
    const [ellipse] = await draftStrokes(1);
    const shape = fit(ellipse?.points ?? []);
    console.log("Ellipse", JSON.stringify(shape));
    expect(ellipse?.tool).toBe("pen");
    expect(shape.closed).toBe(true);
    expect(shape.off).toBeLessThan(0.02);
    // The box is 0.3 of the surface across and 0.4 down, at one scale.
    const { width, height } = await settledSurface();
    const expected = (0.3 * width) / (0.4 * height);
    const ratio = (shape.right - shape.left) / (shape.bottom - shape.top);
    expect(Math.abs(ratio / expected - 1)).toBeLessThan(0.05);
    // O again keeps Ellipse, which draws another.
    await browser.keys("o");
    expect(await pressed("ellipse")).toBe("true");
    // Draw (P) draws freehand.
    await browser.keys("d");
    expect(await pressed("ellipse")).toBe("false");
    expect(await pressed("draw")).toBe("true");
    await draw([
      [0.2, 0.5],
      [0.25, 0.6],
    ]);
    const [, free] = await draftStrokes(2);
    expect(fit(free?.points ?? []).closed).toBe(false);
  });

  it("draws a circle while Shift is held", async function () {
    await openEditor();
    await browser.$('[data-inkline-button="ellipse"]').click();
    expect(await pressed("ellipse")).toBe("true");
    // Shift goes down before the press and up after the release.
    await drawHoldingShift([
      [0.3, 0.2],
      [0.4, 0.5],
      [0.45, 0.8],
    ]);
    const [circle] = await draftStrokes(1);
    const shape = fit(circle?.points ?? []);
    console.log("Circle", JSON.stringify(shape));
    expect(shape.closed).toBe(true);
    expect(shape.off).toBeLessThan(0.02);
    const across = shape.right - shape.left;
    const down = shape.bottom - shape.top;
    expect(Math.abs(across / down - 1)).toBeLessThan(0.01);
  });

  it("keeps the whole hole of a small ring at any brush width, in the saved symbol (#527)", async function () {
    await openEditor();
    await browser.keys("o");
    // Boxes one and a half brush widths across, whose rings had no hole, or a
    // slit; and a large one. The drawing area is 192 of the drawing's pixels
    // tall.
    for (const [index, { width, size }] of rings.entries()) {
      await stepBrushSize(width);
      const at = 0.1 + 0.2 * index;
      await drawHoldingShift([
        [at, 0.25],
        [at, 0.25 + size / 192],
      ]);
      await draftStrokes(index + 1);
    }
    // For the pictures, two filled ones below them, taken back again.
    await browser.keys(["Shift", "b"]);
    for (const [at, size] of [
      [0.1, 16.5],
      [0.3, 50],
    ] as const) {
      await drawHoldingShift([
        [at, 0.65],
        [at, 0.65 + size / 192],
      ]);
    }
    await draftStrokes(rings.length + 4);
    for (const [theme, name] of [
      ["obsidian", "dark"],
      ["moonstone", "light"],
    ] as const) {
      await useTheme(theme);
      await saveScreenshot(`ellipse-rings-${name}`);
    }
    await browser.keys(["Control", "z"]);
    await browser.keys(["Control", "z"]);
    await draftStrokes(rings.length);
    await save();
    const saved = await savedRings();
    console.log("Rings", JSON.stringify(saved));
    expect(saved).toHaveLength(rings.length);
    for (const [
      index,
      { kind, width, size, across, down },
    ] of saved.entries()) {
      expect(kind).toBe("polygon");
      // The ring meant, to the pixel of the screen that the pointer goes by.
      expect(width).toBe(rings[index]?.width);
      expect(Math.abs(size - (rings[index]?.size ?? 0))).toBeLessThan(1);
      const expected = size - width;
      expect(Math.abs(across - expected)).toBeLessThan(0.6);
      expect(Math.abs(down - expected)).toBeLessThan(0.6);
    }
  });
});
