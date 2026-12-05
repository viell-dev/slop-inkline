// Copies saved symbols and notes before the disposable vault goes away.
//
//   node keep.ts [<out dir>]        (default /out/symbols)
//
// Notes go to /out/notes, whatever folder is given, keeping their paths in
// the vault, as do the symbols in theirs.

import { cp, mkdir } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { Page } from "./support/cdp.ts";
import { showHelp } from "./support/help.ts";
import { keptAt, vaultFiles } from "./support/keep.ts";

await showHelp("usage: node keep.ts [<out dir>]");

const {
  positionals: [outDir = "/out/symbols"],
} = parseArgs({ args: process.argv.slice(2), allowPositionals: true });

const page = await Page.open();
let vault: string;
try {
  vault = await page.evaluate(() => window.app.vault.adapter.getBasePath());
} finally {
  page.close();
}

const counts = { symbols: 0, notes: 0 };
for (const file of await vaultFiles(vault)) {
  const { kind, target } = keptAt(vault, file, outDir);
  await mkdir(path.dirname(target), { recursive: true });
  await cp(file, target);
  counts[kind]++;
}
console.log(
  `Copied ${String(counts.symbols)} symbols and ${String(counts.notes)} notes.`,
);
