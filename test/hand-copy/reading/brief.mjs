// Fills reader.md for one reader: the note's screenshot, how it is shown,
// and the sheets. Copies the files a reader may read into one directory of
// their own, under neutral names, so that nothing in a path says what the
// condition or the answers are. Plain Node.js, on the host.
//
//   node brief.mjs <note.png> <sheets dir> <reader dir>
//       [--enlarged 3] [--layout <layout.json>] [--sealed]
//
// Prints the brief, and writes it to <reader dir>/brief.md, so that a reader
// can be told only to read that file and follow it. The sheets directory
// holds <label>.png for each line and control.png for the control line, as
// prepare.mjs writes them; the control line is the last label.

import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import path from "node:path";

const [note, sheets, readerDir, ...flags] = process.argv.slice(2);
if (readerDir === undefined) {
  console.error("usage: node brief.mjs <note.png> <sheets dir> <reader dir>");
  process.exit(2);
}
const flag = (name, fallback) => {
  const at = flags.indexOf(name);
  return at === -1 ? fallback : flags[at + 1];
};
const enlarged = Number(flag("--enlarged", 1));
const layoutPath = flag("--layout");
const sealed = flags.includes("--sealed");

async function inferLines() {
  const files = (await readdir(sheets)).filter((f) => f.endsWith(".png"));
  const labels = files
    .filter((f) => f !== "control.png")
    .map((f) => f.slice(0, -4))
    .sort();
  if (labels.length === 0) throw new Error("The sheets directory has no sets");
  const lines = labels.map((label) => ({ label, symbols: true }));
  if (files.includes("control.png")) {
    lines.push({ label: String.fromCharCode(labels.at(-1).charCodeAt(0) + 1) });
  }
  return lines;
}

const lines = (
  layoutPath === undefined
    ? await inferLines()
    : JSON.parse(await readFile(layoutPath, "utf8")).lines
).filter((line) => line.type !== "run");
if (!lines.length) throw new Error("No matching lines in the packet");
const labels = new Set();
for (const { label, set = label } of lines) {
  if (!/^[A-Z]$/.test(label) || !/^[A-Z]$/.test(set) || labels.has(label))
    throw new Error(`Invalid or repeated packet label ${label} for set ${set}`);
  labels.add(label);
}
await mkdir(path.dirname(path.resolve(readerDir)), { recursive: true });
await mkdir(readerDir, { recursive: !sealed });
const displayPath = (file) => (sealed ? path.basename(file) : file);
const notePath = path.resolve(readerDir, "note.png");
await copyFile(note, notePath);
const sheetLines = [];
for (const { label, set = label, symbols } of lines) {
  const from = symbols ? `${set}.png` : "control.png";
  const to = path.resolve(readerDir, `sheet-${label}.png`);
  await copyFile(path.join(sheets, from), to);
  sheetLines.push(`- Line ${label}: ${displayPath(to)}`);
}
const view = sealed
  ? ""
  : enlarged > 1
    ? `The screenshot is enlarged ${String(enlarged)} times. ` +
      `Each pixel is a ${String(enlarged)} by ${String(enlarged)} block. ` +
      "It shows no more detail than the screen did, only bigger, as when a " +
      "person leans closer."
    : "The note is a screenshot at its real size: each pixel of the image is " +
      "a pixel of the screen.";
const template = await readFile(
  path.join(import.meta.dirname, "reader.md"),
  "utf8",
);
const brief = template
  .replace("{NOTE}", displayPath(notePath))
  .replace("{VIEW}", view ? `\n\n${view}` : "")
  .replace("{SHEETS}", sheetLines.join("\n"));
await writeFile(path.resolve(readerDir, "brief.md"), brief);
console.log(brief);
