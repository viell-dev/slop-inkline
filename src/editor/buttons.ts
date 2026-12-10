// The editor's buttons and keys: the table of its commands, which gives each
// button its place, its words, and its keys, and says what the button and the
// keys do; the icon from Obsidian's own set (Lucide) that each button has, and
// the setting that shows icons, text, or both; which buttons are pressed,
// which can be used, and which the tool chosen shows, from what the editor
// holds; and the quick start that Help shows, which names them. A plain
// module, so that unit tests can check it; controls.ts makes the buttons and
// keys from it, and editor.ts implements the commands.

import {
  editorTools,
  isShapeTool,
  type EditorTool,
  type ShapeSettings,
} from "./tools.ts";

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
  /** Sets the next width on the scale, `thicker` or thinner. */
  stepSize(thicker: boolean): void;
  undo(): void;
  redo(): void;
  clear(): void;
  /**
   * Takes back the last corner of a polygon, or the last step of a path,
   * being placed, as Undo does then; otherwise says how to clear.
   */
  takeBack(): void;
  /**
   * Moves the whole drawing a step each way asked: a pixel, or a grid cell's
   * width while Snap puts points on the grid shown.
   */
  moveDrawing(dx: -1 | 0 | 1, dy: -1 | 0 | 1): void;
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
   * What `name`, an arrow key, does while no picture is moving, with Shift
   * held or not: it moves the drawing as Move's buttons do, or a magnified
   * view along the drawing. Returns whether it did anything.
   */
  arrowKey(name: ArrowKey, shift: boolean): boolean;
  /** Whether Move picture is on, with a picture to move. */
  movingPicture(): boolean;
  /** The tool chosen, which decides what a key of {@link Control.keysFor} does. */
  chosenTool(): EditorTool;
  /**
   * Moves the picture a step each way asked, as Move moves the drawing: a
   * pixel, or a grid cell's width while Snap puts points on the grid shown.
   */
  nudgePicture(dx: -1 | 0 | 1, dy: -1 | 0 | 1): void;
  /** Scales the picture a step, `larger` or smaller, about its middle. */
  scalePictureStep(larger: boolean): void;
  /** Puts the focus back on the drawing area. */
  refocus(): void;
}

/** The arrow keys, which move the drawing, a magnified view, or the picture. */
export type ArrowKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

/** A key, and the modifiers held with it, as the editor's table has them. */
export interface Chord {
  readonly modifiers: readonly ("Mod" | "Shift")[];
  readonly key: string;
}

const chord = (key: string, ...modifiers: ("Mod" | "Shift")[]): Chord => ({
  modifiers,
  key,
});

/** Keys with context-sensitive handlers in EditorControls.registerKeys. */
export const contextualKeys = {
  finish: "Enter",
  moveUp: "ArrowUp",
  moveDown: "ArrowDown",
  moveLeft: "ArrowLeft",
  moveRight: "ArrowRight",
} as const;

/** How a key is written, where its name is not the key itself. */
const keyNames: Readonly<Record<string, string>> = {
  // As Obsidian writes them in its hotkeys, and the lists in their hints.
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
};

/**
 * How a tooltip, Help, and the guide write `chord`: P, Shift+G, ↑, or
 * Ctrl+Shift+Z, with Mod named as the keyboard of the system names it,
 * Cmd on macOS (`mac`) and Ctrl elsewhere. The guide, for every system,
 * writes Ctrl.
 */
export function keyText({ modifiers, key }: Chord, mac: boolean): string {
  const held = modifiers.map((modifier) =>
    modifier === "Mod" ? (mac ? "Cmd" : "Ctrl") : modifier,
  );
  const name = Object.hasOwn(keyNames, key)
    ? keyNames[key]
    : key.length === 1
      ? key.toUpperCase()
      : key;
  return [...held, name].join("+");
}

/**
 * A chord as the editor gives it to Obsidian's scope, with the modifiers the
 * scope names, and whether it matches only the key that types `key`.
 */
export interface ScopeChord {
  readonly modifiers: readonly ("Mod" | "Shift" | "Ctrl" | "Alt")[];
  readonly key: string;
  /**
   * Whether the chord is for the sign that the key types, and not for a key
   * whose key code Obsidian also names so, as `EditorControls.registerKeys`
   * says.
   */
  readonly typed?: true;
}

/**
 * The chords that the editor gives Obsidian's scope for `chord`, which match
 * the key on every layout that has it, as `EditorControls.registerKeys` says:
 * a letter as a capital, the name of its key code; and a sign pressed alone,
 * by the sign typed, with whatever a layout holds to type it: nothing,
 * Shift, or Alt Gr, which is Ctrl and Alt on Windows (and on Linux, where
 * it is neither, the sign alone matches), or Option, which is Alt, on macOS
 * (`mac`), each also with Shift; and + also as =, the same key without
 * Shift on an English layout.
 */
export function scopeChords(
  { modifiers, key }: Chord,
  mac: boolean,
): ScopeChord[] {
  if (/^[a-z0-9]$/i.test(key)) {
    return [{ modifiers, key: key.toUpperCase() }];
  }
  if (key.length > 1 || modifiers.length > 0) return [{ modifiers, key }];
  const altGr: ScopeChord["modifiers"] = mac ? ["Alt"] : ["Ctrl", "Alt"];
  const helds: readonly ScopeChord["modifiers"][] = [
    [],
    ["Shift"],
    altGr,
    [...altGr, "Shift"],
  ];
  return (key === "+" ? ["+", "="] : [key]).flatMap((typed) =>
    helds.map((held) => ({ modifiers: held, key: typed, typed: true })),
  );
}

/**
 * Where the editor puts a button: in its header, beside the symbol's name;
 * in the general controls above the drawing, in one of their groups; in the
 * tool column beside the drawing; in the settings row of the tool chosen,
 * which starts with its name; in the row of arrows below Trace's settings,
 * while Move picture is on; or in Make ink's row, while Make ink is open.
 * The keys row has shortcuts with no button of their own.
 */
export type ControlRow =
  "header" | "general" | "tools" | "settings" | "arrows" | "convert" | "keys";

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
   * The tools while which its keys work, for keys that another control has
   * while other tools are chosen: + and − scale the picture in Trace, and set
   * the brush's width elsewhere. Its keys work whatever the tool without it.
   */
  readonly keysFor?: readonly EditorTool[];
  /**
   * Whether its keys do more than the button, so that the controls give
   * each of them one handler of its own and do not register them as this
   * control's: the arrow keys move the drawing, or the picture while Move
   * picture is on, or a magnified view along the drawing, + and − scale the
   * picture only while Trace has one, and Enter also ends a shape being
   * placed.
   */
  readonly keysApart?: true;
  /** What the editor needs to offer it, as only a new symbol's offers these. */
  readonly needs?: "copyFrom" | "next";
  /** Whether it is the one to press in its row, as Save and Apply are. */
  readonly cta?: true;
  /** What the button and its keys do. */
  readonly run: (editor: EditorCommands) => void;
}

/** The shapes, whose settings rows hold the size and their own toggles. */
const shapes: readonly EditorTool[] = ["ellipse", "polygon", "path"];

/**
 * The tools but Trace, where + and − scale the picture rather than set the
 * brush's width; Move says that it has no brush.
 */
const sizing: readonly EditorTool[] = editorTools.filter(
  (tool) => tool !== "trace",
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
    keys: [chord("?")],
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
    // With Mod, as Delete alone takes back a point being placed; a Mac's key
    // labelled Delete sends Backspace.
    keys: [chord("Delete", "Mod"), chord("Backspace", "Mod")],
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
    keys: [chord("c")],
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
    keys: [chord("g", "Shift")],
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
    keys: [chord("g")],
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
      "with the grid on, put each point you place on the nearest dot: the ends of strokes, the corners of shapes, and the points and handles of paths; Move and Move picture, dragged or with their arrows, go by whole grid cells",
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
    keys: [chord("f")],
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
      "a taller view of the drawing, up to twice as large, with twice as many grid cells each way; its scroll bar and the wheel move along it, and so do the left and right arrow keys with a tool other than Move while Move picture is off",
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
    keys: [chord("f", "Shift")],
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
      "drag the whole drawing anywhere, or move it with Up, Down, Left, and Right or the arrow keys; with Snap on, it goes by whole grid cells",
    keys: [chord("v")],
    run: (editor) => {
      editor.selectTool("move");
    },
  },
  {
    id: "draw",
    row: "tools",
    text: "Draw",
    description: "add ink freehand",
    keys: [chord("d")],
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
    keys: [chord("l")],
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
    keys: [chord("p")],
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
    keys: [chord("t")],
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
      "move the whole drawing up a pixel, or a grid cell's width with Snap on",
    keys: [chord(contextualKeys.moveUp)],
    keysApart: true,
    run: (editor) => {
      editor.moveDrawing(0, -1);
    },
  },
  {
    id: "move-down",
    row: "settings",
    tools: ["move"],
    text: "Down",
    description:
      "move the whole drawing down a pixel, or a grid cell's width with Snap on",
    keys: [chord(contextualKeys.moveDown)],
    keysApart: true,
    run: (editor) => {
      editor.moveDrawing(0, 1);
    },
  },
  {
    id: "move-left",
    row: "settings",
    tools: ["move"],
    text: "Left",
    description:
      "move the whole drawing left a pixel, or a grid cell's width with Snap on; a save crops the drawing across, so a move by whole pixels leaves the saved ink as it was",
    keys: [chord(contextualKeys.moveLeft)],
    keysApart: true,
    run: (editor) => {
      editor.moveDrawing(-1, 0);
    },
  },
  {
    id: "move-right",
    row: "settings",
    tools: ["move"],
    text: "Right",
    description:
      "move the whole drawing right a pixel, or a grid cell's width with Snap on; a save crops the drawing across, so a move by whole pixels leaves the saved ink as it was",
    keys: [chord(contextualKeys.moveRight)],
    keysApart: true,
    run: (editor) => {
      editor.moveDrawing(1, 0);
    },
  },
  {
    id: "erasing",
    row: "settings",
    tools: shapes,
    text: "Toggle erase",
    description:
      "while on, this shape takes ink away rather than adding it; each shape keeps its own",
    keys: [chord("e", "Shift")],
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
    keys: [chord("b", "Shift")],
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
    keys: [chord(contextualKeys.finish)],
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
      "drag the picture, or move it with the arrows in the row below or the arrow keys, by whole grid cells with Snap on; the wheel scales it about its middle",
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
    keysFor: ["trace"],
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
    keysFor: ["trace"],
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
    id: "picture-up",
    row: "arrows",
    text: "Up",
    description:
      "move the picture up a pixel, or a grid cell's width with Snap on",
    keys: [chord(contextualKeys.moveUp)],
    keysApart: true,
    run: (editor) => {
      editor.nudgePicture(0, -1);
    },
  },
  {
    id: "picture-down",
    row: "arrows",
    text: "Down",
    description:
      "move the picture down a pixel, or a grid cell's width with Snap on",
    keys: [chord(contextualKeys.moveDown)],
    keysApart: true,
    run: (editor) => {
      editor.nudgePicture(0, 1);
    },
  },
  {
    id: "picture-left",
    row: "arrows",
    text: "Left",
    description:
      "move the picture left a pixel, or a grid cell's width with Snap on",
    keys: [chord(contextualKeys.moveLeft)],
    keysApart: true,
    run: (editor) => {
      editor.nudgePicture(-1, 0);
    },
  },
  {
    id: "picture-right",
    row: "arrows",
    text: "Right",
    description:
      "move the picture right a pixel, or a grid cell's width with Snap on",
    keys: [chord(contextualKeys.moveRight)],
    keysApart: true,
    run: (editor) => {
      editor.nudgePicture(1, 0);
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
  {
    id: "save-only",
    row: "keys",
    text: "Save and keep drawing",
    keys: [chord("s", "Mod")],
    anywhere: true,
    run: (editor) => {
      editor.saveOnly();
    },
  },
  {
    id: "thinner",
    row: "keys",
    text: "Thinner",
    description: "the next brush width down the scale",
    keys: [chord("-"), chord("[")],
    keysFor: sizing,
    run: (editor) => {
      editor.stepSize(false);
    },
  },
  {
    id: "thicker",
    row: "keys",
    text: "Thicker",
    description: "the next brush width up the scale",
    keys: [chord("+"), chord("]")],
    keysFor: sizing,
    run: (editor) => {
      editor.stepSize(true);
    },
  },
  {
    id: "take-back",
    row: "keys",
    text: "Take back",
    description:
      "the last corner of a polygon, or the last point of a path, being placed",
    keys: [chord("Delete"), chord("Backspace")],
    run: (editor) => {
      editor.takeBack();
    },
  },
];

/**
 * The icon that a custom dotted line is registered under, for Guides, as
 * Obsidian's set has no horizontal dotted line; controls.ts registers it.
 */
export const guidesIcon = "inkline-dotted-line";

/**
 * The icon of each button that has one, by the button's id: a control's, or
 * `readings` for the header's Readings and translations, which text-toggle.ts
 * makes. The row that Make ink opens keeps its words, as its buttons answer a
 * question while it is open, as a dialog's do.
 */
export const buttonIcons: Readonly<Record<string, string>> = {
  readings: "languages",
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
  "move-left": "arrow-left",
  "move-right": "arrow-right",
  erasing: "eraser",
  fill: "paint-bucket",
  finish: "check",
  choose: "image-plus",
  "move-picture": "move",
  "picture-larger": "plus",
  "picture-smaller": "minus",
  ink: "droplet",
  remove: "image-minus",
  "picture-up": "arrow-up",
  "picture-down": "arrow-down",
  "picture-left": "arrow-left",
  "picture-right": "arrow-right",
};

/**
 * The buttons that show their icon alone under every choice: Help, a square
 * beside Obsidian's close button in the header, as the owner asked (#641).
 */
const iconAlways: ReadonlySet<string> = new Set(["help"]);

/** What a button shows: its icon's name, if it shows one, and its text. */
export interface ButtonFace {
  readonly icon: string | undefined;
  readonly text: boolean;
}

/**
 * What a button shows under `labels`: the icon, if it has one and the choice
 * shows icons, and the text, unless the choice shows icons only and it has
 * one. A button without an icon shows its text under every choice, and one
 * of {@link iconAlways} its icon alone.
 */
export function buttonFace(id: string, labels: ButtonLabels): ButtonFace {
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
  "Drag to move the whole drawing, or use its arrow buttons or the arrow keys, by grid cells with Snap on.";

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

/**
 * Whether each row above the drawing area that shows only at times does:
 * opening or closing one moves the drawing area.
 */
export interface RowsShown {
  /** Whether the row of the picture's arrows shows, while it can move. */
  readonly arrowsRow: boolean;
  /** Whether the row that makes ink of the picture shows. */
  readonly convertBar: boolean;
}

/** What {@link buttonStates} says the editor's buttons show. */
export interface ButtonStates extends RowsShown {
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
  /** What Make ink's threshold reads while it shows. */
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
 * corner to take back; Move's arrows need something to move, and not while
 * making ink; the picture's arrows show while Move picture is on in Trace;
 * and Save and Next wait for a save. The hint says what the tool is for, or
 * what is done with the picture.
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
      "move-left": still,
      "move-right": still,
      save: state.saving,
      next: state.saving,
    },
    shown,
    tool,
    width: state.width,
    arrowsRow: tool === "trace" && state.moving && state.picture,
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

/** A row in the quick start can explain a tool or group related controls. */
interface HelpEntry {
  readonly title?: string;
  readonly actions?: readonly Control[];
  readonly description?: string;
}

interface HelpSection {
  readonly heading: string;
  readonly entries: readonly HelpEntry[];
}

/** Get each action's current label and shortcuts from the controls table. */
function helpActions(...ids: string[]): Control[] {
  return ids.map((id) => {
    const control = controls.find((candidate) => candidate.id === id);
    if (control === undefined) throw new Error(`Unknown Help action: ${id}`);
    return control;
  });
}

/** The quick reference shown while a drawing is open. */
export const quickStart: {
  readonly title: string;
  readonly intro: string;
  readonly guideUrl: string;
  readonly sections: readonly HelpSection[];
} = {
  title: "Drawing quick start",
  intro: "Draw a symbol once, save it as an ink, and reuse it in your notes.",
  guideUrl: "https://viell-dev.github.io/slop-inkline/",
  sections: [
    {
      heading: "Draw and erase",
      entries: [
        {
          actions: helpActions("draw", "erase"),
          description:
            "Drag to add or remove ink. Hold Shift for straight lines.",
        },
        { actions: helpActions("undo", "redo") },
        {
          actions: helpActions("clear"),
          description: "Clear the drawing. Undo brings it back.",
        },
        {
          actions: helpActions("copy"),
          description: "Start a new ink from a copy of an existing one.",
        },
      ],
    },
    {
      heading: "Draw shapes",
      entries: [
        {
          actions: helpActions("ellipse"),
          description: "Drag from corner to corner. Hold Shift for a circle.",
        },
        {
          actions: helpActions("polygon"),
          description:
            "Click each corner. Click the first corner again to close the shape or the last to leave it open.",
        },
        {
          actions: helpActions("path"),
          description:
            "Click for a corner or drag for a smooth point. Click the first point to close the path or the last to leave it open, then adjust points and handles.",
        },
        {
          actions: helpActions("finish"),
          description:
            "Apply the path to the drawing. The shortcut first ends a polygon or path you’re still placing.",
        },
        {
          actions: helpActions("take-back"),
          description:
            "Take back the last corner or point of a polygon or path you’re placing.",
        },
        {
          actions: helpActions("fill"),
          description: "Draw a solid ellipse, closed polygon, or closed path.",
        },
        {
          actions: helpActions("erasing"),
          description: "Use the shape to remove ink.",
        },
      ],
    },
    {
      heading: "Set the brush size",
      entries: [
        {
          title: "Size",
          description:
            "Type a width in drawing pixels, pick one from the list, or use the slider.",
        },
        {
          actions: helpActions("thinner", "thicker"),
          description: "Step to the next width down or up the scale.",
        },
      ],
    },
    {
      heading: "Use the grid and guides",
      entries: [
        {
          actions: helpActions("grid"),
          description: "Show a grid of dots.",
        },
        {
          actions: helpActions("snap"),
          description: "Place points on the nearest dot while the grid is on.",
        },
        {
          actions: helpActions("flat-ends"),
          description:
            "With Snap on, end steep strokes from Draw, Erase, and Path flush with a grid row.",
        },
        {
          actions: helpActions("guides"),
          description:
            "Show the font's guide lines and the saved image's side edges.",
        },
      ],
    },
    {
      heading: "Move and zoom",
      entries: [
        {
          actions: helpActions("move"),
          description:
            "Drag the whole drawing. With Snap on, move it by grid cells.",
        },
        {
          actions: helpActions(
            "move-up",
            "move-down",
            "move-left",
            "move-right",
          ),
          description:
            "Move the drawing a pixel, or a grid cell with Snap on. A save crops across, so a move left or right by whole pixels leaves the saved ink as it was.",
        },
        {
          actions: helpActions("zoom"),
          description:
            "Magnify the view. Scroll to see more of a wide drawing.",
        },
        {
          actions: helpActions("fit"),
          description: "Center the drawing in the view.",
        },
      ],
    },
    {
      heading: "Trace a picture",
      entries: [
        {
          actions: helpActions("trace"),
          description:
            "Paste, drop, or choose a picture to use as a temporary guide for your drawing.",
        },
        {
          actions: helpActions(
            "move-picture",
            "picture-larger",
            "picture-smaller",
          ),
          description: "Drag to position the picture and scroll to scale it.",
        },
        {
          actions: helpActions(
            "picture-up",
            "picture-down",
            "picture-left",
            "picture-right",
          ),
          description:
            "While Move picture is on, move the picture a pixel, or a grid cell with Snap on.",
        },
        {
          actions: helpActions("ink"),
          description:
            "Adjust the threshold, then choose Apply to add the picture's marks to the drawing.",
        },
      ],
    },
    {
      heading: "Save your ink",
      entries: [
        {
          actions: helpActions("save"),
          description: "Name the ink, then save and close the editor.",
        },
        { actions: helpActions("save-only") },
        {
          actions: helpActions("next"),
          description: "When creating inks, save this one and start another.",
        },
        {
          title: "Readings and translations",
          description: "Record how the symbol is read and what it means.",
        },
      ],
    },
  ],
};
