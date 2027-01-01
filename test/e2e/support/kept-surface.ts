// Keeping what the drawing area shows, in the page, to compare what a shape
// shows while it is placed with what is kept of it.

import { browser } from "@wdio/globals";
import { drawAndHold } from "./editor.ts";
import { framesDrawn } from "./waits.ts";

/** A point on the surface, as fractions of its width and height. */
type At = readonly [number, number];

/**
 * Drags from `from` to `to` and lets go there, in one command, keeping what
 * the drawing area shows just before the release as `name`, as {@link keep}
 * does. It is read in the page as the release arrives, before the editor
 * takes it, as a read in a command of its own would come after the press had
 * already ended as a lost capture (#391).
 */
export async function dragKeeping(
  from: At,
  to: At,
  name: string,
): Promise<void> {
  await browser.execute((kept) => {
    window.addEventListener(
      "pointerup",
      () => {
        window.inklineTest.shapeEdges.keepSurface(kept);
      },
      { capture: true, once: true },
    );
  }, name);
  await drawAndHold([from, to]);
}

/**
 * Keeps what the drawing area shows, once it has drawn its next frames, as
 * `name`, and returns how many of its pixels show ink.
 */
export async function keep(name: string): Promise<number> {
  await framesDrawn();
  return browser.execute(
    (kept) => window.inklineTest.shapeEdges.keepSurface(kept),
    name,
  );
}

/** How many pixels the drawing area kept as `a` and as `b` differ in. */
export async function pixelsApart(a: string, b: string): Promise<number> {
  return browser.execute(
    (first, second) => window.inklineTest.shapeEdges.pixelsApart(first, second),
    a,
    b,
  );
}
