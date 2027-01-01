import { describe, expect, it } from "vitest";
import {
  drawingOf,
  editorTools,
  isBrushTool,
  isShapeTool,
  sameWidths,
  sharedWidths,
  startingShapes,
  withToggles,
  withWidth,
  type BrushWidths,
} from "../../../src/editor/tools.ts";

describe("editorTools", () => {
  it("lists the tool column from the top", () => {
    expect(editorTools).toEqual([
      "move",
      "draw",
      "erase",
      "ellipse",
      "rectangle",
      "polygon",
      "path",
      "trace",
    ]);
    expect(editorTools.filter(isShapeTool)).toEqual([
      "ellipse",
      "rectangle",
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
      fillOnly: false,
    });
    expect(drawingOf("erase", startingShapes)).toEqual({
      tool: "eraser",
      shape: "free",
      fill: false,
      fillOnly: false,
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
      fillOnly: false,
    });
    expect(drawingOf("rectangle", shapes)).toEqual({
      tool: "pen",
      shape: "rectangle",
      fill: false,
      fillOnly: false,
    });
    expect(drawingOf("polygon", shapes)).toEqual({
      tool: "pen",
      shape: "polygon",
      fill: true,
      fillOnly: false,
    });
    expect(drawingOf("path", shapes)).toEqual({
      tool: "pen",
      shape: "path",
      fill: false,
      fillOnly: false,
    });
    // A shape keeps Fill only, which counts while it is filled.
    expect(
      drawingOf("polygon", withToggles(shapes, "polygon", { fillOnly: true })),
    ).toMatchObject({ fill: true, fillOnly: true });
    // Freehand never fills, whatever the shapes say.
    expect(drawingOf("draw", shapes)?.fill).toBe(false);
  });
});

describe("isBrushTool", () => {
  it("gives a brush to every tool but Move and Trace", () => {
    expect(editorTools.filter(isBrushTool)).toEqual([
      "draw",
      "erase",
      "ellipse",
      "rectangle",
      "polygon",
      "path",
    ]);
  });
});

describe("brush widths", () => {
  /** Widths that each tool chose for itself, with the size not shared. */
  const own: BrushWidths = {
    draw: 6,
    erase: 24,
    ellipse: 12,
    rectangle: 10,
    polygon: 9,
    path: 16,
  };

  it("starts every tool at one width", () => {
    expect(sameWidths(11)).toEqual({
      draw: 11,
      erase: 11,
      ellipse: 11,
      rectangle: 11,
      polygon: 11,
      path: 11,
    });
  });

  it("sets every tool's width while the size is shared", () => {
    expect(withWidth(sameWidths(11), "erase", 24, true)).toEqual(
      sameWidths(24),
    );
    // Widths that differ, kept while it was off, all take the one set.
    expect(withWidth(own, "polygon", 13, true)).toEqual(sameWidths(13));
  });

  it("sets only the tool's own width while it is not", () => {
    const set = withWidth(sameWidths(11), "erase", 24, false);
    expect(set).toEqual({ ...sameWidths(11), erase: 24 });
    // A shape has one width, whether it draws or erases.
    expect(withWidth(set, "path", 6, false)).toEqual({
      ...set,
      path: 6,
    });
  });

  it("starts an editor sharing the width of the tool last used", () => {
    // Widths Next carries from an editor that kept its own, into one that
    // shares them: every tool takes the width in use, so it does not change,
    // which with Move or Trace chosen is that of the tool chosen before.
    expect(sharedWidths(own, "erase", true)).toEqual(sameWidths(24));
    expect(sharedWidths(own, "polygon", true)).toEqual(sameWidths(9));
    // Into one that does not, each keeps its own, and widths an editor that
    // shared them left start from that one.
    expect(sharedWidths(own, "erase", false)).toBe(own);
    expect(sharedWidths(sameWidths(14), "draw", false)).toEqual(sameWidths(14));
  });
});

describe("withToggles", () => {
  it("changes one shape's toggles, and leaves the rest as they were", () => {
    const shapes = withToggles(startingShapes, "polygon", { erase: true });
    expect(shapes).toEqual({
      ellipse: { erase: false, fill: false, fillOnly: false },
      rectangle: { erase: false, fill: false, fillOnly: false },
      polygon: { erase: true, fill: false, fillOnly: false },
      path: { erase: false, fill: false, fillOnly: false },
    });
    expect(withToggles(shapes, "polygon", { fill: true }).polygon).toEqual({
      erase: true,
      fill: true,
      fillOnly: false,
    });
    // The settings it was given stay as they were.
    expect(startingShapes.polygon).toEqual({
      erase: false,
      fill: false,
      fillOnly: false,
    });
  });
});
