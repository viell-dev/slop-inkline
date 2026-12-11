// The drawing area's size in both editors: each view is as tall as the editor
// has room for, from its smallest to half as tall again, and an editor too
// short for the smallest scrolls (#704, #706). Both views are as wide as the
// editor, and the quick editor is as wide as a drawing area of 768 pixels
// needs, twice that with Zoom, or as a dialog may be (#700, #713). Pointer
// alignment at these sizes is in pointer-alignment.e2e.ts.

import { browser, expect } from "@wdio/globals";
import { roomiest, zoomScales } from "../../../src/editor/ink-view.ts";
import { lineBox } from "../../../src/ink/geometry.ts";
import { loadModules } from "../support/browser.ts";
import { areaShown, expectScale, tap } from "../support/drawing-area.ts";
import { setPageZoom } from "../support/cursor.ts";
import { editFile, insert } from "../support/editing.ts";
import {
  chooseTool,
  settledSurface,
  storedDrafts,
  waitForStatus,
} from "../support/editor.ts";
import { inWindow } from "../support/pointer.ts";
import {
  openFullEditor,
  restoreWindow,
  room,
  rooms,
  scrollToDrawing,
  setWindowHeight,
  setWindowSize,
  shorter,
  splitBelow,
  tooShort,
  type Room,
} from "../support/room.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { setSetting } from "../support/settings.ts";
import { startOver } from "../support/start-over.ts";
import { fill } from "../support/symbol-text.ts";
import { pastePicture, waitForPicture } from "../support/tracing.ts";
import { createSymbol } from "../support/vault-files.ts";
import { framesDrawn } from "../support/waits.ts";

const views = ["usual", "magnified"] as const;

/** The widest the quick editor's drawing area gets in each view, in pixels. */
const widest = { usual: 768, magnified: 1536 } as const;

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

/**
 * Opens the quick editor for a new symbol, or the full editor for one, at one
 * of its views.
 */
async function openIn(
  editor: "quick" | "full",
  view: (typeof views)[number] = "usual",
): Promise<void> {
  if (editor === "quick") await insert();
  else await openFullEditor("one.ink.png");
  await settledSurface();
  if (view === "usual") return;
  await browser.keys("z");
  await waitForStatus("Zoomed in");
}

/**
 * Watches the only drawing area from now on, as each frame is about to show
 * it: a resize observer new in the frame reports once the frame's other
 * callbacks have run, the editor's drawing and its own observer's among them.
 */
async function watchFrames(): Promise<void> {
  await browser.execute(() => {
    const canvas = document.querySelector(".inkline-editor .inkline-surface");
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("no surface");
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("no context");
    const sizes: string[] = [];
    let empty = 0;
    let watching = true;
    const look = (): void => {
      const { width, height } = canvas.getBoundingClientRect();
      const size = `${String(Math.round(width))}×${String(Math.round(height))}`;
      if (sizes.at(-1) !== size) sizes.push(size);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      if (!data.some((value) => value > 0)) empty++;
    };
    const watch = (): void => {
      if (!watching) return;
      requestAnimationFrame(watch);
      const observer = new ResizeObserver(() => {
        observer.disconnect();
        look();
      });
      observer.observe(canvas);
    };
    requestAnimationFrame(watch);
    Reflect.set(window, "inklineFrames", () => {
      watching = false;
      return { empty, sizes };
    });
  });
  // So that it has seen a frame before anything changes.
  await framesDrawn();
}

/**
 * How many of the frames since {@link watchFrames} showed nothing at all, not
 * a guide, and the drawing area's sizes one after another, as {@link sizeOf}
 * says them.
 */
async function framesWatched(): Promise<{ empty: number; sizes: string[] }> {
  return browser.execute(() => {
    const stop: unknown = Reflect.get(window, "inklineFrames");
    if (typeof stop !== "function") throw new Error("not watching");
    Reflect.deleteProperty(window, "inklineFrames");
    return Reflect.apply(stop, window, []) as {
      empty: number;
      sizes: string[];
    };
  });
}

/** The drawing area's size, to a whole pixel. */
function sizeOf({ surface: { width, height } }: Room): string {
  return `${String(Math.round(width))}×${String(Math.round(height))}`;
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
    for (const view of views) {
      it(`fits the ${editor} editor's ${view} view to a short window, and back as it grows`, async function () {
        await openIn(editor, view);
        const tall = await expectScale(view);
        fits(tall);
        await saveScreenshot(`fit-height-${editor}-${view}`);
        // The full editor's ink has a stroke of its own.
        let strokes = editor === "quick" ? 0 : 1;
        await setWindowHeight(shorter[view]);
        const short = await expectScale(view, "between");
        await saveScreenshot(`fit-height-${editor}-${view}-short`);
        fits(short);
        expect(await strokeAcross()).toBe(++strokes);
        await setWindowHeight(tooShort[view]);
        const shortest = await expectScale(view, "smallest");
        await saveScreenshot(`fit-height-${editor}-${view}-shortest`);
        expect(shortest.overflow).toBeGreaterThan(1);
        await scrollToDrawing();
        expect(await strokeAcross()).toBe(++strokes);
        await restoreWindow();
        same(tall, await expectScale(view));
      });

      it(`keeps the height of the ${editor} editor's ${view} view in a wide window and a narrow one`, async function () {
        await openIn(editor, view);
        const usual = await room();
        for (const width of [2400, 800]) {
          await setWindowSize({ width });
          const shown = await expectScale(view);
          await saveScreenshot(`fit-width-${editor}-${view}-${String(width)}`);
          expect(shown.surface.height).toBe(usual.surface.height);
          if (width === 800) {
            expect(shown.surface.width).toBeLessThan(usual.surface.width);
          }
        }
        await restoreWindow();
        same(usual, await room());
      });

      // A row of controls that opens above the drawing area takes room from
      // it.
      it(`fits the ${editor} editor's ${view} view as Trace's rows open and close`, async function () {
        await openIn(editor, view);
        await pastePicture("red");
        await waitForPicture((box) => box !== undefined);
        await chooseTool("trace");
        await setWindowHeight(shorter[view] + 50);
        const usual = await room();
        fits(usual);
        for (const { key, row } of [
          { key: "m", row: ".inkline-picture-arrows" },
          { key: "i", row: ".inkline-convert" },
        ]) {
          const shown = browser.$(`.inkline-editor ${row}`);
          await watchFrames();
          await browser.keys(key);
          await shown.waitForDisplayed();
          const opened = await room();
          await saveScreenshot(`fit-height-${editor}-${view}-row-${key}`);
          fits(opened);
          expect(opened.surface.height).toBeLessThan(usual.surface.height - 1);
          // Make ink's slider has the focus, which its keys go to.
          if (key === "m") await browser.keys(key);
          else await browser.$('[data-inkline-button="cancel"]').click();
          await shown.waitForDisplayed({ reverse: true });
          // Closing Make ink says so, on a line kept for it.
          same(usual, await room());
          // Each at its size from the first frame, and never empty.
          expect(await framesWatched()).toEqual({
            empty: 0,
            sizes: [usual, opened, usual].map(sizeOf),
          });
        }
      });

      it(`keeps the size of the ${editor} editor's ${view} view under a pressed pointer`, async function () {
        await openIn(editor, view);
        await pastePicture("red");
        await waitForPicture((box) => box !== undefined);
        await chooseTool("trace");
        await browser.keys("m");
        await browser.$(".inkline-picture-arrows").waitForDisplayed();
        await setWindowHeight(shorter[view] + 50);
        const before = await room();
        const mouse = () =>
          browser.action("pointer", { parameters: { pointerType: "mouse" } });
        await mouse()
          .move({ ...(await inWindow(0.5, 0.5)), duration: 0 })
          .down()
          .perform(true);
        // Move picture's row would close.
        await browser.keys("m");
        await framesDrawn();
        expect(await room()).toEqual(before);
        await mouse().up().perform(true);
        await browser
          .$(".inkline-picture-arrows")
          .waitForDisplayed({ reverse: true });
        const after = await room();
        expect(after.surface.height).toBeGreaterThan(before.surface.height + 1);
        fits(after);
      });
    }

    // Through the range of heights that the drawing area shrinks in, no part
    // of a pixel is left over to scroll, and it only ever shrinks.
    for (const zoom of [1, 1.1, 1.25]) {
      it(`never scrolls the ${editor} editor before its drawing area is at its smallest, at ${String(zoom * 100)}%`, async function () {
        await setPageZoom(zoom);
        try {
          await openIn(editor);
          const sizes = [];
          for (let height = 640; height > 470; height -= 7) {
            await setWindowHeight(Math.round(height * zoom));
            const { surface, overflow } = await room();
            sizes.push({ height, surface: surface.height, overflow });
          }
          const least = Math.min(...sizes.map(({ surface }) => surface));
          const larger = sizes.filter(({ surface }) => surface > least + 0.5);
          expect(larger.length).toBeGreaterThan(8);
          expect(larger.filter(({ overflow }) => overflow > 0)).toEqual([]);
          expect(sizes.map(({ surface }) => surface)).toEqual(
            sizes.map(({ surface }) => surface).sort((a, b) => b - a),
          );
        } finally {
          await setPageZoom(1);
        }
      });
    }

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
            await setEditorSize(editor, { width, height });
            if (height !== undefined) await expectScale("usual", "smallest");
            await saveScreenshot(`tiny-${editor}-${labels}-${name}`);
            expect(await outOfReach()).toEqual([]);
            await setEditorSize(editor, {});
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
        await expectScale("magnified");
        await saveScreenshot(`drawing-${editor}-${ink}-zoomed`);
        await startOver();
        await createSymbol("wide.ink.png", [400, 16 * 800, 16 * 1600]);
      }
    });
  }

  it("fits two full editors stacked top and bottom", async function () {
    await setWindowHeight(1200);
    await openFullEditor("one.ink.png");
    const alone = await expectScale("usual");
    await splitBelow();
    await openFullEditor("two.ink.png");
    const stacked = await rooms();
    await saveScreenshot("fit-height-stacked");
    expect(stacked).toHaveLength(2);
    for (const shown of stacked) {
      fits(shown);
      expect(shown.surface.height).toBeLessThan(alone.surface.height);
    }
  });

  it("sizes the view in whole device pixels, as much shorter as it is too tall", async function () {
    const sized = await browser.execute(() => {
      const results = [];
      for (const ratio of [1, 1.25, 1.5, 2]) {
        for (const excess of [0, 30.7, 70.4, 150, 1000]) {
          const canvas = createEl("canvas");
          const view = new window.inklineTest.inkView.InkView(canvas);
          view.resize(1200, ratio, () => excess);
          const usual = { columns: canvas.width, rows: canvas.height };
          view.magnified = true;
          view.resize(1200, ratio, () => excess);
          results.push({
            ratio,
            excess,
            usual,
            magnified: { columns: canvas.width, rows: canvas.height },
          });
        }
      }
      return results;
    });
    for (const { ratio, excess, ...shown } of sized) {
      for (const view of views) {
        const least = zoomScales[view] * lineBox.height;
        const tall = Math.max(least, roomiest * least - excess);
        // The room's whole width, however short it is.
        expect(shown[view].columns).toBe(Math.floor(1200 * ratio + 1 / 64));
        // To half a device pixel of rounding.
        expect(Math.abs(shown[view].rows / ratio - tall)).toBeLessThanOrEqual(
          0.5 / ratio + 1e-9,
        );
      }
    }
  });

  for (const labels of ["icons", "text", "both"] as const) {
    it(`is at most ${String(widest.usual)} pixels wide in the quick editor, or ${String(widest.magnified)} with Zoom, with ${labels}`, async function () {
      await setSetting("buttonLabels", labels);
      try {
        await setWindowSize({ width: 2400 });
        await insert();
        await pastePicture("red");
        await waitForPicture((box) => box !== undefined);
        for (const view of views) {
          if (view === "magnified") {
            await browser.keys("z");
            await waitForStatus("Zoomed in");
          }
          const usual = await room();
          await saveScreenshot(`quick-width-${labels}-${view}`);
          expect(Math.abs(usual.room - widest[view])).toBeLessThan(0.02);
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
          await chooseTool("trace");
          await browser.keys("m");
          await unchanged("Move picture's arrows");
          await browser.keys("i");
          await browser
            .$(".inkline-editor .inkline-convert")
            .waitForDisplayed();
          await unchanged("Make ink's row");
          await saveScreenshot(`quick-width-${labels}-${view}-rows`);
          await browser.$('[data-inkline-button="cancel"]').click();
          await browser.$('[data-inkline-button="help"]').click();
          await browser.$(".inkline-help").waitForDisplayed();
          await unchanged("Help");
          await browser.keys("Escape");
          await browser.keys("m");
        }
        // In a window with less room, as wide as a dialog may be.
        await setWindowSize({ width: 800 });
        await framesDrawn();
        expect(Math.abs((await room()).width - 0.8 * 800)).toBeLessThan(1);
        await browser.keys("z");
        await waitForStatus("Zoomed out");
        expect(Math.abs((await room()).width - 0.8 * 800)).toBeLessThan(1);
      } finally {
        await setSetting("buttonLabels", "icons");
      }
    });
  }

  // The quick editor's whole size changes at once, so that the drawing never
  // jumps from side to side, in a window with room for that and in one that
  // limits it. In the full editor, only the height does.
  for (const { editor, width } of [
    { editor: "quick", width: 2400 },
    { editor: "quick", width: 1440 },
    { editor: "quick", width: 800 },
    { editor: "full", width: 2400 },
  ] as const) {
    it(`changes size once with Zoom in the ${editor} editor, about the same middle, in a window ${String(width)} pixels wide`, async function () {
      await setWindowSize({ width });
      await openIn(editor);
      const usual = await room();
      const usualAcross = (await areaShown()).across;
      const middle = await tap(0.5, 0.5);
      await browser.execute(() => {
        const errors: string[] = [];
        const stop = new AbortController();
        window.addEventListener(
          "error",
          ({ message }) => {
            errors.push(message);
          },
          { signal: stop.signal },
        );
        Reflect.set(window, "inklineErrors", () => {
          stop.abort();
          return errors;
        });
      });
      await watchFrames();
      await browser.keys("z");
      await waitForStatus("Zoomed in");
      const zoomed = await room();
      const zoomedAcross = (await areaShown()).across;
      await saveScreenshot(`zoom-${editor}-${String(width)}`);
      await browser.keys("z");
      await waitForStatus("Zoomed out");
      same(usual, await room());
      expect(await framesWatched()).toEqual({
        empty: 0,
        sizes: [usual, zoomed, usual].map(sizeOf),
      });
      const errors = await browser.execute(() => {
        const stop: unknown = Reflect.get(window, "inklineErrors");
        if (typeof stop !== "function") throw new Error("not watching");
        return Reflect.apply(stop, window, []) as string[];
      });
      expect(errors).toEqual([]);
      // The middle of the drawing is in the middle again, and zoomed.
      for (const status of ["Zoomed in", "Zoomed out"]) {
        await browser.keys("z");
        await waitForStatus(status);
        const { x, y } = await tap(0.5, 0.5);
        expect(Math.abs(x - middle.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(y - middle.y)).toBeLessThanOrEqual(1);
      }
      if (editor === "quick" && width === 2400) {
        // As much of the drawing shows with Zoom as without.
        expect(Math.abs(zoomedAcross - usualAcross)).toBeLessThanOrEqual(1);
        expect(zoomed.room).toBeCloseTo(2 * usual.room, 1);
      } else if (editor === "quick" && width === 1440) {
        // As wide as a dialog may be.
        expect(zoomed.room).toBeGreaterThan(usual.room + 100);
        expect(Math.abs(zoomed.width - 0.8 * width)).toBeLessThan(1);
      } else {
        expect(zoomed.width).toBe(usual.width);
        expect(zoomed.room).toBe(usual.room);
      }
    });
  }

  it("has no limit to its width in the full editor", async function () {
    await openFullEditor("one.ink.png");
    await setWindowSize({ width: 2400 });
    expect((await room()).room).toBeGreaterThan(widest.magnified + 300);
  });
});

/**
 * Makes the only editor `width` CSS pixels wide, as a narrow pane or window
 * would, and the window `height` pixels tall, or either its own size again.
 */
async function setEditorSize(
  editor: "quick" | "full",
  {
    width,
    height,
  }: { width?: number | undefined; height?: number | undefined },
): Promise<void> {
  await restoreWindow();
  await setWindowSize({
    ...(height === undefined ? {} : { height }),
    // A dialog is 80% as wide as its window.
    ...(editor === "full" || width === undefined ? {} : { width: width / 0.8 }),
  });
  if (editor === "quick") return;
  await browser.execute((wanted) => {
    const leaf = document
      .querySelector(".inkline-editor")
      ?.closest<HTMLElement>(".workspace-tabs");
    if (!leaf) throw new Error("no full editor");
    leaf.style.maxWidth = wanted === null ? "" : `${String(wanted)}px`;
  }, width ?? null);
  await framesDrawn();
}
