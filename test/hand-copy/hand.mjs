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
//   {"key": "Mod+Shift+Z"}           a key, with its modifiers
//   {"type": "text"}                 typed text
//   {"wait": 300}                    milliseconds
//   {"hand": {"speed": 600, "wobble": 1.2, "seed": 7}}   how the hand moves
//   {"eval": "expression"}           for setting up only, never for drawing
//
// Coordinates are CSS pixels from the window's top left corner.

import { readFile, writeFile } from "node:fs/promises";
import { Page } from "./cdp.mjs";

/** A seeded generator, so that a run can be repeated. */
function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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
};

class Hand {
  #page;
  #at = [0, 0];
  #modifiers = 0;
  #speed = 600;
  #wobble = 0;
  #random = mulberry32(1);

  constructor(page) {
    this.#page = page;
  }

  set({ speed, wobble, seed }) {
    if (speed !== undefined) this.#speed = speed;
    if (wobble !== undefined) this.#wobble = wobble;
    if (seed !== undefined) this.#random = mulberry32(seed);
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
   * Moves from where the pointer is to `to`, in steps about 8 ms apart, at
   * the hand's speed, slower at each end, as a hand moves. With wobble, the
   * path drifts to either side by about that many pixels, and comes back to
   * the target at the end only as nearly as a hand does.
   */
  async #glide(to, held) {
    const from = this.#at;
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const steps = Math.max(1, Math.round((length / this.#speed) * 125));
    const wobble = this.#wobble;
    // A slow drift: a few waves of random phase, rather than noise at every
    // step, which a hand's weight smooths out.
    const waves = [0, 1, 2].map(() => ({
      phase: this.#random() * Math.PI * 2,
      turns: 0.5 + this.#random() * 2.5,
      size: (this.#random() - 0.5) * 2,
    }));
    const miss = [
      (this.#random() - 0.5) * 2 * wobble,
      (this.#random() - 0.5) * 2 * wobble,
    ];
    const normal =
      length === 0
        ? [0, 0]
        : [-(to[1] - from[1]) / length, (to[0] - from[0]) / length];
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      // Slow in, slow out.
      const eased = t * t * (3 - 2 * t);
      let aside = 0;
      for (const wave of waves) {
        aside +=
          wave.size * Math.sin(wave.phase + t * wave.turns * Math.PI * 2);
      }
      // No drift at the start, where the hand already is.
      const drift = wobble * aside * 0.6 * Math.min(1, t * 4);
      const x = from[0] + (to[0] - from[0]) * eased + normal[0] * drift;
      const y = from[1] + (to[1] - from[1]) * eased + normal[1] * drift;
      await this.#mouse(
        "mouseMoved",
        [x + miss[0] * t, y + miss[1] * t],
        held ? { button: "left", buttons: 1 } : { button: "none", buttons: 0 },
      );
      await pause(8);
    }
  }

  async move(to) {
    await this.#glide(to, false);
  }

  async click(at, count = 1) {
    await this.#glide(at, false);
    for (let press = 1; press <= count; press++) {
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
      await pause(60);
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
    await this.#glide(first, false);
    await this.#shift(shift[0] === true);
    await pause(30);
    await this.#mouse("mousePressed", this.#at, {
      button: "left",
      buttons: 1,
      clickCount: 1,
    });
    await pause(30);
    for (const [index, point] of rest.entries()) {
      await this.#shift(shift[index + 1] === true);
      await this.#glide(point, true);
    }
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

async function shot(page, { shot: file, clip, scale = 1 }) {
  const { data } = await page.send("Page.captureScreenshot", {
    format: "png",
    ...(clip === undefined
      ? {}
      : {
          clip: {
            x: clip[0],
            y: clip[1],
            width: clip[2],
            height: clip[3],
            scale,
          },
        }),
  });
  await writeFile(file, Buffer.from(data, "base64"));
}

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
const page = await Page.open();
const hand = new Hand(page);
const results = [];
try {
  for (const action of actions) {
    if ("shot" in action) await shot(page, action);
    else if ("move" in action) await hand.move(action.move);
    else if ("click" in action) await hand.click(action.click, action.count);
    else if ("stroke" in action) await hand.stroke(action.stroke, action.shift);
    else if ("key" in action) await hand.key(action.key);
    else if ("type" in action) await hand.type(action.type);
    else if ("wait" in action) await pause(action.wait);
    else if ("hand" in action) hand.set(action.hand);
    else if ("eval" in action) {
      const { result, exceptionDetails } = await page.send("Runtime.evaluate", {
        expression: action.eval,
        awaitPromise: true,
        returnByValue: true,
      });
      if (exceptionDetails !== undefined) {
        throw new Error(JSON.stringify(exceptionDetails));
      }
      results.push(result.value);
    } else throw new Error(`unknown action ${JSON.stringify(action)}`);
  }
} finally {
  page.close();
}
if (results.length > 0) console.log(JSON.stringify(results, null, 1));
