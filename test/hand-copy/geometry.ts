// Reads the open Inkline editor without moving the hand: where the drawing,
// its guides, its grid, and its controls are in window CSS pixels, and the
// brushes' sizes. Prints JSON, or with --table, a table to read.
//
//   node geometry.ts [--table]

import { parseArgs } from "node:util";
import { Page, windowAdvice, windowStatus } from "./support/cdp.ts";
import { editorGeometry, geometryTable } from "./support/geometry.ts";
import { showHelp } from "./support/help.ts";

await showHelp("usage: node geometry.ts [--table]");

const { values } = parseArgs({ options: { table: { type: "boolean" } } });
const page = await Page.open();
try {
  const result = await editorGeometry(page);
  const status = await windowStatus(page);
  for (const line of windowAdvice(status.warnings)) console.error(line);
  if (result)
    console.log(
      values.table
        ? geometryTable(result)
        : JSON.stringify({ ...result, ...status }, null, 2),
    );
  else {
    if (!values.table)
      console.log(JSON.stringify({ editor: null, ...status }, null, 2));
    console.error("The Inkline editor is closed.");
    process.exitCode = 1;
  }
} finally {
  page.close();
}
