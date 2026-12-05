import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  keptAt,
  symbolsDir,
  vaultFiles,
} from "../../hand-copy/support/keep.ts";

describe("vaultFiles", () => {
  let dir: string | undefined;
  afterEach(async () => {
    if (dir !== undefined) await rm(dir, { recursive: true, force: true });
  });

  it("finds symbols and notes at any depth, but nothing hidden", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "hand-copy-vault-"));
    for (const folder of ["Symbols", ".obsidian"])
      await mkdir(path.join(dir, folder));
    for (const file of [
      "Note.md",
      "picture.png",
      "Symbols/a.ink.png",
      "Symbols/B.INK.PNG",
      ".obsidian/x.md",
      ".hidden.md",
    ])
      await writeFile(path.join(dir, file), "");
    const found = (await vaultFiles(dir)).map((file) =>
      path
        .relative(dir ?? "", file)
        .split(path.sep)
        .join("/"),
    );
    expect(found.sort()).toEqual([
      "Note.md",
      "Symbols/B.INK.PNG",
      "Symbols/a.ink.png",
    ]);
  });
});

describe("keptAt", () => {
  it("keeps symbols in the folder given and notes in /out/notes", () => {
    const vault = path.join("vault");
    expect(
      keptAt(vault, path.join(vault, "Symbols", "a.ink.png"), "/out/kept"),
    ).toEqual({
      kind: "symbols",
      target: path.join("/out/kept", "Symbols", "a.ink.png"),
    });
    expect(keptAt(vault, path.join(vault, "Note.MD"), "/out/kept")).toEqual({
      kind: "notes",
      target: path.join("/out/notes", "Note.MD"),
    });
  });
});

describe("symbolsDir", () => {
  it("takes the folder given, or /out/symbols", () => {
    expect(symbolsDir([])).toBe("/out/symbols");
    expect(symbolsDir(["/out/kept"])).toBe("/out/kept");
  });

  it("refuses a second folder, and a flag", () => {
    expect(() => symbolsDir(["/out/one", "/out/two"])).toThrow(
      "Unexpected argument '/out/two'. keep.ts takes one folder at most",
    );
    expect(() => symbolsDir(["--force"])).toThrow("Unknown option '--force'");
  });
});
