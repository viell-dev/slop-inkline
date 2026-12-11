// Help: the quick start of quick-start.ts, shown over the editor, so that a
// person can look up a tool or a key without leaving a drawing.

import { Modal, type App } from "obsidian";
import { controls, keyText } from "./control-table.ts";
import { mac } from "./controls.ts";
import { quickStart } from "./quick-start.ts";

/** What opening Help does around it, for {@link openHelp}. */
export interface HelpHooks {
  /** Help opened, as one of the editor's questions, which close with it. */
  opened(help: Modal): void;
  /** Help closed. */
  closed(help: Modal): void;
  /** After Help closed, once Obsidian gave the focus back to its opener. */
  resume(): void;
}

/** Opens Help: a short guide available without leaving a drawing. */
export function openHelp(app: App, hooks: HelpHooks): void {
  const help = new Modal(app);
  help.setTitle(quickStart.title);
  help.modalEl.addClass("inkline-help");
  const content = help.contentEl;
  content.createEl("p", { text: quickStart.intro });
  const opens = controls.find(({ id }) => id === "help")?.keys ?? [];
  content.createEl("p", {
    text: opens.map((key) => `${keyText(key, mac)} opens this help.`).join(" "),
  });
  for (const { heading, entries } of quickStart.sections) {
    const section = content.createEl("section");
    section.createEl("h2", { text: heading });
    const list = section.createEl("ul");
    for (const { title, actions = [], description } of entries) {
      const item = list.createEl("li");
      if (title !== undefined) {
        item.createEl("strong", { text: title });
        item.appendText(" ");
      }
      for (const { text, keys } of actions) {
        const action = item.createSpan({ cls: "inkline-help-action" });
        action.createEl("strong", { text });
        for (const key of keys) {
          action.appendText(" ");
          action.createEl("kbd", { text: keyText(key, mac) });
        }
        item.appendText(" ");
      }
      if (description !== undefined) {
        item.appendText(description);
      }
    }
  }
  content.createEl("p").createEl("a", {
    cls: "external-link",
    href: quickStart.guideUrl,
    text: "Read the Inkline guide",
  });
  help.onClose = () => {
    hooks.closed(help);
  };
  // Obsidian restores the opener's focus after onClose; resume drawing
  // after that, so the next shortcut cannot activate the Help button.
  const close = help.close.bind(help);
  help.close = () => {
    close();
    hooks.resume();
  };
  hooks.opened(help);
  help.open();
}
