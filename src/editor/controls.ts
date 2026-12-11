// The editor's controls: Help in its header; the general controls above the
// drawing; the tool column beside it; the settings row of the tool chosen,
// with the brush size's field, list, and slider, and Trace's file chooser; the
// row of the picture's arrows, while Move picture is on; the row that makes
// ink of the picture; and the keys, made from the table of controls in
// control-table.ts, so that a button and its keys run the same command; and
// Help, the quick start. The controls call only the editor's commands, which
// editor.ts implements, and show what the editor says the buttons show.

import {
  addIcon,
  ButtonComponent,
  Menu,
  Modal,
  Platform,
  removeIcon,
  setIcon,
  SliderComponent,
  TextComponent,
  type App,
  type Scope,
} from "obsidian";
import { thresholdRange } from "../ink/pixels.ts";
import { MenuChoice } from "../notes/menus.ts";
import { brushWidths, nearestBrushWidth, typedBrushWidth } from "./brushes.ts";
import {
  buttonFace,
  contextualKeys,
  controls,
  guidesIcon,
  keyText,
  scopeChords,
  quickStart,
  toolName,
  type ButtonFace,
  type ButtonLabels,
  type ButtonStates,
  type Control,
  type ArrowKey,
  type ControlGroup,
  type EditorCommands,
  type RowsShown,
  type ScopeChord,
} from "./control-table.ts";
import { keepsArrows, typing } from "./focus.ts";
import type { StatusLine } from "./status.ts";

/**
 * Registers the icon that Guides shows, a dotted line, which Obsidian's own
 * set lacks, drawn as Lucide draws its icons; the plugin registers it as it
 * loads, and removes it as it unloads with {@link removeEditorIcons}.
 * `addIcon` puts the content in an SVG of its own whose box is 100 units
 * wide, so the dots are Lucide's 24-unit ones, `r="1"` with a stroke of 2,
 * scaled by 100/24.
 */
export function addEditorIcons(): void {
  const dots = [12.5, 37.5, 62.5, 87.5]
    .map((x) => `<circle cx="${String(x)}" cy="50" r="4.167"/>`)
    .join("");
  addIcon(
    guidesIcon,
    `<g fill="none" stroke="currentColor" stroke-width="8.333" stroke-linecap="round" stroke-linejoin="round">${dots}</g>`,
  );
}

/** Removes the icon that {@link addEditorIcons} registered. */
export function removeEditorIcons(): void {
  removeIcon(guidesIcon);
}

/**
 * Gives `button` the icon that `face` shows, if it shows one, and the class
 * its styles go by; a text that `face` shows goes after it.
 */
export function addButtonIcon(button: HTMLElement, face: ButtonFace): void {
  if (face.icon === undefined) return;
  button.addClass(face.text ? "inkline-with-icon" : "inkline-icon-only");
  const icon = button.createSpan({
    cls: "inkline-button-icon",
    attr: { "aria-hidden": "true" },
  });
  setIcon(icon, face.icon);
}

/** What the editor's controls are given. */
export interface ControlOptions {
  /** What the buttons and keys do. */
  readonly commands: EditorCommands;
  /** The status line, which each action the person takes goes through. */
  readonly line: StatusLine;
  /** Whether the buttons show icons, text, or both. */
  readonly labels: ButtonLabels;
  /** What the editor offers that only some editors do, as a new symbol's. */
  readonly offers: { readonly copyFrom: boolean; readonly next: boolean };
  /** Makes each id that the controls give an element its own, in the page. */
  readonly idFor: (name: string) => string;
}

/** Where the editor's controls go. */
export interface ControlPlaces {
  /** The editor's header, after the symbol's name and its readings' button. */
  readonly header: HTMLElement;
  /** Above the drawing, where the general controls and the rows go. */
  readonly above: HTMLElement;
  /** Beside the drawing, where the tool column goes. */
  readonly column: HTMLElement;
}

/**
 * Whether keys are named as on a Mac's keyboard, Cmd for Mod, rather than
 * Ctrl, as on Windows and Linux.
 */
const mac = Platform.isMacOS;

/** The arrow keys, each of which one of the picture's arrows has too. */
const arrowKeys: readonly ArrowKey[] = [
  contextualKeys.moveUp,
  contextualKeys.moveDown,
  contextualKeys.moveLeft,
  contextualKeys.moveRight,
];

/** `chord`'s name in the scope's handlers, one for each chord. */
function chordName({ modifiers, key }: ScopeChord): string {
  return [...modifiers, key].join("+");
}

/**
 * The name of the chord that `event` typed, as {@link chordName} names a
 * sign's: the modifiers held, in the order `scopeChords` gives them, and the
 * key typed. Meta, which no sign's chord holds, is named so that none
 * matches.
 */
function typedName(event: KeyboardEvent): string {
  const held = [
    event.ctrlKey ? "Ctrl" : "",
    event.altKey ? "Alt" : "",
    event.metaKey ? "Meta" : "",
    event.shiftKey ? "Shift" : "",
  ].filter((name) => name !== "");
  return [...held, event.key].join("+");
}

/** `record`'s own entry for `id`, and not one it inherits, if it has one. */
function own(
  record: Readonly<Record<string, boolean>>,
  id: string,
): boolean | undefined {
  return Object.hasOwn(record, id) ? record[id] : undefined;
}

/**
 * The order of the general controls' groups: with icons only, the view's
 * between the history's and saving's, which it shares a line with; with
 * text, the view's last, on a line of its own, below the history and Save,
 * so that Tab reaches them in the order they show.
 */
function generalGroups(labels: ButtonLabels): readonly ControlGroup[] {
  return labels === "icons"
    ? ["history", "view", "save"]
    : ["history", "save", "view"];
}

/**
 * The editor's buttons, in the places that {@link controls} puts them, with
 * the brush size's field, list, and slider, the picture's file chooser, Make ink's
 * threshold, and its keys. It holds its elements and nothing else: the
 * editor says what they show, with {@link show}. They go with the editor's
 * frame, and the keys with its scope, so there is nothing to dispose of.
 */
export class EditorControls {
  /** The settings row of the tool chosen, whose height changes with it. */
  readonly settingsRow: HTMLElement;
  readonly #options: ControlOptions;
  readonly #buttons = new Map<string, ButtonComponent>();
  readonly #toolName: HTMLElement;
  readonly #size: HTMLElement;
  readonly #sizeField: TextComponent;
  readonly #sizeList: ButtonComponent;
  readonly #sizeSlider: SliderComponent;
  /** The brush width that the size shows, or last showed, in drawing pixels. */
  #width: number | undefined;
  /**
   * Whether the size field holds text typed since the width was last chosen,
   * which it keeps until Enter or leaving the field chooses the width it
   * comes to, or Esc puts the width back.
   */
  #sizeTyped = false;
  /** Whether the list of widths is open, which then takes the keys. */
  #sizesOpen = false;
  readonly #chooser: HTMLInputElement;
  /** The row of the picture's arrows, while Move picture is on. */
  readonly #arrowsRow: HTMLElement;
  readonly #convertBar: HTMLElement;
  readonly #threshold: HTMLInputElement;
  readonly #thresholdValue: HTMLElement;
  /**
   * Whether {@link show} is setting the size's list and slider, whose change
   * is then the editor's own, not the person's.
   */
  #showing = false;

  /** Adds the controls to `places`, in the order they show. */
  constructor(places: ControlPlaces, options: ControlOptions) {
    this.#options = options;
    const { commands: editor, line, labels, idFor } = options;
    for (const control of this.#offered("header")) {
      this.#addButton(places.header, control);
    }
    // The general controls, in groups that wrap by themselves, and as
    // whole groups, in a narrow window.
    const general = places.above.createDiv({
      cls: "inkline-controls",
      attr: { "data-inkline-labels": labels },
    });
    for (const group of generalGroups(labels)) {
      const groupEl = general.createDiv({
        cls: "inkline-group",
        attr: { "data-inkline-group": group },
      });
      for (const control of this.#offered("general")) {
        if (control.group === group) this.#addButton(groupEl, control);
      }
    }
    // The settings row, named for the tool chosen, which shows its own.
    const settings = places.above.createDiv({
      cls: "inkline-tool-settings",
      attr: { role: "group", "aria-labelledby": idFor("tool-name") },
    });
    this.#toolName = settings.createEl("strong", {
      cls: "inkline-tool-name",
      attr: { id: idFor("tool-name") },
    });
    // The brush size, as a width in drawing pixels: typed in its field,
    // chosen from the list of the scale's widths beside it, or on a slider
    // along the scale, which all set it, as the keys that step along it do.
    const size = settings.createDiv({ cls: "inkline-size" });
    const sizeName = `Brush size in drawing pixels (${String(brushWidths[0])}–${String(brushWidths.at(-1))})`;
    size.createEl("label", {
      text: "Size",
      attr: { for: idFor("size") },
    });
    const sizeBox = size.createDiv({ cls: "inkline-size-box" });
    const sizeField = new TextComponent(sizeBox);
    const field = sizeField.inputEl;
    field.id = idFor("size");
    field.inputMode = "decimal";
    field.autocomplete = "off";
    field.spellcheck = false;
    field.addClass("inkline-size-field");
    field.setAttribute("aria-label", sizeName);
    field.addEventListener("input", () => {
      this.#sizeTyped = true;
    });
    field.addEventListener("keydown", (event) => {
      if (event.isComposing || this.#sizesOpen) return;
      if (event.key === "Enter") {
        event.preventDefault();
        this.#chooseTyped();
      } else if (
        event.key === "ArrowDown" &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
      ) {
        // As in a list of choices that can be typed in.
        event.preventDefault();
        this.#openSizes();
      }
    });
    // Leaving the field chooses what it holds; not as it goes with the
    // editor, which is closing.
    field.addEventListener("blur", () => {
      if (field.isConnected) this.#chooseTyped();
    });
    const sizeList = new ButtonComponent(sizeBox)
      .setIcon("chevron-down")
      .setTooltip("Brush sizes")
      .onClick(() => {
        this.#openSizes();
      });
    sizeList.buttonEl.addClass("clickable-icon", "inkline-size-list");
    sizeList.buttonEl.setAttribute("aria-haspopup", "menu");
    sizeList.buttonEl.setAttribute("aria-expanded", "false");
    // Obsidian shows a slider's value beside it, which the field already
    // shows; styles.css hides it there. The slider goes along the scale a
    // width at a time, however far apart they are.
    const sizeSlider = new SliderComponent(size)
      .setLimits(0, brushWidths.length - 1, 1)
      .setInstant(true)
      .setDisplayFormat((value) => String(brushWidths[value] ?? ""))
      .onChange((value) => {
        const width = brushWidths[value];
        if (this.#showing || width === undefined) return;
        this.#sizeTyped = false;
        line.act(() => {
          editor.setSize(width);
        });
      });
    sizeSlider.sliderEl.setAttribute("aria-label", sizeName);
    // Trace's file chooser: the system's file dialog, which reaches files in
    // the vault and out of it; the picture chosen is traced as a pasted one
    // is.
    const chooser = settings.createEl("input", {
      type: "file",
      attr: { accept: "image/*", tabindex: "-1", "aria-hidden": "true" },
    });
    chooser.hide();
    chooser.addEventListener("change", () => {
      const [file] = chooser.files ?? [];
      // So that choosing the same file again is a change too.
      chooser.value = "";
      if (file !== undefined) editor.trace(file);
      editor.refocus();
    });
    chooser.addEventListener("cancel", () => {
      editor.refocus();
    });
    // Each tool's own buttons, with those of a group kept together.
    let group:
      { readonly name: ControlGroup; readonly el: HTMLElement } | undefined;
    for (const control of this.#offered("settings")) {
      if (control.group === undefined) {
        group = undefined;
        this.#addButton(settings, control);
        continue;
      }
      if (group?.name !== control.group) {
        group = {
          name: control.group,
          el: settings.createDiv({
            cls: "inkline-group",
            attr: { "data-inkline-group": control.group },
          }),
        };
      }
      this.#addButton(group.el, control);
    }
    // The picture's arrows, in a row of their own below Trace's, while Move
    // picture is on, so that Trace's row keeps its width (#552).
    const arrowsRow = places.above.createDiv({
      cls: "inkline-picture-arrows",
      attr: { role: "group", "aria-labelledby": idFor("arrows-name") },
    });
    arrowsRow.hide();
    arrowsRow.createEl("strong", {
      cls: "inkline-tool-name",
      text: `${controls.find(({ id }) => id === "move-picture")?.text ?? ""}:`,
      attr: { id: idFor("arrows-name") },
    });
    for (const control of this.#offered("arrows")) {
      this.#addButton(arrowsRow, control);
    }
    // What turns the picture into ink, while Make ink is open.
    const convertBar = places.above.createDiv({
      cls: "inkline-convert",
      attr: { role: "group", "aria-labelledby": idFor("convert-name") },
    });
    convertBar.hide();
    convertBar.createEl("strong", {
      cls: "inkline-tool-name",
      text: "Make ink:",
      attr: { id: idFor("convert-name") },
    });
    const thresholdLabel = convertBar.createEl("label", { text: "Threshold" });
    const threshold = thresholdLabel.createEl("input", {
      type: "range",
      attr: {
        min: String(thresholdRange.min),
        max: String(thresholdRange.max),
        step: "1",
      },
    });
    const thresholdValue = thresholdLabel.createSpan({
      cls: "inkline-threshold-value",
      attr: { "aria-hidden": "true" },
    });
    threshold.addEventListener("input", () => {
      line.act(() => {
        editor.setThreshold(Number(threshold.value));
      });
    });
    for (const control of this.#offered("convert")) {
      this.#addButton(convertBar, control);
    }
    // The tool column, of which one is chosen.
    for (const control of this.#offered("tools")) {
      this.#addButton(places.column, control);
    }
    this.settingsRow = settings;
    this.#size = size;
    this.#sizeField = sizeField;
    this.#sizeList = sizeList;
    this.#sizeSlider = sizeSlider;
    this.#chooser = chooser;
    this.#arrowsRow = arrowsRow;
    this.#convertBar = convertBar;
    this.#threshold = threshold;
    this.#thresholdValue = thresholdValue;
  }

  /**
   * Chooses the width that the size field's typed text comes to, the nearest
   * on the scale, as {@link typedBrushWidth} says; text that is not a width,
   * or comes to the width there is, puts that width back in the field.
   */
  #chooseTyped(): void {
    if (!this.#sizeTyped) return;
    const width = typedBrushWidth(this.#sizeField.getValue());
    if (width === undefined || width === this.#width) {
      this.#showWidth();
      return;
    }
    this.#sizeTyped = false;
    const { commands: editor, line } = this.#options;
    line.act(() => {
      editor.setSize(width);
    });
  }

  /**
   * Puts the width back in the size field, over text typed there, for Esc
   * while it has the focus. Returns whether there was text to put back, which
   * Esc then does instead of what it does elsewhere. Obsidian's scope takes
   * Esc before the field's own listeners, so the editor asks here.
   */
  cancelTyping(): boolean {
    if (
      !this.#sizeTyped ||
      activeDocument.activeElement !== this.#sizeField.inputEl
    ) {
      return false;
    }
    this.#showWidth();
    return true;
  }

  /** Shows the width in the size field, over any text typed there. */
  #showWidth(): void {
    this.#sizeTyped = false;
    this.#sizeField.setValue(
      this.#width === undefined ? "" : String(this.#width),
    );
  }

  /**
   * Opens the list of the scale's widths below the size field, the width
   * there is checked, to choose one with the pointer or the keyboard. The
   * focus goes back where it was once the list closes.
   */
  #openSizes(): void {
    const { commands: editor, line } = this.#options;
    const button = this.#sizeList.buttonEl;
    const returnTo = activeDocument.activeElement;
    const menu = new Menu();
    const choice = menu.addChild(new MenuChoice(menu));
    for (const width of brushWidths) {
      menu.addItem((item) =>
        item
          .setTitle(String(width))
          .setChecked(width === this.#width)
          .onClick(() => {
            choice.chosen = true;
            this.#sizeTyped = false;
            line.act(() => {
              editor.setSize(width);
            });
          }),
      );
    }
    menu.onHide(() => {
      this.#sizesOpen = false;
      button.setAttribute("aria-expanded", "false");
      if (returnTo?.instanceOf(HTMLElement) === true && returnTo.isConnected) {
        returnTo.focus();
      }
    });
    const box = this.#sizeField.inputEl.parentElement ?? button;
    const { left, bottom, width } = box.getBoundingClientRect();
    this.#sizesOpen = true;
    button.setAttribute("aria-expanded", "true");
    menu.showAtPosition({ x: left, y: bottom, width, overlap: true }, box.doc);
  }

  /** The controls of `row` that the editor offers, in their order. */
  #offered(row: Control["row"]): Control[] {
    return controls.filter(
      (control) => control.row === row && this.#offers(control),
    );
  }

  /** Whether the editor offers `control`, as a new symbol's offers Next. */
  #offers(control: Control): boolean {
    return control.needs === undefined || this.#options.offers[control.needs];
  }

  /**
   * Adds `control`'s button, showing its icon, its text, or both, as the
   * settings choose. Obsidian shows a button's `aria-label` as its tooltip,
   * so that one attribute is its name and its tooltip under every choice:
   * its label, which holds the text, then any description, then its first
   * key, named as this system's keyboard names it.
   */
  #addButton(parent: HTMLElement, control: Control): void {
    const { id, text, label = text, description } = control;
    const name = description === undefined ? label : `${label}: ${description}`;
    const [shortcut] = control.keys;
    const button = new ButtonComponent(parent)
      .setTooltip(
        shortcut === undefined ? name : `${name} (${keyText(shortcut, mac)})`,
      )
      .onClick(() => {
        this.#options.line.act(() => {
          control.run(this.#options.commands);
        });
      });
    const face = buttonFace(id, this.#options.labels);
    addButtonIcon(button.buttonEl, face);
    if (face.text) button.buttonEl.createSpan({ text });
    button.buttonEl.dataset.inklineButton = id;
    if (control.cta === true) button.setCta();
    this.#buttons.set(id, button);
  }

  /**
   * Registers the editor's keys in `scope`: those that depend on where the
   * focus is or on Move picture, then each control's. Those that would also
   * edit text, the single keys, undo and redo, and Clear, yield to a text
   * field that has the focus; saving does not.
   *
   * Obsidian's scope runs only the first handler that matches a key, and it
   * matches a handler by the character the key types, whatever its case, or
   * by the name of its key code, which is a capital for a letter, as `P`. So
   * a letter is registered as a capital, and matches on a layout that types
   * another alphabet, as a Russian one, by the key in its place on an English
   * one. A key that types a sign, as + or ?, takes Shift on some layouts and
   * not others, or Alt Gr, or Option on a Mac, so it is registered with each
   * and without. Its handler takes only the key that types it: Obsidian
   * also matches the name of a key's code, which on many layouts names a
   * key that types something else, as both Å and ¨ on a Swedish one give the
   * code of ] on Linux, and ´ and Å those of [ and ] on Windows (#673).
   */
  registerKeys(scope: Scope): void {
    const { commands: editor, line } = this.#options;
    // Enter on the drawing area ends a polygon or path being placed where it
    // is, and makes a path that has ended ink, as Finish path does; elsewhere
    // it is left to what has the focus, such as a button. A held Enter that
    // repeats does neither, so that one press cannot both end a path and make
    // it ink.
    scope.register(
      [],
      contextualKeys.finish,
      (event) => !line.actIf(() => editor.endShape(event.repeat)),
    );
    // While moving the picture, the arrow keys move it, as its arrows do;
    // otherwise they move the drawing, or the view along it, as the
    // editor says, since Obsidian's scope runs only the first handler for a
    // key. Shift changes nothing, and is taken with them, so that a Shift
    // still held after drawing a straight line moves as without.
    for (const name of arrowKeys) {
      const arrow = controls.find(
        ({ row, keys }) =>
          row === "arrows" && keys.some(({ key }) => key === name),
      );
      for (const modifiers of [[], ["Shift" as const]]) {
        scope.register(modifiers, name, () => {
          if (!editor.movingPicture() || arrow === undefined) {
            return !line.actIf(() =>
              editor.arrowKey(name, modifiers.length > 0),
            );
          }
          // A text field, or a slider, keeps its own keys.
          if (keepsArrows(activeDocument.activeElement)) return true;
          line.act(() => {
            arrow.run(editor);
          });
          return false;
        });
      }
    }
    // Then each control's keys, the controls that share one together, as
    // + and − do, for the tools each has them in. A sign goes by the sign
    // typed alone (#673): Obsidian's scope also matches a key whose key
    // code it names so, as it names Å's on a Swedish layout ], and runs only
    // the first handler that matches, even one that declines. So the signs
    // share one handler that matches every key, registered before theirs,
    // which declines a key that is no sign's by returning nothing, letting
    // the scope go on to the others.
    const signs = new Map<string, Control[]>();
    const shared = new Map<string, Control[]>();
    const run = (sharing: readonly Control[]): boolean => {
      const tool = editor.chosenTool();
      const control = sharing.find(
        ({ keysFor }) => keysFor?.includes(tool) ?? true,
      );
      if (control === undefined) return true;
      if (control.anywhere !== true && typing(activeDocument.activeElement)) {
        return true;
      }
      line.act(() => {
        control.run(editor);
      });
      return false;
    };
    scope.register(null, null, (event) => {
      const sharing = signs.get(typedName(event));
      return sharing === undefined ? undefined : run(sharing);
    });
    for (const control of controls) {
      if (control.keysApart === true || !this.#offers(control)) continue;
      for (const chord of control.keys) {
        for (const variant of scopeChords(chord, mac)) {
          const name = chordName(variant);
          const byName = variant.typed === true ? signs : shared;
          const sharing = byName.get(name);
          if (sharing !== undefined) {
            if (!sharing.includes(control)) sharing.push(control);
            continue;
          }
          const sharers = [control];
          byName.set(name, sharers);
          if (variant.typed !== true) {
            scope.register([...variant.modifiers], variant.key, () =>
              run(sharers),
            );
          }
        }
      }
    }
  }

  /**
   * Shows what `states` says: which buttons are pressed and which are off,
   * the settings row of the tool chosen and its brush size, and the row that
   * makes ink and its threshold. A button that `states` has no entry for
   * keeps what it shows. Returns whether a control that had the focus went
   * out of sight, which leaves the focus nowhere.
   */
  show(states: ButtonStates): boolean {
    const focused = activeDocument.activeElement;
    let lost = false;
    const toggle = (element: HTMLElement, shown: boolean | undefined): void => {
      if (shown === undefined || shown === element.isShown()) return;
      if (!shown && focused !== null && element.contains(focused)) lost = true;
      element.toggle(shown);
    };
    for (const [id, button] of this.#buttons) {
      const pressed = own(states.pressed, id);
      if (pressed !== undefined) {
        button.buttonEl.setAttribute("aria-pressed", String(pressed));
      }
      const disabled = own(states.disabled, id);
      if (disabled !== undefined) button.setDisabled(disabled);
      toggle(button.buttonEl, own(states.shown, id));
    }
    this.#toolName.setText(`${toolName(states.tool)}:`);
    toggle(this.#size, own(states.shown, "size"));
    const { width } = states;
    if (width !== undefined) {
      this.#width = width;
      // Text being typed stays until it is done with.
      if (!this.#sizeTyped) this.#sizeField.setValue(String(width));
      this.#showing = true;
      try {
        this.#sizeSlider.setValue(
          brushWidths.indexOf(nearestBrushWidth(width)),
        );
      } finally {
        this.#showing = false;
      }
      this.#sizeSlider.sliderEl.setAttribute("aria-valuetext", String(width));
    }
    toggle(this.#arrowsRow, states.arrowsRow);
    toggle(this.#convertBar, states.convertBar);
    if (states.threshold !== undefined) {
      this.#threshold.value = String(states.threshold);
      this.#thresholdValue.setText(String(states.threshold));
    }
    return lost;
  }

  /** Which of the rows that show only at times show now. */
  rowsShown(): RowsShown {
    return {
      arrowsRow: this.#arrowsRow.isShown(),
      convertBar: this.#convertBar.isShown(),
    };
  }

  /** Opens the system's file dialog, for a picture to trace over. */
  choosePicture(): void {
    this.#chooser.click();
  }

  /** Puts the focus on the button `id`. */
  focusButton(id: string): void {
    this.#buttons.get(id)?.buttonEl.focus();
  }

  /** Puts the focus on Make ink's threshold. */
  focusThreshold(): void {
    this.#threshold.focus();
  }
}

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
