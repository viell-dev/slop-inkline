// Showing the ink library in end-to-end tests, waiting for its sidebar to
// finish opening before tests aim clicks, drags, or hovers at its cards (#616).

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
