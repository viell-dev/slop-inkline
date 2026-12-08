// The editor's tools: the one chosen in its tool column, and what each of them
// draws with. Move and Trace draw nothing; Draw and Erase draw freehand; and
// each shape draws or erases, filled or not, as its own toggles say, with a
// brush width that the tools share or each keep. A plain module, so that unit
// tests can check it; editor.ts holds the tool chosen, the shapes' toggles,
// and the widths, and gives the drawing session what they draw with.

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
  /** The pen or the eraser. */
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

/** A tool with a brush, and so a size: Draw, Erase, and the shapes. */
export type BrushTool = Exclude<EditorTool, "move" | "trace">;

/** Whether `tool` has a brush; Move and Trace draw nothing, so have none. */
export function isBrushTool(tool: EditorTool): tool is BrushTool {
  return tool !== "move" && tool !== "trace";
}

/**
 * Each tool's brush width, in drawing pixels. A shape keeps its one width
 * whether it draws or erases.
 */
export type BrushWidths = Readonly<Record<BrushTool, number>>;

/** Every tool's brush at `width`. */
export function sameWidths(width: number): BrushWidths {
  return {
    draw: width,
    erase: width,
    ellipse: width,
    polygon: width,
    path: width,
  };
}

/**
 * Which tools share a brush width, which this and {@link withWidth} alone
 * say, as the editor asks them. With the size shared, as the setting is by default, every tool takes the width `from`
 * draws with, the tool chosen last that has a brush, as it is the width in
 * use: so turning sharing on keeps the width just used, and gives it to every
 * tool, while Move or Trace chosen meanwhile changes nothing. Not shared,
 * each tool keeps its own, which start from the width they shared, as each
 * starts at Brush size in a new editor.
 */
export function sharedWidths(
  widths: BrushWidths,
  from: BrushTool,
  shared: boolean,
): BrushWidths {
  return shared ? sameWidths(widths[from]) : widths;
}

/**
 * `widths` after `tool`'s brush is set to `width`: every tool's when the size
 * is shared, or only `tool`'s when it is not.
 */
export function withWidth(
  widths: BrushWidths,
  tool: BrushTool,
  width: number,
  shared: boolean,
): BrushWidths {
  return shared ? sameWidths(width) : { ...widths, [tool]: width };
}

/** `shapes`, with `change` made to `shape`'s toggles. */
export function withToggles(
  shapes: ShapeSettings,
  shape: ShapeTool,
  change: Partial<ShapeToggles>,
): ShapeSettings {
  return { ...shapes, [shape]: { ...shapes[shape], ...change } };
}
