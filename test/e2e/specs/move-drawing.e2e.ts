import { browser, expect } from "@wdio/globals";
import { Key } from "webdriverio";
import { visibleWidth } from "../../../src/editor/view.ts";
import { unitsPerPixel } from "../../../src/format/record.ts";
import { toUnits } from "../../../src/ink/document.ts";
import { loadModules } from "../support/browser.ts";
import {
  chooseTool,
  clickEach,
  createSymbol,
  draw,
  drawAndHold,
  drawShifted,
  editorGrid,
  hold,
  letGo,
  openAtMarker,
  recordOf,
  settledSurface,
  startOver,
  storedDrafts,
  surface,
  waitForEditor,
  waitForStatus,
} from "../support/editor.ts";
import {
  editFile,
  pressed,
  turnOnGrid,
  waitClosed,
} from "../support/editing.ts";
import { settledDots } from "../support/grid.ts";
import { openFullEditor } from "../support/room.ts";
import { saveScreenshot } from "../support/screenshots.ts";

async function openEditor(): Promise<void> {
  await openAtMarker("Editor.md", "HERE");
  await browser.executeObsidianCommand("inkline:insert-symbol");
  await waitForEditor();
  await settledSurface();
}

/** The y of the first point of the draft's first stroke, once it has one. */
async function firstY(): Promise<number> {
  await browser.waitUntil(
    async () => ((await storedDrafts())[0]?.strokes.length ?? 0) > 0,
  );
  const [draft] = await storedDrafts();
  return draft?.strokes[0]?.points[1] ?? Number.NaN;
}

/** Waits for the first stroke's first point to be at `y`. */
async function waitForY(y: number): Promise<void> {
  await browser.waitUntil(async () => (await firstY()) === y, {
    timeoutMsg: `the drawing did not reach ${String(y)}`,
  });
}

/**
 * Presses `keys` to turn the switch `id`, such as Grid or Snap, to `on`, and
 * waits until its button shows it.
 */
async function toggleTo(
  id: string,
  keys: string | string[],
  on: boolean,
): Promise<void> {
  await browser.keys(keys);
  await browser.waitUntil(async () => (await pressed(id)) === String(on), {
    timeoutMsg: `${id} is not ${on ? "on" : "off"}`,
  });
}

const stroke: readonly [number, number][] = [
  [0.4, 0.4],
  [0.6, 0.6],
];

describe("Moving the drawing", function () {
  before(async function () {
    await loadModules();
  });
  beforeEach(async function () {
    await startOver();
  });
  it("moves it a pixel with the arrow keys, with Shift as without, and undoes them together", async function () {
    await openEditor();
    await draw(stroke);
    const start = await firstY();
    await browser.keys(["ArrowUp"]);
    await browser.keys(["ArrowUp"]);
    await browser.keys(["ArrowUp"]);
    await waitForY(start - 3 * unitsPerPixel);
    await browser.keys(["ArrowDown"]);
    await waitForY(start - 2 * unitsPerPixel);
    await browser.keys(["Shift", "ArrowDown"]);
    await waitForY(start - unitsPerPixel);
    await browser.keys(["Control", "z"]);
    await waitForY(start);
    // The keys move it in Move too, where a press on the surface draws
    // nothing.
    await chooseTool("move");
    await browser.keys(["ArrowUp"]);
    await waitForY(start - unitsPerPixel);
  });

  it("moves it with Move's buttons, and keeps it there through a save", async function () {
    await openEditor();
    // Up and Down are in Move's settings row, and do nothing to no drawing.
    await chooseTool("move");
    const up = browser.$('[data-inkline-button="move-up"]');
    await up.waitForDisplayed();
    expect(await up.isEnabled()).toBe(false);
    await chooseTool("draw");
    expect(await up.isDisplayed()).toBe(false);
    await draw(stroke);
    const start = await firstY();
    await chooseTool("move");
    await browser.waitUntil(async () => await up.isEnabled());
    await up.click();
    await up.click();
    await waitForY(start - 2 * unitsPerPixel);
    await browser.$('[data-inkline-button="move-down"]').click();
    await waitForY(start - unitsPerPixel);
    await browser.keys(["Control", "Enter"]);
    await browser.waitUntil(async () =>
      (await recordOf("001.ink.png")).includes('"strokes"'),
    );
    const record = JSON.parse(await recordOf("001.ink.png")) as {
      strokes: { points: number[] }[];
    };
    expect(record.strokes[0]?.points[1]).toBe(start - unitsPerPixel);
  });

  it("steps a grid cell with Snap on and the grid shown, and a pixel otherwise", async function () {
    await openEditor();
    await draw(stroke);
    const start = await firstY();
    // The grid shown, with Snap off: a pixel.
    await turnOnGrid(false);
    await browser.keys(["ArrowDown"]);
    await waitForY(start + unitsPerPixel);
    // Snap on: a cell, with the keys, with Shift as without, and the buttons.
    await toggleTo("snap", "s", true);
    const cell = toUnits((await editorGrid()).spacing);
    expect(cell).toBeGreaterThan(unitsPerPixel);
    await browser.keys(["ArrowDown"]);
    await waitForY(start + unitsPerPixel + cell);
    await browser.keys(["Shift", "ArrowUp"]);
    await waitForY(start + unitsPerPixel);
    await chooseTool("move");
    await browser.$('[data-inkline-button="move-down"]').click();
    await waitForY(start + unitsPerPixel + cell);
    await saveScreenshot("move-step-snap", browser.$(".inkline-editor"));
    // The grid hidden pauses Snap: a pixel again.
    await toggleTo("grid", "g", false);
    await browser.$('[data-inkline-button="move-up"]').click();
    await waitForY(start + cell);
    await browser.keys(["Shift", "ArrowUp"]);
    await waitForY(start + cell - unitsPerPixel);
    // And shown again, Snap comes back.
    await toggleTo("grid", "g", true);
    await browser.keys(["ArrowUp"]);
    await waitForY(start - unitsPerPixel);
  });

  it("leaves the arrow keys to the name field", async function () {
    await openEditor();
    await draw(stroke);
    const start = await firstY();
    await browser.$(".inkline-name").click();
    await browser.keys(["ArrowUp"]);
    await browser.keys(["ArrowUp"]);
    // Back on the drawing, one more press shows where it is: had the field
    // not kept those two, this would be three pixels up.
    await browser.keys(["Enter"]);
    await browser.keys(["ArrowUp"]);
    await waitForY(start - unitsPerPixel);
  });
});

/** The first point of the draft's first stroke, once it has one, in units. */
async function firstPoint(): Promise<[number, number]> {
  await browser.waitUntil(
    async () => ((await storedDrafts())[0]?.strokes.length ?? 0) > 0,
  );
  const [draft] = await storedDrafts();
  const [x = Number.NaN, y = Number.NaN] = draft?.strokes[0]?.points ?? [];
  return [x, y];
}

/** Waits for the draft's first point to be at `point`, in units. */
async function waitForPoint(point: readonly [number, number]): Promise<void> {
  let last: [number, number] = [Number.NaN, Number.NaN];
  await browser.waitUntil(
    async () => {
      last = await firstPoint();
      return last[0] === point[0] && last[1] === point[1];
    },
    {
      timeoutMsg: `the drawing is at ${String(last)}, not ${String(point)}`,
    },
  );
}

/**
 * How far a drag with {@link draw} from `from` to `to`, fractions of the
 * surface as `draw` takes them, moves the pointer in a new symbol's drawing,
 * in drawing pixels: it shows visibleWidth pixels across its content box.
 */
async function dragDistance(
  from: readonly [number, number],
  to: readonly [number, number],
): Promise<[number, number]> {
  const { width, height } = await settledSurface();
  const content = await browser.execute(() => {
    const canvas = document.querySelector(".inkline-editor .inkline-surface");
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("no surface");
    const style = getComputedStyle(canvas);
    const side = (name: string): number =>
      Number.parseFloat(style.getPropertyValue(`border-${name}-width`)) +
      Number.parseFloat(style.getPropertyValue(`padding-${name}`));
    return canvas.getBoundingClientRect().width - side("left") - side("right");
  });
  const scale = content / visibleWidth;
  // As draw() places the pointer: whole CSS pixels from the centre.
  const along = (a: number, b: number, size: number): number =>
    (Math.round((b - 0.5) * size) - Math.round((a - 0.5) * size)) / scale;
  return [along(from[0], to[0], width), along(from[1], to[1], height)];
}

/** Expects `moved` units to be `pixels` drawing pixels, to within one. */
function expectAbout(moved: number, pixels: number): void {
  expect(Number.isInteger(moved / unitsPerPixel)).toBe(true);
  expect(Math.abs(moved / unitsPerPixel - pixels)).toBeLessThanOrEqual(1);
}

/** The SHA-256 of a vault file's bytes, in hexadecimal. */
async function fileHash(path: string): Promise<string> {
  return browser.executeObsidian(async ({ app }, filePath) => {
    const file = app.vault.getFileByPath(filePath);
    if (file === null) throw new Error(`no ${filePath}`);
    const digest = await crypto.subtle.digest(
      "SHA-256",
      await app.vault.readBinary(file),
    );
    return [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  }, path);
}

/** What a test reads of a saved record. */
interface Saved {
  strokes: { points: number[] }[];
}

/** How a drag held through the end of a save ends. */
type DragEnd = "escape" | "pointercancel" | "return";

/** What {@link dragThroughSave} read in the page. */
interface DragThroughSave {
  /** The first stroke's first y in the draft the end of the save kept. */
  draftY: number | null;
  /** How many drafts there were a while after Esc, the pointer still down. */
  draftsAfterEscape: number | null;
  /** Whether the pointer was let go before that count. */
  releasedBeforeCount: boolean;
}

/**
 * Drags the drawing from `from` to `to`, fractions of the surface, while a
 * save held at its write ({@link hold}) goes on, and ends the drag as `end`
 * says, all in one WebDriver command, as a press held over two loses its
 * capture. In the page, the first move of the drag lets the save go on;
 * once the status line says "Saved", the draft is read, as the end of the
 * save kept it, and for `pointercancel` the drag's pointer is cancelled. Esc
 * comes, or the pointer goes back to `from`, three seconds into the drag.
 * After Esc, the drafts are counted while the pointer is still down, so the
 * count shows what Esc did without the release. The pointer is let go after
 * that. `draftY` is null if the save did not end during the drag.
 */
async function dragThroughSave(
  from: readonly [number, number],
  to: readonly [number, number],
  end: DragEnd,
): Promise<DragThroughSave> {
  await browser.executeObsidian(({ app }, cancel) => {
    const canvas = document.querySelector(".inkline-editor .inkline-surface");
    const status = document.querySelector(".inkline-editor .inkline-status");
    if (!(canvas instanceof HTMLCanvasElement) || status === null) {
      throw new Error("no editor");
    }
    const log: {
      pointerId?: number;
      draftY: number | null;
      released: boolean;
      draftsAfterEscape: number | null;
      releasedBeforeCount: boolean;
    } = {
      draftY: null,
      released: false,
      draftsAfterEscape: null,
      releasedBeforeCount: false,
    };
    Reflect.set(window, "inklineDragThroughSave", log);
    canvas.addEventListener("pointermove", (event) => {
      if ((event.buttons & 1) === 0 || log.pointerId !== undefined) return;
      log.pointerId = event.pointerId;
      window.setTimeout(() => {
        const gate: unknown = Reflect.get(window, "inklineHoldGate");
        const settle: unknown =
          typeof gate === "object" && gate !== null
            ? Reflect.get(gate, "settle")
            : undefined;
        if (typeof settle === "function") Reflect.apply(settle, undefined, []);
      }, 50);
    });
    canvas.addEventListener("pointerup", () => {
      log.released = true;
    });
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape") return;
        // After Esc's own handling, and well before the release.
        window.setTimeout(() => {
          log.releasedBeforeCount = log.released;
          log.draftsAfterEscape = new window.inklineTest.drafts.DraftStore(
            app,
          ).list().length;
        }, 300);
      },
      { capture: true, once: true },
    );
    const watch = new MutationObserver(() => {
      if (status.textContent !== "Saved" || log.released) return;
      watch.disconnect();
      // After whatever the end of the save does in the same task.
      window.setTimeout(() => {
        const [draft] = new window.inklineTest.drafts.DraftStore(app).list();
        log.draftY = draft?.strokes[0]?.points[1] ?? null;
        const { pointerId } = log;
        if (cancel && pointerId !== undefined) {
          canvas.dispatchEvent(
            new PointerEvent("pointercancel", { pointerId, bubbles: true }),
          );
        }
      }, 300);
    });
    watch.observe(status, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }, end === "pointercancel");
  const { width, height } = await settledSurface();
  const canvas = await surface().getElement();
  const at = ([x, y]: readonly [number, number]) => ({
    origin: canvas,
    x: Math.round((x - 0.5) * width),
    y: Math.round((y - 0.5) * height),
  });
  const keys = browser.action("key");
  const pointer = browser.action("pointer", {
    parameters: { pointerType: "mouse" },
  });
  pointer
    .move(at(from))
    .down()
    .move({ ...at(to), duration: 20 })
    .pause(3000);
  keys.pause(10).pause(10).pause(10).pause(3000);
  if (end === "escape") {
    // Held a second after Esc, while the page counts the drafts.
    keys.down(Key.Escape).up(Key.Escape).pause(1000);
    pointer.pause(10).pause(10).pause(1000);
  } else if (end === "return") {
    pointer.move({ ...at(from), duration: 20 });
    keys.pause(10);
  }
  pointer.pause(300).up();
  keys.pause(300).pause(10);
  await browser.actions([keys, pointer]);
  // Puts back what the hold replaced; the save went on already.
  await letGo();
  return browser.execute(() => {
    const log: unknown = Reflect.get(window, "inklineDragThroughSave");
    const read = (key: string): unknown =>
      typeof log === "object" && log !== null ? Reflect.get(log, key) : null;
    const y = read("draftY");
    const count = read("draftsAfterEscape");
    return {
      draftY: typeof y === "number" ? y : null,
      draftsAfterEscape: typeof count === "number" ? count : null,
      releasedBeforeCount: read("releasedBeforeCount") === true,
    };
  });
}

/** Saves with Mod+S, keeping the editor open, and waits for it. */
async function saveInPlace(): Promise<void> {
  await browser.keys(["Control", "s"]);
  await waitForStatus("Saved");
}

describe("Dragging the drawing with Move", function () {
  before(async function () {
    await loadModules();
  });
  beforeEach(async function () {
    await startOver();
  });

  it("drags it both ways with the pointer, one Undo for each drag, apart from Up and Down", async function () {
    await openEditor();
    await draw(stroke);
    const [x, y] = await firstPoint();
    await chooseTool("move");
    expect(await surface().getAttribute("class")).toContain("is-moving");
    const editor = browser.$(".inkline-editor");
    await saveScreenshot("move-drag-before", editor);
    await draw([
      [0.3, 0.3],
      [0.4, 0.45],
      [0.55, 0.6],
    ]);
    const [dx, dy] = await dragDistance([0.3, 0.3], [0.55, 0.6]);
    const [x1, y1] = await firstPoint();
    expectAbout(x1 - x, dx);
    expectAbout(y1 - y, dy);
    await saveScreenshot("move-drag-after", editor);
    // Left and up, back past where it started.
    await draw([
      [0.7, 0.7],
      [0.4, 0.5],
    ]);
    const [backX, backY] = await dragDistance([0.7, 0.7], [0.4, 0.5]);
    const [x2, y2] = await firstPoint();
    expectAbout(x2 - x1, backX);
    expectAbout(y2 - y1, backY);
    // Up after a drag is a step of its own.
    await browser.keys(["ArrowUp"]);
    await waitForPoint([x2, y2 - unitsPerPixel]);
    await browser.keys(["Control", "z"]);
    await waitForPoint([x2, y2]);
    await browser.keys(["Control", "z"]);
    await waitForPoint([x1, y1]);
    await browser.keys(["Control", "z"]);
    await waitForPoint([x, y]);
    await browser.keys(["Control", "Shift", "z"]);
    await waitForPoint([x1, y1]);
    // A click moves nothing, and adds no step.
    await draw([[0.5, 0.5]]);
    await browser.keys(["Control", "z"]);
    await waitForPoint([x, y]);
  });

  it("moves it by whole grid cells with Snap on", async function () {
    await openEditor();
    await draw(stroke);
    const [x, y] = await firstPoint();
    await turnOnGrid();
    await chooseTool("move");
    await draw([
      [0.3, 0.3],
      [0.45, 0.5],
      [0.5, 0.7],
    ]);
    const { spacing } = await editorGrid();
    const [x1, y1] = await firstPoint();
    const across = (x1 - x) / toUnits(spacing);
    expect(Number.isInteger(across) && across > 0).toBe(true);
    const down = (y1 - y) / toUnits(spacing);
    expect(Number.isInteger(down) && down > 0).toBe(true);
  });

  it("leaves the grid's dots where they are as it goes by cells, in both views and through a save", async function () {
    await openEditor();
    await turnOnGrid();
    // The guides hidden, so that only the dots show where they are read.
    await browser.keys(["Shift", "g"]);
    await draw(stroke);
    const { spacing } = await editorGrid();
    // Cells that aren't whole pixels, which a move by whole pixels would
    // take the columns off.
    expect(Number.isInteger(spacing)).toBe(false);
    await chooseTool("move");
    const [x, y] = await firstPoint();
    const { columns } = await settledDots();
    expect(columns.length).toBeGreaterThan(10);
    // Across only, so that the ink keeps out of the bottom of the drawing
    // area, where the columns are read.
    await draw([
      [0.3, 0.3],
      [0.4, 0.3],
      [0.47, 0.3],
    ]);
    await browser.waitUntil(async () => (await firstPoint())[0] !== x);
    expect((await settledDots()).columns).toEqual(columns);
    const [x1, y1] = await firstPoint();
    const across = (x1 - x) / toUnits(spacing);
    expect(Number.isInteger(across) && across > 0).toBe(true);
    expect(y1).toBe(y);
    // A save moves the drawing by whole pixels, and the view with it.
    await saveInPlace();
    const saved = JSON.parse(await recordOf("001.ink.png")) as Saved;
    const x2 = saved.strokes[0]?.points[0] ?? Number.NaN;
    expect(Number.isInteger((x2 - x1) / unitsPerPixel)).toBe(true);
    expect((await settledDots()).columns).toEqual(columns);
    // In Zoom, by the finer grid's cells, back the other way.
    await browser.keys("z");
    await waitForStatus("Zoomed in");
    const zoomed = (await settledDots()).columns;
    await draw([
      [0.6, 0.3],
      [0.5, 0.3],
      [0.43, 0.3],
    ]);
    await browser.waitUntil(async () => (await firstPoint())[0] !== x2);
    expect((await settledDots()).columns).toEqual(zoomed);
    const [x3] = await firstPoint();
    const back = (x2 - x3) / toUnits(spacing / 2);
    expect(Number.isInteger(back) && back > 0).toBe(true);
    await saveScreenshot("move-grid-still", browser.$(".inkline-editor"));
  });

  it("leaves the grid's dots where they are as it moves freely, in both views and through a save, and lines them up with the drawing opened again", async function () {
    await openEditor();
    await turnOnGrid();
    // The guides hidden, so that only the dots show where they are read.
    await browser.keys(["Shift", "g"]);
    // Drawn with Snap, so that its ends lie on the grid.
    await draw(stroke);
    const { spacing } = await editorGrid();
    const cell = toUnits(spacing);
    /** Where `units` lies within a cell, in units. */
    const inCell = (units: number): number => ((units % cell) + cell) % cell;
    expect(Number.isInteger(spacing)).toBe(false);
    const [x, y] = await firstPoint();
    await toggleTo("snap", "s", false);
    await chooseTool("move");
    const { columns } = await settledDots();
    expect(columns.length).toBeGreaterThan(10);
    // Across only, so that the ink keeps out of the bottom of the drawing
    // area, where the columns are read.
    await draw([
      [0.3, 0.3],
      [0.4, 0.3],
      [0.47, 0.3],
    ]);
    await browser.waitUntil(async () => (await firstPoint())[0] !== x);
    expect((await settledDots()).columns).toEqual(columns);
    // By whole pixels, off the grid's columns.
    const [x1, y1] = await firstPoint();
    expect(Number.isInteger((x1 - x) / unitsPerPixel)).toBe(true);
    expect(inCell(x1 - x)).not.toBe(0);
    expect(y1).toBe(y);
    // A save moves the drawing by whole pixels, and the view and the
    // columns with it.
    await saveInPlace();
    const saved = JSON.parse(await recordOf("001.ink.png")) as Saved;
    const x2 = saved.strokes[0]?.points[0] ?? Number.NaN;
    expect(Number.isInteger((x2 - x1) / unitsPerPixel)).toBe(true);
    expect((await settledDots()).columns).toEqual(columns);
    // In Zoom too, back the other way.
    await browser.keys("z");
    await waitForStatus("Zoomed in");
    const zoomed = (await settledDots()).columns;
    await draw([
      [0.6, 0.3],
      [0.5, 0.3],
      [0.43, 0.3],
    ]);
    await browser.waitUntil(async () => (await firstPoint())[0] !== x2);
    expect((await settledDots()).columns).toEqual(zoomed);
    const [x3] = await firstPoint();
    expect(Number.isInteger((x2 - x3) / unitsPerPixel)).toBe(true);
    await saveScreenshot("move-grid-still-free", browser.$(".inkline-editor"));
    // Snap puts a tap on the columns where they stayed, which the save
    // moved as far as the drawing: off the stroke's ends, by the moves.
    await browser.keys("z");
    await waitForStatus("Zoomed out");
    await toggleTo("snap", "s", true);
    await chooseTool("draw");
    await clickEach([0.25, 0.3]);
    await browser.waitUntil(
      async () => (await storedDrafts())[0]?.strokes.length === 2,
    );
    const tapped = (await storedDrafts())[0]?.strokes[1]?.points[0] ?? 0;
    expect(inCell(tapped - (x + x2 - x1))).toBe(0);
    expect(inCell(tapped - x3)).not.toBe(0);
    // Opened again, the grid lines up with the stroke's two ends, which
    // outnumber the tap, so that Snap puts the next tap on their columns.
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    await editFile("001.ink.png");
    await settledSurface();
    await turnOnGrid();
    await clickEach([0.33, 0.3]);
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    const reopened = JSON.parse(await recordOf("001.ink.png")) as Saved;
    const [first, , added] = reopened.strokes.map(
      (saved) => saved.points[0] ?? Number.NaN,
    );
    expect(reopened.strokes).toHaveLength(3);
    expect(inCell((added ?? 0) - (first ?? 0))).toBe(0);
  });

  // Move's arrows and the arrow keys follow the drag's rule (#675): by whole
  // cells with Snap on, and by pixels with it off, over a grid that stays.
  for (const editor of ["quick", "full"] as const) {
    for (const zoomed of [false, true]) {
      it(`leaves the grid's dots where they are as the arrows and arrow keys step it, by cells and freely, ${zoomed ? "in Zoom, " : ""}in the ${editor} editor`, async function () {
        if (editor === "quick") {
          await openEditor();
        } else {
          await createSymbol("one.ink.png", [400]);
          await openFullEditor("one.ink.png");
          await waitForEditor();
          await settledSurface();
        }
        await turnOnGrid();
        // The guides hidden, so that only the dots show.
        await browser.keys(["Shift", "g"]);
        await draw(stroke);
        const { spacing } = await editorGrid();
        expect(Number.isInteger(spacing)).toBe(false);
        if (zoomed) {
          await browser.keys("z");
          await waitForStatus("Zoomed in");
        }
        await chooseTool("move");
        const start = await firstPoint();
        const { columns } = await settledDots();
        expect(columns.length).toBeGreaterThan(5);
        /** Steps the drawing, and checks where it goes and the dots stay. */
        const step = async (
          how: "button" | "key",
          way: "left" | "right",
          units: number,
        ): Promise<void> => {
          const [x, y] = await firstPoint();
          if (how === "button") {
            await browser.$(`[data-inkline-button="move-${way}"]`).click();
          } else {
            await browser.keys([way === "left" ? "ArrowLeft" : "ArrowRight"]);
          }
          await waitForPoint([x + (way === "left" ? -units : units), y]);
          expect((await settledDots()).columns).toEqual(columns);
        };
        const cell = toUnits(zoomed ? spacing / 2 : spacing);
        await step("button", "right", cell);
        await step("key", "right", cell);
        await step("key", "left", cell);
        await step("button", "left", cell);
        await step("button", "left", cell);
        await toggleTo("snap", "s", false);
        await step("button", "right", unitsPerPixel);
        await step("key", "right", unitsPerPixel);
        await step("key", "right", unitsPerPixel);
        await step("button", "left", unitsPerPixel);
        await step("key", "left", unitsPerPixel);
        await step("key", "left", unitsPerPixel);
        await step("key", "left", unitsPerPixel);
        // Moves in a row, by cells and pixels, are one step, whose undo
        // leaves the grid where it was too.
        await browser.keys(["Control", "z"]);
        await waitForPoint(start);
        expect((await settledDots()).columns).toEqual(columns);
      });
    }
  }

  it("moves it both ways with Shift held, by cells only with Snap on and the grid shown", async function () {
    await openEditor();
    await draw(stroke);
    const [x, y] = await firstPoint();
    await chooseTool("move");
    // Shift held throughout: as far as the pointer went, both ways.
    await drawShifted([
      { at: [0.3, 0.3], shift: true },
      { at: [0.45, 0.4], shift: true },
      { at: [0.55, 0.45], shift: true },
    ]);
    const [dx, dy] = await dragDistance([0.3, 0.3], [0.55, 0.45]);
    await browser.waitUntil(async () => (await firstPoint())[0] !== x);
    const [x1, y1] = await firstPoint();
    expectAbout(x1 - x, dx);
    expectAbout(y1 - y, dy);
    // The grid shown with Snap off: still as far as the pointer went.
    await turnOnGrid(false);
    await draw([
      [0.6, 0.6],
      [0.45, 0.5],
      [0.35, 0.4],
    ]);
    const [backX, backY] = await dragDistance([0.6, 0.6], [0.35, 0.4]);
    await browser.waitUntil(async () => (await firstPoint())[0] !== x1);
    const [x2, y2] = await firstPoint();
    expectAbout(x2 - x1, backX);
    expectAbout(y2 - y1, backY);
    // Snap on, with Shift pressed partway: whole cells, both ways.
    await toggleTo("snap", "s", true);
    const { spacing } = await editorGrid();
    await drawShifted([
      { at: [0.3, 0.2], shift: false },
      { at: [0.45, 0.5], shift: false },
      { at: [0.6, 0.8], shift: true },
    ]);
    await browser.waitUntil(async () => (await firstPoint())[1] !== y2);
    const [x3, y3] = await firstPoint();
    const across = (x3 - x2) / toUnits(spacing);
    expect(Number.isInteger(across) && across > 0).toBe(true);
    const down = (y3 - y2) / toUnits(spacing);
    expect(Number.isInteger(down) && down > 0).toBe(true);
    // The grid hidden pauses Snap: as far as the pointer went again.
    await toggleTo("grid", "g", false);
    await draw([
      [0.6, 0.7],
      [0.5, 0.5],
      [0.4, 0.35],
    ]);
    const [lastX, lastY] = await dragDistance([0.6, 0.7], [0.4, 0.35]);
    await browser.waitUntil(async () => (await firstPoint())[0] !== x3);
    const [x4, y4] = await firstPoint();
    expectAbout(x4 - x3, lastX);
    expectAbout(y4 - y3, lastY);
  });

  it("drags it with a pen or a finger as with a mouse", async function () {
    await openEditor();
    await draw(stroke);
    const [x, y] = await firstPoint();
    await chooseTool("move");
    await draw(
      [
        [0.3, 0.5],
        [0.5, 0.5],
      ],
      "pen",
    );
    const [x1] = await firstPoint();
    expect(x1).toBeGreaterThan(x);
    await draw(
      [
        [0.5, 0.3],
        [0.5, 0.5],
      ],
      "touch",
    );
    const [x2, y2] = await firstPoint();
    expect(x2).toBe(x1);
    expect(y2).toBeGreaterThan(y);
  });

  it("puts it back with Esc before the release, and keeps the editor open", async function () {
    await openEditor();
    await draw(stroke);
    const start = await firstPoint();
    await chooseTool("move");
    await drawAndHold(
      [
        [0.3, 0.3],
        [0.6, 0.6],
      ],
      { chord: [Key.Escape] },
    );
    await waitForStatus("Move canceled");
    expect(await firstPoint()).toEqual(start);
    expect(await surface().isDisplayed()).toBe(true);
    // Nothing to undo: the stroke itself goes.
    await browser.keys(["Control", "z"]);
    await browser.waitUntil(
      async () => ((await storedDrafts())[0]?.strokes.length ?? 0) === 0,
    );
  });

  it("keeps ink dragged past the drawing area's edges, to drag back", async function () {
    await openEditor();
    await draw(stroke);
    const [x, y] = await firstPoint();
    await chooseTool("move");
    // Up past the top, letting go above the drawing area.
    await draw([
      [0.5, 0.95],
      [0.5, -0.1],
    ]);
    const [, up] = await dragDistance([0.5, 0.95], [0.5, -0.1]);
    const [, y1] = await firstPoint();
    expectAbout(y1 - y, up);
    expect(y1).toBeLessThan(0);
    // Right past the far edge.
    await draw([
      [0.2, 0.5],
      [1.05, 0.5],
    ]);
    const [x2] = await firstPoint();
    expect(x2 / unitsPerPixel).toBeGreaterThan(visibleWidth);
    await draw([
      [0.5, 0.05],
      [0.5, 1.1],
    ]);
    const [, y3] = await firstPoint();
    expect(Math.abs(y3 - y)).toBeLessThanOrEqual(unitsPerPixel);
    await browser.keys(["Control", "z"]);
    await browser.keys(["Control", "z"]);
    await browser.keys(["Control", "z"]);
    await waitForPoint([x, y]);
  });

  it("saves strokes where they are across when none of their ink is in the drawing area", async function () {
    await openEditor();
    await draw(stroke);
    await saveInPlace();
    await chooseTool("move");
    // All of it above the drawing area: the image is empty.
    await draw([
      [0.5, 0.95],
      [0.5, -0.1],
    ]);
    await saveInPlace();
    const above = await recordOf("001.ink.png");
    const before = JSON.parse(above) as Saved;
    expect(
      before.strokes[0]?.points.every(
        (value, index) => index % 2 === 0 || value < 0,
      ),
    ).toBe(true);
    await draw([
      [0.3, 0.5],
      [0.62, 0.5],
    ]);
    const [x] = await firstPoint();
    const dx = x - (before.strokes[0]?.points[0] ?? Number.NaN);
    expect(dx).toBeGreaterThan(0);
    await saveInPlace();
    // With no ink to crop to, the strokes are saved where they are across.
    const after = JSON.parse(await recordOf("001.ink.png")) as Saved;
    expect(after).toEqual({
      ...before,
      strokes: before.strokes.map((saved) => ({
        ...saved,
        points: saved.points.map((value, index) =>
          index % 2 === 0 ? value + dx : value,
        ),
      })),
    });
  });

  it("saves the same ink after a drag across, keeps a drag down through a save, and drags a reopened ink", async function () {
    await openEditor();
    await draw(stroke);
    await saveInPlace();
    const record = await recordOf("001.ink.png");
    const bytes = await fileHash("001.ink.png");
    const before = JSON.parse(record) as Saved;
    const [savedX = Number.NaN, savedY = Number.NaN] =
      before.strokes[0]?.points ?? [];
    await chooseTool("move");
    // Across only: the saved file is the same, byte for byte. A save puts the
    // drawing in the file's coordinates, which the draft then has.
    await draw([
      [0.3, 0.5],
      [0.62, 0.5],
    ]);
    const [x1, y1] = await firstPoint();
    expect(x1).toBeGreaterThan(savedX);
    expect(y1).toBe(savedY);
    await saveInPlace();
    expect(await recordOf("001.ink.png")).toBe(record);
    expect(await fileHash("001.ink.png")).toBe(bytes);
    // Down: every point moves down by as much, and nothing else changes.
    await draw([
      [0.5, 0.3],
      [0.5, 0.42],
    ]);
    const [x3, y3] = await firstPoint();
    expect(x3).toBe(savedX);
    const dy = y3 - savedY;
    expect(dy).toBeGreaterThan(0);
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    const after = JSON.parse(await recordOf("001.ink.png")) as Saved;
    expect(after).toEqual({
      ...before,
      strokes: before.strokes.map((saved) => ({
        ...saved,
        points: saved.points.map((value, index) =>
          index % 2 === 0 ? value : value + dy,
        ),
      })),
    });
    // Reopened, it drags as before.
    await editFile("001.ink.png");
    await settledSurface();
    await chooseTool("move");
    await draw([
      [0.5, 0.5],
      [0.5, 0.4],
    ]);
    const [x4, y4] = await firstPoint();
    expect(x4).toBe(savedX);
    expect(y4).toBeLessThan(savedY + dy);
  });
});

describe("Dragging the drawing with Move while a save ends", function () {
  before(async function () {
    await loadModules();
  });
  beforeEach(async function () {
    await startOver();
  });

  for (const end of ["escape", "pointercancel", "return"] as const) {
    it(`leaves no draft of a drag that ends where it started, by ${end}`, async function () {
      await openEditor();
      await draw(stroke);
      await saveInPlace();
      // A second stroke, for the held save to write.
      await draw([
        [0.2, 0.3],
        [0.3, 0.5],
      ]);
      const [, y] = await firstPoint();
      await chooseTool("move");
      await hold("write", "001.ink.png");
      await browser.keys(["Control", "s"]);
      // The end of the save kept the drawing where the drag showed it.
      const read = await dragThroughSave([0.5, 0.4], [0.5, 0.7], end);
      expect(read.draftY).not.toBeNull();
      expect(read.draftY).toBeGreaterThan(y);
      if (end === "escape") {
        // Esc itself, with the pointer still down, forgot the draft.
        expect(read.releasedBeforeCount).toBe(false);
        expect(read.draftsAfterEscape).toBe(0);
      }
      // The drag ended where it started, so the drawing is as saved, and its
      // draft goes.
      await browser.waitUntil(async () => (await storedDrafts()).length === 0, {
        timeoutMsg: "a draft of the drag stayed",
      });
      const record = JSON.parse(await recordOf("001.ink.png")) as Saved;
      expect(record.strokes[0]?.points[1]).toBe(y);
      if (end === "escape") await waitForStatus("Move canceled");
    });
  }
});
