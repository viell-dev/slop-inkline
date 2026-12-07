// Makes symbols of prepared pictures through the editor, as a person who
// has the picture would: opens the editor for a new symbol in a note, types
// the name, pastes the picture, presses Make ink, Apply, and Save. This is
// Inkline's faithful conversion of each picture, which a reading test can
// set beside the source and beside a hand's copy: a hand that widens a gap
// can keep what a faithful conversion loses. Runs in a hand session.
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
import { setTimeout as pause } from "node:timers/promises";
import { Page } from "../support/cdp.ts";
import { Hand } from "../support/hand.ts";
import { showHelp } from "../support/help.ts";
import {
  compareInk,
  findButton,
  focusName,
  inkOptions,
  inkStatus,
  inkUsage,
  openSymbolEditor,
  pictureNames,
  type InkReport,
} from "../support/ink.ts";
import {
  picturePixels,
  savedSymbols,
  type SavedSymbol,
} from "../support/pixels.ts";

await showHelp(inkUsage);

let options;
try {
  options = inkOptions(process.argv.slice(2));
} catch (error) {
  if (!(error instanceof Error) || error.message !== inkUsage) throw error;
  console.error(error.message);
  process.exit(2);
}
const { dir, note, only, shots, report: reportFile } = options;

const page = await Page.open();
const hand = new Hand(page);
/** Waits until an expression is true, or fails after `ms`. */
const until = async (expression: string, what: string, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if ((await page.evaluate(expression)) === true) return;
    await pause(100);
  }
  throw new Error(`timed out waiting for ${what}`);
};
/** The middle of an enabled, visible button. */
const button = (id: string | null, text?: string) =>
  page.evaluate(findButton, text === undefined ? { id } : { id, text });

const modalOpen = async () =>
  (await page.evaluate(`document.querySelector(".modal") !== null`)) === true;

/**
 * Closes the editor that a failed symbol left open, and discards its
 * drawing: the next symbol's name and buttons would otherwise go to it.
 * Returns whether nothing is left open.
 */
async function closeLeftover(): Promise<boolean> {
  for (let tries = 0; tries < 8; tries++) {
    if (!(await modalOpen())) return true;
    const discard = await button(null, "Discard");
    if (discard) await hand.click(discard);
    else await hand.key("Escape");
    await pause(300);
  }
  return !(await modalOpen());
}

async function convert(
  name: string,
  alreadySaved = false,
): Promise<SavedSymbol | undefined> {
  // Set up the note and cursor for the app's Insert or Edit symbol command.
  await page.evaluate(openSymbolEditor, {
    notePath: note,
    name,
    alreadySaved,
  });
  await until(
    `document.querySelector(".modal .inkline-surface") !== null`,
    "the editor",
  );
  await pause(400);
  if (!alreadySaved) {
    // Enter goes from the name field to the drawing, where paste belongs.
    await page.evaluate(focusName);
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
  // A release with a tool column has Make ink in Trace's row.
  if ((await button("ink")) === null) {
    const trace = await button("trace");
    if (trace !== null) {
      await hand.click(trace);
      await pause(200);
    }
  }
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
    await savedSymbols(page, [name], shots === undefined ? {} : { zoom: 3 })
  )[name];
}

let failed = false;
try {
  const names = pictureNames(await readdir(dir), only);
  if (shots !== undefined) await mkdir(shots, { recursive: true });
  await mkdir(path.dirname(reportFile), { recursive: true });
  // The tool types and clicks in the first editor or dialog on the page.
  if (await modalOpen())
    throw new Error("Close the open editor or dialog before making ink");
  for (const name of names) {
    const report: InkReport = { name, status: "failed" };
    let saved: SavedSymbol | undefined;
    let stuck = false;
    try {
      const { coverage, centre, negative } = await picturePixels(
        page,
        (await readFile(path.join(dir, `${name}.png`))).toString("base64"),
        undefined,
        { negative: true },
      );
      if (negative === undefined)
        throw new Error(`${name}: the picture's negative was not measured`);
      const source = { coverage, centre };
      report.source = source;
      report.negative = {
        coverage: negative.coverage,
        centre: negative.centre,
      };
      saved = await convert(name);
      if (saved === undefined) throw new Error(`${name} was not saved`);
      report.first = compareInk(saved, source, negative);
      if (report.first.reversed) {
        report.action = "Retry with Light ink switched";
        saved = await convert(name, true);
        if (saved === undefined) throw new Error(`${name} was not saved`);
        report.second = compareInk(saved, source, negative);
      }
      Object.assign(report, inkStatus(report.first, report.second));
    } catch (error) {
      report.error = error instanceof Error ? error.message : String(error);
      stuck = !(await closeLeftover());
    }
    if (saved) {
      const { path: savedPath, width, height, zoom } = saved;
      report.path = savedPath;
      report.width = width;
      report.height = height;
      if (shots !== undefined && zoom !== undefined)
        await writeFile(
          path.join(shots, `${name}.png`),
          Buffer.from(zoom, "base64"),
        ).catch((error: unknown) => {
          report.status = "failed";
          report.error = error instanceof Error ? error.message : String(error);
        });
    }
    failed ||= report.status === "failed";
    await appendFile(reportFile, JSON.stringify(report) + "\n");
    console.log("%s %s", name, report.status);
    if (stuck)
      throw new Error(`The editor that ${name} left open could not be closed`);
  }
} finally {
  page.close();
}
if (failed) process.exitCode = 1;
