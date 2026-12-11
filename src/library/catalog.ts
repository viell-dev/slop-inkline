// The symbol library's contents: every symbol in the vault, with the notes
// that use it, in order, and filtered by name, reading, translation, and
// folder. The view in view.ts shows them.

import type { SymbolText } from "../format/text.ts";
import {
  findText,
  holdsTyped,
  textQuery,
  type FoundText,
  type SearchableText,
} from "../vault/search.ts";
import { isBlank } from "../vault/text-fields.ts";

/** A symbol file as the catalog reads it. */
export interface CatalogFile {
  readonly path: string;
  /** Its name: the file's name without `.ink.png`. */
  readonly name: string;
  /** Its folder's path, `""` for the vault's top folder. */
  readonly folder: string;
  /** What it says about itself, once that has been read. */
  readonly text?: SearchableText;
}

/**
 * What a symbol's card shows of its readings and translations: nothing for a
 * symbol that has none, as for one not read yet, so that the library need not
 * redraw as the index reads it.
 */
export function shownText(file: CatalogFile): SymbolText | undefined {
  const { text } = file;
  return text === undefined || isBlank(text.text) ? undefined : text.text;
}

/** A symbol in the library, with the notes that use it. */
export interface CatalogEntry extends CatalogFile {
  /** The paths of the notes that link to it, in order. */
  readonly notes: readonly string[];
  /** The value the filter found it by, where its name did not match. */
  readonly found?: FoundText;
}

/** Names and paths in the order a reader expects: numbers by value. */
const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

/** Compares two strings by `collator`, then exactly, so that order is total. */
function compare(a: string, b: string): number {
  return collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}

/**
 * The library's entries for `files`: each with the notes that link to it,
 * as Obsidian's `resolvedLinks` gives them, from each note's path to the
 * paths it links to and how often. Ordered by folder, the top folder first,
 * then by name, numbers by value: `2` before `10`.
 */
export function catalog(
  files: readonly CatalogFile[],
  resolvedLinks: Readonly<Record<string, Readonly<Record<string, number>>>>,
): CatalogEntry[] {
  const notes = new Map<string, string[]>();
  for (const [note, targets] of Object.entries(resolvedLinks)) {
    for (const [target, count] of Object.entries(targets)) {
      if (count <= 0) continue;
      const users = notes.get(target);
      if (users === undefined) notes.set(target, [note]);
      else users.push(note);
    }
  }
  return files
    .map((file) => ({
      ...file,
      notes: (notes.get(file.path) ?? []).sort(compare),
    }))
    .sort(
      (a, b) =>
        compare(a.folder, b.folder) ||
        compare(a.name, b.name) ||
        compare(a.path, b.path),
    );
}

/** The folders that hold symbols, in the library's order. */
export function foldersOf(entries: readonly CatalogEntry[]): string[] {
  return [...new Set(entries.map((entry) => entry.folder))].sort(compare);
}

/**
 * The entries whose names hold `query`, in any letter case, or whose readings
 * or translations do, with the value that did, in `folder`, or in any folder
 * when it is undefined; all of them for an empty query.
 */
export function filterCatalog(
  entries: readonly CatalogEntry[],
  query: string,
  folder: string | undefined,
): CatalogEntry[] {
  const typed = query.normalize("NFC").trim();
  const wanted = textQuery(typed);
  return entries.flatMap((entry) => {
    if (folder !== undefined && entry.folder !== folder) return [];
    if (typed === "" || holdsTyped(entry.name.normalize("NFC"), typed)) {
      return [entry];
    }
    const found =
      wanted === undefined || entry.text === undefined
        ? undefined
        : findText(entry.text, wanted);
    return found === undefined ? [] : [{ ...entry, found }];
  });
}
