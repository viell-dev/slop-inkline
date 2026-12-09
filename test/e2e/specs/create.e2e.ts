// Create new ink and the commands that name an editor: a new ink that no note
// inserts, in the full editor or the quick editor, saved where new inks go,
// kept as a draft as its tab closes, and reopened at startup; and Edit ink in
// each editor.

import { browser, expect } from "@wdio/globals";
import { loadModules } from "../support/browser.ts";
import { strokeCount, waitClosed } from "../support/editing.ts";
import {
  clickTop,
  createSymbol,
  draw,
  openAtMarker,
  startOver,
  storedDrafts,
  symbolFiles,
  waitForEditor,
  waitForStatus,
} from "../support/editor.ts";
import { pageOpen } from "../support/menus.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { setSetting } from "../support/settings.ts";

/** The full editor's view type. */
const pageType = "inkline-ink-editor";

/** A stroke of three points. */
const shortZigzag: [number, number][] = [
  [0.3, 0.3],
  [0.4, 0.6],
  [0.5, 0.3],
];

/** Obsidian's setting for where new attachments go, as its config holds it. */
async function setAttachmentFolder(value: string): Promise<void> {
  await browser.executeObsidian(({ app }, chosen) => {
    const set: unknown = Reflect.get(app.vault, "setConfig");
    if (typeof set !== "function") throw new Error("no vault config");
    Reflect.apply(set, app.vault, ["attachmentFolderPath", chosen]);
  }, value);
}

/** Obsidian's setting for where new attachments go, as it is now. */
async function attachmentFolder(): Promise<string> {
  return browser.executeObsidian(({ app }) => {
    const get: unknown = Reflect.get(app.vault, "getConfig");
    if (typeof get !== "function") throw new Error("no vault config");
    const value: unknown = Reflect.apply(get, app.vault, [
      "attachmentFolderPath",
    ]);
    return typeof value === "string" ? value : "/";
  });
}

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

/** What the file at `path` holds as text, as on disk. */
async function textOf(path: string): Promise<string> {
  return browser.executeObsidian(
    ({ app }, file) => app.vault.adapter.read(file),
    path,
  );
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
