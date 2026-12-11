// Steps for driving the editor in end-to-end tests.

import { browser } from "@wdio/globals";
import type { TFile } from "obsidian";
import { Key, type ChainablePromiseElement } from "webdriverio";
import { obsidianPage } from "wdio-obsidian-service";
import { stalledAfter } from "../../../src/notes/file-writes.ts";
import { loadModules } from "./browser.ts";
import { freeStorage, undoStubs } from "./faults.ts";
import { framesDrawn } from "./waits.ts";

/** Opens a note in the editor and puts the cursor where `marker` was, removing it. */
export async function openAtMarker(
  path: string,
  marker: string,
): Promise<void> {
  await showNote(path);
  // The editor can show the note a moment after the file opens.
  await browser.waitUntil(async () =>
    browser.executeObsidian(
      ({ app, obsidian }, file, text) => {
        const view = app.workspace.getActiveViewOfType(obsidian.MarkdownView);
        return (
          view?.file?.path === file && view.editor.getValue().includes(text)
        );
      },
      path,
      marker,
    ),
  );
  const at = await browser.executeObsidian(({ app, obsidian }, text) => {
    const view = app.workspace.getActiveViewOfType(obsidian.MarkdownView);
    if (view === null) throw new Error("no Markdown view");
    const editor = view.editor;
    const found = editor.getValue().indexOf(text);
    if (found === -1) throw new Error(`no ${text} in the note`);
    editor.setSelection(
      editor.offsetToPos(found),
      editor.offsetToPos(found + text.length),
    );
    editor.replaceSelection("");
    editor.focus();
    return found;
  }, marker);
  // Removed beside a code span's backtick, the marker can leave Live
  // Preview's selection reaching past it once the editor redraws the span,
  // so the cursor is put where the marker was until it stays there for two
  // checks running.
  let held = 0;
  await browser.waitUntil(
    async () => {
      const there = await browser.executeObsidian(
        ({ app, obsidian }, offset) => {
          const view = app.workspace.getActiveViewOfType(obsidian.MarkdownView);
          if (view === null) throw new Error("no Markdown view");
          const editor = view.editor;
          const from = editor.posToOffset(editor.getCursor("from"));
          const to = editor.posToOffset(editor.getCursor("to"));
          if (from === offset && to === offset) return true;
          editor.setCursor(editor.offsetToPos(offset));
          return false;
        },
        at,
      );
      held = there ? held + 1 : 0;
      return held >= 2;
    },
    { interval: 50 },
  );
}

/** The active note's text, as the editor has it. */
export async function noteText(): Promise<string> {
  return browser.executeObsidian(({ app, obsidian }) => {
    const view = app.workspace.getActiveViewOfType(obsidian.MarkdownView);
    if (view === null) throw new Error("no Markdown view");
    return view.editor.getValue();
  });
}

/** Waits for a notice whose text includes `text`. */
export async function waitForNotice(text: string): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (wanted) =>
          [...document.querySelectorAll(".notice")].some((notice) =>
            notice.textContent.includes(wanted),
          ),
        text,
      ),
    { timeoutMsg: `no notice with "${text}"` },
  );
}

/** The editor's drawing surface. */
export function surface(): ChainablePromiseElement {
  return browser.$(".inkline-editor .inkline-surface");
}

/**
 * Shows the note at `path`, in the tab that already shows it if one does.
 * `obsidianPage.openFile` opens a new tab each time, and in Obsidian 1.13.4
 * and 1.14.4 a note opened in a second tab just after an edit in the first
 * can miss that edit, which an edit in the second then overwrites, on disk
 * and in both tabs: a test's next step would lose what the one before it
 * inserted.
 */
async function showNote(path: string): Promise<void> {
  const shown = await browser.executeObsidian(({ app, obsidian }, file) => {
    const leaf = app.workspace
      .getLeavesOfType("markdown")
      .find(
        (candidate) =>
          candidate.view instanceof obsidian.MarkdownView &&
          candidate.view.file?.path === file,
      );
    if (leaf === undefined) return false;
    app.workspace.setActiveLeaf(leaf, { focus: true });
    return true;
  }, path);
  if (!shown) await obsidianPage.openFile(path);
}

/**
 * Waits for the editor to be open and to have drawn its first frame. In that
 * frame it sizes its preview line, so that a preview measured before it
 * would read the size of an empty canvas. Keyboard focus is ready at once.
 * With `timeout`, it waits that many ms for the editor to open, in place of
 * the suite's usual limit, as one of the largest symbols needs
 * ({@link largeOpenLimit}).
 */
export async function waitForEditor(
  wait: { timeout?: number } = {},
): Promise<void> {
  // Any editor's: a second can open over the first, as the command palette
  // can open it, and the frames below are drawn for both.
  await browser
    .$(".inkline-editor .inkline-surface", { strict: false })
    .waitForDisplayed(wait);
  await framesDrawn();
}

/** Marks the open editor, so that {@link waitForNext} can tell it apart. */
export async function markEditor(): Promise<void> {
  await browser.execute(() => {
    for (const editor of document.querySelectorAll(".inkline-editor")) {
      editor.setAttribute("data-inkline-test-before", "");
    }
  });
}

/**
 * Waits for the next editor after Next: `count` symbol files saved, and an
 * editor that {@link markEditor} did not mark, whose status is still empty.
 */
export async function waitForNext(count: number): Promise<void> {
  const fresh = ".inkline-editor:not([data-inkline-test-before])";
  await browser.waitUntil(
    async () =>
      (await symbolFiles()).length === count &&
      (await browser.$(fresh).isExisting()) &&
      (await browser.$(`${fresh} .inkline-status`).getText()) === "",
    { timeoutMsg: `no editor after ${String(count)} symbols` },
  );
  await waitForEditor();
}

/**
 * Draws through points on the surface with a mouse, as fractions of its
 * width and height from its top left corner.
 */
export async function draw(
  points: readonly (readonly [number, number])[],
  pointerType: "mouse" | "pen" | "touch" = "mouse",
): Promise<void> {
  const canvas = surface();
  const { width, height } = await settledSurface();
  const at = ([x, y]: readonly [number, number]) => ({
    origin: canvas,
    // Offsets are from the element's centre.
    x: Math.round((x - 0.5) * width),
    y: Math.round((y - 0.5) * height),
  });
  const [first, ...rest] = points;
  if (first === undefined) return;
  const action = browser.action("pointer", { parameters: { pointerType } });
  action.move(at(first)).down();
  for (const point of rest) action.move({ ...at(point), duration: 20 });
  action.up();
  await action.perform();
}

/** How to reach a fraction of the surface in an action with several sources. */
async function surfaceOffsets() {
  const { width, height } = await settledSurface();
  const canvas = await surface().getElement();
  return ([x, y]: readonly [number, number]) => ({
    origin: canvas,
    // Offsets are from the element's centre.
    x: Math.round((x - 0.5) * width),
    y: Math.round((y - 0.5) * height),
  });
}

/** A point of {@link drawShifted}, and whether Shift is down at it. */
export interface ShiftedPoint {
  /** Fractions of the surface's width and height from its top left corner. */
  readonly at: readonly [number, number];
  readonly shift: boolean;
}

/**
 * Draws with a mouse as {@link draw} does, with Shift down or up at each
 * point: pressed at the first, moved through the rest, and let go at the last
 * with Shift as `release` says, by default as it is there. Shift changes in a
 * step of its own before the pointer's, so that no pointer event comes between
 * the change and the event that reports it. It is up again afterwards.
 */
export async function drawShifted(
  points: readonly ShiftedPoint[],
  release = points.at(-1)?.shift ?? false,
): Promise<void> {
  const [first, ...rest] = points;
  if (first === undefined) return;
  const at = await surfaceOffsets();
  const keys = browser.action("key");
  const pointer = browser.action("pointer", {
    parameters: { pointerType: "mouse" },
  });
  let held = false;
  /** Brings Shift to `wanted`, while the pointer waits. */
  const shift = (wanted: boolean): void => {
    if (wanted === held) return;
    held = wanted;
    if (wanted) keys.down(Key.Shift);
    else keys.up(Key.Shift);
    pointer.pause(10);
  };
  /** Keeps the keys in step with the pointer's next action. */
  const step = (): void => {
    keys.pause(10);
  };
  shift(first.shift);
  step();
  pointer.move(at(first.at));
  step();
  pointer.down();
  for (const point of rest) {
    shift(point.shift);
    step();
    pointer.move({ ...at(point.at), duration: 20 });
  }
  shift(release);
  step();
  pointer.up();
  shift(false);
  await browser.actions([keys, pointer]);
}

/**
 * Draws through points as {@link draw} does, holds the pointer still at the
 * last for `hold` ms, presses the keys of `chord` together there if any, such
 * as Control and Enter, and lets go after another `hold`: all in one WebDriver
 * command. The drawing area captures the pointer, and a press held from one
 * command to the next loses that capture with the button still down when the
 * next command starts, before its release arrives, so the editor ends the
 * stroke there as a lost capture, and what a release does goes untested
 * (#391). What the page shows while the button is down is read in the page,
 * by a listener for the release, which comes after the hold, when the editor
 * has drawn its frames.
 */
export async function drawAndHold(
  points: readonly (readonly [number, number])[],
  { hold = 300, chord = [] }: { hold?: number; chord?: readonly string[] } = {},
): Promise<void> {
  const [first, ...rest] = points;
  if (first === undefined) return;
  const at = await surfaceOffsets();
  const keys = browser.action("key");
  const pointer = browser.action("pointer", {
    parameters: { pointerType: "mouse" },
  });
  pointer.move(at(first)).down();
  keys.pause(10).pause(10);
  for (const point of rest) {
    pointer.move({ ...at(point), duration: 20 });
    keys.pause(10);
  }
  pointer.pause(hold);
  keys.pause(10);
  for (const key of chord) {
    keys.down(key);
    pointer.pause(10);
  }
  for (const key of [...chord].reverse()) {
    keys.up(key);
    pointer.pause(10);
  }
  pointer.pause(hold).up();
  await browser.actions([keys, pointer]);
}

/** Clicks at each point, as fractions of the surface. */
export async function clickEach(
  ...points: readonly (readonly [number, number])[]
): Promise<void> {
  for (const at of points) await draw([at]);
}

/**
 * Clicks the surface at each point, as fractions of its width and height
 * from its top left corner: a press and a release, with the pointer moved
 * there between them as a mouse is. The surface settles once, before the
 * first, where {@link clickEach} has it settle before each.
 */
export async function clickSurfacePoints(
  ...points: readonly (readonly [number, number])[]
): Promise<void> {
  const canvas = surface();
  const { width, height } = await settledSurface();
  for (const [x, y] of points) {
    await browser
      .action("pointer", { parameters: { pointerType: "mouse" } })
      .move({
        origin: canvas,
        x: Math.round((x - 0.5) * width),
        y: Math.round((y - 0.5) * height),
        duration: 20,
      })
      .down()
      .up()
      .perform();
  }
}

/** Clicks at each point, as fractions of the surface, with Shift held. */
export async function shiftClick(
  ...points: readonly (readonly [number, number])[]
): Promise<void> {
  for (const at of points) await drawShifted([{ at, shift: true }]);
}

/**
 * Draws through points as {@link draw} does, with Shift held from before the
 * press until after the release, so that the stroke is a straight line from
 * the first to the last.
 */
export async function drawHoldingShift(
  points: readonly (readonly [number, number])[],
): Promise<void> {
  await drawShifted(points.map((at) => ({ at, shift: true })));
}

/**
 * Moves a mouse to a point on the surface with no button down, with Shift
 * down or up as it says, and up again after.
 */
export async function hoverShifted({ at, shift }: ShiftedPoint): Promise<void> {
  const place = await surfaceOffsets();
  const keys = browser.action("key");
  const pointer = browser.action("pointer", {
    parameters: { pointerType: "mouse" },
  });
  if (shift) {
    keys.down(Key.Shift);
    pointer.pause(10);
  }
  keys.pause(10);
  pointer.move({ ...place(at), duration: 20 });
  if (shift) {
    keys.up(Key.Shift);
    pointer.pause(10);
  }
  await browser.actions([keys, pointer]);
}

/**
 * Chooses `tool` in the editor's tool column by its button, as a click does,
 * and waits for the column to show it chosen: one of `move`, `draw`, `erase`,
 * `ellipse`, `polygon`, `path`, or `trace`.
 */
export async function chooseTool(tool: string): Promise<void> {
  const button = browser.$(`.inkline-editor [data-inkline-button="${tool}"]`);
  await button.click();
  await browser.waitUntil(
    async () => (await button.getAttribute("aria-pressed")) === "true",
    { timeoutMsg: `${tool} was not chosen` },
  );
}

/**
 * Turns the chosen shape's Toggle erase on or off by its button, as a click
 * does, and waits for it to show so: the shape then takes ink away, or adds
 * it again.
 */
export async function toggleErase(on = true): Promise<void> {
  const button = browser.$('.inkline-editor [data-inkline-button="erasing"]');
  if ((await button.getAttribute("aria-pressed")) !== String(on)) {
    await button.click();
  }
  await browser.waitUntil(
    async () => (await button.getAttribute("aria-pressed")) === String(on),
    { timeoutMsg: `Toggle erase did not turn ${on ? "on" : "off"}` },
  );
}

/**
 * Waits for the editor's status line to say `text`, failing with what it last
 * said.
 */
export async function waitForStatus(
  text: string,
  timeout = 20_000,
): Promise<void> {
  const status = browser.$(".inkline-status");
  let shown = "";
  try {
    await browser.waitUntil(
      async () => {
        shown = (await status.isExisting()) ? await status.getText() : "";
        return shown.includes(text);
      },
      { timeout },
    );
  } catch (error) {
    throw new Error(`waited for "${text}", but the status said "${shown}"`, {
      cause: error,
    });
  }
}

/**
 * Waits for the surface to stop growing, as the modal does when it opens,
 * and returns its size: until two reads of its size 50 ms apart agree. The
 * reads and the waits between them run in the page, in one round trip. The
 * size is the element's layout size in whole pixels, `offsetWidth` and
 * `offsetHeight`, which is what WebDriver's element rect, and so
 * `getSize()`, gives in Obsidian's chromedriver.
 */
export async function settledSurface(): Promise<{
  width: number;
  height: number;
}> {
  await surface().waitForDisplayed();
  const timeout = browser.options.waitforTimeout ?? 20_000;
  const settled = await browser.execute(async (wait) => {
    // The element surface() finds, in the window the test is in.
    const read = () => {
      const canvas = document.querySelector(".inkline-editor .inkline-surface");
      // Obsidian's check, since a popout's elements can come from either
      // window.
      if (canvas?.instanceOf(HTMLElement) !== true) return null;
      return { width: canvas.offsetWidth, height: canvas.offsetHeight };
    };
    const until = performance.now() + wait;
    let size = read();
    while (size !== null) {
      const previous = size;
      await new Promise((resolve) => window.setTimeout(resolve, 50));
      size = read();
      if (size?.width === previous.width && size.height === previous.height) {
        return size;
      }
      if (performance.now() > until) return "unsettled";
    }
    return "missing";
  }, timeout);
  if (settled === "missing") throw new Error("the surface went missing");
  if (settled === "unsettled") {
    throw new Error(`the surface did not settle in ${String(timeout)} ms`);
  }
  return settled;
}

/**
 * The guides the surface shows, in the active window, against the font lines
 * that an independent `measureText` of the preview line's font, in that
 * window, predicts: how many it predicts,
 * how many of their pixel rows are drawn across at least 30% of the width,
 * as dashes are, and how many pixels the surface draws at all.
 */
export async function guideRows(): Promise<{
  lines: number;
  shown: number;
  drawn: number;
  rows: number[];
}> {
  return browser.execute(() => {
    const doc = activeDocument;
    const view = doc.defaultView;
    if (view === null) throw new Error("no window");
    const canvas = doc.querySelector(".inkline-editor .inkline-surface");
    const line = doc.querySelector(".inkline-editor .inkline-preview");
    // Obsidian's check, since a popout's elements can come from either
    // window.
    if (
      canvas?.instanceOf(HTMLCanvasElement) !== true ||
      line?.instanceOf(HTMLElement) !== true
    ) {
      throw new Error("no surface");
    }
    const font = view.getComputedStyle(line);
    const context = new view.OffscreenCanvas(1, 1).getContext("2d");
    if (context === null) throw new Error("no context");
    context.font = `${font.fontStyle} ${font.fontWeight} 128px ${font.fontFamily}`;
    const capital = context.measureText("H");
    const lowercase = context.measureText("x");
    // The line box, 192 document pixels tall, fills the surface's height.
    const factor =
      (Number.parseFloat(
        canvas.style.getPropertyValue("--inkline-surface-height"),
      ) /
        192) *
      view.devicePixelRatio;
    const rows = [
      144 - capital.fontBoundingBoxAscent,
      144 - capital.actualBoundingBoxAscent,
      144 - lowercase.actualBoundingBoxAscent,
      144,
      144 + capital.fontBoundingBoxDescent,
    ]
      .filter((y) => y >= 0 && y <= 192)
      .map((y) => Math.round(y * factor));
    const pixels = canvas
      .getContext("2d")
      ?.getImageData(0, 0, canvas.width, canvas.height);
    if (pixels === undefined) throw new Error("no pixels");
    const across = (row: number): number => {
      let count = 0;
      for (let x = 0; x < canvas.width; x++) {
        if ((pixels.data[(row * canvas.width + x) * 4 + 3] ?? 0) > 0) count++;
      }
      return count;
    };
    let drawn = 0;
    for (let index = 3; index < pixels.data.length; index += 4) {
      if ((pixels.data[index] ?? 0) > 0) drawn++;
    }
    return {
      lines: rows.length,
      shown: rows.filter((row) => across(row) >= 0.3 * canvas.width).length,
      drawn,
      rows,
    };
  });
}

/**
 * The open editor's usual grid, zoomed or not, in document pixels: from its
 * preview line's font, measured in the active window, and from Inkline's
 * stored settings, as `fontGrid` makes it.
 */
export async function editorGrid(): Promise<{
  spacing: number;
  rows: number[];
}> {
  await loadModules();
  return browser.executeObsidian(async ({ app }) => {
    const { guides, settings, view } = window.inklineTest;
    const line = activeDocument.querySelector(
      ".inkline-editor .inkline-preview",
    );
    if (line?.instanceOf(HTMLElement) !== true) throw new Error("no preview");
    const font = activeWindow.getComputedStyle(line);
    const metrics = view.measureFont(
      {
        style: font.fontStyle,
        weight: font.fontWeight,
        family: font.fontFamily,
      },
      activeDocument,
    );
    const path = `${app.vault.configDir}/plugins/inkline/data.json`;
    const stored: unknown = (await app.vault.adapter.exists(path))
      ? JSON.parse(await app.vault.adapter.read(path))
      : undefined;
    const chosen = settings.readSettings(stored);
    const shown = settings.shownGuides(chosen);
    const { spacing, rows } = guides.fontGrid(
      guides.fontGuides(metrics).filter((guide) => shown.has(guide.name)),
      metrics.xHeight * 128,
      chosen.gridCells,
    );
    return { spacing, rows: [...rows] };
  });
}

/** Whether the editor is open. */
export async function editorOpen(): Promise<boolean> {
  return browser.$(".inkline-editor").isExisting();
}

/** The symbol files in the vault, by path. */
export async function symbolFiles(): Promise<string[]> {
  return browser.executeObsidian(({ app }) =>
    app.vault
      .getFiles()
      .map((file) => file.path)
      .filter((path) => path.endsWith(".ink.png"))
      .sort(),
  );
}

/**
 * Writes a symbol file at `path`, with its folders, holding one stroke 16
 * pixels wide for each of `xs`, in the format the editor saves. Needs
 * `loadModules`, from browser.ts.
 */
export async function createSymbol(
  path: string,
  xs: readonly number[] = [400],
): Promise<void> {
  await browser.executeObsidian(
    async ({ app }, filePath, starts) => {
      const { bytes } = await window.inklineTest.canvas.saveInk(
        {
          strokes: starts.map((x) => ({
            tool: "pen" as const,
            size: 256,
            points: [x, 800, x + 400, 2000],
          })),
        },
        undefined,
        [],
      );
      const folder = filePath.slice(0, Math.max(0, filePath.lastIndexOf("/")));
      if (folder !== "" && app.vault.getFolderByPath(folder) === null) {
        await app.vault.createFolder(folder);
      }
      await app.vault.createBinary(filePath, bytes.slice().buffer);
    },
    path,
    xs,
  );
}

/** The record a symbol file holds, as JSON, or why it has none. */
export async function recordOf(path: string): Promise<string> {
  return browser.executeObsidian(async ({ app }, filePath) => {
    const file = app.vault.getFileByPath(filePath);
    if (file === null) throw new Error(`no ${filePath}`);
    const { inkFile, record } = window.inklineTest;
    const source = await inkFile.readInkFile(
      new Uint8Array(await app.vault.readBinary(file)),
    );
    return source.kind === "record"
      ? record.serializeRecord(source.record)
      : JSON.stringify(source);
  }, path);
}

/**
 * The alpha of the symbol saved at `path` at each point, in its pixels, and
 * how many of its pixels differ by more than one level from a redraw of its
 * record. It needs {@link loadModules}.
 */
export async function savedAlpha(
  points: readonly { x: number; y: number }[],
  path = "001.ink.png",
): Promise<{ alpha: number[]; redrawn: number }> {
  return browser.executeObsidian(
    async ({ app }, points, filePath) => {
      const file = app.vault.getFileByPath(filePath);
      if (file === null) throw new Error(`no ${filePath}`);
      const bytes = new Uint8Array(await app.vault.readBinary(file));
      const { canvas, render } = window.inklineTest;
      const opened = await canvas.openInk(bytes);
      if (opened.kind !== "editable") throw new Error("not editable");
      const bitmap = await canvas.decodePng(bytes);
      const saved = canvas.readPixels(bitmap);
      bitmap.close();
      const { width, height } = saved;
      const surface = new OffscreenCanvas(width, height);
      const context = surface.getContext("2d");
      if (context === null) throw new Error("no context");
      render.drawInk(context, opened.document.strokes, undefined);
      const again = context.getImageData(0, 0, width, height).data;
      let redrawn = 0;
      for (let at = 3; at < again.length; at += 4) {
        if (Math.abs((again[at] ?? 0) - (saved.data[at] ?? 0)) > 1) redrawn++;
      }
      return {
        alpha: points.map(
          ({ x, y }) =>
            saved.data[(Math.floor(y) * width + Math.floor(x)) * 4 + 3] ?? 0,
        ),
        redrawn,
      };
    },
    points,
    path,
  );
}

/** A button in the topmost modal, such as the close question's. */
export async function topButton(
  text: string,
): Promise<WebdriverIO.Element | undefined> {
  const containers = await browser.$$(".modal-container").getElements();
  const top = containers.at(-1);
  if (top === undefined) return undefined;
  const button = await top.$(`button=${text}`).getElement();
  return (await button.isExisting()) ? button : undefined;
}

/** The text of the topmost modal, such as a question's. */
export async function topText(): Promise<string> {
  return browser.execute(
    () =>
      [...document.querySelectorAll(".modal-container")].at(-1)?.textContent ??
      "",
  );
}

/** Clicks a button in the topmost modal, waiting for it to appear. */
export async function clickTop(text: string): Promise<void> {
  await waitForTop(text);
  await (await topButton(text))?.click();
}

/** The answers to Obsidian's question about updating links after a rename. */
const linkAnswers: readonly string[] = [
  "Always update",
  "Just once",
  "Do not update",
];

/**
 * Waits for a button to appear in the topmost modal. If it is one of the
 * answers to Obsidian's question about links and does not come, the error
 * also says what Obsidian knew at each rename since the test began, as
 * {@link recordRenames} kept it, so that a rename that ends without the
 * question says why (#386).
 */
export async function waitForTop(text: string): Promise<void> {
  try {
    await browser.waitUntil(async () => (await topButton(text)) !== undefined, {
      timeoutMsg: `no "${text}" button`,
    });
  } catch (error) {
    if (!linkAnswers.includes(text)) throw error;
    const renames = await browser.execute(() =>
      JSON.stringify(Reflect.get(window, "inklineRenameRecord") ?? null),
    );
    throw new Error(`no "${text}" button; the renames: ${renames}`, {
      cause: error,
    });
  }
}

/**
 * Keeps a record in the renderer, until the next {@link undoStubs}, of what
 * Obsidian knew at each rename, for {@link waitForTop} to report. Obsidian
 * asks about links only if its index, once clean, knows of some to the file,
 * and only while its setting says to ask. So as each rename starts, the record
 * holds whether the index is clean, how many files it is still reading, the
 * notes that its resolved links say link to the file, and, for each open note,
 * whether its cache knows the link; and, once Obsidian has collected the links
 * to update, how many lead to the file, from which notes, whether the setting
 * says to ask, and how long the update took, question and all. The index and
 * the link update are Obsidian's own, so what is not of the type expected is
 * left out. Each call goes straight on to Obsidian's, with nothing awaited.
 */
async function recordRenames(): Promise<void> {
  await browser.executeObsidian(({ app, obsidian }) => {
    const { fileManager: manager, metadataCache: cache, vault } = app;
    const record: Record<string, unknown>[] = [];
    const started = performance.now();
    const now = (): number => Math.round(performance.now() - started);
    /** The file the latest rename moves, which its link update is about. */
    let renaming: unknown;
    const index = (): Record<string, unknown> => {
      const clean: unknown = Reflect.get(cache, "isCacheClean");
      const reading: unknown = Reflect.get(cache, "inProgressTaskCount");
      return {
        clean:
          typeof clean === "function"
            ? (Reflect.apply(clean, cache, []) as unknown)
            : undefined,
        reading: typeof reading === "number" ? reading : undefined,
      };
    };
    const asks = (): unknown => {
      const config: unknown = Reflect.get(vault, "getConfig");
      return typeof config === "function"
        ? Reflect.apply(config, vault, ["alwaysUpdateLinks"]) !== true
        : undefined;
    };
    const linkedFrom = (file: TFile): Record<string, string> => {
      const notes: Record<string, string> = {};
      for (const { view } of app.workspace.getLeavesOfType("markdown")) {
        if (!(view instanceof obsidian.MarkdownView) || view.file === null) {
          continue;
        }
        const from = view.file.path;
        const known = cache.getFileCache(view.file);
        const links = [...(known?.links ?? []), ...(known?.embeds ?? [])];
        notes[from] =
          known === null
            ? "no cache"
            : links.some(
                  ({ link }) =>
                    cache.getFirstLinkpathDest(
                      obsidian.getLinkpath(link),
                      from,
                    ) === file,
                )
              ? "links"
              : "no link";
      }
      return notes;
    };
    const wrap = (
      name: "renameFile" | "updateAllLinks",
      note: (args: unknown[]) => Record<string, unknown>,
    ): (() => void) => {
      const original: unknown = Reflect.get(manager, name);
      if (typeof original !== "function") return () => undefined;
      const ownBefore = Object.hasOwn(manager, name);
      const recording = function (this: unknown, ...args: unknown[]): unknown {
        const entry = { at: now(), step: name, ...note(args) };
        record.push(entry);
        const result: unknown = Reflect.apply(original, this, args);
        if (result instanceof Promise) {
          const ended = (): void => {
            Reflect.set(entry, "took", now() - entry.at);
          };
          void result.then(ended, ended);
        }
        return result;
      };
      Reflect.set(manager, name, recording);
      return () => {
        if (Reflect.get(manager, name) !== recording) return;
        if (ownBefore) Reflect.set(manager, name, original);
        else Reflect.deleteProperty(manager, name);
      };
    };
    const undo = [
      wrap("renameFile", ([file, to]) => {
        renaming = file;
        if (!(file instanceof obsidian.TFile)) return { to };
        return {
          from: file.path,
          to,
          ...index(),
          resolved: Object.entries(cache.resolvedLinks)
            .filter(([, targets]) => (targets[file.path] ?? 0) > 0)
            .map(([from]) => from),
          open: linkedFrom(file),
        };
      }),
      wrap("updateAllLinks", ([links]) => {
        const found = Array.isArray(links) ? (links as unknown[]) : [];
        const sources = found.flatMap((link) => {
          if (typeof link !== "object" || link === null) return [];
          const source: unknown = Reflect.get(link, "sourceFile");
          return Reflect.get(link, "resolvedFile") === renaming &&
            source instanceof obsidian.TFile
            ? [source.path]
            : [];
        });
        return {
          links: found.length,
          toFile: sources,
          asks: asks(),
          ...index(),
        };
      }),
    ];
    Reflect.set(window, "inklineRenameRecord", record);
    Reflect.set(window, "inklineAtEnd-rename-record", () => {
      for (const step of undo) step();
      Reflect.deleteProperty(window, "inklineRenameRecord");
    });
  });
}

/**
 * Adds `text` at the start or end of the note at `path`, through its editor in
 * `pane`, in the workspace's order, and leaves it unsaved. Waits for every
 * editor of the note to have it, as Obsidian passes it on a moment later.
 */
export async function addUnsaved(
  path: string,
  text: string,
  place: "start" | "end",
  pane = 0,
): Promise<void> {
  const wanted = await browser.executeObsidian(
    ({ app, obsidian }, file, added, end, index) => {
      const editors = [];
      for (const { view } of app.workspace.getLeavesOfType("markdown")) {
        if (view instanceof obsidian.MarkdownView && view.file?.path === file) {
          editors.push(view.editor);
        }
      }
      const editor = editors[index];
      if (editor === undefined)
        throw new Error(`no pane ${String(index)} of ${file}`);
      const at = end ? editor.getValue().length : 0;
      editor.replaceRange(added, editor.offsetToPos(at));
      return editor.getValue();
    },
    path,
    text,
    place === "end",
    pane,
  );
  await waitForPanes(path, wanted);
}

/** Waits for every editor of the note at `path` to read `text`. */
export async function waitForPanes(path: string, text: string): Promise<void> {
  let read: string[] = [];
  try {
    await browser.waitUntil(async () => {
      read = await browser.executeObsidian(({ app, obsidian }, file) => {
        const shown: string[] = [];
        for (const { view } of app.workspace.getLeavesOfType("markdown")) {
          if (
            view instanceof obsidian.MarkdownView &&
            view.file?.path === file
          ) {
            shown.push(view.editor.getValue());
          }
        }
        return shown;
      }, path);
      return read.length > 0 && read.every((shown) => shown === text);
    });
  } catch (error) {
    throw new Error(
      `waited for ${JSON.stringify(text)}, but ${path} read ${JSON.stringify(read)}`,
      { cause: error },
    );
  }
}

/**
 * Writes a picture as a symbol: a `side` square of noise, which PNG cannot
 * compress, in every `spacing`th pixel.
 */
export async function writeNoise(
  file: string,
  side: number,
  spacing = 1,
): Promise<void> {
  await browser.executeObsidian(
    async ({ app }, filePath, size, every) => {
      const { canvas } = window.inklineTest;
      const data = new Uint8ClampedArray(size * size * 4);
      let seed = 7;
      for (let index = 0; index < size * size; index++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        if (index % every === 0) data[index * 4 + 3] = seed >>> 24;
      }
      const bytes = await canvas.encodePixels({
        width: size,
        height: size,
        data,
      });
      await app.vault.createBinary(filePath, bytes.slice().buffer);
    },
    file,
    side,
    spacing,
  );
}

/**
 * The most, in ms, that the editor may take to open on one of the largest
 * symbols, as {@link writeNoise} makes them, in place of the suite's usual
 * 20 s. In Docker on Windows 11, Obsidian 1.13.4 opened a new 2470-pixel
 * picture of noise in 10 to 17 s, and at times in over 20 s, beside other
 * jobs (#353); with both default versions in one run, 1.13.4 and 1.15.1 each
 * took over 20 s for a 2300-pixel one (#350).
 */
export const largeOpenLimit = 120_000;

/**
 * Opens the editor on a symbol file, and reports what that took: until it was
 * there, and until it had painted, and what the main thread went through
 * meanwhile. A long task still running would not be reported yet.
 */
export async function timedEditorOpen(file: string) {
  return browser.executeObsidian(async ({ app, plugins }, wanted) => {
    const { mainThread } = window.inklineTest;
    const found = app.vault.getFileByPath(wanted);
    if (found === null) throw new Error(`no ${wanted}`);
    const thread = mainThread.watchMainThread();
    const start = performance.now();
    void plugins.inkline.editSymbol(found, "modal");
    while (document.querySelector(".inkline-editor") === null) {
      await new Promise((resolve) => window.setTimeout(resolve, 2));
    }
    const shownMs = performance.now() - start;
    await new Promise((resolve) => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(resolve);
      });
    });
    const totalMs = performance.now() - start;
    return { shownMs, totalMs, thread: thread() };
  }, file);
}

/**
 * Saves the open editor by its button, which closes it, and reports what that
 * took: from pressing it to the editor closing, and each read and write of the
 * vault meanwhile, which is the part that a stalled save would wait on.
 */
export async function timedEditorSave() {
  return browser.executeObsidian(async ({ app }) => {
    const { mainThread } = window.inklineTest;
    const button = document.querySelector<HTMLElement>(
      '[data-inkline-button="save"]',
    );
    if (button === null) throw new Error("no save button");
    const thread = mainThread.watchMainThread();
    const vault = mainThread.watchVault(app.vault);
    const bases = mainThread.watchDraftBases(app);
    const start = performance.now();
    button.click();
    while (document.querySelector(".inkline-editor") !== null) {
      await new Promise((resolve) => window.setTimeout(resolve, 2));
    }
    const totalMs = performance.now() - start;
    return { totalMs, thread: thread(), vault: vault(), bases: bases() };
  });
}

/** How many modals are open, and whether the topmost has a Discard button. */
interface ModalState {
  readonly count: number;
  readonly discard: boolean;
}

/** The longest {@link startOver} waits after acting on a modal. */
const modalPause = 300;

/**
 * Waits after {@link startOver} acted on the modals as they were `before`,
 * in the window the test is in, and gives them as they then are: `longest`
 * ms, or less once what it acts on next is there, a modal fewer, or a
 * Discard button on top that was not, once that modal's opening animations
 * have finished. Any other change, such as a modal more without one, waits
 * the whole time, as a modal that is still being built might. With no
 * `before`, it only reads them.
 */
async function waitForModalChange(
  before?: ModalState,
  longest = 0,
): Promise<ModalState> {
  return browser.execute(
    async (was, wait) => {
      const until = performance.now() + wait;
      const left = () => until - performance.now();
      const pause = (ms: number) =>
        new Promise((resolve) => window.setTimeout(resolve, ms));
      for (;;) {
        const containers = document.querySelectorAll(".modal-container");
        const top = Array.from(containers).at(-1);
        const now = {
          count: containers.length,
          discard:
            top !== undefined &&
            Array.from(top.querySelectorAll("button")).some(
              (button) => button.textContent.trim() === "Discard",
            ),
        };
        if (was === null || left() <= 0 || now.count < was.count) return now;
        if (top !== undefined && now.discard && !was.discard) {
          const opening = top
            .getAnimations({ subtree: true })
            .filter(
              (animation) =>
                animation.playState !== "finished" &&
                animation.effect?.getComputedTiming().endTime !== Infinity,
            );
          if (opening.length === 0) return now;
          await Promise.race([
            Promise.allSettled(opening.map((animation) => animation.finished)),
            pause(left()),
          ]);
          // Read again: the animations can end with the modal changed.
          continue;
        }
        await pause(Math.min(10, left()));
      }
    },
    before ?? null,
    longest,
  );
}

/**
 * Closes every modal, discarding unsaved drawings, and every note, then
 * restores the vault and clears drafts, and gives the plugin back the users'
 * wait before a save or a rename is said to wait, which a test can shorten
 * with `setStalledAfter()` in support/stalls.ts, so that each test starts
 * from the same state. It first takes away what a test held or replaced,
 * with {@link undoStubs}, which it gives `options`, and resets nothing if
 * that fails. Last, it starts the test's record of renames, which
 * {@link waitForTop} reports from.
 */
export async function startOver(
  options: Parameters<typeof undoStubs>[0] = {},
): Promise<void> {
  await undoStubs(options);
  let modals: ModalState | undefined;
  await browser.waitUntil(
    async () => {
      const before = modals ?? (await waitForModalChange());
      modals = undefined;
      if (before.count === 0) return true;
      const discard = await topButton("Discard");
      if (discard !== undefined) await discard.click();
      else await browser.keys(["Escape"]);
      modals = await waitForModalChange(before, modalPause);
      return false;
    },
    { interval: 1, timeoutMsg: "modals stayed open" },
  );
  await browser.executeObsidian(async ({ app, obsidian, plugins }, usual) => {
    // Only a loaded plugin has a wait; the next load starts from the users'.
    if ("inkline" in plugins) plugins.inkline.stalledAfter = usual;
    // A note's tab saves what it holds when it closes, without waiting, so
    // that save could land after the vault is reset below. So every note is
    // saved first, and the reset waits for each save under way and the one
    // it queues: save() returns at once while another runs. Obsidian keeps
    // that state in the view's private `saving` and `saveAgain`.
    const views: object[] = [];
    for (const leaf of app.workspace.getLeavesOfType("markdown")) {
      if (leaf.view instanceof obsidian.MarkdownView) views.push(leaf.view);
    }
    const settled = async (): Promise<void> => {
      const busy = () =>
        views.some(
          (view) =>
            Reflect.get(view, "saving") === true ||
            Reflect.get(view, "saveAgain") === true,
        );
      const until = Date.now() + 15_000;
      while (busy()) {
        if (Date.now() > until) throw new Error("a note is still saving");
        await new Promise((resolve) => window.setTimeout(resolve, 20));
      }
    };
    for (const leaf of app.workspace.getLeavesOfType("markdown")) {
      if (leaf.view instanceof obsidian.MarkdownView) await leaf.view.save();
    }
    await settled();
    // Detaching while iterating would skip leaves, so collect them first:
    // the main window's, and every one in a popout window. Iterating stops at
    // a callback that returns a truthy value, so this one returns nothing.
    const leaves: { detach(): void }[] = [];
    app.workspace.iterateRootLeaves((leaf) => {
      leaves.push(leaf);
    });
    for (const type of ["markdown", "inkline-ink-editor"]) {
      for (const leaf of app.workspace.getLeavesOfType(type)) {
        if (leaf.view.containerEl.doc !== document) leaves.push(leaf);
      }
    }
    for (const leaf of leaves) leaf.detach();
    // Closing saves too.
    await settled();
    for (let index = window.localStorage.length - 1; index >= 0; index--) {
      const key = window.localStorage.key(index);
      if (key?.includes("inkline-draft") === true) {
        window.localStorage.removeItem(key);
      }
    }
  }, stalledAfter);
  await freeStorage();
  await obsidianPage.resetVault();
  // A notice outlives the test that raised it, as Obsidian's "Updated 1 link
  // in 1 file." after a rename does, and stands over the top right of the
  // window for seconds, over the library's buttons. WebdriverIO 9 sent a
  // click it intercepted again, up to three times; WebdriverIO 10 does not.
  // So each test starts with no notice of the one before.
  await browser.execute(() => {
    for (const notice of document.querySelectorAll(".notice")) {
      notice.remove();
    }
  });
  await recordRenames();
}

/**
 * Keeps hold of the open editor's status line while a save that it says is
 * under way runs, for {@link waitForSaveEnd}, which reads it even once the
 * editor has closed, as disabling Inkline closes it. Fails unless the status
 * says "Saving…".
 */
export async function followSave(): Promise<void> {
  const said = await browser.execute(() => {
    const status = document.querySelector(".inkline-editor .inkline-status");
    if (status === null) throw new Error("no status line");
    Reflect.set(window, "inklineFollowedStatus", status);
    return status.textContent;
  });
  if (said !== "Saving…") {
    throw new Error(`followed a save, but the status said "${said}"`);
  }
}

/**
 * Waits for the save that {@link followSave} followed to end. A save says on
 * its editor's status line how it ended, whether the editor is open or not,
 * and does everything else it does as it ends in that same turn, such as
 * keeping the draft of an editor closed while it ran. With `or`, it waits
 * until either the save has ended or `or.until` holds, as `or.what` says.
 */
export async function waitForSaveEnd(or?: {
  what: string;
  until: () => Promise<boolean>;
}): Promise<void> {
  let said = "";
  try {
    await browser.waitUntil(async () => {
      said = await browser.execute(() => {
        const status: unknown = Reflect.get(window, "inklineFollowedStatus");
        return status instanceof Element ? status.textContent : "no status";
      });
      return (
        said.startsWith("Saved") ||
        said.startsWith("Not saved") ||
        (or !== undefined && (await or.until()))
      );
    });
  } catch (error) {
    const alternative = or === undefined ? "" : `, or ${or.what},`;
    throw new Error(
      `waited for a save to end${alternative} but its status said "${said}"`,
      { cause: error },
    );
  }
}

/** The drafts kept in the vault's local storage, newest first. */
export async function storedDrafts(): Promise<
  {
    id: string;
    target: unknown;
    strokes: { tool: string; points: readonly number[]; kind?: string }[];
    base: string;
    baseX?: number;
    name?: string;
  }[]
> {
  return browser.executeObsidian(({ app }) => {
    const { drafts } = window.inklineTest;
    return new drafts.DraftStore(app).list().map((draft) => ({
      id: draft.id,
      target: draft.target,
      strokes: draft.strokes.map((stroke) => ({
        tool: stroke.tool,
        points: stroke.points,
        ...(stroke.kind === undefined ? {} : { kind: stroke.kind }),
      })),
      base: draft.base.kind,
      ...(draft.base.kind === "kept" ? { baseX: draft.base.layer.x } : {}),
      ...(draft.name === undefined ? {} : { name: draft.name }),
    }));
  });
}
