import { browser, expect } from "@wdio/globals";
import { brushWidths, defaultBrushWidth } from "../../../src/editor/brushes.ts";
import { loadModules } from "../support/browser.ts";
import {
  brushSize,
  chooseBrushSize,
  insert,
  pressed,
  save,
  typeBrushSize,
} from "../support/editing.ts";
import {
  chooseTool,
  draw,
  markEditor,
  surface,
  toggleErase,
  waitForEditor,
  waitForNext,
} from "../support/editor.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { setSetting } from "../support/settings.ts";
import { startOver } from "../support/start-over.ts";
import { recordOf, symbolFiles } from "../support/vault-files.ts";

/**
 * The brush's size field in the settings row, in real Obsidian: a width typed
 * in it goes to the nearest on the scale, the list beside it and the slider
 * choose from the scale, and the editor's keys wait while it is typed in.
 */

/** Waits for the size field to show `width`. */
async function waitForWidth(width: string, why: string): Promise<void> {
  await browser.waitUntil(async () => (await brushSize()) === width, {
    timeoutMsg: `${why}: the size field did not show ${width}`,
  });
}

/** The slider's value, as the width's position on the scale. */
async function slider(): Promise<string> {
  return browser
    .$(".inkline-editor .inkline-size input[type=range]")
    .getValue();
}

/** Whether the size field has the focus. */
async function fieldFocused(): Promise<boolean> {
  return browser.execute(
    () =>
      activeDocument.activeElement?.classList.contains("inkline-size-field") ===
      true,
  );
}

/** The list's widths as it shows them, and the one it checks. */
async function listShown(): Promise<{
  readonly widths: readonly string[];
  readonly checked: readonly string[];
}> {
  return browser.execute(() => {
    const items = [...activeDocument.querySelectorAll(".menu .menu-item")];
    const text = (item: Element) => item.textContent.trim();
    return {
      widths: items.map(text),
      checked: items
        .filter((item) => item.classList.contains("mod-checked"))
        .map(text),
    };
  });
}

/** The width the list's keyboard selection is on, if any. */
async function selectedWidth(): Promise<string> {
  return browser.execute(
    () =>
      activeDocument
        .querySelector(".menu .menu-item.selected")
        ?.textContent.trim() ?? "",
  );
}

describe("The brush's size field", function () {
  before(async function () {
    await loadModules();
  });
  beforeEach(async function () {
    await startOver();
    await insert();
  });

  it("takes a typed width, the nearest on the scale and the larger of two as near", async function () {
    expect(await brushSize()).toBe(String(defaultBrushWidth));
    for (const [text, width, end] of [
      ["14", "14", "Enter"],
      ["17", "18", "Enter"],
      ["9.5", "10", "Enter"],
      ["300", "24", "Enter"],
      ["0", "6", "Enter"],
      // Leaving the field chooses what it holds, as Enter does.
      ["20", "21", "Tab"],
    ] as const) {
      await typeBrushSize(text, end);
      await waitForWidth(width, `typing ${text}`);
      if (end === "Enter") expect(await surface().isFocused()).toBe(true);
      // The slider follows it.
      expect(await slider()).toBe(String(brushWidths.indexOf(Number(width))));
    }
    await saveScreenshot("brush-size-typed");
  });

  it("puts the width back for text that is not one, and for Esc, which keeps the editor", async function () {
    await typeBrushSize("15", "Enter");
    await waitForWidth("15", "typing 15");
    for (const [text, end] of [
      ["", "Enter"],
      ["wide", "Enter"],
      ["   ", "Tab"],
      ["9", "Escape"],
    ] as const) {
      await typeBrushSize(text, end);
      await waitForWidth("15", `typing ${JSON.stringify(text)}`);
      if (end === "Enter") expect(await surface().isFocused()).toBe(true);
    }
    // Esc put the width back rather than closing the editor.
    expect(await browser.$(".inkline-editor").isExisting()).toBe(true);
  });

  it("keeps the editor's keys out of the field while it is typed in", async function () {
    await browser.$(".inkline-editor .inkline-size-field").click();
    await browser.keys(["Control", "a"]);
    // E would choose Erase outside the field.
    await browser.keys(["1", "e", "4"]);
    expect(await pressed("erase")).toBe("false");
    expect(await pressed("draw")).toBe("true");
    expect(
      await browser.execute(() => {
        const field = activeDocument.querySelector(".inkline-size-field");
        return field?.instanceOf(HTMLInputElement) === true ? field.value : "";
      }),
    ).toBe("1e4");
    // As a number, 1e4 is ten thousand, past the scale's end.
    await browser.keys(["Enter"]);
    await waitForWidth("24", "typing 1e4");
  });

  it("chooses from the list of the scale's widths, by the pointer or the keyboard", async function () {
    await browser.$(".inkline-editor .inkline-size-list").click();
    await browser.$(".menu").waitForDisplayed();
    expect(
      await browser.$(".inkline-size-list").getAttribute("aria-expanded"),
    ).toBe("true");
    const shown = await listShown();
    expect(shown.widths).toEqual(brushWidths.map(String));
    // The width there is checked.
    expect(shown.checked).toEqual([String(defaultBrushWidth)]);
    await saveScreenshot("brush-size-list");
    await browser.keys(["Escape"]);
    await browser.$(".menu").waitForExist({ reverse: true });
    expect(await browser.$(".inkline-editor").isExisting()).toBe(true);
    expect(
      await browser.$(".inkline-size-list").getAttribute("aria-expanded"),
    ).toBe("false");
    await chooseBrushSize("9");
    expect(await slider()).toBe("2");
    // From the field, the down arrow opens the list, which the arrows and
    // Enter work, and the focus comes back to the field.
    await browser.$(".inkline-editor .inkline-size-field").click();
    await browser.keys(["ArrowDown"]);
    await browser.$(".menu").waitForDisplayed();
    // The menu moves its selection with the arrows, not Home or End.
    await browser.waitUntil(
      async () => {
        await browser.keys(["ArrowDown"]);
        return (await selectedWidth()) === "24";
      },
      { interval: 50, timeoutMsg: "the arrows did not reach 24" },
    );
    await browser.keys(["Enter"]);
    await waitForWidth("24", "the list's last width");
    await browser.$(".menu").waitForExist({ reverse: true });
    expect(await fieldFocused()).toBe(true);
  });
});

describe("Focus in the brush's size field", function () {
  beforeEach(async function () {
    await startOver();
  });

  for (const editor of ["quick", "full"]) {
    it(`selects the width on focus and returns to drawing on Enter in the ${editor} editor`, async function () {
      if (editor === "quick") {
        await insert();
      } else {
        await browser.executeObsidianCommand("inkline:create-symbol-in-tab");
        await waitForEditor();
      }
      const field = browser.$(".inkline-editor .inkline-size-field");
      await field.click();
      await browser.keys(["1", "4"]);
      const typed = await brushSize();
      await browser.keys(["Enter"]);
      const width = await brushSize();
      const drawingFocused = await surface().isFocused();
      await browser.keys(["e"]);
      expect({
        typed,
        width,
        drawingFocused,
        erase: await pressed("erase"),
      }).toEqual({
        typed: "14",
        width: "14",
        drawingFocused: true,
        erase: "true",
      });

      await browser.$(".inkline-editor .inkline-size label").click();
      await browser.keys(["Tab"]);
      expect(await browser.$(".inkline-size-list").isFocused()).toBe(true);
      await browser.keys(["Shift", "Tab"]);
      expect(await fieldFocused()).toBe(true);
      await saveScreenshot(`brush-size-focused-${editor}`);
      await browser.keys(["9"]);
      expect(await brushSize()).toBe("9");

      // A click at the left of the focused field puts the caret before the 9.
      await field.click({ x: -8 });
      await browser.keys(["4"]);
      expect(await brushSize()).toBe("49");
    });
  }
});

/** The width the size field shows once `tool` is chosen. */
async function widthOf(tool: string): Promise<string> {
  await chooseTool(tool);
  return brushSize();
}

/** Whether the settings row shows a size, as only a tool with a brush has. */
async function sizeShown(): Promise<boolean> {
  return browser.$(".inkline-editor .inkline-size").isDisplayed();
}

/**
 * Draws a level stroke with Draw, and an ellipse with Ellipse below it, then
 * saves the symbol, for {@link expectSaved}.
 */
async function drawStrokeAndEllipse(): Promise<void> {
  await chooseTool("draw");
  await draw([
    [0.2, 0.3],
    [0.8, 0.3],
  ]);
  await chooseTool("ellipse");
  await toggleErase(false);
  await draw([
    [0.3, 0.5],
    [0.7, 0.8],
  ]);
  await save();
}

/**
 * Checks that the symbol saved at `path` holds strokes of the pen with the
 * sizes `widths` give, in sixteenths of a drawing pixel.
 */
async function expectSaved(
  path: string,
  widths: readonly number[],
): Promise<void> {
  const record: unknown = JSON.parse(await recordOf(path));
  expect(record).toMatchObject({
    strokes: widths.map((width) => ({ tool: "pen", size: width * 16 })),
  });
}

// Shared brush size (#605): on by default, every tool with a brush has one
// width; off, each keeps its own. An editor reads the setting as it opens,
// so a change applies from the next one, including the one Next opens.
describe("Shared brush size", function () {
  before(async function () {
    await loadModules();
  });
  beforeEach(async function () {
    await startOver();
  });
  afterEach(async function () {
    await setSetting("sharedBrushSize", true);
  });

  it("gives every tool the width set in any one of them, while on", async function () {
    await insert();
    const start = String(defaultBrushWidth);
    for (const tool of [
      "draw",
      "erase",
      "ellipse",
      "rectangle",
      "polygon",
      "path",
    ]) {
      expect(await widthOf(tool)).toBe(start);
    }
    await chooseTool("draw");
    await typeBrushSize("13", "Enter");
    await waitForWidth("13", "typing 13");
    expect(await widthOf("erase")).toBe("13");
    await chooseBrushSize("16");
    expect(await widthOf("ellipse")).toBe("16");
    // A shape's Toggle erase keeps its width.
    await toggleErase();
    expect(await brushSize()).toBe("16");
    // Move draws nothing, so shows no size, and changes none.
    await chooseTool("move");
    expect(await sizeShown()).toBe(false);
    for (const tool of ["draw", "erase", "rectangle", "polygon", "path"]) {
      expect(await widthOf(tool)).toBe("16");
    }
    // What each tool draws is as wide as it shows.
    await drawStrokeAndEllipse();
    await expectSaved("001.ink.png", [16, 16]);
  });

  it("keeps each tool's own width, from the one they shared, while off", async function () {
    await setSetting("sharedBrushSize", false);
    await insert();
    const start = String(defaultBrushWidth);
    await chooseTool("draw");
    await typeBrushSize("13", "Enter");
    await waitForWidth("13", "typing 13");
    expect(await widthOf("erase")).toBe(start);
    await chooseBrushSize("16");
    expect(await widthOf("ellipse")).toBe(start);
    await chooseBrushSize("18");
    // A shape has one width, whether it draws or erases.
    await toggleErase();
    expect(await brushSize()).toBe("18");
    expect(await widthOf("rectangle")).toBe(start);
    expect(await widthOf("polygon")).toBe(start);
    expect(await widthOf("path")).toBe(start);
    await chooseTool("move");
    expect(await sizeShown()).toBe(false);
    expect(await widthOf("draw")).toBe("13");
    expect(await widthOf("erase")).toBe("16");
    expect(await widthOf("ellipse")).toBe("18");
    await drawStrokeAndEllipse();
    await expectSaved("001.ink.png", [13, 18]);
  });

  it("keeps the setting an editor opened with while it is open", async function () {
    await setSetting("sharedBrushSize", false);
    await insert();
    await chooseBrushSize("6");
    expect(await widthOf("erase")).toBe(String(defaultBrushWidth));
    await chooseBrushSize("24");
    // Turned on meanwhile, with Erase in use, and Erase drawn with: the tools
    // still keep their own widths until the next editor.
    await setSetting("sharedBrushSize", true);
    await draw([
      [0.3, 0.5],
      [0.7, 0.5],
    ]);
    expect(await widthOf("draw")).toBe("6");
    await setSetting("sharedBrushSize", false);
    expect(await widthOf("erase")).toBe("24");
    expect(await widthOf("draw")).toBe("6");
  });

  for (const between of ["move", "trace"]) {
    it(`starts the next editor sharing the width of the tool used before ${between === "move" ? "Move" : "Trace"}`, async function () {
      await setSetting("sharedBrushSize", false);
      await insert();
      await chooseBrushSize("6");
      await draw([
        [0.2, 0.3],
        [0.8, 0.3],
      ]);
      await chooseTool("erase");
      await chooseBrushSize("24");
      await chooseTool(between);
      // Turned on now, it applies from the next editor, which Next opens with
      // this one's tool chosen and the width of Erase, the tool used last.
      await setSetting("sharedBrushSize", true);
      await markEditor();
      await browser.keys(["Control", "Shift", "Enter"]);
      await waitForNext(1);
      expect(await pressed(between)).toBe("true");
      for (const tool of ["draw", "erase", "polygon", "ellipse"]) {
        expect(await widthOf(tool)).toBe("24");
      }
      await draw([
        [0.3, 0.5],
        [0.7, 0.8],
      ]);
      await save();
      expect(await symbolFiles()).toHaveLength(2);
      await expectSaved("001.ink.png", [6]);
      const [next = ""] = (await symbolFiles()).filter(
        (path) => path !== "001.ink.png",
      );
      await expectSaved(next, [24]);
    });
  }

  it("starts each tool of the next editor from the width they shared", async function () {
    await insert();
    await chooseBrushSize("21");
    await chooseTool("erase");
    await chooseBrushSize("9");
    await chooseTool("draw");
    await draw([
      [0.2, 0.3],
      [0.8, 0.3],
    ]);
    // Turned off now, the next editor's tools each keep their own width,
    // starting from 9, the width they shared.
    await setSetting("sharedBrushSize", false);
    await markEditor();
    await browser.keys(["Control", "Shift", "Enter"]);
    await waitForNext(1);
    expect(await widthOf("erase")).toBe("9");
    await chooseBrushSize("16");
    expect(await widthOf("draw")).toBe("9");
    expect(await widthOf("path")).toBe("9");
  });
});
