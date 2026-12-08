import { describe, expect, it } from "vitest";
import type { NameChoice } from "../../../src/notes/names.ts";
import {
  chosen,
  claimName,
  claimNameInVault,
  nameTaken,
  symbolPathIn,
  type SymbolPlaces,
} from "../../../src/notes/symbol-paths.ts";
import { parentPath } from "../../../src/notes/vault.ts";

/**
 * A vault holding `paths`, files and folders alike, with the folders they are
 * in, and the links Obsidian cannot resolve that `unresolved` gives, by note.
 * `hidden` are paths the vault has but does not list in their folder, as a
 * file just made can be until Obsidian has read it.
 */
function placesOf(
  paths: readonly string[],
  unresolved: Record<string, Record<string, number>> = {},
  hidden: readonly string[] = [],
): SymbolPlaces {
  const listed = new Set<string>();
  for (const path of paths) {
    for (let at = path; at !== ""; at = parentPath(at)) listed.add(at);
  }
  const folders = new Set(["", ...[...listed].map((path) => parentPath(path))]);
  return {
    app: {
      vault: {
        getFolderByPath: (path) => {
          const folder = path === "/" ? "" : path;
          if (!folders.has(folder)) return null;
          return {
            children: [...listed]
              .filter((child) => parentPath(child) === folder)
              .map((child) => ({
                name: child.slice(child.lastIndexOf("/") + 1),
                path: child,
              })),
          };
        },
        getAbstractFileByPath: (path) =>
          listed.has(path) || hidden.includes(path) ? { path } : null,
      },
      metadataCache: { unresolvedLinks: unresolved },
    },
    pathIn: (folder, name) => (folder === "" ? name : `${folder}/${name}`),
  };
}

describe("chosen", () => {
  it("keeps a symbol's own name typed again, composed or not", () => {
    expect(chosen(" Ka ", { name: "Ka.ink.png" })).toEqual({
      kind: "name",
      name: "Ka",
    });
    // The file's name with its accent apart, typed with it composed.
    const decomposed = "Ka\u0301";
    expect(chosen("K\u00e1", { name: `${decomposed}.ink.png` })).toEqual({
      kind: "name",
      name: decomposed,
    });
  });

  it("gives a new name, or a number for nothing typed", () => {
    expect(chosen("Ki", { name: "Ka.ink.png" })).toEqual({
      kind: "name",
      name: "Ki",
    });
    expect(chosen("  ")).toEqual({ kind: "number" });
    expect(chosen("", { name: "001.ink.png" })).toEqual({ kind: "number" });
  });

  it("throws with the reason a name cannot be one", () => {
    expect(() => chosen("aux")).toThrow(
      "aux is a name Windows keeps for itself",
    );
    expect(() => chosen("a".repeat(300), { name: "Ka.ink.png" })).toThrow(
      "the name is too long for a file",
    );
  });
});

describe("nameTaken and claimName", () => {
  const places = placesOf([
    "dir/Ka.ink.png",
    "dir/Ki.ink.png/x.md",
    "Ko.ink.png",
  ]);

  it("find a name in any letter case, a folder's included", () => {
    expect(nameTaken(places, "dir", "ka")).toBe(true);
    expect(nameTaken(places, "dir", "KI")).toBe(true);
    expect(nameTaken(places, "dir", "Ko")).toBe(false);
    expect(nameTaken(places, "", "ko")).toBe(true);
    expect(nameTaken(places, "elsewhere", "Ka")).toBe(false);
  });

  it("leave a symbol its own name, in any letter case", () => {
    const own = { path: "dir/Ka.ink.png", name: "Ka.ink.png" };
    expect(nameTaken(places, "dir", "KA", own)).toBe(false);
    expect(() => {
      claimName(places, "dir", "kA", own);
    }).not.toThrow();
    const other = { path: "dir/Ki.ink.png", name: "Ki.ink.png" };
    expect(nameTaken(places, "dir", "Ka", other)).toBe(true);
  });

  it("say which folder already has the name", () => {
    expect(() => {
      claimName(places, "dir", "KA");
    }).toThrow("dir already has an ink named KA");
    expect(() => {
      claimName(places, "", "Ko");
    }).toThrow("the vault's top folder already has an ink named Ko");
  });
});

describe("claimNameInVault", () => {
  const file = (path: string) => ({
    path,
    name: path.slice(path.lastIndexOf("/") + 1),
  });
  const files = [
    file("Glyphs/moon.ink.png"),
    file("Glyphs/Old/éa.ink.png"),
    file("sun.ink.png"),
    file("star.md"),
    file("Notes/star.png"),
  ];

  it("refuses a name an ink in any folder has, saying where", () => {
    expect(() => {
      claimNameInVault(files, "moon");
    }).toThrow("Glyphs already has an ink named moon");
    expect(() => {
      claimNameInVault(files, "SUN");
    }).toThrow("the vault's top folder already has an ink named sun");
  });

  it("compares names in any letter case and composition", () => {
    expect(() => {
      claimNameInVault(files, "Éa");
    }).toThrow("Glyphs/Old already has an ink named éa");
    expect(() => {
      claimNameInVault(files, "éa");
    }).toThrow("Glyphs/Old already has an ink named");
  });

  it("allows a name only other files have, or the save's own file", () => {
    expect(() => {
      claimNameInVault(files, "star");
    }).not.toThrow();
    expect(() => {
      claimNameInVault(files, "moon", "Glyphs/moon.ink.png");
    }).not.toThrow();
  });
});

describe("symbolPathIn", () => {
  it("gives a name its path, unless the folder has it", () => {
    const places = placesOf(["dir/Ka.ink.png"]);
    expect(symbolPathIn(places, "dir", { kind: "name", name: "Ki" })).toBe(
      "dir/Ki.ink.png",
    );
    expect(symbolPathIn(places, "", { kind: "name", name: "Ka" })).toBe(
      "Ka.ink.png",
    );
    expect(() =>
      symbolPathIn(places, "dir", { kind: "name", name: "ka" }),
    ).toThrow("dir already has an ink named ka");
  });

  it("gives the lowest number no symbol in the folder has", () => {
    const number: NameChoice = { kind: "number" };
    expect(symbolPathIn(placesOf([]), "", number)).toBe("001.ink.png");
    const places = placesOf([
      "dir/001.ink.png",
      "dir/003.ink.png",
      "dir/Ka.ink.png",
      // Neither is a symbol, so neither takes a number.
      "dir/002.png",
      "dir/002",
    ]);
    expect(symbolPathIn(places, "dir", number)).toBe("dir/002.ink.png");
    // A folder named as a symbol takes its number.
    const folder = placesOf(["dir/001.ink.png/x.md"]);
    expect(symbolPathIn(folder, "dir", number)).toBe("dir/002.ink.png");
  });

  it("skips a number that a link Obsidian cannot resolve gives there", () => {
    const places = placesOf(["dir/001.ink.png", "Notes/a.md"], {
      // The links of a note that still embeds deleted symbols.
      "Notes/a.md": {
        "dir/002.ink.png": 1,
        "../dir/003.ink.png": 1,
        "elsewhere/004.ink.png": 1,
      },
    });
    expect(symbolPathIn(places, "dir", { kind: "number" })).toBe(
      "dir/004.ink.png",
    );
  });

  it("skips a path the vault has without listing it", () => {
    const places = placesOf(["dir/001.ink.png"], {}, ["dir/002.ink.png"]);
    expect(symbolPathIn(places, "dir", { kind: "number" })).toBe(
      "dir/003.ink.png",
    );
  });
});
