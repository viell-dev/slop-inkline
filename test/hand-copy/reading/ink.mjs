// Makes symbols of prepared pictures through the editor, as a person who
// has the picture would: opens the editor for a new symbol in a note, types
// the name, pastes the picture, presses Make ink, Apply, and Save. This is
// the best copy Inkline can hold of a picture, and the upper bound of what
// can be read; a hand does no better. Runs in a hand session.
//
//   node ink.mjs <pictures dir> [--note "Symbols.md"] [--only A1,B2]
//       [--shots <dir>]
//
// Each <name>.png in the directory becomes the symbol <name>, embedded in
// the note, which is made if it is missing. With --shots, a screenshot of
// the editor with Make ink's preview is kept for each, to check the ink.
//
// Setting up goes through the page: making and opening the note, putting
// the cursor at its end, running the Insert symbol command, and putting the
// picture on the system clipboard. The symbol itself is made only through
// keys and clicks in the editor.

import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import { Page } from "../cdp.mjs";
import { Hand, shot } from "../hand.mjs";

const [dir, ...flags] = process.argv.slice(2);
if (dir === undefined) {
  console.error("usage: node ink.mjs <pictures dir> [--note <path>]");
  process.exit(2);
}
const flag = (name, fallback) => {
  const at = flags.indexOf(`--${name}`);
  return at === -1 ? fallback : flags[at + 1];
};
const note = flag("note", "Symbols.md");
const only = flag("only")?.split(",");
const shots = flag("shots");

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const page = await Page.open();
const hand = new Hand(page);
const evaluate = (code) => page.evaluate(code);
/** Waits until an expression is true, or fails after `ms`. */
const until = async (expression, what, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if ((await evaluate(expression)) === true) return;
    await pause(100);
  }
  throw new Error(`timed out waiting for ${what}`);
};
/** The middle of the editor's button with this text, if it shows. */
const button = (text) =>
  evaluate(`(() => {
    const found = [...document.querySelectorAll(".modal button")].find(
      (b) => b.textContent.trim() === ${JSON.stringify(text)} &&
        b.offsetParent !== null && !b.disabled);
    if (found === undefined) return null;
    const r = found.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  })()`);

const made = [];
try {
  const files = (await readdir(dir))
    .filter((file) => file.endsWith(".png"))
    .map((file) => file.slice(0, -4))
    .filter((name) => only === undefined || only.includes(name))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  if (shots !== undefined) await mkdir(shots, { recursive: true });
  for (const name of files) {
    // Setting up: the note open for editing, the cursor at its end.
    await evaluate(`(async () => {
      const notePath = ${JSON.stringify(note)};
      let file = app.vault.getFileByPath(notePath);
      if (file === null) file = await app.vault.create(notePath, "");
      const leaf = app.workspace.getLeaf(false);
      if (app.workspace.activeEditor?.editor == null || app.workspace.getActiveFile()?.path !== notePath) {
        await leaf.openFile(file, { state: { mode: "source" } });
      }
      const editor = app.workspace.activeEditor.editor;
      editor.focus();
      const last = editor.lastLine();
      editor.setCursor({ line: last, ch: editor.getLine(last).length });
      editor.replaceSelection(" ");
      app.commands.executeCommandById("inkline:insert-symbol");
    })()`);
    await until(
      `document.querySelector(".modal .inkline-surface") !== null`,
      "the editor",
    );
    await pause(400);
    // The name field has the focus as the editor opens; Enter goes back to
    // the drawing, where a paste is the editor's.
    await evaluate(`(() => {
      const field = document.querySelector(".modal input[type=text]");
      if (document.activeElement !== field) field.focus();
    })()`);
    await hand.type(name);
    await hand.key("Enter");
    await hand.clipboard(path.resolve(dir, `${name}.png`));
    await hand.key("Mod+V");
    await until(
      `[...document.querySelectorAll(".modal button")].some(
        (b) => b.textContent.trim() === "Remove picture" && !b.disabled)`,
      "the pasted picture",
    );
    await pause(300);
    const makeInk = await button("Make ink");
    if (makeInk === null)
      throw new Error(`${name}: Make ink button is missing`);
    await hand.click(makeInk);
    let apply = null;
    for (let tries = 0; tries < 40 && apply === null; tries++) {
      await pause(100);
      apply = await button("Apply");
    }
    if (apply === null) throw new Error(`${name}: Make ink did not open`);
    await pause(500);
    if (shots !== undefined) {
      await shot(page, { shot: path.join(shots, `${name}.png`) });
    }
    await hand.click(apply);
    await pause(400);
    await hand.key("Mod+Enter");
    await until(
      `document.querySelector(".modal .inkline-surface") === null`,
      "the editor to close",
    );
    const saved = await evaluate(`(async () => {
      const file = app.vault.getFiles().find(
        (f) => f.name === ${JSON.stringify(`${name}.ink.png`)});
      if (file === undefined) return null;
      const bytes = await app.vault.adapter.readBinary(file.path);
      const bitmap = await createImageBitmap(new Blob([bytes]));
      return { path: file.path, width: bitmap.width, height: bitmap.height };
    })()`);
    if (saved === null) throw new Error(`${name} was not saved`);
    made.push(saved);
    console.log(
      `${name}: ${saved.path} ${String(saved.width)}x${String(saved.height)}`,
    );
  }
} finally {
  page.close();
}
console.log(`${String(made.length)} symbols made`);
