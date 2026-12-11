// Finding a symbol by pieces of what was typed, in any order (#644): the rules
// and limits of a match, how matches rank, and which letters show as matched.

import { describe, expect, it } from "vitest";
import {
  findText,
  matchPieces,
  preparePieces,
  rankSymbols,
  searchableName,
  searchableText,
  spansWithin,
  textQuery,
  textSpans,
  type PieceMatch,
} from "../../../src/vault/search.ts";
import { expectLinear } from "../../support/linear.ts";
import { adversarial, syntheticVault } from "./pieces-vault.ts";

/** How `typed` matches a symbol named `name` with these values, if it does. */
function match(
  typed: string,
  name: string,
  translation: readonly string[] = [],
  reading: readonly string[] = [],
): PieceMatch | undefined {
  const query = textQuery(typed);
  const wanted = query && preparePieces(query);
  return (
    wanted &&
    matchPieces(
      wanted,
      searchableName(name),
      searchableText({ reading, translation }),
    )
  );
}

/** The parts of `text` that `spans` of its key cover, as text. */
function shown(
  text: string,
  spans: readonly (readonly [number, number])[],
): string[] {
  return textSpans(
    text,
    spans.map(([a, b]) => [a, b]),
    false,
  ).map(([start, end]) => text.slice(start, end));
}

const san = ["Singular Abstract Noun Marker"];

describe("matching by pieces", () => {
  it.each([
    ["nounsing", ["Sing", "Noun"], 2, 2, 0],
    ["singnoun", ["Sing", "Noun"], 2, 2, 0],
    ["abnoun", ["Ab", "Noun"], 2, 2, 0],
    ["sannoun", ["Noun"], 2, 2, 1],
    ["bstrnoun", ["bstr", "Noun"], 2, 1, 0],
  ])("finds san by %s", (typed, inValue, count, starts, inName) => {
    const found = match(typed, "san", san);
    expect(found).toMatchObject({ pieces: count, starts, inName });
    expect(found?.found?.value).toBe(san[0]);
    expect(found?.found?.field).toBe("translation");
    // The matched letters, in the order they come in the value.
    expect(shown(san[0] ?? "", found?.found?.spans ?? [])).toEqual(inValue);
  });

  it("shows the pieces in the name apart from those in the value", () => {
    const found = match("sannoun", "san", san);
    expect(found?.name).toEqual([[0, 3]]);
    expect(found?.found?.spans).toEqual([[18, 22]]);
  });

  it("finds a symbol by pieces of its name alone, with no value", () => {
    const found = match("gatetow", "tower gate");
    expect(found).toMatchObject({ pieces: 2, starts: 2, inName: 2 });
    expect(found?.found).toBeUndefined();
    expect(shown("tower gate", found?.name ?? [])).toEqual(["tow", "gate"]);
  });

  it("needs two letters at a word's start and three inside one", () => {
    // `ns` is two single letters, or two letters inside a word.
    expect(match("ns", "san", san)).toBeUndefined();
    expect(match("nsi", "san", san)).toBeUndefined();
    // Two letters at a word's start, and two inside one, which is too few.
    expect(match("nost", "san", san)).toBeUndefined();
    // Three inside one is enough.
    expect(match("noustr", "san", san)).toMatchObject({ pieces: 2 });
    expect(match("larnoun", "san", san)).toMatchObject({ pieces: 2 });
  });

  it("splits into three pieces at most", () => {
    expect(match("nosiabma", "san", san)).toBeUndefined();
    expect(match("nosiab", "san", san)).toMatchObject({ pieces: 3 });
  });

  it("finds each piece in a word of its own", () => {
    // Both in `noun`, which has one `no`.
    expect(match("nono", "san", san)).toBeUndefined();
    expect(match("nounoun", "san", san)).toBeUndefined();
    // Twice the word, so each piece has its own.
    expect(match("nono", "x", ["no no"])).toMatchObject({ pieces: 2 });
  });

  it("finds pieces in the name and one value, never across two values", () => {
    expect(match("tolu", "x", ["tower", "lute"])).toBeUndefined();
    expect(match("tolu", "x", ["tower"], ["lute"])).toBeUndefined();
    expect(match("tolu", "tower", ["lute"])).toMatchObject({ inName: 1 });
    expect(match("tolu", "x", ["tower lute", "lute"])?.found?.value).toBe(
      "tower lute",
    );
  });

  it("parts words at hyphens, punctuation, and other marks between them", () => {
    for (const value of [
      "tower-gate",
      "tower_gate",
      "tower/gate",
      "tower.gate",
      "tower, gate",
    ]) {
      expect(match("gato", "x", [value])).toMatchObject({ starts: 2 });
    }
  });

  it("never splits typed text with a space, or too long to split", () => {
    const typed = (text: string) => {
      const query = textQuery(text);
      return query && preparePieces(query);
    };
    expect(typed("noun sing")).toBeUndefined();
    // Two pieces need four letters at least.
    expect(typed("sin")).toBeUndefined();
    expect(typed("ばはな")).toBeUndefined();
    expect(typed("sing")).toBeDefined();
    expect(typed("a".repeat(32))).toBeDefined();
    expect(typed("a".repeat(33))).toBeUndefined();
  });

  it("prefers fewer pieces, then pieces at word starts, then the name", () => {
    // Two pieces where three would do.
    expect(match("towgatri", "x", ["towgate tower gate river"])).toMatchObject({
      pieces: 2,
    });
    // Two at word starts, rather than one inside a word.
    expect(match("galow", "x", ["regal lower gallow"])).toMatchObject({
      starts: 2,
    });
    // In the name, rather than the value, where both would do.
    expect(match("towgat", "tow", ["tow gate"])).toMatchObject({
      inName: 1,
    });
  });

  it("matches without accents, as other matches do", () => {
    expect(match("seto", "x", ["šéf tower"])).toMatchObject({ pieces: 2 });
    expect(match("šéto", "x", ["šéf tower"])).toMatchObject({ pieces: 2 });
    // Typed with an accent, it asks for that one, as a value's match does.
    expect(match("séto", "x", ["šéf tower"])).toBeUndefined();
    expect(match("sato", "šá", ["tower"])).toMatchObject({ inName: 1 });
  });

  it("never splits a letter from its marks", () => {
    // `ば` is `は` and a mark, which a piece keeps together.
    expect(match("はなto", "x", ["ばな tower"])).toBeUndefined();
    expect(match("ばなto", "x", ["ばな tower"])).toMatchObject({ pieces: 2 });
    // A piece that stops before a mark in a word.
    expect(match("tohaba", "x", ["tower はばか"])).toBeUndefined();
    // Two letters with a mark count as two letters.
    expect(match("toばな", "x", ["tower ばな"])).toMatchObject({ pieces: 2 });
  });

  it("finds a number whole, never a part of one", () => {
    // Numbered names: `ta42` and the `42` that starts `4299` are no match.
    expect(match("ta4242", "glyph 4299", [], ["TA4299"])).toBeUndefined();
    expect(match("glyph4242", "glyph 4299")).toBeUndefined();
    expect(match("4242", "glyph 4299", [], ["4224"])).toBeUndefined();
    // Nor is a number that ends inside a longer one.
    expect(match("abc424", "x", ["abc 4249"])).toBeUndefined();
    // A whole number is a piece like any other.
    expect(match("ta4242", "glyph 4242", [], ["TA4299"])).toMatchObject({
      pieces: 2,
      starts: 2,
    });
    expect(match("glyph4242", "glyph 4242")).toMatchObject({ inName: 2 });
    // Inside a word, a number still starts and ends where the digits do.
    expect(match("4242ta", "x", ["vol4242 tall"])).toMatchObject({
      pieces: 2,
    });
  });

  it("finds pieces in any script", () => {
    expect(match("ᚠᚢ塔門", "x", ["塔門 ᚠᚢᚦ"])).toMatchObject({ pieces: 2 });
    expect(match("שלוםtow", "x", ["tower שלום"])).toMatchObject({
      pieces: 2,
    });
  });
});

describe("ranking matches by pieces", () => {
  const symbol = (
    name: string,
    score: number,
    pieces?: { pieces: number; starts: number; inName: number },
  ) => ({
    name,
    path: `${name}.ink.png`,
    score,
    byName: pieces === undefined,
    uses: 0,
    modified: 0,
    ...(pieces === undefined ? {} : { pieces }),
  });

  it("puts every other match first, in its own order", () => {
    const ranked = rankSymbols([
      symbol("pieces", 0, { pieces: 1, starts: 1, inName: 1 }),
      symbol("low", -1e6),
      symbol("best", 0),
    ]);
    expect(ranked.map((entry) => entry.name)).toEqual([
      "best",
      "low",
      "pieces",
    ]);
  });

  it("orders them by pieces, then starts, then the name, then the rest", () => {
    const ranked = rankSymbols([
      symbol("three", 0, { pieces: 3, starts: 3, inName: 3 }),
      symbol("inside", 0, { pieces: 2, starts: 1, inName: 2 }),
      symbol("value", 0, { pieces: 2, starts: 2, inName: 0 }),
      symbol("named", 0, { pieces: 2, starts: 2, inName: 1 }),
      symbol("also", 0, { pieces: 2, starts: 2, inName: 1 }),
    ]);
    expect(ranked.map((entry) => entry.name)).toEqual([
      "also",
      "named",
      "value",
      "inside",
      "three",
    ]);
  });
});

describe("the matched letters of a text", () => {
  it("are the text's own, whatever its key", () => {
    expect(shown("Šárka", [[0, 2]])).toEqual(["Šá"]);
    expect(shown("S\u030carka", [[0, 2]])).toEqual(["S\u030ca"]);
    expect(shown("ＴＡＬＬ", [[1, 3]])).toEqual(["ＡＬ"]);
    // A match in a syllable's spelling shows the syllable.
    expect(shown("각나", [[0, 2]])).toEqual(["각"]);
    expect(shown("は\u309bな", [[0, 2]])).toEqual(["は\u309b"]);
  });

  it("join where they meet", () => {
    expect(
      shown("tower", [
        [0, 2],
        [2, 4],
      ]),
    ).toEqual(["towe"]);
    expect(
      shown("tower", [
        [3, 5],
        [0, 1],
      ]),
    ).toEqual(["t", "er"]);
  });

  it("follow a letter whose case depends on the letters around it", () => {
    expect(shown("ΟΔΟΣ", [[2, 4]])).toEqual(["ΟΣ"]);
  });

  it("are none for no match", () => {
    expect(textSpans("tower", [], false)).toEqual([]);
  });

  it("can be the part of a path in its name", () => {
    expect(
      spansWithin(
        [
          [0, 2],
          [4, 9],
          [12, 13],
        ],
        3,
        6,
      ),
    ).toEqual([[1, 6]]);
  });
});

/**
 * How many times as long as `simplePasses` in `test/support/linear.ts` over
 * the same text finding pieces may take. On Windows 11 with the CPU busy with
 * other work, matching the 5,000 inks of the synthetic vault took 0.07 to 0.3
 * times as long, 2 to 10 ms for each query of four letters or more, and the
 * texts of `adversarial()` 0.001 to 3.5 times. Placing pieces by trying every
 * word for each, before each piece kept its few best places, took 14.7 s for
 * one value of 600 words, many thousand times the limit.
 */
const linearTimes = 20;

describe("finding pieces quickly", () => {
  const queries = [
    "noun",
    "nounsing",
    "bstrnoun",
    "abstractnoun",
    "singabnoun",
    "kariton",
    "xqzv",
    "a".repeat(32),
  ];

  it("matches a vault of thousands of inks as a key is typed", () => {
    const vault = syntheticVault(5000);
    const text = vault
      .map(({ name, text }) =>
        [name, ...text.text.reading, ...text.text.translation].join("\n"),
      )
      .join("\n");
    for (const typed of queries) {
      const query = textQuery(typed);
      const wanted = query && preparePieces(query);
      if (wanted === undefined) throw new Error(`${typed} cannot split`);
      // As matchSymbols does: pieces for the symbols nothing else matched.
      expectLinear(
        text,
        () =>
          vault.filter(
            (ink) =>
              findText(ink.text, wanted.query) === undefined &&
              matchPieces(wanted, searchableName(ink.name), ink.text) !==
                undefined,
          ),
        linearTimes,
      );
    }
    // The vault has matches to find.
    const found = (typed: string) =>
      vault.filter(
        (ink) =>
          match(typed, ink.name, ink.text.text.translation) !== undefined,
      ).length;
    expect(found("nounsing")).toBeGreaterThan(0);
    expect(found("bstrnoun")).toBeGreaterThan(0);
  });

  it.each(adversarial())("matches %s in linear time", (_, held) => {
    const text = searchableText(held);
    const all = [...held.reading, ...held.translation].join("\n");
    for (const typed of [
      "abcabcab",
      "ab".repeat(16),
      `${"a".repeat(31)}z`,
      "singabnounmark",
    ]) {
      const query = textQuery(typed);
      const wanted = query && preparePieces(query);
      if (wanted === undefined) throw new Error(`${typed} cannot split`);
      expectLinear(
        all,
        () => matchPieces(wanted, searchableName("x"), text),
        linearTimes,
      );
    }
  });
});
