// The editor in a modal: an Obsidian modal is the frame that the editor in
// editor.ts shows in. The editor's name goes in the modal's title, the rest in
// its content, and its keys in the modal's scope. The modal's ways of closing,
// and Esc, go to the editor, which asks first about unsaved work.

import { Modal, type App } from "obsidian";
import { InkEditor, type EditorOptions } from "./editor.ts";

/**
 * The editor in a modal of its own, which loads the editor as it opens and
 * unloads it as it closes.
 */
export class InkEditorModal extends Modal {
  readonly #editor: InkEditor;

  constructor(app: App, options: EditorOptions) {
    super(app);
    this.#editor = new InkEditor(
      app,
      {
        element: this.modalEl,
        titleEl: this.titleEl,
        contentEl: this.contentEl,
        scope: this.scope,
        onTop: () => this.#onTop(),
        takesPaste: (event) => this.#takesPaste(event),
        overflow: () => this.modalEl.scrollHeight - this.modalEl.clientHeight,
        staysOpen: false,
        // Over the workspace while open, so that nothing under it can ask for
        // its ink again: the focus is all there is to bring back.
        reveal: () => undefined,
        close: () => {
          super.close();
        },
      },
      options,
    );
  }

  override open(): void {
    super.open();
    // Obsidian chooses its initial focus after onOpen. Take the drawing's
    // focus immediately, before a shortcut can type in the name field.
    this.#editor.focus();
  }

  override onOpen(): void {
    this.#editor.load();
  }

  override onClose(): void {
    this.#editor.unload();
  }

  /**
   * Obsidian closes a modal through this method, from its close button and a
   * click outside it: the editor asks first about unsaved work, and closes
   * the modal once it is done ({@link InkEditor.close}).
   */
  override close(): void {
    this.#editor.close();
  }

  /**
   * Esc, which the editor answers ({@link InkEditor.escape}): it drops a
   * shape being placed, or else closes, as the close button does.
   *
   * Obsidian's Modal handles Esc in this method, which it calls from its
   * scope's Escape key and does not declare in its API; the close button and
   * a click outside call `close()` without it. Its own, which this takes the
   * place of, does nothing for an event already handled, and else prevents
   * the default and closes, as the editor does. Obsidian 1.13.4 to 1.15.1
   * call it so, as do its own modals that treat Esc apart, such as the theme
   * browser's. Should a later version stop, Esc closes as the close button
   * does, which asks and drops nothing, and path.e2e.ts fails on it.
   */
  onEscapeKey(event: KeyboardEvent): void {
    this.#editor.escape(event);
  }

  /**
   * Whether this modal is on top: not under a question, a choice, or another
   * editor.
   */
  #onTop(): boolean {
    const modals = this.modalEl.doc.querySelectorAll(".modal-container");
    return modals.item(modals.length - 1) === this.containerEl;
  }

  /**
   * Whether a paste is the editor's: one in the modal, or to the body, while
   * the modal is on top. Chromium sends a paste to the focused element, or to
   * the body when that cannot be edited, as older versions do for the drawing
   * area; a paste to the body is the top editor's.
   */
  #takesPaste(event: ClipboardEvent): boolean {
    return (
      this.#onTop() &&
      (event.composedPath().includes(this.modalEl) ||
        event.target === this.modalEl.doc.body)
    );
  }
}
