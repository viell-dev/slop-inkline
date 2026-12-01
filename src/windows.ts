// The windows Inkline shows in: Obsidian's main window and its popouts. They
// share one set of scripts, and a view's elements move between them with its
// tab. What is made for an element and reports as a window draws, such as an
// observer of its size, is made from the window the element is in.

/**
 * The window that `node` is in now, with its constructors, such as
 * `ResizeObserver`: Obsidian's `win` is the same window, typed without them.
 * Another window's observer reports only as that window draws, so a popout's
 * editor followed its own sizes late, or not at all (#498).
 */
export function ownWindow(node: Node): Window & typeof globalThis {
  return node.doc.defaultView ?? window;
}
