// Steps for driving the editor in end-to-end tests.

import { browser } from "@wdio/globals";
import { Key, type ChainablePromiseElement } from "webdriverio";
import { symbolFiles } from "./vault-files.ts";
import { framesDrawn } from "./waits.ts";

/** The editor's drawing surface. */
export function surface(): ChainablePromiseElement {
  return browser.$(".inkline-editor .inkline-surface");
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
 * `ellipse`, `rectangle`, `polygon`, `path`, or `trace`.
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

/** Whether the editor is open. */
export async function editorOpen(): Promise<boolean> {
  return browser.$(".inkline-editor").isExisting();
}

/**
 * The most, in ms, that the editor may take to open on one of the largest
 * symbols, as `writeNoise()` in support/vault-files.ts makes them, in place
 * of the suite's usual 20 s. In Docker on Windows 11, Obsidian 1.13.4 opened a
 * new 2470-pixel picture of noise in 10 to 17 s, and at times in over 20 s,
 * beside other jobs (#353); with both default versions in one run, 1.13.4 and
 * 1.15.1 each took over 20 s for a 2300-pixel one (#350).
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
