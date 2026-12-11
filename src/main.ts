import {
  MarkdownView,
  Menu,
  Notice,
  Platform,
  Plugin,
  TFile,
  TFolder,
  type App,
  type Component,
  type Editor,
  type MarkdownFileInfo,
  type TAbstractFile,
  type View,
  type WorkspaceLeaf,
} from "obsidian";
import { addEditorIcons, removeEditorIcons } from "./editor/controls.ts";
import { fileReturnWait } from "./editor/disk.ts";
import { DraftStore } from "./editor/drafts.ts";
import type { InkEditor } from "./editor/editor.ts";
import {
  closeUnloadedPages,
  InkEditorPage,
  openNewPage,
  openPage,
  pageViewType,
} from "./editor/page.ts";
import { isInkPath } from "./format/ink-file.ts";
import { libraryViewType, SymbolLibraryView } from "./library/view.ts";
import {
  doubleClickEditor,
  explorerFileClicked,
  MissedDoubleClick,
  symbolAt,
  symbolAtAddress,
  symbolDoubleClicked,
  symbolInBlock,
  symbolInRenderedNote,
  symbolModPressed,
  symbolOfImage,
  symbolViewerClicked,
  symbolViewerKey,
} from "./notes/clicks.ts";
import {
  explorerViewType,
  layoutListsRibbonButton,
  markOpenInExplorers,
  selectInExplorer,
} from "./notes/explorer.ts";
import { inkMenuSection, MenuChoice, showSymbolMenu } from "./notes/menus.ts";
import { SymbolSuggest, type SymbolTexts } from "./notes/suggest.ts";
import {
  createSymbol,
  editSymbol,
  insertExistingSymbol,
  insertOfferedSymbol,
  insertSymbol,
  newInkEditor,
  readEditor,
  recoverDrafts,
  type EditorHost,
  type OpenEditor,
} from "./editor/symbols.ts";
import { stalledAfter } from "./notes/file-writes.ts";
import { symbolFiles, type SymbolFiles } from "./notes/symbol-files.ts";
import { sweepStaged } from "./notes/symbol-writes.ts";
import { SymbolTextIndex } from "./notes/text-index.ts";
import { SymbolRenderer } from "./render/symbols.ts";
import { InklineSettingTab } from "./settings-tab.ts";
import {
  defaultSettings,
  readSettings,
  withSetting,
  type EditorMode,
  type SettingKey,
  type Settings,
} from "./settings.ts";
import { markNotice } from "./notices.ts";

/** Create new ink's name on the ribbon, which is also part of its id. */
const ribbonTitle = "Create new ink";

/** What the items {@link InkMenus} adds do, and the setting they go by. */
interface InkMenuActions {
  /** The editor Default editor mode chooses. */
  readonly editorMode: () => EditorMode;
  /** Opens `file` in the editor `mode` names, or else that one. */
  readonly edit: (file: TFile, mode?: EditorMode) => void;
  /** Starts a new ink saved in `folder`, "" for the vault's top folder. */
  readonly create: (folder: string) => void;
}

/** Inkline's items in menus: Obsidian's, and those Inkline shows. */
class InkMenus {
  readonly #app: App;
  readonly #actions: InkMenuActions;
  /** The menus that hold Edit ink already. */
  readonly #menusWithEdit = new WeakSet<Menu>();

  constructor(app: App, actions: InkMenuActions) {
    this.#app = app;
    this.#actions = actions;
  }

  /**
   * Puts Inkline's items in a `file-menu` event's menu. A symbol file's menu:
   * in the file explorer, on its tab, and wherever Obsidian shows a link's
   * file menu, as in the editor's menu on an embed's text and its image's
   * menu in Live Preview, but for the menus Inkline builds, which have the
   * items first already. A folder's menu in the file explorer, which takes
   * New ink.
   */
  addFileItems(menu: Menu, file: TAbstractFile, source: string): void {
    if (file instanceof TFolder) {
      this.#addNewInkItem(menu, file, source);
      return;
    }
    if (!(file instanceof TFile) || !isInkPath(file.path)) return;
    this.addEditItems(menu, file, source);
  }

  /**
   * Puts the items that open `file` in `menu`, unless it holds them already:
   * Edit ink, in the editor Default editor mode chooses, and Edit ink in full
   * editor, named as the command that does the same, when that is the quick
   * editor. They go in the section that {@link inkMenuSection} gives for
   * `source`.
   */
  addEditItems(menu: Menu, file: TFile, source?: string): void {
    if (this.#menusWithEdit.has(menu)) return;
    this.#menusWithEdit.add(menu);
    const section = inkMenuSection(source);
    const choice = menu.addChild(new MenuChoice(menu));
    const add = (title: string, icon: string, mode?: EditorMode): void => {
      menu.addItem((item) =>
        item
          .setTitle(title)
          .setIcon(icon)
          .setSection(section)
          .onClick(() => {
            choice.chosen = true;
            this.#actions.edit(file, mode);
          }),
      );
    };
    add("Edit ink", "pencil");
    if (this.#actions.editorMode() === "modal") {
      add("Edit ink in full editor", "file-plus", "tab");
    }
  }

  /**
   * Puts New ink in the file explorer's menu of `folder`, beside Obsidian's
   * New note, New canvas and New base, as Obsidian's own plugins add theirs:
   * a new ink saved in that folder, whatever the Ink folder setting says.
   * The menu keeps off the keyboard of the editor it opens, as with Edit ink.
   */
  #addNewInkItem(menu: Menu, folder: TFolder, source: string): void {
    if (source !== "file-explorer-context-menu") return;
    const choice = menu.addChild(new MenuChoice(menu));
    menu.addItem((item) =>
      item
        .setTitle("New ink")
        .setIcon("pencil")
        .setSection("action-primary")
        .onClick(() => {
          choice.chosen = true;
          this.#actions.create(folder.isRoot() ? "" : folder.path);
        }),
    );
  }

  /** {@link showSymbolMenu} for `file`, with its items first. */
  showSymbolMenu(
    file: TFile,
    image: HTMLImageElement,
    event: MouseEvent,
  ): void {
    showSymbolMenu(this.#app, file, image, event, (menu) => {
      this.addEditItems(menu, file);
    });
  }
}

/**
 * Has the file explorer mark the ink of a full editor whose tab is the
 * active one as the open file, as it marks the file of a note's or a
 * picture's tab, and the file Obsidian holds open again once another tab
 * becomes the active one. Obsidian marks the file it names in `file-open`,
 * which it names for a tab that shows a file, but not for the full editor's,
 * which only shows one. Inkline has the explorer mark the ink without
 * naming it, as Obsidian's API has nothing for that, and other listeners
 * would take it for the file Obsidian holds open, which it is not. A side
 * panel changes nothing, as with Obsidian's tabs, nor does the explorer
 * itself, which can also be a tab or a window of its own.
 */
class OpenInkMark {
  readonly #app: App;
  /** The path of the ink in a full editor, if `view` is one and has one. */
  readonly #inkPath: (view: View) => string | undefined;
  /** Aborted as this load of the plugin ends. */
  readonly #unloaded: AbortSignal;
  /**
   * The ink whose full editor the file explorer marks as open, which
   * Inkline had it mark, until the explorer marks another file.
   */
  #inkMarked: TFile | null = null;

  constructor(
    app: App,
    inkPath: (view: View) => string | undefined,
    unloaded: AbortSignal,
  ) {
    this.#app = app;
    this.#inkPath = inkPath;
    this.#unloaded = unloaded;
  }

  /** Follows the active tab, for as long as `owner` is loaded. */
  follow(owner: Component): void {
    const { workspace } = this.#app;
    // The explorer marks what Obsidian names over Inkline's mark.
    owner.registerEvent(
      workspace.on("file-open", () => {
        this.#inkMarked = null;
      }),
    );
    owner.registerEvent(
      workspace.on("active-leaf-change", (leaf) => {
        // After Obsidian names a file, which it does right after this.
        queueMicrotask(() => {
          if (leaf !== null && !this.#unloaded.aborted) {
            this.#markOpenFile(leaf);
          }
        });
      }),
    );
  }

  /** Has the file explorer mark the file open in `leaf`, the active one. */
  #markOpenFile(leaf: WorkspaceLeaf): void {
    const { workspace } = this.#app;
    const root = leaf.getRoot();
    if (root === workspace.leftSplit || root === workspace.rightSplit) return;
    const { view } = leaf;
    if (view.getViewType() === explorerViewType) return;
    // A new ink not saved yet has no file to mark.
    const path = this.#inkPath(view);
    const ink = path === undefined ? null : this.#app.vault.getFileByPath(path);
    if (ink !== null) {
      this.#inkMarked = ink;
      // Again if it is marked, for an explorer opened since.
      markOpenInExplorers(this.#app, ink);
      return;
    }
    if (this.#inkMarked === null) return;
    this.#inkMarked = null;
    markOpenInExplorers(this.#app, workspace.getActiveFile());
  }

  /** Whether `file` is the ink the file explorer marks as open. */
  marks(file: TFile): boolean {
    return file === this.#inkMarked;
  }

  /** Has the file explorer stop marking an ink, as its full editor closes. */
  clear(): void {
    if (this.#inkMarked !== null) {
      markOpenInExplorers(this.#app, this.#app.workspace.getActiveFile());
    }
  }
}

/** What {@link InkClicks} needs of the plugin. */
interface InkClickActions {
  /** Opens `file` in the editor `mode` names, or else Default editor mode's. */
  readonly edit: (file: TFile, mode?: EditorMode) => void;
  /** Whether `file` is the ink the file explorer marks as open. */
  readonly markedOpen: (file: TFile) => boolean;
  /** Shows symbols as characters in `frame`'s document, and answers in it. */
  readonly watchFrame: (frame: HTMLIFrameElement) => void;
}

/** Answers the clicks and keys on symbols that Inkline does something for. */
class InkClicks {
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
    // Both, as Chromium is phasing `unload` out, and a frame left in the map
    // stays in memory until the plugin unloads.
    const forget = (): void => {
      stop.abort();
      this.#answering.delete(doc);
    };
    view.addEventListener("pagehide", forget, { once: true, signal });
    view.addEventListener("unload", forget, { once: true, signal });
  }

  /** Stops answering in every document. */
  stop(): void {
    for (const stop of this.#answering.values()) stop.abort();
    this.#answering.clear();
  }
}

/** Inkline: symbols drawn once and written in notes like characters. */
export default class InklinePlugin extends Plugin {
  readonly #editors = new Set<InkEditor>();
  /**
   * Shows symbols in notes as characters, in every window, and in the frames
   * of canvas cards' editors, which Inkline also answers in.
   */
  readonly #renderer = new SymbolRenderer(
    Platform.resourcePathPrefix,
    (doc) => {
      this.#clicks.answer(doc);
    },
    (src) => this.#readSymbol(src),
  );
  readonly #menus = new InkMenus(this.app, {
    editorMode: () => this.#settings.editorMode,
    edit: (file, mode) => {
      void this.editSymbol(file, mode);
    },
    create: (folder) => {
      void this.createInk({ folder });
    },
  });
  readonly #clicks = new InkClicks(this.app, this.#menus, {
    edit: (file, mode) => {
      void this.editSymbol(file, mode);
    },
    markedOpen: (file) => this.#openInk.marks(file),
    watchFrame: (frame) => {
      this.#renderer.watchFrame(frame);
    },
  });
  /** What the vault's symbols say about themselves, for searching. */
  readonly #texts: SymbolTexts = new SymbolTextIndex<TFile>(
    {
      files: () =>
        this.app.vault.getFiles().filter((file) => isInkPath(file.path)),
      size: (file) => file.stat.size,
      read: async (file) =>
        new Uint8Array(await this.app.vault.readBinary(file)),
    },
    () => {
      this.#refreshLibraries();
    },
  );
  #drafts: DraftStore | undefined;
  /**
   * What this load's writes of symbol files share, as its one line of writes:
   * made once, as {@link SymbolFiles} says, and not by {@link #host}, which
   * makes another object on each call.
   */
  #files: SymbolFiles | undefined;
  /**
   * How long, in milliseconds, a save or a rename goes on before Inkline says
   * that it waits for Obsidian, read as each one starts: file-writes.ts's
   * `stalledAfter`, five seconds, which each load starts from. It is not a
   * setting, and nothing in Inkline changes it. It is public so that the
   * end-to-end tests can shorten it on the running plugin, rather than wait
   * five seconds in each test of what is said then: the modules a test loads
   * for itself are a copy, whose `stalledAfter` the plugin never reads.
   */
  stalledAfter = stalledAfter;
  /**
   * This load of the plugin, which ends as Obsidian unloads it: Obsidian makes
   * a new instance for each load. What Inkline starts that can act later, as
   * from a callback, after an await, or from a dialog, is over once it ends.
   */
  readonly #lifetime = new AbortController();
  #settings: Settings = defaultSettings;
  /** Settings writes finish in order, even when controls change quickly. */
  #savingSettings: Promise<void> = Promise.resolve();
  /** The file explorer's mark of the ink that the active full editor holds. */
  readonly #openInk = new OpenInkMark(
    this.app,
    (view) => (view instanceof InkEditorPage ? view.path : undefined),
    this.#lifetime.signal,
  );

  /** Whether this load of the plugin has yet to end. */
  get #loaded(): boolean {
    return !this.#lifetime.signal.aborted;
  }

  /** Inkline's own folder, the one Obsidian loaded it from. */
  get #folder(): string {
    return (
      this.manifest.dir ??
      `${this.app.vault.configDir}/plugins/${this.manifest.id}`
    );
  }

  /** What this load's writes of symbol files share. */
  get #symbolFiles(): SymbolFiles {
    this.#files ??= symbolFiles(
      this.app,
      this.#folder,
      this.#lifetime.signal,
      (file) => this.#texts.refresh(file),
      () => this.stalledAfter,
    );
    return this.#files;
  }

  /** What the editors this plugin opens may use while it is loaded. */
  get #host(): EditorHost {
    this.#drafts ??= new DraftStore(this.app);
    return {
      ...this.#symbolFiles,
      settings: () => this.#settings,
      drafts: this.#drafts,
      texts: this.#texts,
      lifecycle: {
        opened: (editor) => this.#editors.add(editor),
        closed: (editor) => this.#editors.delete(editor),
      },
      revealEditor: (path) => this.#revealEditor(path),
      openPage: (file, first) =>
        openPage(this.app.workspace.getLeaf("tab"), file, first),
      openNewPage: (place) =>
        openNewPage(this.app.workspace.getLeaf("tab"), place),
      tabDrafts: () => this.#tabDrafts(),
    };
  }

  /**
   * The ids of the drafts that the full editors' tabs go on with: a loaded
   * page's editor's, or as a tab not loaded yet keeps it in its state.
   */
  #tabDrafts(): Set<string> {
    const ids = new Set<string>();
    for (const leaf of this.app.workspace.getLeavesOfType(pageViewType)) {
      const { view } = leaf;
      const draft: unknown =
        view instanceof InkEditorPage
          ? view.draftId
          : leaf.getViewState().state?.draft;
      if (typeof draft === "string") ids.add(draft);
    }
    return ids;
  }

  /**
   * Brings forward the editor open on the ink at `path`, other than
   * `page`'s: a modal's or a page's, or a page reading it to open, or a tab
   * not yet shown since startup, which opens as it is shown. Gives it, or
   * undefined if there is none.
   */
  #revealEditor(path: string, page?: InkEditorPage): OpenEditor | undefined {
    for (const editor of this.#editors) {
      if (editor.path !== path || editor === page?.editor) continue;
      editor.reveal();
      return { draftId: editor.draftId };
    }
    for (const leaf of this.app.workspace.getLeavesOfType(pageViewType)) {
      const { view } = leaf;
      if (view === page) continue;
      // A page with an editor is among the editors above.
      if (view instanceof InkEditorPage) {
        if (!view.reading || view.path !== path) continue;
        view.reveal();
        return { draftId: view.draftId };
      }
      const { state } = leaf.getViewState();
      if (state?.file !== path) continue;
      void this.app.workspace.revealLeaf(leaf);
      const draft = state.draft;
      return { draftId: typeof draft === "string" ? draft : undefined };
    }
    return undefined;
  }

  override async onload(): Promise<void> {
    // Read while the settings are, before Obsidian reads the layout.
    const ribbonListed = this.app.workspace.layoutReady
      ? Promise.resolve(undefined)
      : layoutListsRibbonButton(this.app, `${this.manifest.id}:${ribbonTitle}`);
    try {
      this.#settings = readSettings(await this.loadData());
    } catch {
      markNotice(
        new Notice(
          "Inkline settings could not be read. Using defaults for this session.",
        ),
      );
    }
    const listed = await ribbonListed;
    // Obsidian can unload the plugin while its settings are read, and would
    // never undo what this went on to register.
    if (!this.#loaded) return;
    addEditorIcons();
    // What a save that made a symbol's file left in Inkline's folder, as when
    // Obsidian closed during it. Saves that start meanwhile keep their own.
    void sweepStaged(this.app.vault, this.#folder);
    this.#renderer.configure(
      this.#settings.symbolScale / 100,
      this.#settings.textColor,
    );
    this.addSettingTab(
      new InklineSettingTab(this.app, this, {
        settings: () => this.#settings,
        change: (key, value) => this.#change(key, value),
      }),
    );
    // The main window's document, which the workspace itself is in: every
    // other window's is watched as it opens, and those already open once the
    // layout is ready. Not `activeDocument`, which is the focused window's and
    // can be a popout's at load.
    const mainDoc = this.app.workspace.containerEl.doc;
    this.#renderer.watch(mainDoc);
    // Obsidian can leave existing embeds pointing at the old resource URL
    // after an image changes. Refresh both their pixels and their ink mask.
    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (file instanceof TFile && isInkPath(file.path)) {
          this.#renderer.refresh(this.app.vault.getResourcePath(file));
        }
      }),
    );
    // A file made, deleted, or moved is not the one refreshed before at its
    // path, nor at the one it left.
    const forget = (path: string): void => {
      this.#renderer.forget(this.app.vault.adapter.getResourcePath(path));
    };
    this.registerEvent(
      this.app.vault.on("create", (file) => {
        forget(file.path);
      }),
    );
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        forget(file.path);
      }),
    );
    // A full editor's tab that Obsidian has not loaded since startup has no
    // editor to follow its ink's file, and wait for it to come back.
    this.registerEvent(
      this.app.vault.on("delete", ({ path }) => {
        if (!isInkPath(path)) return;
        window.setTimeout(() => {
          if (!this.#loaded || this.app.vault.getFileByPath(path) !== null) {
            return;
          }
          closeUnloadedPages(this.app, this.#host.drafts, path);
        }, fileReturnWait);
      }),
    );
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        forget(oldPath);
        forget(file.path);
      }),
    );
    // Markdown also renders in temporary documents, such as the hidden
    // PDF export window, which is not a workspace popout. Obsidian prints an
    // export once what its post-processors return there has resolved: the
    // promise of the symbols' print copies.
    this.registerMarkdownPostProcessor((element) => {
      if (!this.#loaded) return;
      this.#renderer.watch(element.doc);
      if (element.doc === mainDoc) return;
      return this.#renderer.prepareForPrint(element);
    });
    this.#clicks.answer(mainDoc);
    this.#openInk.follow(this);
    this.registerEvent(
      this.app.workspace.on("window-open", (win) => {
        this.#renderer.watch(win.doc);
        this.#clicks.answer(win.doc);
      }),
    );
    this.registerEvent(
      this.app.workspace.on("window-close", (win) => {
        this.#renderer.unwatch(win.doc);
      }),
    );
    // Popout windows open before Inkline was. The callback cannot be taken
    // back, and can come after an unload, which it would undo.
    this.app.workspace.onLayoutReady(() => {
      if (!this.#loaded) return;
      this.app.workspace.iterateAllLeaves((leaf) => {
        this.#renderer.watch(leaf.view.containerEl.doc);
        this.#clicks.answer(leaf.view.containerEl.doc);
      });
      this.#indexText();
    });
    // A new ink that no note inserts, saved where new inks go: in the editor
    // that Default editor mode chooses, or in the one the command names, so
    // that each can have a hotkey of its own.
    this.addCommand({
      id: "create-symbol",
      name: "Create new ink",
      callback: () => {
        void this.createInk();
      },
    });
    this.#addRibbonButton(listed);
    this.addCommand({
      id: "create-symbol-in-tab",
      name: "Create new ink in full editor",
      callback: () => {
        void this.createInk({ mode: "tab" });
      },
    });
    this.addCommand({
      id: "create-symbol-in-modal",
      name: "Create new ink in quick editor",
      callback: () => {
        void this.createInk({ mode: "modal" });
      },
    });
    // The quick flow's: the quick editor, which inserts the new ink at the
    // cursor once saved, whatever Default editor mode says. Its id is Insert
    // symbol's, as it does what that did, so that its hotkeys still apply.
    this.addCommand({
      id: "insert-symbol",
      name: "Create and insert ink",
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        // Only where there is a cursor to insert at: not in Reading view.
        if (!view?.file || view.getMode() !== "source") return false;
        if (!checking) insertSymbol(this.#host, view);
        return true;
      },
    });
    this.registerView(
      libraryViewType,
      (leaf) =>
        new SymbolLibraryView(
          leaf,
          this.#texts,
          this.#symbolFiles,
          (menu, file) => {
            this.#menus.addEditItems(menu, file);
          },
        ),
    );
    // The full editor's tabs, which the layout reopens at startup.
    this.registerView(
      pageViewType,
      (leaf) =>
        new InkEditorPage(leaf, {
          read: (file, request) => readEditor(this.#host, file, request),
          create: (place, request) => newInkEditor(this.#host, place, request),
          revealOther: (path, page) =>
            this.#revealEditor(path, page) !== undefined,
          drafts: this.#host.drafts,
          unloaded: this.#lifetime.signal,
        }),
    );
    this.addCommand({
      id: "show-library",
      name: "Show ink library",
      callback: () => {
        void this.app.workspace.ensureSideLeaf(libraryViewType, "right", {
          active: true,
        });
      },
    });
    // Offered only with the cursor on an ink's embed, which they edit: in the
    // editor that Default editor mode chooses, or in the one each names.
    this.addCommand({
      id: "edit-symbol-at-cursor",
      name: "Edit ink",
      editorCheckCallback: (checking, editor, info) =>
        this.#editAtCursor(checking, editor, info),
    });
    this.addCommand({
      id: "edit-symbol-at-cursor-in-tab",
      name: "Edit ink in full editor",
      editorCheckCallback: (checking, editor, info) =>
        this.#editAtCursor(checking, editor, info, "tab"),
    });
    this.addCommand({
      id: "edit-symbol-at-cursor-in-modal",
      name: "Edit ink in quick editor",
      editorCheckCallback: (checking, editor, info) =>
        this.#editAtCursor(checking, editor, info, "modal"),
    });
    // A symbol you already have: its name after the trigger, or a list. A
    // name no ink has yet is offered as a new one, drawn in the modal and
    // inserted in place of the trigger, whatever opens the editor elsewhere.
    this.registerEditorSuggest(
      new SymbolSuggest(
        this.app,
        () => this.#settings.trigger,
        this.#texts,
        (view, name, typed) => {
          insertOfferedSymbol(this.#host, view, name, typed);
        },
      ),
    );
    this.addCommand({
      id: "insert-existing-symbol",
      name: "Insert existing ink",
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view?.file || view.getMode() !== "source") return false;
        if (!checking) {
          if (!this.app.vault.getFiles().some((file) => isInkPath(file.path))) {
            markNotice(new Notice("There are no inks to insert yet."));
            return true;
          }
          insertExistingSymbol(
            this.app,
            this.#texts,
            view,
            this.#lifetime.signal,
          );
        }
        return true;
      },
    });
    // Every draft that no open editor holds, to get back by opening its symbol
    // or as a new symbol.
    this.addCommand({
      id: "recover-drafts",
      name: "Recover drafts",
      callback: () => {
        void recoverDrafts(this.#host);
      },
    });
    // Drafts follow their symbol, or the note a new one is in, when renamed.
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        this.#drafts ??= new DraftStore(this.app);
        this.#drafts.rename(oldPath, file.path);
      }),
    );
    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file, source) => {
        this.#menus.addFileItems(menu, file, source);
      }),
    );
  }

  /**
   * Reads what the vault's symbols say about themselves, in the background, and
   * follows the vault from then on. Once the layout is ready, as the vault
   * reports every file as created while it loads.
   */
  #indexText(): void {
    const { vault } = this.app;
    const changed = (file: TAbstractFile): void => {
      if (file instanceof TFile && isInkPath(file.path)) {
        this.#texts.changed(file);
      }
    };
    this.registerEvent(vault.on("create", changed));
    this.registerEvent(vault.on("modify", changed));
    this.registerEvent(
      vault.on("delete", (file) => {
        if (file instanceof TFile) this.#texts.removed(file);
      }),
    );
    // A file keeps its entry through a rename, in one of its folders too,
    // unless it stops or starts being a symbol.
    this.registerEvent(
      vault.on("rename", (file, oldPath) => {
        if (!(file instanceof TFile)) return;
        const now = isInkPath(file.path);
        if (now === isInkPath(oldPath)) return;
        if (now) this.#texts.changed(file);
        else this.#texts.removed(file);
      }),
    );
    this.#texts.start();
  }

  /**
   * Reads the symbol file at `src`, the address an image shows it at, for its
   * print copies. The image itself cannot give its pixels: a canvas it is
   * drawn on is tainted in Obsidian 1.15.1, as the vault's addresses are of
   * another origin than the export window's.
   */
  #readSymbol(src: string): Promise<Uint8Array> | undefined {
    const file = symbolAtAddress(this.app, src);
    if (file === undefined) return undefined;
    return this.app.vault
      .readBinary(file)
      .then((bytes) => new Uint8Array(bytes));
  }

  /** Has open libraries show what the index has since read. */
  #refreshLibraries(): void {
    for (const leaf of this.app.workspace.getLeavesOfType(libraryViewType)) {
      if (leaf.view instanceof SymbolLibraryView) leaf.view.refresh();
    }
  }

  /**
   * Puts Create new ink's button on the ribbon, where people move or hide it,
   * and the command reaches it with the ribbon hidden. Obsidian keeps each
   * button's place in the workspace's layout, which it reads at startup after
   * the plugins have loaded: a button the layout keeps a place for takes it,
   * shown or hidden as the person left it, and one it does not, as a new
   * button, goes first, above Obsidian's own. So a button the layout has no
   * place for waits for the layout, after which it goes last, under
   * Obsidian's own; `listed` says whether the layout has one, or undefined
   * if that cannot be told, when the button keeps to the layout, as before.
   * Once Obsidian has read the layout, as when Inkline is turned on later, the
   * button goes where Obsidian puts it: in its place again, or last.
   */
  #addRibbonButton(listed: boolean | undefined): void {
    const add = (): void => {
      this.addRibbonIcon("pencil", ribbonTitle, () => {
        void this.createInk();
      });
    };
    if (listed !== false || this.app.workspace.layoutReady) {
      add();
      return;
    }
    // The callback cannot be taken back, and can come after an unload.
    this.app.workspace.onLayoutReady(() => {
      if (this.#loaded) add();
    });
  }

  /**
   * Ends this load, which closes Insert existing ink's list, and closes
   * every open editor, keeping unsaved strokes as drafts that the editor
   * offers back next time, and stops anything more being written. A save
   * still running then settles its editor's draft as it ends, as the rename
   * that ends it moves the file from the path the draft names.
   */
  override onunload(): void {
    this.#lifetime.abort();
    // The file explorer stops marking the ink of a full editor, which closes.
    this.#openInk.clear();
    removeEditorIcons();
    this.#texts.stop();
    // Symbols show as the plain images they are once Inkline is off.
    this.#renderer.stop();
    this.#clicks.stop();
    for (const editor of [...this.#editors]) editor.dispose();
  }

  /** Sets and stores one setting; false if it cannot hold `value`. */
  async #change(key: SettingKey, value: unknown): Promise<boolean> {
    const changed = withSetting(this.#settings, key, value);
    if (changed === undefined) return false;
    this.#settings = changed;
    this.#renderer.configure(changed.symbolScale / 100, changed.textColor);
    const save = this.#savingSettings.then(() => this.saveData(changed));
    // A failure is announced below, and must not block the next write.
    this.#savingSettings = save.catch(() => undefined);
    try {
      await save;
      return true;
    } catch {
      markNotice(
        new Notice(
          "Inkline settings could not be saved. Changes apply for this session.",
        ),
      );
      return false;
    }
  }

  /**
   * Opens a symbol file in the editor `mode` names, or else the one Default
   * editor mode chooses; failures show a notice.
   */
  editSymbol(file: TFile, mode?: EditorMode): Promise<void> {
    return editSymbol(this.#host, file, mode === undefined ? {} : { mode });
  }

  /**
   * Opens the editor for a new ink that no note inserts, in the editor `mode`
   * names, or else the one Default editor mode chooses. Its first save makes
   * its file in `folder`, as a folder's menu would give it, or else where a new
   * ink of the active file goes: the Ink folder setting, or Obsidian's
   * attachment location for that file, or with none active, for a note in the
   * vault's top folder.
   */
  createInk({
    folder,
    mode,
  }: {
    readonly folder?: string;
    readonly mode?: EditorMode;
  } = {}): Promise<void> {
    const note = this.app.workspace.getActiveFile()?.path ?? "";
    return createSymbol(
      this.#host,
      folder === undefined ? { note } : { note, folder },
      mode,
    );
  }

  /**
   * Edit ink's command, in the editor `mode` names, or else the one Default
   * editor mode chooses: offered, as `checking` asks, only with the cursor of
   * `editor` on an ink's embed, which it opens.
   */
  #editAtCursor(
    checking: boolean,
    editor: Editor,
    info: MarkdownView | MarkdownFileInfo,
    mode?: EditorMode,
  ): boolean {
    // A canvas text card's editor has no file of its own: its links lead
    // from the canvas, which is the active file. No other editor without a
    // file has a place to resolve its links from.
    const active = this.app.workspace.getActiveFile();
    const note = info.file ?? (active?.extension === "canvas" ? active : null);
    if (note === null) return false;
    const file = symbolAt(
      this.app,
      editor.getValue(),
      editor.posToOffset(editor.getCursor()),
      note.path,
    );
    if (file === undefined) return false;
    if (!checking) void this.editSymbol(file, mode);
    return true;
  }
}
