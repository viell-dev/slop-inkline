import { browser, expect } from "@wdio/globals";
import { Key } from "webdriverio";
import { loadModules } from "../support/browser.ts";
import { save, waitClosed, zigzag } from "../support/editing.ts";
import { draw, waitForEditor, waitForStatus } from "../support/editor.ts";
import {
  chooseExisting,
  holdClosingTimers,
  letClosingTimersGo,
  next,
  openBeside,
  rewrite,
  searchExisting,
  setLinkUpdates,
  type,
  waitForNoteFocus,
} from "../support/insertion.ts";
import { showLibrary } from "../support/library.ts";
import { noteText } from "../support/notes.ts";
import { reachablePlaceOf } from "../support/pointer.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";
import {
  backIntoCell,
  holdInklineTimers,
  intoCell,
  letInklineTimersGo,
  libraryInsertionRecord,
  waitForLastRow,
  waitForNoteEverywhere,
  waitForRowEverywhere,
  watchLibraryInsertion,
} from "../support/table-cell.ts";
import { createSymbol } from "../support/vault-files.ts";

/**
 * The library's insert button for the symbol at `file`, which a test waits to
 * reach before clicking: the sidebar slides open after the library draws its
 * cards, carrying them along (#616).
 */
const insertButton = (file: string): string =>
  `.inkline-library-symbol[data-inkline-path="${file}"] .inkline-library-insert`;

/** The note `intoCell` makes, with `gate.ink.png` in the cell it goes into. */
const withGate =
  "| A | B |\n| --- | --- |\n| same | same |\n| same![[gate.ink.png]] | same |\n";

describe("Symbols in a table cell in Live Preview", function () {
  before(async function () {
    await loadModules();
  });

  beforeEach(async function () {
    await startOver();
    await setLinkUpdates(false);
  });

  it("lands after a symbol that Save inserts, and typing goes on there", async function () {
    await intoCell("Table.md");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await draw(zigzag);
    await save();
    await waitForLastRow("| same![[001.ink.png]] | same |");
    await type("xy");
    await waitForLastRow("| same![[001.ink.png]]xy | same |");
    await saveScreenshot("cursor-after-symbol-in-table-cell");
  });

  it("keeps a run from Next in order, in rows that read the same", async function () {
    await intoCell("Table.md");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await draw(zigzag);
    await next(1);
    await waitForLastRow("| same![[001.ink.png]] | same |");
    await draw([[0.5, 0.5]]);
    await next(2);
    await waitForLastRow("| same![[001.ink.png]]![[002.ink.png]] | same |");
    await draw([[0.4, 0.3]]);
    await save();
    await waitForLastRow(
      "| same![[001.ink.png]]![[002.ink.png]]![[003.ink.png]] | same |",
    );
    await type("xy");
    await waitForLastRow(
      "| same![[001.ink.png]]![[002.ink.png]]![[003.ink.png]]xy | same |",
    );
    // The row above reads the same, and stays as it was.
    const rows = (await noteText()).split("\n");
    expect(rows[2]?.replace(/ +/g, " ")).toBe("| same | same |");
  });

  it("stays after the last of a run when the last editor is discarded", async function () {
    await intoCell("Table.md");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await draw(zigzag);
    await next(1);
    await browser.keys(["Escape"]);
    await waitClosed();
    await type("xy");
    await waitForLastRow("| same![[001.ink.png]]xy | same |");
  });

  // A rename through Obsidian's question, with Just once and Do not update, is
  // in unsaved-text-renames.e2e.ts's "A rename while the note holds unsaved
  // text", in a table cell.

  it("keeps a run in order after a symbol renamed on its way", async function () {
    await setLinkUpdates(true);
    await intoCell("Table.md");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await draw(zigzag);
    await browser.keys(["Control", "s"]);
    await waitForStatus("Saved");
    await browser.$(".inkline-editor .inkline-name").setValue("the long gate");
    await next(1);
    await waitForLastRow("| same![[the long gate.ink.png]] | same |");
    await draw([[0.5, 0.5]]);
    await save();
    await waitForLastRow(
      "| same![[the long gate.ink.png]]![[001.ink.png]] | same |",
    );
    await type("xy");
    await waitForLastRow(
      "| same![[the long gate.ink.png]]![[001.ink.png]]xy | same |",
    );
  });

  it("lands after a symbol from Insert existing ink", async function () {
    await createSymbol("gate.ink.png");
    await intoCell("Table.md");
    await chooseExisting("gat");
    await waitForLastRow("| same![[gate.ink.png]] | same |");
    await type("xy");
    await waitForLastRow("| same![[gate.ink.png]]xy | same |");
  });

  // A key straight after the choice, before what Obsidian does on a timer as
  // a cell takes a change, as on a busy machine (#415).
  it("keeps a symbol from Insert existing ink and a key that comes first", async function () {
    await createSymbol("gate.ink.png");
    await intoCell("Table.md");
    await searchExisting("gat");
    await holdInklineTimers();
    await browser.keys(["Enter"]);
    await type("x");
    // The timers the choice sets under Inkline's code, which `x` came before:
    // the cell's own as it closes and opens again, or on `main` the handoff of
    // the symbol to the cell. At least one shows the hold caught the choice.
    expect(await letInklineTimersGo()).toBeGreaterThan(0);
    await type("y");
    await waitForLastRow("| same![[gate.ink.png]]xy | same |");
  });

  // With no key after it, the symbol is an edit like any other: saved, and
  // passed to the note's other panes (#428's review).
  it("saves a symbol from Insert existing ink and passes it to another pane", async function () {
    await createSymbol("gate.ink.png");
    await intoCell("Table.md");
    await openBeside("Table.md");
    await backIntoCell();
    await chooseExisting("gat");
    await waitForRowEverywhere("| same![[gate.ink.png]] | same |");
    // An edit in the other pane keeps it.
    await browser.executeObsidian(({ app, obsidian }) => {
      const views = app.workspace
        .getLeavesOfType("markdown")
        .map(({ view }) => view)
        .filter(
          (view): view is InstanceType<typeof obsidian.MarkdownView> =>
            view instanceof obsidian.MarkdownView &&
            view.file?.path === "Table.md",
        );
      const other = views.find(
        (view) =>
          view !== app.workspace.getActiveViewOfType(obsidian.MarkdownView),
      );
      if (other === undefined) throw new Error("no other pane");
      other.editor.replaceRange("Edited.\n\n", { line: 0, ch: 0 });
    });
    await waitForNoteEverywhere(`Edited.\n\n${withGate}`);
  });

  // The choice saves the symbol at once, so a change on disk after it reaches
  // the editor as Obsidian reloads the saved note, and both are kept.
  it("keeps a symbol from Insert existing ink through a change on disk after it", async function () {
    await createSymbol("gate.ink.png");
    await intoCell("Table.md");
    await chooseExisting("gat");
    await waitForNoteEverywhere(withGate);
    // As sync writes the note.
    await browser.executeObsidian(async ({ app }) => {
      const note = app.vault.getFileByPath("Table.md");
      if (note === null) throw new Error("no Table.md");
      await app.vault.process(note, (text) => `Prefix\n\n${text}`);
    });
    await waitForNoteEverywhere(`Prefix\n\n${withGate}`);
  });

  it("lands after a symbol from the ;; list", async function () {
    await createSymbol("gate.ink.png");
    await intoCell("Table.md");
    await type(";;gat");
    // The ink, not the offer to draw one named gat after it.
    await browser
      .$(".suggestion-item:not(.inkline-suggestion-offer)")
      .waitForExist();
    await browser.keys(["Enter"]);
    await waitForLastRow("| same![[gate.ink.png]] | same |");
    await type("xy");
    await waitForLastRow("| same![[gate.ink.png]]xy | same |");
  });

  it("writes successive symbols from the library in order", async function () {
    await createSymbol("gate.ink.png");
    await createSymbol("path.ink.png");
    await intoCell("Table.md");
    await showLibrary();
    const row = (name: string) =>
      browser.$(
        `//div[contains(@class, "inkline-library-symbol")][.//div[contains(@class, "inkline-library-name")][text()="${name}"]]`,
      );
    await row("gate").waitForExist();
    await reachablePlaceOf(insertButton("gate.ink.png"));
    // The symbol went missing here in CI, perhaps from a press beside the card
    // as the sidebar slid open (#616): the record says where the press landed
    // and what changed the note.
    await watchLibraryInsertion();
    await row("gate").$(".inkline-library-picture").click();
    await waitForLastRow(
      "| same![[gate.ink.png]] | same |",
      libraryInsertionRecord,
    );
    await row("path").$(".inkline-library-picture").click();
    await waitForLastRow(
      "| same![[gate.ink.png]]![[path.ink.png]] | same |",
      libraryInsertionRecord,
    );
    await browser.executeObsidian(({ app }) => {
      app.workspace.detachLeavesOfType("inkline-library");
    });
  });

  // Obsidian hands an edit inside the cell being edited to the cell's own
  // editor on a timer, and drops it if that editor closes first, as it does
  // when another cell opens (#616). The hold stands for a busy machine, on
  // which a click back into the note could come first.
  it("keeps a symbol from the library through a click on another cell straight after", async function () {
    await createSymbol("gate.ink.png");
    await intoCell("Table.md");
    await showLibrary();
    const gate = browser.$(
      `//div[contains(@class, "inkline-library-symbol")][.//div[contains(@class, "inkline-library-name")][text()="gate"]]`,
    );
    await gate.waitForExist();
    await reachablePlaceOf(insertButton("gate.ink.png"));
    await watchLibraryInsertion();
    await holdInklineTimers();
    await gate.$(".inkline-library-picture").click();
    await browser
      .$(
        '.workspace-leaf-content[data-type="markdown"] .cm-table-widget tbody tr:first-child td:first-child',
      )
      .click();
    await letInklineTimersGo();
    await waitForLastRow(
      "| same![[gate.ink.png]] | same |",
      libraryInsertionRecord,
    );
    await browser.executeObsidian(({ app }) => {
      app.workspace.detachLeavesOfType("inkline-library");
    });
  });

  it("types on after a disk edit took the cell's editor away", async function () {
    await intoCell("Table.md");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await draw(zigzag);
    await rewrite("Table.md", (text) => `Prefix\n\n${text}`);
    await save();
    await waitForLastRow("| same![[001.ink.png]] | same |");
    await waitForNoteFocus();
    await type("xy");
    await waitForLastRow("| same![[001.ink.png]]xy | same |");
  });

  // A change on disk while drawing takes the cell's editor away, so nothing has
  // the focus as the editor closes until the note's is given back (#429).
  it("keeps a key typed straight after the save once a disk edit took the cell's editor away", async function () {
    await intoCell("Table.md");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await draw(zigzag);
    await rewrite("Table.md", (text) => `Prefix\n\n${text}`);
    // As a busy machine delays whatever the editor leaves to a timer.
    await holdClosingTimers();
    await save();
    await type("x");
    await letClosingTimersGo();
    await type("y");
    await waitForLastRow("| same![[001.ink.png]]xy | same |");
  });

  it("keeps a shortcut's cursor straight after the save once a disk edit took the cell's editor away", async function () {
    await intoCell("Table.md");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await draw(zigzag);
    await rewrite("Table.md", (text) => `Prefix\n\n${text}`);
    await holdClosingTimers();
    // One key source keeps Control down from Mod+Enter through Mod+B.
    const keys = (actions: { type: string; value: string }[]) =>
      browser.performActions([{ type: "key", id: "keyboard", actions }]);
    try {
      await keys([
        { type: "keyDown", value: Key.Control },
        { type: "keyDown", value: Key.Enter },
        { type: "keyUp", value: Key.Enter },
      ]);
      await waitClosed();
      await keys([
        { type: "keyDown", value: "b" },
        { type: "keyUp", value: "b" },
        { type: "keyUp", value: Key.Control },
      ]);
    } finally {
      await browser.releaseActions();
    }
    await letClosingTimersGo();
    await type("y");
    await waitForLastRow("| same![[001.ink.png]]**y** | same |");
  });

  it("types on after that when a run ends without another symbol", async function () {
    await intoCell("Table.md");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await draw(zigzag);
    await next(1);
    await rewrite("Table.md", (text) => `Prefix\n\n${text}`);
    await browser.keys(["Escape"]);
    await waitClosed();
    await waitForNoteFocus();
    await type("xy");
    await waitForLastRow("| same![[001.ink.png]]xy | same |");
  });

  it("types on after that during Insert existing ink's search", async function () {
    await createSymbol("gate.ink.png");
    await intoCell("Table.md");
    await searchExisting("gat");
    await rewrite("Table.md", (text) => `Prefix\n\n${text}`);
    await browser.keys(["Enter"]);
    await waitForLastRow("| same![[gate.ink.png]] | same |");
    await waitForNoteFocus();
    await type("xy");
    await waitForLastRow("| same![[gate.ink.png]]xy | same |");
  });
});
