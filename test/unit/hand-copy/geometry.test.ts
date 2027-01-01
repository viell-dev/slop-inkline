import { describe, expect, it } from "vitest";
import {
  brushOf,
  brushWidths,
  geometryTable,
  imageHeight,
  markCentres,
  noteSize,
  type Geometry,
} from "../../hand-copy/support/geometry.ts";
import { brushWidths as editorBrushWidths } from "../../../src/editor/brushes.ts";

/** Guides in the 192 px drawing, as a font might give them. */
const guides = {
  ascender: 24,
  cap: 48,
  xheight: 72,
  baseline: 144,
  descender: 168,
};

describe("brushWidths", () => {
  it("are the editor's", () => {
    expect(brushWidths).toEqual(editorBrushWidths);
  });
});

describe("imageHeight", () => {
  it("is 1.5 times the text's size at 100%, and follows Ink size", () => {
    expect(imageHeight(16, 100)).toBe(24);
    expect(imageHeight(12, 100)).toBe(18);
    expect(imageHeight(16, 50)).toBe(12);
    expect(imageHeight(16, 400)).toBe(96);
  });
});

describe("noteSize", () => {
  it("gives the ink's sizes in a note", () => {
    expect(noteSize(guides, 100, 16)).toEqual({
      textSize: 16,
      imageHeight: 24,
      letter: 12,
      line: 18,
    });
  });
});

describe("brushOf", () => {
  it("gives a brush's widths in the drawing, against the ink, and in notes", () => {
    expect(brushOf(12, guides, 2, 200, [16, 12])).toEqual({
      width: 12,
      screen: 24,
      letter: 12 / 96,
      line: 12 / 144,
      inNote: { "16": 3, "12": 2.25 },
    });
  });
});

describe("markCentres", () => {
  it("finds the middle of each run of marks, scaled from the origin", () => {
    const counts = [0, 5, 5, 0, 0, 4, 0, 6];
    expect(
      markCentres(counts.length, (i) => (counts[i] ?? 0) >= 4, 100, 0.5),
    ).toEqual([101, 102.75, 103.75]);
  });

  it("finds none without marks", () => {
    expect(markCentres(3, () => false, 0, 1)).toEqual([]);
  });
});

describe("geometryTable", () => {
  const button = (name: string, at: [number, number]) => ({
    name,
    at,
    pressed: false,
    disabled: false,
  });
  const geometry: Geometry = {
    units: "window CSS pixels",
    area: { x: 100, y: 200, width: 800, height: 384 },
    guides: { ascender: 248, cap: 296, baseline: 488, descender: null },
    guidesOn: true,
    imageEdges: [],
    preview: { x: 100, y: 600, width: 800, height: 40 },
    scale: 2,
    zoom: false,
    moving: false,
    tool: "draw",
    fill: false,
    fillOnly: false,
    erasing: false,
    brush: 12,
    flatEnds: null,
    brushes: [6, 24].map((width) => brushOf(width, guides, 2, 100, [16, 12])),
    symbolScale: 100,
    noteSizes: [16, 12].map((text) => noteSize(guides, 100, text)),
    grid: { on: false, size: 8, rows: [], columns: [] },
    centres: { letter: { top: 308, bottom: 476 }, line: null },
    controls: {
      name: button("Ink name", [150, 180]),
      size: button("Brush size in drawing pixels (6–24)", [160, 220]),
      buttons: [
        button("Undo (Mod+Z)", [300.25, 180]),
        button("Ellipse: drag across a box, or hold Shift (O)", [350, 180]),
        button("Copy from: start from a copy of another ink (C)", [400, 180]),
      ],
    },
  };

  it("lays out the geometry as lines to read", () => {
    expect(geometryTable(geometry).split("\n")).toEqual([
      "Drawing area   (100.00, 200.00) 800.00 × 384.00",
      "Preview line   (100.00, 600.00) 800.00 × 40.00",
      "Guide y        ascender 248.00, cap 296.00, baseline 488.00, descender –",
      "Image edge x   not visible",
      "Zoom           off, scale 2.00",
      "Tool           draw, brush 12",
      "In note at 16 px (100%): image 24.00 px tall, letter ink 12.00 px, line ink 18.00 px",
      "In note at 12 px (100%): image 18.00 px tall, letter ink 9.00 px, line ink 13.50 px",
      "Flat ends      not available with this tool",
      "Grid           off (G shows it)",
      "Centres letter 308.00, 476.00",
      "Centres line   unavailable",
      "Brush  on screen  of letter  of line  in 16 px text  in 12 px text",
      "    6      12.00      0.063    0.042           0.75           0.56",
      "   24      48.00      0.250    0.167           3.00           2.25",
      "(150.00, 180.00)  Ink name",
      "(160.00, 220.00)  Brush size in drawing pixels (6–24)",
      "(300.25, 180.00)  Undo (Mod+Z)",
      "(350.00, 180.00)  Ellipse (O)",
      "(400.00, 180.00)  Copy from (C)",
    ]);
  });

  it("says what a shape draws, and that a tool has no brush", () => {
    const tool = (fields: Partial<Geometry>) =>
      geometryTable({ ...geometry, ...fields }).split("\n")[5];
    expect(tool({ tool: "polygon", fill: true, brush: 6 })).toBe(
      "Tool           polygon, filled, brush 6",
    );
    expect(tool({ tool: "ellipse", erasing: true })).toBe(
      "Tool           ellipse, erasing, brush 12",
    );
    const { controls } = geometry;
    const move = { tool: "move", brush: null };
    expect(tool({ ...move, controls: { ...controls, size: null } })).toBe(
      "Tool           move, no brush",
    );
    const alone = { tool: "rectangle", fill: true, fillOnly: true };
    expect(tool({ ...alone, erasing: true, brush: null })).toBe(
      "Tool           rectangle, fill only, erasing, no brush",
    );
  });

  it("lists the grid's rows and columns when it is on", () => {
    const lines = geometryTable({
      ...geometry,
      flatEnds: true,
      grid: { on: true, size: 8, rows: [210, 234], columns: [] },
    }).split("\n");
    expect(lines).toContain("Flat ends      on");
    expect(lines).toContain("Grid           on, size 8");
    expect(lines).toContain("Grid y         210.00, 234.00");
    expect(lines).toContain("Grid x         ");
  });
});
