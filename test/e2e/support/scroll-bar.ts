// The scroll bar below the drawing area, as the editor shows it.

import { browser } from "@wdio/globals";
import type { Box } from "./pointer.ts";

/** What the scroll bar shows, as it is now. */
export interface ScrollBar {
  /** Its row's height, in CSS pixels. */
  readonly height: number;
  /** Whether its thumb shows, as while the drawing reaches past the view. */
  readonly shown: boolean;
  /** Its track's and its thumb's boxes, in the window's CSS pixels. */
  readonly track: Box;
  readonly thumb: Box;
  readonly role: string | null;
  readonly orientation: string | null;
  /** Whether it says it controls the drawing area. */
  readonly controlsSurface: boolean;
  readonly value: string | null;
  readonly hidden: string | null;
  /** Whether it can take the focus. */
  readonly focusable: boolean;
}

/** The scroll bar of the only editor. */
export async function scrollBar(): Promise<ScrollBar> {
  return browser.execute(() => {
    const editor = document.querySelector(".inkline-editor");
    const bar = editor?.querySelector(".inkline-scroll");
    const thumb = bar?.querySelector(".inkline-scroll-thumb");
    // Obsidian's instanceOf, which holds for an element of a popout window too.
    if (
      bar?.instanceOf(HTMLElement) !== true ||
      thumb?.instanceOf(HTMLElement) !== true
    ) {
      throw new Error("no scroll bar");
    }
    const box = (element: Element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { left, right, top, bottom };
    };
    const controls = bar.getAttribute("aria-controls") ?? "";
    return {
      height: bar.offsetHeight,
      shown:
        bar.offsetHeight > 0 &&
        getComputedStyle(thumb).visibility === "visible",
      track: box(bar),
      thumb: box(thumb),
      role: bar.getAttribute("role"),
      orientation: bar.getAttribute("aria-orientation"),
      controlsSurface:
        controls !== "" &&
        document.getElementById(controls) ===
          editor?.querySelector(".inkline-surface"),
      value: bar.getAttribute("aria-valuenow"),
      hidden: bar.getAttribute("aria-hidden"),
      focusable: bar.tabIndex >= 0 || thumb.tabIndex >= 0,
    };
  });
}
