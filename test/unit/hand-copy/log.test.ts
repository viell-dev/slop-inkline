import { describe, expect, it } from "vitest";
import type { Action } from "../../hand-copy/support/actions.ts";
import {
  finishedShape,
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
    closeButton: false,
    surfaceFocused: true,
    ...fields,
  };
}

const click: Action = { click: [10, 10] };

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

  it("counts a drag that drew, with the pen or the eraser, and not one that drew nothing", () => {
    const drag: Action = {
      stroke: [
        [10, 10],
        [40, 10],
      ],
    };
    const before = state({ count: 1, drawing: "one stroke" });
    const after = state({ count: 2, drawing: "two strokes" });
    expect(observeGesture(drag, before, after, undefined).strokes).toBe(1);
    // With Move on, the drag pans and the drawing stays as it was.
    expect(observeGesture(drag, before, before, undefined).strokes).toBe(0);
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

  it("finds a click that closed the editor or put another symbol in it", () => {
    const before = state({ surface: false });
    expect(observeGesture(click, before, null, undefined).editorClosed).toBe(
      true,
    );
    expect(
      observeGesture(click, before, state({ id: "d2" }), undefined)
        .editorClosed,
    ).toBe(true);
    expect(
      observeGesture(
        click,
        state({ surface: false, closeButton: true }),
        state(),
        undefined,
      ).editorClosed,
    ).toBe(true);
    expect(
      observeGesture({ key: "a" }, before, null, undefined).editorClosed,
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
      button: "pen",
    });
    expect(
      finishedShape(click, before, state({ polygon: square }), "d1").finished,
    ).toBe(true);
    const enter = state({ shape: "polygon", polygon: square, surface: false });
    expect(
      finishedShape({ key: "Mod+Enter" }, enter, enter, "d1").finished,
    ).toBe(true);
    expect(
      finishedShape(
        { key: "Enter" },
        { ...enter, surfaceFocused: false },
        enter,
        "d1",
      ).finished,
    ).toBe(false);
  });

  it("does not finish a polygon undone or dropped", () => {
    const before = state({ shape: "polygon", polygon: square, surface: false });
    const after = state({ polygon: square });
    for (const key of ["Mod+Z", "Escape", "Delete"])
      expect(finishedShape({ key }, before, after, "d1")).toMatchObject({
        finished: false,
      });
    expect(finishedShape({ key: "Escape" }, before, after, "d1").polygon).toBe(
      undefined,
    );
  });

  it("finishes an ellipse drawn on the drawing", () => {
    const before = state({ shape: "ellipse", count: 2 });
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
  });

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
