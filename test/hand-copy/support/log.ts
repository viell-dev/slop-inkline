// The hand's log: what each run of hand.ts did, and the strokes and shapes
// it drew, which costs.ts counts to say what a symbol cost.

import type { Action, Point } from "./actions.ts";
import { frontEditor } from "./cdp.ts";
import { isRecord } from "./json.ts";

/**
 * What the logger reads in the editor before and after input. Drafts include
 * a polygon in progress.
 */
export interface EditorState {
  /** The editor's draft's id. */
  id?: string | undefined;
  /** The shape tool chosen, if any. */
  shape?: string | undefined;
  /** Whether Move is chosen, whose drag moves the drawing and adds no ink. */
  moving?: boolean | undefined;
  /** How many strokes the draft holds. */
  count: number;
  /**
   * A fingerprint of the draft's strokes, which changes when a stroke is
   * drawn, erased, or split. The editor keeps its draft after every change,
   * and drops it once the drawing is saved, which leaves it as without one.
   */
  drawing: string;
  /** The points of the draft's last stroke, if it is a polygon. */
  polygon: number[] | null;
  /** Whether a path is being placed, which Finish would end. */
  path: boolean;
  /** Whether the point given is on the drawing. */
  surface: boolean;
  /**
   * The Inkline button that the input would push, by its id, unless it is
   * disabled: the one under the point given, or with no point, the one that
   * has the focus, which Enter and Space push.
   */
  button?: string | undefined;
  /**
   * The text of the button that the input would push in a question the
   * editor asks, which is a modal of its own: the one under the point given,
   * or with no point, the one that has the focus.
   */
  answer?: string | undefined;
  /**
   * Whether such a question is open, or another dialog over the editor, as
   * its Help: it takes the keys from the editor, and lies over the drawing.
   */
  asking?: boolean | undefined;
  surfaceFocused?: boolean | undefined;
  /**
   * Whether a save is running, or ink is being made of a picture, which a
   * save waits for: the editor's Save button, or its Apply, is off
   * meanwhile. Save and close, and Save and next, close the editor or put
   * the next drawing in it only once that has ended, and the draft of a
   * saved drawing goes then as well.
   */
  saving?: boolean | undefined;
  /**
   * The part of the drawing that the window shows, in its CSS pixels: left,
   * top, width, and height. Not given when none of it is in the window.
   */
  area?: Area | undefined;
}

/** A rectangle in a window's CSS pixels: left, top, width, and height. */
export type Area = [x: number, y: number, width: number, height: number];

/**
 * Why a picture of the window, or of `clip` in it, shows none of the drawing
 * that is open there, or null if it shows the drawing or a part of it. A
 * picture that shows none is no look at the drawing: one of the toolbar
 * alone, or of the note beside it, or one taken while another dialog is
 * open, as a question of the editor's or its Help, which lies over the
 * middle of the drawing.
 */
export function hiddenDrawing(
  clip: readonly number[] | undefined,
  editor: EditorState,
): string | null {
  if (editor.asking === true) return "a dialog lies over the drawing";
  const { area } = editor;
  if (!area) return "the drawing lies outside the window";
  if (!clip) return null;
  const [x = 0, y = 0, width = 0, height = 0] = clip;
  return Math.min(x + width, area[0] + area[2]) > Math.max(x, area[0]) &&
    Math.min(y + height, area[1] + area[3]) > Math.max(y, area[1])
    ? null
    : "its clip holds none of the drawing";
}

/**
 * Why a picture is no look at the drawing, or null if it is one, from the
 * editor as it was read just before the picture was taken and just after
 * it. One reading does not say what the picture holds, as the editor can
 * change between the reading and the picture with no input: Save and close
 * and Save and next write the file first, and only then close the editor or
 * put the next drawing in it. So the picture shows the drawing only if both
 * readings do, and of one drawing; with no editor at either, there is none
 * to show.
 */
export function missedDrawing(
  clip: readonly number[] | undefined,
  before: EditorState | null,
  after: EditorState | null,
): string | null {
  if (!before)
    return after ? "the editor opened as it was taken" : "no editor is open";
  const hidden = hiddenDrawing(clip, before);
  if (hidden) return hidden;
  if (!after) return "the editor closed as it was taken";
  if (after.id !== before.id)
    return "the editor took another drawing as it was taken";
  return hiddenDrawing(clip, after);
}

/**
 * Runs in the page, with `frontEditor` defined beside it: the state of the
 * editor in front, with what is under `at`. Null when none is.
 */
export function editorGestureState(at: Point | undefined): EditorState | null {
  const editor = frontEditor();
  if (!editor) return null;
  const button = (id: string) =>
    editor.querySelector<HTMLButtonElement>(
      `button[data-inkline-button="${id}"]`,
    );
  const hit = at && document.elementFromPoint(...at);
  const pressed = (id: string) =>
    button(id)?.getAttribute("aria-pressed") === "true";
  const toggle = editor.querySelector(".inkline-text-toggle");
  const id = toggle
    ?.getAttribute("aria-controls")
    ?.replace(/^inkline-text-/, "");
  const entry: unknown =
    id && window.app.loadLocalStorage(`inkline-draft:${id}`);
  const draft: unknown = typeof entry === "string" ? JSON.parse(entry) : entry;
  const field = (value: unknown, key: string): unknown => {
    if (typeof value !== "object" || value === null) return undefined;
    const found: unknown = Reflect.get(value, key);
    return found;
  };
  const strokes = field(field(draft, "ink"), "strokes");
  const last: unknown = Array.isArray(strokes) ? strokes.at(-1) : undefined;
  // FNV-1a over the strokes' JSON: a short text to compare, not the strokes.
  let hash = 0x811c9dc5;
  for (const character of JSON.stringify(strokes ?? [])) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  const points = field(last, "points");
  const pushed = (at ? hit : document.activeElement)?.closest("button");
  const modals = [...document.querySelectorAll(".modal")];
  // The part of the drawing inside the window, which a picture can show.
  const box = editor.querySelector(".inkline-surface")?.getBoundingClientRect();
  const left = Math.max(box?.left ?? 0, 0);
  const top = Math.max(box?.top ?? 0, 0);
  const shown: Area = [
    left,
    top,
    Math.min(box?.right ?? 0, innerWidth) - left,
    Math.min(box?.bottom ?? 0, innerHeight) - top,
  ];
  return {
    id,
    shape: ["ellipse", "rectangle", "polygon", "path"].find(pressed),
    moving: pressed("move"),
    count: Array.isArray(strokes) ? strokes.length : 0,
    drawing: hash.toString(16),
    polygon:
      field(last, "kind") === "polygon" &&
      Array.isArray(points) &&
      points.every((value) => typeof value === "number")
        ? points
        : null,
    path: button("finish")?.disabled === false,
    surface: Boolean(hit?.closest(".inkline-surface")),
    button:
      pushed?.disabled === false ? pushed.dataset.inklineButton : undefined,
    answer:
      pushed && !editor.contains(pushed) && pushed.closest(".modal")
        ? pushed.textContent.trim()
        : undefined,
    asking: modals.some(
      (modal) => !modal.contains(editor) && !editor.contains(modal),
    ),
    surfaceFocused:
      document.activeElement?.classList.contains("inkline-surface"),
    saving: button("save")?.disabled === true || button("apply")?.disabled,
    area: shown[2] > 0 && shown[3] > 0 ? shown : undefined,
  };
}

/**
 * A key as the editor's table of commands writes it, whatever the order, the
 * names, and the case its modifiers were given in: `shift+Ctrl+z` is
 * `Mod+Shift+Z`.
 */
export function chordOf(combo: string): string {
  const parts = combo.split("+");
  const name = parts.pop() ?? "";
  const held = new Set(
    parts.map((part) =>
      part.toLowerCase().replace(/^(?:ctrl|control)$/, "mod"),
    ),
  );
  return [
    ...["Mod", "Alt", "Meta", "Shift"].filter((modifier) =>
      held.has(modifier.toLowerCase()),
    ),
    name.charAt(0).toUpperCase() + name.slice(1),
  ].join("+");
}

/**
 * The keys of the editor's commands that the rule of copying by eye has to
 * know, by the ids of their buttons. Three of them have no button: Mod+S
 * saves and leaves the editor open, Delete takes back the last point of a
 * shape that is being placed, and Esc drops the shape.
 */
const keyCommands: Partial<Record<string, string>> = {
  "Mod+Enter": "save",
  "Mod+Shift+Enter": "next",
  "Mod+S": "save-only",
  "Mod+Z": "undo",
  "Mod+Shift+Z": "redo",
  "Mod+Y": "redo",
  "Mod+Delete": "clear",
  "Mod+Backspace": "clear",
  Delete: "take-back",
  Backspace: "take-back",
  Escape: "drop",
};

/**
 * The command of the editor's that an input runs, by its button's id, as far
 * as the rule of copying by eye has to know it: the button that a press is
 * on; the button with the focus, which Enter or Space pushes; or the one a
 * key stands for. `end` is Enter on the drawing, which ends a shape that is
 * being placed. The Save or Replace of a question the editor asks is `save`,
 * and nothing else reaches the editor while it asks.
 */
export function commandOf(
  action: Action,
  editor: EditorState,
): string | undefined {
  const pointer = "click" in action || "stroke" in action;
  if (!pointer && !("key" in action)) return undefined;
  const chord = "key" in action ? chordOf(action.key) : undefined;
  // A button is pushed whatever else is held with Enter or Space.
  const pushes = chord === undefined || /(?:^|\+)(?:Enter|Space)$/.test(chord);
  if (pushes && /^(?:Save|Replace)$/.test(editor.answer ?? "")) return "save";
  if (editor.asking === true || editor.answer !== undefined) return undefined;
  const named = chord === undefined ? undefined : keyCommands[chord];
  if (named !== undefined) return named;
  if (!pushes) return undefined;
  if (editor.button !== undefined) return editor.button;
  return chord === "Enter" && editor.surfaceFocused === true
    ? "end"
    : undefined;
}

/** Whether a command writes the drawing to its file. */
export const savesDrawing = (command: string | undefined): boolean =>
  command === "save" || command === "next" || command === "save-only";

/**
 * What the logger keeps of a polygon from one input to the next. The draft
 * holds a polygon that is being placed as it holds one that is ink, so only
 * the input that went before tells the two apart.
 */
export interface Placed {
  /** The draft whose polygon is still open. */
  polygon: string | undefined;
  /**
   * The draft whose polygon was dropped while it was open, which Undo brings
   * back, open again, for as long as nothing else changes the drawing.
   */
  dropped: string | undefined;
}

/**
 * Whether the input between two of the editor's states finished a polygon,
 * an ellipse, a rectangle, or a path, and what is kept of the polygon after it. Extra
 * points mean a polygon is still being placed; releasing again on its last
 * point commits the same points, and closing adds the first point.
 */
export function finishedShape(
  action: Action,
  before: EditorState,
  after: EditorState | null,
  polygon: string | undefined,
  dropped?: string,
): { finished: boolean } & Placed {
  const command = commandOf(action, before);
  const undo = command === "undo";
  // Undo takes back the last point of a shape that is being placed, as
  // Delete does.
  const takesBack = undo || command === "take-back";
  // Esc drops a shape that is being placed, and Clear drops it with the
  // drawing.
  const drops = command === "clear" || command === "drop";
  const saves = savesDrawing(command);
  // The editor closed or took another symbol. Unless that saved the drawing,
  // a shape that was being placed went with it and never became ink.
  const left = after === null || after.id !== before.id;
  const openPolygon = polygon === before.id && before.polygon !== null;
  // The draft holds an open polygon as a stroke, so one that is gone leaves
  // the draft a stroke fewer: Esc or Clear dropped it, or Undo or Delete took
  // back its only corner.
  const gone = openPolygon && (left || after.count < before.count);
  const dropsPolygon = drops && gone;
  // Undo brings a dropped polygon back as a stroke more, open as it was.
  const restores =
    undo &&
    dropped !== undefined &&
    dropped === before.id &&
    after !== null &&
    after.count > before.count &&
    after.polygon !== null;
  // The editor forgets what it dropped once the drawing or the shape changes.
  // A save that leaves it open, as the full editor's Save does, changes
  // neither, though the draft goes.
  const keeps =
    !left &&
    after.shape === before.shape &&
    (after.drawing === before.drawing || saves);
  const points = after?.polygon ?? [];
  const polygonPoint =
    before.surface && before.shape === "polygon" && points.length > 0;
  const closesPolygon =
    polygonPoint &&
    openPolygon &&
    points.length >= 8 &&
    points[0] === points.at(-2) &&
    points[1] === points.at(-1);
  const endsPolygon =
    polygonPoint &&
    openPolygon &&
    JSON.stringify(points) === JSON.stringify(before.polygon);
  // Saving makes it ink, and so does Enter on the drawing, or another shape
  // tool.
  const commitsPolygon =
    openPolygon &&
    !takesBack &&
    !drops &&
    (saves || command === "end" || (!left && after.shape !== "polygon"));
  const polygonFinished = closesPolygon || endsPolygon || commitsPolygon;
  // A path is ink once it is no longer being placed, unless it was taken
  // back or dropped.
  const pathFinished =
    before.path && !takesBack && !drops && (left ? saves : !after.path);
  return {
    finished:
      polygonFinished ||
      ((before.shape === "ellipse" || before.shape === "rectangle") &&
        before.surface &&
        after !== null &&
        after.count > before.count) ||
      pathFinished,
    polygon:
      polygonFinished || gone || !after?.polygon
        ? undefined
        : polygonPoint || restores
          ? before.id
          : polygon,
    dropped: dropsPolygon ? before.id : keeps ? dropped : undefined,
  };
}

/** What one observation of the editor found the input to have done. */
export interface Gesture extends Placed {
  /** Strokes drawn, with the pen or the eraser: dragged, or a clicked dot. */
  strokes: number;
  /** Shapes finished. */
  shapes: number;
  /** Whether a click or a key closed the editor or put another symbol in it. */
  editorClosed: boolean;
}

/**
 * What input did, from the editor's states before and after it: after each
 * press of a click, and after any other input. A drag on the drawing with no
 * shape tool chosen draws a stroke, and a press there a dot, so each counts
 * as a stroke when it changed the strokes. The eraser's is a stroke too,
 * which the editor adds wherever it goes, over ink or bare ground. A press
 * or a drag that could not draw, as with Trace chosen, changes nothing and
 * does not count, and neither does one that moves the drawing with Move, or
 * one where no editor is open. The editor has
 * closed when it is gone or holds another drawing: its close button and Esc
 * ask first about a drawing with changes, which leaves it open.
 */
export function observeGesture(
  action: Action,
  before: EditorState,
  after: EditorState | null,
  polygon: string | undefined,
  dropped?: string,
): Gesture {
  const drew =
    ("click" in action || "stroke" in action) &&
    !before.shape &&
    before.moving !== true &&
    before.surface &&
    after !== null &&
    after.drawing !== before.drawing;
  const editorClosed =
    ("click" in action || "key" in action) &&
    (after === null || after.id !== before.id);
  const result = finishedShape(action, before, after, polygon, dropped);
  return {
    strokes: Number(drew),
    shapes: Number(result.finished),
    editorClosed,
    polygon: result.polygon,
    dropped: result.dropped,
  };
}

/**
 * An action as the log keeps it, with what it drew; or the reason the hand
 * gave for refusing one, with that action beside it; or the error that ended
 * one part of the way, with what it had drawn by then.
 */
export type LoggedAction =
  | (Action & {
      strokes?: number;
      shapes?: number;
      /** For a click or a key with the editor open: whether it closed it. */
      editorClosed?: boolean;
      /** A click on the drawing, which places ink and sets nothing up. */
      onDrawing?: boolean;
      /**
       * For a look or a shot: whether its picture shows the open drawing, or
       * a part of it, in the main window. One that does not is no look at
       * the drawing.
       */
      shows?: boolean;
    })
  | { refused: string; action: Action }
  | { failed: string; action: Action; strokes: number; shapes: number };

/** One line of the hand's log: a run's actions under one label. */
export interface LogRecord {
  /** The id of the run of hand.ts that wrote it, the same for each record. */
  run: string;
  label: string | null;
  note: string;
  /** When the first action began, in UTC. */
  at: string;
  ms: number;
  /** How many actions of each kind, by their first key, and Undo buttons. */
  counts: Record<string, number>;
  actions: LoggedAction[];
}

/** Collects a run's actions into log records, one for each label segment. */
export class Recorder {
  readonly records: LogRecord[] = [];
  readonly run: string;
  label: string | null;
  note: string;
  #now: () => number;
  #started: number;
  #completed: LoggedAction[] = [];
  #buttonUndos = 0;

  constructor(run: string, label: string | null, note: string, now = Date.now) {
    this.run = run;
    this.label = label;
    this.note = note;
    this.#now = now;
    this.#started = now();
  }

  /** Whether the segment under way has any action. */
  get busy(): boolean {
    return this.#completed.length > 0;
  }

  /** Starts the time of the segment under way afresh. */
  restart(): void {
    this.#started = this.#now();
  }

  add(action: LoggedAction): void {
    this.#completed.push(action);
  }

  /** Counts presses of the Undo button. */
  undoButton(presses: number): void {
    this.#buttonUndos += presses;
  }

  /** Ends the segment under way as a record. */
  record(): void {
    const ended = this.#now();
    const counts: Record<string, number> = {};
    for (const action of this.#completed) {
      const [kind = ""] = Object.keys(action);
      counts[kind] = (counts[kind] ?? 0) + 1;
    }
    if (this.#buttonUndos) counts.undoButton = this.#buttonUndos;
    this.records.push({
      run: this.run,
      label: this.label,
      note: this.note,
      at: new Date(this.#started).toISOString(),
      ms: ended - this.#started,
      counts,
      actions: this.#completed,
    });
    this.#started = ended;
    this.#completed = [];
    this.#buttonUndos = 0;
  }
}

/**
 * A record read back from a log, which an older hand may have written: an
 * action is any object, and the run, the label, and the note may be missing.
 */
export interface ReadRecord {
  run?: string;
  label: string | null;
  note: string;
  at: string;
  ms: number;
  counts: Record<string, unknown>;
  actions: Record<string, unknown>[];
}

/** Reads the hand's log, one JSON record a line, skipping blank lines. */
export function parseLog(text: string): ReadRecord[] {
  const records: ReadRecord[] = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const value: unknown = JSON.parse(line);
    const wrong = (what: string) =>
      new Error(`Line ${String(index + 1)} of the log ${what}`);
    if (!isRecord(value)) throw wrong("is not a record");
    const { run, label = null, note = "", at, ms, counts, actions } = value;
    if (run !== undefined && typeof run !== "string")
      throw wrong("has a run that is not text");
    if (label !== null && typeof label !== "string")
      throw wrong("has a label that is not text");
    if (typeof note !== "string") throw wrong("has a note that is not text");
    if (typeof at !== "string" || Number.isNaN(Date.parse(at)))
      throw wrong("has no time it began");
    if (typeof ms !== "number" || !Number.isFinite(ms))
      throw wrong("has no duration");
    if (!isRecord(counts)) throw wrong("has no counts");
    if (!Array.isArray(actions) || !actions.every(isRecord))
      throw wrong("has no list of actions");
    records.push({
      ...(run === undefined ? {} : { run }),
      label,
      note,
      at,
      ms,
      counts,
      actions,
    });
  }
  return records;
}

/** A number in a record, or none. */
const numberIn = (record: Record<string, unknown>, key: string) => {
  const value = record[key];
  return typeof value === "number" ? value : undefined;
};

/** A key action's key, or empty text. */
const keyIn = (action: Record<string, unknown>) =>
  typeof action.key === "string" ? action.key : "";

/** What the rule of copying by eye keeps of one label. */
export interface Sight {
  /** Strokes and shapes drawn. */
  gestures: number;
  /** Looks that were seen before the first of them. */
  looksBefore: number;
  /** Looks after the last of them, before the editor closed. */
  looksAfter: number;
  /** The most strokes and shapes drawn between two looks that were seen. */
  mostBetweenLooks: number;
  /** Strokes and shapes drawn since the last look that was seen. */
  sinceLook: number;
  /** Whether the editor has closed since the last stroke or shape. */
  editorClosed: boolean;
}

/** What costs.ts counts for one label. */
export interface Costs extends Sight {
  label: string | null;
  strokes: number;
  shapes: number;
  /** Actions the hand refused, as drawing or saving without a look. */
  refused: number;
  /**
   * Actions that failed part of the way, which may have drawn strokes that
   * nothing counted.
   */
  failed: number;
  undos: number;
  looks: number;
  shots: number;
  keys: number;
  clicks: number;
  setupClicks: number;
  setupKeys: number;
  setupTyped: number;
  ms: number;
  first: string;
  last: string;
  note: string;
}

/**
 * Whether a logged action closed the editor, as the hand saw it: a key that
 * a question of the editor's took for itself closed nothing, whatever the
 * key. An older hand did not say what its keys did, and its keys of Save, of
 * Next, and Esc count as closing.
 */
function closesEditor(action: Record<string, unknown>): boolean {
  if (typeof action.editorClosed === "boolean") return action.editorClosed;
  const command = keyCommands[chordOf(keyIn(action))];
  return command === "save" || command === "next" || command === "drop";
}

/**
 * Whether a logged action is a look at the drawing: a look or a shot whose
 * picture showed it. An older hand did not say what a picture showed, and
 * each of its looks counts.
 */
function looksAtDrawing(action: Record<string, unknown>): boolean {
  return ("look" in action || "shot" in action) && action.shows !== false;
}

/** The strokes and shapes an action drew, by what the logger found. */
function gestures(action: Record<string, unknown>) {
  return {
    strokes: numberIn(action, "strokes") ?? Number("stroke" in action),
    shapes: numberIn(action, "shapes") ?? 0,
  };
}

/**
 * The runs of the hand that wrote the records, in the order of the log: the
 * records of one run are together, and a record with no run, as an older
 * hand wrote, is a run of its own.
 */
export function runsOf(records: readonly ReadRecord[]): ReadRecord[][] {
  const runs: ReadRecord[][] = [];
  let previous: string | undefined;
  for (const entry of records) {
    const current = runs.at(-1);
    if (current && entry.run !== undefined && entry.run === previous)
      current.push(entry);
    else runs.push([entry]);
    previous = entry.run;
  }
  return runs;
}

// Copying by eye means a look before the first stroke, one after the last,
// and no more than a few strokes between two looks.
const mostBetweenLooks = 3;

/** Whether a label's strokes look drawn without looking, and why. */
export function blind(r: Sight): string {
  if (r.gestures === 0) return "n/a";
  const reasons = [
    r.looksBefore ? null : "no look before",
    r.looksAfter ? null : "no look after",
    r.mostBetweenLooks > mostBetweenLooks
      ? `${String(r.mostBetweenLooks)} between looks`
      : null,
  ].filter((reason) => reason !== null);
  return reasons.length ? `yes: ${reasons.join(", ")}` : "no";
}

/** What the hand keeps of the rule from one run to the next. */
export interface Seen {
  /** Each label's sight, in the order the labels came. */
  sights: [label: string | null, sight: Sight][];
  /**
   * Whether what is on the drawing is not known, with no look seen since: an
   * action failed part of the way, or what the hand kept could not be read.
   */
  lost: boolean;
}

/** What a hand keeps whose state could not be read: it has to look first. */
export const unknownSeen = (): Seen => ({ sights: [], lost: true });

/** A label that has seen and drawn nothing. */
const unseen = (): Sight => ({
  gestures: 0,
  looksBefore: 0,
  looksAfter: 0,
  mostBetweenLooks: 0,
  sinceLook: 0,
  editorClosed: false,
});

/** A count the hand could have written: a whole number, none below zero. */
const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

/** Reads what the hand kept of the rule, or nothing if it is not that. */
export function parseSeen(value: unknown): Seen | undefined {
  if (!isRecord(value) || typeof value.lost !== "boolean") return undefined;
  if (!Array.isArray(value.sights)) return undefined;
  const sights: Seen["sights"] = [];
  for (const entry of value.sights) {
    if (!Array.isArray(entry)) return undefined;
    const pair: unknown[] = entry;
    const [label, sight] = pair;
    if (label !== null && typeof label !== "string") return undefined;
    if (!isRecord(sight)) return undefined;
    const {
      gestures,
      looksBefore,
      looksAfter,
      mostBetweenLooks,
      sinceLook,
      editorClosed,
    } = sight;
    if (
      !isCount(gestures) ||
      !isCount(looksBefore) ||
      !isCount(looksAfter) ||
      !isCount(mostBetweenLooks) ||
      !isCount(sinceLook) ||
      typeof editorClosed !== "boolean"
    )
      return undefined;
    sights.push([
      label,
      {
        gestures,
        looksBefore,
        looksAfter,
        mostBetweenLooks,
        sinceLook,
        editorClosed,
      },
    ]);
  }
  return { sights, lost: value.lost };
}

/**
 * How a shape that is being placed becomes ink. Enter does it too, but only
 * while the drawing has the focus, which a question of the editor's takes.
 */
const ending =
  "A click on a polygon's last corner again ends it, and Finish path makes a path ink";

/** A label's name in a refusal, for the label of none as well. */
const under = (label: string | null) =>
  label === null ? "" : `under the label "${label}" `;

/**
 * The rule of copying by eye, kept for each label as logged actions go by.
 * `countCosts` gives it a log to say afterwards which labels were drawn
 * blind, and the hand gives it each action as it logs it, and asks it first
 * whether the next would make its label blind. Both go through `saw`, so the
 * hand refuses by the rule that the table applies.
 *
 * Nobody has seen a look before the run of the hand that took it ends, so a
 * look counts as seen only if no stroke or shape follows it in its run,
 * whatever label that has.
 */
export class Eye {
  #sights = new Map<string | null, Sight>();
  #lost: boolean;
  /**
   * In the run under way: looks under a label that has drawn nothing yet,
   * which count once the run ends with nothing drawn after them.
   */
  #looksBefore = new Map<Sight, number>();
  /** In the run under way: the strokes and shapes of each label. */
  #drawn = new Map<Sight, number>();
  /** Whether the run holds a look that nothing drawn in it follows. */
  #lookPending = false;

  constructor(seen?: Seen) {
    for (const [label, sight] of seen?.sights ?? [])
      this.#sights.set(label, { ...sight });
    this.#lost = seen?.lost ?? false;
  }

  /** A label's sight, which begins with nothing seen or drawn. */
  sight(label: string | null): Sight {
    const found = this.#sights.get(label);
    if (found) return found;
    const sight = unseen();
    this.#sights.set(label, sight);
    return sight;
  }

  /** Takes in one logged action under a label. */
  saw(label: string | null, action: Record<string, unknown>): void {
    if (looksAtDrawing(action)) this.#look(label);
    const { strokes, shapes } = gestures(action);
    this.#drew(label, strokes + shapes);
    if ("failed" in action) this.#failed(label);
    if (closesEditor(action)) this.sight(label).editorClosed = true;
  }

  /**
   * An action failed part of the way, so what reached the drawing is not
   * known. No look of the run so far shows it, and none before it follows
   * the label's last stroke any more; the hand goes no further until a look
   * has been seen.
   */
  #failed(label: string | null): void {
    this.#lost = true;
    this.sight(label).looksAfter = 0;
    this.#looksBefore.clear();
    this.#lookPending = false;
  }

  #look(label: string | null): void {
    const sight = this.sight(label);
    if (sight.gestures === 0)
      this.#looksBefore.set(sight, (this.#looksBefore.get(sight) ?? 0) + 1);
    // A look after the editor has closed shows no drawing.
    else if (!sight.editorClosed) sight.looksAfter++;
    this.#lookPending = true;
  }

  #drew(label: string | null, count: number): void {
    if (count === 0) return;
    const sight = this.sight(label);
    sight.gestures += count;
    sight.looksAfter = 0;
    sight.editorClosed = false;
    this.#drawn.set(sight, (this.#drawn.get(sight) ?? 0) + count);
    // Nobody saw the run's looks before this was drawn.
    this.#looksBefore.clear();
    this.#lookPending = false;
  }

  /** Ends the run, whose last look is seen if nothing was drawn after it. */
  end(): Seen {
    for (const [sight, looks] of this.#looksBefore) sight.looksBefore += looks;
    for (const [sight, count] of this.#drawn) {
      sight.sinceLook += count;
      sight.mostBetweenLooks = Math.max(
        sight.mostBetweenLooks,
        sight.sinceLook,
      );
    }
    if (this.#lookPending) {
      for (const sight of this.#sights.values()) sight.sinceLook = 0;
      this.#lost = false;
    }
    this.#looksBefore.clear();
    this.#drawn.clear();
    this.#lookPending = false;
    return {
      sights: [...this.#sights].map(([label, sight]) => [label, { ...sight }]),
      lost: this.#lost,
    };
  }

  /** What a drawing that is not known leaves each of the hand's answers. */
  #unknown(what: string): string | null {
    return this.#lost
      ? `Not ${what}: what is on the drawing is not known, as an action failed part of the way or the hand's kept state could not be read, and no look has been seen since.`
      : null;
  }

  /**
   * Why the hand may not touch the drawing now, or null if it may: with one
   * press, or one drag. A click is asked about before each of its presses,
   * as a press need not make a stroke or a shape: one that places a corner
   * of a polygon makes none. `drawn` counts strokes and shapes that the
   * action under way has drawn, of which `saw` has not been told yet: the
   * earlier presses of a click.
   */
  beforeDrawing(label: string | null, drawn = 0): string | null {
    const unknown = this.#unknown("drawn");
    if (unknown) return unknown;
    const sight = this.#sights.get(label) ?? unseen();
    if (sight.looksBefore === 0)
      return sight.gestures === 0
        ? `Not drawn: no look ${under(label)}has been seen yet.`
        : `Not drawn: the first stroke or shape ${under(label)}came before any look was seen, which leaves the attempt drawn blind. Draw it again under another label.`;
    const sinceLook = sight.sinceLook + (this.#drawn.get(sight) ?? 0) + drawn;
    return sinceLook >= mostBetweenLooks
      ? `Not drawn: ${String(sinceLook)} strokes or shapes have been drawn since the last look that was seen.`
      : null;
  }

  /**
   * Why the hand may not save the drawing now, or null if it may. Saving
   * makes a polygon or a path that is being placed ink, which is a shape
   * that no look could follow. `drawn` counts strokes and shapes that the
   * action under way has drawn, of which `saw` has not been told yet: the
   * earlier presses of a click.
   */
  beforeSaving(
    label: string | null,
    placing?: "polygon" | "path",
    drawn = 0,
  ): string | null {
    if (placing)
      return `Not saved: the ${placing} being placed is not ink yet, and saving would make it ink with no look after it. ${ending}.`;
    const unknown = this.#unknown("saved");
    if (unknown) return unknown;
    const sight = this.#sights.get(label) ?? unseen();
    const unlooked =
      "Not saved: no look has been taken since the last stroke or shape.";
    if (drawn > 0) return unlooked;
    if (sight.gestures === 0 || sight.looksAfter > 0) return null;
    return sight.editorClosed
      ? "Not saved: the editor closed before a look followed the last stroke or shape, which leaves the attempt drawn blind. Draw it again under another label."
      : unlooked;
  }

  /**
   * Why the label may not change now, or null if it may. A look under
   * another label is not a look at this one's drawing, and a polygon or a
   * path that is being placed would become ink under a label that has not
   * looked at it.
   */
  beforeRelabel(
    label: string | null,
    placing?: "polygon" | "path",
  ): string | null {
    if (placing)
      return `Not relabelled: the ${placing} being placed ${under(label)}is not ink yet. End it or drop it first. ${ending}, and Esc drops either.`;
    const unknown = this.#unknown("relabelled");
    if (unknown) return unknown;
    const sight = this.#sights.get(label) ?? unseen();
    return sight.gestures === 0 || sight.looksAfter > 0 || sight.editorClosed
      ? null
      : `Not relabelled: the drawing ${under(label)}has had no look since its last stroke or shape, and a look under another label would not count for it. To give the attempt up, close the editor without saving first.`;
  }
}

/**
 * Counts each label's costs, in the order the labels first appear, with
 * what the rule of copying by eye makes of them.
 */
export function countCosts(records: readonly ReadRecord[]): Costs[] {
  const eye = new Eye();
  const totals = new Map<string | null, Omit<Costs, keyof Sight>>();
  const rowFor = (label: string | null, at: string, end: string) => {
    const found = totals.get(label);
    if (found) return found;
    const row = {
      label,
      strokes: 0,
      shapes: 0,
      refused: 0,
      failed: 0,
      undos: 0,
      looks: 0,
      shots: 0,
      keys: 0,
      clicks: 0,
      setupClicks: 0,
      setupKeys: 0,
      setupTyped: 0,
      ms: 0,
      first: at,
      last: end,
      note: "",
    };
    totals.set(label, row);
    return row;
  };
  for (const run of runsOf(records)) {
    for (const { label, note, at, ms, counts, actions } of run) {
      const end = new Date(Date.parse(at) + ms).toISOString();
      const row = rowFor(label, at, end);
      const sight = eye.sight(label);
      row.first = at < row.first ? at : row.first;
      row.last = end > row.last ? end : row.last;
      row.ms += ms;
      row.note = note || row.note;
      row.undos += numberIn(counts, "undoButton") ?? 0;
      row.refused += numberIn(counts, "refused") ?? 0;
      row.keys += numberIn(counts, "key") ?? 0;
      for (const action of actions) {
        const { strokes, shapes } = gestures(action);
        const clicks = "click" in action ? (numberIn(action, "count") ?? 1) : 0;
        if (strokes + shapes === 0 && sight.gestures === 0) {
          row.setupClicks += action.onDrawing ? 0 : clicks;
          row.setupKeys += Number("key" in action);
          row.setupTyped += "type" in action ? String(action.type).length : 0;
        }
        if ("look" in action) row.looks++;
        else if ("shot" in action) row.shots++;
        else if ("failed" in action) row.failed++;
        eye.saw(label, action);
        row.strokes += strokes;
        row.shapes += shapes;
        row.clicks += clicks;
        if (keyCommands[chordOf(keyIn(action))] === "undo") row.undos++;
      }
    }
    eye.end();
  }
  return [...totals.values()].map((row) => ({
    ...row,
    ...eye.sight(row.label),
  }));
}

/** The hand's refusal of an action that would draw or save without looking. */
export class Refused extends Error {
  override name = "Refused";
}

/**
 * The hand's giving up on an action whose end it cannot read: what the
 * action did to the drawing, or what the editor holds after it, is not
 * known.
 */
export class NotKnown extends Error {
  override name = "NotKnown";
}

/** The costs as the TSV that costs.ts prints. */
export function costsTable(rows: readonly Costs[]): string {
  const lines = [
    [
      "label",
      "strokes",
      "shapes",
      "gestures",
      "looksBefore",
      "looksAfter",
      "gesturesPerLook",
      "blind",
      "refused",
      "failed",
      "undos",
      "ruled looks",
      "plain shots",
      "key presses",
      "clicks",
      "setupClicks",
      "setupKeys",
      "setupTyped",
      "mostBetweenLooks",
      "hand seconds",
      "first",
      "last",
      "note",
    ].join("\t"),
  ];
  for (const r of rows) {
    lines.push(
      [
        r.label ?? "(none)",
        r.strokes,
        r.shapes,
        r.strokes + r.shapes,
        r.looksBefore,
        r.looksAfter,
        r.looks + r.shots
          ? ((r.strokes + r.shapes) / (r.looks + r.shots)).toFixed(3)
          : "",
        blind(r),
        r.refused,
        r.failed,
        r.undos,
        r.looks,
        r.shots,
        r.keys,
        r.clicks,
        r.setupClicks,
        r.setupKeys,
        r.setupTyped,
        r.mostBetweenLooks,
        (r.ms / 1000).toFixed(3),
        r.first,
        r.last,
        r.note.replace(/[\t\r\n]+/g, " "),
      ].join("\t"),
    );
  }
  return lines.join("\n") + "\n";
}
