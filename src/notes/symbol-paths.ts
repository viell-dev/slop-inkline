// What a name typed for a symbol makes of it in the vault: the number or name
// a new one takes in its folder, and whether another file already has that
// name. The rules for names are in names.ts; this applies them to the vault as
// it is, through SymbolPlaces, so that unit tests check it over a vault of
// their own. The folder a new symbol goes in is made in symbol-folders.ts.

import { inkExtension } from "../format/ink-file.ts";
import {
  chooseRename,
  linkedNames,
  nextNumberName,
  sameInkName,
  symbolStem,
  type NameChoice,
} from "./names.ts";
import {
  namesIn,
  parentPath,
  type SymbolVault,
  type VaultFile,
} from "./vault.ts";

/**
 * What finding a symbol's name in a folder reads: the vault's files and
 * folders and the links Obsidian cannot resolve, under the names and
 * signatures of Obsidian's `App`, so that `app` is one as it is, and how the
 * vault makes a path. A load's `SymbolFiles` is one, and a unit test's fake is
 * another.
 */
export interface SymbolPlaces {
  readonly app: {
    readonly vault: Pick<
      SymbolVault<VaultFile>,
      "getFolderByPath" | "getAbstractFileByPath"
    >;
    readonly metadataCache: {
      /** Every unresolved link, by the note it is in, as Obsidian counts them. */
      readonly unresolvedLinks: Readonly<
        Record<string, Readonly<Record<string, number>>>
      >;
    };
  };
  /**
   * The path of the file named `name` in `folder`, as the vault makes paths,
   * with Obsidian's `normalizePath`.
   */
  readonly pathIn: (folder: string, name: string) => string;
}

/**
 * Whether `folder` already holds something named `name`.ink.png, in any
 * letter case, as Windows and macOS read names, other than `own`.
 */
export function nameTaken(
  places: SymbolPlaces,
  folder: string,
  name: string,
  own?: VaultFile,
): boolean {
  const file = `${name}${inkExtension}`.toLowerCase();
  return namesIn(places.app.vault, folder).some(
    (other) =>
      other.toLowerCase() === file &&
      places.pathIn(folder, other) !== own?.path,
  );
}

/**
 * Throws if an ink in any folder of the vault, among `files`, is named
 * `name`, as {@link sameInkName} compares them, other than the one at `own`.
 * The insert trigger offers a new ink only under a name no ink has (#543), so
 * the first save under it is refused once an ink anywhere has it, where
 * {@link claimName} looks in the folder being saved to only.
 */
export function claimNameInVault(
  files: Iterable<VaultFile>,
  name: string,
  own?: string,
): void {
  for (const file of files) {
    const stem = symbolStem(file.name);
    if (stem === undefined || file.path === own) continue;
    if (!sameInkName(stem, name)) continue;
    const folder = parentPath(file.path);
    const where = folder === "" ? "the vault's top folder" : folder;
    throw new Error(`${where} already has an ink named ${stem}`);
  }
}

/** Throws if `folder` already holds a symbol named `name`, as {@link nameTaken}. */
export function claimName(
  places: SymbolPlaces,
  folder: string,
  name: string,
  own?: VaultFile,
): void {
  if (nameTaken(places, folder, name, own)) {
    const where = folder === "" ? "the vault's top folder" : folder;
    throw new Error(`${where} already has an ink named ${name}`);
  }
}

/**
 * The name `typed` gives a symbol whose file is `file`, if it has one, or
 * throws with the reason it cannot be one. The file's own name, typed
 * again, keeps it.
 */
export function chosen(
  typed: string,
  file?: Pick<VaultFile, "name">,
): NameChoice {
  const own = file === undefined ? "" : (symbolStem(file.name) ?? "");
  const choice = chooseRename(typed, own);
  if (choice.kind === "refused") throw new Error(choice.reason);
  return choice;
}

/**
 * The path of a new symbol in `folder`, `""` for the vault's top, under the
 * name `name` chose, or else the lowest number name that no file or folder
 * there already has, and that no link Obsidian cannot resolve names there, so
 * that a note still embedding a deleted symbol does not show the new one in its
 * place. Throws if the folder has a symbol of that name already.
 */
export function symbolPathIn(
  places: SymbolPlaces,
  folder: string,
  name: NameChoice,
): string {
  const { app, pathIn } = places;
  if (name.kind === "name") {
    claimName(places, folder, name.name);
    return pathIn(folder, `${name.name}${inkExtension}`);
  }
  const taken = [
    ...namesIn(app.vault, folder)
      .map((child) => symbolStem(child))
      .filter((stem): stem is string => stem !== undefined),
    ...linkedNames(app.metadataCache.unresolvedLinks, folder),
  ];
  for (;;) {
    const stem = nextNumberName(taken);
    const path = pathIn(folder, `${stem}${inkExtension}`);
    if (app.vault.getAbstractFileByPath(path) === null) return path;
    taken.push(stem);
  }
}
