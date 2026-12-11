// The drawing area is as wide as the editor (#687), so it shows more of the
// drawing to either side of where a new one starts: strokes there, some of
// them left of the drawing's own start, save and come back as any others do,
// and a drawing stays in view when the editor narrows.

import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";
import { newCenter } from "../../../src/editor/ink-view.ts";
import { unitsPerPixel } from "../../../src/format/record.ts";
import { loadModules } from "../support/browser.ts";
import { clickTop } from "../support/dialogs.ts";
import { areaShown, expectScale, inkAcross } from "../support/drawing-area.ts";
import { editFile, insert, save } from "../support/editing.ts";
import {
  draw,
  settledSurface,
  storedDrafts,
  waitForStatus,
} from "../support/editor.ts";
import {
  openFullEditor,
  restoreWindow,
  setWindowSize,
} from "../support/room.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";
import { createSymbol, recordOf } from "../support/vault-files.ts";
import { framesDrawn } from "../support/waits.ts";

/** What these tests read of a stroke. */
interface Drawn {
  readonly points: readonly number[];
}

/** Strokes at the drawing area's left and right ends, for {@link draw}. */
const ends = [
  [
    [0.02, 0.4],
    [0.06, 0.6],
  ],
  [
    [0.94, 0.4],
    [0.98, 0.6],
  ],
] as const;

/** Draws {@link ends}, and returns the draft's strokes, the two of them last. */
async function drawEnds(): Promise<readonly Drawn[]> {
  const before = (await storedDrafts())[0]?.strokes.length ?? 0;
  for (const [index, line] of ends.entries()) {
    await draw(line);
    await browser.waitUntil(
      async () =>
        ((await storedDrafts())[0]?.strokes.length ?? 0) > before + index,
    );
  }
  return (await storedDrafts())[0]?.strokes ?? [];
}

/**
 * Moves a new drawing's view along, so that its left end shows what is left of
 * where the drawing starts, and returns the document x in its middle.
 */
async function moveLeft(): Promise<number> {
  await settledSurface();
  const { across } = await areaShown();
  await browser.keys("ArrowLeft");
  await framesDrawn();
  return newCenter - across / 4;
}

/** A stroke's first x, in document pixels. */
function startOf(stroke: Drawn | undefined): number {
  return (stroke?.points[0] ?? Number.NaN) / unitsPerPixel;
}

/** The strokes of the ink at `path`. */
async function savedStrokes(path: string): Promise<readonly Drawn[]> {
  return (JSON.parse(await recordOf(path)) as { strokes: Drawn[] }).strokes;
}

/** Strokes' points, as far across from the first stroke's start as they are. */
function shape(strokes: readonly Drawn[]): number[][] {
  const from = strokes[0]?.points[0] ?? 0;
  return strokes.map(({ points }) =>
    points.map((at, index) => (index % 2 === 0 ? at - from : at)),
  );
}

/** Where the ink shown is across, in document pixels of a view about `middle`. */
async function inkShown(
  middle = newCenter,
): Promise<{ left: number; right: number }> {
  await settledSurface();
  await framesDrawn();
  const ink = await inkAcross();
  if (ink === undefined) throw new Error("no ink shown");
  const { left, across } = await areaShown(middle);
  return { left: left + ink.left * across, right: left + ink.right * across };
}

describe("A drawing area as wide as the editor", function () {
  before(async function () {
    await loadModules();
  });

  beforeEach(async function () {
    await startOver();
  });

  afterEach(async function () {
    await restoreWindow();
  });

  it("saves and reopens strokes drawn at both its ends", async function () {
    await insert();
    await expectScale("usual");
    const middle = await moveLeft();
    const { left, across } = await areaShown(middle);
    const drawn = await drawEnds();
    await saveScreenshot("drawing-area-ends", browser.$(".inkline-editor"));
    const [first, last] = drawn;
    // To the whole CSS pixel the pointer is on.
    expect(
      Math.abs(startOf(first) - (left + 0.02 * across)),
    ).toBeLessThanOrEqual(2);
    expect(
      Math.abs(startOf(last) - (left + 0.94 * across)),
    ).toBeLessThanOrEqual(2);
    // Left of where the drawing starts.
    expect(startOf(first)).toBeLessThan(0);
    await save();
    const saved = await savedStrokes("001.ink.png");
    expect(saved).toHaveLength(2);
    expect(shape(saved)).toEqual(shape(drawn));
    // Cropped to its ink, as ever.
    expect(startOf(saved[0])).toBeGreaterThanOrEqual(0);

    await editFile("001.ink.png");
    await browser.keys(["Shift", "g"]);
    await framesDrawn();
    const ink = await inkAcross();
    expect(ink?.left).toBeGreaterThan(0);
    expect(ink?.right).toBeLessThan(1);
    // Drawn on again there, where a view about the drawing's own middle
    // starts left of it too.
    await drawEnds();
    await save();
    expect(await savedStrokes("001.ink.png")).toHaveLength(4);
  });

  it("restores strokes at both its ends from a draft", async function () {
    await createSymbol("one.ink.png");
    await editFile("one.ink.png");
    await settledSurface();
    const drawn = await drawEnds();
    expect(startOf(drawn[1])).toBeLessThan(0);
    await obsidianPage.disablePlugin("inkline");
    await obsidianPage.enablePlugin("inkline");
    await loadModules();
    await editFile("one.ink.png");
    await clickTop("Restore");
    await settledSurface();
    await browser.keys(["Shift", "g"]);
    await framesDrawn();
    const ink = await inkAcross();
    expect(ink?.left).toBeGreaterThan(0);
    expect(ink?.right).toBeLessThan(1);
    await save();
    expect(shape(await savedStrokes("one.ink.png"))).toEqual(shape(drawn));
  });

  it("shows a drawing in its middle where a narrower editor would miss it", async function () {
    await insert();
    await browser.keys(["Shift", "g"]);
    const middle = await moveLeft();
    const [line] = ends;
    await draw(line);
    const before = await inkShown(middle);
    expect(before.right).toBeLessThan(0);
    await setWindowSize({ width: 600 });
    await expectScale("usual");
    const ink = await inkAcross();
    if (ink === undefined) throw new Error("no ink shown");
    const { across } = await areaShown();
    expect(
      Math.abs((ink.left + ink.right) / 2 - 0.5) * across,
    ).toBeLessThanOrEqual(2);
  });

  it("keeps the middle of the view where a narrower editor still shows the drawing", async function () {
    await insert();
    await browser.keys(["Shift", "g"]);
    await draw([
      [0.4, 0.4],
      [0.45, 0.6],
    ]);
    const before = await inkShown();
    await setWindowSize({ width: 600 });
    await expectScale("usual");
    const after = await inkShown();
    expect(Math.abs(after.left - before.left)).toBeLessThanOrEqual(2);
    expect(Math.abs(after.right - before.right)).toBeLessThanOrEqual(2);
  });

  it("keeps the full editor's view while its tab is behind another", async function () {
    await createSymbol("one.ink.png");
    await openFullEditor("one.ink.png");
    await settledSurface();
    await browser.keys(["Shift", "g"]);
    await browser.keys("z");
    await waitForStatus("Zoomed in");
    await browser.keys("ArrowRight");
    await settledSurface();
    await framesDrawn();
    const before = await inkAcross();
    expect(before).toBeDefined();
    await browser.executeObsidian(async ({ app }) => {
      const file = app.vault.getFileByPath("Editor.md");
      if (file === null) throw new Error("no note");
      await app.workspace.getLeaf("tab").openFile(file);
    });
    await framesDrawn();
    await browser.executeObsidian(async ({ app }) => {
      const [leaf] = app.workspace.getLeavesOfType("inkline-ink-editor");
      if (leaf === undefined) throw new Error("no full editor");
      await app.workspace.revealLeaf(leaf);
    });
    await settledSurface();
    await framesDrawn();
    expect(await inkAcross()).toEqual(before);
  });
});
