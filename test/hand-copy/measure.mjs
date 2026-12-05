import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { Page } from "./cdp.mjs";
import { picturePixels, pixelMethod, savedSymbols } from "./pixels.mjs";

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
    zoom: { type: "string" },
  },
});
if (
  Boolean(values.picture) === Boolean(positionals.length) ||
  (values.ink !== undefined &&
    (!(values.picture || values.against) ||
      !["light", "dark"].includes(values.ink))) ||
  (values.against && values.picture) ||
  (values.zoom && positionals.length > 1)
)
  throw new Error(
    "Specify symbol names [--against <file.png>], or --picture <file.png>; --zoom measures one image",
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

function table(symbols) {
  const local = Object.keys(selection).filter(
    (key) => selection[key] !== undefined,
  );
  const header =
    "name\ttop\tbottom\theight\twidth\tline share\tthinnest\tmedian\tfaint share\tweight\tcoverage";
  const comparison = values.against
    ? ["example weight", "weight ratio", "weight match"]
    : [];
  const lines = [[header, ...comparison, ...local].join("\t")];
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
        s.weight,
        s.coverage,
        ...(values.against
          ? [s.exampleWeight, s.weightRatio, s.weightMatch]
          : []),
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
  const chosen = { ...selection, zoom: zoom ? 4 : undefined };
  const symbols = picture
    ? {
        [picture]: await picturePixels(
          page,
          (await readFile(picture)).toString("base64"),
          ink,
          chosen,
        ),
      }
    : await savedSymbols(
        page,
        positionals.map((name) => name.replace(/\.ink\.png$/i, "")),
        chosen,
      );
  if (zoom) {
    const symbol = Object.values(symbols)[0];
    await writeFile(zoom, Buffer.from(symbol.zoom, "base64"));
    delete symbol.zoom;
  }
  if (against) {
    const reference = await picturePixels(
      page,
      (await readFile(against)).toString("base64"),
      ink,
    );
    if (reference.weight <= 0)
      throw new Error("The example has no measurable ink weight");
    for (const symbol of Object.values(symbols)) {
      const ratio = symbol.weight / reference.weight;
      symbol.exampleWeight = reference.weight;
      symbol.weightRatio = ratio;
      symbol.weightMatch =
        ratio < 0.67 ? "lighter" : ratio > 1.5 ? "heavier" : "same";
    }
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
  const output = values.table
    ? table(symbols)
    : JSON.stringify(record, null, 2) + "\n";
  if (values.out) await writeFile(values.out, output);
  process.stdout.write(output);
} finally {
  page.close();
}
