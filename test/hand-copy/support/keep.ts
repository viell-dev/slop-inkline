// What keep.ts copies out of the disposable vault: its symbols and notes.

import { readdir } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

/**
 * The folder for the symbols, from keep.ts's arguments: the one given, or
 * /out/symbols. A second is refused, as a flag is, and not passed over.
 */
export function symbolsDir(args: readonly string[]): string {
  const {
    positionals: [outDir = "/out/symbols", stray],
  } = parseArgs({ args: [...args], allowPositionals: true });
  if (stray !== undefined)
    throw new TypeError(
      `Unexpected argument '${stray}'. keep.ts takes one folder at most`,
    );
  return outDir;
}

/** The symbols and notes under a folder, skipping hidden files and folders. */
export async function vaultFiles(dir: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await vaultFiles(file)));
    else if (entry.isFile() && /(?:\.ink\.png|\.md)$/i.test(entry.name))
      found.push(file);
  }
  return found;
}

/** Where a vault's file is kept: notes in /out/notes, symbols in `outDir`. */
export function keptAt(
  vault: string,
  file: string,
  outDir: string,
): { kind: "symbols" | "notes"; target: string } {
  const kind = /\.md$/i.test(file) ? "notes" : "symbols";
  const name = path.relative(vault, file);
  return {
    kind,
    target: path.join(kind === "notes" ? "/out/notes" : outDir, name),
  };
}
