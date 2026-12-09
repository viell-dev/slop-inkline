// The folder a new symbol's file goes in, as Obsidian has it: Inkline's
// symbol folder, made where need be, or Obsidian's attachment location for the
// symbol's note. The name it takes there is symbol-paths.ts's to choose.

import { TFile, TFolder, type App, type TAbstractFile } from "obsidian";
import { inkExtension } from "../format/ink-file.ts";
import type { NameChoice } from "./names.ts";
import { symbolPathIn, type SymbolPlaces } from "./symbol-paths.ts";
import { parentPath } from "./vault.ts";

/**
 * Makes `folder` in the vault, with the folders it is in, unless it is there
 * already, and returns its path. A folder there already whose name differs
 * only in letter case stands in for it, as Windows and macOS read names, so
 * that a vault moved between systems keeps one folder. Throws if a file
 * stands where it, or a folder it is in, would be.
 */
export async function makeFolder(app: App, folder: string): Promise<string> {
  let made = "";
  for (const part of folder.split("/")) {
    const path = made === "" ? part : `${made}/${part}`;
    const within =
      made === "" ? app.vault.getRoot() : app.vault.getFolderByPath(made);
    const same = (child: TAbstractFile): boolean =>
      child.name.normalize("NFC").toLowerCase() === part.toLowerCase();
    // A folder before a file, as a case-sensitive system can hold both.
    const found =
      app.vault.getAbstractFileByPath(path) ??
      within?.children.find(
        (child) => child instanceof TFolder && same(child),
      ) ??
      within?.children.find(same) ??
      null;
    if (found instanceof TFile) {
      throw new Error(
        `${found.path} is a file, so the ink folder cannot be made there`,
      );
    }
    if (found !== null) {
      made = found.path;
      continue;
    }
    try {
      await app.vault.createFolder(path);
    } catch (error) {
      // Another save can have made it meanwhile.
      if (app.vault.getFolderByPath(path) === null) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`the ink folder ${path} could not be made: ${reason}`);
      }
    }
    made = path;
  }
  return made;
}

/**
 * What Obsidian's `getAvailablePathForAttachment` is given for a new ink
 * started in no note: a path that no file has. Obsidian takes an empty path as
 * the active file's, which can be any note by the time the ink is saved, and
 * a path without a file there as a note in the vault's top folder: its
 * attachment location is then the folder its settings name, or for one in the
 * note's own folder, the top folder. The vault's top folder itself has this
 * path, and is not a file. Obsidian 1.13.4 and 1.15.1 do so, though its API
 * documents only a note's path; `create.e2e.ts` checks it.
 */
const noNote = "/";

/**
 * Where a new symbol for the note at `sourcePath` goes: `symbolFolder`, made if
 * need be, or Obsidian's attachment location for it when that is empty, under
 * the name {@link symbolPathIn} gives it there. A `sourcePath` of `""` is a new
 * ink started in no note, which goes as for a note in the vault's top folder.
 */
export async function newSymbolPath(
  places: SymbolPlaces & { readonly app: App },
  sourcePath: string,
  name: NameChoice = { kind: "number" },
  symbolFolder = "",
): Promise<string> {
  const { app } = places;
  let folder = symbolFolder;
  if (folder === "") {
    const probe = await app.fileManager.getAvailablePathForAttachment(
      `inkline${inkExtension}`,
      sourcePath === "" ? noNote : sourcePath,
    );
    folder = parentPath(probe);
  } else {
    folder = await makeFolder(app, folder);
  }
  return symbolPathIn(places, folder, name);
}
