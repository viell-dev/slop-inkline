// Both editors fit the drawing area to the room they have: it is as wide as
// that room, and shows a symbol's image at its own size, or twice that with
// Zoom (#687). In a short window or pane, and in a split stacked top and
// bottom, it is shorter, so that the editor needs no scrolling, until the
// controls themselves are taller than the room (#674). Pointer alignment at
// these sizes is in pointer-alignment.e2e.ts.

import { browser, expect } from "@wdio/globals";
import { lineBox } from "../../../src/ink/geometry.ts";
import { loadModules } from "../support/browser.ts";
import {
  chooseTool,
  createSymbol,
  startOver,
  storedDrafts,
  waitForStatus,
} from "../support/editor.ts";
import { expectSize } from "../support/drawing-area.ts";
import { insert } from "../support/editing.ts";
import {
  openFullEditor,
  restoreWindow,
  room,
  rooms,
  setWindowHeight,
  setWindowSize,
  shortenWindow,
  splitBelow,
  type Room,
} from "../support/room.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { pastePicture, waitForPicture } from "../support/tracing.ts";

/**
 * Checks that the editor needs no scrolling and shows its whole drawing
 * area, with a whole pixel for rounding.
 */
function fits(shown: Room): void {
  expect({ overflow: shown.overflow, scrolls: shown.overflow > 1 }).toEqual({
    overflow: shown.overflow,
    scrolls: false,
  });
  expect(shown.surface.top).toBeGreaterThanOrEqual(shown.frame.top);
  expect(shown.surface.bottom).toBeLessThanOrEqual(shown.frame.bottom + 0.5);
}

/** Checks that `short` shows the drawing area as wide as `usual`, and shorter. */
function shortened(usual: Room, short: Room): void {
  expect(short.surface.height).toBeLessThan(usual.surface.height - 1);
  expect(Math.abs(short.surface.width - usual.surface.width)).toBeLessThan(1);
}

/** Checks that `again` shows the drawing area at the size `usual` does. */
function same(usual: Room, again: Room): void {
  const { width, height } = usual.surface;
  expect(Math.abs(again.surface.width - width)).toBeLessThan(1);
  expect(Math.abs(again.surface.height - height)).toBeLessThan(1);
}

/** Opens the quick editor for a new symbol, or the full editor for one. */
async function openIn(editor: "quick" | "full"): Promise<void> {
  if (editor === "quick") await insert();
  else await openFullEditor("one.ink.png");
}

/**
 * Draws a stroke across the middle of the only drawing area, and returns how
 * many strokes its draft then has.
 */
async function strokeAcross(): Promise<number> {
  const canvas = browser.$(".inkline-editor .inkline-surface");
  const { width } = await canvas.getSize();
  await browser
    .action("pointer", { parameters: { pointerType: "mouse" } })
    .move({ origin: canvas, x: Math.round(-0.3 * width), y: 0 })
    .down()
    .move({ origin: canvas, x: Math.round(0.3 * width), y: 0, duration: 20 })
    .up()
    .perform();
  await browser.waitUntil(
    async () => ((await storedDrafts())[0]?.strokes.length ?? 0) > 0,
  );
  return (await storedDrafts())[0]?.strokes.length ?? 0;
}

describe("The drawing area's size", function () {
  before(async function () {
    await loadModules();
  });

  beforeEach(async function () {
    await startOver();
    await createSymbol("one.ink.png", [400]);
    await createSymbol("two.ink.png", [200, 800]);
  });

  afterEach(async function () {
    await restoreWindow();
  });

  for (const editor of ["quick", "full"] as const) {
    it(`fits the ${editor} editor to a short window, and back as it grows`, async function () {
      await openIn(editor);
      const usual = await expectSize("most", false);
      fits(usual);
      await shortenWindow();
      const short = await expectSize("height", false);
      await saveScreenshot(`fit-height-${editor}-short`);
      fits(short);
      shortened(usual, short);
      // The full editor's ink has a stroke of its own.
      expect(await strokeAcross()).toBe(editor === "quick" ? 1 : 2);
      await restoreWindow();
      same(usual, await room());
    });

    it(`fits the ${editor} editor to a wide window and a narrow one, and back`, async function () {
      await openIn(editor);
      const usual = await room();
      await setWindowSize({ width: 2400 });
      const wide = await expectSize("most", false);
      await saveScreenshot(`fit-width-${editor}-2400`);
      fits(wide);
      // Wider makes it no taller.
      expect(wide.surface.width).toBeGreaterThanOrEqual(usual.surface.width);
      expect(wide.surface.height).toBe(usual.surface.height);
      await setWindowSize({ width: 600 });
      const narrow = await expectSize("width", false);
      await saveScreenshot(`fit-width-${editor}-600`);
      expect(narrow.surface.width).toBeLessThan(usual.surface.width);
      await restoreWindow();
      same(usual, await room());
    });

    it(`keeps Zoom within a short window, and the usual view after it, in the ${editor} editor`, async function () {
      await openIn(editor);
      await setWindowHeight(600);
      const usual = await expectSize("most", false);
      await browser.keys("z");
      await waitForStatus("Zoomed in");
      const zoomed = await expectSize("height", true);
      await saveScreenshot(`fit-height-${editor}-600-zoomed`);
      fits(zoomed);
      // Larger than the usual view, by as much as the room has left once the
      // row of its scroll bar has the height it takes.
      expect(zoomed.scrollBar).toBeGreaterThan(0);
      expect(zoomed.surface.height).toBeGreaterThan(usual.surface.height + 10);
      await restoreWindow();
      await expectSize("most", true);
      await setWindowHeight(600);
      await browser.keys("z");
      await waitForStatus("Zoomed out");
      same(usual, await room());
    });
  }

  it("fits two full editors stacked top and bottom", async function () {
    await openFullEditor("one.ink.png");
    const alone = await room();
    await splitBelow();
    await openFullEditor("two.ink.png");
    const stacked = await rooms();
    await saveScreenshot("fit-height-stacked");
    expect(stacked).toHaveLength(2);
    for (const shown of stacked) {
      fits(shown);
      expect(Math.abs(shown.surface.width - alone.surface.width)).toBeLessThan(
        1,
      );
    }
  });

  // A row of controls that opens above the drawing area takes room from it.
  for (const editor of ["quick", "full"] as const) {
    it(`keeps to a short window as Trace's rows open and close, in the ${editor} editor`, async function () {
      await openIn(editor);
      await pastePicture("red");
      await waitForPicture((box) => box !== undefined);
      await chooseTool("trace");
      const usual = await room();
      for (const { key, row } of [
        { key: "m", row: ".inkline-picture-arrows" },
        { key: "i", row: ".inkline-convert" },
      ]) {
        const shown = browser.$(`.inkline-editor ${row}`);
        await browser.keys(key);
        await shown.waitForDisplayed();
        // A window just too short for the row and the usual view.
        await shortenWindow();
        const short = await room();
        await saveScreenshot(`fit-height-${editor}-row-${key}`);
        fits(short);
        shortened(usual, short);
        // Make ink's slider has the focus, which its keys go to.
        if (key === "m") await browser.keys(key);
        else await browser.$('[data-inkline-button="cancel"]').click();
        await shown.waitForDisplayed({ reverse: true });
        const closed = await room();
        fits(closed);
        expect(closed.surface.height).toBeGreaterThan(short.surface.height + 1);
        await restoreWindow();
        same(usual, await room());
      }
    });
  }

  it("sizes the view within its height limit, in whole device pixels", async function () {
    const sized = await browser.execute(() => {
      const results = [];
      for (const ratio of [1, 1.25, 1.5, 2]) {
        for (const limit of [97.3, 180, 250.6]) {
          const canvas = createEl("canvas");
          const view = new window.inklineTest.view.InkView(canvas);
          view.heightLimit = limit;
          view.resize(1200, ratio);
          const usual = { columns: canvas.width, rows: canvas.height };
          view.magnified = true;
          view.resize(1200, ratio);
          results.push({
            ratio,
            limit,
            usual,
            zoomed: { columns: canvas.width, rows: canvas.height },
          });
        }
      }
      return results;
    });
    for (const { ratio, limit, usual, zoomed } of sized) {
      for (const [view, tallest] of [
        [usual, lineBox.height],
        [zoomed, 2 * lineBox.height],
      ] as const) {
        // The room's whole width, however short it is.
        expect(view.columns).toBe(Math.floor(1200 * ratio + 1 / 64));
        // As tall as the limit, to half a device pixel of rounding, or as
        // the view is at most.
        const most = Math.min(limit, tallest);
        expect(Math.abs(view.rows / ratio - most)).toBeLessThanOrEqual(
          0.5 / ratio + 1e-9,
        );
      }
    }
  });

  for (const editor of ["quick", "full"] as const) {
    it(`scrolls the ${editor} editor only once its controls are taller than the room`, async function () {
      await openIn(editor);
      await setWindowHeight(320);
      const tiny = await room();
      await saveScreenshot(`fit-height-${editor}-320`);
      // The drawing area stops shrinking where the tool column beside it
      // keeps the editor as tall, and the frame scrolls.
      // The limit leaves out the drawing area's border, 2 pixels, and its
      // rows round down, so it stops up to 4 pixels short of the column.
      expect(tiny.overflow).toBeGreaterThan(1);
      expect(tiny.columnBottom).toBeLessThanOrEqual(tiny.toolsBottom + 1);
      expect(tiny.columnBottom).toBeGreaterThan(tiny.toolsBottom - 4);
      // A window that shows it all, made taller by as much as the editor
      // still scrolls until it does not: a modal's most height is a share of
      // the window's, less a margin, so one step may not be enough.
      let smallest = tiny.window;
      let least = tiny;
      for (let step = 0; step < 10 && least.overflow > 1; step++) {
        smallest += Math.ceil(least.overflow) + 1;
        await setWindowHeight(smallest);
        least = await room();
      }
      console.log(`${editor} editor: no scrolling at ${String(smallest)} px`, {
        tiny,
        least,
      });
      await saveScreenshot(`fit-height-${editor}-smallest`);
      fits(least);
    });
  }
});
