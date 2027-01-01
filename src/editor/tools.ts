// The editor's tools: the one chosen in its tool column, and what each of them
// draws with. Move and Trace draw nothing; Draw and Erase draw freehand; and
// each shape draws or erases, filled or not, as its own toggles say, with a
// brush width that the tools share or each keep. A plain module, so that unit
// tests can check it; editor.ts holds the tool chosen, the shapes' toggles,
// and the widths, and gives the drawing session what they draw with.

import type { Tool } from "../format/record.ts";
import type { Shape } from "./session.ts";

/** A tool in the editor's tool column, in the column's order. */
export type EditorTool = "move" | "draw" | "erase" | ShapeTool | "trace";

/** The tools, in the column's order, from the top. */
export const editorTools: readonly EditorTool[] = [
  "move",
  "draw",
  "erase",
  "ellipse",
  "rectangle",
  "polygon",
  "path",
  "trace",
];

/** A tool that draws a shape, with toggles of its own. */
export type ShapeTool = Exclude<Shape, "free">;

/** Whether `tool` draws a shape. */
export function isShapeTool(tool: EditorTool): tool is ShapeTool {
  return tool in startingShapes;
}

/** A shape's own toggles. */
export interface ShapeToggles {
  /** Whether it erases. */
  readonly erase: boolean;
  /** Whether it is filled. */
  readonly fill: boolean;
  /** Whether it is its fill alone, without its line, while it is filled. */
  readonly fillOnly: boolean;
}

/**
 * What the editor says as `shape`, drawn as its fill alone, ends with no area
 * to fill, and so leaves no ink.
 */
export function nothingToFill(shape: Shape): string {
  return `Nothing to fill: the ${shape} encloses no area`;
}

/** Each shape's toggles, which it keeps while the editor is open. */
export type ShapeSettings = Readonly<Record<ShapeTool, ShapeToggles>>;

/** Every toggle off: the shape's line, drawn with the pen. */
const plain: ShapeToggles = { erase: false, fill: false, fillOnly: false };

/** The shapes' toggles in a new editor: each draws, and none is filled. */
export const startingShapes: ShapeSettings = {
  ellipse: plain,
  rectangle: plain,
  polygon: plain,
  path: plain,
};

/** What the drawing session draws with, under a tool that draws. */
export interface Drawing {
  /** The pen or the eraser. */
  readonly tool: Tool;
  readonly shape: Shape;
  /** Whether the shapes it draws are filled. */
  readonly fill: boolean;
  /** Whether those filled are their fill alone. */
  readonly fillOnly: boolean;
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
      return { tool: "pen", shape: "free", fill: false, fillOnly: false };
    case "erase":
      return { tool: "eraser", shape: "free", fill: false, fillOnly: false };
    case "ellipse":
    case "rectangle":
    case "polygon":
    case "path": {
      const { erase, fill, fillOnly } = shapes[tool];
      return { tool: erase ? "eraser" : "pen", shape: tool, fill, fillOnly };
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
    rectangle: width,
    polygon: width,
    path: width,
  };
}

/**
 * The widths an editor starts with, from those the one before it left, as
 * Next carries them: with the size shared, every tool takes the width of
 * `from`, the tool with a brush chosen last, so that the width in use stays
 * as it was; not shared, each keeps its own. An editor reads the setting as it
 * opens and keeps it while open, so the widths an editor that shared them
 * leaves are all one, which each tool of the next starts from.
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
