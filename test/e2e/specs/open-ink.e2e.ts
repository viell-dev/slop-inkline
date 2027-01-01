// The ways that open an ink in an editor beside double-clicking it plainly,
// which double-click.e2e.ts tests (#589): Ctrl/Cmd+double-click, which opens
// the full editor in a new tab; an ink's menus, which put Edit ink first with
// a divider under it; and a click in the file explorer, which opens the full
// editor without showing the ink as a picture first. An ordinary picture
// beside the inks is the check that only inks are answered.

import { browser, expect } from "@wdio/globals";
import { Key } from "webdriverio";
import type { WorkspaceLeaf } from "obsidian";
import { encodePng } from "../../support/png.ts";
import { loadModules, toBase64 } from "../support/browser.ts";
import { leaveCards, openCanvas, placeInCard } from "../support/canvas.ts";
import {
  choose,
  closeEditor,
  editorName,
  menuItems,
  menuLoaded,
  pageOpen,
} from "../support/menus.ts";
import {
  click,
  clickHolding,
  doubleClick,
  placeOf,
  rightClick,
  type Point,
} from "../support/pointer.ts";
import { draw, waitForEditor } from "../support/editor.ts";
import { hold, letGo, waitForHeld } from "../support/faults.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { setSetting } from "../support/settings.ts";
import { startOver } from "../support/start-over.ts";
import { showLibrary } from "../support/symbol-text-library.ts";
import { createSymbol } from "../support/vault-files.ts";

/** The note the tests open the inks from. */
const note = [
  "Top line.",
  "",
  "Words ![[One.ink.png]] and more words.",
  "",
  "Photo ![[photo.png|60]] here.",
  "",
  "> [!note] Title",
  "> In ![[Two.ink.png]] callout.",
  "",
  "| Left | Right |",
  "| --- | --- |",
  "| x ![[Two.ink.png]] | words |",
  "",
  "Last line.",
  "",
].join("\n");

const live = ".workspace-leaf.mod-active .markdown-source-view";
const reading = ".workspace-leaf.mod-active .markdown-reading-view";
const symbolInText = `${live} .cm-line img.inkline-symbol`;
const photoInText = `${live} .cm-line img[src*="photo.png"]`;
const symbolInReading = `${reading} img.inkline-symbol[src*="One.ink.png"]`;
const pageType = "inkline-ink-editor";

/** Long enough for a second editor or a picture's tab to have come. */
const settleMs = 500;

/** Opens `path` in the active leaf, in Live Preview, source, or Reading view. */
async function open(
  path: string,
  mode: "live" | "source" | "preview",
): Promise<void> {
  await browser.executeObsidian(
    async ({ app, obsidian }, file, viewMode) => {
      const found = app.vault.getFileByPath(file);
      if (found === null) throw new Error(`no ${file}`);
      const leaf = app.workspace.getLeaf(false);
      await leaf.openFile(found, {
        state: {
          mode: viewMode === "preview" ? "preview" : "source",
          source: viewMode === "source",
        },
      });
      app.workspace.setActiveLeaf(leaf, { focus: true });
      if (
        viewMode !== "preview" &&
        leaf.view instanceof obsidian.MarkdownView
      ) {
        const { editor } = leaf.view;
        editor.focus();
        editor.setCursor(0, 0);
        editor.scrollTo(0, 0);
      }
    },
    path,
    mode,
  );
}

/**
 * The open menu as it shows, top first: each item's title, and `|` for each
 * divider between its groups.
 */
async function menuLayout(): Promise<string[]> {
  return browser.execute(() => {
    const menu = document.querySelector(".menu");
    if (menu === null) return [];
    return Array.from(menu.querySelectorAll(".menu-item, .menu-separator")).map(
      (element) =>
        element.classList.contains("menu-separator")
          ? "|"
          : (element.querySelector(".menu-item-title")?.textContent ?? ""),
    );
  });
}

/** Waits for a menu with `title` in it, and gives its layout. */
async function menuWith(title = "Edit ink"): Promise<string[]> {
  await browser.waitUntil(async () => (await menuItems()).includes(title), {
    timeoutMsg: `no menu with ${title}`,
  });
  return menuLayout();
}

/** The items an ink's menu starts with, by Default editor mode. */
function inkItems(mode: "tab" | "modal"): string[] {
  return mode === "tab"
    ? ["Edit ink", "|"]
    : ["Edit ink", "Edit ink in full editor", "|"];
}

/** Checks that `layout` starts with the ink's items, once each. */
function startsWithInkItems(
  layout: readonly string[],
  mode: "tab" | "modal" = "tab",
): void {
  const items = inkItems(mode);
  expect(layout.slice(0, items.length)).toEqual(items);
  expect(layout.filter((item) => item === "Edit ink")).toHaveLength(1);
  // More than the ink's items: the host's are still there.
  expect(layout.length).toBeGreaterThan(items.length + 1);
}

/** Closes the open menu, once it has the keyboard. */
async function closeMenu(): Promise<void> {
  await menuLoaded();
  await browser.keys(["Escape"]);
  await browser.$(".menu").waitForExist({ reverse: true });
}

/** The full editors' tabs, by their inks' paths. */
async function pages(): Promise<string[]> {
  return browser.executeObsidian(
    ({ app }, type) =>
      app.workspace
        .getLeavesOfType(type)
        .map((leaf) =>
          (({ file }) => (typeof file === "string" ? file : ""))(
            leaf.getViewState().state ?? {},
          ),
        ),
    pageType,
  );
}

/** Whether the active tab is the full editor on `path`. */
async function pageActive(path: string): Promise<boolean> {
  return browser.executeObsidian(
    ({ app }, wanted, type) => {
      const leaf = app.workspace.getMostRecentLeaf();
      const state = leaf?.getViewState();
      return state?.type === type && state.state?.file === wanted;
    },
    path,
    pageType,
  );
}

/** How many symbol editors are open, in tabs or over the note. */
async function editors(): Promise<number> {
  return browser.execute(
    () => document.querySelectorAll(".inkline-editor").length,
  );
}

/**
 * Closes every tab of the main area but one, which it empties, so that no
 * canvas, picture, or editor a test opened is left behind another tab.
 */
async function oneEmptyTab(): Promise<void> {
  await browser.executeObsidian(async ({ app }) => {
    const leaves: WorkspaceLeaf[] = [];
    app.workspace.iterateRootLeaves((leaf) => {
      leaves.push(leaf);
    });
    const [kept, ...others] = leaves;
    for (const leaf of others) leaf.detach();
    await kept?.setViewState({ type: "empty" });
  });
  await browser.$(".inkline-editor").waitForExist({ reverse: true });
}

/**
 * Starts recording the views Obsidian gives the workspace's tabs, by their
 * type and file, as they are set; {@link viewsSet} reads them back. The views
 * set include any that show only for an instant.
 */
async function recordViews(): Promise<void> {
  await browser.executeObsidian(({ obsidian }) => {
    const set: { type: string; file: string }[] = [];
    Reflect.set(window, "inklineViewsSet", set);
    const leaf = obsidian.WorkspaceLeaf.prototype;
    if (Reflect.get(window, "inklineRecordingViews") === true) return;
    Reflect.set(window, "inklineRecordingViews", true);
    const setViewState: unknown = Reflect.get(leaf, "setViewState");
    if (typeof setViewState !== "function") throw new Error("no setViewState");
    Reflect.set(
      leaf,
      "setViewState",
      function (this: unknown, ...args: unknown[]): unknown {
        const [state] = args;
        const now: unknown = Reflect.get(window, "inklineViewsSet");
        if (Array.isArray(now) && typeof state === "object" && state !== null) {
          const inner: unknown = Reflect.get(state, "state");
          const file: unknown =
            typeof inner === "object" && inner !== null
              ? Reflect.get(inner, "file")
              : undefined;
          now.push({
            type: String(Reflect.get(state, "type") as unknown),
            file: typeof file === "string" ? file : "",
          });
        }
        const result: unknown = Reflect.apply(setViewState, this, args);
        return result;
      },
    );
  });
}

/** The views set since {@link recordViews}. */
async function viewsSet(): Promise<{ type: string; file: string }[]> {
  return browser.execute(() => {
    const set: unknown = Reflect.get(window, "inklineViewsSet");
    return Array.isArray(set) ? (set as { type: string; file: string }[]) : [];
  });
}

/**
 * The note's tab: its view's type and file, and how far its history goes back
 * and forward, which only Obsidian's own record says.
 */
async function noteTab(): Promise<{
  type: string;
  file: string;
  back: number;
  forward: number;
}> {
  return browser.executeObsidian(({ app }) => {
    let found: { type: string; file: string; back: number; forward: number } = {
      type: "",
      file: "",
      back: -1,
      forward: -1,
    };
    app.workspace.iterateRootLeaves((leaf) => {
      const state = leaf.getViewState();
      if (state.type !== "markdown") return;
      const history: unknown = Reflect.get(leaf, "history");
      const length = (key: string): number => {
        const list: unknown =
          typeof history === "object" && history !== null
            ? Reflect.get(history, key)
            : undefined;
        return Array.isArray(list) ? list.length : -1;
      };
      found = {
        type: state.type,
        file: typeof state.state?.file === "string" ? state.state.file : "",
        back: length("backHistory"),
        forward: length("forwardHistory"),
      };
    });
    return found;
  });
}

/** Shows the file explorer, and the item for `path` in it. */
async function explorerItem(path: string): Promise<string> {
  await browser.executeObsidian(async ({ app }) => {
    app.workspace.leftSplit.expand();
    const [leaf] = app.workspace.getLeavesOfType("file-explorer");
    if (leaf === undefined) throw new Error("no file explorer");
    await app.workspace.revealLeaf(leaf);
  });
  const selector = `.workspace-leaf-content[data-type="file-explorer"] .nav-file-title[data-path="${path}"]`;
  await browser.$(selector).waitForDisplayed();
  return selector;
}

/**
 * The file explorer's items in the order it shows them, and which it marks:
 * the open file's, and the selected ones.
 */
async function explorerMarks(): Promise<{
  order: string[];
  open: string[];
  selected: string[];
}> {
  return browser.execute(() => {
    const titles = Array.from(
      document.querySelectorAll(
        '.workspace-leaf-content[data-type="file-explorer"] .nav-file-title',
      ),
    );
    const paths = (marked?: string): string[] =>
      titles
        .filter((title) => marked === undefined || title.hasClass(marked))
        .map((title) => title.getAttribute("data-path") ?? "");
    return {
      order: paths(),
      open: paths("is-active"),
      selected: paths("is-selected"),
    };
  });
}

/** What each file explorer marks, and whether it is out of the sidebar. */
async function marksByExplorer(): Promise<
  { detached: boolean; order: string[]; open: string[]; selected: string[] }[]
> {
  return browser.executeObsidian(({ app }) =>
    app.workspace.getLeavesOfType("file-explorer").map((leaf) => {
      const titles = Array.from(
        leaf.view.containerEl.querySelectorAll(".nav-file-title"),
      );
      const paths = (marked?: string): string[] =>
        titles
          .filter((title) => marked === undefined || title.hasClass(marked))
          .map((title) => title.getAttribute("data-path") ?? "");
      return {
        detached: leaf.getRoot() !== app.workspace.leftSplit,
        order: paths(),
        open: paths("is-active"),
        selected: paths("is-selected"),
      };
    }),
  );
}

/**
 * Records the files that `file-open` names to its listeners from now on, as
 * {@link fileOpens} gives them, forgetting those named before.
 */
async function recordFileOpens(): Promise<void> {
  await browser.executeObsidian(({ app }) => {
    const before: unknown = Reflect.get(window, "inklineFileOpenRef");
    if (before !== undefined) {
      app.workspace.offref(
        before as Parameters<typeof app.workspace.offref>[0],
      );
    }
    const named: (string | null)[] = [];
    Reflect.set(window, "inklineFileOpens", named);
    Reflect.set(
      window,
      "inklineFileOpenRef",
      app.workspace.on("file-open", (file) => {
        named.push(file?.path ?? null);
      }),
    );
  });
}

/** The files `file-open` named since {@link recordFileOpens}. */
async function fileOpens(): Promise<(string | null)[]> {
  return browser.execute(() => {
    const named: unknown = Reflect.get(window, "inklineFileOpens");
    return Array.isArray(named) ? (named as (string | null)[]) : [];
  });
}

/** The explorer's items from `first` to `last`, as Shift+click selects. */
function range(
  order: readonly string[],
  first: string,
  last: string,
): string[] {
  return order.slice(order.indexOf(first), order.indexOf(last) + 1);
}

/**
 * Makes the tab whose view is `type`, in the main area or a window of its
 * own, the active one.
 */
async function activateTab(type: string): Promise<void> {
  await browser.executeObsidian(({ app }, wanted) => {
    const { workspace } = app;
    const found = workspace.getLeavesOfType(wanted).find((leaf) => {
      const root = leaf.getRoot();
      return root !== workspace.leftSplit && root !== workspace.rightSplit;
    });
    if (found === undefined) throw new Error(`no ${wanted} tab`);
    app.workspace.setActiveLeaf(found, { focus: true });
  }, type);
}

/**
 * The note last active's selections, as offsets, and whether its editor has the
 * focus.
 */
async function noteCursor(): Promise<{
  selections: string[];
  focused: boolean;
}> {
  return browser.executeObsidian(({ app, obsidian }) => {
    const view = app.workspace.getMostRecentLeaf()?.view;
    if (!(view instanceof obsidian.MarkdownView)) throw new Error("no note");
    const { editor } = view;
    return {
      selections: editor
        .listSelections()
        .map(
          ({ anchor, head }) =>
            `${String(editor.posToOffset(anchor))}-${String(editor.posToOffset(head))}`,
        ),
      focused: editor.hasFocus(),
    };
  });
}

/** The active tab's view's type and file. */
async function activeView(): Promise<{ type: string; file: string }> {
  return browser.executeObsidian(({ app }) => {
    const state = app.workspace.getMostRecentLeaf()?.getViewState();
    return {
      type: state?.type ?? "",
      file: typeof state?.state?.file === "string" ? state.state.file : "",
    };
  });
}

describe("Opening an ink", function () {
  // A menu, editor, or image viewer a test leaves open would take the next
  // one's clicks.
  afterEach(async function () {
    for (let tries = 0; tries < 3; tries++) {
      const open = await browser.execute(
        () =>
          document.querySelector(".menu, .modal, .lightbox, .prompt") !== null,
      );
      if (!open) break;
      await browser.keys(["Escape"]);
      await browser.pause(200);
    }
    await setSetting("editorMode", "tab");
    await oneEmptyTab();
  });

  before(async function () {
    await loadModules();
    await startOver();
    await createSymbol("One.ink.png", [400]);
    await createSymbol("Two.ink.png", [200, 800]);
    const data = new Uint8Array(32 * 32 * 4).fill(160);
    await browser.executeObsidian(
      async ({ app }, photo, text) => {
        const bytes = Uint8Array.from(atob(photo), (c) => c.charCodeAt(0));
        await app.vault.createBinary("photo.png", bytes.buffer);
        await app.vault.create("Open.md", text);
        const card = { type: "text", width: 440, height: 260 };
        await app.vault.create(
          "Board.canvas",
          JSON.stringify({
            nodes: [
              {
                ...card,
                id: "text",
                x: -460,
                y: -280,
                text: "Card ![[One.ink.png]] words.\n\nPlain words.",
              },
              {
                id: "symbol",
                type: "file",
                file: "Two.ink.png",
                x: 20,
                y: -280,
                width: 200,
                height: 200,
              },
            ],
            edges: [],
          }),
        );
      },
      toBase64(encodePng({ width: 32, height: 32, data })),
      note,
    );
  });

  describe("with Ctrl/Cmd and a double-click", function () {
    it("opens the full editor in a new tab from Live Preview, with the note kept", async function () {
      await open("Open.md", "live");
      const before = await noteTab();
      await doubleClick(await placeOf(symbolInText), true);
      await browser.waitUntil(() => pageActive("One.ink.png"), {
        timeoutMsg: "no full editor on One",
      });
      expect(await editorName()).toBe("One");
      await saveScreenshot("open-ink-mod-double-click");
      await browser.pause(settleMs);
      expect(await pages()).toEqual(["One.ink.png"]);
      expect(await editors()).toBe(1);
      expect(
        await browser.execute(() => document.querySelector(".lightbox")),
      ).toBe(null);
      // The note stays in its tab, which went nowhere.
      expect(await noteTab()).toEqual(before);
    });

    it("keeps its first press from the note, which stays as it was", async function () {
      // A press with Ctrl/Cmd on an ink not selected yet, which the editor
      // would answer by selecting it, moving its cursor and focus there.
      await open("Open.md", "live");
      const before = await noteCursor();
      expect(before.focused).toBe(true);
      const mod = process.platform === "darwin" ? Key.Command : Key.Ctrl;
      await clickHolding(await placeOf(symbolInText), mod);
      await browser.pause(settleMs);
      expect(await noteCursor()).toEqual(before);
      expect(
        await browser.execute(
          () => document.querySelector(".image-embed.is-selected") === null,
        ),
      ).toBe(true);
      expect(await editors()).toBe(0);
      expect(await pages()).toEqual([]);
      // With the focus elsewhere, as in the file explorer, the same.
      await explorerItem("Open.md");
      await browser.executeObsidian(({ app }) => {
        const [leaf] = app.workspace.getLeavesOfType("file-explorer");
        if (leaf !== undefined)
          app.workspace.setActiveLeaf(leaf, { focus: true });
      });
      const inNote =
        ".mod-root .markdown-source-view .cm-line img.inkline-symbol";
      await clickHolding(await placeOf(inNote), mod);
      await browser.pause(settleMs);
      expect((await noteCursor()).selections).toEqual(before.selections);
      expect(await pages()).toEqual([]);
      // The double-click it starts opens the full editor.
      await doubleClick(await placeOf(symbolInText), true);
      await browser.waitUntil(() => pageActive("One.ink.png"), {
        timeoutMsg: "no full editor on One",
      });
    });

    it("brings the open editor forward instead of opening another", async function () {
      await open("Open.md", "live");
      await doubleClick(await placeOf(symbolInText), true);
      await browser.waitUntil(() => pageActive("One.ink.png"));
      await open("Open.md", "live");
      expect(await pageActive("One.ink.png")).toBe(false);
      await doubleClick(await placeOf(symbolInText), true);
      await browser.waitUntil(() => pageActive("One.ink.png"), {
        timeoutMsg: "the open editor did not come forward",
      });
      await browser.pause(settleMs);
      expect(await pages()).toEqual(["One.ink.png"]);
      // From a plain double-click too, which would open the quick editor.
      await open("Open.md", "live");
      await doubleClick(await placeOf(symbolInText));
      await browser.waitUntil(() => pageActive("One.ink.png"));
      await browser.pause(settleMs);
      expect(await editors()).toBe(1);
    });

    it("opens the full editor from Reading view", async function () {
      await open("Open.md", "preview");
      await browser.$(symbolInReading).waitForExist();
      await doubleClick(await placeOf(symbolInReading), true);
      await browser.waitUntil(() => pageActive("One.ink.png"), {
        timeoutMsg: "no full editor on One",
      });
      expect(await pages()).toEqual(["One.ink.png"]);
    });

    it("opens the full editor from a card on a canvas", async function () {
      await openCanvas("Board.canvas");
      await doubleClick(await placeInCard("Card", "img.inkline-symbol"), true);
      await browser.waitUntil(() => pageActive("One.ink.png"), {
        timeoutMsg: "no full editor on One",
      });
      expect(await pages()).toEqual(["One.ink.png"]);
      // The card's text did not open for editing.
      expect(
        await browser.execute(
          () => document.querySelector(".canvas-node.is-editing") === null,
        ),
      ).toBe(true);
    });

    it("leaves an ordinary picture alone", async function () {
      await open("Open.md", "live");
      await doubleClick(await placeOf(photoInText), true);
      await browser.pause(settleMs);
      expect(await editors()).toBe(0);
      expect(await pages()).toEqual([]);
    });
  });

  describe("from its menu", function () {
    it("puts Edit ink first in Reading view's menu, and in Live Preview's", async function () {
      await open("Open.md", "preview");
      await browser.$(symbolInReading).waitForExist();
      await rightClick(await placeOf(symbolInReading));
      startsWithInkItems(await menuWith());
      await saveScreenshot("open-ink-menu-reading");
      await closeMenu();
      await open("Open.md", "live");
      await rightClick(await placeOf(symbolInText));
      const layout = await menuWith();
      startsWithInkItems(layout);
      // Obsidian's own items for the picture stay.
      expect(layout).toContain("Copy image");
      await saveScreenshot("open-ink-menu-live");
      await choose("Edit ink");
      await browser.waitUntil(() => pageActive("One.ink.png"));
    });

    it("puts Edit ink first in the editor's menu on an embed's text", async function () {
      await open("Open.md", "source");
      await browser
        .$(`${live} .cm-content`)
        .$('.//span[contains(text(), "One.ink.png")]')
        .click({ button: "right" });
      startsWithInkItems(await menuWith());
      await closeMenu();
    });

    it("puts Edit ink first in the library's menu", async function () {
      await showLibrary();
      const insert = browser
        .$('.inkline-library-symbol[data-inkline-path="One.ink.png"]')
        .$(".inkline-library-insert");
      await insert.waitForDisplayed();
      await insert.click({ button: "right" });
      startsWithInkItems(await menuWith());
      await closeMenu();
      await browser.executeObsidian(({ app }) => {
        app.workspace.detachLeavesOfType("inkline-library");
      });
    });

    it("puts Edit ink first in the file explorer's menu", async function () {
      await rightClick(await placeOf(await explorerItem("One.ink.png")));
      startsWithInkItems(await menuWith());
      await saveScreenshot("open-ink-menu-explorer");
      await closeMenu();
      // An ordinary picture's menu has none.
      await rightClick(await placeOf(await explorerItem("photo.png")));
      await browser.waitUntil(async () => (await menuItems()).length > 0);
      expect(await menuItems()).not.toContain("Edit ink");
      await closeMenu();
    });

    it("puts Edit ink first on the tab of an ink open as a picture", async function () {
      await browser.executeObsidian(async ({ app }) => {
        await app.workspace.openLinkText("One.ink.png", "", "tab");
      });
      await browser.waitUntil(
        async () => (await activeView()).type === "image",
      );
      await rightClick(
        await placeOf(
          ".mod-root .workspace-tabs.mod-active .workspace-tab-header.is-active",
        ),
      );
      startsWithInkItems(await menuWith());
      await closeMenu();
      // Its More options menu, whose first section is `close` before Obsidian
      // 1.16, and `title` from it on.
      await click(
        await placeOf(
          '.workspace-leaf.mod-active .view-actions [aria-label="More options"]',
        ),
      );
      startsWithInkItems(await menuWith());
      await closeMenu();
    });

    it("puts Edit ink first in a canvas's menus", async function () {
      await setSetting("editorMode", "modal");
      await openCanvas("Board.canvas");
      // A card that is not focused, whose menu the canvas builds.
      await rightClick(await placeInCard("Card", "img.inkline-symbol"));
      startsWithInkItems(await menuWith(), "modal");
      await closeMenu();
      // A symbol file on the canvas.
      await rightClick(await placeOf(".canvas-node-content.media-embed img"));
      startsWithInkItems(await menuWith(), "modal");
      await closeMenu();
      // A focused card, where Inkline shows the symbol's menu.
      await click(await placeInCard("Card", "p:last-child"));
      await browser.$(".canvas-node.is-focused").waitForExist();
      await rightClick(await placeInCard("Card", "img.inkline-symbol"));
      startsWithInkItems(await menuWith(), "modal");
      await closeMenu();
      await leaveCards();
    });

    // Neither menu takes an item above Obsidian's own, with a divider under
    // it, by Obsidian's public API (#694): the guide's known limits say so.
    it("puts Edit ink last in a callout's and a table's menus in Live Preview", async function () {
      await open("Open.md", "live");
      await rightClick(await placeOf(`${live} .cm-callout img.inkline-symbol`));
      const inCallout = await menuWith();
      await saveScreenshot("open-ink-menu-callout");
      await closeMenu();
      await open("Open.md", "live");
      await rightClick(await placeOf(`${live} table img.inkline-symbol`));
      const inTable = await menuWith();
      await saveScreenshot("open-ink-menu-table");
      await closeMenu();
      for (const layout of [inCallout, inTable]) {
        expect(layout.at(-1)).toBe("Edit ink");
        expect(layout.at(-2)).toBe("|");
        expect(layout.filter((item) => item === "Edit ink")).toHaveLength(1);
      }
    });

    it("offers Edit ink in full editor under Edit ink when the default is the quick editor", async function () {
      await setSetting("editorMode", "modal");
      await open("Open.md", "preview");
      await browser.$(symbolInReading).waitForExist();
      await rightClick(await placeOf(symbolInReading));
      startsWithInkItems(await menuWith(), "modal");
      await saveScreenshot("open-ink-menu-quick-default");
      await choose("Edit ink");
      expect(await editorName()).toBe("One");
      expect(await pageOpen()).toBe(false);
      await closeEditor();
      await rightClick(await placeOf(symbolInReading));
      await menuWith("Edit ink in full editor");
      await choose("Edit ink in full editor");
      await browser.waitUntil(() => pageActive("One.ink.png"), {
        timeoutMsg: "no full editor on One",
      });
      // And from the file explorer's menu.
      await oneEmptyTab();
      await rightClick(await placeOf(await explorerItem("Two.ink.png")));
      startsWithInkItems(await menuWith(), "modal");
      await choose("Edit ink in full editor");
      await browser.waitUntil(() => pageActive("Two.ink.png"), {
        timeoutMsg: "no full editor on Two",
      });
    });
  });

  describe("from the file explorer", function () {
    it("opens an ink in the full editor on a click, showing no picture first", async function () {
      await setSetting("editorMode", "modal");
      await open("Open.md", "live");
      const before = await noteTab();
      await recordViews();
      await click(await placeOf(await explorerItem("One.ink.png")));
      await browser.waitUntil(() => pageActive("One.ink.png"), {
        timeoutMsg: "no full editor on One",
      });
      expect(await editorName()).toBe("One");
      await saveScreenshot("open-ink-explorer");
      await browser.pause(settleMs);
      // The full editor's tab, whatever the default, and nothing else.
      expect(await viewsSet()).toEqual(
        expect.arrayContaining([{ type: pageType, file: "One.ink.png" }]),
      );
      expect(
        (await viewsSet()).filter((view) => view.type !== pageType),
      ).toEqual([]);
      // The note's tab went nowhere, so its Back and Forward are as they were.
      expect(await noteTab()).toEqual(before);
      // A second click brings the same editor forward.
      await open("Open.md", "live");
      await click(await placeOf(await explorerItem("One.ink.png")));
      await browser.waitUntil(() => pageActive("One.ink.png"));
      await browser.pause(settleMs);
      expect(await pages()).toEqual(["One.ink.png"]);
    });

    it("marks the ink it opens, as for a note, and selects from it with Shift", async function () {
      await open("Open.md", "live");
      // A note, for comparison: marked as the open file, and where Shift
      // selects from.
      await click(await placeOf(await explorerItem("Editor.md")));
      await browser.waitUntil(async () =>
        (await explorerMarks()).open.includes("Editor.md"),
      );
      await clickHolding(
        await placeOf(await explorerItem("Open.md")),
        Key.Shift,
      );
      let marks = await explorerMarks();
      expect(marks.selected).toEqual(
        range(marks.order, "Editor.md", "Open.md"),
      );
      // An ink the same way, from a click that opens it in the full editor.
      await recordViews();
      await recordFileOpens();
      await click(await placeOf(await explorerItem("One.ink.png")));
      await browser.waitUntil(() => pageActive("One.ink.png"));
      await browser.waitUntil(async () => {
        marks = await explorerMarks();
        return marks.open.includes("One.ink.png");
      });
      expect(marks.open).toEqual(["One.ink.png"]);
      expect(marks.selected).toEqual([]);
      await saveScreenshot("open-ink-explorer-marked");
      await clickHolding(
        await placeOf(await explorerItem("Two.ink.png")),
        Key.Shift,
      );
      marks = await explorerMarks();
      expect(marks.selected).toEqual(
        range(marks.order, "One.ink.png", "Two.ink.png"),
      );
      await saveScreenshot("open-ink-explorer-range");
      // Alt adds one to the selection, as for a note.
      await clickHolding(
        await placeOf(await explorerItem("Board.canvas")),
        Key.Alt,
      );
      marks = await explorerMarks();
      expect(marks.selected).toEqual([
        "Board.canvas",
        ...range(marks.order, "One.ink.png", "Two.ink.png"),
      ]);
      // Selecting opened nothing more, and no picture.
      await browser.pause(settleMs);
      expect(await pages()).toEqual(["One.ink.png"]);
      // Only the explorer marks the ink: Obsidian holds the note open still,
      // and nothing told the other listeners otherwise.
      expect(await fileOpens()).toEqual([]);
      expect(
        (await viewsSet()).filter((view) => view.type !== pageType),
      ).toEqual([]);
    });

    it("moves the mark off the ink Next saves, which a click opens again", async function () {
      await createSymbol("Next.ink.png", [400]);
      await open("Open.md", "live");
      await click(await placeOf(await explorerItem("Next.ink.png")));
      await browser.waitUntil(() => pageActive("Next.ink.png"));
      await browser.waitUntil(async () =>
        (await explorerMarks()).open.includes("Next.ink.png"),
      );
      await waitForEditor();
      await draw([
        [0.3, 0.3],
        [0.4, 0.6],
      ]);
      await browser.keys(["Control", "Shift", "Enter"]);
      // The new ink has no file yet: the explorer marks the note Obsidian
      // holds open, as for any new ink's tab.
      await browser.waitUntil(
        async () => !(await explorerMarks()).open.includes("Next.ink.png"),
        { timeoutMsg: "the ink saved is still marked after Next" },
      );
      expect((await explorerMarks()).open).toEqual(["Open.md"]);
      await click(await placeOf(await explorerItem("Next.ink.png")));
      await browser.waitUntil(() => pageActive("Next.ink.png"), {
        timeoutMsg: "a click did not open the ink saved again",
      });
      await browser.waitUntil(async () =>
        (await explorerMarks()).open.includes("Next.ink.png"),
      );
      // In a tab of its own, beside the blank one, which closes, so that the
      // ink's editor is the only one to draw in.
      await browser.executeObsidian(({ app }, type) => {
        for (const leaf of app.workspace.getLeavesOfType(type)) {
          if (leaf.getViewState().state?.file === undefined) leaf.detach();
        }
      }, pageType);
      await browser.waitUntil(
        async () => (await pages()).join("|") === "Next.ink.png",
      );
      // Again with the explorer the active tab as the save runs: it keeps the
      // full editor's mark, which still moves off the ink as Next ends.
      await waitForEditor();
      await draw([
        [0.5, 0.3],
        [0.6, 0.6],
      ]);
      await hold("write", "Next.ink.png");
      try {
        await browser.keys(["Control", "Shift", "Enter"]);
        await waitForHeld();
        await browser.executeObsidian(({ app }) => {
          const [leaf] = app.workspace.getLeavesOfType("file-explorer");
          if (leaf === undefined) throw new Error("no file explorer");
          app.workspace.setActiveLeaf(leaf, { focus: true });
        });
        await browser.waitUntil(
          () =>
            browser.executeObsidian(
              ({ app, obsidian }) =>
                app.workspace
                  .getActiveViewOfType(obsidian.View)
                  ?.getViewType() === "file-explorer",
            ),
          { timeoutMsg: "the file explorer is not the active tab" },
        );
        expect((await explorerMarks()).open).toEqual(["Next.ink.png"]);
      } finally {
        await letGo();
      }
      await browser.waitUntil(
        async () => !(await explorerMarks()).open.includes("Next.ink.png"),
        { timeoutMsg: "the ink saved is still marked after Next" },
      );
      expect((await explorerMarks()).open).toEqual(["Open.md"]);
      await click(await placeOf(await explorerItem("Next.ink.png")));
      await browser.waitUntil(() => pageActive("Next.ink.png"), {
        timeoutMsg: "a click did not open the ink saved again",
      });
    });

    it("moves the mark with the active tab, as for a note's", async function () {
      await open("Open.md", "live");
      await recordFileOpens();
      await click(await placeOf(await explorerItem("One.ink.png")));
      await browser.waitUntil(() => pageActive("One.ink.png"));
      await browser.waitUntil(async () =>
        (await explorerMarks()).open.includes("One.ink.png"),
      );
      await activateTab("markdown");
      await browser.waitUntil(
        async () => (await explorerMarks()).open.includes("Open.md"),
        { timeoutMsg: "the note's tab is not marked" },
      );
      expect((await explorerMarks()).open).toEqual(["Open.md"]);
      await activateTab(pageType);
      await browser.waitUntil(
        async () => (await explorerMarks()).open.includes("One.ink.png"),
        { timeoutMsg: "the full editor's ink is not marked" },
      );
      expect((await explorerMarks()).open).toEqual(["One.ink.png"]);
      // Brought forward another way too, by Ctrl/Cmd+double-click.
      await activateTab("markdown");
      await doubleClick(await placeOf(symbolInText), true);
      await browser.waitUntil(() => pageActive("One.ink.png"));
      await browser.waitUntil(async () =>
        (await explorerMarks()).open.includes("One.ink.png"),
      );
      // Closing the tab marks the note again.
      await browser.executeObsidian(({ app }, type) => {
        for (const leaf of app.workspace.getLeavesOfType(type)) leaf.detach();
      }, pageType);
      await browser.waitUntil(
        async () => (await explorerMarks()).open.includes("Open.md"),
        { timeoutMsg: "the note is not marked after the tab closed" },
      );
      // No listener heard of an ink, nor of the note again: Obsidian held it
      // open throughout.
      expect(await fileOpens()).toEqual([]);
    });

    for (const where of ["the main area", "a window of its own"] as const) {
      it(`keeps the mark and the selection in an explorer in ${where}`, async function () {
        // The ink opens first, so that the second explorer, beside the
        // sidebar's, is one that was not there to mark it.
        await open("Open.md", "live");
        await click(await placeOf(await explorerItem("One.ink.png")));
        await browser.waitUntil(() => pageActive("One.ink.png"));
        const main = await browser.getWindowHandle();
        const before = await browser.getWindowHandles();
        const popout = where === "a window of its own";
        await browser.executeObsidian(async ({ app }, own) => {
          const leaf = own
            ? app.workspace.openPopoutLeaf()
            : app.workspace.getLeaf("split");
          await leaf.setViewState({ type: "file-explorer", active: true });
          app.workspace.setActiveLeaf(leaf, { focus: true });
        }, popout);
        let handle: string | undefined = main;
        if (popout) {
          await browser.waitUntil(
            async () => {
              const handles = await browser.getWindowHandles();
              handle = handles.find((each) => !before.includes(each));
              return handle !== undefined;
            },
            { timeoutMsg: "no popout window" },
          );
        }
        /** Does `act` at `path` in the second explorer. */
        const at = async (
          path: string,
          act: (point: Point) => Promise<void>,
        ): Promise<void> => {
          await browser.switchToWindow(handle ?? main);
          try {
            await act(
              await placeOf(
                `${popout ? "" : ".mod-root "}.workspace-leaf-content[data-type="file-explorer"] .nav-file-title[data-path="${path}"]`,
              ),
            );
          } finally {
            await browser.switchToWindow(main);
          }
        };
        /** Makes the active tab the full editor's, or the second explorer. */
        const activate = async (explorer: boolean): Promise<void> => {
          await activateTab(explorer ? "file-explorer" : pageType);
          await browser.pause(settleMs);
        };
        /** Expects each explorer to mark `path`, and the second to select. */
        const expectMarks = async (
          path: string,
          selected?: string[],
        ): Promise<void> => {
          const marks = await marksByExplorer();
          expect(marks.map(({ detached }) => detached).sort()).toEqual([
            false,
            true,
          ]);
          expect(marks.map(({ open }) => open)).toEqual([[path], [path]]);
          if (selected === undefined) return;
          for (const each of marks) {
            expect(each.selected).toEqual(each.detached ? selected : []);
          }
        };
        try {
          // The ink, from the second explorer, which opens its editor again.
          await at("One.ink.png", click);
          await browser.waitUntil(() => pageActive("One.ink.png"));
          await browser.pause(settleMs);
          await expectMarks("One.ink.png", []);
          // Back to the explorer, and on to select from the ink.
          await activate(true);
          await expectMarks("One.ink.png", []);
          await activate(false);
          await at("Two.ink.png", (point) => clickHolding(point, Key.Shift));
          await browser.pause(settleMs);
          const [{ order } = { order: [] }] = await marksByExplorer();
          const selection = range(order, "One.ink.png", "Two.ink.png");
          expect(selection.length).toBeGreaterThan(2);
          await expectMarks("One.ink.png", selection);
          await saveScreenshot(
            `open-ink-explorer-${popout ? "popout" : "main-area"}`,
          );
          // Between the two again, the selection stays.
          await activate(false);
          await activate(true);
          await expectMarks("One.ink.png", selection);
          // A tab that shows a file takes the mark still.
          await activateTab("markdown");
          await browser.pause(settleMs);
          await expectMarks("Open.md");
        } finally {
          await browser.executeObsidian(({ app }) => {
            for (const leaf of app.workspace.getLeavesOfType("file-explorer")) {
              if (leaf.getRoot() !== app.workspace.leftSplit) leaf.detach();
            }
          });
          await browser.waitUntil(
            async () =>
              (await browser.getWindowHandles()).length === before.length,
            { timeoutMsg: "the popout window did not close" },
          );
        }
      });
    }

    it("leaves a tab for anyone who asks during the click", async function () {
      // Listeners before Inkline's and after the explorer's, as another
      // plugin's could be, that ask for the tab a file would open in.
      await open("Open.md", "live");
      await browser.executeObsidian(({ app }) => {
        const asked: string[] = [];
        Reflect.set(window, "inklineAsked", asked);
        const ask = (): void => {
          const leaf = app.workspace.getLeaf(false);
          asked.push(`${leaf.view.getViewType()} ${typeof leaf.setViewState}`);
        };
        Reflect.set(window, "inklineAsk", ask);
        window.addEventListener("click", ask, { capture: true });
        document.addEventListener("click", ask);
      });
      try {
        await recordViews();
        await click(await placeOf(await explorerItem("One.ink.png")));
        await browser.waitUntil(() => pageActive("One.ink.png"), {
          timeoutMsg: "no full editor on One",
        });
        await browser.pause(settleMs);
        expect(await pages()).toEqual(["One.ink.png"]);
        expect(
          (await viewsSet()).filter((view) => view.type !== pageType),
        ).toEqual([]);
        // Each had a real tab.
        const asked = await browser.execute((): unknown =>
          Reflect.get(window, "inklineAsked"),
        );
        expect(asked).toEqual([
          expect.stringMatching(/ function$/),
          expect.stringMatching(/ function$/),
        ]);
      } finally {
        await browser.execute(() => {
          const ask: unknown = Reflect.get(window, "inklineAsk");
          if (typeof ask !== "function") return;
          window.removeEventListener("click", ask as () => void, {
            capture: true,
          });
          document.removeEventListener("click", ask as () => void);
        });
      }
    });

    it("still opens the full editor when the explorer cannot select", async function () {
      // An explorer without what Inkline selects with, as a later Obsidian
      // could be: the click opens the full editor alone, as in 1.3.3.
      await open("Open.md", "live");
      await explorerItem("One.ink.png");
      await browser.executeObsidian(({ app }) => {
        const [leaf] = app.workspace.getLeavesOfType("file-explorer");
        const tree: unknown = Reflect.get(leaf?.view ?? {}, "tree");
        if (typeof tree !== "object" || tree === null) {
          throw new Error("no tree");
        }
        Reflect.set(tree, "handleItemSelection", undefined);
      });
      try {
        await recordViews();
        await click(await placeOf(await explorerItem("One.ink.png")));
        await browser.waitUntil(() => pageActive("One.ink.png"), {
          timeoutMsg: "no full editor on One",
        });
        await browser.pause(settleMs);
        expect(await pages()).toEqual(["One.ink.png"]);
        expect(
          (await viewsSet()).filter((view) => view.type !== pageType),
        ).toEqual([]);
      } finally {
        await browser.executeObsidian(({ app }) => {
          const [leaf] = app.workspace.getLeavesOfType("file-explorer");
          const tree: unknown = Reflect.get(leaf?.view ?? {}, "tree");
          if (typeof tree === "object" && tree !== null) {
            Reflect.deleteProperty(tree, "handleItemSelection");
          }
        });
      }
    });

    it("opens an ordinary picture as before", async function () {
      await open("Open.md", "live");
      await click(await placeOf(await explorerItem("photo.png")));
      await browser.waitUntil(
        async () => (await activeView()).file === "photo.png",
      );
      expect(await activeView()).toEqual({ type: "image", file: "photo.png" });
      expect(await pages()).toEqual([]);
      // In the note's tab, whose Back goes to the note. Obsidian shows the
      // picture before it has finished opening it, and until then Back only
      // says that the tab is busy.
      await browser.waitUntil(async () =>
        browser.executeObsidian(({ app }) => {
          const leaf = app.workspace.getMostRecentLeaf();
          return leaf !== null && Reflect.get(leaf, "working") !== true;
        }),
      );
      await browser.executeObsidian(async ({ app }) => {
        const history: unknown = Reflect.get(
          app.workspace.getMostRecentLeaf() ?? {},
          "history",
        );
        const back: unknown =
          typeof history === "object" && history !== null
            ? Reflect.get(history, "back")
            : undefined;
        if (typeof back !== "function") throw new Error("no history");
        await Reflect.apply(back, history, []);
      });
      await browser.waitUntil(
        async () => (await activeView()).file === "Open.md",
      );
    });

    it("still opens an ink as a picture on purpose", async function () {
      // With Ctrl or Cmd, in a new tab, as for any file.
      await open("Open.md", "live");
      const mod = process.platform === "darwin" ? Key.Command : Key.Ctrl;
      await clickHolding(await placeOf(await explorerItem("One.ink.png")), mod);
      await browser.waitUntil(
        async () => (await activeView()).file === "One.ink.png",
      );
      expect(await activeView()).toEqual({
        type: "image",
        file: "One.ink.png",
      });
      expect(await pages()).toEqual([]);
      await oneEmptyTab();
      // From the file's menu.
      await rightClick(await placeOf(await explorerItem("One.ink.png")));
      await menuWith("Open in new tab");
      await choose("Open in new tab");
      await browser.waitUntil(
        async () => (await activeView()).file === "One.ink.png",
      );
      expect(await activeView()).toEqual({
        type: "image",
        file: "One.ink.png",
      });
      expect(await pages()).toEqual([]);
    });

    it("opens the full editor's tab again at startup", async function () {
      await open("Open.md", "live");
      await click(await placeOf(await explorerItem("Two.ink.png")));
      await browser.waitUntil(() => pageActive("Two.ink.png"));
      await browser.executeObsidian(async ({ app }) => {
        await app.workspace.requestSaveLayout.run();
      });
      await browser.reloadObsidian();
      await loadModules();
      await browser.waitUntil(() => pageActive("Two.ink.png"), {
        timeoutMsg: "the full editor did not come back",
      });
      await browser.$(".inkline-editor").waitForExist();
      expect(await pages()).toEqual(["Two.ink.png"]);
      const types = await browser.executeObsidian(({ app }) => {
        const found: string[] = [];
        app.workspace.iterateRootLeaves((leaf) => {
          found.push(leaf.getViewState().type);
        });
        return found;
      });
      expect(types).not.toContain("image");
    });
  });
});
