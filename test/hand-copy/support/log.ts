// The hand's log: what each run of hand.ts did, and the strokes and shapes
// it drew, which costs.ts counts to say what a symbol cost.

import type { Action, Point } from "./actions.ts";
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
  /** Strokes drawn, with the pen or the eraser: dragged, or a clicked dot. */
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
 * press of a click, and after any other input. A drag on the drawing with no
 * shape tool chosen draws a stroke, and a press there a dot, so each counts
 * as a stroke when it changed the strokes. The eraser's is a stroke too,
 * which the editor adds wherever it goes, over ink or bare ground. A press
 * or a drag that could not draw, as with Move on, changes nothing and does
 * not count, and neither does one where no editor is open.
 */
export function observeGesture(
  action: Action,
  before: EditorState,
  after: EditorState | null,
  polygon: string | undefined,
): Gesture {
  const drew =
    ("click" in action || "stroke" in action) &&
    !before.shape &&
    before.surface &&
    after !== null &&
    after.drawing !== before.drawing;
  const editorClosed =
    "click" in action &&
    (before.closeButton || after === null || after.id !== before.id);
  const result = finishedShape(action, before, after, polygon);
  return {
    strokes: Number(drew),
    shapes: Number(result.finished),
    editorClosed,
    polygon: result.polygon,
  };
}

/**
 * An action as the log keeps it, with what it drew, or the reason the hand
 * gave for refusing one, with that action beside it.
 */
export type LoggedAction =
  | (Action & {
      strokes?: number;
      shapes?: number;
      editorClosed?: boolean;
      /** A click on the drawing, which places ink and sets nothing up. */
      onDrawing?: boolean;
    })
  | { refused: string; action: Action };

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

/** What costs.ts counts for one label. */
export interface Costs {
  label: string | null;
  strokes: number;
  shapes: number;
  looksBefore: number;
  looksAfter: number;
  /** Actions the hand refused, as drawing or saving without a look. */
  refused: number;
  undos: number;
  looks: number;
  shots: number;
  keys: number;
  clicks: number;
  setupClicks: number;
  setupKeys: number;
  setupTyped: number;
  /** The most strokes and shapes drawn between two looks that were seen. */
  mostBetweenLooks: number;
  /** Strokes and shapes drawn since the last look that was seen. */
  sinceLook: number;
  editorClosed: boolean;
  ms: number;
  first: string;
  last: string;
  note: string;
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

/**
 * Counts each label's costs, in the order the labels first appear. Nobody
 * has seen a look before the run of the hand that took it ends, so a look
 * counts as seen only if no stroke or shape follows it in its run, whatever
 * label that has.
 */
export function countCosts(records: readonly ReadRecord[]): Costs[] {
  const totals = new Map<string | null, Costs>();
  const rowFor = (label: string | null, at: string, end: string): Costs => {
    const found = totals.get(label);
    if (found) return found;
    const row: Costs = {
      label,
      strokes: 0,
      shapes: 0,
      looksBefore: 0,
      looksAfter: 0,
      refused: 0,
      undos: 0,
      looks: 0,
      shots: 0,
      keys: 0,
      clicks: 0,
      setupClicks: 0,
      setupKeys: 0,
      setupTyped: 0,
      mostBetweenLooks: 0,
      sinceLook: 0,
      editorClosed: false,
      ms: 0,
      first: at,
      last: end,
      note: "",
    };
    totals.set(label, row);
    return row;
  };
  const drawn = (action: Record<string, unknown>) => {
    const { strokes, shapes } = gestures(action);
    return strokes + shapes;
  };
  for (const run of runsOf(records)) {
    const actions = run.flatMap((entry) => entry.actions);
    const lastGesture = actions.findLastIndex((action) => drawn(action) > 0);
    // The run's actions are numbered through its records.
    let index = 0;
    const drawnInRun = new Map<Costs, number>();
    for (const { label, note, at, ms, counts, actions: done } of run) {
      const end = new Date(Date.parse(at) + ms).toISOString();
      const row = rowFor(label, at, end);
      row.first = at < row.first ? at : row.first;
      row.last = end > row.last ? end : row.last;
      row.ms += ms;
      row.note = note || row.note;
      row.undos += numberIn(counts, "undoButton") ?? 0;
      row.refused += numberIn(counts, "refused") ?? 0;
      row.keys += numberIn(counts, "key") ?? 0;
      for (const action of done) {
        const { strokes, shapes } = gestures(action);
        const clicks = "click" in action ? (numberIn(action, "count") ?? 1) : 0;
        const hasGesture = strokes + shapes > 0;
        if (!hasGesture && row.strokes + row.shapes === 0) {
          row.setupClicks += action.onDrawing ? 0 : clicks;
          row.setupKeys += Number("key" in action);
          row.setupTyped += "type" in action ? String(action.type).length : 0;
        }
        if ("look" in action) row.looks++;
        else if ("shot" in action) row.shots++;
        if ("look" in action || "shot" in action) {
          if (row.strokes + row.shapes === 0)
            row.looksBefore += Number(index > lastGesture);
          else if (!row.editorClosed) row.looksAfter++;
        }
        if (hasGesture) {
          row.looksAfter = 0;
          row.editorClosed = false;
        }
        if (
          action.editorClosed === true ||
          /^(?:Escape|(?:Mod|Ctrl)\+(?:Shift\+)?Enter)$/i.test(keyIn(action))
        )
          row.editorClosed = true;
        row.strokes += strokes;
        row.shapes += shapes;
        row.clicks += clicks;
        drawnInRun.set(row, (drawnInRun.get(row) ?? 0) + strokes + shapes);
        if (/^(?:Mod|Ctrl)\+Z$/i.test(keyIn(action))) row.undos++;
        index++;
      }
    }
    for (const [row, count] of drawnInRun) {
      row.sinceLook += count;
      row.mostBetweenLooks = Math.max(row.mostBetweenLooks, row.sinceLook);
    }
    const seenLook = actions
      .slice(lastGesture + 1)
      .some((action) => "look" in action || "shot" in action);
    if (seenLook) for (const row of totals.values()) row.sinceLook = 0;
  }
  return [...totals.values()];
}

// Copying by eye means a look before the first stroke, one after the last,
// and no more than a few strokes between two looks.
const mostBetweenLooks = 3;

/** Whether a label's strokes look drawn without looking, and why. */
export function blind(r: Costs): string {
  if (r.strokes + r.shapes === 0) return "n/a";
  const reasons = [
    r.looksBefore ? null : "no look before",
    r.looksAfter ? null : "no look after",
    r.mostBetweenLooks > mostBetweenLooks
      ? `${String(r.mostBetweenLooks)} between looks`
      : null,
  ].filter((reason) => reason !== null);
  return reasons.length ? `yes: ${reasons.join(", ")}` : "no";
}

/** What the hand keeps, from one run to the next, of what a label has seen. */
export interface Sight {
  /** Whether a look taken under the label has been seen. */
  looked: boolean;
  /** Strokes and shapes drawn under it since a look was last seen. */
  sinceLook: number;
  /** Whether a look came after the last of them, seen or not yet. */
  lookedAfter: boolean;
}

/** A label that has seen and drawn nothing. */
const unseen = (): Sight => ({
  looked: false,
  sinceLook: 0,
  lookedAfter: true,
});

/**
 * Holds the hand to copying by eye while it draws, by the rule that `blind`
 * applies to the log afterwards, so that the hand refuses what the table
 * would call blind. As there, a look is seen once its run has ended with no
 * stroke or shape after it.
 */
export class Eye {
  #sight: Sight;
  /** Whether the run holds a look that nothing drawn in it follows. */
  #lookPending = false;

  constructor(sight: Sight = unseen()) {
    this.#sight = { ...sight };
  }

  /** Starts another label, which has seen nothing yet. */
  relabel(): void {
    this.#sight = unseen();
    this.#lookPending = false;
  }

  look(): void {
    this.#lookPending = true;
    this.#sight.lookedAfter = true;
  }

  /** Counts strokes and shapes that the hand drew. */
  drew(count: number): void {
    if (count === 0) return;
    this.#sight.sinceLook += count;
    this.#sight.lookedAfter = false;
    this.#lookPending = false;
  }

  /** Why the hand may not touch the drawing now, or null if it may. */
  beforeDrawing(label: string | null): string | null {
    if (!this.#sight.looked)
      return `Not drawn: no look ${
        label === null ? "" : `under the label "${label}" `
      }has been seen yet.`;
    if (this.#sight.sinceLook >= mostBetweenLooks)
      return `Not drawn: ${String(this.#sight.sinceLook)} strokes or shapes have been drawn since the last look that was seen.`;
    return null;
  }

  /** Why the hand may not save the drawing now, or null if it may. */
  beforeSaving(): string | null {
    return this.#sight.lookedAfter
      ? null
      : "Not saved: no look has been taken since the last stroke or shape.";
  }

  /** Ends the run, whose last look is seen if nothing was drawn after it. */
  end(): Sight {
    if (this.#lookPending) {
      this.#sight.looked = true;
      this.#sight.sinceLook = 0;
    }
    this.#lookPending = false;
    return { ...this.#sight };
  }
}

/** The hand's refusal of an action that would draw or save without looking. */
export class Refused extends Error {
  override name = "Refused";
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
