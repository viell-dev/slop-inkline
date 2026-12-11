// The clicks and keys that Inkline answers, in Obsidian's windows and the
// frames in them: a right-click or a double-click on a symbol's image,
// wherever it is, a click on an ink in the file explorer, and the clicks and
// keys that would open Obsidian's image viewer on a symbol, which Inkline
// keeps shut: a symbol is read at the size of the text around it. Also which
// symbol a command opens, by the embed at the cursor. editSymbol in
// editor/symbols.ts opens them, and menus.ts holds the items in their menus.

import { Keymap, Menu, Platform, type App, type TFile } from "obsidian";
import type { EditorMode } from "../settings.ts";
import { isInkPath } from "../format/ink-file.ts";
import { symbolClass } from "../render/symbols.ts";
import { insideCodeBlock } from "./code.ts";
import { selectInExplorer } from "./explorer.ts";
import { embedAt } from "./links.ts";
import type { InkMenus } from "./menus.ts";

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
function symbolOfImage(app: App, image: HTMLImageElement): TFile | undefined {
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
function symbolInRenderedNote(event: MouseEvent): HTMLImageElement | undefined {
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
function symbolInBlock(event: MouseEvent): HTMLImageElement | undefined {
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
function doubleClickEditor(event: MouseEvent): EditorMode | undefined {
  if (plainClick(event)) return "modal";
  return modClick(event) ? "tab" : undefined;
}

/**
 * The symbol in an editor that `event`, a press or click of the main button
 * with Mod alone, lands on, if any: as the first of Ctrl/Cmd+double-click, or
 * the second, before the editor answers it.
 */
function symbolModPressed(event: MouseEvent): HTMLImageElement | undefined {
  return modClick(event) ? symbolInEditor(event) : undefined;
}

/**
 * The symbol that a double-click, or a click after the first of one, lands
 * on in a note, if any, with the keys {@link doubleClickEditor} answers: its
 * image in an editor or a rendered note, or one under the sheet a canvas
 * keeps over a card that is not focused. One whose first click took the symbol
 * from under the second is {@link MissedDoubleClick}'s.
 */
function symbolDoubleClicked(event: MouseEvent): HTMLImageElement | undefined {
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
class MissedDoubleClick {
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
function symbolViewerClicked(event: MouseEvent): HTMLImageElement | undefined {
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
function symbolViewerKey(event: KeyboardEvent): HTMLImageElement | undefined {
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
function explorerFileClicked(event: MouseEvent): string | undefined {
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

/** What {@link InkClicks} needs of the plugin. */
export interface InkClickActions {
  /** Opens `file` in the editor `mode` names, or else Default editor mode's. */
  readonly edit: (file: TFile, mode?: EditorMode) => void;
  /** Whether `file` is the ink the file explorer marks as open. */
  readonly markedOpen: (file: TFile) => boolean;
  /** Shows symbols as characters in `frame`'s document, and answers in it. */
  readonly watchFrame: (frame: HTMLIFrameElement) => void;
}

/** Answers the clicks and keys on symbols that Inkline does something for. */
export class InkClicks {
  readonly #app: App;
  readonly #menus: InkMenus;
  readonly #actions: InkClickActions;
  /**
   * What stops Inkline answering right-clicks, double-clicks, and the clicks
   * and keys that would open Obsidian's image viewer, in each document it
   * does.
   */
  readonly #answering = new Map<Document, AbortController>();

  constructor(app: App, menus: InkMenus, actions: InkClickActions) {
    this.#app = app;
    this.#menus = menus;
    this.#actions = actions;
  }

  /**
   * Answers a right-click on a symbol in a note, so that every symbol offers
   * Edit ink. Where Obsidian builds a menu, for the image or for a block
   * around it, that menu takes the item; where it shows none, Inkline shows
   * the symbol's. A double-click on a symbol opens it in the quick editor, over
   * its place in the note, or with Mod in the full editor, and the clicks and
   * keys that would open Obsidian's image viewer on a symbol
   * leave it shut. A click on an ink in the file explorer opens it in the
   * full editor. Once for each document, for as long as it lasts: a canvas
   * card's editor makes a new one each time it opens.
   */
  answer(doc: Document): void {
    const view = doc.defaultView;
    if (this.#answering.has(doc) || view === null || view.closed) return;
    const stop = new AbortController();
    this.#answering.set(doc, stop);
    const { signal } = stop;
    // In this order, which decides which listener answers an event first.
    this.#answerRightClicks(doc, signal);
    this.#keepViewerShut(doc, signal);
    this.#answerDoubleClicks(doc, signal);
    this.#answerExplorerClicks(doc, signal);
    this.#followFrames(doc, signal);
    // Both, as Chromium is phasing `unload` out, and a frame left in the map
    // stays in memory until the plugin unloads.
    const forget = (): void => {
      stop.abort();
      this.#answering.delete(doc);
    };
    view.addEventListener("pagehide", forget, { once: true, signal });
    view.addEventListener("unload", forget, { once: true, signal });
  }

  /** Offers Edit ink in the menu of a right-click on a symbol. */
  #answerRightClicks(doc: Document, signal: AbortSignal): void {
    // A rendered note opens Obsidian's image viewer on a right-click unless
    // its default is prevented by then, so Inkline answers a symbol's
    // right-click there before the note sees it. Preventing it also stops a
    // focused canvas card's own menu, which stays on the rest of the card.
    doc.addEventListener(
      "contextmenu",
      (event) => {
        if (event.defaultPrevented) return;
        const image = symbolInRenderedNote(event);
        const file = image && symbolOfImage(this.#app, image);
        if (image === undefined || file === undefined) return;
        event.preventDefault();
        this.#menus.showSymbolMenu(file, image, event);
      },
      { capture: true, signal },
    );
    // Elsewhere Obsidian's own menu comes first: by now the image, callout,
    // table, or canvas card has built it, unless nothing is going to.
    doc.addEventListener(
      "contextmenu",
      (event) => {
        const image = symbolInBlock(event);
        const file = image && symbolOfImage(this.#app, image);
        if (image === undefined || file === undefined) return;
        if (!event.defaultPrevented) {
          event.preventDefault();
          this.#menus.showSymbolMenu(file, image, event);
          return;
        }
        // One menu for each event, shown once the event is over, so that it
        // still takes the items, unless `file-menu` gave them.
        this.#menus.addEditItems(Menu.forEvent(event), file);
      },
      { signal },
    );
  }

  /** Keeps Obsidian's image viewer shut for symbols. */
  #keepViewerShut(doc: Document, signal: AbortSignal): void {
    // Obsidian's image viewer stays shut for a symbol, which is read at the
    // size of the text around it, and so a double-click's second click
    // reaches the symbol. Obsidian opens the viewer for a click whose default
    // is not prevented by then, and the first click on a symbol in Live
    // Preview, which selects it, keeps what Obsidian does. A click on a
    // symbol after the first of a double-click, which opens it in the editor,
    // has its default prevented too, as before, but for one on the sheet a
    // canvas keeps over a card that is not focused, which the canvas answers.
    doc.addEventListener(
      "click",
      (event) => {
        const image = symbolViewerClicked(event) ?? symbolDoubleClicked(event);
        if (
          image !== undefined &&
          image === event.targetNode &&
          symbolOfImage(this.#app, image) !== undefined
        ) {
          event.preventDefault();
        }
      },
      { capture: true, signal },
    );
    // Space opens the viewer on the picture Live Preview has selected, and
    // does nothing else there: with a symbol selected, it does nothing.
    doc.addEventListener(
      "keydown",
      (event) => {
        const image = symbolViewerKey(event);
        if (
          image !== undefined &&
          symbolOfImage(this.#app, image) !== undefined
        ) {
          event.preventDefault();
        }
      },
      { capture: true, signal },
    );
  }

  /** Opens the symbol a double-click is on. */
  #answerDoubleClicks(doc: Document, signal: AbortSignal): void {
    // A click with Mod alone on a symbol in an editor can be the first of
    // Ctrl/Cmd+double-click, which opens the full editor. Left to Obsidian,
    // it selects the picture, as a plain click does, moving the cursor and
    // the focus there, after which some systems send the next press without
    // Ctrl. Chromium counts a press as a double-click's second only with the
    // same keys as the first, so nothing opened, while the same double-click
    // on a symbol already selected worked every time (#676). Kept from the
    // editor, the press changes nothing, as on a selected symbol, and the
    // click does nothing on its own, as in Reading view. The picture selects
    // itself on the click whatever its default, so the click goes no further.
    for (const type of ["mousedown", "click"] as const) {
      doc.addEventListener(
        type,
        (event) => {
          const image = symbolModPressed(event);
          if (
            image === undefined ||
            symbolOfImage(this.#app, image) === undefined
          ) {
            return;
          }
          event.preventDefault();
          if (type === "click") event.stopPropagation();
        },
        { capture: true, signal },
      );
    }
    // The first click of a double-click on a symbol in a callout in Live
    // Preview has the callout show as its text, under the second. That click
    // is kept from whatever is there by then, as a link, a checkbox, or the
    // next callout, so that the note stays as the first left it.
    const missed = new MissedDoubleClick(this.#app);
    for (const type of ["mousedown", "click"] as const) {
      doc.addEventListener(
        type,
        (event) => {
          if (type === "mousedown") missed.press(event);
          if (missed.symbol(event) === undefined) return;
          event.preventDefault();
          event.stopPropagation();
        },
        { capture: true, signal },
      );
    }
    // Preventing the double-click also stops a canvas card that is not
    // focused from opening its text for editing.
    doc.addEventListener(
      "dblclick",
      (event) => {
        if (event.defaultPrevented) return;
        let file = missed.symbol(event);
        if (file === undefined) {
          const image = symbolDoubleClicked(event);
          file = image && symbolOfImage(this.#app, image);
        }
        if (file === undefined) return;
        event.preventDefault();
        // At its place in the note, which the quick editor stays over, or in
        // a new tab with Mod held.
        this.#actions.edit(file, doubleClickEditor(event));
      },
      { capture: true, signal },
    );
  }

  /** Opens the ink a click in the file explorer is on. */
  #answerExplorerClicks(doc: Document, signal: AbortSignal): void {
    // A click on an ink in the file explorer opens it in the full editor, as
    // a click on a note opens the note, and selects it as a note's does. The
    // explorer would go on to open it as a picture, and leaves a click whose
    // default is prevented: so no picture shows meanwhile, and no tab's
    // history changes. Inkline has it select the ink as it would, if it can,
    // and opens the editor where it would open a note, but where it would
    // open nothing, as on a note already open: on the ink whose full editor
    // it marks open. Every other way the explorer opens a file opens an ink
    // as a picture still.
    doc.addEventListener(
      "click",
      (event) => {
        if (event.defaultPrevented) return;
        const path = explorerFileClicked(event);
        const file =
          path === undefined ? null : this.#app.vault.getFileByPath(path);
        if (file === null || !isInkPath(file.path)) return;
        const answer = selectInExplorer(this.#app, event, file.path);
        event.preventDefault();
        if (answer === "kept" && this.#actions.markedOpen(file)) return;
        this.#actions.edit(file, "tab");
      },
      { capture: true, signal },
    );
  }

  /** Has the document in a frame answered in too. */
  #followFrames(doc: Document, signal: AbortSignal): void {
    // A canvas card's own editor is a document in a frame, which no workspace
    // event names. The renderer watches it as the frame appears, and calls
    // this for it; the frame also takes the focus as it opens.
    doc.addEventListener(
      "focusin",
      (event) => {
        const frame = event.targetNode;
        if (frame?.instanceOf(HTMLIFrameElement) !== true) return;
        this.#actions.watchFrame(frame);
      },
      { signal },
    );
  }

  /** Stops answering in every document. */
  stop(): void {
    for (const stop of this.#answering.values()) stop.abort();
    this.#answering.clear();
  }
}
