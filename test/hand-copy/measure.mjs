import { writeFile } from "node:fs/promises";
import { Page } from "./cdp.mjs";
import { pixelMethod, savedSymbols } from "./pixels.mjs";

const args = process.argv.slice(2);
const at = args.indexOf("--out");
const names = (at < 0 ? args : args.slice(0, at)).map((name) =>
  name.replace(/\.ink\.png$/i, ""),
);
const out = at < 0 ? undefined : args[at + 1];
if (!names.length || (at >= 0 && (!out || at !== args.length - 2)))
  throw new Error("Usage: node measure.mjs <name> [<name> ...] [--out <file>]");

const page = await Page.open();
try {
  const json =
    JSON.stringify(
      {
        units: "drawing pixels",
        method: {
          ...pixelMethod,
          ink: "PNG alpha",
          guides:
            "Active note font metrics in the PNG's line box. Baseline is 75% of image height.",
        },
        symbols: await savedSymbols(page, names),
      },
      null,
      2,
    ) + "\n";
  if (out) await writeFile(out, json);
  process.stdout.write(json);
} finally {
  page.close();
}
