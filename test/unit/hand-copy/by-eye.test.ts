// The hand and the table hold one rule of copying by eye. Here the hand
// draws on a model of the editor, by actions drawn at random from a seed,
// and the table counts the log it wrote: the hand's own sight has to be the
// table's, nothing the hand let be saved may count as drawn blind, and the
// log has to count every stroke and shape that the model saw become ink.
//
// The hand and the table share the code of the rule, so both can be wrong
// together about what a look is or about what a key did. The model therefore
// keeps the rule's point for itself, from what happens in it and not from
// the log: which pictures showed its drawing, and what became ink since. By
// that, the hand must never let a drawing be saved, or its label change,
// with ink that no picture has shown, or let a label draw that was shown
// nothing first, or more than three times between two pictures that someone
// could have opened.
//
// The other way round, the hand must not refuse what the rule allows. So the
// model keeps a second account, of what the hand can be sure of, and a press
// or a drag on the drawing that this one allows has to be sent: the first
// press of a click at least, whatever its later presses meet.
//
// The model's editor takes its time over a save at times, as the real one
// can: it says that it is saving, and closes, or takes the next drawing,
// only once the save has ended. Some saves outlast the hand's patience and
// end under the next picture, which then shows the note and no drawing.
//
// An editor opens by a key, which the hand reads it after, or by the
// pointer: a second press on a symbol in the note, whose later presses reach
// the drawing; or a button that opens a draft which was kept, with ink in it
// that the hand never saw made. And the question that closing asks lies over
// the drawing, so that a press on its answer leaves the next on the drawing.
//
// The model is a second telling of the editor, so it can share a mistake
// with the hand. What the hand makes of the real editor, its focus and its
// keys above all, has to be seen in a session with Obsidian.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseAction, type Point } from "../../hand-copy/support/actions.ts";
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
  NotKnown,
  parseLog,
  Refused,
  type Costs,
  type EditorState,
  type LogRecord,
  type Sight,
} from "../../hand-copy/support/log.ts";
import { seededRandom } from "../../hand-copy/support/random.ts";

// The hand's pauses are a person's pace, which a model has no use for.
vi.mock("node:timers/promises", () => ({
  setTimeout: () => Promise.resolve(),
}));

type Shape = "ellipse" | "polygon" | "path";

/** The model's tools: the one chosen draws. */
type Tool = "draw" | Shape;

/** The model's buttons, each at a place to click, in the order Tab goes. */
const buttons = {
  draw: [10, 200],
  ellipse: [30, 200],
  polygon: [50, 200],
  path: [70, 200],
  finish: [90, 200],
  undo: [110, 200],
  redo: [130, 200],
  clear: [150, 200],
  save: [170, 200],
  next: [190, 200],
} satisfies Record<string, Point>;
type Button = keyof typeof buttons;
const isButton = (name: string): name is Button => Object.hasOwn(buttons, name);

/** The window's close button, which is none of Inkline's. */
const closeButton: Point = [210, 200];

/** In the note, with no editor open: the button that opens a kept draft. */
const recover: Point = [210, 300];

/**
 * The answers of the question that closing an unsaved drawing asks. The
 * question lies over the drawing, and the last of them on a place where a
 * press draws once the question has gone.
 */
const answers = {
  Save: [10, 300],
  Discard: [30, 300],
  "Keep drawing": [50, 50],
} satisfies Record<string, Point>;
type Answer = keyof typeof answers;

const same = ([ax, ay]: Point, [bx, by]: Point) => ax === bx && ay === by;

/** The names of the places given, in their order. */
const namesOf = <Name extends string>(places: Record<Name, Point>) =>
  Object.keys(places) as Name[];
const buttonNames = namesOf(buttons);
const answerNames = namesOf(answers);

/** The name of the place at a point, among those given. */
function named<Name extends string>(
  places: Record<Name, Point>,
  at: Point,
): Name | undefined {
  return namesOf(places).find((name) => same(places[name], at));
}

/** The model's window, and that of the settings, in CSS pixels. */
const windowSize = { width: 220, height: 400 };

/** The drawing is the top of the window, above the buttons. */
const drawingHeight = 100;
const onSurface = ([, y]: Point) => y < drawingHeight;

/** A stroke of ink, with its points if it is a polygon. */
interface Stroke {
  id: number;
  polygon: number[] | null;
}

/** A path that is being placed, or has ended and waits to be made ink. */
interface Path {
  points: number;
  ended: boolean;
}

/** A shape that is not ink yet: a polygon by its points, or a path. */
type Placed = number[] | Path;

const copyOf = (placed: Placed): Placed =>
  Array.isArray(placed) ? [...placed] : { ...placed };

/**
 * A model of Inkline's editor, as far as the hand's logger reads it: a
 * drawing of strokes with its history, shapes that are placed before they
 * are ink, the focus that Enter and Space act on, saving, and the question
 * that closing an unsaved drawing asks. It is written from the editor's
 * session and modal, and it counts for itself what became ink.
 */
class Editor {
  open = false;
  /** How many times a drawing was saved. */
  saves = 0;
  /** Which drawing the editor holds: another after each it starts. */
  draft = 0;
  /** How many strokes and shapes became ink, which Undo and Redo add none to. */
  inked = 0;
  /**
   * Strokes and shapes that became ink in the drawing the editor holds, and
   * that no picture has shown since.
   */
  unshown = 0;
  /** Saves of a drawing with such ink, or with a shape still being placed. */
  blindSaves = 0;
  /** How many pictures showed the drawing. */
  pictures = 0;
  /** How many times the pointer was pressed in the window. */
  presses = 0;
  /**
   * How long the next save takes: the times that the editor is read,
   * pictured, or sent a press or a key before the save ends, with 0 for at
   * once; or "picture" for a save that goes on whatever else comes, and
   * ends under the next picture that is taken.
   */
  lag: number | "picture" = 0;
  /** The save that is running: what follows it, and what it still takes. */
  #saving: {
    then: "close" | "next" | "stay";
    left: number | "picture";
  } | null = null;
  #strokes: Stroke[] = [];
  /** The drawings that Undo goes back to, and those Redo goes on to. */
  #earlier: Stroke[][] = [];
  #later: Stroke[][] = [];
  #ids = 0;
  #tool: Tool = "draw";
  #placed: Placed | null = null;
  /**
   * The shape that Esc or Clear dropped, which Undo brings back, with the
   * drawing if Clear took that as well, until something else is drawn or
   * another tool chosen.
   */
  #dropped: { placed: Placed; cleared: boolean } | null = null;
  #asking = false;
  /** The answer that has the focus while the question is open. */
  #answer: Answer = "Save";
  #focus: "surface" | "body" | Button = "surface";
  /** The strokes as they were last saved, or none. */
  #saved = "[]";
  #pressed: Point | null = null;

  /** Whether a polygon is being placed, which the draft does not say. */
  get placing(): boolean {
    return this.open && Array.isArray(this.#placed);
  }

  /** Whether a polygon or a path is being placed, which is not ink yet. */
  get shaping(): boolean {
    return this.open && this.#placed !== null;
  }

  /** Whether a save is running, which can close the editor when it ends. */
  get saving(): boolean {
    return this.#saving !== null;
  }

  /** Whether a press at a point is one on the drawing, as things stand. */
  drawsAt(at: Point): boolean {
    return this.open && !this.#asking && !this.saving && onSurface(at);
  }

  /**
   * A picture is taken of the window, or of a part of it. If it shows the
   * drawing or some of it, that has no ink left which nothing has shown. The
   * question that closing asks lies over the drawing, and a save that ends
   * first can leave no drawing to show.
   */
  picture(clip: readonly number[] | undefined): void {
    this.#pass(true);
    const [left = 0, top = 0, width = 0, height = 0] = clip ?? [
      0,
      0,
      windowSize.width,
      windowSize.height,
    ];
    const shows =
      this.open &&
      !this.#asking &&
      width > 0 &&
      height > 0 &&
      left < windowSize.width &&
      left + width > 0 &&
      top < drawingHeight &&
      top + height > 0;
    if (!shows) return;
    this.pictures++;
    this.unshown = 0;
  }

  #enabled(button: Button): boolean {
    if (button === "finish")
      return this.#placed !== null && !Array.isArray(this.#placed);
    if (button === "undo")
      return (
        this.#placed !== null ||
        this.#dropped !== null ||
        this.#earlier.length > 0
      );
    if (button === "redo") return this.#later.length > 0;
    if (button === "clear")
      return this.#strokes.length > 0 || this.#placed !== null;
    return true;
  }

  /**
   * The strokes a draft holds: the ink, and a polygon that is being placed
   * as if it were ink. The editor keeps a draft only of a drawing that
   * differs from the one last saved.
   */
  #draft(): Stroke[] {
    const polygon = Array.isArray(this.#placed) ? this.#placed : null;
    const strokes = [
      ...this.#strokes,
      ...(polygon ? [{ id: 0, polygon }] : []),
    ];
    return JSON.stringify(strokes) === this.#saved ? [] : strokes;
  }

  /** Whether closing has something to ask about. */
  get #unsaved(): boolean {
    return this.#draft().length > 0 || this.#placed !== null;
  }

  /**
   * Time passes, as the editor is read, pictured, or sent a press or a key,
   * and the save that is running may end before that. The editor then
   * closes, or takes the next drawing, unless the drawing has changed since
   * it was saved.
   */
  #pass(pictured = false) {
    const saving = this.#saving;
    if (saving === null) return;
    if (saving.left === "picture" ? !pictured : --saving.left > 0) return;
    this.#saving = null;
    if (saving.then !== "stay" && !this.#unsaved) this.#after(saving.then);
  }

  /** What follows a save that has ended: no editor, or the next drawing. */
  #after(then: "close" | "next") {
    if (then === "next") this.#start();
    else this.#leave();
  }

  /** What the hand's logger reads, with what is under a point. */
  read(at: Point | undefined): EditorState | null {
    this.#pass();
    if (!this.open) return null;
    const strokes = this.#draft();
    const last = strokes.at(-1)?.polygon ?? null;
    const pushed = this.#asking
      ? undefined
      : at
        ? named(buttons, at)
        : isButton(this.#focus)
          ? this.#focus
          : undefined;
    return {
      id: `d${String(this.draft)}`,
      shape: this.#tool === "draw" ? undefined : this.#tool,
      count: strokes.length,
      drawing: JSON.stringify(strokes),
      polygon: last ? [...last] : null,
      path: this.#placed !== null && !Array.isArray(this.#placed),
      surface: !this.#asking && at !== undefined && onSurface(at),
      button:
        pushed !== undefined && this.#enabled(pushed) ? pushed : undefined,
      answer: this.#asking
        ? at
          ? named(answers, at)
          : this.#answer
        : undefined,
      asking: this.#asking,
      surfaceFocused: !this.#asking && this.#focus === "surface",
      saving: this.#saving !== null,
      area: [0, 0, windowSize.width, drawingHeight],
    };
  }

  /** Takes the input that the hand sends to the page. */
  send(method: string, params: object | undefined): void {
    if (!isRecord(params)) return;
    if (method === "Input.dispatchMouseEvent") {
      const at: Point = [Number(params.x), Number(params.y)];
      if (params.type === "mousePressed") {
        this.#pass();
        this.#pressed = at;
        this.presses++;
      }
      if (params.type !== "mouseReleased" || !this.#pressed) return;
      this.#release(this.#pressed, at, Number(params.clickCount));
      this.#pressed = null;
    } else if (
      method === "Input.dispatchKeyEvent" &&
      (params.type === "rawKeyDown" || params.type === "keyDown")
    ) {
      const code = String(params.code);
      // A modifier that goes down is a part of the key it is held for.
      if (!/^(?:Alt|Control|Meta|Shift)Left$/.test(code)) this.#pass();
      this.#key(code, Number(params.modifiers));
    }
  }

  /** Opens on an empty drawing, with the tool that was chosen last. */
  #start() {
    this.open = true;
    this.draft++;
    this.#strokes = [];
    this.#earlier = [];
    this.#later = [];
    this.#placed = null;
    this.#dropped = null;
    this.#asking = false;
    this.#saved = "[]";
    this.#focus = "surface";
    this.#saving = null;
    this.unshown = 0;
  }

  /**
   * Opens on a draft that was kept: strokes that became ink before this
   * session, the last of them a polygon, as a draft holds one whether it was
   * ink or still being placed when it was kept. Here it is ink.
   */
  #recover() {
    this.#start();
    this.#strokes = [
      { id: ++this.#ids, polygon: null },
      { id: ++this.#ids, polygon: [10, 10, 30, 10] },
    ];
  }

  #leave() {
    this.open = false;
    this.#asking = false;
    this.#saving = null;
    this.unshown = 0;
  }

  /** Puts another drawing in place of this one, as a step Undo takes back. */
  #step(strokes: Stroke[]) {
    this.#earlier.push(this.#strokes);
    this.#later = [];
    this.#strokes = strokes;
    this.#dropped = null;
  }

  /** A stroke or a shape becomes ink. */
  #ink(polygon: number[] | null) {
    this.inked++;
    this.unshown++;
    this.#step([...this.#strokes, { id: ++this.#ids, polygon }]);
  }

  /** Makes a shape that is being placed ink as it is, if there is one. */
  #end() {
    const placed = this.#placed;
    if (placed === null) return;
    this.#placed = null;
    this.#ink(Array.isArray(placed) ? placed : null);
  }

  /**
   * Saving makes a shape that is being placed ink as it is. Only one save
   * runs at a time.
   */
  #save(then: "close" | "next" | "stay") {
    if (this.#saving !== null) return;
    if (this.unshown > 0 || this.#placed !== null) this.blindSaves++;
    this.#end();
    this.saves++;
    this.#asking = false;
    // A saved drawing has no draft, until it differs again. A shape that
    // was dropped before stays for Undo to bring back.
    this.#saved = JSON.stringify(this.#strokes);
    if (this.lag !== 0) this.#saving = { then, left: this.lag };
    else if (then !== "stay") this.#after(then);
  }

  #close() {
    if (!this.#unsaved) this.#leave();
    else {
      this.#asking = true;
      this.#answer = "Save";
    }
  }

  #answerWith(answer: Answer) {
    if (answer === "Save") this.#save("close");
    else if (answer === "Discard") this.#leave();
    else this.#asking = false;
  }

  #back() {
    const earlier = this.#earlier.pop();
    if (earlier === undefined) return;
    this.#later.push(this.#strokes);
    this.#strokes = earlier;
  }

  /** Delete takes back a step of a shape being placed, as Undo does. */
  #takeBack() {
    if (this.#placed !== null) this.#undo();
  }

  /**
   * Undo takes back the last corner of a polygon being placed, and the
   * polygon with its only one; or a path's last step, its ending or a point;
   * or brings back the shape that was dropped, with the drawing if Clear
   * took it; or else goes back a step.
   */
  #undo() {
    const placed = this.#placed;
    if (Array.isArray(placed)) {
      placed.length -= 2;
      if (placed.length === 0) this.#placed = null;
    } else if (placed !== null) {
      if (placed.ended) placed.ended = false;
      else if (--placed.points === 0) this.#placed = null;
    } else if (this.#dropped !== null) {
      const dropped = this.#dropped;
      this.#dropped = null;
      if (dropped.cleared) this.#back();
      this.#placed = copyOf(dropped.placed);
    } else this.#back();
  }

  #redo() {
    if (this.#placed !== null) return;
    const later = this.#later.pop();
    if (later === undefined) return;
    this.#earlier.push(this.#strokes);
    this.#strokes = later;
    this.#dropped = null;
  }

  /** Esc drops a shape that is being placed, for Undo to bring back. */
  #drop() {
    const placed = this.#placed;
    if (placed === null) return;
    this.#dropped = { placed: copyOf(placed), cleared: false };
    this.#placed = null;
  }

  /**
   * Clear drops a shape that is being placed and removes every stroke, as
   * one step that Undo takes back with the shape. With no stroke to remove,
   * it leaves a shape that was dropped before to come back.
   */
  #clear() {
    const placed = this.#placed;
    this.#drop();
    if (this.#strokes.length === 0) return;
    this.#step([]);
    if (placed !== null)
      this.#dropped = { placed: copyOf(placed), cleared: true };
  }

  /** Chooses a tool, which makes a shape being placed ink. */
  #choose(tool: Tool) {
    if (tool === this.#tool) return;
    this.#end();
    this.#tool = tool;
    this.#dropped = null;
  }

  #draw(from: Point, to: Point) {
    const placed = this.#placed;
    if (this.#tool === "draw") this.#ink(null);
    else if (this.#tool === "ellipse") {
      if (!same(from, to)) this.#ink(null);
    } else if (this.#tool === "path") {
      // A press beside a path that waits to be made ink does nothing.
      if (placed !== null && !Array.isArray(placed)) {
        if (!placed.ended) placed.points++;
      } else {
        this.#placed = { points: 1, ended: false };
        this.#dropped = null;
      }
    } else if (!Array.isArray(placed)) {
      this.#placed = [...to];
      this.#dropped = null;
    } else {
      const [x = 0, y = 0] = placed;
      const [lastX = 0, lastY = 0] = placed.slice(-2);
      // On its last point it ends as it is, and on its first it closes.
      if (same([lastX, lastY], to)) this.#end();
      else {
        const closes = placed.length >= 6 && same([x, y], to);
        placed.push(...to);
        if (closes) this.#end();
      }
    }
  }

  #push(button: Button) {
    if (!this.#enabled(button)) return;
    if (button === "save") this.#save("close");
    else if (button === "next") this.#save("next");
    else if (button === "undo") this.#undo();
    else if (button === "redo") this.#redo();
    else if (button === "clear") this.#clear();
    else if (button === "finish") {
      this.#end();
      // The button is off now, and gives the drawing the focus back.
      this.#focus = "surface";
    } else this.#choose(button);
  }

  #release(from: Point, to: Point, clicks: number) {
    if (!this.open) {
      // In the note: the button that opens a draft which was kept, and a
      // symbol where the drawing comes to lie, which a second press opens.
      if (same(from, recover) && same(to, recover)) this.#recover();
      else if (clicks === 2 && onSurface(from) && same(from, to)) this.#start();
      return;
    }
    if (this.#asking) {
      const answer = named(answers, to);
      if (answer !== undefined && answer === named(answers, from))
        this.#answerWith(answer);
      return;
    }
    if (onSurface(from)) {
      this.#focus = "surface";
      this.#draw(from, to);
      return;
    }
    if (same(from, closeButton)) {
      // It takes the focus from the drawing, and gives it to nothing.
      this.#focus = "body";
      if (same(to, closeButton)) this.#close();
      return;
    }
    const button = named(buttons, to);
    if (button === undefined || button !== named(buttons, from)) return;
    if (!this.#enabled(button)) return;
    this.#focus = button;
    this.#push(button);
  }

  /** Tab goes from the drawing through the buttons, and round again. */
  #tab() {
    const ring = ["surface", ...buttonNames] as const;
    const at = this.#focus === "body" ? -1 : ring.indexOf(this.#focus);
    this.#focus = ring[(at + 1) % ring.length] ?? "surface";
  }

  #key(code: string, modifiers: number) {
    const control = (modifiers & 2) !== 0;
    const shift = (modifiers & 8) !== 0;
    if (!this.open) {
      if (code === "KeyO" && !control) this.#start();
      return;
    }
    // The question takes every key: its buttons, Tab between them, and Esc.
    if (this.#asking) {
      if (code === "Enter" || code === "Space") this.#answerWith(this.#answer);
      else if (code === "Escape") this.#answerWith("Keep drawing");
      else if (code === "Tab") {
        const at = answerNames.indexOf(this.#answer);
        this.#answer = answerNames[(at + 1) % answerNames.length] ?? "Save";
      }
      return;
    }
    if (control) {
      if (code === "Enter") this.#save(shift ? "next" : "close");
      else if (code === "KeyS") this.#save("stay");
      else if (code === "KeyZ" && shift) this.#redo();
      else if (code === "KeyZ") this.#undo();
      else if (code === "KeyY") this.#redo();
      else if (code === "Delete" || code === "Backspace") this.#clear();
      else if (code === "Space" && isButton(this.#focus))
        this.#push(this.#focus);
    } else if (code === "Delete" || code === "Backspace") this.#takeBack();
    else if (code === "Escape") {
      // It drops a shape that is being placed, and else asks to close.
      if (this.#placed !== null) this.#drop();
      else this.#close();
    } else if (code === "Tab") this.#tab();
    else if (code === "Enter" || code === "Space") {
      // A button with the focus is pushed; Enter on the drawing ends a
      // path, which then waits, or makes a shape ink.
      if (isButton(this.#focus)) this.#push(this.#focus);
      else if (code === "Enter" && !shift && this.#focus === "surface") {
        const placed = this.#placed;
        if (placed !== null && !Array.isArray(placed) && !placed.ended)
          placed.ended = true;
        else this.#end();
      }
    } else if (code === "KeyD") this.#choose("draw");
    else if (code === "KeyO") this.#choose("ellipse");
    else if (code === "KeyL") this.#choose("polygon");
    else if (code === "KeyP") this.#choose("path");
  }
}

/** One of a list, by the next number of a seed. */
const pick = <T>(random: () => number, from: readonly T[]): T => {
  const found = from[Math.floor(random() * from.length)];
  if (found === undefined) throw new Error("nothing to pick from");
  return found;
};

/** Keys that make no ink: Esc, Clear's, those that take back, and Tab. */
const sparing = [
  "Escape",
  "Mod+Delete",
  "Mod+Backspace",
  "Delete",
  "Backspace",
  "Ctrl+Z",
  "Tab",
].map((key) => ({ key }));

/** The window of the settings, which holds no drawing. */
const settings = "Settings";

/** Pictures that show none of the drawing: its buttons, and beside it. */
const misses = [
  { look: "look.png", clip: [0, 150, windowSize.width, 100] },
  { shot: "shot.png", clip: [windowSize.width, 0, 100, drawingHeight] },
];

/** Pictures of a part of the window that holds some of the drawing. */
const parts = [
  { look: "look.png", clip: [0, drawingHeight - 10, windowSize.width, 200] },
  { shot: "shot.png", clip: [100, 0, 50, 50] },
];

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
    () => pick(random, parts),
    () => pick(random, misses),
    () => pick(random, misses),
    () => ({ window: pick(random, [settings, settings, "main", null]) }),
    () => click(pick(random, Object.values(buttons))),
    () => click(pick(random, Object.values(buttons))),
    () => click(pick(random, [buttons.save, buttons.next, closeButton])),
    () => click(pick(random, Object.values(answers))),
    () => click(recover),
    () => ({ stroke: [buttons.save, buttons.save] }),
    ...Array.from({ length: 3 }, () => () => ({
      key: pick(random, [
        "O",
        "O",
        "L",
        "P",
        "D",
        "Enter",
        "Enter",
        "Shift+Enter",
        "Space",
        "Tab",
        "Tab",
        "Tab",
        "Escape",
        "Delete",
        "Backspace",
        "Mod+Delete",
        "Mod+Backspace",
        "Mod+Enter",
        "Mod+Shift+Enter",
        "Shift+Mod+Enter",
        "Mod+S",
        "Ctrl+Z",
        "Ctrl+Z",
        "Mod+Shift+Z",
        "Mod+Y",
      ]),
    })),
    () => ({ label: pick(random, ["a", "b", "c", null]) }),
    () => ({ label: pick(random, ["a", "b", "c", null]) }),
  ];
  return pick(random, kinds)();
}

/** A step of the sessions: a command's actions, or those of several. */
type Step = unknown[] | { commands: unknown[][]; lag: Editor["lag"] };

/**
 * The actions of the next command, or of the next few where a step takes
 * more than one, with how long the editor's saves take meanwhile. More often
 * than not it is a step of the recipe, sometimes with another action thrown
 * in: opening the editor and looking, drawing a little and looking, placing
 * a shape, or saving. Else it is a few actions of any kind, so that the hand
 * meets what no recipe asks. With no editor open, it mostly opens one, as a
 * person would: by its key, by a second press on a symbol in the note, at
 * times with presses to spare, or on a draft that was kept. Every command
 * begins in the main window, as every run of the hand does.
 */
function anyStep(random: () => number, open: boolean): Step {
  const any = () => anyAction(random);
  const look = { look: "look.png" };
  const label = () => ({ label: pick(random, ["a", "b", "c", "d", null]) });
  const point = (): Point => [
    10 + 20 * Math.floor(random() * 3),
    10 + 20 * Math.floor(random() * 3),
  ];
  /** A label that nothing has been shown to yet. */
  const fresh = () => ({ label: `new ${String(Math.floor(random() * 1000))}` });
  if (!open && random() < 0.7) {
    const labelled = random() < 0.5 ? [label()] : [];
    const how = random();
    if (how < 0.5) return [...labelled, { key: "O" }, look];
    // The presses after the second reach the drawing of the editor that it
    // opened, under a label that has seen nothing of it, or too many.
    if (how < 0.8)
      return [
        ...(random() < 0.5 ? [fresh()] : labelled),
        { click: point(), count: pick(random, [2, 2, 3, 3, 4, 6]) },
        look,
      ];
    // The hand has not read the editor that the press opens, nor seen its
    // ink made: it gives the press up, and after a look goes on with a
    // polygon there that is ink, whatever its draft looks like.
    return {
      lag: 0,
      commands: [
        [...labelled, { click: recover }],
        [look],
        [
          pick(random, [
            { key: "Enter" },
            { key: "L" },
            { click: buttons.polygon },
            { click: point() },
          ]),
          look,
        ],
        [
          pick(random, [
            { key: "Mod+Enter" },
            { key: "Mod+S" },
            { click: buttons.save },
          ]),
        ],
      ],
    };
  }
  if (random() < 0.4)
    return Array.from({ length: 1 + Math.floor(random() * 7) }, any);
  const draws = () =>
    Array.from({ length: 1 + Math.floor(random() * 3) }, () =>
      random() < 0.5 ? { stroke: [point(), point()] } : { click: point() },
    );
  const save = () =>
    pick(random, [
      { key: "Mod+Enter" },
      { key: "Mod+Shift+Enter" },
      { key: "Mod+S" },
      { click: buttons.save },
      { click: buttons.next },
    ]);
  // A shape tool, which may be chosen already.
  const tool = () => ({
    click: pick(random, [buttons.ellipse, buttons.polygon, buttons.path]),
  });
  const tab = { key: "Tab" };
  /** Actions in the window of the settings, and back to the drawing's. */
  const elsewhere = (...actions: unknown[]) => [
    { window: settings },
    ...actions,
    { window: "main" },
  ];
  /** Tab from the drawing to a button, which Enter or Space then pushes. */
  const pushed = (button: keyof typeof buttons) => [
    ...Array.from(
      { length: Object.keys(buttons).indexOf(button) + 1 },
      () => tab,
    ),
    { key: pick(random, ["Enter", "Space"]) },
  ];
  const steps: (() => Step)[] = [
    () => [{ key: "O" }, look],
    () => [label(), { key: "O" }, look],
    () => [...draws(), look],
    () => [{ key: "D" }, ...draws(), look],
    () => [{ key: "D" }, ...draws(), look, save()],
    () => [...draws(), look, save()],
    () => [tool(), ...draws(), { key: "Enter" }, look],
    () => [tool(), ...draws(), { click: buttons.finish }, look, save()],
    () => [look, save()],
    () => [save(), label()],
    // Saving from the keyboard alone: Tab to Save or Next, and push it.
    () => [...draws(), look, ...pushed(pick(random, ["save", "next"]))],
    () => [...draws(), ...pushed(pick(random, ["save", "next"]))],
    // What goes wrong on the way: a shape dropped and brought back, under
    // another label at times, and an editor asked to close and kept open.
    () => [
      tool(),
      ...draws(),
      {
        key: pick(random, ["Escape", "Mod+Delete", "Mod+Backspace", "Delete"]),
      },
      ...(random() < 0.5 ? [label()] : []),
      ...(random() < 0.5 ? [{ key: "Ctrl+Z" }] : pushed("undo")),
      random() < 0.5 ? { key: "Enter" } : { click: buttons.finish },
      look,
      save(),
    ],
    () => [
      tool(),
      ...draws(),
      { click: closeButton },
      pick(random, [{ key: "Escape" }, { click: answers["Keep drawing"] }]),
      { key: "Enter" },
      save(),
    ],
    // A shape dropped, and brought back after a save that left the editor
    // open, which keeps what was dropped.
    () => [
      ...draws(),
      tool(),
      ...draws(),
      { key: "Escape" },
      look,
      { key: "Mod+S" },
      { key: "Ctrl+Z" },
      save(),
    ],
    // A shape brought back under a label that has not looked, which may
    // not become ink there, but may be dropped again.
    () => [
      tool(),
      ...draws(),
      { key: "Escape" },
      fresh(),
      { key: "Ctrl+Z" },
      pick(random, sparing),
    ],
    // Enter would make it ink there, which the label has seen nothing for.
    () => [
      tool(),
      ...draws(),
      { key: "Escape" },
      fresh(),
      { key: "Ctrl+Z" },
      { key: "Enter" },
    ],
    // An attempt given up with a shape still being placed.
    () => [
      tool(),
      ...draws(),
      { click: closeButton },
      pick(random, [{ click: answers.Discard }, { key: "Tab" }]),
      { key: "Enter" },
    ],
    // A polygon whose corners Undo or Delete takes back one by one, then a
    // save.
    () => [
      { click: buttons.polygon },
      { click: point() },
      { key: pick(random, ["Ctrl+Z", "Delete"]) },
      { key: pick(random, ["Ctrl+Z", "Backspace"]) },
      save(),
    ],
    // A picture that shows none of the drawing, or one of another window,
    // is no look at it: not after what was drawn, and not before it.
    () => [...draws(), pick(random, misses), save()],
    () => [...draws(), ...elsewhere(look), save()],
    () => [...draws(), pick(random, parts), save()],
    // Neither is one with the question that closing asks over the drawing.
    () => [
      ...draws(),
      { click: closeButton },
      look,
      pick(random, [{ click: answers.Save }, { key: "Enter" }]),
    ],
    () => [fresh(), pick(random, misses)],
    () => [fresh(), { window: settings }, look],
    () => [fresh(), look],
    // The label changes in another window, with the drawing as it was left:
    // a polygon being placed, or strokes that nothing has shown.
    () => [
      { click: buttons.polygon },
      { click: point() },
      ...elsewhere(label()),
      save(),
    ],
    () => [...draws(), ...elsewhere({ key: "Mod+Enter" }, label()), save()],
    // The key of Save or of Next, which the question that closing asks takes
    // for the button that has its focus: after one Tab that discards the
    // drawing, and after two it keeps it, with nothing saved.
    () => [
      ...draws(),
      { click: closeButton },
      ...Array.from({ length: pick(random, [1, 2, 2]) }, () => tab),
      { key: pick(random, ["Mod+Enter", "Mod+Shift+Enter"]) },
      label(),
      save(),
    ],
    // A save that outlasts the hand's patience, under a label that has seen
    // nothing yet, and that ends under the picture taken next: it shows the
    // note and no drawing, so the label has still seen nothing to draw by in
    // the editor it opens then.
    () => ({
      lag: "picture",
      commands: [
        [...draws(), look],
        [fresh(), { key: "Mod+Enter" }],
        [look],
        [{ key: "O" }, ...draws(), look],
      ],
    }),
  ];
  const step = pick(random, steps)();
  if (Array.isArray(step) && random() < 0.2)
    step.splice(Math.floor(random() * (step.length + 1)), 0, any());
  return step;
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

/**
 * What someone watching the model knows of each label: the pictures that
 * showed it the drawing, and the ink it made, as they happened and not as
 * the log tells them. Nobody has opened a picture before its command ends,
 * and it shows nothing of ink that the command made after it.
 */
class Watcher {
  /** The labels that a picture had shown the drawing when a command ended. */
  #shown = new Set<string | null>();
  /** In the command under way: the labels of pictures that no ink followed. */
  #pictured = new Set<string | null>();
  /** Each label's ink since a command last ended with such a picture. */
  #since = new Map<string | null, number>();

  /** A picture under the label showed the drawing. */
  picture(label: string | null): void {
    this.#pictured.add(label);
  }

  /**
   * The label made ink. Whether it had been shown the drawing by then, and
   * how much ink it has made since a picture could last be opened.
   */
  ink(label: string | null, count: number) {
    this.#pictured.clear();
    const since = (this.#since.get(label) ?? 0) + count;
    this.#since.set(label, since);
    return { shown: this.#shown.has(label), since };
  }

  /**
   * Whether the rule lets the label draw now: it has been shown the drawing,
   * and has made ink fewer than three times since a picture could last be
   * opened.
   */
  mayDraw(label: string | null): boolean {
    return this.#shown.has(label) && (this.#since.get(label) ?? 0) < 3;
  }

  /**
   * The command ends, and its pictures can be opened, unless they are not
   * `counted` on. Says whether there was one to open.
   */
  end(counted = true): boolean {
    const opened = counted && this.#pictured.size > 0;
    if (opened) {
      for (const label of this.#pictured) this.#shown.add(label);
      this.#since.clear();
    }
    this.#pictured.clear();
    return opened;
  }
}

/** Where an action first presses the pointer, if it names the place. */
function pressedAt(value: unknown): Point | undefined {
  const action = parseAction(value);
  const at =
    "stroke" in action
      ? action.stroke[0]
      : "click" in action
        ? action.click
        : undefined;
  return at === "here" ? undefined : at;
}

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
 * stops where one is refused, whole or between two presses of a click, or
 * where the hand gives up on an action whose end it cannot read, as hand.ts
 * does, with the hand's state kept from one to the next as its file keeps
 * it. What such an action did before it stopped is held to the model's
 * account like any other. The editor takes its time over the saves of some
 * commands. `after` is given the log, the state, and how many strokes and
 * shapes the model has seen become ink, once each run has ended, and `saved`
 * the log up to each save, with the labels that drew in the drawing it
 * saved. All the while, the model's own account of the rule has to hold, as
 * {@link Watcher} and the model keep it, and the hand has to send what a
 * stricter account of the same kind allows. Gives how many presses and drags
 * that account allowed.
 */
async function session(
  seed: number,
  runs: number,
  after: (log: readonly LogRecord[], state: SavedState, inked: number) => void,
  saved: (log: readonly LogRecord[], labels: (string | null)[]) => void,
): Promise<number> {
  const generator = seededRandom(seed);
  const random = () => generator.next();
  const editor = new Editor();
  const watcher = new Watcher();
  /**
   * What the hand can be sure of, which is less than what happened: it
   * counts on no picture taken while a save ran, which can close the editor
   * under one, and on none of a command that ended with an action whose
   * effect it does not know. After such a command it knows nothing of the
   * drawing until a picture of a later one can be opened. What this account
   * allows, the rule gives the hand no reason to refuse.
   */
  const sure = new Watcher();
  let lost = false;
  let allowances = 0;
  /** A window: the main one, whose input the editor takes, or another. */
  const windowOf = (main: boolean): RunPage => ({
    send: (method, params) => {
      if (main) editor.send(method, params);
      return Promise.resolve(undefined);
    },
    evaluate: () => Promise.reject(new Error("no page in this test")),
    exists: () => Promise.resolve(true),
    size: () => Promise.resolve(windowSize),
    close: () => undefined,
  });
  const page = windowOf(true);
  const other = windowOf(false);
  const log: LogRecord[] = [];
  let state: SavedState | null = null;
  /** The labels that made ink in the drawing the editor holds. */
  const drawers = new Set<string | null>();
  /** The commands still to come of a step that takes more than one. */
  const coming: unknown[][] = [];
  for (let count = 0; count < runs; count++) {
    if (coming.length === 0) {
      const step = anyStep(random, editor.open);
      // Mostly a save ends at once, or within the hand's patience.
      editor.lag = Array.isArray(step)
        ? pick(random, [0, 0, 0, 1, 2, 3, "picture"])
        : step.lag;
      coming.push(...(Array.isArray(step) ? [step] : step.commands));
    }
    const run: HandRun = new HandRun(
      page,
      state,
      (from, at) => Promise.resolve(from === page ? editor.read(at) : null),
      (from, { shot, look, clip }) => {
        if (from === page) editor.picture(clip);
        return Promise.resolve({
          path: shot ?? look ?? "",
          width: 1,
          height: 1,
        });
      },
      (title) => Promise.resolve(title === undefined ? page : other),
    );
    // Two more readings of an editor that is saving, and no more.
    run.patience = 100;
    /** The saves of the run: those labels, and the actions up to each. */
    const saves: { labels: (string | null)[]; actions: number }[] = [];
    /** Whether the hand is in the main window, where every command begins. */
    let inMain = true;
    /** Whether the command ended with an action whose effect is not known. */
    let gaveUp = false;
    for (const [index, action] of (coming.shift() ?? []).entries()) {
      const { saves: before, draft, inked, pictures, presses } = editor;
      const { label: from } = run.recorder;
      /** Whether a save is running, which can end under whatever comes. */
      const { saving } = editor;
      const at = pressedAt(action);
      /** Whether this is a press or a drag on the drawing that may draw. */
      const allowed =
        inMain &&
        !lost &&
        at !== undefined &&
        editor.drawsAt(at) &&
        sure.mayDraw(from);
      /** Whether the drawing holds what its label has still to be shown. */
      const waits = editor.unshown > 0 || editor.shaping;
      const where = `seed ${String(seed)}, command ${String(count + 1)}, action ${String(index + 1)}`;
      /** How the command ended at this action, if it did. */
      let ended: "refused" | "not known" | undefined;
      try {
        await run.perform([action]);
      } catch (error) {
        // A save that did not end, or a press into an editor that the hand
        // had not read: it has sent nothing since.
        if (error instanceof NotKnown) ended = "not known";
        else if (error instanceof Refused) {
          // What can make no ink is never refused, so that a shape which
          // may not become ink can always be dropped or left as it is.
          expect(sparing, where).not.toContainEqual(action);
          ended = "refused";
        } else throw error;
      }
      // The hand knows a polygon that is being placed from one that is ink.
      expect(run.polygon !== undefined, where).toBe(editor.placing);
      // What the rule allows is sent: a drag, or the first press of a
      // click, which may still stop before a later one.
      if (allowed) expect(editor.presses, where).toBeGreaterThan(presses);
      allowances += Number(allowed);
      const { label } = run.recorder;
      // The model's own account of the rule: nothing is saved, and no label
      // changes, with ink that no picture has shown or a shape that is not
      // ink yet; and a label draws only after a picture that it could have
      // opened, and three times at most before the next.
      expect(editor.blindSaves, where).toBe(0);
      if (label !== from) expect(waits, where).toBe(false);
      if (editor.pictures > pictures) {
        watcher.picture(label);
        if (!saving) sure.picture(label);
      }
      if (editor.inked > inked) {
        const { shown, since } = watcher.ink(label, editor.inked - inked);
        expect(shown, where).toBe(true);
        expect(since, where).toBeLessThanOrEqual(3);
        sure.ink(label, editor.inked - inked);
      }
      const { window } = isRecord(action) ? action : {};
      if (window !== undefined && !ended)
        inMain = window === null || window === "main";
      // A save that the hand gave up waiting for is logged as an action
      // that failed, after which the table takes no look for having
      // followed its label's strokes: there it errs towards blind.
      if (editor.saves > before && ended !== "not known")
        saves.push({ labels: [...drawers.add(label)], actions: index + 1 });
      if (!editor.open || editor.draft !== draft) drawers.clear();
      else if (editor.inked > inked) drawers.add(label);
      gaveUp = ended === "not known";
      if (ended) break;
    }
    const records = run.finish();
    watcher.end();
    if (gaveUp) lost = true;
    if (sure.end(!gaveUp)) lost = false;
    for (const { labels, actions } of saves)
      saved([...log, ...upTo(records, actions)], labels);
    log.push(...records);
    // As hand.ts writes the state, and the next run reads it.
    state = parseState(JSON.parse(JSON.stringify(run.state)));
    if (state === null) throw new Error("the hand kept no state");
    after(log, state, editor.inked);
  }
  return allowances;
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
  const runs = 100;
  const unseen: Sight = {
    gestures: 0,
    looksBefore: 0,
    looksAfter: 0,
    mostBetweenLooks: 0,
    sinceLook: 0,
    editorClosed: false,
  };

  it("agree on what each label has seen and drawn, and that no saved drawing was blind", async () => {
    let counted = 0;
    let allowed = 0;
    /** How each label stood in the table when it was saved. */
    const saved = { drawn: 0, empty: 0 };
    /** What the table made of every label, at the end of each session. */
    const found = new Map<string, number>();
    for (const seed of seeds) {
      let last: Costs[] = [];
      allowed += await session(
        seed,
        runs,
        (log, state, inked) => {
          const rows = table(log);
          last = rows;
          const kept = new Map(state.seen?.sights);
          for (const row of rows)
            expect(sightOf(row), `seed ${String(seed)}`).toEqual(
              kept.get(row.label) ?? unseen,
            );
          const total = rows.reduce(
            (sum, { strokes, shapes }) => sum + strokes + shapes,
            0,
          );
          expect(total, `seed ${String(seed)}`).toBe(inked);
          counted = Math.max(counted, total);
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
      for (const row of last)
        found.set(blind(row), (found.get(blind(row)) ?? 0) + 1);
    }
    // The sessions do draw, and mostly where the rule allows it.
    expect(counted).toBeGreaterThan(30);
    expect(allowed).toBeGreaterThan(1000);
    // What the hand refuses never happens, so an attempt given up with no
    // look after its last stroke is all the table has left to find.
    expect([...found.keys()].sort()).toEqual([
      "n/a",
      "no",
      "yes: no look after",
    ]);
    // The sessions do save drawings with strokes in them.
    expect(saved.drawn).toBeGreaterThan(200);
    // It takes 7 seconds alone, and took 29 in the whole suite on a machine
    // busy with other agents' work, where a part of it had taken over 30.
  }, 120_000);
});
