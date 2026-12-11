// Notes in Obsidian's own editor, in end-to-end tests: opening one with the
// cursor in place, and reading and changing its text there.

import { browser } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

/** Opens a note in the editor and puts the cursor where `marker` was, removing it. */
export async function openAtMarker(
  path: string,
  marker: string,
): Promise<void> {
  await showNote(path);
  // The editor can show the note a moment after the file opens.
  await browser.waitUntil(async () =>
    browser.executeObsidian(
      ({ app, obsidian }, file, text) => {
        const view = app.workspace.getActiveViewOfType(obsidian.MarkdownView);
        return (
          view?.file?.path === file && view.editor.getValue().includes(text)
        );
      },
      path,
      marker,
    ),
  );
  const at = await browser.executeObsidian(({ app, obsidian }, text) => {
    const view = app.workspace.getActiveViewOfType(obsidian.MarkdownView);
    if (view === null) throw new Error("no Markdown view");
    const editor = view.editor;
    const found = editor.getValue().indexOf(text);
    if (found === -1) throw new Error(`no ${text} in the note`);
    editor.setSelection(
      editor.offsetToPos(found),
      editor.offsetToPos(found + text.length),
    );
    editor.replaceSelection("");
    editor.focus();
    return found;
  }, marker);
  // Removed beside a code span's backtick, the marker can leave Live
  // Preview's selection reaching past it once the editor redraws the span,
  // so the cursor is put where the marker was until it stays there for two
  // checks running.
  let held = 0;
  await browser.waitUntil(
    async () => {
      const there = await browser.executeObsidian(
        ({ app, obsidian }, offset) => {
          const view = app.workspace.getActiveViewOfType(obsidian.MarkdownView);
          if (view === null) throw new Error("no Markdown view");
          const editor = view.editor;
          const from = editor.posToOffset(editor.getCursor("from"));
          const to = editor.posToOffset(editor.getCursor("to"));
          if (from === offset && to === offset) return true;
          editor.setCursor(editor.offsetToPos(offset));
          return false;
        },
        at,
      );
      held = there ? held + 1 : 0;
      return held >= 2;
    },
    { interval: 50 },
  );
}

/** The active note's text, as the editor has it. */
export async function noteText(): Promise<string> {
  return browser.executeObsidian(({ app, obsidian }) => {
    const view = app.workspace.getActiveViewOfType(obsidian.MarkdownView);
    if (view === null) throw new Error("no Markdown view");
    return view.editor.getValue();
  });
}

/**
 * Shows the note at `path`, in the tab that already shows it if one does.
 * `obsidianPage.openFile` opens a new tab each time, and in Obsidian 1.13.4
 * and 1.14.4 a note opened in a second tab just after an edit in the first
 * can miss that edit, which an edit in the second then overwrites, on disk
 * and in both tabs: a test's next step would lose what the one before it
 * inserted.
 */
async function showNote(path: string): Promise<void> {
  const shown = await browser.executeObsidian(({ app, obsidian }, file) => {
    const leaf = app.workspace
      .getLeavesOfType("markdown")
      .find(
        (candidate) =>
          candidate.view instanceof obsidian.MarkdownView &&
          candidate.view.file?.path === file,
      );
    if (leaf === undefined) return false;
    app.workspace.setActiveLeaf(leaf, { focus: true });
    return true;
  }, path);
  if (!shown) await obsidianPage.openFile(path);
}

/**
 * Adds `text` at the start or end of the note at `path`, through its editor in
 * `pane`, in the workspace's order, and leaves it unsaved. Waits for every
 * editor of the note to have it, as Obsidian passes it on a moment later.
 */
export async function addUnsaved(
  path: string,
  text: string,
  place: "start" | "end",
  pane = 0,
): Promise<void> {
  const wanted = await browser.executeObsidian(
    ({ app, obsidian }, file, added, end, index) => {
      const editors = [];
      for (const { view } of app.workspace.getLeavesOfType("markdown")) {
        if (view instanceof obsidian.MarkdownView && view.file?.path === file) {
          editors.push(view.editor);
        }
      }
      const editor = editors[index];
      if (editor === undefined)
        throw new Error(`no pane ${String(index)} of ${file}`);
      const at = end ? editor.getValue().length : 0;
      editor.replaceRange(added, editor.offsetToPos(at));
      return editor.getValue();
    },
    path,
    text,
    place === "end",
    pane,
  );
  await waitForPanes(path, wanted);
}

/** Waits for every editor of the note at `path` to read `text`. */
export async function waitForPanes(path: string, text: string): Promise<void> {
  let read: string[] = [];
  try {
    await browser.waitUntil(async () => {
      read = await browser.executeObsidian(({ app, obsidian }, file) => {
        const shown: string[] = [];
        for (const { view } of app.workspace.getLeavesOfType("markdown")) {
          if (
            view instanceof obsidian.MarkdownView &&
            view.file?.path === file
          ) {
            shown.push(view.editor.getValue());
          }
        }
        return shown;
      }, path);
      return read.length > 0 && read.every((shown) => shown === text);
    });
  } catch (error) {
    throw new Error(
      `waited for ${JSON.stringify(text)}, but ${path} read ${JSON.stringify(read)}`,
      { cause: error },
    );
  }
}
