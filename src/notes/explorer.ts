// What Inkline does with Obsidian's file explorer and its saved layout beyond
// Obsidian's API, which offers no way to select a file in the explorer, mark
// one as open there, or tell whether the layout keeps a ribbon button's
// place. Everything here relies on parts of Obsidian that are not in its API,
// checked in Obsidian 1.13.4 and 1.15.1, and checks each before using it:
// without one, Inkline does without what it gives, as the functions say.
//
// - The explorer's view, of type `file-explorer`, has `fileItems`, its items
//   by path, and `onFileOpen(file)`, which marks the item of `file` as the
//   open one, or none for null, clearing the selection unless the item has
//   the keyboard's focus, as Obsidian calls it on `file-open`.
// - Its `tree` has `handleItemSelection(event, item)`, which answers a click
//   on an item as the explorer's own click does, short of opening the file:
//   a plain click clears the selection and makes the item where Shift+click
//   selects from, and gives false, for the explorer to open the file then.
//   It gives true where the explorer opens nothing, as on the item already
//   marked open.
// - The layout, in `workspace.json` in the vault's configuration folder, or
//   `workspace-mobile.json` on mobile, keeps the ribbon's buttons under
//   `left-ribbon.hiddenItems`, by id, in their order, each with whether it
//   is hidden. Obsidian reads it after the plugins have loaded, and puts a
//   button it does not list first.

import { normalizePath, Platform, type App, type TFile } from "obsidian";

/** The type of the file explorer's view. */
export const explorerViewType = "file-explorer";

/** The parts of a file explorer view that Inkline uses. */
interface Explorer {
  readonly items: Readonly<Record<string, unknown>>;
  readonly markOpen: (file: TFile | null) => void;
  readonly select: (event: MouseEvent, item: unknown) => boolean;
  readonly element: HTMLElement;
}

/** `name` of `owner`, bound to it, if it is a function. */
function method(
  owner: unknown,
  name: string,
): ((...args: unknown[]) => unknown) | undefined {
  if (typeof owner !== "object" || owner === null) return undefined;
  const value: unknown = Reflect.get(owner, name);
  if (typeof value !== "function") return undefined;
  return (...args) => {
    const result: unknown = Reflect.apply(value, owner, args);
    return result;
  };
}

/** The file explorers open in `app`, with the parts Inkline uses. */
function explorers(app: App): Explorer[] {
  const found: Explorer[] = [];
  for (const leaf of app.workspace.getLeavesOfType(explorerViewType)) {
    const { view } = leaf;
    const items: unknown = Reflect.get(view, "fileItems");
    const markOpen = method(view, "onFileOpen");
    const select = method(Reflect.get(view, "tree"), "handleItemSelection");
    if (
      typeof items !== "object" ||
      items === null ||
      markOpen === undefined ||
      select === undefined
    ) {
      continue;
    }
    found.push({
      items: items as Record<string, unknown>,
      markOpen: (file) => {
        markOpen(file);
      },
      select: (event, item) => select(event, item) === true,
      element: view.containerEl,
    });
  }
  return found;
}

/**
 * Answers `event`, a plain click on the file at `path` in a file explorer,
 * as the explorer answers it, short of opening the file: "open" when the
 * explorer would open it then, "kept" when it would not, and undefined when
 * the explorer lacks what this needs, having done nothing.
 */
export function selectInExplorer(
  app: App,
  event: MouseEvent,
  path: string,
): "open" | "kept" | undefined {
  const target = event.targetNode;
  const explorer = explorers(app).find(
    ({ element }) => target !== null && element.contains(target),
  );
  if (explorer === undefined || !Object.hasOwn(explorer.items, path)) {
    return undefined;
  }
  return explorer.select(event, explorer.items[path]) ? "kept" : "open";
}

/**
 * Has every file explorer mark `file` as the open one, or none for null, as
 * on `file-open`, without telling anyone else. An explorer that lacks what
 * this needs marks nothing.
 */
export function markOpenInExplorers(app: App, file: TFile | null): void {
  for (const explorer of explorers(app)) explorer.markOpen(file);
}

/**
 * Whether the layout Obsidian reads at startup keeps a place for the ribbon
 * button `id`: undefined when that cannot be told, as from a layout that does
 * not read as the one this knows. A vault without a layout has none.
 */
export async function layoutListsRibbonButton(
  app: App,
  id: string,
): Promise<boolean | undefined> {
  const { adapter, configDir } = app.vault;
  const name = Platform.isMobile ? "workspace-mobile.json" : "workspace.json";
  const path = normalizePath(`${configDir}/${name}`);
  try {
    if (!(await adapter.exists(path))) return false;
    const layout: unknown = JSON.parse(await adapter.read(path));
    if (typeof layout !== "object" || layout === null) return undefined;
    if (!Object.hasOwn(layout, "left-ribbon")) return false;
    const ribbon: unknown = Reflect.get(layout, "left-ribbon");
    if (typeof ribbon !== "object" || ribbon === null) return undefined;
    if (!Object.hasOwn(ribbon, "hiddenItems")) return false;
    const buttons: unknown = Reflect.get(ribbon, "hiddenItems");
    if (typeof buttons !== "object" || buttons === null) return undefined;
    return Object.hasOwn(buttons, id);
  } catch {
    return undefined;
  }
}
