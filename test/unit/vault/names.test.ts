import { describe, expect, it } from "vitest";
import { embedPath } from "../../../src/notes/links.ts";
import {
  chooseFolder,
  chooseName,
  chooseRename,
  embedFromLink,
  encodePath,
  inkName,
  inkNameAt,
  lastPart,
  linkedNames,
  linkFinds,
  nextNumberName,
  offeredName,
  parentPath,
  symbolStem,
} from "../../../src/vault/names.ts";

describe("lastPart", () => {
  it("gives what follows a path's last slash, or all of it", () => {
    expect(lastPart("Runes/Old/tower.ink.png")).toBe("tower.ink.png");
    expect(lastPart("tower.ink.png")).toBe("tower.ink.png");
  });
});

describe("parentPath", () => {
  it("gives a path's folder, or the vault's top", () => {
    expect(parentPath("Runes/Old/tower.ink.png")).toBe("Runes/Old");
    expect(parentPath("tower.ink.png")).toBe("");
  });
});

describe("symbolStem", () => {
  it("removes the ending in any case", () => {
    expect(symbolStem("𐎠.ink.png")).toBe("𐎠");
    expect(symbolStem("Water.INK.PNG")).toBe("Water");
    expect(symbolStem("photo.png")).toBeUndefined();
    expect(symbolStem("a.inK.png")).toBeUndefined();
  });
});

describe("inkName", () => {
  it("gives an ink's name, or another file's without its extension", () => {
    expect(inkName({ name: "a.b.ink.png", basename: "a.b.ink" })).toBe("a.b");
    expect(inkName({ name: "a.INK.PNG", basename: "a.INK" })).toBe("a");
    expect(inkName({ name: "photo.png", basename: "photo" })).toBe("photo");
  });
});

describe("inkNameAt", () => {
  it("gives the name of the ink at a path, or another file's whole name", () => {
    expect(inkNameAt("Runes/Old/tower.ink.png")).toBe("tower");
    expect(inkNameAt("tower.INK.PNG")).toBe("tower");
    expect(inkNameAt("Runes/photo.png")).toBe("photo.png");
  });
});

describe("nextNumberName", () => {
  it("starts at 001 and fills gaps", () => {
    expect(nextNumberName([])).toBe("001");
    expect(nextNumberName(["001", "002", "004"])).toBe("003");
    expect(nextNumberName(["001", "water", "2", "0003"])).toBe("004");
  });

  it("grows past three digits", () => {
    const taken = Array.from({ length: 999 }, (_, index) => String(index + 1));
    expect(nextNumberName(taken)).toBe("1000");
  });
});

describe("linkFinds", () => {
  const file = "Runes/002.ink.png";

  it("finds a file by its name from any note, in any letter case", () => {
    expect(linkFinds("002.ink.png", "Notes/a.md", file)).toBe(true);
    expect(linkFinds("002.INK.PNG", "a.md", file)).toBe(true);
    expect(linkFinds("002.ink.png", "a.md", "002.ink.png")).toBe(true);
    expect(linkFinds("003.ink.png", "a.md", file)).toBe(false);
    expect(linkFinds("02.ink.png", "a.md", file)).toBe(false);
    // Obsidian looks for 002.ink.md there.
    expect(linkFinds("002.ink", "a.md", file)).toBe(false);
    expect(linkFinds("", "Runes/002.ink.png", file)).toBe(false);
  });

  it("finds a file by any end of its path, even within a folder's name", () => {
    expect(linkFinds("Runes/002.ink.png", "Notes/a.md", file)).toBe(true);
    expect(linkFinds("runes/002.ink.png", "a.md", file)).toBe(true);
    expect(linkFinds("nes/002.ink.png", "a.md", file)).toBe(true);
    expect(linkFinds("Runes/002.ink.png", "a.md", `Old/${file}`)).toBe(true);
    expect(linkFinds("Old/002.ink.png", "a.md", file)).toBe(false);
    expect(linkFinds("Old/Runes/002.ink.png", "a.md", file)).toBe(false);
  });

  it("reads a leading slash as the vault's top", () => {
    expect(linkFinds("/Runes/002.ink.png", "Notes/a.md", file)).toBe(true);
    expect(linkFinds("/Runes/002.ink.png", "a.md", `Old/${file}`)).toBe(false);
    expect(linkFinds("/002.ink.png", "a.md", file)).toBe(false);
    expect(linkFinds("/002.ink.png", "a.md", "002.ink.png")).toBe(true);
  });

  it("follows ./ and ../ from the note's folder", () => {
    expect(linkFinds("./002.ink.png", "Runes/a.md", file)).toBe(true);
    expect(linkFinds("./002.ink.png", "a.md", file)).toBe(true);
    expect(linkFinds("./002.ink.png", "Notes/a.md", file)).toBe(false);
    expect(linkFinds("./002.ink.png", "Notes/a.md", `Notes/${file}`)).toBe(
      false,
    );
    // What is left is still an end of a path.
    expect(
      linkFinds("./002.ink.png", "Notes/a.md", "X/Notes/002.ink.png"),
    ).toBe(true);
    expect(linkFinds("../Runes/002.ink.png", "Notes/a.md", file)).toBe(true);
    expect(linkFinds("./../Runes/002.ink.png", "Notes/a.md", file)).toBe(true);
    expect(linkFinds("../Runes/002.ink.png", "Notes/Deep/a.md", file)).toBe(
      false,
    );
    expect(linkFinds("../../Runes/002.ink.png", "Notes/Deep/a.md", file)).toBe(
      true,
    );
    // Past the vault's top stays at the top.
    expect(linkFinds("../../002.ink.png", "a.md", file)).toBe(true);
  });

  it("leaves an address of a file outside the vault", () => {
    expect(linkFinds("file:///Runes/002.ink.png", "a.md", file)).toBe(false);
  });
});

describe("linkedNames", () => {
  it("lists the symbols a folder would have that unresolved links name", () => {
    const unresolved = {
      "Notes/a.md": { "002.ink.png": 1, "Missing.md": 2, "photo.png": 1 },
      "Notes/b.md": { "Other/005.ink.png": 1, "../Runes/007.INK.PNG": 1 },
      "c.md": { "Runes/tower.ink.png": 1 },
    };
    expect(linkedNames(unresolved, "Runes")).toEqual(["002", "007", "tower"]);
    expect(linkedNames(unresolved, "Other")).toEqual(["002", "005"]);
    expect(linkedNames(unresolved, "")).toEqual(["002"]);
    expect(linkedNames({}, "Runes")).toEqual([]);
  });

  it("makes the next number pass over them", () => {
    const taken = ["001", ...linkedNames({ "a.md": { "002.ink.png": 1 } }, "")];
    expect(nextNumberName(taken)).toBe("003");
  });
});

describe("embedFromLink", () => {
  it("embeds a wiki link and drops its alias", () => {
    expect(embedFromLink("[[001.ink.png]]")).toBe("![[001.ink.png]]");
    expect(embedFromLink("[[a/001.ink.png|001]]")).toBe("![[a/001.ink.png]]");
  });

  it("embeds a Markdown link and drops its text, which Obsidian reads as a width", () => {
    expect(embedFromLink("[001](001.ink.png)")).toBe("![](001.ink.png)");
    expect(embedFromLink("[x](a%20b/001.ink.png)")).toBe(
      "![](a%20b/001.ink.png)",
    );
  });

  it("keeps an embed it is given", () => {
    expect(embedFromLink("![[001.ink.png]]")).toBe("![[001.ink.png]]");
  });

  it("writes a % that starts no escape as one, which Obsidian leaves bare", () => {
    expect(embedFromLink("[](sun%2050%.ink.png)")).toBe(
      "![](sun%2050%25.ink.png)",
    );
    expect(embedFromLink("[](b%%.ink.png)")).toBe("![](b%25%25.ink.png)");
    expect(embedFromLink("[](a%2.ink.png)")).toBe("![](a%252.ink.png)");
    // One that does start an escape is left for the caller to check.
    expect(embedFromLink("[](x%41.ink.png)")).toBe("![](x%41.ink.png)");
    // Wiki links take no escapes.
    expect(embedFromLink("[[sun 50%.ink.png]]")).toBe("![[sun 50%.ink.png]]");
  });
});

describe("encodePath", () => {
  it("reads back as the path, whatever its names hold", () => {
    const paths = [
      "Glyphs/x%41.ink.png",
      "Glyphs/jix%41&y.ink.png",
      "sun (big) 50%.ink.png",
      "a)b/c(d.ink.png",
      "half)moon.ink.png",
      "a+b,c;d=e@f$g.ink.png",
      "Glyphs 塔/ᚠ 1.ink.png",
    ];
    for (const path of paths) {
      const encoded = encodePath(path);
      expect(embedPath(`![](${encoded})`)).toBe(path);
      expect(encoded).not.toMatch(/[ ()<>]/);
    }
    expect(encodePath("Glyphs/x%41.ink.png")).toBe("Glyphs/x%2541.ink.png");
    expect(encodePath("Glyphs/jix%41&y.ink.png")).toBe(
      "Glyphs/jix%2541&y.ink.png",
    );
  });
});

describe("chooseName", () => {
  it("keeps a name in any script, without what a file name cannot hold", () => {
    expect(chooseName("tower")).toEqual({ kind: "name", name: "tower" });
    expect(chooseName("ᚠᚢ 塔")).toEqual({ kind: "name", name: "ᚠᚢ 塔" });
    expect(chooseName("gate?")).toEqual({ kind: "name", name: "gate" });
    expect(chooseName('a*b"c\\d/e<f>g:h|i#j^k[l]m')).toEqual({
      kind: "name",
      name: "abcdefghijklm",
    });
    expect(chooseName("tab\there")).toEqual({ kind: "name", name: "tabhere" });
  });

  it("drops space around a name, dots before it, and dots after it", () => {
    expect(chooseName("  the gate  ")).toEqual({
      kind: "name",
      name: "the gate",
    });
    expect(chooseName(".hidden")).toEqual({ kind: "name", name: "hidden" });
    expect(chooseName("door. . ")).toEqual({ kind: "name", name: "door" });
  });

  it("takes a number for an empty name, or one with nothing left", () => {
    expect(chooseName("")).toEqual({ kind: "number" });
    expect(chooseName("   ")).toEqual({ kind: "number" });
    expect(chooseName("???")).toEqual({ kind: "number" });
  });

  it("keeps a name as Obsidian stores it, without invisible characters", () => {
    const char = (code: number) => String.fromCharCode(code);
    // A decomposed letter is composed, as Obsidian composes file names.
    expect(chooseName(`cafe${char(0x301)}`)).toEqual({
      kind: "name",
      name: `caf${char(0xe9)}`,
    });
    // A no-break space is a plain one.
    expect(chooseName(`the${char(0xa0)}gate`)).toEqual({
      kind: "name",
      name: "the gate",
    });
    expect(chooseName(`door.${char(0x202f)}.`)).toEqual({
      kind: "name",
      name: "door",
    });
    // An invisible space, or a control that reorders text, would hide or
    // fake a name; so would a control character.
    expect(chooseName(char(0x200b))).toEqual({ kind: "number" });
    const left = [0x200b, 0x2060, 0x2062, 0xfeff, 0xfffa, 0x202e, 0x2067, 0x85];
    for (const code of left) {
      expect(chooseName(`ga${char(code)}te`)).toEqual({
        kind: "name",
        name: "gate",
      });
    }
  });

  it("keeps the joiners and marks that spell or show a name", () => {
    const text = (...codes: number[]) => String.fromCodePoint(...codes);
    const names = [
      // Three faces joined into one emoji.
      text(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467),
      // A Persian word whose two parts a non-joiner keeps apart.
      text(0x645, 0x6cc, 0x200c, 0x62e, 0x648, 0x627, 0x647, 0x645),
      // A Devanagari half-form, which the joiner asks for.
      text(0x915, 0x94d, 0x200d, 0x937),
      // Latin and Arabic, with the marks that set their order.
      text(0x61, 0x200f, 0x627, 0x61c, 0x628),
    ];
    for (const name of names) {
      expect(chooseName(name)).toEqual({ kind: "name", name });
    }
    // Joiners alone still name nothing.
    expect(chooseName(text(0x200d, 0x200c))).toEqual({ kind: "number" });
  });

  it("refuses device names and names too long for a file", () => {
    for (const name of ["CON", "nul", "Com1", "LPT9"]) {
      expect(chooseName(name).kind).toBe("refused");
    }
    expect(chooseName("CONSOLE")).toEqual({ kind: "name", name: "CONSOLE" });
    // Windows reads a name before a dot as the device too.
    expect(chooseName("CON.txt").kind).toBe("refused");
    expect(chooseName("CONSOLE.txt").kind).toBe("name");
    // Windows reads the superscripts ¹, ², and ³ as a port's digit.
    for (const port of ["COM", "com", "LPT", "Lpt"]) {
      for (const digit of ["¹", "²", "³"]) {
        expect(chooseName(`${port}${digit}`).kind).toBe("refused");
        expect(chooseName(`${port}${digit}.txt`).kind).toBe("refused");
      }
    }
    // Ports past 9, other superscripts, and longer names are files.
    for (const name of ["COM10", "COM¹a", "COM¹0", "LPT⁴", "LPT0"]) {
      expect(chooseName(name)).toEqual({ kind: "name", name });
    }
    // 247 bytes and .ink.png fit; one more byte does not.
    expect(chooseName("a".repeat(247)).kind).toBe("name");
    expect(chooseName("a".repeat(248)).kind).toBe("refused");
    // Three bytes each in UTF-8.
    expect(chooseName("塔".repeat(83)).kind).toBe("refused");
  });
});

describe("chooseRename", () => {
  it("keeps a file's own name, which chooseName would change or refuse", () => {
    // A file named elsewhere with spaces around its name too.
    for (const own of ["a#1", "door.", "con", "tower", " gate "]) {
      expect(chooseRename(own, own)).toEqual({ kind: "name", name: own });
      expect(chooseRename(` ${own} `, own)).toEqual({
        kind: "name",
        name: own,
      });
    }
    // Decomposed in the file or the field, it is the same name, as the file
    // has it.
    const decomposed = `cafe${String.fromCharCode(0x301)}`;
    expect(chooseRename(`caf${String.fromCharCode(0xe9)}`, decomposed)).toEqual(
      {
        kind: "name",
        name: decomposed,
      },
    );
  });

  it("reads any other name as chooseName does", () => {
    expect(chooseRename("", "a#1")).toEqual({ kind: "number" });
    expect(chooseRename("a#2", "a#1")).toEqual({ kind: "name", name: "a2" });
    expect(chooseRename("con", "")).toEqual(chooseName("con"));
    expect(chooseRename("CON", "con").kind).toBe("refused");
    // A file named elsewhere for a port keeps its name, but takes no other.
    expect(chooseRename("COM¹", "COM¹")).toEqual({
      kind: "name",
      name: "COM¹",
    });
    expect(chooseRename("COM²", "COM¹").kind).toBe("refused");
  });
});

describe("chooseFolder", () => {
  it("keeps Obsidian's place for an empty folder", () => {
    expect(chooseFolder("")).toEqual({ folder: "" });
    expect(chooseFolder("  /  ")).toEqual({ folder: "" });
  });

  it("names folders inside the vault, without slashes around them", () => {
    expect(chooseFolder("Symbols")).toEqual({ folder: "Symbols" });
    expect(chooseFolder(" /Notes//Symbols/ ")).toEqual({
      folder: "Notes/Symbols",
    });
    expect(chooseFolder("Écriture/Signes")).toEqual({
      folder: "Écriture/Signes",
    });
    // A no-break space is a plain one, as Obsidian stores a name, and a
    // backslash a slash, as Obsidian reads a path.
    expect(chooseFolder("My signs")).toEqual({ folder: "My signs" });
    expect(chooseFolder("Conlang\\Signs")).toEqual({
      folder: "Conlang/Signs",
    });
  });

  it("refuses folders that leave or hide from the vault, or break a name", () => {
    for (const typed of [
      "..",
      "Notes/../..",
      "./Symbols",
      ".hidden",
      "Notes/.trash",
      "‍",
      "Notes/‎",
      "Sym:bols",
      "Sym#bols",
      "Sym[bols]",
      "Notes/con",
      "LPT1.signs",
      "COM¹",
      "Notes/lpt³",
      "LPT².signs",
      "Signs.",
      "Notes/ Signs",
      "Sym\u0007bols",
      "Sym​bols",
      "x".repeat(256),
    ]) {
      expect(chooseFolder(typed)).toHaveProperty("reason");
    }
  });
});

describe("offeredName", () => {
  it("offers the name typed when no ink has it", () => {
    expect(offeredName("moon", ["tower", "gate"])).toBe("moon");
    expect(offeredName("𐎠", [])).toBe("𐎠");
    expect(offeredName("שער", ["tower"])).toBe("שער");
    expect(offeredName("007", ["001"])).toBe("007");
    expect(offeredName("tower-2", ["tower"])).toBe("tower-2");
  });

  it("offers nothing for a name an ink has, in any letter case", () => {
    expect(offeredName("moon", ["moon"])).toBeUndefined();
    expect(offeredName("Moon", ["moon"])).toBeUndefined();
    expect(offeredName("moon", ["MOON"])).toBeUndefined();
    expect(offeredName("Éa", ["éa"])).toBeUndefined();
    // Composed as Obsidian stores names, either way it was typed.
    expect(offeredName("e\u0301a", ["\u00e9a"])).toBeUndefined();
    expect(offeredName("\u00e9a", ["e\u0301a"])).toBeUndefined();
  });

  it("offers the composed form of a name typed decomposed", () => {
    expect(offeredName("e\u0301a", [])).toBe("\u00e9a");
  });

  it("offers nothing for no name, or one with a space", () => {
    expect(offeredName("", [])).toBeUndefined();
    expect(offeredName("tower two", [])).toBeUndefined();
    expect(offeredName("moon ", [])).toBeUndefined();
    expect(offeredName(" moon", [])).toBeUndefined();
    expect(offeredName("a\u00a0b", [])).toBeUndefined();
    expect(offeredName("a\tb", [])).toBeUndefined();
  });

  it("offers nothing for text that is not a name as it stands", () => {
    // A name would drop these characters, or the dots, or refuse it, so
    // that the ink would not have the name the offer says.
    for (const typed of [
      "a:b",
      "a*",
      "a#b",
      "a|b",
      ".hidden",
      "moon.",
      "a\u200bb",
      "con",
      "LPT1",
      "\u200d",
      "x".repeat(250),
    ]) {
      expect(offeredName(typed, []), typed).toBeUndefined();
    }
  });
});
