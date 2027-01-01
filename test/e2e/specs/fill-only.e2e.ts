// A filled shape without its line (#533): Fill only, beside Toggle fill.

import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";
import { brushWidths } from "../../../src/editor/brushes.ts";
import { unitsPerPixel, type Stroke } from "../../../src/format/record.ts";
import { loadModules } from "../support/browser.ts";
import { useTheme } from "../support/capture.ts";
import { hasBrushCursor } from "../support/cursor.ts";
import { clickTop, topText, waitForNotice } from "../support/dialogs.ts";
import {
  areaShown,
  fractionsOf,
  type AreaShown,
} from "../support/drawing-area.ts";
import {
  editFile,
  insert,
  pressed,
  save,
  stepBrushSize,
  turnOnGrid,
  waitClosed,
} from "../support/editing.ts";
import {
  clickSurfacePoints,
  hoverShifted,
  markEditor,
  settledSurface,
  storedDrafts,
  surface,
  toggleErase,
  waitForNext,
  waitForStatus,
} from "../support/editor.ts";
import { editorGrid } from "../support/grid.ts";
import { dragKeeping, keep, pixelsApart } from "../support/kept-surface.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";

/** How the surface shows the drawing last opened, and its grid. */
let area: AreaShown;
let grid: Awaited<ReturnType<typeof editorGrid>>;

/** Opens the editor for a new ink, with the grid and Snap on. */
async function openOnGrid(): Promise<void> {
  await insert();
  await settledSurface();
  area = await areaShown();
  await turnOnGrid();
  grid = await editorGrid();
}

/** A place on the drawing area, in document pixels. */
type Place = readonly [x: number, y: number];

/** The grid's dot `column` columns across, on the row at `row`. */
function dot(column: number, row: number): Place {
  const y = grid.rows[row];
  if (y === undefined) throw new Error("no such row");
  return [column * grid.spacing, y];
}

/** A place 3 pixels from `place` each way, as fractions of the surface. */
function beside([x, y]: Place): readonly [number, number] {
  return fractionsOf(area, x + 3, y - 3);
}

/** `places` as a stroke's points, in units. */
function inUnits(...places: readonly Place[]): number[] {
  return places.flat().map((value) => Math.round(value * unitsPerPixel));
}

/** The corners of the box from `from` to `to` and back to it, in units. */
function boxed(from: Place, to: Place): number[] {
  return inUnits(from, [to[0], from[1]], to, [from[0], to[1]], from);
}

/** The strokes of the editor's draft, once it holds `count` of them. */
async function draftStrokes(count: number) {
  await browser.waitUntil(
    async () => ((await storedDrafts())[0]?.strokes.length ?? 0) === count,
    { timeoutMsg: `no draft with ${String(count)} strokes` },
  );
  return (await storedDrafts())[0]?.strokes ?? [];
}

/** Turns on Toggle fill and Fill only for the shape chosen, with their keys. */
async function fillAlone(): Promise<void> {
  await browser.keys(["Shift", "b"]);
  await browser.keys(["Shift", "o"]);
  await browser.waitUntil(async () => (await pressed("fill-only")) === "true");
}

/** What an ink's image shows, as the alpha of each of its pixels. */
class Saved {
  readonly strokes: readonly Stroke[];
  readonly #width: number;
  readonly #alpha: readonly number[];

  constructor(strokes: readonly Stroke[], width: number, alpha: number[]) {
    this.strokes = strokes;
    this.#width = width;
    this.#alpha = alpha;
  }

  /** How much of the pixel at (`x`, `y`) is inked, from 0 to 1. */
  at(x: number, y: number): number {
    const index = Math.floor(y) * this.#width + Math.floor(x);
    return (this.#alpha[index] ?? 0) / 255;
  }

  /** The box round a stroke's points, in pixels. */
  box(stroke: number): { from: Place; to: Place } {
    const points = this.strokes[stroke]?.points ?? [];
    const xs = points.filter((_, at) => at % 2 === 0);
    const ys = points.filter((_, at) => at % 2 === 1);
    return {
      from: [Math.min(...xs) / unitsPerPixel, Math.min(...ys) / unitsPerPixel],
      to: [Math.max(...xs) / unitsPerPixel, Math.max(...ys) / unitsPerPixel],
    };
  }

  /**
   * How much ink there is from `start` to `end` along the row at `y`, in
   * pixels, a partly inked pixel counting for its inked part, or down the
   * column at `x`.
   */
  across(start: number, end: number, line: { x: number } | { y: number }) {
    let inked = 0;
    for (let at = Math.floor(start); at < end; at++) {
      inked += "y" in line ? this.at(at, line.y) : this.at(line.x, at);
    }
    return inked;
  }
}

/** Reads the saved ink at `path`. */
async function savedInk(path = "001.ink.png"): Promise<Saved> {
  const read = await browser.executeObsidian(async ({ app }, filePath) => {
    const file = app.vault.getFileByPath(filePath);
    if (file === null) throw new Error("no saved ink");
    const bytes = new Uint8Array(await app.vault.readBinary(file));
    const { canvas } = window.inklineTest;
    const opened = await canvas.openInk(bytes);
    if (opened.kind !== "editable") throw new Error("not editable");
    const bitmap = await canvas.decodePng(bytes);
    const { width, data } = canvas.readPixels(bitmap);
    bitmap.close();
    return {
      strokes: [...opened.document.strokes],
      width,
      alpha: Array.from(data.filter((_, index) => index % 4 === 3)),
    };
  }, path);
  return new Saved(read.strokes, read.width, read.alpha);
}

/** How far, in pixels, an inked edge may seem from its dot, by its alpha. */
const near = 0.02;

/**
 * Expects the saved ink of `stroke`, a box with nothing beside it, to end on
 * each side of it: as much ink across it as it is wide, and none past the
 * pixels its sides are in.
 */
function expectEdgesOnBox(ink: Saved, stroke: number): void {
  const { from, to } = ink.box(stroke);
  const x = Math.floor((from[0] + to[0]) / 2);
  const y = Math.floor((from[1] + to[1]) / 2);
  for (const [inked, wanted] of [
    [ink.across(from[0] - 9, x, { y }), x - from[0]],
    [ink.across(x, to[0] + 9, { y }), to[0] - x],
    [ink.across(from[1] - 9, y, { x }), y - from[1]],
    [ink.across(y, to[1] + 9, { x }), to[1] - y],
  ] as const) {
    expect(Math.abs(inked - wanted)).toBeLessThan(near);
  }
  for (const beyond of [
    ink.at(from[0] - 1, y),
    ink.at(to[0] + 1, y),
    ink.at(x, from[1] - 1),
    ink.at(x, to[1] + 1),
  ]) {
    expect(beyond).toBe(0);
  }
}

describe("Fill only", function () {
  before(async function () {
    await loadModules();
  });
  beforeEach(async function () {
    await startOver();
  });

  it("fills a box between dots out to the dots, at every brush width, as it showed while dragged (#533)", async function () {
    await openOnGrid();
    await browser.keys("r");
    await fillAlone();
    const [from, to] = [dot(12, 4), dot(17, 8)];
    const fill = { tool: "pen", kind: "fill", points: boxed(from, to) };
    for (const width of brushWidths) {
      // Size is off while Fill only is on, so it is changed without it.
      await browser.keys(["Shift", "o"]);
      await stepBrushSize(width);
      await browser.keys(["Shift", "o"]);
      await dragKeeping(beside(from), beside(to), "dragged");
      expect(await draftStrokes(1)).toEqual([fill]);
      const name = `kept at ${String(width)}`;
      expect(await keep(name)).toBeGreaterThan(0);
      expect(await pixelsApart("dragged", name)).toBe(0);
      expect(await pixelsApart(`kept at ${String(brushWidths[0])}`, name)).toBe(
        0,
      );
      if (width === brushWidths.at(-1)) break;
      await browser.keys(["Control", "z"]);
      await draftStrokes(0);
    }
    await save();
    const ink = await savedInk();
    expect(ink.strokes).toHaveLength(1);
    expectEdgesOnBox(ink, 0);
  });

  it("draws a checkerboard of one-cell squares that meet only at their corners, and lines its grid up again once reopened", async function () {
    await openOnGrid();
    await stepBrushSize(24);
    await browser.keys("r");
    await fillAlone();
    const cells = [
      [12, 4],
      [14, 4],
      [13, 5],
      [12, 6],
      [14, 6],
    ] as const;
    for (const [column, row] of cells) {
      await dragKeeping(
        beside(dot(column, row)),
        beside(dot(column + 1, row + 1)),
        "square",
      );
    }
    await draftStrokes(cells.length);
    for (const [theme, name] of [
      ["obsidian", "dark"],
      ["moonstone", "light"],
    ] as const) {
      await useTheme(theme);
      await saveScreenshot(`fill-only-${name}`, browser.$(".inkline-editor"));
    }
    await save();
    const ink = await savedInk();
    expect(ink.strokes).toHaveLength(cells.length);
    // The whole board is three cells each way, every other one of them inked.
    // Their sides are the three squares' down its diagonal, which meet only at
    // their corners; a cell need not be as tall as it is wide.
    const diagonal = [ink.box(0), ink.box(2), ink.box(4)];
    for (const [at, { from }] of diagonal.slice(1).entries()) {
      expect(from).toEqual(diagonal[at]?.to);
    }
    for (const [down, row] of diagonal.entries()) {
      for (const [along, column] of diagonal.entries()) {
        const [left, right] = [column.from[0], column.to[0]];
        const [top, bottom] = [row.from[1], row.to[1]];
        const inked = (down + along) % 2 === 0 ? 1 : 0;
        // Every pixel wholly within the cell, its corners' included.
        const wrong: Place[] = [];
        for (let y = Math.ceil(top); y + 1 <= bottom; y++) {
          for (let x = Math.ceil(left); x + 1 <= right; x++) {
            if (ink.at(x, y) !== inked) wrong.push([x, y]);
          }
        }
        expect({ down, along, wrong }).toEqual({ down, along, wrong: [] });
      }
    }

    // Opened again, its squares are on the grid's dots.
    await editFile("001.ink.png");
    await settledSurface();
    await turnOnGrid();
    const again = await editorGrid();
    await browser.keys("r");
    await fillAlone();
    await dragKeeping([0.3, 0.3], [0.36, 0.5], "beside the board");
    const strokes = await draftStrokes(cells.length + 1);
    const spacing = again.spacing * unitsPerPixel;
    const off = strokes.map(({ points }) => {
      const columns =
        ((points[0] ?? 0) - (strokes[0]?.points[0] ?? 0)) / spacing;
      return Math.abs(columns - Math.round(columns)) * spacing;
    });
    // To the rounding of a point to its unit.
    expect(Math.max(...off)).toBeLessThan(1.01);
  });

  it("cuts a box out to the dots with Toggle erase on", async function () {
    await openOnGrid();
    await browser.keys("r");
    await fillAlone();
    await dragKeeping(beside(dot(11, 3)), beside(dot(17, 9)), "block");
    await toggleErase();
    await dragKeeping(beside(dot(13, 5)), beside(dot(15, 7)), "hole dragged");
    const [, hole] = await draftStrokes(2);
    expect(hole).toEqual({
      tool: "eraser",
      kind: "fill",
      points: boxed(dot(13, 5), dot(15, 7)),
    });
    await keep("hole kept");
    expect(await pixelsApart("hole dragged", "hole kept")).toBe(0);
    await save();
    const ink = await savedInk();
    const { from, to } = ink.box(1);
    const [x, y] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    for (const [start, end, line] of [
      [from[0], to[0], { y }],
      [from[1], to[1], { x }],
    ] as const) {
      const [first, last] = [Math.floor(start) - 5, Math.ceil(end) + 5];
      const bare = last - first - ink.across(first, last, line);
      expect(Math.abs(bare - (end - start))).toBeLessThan(near);
    }
  });

  it("shows an ellipse, a polygon, and a path as they will be kept", async function () {
    await openOnGrid();
    // The guides at the image's sides can move by a pixel as ink is kept.
    await browser.keys(["Shift", "g"]);
    await browser.waitUntil(async () => (await pressed("guides")) === "false");
    await stepBrushSize(24);
    await browser.keys("o");
    await fillAlone();
    await dragKeeping([0.1, 0.3], [0.25, 0.7], "ellipse dragged");
    const [ellipse] = await draftStrokes(1);
    expect(ellipse).toMatchObject({ tool: "pen", kind: "fill" });
    await keep("ellipse kept");
    expect(await pixelsApart("ellipse dragged", "ellipse kept")).toBe(0);

    // Each shape keeps its own.
    let strokes = 1;
    for (const [key, left] of [
      ["l", 0.35],
      ["p", 0.65],
    ] as const) {
      await browser.keys(key);
      expect(await pressed("fill-only")).toBe("false");
      await fillAlone();
      const first = [left, 0.75] as const;
      await clickSurfacePoints(first, [left + 0.1, 0.25], [left + 0.2, 0.75]);
      // On its first point, it shows what a click there leaves.
      await hoverShifted({ at: first, shift: false });
      await saveScreenshot(
        `fill-only-placing-${key}`,
        browser.$(".inkline-editor"),
      );
      if (key === "l") {
        await keep("closing");
        await clickSurfacePoints(first);
        await draftStrokes(++strokes);
        await keep("closed");
        expect(await pixelsApart("closing", "closed")).toBe(0);
      } else {
        // A path then waits with its marks, which are no ink.
        await clickSurfacePoints(first);
        await browser.keys("Enter");
        await draftStrokes(++strokes);
      }
    }
    const kept = await draftStrokes(3);
    expect(kept.map(({ kind }) => kind)).toEqual(["fill", "fill", "fill"]);
    await saveScreenshot("fill-only-shapes", browser.$(".inkline-editor"));
  });

  it("shows a cross for the pointer and turns Size off, as the brush has no part in it", async function () {
    await openOnGrid();
    await browser.keys("r");
    await browser.keys(["Shift", "b"]);
    await surface().moveTo();
    await browser.waitUntil(hasBrushCursor);
    const field = browser.$(".inkline-editor .inkline-size-field");
    expect(await field.isEnabled()).toBe(true);

    await browser.keys(["Shift", "o"]);
    await browser.waitUntil(async () => !(await hasBrushCursor()));
    const cursor = async (): Promise<string> =>
      browser.execute(() => {
        const canvas = activeDocument.querySelector(".inkline-surface");
        if (canvas === null) throw new Error("no surface");
        return getComputedStyle(canvas).cursor;
      });
    expect(await cursor()).toBe("crosshair");
    for (const part of [
      ".inkline-size-field",
      ".inkline-size-list",
      ".inkline-size input[type=range]",
    ]) {
      expect(await browser.$(`.inkline-editor ${part}`).isEnabled()).toBe(
        false,
      );
    }
    await browser.keys("+");
    await waitForStatus("Size changes nothing while Fill only is on");
    await saveScreenshot("fill-only-row", browser.$(".inkline-editor"));

    // Without Toggle fill, Fill only waits for it, and the circle is back.
    await browser.keys(["Shift", "b"]);
    await browser.waitUntil(hasBrushCursor);
    const button = browser.$('[data-inkline-button="fill-only"]');
    expect(await button.isEnabled()).toBe(false);
    expect(await pressed("fill-only")).toBe("false");
    expect(await field.isEnabled()).toBe(true);
    await browser.keys(["Shift", "o"]);
    await waitForStatus("Fill only is for filled shapes");
    await browser.keys(["Shift", "b"]);
    await browser.waitUntil(
      async () => (await pressed("fill-only")) === "true",
      { timeoutMsg: "Fill only was not kept" },
    );
  });

  it("shows a thin line where a shape has no area yet, and says when ending one keeps nothing", async function () {
    await openOnGrid();
    await browser.keys("l");
    await fillAlone();
    await keep("empty");
    await clickSurfacePoints([0.3, 0.3]);
    await clickSurfacePoints([0.5, 0.6]);
    await keep("two corners");
    expect(await pixelsApart("empty", "two corners")).toBeGreaterThan(50);
    await saveScreenshot("fill-only-thin", browser.$(".inkline-editor"));
    await browser.keys("Enter");
    await waitForStatus("Nothing to fill: the polygon encloses no area");
    await keep("ended");
    expect(await pixelsApart("empty", "ended")).toBe(0);
    expect(await storedDrafts()).toEqual([]);

    // Undo gives the corners back, for a third.
    await browser.keys(["Control", "z"]);
    await clickSurfacePoints([0.3, 0.6]);
    await browser.keys("Enter");
    const [triangle] = await draftStrokes(1);
    expect(triangle).toMatchObject({ tool: "pen", kind: "fill" });
    expect(triangle?.points).toHaveLength(6);

    // A box with no height is as empty.
    await browser.keys("r");
    await fillAlone();
    await dragKeeping(beside(dot(16, 5)), beside(dot(20, 5)), "flat");
    await waitForStatus("Nothing to fill: the rectangle encloses no area");
    await draftStrokes(1);

    // Saving says so in a notice, and keeps the rest.
    await browser.keys("l");
    await clickSurfacePoints([0.7, 0.3]);
    await clickSurfacePoints([0.8, 0.6]);
    await browser.keys(["Control", "Enter"]);
    await waitForNotice("Nothing to fill: the polygon encloses no area");
    await waitClosed();
    expect((await savedInk()).strokes).toHaveLength(1);
  });

  it("says before closing that an unfinished shape with no area is left out", async function () {
    await openOnGrid();
    await browser.keys("r");
    await fillAlone();
    await dragKeeping(beside(dot(11, 4)), beside(dot(13, 7)), "box");
    await draftStrokes(1);
    await browser.keys("l");
    await fillAlone();
    await clickSurfacePoints([0.5, 0.3]);
    await clickSurfacePoints([0.6, 0.6]);
    await browser.$(".inkline-editor .modal-header-button").click();
    await browser.waitUntil(async () =>
      (await topText()).includes(
        "Saving leaves out the unfinished polygon, which encloses no area.",
      ),
    );
    await clickTop("Keep drawing");
    await clickSurfacePoints([0.5, 0.6]);
    await browser.$(".inkline-editor .modal-header-button").click();
    await browser.waitUntil(async () =>
      (await topText()).includes(
        "Saving applies the unfinished polygon as it is.",
      ),
    );
  });

  it("stays on in the editor for the next ink", async function () {
    await openOnGrid();
    await browser.keys("r");
    await fillAlone();
    await dragKeeping(beside(dot(11, 4)), beside(dot(13, 7)), "box");
    await draftStrokes(1);
    await markEditor();
    await browser.keys(["Control", "Shift", "Enter"]);
    await waitForNext(1);
    expect(await pressed("rectangle")).toBe("true");
    expect(await pressed("fill")).toBe("true");
    expect(await pressed("fill-only")).toBe("true");
  });

  it("keeps a shape still being placed in the draft, and offers it back as ink", async function () {
    await openOnGrid();
    await browser.keys("l");
    await fillAlone();
    await clickSurfacePoints([0.3, 0.3], [0.5, 0.3], [0.5, 0.6]);
    const placed = await draftStrokes(1);
    expect(placed).toMatchObject([{ tool: "pen", kind: "fill" }]);
    await obsidianPage.disablePlugin("inkline");
    await obsidianPage.enablePlugin("inkline");
    await loadModules();
    // The same note, where the cursor still is.
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await clickTop("Restore");
    await settledSurface();
    await save();
    const { strokes } = await savedInk();
    expect(strokes).toHaveLength(1);
    // The same triangle, which saving moved along the drawing.
    const shape = (points: readonly number[] = []) =>
      points.map((value, at) => value - (points[at % 2] ?? 0));
    expect(shape(strokes[0]?.points)).toEqual(shape(placed[0]?.points));
  });
});
