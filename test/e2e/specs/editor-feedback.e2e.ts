import { browser, expect } from "@wdio/globals";
import { defaultBrushWidth } from "../../../src/editor/brushes.ts";
import type { Stroke } from "../../../src/format/record.ts";
import { lineBox } from "../../../src/ink/geometry.ts";
import { loadModules } from "../support/browser.ts";
import { cursorImage, hasBrushCursor } from "../support/cursor.ts";
import {
  brushSize,
  insert,
  stepBrushSize,
  turnOnGrid,
} from "../support/editing.ts";
import { settledDots } from "../support/grid.ts";
import { pointAt, warmUpPointer } from "../support/hover.ts";
import {
  draw,
  editorGrid,
  markEditor,
  recordOf,
  settledSurface,
  startOver,
  storedDrafts,
  surface,
  symbolFiles,
  toggleErase,
  waitForNext,
  waitForStatus,
} from "../support/editor.ts";
import { boxOf } from "../support/pointer.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { setSetting } from "../support/settings.ts";

/** How Help names the key that Obsidian calls Mod (#673). */
const ctrl = process.platform === "darwin" ? "Cmd" : "Ctrl";

/** The Draw button's tooltip, which is its accessible name. */
const drawTooltip = "Draw: add ink freehand (D)";

/** The texts of the tooltips Obsidian shows now. */
async function tooltips(): Promise<string[]> {
  return browser.execute(() =>
    [...document.querySelectorAll(".tooltip")].map(
      (tooltip) => tooltip.textContent,
    ),
  );
}

/** Whether each of the buttons `ids` is pressed, by its id. */
async function pressedStates(
  ...ids: readonly string[]
): Promise<Record<string, string | null>> {
  const states: Record<string, string | null> = {};
  for (const id of ids) {
    states[id] = await browser
      .$(`[data-inkline-button="${id}"]`)
      .getAttribute("aria-pressed");
  }
  return states;
}

/** The kinds of the strokes that the symbol file at `path` holds. */
async function savedKinds(path: string): Promise<(string | undefined)[]> {
  const record = JSON.parse(await recordOf(path)) as { strokes: Stroke[] };
  return record.strokes.map((stroke) => stroke.kind);
}

/**
 * Saves the drawing of `strokes` strokes with Next, and waits for the next
 * symbol's editor.
 */
async function goOn(strokes = 1): Promise<void> {
  await browser.waitUntil(
    async () => (await storedDrafts())[0]?.strokes.length === strokes,
    { timeoutMsg: "the drawing was never kept as a draft" },
  );
  await markEditor();
  await browser.keys(["Control", "Shift", "Enter"]);
  await waitForNext(1);
  expect(await symbolFiles()).toEqual(["001.ink.png"]);
}

describe("Editor feedback", function () {
  let originalTheme: string[] = [];
  before(async function () {
    await loadModules();
  });

  beforeEach(async function () {
    await startOver();
    originalTheme = await browser.execute(() =>
      [...document.body.classList].filter(
        (name) => name === "theme-light" || name === "theme-dark",
      ),
    );
  });

  afterEach(async function () {
    await browser.execute((themes) => {
      document.body.removeClass("theme-light", "theme-dark");
      for (const theme of themes) document.body.addClass(theme);
    }, originalTheme);
    await setSetting("sharedBrushSize", true);
  });

  it("keeps the close control clear of the name in light and dark themes", async function () {
    await insert();
    for (const theme of ["theme-light", "theme-dark"]) {
      const layout = await browser.execute((wanted) => {
        document.body.removeClass("theme-light", "theme-dark");
        document.body.addClass(wanted);
        const name = document.querySelector(".inkline-name");
        const close = document.querySelector(
          ".inkline-editor .modal-header-button",
        );
        if (name === null || close === null) throw new Error("no controls");
        const a = name.getBoundingClientRect();
        const b = close.getBoundingClientRect();
        return {
          nameWidth: a.width,
          overlap:
            Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
            Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)),
        };
      }, theme);
      await saveScreenshot(`editor-feedback-${theme}`);
      expect([theme, layout.overlap]).toEqual([theme, 0]);
      expect(layout.nameWidth).toBeGreaterThan(300);
    }
  });

  it("names the drawing area without showing a hover tooltip", async function () {
    await insert();
    expect(await surface().getComputedLabel()).toBe("Drawing area");
    // A button's tooltip shows, after Obsidian's delay in this run, which
    // says how long to wait for one that should not.
    await warmUpPointer();
    const button = await boxOf('[data-inkline-button="draw"]');
    const start = Date.now();
    await pointAt(
      (button.left + button.right) / 2,
      (button.top + button.bottom) / 2,
    );
    await browser.waitUntil(
      async () => (await tooltips()).includes(drawTooltip),
      { timeoutMsg: "the Draw button showed no tooltip" },
    );
    const patience = Math.max(1500, 3 * (Date.now() - start));
    const area = await boxOf(".inkline-editor .inkline-surface");
    expect(
      await pointAt((area.left + area.right) / 2, (area.top + area.bottom) / 2),
    ).toContain("inkline-surface");
    await browser.pause(patience);
    // The Draw button's own can still be going as the pointer leaves.
    expect((await tooltips()).filter((text) => text !== drawTooltip)).toEqual(
      [],
    );
  });

  it("shows the brush footprint without adding it to the drawing", async function () {
    await insert();
    await surface().moveTo();
    await browser.waitUntil(hasBrushCursor);
    const small = await cursorImage();
    await stepBrushSize(24);
    await browser.waitUntil(
      async () => (await cursorImage()).diameter > small.diameter,
    );
    const large = await cursorImage();
    // 24, which the key 4 chooses, against the default width.
    expect(large.diameter / small.diameter).toBeCloseTo(
      24 / defaultBrushWidth,
      1,
    );
    // Erase has the same width, as the tools share one by default, and the
    // same footprint.
    await browser.keys("e");
    await browser.waitUntil(hasBrushCursor);
    expect((await cursorImage()).bitmap).toBe(large.bitmap);
    await browser.$('[data-inkline-button="draw"]').moveTo();
    await browser.waitUntil(async () => !(await hasBrushCursor()));
    expect(
      await browser.$(".inkline-brush-cursor").getCSSProperty("display"),
    ).toMatchObject({ value: "none" });
    expect(await surface().getCSSProperty("cursor")).toMatchObject({
      value: "crosshair",
    });
    // The footprint drew nothing: a new symbol with nothing drawn is not
    // saved, and no stroke of either tool was kept as a draft.
    await browser.keys(["Control", "Enter"]);
    await waitForStatus("Not saved: nothing drawn yet");
    expect(await symbolFiles()).toEqual([]);
    expect((await storedDrafts()).flatMap(({ strokes }) => strokes)).toEqual(
      [],
    );
  });

  it("restores the fallback cursor on cancellation and Help", async function () {
    await insert();
    await surface().moveTo();
    const cancelled = await browser.execute(() => {
      const canvas = document.querySelector(".inkline-surface");
      const cursor = document.querySelector(".inkline-brush-cursor");
      if (!(canvas instanceof HTMLCanvasElement) || cursor === null)
        throw new Error("no drawing controls");
      const rect = canvas.getBoundingClientRect();
      const sample = {
        pointerType: "mouse",
        pointerId: 52,
        clientX: rect.left + 80.25,
        clientY: rect.top + 80.25,
        bubbles: true,
      };
      canvas.dispatchEvent(new PointerEvent("pointermove", sample));
      canvas.dispatchEvent(new PointerEvent("pointercancel", sample));
      return {
        native: getComputedStyle(canvas).cursor,
        replacement: canvas.classList.contains("has-brush-cursor"),
        display: getComputedStyle(cursor).display,
      };
    });
    expect(cancelled).toEqual({
      native: "crosshair",
      replacement: false,
      display: "none",
    });
    await surface().moveTo({ xOffset: 20 });
    await browser.waitUntil(hasBrushCursor);
    // Keyboard activation opens Help without a pointerleave hiding the ring.
    await browser.execute(() => {
      const help = document.querySelector('[data-inkline-button="help"]');
      if (!(help instanceof HTMLButtonElement)) throw new Error("no Help");
      help.focus();
    });
    await browser.keys("Enter");
    await browser.$(".inkline-help").waitForDisplayed();
    expect(await surface().getCSSProperty("cursor")).toMatchObject({
      value: "crosshair",
    });
    expect(await hasBrushCursor()).toBe(false);
    expect(
      await browser.$(".inkline-brush-cursor").getCSSProperty("display"),
    ).toMatchObject({ value: "none" });
    await browser.keys("Escape");
    await browser.$(".inkline-help").waitForExist({ reverse: true });
    await surface().moveTo({ xOffset: -20 });
    await browser.waitUntil(hasBrushCursor);
  });

  it("scales the brush circle with the surface and keeps it after a stroke", async function () {
    await insert();
    await surface().moveTo();
    await browser.waitUntil(hasBrushCursor);
    // Measure the actual cursor image, excluding its transparent padding.
    const measure = async () => ({
      brush: (await cursorImage()).diameter,
      surface: await browser.execute(() => {
        const canvas = document.querySelector(".inkline-surface");
        if (!(canvas instanceof HTMLCanvasElement)) {
          throw new Error("no drawing controls");
        }
        return canvas.clientWidth;
      }),
    });
    const before = await measure();
    await browser.execute(() => {
      const modal = document.querySelector(".inkline-editor");
      if (modal instanceof HTMLElement) modal.setCssProps({ width: "480px" });
    });
    await browser.waitUntil(
      async () => (await surface().getSize()).width < before.surface,
    );
    await surface().moveTo();
    await browser.waitUntil(
      async () => (await cursorImage()).diameter < before.brush,
    );
    const after = await measure();
    expect(after.brush / before.brush).toBeCloseTo(
      after.surface / before.surface,
      2,
    );
    await draw([
      [0.4, 0.3],
      [0.5, 0.7],
    ]);
    await browser.waitUntil(hasBrushCursor);
    await saveScreenshot("editor-brush-circle");
  });

  it("shows scannable Help in both themes and returns focus to the drawing", async function () {
    await insert();
    await draw([
      [0.4, 0.3],
      [0.5, 0.7],
    ]);
    await browser.$('[data-inkline-button="help"]').click();
    const help = browser.$(".inkline-help");
    await help.waitForDisplayed();
    const guide = help.$("a.external-link");
    expect(await guide.getAttribute("href")).toBe(
      "https://viell-dev.github.io/slop-inkline/",
    );
    expect(
      await browser.execute(() =>
        [...document.querySelectorAll(".inkline-help h2")].map(
          (heading) => heading.textContent,
        ),
      ),
    ).toEqual([
      "Draw and erase",
      "Draw shapes",
      "Set the brush size",
      "Use the grid and guides",
      "Move and zoom",
      "Trace a picture",
      "Save your ink",
    ]);
    expect(await help.$("kbd=P").isExisting()).toBe(true);
    expect(await help.$(`kbd=${ctrl}+S`).isExisting()).toBe(true);
    const usual = (await help.getSize()).width;
    for (const theme of ["light", "dark"]) {
      for (const narrow of [false, true]) {
        const layout = await browser.execute(
          (theme, narrow) => {
            document.body.removeClass("theme-light", "theme-dark");
            document.body.addClass(`theme-${theme}`);
            const modal = document.querySelector(".inkline-help");
            const content = modal?.querySelector(".modal-content");
            if (
              !(modal instanceof HTMLElement) ||
              !(content instanceof HTMLElement)
            ) {
              throw new Error("Help is not open");
            }
            modal.style.width = narrow ? "420px" : "";
            return {
              width: modal.offsetWidth,
              overflow: Math.max(
                modal.scrollWidth - modal.clientWidth,
                content.scrollWidth - content.clientWidth,
              ),
            };
          },
          theme,
          narrow,
        );
        expect(layout.overflow).toBe(0);
        if (narrow) expect(layout.width).toBeLessThan(usual);
        await saveScreenshot(
          `editor-help-${narrow ? "narrow" : "usual"}-${theme}`,
          help,
        );
      }
    }
    await guide.scrollIntoView();
    await expect(guide).toBeDisplayedInViewport();
    await saveScreenshot("editor-help-narrow-dark-end", help);
    await browser.keys("Escape");
    await help.waitForExist({ reverse: true });
    expect(await surface().isFocused()).toBe(true);
    await browser.keys(["Control", "Enter"]);
    await surface().waitForExist({ reverse: true });
    const saved: unknown = JSON.parse(await recordOf("001.ink.png"));
    expect(saved).toMatchObject({
      strokes: [expect.objectContaining({ tool: "pen" })],
    });
  });

  it("keeps the picture drop outline inside the surface without keyboard focus", async function () {
    await insert();
    await browser.$(".inkline-name").click();
    const outline = await browser.execute(() => {
      const canvas = document.querySelector(".inkline-surface");
      if (!(canvas instanceof HTMLCanvasElement)) throw new Error("no surface");
      const data = new DataTransfer();
      data.items.add(
        new File(["synthetic"], "trace.png", { type: "image/png" }),
      );
      canvas.dispatchEvent(
        new DragEvent("dragover", {
          bubbles: true,
          cancelable: true,
          dataTransfer: data,
        }),
      );
      const style = getComputedStyle(canvas);
      return {
        style: style.outlineStyle,
        outside:
          Number.parseFloat(style.outlineOffset) +
          Number.parseFloat(style.outlineWidth),
      };
    });
    expect(outline.style).toBe("dashed");
    expect(outline.outside).toBeLessThanOrEqual(0);
    await saveScreenshot("editor-drop-outline");
  });

  // Next hands the tools on to the next symbol's editor. Ellipse and Polygon
  // are never on together, so the hand-off takes two tests, one for each.
  it("starts the next symbol with an ellipse's tools: Fill, each tool's size, the grid, the guides and Zoom", async function () {
    // Each tool keeps its own size: Draw's 6 and Erase's 24, and Draw again.
    await setSetting("sharedBrushSize", false);
    await insert();
    await stepBrushSize(6);
    await browser.keys("e");
    await stepBrushSize(24);
    await browser.keys("d");
    expect(await brushSize()).toBe("6");
    // The grid shown and the guides hidden, so that only the grid's dots are
    // on the edges that settledDots reads.
    await browser.keys("g");
    await browser.keys(["Shift", "g"]);
    // Ellipse's 18.
    await browser.keys("o");
    await stepBrushSize(18);
    await browser.keys(["Shift", "b"]);
    const usual = await settledSurface();
    await browser.keys("z");
    await waitForStatus("Zoomed in");
    // Taller than it was, as zoom.e2e.ts asks, so that the next editor being
    // as tall as this one shows the zoom, and not two editors at their usual
    // size.
    await browser.waitUntil(
      async () => (await settledSurface()).height > usual.height * 1.3,
      { timeoutMsg: "the drawing area never grew with Zoom" },
    );
    const zoomed = await settledSurface();
    const { spacing } = await editorGrid();
    await draw([
      [0.3, 0.3],
      [0.6, 0.7],
    ]);
    // A filled ellipse: its inside, and its line round it.
    await goOn(2);
    expect(await savedKinds("001.ink.png")).toEqual(["fill", undefined]);
    expect(
      await pressedStates(
        "draw",
        "erase",
        "ellipse",
        "polygon",
        "erasing",
        "fill",
        "grid",
        "guides",
        "zoom",
      ),
    ).toEqual({
      draw: "false",
      erase: "false",
      ellipse: "true",
      polygon: "false",
      erasing: "false",
      fill: "true",
      grid: "true",
      guides: "false",
      zoom: "true",
    });
    // The ellipse draws with its own size.
    expect(await brushSize()).toBe("18");
    expect(
      Math.abs((await settledSurface()).height - zoomed.height),
    ).toBeLessThan(2);
    // Zoom's finer grid, with twice the cells each way.
    const dots = await settledDots();
    await saveScreenshot("editor-next-ellipse");
    const xHeight = dots.lines["x-height"];
    if (xHeight === undefined) throw new Error("no x-height");
    const between = dots.rows.filter(
      (row) => row > xHeight + 1 && row < lineBox.baseline - 1,
    );
    expect(between).toHaveLength(9);
    // Enough columns for their steps to be compared.
    expect(dots.columns.length).toBeGreaterThan(2);
    for (const [index, x] of dots.columns.slice(1).entries()) {
      const step = x - (dots.columns[index] ?? 0);
      expect(Math.abs(step - spacing / 2)).toBeLessThanOrEqual(1 / dots.factor);
    }
    await browser.keys("e");
    expect(await brushSize()).toBe("24");
    await browser.keys("d");
    expect(await brushSize()).toBe("6");
    // Ellipse again, which kept its Toggle fill.
    await browser.keys("o");
    expect(await pressedStates("fill")).toEqual({ fill: "true" });
    // It draws a filled ellipse, and saves a second symbol.
    await draw([
      [0.4, 0.6],
      [0.6, 0.4],
    ]);
    await browser.keys(["Control", "Enter"]);
    await browser.waitUntil(async () => (await symbolFiles()).length === 2);
    const [second = ""] = (await symbolFiles()).filter(
      (path) => path !== "001.ink.png",
    );
    expect(await savedKinds(second)).toEqual(["fill", undefined]);
  });

  it("starts the next symbol with a polygon's tools: its Toggle erase, the grid, Snap and Flat ends", async function () {
    await insert();
    await turnOnGrid();
    await browser.keys("f");
    expect(await pressedStates("flat-ends")).toEqual({ "flat-ends": "true" });
    await browser.keys("l");
    // A line of the pen, as Next saves no new symbol that has only the
    // eraser's strokes, ended on its last corner; then Toggle erase.
    for (const point of [
      [0.2, 0.2],
      [0.2, 0.7],
      [0.2, 0.7],
    ] as const) {
      await draw([point]);
    }
    await toggleErase();
    await goOn();
    expect(
      await pressedStates(
        "draw",
        "erase",
        "ellipse",
        "polygon",
        "erasing",
        "grid",
        "snap",
        "flat-ends",
      ),
    ).toEqual({
      draw: "false",
      erase: "false",
      ellipse: "false",
      polygon: "true",
      erasing: "true",
      grid: "true",
      snap: "true",
      "flat-ends": "false",
    });
    const flatEnds = browser.$('[data-inkline-button="flat-ends"]');
    expect(await flatEnds.isEnabled()).toBe(false);
    // Freehand again, Flat ends is on, as it was.
    await browser.keys("d");
    expect(await pressedStates("polygon", "flat-ends")).toEqual({
      polygon: "false",
      "flat-ends": "true",
    });
    expect(await flatEnds.isEnabled()).toBe(true);
  });
});
