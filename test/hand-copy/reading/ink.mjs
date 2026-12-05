// Makes symbols of prepared pictures through the editor, as a person who
// has the picture would: opens the editor for a new symbol in a note, types
// the name, pastes the picture, presses Make ink, Apply, and Save. This is
// the best copy Inkline can hold of a picture, and the upper bound of what
// can be read; a hand does no better. Runs in a hand session.
//
//   node ink.mjs <pictures dir> [--note "Symbols.md"] [--only A1,B2]
//       [--shots <dir>] [--report <file>]
//
// Each <name>.png in the directory becomes the symbol <name>, embedded in
// the note, which is made if it is missing. With --shots, an enlarged copy
// of the saved symbol is kept for each, to check the ink.
//
// Setting up goes through the page: making and opening the note, putting
// the cursor at its end, running the Insert symbol command, and putting the
// picture on the system clipboard. The symbol itself is made only through
// keys and clicks in the editor.

import {
  appendFile,
  mkdir,
  readdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { Page } from "../support/cdp.ts";
import { Hand } from "../support/hand.ts";
import { picturePixels, savedSymbols } from "../support/pixels.ts";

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
const onlyAt = flags.indexOf("--only");
const onlyArgs = onlyAt < 0 ? [] : flags.slice(onlyAt + 1);
const nextFlag = onlyArgs.findIndex((value) => value.startsWith("--"));
const only =
  onlyAt < 0
    ? null
    : onlyArgs
        .slice(0, nextFlag < 0 ? undefined : nextFlag)
        .flatMap((list) => list.split(","))
        .map((name) => name.trim());
if (only && (only.length === 0 || only.includes("")))
  throw new Error("--only needs one or more names");
const shots = flag("shots");
const reportFile = flag("report", "/out/ink-report.jsonl");
if (!reportFile || reportFile.startsWith("--"))
  throw new Error("--report needs a file");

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
/** The middle of an enabled, visible button. */
const button = (id, text) =>
  page.evaluate(
    ({ id, text }) => {
      const found = [...document.querySelectorAll(".modal button")].find(
        (b) =>
          (id
            ? b.dataset.inklineButton === id
            : b.textContent.trim() === text) &&
          b.offsetParent !== null &&
          !b.disabled,
      );
      if (!found) return null;
      const r = found.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    },
    { id, text },
  );

async function convert(name, alreadySaved = false) {
  // Set up the note and cursor for the app's Insert or Edit symbol command.
  await page.evaluate(
    async ({ notePath, name, alreadySaved }) => {
      const app = window.app;
      let file = app.vault.getFileByPath(notePath);
      if (file === null) file = await app.vault.create(notePath, "");
      const leaf = app.workspace.getLeaf(false);
      if (
        app.workspace.activeEditor?.editor == null ||
        app.workspace.getActiveFile()?.path !== notePath
      ) {
        await leaf.openFile(file, { state: { mode: "source" } });
      }
      const editor = app.workspace.activeEditor.editor;
      editor.focus();
      if (alreadySaved) {
        const embed = editor.getValue().lastIndexOf(`${name}.ink.png]]`);
        if (embed < 0)
          throw new Error(`Could not find the saved embed for ${name}`);
        editor.setCursor(editor.offsetToPos(embed));
        if (!app.commands.executeCommandById("inkline:edit-symbol-at-cursor"))
          throw new Error(`Could not edit ${name}`);
        return;
      }
      const last = editor.lastLine();
      editor.setCursor({ line: last, ch: editor.getLine(last).length });
      editor.replaceSelection(" ");
      app.commands.executeCommandById("inkline:insert-symbol");
    },
    { notePath: note, name, alreadySaved },
  );
  await until(
    `document.querySelector(".modal .inkline-surface") !== null`,
    "the editor",
  );
  await pause(400);
  if (!alreadySaved) {
    // Enter goes from the name field to the drawing, where paste belongs.
    await page.evaluate(() =>
      document.querySelector(".modal input[type=text]").focus(),
    );
    await hand.type(name);
    await hand.key("Enter");
  }
  await hand.clipboard(path.resolve(dir, `${name}.png`));
  await hand.key("Mod+V");
  await until(
    `document.querySelector('.modal button[data-inkline-button="remove"]:not(:disabled)') !== null`,
    "the pasted picture",
  );
  await pause(300);
  const makeInk = await button("ink");
  if (makeInk === null) throw new Error(`${name}: Make ink button is missing`);
  await hand.click(makeInk);
  let apply = null;
  for (let tries = 0; tries < 40 && apply === null; tries++) {
    await pause(100);
    apply = await button("apply");
  }
  if (apply === null) throw new Error(`${name}: Make ink did not open`);
  if (alreadySaved) {
    const light = await button("light");
    if (!light) throw new Error("Light ink button is missing");
    await hand.click(light);
  }
  await hand.click(apply);
  await until(
    `document.querySelector('.inkline-editor [data-inkline-button="ink"][aria-pressed="false"]') !== null`,
    "Make ink to finish applying",
  );
  await hand.key("Mod+Enter");
  if (alreadySaved) {
    await until(
      `!document.querySelector(".modal .inkline-surface") ||
        [...document.querySelectorAll(".modal button")].some((b) =>
          b.textContent.trim() === "Replace" && b.offsetParent !== null)`,
      "the replacement to save or ask",
    );
    const replace = await button(null, "Replace");
    if (replace) await hand.click(replace);
  }
  await until(
    `document.querySelector(".modal .inkline-surface") === null`,
    "the editor to close",
  );
  return (
    await savedSymbols(page, [name], {
      zoom: shots === undefined ? undefined : 3,
    })
  )[name];
}

function compare(saved, source, negative) {
  const describe = ({ coverage, centre }) => ({
    coverage,
    centre: centre ?? null,
  });
  const error = (reference) => ({
    coverage: Math.abs(saved.coverage - reference.coverage),
    centre:
      saved.centre && reference.centre
        ? Math.hypot(
            saved.centre[0] - reference.centre[0],
            saved.centre[1] - reference.centre[1],
          )
        : 1,
  });
  const normal = error(source);
  const inverted = error(negative);
  return {
    saved: describe(saved),
    normal,
    inverted,
    reversed:
      inverted.coverage + inverted.centre + 0.08 <
      normal.coverage + normal.centre,
    agrees: normal.coverage <= 0.2 && normal.centre <= 0.15,
  };
}

let failed = false;
try {
  const files = (await readdir(dir))
    .filter((file) => file.endsWith(".png"))
    .map((file) => file.slice(0, -4))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  if (only?.some((name) => !files.includes(name)))
    throw new Error("Some --only names were not found in the pictures folder");
  if (shots !== undefined) await mkdir(shots, { recursive: true });
  await mkdir(path.dirname(reportFile), { recursive: true });
  for (const name of files.filter((name) => !only || only.includes(name))) {
    const report = { name, status: "failed" };
    let saved;
    try {
      const { coverage, centre, negative } = await picturePixels(
        page,
        (await readFile(path.join(dir, `${name}.png`))).toString("base64"),
        undefined,
        { negative: true },
      );
      const source = { coverage, centre };
      report.source = source;
      report.negative = {
        coverage: negative.coverage,
        centre: negative.centre,
      };
      saved = await convert(name);
      report.first = compare(saved, source, negative);
      if (report.first.reversed) {
        report.action = "Retry with Light ink switched";
        saved = await convert(name, true);
        report.second = compare(saved, source, negative);
        if (report.second.agrees && !report.second.reversed)
          report.status = "corrected";
      } else if (report.first.agrees) report.status = "ok";
      if (report.status === "failed")
        report.error = "Saved ink did not agree with the prepared picture";
    } catch (error) {
      report.error = error.message;
    }
    if (saved) {
      const { path: savedPath, width, height, zoom } = saved;
      report.path = savedPath;
      report.width = width;
      report.height = height;
      if (shots !== undefined)
        await writeFile(
          path.join(shots, `${name}.png`),
          Buffer.from(zoom, "base64"),
        ).catch((error) => {
          report.status = "failed";
          report.error = error.message;
        });
    }
    failed ||= report.status === "failed";
    await appendFile(reportFile, JSON.stringify(report) + "\n");
    console.log("%s %s", name, report.status);
  }
} finally {
  page.close();
}
if (failed) process.exitCode = 1;
