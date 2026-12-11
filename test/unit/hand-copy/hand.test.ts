import { describe, expect, it, vi } from "vitest";
import {
  Hand,
  HandRun,
  parseKey,
  parseState,
  waypoints,
  type RunPage,
  type SavedState,
} from "../../hand-copy/support/hand.ts";
import {
  Refused,
  type EditorState,
  type Seen,
  type Sight,
} from "../../hand-copy/support/log.ts";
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
  const sight = {
    gestures: 2,
    looksBefore: 1,
    looksAfter: 0,
    mostBetweenLooks: 2,
    sinceLook: 2,
    editorClosed: true,
  };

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
        dropped: "other draft",
        seen: { sights: [["a1", { ...sight, more: 1 }]], lost: false },
      }),
    ).toEqual({
      at: [10, 20],
      speed: 600,
      wobble: 1,
      random: 42,
      label: "a1",
      note: "",
      polygon: "draft",
      dropped: "other draft",
      seen: { sights: [["a1", sight]], lost: false },
    });
    expect(parseState({ label: null })).toEqual({ label: null });
  });

  it("drops what is not, and takes no state from anything but an object", () => {
    expect(
      parseState({
        at: [1],
        speed: "fast",
        label: 3,
        polygon: null,
        dropped: 1,
        seen: { sights: [["a1", { ...sight, sinceLook: -1 }]], lost: false },
      }),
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
    size: () => Promise.resolve({ width: 1600, height: 900 }),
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
    area: [325, 395, 944, 330],
  };

  /** What the label a1 has seen: a look, and what `sight` says besides. */
  const seen = (sight: Partial<Sight> = {}): Seen => ({
    sights: [
      [
        "a1",
        {
          gestures: 0,
          looksBefore: 1,
          looksAfter: 0,
          mostBetweenLooks: 0,
          sinceLook: 0,
          editorClosed: false,
          ...sight,
        },
      ],
    ],
    lost: false,
  });
  /** A label that has seen a look, and drawn nothing since. */
  const looked = seen();
  /** What a hand keeps that has seen and drawn nothing yet. */
  const nothing: Seen = { sights: [], lost: false };
  /** Takes a look or a shot without a page to take it of. */
  const take: ConstructorParameters<typeof HandRun>[3] = (
    _page,
    { shot, look },
  ) => Promise.resolve({ path: shot ?? look ?? "", width: 1, height: 1 });
  /** One that has drawn a stroke since, which no look has followed. */
  const unlooked = seen({ gestures: 1, sinceLook: 1 });

  /** Logs one drag, with the editor in each of `states` as it is read. */
  async function logged(states: readonly (EditorState | null)[]) {
    let read = 0;
    const run = new HandRun(
      recorder().page,
      { label: "a1", seen: looked },
      () => Promise.resolve(states[read++] ?? null),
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
    // Begun beside the drawing, which the hand warns of.
    const warned = vi.spyOn(console, "error").mockReturnValue();
    expect(
      await logged([
        { ...open, surface: false },
        { ...open, surface: false },
      ]),
    ).toMatchObject({ strokes: 0, shapes: 0 });
    expect(warned).toHaveBeenCalledOnce();
    warned.mockRestore();
  });

  it("logs no stroke for a drag with no editor open", async () => {
    let read = 0;
    const run = new HandRun(recorder().page, null, () => {
      read++;
      return Promise.resolve(null);
    });
    await run.perform([drag]);
    // Before the drag and after it, lest an editor opened under it.
    expect(read).toBe(2);
    expect(run.finish()[0]?.actions[0]).toMatchObject({
      strokes: 0,
      shapes: 0,
    });
  });

  /**
   * A run under the label a1 with an editor open, whose drawing differs each
   * time it is read, so that every drag on it draws a stroke.
   */
  function drawing(seen: Seen = nothing, state: Partial<EditorState> = {}) {
    let read = 0;
    const { page, sent } = recorder();
    const run = new HandRun(page, { label: "a1", seen }, () =>
      Promise.resolve({ ...open, drawing: String(read++), ...state }),
    );
    return { run, sent };
  }

  it("refuses to draw before a look under the label has been seen", async () => {
    const { run, sent } = drawing();
    const refusal = run.perform([drag, { key: "P" }]);
    await expect(refusal).rejects.toBeInstanceOf(Refused);
    await expect(refusal).rejects.toThrow(
      'Not drawn: no look under the label "a1" has been seen yet. Action 1 of 2 was not carried out, nor the 1 after it. End a command with a look,',
    );
    expect(sent).toEqual([]);
    const [record] = run.finish();
    expect(record?.counts).toEqual({ refused: 1 });
    expect(record?.actions).toEqual([
      {
        refused: 'Not drawn: no look under the label "a1" has been seen yet.',
        action: drag,
      },
    ]);
  });

  it("refuses to draw under another label until that has seen a look", async () => {
    const { run } = drawing(looked);
    await expect(run.perform([{ label: "a1" }])).resolves.toBeUndefined();
    await expect(run.perform([{ label: "a2" }, drag])).rejects.toThrow(
      'no look under the label "a2"',
    );
  });

  it("refuses a fourth stroke since the last look that was seen", async () => {
    const { run } = drawing(looked);
    await expect(run.perform([drag, drag, drag, drag])).rejects.toThrow(
      "Not drawn: 3 strokes or shapes have been drawn since the last look that was seen. Action 4 of 4 was not carried out. End a command",
    );
    run.finish();
    expect(run.state.seen).toEqual(
      seen({ gestures: 3, sinceLook: 3, mostBetweenLooks: 3 }),
    );
  });

  it("refuses to save a drawing that no look followed", async () => {
    const { run } = drawing(looked);
    await expect(run.perform([drag, { key: "Mod+Enter" }])).rejects.toThrow(
      "Not saved: no look has been taken since the last stroke or shape. Action 2 of 2",
    );
    const next = drawing(unlooked, { surface: false, button: "next" });
    await expect(next.run.perform([{ click: [5, 5] }])).rejects.toThrow(
      "Not saved",
    );
    expect(next.sent).toEqual([]);
  });

  it("saves a drawing that a look followed, and one with nothing drawn", async () => {
    const followed = drawing(
      seen({ gestures: 2, sinceLook: 2, looksAfter: 1 }),
    );
    await expect(
      followed.run.perform([{ key: "Mod+Shift+Enter" }]),
    ).resolves.toBeUndefined();
    const empty = drawing();
    await expect(
      empty.run.perform([{ key: "Mod+Enter" }]),
    ).resolves.toBeUndefined();
  });

  it("refuses nothing off the drawing, and warns of a drag that began there", async () => {
    const warned = vi.spyOn(console, "error").mockReturnValue();
    const { run } = drawing(undefined, { surface: false });
    await expect(
      run.perform([drag, { key: "Shift+G" }]),
    ).resolves.toBeUndefined();
    expect(run.finish()[0]?.counts).toEqual({ stroke: 1, key: 1 });
    expect(warned).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("the stroke began off the drawing"),
      10,
      10,
    );
    warned.mockRestore();
  });

  it("stops a click before the press that would draw a fourth stroke", async () => {
    const { run, sent } = drawing(seen({ gestures: 2, sinceLook: 2 }));
    const click = { click: [10, 10], count: 2 };
    const full =
      "Not drawn: 3 strokes or shapes have been drawn since the last look that was seen.";
    // The first press may draw, and draws the third dot: room is kept for
    // no press beyond the next.
    await expect(run.perform([click])).rejects.toThrow(
      `${full} Action 1 of 1 stopped after 1 of its 2 presses. End a command with a look,`,
    );
    const pressed = () =>
      sent.filter(
        ({ params }) => Reflect.get(params ?? {}, "type") === "mousePressed",
      ).length;
    expect(pressed()).toBe(1);
    // After it, not one press may.
    await expect(run.perform([click])).rejects.toThrow(
      `${full} Action 1 of 1 was not carried out.`,
    );
    expect(pressed()).toBe(1);
    expect(run.finish()[0]?.actions).toEqual([
      { click: [10, 10], count: 1, strokes: 1, shapes: 0, onDrawing: true },
      {
        refused: `${full} The click stopped after 1 of its 2 presses.`,
        action: click,
      },
      { refused: full, action: click },
    ]);
    expect(run.state.seen).toEqual(
      seen({ gestures: 3, sinceLook: 3, mostBetweenLooks: 3 }),
    );
  });

  it("lets the two presses that end a polygon make one shape", async () => {
    // Two dots since the look, and a polygon begun with one corner.
    const begun = {
      ...open,
      shape: "polygon",
      count: 3,
      drawing: "a corner",
      polygon: [200, 200],
    };
    // The first press places a corner, which is no shape yet. The second,
    // on that corner, ends the polygon there, which leaves its points as
    // they were.
    const ended = {
      ...begun,
      drawing: "two corners",
      polygon: [200, 200, 250, 250],
    };
    /** A click of `count` presses on the new corner's place. */
    const clicking = async (count: number) => {
      let read = 0;
      const { page, sent } = recorder();
      const run = new HandRun(
        page,
        {
          label: "a1",
          seen: seen({ gestures: 2, sinceLook: 2 }),
          polygon: "d1",
        },
        () => Promise.resolve(read++ === 0 ? begun : ended),
        take,
      );
      const outcome = await run.perform([{ click: [250, 250], count }]).then(
        () => null,
        (error: unknown) => error,
      );
      const presses = sent.filter(
        ({ params }) => Reflect.get(params ?? {}, "type") === "mousePressed",
      ).length;
      const [record] = run.finish();
      return { outcome, presses, record, state: run.state };
    };
    const twice = await clicking(2);
    expect(twice.outcome).toBeNull();
    expect(twice.record?.actions).toEqual([
      { click: [250, 250], count: 2, strokes: 0, shapes: 1, onDrawing: true },
    ]);
    expect(twice.state.seen).toEqual(
      seen({ gestures: 3, sinceLook: 3, mostBetweenLooks: 3 }),
    );
    expect(twice.state.polygon).toBeUndefined();
    // That polygon is the third shape since the look, so a press more,
    // which would begin another, is not sent.
    const thrice = await clicking(3);
    expect(thrice.outcome).toHaveProperty(
      "message",
      expect.stringContaining(
        "Not drawn: 3 strokes or shapes have been drawn since the last look that was seen. Action 1 of 1 stopped after 2 of its 3 presses.",
      ),
    );
    expect(thrice.presses).toBe(2);
    expect(thrice.record?.actions[0]).toEqual({
      click: [250, 250],
      count: 2,
      strokes: 0,
      shapes: 1,
      onDrawing: true,
    });
  });

  it("counts the presses of the Undo button it clicked or pushed", async () => {
    const { run } = drawing(undefined, { surface: false, button: "undo" });
    // Enter and Space push the button that has the focus, as a click does;
    // Mod+Z is counted by its key, and any other key pushes nothing.
    await run.perform([
      { click: [5, 5], count: 2 },
      { key: "Enter" },
      { key: "Space" },
      { key: "Mod+Z" },
      { key: "P" },
    ]);
    expect(run.finish()[0]?.counts).toEqual({
      click: 1,
      key: 4,
      undoButton: 4,
    });
  });

  it("takes every way of saving for a save", async () => {
    const off = { surface: false, surfaceFocused: false };
    const refused = async (action: unknown, editor: Partial<EditorState>) => {
      const { run, sent } = drawing(unlooked, { ...off, ...editor });
      await expect(run.perform([action])).rejects.toThrow(
        "Not saved: no look has been taken since the last stroke or shape.",
      );
      expect(sent).toEqual([]);
    };
    // Mod+S saves and leaves the editor open, and modifiers come in any order.
    for (const key of ["Mod+S", "Ctrl+s", "Shift+Mod+Enter", "Control+Enter"])
      await refused({ key }, {});
    // Tab gives Save or Next the focus, and Enter or Space pushes it.
    for (const button of ["save", "next"])
      for (const key of ["Enter", "Space", "Shift+Enter"])
        await refused({ key }, { button });
    // Another key leaves the button alone, and Enter pushes another button.
    const { run } = drawing(unlooked, { ...off, button: "save" });
    await expect(run.perform([{ key: "Tab" }])).resolves.toBeUndefined();
    const other = drawing(unlooked, { ...off, button: "guides" });
    await expect(
      other.run.perform([{ key: "Enter" }]),
    ).resolves.toBeUndefined();
  });

  it("refuses a save that would make a shape being placed ink", async () => {
    const polygon = { shape: "polygon", polygon: [0, 0, 9, 0, 9, 9] };
    // Each has had its look, which showed the shape before it was ink.
    const state = { label: "a1", seen: looked, polygon: "d1" };
    const saved = (action: unknown, editor: Partial<EditorState>) => {
      const { page, sent } = recorder();
      const run = new HandRun(page, state, () =>
        Promise.resolve({ ...open, surface: false, ...editor }),
      );
      return { saving: run.perform([action]), sent };
    };
    const click = { click: [5, 5] };
    for (const [action, editor] of [
      [click, { ...polygon, button: "next" }],
      [click, { ...polygon, button: "save" }],
      [{ key: "Mod+Enter" }, polygon],
    ] as const) {
      const { saving, sent } = saved(action, editor);
      await expect(saving).rejects.toThrow(
        "Not saved: the polygon being placed is not ink yet",
      );
      expect(sent).toEqual([]);
    }
    await expect(
      saved({ key: "Ctrl+Shift+Enter" }, { path: true }).saving,
    ).rejects.toThrow("Not saved: the path being placed is not ink yet");
    // A polygon that another drawing left open is none of this one's.
    await expect(
      saved({ key: "Mod+Enter" }, { ...polygon, id: "d2" }).saving,
    ).resolves.toBeUndefined();
  });

  it("refuses to make a shape ink that no look under the label came before", async () => {
    // Esc dropped the path under another label, and Undo brought it back.
    const placed = { surface: false, path: true };
    const finished = drawing(undefined, { ...placed, button: "finish" });
    await expect(finished.run.perform([{ click: [5, 5] }])).rejects.toThrow(
      'Not drawn: no look under the label "a1" has been seen yet. A path is being placed, which this could make ink.',
    );
    expect(finished.sent).toEqual([]);
    // A key could do as much, as Enter does.
    const entered = drawing(undefined, placed);
    await expect(entered.run.perform([{ key: "Enter" }])).rejects.toThrow(
      "Not drawn",
    );
    // After three strokes since the last look, it would be a fourth.
    const full = drawing(
      seen({ gestures: 3, sinceLook: 3, mostBetweenLooks: 3 }),
      placed,
    );
    await expect(full.run.perform([{ key: "Enter" }])).rejects.toThrow(
      "Not drawn: 3 strokes or shapes have been drawn since the last look that was seen. A path is being placed",
    );
    // With a look seen and room for it, the shape is made ink as ever.
    const allowed = drawing(looked, placed);
    await expect(
      allowed.run.perform([{ key: "Enter" }]),
    ).resolves.toBeUndefined();
  });

  it("lets a shape that may not become ink be dropped or left as it is", async () => {
    const placed = { surface: false, path: true };
    // Esc drops it, as Clear does with the drawing, Undo and Delete take its
    // last step back, and Tab moves the focus.
    for (const key of [
      "Escape",
      "Mod+Delete",
      "Delete",
      "Mod+Z",
      "Tab",
      "Shift+Tab",
    ]) {
      const { run } = drawing(undefined, placed);
      await expect(run.perform([{ key }])).resolves.toBeUndefined();
    }
    const undone = drawing(undefined, { ...placed, button: "undo" });
    await expect(
      undone.run.perform([{ click: [5, 5] }, { key: "Space" }]),
    ).resolves.toBeUndefined();
    // A question of the editor's takes the input, and saves by Save alone.
    const asked = { ...placed, asking: true };
    for (const answer of ["Discard", "Keep drawing"]) {
      const { run } = drawing(undefined, { ...asked, answer });
      await expect(
        run.perform([{ click: [5, 5] }, { key: "Enter" }, { key: "Escape" }]),
      ).resolves.toBeUndefined();
    }
    const saved = drawing(undefined, { ...asked, answer: "Save" });
    await expect(saved.run.perform([{ key: "Enter" }])).rejects.toThrow(
      "Not saved: the path being placed is not ink yet",
    );
    // The refusal of anything else says how to be rid of the shape.
    const other = drawing(undefined, placed);
    await expect(other.run.perform([{ key: "Y" }])).rejects.toThrow(
      "A path is being placed, which this could make ink. Esc drops it.",
    );
  });

  it("knows a polygon again that was dropped and that Undo brought back", async () => {
    const without = { ...open, shape: "polygon", surface: false };
    const placed = {
      ...without,
      count: 2,
      drawing: "a stroke and a polygon",
      polygon: [0, 0, 9, 0, 9, 9],
    };
    // Esc drops it, and so do Clear's two keys; Undo is a key or its button,
    // which Enter pushes while it has the focus.
    const undo = { ...without, button: "undo", surfaceFocused: false };
    for (const [drop, back, from] of [
      ["Escape", "Mod+Z", without],
      ["Mod+Delete", "Ctrl+Z", without],
      ["Mod+Backspace", "Enter", undo],
    ] as const) {
      let read = 0;
      const states = [placed, without, from, placed, placed];
      const reader = () => Promise.resolve(states[read++] ?? null);
      const run = new HandRun(
        recorder().page,
        { label: "a1", seen: unlooked, polygon: "d1" },
        reader,
      );
      await run.perform([{ key: drop }]);
      expect(run.state).toMatchObject({ dropped: "d1" });
      expect(run.state.polygon).toBeUndefined();
      // The next run takes it up from the state the hand keeps.
      run.finish();
      const kept: unknown = JSON.parse(JSON.stringify(run.state));
      const next = new HandRun(recorder().page, parseState(kept), reader);
      await next.perform([{ key: back }]);
      expect(next.state).toMatchObject({ polygon: "d1" });
      expect(next.state.dropped).toBeUndefined();
      // So a save that would make it ink is refused, as before it was dropped.
      await expect(next.perform([{ key: "Mod+Enter" }])).rejects.toThrow(
        "Not saved: the polygon being placed is not ink yet",
      );
    }
  });

  it("takes the Save of the question that closing asks for a save", async () => {
    const asked = { surface: false, answer: "Save" };
    const clicked = drawing(unlooked, asked);
    await expect(clicked.run.perform([{ click: [5, 5] }])).rejects.toThrow(
      "Not saved: no look has been taken",
    );
    // It has the focus when the question opens.
    for (const key of ["Enter", "Space"]) {
      const pressed = drawing(unlooked, asked);
      await expect(pressed.run.perform([{ key }])).rejects.toThrow("Not saved");
      expect(pressed.sent).toEqual([]);
    }
    const replaced = drawing(unlooked, { surface: false, answer: "Replace" });
    await expect(replaced.run.perform([{ key: "Enter" }])).rejects.toThrow(
      "Not saved",
    );
    // Discard saves nothing, and neither does a key that pushes no button.
    const discarded = drawing(unlooked, { surface: false, answer: "Discard" });
    await expect(
      discarded.run.perform([{ key: "Enter" }, { click: [5, 5] }]),
    ).resolves.toBeUndefined();
    const other = drawing(unlooked, asked);
    await expect(other.run.perform([{ key: "Tab" }])).resolves.toBeUndefined();
  });

  it("keeps a drawing that no look followed under its label", async () => {
    const { run } = drawing(looked);
    for (const label of ["a2", null]) {
      await expect(
        run.perform([drag, { label }, { key: "Mod+Enter" }]),
      ).rejects.toThrow(
        'Not relabelled: the drawing under the label "a1" has had no look since its last stroke or shape',
      );
      expect(run.recorder.label).toBe("a1");
    }
    // Under its own label, the save is refused as ever.
    await expect(run.perform([{ key: "Mod+Enter" }])).rejects.toThrow(
      "Not saved",
    );
    const [record] = run.finish();
    expect(record?.label).toBe("a1");
    expect(record?.counts).toEqual({ stroke: 2, refused: 3 });
  });

  it("lets the label change once the drawing was looked at or given up", async () => {
    // As a look left it: a stroke, and a look after it.
    const followed = drawing(
      seen({ gestures: 1, sinceLook: 1, looksAfter: 1 }),
    );
    await followed.run.perform([{ label: "a2" }]);
    expect(followed.run.recorder.label).toBe("a2");
    // Closed without saving, by a click seen to close the editor.
    let read = 0;
    const { page } = recorder();
    const closing = new HandRun(page, { label: "a1", seen: looked }, () =>
      Promise.resolve(
        [open, { ...open, drawing: "more" }, { ...open, surface: false }][
          read++
        ] ?? null,
      ),
    );
    await closing.perform([drag, { click: [5, 5] }, { label: "a2" }]);
    const records = closing.finish();
    expect(records.map(({ label }) => label)).toEqual(["a1", "a2"]);
    expect(records[0]?.actions.at(-1)).toMatchObject({ editorClosed: true });
    expect(closing.state.seen).toEqual(
      seen({
        gestures: 1,
        sinceLook: 1,
        mostBetweenLooks: 1,
        editorClosed: true,
      }),
    );
  });

  it("refuses a label change while a shape is being placed", async () => {
    const { run } = drawing(looked, { path: true });
    await expect(run.perform([{ label: "a2" }])).rejects.toThrow(
      'Not relabelled: the path being placed under the label "a1" is not ink yet.',
    );
    // The same label again changes nothing, and is not looked into.
    await expect(run.perform([{ label: "a1" }])).resolves.toBeUndefined();
  });

  it("says of a key pressed in the editor whether it closed it", async () => {
    let read = 0;
    const { page } = recorder();
    const run = new HandRun(page, { label: "a1", seen: looked }, () =>
      Promise.resolve([open, open, open, null][read++] ?? null),
    );
    // Esc that asks about the drawing's changes, and then one that closes.
    await run.perform([{ key: "Escape" }, { key: "Escape" }, { key: "P" }]);
    expect(run.finish()[0]?.actions).toEqual([
      { key: "Escape", editorClosed: false },
      { key: "Escape", strokes: 0, shapes: 0, editorClosed: true },
      { key: "P", editorClosed: false },
    ]);
  });

  it("takes a picture for a look only if it shows the drawing", async () => {
    /** What one picture is logged as, and what the label has seen by it. */
    const pictured = async (
      action: unknown,
      editor: EditorState | null = open,
    ) => {
      const run = new HandRun(
        recorder().page,
        { label: "a1", seen: nothing },
        () => Promise.resolve(editor),
        take,
      );
      await run.perform([action]);
      const [record] = run.finish();
      return {
        logged: record?.actions[0],
        looksBefore: run.state.seen?.sights[0]?.[1].looksBefore ?? 0,
      };
    };
    // The window shows the drawing from (325, 395), 944 wide and 330 tall.
    for (const action of [
      { look: "look.png" },
      { shot: "shot.png" },
      { look: "look.png", clip: [325, 395, 944, 330] },
      { shot: "shot.png", clip: [1200, 700, 400, 200] },
    ])
      expect(await pictured(action)).toEqual({
        logged: { ...action, shows: true },
        looksBefore: 1,
      });
    const warned = vi.spyOn(console, "error").mockReturnValue();
    // With no editor open, a picture is of something else, and none the
    // worse for it.
    const look = { look: "look.png" };
    expect(await pictured(look, null)).toEqual({
      logged: { ...look, shows: false },
      looksBefore: 0,
    });
    expect(warned).not.toHaveBeenCalled();
    // The toolbar alone, or the note beside the drawing, shows none of it,
    // and neither does a picture with the drawing outside the window or
    // under a dialog, as a question of the editor's. The hand says so of each.
    for (const [action, editor, why] of [
      [{ look: "look.png", clip: [325, 0, 944, 395] }, open, "its clip holds"],
      [{ shot: "shot.png", clip: [0, 0, 325, 900] }, open, "its clip holds"],
      [look, { ...open, area: undefined }, "the drawing lies outside"],
      [look, { ...open, asking: true }, "a dialog lies over the drawing"],
    ] as const) {
      expect(await pictured(action, editor)).toEqual({
        logged: { ...action, shows: false },
        looksBefore: 0,
      });
      expect(warned).toHaveBeenLastCalledWith(
        "Warning: %s is no look at the drawing, since %s.",
        "look" in action ? action.look : action.shot,
        expect.stringContaining(why),
      );
    }
    expect(warned).toHaveBeenCalledTimes(4);
    warned.mockRestore();
  });

  /** A run that can go to the window of the settings, which has no editor. */
  function windowed(state: SavedState, editor: EditorState = open) {
    const { page, sent } = recorder();
    const settings = recorder();
    const run = new HandRun(
      page,
      state,
      (from) => Promise.resolve(from === page ? editor : null),
      take,
      (title) => Promise.resolve(title === undefined ? page : settings.page),
    );
    return { run, sent, typed: settings.sent };
  }

  it("takes no picture of another window for a look at the drawing", async () => {
    const { run } = windowed({ label: "a1", seen: nothing });
    await run.perform([{ window: "Settings" }, { look: "settings.png" }]);
    expect(run.inMainWindow).toBe(false);
    expect(run.results[0]).toEqual({
      window: "Settings",
      width: 1600,
      height: 900,
    });
    expect(run.finish()[0]?.actions).toEqual([
      { window: "Settings" },
      { look: "settings.png", shows: false },
    ]);
    // Whatever that window holds: the hand watches the main window alone.
    const { page } = recorder();
    const popout = new HandRun(
      page,
      { label: "a1", seen: nothing },
      () => Promise.resolve(open),
      take,
      () => Promise.resolve(recorder().page),
    );
    await popout.perform([{ window: "Editor" }, { look: "popout.png" }]);
    expect(popout.finish()[0]?.actions[1]).toEqual({
      look: "popout.png",
      shows: false,
    });
    // The next run, back in the main window, has seen nothing to draw by.
    const next = windowed(run.state);
    await expect(next.run.perform([drag])).rejects.toThrow(
      'Not drawn: no look under the label "a1" has been seen yet.',
    );
    // Nor does such a picture follow what was drawn.
    const drawn = windowed({ label: "a1", seen: unlooked });
    await expect(
      drawn.run.perform([
        { window: "Settings" },
        { look: "settings.png" },
        { window: "main" },
        { key: "Mod+Enter" },
      ]),
    ).rejects.toThrow("Not saved: no look has been taken");
  });

  it("checks a label change in another window against the drawing", async () => {
    // A key there reaches no editor, whatever it would do in one.
    const drawn = windowed({ label: "a1", seen: unlooked });
    await expect(
      drawn.run.perform([
        { window: "Settings" },
        { key: "Mod+Enter" },
        { label: "a2" },
      ]),
    ).rejects.toThrow(
      'Not relabelled: the drawing under the label "a1" has had no look',
    );
    expect(drawn.sent).toEqual([]);
    expect(drawn.typed.length).toBeGreaterThan(0);
    expect(drawn.run.finish()[0]?.actions[1]).toEqual({
      key: "Mod+Enter",
      editorClosed: false,
    });
    // A polygon that is being placed in the main window is seen from there.
    const placing = windowed(
      { label: "a1", seen: looked, polygon: "d1" },
      { ...open, shape: "polygon", polygon: [0, 0, 9, 0, 9, 9] },
    );
    await expect(
      placing.run.perform([{ window: "Settings" }, { label: "a2" }]),
    ).rejects.toThrow(
      'Not relabelled: the polygon being placed under the label "a1" is not ink yet.',
    );
    // With nothing waiting in the drawing, the label changes there as here.
    const idle = windowed({ label: "a1", seen: looked });
    await idle.run.perform([{ window: "Settings" }, { label: "a2" }]);
    expect(idle.run.recorder.label).toBe("a2");
  });

  it("takes a key of Save that a question took for no save and no closing", async () => {
    // Closing asked about the drawing's changes, and Keep drawing has the
    // focus there: Mod+Enter pushes it, and the editor stays as it was.
    const kept = { ...open, surface: false };
    const asked = { ...kept, asking: true, answer: "Keep drawing" };
    let read = 0;
    const run = new HandRun(
      recorder().page,
      { label: "a1", seen: unlooked },
      () => Promise.resolve(read++ === 0 ? asked : kept),
      take,
    );
    await run.perform([{ key: "Mod+Enter" }]);
    // The drawing still waits for its look, under its own label.
    await expect(run.perform([{ label: "a2" }])).rejects.toThrow(
      'Not relabelled: the drawing under the label "a1" has had no look',
    );
    await expect(run.perform([{ key: "Mod+S" }])).rejects.toThrow(
      "Not saved: no look has been taken since the last stroke or shape.",
    );
    // A look at it counts, as the editor is still open, and then it saves.
    await run.perform([{ look: "look.png" }, { key: "Mod+S" }]);
    const [record] = run.finish();
    expect(record?.actions[0]).toEqual({
      key: "Mod+Enter",
      editorClosed: false,
    });
    expect(record?.counts).toEqual({ key: 2, refused: 2, look: 1 });
    expect(run.state.seen).toEqual(seen({ gestures: 1, looksAfter: 1 }));
  });

  it("takes no picture for a look that the editor changed under", async () => {
    const warned = vi.spyOn(console, "error").mockReturnValue();
    const look = { look: "look.png" };
    /** What a look is logged as, with the editor as it is read around it. */
    const pictured = async (...states: (EditorState | null)[]) => {
      let read = 0;
      const run = new HandRun(
        recorder().page,
        { label: "a1", seen: nothing },
        () => Promise.resolve(states[read++] ?? null),
        take,
      );
      await run.perform([look]);
      expect(read).toBe(2);
      return run.finish()[0]?.actions[0];
    };
    // The same editor before the picture and after it shows its drawing,
    // whatever became of the drawing meanwhile.
    const drawnOn = { ...open, count: 2, drawing: "two strokes" };
    expect(await pictured(open, drawnOn)).toEqual({ ...look, shows: true });
    expect(warned).not.toHaveBeenCalled();
    // A save that a key began closes the editor when it ends, or puts the
    // next drawing in it, or asks first; and an editor can open late.
    for (const [before, after, why] of [
      [open, null, "the editor closed as it was taken"],
      [open, { ...open, id: "d2" }, "the editor took another drawing"],
      [open, { ...open, asking: true }, "a dialog lies over the drawing"],
      [null, open, "the editor opened as it was taken"],
    ] as const) {
      expect(await pictured(before, after)).toEqual({ ...look, shows: false });
      expect(warned).toHaveBeenLastCalledWith(
        "Warning: %s is no look at the drawing, since %s.",
        "look.png",
        expect.stringContaining(why),
      );
    }
    expect(warned).toHaveBeenCalledTimes(4);
    warned.mockRestore();
  });

  it("waits for a save to end before it says what the key did", async () => {
    // Save and close writes the file first. The editor says meanwhile that
    // it is saving, and closes once the save has ended.
    const shut = { ...open, surface: false };
    const saving = { ...shut, saving: true };
    const states = [shut, saving, saving, null];
    let read = 0;
    const run = new HandRun(
      recorder().page,
      { label: "a1", seen: seen({ gestures: 1, looksAfter: 1 }) },
      () => Promise.resolve(states[read++] ?? null),
      take,
    );
    await run.perform([
      { key: "Mod+Enter" },
      { label: "b1" },
      { look: "note.png" },
    ]);
    expect(run.finish().flatMap(({ actions }) => actions)).toEqual([
      { key: "Mod+Enter", strokes: 0, shapes: 0, editorClosed: true },
      { label: "b1" },
      // The picture is of the note, which the hand knows by now.
      { look: "note.png", shows: false },
    ]);
    // So the next label has seen nothing to draw by in the editor it opens.
    const next = new HandRun(
      recorder().page,
      run.state,
      () => Promise.resolve(open),
      take,
    );
    await expect(next.perform([drag])).rejects.toThrow(
      'Not drawn: no look under the label "b1" has been seen yet.',
    );
  });

  it("gives up on a save that does not end, and sends it nothing more", async () => {
    const warned = vi.spyOn(console, "error").mockReturnValue();
    const shut = { ...open, surface: false };
    const saving = { ...shut, saving: true };
    let read = 0;
    const run = new HandRun(
      recorder().page,
      { label: "a1", seen: seen({ gestures: 1, looksAfter: 1 }) },
      () => Promise.resolve(read++ === 0 ? shut : saving),
      take,
    );
    run.patience = 50;
    const stillSaving =
      "The editor was still saving after 0.05 s, so what it holds is not known. Wait for the save, and end the next command with a look.";
    await expect(run.perform([{ key: "Mod+Enter" }])).rejects.toThrow(
      stillSaving,
    );
    expect(run.finish()[0]?.actions).toEqual([
      {
        failed: stillSaving,
        action: { key: "Mod+Enter" },
        strokes: 0,
        shapes: 0,
      },
    ]);
    expect(run.state.seen?.lost).toBe(true);
    // Whatever comes next waits for the save as well, and is not sent.
    const { page, sent } = recorder();
    const next = new HandRun(
      page,
      run.state,
      () => Promise.resolve(saving),
      take,
    );
    next.patience = 0;
    await expect(next.perform([{ key: "P" }])).rejects.toThrow("still saving");
    expect(sent).toEqual([]);
    // The label stays until a look has been seen.
    await expect(next.perform([{ label: "b1" }])).rejects.toThrow(
      "Not relabelled: what is on the drawing is not known",
    );
    warned.mockRestore();
  });

  it("does not take a press for known that an editor it had not read took", async () => {
    const warned = vi.spyOn(console, "error").mockReturnValue();
    const click = { click: [10, 10] };
    /** A run with the editor in each of `states` as it is read, then the last. */
    const reading = (...states: (EditorState | null)[]) => {
      let read = 0;
      return new HandRun(
        recorder().page,
        { label: "a1", seen: looked },
        () =>
          Promise.resolve(states[Math.min(read++, states.length - 1)] ?? null),
        take,
      );
    };
    const unknown =
      "The editor that took the pointer is not the one the hand had read, and it holds strokes or a shape: what of them the action drew is not known.";
    // No editor was open as the hand read, and one that opened while the
    // pointer came holds a stroke after the press; or the next drawing came
    // by itself, at the end of a save, and holds one.
    for (const before of [null, { ...open, id: "d0" }]) {
      const run = reading(before, open);
      await expect(run.perform([click])).rejects.toThrow(unknown);
      expect(run.finish()[0]?.actions).toEqual([
        {
          failed: unknown,
          action: click,
          strokes: 0,
          shapes: 0,
        },
      ]);
      expect(run.state.seen).toEqual({ ...looked, lost: true });
    }
    // A polygon in such an editor may well be ink, as a draft that was
    // opened again holds it, with the polygon tool as it was left. The hand
    // takes it for none that is being placed: once a look has been seen,
    // the drawing can be saved, and Enter on it makes no shape.
    const recovered: EditorState = {
      ...open,
      shape: "polygon",
      polygon: [10, 10, 30, 10],
      surfaceFocused: true,
    };
    const found = reading(null, recovered);
    await expect(found.perform([click])).rejects.toThrow(unknown);
    found.finish();
    expect(found.state.polygon).toBeUndefined();
    const after = new HandRun(
      recorder().page,
      found.state,
      () => Promise.resolve(recovered),
      take,
    );
    await after.perform([{ look: "look.png" }]);
    after.finish();
    const going = new HandRun(
      recorder().page,
      after.state,
      // A key is read at no point, and so at none on the drawing.
      (_page, at) =>
        Promise.resolve({ ...recovered, surface: at !== undefined }),
      take,
    );
    await going.perform([{ key: "Enter" }, { key: "Mod+S" }]);
    expect(going.finish()[0]?.actions).toEqual([
      { key: "Enter", editorClosed: false },
      { key: "Mod+S", editorClosed: false },
    ]);
    // An editor that holds nothing took nothing in, as one that the click
    // opened. Each press after that is read against it.
    const empty = { ...open, count: 0, drawing: "none" };
    // A path that is being placed there is something, though no stroke yet.
    await expect(
      reading(null, { ...empty, path: true }).perform([click]),
    ).rejects.toThrow(unknown);
    const opening = reading(null, empty);
    await opening.perform([click]);
    expect(opening.finish()[0]?.actions).toEqual([click]);
    const twice = reading(null, empty, open);
    await twice.perform([{ ...click, count: 2 }]);
    expect(twice.finish()[0]?.actions).toEqual([
      { ...click, count: 2, strokes: 1, shapes: 0 },
    ]);
    // Next brings another drawing by the press itself, which may hold a
    // draft that was kept.
    const next = reading(
      { ...open, surface: false, button: "next" },
      {
        ...open,
        id: "d2",
      },
    );
    await next.perform([click]);
    expect(next.finish()[0]?.actions).toEqual([
      { ...click, strokes: 0, shapes: 0, editorClosed: true },
    ]);
    warned.mockRestore();
  });

  it("asks the rule again before each later press of a click", async () => {
    const at = [10, 10];
    const empty = { ...open, count: 0, drawing: "none" };
    /** The drawing with `count` dots in it. */
    const dots = (count: number) => ({
      ...open,
      count,
      drawing: `${String(count)} dots`,
    });
    /**
     * A click of `count` presses under a1, with the editor in each of
     * `states` as it is read: before the click, then after each press.
     */
    const clicking = async (
      seen: Seen,
      count: number,
      ...states: (EditorState | null)[]
    ) => {
      let read = 0;
      const { page, sent } = recorder();
      const run = new HandRun(
        page,
        { label: "a1", seen },
        () =>
          Promise.resolve(states[Math.min(read++, states.length - 1)] ?? null),
        take,
      );
      const outcome = await run
        .perform([{ click: at, count }, { key: "P" }])
        .then(
          () => null,
          (error: unknown) => error,
        );
      const presses = sent.filter(
        ({ params }) => Reflect.get(params ?? {}, "type") === "mousePressed",
      ).length;
      const [record] = run.finish();
      return { outcome, presses, record, state: run.state };
    };
    const noLook = 'Not drawn: no look under the label "a1" has been seen yet.';

    // A second press on a symbol in a note opens its editor, and the third
    // would draw a dot in it, under a label that has seen nothing.
    const opening = await clicking(nothing, 3, null, null, empty);
    expect(opening.outcome).toBeInstanceOf(Refused);
    expect(opening.outcome).toHaveProperty(
      "message",
      `${noLook} Action 1 of 2 stopped after 2 of its 3 presses, and the 1 after it was not carried out. End a command with a look, open its picture, and send the rest in the next command.`,
    );
    expect(opening.presses).toBe(2);
    expect(opening.record?.counts).toEqual({ click: 1, refused: 1 });
    expect(opening.record?.actions).toEqual([
      // The log keeps the presses that were sent.
      { click: at, count: 2 },
      {
        refused: `${noLook} The click stopped after 2 of its 3 presses.`,
        action: { click: at, count: 3 },
      },
    ]);
    expect(opening.state.seen).toEqual(nothing);

    // Under a label that has looked, the presses to come may draw three
    // dots before the next look, and no more.
    const five = await clicking(
      looked,
      5,
      null,
      null,
      empty,
      dots(1),
      dots(2),
      dots(3),
    );
    expect(five.outcome).toBeNull();
    expect(five.presses).toBe(5);
    expect(five.record?.actions[0]).toEqual({
      click: at,
      count: 5,
      strokes: 3,
      shapes: 0,
    });
    const full =
      "Not drawn: 3 strokes or shapes have been drawn since the last look that was seen.";
    const six = await clicking(
      looked,
      6,
      null,
      null,
      empty,
      dots(1),
      dots(2),
      dots(3),
    );
    expect(six.outcome).toHaveProperty(
      "message",
      expect.stringContaining(
        `${full} Action 1 of 2 stopped after 5 of its 6 presses,`,
      ),
    );
    expect(six.presses).toBe(5);
    expect(six.record?.actions[0]).toEqual({
      click: at,
      count: 5,
      strokes: 3,
      shapes: 0,
    });

    // A press that closes a question over the drawing leaves the next one
    // on the drawing.
    const asking = { ...open, surface: false, asking: true, answer: "Cancel" };
    const answered = await clicking(nothing, 2, asking, open);
    expect(answered.outcome).toHaveProperty(
      "message",
      expect.stringContaining(
        `${noLook} Action 1 of 2 stopped after 1 of its 2 presses,`,
      ),
    );
    expect(answered.presses).toBe(1);
    expect(answered.record?.actions[0]).toEqual({ click: at, count: 1 });
    // Two dots drawn since the last look leave room for one more on the
    // drawing: the press after the one that draws it is not sent.
    const two = seen({ gestures: 2, sinceLook: 2 });
    const room = await clicking(two, 2, asking, open, dots(2));
    expect(room.outcome).toBeNull();
    expect(room.record?.actions[0]).toMatchObject({ count: 2, strokes: 1 });
    const none = await clicking(two, 3, asking, open, dots(2));
    expect(none.outcome).toHaveProperty(
      "message",
      expect.stringContaining(
        `${full} Action 1 of 2 stopped after 2 of its 3 presses,`,
      ),
    );
    expect(none.record?.actions[0]).toEqual({
      click: at,
      count: 2,
      strokes: 1,
      shapes: 0,
    });
    // What the presses before it made counts whatever made it: a path that
    // the first made ink is the third shape since the look.
    const path = { ...open, surface: false, path: true, button: "finish" };
    const inked = await clicking(two, 2, path, dots(2));
    expect(inked.outcome).toHaveProperty(
      "message",
      expect.stringContaining(
        `${full} Action 1 of 2 stopped after 1 of its 2 presses,`,
      ),
    );
    expect(inked.record?.actions[0]).toEqual({
      click: at,
      count: 1,
      strokes: 0,
      shapes: 1,
    });

    // A press that drew, after which the next would save: no look can have
    // followed the dot.
    const save = { ...dots(2), surface: false, button: "save" };
    const saving = await clicking(looked, 2, open, save);
    expect(saving.outcome).toHaveProperty(
      "message",
      expect.stringContaining(
        "Not saved: no look has been taken since the last stroke or shape. Action 1 of 2 stopped after 1 of its 2 presses,",
      ),
    );
    expect(saving.record?.actions[0]).toEqual({
      click: at,
      count: 1,
      strokes: 1,
      shapes: 0,
      onDrawing: true,
    });
    // The Undo button counts the presses that were sent as well.
    const undo = { ...open, surface: false, button: "undo" };
    const undone = await clicking(nothing, 3, undo, undo, open);
    expect(undone.presses).toBe(2);
    expect(undone.record?.counts).toEqual({
      click: 1,
      refused: 1,
      undoButton: 2,
    });
  });

  it("keeps what a click drew before it failed, and takes nothing for seen", async () => {
    const warned = vi.spyOn(console, "error").mockReturnValue();
    let read = 0;
    const { page } = recorder();
    const run = new HandRun(page, { label: "a1", seen: looked }, () => {
      // The first press draws a dot, and the page is gone after the second.
      if (read === 2) return Promise.reject(new Error("the page went away"));
      return Promise.resolve({ ...open, drawing: String(read++) });
    });
    await expect(run.perform([{ click: [10, 10], count: 2 }])).rejects.toThrow(
      "the page went away",
    );
    const [record] = run.finish();
    expect(record?.counts).toEqual({ failed: 1 });
    expect(record?.actions).toEqual([
      {
        failed: "the page went away",
        action: { click: [10, 10], count: 2 },
        strokes: 1,
        shapes: 0,
      },
    ]);
    expect(run.state.seen).toEqual({
      ...seen({ gestures: 1, sinceLook: 1, mostBetweenLooks: 1 }),
      lost: true,
    });
    expect(warned).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("failed part of the way"),
    );
    warned.mockRestore();
  });

  it("takes no look for seen that came before an action that failed", async () => {
    const warned = vi.spyOn(console, "error").mockReturnValue();
    let read = 0;
    const { page } = recorder();
    const reader: ConstructorParameters<typeof HandRun>[2] = (_page, at) => {
      // A look or a key reads the editor at no point.
      if (at === undefined) return Promise.resolve(open);
      // The press reaches the drawing, and the page is gone when it is read.
      if (read++ === 1) return Promise.reject(new Error("the page went away"));
      return Promise.resolve({ ...open, surface: read === 1 });
    };
    const run = new HandRun(page, { label: "a1", seen: looked }, reader, take);
    await expect(
      run.perform([{ look: "before.png" }, { click: [10, 10] }]),
    ).rejects.toThrow("the page went away");
    run.finish();
    // The look showed nothing of what the press may have drawn.
    expect(run.state.seen).toEqual({ ...looked, lost: true });
    const next = new HandRun(page, run.state, reader, take);
    await expect(next.perform([{ key: "Mod+Enter" }])).rejects.toThrow(
      "Not saved: what is on the drawing is not known, as an action failed part of the way or the hand's kept state could not be read, and no look has been seen since.",
    );
    // A look that is seen lets the hand go on.
    await next.perform([{ look: "after.png" }]);
    next.finish();
    expect(next.state.seen).toEqual(seen({ looksBefore: 2 }));
    warned.mockRestore();
  });

  it("looks first when the state it kept holds no sight it can read", async () => {
    // As an earlier hand kept it, or a file that something else wrote.
    const states = [
      {
        label: "a1",
        sight: { looked: true, sinceLook: 1, lookedAfter: false },
      },
      {
        label: "a1",
        seen: { sights: [["a1", { gestures: -1 }]], lost: false },
      },
      {},
    ];
    for (const kept of states) {
      const state = parseState(kept);
      expect(state?.seen).toBeUndefined();
      const run = new HandRun(
        recorder().page,
        state,
        () => Promise.resolve({ ...open, surface: false }),
        take,
      );
      await expect(run.perform([{ key: "Mod+Enter" }])).rejects.toThrow(
        "Not saved: what is on the drawing is not known",
      );
      await run.perform([{ look: "look.png" }]);
      run.finish();
      expect(run.state.seen?.lost).toBe(false);
    }
    // With no state at all, nothing has been drawn that a look could miss.
    const fresh = new HandRun(recorder().page, null, () =>
      Promise.resolve({ ...open, surface: false }),
    );
    await expect(
      fresh.perform([{ key: "Mod+Enter" }]),
    ).resolves.toBeUndefined();
  });
});
