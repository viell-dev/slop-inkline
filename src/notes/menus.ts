// Inkline's items in menus: those that open an ink, in the menus of its file
// and its image, first and with a divider under them, and New ink, in a
// folder's. Also the menu Obsidian shows for a link to an ink, and what keeps
// a menu that has been chosen from off the keyboard.

import {
  Component,
  Menu,
  parseLinktext,
  requireApiVersion,
  TFile,
  TFolder,
  type App,
  type TAbstractFile,
  type WorkspaceLeaf,
} from "obsidian";
import { isInkPath } from "../format/ink-file.ts";
import type { EditorMode } from "../settings.ts";

/**
 * The section of a menu that an ink's items go in, so that they come first,
 * with a divider under them, as Obsidian draws between sections. `source` is
 * what the menu's `file-menu` event names it, if it has one.
 *
 * A menu orders its items by section: first the sections it names, in its
 * order, then any other, in the order their first items came. The menus
 * Obsidian builds for a file or a link name `title` first, which holds on the
 * desktop at most a label naming the file. A tab's More options menu does so
 * from Obsidian 1.16; before, it named `close` first, which holds nothing on
 * the desktop, and no `title`, while 1.16 names `close` last. Those names are
 * what their open menus show in `data-section`, as Obsidian's API suggests
 * reading them, in Obsidian 1.13.4, 1.15.1 and 1.16.2. A menu that Inkline
 * builds names none, and takes the ink's items before any other, so they come
 * first there too. A callout's and a table's menus in Live Preview name
 * neither section, and take them last. Adding them before Obsidian adds its own
 * doesn't help: asking for the event's menu prevents the event's default, and a
 * table then adds none of its items, while a callout's menu puts its named
 * sections first whatever came before (#694).
 */
function inkMenuSection(source?: string): string {
  return source === "more-options" && !requireApiVersion("1.16.0")
    ? "close"
    : "title";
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

/** What the items {@link InkMenus} adds do, and the setting they go by. */
export interface InkMenuActions {
  /** The editor Default editor mode chooses. */
  readonly editorMode: () => EditorMode;
  /** Opens `file` in the editor `mode` names, or else that one. */
  readonly edit: (file: TFile, mode?: EditorMode) => void;
  /** Starts a new ink saved in `folder`, "" for the vault's top folder. */
  readonly create: (folder: string) => void;
}

/** Inkline's items in menus: Obsidian's, and those Inkline shows. */
export class InkMenus {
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

  /**
   * Shows {@link showLinkMenu} for `file`, the symbol that `image` shows, from
   * the leaf the image is in, with Edit ink's items first.
   */
  showSymbolMenu(
    file: TFile,
    image: HTMLImageElement,
    event: MouseEvent,
  ): void {
    showLinkMenu(this.#app, file, leafOf(this.#app, image), event, (menu) => {
      this.addEditItems(menu, file);
    });
  }
}
