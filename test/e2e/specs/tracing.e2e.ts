import { browser, expect } from "@wdio/globals";
import { defaultBrushWidth } from "../../../src/editor/brushes.ts";
import { Key } from "webdriverio";
import { obsidianPage } from "wdio-obsidian-service";
import { loadModules } from "../support/browser.ts";
import { setPageZoom } from "../support/cursor.ts";
import {
  inklineOn,
  insert,
  brushSize,
  pressed,
  turnOnGrid,
  waitClosed,
  zigzag,
} from "../support/editing.ts";
import {
  chooseTool,
  draw,
  markEditor,
  settledSurface,
  storedDrafts,
  waitForEditor,
  waitForNext,
  surface,
  waitForStatus,
} from "../support/editor.ts";
import { undoStubs } from "../support/faults.ts";
import { editorGrid } from "../support/grid.ts";
import {
  type Box,
  boxOf,
  dragInWindow,
  inWindow,
  tops,
  watchTops,
} from "../support/pointer.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { setSetting } from "../support/settings.ts";
import { startOver } from "../support/start-over.ts";
import {
  inkShown,
  making,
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
  symbolFiles,
  writeSymbol,
} from "../support/vault-files.ts";

/** `box` moved by `dx` and `dy`. */
function moved(box: Box, dx: number, dy: number): Box {
  return {
    left: box.left + dx,
    top: box.top + dy,
    right: box.right + dx,
    bottom: box.bottom + dy,
  };
}

/** `box` scaled by `factor` about the point `x`, `y`. */
function scaled(box: Box, factor: number, x: number, y: number): Box {
  return {
    left: x - (x - box.left) * factor,
    top: y - (y - box.top) * factor,
    right: x + (box.right - x) * factor,
    bottom: y + (box.bottom - y) * factor,
  };
}

/**
 * Where a new symbol's surface first shows a picture of `width` × `height`
 * pixels: at its own size, or scaled down to fit what the surface shows if
 * larger, with its middle across in the middle and halfway
 * between the cap height and the baseline, kept on the surface.
 */
async function placedBox(width: number, height: number): Promise<Box> {
  const layout = await surfaceLayout();
  const { factor, middle, capTop } = layout;
  const scale = Math.min(1, layout.across / width, 192 / height);
  const across = width * scale;
  const down = height * scale;
  const top = Math.min(Math.max((capTop + 144) / 2 - down / 2, 0), 192 - down);
  return {
    left: middle - (across / 2) * factor,
    top: top * factor,
    right: middle + (across / 2) * factor,
    bottom: (top + down) * factor,
  };
}

/** The middle of `box`. */
function middleOf(box: Box): { x: number; y: number } {
  return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
}

/** How much a notch of the wheel, 100 pixels, scales the picture. */
const notch = Math.exp(100 / 2000);

/** The ink that the full editor opens, to trace over. */
const fullPath = "Trace/trace.ink.png";

/**
 * Drops a file of `type` on the surface: `text`, or a 20 × 60 px blue
 * picture.
 */
async function dropFile(type: string, text?: string): Promise<void> {
  await browser.execute(
    async (fileType, content) => {
      const { pictures } = window.inklineTest;
      const canvas = activeDocument.querySelector(
        ".inkline-editor .inkline-surface",
      );
      if (canvas === null) throw new Error("no surface");
      const body = content ?? (await pictures.picture(20, 60, "blue"));
      pictures.drop(canvas, new File([body], "dropped", { type: fileType }));
    },
    type,
    text,
  );
}

/** Drops a link to a vault file, as Obsidian's file explorer drags one. */
async function dropVaultFile(path: string, vault?: string): Promise<void> {
  await browser.executeObsidian(
    ({ app }, filePath, name) => {
      const canvas = activeDocument.querySelector(
        ".inkline-editor .inkline-surface",
      );
      if (canvas === null) throw new Error("no surface");
      const link = new URL("obsidian://open");
      link.searchParams.set("vault", name ?? app.vault.getName());
      link.searchParams.set("file", filePath);
      window.inklineTest.pictures.drop(canvas, { uriList: link.href });
    },
    path,
    vault,
  );
}

/** Turns the wheel by `deltaY` at `x`, `y` CSS pixels from the surface's middle. */
async function turnWheel(x: number, y: number, deltaY: number): Promise<void> {
  await browser
    .action("wheel")
    .scroll({ origin: surface(), x, y, deltaX: 0, deltaY })
    .perform();
}

/** Drags with the mouse by `dx`, `dy` CSS pixels from the surface's middle. */
async function dragBy(dx: number, dy: number): Promise<void> {
  const origin = surface();
  await browser
    .action("pointer", { parameters: { pointerType: "mouse" } })
    .move({ origin, x: 0, y: 0 })
    .down()
    .move({
      origin,
      x: Math.round(dx / 2),
      y: Math.round(dy / 2),
      duration: 50,
    })
    .move({ origin, x: dx, y: dy, duration: 50 })
    .up()
    .perform();
}

/** How many files the vault holds. */
async function fileCount(): Promise<number> {
  return browser.executeObsidian(({ app }) => app.vault.getFiles().length);
}

/** Where the drawing area shows the red picture, in the window's pixels. */
async function pictureInWindow(): Promise<Box> {
  const shown = await pictureShown();
  if (shown === undefined) throw new Error("no picture shown");
  const { ratio, border } = await surfaceLayout();
  const surfaceBox = await boxOf(".inkline-editor .inkline-surface");
  const left = surfaceBox.left + border;
  const top = surfaceBox.top + border;
  return {
    left: left + shown.left / ratio,
    top: top + shown.top / ratio,
    right: left + shown.right / ratio,
    bottom: top + shown.bottom / ratio,
  };
}

/**
 * Has the page make `change` 150 milliseconds after the next press, which
 * the test itself cannot send a command during: Obsidian's page zoom to
 * 125%, through the webFrame that Ctrl+= uses; the editor moved 60 pixels
 * right with the window told it was resized, as when the window's size
 * changes and the editor stays in its middle; or a click on Readings and
 * translations, as its key on the button would.
 */
async function changeDuringPress(
  change: "page zoom" | "moved" | "readings",
): Promise<void> {
  await browser.execute((action) => {
    const editor = activeDocument.querySelector(".inkline-editor");
    if (editor?.instanceOf(HTMLElement) !== true) throw new Error("no editor");
    // Found now, so that a host without it fails here rather than in a
    // timer, where the test would see only that nothing happened.
    const zoom = ((): (() => void) => {
      if (action !== "page zoom") return () => undefined;
      const load: unknown = Reflect.get(window, "require");
      if (typeof load !== "function") throw new Error("no host require");
      const electron: unknown = Reflect.apply(load, window, ["electron"]);
      const frame: unknown = Reflect.get(Object(electron), "webFrame");
      const set: unknown = Reflect.get(Object(frame), "setZoomFactor");
      if (typeof set !== "function") throw new Error("no host zoom");
      return (): void => {
        Reflect.apply(set, frame, [1.25]);
      };
    })();
    const toggle = editor.querySelector(".inkline-text-toggle");
    if (action === "readings" && toggle?.instanceOf(HTMLElement) !== true) {
      throw new Error("no Readings and translations");
    }
    const act = (): void => {
      if (action === "page zoom") {
        zoom();
      } else if (action === "moved") {
        editor.style.position = "relative";
        editor.style.left = "60px";
        window.dispatchEvent(new Event("resize"));
      } else if (toggle?.instanceOf(HTMLElement) === true) {
        toggle.click();
      }
    };
    window.addEventListener(
      "pointerdown",
      () => {
        window.setTimeout(act, 150);
      },
      { capture: true, once: true },
    );
  }, change);
}

/**
 * Drags, which moves the picture with Move picture on, 30 pixels right and 15
 * down from the drawing area's middle, pressing `keys` while it is held, and
 * says whether the drawing area, and so the picture on it, stayed where it
 * was in the window from the press to the release.
 */
async function dragStill(
  keys: readonly (string | readonly string[])[],
): Promise<boolean> {
  await settledSurface();
  const from = await inWindow(0.5, 0.5);
  await watchTops();
  await dragInWindow(from, { x: from.x + 30, y: from.y + 15 }, keys);
  const seen = await tops();
  expect(seen.at(-1)?.type).toBe("pointerup");
  return new Set(seen.map(({ top }) => top)).size === 1;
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

  describe("tracing over a picture", function () {
    it("shows a pasted picture faintly, at its own size, outside the drawing", async function () {
      await insert();
      // Trace's hint says how to get a picture, while there is none.
      await chooseTool("trace");
      expect(await pictureHint()).toBe(
        "Paste, drop, or choose a picture to trace over it.",
      );
      // Tall enough to cross the x-height, about the middle of a capital.
      await pastePicture("red", 100);
      await waitForStatus("Tracing over the picture");
      const expected = await placedBox(100, 100);
      const shown = await waitForPicture((box) => near(box, expected));
      await saveScreenshot("editor-tracing-pasted");
      // Faint: about a third opaque, under the guides and the ink.
      expect(Math.abs((shown?.alpha ?? 0) - 0.35 * 255)).toBeLessThanOrEqual(3);
      const { factor, xTop } = await surfaceLayout();
      const guide = await browser.execute(
        (row, from, to) => {
          const canvas = activeDocument.querySelector(
            ".inkline-editor .inkline-surface",
          );
          if (canvas?.instanceOf(HTMLCanvasElement) !== true) {
            throw new Error("no surface");
          }
          return window.inklineTest.pictures.guideIn(canvas, row, from, to);
        },
        Math.round(xTop * factor),
        Math.ceil(shown?.left ?? 0),
        Math.floor(shown?.right ?? 0),
      );
      // The x-height's dashes, about half of the row, cross it unblended.
      expect(guide).toBeGreaterThan(
        0.3 * ((shown?.right ?? 0) - (shown?.left ?? 0)),
      );
      expect(await pictureHint()).toBe(
        "Tracing over a picture, which is not saved.",
      );
      expect(
        await browser.$('[data-inkline-button="move-picture"]').isEnabled(),
      ).toBe(true);
      // Not part of the drawing: nothing to keep, and nothing to ask.
      expect(await storedDrafts()).toHaveLength(0);
      await browser.keys(["Escape"]);
      await waitClosed();
      expect(await symbolFiles()).toEqual([]);
    });

    it("takes a dropped picture, and says when a drop or paste holds none", async function () {
      await insert();
      const files = await fileCount();
      await dropFile("text/plain", "not a picture");
      await waitForStatus("only a picture can be traced over");
      await dropFile("image/png", "not a PNG");
      await waitForStatus("Inkline cannot read this picture");
      await browser.execute(async () => {
        await window.inklineTest.pictures.copyText("not a picture");
      });
      await browser.keys(["Control", "v"]);
      await waitForStatus("The clipboard holds no picture to trace over");
      expect(await pictureShown("blue")).toBeUndefined();
      await dropFile("image/png");
      const expected = await placedBox(20, 60);
      await waitForPicture((box) => near(box, expected), "blue");
      expect(await surface().getAttribute("class")).not.toContain(
        "is-drop-target",
      );
      // Obsidian took nothing into the vault.
      expect(await fileCount()).toBe(files);
    });

    it("takes a picture dragged from Obsidian's file explorer", async function () {
      await browser.executeObsidian(async ({ app }) => {
        const blob = await window.inklineTest.pictures.picture(20, 60, "blue");
        await app.vault.createFolder("Pictures");
        await app.vault.createBinary(
          "Pictures/glyph one.png",
          await blob.arrayBuffer(),
        );
        await app.vault.create("Pictures/notes.md", "Not a picture.");
      });
      await insert();
      // Another vault's picture, and this one's note, are not taken.
      await dropVaultFile("Pictures/glyph one.png", "Another vault");
      await waitForStatus("only a picture can be traced over");
      await dropVaultFile("Pictures/notes.md");
      await browser.pause(300);
      expect(await pictureShown("blue")).toBeUndefined();
      await dropVaultFile("Pictures/glyph one.png");
      await waitForStatus("Tracing over the picture");
      const expected = await placedBox(20, 60);
      await waitForPicture((box) => near(box, expected), "blue");
    });

    it("scales a picture over 4096 pixels a side down, keeping its proportions", async function () {
      const sizes = await browser.execute(async () => {
        const { picturePlacement, pictures } = window.inklineTest;
        const size = async (width: number, height: number) => {
          const image = await picturePlacement.decodePicture(
            await pictures.picture(width, height, "red"),
          );
          const found = [image.width, image.height];
          image.close();
          return found;
        };
        return { large: await size(5000, 100), fits: await size(300, 200) };
      });
      expect(sizes.large).toEqual([4096, 82]);
      expect(sizes.fits).toEqual([300, 200]);
    });

    it("takes a paste only in the editor on top", async function () {
      await insert();
      // A second editor, over the first, as the command palette can open.
      await browser.executeObsidianCommand("inkline:insert-symbol");
      await browser.waitUntil(
        async () =>
          (await browser.$$(".inkline-editor").getElements()).length === 2,
      );
      // Both have drawn their first frame, which gives the top one the keys.
      await waitForEditor();
      await pastePicture("red");
      await waitForPicture((box) => box !== undefined, "red", 1);
      await browser.pause(300);
      expect(await pictureShown("red", 0)).toBeUndefined();
    });

    it("keeps following the pointer when a save moves the view mid-drag", async function () {
      await insert();
      // Far to the left, so that the save crops a lot off.
      await draw([
        [0.1, 0.4],
        [0.15, 0.6],
      ]);
      await pastePicture("red");
      const placed = await waitForPicture((box) => box !== undefined);
      if (placed === undefined) throw new Error("no picture");
      const { ratio } = await surfaceLayout();
      await browser.keys(["m"]);
      // A mouse's events, dispatched on the surface: WebDriver lets go of a
      // button between its calls, and a drag must outlast the save.
      const mouse = (type: string, dx: number, dy: number, buttons: number) =>
        browser.execute(
          (event, x, y, held) => {
            const canvas = activeDocument.querySelector(
              ".inkline-editor .inkline-surface",
            );
            if (canvas === null) throw new Error("no surface");
            const rect = canvas.getBoundingClientRect();
            canvas.dispatchEvent(
              new PointerEvent(event, {
                bubbles: true,
                cancelable: true,
                pointerId: 1,
                pointerType: "mouse",
                isPrimary: true,
                button: event === "pointermove" ? -1 : 0,
                buttons: held,
                clientX: rect.left + rect.width / 2 + x,
                clientY: rect.top + rect.height / 2 + y,
              }),
            );
          },
          type,
          dx,
          dy,
          buttons,
        );
      await mouse("pointerdown", 0, 0, 1);
      await mouse("pointermove", 10, 5, 1);
      await waitForPicture((box) =>
        near(box, moved(placed, 10 * ratio, 5 * ratio)),
      );
      // The save crops the drawing, and moves the view with it.
      await browser.keys(["Control", "s"]);
      await waitForStatus("Saved");
      await mouse("pointermove", 30, 15, 1);
      await mouse("pointerup", 30, 15, 0);
      await waitForPicture((box) =>
        near(box, moved(placed, 30 * ratio, 15 * ratio)),
      );
    });

    it("moves the picture in Move mode, and scales it about its middle in small steps", async function () {
      await insert();
      await pastePicture("red");
      const placed = await waitForPicture((box) => box !== undefined);
      if (placed === undefined) throw new Error("no picture");
      const { factor, ratio } = await surfaceLayout();
      // M chooses Trace, with Move picture on.
      await browser.keys(["m"]);
      expect(await pressed("move-picture")).toBe("true");
      expect(await pressed("trace")).toBe("true");
      expect(await pressed("draw")).toBe("false");
      expect(await surface().getAttribute("class")).toContain("is-moving");

      // Dragging moves it with the pointer.
      await dragBy(30, 15);
      const dragged = await waitForPicture((box) =>
        near(box, moved(placed, 30 * ratio, 15 * ratio)),
      );
      if (dragged === undefined) throw new Error("no picture");

      // The wheel scales it about its middle, wherever the pointer is: a
      // notch by about a twentieth, and ten notches' turn by e^0.5, with the
      // pointer far from the middle.
      const { x, y } = middleOf(dragged);
      await turnWheel(-20, -10, -100);
      // Two pixels: the old step, a fifth, moved each side by four.
      await waitForPicture((box) => near(box, scaled(dragged, notch, x, y), 2));
      await turnWheel(-150, -50, -1000);
      const wheeled = await waitForPicture((box) =>
        near(box, scaled(dragged, notch ** 11, x, y), 3),
      );
      if (wheeled === undefined) throw new Error("no picture");

      // The arrow keys move it by a pixel with Snap off, Shift or not
      // (#658).
      await browser.keys(["ArrowRight"]);
      await browser.keys(["ArrowRight"]);
      // Up, so that the picture stays whole on the surface as it grows.
      await browser.keys(["Shift", "ArrowUp"]);
      const nudged = await waitForPicture((box) =>
        near(box, moved(wheeled, 2 * factor, -factor)),
      );
      if (nudged === undefined) throw new Error("no picture");

      // + and = scale it up about its middle, and − down, each by a notch:
      // six presses, so that the steps add up to more than the tolerance.
      const { x: middleX, y: middleY } = middleOf(nudged);
      const press = async (key: string, times: number) => {
        for (let step = 0; step < times; step++) await browser.keys([key]);
      };
      for (const grow of ["+", "="]) {
        await press(grow, 6);
        await waitForPicture((box) =>
          near(box, scaled(nudged, notch ** 6, middleX, middleY), 3),
        );
        await press("-", 6);
        await waitForPicture((box) => near(box, nudged, 3));
      }
      await press("-", 6);
      const shrunk = await waitForPicture((box) =>
        near(box, scaled(nudged, notch ** -6, middleX, middleY), 3),
      );
      if (shrunk === undefined) throw new Error("no picture");

      // Draw draws again, and leaves the picture where it is.
      await browser.keys(["d"]);
      expect(await pressed("move-picture")).toBe("false");
      expect(await pressed("draw")).toBe("true");
      await draw([
        [0.05, 0.5],
        [0.15, 0.5],
      ]);
      await browser.waitUntil(
        async () => (await storedDrafts())[0]?.strokes.length === 1,
      );
      expect(near(await pictureShown(), shrunk, 1)).toBe(true);
    });

    // Move picture follows Move's Snap rule, and has a row of arrows of its
    // own below Trace's, which the arrow keys press (#658).
    for (const editor of ["quick", "full"] as const) {
      it(`moves the picture with its arrows and the arrow keys by pixels, or by grid cells with Snap on, in the ${editor} editor`, async function () {
        if (editor === "quick") {
          await insert();
        } else {
          await setSetting("editorMode", "tab");
          await createSymbol(fullPath);
          await browser.executeObsidian(async ({ app, plugins }, path) => {
            const file = app.vault.getFileByPath(path);
            if (file === null) throw new Error(`no ${path}`);
            await plugins.inkline.editSymbol(file, "tab");
          }, fullPath);
          await waitForEditor();
          // Cleared, so that the ink's stroke leaves the picture whole.
          await browser.keys(["Control", "Delete"]);
          await browser.waitUntil(async () =>
            (await storedDrafts()).some(({ strokes }) => strokes.length === 0),
          );
        }
        await settledSurface();
        await pastePicture("red");
        const placed = await waitForPicture((box) => box !== undefined);
        if (placed === undefined) throw new Error("no picture");
        const { factor, ratio } = await surfaceLayout();
        const row = browser.$(".inkline-editor .inkline-picture-arrows");
        const width = async (): Promise<number> =>
          (await boxOf(".inkline-editor .inkline-controls")).right -
          (await boxOf(".inkline-editor .inkline-controls")).left;
        await chooseTool("trace");
        expect(await row.isDisplayed()).toBe(false);
        const usualWidth = await width();
        // Move picture shows the row under Trace's, as wide as the
        // controls allow, which it leaves as they were.
        await browser.keys(["m"]);
        await row.waitForDisplayed();
        const settings = await boxOf(".inkline-editor .inkline-tool-settings");
        const arrows = await boxOf(".inkline-editor .inkline-picture-arrows");
        expect(arrows.top).toBeGreaterThanOrEqual(settings.bottom - 1);
        expect(await width()).toBe(usualWidth);
        expect(await row.$(".inkline-tool-name").getText()).toBe(
          "Move picture:",
        );
        await saveScreenshot(
          `picture-arrows-${editor}`,
          browser.$(".inkline-editor"),
        );

        // Snap off: a pixel each, by the buttons and the keys, Shift or not.
        const click = async (id: string): Promise<void> => {
          await browser.$(`[data-inkline-button="${id}"]`).click();
        };
        await click("picture-right");
        await click("picture-right");
        await click("picture-down");
        await browser.keys(["ArrowLeft"]);
        await browser.keys(["Shift", "ArrowUp"]);
        await browser.keys(["Shift", "ArrowUp"]);
        const pixels = await waitForPicture((box) =>
          near(box, moved(placed, factor, -factor), 1),
        );
        if (pixels === undefined) throw new Error("no picture");

        // Snap on: a grid cell each.
        await turnOnGrid();
        const { spacing } = await editorGrid();
        const cell = spacing * factor;
        await browser.keys(["ArrowDown"]);
        await click("picture-left");
        await browser.keys(["Shift", "ArrowRight"]);
        await browser.keys(["ArrowLeft"]);
        const cells = await waitForPicture((box) =>
          near(box, moved(pixels, -cell, cell), 1),
        );
        if (cells === undefined) throw new Error("no picture");

        // A drag goes by whole cells too, the nearest to the pointer's way.
        await dragBy(30, 15);
        const step = (css: number): number =>
          Math.round((css * ratio) / factor / spacing) * cell;
        const dragged = await waitForPicture((box) =>
          near(box, moved(cells, step(30), step(15)), 2),
        );
        if (dragged === undefined) throw new Error("no picture");

        // The grid hidden pauses Snap: a pixel again.
        await browser.keys("g");
        await browser.waitUntil(
          async () => (await pressed("grid")) === "false",
        );
        // By its middle, as at this scale each edge rounds on its own.
        await click("picture-up");
        const { y } = middleOf(dragged);
        await waitForPicture(
          (box) =>
            box !== undefined && Math.abs(middleOf(box).y - (y - factor)) <= 1,
        );

        // Move picture off hides the row.
        await browser.keys(["m"]);
        await row.waitForDisplayed({ reverse: true });
      });
    }

    // Obsidian matches a key by what it types, or by its key code. On a
    // layout whose number row types symbols, as a Czech one, the key in 1's
    // place types + with 1's key code: while Move picture is on, it scales
    // the picture, as + does elsewhere, rather than choosing a brush size.
    it("scales the picture from a + key with 1's key code, as on a Czech keyboard", async function () {
      await insert();
      await pastePicture("red");
      const placed = await waitForPicture((box) => box !== undefined);
      if (placed === undefined) throw new Error("no picture");
      await browser.keys(["m"]);
      expect(await pressed("move-picture")).toBe("true");
      // WebDriver types as the container's US layout does, so the key is sent
      // as that layout sends it: six times, so that the steps add up to more
      // than the tolerance.
      // The key code is deprecated in the DOM's types, but Obsidian still
      // reads it, so it is set on each event rather than named in its options.
      await browser.execute(() => {
        const target = activeDocument.activeElement ?? activeDocument.body;
        for (let step = 0; step < 6; step++) {
          const event = new KeyboardEvent("keydown", {
            key: "+",
            code: "Digit1",
            bubbles: true,
            cancelable: true,
          });
          for (const legacy of ["keyCode", "which"]) {
            Object.defineProperty(event, legacy, { value: 49 });
          }
          target.dispatchEvent(event);
        }
      });
      const { x, y } = middleOf(placed);
      await waitForPicture((box) =>
        near(box, scaled(placed, notch ** 6, x, y), 3),
      );
      // The brush width stays the default.
      expect(await brushSize()).toBe(String(defaultBrushWidth));
    });

    // Obsidian keeps the editor in the middle of the window, so a row that
    // opened or closed above the drawing area, or a zoom, while the picture
    // was dragged moved the drawing, and the picture with it, under the
    // pointer (#444). They wait for the release, as while drawing.
    it("keeps the picture under the pointer when Make ink is pressed while dragging it, and opens it once let go", async function () {
      await insert();
      await pastePicture("red");
      const placed = await waitForPicture((box) => box !== undefined);
      if (placed === undefined) throw new Error("no picture");
      const { ratio } = await surfaceLayout();
      await browser.keys(["m"]);
      expect(await dragStill(["i"])).toBe(true);
      await waitForStatus(making);
      expect(await inkShown()).toBe(true);
      // Where the pointer took it, as the row opened only then.
      await waitForPicture((box) =>
        near(box, moved(placed, 30 * ratio, 15 * ratio)),
      );
    });

    it("keeps the picture under the pointer when Zoom is pressed while dragging it, and zooms once let go", async function () {
      await insert();
      await pastePicture("red");
      await waitForPicture((box) => box !== undefined);
      await browser.keys(["m"]);
      expect(await dragStill(["z"])).toBe(true);
      await waitForStatus("Zoomed in");
      expect(await pressed("zoom")).toBe("true");
    });

    it("keeps Make ink's row showing until the release when a picture pasted while dragging closes it", async function () {
      await insert();
      await pastePicture("red");
      await waitForPicture((box) => box !== undefined);
      await browser.keys(["i"]);
      await waitForStatus(making);
      // The slider has the focus, so the button rather than M.
      await browser.$('[data-inkline-button="move-picture"]').click();
      expect(await pressed("move-picture")).toBe("true");
      await browser.execute(async () => {
        await window.inklineTest.pictures.copyPicture(40, 40, "blue");
        // What shows as the pointer is let go, before the editor takes it.
        window.addEventListener(
          "pointerup",
          () => {
            const surface = activeDocument.querySelector(
              ".inkline-editor .inkline-surface",
            );
            const bar = activeDocument.querySelector(".inkline-convert");
            Reflect.set(window, "inklineTestReleased", {
              blue:
                surface?.instanceOf(HTMLCanvasElement) === true &&
                window.inklineTest.pictures.shown(surface, "blue") !==
                  undefined,
              bar: bar?.instanceOf(HTMLElement) === true && bar.isShown(),
            });
          },
          { capture: true, once: true },
        );
      });
      expect(await dragStill([[Key.Ctrl, "v"]])).toBe(true);
      // The paste was taken during the press, and the row still showed.
      expect(
        await browser.execute(() =>
          JSON.stringify(Reflect.get(window, "inklineTestReleased") ?? null),
        ),
      ).toBe(JSON.stringify({ blue: true, bar: true }));
      // Then it closes, as Make ink was open for the picture replaced.
      await waitForPicture((box) => box !== undefined, "blue");
      await browser.waitUntil(async () => !(await inkShown()), {
        timeoutMsg: "Make ink's row stayed after the release",
      });
      expect(await pressed("ink")).toBe("false");
    });

    // As the picture's arrows would, shown or hidden by Move picture's key or
    // a tool's while the pointer is pressed (#658).
    it("keeps the picture under the pointer when Move picture is turned off while dragging it, and hides its arrows once let go", async function () {
      await insert();
      await pastePicture("red");
      await waitForPicture((box) => box !== undefined);
      await browser.keys(["m"]);
      const row = browser.$(".inkline-editor .inkline-picture-arrows");
      await row.waitForDisplayed();
      expect(await dragStill(["m"])).toBe(true);
      await row.waitForDisplayed({ reverse: true });
    });

    it("keeps the drawing area where it is when Move picture is turned on while drawing, and shows its arrows once let go", async function () {
      await insert();
      await pastePicture("red");
      await waitForPicture((box) => box !== undefined);
      await chooseTool("draw");
      const row = browser.$(".inkline-editor .inkline-picture-arrows");
      expect(await row.isDisplayed()).toBe(false);
      expect(await dragStill(["m"])).toBe(true);
      await row.waitForDisplayed();
    });

    // The drawing can still move under a held pointer: the window's size or
    // Obsidian's page zoom can change, and Readings and translations can open
    // from the keyboard. A drag of the picture goes on from where the pointer
    // then is in the drawing, so the picture is back under it as it next
    // reports, or as it is let go (#445).
    for (const { what, change } of [
      { what: "the page zoom changes", change: "page zoom" },
      { what: "the window's size changes", change: "moved" },
      { what: "Readings and translations opens", change: "readings" },
    ] as const) {
      it(`keeps the picture under the pointer when ${what} while dragging it`, async function () {
        await insert();
        await pastePicture("red");
        await waitForPicture((box) => box !== undefined);
        await browser.keys(["m"]);
        await settledSurface();
        const surfaceBefore = await boxOf(".inkline-editor .inkline-surface");
        // Grabbed by its middle, and dragged 20 pixels right and 10 down.
        const before = await pictureInWindow();
        const from = {
          x: Math.round((before.left + before.right) / 2),
          y: Math.round((before.top + before.bottom) / 2),
        };
        const to = { x: from.x + 20, y: from.y + 10 };
        try {
          await changeDuringPress(change);
          await browser
            .action("pointer", { parameters: { pointerType: "mouse" } })
            .move({ origin: "viewport", ...from, duration: 0 })
            .down()
            .move({ origin: "viewport", ...to, duration: 0 })
            .pause(600)
            .up()
            .perform();
          await settledSurface();
          // The drawing area moved under the pointer.
          const surfaceAfter = await boxOf(".inkline-editor .inkline-surface");
          expect(
            surfaceAfter.left !== surfaceBefore.left ||
              surfaceAfter.top !== surfaceBefore.top,
          ).toBe(true);
          // The picture is under it by its middle, where it was grabbed. Its
          // bottom can be past the drawing area's now, which shows only the
          // rest of it: the picture is square, so its height is its width.
          const after = await pictureInWindow();
          const side = after.right - after.left;
          const across = (to.x - after.left) / side;
          const down = (to.y - after.top) / side;
          expect(Math.abs(across - 0.5)).toBeLessThan(0.05);
          expect(Math.abs(down - 0.5)).toBeLessThan(0.05);
        } finally {
          if (change === "page zoom") await setPageZoom(1);
        }
      });
    }

    it("never saves the picture", async function () {
      await insert();
      await pastePicture("red");
      await waitForPicture((box) => box !== undefined);
      await draw(zigzag);
      await browser.keys(["Control", "Enter"]);
      await waitClosed();
      const record = JSON.parse(await recordOf("001.ink.png")) as {
        strokes?: unknown[];
        base?: unknown;
      };
      expect(record.strokes).toHaveLength(1);
      expect(record.base).toBeUndefined();
      // Every inked pixel is the ink's own grey.
      const coloured = await browser.executeObsidian(async ({ app }) => {
        const file = app.vault.getFileByPath("001.ink.png");
        if (file === null) throw new Error("no 001.ink.png");
        const { canvas } = window.inklineTest;
        const bitmap = await canvas.decodePng(
          new Uint8Array(await app.vault.readBinary(file)),
        );
        const { data } = canvas.readPixels(bitmap);
        let count = 0;
        for (let at = 0; at < data.length; at += 4) {
          const [r = 0, g = 0, b = 0, a = 0] = data.subarray(at, at + 4);
          if (a > 0 && (Math.abs(r - g) > 2 || Math.abs(g - b) > 2)) count++;
        }
        return count;
      });
      expect(coloured).toBe(0);
    });

    it("stays where it is on the surface through a save, and into the next symbol", async function () {
      await insert();
      await pastePicture("red");
      const placed = await waitForPicture((box) => box !== undefined);
      if (placed === undefined) throw new Error("no picture");
      // Far to the left, so that the save crops a lot off.
      await draw([
        [0.1, 0.4],
        [0.15, 0.6],
      ]);
      await browser.keys(["Control", "s"]);
      await waitForStatus("Saved");
      // The save says so at once, and the surface shows its result on the
      // next frame: until then it still shows the picture where it was. So
      // after two frames, the picture is read once, as the save left it.
      await waitForEditor();
      expect(near(await pictureShown(), placed, 1)).toBe(true);
      await markEditor();
      await browser.keys(["Control", "Shift", "Enter"]);
      await waitForNext(1);
      await waitForPicture((box) => near(box, placed, 1));
      expect(await pictureHint()).toBe(
        "Tracing over a picture, which is not saved.",
      );
      // Nothing to save in the next one yet.
      await browser.keys(["Escape"]);
      await waitClosed();
    });

    it("leaves a paste into a text field to the field", async function () {
      await writeSymbol("tower.ink.png", [800]);
      await insert();
      await browser.keys(["c"]);
      await browser.$(".prompt-input").waitForDisplayed();
      await pastePicture("red");
      await browser.pause(500);
      expect(await pictureShown()).toBeUndefined();
      expect(await browser.$(".inkline-status").getText()).toBe("");
      await browser.keys(["Escape"]);
      await browser.$(".prompt").waitForExist({ reverse: true });
      // With the focus back on the editor, the same paste is its.
      await pastePicture("red");
      await waitForPicture((box) => box !== undefined);
    });

    it("replaces the picture with the next one pasted, and removes it", async function () {
      await insert();
      await pastePicture("red");
      await waitForPicture((box) => box !== undefined);
      await pastePicture("blue");
      await waitForPicture((box) => box !== undefined, "blue");
      expect(await pictureShown("red")).toBeUndefined();
      await chooseTool("trace");
      await browser.$('[data-inkline-button="remove"]').click();
      await waitForStatus("Picture removed");
      // The focus goes back to the surface, from the disabled button.
      expect(
        await browser.execute(
          () =>
            activeDocument.activeElement?.classList.contains(
              "inkline-surface",
            ) === true,
        ),
      ).toBe(true);
      await waitForPicture((box) => box === undefined, "blue");
      expect(
        await browser.$('[data-inkline-button="move-picture"]').isEnabled(),
      ).toBe(false);
      expect(await pictureHint()).toBe(
        "Paste, drop, or choose a picture to trace over it.",
      );
      await browser.keys(["m"]);
      await waitForStatus("Paste, drop, or choose a picture first, to move it");
      expect(await pressed("move-picture")).toBe("false");
    });
  });
});
