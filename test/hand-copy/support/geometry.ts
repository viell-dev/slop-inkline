// The open editor's geometry in window CSS pixels: the drawing area, the
// guides, the grid, the brushes, and the controls, which geometry.ts prints.
// geometry runs in the page, with the other functions here that it calls
// beside it, which unit tests call in Node.js.

import { frontEditor, type Page, type PageFunction } from "./cdp.ts";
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

/**
 * The widths that the editor's Size goes through, in drawing pixels: those
 * of src/editor/brushes.ts, which a session does not hold.
 */
export const brushWidths: readonly number[] = [
  6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 21, 24,
];

/** The sizes of text that the geometry gives an ink's sizes in a note at. */
const noteTexts: readonly number[] = [16, 12];

/** An ink's sizes in a note with text of a size. */
export interface NoteSize {
  textSize: number;
  imageHeight: number;
  /** The ink's height when it spans cap height to baseline. */
  letter: number;
  /** The ink's height when it spans ascender to descender. */
  line: number;
}

/** How tall the 192 px picture shows in a note, at the vault's Ink size. */
export function imageHeight(textSize: number, inkSize: number): number {
  // At 100%, it is 1.5 times as tall as the text's size.
  return (textSize * 1.5 * inkSize) / 100;
}

/** An ink's sizes in a note with text of `textSize`, at the Ink size. */
export function noteSize(
  guides: DrawingGuides,
  inkSize: number,
  textSize: number,
): NoteSize {
  const height = imageHeight(textSize, inkSize);
  const factor = height / 192;
  return {
    textSize,
    imageHeight: height,
    letter: (guides.baseline - guides.cap) * factor,
    line: (guides.descender - guides.ascender) * factor,
  };
}

/** How wide a brush is, by the width that the editor's Size gives it. */
export interface Brush {
  /** Its width in drawing pixels. */
  width: number;
  /** Its width in the drawing area, in window CSS pixels. */
  screen: number;
  /**
   * Its width as a share of the ink's height, at each size drawn, to hold
   * against the weight that measure.ts gives for an example.
   */
  letter: number;
  line: number;
  /** Its width in a note, in CSS pixels, by the size of the note's text. */
  inNote: Record<string, number>;
}

/** A brush's widths, at the drawing's scale on the screen. */
export function brushOf(
  width: number,
  guides: DrawingGuides,
  scale: number,
  inkSize: number,
  texts: readonly number[],
): Brush {
  return {
    width,
    screen: width * scale,
    letter: width / (guides.baseline - guides.cap),
    line: width / (guides.descender - guides.ascender),
    inNote: Object.fromEntries(
      texts.map((text) => [
        String(text),
        (width * imageHeight(text, inkSize)) / 192,
      ]),
    ),
  };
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
  /** The tool chosen, by its button's id. */
  tool: string | null;
  /** The toggles of the shape tool chosen. */
  fill: boolean;
  fillOnly: boolean;
  erasing: boolean;
  /**
   * The width in the Size field, or null where no brush draws: for a tool with
   * none, and for a shape that is a fill alone.
   */
  brush: number | null;
  flatEnds: boolean | null;
  brushes: Brush[];
  /** Inkline's Ink size, in percent. */
  symbolScale: number;
  noteSizes: NoteSize[];
  grid: { on: boolean; size: unknown; rows: number[]; columns: number[] };
  centres: { letter: Centres | null; line: Centres | null };
  /** The size is the Size field, or null where no brush draws. */
  controls: { name: Control; size: Control | null; buttons: Control[] };
}

/** Runs in the page: the geometry of the editor in front, or null if none. */
function geometry({
  widths,
  texts,
}: {
  widths: readonly number[];
  texts: readonly number[];
}): Geometry | null {
  const editor = frontEditor();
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
  const sizeField = editor.querySelector<HTMLInputElement>(
    ".inkline-size .inkline-size-field",
  );
  const size =
    sizeField !== null &&
    !sizeField.disabled &&
    sizeField.getClientRects().length > 0
      ? sizeField
      : null;
  const brush = size === null ? null : Number(size.value);
  const symbolScale = Number(inkline.settingTab.getControlValue("symbolScale"));
  const radius = ((brush ?? 0) * scale) / 2;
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
    moving: pressed("move-picture"),
    tool:
      [
        "move",
        "draw",
        "erase",
        "ellipse",
        "rectangle",
        "polygon",
        "path",
        "trace",
      ].find(pressed) ?? null,
    fill: pressed("fill"),
    fillOnly: pressed("fill-only"),
    erasing: pressed("erasing"),
    brush,
    flatEnds: flatEnds && !flatEnds.disabled ? pressed("flat-ends") : null,
    brushes: widths.map((width) =>
      brushOf(width, drawingGuides, scale, symbolScale, texts),
    ),
    symbolScale,
    noteSizes: texts.map((text) => noteSize(drawingGuides, symbolScale, text)),
    grid,
    centres: {
      letter: centres("cap", "baseline"),
      line: centres("ascender", "descender"),
    },
    controls: {
      name: control(name),
      size: size === null ? null : control(size),
      buttons: buttons
        .filter((button) => button.getBoundingClientRect().width > 0)
        .map(control),
    },
  };
}

/** The functions that geometry calls, defined beside it in the page. */
const geometryHelpers: readonly PageFunction[] = [
  frontEditor,
  fontGuides,
  imageHeight,
  noteSize,
  brushOf,
  markCentres,
];

/** Reads the geometry of the editor in front, or null if none is open. */
export function editorGeometry(page: Page): Promise<Geometry | null> {
  return page.evaluate<
    Parameters<typeof geometry>[0],
    readonly PageFunction[],
    Geometry | null
  >(geometry, { widths: brushWidths, texts: noteTexts }, geometryHelpers);
}

/** The geometry as the table that geometry.ts --table prints. */
export function geometryTable(g: Geometry): string {
  const n = (value: number | null | undefined) =>
    value === null || value === undefined ? "–" : value.toFixed(2);
  const list = (values: readonly number[]) => values.map(n).join(", ");
  const texts = g.noteSizes.map(({ textSize }) => String(textSize));
  const row = (cells: readonly string[]) =>
    cells
      .map((cell, at) => cell.padStart(brushColumns[at]?.length ?? 8))
      .join("  ");
  const brushColumns = [
    "Brush",
    "on screen",
    "of letter",
    "of line",
    ...texts.map((text) => `in ${text} px text`),
  ];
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
    `Tool           ${[
      g.tool ?? "none",
      ...(g.fillOnly ? ["fill only"] : g.fill ? ["filled"] : []),
      ...(g.erasing ? ["erasing"] : []),
      g.brush === null ? "no brush" : `brush ${String(g.brush)}`,
    ].join(", ")}`,
    ...g.noteSizes.map(
      ({ textSize, imageHeight, letter, line }) =>
        `In note at ${String(textSize)} px (${String(g.symbolScale)}%): image ${n(imageHeight)} px tall, letter ink ${n(letter)} px, line ink ${n(line)} px`,
    ),
    `Flat ends      ${g.flatEnds === null ? "not available with this tool" : g.flatEnds ? "on" : "off"}`,
    ...(g.grid.on
      ? [
          `Grid           on, size ${String(g.grid.size)}`,
          `Grid y         ${list(g.grid.rows)}`,
          `Grid x         ${list(g.grid.columns)}`,
        ]
      : ["Grid           off (G shows it)"]),
    ...Object.entries(g.centres).map(
      ([kind, centre]) =>
        `Centres ${kind.padEnd(6)} ${centre ? list([centre.top, centre.bottom]) : "unavailable"}`,
    ),
    row(brushColumns),
    ...g.brushes.map(({ width, screen, letter, line, inNote }) =>
      row([
        String(width),
        n(screen),
        letter.toFixed(3),
        line.toFixed(3),
        ...texts.map((text) => n(inNote[text])),
      ]),
    ),
    ...[
      g.controls.name,
      ...(g.controls.size === null ? [] : [g.controls.size]),
      ...g.controls.buttons,
    ].map(({ name, at }) => `(${list(at)})  ${shortName(name)}`),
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
