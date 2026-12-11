// Inkline's screens in a right-to-left interface, with Obsidian's interface in
// Hebrew, and the same checks in English, whose layout must stay as it was.
// Where a list puts a picture and text is read from their boxes, and from the
// boxes of the text's characters.

import { browser, expect } from "@wdio/globals";
import { loadModules } from "../support/browser.ts";
import { waitForEditor } from "../support/editor.ts";
import { warmUpPointer } from "../support/hover.ts";
import { closeEditor } from "../support/menus.ts";
import { openAtMarker } from "../support/notes.ts";
import { type Box, boxOf } from "../support/pointer.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";
import { createSymbol } from "../support/vault-files.ts";
import { framesDrawn } from "../support/waits.ts";

/** The note the lists insert into. */
const note = "List.md";

/** A symbol narrower than a list's column, so that it shows where it sits. */
const narrow = "dot";

/** What the editor's Draw button says when pointed at. */
const drawTooltip = "Draw: add ink freehand (D)";

/** A list of symbols, and how to show it. */
interface List {
  readonly name: string;
  readonly rows: string;
  readonly open: () => Promise<void>;
}

const lists: readonly List[] = [
  {
    name: "the ;; list",
    // The inks' rows: the offer to draw a new one has no picture or folder.
    rows: ".suggestion-container .suggestion-item:not(.inkline-suggestion-offer)",
    open: async () => {
      await openAtMarker(note, "HERE");
      await browser.keys([";", ";"]);
    },
  },
  {
    name: "Insert existing ink",
    rows: ".prompt .suggestion-item",
    open: async () => {
      await openAtMarker(note, "HERE");
      await browser.executeObsidianCommand("inkline:insert-existing-symbol");
    },
  },
  {
    name: "Copy from",
    rows: ".prompt .suggestion-item",
    open: async () => {
      await openAtMarker(note, "HERE");
      await browser.executeObsidianCommand("inkline:insert-symbol");
      await waitForEditor();
      await browser.keys(["c"]);
    },
  },
];

/** Where a list's row puts the picture of `narrow`. */
interface Placed {
  /** The picture's box and the name's, in the window's pixels. */
  pictureLeft: number;
  pictureRight: number;
  nameLeft: number;
  nameRight: number;
  /**
   * The space the picture's column gives it across, and the widths of the
   * line before the text, on its left and its right.
   */
  column: { start: number; end: number };
  lineLeft: number;
  lineRight: number;
}

/**
 * Switches Obsidian's interface to `language`, which takes a restart, as
 * choosing it in Obsidian's settings does, unless it is the language already.
 */
async function useLanguage(language: "en" | "he"): Promise<void> {
  const changed = await browser.execute((wanted) => {
    // Obsidian keeps the interface's language for the whole app, under this
    // key of its own in the window's storage: a vault's storage, which
    // plugins use for their own data, holds its keys apart from it. Without
    // it, the interface is in English.
    const stored = window.localStorage;
    if ((stored.getItem("language") ?? "en") === wanted) return false;
    if (wanted === "en") stored.removeItem("language");
    else stored.setItem("language", wanted);
    return true;
  }, language);
  if (changed) await browser.reloadObsidian();
  await loadModules();
  const rtl = await browser.execute(() =>
    document.body.classList.contains("mod-rtl"),
  );
  expect(rtl).toBe(language === "he");
}

/**
 * Waits until the rows of `selector` show every symbol's picture: loaded, and
 * laid out with a width, which a sidebar's tab not shown yet gives none.
 */
async function waitForRows(selector: string): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute((rows) => {
        const pictures = Array.from(
          document.querySelectorAll<HTMLImageElement>(`${rows} img`),
        );
        return (
          pictures.length === 2 &&
          pictures.every(
            (picture) =>
              picture.complete &&
              picture.classList.contains("inkline-symbol") &&
              picture.getBoundingClientRect().width > 0,
          )
        );
      }, selector),
    { timeoutMsg: `no rows in ${selector}` },
  );
}

/** Where the row of `narrow` in `rows` puts its picture. */
async function placed(rows: string): Promise<Placed> {
  return browser.execute(
    (selector, name) => {
      for (const row of Array.from(document.querySelectorAll(selector))) {
        const label = row.querySelector(".inkline-suggestion-name");
        const image = row.querySelector("img");
        const text = row.querySelector(".inkline-suggestion-text");
        if (label?.textContent !== name || image === null || text === null) {
          continue;
        }
        image.scrollIntoView({ block: "nearest" });
        const shown = image.getBoundingClientRect();
        const named = label.getBoundingClientRect();
        const style = getComputedStyle(row);
        const gap = Number.parseFloat(style.columnGap);
        const outer = row.getBoundingClientRect();
        const inner = text.getBoundingClientRect();
        const lines = getComputedStyle(text);
        return {
          pictureLeft: shown.left,
          pictureRight: shown.right,
          nameLeft: named.left,
          nameRight: named.right,
          column:
            style.direction === "rtl"
              ? {
                  start: inner.right + gap,
                  end: outer.right - Number.parseFloat(style.paddingRight),
                }
              : {
                  start: outer.left + Number.parseFloat(style.paddingLeft),
                  end: inner.left - gap,
                },
          lineLeft: Number.parseFloat(lines.borderLeftWidth),
          lineRight: Number.parseFloat(lines.borderRightWidth),
        };
      }
      throw new Error(`no ${name} in ${selector}`);
    },
    rows,
    narrow,
  );
}

/**
 * The boxes of the characters at `at` in the first text in `scope` that holds
 * `text`, counted from the start of `text`, or from its end when negative.
 */
async function charBoxes(
  scope: string,
  text: string,
  at: readonly number[],
): Promise<Box[]> {
  return browser.execute(
    (selector, wanted, offsets) => {
      for (const root of Array.from(document.querySelectorAll(selector))) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const start = (node.nodeValue ?? "").indexOf(wanted);
          if (start === -1) continue;
          return offsets.map((offset) => {
            const range = document.createRange();
            const from = start + (offset < 0 ? wanted.length + offset : offset);
            range.setStart(node, from);
            range.setEnd(node, from + 1);
            const box = range.getBoundingClientRect();
            return {
              left: box.left,
              right: box.right,
              top: box.top,
              bottom: box.bottom,
            };
          });
        }
      }
      throw new Error(`no "${wanted}" in ${selector}`);
    },
    scope,
    text,
    at,
  );
}

/**
 * Checks that `text` in `scope` ends with its last character just after the
 * one before it, on its line, as English puts a full stop or an ellipsis, and
 * starts with its first character before its second.
 */
async function expectInOrder(scope: string, text: string): Promise<void> {
  const [first, second, before, last] = await charBoxes(
    scope,
    text,
    [0, 1, -2, -1],
  );
  if (
    first === undefined ||
    second === undefined ||
    before === undefined ||
    last === undefined
  ) {
    throw new Error(`no boxes for "${text}"`);
  }
  expect(Math.abs(last.top - before.top)).toBeLessThan(1);
  expect(Math.abs(last.left - before.right)).toBeLessThan(1.5);
  expect(Math.abs(second.left - first.right)).toBeLessThan(1.5);
}

/**
 * Whether `text` in `scope` is laid out in order, as {@link expectInOrder}
 * checks: its last character just after the one before it, on its line, and
 * its first before its second. With the boxes, for a failure's message.
 */
async function inOrder(
  scope: string,
  text: string,
): Promise<{ ordered: boolean; boxes: string }> {
  const [first, second, before, last] = await charBoxes(
    scope,
    text,
    [0, 1, -2, -1],
  );
  if (
    first === undefined ||
    second === undefined ||
    before === undefined ||
    last === undefined
  ) {
    throw new Error(`no boxes for "${text}"`);
  }
  const ordered =
    Math.abs(last.top - before.top) < 1 &&
    Math.abs(last.left - before.right) < 1.5 &&
    Math.abs(second.left - first.right) < 1.5;
  const at = (box: Box) =>
    `${box.left.toFixed(1)}-${box.right.toFixed(1)}@${box.top.toFixed(1)}`;
  return {
    ordered,
    boxes: `first ${at(first)}, second ${at(second)}, before last ${at(before)}, last ${at(last)}`,
  };
}

/** Waits for a notice that says `text`. */
async function waitForNoticeOf(text: string): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (wanted) =>
          Array.from(document.querySelectorAll(".notice")).some(
            (notice) => notice.textContent === wanted,
          ),
        text,
      ),
    { timeoutMsg: `no notice "${text}"` },
  );
}

/** Closes every notice. */
async function closeNotices(): Promise<void> {
  await browser.execute(() => {
    for (const notice of document.querySelectorAll(".notice")) notice.remove();
  });
}

/**
 * Rests the mouse on `selector` until Obsidian shows the tooltip `text`,
 * moving it a little each time, as Obsidian shows a mouse no tooltip until it
 * has seen it move twice (#270).
 */
async function showTooltip(selector: string, text: string): Promise<void> {
  const element = await browser.$(selector).getElement();
  let step = 0;
  let shown = "";
  try {
    await browser.waitUntil(async () => {
      step++;
      await browser
        .action("pointer", { parameters: { pointerType: "mouse" } })
        .move({ origin: element, x: step % 2 === 0 ? -2 : 2, y: 0 })
        .perform();
      shown = await browser.execute(
        () => document.querySelector(".tooltip")?.textContent ?? "",
      );
      return shown === text;
    });
  } catch (error) {
    throw new Error(`wanted the tooltip "${text}", but saw "${shown}"`, {
      cause: error,
    });
  }
}

/** The box of each line of the first text in `scope`, top first. */
async function lineBoxes(scope: string): Promise<Box[]> {
  return browser.execute((selector) => {
    const root = document.querySelector(selector);
    const text = root?.firstChild;
    if (text === null || text === undefined) throw new Error(`no ${selector}`);
    const range = document.createRange();
    range.selectNodeContents(text);
    return Array.from(range.getClientRects()).map((box) => ({
      left: box.left,
      right: box.right,
      top: box.top,
      bottom: box.bottom,
    }));
  }, scope);
}

/** Opens Inkline's settings, in their own window or in the main one. */
async function openSettings(): Promise<string> {
  const main = await browser.getWindowHandle();
  await browser.executeObsidianCommand("app:open-settings");
  await browser.waitUntil(
    async () => {
      for (const handle of await browser.getWindowHandles()) {
        await browser.switchToWindow(handle);
        if (await browser.$(".vertical-tab-nav-item=Inkline").isExisting()) {
          return true;
        }
      }
      return false;
    },
    { timeoutMsg: "Inkline's settings did not open" },
  );
  await browser.$(".vertical-tab-nav-item=Inkline").click();
  await browser.$(".setting-item-name=Insert trigger").waitForDisplayed();
  return main;
}

/** Closes the settings opened by {@link openSettings} from `main`. */
async function closeSettings(main: string): Promise<void> {
  if ((await browser.getWindowHandle()) !== main) {
    await browser.closeWindow();
    await browser.switchToWindow(main);
  } else {
    await browser.keys(["Escape"]);
  }
  await browser.$(".vertical-tab-content").waitForExist({ reverse: true });
}

for (const language of ["en", "he"] as const) {
  const rtl = language === "he";
  const interfaceName = rtl ? "a right-to-left interface" : "English";

  describe(`Inkline's screens in ${interfaceName}`, function () {
    before(async function () {
      await useLanguage(language);
    });

    beforeEach(async function () {
      await startOver();
      await browser.executeObsidian(({ app }) => {
        app.workspace.detachLeavesOfType("inkline-library");
      });
      await createSymbol(`${narrow}.ink.png`, [400]);
      await createSymbol("wide one.ink.png", [400, 3000]);
      await browser.executeObsidian(async ({ app }, path) => {
        await app.vault.create(path, "The door reads HERE today.\n");
      }, note);
    });

    afterEach(async function () {
      await browser.execute(() => {
        document.documentElement.removeClass("inkline-stored-color");
      });
    });

    after(async function () {
      if (rtl) await useLanguage("en");
    });

    for (const list of lists) {
      it(`centres a picture in its column, before a line, in ${list.name}, in the text colour and its stored colour`, async function () {
        await list.open();
        await waitForRows(list.rows);
        // The stored colour is a class on the window's root, which only the
        // style answers to, so the list open in the text colour shows it too.
        for (const stored of [false, true]) {
          if (stored) {
            await browser.execute(() => {
              document.documentElement.addClass("inkline-stored-color");
            });
            // Drawn so, for the screenshot.
            await framesDrawn();
          }
          const row = await placed(list.rows);
          await saveScreenshot(
            `${language}-${list.name.replace(/\W+/g, "-")}-${stored ? "stored" : "text"}`,
          );
          // The column is before the name, which is the right in a mirrored
          // row.
          if (rtl) expect(row.pictureLeft).toBeGreaterThan(row.nameRight);
          else expect(row.pictureRight).toBeLessThan(row.nameLeft);
          // The picture is centred across the column, and the line is at the
          // text's start: its right in a mirrored row.
          const middle = (row.pictureLeft + row.pictureRight) / 2;
          expect(
            Math.abs(middle - (row.column.start + row.column.end) / 2),
          ).toBeLessThan(1);
          expect(rtl ? row.lineRight : row.lineLeft).toBeGreaterThan(0);
          expect(rtl ? row.lineLeft : row.lineRight).toBe(0);
        }
      });
    }

    it("mirrors the library's cards, each symbol in its button's middle, in the text colour and its stored colour", async function () {
      await browser.executeObsidianCommand("inkline:show-library");
      await waitForRows(".inkline-library-symbol");
      for (const stored of [false, true]) {
        if (stored) {
          await browser.execute(() => {
            document.documentElement.addClass("inkline-stored-color");
          });
          await framesDrawn();
        }
        const card = await browser.execute((path) => {
          const found = document.querySelector(
            `.inkline-library-symbol[data-inkline-path="${path}"]`,
          );
          const box = (selector: string): Box => {
            const part = found?.querySelector(selector);
            if (part === null || part === undefined) {
              throw new Error(`no ${selector}`);
            }
            const { left, right, top, bottom } = part.getBoundingClientRect();
            return { left, right, top, bottom };
          };
          return {
            insert: box(".inkline-library-insert"),
            picture: box(".inkline-library-picture"),
            name: box(".inkline-library-name"),
            uses: box(".inkline-library-uses"),
          };
        }, `${narrow}.ink.png`);
        await saveScreenshot(
          `${language}-the-library-${stored ? "stored" : "text"}`,
        );
        // The symbol first, at the start, then the name, then the buttons:
        // from the right in a mirrored card.
        if (rtl) {
          expect(card.insert.left).toBeGreaterThan(card.name.right);
          expect(card.name.left).toBeGreaterThan(card.uses.right);
        } else {
          expect(card.insert.right).toBeLessThan(card.name.left);
          expect(card.name.right).toBeLessThan(card.uses.left);
        }
        // The symbol is in its button's middle either way, so nothing about
        // it is mirrored.
        const across = (box: Box) => (box.left + box.right) / 2;
        const down = (box: Box) => (box.top + box.bottom) / 2;
        expect(
          Math.abs(across(card.picture) - across(card.insert)),
        ).toBeLessThan(0.75);
        expect(Math.abs(down(card.picture) - down(card.insert))).toBeLessThan(
          0.75,
        );
      }
    });

    it("keeps the editor's English in order, where its layout puts it", async function () {
      await openAtMarker(note, "HERE");
      await browser.executeObsidianCommand("inkline:insert-symbol");
      await waitForEditor();
      await expectInOrder(".inkline-tool-name", "Draw:");
      // Trace's row starts with its name and hints at what to do.
      await browser.$('[data-inkline-button="trace"]').click();
      await saveScreenshot(`${language}-editor`);
      await expectInOrder(".inkline-tool-name", "Trace:");
      await expectInOrder(
        ".inkline-hint",
        "Paste, drop, or choose a picture to trace over it.",
      );
      await expectInOrder(".inkline-preview", "in it.");
      // The preview's symbol is between the words around it.
      const [withEnd] = await charBoxes(".inkline-preview", "with ", [-2]);
      const [inStart] = await charBoxes(".inkline-preview", " in it.", [1]);
      const ink = await boxOf(".inkline-preview-ink");
      if (withEnd === undefined || inStart === undefined) {
        throw new Error("no preview text");
      }
      expect(ink.left).toBeGreaterThanOrEqual(withEnd.right - 0.5);
      expect(ink.right).toBeLessThanOrEqual(inStart.left + 0.5);
      // The layout is still mirrored: the tool column is at the start,
      // before the drawing, and the preview line stays at the start of its
      // space.
      const column = await boxOf(".inkline-tools");
      const drawing = await boxOf(".inkline-main");
      const line = await boxOf(".inkline-preview");
      const [lineStart] = await charBoxes(".inkline-preview", "A line", [0]);
      const [lineEnd] = await charBoxes(".inkline-preview", " in it.", [-1]);
      if (lineStart === undefined || lineEnd === undefined) {
        throw new Error("no preview text");
      }
      if (rtl) {
        expect(column.left).toBeGreaterThanOrEqual(drawing.right);
        expect(Math.abs(line.right - lineEnd.right)).toBeLessThan(1.5);
      } else {
        expect(column.right).toBeLessThanOrEqual(drawing.left);
        expect(Math.abs(lineStart.left - line.left)).toBeLessThan(1.5);
      }
      // And in the editor's Help.
      await browser.$('[data-inkline-button="help"]').click();
      await browser.$(".inkline-help").waitForDisplayed();
      await saveScreenshot(`${language}-help`);
      await expectInOrder(".inkline-help", "reuse it in your notes.");
      await expectInOrder(".inkline-help", "the saved image's side edges.");
      // A paragraph's lines start at its start: the right, in a mirrored
      // layout, though each runs left to right.
      const paragraph = await boxOf(".inkline-help p");
      const [opening] = await charBoxes(".inkline-help p", "Draw a", [0]);
      const [firstLine] = await lineBoxes(".inkline-help p");
      if (opening === undefined || firstLine === undefined) {
        throw new Error("no Help text");
      }
      if (rtl) {
        expect(Math.abs(paragraph.right - firstLine.right)).toBeLessThan(1.5);
        expect(opening.left - firstLine.left).toBeLessThan(1.5);
      } else {
        expect(Math.abs(opening.left - paragraph.left)).toBeLessThan(1.5);
      }
    });

    it("keeps the library's English in order", async function () {
      await browser.executeObsidianCommand("inkline:show-library");
      const filter = browser.$(".inkline-library-search");
      await filter.waitForDisplayed();
      await filter.setValue("nothing is called this");
      const empty = "No inks match.";
      await browser.$(`div=${empty}`).waitForDisplayed();
      await saveScreenshot(`${language}-library-empty`);
      await expectInOrder(".inkline-library", empty);
    });

    // Notices and tooltips are Obsidian's, shared by every plugin, and its
    // stylesheet lays both out from the right in a right-to-left interface
    // (#267). Each is measured, Inkline's and one that is not Inkline's,
    // before any is checked, so that a failure reports them all.
    it("keeps the English of Inkline's notices and tooltips in order, and changes no one else's", async function () {
      const measured: Record<string, { ordered: boolean; boxes: string }> = {};
      // A notice of Inkline's, from Insert existing ink with no symbols.
      await browser.executeObsidian(async ({ app }) => {
        for (const file of app.vault.getFiles()) {
          if (file.path.endsWith(".ink.png")) await app.vault.delete(file);
        }
      });
      await openAtMarker(note, "HERE");
      const empty = "There are no inks to insert yet.";
      await browser.executeObsidianCommand("inkline:insert-existing-symbol");
      // Measured at once, as it goes after a few seconds. Its words are
      // exactly Inkline's, with nothing added to keep their order.
      await waitForNoticeOf(empty);
      measured["Inkline's notice"] = await inOrder(".notice", empty);
      // And an English one that another plugin could show, which stays.
      const other = "Another plugin's notice, as it was.";
      await browser.executeObsidian(({ obsidian }, text) => {
        new obsidian.Notice(text, 0);
      }, other);
      await waitForNoticeOf(other);
      measured["another notice"] = await inOrder(".notice", other);
      await saveScreenshot(`${language}-notices`);
      await closeNotices();
      // A tooltip of Inkline's, on the editor's Draw button. Obsidian's
      // stylesheet says to lay tooltips out from the right too, but they
      // keep their order there, Inkline's and others' alike, so Inkline
      // leaves them as they are: these check that they stay so.
      await browser.executeObsidianCommand("inkline:insert-symbol");
      await waitForEditor();
      await warmUpPointer();
      await showTooltip('[data-inkline-button="draw"]', drawTooltip);
      await saveScreenshot(`${language}-tooltip`);
      measured["Inkline's tooltip"] = await inOrder(".tooltip", drawTooltip);
      const directions = await browser.execute(() => {
        const tooltip = document.querySelector(".tooltip");
        return tooltip === null ? "" : getComputedStyle(tooltip).direction;
      });
      await closeEditor();
      // A symbol's name, in a note.
      await createSymbol("tower (old).ink.png", [400]);
      await browser.executeObsidian(async ({ app }) => {
        const file = await app.vault.create(
          "Named.md",
          "A tower ![[tower (old).ink.png]] here.\n",
        );
        await app.workspace
          .getLeaf(false)
          .openFile(file, { state: { mode: "preview" } });
      });
      const image = ".markdown-reading-view img.inkline-symbol";
      await browser.$(image).waitForDisplayed();
      await showTooltip(image, "tower (old)");
      measured["a symbol's name"] = await inOrder(".tooltip", "tower (old)");
      // An English tooltip that another plugin could show.
      await browser.executeObsidian(({ obsidian }) => {
        const target = document.querySelector(".workspace-ribbon");
        if (!(target instanceof HTMLElement)) throw new Error("no ribbon");
        obsidian.displayTooltip(target, "Another plugin (P)");
      });
      await browser.$(".tooltip").waitForDisplayed();
      measured["another tooltip"] = await inOrder(
        ".tooltip",
        "Another plugin (P)",
      );
      console.log(
        `${language}: ${JSON.stringify(measured)}, a tooltip's direction ${directions}`,
      );
      // In a right-to-left interface, another plugin's notice still puts its
      // full stop at the start, as it did, which also shows that this would
      // see the fault in Inkline's.
      for (const [what, { ordered, boxes }] of Object.entries(measured)) {
        expect({ what, ordered, boxes }).toEqual({
          what,
          ordered: !(rtl && what === "another notice"),
          boxes,
        });
      }
    });

    // Obsidian lays the settings out, and keeps their order itself.
    it("keeps the settings' English in order", async function () {
      const main = await openSettings();
      try {
        await saveScreenshot(`${language}-settings`);
        await expectInOrder(
          ".vertical-tab-content",
          "show their stored gray pixels.",
        );
        await expectInOrder(".vertical-tab-content", "for something else.");
      } finally {
        await closeSettings(main);
      }
    });
  });
}
