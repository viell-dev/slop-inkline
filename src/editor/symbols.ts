// Opening the editor on symbols: a new one at a note's cursor, a new one that
// no note inserts, one already in the vault, one started from another, and a
// kept draft, from the list of drafts or a symbol that does not open, with what
// each one's save does to the vault and the note. Writing a symbol's file is in
// src/notes/symbol-writes.ts, renaming it in renames.ts there, where a new one
// goes in symbol-paths.ts and symbol-folders.ts, and putting its embed in a
// note in note-insertion.ts; this module puts them together, as the editor's
// saves.

import {
  ConfirmationModal,
  FuzzySuggestModal,
  MarkdownView,
  Notice,
  SuggestModal,
  TFile,
  prepareSimpleSearch,
  type App,
  type FuzzyMatch,
} from "obsidian";
import { drawingOf, fingerprintOf, isInkPath } from "../format/ink-file.ts";
import { imageHeight, toBase64 } from "../format/record.ts";
import { readFileText, type SymbolText } from "../format/text.ts";
import {
  decodePng,
  drawableBase,
  openInk,
  openPicture,
  saveInk,
  type EditableInk,
} from "../ink/canvas.ts";
import { emptyDocument } from "../ink/document.ts";
import {
  sameTarget,
  type CreatedFile,
  type Draft,
  type DraftStore,
  type DraftTarget,
} from "./drafts.ts";
import {
  createdFile,
  folderOf,
  folderText,
  listDrafts,
  listedDetail,
  listedName,
  listedSearchTexts,
  listedPlace,
  recoveredName,
  recoveredTarget,
  recoveryQuestion,
  type AsNewSymbol,
  type FileState,
  type Listed,
} from "./recovery.ts";
import type {
  EditorOptions,
  EditorTools,
  SymbolCopy,
  SymbolUses,
} from "./editor.ts";
import { InkEditorModal } from "./modal.ts";
import { visibleWidth } from "./view.ts";
import type { InsertionPoint } from "../notes/insertion.ts";
import { embedFor } from "../notes/embeds.ts";
import { showFolderLine } from "../notes/folder-line.ts";
import {
  CutShort,
  PathTaken,
  RenameDisturbed,
  watchSave,
  type RenameWait,
  type SaveWait,
} from "../notes/file-writes.ts";
import type { SymbolFiles } from "../notes/symbol-files.ts";
import {
  cutShortReason,
  NotListed,
  takenReason,
} from "../notes/symbol-writes.ts";
import { parentPath, present, stillAlive, toBuffer } from "../notes/vault.ts";
import {
  shownGuides,
  symbolScaleRange,
  type EditorMode,
  type Settings,
} from "../settings.ts";
import { sameInkName, symbolStem, type NameChoice } from "../notes/names.ts";
import { spansWithin } from "../notes/search.ts";
import { makeFolder, newSymbolPath } from "../notes/symbol-folders.ts";
import {
  chosen,
  claimName,
  claimNameInVault,
  nameTaken,
  symbolPathIn,
} from "../notes/symbol-paths.ts";
import {
  matchSymbols,
  renderSymbol,
  SymbolSearch,
  type SymbolMatch,
  type SymbolTexts,
} from "../notes/suggest.ts";
import { isBlank } from "../notes/text-fields.ts";
import { markNotice, message } from "../notices.ts";
import {
  existingEmbed,
  followRename,
  insertEmbed,
  returnFocus,
  targetOf,
  type Target,
} from "../notes/note-insertion.ts";
import { renameSaved, renamingOf, type Renaming } from "../notes/renames.ts";

/**
 * How many numbers a new symbol's first save tries, as files keep coming to
 * the path it found free, before it says so.
 */
const attemptsToMake = 3;

/**
 * How long, in milliseconds, opening a symbol goes on before a notice says so.
 * An ordinary symbol takes a tenth of this, and one near the format's limit a
 * second or more, while Obsidian goes on answering.
 */
const openingNoticeAfter = 300;

/** What the plugin lends the editors it opens. */
export interface EditorHost extends SymbolFiles {
  /** Inkline's settings as they are now. */
  readonly settings: () => Settings;
  /** Tracks open editors, so that unloading can close them. */
  readonly lifecycle: NonNullable<EditorOptions["lifecycle"]>;
  /** The vault's drafts. */
  readonly drafts: DraftStore;
  /** What the vault's symbols say about themselves, as far as it is read. */
  readonly texts: SymbolTexts;
  /**
   * Brings forward the editor open on the ink at `path`, in a modal or a tab,
   * and gives it, or undefined if none is open.
   */
  readonly revealEditor: (path: string) => OpenEditor | undefined;
  /**
   * Opens `file` in the full editor, in a tab of its own, which reads it as
   * {@link readEditor} does, offering the draft whose id is `first` first.
   */
  readonly openPage: (file: TFile, first?: string) => Promise<void>;
  /**
   * Opens a new ink that no note inserts in the full editor, in a tab of its
   * own, with the options {@link newInkEditor} gives.
   */
  readonly openNewPage: (place: NewInkPlace) => Promise<void>;
  /**
   * The ids of the drafts that full editors' tabs go on with, loaded or not:
   * Obsidian loads a tab of its layout only once it is shown, so until then
   * only its state names its draft, which no other editor is to offer.
   */
  readonly tabDrafts: () => ReadonlySet<string>;
}

/** An editor found open on an ink, which {@link EditorHost} brought forward. */
export interface OpenEditor {
  /** The id of the draft that keeps its work, once it has loaded. */
  readonly draftId: string | undefined;
}

/**
 * A file that a new symbol's first save made, or was making: by its path,
 * and, once it is found, as the vault's file, which follows renames.
 */
interface Claim extends CreatedFile {
  readonly file?: TFile;
}

/**
 * How many links the vault's notes have to the file at `path`, embeds
 * among them, and how many notes they are in, as Obsidian last indexed them.
 */
function usesOf(app: App, path: string): SymbolUses {
  let links = 0;
  let notes = 0;
  for (const targets of Object.values(app.metadataCache.resolvedLinks)) {
    const count = targets[path] ?? 0;
    if (count <= 0) continue;
    links += count;
    notes++;
  }
  return { links, notes };
}

/**
 * Makes a new symbol's file, at the path `pathFor` finds for it under `name`,
 * as {@link newSymbolPath} or {@link symbolPathIn} does, and returns it.
 * `claimed` hears each path before anything is written there, for the first
 * save's claim and draft. A file that comes to the path in the
 * moment between finding it free and making the file, as by another plugin or
 * a sync tool working through Obsidian, is left as it is (#388): a name typed
 * for the symbol is refused, as it would have been had the file come first,
 * and a numbered symbol takes the next free number, up to three times. Once
 * Inkline is disabled, nothing more is made.
 *
 * A write of its own file that stops part-way, as on a full disk, leaves
 * nothing at the path, but the copy that puts that file in place can leave
 * the start of it there, as `SymbolWrites.make` says. `claimed` then hears
 * that path again with a fingerprint of what was left, which the claim keeps
 * as what the file may hold, so that the next save takes that file as its own,
 * while it still holds that, and writes it whole (#425), rather than leave it
 * for good and take another name, or refuse the name typed. A file that took
 * its place meanwhile, as one a sync tool brought, is left as it is (#560).
 *
 * `ready` runs once each path is found, after the waits that finding it
 * takes and just before it is claimed and the file made, and throws to
 * refuse the save: a check of the vault that one of those waits could
 * outdate belongs there.
 */
async function makeNewSymbol(
  host: EditorHost,
  pathFor: () => Promise<string>,
  name: NameChoice,
  claimed: (path: string, left?: string) => void,
  buffer: ArrayBuffer,
  told: SaveWait,
  ready: () => void = () => undefined,
): Promise<TFile> {
  const { app } = host;
  for (let tries = 1; ; tries++) {
    const path = await pathFor();
    stillAlive(host.unloaded);
    ready();
    claimed(path);
    try {
      return await watchSave(
        host.writes.make(path, buffer),
        told,
        host.stalledAfter(),
      );
    } catch (error) {
      if (error instanceof CutShort) {
        claimed(path, await fingerprintOf(error.held));
        const at = path.slice(path.lastIndexOf("/") + 1);
        throw new Error(
          cutShortReason(error.message, at, error.held, new Uint8Array(buffer)),
        );
      }
      if (!(error instanceof PathTaken)) throw error;
      if (name.kind === "name") claimName(host, parentPath(path), name.name);
      if (name.kind === "name" || tries >= attemptsToMake) {
        throw new PathTaken(await takenReason(app.vault, path));
      }
    }
  }
}

/**
 * Throws if the disk holds, at the claim's path, the part that a cut-short
 * write of the save's own left there (#425), as its `previous` says, and the
 * vault does not list it yet. After a copy that stopped part-way, Obsidian
 * lists the part it left only once its watch of the disk sees it. A save
 * meanwhile would find the path taken, go on to another, and claim that one,
 * so that the part stayed for good, or, with a name typed, the name was
 * refused until the part was deleted by hand. This keeps the claim, for the
 * next save to take that file as its own once it is listed.
 */
async function waitForOwnPart(app: App, claim: Claim): Promise<void> {
  const { path, previous } = claim;
  if (
    previous === undefined ||
    app.vault.getAbstractFileByPath(path) !== null
  ) {
    return;
  }
  const held = await app.vault.adapter.readBinary(path).catch(() => undefined);
  if (
    held === undefined ||
    (await fingerprintOf(new Uint8Array(held))) !== previous
  ) {
    return;
  }
  const name = path.slice(path.lastIndexOf("/") + 1);
  throw new Error(
    `${name} holds what was written before it stopped, which Obsidian has not listed yet; save again in a moment`,
  );
}

/**
 * The claimed file and a fingerprint of what it holds, if that is what was
 * last written there, or what it held before a write that may not have
 * happened: one that an interrupted first save made, unchanged since. A file
 * that changes while it is read is left alone.
 */
async function claimedFile(
  app: App,
  claim: Claim,
): Promise<{ file: TFile; fingerprint: string } | undefined> {
  const file = claim.file ?? app.vault.getFileByPath(claim.path);
  if (file === null || !present(app.vault, file)) return undefined;
  const { mtime, size } = file.stat;
  const bytes = new Uint8Array(await app.vault.readBinary(file));
  const fingerprint = await fingerprintOf(bytes);
  if (fingerprint !== claim.fingerprint && fingerprint !== claim.previous) {
    return undefined;
  }
  return present(app.vault, file) &&
    file.stat.mtime === mtime &&
    file.stat.size === size
    ? { file, fingerprint }
    : undefined;
}

/**
 * Gives a symbol's file the path {@link renamingOf} found, through Obsidian, so
 * that the links to it follow as its settings say; returns whether the file has
 * that name now, or no rename was requested. The drawing is written by then, so
 * a rename that fails says so in a notice and leaves the file as it is, rather
 * than failing the save. A save that wrote to another file than the one
 * checked, as after that one was deleted, renames nothing: it is not the file
 * checked. Nothing is renamed once Inkline is disabled, which saving the notes
 * first leaves time for. A rename that something came between once Obsidian
 * had it, or that Obsidian failed with the file renamed, says what happened,
 * whatever the file's name now.
 */
async function rename(
  files: SymbolFiles,
  renaming: Renaming<TFile> | undefined,
  wait: RenameWait,
): Promise<boolean> {
  if (renaming === undefined) return true;
  try {
    await renameSaved(files, renaming, wait);
    return true;
  } catch (error) {
    const { fileName } = renaming;
    if (error instanceof RenameDisturbed) {
      markNotice(new Notice(`${fileName} is saved, but ${error.message}`));
      return error.renamed;
    }
    markNotice(
      new Notice(
        `${fileName} is saved, but could not be renamed: ${message(error)}`,
      ),
    );
    return false;
  }
}

/**
 * Opens the editor for a new symbol in the note `view` shows, at its cursor.
 * Nothing is created until the first save, which creates the file and then
 * inserts its embed. If the insertion fails, the file is kept and the next
 * save tries the insertion again; later saves update the file.
 *
 * Until the embed is inserted, the editor's draft names the file the first
 * save made, or is making, so that a draft restored after an interruption
 * finishes that save: it writes over that file, if it is unchanged, rather
 * than make another, and inserts the embed once.
 */
export function insertSymbol(host: EditorHost, view: MarkdownView): void {
  const target = targetOf(view);
  if (target !== undefined) newSymbol(host, target);
}

/**
 * Opens the editor for a new symbol offered from the insert trigger's list,
 * as {@link insertSymbol} does, with `name` in its name field. `typed`, the
 * trigger and name just before the cursor of `view`'s note, stays there while
 * the editor is open, so that closing it without saving leaves the note as it
 * was; the first save puts the embed in its place, or, if the note changed
 * meanwhile, beside it, as any new symbol's goes, as `placeEmbed` says.
 * That save refuses `name` if an ink in any folder has it by then, as the
 * offer was for a name no ink had.
 */
export function insertOfferedSymbol(
  host: EditorHost,
  view: MarkdownView,
  name: string,
  typed: string,
): void {
  const target = targetOf(view, typed);
  if (target !== undefined) newSymbol(host, target, undefined, name);
}

/**
 * Lists the vault's symbols to search, and inserts the one chosen in the note
 * `view` shows, as a new symbol's embed goes in: at its cursor now, found
 * again once the choice is made, since the note can change meanwhile. The
 * list closes as `unloaded` aborts, when Inkline unloads, and nothing is
 * inserted from it after that.
 */
export function insertExistingSymbol(
  app: App,
  texts: SymbolTexts,
  view: MarkdownView,
  unloaded: AbortSignal,
): void {
  const target = targetOf(view);
  if (target === undefined) return;
  new SymbolSearch(app, texts, target.file.path, unloaded, (embed) => {
    // The list has closed by now, and has given the note the focus back.
    insertEmbed(app, target, embed, true)
      .then(() => {
        if (!unloaded.aborted) returnFocus(app, target);
      })
      .catch((error: unknown) => {
        markNotice(
          new Notice(`The ink could not be inserted: ${message(error)}`),
        );
      });
  }).open();
}

/**
 * The tools an editor starts with when it follows no other: Draw, with the
 * brush and guides the settings choose, and no grid.
 */
function startingTools(settings: Settings): EditorTools {
  return {
    width: settings.brushWidth,
    grid: false,
    guides: settings.guides,
  };
}

/**
 * Opens the editor for a new symbol whose embed goes to `target`, as
 * {@link insertSymbol} describes, starting with `tools` when it follows
 * another, and with `offered` in its name field when it was offered under it.
 * Its Next opens one more, whose embed follows this one's.
 */
function newSymbol(
  host: EditorHost,
  target: Target,
  tools?: EditorTools,
  offered?: string,
): void {
  const { app } = host;
  const note = target.file;
  /** Where the next symbol's embed goes, once this one's is in the note. */
  let after: InsertionPoint | undefined;
  /**
   * The symbol's file once made, a fingerprint of what was last written
   * there, and of what it held before while that write is under way.
   */
  let made:
    | {
        file: TFile;
        fingerprint: string;
        previous: string | undefined;
      }
    | undefined;
  /** A file being made, or one that a restored draft's first save made. */
  let claim: Claim | undefined;
  /** Whether `made` came from a claim, and so may be in the note already. */
  let adopted = false;
  let inserted = false;
  new InkEditorModal(app, {
    title: "New ink",
    ...(offered === undefined ? {} : { startingName: offered }),
    document: emptyDocument,
    center: visibleWidth / 2,
    tools: tools ?? startingTools(host.settings()),
    guideLines: () => shownGuides(host.settings()),
    gridCells: () => host.settings().gridCells,
    sharedBrushSize: host.settings().sharedBrushSize,
    buttonLabels: host.settings().buttonLabels,
    // A new symbol starts with no text, even after Next, as what someone takes
    // one symbol to be says nothing of the next.
    next: (chosen) => {
      // A note deleted after this symbol went in has nowhere for the next.
      const gone =
        after !== undefined &&
        !host.unloaded.aborted &&
        !present(app.vault, note);
      if (after === undefined || host.unloaded.aborted || gone) {
        // No editor takes the picture over.
        chosen.picture?.image.close();
        if (gone) {
          markNotice(
            new Notice(
              `No next ink was started, as the note it was for, ${note.basename}, was deleted.`,
            ),
          );
        }
        return;
      }
      // Only the first takes the place of what was typed.
      newSymbol(host, { view: target.view, file: note, point: after }, chosen);
    },
    drafts: {
      store: host.drafts,
      // A tab not loaded yet goes on with its own, as a new ink's started in
      // this note can be.
      taken: host.tabDrafts,
      // Once inserted, the symbol is its file, whatever the note does.
      target: () => {
        if (made !== undefined && inserted) {
          return { kind: "file", path: made.file.path };
        }
        const file =
          made === undefined
            ? claim && {
                path: claim.file?.path ?? claim.path,
                fingerprint: claim.fingerprint,
                ...(claim.previous === undefined
                  ? {}
                  : { previous: claim.previous }),
              }
            : {
                path: made.file.path,
                fingerprint: made.fingerprint,
                ...(made.previous === undefined
                  ? {}
                  : { previous: made.previous }),
              };
        return file === undefined
          ? { kind: "new", note: note.path }
          : { kind: "new", note: note.path, file };
      },
      restored: (draft) => {
        if (made !== undefined || draft.target.kind !== "new") return;
        const created = draft.target.file;
        const found =
          created === undefined ? null : app.vault.getFileByPath(created.path);
        claim =
          created === undefined || found === null
            ? created
            : { ...created, file: found };
      },
    },
    lifecycle: {
      ...host.lifecycle,
      closed: (editor) => {
        host.lifecycle.closed(editor);
        if (host.unloaded.aborted || (tools === undefined && !inserted)) return;
        // Following another, this one's point is just after that symbol.
        returnFocus(app, target, after ?? target.point);
      },
    },
    copyFrom: (closed) => copySymbol(host, closed),
    file: () => made && host.writes.symbolFile(made.file.path),
    // Until the embed is inserted, the draft is kept before each write, so
    // that it names the file and the bytes even after a crash. If storage
    // refuses it, the write goes ahead: the file then holds the drawing.
    // The editor learns what the file holds as soon as it is adopted or
    // written, so that a later failure leaves it still compared.
    write: async (bytes, _record, keepDraft, holds, typed, check, wait) => {
      stillAlive(host.unloaded);
      // Checked before anything is written, so that a refused name leaves
      // the vault as it was.
      const name = chosen(typed, made?.file);
      // Compare the requested name and the file's name together, before a
      // hash can yield to an external rename. An unchanged name keeps that
      // rename instead of taking the file back to its name before the save.
      let renaming =
        made === undefined ? undefined : renamingOf(host, made.file, name);
      let named = true;
      const fingerprint = await fingerprintOf(bytes);
      if (made === undefined && claim !== undefined) {
        const claimed = await claimedFile(app, claim);
        if (claimed !== undefined) {
          made = { ...claimed, previous: undefined };
          adopted = true;
          holds(claimed.fingerprint);
          renaming = renamingOf(host, made.file, name);
        } else {
          await waitForOwnPart(app, claim);
        }
      }
      stillAlive(host.unloaded);
      if (made === undefined) {
        // Offered as a name no ink had, so one that an ink in another folder
        // has by now is refused as well; a file a cut-short save of its own
        // left at the claim's path is not another ink. Checked before the
        // path is found, which can make folders, and again once it is, as an
        // ink can arrive while that waits.
        const claimOffered = (): void => {
          if (
            offered !== undefined &&
            name.kind === "name" &&
            sameInkName(name.name, offered)
          ) {
            claimNameInVault(app.vault.getFiles(), name.name, claim?.path);
          }
        };
        claimOffered();
        const file = await makeNewSymbol(
          host,
          () =>
            newSymbolPath(host, note.path, name, host.settings().symbolFolder),
          name,
          (path, left) => {
            // What a write that stopped part-way left, which the next save
            // takes as the file it made, as what it held before a write.
            claim =
              left === undefined
                ? { path, fingerprint }
                : { path, fingerprint, previous: left };
            keepDraft();
          },
          toBuffer(bytes),
          wait.told,
          claimOffered,
        );
        made = { file, fingerprint, previous: undefined };
        holds(fingerprint);
        await host.texts.refresh(file);
      } else {
        // A draft kept meanwhile names both, since the file holds either.
        const before = made.fingerprint;
        made.fingerprint = fingerprint;
        made.previous = before;
        if (!inserted) keepDraft();
        let left: string | undefined;
        try {
          made.file = await host.writes.save(
            made.file,
            bytes,
            check,
            wait.told,
            (held) => {
              left = held;
              holds(held);
            },
          );
          holds(fingerprint);
        } catch (error) {
          // A write cut short leaves what it wrote, which a draft kept now
          // names; any other failure, what the file held.
          made.previous = undefined;
          made.fingerprint = left ?? before;
          if (left !== undefined && !inserted) keepDraft();
          throw error;
        } finally {
          made.previous = undefined;
        }
        if (renaming !== undefined) {
          // Obsidian updates the links as its settings say. The embed just
          // inserted, which the answer to its question can leave as it was,
          // follows the symbol it was inserted for once the file has the name
          // given, and the next symbol goes after it. A rename refused renamed
          // nothing, and a file that has another name now, given elsewhere,
          // leaves the embed to whatever renamed it, as every other link to
          // the file is.
          const was = inserted ? embedFor(app, made.file, note.path) : "";
          stillAlive(host.unloaded);
          named = await rename(host, renaming, wait);
          // Even once Inkline is disabled: Obsidian has renamed the file by
          // then, which nothing takes back, so stopping would leave the embed
          // naming a file no longer there. This writes that one embed, and if
          // the note's editor does not show the new name within five seconds,
          // gives up with a notice. A note deleted since has no embed to
          // follow, and the symbol is saved and renamed all the same.
          if (
            inserted &&
            after !== undefined &&
            named &&
            present(app.vault, note)
          ) {
            const now = embedFor(app, made.file, note.path);
            try {
              after =
                (await followRename(app, target, after, was, now)) ?? after;
            } catch (error) {
              // Deleted as the embed was followed.
              if (present(app.vault, note)) throw error;
            }
          }
        }
      }
      if (inserted) return named;
      // Once Inkline is disabled, the editor's draft finishes the insertion.
      stillAlive(host.unloaded);
      const saved = made.file;
      const embed = embedFor(app, saved, note.path);
      /**
       * Whether the note was deleted, as by sync or on another device, so
       * that there is nowhere to insert the embed. The symbol is saved, and
       * says so: an error would keep the editor open over a saved file, with
       * every save failing the same way.
       */
      const noteGone = (): boolean => {
        if (present(app.vault, note)) return false;
        markNotice(
          new Notice(
            `${saved.name} is saved, but was not inserted, as the note it was for, ${note.basename}, was deleted.`,
          ),
        );
        // Nothing is left to insert: later saves only write the file, which
        // the draft is for from now on, and Next opens no editor after it.
        inserted = true;
        return true;
      };
      if (noteGone()) return named;
      let existing: InsertionPoint | undefined;
      try {
        existing = adopted
          ? await existingEmbed(app, target, saved, embed)
          : undefined;
      } catch (error) {
        // Deleted as it was read.
        if (noteGone()) return named;
        throw error;
      }
      // A read that ends well can still end after the note was deleted, or
      // replaced by another at its path, which must not take the embed.
      if (noteGone()) return named;
      if (existing === undefined) {
        stillAlive(host.unloaded);
        try {
          after = await watchSave(
            insertEmbed(app, target, embed),
            wait.told,
            host.stalledAfter(),
          );
        } catch (error) {
          // Deleted as the embed was being written.
          if (noteGone()) return named;
          throw error;
        }
      } else {
        after = existing;
      }
      inserted = true;
      return named;
    },
  }).open();
}

/** Says that `name` is opening, as {@link sayWhileSlow} says. */
function sayOpening(name: string): () => void {
  return sayWhileSlow(`Opening ${name}…`);
}

/**
 * Says `text` if what it is about goes on for long, as nothing else shows it:
 * Obsidian keeps answering meanwhile. Returns what ends that.
 */
function sayWhileSlow(text: string): () => void {
  let notice: Notice | undefined;
  const timer = window.setTimeout(() => {
    notice = markNotice(new Notice(text, 0));
  }, openingNoticeAfter);
  return () => {
    window.clearTimeout(timer);
    notice?.hide();
  };
}

/** How many modals are open, the top one holding the keyboard. */
function modalCount(): number {
  return activeDocument.querySelectorAll(".modal-container").length;
}

/**
 * Asks which of the vault's symbols to start from, by its path, or by what one
 * says about itself, and then by pieces of its name and what it says, as the
 * other lists find symbols.
 */
class SymbolChoice extends FuzzySuggestModal<TFile> {
  readonly #symbols: readonly TFile[];
  readonly #texts: SymbolTexts;
  readonly #chosen: (file: TFile | undefined) => void;
  /**
   * The symbols that the list now showing found by a value, or by pieces,
   * with what they were found by.
   */
  #found = new Map<TFile, SymbolMatch>();
  #done = false;

  constructor(
    app: App,
    symbols: readonly TFile[],
    texts: SymbolTexts,
    chosen: (file: TFile | undefined) => void,
  ) {
    super(app);
    this.#symbols = symbols;
    this.#texts = texts;
    this.#chosen = chosen;
    this.setPlaceholder("Start from which ink?");
    // Plain Tab chooses the highlighted row, as Enter does; Shift+Tab stays
    // unchanged (#657).
    this.scope.register([], "Tab", (evt) => {
      this.selectActiveSuggestion(evt);
      return false;
    });
  }

  override getSuggestions(query: string): FuzzyMatch<TFile>[] {
    const byPath = super.getSuggestions(query);
    const listed = new Set(byPath.map(({ item }) => item));
    // Matches by pieces come last, for those the path did not match.
    const found = matchSymbols(this.app, this.#texts, query, "").filter(
      (match) =>
        match.pieces === undefined
          ? match.found !== undefined
          : !listed.has(match.file),
    );
    this.#found = new Map(found.map((match) => [match.file, match]));
    const unlisted = ({ file, score }: SymbolMatch): FuzzyMatch<TFile> => ({
      item: file,
      match: { score, matches: [] },
    });
    return [
      ...[
        ...byPath,
        ...found
          .filter(
            ({ file, pieces }) => pieces === undefined && !listed.has(file),
          )
          .map(unlisted),
      ].sort((a, b) => b.match.score - a.match.score),
      ...found.filter(({ pieces }) => pieces !== undefined).map(unlisted),
    ];
  }

  override getItems(): TFile[] {
    return [...this.#symbols];
  }

  override getItemText(file: TFile): string {
    return file.path;
  }

  override renderSuggestion(
    { item: file, match }: FuzzyMatch<TFile>,
    el: HTMLElement,
  ): void {
    const found = this.#found.get(file);
    // A match of the path shows the letters in the name, which ends it.
    const name = symbolStem(file.name) ?? file.basename;
    renderSymbol(this.app, file, el, {
      ...(found?.found === undefined ? {} : { found: found.found }),
      nameSpans:
        found?.pieces === undefined
          ? spansWithin(
              match.matches,
              file.path.length - file.name.length,
              name.length,
            )
          : (found.nameSpans ?? []),
    });
  }

  override onChooseItem(file: TFile): void {
    this.#done = true;
    this.#chosen(file);
  }

  override onClose(): void {
    // A choice closes the modal before it is reported, so wait for it.
    void Promise.resolve().then(() => {
      if (!this.#done) this.#chosen(undefined);
    });
  }
}

/**
 * Asks which symbol to start a new one from, and opens it for editing as a
 * copy; undefined when none is chosen, or with a notice when the choice
 * cannot be opened. When `closed` aborts, as when the editor that asked
 * closes, the choice closes and nothing is opened.
 */
async function copySymbol(
  host: EditorHost,
  closed: AbortSignal,
): Promise<SymbolCopy | undefined> {
  const { app } = host;
  const symbols = app.vault
    .getFiles()
    .filter((file) => isInkPath(file.path))
    .sort((a, b) => a.path.localeCompare(b.path));
  if (symbols.length === 0) {
    markNotice(new Notice("There are no inks to start from yet."));
    return undefined;
  }
  // Read as a call: the signal can abort while this waits.
  const ended = (): boolean => closed.aborted;
  if (ended()) return undefined;
  const file = await new Promise<TFile | undefined>((resolve) => {
    const choice = new SymbolChoice(app, symbols, host.texts, resolve);
    closed.addEventListener(
      "abort",
      () => {
        choice.close();
      },
      { once: true },
    );
    choice.open();
  });
  if (file === undefined || ended() || host.unloaded.aborted) return undefined;
  let opened;
  let text;
  const stopSaying = sayOpening(file.name);
  try {
    const bytes = new Uint8Array(await app.vault.readBinary(file));
    const ink = await openInk(bytes);
    // A copy starts from what the file shows, and leaves the file as it is.
    opened = ink.kind === "damaged" ? await openPicture(bytes) : ink;
    text = await readFileText(bytes);
  } catch (error) {
    markNotice(new Notice(`Could not open ${file.name}: ${message(error)}`));
    return undefined;
  } finally {
    stopSaying();
  }
  if (ended()) return undefined;
  if (opened.kind === "newer-version") {
    markNotice(
      new Notice(
        `${file.name} was saved by a newer version of Inkline. Update Inkline to start from it.`,
      ),
    );
    return undefined;
  }
  return {
    name: symbolStem(file.name) ?? file.basename,
    ink: opened,
    hasText: !isBlank(text),
  };
}

/** The symbol being read to open, which a later open takes the place of. */
let opening: { readonly file: TFile } | undefined;

/**
 * Opens an existing symbol file in the editor `mode` names, the full editor in
 * a tab or the quick editor in a modal, reporting any failure; by default, in
 * the one that Default editor mode chooses. An ink open already, in either,
 * comes forward instead, with its drawing and history as they are. A large
 * one takes a moment to read, and asking for it again meanwhile, as with a
 * second click, goes on with the same read rather than opening it twice. The
 * draft whose id is `first`, as one chosen from the list of drafts, is the
 * one offered, while it is kept for the file; otherwise the newest is.
 */
export async function editSymbol(
  host: EditorHost,
  file: TFile,
  {
    first,
    mode = host.settings().editorMode,
  }: { readonly first?: string; readonly mode?: EditorMode } = {},
): Promise<void> {
  // A symbol's menu can stay open after Inkline unloads, with Edit symbol in it.
  if (host.unloaded.aborted || opening?.file === file) return;
  const open = host.revealEditor(file.path);
  if (open !== undefined) {
    // Another draft of it waits until that editor closes, which keeps its own.
    if (first !== undefined && first !== open.draftId) {
      markNotice(
        new Notice(
          `${file.name} is open already, so that draft was not restored. Close its editor, then choose the draft again.`,
        ),
      );
    }
    return;
  }
  const mine = { file };
  opening = mine;
  try {
    if (mode === "tab") {
      await host.openPage(file, first);
    } else {
      await openEditor(host, file, () => opening === mine, first);
    }
  } finally {
    if (opening === mine) opening = undefined;
  }
}

/** Why a symbol's file does not open. */
interface Refusal {
  /** What a notice says of it. */
  readonly notice: string;
  /** Why, as {@link Unopened} has it. */
  readonly reason: string;
}

/**
 * What reading a symbol's file for its editor found: what it holds, that a
 * newer version of Inkline saved it, or that it could not be read, as when it
 * is not a whole PNG, or that its strokes cannot be.
 */
type SymbolReading =
  | {
      readonly kind: "read";
      readonly opened: EditableInk;
      readonly fingerprint: string;
      readonly drawing: string | undefined;
      readonly text: SymbolText;
    }
  | { readonly kind: "newer" }
  | ({ readonly kind: "failed" } & Refusal)
  | ({ readonly kind: "damaged" } & Refusal);

/**
 * Reads `file` for its editor: what it holds, that a newer version of Inkline
 * saved it, or why it does not open, which the list of drafts goes by too, so
 * that a draft is listed exactly when its file would not open.
 */
async function readForEditing(app: App, file: TFile): Promise<SymbolReading> {
  let opened;
  let fingerprint;
  let drawing;
  let text;
  try {
    const bytes = new Uint8Array(await app.vault.readBinary(file));
    opened = await openInk(bytes);
    fingerprint = await fingerprintOf(bytes);
    drawing = await drawingOf(bytes);
    text = await readFileText(bytes);
  } catch (error) {
    return {
      kind: "failed",
      notice: `Could not open ${file.name}: ${message(error)}`,
      reason: message(error),
    };
  }
  if (opened.kind === "newer-version") return { kind: "newer" };
  if (opened.kind === "damaged") {
    return {
      kind: "damaged",
      notice: `The strokes in ${file.name} cannot be read, so it was not opened, which keeps them as they are. To go on from what it shows, use Copy from in a new ink.`,
      reason: "its strokes cannot be read",
    };
  }
  return { kind: "read", opened, fingerprint, drawing, text };
}

/**
 * Says that `file` did not open, as `refusal` says why. An editor offers a
 * draft only for a symbol that opens at the path the draft was kept for, so
 * when the vault keeps one for this file, it asks whether to open the newest
 * as a new symbol instead, if `ask`: not once a modal opened over the one the
 * person was in, which a question would take the keys from. Otherwise the
 * notice says the draft is kept, and how to get it back. A new symbol's draft
 * is not counted, as a new symbol in its note offers it. The draft whose id is
 * `first` is asked about, rather than the newest, while it is kept for the
 * file. Nothing is read once Inkline is unloading, as reading the drafts drops
 * expired ones.
 */
function didNotOpen(
  host: EditorHost,
  file: TFile,
  refusal: Refusal,
  ask: boolean,
  first: string | undefined,
): void {
  const drafts = host.unloaded.aborted
    ? []
    : host.drafts.forTarget({ kind: "file", path: file.path });
  const draft = drafts.find(({ id }) => id === first) ?? drafts[0];
  if (draft === undefined) {
    markNotice(new Notice(refusal.notice));
    return;
  }
  if (ask) {
    askRecovery(host, {
      draft,
      path: file.path,
      unopened: { kind: "unreadable", reason: refusal.reason },
    });
    return;
  }
  // The reason a file could not be read ends with no full stop of its own.
  const stop = /[.!?…]$/.test(refusal.notice) ? "" : ".";
  markNotice(
    new Notice(
      `${refusal.notice}${stop} Unsaved changes to it are kept as a draft. To get them back, run Inkline: Recover drafts from the command palette.`,
    ),
  );
}

/**
 * Reads `file` and opens the quick editor on it, unless the person went on to
 * something else meanwhile. The newest open is the one they want, which
 * `wanted` says. A modal opened since has the keyboard, and an editor coming up
 * over it would take the keys and the pointer from someone typing or drawing
 * there, so that nothing there is lost, and the notice says to open this again.
 * The draft whose id is `first` is offered first, as {@link editSymbol} says.
 */
async function openEditor(
  host: EditorHost,
  file: TFile,
  wanted: () => boolean,
  first: string | undefined,
): Promise<void> {
  const modals = modalCount();
  const options = await readEditor(host, file, {
    ...(first === undefined ? {} : { first }),
    wanted,
    mayAsk: () => modalCount() === modals,
  });
  if (options === undefined) return;
  if (modalCount() > modals) {
    markNotice(
      new Notice(
        `${file.name} did not open, as another window opened while it was being read. Open it again when you are ready.`,
      ),
    );
    return;
  }
  new InkEditorModal(host.app, options).open();
}

/** What opening a symbol's editor goes by, beside its file. */
export interface EditorRequest {
  /** The draft to offer first, as one chosen from the list of drafts. */
  readonly first?: string;
  /**
   * Whether `first` is the editor's own from before, which it goes on with
   * without asking, as a tab reopened at startup does.
   */
  readonly resume?: boolean;
  /** Whether the person still wants this, as the newest request. */
  readonly wanted: () => boolean;
  /**
   * Whether a question can come up now, where the person asked: not once a
   * modal opened over the one they were in, which it would take the keys from.
   */
  readonly mayAsk: () => boolean;
}

/**
 * Reads `file` for an editor, and gives the options it opens with, or says
 * why it does not open and gives undefined: as when it cannot be read, a
 * newer version of Inkline saved it, or the person went on to something else
 * meanwhile, as `request` says. A refusal for a file that the vault keeps a
 * draft of asks whether to open that draft as a new symbol, if it may.
 */
export async function readEditor(
  host: EditorHost,
  file: TFile,
  request: EditorRequest,
): Promise<EditorOptions | undefined> {
  const { app } = host;
  const { first, resume, wanted } = request;
  let reading;
  const stopSaying = sayOpening(file.name);
  try {
    reading = await readForEditing(app, file);
  } finally {
    stopSaying();
  }
  /** Whether a question can come up now, where the person asked. */
  const free = (): boolean =>
    !host.unloaded.aborted && wanted() && request.mayAsk();
  if (reading.kind === "failed") {
    didNotOpen(host, file, reading, free(), first);
    return undefined;
  }
  // Inkline may have been disabled while the file was read.
  if (host.unloaded.aborted || !wanted()) return undefined;
  if (reading.kind === "newer") {
    markNotice(
      new Notice(
        `${file.name} was saved by a newer version of Inkline. Update Inkline to edit it.`,
      ),
    );
    return undefined;
  }
  if (reading.kind === "damaged") {
    didNotOpen(host, file, reading, free(), first);
    return undefined;
  }
  const { opened, fingerprint, drawing, text } = reading;
  /** The symbol's file: the one opened, or the one a save made again. */
  let symbol = file;
  return {
    title: "Ink",
    tools: startingTools(host.settings()),
    guideLines: () => shownGuides(host.settings()),
    gridCells: () => host.settings().gridCells,
    sharedBrushSize: host.settings().sharedBrushSize,
    buttonLabels: host.settings().buttonLabels,
    name: symbolStem(file.name) ?? file.basename,
    document: opened.document,
    ...(opened.base === undefined ? {} : { base: opened.base }),
    carried: opened.carried,
    ...(opened.picture === true ? { picture: true } : {}),
    text,
    center: opened.width / 2,
    width: opened.width,
    fingerprint,
    ...(drawing === undefined ? {} : { drawing }),
    drafts: {
      store: host.drafts,
      // The file's path follows renames.
      target: () => ({ kind: "file", path: symbol.path }),
      ...(first === undefined ? {} : { first }),
      ...(resume === true ? { resume } : {}),
    },
    lifecycle: host.lifecycle,
    file: () => host.writes.symbolFile(symbol.path),
    write: async (saved, _record, _keepDraft, holds, typed, check, wait) => {
      stillAlive(host.unloaded);
      const renaming = renamingOf(host, symbol, chosen(typed, symbol));
      symbol = await host.writes.save(symbol, saved, check, wait.told, holds);
      stillAlive(host.unloaded);
      return rename(host, renaming, wait);
    },
    uses: () => usesOf(app, symbol.path),
  };
}

/**
 * Asks whether to open `found`'s draft as a new symbol, as
 * {@link recoverDraft} does, or to discard it, holding the draft meanwhile so
 * that no editor or other question takes it. Not now keeps it for another
 * time. The question closes as Inkline unloads, and does nothing after that.
 */
function askRecovery(host: EditorHost, found: AsNewSymbol): void {
  const { app, drafts, unloaded } = host;
  const { id, savedAt } = found.draft;
  drafts.hold(id);
  let answered = false;
  const question = new ConfirmationModal(app);
  const { title, content } = recoveryQuestion(
    found,
    new Date(savedAt).toLocaleString(),
  );
  question.setTitle(title);
  question.setContent(content);
  question.addButton((button) =>
    button
      .setButtonText("Open as new ink")
      .setCta()
      .setInitialFocus()
      .onClick(() => {
        answered = true;
        if (unloaded.aborted) return;
        // It can have expired while the question was open.
        if (drafts.keptAt(id) === undefined) {
          drafts.release(id);
          markNotice(new Notice("That draft is no longer kept."));
          return;
        }
        // The editor holds the draft from now on.
        recoverDraft(host, found);
      }),
  );
  question.addButton((button) =>
    button
      .setButtonText("Discard")
      .setDestructive()
      .onClick(() => {
        answered = true;
        if (!unloaded.aborted) drafts.remove(id);
        drafts.release(id);
      }),
  );
  question.addCancelButton("Not now");
  const close = (): void => {
    question.close();
  };
  unloaded.addEventListener("abort", close, { once: true });
  question.setCloseCallback(() => {
    unloaded.removeEventListener("abort", close);
    if (!answered) drafts.release(id);
  });
  question.open();
}

/**
 * A claim as a draft's target names it: at the path of its file, once found,
 * which follows renames, and without that file.
 */
function claimed(claim: Claim): CreatedFile {
  const { fingerprint, previous } = claim;
  const path = claim.file?.path ?? claim.path;
  return previous === undefined
    ? { path, fingerprint }
    : { path, fingerprint, previous };
}

/**
 * Opens the editor on `found`'s draft, which the caller holds, as a new
 * symbol: the draft's strokes, the name and text it kept, and a base layer it
 * kept itself. One it took from its file is lost with the file, as the
 * question that offers it says. Its first save inserts it nowhere, and goes:
 *
 * - for a symbol's draft, to a new file in the folder the draft's file was
 *   in, under the name the field holds, which starts as {@link recoveredName}
 *   says, or else the next number there. The notes that embed the old file
 *   still do, and show a new symbol saved at its path. A file that does not
 *   open stays as it is.
 * - for a new symbol's draft whose first save made a file, over that file, if
 *   it still holds what that save wrote, as restoring the draft in its note
 *   would finish the save: it then holds only this symbol's own earlier
 *   drawing, which the draft goes on from, and keeps its name unless another
 *   is typed. Otherwise to a new file beside it, which stays as it is.
 * - for a new symbol's draft never saved, where a new symbol of its note
 *   would go, as {@link newSymbolPath} finds it for the note's path, there
 *   or gone.
 *
 * Until the first save has made the new symbol's file, or taken over the one
 * it writes over, the editor's draft is for the symbol the old draft was kept
 * for, so that a crash, during that save too, leaves it where it was found,
 * and the editor keeps it in that draft's place; from then on it is that
 * file's, kept for it at once, before a save that takes the file over writes
 * it (#487, #502). Opened on a new symbol's draft, the editor's draft also
 * names the file its first save is making, before it writes, and what it
 * writes, as a new symbol's does, so that restoring it after a save cut short
 * finishes that save with that file only while it holds that; opened on a
 * symbol's draft, it names no such file, as {@link recoveredTarget} says. In
 * the editor, a retry writes over a file that its first save left, if it holds
 * what this wrote, rather than make another. A save that fails having left
 * nothing of its own there, as one refused because another symbol came to the
 * path, forgets that path.
 *
 * The first save's file of a new symbol's draft is claimed only once the
 * draft is restored, as a new symbol's `restored` does, so that an editor
 * left without it, as when it was saved while the draft's base layer was
 * read, writes over nothing.
 */
function recoverDraft(host: EditorHost, found: AsNewSymbol): void {
  const { draft, path } = found;
  const { target } = draft;
  const created = createdFile(draft);
  /**
   * The folder a first save that makes a file uses, or undefined for a new
   * symbol's draft never saved, which goes where a new symbol of its note
   * would.
   */
  const folder =
    target.kind === "file"
      ? folderOf(path)
      : created === undefined
        ? undefined
        : folderOf(created.path);
  const name = recoveredName(
    found,
    (stem) => folder !== undefined && nameTaken(host, folder, stem),
  );
  new InkEditorModal(
    host.app,
    standaloneOptions(host, {
      target,
      note: path,
      folder,
      tools: startingTools(host.settings()),
      drafts: { recover: name === undefined ? draft : { ...draft, name } },
    }),
  ).open();
}

/**
 * Where a new ink that no note inserts goes, as Create new ink starts it: in
 * `folder`, as a folder's New ink would choose, or else where a new ink of the
 * file at `note` goes, as {@link newSymbolPath} finds it: the Ink folder
 * setting, or Obsidian's attachment location for that file, the one active as
 * the editor opened. `note` is `""` when no file was, as for a note in the
 * vault's top folder.
 */
export interface NewInkPlace {
  readonly note: string;
  readonly folder?: string;
}

/** What opening a new ink's full editor again goes by. */
export interface NewInkRequest {
  /** The draft to offer first, as the page's own from before. */
  readonly first?: string;
  /** Whether `first` is the page's own, to go on with without asking. */
  readonly resume?: boolean;
  /** The tools to start with, as the editor before a move to a window left. */
  readonly tools?: EditorTools;
  /** Told once the first save has made the ink's file. */
  readonly made?: (file: TFile) => void;
}

/**
 * Opens the editor for a new ink that no note inserts, as Create new ink
 * does: in the full editor in a tab, or the quick editor in a dialog, as
 * `mode` says, or else as Default editor mode chooses. Its saves go to
 * `place`, as {@link NewInkPlace} says, and its draft is a new ink's started
 * in `place.note`, so that the next new ink started there offers it back, as
 * in a note. Once its first save has made the file, it is that ink's editor.
 */
export async function createSymbol(
  host: EditorHost,
  place: NewInkPlace,
  mode: EditorMode = host.settings().editorMode,
): Promise<void> {
  if (host.unloaded.aborted) return;
  if (mode === "tab") {
    await host.openNewPage(place);
    return;
  }
  new InkEditorModal(host.app, newInkEditor(host, place)).open();
}

/**
 * The options of an editor for a new ink that no note inserts, as
 * {@link createSymbol} opens, and the full editor opens again from its draft,
 * as `request` says, at startup or after a move to another window. Its first
 * save says in a notice where it made the file.
 */
export function newInkEditor(
  host: EditorHost,
  place: NewInkPlace,
  request: NewInkRequest = {},
): EditorOptions {
  const { first, resume, tools, made } = request;
  let told = false;
  return standaloneOptions(host, {
    target: { kind: "new", note: place.note },
    note: place.note,
    folder: place.folder,
    tools: tools ?? startingTools(host.settings()),
    copyFrom: true,
    // A tab that goes on with its own draft takes that one or none, as other
    // new inks started in the same place have drafts of the same target; a
    // new one started afresh is offered the newest that no tab goes on with.
    drafts:
      first !== undefined && resume === true
        ? { first, resume, exact: true }
        : { taken: host.tabDrafts },
    made: (file) => {
      // Said once, as the first save makes the file: nothing else in either
      // editor says which folder it went in, and the quick editor closes as
      // it saves.
      if (!told) {
        told = true;
        markNotice(
          new Notice(
            `Saved ${file.name} in ${folderText(folderOf(file.path))}.`,
          ),
        );
      }
      made?.(file);
    },
  });
}

/** What {@link standaloneOptions} opens an editor on. */
interface Standalone {
  /** The ink the editor's draft is for until the first save makes a file. */
  readonly target: DraftTarget;
  /** The file a new ink's place is found from, as {@link NewInkPlace} says. */
  readonly note: string;
  /**
   * The folder the first save makes the file in, or undefined for where a new
   * ink of `note` goes.
   */
  readonly folder: string | undefined;
  readonly tools: EditorTools;
  /** Whether the editor offers Copy from, as a new ink's does. */
  readonly copyFrom?: boolean;
  readonly drafts: {
    readonly recover?: Draft;
    readonly first?: string;
    readonly resume?: boolean;
    readonly exact?: boolean;
    readonly taken?: () => ReadonlySet<string>;
  };
  /** Told once the first save has made the ink's file, or taken one over. */
  readonly made?: (file: TFile) => void;
}

/**
 * The options of an editor for a new ink that no note inserts: a draft opened
 * as a new ink, as {@link recoverDraft} says, or a new ink started on its own,
 * as {@link createSymbol} does. Its first save makes a file where `spec` says,
 * or takes over the one that the first save of a new ink's draft restored in
 * it made, and later saves write that file.
 */
function standaloneOptions(host: EditorHost, spec: Standalone): EditorOptions {
  const { app } = host;
  const { target, note, folder } = spec;
  /** The file the first save of a new symbol's draft made, once restored. */
  let claim: Claim | undefined;
  /** The new symbol's file once made, or taken over. */
  let made: TFile | undefined;
  /** Keeps `file` as the ink's file, and says so. */
  const own = (file: TFile): void => {
    made = file;
    spec.made?.(file);
  };
  return {
    title: "New ink",
    // A field left empty keeps the name of the file it writes over, which is
    // claimed only once the draft is restored, and follows a rename. The save
    // takes that file only if `claimedFile` finds it unchanged, and makes the
    // next number otherwise, so the field says so. Once a save has made or
    // taken the file, the field shows the file's own name instead.
    unnamed: () => {
      if (claim === undefined) return undefined;
      const path = claim.file?.path ?? claim.path;
      const kept = symbolStem(path.slice(path.lastIndexOf("/") + 1));
      return kept === undefined
        ? undefined
        : `to keep the name ${kept} if its file is unchanged`;
    },
    document: emptyDocument,
    center: visibleWidth / 2,
    tools: spec.tools,
    guideLines: () => shownGuides(host.settings()),
    gridCells: () => host.settings().gridCells,
    sharedBrushSize: host.settings().sharedBrushSize,
    buttonLabels: host.settings().buttonLabels,
    drafts: {
      store: host.drafts,
      // Once made, the symbol is its file, which follows renames.
      target: () =>
        recoveredTarget(target, made?.path, claim && claimed(claim)),
      ...spec.drafts,
      // As a new symbol's: the file that the restored draft's first save
      // made, found by its path, follows renames. A draft opened as a new
      // ink is the one restored; a new ink's own can restore another's.
      restored: (draft) => {
        const created = createdFile(draft);
        if (made !== undefined || created === undefined) return;
        const found = app.vault.getFileByPath(created.path);
        claim = found === null ? created : { ...created, file: found };
      },
    },
    lifecycle: host.lifecycle,
    ...(spec.copyFrom === true
      ? { copyFrom: (closed: AbortSignal) => copySymbol(host, closed) }
      : {}),
    file: () => made && host.writes.symbolFile(made.path),
    // Once made, other notes can use the ink while the editor stays open, as
    // the full editor's does, so saving a changed drawing asks first as an
    // existing ink's editor does. The file follows renames.
    uses: () =>
      made === undefined ? { links: 0, notes: 0 } : usesOf(app, made.path),
    write: async (bytes, _record, keepDraft, holds, typed, check, wait) => {
      stillAlive(host.unloaded);
      if (made === undefined && claim !== undefined) {
        const found = await claimedFile(app, claim);
        if (found === undefined) {
          await waitForOwnPart(app, claim);
        } else {
          own(found.file);
          holds(found.fingerprint);
          // The draft is the file's from now on, with what it holds, kept
          // before the write, so that a crash during it leaves a draft that
          // the file offers, rather than one that makes this symbol a second
          // time (#502).
          keepDraft();
        }
      }
      stillAlive(host.unloaded);
      if (made !== undefined) {
        const renaming = renamingOf(host, made, chosen(typed, made));
        const saved = await host.writes.save(
          made,
          bytes,
          check,
          wait.told,
          holds,
        );
        // A file made again, as after the one saved was deleted, is a new
        // file of the same name.
        if (saved !== made) own(saved);
        stillAlive(host.unloaded);
        return rename(host, renaming, wait);
      }
      // Checked before anything is written, so that a refused name leaves
      // the vault as it was.
      const choice = chosen(typed);
      const fingerprint = await fingerprintOf(bytes);
      const before = claim;
      let file: TFile;
      try {
        file = await makeNewSymbol(
          host,
          async () =>
            folder === undefined
              ? newSymbolPath(host, note, choice, host.settings().symbolFolder)
              : symbolPathIn(
                  host,
                  folder === "" ? "" : await makeFolder(app, folder),
                  choice,
                ),
          choice,
          (at, left) => {
            // As a new symbol's first save keeps what a write cut short left.
            // Opened on a new symbol's draft, the editor's draft names it at
            // once; on a symbol's, it stays the old one's until the file is
            // made.
            claim =
              left === undefined
                ? { path: at, fingerprint }
                : { path: at, fingerprint, previous: left };
            keepDraft();
          },
          toBuffer(bytes),
          wait.told,
        );
      } catch (error) {
        // A save that left nothing of its own at the path it claimed, as one
        // refused because another symbol came there, forgets that path, so
        // that the next save does not look there first, nor a new symbol's
        // draft name it, and goes back to the claim before it, as of the file
        // that a new symbol's draft's first save made (#437). A part it left
        // is in the claim, for the next save, and so is the whole file its copy
        // made, which Obsidian has not listed.
        if (
          claim !== before &&
          claim?.previous === undefined &&
          !(error instanceof NotListed)
        ) {
          claim = before;
          keepDraft();
        }
        throw error;
      }
      own(file);
      holds(fingerprint);
      // The draft is the file's from now on, which holds what this wrote, so
      // that a crash before the save ends leaves it there rather than on the
      // old symbol, where opening it as a new symbol again would make this
      // symbol a second time.
      keepDraft();
      await host.texts.refresh(file);
      return true;
    },
  };
}

/**
 * What the file at `path` is, for a draft kept for it: as its editor opens it,
 * saved by a newer version of Inkline, or why it would not open in its editor.
 */
async function fileStateAt(app: App, path: string): Promise<FileState> {
  const file = app.vault.getFileByPath(path);
  if (file === null) return { kind: "gone" };
  const reading = await readForEditing(app, file);
  switch (reading.kind) {
    case "read":
      return {
        kind: "opens",
        document: reading.opened.document,
        // As the editor's name field starts, which a draft's name is judged by.
        name: symbolStem(file.name) ?? file.basename,
      };
    case "newer":
      return { kind: "newer" };
    case "failed":
    case "damaged":
      return { kind: "unreadable", reason: reading.reason };
  }
}

/**
 * The most pixels a picture in the list of drafts has down: three times its
 * height in a row at the largest Ink size in 16-pixel text, 1.5 × 16 pixels
 * times that size, as styles.css sizes every list's pictures, for screens of up
 * to three device pixels to each, capped at a symbol's own height (192 pixels).
 * Across, it has at most four times that, so that each one stays a few
 * kilobytes, however large the drawing or its base layer: a drawing wider than
 * four times its height shows a little softer there at the largest sizes.
 */
const previewHeight = Math.min(
  imageHeight,
  (3 * 1.5 * 16 * symbolScaleRange.max) / 100,
);
const previewSize = { width: 4 * previewHeight, height: previewHeight };

/**
 * A small picture of what opening `draft` as a new symbol brings back, drawn
 * as its first save would draw it, then shrunk to {@link previewSize}, as a
 * data URL; undefined for a draft with nothing to draw, or one that cannot be
 * drawn.
 */
async function previewOf(draft: Draft): Promise<string | undefined> {
  const layer = draft.base.kind === "kept" ? draft.base.layer : undefined;
  if (draft.strokes.length === 0 && layer === undefined) return undefined;
  try {
    const { bytes } = await saveInk(
      layer === undefined
        ? { strokes: draft.strokes }
        : { strokes: draft.strokes, base: layer },
      layer === undefined ? undefined : await drawableBase(layer),
    );
    const image = await decodePng(bytes);
    try {
      const scale = Math.min(
        1,
        previewSize.width / image.width,
        previewSize.height / image.height,
      );
      const canvas = new OffscreenCanvas(
        Math.max(1, Math.round(image.width * scale)),
        Math.max(1, Math.round(image.height * scale)),
      );
      const context = canvas.getContext("2d");
      if (context === null) return undefined;
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const picture = await canvas.convertToBlob({ type: "image/png" });
      return `data:image/png;base64,${toBase64(new Uint8Array(await picture.arrayBuffer()))}`;
    } finally {
      image.close();
    }
  } catch {
    return undefined;
  }
}

/** A draft in the list of drafts, with its picture. */
interface DraftRow {
  readonly listed: Listed;
  readonly preview: string | undefined;
}

/**
 * The drafts that no open editor holds, as {@link listDrafts} finds them, to
 * choose one by the path it was kept for, or for a new symbol's draft, its
 * note's or its first save's. With none, it says so, and stays until it is
 * closed. It closes as `unloaded` aborts, when Inkline unloads, as
 * {@link SymbolSearch} does, and a choice that still reaches it then does
 * nothing.
 */
class DraftList extends SuggestModal<DraftRow> {
  readonly #rows: readonly DraftRow[];
  readonly #unloaded: AbortSignal;
  readonly #chosen: (listed: Listed) => void;
  readonly #unload = (): void => {
    this.close();
  };

  constructor(
    app: App,
    rows: readonly DraftRow[],
    unloaded: AbortSignal,
    chosen: (listed: Listed) => void,
  ) {
    super(app);
    this.#rows = rows;
    this.#unloaded = unloaded;
    this.#chosen = chosen;
    this.setPlaceholder("Recover which draft?");
    this.emptyStateText =
      rows.length === 0
        ? "There are no unsaved drawings to recover."
        : "No unsaved drawing matches that name or path.";
  }

  override onOpen(): Promise<void> | void {
    this.#unloaded.addEventListener("abort", this.#unload, { once: true });
    return super.onOpen();
  }

  override onClose(): void {
    this.#unloaded.removeEventListener("abort", this.#unload);
    super.onClose();
  }

  override getSuggestions(query: string): DraftRow[] {
    const search = prepareSimpleSearch(query);
    return this.#rows.filter(({ listed }) =>
      listedSearchTexts(listed).some((text) => search(text) !== null),
    );
  }

  override renderSuggestion(
    { listed, preview }: DraftRow,
    el: HTMLElement,
  ): void {
    el.addClass("inkline-suggestion");
    if (preview !== undefined) {
      // Beside its path, the picture says nothing more to a screen reader.
      el.createEl("img", {
        cls: "inkline-suggestion-picture",
        attr: { src: preview, alt: "", "aria-hidden": "true" },
      });
    }
    // A draft with no picture leaves the picture's column empty, and its text
    // in the column beside it, as styles.css places it.
    const text = el.createDiv({ cls: "inkline-suggestion-text" });
    text.createDiv({
      cls: "inkline-suggestion-name",
      text: listedName(listed),
    });
    const place = listedPlace(listed);
    if ("folder" in place) {
      showFolderLine(text, place.folder, "inkline-suggestion-folder");
    } else {
      text.createDiv({ cls: "inkline-suggestion-place", text: place.sentence });
    }
    text.createDiv({
      cls: "inkline-suggestion-detail",
      text: listedDetail(
        listed,
        new Date(listed.draft.savedAt).toLocaleString(),
      ),
    });
  }

  override onChooseSuggestion({ listed }: DraftRow): void {
    if (!this.#unloaded.aborted) this.#chosen(listed);
  }
}

/**
 * Lists every draft that no open editor holds, newest first, as
 * {@link listDrafts} finds them, or says in the list that there is none.
 * Choosing a symbol's draft whose file opens opens that symbol, whose editor
 * offers that draft, as {@link editSymbol} does; choosing any other asks
 * whether to open it as a new symbol, as {@link askRecovery} does. Reading the
 * drafts drops expired ones, as any list of them does, and leaves the drafts
 * of later layouts as they are. Each file a draft is for is read in full, as
 * opening it would, to tell whether it opens, and each picture drawn, before
 * the list shows.
 */
export async function recoverDrafts(host: EditorHost): Promise<void> {
  const { app, drafts, unloaded } = host;
  // Read as a call: Inkline can unload while this waits.
  const ended = (): boolean => unloaded.aborted;
  if (ended()) return;
  const rows: DraftRow[] = [];
  const stopSaying = sayWhileSlow("Looking for drafts…");
  try {
    const found = await listDrafts(
      drafts.unheld(),
      (path) => fileStateAt(app, path),
      (path) => app.vault.getFileByPath(path) === null,
    );
    for (const listed of found) {
      rows.push({ listed, preview: await previewOf(listed.draft) });
    }
  } finally {
    stopSaying();
  }
  if (ended()) return;
  new DraftList(app, rows, unloaded, (listed) => {
    const { draft, path } = listed;
    // An editor or a question may have taken it meanwhile, or a rename moved
    // it to the file's new path.
    const now = drafts.unheld().find(({ id }) => id === draft.id);
    if (now === undefined || !sameTarget(now.target, draft.target)) {
      markNotice(new Notice("That draft is no longer waiting."));
      return;
    }
    if (listed.opens === "new") {
      askRecovery(host, listed);
      return;
    }
    const file = app.vault.getFileByPath(path);
    if (file === null) {
      // Deleted since it was listed, so that only a new symbol can take it.
      askRecovery(host, { draft, path, unopened: { kind: "gone" } });
      return;
    }
    void editSymbol(host, file, { first: draft.id });
  }).open();
}
