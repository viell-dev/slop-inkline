// Steps for the tests of where a symbol goes in a note, and what becomes of
// the note's text and cursor around it: drawing and saving from a marked
// note, changing the note meanwhile, and reading it back, in end-to-end
// tests.

import { browser } from "@wdio/globals";
import { markEditor, waitForNext } from "./editor.ts";
import { noteText } from "./notes.ts";

/** Presses Next, and waits for the editor of the symbol after `count`. */
export async function next(count: number): Promise<void> {
  await markEditor();
  await browser.keys(["Control", "Shift", "Enter"]);
  await waitForNext(count);
}

/**
 * The text of each open editor of the note at `path`, in the workspace's
 * order, with `|` where its cursor is, or `«` and `»` around its selection.
 */
export async function marked(path: string): Promise<string[]> {
  return browser.executeObsidian(({ app, obsidian }, file) => {
    const shown: string[] = [];
    for (const { view } of app.workspace.getLeavesOfType("markdown")) {
      if (!(view instanceof obsidian.MarkdownView)) continue;
      if (view.file?.path !== file) continue;
      const { editor } = view;
      const text = editor.getValue();
      const from = editor.posToOffset(editor.getCursor("from"));
      const to = editor.posToOffset(editor.getCursor("to"));
      shown.push(
        from === to
          ? `${text.slice(0, from)}|${text.slice(from)}`
          : `${text.slice(0, from)}«${text.slice(from, to)}»${text.slice(to)}`,
      );
    }
    return shown;
  }, path);
}

/** Types `text` with the keyboard, into whatever has the focus. */
export async function type(text: string): Promise<void> {
  for (const key of text) await browser.keys([key]);
}

/** The note's text on disk, once that is `text`. */
export async function waitForFile(path: string, text: string): Promise<void> {
  let read = "";
  try {
    await browser.waitUntil(async () => {
      read = await browser.executeObsidian(async ({ app }, file) => {
        const note = app.vault.getFileByPath(file);
        if (note === null) throw new Error(`no ${file}`);
        return app.vault.read(note);
      }, path);
      return read === text;
    });
  } catch (error) {
    throw new Error(
      `waited for ${JSON.stringify(text)}, but ${path} read ${JSON.stringify(read)}`,
      { cause: error },
    );
  }
}

/**
 * How long to leave after the setup's edit, in milliseconds: the editor joins
 * changes made within half a second into one undo step, which a person drawing
 * a symbol never does, but a fast test run can.
 */
export const undoGroup = 600;

/** Waits for the active note's editor to read `text`. */
export async function waitForNote(text: string): Promise<void> {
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

/** Writes the note at `path` through the vault, as sync would. */
export async function rewrite(
  path: string,
  change: (text: string) => string,
): Promise<void> {
  const before = await browser.executeObsidian(async ({ app }, file) => {
    const note = app.vault.getFileByPath(file);
    if (note === null) throw new Error(`no ${file}`);
    return app.vault.read(note);
  }, path);
  const text = change(before);
  await browser.executeObsidian(
    async ({ app }, file, written) => {
      const note = app.vault.getFileByPath(file);
      if (note === null) throw new Error(`no ${file}`);
      await app.vault.modify(note, written);
    },
    path,
    text,
  );
  await waitForNote(text);
}

/**
 * Has Obsidian update links without asking, or ask. It asks only once its
 * cache knows the embed, which depends on how soon a test gets there, so a
 * test that a question would stop answers none.
 *
 * Obsidian saves its settings to `app.json` a second after a change. Half a
 * second after it hears of a write to that file, its own included, it reads
 * the file back, unless the file is older than the time it noted as its last
 * save finished. A save that finishes more than that half second after the
 * write, as on a loaded machine, is read back, and so is one whose file time,
 * which Obsidian rounds to the millisecond, comes out later than the time it
 * noted. Either takes back a change made since the save began. This waits
 * until the setting holds both in Obsidian and in the file, setting it again
 * if it was taken back, so that a test starts with the setting it asked for
 * (#386).
 */
export async function setLinkUpdates(always: boolean): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.executeObsidian(async ({ app }, value) => {
        const vault: object = app.vault;
        const configurable = (
          candidate: object,
        ): candidate is {
          getConfig(key: string): unknown;
          setConfig(key: string, value: unknown): void;
        } =>
          "getConfig" in candidate &&
          typeof candidate.getConfig === "function" &&
          "setConfig" in candidate &&
          typeof candidate.setConfig === "function";
        if (!configurable(vault)) throw new Error("no vault settings");
        if (vault.getConfig("alwaysUpdateLinks") !== value) {
          vault.setConfig("alwaysUpdateLinks", value);
          return false;
        }
        const file = `${app.vault.configDir}/app.json`;
        const saved: unknown = (await app.vault.adapter.exists(file))
          ? JSON.parse(await app.vault.adapter.read(file))
          : {};
        // Obsidian asks unless the setting is on.
        const stored =
          typeof saved === "object" && saved !== null
            ? Reflect.get(saved, "alwaysUpdateLinks") === true
            : false;
        return stored === value;
      }, always),
    {
      timeoutMsg: `Obsidian kept alwaysUpdateLinks from being ${String(always)}`,
    },
  );
}

/** Opens a second pane on the note at `path`, leaving the focus where it is. */
export async function openBeside(path: string): Promise<void> {
  await browser.executeObsidian(async ({ app }, file) => {
    const note = app.vault.getFileByPath(file);
    if (note === null) throw new Error(`no ${file}`);
    await app.workspace.getLeaf("split").openFile(note, { active: false });
  }, path);
  await browser.waitUntil(async () => (await marked(path)).length === 2);
}

/** Makes the note at `path`, with `text` exactly as given. */
export async function createNote(path: string, text: string): Promise<void> {
  await browser.executeObsidian(
    async ({ app }, file, written) => {
      await app.vault.create(file, written);
    },
    path,
    text,
  );
}

/**
 * Closes every tab of the note at `path`, once what each holds is saved, and
 * returns once the saves its closing makes are done too, so that a write to
 * the file after this is not overwritten by one of them (#504). A tab saves
 * what it holds as it closes, without waiting, and save() returns at once
 * while another runs, so this waits on Obsidian's private `saving` and
 * `saveAgain` of each view, as startOver does.
 */
export async function closeTabs(path: string): Promise<void> {
  await browser.executeObsidian(async ({ app, obsidian }, file) => {
    const leaves = app.workspace
      .getLeavesOfType("markdown")
      .filter(
        (leaf) =>
          leaf.view instanceof obsidian.MarkdownView &&
          leaf.view.file?.path === file,
      );
    const views = leaves.map((leaf) => leaf.view);
    const settled = async (): Promise<void> => {
      const busy = () =>
        views.some(
          (view) =>
            Reflect.get(view, "saving") === true ||
            Reflect.get(view, "saveAgain") === true,
        );
      const until = Date.now() + 15_000;
      while (busy()) {
        if (Date.now() > until) throw new Error(`${file} is still saving`);
        await new Promise((resolve) => window.setTimeout(resolve, 20));
      }
    };
    for (const view of views) {
      if (view instanceof obsidian.MarkdownView) await view.save();
    }
    await settled();
    for (const leaf of leaves) leaf.detach();
    // Closing saves too.
    await settled();
  }, path);
}

/** Opens the search for a symbol, and chooses the one `name` finds. */
export async function chooseExisting(name: string): Promise<void> {
  await searchExisting(name);
  await browser.keys(["Enter"]);
}

/** Opens the search for a symbol, and types `name` in it. */
export async function searchExisting(name: string): Promise<void> {
  await browser.executeObsidianCommand("inkline:insert-existing-symbol");
  await browser.$(".prompt-input").waitForDisplayed();
  await type(name);
  await browser.$(".suggestion-item").waitForExist();
}

/** Switches every tab of the note at `path` to Reading view or back. */
export async function showAs(
  path: string,
  mode: "preview" | "source",
): Promise<void> {
  await browser.executeObsidian(
    async ({ app, obsidian }, file, wanted) => {
      for (const { view } of app.workspace.getLeavesOfType("markdown")) {
        if (!(view instanceof obsidian.MarkdownView)) continue;
        if (view.file?.path !== file) continue;
        await view.setState(
          { ...view.getState(), mode: wanted },
          { history: false },
        );
      }
    },
    path,
    mode,
  );
}

/**
 * Holds every timer with no delay that an Inkline modal sets in its `onClose`,
 * until {@link letClosingTimersGo}, as a busy machine can run such a timer
 * after a person's first keys. The editor's close sets none now, as it once
 * did to put the cursor back (#387, #429): holding them keeps what a person
 * does straight after a close in its place should one come back. Each held
 * timer still fires, and runs its callback once let go. A test that ends with
 * them held has `undoStubs` let them go.
 */
export async function holdClosingTimers(): Promise<void> {
  await browser.execute(() => {
    const original: unknown = Reflect.get(window, "setTimeout");
    if (typeof original !== "function") throw new Error("no setTimeout");
    const later = (...args: unknown[]): number =>
      Reflect.apply(original, window, args) as number;
    let release = (): void => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = 0;
    const holding = (
      handler: unknown,
      delay?: number,
      ...args: unknown[]
    ): number => {
      const closing = (new Error().stack ?? "")
        .split("\n")
        .some(
          (frame) =>
            frame.includes("onClose") && frame.includes("plugin:inkline"),
        );
      if (typeof handler !== "function" || (delay ?? 0) > 0 || !closing) {
        return later(handler, delay, ...args);
      }
      held++;
      return later(() => {
        void released.then(() => {
          Reflect.apply(handler, window, args);
        });
      });
    };
    const letGo = (): number => {
      Reflect.set(window, "setTimeout", original);
      Reflect.deleteProperty(window, "inklineLetClosingTimersGo");
      Reflect.deleteProperty(window, "inklineAtEnd-closing-timers");
      release();
      return held;
    };
    Reflect.set(window, "inklineLetClosingTimersGo", letGo);
    Reflect.set(window, "inklineAtEnd-closing-timers", letGo);
    Reflect.set(window, "setTimeout", holding);
  });
}

/**
 * Lets the timers that {@link holdClosingTimers} holds run, once each has
 * fired, and says how many it held.
 */
export async function letClosingTimersGo(): Promise<number> {
  return browser.execute(async () => {
    const letGo: unknown = Reflect.get(window, "inklineLetClosingTimersGo");
    if (typeof letGo !== "function") throw new Error("no timers held");
    const held = Reflect.apply(letGo, window, []) as number;
    // Each runs its callback as its timer fires, which a task gives time to.
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    return held;
  });
}

/**
 * Waits for the editors of the note at `path` to read as `shown` does, with
 * the cursor marked as {@link marked} marks it. An editor puts the cursor back
 * after the last symbol as it closes, before a test's next command, but what
 * reaches a note in its own time, such as a change on disk, can come after.
 */
export async function waitForMarked(
  path: string,
  shown: readonly string[],
): Promise<void> {
  let read: string[] = [];
  try {
    await browser.waitUntil(async () => {
      read = await marked(path);
      return JSON.stringify(read) === JSON.stringify(shown);
    });
  } catch (error) {
    throw new Error(
      `waited for ${JSON.stringify(shown)}, but ${path} read ${JSON.stringify(read)}`,
      { cause: error },
    );
  }
}

/**
 * Waits for the focus to be in a note's editor. An editor gives it back as it
 * closes, before a test's next command, when nothing else took it, as after a
 * change on disk took a table cell's editor away: a key with the focus nowhere
 * goes nowhere.
 */
export async function waitForNoteFocus(): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        () =>
          (document.activeElement?.closest(
            ".markdown-source-view .cm-content",
          ) ?? null) !== null,
      ),
    { timeoutMsg: "the focus did not come back to the note" },
  );
}
