import { browser, expect } from "@wdio/globals";
import { loadModules } from "../support/browser.ts";
import { brushSize, pressed } from "../support/editing.ts";
import {
  clickTop,
  draw,
  openAtMarker,
  settledSurface,
  startOver,
  storedDrafts,
  topButton,
  waitForEditor,
  waitForTop,
} from "../support/editor.ts";

/**
 * Every single key of the editor, pressed in real Obsidian, with what it
 * should change read back from the buttons. The owner's review of
 * 0.3.0-alpha.8 pointed out that a person shouldn't be asked to try these; the
 * keys that save or close have their own tests in `saving.e2e.ts`.
 */

async function openEditor(): Promise<void> {
  await openAtMarker("Editor.md", "HERE");
  await browser.executeObsidianCommand("inkline:insert-symbol");
  await waitForEditor();
  await settledSurface();
}

/** Presses `key`, and waits for the button `id` to show `state`. */
async function press(
  key: string | string[],
  id: string,
  state: boolean,
): Promise<void> {
  await browser.keys(key);
  await browser.waitUntil(async () => (await pressed(id)) === String(state), {
    timeoutMsg: `${String(key)} left ${id} not ${String(state)}`,
  });
}

/**
 * Waits for the editor's draft to hold `count` strokes, or none to be kept
 * for no strokes, as after Undo back to the start or Clear.
 */
async function waitForStrokes(count: number, problem?: string): Promise<void> {
  await browser.waitUntil(
    async () => ((await storedDrafts())[0]?.strokes.length ?? 0) === count,
    { timeoutMsg: problem ?? `the draft never held ${String(count)} strokes` },
  );
}

const stroke: readonly [number, number][] = [
  [0.4, 0.4],
  [0.6, 0.6],
];

describe("The editor's shortcuts", function () {
  before(async function () {
    await loadModules();
  });
  beforeEach(async function () {
    await startOver();
    await openEditor();
  });
  it("chooses the tools and the shapes", async function () {
    expect(await pressed("draw")).toBe("true");
    await press("e", "erase", true);
    expect(await pressed("draw")).toBe("false");
    await press("p", "draw", true);
    await press("o", "ellipse", true);
    expect(await pressed("draw")).toBe("false");
    // One tool is chosen at a time: its key again keeps it, so B fills it.
    await browser.keys("o");
    await press("b", "fill", true);
    expect(await pressed("ellipse")).toBe("true");
    await press("y", "polygon", true);
    expect(await pressed("ellipse")).toBe("false");
    // Each shape keeps its own fill.
    expect(await pressed("fill")).toBe("false");
    await press("a", "path", true);
    expect(await pressed("polygon")).toBe("false");
    expect(await pressed("fill")).toBe("false");
    await press("o", "ellipse", true);
    expect(await pressed("fill")).toBe("true");
    await press("b", "fill", false);
    await press("p", "draw", true);
    expect(await pressed("ellipse")).toBe("false");
  });

  it("chooses the widths of S, M, L, and XL with 1 to 4", async function () {
    for (const [key, label] of [
      ["1", "6"],
      ["2", "12"],
      ["3", "18"],
      ["4", "24"],
    ] as const) {
      await browser.keys(key);
      await browser.waitUntil(async () => (await brushSize()) === label, {
        timeoutMsg: `${key} did not choose ${label}`,
      });
    }
  });

  it("switches the guides, the grid, Snap, flat ends and zoom", async function () {
    await press("g", "guides", false);
    await press("g", "guides", true);
    await press(["Shift", "g"], "grid", true);
    await press("s", "snap", true);
    await press("t", "flat-ends", true);
    await press("t", "flat-ends", false);
    await press("s", "snap", false);
    await press(["Shift", "g"], "grid", false);
    await press("z", "zoom", true);
    await press("z", "zoom", false);
  });

  it("undoes, redoes, and clears", async function () {
    await draw(stroke);
    await waitForStrokes(1);
    await browser.keys(["Control", "z"]);
    await waitForStrokes(0, "Mod+Z left the stroke");
    await browser.keys(["Control", "Shift", "z"]);
    await waitForStrokes(1);
    await browser.keys(["Control", "z"]);
    await waitForStrokes(0);
    // Mod+Y is the other way to redo.
    await browser.keys(["Control", "y"]);
    await waitForStrokes(1);
    await browser.keys(["Delete"]);
    await waitForStrokes(0, "Delete left the drawing");
    await browser.keys(["Control", "z"]);
    await waitForStrokes(1);
    await browser.keys(["Backspace"]);
    await waitForStrokes(0, "Backspace left the drawing");
  });

  it("leaves the single keys to the name field while it has the focus", async function () {
    await browser.$(".inkline-name").click();
    await browser.keys(["e", "o", "z", "g"]);
    await browser.waitUntil(
      async () => (await browser.$(".inkline-name").getValue()) === "eozg",
      { timeoutMsg: "the name field didn't get the keys" },
    );
    expect(await pressed("draw")).toBe("true");
    expect(await pressed("ellipse")).toBe("false");
    expect(await pressed("zoom")).toBe("false");
    expect(await pressed("guides")).toBe("true");
  });

  it("gives the single keys back to the drawing after Esc in a field and Keep drawing", async function () {
    await draw(stroke);
    await waitForStrokes(1);
    await browser.$(".inkline-text-toggle").click();
    const fields = {
      name: ".inkline-name",
      reading: 'textarea[data-inkline-field="reading"]',
      translation: 'textarea[data-inkline-field="translation"]',
    };
    // Keep drawing, from its button or with Esc, goes back to the drawing
    // area rather than to the field Esc left, whose keys would type (#528).
    const keepDrawing = {
      "its button": async () => {
        await clickTop("Keep drawing");
      },
      Esc: async () => {
        await waitForTop("Keep drawing");
        await browser.keys("Escape");
      },
    };
    for (const [field, selector] of Object.entries(fields)) {
      for (const [how, answer] of Object.entries(keepDrawing)) {
        const typed = browser.$(selector);
        await typed.click();
        await typed.setValue("ring");
        await browser.keys("Escape");
        await answer();
        await browser.waitUntil(
          async () => (await topButton("Keep drawing")) === undefined,
          { timeoutMsg: "the question stayed open" },
        );
        await browser.keys("e");
        await browser.waitUntil(
          async () => (await pressed("erase")) === "true",
          {
            timeoutMsg: `after Keep drawing by ${how} from the ${field}, E did not choose Erase`,
          },
        );
        expect([field, how, await typed.getValue()]).toEqual([
          field,
          how,
          "ring",
        ]);
        await press("p", "draw", true);
      }
    }
  });
});
