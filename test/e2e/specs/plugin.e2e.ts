import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";
import { stalledAfter } from "../../../src/notes/file-writes.ts";
import { loadModules } from "../support/browser.ts";
import {
  createSymbol,
  editorOpen,
  hold,
  holdIndex,
  letGo,
  noteText,
  openAtMarker,
  startOver,
  symbolFiles,
  waitForHeld,
  waitForIndexWait,
  waitForNotice,
} from "../support/editor.ts";
import { showLibrary } from "../support/library.ts";
import { choose, menuItems } from "../support/menus.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import {
  setStalledAfter,
  shortStall,
  waitForStallSaid,
} from "../support/stalls.ts";

async function isLoaded(): Promise<boolean> {
  return browser.executeObsidian(({ plugins }) => "inkline" in plugins);
}

/** The ids of Inkline's commands that Obsidian has. */
async function inklineCommands(): Promise<string[]> {
  return browser.executeObsidian(({ app }) => {
    const commands = Reflect.get(app, "commands") as {
      commands: Record<string, unknown>;
    };
    return Object.keys(commands.commands)
      .filter((id) => id.startsWith("inkline:"))
      .sort();
  });
}

/** How many images in the main window Inkline has tagged as symbols. */
async function tagged(): Promise<number> {
  return browser.execute(
    () => document.querySelectorAll("img.inkline-symbol").length,
  );
}

/** The symbol scale Inkline gives the main window, empty without Inkline. */
async function windowScale(): Promise<string> {
  return browser.execute(() =>
    document.documentElement.style.getPropertyValue("--inkline-scale"),
  );
}

/** Opens `path` in the active tab, in Live Preview or Reading view. */
async function open(path: string, mode: "live" | "preview"): Promise<void> {
  await browser.executeObsidian(
    async ({ app }, file, viewMode) => {
      const found = app.vault.getFileByPath(file);
      if (found === null) throw new Error(`no ${file}`);
      await app.workspace
        .getLeaf(false)
        .openFile(found, { state: { mode: viewMode, source: false } });
    },
    path,
    mode === "live" ? "source" : "preview",
  );
}

/** Waits for the active note to read `text`, failing with what it read. */
async function waitForText(text: string): Promise<void> {
  let read = "";
  try {
    await browser.waitUntil(async () => {
      read = await noteText();
      return read === text;
    });
  } catch (error) {
    throw new Error(
      `waited for ${JSON.stringify(text)}, but the note read ${JSON.stringify(read)}`,
      { cause: error },
    );
  }
}

/** The library's Details, where a new name is typed. */
const renameForm = () => browser.$(".inkline-library-edit-form");

/** Opens the library, and types `typed` as its only symbol's new name. */
async function beginRename(typed: string): Promise<void> {
  await showLibrary();
  await browser.$(".inkline-library-edit").waitForExist();
  await browser.$(".inkline-library-edit").click();
  await renameForm().$("input").waitForDisplayed();
  // Save waits for the fields to read the file's readings and translations.
  await renameForm().$("button=Save").waitForEnabled();
  await renameForm().$("input").setValue(typed);
}

/**
 * Has Obsidian update links without asking, or ask; returns whether it updated
 * them without asking before.
 */
async function linkUpdates(always: boolean): Promise<boolean> {
  return browser.executeObsidian(({ app }, value) => {
    const getConfig: unknown = Reflect.get(app.vault, "getConfig");
    const setConfig: unknown = Reflect.get(app.vault, "setConfig");
    if (typeof getConfig !== "function" || typeof setConfig !== "function") {
      throw new Error("no vault settings");
    }
    const before: unknown = Reflect.apply(getConfig, app.vault, [
      "alwaysUpdateLinks",
    ]);
    Reflect.apply(setConfig, app.vault, ["alwaysUpdateLinks", value]);
    return before === true;
  }, always);
}

/** A vault call held back until a test lets it go. */
interface Held {
  /** Waits for the call to have started. */
  readonly reached: () => Promise<void>;
  /** Lets it go on, and leaves later calls alone. */
  readonly release: () => Promise<void>;
}

/**
 * Holds back the next `app.vault[method]` of the file at `path`, so that a
 * test can act while it waits.
 */
async function holdVault(
  method: "read" | "readBinary",
  path: string,
): Promise<Held> {
  await browser.executeObsidian(
    ({ app }, name, wanted) => {
      const original: unknown = Reflect.get(app.vault, name);
      if (typeof original !== "function") throw new Error(`no ${name}`);
      const held = { reached: false, release: (): void => undefined };
      const gate = new Promise<void>((resolve) => {
        held.release = resolve;
      });
      Reflect.set(window, "inklineHeld", held);
      Reflect.set(
        app.vault,
        name,
        async (...args: unknown[]): Promise<unknown> => {
          const [file] = args;
          if (
            !held.reached &&
            typeof file === "object" &&
            file !== null &&
            Reflect.get(file, "path") === wanted
          ) {
            held.reached = true;
            await gate;
          }
          const result: unknown = await Reflect.apply(
            original,
            app.vault,
            args,
          );
          return result;
        },
      );
    },
    method,
    path,
  );
  return {
    reached: async () => {
      await browser.waitUntil(async () =>
        browser.execute(
          () =>
            (Reflect.get(window, "inklineHeld") as { reached: boolean })
              .reached,
        ),
      );
    },
    release: async () => {
      await browser.executeObsidian(({ app }, name) => {
        Reflect.deleteProperty(app.vault, name);
        (Reflect.get(window, "inklineHeld") as { release(): void }).release();
      }, method);
    },
  };
}

describe("The plugin", function () {
  it("is loaded when the vault opens", async function () {
    expect(await isLoaded()).toBe(true);
    await obsidianPage.openFile("Welcome.md");
    await saveScreenshot("loaded");
  });

  it("unloads and loads again", async function () {
    await obsidianPage.disablePlugin("inkline");
    expect(await isLoaded()).toBe(false);
    await obsidianPage.enablePlugin("inkline");
    expect(await isLoaded()).toBe(true);
  });

  it("starts each load with five seconds before a save or a rename is said to wait", async function () {
    const wait = () =>
      browser.executeObsidian(({ plugins }) => plugins.inkline.stalledAfter);
    expect(await wait()).toBe(stalledAfter);
    // What a test sets lasts only as long as that load.
    await setStalledAfter(shortStall);
    expect(await wait()).toBe(shortStall);
    await obsidianPage.disablePlugin("inkline");
    await obsidianPage.enablePlugin("inkline");
    expect(await wait()).toBe(stalledAfter);
  });
});

// Obsidian leaves a plugin's dialogs and menus open as it unloads it, and its
// callbacks and awaits can still come: none of them may act for Inkline then.
describe("What Inkline started, once it unloads", function () {
  before(async function () {
    await loadModules();
  });

  beforeEach(async function () {
    if (!(await isLoaded())) await obsidianPage.enablePlugin("inkline");
    await startOver();
    await createSymbol("tower.ink.png");
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.create("Unload.md", "First ONE, then TWO.\n");
    });
  });

  after(async function () {
    if (!(await isLoaded())) await obsidianPage.enablePlugin("inkline");
    await startOver();
  });

  it("closes Insert existing ink as it unloads, and a new one inserts once it is back", async function () {
    await openAtMarker("Unload.md", "ONE");
    await browser.executeObsidianCommand("inkline:insert-existing-symbol");
    await browser.$(".prompt-input").waitForDisplayed();
    await obsidianPage.disablePlugin("inkline");
    await browser.$(".prompt").waitForExist({ reverse: true });
    expect(await noteText()).toBe("First , then TWO.\n");
    await obsidianPage.enablePlugin("inkline");
    await openAtMarker("Unload.md", "TWO");
    await browser.executeObsidianCommand("inkline:insert-existing-symbol");
    await browser.$(".prompt-input").waitForDisplayed();
    await browser.keys(["Enter"]);
    await waitForText("First , then ![[tower.ink.png]].\n");
  });

  it("inserts nothing from a choice that reaches the dialog after it unloads", async function () {
    await openAtMarker("Unload.md", "ONE");
    // Keeps the next dialog to open, which is Inkline's.
    await browser.executeObsidian(({ obsidian }) => {
      const prototype = obsidian.SuggestModal.prototype;
      const open: unknown = Reflect.get(prototype, "open");
      if (typeof open !== "function") throw new Error("a dialog has no open");
      Reflect.set(window, "inklineOpen", {
        open,
        own: Object.hasOwn(prototype, "open"),
      });
      Reflect.set(prototype, "open", function (this: unknown): void {
        Reflect.set(window, "inklineDialog", this);
        Reflect.apply(open, this, []);
      });
    });
    try {
      await browser.executeObsidianCommand("inkline:insert-existing-symbol");
      await browser.$(".prompt-input").waitForDisplayed();
      // The dialog's first suggestion, as a choice made just before the
      // unload would carry it.
      await browser.execute(() => {
        const dialog = Reflect.get(window, "inklineDialog") as {
          getSuggestions(query: string): unknown[];
        };
        Reflect.set(window, "inklineChoice", dialog.getSuggestions("")[0]);
      });
      await obsidianPage.disablePlugin("inkline");
      await browser.execute(() => {
        const dialog = Reflect.get(window, "inklineDialog") as {
          onChooseSuggestion(item: unknown, event: KeyboardEvent): void;
        };
        dialog.onChooseSuggestion(
          Reflect.get(window, "inklineChoice"),
          new KeyboardEvent("keydown", { key: "Enter" }),
        );
      });
      await browser.pause(300);
      expect(await noteText()).toBe("First , then TWO.\n");
    } finally {
      await browser.executeObsidian(({ obsidian }) => {
        const prototype = obsidian.SuggestModal.prototype;
        const { open, own } = Reflect.get(window, "inklineOpen") as {
          open: unknown;
          own: boolean;
        };
        if (own) Reflect.set(prototype, "open", open);
        else Reflect.deleteProperty(prototype, "open");
      });
    }
  });

  it("opens nothing from a symbol's menu chosen after it unloads", async function () {
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.create("Menu.md", "A ![[tower.ink.png]] here.\n");
    });
    await open("Menu.md", "preview");
    const image = browser.$(".markdown-reading-view img.inkline-symbol");
    await image.waitForExist();
    await browser.waitUntil(async () =>
      image.getProperty("complete").then((complete) => complete === true),
    );
    await browser.pause(500);
    await image.click({ button: "right" });
    await browser.waitUntil(async () =>
      (await menuItems()).includes("Edit ink"),
    );
    // Counts reads of the symbol, the first thing opening it does.
    await browser.executeObsidian(({ app }) => {
      const read = app.vault.readBinary.bind(app.vault);
      Reflect.set(window, "inklineReads", 0);
      app.vault.readBinary = (file) => {
        if (file.path === "tower.ink.png") {
          Reflect.set(
            window,
            "inklineReads",
            Number(Reflect.get(window, "inklineReads")) + 1,
          );
        }
        return read(file);
      };
    });
    try {
      await obsidianPage.disablePlugin("inkline");
      // Obsidian leaves the menu open, with the item still in it.
      expect(await menuItems()).toContain("Edit ink");
      await choose("Edit ink");
      await browser.pause(500);
      expect(
        await browser.execute((): unknown =>
          Reflect.get(window, "inklineReads"),
        ),
      ).toBe(0);
      expect(await editorOpen()).toBe(false);
    } finally {
      await browser.executeObsidian(({ app }) => {
        Reflect.deleteProperty(app.vault, "readBinary");
      });
    }
  });

  // It checks what the rename says and that the symbol keeps its name, too.
  it("saves no note for a library rename once it unloads", async function () {
    await open("Unload.md", "live");
    // Text that the note's file lacks, which a rename saves first. The note's
    // own save, two seconds after an edit, is kept back, so that only a save
    // through its view, which is what a rename asks for, can write it.
    await browser.executeObsidian(({ app, obsidian }) => {
      const view = app.workspace.getActiveViewOfType(obsidian.MarkdownView);
      if (view === null) throw new Error("no Markdown view");
      const save: unknown = Reflect.get(view, "save");
      if (typeof save !== "function") throw new Error("a note has no save");
      // What the view had of its own, to put back.
      const own = Object.fromEntries(
        ["requestSave", "save"]
          .filter((name) => Object.hasOwn(view, name))
          .map((name): [string, unknown] => [name, Reflect.get(view, name)]),
      );
      Reflect.set(window, "inklineNote", { view, own });
      Reflect.set(window, "inklineNoteSaves", 0);
      Reflect.set(view, "requestSave", () => undefined);
      Reflect.set(view, "save", async (...args: unknown[]): Promise<void> => {
        Reflect.set(
          window,
          "inklineNoteSaves",
          Number(Reflect.get(window, "inklineNoteSaves")) + 1,
        );
        await Reflect.apply(save, view, args);
      });
      view.editor.replaceRange("Typed. ", { line: 0, ch: 0 });
    });
    try {
      await beginRename("renamed");
      const held = await holdVault("read", "Unload.md");
      try {
        await renameForm().$("button=Save").click();
        await held.reached();
        await obsidianPage.disablePlugin("inkline");
      } finally {
        await held.release();
      }
      await waitForNotice(
        "tower could not be renamed to renamed: Inkline was disabled",
      );
      await browser.pause(300);
      expect(
        await browser.execute((): unknown =>
          Reflect.get(window, "inklineNoteSaves"),
        ),
      ).toBe(0);
      expect(
        await browser.executeObsidian(async ({ app }) => {
          const file = app.vault.getFileByPath("Unload.md");
          if (file === null) throw new Error("no Unload.md");
          return app.vault.read(file);
        }),
      ).toBe("First ONE, then TWO.\n");
      expect(await symbolFiles()).toEqual(["tower.ink.png"]);
    } finally {
      await browser.execute(() => {
        const { view, own } = Reflect.get(window, "inklineNote") as {
          view: object;
          own: Record<string, unknown>;
        };
        for (const name of ["requestSave", "save"]) {
          if (name in own) Reflect.set(view, name, own[name]);
          else Reflect.deleteProperty(view, name);
        }
      });
    }
  });

  describe("a library rename waiting for Obsidian as it unloads", function () {
    afterEach(async function () {
      // A rename left waiting would hold up the vault's reset.
      await letGo();
    });

    it("stops at once while Obsidian indexes the vault, and says so", async function () {
      await beginRename("renamed");
      // Obsidian's renameFile waits for its index before it moves a file, and
      // a rename by Inkline waits for it too before it calls that.
      await holdIndex();
      await renameForm().$("button=Save").click();
      await waitForIndexWait();
      await obsidianPage.disablePlugin("inkline");
      // Said while Obsidian still waits for its index.
      await waitForNotice(
        "tower could not be renamed to renamed: Inkline was disabled",
      );
      await letGo();
      // The index catches up, and nothing follows it.
      await browser.waitUntil(async () =>
        browser.executeObsidian(
          ({ app }) => app.metadataCache.getCache("Synced.md") !== null,
        ),
      );
      await browser.pause(500);
      expect(await symbolFiles()).toEqual(["tower.ink.png"]);
    });

    it("stops at once behind another rename, and says so", async function () {
      const asked = await linkUpdates(true);
      try {
        await browser.executeObsidian(async ({ app }) => {
          await app.vault.create("Other.md", "Other.\n");
          await app.vault.create("Links.md", "See [[Other]].\n");
        });
        await browser.waitUntil(async () =>
          browser.executeObsidian(
            ({ app }) =>
              (app.metadataCache.resolvedLinks["Links.md"]?.["Other.md"] ?? 0) >
              0,
          ),
        );
        // Another rename, held where it updates the link to its file, which
        // Obsidian's renames after it wait for.
        await hold("link");
        await browser.executeObsidian(({ app }) => {
          const file = app.vault.getFileByPath("Other.md");
          if (file === null) throw new Error("no Other.md");
          void app.fileManager.renameFile(file, "Moved.md");
        });
        await waitForHeld();
        await setStalledAfter(shortStall);
        await beginRename("renamed");
        const asked = Date.now();
        await renameForm().$("button=Save").click();
        // Said once the rename has waited for long enough, here behind the
        // other one.
        await waitForStallSaid(
          () => renameForm().$(".inkline-save-wait"),
          asked,
        );
        await obsidianPage.disablePlugin("inkline");
        // Said while the other rename still waits.
        await waitForNotice(
          "tower could not be renamed to renamed: Inkline was disabled",
        );
        await letGo();
        // The other rename ends, and nothing follows it.
        await browser.waitUntil(async () =>
          browser.executeObsidian(async ({ app }) => {
            const links = app.vault.getFileByPath("Links.md");
            return (
              links !== null &&
              (await app.vault.read(links)) === "See [[Moved]].\n"
            );
          }),
        );
        await browser.pause(500);
        expect(await symbolFiles()).toEqual(["tower.ink.png"]);
      } finally {
        await linkUpdates(asked);
      }
    });
  });

  // A library save of readings still waiting as Inkline unloads is
  // library-quick-edit.e2e.ts's "says in a notice what was not done once
  // Inkline is turned off during the write": the same hold of the save's read
  // of the symbol, the same notice, which names the rename asked for too, and
  // the readings left as they were.

  it("ignores a layout callback that comes after it unloads, and tags symbols when it loads", async function () {
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.create("Layout.md", "A ![[tower.ink.png]] here.\n");
    });
    await open("Layout.md", "live");
    await browser.$("img.inkline-symbol").waitForExist();
    await obsidianPage.disablePlugin("inkline");
    // A load whose callback waits, as it would for a layout not ready yet.
    await browser.executeObsidian(({ app }) => {
      app.workspace.onLayoutReady = (callback) => {
        Reflect.set(window, "inklineLayoutCallback", callback);
      };
    });
    try {
      await obsidianPage.enablePlugin("inkline");
    } finally {
      await browser.executeObsidian(({ app }) => {
        Reflect.deleteProperty(app.workspace, "onLayoutReady");
      });
    }
    await browser.executeObsidian(({ plugins }) => {
      Reflect.set(window, "inklineLoaded", plugins.inkline);
    });
    await obsidianPage.disablePlugin("inkline");
    try {
      expect(await tagged()).toBe(0);
      await browser.execute(() => {
        (Reflect.get(window, "inklineLayoutCallback") as () => void)();
      });
      expect(await tagged()).toBe(0);
      expect(await windowScale()).toBe("");
      // No observer tags a symbol added now.
      await browser.executeObsidian(async ({ app }) => {
        const file = app.vault.getFileByPath("Layout.md");
        if (file === null) throw new Error("no Layout.md");
        await app.vault.modify(
          file,
          "A ![[tower.ink.png]] here, ![[tower.ink.png]] there.\n",
        );
      });
      await browser.waitUntil(
        async () => (await browser.$$(".markdown-source-view img").length) >= 2,
      );
      // Settled where the note puts them, for the right-click below too.
      await browser.pause(500);
      expect(await tagged()).toBe(0);
      // Nor does a listener give its menu Edit ink.
      // The first symbol's image, not one of the editor's empty images
      // beside each embed.
      const image = browser.$(
        ".markdown-source-view img:not(.cm-widgetBuffer)",
        { strict: false },
      );
      await browser.waitUntil(async () =>
        image.getProperty("complete").then((complete) => complete === true),
      );
      await image.click({ button: "right" });
      await browser.waitUntil(async () => (await menuItems()).length > 0);
      expect(await menuItems()).not.toContain("Edit ink");
      await browser.keys(["Escape"]);
    } finally {
      // Undoes whatever the callback started, should it have.
      await browser.execute(() => {
        (
          Reflect.get(window, "inklineLoaded") as { onunload(): void }
        ).onunload();
      });
    }
    await obsidianPage.enablePlugin("inkline");
    await browser
      .$(".markdown-source-view img.inkline-symbol", { strict: false })
      .waitForExist();
    expect(await windowScale()).toBe("1");
  });

  // Last, as a failure here could leave behind what it registered.
  it("registers nothing when it unloads while its settings are read, and loads in full again", async function () {
    await open("Unload.md", "preview");
    await browser.executeObsidian(async ({ app }) => {
      const file = app.vault.getFileByPath("Unload.md");
      if (file === null) throw new Error("no Unload.md");
      await app.vault.modify(file, "A ![[tower.ink.png]] here.\n");
    });
    await browser.$("img.inkline-symbol").waitForExist();
    await obsidianPage.disablePlugin("inkline");
    await browser.executeObsidian(({ app, obsidian }) => {
      const prototype = obsidian.Plugin.prototype;
      const loadData: unknown = Reflect.get(prototype, "loadData");
      if (typeof loadData !== "function") throw new Error("no loadData");
      const held = {
        reached: false,
        release: (): void => undefined,
        loadData,
      };
      const gate = new Promise<void>((resolve) => {
        held.release = resolve;
      });
      Reflect.set(window, "inklineHeldLoad", held);
      Reflect.set(
        prototype,
        "loadData",
        async function (this: { manifest: { id: string } }): Promise<unknown> {
          if (this.manifest.id === "inkline" && !held.reached) {
            held.reached = true;
            await gate;
          }
          return Reflect.apply(loadData, this, []);
        },
      );
      const plugins = Reflect.get(app, "plugins") as {
        enablePluginAndSave(id: string): Promise<unknown>;
      };
      Reflect.set(
        window,
        "inklineEnabling",
        plugins.enablePluginAndSave("inkline"),
      );
    });
    try {
      await browser.waitUntil(async () =>
        browser.execute(
          () =>
            (Reflect.get(window, "inklineHeldLoad") as { reached: boolean })
              .reached,
        ),
      );
      // The instance loading, which Obsidian lists before it has loaded.
      await browser.executeObsidian(({ app }) => {
        const plugins = Reflect.get(app, "plugins") as {
          plugins: Record<string, unknown>;
        };
        Reflect.set(window, "inklineLoading", plugins.plugins.inkline);
      });
      await obsidianPage.disablePlugin("inkline");
    } finally {
      await browser.executeObsidian(async ({ obsidian }) => {
        const held = Reflect.get(window, "inklineHeldLoad") as {
          release(): void;
          loadData: unknown;
        };
        Reflect.set(obsidian.Plugin.prototype, "loadData", held.loadData);
        held.release();
        await Reflect.get(window, "inklineEnabling");
      });
    }
    try {
      expect(await isLoaded()).toBe(false);
      expect(await inklineCommands()).toEqual([]);
      expect(await windowScale()).toBe("");
      expect(await tagged()).toBe(0);
    } finally {
      // Undoes what that load registered, should it have: Obsidian unloads a
      // plugin only once, and this one counts as unloaded.
      await browser.execute(() => {
        const loading = Reflect.get(window, "inklineLoading") as {
          unload(): void;
        };
        Reflect.set(loading, "_loaded", true);
        loading.unload();
      });
    }
    await obsidianPage.enablePlugin("inkline");
    expect(await inklineCommands()).toEqual([
      "inkline:create-symbol",
      "inkline:create-symbol-in-modal",
      "inkline:create-symbol-in-tab",
      "inkline:edit-symbol-at-cursor",
      "inkline:edit-symbol-at-cursor-in-modal",
      "inkline:edit-symbol-at-cursor-in-tab",
      "inkline:insert-existing-symbol",
      "inkline:insert-symbol",
      "inkline:recover-drafts",
      "inkline:show-library",
    ]);
    await browser.$("img.inkline-symbol").waitForExist();
  });
});
