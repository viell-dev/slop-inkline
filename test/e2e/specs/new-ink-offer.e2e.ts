// The insert trigger's offer to draw a new ink under the name typed after it,
// when no ink has that name (#543): the row, last in the list; the modal it
// opens with the name filled in; the first save putting the ink in place of
// the trigger and the name; closing without saving, which leaves them as
// text; a name taken while the editor was open, in any folder; a note changed
// meanwhile, which keeps the trigger, even where the text around it leads to a
// copy; a table cell in Live Preview; a note's card on a canvas, which lists
// inks but has nowhere for a new one's embed; and a canvas's text card, where
// the trigger lists nothing.

import { browser, expect } from "@wdio/globals";
import { loadModules } from "../support/browser.ts";
import { openCanvas, placeInCard, cursorInCard } from "../support/canvas.ts";
import { clickTop } from "../support/dialogs.ts";
import {
  nameField,
  nameSymbol,
  waitClosed,
  zigzag,
} from "../support/editing.ts";
import {
  draw,
  editorOpen,
  waitForEditor,
  waitForStatus,
} from "../support/editor.ts";
import { marked, next, type, waitForNote } from "../support/insertion.ts";
import { choose, menuItems } from "../support/menus.ts";
import { noteText, openAtMarker } from "../support/notes.ts";
import { doubleClick, rightClick } from "../support/pointer.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";
import { intoCell, waitForLastRow } from "../support/table-cell.ts";
import { createSymbol, symbolFiles } from "../support/vault-files.ts";

/** What the test note reads with `middle` where its marker was. */
function noteWith(middle: string): string {
  return `The door is marked with ${middle} which means return.\n`;
}

/** The rows of the trigger's list, top first: an ink's name, or the offer's. */
async function rows(): Promise<string[]> {
  return browser.execute(() =>
    Array.from(
      activeDocument.querySelectorAll(".suggestion-container .suggestion-item"),
    ).map((row) =>
      row.classList.contains("inkline-suggestion-offer")
        ? `offer: ${row.textContent}`
        : (row.querySelector(".inkline-suggestion-name")?.textContent ?? ""),
    ),
  );
}

/** Waits for the trigger's list to show `wanted`, top first. */
async function waitForRows(wanted: string[]): Promise<void> {
  let shown: string[] = [];
  try {
    await browser.waitUntil(async () => {
      shown = await rows();
      return JSON.stringify(shown) === JSON.stringify(wanted);
    });
  } catch (error) {
    throw new Error(
      `waited for ${JSON.stringify(wanted)}, but the list showed ${JSON.stringify(shown)}`,
      { cause: error },
    );
  }
}

/** Whether a suggestion list is open, in the main window. */
async function listOpen(): Promise<boolean> {
  return browser.$(".suggestion-container").isExisting();
}

/** The selected row's text, as {@link rows} gives it. */
async function selectedRow(): Promise<string> {
  return browser.execute(() => {
    const row = activeDocument.querySelector(
      ".suggestion-container .suggestion-item.is-selected",
    );
    if (row === null) return "none";
    return row.classList.contains("inkline-suggestion-offer")
      ? `offer: ${row.textContent}`
      : (row.querySelector(".inkline-suggestion-name")?.textContent ?? "");
  });
}

/** Types the trigger and `name` in Editor.md, where its marker was. */
async function typeTrigger(name: string): Promise<void> {
  await openAtMarker("Editor.md", "HERE");
  await type(`;;${name}`);
}

/**
 * Changes the first `from` in the active note's editor to `to`, as another
 * pane or sync would while the editor is open over it.
 */
async function changeNote(from: string, to: string): Promise<void> {
  await browser.executeObsidian(
    ({ app, obsidian }, was, now) => {
      const view = app.workspace.getActiveViewOfType(obsidian.MarkdownView);
      if (view === null) throw new Error("no Markdown view");
      const { editor } = view;
      const at = editor.getValue().indexOf(was);
      if (at === -1) throw new Error(`no ${was}`);
      editor.replaceRange(
        now,
        editor.offsetToPos(at),
        editor.offsetToPos(at + was.length),
      );
    },
    from,
    to,
  );
}

const offerMoon = "offer: Draw moon as a new ink";

describe("Drawing a new ink from the insert trigger", function () {
  before(async function () {
    await loadModules();
  });

  beforeEach(async function () {
    await startOver();
    await createSymbol("tower.ink.png");
    await createSymbol("Glyphs/gate.ink.png");
  });

  it("offers a name no ink has, and inserts the ink in its place, by keyboard", async function () {
    await typeTrigger("moon");
    await waitForRows([offerMoon]);
    expect(await selectedRow()).toBe(offerMoon);
    await saveScreenshot("new-ink-offer-alone");
    await browser.keys(["Enter"]);
    await waitForEditor();
    expect((await nameField()).value).toBe("moon");
    await saveScreenshot("new-ink-offer-editor");
    // The trigger and the name stay in the note while the editor is open.
    expect(await noteText()).toBe(noteWith(";;moon"));
    await draw(zigzag);
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    await waitForNote(noteWith("![[moon.ink.png]]"));
    expect(await symbolFiles()).toEqual([
      "Glyphs/gate.ink.png",
      "moon.ink.png",
      "tower.ink.png",
    ]);
    // The cursor is just after the ink, as after a typed character, and the
    // list stays closed as typing goes on.
    expect(await marked("Editor.md")).toEqual([noteWith("![[moon.ink.png]]|")]);
    await type(" sun");
    await waitForNote(noteWith("![[moon.ink.png]] sun"));
    expect(await listOpen()).toBe(false);
  });

  it("opens the editor from a click on the offer, and saves with the mouse", async function () {
    await typeTrigger("moon");
    await waitForRows([offerMoon]);
    await browser.$(".suggestion-item.inkline-suggestion-offer").click();
    await waitForEditor();
    expect((await nameField()).value).toBe("moon");
    await draw(zigzag);
    await browser.$('.inkline-editor [data-inkline-button="save"]').click();
    await waitClosed();
    await waitForNote(noteWith("![[moon.ink.png]]"));
  });

  it("offers it last, after the inks that match, so that Enter takes the best match", async function () {
    await typeTrigger("tow");
    await waitForRows(["tower", "offer: Draw tow as a new ink"]);
    expect(await selectedRow()).toBe("tower");
    await saveScreenshot("new-ink-offer-last");
    // The offer's text starts at the same line as an ink's.
    const lines = await browser.execute(() =>
      Array.from(
        activeDocument.querySelectorAll(
          ".suggestion-container .inkline-suggestion-text",
        ),
      ).map((text) => {
        const box = text.getBoundingClientRect();
        const style = getComputedStyle(text);
        return Math.round(style.direction === "rtl" ? box.right : box.left);
      }),
    );
    expect(lines).toHaveLength(2);
    expect(Math.abs((lines[0] ?? 0) - (lines[1] ?? 0))).toBeLessThanOrEqual(1);
    await browser.keys(["Enter"]);
    await waitForNote(noteWith("![[tower.ink.png]]"));
    expect(await editorOpen()).toBe(false);
  });

  it("offers nothing for a name an ink has in any letter case, a space, or a name it would change", async function () {
    await typeTrigger("Tower");
    await waitForRows(["tower"]);
    await browser.keys(["Escape"]);
    await type(" ;;gate");
    await waitForRows(["gate"]);
    await browser.keys(["Escape"]);
    // A dot at the end, which a name drops, and a space, which a sentence
    // has: nothing matches, so no list opens.
    await type(" ;;moon.");
    await browser.waitUntil(async () => !(await listOpen()));
    await type(" ;;moon sun");
    await browser.pause(300);
    expect(await listOpen()).toBe(false);
    await waitForNote(noteWith(";;Tower ;;gate ;;moon. ;;moon sun"));
  });

  it("leaves the trigger and the name as text when the editor closes without saving", async function () {
    await typeTrigger("moon");
    await waitForRows([offerMoon]);
    await browser.keys(["Enter"]);
    await waitForEditor();
    // With nothing drawn, the name it was offered under asks nothing.
    await browser.keys(["Escape"]);
    await waitClosed();
    expect(await noteText()).toBe(noteWith(";;moon"));
    expect(await marked("Editor.md")).toEqual([noteWith(";;moon|")]);
    // The list stays closed for that trigger, as after Esc.
    await type("s");
    await browser.pause(300);
    expect(await listOpen()).toBe(false);
    await waitForNote(noteWith(";;moons"));
    // With a drawing, the question's Discard leaves them too.
    await type(" ;;sun");
    await waitForRows(["offer: Draw sun as a new ink"]);
    await browser.keys(["Enter"]);
    await waitForEditor();
    await draw(zigzag);
    await browser.keys(["Escape"]);
    await clickTop("Discard");
    await waitClosed();
    expect(await noteText()).toBe(noteWith(";;moons ;;sun"));
    expect(await symbolFiles()).toEqual([
      "Glyphs/gate.ink.png",
      "tower.ink.png",
    ]);
  });

  it("refuses the name if an ink takes it meanwhile, and inserts under another", async function () {
    await typeTrigger("moon");
    await waitForRows([offerMoon]);
    await browser.keys(["Enter"]);
    await waitForEditor();
    await draw(zigzag);
    // As by sync, or another device.
    await createSymbol("moon.ink.png");
    await browser.keys(["Control", "s"]);
    await waitForStatus(
      "Not saved: the vault's top folder already has an ink named moon",
    );
    expect(await noteText()).toBe(noteWith(";;moon"));
    await nameSymbol("moon 2");
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    await waitForNote(noteWith("![[moon 2.ink.png]]"));
  });

  it("refuses the name if an ink in another folder takes it meanwhile", async function () {
    await typeTrigger("moon");
    await waitForRows([offerMoon]);
    await browser.keys(["Enter"]);
    await waitForEditor();
    await draw(zigzag);
    // New inks go to the top folder, which this one does not reach.
    await createSymbol("Glyphs/moon.ink.png");
    await browser.keys(["Control", "s"]);
    await waitForStatus("Not saved: Glyphs already has an ink named moon");
    expect(await noteText()).toBe(noteWith(";;moon"));
    expect(await symbolFiles()).toEqual([
      "Glyphs/gate.ink.png",
      "Glyphs/moon.ink.png",
      "tower.ink.png",
    ]);
    await nameSymbol("moon 2");
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    await waitForNote(noteWith("![[moon 2.ink.png]]"));
  });

  it("refuses the name if an ink in another folder arrives while the save finds its place", async function () {
    await typeTrigger("moon");
    await waitForRows([offerMoon]);
    await browser.keys(["Enter"]);
    await waitForEditor();
    await draw(zigzag);
    // As by sync, while the save waits for Obsidian to say where the ink
    // goes, after the name was checked and before the file is made.
    await browser.executeObsidian(({ app }) => {
      const manager = app.fileManager;
      const lookup = manager.getAvailablePathForAttachment.bind(manager);
      manager.getAvailablePathForAttachment = async (
        name: string,
        source?: string,
      ): Promise<string> => {
        Reflect.deleteProperty(manager, "getAvailablePathForAttachment");
        const tower = app.vault.getFileByPath("tower.ink.png");
        if (tower === null) throw new Error("no tower.ink.png");
        await app.vault.createBinary(
          "Glyphs/moon.ink.png",
          await app.vault.readBinary(tower),
        );
        return lookup(name, source);
      };
    });
    try {
      await browser.keys(["Control", "s"]);
      await waitForStatus("Not saved: Glyphs already has an ink named moon");
    } finally {
      await browser.executeObsidian(({ app }) => {
        Reflect.deleteProperty(
          app.fileManager,
          "getAvailablePathForAttachment",
        );
      });
    }
    expect(await noteText()).toBe(noteWith(";;moon"));
    expect(await symbolFiles()).toEqual([
      "Glyphs/gate.ink.png",
      "Glyphs/moon.ink.png",
      "tower.ink.png",
    ]);
  });

  it("replaces the trigger only in a note unchanged since, and otherwise inserts beside it", async function () {
    await typeTrigger("moon");
    await waitForRows([offerMoon]);
    await browser.keys(["Enter"]);
    await waitForEditor();
    // Changed elsewhere, the note might hold a copy of the trigger where it
    // was, so the trigger stays, and the ink goes just after it.
    await changeNote("The door", "Now the north door");
    await draw(zigzag);
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    await waitForNote(
      "Now the north door is marked with ;;moon![[moon.ink.png]] which means return.\n",
    );
    // Typed over meanwhile, the text stays, and the ink goes where the
    // cursor was.
    await browser.executeObsidian(async ({ app }, text) => {
      await app.vault.create("Second.md", text);
    }, noteWith("HERE"));
    await openAtMarker("Second.md", "HERE");
    await type(";;sun");
    await waitForRows(["offer: Draw sun as a new ink"]);
    await browser.keys(["Enter"]);
    await waitForEditor();
    await changeNote(";;sun", ";;Sun");
    await draw(zigzag);
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    await waitForNote(noteWith(";;Sun![[sun.ink.png]]"));
    // Taken back meanwhile, the ink goes where it was.
    await browser.executeObsidian(async ({ app }, text) => {
      await app.vault.create("Third.md", text);
    }, noteWith("HERE"));
    await openAtMarker("Third.md", "HERE");
    await type(";;star");
    await waitForRows(["offer: Draw star as a new ink"]);
    await browser.keys(["Enter"]);
    await waitForEditor();
    await changeNote(";;star", "");
    await draw(zigzag);
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    await waitForNote(noteWith("![[star.ink.png]]"));
  });

  it("never deletes a copy of the trigger that the text around it leads to", async function () {
    // Two copies of a passage, which read the same for longer than the text
    // that finds a place again: typed over in the first meanwhile, the text
    // around the place leads to the second copy, whose trigger stays.
    const passage = (middle: string): string =>
      `${"The north door is marked in red. ".repeat(3)}${middle} ${"which means the way back home. ".repeat(3)}\n\n`;
    await browser.executeObsidian(
      async ({ app }, text) => {
        await app.vault.create("Copies.md", text);
      },
      passage("HERE") + passage(";;moon"),
    );
    await openAtMarker("Copies.md", "HERE");
    await type(";;moon");
    await waitForRows([offerMoon]);
    await browser.keys(["Enter"]);
    await waitForEditor();
    await changeNote(";;moon", ";;sun");
    await draw(zigzag);
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    await waitForNote(passage(";;sun") + passage(";;moon![[moon.ink.png]]"));
  });

  it("goes on with Next after the ink, with no name for the next", async function () {
    await typeTrigger("moon");
    await waitForRows([offerMoon]);
    await browser.keys(["Enter"]);
    await waitForEditor();
    await draw(zigzag);
    // The ink, and the two the vault started with.
    await next(3);
    expect((await nameField()).value).toBe("");
    await waitForNote(noteWith("![[moon.ink.png]]"));
    await draw(zigzag);
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    await waitForNote(noteWith("![[moon.ink.png]]![[001.ink.png]]"));
  });

  it("puts the ink in place of the trigger in a table cell, and typing goes on after it", async function () {
    await intoCell("Table.md");
    await type(";;moon");
    await waitForRows([offerMoon]);
    await browser.keys(["Enter"]);
    await waitForEditor();
    await draw(zigzag);
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    await waitForLastRow("| same![[moon.ink.png]] | same |");
    await type("xy");
    await waitForLastRow("| same![[moon.ink.png]]xy | same |");
  });

  it("offers no new ink in a note's card on a canvas, which lists the inks", async function () {
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.create("Card.md", "Card words here.\n");
      await app.vault.create(
        "Notes.canvas",
        JSON.stringify({
          nodes: [
            {
              id: "note",
              type: "file",
              file: "Card.md",
              x: -220,
              y: -120,
              width: 440,
              height: 240,
            },
          ],
          edges: [],
        }),
      );
    });
    await browser.executeObsidian(async ({ app }) => {
      const found = app.vault.getFileByPath("Notes.canvas");
      if (found === null) throw new Error("no Notes.canvas");
      const leaf = app.workspace.getLeaf(false);
      await leaf.openFile(found);
      app.workspace.setActiveLeaf(leaf, { focus: true });
    });
    // A double-click puts the card into editing, which ends a moment later
    // with the cursor where the click was: a cursor put anywhere before then
    // moves there, and keys typed meanwhile go there or nowhere. The note's
    // editor names the card's note sooner, so the card's own state is what
    // says that editing has begun.
    await doubleClick(await placeInCard("words here", "p"));
    await browser.$(".canvas-node.is-editing").waitForExist();
    await browser.waitUntil(async () =>
      browser.executeObsidian(
        ({ app }) =>
          app.workspace.activeEditor?.file?.path === "Card.md" &&
          app.workspace.activeEditor.editor?.hasFocus() === true,
      ),
    );
    await cursorInCard(" words");
    await type(";;tow");
    // The keys reached the card's note, where the cursor was put.
    await browser.waitUntil(async () =>
      browser.executeObsidian(
        ({ app }) =>
          app.workspace.activeEditor?.editor?.getValue() ===
          "Card;;tow words here.\n",
      ),
    );
    await waitForRows(["tower"]);
    await browser.keys(["Escape"]);
  });

  it("offers nothing in a canvas text card, where the trigger lists nothing", async function () {
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.create(
        "Board.canvas",
        JSON.stringify({
          nodes: [
            {
              id: "text",
              type: "text",
              x: -220,
              y: -120,
              width: 440,
              height: 240,
              text: "A card ![[tower.ink.png]] with words.",
            },
          ],
          edges: [],
        }),
      );
    });
    await openCanvas("Board.canvas");
    await rightClick(await placeInCard("with words", "p"));
    await browser.waitUntil(async () => (await menuItems()).length > 0);
    await choose("Edit");
    await browser.$(".canvas-node.is-editing iframe").waitForExist();
    await cursorInCard(" with words");
    await type(";;moon");
    await browser.pause(500);
    const lists = await browser.execute(
      () =>
        document.querySelectorAll(".suggestion-container").length +
        (document
          .querySelector<HTMLIFrameElement>(".canvas-node.is-editing iframe")
          ?.contentDocument?.querySelectorAll(".suggestion-container").length ??
          0),
    );
    expect(lists).toBe(0);
    expect(await editorOpen()).toBe(false);
    const text = await browser.executeObsidian(
      ({ app }) => app.workspace.activeEditor?.editor?.getValue() ?? "",
    );
    expect(text).toBe("A card ![[tower.ink.png]];;moon with words.");
  });
});
