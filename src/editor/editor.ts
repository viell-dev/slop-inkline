// The editor: a drawing session and its surface, with its controls, saving,
// drafts, and the question before unsaved work is closed, put together in a
// frame that is not its own: modal.ts shows it in a modal, and page.ts in a
// tab. controls.ts makes the buttons and keys, which run the commands this
// implements, tools.ts says what each tool in the tool column draws with,
// drawing-area.ts holds the drawing area, which the pointer draws on,
// picture.ts holds the picture to trace over and Make ink, and keeping.ts
// keeps the drawing safe: drafts, the symbol's file, and saving.

import {
  Component,
  ConfirmationModal,
  Notice,
  Platform,
  type App,
  type Modal,
  type Scope,
  type TAbstractFile,
} from "obsidian";
import type { SymbolText } from "../format/text.ts";
import {
  drawableBase,
  openInk,
  saveInk,
  type EditableInk,
} from "../ink/canvas.ts";
import type { InkDocument } from "../ink/document.ts";
import type { DrawableBase } from "../ink/render.ts";
import { noText, TextFields } from "../vault/text-fields.ts";
import { defaultBrushWidth, steppedBrushWidth } from "./brushes.ts";
import {
  buttonStates,
  controls,
  keyText,
  type ButtonLabels,
  type ArrowKey,
  type EditorCommands,
} from "./control-table.ts";
import { EditorControls } from "./controls.ts";
import { keepsArrows, typing } from "./focus.ts";
import { openHelp } from "./help.ts";
import {
  DecodedBases,
  Keeping,
  usedText,
  type KeepingHost,
  type KeepingOptions,
  type Question,
} from "./keeping.ts";
import { StatusLine } from "./status.ts";
import { DrawingSession } from "./session.ts";
import type { GuideName } from "./guides.ts";
import {
  pictureIn,
  PictureTracing,
  type TracedPicture,
  type TracingHost,
} from "./picture.ts";
import { isPicturePath, openLinkPath } from "./picture-placement.ts";
import {
  EditorSurface,
  type SurfaceHost,
  type ViewWaits,
} from "./drawing-area.ts";
import {
  drawingOf,
  isBrushTool,
  isShapeTool,
  nothingToFill,
  sameWidths,
  sharedWidths,
  startingShapes,
  withToggles,
  withWidth,
  type BrushTool,
  type BrushWidths,
  type EditorTool,
  type ShapeSettings,
} from "./tools.ts";
import { TextToggle } from "./text-toggle.ts";
import type { InkView } from "./ink-view.ts";
import { markNotice } from "../notices.ts";

export type { SymbolUses } from "./keeping.ts";

/** A symbol opened to start another from, and the name it goes by. */
export interface SymbolCopy {
  readonly name: string;
  readonly ink: EditableInk;
  /** Whether the symbol has text, which stays with it. */
  readonly hasText: boolean;
}

/** The tools chosen in an editor, which the next one starts with. */
export interface EditorTools {
  /** The tool chosen; Next keeps it, and a new editor starts with Draw. */
  readonly tool?: EditorTool;
  /**
   * Each shape's own toggles; Next keeps them, and a new editor's shapes draw,
   * unfilled.
   */
  readonly shapes?: ShapeSettings;
  /**
   * The brush width that every tool starts with, in drawing pixels, on the
   * scale that brushes.ts holds.
   */
  readonly width: number;
  /** Each tool's width when continuing with Next. */
  readonly widths?: BrushWidths;
  /**
   * The tool with a brush chosen last, whose width is the one in use, which
   * Move and Trace leave as it was; Next keeps it, and otherwise it is the
   * tool chosen, or Draw.
   */
  readonly brushTool?: BrushTool;
  /** Whether the grid shows. */
  readonly grid: boolean;
  /**
   * Whether Snap puts what the pointer places on the grid, while it shows;
   * Next keeps it, and a new editor's Snap is off.
   */
  readonly snap?: boolean;
  /** Whether strokes end flat on the grid; a new editor's round ends. */
  readonly flatEnds?: boolean;
  readonly guides: boolean;
  /** Whether the drawing is magnified; Next keeps it so. */
  readonly magnified?: boolean;
  /** Whether the text fields show; Next keeps them, and a new editor hides them. */
  readonly textShown?: boolean;
  /**
   * The picture being traced over, which the next editor takes over and
   * closes, with its x measured from the middle of the surface, so that it
   * stays where it was on the surface.
   */
  readonly picture?: TracedPicture;
}

/**
 * Keeps on `element`, as `--inkline-scrollbar-gutter`, the width of the place
 * that its styles keep for its scroll bar, which the modal's padding gives
 * back (styles.css). The place is the scroll bar's own width, which the
 * system, the theme, and Obsidian's Native scrollbars setting choose, and
 * which CSS cannot read. It is measured once, as the editor opens and before
 * anything is laid out in it, so that the drawing area is sized only once.
 */
function keepScrollbarGutter(element: HTMLElement): void {
  const style = element.win.getComputedStyle(element);
  const gutter =
    element.offsetWidth -
    element.clientWidth -
    (Number.parseFloat(style.borderLeftWidth) || 0) -
    (Number.parseFloat(style.borderRightWidth) || 0);
  element.setCssProps({
    "--inkline-scrollbar-gutter": `${String(Math.max(0, gutter))}px`,
  });
}

/** What the status line says of a file opened from its pixels, and why. */
const noStrokes =
  "Opened as a picture to draw over, as this file holds no strokes: inks saved before Inkline 0.9.2 open this way";

/** What the status line says to the brush's keys while Move is chosen. */
const noBrush =
  "Brush sizes are for Draw, Erase, and the shapes; choose one first";

export interface EditorOptions extends KeepingOptions {
  readonly base?: DrawableBase;
  /** Whether its file held no strokes, so that its pixels opened instead. */
  readonly picture?: boolean;
  /**
   * What leaving a new symbol's name empty does now, as its field's
   * placeholder says after "leave it", or undefined for "for the next number".
   * Asked as the field is made, once a draft is restored, and as a file is
   * renamed, which can each change it.
   */
  readonly unnamed?: () => string | undefined;
  /** What its file says about the symbol; a new one says nothing. */
  readonly text?: SymbolText;
  /** The document x to centre the surface on, in pixels. */
  readonly center: number;
  /**
   * Opens the editor for the next symbol, whose embed follows this one's,
   * once this one is saved and inserted, with this editor's tools; undefined
   * where no note takes one, as for a symbol file opened from its menu. A
   * frame can start a new ink of its own instead ({@link EditorFrame.next}).
   */
  readonly next?: (tools: EditorTools) => void;
  /** The tools to start with, as the editor before this one left them. */
  readonly tools?: EditorTools;
  /**
   * Which of the font's lines the guides show, asked as they are drawn, so
   * that a change in the settings applies at once; all of them when undefined.
   */
  readonly guideLines?: () => ReadonlySet<GuideName>;
  /**
   * How many grid cells span the font's x-height, asked as the grid is laid
   * out; {@link defaultGridCells} when undefined.
   */
  readonly gridCells?: () => number;
  /**
   * Whether the tools share one brush width, as the settings say when the
   * editor opens, which it keeps while it is open; shared when undefined.
   */
  readonly sharedBrushSize?: boolean;
  /** What the buttons show, as the editor opens; icons only if undefined. */
  readonly buttonLabels?: ButtonLabels;
  /**
   * Asks which symbol to start from and opens it, for a new symbol drawn as
   * a variant of another; resolves to undefined when none is chosen or it
   * cannot be opened, and as soon as `closed` aborts, as when the editor
   * closes, with the choice closed too. Undefined where the editor has its
   * own symbol.
   */
  readonly copyFrom?: (closed: AbortSignal) => Promise<SymbolCopy | undefined>;
  /** Told when the editor opens and closes, so that its owner can track it. */
  readonly lifecycle?: {
    opened(editor: InkEditor): void;
    closed(editor: InkEditor): void;
  };
}

/**
 * The frame an editor shows in, a modal or a page: where the editor's parts go,
 * where its keys hold, and what only the frame can say or do. The frame makes
 * the editor, loads it as the frame opens and unloads it as the frame closes,
 * and sends it the frame's own ways of closing ({@link InkEditor.close}) and
 * Esc ({@link InkEditor.escape}).
 *
 * Unloading the editor does not end it: only closing or retiring it does. So
 * a frame unloads it only once it has ended, as when the frame's own
 * {@link EditorFrame.close} runs after {@link InkEditor.close} and the
 * question it asks, or after {@link InkEditor.dispose} has retired it.
 * Otherwise what resumes after waiting carries on as though the editor were
 * still open: a draft's base layer still being decoded as the editor opened,
 * for one, could then ask to restore that draft with the editor gone. A
 * modal keeps to this, as its every way of closing goes through the editor.
 * A page, such as a tab, must too: as its tab closes, it closes or retires
 * the editor, whichever the page chooses, before the page's own unloading
 * unloads it.
 */
export interface EditorFrame {
  /**
   * The frame's outermost element, which holds the editor's parts and
   * scrolls when they are taller than the frame shows them.
   */
  readonly element: HTMLElement;
  /** Where the symbol's name and its readings' button go: the title's place. */
  readonly titleEl: HTMLElement;
  /** Where the rest of the editor goes, which it empties as it unloads. */
  readonly contentEl: HTMLElement;
  /**
   * Where the editor's keys go, which hold while the frame has the keys. The
   * editor adds its keys as it loads and does not take them out as it
   * unloads, as a modal's scope goes with the modal. So a scope serves one
   * load of one editor: a frame whose scope outlives that, as a page's would
   * if it loaded an editor again, gives each load a scope of its own, or else
   * the editor has to take its keys out as it unloads.
   */
  readonly scope: Scope;
  /**
   * Whether nothing is open over the editor, such as one of its questions, a
   * choice, or another editor, which would have the keys.
   */
  onTop(): boolean;
  /**
   * Whether a paste is the editor's to take as a picture, by where it went,
   * as the frame tells: the editor then checks what has the focus.
   */
  takesPaste(event: ClipboardEvent): boolean;
  /**
   * Whether the frame stays open as the editor saves, as a page does: Save
   * then saves and goes on, and Esc never closes it. A modal closes once
   * saved, and on Esc, as it asks first.
   */
  readonly staysOpen: boolean;
  /** Brings the frame forward and gives it the focus, as when asked again. */
  reveal(): void;
  /**
   * Starts a new ink in the frame in place of the ink the editor has just
   * saved, with `tools`, as a page's Next does: the frame ends the editor,
   * which has nothing unsaved left, and loads another. Undefined for a frame
   * that closes on Next, as a modal does, where the editor's own
   * {@link EditorOptions.next} says what follows.
   */
  readonly next?: (tools: EditorTools) => void;
  /**
   * Closes the frame as the ink's file was deleted, ending the editor, which
   * keeps what is unsaved as a draft. Undefined for a frame that stays open
   * then, as a modal does.
   */
  readonly closeDeleted?: () => void;
  /**
   * Closes the frame now, without asking, as the editor has finished; the
   * frame unloads the editor as it closes.
   */
  close(): void;
}

/**
 * The editor, in a frame that is not its own ({@link EditorFrame}). It is a
 * component, which the frame loads as it opens, when the editor builds its
 * parts there, and unloads as it closes, when the editor lets go of them, its
 * questions, and the draft it holds. Asked to close, by the frame or by Esc,
 * it asks first about unsaved work, and closes the frame itself once that is
 * saved or discarded. Unloading lets go of it without ending it, so the
 * frame ends it first, by closing or retiring it, and gives it its keys for
 * one load only, as {@link EditorFrame} says.
 */
export class InkEditor extends Component {
  readonly #app: App;
  readonly #frame: EditorFrame;
  readonly #options: EditorOptions;
  readonly #session: DrawingSession;
  /** Keeping the drawing safe: drafts, the file, and saving. */
  readonly #keeping: Keeping;
  /** The field for the symbol's name, in the title's place. */
  #nameField: HTMLInputElement | undefined;
  /** The symbol's readings and translations, and what shows or hides them. */
  #textFields: TextFields | undefined;
  #textToggle: TextToggle | undefined;
  #textStrip: HTMLElement | undefined;
  /** The choice of a symbol to copy while it is open, to close with this. */
  #choosing: AbortController | undefined;
  /** The drawing area, once the editor has opened. */
  #surface: EditorSurface | undefined;
  /** Whether the editor is closing, as it does once asked to or done. */
  #closing = false;
  #status: HTMLElement | undefined;
  /**
   * The status line and the quiet hint below it, which says what the tool
   * chosen is for while the status line says nothing.
   */
  #messages: HTMLElement | undefined;
  #hint: HTMLElement | undefined;
  /**
   * What the status line says, which whatever the person does replaces, and
   * empties when it has nothing to say, as status.ts explains.
   */
  readonly #line = new StatusLine((text) => {
    this.#status?.setText(text);
  });
  /** Says that a save is waiting for Obsidian, which outlasts the status. */
  #saveWait: HTMLElement | undefined;
  /** Base layer images decoded for drawing, by their PNG. */
  readonly #decoded = new DecodedBases();
  #guidesShown = true;
  /** Whether the grid shows, as a guide, and for Snap to put points on. */
  #gridShown = false;
  /** Whether Snap is on: it puts points on the grid while that shows. */
  #snapOn = false;
  /** The picture to trace over, and Make ink. */
  readonly #tracing: PictureTracing;
  readonly #questions = new Set<Modal>();
  /** The buttons, the tool column, the settings rows, and the keys. */
  #controls: EditorControls | undefined;
  /** The rows of controls above the drawing area. */
  #rows: HTMLElement | undefined;
  /** The tool chosen in the tool column. */
  #tool: EditorTool = "draw";
  /** Each shape's own toggles, which the session draws with while chosen. */
  #shapes: ShapeSettings = startingShapes;
  /** Whether the tools share one brush width while this editor is open. */
  readonly #shared: boolean;
  /** Each tool's brush width, as {@link withWidth} sets them. */
  #widths: BrushWidths = sameWidths(defaultBrushWidth);
  /**
   * The tool with a brush chosen last, whose width the session draws with:
   * the tool chosen, unless that is Move or Trace.
   */
  #brushTool: BrushTool = "draw";

  constructor(app: App, frame: EditorFrame, options: EditorOptions) {
    super();
    this.#app = app;
    this.#frame = frame;
    this.#options = options;
    this.#session = new DrawingSession(options.document);
    this.#shared = options.sharedBrushSize ?? true;
    if (options.tools !== undefined) {
      const { width, grid, guides } = options.tools;
      this.#tool = options.tools.tool ?? "draw";
      this.#shapes = options.tools.shapes ?? startingShapes;
      this.#widths = options.tools.widths ?? sameWidths(width);
      this.#brushTool = isBrushTool(this.#tool)
        ? this.#tool
        : (options.tools.brushTool ?? "draw");
      this.#gridShown = grid;
      this.#snapOn = options.tools.snap === true;
      this.#session.snap = grid && this.#snapOn;
      this.#session.flatEnds = options.tools.flatEnds === true;
      this.#guidesShown = guides;
    }
    // The setting may have changed since the editor before this one opened.
    this.#widths = sharedWidths(this.#widths, this.#brushTool, this.#shared);
    this.#session.width = this.#widths[this.#brushTool];
    this.#drawWithTool();
    this.#tracing = new PictureTracing(this.#tracingHost());
    this.#keeping = new Keeping(options, {
      host: this.#keepingHost(),
      session: this.#session,
      decoded: this.#decoded,
      line: this.#line,
      codec: { save: saveInk, open: openInk, drawableBase },
      picture: this.#tracing,
    });
    const { base } = options.document;
    if (base !== undefined && options.base !== undefined) {
      this.#decoded.set(base.png, options.base);
    }
  }

  /** The decoded base layer, where the document now puts it. */
  get #base(): DrawableBase | undefined {
    return this.#decoded.placed(this.#session.document.base);
  }

  /**
   * Puts the focus on the drawing area, once the editor is loaded, leaving
   * the frame scrolled as it is: where the window is too short for all of
   * the editor, scrolling to the drawing would take the controls out of view.
   */
  focus(): void {
    this.#surface?.focus({ preventScroll: true });
  }

  /** The path of the ink's file, which a new ink has once saved. */
  get path(): string | undefined {
    return this.#options.file?.()?.path;
  }

  /**
   * The id of the draft that keeps this editor's work, which a page reopens
   * with, as at startup.
   */
  get draftId(): string {
    return this.#keeping.draftId;
  }

  /**
   * Brings the editor's frame forward, with the focus on its drawing unless
   * one of its questions is open over it.
   */
  reveal(): void {
    this.#frame.reveal();
    if (this.#frame.onTop()) this.#refocus();
  }

  /**
   * Builds the editor's parts in its frame, in the order they show, holds
   * its draft, and offers one kept before; the frame loads it as it opens.
   */
  override onload(): void {
    const frame = this.#frame;
    // What the editor's styles go by, in any frame.
    frame.element.addClass("inkline-editor");
    frame.titleEl.addClass("inkline-header");
    keepScrollbarGutter(frame.element);
    this.#addTextFields(this.#addNameField());
    // The general controls and the tool's rows above the drawing, and the
    // tool column beside it and the line of text and messages below it.
    const rows = frame.contentEl.createDiv({ cls: "inkline-control-rows" });
    this.#rows = rows;
    const workspace = frame.contentEl.createDiv({ cls: "inkline-workspace" });
    const column = workspace.createDiv({
      cls: "inkline-tools",
      attr: { role: "group", "aria-label": "Tools" },
    });
    const main = workspace.createDiv({ cls: "inkline-main" });
    const draftId = this.#keeping.draftId;
    const controls = new EditorControls(
      { header: frame.titleEl, above: rows, column },
      {
        commands: this.#commands(),
        line: this.#line,
        labels: this.#options.buttonLabels ?? "icons",
        offers: {
          copyFrom: this.#options.copyFrom !== undefined,
          next:
            this.#frame.next !== undefined || this.#options.next !== undefined,
        },
        idFor: (name) => `inkline-${name}-${draftId}`,
      },
    );
    this.#controls = controls;
    this.registerDomEvent(frame.element.doc, "paste", this.#paste);

    const surface = new EditorSurface(main, {
      host: this.#surfaceHost(),
      session: this.#session,
      line: this.#line,
      picture: this.#tracing,
      labelId: `inkline-drawing-${draftId}`,
      center: this.#options.center,
      magnified: this.#options.tools?.magnified === true,
      guideLines: this.#options.guideLines,
      gridCells: this.#options.gridCells,
    });
    this.#surface = surface;
    this.#watchFile();
    // What the person did says itself through the live status line; the
    // hint, which says what the tool chosen is for, waits beside it, unread,
    // and shows only while the status line is empty.
    const messages = main.createDiv({ cls: "inkline-messages" });
    this.#status = messages.createDiv({
      cls: "inkline-status",
      attr: { "aria-live": "polite" },
    });
    this.#hint = messages.createDiv({ cls: "inkline-hint" });
    this.#messages = messages;
    if (this.#options.picture === true) this.#announce(noStrokes);
    this.#saveWait = main.createDiv({
      cls: "inkline-save-wait",
      attr: { role: "alert" },
    });
    // The editor before this one's picture, where it was on the surface.
    const carried = this.#options.tools?.picture;
    if (carried !== undefined) {
      this.#tracing.takeOver(carried, surface.view.center);
    }
    controls.registerKeys(frame.scope);
    surface.watchSize();
    this.#updateButtons();
    this.#render();
    this.#keeping.holdDraft();
    this.#options.lifecycle?.opened(this);
    void this.#keeping.offerDraft();
    // The file may have changed since it was read for opening.
    this.#keeping.checkFile();
  }

  /** What the editor's buttons and keys do, for its controls to call. */
  #commands(): EditorCommands {
    return {
      selectTool: (tool) => {
        this.#selectTool(tool);
      },
      toggleErase: () => {
        this.#toggleErase();
      },
      finishPath: () => {
        this.#finishPath();
      },
      toggleFill: () => {
        this.#toggleFill();
      },
      toggleFillOnly: () => {
        this.#toggleFillOnly();
      },
      setSize: (width) => {
        this.#setSize(width);
      },
      stepSize: (thicker) => {
        this.#stepSize(thicker);
      },
      undo: () => {
        this.#undo();
      },
      redo: () => {
        this.#redo();
      },
      clear: () => {
        this.#clear();
      },
      takeBack: () => {
        this.#takeBack();
      },
      moveDrawing: (dx, dy) => {
        this.#moveDrawing(dx, dy);
      },
      toggleGuides: () => {
        this.#toggleGuides();
      },
      toggleGrid: () => {
        this.#toggleGrid();
      },
      toggleSnap: () => {
        this.#toggleSnap();
      },
      toggleFlatEnds: () => {
        this.#toggleFlatEnds();
      },
      copy: () => void this.#copy(),
      fit: () => {
        this.#surface?.fit();
      },
      toggleZoom: () => {
        this.#surface?.toggleZoom();
      },
      // A page stays open: its Save saves, as Mod+S does.
      saveAndClose: () =>
        void (this.#frame.staysOpen
          ? this.#keeping.saveOnly()
          : this.#keeping.saveAndClose()),
      saveOnly: () => void this.#keeping.saveOnly(),
      saveAndNext: () => {
        this.#saveAndNext();
      },
      help: () => {
        this.#help();
      },
      choosePicture: () => {
        this.#controls?.choosePicture();
      },
      trace: (file) => void this.#tracing.trace(file),
      // Move picture and Make ink are Trace's, and choose it, once there is
      // a picture; without one, they say what to do first.
      toggleMove: () => {
        if (this.#tracing.picture !== undefined) this.#selectTool("trace");
        this.#tracing.toggleMove();
      },
      toggleConvert: () => {
        if (!this.#tracing.inkOpen && this.#tracing.picture !== undefined) {
          this.#selectTool("trace");
        }
        this.#tracing.toggleConvert();
      },
      removePicture: () => {
        this.#tracing.remove();
      },
      setThreshold: (value) => {
        this.#tracing.setThreshold(value);
      },
      toggleLight: () => {
        this.#tracing.toggleLight();
      },
      applyInk: () => void this.#tracing.applyInk(),
      cancelInk: () => {
        this.#tracing.cancelInk();
      },
      endShape: (repeats) => {
        const canvas = this.#surface?.view.canvas;
        if (!this.#session.placing || activeDocument.activeElement !== canvas) {
          return false;
        }
        // Only a fresh press ends a shape or makes a waiting path ink.
        if (repeats) return true;
        // A path being placed waits, once it ends, to be adjusted; a second
        // Enter makes it ink, as a polygon's one does. Ending it takes a drag
        // still held as it shows, so the draft is kept again at once, as
        // letting go of the drag would have kept it.
        if (this.#session.endPath()) {
          this.#changed();
          this.#pathWaits();
        } else {
          this.#endPlacing();
        }
        return true;
      },
      arrowKey: (name, shift) => this.#arrowKey(name, shift),
      movingPicture: () =>
        this.#tracing.moving && this.#tracing.picture !== undefined,
      chosenTool: () => this.#tool,
      nudgePicture: (dx, dy) => {
        this.#tracing.nudge(dx, dy);
      },
      scalePictureStep: (larger) => {
        this.#tracing.scaleStep(larger);
      },
      refocus: () => {
        this.#refocus();
      },
    };
  }

  /** What keeping the drawing safe is given of the editor. */
  #keepingHost(): KeepingHost {
    const { closeDeleted } = this.#frame;
    return {
      closing: () => this.#closing,
      say: (text, holds) => {
        this.#announce(text, holds);
      },
      notice: (text) => {
        markNotice(new Notice(text));
      },
      ask: (question) => {
        this.#ask(question);
      },
      questionsOpen: () => this.#questions.size > 0,
      onTop: () => this.#frame.onTop(),
      updateControls: () => {
        this.#updateButtons();
      },
      requestRender: () => {
        this.#render();
      },
      fitView: () => {
        this.#surface?.fitView();
      },
      shift: (dx) => {
        this.#surface?.view.shift(dx);
        this.#tracing.moveWithDrawing(dx);
      },
      refocus: () => {
        this.#refocus();
      },
      finish: () => {
        this.#finish();
      },
      typedName: () => this.#nameField?.value,
      showName: (name, typed) => {
        const field = this.#nameField;
        if (field === undefined) return;
        field.placeholder = name;
        if (typed !== undefined && field.value === typed) field.value = name;
      },
      restoreName: (name) => {
        if (this.#nameField !== undefined) this.#nameField.value = name;
      },
      showUnnamed: () => {
        this.#showUnnamed();
      },
      text: () => this.#textFields,
      showText: () => {
        this.#showText(true);
      },
      showWaiting: (text) => {
        this.#saveWait?.setText(text);
      },
      later: (then, delay) => {
        this.#frame.element.win.setTimeout(then, delay);
      },
      ...(closeDeleted === undefined ? {} : { closeDeleted }),
    };
  }

  /** What the drawing area is given of the editor. */
  #surfaceHost(): SurfaceHost {
    return {
      say: (text, holds) => {
        this.#announce(text, holds);
      },
      updateControls: () => {
        this.#updateButtons();
      },
      changed: () => {
        this.#changed();
      },
      shown: (view) => this.#shown(view),
      guidesShown: () => this.#guidesShown,
      gridShown: () => this.#gridShown,
      released: (waits) => {
        this.#viewAfterPress(waits);
      },
      pathWaits: () => {
        this.#pathWaits();
      },
      nothingToFill: () => {
        this.#nothingToFill();
      },
      drop: (data) => {
        this.#dropped(data);
      },
      ended: () => this.#ended(),
      scroller: () => this.#frame.element,
      draws: () => drawingOf(this.#tool, this.#shapes) !== undefined,
      dragsDrawing: () => this.#tool === "move",
      around: () => ({
        above: [this.#controls?.settingsRow].filter(
          (element) => element !== undefined,
        ),
        below: [this.#messages, this.#saveWait].filter(
          (element) => element !== undefined,
        ),
        messages: this.#messages,
      }),
      rows: () => this.#rows,
      rowsShown: () => this.#controls?.rowsShown(),
      watchCss: (change) => {
        const ref = this.#app.workspace.on("css-change", change);
        return () => {
          this.#app.workspace.offref(ref);
        };
      },
    };
  }

  /** What the picture and Make ink are given of the editor. */
  #tracingHost(): TracingHost {
    return {
      view: () => this.#surface?.view,
      capHeight: () => this.#surface?.capHeight(),
      held: () => this.#surface?.held === true,
      ended: () => this.#ended(),
      say: (text, holds) => {
        this.#announce(text, holds);
      },
      requestRender: () => {
        this.#render();
      },
      updateControls: () => {
        this.#updateButtons();
      },
      endPlacing: () => {
        this.#endPlacing();
      },
      // As Move's step, the grid's spacing as it is laid out now.
      cell: () => (this.#session.snap ? this.#session.grid.spacing : undefined),
      refocus: () => {
        this.#refocus();
      },
      focusThreshold: () => {
        this.#controls?.focusThreshold();
      },
      focusAfterApply: (open) => {
        // Disabling Apply while it ran let go of the focus; with no ink
        // made, the row stays open, and the focus goes back to Apply.
        const doc = this.#frame.element.doc;
        const focused = doc.activeElement;
        if (focused !== null && focused !== doc.body) return;
        if (open) this.#controls?.focusButton("apply");
        else this.#refocus();
      },
      strokes: () => this.#session.document.strokes,
      useInk: (made) => {
        // A stroke being drawn is committed first, so that Undo keeps it apart,
        // after the strokes the ink was made over.
        this.#session.end();
        this.#decoded.set(made.layer.png, made.drawable);
        const { strokes, base } = this.#session.document;
        this.#session.replace(
          {
            strokes: [...made.strokes, ...strokes.slice(made.under)],
            base: made.layer,
          },
          this.#session.gridOrigin,
        );
        return base !== undefined;
      },
      changed: () => {
        this.#changed();
      },
    };
  }

  /**
   * Lets go of the editor's parts, its questions, and the draft it holds,
   * and empties its place in the frame; the frame unloads it as it closes,
   * once the editor has ended ({@link EditorFrame}). The vault's reports and
   * pastes, which it registered, have stopped by then, as a component's do.
   *
   * That order is Obsidian's, which its typings do not promise: Obsidian
   * 1.13.4 and 1.15.1 unload a component's children, then remove what it
   * registered, then call this, all in one call. The editor has no children,
   * and nothing this does sets off a vault report or a paste, so this would
   * be as safe with that order reversed within the one call. If Obsidian
   * comes to remove what was registered only after the unload returns,
   * remove the vault's reports and the paste listener here, before letting
   * go of the parts they reach.
   */
  override onunload(): void {
    // A choice of symbol to copy goes with the editor that asked for it.
    this.#choosing?.abort();
    this.#textToggle?.dispose();
    this.#surface?.dispose();
    for (const question of [...this.#questions]) question.close();
    // Pictures still being decoded are closed as they arrive.
    this.#tracing.dispose();
    this.#frame.contentEl.empty();
    this.#keeping.release();
    this.#options.lifecycle?.closed(this);
  }

  /**
   * Closes the editor, asking first when the drawing has unsaved changes:
   * save, discard, or keep drawing; once closing, closes the frame. The
   * frame's own ways of closing come here, and so does Esc once nothing is
   * being placed ({@link escape}). A polygon or a path being placed, or a
   * path waiting to be made ink, is unsaved work like any other, so it stays
   * as it is, and the question asks about it with the rest (#489): a click
   * beside the editor never drops it.
   */
  close(): void {
    if (this.#closing) {
      this.#frame.close();
      return;
    }
    this.#line.act(() => {
      this.#closeAsked();
    });
  }

  /**
   * Esc, which the frame sends here. A width being typed in the brush's size
   * field is put back. The drawing being dragged with Move goes back where the
   * drag took hold of it. A polygon or a path being placed, or
   * a path waiting to be made ink, is dropped, and Undo brings it back;
   * otherwise Esc closes the editor, as {@link close} does, unless its frame
   * stays open, as a page does. It does nothing for an event already handled,
   * and else prevents the default.
   */
  escape(event: KeyboardEvent): void {
    if (event.defaultPrevented) return;
    event.preventDefault();
    if (this.#controls?.cancelTyping() === true) return;
    // Only a fresh press: a held Esc repeats, and would close the editor, or
    // ask to, right after dropping a shape that Undo could bring back.
    if (event.repeat) return;
    // The pointer then moves nothing until it is let go. A save that ended
    // during the drag kept the drawing where the drag showed it in the draft.
    if (this.#session.cancelDrag()) {
      this.#line.act(() => {
        this.#changed();
        this.#announce("Move canceled: the drawing is back where it was");
      });
      return;
    }
    if (this.#closing || !this.#session.placing) {
      // A page closes as tabs do, and Esc, which Obsidian never closes a tab
      // with, leaves it as it is.
      if (!this.#frame.staysOpen) this.close();
      return;
    }
    this.#line.act(() => {
      const path = this.#session.placingPath;
      this.#session.drop();
      this.#changed();
      this.#announce(
        `${path ? "Path" : "Polygon"} dropped: Undo brings it back`,
      );
    });
  }

  /** What {@link close} does while the editor is open. */
  #closeAsked(): void {
    const keeping = this.#keeping;
    if (keeping.saving) {
      keeping.announceSaving();
      return;
    }
    // Ink being previewed is unsaved too: Save makes it, as saving does.
    if (!keeping.unsaved && !this.#tracing.previewing()) {
      keeping.forgetDraft();
      this.#finish();
      return;
    }
    // One question for a symbol used more than once, rather than two. Only a
    // save finds out whether it takes over the file of an interrupted one, so
    // it asks about that file itself, after this.
    const uses = keeping.sharedUses();
    const name = keeping.displayName;
    const shape = this.#placedShape;
    const unsaved =
      shape === undefined
        ? "The drawing has unsaved changes."
        : this.#session.placedStrokes.length === 0
          ? `The drawing has unsaved changes. Saving leaves out the unfinished ${shape}, which encloses no area.`
          : `The drawing has unsaved changes. Saving applies the unfinished ${shape} as it is.`;
    this.#ask({
      title:
        uses === undefined ? "Save this ink?" : `Save the changes to ${name}?`,
      content:
        uses === undefined
          ? unsaved
          : `${unsaved} ${usedText(name, uses)} Replace updates every use. To make a separate version, start a new ink with Copy from.`,
      answers: [
        {
          text: uses === undefined ? "Save" : "Replace",
          primary: true,
          // The question closes at once; a failed save then leaves the editor
          // open and says why.
          act: () => {
            if (uses !== undefined) keeping.chooseReplace();
            void keeping.saveAndClose();
          },
        },
        {
          text: "Discard",
          destructive: true,
          act: () => {
            keeping.forgetDraft();
            this.#finish();
          },
        },
      ],
      cancel: "Keep drawing",
      // The shape is where it was, and this says how to finish or drop it.
      dismissed: () => {
        if (this.#ended()) return;
        const placed = this.#placedShape;
        if (placed === undefined) return;
        this.#announce(
          placed === "polygon"
            ? "Polygon kept: Enter ends it, and Esc drops it"
            : this.#session.adjustingPath
              ? "Path kept: Enter or Finish path applies it, and Esc drops it"
              : "Path kept: Enter ends it, Finish path applies it, and Esc drops it",
        );
      },
      // Keep drawing goes back to drawing, with its keys, wherever the focus
      // was: a modal's close button and a click outside leave it on nothing,
      // and Esc in a field leaves it there, where the keys would type (#528).
      resume: () => {
        this.#refocus();
      },
    });
  }

  /** What is being placed, a polygon or a path, waiting or not, if anything. */
  get #placedShape(): "polygon" | "path" | undefined {
    const session = this.#session;
    if (!session.placing) return undefined;
    return session.placingPath ? "path" : "polygon";
  }

  /**
   * Closes the editor without asking, as when the plugin unloads: unsaved
   * strokes are kept as a draft, its questions close, and nothing more is
   * saved or written as a draft, even by a save still running, which only
   * settles that draft as it ends ({@link Keeping.retire}).
   */
  dispose(): void {
    if (this.#keeping.retire()) this.#finish();
  }

  #finish(): void {
    this.#closing = true;
    this.close();
  }

  /**
   * Asks a question in a modal of its own, which closes with the editor. Its
   * answers do nothing once the editor has closed. `dismissed` runs when it
   * closes without an answer, and then `resume`, while the editor is open.
   */
  #ask({ title, content, answers, cancel, dismissed, resume }: Question): void {
    const question = new ConfirmationModal(this.#app);
    question.setTitle(title);
    question.setContent(content);
    let answered = false;
    for (const answer of answers) {
      question.addButton((button) => {
        button.setButtonText(answer.text).onClick(() => {
          answered = true;
          if (!this.#ended()) this.#line.act(answer.act);
        });
        if (answer.primary === true) button.setCta().setInitialFocus();
        if (answer.destructive === true) button.setDestructive();
        return button;
      });
    }
    question.addCancelButton(cancel);
    question.setCloseCallback(() => {
      this.#questions.delete(question);
      if (!answered) dismissed?.();
    });
    // Obsidian gives the focus back to what had it before the question within
    // close(), after the close callback, and has no hook for after that, as
    // with Help; so `resume` runs once close() returns. Obsidian 1.13.4 to
    // 1.15.1 do so. Should a later version give the focus back later, it
    // goes back to the field, and shortcuts.e2e.ts fails on it.
    const close = question.close.bind(question);
    question.close = () => {
      const wasOpen = this.#questions.has(question);
      close();
      if (wasOpen && !answered && !this.#ended()) resume?.();
    };
    this.#questions.add(question);
    question.open();
  }

  /**
   * Puts a field for the symbol's name in the title's place. Enter goes back
   * to drawing; changing the name is a change to save, which drafts keep.
   */
  #addNameField(): HTMLElement {
    const { titleEl } = this.#frame;
    titleEl.empty();
    const field = titleEl.createEl("input", {
      cls: "inkline-name",
      type: "text",
      value: this.#keeping.startingName,
      attr: {
        "aria-label": "Ink name",
        placeholder:
          this.#keeping.savedName === ""
            ? this.#unnamedPlaceholder
            : this.#keeping.savedName,
        spellcheck: "false",
        autocomplete: "off",
      },
    });
    field.addEventListener("input", () => {
      this.#line.act(() => {
        this.#keeping.keepDraft();
      });
    });
    field.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      this.#refocus();
    });
    this.#nameField = field;
    return field;
  }

  /**
   * Puts the symbol's readings and translations behind a button beside its
   * name, which is no taller than the name, so that the editor gains no row
   * while the fields are closed. The button looks the same whether or not the
   * symbol has any (#677).
   */
  #addTextFields(name: HTMLElement): void {
    const { titleEl, contentEl } = this.#frame;
    const id = `inkline-text-${this.#keeping.draftId}`;
    const strip = contentEl.createDiv({
      cls: "inkline-text-strip",
      attr: { id },
    });
    strip.hide();
    this.#textToggle = new TextToggle(titleEl, name, {
      labels: this.#options.buttonLabels ?? "icons",
      controls: id,
      click: () => {
        this.#line.act(() => {
          const open = !strip.isShown();
          this.#showText(open);
          if (open) this.#textFields?.focus();
          else this.#surface?.focus({ preventScroll: true });
        });
      },
    });
    this.#textStrip = strip;
    this.#textFields = new TextFields(
      strip,
      this.#options.text ?? noText,
      () => {
        this.#line.act(() => {
          this.#keeping.keepDraft();
        });
      },
    );
    if (this.#options.tools?.textShown === true) this.#showText(true);
  }

  /**
   * Shows the fields, or leaves only the button, keeping what they hold. The
   * fields' row changes the editor's size, as the window's does, so a stroke
   * being drawn then ends where it showed if the drawing moved (#445).
   */
  #showText(open: boolean): void {
    this.#resized(() => {
      this.#textStrip?.toggle(open);
      if (this.#textToggle !== undefined) this.#textToggle.expanded = open;
      this.#surface?.resizeView();
    });
    this.#render();
  }

  /**
   * Runs `change`, which changes the editor's size, as the drawing area
   * follows such a change ({@link EditorSurface.resized}), or alone while
   * the editor has not opened yet.
   */
  #resized(change: () => void): void {
    if (this.#surface === undefined) change();
    else this.#surface.resized(change);
  }

  /** What the name field says while the symbol has no name yet. */
  get #unnamedPlaceholder(): string {
    return `${this.#options.title}: name it, or leave it ${this.#options.unnamed?.() ?? "for the next number"}`;
  }

  /** Shows what leaving the name empty does now, while it has none. */
  #showUnnamed(): void {
    if (this.#keeping.savedName !== "" || this.#nameField === undefined) {
      return;
    }
    this.#nameField.placeholder = this.#unnamedPlaceholder;
  }

  /** Traces over a picture dropped on the surface, or says why not. */
  #dropped(data: DataTransfer | null): void {
    const picture = pictureIn(data);
    if (picture !== undefined) {
      void this.#tracing.trace(picture);
      return;
    }
    // A picture in the vault, dragged from Obsidian's file explorer.
    const { vault } = this.#app;
    const path = openLinkPath(
      data?.getData("text/uri-list") ?? "",
      vault.getName(),
    );
    const file = path === undefined ? null : vault.getFileByPath(path);
    if (file === null || !isPicturePath(file.path)) {
      this.#announce("Not traced: only a picture can be traced over");
      return;
    }
    void this.#tracing.trace(
      vault.readBinary(file).then((bytes) => new Blob([bytes])),
    );
  }

  /**
   * Takes a picture pasted into the editor, as its frame tells, while it asks
   * nothing, unless a text field has the focus. Its questions open in
   * whichever window is active, so one can be open in another.
   */
  readonly #paste = (event: ClipboardEvent): void => {
    if (this.#ended() || this.#questions.size > 0) return;
    if (!this.#frame.takesPaste(event)) return;
    if (typing(this.#frame.element.doc.activeElement)) return;
    const picture = pictureIn(event.clipboardData);
    event.preventDefault();
    this.#line.act(() => {
      if (picture === undefined) {
        this.#announce("The clipboard holds no picture to trace over");
        return;
      }
      void this.#tracing.trace(picture);
    });
  };

  /**
   * Puts the focus on the surface, as after a control that had it hides or
   * is disabled, which would leave it nowhere.
   */
  #refocus(): void {
    this.#surface?.focus({ preventScroll: true });
  }

  /**
   * The document and base layer to show: the drawing, or while making ink,
   * the drawing with the picture's ink at the threshold as its base layer.
   */
  #shown(view: InkView): {
    document: InkDocument;
    base: DrawableBase | undefined;
  } {
    const document = this.#session.document;
    return (
      this.#tracing.preview(view, document) ?? { document, base: this.#base }
    );
  }

  /** Whether the editor has closed, or Inkline was disabled. */
  #ended(): boolean {
    return this.#closing || this.#keeping.retired;
  }

  /**
   * What an arrow key does when no picture is being moved, unless a field
   * has the focus, with `shift` as without, unless ink is being made of a
   * picture: the up and down keys move the drawing, whatever the tool; the
   * left and right ones move it across while Move is chosen, as its Left and
   * Right do, and with another tool, without `shift`, move the view along
   * it, as they did with every tool before Move had them (#658).
   * Returns whether it did anything.
   */
  #arrowKey(name: ArrowKey, shift: boolean): boolean {
    const across = name === "ArrowLeft" || name === "ArrowRight";
    if (across && this.#tool !== "move") {
      return !shift && this.#surface?.panKey(name) === true;
    }
    if (
      this.#tracing.converting !== undefined ||
      keepsArrows(activeDocument.activeElement)
    ) {
      return false;
    }
    if (across) this.#moveDrawing(name === "ArrowLeft" ? -1 : 1, 0);
    else this.#moveDrawing(0, name === "ArrowUp" ? -1 : 1);
    return true;
  }

  /**
   * Moves the whole drawing a step each way asked, a pixel, or a grid cell's
   * width while Snap puts points on the grid shown, as Move's drag goes. Not
   * while a save is running: it has read the drawing, and a move in the same
   * undo step as that one would leave no way back to what was saved.
   */
  #moveDrawing(dx: -1 | 0 | 1, dy: -1 | 0 | 1): void {
    if (this.#tracing.converting !== undefined || this.#keeping.saving) {
      return;
    }
    if (this.#session.moveDrawing(dx, dy)) this.#changed();
  }

  /**
   * Makes the changes to the view asked for while the pointer was pressed on
   * the surface, now that what was drawn has ended where the view put it, or
   * the picture dragged where the pointer left it, unless the editor has
   * closed meanwhile: Next takes a zoom asked for to the next symbol. They go
   * as one action, so that the status line says what they did, or nothing,
   * rather than what waited. Make ink opens or closes as asked, unless it
   * already is so, as when the picture it was open for was replaced, but does
   * not open behind a question that came meanwhile, as Save there would make
   * ink at a threshold never seen.
   */
  #viewAfterPress({ zoom, fit }: ViewWaits): void {
    const ink = this.#tracing.takeInkWait();
    const inkChanges =
      ink !== undefined && ink !== (this.#tracing.converting !== undefined);
    if (this.#ended()) return;
    // Make ink's button showed what was asked, and now shows what is.
    if (ink !== undefined) this.#updateButtons();
    if (!zoom && !fit && !inkChanges) return;
    this.#line.act(() => {
      if (zoom) this.#surface?.zoom();
      if (fit) {
        this.#surface?.fitView();
        this.#render();
      }
      if (!inkChanges) return;
      if (ink && this.#questions.size > 0) {
        this.#announce("Not making ink while a question is open");
        return;
      }
      this.#tracing.toggleConvert();
    });
  }

  /** Draws the drawing area again, in the next frame. */
  #render(): void {
    this.#surface?.render();
  }

  #toggleGuides(): void {
    this.#guidesShown = !this.#guidesShown;
    this.#updateButtons();
    this.#render();
  }

  /**
   * Shows the grid, which is a guide until Snap puts points on it, or hides
   * it; Snap stays as it is, to put points on the grid when it shows again.
   */
  #toggleGrid(): void {
    this.#gridShown = !this.#gridShown;
    this.#snapChanged();
  }

  /**
   * Turns Snap on or off, which puts what the pointer places on the grid
   * while the grid shows. With the grid hidden, the button is off, and the
   * key says so, as there are no points to put anything on.
   */
  #toggleSnap(): void {
    if (!this.#gridShown) {
      this.#announce("Snap puts points on the grid; turn on Grid first");
      return;
    }
    this.#snapOn = !this.#snapOn;
    this.#snapChanged();
  }

  /**
   * Puts points on the grid while it shows with Snap on, and shows so. A
   * polygon or a path being placed keeps the points it has where they are,
   * and its ends that Flat ends cuts change with it.
   */
  #snapChanged(): void {
    this.#session.snap = this.#gridShown && this.#snapOn;
    this.#tracing.dragAgain();
    this.#updateButtons();
    this.#render();
    this.#placedChanged();
  }

  /**
   * Whether strokes drawn now can end flat: freehand strokes and paths, which
   * Snap puts on the grid, as Draw, Erase, and Path draw.
   */
  get #canEndFlat(): boolean {
    const shape = drawingOf(this.#tool, this.#shapes)?.shape;
    return this.#session.snap && (shape === "free" || shape === "path");
  }

  /**
   * Cuts the ends of strokes drawn from now on flat on the grid, or does not.
   * Only freehand strokes and paths on the grid are cut, so the button is off
   * otherwise, and the key says so. A path being placed shows its ends as
   * they are cut now.
   */
  #toggleFlatEnds(): void {
    if (!this.#canEndFlat) {
      this.#announce(
        "Flat ends is for freehand strokes and paths on the grid; turn on Snap first, with Draw, Erase, or Path",
      );
      return;
    }
    this.#session.flatEnds = !this.#session.flatEnds;
    this.#updateButtons();
    this.#render();
    this.#placedChanged();
  }

  /**
   * Chooses `tool` in the tool column, as its button and key do; choosing it
   * again leaves it chosen. A polygon or path being placed ends where it is
   * first, as choosing another tool leaves it; a stroke being dragged keeps
   * the shape it has, so a tool that draws another shape is not chosen while
   * it is dragged, as a shape was not, while one that draws the same, as
   * Erase while Draw drags, is: the stroke keeps its own brush. Leaving Trace
   * stops moving the picture and closes Make ink, making no ink.
   */
  #selectTool(tool: EditorTool): void {
    if (tool === this.#tool) return;
    const session = this.#session;
    const drawing = drawingOf(tool, this.#shapes);
    if (
      session.drawing &&
      !session.placing &&
      drawing !== undefined &&
      drawing.shape !== session.shape
    ) {
      return;
    }
    this.#endPlacing();
    if (this.#tool === "trace") this.#leaveTrace();
    this.#tool = tool;
    this.#drawWithTool();
    this.#updateButtons();
    this.#render();
  }

  /**
   * Gives the session what the tool chosen draws with, if it draws: its brush
   * width, the pen or the eraser, the shape, and its fill. Move and Trace
   * leave it as it was, as nothing draws while they are chosen.
   */
  #drawWithTool(): void {
    if (isBrushTool(this.#tool)) this.#brushWith(this.#tool);
    const drawing = drawingOf(this.#tool, this.#shapes);
    if (drawing === undefined) return;
    this.#session.tool = drawing.tool;
    this.#session.shape = drawing.shape;
    this.#session.fill = drawing.fill;
    this.#session.fillOnly = drawing.fillOnly;
  }

  /** Gives the session `tool`'s brush width, as the tool now in use. */
  #brushWith(tool: BrushTool): void {
    this.#brushTool = tool;
    this.#session.width = this.#widths[tool];
  }

  /**
   * Stops moving the picture, and closes Make ink, making no ink, as Trace
   * is left: what Trace does with the picture is done in Trace alone, and
   * the picture stays to draw over. Make ink asked to open or close while
   * the pointer is pressed stays as it is.
   */
  #leaveTrace(): void {
    this.#tracing.stopMoving();
    if (this.#tracing.inkOpen) this.#tracing.toggleConvert();
  }

  /**
   * Chooses the tool of a polygon or a path that Undo brought back to be
   * placed, as Move or Trace, which leave a dropped one to Undo, may be
   * chosen meanwhile; the session placed it with that tool's toggles, which
   * they leave as they were.
   */
  #choosePlacedTool(): void {
    const placed = this.#placedShape;
    if (placed === undefined || this.#tool === placed) return;
    if (this.#tool === "trace") this.#leaveTrace();
    this.#tool = placed;
    // The shape being placed keeps the size it had; the session takes the
    // tool's for a change made to it now.
    this.#brushWith(placed);
  }

  /**
   * Makes the shape chosen erase, or draw again, from now on: a polygon or a
   * path being placed takes the eraser or the pen at once, as it took the
   * tool chosen before. Only shapes have the toggle, so the button shows only
   * in their rows, and anything else says so.
   */
  #toggleErase(): void {
    const tool = this.#tool;
    if (!isShapeTool(tool)) {
      this.#announce(
        "Toggle erase is for Ellipse, Rectangle, Polygon, and Path; choose one first",
      );
      return;
    }
    const erase = !this.#shapes[tool].erase;
    this.#shapes = withToggles(this.#shapes, tool, { erase });
    this.#session.tool = erase ? "eraser" : "pen";
    this.#session.rebrush();
    this.#updateButtons();
    this.#render();
    this.#placedChanged();
  }

  /**
   * Fills the shape chosen from now on, or does not. Only Ellipse, Rectangle,
   * Polygon, and Path fill, each by its own toggle, so the button shows only in
   * their rows, and the key says so elsewhere.
   */
  #toggleFill(): void {
    const tool = this.#tool;
    if (!isShapeTool(tool)) {
      this.#announce(
        "Toggle fill is for Ellipse, Rectangle, Polygon, and Path; choose one first",
      );
      return;
    }
    const fill = !this.#shapes[tool].fill;
    this.#shapes = withToggles(this.#shapes, tool, { fill });
    this.#session.fill = fill;
    this.#updateButtons();
    this.#render();
    this.#placedChanged();
  }

  /**
   * Draws the shape chosen as its fill alone from now on, or with its line
   * again. It is a way for Toggle fill to fill, so the button is off while that
   * is, and the key says so.
   */
  #toggleFillOnly(): void {
    const tool = this.#tool;
    if (!isShapeTool(tool) || !this.#shapes[tool].fill) {
      this.#announce(
        "Fill only is for filled shapes; turn on Toggle fill first, with Ellipse, Rectangle, Polygon, or Path",
      );
      return;
    }
    const fillOnly = !this.#shapes[tool].fillOnly;
    this.#shapes = withToggles(this.#shapes, tool, { fillOnly });
    this.#session.fillOnly = fillOnly;
    this.#updateButtons();
    this.#render();
    this.#placedChanged();
  }

  /**
   * Ends a polygon or path being placed with the points it has, if there is
   * one, and makes a path being adjusted ink as it is.
   */
  #endPlacing(): void {
    if (!this.#session.placing) return;
    const inked = this.#session.end();
    this.#changed();
    if (!inked) this.#nothingToFill();
  }

  /** Says that the shape just ended, as its fill alone, left no ink. */
  #nothingToFill(): void {
    this.#announce(nothingToFill(this.#session.shape));
  }

  /**
   * Makes a path being placed or adjusted ink, for Finish path, and gives the
   * drawing area back the focus that the button, now off, let go of.
   */
  #finishPath(): void {
    if (!this.#session.placingPath) return;
    this.#endPlacing();
    this.#refocus();
  }

  /**
   * Says how to make a path that has ended ink, for as long as it waits for
   * that, as it ends, and at a press beside it, which does nothing, and
   * shows that it waits.
   */
  #pathWaits(): void {
    const state = this.#session.pathState;
    if (state === undefined || state === "placing") return;
    this.#announce(
      `Path ${state}: adjust its points and handles; Enter or Finish path applies it`,
      () => this.#session.adjustingPath,
    );
    this.#updateButtons();
    this.#render();
  }

  /**
   * Sets the brush width of the tool chosen, in drawing pixels, and of every
   * tool while they share one, as {@link withWidth} says. Move and Trace draw
   * nothing, so the key says so.
   */
  #setSize(width: number): void {
    const tool = this.#tool;
    if (!isBrushTool(tool)) {
      this.#announce(noBrush);
      return;
    }
    this.#widths = withWidth(this.#widths, tool, width, this.#shared);
    this.#session.width = width;
    this.#session.rebrush();
    this.#updateButtons();
    this.#render();
    this.#placedChanged();
  }

  /**
   * Sets the width next to the brush's on the scale, `thicker` or thinner,
   * as {@link steppedBrushWidth} says; at the end of the scale, says so.
   */
  #stepSize(thicker: boolean): void {
    const tool = this.#tool;
    if (!isBrushTool(tool)) {
      this.#announce(noBrush);
      return;
    }
    if (this.#session.fillsAlone) {
      this.#announce("Size changes nothing while Fill only is on");
      return;
    }
    const width = this.#widths[tool];
    const next = steppedBrushWidth(width, thicker);
    if (next === width) {
      this.#announce(
        `The brush is at its ${thicker ? "thickest" : "thinnest"}, ${String(width)}`,
      );
      return;
    }
    this.#setSize(next);
  }

  /**
   * Keeps the draft again after a change to how a polygon or a path being
   * placed, or a path waiting, would be ink, as its brush, Fill, the grid, or
   * Flat ends, as the draft keeps it as that ink.
   */
  #placedChanged(): void {
    if (this.#session.placing) this.#keeping.keepDraft();
  }

  /**
   * Undoes the last change, or the last corner of a polygon being placed, or
   * the last step of a path being placed, or brings back a shape that Esc
   * dropped, or that Clear dropped with the drawing, which says again how to
   * finish a path waiting to be made ink.
   */
  #undo(): void {
    if (this.#session.undoCorner()) {
      this.#changed();
      return;
    }
    if (!this.#session.undo()) return;
    this.#choosePlacedTool();
    this.#changed();
    this.#pathWaits();
  }

  #redo(): void {
    if (this.#session.redo()) this.#changed();
  }

  #clear(): void {
    this.#session.clear();
    this.#changed();
  }

  /**
   * Takes back the last corner or step of a polygon or a path being placed,
   * as Undo does then, for Delete and Backspace; otherwise they say how to
   * clear, for someone who expects them to.
   */
  #takeBack(): void {
    if (this.#session.placing) {
      this.#undo();
      return;
    }
    const [clear] = controls.find(({ id }) => id === "clear")?.keys ?? [];
    this.#announce(
      `Delete takes back a point while you place a polygon or path; to clear the drawing, use Clear${clear === undefined ? "" : ` or ${keyText(clear, Platform.isMacOS)}`}`,
    );
  }

  /** After a committed change: update the controls, the surface, the draft. */
  #changed(): void {
    this.#updateButtons();
    this.#render();
    this.#keeping.keepDraft();
  }

  /** Shows on the buttons what they do now, as {@link buttonStates} says. */
  #updateButtons(): void {
    const tracing = this.#tracing;
    const { strokes, base } = this.#session.document;
    const tool = this.#tool;
    const states = buttonStates({
      tool,
      shapes: this.#shapes,
      moving: tracing.moving,
      picture: tracing.picture !== undefined,
      converting: tracing.converting,
      inkOpen: tracing.inkOpen,
      applying: tracing.applying,
      guides: this.#guidesShown,
      grid: this.#gridShown,
      snap: this.#snapOn,
      canEndFlat: this.#canEndFlat,
      flatEnds: this.#session.flatEnds,
      zoomed: this.#surface?.zoomed === true,
      width: isBrushTool(tool) ? this.#widths[tool] : undefined,
      canUndo: this.#session.canUndo,
      canRedo: this.#session.canRedo,
      placing: this.#session.placing,
      placingPath: this.#session.placingPath,
      empty: strokes.length === 0 && base === undefined,
      saving: this.#keeping.saving,
    });
    const lost = this.#controls?.show({
      ...states,
      ...this.#surface?.rowsHeld,
    });
    this.#hint?.setText(states.hint);
    this.#surface?.showPointer();
    // A control that went out of sight with the focus left it nowhere.
    if (lost === true) this.#refocus();
  }

  /** A short guide available without leaving a drawing. */
  #help(): void {
    this.#surface?.forgetPointer();
    openHelp(this.#app, {
      opened: (help) => {
        this.#questions.add(help);
      },
      closed: (help) => {
        this.#questions.delete(help);
      },
      resume: () => {
        if (!this.#ended()) this.#surface?.focus();
      },
    });
  }

  /**
   * Says `text` in the status line. With `holds`, it stays through what the
   * person does meanwhile, for as long as `holds` returns true.
   */
  #announce(text: string, holds?: () => boolean): void {
    this.#line.say(text, holds);
  }

  /**
   * Replaces the drawing with a copy of another symbol, its strokes and base
   * layer, as one step that Undo takes back, to draw a variant of it. The
   * other file's other chunks stay with that file, its text among them: a
   * reading is what someone takes one symbol to be, a variant is another, and
   * a copy of a guess would go on being found after the guess was corrected.
   */
  async #copy(): Promise<void> {
    const copyFrom = this.#options.copyFrom;
    if (copyFrom === undefined || this.#choosing !== undefined) return;
    const choosing = new AbortController();
    this.#choosing = choosing;
    let copy: SymbolCopy | undefined;
    try {
      copy = await copyFrom(choosing.signal);
    } finally {
      this.#choosing = undefined;
    }
    if (copy === undefined || this.#ended()) return;
    // A large symbol takes a moment to read. A save or a question that came up
    // meanwhile is about the drawing as it stands: a copy taking its place now
    // would be saved, or asked about, in the drawing's stead.
    if (this.#keeping.saving || this.#questions.size > 0) {
      this.#announce(`Not copied: ${copy.name} was still being read`);
      return;
    }
    // A stroke being drawn is committed first, so that Undo brings it back.
    this.#session.end();
    const { document, base } = copy.ink;
    if (document.base !== undefined && base !== undefined) {
      this.#decoded.set(document.base.png, base);
    }
    this.#session.replace(document);
    this.#surface?.fitView();
    this.#changed();
    const started = copy.hasText
      ? `Started from a copy of ${copy.name}, without its readings and translations`
      : `Started from a copy of ${copy.name}`;
    this.#announce(
      copy.ink.picture === true ? `${started}. ${noStrokes}` : started,
    );
  }

  /**
   * Follows the vault's reports of changes to the symbol's file, until the
   * editor unloads.
   */
  #watchFile(): void {
    const vault = this.#app.vault;
    const touched = (file: TAbstractFile, oldPath?: string): void => {
      this.#keeping.touched(file.path, oldPath);
    };
    this.registerEvent(
      vault.on("modify", (file) => {
        touched(file);
      }),
    );
    this.registerEvent(
      vault.on("delete", (file) => {
        touched(file);
      }),
    );
    this.registerEvent(
      vault.on("create", (file) => {
        touched(file);
      }),
    );
    this.registerEvent(
      vault.on("rename", (file, oldPath) => {
        // Renamed elsewhere, as in the file explorer or by sync, the symbol
        // keeps its new name: a later save does not rename it back.
        this.#keeping.followRename(file.path);
        // So does a file a first save made, which an empty name keeps.
        this.#showUnnamed();
        touched(file, oldPath);
      }),
    );
  }

  /**
   * Saves, then goes on to a new ink with the same tools: in this editor's
   * place, where the frame starts one, as a page does, or else in the editor
   * for the next symbol, whose embed follows this one's. As with Save and
   * close, strokes drawn while the save ran keep this editor open instead.
   */
  #saveAndNext(): void {
    const { next: inFrame } = this.#frame;
    const { next } = this.#options;
    if (inFrame === undefined && next === undefined) return;
    void this.#keeping.saveAndNext(() => {
      const tools = this.handOver();
      if (inFrame !== undefined) {
        inFrame(tools);
        return;
      }
      this.#finish();
      next?.(tools);
    });
  }

  /**
   * The tools as they are, with the picture to trace, for the editor that
   * follows this one, which takes the picture over.
   */
  handOver(): EditorTools {
    const picture = this.#tracing.handOver();
    return {
      tool: this.#tool,
      shapes: this.#shapes,
      width: this.#session.width,
      widths: this.#widths,
      brushTool: this.#brushTool,
      grid: this.#gridShown,
      snap: this.#snapOn,
      flatEnds: this.#session.flatEnds,
      guides: this.#guidesShown,
      magnified: this.#surface?.zoomed === true,
      textShown: this.#textStrip?.isShown() === true,
      ...(picture === undefined ? {} : { picture }),
    };
  }
}
