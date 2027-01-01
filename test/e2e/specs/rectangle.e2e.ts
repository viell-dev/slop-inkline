import { browser, expect } from "@wdio/globals";
import { unitsPerPixel } from "../../../src/format/record.ts";
import { loadModules } from "../support/browser.ts";
import { useTheme } from "../support/capture.ts";
import {
  areaShown,
  fractionsOf,
  type AreaShown,
} from "../support/drawing-area.ts";
import {
  pressed,
  save,
  stepBrushSize,
  turnOnGrid,
} from "../support/editing.ts";
import {
  draw,
  drawHoldingShift,
  settledSurface,
  storedDrafts,
  waitForEditor,
} from "../support/editor.ts";
import { editorGrid } from "../support/grid.ts";
import { dragKeeping, keep, pixelsApart } from "../support/kept-surface.ts";
import { openAtMarker } from "../support/notes.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";

/** How the surface shows the new symbol last opened, and its grid. */
let area: AreaShown;
let grid: Awaited<ReturnType<typeof editorGrid>>;

/** Opens the editor for a new symbol, with the grid and Snap on. */
async function openOnGrid(): Promise<void> {
  await openAtMarker("Editor.md", "HERE");
  await browser.executeObsidianCommand("inkline:insert-symbol");
  await waitForEditor();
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

/** The points of a rectangle from `from` to `to`, in units. */
function rectangle(from: Place, to: Place): number[] {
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

/** What the saved symbol's image shows of one of its rectangles. */
interface Shown {
  /**
   * How far its ink reaches past the middle of each side of the box its
   * points are on, in the symbol's pixels, a partly inked pixel counting for
   * the part of it that is inked.
   */
  readonly past: readonly number[];
  /** The least alpha just inside the four corners of its ink. */
  readonly corners: number;
  /** How much of it is bare, across its middle. */
  readonly bare: number;
}

/** What the saved symbol shows of each of its strokes that has a width. */
async function savedRectangles(): Promise<Shown[]> {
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
    const alpha = (x: number, y: number): number =>
      data[(Math.floor(y) * width + Math.floor(x)) * 4 + 3] ?? 0;
    return opened.document.strokes.flatMap((stroke) => {
      if (stroke.kind === "fill") return [];
      const xs = stroke.points.filter((_, at) => at % 2 === 0);
      const ys = stroke.points.filter((_, at) => at % 2 === 1);
      const [left, right] = [Math.min(...xs) / 16, Math.max(...xs) / 16];
      const [top, bottom] = [Math.min(...ys) / 16, Math.max(...ys) / 16];
      const half = stroke.size / 32;
      const [x, y] = [(left + right) / 2, (top + bottom) / 2];
      // Where the ink ends on the way out from a side: the first pixel not
      // fully inked, and the part of it that is.
      const out = (
        at: (by: number) => number,
        towards: 1 | -1,
        side: number,
      ) => {
        let pixel = Math.floor(side);
        while (at(pixel) === 255) pixel += towards;
        const part = at(pixel) / 255;
        const end = towards > 0 ? pixel + part : pixel + 1 - part;
        return (end - side) * towards;
      };
      let bare = 0;
      for (let at = Math.floor(left); at < right; at++) {
        bare += 1 - alpha(at, y) / 255;
      }
      return [
        {
          past: [
            out((at) => alpha(at, y), -1, left),
            out((at) => alpha(x, at), -1, top),
            out((at) => alpha(at, y), 1, right),
            out((at) => alpha(x, at), 1, bottom),
          ],
          corners: Math.min(
            alpha(left - half + 1, top - half + 1),
            alpha(right + half - 1, top - half + 1),
            alpha(right + half - 1, bottom + half - 1),
            alpha(left - half + 1, bottom + half - 1),
          ),
          bare,
        },
      ];
    });
  });
}

describe("Rectangle", function () {
  before(async function () {
    await loadModules();
  });
  beforeEach(async function () {
    await startOver();
  });

  it("draws a rectangle from one dot to another with R, filled or not, just as it showed, with its line's middle on the dots in the saved symbol (#550)", async function () {
    await openOnGrid();
    await stepBrushSize(24);
    await browser.keys("r");
    expect(await pressed("rectangle")).toBe("true");
    expect(await pressed("draw")).toBe("false");
    // It draws, rather than erases, and only its line, until its toggles say.
    expect(await pressed("erasing")).toBe("false");
    expect(await pressed("fill")).toBe("false");

    const [from, to] = [dot(10, 4), dot(17, 9)];
    await dragKeeping(beside(from), beside(to), "dragged");
    const line = { tool: "pen", kind: "polygon" };
    const unfilled = { ...line, points: rectangle(from, to) };
    expect(await draftStrokes(1)).toEqual([unfilled]);
    expect(await keep("kept")).toBeGreaterThan(0);
    expect(await pixelsApart("dragged", "kept")).toBe(0);

    // Another beside it, filled, dragged up and to the left.
    await browser.keys(["Shift", "b"]);
    const [start, end] = [dot(31, 9), dot(24, 4)];
    await dragKeeping(beside(start), beside(end), "dragged filled");
    const points = rectangle(start, end);
    const both = [
      unfilled,
      { tool: "pen", points, kind: "fill" },
      { ...line, points },
    ];
    expect(await draftStrokes(3)).toEqual(both);
    await keep("kept filled");
    expect(await pixelsApart("dragged filled", "kept filled")).toBe(0);
    for (const [theme, name] of [
      ["obsidian", "dark"],
      ["moonstone", "light"],
    ] as const) {
      await useTheme(theme);
      await saveScreenshot(`rectangle-${name}`, browser.$(".inkline-editor"));
    }

    // One Undo takes back its line and its fill.
    await browser.keys(["Control", "z"]);
    expect(await draftStrokes(1)).toEqual([unfilled]);
    await browser.keys(["Control", "Shift", "z"]);
    expect(await draftStrokes(3)).toEqual(both);

    await save();
    const shown = await savedRectangles();
    console.log("Rectangles", JSON.stringify(shown));
    expect(shown).toHaveLength(2);
    for (const { past, corners } of shown) {
      for (const reach of past) expect(Math.abs(reach - 12)).toBeLessThan(0.1);
      expect(corners).toBe(255);
    }
    // The line alone leaves the box less half the brush at each side.
    const hole = 7 * grid.spacing - 24;
    expect(Math.abs((shown[0]?.bare ?? 0) - hole)).toBeLessThan(0.2);
    expect(shown[1]?.bare).toBe(0);
  });

  it("draws a square while Shift is held, and a line with square ends along a row", async function () {
    await openOnGrid();
    await browser.$('[data-inkline-button="rectangle"]').click();
    expect(await pressed("rectangle")).toBe("true");
    const from = dot(10, 4);
    await drawHoldingShift([beside(from), beside(dot(15, 6))]);
    const [square] = await draftStrokes(1);
    // From the dot pressed, as wide and as tall as the box's longer side.
    const side = 5 * grid.spacing;
    expect(square).toMatchObject({
      kind: "polygon",
      points: rectangle(from, [from[0] + side, from[1] + side]),
    });

    const [start, end] = [dot(24, 7), dot(32, 7)];
    await dragKeeping(beside(start), beside(end), "line dragged");
    const [, line] = await draftStrokes(2);
    expect(line).toMatchObject({
      kind: "polygon",
      points: inUnits(start, end),
    });
    await keep("line kept");
    expect(await pixelsApart("line dragged", "line kept")).toBe(0);
    await saveScreenshot("rectangle-square", browser.$(".inkline-editor"));

    // R again keeps Rectangle, and D draws freehand.
    await browser.keys("r");
    expect(await pressed("rectangle")).toBe("true");
    await browser.keys("d");
    expect(await pressed("rectangle")).toBe("false");
    await draw([beside(dot(24, 9)), beside(dot(28, 10)), beside(dot(32, 9))]);
    const [, , free] = await draftStrokes(3);
    expect(free).not.toHaveProperty("kind");
  });
});
