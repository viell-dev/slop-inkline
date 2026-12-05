// Makes synthetic example symbols, of the kinds that invented scripts show,
// for trying the hand-copying test without anyone's symbols and for showing a
// finding in public. Every picture comes from a seed, so the same command
// gives the same set anywhere. They are white on transparency, as symbols
// extracted from a game usually are.
//
//   node test/hand-copy/synthetic.ts <out dir> [--seed 1] [--each 6]
//       [--size 200] [--kinds blocks,lattice,dense,pixels,brush]
//
// The kinds:
//   blocks   a symbol cut out of a solid square, on a coarse grid of cells
//   lattice  thin lines on a lattice, in families that differ by one line
//   dense    a sign of many strokes, in three parts
//   pixels   a small sign of pixels, with a mark at a fixed height
//   brush    a few flowing strokes that swell and taper
//
// It also writes <out dir>-sheet.png, the set on a dark ground, to look at,
// and <out dir>-families.json, which says what each family varies.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  makeSynthetic,
  parseSyntheticFlags,
  sheetPng,
  symbolPng,
} from "./support/synthetic.ts";

const [out, ...flags] = process.argv.slice(2);
// A first argument that is a flag, as `--help` is, would name the folder.
if (out === undefined || out.startsWith("-")) {
  console.error(
    "usage: node synthetic.ts <out dir> [--seed 1] [--each 6] [--size 200] [--kinds blocks,lattice,dense,pixels,brush]",
  );
  process.exit(2);
}
const options = parseSyntheticFlags(flags);
const { pictures, manifest, maxColumns, rowCount } = makeSynthetic(options);
await mkdir(out, { recursive: true });
for (const { name, ink } of pictures) {
  await writeFile(path.join(out, `${name}.png`), symbolPng(ink));
}
// Beside the folder, not in it: the list says which feature each family
// varies, which an agent choosing symbols by eye should not be handed.
const prefix = path.normalize(out).replace(/[\\/]$/, "");
await writeFile(
  `${prefix}-families.json`,
  JSON.stringify(manifest, null, 2) + "\n",
);
const sheet = options.sheet ?? `${prefix}-sheet.png`;
await mkdir(path.dirname(sheet), { recursive: true });
await writeFile(sheet, sheetPng(pictures, options.size, maxColumns, rowCount));
console.log(`${String(pictures.length)} synthetic symbols in ${out}`);
