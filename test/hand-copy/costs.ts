// Counts what each labelled symbol cost the hand, from its log, as TSV.
//
// The log defaults to /out/hand-log.jsonl. --out and --attempts each also
// write the TSV to that file.

import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { showHelp } from "./support/help.ts";
import { costsTable, countCosts, parseLog } from "./support/log.ts";

await showHelp(
  "usage: node costs.ts [--log <file>] [--out <file.tsv>] [--attempts <file.tsv>]",
);

const { values } = parseArgs({
  options: {
    log: { type: "string", default: "/out/hand-log.jsonl" },
    out: { type: "string" },
    attempts: { type: "string" },
  },
});
const tsv = costsTable(
  countCosts(parseLog(await readFile(values.log, "utf8"))),
);
for (const file of new Set([values.out, values.attempts]))
  if (file) await writeFile(file, tsv);
process.stdout.write(tsv);
