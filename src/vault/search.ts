// Finding symbols by name, reading, or translation as they are typed: where a
// trigger starts a name in a line of text, what a value is compared as, and how
// the symbols that match are ordered. Plain functions, so that unit tests can
// check them; suggest.ts shows them.

import type { SymbolText, TextField } from "../format/text.ts";

/** The longest name typed after a trigger that is still looked up. */
const maxQuery = 64;

/**
 * Where a trigger starts a symbol's name before column `ch` of `line`: the
 * trigger's column, and what is typed after it up to `ch`. Undefined when no
 * trigger comes before, or what follows it cannot be a name being typed: a
 * space straight after the trigger, link syntax (`[`, `]`, `|`), or more
 * than a long name's worth of text.
 */
export function triggerQuery(
  line: string,
  ch: number,
  trigger: string,
): { start: number; query: string } | undefined {
  if (trigger === "") return undefined;
  const before = line.slice(0, ch);
  const start = before.lastIndexOf(trigger);
  if (start < 0) return undefined;
  const query = before.slice(start + trigger.length);
  if (query.length > maxQuery || query.startsWith(" ")) return undefined;
  if (/[[\]|]/.test(query)) return undefined;
  return { start, query };
}

/**
 * A part of a text, from its start to its end, in UTF-16 code units, as
 * Obsidian's search gives the parts it matched.
 */
export type Span = [start: number, end: number];

/**
 * How a symbol matched by pieces of what was typed ranks, as
 * {@link matchPieces} finds it: fewer pieces first, then more of them at the
 * start of a word, then more of them in the name.
 */
export interface PieceRank {
  readonly pieces: number;
  readonly starts: number;
  readonly inName: number;
}

/** A symbol that matched what was typed, with what ranks it. */
export interface Candidate {
  /** Its name: the file's name without `.ink.png`. */
  readonly name: string;
  readonly path: string;
  /** How well it matches what was typed: higher is better. */
  readonly score: number;
  /** Whether its name matched, which comes first where the scores tie. */
  readonly byName: boolean;
  /** How often the note being written uses it. */
  readonly uses: number;
  /** When its file last changed, in milliseconds. */
  readonly modified: number;
  /**
   * How it matched by pieces of what was typed, when its name and values
   * matched it no other way.
   */
  readonly pieces?: PieceRank;
}

/** Which of two matches by pieces ranks first, as {@link PieceRank} says. */
function comparePieces(a: PieceRank, b: PieceRank): number {
  return a.pieces - b.pieces || b.starts - a.starts || b.inName - a.inName;
}

/**
 * `candidates` in the order to offer them: the best match first, a name before
 * a value that matches as well, then those the note uses most, then the most
 * recently changed, then by name and path, so that the order never depends on
 * the vault's. Matches by pieces come after all the others, as their own rank
 * orders them, and then in the same way.
 */
export function rankSymbols<T extends Candidate>(
  candidates: readonly T[],
): T[] {
  return [...candidates].sort(
    (a, b) =>
      (a.pieces === undefined || b.pieces === undefined
        ? Number(a.pieces !== undefined) - Number(b.pieces !== undefined)
        : comparePieces(a.pieces, b.pieces)) ||
      b.score - a.score ||
      Number(b.byName) - Number(a.byName) ||
      b.uses - a.uses ||
      b.modified - a.modified ||
      a.name.localeCompare(b.name) ||
      a.path.localeCompare(b.path),
  );
}

/**
 * Whether a symbol's `name` matches what was typed after the trigger with a
 * space in it: only by containing it, in any letter case. A fuzzy match
 * would skip the space, so that the words of a sentence after a trigger
 * could still match a name.
 */
export function holdsTyped(name: string, query: string): boolean {
  return name.toLowerCase().includes(query.toLowerCase());
}

/** The fields a search looks through, in the order it prefers them. */
const textFields: readonly TextField[] = ["reading", "translation"];

/**
 * The marks Unicode keeps for any alphabet's letters: all that Latin, Greek, and
 * Cyrillic letters come apart into, and nothing that another living script's do.
 * They mark a letter that stays that letter to someone looking for it, and a
 * keyboard makes them hard, so `sa` finds `šá`. Every other script keeps its
 * marks in a block of its own, and there a mark makes another sound or spelling,
 * so it stays with its letter: the voicing of kana, the vowels of Indic scripts,
 * Thai, and Tibetan, and the points of Hebrew and Arabic.
 */
const accents =
  /[\u0300-\u036f]|[\u1ab0-\u1aff]|[\u1dc0-\u1dff]|[\u20d0-\u20f0]|[\ufe20-\ufe2f]/gu;

/** A mark that is part of its letter, looked for at one place in a key. */
const letterMark = new RegExp(`(?!${accents.source})\\p{M}`, "uy");

/** What picks a shape for a character, and says nothing of what it is. */
const selectors = /\p{Variation_Selector}/gu;

/**
 * A kana voicing mark written on its own, which comes apart into a space and the
 * mark. `は゛` is `ば`, so the space goes.
 */
const spacedVoicing = / ([\u3099\u309a])/gu;

/** A Cyrillic letter with the marks on it. */
const cyrillicMarked = /\p{Script=Cyrillic}\p{M}+/gu;

/**
 * The marks that can make a Cyrillic letter of another. The grave of `ѐ` and `ѝ`
 * is only stress, so it is not among them.
 */
const letterMaking = /[\u0301-\u030f]/u;

/**
 * A Cyrillic letter with a mark comes apart like an accented one but is a letter
 * of its own: `й` is not `и`, nor `ў` `у`, and each has its key. So each of
 * `marked`'s marks is tried on the letter, in the canonical order that `folded`
 * leaves them in, and those that make no letter stay after it: a stress mark on
 * a vowel, which still goes. Marks of one class stay in the order they were
 * written, and one blocks another from composing, so `normalize` alone keeps the
 * `й` of `и` with a breve and then a stress mark, and loses it the other way.
 * Of two that each make a letter, the first does.
 */
function composedLetter(marked: string): string {
  const [base = "", ...marks] = marked;
  let letter = base;
  const others = marks.filter((mark) => {
    const joined = letter + mark;
    const composed = joined.normalize("NFC");
    if (!letterMaking.test(mark) || composed === joined) return true;
    letter = composed;
    return false;
  });
  return letter + others.join("");
}

/**
 * `text` as a search compares it: in one form, and in one letter case. The
 * format fixes neither, so this is only ever a key, and the value stays as it
 * was written. Compatibility forms go too, so that `ﾀ` finds `タ`. A Hangul
 * syllable comes apart into the letters that spell it, so that `가` finds `각`,
 * which starts with it, and `ㄱ` finds both.
 */
function folded(text: string): string {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(selectors, "")
    .replace(spacedVoicing, "$1")
    .replace(cyrillicMarked, composedLetter);
}

/**
 * A symbol's text, ready to compare. Each field is one string, its values a
 * line each, so that a search looks through a symbol in one step for each
 * field, however many values a file packs into its list.
 */
export interface SearchableText {
  readonly text: SymbolText;
  readonly marked: Readonly<Record<TextField, string>>;
  /** The same without accents, such as a keyboard makes hard. */
  readonly plain: Readonly<Record<TextField, string>>;
}

export function searchableText(text: SymbolText): SearchableText {
  const marked = {
    reading: folded(text.reading.join("\n")),
    translation: folded(text.translation.join("\n")),
  };
  return {
    text,
    marked,
    plain: {
      reading: marked.reading.replace(accents, ""),
      translation: marked.translation.replace(accents, ""),
    },
  };
}

/** What a search looks for in values, from what was typed. */
export interface TextQuery {
  readonly needle: string;
  /**
   * Whether it holds accents. Typed without any, it finds a value with or
   * without them: `sa` finds `šá`. Typed with some, it asks for those: `šá`
   * does not find `sa`.
   */
  readonly marked: boolean;
}

/** What to look for, or undefined when nothing was typed. */
export function textQuery(typed: string): TextQuery | undefined {
  const needle = folded(typed);
  return needle.trim() === ""
    ? undefined
    : { needle, marked: needle.replace(accents, "") !== needle };
}

/** A value that holds what was typed, and the field it is in. */
export interface FoundText {
  readonly field: TextField;
  readonly value: string;
  /** The value as it was compared. */
  readonly key: string;
  /** Whether {@link key} keeps the value's accents. */
  readonly marked: boolean;
  /** The parts of {@link key} that matched, in order. */
  readonly spans: readonly Span[];
}

/**
 * Where `key` first holds `needle`, or -1. A match must not stop between a letter
 * and a mark that is part of it, which a key keeps apart: in code points `は` is
 * the start of `ば`, but nobody reads a part of `ば` as `は`.
 */
function whereHeld(key: string, needle: string): number {
  let at = key.indexOf(needle);
  while (at !== -1) {
    letterMark.lastIndex = at + needle.length;
    if (!letterMark.test(key)) return at;
    at = key.indexOf(needle, at + 1);
  }
  return -1;
}

/**
 * The value of `text` that best matches `query`, or undefined when none holds
 * it: one that is what was typed, then one that starts with it, then the first
 * that holds it, a reading before a translation.
 */
export function findText(
  text: SearchableText,
  query: TextQuery,
): FoundText | undefined {
  const { needle, marked } = query;
  let found: FoundText | undefined;
  let best = -1;
  for (const field of textFields) {
    const keys = (marked ? text.marked : text.plain)[field];
    if (!keys.includes(needle)) continue;
    keys.split("\n").forEach((key, index) => {
      const value = text.text[field][index];
      const at = whereHeld(key, needle);
      if (value === undefined || at === -1) return;
      const rank = at > 0 ? 0 : key.length === needle.length ? 2 : 1;
      if (rank <= best) return;
      best = rank;
      found = { field, value, key, marked, spans: [[at, at + needle.length]] };
    });
  }
  return found;
}

/**
 * The fewest and the most pieces that typed text splits into. One piece is
 * a name or a value that holds it, which the lists already find.
 */
const minPieces = 2;
const maxPieces = 3;

/** The fewest letters of a piece found at the start of a word. */
const startLetters = 2;

/** The fewest letters of a piece found inside a word, past its start. */
const insideLetters = 3;

/**
 * The longest typed text, in UTF-16 code units, split into pieces. Three
 * pieces cover three words of a name or a value, which this leaves room for,
 * and a longer text has more ways to split, each a few searches of every
 * symbol not already matched.
 */
const maxSplit = 32;

/**
 * A word of a name or a value: a run of letters, digits, and the marks on
 * them. Anything else between them, as a space, a hyphen, or other
 * punctuation, parts two words.
 */
const wordPattern = /[\p{L}\p{N}\p{M}]+/gu;

/** A mark of any kind, which counts as no letter of its own. */
const anyMark = /\p{M}/u;

/** A decimal digit. */
const digit = /\p{Nd}/u;

/**
 * Whether `at` in `text` is between two digits, where no piece starts or ends:
 * a number is typed and found whole, so that `ta4242` is never `ta42` and the
 * `42` that starts `4299`, as in a vault of numbered names.
 */
function insideNumber(text: string, at: number): boolean {
  return digit.test(text[at - 1] ?? "") && digit.test(text[at] ?? "");
}

/** What to look for in pieces, from what was typed, as `preparePieces` gives it. */
export interface PieceQuery {
  readonly query: TextQuery;
  /**
   * The letters before each place in the needle where a piece may start or
   * end, by its index: not inside a character, nor before a mark, which stays
   * with its letter, nor inside a number.
   */
  readonly letters: readonly (number | undefined)[];
  /**
   * The shortest the last piece can be, its last two letters: a symbol that
   * holds them nowhere matches no way, which is the quickest to tell.
   */
  readonly tail: string;
}

/**
 * What to look for in pieces of `query`, or undefined when it cannot split:
 * when it has a space, which keeps a sentence typed after a trigger from
 * matching, too few letters for two pieces, or is too long to split.
 */
export function preparePieces(query: TextQuery): PieceQuery | undefined {
  const { needle } = query;
  if (/\s/u.test(needle) || needle.length > maxSplit) return undefined;
  const letters: (number | undefined)[] = [0];
  let at = 0;
  let count = 0;
  for (const char of needle) {
    const mark = anyMark.test(char);
    if (mark || insideNumber(needle, at)) letters[at] = undefined;
    if (!mark) count++;
    at += char.length;
    letters[at] = count;
  }
  if (count < minPieces * startLetters) return undefined;
  const tail = letters.findLastIndex(
    (before) => before === count - startLetters,
  );
  return { query, letters, tail: needle.slice(tail) };
}

/** A symbol's name, ready for pieces to be found in it. */
export interface SearchableName {
  readonly marked: string;
  readonly plain: string;
}

/**
 * The names already made ready, as making each ready for every key press
 * would take longer than finding pieces in it. A rename leaves its old name
 * here, so the cache starts again when it gets this large.
 */
const names = new Map<string, SearchableName>();
const namesKept = 65536;

export function searchableName(name: string): SearchableName {
  let ready = names.get(name);
  if (ready === undefined) {
    if (names.size >= namesKept) names.clear();
    const marked = folded(name);
    ready = { marked, plain: marked.replace(accents, "") };
    names.set(name, ready);
  }
  return ready;
}

/** How a symbol matched by pieces of what was typed. */
export interface PieceMatch extends PieceRank {
  /** The pieces in its name, as parts of the name's key. */
  readonly name: readonly Span[];
  /** The reading or translation that holds the other pieces, if any. */
  readonly found?: FoundText;
}

/** A name, or a value, that pieces may be found in. */
interface Source {
  readonly key: string;
  /** The value, and its field; none for the name. */
  readonly value?: Omit<FoundText, "marked" | "spans">;
}

/** A word that a piece may be found in. */
interface Word {
  readonly key: string;
  /** Where it starts in its source's key. */
  readonly at: number;
  readonly source: Source;
}

/** A piece of what was typed. */
interface Piece {
  readonly text: string;
  readonly letters: number;
}

/** Where a piece is found. */
interface Placement {
  readonly word: Word;
  /** The part of its source's key it is. */
  readonly span: Span;
  /** Whether it is at its word's start. */
  readonly start: boolean;
}

/**
 * Where a piece is found in one source, the first few places at a word's
 * start and inside one. Pieces take a word each, so the best way to place
 * them never needs more of either than there are pieces: should another
 * piece take one of these, another is left that is as good.
 */
interface Placements {
  readonly starts: Placement[];
  readonly inside: Placement[];
}

/** The words of `source`. */
function wordsOf(source: Source): Word[] {
  return Array.from(source.key.matchAll(wordPattern), (word) => ({
    key: word[0],
    at: word.index,
    source,
  }));
}

/**
 * Where in `word` `piece` is found whole, as a piece may be: at its start
 * with at least two letters, or past its start with at least three, never
 * stopping between a letter and its mark, and never starting or ending
 * inside a number. At the start where it is found there, and otherwise at
 * its first place.
 */
function placeIn(word: Word, piece: Piece): Placement | undefined {
  const placed = (at: number): Placement => ({
    word,
    span: [word.at + at, word.at + at + piece.text.length],
    start: at === 0,
  });
  for (
    let at = word.key.indexOf(piece.text);
    at !== -1;
    at = word.key.indexOf(piece.text, at + 1)
  ) {
    const end = at + piece.text.length;
    letterMark.lastIndex = end;
    if (letterMark.test(word.key)) continue;
    if (insideNumber(word.key, at) || insideNumber(word.key, end)) continue;
    if (at === 0 && piece.letters >= startLetters) return placed(at);
    if (at > 0 && piece.letters >= insideLetters) return placed(at);
  }
  return undefined;
}

/** Where `piece` is found in `words`, by source. */
function placementsOf(
  piece: Piece,
  words: readonly Word[],
): Map<Source, Placements> {
  const found = new Map<Source, Placements>();
  for (const word of words) {
    const placed = placeIn(word, piece);
    if (placed === undefined) continue;
    let held = found.get(word.source);
    if (held === undefined) {
      held = { starts: [], inside: [] };
      found.set(word.source, held);
    }
    const list = placed.start ? held.starts : held.inside;
    if (list.length < maxPieces) list.push(placed);
  }
  return found;
}

/** How `placed` ranks, as {@link PieceRank} says. */
function rankOf(placed: readonly Placement[]): PieceRank {
  return {
    pieces: placed.length,
    starts: placed.filter((each) => each.start).length,
    inName: placed.filter((each) => each.word.source.value === undefined)
      .length,
  };
}

/** Whether `placed` ranks before `best`, as there is none yet. */
function beats(
  placed: readonly Placement[],
  best: readonly Placement[] | undefined,
): boolean {
  return best === undefined || comparePieces(rankOf(placed), rankOf(best)) < 0;
}

/**
 * The best way to place pieces, each in a word of its own, from `name` and one
 * value at most, as {@link PieceRank} orders them, given where each piece is
 * found. Each value is tried with the name, with each piece's few best places
 * there: at a word's start, then in the name.
 */
function bestPlacement(
  name: Source,
  found: readonly Map<Source, Placements>[],
): Placement[] | undefined {
  const values = new Set(found.flatMap((each) => [...each.keys()]));
  values.delete(name);
  let best: Placement[] | undefined;
  for (const value of values.size === 0 ? [name] : values) {
    const options = found.map((each) => {
      const inName = each.get(name);
      const inValue = value === name ? undefined : each.get(value);
      return [
        ...(inName?.starts ?? []),
        ...(inValue?.starts ?? []),
        ...(inName?.inside ?? []),
        ...(inValue?.inside ?? []),
      ].slice(0, maxPieces);
    });
    const placed: Placement[] = [];
    const place = (index: number): void => {
      const choices = options[index];
      if (choices === undefined) {
        if (beats(placed, best)) best = [...placed];
        return;
      }
      for (const option of choices) {
        if (placed.some((each) => each.word === option.word)) continue;
        placed.push(option);
        place(index + 1);
        placed.pop();
      }
    };
    place(0);
  }
  return best;
}

/**
 * How `name` and `text` match typed text as pieces of it, in their order,
 * each found whole in a word of its own: in the name, and in at most one
 * reading or translation, in any order. Each piece at a word's start has at
 * least two letters, and each inside a word at least three. Of the ways it
 * can split into the fewest pieces that match, two or three, the best as
 * {@link PieceRank} orders them, or undefined when none does.
 */
export function matchPieces(
  wanted: PieceQuery,
  name: SearchableName,
  text: SearchableText | undefined,
): PieceMatch | undefined {
  const { query, letters } = wanted;
  const { needle, marked } = query;
  const nameSource: Source = { key: marked ? name.marked : name.plain };
  const keys =
    text === undefined ? undefined : marked ? text.marked : text.plain;
  // Whether a piece is anywhere at all: if not, no piece that starts with it
  // is, so that the search stops there, and most symbols take a search or
  // two of their text and no more.
  const anywhere = (piece: string): boolean =>
    nameSource.key.includes(piece) ||
    (keys !== undefined &&
      (keys.reading.includes(piece) || keys.translation.includes(piece)));

  // The words to look in, made only for a symbol that may well match, and
  // where each piece is in them, as splits share pieces.
  let words: Word[] | undefined;
  const found = new Map<string, Map<Source, Placements>>();
  const placements = (piece: Piece): Map<Source, Placements> => {
    words ??= [
      ...wordsOf(nameSource),
      ...textFields.flatMap((field) =>
        (keys?.[field].split("\n") ?? []).flatMap((key, index) => {
          const value = text?.text[field][index];
          return value === undefined
            ? []
            : wordsOf({ key, value: { field, value, key } });
        }),
      ),
    ];
    let held = found.get(piece.text);
    if (held === undefined) {
      held = placementsOf(piece, words);
      found.set(piece.text, held);
    }
    return held;
  };

  if (!anywhere(wanted.tail)) return undefined;
  let best: Placement[] | undefined;
  /** Tries each way to split the needle from `start` into `count` pieces. */
  const split = (start: number, pieces: Piece[], count: number): void => {
    const last = pieces.length === count - 1;
    const first = last ? needle.length : start + 1;
    for (let end = first; end <= needle.length; end++) {
      const size = (letters[end] ?? -1) - (letters[start] ?? 0);
      if (size < startLetters || (!last && end === needle.length)) continue;
      const piece = { text: needle.slice(start, end), letters: size };
      if (!anywhere(piece.text)) return;
      pieces.push(piece);
      if (!last) {
        split(end, pieces, count);
      } else if (pieces.every((each) => placements(each).size > 0)) {
        const placed = bestPlacement(nameSource, pieces.map(placements));
        if (placed !== undefined && beats(placed, best)) best = placed;
      }
      pieces.pop();
    }
  };
  for (
    let count = minPieces;
    count <= maxPieces && best === undefined;
    count++
  ) {
    split(0, [], count);
  }

  if (best === undefined) return undefined;
  const bySpan = (a: Placement, b: Placement): number => a.span[0] - b.span[0];
  const inName = best.filter((each) => each.word.source === nameSource);
  const inValue = best.filter((each) => each.word.source !== nameSource);
  const value = inValue[0]?.word.source.value;
  return {
    ...rankOf(best),
    name: inName.sort(bySpan).map((each) => each.span),
    ...(value === undefined
      ? {}
      : {
          found: {
            ...value,
            marked,
            spans: inValue.sort(bySpan).map((each) => each.span),
          },
        }),
  };
}

/** A character and the marks on it, which a key keeps together. */
const keyUnits = /\P{M}\p{M}*|\p{M}+/gu;

/**
 * The parts of `text` that `spans`, parts of its key, cover, in order and
 * joined where they meet. A part covers each character whose key it touches,
 * with its marks, so that a match in `각`'s key shows on the syllable. The key
 * is made one character at a time for this, which differs from making it at
 * once only where a letter's case depends on the letters around it, as with
 * Greek's final sigma, and then in the letter alone. Should the two keys still
 * differ in length, nothing is said to match, rather than the wrong letters.
 */
export function textSpans(
  text: string,
  spans: readonly Span[],
  marked: boolean,
): Span[] {
  if (spans.length === 0) return [];
  const keyOf = (part: string): string =>
    marked ? folded(part) : folded(part).replace(accents, "");
  let at = 0;
  let keyAt = 0;
  const units = Array.from(text.matchAll(keyUnits), ([unit]) => {
    const bounds = { from: at, to: at + unit.length, keyFrom: keyAt };
    at = bounds.to;
    keyAt += keyOf(unit).length;
    return { ...bounds, keyTo: keyAt };
  });
  if (keyAt !== keyOf(text).length) return [];
  const shown: Span[] = [];
  for (const [start, end] of [...spans].sort((a, b) => a[0] - b[0])) {
    const covered = units.filter(
      (unit) => unit.keyTo > start && unit.keyFrom < end,
    );
    const first = covered[0];
    const last = covered.at(-1);
    if (first === undefined || last === undefined) continue;
    const before = shown.at(-1);
    if (before !== undefined && first.from <= before[1]) {
      before[1] = Math.max(before[1], last.to);
    } else {
      shown.push([first.from, last.to]);
    }
  }
  return shown;
}

/**
 * The parts of `spans`, parts of a longer text, that fall within the part
 * of `length` from `from`, as parts of that part: where a match of a path is
 * in the name it ends with.
 */
export function spansWithin(
  spans: readonly Span[],
  from: number,
  length: number,
): Span[] {
  return spans.flatMap(([start, end]): Span[] => {
    const clipped: Span = [
      Math.max(start, from) - from,
      Math.min(end, from + length) - from,
    ];
    return clipped[0] < clipped[1] ? [clipped] : [];
  });
}
