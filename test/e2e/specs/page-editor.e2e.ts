import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";
import { loadModules } from "../support/browser.ts";
import {
  clickTop,
  topText,
  waitForNotice,
  waitForTop,
} from "../support/dialogs.ts";
import { storedDrafts } from "../support/editor.ts";
import { strokeCount, zigzag } from "../support/editing.ts";
import { editorName, pageOpen } from "../support/menus.ts";
import { openAtMarker } from "../support/notes.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { setSetting } from "../support/settings.ts";
import { startOver } from "../support/start-over.ts";
import {
  createSquare,
  createSymbol,
  recordOf,
  symbolFiles,
} from "../support/vault-files.ts";

/** The full editor's view type. */
const pageType = "inkline-ink-editor";

/**
 * Opens the ink at `path` as Edit ink does, in the editor that `mode` names,
 * or else the one Default editor mode chooses.
 */
async function openInk(path: string, mode?: "tab" | "modal"): Promise<void> {
  await browser.executeObsidian(
    async ({ app, plugins }, filePath, chosen) => {
      const file = app.vault.getFileByPath(filePath);
      if (file === null) throw new Error(`no ${filePath}`);
      await plugins.inkline.editSymbol(file, chosen ?? undefined);
    },
    path,
    mode ?? null,
  );
}

/**
 * The names of the inks the full editors show, in the order of their tabs.
 * These helpers read a name field's `value` rather than test it with
 * `instanceof`: in a popout window, its elements can come from another
 * window's realm, which `instanceof` does not recognize.
 */
async function pages(): Promise<string[]> {
  return browser.executeObsidian(
    ({ app }, type) =>
      app.workspace.getLeavesOfType(type).map((leaf) => {
        const field = leaf.view.containerEl.querySelector(".inkline-name");
        return String(field === null ? "" : Reflect.get(field, "value"));
      }),
    pageType,
  );
}

/** The name of the ink the active tab's full editor shows, or "". */
async function activePage(): Promise<string> {
  return browser.executeObsidian(({ app }, type) => {
    const view = app.workspace.getMostRecentLeaf()?.view;
    if (view?.getViewType() !== type) return "";
    const field = view.containerEl.querySelector(".inkline-name");
    return String(field === null ? "" : Reflect.get(field, "value"));
  }, pageType);
}

/**
 * The selector of the full editor on the ink `name`, once it has loaded and
 * drawn, which marks it for the selector.
 */
async function page(name: string): Promise<string> {
  const selector = `[data-inkline-test-page="${name}"]`;
  await browser.waitUntil(
    () =>
      browser.execute(
        (wanted, type) => {
          for (const content of document.querySelectorAll(
            `.workspace-leaf-content[data-type="${type}"]`,
          )) {
            const field = content.querySelector(".inkline-name");
            if (field === null || Reflect.get(field, "value") !== wanted) {
              continue;
            }
            content.setAttribute("data-inkline-test-page", wanted);
            return content.querySelector(".inkline-surface") !== null;
          }
          return false;
        },
        name,
        pageType,
      ),
    { timeoutMsg: `no full editor on ${name}` },
  );
  return selector;
}

/** Makes the tab of the full editor on `name` the active one. */
async function activate(name: string): Promise<void> {
  await browser.executeObsidian(
    ({ app }, wanted, type) => {
      const leaf = app.workspace.getLeavesOfType(type).find((candidate) => {
        const field = candidate.view.containerEl.querySelector(".inkline-name");
        return field !== null && Reflect.get(field, "value") === wanted;
      });
      if (leaf === undefined) throw new Error(`no full editor on ${wanted}`);
      app.workspace.setActiveLeaf(leaf, { focus: true });
    },
    name,
    pageType,
  );
  await browser.waitUntil(async () => (await activePage()) === name);
}

/** Draws through `points` in the full editor on `name`, as `draw` does. */
async function drawIn(
  name: string,
  points: readonly (readonly [number, number])[],
): Promise<void> {
  const canvas = browser.$(`${await page(name)} .inkline-surface`);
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

/** Whether `button` shows itself pressed in the full editor on `name`. */
async function pressedIn(name: string, button: string): Promise<string | null> {
  return browser
    .$(`${await page(name)} [data-inkline-button="${button}"]`)
    .getAttribute("aria-pressed");
}

/** What the status line of the full editor on `name` says. */
async function statusOf(name: string): Promise<string> {
  return browser.$(`${await page(name)} .inkline-status`).getText();
}

/** The strokes of the draft kept for the ink at `path`, or -1 for none. */
async function draftStrokes(path: string): Promise<number> {
  const draft = (await storedDrafts()).find(
    ({ target }) =>
      typeof target === "object" &&
      target !== null &&
      Reflect.get(target, "path") === path,
  );
  return draft?.strokes.length ?? -1;
}

/** Closes the tab of the full editor on `name`, as its close button does. */
async function closePage(name: string): Promise<void> {
  await browser.executeObsidian(
    ({ app }, wanted, type) => {
      for (const leaf of app.workspace.getLeavesOfType(type)) {
        const field = leaf.view.containerEl.querySelector(".inkline-name");
        if (field !== null && Reflect.get(field, "value") === wanted) {
          leaf.detach();
        }
      }
    },
    name,
    pageType,
  );
  await browser.waitUntil(async () => !(await pages()).includes(name));
}

/**
 * Opens `one` and `two` in full editors side by side: `two` in a split to the
 * right of `one`, so that both show at once.
 */
async function openSideBySide(): Promise<void> {
  await openInk("one.ink.png");
  await page("one");
  await browser.executeObsidian(({ app }) => {
    const leaf = app.workspace.getLeaf("split", "vertical");
    app.workspace.setActiveLeaf(leaf, { focus: true });
  });
  await openInk("two.ink.png");
  await page("two");
}

describe("The full editor", function () {
  before(async function () {
    await loadModules();
  });

  beforeEach(async function () {
    await startOver();
    await setSetting("editorMode", "tab");
    await createSymbol("one.ink.png", [400]);
    await createSymbol("two.ink.png", [200, 800]);
  });

  it("opens Edit ink in a tab by default, and in the quick editor as the setting chooses", async function () {
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.create(
        "Uses.md",
        "A ![[one.ink.png]] HERE in a note, and THERE.\n",
      );
    });
    await openAtMarker("Uses.md", "HERE");
    // The cursor on the embed's text, where the command edits it.
    await browser.executeObsidian(({ app, obsidian }) => {
      const editor = app.workspace.getActiveViewOfType(
        obsidian.MarkdownView,
      )?.editor;
      if (editor === undefined) throw new Error("no editor");
      editor.setCursor(editor.offsetToPos(editor.getValue().indexOf("one.")));
    });
    await browser.executeObsidianCommand("inkline:edit-symbol-at-cursor");
    expect(await editorName()).toBe("one");
    expect(await pages()).toEqual(["one"]);
    expect(await activePage()).toBe("one");
    await saveScreenshot("page-editor-tab");
    await closePage("one");
    await setSetting("editorMode", "modal");
    await openAtMarker("Uses.md", "THERE");
    await browser.executeObsidian(({ app, obsidian }) => {
      const editor = app.workspace.getActiveViewOfType(
        obsidian.MarkdownView,
      )?.editor;
      if (editor === undefined) throw new Error("no editor");
      editor.setCursor(editor.offsetToPos(editor.getValue().indexOf("one.")));
    });
    await browser.executeObsidianCommand("inkline:edit-symbol-at-cursor");
    expect(await editorName()).toBe("one");
    expect(await pageOpen()).toBe(false);
    expect(
      await browser.execute(
        () => document.querySelector(".modal.inkline-editor") !== null,
      ),
    ).toBe(true);
    await browser.keys(["Escape"]);
    await browser.$(".inkline-editor").waitForExist({ reverse: true });
  });

  it("keeps keys, saving, drafts, and closing to each of two full editors", async function () {
    await openSideBySide();
    await saveScreenshot("page-editor-side-by-side");
    // Each draws in its own drawing.
    await drawIn("one", zigzag);
    await drawIn("two", zigzag);
    await browser.waitUntil(
      async () =>
        (await draftStrokes("one.ink.png")) === 2 &&
        (await draftStrokes("two.ink.png")) === 3,
      { timeoutMsg: "each editor did not keep its own draft" },
    );
    // A key goes to the active tab's editor alone.
    await activate("one");
    await browser.keys("e");
    await browser.waitUntil(
      async () => (await pressedIn("one", "erase")) === "true",
    );
    expect(await pressedIn("two", "erase")).toBe("false");
    // Undo takes back one's stroke, and leaves two's.
    await browser.keys(["Control", "z"]);
    await browser.waitUntil(
      async () => (await draftStrokes("one.ink.png")) === -1,
    );
    expect(await draftStrokes("two.ink.png")).toBe(3);
    await browser.keys(["Control", "y"]);
    await browser.waitUntil(
      async () => (await draftStrokes("one.ink.png")) === 2,
    );
    // Save saves one, and stays open: two's file and draft are as they were.
    await browser.keys(["Control", "Enter"]);
    await browser.waitUntil(async () =>
      (await statusOf("one")).includes("Saved"),
    );
    expect(await strokeCount("one.ink.png")).toBe(2);
    expect(await strokeCount("two.ink.png")).toBe(2);
    expect(await pages()).toEqual(["one", "two"]);
    expect(await draftStrokes("one.ink.png")).toBe(-1);
    expect(await draftStrokes("two.ink.png")).toBe(3);
    // Esc closes neither.
    await browser.keys(["Escape"]);
    await browser.pause(300);
    expect(await pages()).toEqual(["one", "two"]);
    // Closing two keeps its draft, and leaves one open as it was.
    await closePage("two");
    expect(await draftStrokes("two.ink.png")).toBe(3);
    expect(await strokeCount("two.ink.png")).toBe(2);
    expect(await pages()).toEqual(["one"]);
    await activate("one");
    await drawIn("one", [
      [0.3, 0.5],
      [0.35, 0.5],
    ]);
    await browser.waitUntil(
      async () => (await draftStrokes("one.ink.png")) === 3,
    );
  });

  it("saves its ink with Next, asking first for one used twice, and starts a new ink in its folder in the same tab", async function () {
    await createSymbol("Signs/three.ink.png", [400]);
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.create(
        "Uses.md",
        "One ![[three.ink.png]] and two ![[three.ink.png]].\n",
      );
    });
    await browser.waitUntil(() =>
      browser.executeObsidian(
        ({ app }) =>
          app.metadataCache.resolvedLinks["Uses.md"]?.[
            "Signs/three.ink.png"
          ] === 2,
      ),
    );
    await openInk("Signs/three.ink.png");
    const three = await page("three");
    await drawIn("three", [
      [0.6, 0.5],
      [0.7, 0.5],
    ]);
    await browser.keys("e");
    await browser.$(`${three} [data-inkline-button="next"]`).click();
    await waitForTop("Replace");
    expect(await topText()).toContain("Change three everywhere?");
    expect(await topText()).toContain("three is used 2 times, in 1 note.");
    // Nothing is written before the answer.
    expect(await strokeCount("Signs/three.ink.png")).toBe(1);
    await clickTop("Replace");
    // The same tab, now on a new ink with the same tools, which goes in the
    // folder of the one saved.
    const blank = await page("");
    expect(await strokeCount("Signs/three.ink.png")).toBe(2);
    expect(await draftStrokes("Signs/three.ink.png")).toBe(-1);
    const tab = await browser.executeObsidian(({ app }, type) => {
      const leaves = app.workspace.getLeavesOfType(type);
      return leaves.map((leaf) => ({
        title: leaf.getDisplayText(),
        state: leaf.getViewState().state ?? {},
      }));
    }, pageType);
    expect(tab).toHaveLength(1);
    expect(tab[0]?.title).toBe("New ink");
    expect(tab[0]?.state).toMatchObject({ new: { note: "", folder: "Signs" } });
    expect(await pressedIn("", "erase")).toBe("true");
    expect(await browser.$(`${blank} .inkline-status`).getText()).toBe("");
    await browser.keys("d");
    await drawIn("", [
      [0.3, 0.3],
      [0.4, 0.6],
    ]);
    await browser.keys(["Control", "Enter"]);
    await browser.waitUntil(async () =>
      (await symbolFiles()).includes("Signs/001.ink.png"),
    );
    expect(await strokeCount("Signs/001.ink.png")).toBe(1);
    expect(await strokeCount("Signs/three.ink.png")).toBe(2);
  });

  it("brings an ink open already forward, with its drawing and Undo", async function () {
    await openSideBySide();
    await drawIn("one", zigzag);
    await browser.waitUntil(
      async () => (await draftStrokes("one.ink.png")) === 2,
    );
    await activate("two");
    // Opening it again, in either editor, comes back to its tab.
    await openInk("one.ink.png");
    await browser.waitUntil(async () => (await activePage()) === "one");
    await openInk("one.ink.png", "modal");
    await browser.pause(300);
    expect(await pages()).toEqual(["one", "two"]);
    expect(await activePage()).toBe("one");
    expect(
      await browser.execute(
        () => document.querySelector(".modal.inkline-editor") === null,
      ),
    ).toBe(true);
    // Its Undo history is there: the stroke drawn before goes.
    await browser.keys(["Control", "z"]);
    await browser.waitUntil(
      async () => (await draftStrokes("one.ink.png")) === -1,
    );
  });

  it("offers a closed tab's drawing back, and in Recover drafts", async function () {
    await openInk("one.ink.png");
    await drawIn("one", zigzag);
    await browser.waitUntil(
      async () => (await draftStrokes("one.ink.png")) === 2,
    );
    await closePage("one");
    expect(await strokeCount("one.ink.png")).toBe(1);
    await browser.executeObsidianCommand("inkline:recover-drafts");
    await browser.waitUntil(
      async () =>
        (await browser.$$(".prompt .inkline-suggestion").length) === 1,
      { timeoutMsg: "the closed tab's draft was not listed" },
    );
    await saveScreenshot("page-editor-recover");
    await browser.keys(["Enter"]);
    await clickTop("Restore");
    // The editor keeps the drawing as its own draft from then on.
    await browser.waitUntil(
      async () =>
        (await storedDrafts()).length === 1 &&
        (await draftStrokes("one.ink.png")) === 2,
    );
    expect(await pages()).toEqual(["one"]);
    await browser.keys(["Control", "Enter"]);
    await browser.waitUntil(async () =>
      (await statusOf("one")).includes("Saved"),
    );
    expect(await strokeCount("one.ink.png")).toBe(2);
  });

  it("goes on in the window its tab moves to, with its drawing and tools", async function () {
    await openInk("one.ink.png");
    await drawIn("one", zigzag);
    await browser.waitUntil(
      async () => (await draftStrokes("one.ink.png")) === 2,
    );
    await browser.keys("e");
    await browser.waitUntil(
      async () => (await pressedIn("one", "erase")) === "true",
    );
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
    /** The draft's strokes, read in the main window, which has the modules. */
    const strokesKept = async (): Promise<number> => {
      await browser.switchToWindow(main);
      try {
        return await draftStrokes("one.ink.png");
      } finally {
        await browser.switchToWindow(popout ?? main);
      }
    };
    try {
      await browser.switchToWindow(popout);
      // The editor there has the drawing, its draft, and the tool chosen.
      await page("one");
      expect(await pressedIn("one", "erase")).toBe("true");
      expect(await strokesKept()).toBe(2);
      await saveScreenshot("page-editor-popout");
      // And keys there: Draw again, and a stroke more.
      await browser.keys("d");
      await browser.waitUntil(
        async () => (await pressedIn("one", "draw")) === "true",
      );
      await drawIn("one", [
        [0.3, 0.5],
        [0.35, 0.5],
      ]);
      await browser.waitUntil(async () => (await strokesKept()) === 3);
    } finally {
      await browser.switchToWindow(main);
      await browser.executeObsidian(({ app }, type) => {
        for (const leaf of app.workspace.getLeavesOfType(type)) leaf.detach();
      }, pageType);
    }
  });

  it("keeps its drawing as a draft as Inkline is disabled, as for an update", async function () {
    await openInk("one.ink.png");
    await drawIn("one", zigzag);
    await browser.waitUntil(
      async () => (await draftStrokes("one.ink.png")) === 2,
    );
    // Obsidian closes a plugin's tabs as it unloads, and keeps none of them.
    await obsidianPage.disablePlugin("inkline");
    expect(await draftStrokes("one.ink.png")).toBe(2);
    expect(await strokeCount("one.ink.png")).toBe(1);
    await obsidianPage.enablePlugin("inkline");
    await loadModules();
    expect(await pages()).toEqual([]);
    // Opening the ink again offers the drawing back.
    await openInk("one.ink.png");
    await clickTop("Restore");
    await browser.waitUntil(
      async () =>
        (await storedDrafts()).length === 1 &&
        (await draftStrokes("one.ink.png")) === 2,
    );
    expect(await pages()).toEqual(["one"]);
  });

  it("opens its tabs again at startup, going on with their drafts", async function () {
    await openSideBySide();
    await drawIn("one", zigzag);
    await browser.waitUntil(
      async () => (await draftStrokes("one.ink.png")) === 2,
    );
    await activate("one");
    await browser.executeObsidian(async ({ app }) => {
      await app.workspace.requestSaveLayout.run();
    });
    await browser.reloadObsidian();
    await loadModules();
    // The active tab opens at once, and the other as it is shown.
    await browser.waitUntil(
      async () => (await statusOf("one")) === "Unsaved changes restored",
      { timeoutMsg: "one did not go on with its draft" },
    );
    expect(await draftStrokes("one.ink.png")).toBe(2);
    expect(await strokeCount("one.ink.png")).toBe(1);
    expect(
      await browser.execute(() => document.querySelector(".modal") === null),
    ).toBe(true);
    await activate("two");
    await page("two");
    await saveScreenshot("page-editor-restored");
    // One saves what it went on with.
    await activate("one");
    await browser.keys(["Control", "Enter"]);
    await browser.waitUntil(async () =>
      (await statusOf("one")).includes("Saved"),
    );
    expect(await strokeCount("one.ink.png")).toBe(2);
  });

  it("asks at startup before going on with a draft over a drawing saved since", async function () {
    await openInk("one.ink.png");
    await drawIn("one", zigzag);
    await drawIn("one", [
      [0.3, 0.5],
      [0.35, 0.5],
    ]);
    await browser.waitUntil(
      async () => (await draftStrokes("one.ink.png")) === 3,
    );
    await browser.executeObsidian(async ({ app }) => {
      await app.workspace.requestSaveLayout.run();
      // Saved elsewhere, as on another device, before Obsidian starts again.
      const { adapter } = app.vault;
      await adapter.writeBinary(
        "one.ink.png",
        await adapter.readBinary("two.ink.png"),
      );
    });
    await browser.reloadObsidian();
    await loadModules();
    await waitForTop("Restore");
    expect(await topText()).toContain(
      "The ink was saved again since then, so restoring puts this drawing in place of the saved one.",
    );
    expect(await statusOf("one")).not.toBe("Unsaved changes restored");
    expect(await strokeCount("one.ink.png")).toBe(2);
    expect(await draftStrokes("one.ink.png")).toBe(3);
    // Restoring is the person's choice, and saving then replaces that change.
    await clickTop("Restore");
    await browser.keys(["Control", "Enter"]);
    await browser.waitUntil(async () =>
      (await statusOf("one")).includes("Saved"),
    );
    expect(await strokeCount("one.ink.png")).toBe(3);
  });

  it("closes a tab whose ink is gone at startup, and says so", async function () {
    await openInk("two.ink.png");
    await page("two");
    await browser.executeObsidian(async ({ app }) => {
      await app.workspace.requestSaveLayout.run();
    });
    await browser.reloadObsidian();
    await loadModules();
    await page("two");
    await closePage("two");
    await openInk("one.ink.png");
    await page("one");
    await browser.executeObsidian(async ({ app }) => {
      await app.workspace.requestSaveLayout.run();
    });
    // Deleted as Obsidian closes, before the tab can close.
    await browser.executeObsidian(async ({ app }, type) => {
      for (const leaf of app.workspace.getLeavesOfType(type)) {
        leaf.detach = () => undefined;
      }
      await app.vault.adapter.remove("one.ink.png");
    }, pageType);
    await browser.reloadObsidian();
    await loadModules();
    await waitForNotice("one is no longer in the vault, so its editor closed.");
    await browser.waitUntil(async () => (await pages()).length === 0);
  });

  describe("as its ink is deleted", function () {
    /** Longer than a deleted file is given to come back. */
    const pastWait = 2500;

    /** Deletes the file or the folder at `path`, as the file explorer does. */
    async function remove(path: string): Promise<void> {
      await browser.executeObsidian(async ({ app }, wanted) => {
        const found = app.vault.getAbstractFileByPath(wanted);
        if (found === null) throw new Error(`no ${wanted}`);
        await app.fileManager.trashFile(found);
      }, path);
    }

    /** Waits until the full editors' tabs, loaded or not, are `count`. */
    async function waitForTabs(count: number): Promise<void> {
      await browser.waitUntil(
        () =>
          browser.executeObsidian(
            ({ app }, type, wanted) =>
              app.workspace.getLeavesOfType(type).length === wanted,
            pageType,
            count,
          ),
        { timeoutMsg: `the full editors' tabs are not ${String(count)}` },
      );
    }

    /** What each tab outside the sidebars shows, and the active one's. */
    async function shown(): Promise<{ tabs: string[]; active: string }> {
      return browser.executeObsidian(({ app }) => {
        const tabs: string[] = [];
        app.workspace.iterateRootLeaves((leaf) => {
          tabs.push(leaf.getDisplayText());
        });
        return {
          tabs,
          active: app.workspace.getMostRecentLeaf()?.getDisplayText() ?? "",
        };
      });
    }

    /** What the notices that show say. */
    async function notices(): Promise<string[]> {
      return browser.execute(() =>
        [...document.querySelectorAll(".notice")].map(
          (notice) => notice.textContent,
        ),
      );
    }

    /** Saves the layout and restarts Obsidian. */
    async function restart(): Promise<void> {
      await browser.executeObsidian(async ({ app }) => {
        await app.workspace.requestSaveLayout.run();
      });
      await browser.reloadObsidian();
      await loadModules();
    }

    it("closes as any tab does, without a notice when nothing is unsaved", async function () {
      await openAtMarker("Editor.md", "HERE");
      await openInk("one.ink.png");
      await page("one");
      await closePage("one");
      const closed = await shown();
      await openInk("one.ink.png");
      await page("one");
      await remove("one.ink.png");
      await waitForTabs(0);
      expect(await shown()).toEqual(closed);
      expect(closed.active).toBe("Editor");
      expect(await notices()).toEqual([]);
      expect(await storedDrafts()).toEqual([]);
    });

    it("keeps what is unsaved as a draft, with its base layer, says so, and gives it back", async function () {
      // A picture to draw over, whose base layer goes with the file.
      await createSquare();
      await openInk("square.ink.png");
      await drawIn("square", zigzag);
      await browser.waitUntil(
        async () => (await draftStrokes("square.ink.png")) === 1,
      );
      expect((await storedDrafts())[0]?.base).toBe("file");
      await browser
        .$(`${await page("square")} .inkline-name`)
        .setValue("tower");
      await remove("square.ink.png");
      await waitForNotice(
        "square is no longer in the vault, so its editor closed. Its unsaved changes are kept as a draft. To get them back, run Inkline: Recover drafts from the command palette.",
      );
      await saveScreenshot("page-editor-deleted");
      await waitForTabs(0);
      const [draft, ...others] = await storedDrafts();
      expect(others).toEqual([]);
      expect(draft?.target).toEqual({ kind: "file", path: "square.ink.png" });
      expect(draft?.base).toBe("kept");
      expect(draft?.name).toBe("tower");
      await browser.executeObsidianCommand("inkline:recover-drafts");
      await browser.waitUntil(
        async () =>
          (await browser.$$(".prompt .inkline-suggestion").length) === 1,
        { timeoutMsg: "the closed editor's draft was not listed" },
      );
      await browser.keys(["Enter"]);
      await clickTop("Open as new ink");
      await browser.$(".modal .inkline-surface").waitForDisplayed();
      await saveScreenshot("page-editor-deleted-recovered");
      await browser.keys(["Control", "Enter"]);
      await browser.$(".modal.inkline-editor").waitForExist({ reverse: true });
      const record = JSON.parse(await recordOf("tower.ink.png")) as {
        strokes: unknown[];
        base?: unknown;
      };
      expect(record.strokes).toHaveLength(1);
      expect(record.base).toBeDefined();
      expect(await storedDrafts()).toEqual([]);
    });

    it("closes in the background, pinned, beside, and in a popout window, as its folder is deleted", async function () {
      const windows = (await browser.getWindowHandles()).length;
      for (const name of ["behind", "pinned", "beside", "popout"]) {
        await createSymbol(`Signs/${name}.ink.png`);
      }
      await openInk("Signs/behind.ink.png");
      await page("behind");
      await openInk("Signs/pinned.ink.png");
      await page("pinned");
      await browser.executeObsidian(({ app }) => {
        app.workspace.getMostRecentLeaf()?.setPinned(true);
        const leaf = app.workspace.getLeaf("split", "vertical");
        app.workspace.setActiveLeaf(leaf, { focus: true });
      });
      await openInk("Signs/beside.ink.png");
      await page("beside");
      await openInk("one.ink.png");
      await drawIn("one", zigzag);
      await openInk("Signs/popout.ink.png");
      await page("popout");
      await browser.executeObsidian(({ app }) => {
        const leaf = app.workspace.getMostRecentLeaf();
        if (leaf === null) throw new Error("no full editor");
        app.workspace.moveLeafToPopout(leaf);
      });
      await browser.waitUntil(
        async () => (await browser.getWindowHandles()).length === windows + 1,
      );
      // The popout's can still be loading again in its own window.
      await browser.waitUntil(
        async () =>
          (await pages()).sort().join() ===
          ["behind", "beside", "one", "pinned", "popout"].join(),
      );
      await remove("Signs");
      await browser.waitUntil(async () => (await pages()).join() === "one", {
        timeoutMsg: "the full editors of the folder did not close",
      });
      await browser.waitUntil(
        async () => (await browser.getWindowHandles()).length === windows,
        { timeoutMsg: "the popout window did not close" },
      );
      expect(await draftStrokes("one.ink.png")).toBe(2);
      expect(await notices()).toEqual([]);
    });

    it("stays open, with its drawing and Undo, for a file that comes back at once", async function () {
      await openInk("one.ink.png");
      await drawIn("one", zigzag);
      await browser.waitUntil(
        async () => (await draftStrokes("one.ink.png")) === 2,
      );
      await browser.executeObsidian(async ({ app }) => {
        const { vault } = app;
        const file = vault.getFileByPath("one.ink.png");
        if (file === null) throw new Error("no one.ink.png");
        const bytes = await vault.readBinary(file);
        await app.fileManager.trashFile(file);
        await new Promise((resolve) => window.setTimeout(resolve, 300));
        await vault.createBinary("one.ink.png", bytes);
      });
      await browser.pause(pastWait);
      expect(await pages()).toEqual(["one"]);
      expect(await notices()).toEqual([]);
      expect(await draftStrokes("one.ink.png")).toBe(2);
      await browser.keys(["Control", "z"]);
      await browser.waitUntil(
        async () => (await draftStrokes("one.ink.png")) === -1,
      );
    });

    it("stays open for an ink renamed and moved, and for a new one not saved yet", async function () {
      await createSymbol("Signs/other.ink.png");
      await openInk("one.ink.png");
      await page("one");
      await openInk("two.ink.png");
      await page("two");
      await browser.executeObsidianCommand("inkline:create-symbol");
      await waitForTabs(3);
      await browser.executeObsidian(async ({ app }) => {
        const file = app.vault.getFileByPath("one.ink.png");
        if (file === null) throw new Error("no one.ink.png");
        await app.fileManager.renameFile(file, "tower.ink.png");
        await app.fileManager.renameFile(file, "Signs/tower.ink.png");
      });
      await remove("two.ink.png");
      await waitForTabs(2);
      await browser.pause(pastWait);
      expect(await pages()).toEqual(["tower", ""]);
    });

    it("closes a tab not shown since startup too, and stays closed at the next one", async function () {
      await openInk("one.ink.png");
      await page("one");
      await openInk("two.ink.png");
      await page("two");
      await restart();
      await page("two");
      expect(
        await browser.executeObsidian(
          ({ app }, type) =>
            app.workspace
              .getLeavesOfType(type)
              .map(
                (leaf) =>
                  leaf.view.containerEl.querySelector(".inkline-name") === null,
              ),
          pageType,
        ),
      ).toEqual([true, false]);
      await remove("one.ink.png");
      await waitForTabs(1);
      await remove("two.ink.png");
      await waitForTabs(0);
      await restart();
      await browser.pause(pastWait);
      await waitForTabs(0);
      expect(await notices()).toEqual([]);
    });
  });
});
