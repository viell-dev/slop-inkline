import { describe, expect, it } from "vitest";
import {
  brushOf,
  drawingOf,
  editorTools,
  isShapeTool,
  startingShapes,
  withToggles,
} from "../../../src/editor/tools.ts";

describe("editorTools", () => {
  it("lists the tool column from the top", () => {
    expect(editorTools).toEqual([
      "move",
      "draw",
      "erase",
      "ellipse",
      "polygon",
      "path",
      "trace",
    ]);
    expect(editorTools.filter(isShapeTool)).toEqual([
      "ellipse",
      "polygon",
      "path",
    ]);
  });
});

describe("drawingOf", () => {
  it("draws freehand with Draw and Erase, and nothing with Move and Trace", () => {
    expect(drawingOf("draw", startingShapes)).toEqual({
      tool: "pen",
      shape: "free",
      fill: false,
    });
    expect(drawingOf("erase", startingShapes)).toEqual({
      tool: "eraser",
      shape: "free",
      fill: false,
    });
    expect(drawingOf("move", startingShapes)).toBeUndefined();
    expect(drawingOf("trace", startingShapes)).toBeUndefined();
  });

  it("draws each shape by its own toggles", () => {
    const shapes = withToggles(
      withToggles(startingShapes, "ellipse", { erase: true, fill: true }),
      "polygon",
      { fill: true },
    );
    expect(drawingOf("ellipse", shapes)).toEqual({
      tool: "eraser",
      shape: "ellipse",
      fill: true,
    });
    expect(drawingOf("polygon", shapes)).toEqual({
      tool: "pen",
      shape: "polygon",
      fill: true,
    });
    expect(drawingOf("path", shapes)).toEqual({
      tool: "pen",
      shape: "path",
      fill: false,
    });
    // Freehand never fills, whatever the shapes say.
    expect(drawingOf("draw", shapes)?.fill).toBe(false);
  });
});

describe("brushOf", () => {
  it("shares the pen's size among what draws, and the eraser's among what erases", () => {
    const erasing = withToggles(startingShapes, "path", { erase: true });
    expect(editorTools.map((tool) => [tool, brushOf(tool, erasing)])).toEqual([
      ["move", undefined],
      ["draw", "pen"],
      ["erase", "eraser"],
      ["ellipse", "pen"],
      ["polygon", "pen"],
      ["path", "eraser"],
      ["trace", undefined],
    ]);
  });
});

describe("withToggles", () => {
  it("changes one shape's toggles, and leaves the rest as they were", () => {
    const shapes = withToggles(startingShapes, "polygon", { erase: true });
    expect(shapes).toEqual({
      ellipse: { erase: false, fill: false },
      polygon: { erase: true, fill: false },
      path: { erase: false, fill: false },
    });
    expect(withToggles(shapes, "polygon", { fill: true }).polygon).toEqual({
      erase: true,
      fill: true,
    });
    // The settings it was given stay as they were.
    expect(startingShapes.polygon).toEqual({ erase: false, fill: false });
  });
});
