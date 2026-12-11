import { browser, expect } from "@wdio/globals";
import { defaultBrushWidth } from "../../../src/editor/brushes.ts";
import { obsidianPage } from "wdio-obsidian-service";
import {
  defaultSettings,
  guideUrl,
  symbolScaleRange,
} from "../../../src/settings.ts";
import { loadModules } from "../support/browser.ts";
import { waitForNotice } from "../support/dialogs.ts";
import { brushSize, chooseBrushSize } from "../support/editing.ts";
import {
  chooseTool,
  draw,
  settledSurface,
  waitForEditor,
  waitForStatus,
} from "../support/editor.ts";
import { guideRows } from "../support/grid.ts";
import { noteText, openAtMarker } from "../support/notes.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";
import { createSymbol } from "../support/vault-files.ts";
import { framesDrawn } from "../support/waits.ts";

let mainWindow = "";

/** Opens the real settings tab, including Obsidian's separate settings window. */
async function openSettings(): Promise<void> {
  await browser.executeObsidianCommand("app:open-settings");
  await browser.waitUntil(
    async () => {
      for (const handle of await browser.getWindowHandles()) {
        await browser.switchToWindow(handle);
        if (await browser.$(".vertical-tab-nav-item=Inkline").isExisting())
          return true;
      }
      return false;
    },
    { timeoutMsg: "Inkline's settings tab did not open in any window" },
  );
  const tab = browser.$(".vertical-tab-nav-item=Inkline");
  await tab.waitForDisplayed();
  await tab.click();
  await settingItem("Insert trigger").waitForDisplayed();
}

/**
 * A setting's dropdown. Obsidian puts a hidden copy beside it, holding only
 * the chosen option, to measure the width it fits.
 */
const dropdown = "select:not(.is-measuring)";

/** The row of a setting, by its visible label. */
function settingItem(name: string): ReturnType<typeof browser.$> {
  return browser.$(
    `//div[contains(concat(' ', normalize-space(@class), ' '), ' setting-item ')][.//div[contains(@class, 'setting-item-name')][normalize-space(.)="${name}"]]`,
  );
}

async function closeSettings(): Promise<void> {
  const settingsWindow = await browser.getWindowHandle();
  if (settingsWindow !== mainWindow) {
    await browser.closeWindow();
    await browser.waitUntil(
      async () => !(await browser.getWindowHandles()).includes(settingsWindow),
    );
  } else {
    await browser.keys(["Escape"]);
  }
  await browser.switchToWindow(mainWindow);
  await browser.execute(() => {
    window.focus();
  });
  await browser.$(".vertical-tab-content").waitForExist({ reverse: true });
}

async function clickSettingToggle(name: string): Promise<void> {
  await settingItem(name).$(".checkbox-container").click();
}

/** Waits for the preferences written to disk, not just the displayed control. */
async function waitForStored(expected: Record<string, unknown>): Promise<void> {
  await browser.waitUntil(async () => {
    const data = await browser.executeObsidian(async ({ plugins }) => {
      const stored: unknown = await plugins.inkline.loadData();
      return stored;
    });
    return (
      typeof data === "object" &&
      data !== null &&
      Object.entries(expected).every(
        ([key, value]) => Reflect.get(data, key) === value,
      )
    );
  });
}

describe("Inkline settings", function () {
  before(async function () {
    mainWindow = await browser.getWindowHandle();
  });

  beforeEach(async function () {
    for (const handle of await browser.getWindowHandles()) {
      if (handle === mainWindow) continue;
      await browser.switchToWindow(handle);
      await browser.closeWindow();
    }
    await browser.switchToWindow(mainWindow);
    await startOver();
    await obsidianPage.disablePlugin("inkline");
    await browser.executeObsidian(async ({ app }, defaults) => {
      await app.vault.adapter.write(
        `${app.vault.configDir}/plugins/inkline/data.json`,
        JSON.stringify(defaults),
      );
    }, defaultSettings);
    await obsidianPage.enablePlugin("inkline");
    await loadModules();
  });

  after(async function () {
    await startOver();
    // As in beforeEach, without the plugin, which the last test run may have
    // left off or loading.
    await obsidianPage.disablePlugin("inkline");
    await browser.executeObsidian(async ({ app }, defaults) => {
      await app.vault.adapter.write(
        `${app.vault.configDir}/plugins/inkline/data.json`,
        JSON.stringify(defaults),
      );
    }, defaultSettings);
    await obsidianPage.enablePlugin("inkline");
  });

  it("shows every control with its default", async function () {
    await openSettings();
    expect(await settingItem("Insert trigger").$("input").getValue()).toBe(
      ";;",
    );
    expect(await settingItem("Ink folder").$("input").getValue()).toBe("");
    const brush = settingItem("Brush size").$(dropdown);
    expect(await brush.getValue()).toBe(String(defaultBrushWidth));
    // The scale's widths, as plain numbers, thinnest first.
    expect(
      await brush.$$("option").map(async (option) => option.getText()),
    ).toEqual(
      [6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 21, 24].map((width) =>
        String(width),
      ),
    );
    expect(await settingItem("Ink size").$("input").getValue()).toBe("100");
    expect(await settingItem("Grid size").$("input").getValue()).toBe("5");
    expect(await settingItem("Editor buttons").$(dropdown).getValue()).toBe(
      "icons",
    );
    // Pen pressure was removed with pen-device support (#101).
    expect(await settingItem("Pen pressure").isExisting()).toBe(false);
    for (const name of [
      "Text color",
      "Shared brush size",
      "Show guides in a new editor",
      "Ascender line",
      "Cap height line",
      "x-height line",
      "Baseline",
      "Descender line",
    ]) {
      expect(
        await settingItem(name).$(".checkbox-container").getAttribute("class"),
      ).toContain("is-enabled");
    }
    await saveScreenshot("settings");
    await closeSettings();
  });

  it("groups the settings under their headings, with a top guide note and defaults", async function () {
    await openSettings();
    // A note linking to the guide comes first, then General, Appearance,
    // Editor, and Grid and guides, in the order the guide's settings page
    // gives. Each heading and name sits on a line of its own.
    const tab = browser.$(".vertical-tab-content");
    const text = `\n${await tab.getText()}\n`;
    const order = [
      "General",
      "Insert trigger",
      "Ink folder",
      "Appearance",
      "Ink size",
      "Text color",
      "Editor",
      "Editor buttons",
      "Brush size",
      "Shared brush size",
      "Grid and guides",
      "Grid size",
      "Show guides in a new editor",
      "Ascender line",
      "Descender line",
    ];
    const positions = order.map((name) => text.indexOf(`\n${name}\n`));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    // The top note links to the guide's home page, before the General heading.
    const guideLink = tab.$(".setting-item-description a");
    expect(await guideLink.getText()).toBe("Inkline user guide");
    expect(await guideLink.getAttribute("href")).toBe(guideUrl);
    expect(text.indexOf("Inkline user guide")).toBeLessThan(positions[0] ?? -1);
    // Numeric settings state their defaults, and Grid size has no link of its own.
    const inkSizeDesc = await settingItem("Ink size")
      .$(".setting-item-description")
      .getText();
    expect(inkSizeDesc).toMatch(
      new RegExp(`Default: ${String(defaultSettings.symbolScale)}%$`),
    );
    expect(await settingItem("Ink size").getText()).toContain("100%");
    const brushDesc = await settingItem("Brush size")
      .$(".setting-item-description")
      .getText();
    expect(brushDesc).toBe(
      `The width each tool's brush starts with in pixels in a new editor. Every ink is 192 drawing pixels tall. Default: ${String(defaultBrushWidth)}`,
    );
    expect(
      await settingItem("Brush size").$(dropdown).$("option:checked").getText(),
    ).toBe(String(defaultBrushWidth));
    const gridDesc = await settingItem("Grid size")
      .$(".setting-item-description")
      .getText();
    expect(gridDesc).toMatch(
      new RegExp(`Default: ${String(defaultSettings.gridCells)}$`),
    );
    expect(await settingItem("Grid size").getText()).toMatch(/\b5\s+cells\b/u);
    expect(
      await settingItem("Grid size")
        .$(".setting-item-description a")
        .isExisting(),
    ).toBe(false);
    await saveScreenshot("settings-arrangement");
    await settingItem("Editor buttons").scrollIntoView();
    await saveScreenshot("settings-arrangement-editor");
    await settingItem("Grid size").scrollIntoView();
    await saveScreenshot("settings-arrangement-grid");
    await closeSettings();
  });

  it("stores Grid size from its slider, from 2 to 10 cells", async function () {
    await openSettings();
    const slider = settingItem("Grid size").$("input");
    await slider.click();
    await browser.keys(["Home"]);
    await waitForStored({ gridCells: 2 });
    await browser.keys(["End"]);
    await waitForStored({ gridCells: 10 });
    await browser.keys(["ArrowLeft"]);
    await browser.keys(["ArrowLeft"]);
    await waitForStored({ gridCells: 8 });
    await saveScreenshot("settings-grid-size");
    await closeSettings();
  });

  it("uses a changed trigger immediately and refuses an ordinary word", async function () {
    await createSymbol("gate.ink.png");
    await openSettings();
    await settingItem("Insert trigger").$("input").setValue("::");
    await waitForStored({ trigger: "::" });
    await settingItem("Insert trigger").$("input").setValue("word");
    await settingItem("Brush size").$(dropdown).click();
    await closeSettings();
    await waitForStored({ trigger: "::" });
    await openAtMarker("Editor.md", "HERE");
    await browser.keys([";", ";", "g", "a"]);
    expect(await browser.$(".inkline-suggestion").isExisting()).toBe(false);
    await browser.executeObsidian(({ app, obsidian }) => {
      const editor = app.workspace.getActiveViewOfType(
        obsidian.MarkdownView,
      )?.editor;
      if (editor === undefined) throw new Error("no editor");
      editor.setValue("Read ");
      editor.setCursor({ line: 0, ch: 5 });
      editor.focus();
    });
    await browser.keys([":", ":", "g", "a"]);
    await browser.$(".inkline-suggestion-name=gate").waitForExist();
    await browser.keys(["Enter"]);
    await browser.waitUntil(
      async () => (await noteText()) === "Read ![[gate.ink.png]]",
    );
  });

  it("stores a symbol folder, refusing one that leaves the vault", async function () {
    await openSettings();
    await settingItem("Ink folder").$("input").setValue("/Signs/Script/");
    await waitForStored({ symbolFolder: "Signs/Script" });
    await settingItem("Ink folder").$("input").setValue("../Signs");
    // A change stored after it shows that the refused folder stored nothing.
    await settingItem("Brush size")
      .$(dropdown)
      .selectByAttribute("value", "18");
    await waitForStored({ brushWidth: 18, symbolFolder: "Signs/Script" });
    await closeSettings();
  });

  it("starts the brush from the size an earlier version stored, and keeps that size for it", async function () {
    // As a version before the scale stores its settings: XL, by its index,
    // and no width.
    const { brushWidth: _, ...earlier } = { ...defaultSettings, brushSize: 3 };
    await obsidianPage.disablePlugin("inkline");
    await browser.executeObsidian(async ({ app }, stored) => {
      await app.vault.adapter.write(
        `${app.vault.configDir}/plugins/inkline/data.json`,
        JSON.stringify(stored),
      );
    }, earlier);
    await obsidianPage.enablePlugin("inkline");
    await openSettings();
    expect(await settingItem("Brush size").$(dropdown).getValue()).toBe("24");
    // A change to another setting stores the width, and leaves the old size
    // as it was, for going back to that version.
    await clickSettingToggle("Show guides in a new editor");
    await waitForStored({ brushWidth: 24, brushSize: 3, guides: false });
    await settingItem("Brush size").$(dropdown).selectByAttribute("value", "9");
    await waitForStored({ brushWidth: 9, brushSize: 3 });
    await closeSettings();
    await openAtMarker("Editor.md", "HERE");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    expect(await brushSize()).toBe("9");
  });

  it("stores Shared brush size from its toggle, and keeps it across reload", async function () {
    await openSettings();
    const shared = settingItem("Shared brush size");
    await shared.scrollIntoView();
    await saveScreenshot("settings-shared-brush-size", shared);
    await clickSettingToggle("Shared brush size");
    await waitForStored({ sharedBrushSize: false });
    await closeSettings();
    await obsidianPage.disablePlugin("inkline");
    await obsidianPage.enablePlugin("inkline");
    await openAtMarker("Editor.md", "HERE");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    // Off, a width chosen for Draw is Draw's alone.
    await chooseBrushSize("16");
    await chooseTool("erase");
    expect(await brushSize()).toBe(String(defaultBrushWidth));
    await chooseTool("draw");
    expect(await brushSize()).toBe("16");
  });

  it("stores Editor buttons from its dropdown and applies it to a new editor", async function () {
    await openSettings();
    const select = settingItem("Editor buttons").$(dropdown);
    // Icons only, by default.
    expect(await select.getValue()).toBe("icons");
    const choices = await select
      .$$("option")
      .map(async (option) => option.getText());
    expect(choices).toEqual(["Icons and text", "Icons only", "Text only"]);
    await select.selectByAttribute("value", "text");
    await waitForStored({ buttonLabels: "text" });
    await closeSettings();
    await openAtMarker("Editor.md", "HERE");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    const draw = browser.$('[data-inkline-button="draw"]');
    expect(await draw.$(".inkline-button-icon").isExisting()).toBe(false);
    expect((await draw.getText()).trim()).toBe("Draw");
    expect(await draw.getAttribute("aria-label")).toBe(
      "Draw: add ink freehand (D)",
    );
  });

  it("keeps drawing defaults across reload and applies them to a new editor", async function () {
    await openSettings();
    await settingItem("Brush size")
      .$(dropdown)
      .selectByAttribute("value", "21");
    await clickSettingToggle("Show guides in a new editor");
    await waitForStored({ brushWidth: 21, guides: false });
    await closeSettings();
    await obsidianPage.disablePlugin("inkline");
    await obsidianPage.enablePlugin("inkline");
    await openAtMarker("Editor.md", "HERE");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await settledSurface();
    expect(await brushSize()).toBe("21");
    expect(
      await browser
        .$('[data-inkline-button="guides"]')
        .getAttribute("aria-pressed"),
    ).toBe("false");
    expect((await guideRows()).drawn).toBe(0);
    await draw(
      [
        [0.3, 0.3],
        [0.5, 0.7],
      ],
      "pen",
    );
    await browser.keys(["Control", "s"]);
    await waitForStatus("Saved");
    const strokes = await browser.executeObsidian(async ({ app }) => {
      const file = app.vault.getFileByPath("001.ink.png");
      if (file === null) throw new Error("no saved symbol");
      const opened = await window.inklineTest.canvas.openInk(
        new Uint8Array(await app.vault.readBinary(file)),
      );
      if (opened.kind !== "editable")
        throw new Error("saved symbol cannot be edited");
      return opened.document.strokes;
    });
    expect(strokes).toHaveLength(1);
    // A pen draws as a mouse does: symbols record no pen pressure (#101).
    expect(strokes[0]).not.toHaveProperty("pressure");
  });

  it("applies size and stored colour to open notes while preserving explicit sizes", async function () {
    await createSymbol("gate.ink.png");
    await browser.executeObsidian(async ({ app }) => {
      const note = await app.vault.create(
        "Settings.md",
        "Plain ![[gate.ink.png]] and sized ![[gate.ink.png|24]].\n",
      );
      await app.workspace
        .getLeaf(false)
        .openFile(note, { state: { mode: "preview" } });
    });
    await browser
      .$(".markdown-reading-view img.inkline-symbol", { strict: false })
      .waitForExist();
    const sizes = () =>
      browser.execute(() =>
        Array.from(
          document.querySelectorAll<HTMLImageElement>(
            ".markdown-reading-view img.inkline-symbol",
          ),
        ).map((image) => ({
          height: image.getBoundingClientRect().height,
          sized: image.hasAttribute("width") || image.hasAttribute("height"),
          mask: getComputedStyle(image).maskImage,
          objectPosition: getComputedStyle(image).objectPosition,
        })),
      );
    const before = await sizes();
    expect(before).toHaveLength(2);
    await openSettings();
    await settingItem("Ink size").$("input").click();
    await browser.keys(["Home"]);
    // Native slider keys: 50%, then ten 5% steps to 100%, then ten to 150%.
    for (let step = 0; step < 20; step++) await browser.keys(["ArrowRight"]);
    await clickSettingToggle("Text color");
    await waitForStored({ symbolScale: 150, textColor: false });
    await closeSettings();
    const after = await sizes();
    for (let index = 0; index < before.length; index++) {
      const original = before[index];
      const changed = after[index];
      expect(changed?.height).toBeCloseTo(
        (original?.height ?? 0) * (original?.sized === true ? 1 : 1.5),
        0,
      );
      expect(changed?.mask).toBe("none");
      // The image's own pixels in sight: filling an explicit size, and in a
      // symbol's line box placed where they keep its baseline (#241).
      expect(changed?.objectPosition).toBe(
        original?.sized === true ? "50% 50%" : "0px 75%",
      );
    }
    const first = await browser
      .$(".markdown-reading-view img.inkline-symbol", { strict: false })
      .getElement();
    await saveScreenshot("settings-stored-colour");
    const shot = await browser.takeElementScreenshot(first.elementId);
    const grey = await browser.execute(async (png) => {
      const bytes = Uint8Array.from(atob(png), (character) =>
        character.charCodeAt(0),
      );
      const image = await createImageBitmap(new Blob([bytes]));
      const { data } = window.inklineTest.canvas.readPixels(image);
      image.close();
      let count = 0;
      for (let pixel = 0; pixel < data.length; pixel += 4) {
        if (
          [0, 1, 2].every(
            (channel) => Math.abs((data[pixel + channel] ?? 0) - 126) <= 4,
          )
        )
          count++;
      }
      return count;
    }, shot);
    expect(grey).toBeGreaterThan(0);
    await obsidianPage.disablePlugin("inkline");
    expect(
      await browser.execute(() =>
        document.documentElement.style.getPropertyValue("--inkline-scale"),
      ),
    ).toBe("");
    expect(
      await browser.execute(() =>
        document.documentElement.hasClass("inkline-stored-color"),
      ),
    ).toBe(false);
  });

  it("applies display settings to new and existing popout windows", async function () {
    await createSymbol("gate.ink.png");
    await openSettings();
    await settingItem("Ink size").$("input").click();
    await browser.keys(["End"]);
    await clickSettingToggle("Text color");
    await waitForStored({
      symbolScale: symbolScaleRange.max,
      textColor: false,
    });
    await closeSettings();
    await browser.executeObsidian(async ({ app }) => {
      const note = await app.vault.create(
        "Popout.md",
        "See ![[gate.ink.png]].\n",
      );
      await app.workspace
        .openPopoutLeaf()
        .openFile(note, { state: { mode: "preview" } });
    });
    const popoutState = () =>
      browser.executeObsidian(({ app }) => {
        const view = app.workspace
          .getLeavesOfType("markdown")
          .find((leaf) => leaf.view.containerEl.doc !== document)?.view;
        const doc = view?.containerEl.doc;
        const image = doc?.querySelector("img.inkline-symbol");
        return {
          scale: doc?.documentElement.style.getPropertyValue("--inkline-scale"),
          stored: doc?.documentElement.hasClass("inkline-stored-color"),
          mask:
            image === null || image === undefined
              ? undefined
              : doc?.defaultView?.getComputedStyle(image).maskImage,
        };
      });
    await browser.waitUntil(async () => (await popoutState()).mask === "none");
    expect(await popoutState()).toEqual({
      scale: String(symbolScaleRange.max / 100),
      stored: true,
      mask: "none",
    });
    await openSettings();
    await settingItem("Ink size").$("input").click();
    await browser.keys(["Home"]);
    await clickSettingToggle("Text color");
    await waitForStored({ symbolScale: 50, textColor: true });
    await closeSettings();
    const changed = await popoutState();
    expect(changed.scale).toBe("0.5");
    expect(changed.stored).toBe(false);
    expect(changed.mask).not.toBe("none");
    await browser.executeObsidian(({ app }) => {
      for (const leaf of app.workspace.getLeavesOfType("markdown")) {
        if (leaf.view.containerEl.doc !== document) leaf.detach();
      }
    });
    // Detaching the last leaf starts native window closure. Finish that
    // cleanup before the next test enumerates and switches to its windows.
    await browser.waitUntil(
      async () => {
        const handles = await browser.getWindowHandles();
        return handles.length === 1 && handles[0] === mainWindow;
      },
      { timeoutMsg: "the detached popout window did not close" },
    );
  });

  it("stores rapid changes in order when the first write is still pending", async function () {
    await openSettings();
    await browser.executeObsidian(({ plugins }) => {
      const plugin = plugins.inkline;
      const original = plugin.saveData.bind(plugin);
      Reflect.set(
        plugin,
        "inklineOriginalSaveData",
        plugin.saveData.bind(plugin),
      );
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      Reflect.set(plugin, "inklineReleaseSettings", release);
      let first = true;
      let finished = 0;
      Reflect.set(plugin, "inklineSettingsWrites", finished);
      plugin.saveData = async (data: unknown) => {
        if (first) {
          first = false;
          await gate;
        }
        await original(data);
        Reflect.set(plugin, "inklineSettingsWrites", ++finished);
      };
    });
    try {
      await clickSettingToggle("Show guides in a new editor");
      await clickSettingToggle("Text color");
      await browser.executeObsidian(({ plugins }) => {
        const release: unknown = Reflect.get(
          plugins.inkline,
          "inklineReleaseSettings",
        );
        if (typeof release !== "function") throw new Error("no write gate");
        Reflect.apply(release, undefined, []);
      });
      await browser.waitUntil(async () =>
        browser.executeObsidian(
          ({ plugins }) =>
            Reflect.get(plugins.inkline, "inklineSettingsWrites") === 2,
        ),
      );
      await waitForStored({ guides: false, textColor: false });
    } finally {
      await browser.executeObsidian(({ plugins }) => {
        const plugin = plugins.inkline;
        const original: unknown = Reflect.get(
          plugin,
          "inklineOriginalSaveData",
        );
        if (typeof original !== "function")
          throw new Error("no saved saveData");
        const release: unknown = Reflect.get(plugin, "inklineReleaseSettings");
        if (typeof release === "function")
          Reflect.apply(release, undefined, []);
        Reflect.set(plugin, "saveData", original);
        Reflect.deleteProperty(plugin, "inklineOriginalSaveData");
        Reflect.deleteProperty(plugin, "inklineReleaseSettings");
        Reflect.deleteProperty(plugin, "inklineSettingsWrites");
      });
    }
    await closeSettings();
  });

  it("reports a failed settings write and allows the next change to persist", async function () {
    await openSettings();
    await browser.executeObsidian(({ plugins }) => {
      const plugin = plugins.inkline;
      Reflect.set(
        plugin,
        "inklineOriginalSaveData",
        plugin.saveData.bind(plugin),
      );
      plugin.saveData = () => Promise.reject(new Error("disk is full"));
    });
    try {
      await clickSettingToggle("Show guides in a new editor");
      await waitForNotice("Inkline settings could not be saved");
    } finally {
      await browser.executeObsidian(({ plugins }) => {
        const plugin = plugins.inkline;
        const original: unknown = Reflect.get(
          plugin,
          "inklineOriginalSaveData",
        );
        if (typeof original !== "function")
          throw new Error("no saved saveData");
        Reflect.set(plugin, "saveData", original);
        Reflect.deleteProperty(plugin, "inklineOriginalSaveData");
      });
    }
    await clickSettingToggle("Text color");
    await waitForStored({ guides: false, textColor: false });
    await closeSettings();
  });

  it("starts with defaults when stored settings are malformed", async function () {
    await obsidianPage.disablePlugin("inkline");
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.adapter.write(
        `${app.vault.configDir}/plugins/inkline/data.json`,
        "{broken",
      );
    });
    await obsidianPage.enablePlugin("inkline");
    await openSettings();
    expect(await settingItem("Insert trigger").$("input").getValue()).toBe(
      ";;",
    );
    expect(await settingItem("Ink folder").$("input").getValue()).toBe("");
    expect(await settingItem("Ink size").$("input").getValue()).toBe("100");
    await closeSettings();
  });

  it("sets Ink size to 400% and shows a note, the lists, and the library at that size", async function () {
    await createSymbol("dot.ink.png", [400]);
    await createSymbol("Glyphs/wide.ink.png", [400, 3000]);
    await browser.executeObsidian(async ({ app }) => {
      const { drafts } = window.inklineTest;
      const store = new drafts.DraftStore(app);
      const kept = store.put({
        id: "size-400",
        target: { kind: "new", note: "Editor.md" },
        name: "drafted",
        strokes: [{ tool: "pen", size: 256, points: [400, 800, 800, 2000] }],
        base: { kind: "none" },
        savedAt: Date.now(),
      });
      if (!kept) throw new Error("draft was not kept");
      await app.vault.create(
        "Large.md",
        "Plain ![[Glyphs/wide.ink.png]] and sized ![[Glyphs/wide.ink.png|24]].\n\nHERE\n",
      );
    });
    const expectedHeight = 1.5 * 16 * (symbolScaleRange.max / 100);
    const readNoteSymbols = async () => {
      await browser.waitUntil(
        async () =>
          browser.execute(() => {
            const images = Array.from(
              document.querySelectorAll<HTMLImageElement>(
                ".markdown-reading-view img.inkline-symbol",
              ),
            );
            return (
              images.length === 2 &&
              images.every((img) => img.complete && img.naturalWidth > 0)
            );
          }),
        { timeoutMsg: "the note's symbols did not load" },
      );
      return browser.execute(() =>
        Array.from(
          document.querySelectorAll<HTMLImageElement>(
            ".markdown-reading-view img.inkline-symbol",
          ),
        ).map((img) => ({
          width: img.getBoundingClientRect().width,
          height: img.getBoundingClientRect().height,
          sized: img.hasAttribute("width") || img.hasAttribute("height"),
        })),
      );
    };
    try {
      // Open the note at the default 100% first to measure the explicit size.
      await browser.executeObsidian(async ({ app }) => {
        const note = app.vault.getFileByPath("Large.md");
        if (note === null) throw new Error("no Large.md");
        await app.workspace
          .getLeaf(false)
          .openFile(note, { state: { mode: "preview" } });
      });
      const before = await readNoteSymbols();
      const autoBefore = before.find((item) => !item.sized);
      const explicitBefore = before.find((item) => item.sized);
      expect(autoBefore?.height).toBeCloseTo(1.5 * 16, 0);
      expect(explicitBefore?.width).toBeCloseTo(24, 0);

      await openSettings();
      const slider = settingItem("Ink size").$("input");
      expect(await slider.getAttribute("min")).toBe(
        String(symbolScaleRange.min),
      );
      expect(await slider.getAttribute("max")).toBe(
        String(symbolScaleRange.max),
      );
      expect(await slider.getAttribute("step")).toBe(
        String(symbolScaleRange.step),
      );
      await slider.click();
      await browser.keys(["End"]);
      expect(await slider.getValue()).toBe(String(symbolScaleRange.max));
      await waitForStored({ symbolScale: symbolScaleRange.max });
      await saveScreenshot("settings-symbol-size-400");
      await closeSettings();
      expect(
        await browser.execute(() =>
          document.documentElement.style.getPropertyValue("--inkline-scale"),
        ),
      ).toBe(String(symbolScaleRange.max / 100));

      // The open note in Reading view: auto-sized grows to 96 px, explicit kept.
      await framesDrawn();
      const inNote = await readNoteSymbols();
      const auto = inNote.find((item) => !item.sized);
      const explicit = inNote.find((item) => item.sized);
      expect(auto?.height).toBeCloseTo(expectedHeight, 0);
      expect(explicit?.width).toBeCloseTo(explicitBefore?.width ?? 0, 0);
      expect(explicit?.height).toBeCloseTo(explicitBefore?.height ?? 0, 0);
      await saveScreenshot("settings-400-note");

      const checkList = async (
        rowsSelector: string,
        holderSelector: string,
        count: number,
        shot: string,
      ) => {
        await browser.waitUntil(
          async () =>
            browser.execute(
              (rows, wanted) => {
                const found = activeDocument.querySelectorAll(rows);
                const pictures = Array.from(
                  activeDocument.querySelectorAll<HTMLImageElement>(
                    `${rows} img`,
                  ),
                );
                return (
                  found.length === wanted &&
                  pictures.length === wanted &&
                  pictures.every((img) => img.complete && img.naturalWidth > 0)
                );
              },
              rowsSelector,
              count,
            ),
          { timeoutMsg: `no ${String(count)} rows in ${rowsSelector}` },
        );
        await framesDrawn();
        const measured = await browser.execute(
          (rows, holder) => {
            const box = activeDocument.querySelector(holder);
            if (box === null) throw new Error(`no ${holder}`);
            const items = Array.from(activeDocument.querySelectorAll(rows)).map(
              (row) => {
                const img = row.querySelector("img");
                const text = row.querySelector(".inkline-suggestion-text");
                if (img === null || text === null) throw new Error("no row");
                return {
                  height: img.getBoundingClientRect().height,
                  naturalHeight: img.naturalHeight,
                  line: text.getBoundingClientRect().left,
                };
              },
            );
            return {
              client: box.clientWidth,
              scroll: box.scrollWidth,
              items,
            };
          },
          rowsSelector,
          holderSelector,
        );
        expect(measured.scroll).toBeLessThanOrEqual(measured.client);
        const lines = measured.items.map((item) => item.line);
        expect(Math.max(...lines) - Math.min(...lines)).toBeLessThan(1);
        for (const item of measured.items) {
          expect(Math.abs(item.height - expectedHeight)).toBeLessThan(0.5);
        }
        await saveScreenshot(shot);
        return measured.items;
      };

      // The ;; insert trigger list (switch Large.md back from Reading view).
      await browser.executeObsidian(async ({ app }) => {
        const note = app.vault.getFileByPath("Large.md");
        if (note === null) throw new Error("no Large.md");
        await app.workspace
          .getLeaf(false)
          .openFile(note, { state: { mode: "source" } });
      });
      await openAtMarker("Large.md", "HERE");
      await browser.keys([";", ";"]);
      await checkList(
        ".suggestion-container .suggestion-item",
        ".suggestion-container .suggestion",
        2,
        "settings-400-trigger-list",
      );
      await browser.keys(["Escape"]);
      await browser.$(".suggestion-container").waitForExist({ reverse: true });

      // Insert existing ink.
      await browser.executeObsidianCommand("inkline:insert-existing-symbol");
      await checkList(
        ".prompt .suggestion-item",
        ".prompt-results",
        2,
        "settings-400-insert-existing",
      );
      await browser.keys(["Escape"]);
      await browser.$(".prompt").waitForExist({ reverse: true });

      // Copy from in the editor.
      await browser.executeObsidianCommand("inkline:insert-symbol");
      await waitForEditor();
      await browser.keys(["c"]);
      await checkList(
        ".prompt .suggestion-item",
        ".prompt-results",
        2,
        "settings-400-copy-from",
      );
      await browser.keys(["Escape"]);
      await browser.$(".prompt").waitForExist({ reverse: true });
      await browser.keys(["Escape"]);
      await browser.$(".inkline-editor").waitForExist({ reverse: true });

      // The list of drafts, keeping the drawing's native 192-pixel height.
      await browser.executeObsidianCommand("inkline:recover-drafts");
      const draftItems = await checkList(
        ".prompt .suggestion-item",
        ".prompt-results",
        1,
        "settings-400-drafts",
      );
      const nativeHeight = await browser.execute(
        () => window.inklineTest.record.imageHeight,
      );
      expect(draftItems[0]?.naturalHeight).toBe(nativeHeight);
      await browser.keys(["Escape"]);
      await browser.$(".prompt").waitForExist({ reverse: true });

      // The library: two-column cards and 96-pixel symbols, no sideways scroll.
      await browser.executeObsidianCommand("inkline:show-library");
      await browser.waitUntil(
        async () =>
          browser.execute((wanted) => {
            const list = document.querySelector(".inkline-library-list");
            const pictures = Array.from(
              document.querySelectorAll<HTMLImageElement>(
                ".inkline-library-symbol img",
              ),
            );
            return (
              list?.classList.contains("inkline-library-two-columns") ===
                true &&
              pictures.length === 2 &&
              pictures.every(
                (img) =>
                  img.complete &&
                  img.naturalWidth > 0 &&
                  Math.abs(img.getBoundingClientRect().height - wanted) < 0.5,
              )
            );
          }, expectedHeight),
        { timeoutMsg: "the library did not show two-column 400% cards" },
      );
      await framesDrawn();
      const library = await browser.execute(() => {
        const list = document.querySelector(".inkline-library-list");
        if (list === null) throw new Error("no library list");
        const cards = Array.from(
          list.querySelectorAll(".inkline-library-symbol"),
        ).map((card) => {
          const img = card.querySelector("img");
          const folder = card.querySelector(".inkline-library-folder-name");
          const uses = card.querySelector(".inkline-library-uses");
          if (img === null || folder === null || uses === null) {
            throw new Error("incomplete card");
          }
          return {
            height: img.getBoundingClientRect().height,
            folderBottom: folder.getBoundingClientRect().bottom,
            usesTop: uses.getBoundingClientRect().top,
          };
        });
        return {
          twoColumns: list.classList.contains("inkline-library-two-columns"),
          client: list.clientWidth,
          scroll: list.scrollWidth,
          cards,
        };
      });
      expect(library.twoColumns).toBe(true);
      expect(library.scroll).toBeLessThanOrEqual(library.client);
      expect(library.cards).toHaveLength(2);
      for (const each of library.cards) {
        expect(Math.abs(each.height - expectedHeight)).toBeLessThan(0.5);
        expect(each.usesTop).toBeGreaterThanOrEqual(each.folderBottom - 0.5);
      }
      await saveScreenshot("settings-400-library");
    } finally {
      await browser.executeObsidian(({ app }) => {
        app.workspace.detachLeavesOfType("inkline-library");
      });
    }
  });
});
