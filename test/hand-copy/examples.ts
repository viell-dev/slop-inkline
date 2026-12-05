// Prepares a folder of example symbols for an agent to look at: each picture
// flattened on a ground, as a game shows it, at a size that can be seen, and
// contact sheets of them all with a number under each. Many extracted symbols
// are white on transparency, which shows as nothing on a white ground.
//
//   node examples.ts <examples dir> <out dir> [--ground #1e1e1e] [--box 240]
//       [--columns 6] [--rows 4] [--pixelated] [--hide-names]
//       [--match <regex>] [--limit <n> | --sample <n> [--seed <s>]]
//
// --match keeps the files whose names match, and --limit the first n of
// those, for a folder with more pictures than a run uses.
// --hide-names keeps the file names out of index.tsv, in names.tsv, and
// numbers the pictures in an order of the seed's, not of the files'.
//
// It writes <out>/<number>.png for each picture, <out>/sheet-<n>.png, and
// <out>/index.tsv, which maps the numbers to the file names. The pictures are
// drawn by the running Obsidian's own canvas, so any PNG it can show works.
// Everything it writes is made from the examples: keep it as private as they
// are.

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Page } from "./support/cdp.ts";
import {
  exampleIndex,
  exampleNumber,
  exampleOptions,
  flatten,
  forgetExamples,
  selectExamples,
  sheet,
  type Example,
} from "./support/examples.ts";

let options;
try {
  options = exampleOptions(process.argv.slice(2));
} catch (error) {
  if (!(error instanceof Error) || !error.message.startsWith("usage:"))
    throw error;
  console.error(error.message);
  process.exit(2);
}
const { source, out, ground, box, pixelated, columns, rows } = options;

const page = await Page.open();
try {
  await mkdir(out, { recursive: true });
  const files = selectExamples(await readdir(source), options);
  const examples: Example[] = [];
  for (const [at, file] of files.entries()) {
    const name = exampleNumber(at, files.length);
    const flat = await page.evaluate(flatten, {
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
    examples.push({ name, file, width: flat.width, height: flat.height });
  }
  const { index, names } = exampleIndex(examples, options.hideNames);
  await writeFile(path.join(out, "index.tsv"), index);
  if (names !== undefined) await writeFile(path.join(out, "names.tsv"), names);
  const each = columns * rows;
  for (let first = 0; first < examples.length; first += each) {
    const data = await page.evaluate(sheet, {
      names: examples.slice(first, first + each).map(({ name }) => name),
      columns,
      box,
      ground,
    });
    await writeFile(
      path.join(out, `sheet-${String(first / each + 1)}.png`),
      Buffer.from(data, "base64"),
    );
  }
  await page.evaluate(forgetExamples);
  console.log(`${String(examples.length)} examples prepared in ${out}`);
} finally {
  page.close();
}
