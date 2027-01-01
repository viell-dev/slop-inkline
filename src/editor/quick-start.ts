// What Help says: the editor's quick start, whose words for each control, and
// whose keys, are those of the table in control-table.ts. A plain module, so
// that unit tests can check it; help.ts shows it.

import { controls, type Control } from "./control-table.ts";

/** A row in the quick start can explain a tool or group related controls. */
interface HelpEntry {
  readonly title?: string;
  readonly actions?: readonly Control[];
  readonly description?: string;
}

interface HelpSection {
  readonly heading: string;
  readonly entries: readonly HelpEntry[];
}

/** Get each action's current label and shortcuts from the controls table. */
function helpActions(...ids: string[]): Control[] {
  return ids.map((id) => {
    const control = controls.find((candidate) => candidate.id === id);
    if (control === undefined) throw new Error(`Unknown Help action: ${id}`);
    return control;
  });
}

/** The quick reference shown while a drawing is open. */
export const quickStart: {
  readonly title: string;
  readonly intro: string;
  readonly guideUrl: string;
  readonly sections: readonly HelpSection[];
} = {
  title: "Drawing quick start",
  intro: "Draw a symbol once, save it as an ink, and reuse it in your notes.",
  guideUrl: "https://viell-dev.github.io/slop-inkline/",
  sections: [
    {
      heading: "Draw and erase",
      entries: [
        {
          actions: helpActions("draw", "erase"),
          description:
            "Drag to add or remove ink. Hold Shift for straight lines.",
        },
        { actions: helpActions("undo", "redo") },
        {
          actions: helpActions("clear"),
          description: "Clear the drawing. Undo brings it back.",
        },
        {
          actions: helpActions("copy"),
          description: "Start a new ink from a copy of an existing one.",
        },
      ],
    },
    {
      heading: "Draw shapes",
      entries: [
        {
          actions: helpActions("ellipse"),
          description: "Drag from corner to corner. Hold Shift for a circle.",
        },
        {
          actions: helpActions("rectangle"),
          description: "Drag from corner to corner. Hold Shift for a square.",
        },
        {
          actions: helpActions("polygon"),
          description:
            "Click each corner. Click the first corner again to close the shape or the last to leave it open.",
        },
        {
          actions: helpActions("path"),
          description:
            "Click for a corner or drag for a smooth point. Click the first point to close the path or the last to leave it open, then adjust points and handles.",
        },
        {
          actions: helpActions("finish"),
          description:
            "Apply the path to the drawing. The shortcut first ends a polygon or path you’re still placing.",
        },
        {
          actions: helpActions("take-back"),
          description:
            "Take back the last corner or point of a polygon or path you’re placing.",
        },
        {
          actions: helpActions("fill"),
          description:
            "Draw a solid ellipse, rectangle, closed polygon, or closed path.",
        },
        {
          actions: helpActions("fill-only"),
          description:
            "With Toggle fill on, leave out the shape’s line, so its edges lie on the points you place.",
        },
        {
          actions: helpActions("erasing"),
          description: "Use the shape to remove ink.",
        },
      ],
    },
    {
      heading: "Set the brush size",
      entries: [
        {
          title: "Size",
          description:
            "Type a width in drawing pixels, pick one from the list, or use the slider.",
        },
        {
          actions: helpActions("thinner", "thicker"),
          description: "Step to the next width down or up the scale.",
        },
      ],
    },
    {
      heading: "Use the grid and guides",
      entries: [
        {
          actions: helpActions("grid"),
          description: "Show a grid of dots.",
        },
        {
          actions: helpActions("snap"),
          description: "Place points on the nearest dot while the grid is on.",
        },
        {
          actions: helpActions("flat-ends"),
          description:
            "With Snap on, end steep strokes from Draw, Erase, and Path flush with a grid row.",
        },
        {
          actions: helpActions("guides"),
          description:
            "Show the font's guide lines and the saved image's side edges.",
        },
      ],
    },
    {
      heading: "Move and zoom",
      entries: [
        {
          actions: helpActions("move"),
          description:
            "Drag the whole drawing. With Snap on, move it by grid cells.",
        },
        {
          actions: helpActions(
            "move-up",
            "move-down",
            "move-left",
            "move-right",
          ),
          description:
            "Move the drawing one pixel or, with Snap on, one grid cell.",
        },
        {
          actions: helpActions("zoom"),
          description: "Magnify the view.",
        },
        {
          actions: helpActions("fit"),
          description:
            "Center the drawing in the view. Scroll to see more of a wide drawing. If the editor scrolls instead, hold Shift.",
        },
      ],
    },
    {
      heading: "Trace a picture",
      entries: [
        {
          actions: helpActions("trace"),
          description:
            "Paste, drop, or choose a picture to use as a temporary guide for your drawing.",
        },
        {
          actions: helpActions(
            "move-picture",
            "picture-larger",
            "picture-smaller",
          ),
          description: "Drag to position the picture and scroll to scale it.",
        },
        {
          actions: helpActions(
            "picture-up",
            "picture-down",
            "picture-left",
            "picture-right",
          ),
          description:
            "While Move picture is on, move the picture a pixel, or a grid cell with Snap on.",
        },
        {
          actions: helpActions("ink"),
          description:
            "Adjust the threshold, then choose Apply to add the picture's marks to the drawing.",
        },
      ],
    },
    {
      heading: "Save your ink",
      entries: [
        {
          actions: helpActions("save"),
          description:
            "Save the ink. The quick editor closes, and the full editor stays open.",
        },
        { actions: helpActions("save-only") },
        {
          actions: helpActions("next"),
          description:
            "Save the ink, then start another. The full editor starts it in the same tab and folder. When you create an ink to insert, Next also inserts it.",
        },
        {
          title: "Readings and translations",
          description: "Record how the symbol is read and what it means.",
        },
      ],
    },
  ],
};
