// A synthetic vault's names and values, for measuring how long finding symbols
// by pieces takes: invented names of a few syllables, and translations of a
// few common words, as a person working a script out or making one up might
// keep them.

import type { SymbolText } from "../../../src/format/text.ts";
import {
  searchableText,
  type SearchableText,
} from "../../../src/vault/search.ts";

const syllables = ["ka", "ri", "to", "ne", "sa", "mu", "lo", "fi", "de", "bo"];
const words = [
  "singular",
  "abstract",
  "noun",
  "marker",
  "verb",
  "tower",
  "gate",
  "river",
  "stone",
  "water",
  "fire",
  "plural",
  "past",
  "tense",
  "person",
  "first",
  "second",
  "third",
  "object",
  "subject",
  "moon",
  "sun",
  "star",
  "tree",
  "house",
  "path",
  "door",
  "hand",
  "eye",
  "word",
  "sign",
  "mark",
  "line",
  "circle",
  "cross",
  "high",
  "low",
  "old",
  "new",
  "great",
];

/** A random number generator that gives the same numbers each run. */
function random(seed: number): (below: number) => number {
  let state = seed;
  return (below) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % below;
  };
}

export interface VaultInk {
  readonly name: string;
  readonly text: SearchableText;
}

/** `count` inks, each with a name, a reading half the time, and translations. */
export function syntheticVault(count: number): VaultInk[] {
  const next = random(644);
  const run = (from: readonly string[], most: number, join: string): string =>
    Array.from({ length: 1 + next(most) }, () => from[next(from.length)]).join(
      join,
    );
  return Array.from({ length: count }, () => ({
    name: run(syllables, 3, ""),
    text: searchableText({
      reading: next(2) === 0 ? [] : [run(syllables, 2, "")],
      translation: Array.from({ length: next(3) }, () => run(words, 4, " ")),
    }),
  }));
}

/** Symbols' text that makes the most work for a search by pieces. */
export function adversarial(): [string, SymbolText][] {
  return [
    [
      "one value of many words",
      { reading: [], translation: [Array(2000).fill("ab abc abcd").join(" ")] },
    ],
    [
      "many values of words",
      { reading: [], translation: Array<string>(2000).fill("ab abc abcd") },
    ],
    [
      "many values, every word",
      { reading: Array<string>(1000).fill(words.join(" ")), translation: [] },
    ],
    ["one long word", { reading: [], translation: ["a".repeat(20_000)] }],
    [
      "one long word of pairs",
      { reading: [], translation: ["ab".repeat(10_000)] },
    ],
  ];
}
