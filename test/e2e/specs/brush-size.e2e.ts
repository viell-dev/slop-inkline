import { browser, expect } from "@wdio/globals";
import { brushWidths, defaultBrushWidth } from "../../../src/editor/brushes.ts";
import { loadModules } from "../support/browser.ts";
import {
  brushSize,
  chooseBrushSize,
  insert,
  pressed,
  typeBrushSize,
} from "../support/editing.ts";
import { chooseTool, startOver } from "../support/editor.ts";
import { saveScreenshot } from "../support/screenshots.ts";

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
    }
    // Esc put the width back rather than closing the editor.
    expect(await browser.$(".inkline-editor").isExisting()).toBe(true);
  });

  it("keeps the editor's keys out of the field while it is typed in", async function () {
    await browser.$(".inkline-editor .inkline-size-field").click();
    await browser.keys(["Control", "a"]);
    // E would choose Erase, and 4 the width 24, outside the field.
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

  it("keeps each brush's width, typed or chosen, for the tools that share it", async function () {
    await typeBrushSize("13", "Enter");
    await waitForWidth("13", "typing 13");
    await chooseTool("erase");
    expect(await brushSize()).toBe(String(defaultBrushWidth));
    await chooseBrushSize("16");
    await chooseTool("ellipse");
    expect(await brushSize()).toBe("13");
    await chooseTool("move");
    // Move draws nothing, so it shows no size.
    expect(await browser.$(".inkline-size").isDisplayed()).toBe(false);
    await chooseTool("erase");
    expect(await brushSize()).toBe("16");
  });
});
