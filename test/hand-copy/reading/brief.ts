// Fills reader.md for one reader: the note's screenshot, how it is shown,
// and the sheets. Copies the files a reader may read into one directory of
// their own, under neutral names, so that nothing in a path says what the
// condition or the answers are. Plain Node.js, on the host.
//
// Prints the brief, and writes it to <reader dir>/brief.md, so that a reader
// can be told only to read that file and follow it. The sheets directory
// holds <label>.png for each line and control.png for the control line, as
// prepare writes them; the control line is the last label.

import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  inferPacketLines,
  parsePacketLayout,
  planPacket,
} from "../support/brief.ts";
import { showHelp } from "../support/help.ts";

const usage =
  "usage: node test/hand-copy/reading/brief.ts <note.png> <sheets dir> <reader dir> [--enlarged <n>] [--layout <layout.json>] [--sealed]";
await showHelp(usage);

const [note, sheets, readerDir, ...flags] = process.argv.slice(2);
if (note === undefined || sheets === undefined || readerDir === undefined) {
  console.error(usage);
  process.exit(2);
}
const { values } = parseArgs({
  args: flags,
  options: {
    enlarged: { type: "string", default: "1" },
    layout: { type: "string" },
    sealed: { type: "boolean", default: false },
  },
});
const lines =
  values.layout === undefined
    ? inferPacketLines(await readdir(sheets))
    : parsePacketLayout(
        JSON.parse(await readFile(values.layout, "utf8")),
        values.layout,
      );
const template = await readFile(
  path.join(import.meta.dirname, "reader.md"),
  "utf8",
);
const { copies, brief } = planPacket(template, lines, {
  note,
  sheets,
  readerDir,
  enlarged: Number(values.enlarged),
  sealed: values.sealed,
});
await mkdir(path.dirname(path.resolve(readerDir)), { recursive: true });
await mkdir(readerDir, { recursive: !values.sealed });
for (const { from, to } of copies) await copyFile(from, to);
await writeFile(path.resolve(readerDir, "brief.md"), brief);
console.log(brief);
