// The windows Inkline shows in: Obsidian's main window and its popouts. They
// share one set of scripts, and a view's elements move between them with its
// tab. What is made for an element and reports as a window draws, such as an
// observer of its size, is made from the window the element is in, and made
// again in each window it moves to.

/**
 * The window that `node` is in now, with its constructors, such as
 * `ResizeObserver`: Obsidian's `win` is the same window, typed without them.
 * Another window's observer reports only as that window draws, so a popout's
 * editor followed its own sizes late, or not at all (#498).
 */
export function ownWindow(node: Node): typeof window {
  return node.doc.defaultView ?? window;
}

/**
 * Calls `report` as `element`'s size changes, observed from the window it is
 * in, and again from each window it moves to with its tab: the observer of
 * the window it left would report only as that one draws, and never once it
 * closes (#503). Gives a function that stops observing.
 */
export function observeSize(
  element: HTMLElement,
  report: (entry: ResizeObserverEntry) => void,
): () => void {
  const observe = (): ResizeObserver => {
    const observer = new (ownWindow(element).ResizeObserver)((entries) => {
      for (const entry of entries) report(entry);
    });
    observer.observe(element);
    return observer;
  };
  let observer = observe();
  const unregister = element.onWindowMigrated(() => {
    observer.disconnect();
    observer = observe();
  });
  return () => {
    unregister();
    observer.disconnect();
  };
}
