// The room an editor has, for end-to-end tests: a window made shorter,
// narrower or wider, as dragging its edges does, a split of full editors
// stacked top and bottom, and what an editor then shows of its drawing area
// and whether it scrolls (#674).

import { browser } from "@wdio/globals";
import { framesDrawn } from "./waits.ts";

/**
 * The window's size, in pixels of the screen, before a test changed it: CSS
 * pixels at page zoom 100%.
 */
let usual: { width: number; height: number } | undefined;

/** Whether the window has `size`, in pixels of the screen, at any zoom. */
async function hasSize(size: {
  width: number;
  height: number;
}): Promise<boolean> {
  return browser.execute(
    ({ width, height }) =>
      Math.abs(window.innerWidth * devicePixelRatio - width) < 1 &&
      Math.abs(window.innerHeight * devicePixelRatio - height) < 1,
    size,
  );
}

/**
 * Makes the window `width` and `height` pixels of the screen, CSS pixels at
 * page zoom 100%, either of them its own if left out, as dragging its edges
 * does, and waits until the page has that size. The window manager the tests
 * run under keeps the window the size of the screen, so the page is laid out
 * at this size instead, which Chromium reports to it as a resize of the
 * window.
 */
export async function setWindowSize(wanted: {
  width?: number;
  height?: number;
}): Promise<void> {
  usual ??= await browser.execute(() => ({
    width: Math.round(window.innerWidth * devicePixelRatio),
    height: Math.round(window.innerHeight * devicePixelRatio),
  }));
  const size = { ...usual, ...wanted };
  await browser.sendCommand("Emulation.setDeviceMetricsOverride", {
    ...size,
    deviceScaleFactor: 0,
    mobile: false,
  });
  await browser.waitUntil(async () => hasSize(size), {
    timeoutMsg: `the window did not become ${JSON.stringify(size)}`,
  });
  await framesDrawn();
}

/** {@link setWindowSize} with a height alone. */
export async function setWindowHeight(height: number): Promise<void> {
  await setWindowSize({ height });
}

/** Gives the window back its own size, after {@link setWindowSize}. */
export async function restoreWindow(): Promise<void> {
  if (usual === undefined) return;
  const size = usual;
  await browser.sendCommand("Emulation.clearDeviceMetricsOverride", {});
  await browser.waitUntil(async () => hasSize(size), {
    timeoutMsg: "the window did not get its size back",
  });
  await framesDrawn();
}

/**
 * Opens the ink at `path` in a full editor, as Edit ink does with Default
 * editor mode set to the tab, in the active pane.
 */
export async function openFullEditor(path: string): Promise<void> {
  await browser.executeObsidian(async ({ plugins, app }, filePath) => {
    const file = app.vault.getFileByPath(filePath);
    if (file === null) throw new Error(`no ${filePath}`);
    await plugins.inkline.editSymbol(file, "tab");
  }, path);
}

/** Shows the note at `path` in the active pane. */
export async function showNote(path: string): Promise<void> {
  await browser.executeObsidian(async ({ app }, filePath) => {
    const file = app.vault.getFileByPath(filePath);
    if (file === null) throw new Error(`no ${filePath}`);
    await app.workspace.getLeaf(false).openFile(file);
  }, path);
}

/** Splits the active pane top and bottom, and makes the lower one active. */
export async function splitBelow(): Promise<void> {
  await browser.executeObsidian(({ app }) => {
    const leaf = app.workspace.getLeaf("split", "horizontal");
    app.workspace.setActiveLeaf(leaf, { focus: true });
  });
}

/** What an editor shows of its drawing area, in CSS pixels. */
export interface Room {
  /** How much taller the editor is than its frame shows, so that it scrolls. */
  readonly overflow: number;
  /** The drawing area's border box. */
  readonly surface: {
    readonly top: number;
    readonly bottom: number;
    readonly width: number;
    readonly height: number;
  };
  /** How wide the box the drawing area is in is. */
  readonly room: number;
  /** Where the frame shows the editor, from its top to its bottom. */
  readonly frame: { readonly top: number; readonly bottom: number };
  /** The frame's width, of a modal its border too. */
  readonly width: number;
  /** How far the frame is scrolled down. */
  readonly scrolled: number;
}

/**
 * What each editor shows, in the order they are in the document, once the
 * drawing areas stop changing size: their frames, modal or page, are the
 * `.inkline-editor` elements.
 */
export async function rooms(): Promise<Room[]> {
  const read = () =>
    browser.execute(() =>
      [...document.querySelectorAll<HTMLElement>(".inkline-editor")].map(
        (editor) => {
          const part = (selector: string): DOMRect => {
            const element = editor.querySelector(selector);
            if (element === null) throw new Error(`no ${selector}`);
            return element.getBoundingClientRect();
          };
          const surface = part(".inkline-surface");
          const frame = editor.getBoundingClientRect();
          const holder = editor.querySelector(".inkline-drawing");
          return {
            overflow: editor.scrollHeight - editor.clientHeight,
            surface: {
              top: surface.top,
              bottom: surface.bottom,
              width: surface.width,
              height: surface.height,
            },
            room:
              holder === null
                ? 0
                : Number.parseFloat(getComputedStyle(holder).width),
            frame: { top: frame.top, bottom: frame.bottom },
            width: frame.width,
            scrolled: editor.scrollTop,
          };
        },
      ),
    );
  let before = JSON.stringify(await read());
  await browser.waitUntil(async () => {
    await framesDrawn();
    const now = JSON.stringify(await read());
    const settled = now === before;
    before = now;
    return settled;
  });
  return read();
}

/** The only editor's {@link Room}. */
export async function room(): Promise<Room> {
  const [only, ...others] = await rooms();
  if (only === undefined || others.length > 0) {
    throw new Error(`${String(others.length + (only ? 1 : 0))} editors`);
  }
  return only;
}

/**
 * Windows, in pixels of the screen, that both editors show everything in with
 * a drawing area between its largest and its smallest, in either view.
 */
export const shorter = { usual: 560, magnified: 800 } as const;

/**
 * Windows, in pixels of the screen, too short for either editor with its
 * smallest drawing area in either view, though not for that area alone.
 */
export const tooShort = { usual: 360, magnified: 600 } as const;

/**
 * Scrolls the only editor until the drawing area is in the middle of its
 * frame, as the wheel would, for a test to draw on in a short one.
 */
export async function scrollToDrawing(): Promise<void> {
  await browser.execute(() => {
    document
      .querySelector(".inkline-editor .inkline-surface")
      ?.scrollIntoView({ block: "center" });
  });
  await framesDrawn();
}
