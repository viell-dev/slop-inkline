import { describe, expect, it } from "vitest";
import type { Action } from "../../hand-copy/support/actions.ts";
import {
  chordOf,
  commandOf,
  finishedShape,
  hiddenDrawing,
  missedDrawing,
  observeGesture,
  Recorder,
  type EditorState,
} from "../../hand-copy/support/log.ts";

/** The editor's state, with nothing chosen and the pointer on the drawing. */
function state(fields: Partial<EditorState> = {}): EditorState {
  return {
    id: "d1",
    count: 0,
    drawing: "empty",
    polygon: null,
    path: false,
    surface: true,
    surfaceFocused: true,
    ...fields,
  };
}

const click: Action = { click: [10, 10] };

describe("chordOf", () => {
  it("writes a key one way, whatever its modifiers' order and names", () => {
    for (const key of ["Mod+Shift+Z", "shift+Ctrl+z", "Control+Shift+Z"])
      expect(chordOf(key)).toBe("Mod+Shift+Z");
    expect(chordOf("Shift+Mod+Enter")).toBe("Mod+Shift+Enter");
    expect(chordOf("mod+enter")).toBe("Mod+Enter");
    expect(chordOf("Escape")).toBe("Escape");
    expect(chordOf("p")).toBe("P");
    expect(chordOf("Alt+Meta+Tab")).toBe("Alt+Meta+Tab");
  });
});

describe("commandOf", () => {
  const off = state({ surface: false });
  const key = (name: string, fields: Partial<EditorState> = {}) =>
    commandOf({ key: name }, { ...off, ...fields });

  it("knows the keys that save, undo, clear, take back, and drop", () => {
    expect(key("Mod+Enter")).toBe("save");
    expect(key("Shift+Ctrl+Enter")).toBe("next");
    expect(key("Mod+S")).toBe("save-only");
    expect(key("Ctrl+z")).toBe("undo");
    expect(key("Mod+Shift+Z")).toBe("redo");
    expect(key("Mod+Y")).toBe("redo");
    for (const name of ["Mod+Delete", "Mod+Backspace"])
      expect(key(name)).toBe("clear");
    for (const name of ["Delete", "Backspace"])
      expect(key(name)).toBe("take-back");
    expect(key("Escape")).toBe("drop");
    expect(key("P")).toBeUndefined();
  });

  it("takes the button under a press, and the one with the focus for Enter or Space", () => {
    expect(commandOf(click, { ...off, button: "undo" })).toBe("undo");
    for (const name of ["Enter", "Space", "Shift+Enter"])
      expect(key(name, { button: "save" })).toBe("save");
    // Any other key leaves the button with the focus alone.
    expect(key("P", { button: "save" })).toBeUndefined();
    expect(key("Tab", { button: "save" })).toBeUndefined();
    // A key that is a command of its own is that one, wherever the focus is.
    expect(key("Mod+Enter", { button: "undo" })).toBe("save");
  });

  it("takes Enter on the drawing for the end of a shape", () => {
    expect(key("Enter")).toBe("end");
    expect(key("Enter", { surfaceFocused: false })).toBeUndefined();
    expect(key("Shift+Enter")).toBeUndefined();
    expect(key("Space")).toBeUndefined();
  });

  it("gives a question of the editor's every key and press", () => {
    const asking = { asking: true, surfaceFocused: false };
    for (const answer of ["Save", "Replace"]) {
      expect(commandOf(click, { ...off, ...asking, answer })).toBe("save");
      expect(key("Enter", { ...asking, answer })).toBe("save");
      expect(key("Mod+Space", { ...asking, answer })).toBe("save");
      // Its Save is pushed by Enter and Space alone.
      expect(key("Mod+S", { ...asking, answer })).toBeUndefined();
    }
    expect(key("Enter", { ...asking, answer: "Discard" })).toBeUndefined();
    expect(key("Escape", asking)).toBeUndefined();
    expect(key("Mod+Enter", asking)).toBeUndefined();
    expect(key("Mod+Z", { answer: "Keep drawing" })).toBeUndefined();
    expect(commandOf(click, { ...off, ...asking, button: "save" })).toBe(
      undefined,
    );
  });

  it("finds no command in what is neither a press nor a key", () => {
    expect(
      commandOf({ type: "s" }, { ...off, button: "save" }),
    ).toBeUndefined();
    expect(commandOf({ look: "a.png" }, off)).toBeUndefined();
  });
});

describe("hiddenDrawing", () => {
  // The window shows the drawing from (300, 400), 900 wide and 300 tall.
  const editor = state({ area: [300, 400, 900, 300] });
  const beside = "its clip holds none of the drawing";

  it("finds the drawing in a picture of the whole window", () => {
    expect(hiddenDrawing(undefined, editor)).toBeNull();
    expect(hiddenDrawing(undefined, { ...editor, asking: false })).toBeNull();
  });

  it("finds it in a part of the window that holds some of it", () => {
    expect(hiddenDrawing([300, 400, 900, 300], editor)).toBeNull();
    expect(hiddenDrawing([0, 0, 301, 401], editor)).toBeNull();
    expect(hiddenDrawing([1199, 699, 400, 200], editor)).toBeNull();
    expect(hiddenDrawing([500, 500, 10, 10], editor)).toBeNull();
  });

  it("finds none of it in a part beside it, as its toolbar or the note", () => {
    // Up to its edges on each side, and not over them.
    expect(hiddenDrawing([0, 400, 300, 300], editor)).toBe(beside);
    expect(hiddenDrawing([1200, 400, 400, 300], editor)).toBe(beside);
    expect(hiddenDrawing([300, 0, 900, 400], editor)).toBe(beside);
    expect(hiddenDrawing([300, 700, 900, 200], editor)).toBe(beside);
    // A clip that is cut short has no size.
    expect(hiddenDrawing([500, 500], editor)).toBe(beside);
  });

  it("finds none of a drawing that lies outside the window", () => {
    const outside = "the drawing lies outside the window";
    expect(hiddenDrawing(undefined, state())).toBe(outside);
    expect(hiddenDrawing([300, 400, 900, 300], state())).toBe(outside);
  });

  it("finds none of it under a question of the editor's, or its Help", () => {
    const asking = { ...editor, asking: true };
    const under = "a dialog lies over the drawing";
    expect(hiddenDrawing(undefined, asking)).toBe(under);
    expect(hiddenDrawing([300, 400, 900, 300], asking)).toBe(under);
  });
});

describe("missedDrawing", () => {
  const editor = state({ area: [300, 400, 900, 300] });
  const clip = [300, 400, 900, 300];

  it("finds the drawing in a picture that one editor was open around", () => {
    expect(missedDrawing(undefined, editor, editor)).toBeNull();
    expect(missedDrawing(clip, editor, editor)).toBeNull();
    // Whatever became of the drawing meanwhile.
    const drawnOn = { ...editor, count: 1, drawing: "one dot" };
    expect(missedDrawing(clip, editor, drawnOn)).toBeNull();
  });

  it("finds none where either reading shows none", () => {
    const beside = [0, 400, 300, 300];
    const asking = { ...editor, asking: true };
    const moved = { ...editor, area: undefined };
    expect(missedDrawing(beside, editor, editor)).toBe(
      "its clip holds none of the drawing",
    );
    for (const [before, after] of [
      [asking, editor],
      [editor, asking],
    ] as const)
      expect(missedDrawing(clip, before, after)).toBe(
        "a dialog lies over the drawing",
      );
    expect(missedDrawing(clip, editor, moved)).toBe(
      "the drawing lies outside the window",
    );
  });

  it("finds none where the editor came, went, or changed meanwhile", () => {
    expect(missedDrawing(clip, editor, null)).toBe(
      "the editor closed as it was taken",
    );
    expect(missedDrawing(clip, null, editor)).toBe(
      "the editor opened as it was taken",
    );
    expect(missedDrawing(clip, editor, { ...editor, id: "other" })).toBe(
      "the editor took another drawing as it was taken",
    );
    expect(missedDrawing(clip, null, null)).toBe("no editor is open");
  });
});

describe("observeGesture", () => {
  it("counts a click that drew a dot, with Shift or without", () => {
    const before = state();
    const after = state({ count: 1, drawing: "one dot" });
    for (const action of [click, { ...click, shift: true }])
      expect(observeGesture(action, before, after, undefined)).toEqual({
        strokes: 1,
        shapes: 0,
        editorClosed: false,
        polygon: undefined,
      });
  });

  it("counts each press of a double click that drew", () => {
    // The hand looks at the editor after each press, from the state the
    // press before it left.
    const double: Action = { click: [10, 10], count: 2 };
    const states = [
      state(),
      state({ count: 1, drawing: "one dot" }),
      state({ count: 2, drawing: "two dots" }),
    ];
    const presses = [0, 1].map(
      (press) =>
        observeGesture(
          double,
          states[press] ?? state(),
          states[press + 1] ?? null,
          undefined,
        ).strokes,
    );
    expect(presses).toEqual([1, 1]);
  });

  it("counts an eraser's tap, and not a press that changed nothing", () => {
    // The editor adds a stroke of the eraser's wherever its tap lands.
    const before = state({ count: 2, drawing: "two strokes" });
    const tapped = state({ count: 3, drawing: "two strokes and the eraser's" });
    expect(observeGesture(click, before, tapped, undefined).strokes).toBe(1);
    expect(observeGesture(click, before, before, undefined).strokes).toBe(0);
  });

  it("counts a drag that drew or erased, and not one that added no ink", () => {
    const drag: Action = {
      stroke: [
        [10, 10],
        [40, 10],
      ],
    };
    const before = state({ count: 1, drawing: "one stroke" });
    const after = state({ count: 2, drawing: "two strokes" });
    expect(observeGesture(drag, before, after, undefined).strokes).toBe(1);
    // With Trace chosen, the drag leaves the drawing as it was.
    expect(observeGesture(drag, before, before, undefined).strokes).toBe(0);
    // With Move chosen, it changes where the same strokes are.
    expect(
      observeGesture(
        drag,
        { ...before, moving: true },
        { ...before, moving: true, drawing: "one stroke, moved" },
        undefined,
      ).strokes,
    ).toBe(0);
    // Begun off the drawing.
    expect(
      observeGesture(drag, state({ surface: false }), after, undefined).strokes,
    ).toBe(0);
    // With a shape tool, a drag places the shape.
    expect(
      observeGesture(
        drag,
        state({ shape: "ellipse" }),
        state({ shape: "ellipse", count: 1, drawing: "an ellipse" }),
        undefined,
      ),
    ).toMatchObject({ strokes: 0, shapes: 1 });
  });

  it("counts no dot for a click that cannot draw", () => {
    const after = state({ count: 1, drawing: "changed" });
    // Off the drawing, as on a button.
    expect(
      observeGesture(click, state({ surface: false }), after, undefined)
        .strokes,
    ).toBe(0);
    // With a shape tool, which places a point instead.
    expect(
      observeGesture(click, state({ shape: "polygon" }), after, undefined)
        .strokes,
    ).toBe(0);
    // When the editor closed.
    expect(observeGesture(click, state(), null, undefined).strokes).toBe(0);
  });

  it("finds a click or a key that closed the editor or put another symbol in it", () => {
    const before = state({ surface: false });
    for (const input of [click, { key: "Escape" }]) {
      expect(observeGesture(input, before, null, undefined).editorClosed).toBe(
        true,
      );
      expect(
        observeGesture(input, before, state({ id: "d2" }), undefined)
          .editorClosed,
      ).toBe(true);
      // As when the close button or Esc asks about the drawing's changes, or
      // Esc drops a shape that is being placed.
      expect(
        observeGesture(input, before, state(), undefined).editorClosed,
      ).toBe(false);
    }
    expect(
      observeGesture({ type: "a" }, before, null, undefined).editorClosed,
    ).toBe(false);
  });
});

describe("finishedShape", () => {
  const square = [10, 10, 50, 10, 50, 50];
  const polygon = state({ shape: "polygon" });

  it("keeps a polygon open while its points are placed", () => {
    const placed = finishedShape(
      click,
      polygon,
      state({ shape: "polygon", polygon: [10, 10] }),
      undefined,
    );
    expect(placed).toEqual({ finished: false, polygon: "d1" });
  });

  it("finishes a polygon closed on its first point", () => {
    const before = state({ shape: "polygon", polygon: square });
    const after = state({ shape: "polygon", polygon: [...square, 10, 10] });
    expect(finishedShape(click, before, after, "d1")).toEqual({
      finished: true,
      polygon: undefined,
    });
  });

  it("finishes a polygon released again on its last point", () => {
    const before = state({ shape: "polygon", polygon: square });
    expect(finishedShape(click, before, before, "d1").finished).toBe(true);
  });

  it("finishes an open polygon when another tool is chosen or Enter pressed", () => {
    const before = state({
      shape: "polygon",
      polygon: square,
      surface: false,
      button: "draw",
    });
    expect(
      finishedShape(click, before, state({ polygon: square }), "d1").finished,
    ).toBe(true);
    const enter = state({ shape: "polygon", polygon: square, surface: false });
    expect(finishedShape({ key: "Enter" }, enter, enter, "d1").finished).toBe(
      true,
    );
    // Enter ends a shape only while the drawing has the focus.
    expect(
      finishedShape(
        { key: "Enter" },
        { ...enter, surfaceFocused: false },
        enter,
        "d1",
      ).finished,
    ).toBe(false);
  });

  it("finishes an open polygon that a save makes ink, by any way of saving", () => {
    const open = state({ shape: "polygon", polygon: square, surface: false });
    const unfocused = { ...open, surfaceFocused: false };
    const finished = (action: Action, before: EditorState) =>
      finishedShape(action, before, null, "d1");
    const inked = { finished: true, polygon: undefined, dropped: undefined };
    for (const key of ["Mod+Enter", "Shift+Mod+Enter", "Mod+S"])
      expect(finished({ key }, unfocused)).toEqual(inked);
    for (const button of ["save", "next"]) {
      expect(finished(click, { ...open, button })).toEqual(inked);
      // Enter or Space on the button, which Tab gave the focus.
      expect(finished({ key: "Space" }, { ...unfocused, button })).toEqual(
        inked,
      );
    }
    expect(finished(click, { ...unfocused, answer: "Save" })).toEqual(inked);
    // Mod+S leaves the editor open, with no draft of what it saved, and so
    // does the full editor's Save.
    for (const key of ["Mod+S", "Mod+Enter"])
      expect(
        finishedShape({ key }, open, state({ shape: "polygon" }), "d1"),
      ).toEqual(inked);
  });

  it("finishes no polygon that went with an editor closed unsaved", () => {
    const open = state({ shape: "polygon", polygon: square, surface: false });
    const gone = { finished: false, polygon: undefined, dropped: undefined };
    const discard = { ...open, asking: true, answer: "Discard" };
    expect(finishedShape(click, discard, null, "d1")).toEqual(gone);
    expect(finishedShape({ key: "Enter" }, discard, null, "d1")).toEqual(gone);
  });

  it("does not finish a polygon undone or dropped", () => {
    const before = state({ shape: "polygon", polygon: square, surface: false });
    const after = state({ polygon: square });
    for (const key of [
      "Mod+Z",
      "Escape",
      "Delete",
      "Backspace",
      "Mod+Delete",
      "Mod+Backspace",
    ])
      expect(finishedShape({ key }, before, after, "d1")).toMatchObject({
        finished: false,
      });
  });

  it("knows a polygon gone whose only corner Undo or Delete took back", () => {
    // The stroke before it is a polygon of ink, which is last in the draft.
    const before = state({
      shape: "polygon",
      count: 2,
      drawing: "a polygon and a corner",
      polygon: [10, 10],
      surface: false,
    });
    const after = state({
      shape: "polygon",
      count: 1,
      drawing: "a polygon",
      polygon: square,
      surface: false,
    });
    const gone = { finished: false, polygon: undefined, dropped: undefined };
    for (const key of ["Mod+Z", "Delete", "Backspace"])
      expect(finishedShape({ key }, before, after, "d1")).toEqual(gone);
    expect(
      finishedShape(click, { ...before, button: "undo" }, after, "d1"),
    ).toEqual(gone);
    // With a corner left, the draft holds as many strokes, and it stays open.
    for (const key of ["Mod+Z", "Delete", "Backspace"])
      expect(
        finishedShape(
          { key },
          { ...before, polygon: [10, 10, 50, 10] },
          before,
          "d1",
        ),
      ).toEqual({ finished: false, polygon: "d1", dropped: undefined });
  });

  describe("an open polygon that is dropped", () => {
    const open = state({
      shape: "polygon",
      count: 2,
      drawing: "a stroke and a polygon",
      polygon: square,
      surface: false,
    });
    const without = state({
      shape: "polygon",
      count: 1,
      drawing: "a stroke",
      surface: false,
    });

    it("is open no more once Esc or Clear took it from the draft", () => {
      const dropped = { finished: false, polygon: undefined, dropped: "d1" };
      for (const key of ["Escape", "Mod+Delete", "Mod+Backspace"])
        expect(finishedShape({ key }, open, without, "d1")).toEqual(dropped);
      const cleared = state({ shape: "polygon", surface: false });
      expect(
        finishedShape(click, { ...open, button: "clear" }, cleared, "d1"),
      ).toEqual(dropped);
      // Clear with the focus, which Enter pushes.
      expect(
        finishedShape(
          { key: "Enter" },
          { ...open, button: "clear", surfaceFocused: false },
          cleared,
          "d1",
        ),
      ).toEqual(dropped);
    });

    it("stays open when a question of the editor's took the Esc", () => {
      // Closing asks about the drawing's changes, and Esc answers it.
      expect(finishedShape({ key: "Escape" }, open, open, "d1")).toEqual({
        finished: false,
        polygon: "d1",
        dropped: undefined,
      });
    });

    it("is open again once Undo brought it back", () => {
      const back = (action: Action, before: EditorState) =>
        finishedShape(action, before, open, undefined, "d1");
      const again = { finished: false, polygon: "d1", dropped: undefined };
      expect(back({ key: "Mod+Z" }, without)).toEqual(again);
      expect(back(click, { ...without, button: "undo" })).toEqual(again);
      // Undo with the focus, which Enter or Space pushes.
      const focused = { ...without, button: "undo", surfaceFocused: false };
      expect(back({ key: "Enter" }, focused)).toEqual(again);
      expect(back({ key: "Space" }, focused)).toEqual(again);
    });

    it("is kept in mind while nothing changes, and forgotten once something does", () => {
      const kept = (after: EditorState | null, action: Action = click) =>
        finishedShape(action, without, after, undefined, "d1").dropped;
      // A key that did nothing, or a click beside the drawing.
      expect(kept(without, { key: "Enter" })).toBe("d1");
      expect(kept(without)).toBe("d1");
      // A save that leaves the editor open, after which the draft is gone.
      const saved = { ...without, count: 0, drawing: "none" };
      expect(kept(saved, { key: "Mod+S" })).toBe("d1");
      expect(kept(saved, { key: "Mod+Enter" })).toBe("d1");
      expect(kept(saved, { key: "P" })).toBe(undefined);
      // Something else drawn, another tool, another drawing, no editor.
      expect(kept({ ...without, count: 2, drawing: "two strokes" })).toBe(
        undefined,
      );
      expect(kept({ ...without, shape: undefined })).toBe(undefined);
      expect(kept({ ...without, id: "d2" })).toBe(undefined);
      expect(kept(null)).toBe(undefined);
    });

    it("is not taken for a polygon of ink that Undo left last", () => {
      // Undo took a stroke away, and the one before it is a polygon.
      const inked = state({ count: 1, drawing: "a polygon", polygon: square });
      expect(
        finishedShape(
          { key: "Mod+Z" },
          { ...open, count: 2, polygon: null },
          inked,
          undefined,
          "d1",
        ).polygon,
      ).toBe(undefined);
      // Nothing was dropped: Clear took a drawing whose polygon was ink.
      expect(
        finishedShape(
          { key: "Mod+Z" },
          state({ shape: "polygon", surface: false }),
          open,
          undefined,
        ).polygon,
      ).toBe(undefined);
    });
  });

  it.each(["ellipse", "rectangle"])(
    "finishes an %s drawn on the drawing",
    (shape) => {
      const before = state({ shape, count: 2 });
      const stroke: Action = {
        stroke: [
          [1, 1],
          [9, 9],
        ],
      };
      expect(
        finishedShape(stroke, before, state({ count: 3 }), undefined),
      ).toEqual({ finished: true, polygon: undefined });
      expect(
        finishedShape(stroke, before, state({ count: 2 }), undefined).finished,
      ).toBe(false);
    },
  );

  it("finishes a path that Finish ended, but not one undone", () => {
    const before = state({ shape: "path", path: true, button: "finish" });
    expect(finishedShape(click, before, state(), undefined).finished).toBe(
      true,
    );
    expect(
      finishedShape(click, { ...before, button: "undo" }, state(), undefined)
        .finished,
    ).toBe(false);
    expect(
      finishedShape(click, before, state({ path: true }), undefined).finished,
    ).toBe(false);
  });

  it("finishes a path that a save makes ink, and none closed unsaved", () => {
    const placed = state({ shape: "path", path: true, surface: false });
    const finished = (action: Action, before: EditorState) =>
      finishedShape(action, before, null, undefined).finished;
    expect(finished({ key: "Mod+Enter" }, placed)).toBe(true);
    expect(finished(click, { ...placed, button: "next" })).toBe(true);
    const discard = { ...placed, asking: true, answer: "Discard" };
    expect(finished(click, discard)).toBe(false);
    // Clear drops it, and Delete takes back its only point.
    for (const key of ["Mod+Backspace", "Delete"])
      expect(finishedShape({ key }, placed, state(), undefined).finished).toBe(
        false,
      );
  });
});

describe("Recorder", () => {
  it("writes a record for each label's segment, with counts by first key", () => {
    let now = Date.parse("2026-12-05T10:00:00.000Z");
    const recorder = new Recorder("run-1", "a1", "first", () => now);
    recorder.add({ look: "/out/a.png" });
    recorder.add({ click: [1, 2] });
    recorder.undoButton(2);
    now += 1500;
    recorder.record();
    recorder.label = null;
    recorder.note = "";
    recorder.add({ key: "Escape" });
    now += 500;
    recorder.record();
    expect(recorder.records).toEqual([
      {
        run: "run-1",
        label: "a1",
        note: "first",
        at: "2026-12-05T10:00:00.000Z",
        ms: 1500,
        counts: { look: 1, click: 1, undoButton: 2 },
        actions: [{ look: "/out/a.png" }, { click: [1, 2] }],
      },
      {
        run: "run-1",
        label: null,
        note: "",
        at: "2026-12-05T10:00:01.500Z",
        ms: 500,
        counts: { key: 1 },
        actions: [{ key: "Escape" }],
      },
    ]);
  });
});
