import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { fileHashes } from "../../hand-copy/support/environment.ts";

describe("fileHashes", () => {
  let dir: string | undefined;
  afterEach(async () => {
    if (dir !== undefined) await rm(dir, { recursive: true, force: true });
  });

  it("hashes every file, in folders too, by its path with forward slashes", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "hand-copy-hashes-"));
    await writeFile(path.join(dir, "main.js"), "");
    await mkdir(path.join(dir, "data"));
    await writeFile(path.join(dir, "data", "b.json"), "abc");
    expect(await fileHashes(dir)).toEqual({
      "data/b.json":
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
      "main.js":
        "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    });
  });
});
