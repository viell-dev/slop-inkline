// Steps for the editor tests that start from Editor.md: opening the editor at
// its marker or on a symbol file, saving one symbol, and reading the name
// field, the strokes and the drafts, in end-to-end tests.

import { browser } from "@wdio/globals";
import { brushWidths } from "../../../src/editor/brushes.ts";
import { draw, waitForEditor } from "./editor.ts";
import { openAtMarker } from "./notes.ts";
import { recordOf } from "./vault-files.ts";

/** A stroke of four points across the middle of the surface, for {@link draw}. */
export const zigzag = [
  [0.4, 0.3],
  [0.45, 0.7],
  [0.5, 0.3],
  [0.55, 0.7],
] as const;

/**
 * Opens Editor.md at its marker, which edits it, and then the editor of a new
 * symbol. With `settle`, it pauses that many milliseconds between the two,
 * which leaves the marker's edit out of the next one's undo step; without
 * it, it does not pause at all.
 */
export async function insert({
  settle,
}: { settle?: number } = {}): Promise<void> {
  await openAtMarker("Editor.md", "HERE");
  if (settle !== undefined) await browser.pause(settle);
  await browser.executeObsidianCommand("inkline:insert-symbol");
  await waitForEditor();
}

/**
 * Opens the editor on a symbol file, and waits for it with
 * {@link waitForEditor}, which `wait` goes to.
 */
export async function editFile(
  path: string,
  wait: Parameters<typeof waitForEditor>[0] = {},
): Promise<void> {
  await browser.executeObsidian(({ app, plugins }, filePath) => {
    const file = app.vault.getFileByPath(filePath);
    if (file === null) throw new Error(`no ${filePath}`);
    void plugins.inkline.editSymbol(file, "modal");
  }, path);
  await waitForEditor(wait);
}

export async function draftCount(): Promise<number> {
  return browser.executeObsidian(({ app }) => {
    const ids: unknown = app.loadLocalStorage("inkline-drafts");
    return Array.isArray(ids) ? ids.length : 0;
  });
}

/** Saves one new symbol, 001.ink.png, with one stroke. */
export async function saveOne(): Promise<void> {
  await insert();
  await draw(zigzag);
  await browser.keys(["Control", "Enter"]);
  await waitClosed();
}

/** Puts `name` in the open editor's name field, in place of what it holds. */
export async function nameSymbol(name: string): Promise<void> {
  await browser.$(".inkline-editor .inkline-name").setValue(name);
}

/** What the open editor's name field holds, and its placeholder. */
export async function nameField(): Promise<{
  value: string;
  placeholder: string;
}> {
  return browser.execute(() => {
    const field = document.querySelector(".inkline-editor .inkline-name");
    return field instanceof HTMLInputElement
      ? { value: field.value, placeholder: field.placeholder }
      : { value: "none", placeholder: "none" };
  });
}

/** Waits for every symbol editor to close. */
export async function waitClosed(): Promise<void> {
  await browser.$(".inkline-editor").waitForExist({ reverse: true });
}

/** Saves and closes the open editor. */
export async function save(): Promise<void> {
  await browser.keys(["Control", "Enter"]);
  await waitClosed();
}

/** Whether Inkline is enabled, which needs no Inkline to tell. */
export async function inklineOn(): Promise<boolean> {
  return browser.executeObsidian(({ app }) => {
    const plugins: unknown = Reflect.get(app, "plugins");
    const on: unknown =
      typeof plugins === "object" && plugins !== null
        ? Reflect.get(plugins, "enabledPlugins")
        : undefined;
    return on instanceof Set && on.has("inkline");
  });
}

/** How many strokes a symbol file's record holds. */
export async function strokeCount(path: string): Promise<number> {
  const record = JSON.parse(await recordOf(path)) as { strokes?: unknown[] };
  return record.strokes?.length ?? -1;
}

/** Whether a toolbar button shows itself pressed. */
export async function pressed(button: string): Promise<string | null> {
  return browser
    .$(`[data-inkline-button="${button}"]`)
    .getAttribute("aria-pressed");
}

/**
 * Shows the grid with G and, unless `snap` is false, turns Snap on
 * with S, so that what the pointer places goes on the grid; then waits for
 * their buttons to say so.
 */
export async function turnOnGrid(snap = true): Promise<void> {
  await browser.keys("g");
  await browser.waitUntil(async () => (await pressed("grid")) === "true");
  if (!snap) return;
  await browser.keys(["s"]);
  await browser.waitUntil(async () => (await pressed("snap")) === "true");
}

/**
 * The brush width that the size field in the settings row shows, in drawing
 * pixels, as its text. The field keeps the last width it showed while a tool
 * that draws nothing hides it.
 */
export async function brushSize(): Promise<string> {
  return browser.execute(() => {
    const field = activeDocument.querySelector(
      ".inkline-editor .inkline-size .inkline-size-field",
    );
    if (field?.instanceOf(HTMLInputElement) !== true) {
      throw new Error("no size field");
    }
    return field.value;
  });
}

/**
 * Chooses the brush width `width` from the list beside the settings row's
 * size field, as a person does with the pointer.
 */
export async function chooseBrushSize(width: string): Promise<void> {
  await browser.$(".inkline-editor .inkline-size-list").click();
  await browser
    .$(
      `//div[contains(@class, "menu-item-title")][normalize-space(.)="${width}"]`,
    )
    .click();
  await browser.waitUntil(async () => (await brushSize()) === width, {
    timeoutMsg: `the size field did not show ${width}`,
  });
}

/**
 * Steps the brush to `width` with − and +, as a person does at the keyboard,
 * waiting for the size field to show each step; the drawing area keeps the
 * focus, so that the editor's keys work on after it.
 */
export async function stepBrushSize(width: number): Promise<void> {
  // At most one step for each width of the scale.
  for (let steps = brushWidths.length; steps > 0; steps--) {
    const now = Number(await brushSize());
    if (now === width) return;
    await browser.keys(now < width ? "+" : "-");
    await browser.waitUntil(async () => Number(await brushSize()) !== now, {
      timeoutMsg: `the brush stayed at ${String(now)} on its way to ${String(width)}`,
    });
  }
  throw new Error(`the brush never came to ${String(width)}`);
}

/**
 * Types `text` in place of what the settings row's size field holds, as a
 * person does after clicking in it: selects it all and deletes it, checking
 * that the field is empty, types `text`, checking that the field holds just
 * that, and then presses `end`: Enter, Tab to leave the field, or Escape.
 * Returns once `end` is sent; the field's width is for the caller to wait
 * for.
 */
export async function typeBrushSize(
  text: string,
  end: "Enter" | "Tab" | "Escape",
): Promise<void> {
  await browser.$(".inkline-editor .inkline-size-field").click();
  // Backspace is also one of the editor's keys, which waits while the field
  // is typed in.
  await browser.keys(["Control", "a"]);
  await browser.keys(["Backspace"]);
  await browser.waitUntil(async () => (await brushSize()) === "", {
    timeoutMsg: "the size field was not emptied",
  });
  if (text !== "") {
    await browser.keys(text.split(""));
    await browser.waitUntil(async () => (await brushSize()) === text, {
      timeoutMsg: `the size field did not hold ${JSON.stringify(text)}`,
    });
  }
  await browser.keys([end]);
}

/** Chooses a symbol in the open choice of symbols, by typing its name. */
export async function chooseSymbol(name: string): Promise<void> {
  await browser.$(".prompt-input").waitForDisplayed();
  await browser.keys(name);
  await browser.keys(["Enter"]);
}

export const nothingDrawn = "Not saved: nothing drawn yet";
