// The hand and the table hold one rule of copying by eye. Here the hand
// draws on a model of the editor, by actions drawn at random from a seed,
// and the table counts the log it wrote: the hand's own sight has to be the
// table's, and nothing the hand let be saved may count as drawn blind.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Point } from "../../hand-copy/support/actions.ts";
import {
  HandRun,
  parseState,
  type RunPage,
  type SavedState,
} from "../../hand-copy/support/hand.ts";
import { isRecord } from "../../hand-copy/support/json.ts";
import {
  blind,
  countCosts,
  parseLog,
  Refused,
  type EditorState,
  type LogRecord,
  type Sight,
} from "../../hand-copy/support/log.ts";
import { seededRandom } from "../../hand-copy/support/random.ts";

// The hand's pauses are a person's pace, which a model has no use for.
vi.mock("node:timers/promises", () => ({
  setTimeout: () => Promise.resolve(),
}));

type Tool = "pen" | "ellipse" | "polygon" | "path";

/** The model's buttons, each at a place to click. */
const buttons = {
  save: [10, 200],
  next: [30, 200],
  undo: [50, 200],
  pen: [70, 200],
  ellipse: [90, 200],
  polygon: [110, 200],
  path: [130, 200],
  finish: [150, 200],
  close: [170, 200],
} satisfies Record<string, Point>;
type Button = keyof typeof buttons;

/** The answers of the question that closing an unsaved drawing asks. */
const answers = {
  Save: [10, 300],
  Discard: [30, 300],
  "Keep drawing": [50, 300],
} satisfies Record<string, Point>;

const same = ([ax, ay]: Point, [bx, by]: Point) => ax === bx && ay === by;

/** The name of the place at a point, among those given. */
function named<Name extends string>(
  places: Record<Name, Point>,
  at: Point,
): Name | undefined {
  for (const name of Object.keys(places) as Name[])
    if (same(places[name], at)) return name;
  return undefined;
}

/** The drawing is the top of the window, above the buttons. */
const onSurface = ([, y]: Point) => y < 100;

/**
 * A model of Inkline's editor, as far as the hand's logger reads it: a
 * drawing of strokes, shapes that are placed before they are ink, saving,
 * and the question that closing an unsaved drawing asks.
 */
class Editor {
  open = false;
  /** How many times a drawing was saved. */
  saves = 0;
  /** Which drawing the editor holds: another after each it starts. */
  draft = 0;
  /** The strokes the draft holds, a polygon being placed among them. */
  #count = 0;
  /** Changes with every change to the strokes. */
  version = 0;
  #tool: Tool = "pen";
  /** The points of the draft's last stroke, if it is a polygon. */
  #polygon: number[] | null = null;
  /** Whether that polygon is still being placed. */
  #placing = false;
  /** Whether a path is being placed, or waits to be made ink. */
  #path = false;
  /**
   * The shape that Esc dropped, a polygon by its points, which Undo brings
   * back until something else is drawn or another tool chosen.
   */
  #dropped: number[] | "path" | null = null;
  #asking = false;
  #unsaved = false;
  #pressed: Point | null = null;

  /** Whether a polygon is being placed, which the draft does not say. */
  get placing(): boolean {
    return this.open && this.#placing;
  }

  /** What the hand's logger reads, with what is under a point. */
  read(at: Point | undefined): EditorState | null {
    if (!this.open) return null;
    const button = at && !this.#asking ? named(buttons, at) : undefined;
    const undoes =
      this.#count > 0 || this.#path || this.#placing || this.#dropped !== null;
    const disabled =
      (button === "finish" && !this.#path) || (button === "undo" && !undoes);
    return {
      id: `d${String(this.draft)}`,
      shape: this.#tool === "pen" ? undefined : this.#tool,
      count: this.#count,
      drawing: String(this.version),
      polygon: this.#polygon ? [...this.#polygon] : null,
      path: this.#path,
      surface: !this.#asking && at !== undefined && onSurface(at),
      button: disabled ? undefined : button,
      // Save has the focus when the question opens.
      answer: this.#asking ? (at ? named(answers, at) : "Save") : undefined,
      surfaceFocused: !this.#asking,
    };
  }

  /** Takes the input that the hand sends to the page. */
  send(method: string, params: object | undefined): void {
    if (!isRecord(params)) return;
    if (method === "Input.dispatchMouseEvent") {
      const at: Point = [Number(params.x), Number(params.y)];
      if (params.type === "mousePressed") this.#pressed = at;
      if (params.type !== "mouseReleased" || !this.#pressed) return;
      this.#release(this.#pressed, at);
      this.#pressed = null;
    } else if (
      method === "Input.dispatchKeyEvent" &&
      (params.type === "rawKeyDown" || params.type === "keyDown")
    )
      this.#key(String(params.code), Number(params.modifiers));
  }

  #start() {
    this.open = true;
    this.draft++;
    this.#count = 0;
    this.version++;
    this.#polygon = null;
    this.#placing = false;
    this.#path = false;
    this.#dropped = null;
    this.#asking = false;
    this.#unsaved = false;
  }

  #end() {
    this.open = false;
    this.#asking = false;
  }

  /** A stroke of ink: the pen's, an ellipse, or a path made ink. */
  #stroke() {
    this.#count++;
    this.version++;
    this.#polygon = null;
    this.#dropped = null;
    this.#unsaved = true;
  }

  #ink() {
    this.#path = false;
    this.#stroke();
  }

  /** Saving makes a shape that is being placed ink as it is. */
  #save(next: boolean) {
    this.#placing = false;
    if (this.#path) this.#ink();
    this.saves++;
    this.#asking = false;
    this.#unsaved = false;
    if (next) this.#start();
    else this.#end();
  }

  #close() {
    if (this.#unsaved) this.#asking = true;
    else this.#end();
  }

  #undo() {
    if (this.#placing || this.#path) return;
    const dropped = this.#dropped;
    this.#dropped = null;
    // A shape that Esc dropped comes back first, being placed as it was.
    if (dropped === "path") this.#path = true;
    else if (dropped) {
      this.#polygon = [...dropped];
      this.#placing = true;
      this.#count++;
      this.version++;
    } else if (this.#count > 0) {
      this.#count--;
      this.version++;
      this.#polygon = null;
      this.#unsaved = true;
    }
  }

  /** Another tool makes a shape that is being placed ink. */
  #choose(tool: Tool) {
    if (tool === this.#tool) return;
    this.#placing = false;
    if (this.#path) this.#ink();
    this.#dropped = null;
    this.#tool = tool;
  }

  #draw(from: Point, to: Point) {
    this.#unsaved = true;
    if (this.#tool === "pen") this.#stroke();
    else if (this.#tool === "ellipse") {
      if (!same(from, to)) this.#stroke();
    } else if (this.#tool === "path") {
      this.#path = true;
      this.#dropped = null;
    } else if (!this.#placing) {
      this.#polygon = [...to];
      this.#placing = true;
      this.#dropped = null;
      this.#count++;
      this.version++;
    } else {
      const points = this.#polygon ?? [];
      const [x = 0, y = 0] = points;
      const [lastX = 0, lastY = 0] = points.slice(-2);
      // On its last point it ends as it is, and on its first it closes.
      if (same([lastX, lastY], to)) this.#placing = false;
      else {
        this.#polygon = [...points, ...to];
        this.version++;
        if (points.length >= 6 && same([x, y], to)) this.#placing = false;
      }
    }
  }

  #release(from: Point, to: Point) {
    if (!this.open) return;
    if (this.#asking) {
      const answer = named(answers, to);
      if (answer === "Save") this.#save(false);
      else if (answer === "Discard") this.#end();
      else if (answer === "Keep drawing") this.#asking = false;
      return;
    }
    if (onSurface(from)) {
      this.#draw(from, to);
      return;
    }
    const button: Button | undefined = named(buttons, to);
    if (button === undefined || button !== named(buttons, from)) return;
    if (button === "save") this.#save(false);
    else if (button === "next") this.#save(true);
    else if (button === "undo") this.#undo();
    else if (button === "close") this.#close();
    else if (button !== "finish") this.#choose(button);
    else if (this.#path) this.#ink();
  }

  #key(code: string, modifiers: number) {
    const control = (modifiers & 2) !== 0;
    if (!this.open) {
      if (code === "KeyO") this.#start();
    } else if (code === "Enter" && (control || this.#asking))
      this.#save(control && (modifiers & 8) !== 0);
    else if (code === "Enter") {
      this.#placing = false;
      if (this.#path) this.#ink();
    } else if (code === "KeyZ" && control) {
      if (!this.#asking) this.#undo();
    } else if (code === "Escape") {
      // It drops a shape that is being placed, and else asks to close.
      if (this.#asking) this.#asking = false;
      else if (this.#placing) {
        this.#dropped = this.#polygon ?? [];
        this.#placing = false;
        this.#polygon = null;
        this.#count--;
        this.version++;
      } else if (this.#path) {
        this.#dropped = "path";
        this.#path = false;
      } else this.#close();
    }
  }
}

/** One of a list, by the next number of a seed. */
const pick = <T>(random: () => number, from: readonly T[]): T => {
  const found = from[Math.floor(random() * from.length)];
  if (found === undefined) throw new Error("nothing to pick from");
  return found;
};

/** An action at random: more often to look and to draw than the rest. */
function anyAction(random: () => number): unknown {
  // A coarse grid, so that a polygon's points come again to end or close it.
  const point = (): Point => [
    10 + 20 * Math.floor(random() * 3),
    10 + 20 * Math.floor(random() * 3),
  ];
  const click = (at: Point) => ({ click: at });
  const kinds: (() => unknown)[] = [
    ...Array.from({ length: 6 }, () => () => ({ look: "look.png" })),
    ...Array.from({ length: 6 }, () => () => ({ stroke: [point(), point()] })),
    ...Array.from({ length: 4 }, () => () => click(point())),
    () => ({ click: point(), count: pick(random, [2, 2, 3, 4]) }),
    () => ({ shot: "shot.png" }),
    () => click(pick(random, Object.values(buttons))),
    () => click(pick(random, Object.values(buttons))),
    () => click(pick(random, [buttons.save, buttons.next, buttons.close])),
    () => click(pick(random, Object.values(answers))),
    () => ({ stroke: [buttons.save, buttons.save] }),
    () => ({
      key: pick(random, [
        "O",
        "O",
        "Enter",
        "Enter",
        "Escape",
        "Mod+Enter",
        "Mod+Enter",
        "Mod+Shift+Enter",
        "Ctrl+Z",
        "Space",
        "P",
      ]),
    }),
    () => ({ label: pick(random, ["a", "b", "c", null]) }),
    () => ({ label: pick(random, ["a", "b", "c", null]) }),
  ];
  return pick(random, kinds)();
}

/**
 * The actions of one command. More often than not it is a step of the
 * recipe, sometimes with another action thrown in: opening the editor and
 * looking, drawing a little and looking, placing a shape, or saving. Else it
 * is a few actions of any kind, so that the hand meets what no recipe asks.
 */
function anyRun(random: () => number): unknown[] {
  const any = () => anyAction(random);
  if (random() < 0.4)
    return Array.from({ length: 1 + Math.floor(random() * 7) }, any);
  const look = { look: "look.png" };
  const point = (): Point => [
    10 + 20 * Math.floor(random() * 3),
    10 + 20 * Math.floor(random() * 3),
  ];
  const draws = () =>
    Array.from({ length: 1 + Math.floor(random() * 3) }, () =>
      random() < 0.5 ? { stroke: [point(), point()] } : { click: point() },
    );
  const save = () =>
    pick(random, [
      { key: "Mod+Enter" },
      { key: "Mod+Shift+Enter" },
      { click: buttons.save },
      { click: buttons.next },
    ]);
  const tool = () => ({
    click: pick(random, [
      buttons.pen,
      buttons.ellipse,
      buttons.polygon,
      buttons.path,
    ]),
  });
  const label = () => ({ label: pick(random, ["a", "b", "c", "d", null]) });
  const steps: (() => unknown[])[] = [
    () => [{ key: "O" }, look],
    () => [label(), { key: "O" }, look],
    () => [...draws(), look],
    () => [...draws(), look],
    () => [...draws(), look, save()],
    () => [tool(), ...draws(), { key: "Enter" }, look],
    () => [tool(), ...draws(), { click: buttons.finish }, look, save()],
    () => [look, save()],
    () => [save(), label()],
    // What goes wrong on the way: a shape dropped and brought back, under
    // another label at times, and an editor asked to close and kept open.
    () => [
      tool(),
      ...draws(),
      { key: "Escape" },
      ...(random() < 0.5 ? [label()] : []),
      { key: "Ctrl+Z" },
      random() < 0.5 ? { key: "Enter" } : { click: buttons.finish },
      look,
      save(),
    ],
    () => [
      tool(),
      ...draws(),
      { click: buttons.close },
      { key: "Escape" },
      save(),
    ],
  ];
  const actions = pick(random, steps)();
  if (random() < 0.2)
    actions.splice(Math.floor(random() * (actions.length + 1)), 0, any());
  return actions;
}

/** A label's sight in a row of the table. */
const sightOf = (row: Sight): Sight => ({
  gestures: row.gestures,
  looksBefore: row.looksBefore,
  looksAfter: row.looksAfter,
  mostBetweenLooks: row.mostBetweenLooks,
  sinceLook: row.sinceLook,
  editorClosed: row.editorClosed,
});

/** The table of a log, as costs.ts reads it from the file the hand wrote. */
const table = (log: readonly LogRecord[]) =>
  countCosts(parseLog(log.map((entry) => JSON.stringify(entry)).join("\n")));

/** A run's records up to its first `actions` actions. */
function upTo(records: readonly LogRecord[], actions: number): LogRecord[] {
  const kept: LogRecord[] = [];
  let left = actions;
  for (const entry of records) {
    if (left <= 0) break;
    kept.push({ ...entry, actions: entry.actions.slice(0, left) });
    left -= entry.actions.length;
  }
  return kept;
}

/**
 * Runs of the hand on a model editor, each a command of a few actions that
 * stops where one is refused, as hand.ts does, with the hand's state kept
 * from one to the next as its file keeps it. `after` is given the log and
 * the state once each run has ended, and `saved` the log up to each save,
 * with the labels that drew in the drawing it saved.
 */
async function session(
  seed: number,
  runs: number,
  after: (log: readonly LogRecord[], state: SavedState) => void,
  saved: (log: readonly LogRecord[], labels: (string | null)[]) => void,
): Promise<number> {
  const generator = seededRandom(seed);
  const random = () => generator.next();
  const editor = new Editor();
  const page: RunPage = {
    send: (method, params) => {
      editor.send(method, params);
      return Promise.resolve(undefined);
    },
    evaluate: () => Promise.reject(new Error("no page in this test")),
    exists: () => Promise.resolve(true),
    close: () => undefined,
  };
  const log: LogRecord[] = [];
  let state: SavedState | null = null;
  /** The labels under which the drawing in the editor was changed. */
  const drawers = new Set<string | null>();
  for (let count = 0; count < runs; count++) {
    const run: HandRun = new HandRun(
      page,
      state,
      (_page, at) => Promise.resolve(editor.read(at)),
      (_page, { shot, look }) =>
        Promise.resolve({ path: shot ?? look ?? "", width: 1, height: 1 }),
    );
    /** The saves of the run: those labels, and the actions up to each. */
    const saves: { labels: (string | null)[]; actions: number }[] = [];
    for (const [index, action] of anyRun(random).entries()) {
      const { saves: before, draft, version } = editor;
      try {
        await run.perform([action]);
      } catch (error) {
        if (!(error instanceof Refused)) throw error;
        break;
      }
      // The hand knows a polygon that is being placed from one that is ink.
      expect(run.polygon !== undefined, `seed ${String(seed)}`).toBe(
        editor.placing,
      );
      const { label } = run.recorder;
      if (editor.saves > before)
        saves.push({ labels: [...drawers.add(label)], actions: index + 1 });
      if (!editor.open || editor.draft !== draft) drawers.clear();
      else if (editor.version !== version) drawers.add(label);
    }
    const records = run.finish();
    for (const { labels, actions } of saves)
      saved([...log, ...upTo(records, actions)], labels);
    log.push(...records);
    // As hand.ts writes the state, and the next run reads it.
    state = parseState(JSON.parse(JSON.stringify(run.state)));
    if (state === null) throw new Error("the hand kept no state");
    after(log, state);
  }
  return editor.saves;
}

describe("the hand and the table", () => {
  // The hand warns of strokes that begin beside the drawing, as many here do.
  beforeEach(() => {
    vi.spyOn(console, "error").mockReturnValue();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const seeds = Array.from({ length: 40 }, (_, index) => index + 1);
  /** The commands of each session. */
  const runs = 80;
  const unseen: Sight = {
    gestures: 0,
    looksBefore: 0,
    looksAfter: 0,
    mostBetweenLooks: 0,
    sinceLook: 0,
    editorClosed: false,
  };

  it("keep the same sight of every label, run after run", async () => {
    for (const seed of seeds)
      await session(
        seed,
        runs,
        (log, state) => {
          const kept = new Map(state.seen?.sights);
          for (const row of table(log))
            expect(sightOf(row), `seed ${String(seed)}`).toEqual(
              kept.get(row.label) ?? unseen,
            );
        },
        () => undefined,
      );
  });

  it("call nothing blind that the hand let be saved", async () => {
    /** How each label stood in the table when it was saved. */
    const saved = { drawn: 0, empty: 0 };
    /** What the table made of every label, at the end of each session. */
    const found = new Map<string, number>();
    for (const seed of seeds) {
      let last: readonly LogRecord[] = [];
      await session(
        seed,
        runs,
        (log) => {
          last = log;
        },
        (log, labels) => {
          const rows = table(log).filter((row) => labels.includes(row.label));
          for (const row of rows) {
            const verdict = blind(row);
            expect(["no", "n/a"], `seed ${String(seed)}`).toContain(verdict);
            saved[verdict === "no" ? "drawn" : "empty"]++;
          }
        },
      );
      for (const row of table(last))
        found.set(blind(row), (found.get(blind(row)) ?? 0) + 1);
    }
    // What the hand refuses never happens, so an attempt given up with no
    // look after its last stroke is all the table has left to find.
    expect([...found.keys()].sort()).toEqual([
      "n/a",
      "no",
      "yes: no look after",
    ]);
    // The sessions do save drawings with strokes in them.
    expect(saved.drawn).toBeGreaterThan(200);
  });
});
