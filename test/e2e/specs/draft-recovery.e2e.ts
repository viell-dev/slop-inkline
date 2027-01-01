import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";
import { loadModules } from "../support/browser.ts";
import {
  clickTop,
  topButton,
  topText,
  waitForNotice,
  waitForTop,
} from "../support/dialogs.ts";
import {
  chooseSymbol,
  draftCount,
  editFile,
  inklineOn,
  insert,
  nameField,
  nameSymbol,
  nothingDrawn,
  strokeCount,
  waitClosed,
  zigzag,
} from "../support/editing.ts";
import {
  draw,
  editorOpen,
  storedDrafts,
  waitForEditor,
  waitForStatus,
} from "../support/editor.ts";
import {
  embedTheFile,
  failInsertion,
  showWelcomeInstead,
  unlockNotes,
} from "../support/failed-insertion.ts";
import {
  cutCopyAt,
  delayVault,
  hold,
  holdDecoding,
  letDecodingGo,
  letGo,
  undoStubs,
  waitForHeld,
  waitForHeldDecoding,
  waitForListed,
} from "../support/faults.ts";
import { openAtMarker } from "../support/notes.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { setSetting } from "../support/settings.ts";
import { startOver } from "../support/start-over.ts";
import {
  bytesOfFile,
  createSquare,
  createSymbol,
  noteOnDisk,
  recordOf,
  symbolFiles,
} from "../support/vault-files.ts";

/**
 * Drafts kept for a symbol whose file is gone or does not open, and for a new
 * symbol whose note is gone.
 */
describe("Draft recovery", function () {
  before(async function () {
    await loadModules();
  });

  beforeEach(async function () {
    await startOver();
    // A draft chosen from the list opens its ink in the quick editor, whose
    // close question these tests answer; page-editor.e2e.ts recovers one in
    // the full editor, which Default editor mode chooses by default.
    await setSetting("editorMode", "modal");
  });

  // A test that fails midway can leave a file operation held or replaced, or
  // Inkline off, which every test after it would then fail on.
  afterEach(async function () {
    await undoStubs();
    if (!(await inklineOn())) {
      await obsidianPage.enablePlugin("inkline");
      await loadModules();
    }
  });

  /** Asks to edit a symbol that is not expected to open. */
  async function tryToEdit(path: string): Promise<void> {
    await browser.executeObsidian(async ({ app, plugins }, filePath) => {
      const file = app.vault.getFileByPath(filePath);
      if (file === null) throw new Error(`no ${filePath}`);
      await plugins.inkline.editSymbol(file, "modal");
    }, path);
  }

  /**
   * Leaves a draft of `path` with one more stroke than the file has, as a
   * crash would: drawn in the editor, which Inkline's unloading closes, and
   * kept, with Inkline off afterwards, so that the file can change unseen.
   */
  async function draftThenStop(path: string): Promise<void> {
    await editFile(path);
    await draw(zigzag);
    await browser.waitUntil(async () => (await storedDrafts()).length === 1, {
      timeoutMsg: "the drawing was never kept as a draft",
    });
    await obsidianPage.disablePlugin("inkline");
  }

  async function restart(): Promise<void> {
    await obsidianPage.enablePlugin("inkline");
    await loadModules();
  }

  /**
   * The rows the list of drafts shows: their text, their picture's width and
   * height in pixels, 0 for none, and the size of the box it shows in.
   */
  async function listedRows(): Promise<
    {
      text: string;
      picture: number;
      height: number;
      box: { width: number; height: number };
    }[]
  > {
    await browser.waitUntil(
      async () => (await browser.$$(".prompt .inkline-suggestion").length) > 0,
      { timeoutMsg: "the list of drafts never showed a draft" },
    );
    return browser.execute(() =>
      [...document.querySelectorAll(".prompt .inkline-suggestion")].map(
        (row) => {
          const picture = row.querySelector("img");
          const drawn = picture?.src.startsWith("data:image/png") === true;
          const box = picture?.getBoundingClientRect();
          return {
            text: row.textContent,
            picture: drawn ? picture.naturalWidth : 0,
            height: drawn ? picture.naturalHeight : 0,
            box: { width: box?.width ?? 0, height: box?.height ?? 0 },
          };
        },
      ),
    );
  }

  /**
   * Waits for the list of drafts to say, in its own empty state, that there is
   * none, and closes it.
   */
  async function nothingListed(): Promise<void> {
    const empty = browser.$(".prompt .suggestion-empty");
    await empty.waitForExist({ timeoutMsg: "the list never said it is empty" });
    expect(await empty.getText()).toBe(
      "There are no unsaved drawings to recover.",
    );
    expect(await browser.$$(".prompt .inkline-suggestion").length).toBe(0);
    await browser.keys(["Escape"]);
    await browser.$(".prompt").waitForExist({ reverse: true });
  }

  /** What each stored draft says of the file its strokes line up with. */
  async function storedPrints(): Promise<
    { fingerprint: string | null; drawing: string | null }[]
  > {
    return browser.executeObsidian(({ app }) => {
      const { drafts } = window.inklineTest;
      return new drafts.DraftStore(app).list().map((draft) => ({
        fingerprint: draft.fingerprint ?? null,
        drawing: draft.drawing ?? null,
      }));
    });
  }

  it("offers a draft whose file does not open as a new symbol, which leaves the file as it is", async function () {
    // A picture to draw over, in a folder of its own, so that the draft
    // relies on the file for its base layer.
    await browser.executeObsidian(async ({ app }) => {
      const { canvas } = window.inklineTest;
      const data = new Uint8ClampedArray(24 * 24 * 4);
      for (let index = 0; index < 24 * 24; index++) data[index * 4 + 3] = 255;
      const bytes = await canvas.encodePixels({ width: 24, height: 24, data });
      await app.vault.createFolder("Signs");
      await app.vault.createBinary(
        "Signs/square.ink.png",
        bytes.slice().buffer,
      );
    });
    await draftThenStop("Signs/square.ink.png");
    expect((await storedDrafts())[0]?.base).toBe("file");
    // The file cut short, as by a crash as a save wrote it.
    await browser.executeObsidian(async ({ app }) => {
      const file = app.vault.getFileByPath("Signs/square.ink.png");
      if (file === null) throw new Error("no Signs/square.ink.png");
      const bytes = await app.vault.readBinary(file);
      await app.vault.modifyBinary(file, bytes.slice(0, bytes.byteLength / 2));
    });
    const cut = await bytesOfFile("Signs/square.ink.png");
    await restart();
    await tryToEdit("Signs/square.ink.png");
    await browser.waitUntil(
      async () => (await topButton("Open as new ink")) !== undefined,
      { timeoutMsg: "no question about the draft" },
    );
    await saveScreenshot("draft-recovery-question-unopened");
    const question = await topText();
    expect(question).toContain("Open the unsaved drawing as a new ink?");
    expect(question).toMatch(
      /square\.ink\.png does not open: \S.*\S\. Inkline/,
    );
    expect(question).toContain(
      "They can open as a new ink, saved in Signs, and square.ink.png stays as it is.",
    );
    expect(question).toContain(
      "Its base layer was in that file, so only its strokes would come back.",
    );
    await clickTop("Open as new ink");
    await waitForEditor();
    await waitForStatus("Opened the unsaved drawing as a new ink");
    // Its folder has a symbol of the file's name, so the field starts empty,
    // for the next number there.
    expect((await nameField()).value).toBe("");
    // The editor's own draft takes the old one's place, and is not listed.
    await browser.waitUntil(async () => (await draftCount()) === 1);
    expect((await storedDrafts())[0]?.target).toEqual({
      kind: "file",
      path: "Signs/square.ink.png",
    });
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    expect(await symbolFiles()).toEqual([
      "Signs/001.ink.png",
      "Signs/square.ink.png",
    ]);
    const record = JSON.parse(await recordOf("Signs/001.ink.png")) as {
      strokes: unknown[];
      base?: unknown;
    };
    expect(record.strokes).toHaveLength(1);
    expect(record.base).toBeUndefined();
    expect(await bytesOfFile("Signs/square.ink.png")).toEqual(cut);
    expect(await draftCount()).toBe(0);
    // Inserted nowhere.
    expect(await noteOnDisk("Editor.md")).not.toContain("001.ink.png");
  });

  /**
   * Opens a draft of gate.ink.png, whose file no longer opens, as a new
   * symbol: its name field starts empty, as gate.ink.png is still there.
   */
  async function gateAsNew(): Promise<void> {
    await createSymbol("gate.ink.png");
    await draftThenStop("gate.ink.png");
    await browser.executeObsidian(async ({ app }) => {
      const file = app.vault.getFileByPath("gate.ink.png");
      if (file === null) throw new Error("no gate.ink.png");
      const bytes = await app.vault.readBinary(file);
      await app.vault.modifyBinary(file, bytes.slice(0, bytes.byteLength / 2));
    });
    await restart();
    await tryToEdit("gate.ink.png");
    await clickTop("Open as new ink");
    await waitForEditor();
  }

  /** The path the stored draft is kept for, of the one draft there is. */
  async function draftKeptFor(): Promise<unknown> {
    await browser.waitUntil(async () => (await draftCount()) === 1);
    return (await storedDrafts())[0]?.target;
  }

  it("keeps a draft it opened as a new symbol for its own file, when the name typed for it is taken as it is saved", async function () {
    // #437: the first save names the path it makes in the draft before it
    // writes, and a refusal left the draft kept for the symbol that came
    // there, which would offer it as its own.
    await gateAsNew();
    await nameSymbol("tower");
    // Another symbol comes to tower.ink.png just before the save's look, as
    // through a plugin or a sync tool.
    await browser.executeObsidian(async ({ app }) => {
      const { canvas } = window.inklineTest;
      const { bytes } = await canvas.saveInk(
        {
          strokes: [
            {
              tool: "pen" as const,
              size: 256,
              points: [2000, 800, 6000, 2000],
            },
          ],
        },
        undefined,
        [],
      );
      const { adapter } = app.vault;
      const exists = adapter.exists.bind(adapter);
      adapter.exists = async (asked, sensitive) => {
        if (asked === "tower.ink.png") {
          Reflect.deleteProperty(adapter, "exists");
          await adapter.writeBinary(asked, bytes.slice().buffer);
        }
        return exists(asked, sensitive);
      };
    });
    await browser.keys(["Control", "s"]);
    await waitForStatus(
      "Not saved: the vault's top folder already has an ink named tower",
    );
    expect(await symbolFiles()).toEqual(["gate.ink.png", "tower.ink.png"]);
    // Kept for gate.ink.png, as before the save, not for tower.ink.png.
    expect(await draftKeptFor()).toEqual({
      kind: "file",
      path: "gate.ink.png",
    });
    // Another name saves it, and leaves tower.ink.png as it is.
    const tower = await bytesOfFile("tower.ink.png");
    await nameSymbol("door");
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    expect(await symbolFiles()).toEqual([
      "door.ink.png",
      "gate.ink.png",
      "tower.ink.png",
    ]);
    expect(await bytesOfFile("tower.ink.png")).toEqual(tower);
    expect(await draftCount()).toBe(0);
  });

  it("keeps a draft it opened as a new symbol for its own file, when every number tried is taken as it is saved", async function () {
    // With no name typed, a symbol comes to each of the three numbers the
    // save tries, just before its look.
    await gateAsNew();
    await browser.executeObsidian(async ({ app }) => {
      const { canvas } = window.inklineTest;
      const { bytes } = await canvas.saveInk(
        {
          strokes: [
            {
              tool: "pen" as const,
              size: 256,
              points: [2000, 800, 6000, 2000],
            },
          ],
        },
        undefined,
        [],
      );
      const { adapter } = app.vault;
      const exists = adapter.exists.bind(adapter);
      const landing = new Set(["001.ink.png", "002.ink.png", "003.ink.png"]);
      adapter.exists = async (asked, sensitive) => {
        if (landing.delete(asked)) {
          await adapter.writeBinary(asked, bytes.slice().buffer);
        }
        if (landing.size === 0) Reflect.deleteProperty(adapter, "exists");
        return exists(asked, sensitive);
      };
    });
    await browser.keys(["Control", "s"]);
    await waitForStatus(
      "Not saved: the vault's top folder already has a file named 003.ink.png",
    );
    expect(await draftKeptFor()).toEqual({
      kind: "file",
      path: "gate.ink.png",
    });
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    expect(await symbolFiles()).toEqual([
      "001.ink.png",
      "002.ink.png",
      "003.ink.png",
      "004.ink.png",
      "gate.ink.png",
    ]);
    expect(await draftCount()).toBe(0);
  });

  it("keeps a draft it opened as a new symbol for its own file through a first save cut short, and writes whole the part that save's copy left", async function () {
    // #425's part, which the save leaves (#560): the next save writes it
    // whole, where the name would otherwise be refused by the save's own
    // part. The draft stays the old symbol's until then, as that part holds
    // only the start of what the save wrote (#487).
    await gateAsNew();
    await nameSymbol("tower");
    await cutCopyAt("tower.ink.png", 64);
    await browser.keys(["Control", "s"]);
    await waitForNotice(
      "tower.ink.png holds what was written before it stopped, which saving again writes whole",
    );
    expect(await draftKeptFor()).toEqual({
      kind: "file",
      path: "gate.ink.png",
    });
    await waitForListed("tower.ink.png");
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    expect(await symbolFiles()).toEqual(["gate.ink.png", "tower.ink.png"]);
    expect(await strokeCount("tower.ink.png")).toBe(2);
    expect(await draftCount()).toBe(0);
  });

  it("puts a draft back when a file of the same bytes comes to the name typed as it is saved", async function () {
    // The review of #452: a file another program put there is not the save's
    // own, whatever it holds, and holding what the save writes kept the draft
    // on it, for the next save to take over and rename.
    await gateAsNew();
    await nameSymbol("tower");
    await browser.executeObsidian(({ app }) => {
      const { adapter } = app.vault;
      const copy = adapter.copy.bind(adapter);
      adapter.copy = async (from, to) => {
        if (to === "tower.ink.png") {
          Reflect.deleteProperty(adapter, "copy");
          await adapter.writeBinary(to, await adapter.readBinary(from));
        }
        await copy(from, to);
      };
    });
    await browser.keys(["Control", "s"]);
    await waitForStatus(
      "Not saved: the vault's top folder already has an ink named tower",
    );
    expect(await draftKeptFor()).toEqual({
      kind: "file",
      path: "gate.ink.png",
    });
    const tower = await bytesOfFile("tower.ink.png");
    await nameSymbol("door");
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    expect(await symbolFiles()).toEqual([
      "door.ink.png",
      "gate.ink.png",
      "tower.ink.png",
    ]);
    expect(await bytesOfFile("tower.ink.png")).toEqual(tower);
    expect(await draftCount()).toBe(0);
  });

  it("keeps a draft it opened as a new symbol for its own file when Obsidian did not list the file its first save wrote whole, and takes that file at the next save", async function () {
    // The copy made the file, and the vault did not have it at once. The
    // draft names the file only once the editor holds it (#487).
    await gateAsNew();
    await nameSymbol("tower");
    await browser.executeObsidian(({ app }) => {
      const { vault } = app;
      const copy = vault.adapter.copy.bind(vault.adapter);
      const find = vault.getFileByPath.bind(vault);
      let unlisted = false;
      const restore = (): void => {
        Reflect.deleteProperty(vault.adapter, "copy");
        Reflect.deleteProperty(vault, "getFileByPath");
        Reflect.deleteProperty(window, "inklineAtEnd-unlisted");
      };
      Reflect.set(window, "inklineAtEnd-unlisted", restore);
      vault.adapter.copy = async (from, to) => {
        await copy(from, to);
        if (to === "tower.ink.png") unlisted = true;
      };
      vault.getFileByPath = (asked) => {
        if (unlisted && asked === "tower.ink.png") {
          restore();
          return null;
        }
        return find(asked);
      };
    });
    await browser.keys(["Control", "s"]);
    await waitForStatus(
      "Not saved: tower.ink.png was written, but Obsidian has not listed it",
    );
    expect(await draftKeptFor()).toEqual({
      kind: "file",
      path: "gate.ink.png",
    });
    // The next save takes the file over, and keeps the draft for it before it
    // writes, as a crash during the write would leave it (#502).
    await hold("write", "tower.ink.png");
    await browser.keys(["Control", "Enter"]);
    await waitForHeld();
    expect(await draftKeptFor()).toEqual({
      kind: "file",
      path: "tower.ink.png",
    });
    await letGo();
    await waitClosed();
    expect(await symbolFiles()).toEqual(["gate.ink.png", "tower.ink.png"]);
    expect(await strokeCount("tower.ink.png")).toBe(2);
    expect(await draftCount()).toBe(0);
  });

  it("keeps a draft it opened as a new symbol for its own file while its first save makes the file, so that no symbol that comes there offers it", async function () {
    // #487: the first save named the path it was about to make in the draft
    // before anything was there, so that a crash, or Inkline turned off and
    // on again, before the save was refused left the draft for the symbol
    // that came there, which offered it as its own.
    await gateAsNew();
    await nameSymbol("tower");
    await hold("create", "tower.ink.png");
    await browser.keys(["Control", "s"]);
    // The save has claimed tower.ink.png, and is about to make it, when
    // another symbol comes there, as through a sync tool.
    await waitForHeld();
    await createSymbol("tower.ink.png");
    // As a crash now would leave it.
    expect(await draftKeptFor()).toEqual({
      kind: "file",
      path: "gate.ink.png",
    });
    const tower = await bytesOfFile("tower.ink.png");
    // Turned off and on again while the save waits, as an update does: the
    // next load's editor of tower.ink.png offers nothing.
    await obsidianPage.disablePlugin("inkline");
    await restart();
    await editFile("tower.ink.png");
    await browser.pause(500);
    expect(await topButton("Restore")).toBeUndefined();
    await browser.keys(["Escape"]);
    await waitClosed();
    // The save goes on, finds the path taken, and is refused.
    await letGo();
    await waitForNotice(
      "Could not save the ink: the vault's top folder already has an ink named tower",
    );
    await browser.pause(500);
    expect(await draftKeptFor()).toEqual({
      kind: "file",
      path: "gate.ink.png",
    });
    expect(await bytesOfFile("tower.ink.png")).toEqual(tower);
    // It opens again as a new symbol, and another name saves it.
    await tryToEdit("gate.ink.png");
    await clickTop("Open as new ink");
    await waitForEditor();
    await nameSymbol("door");
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    expect(await symbolFiles()).toEqual([
      "door.ink.png",
      "gate.ink.png",
      "tower.ink.png",
    ]);
    expect(await strokeCount("door.ink.png")).toBe(2);
    expect(await bytesOfFile("tower.ink.png")).toEqual(tower);
    expect(await draftCount()).toBe(0);
  });

  it("keeps a draft it opened as a new symbol for the file its first save made as soon as it is made, with what that save wrote", async function () {
    // What reads the new file once it is made, as the index of the symbols'
    // text does, waits, and with it the save, which keeps the draft for the
    // file before that read: a crash then leaves it for that file, rather
    // than for gate.ink.png, which would make the symbol a second time.
    await gateAsNew();
    await nameSymbol("tower");
    await hold("readSymbol", "tower.ink.png");
    await browser.keys(["Control", "s"]);
    await browser.waitUntil(
      async () => (await symbolFiles()).includes("tower.ink.png"),
      { timeoutMsg: "the save never made tower.ink.png" },
    );
    const made = await browser.executeObsidian(async ({ app }) => {
      const { inkFile } = window.inklineTest;
      // Past the hold, which is on the vault's reads.
      const bytes = await app.vault.adapter.readBinary("tower.ink.png");
      return inkFile.fingerprintOf(new Uint8Array(bytes));
    });
    await browser.waitUntil(
      async () => {
        const target = await draftKeptFor();
        const [prints] = await storedPrints();
        return (
          JSON.stringify(target) ===
            JSON.stringify({ kind: "file", path: "tower.ink.png" }) &&
          prints?.fingerprint === made
        );
      },
      { timeoutMsg: "the draft was never kept for the file made" },
    );
    await letGo();
    await waitForStatus("Saved");
    expect(await symbolFiles()).toEqual(["gate.ink.png", "tower.ink.png"]);
    expect(await draftCount()).toBe(0);
  });

  it("lists a draft whose file was deleted, and saves it at the file's path", async function () {
    await createSymbol("Runes/tower.ink.png");
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.create("Uses.md", "The tower: ![[tower.ink.png]]\n");
    });
    await draftThenStop("Runes/tower.ink.png");
    await browser.executeObsidian(async ({ app }) => {
      const file = app.vault.getFileByPath("Runes/tower.ink.png");
      if (file === null) throw new Error("no Runes/tower.ink.png");
      await app.fileManager.trashFile(file);
    });
    await restart();
    await browser.executeObsidianCommand("inkline:recover-drafts");
    const rows = await listedRows();
    await saveScreenshot("draft-recovery-list");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.text).toMatch(
      /^towerRunesKept .+\. Its file was deleted or moved: opens its unsaved changes as a new ink\.$/,
    );
    // A picture of the two strokes, as the first save would draw them, as
    // tall as a note's line of Obsidian's default 16-pixel text and as wide
    // as the drawing at that height, as every list shows a symbol, and no
    // taller than a row needs at the largest Ink size on a screen of up to
    // three device pixels to each (capped at a symbol's own 192-pixel height),
    // nor more than four times as wide.
    const { largest, nativeHeight } = await browser.execute(() => ({
      largest: window.inklineTest.settings.symbolScaleRange.max,
      nativeHeight: window.inklineTest.record.imageHeight,
    }));
    const tallest = Math.min(nativeHeight, (3 * 1.5 * 16 * largest) / 100);
    const picture = rows[0];
    if (picture === undefined) throw new Error("no draft listed");
    expect(picture.picture).toBeGreaterThan(0);
    expect(picture.picture).toBeLessThanOrEqual(4 * tallest);
    expect(picture.height).toBe(tallest);
    expect(Math.abs(picture.box.height - 24)).toBeLessThan(0.5);
    expect(
      Math.abs(picture.box.width - (24 * picture.picture) / picture.height),
    ).toBeLessThan(1);
    await browser.keys(["Enter"]);
    await browser.waitUntil(
      async () => (await topButton("Open as new ink")) !== undefined,
      { timeoutMsg: "no question about the draft" },
    );
    await saveScreenshot("draft-recovery-question-gone");
    const question = await topText();
    expect(question).toContain(
      "tower.ink.png is no longer in the vault, but Inkline kept unsaved changes to it from",
    );
    expect(question).toContain("They can open as a new ink, saved in Runes.");
    await clickTop("Open as new ink");
    await waitForEditor();
    expect((await nameField()).value).toBe("tower");
    await saveScreenshot("draft-recovery-editor");
    // While its editor is open, the draft is that editor's, and not listed.
    await browser.executeObsidianCommand("inkline:recover-drafts");
    await nothingListed();
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    expect(await symbolFiles()).toEqual(["Runes/tower.ink.png"]);
    expect(await strokeCount("Runes/tower.ink.png")).toBe(2);
    expect(await draftCount()).toBe(0);
    // The note that embeds it shows it again, unchanged.
    await browser.waitUntil(
      () =>
        browser.executeObsidian(
          ({ app }) =>
            (app.metadataCache.resolvedLinks["Uses.md"]?.[
              "Runes/tower.ink.png"
            ] ?? 0) > 0,
        ),
      { timeoutMsg: "Uses.md never linked to the new tower" },
    );
    expect(await noteOnDisk("Uses.md")).toBe("The tower: ![[tower.ink.png]]\n");
  });

  it("lists a symbol's drafts whose file opens, and opens the symbol on the one chosen", async function () {
    await createSymbol("Runes/tower.ink.png");
    // Two drafts of it, as from two editors that Obsidian closed: the older
    // with a stroke more than the file, the newer with two.
    await draftThenStop("Runes/tower.ink.png");
    await restart();
    await editFile("Runes/tower.ink.png");
    await clickTop("Not now");
    await draw(zigzag);
    await draw([
      [0.6, 0.3],
      [0.6, 0.7],
    ]);
    await browser.waitUntil(
      async () =>
        (await storedDrafts()).some((draft) => draft.strokes.length === 3),
      { timeoutMsg: "the second drawing was never kept as a draft" },
    );
    await obsidianPage.disablePlugin("inkline");
    await restart();
    expect(await draftCount()).toBe(2);
    await browser.executeObsidianCommand("inkline:recover-drafts");
    const rows = await listedRows();
    await saveScreenshot("draft-recovery-list-opens");
    const opens =
      /^towerRunesKept .+\. Opens the ink to restore its unsaved changes\.$/;
    expect(rows).toHaveLength(2);
    expect(rows[0]?.text).toMatch(opens);
    expect(rows[1]?.text).toMatch(opens);
    expect(rows[1]?.picture).toBeGreaterThan(0);
    // The older one, which opening the symbol would not offer first.
    await browser.keys(["ArrowDown"]);
    await browser.keys(["Enter"]);
    await waitForEditor();
    await clickTop("Restore");
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    expect(await strokeCount("Runes/tower.ink.png")).toBe(2);
    // The newer one is still kept, and listed.
    expect(await draftCount()).toBe(1);
    expect((await storedDrafts())[0]?.strokes).toHaveLength(3);
    await browser.executeObsidianCommand("inkline:recover-drafts");
    expect(await listedRows()).toHaveLength(1);
    await browser.keys(["Escape"]);
  });

  it("asks about a listed symbol's draft as a new symbol when its file goes while the list is open", async function () {
    await createSymbol("gate.ink.png");
    await draftThenStop("gate.ink.png");
    await restart();
    await browser.executeObsidianCommand("inkline:recover-drafts");
    expect((await listedRows())[0]?.text).toMatch(/Opens the ink/);
    await browser.executeObsidian(async ({ app }) => {
      const file = app.vault.getFileByPath("gate.ink.png");
      if (file === null) throw new Error("no gate.ink.png");
      await app.vault.delete(file);
    });
    await browser.keys(["Enter"]);
    await browser.waitUntil(
      async () => (await topButton("Open as new ink")) !== undefined,
      { timeoutMsg: "no question about the draft" },
    );
    expect(await topText()).toContain("gate.ink.png is no longer in the vault");
    await clickTop("Not now");
    expect(await editorOpen()).toBe(false);
    expect(await draftCount()).toBe(1);
  });

  it("lists a draft whose file a newer Inkline saved, and keeps it", async function () {
    await createSymbol("gate.ink.png");
    await draftThenStop("gate.ink.png");
    // Saved meanwhile by a later Inkline, in a format this one does not read.
    await browser.executeObsidian(async ({ app }) => {
      const { canvas, inkFile, png } = window.inklineTest;
      const pixels = new Uint8ClampedArray(48 * 192 * 4);
      for (let at = 3; at < pixels.length; at += 4) pixels[at] = 200;
      const image = await canvas.encodePixels({
        width: 48,
        height: 192,
        data: pixels,
      });
      const [header, ...rest] = png.readChunks(image);
      if (header === undefined) throw new Error("no header");
      const bytes = png.writeChunks([
        header,
        {
          type: inkFile.recordChunkType,
          data: Uint8Array.from([0, 0, 0, 2]),
        },
        ...rest,
      ]);
      const file = app.vault.getFileByPath("gate.ink.png");
      if (file === null) throw new Error("no gate.ink.png");
      await app.vault.modifyBinary(file, bytes.slice().buffer);
    });
    await restart();
    await browser.executeObsidianCommand("inkline:recover-drafts");
    const rows = await listedRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.text).toMatch(
      /^gateTop folderKept .+\. Its file is from a newer version of Inkline: update Inkline, then open it to restore its unsaved changes\.$/,
    );
    await browser.keys(["Enter"]);
    await waitForNotice(
      "gate.ink.png was saved by a newer version of Inkline. Update Inkline to edit it.",
    );
    expect(await editorOpen()).toBe(false);
    expect(await draftCount()).toBe(1);
  });

  it("keeps a draft offered for later, and discards it from the list", async function () {
    await createSymbol("gate.ink.png");
    await draftThenStop("gate.ink.png");
    await browser.executeObsidian(async ({ app }) => {
      const file = app.vault.getFileByPath("gate.ink.png");
      if (file === null) throw new Error("no gate.ink.png");
      await app.vault.modifyBinary(file, new ArrayBuffer(8));
    });
    await restart();
    await tryToEdit("gate.ink.png");
    await clickTop("Not now");
    expect(await editorOpen()).toBe(false);
    expect(await draftCount()).toBe(1);
    await browser.executeObsidianCommand("inkline:recover-drafts");
    const rows = await listedRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.text).toMatch(
      /^gateTop folderKept .+\. Its file does not open: not a PNG file\. Opens its unsaved changes as a new ink\.$/,
    );
    await browser.keys(["Enter"]);
    await clickTop("Discard");
    await browser.waitUntil(async () => (await draftCount()) === 0, {
      timeoutMsg: "the draft was not discarded",
    });
    expect(await editorOpen()).toBe(false);
    expect(await bytesOfFile("gate.ink.png")).toEqual(new Array(8).fill(0));
    await browser.executeObsidianCommand("inkline:recover-drafts");
    await nothingListed();
  });

  it("lists no draft of a later layout, and leaves it as it is", async function () {
    const later = JSON.stringify({
      version: 3,
      id: "later",
      target: { kind: "file", path: "Gone/later.ink.png" },
      savedAt: Date.now(),
      pages: [{ strokes: [[16, 32]] }],
    });
    await browser.executeObsidian(({ app }, text) => {
      app.saveLocalStorage("inkline-draft:later", text);
      app.saveLocalStorage("inkline-drafts", ["later"]);
    }, later);
    await browser.executeObsidianCommand("inkline:recover-drafts");
    await browser.$(".prompt .suggestion-empty").waitForExist();
    await saveScreenshot("draft-recovery-list-empty");
    // Still there after longer than a notice shows, which said this before.
    await browser.pause(6000);
    await nothingListed();
    expect(
      await browser.executeObsidian(({ app }): unknown[] => [
        app.loadLocalStorage("inkline-draft:later"),
        app.loadLocalStorage("inkline-drafts"),
      ]),
    ).toEqual([later, ["later"]]);
  });

  /** Moves the note at `path` to the vault's trash. */
  async function trash(path: string): Promise<void> {
    await browser.executeObsidian(async ({ app }, file) => {
      const note = app.vault.getFileByPath(file);
      if (note === null) throw new Error(`no ${file}`);
      await app.fileManager.trashFile(note);
    }, path);
  }

  /** Chooses the only draft listed, and opens it as a new symbol. */
  async function openListed(): Promise<string> {
    await browser.keys(["Enter"]);
    await browser.waitUntil(
      async () => (await topButton("Open as new ink")) !== undefined,
      { timeoutMsg: "no question about the draft" },
    );
    const question = await topText();
    await clickTop("Open as new ink");
    await waitForEditor();
    return question;
  }

  it("lists a new symbol's draft whose note was deleted, and saves it where new symbols go, inserted nowhere", async function () {
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.create("Doomed.md", "The gate HERE opens.\n");
    });
    await openAtMarker("Doomed.md", "HERE");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await draw(zigzag);
    await browser.waitUntil(async () => (await storedDrafts()).length === 1, {
      timeoutMsg: "the drawing was never kept as a draft",
    });
    await obsidianPage.disablePlugin("inkline");
    await trash("Doomed.md");
    await restart();
    await browser.executeObsidianCommand("inkline:recover-drafts");
    const rows = await listedRows();
    await saveScreenshot("draft-recovery-list-new");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.text).toMatch(
      /^New inkStarted in Doomed\.mdKept .+\. Its note was deleted or moved: opens the unsaved drawing as a new ink, inserted in no note\.$/,
    );
    expect(rows[0]?.picture).toBeGreaterThan(0);
    const question = await openListed();
    expect(question).toContain(
      "Doomed, the note a new ink was started in, is no longer in the vault, but Inkline kept its unsaved drawing from",
    );
    expect(question).toContain(
      "It can open as a new ink, saved where new inks go, and inserted in no note. Once it is saved, run Inkline: Insert existing ink with the cursor where you want it.",
    );
    expect((await nameField()).value).toBe("");
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    // The test vault puts new attachments at its top.
    expect(await symbolFiles()).toEqual(["001.ink.png"]);
    expect(await strokeCount("001.ink.png")).toBe(1);
    expect(await draftCount()).toBe(0);
    expect(await noteOnDisk("Editor.md")).not.toContain("001.ink.png");
    expect(await noteOnDisk("Welcome.md")).not.toContain("001.ink.png");
  });

  it("lists a new symbol's draft whose note is there, and opens it as a new symbol inserted nowhere", async function () {
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.create("Kept.md", "The gate HERE opens.\n");
    });
    await openAtMarker("Kept.md", "HERE");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await draw(zigzag);
    await browser.waitUntil(async () => (await storedDrafts()).length === 1, {
      timeoutMsg: "the drawing was never kept as a draft",
    });
    // As when Obsidian closes with the editor open.
    await obsidianPage.disablePlugin("inkline");
    await restart();
    await browser.executeObsidianCommand("inkline:recover-drafts");
    const rows = await listedRows();
    await saveScreenshot("draft-recovery-list-new-in-note");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.text).toMatch(
      /^New inkStarted in Kept\.mdKept .+\. Opens the unsaved drawing as a new ink, inserted in no note\.$/,
    );
    expect(rows[0]?.picture).toBeGreaterThan(0);
    await browser.keys(["Enter"]);
    await browser.waitUntil(
      async () => (await topButton("Open as new ink")) !== undefined,
      { timeoutMsg: "no question about the draft" },
    );
    await saveScreenshot("draft-recovery-question-new-in-note");
    const question = await topText();
    expect(question).toContain(
      "Inkline kept the unsaved drawing of a new ink started in Kept, from",
    );
    expect(question).toContain(
      "It can open as a new ink, saved where new inks go, and inserted in no note. Once it is saved, run Inkline: Insert existing ink with the cursor where you want it.",
    );
    await clickTop("Open as new ink");
    await waitForEditor();
    await waitForStatus("Opened the unsaved drawing as a new ink");
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    // The test vault puts new attachments at its top.
    expect(await symbolFiles()).toEqual(["001.ink.png"]);
    expect(await strokeCount("001.ink.png")).toBe(1);
    expect(await draftCount()).toBe(0);
    // As the marker left it, with the cursor between the spaces.
    expect(await noteOnDisk("Kept.md")).toBe("The gate  opens.\n");
  });

  /**
   * Leaves a new symbol's draft whose first save made 001.ink.png but could
   * not insert it, with one stroke more than that file, and whose note is
   * gone, with Inkline on again.
   */
  async function newDraftWithItsFile(): Promise<void> {
    try {
      await failInsertion();
      await draw([
        [0.6, 0.3],
        [0.6, 0.7],
      ]);
      await browser.waitUntil(
        async () =>
          (await storedDrafts()).some((draft) => draft.strokes.length === 2),
        { timeoutMsg: "the second stroke was never kept as a draft" },
      );
      await obsidianPage.disablePlugin("inkline");
    } finally {
      await unlockNotes();
    }
    await trash("Editor.md");
  }

  it("writes over the file a new symbol's first save made, as restoring it in its note would", async function () {
    await newDraftWithItsFile();
    await restart();
    expect(await strokeCount("001.ink.png")).toBe(1);
    await browser.executeObsidianCommand("inkline:recover-drafts");
    const rows = await listedRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.text).toMatch(
      /^001Started in Editor\.mdKept .+\. Its note was deleted or moved: opens the unsaved drawing as a new ink, inserted in no note\.$/,
    );
    const question = await openListed();
    expect(question).toContain(
      "It can open as a new ink, saved in the vault's top folder and inserted in no note. Its first save made 001.ink.png: saving writes over that file if nothing changed it since, and otherwise makes another beside it.",
    );
    expect(await nameField()).toEqual({
      value: "",
      placeholder:
        "New ink: name it, or leave it to keep the name 001 if its file is unchanged",
    });
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    expect(await symbolFiles()).toEqual(["001.ink.png"]);
    expect(await strokeCount("001.ink.png")).toBe(2);
    expect(await draftCount()).toBe(0);
  });

  it("asks before writing over that file when notes use it more than once, closing too", async function () {
    await newDraftWithItsFile();
    await embedTheFile(2);
    await restart();
    const before = await bytesOfFile("001.ink.png");
    await browser.executeObsidianCommand("inkline:recover-drafts");
    await listedRows();
    await openListed();
    await browser.keys(["Control", "Enter"]);
    await waitForTop("Replace");
    expect(await topText()).toContain("Change 001 everywhere?");
    expect(await topText()).toContain("001 is used 2 times, in 1 note.");
    await clickTop("Keep editing");
    await waitForStatus("Not saved: kept editing");
    expect(await editorOpen()).toBe(true);
    expect(await bytesOfFile("001.ink.png")).toEqual(before);
    // The draft is still the new ink's, rather than the file's.
    expect(await draftKeptFor()).toMatchObject({
      kind: "new",
      file: { path: "001.ink.png" },
    });
    // Save in the question before closing asks as well.
    await browser.keys(["Escape"]);
    await clickTop("Save");
    await clickTop("Replace");
    await waitClosed();
    expect(await symbolFiles()).toEqual(["001.ink.png"]);
    expect(await strokeCount("001.ink.png")).toBe(2);
    expect(await draftCount()).toBe(0);
  });

  it("leaves that file to a later save while the name typed is refused, though the drawing is undone", async function () {
    await newDraftWithItsFile();
    await embedTheFile(2);
    await createSymbol("taken.ink.png");
    await restart();
    const before = await bytesOfFile("001.ink.png");
    await browser.executeObsidianCommand("inkline:recover-drafts");
    await listedRows();
    await openListed();
    await nameSymbol("taken");
    await browser.keys(["Control", "s"]);
    await waitForStatus("already has an ink named taken");
    await browser.$('[data-inkline-button="undo"]').click();
    await nameSymbol("001");
    await browser.keys(["Control", "s"]);
    await waitForStatus(nothingDrawn);
    expect(await bytesOfFile("001.ink.png")).toEqual(before);
    expect(await symbolFiles()).toEqual(["001.ink.png", "taken.ink.png"]);
  });

  it("leaves the file a new symbol's first save made once it changed, and saves another beside it", async function () {
    await newDraftWithItsFile();
    // Changed since, as by its own editor or sync: three strokes of its own.
    await createSymbol("Other/001.ink.png", [200, 800, 1400]);
    await browser.executeObsidian(async ({ app }) => {
      const source = app.vault.getFileByPath("Other/001.ink.png");
      const file = app.vault.getFileByPath("001.ink.png");
      if (source === null || file === null) throw new Error("no file");
      await app.vault.modifyBinary(file, await app.vault.readBinary(source));
      await app.vault.delete(source);
    });
    const changed = await bytesOfFile("001.ink.png");
    await restart();
    await browser.executeObsidianCommand("inkline:recover-drafts");
    await listedRows();
    await openListed();
    // The field cannot know yet that the save will leave the file, so it says
    // what an empty name keeps only on that condition.
    expect((await nameField()).placeholder).toBe(
      "New ink: name it, or leave it to keep the name 001 if its file is unchanged",
    );
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    expect(await symbolFiles()).toEqual(["001.ink.png", "002.ink.png"]);
    expect(await bytesOfFile("001.ink.png")).toEqual(changed);
    expect(await strokeCount("002.ink.png")).toBe(2);
    expect(await draftCount()).toBe(0);
  });

  /**
   * The drafts in the vault's local storage, as stored, which needs no
   * Inkline: the list of their ids and each one's entry, by key, without the
   * base layers they keep.
   */
  async function draftsAsStored(): Promise<[string, unknown][]> {
    return browser.executeObsidian(({ app }) => {
      const ids: unknown = app.loadLocalStorage("inkline-drafts");
      const keys = Array.isArray(ids)
        ? ids
            .filter((id): id is string => typeof id === "string")
            .map((id) => `inkline-draft:${id}`)
        : [];
      return ["inkline-drafts", ...keys].map((key): [string, unknown] => [
        key,
        app.loadLocalStorage(key),
      ]);
    });
  }

  it("keeps a new symbol's draft for the file its first save made as soon as a save takes that file over, before writing it", async function () {
    // #502: the save wrote over the file with the draft still naming what the
    // file held before, so that if Obsidian stopped during the write, the file
    // held the drawing, the draft no longer matched it, and opening the draft
    // as a new symbol again made the symbol a second time.
    await newDraftWithItsFile();
    await restart();
    await browser.executeObsidianCommand("inkline:recover-drafts");
    await listedRows();
    await openListed();
    const held = await browser.executeObsidian(async ({ app }) => {
      const { inkFile } = window.inklineTest;
      const bytes = await app.vault.adapter.readBinary("001.ink.png");
      return inkFile.fingerprintOf(new Uint8Array(bytes));
    });
    await hold("write", "001.ink.png");
    await browser.keys(["Control", "s"]);
    await waitForHeld();
    // As a crash during the write would leave it: the file's draft, with what
    // the file holds until the write ends.
    expect(await draftKeptFor()).toEqual({ kind: "file", path: "001.ink.png" });
    expect((await storedPrints())[0]?.fingerprint).toBe(held);
    const kept = await draftsAsStored();
    await letGo();
    await waitForStatus("Saved");
    await browser.keys(["Escape"]);
    await waitClosed();
    expect(await strokeCount("001.ink.png")).toBe(2);
    // Obsidian stops as the write ends: the file holds the drawing, and local
    // storage the draft kept before it, which is the file's, with the strokes
    // where they were before the save moved them across. It brings back
    // nothing the file lacks (#508), so the list leaves it out, where a new
    // symbol's draft would be listed, and opening the symbol drops it without
    // asking, which makes no other file.
    await obsidianPage.disablePlugin("inkline");
    await browser.executeObsidian(({ app }, stored) => {
      for (const [key, value] of stored) app.saveLocalStorage(key, value);
    }, kept);
    await restart();
    expect(await draftCount()).toBe(1);
    const [draft] = await storedDrafts();
    const record = JSON.parse(await recordOf("001.ink.png")) as {
      strokes: { points: number[] }[];
    };
    expect(draft?.strokes.map(({ points }) => points[0])).not.toEqual(
      record.strokes.map(({ points }) => points[0]),
    );
    await browser.executeObsidianCommand("inkline:recover-drafts");
    await nothingListed();
    await editFile("001.ink.png");
    await browser.waitUntil(async () => (await draftCount()) === 0, {
      timeoutMsg: "the draft was not dropped",
    });
    expect(await topButton("Restore")).toBeUndefined();
    await browser.keys(["Escape"]);
    await waitClosed();
    expect(await symbolFiles()).toEqual(["001.ink.png"]);
    expect(await strokeCount("001.ink.png")).toBe(2);
  });

  /** Writes `bytes` over the file at `path`, as sync or a backup would. */
  async function putBack(
    path: string,
    bytes: readonly number[],
  ): Promise<void> {
    await browser.executeObsidian(
      async ({ app }, file, data) => {
        const found = app.vault.getFileByPath(file);
        if (found === null) throw new Error(`no ${file}`);
        await app.vault.modifyBinary(found, Uint8Array.from(data).buffer);
      },
      path,
      [...bytes],
    );
  }

  /**
   * A picture drawn over, whose draft relies on the file for its base layer,
   * the file cut short as by a crash, and the draft opened as a new symbol,
   * whose editor's own draft has taken its place. Returns the file as it was
   * whole, and what the draft found said of it.
   */
  async function pictureDraftOpenedAsNew(): Promise<{
    whole: number[];
    prints: { fingerprint: string | null; drawing: string | null };
  }> {
    await browser.executeObsidian(async ({ app }) => {
      const { canvas } = window.inklineTest;
      const data = new Uint8ClampedArray(24 * 24 * 4);
      for (let index = 0; index < 24 * 24; index++) data[index * 4 + 3] = 255;
      const bytes = await canvas.encodePixels({ width: 24, height: 24, data });
      await app.vault.createFolder("Signs");
      await app.vault.createBinary(
        "Signs/square.ink.png",
        bytes.slice().buffer,
      );
    });
    const whole = await bytesOfFile("Signs/square.ink.png");
    await draftThenStop("Signs/square.ink.png");
    const [prints] = await storedPrints();
    if (prints?.fingerprint == null || prints.drawing == null) {
      throw new Error("the draft says nothing of its file");
    }
    await putBack(
      "Signs/square.ink.png",
      whole.slice(0, Math.floor(whole.length / 2)),
    );
    await restart();
    await tryToEdit("Signs/square.ink.png");
    await clickTop("Open as new ink");
    await waitForEditor();
    await browser.waitUntil(async () => {
      const drafts = await storedDrafts();
      return drafts.length === 1 && drafts[0]?.base === "file";
    });
    return { whole, prints };
  }

  /**
   * With Inkline off, puts the file back whole, as from a backup, opens it,
   * restores the draft, and saves: the base layer is there, with the draft's
   * stroke, and nothing said of a save since.
   */
  async function restoredOnWholeFile(whole: readonly number[]): Promise<void> {
    await putBack("Signs/square.ink.png", whole);
    await restart();
    await editFile("Signs/square.ink.png");
    await browser.waitUntil(
      async () => (await topButton("Restore")) !== undefined,
      { timeoutMsg: "the draft was not offered" },
    );
    expect(await topText()).not.toContain("saved again since then");
    await clickTop("Restore");
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    const record = JSON.parse(await recordOf("Signs/square.ink.png")) as {
      strokes: unknown[];
      base?: unknown;
    };
    expect(record.strokes).toHaveLength(1);
    expect(record.base).toBeDefined();
    expect(await draftCount()).toBe(0);
  }

  it("keeps a draft it opens as a new symbol for its file, base layer and all, until the first save", async function () {
    const { whole, prints } = await pictureDraftOpenedAsNew();
    // The editor's own draft takes the old one's place, as that draft was,
    // with what it said of the file.
    expect((await storedDrafts())[0]?.target).toEqual({
      kind: "file",
      path: "Signs/square.ink.png",
    });
    expect(await storedPrints()).toEqual([prints]);
    // Ended without Save or Discard, as when Inkline is turned off.
    await obsidianPage.disablePlugin("inkline");
    await restoredOnWholeFile(whole);
  });

  it("keeps it so through a first save that Inkline's unloading cuts short", async function () {
    const { whole, prints } = await pictureDraftOpenedAsNew();
    // The save's first hash waits, as a large drawing's takes long, while
    // Inkline unloads, before the save has named its new file.
    await browser.execute(() => {
      const { subtle } = crypto;
      const digest = subtle.digest.bind(subtle);
      let go = (): void => undefined;
      const gate = new Promise<void>((resolve) => {
        go = resolve;
      });
      const state = { reached: 0, ended: 0 };
      Reflect.set(window, "inklineHeldDigest", state);
      Reflect.set(window, "inklineLetDigestGo", go);
      Reflect.set(window, "inklineAtEnd-digest", go);
      subtle.digest = async (algorithm, data) => {
        state.reached++;
        await gate;
        try {
          return await digest(algorithm, data);
        } finally {
          state.ended++;
        }
      };
    });
    const digests = (): Promise<{ reached: number; ended: number }> =>
      browser.execute(() => {
        const state: unknown = Reflect.get(window, "inklineHeldDigest");
        return typeof state === "object" && state !== null
          ? {
              reached: Number(Reflect.get(state, "reached")),
              ended: Number(Reflect.get(state, "ended")),
            }
          : { reached: 0, ended: 0 };
      });
    await browser.keys(["Control", "Enter"]);
    await browser.waitUntil(async () => (await digests()).reached > 0, {
      timeoutMsg: "the save never hashed",
    });
    // Kept as Inkline unloads, during the save.
    await obsidianPage.disablePlugin("inkline");
    const kept = (): Promise<unknown> =>
      browser.executeObsidian(({ app }) => {
        const { drafts } = window.inklineTest;
        return new drafts.DraftStore(app).list().map((draft) => ({
          target: draft.target,
          base: draft.base.kind,
          fingerprint: draft.fingerprint ?? null,
          drawing: draft.drawing ?? null,
        }));
      });
    const expected = [
      {
        target: { kind: "file", path: "Signs/square.ink.png" },
        base: "file",
        ...prints,
      },
    ];
    expect(await kept()).toEqual(expected);
    // And again as the save ends, stopped by the unloading.
    await browser.execute(() => {
      const go: unknown = Reflect.get(window, "inklineLetDigestGo");
      if (typeof go === "function") Reflect.apply(go, undefined, []);
    });
    await browser.waitUntil(async () => (await digests()).ended >= 2, {
      timeoutMsg: "the save never went on",
    });
    await browser.pause(500);
    expect(await kept()).toEqual(expected);
    expect(await symbolFiles()).toEqual(["Signs/square.ink.png"]);
    await restoredOnWholeFile(whole);
  });

  /**
   * Leaves a new symbol's draft that keeps its own base layer, a copy of
   * square.ink.png's picture, and a stroke, with its note, Editor.md,
   * deleted, and Inkline off. Copy from is a new symbol's.
   */
  async function keptBaseThenDelete(): Promise<void> {
    await createSquare();
    await insert();
    await browser.keys(["c"]);
    await chooseSymbol("square");
    await waitForStatus("Started from a copy of square");
    await draw(zigzag);
    await browser.waitUntil(
      async () => {
        const [draft] = await storedDrafts();
        return draft?.base === "kept" && draft.strokes.length === 1;
      },
      { timeoutMsg: "the draft never kept its base layer" },
    );
    await obsidianPage.disablePlugin("inkline");
    await trash("Editor.md");
  }

  it("brings back a base layer the draft kept itself", async function () {
    await keptBaseThenDelete();
    await restart();
    await browser.executeObsidianCommand("inkline:recover-drafts");
    const rows = await listedRows();
    expect(rows[0]?.picture).toBeGreaterThan(0);
    const question = await openListed();
    expect(question).not.toContain("base layer");
    await waitForStatus("Opened the unsaved drawing as a new ink");
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    expect(await symbolFiles()).toEqual(["001.ink.png", "square.ink.png"]);
    const record = JSON.parse(await recordOf("001.ink.png")) as {
      strokes: unknown[];
      base?: unknown;
    };
    expect(record.strokes).toHaveLength(1);
    expect(record.base).toBeDefined();
    expect(await draftCount()).toBe(0);
  });

  it("says when a base layer the draft kept cannot be read, and brings back its strokes", async function () {
    await keptBaseThenDelete();
    // Its PNG in storage keeps its chunks, and so passes every check of
    // their form, but holds image data that cannot be inflated.
    await browser.executeObsidian(({ app }) => {
      const { png, record } = window.inklineTest;
      const keys: unknown = app.loadLocalStorage("inkline-draft-bases");
      if (!Array.isArray(keys) || keys.length !== 1) throw new Error("bases");
      const key = `inkline-draft-base:${String(keys[0])}`;
      const stored: unknown = app.loadLocalStorage(key);
      if (typeof stored !== "string") throw new Error("no base layer");
      const bytes = Uint8Array.from(atob(stored), (char) => char.charCodeAt(0));
      const chunks = png.readChunks(bytes).map((chunk) =>
        chunk.type === "IDAT"
          ? {
              type: chunk.type,
              data: new Uint8Array(chunk.data.length).fill(255),
            }
          : { type: chunk.type, data: chunk.data },
      );
      app.saveLocalStorage(key, record.toBase64(png.writeChunks(chunks)));
    });
    await restart();
    await browser.executeObsidianCommand("inkline:recover-drafts");
    const rows = await listedRows();
    // Nothing to draw it with, so no picture.
    expect(rows[0]?.picture).toBe(0);
    await openListed();
    await waitForNotice(
      "The unsaved drawing's base layer cannot be read, so only its strokes came back.",
    );
    // Still kept, in case it can be read another time, until a save.
    const bases = (): Promise<unknown> =>
      browser.executeObsidian(({ app }) => {
        const keys: unknown = app.loadLocalStorage("inkline-draft-bases");
        return Array.isArray(keys) ? keys.length : 0;
      });
    expect((await storedDrafts())[0]?.base).toBe("kept");
    expect(await bases()).toBe(1);
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    expect(await bases()).toBe(0);
    const record = JSON.parse(await recordOf("001.ink.png")) as {
      strokes: unknown[];
      base?: unknown;
    };
    expect(record.strokes).toHaveLength(1);
    expect(record.base).toBeUndefined();
  });

  /**
   * Leaves a new symbol's draft that keeps its own base layer, a copy of
   * square.ink.png's picture, and whose first save made 001.ink.png, with
   * that picture and a stroke, but could not insert it; its note, Editor.md,
   * deleted, and Inkline off. Returns that file's bytes.
   */
  async function keptBaseWithItsFile(): Promise<number[]> {
    await createSquare();
    await browser.executeObsidian(({ app }) => {
      const vault = app.vault as typeof app.vault & {
        inklineProcess?: typeof app.vault.process;
      };
      vault.inklineProcess = vault.process.bind(vault);
      vault.process = () => Promise.reject(new Error("the note is locked"));
    });
    try {
      await insert();
      await browser.keys(["c"]);
      await chooseSymbol("square");
      await waitForStatus("Started from a copy of square");
      await draw(zigzag);
      await showWelcomeInstead();
      await browser.keys(["Control", "s"]);
      await waitForStatus("the note is locked");
      await browser.waitUntil(
        async () => (await storedDrafts())[0]?.base === "kept",
        { timeoutMsg: "the draft never kept its base layer" },
      );
      await obsidianPage.disablePlugin("inkline");
    } finally {
      await unlockNotes();
    }
    await trash("Editor.md");
    return bytesOfFile("001.ink.png");
  }

  it("says when the editor overtook a draft as its base layer was read, and leaves the draft and its first save's file", async function () {
    const first = await keptBaseWithItsFile();
    await restart();
    await browser.executeObsidianCommand("inkline:recover-drafts");
    await listedRows();
    // Its base layer is read once the editor is open, which waits here,
    // while the person draws and saves in the editor.
    await holdDecoding();
    await browser.keys(["Enter"]);
    await clickTop("Open as new ink");
    await waitForEditor();
    await waitForHeldDecoding();
    // Nothing is claimed until the draft is restored, so an empty name takes
    // the next number, as the field says.
    expect((await nameField()).placeholder).toBe(
      "New ink: name it, or leave it for the next number",
    );
    await draw([
      [0.6, 0.3],
      [0.6, 0.7],
    ]);
    await browser.keys(["Control", "s"]);
    await waitForStatus("Saved");
    await letDecodingGo();
    await waitForNotice(
      "The unsaved drawing was not opened, as the editor was in use while it was read. It is still kept: run Inkline: Recover drafts to open it.",
    );
    // The save took no claim on the first save's file, as the draft was not
    // restored: that file is as it was, and the save made another.
    expect(await bytesOfFile("001.ink.png")).toEqual(first);
    expect(await symbolFiles()).toEqual([
      "001.ink.png",
      "002.ink.png",
      "square.ink.png",
    ]);
    expect(await strokeCount("002.ink.png")).toBe(1);
    expect(await editorOpen()).toBe(true);
    await browser.keys(["Escape"]);
    await waitClosed();
    // The draft found is still kept, to be opened again.
    await browser.executeObsidianCommand("inkline:recover-drafts");
    expect(await listedRows()).toHaveLength(1);
    await browser.keys(["Escape"]);
  });

  it("follows a rename of the file a new symbol's first save made, while its draft is open", async function () {
    await newDraftWithItsFile();
    await restart();
    await browser.executeObsidianCommand("inkline:recover-drafts");
    await listedRows();
    await openListed();
    await browser.executeObsidian(async ({ app }) => {
      const file = app.vault.getFileByPath("001.ink.png");
      if (file === null) throw new Error("no 001.ink.png");
      await app.vault.rename(file, "gate.ink.png");
    });
    // An empty name keeps the file's name, now its new one.
    await browser.waitUntil(
      async () =>
        (await nameField()).placeholder ===
        "New ink: name it, or leave it to keep the name gate if its file is unchanged",
      { timeoutMsg: "the name field did not follow the rename" },
    );
    await browser.keys(["Control", "Enter"]);
    await waitClosed();
    expect(await symbolFiles()).toEqual(["gate.ink.png"]);
    expect(await strokeCount("gate.ink.png")).toBe(2);
    expect(await draftCount()).toBe(0);
  });

  it("closes the list and the question as it unloads, and does nothing from them after", async function () {
    await createSymbol("gate.ink.png");
    await draftThenStop("gate.ink.png");
    await trash("gate.ink.png");
    await restart();
    await browser.executeObsidianCommand("inkline:recover-drafts");
    await listedRows();
    await obsidianPage.disablePlugin("inkline");
    await browser.$(".prompt").waitForExist({ reverse: true });
    await restart();
    await browser.executeObsidianCommand("inkline:recover-drafts");
    await listedRows();
    await browser.keys(["Enter"]);
    await browser.waitUntil(
      async () => (await topButton("Open as new ink")) !== undefined,
    );
    // The button, kept to be clicked once the question has gone.
    await browser.execute(() => {
      const button = [...document.querySelectorAll("button")].find(
        (each) => each.textContent === "Open as new ink",
      );
      Reflect.set(window, "inklineAnswer", button);
    });
    await obsidianPage.disablePlugin("inkline");
    await browser.waitUntil(
      async () => (await topButton("Open as new ink")) === undefined,
      { timeoutMsg: "the question stayed open" },
    );
    await browser.execute(() => {
      const button: unknown = Reflect.get(window, "inklineAnswer");
      if (!(button instanceof HTMLButtonElement)) throw new Error("no button");
      button.click();
    });
    await browser.pause(300);
    expect(await editorOpen()).toBe(false);
    expect(await draftCount()).toBe(1);
    // Kept, and no longer held: listed again once Inkline is back.
    await restart();
    await browser.executeObsidianCommand("inkline:recover-drafts");
    expect(await listedRows()).toHaveLength(1);
    await browser.keys(["Escape"]);
  });

  it("says in a notice, rather than asking, when another window opened while the symbol was read", async function () {
    await createSymbol("gate.ink.png");
    await draftThenStop("gate.ink.png");
    await putBack("gate.ink.png", new Array<number>(8).fill(0));
    await restart();
    await delayVault("readBinary", 1000);
    await browser.executeObsidian(({ app, plugins }) => {
      const file = app.vault.getFileByPath("gate.ink.png");
      if (file === null) throw new Error("no gate.ink.png");
      void plugins.inkline.editSymbol(file, "modal");
    });
    await browser.executeObsidianCommand("command-palette:open");
    await browser.$(".prompt-input").waitForDisplayed();
    await waitForNotice(
      "Unsaved changes to it are kept as a draft. To get them back, run Inkline: Recover drafts from the command palette.",
    );
    expect(await topButton("Open as new ink")).toBeUndefined();
    await browser.keys(["Escape"]);
    expect(await editorOpen()).toBe(false);
    expect(await draftCount()).toBe(1);
  });
});
