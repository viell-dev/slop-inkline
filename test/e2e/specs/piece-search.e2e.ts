// Finding an ink by pieces of its name, readings, and translations typed in
// any order, in the three lists that find one (#644): the insert trigger's,
// Insert existing ink, and the editor's Copy from, and the letters each shows
// in bold as matched. All the names and text are synthetic.

import { browser } from "@wdio/globals";
import { loadModules } from "../support/browser.ts";
import { waitForStatus } from "../support/editor.ts";
import { type } from "../support/insertion.ts";
import { noteText, openAtMarker } from "../support/notes.ts";
import { saveClip } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";
import {
  rows,
  showLibrary,
  waitForRows,
  waitForValues,
} from "../support/symbol-text-library.ts";
import {
  makeNote,
  newSymbol,
  noteFile,
  symbolWith,
} from "../support/symbol-text.ts";
import { createSymbol } from "../support/vault-files.ts";

/** The translation that the ink `san` is found by. */
const marker = "Singular Abstract Noun Marker";

/** A row's bold letters: those of its name, and of the value it was found by. */
interface Bold {
  readonly name: string[];
  readonly value: string[];
}

/**
 * The bold letters of the open list's rows named `name`, which must be shown
 * bolder than the letters around them.
 */
async function boldIn(name: string): Promise<Bold> {
  return browser.execute((wanted) => {
    const item = Array.from(
      activeDocument.querySelectorAll(".suggestion-item"),
    ).find(
      (each) =>
        each.querySelector(".inkline-suggestion-name")?.textContent === wanted,
    );
    if (item === undefined) throw new Error(`no row ${wanted}`);
    const weight = (element: Element): number =>
      Number(activeWindow.getComputedStyle(element).fontWeight);
    const bold = (line: Element | null): string[] =>
      line === null
        ? []
        : Array.from(line.querySelectorAll(".suggestion-highlight"), (part) => {
            const around = part.parentElement ?? line;
            if (weight(part) <= weight(around)) {
              throw new Error(`${part.textContent} is not bold`);
            }
            return part.textContent;
          });
    return {
      name: bold(item.querySelector(".inkline-suggestion-name")),
      value: bold(item.querySelector(".inkline-values bdi")),
    };
  }, name);
}

/**
 * Waits for the open list's row named `name` to show `expected` in bold. A
 * list follows what is typed a little later, so its rows can be the right
 * ones while their letters are still those of the key before.
 */
async function waitForBold(name: string, expected: Bold): Promise<void> {
  let shown: Bold | undefined;
  try {
    await browser.waitUntil(async () => {
      shown = await boldIn(name);
      return JSON.stringify(shown) === JSON.stringify(expected);
    });
  } catch (error) {
    throw new Error(
      `${name} showed ${JSON.stringify(shown)} in bold, not ${JSON.stringify(expected)}`,
      { cause: error },
    );
  }
}

/** Saves a picture of the open list, at twice its size, for review. */
async function saveList(name: string, list: string): Promise<void> {
  const box = await browser.execute((selector) => {
    const element = activeDocument.querySelector(selector);
    if (element === null) throw new Error(`no ${selector}`);
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x, y, width, height };
  }, list);
  await saveClip(name, box);
}

describe("Finding an ink by pieces in any order", function () {
  before(async function () {
    await loadModules();
  });

  beforeEach(async function () {
    await startOver();
    await browser.executeObsidian(({ app }) => {
      app.workspace.detachLeavesOfType("inkline-library");
    });
    await makeNote();
    await symbolWith("san.ink.png", { translation: [marker] });
    await createSymbol("noun singer.ink.png");
    await createSymbol("tower gate.ink.png");
    // Once the library shows the translation, the lists can find it too.
    await showLibrary();
    await waitForValues("san.ink.png", marker);
    await browser.executeObsidian(({ app }) => {
      app.workspace.detachLeavesOfType("inkline-library");
    });
  });

  it("lists them after the trigger, after today's matches, in bold", async function () {
    await openAtMarker(noteFile, "HERE");
    await type(";;nounsing");
    // A name that holds the letters in order comes first, as it did before.
    await waitForRows([
      { name: "noun singer", why: "" },
      { name: "san", why: `Translation: ${marker}` },
    ]);
    // Obsidian's own match of the name, letter by letter.
    await waitForBold("noun singer", { name: ["noun", "sing"], value: [] });
    await waitForBold("san", { name: [], value: ["Sing", "Noun"] });
    await saveList("pieces-trigger", ".suggestion-container");
    await browser.keys(["ArrowDown", "Enter"]);
    await browser.waitUntil(async () =>
      (await noteText()).includes("![[san.ink.png]]"),
    );
  });

  it("finds them by a name and a translation together, after the trigger", async function () {
    await openAtMarker(noteFile, "HERE");
    await type(";;sannoun");
    await waitForRows([{ name: "san", why: `Translation: ${marker}` }]);
    await waitForBold("san", { name: ["san"], value: ["Noun"] });
  });

  it("finds nothing new from two single letters", async function () {
    await openAtMarker(noteFile, "HERE");
    await type(";;ns");
    // `noun singer` holds them in order, as before; nothing else does.
    await waitForRows([{ name: "noun singer", why: "" }]);
    // With a space, a sentence still stops matching.
    await type("ingular noun");
    await browser.waitUntil(async () => (await rows()).length === 0);
  });

  it("lists them in Insert existing ink, in bold", async function () {
    await openAtMarker(noteFile, "HERE");
    await browser.executeObsidianCommand("inkline:insert-existing-symbol");
    await browser.$(".prompt-input").waitForExist();
    await browser.$(".prompt-input").setValue("abnoun");
    await waitForRows([{ name: "san", why: `Translation: ${marker}` }]);
    await waitForBold("san", { name: [], value: ["Ab", "Noun"] });
    await saveList("pieces-insert-existing", ".prompt");
    // A name matched in order shows its letters in bold too.
    await browser.$(".prompt-input").setValue("tow");
    await waitForRows([{ name: "tower gate", why: "" }]);
    await waitForBold("tower gate", { name: ["tow"], value: [] });
    await browser.keys(["Escape"]);
  });

  it("lists them in Copy from, in bold", async function () {
    await newSymbol();
    await browser.$('[data-inkline-button="copy"]').click();
    await browser.$(".prompt-input").waitForExist();
    await browser.$(".prompt-input").setValue("bstrnoun");
    await waitForRows([{ name: "san", why: `Translation: ${marker}` }]);
    await waitForBold("san", { name: [], value: ["bstr", "Noun"] });
    await saveList("pieces-copy-from", ".prompt");
    // A match of the path shows its letters in the name.
    await browser.$(".prompt-input").setValue("gate");
    await waitForRows([{ name: "tower gate", why: "" }]);
    await waitForBold("tower gate", { name: ["gate"], value: [] });
    await browser.$(".prompt-input").setValue("bstrnoun");
    await waitForRows([{ name: "san", why: `Translation: ${marker}` }]);
    await browser.keys(["Enter"]);
    await waitForStatus("Started from a copy of san");
  });
});
