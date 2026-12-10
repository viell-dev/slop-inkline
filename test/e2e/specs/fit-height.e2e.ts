// The drawing area's size in both editors: the usual view is always as tall
// as a symbol's image, and an editor too short for that scrolls, down to the
// smallest (#704). Zoom is up to twice that, as tall as the editor has room
// for, but never shorter than the usual view. Both are as wide as the editor,
// and the quick editor is as wide as a drawing area of 768 pixels needs, or
// as a dialog may be (#700). Pointer alignment at these sizes is in
// pointer-alignment.e2e.ts.

import { browser, expect } from "@wdio/globals";
import { scales } from "../../../src/editor/view.ts";
import { lineBox } from "../../../src/ink/geometry.ts";
import { loadModules } from "../support/browser.ts";
import { expectScale } from "../support/drawing-area.ts";
import { editFile, insert } from "../support/editing.ts";
import {
  chooseTool,
  createSymbol,
  startOver,
  storedDrafts,
  waitForStatus,
} from "../support/editor.ts";
import {
  openFullEditor,
  restoreWindow,
  room,
  rooms,
  scrollToDrawing,
  setWindowHeight,
  setWindowSize,
  splitBelow,
  tooShort,
  type Room,
} from "../support/room.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { setSetting } from "../support/settings.ts";
import { fill } from "../support/symbol-text.ts";
import { pastePicture, waitForPicture } from "../support/tracing.ts";
import { framesDrawn } from "../support/waits.ts";

/** The widest the quick editor's drawing area gets, in CSS pixels. */
const widest = 768;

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

/** Checks that `again` shows the drawing area at the size `usual` does. */
function same(usual: Room, again: Room): void {
  const { width, height } = usual.surface;
  expect(Math.abs(again.surface.width - width)).toBeLessThan(1);
  expect(Math.abs(again.surface.height - height)).toBeLessThan(1);
}

/**
 * The controls of the only editor that the keyboard does not reach, or that
 * something covers once it has: each is given the focus, as Tab gives it,
 * which scrolls it into view, and then has to be inside the editor's frame,
 * with its own middle on top there.
 */
async function outOfReach(): Promise<string[]> {
  return browser.execute(async () => {
    const editor = document.querySelector(".inkline-editor");
    if (!(editor instanceof HTMLElement)) throw new Error("no editor");
    const frame = editor.getBoundingClientRect();
    const missed: string[] = [];
    const controls = editor.querySelectorAll<HTMLElement>(
      'button, input, textarea, [tabindex="0"]',
    );
    let found = 0;
    for (const control of controls) {
      const disabled =
        control.instanceOf(HTMLButtonElement) && control.disabled;
      if (control.offsetParent === null || disabled) continue;
      found++;
      control.focus();
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const box = control.getBoundingClientRect();
      const x = (box.left + box.right) / 2;
      const y =
        (Math.max(box.top, frame.top) + Math.min(box.bottom, frame.bottom)) / 2;
      const top = document.elementFromPoint(x, y);
      if (
        document.activeElement !== control ||
        box.left < frame.left ||
        box.right > frame.right ||
        top === null ||
        !control.contains(top)
      ) {
        missed.push(
          `${control.dataset.inklineButton ?? control.className}: ${JSON.stringify(box)}, under ${top?.className ?? "nothing"}`,
        );
      }
    }
    if (found < 10) missed.push(`only ${String(found)} controls`);
    return missed;
  });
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
    // Two strokes 1,600 pixels apart, in units of a sixteenth of one.
    await createSymbol("wide.ink.png", [400, 16 * 800, 16 * 1600]);
  });

  afterEach(async function () {
    await restoreWindow();
  });

  for (const editor of ["quick", "full"] as const) {
    it(`keeps its height in the ${editor} editor in a short window, which scrolls`, async function () {
      await openIn(editor);
      const usual = await expectScale("usual");
      fits(usual);
      await saveScreenshot(`fit-height-${editor}`);
      await setWindowHeight(tooShort);
      const short = await expectScale("usual");
      await saveScreenshot(`fit-height-${editor}-short`);
      same(usual, short);
      expect(short.overflow).toBeGreaterThan(1);
      await scrollToDrawing();
      // The full editor's ink has a stroke of its own.
      expect(await strokeAcross()).toBe(editor === "quick" ? 1 : 2);
      await restoreWindow();
      same(usual, await room());
    });

    it(`keeps its height in the ${editor} editor in a wide window and a narrow one`, async function () {
      await openIn(editor);
      const usual = await room();
      for (const width of [2400, 600]) {
        await setWindowSize({ width });
        const shown = await expectScale("usual");
        await saveScreenshot(`fit-width-${editor}-${String(width)}`);
        expect(shown.surface.height).toBe(usual.surface.height);
        if (width === 600) {
          expect(shown.surface.width).toBeLessThan(usual.surface.width);
        }
      }
      await restoreWindow();
      same(usual, await room());
    });

    it(`keeps Zoom within a short window, but no shorter than the usual view, in the ${editor} editor`, async function () {
      await openIn(editor);
      await setWindowHeight(600);
      const usual = await expectScale("usual");
      await browser.keys("z");
      await waitForStatus("Zoomed in");
      fits(await expectScale("between"));
      await saveScreenshot(`fit-height-${editor}-600-zoomed`);
      await restoreWindow();
      await expectScale("zoomed");
      await setWindowHeight(tooShort);
      const short = await expectScale("usual");
      await saveScreenshot(`fit-height-${editor}-short-zoomed`);
      same(usual, short);
      expect(short.overflow).toBeGreaterThan(1);
      await restoreWindow();
      await browser.keys("z");
      await waitForStatus("Zoomed out");
      same(usual, await room());
    });

    // A row of controls that opens above a zoomed drawing area takes room
    // from it.
    it(`keeps Zoom within the window as Trace's rows open and close, in the ${editor} editor`, async function () {
      await openIn(editor);
      await pastePicture("red");
      await waitForPicture((box) => box !== undefined);
      await chooseTool("trace");
      await browser.keys("z");
      await waitForStatus("Zoomed in");
      await setWindowHeight(660);
      const usual = await room();
      fits(usual);
      for (const { key, row } of [
        { key: "m", row: ".inkline-picture-arrows" },
        { key: "i", row: ".inkline-convert" },
      ]) {
        const shown = browser.$(`.inkline-editor ${row}`);
        await browser.keys(key);
        await shown.waitForDisplayed();
        const opened = await room();
        await saveScreenshot(`fit-height-${editor}-row-${key}`);
        fits(opened);
        expect(opened.surface.height).toBeLessThan(usual.surface.height - 1);
        // Make ink's slider has the focus, which its keys go to.
        if (key === "m") await browser.keys(key);
        else await browser.$('[data-inkline-button="cancel"]').click();
        await shown.waitForDisplayed({ reverse: true });
        // Closing Make ink says so, on a line kept for it.
        same(usual, await room());
      }
    });

    // As small as a window or a pane gets: nothing is covered, and the
    // keyboard reaches every control.
    for (const labels of ["icons", "both"] as const) {
      it(`reaches every control in a tiny ${editor} editor, with ${labels}`, async function () {
        await setSetting("buttonLabels", labels);
        try {
          await openIn(editor);
          // A pane can be narrower than a dialog.
          const narrow = editor === "quick" ? 280 : 220;
          for (const { name, width, height } of [
            { name: "short", width: undefined, height: 200 },
            { name: "narrow", width: narrow, height: undefined },
            { name: "both", width: narrow, height: 200 },
          ]) {
            if (height !== undefined) await setWindowHeight(height);
            if (width !== undefined) await narrowEditor(editor, width);
            await expectScale("usual");
            await saveScreenshot(`tiny-${editor}-${labels}-${name}`);
            expect(await outOfReach()).toEqual([]);
            await narrowEditor(editor, undefined);
            await restoreWindow();
          }
        } finally {
          await setSetting("buttonLabels", "icons");
        }
      });
    }

    // Pictures for a person to look at, beside the checks above.
    it(`shows a short drawing and a wide one at the same size in the ${editor} editor`, async function () {
      for (const ink of ["two", "wide"]) {
        if (editor === "quick") await editFile(`${ink}.ink.png`);
        else await openFullEditor(`${ink}.ink.png`);
        await expectScale("usual");
        await saveScreenshot(`drawing-${editor}-${ink}`);
        await browser.keys("z");
        await waitForStatus("Zoomed in");
        await expectScale("zoomed");
        await saveScreenshot(`drawing-${editor}-${ink}-zoomed`);
        await startOver();
        await createSymbol("wide.ink.png", [400, 16 * 800, 16 * 1600]);
      }
    });
  }

  it("keeps its height in two full editors stacked top and bottom", async function () {
    await openFullEditor("one.ink.png");
    const alone = await room();
    await splitBelow();
    await openFullEditor("two.ink.png");
    const stacked = await rooms();
    await saveScreenshot("fit-height-stacked");
    expect(stacked).toHaveLength(2);
    for (const shown of stacked) same(alone, shown);
  });

  it("sizes the view in whole device pixels, the usual one whatever its limit", async function () {
    const sized = await browser.execute(() => {
      const results = [];
      for (const ratio of [1, 1.25, 1.5, 2]) {
        for (const limit of [97.3, 180, 250.6, 900]) {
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
    const least = scales.usual * lineBox.height;
    const most = scales.magnified * lineBox.height;
    for (const { ratio, limit, usual, zoomed } of sized) {
      for (const [view, tall] of [
        [usual, least],
        [zoomed, Math.max(least, Math.min(most, limit))],
      ] as const) {
        // The room's whole width, however short it is.
        expect(view.columns).toBe(Math.floor(1200 * ratio + 1 / 64));
        // To half a device pixel of rounding.
        expect(Math.abs(view.rows / ratio - tall)).toBeLessThanOrEqual(
          0.5 / ratio + 1e-9,
        );
      }
    }
  });

  for (const labels of ["icons", "text", "both"] as const) {
    it(`is at most ${String(widest)} pixels wide in the quick editor, with ${labels}`, async function () {
      await setSetting("buttonLabels", labels);
      try {
        await setWindowSize({ width: 2400 });
        await insert();
        const usual = await room();
        await saveScreenshot(`quick-width-${labels}`);
        expect(Math.abs(usual.room - widest)).toBeLessThan(0.02);
        fits(usual);
        // In the middle of the window, as ever.
        const { left, right } = await browser.execute(() => {
          const { left, right } = (
            document.querySelector(".inkline-editor") ?? document.body
          ).getBoundingClientRect();
          return { left, right };
        });
        expect(Math.abs(left + right - 2400)).toBeLessThanOrEqual(1);
        /** Checks that what is open now leaves both widths as they were. */
        const unchanged = async (what: string): Promise<void> => {
          const now = await room();
          expect({ what, width: now.width, room: now.room }).toEqual({
            what,
            width: usual.width,
            room: usual.room,
          });
        };
        await browser
          .$(".inkline-editor .inkline-name")
          .setValue("a long name ".repeat(20));
        await unchanged("a long name");
        await browser.$(".inkline-text-toggle").click();
        await browser.$(".inkline-text-strip").waitForDisplayed();
        await fill("reading", "areadingwithoutaspace".repeat(20));
        await unchanged("Readings and translations");
        await browser.$(".inkline-text-toggle").click();
        await pastePicture("red");
        await waitForPicture((box) => box !== undefined);
        await chooseTool("trace");
        await browser.keys("m");
        await unchanged("Move picture's arrows");
        await browser.keys("i");
        await browser.$(".inkline-editor .inkline-convert").waitForDisplayed();
        await unchanged("Make ink's row");
        await saveScreenshot(`quick-width-${labels}-rows`);
        await browser.$('[data-inkline-button="cancel"]').click();
        await browser.$('[data-inkline-button="help"]').click();
        await browser.$(".inkline-help").waitForDisplayed();
        await unchanged("Help");
        await browser.keys("Escape");
        await browser.keys("z");
        await waitForStatus("Zoomed in");
        await unchanged("Zoom");
        // In a window with less room, as wide as a dialog may be.
        await setWindowSize({ width: 800 });
        await framesDrawn();
        expect(Math.abs((await room()).width - 0.8 * 800)).toBeLessThan(1);
      } finally {
        await setSetting("buttonLabels", "icons");
      }
    });
  }

  it("has no limit to its width in the full editor", async function () {
    await openFullEditor("one.ink.png");
    await setWindowSize({ width: 2400 });
    expect((await room()).room).toBeGreaterThan(widest + 500);
  });
});

/**
 * Makes the only editor `width` CSS pixels wide, as a narrow pane or window
 * would, or its own width again.
 */
async function narrowEditor(
  editor: "quick" | "full",
  width: number | undefined,
): Promise<void> {
  if (editor === "quick") {
    // A dialog is 80% as wide as its window.
    if (width !== undefined) await setWindowSize({ width: width / 0.8 });
    return;
  }
  await browser.execute((wanted) => {
    const leaf = document
      .querySelector(".inkline-editor")
      ?.closest<HTMLElement>(".workspace-tabs");
    if (!leaf) throw new Error("no full editor");
    leaf.style.maxWidth = wanted === null ? "" : `${String(wanted)}px`;
  }, width ?? null);
  await framesDrawn();
}
