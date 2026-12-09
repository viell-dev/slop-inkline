// The ways to Create new ink beside the command palette (#585): the ribbon
// button, which runs the command, and New ink in a folder's menu in the file
// explorer, which saves the new ink in that folder whatever the Ink folder
// setting says. Neither inserts the ink anywhere, and the first save says in a
// notice where it went.

import { cp, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { browser, expect } from "@wdio/globals";
import { loadModules } from "../support/browser.ts";
import { strokeCount, waitClosed } from "../support/editing.ts";
import {
  draw,
  openAtMarker,
  startOver,
  symbolFiles,
  waitForEditor,
  waitForNotice,
  waitForStatus,
} from "../support/editor.ts";
import { choose, menuItems, pageOpen } from "../support/menus.ts";
import { placeOf, rightClick } from "../support/pointer.ts";
import { saveClip, saveScreenshot } from "../support/screenshots.ts";
import { setSetting } from "../support/settings.ts";

/** The full editor's view type. */
const pageType = "inkline-ink-editor";

/** The ribbon's button, which Obsidian names by its tooltip. */
const ribbonButton =
  '.side-dock-ribbon .side-dock-ribbon-action[aria-label="Create new ink"]';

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

/** The titles of the full editors' tabs, in their order. */
async function tabs(): Promise<string[]> {
  return browser.executeObsidian(
    ({ app }, type) =>
      app.workspace.getLeavesOfType(type).map((leaf) => leaf.getDisplayText()),
    pageType,
  );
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

/** Makes the folder at `path`, with the folders it is in. */
async function makeFolder(path: string): Promise<void> {
  await browser.executeObsidian(async ({ app }, folder) => {
    let at = "";
    for (const part of folder.split("/")) {
      at = at === "" ? part : `${at}/${part}`;
      if (app.vault.getFolderByPath(at) === null) {
        await app.vault.createFolder(at);
      }
    }
  }, path);
}

/**
 * Shows the file explorer, with the folders above `path` open, and gives the
 * selector of the item of the file or folder at `path`.
 */
async function explorerItem(path: string): Promise<string> {
  const kind = await browser.executeObsidian(async ({ app, obsidian }, at) => {
    app.workspace.leftSplit.expand();
    const [leaf] = app.workspace.getLeavesOfType("file-explorer");
    if (leaf === undefined) throw new Error("no file explorer");
    await app.workspace.revealLeaf(leaf);
    const found = app.vault.getAbstractFileByPath(at);
    if (found === null) throw new Error(`nothing at ${at}`);
    const reveal: unknown = Reflect.get(leaf.view, "revealInFolder");
    if (typeof reveal !== "function") throw new Error("no revealInFolder");
    Reflect.apply(reveal, leaf.view, [found]);
    return found instanceof obsidian.TFolder ? "folder" : "file";
  }, path);
  const selector = `.workspace-leaf-content[data-type="file-explorer"] .nav-${kind}-title[data-path="${path}"]`;
  await browser.$(selector).waitForDisplayed();
  return selector;
}

/**
 * The open menu's items, top first, with `|` for each divider between its
 * sections.
 */
async function menuWithDividers(): Promise<string[]> {
  return browser.execute(() =>
    Array.from(
      document.querySelectorAll(".menu .menu-item, .menu .menu-separator"),
    ).map((item) =>
      item.classList.contains("menu-separator")
        ? "|"
        : (item.querySelector(".menu-item-title")?.textContent ?? ""),
    ),
  );
}

/** Closes the open menu, as Escape does. */
async function closeMenu(): Promise<void> {
  await browser.keys(["Escape"]);
  await browser.waitUntil(async () => (await menuItems()).length === 0);
}

describe("Create new ink from the ribbon and a folder's menu", function () {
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

  describe("the ribbon button", function () {
    it("is a pencil named Create new ink, for its tooltip and for screen readers", async function () {
      const button = browser.$(ribbonButton);
      await button.waitForDisplayed();
      // The icon Obsidian draws for "pencil", as the editor's Draw button has.
      const icons = await browser.executeObsidian(({ obsidian }, selector) => {
        const probe = document.createElement("div");
        obsidian.setIcon(probe, "pencil");
        return {
          ribbon: document
            .querySelector(`${selector} svg`)
            ?.getAttribute("class"),
          pencil: probe.querySelector("svg")?.getAttribute("class"),
        };
      }, ribbonButton);
      expect(icons.pencil).toBeTruthy();
      expect(icons.ribbon).toBe(icons.pencil);
      // Obsidian shows the name as the tooltip, to the button's right, as it
      // does for its own buttons there.
      expect(await button.getAttribute("data-tooltip-position")).toBe("right");
      // The tooltip itself, for the picture: Obsidian's own, with the
      // button's name. A pointer moved onto the ribbon in Docker showed none,
      // so the test asks Obsidian to show it.
      await browser.executeObsidian(({ obsidian }, selector) => {
        const found = document.querySelector(selector);
        if (!found?.instanceOf(HTMLElement)) throw new Error("no button");
        obsidian.displayTooltip(found, found.getAttribute("aria-label") ?? "", {
          placement: "right",
        });
      }, ribbonButton);
      await browser.waitUntil(
        async () =>
          (await browser.execute(
            () => document.querySelector(".tooltip")?.textContent ?? "",
          )) === "Create new ink",
      );
      // Once it has faded in.
      await browser.pause(300);
      const ribbon = await browser.execute(() => {
        const box = document
          .querySelector(".side-dock-ribbon")
          ?.getBoundingClientRect();
        const tip = document.querySelector(".tooltip")?.getBoundingClientRect();
        if (box === undefined || tip === undefined) return undefined;
        return {
          x: box.left,
          y: box.top,
          width: tip.right - box.left + 8,
          height: Math.min(box.height, tip.bottom - box.top + 40),
        };
      });
      if (ribbon !== undefined) await saveClip("create-ribbon-button", ribbon);
    });

    it("opens a new ink in a tab by default, which it saves where a new ink of the active note goes without inserting it, and says where", async function () {
      await setAttachmentFolder("./");
      await openNote();
      await browser.$(ribbonButton).click();
      await waitForEditor();
      expect(await tabs()).toEqual(["New ink"]);
      expect(await quickOpen()).toBe(false);
      await draw(shortZigzag);
      await browser.keys(["Control", "Enter"]);
      await waitForStatus("Saved");
      await waitForNotice("Saved 001.ink.png in Notes.");
      expect(await symbolFiles()).toEqual(["Notes/001.ink.png"]);
      expect(await strokeCount("Notes/001.ink.png")).toBe(1);
      expect(await textOf("Notes/Here.md")).toBe("Mark .\n");
      expect(await tabs()).toEqual(["001"]);
      // A second save says nothing more.
      await draw([
        [0.6, 0.3],
        [0.7, 0.6],
      ]);
      await browser.keys(["Control", "Enter"]);
      await browser.waitUntil(
        async () => (await strokeCount("Notes/001.ink.png")) === 2,
      );
      expect(
        await browser.execute(
          () =>
            [...document.querySelectorAll(".notice")].filter((notice) =>
              notice.textContent.startsWith("Saved "),
            ).length,
        ),
      ).toBe(1);
    });

    it("opens the quick editor when Default editor mode says so, and never inserts, even in a note in editing view", async function () {
      await setSetting("editorMode", "modal");
      await openNote();
      await browser.$(ribbonButton).click();
      await waitForEditor();
      expect(await quickOpen()).toBe(true);
      expect(await pageOpen()).toBe(false);
      await draw(shortZigzag);
      await browser.keys(["Control", "Enter"]);
      await waitClosed();
      await waitForNotice("Saved 001.ink.png in the vault's top folder.");
      expect(await symbolFiles()).toEqual(["001.ink.png"]);
      expect(await textOf("Notes/Here.md")).toBe("Mark .\n");
    });
  });

  describe("New ink in a folder's menu", function () {
    it("sits with New note, New canvas and New base in the file explorer's folder menu, and not in a file's", async function () {
      await makeFolder("Script");
      await rightClick(await placeOf(await explorerItem("Script")));
      await browser.waitUntil(async () => (await menuItems()).length > 0);
      const items = await menuWithDividers();
      const start = items.indexOf("New note");
      const end = items.indexOf("New ink");
      expect(start).toBeGreaterThanOrEqual(0);
      expect(end).toBeGreaterThan(start);
      // One section, which Obsidian's own New items share.
      expect(items.slice(start, end + 1)).not.toContain("|");
      await saveScreenshot("create-folder-menu");
      const menu = await browser.execute(() => {
        const box = document.querySelector(".menu")?.getBoundingClientRect();
        return (
          box && {
            x: Math.max(0, box.left - 160),
            y: Math.max(0, box.top - 40),
            width: box.width + 168,
            height: Math.min(box.height + 48, 340),
          }
        );
      });
      if (menu !== undefined) await saveClip("create-folder-menu-item", menu);
      await closeMenu();
      // A note's menu has no New ink.
      await openNote();
      await rightClick(await placeOf(await explorerItem("Notes/Here.md")));
      await browser.waitUntil(async () => (await menuItems()).length > 0);
      expect(await menuItems()).not.toContain("New ink");
      await closeMenu();
    });

    for (const [where, folder, file] of [
      ["a folder", "Script", "Script/001.ink.png"],
      [
        "a nested folder",
        "Script/Letters/Vowels",
        "Script/Letters/Vowels/001.ink.png",
      ],
    ] as const) {
      it(`saves the new ink in ${where}, over the Ink folder and the active note, and says where`, async function () {
        await setAttachmentFolder("./");
        await setSetting("symbolFolder", "Signs");
        await makeFolder(folder);
        await openNote();
        await rightClick(await placeOf(await explorerItem(folder)));
        await browser.waitUntil(async () =>
          (await menuItems()).includes("New ink"),
        );
        await choose("New ink");
        await waitForEditor();
        expect(await tabs()).toEqual(["New ink"]);
        await draw(shortZigzag);
        // The keys reach the editor, not the menu that opened it.
        await browser.keys(["Control", "Enter"]);
        await waitForStatus("Saved");
        await waitForNotice(`Saved 001.ink.png in ${folder}.`);
        await saveScreenshot(`create-folder-saved-${String(folder.length)}`);
        expect(await symbolFiles()).toEqual([file]);
        expect(await strokeCount(file)).toBe(1);
        expect(await textOf("Notes/Here.md")).toBe("Mark .\n");
      });
    }

    it("saves in the folder from the quick editor too, when Default editor mode says so", async function () {
      await setSetting("editorMode", "modal");
      await setSetting("symbolFolder", "Signs");
      await makeFolder("Script");
      await rightClick(await placeOf(await explorerItem("Script")));
      await browser.waitUntil(async () =>
        (await menuItems()).includes("New ink"),
      );
      await choose("New ink");
      await waitForEditor();
      expect(await quickOpen()).toBe(true);
      await draw(shortZigzag);
      await browser.keys(["Control", "Enter"]);
      await waitClosed();
      expect(await symbolFiles()).toEqual(["Script/001.ink.png"]);
    });
  });
});

/** The ribbon's buttons, by their names, in the order they show. */
async function ribbonOrder(): Promise<string[]> {
  return browser.execute(() =>
    Array.from(
      document.querySelectorAll(".side-dock-ribbon .side-dock-ribbon-action"),
    )
      .filter((button) => button instanceof HTMLElement && button.isShown())
      .map((button) => button.getAttribute("aria-label") ?? ""),
  );
}

/** The id the layout keeps the button's place under. */
const ribbonId = "inkline:Create new ink";

/**
 * Starts Obsidian again in a copy of the basic vault whose layout is this
 * one's with `change` made to the ribbon's buttons, or with no layout, as a
 * new vault, without `change`; and waits until the layout is ready.
 */
async function startWithRibbon(
  change?: (buttons: Record<string, boolean>) => Record<string, boolean>,
): Promise<Record<string, boolean>> {
  const layout = await browser.executeObsidian(({ app }) => {
    const kept: unknown = JSON.parse(JSON.stringify(app.workspace.getLayout()));
    return kept as Record<string, unknown>;
  });
  const ribbon = layout["left-ribbon"] as {
    hiddenItems: Record<string, boolean>;
  };
  expect(Object.keys(ribbon.hiddenItems)).toContain(ribbonId);
  const vault = await mkdtemp(path.join(tmpdir(), "inkline-ribbon-"));
  await cp(path.join(import.meta.dirname, "../vaults/basic"), vault, {
    recursive: true,
  });
  if (change !== undefined) {
    ribbon.hiddenItems = change(ribbon.hiddenItems);
    await writeFile(
      path.join(vault, ".obsidian/workspace.json"),
      JSON.stringify(layout),
    );
  }
  await browser.reloadObsidian({ vault });
  await browser.waitUntil(() =>
    browser.executeObsidian(({ app }) => app.workspace.layoutReady),
  );
  // The button waits for the layout when it goes last.
  await browser.pause(500);
  return ribbon.hiddenItems;
}

/** Whether the saved layout hides the button. */
async function savedHidden(): Promise<boolean | undefined> {
  return browser.executeObsidian(async ({ app }, id) => {
    await app.workspace.requestSaveLayout.run();
    const ribbon: unknown = Reflect.get(
      app.workspace.getLayout(),
      "left-ribbon",
    );
    const buttons: unknown =
      typeof ribbon === "object" && ribbon !== null
        ? Reflect.get(ribbon, "hiddenItems")
        : undefined;
    const hidden: unknown =
      typeof buttons === "object" && buttons !== null
        ? Reflect.get(buttons, id)
        : undefined;
    return typeof hidden === "boolean" ? hidden : undefined;
  }, ribbonId);
}

describe("The ribbon button's place", function () {
  it("keeps the place a layout from 1.3.3 gives it", async function () {
    // Moved below the second of the buttons the layout lists.
    const buttons = await startWithRibbon((before) => {
      const others = Object.entries(before).filter(([id]) => id !== ribbonId);
      return Object.fromEntries([
        ...others.slice(0, 2),
        [ribbonId, false],
        ...others.slice(2),
      ]);
    });
    const shownBefore = Object.entries(buttons)
      .slice(0, 2)
      .filter(([, hidden]) => !hidden).length;
    const order = await ribbonOrder();
    expect(order.indexOf("Create new ink")).toBe(shownBefore);
    expect(order.at(-1)).not.toBe("Create new ink");
    expect(order.filter((name) => name === "Create new ink")).toHaveLength(1);
  });

  it("stays hidden where a layout from 1.3.3 hides it", async function () {
    await startWithRibbon((before) => ({ ...before, [ribbonId]: true }));
    expect(await ribbonOrder()).not.toContain("Create new ink");
    expect(await savedHidden()).toBe(true);
  });

  it("goes last, under Obsidian's own, in a layout from before it", async function () {
    // As after an update from before 1.3.3: Obsidian puts a button the layout
    // does not list first, unless it comes once the layout is ready.
    await startWithRibbon((before) => {
      const { [ribbonId]: _, ...others } = before;
      return others;
    });
    const order = await ribbonOrder();
    expect(order.at(-1)).toBe("Create new ink");
    expect(order.slice(0, -1)).toContain("Create new base");
    expect(order.filter((name) => name === "Create new ink")).toHaveLength(1);
  });

  it("goes last, under Obsidian's own, in a new vault", async function () {
    await startWithRibbon();
    const order = await ribbonOrder();
    expect(order.at(-1)).toBe("Create new ink");
    expect(order.slice(0, -1)).toContain("Create new base");
    expect(order.filter((name) => name === "Create new ink")).toHaveLength(1);
    expect(await savedHidden()).toBe(false);
    await saveScreenshot("create-ribbon-last");
  });

  it("keeps the place the person drags it to", async function () {
    const order = await ribbonOrder();
    expect(order.at(-1)).toBe("Create new ink");
    // Dragged above the first button, as a person moves one.
    const from = await placeOf(ribbonButton);
    const to = await placeOf(
      ".side-dock-ribbon .side-dock-ribbon-action:first-child",
    );
    const drag = browser
      .action("pointer", { parameters: { pointerType: "mouse" } })
      .move(from)
      .down({ button: 0 });
    for (let step = 1; step <= 10; step++) {
      drag.move({
        x: from.x,
        y: Math.round(from.y + ((to.y - 10 - from.y) * step) / 10),
        duration: 20,
      });
    }
    await drag.pause(100).up({ button: 0 }).perform();
    await browser.waitUntil(
      async () => (await ribbonOrder())[0] === "Create new ink",
      { timeoutMsg: "the button did not move to the top" },
    );
    // Obsidian keeps the order in the layout, and Inkline keeps out of it.
    await browser.executeObsidian(async ({ app }) => {
      await app.workspace.requestSaveLayout.run();
    });
    await browser.reloadObsidian();
    await browser.$(ribbonButton).waitForExist();
    expect((await ribbonOrder())[0]).toBe("Create new ink");
  });
});
