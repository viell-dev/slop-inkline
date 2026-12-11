// Ids for the library's elements, and the names that a screen reader reads for
// them where Obsidian would show an `aria-label` as a tooltip.

/** How many ids {@link newId} has given, so that each is new to its window. */
let ids = 0;

/** An id for an element of the library, which no other element has. */
export function newId(what: string): string {
  ids += 1;
  return `inkline-library-${what}-${String(ids)}`;
}

/**
 * Names `element`, for a screen reader, with `text` in a hidden element of
 * `parent` that it points to. Obsidian shows an element's `aria-label` as a
 * tooltip wherever the pointer rests over it, even over empty space, which a
 * list or a form is mostly made of, and it shows nothing for this.
 */
export function nameFor(
  element: HTMLElement,
  parent: HTMLElement,
  text: string,
): HTMLElement {
  const name = parent.createSpan({
    text,
    attr: { id: newId("name"), hidden: "" },
  });
  element.setAttribute("aria-labelledby", name.id);
  return name;
}
