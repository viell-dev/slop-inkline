// Makes the README's and the guide's pictures, in docs/screenshots/, from the
// sample vault: a player's notes on an invented game. Run it separately from
// the end-to-end suite, as CONTRIBUTING.md describes, as its result is
// pictures for a person to look at, not a check of the plugin.

import { browser } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";
import { lineBox } from "../../../src/ink/geometry.ts";
import { defaultSettings } from "../../../src/settings.ts";
import { loadModules } from "../support/browser.ts";
import {
  chooseTool,
  draw,
  settledSurface,
  waitForEditor,
  waitForStatus,
} from "../support/editor.ts";
import { showLibrary } from "../support/library.ts";
import { openAtMarker } from "../support/notes.ts";
import { boxOf } from "../support/pointer.ts";
import {
  aroundSign,
  closeCrop,
  copyScreenshot,
  inkFolder,
  inkOf,
  mainNote,
  makeSampleVault,
  pastePicture,
  signHeight,
  signs,
  type SignName,
} from "../support/sample-vault.ts";
import { saveClip } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";
import { framesDrawn } from "../support/waits.ts";

const themes = [
  ["moonstone", "light"],
  ["obsidian", "dark"],
] as const;

/**
 * Lays the window out at `width` by `height` CSS pixels, two pixels of the
 * picture to each, so that text and ink stay sharp on a dense screen.
 */
async function setWindow(width: number, height: number): Promise<void> {
  await browser.sendCommand("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 2,
    mobile: false,
  });
  await browser.waitUntil(async () =>
    browser.execute(
      (wide, high) =>
        window.innerWidth === wide &&
        window.innerHeight === high &&
        devicePixelRatio === 2,
      width,
      height,
    ),
  );
  await framesDrawn();
}

async function useTheme(theme: (typeof themes)[number][0]): Promise<void> {
  await browser.executeObsidian(({ app }, wanted) => {
    const change: unknown = Reflect.get(app, "changeTheme");
    if (typeof change !== "function") throw new Error("no themes");
    Reflect.apply(change, app, [wanted]);
  }, theme);
  await browser.waitUntil(async () =>
    browser.execute(
      (dark) => document.body.classList.contains("theme-dark") === dark,
      theme === "obsidian",
    ),
  );
}

/** Moves the pointer where it points at nothing that shows it. */
async function pointerAway(): Promise<void> {
  await browser.action("pointer").move({ x: 4, y: 660 }).perform();
  await browser.$(".tooltip").waitForExist({ reverse: true });
}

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

/**
 * Draws some of the strokes of the sign `name` in the middle of the drawing
 * area, where a picture cropped around the sign lies: by each stroke's
 * number, how much of it.
 */
async function drawSign(
  name: SignName,
  parts: readonly number[] = signs[name].strokes.map(() => 1),
): Promise<void> {
  const { width, height } = await settledSurface();
  const unit = signHeight / 100 / lineBox.height;
  // Where Inkline centers a pasted picture: the middle of a capital letter,
  // which is 0.714 em tall in Noto Sans, the font in the Docker image.
  const middle = (lineBox.baseline - 0.357 * lineBox.pxPerEm) / lineBox.height;
  for (const [index, part] of parts.entries()) {
    const stroke = signs[name].strokes[index] ?? [];
    await draw(
      stroke
        .slice(0, Math.ceil(stroke.length * part))
        // Every other point, as points a pixel apart would draw a wobble.
        .filter((_, at) => stroke.length < 3 || at % 2 === 0)
        .map(([x, y]) => [
          0.5 + ((x - signs[name].width / 2) * unit * height) / width,
          middle + (y - 50) * unit,
        ]),
    );
  }
}

async function writeNote(file: string, text: string): Promise<void> {
  await browser.executeObsidian(
    async ({ app }, path, content) => {
      await app.vault.create(path, content);
    },
    file,
    text,
  );
}

async function nameInk(name: string): Promise<void> {
  await browser.$(".inkline-editor .inkline-name").setValue(name);
  await browser.keys(["Enter"]);
}

async function collapseSidebars(): Promise<void> {
  await browser.executeObsidian(({ app }) => {
    app.workspace.leftSplit.collapse();
    app.workspace.rightSplit.collapse();
  });
}

/** Opens Uses on the card of the sign `name`. */
async function showUses(name: SignName): Promise<void> {
  const card = browser.$(cardOf(name));
  await card.$(".inkline-library-uses").waitForClickable();
  await card.$(".inkline-library-uses").click();
  await card.$(".inkline-library-notes").waitForExist();
}

function cardOf(name: SignName): string {
  return `.inkline-library-symbol[data-inkline-path="${inkOf(name)}"]`;
}

const library = '.workspace-leaf-content[data-type="inkline-library"]';

describe("The README's and the guide's pictures", function () {
  before(async function () {
    await startOver();
    await browser.executeObsidian(
      async ({ plugins }, settings) => {
        await plugins.inkline.saveData(settings);
      },
      { ...defaultSettings, symbolFolder: inkFolder, brushWidth: 12 },
    );
    await obsidianPage.disablePlugin("inkline");
    await obsidianPage.enablePlugin("inkline");
    await loadModules();
    await useTheme("moonstone");
  });

  after(async function () {
    await browser.sendCommand("Emulation.clearDeviceMetricsOverride", {});
    await startOver();
  });

  it("draws in the quick editor and in the full editor", async function () {
    this.timeout(120_000);
    await setWindow(800, 720);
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
    await setWindow(800, 900);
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

    await setWindow(1300, 720);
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
    await browser.executeObsidian(
      async ({ app }, path, width) => {
        const note = app.vault.getFileByPath(path);
        if (note === null) throw new Error(`no ${path}`);
        await app.workspace
          .getLeaf(false)
          .openFile(note, { state: { mode: "preview" } });
        const { rightSplit } = app.workspace;
        rightSplit.expand();
        const setSize: unknown = Reflect.get(rightSplit, "setSize");
        if (typeof setSize !== "function") throw new Error("no sidebar size");
        Reflect.apply(setSize, rightSplit, [width]);
        // It covers the end of the library.
        document
          .querySelector<HTMLElement>(".status-bar")
          ?.style.setProperty("visibility", "hidden");
      },
      mainNote,
      300,
    );
    await setWindow(1240, 860);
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
