import { browser, expect } from "@wdio/globals";
import type { PolygonStroke, Stroke } from "../../../src/format/record.ts";
import { loadModules } from "../support/browser.ts";
import { clickTop, waitForTop } from "../support/dialogs.ts";
import { areaShown } from "../support/drawing-area.ts";
import {
  pressed,
  save,
  stepBrushSize,
  turnOnGrid,
} from "../support/editing.ts";
import {
  clickEach,
  clickSurfacePoints,
  settledSurface,
  storedDrafts,
  toggleErase,
  waitForEditor,
  waitForStatus,
} from "../support/editor.ts";
import { openAtMarker } from "../support/notes.ts";
import { doubleClick, inWindow, type Point } from "../support/pointer.ts";
import {
  restoreWindow,
  scrollToDrawing,
  setWindowHeight,
  tooShort,
} from "../support/room.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";
import { recordOf } from "../support/vault-files.ts";

/**
 * Opens the editor for a new symbol, with Polygon on and the brush at 24, and
 * the grid and Snap on if `grid` says so.
 */
async function openPolygon(grid: boolean): Promise<void> {
  await openAtMarker("Editor.md", "HERE");
  await browser.executeObsidianCommand("inkline:insert-symbol");
  await waitForEditor();
  await settledSurface();
  await stepBrushSize(24);
  if (grid) await turnOnGrid();
  await browser.keys("l");
  expect(await pressed("polygon")).toBe("true");
  expect(await pressed("draw")).toBe("false");
  expect(await pressed("erasing")).toBe("false");
}

/** The strokes of the editor's draft, once it holds `count` of them. */
async function draftStrokes(
  count: number,
): Promise<{ tool: string; points: readonly number[]; kind?: string }[]> {
  await browser.waitUntil(
    async () => ((await storedDrafts())[0]?.strokes.length ?? 0) === count,
  );
  const [draft] = await storedDrafts();
  return draft?.strokes ?? [];
}

/** Clicks at `at` in the window, as a mouse that is moved there first. */
async function clickAt(at: Point): Promise<void> {
  await browser
    .action("pointer", { parameters: { pointerType: "mouse" } })
    .move({ origin: "viewport", ...at, duration: 20 })
    .down()
    .up()
    .perform();
}

/** Each corner of a stroke less the one before it, in drawing pixels. */
function sidesOf(points: readonly number[]): { x: number; y: number }[] {
  const sides: { x: number; y: number }[] = [];
  for (let at = 2; at + 1 < points.length; at += 2) {
    sides.push({
      x: ((points[at] ?? 0) - (points[at - 2] ?? 0)) / 16,
      y: ((points[at + 1] ?? 0) - (points[at - 1] ?? 0)) / 16,
    });
  }
  return sides;
}

async function savedStrokes(): Promise<Stroke[]> {
  const record = JSON.parse(await recordOf("001.ink.png")) as {
    strokes: Stroke[];
  };
  return record.strokes;
}

/**
 * The saved symbol's alpha at points out from each corner of its first
 * stroke, a polygon, `near` and `far` widths out along each axis, away from
 * the middle of its corners; and how many pixels differ from a redraw of its
 * record.
 */
async function savedInk(
  near: number,
  far: number,
): Promise<{
  near: number[];
  far: number[];
  redrawn: number;
}> {
  return browser.executeObsidian(
    async ({ app }, near, far) => {
      const file = app.vault.getFileByPath("001.ink.png");
      if (file === null) throw new Error("no saved ink");
      const bytes = new Uint8Array(await app.vault.readBinary(file));
      const { canvas, render } = window.inklineTest;
      const opened = await canvas.openInk(bytes);
      if (opened.kind !== "editable") throw new Error("not editable");
      const bitmap = await canvas.decodePng(bytes);
      const saved = canvas.readPixels(bitmap);
      bitmap.close();
      const { width, height } = saved;
      const redraw = (strokes: readonly Stroke[]): Uint8ClampedArray => {
        const surface = new OffscreenCanvas(width, height);
        const context = surface.getContext("2d");
        if (context === null) throw new Error("no context");
        render.drawInk(context, strokes, undefined);
        return context.getImageData(0, 0, width, height).data;
      };
      const strokes = opened.document.strokes;
      const again = redraw(strokes);
      let redrawn = 0;
      for (let at = 3; at < again.length; at += 4) {
        if (Math.abs((again[at] ?? 0) - (saved.data[at] ?? 0)) > 1) redrawn++;
      }
      const alpha = (data: Uint8ClampedArray, x: number, y: number): number =>
        data[(Math.floor(y) * width + Math.floor(x)) * 4 + 3] ?? 0;
      const [polygon] = strokes;
      const points = polygon?.points ?? [];
      const xs = points.filter((_, at) => at % 2 === 0).map((x) => x / 16);
      const ys = points.filter((_, at) => at % 2 === 1).map((y) => y / 16);
      const middleX = (Math.min(...xs) + Math.max(...xs)) / 2;
      const middleY = (Math.min(...ys) + Math.max(...ys)) / 2;
      const stroke = (polygon?.size ?? 0) / 16;
      const out = (widths: number): number[] =>
        xs.map((x, index) => {
          const y = ys[index] ?? 0;
          return alpha(
            saved.data,
            x + Math.sign(x - middleX) * widths * stroke,
            y + Math.sign(y - middleY) * widths * stroke,
          );
        });
      return {
        near: out(near),
        far: out(far),
        redrawn,
      };
    },
    near,
    far,
  );
}

describe("Polygon", function () {
  before(async function () {
    await loadModules();
  });
  beforeEach(async function () {
    await startOver();
  });
  afterEach(async function () {
    await restoreWindow();
  });
  it("closes a rectangle on its first corner, with sharp corners in the saved image", async function () {
    await openPolygon(true);
    await clickEach([0.35, 0.3], [0.65, 0.3], [0.65, 0.7], [0.35, 0.7]);
    // Nothing is committed until the shape is closed or ended, but the draft
    // keeps it as the ink it would be: open, with its four corners (#489).
    const [placing] = await draftStrokes(1);
    expect(placing?.kind).toBe("polygon");
    expect(placing?.points).toHaveLength(8);
    await clickEach([0.35, 0.3]);
    await saveScreenshot("polygon", browser.$(".inkline-editor"));
    await browser.waitUntil(
      async () => (await storedDrafts())[0]?.strokes[0]?.points.length === 10,
      { timeoutMsg: "the draft never held the rectangle closed" },
    );
    const [rectangle] = await draftStrokes(1);
    expect(rectangle?.kind).toBe("polygon");
    const points = rectangle?.points ?? [];
    expect(points).toHaveLength(10);
    expect(points.slice(-2)).toEqual(points.slice(0, 2));
    // Polygon stays on for the next shape.
    expect(await pressed("polygon")).toBe("true");
    await save();
    const [saved] = await savedStrokes();
    expect(saved?.kind).toBe("polygon");
    expect(saved).not.toHaveProperty("cut");
    // 0.4 widths out along each axis is 0.57 widths from the corner point,
    // past a round corner's 0.5, inside a sharp one; 0.6 is past both.
    const ink = await savedInk(0.4, 0.6);
    console.log("Rectangle", JSON.stringify(ink));
    for (const alpha of ink.near) expect(alpha).toBeGreaterThan(200);
    for (const alpha of ink.far) expect(alpha).toBeLessThan(10);
    expect(ink.redrawn).toBe(0);
  });

  it("takes back corners with Undo, ends open with Enter, also after the close button and Keep drawing, and drops a shape with Esc or with the drawing on Clear, which Undo takes back, but not with the close button", async function () {
    await openPolygon(false);
    const undo = browser.$('[data-inkline-button="undo"]');
    expect(await undo.isEnabled()).toBe(false);
    await clickSurfacePoints([0.3, 0.4]);
    // Undo takes back the corner, and with it the shape.
    expect(await undo.isEnabled()).toBe(true);
    await undo.click();
    expect(await undo.isEnabled()).toBe(false);
    await clickSurfacePoints([0.3, 0.4], [0.5, 0.4], [0.5, 0.7]);
    await browser.keys(["Control", "z"]);
    await clickSurfacePoints([0.4, 0.7]);
    await browser.keys("Enter");
    const [open] = await draftStrokes(1);
    expect(open?.kind).toBe("polygon");
    // The corners clicked but the one taken back: the last is below the
    // first two, and between them across.
    const [ax = 0, ay = 0, bx = 0, , dx = 0, dy = 0] = open?.points ?? [];
    expect(open?.points).toHaveLength(6);
    expect(dx).toBeGreaterThan(ax);
    expect(dx).toBeLessThan(bx);
    expect(dy).toBeGreaterThan(ay);
    await clickSurfacePoints([0.6, 0.3], [0.7, 0.5]);
    const [, placing] = await draftStrokes(2);
    await browser.keys("Escape");
    await waitForStatus("Polygon dropped: Undo brings it back");
    expect(await browser.$(".inkline-editor").isExisting()).toBe(true);
    expect(await draftStrokes(1)).toHaveLength(1);
    // Undo brings it back, kept in the draft again; the close button leaves
    // it, and asks; and Esc drops it again (#489).
    await undo.click();
    expect((await draftStrokes(2))[1]).toEqual(placing);
    await browser.$(".inkline-editor .modal-header-button").click();
    await clickTop("Keep drawing");
    await waitForStatus("Polygon kept: Enter ends it, and Esc drops it");
    expect((await draftStrokes(2))[1]).toEqual(placing);
    await browser.keys("Escape");
    await waitForStatus("Polygon dropped");
    expect(await draftStrokes(1)).toHaveLength(1);
    // Brought back and asked about again, with Keep drawing given by Esc this
    // time, Enter ends it, as the line says: Keep drawing gives the drawing
    // area back the focus that the close button took (#528). Undo then takes
    // back the ended shape whole; had Enter not ended it, Undo would take back
    // only its last corner.
    await browser.keys(["Control", "z"]);
    expect((await draftStrokes(2))[1]).toEqual(placing);
    await browser.$(".inkline-editor .modal-header-button").click();
    await waitForTop("Keep drawing");
    await browser.keys("Escape");
    await waitForStatus("Polygon kept: Enter ends it, and Esc drops it");
    await browser.keys("Enter");
    await browser.keys(["Control", "z"]);
    expect(await draftStrokes(1)).toHaveLength(1);
    // Clear, from its key, drops a shape being placed with the drawing, and
    // one Undo brings back both, the shape still being placed (#501).
    await clickSurfacePoints([0.6, 0.3], [0.7, 0.5]);
    const drawn = await draftStrokes(2);
    await browser.keys(["Control", "Delete"]);
    await draftStrokes(0);
    expect(await undo.isEnabled()).toBe(true);
    await browser.keys(["Control", "z"]);
    expect(await draftStrokes(2)).toEqual(drawn);
    await clickSurfacePoints([0.8, 0.3]);
    await browser.waitUntil(
      async () => (await storedDrafts())[0]?.strokes[1]?.points.length === 6,
      { timeoutMsg: "the shape Undo brought back did not go on" },
    );
    // Cleared again, a click starts another shape, which forgets the one
    // Clear dropped, as after Esc: Undo takes back the new one, and then
    // Clear, which brings back the drawing alone.
    await browser.keys(["Control", "Delete"]);
    await draftStrokes(0);
    await clickSurfacePoints([0.2, 0.2], [0.2, 0.2]);
    const [dot] = await draftStrokes(1);
    expect(dot?.points).toHaveLength(2);
    await browser.keys(["Control", "z"]);
    await draftStrokes(0);
    await browser.keys(["Control", "z"]);
    expect(await draftStrokes(1)).toEqual([open]);
  });

  it("keeps an open shape's square ends on the grid, uncut", async function () {
    await openPolygon(true);
    // Up from one point and down to another, as the legs of an A, ended on
    // the last corner.
    await clickEach([0.4, 0.75], [0.5, 0.25], [0.6, 0.75], [0.6, 0.75]);
    const [legs] = await draftStrokes(1);
    expect(legs?.kind).toBe("polygon");
    expect(legs?.points).toHaveLength(6);
    await save();
    const [saved] = await savedStrokes();
    expect(saved).not.toHaveProperty("cut");
    const ink = await savedInk(0.4, 0.6);
    console.log("Legs", JSON.stringify(ink));
    expect(ink.redrawn).toBe(0);
  });

  for (const [room, height, zoom, scale] of [
    ["a short window", tooShort.usual, false, 1],
    ["a tall window", 1400, false, 1.5],
    ["a short window, with Zoom", tooShort.magnified, true, 2],
    ["a tall window, with Zoom", 1400, true, 3],
  ] as const) {
    it(`places short sides with the widest brush, and ends at a double-click that moves, in ${room} (#542)`, async function () {
      await openPolygon(false);
      await setWindowHeight(height);
      if (zoom) await browser.keys("z");
      await settledSurface();
      await scrollToDrawing();
      expect((await areaShown()).scale).toBeCloseTo(scale, 2);
      // A step 8 pixels of the screen long at the start and at the end, well
      // within the brush's circle, whose radius is 12 of the drawing's.
      const step = 8;
      const start = await inWindow(0.3, 0.3);
      const end = await inWindow(0.6, 0.3);
      const corners = [
        start,
        { x: start.x + step, y: start.y },
        end,
        { x: end.x, y: end.y + step },
      ];
      for (const corner of corners) await clickAt(corner);
      // Two clicks at a last corner, the second 3 pixels from the first.
      const last = await inWindow(0.5, 0.8);
      const placing = await draftStrokes(1);
      expect(placing[0]?.points).toHaveLength(2 * corners.length);
      await saveScreenshot(
        `polygon-short-sides-${String(scale)}`,
        browser.$(".inkline-editor"),
      );
      await doubleClick(last, false, { x: last.x + 3, y: last.y });
      // It has ended: the next clicks make a shape of their own, which closes
      // within the brush's circle of its first corner, 9 of the drawing's
      // pixels away.
      const second = await inWindow(0.35, 0.5);
      await clickAt(second);
      await clickAt(await inWindow(0.65, 0.5));
      await clickAt(await inWindow(0.65, 0.8));
      await clickAt({ x: second.x + Math.round(9 * scale), y: second.y });
      await browser.waitUntil(
        async () => (await storedDrafts())[0]?.strokes[1]?.points.length === 8,
        { timeoutMsg: "the second shape did not close on its first corner" },
      );
      const [open, closed] = await draftStrokes(2);
      expect(open?.kind).toBe("polygon");
      expect(open?.points).toHaveLength(2 * (corners.length + 1));
      const [first, , third] = sidesOf(open?.points ?? []);
      expect(first?.x).toBeCloseTo(step / scale, 0);
      expect(first?.y).toBeCloseTo(0, 0);
      expect(third?.x).toBeCloseTo(0, 0);
      expect(third?.y).toBeCloseTo(step / scale, 0);
      expect(closed?.points.slice(-2)).toEqual(closed?.points.slice(0, 2));
    });
  }

  it("shows an eraser shape while it is placed, and nothing of it after", async function () {
    await openPolygon(false);
    await toggleErase();
    /** Pixels of the surface that aren't its usual ones, away from the guides. */
    const tinted = async (): Promise<number> =>
      browser.execute(() => {
        const canvas = document.querySelector(".inkline-surface");
        if (!(canvas instanceof HTMLCanvasElement))
          throw new Error("no surface");
        const { width, height } = canvas;
        const data = canvas.getContext("2d")?.getImageData(0, 0, width, height);
        let count = 0;
        // The eraser's red, far from the guides' colours and the ink's grey.
        for (let at = 0; at < (data?.data.length ?? 0); at += 4) {
          const [red = 0, green = 0, blue = 0, alpha = 0] =
            data?.data.slice(at, at + 4) ?? [];
          if (alpha > 0 && red > green + 40 && red > blue + 40) count++;
        }
        return count;
      });
    const before = await tinted();
    await clickSurfacePoints([0.3, 0.4], [0.6, 0.4]);
    // The brush's side, 24 document pixels wide, in red over no ink.
    await browser.waitUntil(async () => (await tinted()) > before + 500, {
      timeoutMsg: "no sign of the shape being placed",
    });
    await saveScreenshot(
      "polygon-eraser-placing",
      browser.$(".inkline-editor"),
    );
    await clickSurfacePoints([0.6, 0.4]);
    const [erased] = await draftStrokes(1);
    expect(erased?.tool).toBe("eraser");
    await browser.waitUntil(async () => (await tinted()) === before, {
      timeoutMsg: "the shape's tint stayed after it was done",
    });
  });

  it("takes Toggle erase turned on while placing", async function () {
    await openPolygon(false);
    await clickSurfacePoints([0.3, 0.3]);
    await toggleErase();
    await clickSurfacePoints([0.6, 0.6], [0.6, 0.6]);
    const [erased] = await draftStrokes(1);
    expect(erased?.tool).toBe("eraser");
    expect(erased?.points).toHaveLength(4);
  });

  it("inks a corner solid where its pieces meet, at every brush size and turn", async function () {
    // A corner at each turn, facing two ways, with the widths the keys choose, 6 to 24:
    // drawn as saving draws it, and as the editor shows it, enlarged.
    const corners: PolygonStroke[] = [];
    for (const size of [96, 192, 288, 384]) {
      for (const turn of [25, 45, 60, 75, 100, 120, 135, 150, 165]) {
        for (const facing of [13, 137]) {
          const a = (facing * Math.PI) / 180;
          const b = a + Math.PI - (turn * Math.PI) / 180;
          const end = (towards: number): number[] => [
            2000 + Math.round(Math.cos(towards) * 960),
            2000 + Math.round(Math.sin(towards) * 960),
          ];
          corners.push({
            tool: "pen",
            size,
            points: [...end(a), 2000, 2000, ...end(b)],
            kind: "polygon",
          });
        }
      }
    }
    /** Measures some of the corners, each drawn both ways, in the renderer. */
    const measure = (batch: PolygonStroke[]) =>
      browser.execute((strokes: PolygonStroke[]) => {
        const { measureSolidInk } = window.inklineTest.solidInk;
        return strokes.flatMap((stroke) => {
          // As far as a corner's wedge reaches, and a brush's width more; but
          // not within half a device pixel of the shape's edge, where Chromium
          // can leave a pixel a level or so short, nor within 5 of where the
          // sides' inner edges cross, which #422 is about: up to 4 were seen.
          const reach = ((2 + 1) * stroke.size) / 16;
          const [margin, clearance] = [0.5, 5];
          return [
            { scale: 1, settings: { willReadFrequently: true } },
            { scale: 2.5, settings: {} },
          ].map(({ scale, settings }) => ({
            points: stroke.points,
            size: stroke.size,
            scale,
            ...measureSolidInk(
              stroke,
              scale,
              settings,
              reach,
              margin,
              clearance,
            ),
          }));
        });
      }, batch);
    // A few at a time: all of them in one call can take longer than WebDriver
    // waits for a script, as on Chromium 120 on a busy machine.
    const measured: Awaited<ReturnType<typeof measure>> = [];
    for (let at = 0; at < corners.length; at += 12) {
      measured.push(...(await measure(corners.slice(at, at + 12))));
    }
    const short = measured.filter((result) => result.short > 0);
    console.log(
      "Solid corners",
      JSON.stringify({
        measured: measured.length,
        inside: measured.reduce((sum, { inside }) => sum + inside, 0),
        short: short.length,
        worst: short.slice(0, 5),
      }),
    );
    // Every corner has pixels wholly inside it to look at.
    for (const { inside } of measured) expect(inside).toBeGreaterThan(20);
    expect(short).toEqual([]);
  });
});
