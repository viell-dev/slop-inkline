// The editor's tools: the one chosen in its tool column, and what each of them
// draws with. Move and Trace draw nothing; Draw and Erase draw freehand; and
// each shape draws or erases, filled or not, as its own toggles say. A plain
// module, so that unit tests can check it; editor.ts holds the tool chosen
// and the shapes' toggles, and gives the drawing session what they draw with.

import type { Tool } from "../format/record.ts";
import type { Shape } from "./session.ts";

/** A tool in the editor's tool column, in the column's order. */
export type EditorTool =
  "move" | "draw" | "erase" | "ellipse" | "polygon" | "path" | "trace";

/** The tools, in the column's order, from the top. */
export const editorTools: readonly EditorTool[] = [
  "move",
  "draw",
  "erase",
  "ellipse",
  "polygon",
  "path",
  "trace",
];

/** A tool that draws a shape, with toggles of its own. */
export type ShapeTool = "ellipse" | "polygon" | "path";

/** Whether `tool` draws a shape. */
export function isShapeTool(tool: EditorTool): tool is ShapeTool {
  return tool === "ellipse" || tool === "polygon" || tool === "path";
}

/** A shape's own toggles: whether it erases, and whether it is filled. */
export interface ShapeToggles {
  readonly erase: boolean;
  readonly fill: boolean;
}

/** Each shape's toggles, which it keeps while the editor is open. */
export type ShapeSettings = Readonly<Record<ShapeTool, ShapeToggles>>;

/** The shapes' toggles in a new editor: each draws, and none is filled. */
export const startingShapes: ShapeSettings = {
  ellipse: { erase: false, fill: false },
  polygon: { erase: false, fill: false },
  path: { erase: false, fill: false },
};

/** What the drawing session draws with, under a tool that draws. */
export interface Drawing {
  /** The pen or the eraser, which takes its own brush size. */
  readonly tool: Tool;
  readonly shape: Shape;
  /** Whether the shapes it draws are filled. */
  readonly fill: boolean;
}

/**
 * What `tool` draws with, as `shapes` says for a shape, or undefined for Move
 * and Trace, which draw nothing.
 */
export function drawingOf(
  tool: EditorTool,
  shapes: ShapeSettings,
): Drawing | undefined {
  switch (tool) {
    case "draw":
      return { tool: "pen", shape: "free", fill: false };
    case "erase":
      return { tool: "eraser", shape: "free", fill: false };
    case "ellipse":
    case "polygon":
    case "path": {
      const { erase, fill } = shapes[tool];
      return { tool: erase ? "eraser" : "pen", shape: tool, fill };
    }
    case "move":
    case "trace":
      return undefined;
  }
}

/**
 * Whose brush size `tool` draws with, the pen's or the eraser's, or undefined
 * for a tool that draws nothing. The one place that says which tools share a
 * size: as before the tool column, the pen and the eraser each keep a size, so
 * Draw and every shape that draws share the pen's, and Erase and every shape
 * that erases share the eraser's.
 */
export function brushOf(
  tool: EditorTool,
  shapes: ShapeSettings,
): Tool | undefined {
  return drawingOf(tool, shapes)?.tool;
}

/** `shapes`, with `change` made to `shape`'s toggles. */
export function withToggles(
  shapes: ShapeSettings,
  shape: ShapeTool,
  change: Partial<ShapeToggles>,
): ShapeSettings {
  return { ...shapes, [shape]: { ...shapes[shape], ...change } };
}
