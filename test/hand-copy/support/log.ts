// The hand's log: what each run of hand.ts did, and the strokes and shapes
// it drew, which costs.ts counts to say what a symbol cost.

import type { Action, Point } from "./actions.ts";

/**
 * What the logger reads in the editor before and after input. Drafts include
 * a polygon in progress.
 */
export interface EditorState {
  /** The editor's draft's id. */
  id?: string | undefined;
  /** The shape tool chosen, if any. */
  shape?: string | undefined;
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
  /** The Inkline button under the point given, by its id. */
  button?: string | undefined;
  /** Whether the point given is on the editor's close button. */
  closeButton: boolean;
  surfaceFocused?: boolean | undefined;
}

/**
 * Runs in the page: the editor's state, with what is under `at`. Null when
 * no editor is open.
 */
export function editorGestureState(at: Point | undefined): EditorState | null {
  const editor = document.querySelector(".inkline-editor");
  if (!editor) return null;
  const button = (id: string) =>
    editor.querySelector<HTMLButtonElement>(
      `button[data-inkline-button="${id}"]`,
    );
  const hit = at && document.elementFromPoint(...at);
  const shape = ["ellipse", "polygon", "path"].find(
    (id) => button(id)?.getAttribute("aria-pressed") === "true",
  );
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
  return {
    id,
    shape,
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
    button: hit?.closest("button")?.dataset.inklineButton,
    closeButton: Boolean(hit?.closest(".inkline-editor .modal-close-button")),
    surfaceFocused:
      document.activeElement?.classList.contains("inkline-surface"),
  };
}

const keyOf = (action: Action) => ("key" in action ? action.key : "");

/**
 * Whether the input between two of the editor's states finished a polygon,
 * an ellipse, or a path, and the draft whose polygon is still open after it.
 * Extra points mean a polygon is still being placed; releasing again on its
 * last point commits the same points, and closing adds the first point.
 */
export function finishedShape(
  action: Action,
  before: EditorState,
  after: EditorState | null,
  polygon: string | undefined,
): { finished: boolean; polygon: string | undefined } {
  const key = keyOf(action);
  const undo = before.button === "undo" || /^(?:Mod|Ctrl)\+Z$/i.test(key);
  const dropped =
    before.button === "clear" || ["Escape", "Delete"].includes(key);
  const openPolygon = polygon === before.id && before.polygon !== null;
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
  const commitsPolygon =
    openPolygon &&
    !undo &&
    !dropped &&
    (after?.shape !== "polygon" ||
      before.button === "save" ||
      before.button === "next" ||
      (/^(?:(?:Mod|Ctrl)\+)?Enter$/i.test(key) &&
        before.surfaceFocused === true));
  const polygonFinished = closesPolygon || endsPolygon || commitsPolygon;
  return {
    finished:
      polygonFinished ||
      (before.shape === "ellipse" &&
        before.surface &&
        after !== null &&
        after.count > before.count) ||
      (before.path && after?.path !== true && !undo && !dropped),
    polygon:
      polygonFinished || dropped || !after?.polygon
        ? undefined
        : polygonPoint
          ? before.id
          : polygon,
  };
}

/** What one observation of the editor found the input to have done. */
export interface Gesture {
  /** Strokes drawn: a clicked dot, or a tap of the eraser that erased. */
  strokes: number;
  /** Shapes finished. */
  shapes: number;
  /** Whether a click closed the editor or put another symbol in it. */
  editorClosed: boolean;
  /** The draft whose polygon is still open. */
  polygon: string | undefined;
}

/**
 * What input did, from the editor's states before and after it: after each
 * press of a click, and after any other input. A press on the drawing with
 * no shape tool chosen draws a dot, or erases, as a stroke does, so it counts
 * as one when it changed the strokes: a press that could not draw, as with
 * Move on or the eraser on bare ground, does not.
 */
export function observeGesture(
  action: Action,
  before: EditorState,
  after: EditorState | null,
  polygon: string | undefined,
): Gesture {
  let strokes = 0;
  let editorClosed = false;
  if ("click" in action) {
    if (
      !before.shape &&
      before.surface &&
      after !== null &&
      after.drawing !== before.drawing
    )
      strokes++;
    editorClosed =
      before.closeButton || after === null || after.id !== before.id;
  }
  const result = finishedShape(action, before, after, polygon);
  return {
    strokes,
    shapes: Number(result.finished),
    editorClosed,
    polygon: result.polygon,
  };
}

/** An action as the log keeps it, with what it drew. */
export type LoggedAction = Action & {
  strokes?: number;
  shapes?: number;
  editorClosed?: boolean;
  /** A click on the drawing, which places ink rather than sets things up. */
  onDrawing?: boolean;
};

/** One line of the hand's log: a run's actions under one label. */
export interface LogRecord {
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
  label: string | null;
  note: string;
  #now: () => number;
  #started: number;
  #completed: LoggedAction[] = [];
  #buttonUndos = 0;

  constructor(label: string | null, note: string, now = Date.now) {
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
