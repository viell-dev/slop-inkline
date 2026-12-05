// A hand for an agent: sends pointer and key input to a running Obsidian over
// its debugging port, as a person's mouse and keyboard would, and takes
// screenshots. One run carries out a list of actions and exits; Obsidian keeps
// its state between runs.
//
//   node hand.mjs '<json array of actions>'
//   node hand.mjs @actions.json
//   node hand.mjs -            the actions on standard input
//
// Actions, each an object with one key:
//   {"shot": "file.png", "clip": [x, y, w, h], "scale": 2}   screenshot
//   {"move": [x, y]}                 move the pointer, no button down
//   {"click": [x, y], "count": 2}    press and let go
//   {"stroke": [[x, y], ...], "shift": [bool, ...]}   press, move through, let go
//                                    "here" in place of the first point, or of
//                                    the click's, presses where the pointer is
//   {"key": "Mod+Shift+Z"}           a key, with its modifiers
//   {"type": "text"}                 typed text
//   {"wait": 300}                    milliseconds
//   {"hand": {"speed": 600, "wobble": 1.2, "seed": 7}}   how the hand moves
//   {"look": "file.png", "clip": [x, y, w, h], "scale": 2, "step": 10}
//                                    a part, enlarged, with rulers outside it
//   {"clipboard": "picture.png"}     puts a picture on the system clipboard,
//                                    as copying it in another app would
//   {"drop": "picture.png", "at": [x, y]}   drags a file in and drops it, as
//                                    from a file manager
//   {"eval": "expression"}           for setting up only, never for drawing
//
// Coordinates are CSS pixels from the window's top left corner.
//
// The hand keeps where the pointer is, its speed, its wobble, and its random
// state from one run to the next, in HAND_STATE (/tmp/hand-state.json), as a
// hand stays where it was put down. Each run is also appended to HAND_LOG
// (/out/hand-log.jsonl), when its folder exists, to count what a symbol cost.

import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Page } from "./cdp.mjs";
import { waitForScreen } from "./screen.mjs";

const statePath = process.env.HAND_STATE ?? "/tmp/hand-state.json";
const logPath = process.env.HAND_LOG ?? "/out/hand-log.jsonl";

/** A seeded generator, so that a run can be repeated. */
function mulberry32(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.state = () => state;
  return next;
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const modifierBits = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };

/** The keys with names, as the protocol wants them. */
const namedKeys = {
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

export class Hand {
  #page;
  #at = [0, 0];
  #modifiers = 0;
  #speed = 600;
  #wobble = 0;
  #random = mulberry32(1);

  constructor(page) {
    this.#page = page;
  }

  /** Sends what follows to another window's page. */
  use(page) {
    this.#page = page;
  }

  set({ speed, wobble, seed }) {
    if (speed !== undefined) this.#speed = speed;
    if (wobble !== undefined) this.#wobble = wobble;
    if (seed !== undefined) this.#random = mulberry32(seed);
  }

  /** What carries over to the next run. */
  get state() {
    return {
      at: this.#at,
      speed: this.#speed,
      wobble: this.#wobble,
      random: this.#random.state(),
    };
  }

  restore({ at, speed, wobble, random }) {
    if (Array.isArray(at)) this.#at = at;
    this.set({ speed, wobble, seed: random });
  }

  async #mouse(type, [x, y], extra = {}) {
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
   * Moves the pointer along a path, from where it is through each point, in
   * steps about 8 ms apart, at the hand's speed, slower at the start and the
   * end, as a hand moves. With wobble, the hand drifts off the path by up to
   * about that many pixels, slowly, as a function of the distance it has
   * gone, so that a curve given as many short pieces wobbles as much as one
   * long piece, and it ends only as near its last point as the drift lets it.
   * The drift grows over the first 60 pixels, so that a short move, as a hand
   * nudging the pointer, lands nearly where it means to. `onPiece` is called
   * with each point's index as the hand sets off towards it.
   */
  async #travel(points, held, onPiece = async () => {}) {
    if (points.length === 0) return;
    const path = [this.#at, ...points];
    const lengths = [0];
    for (let index = 1; index < path.length; index++) {
      const [x0, y0] = path[index - 1];
      const [x1, y1] = path[index];
      lengths.push(lengths[index - 1] + Math.hypot(x1 - x0, y1 - y0));
    }
    const length = lengths[lengths.length - 1];
    const steps = Math.max(1, Math.round((length / this.#speed) * 125));
    // A slow drift on each axis: a few waves along the distance gone, of
    // random phase and wavelength, rather than noise at every step, which a
    // hand's weight smooths out.
    const waves = [0, 1].map(() =>
      [0, 1, 2].map(() => ({
        phase: this.#random() * Math.PI * 2,
        wavelength: 80 + this.#random() * 240,
        size: (this.#random() - 0.5) * 2 * 0.6,
      })),
    );
    const drift = (distance) => {
      const ramp = Math.min(1, distance / 60);
      return waves.map(
        (axis) =>
          this.#wobble *
          ramp *
          axis.reduce(
            (sum, wave) =>
              sum +
              wave.size *
                Math.sin(
                  wave.phase + (distance / wave.wavelength) * Math.PI * 2,
                ),
            0,
          ),
      );
    };
    const pointAt = (distance) => {
      let piece = 1;
      while (piece < lengths.length - 1 && lengths[piece] < distance) piece++;
      const span = lengths[piece] - lengths[piece - 1];
      const t = span === 0 ? 1 : (distance - lengths[piece - 1]) / span;
      const [x0, y0] = path[piece - 1];
      const [x1, y1] = path[piece];
      return { piece, at: [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t] };
    };
    let piece = 0;
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      // Slow in, slow out.
      const distance = length * t * t * (3 - 2 * t);
      const here = pointAt(distance);
      // Every point is passed, and each piece announced, even a short one
      // that a step jumps over.
      while (piece < here.piece) {
        piece++;
        await onPiece(piece);
      }
      const [dx, dy] = drift(distance);
      await this.#mouse(
        "mouseMoved",
        [here.at[0] + dx, here.at[1] + dy],
        held ? { button: "left", buttons: 1 } : { button: "none", buttons: 0 },
      );
      await pause(8);
    }
    while (piece < points.length) {
      piece++;
      await onPiece(piece);
    }
  }

  async #glide(to, held) {
    await this.#travel([to], held);
  }

  async move(to) {
    await this.#glide(to, false);
  }

  async wheel(at, deltaY) {
    await this.move(at);
    await this.#mouse("mouseWheel", this.#at, { deltaX: 0, deltaY });
    await pause(150);
  }

  async clipboard(file) {
    await this.#page.evaluate(
      ({ file }) => {
        const { clipboard, nativeImage } = window.require("electron");
        const image = nativeImage.createFromPath(file);
        if (image.isEmpty()) throw new Error(`no picture at ${file}`);
        clipboard.writeImage(image);
      },
      { file },
    );
  }

  async click(at, count = 1, afterPress, shift = false) {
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
      if (afterPress) await afterPress();
    }
  }

  async #shift(down) {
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
  async stroke(points, shift = []) {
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

  async key(combo) {
    const parts = combo.split("+");
    const name = parts.pop();
    let modifiers = 0;
    for (const part of parts) {
      const modifier = part === "Mod" || part === "Ctrl" ? "Control" : part;
      if (!(modifier in modifierBits)) throw new Error(`no modifier ${part}`);
      modifiers |= modifierBits[modifier];
    }
    const named = namedKeys[name];
    const letter = name.length === 1;
    if (named === undefined && !letter) throw new Error(`no key ${name}`);
    const shifted = (modifiers & modifierBits.Shift) !== 0;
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
    const plain = (modifiers & ~modifierBits.Shift) === 0;
    const text = plain
      ? (named?.text ?? (letter ? key : undefined))
      : undefined;
    const held = [];
    for (const [modifier, bit] of Object.entries(modifierBits)) {
      if ((modifiers & bit) === 0) continue;
      held.push(modifier);
      this.#modifiers |= bit;
      await this.#page.send("Input.dispatchKeyEvent", {
        type: "rawKeyDown",
        key: modifier,
        code: `${modifier}Left`,
        windowsVirtualKeyCode: { Alt: 18, Control: 17, Meta: 91, Shift: 16 }[
          modifier
        ],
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
    for (const modifier of held.reverse()) {
      this.#modifiers &= ~modifierBits[modifier];
      await this.#page.send("Input.dispatchKeyEvent", {
        type: "keyUp",
        key: modifier,
        code: `${modifier}Left`,
        windowsVirtualKeyCode: { Alt: 18, Control: 17, Meta: 91, Shift: 16 }[
          modifier
        ],
        modifiers: this.#modifiers,
      });
    }
    await pause(60);
  }

  async type(text) {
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
const crop = async ({ base64, clip, scale, step }) => {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const [x0, y0, width, height] = clip;
  const ratio = devicePixelRatio;
  const margin = step === undefined ? 0 : 40;
  const inner = [width, height].map((size) => Math.round(size * ratio * scale));
  const canvas = new OffscreenCanvas(
    inner[0] + margin * 2,
    inner[1] + margin * 2,
  );
  const context = canvas.getContext("2d");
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
    inner[0],
    inner[1],
  );
  if (step !== undefined) {
    context.strokeStyle = "#000";
    context.fillStyle = "#000";
    context.lineWidth = 1;
    context.font = "11px sans-serif";
    const right = margin + inner[0];
    const bottom = margin + inner[1];
    const tick = (major) => (major ? 14 : 7);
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
};

/**
 * A screenshot of the window, or of a part of it, enlarged. The part is cut
 * from a whole screenshot, as the protocol's own clip and scale render the
 * page again at another size, which loses the brush's circle and moves it.
 */
export async function capture(page, { clip, scale = 1, step } = {}) {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  if (clip === undefined) {
    if (scale === 1 && step === undefined) return data;
    clip = await page.evaluate(() => [0, 0, innerWidth, innerHeight]);
  }
  return page.evaluate(crop, { base64: data, clip, scale, step });
}

export async function shot(page, { shot, look, clip, scale, step = 10 }) {
  const file = shot ?? look;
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

async function readState() {
  try {
    return JSON.parse(await readFile(statePath, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
}

export async function movePointer(page, at) {
  const state = await readState();
  const hand = new Hand(page);
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: at[0],
    y: at[1],
  });
  await writeFile(statePath, JSON.stringify({ ...hand.state, ...state, at }));
}

// Inspect the editor before and after input. Drafts include a polygon in
// progress. Extra points mean it is still being placed; releasing again on
// its last point commits the same points, and closing adds the first point.
function editorGestureState(at) {
  const editor = document.querySelector(".inkline-editor");
  if (!editor) return null;
  const button = (id) =>
    editor.querySelector(`button[data-inkline-button="${id}"]`);
  const hit = at && document.elementFromPoint(...at);
  const shape = ["ellipse", "polygon", "path"].find(
    (id) => button(id)?.getAttribute("aria-pressed") === "true",
  );
  const toggle = editor.querySelector(".inkline-text-toggle");
  const id = toggle
    ?.getAttribute("aria-controls")
    ?.replace(/^inkline-text-/, "");
  const entry = id && window.app.loadLocalStorage(`inkline-draft:${id}`);
  const strokes =
    typeof entry === "string"
      ? JSON.parse(entry).ink?.strokes
      : entry?.ink?.strokes;
  const last = strokes?.at(-1);
  return {
    id,
    shape,
    count: strokes?.length ?? 0,
    polygon: last?.kind === "polygon" ? last.points : null,
    path: button("finish")?.disabled === false,
    surface: Boolean(hit?.closest(".inkline-surface")),
    button: hit?.closest("button")?.dataset.inklineButton,
    closeButton: Boolean(hit?.closest(".inkline-editor .modal-close-button")),
    surfaceFocused:
      document.activeElement?.classList.contains("inkline-surface"),
  };
}

function finishedShape(action, before, after, polygon) {
  const undo =
    before.button === "undo" || /^(?:Mod|Ctrl)\+Z$/i.test(action.key ?? "");
  const dropped =
    before.button === "clear" || ["Escape", "Delete"].includes(action.key);
  const openPolygon = polygon === before.id && before.polygon !== null;
  const polygonPoint =
    before.surface && before.shape === "polygon" && after?.polygon?.length > 0;
  const points = after?.polygon ?? [];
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
      (/^(?:(?:Mod|Ctrl)\+)?Enter$/i.test(action.key ?? "") &&
        before.surfaceFocused));
  const polygonFinished = closesPolygon || endsPolygon || commitsPolygon;
  return {
    finished: Boolean(
      polygonFinished ||
      (before.shape === "ellipse" &&
        before.surface &&
        after?.count > before.count) ||
      (before.path && !after?.path && !undo && !dropped),
    ),
    polygon:
      polygonFinished || dropped || !after?.polygon
        ? undefined
        : polygonPoint
          ? before.id
          : polygon,
  };
}

if (import.meta.main) {
  const argument = process.argv[2];
  if (argument === undefined) {
    console.error("usage: node hand.mjs '<json actions>' | @file.json");
    process.exit(2);
  }
  /** Everything on standard input, as text. */
  async function standardInput() {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    return Buffer.concat(chunks).toString("utf8");
  }
  const actions = JSON.parse(
    argument === "-"
      ? await standardInput()
      : argument.startsWith("@")
        ? await readFile(argument.slice(1), "utf8")
        : argument,
  );
  let page = await Page.open();
  const hand = new Hand(page);
  /** The title the hand's window starts with, or null for the main window. */
  let windowTitle = null;
  /** Points the hand at a window once it is there. */
  async function useWindow(title, timeout = 5000) {
    const deadline = Date.now() + timeout;
    for (;;) {
      try {
        const next = await Page.open(title ?? undefined);
        page.close();
        page = next;
        hand.use(page);
        windowTitle = title;
        return;
      } catch (error) {
        if (Date.now() > deadline) throw error;
        await pause(100);
      }
    }
  }
  const windowResult = async (closed) => ({
    window: windowTitle ?? "main",
    ...(await page.evaluate(() => ({
      width: innerWidth,
      height: innerHeight,
    }))),
    ...(closed ? { closed } : {}),
  });
  async function returnToMain(closed) {
    await useWindow(null);
    // Let the window manager retile before reporting the main window size.
    await pause(250);
    results.push(await windowResult(closed));
  }
  const state = await readState();
  if (state) hand.restore(state);
  let label = state?.label ?? null;
  let note = state?.note ?? "";
  let polygon = state?.polygon;
  let started = Date.now();
  let completed = [];
  let buttonUndos = 0;
  const records = [];
  const results = [];
  function record() {
    const ended = Date.now();
    const counts = {};
    for (const action of completed) {
      const kind = Object.keys(action)[0];
      counts[kind] = (counts[kind] ?? 0) + 1;
    }
    if (buttonUndos) counts.undoButton = buttonUndos;
    records.push({
      label,
      note,
      at: new Date(started).toISOString(),
      ms: ended - started,
      counts,
      actions: completed,
    });
    started = ended;
    completed = [];
    buttonUndos = 0;
  }
  try {
    for (const action of actions) {
      if ("label" in action) {
        if (
          action.label !== null &&
          (typeof action.label !== "string" ||
            !action.label.trim() ||
            /[\t\r\n]/.test(action.label) ||
            action.label === "(none)")
        )
          throw new Error("label must be a nonempty single-line name or null");
        if (completed.length > 0) record();
        label = action.label;
        if (action.note !== undefined && typeof action.note !== "string")
          throw new Error("label note must be a string");
        note = action.note ?? "";
        started = Date.now();
        completed.push(action);
        continue;
      }
      if ("window" in action) {
        const title =
          action.window === null || action.window === "main"
            ? null
            : action.window;
        if (title !== null && typeof title !== "string")
          throw new Error('window must be a title\'s start, "main", or null');
        await useWindow(title, action.timeout);
        results.push(await windowResult());
        completed.push(action);
        continue;
      }
      if (windowTitle !== null && !(await page.exists()))
        await returnToMain(windowTitle);
      let logged = action;
      try {
        const pointer = "stroke" in action ? action.stroke[0] : action.click;
        const input = pointer !== undefined || "key" in action;
        const at = pointer === "here" ? hand.state.at : pointer;
        let before =
          input && windowTitle === null
            ? await page.evaluate(editorGestureState, at)
            : null;
        let strokes = Number(
          "stroke" in action && (!before || (!before.shape && before.surface)),
        );
        let shapes = 0;
        let editorClosed = false;
        // A click on the drawing places ink; one elsewhere sets something up.
        const onDrawing = "click" in action && Boolean(before?.surface);
        const observeGesture = async () => {
          if (!before) return;
          const after = await page.evaluate(editorGestureState, at);
          if ("click" in action) {
            if (action.shift === true && !before.shape && before.surface)
              strokes++;
            editorClosed ||=
              before.closeButton || !after || after.id !== before.id;
          }
          const result = finishedShape(action, before, after, polygon);
          shapes += Number(result.finished);
          polygon = result.polygon;
          before = after;
        };
        if ("shot" in action || "look" in action) {
          const image = await shot(page, action);
          if (Math.max(image.width, image.height) > 2000)
            console.error(
              "Warning: %s is %dx%d px, over 2000 px on a side. Use clip or reduce scale.",
              image.path,
              image.width,
              image.height,
            );
          results.push(image);
        } else if ("move" in action) await hand.move(action.move);
        else if ("wheel" in action)
          await hand.wheel(action.wheel, action.deltaY);
        else if ("click" in action) {
          const at = action.click === "here" ? hand.state.at : action.click;
          const undoButton = await page.evaluate(
            ([x, y]) =>
              Boolean(
                document
                  .elementFromPoint(x, y)
                  ?.closest(
                    'button[data-inkline-button="undo"]:not(:disabled)',
                  ),
              ),
            at,
          );
          await hand.click(
            action.click,
            action.count,
            observeGesture,
            action.shift === true,
          );
          if (undoButton) buttonUndos += action.count ?? 1;
        } else if ("stroke" in action)
          await hand.stroke(action.stroke, action.shift);
        else if ("key" in action) await hand.key(action.key);
        else if ("type" in action) await hand.type(action.type);
        else if ("waitFor" in action)
          results.push(
            await waitForScreen(page, action.waitFor, action.timeout),
          );
        else if ("wait" in action) await pause(action.wait);
        else if ("hand" in action) hand.set(action.hand);
        else if ("clipboard" in action) {
          await hand.clipboard(action.clipboard);
        } else if ("drop" in action) {
          const [x, y] = action.at;
          const data = {
            items: [],
            files: [action.drop],
            dragOperationsMask: 1,
          };
          await hand.move([x, y]);
          for (const type of ["dragEnter", "dragOver", "drop"]) {
            await page.send("Input.dispatchDragEvent", { type, x, y, data });
            await pause(60);
          }
        } else if ("eval" in action) {
          results.push(await page.evaluate(action.eval));
        } else throw new Error(`unknown action ${JSON.stringify(action)}`);
        if (!("click" in action)) await observeGesture();
        if (
          strokes ||
          shapes ||
          editorClosed ||
          onDrawing ||
          "stroke" in action
        )
          logged = {
            ...action,
            strokes,
            shapes,
            ...(editorClosed ? { editorClosed } : {}),
            ...(onDrawing ? { onDrawing } : {}),
          };
        if (windowTitle !== null && input && !(await page.exists()))
          await returnToMain(windowTitle);
      } catch (error) {
        // A closing window can disappear before it acknowledges the input.
        if (windowTitle === null || (await page.exists())) throw error;
        await returnToMain(windowTitle);
      }
      completed.push(logged);
    }
  } finally {
    record();
    page.close();
    await writeFile(
      statePath,
      JSON.stringify({ ...hand.state, label, note, polygon }),
    );
    await appendFile(
      logPath,
      records.map((entry) => JSON.stringify(entry)).join("\n") + "\n",
    ).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
  if (results.length > 0) console.log(JSON.stringify(results, null, 1));
}
