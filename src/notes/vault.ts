// The vault as Inkline's work on symbol files reaches it: the part of
// Obsidian's vault and its disk that the work uses, under their names and
// signatures, so that `app.vault` is one as it is and a unit test's fake vault
// is another, and the few checks the work makes of it. Plain, so that writing
// a symbol's file, renaming it, choosing a new one's path, and inserting its
// embed share them without depending on one another.

import { isInkPath } from "../format/ink-file.ts";

/** A file of the vault, as Obsidian's `TFile` has it. */
export interface VaultFile {
  /** Where it is, which follows renames. */
  readonly path: string;
  /** The last part of its path. */
  readonly name: string;
}

/**
 * The disk under the vault, as Obsidian's adapter reaches it: every file by its
 * path, whether the vault lists it or not. The part of Obsidian's
 * `DataAdapter` that symbol writes use, under its names and signatures.
 */
export interface SymbolDisk {
  exists(path: string, sensitive?: boolean): Promise<boolean>;
  readBinary(path: string): Promise<ArrayBuffer>;
  writeBinary(path: string, data: ArrayBuffer): Promise<void>;
  copy(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  list(path: string): Promise<{ readonly files: readonly string[] }>;
  stat(path: string): Promise<{ readonly mtime: number } | null>;
}

/**
 * The part of Obsidian's `Vault` that symbol writes use, under its names and
 * signatures, so that `app.vault` is one as it is, and a unit test's fake vault
 * is another.
 */
export interface SymbolVault<File extends VaultFile> {
  readonly adapter: SymbolDisk;
  /** The vault's file at `path` now, or null. */
  getFileByPath(path: string): File | null;
  /** The vault's folder at `path` now, `"/"` for its top, or null. */
  getFolderByPath(path: string): {
    readonly children: readonly {
      readonly name: string;
      readonly path: string;
    }[];
  } | null;
  /** What the vault lists at `path`, a file or a folder, or null. */
  getAbstractFileByPath(path: string): unknown;
  readBinary(file: File): Promise<ArrayBuffer>;
  /** Writes over `file`; resolves once the vault has it. */
  modifyBinary(file: File, data: ArrayBuffer): Promise<void>;
  /** Makes a folder, refusing as the vault does if something is there. */
  createFolder(path: string): Promise<unknown>;
}

/** An `ArrayBuffer` holding exactly these bytes, as the vault takes. */
export function toBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer;
}

/** The folder `path` is in, `""` for the vault's top. */
export function parentPath(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? "" : path.slice(0, slash);
}

/**
 * Throws once `unloaded` has aborted, as Inkline unloads, so that nothing more
 * is written.
 */
export function stillAlive(unloaded: AbortSignal): void {
  if (unloaded.aborted) throw new Error("Inkline was disabled");
}

/** The names of what a folder of the vault holds, `""` for its root. */
export function namesIn(
  vault: Pick<SymbolVault<VaultFile>, "getFolderByPath">,
  folder: string,
): string[] {
  return (
    vault.getFolderByPath(folder === "" ? "/" : folder)?.children ?? []
  ).map((child) => child.name);
}

/** Whether `file` is still the vault's file at its path. */
export function present<File extends VaultFile>(
  vault: Pick<SymbolVault<File>, "getFileByPath">,
  file: File,
): boolean {
  return vault.getFileByPath(file.path) === file;
}

/** Throws unless `file` is still the vault's symbol at its path. */
export function stillSymbol<File extends VaultFile>(
  vault: Pick<SymbolVault<File>, "getFileByPath">,
  file: File,
): void {
  if (!present(vault, file) || !isInkPath(file.path)) {
    throw new Error("The symbol is no longer in the vault.");
  }
}
