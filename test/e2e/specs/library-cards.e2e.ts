// The library's cards (#582), in real Obsidian: a card for each symbol, its
// symbol's button sized as the symbol is in a note and at least square, its
// name and folder on one line each, and Uses over Details beside them, or
// under them from Ink size 200% on, or in a row of their own under the symbol
// and the name in a narrow sidebar, across Ink size's range, in the stored
// colour, and beside a picture that will not load; the filters pinned while
// the cards scroll under them; a folder's path shortened to fit, and the top
// folder in a style of its own; a name in a right-to-left script; a card that
// stays where it is as Uses and Details open and close; and what a card does:
// inserting, filtering, opening a note, editing readings and translations,
// and renaming, and a card going with its deleted file. Positions are read
// back from Obsidian. Every symbol and note is synthetic.

import { browser, expect } from "@wdio/globals";
import { Key } from "webdriverio";
import { loadModules } from "../support/browser.ts";
import { createSymbol, openAtMarker, startOver } from "../support/editor.ts";
import { saveClip, saveScreenshot } from "../support/screenshots.ts";
import { setSymbolScale } from "../support/settings.ts";
import { fieldsOf, symbolWith } from "../support/symbol-text.ts";
import { framesDrawn } from "../support/waits.ts";
import {
  moveLibraryBack,
  moveLibraryToPopout,
  setLibraryWidth,
} from "../support/windows.ts";

/**
 * The Ink size, in percent, from which every card puts Uses and Details
 * under its folder rather than beside its name (twoColumnsFrom in view.ts).
 */
const twoColumnsPercent = 200;

/**
 * The least room a name keeps beside its symbol, in ems of its font, before
 * Uses and Details go to a row of their own (nameAtLeast in view.ts).
 */
const nameAtLeast = 6;

/**
 * How a card's first line is laid out: the symbol, the name and folder, and
 * Uses over Details on one line; Uses and Details under the folder from Ink
 * size 200% on; or, where one line leaves the name too little room, Uses and
 * Details in a row of their own under the symbol and the name (#620).
 */
type Layout = "one line" | "two columns" | "narrow";

/** Ink size's bounds and step, as settings.ts gives them, in percent. */
async function sizeRange(): Promise<{
  min: number;
  max: number;
  step: number;
}> {
  return browser.execute(() => ({
    ...window.inklineTest.settings.symbolScaleRange,
  }));
}

/** Obsidian's default note text, in pixels, and a larger one. */
const defaultText = 16;
const largerText = 20;

/** Obsidian's default for a sidebar, and the narrowest it can be dragged to. */
const defaultSidebar = 300;
const narrowestSidebar = 200;

/** The space a symbol's button keeps around it: Obsidian's `--size-4-1`. */
const buttonPadding = 4;

/** The space between a card's parts across: Obsidian's `--size-4-2`. */
const gap = 8;

/** A folder deep enough to shorten, and the name of its symbol. */
const deepFolder = "Glyphs/Early/Archaic/Verbs/Motion";
const deepPath = `${deepFolder}/to walk.ink.png`;

/** A name in a right-to-left script, too long for its card. */
const longHebrew = "שער האבן הגדול שבעיר העתיקה ליד הנהר";
const shortHebrew = "שער";

/** A name too long for its card. */
const longName =
  "a name long enough to go on past the end of its card in any sidebar";

/** The symbols, by path, and the x of each of their strokes. */
const symbols: readonly (readonly [string, readonly number[]])[] = [
  ["dot.ink.png", [400]],
  [deepPath, [400, 1600]],
  ["Glyphs/Numerals/three.ink.png", [400, 4000, 8600]],
  [`Glyphs/${longHebrew}.ink.png`, [400, 1600]],
  [`Glyphs/${shortHebrew}.ink.png`, [400]],
  [`Glyphs/${longName}.ink.png`, [400]],
];

/** A box's edges, in the window's pixels. */
interface Edges {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** A card, as laid out. */
interface Card {
  readonly path: string;
  readonly card: Edges;
  /** The card's box inside its border and padding. */
  readonly inner: Edges;
  readonly insert: Edges;
  readonly picture: Edges;
  /** The picture's width over its height, as its file has it. */
  readonly ratio: number;
  readonly name: Edges;
  readonly folder: Edges;
  /** What the folder line shows, and the whole path screen readers read. */
  readonly folderText: string;
  readonly folderFull: string;
  readonly uses: Edges;
  readonly edit: Edges;
  /** Whether a line of text is cut off or wraps. */
  readonly nameCut: boolean;
  readonly folderCut: boolean;
  /** The height of one line of the name and of the folder. */
  readonly nameLine: number;
  readonly folderLine: number;
  /** The size of the name's font, in pixels. */
  readonly nameFont: number;
}

/** The library as laid out now. */
interface Shown {
  readonly pinned: Edges;
  /** The filter and the folder field, above the cards. */
  readonly search: Edges;
  readonly folderField: Edges;
  readonly list: Edges;
  readonly listScroll: { client: number; scroll: number };
  readonly twoColumns: boolean;
  readonly narrow: boolean;
  readonly cards: Card[];
}

/** How the library lays its cards out now. */
function layoutOf(shown: Shown): Layout {
  if (shown.twoColumns) return "two columns";
  return shown.narrow ? "narrow" : "one line";
}

/** Sets the right sidebar's width, as dragging its edge does. */
async function setSidebar(width: number): Promise<void> {
  await browser.executeObsidian(({ app }, size) => {
    const sidebar = app.workspace.rightSplit;
    const setSize: unknown = Reflect.get(sidebar, "setSize");
    if (typeof setSize !== "function") throw new Error("no sidebar size");
    Reflect.apply(setSize, sidebar, [size]);
  }, width);
  await browser.waitUntil(
    async () =>
      (await browser.execute(
        () =>
          document.querySelector(".inkline-library")?.getBoundingClientRect()
            .width,
      )) === width,
    { timeoutMsg: `the library is not ${String(width)} pixels wide` },
  );
}

async function useTheme(theme: "moonstone" | "obsidian"): Promise<void> {
  await browser.executeObsidian(({ app }, wanted) => {
    const change: unknown = Reflect.get(app, "changeTheme");
    if (typeof change !== "function") throw new Error("no themes");
    Reflect.apply(change, app, [wanted]);
  }, theme);
}

/**
 * Sets Ink size through Inkline's settings to `scale` (as a factor, such as
 * 4 for 400%), and sets note text size to `text` pixels on the body.
 */
async function useSizes(scale: number, text: number): Promise<void> {
  await setSymbolScale(Math.round(scale * 100));
  await browser.execute((px) => {
    document.body.style.setProperty("--font-text-size", `${String(px)}px`);
  }, text);
}

/** Opens the library, and waits for every card's picture to load. */
async function showLibrary(count: number): Promise<void> {
  await browser.executeObsidianCommand("inkline:show-library");
  await browser.waitUntil(
    async () =>
      browser.execute((wanted) => {
        const pictures = Array.from(
          document.querySelectorAll<HTMLImageElement>(
            ".inkline-library-symbol img",
          ),
        );
        return (
          pictures.length === wanted &&
          pictures.every(
            (picture) =>
              picture.complete &&
              picture.naturalWidth > 0 &&
              picture.classList.contains("inkline-symbol"),
          )
        );
      }, count),
    { timeoutMsg: `the library shows no ${String(count)} cards` },
  );
}

/** Measures the library as it shows now. */
async function measure(): Promise<Shown> {
  return browser.execute(() => {
    const edges = (element: Element): Edges => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { left, right, top, bottom };
    };
    const part = (within: ParentNode, selector: string): Element => {
      const found = within.querySelector(selector);
      if (found === null) throw new Error(`no ${selector}`);
      return found;
    };
    const list = part(document, ".inkline-library-list");
    const cut = (element: Element) =>
      element.scrollWidth > element.clientWidth ||
      element.scrollHeight > element.clientHeight;
    // A folder line shows its text as generated content: whether that is cut
    // off is how wide the text lays out in the line's font, against the line.
    const folderCut = (line: Element, text: string) => {
      const probe = document.createElement("span");
      probe.style.position = "absolute";
      probe.style.visibility = "hidden";
      probe.style.whiteSpace = "nowrap";
      probe.textContent = text;
      line.append(probe);
      const width = probe.getBoundingClientRect().width;
      probe.remove();
      return width > line.getBoundingClientRect().width + 0.5;
    };
    return {
      pinned: edges(part(document, ".inkline-library-pinned")),
      search: edges(part(document, ".inkline-library-search")),
      folderField: edges(part(document, "select.inkline-library-folder")),
      list: edges(list),
      listScroll: { client: list.clientWidth, scroll: list.scrollWidth },
      twoColumns: list.classList.contains("inkline-library-two-columns"),
      narrow: list.classList.contains("inkline-library-narrow"),
      cards: Array.from(list.querySelectorAll(".inkline-library-symbol")).map(
        (card) => {
          const style = getComputedStyle(card);
          const box = card.getBoundingClientRect();
          const inset = (side: "Top" | "Right" | "Bottom" | "Left") =>
            Number.parseFloat(style.getPropertyValue(`padding-${side}`)) +
            Number.parseFloat(
              style.getPropertyValue(`border-${side.toLowerCase()}-width`),
            );
          // A card made in one window keeps that window's prototypes in
          // another, where `instanceof` would not know them.
          const picture = part(card, "img");
          if (!picture.instanceOf(HTMLImageElement)) throw new Error("no img");
          const name = part(card, ".inkline-library-name");
          const folder = part(card, ".inkline-library-folder-name");
          return {
            path: card.getAttribute("data-inkline-path") ?? "",
            card: edges(card),
            inner: {
              left: box.left + inset("Left"),
              right: box.right - inset("Right"),
              top: box.top + inset("Top"),
              bottom: box.bottom - inset("Bottom"),
            },
            insert: edges(part(card, ".inkline-library-insert")),
            picture: edges(picture),
            ratio: picture.naturalWidth / picture.naturalHeight,
            name: edges(name),
            folder: edges(folder),
            folderText: folder.getAttribute("data-inkline-shown") ?? "",
            folderFull:
              folder.querySelector(".inkline-folder-full")?.textContent ?? "",
            uses: edges(part(card, ".inkline-library-uses")),
            edit: edges(part(card, ".inkline-library-edit")),
            nameCut: cut(name),
            folderCut: folderCut(
              folder,
              folder.getAttribute("data-inkline-shown") ?? "",
            ),
            nameLine: Number.parseFloat(getComputedStyle(name).lineHeight),
            folderLine: Number.parseFloat(getComputedStyle(folder).lineHeight),
            nameFont: Number.parseFloat(getComputedStyle(name).fontSize),
          };
        },
      ),
    };
  });
}

/** Waits for the cards to show symbols `height` pixels tall, and measures. */
async function measureAt(height: number): Promise<Shown> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (wanted) =>
          Array.from(
            document.querySelectorAll(".inkline-library-symbol img"),
          ).every(
            (picture) =>
              Math.abs(picture.getBoundingClientRect().height - wanted) < 0.5,
          ),
        height,
      ),
    { timeoutMsg: `the cards' symbols are not ${String(height)} pixels tall` },
  );
  // The cards are fitted in the frame after they are laid out.
  await framesDrawn();
  return measure();
}

/**
 * Checks that the filter and the folder field share a line while the cards'
 * first line holds Uses and Details, and take a line each, as wide as each
 * other, once the cards put those in a row of their own (#641).
 */
function expectFilters(shown: Shown): void {
  const { search, folderField: folder } = shown;
  if (layoutOf(shown) === "narrow") {
    expect(folder.top).toBeGreaterThanOrEqual(search.bottom - 0.5);
    expect(folder.left).toBeCloseTo(search.left, 0);
    expect(folder.right).toBeCloseTo(search.right, 0);
  } else {
    expect(folder.top).toBeCloseTo(search.top, 0);
    expect(folder.left).toBeGreaterThanOrEqual(search.right);
  }
}

/** The card of the symbol at `path`. */
function cardOf(shown: Shown, path: string): Card {
  const found = shown.cards.find((card) => card.path === path);
  if (found === undefined) throw new Error(`no card for ${path}`);
  return found;
}

/** The middle of a box, across and down. */
function middle(box: Edges): { x: number; y: number } {
  return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
}

/**
 * Checks a card laid out for a symbol `height` pixels tall: inside its card,
 * its symbol's button around the symbol, at least square, with the symbol in
 * its middle and in proportion, wider only where it is wider than the card,
 * and its name and folder on one line each; then Uses and Details, over each
 * other beside the name, or side by side under the folder, or side by side
 * under the symbol and the name, as `layout` lays them out.
 */
function expectCard(card: Card, height: number, layout: Layout): void {
  const { inner, insert, picture } = card;
  for (const box of [insert, card.name, card.folder, card.uses, card.edit]) {
    expect(box.left).toBeGreaterThanOrEqual(inner.left - 0.5);
    expect(box.right).toBeLessThanOrEqual(inner.right + 0.5);
    expect(box.top).toBeGreaterThanOrEqual(inner.top - 0.5);
  }
  // As tall as the symbol in a note, in a button that holds it and its
  // padding, at least square.
  expect(picture.bottom - picture.top).toBeCloseTo(height, 0);
  expect(insert.bottom - insert.top).toBeCloseTo(height + 2 * buttonPadding, 0);
  expect(insert.right - insert.left).toBeGreaterThanOrEqual(
    insert.bottom - insert.top - 0.5,
  );
  const [shown, held] = [middle(picture), middle(insert)];
  expect(Math.abs(shown.x - held.x)).toBeLessThan(0.75);
  expect(Math.abs(shown.y - held.y)).toBeLessThan(0.75);
  // At its width in a note, or shrunk evenly only to the card's width.
  const width = picture.right - picture.left;
  const room = inner.right - inner.left - 2 * buttonPadding;
  expect(width).toBeCloseTo(Math.min(height * card.ratio, room), 0);
  // One line each.
  expect(card.name.bottom - card.name.top).toBeLessThan(1.5 * card.nameLine);
  expect(card.folder.bottom - card.folder.top).toBeLessThan(
    1.5 * card.folderLine,
  );
  expect(card.folderCut).toBe(false);
  const sideBySide = () => {
    if (card.edit.top === card.uses.top) {
      expect(card.edit.left).toBeGreaterThan(card.uses.right);
    } else {
      expect(card.edit.top).toBeGreaterThanOrEqual(card.uses.bottom);
    }
  };
  if (layout === "two columns") {
    // Under the folder, side by side or wrapped, starting where the name
    // does, and the name and folder take the card's width.
    expect(card.uses.top).toBeGreaterThanOrEqual(card.folder.bottom - 0.5);
    expect(card.uses.left).toBeCloseTo(card.name.left, 0);
    expect(card.name.right).toBeCloseTo(inner.right, 0);
    sideBySide();
  } else if (layout === "narrow") {
    // The name and folder take what the symbol leaves, beside it, or under it
    // where that is less than the name's least room. Uses and Details are in
    // a row of their own under both, from the card's start.
    if (card.name.left >= insert.right - 0.5) {
      expect(card.name.right - card.name.left).toBeGreaterThanOrEqual(
        nameAtLeast * card.nameFont - 0.5,
      );
      expect(card.name.top).toBeLessThan(insert.bottom);
    } else {
      expect(card.name.top).toBeGreaterThanOrEqual(insert.bottom - 0.5);
      expect(card.name.left).toBeCloseTo(inner.left, 0);
    }
    expect(card.name.right).toBeCloseTo(inner.right, 0);
    expect(card.uses.top).toBeGreaterThanOrEqual(
      Math.max(insert.bottom, card.folder.bottom) - 0.5,
    );
    expect(card.uses.left).toBeCloseTo(inner.left, 0);
    sideBySide();
  } else {
    // Beside the name, Uses over Details, as wide as each other.
    expect(card.uses.left).toBeGreaterThanOrEqual(card.name.right);
    expect(card.edit.top).toBeGreaterThanOrEqual(card.uses.bottom);
    expect(card.edit.left).toBeCloseTo(card.uses.left, 0);
    expect(card.edit.right).toBeCloseTo(card.uses.right, 0);
    if (insert.right <= card.name.left) {
      expect(card.name.right).toBeLessThanOrEqual(card.uses.left);
    }
  }
}

/**
 * The stages a folder's path goes through as its card narrows: 0 whole, 1 its
 * first and last folder, 2 its last, 3 its last cut off.
 */
function stageOf(text: string): number {
  const parts = deepFolder.split("/");
  const first = parts[0] ?? "";
  const last = parts.at(-1) ?? "";
  if (text === deepFolder) return 0;
  if (text === `${first}/…/${last}`) return 1;
  if (text === `…/${last}`) return 2;
  if (/^…\/.+…$/u.test(text) || text === "…") return 3;
  throw new Error(`the folder line reads ${text}`);
}

/**
 * Whether the folder line of `path`'s card would cut `text` off, measured in
 * the line's own font, apart from the code that fits it.
 */
async function wouldOverflow(path: string, text: string): Promise<boolean> {
  return browser.execute(
    (wanted, said) => {
      const line = Array.from(
        document.querySelectorAll(".inkline-library-symbol"),
      )
        .find((card) => card.getAttribute("data-inkline-path") === wanted)
        ?.querySelector(".inkline-library-folder-name");
      if (line === null || line === undefined) throw new Error("no line");
      const probe = document.createElement("span");
      probe.style.position = "absolute";
      probe.style.visibility = "hidden";
      probe.style.whiteSpace = "nowrap";
      probe.textContent = said;
      line.append(probe);
      const width = probe.getBoundingClientRect().width;
      probe.remove();
      return width > line.getBoundingClientRect().width - 0.5;
    },
    path,
    text,
  );
}

/**
 * Checks that every folder line fits now, and that the deep folder's is
 * shortened no more than it has to be: the stage before the one it shows
 * would not fit. Gives the library as measured.
 */
async function expectFoldersFitted(): Promise<Shown> {
  const shown = await measure();
  for (const each of shown.cards) expect(each.folderCut).toBe(false);
  const parts = deepFolder.split("/");
  const longer = [
    deepFolder,
    `${parts[0] ?? ""}/…/${parts.at(-1) ?? ""}`,
    `…/${parts.at(-1) ?? ""}`,
  ][stageOf(cardOf(shown, deepPath).folderText) - 1];
  if (longer !== undefined) {
    expect(await wouldOverflow(deepPath, longer)).toBe(true);
  }
  return shown;
}

/** Where the card of `path` is, from the top of the list's view. */
async function cardTop(path: string): Promise<number> {
  return browser.execute((wanted) => {
    const list = document.querySelector(".inkline-library-list");
    const card = Array.from(
      document.querySelectorAll(".inkline-library-symbol"),
    ).find((found) => found.getAttribute("data-inkline-path") === wanted);
    if (list === null || card === undefined) throw new Error("no card");
    return card.getBoundingClientRect().top - list.getBoundingClientRect().top;
  }, path);
}

/** The card of `path`'s element. */
function card(path: string): ReturnType<typeof browser.$> {
  return browser.$(`.inkline-library-symbol[data-inkline-path="${path}"]`);
}

/** Saves a picture of the library pane, from its top to `bottom` at most. */
async function pictureOfLibrary(name: string, bottom?: number): Promise<void> {
  await browser
    .action("pointer")
    .move({ origin: "viewport", x: 40, y: 400 })
    .perform();
  const clip = await browser.execute((end) => {
    const leaf = document.querySelector(
      '.workspace-leaf-content[data-type="inkline-library"]',
    );
    if (leaf === null) throw new Error("no library");
    const whole = leaf.getBoundingClientRect();
    return {
      x: Math.floor(whole.left),
      y: Math.floor(whole.top),
      width: Math.ceil(whole.width),
      height: Math.ceil(
        Math.min(whole.bottom, end ?? whole.bottom) - whole.top,
      ),
    };
  }, bottom ?? null);
  await saveClip(name, clip);
}

/**
 * Moves the Ink size slider in Inkline's settings with `keys`, and waits
 * for Inkline to store `percent`. Obsidian opens its settings in a window of
 * their own in some versions, which closes again after.
 */
async function setSymbolSize(
  keys: readonly string[],
  percent: number,
): Promise<void> {
  const main = await browser.getWindowHandle();
  await browser.executeObsidianCommand("app:open-settings");
  try {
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
    const tab = browser.$(".vertical-tab-nav-item=Inkline");
    await tab.waitForDisplayed();
    await tab.click();
    const slider = browser.$(
      `//div[contains(concat(' ', normalize-space(@class), ' '), ' setting-item ')][.//div[contains(@class, 'setting-item-name')][normalize-space(.)="Ink size"]]//input`,
    );
    await slider.waitForDisplayed();
    await slider.click();
    await browser.keys([...keys]);
    await browser.waitUntil(
      async () =>
        browser.executeObsidian(async ({ plugins }, wanted) => {
          const stored: unknown = await plugins.inkline.loadData();
          return (
            typeof stored === "object" &&
            stored !== null &&
            Reflect.get(stored, "symbolScale") === wanted
          );
        }, percent),
      { timeoutMsg: `Ink size was not stored as ${String(percent)}%` },
    );
  } finally {
    const settings = await browser.getWindowHandle();
    if (settings === main) await browser.keys(["Escape"]);
    else await browser.closeWindow();
    await browser.switchToWindow(main);
    await browser.execute(() => {
      window.focus();
    });
    await browser.$(".vertical-tab-content").waitForExist({ reverse: true });
  }
}

describe("The library's cards", function () {
  before(async function () {
    await loadModules();
  });

  beforeEach(async function () {
    await startOver();
    await browser.executeObsidian(({ app }) => {
      app.workspace.detachLeavesOfType("inkline-library");
    });
    await setSidebarSoon(defaultSidebar);
    for (const [path, xs] of symbols) await createSymbol(path, xs);
  });

  afterEach(async function () {
    await useSizes(1, defaultText);
    await useTheme("moonstone");
    await browser.execute(() => {
      document.documentElement.removeClass("inkline-stored-color");
    });
    await browser.executeObsidian(({ app }) => {
      app.workspace.detachLeavesOfType("inkline-library");
    });
  });

  /** Sets the sidebar's width before the library is open to show it. */
  async function setSidebarSoon(width: number): Promise<void> {
    await browser.executeObsidian(({ app }, size) => {
      const sidebar = app.workspace.rightSplit;
      const setSize: unknown = Reflect.get(sidebar, "setSize");
      if (typeof setSize !== "function") throw new Error("no sidebar size");
      Reflect.apply(setSize, sidebar, [size]);
    }, width);
  }

  for (const [theme, name] of [
    ["moonstone", "light"],
    ["obsidian", "dark"],
  ] as const) {
    it(`shows each symbol as a card across Ink size's range, in the ${name} theme`, async function () {
      await useTheme(theme);
      await showLibrary(symbols.length);
      // A card stands out from the sidebar: a box with a border, in another
      // background.
      const look = await browser.execute(() => {
        const list = document.querySelector(".inkline-library-list");
        const first = document.querySelector(".inkline-library-symbol");
        if (list === null || first === null) throw new Error("no card");
        const style = getComputedStyle(first);
        return {
          card: style.backgroundColor,
          sidebar: getComputedStyle(list.closest(".workspace-leaf") ?? list)
            .backgroundColor,
          border: Number.parseFloat(style.borderTopWidth),
          borderStyle: style.borderTopStyle,
        };
      });
      expect(look.card).not.toBe(look.sidebar);
      expect(look.border).toBeGreaterThan(0);
      expect(look.borderStyle).toBe("solid");
      const range = await sizeRange();
      const switchAt = twoColumnsPercent / 100;
      for (const scale of [
        range.min / 100,
        1,
        1.5,
        (twoColumnsPercent - range.step) / 100,
        switchAt,
        3,
        range.max / 100,
      ]) {
        await useSizes(scale, defaultText);
        const height = 1.5 * defaultText * scale;
        const shown = await measureAt(height);
        // Two columns from 200% on, one line below it in the default
        // sidebar, and every card alike.
        expect(layoutOf(shown)).toBe(
          scale >= switchAt ? "two columns" : "one line",
        );
        expect(shown.cards).toHaveLength(symbols.length);
        for (const each of shown.cards) {
          expectCard(each, height, layoutOf(shown));
        }
        expect(shown.listScroll.scroll).toBeLessThanOrEqual(
          shown.listScroll.client,
        );
        // A wide symbol widens its button rather than shrinking, and the
        // name and folder take what it leaves.
        const three = cardOf(shown, "Glyphs/Numerals/three.ink.png");
        const dot = cardOf(shown, "dot.ink.png");
        expect(three.insert.right - three.insert.left).toBeGreaterThan(
          dot.insert.right - dot.insert.left + 10,
        );
        await saveScreenshot(`library-cards-${name}-${String(scale * 100)}`);
        if (theme === "obsidian" && [1, 2, 4].includes(scale)) {
          await pictureOfLibrary(`library-cards-${String(scale * 100)}`);
        }
      }
    });
  }

  it("keeps the cards inside a narrow sidebar in larger text, at the largest size", async function () {
    await showLibrary(symbols.length);
    await setSidebar(narrowestSidebar);
    const range = await sizeRange();
    const switchAt = twoColumnsPercent / 100;
    for (const scale of [1, switchAt, range.max / 100]) {
      await useSizes(scale, largerText);
      const height = 1.5 * largerText * scale;
      const shown = await measureAt(height);
      // Below 200%, Uses and Details go to a row of their own.
      expect(layoutOf(shown)).toBe(
        scale >= switchAt ? "two columns" : "narrow",
      );
      for (const each of shown.cards) {
        expectCard(each, height, layoutOf(shown));
      }
      expect(shown.listScroll.scroll).toBeLessThanOrEqual(
        shown.listScroll.client,
      );
      await saveScreenshot(`library-cards-narrow-${String(scale * 100)}`);
    }
  });

  for (const [theme, name] of [
    ["moonstone", "light"],
    ["obsidian", "dark"],
  ] as const) {
    it(`keeps the name beside the symbol in a narrow sidebar, with Uses and Details in a row below, in the ${name} theme`, async function () {
      await useTheme(theme);
      await browser.executeObsidian(async ({ app }) => {
        await app.vault.create("Dots.md", "A dot: ![[dot.ink.png]]\n");
      });
      await showLibrary(symbols.length);
      await browser.waitUntil(
        async () =>
          (await card("dot.ink.png").$(".inkline-library-uses").getText()) ===
          "Uses (1)",
      );
      const height = 1.5 * defaultText;
      const seen = new Set<Layout>();
      for (const width of [
        defaultSidebar,
        280,
        260,
        250,
        240,
        220,
        narrowestSidebar,
      ]) {
        await setSidebar(width);
        const shown = await measureAt(height);
        const layout = layoutOf(shown);
        seen.add(layout);
        for (const each of shown.cards) expectCard(each, height, layout);
        expectFilters(shown);
        expect(shown.listScroll.scroll).toBeLessThanOrEqual(
          shown.listScroll.client,
        );
        // Uses and Details go to a row of their own exactly when one line
        // would leave the name less than its least room beside a square
        // symbol's button: the dot's.
        const dot = cardOf(shown, "dot.ink.png");
        const buttons = Math.max(
          ...shown.cards.flatMap(({ uses, edit }) => [
            uses.right - uses.left,
            edit.right - edit.left,
          ]),
        );
        const left =
          dot.inner.right -
          dot.inner.left -
          (dot.insert.right - dot.insert.left) -
          2 * gap -
          buttons;
        const least = nameAtLeast * dot.nameFont;
        if (Math.abs(left - least) > 1) {
          expect(layout).toBe(left < least ? "narrow" : "one line");
        }
        // A square symbol keeps its name beside it, even in the narrowest
        // sidebar.
        expect(dot.name.left).toBeGreaterThanOrEqual(dot.insert.right);
        await pictureOfLibrary(
          `library-cards-${name}-sidebar-${String(width)}`,
          (shown.cards[1]?.card.bottom ?? 0) + gap,
        );
      }
      // The default sidebar keeps one line, and the narrowest has the row.
      expect(seen).toEqual(new Set<Layout>(["one line", "narrow"]));

      // Where even the name's least room is not left beside the symbol, the
      // name and folder go under it, with Uses and Details under them.
      await setLibraryWidth(160);
      const narrowest = await measureAt(height);
      expect(layoutOf(narrowest)).toBe("narrow");
      expectFilters(narrowest);
      for (const each of narrowest.cards) {
        expectCard(each, height, "narrow");
        expect(each.name.top).toBeGreaterThanOrEqual(each.insert.bottom - 0.5);
      }
      await pictureOfLibrary(
        `library-cards-${name}-pane-160`,
        (narrowest.cards[1]?.card.bottom ?? 0) + gap,
      );
      await setLibraryWidth(null);

      // From the keyboard, a card's buttons come in the order they did.
      await setSidebar(narrowestSidebar);
      await browser.execute(() => {
        document
          .querySelector<HTMLElement>(
            '.inkline-library-symbol[data-inkline-path="dot.ink.png"] .inkline-library-insert',
          )
          ?.focus();
      });
      const order: string[] = [];
      for (let press = 0; press < 2; press++) {
        await browser.keys(["Tab"]);
        order.push(
          await browser.execute(
            () =>
              document.activeElement?.getAttribute("data-inkline-role") ?? "",
          ),
        );
      }
      expect(order).toEqual(["uses", "edit"]);
    });
  }

  it("keeps one line in the default sidebar as the library opens, and as it redraws behind another tab", async function () {
    // Every class the list is given, from before it is made: a layout shown
    // for one frame would be gone before a measurement could see it.
    await browser.execute(() => {
      const narrow: boolean[] = [];
      Reflect.set(window, "inklineNarrowSeen", narrow);
      const watcher = new MutationObserver((records) => {
        for (const { target, oldValue } of records) {
          if (
            target instanceof Element &&
            target.classList.contains("inkline-library-list")
          ) {
            narrow.push(
              (oldValue ?? "").split(" ").includes("inkline-library-narrow"),
              target.classList.contains("inkline-library-narrow"),
            );
          }
        }
      });
      watcher.observe(document.body, {
        attributeFilter: ["class"],
        attributeOldValue: true,
        subtree: true,
      });
      Reflect.set(window, "inklineNarrowWatcher", watcher);
    });
    await showLibrary(symbols.length);
    // The library's tab goes behind another of the sidebar's, where a new
    // symbol has the library redraw its cards with no width to measure.
    await browser.executeObsidian(async ({ app }) => {
      const [library] = app.workspace.getLeavesOfType("inkline-library");
      if (library === undefined) throw new Error("no library");
      const others: (typeof library)[] = [];
      app.workspace.iterateAllLeaves((leaf) => {
        if (leaf !== library && leaf.parent === library.parent) {
          others.push(leaf);
        }
      });
      const [other] = others;
      if (other === undefined) throw new Error("no other tab");
      await app.workspace.revealLeaf(other);
    });
    await createSymbol("hidden.ink.png", [400]);
    await browser.waitUntil(
      async () =>
        browser.execute(
          (wanted) =>
            document.querySelector(".inkline-library-list")?.clientWidth ===
              0 &&
            document.querySelectorAll(".inkline-library-symbol").length ===
              wanted,
          symbols.length + 1,
        ),
      { timeoutMsg: "the hidden library did not redraw" },
    );
    await browser.executeObsidian(async ({ app }) => {
      const [library] = app.workspace.getLeavesOfType("inkline-library");
      if (library === undefined) throw new Error("no library");
      await app.workspace.revealLeaf(library);
    });
    await showLibrary(symbols.length + 1);
    await framesDrawn();
    // The frames drawn have let the watcher see every change before them.
    const seen = await browser.execute(() => {
      const watcher: unknown = Reflect.get(window, "inklineNarrowWatcher");
      if (watcher instanceof MutationObserver) watcher.disconnect();
      const narrow: unknown = Reflect.get(window, "inklineNarrowSeen");
      Reflect.deleteProperty(window, "inklineNarrowWatcher");
      Reflect.deleteProperty(window, "inklineNarrowSeen");
      return Array.isArray(narrow) ? narrow.map(Boolean) : [];
    });
    expect(seen).not.toContain(true);
    expect(layoutOf(await measure())).toBe("one line");
  });

  it("keeps the cards in shape in the stored colour, beside a picture that will not load", async function () {
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.createBinary(
        "broken.ink.png",
        new TextEncoder().encode("not a PNG").buffer,
      );
    });
    await browser.execute(() => {
      document.documentElement.addClass("inkline-stored-color");
    });
    await browser.executeObsidianCommand("inkline:show-library");
    await browser.waitUntil(
      async () =>
        browser.execute((wanted) => {
          const pictures = Array.from(
            document.querySelectorAll<HTMLImageElement>(
              ".inkline-library-symbol img",
            ),
          );
          return (
            pictures.length === wanted &&
            pictures.every(
              (picture) =>
                picture.complete &&
                picture.classList.contains("inkline-symbol"),
            )
          );
        }, symbols.length + 1),
      { timeoutMsg: "the library has not tried every picture" },
    );
    await framesDrawn();
    const shown = await measure();
    const height = 1.5 * defaultText;
    const broken = cardOf(shown, "broken.ink.png");
    for (const each of shown.cards) {
      if (each !== broken) expectCard(each, height, "one line");
    }
    // A stored colour is a picture in place of a mask, centred as the mask is.
    const placed = await browser.execute(() =>
      Array.from(
        document.querySelectorAll(".inkline-library-symbol img"),
        (picture) => {
          const style = getComputedStyle(picture);
          return `${style.objectFit} ${style.objectPosition}`;
        },
      ),
    );
    expect(new Set(placed)).toEqual(new Set(["contain 50% 50%"]));
    // The card of a picture that will not load keeps its button's size, and
    // its name and folder their lines.
    const dot = cardOf(shown, "dot.ink.png");
    expect(broken.insert.bottom - broken.insert.top).toBeCloseTo(
      dot.insert.bottom - dot.insert.top,
      0,
    );
    expect(broken.insert.right - broken.insert.left).toBeGreaterThanOrEqual(
      broken.insert.bottom - broken.insert.top - 0.5,
    );
    expect(broken.name.top).toBeCloseTo(
      dot.name.top - dot.card.top + broken.card.top,
      0,
    );
    expect(broken.uses.left).toBeCloseTo(dot.uses.left, 0);
    expect(broken.nameCut).toBe(false);
    await saveScreenshot("library-cards-stored-broken");
  });

  it("switches every card to two columns at Ink size 200% and keeps them through its largest", async function () {
    await showLibrary(symbols.length);
    const { min, max, step } = await sizeRange();
    // The slider's own keys: End for its largest, Home then steps to 200%, a
    // step below 200%, and back to 100%.
    const stepsTo = (percent: number) =>
      Array<string>((percent - min) / step).fill("ArrowRight");
    for (const [keys, percent] of [
      [["End"], max],
      [["Home", ...stepsTo(twoColumnsPercent)], twoColumnsPercent],
      [
        ["Home", ...stepsTo(twoColumnsPercent - step)],
        twoColumnsPercent - step,
      ],
      [["Home", ...stepsTo(100)], 100],
    ] as const) {
      await setSymbolSize(keys, percent);
      const height = 1.5 * defaultText * (percent / 100);
      const shown = await measureAt(height);
      expect(shown.twoColumns).toBe(percent >= twoColumnsPercent);
      for (const each of shown.cards) {
        expectCard(each, height, layoutOf(shown));
      }
    }
  });

  it("pins the filters while the cards scroll under them", async function () {
    await browser.executeObsidian(async ({ app }) => {
      const dot = app.vault.getFileByPath("dot.ink.png");
      if (dot === null) throw new Error("no dot");
      const bytes = await app.vault.readBinary(dot);
      for (let copy = 0; copy < 20; copy++) {
        await app.vault.createBinary(`copy ${String(copy)}.ink.png`, bytes);
      }
    });
    await showLibrary(symbols.length + 20);
    const shadow = async () =>
      browser.execute(() => {
        const pinned = document.querySelector(".inkline-library-pinned");
        if (pinned === null) throw new Error("no filters");
        return getComputedStyle(pinned).boxShadow;
      });
    const before = await measure();
    expect(await shadow()).toBe("none");
    // The list starts under the filters, and scrolls in its own place.
    expect(before.list.top).toBeGreaterThanOrEqual(before.pinned.bottom - 0.5);
    await browser.execute(() => {
      const list = document.querySelector(".inkline-library-list");
      if (list === null) throw new Error("no list");
      list.scrollTop = 200;
    });
    await browser.waitUntil(async () => (await shadow()) !== "none", {
      timeoutMsg: "no shadow under the filters",
    });
    const after = await measure();
    expect(after.pinned).toEqual(before.pinned);
    expect(after.list).toEqual(before.list);
    // A card has passed under the filters, and shows from under them.
    const first = after.cards[0];
    if (first === undefined) throw new Error("no cards");
    expect(first.card.top).toBeLessThan(after.list.top);
    await pictureOfLibrary("library-cards-scrolled", after.pinned.bottom + 260);
    await browser.execute(() => {
      const list = document.querySelector(".inkline-library-list");
      if (list !== null) list.scrollTop = 0;
    });
    await browser.waitUntil(async () => (await shadow()) === "none", {
      timeoutMsg: "the shadow stayed at the top of the list",
    });
  });

  it("keeps a card in place as Uses and Details open and close", async function () {
    await browser.executeObsidian(async ({ app }) => {
      const dot = app.vault.getFileByPath("dot.ink.png");
      if (dot === null) throw new Error("no dot");
      const bytes = await app.vault.readBinary(dot);
      await app.vault.createFolder("Later");
      for (let copy = 0; copy < 20; copy++) {
        await app.vault.createBinary(
          `Later/copy ${String(copy)}.ink.png`,
          bytes,
        );
      }
      for (const note of ["Walking", "Journal", "Lessons"]) {
        await app.vault.create(`${note}.md`, "On foot: ![[to walk.ink.png]]\n");
      }
    });
    await showLibrary(symbols.length + 20);
    const uses = () => card(deepPath).$(".inkline-library-uses");
    await browser.waitUntil(
      async () => (await uses().getText()) === "Uses (3)",
    );
    // Scrolled so that the card is well inside the list's view.
    await browser.execute((path) => {
      const list = document.querySelector(".inkline-library-list");
      const found = Array.from(
        document.querySelectorAll(".inkline-library-symbol"),
      ).find((each) => each.getAttribute("data-inkline-path") === path);
      if (list === null || found === undefined) throw new Error("no card");
      list.scrollTop +=
        found.getBoundingClientRect().top -
        list.getBoundingClientRect().top -
        60;
    }, deepPath);
    const top = await cardTop(deepPath);
    expect(top).toBeCloseTo(60, 0);
    const scrolled = async () =>
      browser.execute(
        () => document.querySelector(".inkline-library-list")?.scrollTop ?? 0,
      );
    expect(await scrolled()).toBeGreaterThan(0);

    await uses().click();
    await card(deepPath).$(".inkline-library-notes").waitForExist();
    expect(await cardTop(deepPath)).toBeCloseTo(top, 0);
    expect(await uses().getAttribute("aria-expanded")).toBe("true");
    await pictureOfLibrary("library-cards-uses-open");
    await uses().click();
    await card(deepPath)
      .$(".inkline-library-notes")
      .waitForExist({ reverse: true });
    expect(await cardTop(deepPath)).toBeCloseTo(top, 0);

    await card(deepPath).$(".inkline-library-edit").click();
    const form = card(deepPath).$(".inkline-library-edit-form");
    await form.$("button=Save").waitForEnabled();
    expect(await cardTop(deepPath)).toBeCloseTo(top, 0);
    await pictureOfLibrary("library-cards-details-open");
    await form.$("button=Cancel").click();
    await card(deepPath)
      .$(".inkline-library-edit-form")
      .waitForExist({ reverse: true });
    expect(await cardTop(deepPath)).toBeCloseTo(top, 0);
    // The focus came back to Details, where it was.
    expect(
      await browser.execute(
        () => document.activeElement?.getAttribute("data-inkline-role") ?? "",
      ),
    ).toBe("edit");

    // From the keyboard too.
    await uses().click();
    await card(deepPath).$(".inkline-library-notes").waitForExist();
    await browser.keys(["Enter"]);
    await card(deepPath)
      .$(".inkline-library-notes")
      .waitForExist({ reverse: true });
    expect(await cardTop(deepPath)).toBeCloseTo(top, 0);
  });

  it("shortens a folder's path to fit, and names the top folder in its own style", async function () {
    await showLibrary(symbols.length);
    const seen = new Set<number>();
    const steps: { line: number; stage: number }[] = [];
    for (const width of [500, 380, 340, 300, 270, 240, 220, 200]) {
      await setSidebar(width);
      await framesDrawn();
      // Each line fits, and each step is taken only when the one before it
      // does not fit.
      const deep = cardOf(await expectFoldersFitted(), deepPath);
      const stage = stageOf(deep.folderText);
      steps.push({ line: deep.folder.right - deep.folder.left, stage });
      seen.add(stage);
    }
    // Shorter only as the line narrows. A narrower sidebar can widen it: with
    // too little room beside the name, Uses and Details go under it, and the
    // line has what the symbol leaves.
    for (const narrower of steps) {
      for (const wider of steps) {
        if (narrower.line < wider.line - 0.5) {
          expect(narrower.stage).toBeGreaterThanOrEqual(wider.stage);
        }
      }
    }
    // Narrower panes than a sidebar can be shorten it further. Only a card
    // narrower than the folder's last part cuts that off too: a name keeps
    // 6em beside its symbol, or else the card's width under it.
    for (const pane of [120, 80]) {
      await browser.execute((width) => {
        const view = document.querySelector<HTMLElement>(
          '.workspace-leaf-content[data-type="inkline-library"] > .view-content',
        );
        if (view === null) throw new Error("no library");
        view.style.width = `${String(width)}px`;
      }, pane);
      await framesDrawn();
      await framesDrawn();
      seen.add(stageOf(cardOf(await measure(), deepPath).folderText));
    }
    await saveScreenshot("library-cards-folders-narrowest");
    await browser.execute(() => {
      document
        .querySelector<HTMLElement>(
          '.workspace-leaf-content[data-type="inkline-library"] > .view-content',
        )
        ?.style.removeProperty("width");
    });
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);

    // The top folder, in italics and a fainter colour than a path.
    await setSidebar(defaultSidebar);
    const styles = await browser.execute(() =>
      Array.from(document.querySelectorAll(".inkline-library-folder-name")).map(
        (line) => {
          const style = getComputedStyle(line);
          return {
            text: line.getAttribute("data-inkline-shown") ?? "",
            italic: style.fontStyle === "italic",
            color: style.color,
          };
        },
      ),
    );
    const top = styles.find(({ text }) => text === "Top folder");
    const path = styles.find(({ text }) => text.startsWith("Glyphs"));
    // A screen reader reads the whole path, as the symbol's button says it.
    expect(cardOf(await measure(), deepPath).folderFull).toBe(deepFolder);
    if (top === undefined || path === undefined) throw new Error("no lines");
    expect(top.italic).toBe(true);
    expect(path.italic).toBe(false);
    expect(top.color).not.toBe(path.color);
    // The symbol's button has the whole name and folder, for its tooltip and
    // a screen reader.
    expect(
      await card(deepPath)
        .$(".inkline-library-insert")
        .getAttribute("aria-label"),
    ).toBe(`${deepFolder}/to walk`);
    expect(
      await card("dot.ink.png")
        .$(".inkline-library-insert")
        .getAttribute("aria-label"),
    ).toBe("dot");
    await pictureOfLibrary("library-cards-folders");
  });

  it("shortens a folder's path to fit in each window the library moves to, as that window draws", async function () {
    await showLibrary(symbols.length);
    const main = await browser.getWindowHandle();
    try {
      // The lines follow the width of the popout's pane, narrowed and widened
      // again there, with nothing asking the main window to draw (#604).
      await moveLibraryToPopout(main);
      await setLibraryWidth(null);
      const moved = await expectFoldersFitted();
      expect(stageOf(cardOf(moved, deepPath).folderText)).toBe(0);
      await setLibraryWidth(240);
      await card(deepPath).scrollIntoView({ block: "center" });
      await saveScreenshot("library-cards-folders-popout");
      const narrow = await expectFoldersFitted();
      expect(stageOf(cardOf(narrow, deepPath).folderText)).toBeGreaterThan(0);
      // The cards follow the pane's width there too.
      expect(narrow.narrow).toBe(true);
      await setLibraryWidth(null);
      const wide = await expectFoldersFitted();
      expect(stageOf(cardOf(wide, deepPath).folderText)).toBe(0);
      // And in the main window, once the tab is back in the sidebar.
      await moveLibraryBack(main);
      await setSidebar(500);
      await setLibraryWidth(240);
      const back = await expectFoldersFitted();
      expect(stageOf(cardOf(back, deepPath).folderText)).toBeGreaterThan(0);
      await setLibraryWidth(null);
      const widened = await expectFoldersFitted();
      expect(stageOf(cardOf(widened, deepPath).folderText)).toBeLessThan(
        stageOf(cardOf(back, deepPath).folderText),
      );
    } finally {
      await browser.switchToWindow(main);
    }
  });

  it("cuts off a long name at its end, in a right-to-left script as well", async function () {
    await showLibrary(symbols.length);
    const lines = await browser.execute(
      (hebrew, short, english) => {
        const nameOf = (text: string) => {
          const found = Array.from(
            document.querySelectorAll(".inkline-library-name"),
          ).find((name) => name.textContent === text);
          if (found === undefined) throw new Error(`no ${text}`);
          const text0 = found.firstChild;
          if (text0 === null) throw new Error("no text");
          const range = document.createRange();
          range.setStart(text0, 0);
          range.setEnd(text0, 1);
          const first = range.getBoundingClientRect();
          range.setStart(text0, 0);
          range.setEnd(text0, text.length);
          const whole = range.getBoundingClientRect();
          const box = found.getBoundingClientRect();
          const style = getComputedStyle(found);
          return {
            direction: style.direction,
            overflow: style.textOverflow,
            cut: found.scrollWidth > found.clientWidth,
            box: { left: box.left, right: box.right },
            first: { left: first.left, right: first.right },
            whole: { left: whole.left, right: whole.right },
          };
        };
        return {
          hebrew: nameOf(hebrew),
          short: nameOf(short),
          english: nameOf(english),
        };
      },
      longHebrew,
      shortHebrew,
      longName,
    );
    // Each runs in the direction of its own script, and is cut off with an
    // ellipsis at its end: a Hebrew name's start shows at its right.
    expect(lines.english.direction).toBe("ltr");
    expect(lines.english.cut).toBe(true);
    expect(lines.english.overflow).toBe("ellipsis");
    expect(lines.english.first.left).toBeCloseTo(lines.english.box.left, 0);
    expect(lines.hebrew.direction).toBe("rtl");
    expect(lines.hebrew.cut).toBe(true);
    expect(lines.hebrew.first.right).toBeCloseTo(lines.hebrew.box.right, 0);
    // A short one starts where the other names do, in an English interface.
    expect(lines.short.direction).toBe("rtl");
    expect(lines.short.cut).toBe(false);
    expect(lines.short.whole.left).toBeCloseTo(lines.short.box.left, 0);
    // The symbol's button has the whole name.
    expect(
      await card(`Glyphs/${longHebrew}.ink.png`)
        .$(".inkline-library-insert")
        .getAttribute("aria-label"),
    ).toBe(`Glyphs/${longHebrew}`);
    await pictureOfLibrary("library-cards-names");
  });

  it("inserts, filters, opens a note, edits, and renames from a card, which goes with its file", async function () {
    await symbolWith("gate.ink.png", {
      reading: ["TA"],
      translation: ["door"],
    });
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.create("Gates.md", "A gate: ![[gate.ink.png]]\n\nHERE\n");
    });
    await openAtMarker("Gates.md", "HERE");
    await showLibrary(symbols.length + 1);
    const gate = () => card("gate.ink.png");
    await browser.waitUntil(
      async () =>
        (await gate().$(".inkline-library-uses").getText()) === "Uses (1)",
    );

    // Its symbol's button inserts it.
    await gate().$(".inkline-library-insert").click();
    const noteText = async () =>
      browser.executeObsidian(({ app, obsidian }) => {
        const view = app.workspace
          .getLeavesOfType("markdown")
          .map((leaf) => leaf.view)
          .find(
            (found) =>
              found instanceof obsidian.MarkdownView &&
              found.file?.path === "Gates.md",
          );
        return view instanceof obsidian.MarkdownView
          ? view.editor.getValue()
          : "";
      });
    // In place of the marker, which was selected.
    await browser.waitUntil(
      async () => (await noteText()).split("![[gate.ink.png]]").length === 3,
    );
    expect(await noteText()).not.toContain("HERE");

    // The filter finds it by its reading.
    const search = browser.$(".inkline-library-search");
    await search.setValue("TA");
    await browser.waitUntil(
      async () => (await browser.$$(".inkline-library-symbol").length) === 1,
    );
    await search.click();
    await browser.keys([Key.Ctrl, "a"]);
    await browser.keys(["Backspace"]);
    await browser.waitUntil(
      async () =>
        (await browser.$$(".inkline-library-symbol").length) ===
        symbols.length + 1,
    );

    // Uses lists the note, which opens.
    await gate().$(".inkline-library-uses").click();
    await gate().$("a=Gates").click();
    await browser.waitUntil(async () =>
      browser.executeObsidian(
        ({ app }) => app.workspace.getActiveFile()?.path === "Gates.md",
      ),
    );

    // Details edits its readings and translations, and its name, and the
    // note's links follow.
    await gate().$(".inkline-library-edit").click();
    const form = gate().$(".inkline-library-edit-form");
    await form.$("button=Save").waitForEnabled();
    await form.$('textarea[data-inkline-field="reading"]').setValue("TA\nDA");
    await form.$("input").setValue("great gate");
    await browser.keys(["Enter"]);
    await browser.$("button=Just once").click();
    await card("great gate.ink.png").waitForExist();
    expect(await fieldsOf("great gate.ink.png")).toMatchObject({
      reading: ["TA", "DA"],
      translation: ["door"],
    });
    await browser.waitUntil(async () =>
      (await noteText()).includes("![[great gate.ink.png]]"),
    );
    expect(await noteText()).not.toContain("![[gate.ink.png]]");

    // Deleted, as from Obsidian's file explorer, its card goes.
    await browser.executeObsidian(async ({ app }) => {
      const file = app.vault.getFileByPath("great gate.ink.png");
      if (file === null) throw new Error("no great gate");
      await app.fileManager.trashFile(file);
    });
    await card("great gate.ink.png").waitForExist({ reverse: true });
    expect(await browser.$$(".inkline-library-symbol").length).toBe(
      symbols.length,
    );
  });
});
