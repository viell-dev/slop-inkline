// The symbol library: a view of every symbol in the vault, in a sidebar,
// each in a card with its picture, name, folder, readings, translations, and
// the notes that use it, filtered by name, by what it says about itself, and
// by folder, with the filters pinned above the cards. A click on a symbol's
// picture inserts it at the cursor of the most recently active note; its menu
// is the one Obsidian shows for a link to it, with Edit symbol among its
// items. Details changes its name, readings, and translations in its card.
// catalog.ts decides what it lists.

import {
  debounce,
  ItemView,
  Keymap,
  MarkdownView,
  Notice,
  type Menu,
  Scope,
  setIcon,
  setTooltip,
  type TAbstractFile,
  type TFile,
  type Vault,
  type WorkspaceLeaf,
} from "obsidian";
import { isInkPath } from "../format/ink-file.ts";
import { embedFor } from "../notes/embeds.ts";
import { showLinkMenu } from "../notes/entries.ts";
import { watchSave, type SaveWait } from "../notes/file-writes.ts";
import { closeCell, writeAt } from "../notes/insertion.ts";
import { insertionAt } from "../notes/links.ts";
import { symbolStem } from "../notes/names.ts";
import { editingCell } from "../notes/note-insertion.ts";
import type { SymbolTexts } from "../notes/suggest.ts";
import type { SymbolFiles } from "../notes/symbol-files.ts";
import { checkRename, renameChecked, type Renaming } from "../notes/renames.ts";
import { topFolderLabel } from "../notes/folder-path.ts";
import { showFolderLine } from "../notes/folder-line.ts";
import {
  noText,
  showValues,
  TextFields,
  textFields,
} from "../notes/text-fields.ts";
import { textClass } from "../render/symbols.ts";
import {
  catalog,
  filterCatalog,
  foldersOf,
  shownText,
  type CatalogEntry,
} from "./catalog.ts";
import {
  followName,
  leftNotice,
  DetailsSave,
  reasonOf,
  reportSave,
  rowLines,
  waitLine,
  type Names,
  type Steps,
  type Work,
} from "./details-save.ts";
import { markNotice } from "../notices.ts";
import { ownWindow } from "../windows.ts";

/** The library's view type, as Obsidian registers and restores it. */
export const libraryViewType = "inkline-library";

/**
 * The most rows drawn at a time. A row takes a millisecond or more to draw,
 * with its picture, so a list of them all would keep a person typing in the
 * filter waiting for seconds in a vault of thousands of symbols.
 */
const rowsAtOnce = 100;

/**
 * The Ink size, as a scale, from which every card puts Uses and Details under
 * its folder rather than beside its name (#582): 200%. At the default fonts,
 * the symbol's button is then about as tall as the name, the folder, and a row
 * of those buttons stacked, so that the third line makes no card taller than
 * its symbol needs. It is a setting's value rather than a measure of the fonts,
 * so that every card switches at one step of the setting whatever the theme's
 * fonts are, and every larger size up to 400% (#574) keeps two columns.
 */
const twoColumnsFrom = 2;

/**
 * The least room a card's name keeps beside its symbol, in ems of the name's
 * font: room for about a dozen letters, and for a folder's last part. A card
 * whose first line would leave its name less than this puts Uses and Details
 * in a row of their own (#620), and a name that has less even then goes under
 * its symbol. styles.css says the same for `.inkline-library-narrow`.
 */
const nameAtLeast = 6;

/**
 * Whether a modal is open where `element` is, or where Obsidian opens one now.
 * Obsidian's question about links has nothing public to tell it by, but under
 * any modal a person cannot reach `element`, so nothing there is stuck on them.
 */
function modalOpen(element: HTMLElement): boolean {
  return [element.doc, activeDocument].some(
    (doc) => doc.querySelector(".modal-container") !== null,
  );
}

/** The address of `file`'s picture, which changes as the file does. */
function pictureOf(vault: Vault, file: TFile | undefined): string {
  return file === undefined ? "" : vault.getResourcePath(file);
}

/** How a folder is named in the library: the vault's top folder by name. */
function folderLabel(folder: string): string {
  return folder === "" ? topFolderLabel : folder;
}

/** The Symbol size that `element`'s window shows symbols at, as a scale. */
function symbolScale(element: HTMLElement): number {
  const scale = Number.parseFloat(
    element.win.getComputedStyle(element).getPropertyValue("--inkline-scale"),
  );
  return Number.isFinite(scale) ? scale : 1;
}

/**
 * Whether the cards of `list` have room on their first line for a square
 * symbol's button, `nameAtLeast` ems of name, and the widest of their Uses and
 * Details buttons. Each measure is the same whichever way the cards are laid
 * out, so that laying them out the other way cannot change the answer: the
 * cards' width, the symbol's button's least width, and the Uses and Details
 * buttons, which over each other are as wide as the wider of them, and side
 * by side as wide as their own words.
 */
function firstLineFits(list: HTMLElement): boolean {
  // The first card's: every card has the same width and fonts.
  const head = list.querySelector(".inkline-library-head");
  const insert = list.querySelector(".inkline-library-insert");
  const body = list.querySelector(".inkline-library-body");
  const text = list.querySelector(".inkline-library-text");
  if (head === null || insert === null || body === null || text === null) {
    return true;
  }
  const style = (element: Element) => list.win.getComputedStyle(element);
  const px = (value: string) => Number.parseFloat(value) || 0;
  const buttons = Array.from(
    list.querySelectorAll(".inkline-library-actions > button"),
    (button) => button.getBoundingClientRect().width,
  );
  const needed =
    px(style(insert).minWidth) +
    px(style(head).columnGap) +
    nameAtLeast * px(style(text).fontSize) +
    px(style(body).columnGap) +
    Math.max(0, ...buttons);
  return head.clientWidth >= needed;
}

/**
 * Where the card of `path` is, from the top of the list's view, in pixels, or
 * undefined if the list does not show it.
 */
function cardTop(list: HTMLElement, path: string): number | undefined {
  const card = Array.from(list.querySelectorAll("[data-inkline-path]")).find(
    (found) => found.getAttribute("data-inkline-path") === path,
  );
  if (card === undefined) return undefined;
  return card.getBoundingClientRect().top - list.getBoundingClientRect().top;
}

/** How many notes use a symbol, as its button in the library says it. */
function usesLabel(count: number): string {
  return `Uses (${String(count)})`;
}

/** Puts Lucide's `icon` first in `button`, hidden from screen readers. */
function iconFor(button: HTMLElement, icon: string): void {
  setIcon(
    button.createSpan({
      cls: "inkline-library-button-icon",
      attr: { "aria-hidden": "true" },
    }),
    icon,
  );
}

/** A note's path as the library shows it, without `.md`. */
function noteLabel(path: string): string {
  return path.toLowerCase().endsWith(".md") ? path.slice(0, -3) : path;
}

/** How many ids {@link newId} has given, so that each is new to its window. */
let ids = 0;

/** An id for an element of the library, which no other element has. */
function newId(what: string): string {
  ids += 1;
  return `inkline-library-${what}-${String(ids)}`;
}

/**
 * Names `element`, for a screen reader, with `text` in a hidden element of
 * `parent` that it points to. Obsidian shows an element's `aria-label` as a
 * tooltip wherever the pointer rests over it, even over empty space, which a
 * list or a form is mostly made of, and it shows nothing for this.
 */
function nameFor(
  element: HTMLElement,
  parent: HTMLElement,
  text: string,
): HTMLElement {
  const name = parent.createSpan({
    text,
    attr: { id: newId("name"), hidden: "" },
  });
  element.setAttribute("aria-labelledby", name.id);
  return name;
}

/** The folder a file is in, as the library names it: "" for the top folder. */
function folderOf(file: TFile): string {
  return file.parent === null || file.parent.isRoot() ? "" : file.parent.path;
}

/** The card being edited in Details. */
interface EditPanel {
  readonly file: TFile;
  /** The row, whose buttons head the form. */
  readonly row: HTMLElement;
  /** Closes the row as Cancel does. */
  readonly leave: () => void;
  /** Reads the file again, after the vault says it changed or went. */
  readonly reread: () => void;
  /** Follows a new name the file was given, after the vault says so. */
  readonly renamed: () => void;
  /** Lets go of what the row took while it was edited. */
  readonly release: () => void;
}

/** The symbol library, in a sidebar. */
export class SymbolLibraryView extends ItemView {
  readonly #texts: SymbolTexts;
  /**
   * What Inkline's writes of symbol files share, its one line of writes among
   * them. Its signal aborts as Inkline unloads: Obsidian closes the library
   * then, and a save or rename still waiting writes nothing.
   */
  readonly #symbolFiles: SymbolFiles;
  /** Adds an ink's own items to its menu, ahead of Obsidian's. */
  readonly #inkMenu: (menu: Menu, file: TFile) => void;
  /** What the filter holds. */
  #query = "";
  /** The folder shown, or undefined for every folder. */
  #folder: string | undefined;
  /** How many rows to draw, which Show more adds to. */
  #rows = rowsAtOnce;
  /** The symbols whose notes are listed. */
  readonly #expanded = new Set<string>();
  #folderField: HTMLSelectElement | undefined;
  #searchField: HTMLInputElement | undefined;
  /** The filter and the folder field, which the cards' layout lays out too. */
  #filters: HTMLElement | undefined;
  /**
   * The field being typed in, in the one row being edited, which keeps what is
   * typed and the caret intact while vault updates arrive.
   */
  #editing: HTMLElement | undefined;
  #panel: EditPanel | undefined;
  /**
   * The buttons that wait while a card's Details is open, disabled until it
   * closes: every card's Uses, the edited card's too, and Show more, which
   * hold off redrawing until then, so that a click would only take effect
   * later, and the other cards' Details, as one card is edited at a time.
   */
  #waiting: HTMLButtonElement[] = [];
  /** Says to a screen reader what a waiting button waits for. */
  #waitNote: HTMLElement | undefined;
  /** The folders the folder field offers, by the index of their option. */
  #folders: readonly string[] = [];
  #list: HTMLElement | undefined;
  /**
   * Follows the sizes of the cards' symbols, which Symbol size sets, and the
   * list's width, to lay the cards out for them, from the window the list is
   * in, as another window's reports only as that one draws (#498).
   */
  #resize: ResizeObserver | undefined;
  /** Whether laying out the cards waits for the next frame. */
  #fitting = false;
  /** Says that a filter may be missing symbols the index has not read yet. */
  #status: HTMLElement | undefined;
  /**
   * What the library last showed, so that a change elsewhere, as an edit to
   * a note that Obsidian's cache then resolves, redraws nothing.
   */
  #shown = "";
  /** Whether a press on the list has yet to end, which holds off redrawing. */
  #pressed = false;
  /** Shows the library again, once for a burst of changes. */
  readonly #refresh = debounce(
    () => {
      this.#render();
    },
    100,
    true,
  );

  constructor(
    leaf: WorkspaceLeaf,
    texts: SymbolTexts,
    files: SymbolFiles,
    inkMenu: (menu: Menu, file: TFile) => void,
  ) {
    super(leaf);
    this.#texts = texts;
    this.#symbolFiles = files;
    this.#inkMenu = inkMenu;
  }

  /** Shows what changed, such as text the index has read since. */
  refresh(): void {
    this.#refresh();
  }

  override getViewType(): string {
    return libraryViewType;
  }

  override getDisplayText(): string {
    return "Inks";
  }

  override getIcon(): string {
    return "shapes";
  }

  override onOpen(): Promise<void> {
    this.#shown = "";
    const root = this.contentEl;
    root.empty();
    root.addClass("inkline-library");
    const pinned = root.createDiv({ cls: "inkline-library-pinned" });
    const controls = pinned.createDiv({ cls: "inkline-library-controls" });
    const search = controls.createEl("input", {
      type: "search",
      cls: "inkline-library-search",
      attr: {
        placeholder: "Filter inks",
        "aria-label": "Filter inks by name, reading, or translation",
        spellcheck: "false",
      },
    });
    // Typing, and the field's own clear button, which some systems show.
    for (const type of ["input", "search"]) {
      search.addEventListener(type, () => {
        if (search.value === this.#query) return;
        this.#query = search.value;
        this.#rows = rowsAtOnce;
        this.#render();
      });
    }
    const folders = controls.createEl("select", {
      cls: "dropdown inkline-library-folder",
      attr: { "aria-label": "Folder" },
    });
    folders.addEventListener("change", () => {
      this.#folder = this.#folders[Number(folders.value)];
      this.#rows = rowsAtOnce;
      this.#render();
    });
    this.#folderField = folders;
    this.#searchField = search;
    this.#filters = controls;
    this.#status = pinned.createDiv({
      cls: "inkline-library-status",
      text: "Still reading inks, so more may match.",
    });
    this.#status.hide();
    // Its pictures are text, as the renderer paints symbols in text.
    const list = root.createDiv({
      cls: ["inkline-library-list", textClass],
      attr: { role: "list" },
    });
    nameFor(list, root, "Inks");
    // The shadow under the filters shows once the cards pass under them.
    list.addEventListener("scroll", () => {
      pinned.toggleClass("inkline-library-scrolled", list.scrollTop > 0);
    });
    this.#waitNote = root.createSpan({
      text: "Save or cancel Details to use this.",
      attr: { id: newId("wait"), hidden: "" },
    });
    list.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      this.#holdForPress(list.win);
      this.#keepFocusFrom(event);
    });
    list.addEventListener("keydown", (event) => {
      if (event.key === " " && !event.repeat) this.#holdForSpace(list.win);
    });
    this.#list = list;
    this.#resize = this.#observe(list);
    list.onWindowMigrated(() => {
      this.#resize?.disconnect();
      this.#resize = this.#observe(list);
      this.#observeCards(list);
    });
    const touched = (file: TAbstractFile, oldPath?: string) => {
      if (
        isInkPath(file.path) ||
        (oldPath !== undefined && isInkPath(oldPath))
      ) {
        this.#refresh();
      }
    };
    const { vault, metadataCache } = this.app;
    this.registerEvent(
      vault.on("create", (file) => {
        touched(file);
      }),
    );
    this.registerEvent(
      vault.on("modify", (file) => {
        touched(file);
        if (file === this.#panel?.file) this.#panel.reread();
      }),
    );
    // A note renamed or deleted changes the notes listed too.
    this.registerEvent(
      vault.on("delete", (file) => {
        this.#refresh();
        if (file === this.#panel?.file) this.#panel.reread();
      }),
    );
    this.registerEvent(
      vault.on("rename", (file) => {
        this.#refresh();
        if (file === this.#panel?.file) this.#panel.renamed();
      }),
    );
    this.registerEvent(metadataCache.on("resolved", () => this.#refresh()));
    this.#render();
    return Promise.resolve();
  }

  override onClose(): Promise<void> {
    this.#refresh.cancel();
    this.#resize?.disconnect();
    this.#resize = undefined;
    this.#editing = undefined;
    this.#panel?.release();
    this.#panel = undefined;
    this.#waiting = [];
    this.#waitNote = undefined;
    this.#searchField = undefined;
    this.#folderField = undefined;
    this.#status = undefined;
    this.#list = undefined;
    return Promise.resolve();
  }

  /** The vault's symbol files, by path. */
  #files(): Map<string, TFile> {
    return new Map(
      this.app.vault
        .getFiles()
        .filter((file) => isInkPath(file.path))
        .map((file) => [file.path, file]),
    );
  }

  /** The library's entries now. */
  #entries(files: ReadonlyMap<string, TFile>): CatalogEntry[] {
    return catalog(
      [...files.values()].map((file) => {
        const text = this.#texts.textOf(file);
        return {
          path: file.path,
          name: symbolStem(file.name) ?? file.basename,
          folder: folderOf(file),
          ...(text === undefined ? {} : { text }),
        };
      }),
      this.app.metadataCache.resolvedLinks,
    );
  }

  /**
   * Holds off redrawing until the press just made ends, wherever it ends. A
   * click needs its press and its release on one element, and a redraw replaces
   * every row, so a row redrawn between them would get no click. `win` is the
   * list's window for this press, as the library's tab can move to another. A
   * move with the button up ends it too, as a release can go to a menu of the
   * system's and never arrive.
   */
  #holdForPress(win: Window): void {
    this.#pressed = true;
    const ending = ["pointerup", "pointercancel", "pointermove"] as const;
    const ended = (event: PointerEvent): void => {
      if ((event.buttons & 1) !== 0) return;
      this.#pressed = false;
      for (const type of ending) win.removeEventListener(type, ended, true);
    };
    for (const type of ending) win.addEventListener(type, ended, true);
  }

  /**
   * Holds off redrawing until Space comes up, as a button acts on Space then, and
   * a row redrawn while it is down would do nothing. The window losing the focus
   * ends it too, as the key can then come up where this can't see it.
   */
  #holdForSpace(win: Window): void {
    this.#pressed = true;
    const stop = (): void => {
      this.#pressed = false;
      win.removeEventListener("keyup", up, true);
      win.removeEventListener("blur", stop);
    };
    const up = (event: KeyboardEvent): void => {
      if (event.key === " ") stop();
    };
    win.addEventListener("keyup", up, true);
    win.addEventListener("blur", stop);
  }

  /**
   * Shows the library as the vault holds it now, keeping the focus, and the
   * card of `keep`, if it is shown, where it was in the list's view: a card
   * whose Uses or Details opens or closes grows or shrinks below its top only.
   */
  #render(keep?: string): void {
    if (this.#editing !== undefined) return;
    const list = this.#list;
    const field = this.#folderField;
    if (list === undefined || field === undefined) return;
    // Not yet: this comes round again until the press has ended.
    if (this.#pressed) {
      this.#refresh();
      return;
    }
    const files = this.#files();
    const entries = this.#entries(files);
    const folders = foldersOf(entries);
    this.#folders = folders;
    // A folder that no longer holds symbols shows every folder.
    if (this.#folder !== undefined && !folders.includes(this.#folder)) {
      this.#folder = undefined;
    }
    const matching = filterCatalog(entries, this.#query, this.#folder);
    const shown = matching.slice(0, this.#rows);
    this.#status?.toggle(this.#query.trim() !== "" && this.#texts.reading);
    const key = JSON.stringify([
      folders,
      this.#folder ?? null,
      entries.length,
      matching.length,
      shown.map((entry) => [
        entry.path,
        entry.notes,
        this.#expanded.has(entry.path),
        // Its picture's address, which changes as the file does.
        pictureOf(this.app.vault, files.get(entry.path)),
        shownText(entry) ?? null,
        entry.found?.value ?? null,
      ]),
    ]);
    if (key === this.#shown) return;
    this.#shown = key;
    const keptAt = keep === undefined ? undefined : cardTop(list, keep);
    field.empty();
    field.createEl("option", { value: "-1", text: "All folders" });
    folders.forEach((folder, index) => {
      field.createEl("option", {
        value: String(index),
        text: folderLabel(folder),
      });
    });
    field.value =
      this.#folder === undefined ? "-1" : String(folders.indexOf(this.#folder));
    const focused = list.doc.activeElement;
    const inList = focused !== null && list.contains(focused);
    const focusPath = inList
      ? focused
          .closest("[data-inkline-path]")
          ?.getAttribute("data-inkline-path")
      : undefined;
    const focusRole = focused?.getAttribute("data-inkline-role");
    const focusNote = focused?.getAttribute("data-inkline-note");
    list.empty();
    if (entries.length === 0) {
      list.createDiv({
        cls: "inkline-library-empty",
        text: "No inks yet. In a note, run Inkline: Create and insert ink to draw a symbol and save it as an ink.",
      });
      this.#observeCards(list);
      return;
    }
    if (shown.length === 0) {
      list.createDiv({
        cls: "inkline-library-empty",
        text: "No inks match.",
      });
      this.#observeCards(list);
      return;
    }
    for (const entry of shown) {
      const file = files.get(entry.path);
      if (file !== undefined) this.#renderEntry(list, entry, file);
    }
    const left = matching.length - shown.length;
    if (left > 0) {
      const more = list.createEl("button", {
        cls: "inkline-library-more",
        text: `Show more: ${String(left)} left`,
        attr: { "data-inkline-role": "more" },
      });
      more.addEventListener("click", () => {
        this.#showMore(list);
      });
    }
    if (inList && focusRole === "more") {
      // A redraw nobody asked for, as when the index catches up, takes the
      // button from under the focus too. It is back unless the list got shorter.
      this.#focusRow(list, shown.length);
    } else if (focusPath !== undefined && focusPath !== null) {
      const row = Array.from(list.querySelectorAll("[data-inkline-path]")).find(
        (found) => found.getAttribute("data-inkline-path") === focusPath,
      );
      let target =
        focusRole === "note"
          ? Array.from(row?.querySelectorAll("[data-inkline-note]") ?? []).find(
              (note) => note.getAttribute("data-inkline-note") === focusNote,
            )
          : row?.querySelector(
              `[data-inkline-role="${focusRole ?? "insert"}"]`,
            );
      if (
        target === undefined ||
        target === null ||
        (target.instanceOf(HTMLButtonElement) && target.disabled)
      ) {
        target = row?.querySelector('[data-inkline-role="insert"]');
      }
      // Where it was: the card is put back below.
      if (target?.instanceOf(HTMLElement) === true) {
        target.focus({ preventScroll: true });
      }
    }
    this.#observeCards(list);
    this.#fitCards(list);
    if (keep !== undefined && keptAt !== undefined) {
      const now = cardTop(list, keep);
      if (now !== undefined) list.scrollTop += now - keptAt;
    }
  }

  /** An observer of the cards' sizes, from `list`'s window. */
  #observe(list: HTMLElement): ResizeObserver {
    return new (ownWindow(list).ResizeObserver)(() => {
      this.#fitSoon();
    });
  }

  /**
   * Observes the list, whose width the cards take, and the cards it shows
   * now, and no others: each symbol's button, which Symbol size sizes. A
   * card's first line can keep its size as its symbol grows, beside buttons
   * taller than it.
   */
  #observeCards(list: HTMLElement): void {
    const observer = this.#resize;
    if (observer === undefined) return;
    observer.disconnect();
    observer.observe(list);
    for (const part of list.querySelectorAll(".inkline-library-insert")) {
      observer.observe(part);
    }
  }

  /**
   * Lays the cards out again in the next frame, once for every change before
   * it, as observing their sizes reports in the frame they are laid out in,
   * and a change of layout made there would be reported only in the next.
   */
  #fitSoon(): void {
    const list = this.#list;
    if (list === undefined || this.#fitting) return;
    this.#fitting = true;
    list.win.requestAnimationFrame(() => {
      this.#fitting = false;
      if (this.#list === list) this.#fitCards(list);
    });
  }

  /**
   * Lays the cards out for the Symbol size and the list's width, every one
   * alike: in two columns from `twoColumnsFrom`, and below it with Uses and
   * Details in a row of their own where the first line has too little room.
   * A list with no width, as in a sidebar's tab not shown yet, leaves Uses and
   * Details where they are until its observer reports one: measured with
   * none, no card has room, and they would show in a row of their own for a
   * frame as the tab opens (#631). The filters take the same classes, so that
   * below two columns they share a line as long as the cards' first line
   * holds Uses and Details, and take a line each from the same width on
   * (#641).
   */
  #fitCards(list: HTMLElement): void {
    const laidOut = [list, this.#filters];
    const twoColumns = symbolScale(list) >= twoColumnsFrom;
    for (const each of laidOut) {
      each?.toggleClass("inkline-library-two-columns", twoColumns);
    }
    if (!twoColumns && list.clientWidth === 0) return;
    const narrow = !twoColumns && !firstLineFits(list);
    for (const each of laidOut) {
      each?.toggleClass("inkline-library-narrow", narrow);
    }
  }

  /**
   * Draws the next rows, and goes on from the first of them, as the button that
   * had the focus is gone. A person using the keyboard, or a screen reader,
   * would otherwise start again from the top of the window.
   */
  #showMore(list: HTMLElement): void {
    const first = this.#rows;
    this.#rows += rowsAtOnce;
    this.#render();
    // A row being edited holds off redrawing, and keeps the focus it has.
    if (this.#editing === undefined) this.#focusRow(list, first);
  }

  /**
   * Focuses the row at `index`, or else Show more, or else the last row, or
   * else the filter, so that a redraw leaves the focus with the list.
   */
  #focusRow(list: HTMLElement, index: number): void {
    const rows = list.querySelectorAll("[data-inkline-path]");
    const insert = '[data-inkline-role="insert"]';
    const target =
      rows[index]?.querySelector(insert) ??
      list.querySelector('[data-inkline-role="more"]') ??
      rows[rows.length - 1]?.querySelector(insert) ??
      this.#searchField;
    if (target?.instanceOf(HTMLElement) === true) target.focus();
  }

  /**
   * Shows one symbol as a card: its first line a button with its picture,
   * which inserts it, then its name and folder, then Uses and Details; under
   * them, what it says about itself, and the notes that use it.
   */
  #renderEntry(list: HTMLElement, entry: CatalogEntry, file: TFile): void {
    const row = list.createDiv({
      cls: "inkline-library-symbol",
      attr: { role: "listitem", "data-inkline-path": entry.path },
    });
    const head = row.createDiv({ cls: "inkline-library-head" });
    const insert = head.createEl("button", {
      cls: "inkline-library-insert",
      attr: { "data-inkline-role": "insert" },
    });
    // The button's name, its tooltip, names the symbol, which the picture
    // says nothing more of to a screen reader.
    insert.createEl("img", {
      cls: "inkline-library-picture",
      attr: {
        src: this.app.vault.getResourcePath(file),
        alt: "",
        "aria-hidden": "true",
      },
    });
    const body = head.createDiv({ cls: "inkline-library-body" });
    body.createDiv({ cls: "inkline-library-text" });
    insert.addEventListener("click", () => {
      this.#insert(file);
    });
    row.addEventListener("contextmenu", (event) => {
      // Details' fields keep the menu for their text.
      const target = event.targetNode;
      const form = row.querySelector("form");
      if (target !== null && form?.contains(target) === true) return;
      event.preventDefault();
      if (this.app.vault.getFileByPath(file.path) !== file) {
        const next =
          this.#editing === undefined
            ? "Refreshing the library."
            : "Finish editing to refresh the library.";
        markNotice(new Notice(`${entry.name} changed or was deleted. ${next}`));
        this.#refresh();
        return;
      }
      showLinkMenu(this.app, file, this.leaf, event, (menu) => {
        this.#inkMenu(menu, file);
      });
    });
    const expanded = this.#expanded.has(entry.path);
    const actions = body.createDiv({ cls: "inkline-library-actions" });
    const uses = actions.createEl("button", {
      cls: "inkline-library-uses",
      attr: {
        "data-inkline-role": "uses",
        "aria-expanded": String(expanded && entry.notes.length > 0),
      },
    });
    iconFor(uses, "link");
    uses.createSpan({ text: usesLabel(entry.notes.length) });
    // Its icon and words, as a card has little room beside a name; its
    // tooltip says what it edits, and a screen reader hears that too. It opens
    // the form under the card's first line, and closes it again, as Uses does
    // its list.
    const edit = actions.createEl("button", {
      cls: "inkline-library-edit",
      attr: { "data-inkline-role": "edit", "aria-expanded": "false" },
    });
    iconFor(edit, "text-cursor-input");
    edit.createSpan({ text: "Details" });
    this.#title(row, entry.name, entry.folder);
    edit.addEventListener("click", (event) => {
      // Only the first click of a double-click opens or closes the row: a
      // later one would undo it, closing the form just opened, or opening a
      // new one over what was just dropped. It gives the focus back to an
      // open form's name.
      if (event.detail > 1) {
        this.#editing?.focus();
        return;
      }
      if (this.#panel?.row === row) this.#panel.leave();
      else this.#quickEdit(row, file);
    });
    this.#renderValues(row, entry);
    if (entry.notes.length === 0) {
      uses.disabled = true;
      return;
    }
    uses.addEventListener("click", () => {
      if (!this.#expanded.delete(entry.path)) this.#expanded.add(entry.path);
      this.#render(entry.path);
    });
    if (!expanded) return;
    // Under its readings and translations, as the next line of their list.
    const used = row.createDiv({ cls: "inkline-library-notes" });
    used.createDiv({ cls: "inkline-library-notes-label", text: "Uses:" });
    const notes = used.createEl("ul");
    for (const note of entry.notes) {
      const open = notes.createEl("li").createEl("a", {
        cls: "inkline-library-note",
        text: noteLabel(note),
        href: "#",
        attr: { "data-inkline-role": "note", "data-inkline-note": note },
      });
      open.addEventListener("click", (event) => {
        event.preventDefault();
        const file = this.app.vault.getFileByPath(note);
        if (file === null) {
          markNotice(new Notice("That note is no longer in the vault."));
          return;
        }
        void this.app.workspace
          .getLeaf(Keymap.isModEvent(event))
          .openFile(file)
          .catch(() => {
            markNotice(new Notice("The note could not be opened."));
          });
      });
    }
  }

  /**
   * Names a card's symbol: beside its button, with its folder, and in the
   * tooltips of that button and of Details, which say the whole of a name or
   * folder that the card shortens. The name runs in the direction of its own
   * script, so that one cut off loses its end, and folder-line.ts fits the
   * folder line to the card.
   */
  #title(row: HTMLElement, name: string, folder: string): void {
    const insert = row.querySelector<HTMLElement>(
      '[data-inkline-role="insert"]',
    );
    const text = row.querySelector<HTMLElement>(".inkline-library-text");
    const edit = row.querySelector<HTMLElement>('[data-inkline-role="edit"]');
    if (insert === null || text === null) return;
    text.empty();
    text.createDiv({
      cls: "inkline-library-name",
      text: name,
      attr: { dir: "auto" },
    });
    showFolderLine(text, folder, "inkline-library-folder-name");
    setTooltip(insert, folder === "" ? name : `${folder}/${name}`);
    if (edit !== null) {
      setTooltip(
        edit,
        `Details: edit the name, readings, and translations of ${name}`,
      );
    }
  }

  /**
   * Shows what a symbol says about itself, under its row, with a value the
   * filter found first. A symbol with none keeps a row of the usual height.
   */
  #renderValues(row: HTMLElement, entry: CatalogEntry): void {
    const text = shownText(entry);
    if (text === undefined) return;
    const values = row.createDiv({ cls: "inkline-library-values" });
    const { found } = entry;
    for (const field of textFields) {
      const held = text[field];
      if (held.length === 0) continue;
      showValues(
        values,
        field,
        held,
        found?.field === field ? found.value : undefined,
      );
    }
  }

  /**
   * Stops the filters, the refreshes, and the buttons that wait for them while
   * a card is being edited: Uses, the edited card's too, the other cards'
   * Details, and Show more. A symbol's button, which inserts it, the notes
   * listed on a card, which open, and the edited card's own Details, `own`,
   * which closes it, still work.
   */
  #startEditing(field: HTMLElement, own: HTMLButtonElement): void {
    this.#editing = field;
    if (this.#searchField !== undefined) this.#searchField.disabled = true;
    if (this.#folderField !== undefined) this.#folderField.disabled = true;
    const waiting = this.#list?.querySelectorAll<HTMLButtonElement>(
      ["uses", "edit", "more"]
        .map((role) => `button[data-inkline-role="${role}"]`)
        .join(","),
    );
    this.#waiting = Array.from(waiting ?? []).filter(
      (button) => button !== own && !button.disabled,
    );
    for (const button of this.#waiting) {
      button.disabled = true;
      if (this.#waitNote !== undefined) {
        button.setAttribute("aria-describedby", this.#waitNote.id);
      }
    }
  }

  /** Gives back the buttons {@link #startEditing} disabled. */
  #stopWaiting(): void {
    for (const button of this.#waiting) {
      button.disabled = false;
      button.removeAttribute("aria-describedby");
    }
    this.#waiting = [];
  }

  /**
   * Leaves the focus where it was when a press on the list is on a disabled
   * button, which does nothing, as on another card's while one's Details is
   * open.
   * The browser would take the focus to the window, out of a field being typed
   * in, where Esc and Mod+Enter work.
   */
  #keepFocusFrom(event: PointerEvent): void {
    const pressed = event.targetNode;
    const button =
      pressed?.instanceOf(Element) === true ? pressed.closest("button") : null;
    if (button?.disabled !== true) return;
    const doc = button.doc;
    const kept = doc.activeElement;
    if (kept?.instanceOf(HTMLElement) !== true || kept === doc.body) return;
    button.win.setTimeout(() => {
      if (kept.isConnected && doc.activeElement === doc.body) {
        kept.focus({ preventScroll: true });
      }
    });
  }

  /**
   * Ends the editing of `field`, shows the library as it now is, and puts the
   * focus on the button of `role` in `file`'s row.
   */
  #stopEditing(field: HTMLElement, file: TFile, role: string): void {
    if (this.#editing !== field) return;
    this.#editing = undefined;
    this.#panel?.release();
    this.#panel = undefined;
    // Before the redraw, which a press under way can hold off.
    this.#stopWaiting();
    if (this.#searchField !== undefined) this.#searchField.disabled = false;
    if (this.#folderField !== undefined) this.#folderField.disabled = false;
    this.#shown = "";
    this.#render(file.path);
    const current = Array.from(
      this.#list?.querySelectorAll("[data-inkline-path]") ?? [],
    ).find((found) => found.getAttribute("data-inkline-path") === file.path);
    const button = current?.querySelector(`[data-inkline-role="${role}"]`);
    if (button?.instanceOf(HTMLElement) === true) {
      button.focus({ preventScroll: true });
    } else this.#searchField?.focus();
  }

  /**
   * Details: a symbol's name, readings, and translations, on its card under
   * its first line, without opening the editor. This shows the fields, checks
   * what Save can refuse before anything is written, and gives the library's
   * own write and rename to {@link DetailsSave}, which runs them in turn;
   * details-save.ts says what the row and notices say of how it went. The
   * rename is of the file as {@link checkRename} checked it, from where it was
   * then, so that one renamed elsewhere while the readings are written is
   * refused rather than renamed again. This works on a file the editor will
   * not open, as it does not read the record, and the name can change on one
   * whose text cannot be read. The fields follow the file if it changes
   * meanwhile, as by sync, and the name a rename elsewhere, except where
   * something was typed, which stays, with a note of what saving would replace
   * in the fields. The row's buttons follow a rename elsewhere too.
   */
  #quickEdit(row: HTMLElement, file: TFile): void {
    if (this.#editing !== undefined) {
      this.#editing.focus();
      return;
    }
    // A row closed during a press on the list keeps its form until the press
    // ends and the list is drawn again. No row opens until then, so that the
    // list never holds a closed form beside an open one.
    if (this.#list?.querySelector(".inkline-library-edit-form") !== null) {
      return;
    }
    const own = row.querySelector<HTMLButtonElement>(
      'button[data-inkline-role="edit"]',
    );
    if (own === null) return;
    // The file's name now, which a rename elsewhere can have changed since the
    // row was drawn.
    const name = symbolStem(file.name) ?? file.basename;
    this.#title(row, name, folderOf(file));
    // The row's buttons stay, and head the form, which takes the place of what
    // shows under them. Its picture and name there say which symbol it is for.
    for (const under of row.querySelectorAll(
      ":scope > .inkline-library-values, :scope > .inkline-library-notes",
    )) {
      under.remove();
    }
    row
      .querySelector('[data-inkline-role="uses"]')
      ?.setAttribute("aria-expanded", "false");
    own.setAttribute("aria-expanded", "true");
    const form = row.createEl("form", { cls: "inkline-library-edit-form" });
    const heading = nameFor(form, form, `Details of ${name}`);
    const label = form.createEl("label", { cls: "inkline-text-field" });
    label.createSpan({ text: "Name" });
    const input = label.createEl("input", {
      type: "text",
      value: name,
      attr: { spellcheck: "false", autocomplete: "off" },
    });
    /** The file's name as the field was last given it, to tell what was typed. */
    let given = name;
    let saving = false;
    /** Whether the fields hold what the file says, and so can be typed in. */
    let readable = false;
    /** The save under way, which can be left once a step of it waits. */
    let running: { save: DetailsSave; names: () => Names } | undefined;
    /** Why the last read of the file failed, until one does not. */
    let readFailure: string | undefined;
    /** What the last save, or a name refused before it, said. */
    let saveLines: readonly string[] = [];
    /** The lines the row shows now. */
    let shown: readonly string[] = [];
    /** Counts reads, so that only the latest is taken. */
    let reads = 0;
    /**
     * Whether the vault reported a change to the file while a save ran, which
     * the row does not read the file for until the save ends.
     */
    let missed = false;
    const fields = new TextFields(
      form,
      noText,
      () => {
        if (!saving) say([]);
      },
      { fit: true },
    );
    fields.enabled = false;
    const error = form.createDiv({
      cls: "inkline-library-edit-error",
      attr: { role: "alert" },
    });
    /**
     * Shows the row's lines, as {@link rowLines} has them. The lines are an
     * alert, which a screen reader reads each time they are drawn, so a read of
     * the file draws them only if they change; what the person asked for, a
     * save or a name refused, draws them `always`.
     */
    const showLines = (always = false): void => {
      const lines = rowLines(readFailure, saveLines);
      const same =
        lines.length === shown.length &&
        lines.every((line, at) => line === shown[at]);
      if (same && !always) return;
      shown = lines;
      error.empty();
      for (const line of lines) error.createDiv({ text: line });
    };
    /**
     * Says `lines` of a save, or of a name refused before one, again if they
     * are what the row said already, as the person asked; no lines clears them.
     */
    const say = (lines: readonly string[]): void => {
      saveLines = lines;
      showLines(lines.length > 0);
    };
    const wait = form.createDiv({
      cls: "inkline-save-wait",
      attr: { role: "alert" },
    });
    const buttons = form.createDiv({ cls: "inkline-library-edit-buttons" });
    const save = buttons.createEl("button", {
      text: "Save",
      attr: { type: "submit" },
    });
    const cancel = buttons.createEl("button", {
      text: "Cancel",
      attr: { type: "button" },
    });
    save.disabled = true;
    /**
     * Lets Cancel, and the row's own Details, which closes the row as Cancel
     * does, be used, or not while a save cannot yet be left.
     */
    const cancellable = (can: boolean): void => {
      cancel.disabled = !can;
      own.disabled = !can;
    };
    this.#startEditing(input, own);
    /** Whether the row is still being edited, in a library still open. */
    const open = (): boolean => this.#editing === input;
    const finish = (): void => {
      this.#stopEditing(input, file, "edit");
    };
    /**
     * Closes the row, once a save under way may be left: that stops what it
     * can, and the save goes no further. A notice says what was done.
     */
    const leave = (): void => {
      if (running !== undefined) {
        const left = running.save.leave();
        if (left === undefined) return;
        const notice = leftNotice(left, running.names());
        if (notice !== undefined) markNotice(new Notice(notice));
      }
      finish();
    };
    /**
     * Reads the file again, for the fields to take what it says, or to say why
     * they cannot. `failed` hears if this read, still the latest, could not.
     */
    const reread = (failed?: () => void): void => {
      if (saving) {
        missed = true;
        return;
      }
      const read = ++reads;
      void this.#symbolFiles.writes.readText(file).then(
        (now) => {
          if (!open() || read !== reads || saving) return;
          fields.take(now);
          readable = true;
          fields.enabled = true;
          save.disabled = false;
          // That settles what reading the file found, and nothing a save said.
          readFailure = undefined;
          showLines();
        },
        (failure: unknown) => {
          if (!open() || read !== reads || saving) return;
          // What was typed stays, to copy, and the name can still change,
          // unless the file has gone.
          readable = false;
          fields.enabled = false;
          save.disabled = this.app.vault.getFileByPath(file.path) !== file;
          readFailure = reasonOf(failure, "The ink could not be read.");
          showLines();
          failed?.();
        },
      );
    };
    const renamed = (): void => {
      if (saving) return;
      const now = symbolStem(file.name) ?? file.basename;
      const field = followName({ typed: input.value, given }, now);
      if (field.typed !== input.value) input.value = field.typed;
      given = field.given;
      heading.setText(`Details of ${now}`);
      // The row's buttons above, which name it too.
      this.#title(row, now, folderOf(file));
      row.setAttribute("data-inkline-path", file.path);
    };
    // Obsidian takes Mod+Enter before the fields see it.
    const keys = new Scope(this.app.scope);
    keys.register(["Mod"], "Enter", () => {
      if (!form.contains(form.doc.activeElement)) return true;
      form.requestSubmit();
      return false;
    });
    this.app.keymap.pushScope(keys);
    this.#panel = {
      file,
      row,
      leave,
      reread,
      renamed,
      release: () => {
        this.app.keymap.popScope(keys);
        own.setAttribute("aria-expanded", "false");
      },
    };
    cancel.addEventListener("click", leave);
    // In the fields, and on the row's Details just above them, which closes
    // the row too.
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      leave();
    };
    form.addEventListener("keydown", escape);
    own.addEventListener("keydown", escape);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      // A form closed during a press stays until the list is drawn again, and
      // saves nothing meanwhile.
      if (!open()) return;
      if (saving || save.disabled || fields.problem() !== undefined) return;
      const typed = input.value;
      const was = given;
      const changes = fields.changes();
      const sent = fields.typed();
      let checked: Renaming<TFile> | undefined;
      try {
        // Before anything is written, so that a refused name leaves the file
        // as it was. Only a name typed renames.
        checked =
          typed === was
            ? undefined
            : checkRename(this.#symbolFiles, file, typed);
      } catch (failure) {
        say([reasonOf(failure, "The ink could not be renamed.")]);
        input.focus();
        return;
      }
      const renaming = checked;
      const writing = Object.keys(changes).length > 0;
      if (!writing && renaming === undefined) {
        finish();
        return;
      }
      // Disabled, Save would drop the focus, and with it Esc and any copying
      // from the fields, should this save have to wait. The fields hold what
      // the first step writes.
      if (form.doc.activeElement === save) {
        if (writing) fields.focus();
        else input.focus();
      }
      saving = true;
      // A read begun before could come back after the save, with what the
      // file said before the change the save may find. Once the save ends,
      // the fields take what its write found, or read the file again.
      reads++;
      missed = false;
      save.disabled = true;
      cancellable(false);
      input.readOnly = true;
      fields.enabled = false;
      say([]);
      const steps: Steps = {
        ...(writing
          ? {
              write: (told: SaveWait): Work => {
                const work = this.#symbolFiles.writes.writeText(
                  file,
                  changes,
                  fields.given,
                );
                return {
                  done: watchSave(
                    work.done.then(() => this.#texts.refresh(file)),
                    told,
                    this.#symbolFiles.stalledAfter(),
                  ),
                  stop: work.stop,
                };
              },
            }
          : {}),
        ...(renaming === undefined
          ? {}
          : {
              rename: (told: SaveWait): Work =>
                renameChecked(this.#symbolFiles, renaming, {
                  told,
                  asked: () => modalOpen(form),
                }),
            }),
      };
      const quick = new DetailsSave(steps, (step) => {
        if (!open()) return;
        wait.setText(step === undefined ? "" : waitLine(step, quick.written));
        cancellable(step !== undefined);
      });
      const names = (): Names => ({
        was,
        typed,
        now: symbolStem(file.name) ?? file.basename,
      });
      running = { save: quick, names };
      void quick.run().then((outcome) => {
        running = undefined;
        const report = reportSave(outcome, names(), open());
        if (report.notice !== undefined) markNotice(new Notice(report.notice));
        if (report.closes) {
          finish();
          return;
        }
        if (!open()) return;
        saving = false;
        save.disabled = false;
        cancellable(true);
        input.readOnly = false;
        // A write refused for a change on disk read the file whole, and newer
        // than any read the save set aside, which settles that it can be read.
        if (report.moved !== undefined) {
          readable = true;
          readFailure = undefined;
        }
        fields.enabled = readable;
        if (outcome.written) fields.saved(changes, sent);
        if (report.moved !== undefined) fields.take(report.moved);
        say(report.lines);
        // What the vault reported during the save, a rename elsewhere or a
        // file gone, is taken in now. A write refused for a change on disk
        // read the file itself, and the fields have taken what it found, so
        // the file is read again only if the vault reported a change while
        // the save ran, which can have come after the write's read: the file
        // cut short or deleted again, or other text.
        renamed();
        if (report.focus === "fields" && readable) fields.focus();
        else input.focus();
        if (report.moved === undefined || missed) {
          // A read that closes the fields takes the focus out of them, to the
          // name, which can still change; the fields are read-only now.
          reread(() => {
            const active = form.doc.activeElement;
            const inFields =
              active?.instanceOf(HTMLTextAreaElement) === true &&
              form.contains(active);
            if (inFields) input.focus();
          });
        }
      });
    });
    reread();
    // The card stays where it is, and the form opens below its first line.
    // Only a name field out of the list's view moves the list, as far as it
    // takes to show it, as what is typed must show.
    input.focus({ preventScroll: true });
    input.select();
    const view = this.#list.getBoundingClientRect();
    const field = input.getBoundingClientRect();
    if (field.top < view.top || field.bottom > view.bottom) {
      input.scrollIntoView({ block: "nearest" });
    }
  }

  /**
   * Inserts `file`'s embed at the cursor of the most recently active note, never
   * inside a link or embed, and puts the cursor after it, so that the next
   * symbol clicked follows it. The library keeps the focus.
   */
  #insert(file: TFile): void {
    const name = symbolStem(file.name) ?? file.basename;
    if (this.app.vault.getFileByPath(file.path) !== file) {
      markNotice(new Notice(`${name} was deleted, so it was not inserted.`));
      return;
    }
    const view = this.app.workspace.getMostRecentLeaf()?.view;
    if (
      !(view instanceof MarkdownView) ||
      view.file === null ||
      view.getMode() !== "source"
    ) {
      markNotice(
        new Notice(
          "Click in a note in Live Preview or source mode, then choose the ink again.",
        ),
      );
      return;
    }
    const { editor } = view;
    const embed = embedFor(this.app, file, view.file.path);
    const text = editor.getValue();
    const place = insertionAt(text, editor.posToOffset(editor.getCursor()));
    // A table cell being edited would take the embed only as Obsidian passes
    // it to the cell's own editor, a moment later, and drop it if that editor
    // closed first, as when a click opens another cell (#616). So the cell
    // closes, and the embed goes straight into the note's text.
    if (editingCell(view)) closeCell(editor, place.at);
    writeAt(editor, place.at, place.before + embed);
  }
}
