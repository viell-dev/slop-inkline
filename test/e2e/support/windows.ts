// The symbol library in Obsidian's other windows, for end-to-end tests: its
// tab moved to a popout and back, as dragging it does, and its pane resized
// there, read after that window's own frames. What Inkline observes from the
// window an element is in follows it from one window to the next only if it
// is made again there (#503, #604).

import { browser } from "@wdio/globals";

/** Waits for the library's cards, or its Details, to show in this window. */
async function libraryShown(timeoutMsg: string): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        () =>
          document
            .querySelector<HTMLElement>(
              '.workspace-leaf-content[data-type="inkline-library"] .inkline-library-list',
            )
            ?.isShown() ?? false,
      ),
    { timeoutMsg },
  );
}

/**
 * Moves the library's tab to a new popout window, as dragging it out of the
 * window it is in does, from `main`, the main window, and switches to the
 * new window once the library shows there.
 */
export async function moveLibraryToPopout(main: string): Promise<void> {
  await browser.switchToWindow(main);
  const before = await browser.getWindowHandles();
  await browser.executeObsidian(({ app }) => {
    const [leaf] = app.workspace.getLeavesOfType("inkline-library");
    if (leaf === undefined) throw new Error("no library");
    app.workspace.moveLeafToPopout(leaf);
  });
  let popout: string | undefined;
  await browser.waitUntil(async () => {
    const handles = await browser.getWindowHandles();
    popout = handles.find((handle) => !before.includes(handle));
    return popout !== undefined;
  });
  if (popout === undefined) throw new Error("no popout window");
  await browser.switchToWindow(popout);
  await libraryShown("the library did not move along");
}

/**
 * Moves the library's tab back from its popout to the right sidebar, as
 * dragging it there does, and switches to `main`, the main window. Obsidian
 * has no API of its own for it: this takes the tab out of its window's tabs
 * and puts it in the sidebar's, as a drop does, in place of a new tab.
 */
export async function moveLibraryBack(main: string): Promise<void> {
  await browser.switchToWindow(main);
  await browser.executeObsidian(async ({ app }) => {
    const [leaf] = app.workspace.getLeavesOfType("inkline-library");
    const spot = app.workspace.getRightLeaf(false);
    if (leaf === undefined || spot === null) throw new Error("no library");
    const call = (on: object, method: string, ...args: unknown[]) => {
      const found: unknown = Reflect.get(on, method);
      if (typeof found !== "function") throw new Error(`no ${method}`);
      Reflect.apply(found, on, args);
    };
    const tabs = spot.parent;
    const children: unknown = Reflect.get(tabs, "children");
    if (!Array.isArray(children)) throw new Error("no sidebar tabs");
    call(leaf.parent, "removeChild", leaf);
    call(tabs, "insertChild", children.indexOf(spot), leaf);
    spot.detach();
    await app.workspace.revealLeaf(leaf);
  });
  await libraryShown("the library did not come back");
}

/**
 * Sets the library pane's width, in the window switched to, to `width`
 * pixels, as a split beside it would, or back to its own with `null`, and
 * waits for six of that window's own frames, which nothing here asks any
 * other window to draw.
 */
export async function setLibraryWidth(width: number | null): Promise<void> {
  await browser.execute(async (wanted) => {
    const pane = document.querySelector<HTMLElement>(
      '.workspace-leaf-content[data-type="inkline-library"] > .view-content',
    );
    if (pane === null) throw new Error("no library here");
    if (wanted === null) pane.style.removeProperty("width");
    else pane.style.width = `${String(wanted)}px`;
    for (let count = 0; count < 6; count++) {
      await new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => {
          resolve();
        });
      });
    }
  }, width);
}
