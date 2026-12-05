import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { Page } from "./support/cdp.ts";
import { picturePixels, pixelMethod, savedSymbols } from "./support/pixels.ts";

const args = process.argv.slice(2);
const boxAt = args.indexOf("--box");
if (
  boxAt >= 0 &&
  args.slice(boxAt + 1, boxAt + 5).length === 4 &&
  args.slice(boxAt + 1, boxAt + 5).every((arg) => /^\d+$/.test(arg))
) {
  args.splice(boxAt + 1, 4, args.slice(boxAt + 1, boxAt + 5).join(","));
}
const { values, positionals } = parseArgs({
  args,
  allowPositionals: true,
  options: {
    out: { type: "string" },
    table: { type: "boolean" },
    row: { type: "string" },
    column: { type: "string" },
    box: { type: "string" },
    picture: { type: "string" },
    ink: { type: "string" },
    against: { type: "string" },
    pair: { type: "string", multiple: true },
    brief: { type: "boolean" },
    zoom: { type: "string" },
  },
});
const symbolName = (name) => name.replace(/\.ink\.png$/i, "");
const pairs = new Map();
for (const pair of values.pair ?? []) {
  const equals = pair.indexOf("=");
  const name = symbolName(pair.slice(0, equals));
  if (equals < 1 || !name || equals === pair.length - 1 || pairs.has(name))
    throw new Error(
      "--pair needs a unique saved name and a picture: <name>=<file.png>",
    );
  pairs.set(name, pair.slice(equals + 1));
}
const names = pairs.size ? [...pairs.keys()] : positionals.map(symbolName);
const comparing = values.against !== undefined || pairs.size > 0;
if (
  Boolean(values.picture) === Boolean(names.length) ||
  (pairs.size && (positionals.length || values.against !== undefined)) ||
  (values.ink !== undefined &&
    (!(values.picture || comparing) ||
      !["light", "dark"].includes(values.ink))) ||
  (values.against && values.picture) ||
  (values.zoom && names.length > 1)
)
  throw new Error(
    "Specify saved names [--against <file.png>], --pair <name>=<file.png> [...], or --picture <file.png>; --zoom measures one image",
  );
if (values.table && /\.json$/i.test(values.out ?? ""))
  throw new Error("--table writes TSV; use a .tsv output file or omit --table");
function coordinate(text) {
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(Number(text)))
    throw new Error(`Expected a nonnegative integer coordinate, got ${text}`);
  return Number(text);
}
const selection = {
  row: values.row === undefined ? undefined : coordinate(values.row),
  column: values.column === undefined ? undefined : coordinate(values.column),
  box: values.box?.split(",").map(coordinate),
};
if (selection.box && selection.box.length !== 4)
  throw new Error("--box needs x0,y0,x1,y1");

const local = Object.keys(selection).filter(
  (key) => selection[key] !== undefined,
);
if (
  values.brief &&
  (local.length !== 1 || names.length > 1 || comparing || values.table)
)
  throw new Error(
    "--brief needs one image and one of --row, --column, or --box",
  );

function brief(symbol) {
  const runs = selection.box ? symbol.box.runs : symbol[local[0]];
  if (!runs) return "";
  return ["ink", "ground"]
    .flatMap((kind) => runs[kind].map((run) => ({ ...run, kind })))
    .sort((a, b) => a.start - b.start)
    .map(
      ({ start, end, width, kind }) =>
        [start, end, width, kind].join("\t") + "\n",
    )
    .join("");
}

function table(symbols) {
  const header = [
    "name",
    "top",
    "bottom",
    comparing ? "ink height" : "height",
    "width",
    comparing ? "picture height share" : "line share",
    "thinnest",
    "median",
    "faint share",
    ...(comparing ? ["weight ratio", "weight match", "solid"] : []),
    "weight",
    ...(comparing ? ["example weight"] : []),
    "coverage",
  ];
  const lines = [[...header, ...local].join("\t")];
  for (const [name, s] of Object.entries(symbols)) {
    lines.push(
      [
        name,
        s.inkBox?.top,
        s.inkBox?.bottom,
        s.inkHeight,
        s.inkWidth,
        s.lineShare,
        s.thinnest,
        s.median,
        s.faint,
        ...(comparing
          ? [s.weightRatio, s.weightMatch ?? "", s.solid ? "solid" : ""]
          : []),
        s.weight,
        ...(comparing ? [s.exampleWeight] : []),
        s.coverage,
        ...local.map((key) => JSON.stringify(s[key])),
      ]
        .map((v) =>
          typeof v === "number" && !Number.isInteger(v)
            ? v.toFixed(3)
            : (v ?? "–"),
        )
        .join("\t"),
    );
  }
  return lines.join("\n") + "\n";
}

const page = await Page.open();
try {
  const { picture, ink, against, zoom } = values;
  const chosen = {
    ...selection,
    brief: values.brief,
    zoom: zoom ? 4 : undefined,
  };
  const symbols = picture
    ? {
        [picture]: await picturePixels(
          page,
          (await readFile(picture)).toString("base64"),
          ink,
          chosen,
        ),
      }
    : await savedSymbols(page, names, chosen);
  if (zoom) {
    const symbol = Object.values(symbols)[0];
    await mkdir(path.dirname(zoom), { recursive: true });
    await writeFile(zoom, Buffer.from(symbol.zoom, "base64"));
    delete symbol.zoom;
  }
  const references = new Map();
  for (const [name, symbol] of Object.entries(symbols)) {
    if (!comparing) break;
    const file = against ?? pairs.get(name);
    if (!references.has(file))
      references.set(
        file,
        await picturePixels(
          page,
          (await readFile(file)).toString("base64"),
          ink,
        ),
      );
    const reference = references.get(file);
    if (reference.weight <= 0)
      throw new Error("The example has no measurable ink weight");
    const ratio = symbol.weight / reference.weight;
    symbol.exampleWeight = reference.weight;
    symbol.weightRatio = ratio;
    symbol.solid = symbol.coverage > 0.5 || reference.coverage > 0.5;
    symbol.weightMatch = symbol.solid
      ? null
      : ratio < 0.67
        ? "lighter"
        : ratio > 1.5
          ? "heavier"
          : "same";
  }
  const record = {
    units: picture ? "picture pixels" : "drawing pixels",
    method: {
      ...pixelMethod,
      ink: picture
        ? `${ink ?? "auto"} luminance relative to ground, weighted by alpha`
        : "PNG alpha",
      guides: picture
        ? undefined
        : "Active note font metrics in the PNG's line box. Baseline is 75% of image height.",
    },
    symbols,
  };
  const output = values.brief
    ? brief(Object.values(symbols)[0])
    : values.table
      ? table(symbols)
      : JSON.stringify(record, null, 2) + "\n";
  if (values.out) await writeFile(values.out, output);
  process.stdout.write(output);
} finally {
  page.close();
}
