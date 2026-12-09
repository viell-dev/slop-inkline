import { describe, expect, it } from "vitest";
import {
  brushSizes,
  brushWeights,
  geometryTable,
  markCentres,
  noteSizes,
  type Geometry,
} from "../../hand-copy/support/geometry.ts";

/** Guides in the 192 px drawing, as a font might give them. */
const guides = {
  ascender: 24,
  cap: 48,
  xheight: 72,
  baseline: 144,
  descender: 168,
};

describe("brushSizes", () => {
  it("makes S to XL 6 to 24 drawing pixels, scaled to the screen", () => {
    expect(brushSizes(2)).toEqual({
      S: { drawing: 6, screen: 12 },
      M: { drawing: 12, screen: 24 },
      L: { drawing: 18, screen: 36 },
      XL: { drawing: 24, screen: 48 },
    });
  });
});

describe("noteSizes", () => {
  it("gives the symbol's sizes at 16 px and 12 px text", () => {
    const [sixteen, twelve] = noteSizes(guides, 100, brushSizes(1));
    // At 100%, the 192 px picture is 1.5 times the text size tall.
    expect(sixteen).toEqual({
      textSize: 16,
      imageHeight: 24,
      letter: 12,
      line: 18,
      brushes: { S: 0.75, M: 1.5, L: 2.25, XL: 3 },
    });
    expect(twelve?.imageHeight).toBe(18);
  });

  it("follows the vault's Symbol size", () => {
    expect(noteSizes(guides, 50, brushSizes(1))[0]?.imageHeight).toBe(12);
  });
});

describe("brushWeights", () => {
  it("divides each brush by the letter's and the line's ink height", () => {
    expect(brushWeights(guides, brushSizes(1))).toEqual({
      letter: { S: 6 / 96, M: 12 / 96, L: 18 / 96, XL: 24 / 96 },
      line: { S: 6 / 144, M: 12 / 144, L: 18 / 144, XL: 24 / 144 },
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
  const brushes = brushSizes(2);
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
    tool: "pen",
    shape: "freehand",
    brush: "M",
    flatEnds: null,
    brushes,
    brushWeights: brushWeights(guides, brushes),
    symbolScale: 100,
    noteSizes: noteSizes(guides, 100, brushes),
    grid: { on: false, size: 8, rows: [], columns: [] },
    centres: { letter: { top: 308, bottom: 476 }, line: null },
    controls: {
      name: button("Name", [150, 180]),
      buttons: [
        button("Undo (Mod+Z)", [300.25, 180]),
        button("Ellipse: drag across a box, or hold Shift (O)", [350, 180]),
        button("Copy from: start from a copy of another symbol", [400, 180]),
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
      "Tool           pen, freehand, brush M",
      "Brush diameter S 12.00 CSS px / 6 drawing px, M 24.00 CSS px / 12 drawing px, L 36.00 CSS px / 18 drawing px, XL 48.00 CSS px / 24 drawing px",
      "Brush weight   letter S 0.063, M 0.125, L 0.188, XL 0.250; line S 0.042, M 0.083, L 0.125, XL 0.167 of the ink's height",
      "In note at 16 px (100%): image 24.00 px tall, letter ink 12.00 px, line ink 18.00 px; brushes S 0.75, M 1.50, L 2.25, XL 3.00 px",
      "In note at 12 px (100%): image 18.00 px tall, letter ink 9.00 px, line ink 13.50 px; brushes S 0.56, M 1.13, L 1.69, XL 2.25 px",
      "Flat ends      not available with this tool",
      "Grid           off (G shows it, or Shift+G before 1.4.0)",
      "Centres letter 308.00, 476.00",
      "Centres line   unavailable",
      "(150.00, 180.00)  Name",
      "(300.25, 180.00)  Undo (Mod+Z)",
      "(350.00, 180.00)  Ellipse (O)",
      "(400.00, 180.00)  Copy from",
    ]);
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
