// Makes the pictures for Obsidian's community directory listing, as
// listing/README.md describes, from the sample vault: a screenshot of each
// main task at the 1200 by 800 pixels the listing asks for, and the icon from
// listing/icon.svg. It sits outside the ordinary suite's specs/ glob, as its
// result is pictures for a person to look at, not a check of the plugin.

import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { browser, expect } from "@wdio/globals";
import { defaultSettings } from "../../../src/settings.ts";
import { loadModules } from "../support/browser.ts";
import {
  collapseSidebars,
  drawSign,
  hideStatusBar,
  nameInk,
  pointerAway,
  setWindow,
  showUses,
  useSettings,
  useTheme,
} from "../support/capture.ts";
import { clickTop } from "../support/dialogs.ts";
import { chooseTool, waitForEditor } from "../support/editor.ts";
import { outputDirectory } from "../support/harness.ts";
import { setSidebarWidth, showLibrary } from "../support/library.ts";
import { openAtMarker } from "../support/notes.ts";
import {
  aroundSign,
  copyScreenshot,
  inkFolder,
  mainNote,
  makeSampleVault,
  pastePicture,
} from "../support/sample-vault.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";
import { framesDrawn } from "../support/waits.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const outputDir = outputDirectory(process.env.E2E_OUTPUT_DIR, root);

/** The size of a picture the listing takes, in pixels. */
const picture = { width: 1200, height: 800 };
/** The icon's side; the listing's form says nothing public about its size. */
const iconSide = 512;

/**
 * Lays the window out `width` CSS pixels wide, in the shape of a picture. The
 * fewer there are, the larger everything in it: the listing shows the pictures
 * small, in a row.
 */
async function fitWindow(width: number): Promise<void> {
  const scale = picture.width / width;
  await setWindow(width, picture.height / scale, scale);
}

/** Shows the note `file` in `mode`, in the only tab. */
async function show(file: string, mode: "preview" | "source"): Promise<void> {
  await browser.executeObsidian(
    async ({ app }, wanted, chosen) => {
      const note = app.vault.getFileByPath(wanted);
      if (note === null) throw new Error(`no ${wanted}`);
      const leaf = app.workspace.getLeaf(false);
      const others: { detach(): void }[] = [];
      app.workspace.iterateRootLeaves((other) => {
        if (other !== leaf) others.push(other);
      });
      for (const other of others) other.detach();
      await leaf.openFile(note, {
        active: true,
        state: { mode: chosen, source: false },
      });
    },
    file,
    mode,
  );
}

/** The first thing in the note in reading view that `selector` finds. */
function inNote(selector: string): string {
  return `.mod-root .markdown-reading-view ${selector}`;
}

/** Scrolls the note in reading view to what `selector` finds in it. */
async function scrollNote(selector: string): Promise<void> {
  const found = inNote(selector);
  await browser.$(found).waitForDisplayed();
  await browser.execute((wanted) => {
    const element = document.querySelector(wanted);
    const scroller = element?.closest(".markdown-preview-view");
    if (element == null || scroller == null) throw new Error(`no ${wanted}`);
    scroller.scrollTop +=
      element.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top -
      8;
  }, found);
}

/**
 * Takes a picture once nothing in it moves, with the pointer out of the way
 * unless it is `drawing`, and checks that it fits the form.
 */
async function shoot(
  name: string,
  { drawing = false }: { drawing?: boolean } = {},
): Promise<void> {
  await browser.$(".notice", { strict: false }).waitForExist({ reverse: true });
  await browser.execute(async () => {
    await Promise.allSettled(
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation.effect?.getComputedTiming().iterations !== Infinity,
        )
        .map((animation) => animation.finished),
    );
  });
  if (!drawing) await pointerAway();
  await framesDrawn();
  await saveScreenshot(name);
  const run = `${browser.getObsidianVersion()}-${browser.getObsidianInstallerVersion()}`;
  const bytes = readFileSync(
    path.join(outputDir, "screenshots", run, `${name}.png`),
  );
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([
    picture.width,
    picture.height,
  ]);
}

describe("The listing's pictures", function () {
  before(async function () {
    this.timeout(300_000);
    await startOver();
    await loadModules();
    await setWindow(picture.width, picture.height, 1);
    // The sample vault keeps its inks in a folder, which Ink folder chooses
    // only while they are made: the pictures show the default settings.
    await useSettings({ ...defaultSettings, symbolFolder: inkFolder });
    await makeSampleVault();
    await useSettings(defaultSettings);
    await useTheme("moonstone");
    await collapseSidebars();
    await hideStatusBar();
    // No picture shows a text cursor.
    await browser.execute(() => {
      const style = document.createElement("style");
      style.textContent = "* { caret-color: transparent !important; }";
      document.head.append(style);
    });
  });

  after(async function () {
    await browser.sendCommand("Emulation.clearDeviceMetricsOverride", {});
    await startOver();
  });

  it("renders the icon", async function () {
    const svg = readFileSync(path.join(root, "listing/icon.svg"), "utf8");
    const encoded = await browser.execute(
      async (text, side) => {
        const image = new Image();
        image.src = `data:image/svg+xml;base64,${btoa(text)}`;
        await image.decode();
        const canvas = new OffscreenCanvas(side, side);
        const context = canvas.getContext("2d");
        if (context === null) throw new Error("no 2D canvas context");
        context.drawImage(image, 0, 0, side, side);
        const blob = await canvas.convertToBlob({ type: "image/png" });
        const bytes = new Uint8Array(await blob.arrayBuffer());
        return btoa(String.fromCharCode(...bytes));
      },
      svg,
      iconSide,
    );
    const directory = path.join(outputDir, "screenshots");
    await mkdir(directory, { recursive: true });
    await writeFile(
      path.join(directory, "listing-icon.png"),
      Buffer.from(encoded, "base64"),
    );
  });

  it("shows symbols in a note", async function () {
    await fitWindow(810);
    await browser.executeObsidian(async ({ app }, wanted) => {
      const note = app.vault.getFileByPath(wanted);
      if (note === null) throw new Error(`no ${wanted}`);
      // The game's picture is smaller than in the guide's pictures, to leave
      // room for the symbols in the text below it.
      await app.vault.process(note, (text) => text.replace("|640]]", "|520]]"));
    }, mainNote);
    await show(mainNote, "preview");
    await scrollNote("img:not(.inkline-symbol)");
    await browser
      .$(inNote("h2 img.inkline-symbol"), { strict: false })
      .waitForDisplayed();
    await shoot("listing-1-reading");
  });

  it("draws a symbol in the quick editor", async function () {
    await fitWindow(900);
    await show("The lighthouse.md", "source");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await drawSign("tower");
    await nameInk("tower");
    await shoot("listing-2-drawing");
    await browser.keys(["Escape"]);
    await clickTop("Discard");
    await browser.$(".inkline-editor").waitForExist({ reverse: true });
  });

  it("traces a symbol in the full editor, beside a note", async function () {
    await fitWindow(1020);
    await useTheme("obsidian");
    await show(mainNote, "preview");
    await browser.executeObsidian(({ app }) => {
      const note = app.workspace.getLeaf(false);
      const leaf = app.workspace.getLeaf("split", "vertical");
      const setDimension: unknown = Reflect.get(note.parent, "setDimension");
      if (typeof setDimension !== "function") throw new Error("no pane size");
      Reflect.apply(setDimension, note.parent, [35]);
      Reflect.apply(setDimension, leaf.parent, [65]);
      app.workspace.setActiveLeaf(leaf, { focus: true });
    });
    await browser.executeObsidianCommand("inkline:create-symbol");
    await waitForEditor();
    // The last word of the inscription, whole.
    await copyScreenshot(aroundSign("gate", { width: 372, height: 184 }));
    await pastePicture();
    await nameInk("gate");
    await chooseTool("draw");
    await drawSign("gate", [1, 1, 0.6]);
    await shoot("listing-3-tracing", { drawing: true });
    await useTheme("moonstone");
  });

  it("offers inks while typing", async function () {
    const note = "Chests.md";
    await fitWindow(690);
    await browser.executeObsidian(async ({ app }, wanted) => {
      const file = app.vault.getFileByPath(wanted);
      if (file === null) throw new Error(`no ${wanted}`);
      await app.vault.append(
        file,
        "\nThe big one says ![[key.ink.png]]![[gate.ink.png]] and MARK\n",
      );
    }, note);
    await show(note, "source");
    await openAtMarker(note, "MARK");
    await browser.keys([";", ";", "l", "i"]);
    await browser.$(".suggestion-container").waitForExist();
    await shoot("listing-4-inserting");
    await browser.keys(["Escape"]);
  });

  it("shows the library", async function () {
    await fitWindow(810);
    await show(mainNote, "preview");
    await showLibrary();
    await setSidebarWidth(395);
    await scrollNote("h2");
    await browser.$(".inkline-library input").setValue("to");
    await showUses("gate");
    await browser.execute(() => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    });
    await shoot("listing-5-library");
  });
});
