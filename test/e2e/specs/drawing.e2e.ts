import { browser, expect } from "@wdio/globals";
import { Key } from "webdriverio";
import { obsidianPage } from "wdio-obsidian-service";
import type {
  EditorSurface,
  SurfaceHost,
  SurfacePicture,
} from "../../../src/editor/surface.ts";
import type { Stroke } from "../../../src/format/record.ts";
import { loadModules } from "../support/browser.ts";
import {
  editFile,
  inklineOn,
  insert,
  nameField,
  nameSymbol,
  stepBrushSize,
  waitClosed,
  zigzag,
} from "../support/editing.ts";
import {
  draw,
  drawShifted,
  openAtMarker,
  recordOf,
  savedAlpha,
  settledSurface,
  storedDrafts,
  undoStubs,
  waitForEditor,
  startOver,
  surface,
  clickTop,
  waitForStatus,
} from "../support/editor.ts";
import { areaShown } from "../support/drawing-area.ts";
import { saveScreenshot } from "../support/screenshots.ts";

/**
 * Where the surface's drawing starts on the screen, inside its border, and
 * how it shows a new symbol's document there: its x, and how many CSS pixels
 * a document pixel takes.
 */
async function surfaceOrigin(): Promise<{
  left: number;
  top: number;
  x: number;
  scale: number;
  border: number;
}> {
  const { left: x, scale, border } = await areaShown();
  const corner = await browser.execute(() => {
    const canvas = document.querySelector(".inkline-editor .inkline-surface");
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("no surface");
    const rect = canvas.getBoundingClientRect();
    // The drawing starts where the browser paints the content box, on the
    // device pixel nearest its corner.
    const snap = (at: number): number =>
      Math.round(at * devicePixelRatio) / devicePixelRatio;
    return {
      left: snap(rect.left + canvas.clientLeft),
      top: snap(rect.top + canvas.clientTop),
    };
  });
  return { ...corner, x, scale, border };
}

/** Clicks the mouse at a point in the window, in CSS pixels. */
async function clickAt(x: number, y: number): Promise<void> {
  await browser
    .action("pointer", { parameters: { pointerType: "mouse" } })
    .move({ origin: "viewport", x: Math.round(x), y: Math.round(y) })
    .down()
    .up()
    .perform();
}

describe("The editor", function () {
  before(async function () {
    await loadModules();
  });

  beforeEach(async function () {
    await startOver();
  });

  // A test that fails midway can leave a file operation held or replaced, or
  // Inkline off, which every test after it would then fail on.
  afterEach(async function () {
    await undoStubs();
    if (!(await inklineOn())) {
      await obsidianPage.enablePlugin("inkline");
      await loadModules();
    }
  });

  it("takes shortcut focus before the first frame, without stealing later name typing", async function () {
    await openAtMarker("Editor.md", "HERE");
    await browser.execute(() => {
      const frames = window.requestAnimationFrame.bind(window);
      const held: FrameRequestCallback[] = [];
      window.requestAnimationFrame = (callback) => {
        held.push(callback);
        return held.length;
      };
      Reflect.set(window, "inklineReleaseFrames", () => {
        window.requestAnimationFrame = frames;
        for (const callback of held) frames(callback);
      });
    });
    try {
      await browser.executeObsidianCommand("inkline:insert-symbol");
      // Deliberately bypass waitForEditor: no animation frame has run yet.
      await browser.keys(["e"]);
      expect(await nameField()).toMatchObject({ value: "" });
      expect(
        await browser
          .$('[data-inkline-button="erase"]')
          .getAttribute("aria-pressed"),
      ).toBe("true");
      // Choosing the name field before that first frame must stay a choice.
      await nameSymbol("gate");
    } finally {
      await browser.execute(() => {
        const release: unknown = Reflect.get(window, "inklineReleaseFrames");
        if (typeof release === "function") Reflect.apply(release, window, []);
        Reflect.deleteProperty(window, "inklineReleaseFrames");
      });
    }
    await waitForEditor();
    await browser.keys(["d"]);
    expect(await nameField()).toMatchObject({ value: "gated" });
    expect(
      await browser
        .$('[data-inkline-button="erase"]')
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("draws no frame once its drawing area is disposed", async function () {
    const drawn = await browser.execute(async () => {
      const { document: ink, session, status, surface } = window.inklineTest;
      const parent = activeDocument.body.createDiv();
      /** Two frames, so that one asked for in the first has run as well. */
      const frames = async (): Promise<void> => {
        for (let frame = 0; frame < 2; frame++) {
          await new Promise((resolve) =>
            activeWindow.requestAnimationFrame(resolve),
          );
        }
      };
      /** A drawing area of its own, and how many frames it has drawn. */
      const area = (
        labelId: string,
      ): { area: EditorSurface; drawn: () => number } => {
        let drawn = 0;
        const drawing = new session.DrawingSession(ink.emptyDocument);
        const host: SurfaceHost = {
          say: () => undefined,
          updateControls: () => undefined,
          changed: () => undefined,
          shown: () => {
            drawn++;
            return { document: drawing.document, base: undefined };
          },
          guidesShown: () => true,
          gridShown: () => false,
          released: () => undefined,
          pathWaits: () => undefined,
          drop: () => undefined,
          ended: () => false,
          scroller: () => parent,
          beside: () => [],
          draws: () => true,
          dragsDrawing: () => false,
          around: () => ({ above: [], below: [], messages: undefined }),
          rows: () => undefined,
          rowsShown: () => undefined,
          watchCss: () => () => undefined,
        };
        const picture: SurfacePicture = {
          picture: undefined,
          moving: false,
          dragging: false,
          startDrag: () => undefined,
          dragTo: () => undefined,
          endDrag: () => undefined,
          scaleBy: () => undefined,
        };
        return {
          area: new surface.EditorSurface(parent, {
            host,
            session: drawing,
            line: new status.StatusLine(() => undefined),
            picture,
            labelId,
            width: 576,
            center: 288,
            magnified: false,
            guideLines: undefined,
            gridCells: undefined,
          }),
          drawn: () => drawn,
        };
      };
      const shown = area("inkline-test-shown");
      const asked = area("inkline-test-asked");
      try {
        // Each draws a frame as it measures its font, too.
        shown.area.render();
        await frames();
        const shownBefore = shown.drawn();
        const askedBefore = asked.drawn();
        // Asked for once it is disposed, with no frame of its own waiting.
        shown.area.dispose();
        shown.area.render();
        // Asked for, and disposed of before its frame.
        asked.area.render();
        asked.area.dispose();
        await frames();
        return {
          shown: [shownBefore, shown.drawn()],
          asked: [askedBefore, asked.drawn()],
        };
      } finally {
        shown.area.dispose();
        asked.area.dispose();
        parent.remove();
      }
    });
    const [shownBefore] = drawn.shown;
    const [askedBefore] = drawn.asked;
    expect(shownBefore).toBeGreaterThan(0);
    expect(drawn).toEqual({
      shown: [shownBefore, shownBefore],
      asked: [askedBefore, askedBefore],
    });
  });

  it("undoes, redoes, and erases", async function () {
    await insert();
    await draw([
      [0.3, 0.5],
      [0.7, 0.5],
    ]);
    await draw([
      [0.3, 0.3],
      [0.7, 0.3],
    ]);
    await browser.keys(["Control", "z"]);
    await browser.keys(["Control", "Shift", "z"]);
    await browser.keys(["Control", "z"]);
    await browser.keys(["e"]);
    await draw([
      [0.5, 0.4],
      [0.5, 0.6],
    ]);
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    const record = JSON.parse(await recordOf("001.ink.png")) as {
      strokes: { tool: string }[];
    };
    expect(record.strokes.map((stroke) => stroke.tool)).toEqual([
      "pen",
      "eraser",
    ]);
  });

  it("maps the pointer to the drawing inside the surface's border", async function () {
    await insert();
    await settledSurface();
    const origin = await surfaceOrigin();
    expect(origin.border).toBeGreaterThan(0);
    const x = Math.round(origin.left + 100);
    const y = Math.round(origin.top + 40);
    await clickAt(x, y);
    await browser.waitUntil(async () => (await storedDrafts()).length === 1);
    const [draft] = await storedDrafts();
    const [pointX, pointY] = draft?.strokes[0]?.points ?? [];
    expect(
      Math.abs(
        (pointX ?? Number.NaN) -
          (origin.x + (x - origin.left) / origin.scale) * 16,
      ),
    ).toBeLessThanOrEqual(0.5);
    expect(
      Math.abs((pointY ?? Number.NaN) - ((y - origin.top) / origin.scale) * 16),
    ).toBeLessThanOrEqual(0.5);
  });

  it("shows a symbol wider than the usual view whole", async function () {
    await browser.executeObsidian(async ({ app }) => {
      const { canvas } = window.inklineTest;
      const stroke = (x: number) =>
        ({
          tool: "pen",
          size: 256,
          points: [x * 16, 1600, x * 16, 1920],
        }) as const;
      const { bytes } = await canvas.saveInk(
        { strokes: [stroke(100), stroke(1100)] },
        undefined,
      );
      await app.vault.createBinary("wide.ink.png", bytes.slice().buffer);
    });
    await editFile("wide.ink.png");
    await settledSurface();
    const origin = await surfaceOrigin();
    await clickAt(origin.left + 2, origin.top + 40);
    await browser.waitUntil(
      async () => (await storedDrafts())[0]?.strokes.length === 3,
    );
    const [draft] = await storedDrafts();
    // Left of the symbol's first stroke, at 8 pixels: the view starts before.
    expect(draft?.strokes[2]?.points[0]).toBeLessThan(0);
  });

  it("lets only the pointer already drawing draw, whatever kind each is", async function () {
    await insert();
    const { width, height } = await settledSurface();
    // Actions run together take a found element, not a query.
    const canvas = await surface().getElement();
    const at = (x: number, y: number) => ({
      origin: canvas,
      x: Math.round((x - 0.5) * width),
      y: Math.round((y - 0.5) * height),
    });
    await browser.actions([
      browser
        .action("pointer", { id: "palm", parameters: { pointerType: "touch" } })
        .move(at(0.2, 0.8))
        .down()
        .move({ ...at(0.25, 0.8), duration: 50 })
        .pause(200)
        .move({ ...at(0.3, 0.8), duration: 50 })
        .up(),
      browser
        .action("pointer", { id: "stylus", parameters: { pointerType: "pen" } })
        .pause(100)
        .move(at(0.5, 0.2))
        .down()
        .move({ ...at(0.6, 0.3), duration: 100 })
        .up(),
    ]);
    await browser.waitUntil(async () => (await storedDrafts()).length === 1);
    const [draft] = await storedDrafts();
    expect(draft?.strokes).toHaveLength(1);
    // The touch's stroke, near the bottom: a pen coming down meanwhile is a
    // second pointer, and pens have no special place since #101.
    expect(draft?.strokes[0]?.points[1]).toBeGreaterThan(96 * 16);
  });

  it("ends a stroke where it was when the drawing area loses the pointer, button still down", async function () {
    // The capture can go with the button still down, as when another window
    // takes the pointer: the stroke ends as it was then, and the rest of that
    // press draws nothing. A press held from one WebDriver command into the
    // next loses it so too (#391); here the page lets it go on purpose,
    // partway, in one command.
    await insert();
    const across = (y: number): [number, number][] =>
      [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((x) => [x, y]);
    /** How far the draft's strokes reach across, in the record's units. */
    const widths = async (count: number): Promise<number[]> => {
      await browser.waitUntil(
        async () => (await storedDrafts())[0]?.strokes.length === count,
        { timeoutMsg: `the draft did not hold ${String(count)} strokes` },
      );
      const [draft] = await storedDrafts();
      return (draft?.strokes ?? []).map(({ points }) => {
        const xs = points.filter((_, index) => index % 2 === 0);
        return Math.max(...xs) - Math.min(...xs);
      });
    };
    await draw(across(0.3));
    const [whole = 0] = await widths(1);
    await browser.execute(() => {
      const canvas = document.querySelector(".inkline-editor .inkline-surface");
      if (!(canvas instanceof HTMLElement)) throw new Error("no surface");
      const box = canvas.getBoundingClientRect();
      // Before the editor's own listener: this move goes on to it, and then
      // the capture is lost.
      const move = (event: PointerEvent): void => {
        if (event.clientX < box.left + 0.45 * box.width) return;
        window.removeEventListener("pointermove", move, true);
        canvas.releasePointerCapture(event.pointerId);
      };
      window.addEventListener("pointermove", move, true);
    });
    await draw(across(0.7));
    const [, cut = 0] = await widths(2);
    // Lost on the move to the middle, it reaches about half as far.
    expect(cut).toBeGreaterThan(0.2 * whole);
    expect(cut).toBeLessThan(0.75 * whole);
    // The editor goes on drawing.
    await draw(across(0.5));
    expect(await widths(3)).toHaveLength(3);
  });

  it("shows a restored drawing whole, even one wider than its file", async function () {
    await browser.executeObsidian(async ({ app }) => {
      const { canvas } = window.inklineTest;
      const stroke = (x: number) =>
        ({
          tool: "pen",
          size: 256,
          points: [x * 16, 1600, x * 16, 1920],
        }) as const;
      const { bytes } = await canvas.saveInk(
        { strokes: [stroke(100), stroke(1100)] },
        undefined,
      );
      await app.vault.createBinary("wide.ink.png", bytes.slice().buffer);
    });
    await editFile("wide.ink.png");
    await browser.$('[data-inkline-button="clear"]').click();
    await browser.keys(["Control", "s"]);
    await waitForStatus("Saved");
    await browser.keys(["Control", "z"]);
    await obsidianPage.disablePlugin("inkline");
    await obsidianPage.enablePlugin("inkline");
    await loadModules();
    // The file now holds the cleared drawing, narrow.
    await editFile("wide.ink.png");
    await clickTop("Restore");
    await settledSurface();
    const origin = await surfaceOrigin();
    const width = await surface().getSize("width");
    await clickAt(origin.left + 2, origin.top + 40);
    await clickAt(origin.left + width - 4, origin.top + 40);
    await browser.waitUntil(
      async () => (await storedDrafts())[0]?.strokes.length === 4,
    );
    const [draft] = await storedDrafts();
    const xs = (draft?.strokes ?? []).map(
      (stroke) => stroke.points[0] ?? Number.NaN,
    );
    // Clicks at both edges land outside both restored strokes.
    expect(xs[2]).toBeLessThan(xs[0] ?? Number.NaN);
    expect(xs[3]).toBeGreaterThan(xs[1] ?? Number.NaN);
  });

  it("draws a straight segment while Shift is held", async function () {
    await insert();
    const { width, height } = await settledSurface();
    const canvas = await surface().getElement();
    const at = (x: number, y: number) => ({
      origin: canvas,
      x: Math.round((x - 0.5) * width),
      y: Math.round((y - 0.5) * height),
    });
    // The pointer wanders, but Shift keeps the stroke straight.
    await browser.actions([
      browser
        .action("key")
        .down(Key.Shift)
        .pause(10)
        .pause(10)
        .pause(10)
        .pause(10)
        .up(Key.Shift),
      browser
        .action("pointer", { parameters: { pointerType: "mouse" } })
        .move(at(0.3, 0.3))
        .down()
        .move({ ...at(0.5, 0.8), duration: 50 })
        .move({ ...at(0.7, 0.4), duration: 50 })
        .up(),
    ]);
    await browser.waitUntil(async () => (await storedDrafts()).length === 1);
    const [draft] = await storedDrafts();
    const points = draft?.strokes[0]?.points ?? [];
    const x0 = points[0] ?? 0;
    const y0 = points[1] ?? 0;
    const x1 = points.at(-2) ?? 0;
    const y1 = points.at(-1) ?? 0;
    const length = Math.hypot(x1 - x0, y1 - y0);
    expect(length).toBeGreaterThan(16 * 50);
    // Every point within a pixel (16 units) of the line from end to end.
    for (let index = 0; index < points.length; index += 2) {
      const x = points[index] ?? 0;
      const y = points[index + 1] ?? 0;
      const off =
        Math.abs((x1 - x0) * (y0 - y) - (x0 - x) * (y1 - y0)) / length;
      expect(off).toBeLessThan(16);
    }
  });

  it("saves a stroke drawn in straight parts with Shift as a stroke for each part, which meet round outside a corner and sharp inside it", async function () {
    await insert();
    await settledSurface();
    await stepBrushSize(24);
    // In one press: down with Shift, on a little freehand along the line
    // across, and across with Shift. An L, its corner turning a right angle.
    await drawShifted([
      { at: [0.3, 0.2], shift: false },
      { at: [0.3, 0.75], shift: true },
      { at: [0.33, 0.75], shift: false },
      { at: [0.75, 0.75], shift: true },
    ]);
    const drafted = async (): Promise<number> =>
      (await storedDrafts()).at(0)?.strokes.length ?? 0;
    await browser.waitUntil(async () => (await drafted()) === 3, {
      timeoutMsg: "the draft never held a stroke for each part",
    });
    await saveScreenshot(
      "drawing-straight-parts",
      browser.$(".inkline-editor"),
    );
    // One Undo takes back the whole stroke, and Redo brings it back.
    await browser.keys(["Control", "z"]);
    await browser.waitUntil(async () => (await drafted()) === 0, {
      timeoutMsg: "one Undo left part of the stroke",
    });
    await browser.keys(["Control", "Shift", "z"]);
    await browser.waitUntil(async () => (await drafted()) === 3, {
      timeoutMsg: "Redo did not bring the whole stroke back",
    });
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    const record = JSON.parse(await recordOf("001.ink.png")) as {
      strokes: Stroke[];
    };
    const [down, along, across, ...rest] = record.strokes;
    expect(rest).toEqual([]);
    for (const part of [down, along, across]) {
      expect(part).toMatchObject({ tool: "pen", size: 384 });
      expect(part).not.toHaveProperty("kind");
      expect(part).not.toHaveProperty("cut");
    }
    // Each part starts where the one before it ends.
    expect(down?.points.slice(-2)).toEqual(along?.points.slice(0, 2));
    expect(along?.points.slice(-2)).toEqual(across?.points.slice(0, 2));
    const [cx = 0, cy = 0] = (down?.points.slice(-2) ?? []).map(
      (value) => value / 16,
    );
    expect(across?.points.at(-1)).toBe(cy * 16);
    const at = (dx: number, dy: number) => ({ x: cx + dx, y: cy + dy });
    // The brush is 24 wide. Within the right angle, 8 pixels above the
    // line across, where one stroke turning there left a fillet, as
    // session.test.ts measures; and past the sharp inner corner, 15 from
    // both lines. Outside, within the round end, 10 from the corner; and 16
    // from it, past the round end, which a square corner would reach.
    const ink = await savedAlpha([
      at(15, -8),
      at(15, -15),
      at(-7, 7),
      at(-11, 11),
    ]);
    console.log("Corner", JSON.stringify({ corner: at(0, 0), ink }));
    expect(ink.alpha[0]).toBeGreaterThan(250);
    expect(ink.alpha[1]).toBe(0);
    expect(ink.alpha[2]).toBeGreaterThan(250);
    expect(ink.alpha[3]).toBe(0);
    expect(ink.redrawn).toBe(0);
  });

  // Clearing with Delete and Backspace is shortcuts.e2e.ts's, and Fit while
  // zoomed in zoom.e2e.ts's.
  it("fits the drawing in view with F", async function () {
    await insert();
    await draw([
      [0.05, 0.4],
      [0.1, 0.6],
    ]);
    await browser.waitUntil(async () => (await storedDrafts()).length === 1);
    const before = (await storedDrafts())[0]?.strokes[0]?.points ?? [];
    const centre = ((before[0] ?? 0) + (before.at(-2) ?? 0)) / 2 / 16;
    await browser.keys(["Shift", "f"]);
    // The surface shows the drawing in its middle now.
    await browser.waitUntil(async () =>
      browser.execute(() => {
        const canvas = activeDocument.querySelector(
          ".inkline-editor .inkline-surface",
        );
        if (canvas?.instanceOf(HTMLCanvasElement) !== true) {
          throw new Error("no surface");
        }
        const y = Math.round(canvas.height / 2);
        for (let x = canvas.width * 0.4; x < canvas.width * 0.6; x++) {
          if (window.inklineTest.pictures.inkAt(canvas, Math.round(x), y).ink) {
            return true;
          }
        }
        return false;
      }),
    );
    // A dot there lands near its centre.
    await draw([[0.5, 0.2]]);
    await browser.waitUntil(
      async () => (await storedDrafts())[0]?.strokes.length === 2,
    );
    const dot = (await storedDrafts())[0]?.strokes[1]?.points ?? [];
    expect(Math.abs((dot[0] ?? 0) / 16 - centre)).toBeLessThan(16);
  });

  it("lets a text field have the keys it types", async function () {
    await insert();
    await draw(zigzag);
    await browser.waitUntil(async () => (await storedDrafts()).length === 1);
    await browser.execute(() => {
      const content = document.querySelector(".inkline-editor .modal-content");
      if (content === null) throw new Error("no editor");
      const field = content.createEl("input", { type: "text" });
      field.addClass("inkline-test-field");
      field.focus();
    });
    await browser.keys(["e", "2", "3", "Backspace"]);
    const eraser = browser.$('[data-inkline-button="erase"]');
    expect(await eraser.getAttribute("aria-pressed")).toBe("false");
    expect(
      await browser.execute(() => {
        const field = document.querySelector(".inkline-test-field");
        return field instanceof HTMLInputElement ? field.value : "";
      }),
    ).toBe("e2");
    // Away from the field, the keys are the editor's again. Backspace left
    // the drawing alone, so the click's dot is its second stroke.
    await surface().click();
    await browser.waitUntil(
      async () => (await storedDrafts())[0]?.strokes.length === 2,
    );
    await browser.keys(["e"]);
    await browser.waitUntil(
      async () => (await eraser.getAttribute("aria-pressed")) === "true",
    );
  });
});
