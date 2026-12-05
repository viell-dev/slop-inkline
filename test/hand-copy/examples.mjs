// Prepares a folder of example symbols for an agent to look at: each picture
// flattened on a ground, as a game shows it, at a size that can be seen, and
// contact sheets of them all with a number under each. Many extracted symbols
// are white on transparency, which shows as nothing on a white ground.
//
//   node examples.mjs <examples dir> <out dir> [--ground #1e1e1e] [--box 240]
//       [--columns 6] [--rows 4] [--pixelated] [--match <regex>] [--limit <n>]
//
// --match keeps the files whose names match, and --limit the first n of
// those, for a folder with more pictures than a run uses.
//
// It writes <out>/<number>.png for each picture, <out>/sheet-<n>.png, and
// <out>/index.tsv, which maps the numbers to the file names. The pictures are
// drawn by the running Obsidian's own canvas, so any PNG it can show works.
// Everything it writes is made from the examples: keep it as private as they
// are.

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Page } from "./support/cdp.ts";
import { mulberry32 } from "./support/random.ts";

const [source, out, ...flags] = process.argv.slice(2);
if (source === undefined || out === undefined) {
  console.error("usage: node examples.mjs <examples dir> <out dir> [flags]");
  process.exit(2);
}
const flag = (name, fallback) => {
  const at = flags.indexOf(`--${name}`);
  return at === -1 ? fallback : flags[at + 1];
};
const ground = flag("ground", "#1e1e1e");
const box = Number(flag("box", 240));
const columns = Number(flag("columns", 6));
const rows = Number(flag("rows", 4));
const pixelated = flags.includes("--pixelated");
const hideNames = flags.includes("--hide-names");
const match = new RegExp(flag("match", ""), "u");
const limit = Number(flag("limit", Infinity));
const sample = flag("sample");
const seed = Number(flag("seed", 1));
if (
  flags.includes("--sample") &&
  (!Number.isSafeInteger(Number(sample)) ||
    Number(sample) <= 0 ||
    !Number.isSafeInteger(seed) ||
    flags.includes("--limit"))
)
  throw new Error(
    "--sample needs a positive integer and an integer seed; use either --sample or --limit",
  );

/** Runs in the page: flattens one picture, and keeps it for the sheets. */
const flatten = async ({ name, base64, ground, box, pixelated }) => {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const scale = Math.min(box / bitmap.width, box / bitmap.height);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const margin = Math.round(box * 0.1);
  const canvas = new OffscreenCanvas(width + margin * 2, height + margin * 2);
  const context = canvas.getContext("2d");
  context.fillStyle = ground;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = !pixelated;
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, margin, margin, width, height);
  window.handExamples ??= new Map();
  window.handExamples.set(name, canvas);
  const blob = await canvas.convertToBlob({ type: "image/png" });
  const data = new Uint8Array(await blob.arrayBuffer());
  let text = "";
  for (const byte of data) text += String.fromCharCode(byte);
  return {
    base64: btoa(text),
    width: bitmap.width,
    height: bitmap.height,
  };
};

/** Runs in the page: one sheet of the pictures kept, with their labels. */
const sheet = async ({ names, columns, box, ground }) => {
  const cell = Math.round(box * 1.2);
  const label = 34;
  const rows = Math.ceil(names.length / columns);
  const canvas = new OffscreenCanvas(columns * cell, rows * (cell + label));
  const context = canvas.getContext("2d");
  context.fillStyle = ground;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.font = "bold 24px sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (const [index, name] of names.entries()) {
    const picture = window.handExamples.get(name);
    const left = (index % columns) * cell;
    const top = Math.floor(index / columns) * (cell + label);
    context.drawImage(
      picture,
      left + Math.round((cell - picture.width) / 2),
      top + Math.round((cell - picture.height) / 2),
    );
    context.fillStyle = "#ffd75e";
    context.fillText(name, left + cell / 2, top + cell + label / 2);
    context.strokeStyle = "#555";
    context.strokeRect(left + 0.5, top + 0.5, cell - 1, cell + label - 1);
  }
  const blob = await canvas.convertToBlob({ type: "image/png" });
  const data = new Uint8Array(await blob.arrayBuffer());
  let text = "";
  for (const byte of data) text += String.fromCharCode(byte);
  return btoa(text);
};

const page = await Page.open();
const call = async (fn, argument) => {
  const { result, exceptionDetails } = await page.send("Runtime.evaluate", {
    expression: `(${fn.toString()})(${JSON.stringify(argument)})`,
    awaitPromise: true,
    returnByValue: true,
  });
  if (exceptionDetails !== undefined) {
    throw new Error(JSON.stringify(exceptionDetails));
  }
  return result.value;
};

try {
  await mkdir(out, { recursive: true });
  const sorted = (await readdir(source))
    .filter((file) => file.toLowerCase().endsWith(".png") && match.test(file))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const count = Math.min(Number(sample), sorted.length);
  const offset = mulberry32(seed)();
  const files =
    sample === undefined
      ? sorted.slice(0, limit)
      : Array.from(
          { length: count },
          (_, i) => sorted[Math.floor(((i + offset) * sorted.length) / count)],
        );
  const width = String(files.length).length;
  const index = [
    hideNames ? "number\twidth\theight" : "number\tfile\twidth\theight",
  ];
  const fileNames = ["number\tfile"];
  const names = [];
  for (const [at, file] of files.entries()) {
    const name = String(at + 1).padStart(Math.max(2, width), "0");
    const flat = await call(flatten, {
      name,
      base64: (await readFile(path.join(source, file))).toString("base64"),
      ground,
      box,
      pixelated,
    });
    await writeFile(
      path.join(out, `${name}.png`),
      Buffer.from(flat.base64, "base64"),
    );
    index.push(
      `${name}\t${hideNames ? "" : `${file}\t`}${String(flat.width)}\t${String(flat.height)}`,
    );
    fileNames.push(`${name}\t${file}`);
    names.push(name);
  }
  await writeFile(path.join(out, "index.tsv"), `${index.join("\n")}\n`);
  if (hideNames)
    await writeFile(path.join(out, "names.tsv"), `${fileNames.join("\n")}\n`);
  const each = columns * rows;
  for (let first = 0; first < names.length; first += each) {
    const data = await call(sheet, {
      names: names.slice(first, first + each),
      columns,
      box,
      ground,
    });
    await writeFile(
      path.join(out, `sheet-${String(first / each + 1)}.png`),
      Buffer.from(data, "base64"),
    );
  }
  await call(() => {
    delete window.handExamples;
  }, null);
  console.log(`${String(names.length)} examples prepared in ${out}`);
} finally {
  page.close();
}
