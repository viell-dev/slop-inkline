// Both editors fit the drawing area to the room they have down as well as
// across: in a short window or pane, and in a split stacked top and bottom,
// the drawing area keeps its proportions and narrows, so that the editor
// needs no scrolling, until the controls themselves are taller than the room
// (#674). Pointer alignment at these sizes is in pointer-alignment.e2e.ts.

import { browser, expect } from "@wdio/globals";
import { loadModules } from "../support/browser.ts";
import {
  chooseTool,
  createSymbol,
  startOver,
  storedDrafts,
  waitForStatus,
} from "../support/editor.ts";
import { insert } from "../support/editing.ts";
import {
  openFullEditor,
  restoreWindow,
  room,
  rooms,
  setWindowHeight,
  splitBelow,
  type Room,
} from "../support/room.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { pastePicture, waitForPicture } from "../support/tracing.ts";

/** The drawing area's content box's width over its height: its 1px border. */
function proportion({ surface }: Room): number {
  return (surface.width - 2) / (surface.height - 2);
}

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

/**
 * Checks that `short` shows the drawing area as `usual` does, smaller: as
 * tall as the room allows, narrower than the box it is in, and in the same
 * proportions, to a device pixel's rounding of its height.
 */
function narrowed(usual: Room, short: Room): void {
  expect(short.surface.height).toBeLessThan(usual.surface.height - 1);
  expect(short.surface.width).toBeLessThan(short.room - 1);
  const off = proportion(short) - proportion(usual);
  // A device pixel of the height's rounding, at the shorter height.
  const allowed = (proportion(usual) * 1) / (short.surface.height - 2);
  expect({ off, within: Math.abs(off) <= allowed }).toEqual({
    off,
    within: true,
  });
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

describe("The editors' height", function () {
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

  it("fits the quick editor to a short window, and back as it grows", async function () {
    await insert();
    const usual = await room();
    fits(usual);
    await setWindowHeight(600);
    const short = await room();
    await saveScreenshot("fit-height-quick-600");
    fits(short);
    narrowed(usual, short);
    expect(await strokeAcross()).toBe(1);
    await restoreWindow();
    const again = await room();
    expect(Math.abs(again.surface.width - usual.surface.width)).toBeLessThan(1);
    expect(Math.abs(again.surface.height - usual.surface.height)).toBeLessThan(
      1,
    );
  });

  it("fits the full editor to a short pane, and back as it grows", async function () {
    await openFullEditor("one.ink.png");
    const usual = await room();
    fits(usual);
    await setWindowHeight(560);
    const short = await room();
    await saveScreenshot("fit-height-page-560");
    fits(short);
    narrowed(usual, short);
    // The ink's one stroke, and the new one.
    expect(await strokeAcross()).toBe(2);
    await restoreWindow();
    const again = await room();
    expect(Math.abs(again.surface.width - usual.surface.width)).toBeLessThan(1);
  });

  it("fits two full editors stacked top and bottom", async function () {
    await openFullEditor("one.ink.png");
    const [alone] = await rooms();
    await splitBelow();
    await openFullEditor("two.ink.png");
    const stacked = await rooms();
    await saveScreenshot("fit-height-stacked");
    expect(stacked).toHaveLength(2);
    for (const shown of stacked) {
      fits(shown);
      if (alone !== undefined) narrowed(alone, shown);
    }
  });

  it("keeps Zoom within a short window, and the usual view after it", async function () {
    await insert();
    await setWindowHeight(600);
    const short = await room();
    await browser.keys("z");
    await waitForStatus("Zoomed in");
    const zoomed = await room();
    await saveScreenshot("fit-height-quick-600-zoomed");
    fits(zoomed);
    // Magnified as far as the room allows, which is no taller than the usual
    // view here: it shows more of the drawing across instead, and gives the
    // row of its scroll bar the height it takes.
    expect(zoomed.scrollBar).toBeGreaterThan(0);
    expect(zoomed.surface.height).toBeGreaterThanOrEqual(
      short.surface.height - zoomed.scrollBar - 1,
    );
    expect(zoomed.surface.width).toBeGreaterThan(short.surface.width);
    await browser.keys("z");
    await waitForStatus("Zoomed out");
    const after = await room();
    expect(Math.abs(after.surface.width - short.surface.width)).toBeLessThan(1);
    expect(Math.abs(after.surface.height - short.surface.height)).toBeLessThan(
      1,
    );
  });

  // A row of controls that opens above the drawing area takes room from it.
  for (const editor of ["quick", "full"] as const) {
    it(`keeps to a short window as Trace's rows open and close, in the ${editor} editor`, async function () {
      if (editor === "quick") await insert();
      else await openFullEditor("one.ink.png");
      await setWindowHeight(600);
      await pastePicture("red");
      await waitForPicture((box) => box !== undefined);
      await chooseTool("trace");
      const usual = await room();
      fits(usual);
      for (const { key, row } of [
        { key: "m", row: ".inkline-picture-arrows" },
        { key: "i", row: ".inkline-convert" },
      ]) {
        const shown = browser.$(`.inkline-editor ${row}`);
        await browser.keys(key);
        await shown.waitForDisplayed();
        const short = await room();
        await saveScreenshot(`fit-height-${editor}-600-row-${key}`);
        fits(short);
        narrowed(usual, short);
        // Make ink's slider has the focus, which its keys go to.
        if (key === "m") await browser.keys(key);
        else await browser.$('[data-inkline-button="cancel"]').click();
        await shown.waitForDisplayed({ reverse: true });
        const again = await room();
        expect(
          Math.abs(again.surface.height - usual.surface.height),
        ).toBeLessThan(1);
      }
    });
  }

  it("sizes the view within its height limit, in whole device pixels and its proportions", async function () {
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
      // No taller than the limit, to half a device pixel of rounding, and
      // within a device pixel of it: the usual view narrows to fit.
      expect(usual.rows / ratio).toBeLessThanOrEqual(limit + 0.5 / ratio);
      expect(usual.rows / ratio).toBeGreaterThan(limit - 1.5 / ratio);
      // A third as tall as wide, as a new ink's usual view is, to the
      // rounding of a device pixel either way.
      expect(Math.abs(usual.columns - usual.rows * 3)).toBeLessThanOrEqual(4);
      expect(usual.columns).toBeLessThan(1200 * ratio);
      // Zoom takes the whole width at the height the limit allows.
      expect(zoomed.columns).toBe(Math.floor(1200 * ratio + 1 / 64));
      expect(Math.abs(zoomed.rows - usual.rows)).toBeLessThanOrEqual(1);
    }
  });

  for (const editor of ["quick", "full"] as const) {
    it(`scrolls the ${editor} editor only once its controls are taller than the room`, async function () {
      if (editor === "quick") await insert();
      else await openFullEditor("one.ink.png");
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
