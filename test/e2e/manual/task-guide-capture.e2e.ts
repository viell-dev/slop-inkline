// Makes the README's and the guide's pictures, in docs/screenshots/, from the
// sample vault: a player's notes on an invented game. Run it separately from
// the end-to-end suite, as CONTRIBUTING.md describes, as its result is
// pictures for a person to look at, not a check of the plugin.

import { browser } from "@wdio/globals";
import { defaultSettings } from "../../../src/settings.ts";
import { loadModules } from "../support/browser.ts";
import {
  cardOf,
  collapseSidebars,
  drawSign,
  hideStatusBar,
  nameInk,
  pointerAway,
  setWindow,
  showUses,
  useSettings,
  useTheme,
  writeNote,
} from "../support/capture.ts";
import { chooseTool, waitForEditor, waitForStatus } from "../support/editor.ts";
import { setSidebarWidth, showLibrary } from "../support/library.ts";
import { openAtMarker } from "../support/notes.ts";
import { boxOf } from "../support/pointer.ts";
import {
  aroundSign,
  closeCrop,
  copyScreenshot,
  inkFolder,
  mainNote,
  makeSampleVault,
  pastePicture,
} from "../support/sample-vault.ts";
import { saveClip } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";
import { framesDrawn } from "../support/waits.ts";

const themes = [
  ["moonstone", "light"],
  ["obsidian", "dark"],
] as const;

/** How many pixels of a picture show each CSS pixel, for a dense screen. */
const scale = 2;

/**
 * Saves the part of the window that `selector` finds, or down to 8 pixels
 * under what `last` finds in it.
 */
async function crop(
  name: string,
  selector: string,
  last?: string,
): Promise<void> {
  // Each ink saved leaves one of its own.
  await browser.$(".notice", { strict: false }).waitForExist({ reverse: true });
  await framesDrawn();
  const box = await boxOf(selector);
  const x = Math.ceil(box.left);
  const y = Math.ceil(box.top);
  const bottom =
    last === undefined
      ? box.bottom
      : Math.min(box.bottom, (await boxOf(last)).bottom + 8);
  await saveClip(
    name,
    {
      x,
      y,
      width: Math.floor(box.right) - x,
      height: Math.floor(bottom) - y,
    },
    1,
  );
}

const library = '.workspace-leaf-content[data-type="inkline-library"]';

describe("The README's and the guide's pictures", function () {
  before(async function () {
    await startOver();
    await useSettings({
      ...defaultSettings,
      symbolFolder: inkFolder,
      brushWidth: 12,
    });
    await loadModules();
    await useTheme("moonstone");
  });

  after(async function () {
    await browser.sendCommand("Emulation.clearDeviceMetricsOverride", {});
    await startOver();
  });

  it("draws in the quick editor and in the full editor", async function () {
    this.timeout(120_000);
    await setWindow(800, 720, scale);
    await collapseSidebars();
    await writeNote(
      "The lighthouse.md",
      "## Symbols by the stairs\n\nThe door is marked with HERE\n\nThe second mark is a crescent.\n",
    );
    await openAtMarker("The lighthouse.md", "HERE");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await drawSign("tower");
    await nameInk("tower");
    await pointerAway();
    await crop("guide-quick-editor", ".modal.inkline-editor");
    await browser.keys(["Control", "Enter"]);
    await browser.$(".inkline-editor").waitForExist({ reverse: true });

    await browser.executeObsidian(({ app }) => {
      const leaf = app.workspace.getLeaf("split", "vertical");
      app.workspace.setActiveLeaf(leaf, { focus: true });
    });
    await browser.executeObsidianCommand("inkline:create-symbol");
    await waitForEditor();
    await drawSign("moon");
    await nameInk("moon");
    await browser.keys(["Control", "Enter"]);
    await waitForStatus("Saved");
    await pointerAway();
    await crop(
      "guide-full-editor",
      ".workspace-split.mod-root",
      ".inkline-preview",
    );
    await startOver();
  });

  it("makes ink of a sign, and traces over another", async function () {
    this.timeout(120_000);
    // Where nothing in the note shows at the corners of the quick editor.
    await setWindow(800, 900, scale);
    await collapseSidebars();
    await writeNote("The lighthouse.md", "By the stairs: HERE\n");
    await openAtMarker("The lighthouse.md", "HERE");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await chooseTool("trace");
    await copyScreenshot(closeCrop("gate"));
    await pastePicture();
    await nameInk("gate");
    await browser.$('[data-inkline-button="ink"]').click();
    await browser.$('[data-inkline-button="apply"]').waitForDisplayed();
    await pointerAway();
    await crop("guide-make-ink", ".modal.inkline-editor");
    await browser.$('.inkline-editor [data-inkline-button="cancel"]').click();

    await setWindow(1300, 720, scale);
    await useTheme("obsidian");
    // Whole signs, as many as the drawing area has room for.
    await copyScreenshot(aroundSign("road", { width: 424, height: 184 }));
    await pastePicture();
    await nameInk("road");
    await chooseTool("draw");
    await drawSign("road", [1, 0.6]);
    await crop("guide-tracing", ".modal.inkline-editor");
    await startOver();
    await useTheme("moonstone");
  });

  it("shows the player's notes and the library", async function () {
    this.timeout(300_000);
    await makeSampleVault();
    await collapseSidebars();
    await browser.executeObsidian(async ({ app }, path) => {
      const note = app.vault.getFileByPath(path);
      if (note === null) throw new Error(`no ${path}`);
      await app.workspace
        .getLeaf(false)
        .openFile(note, { state: { mode: "preview" } });
      app.workspace.rightSplit.expand();
    }, mainNote);
    await setSidebarWidth(300);
    await hideStatusBar();
    await setWindow(1240, 860, scale);
    await showLibrary();
    await showUses("gate");
    for (const [theme, name] of themes) {
      await useTheme(theme);
      await pointerAway();
      await crop(`guide-reading-${name}`, "body");
      await crop(`guide-library-cards-${name}`, library, cardOf("moon"));
    }
    await browser.$(cardOf("gate")).$(".inkline-library-edit").click();
    await browser
      .$(".inkline-library-edit-form")
      .$("button=Save")
      .waitForEnabled();
    for (const [theme, name] of themes) {
      await useTheme(theme);
      await pointerAway();
      await crop(`guide-library-details-${name}`, library, cardOf("key"));
    }
    await useTheme("moonstone");
  });
});
