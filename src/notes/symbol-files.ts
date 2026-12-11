// What Inkline's work on symbol files shares for one load of the plugin.
//
// Obsidian makes a new instance of the plugin for each load, and main.ts makes
// one SymbolFiles in it, once, which the editors it opens and its library
// views are given. Each load has its own, so nothing of one load's writes
// waits on, or is refused by, another's.

import { normalizePath, type App, type TFile } from "obsidian";
import type { RenameFiles } from "../vault/renames.ts";
import { SymbolWrites } from "../vault/symbol-writes.ts";
import { saveOpenNotes } from "./note-insertion.ts";

/**
 * What Inkline's writes and renames of symbol files share: what a rename is
 * given, as {@link RenameFiles} says, and the line of writes.
 */
export interface SymbolFiles extends RenameFiles<TFile> {
  readonly app: App;
  /**
   * Aborts as the plugin unloads. What looks at it, and what then stops, is
   * said where it is read: `SymbolWrites`, the renames, and the editors' saves.
   */
  readonly unloaded: AbortSignal;
  /**
   * Every write of a symbol's file, in one line, with the look an editor's
   * save takes, as {@link SymbolWrites} says.
   */
  readonly writes: SymbolWrites<TFile>;
  /**
   * The symbols Obsidian is renaming for Inkline, from the call to its
   * `renameFile` until that ends, which lasts as long as its question about
   * links. A second rename of one of them is refused at once, as a failed
   * rename is, rather than waiting behind the first for as long as that takes.
   *
   * This covers Inkline's own renames of one symbol, not every rename Obsidian
   * puts off. Asked for a rename of any file while it is moving the files of
   * another, Obsidian takes it into that one: it says it has renamed the file
   * at once, and moves it once the other's moves end, so nothing could tell
   * whether the name was given. `renameSaved` asks only once Obsidian is moving
   * nothing, where `moveWaits` can see that. Where it cannot, `watchMove` finds
   * the file not yet moved when Obsidian says it is done.
   */
  readonly beingRenamed: WeakSet<TFile>;
  /**
   * How long, in milliseconds, a save or a rename goes on before a person is
   * told that it waits for Obsidian, as file-writes.ts's `stalledAfter` says,
   * read as each one starts.
   */
  readonly stalledAfter: () => number;
}

/**
 * The path of the file named `name` in `folder`, as the vault makes paths,
 * with Obsidian's `normalizePath`.
 */
function pathIn(folder: string, name: string): string {
  return normalizePath(folder === "" ? name : `${folder}/${name}`);
}

/**
 * The {@link SymbolFiles} of one load of the plugin: its `folder`, where a
 * save that makes a symbol's file writes it first, `unloaded`, which aborts as
 * the load ends, `refreshed`, which has the text index read a file a save
 * wrote, and `stalledAfter`, the plugin's wait before a save or a rename is
 * said to wait.
 */
export function symbolFiles(
  app: App,
  folder: string,
  unloaded: AbortSignal,
  refreshed: (file: TFile) => Promise<void>,
  stalledAfter: () => number,
): SymbolFiles {
  return {
    app,
    unloaded,
    writes: new SymbolWrites({
      vault: app.vault,
      folder,
      unloaded,
      refreshed,
      pathIn,
      stalledAfter,
    }),
    beingRenamed: new WeakSet(),
    stalledAfter,
    pathIn,
    saveOpenNotes: (signal) => saveOpenNotes(app, signal),
  };
}
