// The open editor's geometry in window CSS pixels: the drawing area, the
// guides, the grid, the brushes, and the controls, which geometry.ts prints.
// geometry runs in the page, with the other functions here that it calls
// beside it, which unit tests call in Node.js.

import type { Page, PageFunction } from "./cdp.ts";
import { fontGuides, type FontGuides } from "./pixels.ts";

/** The font's guides in the 192 px drawing, from its top. */
type DrawingGuides = FontGuides["guides"];

/** A rectangle in window CSS pixels. */
export interface Rectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A brush's diameter in drawing pixels and in window CSS pixels. */
export interface Brush {
  drawing: number;
  screen: number;
}

/** The brushes S, M, L, and XL, at the drawing's scale on the screen. */
export function brushSizes(scale: number): Record<string, Brush> {
  return Object.fromEntries(
    ["S", "M", "L", "XL"].map((size, at) => {
      const drawing = 6 * (at + 1);
      return [size, { drawing, screen: drawing * scale }];
    }),
  );
}

/** A symbol's sizes in a note with text of a size. */
export interface NoteSize {
  textSize: number;
  imageHeight: number;
  /** The ink's height when it spans cap height to baseline. */
  letter: number;
  /** The ink's height when it spans ascender to descender. */
  line: number;
  /** Each brush's diameter in the note. */
  brushes: Record<string, number>;
}

/**
 * A symbol's sizes in notes with 16 px and 12 px text, at the vault's
 * Symbol size: at 100%, the 192 px picture is 1.5 times the text size tall.
 */
export function noteSizes(
  guides: DrawingGuides,
  symbolScale: number,
  brushes: Record<string, Brush>,
): NoteSize[] {
  return [16, 12].map((textSize) => {
    const imageHeight = (textSize * 1.5 * symbolScale) / 100;
    const factor = imageHeight / 192;
    return {
      textSize,
      imageHeight,
      letter: (guides.baseline - guides.cap) * factor,
      line: (guides.descender - guides.ascender) * factor,
      brushes: Object.fromEntries(
        Object.entries(brushes).map(([size, { drawing }]) => [
          size,
          drawing * factor,
        ]),
      ),
    };
  });
}

/**
 * A brush's width as a share of the ink's height at each drawn size, to
 * hold against the weight that measure.ts gives for an example.
 */
export function brushWeights(
  guides: DrawingGuides,
  brushes: Record<string, Brush>,
): Record<string, Record<string, number>> {
  return Object.fromEntries(
    Object.entries({
      letter: guides.baseline - guides.cap,
      line: guides.descender - guides.ascender,
    }).map(([kind, span]) => [
      kind,
      Object.fromEntries(
        Object.entries(brushes).map(([size, { drawing }]) => [
          size,
          drawing / span,
        ]),
      ),
    ]),
  );
}

/**
 * The middles of the runs of marks in a row of counts, from `origin`, with
 * `factor` CSS pixels to a count's step.
 */
export function markCentres(
  length: number,
  isMark: (index: number) => boolean,
  origin: number,
  factor: number,
): number[] {
  const centres: number[] = [];
  let start = -1;
  for (let i = 0; i <= length; i++) {
    if (i < length && isMark(i)) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      centres.push(origin + ((start + i) * factor) / 2);
      start = -1;
    }
  }
  return centres;
}

/** A control of the editor, by its accessible name. */
export interface Control {
  name: string;
  at: [number, number];
  pressed: boolean;
  disabled: boolean;
}

/** Where a stroke with round ends starts and ends to span two guides. */
export interface Centres {
  top: number;
  bottom: number;
}

export interface Geometry {
  units: "window CSS pixels";
  area: Rectangle;
  guides: Record<string, number | null>;
  guidesOn: boolean;
  imageEdges: number[];
  preview: Rectangle;
  scale: number;
  zoom: boolean;
  moving: boolean;
  tool: string | null;
  shape: string;
  brush: string | null;
  flatEnds: boolean | null;
  brushes: Record<string, Brush>;
  brushWeights: Record<string, Record<string, number>>;
  symbolScale: number;
  noteSizes: NoteSize[];
  grid: { on: boolean; size: unknown; rows: number[]; columns: number[] };
  centres: { letter: Centres | null; line: Centres | null };
  controls: { name: Control; buttons: Control[] };
}

/** Runs in the page: the open editor's geometry, or null if none is open. */
function geometry(): Geometry | null {
  const editor = document.querySelector(".inkline-editor");
  const canvas = editor?.querySelector(".inkline-surface");
  if (
    !(canvas instanceof HTMLCanvasElement) ||
    !canvas.width ||
    !canvas.clientHeight
  )
    return null;
  const preview = editor?.querySelector(".inkline-preview");
  const name = editor?.querySelector<HTMLElement>(".inkline-name");
  if (!editor || !preview || !name) return null;
  const rectangle = (element: Element): Rectangle => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x, y, width, height };
  };
  const rect = rectangle(canvas);
  const css = getComputedStyle(canvas);
  const inset = (side: string) =>
    parseFloat(css.getPropertyValue("border-" + side + "-width")) +
    parseFloat(css.getPropertyValue("padding-" + side));
  const area = {
    x: rect.x + inset("left"),
    y: rect.y + inset("top"),
    width: canvas.offsetWidth - inset("left") - inset("right"),
    height: parseFloat(css.getPropertyValue("--inkline-surface-height")),
  };
  const scale = area.height / 192;
  const buttons = Array.from(
    editor.querySelectorAll<HTMLButtonElement>("button[data-inkline-button]"),
  );
  const pressed = (id: string) =>
    buttons.some(
      (button) =>
        button.dataset.inklineButton === id &&
        button.getAttribute("aria-pressed") === "true",
    );
  const control = (element: HTMLElement): Control => {
    const bounds = rectangle(element);
    return {
      name: element.getAttribute("aria-label") ?? element.textContent.trim(),
      at: [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2],
      pressed: element.getAttribute("aria-pressed") === "true",
      disabled: "disabled" in element && element.disabled === true,
    };
  };
  const { guides: drawingGuides } = fontGuides(192, preview);
  const guides = Object.fromEntries(
    Object.entries(drawingGuides).map(([key, y]) => [
      key,
      y >= 0 && y <= 192 ? area.y + y * scale : null,
    ]),
  );
  const flatEnds = buttons.find(
    (button) => button.dataset.inklineButton === "flat-ends",
  );
  const gridOn = pressed("grid");
  const guidesOn = pressed("guides");
  const imageEdges: number[] = [];
  const inkline = window.app.plugins.plugins.inkline;
  if (!inkline) throw new Error("Inkline is not loaded");
  const grid: Geometry["grid"] = {
    on: gridOn,
    size: inkline.settingTab.getControlValue("gridCells"),
    rows: [],
    columns: [],
  };
  if (gridOn || guidesOn) {
    // The grid dots and dashed edges share a colour. The edge has many more
    // matching pixels down its column. Count grid pixels outside those edges.
    const { width, height } = canvas;
    const context = canvas.getContext("2d");
    const swatch = new OffscreenCanvas(1, 1).getContext("2d");
    if (!context || !swatch) throw new Error("No 2D context to read the grid");
    const { data } = context.getImageData(0, 0, width, height);
    swatch.fillStyle = css.getPropertyValue("--inkline-guide").trim() || "gray";
    swatch.fillRect(0, 0, 1, 1);
    const color = swatch.getImageData(0, 0, 1, 1).data;
    const columns = new Uint32Array(width);
    const rows = new Uint32Array(height);
    const matches = (x: number, y: number) =>
      color.every(
        (channel, i) =>
          Math.abs((data[4 * (y * width + x) + i] ?? 0) - channel) <= 2,
      );
    const column = (x: number) => columns[x] ?? 0;
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++)
        if (matches(x, y)) columns[x] = column(x) + 1;
    }
    const edge = (x: number) => guidesOn && column(x) > height / 4;
    for (let x = 0; x < width; x++) {
      if (edge(x)) imageEdges.push(area.x + ((x + 0.5) * area.width) / width);
      else if (gridOn && column(x) > 0) {
        for (let y = 0; y < height; y++)
          if (matches(x, y)) rows[y] = (rows[y] ?? 0) + 1;
      }
    }
    if (gridOn) {
      grid.rows = markCentres(
        height,
        (y) => (rows[y] ?? 0) >= 4,
        area.y,
        area.height / height,
      );
      grid.columns = markCentres(
        width,
        (x) => !edge(x) && column(x) >= 4,
        area.x,
        area.width / width,
      );
    }
  }
  // A release with a tool column chooses the size in its settings row: as a
  // width in drawing pixels in its size field, from the numbered scale on, or
  // by name in its list before that. An earlier one has a button for each
  // size, and the pen and the eraser beside the shapes.
  const column = buttons.some(
    (button) => button.dataset.inklineButton === "draw",
  );
  const sizeField = editor.querySelector<HTMLInputElement>(
    ".inkline-size .inkline-size-field",
  );
  const sizeList = editor.querySelector<HTMLSelectElement>(
    ".inkline-size select:not([aria-hidden])",
  );
  const sizes = ["S", "M", "L", "XL"];
  const brush = column
    ? sizeField !== null && sizeField.getClientRects().length > 0
      ? sizeField.value
      : sizeList !== null && sizeList.getClientRects().length > 0
        ? (sizeList.selectedOptions[0]?.text ?? null)
        : null
    : (sizes.find((_, at) => pressed(`size-${String(at)}`)) ?? null);
  const shape = ["ellipse", "polygon", "path"].find(pressed);
  const tool = column
    ? pressed("draw")
      ? "pen"
      : pressed("erase")
        ? "eraser"
        : shape === undefined
          ? null
          : pressed("erasing")
            ? "eraser"
            : "pen"
    : (["pen", "eraser"].find(pressed) ?? null);
  const brushes = brushSizes(scale);
  const symbolScale = Number(inkline.settingTab.getControlValue("symbolScale"));
  // A size by name, or a width on the numbered scale.
  const diameter =
    brush === null
      ? 0
      : (brushes[brush]?.screen ??
        (Number.isFinite(Number(brush)) ? Number(brush) * scale : 0));
  const radius = diameter / 2;
  const centres = (top: string, bottom: string): Centres | null => {
    const above = guides[top];
    const below = guides[bottom];
    return above === null ||
      above === undefined ||
      below === null ||
      below === undefined
      ? null
      : { top: above + radius, bottom: below - radius };
  };
  return {
    units: "window CSS pixels",
    area,
    guides,
    guidesOn,
    imageEdges,
    preview: rectangle(preview),
    scale,
    zoom: pressed("zoom"),
    moving: pressed(column ? "move-picture" : "move"),
    tool,
    shape: shape ?? "freehand",
    brush,
    flatEnds: flatEnds && !flatEnds.disabled ? pressed("flat-ends") : null,
    brushes,
    brushWeights: brushWeights(drawingGuides, brushes),
    symbolScale,
    noteSizes: noteSizes(drawingGuides, symbolScale, brushes),
    grid,
    centres: {
      letter: centres("cap", "baseline"),
      line: centres("ascender", "descender"),
    },
    controls: {
      name: control(name),
      buttons: buttons
        .filter((button) => button.getBoundingClientRect().width > 0)
        .map(control),
    },
  };
}

/** The functions that geometry calls, defined beside it in the page. */
const geometryHelpers: readonly PageFunction[] = [
  fontGuides,
  brushSizes,
  noteSizes,
  brushWeights,
  markCentres,
];

/** Reads the open editor's geometry, or null if none is open. */
export function editorGeometry(page: Page): Promise<Geometry | null> {
  return page.evaluate<undefined, readonly PageFunction[], Geometry | null>(
    geometry,
    undefined,
    geometryHelpers,
  );
}

/** The geometry as the table that geometry.ts --table prints. */
export function geometryTable(g: Geometry): string {
  const n = (value: number | null | undefined) =>
    value === null || value === undefined ? "–" : value.toFixed(2);
  const list = (values: readonly number[]) => values.map(n).join(", ");
  const rect = ({ x, y, width, height }: Rectangle) =>
    `(${n(x)}, ${n(y)}) ${n(width)} × ${n(height)}`;
  return [
    `Drawing area   ${rect(g.area)}`,
    `Preview line   ${rect(g.preview)}`,
    `Guide y        ${Object.entries(g.guides)
      .map(([name, value]) => `${name} ${n(value)}`)
      .join(", ")}`,
    `Image edge x   ${list(g.imageEdges) || "not visible"}`,
    `Zoom           ${g.zoom ? "on" : "off"}, scale ${n(g.scale)}`,
    `Tool           ${String(g.tool)}, ${g.shape}, brush ${String(g.brush)}`,
    `Brush diameter ${Object.entries(g.brushes)
      .map(
        ([size, { drawing, screen }]) =>
          `${size} ${n(screen)} CSS px / ${String(drawing)} drawing px`,
      )
      .join(", ")}`,
    `Brush weight   ${Object.entries(g.brushWeights)
      .map(
        ([kind, weights]) =>
          `${kind} ${Object.entries(weights)
            .map(([size, weight]) => `${size} ${weight.toFixed(3)}`)
            .join(", ")}`,
      )
      .join("; ")} of the ink's height`,
    ...g.noteSizes.map(
      ({ textSize, imageHeight, letter, line, brushes }) =>
        `In note at ${String(textSize)} px (${String(g.symbolScale)}%): image ${n(imageHeight)} px tall, letter ink ${n(letter)} px, line ink ${n(line)} px; brushes ${Object.entries(
          brushes,
        )
          .map(([size, diameter]) => `${size} ${n(diameter)}`)
          .join(", ")} px`,
    ),
    `Flat ends      ${g.flatEnds === null ? "not available with this tool" : g.flatEnds ? "on" : "off"}`,
    ...(g.grid.on
      ? [
          `Grid           on, size ${String(g.grid.size)}`,
          `Grid y         ${list(g.grid.rows)}`,
          `Grid x         ${list(g.grid.columns)}`,
        ]
      : ["Grid           off (G shows it, or Shift+G before 1.4.0)"]),
    ...Object.entries(g.centres).map(
      ([kind, centre]) =>
        `Centres ${kind.padEnd(6)} ${centre ? list([centre.top, centre.bottom]) : "unavailable"}`,
    ),
    ...[g.controls.name, ...g.controls.buttons].map(
      ({ name, at }) => `(${list(at)})  ${shortName(name)}`,
    ),
  ].join("\n");
}

/**
 * A control's name without the description its tooltip holds between its
 * label and its key, as "Ellipse: drag across a box (O)" is "Ellipse (O)".
 */
function shortName(name: string): string {
  const [label = ""] = name.split(":");
  if (label === name) return name;
  const key = /\([^()]*\)$/.exec(name);
  return key ? `${label} ${key[0]}` : label;
}
