import { describe, expect, it } from "vitest";
import {
  Hand,
  HandRun,
  parseKey,
  parseState,
  waypoints,
  type RunPage,
} from "../../hand-copy/support/hand.ts";
import type { EditorState } from "../../hand-copy/support/log.ts";
import { seededRandom } from "../../hand-copy/support/random.ts";

describe("parseKey", () => {
  it("types a letter, upper case with Shift", () => {
    expect(parseKey("a")).toEqual({
      modifiers: [],
      key: "a",
      code: "KeyA",
      vk: 65,
      text: "a",
    });
    expect(parseKey("Shift+a")).toMatchObject({ key: "A", text: "A" });
  });

  it("types nothing with Control, and reads Mod and Ctrl as Control", () => {
    expect(parseKey("Mod+Shift+z")).toEqual({
      modifiers: ["Control", "Shift"],
      key: "Z",
      code: "KeyZ",
      vk: 90,
      text: undefined,
    });
    expect(parseKey("Shift+Ctrl+Mod+1").modifiers).toEqual([
      "Control",
      "Shift",
    ]);
    expect(parseKey("Alt+1")).toMatchObject({
      code: "Digit1",
      text: undefined,
    });
  });

  it("knows the named keys", () => {
    expect(parseKey("Enter")).toMatchObject({ code: "Enter", text: "\r" });
    expect(parseKey("Space")).toMatchObject({ key: " ", vk: 32, text: " " });
    expect(parseKey("Plus")).toMatchObject({ code: "Equal", key: "+" });
    expect(parseKey("Mod+ArrowLeft")).toMatchObject({
      key: "ArrowLeft",
      text: undefined,
    });
  });

  it("refuses a key or a modifier it does not know", () => {
    expect(() => parseKey("Hyper+a")).toThrow("no modifier Hyper");
    expect(() => parseKey("constructor+a")).toThrow("no modifier constructor");
    expect(() => parseKey("PageDown")).toThrow("no key PageDown");
  });
});

describe("parseState", () => {
  it("keeps what the state holds of the right type", () => {
    expect(
      parseState({
        at: [10, 20],
        speed: 600,
        wobble: 1,
        random: 42,
        label: "a1",
        note: "",
        polygon: "draft",
      }),
    ).toEqual({
      at: [10, 20],
      speed: 600,
      wobble: 1,
      random: 42,
      label: "a1",
      note: "",
      polygon: "draft",
    });
    expect(parseState({ label: null })).toEqual({ label: null });
  });

  it("drops what is not, and takes no state from anything but an object", () => {
    expect(
      parseState({ at: [1], speed: "fast", label: 3, polygon: null }),
    ).toEqual({});
    expect(parseState([1, 2])).toBeNull();
  });
});

describe("waypoints", () => {
  const still = () => ({ speed: 600, wobble: 0, random: seededRandom(1) });

  it("goes through a point that a step of time passes", () => {
    // Three pixels of path take less than one step at this speed.
    const way = waypoints(
      [0, 0],
      [
        [1, 1],
        [2, 0],
      ],
      still(),
    );
    expect(way).toEqual([
      { at: [1, 1], towards: 1, timed: false },
      { at: [2, 0], towards: 2, timed: true },
    ]);
  });

  it("keeps every corner of a hook at the end of a long piece", () => {
    const points: [number, number][] = [
      [100, 0],
      [100, 3],
      [97, 3],
      [97, 1],
    ];
    const way = waypoints([0, 0], points, still());
    const places = way.map(({ at }) => at.join(","));
    for (const point of points) expect(places).toContain(point.join(","));
    // In the order given, each on the way to itself.
    const at = points.map((point) => places.indexOf(point.join(",")));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at.map((index) => way[index]?.towards)).toEqual([1, 2, 3, 4]);
    expect(way.map(({ towards }) => towards)).toEqual(
      way.map(({ towards }) => towards).sort((a, b) => a - b),
    );
  });

  it("takes a step of time for each 8 ms at the hand's speed, slower at the ends", () => {
    const way = waypoints([0, 0], [[120, 0]], still());
    // 120 px at 600 px a second is 0.2 s.
    expect(way).toHaveLength(25);
    expect(way.every(({ timed, towards }) => timed && towards === 1)).toBe(
      true,
    );
    expect(way.at(-1)?.at).toEqual([120, 0]);
    const x = way.map(({ at }) => at[0]);
    expect(x).toEqual([...x].sort((a, b) => a - b));
    const first = x[0] ?? 0;
    const middle = (x[12] ?? 0) - (x[11] ?? 0);
    expect(first).toBeLessThan(middle / 4);
    // Half the speed, twice the steps.
    expect(
      waypoints([0, 0], [[120, 0]], { ...still(), speed: 300 }),
    ).toHaveLength(50);
  });

  it("sends a point once when a step of time ends on it", () => {
    const way = waypoints(
      [0, 0],
      [
        [3, 0],
        [3, 0],
      ],
      still(),
    );
    expect(way).toEqual([{ at: [3, 0], towards: 1, timed: true }]);
    expect(waypoints([5, 5], [], still())).toEqual([]);
  });

  it("drifts off the path by about the wobble, the same for a seed", () => {
    const wobbly = (seed: number) =>
      waypoints([0, 0], [[300, 0]], {
        speed: 600,
        wobble: 3,
        random: seededRandom(seed),
      });
    const way = wobbly(7);
    expect(wobbly(7)).toEqual(way);
    expect(wobbly(8)).not.toEqual(way);
    const off = way.map(({ at }) => Math.abs(at[1]));
    expect(Math.max(...off)).toBeGreaterThan(0.3);
    // Three waves of up to 0.6 of the wobble each.
    expect(Math.max(...off)).toBeLessThanOrEqual(3 * 1.8);
    // The drift grows over the first 60 px.
    const early = way.filter(({ at }) => at[0] < 6);
    expect(early.length).toBeGreaterThan(0);
    for (const { at } of early)
      expect(Math.abs(at[1])).toBeLessThanOrEqual(3 * 1.8 * 0.15);
  });
});

/** A page that keeps what the hand sends it. */
function recorder() {
  const sent: { method: string; params: object | undefined }[] = [];
  const page: RunPage = {
    send: (method, params) => {
      sent.push({ method, params });
      return Promise.resolve(undefined);
    },
    evaluate: () => Promise.reject(new Error("no page in this test")),
    exists: () => Promise.resolve(true),
    close: () => undefined,
  };
  return { page, sent };
}

describe("Hand", () => {
  it("holds Shift for the points it is given for, and reaches each of them", async () => {
    const { page, sent } = recorder();
    const hand = new Hand(page);
    await hand.stroke(
      [
        [10, 10],
        [10, 14],
        [14, 14],
      ],
      [false, true, false],
    );
    const events = sent.map(({ method, params }) => ({ method, ...params }));
    const index = (wanted: Record<string, unknown>) =>
      events.findIndex((event) =>
        Object.entries(wanted).every(
          ([key, value]) => Reflect.get(event, key) === value,
        ),
      );
    const press = index({ type: "mousePressed", x: 10, y: 10 });
    const shiftDown = index({ type: "rawKeyDown", key: "Shift" });
    const corner = index({ type: "mouseMoved", x: 10, y: 14, modifiers: 8 });
    const shiftUp = index({ type: "keyUp", key: "Shift" });
    const end = index({ type: "mouseMoved", x: 14, y: 14, modifiers: 0 });
    const release = index({ type: "mouseReleased", x: 14, y: 14 });
    expect([press, shiftDown, corner, shiftUp, end, release]).toEqual(
      [press, shiftDown, corner, shiftUp, end, release].sort((a, b) => a - b),
    );
    expect(press).toBeGreaterThan(-1);
    expect(hand.state.at).toEqual([14, 14]);
  });
});

describe("HandRun", () => {
  const drag = {
    stroke: [
      [10, 10],
      [30, 10],
    ],
  };
  const open: EditorState = {
    id: "d1",
    count: 1,
    drawing: "one stroke",
    polygon: null,
    path: false,
    surface: true,
    closeButton: false,
  };

  /** Logs one drag, with the editor in each of `states` as it is read. */
  async function logged(states: readonly (EditorState | null)[]) {
    let read = 0;
    const run = new HandRun(recorder().page, null, () =>
      Promise.resolve(states[read++] ?? null),
    );
    await run.perform([{ label: "a1" }, drag]);
    expect(read).toBe(2);
    const [record] = run.finish();
    return record?.actions.at(-1);
  }

  it("logs a drag that changed the drawing as a stroke", async () => {
    const drawn = { ...open, count: 2, drawing: "two strokes" };
    expect(await logged([open, drawn])).toMatchObject({
      strokes: 1,
      shapes: 0,
    });
  });

  it("logs no stroke for a drag that drew nothing", async () => {
    // As with Move on, which pans the picture under the drawing.
    expect(await logged([open, open])).toMatchObject({ strokes: 0, shapes: 0 });
    // Off the drawing, as on a slider of the editor's.
    expect(
      await logged([
        { ...open, surface: false },
        { ...open, surface: false },
      ]),
    ).toMatchObject({ strokes: 0, shapes: 0 });
  });

  it("logs no stroke for a drag with no editor open", async () => {
    let read = 0;
    const run = new HandRun(recorder().page, null, () => {
      read++;
      return Promise.resolve(null);
    });
    await run.perform([drag]);
    expect(read).toBe(1);
    expect(run.finish()[0]?.actions[0]).toMatchObject({
      strokes: 0,
      shapes: 0,
    });
  });
});
