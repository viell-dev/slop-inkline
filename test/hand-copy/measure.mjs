import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { Page } from "./cdp.mjs";
import { picturePixels, pixelMethod, savedSymbols } from "./pixels.mjs";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: "string" },
    table: { type: "boolean" },
    row: { type: "string" },
    column: { type: "string" },
    box: { type: "string" },
    picture: { type: "string" },
    ink: { type: "string" },
  },
});
if (
  Boolean(values.picture) === Boolean(positionals.length) ||
  (values.ink !== undefined &&
    (!values.picture || !["light", "dark"].includes(values.ink)))
)
  throw new Error(
    "Specify symbol names, or --picture <file.png> [--ink light|dark]",
  );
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
  const lines = [[header, ...local].join("\t")];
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
  const { picture, ink = "light" } = values;
  const symbols = picture
    ? {
        [picture]: await picturePixels(
          page,
          (await readFile(picture)).toString("base64"),
          ink,
          selection,
        ),
      }
    : await savedSymbols(
        page,
        positionals.map((name) => name.replace(/\.ink\.png$/i, "")),
        selection,
      );
  const record = {
    units: picture ? "picture pixels" : "drawing pixels",
    method: {
      ...pixelMethod,
      ink: picture ? `${ink} luminance weighted by alpha` : "PNG alpha",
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
