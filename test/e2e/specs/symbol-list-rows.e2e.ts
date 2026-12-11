// How the lists that insert a symbol lay out their rows (#583): the insert
// trigger's, Insert existing ink's, Copy from's, and the list of drafts'.
// Each row's picture is centred in a column at least as wide as it is tall and
// as wide as the widest picture in the list, so that the faint line before
// each row's text falls at the same x on every row, and the name, the folder,
// and the value found take one line each. Everything is measured from the
// boxes Obsidian lays out; the screenshots are for review.

import { browser, expect } from "@wdio/globals";
import { symbolScaleRange } from "../../../src/settings.ts";
import { loadModules } from "../support/browser.ts";
import { waitForEditor } from "../support/editor.ts";
import { openAtMarker } from "../support/notes.ts";
import { type Box } from "../support/pointer.ts";
import { saveClip, saveScreenshot } from "../support/screenshots.ts";
import { setSymbolScale } from "../support/settings.ts";
import { startOver } from "../support/start-over.ts";
import { createSymbol } from "../support/vault-files.ts";
import { framesDrawn } from "../support/waits.ts";

/** A symbol: its path, and the x of each of its strokes, in file units. */
type Sample = readonly [string, readonly number[]];

/**
 * Symbols from narrower than a line is tall to about five times as wide, in
 * the top folder and in folders.
 */
const symbols: readonly Sample[] = [
  ["dot.ink.png", [400]],
  ["two em.ink.png", [400, 3000]],
  ["whole surface.ink.png", [400, 4000, 8600]],
  ["wider still.ink.png", [400, 8000, 16000]],
  ["Glyphs/nested dot.ink.png", [400]],
  ["Glyphs/Deep/nested wide.ink.png", [400, 4000, 8600]],
];

/** A folder too long for a narrow list, and its symbol's name. */
const deepFolder = "Glyphs/Deep/Deeper/Deepest/Deeper still/Deepest of all";
const deepName = "deep down";

/** A name with no room to wrap, and a long one in a right-to-left script. */
const longName =
  "a name long enough to go on past the end of the list and be cut off there";
const hebrewLong = "שם ארוך מאוד שממשיך הלאה עד שאין לו מקום ברשימה כלל ועיקר";
const hebrewShort = "אות";

/** A reading longer than the narrowest list, which a filter finds. */
const longReading =
  "tri tri tra, a reading that goes on long after the list has run out of room";

/** Ink size across its range: smallest, default, 200%, and largest. */
const scales = [symbolScaleRange.min / 100, 1, 2] as const;
const largest = symbolScaleRange.max / 100;

const themes = ["moonstone", "obsidian"] as const;

/** A list of symbols, and how to show it. */
interface List {
  readonly name: string;
  readonly rows: string;
  /** What holds the rows, which must not scroll sideways. */
  readonly holder: string;
  readonly open: () => Promise<void>;
}

const triggerList: List = {
  name: "the ;; list",
  // The inks' rows: the offer to draw a new one has no picture or folder.
  rows: ".suggestion-container .suggestion-item:not(.inkline-suggestion-offer)",
  holder: ".suggestion-container .suggestion",
  open: async () => {
    await openAtMarker("List.md", "HERE");
    await browser.keys([";", ";"]);
  },
};

const insertExisting: List = {
  name: "Insert existing ink",
  rows: ".prompt .suggestion-item",
  holder: ".prompt-results",
  open: async () => {
    await openAtMarker("List.md", "HERE");
    await browser.executeObsidianCommand("inkline:insert-existing-symbol");
  },
};

const copyFrom: List = {
  name: "Copy from",
  rows: ".prompt .suggestion-item",
  holder: ".prompt-results",
  open: async () => {
    await openAtMarker("List.md", "HERE");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await browser.keys(["c"]);
  },
};

const draftList: List = {
  name: "the list of drafts",
  rows: ".prompt .suggestion-item",
  holder: ".prompt-results",
  open: async () => {
    await browser.executeObsidianCommand("inkline:recover-drafts");
  },
};

/** Where a row puts its parts, in pixels from the window's left. */
interface Row {
  name: string;
  /** The x of the line before the text: the text's start edge. */
  line: number;
  text: Box;
  /** The picture's box, or null for a row without one. */
  picture: Box | null;
  /** The picture's width over its height, as its file has them; 0 if none. */
  ratio: number;
  /** The space the picture's column gives it, across. */
  column: { start: number; end: number };
}

/** Shows `theme`, one of Obsidian's own. */
async function useTheme(theme: string): Promise<void> {
  await browser.executeObsidian(({ app }, chosen) => {
    const change: unknown = Reflect.get(app, "changeTheme");
    if (typeof change !== "function") throw new Error("no themes");
    Reflect.apply(change, app, [chosen]);
  }, theme);
}

/** Sets Ink size through Inkline's settings to `scale` times the line's height. */
async function useScale(scale: number): Promise<void> {
  await setSymbolScale(Math.round(scale * 100));
  await framesDrawn();
}

/** Makes a prompt `width` pixels wide, as a narrow window does. */
async function usePromptWidth(width: number | undefined): Promise<void> {
  await browser.execute((wanted) => {
    if (wanted === undefined) {
      document.body.style.removeProperty("--prompt-width");
    } else {
      document.body.style.setProperty("--prompt-width", `${String(wanted)}px`);
    }
  }, width);
  await framesDrawn();
}

/** A symbol with `reading` among its readings. */
async function createRead(
  path: string,
  xs: readonly number[],
  reading: string,
): Promise<void> {
  await browser.executeObsidian(
    async ({ app }, filePath, starts, said) => {
      const { canvas, text } = window.inklineTest;
      const { bytes } = await canvas.saveInk(
        {
          strokes: starts.map((x) => ({
            tool: "pen" as const,
            size: 256,
            points: [x, 800, x + 400, 2000],
          })),
        },
        undefined,
        [],
      );
      const read = await text.writeText(bytes, "reading", [said]);
      await app.vault.createBinary(filePath, read.slice().buffer);
    },
    path,
    xs,
    reading,
  );
}

/**
 * Keeps drafts for the list of drafts: a new symbol's, with a wide picture; a
 * new symbol's with nothing drawn, and so no picture; and two of files that
 * are gone, one in a folder and one in the top folder.
 */
async function plantDrafts(): Promise<void> {
  await browser.executeObsidian(({ app }) => {
    const { drafts } = window.inklineTest;
    const store = new drafts.DraftStore(app);
    const strokes = (xs: readonly number[]) =>
      xs.map((x) => ({
        tool: "pen" as const,
        size: 256,
        points: [x, 800, x + 400, 2000],
      }));
    const planted = [
      {
        id: "wide",
        target: { kind: "new" as const, note: "List.md" },
        strokes: strokes([400, 4000, 8600]),
        name: "wide draft",
      },
      {
        id: "empty",
        target: { kind: "new" as const, note: "List.md" },
        strokes: [],
        name: "nothing drawn",
      },
      {
        id: "foldered",
        target: { kind: "file" as const, path: "Glyphs/Deep/gone.ink.png" },
        strokes: strokes([400]),
      },
      {
        id: "rooted",
        target: { kind: "file" as const, path: "rooted.ink.png" },
        strokes: strokes([400, 3000]),
      },
    ];
    for (const draft of planted) {
      const kept = store.put({
        ...draft,
        base: { kind: "none" },
        savedAt: Date.now(),
      });
      if (!kept) throw new Error(`${draft.id} was not kept`);
    }
  });
}

/**
 * Waits for `count` rows in `selector`, with each picture finished loading,
 * as far as it will load, and tagged as a symbol where the row is text.
 */
async function waitForRows(selector: string, count: number): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (rows, wanted) => {
          const found = activeDocument.querySelectorAll(rows);
          const pictures = Array.from(
            activeDocument.querySelectorAll<HTMLImageElement>(`${rows} img`),
          );
          return (
            found.length === wanted &&
            pictures.every(
              (picture) =>
                picture.complete &&
                (picture.closest(".inkline-text") === null ||
                  picture.classList.contains("inkline-symbol")),
            )
          );
        },
        selector,
        count,
      ),
    { timeoutMsg: `no ${String(count)} rows in ${selector}` },
  );
  await framesDrawn();
}

/** Where each row in `selector` puts its parts, top first. */
async function rowsOf(selector: string): Promise<Row[]> {
  return browser.execute(
    (rows) =>
      Array.from(activeDocument.querySelectorAll(rows)).map((row) => {
        const edges = (element: Element): Box => {
          const { left, right, top, bottom } = element.getBoundingClientRect();
          return { left, right, top, bottom };
        };
        const name = row.querySelector(".inkline-suggestion-name");
        const text = row.querySelector(".inkline-suggestion-text");
        if (name === null || text === null) throw new Error("no text");
        const picture = row.querySelector("img");
        const style = getComputedStyle(row);
        const rtl = style.direction === "rtl";
        const gap = Number.parseFloat(style.columnGap);
        const shown = edges(row);
        const textBox = edges(text);
        const column = rtl
          ? {
              start: textBox.right + gap,
              end: shown.right - Number.parseFloat(style.paddingRight),
            }
          : {
              start: shown.left + Number.parseFloat(style.paddingLeft),
              end: textBox.left - gap,
            };
        return {
          name: name.textContent,
          line: rtl ? textBox.right : textBox.left,
          text: textBox,
          picture: picture === null ? null : edges(picture),
          ratio:
            picture === null || picture.naturalHeight === 0
              ? 0
              : picture.naturalWidth / picture.naturalHeight,
          column,
        };
      }),
    selector,
  );
}

/** How far apart the lowest and highest of `values` are. */
function spread(values: readonly number[]): number {
  return Math.max(...values) - Math.min(...values);
}

/** How wide a box is. */
function widthOf({ left, right }: Box): number {
  return right - left;
}

/** The height of a picture in a list at `scale`, in 16-pixel text. */
function heightAt(scale: number): number {
  return 1.5 * 16 * scale;
}

/**
 * Checks that `row`'s picture is `height` tall, centred across its column,
 * which is at least as wide as it is tall, and as wide as the symbol at that
 * height, unless the text was left with no more than its least: 10rem.
 */
function expectPicture(row: Row, height: number): void {
  const { column, picture } = row;
  expect(column.end - column.start).toBeGreaterThan(height - 0.5);
  if (picture === null) return;
  expect(Math.abs(picture.bottom - picture.top - height)).toBeLessThan(0.5);
  const middle = (picture.left + picture.right) / 2;
  expect(Math.abs(middle - (column.start + column.end) / 2)).toBeLessThan(1);
  expect(widthOf(picture)).toBeLessThanOrEqual(column.end - column.start + 0.5);
  if (row.ratio === 0) return;
  const whole = height * row.ratio;
  if (widthOf(picture) < whole - 1) {
    // Shrunk, only where the text keeps no more than its least.
    expect(widthOf(row.text)).toBeLessThanOrEqual(160 + 2);
  } else {
    expect(Math.abs(widthOf(picture) - whole)).toBeLessThan(1);
  }
}

/**
 * Checks that every row's line is at the same x, to within a pixel, and that
 * the column is as wide as the widest picture, or as the line is tall.
 */
function expectAligned(rows: readonly Row[], height: number): void {
  expect(rows.length).toBeGreaterThan(1);
  expect(spread(rows.map(({ line }) => line))).toBeLessThan(1);
  for (const row of rows) expectPicture(row, height);
  const [first] = rows;
  if (first === undefined) throw new Error("no rows");
  const widest = Math.max(
    height,
    ...rows.map(({ picture }) => (picture === null ? 0 : widthOf(picture))),
  );
  expect(Math.abs(first.column.end - first.column.start - widest)).toBeLessThan(
    1,
  );
}

/** Checks that `holder` does not scroll sideways. */
async function expectNoSideways(holder: string): Promise<void> {
  const { client, scroll } = await browser.execute((selector) => {
    const found = activeDocument.querySelector(selector);
    if (found === null) throw new Error(`no ${selector}`);
    return { client: found.clientWidth, scroll: found.scrollWidth };
  }, holder);
  expect(scroll).toBeLessThanOrEqual(client);
}

/** Closes the list open now, as Esc does, and waits for it to go. */
async function closeList(): Promise<void> {
  await browser.keys(["Escape"]);
  await browser.waitUntil(
    async () =>
      browser.execute(
        () =>
          activeDocument.querySelector(".prompt, .suggestion-container") ===
          null,
      ),
    { timeoutMsg: "the list stayed open" },
  );
}

/** Saves a picture of the list open now, at twice its size, for review. */
async function clipList(name: string): Promise<void> {
  const box = await browser.execute(() => {
    const list = activeDocument.querySelector(".prompt, .suggestion-container");
    if (list === null) throw new Error("no list");
    const { left, top, width, height } = list.getBoundingClientRect();
    return { x: left, y: top, width, height };
  });
  await saveClip(name, box);
}

/** What a row's lines show, and how they fit. */
interface Lines {
  /** The name's text, and whether part of it is out of sight. */
  name: string;
  nameCut: boolean;
  /** How tall the name is, and a line of its text. */
  nameHeight: number;
  lineHeight: number;
  /** What the folder line shows, the whole path, and how wide it is. */
  folderShown: string | null;
  folderFull: string | null;
  folderWidth: number;
  folderHeight: number;
  /** Whether the folder line is the top folder's, and its look. */
  top: boolean;
  folderStyle: { color: string; fontStyle: string } | null;
  /** The value found, whether part of it is out of sight, and its height. */
  values: string | null;
  valuesCut: boolean;
  valuesHeight: number;
}

/** What the row named `name` in `rows` shows on its lines. */
async function linesOf(rows: string, name: string): Promise<Lines> {
  return browser.execute(
    (selector, wanted) => {
      for (const row of Array.from(activeDocument.querySelectorAll(selector))) {
        const label = row.querySelector(".inkline-suggestion-name");
        if (label?.textContent !== wanted) continue;
        const folder = row.querySelector(".inkline-suggestion-folder");
        const values = row.querySelector(".inkline-values");
        const style = folder === null ? null : getComputedStyle(folder);
        const lineHeight = Number.parseFloat(
          getComputedStyle(label).lineHeight,
        );
        return {
          name: label.textContent,
          nameCut: label.scrollWidth > label.clientWidth,
          nameHeight: label.getBoundingClientRect().height,
          lineHeight,
          folderShown: folder?.getAttribute("data-inkline-shown") ?? null,
          folderFull: folder?.textContent ?? null,
          folderWidth: folder?.getBoundingClientRect().width ?? 0,
          folderHeight: folder?.getBoundingClientRect().height ?? 0,
          top: folder?.classList.contains("inkline-folder-top") ?? false,
          folderStyle:
            style === null
              ? null
              : { color: style.color, fontStyle: style.fontStyle },
          values: values?.textContent ?? null,
          valuesCut: values !== null && values.scrollWidth > values.clientWidth,
          valuesHeight: values?.getBoundingClientRect().height ?? 0,
        };
      }
      throw new Error(`no ${wanted} in ${selector}`);
    },
    rows,
    name,
  );
}

/**
 * How wide each of `texts` lays out in the folder line of the row named
 * `name`, measured from a box of the line's own font, apart from the code
 * that fits it.
 */
async function laidOutWidths(
  rows: string,
  name: string,
  texts: readonly string[],
): Promise<number[]> {
  return browser.execute(
    (selector, wanted, measured) => {
      for (const row of Array.from(activeDocument.querySelectorAll(selector))) {
        if (
          row.querySelector(".inkline-suggestion-name")?.textContent !== wanted
        ) {
          continue;
        }
        const folder = row.querySelector(".inkline-suggestion-folder");
        if (folder === null) throw new Error("no folder line");
        return measured.map((text) => {
          const probe = activeDocument.createElement("span");
          probe.style.position = "absolute";
          probe.style.visibility = "hidden";
          probe.style.whiteSpace = "nowrap";
          probe.textContent = text;
          folder.append(probe);
          const width = probe.getBoundingClientRect().width;
          probe.remove();
          return width;
        });
      }
      throw new Error(`no ${wanted} in ${selector}`);
    },
    rows,
    name,
    texts,
  );
}

describe("The rows of the lists that insert a symbol", function () {
  before(async function () {
    await loadModules();
  });

  beforeEach(async function () {
    await startOver();
    await browser.executeObsidian(({ app }) => {
      app.workspace.detachLeavesOfType("inkline-library");
    });
    for (const [path, xs] of symbols) await createSymbol(path, xs);
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.create("List.md", "The door reads HERE today.\n");
    });
  });

  afterEach(async function () {
    await browser.keys(["Escape"]);
    await useTheme("moonstone");
    await usePromptWidth(undefined);
    await useScale(1);
    await browser.execute(() => {
      document.documentElement.removeClass("inkline-stored-color");
    });
  });

  for (const list of [triggerList, insertExisting, copyFrom]) {
    for (const theme of themes) {
      it(`line up in ${list.name} at each Ink size, in the ${theme} theme`, async function () {
        await useTheme(theme);
        await list.open();
        await waitForRows(list.rows, symbols.length);
        for (const scale of scales) {
          await useScale(scale);
          const rows = await rowsOf(list.rows);
          expectAligned(rows, heightAt(scale));
          await expectNoSideways(list.holder);
          await clipList(
            `symbol-list-rows-${list.name.replace(/\W+/g, "-")}-${String(scale * 100)}-${theme}`,
          );
        }
      });
    }
  }

  for (const theme of themes) {
    it(`line up the list of drafts at each Ink size, a draft with no picture too, in the ${theme} theme`, async function () {
      await plantDrafts();
      await useTheme(theme);
      await draftList.open();
      await waitForRows(draftList.rows, 4);
      for (const scale of scales) {
        await useScale(scale);
        const rows = await rowsOf(draftList.rows);
        expectAligned(rows, heightAt(scale));
        const empty = rows.find(({ name }) => name === "nothing drawn");
        expect(empty?.picture).toBeNull();
        await clipList(
          `symbol-list-rows-drafts-${String(scale * 100)}-${theme}`,
        );
      }
      // A file's draft shows its folder, shortened as a symbol's is, and one
      // in the top folder says so.
      expect((await linesOf(draftList.rows, "gone")).folderFull).toBe(
        "Glyphs/Deep",
      );
      const rooted = await linesOf(draftList.rows, "rooted");
      expect(rooted.top).toBe(true);
      expect(rooted.folderShown).toBe("Top folder");
    });
  }

  it("keep their rows in order at Ink size 400%", async function () {
    await useScale(largest);
    // A marker to open each list at, as opening one removes its marker.
    await browser.executeObsidian(async ({ app }) => {
      const note = app.vault.getFileByPath("List.md");
      if (note === null) throw new Error("no List.md");
      await app.vault.modify(note, "The door reads HERE, and HERE.\n");
    });
    for (const list of [insertExisting, triggerList]) {
      await list.open();
      await waitForRows(list.rows, symbols.length);
      const rows = await rowsOf(list.rows);
      expectAligned(rows, heightAt(largest));
      await expectNoSideways(list.holder);
      // The text keeps room for a few words beside the widest symbol.
      for (const row of rows) {
        expect(widthOf(row.text)).toBeGreaterThan(100);
      }
      await saveScreenshot(
        `symbol-list-rows-400-${list.name.replace(/\W+/g, "-")}`,
      );
      await clipList(`symbol-list-rows-400-${list.name.replace(/\W+/g, "-")}`);
      await closeList();
    }
  });

  it("line up again as a filter that matched nothing is cleared", async function () {
    await insertExisting.open();
    await waitForRows(insertExisting.rows, symbols.length);
    // Obsidian empties the list's element and says so in it.
    await browser.keys(["q", "q", "q", "q"]);
    await browser.waitUntil(
      async () =>
        browser.execute(
          (rows) =>
            activeDocument.querySelector(
              ".prompt-results .suggestion-empty",
            ) !== null && activeDocument.querySelectorAll(rows).length === 0,
          insertExisting.rows,
        ),
      { timeoutMsg: "the list did not empty" },
    );
    await framesDrawn();
    // Its message takes the element's whole width, as it would alone.
    const { message, holder } = await browser.execute(() => {
      const results = activeDocument.querySelector(".prompt-results");
      const empty = results?.querySelector(".suggestion-empty");
      if (results === null || empty === null || empty === undefined) {
        throw new Error("no message");
      }
      const style = getComputedStyle(results);
      const outer = results.getBoundingClientRect();
      const box = empty.getBoundingClientRect();
      return {
        message: { left: box.left, right: box.right },
        holder: {
          left:
            outer.left +
            results.clientLeft +
            Number.parseFloat(style.paddingLeft),
          right:
            outer.left +
            results.clientLeft +
            results.clientWidth -
            Number.parseFloat(style.paddingRight),
        },
      };
    });
    expect(Math.abs(message.left - holder.left)).toBeLessThan(1);
    expect(Math.abs(message.right - holder.right)).toBeLessThan(1);
    await clipList("symbol-list-rows-emptied");
    await browser.keys(Array.from({ length: 4 }, () => "Backspace"));
    await waitForRows(insertExisting.rows, symbols.length);
    expectAligned(await rowsOf(insertExisting.rows), heightAt(1));
  });

  it("fall back to each row's own column where the list's element is not Obsidian's", async function () {
    await insertExisting.open();
    await waitForRows(insertExisting.rows, symbols.length);
    // As an update of Obsidian that renamed the element would.
    await browser.execute(() => {
      activeDocument
        .querySelector(".prompt-results")
        ?.removeClass("prompt-results");
    });
    await framesDrawn();
    const height = heightAt(1);
    const rows = await rowsOf(insertExisting.rows);
    for (const row of rows) {
      expectPicture(row, height);
      // Its column is as wide as its own symbol, or as the line is tall.
      const own = Math.max(
        height,
        row.picture === null ? 0 : widthOf(row.picture),
      );
      expect(Math.abs(row.column.end - row.column.start - own)).toBeLessThan(1);
    }
    // So a wide symbol's line sits further along than a narrow one's.
    const lineOf = (wanted: string) =>
      rows.find(({ name }) => name === wanted)?.line ?? Number.NaN;
    expect(lineOf("wider still") - lineOf("dot")).toBeGreaterThan(50);
    await clipList("symbol-list-rows-fallback");
  });

  it("keep a symbol in its stored colour, and one in the text colour, centred", async function () {
    await insertExisting.open();
    await waitForRows(insertExisting.rows, symbols.length);
    for (const stored of [false, true]) {
      await browser.execute((on) => {
        document.documentElement.toggleClass("inkline-stored-color", on);
      }, stored);
      await framesDrawn();
      expectAligned(await rowsOf(insertExisting.rows), heightAt(1));
      const painted = await browser.execute(() => {
        const picture = activeDocument.querySelector(
          ".prompt .inkline-suggestion-picture",
        );
        if (picture === null) throw new Error("no picture");
        const style = getComputedStyle(picture);
        return {
          mask: style.maskImage,
          position: style.objectPosition,
          maskPosition: style.maskPosition,
        };
      });
      // The stored colour shows the image's own pixels, centred in its box;
      // the text colour paints its mask, centred, with the pixels out of sight.
      if (stored) {
        expect(painted.mask).toBe("none");
        expect(painted.position).toBe("50% 50%");
      } else {
        expect(painted.mask).not.toBe("none");
        expect(painted.position.startsWith("-99999px")).toBe(true);
        expect(painted.maskPosition).toBe("50% 50%");
      }
    }
  });

  it("keep the text in its column beside a picture that will not load", async function () {
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.createBinary(
        "broken.ink.png",
        new TextEncoder().encode("not a PNG").buffer,
      );
    });
    await insertExisting.open();
    await waitForRows(insertExisting.rows, symbols.length + 1);
    expectAligned(await rowsOf(insertExisting.rows), heightAt(1));
  });

  it("put the name, the folder, and the value found on one line each", async function () {
    await createRead(`${longName}.ink.png`, [400, 3000], longReading);
    await usePromptWidth(360);
    await insertExisting.open();
    await waitForRows(insertExisting.rows, symbols.length + 1);
    await browser.keys(Array.from("goes on long"));
    await waitForRows(insertExisting.rows, 1);
    const lines = await linesOf(insertExisting.rows, longName);
    // The whole name is the row's text, cut off on one line.
    expect(lines.name).toBe(longName);
    expect(lines.nameCut).toBe(true);
    expect(Math.abs(lines.nameHeight - lines.lineHeight)).toBeLessThan(1);
    // The value found, on one line too.
    expect(lines.values).toBe(`Reading: ${longReading}`);
    expect(lines.valuesCut).toBe(true);
    expect(lines.valuesHeight).toBeLessThan(1.5 * lines.lineHeight);
    await clipList("symbol-list-rows-one-line");
  });

  it("shorten a folder that does not fit, as far as it must", async function () {
    await createSymbol(`${deepFolder}/${deepName}.ink.png`, [400]);
    await insertExisting.open();
    await waitForRows(insertExisting.rows, symbols.length + 1);
    await browser.keys(Array.from(deepName));
    await waitForRows(insertExisting.rows, 1);
    const last = "Deepest of all";
    const forms = [deepFolder, `Glyphs/…/${last}`, `…/${last}`];
    let previous = 0;
    for (const width of [700, 420, 330, 260, 200, 160]) {
      await usePromptWidth(width);
      const lines = await linesOf(insertExisting.rows, deepName);
      const shown = lines.folderShown ?? "";
      // Screen readers have the whole path, and the line shows one line.
      expect(lines.folderFull).toBe(deepFolder);
      expect(lines.top).toBe(false);
      expect(Math.abs(lines.folderHeight - lines.nameHeight)).toBeLessThan(4);
      // It is the longest form of the path that fits, and no longer as the
      // list narrows: whole, the middle folders collapsed, the first too, and
      // then the deepest folder cut off.
      let form = forms.indexOf(shown);
      if (form === -1) {
        expect(shown.startsWith("…/")).toBe(true);
        expect(shown.endsWith("…")).toBe(true);
        expect(last.startsWith(shown.slice(2, -1))).toBe(true);
        form = forms.length;
      }
      expect(form).toBeGreaterThanOrEqual(previous);
      previous = form;
      const longerForm = form > 0 ? forms[form - 1] : undefined;
      const [fits, longer] = await laidOutWidths(
        insertExisting.rows,
        deepName,
        longerForm === undefined ? [shown] : [shown, longerForm],
      );
      expect(fits).toBeLessThanOrEqual(lines.folderWidth + 0.5);
      if (longer !== undefined) {
        expect(longer).toBeGreaterThan(lines.folderWidth - 0.5);
      }
      await clipList(`symbol-list-rows-folder-${String(width)}`);
    }
    // It went through each way of shortening.
    expect(previous).toBe(forms.length);
  });

  it("show the top folder as Top folder, in a style of its own", async function () {
    await insertExisting.open();
    await waitForRows(insertExisting.rows, symbols.length);
    const top = await linesOf(insertExisting.rows, "dot");
    const nested = await linesOf(insertExisting.rows, "nested dot");
    expect(top.top).toBe(true);
    expect(top.folderShown).toBe("Top folder");
    expect(top.folderFull).toBe("Top folder");
    expect(top.folderStyle?.fontStyle).toBe("italic");
    expect(nested.top).toBe(false);
    expect(nested.folderShown).toBe("Glyphs");
    expect(nested.folderStyle?.fontStyle).toBe("normal");
    expect(top.folderStyle?.color).not.toBe(nested.folderStyle?.color);
  });

  it("cut a right-to-left name off at its end, and start a short one with the others", async function () {
    await createSymbol(`${hebrewLong}.ink.png`, [400]);
    await createSymbol(`${hebrewShort}.ink.png`, [400]);
    await usePromptWidth(360);
    await insertExisting.open();
    await waitForRows(insertExisting.rows, symbols.length + 2);
    const placed = await browser.execute(
      (selector, long, short) => {
        const found = (wanted: string) => {
          for (const name of Array.from(
            activeDocument.querySelectorAll(
              `${selector} .inkline-suggestion-name`,
            ),
          )) {
            if (name.textContent === wanted) return name;
          }
          throw new Error(`no ${wanted}`);
        };
        const edges = ({ left, right, top, bottom }: DOMRect): Box => ({
          left,
          right,
          top,
          bottom,
        });
        const firstLetter = (name: Element): Box => {
          const text = name.firstChild;
          if (text === null) throw new Error("no text");
          const range = activeDocument.createRange();
          range.setStart(text, 0);
          range.setEnd(text, 1);
          return edges(range.getBoundingClientRect());
        };
        const whole = (name: Element): Box => {
          const range = activeDocument.createRange();
          range.selectNodeContents(name);
          return edges(range.getBoundingClientRect());
        };
        const longName = found(long);
        const shortName = found(short);
        return {
          cut: longName.scrollWidth > longName.clientWidth,
          longBox: edges(longName.getBoundingClientRect()),
          longFirst: firstLetter(longName),
          shortText: whole(shortName),
          shortFirst: firstLetter(shortName),
          dotText: whole(found("dot")),
        };
      },
      insertExisting.rows,
      hebrewLong,
      hebrewShort,
    );
    // Read from the right, the long name starts at the right of its line and
    // is cut off at its end, the left.
    expect(placed.cut).toBe(true);
    expect(
      Math.abs(placed.longFirst.right - placed.longBox.right),
    ).toBeLessThan(1.5);
    // A short one starts where the other names do, its first letter on the
    // right of the word.
    expect(Math.abs(placed.shortText.left - placed.dotText.left)).toBeLessThan(
      1,
    );
    expect(placed.shortFirst.left).toBeGreaterThan(placed.shortText.left);
    await clipList("symbol-list-rows-right-to-left-names");
  });
});
