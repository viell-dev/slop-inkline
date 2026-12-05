// What examples.ts prepares: which pictures, flattened on a ground at a size
// that can be seen, and contact sheets of them with a number under each. The
// pictures are drawn by the running Obsidian's own canvas, in the functions
// here that run in the page.

import { parseArgs } from "node:util";
import { mulberry32 } from "./random.ts";

export const exampleFlags =
  "[--ground <colour>] [--box <px>] [--columns <n>] [--rows <n>] [--pixelated] [--hide-names] [--match <regex>] [--limit <n> | --sample <n>] [--seed <n>]";
export const examplesUsage = `usage: node examples.ts <examples dir> <out dir> ${exampleFlags}`;

/** How examples.ts prepares a folder of pictures. */
export interface ExampleOptions {
  source: string;
  out: string;
  /** The ground's colour, as CSS. */
  ground: string;
  /** The longest side of a picture's symbol, in pixels. */
  box: number;
  columns: number;
  rows: number;
  pixelated: boolean;
  hideNames: boolean;
  match: RegExp;
  limit: number;
  /** How many pictures to take evenly across the folder, if not all. */
  sample: number | undefined;
  seed: number;
}

/** A whole number from a flag, at least `least`. */
function whole(name: string, text: string, least: number): number {
  const value = Number(text);
  if (text.trim() === "" || !Number.isSafeInteger(value) || value < least)
    throw new Error(
      `--${name} needs a whole number of at least ${String(least)}, got ${text}`,
    );
  return value;
}

/** Reads examples.ts's arguments: two folders and the flags. */
export function exampleOptions(args: readonly string[]): ExampleOptions {
  const { values, positionals } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: {
      ground: { type: "string", default: "#1e1e1e" },
      box: { type: "string", default: "240" },
      columns: { type: "string", default: "6" },
      rows: { type: "string", default: "4" },
      pixelated: { type: "boolean", default: false },
      "hide-names": { type: "boolean", default: false },
      match: { type: "string", default: "" },
      limit: { type: "string" },
      sample: { type: "string" },
      seed: { type: "string", default: "1" },
    },
  });
  const [source, out, ...extra] = positionals;
  if (source === undefined || out === undefined || extra.length > 0)
    throw new Error(examplesUsage);
  const seed = Number(values.seed);
  if (
    values.sample !== undefined &&
    (!Number.isSafeInteger(Number(values.sample)) ||
      Number(values.sample) <= 0 ||
      !Number.isSafeInteger(seed) ||
      values.limit !== undefined)
  )
    throw new Error(
      "--sample needs a positive integer and an integer seed; use either --sample or --limit",
    );
  // The seed also orders the pictures whose names are hidden.
  if (!Number.isSafeInteger(seed))
    throw new Error(`--seed needs a whole number, got ${values.seed}`);
  return {
    source,
    out,
    ground: values.ground,
    box: whole("box", values.box, 1),
    columns: whole("columns", values.columns, 1),
    rows: whole("rows", values.rows, 1),
    pixelated: values.pixelated,
    hideNames: values["hide-names"],
    match: new RegExp(values.match, "u"),
    limit:
      values.limit === undefined ? Infinity : whole("limit", values.limit, 0),
    sample: values.sample === undefined ? undefined : Number(values.sample),
    seed,
  };
}

/**
 * The pictures to prepare, of a folder's files, in the order of their
 * numbers: the PNGs whose names match, in natural order, the first `limit` of
 * them, or with `sample`, up to that many evenly spaced across them, all
 * shifted by one seeded offset. With names hidden, the order is a seeded one
 * of its own: files named in an alphabet's order would otherwise say by their
 * numbers which symbol is which.
 */
export function selectExamples(
  files: readonly string[],
  { match, limit, sample, seed, hideNames }: ExampleOptions,
): string[] {
  const sorted = files
    .filter((file) => file.toLowerCase().endsWith(".png") && match.test(file))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const random = mulberry32(seed);
  let chosen = sorted.slice(0, limit);
  if (sample !== undefined) {
    const count = Math.min(sample, sorted.length);
    const offset = random();
    chosen = Array.from(
      { length: count },
      (_, i) =>
        sorted[Math.floor(((i + offset) * sorted.length) / count)] ?? "",
    );
  }
  if (!hideNames) return chosen;
  return chosen
    .map((file) => ({ file, key: random() }))
    .sort((a, b) => a.key - b.key)
    .map(({ file }) => file);
}

/**
 * What the command says of the folder's notes: a README can say how the
 * pictures are meant to be seen, and a folder need not have one.
 */
export function readmeLine(files: readonly string[]): string {
  const readme = files.find((file) => /^readme(?:\.\w+)?$/i.test(file));
  return readme === undefined
    ? "The folder has no README."
    : `The folder has a ${readme}: it may say how the pictures are meant to be seen.`;
}

/** The number a picture is known by, with as many digits as the last's. */
export function exampleNumber(at: number, total: number): string {
  return String(at + 1).padStart(Math.max(2, String(total).length), "0");
}

/** A prepared picture, as the index lists it. */
export interface Example {
  name: string;
  file: string;
  width: number;
  height: number;
}

/**
 * index.tsv, and names.tsv when names are hidden: index.tsv then gives the
 * numbers and sizes alone.
 */
export function exampleIndex(
  examples: readonly Example[],
  hideNames: boolean,
): { index: string; names: string | undefined } {
  const index = [
    hideNames ? "number\twidth\theight" : "number\tfile\twidth\theight",
    ...examples.map(
      ({ name, file, width, height }) =>
        `${name}\t${hideNames ? "" : `${file}\t`}${String(width)}\t${String(height)}`,
    ),
  ];
  const names = [
    "number\tfile",
    ...examples.map(({ name, file }) => `${name}\t${file}`),
  ];
  return {
    index: `${index.join("\n")}\n`,
    names: hideNames ? `${names.join("\n")}\n` : undefined,
  };
}

/** A picture flattened, as PNG in base64, with its source's size. */
export interface Flattened {
  base64: string;
  width: number;
  height: number;
}

/** Runs in the page: flattens one picture, and keeps it for the sheets. */
export async function flatten({
  name,
  base64,
  ground,
  box,
  pixelated,
}: {
  name: string;
  base64: string;
  ground: string;
  box: number;
  pixelated: boolean;
}): Promise<Flattened> {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const scale = Math.min(box / bitmap.width, box / bitmap.height);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const margin = Math.round(box * 0.1);
  const canvas = new OffscreenCanvas(width + margin * 2, height + margin * 2);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D context to flatten a picture");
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
}

/** Runs in the page: one sheet of the pictures kept, with their labels. */
export async function sheet({
  names,
  columns,
  box,
  ground,
}: {
  names: readonly string[];
  columns: number;
  box: number;
  ground: string;
}): Promise<string> {
  const cell = Math.round(box * 1.2);
  const label = 34;
  const rows = Math.ceil(names.length / columns);
  const canvas = new OffscreenCanvas(columns * cell, rows * (cell + label));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D context to lay out a sheet");
  context.fillStyle = ground;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.font = "bold 24px sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (const [index, name] of names.entries()) {
    const picture = window.handExamples?.get(name);
    if (!picture) throw new Error(`No picture kept for ${name}`);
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
}

/** Runs in the page: lets go of the pictures kept for the sheets. */
export function forgetExamples(): void {
  delete window.handExamples;
}
