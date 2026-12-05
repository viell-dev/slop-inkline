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
  it("counts a Shift-click on the drawing as a stroke", () => {
    const before = state();
    const after = state({ count: 1 });
    expect(
      observeGesture({ click: [1, 1], shift: true }, before, after, undefined),
    ).toEqual({
      strokes: 1,
      shapes: 0,
      editorClosed: false,
      polygon: undefined,
    });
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
    const recorder = new Recorder("a1", "first", () => now);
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
        label: "a1",
        note: "first",
        at: "2026-12-05T10:00:00.000Z",
        ms: 1500,
        counts: { look: 1, click: 1, undoButton: 2 },
        actions: [{ look: "/out/a.png" }, { click: [1, 2] }],
      },
      {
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
