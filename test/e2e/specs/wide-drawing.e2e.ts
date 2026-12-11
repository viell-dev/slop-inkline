// A drawing wider than the drawing area, in the usual view: it keeps its size
// and is scrolled along, as in Zoom, rather than shrinking to fit (#704), and
// everything done to a drawing works anywhere along it. The scroll bar itself
// is in zoom.e2e.ts, and the sizes in drawing-area-size.e2e.ts.

import { browser, expect } from "@wdio/globals";
import { Key } from "webdriverio";
import { unitsPerPixel } from "../../../src/format/record.ts";
import { loadModules } from "../support/browser.ts";
import {
  areaShown,
  expectScale,
  fractionsOf,
  inkAcross,
  tap,
} from "../support/drawing-area.ts";
import { editFile, insert, pressed } from "../support/editing.ts";
import {
  chooseTool,
  draw,
  settledSurface,
  storedDrafts,
  surface,
  waitForStatus,
} from "../support/editor.ts";
import {
  boxOf,
  click,
  dragInWindow,
  inWindow,
  tops,
  watchTops,
  type Box,
} from "../support/pointer.ts";
import {
  openFullEditor,
  restoreWindow,
  room,
  scrollToDrawing,
  setWindowHeight,
  setWindowSize,
  shorter,
  tooShort,
} from "../support/room.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { scrollBar } from "../support/scroll-bar.ts";
import { startOver } from "../support/start-over.ts";
import {
  pastePicture,
  pictureShown,
  waitForPicture,
} from "../support/tracing.ts";
import { createSymbol } from "../support/vault-files.ts";
import { framesDrawn } from "../support/waits.ts";

/** Where the ink's three strokes start, in document pixels. */
const starts = [25, 800, 1600] as const;

/** Opens the ink in the quick editor or the full one. */
async function openWide(editor: "quick" | "full"): Promise<void> {
  if (editor === "quick") await editFile("wide.ink.png");
  else await openFullEditor("wide.ink.png");
  await settledSurface();
}

/** Moves the view to the end of what the scroll bar spans. */
async function toEnd(): Promise<void> {
  const { track } = await scrollBar();
  await click({
    x: Math.round(track.right - 2),
    y: Math.round((track.top + track.bottom) / 2),
  });
  await browser.waitUntil(async () => (await scrollBar()).value === "100");
}

/** The draft's strokes, once it has `count`. */
async function strokesOnce(count: number) {
  await browser.waitUntil(
    async () => (await storedDrafts())[0]?.strokes.length === count,
    { timeoutMsg: `the draft never held ${String(count)} strokes` },
  );
  return (await storedDrafts())[0]?.strokes ?? [];
}

/** Turns the wheel over the drawing area. */
async function wheelOver({ x = 0, y = 0 }): Promise<void> {
  await browser
    .action("wheel")
    .scroll({ origin: await surface().getElement(), deltaX: x, deltaY: y })
    .perform();
  await framesDrawn();
}

/** Where the ink shown is across, in device pixels, with the guides hidden. */
async function inkShown(): Promise<{ left: number; right: number }> {
  await settledSurface();
  await framesDrawn();
  const ink = await inkAcross();
  if (ink === undefined) throw new Error("no ink shown");
  const { factor, across } = await areaShown();
  const wide = factor * across;
  return { left: ink.left * wide, right: ink.right * wide };
}

/** Checks that the ink shows where `before` says, to a pixel. */
async function inkStayed(
  before: { left: number; right: number },
  by = 0,
): Promise<void> {
  const now = await inkShown();
  expect(Math.abs(now.left - before.left - by)).toBeLessThanOrEqual(1);
  expect(Math.abs(now.right - before.right - by)).toBeLessThanOrEqual(1);
}

/** The middle of a box across. */
function middleOf({ left, right }: Box): number {
  return (left + right) / 2;
}

describe("A drawing wider than the drawing area", function () {
  before(async function () {
    await loadModules();
  });

  beforeEach(async function () {
    await startOver();
    await createSymbol(
      "wide.ink.png",
      starts.map((x) => x * unitsPerPixel),
    );
  });

  afterEach(async function () {
    await restoreWindow();
  });

  for (const editor of ["quick", "full"] as const) {
    it(`opens on its middle at the usual size, with the scroll bar, in the ${editor} editor`, async function () {
      await openWide(editor);
      const usual = await expectScale("usual");
      const bar = await scrollBar();
      expect(bar.shown).toBe(true);
      expect(bar.value).toBe("50");
      await saveScreenshot(`wide-drawing-${editor}`);
      const { x } = await tap(0.5, 0.5);
      const [first, , last] = await strokesOnce(4);
      const from = first?.points[0] ?? Number.NaN;
      const to = last?.points[2] ?? Number.NaN;
      // As a save would crop it, so to a few pixels of what it leaves at
      // either side.
      const middle = (from + to) / 2 / unitsPerPixel;
      expect(Math.abs(x - middle)).toBeLessThanOrEqual(12);
      // As large as an ink that the drawing area has room for.
      await startOver();
      if (editor === "quick") await insert();
      else {
        await createSymbol("short.ink.png");
        await openFullEditor("short.ink.png");
      }
      const short = await expectScale("usual");
      expect(short.surface.height).toBe(usual.surface.height);
      expect((await scrollBar()).shown).toBe(false);
    });
  }

  it("is moved along with the wheel, the arrow keys, and the scroll bar", async function () {
    await openWide("quick");
    const { across, scale } = await areaShown();
    const start = await tap(0.5, 0.5);
    await browser.keys("ArrowRight");
    const arrowed = await tap(0.5, 0.5);
    expect(Math.abs(arrowed.x - start.x - across / 4)).toBeLessThanOrEqual(1.5);
    await wheelOver({ y: 100 });
    const down = await tap(0.5, 0.5);
    expect(Math.abs(down.x - arrowed.x - 100 / scale)).toBeLessThanOrEqual(2);
    await wheelOver({ x: -60 });
    const left = await tap(0.5, 0.5);
    expect(Math.abs(left.x - down.x + 60 / scale)).toBeLessThanOrEqual(2);
    await browser.keys("ArrowLeft");
    const back = await tap(0.5, 0.5);
    expect(Math.abs(back.x - left.x + across / 4)).toBeLessThanOrEqual(1.5);
    await toEnd();
    const end = await tap(0.5, 0.5);
    expect(end.x).toBeGreaterThan(back.x + across / 2);
    // Nothing is moved along but the view.
    expect((await room()).scrolled).toBe(0);
  });

  it("is drawn on, erased, and moved far along", async function () {
    await openWide("quick");
    await toEnd();
    const usual = await room();
    const middle = await tap(0.5, 0.2);
    const [, second, last] = await strokesOnce(4);
    const from = (last?.points[0] ?? 0) / unitsPerPixel;
    const top = (last?.points[1] ?? 0) / unitsPerPixel;
    expect(middle.x).toBeGreaterThan((second?.points[0] ?? 0) / unitsPerPixel);
    expect(middle.x).toBeLessThan(from);
    // Erased where the last stroke starts, which the view is far from the
    // drawing's start at.
    const area = await areaShown(middle.x);
    await chooseTool("erase");
    await draw([
      fractionsOf(area, from - 20, top),
      fractionsOf(area, from + 20, top),
    ]);
    const erased = (await strokesOnce(5)).at(-1);
    expect(erased?.tool).toBe("eraser");
    // As the area the eraser went over, on both sides of that.
    const across = (erased?.points ?? []).filter((_, index) => index % 2 === 0);
    const erasedAt = (Math.min(...across) + Math.max(...across)) / 2;
    expect(Math.abs(erasedAt / unitsPerPixel - from)).toBeLessThanOrEqual(1.5);
    await saveScreenshot("wide-drawing-far-along");
    // Moved with the pointer, while the view stays.
    await chooseTool("move");
    const before = await strokesOnce(5);
    await dragInWindow(await inWindow(0.6, 0.5), await inWindow(0.5, 0.6));
    const start = before[0]?.points ?? [];
    await browser.waitUntil(
      async () => (await strokesOnce(5))[0]?.points[0] !== start[0],
    );
    const now = (await strokesOnce(5))[0]?.points ?? [];
    const dx = ((now[0] ?? 0) - (start[0] ?? 0)) / unitsPerPixel;
    const dy = ((now[1] ?? 0) - (start[1] ?? 0)) / unitsPerPixel;
    const { scale, width, height } = area;
    expect(Math.abs(dx + (0.1 * width) / scale)).toBeLessThanOrEqual(2);
    expect(Math.abs(dy - (0.1 * height) / scale)).toBeLessThanOrEqual(2);
    await chooseTool("draw");
    const still = await tap(0.5, 0.2);
    expect(Math.abs(still.x - middle.x)).toBeLessThanOrEqual(1);
    expect((await room()).surface).toEqual(usual.surface);
  });

  it("has a picture to trace placed and moved in the part shown", async function () {
    await openWide("quick");
    await toEnd();
    await pastePicture("red");
    const placed = await waitForPicture((box) => box !== undefined);
    if (placed === undefined) throw new Error("no picture");
    const { factor, scale, across, width } = await areaShown();
    expect(
      Math.abs(middleOf(placed) - (factor * across) / 2),
    ).toBeLessThanOrEqual(2);
    await browser.keys("m");
    await dragInWindow(await inWindow(0.5, 0.5), await inWindow(0.6, 0.5));
    const by = 0.1 * width * (factor / scale);
    await waitForPicture(
      (box) =>
        box !== undefined &&
        Math.abs(middleOf(box) - middleOf(placed) - by) <= 2,
    );
    // The wheel scales it, as ever, rather than moving along the drawing.
    await wheelOver({ y: -200 });
    const larger = await waitForPicture(
      (box) =>
        box !== undefined &&
        box.right - box.left > (placed.right - placed.left) * 1.05,
    );
    await browser.keys("m");
    await framesDrawn();
    // The arrow keys move along the drawing again.
    await browser.keys("ArrowRight");
    await browser.waitUntil(async () => {
      const box = await pictureShown();
      return (
        larger !== undefined &&
        box !== undefined &&
        middleOf(box) < middleOf(larger) - 50
      );
    });
  });

  it("gets its scroll bar during a stroke past the drawing area's edge, which stays where it is", async function () {
    await insert();
    await settledSurface();
    const usual = await room();
    const row = await scrollBar();
    expect(row.shown).toBe(false);
    expect(row.height).toBeGreaterThan(0);
    await saveScreenshot("wide-drawing-no-bar");
    await watchTops();
    const { right } = await boxOf(".inkline-editor .inkline-surface");
    const from = await inWindow(0.6, 0.5);
    await dragInWindow(from, { x: Math.round(right) + 60, y: from.y });
    await strokesOnce(1);
    await framesDrawn();
    const seen = await tops();
    expect(seen.at(-1)?.type).toBe("pointerup");
    expect(new Set(seen.map(({ top }) => top)).size).toBe(1);
    const bar = await scrollBar();
    expect(bar.shown).toBe(true);
    expect(bar.height).toBe(row.height);
    await saveScreenshot("wide-drawing-bar-came");
    expect(await room()).toEqual(usual);
  });

  it("is centered with Fit, at its size, and shown larger with Zoom", async function () {
    await openWide("quick");
    await toEnd();
    await browser.keys(["Shift", "f"]);
    await browser.waitUntil(async () => (await scrollBar()).value === "50");
    await expectScale("usual");
    await browser.keys("z");
    await waitForStatus("Zoomed in");
    await expectScale("magnified");
    expect((await scrollBar()).value).toBe("50");
    expect(await pressed("zoom")).toBe("true");
  });

  for (const editor of ["quick", "full"] as const) {
    it(`keeps the wheel where the ${editor} editor shrinks its drawing area to show everything`, async function () {
      await openWide(editor);
      await browser.keys(["Shift", "g"]);
      await setWindowHeight(shorter.usual);
      await expectScale("usual", "between");
      const before = await inkShown();
      await wheelOver({ y: 40 });
      await inkStayed(before, -40);
      expect((await room()).scrolled).toBe(0);
    });

    // Over the drawing area, the wheel would otherwise never reach the
    // controls of an editor whose drawing area fills what shows of it.
    it(`leaves the wheel to the ${editor} editor where it is too short, but not sideways`, async function () {
      await openWide(editor);
      await browser.keys(["Shift", "g"]);
      await setWindowHeight(tooShort.usual);
      await scrollToDrawing();
      const { scrolled } = await room();
      expect(scrolled).toBeGreaterThan(0);
      const before = await inkShown();
      await wheelOver({ y: -60 });
      await browser.waitUntil(async () => (await room()).scrolled < scrolled);
      await inkStayed(before);
      await scrollToDrawing();
      const settled = (await room()).scrolled;
      // Sideways, and with Shift, along the drawing.
      await wheelOver({ x: 40 });
      await inkStayed(before, -40);
      await browser.action("key").down(Key.Shift).perform(true);
      await wheelOver({ y: 30 });
      await browser.action("key").up(Key.Shift).perform();
      await inkStayed(before, -70);
      // Over the scroll bar, along it too.
      const { track } = await scrollBar();
      await browser
        .action("wheel")
        .scroll({
          x: Math.round((track.left + track.right) / 2),
          y: Math.round((track.top + track.bottom) / 2),
          deltaX: 0,
          deltaY: -70,
        })
        .perform();
      await inkStayed(before);
      expect((await room()).scrolled).toBe(settled);
    });
  }

  it("is moved along by the wheel while a stroke is drawn, in a short editor too", async function () {
    await openWide("quick");
    await setWindowHeight(tooShort.usual);
    await scrollToDrawing();
    const { scrolled } = await room();
    await watchTops();
    const from = await inWindow(0.4, 0.4);
    const to = await inWindow(0.5, 0.6);
    const wheel = browser.action("wheel");
    const pointer = browser.action("pointer", {
      parameters: { pointerType: "mouse" },
    });
    pointer
      .move({ origin: "viewport", ...from, duration: 0 })
      .down()
      .move({ origin: "viewport", ...to, duration: 0 })
      .pause(200)
      .pause(0)
      .pause(300)
      .up();
    wheel
      .pause(0)
      .pause(0)
      .pause(0)
      .pause(200)
      .scroll({ ...to, deltaX: 0, deltaY: 100 })
      .pause(300);
    await browser.actions([pointer, wheel]);
    const drawn = (await strokesOnce(4)).at(-1)?.points ?? [];
    const dx = ((drawn.at(-2) ?? 0) - (drawn[0] ?? 0)) / unitsPerPixel;
    expect(Math.abs(dx - (to.x - from.x) - 100)).toBeLessThanOrEqual(2);
    expect(new Set((await tops()).map(({ top }) => top)).size).toBe(1);
    expect((await room()).scrolled).toBe(scrolled);
  });

  it("stays where it is in the view through a save, Undo, and a resize", async function () {
    await openWide("full");
    await browser.keys(["Shift", "g"]);
    // At its start, so that what is drawn goes left of it, and the save crops
    // it from there.
    const { track } = await scrollBar();
    await click({
      x: Math.round(track.left + 2),
      y: Math.round((track.top + track.bottom) / 2),
    });
    await browser.waitUntil(async () => (await scrollBar()).value === "0");
    const before = await inkShown();
    await draw([
      [0.01, 0.4],
      [0.015, 0.6],
    ]);
    await strokesOnce(4);
    const drawn = await inkShown();
    expect(drawn.left).toBeLessThan(before.left);
    await browser.keys(["Control", "s"]);
    await waitForStatus("Saved");
    await inkStayed(drawn);
    await browser.keys(["Control", "z"]);
    await browser.waitUntil(
      async () => Math.abs((await inkShown()).left - before.left) <= 1,
    );
    await inkStayed(before);
    await browser.keys("ArrowRight");
    const middle = await tap(0.5, 0.5);
    await setWindowSize({ width: 1200 });
    const narrower = await tap(0.5, 0.5);
    expect(Math.abs(narrower.x - middle.x)).toBeLessThanOrEqual(1.5);
    await restoreWindow();
    const again = await tap(0.5, 0.5);
    expect(Math.abs(again.x - middle.x)).toBeLessThanOrEqual(1.5);
  });
});
