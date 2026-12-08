// A note with a table, and a symbol inserted into one of its cells in Live
// Preview, in end-to-end tests.

import { browser } from "@wdio/globals";
import { createNote } from "./insertion.ts";

export const table =
  "| A | B |\n| --- | --- |\n| same | same |\n| same | same |\n";

/**
 * Opens the note `table` holds in Live Preview, clicks the first cell of its
 * last row, and takes the cursor to the end of that cell with a real key.
 */
export async function intoCell(path: string): Promise<void> {
  await createNote(path, table);
  await browser.executeObsidian(async ({ app }, file) => {
    const note = app.vault.getFileByPath(file);
    if (note === null) throw new Error(`no ${file}`);
    await app.workspace.getLeaf(false).openFile(note);
  }, path);
  await toLastCell();
}

/**
 * Makes the first tab of `Table.md` the active one again, as after another
 * pane on it opened, and goes into the first cell of its last row as
 * {@link intoCell} does.
 */
export async function backIntoCell(): Promise<void> {
  await browser.executeObsidian(({ app, obsidian }) => {
    const leaf = app.workspace
      .getLeavesOfType("markdown")
      .find(
        ({ view }) =>
          view instanceof obsidian.MarkdownView &&
          view.file?.path === "Table.md",
      );
    if (leaf === undefined) throw new Error("Table.md is not open");
    app.workspace.setActiveLeaf(leaf, { focus: true });
  });
  await toLastCell();
}

/**
 * Clicks the first cell of the last row of the table in the active note, and
 * takes the cursor to the end of that cell with a real key.
 */
async function toLastCell(): Promise<void> {
  const cell = browser.$(
    ".workspace-leaf.mod-active .cm-table-widget tbody tr:last-child td:first-child",
  );
  await cell.waitForExist();
  await cell.click();
  await browser
    .$(".workspace-leaf.mod-active .table-cell-wrapper .cm-content")
    .waitForExist();
  await browser.keys(["End"]);
}

/**
 * Waits for the last row of the table in `Table.md` to read `row`, whatever
 * its padding, in every editor of the note and in its file: an edit that one
 * pane holds reaches the others and the file as Obsidian saves and passes it
 * on, a moment later.
 */
export async function waitForRowEverywhere(row: string): Promise<void> {
  let read: string[] = [];
  try {
    await browser.waitUntil(async () => {
      read = await browser.executeObsidian(async ({ app, obsidian }) => {
        const last = (text: string): string =>
          (text.trimEnd().split("\n").at(-1) ?? "").replace(/ +/g, " ");
        const rows = app.workspace
          .getLeavesOfType("markdown")
          .flatMap(({ view }) =>
            view instanceof obsidian.MarkdownView &&
            view.file?.path === "Table.md"
              ? [last(view.editor.getValue())]
              : [],
          );
        const file = app.vault.getFileByPath("Table.md");
        if (file === null) throw new Error("no Table.md");
        return [...rows, last(await app.vault.read(file))];
      });
      return read.length > 1 && read.every((shown) => shown === row);
    });
  } catch (error) {
    throw new Error(
      `waited for ${JSON.stringify(row)} in every editor and the file, which read ${JSON.stringify(read)}`,
      { cause: error },
    );
  }
}

/**
 * Waits for every editor of `Table.md` and its file to read `text`, whatever
 * the padding of the table's cells and of the line under its header, as a
 * cell pads them again once it takes a change.
 */
export async function waitForNoteEverywhere(text: string): Promise<void> {
  const unpadded = (shown: string): string =>
    shown.replace(/ +/g, " ").replace(/-+/g, "-");
  const wanted = unpadded(text);
  let read: string[] = [];
  try {
    await browser.waitUntil(async () => {
      read = await browser.executeObsidian(async ({ app, obsidian }) => {
        const texts = app.workspace
          .getLeavesOfType("markdown")
          .flatMap(({ view }) =>
            view instanceof obsidian.MarkdownView &&
            view.file?.path === "Table.md"
              ? [view.editor.getValue()]
              : [],
          );
        const file = app.vault.getFileByPath("Table.md");
        if (file === null) throw new Error("no Table.md");
        return [...texts, await app.vault.read(file)];
      });
      return (
        read.length > 1 && read.every((shown) => unpadded(shown) === wanted)
      );
    });
  } catch (error) {
    throw new Error(
      `waited for ${JSON.stringify(wanted)} in every editor and the file, which read ${JSON.stringify(read.map(unpadded))}`,
      { cause: error },
    );
  }
}

/**
 * Starts recording what becomes of a click on a library card while
 * `Table.md` is open, for a failure to explain (#616): each press and click
 * in the library, with what it landed on, whether a cell of the note was
 * being edited, and which note Inkline would insert into; each notice; and
 * each change to the note's text, with its last row before and after and the
 * functions it came through, which tell Inkline's insertion from Obsidian's
 * own rewrites of the table. {@link libraryInsertionRecord} reads it back,
 * and the next test's clean-up stops it.
 */
export async function watchLibraryInsertion(): Promise<void> {
  await browser.executeObsidian(({ app, obsidian }) => {
    const view = app.workspace
      .getLeavesOfType("markdown")
      .map((leaf) => leaf.view)
      .find(
        (shown): shown is InstanceType<typeof obsidian.MarkdownView> =>
          shown instanceof obsidian.MarkdownView &&
          shown.file?.path === "Table.md",
      );
    if (view === undefined) throw new Error("Table.md is not open");
    const cm: unknown = Reflect.get(view.editor, "cm");
    const dispatch: unknown =
      typeof cm === "object" && cm !== null
        ? Reflect.get(cm, "dispatch")
        : undefined;
    if (
      typeof cm !== "object" ||
      cm === null ||
      typeof dispatch !== "function"
    ) {
      throw new Error("no CodeMirror view for Table.md");
    }
    const start = performance.now();
    const record: string[] = [];
    const note = (line: string): void => {
      record.push(`${(performance.now() - start).toFixed(0)} ms: ${line}`);
    };
    Reflect.set(window, "inklineLibraryInsertion", record);
    const lastRow = (): string =>
      view.editor.getValue().trimEnd().split("\n").at(-1) ?? "";
    // The functions a change came through, by name, nearest first.
    const caller = (): string => {
      const limit = Error.stackTraceLimit;
      Error.stackTraceLimit = 20;
      const stack = new Error().stack ?? "";
      Error.stackTraceLimit = limit;
      return stack
        .split("\n")
        .slice(3, 12)
        .map((frame) =>
          frame
            .trim()
            .replace(/^at /, "")
            .replace(/ \(.*$/, ""),
        )
        .join(" < ");
    };
    Reflect.set(cm, "dispatch", (...specs: unknown[]): void => {
      const before = lastRow();
      const length = view.editor.getValue().length;
      Reflect.apply(dispatch, cm, specs);
      if (view.editor.getValue().length === length && lastRow() === before) {
        return;
      }
      note(
        `the note changed from ${String(length)} to ${String(view.editor.getValue().length)} characters, its last row from ${JSON.stringify(before)} to ${JSON.stringify(lastRow())}, through ${caller()}`,
      );
    });
    const described = (target: EventTarget | null): string => {
      if (!(target instanceof Element)) return "nothing";
      const card = target.closest(".inkline-library-symbol");
      const button = target.closest(".inkline-library-insert");
      const where =
        card === null
          ? "outside every card"
          : `in ${card.getAttribute("data-inkline-path") ?? "a"} card${button === null ? ", outside its insert button" : "'s insert button"}`;
      return `${target.tagName.toLowerCase()}.${Array.from(target.classList).join(".")} ${where}${target.isConnected ? "" : ", no longer in the page"}`;
    };
    const pointed = (event: MouseEvent): void => {
      if (!(event.target instanceof Element)) return;
      if (event.target.closest(".inkline-library") === null) return;
      const editing =
        view.contentEl.querySelector(".table-cell-wrapper .cm-content") !==
        null;
      const recent = app.workspace.getMostRecentLeaf()?.view === view;
      note(
        `${event.type} at ${String(event.clientX)},${String(event.clientY)} on ${described(event.target)}; a cell ${editing ? "was" : "was not"} being edited; Table.md ${recent ? "was" : "was not"} the most recent note`,
      );
    };
    for (const type of ["pointerdown", "click"] as const) {
      window.addEventListener(type, pointed, { capture: true });
    }
    const notices = new MutationObserver((changes) => {
      for (const change of changes) {
        for (const added of Array.from(change.addedNodes)) {
          if (added instanceof Element && added.matches(".notice")) {
            note(`notice: ${added.textContent}`);
          }
        }
      }
    });
    notices.observe(document.body, { childList: true, subtree: true });
    Reflect.set(window, "inklineAtEnd-library-insertion", () => {
      Reflect.set(cm, "dispatch", dispatch);
      for (const type of ["pointerdown", "click"] as const) {
        window.removeEventListener(type, pointed, { capture: true });
      }
      notices.disconnect();
      Reflect.deleteProperty(window, "inklineLibraryInsertion");
    });
  });
}

/** What {@link watchLibraryInsertion} has recorded, a line for each event. */
export async function libraryInsertionRecord(): Promise<string> {
  const record = await browser.execute(() => {
    const lines: unknown = Reflect.get(window, "inklineLibraryInsertion");
    return Array.isArray(lines) ? lines.map(String) : [];
  });
  return record.length === 0
    ? "nothing was recorded"
    : `recorded:\n${record.join("\n")}`;
}

/**
 * Waits for the last row of the table in `Table.md` to read `row`, whatever
 * its padding, with `|` not marking anything here. A failure's message ends
 * with what `explain` says, as what {@link libraryInsertionRecord} recorded.
 */
export async function waitForLastRow(
  row: string,
  explain?: () => Promise<string>,
): Promise<void> {
  let read = "";
  try {
    await browser.waitUntil(async () => {
      read = await browser.executeObsidian(({ app, obsidian }) => {
        const leaf = app.workspace
          .getLeavesOfType("markdown")
          .find(
            ({ view }) =>
              view instanceof obsidian.MarkdownView &&
              view.file?.path === "Table.md",
          );
        if (!(leaf?.view instanceof obsidian.MarkdownView)) return "no note";
        const lines = leaf.view.editor.getValue().trimEnd().split("\n");
        return (lines.at(-1) ?? "").replace(/ +/g, " ");
      });
      return read === row;
    });
  } catch (error) {
    const explained =
      explain === undefined
        ? ""
        : `; ${await explain().catch((failure: unknown) => `nothing to explain it: ${String(failure)}`)}`;
    throw new Error(
      `waited for ${JSON.stringify(row)}, but the row read ${JSON.stringify(read)}${explained}`,
      { cause: error },
    );
  }
}

/**
 * Holds every timer with no delay that is set while Inkline's code runs, until
 * {@link letInklineTimersGo}, as a busy machine can run such a timer after a
 * person's next key: Obsidian hands a change inside the cell being edited to
 * the cell's own editor in one (#415). Inkline's code can be far down the
 * stack of such a timer, under Obsidian's and CodeMirror's, so the whole stack
 * is read, not V8's usual ten frames. Each held timer still fires, and runs
 * its callback once let go. A test that ends with them held has `undoStubs`
 * let them go.
 */
export async function holdInklineTimers(): Promise<void> {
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
      const limit = Error.stackTraceLimit;
      Error.stackTraceLimit = Infinity;
      let stack: string;
      try {
        stack = new Error().stack ?? "";
      } finally {
        Error.stackTraceLimit = limit;
      }
      const inkline = stack.includes("plugin:inkline");
      if (typeof handler !== "function" || (delay ?? 0) > 0 || !inkline) {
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
      Reflect.deleteProperty(window, "inklineLetInklineTimersGo");
      Reflect.deleteProperty(window, "inklineAtEnd-inkline-timers");
      release();
      return held;
    };
    Reflect.set(window, "inklineLetInklineTimersGo", letGo);
    Reflect.set(window, "inklineAtEnd-inkline-timers", letGo);
    Reflect.set(window, "setTimeout", holding);
  });
}

/**
 * Lets the timers that {@link holdInklineTimers} holds run, once each has
 * fired, and says how many it held.
 */
export async function letInklineTimersGo(): Promise<number> {
  return browser.execute(async () => {
    const letGo: unknown = Reflect.get(window, "inklineLetInklineTimersGo");
    if (typeof letGo !== "function") throw new Error("no timers held");
    const held = Reflect.apply(letGo, window, []) as number;
    // Each runs its callback as its timer fires, which a task gives time to.
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    return held;
  });
}
