// The editor's status line says what the editor did last (#302): whatever the
// person does replaces it, with what that did or with nothing, and a message
// about something still under way or still wrong stays while it holds. A
// message that grows or empties while the pointer is pressed on the drawing
// area moves nothing under it (#427), nor as the pointer is let go if the
// press emptied it (#689).

import { browser, expect } from "@wdio/globals";
import { Key } from "webdriverio";
import { loadModules } from "../support/browser.ts";
import { clickTop, waitForTop } from "../support/dialogs.ts";
import { insert, strokeCount, waitClosed } from "../support/editing.ts";
import {
  draw,
  settledSurface,
  storedDrafts,
  waitForStatus,
} from "../support/editor.ts";
import {
  fillStorage,
  freeStorage,
  hold,
  letGo,
  waitForHeld,
} from "../support/faults.ts";
import { dragInWindow, inWindow, tops, watchTops } from "../support/pointer.ts";
import { openFullEditor } from "../support/room.ts";
import { startOver } from "../support/start-over.ts";
import {
  inkShown,
  making,
  pastePicture,
  pictureHint,
} from "../support/tracing.ts";
import { createSymbol, recordOf } from "../support/vault-files.ts";
import { framesDrawn } from "../support/waits.ts";

/** What the status line says now. */
async function status(): Promise<string> {
  return browser.$(".inkline-editor .inkline-status").getText();
}

/** What the status line says once what was just done has been drawn. */
async function settledStatus(): Promise<string> {
  await framesDrawn();
  return status();
}

/** Draws a short stroke, and waits for the draft that keeps it. */
async function stroke(y: number): Promise<void> {
  const before = (await storedDrafts())[0]?.strokes.length ?? 0;
  await draw([
    [0.3, y],
    [0.6, y],
  ]);
  await browser.waitUntil(
    async () => ((await storedDrafts())[0]?.strokes.length ?? 0) > before,
  );
}

/**
 * Starts a polygon at two corners, with Polygon chosen, and drops it with
 * Esc. Clicking the surface puts the focus back there for Esc.
 */
async function dropPolygon(): Promise<void> {
  await draw([[0.3, 0.3]]);
  await draw([[0.6, 0.6]]);
  await browser.keys("Escape");
  await waitForStatus("Polygon dropped");
}

/** Pastes a picture a threshold makes ink of: a black square on white. */
async function pasteSquare(): Promise<void> {
  await browser.execute(async () => {
    await window.inklineTest.pictures.copyPicture(40, 40, "white", [
      { x: 10, y: 10, width: 20, height: 20, colour: "black" },
    ]);
  });
  await browser.keys(["Control", "v"]);
  await waitForStatus("Tracing over the picture");
}

/** Whether the new symbol saved has a base layer, as Make ink makes. */
async function savedInk(): Promise<boolean> {
  const record = JSON.parse(await recordOf("001.ink.png")) as {
    base?: unknown;
  };
  return record.base !== undefined;
}

/** The strokes the editor keeps, from its draft. */
async function keptStrokes(): Promise<number[][]> {
  return ((await storedDrafts())[0]?.strokes ?? []).map((stroke) => [
    ...stroke.points,
  ]);
}

/** Waits for the draft to hold `count` strokes, and gives the last. */
async function strokeAt(count: number): Promise<number[]> {
  await browser.waitUntil(async () => (await keptStrokes()).length === count, {
    timeoutMsg: `the draft never held ${String(count)} strokes`,
  });
  return (await keptStrokes()).at(-1) ?? [];
}

/**
 * How many lines the messages take now: the status line, or the hint while
 * it is empty, on the line kept for them.
 */
async function statusLines(): Promise<number> {
  return browser.execute(() => {
    const line = document.querySelector(".inkline-editor .inkline-messages");
    if (!(line instanceof HTMLElement)) throw new Error("no status line");
    const style = getComputedStyle(line);
    return Math.round(
      line.getBoundingClientRect().height / Number.parseFloat(style.lineHeight),
    );
  });
}

/** Where the drawing area's top is in the window, once it holds still. */
async function settledTop(): Promise<number> {
  await settledSurface();
  await framesDrawn();
  return browser.execute(() => {
    const surface = document.querySelector(".inkline-editor .inkline-surface");
    if (surface === null) throw new Error("no surface");
    return surface.getBoundingClientRect().top;
  });
}

/** Makes the editor narrow, as a narrow window does, so that long messages wrap. */
async function narrow(): Promise<void> {
  await browser.execute(() => {
    const editor = document.querySelector(".inkline-editor");
    if (editor instanceof HTMLElement) editor.style.width = "420px";
  });
  await settledSurface();
}

describe("The editor's status line", function () {
  before(async function () {
    await loadModules();
  });
  beforeEach(async function () {
    await startOver();
  });

  it("says nothing after Fit, rather than keep saying Zoomed out", async function () {
    await insert();
    await stroke(0.5);
    await browser.keys("z");
    await waitForStatus("Zoomed in");
    await browser.keys("z");
    await waitForStatus("Zoomed out");
    await browser.keys(["Shift", "f"]);
    expect(await settledStatus()).toBe("");
    // The button as its key, zoomed in this time.
    await browser.keys("z");
    await waitForStatus("Zoomed in");
    await browser.$('[data-inkline-button="fit"]').click();
    expect(await settledStatus()).toBe("");
  });

  it("drops Polygon dropped for Make ink, and for what is done in it", async function () {
    await insert();
    await pastePicture("red");
    await waitForStatus("Tracing over the picture");
    // As reported: a polygon dropped, then Make ink.
    await browser.keys("l");
    await dropPolygon();
    await browser.keys("i");
    expect(await settledStatus()).toBe(making);
    // The threshold moved leaves nothing standing; the hint still says what
    // to do.
    await browser.execute(() => {
      const slider = activeDocument.querySelector(
        ".inkline-convert input[type=range]",
      );
      if (slider?.instanceOf(HTMLInputElement) !== true) {
        throw new Error("no slider");
      }
      slider.value = String(Number(slider.value) + 10);
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(await settledStatus()).toBe("");
    expect(await pictureHint()).toBe(making);
    await browser.$('[data-inkline-button="cancel"]').click();
    await waitForStatus("No ink made");
    // Make ink is Trace's: choosing another tool closes it, making none.
    await browser.keys("i");
    expect(await settledStatus()).toBe(making);
    await browser.keys("l");
    await waitForStatus("No ink made");
    expect(await inkShown()).toBe(false);
  });

  it("empties for each thing done that has nothing to say, and keeps what something says", async function () {
    await insert();
    await stroke(0.4);
    await browser.keys(["Control", "s"]);
    await waitForStatus("Saved");
    // A stroke drawn after a save: "Saved" is no longer so.
    await stroke(0.6);
    expect(await settledStatus()).toBe("");
    // Keys and buttons that say nothing, after one that says something.
    for (const act of [
      async () => browser.keys(["Shift", "g"]),
      async () => browser.keys("g"),
      async () => browser.keys("s"),
      async () => browser.keys("e"),
      async () => browser.keys("+"),
      async () => browser.keys(["Control", "z"]),
      async () => browser.$('[data-inkline-button="redo"]').click(),
      async () => browser.keys("ArrowUp"),
      async () => browser.keys("ArrowLeft"),
      async () => browser.$('[data-inkline-button="draw"]').click(),
    ]) {
      await browser.keys(["Shift", "b"]);
      await waitForStatus(
        "Toggle fill is for Ellipse, Rectangle, Polygon, and Path",
      );
      await act();
      expect(await settledStatus()).toBe("");
    }
    // Something that says something replaces the message before it, and
    // a key that does nothing here leaves the line as it is. Flat ends
    // refuses with the grid hidden, which pauses Snap.
    await browser.keys("g");
    await browser.keys("f");
    await waitForStatus(
      "Flat ends is for freehand strokes and paths on the grid",
    );
    await browser.keys(["Shift", "ArrowLeft"]);
    expect(await settledStatus()).toBe(
      "Flat ends is for freehand strokes and paths on the grid; turn on Snap first, with Draw, Erase, or Path",
    );
    // Typing a name is something done too.
    await browser.keys("z");
    await waitForStatus("Zoomed in");
    await browser.$(".inkline-editor .inkline-name").click();
    await browser.keys("p");
    expect(await settledStatus()).toBe("");
  });

  it("keeps saying Saving… through what is done meanwhile, until the save ends", async function () {
    await insert();
    await stroke(0.4);
    await hold("create");
    try {
      await browser.keys(["Control", "s"]);
      await waitForHeld();
      await waitForStatus("Saving…");
      await stroke(0.6);
      await browser.keys(["Shift", "g"]);
      expect(await settledStatus()).toBe("Saving…");
    } finally {
      await letGo();
    }
    await waitForStatus("Saved");
  });

  it("keeps saying Draft not kept through what is done meanwhile, until one is kept", async function () {
    await insert();
    await stroke(0.3);
    try {
      await fillStorage();
      await draw([
        [0.3, 0.5],
        [0.6, 0.5],
      ]);
      await browser.$(".notice*=could not keep a draft").waitForExist();
      expect(await status()).toBe("Draft not kept");
      // Storage still refuses each draft after it.
      await draw([
        [0.3, 0.6],
        [0.6, 0.6],
      ]);
      await browser.keys(["Shift", "g"]);
      expect(await settledStatus()).toBe("Draft not kept");
      expect((await storedDrafts())[0]?.strokes).toHaveLength(1);
    } finally {
      await freeStorage();
    }
    await stroke(0.8);
    expect(await status()).toBe("Draft kept");
  });

  // Obsidian keeps the editor in the middle of the window, so a status line
  // that grew or shrank during a press moved the drawing under the pointer
  // (#427). Each drag stays at one place in the window, as a hand does.
  // Only the quick editor, which Obsidian keeps in the middle of the window,
  // has moved the drawing after a press; a page stays at the pane's top.
  for (const editor of ["quick", "full"] as const) {
    it(`keeps the drawing still under a press that empties a message of two lines, and after it, in the ${editor} editor`, async function () {
      if (editor === "quick") {
        await insert();
      } else {
        await createSymbol("one.ink.png");
        await openFullEditor("one.ink.png");
      }
      // The full editor's ink has a stroke of its own.
      const before = editor === "quick" ? 0 : 1;
      await narrow();
      await browser.keys("z");
      await waitForStatus("Zoomed in");
      await settledSurface();
      expect(await statusLines()).toBe(2);
      const top = await settledTop();
      const from = await inWindow(0.3, 0.65);
      const to = await inWindow(0.6, 0.35);
      await watchTops();
      await dragInWindow(from, to);
      const first = await strokeAt(before + 1);
      expect(await status()).toBe("");
      // Where it was at the press, until the release and after it.
      const seen = await tops();
      expect(seen.map(({ type }) => type)).toContain("pointerdown");
      expect(seen.at(-1)?.type).toBe("pointerup");
      expect(new Set(seen.map((at) => at.top))).toEqual(new Set([top]));
      expect(await settledTop()).toBe(top);
      // So the same drag draws the same stroke again.
      await dragInWindow(from, to);
      const second = await strokeAt(before + 2);
      for (const index of [0, 1, -2, -1]) {
        expect(
          Math.abs((first.at(index) ?? 0) - (second.at(index) ?? 0)),
        ).toBeLessThanOrEqual(1);
      }
      expect(await settledTop()).toBe(top);
      // The emptied line takes its one line again once the drawing area is
      // fitted to its room again.
      await browser.keys(["Shift", "f"]);
      await settledSurface();
      expect(await statusLines()).toBe(1);
    });
  }

  it("keeps the drawing still when a message of two lines comes during a press", async function () {
    await insert();
    await narrow();
    expect(await statusLines()).toBe(1);
    await watchTops();
    // F, for Flat ends, without the grid and Snap says why it does
    // nothing, at length.
    await dragInWindow(await inWindow(0.3, 0.65), await inWindow(0.6, 0.35), [
      ["f"],
    ]);
    await strokeAt(1);
    const seen = await tops();
    expect(seen.at(-1)?.type).toBe("pointerup");
    expect(new Set(seen.map(({ top }) => top)).size).toBe(1);
    // It shows whole once the pointer is let go.
    await waitForStatus("Flat ends is for freehand strokes");
    await settledSurface();
    expect(await statusLines()).toBe(2);
  });

  it("keeps the drawing still when Make ink is pressed during a press, and opens it once let go", async function () {
    await insert();
    await narrow();
    await pastePicture("blue");
    await browser.waitUntil(async () =>
      (await pictureHint()).startsWith("Tracing over a picture"),
    );
    await settledSurface();
    await watchTops();
    // Make ink's row would open above the drawing area.
    await dragInWindow(await inWindow(0.3, 0.65), await inWindow(0.6, 0.35), [
      "i",
    ]);
    await strokeAt(1);
    const seen = await tops();
    expect(seen.at(-1)?.type).toBe("pointerup");
    expect(new Set(seen.map(({ top }) => top)).size).toBe(1);
    // Then it opens, as it would have at once.
    await waitForStatus(making);
    expect(await inkShown()).toBe(true);
  });

  // What waits for the release is what a save, and the question before
  // closing, go by meanwhile: Make ink as it will be, and its ink once seen.
  // Make ink is Trace's, which draws nothing, so the press there drags the
  // picture, with Move picture on.
  it("makes no ink on a save during a press after Make ink is asked to close", async function () {
    await insert();
    await pasteSquare();
    await stroke(0.3);
    await browser.keys("i");
    await waitForStatus(making);
    await browser.keys("m");
    await dragInWindow(await inWindow(0.3, 0.65), await inWindow(0.6, 0.35), [
      "i",
      [Key.Ctrl, Key.Enter],
    ]);
    await waitClosed();
    expect(await savedInk()).toBe(false);
    expect(await strokeCount("001.ink.png")).toBe(1);
  });

  it("does not open Make ink behind a question that comes during a press", async function () {
    await insert();
    await pasteSquare();
    await stroke(0.3);
    // Esc asks about the stroke before closing.
    await dragInWindow(await inWindow(0.3, 0.65), await inWindow(0.6, 0.35), [
      "i",
      Key.Escape,
    ]);
    await waitForTop("Save");
    await waitForStatus("Not making ink while a question is open");
    expect(await inkShown()).toBe(false);
    await clickTop("Save");
    await waitClosed();
    expect(await savedInk()).toBe(false);
    expect(await strokeCount("001.ink.png")).toBe(2);
  });

  // Closing makes no ink, as asked, so it does not wait for the question.
  it("closes Make ink behind a question that comes during a press, leaving it the focus", async function () {
    await insert();
    await pasteSquare();
    await stroke(0.3);
    await browser.keys("i");
    await waitForStatus(making);
    await browser.keys("m");
    await dragInWindow(await inWindow(0.3, 0.65), await inWindow(0.6, 0.35), [
      "i",
      Key.Escape,
    ]);
    await waitForTop("Save");
    await waitForStatus("No ink made");
    expect(await inkShown()).toBe(false);
    // The question still has the keys: Enter answers it.
    expect(
      await browser.execute(() => {
        const questions = activeDocument.querySelectorAll(".modal-container");
        const top = questions.item(questions.length - 1);
        return top.contains(activeDocument.activeElement);
      }),
    ).toBe(true);
    await browser.keys("Enter");
    await waitClosed();
    expect(await savedInk()).toBe(false);
    expect(await strokeCount("001.ink.png")).toBe(1);
  });
});
