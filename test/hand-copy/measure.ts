// Measures saved symbols, or a picture, in Obsidian's window, and compares
// saved symbols' weight with their examples'. See TOOLS.md for the flags.
//
//   node measure.ts <saved name>... [--against <file.png>] [--out <file>]
//   node measure.ts --pair <name>=<file.png>... [--table] [--out <file.tsv>]
//   node measure.ts --picture <file.png> [--ink light|dark]
//       [--row <y> | --column <x> | --box <x0>,<y0>,<x1>,<y1>] [--brief]
//       [--zoom <file.png>]

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Page } from "./support/cdp.ts";
import {
  briefRuns,
  compareWeights,
  measureRequest,
  measureTable,
  type Measured,
} from "./support/measure.ts";
import {
  picturePixels,
  pixelMethod,
  savedSymbols,
  type Picture,
} from "./support/pixels.ts";

const request = measureRequest(process.argv.slice(2));
const { picture, ink, against, zoom, comparing } = request;

const page = await Page.open();
try {
  const chosen = {
    ...request.selection,
    brief: request.brief,
    zoom: zoom ? 4 : undefined,
  };
  const symbols: Record<string, Measured> = picture
    ? {
        [picture]: await picturePixels(
          page,
          (await readFile(picture)).toString("base64"),
          ink,
          chosen,
        ),
      }
    : await savedSymbols(page, request.names, chosen);
  if (zoom) {
    const [symbol] = Object.values(symbols);
    if (symbol?.zoom === undefined)
      throw new Error("No zoomed picture came back");
    await mkdir(path.dirname(zoom), { recursive: true });
    await writeFile(zoom, Buffer.from(symbol.zoom, "base64"));
    delete symbol.zoom;
  }
  if (comparing) {
    const references = new Map<string, Picture>();
    for (const [name, symbol] of Object.entries(symbols)) {
      const file = against ?? request.pairs.get(name);
      if (file === undefined) throw new Error(`No example for ${name}`);
      let reference = references.get(file);
      if (reference === undefined) {
        reference = await picturePixels(
          page,
          (await readFile(file)).toString("base64"),
          ink,
        );
        references.set(file, reference);
      }
      Object.assign(symbol, compareWeights(symbol, reference));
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
  const [first] = Object.values(symbols);
  const output = request.brief
    ? first === undefined
      ? ""
      : briefRuns(first, request.local)
    : request.table
      ? measureTable(symbols, comparing, request.local)
      : JSON.stringify(record, null, 2) + "\n";
  if (request.out) await writeFile(request.out, output);
  process.stdout.write(output);
} finally {
  page.close();
}
