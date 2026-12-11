// A symbol's folder on one line of a list's row, shortened to fit as
// folder-path.ts shortens it, and shortened again whenever the line's width
// changes: as the window or a sidebar is resized, or as a wider symbol widens
// the column beside it.

import { observeSize, ownWindow } from "../windows.ts";
import { shortenFolderPath, type MeasureText } from "./folder-path.ts";

/**
 * The attribute that holds what the line shows. styles.css shows it as the
 * line's generated content, which screen readers skip: they read the whole
 * path, the line's text, which takes no height of its own and so is never in
 * view, while it still asks the list for its whole width.
 */
const shownAttribute = "data-inkline-shown";

/** The class of every folder line, which styles.css shows by. */
const lineClass = "inkline-folder-line";

/** The class of a line that names the vault's top folder. */
const topClass = "inkline-folder-top";

/** The class of the whole path, read by screen readers. */
const fullClass = "inkline-folder-full";

/**
 * A canvas for each window, to measure text in: that window's own, which uses
 * its document's fonts, as a popout window has its own.
 */
const measuring = new WeakMap<
  Document,
  OffscreenCanvasRenderingContext2D | null
>();

/** How `line` measures text in its own font, or undefined if it cannot. */
function measureIn(line: HTMLElement): MeasureText | undefined {
  const doc = line.doc;
  const view = ownWindow(line);
  let context = measuring.get(doc);
  if (context === undefined) {
    context = new view.OffscreenCanvas(1, 1).getContext("2d");
    measuring.set(doc, context);
  }
  if (context === null) return undefined;
  const style = view.getComputedStyle(line);
  const font = [
    style.fontStyle,
    style.fontWeight,
    style.fontSize,
    style.fontFamily,
  ].join(" ");
  const letterSpacing =
    style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
  const canvas = context;
  return (text) => {
    canvas.font = font;
    canvas.letterSpacing = letterSpacing;
    return canvas.measureText(text).width;
  };
}

/**
 * Adds a line to `parent` with the class `cls` that shows the folder `path`
 * on one line: whole where it fits, and otherwise with the folders between
 * the first and the last collapsed, then the first too, and then the deepest
 * cut off, as {@link shortenFolderPath} does. The vault's top folder shows by
 * the name folder-path.ts gives it, in a style of its own. Should the text not
 * measure as it lays out, the line's style cuts off what is left over.
 */
export function showFolderLine(
  parent: HTMLElement,
  path: string,
  cls: string,
): HTMLElement {
  const whole = shortenFolderPath(path, Number.POSITIVE_INFINITY, () => 0);
  const line = parent.createDiv({
    cls: whole.isTop ? [cls, lineClass, topClass] : [cls, lineClass],
    attr: { [shownAttribute]: whole.text },
  });
  line.createSpan({ cls: fullClass, text: whole.full });
  // In whichever window the line is in (#604).
  const stop = observeSize(line, (entry) => {
    // A list draws its rows again as its filter changes, which takes this
    // one out of the window.
    if (!line.isConnected) {
      stop();
      return;
    }
    const width = entry.contentRect.width;
    const measure = measureIn(line);
    if (width <= 0 || measure === undefined) return;
    line.setAttribute(
      shownAttribute,
      shortenFolderPath(path, width, measure).text,
    );
  });
  return line;
}
