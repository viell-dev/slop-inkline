import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";
import { unitsPerPixel, type Stroke } from "../../../src/format/record.ts";
import { lineBox } from "../../../src/ink/geometry.ts";
import { defaultSettings, type Settings } from "../../../src/settings.ts";
import { loadModules } from "../support/browser.ts";
import { clickTop } from "../support/dialogs.ts";
import {
  editFile,
  inklineOn,
  insert,
  pressed,
  turnOnGrid,
  waitClosed,
  zigzag,
} from "../support/editing.ts";
import {
  clickEach,
  draw,
  settledSurface,
  storedDrafts,
  waitForEditor,
  waitForStatus,
} from "../support/editor.ts";
import { undoStubs } from "../support/faults.ts";
import {
  dotsShown,
  type DotsShown,
  editorGrid,
  settledDots,
} from "../support/grid.ts";
import { openAtMarker } from "../support/notes.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";
import { recordOf } from "../support/vault-files.ts";

/** The distance from `value` to the nearest of `values`. */
function offBy(values: readonly number[], value: number): number {
  return Math.min(...values.map((other) => Math.abs(other - value)));
}

/** How many of `rows` lie strictly between `from` and `to`, a pixel inside. */
function rowsBetween(rows: readonly number[], from: number, to: number) {
  const [top, bottom] = from < to ? [from, to] : [to, from];
  return rows.filter((row) => row > top + 1 && row < bottom - 1).length;
}

/** Whether a test has stored settings of its own. */
let settingsStored = false;

/** Starts Inkline again with its settings stored as `changes` say. */
async function storeSettings(changes: Partial<Settings>): Promise<void> {
  settingsStored = true;
  await obsidianPage.disablePlugin("inkline");
  await browser.executeObsidian(
    async ({ app }, settings) => {
      await app.vault.adapter.write(
        `${app.vault.configDir}/plugins/inkline/data.json`,
        JSON.stringify(settings),
      );
    },
    { ...defaultSettings, ...changes },
  );
  await obsidianPage.enablePlugin("inkline");
  await loadModules();
}

/**
 * Opens the editor for a new symbol with the grid shown, Snap on, and the
 * guides hidden, and waits for its dots.
 */
async function openWithGrid(): Promise<DotsShown> {
  await openAtMarker("Editor.md", "HERE");
  await browser.executeObsidianCommand("inkline:insert-symbol");
  await waitForEditor();
  await settledSurface();
  await turnOnGrid();
  await browser.keys(["Shift", "g"]);
  return settledDots();
}

/** The gaps between neighbouring `values`. */
function steps(values: readonly number[]): number[] {
  return values.slice(1).map((value, index) => value - (values[index] ?? 0));
}

/**
 * Taps at a fraction of the drawing area, and returns where the dot went.
 */
async function tap(x: number, y: number): Promise<{ x: number; y: number }> {
  const before = (await storedDrafts())[0]?.strokes.length ?? 0;
  await clickEach([x, y]);
  await browser.waitUntil(
    async () => ((await storedDrafts())[0]?.strokes.length ?? 0) > before,
  );
  const points = (await storedDrafts())[0]?.strokes.at(-1)?.points ?? [];
  return {
    x: (points[0] ?? 0) / unitsPerPixel,
    y: (points[1] ?? 0) / unitsPerPixel,
  };
}

/** Turns Snap on or off with its key, and waits for its button to say so. */
async function snapTo(on: boolean): Promise<void> {
  await browser.keys("s");
  await browser.waitUntil(async () => (await pressed("snap")) === String(on));
}

async function zoom(status: "Zoomed in" | "Zoomed out"): Promise<DotsShown> {
  await browser.keys("z");
  await waitForStatus(status);
  return settledDots();
}

/** Where a new symbol's surface starts, as it shows `across`. */
function leftOf(across: number, moved = 0): number {
  return Math.round(288 + moved - across / 2);
}

/** A document point as fractions of a surface starting at `left`. */
function fractions(
  shown: DotsShown,
  left: number,
  x: number,
  y: number,
): readonly [number, number] {
  return [(x - left) / shown.across, y / lineBox.height];
}

before(async function () {
  await loadModules();
});
beforeEach(async function () {
  await startOver();
});

describe("The editor", function () {
  // A draft-restore test can fail with Inkline still off.
  afterEach(async function () {
    await undoStubs();
    if (!(await inklineOn())) {
      await obsidianPage.enablePlugin("inkline");
      await loadModules();
    }
  });

  it("keeps a tap on the grid a dot, and the grid in place through a save", async function () {
    await insert();
    await settledSurface();
    await turnOnGrid();
    await clickEach([0.31, 0.27]);
    await browser.waitUntil(async () => (await storedDrafts()).length === 1);
    // One point: no spur out to where the pointer was and back.
    expect((await storedDrafts())[0]?.strokes[0]?.points).toHaveLength(2);
    await browser.keys(["Control", "s"]);
    await waitForStatus("Saved");
    // The same place on screen, after the save moved the drawing.
    await clickEach([0.31, 0.27]);
    await browser.waitUntil(
      async () => (await storedDrafts())[0]?.strokes.length === 2,
    );
    const [first, second] = (await storedDrafts())[0]?.strokes ?? [];
    expect(second?.points).toEqual(first?.points);
  });

  it("lines the grid up with a reopened symbol's strokes", async function () {
    await insert();
    // Drawn before the grid is shown, so off it.
    await draw(zigzag);
    await settledSurface();
    await turnOnGrid();
    await clickEach([0.62, 0.27]);
    await clickEach([0.7, 0.6]);
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    await editFile("001.ink.png");
    await settledSurface();
    await turnOnGrid();
    await clickEach([0.33, 0.45]);
    await saveScreenshot("editor-grid");
    const spacing = Math.round((await editorGrid()).spacing * unitsPerPixel);
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    const { strokes } = JSON.parse(await recordOf("001.ink.png")) as {
      strokes: { points: number[] }[];
    };
    // Where each stroke drawn on the grid lies within a spacing, in units.
    const columns = strokes
      .slice(1)
      .map(
        (stroke) => (((stroke.points[0] ?? 0) % spacing) + spacing) % spacing,
      );
    expect(columns).toHaveLength(3);
    expect(new Set(columns).size).toBe(1);
  });

  it("restores a draft with the grid it was drawn on, and undoes that too", async function () {
    await insert();
    // Freehand, and saved: the file alone suggests another grid.
    await draw(zigzag);
    await browser.keys(["Control", "s"]);
    await waitForStatus("Saved");
    await turnOnGrid();
    // One tap, which the zigzag's two ends outvote.
    await clickEach([0.62, 0.27]);
    await browser.waitUntil(
      async () => (await storedDrafts())[0]?.strokes.length === 2,
    );
    await obsidianPage.disablePlugin("inkline");
    await obsidianPage.enablePlugin("inkline");
    await loadModules();
    await editFile("001.ink.png");
    await clickTop("Restore");
    await settledSurface();
    await turnOnGrid();
    await clickEach([0.33, 0.45]);
    await browser.waitUntil(
      async () => (await storedDrafts())[0]?.strokes.length === 3,
    );
    // Where a stroke starts within a spacing, in units.
    const spacing = Math.round((await editorGrid()).spacing * unitsPerPixel);
    const column = (stroke: { points: readonly number[] } | undefined) =>
      (((stroke?.points[0] ?? 0) % spacing) + spacing) % spacing;
    const restored = (await storedDrafts())[0]?.strokes ?? [];
    expect(column(restored[2])).toBe(column(restored[1]));
    // Undoing the tap and the restore leaves the file, and the grid its
    // strokes suggest: through the zigzag's start.
    await browser.keys(["Control", "z"]);
    await browser.keys(["Control", "z"]);
    await browser.waitUntil(async () => (await storedDrafts()).length === 0);
    await clickEach([0.33, 0.45]);
    await browser.waitUntil(
      async () => (await storedDrafts())[0]?.strokes.length === 2,
    );
    const [start, tap] = (await storedDrafts())[0]?.strokes ?? [];
    expect(column(tap)).toBe(column(start));
    expect(column(tap)).not.toBe(column(restored[1]));
  });
});

describe("Grid", function () {
  afterEach(async function () {
    // Each test starts with the default settings, which only a test that
    // stores others needs Inkline started again for.
    if (!settingsStored) return;
    await startOver();
    await storeSettings({});
    settingsStored = false;
  });

  it("puts a row of dots on each font line, 5 cells across the x-height", async function () {
    const shown = await openWithGrid();
    await saveScreenshot("grid-default");
    console.log("Grid", JSON.stringify(shown));
    const tolerance = 1 / shown.factor;
    // Every line the font has in the line box, by name.
    const off = Object.entries(shown.lines).map(
      ([name, y]) => [name, offBy(shown.rows, y) <= tolerance] as const,
    );
    expect(off.length).toBeGreaterThanOrEqual(4);
    expect(off).toEqual(off.map(([name]) => [name, true]));
    const xHeight = shown.lines["x-height"] ?? 0;
    expect(rowsBetween(shown.rows, lineBox.baseline, xHeight)).toBe(4);
    // Columns are as far apart as the x-height's rows.
    const cell = (lineBox.baseline - xHeight) / 5;
    const columnSteps = shown.columns
      .slice(1)
      .map((x, index) => x - (shown.columns[index] ?? 0));
    for (const step of columnSteps) {
      expect(Math.abs(step - cell)).toBeLessThanOrEqual(tolerance);
    }
  });

  it("takes the cells across the x-height from the settings", async function () {
    await storeSettings({ gridCells: 8 });
    const shown = await openWithGrid();
    const xHeight = shown.lines["x-height"] ?? 0;
    expect(rowsBetween(shown.rows, lineBox.baseline, xHeight)).toBe(7);
    expect(offBy(shown.rows, xHeight)).toBeLessThanOrEqual(1 / shown.factor);
  });

  it("follows only the lines the settings choose: the baseline alone gives even rows", async function () {
    await storeSettings({
      ascenderGuide: false,
      capHeightGuide: false,
      xHeightGuide: false,
      baselineGuide: false,
      descenderGuide: false,
    });
    const shown = await openWithGrid();
    await saveScreenshot("grid-baseline-only");
    const tolerance = 1 / shown.factor;
    expect(offBy(shown.rows, lineBox.baseline)).toBeLessThanOrEqual(tolerance);
    const steps = shown.rows
      .slice(1)
      .map((y, index) => y - (shown.rows[index] ?? 0));
    const cell = (lineBox.baseline - (shown.lines["x-height"] ?? 0)) / 5;
    for (const step of steps) {
      expect(Math.abs(step - cell)).toBeLessThanOrEqual(tolerance);
    }
  });

  it("snaps strokes' ends to the dots it shows, with the guides hidden or shown", async function () {
    const shown = await openWithGrid();
    await draw([
      [0.31, 0.27],
      [0.52, 0.41],
      [0.69, 0.73],
    ]);
    await browser.waitUntil(async () => (await storedDrafts()).length === 1);
    const points = (await storedDrafts())[0]?.strokes[0]?.points ?? [];
    const tolerance = 1 / shown.factor;
    for (const [x, y] of [
      [points[0], points[1]],
      [points.at(-2), points.at(-1)],
    ] as const) {
      const column = (x ?? 0) / unitsPerPixel - leftOf(shown.across);
      expect(offBy(shown.columns, column)).toBeLessThan(tolerance);
      expect(offBy(shown.rows, (y ?? 0) / unitsPerPixel)).toBeLessThan(
        tolerance,
      );
    }
    // Showing the guides leaves the grid where it was.
    await browser.keys(["Shift", "g"]);
    await clickEach([0.31, 0.27]);
    await browser.waitUntil(
      async () => (await storedDrafts())[0]?.strokes.length === 2,
    );
    const dot = (await storedDrafts())[0]?.strokes[1]?.points;
    expect(dot).toEqual(points.slice(0, 2));
  });

  it("has twice the cells in Zoom, on the usual grid's points, and leaves that in place", async function () {
    const usual = await openWithGrid();
    const { spacing, rows } = await editorGrid();
    const xHeight = usual.lines["x-height"] ?? 0;
    expect(rowsBetween(usual.rows, lineBox.baseline, xHeight)).toBe(4);

    // A save moves the drawing, and with it the columns, here to 9 pixels or
    // so past one, as this freehand stroke's round start, 6 pixels wide, lies
    // a pixel to the left of a column: at least half a spacing in any text
    // font, where strokes drawn in Zoom could take them back by the finer
    // spacing, half a cell.
    const usualLeft = leftOf(usual.across);
    const edge =
      Math.round((usualLeft + 0.45 * usual.across) / spacing) * spacing;
    await snapTo(false);
    await draw([
      [(edge + 5 - usualLeft) / usual.across, 0.5],
      [0.55, 0.5],
    ]);
    await browser.waitUntil(async () => (await storedDrafts()).length === 1);
    const drawn = (await storedDrafts())[0]?.strokes[0]?.points[0] ?? 0;
    await browser.keys(["Control", "s"]);
    await waitForStatus("Saved");
    const record = JSON.parse(await recordOf("001.ink.png")) as {
      strokes: Stroke[];
    };
    const moved = ((record.strokes[0]?.points[0] ?? 0) - drawn) / unitsPerPixel;
    const origin = ((moved % spacing) + spacing) % spacing;
    console.log("Moved by", moved, "columns through", origin, "of", spacing);
    expect(origin).toBeGreaterThanOrEqual(spacing / 2);

    const zoomed = await zoom("Zoomed in");
    await saveScreenshot("grid-zoom");
    console.log("Zoomed grid", JSON.stringify(zoomed));
    const tolerance = 1 / zoomed.factor;
    expect(rowsBetween(zoomed.rows, lineBox.baseline, xHeight)).toBe(9);
    for (const step of steps(zoomed.columns)) {
      expect(Math.abs(step - spacing / 2)).toBeLessThanOrEqual(tolerance);
    }
    // Every point of the usual grid in view is a point shown.
    for (const y of rows) {
      expect(offBy(zoomed.rows, y)).toBeLessThanOrEqual(tolerance);
    }
    const left = leftOf(zoomed.across, moved);
    const first = origin + Math.ceil((left - origin) / spacing) * spacing;
    for (let x = first; x <= left + zoomed.across; x += spacing) {
      expect(offBy(zoomed.columns, x - left)).toBeLessThanOrEqual(tolerance);
    }

    // A stroke ends on a point of the finer grid alone, off the usual grid.
    await snapTo(true);
    const row = rows.findIndex((y) => y >= 60);
    const fineX =
      first +
      Math.round((0.35 * zoomed.across) / spacing) * spacing +
      spacing / 2;
    const fineY = ((rows[row] ?? 0) + (rows[row + 1] ?? 0)) / 2;
    await draw([[0.2, 0.3], fractions(zoomed, left, fineX, fineY)]);
    await browser.waitUntil(
      async () => (await storedDrafts())[0]?.strokes.length === 2,
    );
    const points = (await storedDrafts())[0]?.strokes[1]?.points ?? [];
    expect(points.slice(-2)).toEqual([
      fineX * unitsPerPixel,
      Math.round(fineY * unitsPerPixel),
    ]);
    const start = (points[0] ?? 0) / unitsPerPixel;
    expect(Number.isInteger((start - origin) / (spacing / 2))).toBe(true);

    // A point of the usual grid is still a point.
    const usualX =
      first + Math.round((0.65 * zoomed.across) / spacing) * spacing;
    const usualY = rows[row] ?? 0;
    expect(await tap(...fractions(zoomed, left, usualX, usualY))).toEqual({
      x: usualX,
      y: Math.round(usualY * unitsPerPixel) / unitsPerPixel,
    });

    // Zoomed out, the grid is where it was, and it is after a save, which
    // this stroke further left makes move the drawing, while zoomed.
    let back = await zoom("Zoomed out");
    await saveScreenshot("grid-zoomed-out");
    expect(back.columns).toEqual(usual.columns);
    expect(back.rows).toEqual(usual.rows);
    await zoom("Zoomed in");
    await draw([
      [0.05, 0.3],
      [0.1, 0.3],
    ]);
    await browser.keys(["Control", "s"]);
    await waitForStatus("Saved");
    back = await zoom("Zoomed out");
    expect(back.columns).toEqual(usual.columns);
    expect(back.rows).toEqual(usual.rows);
  });

  it("keeps a polygon on the grid it started on when Zoom changes, until it ends", async function () {
    const usual = await openWithGrid();
    const { spacing, rows } = await editorGrid();
    const xHeight = usual.lines["x-height"] ?? 0;
    await browser.keys("l");
    await clickEach([0.4, 0.3]);
    const held = await zoom("Zoomed in");
    expect(rowsBetween(held.rows, lineBox.baseline, xHeight)).toBe(4);
    // A click where the finer grid would have a point of its own.
    const left = leftOf(held.across);
    const row = rows.findIndex((y) => y >= 100);
    const x =
      (Math.round((left + 0.6 * held.across) / spacing) + 0.5) * spacing;
    const y = ((rows[row] ?? 0) + (rows[row + 1] ?? 0)) / 2;
    await clickEach(fractions(held, left, x, y));
    await browser.keys("Enter");
    await browser.waitUntil(
      async () => (await storedDrafts())[0]?.strokes.length === 1,
    );
    const corners = (await storedDrafts())[0]?.strokes[0]?.points ?? [];
    expect(corners).toHaveLength(4);
    const units = rows.map((value) => Math.round(value * unitsPerPixel));
    for (const [index, value] of corners.entries()) {
      if (index % 2 === 0) expect(value % (spacing * unitsPerPixel)).toBe(0);
      else expect(units).toContain(value);
    }
    // Once it has ended, the grid is the finer one.
    await browser.waitUntil(
      async () =>
        rowsBetween((await dotsShown()).rows, lineBox.baseline, xHeight) === 9,
    );
  });
});
