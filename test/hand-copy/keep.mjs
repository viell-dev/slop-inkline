// Copies every symbol saved in the session's vault to a folder under /out,
// so that the copies outlive the session.
//
//   node keep.mjs [<out dir>]        (default /out/symbols)
//
// Prints the copied files, one a line, relative to the vault.
import { cp, mkdir, readdir } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { Page } from "./cdp.mjs";

const outDir = process.argv[2] ?? "/out/symbols";

const symbolFiles = async (dir) => {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await symbolFiles(path)));
    else if (entry.name.endsWith(".ink.png")) found.push(path);
  }
  return found;
};

const page = await Page.open();
const vault = await page.evaluate("app.vault.adapter.getBasePath()");
await page.close();

for (const file of await symbolFiles(vault)) {
  const name = relative(vault, file);
  const target = join(outDir, name);
  await mkdir(dirname(target), { recursive: true });
  await cp(file, target);
  console.log(name);
}
