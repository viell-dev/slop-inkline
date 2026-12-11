// Where an ink's items go in a menu: first, with a divider under them. Also
// the menu Obsidian shows for a link to an ink, and what keeps a menu that
// has been chosen from off the keyboard.

import {
  Component,
  Menu,
  parseLinktext,
  type App,
  type TFile,
  type WorkspaceLeaf,
} from "obsidian";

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
