// Where a symbol in a note can be opened for editing from: the embed at the
// cursor, for a command, a symbol's image, for a right-click or a
// double-click, wherever it is, and an ink in the file explorer, for a click.
// editSymbol in editor/symbols.ts opens it. Also the clicks and keys that
// would open Obsidian's image viewer on a symbol, which Inkline keeps shut: a
// symbol is read at the size of the text around it. And where an ink's items
// go in a menu: first, with a divider under them.

import {
  Component,
  Keymap,
  Menu,
  parseLinktext,
  Platform,
  type App,
  type TFile,
  type WorkspaceLeaf,
} from "obsidian";
import type { EditorMode } from "../settings.ts";
import { isInkPath } from "../format/ink-file.ts";
import { symbolClass } from "../render/symbols.ts";
import { insideCodeBlock } from "./code.ts";
import { embedAt } from "./links.ts";

/**
 * The symbol file that the embed at `offset` in `text`, the note at
 * `notePath`, shows: the embed with the offset on it or at either end, as a
 * cursor just after one is. Undefined when there is no embed there, it
 * shows no symbol, or it is in front matter or a code block, where it is
 * text and shows nothing.
 */
export function symbolAt(
  app: App,
  text: string,
  offset: number,
  notePath: string,
): TFile | undefined {
  const embed = embedAt(text, offset);
  if (embed === undefined || embed.target === "") return undefined;
  const lines = text.split("\n");
  const line = text.slice(0, offset).split("\n").length - 1;
  if (insideCodeBlock((index) => lines[index], line)) return undefined;
  const file = app.metadataCache.getFirstLinkpathDest(embed.target, notePath);
  return file !== null && isInkPath(file.path) ? file : undefined;
}

/** An address without the query or fragment Obsidian adds to it. */
function withoutQuery(url: string): string {
  return url.split(/[?#]/, 1)[0] ?? "";
}

/**
 * The symbol file at `src`, an image's address, which Obsidian gives as the
 * file's resource path; undefined for any other address.
 */
export function symbolAtAddress(app: App, src: string): TFile | undefined {
  const address = withoutQuery(src);
  if (address === "") return undefined;
  return app.vault
    .getFiles()
    .find(
      (file) =>
        isInkPath(file.path) &&
        withoutQuery(app.vault.getResourcePath(file)) === address,
    );
}

/** The symbol file an image shows, by its address; undefined for any other. */
export function symbolOfImage(
  app: App,
  image: HTMLImageElement,
): TFile | undefined {
  return symbolAtAddress(app, image.src || image.currentSrc);
}

/** `node` if it is a symbol's image, which Inkline has tagged. */
function asSymbol(node: Node | null): HTMLImageElement | undefined {
  // Not `instanceof`: a popout window's notes are drawn with the main
  // window's classes, and its own elements have the popout's.
  return node?.instanceOf(HTMLImageElement) === true &&
    node.hasClass(symbolClass)
    ? node
    : undefined;
}

/**
 * The note around `image`, rendered or in an editor. A list of symbols, as
 * type to insert shows, is in neither.
 */
function noteAround(image: HTMLImageElement): Element | null {
  return image.closest(".markdown-preview-view, .markdown-source-view");
}

/** The symbol in an editor that `event` is on, if any. */
function symbolInEditor(event: MouseEvent): HTMLImageElement | undefined {
  const image = asSymbol(event.targetNode);
  return image !== undefined &&
    noteAround(image)?.hasClass("markdown-source-view") === true
    ? image
    : undefined;
}

/**
 * The symbol right-clicked in a rendered note, as in Reading view, an
 * embedded note, or a focused canvas card, if any.
 */
export function symbolInRenderedNote(
  event: MouseEvent,
): HTMLImageElement | undefined {
  const image = asSymbol(event.targetNode);
  if (image === undefined) return undefined;
  return noteAround(image)?.hasClass("markdown-preview-view") === true
    ? image
    : undefined;
}

/**
 * The symbol right-clicked through the sheet a canvas keeps over a card that
 * is not focused, which takes the pointer, so that the event never names the
 * image. The symbol is the one at the pointer within that card alone: another
 * card can lie beneath it. Without such a sheet, as if Obsidian renames it,
 * there is none, and the canvas's menu stays as it is.
 */
function symbolUnderCardSheet(event: MouseEvent): HTMLImageElement | undefined {
  const sheet = event.targetNode;
  if (
    sheet?.instanceOf(HTMLElement) !== true ||
    !sheet.hasClass("canvas-node-content-blocker")
  ) {
    return undefined;
  }
  const card = sheet.parentElement;
  for (const found of sheet.doc.elementsFromPoint(
    event.clientX,
    event.clientY,
  )) {
    const image = asSymbol(found);
    if (image !== undefined && card?.contains(image) === true) return image;
  }
  return undefined;
}

/**
 * The symbol right-clicked where Obsidian may build a menu of its own, if
 * any: in an editor, and under a canvas card's sheet.
 */
export function symbolInBlock(event: MouseEvent): HTMLImageElement | undefined {
  return symbolInEditor(event) ?? symbolUnderCardSheet(event);
}

/** Whether `event` is a click of the main button with no key held. */
function plainClick(event: MouseEvent): boolean {
  return (
    event.button === 0 &&
    !event.shiftKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.metaKey
  );
}

/**
 * Whether `event` is a click of the main button with Mod alone held: Cmd on
 * macOS, and Ctrl elsewhere, which Obsidian opens a link in a new tab with.
 */
function modClick(event: MouseEvent): boolean {
  const other = Platform.isMacOS ? event.ctrlKey : event.metaKey;
  return (
    event.button === 0 &&
    Keymap.isModifier(event, "Mod") &&
    !other &&
    !event.shiftKey &&
    !event.altKey
  );
}

/**
 * The editor a double-click with the keys of `event` opens a symbol in: the
 * quick editor with no key held, over its place in the note, and the full
 * editor in a new tab with Mod alone, as Obsidian opens a link in one. Other
 * keys with a click keep what Obsidian does with them, as extending a
 * selection.
 */
export function doubleClickEditor(event: MouseEvent): EditorMode | undefined {
  if (plainClick(event)) return "modal";
  return modClick(event) ? "tab" : undefined;
}

/**
 * The symbol in an editor that `event`, a press or click of the main button
 * with Mod alone, lands on, if any: as the first of Ctrl/Cmd+double-click, or
 * the second, before the editor answers it.
 */
export function symbolModPressed(
  event: MouseEvent,
): HTMLImageElement | undefined {
  return modClick(event) ? symbolInEditor(event) : undefined;
}

/**
 * The symbol that a double-click, or a click after the first of one, lands
 * on in a note, if any, with the keys {@link doubleClickEditor} answers: its
 * image in an editor or a rendered note, or one under the sheet a canvas
 * keeps over a card that is not focused. One whose first click took the symbol
 * from under the second is {@link MissedDoubleClick}'s.
 */
export function symbolDoubleClicked(
  event: MouseEvent,
): HTMLImageElement | undefined {
  if (event.detail < 2 || doubleClickEditor(event) === undefined) {
    return undefined;
  }
  const image = asSymbol(event.targetNode);
  if (image === undefined) return symbolUnderCardSheet(event);
  return noteAround(image) === null ? undefined : image;
}

/**
 * How far from its first press a double-click can end, in pixels: a hand can
 * slip, while a drag goes further.
 */
const sameSpot = 5;

/**
 * Follows one document's double-clicks, with no key held, that begin on a
 * symbol in an editor whose second press misses it, as where the first click
 * has Live Preview show a callout as its text: the symbol is still the one the
 * person double-clicked.
 *
 * The browser says which press is a double-click's second, by the system's
 * time and distance, so a later or farther press is a first one here too.
 */
export class MissedDoubleClick {
  readonly #app: App;
  /** The last first press, if on a symbol that no second has landed on. */
  #first: { file: TFile; x: number; y: number } | undefined;

  constructor(app: App) {
    this.#app = app;
  }

  /** Takes in `event`, a press, before anything answers it. */
  press(event: MouseEvent): void {
    const image = plainClick(event) ? symbolInEditor(event) : undefined;
    const file = image && symbolOfImage(this.#app, image);
    if (event.detail === 1) {
      this.#first = file && { file, x: event.clientX, y: event.clientY };
    } else if (
      event.detail !== 2 ||
      !plainClick(event) ||
      file === this.#first?.file
    ) {
      this.#first = undefined;
    }
  }

  /**
   * The symbol that `event`, a press, a click, or the double-click, is the
   * second of a double-click on but misses, if any.
   */
  symbol(event: MouseEvent): TFile | undefined {
    if (event.detail !== 2 || !plainClick(event) || this.#first === undefined) {
      return undefined;
    }
    const { file, x, y } = this.#first;
    return Math.hypot(event.clientX - x, event.clientY - y) <= sameSpot
      ? file
      : undefined;
  }
}

/**
 * The embed of the picture an editor in Live Preview has selected, as a click
 * on it leaves it: Obsidian marks it so, and takes the mark off as the
 * selection moves, in every version tested.
 */
const selectedEmbed = ".image-embed.is-selected";

/** Whether `image`, in an editor, is the picture Live Preview has selected. */
function selectedInEditor(image: HTMLImageElement): boolean {
  const embed = image.parentElement?.closest(".image-embed");
  return embed?.matches(selectedEmbed) === true;
}

/**
 * The symbol that `event`, a click, would open Obsidian's image viewer on, if
 * any, whatever keys it has: in a rendered note, as in Reading view, an
 * embedded note, a hover preview, or a focused canvas card, a click on any
 * picture opens it; in an editor, a click on the picture Live Preview has
 * selected does, while a click on any other selects it. Obsidian opens the
 * viewer only for a click whose default is not prevented by then, and nothing
 * else it does with such a click waits on that, as selecting text with Shift
 * or following a link the picture is in.
 */
export function symbolViewerClicked(
  event: MouseEvent,
): HTMLImageElement | undefined {
  const image = asSymbol(event.targetNode);
  if (image === undefined) return undefined;
  const note = noteAround(image);
  if (note === null) return undefined;
  return note.hasClass("markdown-preview-view") || selectedInEditor(image)
    ? image
    : undefined;
}

/**
 * The symbol that `event`, a key, would open Obsidian's image viewer on, if
 * any: Space alone, in an editor whose selected picture is a symbol. The
 * editor is the one the key goes to, whose text is its target: a table's
 * cells in Live Preview have editors of their own, inside the note's.
 */
export function symbolViewerKey(
  event: KeyboardEvent,
): HTMLImageElement | undefined {
  if (
    event.key !== " " ||
    event.isComposing ||
    event.shiftKey ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey
  ) {
    return undefined;
  }
  const text = event.targetNode;
  if (text?.instanceOf(HTMLElement) !== true || !text.hasClass("cm-content")) {
    return undefined;
  }
  for (const embed of text.findAll(selectedEmbed)) {
    if (embed.closest(".cm-content") !== text) continue;
    const image = asSymbol(embed.querySelector("img"));
    if (image !== undefined) return image;
  }
  return undefined;
}

/**
 * The path of the file that `event`, a click of the main button with no key
 * held, lands on in Obsidian's file explorer, if any, other than one being
 * renamed there, whose name takes the click. The explorer opens a file on
 * such a click, in the tab it would open a note in, unless the click's
 * default is prevented by then, as in Obsidian 1.13.4 and 1.15.1. A click with
 * a key held, or of another button, and the keys that open a file there, keep
 * what Obsidian does, and so open an ink as a picture.
 */
export function explorerFileClicked(event: MouseEvent): string | undefined {
  if (!plainClick(event)) return undefined;
  const target = event.targetNode;
  const element =
    target?.instanceOf(Element) === true ? target : target?.parentElement;
  const title = element?.closest(
    '.workspace-leaf-content[data-type="file-explorer"] .nav-file-title',
  );
  if (
    title === null ||
    title === undefined ||
    title.hasClass("is-being-renamed")
  ) {
    return undefined;
  }
  return title.getAttr("data-path") ?? undefined;
}

/**
 * The section of a menu that an ink's items go in, so that they come first,
 * with a divider under them, as Obsidian draws between sections. `source` is
 * what the menu's `file-menu` event names it, if it has one.
 *
 * A menu orders its items by section: first the sections it names, in its
 * order, then any other, in the order their first items came. The menus
 * Obsidian builds for a file or a link name `title` first, which holds on the
 * desktop at most a label naming the file; a tab's More options menu names
 * `close` first, which holds nothing on the desktop. Those names are what
 * their open menus show in `data-section`, as Obsidian's API suggests reading
 * them, in Obsidian 1.13.4 and 1.15.1. A menu that Inkline builds names none,
 * and takes the ink's items before any other, so they come first there too.
 * A callout's and a table's menus in Live Preview name neither section, and
 * take them last. Adding them before Obsidian adds its own doesn't help:
 * asking for the event's menu prevents the event's default, and a table then
 * adds none of its items, while a callout's menu puts its named sections first
 * whatever came before (#694).
 */
export function inkMenuSection(source?: string): string {
  return source === "more-options" ? "close" : "title";
}

/** The leaf whose view holds `element`, if any, as a hover preview has none. */
function leafOf(app: App, element: Element): WorkspaceLeaf | undefined {
  let found: WorkspaceLeaf | undefined;
  app.workspace.iterateAllLeaves((leaf) => {
    if (found === undefined && leaf.view.containerEl.contains(element)) {
      found = leaf;
    }
  });
  return found;
}

/**
 * Keeps a menu that has been chosen from off the keyboard, as a child of it.
 *
 * Obsidian shows a menu at once, but the menu takes the keyboard only when it
 * loads, in a timer that hiding it doesn't cancel. When that timer runs after
 * an item is chosen, the menu takes the keyboard from whatever the item opened
 * though nothing shows it, and the editor's shortcuts stop working: the next
 * Escape only unloads the menu, and goes on to Obsidian's own Escape handling,
 * which sends the focus to the note and so back to the name field.
 *
 * A menu's children load with it, so this one undoes that load before any key
 * can reach the menu, whenever the timer runs: a key is a task of its own, and
 * a microtask runs first. Waiting for the microtask also keeps this right
 * whichever order the menu and its children load in, as unloading a menu before
 * it has finished loading would leave it holding the keyboard for good. A menu
 * that loads before the choice has nothing to undo: hiding it unloads it. See
 * #78.
 */
export class MenuChoice extends Component {
  /** Whether an item of the menu was chosen. */
  chosen = false;
  readonly #menu: Menu;

  constructor(menu: Menu) {
    super();
    this.#menu = menu;
  }

  override onload(): void {
    if (!this.chosen) return;
    queueMicrotask(() => {
      this.#menu.unload();
    });
  }
}

/**
 * Shows the menu Obsidian shows for a link to `file`, as from `leaf`, at the
 * pointer of `event`, as Live Preview's menu for an image holds it, after the
 * items `first` adds: open in a new tab or to the right, rename, and the
 * file's menu with every plugin's items. A path that does not read back as a
 * link to the file, as one with a `#`, gets the file's menu alone.
 */
export function showLinkMenu(
  app: App,
  file: TFile,
  leaf: WorkspaceLeaf | undefined,
  event: MouseEvent,
  first: (menu: Menu) => void,
): void {
  const menu = new Menu();
  first(menu);
  const linked = app.metadataCache.getFirstLinkpathDest(
    parseLinktext(file.path).path,
    "",
  );
  if (linked === file) {
    app.workspace.handleLinkContextMenu(menu, file.path, "", leaf);
  } else {
    app.workspace.trigger("file-menu", menu, file, "link-context-menu", leaf);
  }
  menu.showAtMouseEvent(event);
}

/** Shows {@link showLinkMenu} for the symbol `image`, from the leaf it is in. */
export function showSymbolMenu(
  app: App,
  file: TFile,
  image: HTMLImageElement,
  event: MouseEvent,
  first: (menu: Menu) => void,
): void {
  showLinkMenu(app, file, leafOf(app, image), event, first);
}
