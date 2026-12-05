// Copies saved symbols and notes before the disposable vault goes away.
//
//   node keep.mjs [<out dir>]        (default /out/symbols)
//
import { cp, mkdir, readdir } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { Page } from "./support/cdp.ts";

const outDir = process.argv[2] ?? "/out/symbols";

const filesIn = async (dir) => {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const file = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await filesIn(file)));
    else if (entry.isFile() && /(?:\.ink\.png|\.md)$/i.test(entry.name))
      found.push(file);
  }
  return found;
};

const page = await Page.open();
let vault;
try {
  vault = await page.evaluate("app.vault.adapter.getBasePath()");
} finally {
  page.close();
}

const counts = { symbols: 0, notes: 0 };
for (const file of await filesIn(vault)) {
  const name = relative(vault, file);
  const kind = /\.md$/i.test(file) ? "notes" : "symbols";
  const target = join(kind === "notes" ? "/out/notes" : outDir, name);
  await mkdir(dirname(target), { recursive: true });
  await cp(file, target);
  counts[kind]++;
}
console.log(`Copied ${counts.symbols} symbols and ${counts.notes} notes.`);
