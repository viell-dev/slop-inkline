import { browser, expect } from "@wdio/globals";
import { defaultBrushWidth } from "../../../src/editor/brushes.ts";
import { unitsPerPixel } from "../../../src/format/record.ts";
import { toUnits } from "../../../src/ink/document.ts";
import { loadModules } from "../support/browser.ts";
import { clickTop, topButton, waitForTop } from "../support/dialogs.ts";
import { brushSize, pressed } from "../support/editing.ts";
import {
  clickEach,
  draw,
  settledSurface,
  storedDrafts,
  waitForEditor,
  waitForStatus,
} from "../support/editor.ts";
import { editorGrid } from "../support/grid.ts";
import { noteText, openAtMarker } from "../support/notes.ts";
import { setSetting } from "../support/settings.ts";
import { startOver } from "../support/start-over.ts";
import { createSymbol } from "../support/vault-files.ts";

/**
 * Every key of the editor, pressed in real Obsidian, in the quick editor and
 * the full editor alike, with what it should change read back from the
 * buttons, the brush's size, and the draft. The owner's review of
 * 0.3.0-alpha.8 pointed out that a person shouldn't be asked to try these;
 * the keys that save or close have their own tests in `saving.e2e.ts`.
 */

/** The ink the full editor opens, which holds one stroke. */
const inkPath = "Keys/keys.ink.png";

/** The full editor's view type. */
const pageType = "inkline-ink-editor";

/** How a test opens its editor, and the strokes it holds as it opens. */
interface Opening {
  readonly name: string;
  readonly open: () => Promise<void>;
  readonly strokes: number;
  /** Whether it is the quick editor, a modal that asks before it closes. */
  readonly modal: boolean;
}

const editors: readonly Opening[] = [
  {
    name: "the quick editor",
    strokes: 0,
    modal: true,
    open: async () => {
      await openAtMarker("Editor.md", "HERE");
      await browser.executeObsidianCommand("inkline:insert-symbol");
      await waitForEditor();
      await settledSurface();
    },
  },
  {
    name: "the full editor",
    strokes: 1,
    modal: false,
    open: async () => {
      await setSetting("editorMode", "tab");
      await createSymbol(inkPath);
      await openInk();
    },
  },
];

/** Opens the ink at {@link inkPath} in a full editor, as Edit ink does. */
async function openInk(): Promise<void> {
  await browser.executeObsidian(async ({ app, plugins }, path) => {
    const file = app.vault.getFileByPath(path);
    if (file === null) throw new Error(`no ${path}`);
    await plugins.inkline.editSymbol(file, "tab");
  }, inkPath);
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

/** Presses `key`, and waits for the brush's size to be `width`. */
async function sized(key: string | string[], width: number): Promise<void> {
  await browser.keys(key);
  await browser.waitUntil(async () => (await brushSize()) === String(width), {
    timeoutMsg: `${String(key)} did not set the brush to ${String(width)}`,
  });
}

/**
 * Presses `key` in the page as a layout would send it: `key` as the character
 * it types, with the key code of the key in its place on an English layout.
 * WebDriver types as the container's US layout does, so the event is made in
 * the page; Obsidian still reads the key code, which the DOM's types call
 * deprecated, so it is set on the event rather than named in its options.
 */
async function pressAs(
  key: string,
  keyCode: number,
  shiftKey = false,
  held: { readonly ctrlKey?: boolean; readonly altKey?: boolean } = {},
): Promise<void> {
  await browser.execute(
    (typed, code, shift, modifiers) => {
      const target = activeDocument.activeElement ?? activeDocument.body;
      const event = new KeyboardEvent("keydown", {
        key: typed,
        shiftKey: shift,
        ...modifiers,
        bubbles: true,
        cancelable: true,
      });
      for (const legacy of ["keyCode", "which"]) {
        Object.defineProperty(event, legacy, { value: code });
      }
      target.dispatchEvent(event);
    },
    key,
    keyCode,
    shiftKey,
    held,
  );
}

/** How the editor names the key that Obsidian calls Mod (#673). */
const ctrl = process.platform === "darwin" ? "Cmd" : "Ctrl";

/** The first point of the draft's first stroke, in units. */
async function firstPoint(): Promise<[number, number]> {
  const [draft] = await storedDrafts();
  const [x = Number.NaN, y = Number.NaN] = draft?.strokes[0]?.points ?? [];
  return [x, y];
}

const stroke: readonly [number, number][] = [
  [0.4, 0.4],
  [0.6, 0.6],
];

for (const editor of editors) {
  describe(`The editor's shortcuts, in ${editor.name}`, function () {
    /** The strokes of the editor's draft, or of its ink without one. */
    const strokes = async (): Promise<number> =>
      (await storedDrafts())[0]?.strokes.length ?? editor.strokes;

    /** Waits for the editor's drawing to hold `count` strokes more. */
    async function waitForStrokes(
      count: number,
      problem?: string,
    ): Promise<void> {
      const total = editor.strokes + count;
      await browser.waitUntil(async () => (await strokes()) === total, {
        timeoutMsg:
          problem ?? `the drawing never held ${String(total)} strokes`,
      });
    }

    before(async function () {
      await loadModules();
    });
    beforeEach(async function () {
      await startOver();
      await editor.open();
    });

    it("chooses each tool with its letter, and a shape's toggles", async function () {
      expect(await pressed("draw")).toBe("true");
      for (const [key, tool] of [
        ["v", "move"],
        ["e", "erase"],
        ["o", "ellipse"],
        ["r", "rectangle"],
        ["l", "polygon"],
        ["p", "path"],
        ["t", "trace"],
        ["d", "draw"],
      ] as const) {
        await press(key, tool, true);
        // One tool is chosen at a time.
        for (const other of ["move", "draw", "erase", "trace"]) {
          if (other !== tool) {
            expect([key, other, await pressed(other)]).toEqual([
              key,
              other,
              "false",
            ]);
          }
        }
      }
      // A shape's key again keeps it, so Shift+B fills it and Shift+E makes
      // it erase.
      await press("o", "ellipse", true);
      await browser.keys("o");
      await press(["Shift", "b"], "fill", true);
      await press(["Shift", "o"], "fill-only", true);
      await press(["Shift", "e"], "erasing", true);
      expect(await pressed("ellipse")).toBe("true");
      // Each shape keeps its own toggles.
      await press("l", "polygon", true);
      expect(await pressed("fill")).toBe("false");
      expect(await pressed("erasing")).toBe("false");
      await press("o", "ellipse", true);
      expect(await pressed("fill")).toBe("true");
      expect(await pressed("fill-only")).toBe("true");
      expect(await pressed("erasing")).toBe("true");
      await press(["Shift", "e"], "erasing", false);
      await press(["Shift", "o"], "fill-only", false);
      await press(["Shift", "b"], "fill", false);
      // A tool with no shape says that its toggles are a shape's.
      await press("d", "draw", true);
      await browser.keys(["Shift", "e"]);
      await waitForStatus(
        "Toggle erase is for Ellipse, Rectangle, Polygon, and Path; choose one first",
      );
    });

    it("steps the brush thinner and thicker with − and +, or [ and ]", async function () {
      expect(await brushSize()).toBe(String(defaultBrushWidth));
      await sized("+", 12);
      await sized("]", 13);
      await sized("-", 12);
      await sized("[", 11);
      // Each tool that draws has a size; at the end of the scale, the key
      // says so and leaves it.
      await press("e", "erase", true);
      for (const width of [10, 9, 8, 6]) await sized("-", width);
      await browser.keys("-");
      await waitForStatus("The brush is at its thinnest, 6");
      expect(await brushSize()).toBe("6");
      // Move draws nothing, so its keys say so.
      await press("v", "move", true);
      await browser.keys("+");
      await waitForStatus(
        "Brush sizes are for Draw, Erase, and the shapes; choose one first",
      );
      // In Trace, − and + are the picture's, and leave the brush.
      await press("t", "trace", true);
      await browser.keys(["+", "-", "]"]);
      await press("d", "draw", true);
      expect(await brushSize()).toBe("6");
    });

    it("switches the guides, the grid, Snap, flat ends and zoom", async function () {
      await press(["Shift", "g"], "guides", false);
      await press(["Shift", "g"], "guides", true);
      await press("g", "grid", true);
      await press("s", "snap", true);
      await press("f", "flat-ends", true);
      await press("f", "flat-ends", false);
      await press("s", "snap", false);
      await press("g", "grid", false);
      await press("z", "zoom", true);
      await press("z", "zoom", false);
    });

    // With Move chosen, all four arrow keys move the drawing, by a pixel,
    // or a grid cell with Snap on, and Shift changes nothing; with another
    // tool, Left and Right are the view's, for Zoom (#658).
    it("moves the drawing with the arrow keys in Move, by pixels or by grid cells with Snap on", async function () {
      if (editor.modal) await draw(stroke);
      await press("v", "move", true);
      await browser.keys("ArrowDown");
      await browser.waitUntil(async () => (await storedDrafts()).length > 0);
      const start = await firstPoint();
      const at = async (dx: number, dy: number): Promise<void> => {
        const wanted = [start[0] + dx, start[1] + dy];
        let last = start;
        await browser.waitUntil(
          async () => {
            last = await firstPoint();
            return last[0] === wanted[0] && last[1] === wanted[1];
          },
          {
            timeoutMsg: `the drawing is at ${String(last)}, not ${String(wanted)}`,
          },
        );
      };
      await browser.keys("ArrowRight");
      await browser.keys("ArrowRight");
      await browser.keys(["Shift", "ArrowLeft"]);
      await browser.keys("ArrowUp");
      await at(unitsPerPixel, -unitsPerPixel);
      await press("g", "grid", true);
      await press("s", "snap", true);
      const cell = toUnits((await editorGrid()).spacing);
      expect(cell).toBeGreaterThan(unitsPerPixel);
      await browser.keys("ArrowLeft");
      await browser.keys(["Shift", "ArrowDown"]);
      await at(unitsPerPixel - cell, cell - unitsPerPixel);
      // Draw leaves Left and Right to the view, which out of Zoom shows all
      // of the drawing across, and still moves the drawing up and down.
      await press("d", "draw", true);
      await browser.keys("ArrowRight");
      await browser.keys("ArrowUp");
      await at(unitsPerPixel - cell, -unitsPerPixel);
    });

    it("undoes, redoes, and clears with Mod, and leaves Delete alone to a shape being placed", async function () {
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
      // Delete and Backspace alone keep the drawing, and say how to clear.
      for (const key of ["Delete", "Backspace"]) {
        await browser.keys(key);
        await waitForStatus(
          `to clear the drawing, use Clear or ${ctrl}+Delete`,
        );
        expect([key, await strokes()]).toEqual([key, editor.strokes + 1]);
      }
      // While a polygon is placed, they take back its last corner.
      await press("l", "polygon", true);
      await clickEach([0.2, 0.3], [0.3, 0.6], [0.4, 0.3]);
      await waitForStrokes(2);
      const corners = async (): Promise<number> =>
        (await storedDrafts())[0]?.strokes.at(-1)?.points.length ?? 0;
      expect(await corners()).toBe(6);
      await browser.keys("Delete");
      await browser.waitUntil(async () => (await corners()) === 4, {
        timeoutMsg: "Delete did not take back the last corner",
      });
      await browser.keys("Backspace");
      await browser.waitUntil(async () => (await corners()) === 2, {
        timeoutMsg: "Backspace did not take back the last corner",
      });
      expect(await strokes()).toBe(editor.strokes + 2);
      // Mod+Delete and Mod+Backspace clear it all, and Undo brings it back.
      await browser.keys(["Control", "Delete"]);
      await browser.waitUntil(async () => (await strokes()) === 0, {
        timeoutMsg: "Mod+Delete left the drawing",
      });
      await browser.keys(["Control", "z"]);
      await waitForStrokes(2);
      await browser.keys(["Escape"]);
      await waitForStrokes(1);
      await browser.keys(["Control", "Backspace"]);
      await browser.waitUntil(async () => (await strokes()) === 0, {
        timeoutMsg: "Mod+Backspace left the drawing",
      });
    });

    it("opens Help with ?, which names the keys, and Esc closes it", async function () {
      await browser.keys(["Shift", "?"]);
      const help = browser.$(".modal.inkline-help");
      await help.waitForDisplayed();
      expect(await help.getText()).toContain("? opens this help.");
      const keys = await browser.execute(() =>
        [...document.querySelectorAll(".inkline-help kbd")].map(
          (key) => key.textContent,
        ),
      );
      expect(keys).toEqual(
        expect.arrayContaining(
          ["V", "D", "E", "O", "L", "P", "T", "Shift+E", "Shift+B"].concat([
            "-",
            "+",
            "Delete",
            `${ctrl}+Delete`,
            "G",
            "Shift+G",
            "F",
            "Shift+F",
            "↑",
            "↓",
            "←",
            "→",
          ]),
        ),
      );
      await browser.keys("Escape");
      await help.waitForDisplayed({ reverse: true });
      // The drawing area has the keys again.
      await press("e", "erase", true);
    });

    // Obsidian matches a key by what it types, or by the name of its key
    // code, which for a letter is the capital: so a layout that types
    // another alphabet still reaches each letter's control by the key in its
    // place on an English layout.
    it("chooses the tools from a layout that types another alphabet, as a Russian one", async function () {
      // Russian ЙЦУКЕН: в is on D's key, з on P's, д on L's, and е on E's.
      await pressAs("з", 80);
      await browser.waitUntil(async () => (await pressed("path")) === "true");
      await pressAs("д", 76);
      await browser.waitUntil(
        async () => (await pressed("polygon")) === "true",
      );
      await pressAs("Е", 69, true);
      await browser.waitUntil(
        async () => (await pressed("erasing")) === "true",
      );
      await pressAs("в", 68);
      await browser.waitUntil(async () => (await pressed("draw")) === "true");
    });

    // A sign is matched by the sign it types alone, never by its key's place
    // (#673): on a Swedish layout, Å and ¨ sit where an English one has [
    // and ], and Chromium gives them those keys' codes, but they step
    // nothing; the [ and ] that Alt Gr types there do, as Ctrl+Alt on
    // Windows and as no modifier on Linux, as do − and + typed anywhere.
    it("steps the brush by the sign typed, not the key's place, as on a Swedish layout", async function () {
      expect(await brushSize()).toBe(String(defaultBrushWidth));
      await pressAs("å", 221);
      await pressAs("Å", 221, true);
      await pressAs("¨", 186);
      await pressAs("^", 186, true);
      await pressAs("´", 219);
      // A key that steps the brush changes it at once, so one more that does
      // shows that those before it did not.
      await pressAs("+", 189);
      await browser.waitUntil(async () => (await brushSize()) === "12", {
        timeoutMsg: "+ typed on another key did not step the brush",
      });
      const altGr =
        process.platform === "darwin"
          ? { altKey: true }
          : { ctrlKey: true, altKey: true };
      await pressAs("]", 57, false, altGr);
      await browser.waitUntil(async () => (await brushSize()) === "13", {
        timeoutMsg: "] with Alt Gr did not step the brush",
      });
      await pressAs("[", 56);
      await browser.waitUntil(async () => (await brushSize()) === "12", {
        timeoutMsg: "[ with Alt Gr seen as no modifier did not step the brush",
      });
      await pressAs("-", 187, true);
      await browser.waitUntil(async () => (await brushSize()) === "11", {
        timeoutMsg: "- typed with Shift on another key did not step the brush",
      });
    });

    it("leaves the single keys to the name field while it has the focus", async function () {
      await browser.$(".inkline-name").click();
      await browser.keys(["Control", "a"]);
      await browser.keys(["e", "o", "z", "g", "-", "?", "Delete"]);
      await browser.keys(["l", "p"]);
      await browser.waitUntil(
        async () =>
          (await browser.$(".inkline-name").getValue()) === "eozg-?lp",
        { timeoutMsg: "the name field didn't get the keys" },
      );
      expect(await pressed("draw")).toBe("true");
      expect(await pressed("ellipse")).toBe("false");
      expect(await pressed("zoom")).toBe("false");
      expect(await pressed("guides")).toBe("true");
      expect(await brushSize()).toBe(String(defaultBrushWidth));
      expect(await browser.$(".modal.inkline-help").isExisting()).toBe(false);
    });

    // The full editor's tab closes without asking.
    if (editor.modal)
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
            await press("d", "draw", true);
          }
        }
      });
  });
}

describe("The full editor's keys beside a note", function () {
  /** The note in the pane beside the full editor, and its text. */
  const notePath = "Editor.md";
  let noteStart = "";

  before(async function () {
    await loadModules();
  });
  beforeEach(async function () {
    await startOver();
    await setSetting("editorMode", "tab");
    await createSymbol(inkPath);
    // The note in a tab, then the full editor in a split to its right.
    await openAtMarker(notePath, "HERE");
    noteStart = await noteText();
    await browser.executeObsidian(({ app }) => {
      const leaf = app.workspace.getLeaf("split", "vertical");
      app.workspace.setActiveLeaf(leaf, { focus: true });
    });
    await openInk();
  });

  /** The text of the note, read from its own view, whichever is active. */
  async function noteBeside(): Promise<string> {
    return browser.executeObsidian(({ app, obsidian }, path) => {
      for (const leaf of app.workspace.getLeavesOfType("markdown")) {
        const view = leaf.view;
        if (view instanceof obsidian.MarkdownView && view.file?.path === path) {
          return view.editor.getValue();
        }
      }
      throw new Error(`no view of ${path}`);
    }, notePath);
  }

  /** Makes the note's pane active, with its cursor at the end of its text. */
  async function focusNote(): Promise<void> {
    await browser.executeObsidian(({ app, obsidian }, path) => {
      for (const leaf of app.workspace.getLeavesOfType("markdown")) {
        const view = leaf.view;
        if (view instanceof obsidian.MarkdownView && view.file?.path === path) {
          app.workspace.setActiveLeaf(leaf, { focus: true });
          const { editor } = view;
          editor.focus();
          editor.setCursor(editor.offsetToPos(editor.getValue().length));
          return;
        }
      }
      throw new Error(`no view of ${path}`);
    }, notePath);
  }

  /** Makes the full editor's pane active, with its drawing area focused. */
  async function focusEditor(): Promise<void> {
    await browser.executeObsidian(({ app }, type) => {
      const [leaf] = app.workspace.getLeavesOfType(type);
      if (leaf === undefined) throw new Error("no full editor");
      app.workspace.setActiveLeaf(leaf, { focus: true });
    }, pageType);
    await browser.$(".inkline-editor .inkline-surface").click();
  }

  it("keeps every key to the editor while it is active, and leaves them to the note while it is", async function () {
    await focusEditor();
    // Each key acts in the editor, and none types in the note or edits it.
    // Keys that open a menu or a window, as C and ?, have their own tests.
    const keys: (string | string[])[] = [
      "v",
      "e",
      "o",
      ["Shift", "b"],
      ["Shift", "e"],
      "l",
      "p",
      "t",
      "d",
      "-",
      "+",
      "[",
      "]",
      ["Shift", "g"],
      "g",
      "s",
      "f",
      "z",
      "Delete",
      "Backspace",
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      ["Control", "z"],
      ["Control", "Delete"],
      ["Control", "Backspace"],
    ];
    for (const key of keys) await browser.keys(key);
    await browser.waitUntil(async () => (await pressed("zoom")) === "true", {
      timeoutMsg: "the editor did not get the keys",
    });
    expect(await pressed("draw")).toBe("true");
    expect(await pressed("snap")).toBe("true");
    expect(await brushSize()).toBe(String(defaultBrushWidth));
    expect(await noteBeside()).toBe(noteStart);
    // In the note, the same keys type, and the editor stays as it was.
    await focusNote();
    await browser.keys(["e", "-", "l"]);
    await browser.waitUntil(
      async () => (await noteBeside()) === `${noteStart}e-l`,
      { timeoutMsg: "the note did not get the keys" },
    );
    expect(await pressed("draw")).toBe("true");
    expect(await pressed("erase")).toBe("false");
    expect(await pressed("zoom")).toBe("true");
    expect(await brushSize()).toBe(String(defaultBrushWidth));
    // Back in the editor, its keys work again, and the note keeps its text.
    await focusEditor();
    await press("e", "erase", true);
    expect(await noteBeside()).toBe(`${noteStart}e-l`);
  });

  it("leaves the keys to a text field of the full editor", async function () {
    await focusEditor();
    const name = browser.$(".inkline-editor .inkline-name");
    await name.click();
    await browser.keys(["Control", "a"]);
    await browser.keys(["e", "-", "l", "?"]);
    await browser.waitUntil(async () => (await name.getValue()) === "e-l?", {
      timeoutMsg: "the name field didn't get the keys",
    });
    expect(await pressed("draw")).toBe("true");
    expect(await pressed("polygon")).toBe("false");
    expect(await brushSize()).toBe(String(defaultBrushWidth));
    expect(await browser.$(".modal.inkline-help").isExisting()).toBe(false);
    expect(await noteBeside()).toBe(noteStart);
  });
});
