// Showing the ink library in end-to-end tests, waiting for its sidebar to
// finish opening before tests aim clicks, drags, or hovers at its cards (#616),
// and setting that sidebar's width.

import { browser } from "@wdio/globals";
import { reachablePlaceOf } from "./pointer.ts";

/**
 * Opens the ink library in the right sidebar, and returns once its view is
 * visible and its sidebar has stopped moving. The first time the library
 * opens, Obsidian slides the right sidebar from 0 to 300 pixels wide after
 * the library has drawn its cards, so a click or hover aimed before the slide
 * ends can land beside its target (#616).
 */
export async function showLibrary(): Promise<void> {
  await browser.executeObsidianCommand("inkline:show-library");
  await browser.$(".inkline-library-list").waitForExist();
  await reachablePlaceOf(".inkline-library");
}

/** Sets the right sidebar's width, as dragging its edge does. */
export async function setSidebarWidth(width: number): Promise<void> {
  await browser.executeObsidian(({ app }, size) => {
    const sidebar = app.workspace.rightSplit;
    const setSize: unknown = Reflect.get(sidebar, "setSize");
    if (typeof setSize !== "function") throw new Error("no sidebar size");
    Reflect.apply(setSize, sidebar, [size]);
  }, width);
}
