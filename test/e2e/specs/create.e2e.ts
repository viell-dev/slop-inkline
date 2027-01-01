// Create new ink and the commands that name an editor: a new ink that no note
// inserts, in the full editor or the quick editor, saved where new inks go,
// kept as a draft as its tab closes, and reopened at startup; and Edit ink in
// each editor.

import { browser, expect } from "@wdio/globals";
import { loadModules } from "../support/browser.ts";
import { clickTop, topText, waitForTop } from "../support/dialogs.ts";
import {
  brushSize,
  nameField,
  nothingDrawn,
  pressed,
  strokeCount,
  waitClosed,
} from "../support/editing.ts";
import {
  draw,
  storedDrafts,
  waitForEditor,
  waitForStatus,
} from "../support/editor.ts";
import {
  embedTheFile,
  interruptInsertion,
} from "../support/failed-insertion.ts";
import { pageOpen } from "../support/menus.ts";
import { openAtMarker } from "../support/notes.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import {
  attachmentFolder,
  setAttachmentFolder,
  setSetting,
} from "../support/settings.ts";
import { startOver } from "../support/start-over.ts";
import { createSymbol, symbolFiles } from "../support/vault-files.ts";

/** The full editor's view type. */
const pageType = "inkline-ink-editor";

/** A stroke of three points. */
const shortZigzag: [number, number][] = [
  [0.3, 0.3],
  [0.4, 0.6],
  [0.5, 0.3],
];

/** Runs an Inkline command by its id, as the palette or a hotkey does. */
async function run(id: string): Promise<boolean> {
  return browser.executeObsidian(({ app }, command) => {
    const commands: unknown = Reflect.get(app, "commands");
    const execute: unknown =
      typeof commands === "object" && commands !== null
        ? Reflect.get(commands, "executeCommandById")
        : undefined;
    if (typeof execute !== "function") throw new Error("no commands");
    return Reflect.apply(execute, commands, [`inkline:${command}`]) === true;
  }, id);
}

/**
 * Whether the palette would offer an Edit ink command in the active note,
 * as Obsidian asks the command. Running it says nothing: Obsidian reports a
 * command run whether or not it was offered.
 */
async function offered(id: string): Promise<unknown> {
  return browser.executeObsidian(({ app, obsidian }, command) => {
    const commands: unknown = Reflect.get(app, "commands");
    const find: unknown = Reflect.get(Object(commands), "findCommand");
    if (typeof find !== "function") return "no findCommand";
    const found: unknown = Reflect.apply(find, commands, [
      `inkline:${command}`,
    ]);
    const check: unknown = Reflect.get(Object(found), "editorCheckCallback");
    const view = app.workspace.getActiveViewOfType(obsidian.MarkdownView);
    if (typeof check !== "function" || view === null) return "none";
    const answer: unknown = Reflect.apply(check, found, [
      true,
      view.editor,
      view,
    ]);
    return answer;
  }, id);
}

/** The titles of the full editors' tabs, in their order. */
async function tabs(): Promise<string[]> {
  return browser.executeObsidian(
    ({ app }, type) =>
      app.workspace.getLeavesOfType(type).map((leaf) => leaf.getDisplayText()),
    pageType,
  );
}

/** What the layout keeps of the only full editor's tab. */
async function tabState(): Promise<Record<string, unknown>> {
  return browser.executeObsidian(({ app }, type) => {
    const [leaf] = app.workspace.getLeavesOfType(type);
    if (leaf === undefined) throw new Error("no full editor");
    return leaf.getViewState().state ?? {};
  }, pageType);
}

/** Whether the quick editor is open, in a dialog. */
async function quickOpen(): Promise<boolean> {
  return browser.execute(
    () => document.querySelector(".modal.inkline-editor") !== null,
  );
}

/**
 * The text of the note open at `path`, as its editor has it: an ink inserted
 * goes there at once, before Obsidian saves the note to its file.
 */
async function textOf(path: string): Promise<string> {
  return browser.executeObsidian(({ app, obsidian }, file) => {
    for (const { view } of app.workspace.getLeavesOfType("markdown")) {
      if (view instanceof obsidian.MarkdownView && view.file?.path === file) {
        return view.editor.getValue();
      }
    }
    throw new Error(`${file} is not open`);
  }, path);
}

/** The drafts kept for new inks started in `note`, by their strokes. */
async function newInkDrafts(note: string): Promise<number[]> {
  return (await storedDrafts())
    .filter(
      ({ target }) =>
        typeof target === "object" &&
        target !== null &&
        Reflect.get(target, "kind") === "new" &&
        Reflect.get(target, "note") === note,
    )
    .map(({ strokes }) => strokes.length);
}

/**
 * A selector for the full editor in the tab at `index`, among the full
 * editors' tabs in their order, once its editor has loaded.
 */
async function tabAt(index: number): Promise<string> {
  const selector = `[data-inkline-test-tab="${String(index)}"]`;
  await browser.waitUntil(
    () =>
      browser.executeObsidian(
        ({ app }, type, at) => {
          const leaf = app.workspace.getLeavesOfType(type)[at];
          if (leaf === undefined) return false;
          const content = leaf.view.containerEl;
          content.setAttribute("data-inkline-test-tab", String(at));
          return content.querySelector(".inkline-surface") !== null;
        },
        pageType,
        index,
      ),
    { timeoutMsg: `no full editor in tab ${String(index)}` },
  );
  return selector;
}

/** Makes the full editor's tab at `index` the active one, which loads it. */
async function activateTab(index: number): Promise<void> {
  await browser.executeObsidian(
    ({ app }, type, at) => {
      const leaf = app.workspace.getLeavesOfType(type)[at];
      if (leaf === undefined) throw new Error("no such full editor");
      app.workspace.setActiveLeaf(leaf, { focus: true });
    },
    pageType,
    index,
  );
  await tabAt(index);
}

/** Draws through `points` in the full editor in the tab at `index`. */
async function drawInTab(
  index: number,
  points: readonly (readonly [number, number])[],
): Promise<void> {
  const canvas = browser.$(`${await tabAt(index)} .inkline-surface`);
  await canvas.waitForDisplayed();
  // Once it stops growing, as the pane lays it out.
  let size = await canvas.getSize();
  await browser.waitUntil(async () => {
    await browser.pause(50);
    const now = await canvas.getSize();
    const settled = now.width === size.width && now.height === size.height;
    size = now;
    return settled;
  });
  const { width, height } = size;
  const at = ([x, y]: readonly [number, number]) => ({
    origin: canvas,
    x: Math.round((x - 0.5) * width),
    y: Math.round((y - 0.5) * height),
  });
  const [first, ...rest] = points;
  if (first === undefined) return;
  const action = browser.action("pointer", {
    parameters: { pointerType: "mouse" },
  });
  action.move(at(first)).down();
  for (const point of rest) action.move({ ...at(point), duration: 20 });
  action.up();
  await action.perform();
}

/** Waits for the status line of the full editor at `index` to say `text`. */
async function waitForTabStatus(index: number, text: string): Promise<void> {
  const status = browser.$(`${await tabAt(index)} .inkline-status`);
  let shown = "";
  await browser.waitUntil(
    async () => {
      shown = await status.getText();
      return shown.includes(text);
    },
    {
      timeoutMsg: `tab ${String(index)} said "${shown}", not "${text}"`,
    },
  );
}

/**
 * Marks the drawing areas open now, so that {@link waitForBlank} can tell the
 * one Next loads apart: a page keeps its own element as its editor changes.
 */
async function markSurfaces(): Promise<void> {
  await browser.execute(() => {
    for (const surface of document.querySelectorAll(".inkline-surface")) {
      surface.setAttribute("data-inkline-test-before", "");
    }
  });
}

/**
 * Waits for the only full editor to hold a new ink after Next: `count` inks
 * saved, and a drawing area that {@link markSurfaces} did not mark.
 */
async function waitForBlank(count: number): Promise<void> {
  const fresh = ".inkline-surface:not([data-inkline-test-before])";
  await browser.waitUntil(
    async () =>
      (await symbolFiles()).length === count &&
      (await browser.$(fresh).isExisting()) &&
      (await tabs()).join("|") === "New ink",
    { timeoutMsg: `no new ink after ${String(count)} saved` },
  );
  await waitForEditor();
}

/** Whether a question, or any other dialog, is open. */
async function dialogOpen(): Promise<boolean> {
  return browser.execute(() => document.querySelector(".modal") !== null);
}

/** Makes the note Notes/Here.md, and opens it with the cursor in its text. */
async function openNote(): Promise<void> {
  await browser.executeObsidian(async ({ app }) => {
    if (app.vault.getFolderByPath("Notes") === null) {
      await app.vault.createFolder("Notes");
    }
    await app.vault.create("Notes/Here.md", "Mark HERE.\n");
  });
  await openAtMarker("Notes/Here.md", "HERE");
}

/** Puts the active note's cursor on the text of its first embed. */
async function cursorOnEmbed(): Promise<void> {
  await browser.executeObsidian(({ app, obsidian }) => {
    const editor = app.workspace.getActiveViewOfType(
      obsidian.MarkdownView,
    )?.editor;
    if (editor === undefined) throw new Error("no editor");
    editor.setCursor(editor.offsetToPos(editor.getValue().indexOf("one.")));
  });
}

describe("Create new ink", function () {
  let original = "/";

  before(async function () {
    await loadModules();
    original = await attachmentFolder();
  });

  beforeEach(async function () {
    await startOver();
    await setAttachmentFolder(original);
    await setSetting("symbolFolder", "");
    await setSetting("editorMode", "tab");
  });

  after(async function () {
    await startOver();
    await setAttachmentFolder(original);
    await setSetting("symbolFolder", "");
  });

  it("names every command, each with a hotkey of its own to give", async function () {
    const names = await browser.executeObsidian(({ app }) => {
      const commands: unknown = Reflect.get(app, "commands");
      const all: unknown =
        typeof commands === "object" && commands !== null
          ? Reflect.get(commands, "commands")
          : undefined;
      if (typeof all !== "object" || all === null) throw new Error("none");
      return Object.entries(all)
        .filter(([id]) => id.startsWith("inkline:"))
        .map(([id, command]: [string, unknown]) => {
          const name: unknown =
            typeof command === "object" && command !== null
              ? Reflect.get(command, "name")
              : undefined;
          return `${id} ${String(name)}`;
        })
        .sort();
    });
    expect(names).toEqual([
      "inkline:create-symbol Inkline: Create new ink",
      "inkline:create-symbol-in-modal Inkline: Create new ink in quick editor",
      "inkline:create-symbol-in-tab Inkline: Create new ink in full editor",
      "inkline:edit-symbol-at-cursor Inkline: Edit ink",
      "inkline:edit-symbol-at-cursor-in-modal Inkline: Edit ink in quick editor",
      "inkline:edit-symbol-at-cursor-in-tab Inkline: Edit ink in full editor",
      "inkline:insert-existing-symbol Inkline: Insert existing ink",
      "inkline:insert-symbol Inkline: Create and insert ink",
      "inkline:recover-drafts Inkline: Recover drafts",
      "inkline:show-library Inkline: Show ink library",
    ]);
  });

  it("opens a new ink in a tab by default, saves it where a new ink of the active note goes without inserting it, and goes on as that ink's editor", async function () {
    await setAttachmentFolder("./");
    await openNote();
    expect(await run("create-symbol")).toBe(true);
    await waitForEditor();
    expect(await tabs()).toEqual(["New ink"]);
    expect(await quickOpen()).toBe(false);
    expect(await tabState()).toMatchObject({ new: { note: "Notes/Here.md" } });
    await draw(shortZigzag);
    await saveScreenshot("create-full-editor");
    await browser.keys(["Control", "Enter"]);
    await waitForStatus("Saved");
    expect(await symbolFiles()).toEqual(["Notes/001.ink.png"]);
    expect(await strokeCount("Notes/001.ink.png")).toBe(1);
    // Nothing goes in the note, which was active as the ink started.
    expect(await textOf("Notes/Here.md")).toBe("Mark .\n");
    // The tab stays, as that ink's: its name, and the layout keeps its file.
    expect(await tabs()).toEqual(["001"]);
    await browser.waitUntil(
      async () => (await tabState()).file === "Notes/001.ink.png",
    );
    expect(await tabState()).not.toHaveProperty("new");
    await draw([
      [0.6, 0.3],
      [0.7, 0.6],
    ]);
    await browser.keys(["Control", "Enter"]);
    await browser.waitUntil(
      async () => (await strokeCount("Notes/001.ink.png")) === 2,
    );
    expect(await symbolFiles()).toEqual(["Notes/001.ink.png"]);
    // Edit ink on it brings that tab forward, as for any open ink.
    await browser.executeObsidian(async ({ app, plugins }) => {
      const file = app.vault.getFileByPath("Notes/001.ink.png");
      if (file === null) throw new Error("no 001");
      await plugins.inkline.editSymbol(file);
    });
    expect(await tabs()).toEqual(["001"]);
  });

  for (const [where, setting, folder] of [
    ["in the vault's top folder", "./", ""],
    ["in the folder Obsidian names", "Attachments", "Attachments/"],
  ] as const) {
    it(`goes where a note's attachments in the vault's top folder go, ${where}, with no file active`, async function () {
      await setAttachmentFolder(setting);
      expect(await run("create-symbol-in-modal")).toBe(true);
      await waitForEditor();
      await draw(shortZigzag);
      await browser.keys(["Control", "Enter"]);
      await waitClosed();
      expect(await symbolFiles()).toEqual([`${folder}001.ink.png`]);
    });
  }

  it("goes in the Ink folder when one is set, and in a folder given, as a folder's menu would give it, over that", async function () {
    await setAttachmentFolder("./");
    await setSetting("symbolFolder", "Signs");
    await openNote();
    expect(await run("create-symbol-in-modal")).toBe(true);
    await waitForEditor();
    await draw(shortZigzag);
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    expect(await symbolFiles()).toEqual(["Signs/001.ink.png"]);
    await browser.executeObsidian(async ({ plugins }) => {
      await plugins.inkline.createInk({ folder: "Chosen/Deep" });
    });
    await waitForEditor();
    expect(await tabs()).toEqual(["New ink"]);
    await draw(shortZigzag);
    await browser.keys(["Control", "Enter"]);
    await waitForStatus("Saved");
    expect(await symbolFiles()).toEqual([
      "Chosen/Deep/001.ink.png",
      "Signs/001.ink.png",
    ]);
    expect(await textOf("Notes/Here.md")).toBe("Mark .\n");
  });

  it("saves with Next and starts a blank new ink in the same tab and folder, with the same tools", async function () {
    await setAttachmentFolder("./");
    await openNote();
    await browser.executeObsidian(async ({ plugins }) => {
      await plugins.inkline.createInk({ folder: "Chosen" });
    });
    await waitForEditor();
    await draw(shortZigzag);
    await browser.keys(["e", "]"]);
    await markSurfaces();
    await browser.$('[data-inkline-button="next"]').click();
    await waitForBlank(1);
    expect(await symbolFiles()).toEqual(["Chosen/001.ink.png"]);
    expect(await strokeCount("Chosen/001.ink.png")).toBe(1);
    // The same tab, on a new ink that goes where the last one went, as the
    // layout keeps it, with nothing in the note it was started from.
    expect(await quickOpen()).toBe(false);
    expect(await tabState()).toMatchObject({
      new: { note: "Notes/Here.md", folder: "Chosen" },
    });
    expect(await tabState()).not.toHaveProperty("file");
    expect(await textOf("Notes/Here.md")).toBe("Mark .\n");
    expect((await nameField()).value).toBe("");
    expect(await pressed("erase")).toBe("true");
    expect(await brushSize()).toBe("12");
    // Next with nothing drawn saves nothing, and says why.
    await browser.keys(["Control", "Shift", "Enter"]);
    await waitForStatus(nothingDrawn);
    expect(await symbolFiles()).toEqual(["Chosen/001.ink.png"]);
    await browser.keys(["d"]);
    await draw(shortZigzag);
    await markSurfaces();
    await browser.keys(["Control", "Shift", "Enter"]);
    await waitForBlank(2);
    expect(await symbolFiles()).toEqual([
      "Chosen/001.ink.png",
      "Chosen/002.ink.png",
    ]);
    expect(await textOf("Notes/Here.md")).toBe("Mark .\n");
    expect(await pressed("draw")).toBe("true");
    // Save keeps the last one's tab open, as that ink's.
    await draw(shortZigzag);
    await browser.keys(["Control", "Enter"]);
    await waitForStatus("Saved");
    expect(await tabs()).toEqual(["003"]);
    expect(await symbolFiles()).toEqual([
      "Chosen/001.ink.png",
      "Chosen/002.ink.png",
      "Chosen/003.ink.png",
    ]);
  });

  it("opens the quick editor as Default editor mode chooses, or as the command names, and saves without inserting", async function () {
    await setSetting("editorMode", "modal");
    await openNote();
    expect(await run("create-symbol")).toBe(true);
    await waitForEditor();
    expect(await quickOpen()).toBe(true);
    expect(await pageOpen()).toBe(false);
    await saveScreenshot("create-quick-editor");
    await draw(shortZigzag);
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    expect(await symbolFiles()).toEqual(["001.ink.png"]);
    expect(await textOf("Notes/Here.md")).toBe("Mark .\n");
    // The full editor, whatever the setting says.
    expect(await run("create-symbol-in-tab")).toBe(true);
    await waitForEditor();
    expect(await tabs()).toEqual(["New ink"]);
    expect(await quickOpen()).toBe(false);
    await startOver();
    await setSetting("editorMode", "tab");
    // And the quick editor, whatever it says.
    expect(await run("create-symbol-in-modal")).toBe(true);
    await waitForEditor();
    expect(await quickOpen()).toBe(true);
    expect(await pageOpen()).toBe(false);
  });

  it("keeps a closed tab's new ink as a draft, which Recover drafts lists, and the next new ink offers back", async function () {
    expect(await run("create-symbol")).toBe(true);
    await waitForEditor();
    await draw(shortZigzag);
    await browser.waitUntil(async () => (await newInkDrafts("")).length === 1);
    await browser.executeObsidian(({ app }, type) => {
      for (const leaf of app.workspace.getLeavesOfType(type)) leaf.detach();
    }, pageType);
    await browser.waitUntil(async () => (await tabs()).length === 0);
    expect(await newInkDrafts("")).toEqual([1]);
    expect(await symbolFiles()).toEqual([]);
    await run("recover-drafts");
    await browser.waitUntil(
      async () =>
        (await browser.$$(".prompt .inkline-suggestion").length) === 1,
      { timeoutMsg: "the closed tab's draft was not listed" },
    );
    expect(await browser.$(".prompt .inkline-suggestion-place").getText()).toBe(
      "Started in no note",
    );
    await browser.keys(["Escape"]);
    expect(await run("create-symbol")).toBe(true);
    await clickTop("Restore");
    await browser.waitUntil(async () => (await newInkDrafts("")).length === 1);
    await browser.keys(["Control", "Enter"]);
    await waitForStatus("Saved");
    expect(await symbolFiles()).toEqual(["001.ink.png"]);
    expect(await strokeCount("001.ink.png")).toBe(1);
    expect(await storedDrafts()).toEqual([]);
  });

  it("starts the new ink after Next blank, leaving a closed tab's draft for the next new ink", async function () {
    expect(await run("create-symbol")).toBe(true);
    await waitForEditor();
    await draw(shortZigzag);
    await browser.waitUntil(async () => (await newInkDrafts("")).length === 1);
    await browser.executeObsidian(({ app }, type) => {
      for (const leaf of app.workspace.getLeavesOfType(type)) leaf.detach();
    }, pageType);
    await browser.waitUntil(async () => (await tabs()).length === 0);
    // A full editor on an ink, which no note started: Next starts its new ink
    // in no note too, where that draft was left.
    await createSymbol("Signs/one.ink.png", [400]);
    await browser.executeObsidian(async ({ app, plugins }) => {
      const file = app.vault.getFileByPath("Signs/one.ink.png");
      if (file === null) throw new Error("no Signs/one.ink.png");
      await plugins.inkline.editSymbol(file, "tab");
    });
    await waitForEditor();
    await draw(shortZigzag);
    await markSurfaces();
    await browser.keys(["Control", "Shift", "Enter"]);
    await waitForBlank(1);
    expect(await strokeCount("Signs/one.ink.png")).toBe(2);
    expect(await tabState()).toMatchObject({
      new: { note: "", folder: "Signs" },
    });
    // A draft of strokes alone is offered as the editor loads.
    expect(await dialogOpen()).toBe(false);
    expect(await newInkDrafts("")).toEqual([1]);
    // The draft is no one's, and a new ink started afresh offers it back.
    expect(await run("create-symbol")).toBe(true);
    await clickTop("Restore");
    await browser.waitUntil(async () => (await tabs()).length === 2);
  });

  it("opens a new ink's tab again at startup, going on with its draft, and as its ink's once saved", async function () {
    expect(await run("create-symbol")).toBe(true);
    await waitForEditor();
    await draw(shortZigzag);
    await browser.waitUntil(async () => (await newInkDrafts("")).length === 1);
    await browser.executeObsidian(async ({ app }) => {
      await app.workspace.requestSaveLayout.run();
    });
    await browser.reloadObsidian();
    await loadModules();
    await waitForStatus("Unsaved changes restored");
    expect(await tabs()).toEqual(["New ink"]);
    expect(
      await browser.execute(() => document.querySelector(".modal") === null),
    ).toBe(true);
    expect(await newInkDrafts("")).toEqual([1]);
    await browser.keys(["Control", "Enter"]);
    await waitForStatus("Saved");
    expect(await symbolFiles()).toEqual(["001.ink.png"]);
    expect(await strokeCount("001.ink.png")).toBe(1);
    await browser.waitUntil(
      async () => (await tabState()).file === "001.ink.png",
    );
    await browser.executeObsidian(async ({ app }) => {
      await app.workspace.requestSaveLayout.run();
    });
    await browser.reloadObsidian();
    await loadModules();
    await waitForEditor();
    expect(await tabs()).toEqual(["001"]);
  });

  it("leaves a drawn new ink's draft to its own tab at startup when a blank one beside it opens first", async function () {
    expect(await run("create-symbol")).toBe(true);
    await drawInTab(0, shortZigzag);
    await browser.waitUntil(async () => (await newInkDrafts("")).length === 1);
    // A second new ink, started in the same place and left blank, is the
    // active tab, which Obsidian opens first at startup; the drawn one
    // waits until it is shown.
    expect(await run("create-symbol")).toBe(true);
    await tabAt(1);
    await browser.executeObsidian(async ({ app }) => {
      await app.workspace.requestSaveLayout.run();
    });
    await browser.reloadObsidian();
    await loadModules();
    await tabAt(1);
    expect(await tabs()).toEqual(["New ink", "New ink"]);
    // The drawn tab goes on with its own drawing, which the blank one
    // neither offered nor held.
    await activateTab(0);
    await waitForTabStatus(0, "Unsaved changes restored");
    expect(await dialogOpen()).toBe(false);
    expect(await newInkDrafts("")).toEqual([1]);
    await browser.keys(["Control", "Enter"]);
    await waitForTabStatus(0, "Saved");
    expect(await symbolFiles()).toEqual(["001.ink.png"]);
    expect(await strokeCount("001.ink.png")).toBe(1);
    await browser.executeObsidian(({ app }, type) => {
      for (const leaf of app.workspace.getLeavesOfType(type)) leaf.detach();
    }, pageType);
  });

  it("goes on with each of two drawn new inks' own drawings at startup", async function () {
    expect(await run("create-symbol")).toBe(true);
    await drawInTab(0, shortZigzag);
    expect(await run("create-symbol")).toBe(true);
    await drawInTab(1, shortZigzag);
    await drawInTab(1, [
      [0.6, 0.5],
      [0.7, 0.5],
    ]);
    await browser.waitUntil(async () => {
      const kept = await newInkDrafts("");
      return kept.sort().join() === "1,2";
    });
    await browser.executeObsidian(async ({ app }) => {
      await app.workspace.requestSaveLayout.run();
    });
    await browser.reloadObsidian();
    await loadModules();
    await waitForTabStatus(1, "Unsaved changes restored");
    await activateTab(0);
    await waitForTabStatus(0, "Unsaved changes restored");
    expect(await dialogOpen()).toBe(false);
    // Each saves its own drawing.
    await browser.keys(["Control", "Enter"]);
    await waitForTabStatus(0, "Saved");
    await activateTab(1);
    await browser.keys(["Control", "Enter"]);
    await waitForTabStatus(1, "Saved");
    expect(await symbolFiles()).toEqual(["001.ink.png", "002.ink.png"]);
    expect(await strokeCount("001.ink.png")).toBe(1);
    expect(await strokeCount("002.ink.png")).toBe(2);
    await browser.executeObsidian(({ app }, type) => {
      for (const leaf of app.workspace.getLeavesOfType(type)) leaf.detach();
    }, pageType);
  });

  it("asks before changing everywhere an ink it saved that notes use more than once", async function () {
    expect(await run("create-symbol")).toBe(true);
    await drawInTab(0, shortZigzag);
    await browser.keys(["Control", "Enter"]);
    await waitForTabStatus(0, "Saved");
    expect(await symbolFiles()).toEqual(["001.ink.png"]);
    // Two embeds of it, made while its tab stays open.
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.create(
        "Uses.md",
        "One ![[001.ink.png]] and two ![[001.ink.png]].\n",
      );
    });
    await browser.waitUntil(() =>
      browser.executeObsidian(
        ({ app }) =>
          app.metadataCache.resolvedLinks["Uses.md"]?.["001.ink.png"] === 2,
      ),
    );
    await drawInTab(0, [
      [0.6, 0.5],
      [0.7, 0.5],
    ]);
    await browser.keys(["Control", "Enter"]);
    await waitForTop("Replace");
    expect(await topText()).toContain("Change 001 everywhere?");
    expect(await topText()).toContain("001 is used 2 times, in 1 note.");
    // Nothing is written before the answer.
    expect(await strokeCount("001.ink.png")).toBe(1);
    await clickTop("Replace");
    await waitForTabStatus(0, "Saved");
    expect(await strokeCount("001.ink.png")).toBe(2);
    await browser.executeObsidian(({ app }, type) => {
      for (const leaf of app.workspace.getLeavesOfType(type)) leaf.detach();
    }, pageType);
  });

  it("asks before Next changes everywhere the file that a restored draft's first save made", async function () {
    await interruptInsertion();
    await embedTheFile(2);
    // Started while Editor.md is active, it is offered that note's draft.
    expect(await run("create-symbol")).toBe(true);
    await clickTop("Restore");
    await drawInTab(0, [
      [0.6, 0.5],
      [0.7, 0.5],
    ]);
    const next = `${await tabAt(0)} [data-inkline-button="next"]`;
    await browser.$(next).click();
    await waitForTop("Replace");
    expect(await topText()).toContain("Change 001 everywhere?");
    await clickTop("Keep editing");
    await waitForTabStatus(0, "Not saved: kept editing");
    expect(await strokeCount("001.ink.png")).toBe(1);
    expect(await newInkDrafts("Editor.md")).toEqual([2]);
    await browser.$(next).click();
    await clickTop("Replace");
    // The same tab goes on to a blank ink.
    await browser.waitUntil(
      async () => (await strokeCount("001.ink.png")) === 2,
    );
    await browser.waitUntil(async () => (await tabs()).join() === "New ink");
    expect(await symbolFiles()).toEqual(["001.ink.png"]);
    expect(await newInkDrafts("Editor.md")).toEqual([]);
    await browser.executeObsidian(({ app }, type) => {
      for (const leaf of app.workspace.getLeavesOfType(type)) leaf.detach();
    }, pageType);
  });

  it("goes on in the window its tab moves to, with its drawing", async function () {
    expect(await run("create-symbol")).toBe(true);
    await waitForEditor();
    await draw(shortZigzag);
    await browser.waitUntil(async () => (await newInkDrafts("")).length === 1);
    const main = await browser.getWindowHandle();
    const before = await browser.getWindowHandles();
    await browser.executeObsidian(({ app }, type) => {
      const [leaf] = app.workspace.getLeavesOfType(type);
      if (leaf === undefined) throw new Error("no full editor");
      app.workspace.moveLeafToPopout(leaf);
    }, pageType);
    let popout: string | undefined;
    await browser.waitUntil(async () => {
      const handles = await browser.getWindowHandles();
      popout = handles.find((handle) => !before.includes(handle));
      return popout !== undefined;
    });
    if (popout === undefined) throw new Error("no popout window");
    try {
      await browser.switchToWindow(popout);
      await waitForStatus("Unsaved changes restored");
      await browser.keys(["Control", "Enter"]);
      await waitForStatus("Saved");
    } finally {
      await browser.switchToWindow(main);
    }
    expect(await symbolFiles()).toEqual(["001.ink.png"]);
    expect(await strokeCount("001.ink.png")).toBe(1);
    expect(await tabs()).toEqual(["001"]);
    await browser.executeObsidian(({ app }, type) => {
      for (const leaf of app.workspace.getLeavesOfType(type)) leaf.detach();
    }, pageType);
  });

  it("edits the ink at the cursor in the editor each Edit ink command names, and is offered only there", async function () {
    await createSymbol("one.ink.png", [400]);
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.create("Uses.md", "A ![[one.ink.png]] HERE.\n");
    });
    await openAtMarker("Uses.md", "HERE");
    // Off the embed, none of them is offered.
    for (const id of [
      "edit-symbol-at-cursor",
      "edit-symbol-at-cursor-in-tab",
      "edit-symbol-at-cursor-in-modal",
    ]) {
      expect({ id, offered: await offered(id) }).toEqual({
        id,
        offered: false,
      });
    }
    await setSetting("editorMode", "modal");
    await cursorOnEmbed();
    expect(await offered("edit-symbol-at-cursor-in-tab")).toBe(true);
    expect(await run("edit-symbol-at-cursor-in-tab")).toBe(true);
    await waitForEditor();
    expect(await tabs()).toEqual(["one"]);
    expect(await quickOpen()).toBe(false);
    await startOver();
    await createSymbol("one.ink.png", [400]);
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.create("Uses.md", "A ![[one.ink.png]] HERE.\n");
    });
    await setSetting("editorMode", "tab");
    await openAtMarker("Uses.md", "HERE");
    await cursorOnEmbed();
    expect(await run("edit-symbol-at-cursor-in-modal")).toBe(true);
    await waitForEditor();
    expect(await quickOpen()).toBe(true);
    expect(await pageOpen()).toBe(false);
  });
});
