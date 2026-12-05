// A hand for an agent: sends pointer and key input to a running Obsidian over
// its debugging port, as a person's mouse and keyboard would, and takes
// screenshots. One run carries out a list of actions and exits; Obsidian keeps
// its state between runs.
//
// Actions, each an object with one key:
//   {"shot": "file.png", "clip": [x, y, w, h], "scale": 2}   screenshot
//   {"move": [x, y]}                 move the pointer, no button down
//   {"click": [x, y], "count": 2}    press and let go
//   {"stroke": [[x, y], ...], "shift": [bool, ...]}   press, move through, let go
//                                    "here" in place of the first point, or of
//                                    the click's, presses where the pointer is
//   {"key": "Mod+Shift+Z"}           a key, with its modifiers
//   {"type": "text"}                 typed text
//   {"wait": 300}                    milliseconds
//   {"hand": {"speed": 600, "wobble": 1.2, "seed": 7}}   how the hand moves
//   {"look": "file.png", "clip": [x, y, w, h], "scale": 2, "step": 10}
//                                    a part, enlarged, with rulers outside it
//   {"clipboard": "picture.png"}     puts a picture on the system clipboard,
//                                    as copying it in another app would
//   {"drop": "picture.png", "at": [x, y]}   drags a file in and drops it, as
//                                    from a file manager
//   {"eval": "expression"}           for setting up only, never for drawing
//
// Coordinates are CSS pixels from the window's top left corner.
//
// The hand keeps where the pointer is, its speed, its wobble, and its random
// state from one run to the next, in HAND_STATE (/tmp/hand-state.json), as a
// hand stays where it was put down. Each run is also appended to HAND_LOG
// (/out/hand-log.jsonl), when its folder exists, to count what a symbol cost.
//
// The hand copies by eye: it refuses to touch a drawing before a look under
// the label has been seen, or with three strokes or shapes drawn since the
// last look that was, to save one that no look followed or whose shape is
// still being placed, and to change the label of one that waits for a look.
// A look is seen once the run that took it has ended with no stroke or shape
// after it. The hand waits for a save to end before it goes on, and gives up
// on an action whose end it cannot read, as a save that does not end.

import { appendFile, readFile, writeFile } from "node:fs/promises";
import { actionList } from "./support/actions.ts";
import { Page, windowAdvice, windowStatus } from "./support/cdp.ts";
import { isRecord } from "./support/json.ts";
import { HandRun, readState, statePath } from "./support/hand.ts";
import { showHelp } from "./support/help.ts";
import { NotKnown, Refused } from "./support/log.ts";

const usage = `usage: node hand.ts '<json actions>' | @<file.json> | -`;
await showHelp(usage);

const logPath = process.env.HAND_LOG ?? "/out/hand-log.jsonl";

const argument = process.argv[2];
if (argument === undefined) {
  console.error(usage);
  process.exit(2);
}

/** Everything on standard input, as text. */
async function standardInput(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin)
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  return Buffer.concat(chunks).toString("utf8");
}

const actions = actionList(
  JSON.parse(
    argument === "-"
      ? await standardInput()
      : argument.startsWith("@")
        ? await readFile(argument.slice(1), "utf8")
        : argument,
  ),
);
const run = new HandRun(await Page.open(), await readState());
/** Why the run stopped before its last action, if it did. */
let stopped: NotKnown | Refused | undefined;

/**
 * Says when the run ends in a main window that shares the screen with another
 * window of Obsidian's, as one that a stray click opened: places are then
 * not where a look of the full window had them, and a part of the editor can
 * lie outside the window.
 */
async function warnOfWindows(): Promise<void> {
  let main: Page | undefined;
  try {
    main = await Page.open();
    const { warnings } = await windowStatus(main);
    for (const line of windowAdvice(warnings)) console.error(line);
  } catch {
    // Only a warning: a main window that cannot be read now says nothing.
  } finally {
    main?.close();
  }
}

try {
  await run.perform(actions);
} catch (error) {
  if (!(error instanceof Refused || error instanceof NotKnown)) throw error;
  stopped = error;
} finally {
  const records = run.finish();
  if (run.inMainWindow) await warnOfWindows();
  run.page.close();
  await writeFile(statePath(), JSON.stringify(run.state));
  await appendFile(
    logPath,
    records.map((entry) => JSON.stringify(entry)).join("\n") + "\n",
  ).catch((error: unknown) => {
    if (!isRecord(error) || error.code !== "ENOENT") throw error;
  });
}
if (run.results.length > 0) console.log(JSON.stringify(run.results, null, 1));
// What came before an action that was refused, or that the hand gave up on,
// was done, so its results stand.
if (stopped) {
  console.error(stopped.message);
  process.exitCode = 1;
}
