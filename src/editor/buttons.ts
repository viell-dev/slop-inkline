// The editor's buttons and keys: the table of its commands, which gives each
// button its place, its words, and its keys, and says what the button and the
// keys do; the icon from Obsidian's own set (Lucide) that each button has, and
// the setting that shows icons, text, or both; which buttons are pressed,
// which can be used, and which the tool chosen shows, from what the editor
// holds; and the quick start that Help shows, which names them. A plain
// module, so that unit tests can check it; controls.ts makes the buttons and
// keys from it, and editor.ts implements the commands.

import {
  brushWidths,
  legacyBrushWidths,
  nearestBrushWidth,
} from "./brushes.ts";
import { isShapeTool, type EditorTool, type ShapeSettings } from "./tools.ts";

/** What the editor's buttons show: an icon and text, an icon, or text. */
export type ButtonLabels = "both" | "icons" | "text";

/** Each choice, as the settings name it. */
export const buttonLabelNames: Readonly<Record<ButtonLabels, string>> = {
  both: "Icons and text",
  icons: "Icons only",
  text: "Text only",
};

/** Whether `value` is one of the choices. */
export function isButtonLabels(value: unknown): value is ButtonLabels {
  return value === "both" || value === "icons" || value === "text";
}

/**
 * What the editor's buttons and keys do, which the editor implements by
 * calling what holds each part of the editor. The controls call nothing else.
 */
export interface EditorCommands {
  /** Chooses `tool` in the tool column, as its button and key do. */
  selectTool(tool: EditorTool): void;
  /** Makes the shape chosen erase, or draw again. */
  toggleErase(): void;
  /** Makes a path being placed or adjusted ink, with the points it has. */
  finishPath(): void;
  toggleFill(): void;
  /** Sets the brush width of the tool chosen, in drawing pixels. */
  setSize(width: number): void;
  undo(): void;
  redo(): void;
  clear(): void;
  /** Moves the drawing up or down, by a pixel or with `byCell` a cell. */
  moveDrawing(direction: -1 | 1, byCell: boolean): void;
  toggleGuides(): void;
  toggleGrid(): void;
  /** Turns Snap on or off, which puts points on the grid while it shows. */
  toggleSnap(): void;
  toggleFlatEnds(): void;
  copy(): void;
  fit(): void;
  toggleZoom(): void;
  saveAndClose(): void;
  saveOnly(): void;
  saveAndNext(): void;
  help(): void;
  /** Opens the system's file dialog, for a picture to trace over. */
  choosePicture(): void;
  /** Traces over `file`, as chosen there. */
  trace(file: Blob): void;
  /** Switches Move picture on or off, choosing Trace. */
  toggleMove(): void;
  /** Opens or closes Make ink, choosing Trace. */
  toggleConvert(): void;
  removePicture(): void;
  /** Sets Make ink's threshold, as its slider moves. */
  setThreshold(value: number): void;
  toggleLight(): void;
  applyInk(): void;
  /** Closes Make ink, making no ink. */
  cancelInk(): void;
  /**
   * Ends a polygon or a path being placed where it is, or makes a path that
   * has ended ink, as Finish path does, for Enter on the drawing area; for an
   * Enter that `repeats` as it is held, takes it and does nothing. Returns
   * false, doing nothing, while none is being placed or the focus is
   * elsewhere, as on a button that Enter presses.
   */
  endShape(repeats: boolean): boolean;
  /**
   * What `name`, an arrow key or + or −, does while no picture is moving, with
   * Shift held or not. Returns whether it did anything.
   */
  arrowKey(name: PictureKey, shift: boolean): boolean;
  /** Whether Move picture is on, with a picture to move. */
  movingPicture(): boolean;
  /**
   * Whether + and − scale the picture: while Trace is chosen with a picture,
   * as its Scale up and Scale down are there.
   */
  scalingPicture(): boolean;
  /** Moves the picture a pixel, or with `byCell` a cell, each way asked. */
  nudgePicture(dx: -1 | 0 | 1, dy: -1 | 0 | 1, byCell: boolean): void;
  /** Scales the picture a step, `larger` or smaller, about its middle. */
  scalePictureStep(larger: boolean): void;
  /** Puts the focus back on the drawing area. */
  refocus(): void;
}

/** The keys that move and scale the picture, while Move picture is on. */
export type PictureKey =
  "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown" | "+" | "=" | "-";

/** A key, and the modifiers held with it, as Obsidian's `Scope` takes them. */
export interface Chord {
  readonly modifiers: readonly ("Mod" | "Shift")[];
  readonly key: string;
}

const chord = (key: string, ...modifiers: ("Mod" | "Shift")[]): Chord => ({
  modifiers,
  key,
});

/** How a tooltip and the guide write `chord`: P, Shift+G, or Mod+Shift+Z. */
export function keyText({ modifiers, key }: Chord): string {
  return [...modifiers, key.length === 1 ? key.toUpperCase() : key].join("+");
}

/**
 * Where the editor puts a button: in its header, beside the symbol's name;
 * in the general controls above the drawing, in one of their groups; in the
 * tool column beside the drawing; in the settings row of the tool chosen,
 * which starts with its name; or in Make ink's row, while Make ink is open.
 * The brush sizes' keys have no button of their own, as the settings row's
 * size field, its list, and its slider choose the size.
 */
export type ControlRow =
  "header" | "general" | "tools" | "settings" | "convert" | "keys";

/**
 * A group of buttons that stay together in their row: in the general
 * controls, what changes the drawing's history, what changes the view, and
 * what saves; and in Trace's row, what moves and scales the picture.
 */
export type ControlGroup = "history" | "view" | "save" | "picture";

/** One of the editor's buttons, with its keys and what both do. */
export interface Control {
  /** What `data-inkline-button`, {@link buttonIcons}, and the states call it. */
  readonly id: string;
  readonly row: ControlRow;
  /** The group it stays with in its row, if any. */
  readonly group?: ControlGroup;
  /** The tools whose settings row holds it, for a button in that row. */
  readonly tools?: readonly EditorTool[];
  /** What the button says. */
  readonly text: string;
  /** Its name in its tooltip, when that is not its text. */
  readonly label?: string;
  /** What it does, after its name in its tooltip. */
  readonly description?: string;
  /** Its keys, as the guide lists them; the tooltip shows the first. */
  readonly keys: readonly Chord[];
  /** Whether its keys work while a text field has the focus, as saving's do. */
  readonly anywhere?: true;
  /**
   * Whether its keys do more than the button, so that the controls give
   * each of them one handler of its own and do not register them as this
   * control's: the arrow keys also move the picture while Move picture is on
   * and a magnified view along the drawing, + and − scale the picture only
   * while Trace has one, and Enter also ends a shape being placed.
   */
  readonly keysApart?: true;
  /** What the editor needs to offer it, as only a new symbol's offers these. */
  readonly needs?: "copyFrom" | "next";
  /** Whether it is the one to press in its row, as Save and Apply are. */
  readonly cta?: true;
  /** What the button and the keys do, with Shift held or not. */
  readonly run: (editor: EditorCommands, shift: boolean) => void;
}

/** The shapes, whose settings rows hold the size and their own toggles. */
const shapes: readonly EditorTool[] = ["ellipse", "polygon", "path"];

/**
 * The widths that the keys 1 to 4 choose: those of the four sizes before the
 * scale, S, M, L, and XL, as the keys chose them, until #554 reviews the
 * editor's keys.
 */
const keyWidths: readonly number[] = legacyBrushWidths.map((width) =>
  nearestBrushWidth(width),
);

/**
 * The editor's buttons, in their order in each row, with their keys. A button
 * and its keys run the same command, so they cannot drift apart.
 */
export const controls: readonly Control[] = [
  {
    id: "help",
    row: "header",
    text: "Help",
    keys: [],
    run: (editor) => {
      editor.help();
    },
  },
  {
    id: "undo",
    row: "general",
    group: "history",
    text: "Undo",
    keys: [chord("z", "Mod")],
    run: (editor) => {
      editor.undo();
    },
  },
  {
    id: "redo",
    row: "general",
    group: "history",
    text: "Redo",
    keys: [chord("z", "Mod", "Shift"), chord("y", "Mod")],
    run: (editor) => {
      editor.redo();
    },
  },
  {
    id: "clear",
    row: "general",
    group: "history",
    text: "Clear",
    // A Mac's key labelled Delete sends Backspace.
    keys: [chord("Delete"), chord("Backspace")],
    run: (editor) => {
      editor.clear();
    },
  },
  {
    id: "copy",
    row: "general",
    group: "history",
    text: "Copy from",
    description: "start from a copy of another ink",
    keys: [chord("v")],
    needs: "copyFrom",
    run: (editor) => {
      editor.copy();
    },
  },
  {
    id: "guides",
    row: "general",
    group: "view",
    text: "Guides",
    keys: [chord("g")],
    run: (editor) => {
      editor.toggleGuides();
    },
  },
  {
    id: "grid",
    row: "general",
    group: "view",
    text: "Grid",
    description: "show a grid of dots as a guide, for Snap to put points on",
    keys: [chord("g", "Shift")],
    run: (editor) => {
      editor.toggleGrid();
    },
  },
  {
    id: "snap",
    row: "general",
    group: "view",
    text: "Snap",
    description:
      "with the grid on, put each point you place on the nearest dot: the ends of strokes, the corners of shapes, and the points and handles of paths; Move drags by whole grid cells",
    keys: [chord("s")],
    run: (editor) => {
      editor.toggleSnap();
    },
  },
  {
    id: "flat-ends",
    row: "general",
    group: "view",
    text: "Flat ends",
    description:
      "with Snap on, ends of strokes drawn with Draw or Erase, and of paths, that Snap puts on a row, coming in at 45° or steeper, stop flush with it, rather than rounding past it",
    keys: [chord("t")],
    run: (editor) => {
      editor.toggleFlatEnds();
    },
  },
  {
    id: "zoom",
    row: "general",
    group: "view",
    text: "Zoom",
    description:
      "a taller view of the drawing, up to twice as large, with twice as many grid cells each way; its scroll bar moves along it, and so do the wheel and the left and right arrow keys while Move picture is off",
    keys: [chord("z")],
    run: (editor) => {
      editor.toggleZoom();
    },
  },
  {
    id: "fit",
    row: "general",
    group: "view",
    text: "Fit",
    description:
      "center the drawing in the view, and out of Zoom show all of it if it is wider; the drawing itself stays as it is",
    keys: [chord("f")],
    run: (editor) => {
      editor.fit();
    },
  },
  {
    id: "save",
    row: "general",
    group: "save",
    text: "Save",
    keys: [chord("Enter", "Mod")],
    anywhere: true,
    cta: true,
    run: (editor) => {
      editor.saveAndClose();
    },
  },
  {
    id: "next",
    row: "general",
    group: "save",
    text: "Next",
    description: "save this ink and start a new one",
    keys: [chord("Enter", "Mod", "Shift")],
    anywhere: true,
    needs: "next",
    run: (editor) => {
      editor.saveAndNext();
    },
  },
  {
    id: "move",
    row: "tools",
    text: "Move",
    description:
      "drag the whole drawing anywhere, with Shift only across or only up and down, or move it with Up and Down or the up and down arrow keys",
    keys: [],
    run: (editor) => {
      editor.selectTool("move");
    },
  },
  {
    id: "draw",
    row: "tools",
    text: "Draw",
    description: "add ink freehand",
    keys: [chord("p")],
    run: (editor) => {
      editor.selectTool("draw");
    },
  },
  {
    id: "erase",
    row: "tools",
    text: "Erase",
    description: "take ink away freehand",
    keys: [chord("e")],
    run: (editor) => {
      editor.selectTool("erase");
    },
  },
  {
    id: "ellipse",
    row: "tools",
    text: "Ellipse",
    description:
      "drag across a box to draw an ellipse; hold Shift for a circle",
    keys: [chord("o")],
    run: (editor) => {
      editor.selectTool("ellipse");
    },
  },
  {
    id: "polygon",
    row: "tools",
    text: "Polygon",
    description:
      "click each corner of a shape with straight sides; click the first corner again to close it, or the last to end it",
    keys: [chord("y")],
    run: (editor) => {
      editor.selectTool("polygon");
    },
  },
  {
    id: "path",
    row: "tools",
    text: "Path",
    description:
      "place a curve by its points: click for a corner, or drag for a smooth point and its handles; drag a point or a handle's end to move it; click the first point to close the path, or the last to end it, and Finish path applies it to the drawing",
    keys: [chord("a")],
    run: (editor) => {
      editor.selectTool("path");
    },
  },
  {
    id: "trace",
    row: "tools",
    text: "Trace",
    description:
      "choose a picture to trace over, move and scale it, or make ink of it",
    keys: [],
    run: (editor) => {
      editor.selectTool("trace");
    },
  },
  {
    id: "move-up",
    row: "settings",
    tools: ["move"],
    text: "Up",
    description:
      "move the whole drawing up a pixel, or with Shift a grid cell's width",
    keys: [chord("ArrowUp")],
    keysApart: true,
    run: (editor, shift) => {
      editor.moveDrawing(-1, shift);
    },
  },
  {
    id: "move-down",
    row: "settings",
    tools: ["move"],
    text: "Down",
    description:
      "move the whole drawing down a pixel, or with Shift a grid cell's width",
    keys: [chord("ArrowDown")],
    keysApart: true,
    run: (editor, shift) => {
      editor.moveDrawing(1, shift);
    },
  },
  {
    id: "erasing",
    row: "settings",
    tools: shapes,
    text: "Toggle erase",
    description:
      "while on, this shape takes ink away rather than adding it; each shape keeps its own",
    keys: [],
    run: (editor) => {
      editor.toggleErase();
    },
  },
  {
    id: "fill",
    row: "settings",
    tools: shapes,
    text: "Toggle fill",
    description:
      "while on, this shape is drawn solid: an ellipse, and a polygon or path closed on its first point; each shape keeps its own, and it doesn't fill what is already drawn",
    keys: [chord("b")],
    run: (editor) => {
      editor.toggleFill();
    },
  },
  {
    id: "finish",
    row: "settings",
    tools: ["path"],
    text: "Finish path",
    description:
      "apply the path to the drawing, whether it has ended or is still being placed; Enter first ends a path being placed, for adjusting",
    keys: [chord("Enter")],
    keysApart: true,
    run: (editor) => {
      editor.finishPath();
    },
  },
  {
    id: "choose",
    row: "settings",
    tools: ["trace"],
    text: "Choose picture…",
    description: "open a picture file to trace over",
    keys: [],
    run: (editor) => {
      editor.choosePicture();
    },
  },
  {
    id: "move-picture",
    row: "settings",
    group: "picture",
    tools: ["trace"],
    text: "Move picture",
    description:
      "drag the picture or use the arrow keys; the wheel scales it about its middle",
    keys: [chord("m")],
    run: (editor) => {
      editor.toggleMove();
    },
  },
  {
    id: "picture-larger",
    row: "settings",
    group: "picture",
    tools: ["trace"],
    text: "Scale up",
    description: "make the picture a step larger, about its middle",
    keys: [chord("+")],
    keysApart: true,
    run: (editor) => {
      editor.scalePictureStep(true);
    },
  },
  {
    id: "picture-smaller",
    row: "settings",
    group: "picture",
    tools: ["trace"],
    text: "Scale down",
    description: "make the picture a step smaller, about its middle",
    keys: [chord("-")],
    keysApart: true,
    run: (editor) => {
      editor.scalePictureStep(false);
    },
  },
  {
    id: "ink",
    row: "settings",
    tools: ["trace"],
    text: "Make ink",
    description: "convert the picture's marks into editable ink in the drawing",
    keys: [chord("i")],
    run: (editor) => {
      editor.toggleConvert();
    },
  },
  {
    id: "remove",
    row: "settings",
    tools: ["trace"],
    text: "Remove picture",
    keys: [],
    run: (editor) => {
      editor.removePicture();
    },
  },
  {
    id: "light",
    row: "convert",
    text: "Light ink",
    description: "the ink is lighter than the ground around it",
    keys: [],
    run: (editor) => {
      editor.toggleLight();
    },
  },
  {
    id: "apply",
    row: "convert",
    text: "Apply",
    keys: [],
    cta: true,
    run: (editor) => {
      editor.applyInk();
    },
  },
  {
    id: "cancel",
    row: "convert",
    text: "Cancel",
    keys: [],
    run: (editor) => {
      editor.cancelInk();
    },
  },
  ...keyWidths.map((width, index): Control => ({
    id: `size-${String(index)}`,
    row: "keys",
    text: String(width),
    label: `Brush size ${String(width)}`,
    keys: [chord(String(index + 1))],
    run: (editor) => {
      editor.setSize(width);
    },
  })),
];

/**
 * The icon that a custom dotted line is registered under, for Guides, as
 * Obsidian's set has no horizontal dotted line; controls.ts registers it.
 */
export const guidesIcon = "inkline-dotted-line";

/**
 * The icon of each button that has one, by the button's id. The row that Make
 * ink opens keeps its words, as its buttons answer a question while it is
 * open, as a dialog's do.
 */
export const buttonIcons: Readonly<Record<string, string>> = {
  help: "circle-help",
  undo: "undo-2",
  redo: "redo-2",
  clear: "trash-2",
  copy: "copy",
  guides: guidesIcon,
  grid: "grip",
  snap: "magnet",
  "flat-ends": "scissors-line-dashed",
  zoom: "zoom-in",
  fit: "scan",
  save: "save",
  next: "arrow-right",
  move: "mouse-pointer-2",
  draw: "pencil",
  erase: "eraser",
  ellipse: "circle",
  polygon: "pentagon",
  path: "pen-tool",
  trace: "image",
  "move-up": "arrow-up",
  "move-down": "arrow-down",
  erasing: "eraser",
  fill: "paint-bucket",
  finish: "check",
  choose: "image-plus",
  "move-picture": "move",
  "picture-larger": "plus",
  "picture-smaller": "minus",
  ink: "droplet",
  remove: "image-minus",
};

/**
 * The buttons that show their icon alone under every choice: Help, a square
 * beside Obsidian's close button in the header, as the owner asked (#641).
 */
const iconAlways: ReadonlySet<string> = new Set(["help"]);

/**
 * What a button shows under `labels`: the icon, if it has one and the choice
 * shows icons, and the text, unless the choice shows icons only and it has
 * one. A button without an icon shows its text under every choice, and one
 * of {@link iconAlways} its icon alone.
 */
export function buttonFace(
  id: string,
  labels: ButtonLabels,
): { readonly icon: string | undefined; readonly text: boolean } {
  if (iconAlways.has(id)) return { icon: buttonIcons[id], text: false };
  const icon = labels === "text" ? undefined : buttonIcons[id];
  return { icon, text: icon === undefined || labels === "both" };
}

/** The name that starts the settings row of `tool`, as its button says. */
export function toolName(tool: EditorTool): string {
  return controls.find(({ id }) => id === tool)?.text ?? tool;
}

/** What the picture's hint says, by what is done with the picture. */
export const pictureHints = {
  none: "Paste, drop, or choose a picture to trace over it.",
  tracing: "Tracing over a picture, which is not saved.",
  making: "Making ink of the picture: set the threshold, then Apply.",
} as const;

/** What the hint says while Move is chosen. */
export const moveHint =
  "Drag to move the whole drawing, with Shift in one direction only, or use Up and Down or the up and down arrow keys, with Shift by grid cells.";

/** What the editor holds that its buttons show, for {@link buttonStates}. */
export interface ButtonInputs {
  /** The tool chosen in the tool column. */
  readonly tool: EditorTool;
  /** Each shape's own toggles. */
  readonly shapes: ShapeSettings;
  /** Whether dragging moves the picture to trace over, rather than drawing. */
  readonly moving: boolean;
  /** Whether there is a picture to trace over. */
  readonly picture: boolean;
  /** Make ink, while its row is open, and while Apply makes the ink. */
  readonly converting:
    { readonly threshold: number; readonly light: boolean } | undefined;
  /**
   * Whether Make ink is open, or will be once the pointer is let go, as its
   * button shows; its row shows while it is open, as `converting` says.
   */
  readonly inkOpen: boolean;
  readonly applying: boolean;
  readonly guides: boolean;
  /** Whether the grid shows. */
  readonly grid: boolean;
  /** Whether Snap is on, which puts points on the grid while it shows. */
  readonly snap: boolean;
  /** Whether strokes drawn now can end flat, and whether they do. */
  readonly canEndFlat: boolean;
  readonly flatEnds: boolean;
  /** Whether the view is magnified, or will be once the pointer is let go. */
  readonly zoomed: boolean;
  /**
   * The brush width of the tool chosen, in drawing pixels, or undefined for
   * one that draws nothing.
   */
  readonly width: number | undefined;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Whether a polygon or a path is being placed, or a path adjusted. */
  readonly placing: boolean;
  /** Whether a path is being placed, or has ended and waits to be ink. */
  readonly placingPath: boolean;
  /** Whether the drawing holds no stroke and no base layer. */
  readonly empty: boolean;
  readonly saving: boolean;
}

/** What {@link buttonStates} says the editor's buttons show. */
export interface ButtonStates {
  /** Each switch's button, by id, and whether it is pressed. */
  readonly pressed: Readonly<Record<string, boolean>>;
  /** Each button that can be turned off, by id, and whether it is. */
  readonly disabled: Readonly<Record<string, boolean>>;
  /**
   * Each button of the settings rows, by id, and `size` for the brush size,
   * and whether the settings row of the tool chosen shows it.
   */
  readonly shown: Readonly<Record<string, boolean>>;
  /** The tool chosen, whose name starts the settings row. */
  readonly tool: EditorTool;
  /** The brush width that the size shows while it shows. */
  readonly width: number | undefined;
  /** Whether the row that makes ink of the picture shows. */
  readonly convertBar: boolean;
  /** What its threshold reads while it shows. */
  readonly threshold: number | undefined;
  /** What the quiet hint below the drawing says, while nothing else is. */
  readonly hint: string;
}

/**
 * Which of the editor's buttons are pressed, which are turned off, and which
 * of the settings rows' show, from what it holds: one tool is pressed, the
 * one chosen, and its row shows its own settings, which for a shape are its
 * toggles; Snap is for the grid while it shows, and Flat ends for strokes
 * that can end flat; Finish path is for a path being placed or adjusted; the
 * picture's buttons need a picture; Undo is on while there is a step or a
 * corner to take back; Up and Down need something to move, and not while
 * making ink; and Save and Next wait for a save. The hint says what the tool is for, or what is done with the picture.
 */
export function buttonStates(state: ButtonInputs): ButtonStates {
  const { tool, converting } = state;
  const making = converting !== undefined;
  const toggles = isShapeTool(tool) ? state.shapes[tool] : undefined;
  const pressed: Record<string, boolean> = {
    erasing: toggles?.erase === true,
    fill: toggles?.fill === true,
    "move-picture": state.moving,
    ink: state.inkOpen,
    light: converting?.light === true,
    guides: state.guides,
    grid: state.grid,
    snap: state.grid && state.snap,
    "flat-ends": state.canEndFlat && state.flatEnds,
    zoom: state.zoomed,
  };
  const shown: Record<string, boolean> = {
    size: state.width !== undefined,
  };
  for (const control of controls) {
    if (control.row === "tools") pressed[control.id] = control.id === tool;
    if (control.tools !== undefined) {
      shown[control.id] = control.tools.includes(tool);
    }
  }
  const still = making || state.empty;
  const noPicture = !state.picture;
  return {
    pressed,
    disabled: {
      finish: !state.placingPath,
      "move-picture": noPicture,
      "picture-larger": noPicture,
      "picture-smaller": noPicture,
      remove: noPicture,
      ink: noPicture,
      apply: state.applying,
      snap: !state.grid,
      "flat-ends": !state.canEndFlat,
      undo: !state.canUndo && !state.placing,
      redo: !state.canRedo,
      "move-up": still,
      "move-down": still,
      save: state.saving,
      next: state.saving,
    },
    shown,
    tool,
    width: state.width,
    convertBar: making,
    threshold: converting?.threshold,
    hint: making
      ? pictureHints.making
      : tool === "move"
        ? moveHint
        : state.picture
          ? pictureHints.tracing
          : tool === "trace"
            ? pictureHints.none
            : "",
  };
}

/**
 * What Help says: how to draw, with the buttons' keys as {@link controls}
 * gives them, and what each guide means.
 */
export const quickStart = {
  title: "Drawing quick start",
  intro:
    "Draw a symbol once, save it as an ink, and reuse that ink in your notes. The preview below the drawing shows the symbol at its size beside text.",
  steps: [
    "Choose a tool in the column beside the drawing: the row above the drawing starts with its name and holds its settings. Draw (P) adds ink, and Erase (E) takes it away, freehand.",
    `Size is the brush's width in drawing pixels, from ${String(brushWidths[0])} to ${String(brushWidths.at(-1))}: type it, choose it from the list, or move the slider beside it, and the keys 1 to 4 choose ${keyWidths.slice(0, -1).join(", ")}, and ${String(keyWidths.at(-1))}. A typed width goes to the nearest size, the larger of two as near. Every tool uses the same size, unless Shared brush size is off in the settings: then each tool keeps its own. A change to that setting applies from the next editor you open. Sizes last until you close the editor, including through Next. The circle shows the brush's diameter.`,
    "Ellipse (O) draws an ellipse: drag across the box it fills, and hold Shift for a circle. Each shape has its own Toggle erase, which makes it take ink away rather than add it, and its own Toggle fill. A shape that erases is tinted until it is done.",
    "Polygon (Y) draws a shape with straight sides and sharp corners: click each corner, then click the first corner again to close it, or the last corner, or press Enter, to leave it open. Undo takes back a corner, and Esc drops the shape, which Undo then brings back. Choosing another tool ends it where it is.",
    "Path (A) places a curve by its points, as a stroke would follow it: click for a corner, or press and drag for a smooth point, whose handle follows the pointer and sets the curve's direction there. Drag any point or handle's end to move it; a handle dragged back onto its point leaves a corner. Click the first point to close the path, or the last point, or press Enter, to leave it open. It then waits for you to adjust its points and handles, with no curve following the pointer and nothing else drawn, until you apply it to the drawing with Finish path or by pressing Enter again. Finish path also works while you place it. Undo takes back the last point, move, or ending, and Esc drops the path, which Undo then brings back. An unfinished path counts as unsaved work. Closing the editor asks about it, and the draft records how it would affect the drawing. Once applied, it is like any other stroke.",
    "Toggle fill (B) is a switch in a shape's row, not a tool to click a shape with: while it is on, that shape, an ellipse or a closed polygon or path, is drawn solid, with its line at the brush size as without fill and everything inside it filled. A shape that draws makes a solid shape, and one that erases a hole of its shape.",
    "Hold Shift while you drag to keep to a straight line with Draw and Erase, to a circle with Ellipse, and to one direction with Move.",
    "Grid (Shift+G) shows dots as a guide. Its rows pass through each guide line the settings choose, and divide the space between lines evenly; the settings also set how many cells span the x-height. Snap (S), with the grid on, puts each point you place on the nearest dot: the start and end of a stroke, the end of a straight line, the corners of an ellipse's box and of a polygon, and the points and handles of a path. A circle drawn with Shift is as wide as its box's longer side, so its far corner can miss the dots where the cells aren't square. It is off until you turn it on, and hiding the grid pauses it.",
    "Flat ends (T), with Snap on, stops an end of a stroke drawn with Draw or Erase, or of a path, that Snap put on a row flush with that row, rather than rounding past it, if it comes in at 45° or steeper; one running along the row stays round. It is off until you turn it on, and ellipses and polygons are never cut.",
    "Undo (Mod+Z) and Redo (Mod+Shift+Z) step through changes. Clear removes the drawing, with a polygon or path you are placing, and one Undo brings back all of it.",
    "Move lets you drag the whole drawing anywhere in the drawing area, only across or only up and down with Shift held, and by whole grid cells with Snap on; Esc puts it back before you let go, and one Undo takes back a drag. Its Up and Down move the drawing a pixel at a time, or a grid cell's width with Shift, as to sit a shape on a line; the up and down arrow keys do the same with any tool. One Undo takes back moves made in a row. While some of the drawing is in the drawing area, only up and down change the saved ink: a save crops to the drawing, wherever it is across.",
    "Zoom (Z) shows the drawing up to twice as large in a taller view, for fine detail; the scroll bar below it, which shows where the view is while the drawing reaches past it, moves along it, and so do the wheel and the left and right arrow keys while Move picture is off: with it on, they move and scale the picture. Fit (F) centers the drawing. Pressed while you draw, Zoom and Fit wait until you let go, so that what you draw ends where it shows, and moving along carries what you draw with the view. While zoomed, the grid has twice as many cells each way, and keeps every point of the usual grid. Saved inks stay the same size in notes.",
    "Paste or drop a picture to trace, or choose one in Trace's row (Choose picture…). It comes at its own size, scaled down only to fit the drawing area, and an ink's own image lies over the strokes it shows. Move picture (M) positions it; the wheel, or Scale up (+) and Scale down (-), scale it about its middle in small steps. Make ink (I) converts the visible picture into editable ink. The picture stays in view while you draw over it with the other tools; it is not saved itself.",
    "Name the ink, then Save (Mod+Enter). For a new ink, Next (Mod+Shift+Enter) saves it and starts another. Mod is Ctrl on Windows/Linux, Cmd on macOS.",
    "Readings and translations, beside the name, say how the symbol is read and what it means, one per line, the main one first. Saving keeps them with the ink, and you can use them to find the ink in the lists. The library changes them without opening the editor.",
    "Saving a changed ink that your notes use more than once first asks whether to Replace it everywhere. For a variant, start a new ink with Copy from instead.",
  ],
  guidesTitle: "What the guides mean",
  guidesIntro:
    "The horizontal guides follow your note font, from top to bottom, each in its own color; a font may put some at the same height or outside the drawing area. Toggle them together with the guide button or its shortcut; the plugin's settings choose which lines show.",
  guides: [
    "Ascender (purple): the font's upper extent.",
    "Cap height (blue): the top of a capital such as H.",
    "x-height (green): the top of a lowercase letter such as x.",
    "Baseline (orange, solid): where letters sit.",
    "Descender (pink): the font's lower extent, for parts below the baseline.",
    "Vertical dashed lines: the saved image's left and right edges, including spacing. They follow the ink as you draw.",
  ],
} as const;
