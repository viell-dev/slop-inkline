// The line of text below the editor's drawing area shows the symbol at the
// Ink size setting, as a note does (#534): as tall as the same symbol in
// Reading view, in text of the same size, and standing as far below the
// text beside it, which stays on the line with it. At 200% the line is two
// lines tall, and the editor keeps it, and the status line below it, in the
// window, zoomed or not: zoomed, the drawing area makes room for it. A
// symbol wider than the line shrinks evenly to fit it, keeping its height,
// as in a note.

import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";
import { loadModules } from "../support/browser.ts";
import { editFile, insert, save } from "../support/editing.ts";
import { draw, settledSurface, waitForStatus } from "../support/editor.ts";
import { saveClip, saveScreenshot } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";
import { createSymbol } from "../support/vault-files.ts";
import { framesDrawn } from "../support/waits.ts";

/** The test vault's text size, the note's and the line's, in CSS pixels. */
const fontSize = 16;

/** A stroke down the middle of the drawing area, for `draw`. */
const stroke = [
  [0.5, 0.25],
  [0.5, 0.75],
] as const;

/** Sets the Ink size setting, in percent, and starts Inkline with it. */
async function symbolSize(percent: number): Promise<void> {
  await browser.executeObsidian(async ({ plugins }, symbolScale) => {
    await plugins.inkline.saveData({ symbolScale });
  }, percent);
  await obsidianPage.disablePlugin("inkline");
  await obsidianPage.enablePlugin("inkline");
  await loadModules();
}

/** A symbol in a line of text, as laid out, in CSS pixels. */
interface InLine {
  /** The text's size. */
  readonly fontSize: number;
  /** The symbol's box's height. */
  readonly height: number;
  /** How far the box's bottom is below the bottom of the text before it. */
  readonly belowText: number;
  /** How far the text after it is below the text before it. */
  readonly textApart: number;
  /** The line's height, and its width inside. */
  readonly lineHeight: number;
  readonly lineWidth: number;
  /** Whether the box is inside the line, across. */
  readonly within: boolean;
}

/**
 * The editor's line of text, with the width ink-view.ts gives its symbol, and
 * where the line and the status line below it end, against the editor's
 * box and the window's.
 */
async function preview(): Promise<
  InLine & {
    readonly drawnWidth: number;
    readonly scrolls: boolean;
    readonly scrollsAcross: boolean;
    readonly shown: boolean;
  }
> {
  return browser.execute(() => {
    const editor = document.querySelector(".inkline-editor");
    const line = document.querySelector(".inkline-editor .inkline-preview");
    const status = document.querySelector(".inkline-editor .inkline-status");
    const ink = line?.querySelector(".inkline-preview-ink");
    const [before, after] = Array.from(line?.querySelectorAll("span") ?? []);
    if (
      !(editor instanceof HTMLElement) ||
      !(line instanceof HTMLElement) ||
      !(status instanceof HTMLElement) ||
      !(ink instanceof HTMLCanvasElement) ||
      before === undefined ||
      after === undefined
    ) {
      throw new Error("no editor");
    }
    const textBox = (node: Node, which: "first" | "last") => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = Array.from(range.getClientRects());
      const rect = which === "first" ? rects[0] : rects.at(-1);
      if (rect === undefined) throw new Error("no text");
      return rect;
    };
    const box = ink.getBoundingClientRect();
    const lineBox = line.getBoundingClientRect();
    const style = getComputedStyle(line);
    const inside =
      lineBox.width -
      Number.parseFloat(style.paddingLeft) -
      Number.parseFloat(style.paddingRight);
    const textBottom = textBox(before, "last").bottom;
    const editorBox = editor.getBoundingClientRect();
    const bottom = Math.max(
      lineBox.bottom,
      status.getBoundingClientRect().bottom,
    );
    return {
      fontSize: Number.parseFloat(style.fontSize),
      height: box.height,
      belowText: box.bottom - textBottom,
      textApart: textBox(after, "first").bottom - textBottom,
      lineHeight: lineBox.height,
      lineWidth: inside,
      within:
        box.left >= lineBox.left - 0.5 && box.right <= lineBox.right + 0.5,
      drawnWidth: Number.parseFloat(ink.style.width),
      // With a whole pixel of rounding, as zoom.e2e.ts allows.
      scrolls: editor.scrollHeight > editor.clientHeight + 1,
      scrollsAcross: editor.scrollWidth > editor.clientWidth + 1,
      shown:
        bottom <= editorBox.bottom + 0.5 &&
        editorBox.bottom <= window.innerHeight + 0.5,
    };
  });
}

/**
 * The symbol in Editor.md, which the editor's save put there, in Reading
 * view, and the text before and after it.
 */
async function inNote(): Promise<InLine> {
  await browser.executeObsidian(async ({ app }) => {
    const note = app.vault.getFileByPath("Editor.md");
    if (note === null) throw new Error("no Editor.md");
    await app.workspace
      .getLeaf(false)
      .openFile(note, { state: { mode: "preview" } });
  });
  const symbol = ".workspace-leaf.mod-active .markdown-reading-view img";
  await browser.$(`${symbol}.inkline-symbol`).waitForExist();
  await framesDrawn();
  return browser.execute((selector) => {
    const image = document.querySelector(selector);
    const paragraph = image?.closest("p");
    const before = paragraph?.firstChild;
    const after = image?.closest(".internal-embed")?.nextSibling;
    if (
      !(image instanceof HTMLImageElement) ||
      paragraph === null ||
      paragraph === undefined ||
      before === null ||
      before === undefined ||
      after === null ||
      after === undefined
    ) {
      throw new Error("no symbol in its paragraph");
    }
    const textBox = (node: Node, which: "first" | "last") => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = Array.from(range.getClientRects());
      const rect = which === "first" ? rects[0] : rects.at(-1);
      if (rect === undefined) throw new Error("no text");
      return rect;
    };
    const box = image.getBoundingClientRect();
    const lineBox = paragraph.getBoundingClientRect();
    const textBottom = textBox(before, "last").bottom;
    return {
      fontSize: Number.parseFloat(getComputedStyle(paragraph).fontSize),
      height: box.height,
      belowText: box.bottom - textBottom,
      textApart: textBox(after, "first").bottom - textBottom,
      lineHeight: lineBox.height,
      lineWidth: lineBox.width,
      within:
        box.left >= lineBox.left - 0.5 && box.right <= lineBox.right + 0.5,
    };
  }, `${symbol}.inkline-symbol`);
}

/**
 * Saves the part of the window that the line of the symbol `selector` finds
 * takes, the editor's or a paragraph of the note, with a little room around
 * it, for review. It is drawn at the window's own scale, as a larger one
 * would draw the note's symbol again from its file, sharper than the
 * editor's canvas, which has the window's pixels.
 */
async function saveLine(name: string, selector: string): Promise<void> {
  const clip = await browser.execute((wanted) => {
    const symbol = document.querySelector(wanted);
    const line = symbol?.closest("p, .inkline-preview");
    if (symbol === null || line === null || line === undefined) {
      throw new Error(`no ${wanted}`);
    }
    // The text, and the symbol whole: the note's is in an inline element,
    // whose box is only as tall as its text.
    const range = document.createRange();
    range.selectNodeContents(line);
    const text = range.getBoundingClientRect();
    const box = symbol.getBoundingClientRect();
    const room = 4;
    const top = Math.min(text.top, box.top) - room;
    const bottom = Math.max(text.bottom, box.bottom) + room;
    return {
      x: Math.floor(text.left - room),
      y: Math.floor(top),
      width: Math.ceil(text.width + 2 * room),
      height: Math.ceil(bottom - Math.floor(top)),
    };
  }, selector);
  await saveClip(name, clip, 1);
}

describe("The editor's line of text", function () {
  before(async function () {
    await loadModules();
  });

  beforeEach(async function () {
    await startOver();
  });

  for (const percent of [50, 100, 200]) {
    it(`shows the symbol at ${String(percent)}% as a note does`, async function () {
      await symbolSize(percent);
      await insert();
      await settledSurface();
      await draw(stroke);
      await framesDrawn();
      const shown = await preview();
      if (percent === 200) {
        await saveLine("preview-size-200-editor", ".inkline-preview-ink");
      }
      await save();
      const noted = await inNote();
      if (percent === 200) {
        await saveLine(
          "preview-size-200-note",
          ".workspace-leaf.mod-active .markdown-reading-view img.inkline-symbol",
        );
      }
      expect(shown.fontSize).toBe(fontSize);
      expect(noted.fontSize).toBe(fontSize);
      // 1.5 em times the Ink size, in both.
      const height = 1.5 * fontSize * (percent / 100);
      expect(shown.height).toBeCloseTo(height, 1);
      expect(noted.height).toBeCloseTo(height, 1);
      // Standing as far below the text before it, as both drop it by
      // 0.375 em times the Ink size, and the text after it on the same
      // line. Both lie on whole CSS pixels or halves of one.
      expect(Math.abs(shown.belowText - noted.belowText)).toBeLessThan(0.5);
      expect(Math.abs(shown.textApart)).toBeLessThan(0.5);
      expect(Math.abs(noted.textApart)).toBeLessThan(0.5);
      // The editor's line is as tall as the note's: at 200% the symbol makes
      // both two lines tall, which the editor's leaves room for, and in a
      // font that puts the text's top below the symbol's, as the CI
      // runner's does, it makes both a pixel taller at 100%.
      expect(Math.abs(shown.lineHeight - noted.lineHeight)).toBeLessThan(1);
      if (percent > 100) {
        expect(shown.lineHeight).toBeGreaterThan(2 * 1.5 * fontSize - 0.5);
      }
      expect(shown.scrolls).toBe(false);
      expect(shown.shown).toBe(true);
    });
  }

  it("stays in the window at 200%, the drawing area making room for it zoomed", async function () {
    await symbolSize(200);
    await insert();
    const usual = await settledSurface();
    await draw(stroke);
    await framesDrawn();
    expect(await preview()).toMatchObject({ scrolls: false, shown: true });
    await browser.keys("z");
    await waitForStatus("Zoomed in");
    await browser.waitUntil(
      async () => (await settledSurface()).height > usual.height * 1.3,
    );
    await framesDrawn();
    const zoomed = await preview();
    await saveScreenshot("preview-size-200-zoomed");
    expect(zoomed.lineHeight).toBeCloseTo(2 * 1.5 * fontSize, 0);
    // The controls, the drawing area, the line, and the status line in
    // view, without a scrollbar that would narrow the drawing area.
    expect(zoomed).toMatchObject({ scrolls: false, shown: true });
  });

  it("shrinks a symbol wider than the line to fit it, as a note does", async function () {
    await symbolSize(400);
    // Strokes from x 0 to about 3,930 pixels: at 400% in 16-pixel text, about
    // 1,960 pixels wide at its height, wider than the window, and so than the
    // editor's line, which the quick editor makes as wide as a dialog can be.
    // An ink is at most 4,096 pixels wide, so the size makes it wide enough.
    const xs: number[] = [];
    for (let x = 0; x <= 3900; x += 300) xs.push(x * 16);
    await createSymbol("Wide.ink.png", xs);
    await editFile("Wide.ink.png");
    await settledSurface();
    await framesDrawn();
    const shown = await preview();
    await saveScreenshot("preview-size-400-wide");
    expect(shown.drawnWidth).toBeGreaterThan(shown.lineWidth);
    expect(shown.within).toBe(true);
    expect(shown.height).toBeCloseTo(1.5 * fontSize * 4, 1);
    expect(shown).toMatchObject({ scrollsAcross: false, shown: true });
  });
});
