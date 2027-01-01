// A hand for an agent: pointer and key input sent to Obsidian over its
// debugging port, as a person's mouse and keyboard would, screenshots, and
// the run of a list of actions that hand.ts carries out.

import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import {
  parseAction,
  type Action,
  type Clip,
  type HandSettings,
  type LookAction,
  type Point,
  type Pointer,
  type ShotAction,
} from "./actions.ts";
import {
  frontEditor,
  Page,
  waitForScreen,
  type PageCalls,
  type PageFunction,
} from "./cdp.ts";
import { isRecord } from "./json.ts";
import {
  chordOf,
  commandOf,
  editorGestureState,
  Eye,
  missedDrawing,
  NotKnown,
  observeGesture,
  parseSeen,
  Recorder,
  Refused,
  savesDrawing,
  unknownSeen,
  type EditorState,
  type LogRecord,
  type LoggedAction,
  type Seen,
} from "./log.ts";
import { seededRandom, type SeededRandom } from "./random.ts";

const modifierBits = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };
type Modifier = keyof typeof modifierBits;
const modifierKeys: Record<Modifier, number> = {
  Alt: 18,
  Control: 17,
  Meta: 91,
  Shift: 16,
};

const isModifier = (name: string): name is Modifier =>
  Object.hasOwn(modifierBits, name);

/** A key with a name, as the protocol wants it. */
interface NamedKey {
  code: string;
  vk: number;
  key?: string;
  text?: string;
}

const namedKeys: Partial<Record<string, NamedKey>> = {
  Enter: { code: "Enter", vk: 13, text: "\r" },
  Escape: { code: "Escape", vk: 27 },
  Backspace: { code: "Backspace", vk: 8 },
  Delete: { code: "Delete", vk: 46 },
  Tab: { code: "Tab", vk: 9 },
  End: { code: "End", vk: 35 },
  Home: { code: "Home", vk: 36 },
  ArrowLeft: { code: "ArrowLeft", vk: 37 },
  ArrowUp: { code: "ArrowUp", vk: 38 },
  ArrowRight: { code: "ArrowRight", vk: 39 },
  ArrowDown: { code: "ArrowDown", vk: 40 },
  Space: { code: "Space", vk: 32, key: " ", text: " " },
  Minus: { code: "Minus", vk: 189, key: "-", text: "-" },
  Plus: { code: "Equal", vk: 187, key: "+", text: "+" },
};

/** A key and its modifiers, as the protocol's key events give them. */
export interface KeyPress {
  modifiers: Modifier[];
  key: string;
  code: string;
  vk: number;
  /** What the key types, where it types something. */
  text: string | undefined;
}

/** Reads a key with its modifiers, such as `Mod+Shift+Z`. */
export function parseKey(combo: string): KeyPress {
  const parts = combo.split("+");
  const name = parts.pop() ?? "";
  const modifiers: Modifier[] = [];
  for (const part of parts) {
    const modifier = part === "Mod" || part === "Ctrl" ? "Control" : part;
    if (!isModifier(modifier)) throw new Error(`no modifier ${part}`);
    modifiers.push(modifier);
  }
  const named = namedKeys[name];
  const letter = name.length === 1;
  if (named === undefined && !letter) throw new Error(`no key ${name}`);
  const shifted = modifiers.includes("Shift");
  const key =
    named?.key ??
    (letter ? (shifted ? name.toUpperCase() : name.toLowerCase()) : name);
  const upper = name.toUpperCase();
  const code =
    named?.code ??
    (/[A-Z]/.test(upper)
      ? `Key${upper}`
      : /[0-9]/.test(upper)
        ? `Digit${upper}`
        : "");
  const vk = named?.vk ?? upper.charCodeAt(0);
  // Text only where the key alone would type something.
  const plain = modifiers.every((modifier) => modifier === "Shift");
  const text = plain ? (named?.text ?? (letter ? key : undefined)) : undefined;
  // In the order the protocol's bits go, as the keys go down.
  const order = Object.keys(modifierBits).filter(isModifier);
  return {
    modifiers: order.filter((modifier) => modifiers.includes(modifier)),
    key,
    code,
    vk,
    text,
  };
}

/** What carries over from one run of the hand to the next. */
export interface HandState {
  at: Point;
  speed: number;
  wobble: number;
  /** The random generator's state, as a seed. */
  random: number;
}

/** A place the pointer is sent to on its way along a path. */
export interface Waypoint {
  at: Point;
  /** The index, from 1, of the point the hand is on its way to here. */
  towards: number;
  /** Whether a step of time ends here: a point passed within one does not. */
  timed: boolean;
}

/**
 * The places a pointer goes through from `from` through each of `points`: a
 * place for each step of time about 8 ms long at `speed` pixels a second,
 * slower at the start and the end, as a hand moves, and every point itself,
 * also one that a step of time passes, so that a short piece keeps its
 * corner. With wobble, the hand drifts off the path by up to about that many
 * pixels, slowly, as a function of the distance it has gone, so that a curve
 * given as many short pieces wobbles as much as one long piece, and it ends
 * only as near its last point as the drift lets it. The drift grows over the
 * first 60 pixels, so that a short move, as a hand nudging the pointer,
 * lands nearly where it means to.
 */
export function waypoints(
  from: Point,
  points: readonly Point[],
  {
    speed,
    wobble,
    random,
  }: { speed: number; wobble: number; random: Pick<SeededRandom, "next"> },
): Waypoint[] {
  if (points.length === 0) return [];
  const route: Point[] = [from, ...points];
  const corner = (index: number): Point => route[index] ?? from;
  const lengths = [0];
  for (let index = 1; index < route.length; index++) {
    const [x0, y0] = corner(index - 1);
    const [x1, y1] = corner(index);
    lengths.push((lengths[index - 1] ?? 0) + Math.hypot(x1 - x0, y1 - y0));
  }
  const lengthAt = (index: number) => lengths[index] ?? 0;
  const length = lengthAt(lengths.length - 1);
  const steps = Math.max(1, Math.round((length / speed) * 125));
  // A slow drift on each axis: a few waves along the distance gone, of
  // random phase and wavelength, rather than noise at every step, which a
  // hand's weight smooths out.
  const waves = [0, 1].map(() =>
    [0, 1, 2].map(() => ({
      phase: random.next() * Math.PI * 2,
      wavelength: 80 + random.next() * 240,
      size: (random.next() - 0.5) * 2 * 0.6,
    })),
  );
  const drift = (distance: number) => {
    const ramp = Math.min(1, distance / 60);
    return waves.map(
      (axis) =>
        wobble *
        ramp *
        axis.reduce(
          (sum, wave) =>
            sum +
            wave.size *
              Math.sin(wave.phase + (distance / wave.wavelength) * Math.PI * 2),
          0,
        ),
    );
  };
  const pointAt = (distance: number) => {
    let piece = 1;
    while (piece < lengths.length - 1 && lengthAt(piece) < distance) piece++;
    const span = lengthAt(piece) - lengthAt(piece - 1);
    const t = span === 0 ? 1 : (distance - lengthAt(piece - 1)) / span;
    const [x0, y0] = corner(piece - 1);
    const [x1, y1] = corner(piece);
    const at: Point = [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
    return { piece, at };
  };
  const way: Waypoint[] = [];
  let gone = 0;
  const add = (
    [x, y]: Point,
    distance: number,
    towards: number,
    timed: boolean,
  ) => {
    const [dx = 0, dy = 0] = drift(distance);
    way.push({ at: [x + dx, y + dy], towards, timed });
    gone = distance;
  };
  let piece = 1;
  for (let step = 1; step <= steps; step++) {
    const t = step / steps;
    // Slow in, slow out.
    const distance = length * t * t * (3 - 2 * t);
    const here = pointAt(distance);
    // The points this step of time passes: the pointer goes through each,
    // unless the step before it ended there.
    for (; piece < here.piece; piece++)
      if (lengthAt(piece) > gone)
        add(corner(piece), lengthAt(piece), piece, false);
    add(here.at, distance, here.piece, true);
  }
  return way;
}

export class Hand {
  #page: PageCalls;
  #at: Point = [0, 0];
  #modifiers = 0;
  #speed = 600;
  #wobble = 0;
  #random: SeededRandom = seededRandom(1);

  constructor(page: PageCalls) {
    this.#page = page;
  }

  /** Sends what follows to another window's page. */
  use(page: PageCalls): void {
    this.#page = page;
  }

  set({ speed, wobble, seed }: HandSettings): void {
    if (speed !== undefined) this.#speed = speed;
    if (wobble !== undefined) this.#wobble = wobble;
    if (seed !== undefined) this.#random = seededRandom(seed);
  }

  /** What carries over to the next run. */
  get state(): HandState {
    return {
      at: this.#at,
      speed: this.#speed,
      wobble: this.#wobble,
      random: this.#random.state(),
    };
  }

  restore({ at, speed, wobble, random }: Partial<HandState>): void {
    if (at !== undefined) this.#at = at;
    this.set({
      ...(speed === undefined ? {} : { speed }),
      ...(wobble === undefined ? {} : { wobble }),
      ...(random === undefined ? {} : { seed: random }),
    });
  }

  async #mouse(type: string, [x, y]: Point, extra: object = {}) {
    await this.#page.send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      modifiers: this.#modifiers,
      pointerType: "mouse",
      ...extra,
    });
    this.#at = [x, y];
  }

  /**
   * Moves the pointer along a path, from where it is through each point, as
   * {@link waypoints} lays it out, a step of time about 8 ms after the last.
   * `onPiece` is called with each point's index as the hand sets off towards
   * it.
   */
  async #travel(
    points: readonly Point[],
    held: boolean,
    onPiece?: (index: number) => Promise<void>,
  ) {
    if (points.length === 0) return;
    let piece = 0;
    const way = waypoints(this.#at, points, {
      speed: this.#speed,
      wobble: this.#wobble,
      random: this.#random,
    });
    for (const { at, towards, timed } of way) {
      while (piece < towards) {
        piece++;
        await onPiece?.(piece);
      }
      await this.#mouse(
        "mouseMoved",
        at,
        held ? { button: "left", buttons: 1 } : { button: "none", buttons: 0 },
      );
      if (timed) await pause(8);
    }
    while (piece < points.length) {
      piece++;
      await onPiece?.(piece);
    }
  }

  async #glide(to: Point, held: boolean) {
    await this.#travel([to], held);
  }

  async move(to: Point): Promise<void> {
    await this.#glide(to, false);
  }

  async wheel(at: Point, deltaY: number): Promise<void> {
    await this.move(at);
    await this.#mouse("mouseWheel", this.#at, { deltaX: 0, deltaY });
    await pause(150);
  }

  /**
   * Puts the picture at `file` on the system clipboard, by the browser's own
   * clipboard: Electron's is gone from the page in Obsidian 1.16.2's installer.
   */
  async clipboard(file: string): Promise<void> {
    await this.#page.evaluate(
      async ({ file }: { file: string }) => {
        const { nativeImage } = window.require("electron");
        const image = nativeImage.createFromPath(file);
        if (image.isEmpty()) throw new Error(`no picture at ${file}`);
        const png = new Blob([image.toPNG()], { type: "image/png" });
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": png }),
        ]);
      },
      { file },
    );
  }

  /**
   * Presses and lets go `count` times at a point. `afterPress` is asked after
   * each press, with how many are still to come, whether the click goes on:
   * it ends there if not.
   */
  async click(
    at: Pointer,
    count = 1,
    afterPress?: (left: number) => Promise<boolean>,
    shift = false,
  ): Promise<void> {
    if (at !== "here") await this.#glide(at, false);
    for (let press = 1; press <= count; press++) {
      await this.#shift(shift);
      try {
        await this.#mouse("mousePressed", this.#at, {
          button: "left",
          buttons: 1,
          clickCount: press,
        });
        await pause(40);
        await this.#mouse("mouseReleased", this.#at, {
          button: "left",
          buttons: 0,
          clickCount: press,
        });
      } finally {
        await this.#shift(false);
      }
      await pause(60);
      if (afterPress && !(await afterPress(count - press))) return;
    }
  }

  async #shift(down: boolean) {
    const held = (this.#modifiers & modifierBits.Shift) !== 0;
    if (down === held) return;
    this.#modifiers ^= modifierBits.Shift;
    await this.#page.send("Input.dispatchKeyEvent", {
      type: down ? "rawKeyDown" : "keyUp",
      key: "Shift",
      code: "ShiftLeft",
      windowsVirtualKeyCode: 16,
      modifiers: this.#modifiers,
    });
    await pause(20);
  }

  /**
   * Presses at the first point, moves through the rest, and lets go at the
   * last. `shift`, if given, says for each point whether Shift is down when
   * the pointer gets there; it is up again afterwards.
   */
  async stroke(
    points: readonly [Pointer, ...Point[]],
    shift: readonly boolean[] = [],
  ): Promise<void> {
    const [first, ...rest] = points;
    // "here" presses where the pointer is, as after hovering to look.
    if (first !== "here") await this.#glide(first, false);
    await this.#shift(shift[0] === true);
    await pause(30);
    await this.#mouse("mousePressed", this.#at, {
      button: "left",
      buttons: 1,
      clickCount: 1,
    });
    await pause(30);
    // One movement through every point, so that the drift runs on across
    // them; Shift is set for each point as the hand sets off towards it.
    await this.#travel(rest, true, async (index) => {
      await this.#shift(shift[index] === true);
    });
    await pause(30);
    await this.#mouse("mouseReleased", this.#at, {
      button: "left",
      buttons: 0,
      clickCount: 1,
    });
    await this.#shift(false);
    await pause(60);
  }

  async key(combo: string): Promise<void> {
    const { modifiers, key, code, vk, text } = parseKey(combo);
    for (const modifier of modifiers) {
      this.#modifiers |= modifierBits[modifier];
      await this.#page.send("Input.dispatchKeyEvent", {
        type: "rawKeyDown",
        key: modifier,
        code: `${modifier}Left`,
        windowsVirtualKeyCode: modifierKeys[modifier],
        modifiers: this.#modifiers,
      });
    }
    await this.#page.send("Input.dispatchKeyEvent", {
      type: text === undefined ? "rawKeyDown" : "keyDown",
      key,
      code,
      windowsVirtualKeyCode: vk,
      modifiers: this.#modifiers,
      ...(text === undefined ? {} : { text, unmodifiedText: text }),
    });
    await pause(30);
    await this.#page.send("Input.dispatchKeyEvent", {
      type: "keyUp",
      key,
      code,
      windowsVirtualKeyCode: vk,
      modifiers: this.#modifiers,
    });
    for (const modifier of [...modifiers].reverse()) {
      this.#modifiers &= ~modifierBits[modifier];
      await this.#page.send("Input.dispatchKeyEvent", {
        type: "keyUp",
        key: modifier,
        code: `${modifier}Left`,
        windowsVirtualKeyCode: modifierKeys[modifier],
        modifiers: this.#modifiers,
      });
    }
    await pause(60);
  }

  async type(text: string): Promise<void> {
    for (const character of text) {
      await this.#page.send("Input.insertText", { text: character });
      await pause(25);
    }
  }
}

/**
 * Runs in the page: crops a window's screenshot and enlarges it, pixel by
 * pixel, and with `step`, puts rulers in a margin around it whose numbers are
 * the window's coordinates.
 */
async function crop({
  base64,
  clip,
  scale,
  step,
}: {
  base64: string;
  clip: Clip;
  scale: number;
  step: number | undefined;
}): Promise<string> {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const [x0, y0, width, height] = clip;
  const ratio = devicePixelRatio;
  const margin = step === undefined ? 0 : 40;
  const innerWidth = Math.round(width * ratio * scale);
  const innerHeight = Math.round(height * ratio * scale);
  const canvas = new OffscreenCanvas(
    innerWidth + margin * 2,
    innerHeight + margin * 2,
  );
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D context to crop a screenshot");
  context.fillStyle = "#fff8d0";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = false;
  context.drawImage(
    bitmap,
    x0 * ratio,
    y0 * ratio,
    width * ratio,
    height * ratio,
    margin,
    margin,
    innerWidth,
    innerHeight,
  );
  if (step !== undefined) {
    context.strokeStyle = "#000";
    context.fillStyle = "#000";
    context.lineWidth = 1;
    context.font = "11px sans-serif";
    const right = margin + innerWidth;
    const bottom = margin + innerHeight;
    const tick = (major: boolean) => (major ? 14 : 7);
    for (let x = Math.ceil(x0 / step) * step; x <= x0 + width; x += step) {
      // A tick marks the middle of its pixel.
      const at = Math.round(margin + (x + 0.5 - x0) * ratio * scale) + 0.5;
      const major = x % (step * 5) === 0;
      context.beginPath();
      context.moveTo(at, margin - tick(major));
      context.lineTo(at, margin);
      context.moveTo(at, bottom);
      context.lineTo(at, bottom + tick(major));
      context.stroke();
      if (major) {
        context.textAlign = "center";
        context.textBaseline = "alphabetic";
        context.fillText(String(x), at, margin - 17);
        context.textBaseline = "top";
        context.fillText(String(x), at, bottom + 17);
      }
    }
    for (let y = Math.ceil(y0 / step) * step; y <= y0 + height; y += step) {
      const at = Math.round(margin + (y + 0.5 - y0) * ratio * scale) + 0.5;
      const major = y % (step * 5) === 0;
      context.beginPath();
      context.moveTo(margin - tick(major), at);
      context.lineTo(margin, at);
      context.moveTo(right, at);
      context.lineTo(right + tick(major), at);
      context.stroke();
      if (major) {
        context.textBaseline = "middle";
        context.textAlign = "right";
        context.fillText(String(y), margin - 2, at);
        context.textAlign = "left";
        context.fillText(String(y), right + 2, at);
      }
    }
  }
  const blob = await canvas.convertToBlob({ type: "image/png" });
  const data = new Uint8Array(await blob.arrayBuffer());
  let text = "";
  for (const byte of data) text += String.fromCharCode(byte);
  return btoa(text);
}

export interface CaptureOptions {
  clip?: Clip | undefined;
  scale?: number | undefined;
  step?: number | undefined;
}

/**
 * A screenshot of the window, or of a part of it, enlarged, as PNG in
 * base64. The part is cut from a whole screenshot, as the protocol's own
 * clip and scale render the page again at another size, which loses the
 * brush's circle and moves it.
 */
export async function capture(
  page: PageCalls,
  { clip, scale = 1, step }: CaptureOptions = {},
): Promise<string> {
  const reply = await page.send("Page.captureScreenshot", { format: "png" });
  if (!isRecord(reply) || typeof reply.data !== "string")
    throw new Error("Page.captureScreenshot gave no picture");
  const { data } = reply;
  if (clip === undefined) {
    if (scale === 1 && step === undefined) return data;
    clip = await page.evaluate((): Clip => [0, 0, innerWidth, innerHeight]);
  }
  return page.evaluate(crop, { base64: data, clip, scale, step });
}

/** A picture written to a file. */
export interface Shot {
  path: string;
  width: number;
  height: number;
}

/** Writes a screenshot, or with `look`, a ruled one, to its file. */
export async function shot(
  page: PageCalls,
  {
    shot,
    look,
    clip,
    scale,
    step = 10,
  }: {
    shot?: string;
    look?: string;
    clip?: Clip;
    scale?: number;
    step?: number;
  },
): Promise<Shot> {
  const file = shot ?? look;
  if (file === undefined) throw new Error("A shot needs a file");
  const data = await capture(page, {
    clip,
    scale: scale ?? (look === undefined ? 1 : 2),
    step: look === undefined ? undefined : step,
  });
  await mkdir(path.dirname(file), { recursive: true });
  const png = Buffer.from(data, "base64");
  await writeFile(file, png);
  // PNG stores the width and height in the first chunk, IHDR.
  return {
    path: file,
    width: png.readUInt32BE(16),
    height: png.readUInt32BE(20),
  };
}

/** Where hand.ts keeps the hand's state between runs. */
export function statePath(): string {
  return process.env.HAND_STATE ?? "/tmp/hand-state.json";
}

/** The state kept between runs: the hand's, and the log's. */
export interface SavedState extends Partial<HandState> {
  label?: string | null;
  note?: string;
  /** The draft whose polygon is still open. */
  polygon?: string;
  /** The draft whose open polygon was dropped, which Undo brings back. */
  dropped?: string;
  /** What each label has seen, for the rule of copying by eye. */
  seen?: Seen;
}

/** Keeps what the saved state holds of the right type, and drops the rest. */
export function parseState(value: unknown): SavedState | null {
  if (!isRecord(value)) return null;
  const { at, speed, wobble, random, label, note, polygon, dropped } = value;
  const number = (field: unknown) =>
    typeof field === "number" && Number.isFinite(field);
  const seen = parseSeen(value.seen);
  return {
    ...(Array.isArray(at) && at.length === 2 && at.every(number)
      ? { at: [Number(at[0]), Number(at[1])] }
      : {}),
    ...(typeof speed === "number" && number(speed) ? { speed } : {}),
    ...(typeof wobble === "number" && number(wobble) ? { wobble } : {}),
    ...(typeof random === "number" && number(random) ? { random } : {}),
    ...(label === null || typeof label === "string" ? { label } : {}),
    ...(typeof note === "string" ? { note } : {}),
    ...(typeof polygon === "string" ? { polygon } : {}),
    ...(typeof dropped === "string" ? { dropped } : {}),
    ...(seen ? { seen } : {}),
  };
}

/**
 * The state kept by the run before, or null where none was kept. A file
 * that holds something else is a state with nothing in it to read.
 */
export async function readState(): Promise<SavedState | null> {
  try {
    return parseState(JSON.parse(await readFile(statePath(), "utf8"))) ?? {};
  } catch (error) {
    if (!isRecord(error) || error.code !== "ENOENT") throw error;
    return null;
  }
}

/** Moves the pointer at once, and keeps where it is for the hand. */
export async function movePointer(page: PageCalls, at: Point): Promise<void> {
  // With no run of the hand before it, nothing has been seen or drawn yet.
  const state = (await readState()) ?? { seen: new Eye().end() };
  const hand = new Hand(page);
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: at[0],
    y: at[1],
  });
  await writeFile(statePath(), JSON.stringify({ ...hand.state, ...state, at }));
}

/** What a `window` action or a closing window reports. */
interface WindowResult {
  window: string;
  width: number;
  height: number;
  closed?: string;
}

/**
 * Why the rule of copying by eye refused an action: all of it, or what was
 * left of a click after `sent` of its presses.
 */
interface Refusal {
  reason: string;
  sent?: number;
}

/** What a run needs of a window, beyond the hand's own needs of it. */
export type RunPage = PageCalls & Pick<Page, "exists" | "close" | "size">;

/** Reads the editor's state in a window, with what is under a point. */
export type EditorReader = (
  page: RunPage,
  at: Point | undefined,
) => Promise<EditorState | null>;

const readEditor: EditorReader = (page, at) =>
  page.evaluate<Point | undefined, readonly PageFunction[], EditorState | null>(
    editorGestureState,
    at,
    [frontEditor],
  );

/** How often the hand reads the editor again while a save runs, in ms. */
const savePoll = 50;

/** Opens a window of Obsidian's by the start of its title, or the main one. */
export type WindowOpener = (title?: string) => Promise<RunPage>;

/**
 * Whether the input can only leave a shape that is being placed as it is, or
 * take from it: Esc drops it, Clear drops it with the drawing, Undo and Delete
 * take back its last corner or step, Tab moves the focus, and a question of
 * the editor's takes every key and press for itself, and saves by its Save or
 * Replace alone.
 */
function sparesShape(
  action: Action,
  command: string | undefined,
  editor: EditorState,
): boolean {
  return (
    command === "drop" ||
    command === "clear" ||
    command === "undo" ||
    command === "take-back" ||
    editor.asking === true ||
    editor.answer !== undefined ||
    ("key" in action && /(?:^|\+)Tab$/.test(chordOf(action.key)))
  );
}

/**
 * One run of the hand: carries out actions in order, in the main window or
 * the one a `window` action chose, and records what they did for the log.
 * `page` is the window in use, which the caller closes at the end. The
 * editor's state is read with `editor`, a look or a shot is taken with
 * `take`, and a window is opened with `open`, all of which a test replaces.
 */
export class HandRun {
  page: RunPage;
  readonly hand: Hand;
  readonly recorder: Recorder;
  readonly results: unknown[] = [];
  /** The draft whose polygon is still open. */
  polygon: string | undefined;
  /** The draft whose open polygon was dropped, which Undo brings back. */
  dropped: string | undefined;
  /** How long the hand waits for a save to end, in milliseconds. */
  patience = 10_000;
  /** The title the hand's window starts with, or null for the main window. */
  #windowTitle: string | null = null;
  #editor: EditorReader;
  #take: typeof shot;
  #open: WindowOpener;
  #eye: Eye;
  /** What each label has seen, once the run has finished. */
  #seen: Seen | undefined;

  constructor(
    page: RunPage,
    state: SavedState | null,
    editor: EditorReader = readEditor,
    take: typeof shot = shot,
    open: WindowOpener = (title) => Page.open(title),
  ) {
    this.page = page;
    this.#editor = editor;
    this.#take = take;
    this.#open = open;
    this.hand = new Hand(page);
    if (state) this.hand.restore(state);
    this.recorder = new Recorder(
      randomUUID(),
      state?.label ?? null,
      state?.note ?? "",
    );
    this.polygon = state?.polygon;
    this.dropped = state?.dropped;
    // A state with no sight to read is one the rule cannot trust: the hand
    // looks before it goes on, as after an action that failed.
    this.#eye = new Eye(state ? (state.seen ?? unknownSeen()) : undefined);
  }

  /** Whether the hand is in the main window, where every run starts. */
  get inMainWindow(): boolean {
    return this.#windowTitle === null;
  }

  /** What carries over to the next run. */
  get state(): SavedState {
    return {
      ...this.hand.state,
      label: this.recorder.label,
      note: this.recorder.note,
      ...(this.polygon === undefined ? {} : { polygon: this.polygon }),
      ...(this.dropped === undefined ? {} : { dropped: this.dropped }),
      ...(this.#seen ? { seen: this.#seen } : {}),
    };
  }

  /**
   * Ends the run's last record and gives every record of the run. The run's
   * last look counts as seen from here on, so the state is read after this.
   */
  finish(): LogRecord[] {
    this.recorder.record();
    this.#seen = this.#eye.end();
    return this.recorder.records;
  }

  /** Points the hand at a window once it is there. */
  async #useWindow(title: string | null, timeout = 5000) {
    const deadline = Date.now() + timeout;
    for (;;) {
      try {
        const next = await this.#open(title ?? undefined);
        this.page.close();
        this.page = next;
        this.hand.use(next);
        this.#windowTitle = title;
        return;
      } catch (error) {
        if (Date.now() > deadline) throw error;
        await pause(100);
      }
    }
  }

  async #windowResult(closed?: string): Promise<WindowResult> {
    return {
      window: this.#windowTitle ?? "main",
      ...(await this.page.size()),
      ...(closed ? { closed } : {}),
    };
  }

  async #returnToMain(closed: string) {
    await this.#useWindow(null);
    // Let the window manager retile before reporting the main window size.
    await pause(250);
    this.results.push(await this.#windowResult(closed));
  }

  /**
   * Carries out the actions, each checked as it comes. Stops with `Refused`
   * at one that would draw or save without the looks that copying by eye
   * takes, or take a drawing that no look followed to another label, leaving
   * it and those after it undone. A click stops between two of its presses
   * in the same way, when the press to come would do so where the one before
   * it did not.
   */
  async perform(actions: readonly unknown[]): Promise<void> {
    for (const [index, value] of actions.entries()) {
      const action = parseAction(value);
      const refusal = await this.#perform(action);
      if (refusal === null) continue;
      const { reason, sent } = refusal;
      const later = actions.length - index - 1;
      const stopped =
        sent !== undefined && "click" in action
          ? `stopped after ${String(sent)} of its ${String(action.count ?? 1)} presses`
          : null;
      this.recorder.add({
        refused: stopped ? `${reason} The click ${stopped}.` : reason,
        action,
      });
      const undone = stopped
        ? `${stopped}${later ? `, and the ${String(later)} after it ${later > 1 ? "were" : "was"} not carried out` : ""}`
        : `was not carried out${later ? `, nor the ${String(later)} after it` : ""}`;
      throw new Refused(
        `${reason} Action ${String(index + 1)} of ${String(actions.length)} ${undone}. End a command with a look, open its picture, and send the rest in the next command.`,
      );
    }
  }

  /**
   * The editor's state in the main window, where the drawing is, whichever
   * window the hand is in.
   */
  async #mainEditor(): Promise<EditorState | null> {
    if (this.#windowTitle === null) return this.#editor(this.page, undefined);
    const main = await this.#open();
    try {
      return await this.#editor(main, undefined);
    } finally {
      main.close();
    }
  }

  /**
   * The editor's state in the main window, with what is under `at`, once no
   * save is running there. Save and close, and Save and next, write the
   * file first, and only then close the editor or put the next drawing in
   * it, so what the hand read while a save ran would not hold for what it
   * sends next. A save that outlasts the hand's patience leaves it not
   * knowing what the editor holds.
   */
  async #settled(at: Point | undefined): Promise<EditorState | null> {
    let editor = await this.#editor(this.page, at);
    for (let waited = 0; editor?.saving === true; waited += savePoll) {
      if (waited >= this.patience)
        throw new NotKnown(
          `The editor was still saving after ${String(this.patience / 1000)} s, so what it holds is not known. Wait for the save, and end the next command with a look.`,
        );
      await pause(savePoll);
      editor = await this.#editor(this.page, at);
    }
    return editor;
  }

  /**
   * Takes a look or a shot, and says whether it shows the drawing: taken in
   * the main window, of a part of it that holds the open drawing or some of
   * it. The editor is read before the picture and again after it, as a save
   * that an earlier key began can close it in between, which leaves a
   * picture of the note. With an editor open there at either reading, a
   * picture that is no look at its drawing is warned of, since it will not
   * count for the rule. The hand reads no editor in another window, whose
   * pictures show no drawing.
   */
  async #picture(action: LookAction | ShotAction): Promise<boolean> {
    const main = this.#windowTitle === null;
    const read = async () =>
      main ? await this.#editor(this.page, undefined) : null;
    const before = await read();
    const image = await this.#take(this.page, action);
    if (Math.max(image.width, image.height) > 2000)
      console.error(
        "Warning: %s is %dx%d px, over 2000 px on a side. Use clip or reduce scale.",
        image.path,
        image.width,
        image.height,
      );
    this.results.push(image);
    const after = await read();
    const missed = missedDrawing(action.clip, before, after);
    if (missed && (before ?? after))
      console.error(
        "Warning: %s is no look at the drawing, since %s.",
        image.path,
        missed,
      );
    return missed === null;
  }

  /**
   * Why the rule of copying by eye refuses the action now, or null: a key,
   * a drag, or the next press of a click, after presses that drew `drawn`
   * strokes and shapes, which the rule has not been told of yet. A click is
   * asked about one press at a time, and room is kept for no press beyond
   * the next: what a press makes shows only once it is sent, as two presses
   * on one spot end a polygon as one shape.
   */
  #refusal(action: Action, editor: EditorState, drawn = 0): string | null {
    const { label } = this.recorder;
    if (("stroke" in action || "click" in action) && editor.surface)
      return this.#eye.beforeDrawing(label, drawn);
    const placing = this.#placing(editor);
    const command = commandOf(action, editor);
    if (savesDrawing(command))
      return this.#eye.beforeSaving(label, placing, drawn);
    if (!placing || sparesShape(action, command, editor)) return null;
    // Any other click or key off the drawing can make a shape that is being
    // placed ink: Enter, Finish path, another tool. The presses that placed
    // it were let through, so this only stops one that Undo brought back
    // after it was dropped, under a label or after strokes that no look has
    // followed.
    const refusal = this.#eye.beforeDrawing(label, drawn);
    return (
      refusal &&
      `${refusal} A ${placing} is being placed, which this could make ink. Esc drops it.`
    );
  }

  /**
   * The shape being placed, which is not ink yet, as `finishedShape` tells
   * it: that counts the shape once something makes it ink.
   */
  #placing(editor: EditorState): "polygon" | "path" | undefined {
    if (this.polygon === editor.id && editor.polygon !== null) return "polygon";
    return editor.path ? "path" : undefined;
  }

  /** Carries out one action, or gives the reason it is refused. */
  async #perform(action: Action): Promise<Refusal | null> {
    const { recorder, hand } = this;
    if ("label" in action) {
      if (action.label !== recorder.label) {
        const editor = await this.#mainEditor();
        const reason = this.#eye.beforeRelabel(
          recorder.label,
          editor ? this.#placing(editor) : undefined,
        );
        if (reason) return { reason };
      }
      if (recorder.busy) recorder.record();
      recorder.label = action.label;
      recorder.note = action.note ?? "";
      recorder.restart();
      recorder.add(action);
      return null;
    }
    if ("window" in action) {
      const title =
        action.window === null || action.window === "main"
          ? null
          : action.window;
      await this.#useWindow(title, action.timeout);
      this.results.push(await this.#windowResult());
      recorder.add(action);
      return null;
    }
    const windowTitle = this.#windowTitle;
    if (windowTitle !== null && !(await this.page.exists()))
      await this.#returnToMain(windowTitle);
    let logged: LoggedAction = action;
    /** A click that stopped between two of its presses, and why. */
    const click: { stopped?: Required<Refusal> } = {};
    try {
      const pointer =
        "stroke" in action
          ? action.stroke[0]
          : "click" in action
            ? action.click
            : undefined;
      const at = pointer === "here" ? hand.state.at : pointer;
      // Input to the main window, which the hand reads the editor around.
      const input =
        (pointer !== undefined || "key" in action) &&
        this.#windowTitle === null;
      const opened = input ? await this.#settled(at) : null;
      const reason = opened && this.#refusal(action, opened);
      if (reason) return { reason };
      let before = opened;
      // What the input drew, which each look at the editor adds to.
      const drawn = { strokes: 0, shapes: 0, editorClosed: false };
      // A click on the drawing places ink; one elsewhere sets something up.
      const onDrawing = "click" in action && Boolean(before?.surface);
      // A drag that begins beside the drawing, on no button, draws nothing.
      const astray =
        "stroke" in action &&
        before !== null &&
        !before.surface &&
        before.button === undefined;
      /**
       * Reads what the input did, and says whether a click may go on to the
       * `left` presses it has still to send.
       */
      const observe = async (left = 0): Promise<boolean> => {
        if (!input) return true;
        const after = await this.#settled(at);
        // A press tells nothing of an editor that the hand had not read:
        // one that opened as the pointer came, or another drawing that came
        // by itself. If that holds strokes or a shape, the press may have
        // drawn them, under no check and with nothing to count them by.
        if (
          pointer !== undefined &&
          after !== null &&
          after.id !== before?.id &&
          (after.count > 0 || after.path) &&
          !(before && commandOf(action, before) === "next")
        ) {
          // Nor does its draft tell a polygon that is being placed from one
          // that is ink, as a draft opened again holds its polygons. The
          // hand takes none for being placed: it would refuse to save one
          // that is ink, and count it as a shape once a key ended it.
          this.polygon = undefined;
          this.dropped = undefined;
          throw new NotKnown(
            "The editor that took the pointer is not the one the hand had read, and it holds strokes or a shape: what of them the action drew is not known.",
          );
        }
        if (before) {
          const gesture = observeGesture(
            action,
            before,
            after,
            this.polygon,
            this.dropped,
          );
          drawn.strokes += gesture.strokes;
          drawn.shapes += gesture.shapes;
          drawn.editorClosed ||= gesture.editorClosed;
          this.polygon = gesture.polygon;
          this.dropped = gesture.dropped;
        }
        before = after;
        // The rule was asked about the first press alone, of the editor as
        // that press found it. That press, or one since, may have opened an
        // editor, closed what lay over the drawing, brought another drawing,
        // or drawn, so each press to come is asked about anew, of the editor
        // as it is now and with what the presses before it drew.
        const refusal =
          left > 0 && after
            ? this.#refusal(action, after, drawn.strokes + drawn.shapes)
            : null;
        if (refusal === null) return true;
        const presses = "click" in action ? (action.count ?? 1) : 1;
        click.stopped = { reason: refusal, sent: presses - left };
        return false;
      };
      try {
        if ("look" in action || "shot" in action)
          logged = { ...action, shows: await this.#picture(action) };
        else await this.#act(action, observe);
        if (!("click" in action)) await observe();
      } catch (error) {
        if (opened || error instanceof NotKnown)
          this.#lost(action, drawn, error);
        throw error;
      }
      const { strokes, shapes, editorClosed } = drawn;
      // The log keeps a click that stopped by the presses that were sent.
      const done: Action =
        click.stopped && "click" in action
          ? { ...action, count: click.stopped.sent }
          : action;
      if (done !== action) logged = done;
      // The Undo button, pressed or pushed with Enter or Space while it has
      // the focus. The table counts Mod+Z by its key.
      if (opened && commandOf(action, opened) === "undo") {
        if ("click" in done) recorder.undoButton(done.count ?? 1);
        else if ("key" in action && chordOf(action.key) !== "Mod+Z")
          recorder.undoButton(1);
      }
      if (astray && at)
        console.error(
          "Warning: the stroke began off the drawing, at (%d, %d), and drew nothing. Read places off a look's rulers, not off the picture's pixels.",
          ...at,
        );
      // A key says whether it was seen to close the editor: Esc may only
      // drop a shape, or ask about the drawing's changes.
      const closing = editorClosed || "key" in action;
      const drew = strokes || shapes || onDrawing || "stroke" in action;
      if (drew || closing)
        logged = {
          ...done,
          ...(drew || editorClosed ? { strokes, shapes } : {}),
          ...(closing ? { editorClosed } : {}),
          ...(onDrawing ? { onDrawing } : {}),
        };
      const sent = pointer !== undefined || "key" in action;
      if (this.#windowTitle !== null && sent && !(await this.page.exists()))
        await this.#returnToMain(this.#windowTitle);
    } catch (error) {
      // A closing window can disappear before it acknowledges the input.
      const title = this.#windowTitle;
      if (title === null || (await this.page.exists())) throw error;
      await this.#returnToMain(title);
    }
    this.#log(logged);
    return click.stopped ?? null;
  }

  /** Logs an action, and lets the rule of copying by eye see it. */
  #log(logged: LoggedAction) {
    this.recorder.add(logged);
    this.#eye.saw(this.recorder.label, { ...logged });
  }

  /**
   * Keeps what is known of input that failed part of the way with the editor
   * open: what it was seen to draw before it did. What else reached the
   * drawing is not known, so the rule, which sees the failure in the log,
   * counts nothing as seen until the next look.
   */
  #lost(
    action: Action,
    { strokes, shapes }: { strokes: number; shapes: number },
    error: unknown,
  ) {
    this.#log({
      failed: error instanceof Error ? error.message : String(error),
      action,
      strokes,
      shapes,
    });
    console.error(
      "Warning: the action failed part of the way, and what of it reached the drawing is not known. End the next command with a look before drawing or saving.",
    );
  }

  /** Carries out one action other than a label, a window, or a picture. */
  async #act(
    action: Exclude<Action, LookAction | ShotAction>,
    afterPress: (left: number) => Promise<boolean>,
  ) {
    const { hand, page } = this;
    if ("move" in action) await hand.move(action.move);
    else if ("wheel" in action) await hand.wheel(action.wheel, action.deltaY);
    else if ("click" in action)
      await hand.click(
        action.click,
        action.count,
        afterPress,
        action.shift === true,
      );
    else if ("stroke" in action) await hand.stroke(action.stroke, action.shift);
    else if ("key" in action) await hand.key(action.key);
    else if ("type" in action) await hand.type(action.type);
    else if ("waitFor" in action)
      this.results.push(
        await waitForScreen(page, action.waitFor, action.timeout),
      );
    else if ("wait" in action) await pause(action.wait);
    else if ("hand" in action) hand.set(action.hand);
    else if ("clipboard" in action) await hand.clipboard(action.clipboard);
    else if ("drop" in action) {
      const [x, y] = action.at;
      const data = { items: [], files: [action.drop], dragOperationsMask: 1 };
      await hand.move([x, y]);
      for (const type of ["dragEnter", "dragOver", "drop"]) {
        await page.send("Input.dispatchDragEvent", { type, x, y, data });
        await pause(60);
      }
    } else if ("eval" in action) {
      this.results.push(await page.evaluate(action.eval));
    }
  }
}
