import {
  MarkdownView,
  Notice,
  Platform,
  Plugin,
  TFile,
  type Editor,
  type MarkdownFileInfo,
  type TAbstractFile,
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
import { InkClicks, symbolAt, symbolAtAddress } from "./notes/clicks.ts";
import { layoutListsRibbonButton, OpenInkMark } from "./notes/explorer.ts";
import { InkMenus } from "./notes/menus.ts";
import { SymbolSuggest, type SymbolTexts } from "./notes/suggest.ts";
import { recoverDrafts } from "./editor/draft-list.ts";
import {
  createSymbol,
  editSymbol,
  insertExistingSymbol,
  insertOfferedSymbol,
  insertSymbol,
  newInkEditor,
  readEditor,
  type EditorHost,
  type OpenEditor,
} from "./editor/opening.ts";
import { stalledAfter } from "./vault/file-writes.ts";
import { symbolFiles, type SymbolFiles } from "./notes/symbol-files.ts";
import { sweepStaged } from "./vault/symbol-writes.ts";
import { SymbolTextIndex } from "./vault/text-index.ts";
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
  /** Puts Edit ink and New ink in menus. */
  readonly #menus = new InkMenus(this.app, {
    editorMode: () => this.#settings.editorMode,
    edit: (file, mode) => {
      void this.editSymbol(file, mode);
    },
    create: (folder) => {
      void this.createInk({ folder });
    },
  });
  /** Answers clicks on symbols, and on inks in the file explorer. */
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
  /** Has the file explorer mark the ink open in the active full editor. */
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
          shown: (leaf) => {
            this.#openInk.refresh(leaf);
          },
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
   * if that cannot be told, when the button does not wait.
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
