// The full editor: the editor in editor.ts, in a tab of its own, as a page of
// the workspace that can sit in a split or a popout window beside notes, as
// many at once as there are inks to edit. Its keys hold while its tab is the
// active one. A tab closes as Obsidian closes it, without asking, so the page
// keeps unsaved work as a draft, which the ink offers when it opens again and
// which Recover drafts lists; the workspace's layout keeps each page's ink and
// draft, so that it reopens where it was at startup. A page closes as its ink
// is deleted. It can also hold a new ink, which it saves without inserting it
// anywhere, and Next saves the ink and starts a new one in the same tab.

import {
  ItemView,
  Notice,
  Scope,
  type App,
  type TFile,
  type ViewStateResult,
  type WorkspaceLeaf,
} from "obsidian";
import { InkEditor, type EditorOptions, type EditorTools } from "./editor.ts";
import type { DraftStore } from "./drafts.ts";
import type { EditorRequest, NewInkPlace, NewInkRequest } from "./opening.ts";
import { inkNameAt, parentPath } from "../vault/names.ts";
import { markNotice } from "../notices.ts";

/** The page's view type, as Obsidian registers and restores it. */
export const pageViewType = "inkline-ink-editor";

/** What a page is lent by the plugin. */
export interface PageHost {
  /** Reads `file` for an editor, as `readEditor` in opening.ts does. */
  readonly read: (
    file: TFile,
    request: EditorRequest,
  ) => Promise<EditorOptions | undefined>;
  /**
   * The options of an editor for a new ink that no note inserts, as
   * `newInkEditor` in opening.ts gives them.
   */
  readonly create: (
    place: NewInkPlace,
    request: NewInkRequest,
  ) => EditorOptions;
  /**
   * Brings forward the editor open on the ink at `path` other than `page`'s,
   * in a modal or another page, or another page reading it to open; returns
   * whether there was one.
   */
  readonly revealOther: (path: string, page: InkEditorPage) => boolean;
  /**
   * Told as the page, in `leaf`, the active tab, shows another ink, or its new
   * ink once made, for the file explorer to mark.
   */
  readonly shown: (leaf: WorkspaceLeaf) => void;
  /** The vault's drafts. */
  readonly drafts: DraftStore;
  /** Aborts as Inkline unloads. */
  readonly unloaded: AbortSignal;
}

/**
 * What the workspace's layout keeps of a page: the path of its ink, or for a
 * new ink not saved yet, where it goes; the id of its own draft, which it goes
 * on with as it reopens; and, as it first opens from the list of drafts, the
 * draft chosen there, to offer first.
 */
interface PageState {
  readonly file?: string;
  readonly new?: NewInkPlace;
  readonly draft?: string;
  readonly offer?: string;
}

/** `value` as a new ink's place, as {@link PageState} keeps it. */
function newInkPlace(value: unknown): NewInkPlace | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const note: unknown = Reflect.get(value, "note");
  const folder: unknown = Reflect.get(value, "folder");
  if (typeof note !== "string") return undefined;
  return typeof folder === "string" ? { note, folder } : { note };
}

/**
 * `state` as a page's, from the layout or from {@link openPage} and
 * {@link openNewPage}.
 */
function pageState(state: unknown): PageState {
  if (typeof state !== "object" || state === null) return {};
  const text = (key: "file" | "draft" | "offer"): Record<string, string> => {
    const value: unknown = Reflect.get(state, key);
    return typeof value === "string" && value !== "" ? { [key]: value } : {};
  };
  const place = newInkPlace(Reflect.get(state, "new"));
  return {
    ...text("file"),
    ...(place === undefined ? {} : { new: place }),
    ...text("draft"),
    ...text("offer"),
  };
}

/** Whether a modal is open in `element`'s window, which has the keys then. */
function modalOver(element: HTMLElement): boolean {
  return element.doc.querySelector(".modal-container") !== null;
}

/**
 * Opens `file` in a new tab's page, which reads it, offering the draft whose
 * id is `first` first, and resolves once it has opened or said why not.
 */
export async function openPage(
  leaf: WorkspaceLeaf,
  file: TFile,
  first?: string,
): Promise<void> {
  const state: Record<string, unknown> & PageState = {
    file: file.path,
    ...(first === undefined ? {} : { offer: first }),
  };
  await leaf.setViewState({ type: pageViewType, active: true, state });
  // Obsidian makes the tab active once the page has its state, after the
  // editor loaded.
  if (leaf.view instanceof InkEditorPage) leaf.view.editor?.focus();
}

/**
 * Opens a new ink that no note inserts in a new tab's page, which saves it to
 * `place`, and resolves once its editor has loaded.
 */
export async function openNewPage(
  leaf: WorkspaceLeaf,
  place: NewInkPlace,
): Promise<void> {
  const state: Record<string, unknown> & PageState = { new: place };
  await leaf.setViewState({ type: pageViewType, active: true, state });
  if (leaf.view instanceof InkEditorPage) leaf.view.editor?.focus();
}

/**
 * Says that the editor of the ink at `path` closed, as the ink is no longer in
 * the vault, and how to get back what `drafts` keeps of it. With `expected`, as
 * when it was just deleted, it says so only if a draft is kept.
 */
function sayGone(path: string, drafts: DraftStore, expected: boolean): void {
  const kept = drafts.forTarget({ kind: "file", path }).length > 0;
  if (expected && !kept) return;
  markNotice(
    new Notice(
      kept
        ? `${inkNameAt(path)} is no longer in the vault, so its editor closed. Its unsaved changes are kept as a draft. To get them back, run Inkline: Recover drafts from the command palette.`
        : `${inkNameAt(path)} is no longer in the vault, so its editor closed.`,
    ),
  );
}

/**
 * Closes the tabs on the ink at `path`, just deleted, that Obsidian has not
 * loaded, as it loads a tab of its layout only once it is shown. A loaded one
 * closes itself.
 */
export function closeUnloadedPages(
  app: App,
  drafts: DraftStore,
  path: string,
): void {
  for (const leaf of app.workspace.getLeavesOfType(pageViewType)) {
    if (leaf.view instanceof InkEditorPage) continue;
    if (leaf.getViewState().state?.file !== path) continue;
    leaf.detach();
    sayGone(path, drafts, true);
  }
}

/**
 * The editor in a page of the workspace. The page reads its ink as Obsidian
 * gives it its state, from {@link openPage} or the layout at startup, and
 * loads an editor on it, ending and unloading that editor before the page's
 * own unloading, as {@link EditorFrame} asks: a tab that closes retires its
 * editor, which keeps unsaved work as a draft. Each load of an editor has a
 * scope of its own for its keys. The page stays open as the editor saves, and
 * Esc never closes it: its tab closes as other tabs do, and as its ink is
 * deleted.
 *
 * A page from {@link openNewPage} holds a new ink, which no note inserts,
 * until its first save makes the file; from then on, it is that ink's page.
 * Until then, the layout keeps where the ink goes, and the page's own draft,
 * which it goes on with as it reopens. Next saves the page's ink and makes
 * the page a new ink's in its folder.
 */
export class InkEditorPage extends ItemView {
  override navigation = false;
  readonly #host: PageHost;
  /** The path of the ink the page is for, as its state last said. */
  #path: string | undefined;
  /** Where the page's new ink goes, until its first save makes the file. */
  #place: NewInkPlace | undefined;
  /** The id of the page's own draft, as the layout kept it. */
  #draft: string | undefined;
  /** The editor, once loaded, until it is unloaded. */
  #editor: InkEditor | undefined;
  /** Whether the editor has ended, as it does once retired. */
  #ended = false;
  /** Counts the page's reads, so that only the newest opens an editor. */
  #reads = 0;
  /** Whether the page is reading its ink to open it. */
  #reading = false;
  /** Set while the page unloads, as when its tab closes. */
  #unloading = false;

  constructor(leaf: WorkspaceLeaf, host: PageHost) {
    super(leaf);
    this.#host = host;
  }

  /** The editor on the page, once it has loaded. */
  get editor(): InkEditor | undefined {
    return this.#editor;
  }

  /** The path of the ink the page is for, which follows renames. */
  get path(): string | undefined {
    return this.#editor?.path ?? this.#path;
  }

  /** Whether the page is reading its ink, to open it once read. */
  get reading(): boolean {
    return this.#reading;
  }

  /**
   * The id of the page's own draft: its editor's, or the one it goes on with
   * once it opens.
   */
  get draftId(): string | undefined {
    return this.#editor?.draftId ?? this.#draft;
  }

  /** Brings the page forward, and its editor once it has one. */
  reveal(): void {
    const editor = this.#editor;
    if (editor === undefined) {
      void this.app.workspace.revealLeaf(this.leaf);
    } else {
      editor.reveal();
    }
  }

  override getViewType(): string {
    return pageViewType;
  }

  override getDisplayText(): string {
    const { path } = this;
    if (path !== undefined) return inkNameAt(path);
    return this.#place === undefined ? "Ink" : "New ink";
  }

  override getIcon(): string {
    return "pencil";
  }

  override getState(): Record<string, unknown> {
    const { path, draftId: draft } = this;
    const place = path === undefined ? this.#place : undefined;
    return {
      ...(path === undefined ? {} : { file: path }),
      ...(place === undefined ? {} : { new: place }),
      ...(draft === undefined ? {} : { draft }),
    };
  }

  /**
   * Opens the ink that `state` names, going on with the page's own draft from
   * before, or offering the draft chosen from the list of drafts first, or a
   * new ink, going on with its own draft from before. The same ink, as when
   * Obsidian sets the state again to show a new name, leaves the editor as it
   * is.
   */
  override async setState(
    state: unknown,
    result: ViewStateResult,
  ): Promise<void> {
    const { file, new: place, draft, offer } = pageState(state);
    await super.setState(state, result);
    const editor = this.#editor;
    if (
      editor !== undefined &&
      (file === undefined
        ? place !== undefined && editor.path === undefined
        : file === this.path)
    ) {
      return;
    }
    this.#path = file;
    this.#place = file === undefined ? place : undefined;
    this.#draft = draft;
    this.#endEditor();
    if (file !== undefined) {
      await this.#open(file, offer ?? draft, offer === undefined);
    } else if (place !== undefined) {
      this.#openNew(place, { first: draft });
    } else {
      this.#closeLater();
    }
  }

  override onload(): void {
    super.onload();
    // A new name shows in the tab, and goes in the layout.
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        if (oldPath !== this.#path && file.path !== this.#editor?.path) return;
        this.#path = file.path;
        this.#showState();
      }),
    );
    // The editor's elements, and what it listens to in its window, stay with
    // the window it opened in, so the page loads it again in the window its
    // tab moved to, from its draft, with its tools. Its Undo history goes:
    // nothing outside the editor holds it.
    this.register(
      this.containerEl.onWindowMigrated(() => {
        this.#reload();
      }),
    );
  }

  /** Ends the editor before the page lets go of it, as a tab closes. */
  override onunload(): void {
    this.#unloading = true;
    this.#endEditor();
    super.onunload();
  }

  /**
   * Reads the ink at `path` and loads an editor on it, unless a newer read,
   * or the page closing, has taken its place; `first` is the draft to offer
   * first, or the page's own to go on with if `resume`. A file that does not
   * open says why, and the page closes; so does one that another editor has
   * open, which comes forward.
   */
  async #open(
    path: string,
    first: string | undefined,
    resume: boolean,
    tools?: EditorTools,
  ): Promise<void> {
    const read = ++this.#reads;
    const wanted = (): boolean =>
      read === this.#reads && !this.#unloading && !this.#host.unloaded.aborted;
    const file = this.app.vault.getFileByPath(path);
    if (file === null) {
      sayGone(path, this.#host.drafts, false);
      this.#closeLater();
      return;
    }
    // As when a tab on it is split, or the layout has two.
    if (this.#host.revealOther(path, this)) {
      this.#closeLater();
      return;
    }
    const modals = this.containerEl.doc.querySelectorAll(".modal-container");
    this.#reading = true;
    let options;
    try {
      options = await this.#host.read(file, {
        ...(first === undefined ? {} : { first }),
        ...(resume && first !== undefined ? { resume } : {}),
        wanted,
        mayAsk: () =>
          this.containerEl.doc.querySelectorAll(".modal-container").length ===
          modals.length,
      });
    } finally {
      if (read === this.#reads) this.#reading = false;
    }
    if (!wanted()) return;
    if (options === undefined) {
      this.#closeLater();
      return;
    }
    // Another editor may have opened it while it was read.
    if (this.#host.revealOther(path, this)) {
      this.#closeLater();
      return;
    }
    this.#load(tools === undefined ? options : { ...options, tools });
  }

  /**
   * Loads an editor on a new ink that goes to `place`, starting as `start`
   * says: going on with `first`, the page's own draft from before, if any, or
   * offering no draft if `fresh`, as after Next; and with `tools`, as after a
   * move to another window or Next. A read still under way opens nothing.
   */
  #openNew(
    place: NewInkPlace,
    start: {
      readonly first?: string | undefined;
      readonly tools?: EditorTools | undefined;
      readonly fresh?: boolean;
    } = {},
  ): void {
    const { first, tools, fresh } = start;
    this.#reads++;
    this.#reading = false;
    this.#load(
      this.#host.create(place, {
        ...(first === undefined ? {} : { first, resume: true }),
        ...(tools === undefined ? {} : { tools }),
        ...(fresh === true ? { fresh } : {}),
        // The tab shows the ink's name, and the layout keeps its file.
        made: () => {
          this.#showState();
        },
      }),
    );
  }

  /** Loads an editor with `options`, with a scope of its own for its keys. */
  #load(options: EditorOptions): void {
    const { contentEl } = this;
    contentEl.empty();
    const titleEl = contentEl.createDiv({ cls: "inkline-page-title" });
    const bodyEl = contentEl.createDiv({ cls: "inkline-page-body" });
    // A scope for each load, as the editor never takes its keys out.
    const scope = new Scope(this.app.scope);
    this.scope = scope;
    this.#ended = false;
    const editor: InkEditor = new InkEditor(
      this.app,
      {
        element: contentEl,
        titleEl,
        contentEl: bodyEl,
        scope,
        onTop: () => !modalOver(contentEl),
        takesPaste: (event) =>
          !modalOver(contentEl) &&
          (event.composedPath().includes(contentEl) ||
            (event.target === contentEl.doc.body && this.#active())),
        staysOpen: true,
        reveal: () => {
          const { workspace } = this.app;
          void workspace.revealLeaf(this.leaf);
          workspace.setActiveLeaf(this.leaf, { focus: true });
        },
        next: (tools) => {
          if (this.#editor === editor) this.#next(editor, tools);
        },
        closeDeleted: () => {
          if (this.#editor !== editor) return;
          const { path } = editor;
          this.#endEditor();
          if (path !== undefined) sayGone(path, this.#host.drafts, true);
          this.#closeLater();
        },
        close: () => {
          // The editor has ended of its own accord, as when it retired: the
          // page unloads it and closes, unless Inkline is unloading, when
          // Obsidian closes the tab itself. One the page ends itself is no
          // longer its editor by then.
          this.#ended = true;
          if (this.#editor !== editor) return;
          this.#unload(editor);
          if (!this.#host.unloaded.aborted) this.#closeLater();
        },
      },
      options,
    );
    // Esc drops a shape being placed, or stops a drag, as in the modal.
    scope.register([], "Escape", (event) => {
      editor.escape(event);
      return false;
    });
    this.#editor = editor;
    editor.load();
    if (this.#active()) editor.focus();
    // The layout keeps the editor's own draft from now on.
    this.#showState();
  }

  /**
   * Starts a blank new ink in place of the one `editor` has just saved, with
   * `tools`, as Next does: in that ink's folder, as from the note the page's
   * own new ink was started in, if it was one, offering no draft. The tab
   * stays, and the layout keeps where the new ink goes until its first save.
   */
  #next(editor: InkEditor, tools: EditorTools): void {
    const { path } = editor;
    const note = this.#place?.note ?? "";
    // A save always gives the ink its file; without one, it goes where the
    // page's new ink went.
    const place: NewInkPlace =
      path === undefined
        ? (this.#place ?? { note })
        : { note, folder: parentPath(path) };
    this.#endEditor();
    this.#path = undefined;
    this.#place = place;
    this.#draft = undefined;
    this.#openNew(place, { tools, fresh: true });
  }

  /** Whether the page's tab is the active one. */
  #active(): boolean {
    return this.app.workspace.getActiveViewOfType(InkEditorPage) === this;
  }

  /**
   * Ends the editor, if it is open, keeping unsaved work as a draft, as
   * {@link InkEditor.dispose} does, and unloads it. The page lets go of it
   * first, so that its closing as it ends leaves the tab open: the page is
   * loading another, or closing already.
   */
  #endEditor(): void {
    const editor = this.#editor;
    if (editor === undefined) return;
    this.#editor = undefined;
    if (!this.#ended) editor.dispose();
    this.#unload(editor);
  }

  /**
   * Unloads `editor`, which has ended, keeping the id of its draft, and the
   * path of the file that a new ink's first save made.
   */
  #unload(editor: InkEditor): void {
    const { path } = editor;
    if (path !== undefined) {
      this.#path = path;
      this.#place = undefined;
    }
    this.#editor = undefined;
    this.#draft = editor.draftId;
    this.scope = null;
    editor.unload();
  }

  /**
   * Loads the editor again, from its draft, with its tools, in the window the
   * page is in now.
   */
  #reload(): void {
    const editor = this.#editor;
    if (editor === undefined || this.#ended) return;
    if (editor.path === undefined && this.#place === undefined) return;
    const tools = editor.handOver();
    this.#endEditor();
    // A new ink not saved yet has no path, and the page still its place.
    const path = this.path;
    if (path !== undefined) {
      void this.#open(path, this.#draft, true, tools);
    } else if (this.#place !== undefined) {
      this.#openNew(this.#place, { first: this.#draft, tools });
    }
  }

  /**
   * Shows the page's name in its tab, has the layout keep its state, and has
   * the file explorer mark its ink, if its tab is the active one.
   */
  #showState(): void {
    if (this.#unloading) return;
    // Setting the same state again leaves the editor as it is, and has
    // Obsidian show the name again, which it offers no other way to do.
    void this.leaf.setViewState(this.leaf.getViewState());
    this.app.workspace.requestSaveLayout();
    if (this.#active()) this.#host.shown(this.leaf);
  }

  /**
   * Closes the page's tab, once Obsidian has finished giving it its state:
   * a tab closed within that would leave an empty tab in its place.
   */
  #closeLater(): void {
    if (this.#unloading) return;
    this.containerEl.win.setTimeout(() => {
      if (!this.#unloading) this.leaf.detach();
    });
  }
}
