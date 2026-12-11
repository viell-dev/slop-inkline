// Details: the form on a symbol's card in the library, which changes the
// symbol's name, readings, and translations. view.ts opens it, one at a time,
// and keeps the list around it; details-save.ts runs its saves, and says how
// they went.

import { Notice, Scope, type TFile } from "obsidian";
import { markNotice } from "../notices.ts";
import { watchSave, type SaveWait } from "../notes/file-writes.ts";
import { symbolStem } from "../notes/names.ts";
import { checkRename, renameChecked, type Renaming } from "../notes/renames.ts";
import type { SymbolTexts } from "../notes/suggest.ts";
import type { SymbolFiles } from "../notes/symbol-files.ts";
import {
  noText,
  type TextChanges,
  TextFields,
  type TypedText,
} from "../notes/text-fields.ts";
import {
  DetailsSave,
  followName,
  leftNotice,
  reasonOf,
  reportSave,
  rowLines,
  waitLine,
  type Names,
  type Outcome,
  type Steps,
  type Work,
} from "./details-save.ts";
import { nameFor } from "./element-names.ts";

/**
 * Whether a modal is open where `element` is, or where Obsidian opens one now.
 * Obsidian's question about links has nothing public to tell it by, but under
 * any modal a person cannot reach `element`, so nothing there is stuck on them.
 */
function modalOpen(element: HTMLElement): boolean {
  return [element.doc, activeDocument].some(
    (doc) => doc.querySelector(".modal-container") !== null,
  );
}

/** The card being edited in Details. */
export interface EditPanel {
  readonly file: TFile;
  /** The row, whose buttons head the form. */
  readonly row: HTMLElement;
  /** Closes the row as Cancel does. */
  readonly leave: () => void;
  /** Reads the file again, after the vault says it changed or went. */
  readonly reread: () => void;
  /** Follows a new name the file was given, after the vault says so. */
  readonly renamed: () => void;
  /** Lets go of what the row took while it was edited. */
  readonly release: () => void;
}

/** What Details' form needs of the library that its card is in. */
interface DetailsHost {
  readonly files: SymbolFiles;
  readonly texts: SymbolTexts;
  /** Names the card's symbol `name`, above the form. */
  readonly title: (name: string) => void;
  /** Whether the row is still being edited, in a library still open. */
  readonly isOpen: () => boolean;
  /** Closes the row, and shows the library as it now is. */
  readonly close: () => void;
}

/** What a save was asked for, as the fields were when it began. */
interface SaveRequest {
  /** The name the field was given, which the save calls the symbol by. */
  readonly was: string;
  /** The name typed. */
  readonly typed: string;
  /** The rename to that name, as it was checked, if it was typed. */
  readonly renaming: Renaming<TFile> | undefined;
  /** The readings and translations to write, by the fields that changed. */
  readonly changes: TextChanges;
  /** What was typed in those fields. */
  readonly sent: TypedText;
  /** Whether there are any to write. */
  readonly writing: boolean;
}

/**
 * Details: a symbol's name, readings, and translations, on its card under
 * its first line, without opening the editor. This shows the fields, checks
 * what Save can refuse before anything is written, and gives the library's
 * own write and rename to {@link DetailsSave}, which runs them in turn;
 * details-save.ts says what the row and notices say of how it went. The
 * rename is of the file as {@link checkRename} checked it, from where it was
 * then, so that one renamed elsewhere while the readings are written is
 * refused rather than renamed again. This works on a file the editor will
 * not open, as it does not read the record, and the name can change on one
 * whose text cannot be read. The fields follow the file if it changes
 * meanwhile, as by sync, and the name a rename elsewhere, except where
 * something was typed, which stays, with a note of what saving would replace
 * in the fields. The row's buttons follow a rename elsewhere too.
 */
export class DetailsForm implements EditPanel {
  readonly file: TFile;
  readonly row: HTMLElement;
  /** The field for the name, which has the focus as the form opens. */
  readonly nameField: HTMLInputElement;
  readonly #host: DetailsHost;
  /** The row's own Details, which closes the row as Cancel does. */
  readonly #detailsButton: HTMLButtonElement;
  readonly #form: HTMLFormElement;
  /** The form's name, for a screen reader. */
  readonly #heading: HTMLElement;
  /** The fields for the readings and translations. */
  readonly #fields: TextFields;
  /** Where the row says what went wrong. */
  readonly #error: HTMLElement;
  /** Where the row says that a save waits. */
  readonly #wait: HTMLElement;
  readonly #saveButton: HTMLButtonElement;
  readonly #cancelButton: HTMLButtonElement;
  readonly #keys: Scope;
  /** The file's name as the field was last given it, to tell what was typed. */
  #givenName: string;
  #saving = false;
  /** Whether the fields hold what the file says, and so can be typed in. */
  #readable = false;
  /** The save under way, which can be left once a step of it waits. */
  #running: { save: DetailsSave; request: SaveRequest } | undefined;
  /** Why the last read of the file failed, until one does not. */
  #readFailure: string | undefined;
  /** What the last save, or a name refused before it, said. */
  #saveLines: readonly string[] = [];
  /** The lines the row shows now. */
  #shownLines: readonly string[] = [];
  /** Counts reads, so that only the latest is taken. */
  #reads = 0;
  /**
   * Whether the vault reported a change to the file while a save ran, which
   * the row does not read the file for until the save ends.
   */
  #changedWhileSaving = false;

  /**
   * Puts the form in `row`, whose own Details is `detailsButton`, for `file`.
   * It takes no keys and reads nothing until it is started.
   */
  constructor(
    row: HTMLElement,
    detailsButton: HTMLButtonElement,
    file: TFile,
    host: DetailsHost,
  ) {
    this.row = row;
    this.#detailsButton = detailsButton;
    this.file = file;
    this.#host = host;
    this.#keys = new Scope(host.files.app.scope);
    // The file's name now, which a rename elsewhere can have changed since the
    // row was drawn.
    const name = symbolStem(file.name) ?? file.basename;
    this.#givenName = name;
    host.title(name);
    // The row's buttons stay, and head the form, which takes the place of what
    // shows under them. Its picture and name there say which symbol it is for.
    for (const under of row.querySelectorAll(
      ":scope > .inkline-library-values, :scope > .inkline-library-notes",
    )) {
      under.remove();
    }
    row
      .querySelector('[data-inkline-role="uses"]')
      ?.setAttribute("aria-expanded", "false");
    detailsButton.setAttribute("aria-expanded", "true");
    const form = row.createEl("form", { cls: "inkline-library-edit-form" });
    this.#form = form;
    this.#heading = nameFor(form, form, `Details of ${name}`);
    const label = form.createEl("label", { cls: "inkline-text-field" });
    label.createSpan({ text: "Name" });
    this.nameField = label.createEl("input", {
      type: "text",
      value: name,
      attr: { spellcheck: "false", autocomplete: "off" },
    });
    this.#fields = new TextFields(
      form,
      noText,
      () => {
        if (!this.#saving) this.#say([]);
      },
      { fit: true },
    );
    this.#fields.enabled = false;
    this.#error = form.createDiv({
      cls: "inkline-library-edit-error",
      attr: { role: "alert" },
    });
    this.#wait = form.createDiv({
      cls: "inkline-save-wait",
      attr: { role: "alert" },
    });
    const buttons = form.createDiv({ cls: "inkline-library-edit-buttons" });
    this.#saveButton = buttons.createEl("button", {
      text: "Save",
      attr: { type: "submit" },
    });
    this.#cancelButton = buttons.createEl("button", {
      text: "Cancel",
      attr: { type: "button" },
    });
    this.#saveButton.disabled = true;
  }

  /**
   * Takes the keys and the buttons' clicks, reads the file for the fields, and
   * puts the focus in the name.
   */
  start(): void {
    const form = this.#form;
    // Obsidian takes Mod+Enter before the fields see it.
    this.#keys.register(["Mod"], "Enter", () => {
      if (!form.contains(form.doc.activeElement)) return true;
      form.requestSubmit();
      return false;
    });
    this.#host.files.app.keymap.pushScope(this.#keys);
    this.#cancelButton.addEventListener("click", () => {
      this.leave();
    });
    // In the fields, and on the row's Details just above them, which closes
    // the row too.
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      this.leave();
    };
    form.addEventListener("keydown", escape);
    this.#detailsButton.addEventListener("keydown", escape);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      this.#submit();
    });
    this.reread();
    // The library moves its list, if the field is out of its view.
    this.nameField.focus({ preventScroll: true });
    this.nameField.select();
  }

  release(): void {
    this.#host.files.app.keymap.popScope(this.#keys);
    this.#detailsButton.setAttribute("aria-expanded", "false");
  }

  /**
   * Closes the row, once a save under way may be left: that stops what it
   * can, and the save goes no further. A notice says what was done.
   */
  leave(): void {
    const running = this.#running;
    if (running !== undefined) {
      const left = running.save.leave();
      if (left === undefined) return;
      const notice = leftNotice(left, this.#names(running.request));
      if (notice !== undefined) markNotice(new Notice(notice));
    }
    this.#host.close();
  }

  /**
   * Reads the file again, for the fields to take what it says, or to say why
   * they cannot. `failed` hears if this read, still the latest, could not.
   */
  reread(failed?: () => void): void {
    if (this.#saving) {
      this.#changedWhileSaving = true;
      return;
    }
    const read = ++this.#reads;
    /** Whether the row has closed, or a later read or a save has begun. */
    const outdated = (): boolean =>
      !this.#host.isOpen() || read !== this.#reads || this.#saving;
    void this.#host.files.writes.readText(this.file).then(
      (now) => {
        if (outdated()) return;
        this.#fields.take(now);
        this.#readable = true;
        this.#fields.enabled = true;
        this.#saveButton.disabled = false;
        // That settles what reading the file found, and nothing a save said.
        this.#readFailure = undefined;
        this.#showLines();
      },
      (failure: unknown) => {
        if (outdated()) return;
        // What was typed stays, to copy, and the name can still change,
        // unless the file has gone.
        this.#readable = false;
        this.#fields.enabled = false;
        this.#saveButton.disabled =
          this.#host.files.app.vault.getFileByPath(this.file.path) !==
          this.file;
        this.#readFailure = reasonOf(failure, "The ink could not be read.");
        this.#showLines();
        failed?.();
      },
    );
  }

  renamed(): void {
    if (this.#saving) return;
    const now = symbolStem(this.file.name) ?? this.file.basename;
    const input = this.nameField;
    const field = followName(
      { typed: input.value, given: this.#givenName },
      now,
    );
    if (field.typed !== input.value) input.value = field.typed;
    this.#givenName = field.given;
    this.#heading.setText(`Details of ${now}`);
    // The row's buttons above, which name it too.
    this.#host.title(now);
    this.row.setAttribute("data-inkline-path", this.file.path);
  }

  /**
   * Shows the row's lines, as {@link rowLines} has them. The lines are an
   * alert, which a screen reader reads each time they are drawn, so a read of
   * the file draws them only if they change; what the person asked for, a
   * save or a name refused, draws them `always`.
   */
  #showLines(always = false): void {
    const lines = rowLines(this.#readFailure, this.#saveLines);
    const same =
      lines.length === this.#shownLines.length &&
      lines.every((line, at) => line === this.#shownLines[at]);
    if (same && !always) return;
    this.#shownLines = lines;
    this.#error.empty();
    for (const line of lines) this.#error.createDiv({ text: line });
  }

  /**
   * Says `lines` of a save, or of a name refused before one, again if they
   * are what the row said already, as the person asked; no lines clears them.
   */
  #say(lines: readonly string[]): void {
    this.#saveLines = lines;
    this.#showLines(lines.length > 0);
  }

  /**
   * Lets Cancel, and the row's own Details, which closes the row as Cancel
   * does, be used, or not while a save cannot yet be left.
   */
  #setCancellable(can: boolean): void {
    this.#cancelButton.disabled = !can;
    this.#detailsButton.disabled = !can;
  }

  /**
   * Saves what was typed, unless something stops it: a name refused is said
   * before anything is written, and with nothing changed, the row closes.
   */
  #submit(): void {
    // A form closed during a press stays until the list is drawn again, and
    // saves nothing meanwhile.
    if (!this.#host.isOpen()) return;
    if (
      this.#saving ||
      this.#saveButton.disabled ||
      this.#fields.problem() !== undefined
    ) {
      return;
    }
    const typed = this.nameField.value;
    const was = this.#givenName;
    const changes = this.#fields.changes();
    const sent = this.#fields.typed();
    let renaming: Renaming<TFile> | undefined;
    try {
      // Before anything is written, so that a refused name leaves the file
      // as it was. Only a name typed renames.
      renaming =
        typed === was
          ? undefined
          : checkRename(this.#host.files, this.file, typed);
    } catch (failure) {
      this.#say([reasonOf(failure, "The ink could not be renamed.")]);
      this.nameField.focus();
      return;
    }
    const writing = Object.keys(changes).length > 0;
    if (!writing && renaming === undefined) {
      this.#host.close();
      return;
    }
    this.#save({ was, typed, renaming, changes, sent, writing });
  }

  /** Runs the save asked for, with the row closed to typing until it ends. */
  #save(request: SaveRequest): void {
    // Disabled, Save would drop the focus, and with it Esc and any copying
    // from the fields, should this save have to wait. The fields hold what
    // the first step writes.
    if (this.#form.doc.activeElement === this.#saveButton) {
      if (request.writing) this.#fields.focus();
      else this.nameField.focus();
    }
    this.#saving = true;
    // A read begun before could come back after the save, with what the
    // file said before the change the save may find. Once the save ends,
    // the fields take what its write found, or read the file again.
    this.#reads++;
    this.#changedWhileSaving = false;
    this.#saveButton.disabled = true;
    this.#setCancellable(false);
    this.nameField.readOnly = true;
    this.#fields.enabled = false;
    this.#say([]);
    const save = new DetailsSave(this.#steps(request), (step) => {
      if (!this.#host.isOpen()) return;
      this.#wait.setText(
        step === undefined ? "" : waitLine(step, save.written),
      );
      this.#setCancellable(step !== undefined);
    });
    this.#running = { save, request };
    void save.run().then((outcome) => {
      this.#saved(outcome, request);
    });
  }

  /** The steps of the save asked for. */
  #steps(request: SaveRequest): Steps {
    const { files, texts } = this.#host;
    const { renaming } = request;
    return {
      ...(request.writing
        ? {
            write: (told: SaveWait): Work => {
              const work = files.writes.writeText(
                this.file,
                request.changes,
                this.#fields.given,
              );
              return {
                done: watchSave(
                  work.done.then(() => texts.refresh(this.file)),
                  told,
                  files.stalledAfter(),
                ),
                stop: work.stop,
              };
            },
          }
        : {}),
      ...(renaming === undefined
        ? {}
        : {
            rename: (told: SaveWait): Work =>
              renameChecked(files, renaming, {
                told,
                asked: () => modalOpen(this.#form),
              }),
          }),
    };
  }

  /** The names that the save asked for is told of by. */
  #names({ was, typed }: SaveRequest): Names {
    return {
      was,
      typed,
      now: symbolStem(this.file.name) ?? this.file.basename,
    };
  }

  /**
   * Says how a save ended, and closes the row, or opens it to typing again for
   * another try.
   */
  #saved(outcome: Outcome, request: SaveRequest): void {
    this.#running = undefined;
    const report = reportSave(
      outcome,
      this.#names(request),
      this.#host.isOpen(),
    );
    if (report.notice !== undefined) markNotice(new Notice(report.notice));
    if (report.closes) {
      this.#host.close();
      return;
    }
    if (!this.#host.isOpen()) return;
    this.#saving = false;
    this.#saveButton.disabled = false;
    this.#setCancellable(true);
    this.nameField.readOnly = false;
    // A write refused for a change on disk read the file whole, and newer
    // than any read the save set aside, which settles that it can be read.
    if (report.moved !== undefined) {
      this.#readable = true;
      this.#readFailure = undefined;
    }
    this.#fields.enabled = this.#readable;
    if (outcome.written) this.#fields.saved(request.changes, request.sent);
    if (report.moved !== undefined) this.#fields.take(report.moved);
    this.#say(report.lines);
    // What the vault reported during the save, a rename elsewhere or a
    // file gone, is taken in now. A write refused for a change on disk
    // read the file itself, and the fields have taken what it found, so
    // the file is read again only if the vault reported a change while
    // the save ran, which can have come after the write's read: the file
    // cut short or deleted again, or other text.
    this.renamed();
    if (report.focus === "fields" && this.#readable) this.#fields.focus();
    else this.nameField.focus();
    if (report.moved === undefined || this.#changedWhileSaving) {
      // A read that closes the fields takes the focus out of them, to the
      // name, which can still change; the fields are read-only now.
      this.reread(() => {
        const active = this.#form.doc.activeElement;
        const inFields =
          active?.instanceOf(HTMLTextAreaElement) === true &&
          this.#form.contains(active);
        if (inFields) this.nameField.focus();
      });
    }
  }
}
