import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";
import { wheelFactor } from "../../../src/editor/picture-placement.ts";
import { unitsPerPixel, type Stroke } from "../../../src/format/record.ts";
import { loadModules } from "../support/browser.ts";
import { clickTop } from "../support/dialogs.ts";
import {
  editFile,
  inklineOn,
  insert,
  pressed,
  strokeCount,
  turnOnGrid,
  waitClosed,
} from "../support/editing.ts";
import {
  chooseTool,
  draw,
  editorOpen,
  markEditor,
  settledSurface,
  storedDrafts,
  waitForNext,
  surface,
  waitForStatus,
} from "../support/editor.ts";
import { undoStubs } from "../support/faults.ts";
import { editorGrid } from "../support/grid.ts";
import { click } from "../support/pointer.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { scrollBar } from "../support/scroll-bar.ts";
import { startOver } from "../support/start-over.ts";
import {
  near,
  pastePicture,
  pictureHint,
  pictureShown,
  surfaceLayout,
  waitForPicture,
} from "../support/tracing.ts";
import {
  createSymbol,
  recordOf,
  savedAlpha,
  savedBase,
  symbolFiles,
  type PixelSize,
} from "../support/vault-files.ts";

/** A rectangle on a picture, in its pixels and a CSS colour. */
interface Mark {
  x: number;
  y: number;
  width: number;
  height: number;
  colour: string;
}

/** Copies a picture of `ground` with `marks` on it, and pastes it. */
async function pasteMarked(
  width: number,
  height: number,
  ground: string,
  marks: Mark[],
): Promise<void> {
  await browser.execute(
    async (w, h, fill, drawn) => {
      await window.inklineTest.pictures.copyPicture(w, h, fill, drawn);
    },
    width,
    height,
    ground,
    marks,
  );
  await browser.keys(["Control", "v"]);
  await waitForStatus("Tracing over the picture");
}

/** A 40 px picture of `ground` with a 20 px square of `ink` in its middle. */
function squareOn(ground: string, ink: string): Parameters<typeof pasteMarked> {
  return [
    40,
    40,
    ground,
    [{ x: 10, y: 10, width: 20, height: 20, colour: ink }],
  ];
}

/** Drops a picture of `ground` with `marks` on it on the surface. */
async function dropMarked(
  width: number,
  height: number,
  ground: string,
  marks: Mark[],
): Promise<void> {
  await browser.execute(
    async (w, h, fill, drawn) => {
      const { pictures } = window.inklineTest;
      const canvas = activeDocument.querySelector(
        ".inkline-editor .inkline-surface",
      );
      if (canvas === null) throw new Error("no surface");
      const blob = await pictures.picture(w, h, fill, drawn);
      pictures.drop(
        canvas,
        new File([blob], "dropped.png", { type: "image/png" }),
      );
    },
    width,
    height,
    ground,
    marks,
  );
  await waitForStatus("Tracing over the picture");
}

/**
 * How many times larger than its own pixels {@link enlarge} shows a picture:
 * between 2 and 3, so that Make ink samples it three times finer.
 */
const enlarged = 2.5;

/**
 * Scales the picture up {@link enlarged} times about its middle, with the
 * wheel, as a person enlarges a small screenshot: a picture comes at its own
 * size.
 */
async function enlarge(): Promise<void> {
  await browser.keys(["m"]);
  // A turn of this many pixels scales the picture by `enlarged`.
  const deltaY = Math.round(Math.log(enlarged) / Math.log(wheelFactor(-1)));
  await browser
    .action("wheel")
    .scroll({ origin: surface(), x: 0, y: 0, deltaX: 0, deltaY: -deltaY })
    .perform();
  await browser.keys(["m"]);
}

/**
 * Whether the surface shows ink at `fx`, `fy` of the way across and down a
 * square picture `side` pixels across where a new symbol's surface shows it,
 * about the middle of a capital.
 */
async function inkInPicture(
  fx: number,
  fy: number,
  side: number,
): Promise<boolean> {
  const { factor, middle, capTop } = await surfaceLayout();
  const top = (capTop + 144) / 2 - side / 2;
  return browser.execute(
    (x, y) => {
      const canvas = activeDocument.querySelector(
        ".inkline-editor .inkline-surface",
      );
      if (canvas?.instanceOf(HTMLCanvasElement) !== true) {
        throw new Error("no surface");
      }
      return window.inklineTest.pictures.inkAt(canvas, x, y).ink;
    },
    Math.round(middle + (fx - 0.5) * side * factor),
    Math.round((top + fy * side) * factor),
  );
}

/**
 * Erases across the middle of where a new symbol's square picture `side`
 * pixels across first sits, from past one side to past the other.
 */
async function eraseThroughPicture(side: number): Promise<void> {
  const { factor, middle, capTop } = await surfaceLayout();
  const size = await browser.execute(() => {
    const canvas = activeDocument.querySelector(
      ".inkline-editor .inkline-surface",
    );
    if (canvas?.instanceOf(HTMLCanvasElement) !== true) {
      throw new Error("no surface");
    }
    return { width: canvas.width, height: canvas.height };
  });
  const y = (((capTop + 144) / 2) * factor) / size.height;
  await chooseTool("erase");
  await draw([
    [(middle - side * factor) / size.width, y],
    [middle / size.width, y],
    [(middle + side * factor) / size.width, y],
  ]);
}

/** Whether the controls that make ink are showing. */
async function makingInk(): Promise<boolean> {
  return browser.$(".inkline-convert").isDisplayed();
}

/** The threshold's slider. */
function thresholdSlider(): ChainablePromiseElement {
  return browser.$(".inkline-convert input[type=range]");
}

/** Sets the threshold as dragging its slider does. */
async function setThreshold(value: number): Promise<void> {
  await browser.execute((wanted) => {
    const slider = activeDocument.querySelector(
      ".inkline-convert input[type=range]",
    );
    if (slider?.instanceOf(HTMLInputElement) !== true) {
      throw new Error("no slider");
    }
    slider.value = String(wanted);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
}

/**
 * Whether the surface shows ink, in the text colour, in the middle of where
 * a new symbol's picture first sits.
 */
async function inkInMiddle(): Promise<boolean> {
  const { factor, capTop } = await surfaceLayout();
  return browser.execute(
    (y) => {
      const canvas = activeDocument.querySelector(
        ".inkline-editor .inkline-surface",
      );
      if (canvas?.instanceOf(HTMLCanvasElement) !== true) {
        throw new Error("no surface");
      }
      return window.inklineTest.pictures.inkAt(
        canvas,
        Math.round(canvas.width / 2),
        y,
      ).ink;
    },
    Math.round(((capTop + 144) / 2) * factor),
  );
}

/**
 * The size of a saved symbol's base layer, in its pixels, after checking that
 * it is on the image's own pixels, one for one, and, with no strokes over it,
 * that the image's ink is all of it.
 */
async function baseSize(path: string): Promise<PixelSize | undefined> {
  const { base, drawn, ink, strokes } = await savedBase(path);
  expect(base).toEqual(drawn);
  if (strokes === 0) expect(base).toEqual(ink);
  return base;
}

/**
 * Expects a size between `least` and `most` pixels each way: the ink's edges
 * fall between the image's pixels, wherever the picture puts them.
 */
function expectSize(
  size: PixelSize | undefined,
  least: [number, number],
  most: [number, number] = [least[0] + 2, least[1] + 2],
): void {
  expect(size?.width).toBeGreaterThanOrEqual(least[0]);
  expect(size?.width).toBeLessThanOrEqual(most[0]);
  expect(size?.height).toBeGreaterThanOrEqual(least[1]);
  expect(size?.height).toBeLessThanOrEqual(most[1]);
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

  describe("making ink of a picture", function () {
    it("makes ink by a threshold, as one step that Undo takes back", async function () {
      await insert();
      await browser.keys(["i"]);
      await waitForStatus(
        "Paste, drop, or choose a picture first, to make ink of it",
      );
      expect(await makingInk()).toBe(false);
      await pasteMarked(...squareOn("white", "black"));
      await enlarge();
      await browser.keys(["i"]);
      expect(await makingInk()).toBe(true);
      expect(await pressed("ink")).toBe("true");
      // Black on white: the middle of the values between, and dark ink.
      expect(await thresholdSlider().getValue()).toBe("128");
      expect(await pressed("light")).toBe("false");
      expect(await pictureHint()).toBe("Adjust Threshold, then select Apply.");
      // The preview shows the square as ink, before anything is made.
      await browser.waitUntil(inkInMiddle);
      await saveScreenshot("editor-making-ink");
      expect(await storedDrafts()).toHaveLength(0);
      await browser.$('[data-inkline-button="apply"]').click();
      await waitForStatus("Made ink of the picture; Undo takes it back");
      expect(await makingInk()).toBe(false);
      expect(
        await browser.execute(
          () =>
            activeDocument.activeElement?.classList.contains(
              "inkline-surface",
            ) === true,
        ),
      ).toBe(true);
      await browser.waitUntil(
        async () => (await storedDrafts())[0]?.base === "kept",
      );
      await browser.keys(["Control", "z"]);
      await browser.waitUntil(async () => (await storedDrafts()).length === 0);
      expect(await inkInMiddle()).toBe(false);
      await browser.keys(["Control", "Shift", "z"]);
      await browser.waitUntil(
        async () => (await storedDrafts())[0]?.base === "kept",
      );
      await browser.keys(["Control", "Enter"]);
      await waitClosed();
      // The square, 20 of the picture's pixels, enlarged to 50 document pixels
      // and saved on the image's own.
      expectSize(await baseSize("001.ink.png"), [50, 50]);
    });

    it("makes ink whole over eraser strokes drawn before it, which later ones erase", async function () {
      await insert();
      const { capTop } = await surfaceLayout();
      // Over nothing, where the picture's square will be.
      await eraseThroughPicture(40);
      await pasteMarked(...squareOn("white", "black"));
      await browser.keys(["i"]);
      // The preview and the ink made show the square whole.
      await browser.waitUntil(async () => inkInPicture(0.5, 0.5, 40));
      await browser.$('[data-inkline-button="apply"]').click();
      await waitForStatus("Made ink of the picture");
      expect(await inkInPicture(0.5, 0.5, 40)).toBe(true);
      // An eraser stroke drawn after it erases it, until undone.
      await eraseThroughPicture(40);
      await browser.waitUntil(async () => !(await inkInPicture(0.5, 0.5, 40)));
      await browser.keys(["Control", "z"]);
      await browser.waitUntil(async () => inkInPicture(0.5, 0.5, 40));
      await browser.keys(["Control", "Enter"]);
      await waitClosed();
      // The eraser stroke before is drawn into the ink, which cuts nothing.
      expect(await strokeCount("001.ink.png")).toBe(0);
      expectSize(await baseSize("001.ink.png"), [20, 20], [21, 21]);
      const { alpha } = await savedAlpha([
        // The square's middle, past the side bearing.
        { x: 8 + 10, y: (capTop + 144) / 2 },
      ]);
      expect(alpha[0]).toBeGreaterThan(200);
    });

    it("keeps the original base and pen strokes without a pixel readback", async function () {
      const result = await browser.execute(async () => {
        const { canvas } = window.inklineTest;
        const made = await canvas.baseFromInk(
          {
            alpha: new Uint8ClampedArray(40 * 40).fill(255),
            width: 40,
            height: 40,
            x: 100,
            y: 60,
          },
          0.5,
        );
        const strokes: Stroke[] = [
          { tool: "pen", size: 128, points: [800, 640, 2400, 640] },
        ];
        const context = made.drawable.image.getContext("2d");
        if (context === null) throw new Error("no context");
        const read = context.getImageData.bind(context);
        let readbacks = 0;
        context.getImageData = (...args) => {
          readbacks++;
          return read(...args);
        };
        const joined = await canvas.inkOverStrokes(made, strokes);
        return {
          readbacks,
          sameLayer: joined.layer === made.layer,
          sameDrawable: joined.drawable === made.drawable,
          sameStrokes: joined.strokes === strokes,
          under: joined.under,
        };
      });
      expect(result).toEqual({
        readbacks: 0,
        sameLayer: true,
        sameDrawable: true,
        sameStrokes: true,
        under: 1,
      });
    });

    it("draws the strokes before the ink into it as they look, up to the last eraser stroke that would cut it", async function () {
      const result = await browser.execute(async () => {
        const { canvas, render } = window.inklineTest;
        // A square of ink, 100 to 120 across and 60 to 80 down.
        const made = await canvas.baseFromInk(
          {
            alpha: new Uint8ClampedArray(20 * 20).fill(255),
            width: 20,
            height: 20,
            x: 100,
            y: 60,
          },
          1,
        );
        const line = (tool: Stroke["tool"], points: number[]): Stroke => ({
          tool,
          size: 128,
          points: points.map((value) => value * 16),
        });
        const strokes = [
          // A pen above the square, then an eraser through both, ...
          line("pen", [50, 40, 150, 40]),
          line("eraser", [110, 20, 110, 100]),
          // ... a pen below it, and an eraser that misses it.
          line("pen", [50, 90, 150, 90]),
          line("eraser", [200, 20, 200, 100]),
        ];
        const joined = await canvas.inkOverStrokes(made, strokes);
        // What the preview shows: the strokes, then the square over them.
        const drawn = (
          some: readonly Stroke[],
          base: typeof made.drawable,
        ): Uint8ClampedArray => {
          const surface = new OffscreenCanvas(260, 192);
          const context = surface.getContext("2d");
          if (context === null) throw new Error("no context");
          render.drawInk(context, some, base);
          return context.getImageData(0, 0, 260, 192).data;
        };
        const shown = drawn(strokes, { ...made.drawable, over: true });
        const now = drawn(joined.strokes, joined.drawable);
        let worst = 0;
        for (let at = 3; at < now.length; at += 4) {
          worst = Math.max(worst, Math.abs((now[at] ?? 0) - (shown[at] ?? 0)));
        }
        const alpha = (x: number, y: number): number =>
          now[(y * 260 + x) * 4 + 3] ?? 0;
        // With only the eraser that misses it, the square goes under them.
        const missed = await canvas.inkOverStrokes(made, [
          strokes[0],
          strokes[3],
        ] as Stroke[]);
        return {
          under: joined.under,
          kept:
            joined.strokes.length === 2 &&
            joined.strokes[0] === strokes[2] &&
            joined.strokes[1] === strokes[3],
          onPixels:
            joined.layer.x % 16 === 0 &&
            joined.layer.y % 16 === 0 &&
            joined.layer.width % 16 === 0 &&
            joined.layer.height % 16 === 0,
          worst,
          square: alpha(110, 70),
          cut: alpha(110, 40),
          pen: alpha(70, 40),
          missedSame:
            missed.layer === made.layer && missed.strokes.length === 2,
        };
      });
      expect(result.under).toBe(4);
      expect(result.kept).toBe(true);
      expect(result.onPixels).toBe(true);
      // The square whole where the eraser ran, the pen still cut there.
      expect(result.square).toBe(255);
      expect(result.cut).toBe(0);
      expect(result.pen).toBeGreaterThan(200);
      // As the preview showed it, but for the rounding of the order of draws.
      expect(result.worst).toBeLessThanOrEqual(2);
      expect(result.missedSame).toBe(true);
    });

    it("keeps off-line pen strokes when Make ink follows a save that dropped an idle eraser", async function () {
      const result = await browser.execute(async () => {
        const { canvas, document, render } = window.inklineTest;
        const strokes: Stroke[] = [
          { tool: "pen", size: 192, points: [64 * 16, 64 * 16] },
          { tool: "pen", size: 192, points: [64 * 16, -24 * 16] },
          { tool: "eraser", size: 192, points: [104 * 16, 96 * 16] },
        ];
        const make = async (some: readonly Stroke[]) => {
          const picture = await canvas.baseFromInk(
            {
              alpha: new Uint8ClampedArray(16).fill(255),
              width: 4,
              height: 4,
              x: 102,
              y: 94,
            },
            1,
          );
          return canvas.inkOverStrokes(picture, some);
        };
        const before = await make(strokes);
        const first = await canvas.saveInk({ strokes }, undefined);
        const opened = await canvas.openInk(first.bytes);
        if (opened.kind !== "editable") throw new Error(opened.kind);
        const after = await make(
          document.moveDocument(opened.document, first.left).strokes,
        );
        const drawn = (
          made: typeof before,
          down: number,
        ): Uint8ClampedArray => {
          const surface = new OffscreenCanvas(150, 192);
          const context = surface.getContext("2d", {
            willReadFrequently: true,
          });
          if (context === null) throw new Error("no context");
          context.translate(0, down);
          render.drawInk(context, made.strokes, made.drawable);
          return context.getImageData(0, 0, surface.width, surface.height).data;
        };
        const untrimmed = drawn(before, 0);
        const trimmed = drawn(after, 0);
        const moved = drawn(after, 48);
        return {
          joinedBefore: before.strokes.length,
          leftAfter: after.strokes.length,
          sameImage: untrimmed.every(
            (value, at) => at % 4 !== 3 || value === trimmed[at],
          ),
          returnedDot: moved[(24 * 150 + 64) * 4 + 3],
        };
      });
      expect(result).toEqual({
        joinedBefore: 0,
        leftAfter: 2,
        sameImage: true,
        returnedDot: 255,
      });
    });

    it("joins an eraser stroke that reaches the ink only past its points' reach, and only the strokes that leave ink", async function () {
      const result = await browser.execute(async () => {
        const { canvas, render } = window.inklineTest;
        /** Ink of a rectangle from `x`, `y`, `width` by `height`. */
        const rectangle = (x: number, y: number, width: number, height = 20) =>
          canvas.baseFromInk(
            {
              alpha: new Uint8ClampedArray(width * height).fill(255),
              width,
              height,
              x,
              y,
            },
            1,
          );
        const line = (
          tool: Stroke["tool"],
          size: number,
          points: number[],
        ): Stroke => ({ tool, size: size * 16, points });
        // A short eraser stroke 6 pixels wide, its points 3 pixels right of
        // the ink's edge at 97, where its outline still reaches pixel 96.
        const edge = line("eraser", 6, [1600, 1600, 1624, 1600]);
        const made = await rectangle(80, 90, 17);
        const joined = await canvas.inkOverStrokes(made, [edge]);
        const drawn = (
          some: readonly Stroke[],
          base: typeof made.drawable,
        ): Uint8ClampedArray => {
          const surface = new OffscreenCanvas(140, 192);
          const context = surface.getContext("2d");
          if (context === null) throw new Error("no context");
          render.drawInk(context, some, base);
          return context.getImageData(0, 0, 140, 192).data;
        };
        const shown = drawn([edge], { ...made.drawable, over: true });
        const now = drawn(joined.strokes, joined.drawable);
        let worst = 0;
        for (let at = 3; at < now.length; at += 4) {
          worst = Math.max(worst, Math.abs((now[at] ?? 0) - (shown[at] ?? 0)));
        }
        // A dot erased far to the left, and an eraser stroke through a
        // square 4200 pixels along: only the square is left to join.
        const dot = line("pen", 16, [0, 1600]);
        const through = line("eraser", 8, [67200, 1440, 67200, 1760]);
        const far = await rectangle(4190, 90, 20);
        const erased = await canvas.inkOverStrokes(far, [
          dot,
          line("eraser", 32, [0, 1600]),
          through,
        ]);
        // The dot left, the two are wider than a base layer can be.
        let refused = "";
        try {
          await canvas.inkOverStrokes(far, [dot, through]);
        } catch (error) {
          refused = error instanceof RangeError ? error.message : "other";
        }
        return {
          edgeJoined: joined.strokes.length === 0 && joined.under === 1,
          worst,
          edgePixel: now[(99 * 140 + 96) * 4 + 3] ?? 0,
          erasedStrokes: erased.strokes.length,
          erasedWidth: erased.layer.width / 16,
          refused,
        };
      });
      expect(result.edgeJoined).toBe(true);
      expect(result.edgePixel).toBe(255);
      expect(result.worst).toBeLessThanOrEqual(2);
      expect(result.erasedStrokes).toBe(0);
      expect(result.erasedWidth).toBeLessThanOrEqual(22);
      expect(result.refused).toContain("wider than a base layer can be");
    });

    it("makes ink of a picture at its own size from its own pixels", async function () {
      await insert();
      await pasteMarked(...squareOn("white", "black"));
      await browser.keys(["i"]);
      await browser.waitUntil(inkInMiddle);
      await browser.$('[data-inkline-button="apply"]').click();
      await waitForStatus("Made ink of the picture");
      await browser.keys(["Control", "Enter"]);
      await waitClosed();
      // A document pixel to each of the picture's: the square's 20, and one
      // more where its edges fall between the image's pixels.
      expectSize(await baseSize("001.ink.png"), [20, 20], [21, 21]);
    });

    it("makes light ink of a light symbol on a dark ground", async function () {
      await insert();
      await pasteMarked(...squareOn("black", "white"));
      await enlarge();
      await browser.keys(["i"]);
      expect(await pressed("light")).toBe("true");
      await browser.waitUntil(inkInMiddle);
      await browser.$('[data-inkline-button="apply"]').click();
      await waitForStatus("Made ink of the picture");
      await browser.keys(["Control", "Enter"]);
      await waitClosed();
      expectSize(await baseSize("001.ink.png"), [50, 50]);
    });

    it("starts with a symbol cropped close as the ink, though it is most of the picture", async function () {
      await insert();
      // A 36 px square in a 40 px picture, four fifths of it, with a margin
      // of 2 px, as a sign cropped close from a screenshot: 5 document pixels
      // once enlarged.
      const closeCrop = (ground: string, ink: string) =>
        pasteMarked(40, 40, ground, [
          { x: 2, y: 2, width: 36, height: 36, colour: ink },
        ]);
      const side = 40 * enlarged;
      await closeCrop("white", "black");
      await enlarge();
      await browser.keys(["i"]);
      expect(await pressed("light")).toBe("false");
      await browser.waitUntil(inkInMiddle);
      // The margin is the ground, not ink.
      expect(await inkInPicture(0.025, 0.5, side)).toBe(false);
      await saveScreenshot("make-ink-close-crop", browser.$(".inkline-editor"));
      await browser.$('[data-inkline-button="cancel"]').click();
      await waitForStatus("No ink made");
      await closeCrop("black", "white");
      await enlarge();
      await browser.keys(["i"]);
      expect(await pressed("light")).toBe("true");
      await browser.waitUntil(inkInMiddle);
      expect(await inkInPicture(0.025, 0.5, side)).toBe(false);
    });

    it("makes ink only of what the surface shows across", async function () {
      await insert();
      // Three symbols in a row: enlarged, only the middle one is on the
      // surface.
      const square = (x: number) => ({
        x,
        y: 10,
        width: 20,
        height: 20,
        colour: "black",
      });
      await pasteMarked(500, 40, "white", [
        square(10),
        square(240),
        square(470),
      ]);
      await enlarge();
      await browser.keys(["i"]);
      await browser.waitUntil(inkInMiddle);
      await browser.$('[data-inkline-button="apply"]').click();
      await waitForStatus("Made ink of the picture");
      await browser.keys(["Control", "Enter"]);
      await waitClosed();
      expectSize(await baseSize("001.ink.png"), [50, 50]);
    });

    it("makes ink of what the surface shows far along a wide drawing", async function () {
      const starts = [400, 16 * 800, 16 * 1600];
      await createSymbol("wide.ink.png", starts);
      await editFile("wide.ink.png");
      await settledSurface();
      const { track } = await scrollBar();
      await click({
        x: Math.round(track.right - 2),
        y: Math.round((track.top + track.bottom) / 2),
      });
      await browser.waitUntil(async () => (await scrollBar()).value === "100");
      const { across } = await surfaceLayout();
      // Two squares, of which enlarged the first is on the surface, in its
      // middle, and the other past its edge.
      const square = (x: number) => ({
        x,
        y: 10,
        width: 20,
        height: 20,
        colour: "black",
      });
      await pasteMarked(500, 40, "white", [square(240), square(470)]);
      await enlarge();
      await browser.keys(["i"]);
      await browser.waitUntil(inkInMiddle);
      await saveScreenshot("make-ink-far-along");
      await browser.$('[data-inkline-button="apply"]').click();
      await waitForStatus("Made ink of the picture");
      await browser.keys(["Control", "Enter"]);
      await waitClosed();
      expectSize(await baseSize("wide.ink.png"), [50, 50]);
      const record = JSON.parse(await recordOf("wide.ink.png")) as {
        base: { x: number; width: number };
        strokes: { points: number[] }[];
      };
      // In the middle of the view at the drawing's end, half of it back.
      const last = (record.strokes[2]?.points[2] ?? 0) / unitsPerPixel;
      const middle = (record.base.x + record.base.width / 2) / unitsPerPixel;
      expect(last - middle).toBeGreaterThan(across / 2 - 100);
      expect(last - middle).toBeLessThan(across / 2);
    });

    it("previews each threshold, and Cancel makes no ink", async function () {
      await insert();
      // Mid grey on white: ink below the threshold, none above.
      await pasteMarked(...squareOn("white", "rgb(128, 128, 128)"));
      await browser.keys(["i"]);
      await browser.waitUntil(inkInMiddle);
      await setThreshold(100);
      await browser.waitUntil(async () => !(await inkInMiddle()));
      await setThreshold(200);
      await browser.waitUntil(inkInMiddle);
      await browser.$('[data-inkline-button="cancel"]').click();
      await waitForStatus("No ink made");
      expect(await makingInk()).toBe(false);
      await browser.waitUntil(async () => !(await inkInMiddle()));
      // Nothing was made, so nothing asks before closing.
      expect(await storedDrafts()).toHaveLength(0);
      await browser.keys(["Escape"]);
      await waitClosed();
    });

    it("makes the ink being previewed when saving, or says why it cannot", async function () {
      await insert();
      await pasteMarked(...squareOn("white", "rgb(128, 128, 128)"));
      await enlarge();
      await browser.keys(["i"]);
      // No ink at this threshold: the save stops, and the editor stays.
      await setThreshold(100);
      await browser.keys(["Control", "Enter"]);
      await waitForStatus(
        "No ink at this threshold. Adjust Threshold or try Light ink.",
      );
      expect(await editorOpen()).toBe(true);
      expect(await symbolFiles()).toEqual([]);
      await setThreshold(200);
      await browser.keys(["Control", "Enter"]);
      await waitClosed();
      // As in the first test: at 200, the ink stops at the grey's edge.
      expectSize(await baseSize("001.ink.png"), [50, 50]);
    });

    it("makes the ink being previewed on Mod+S, and on Next", async function () {
      await insert();
      // Two greys, one above the other: 150 makes ink of the darker only,
      // 250 of both, so that each save's base layer shows its threshold.
      await pasteMarked(400, 200, "rgb(200, 200, 200)", [
        { x: 0, y: 0, width: 400, height: 100, colour: "rgb(100, 100, 100)" },
      ]);
      await browser.keys(["i"]);
      await setThreshold(150);
      await browser.keys(["Control", "s"]);
      await waitForStatus("Saved");
      expect(await makingInk()).toBe(false);
      expect(await editorOpen()).toBe(true);
      // The darker half, as wide as the picture shows and half as tall.
      const darker = await baseSize("001.ink.png");
      if (darker === undefined) throw new Error("no base layer");
      expect(darker.height).toBeLessThanOrEqual(101);
      expect(Math.abs(darker.width - 4 * darker.height)).toBeLessThanOrEqual(4);
      // Again at 250, and Next, which hands the picture on.
      await browser.keys(["i"]);
      await setThreshold(250);
      await markEditor();
      await browser.keys(["Control", "Shift", "Enter"]);
      await waitForNext(1);
      expect(await pictureHint()).toBe(
        "Tracing over a picture, which is not saved.",
      );
      // Both halves: twice as tall.
      const both = await baseSize("001.ink.png");
      expect(both?.width).toBe(darker.width);
      expect(
        Math.abs((both?.height ?? 0) - 2 * darker.height),
      ).toBeLessThanOrEqual(2);
      expect(await strokeCount("001.ink.png")).toBe(0);
    });

    it("asks before closing over the ink being previewed, and Save makes it", async function () {
      await insert();
      await pasteMarked(...squareOn("white", "black"));
      await enlarge();
      await browser.keys(["i"]);
      await browser.waitUntil(inkInMiddle);
      await browser.keys(["Escape"]);
      await clickTop("Save");
      await waitClosed();
      expectSize(await baseSize("001.ink.png"), [50, 50]);
    });

    it("makes ink of a light symbol on a transparent ground", async function () {
      await insert();
      await dropMarked(...squareOn("rgba(0, 0, 0, 0)", "white"));
      await enlarge();
      await browser.keys(["i"]);
      expect(await pressed("light")).toBe("true");
      await browser.waitUntil(inkInMiddle);
      // The ground stays empty.
      expect(await inkInPicture(0.1, 0.1, 40 * enlarged)).toBe(false);
      await browser.$('[data-inkline-button="apply"]').click();
      await waitForStatus("Made ink of the picture");
      await browser.keys(["Control", "Enter"]);
      await waitClosed();
      // The square's own alpha fades over one of the samples, three to each of
      // its pixels, past its edge on each side (#96).
      expectSize(await baseSize("001.ink.png"), [50, 50], [54, 54]);
    });

    it("leaves no ink at one end of the slider and all at the other", async function () {
      await insert();
      await pasteMarked(...squareOn("white", "black"));
      await browser.keys(["i"]);
      await browser.waitUntil(inkInMiddle);
      expect(await inkInPicture(0.1, 0.1, 40)).toBe(false);
      await setThreshold(-1000);
      await browser.waitUntil(async () => !(await inkInMiddle()));
      expect(await thresholdSlider().getValue()).toBe("-16");
      await setThreshold(1000);
      await browser.waitUntil(async () => inkInPicture(0.1, 0.1, 40));
      expect(await thresholdSlider().getValue()).toBe("272");
    });

    it("explains how to bring the picture into view, and fits to the ink", async function () {
      await insert();
      await pasteMarked(...squareOn("white", "black"));
      // Off the surface to the right: 5 em, in grid cells, which the arrow
      // keys go by with Snap on; then the grid hidden, as it was.
      await turnOnGrid();
      const { spacing } = await editorGrid();
      await browser.keys(["m"]);
      for (let step = 0; step < Math.ceil(640 / spacing); step++) {
        await browser.keys(["ArrowRight"]);
      }
      await browser.keys("g");
      await browser.keys(["i"]);
      await browser.$('[data-inkline-button="apply"]').click();
      await waitForStatus(
        "No ink made. Use Move picture to bring the marks into view.",
      );
      expect(await makingInk()).toBe(true);
      // The row stays open, and the focus stays in it, on Apply.
      await browser.waitUntil(async () =>
        browser.execute(
          () =>
            activeDocument.activeElement?.getAttribute(
              "data-inkline-button",
            ) === "apply",
        ),
      );
      // Back about 3 em, into view at the right edge, by cells with the grid
      // shown again, then Shift+F fits the ink.
      await browser.keys(["i"]);
      await browser.keys("g");
      for (let step = 0; step < Math.round(400 / spacing); step++) {
        await browser.keys(["ArrowLeft"]);
      }
      await browser.keys("g");
      await browser.keys(["i"]);
      expect(await inkInMiddle()).toBe(false);
      await browser.keys(["Shift", "f"]);
      await browser.waitUntil(inkInMiddle);
    });

    it("makes the ink the surface shows when the threshold moves during Apply", async function () {
      await insert();
      // Two greys, one above the other: 150 makes ink of the darker only,
      // 250 of both.
      await pasteMarked(3000, 1000, "rgb(200, 200, 200)", [
        { x: 0, y: 0, width: 3000, height: 500, colour: "rgb(100, 100, 100)" },
      ]);
      await browser.keys(["i"]);
      await setThreshold(150);
      // In one turn: the encoding of the darker half cannot end before the
      // threshold moves.
      await browser.execute(() => {
        const apply = activeDocument.querySelector(
          '[data-inkline-button="apply"]',
        );
        const slider = activeDocument.querySelector(
          ".inkline-convert input[type=range]",
        );
        if (
          apply?.instanceOf(HTMLElement) !== true ||
          slider?.instanceOf(HTMLInputElement) !== true
        ) {
          throw new Error("no controls");
        }
        apply.click();
        slider.value = "250";
        slider.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await waitForStatus("Made ink of the picture");
      await browser.keys(["Control", "Enter"]);
      await waitClosed();
      // Both greys: the whole picture, three times as wide as it is tall,
      // where the darker alone would be half as tall.
      const both = await baseSize("001.ink.png");
      if (both === undefined) throw new Error("no base layer");
      expect(both.height).toBeGreaterThan(120);
      // Each side's ends fall between the image's pixels.
      expect(Math.abs(both.width / both.height - 3)).toBeLessThan(0.05);
    });

    it("leaves the slider its arrow keys while the picture moves", async function () {
      await insert();
      await pastePicture("red");
      const placed = await waitForPicture((box) => box !== undefined);
      if (placed === undefined) throw new Error("no picture");
      await browser.keys(["m"]);
      await browser.keys(["i"]);
      const before = Number(await thresholdSlider().getValue());
      await thresholdSlider().click();
      await browser.keys(["ArrowRight"]);
      await browser.waitUntil(
        async () => Number(await thresholdSlider().getValue()) !== before,
      );
      await browser.keys(["i"]);
      await waitForStatus("No ink made");
      expect(near(await pictureShown(), placed, 1)).toBe(true);
    });

    it("puts its ink in place of a base layer, one undo away", async function () {
      await insert();
      await pasteMarked(...squareOn("white", "black"));
      await browser.keys(["i"]);
      await browser.$('[data-inkline-button="apply"]').click();
      await waitForStatus("Made ink of the picture; Undo takes it back");
      await browser.waitUntil(
        async () => (await storedDrafts())[0]?.base === "kept",
      );
      const first = (await storedDrafts())[0]?.baseX;
      // Four pixels to the right, then ink again.
      await browser.keys(["m"]);
      for (let step = 0; step < 4; step++) await browser.keys(["ArrowRight"]);
      await browser.keys(["i"]);
      await browser.$('[data-inkline-button="apply"]').click();
      await waitForStatus("in place of the base layer before");
      await browser.waitUntil(
        async () => (await storedDrafts())[0]?.baseX === (first ?? 0) + 4 * 16,
      );
      await browser.keys(["Control", "z"]);
      await browser.waitUntil(
        async () => (await storedDrafts())[0]?.baseX === first,
      );
    });
  });
});
