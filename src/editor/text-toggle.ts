// The button beside the symbol's name that shows and hides its readings and
// translations. It shows an icon, text, or both, as the editor's other
// buttons do, and gives its text a short form where the whole text would make
// it wider than the name field (#695).

import { ButtonComponent } from "obsidian";
import { observeSize } from "../windows.ts";
import { buttonFace, type ButtonLabels } from "./control-table.ts";
import { addButtonIcon } from "./controls.ts";

/** What {@link TextToggle} is made with. */
export interface TextToggleOptions {
  readonly labels: ButtonLabels;
  /** The id of the fields that it shows and hides. */
  readonly controls: string;
  readonly click: () => void;
}

/**
 * The button, after `name` in `header`, where the name field takes the room
 * the button leaves. Call {@link dispose} as the editor closes.
 */
export class TextToggle {
  readonly #button: HTMLElement;
  readonly #unwatch: readonly (() => void)[];

  constructor(
    header: HTMLElement,
    name: HTMLElement,
    { labels, controls, click }: TextToggleOptions,
  ) {
    const id = "readings";
    const text = "Readings and translations";
    const { buttonEl } = new ButtonComponent(header)
      .setTooltip(text)
      .onClick(click);
    buttonEl.addClass("inkline-text-toggle");
    buttonEl.dataset.inklineButton = id;
    buttonEl.setAttribute("aria-controls", controls);
    this.#button = buttonEl;
    this.expanded = false;
    const face = buttonFace(id, labels);
    addButtonIcon(buttonEl, face);
    if (!face.text) {
      this.#unwatch = [];
      return;
    }
    const label = buttonEl.createSpan({ cls: "inkline-text-toggle-label" });
    const whole = label.createSpan({ text });
    label.createSpan({ text: "Readings…" });
    // CSS can't compare the widths of two elements, so they are measured. The
    // whole text stays laid out while the short one shows, and the name field
    // and the button share one room whichever shows, so what shows never
    // changes the answer. An observer reports before the page is painted, so
    // the wrong text never shows; it watches the text too, for its font.
    const width = (element: HTMLElement): number =>
      element.getBoundingClientRect().width;
    const fit = (): void => {
      const wide = width(whole) + width(buttonEl) - width(label);
      const room = width(name) + width(buttonEl);
      buttonEl.toggleClass("is-short", wide > room - wide);
    };
    this.#unwatch = [observeSize(header, fit), observeSize(whole, fit)];
  }

  /** Says whether the fields show. */
  set expanded(open: boolean) {
    this.#button.setAttribute("aria-expanded", String(open));
  }

  /** Stops following the header's size. */
  dispose(): void {
    for (const unwatch of this.#unwatch) unwatch();
  }
}
