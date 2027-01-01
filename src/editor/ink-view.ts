// The drawing surface: shows the line box with its guides, the document, and
// the stroke being drawn, in the text colour, and maps pointer positions to
// the document. It also draws the preview of the symbol at its size in text.

import { unitsPerPixel, type Stroke } from "../format/record.ts";
import {
  addedStrokes,
  documentSpan,
  emptyDocument,
  type InkDocument,
} from "../ink/document.ts";
import { lineBox } from "../ink/geometry.ts";
import { measureAdded, measureInk, type InkMeasure } from "../ink/canvas.ts";
import { drawInk, type DrawableBase } from "../ink/render.ts";
import type { Grid } from "./grid.ts";
import {
  cropSpan,
  guideColourProperty,
  joinSpans,
  type FontMetrics,
  type Guide,
  type Span,
} from "./guides.ts";
import { handleEnd, type PathMarks } from "./path.ts";
import type { Placement } from "./picture-placement.ts";

/** A font as CSS describes it, for {@link measureFont}. */
export interface FontStyle {
  readonly style: string;
  readonly weight: string;
  readonly family: string;
}

/**
 * A font's vertical metrics, measured from its glyphs at the line box's
 * size, in `doc`, whose fonts a canvas uses: a popout window has its own.
 */
export function measureFont(font: FontStyle, doc: Document): FontMetrics {
  // That window's own canvas, which uses that document's fonts.
  const view = doc.defaultView;
  if (view === null) throw new Error("the document has no window");
  const context = new view.OffscreenCanvas(1, 1).getContext("2d");
  if (context === null) throw new Error("no 2D canvas context");
  const em = lineBox.pxPerEm;
  context.font = `${font.style} ${font.weight} ${String(em)}px ${font.family}`;
  const capital = context.measureText("H");
  const lowercase = context.measureText("x");
  return {
    ascent: capital.fontBoundingBoxAscent / em,
    descent: capital.fontBoundingBoxDescent / em,
    capHeight: capital.actualBoundingBoxAscent / em,
    xHeight: lowercase.actualBoundingBoxAscent / em,
  };
}

/** The document x in the middle of the surface for a new drawing, in pixels. */
export const newCenter = 2.25 * lineBox.pxPerEm;

/**
 * How large the surface shows the drawing at least, in CSS pixels per document
 * pixel: in the usual view, and magnified (#706). At 1 the surface is as tall
 * as a symbol's image. The quick editor's width follows it too (styles.css).
 */
export const zoomScales = { usual: 1, magnified: 2 } as const;

/** How many times as large it may show it, with the height for that (#706). */
export const roomiest = 1.5;

/**
 * How large the surface shows the drawing, as {@link zoomScales} says, with
 * room for a line box `height` CSS pixels tall: as large as fits, from
 * `zoomScale` to {@link roomiest} times that (#706).
 */
export function surfaceScale(zoomScale: number, height: number): number {
  const fitting = height / lineBox.height;
  return Math.max(zoomScale, Math.min(roomiest * zoomScale, fitting));
}

/**
 * The widest image the preview shows whole, in document pixels: 32 em, far
 * wider than any symbol; of a wider one it shows this much about the middle
 * of the surface, so that it never needs a huge canvas.
 */
const maxPreview = 32 * lineBox.pxPerEm;

/**
 * The preview's ink is drawn from and to whole multiples of this, in document
 * pixels, so that the image's ends can move, as a stroke runs past them, with
 * nothing drawn again until they cross one. Where it starts follows from the
 * span alone: a canvas's pixels depend a little on where a shape falls on it,
 * and this way a stroke added to it gives what drawing everything would. When
 * the ends cross one, the ink is drawn again from another place, which can
 * change an edge pixel by a few levels, too little to see once scaled down.
 */
const previewStep = 1024;

/**
 * Whether a view of `visible` misses a drawing that reaches across
 * `drawing`, both in document pixels: it shows none of it, or cuts it,
 * showing part of it with the rest past one of its edges, by any amount,
 * though the view is wide enough to show it whole. A drawing that reaches
 * just up to an edge from inside is shown whole, and one up to an edge from
 * outside is not shown at all. One wider than the view is never missed while
 * the view shows part of it, as no view shows all of it.
 */
export function missesDrawing(visible: Span, drawing: Span): boolean {
  if (drawing.left >= visible.left && drawing.right <= visible.right) {
    return false;
  }
  const none = drawing.right <= visible.left || drawing.left >= visible.right;
  return none || drawing.right - drawing.left <= visible.right - visible.left;
}

function offscreen2d(
  canvas: OffscreenCanvas,
  options?: CanvasRenderingContext2DSettings,
): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext("2d", options);
  if (context === null) throw new Error("no 2D canvas context");
  return context;
}

/**
 * How far an element's content box lies inside its border box on each side,
 * in CSS pixels: its border and padding there, as `style`, its computed
 * style, gives them.
 */
function insets(style: CSSStyleDeclaration): {
  left: number;
  top: number;
  right: number;
  bottom: number;
} {
  const pixels = (...values: string[]): number =>
    values.reduce((sum, value) => {
      const parsed = Number.parseFloat(value);
      return Number.isFinite(parsed) ? sum + parsed : sum;
    }, 0);
  return {
    left: pixels(style.borderLeftWidth, style.paddingLeft),
    top: pixels(style.borderTopWidth, style.paddingTop),
    right: pixels(style.borderRightWidth, style.paddingRight),
    bottom: pixels(style.borderBottomWidth, style.paddingBottom),
  };
}

function element2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("no 2D canvas context");
  return context;
}

/** How opaque a picture to trace over is drawn: faint, under the ink. */
const referenceAlpha = 0.35;

/** How opaque the shape an eraser is drawing is shown, over everything. */
const erasingAlpha = 0.5;

/**
 * The marks of a path being placed, in CSS pixels, so that they keep their
 * size on the screen whatever the zoom: the side of a point's square, and the
 * radius of a handle's end, larger for the one a press would take hold of.
 */
const pointMark = 8;
const handleMark = 3;
const heldHandleMark = 4.5;

/**
 * How near a press must be to a mark to take hold of it, in CSS pixels: a
 * little beyond a point's square, whose corners are 5.7 pixels from its
 * middle.
 */
const markReach = 6;

/** A document and its decoded base layer, as last drawn or measured. */
interface Drawn {
  readonly document: InkDocument;
  readonly base: DrawableBase | undefined;
}

/**
 * The most added strokes that are measured each alone, rather than the whole
 * drawing again: two, a filled shape's fill and line, the most that one
 * drawing action adds. Each takes a canvas and a read of its pixels of its
 * own, where a full measurement takes one of each for every 4096 pixels
 * across, so many strokes at once, as when a draft is restored over a symbol
 * with no strokes, cost less measured together.
 */
export const measuredAlone = 2;

/**
 * Of the strokes added to what was measured, those to measure each alone and
 * add to it: all of them, if there are no more than {@link measuredAlone}
 * and all are the pen's, as only the pen adds ink. Undefined when the whole
 * drawing is measured again instead.
 */
export function toMeasureAlone(
  added: readonly Stroke[] | undefined,
): readonly Stroke[] | undefined {
  return added !== undefined &&
    added.length <= measuredAlone &&
    added.every(({ tool }) => tool === "pen")
    ? added
    : undefined;
}

/**
 * The strokes that make `now` of `drawn`, if that is all that changed, so
 * that they can be drawn over what is there rather than everything again:
 * never under a base layer that goes over them.
 */
function strokesOver(
  drawn: Drawn | undefined,
  now: Drawn,
): readonly Stroke[] | undefined {
  return drawn !== undefined &&
    drawn.base === now.base &&
    now.base?.over !== true
    ? addedStrokes(drawn.document, now.document)
    : undefined;
}

export class InkView {
  readonly canvas: HTMLCanvasElement;
  /**
   * How much of the document the surface shows across, in pixels, as of the
   * last {@link resize}.
   */
  #across = 0;
  /**
   * Whether to show the drawing magnified: larger, and so less of it across.
   * Call {@link resize} after a change, as the scale changes; the middle of
   * the surface stays where it was.
   */
  magnified = false;
  /** CSS pixels per document pixel. */
  #scale = 1;
  /** The document x at the surface's left edge, in whole pixels. */
  #originX = 0;
  /**
   * The document x in the middle of the surface, kept exactly, so that
   * zooming in and out, or resizing, never moves it by rounding.
   */
  #center = newCenter;
  #ratio = 1;
  /** What {@link resize} last sized the surface by, as `resize` keys it. */
  #size: string | undefined;
  /** The document and base layer that `#committed` shows. */
  #shown: Drawn | undefined;
  #committed = new OffscreenCanvas(1, 1);
  #work = new OffscreenCanvas(1, 1);
  /** The strokes being drawn, and the text colour, as last rendered. */
  #active: readonly Stroke[] = [];
  #colour = "black";
  #previewWork = new OffscreenCanvas(1, 1);
  /** The document and base layer whose ink `#inked` measures. */
  #measured: Drawn | undefined;
  /**
   * The committed ink around the preview's span, from document x `left`, at
   * one pixel per document pixel, kept while the stroke being drawn is added
   * each frame, on `#previewWork`.
   */
  #previewInk:
    | (Drawn & { readonly left: number; readonly canvas: OffscreenCanvas })
    | undefined;
  /** The font's lines, or undefined to draw no guides. */
  lines: readonly Guide[] | undefined;
  /**
   * The grid, and an x its columns pass through, in document pixels, or
   * undefined to draw no grid.
   */
  grid: (Grid & { readonly originX: number }) | undefined;
  /**
   * A picture to trace over, drawn faintly under the ink where `placement`
   * puts it, or undefined for none. It is not part of the drawing.
   */
  reference:
    | {
        readonly image: CanvasImageSource;
        readonly placement: Placement;
        readonly width: number;
        readonly height: number;
      }
    | undefined;
  /**
   * The points and handles of a path being placed, drawn over everything as
   * controls to take hold of, or undefined for none. They are never part of
   * the drawing, the preview, or the saved symbol.
   */
  path: PathMarks | undefined;
  /**
   * The points, in units, of a shape being drawn as its fill alone that
   * encloses no area yet, shown as a hairline that is no ink either, or
   * undefined.
   */
  emptyShape: readonly number[] | undefined;
  /** How far the committed ink reaches, from its pixels, in document pixels. */
  #inked: InkMeasure | undefined;
  /** Where the saved image would start and end, as of the last render. */
  #image: Span = cropSpan(undefined);
  /** Whether there was ink to save, as of the last render. */
  #inkedImage = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  /** Puts the surface's left edge where its middle and width say. */
  #place(): void {
    this.#originX = Math.round(this.#center - this.#across / 2);
    this.#shown = undefined;
  }

  /**
   * Puts the middle of a drawing that reaches across `drawing` in the middle
   * of the surface.
   */
  fit({ left, right }: Span): void {
    this.centerOn((left + right) / 2);
  }

  /** Moves the view along the drawing by `dx` document pixels. */
  pan(dx: number): void {
    if (dx === 0) return;
    this.#center += dx;
    this.#place();
  }

  /** The document x in the middle of the surface, in pixels. */
  get center(): number {
    return this.#center;
  }

  /**
   * {@link markReach} in document pixels, at the scale the surface shows the
   * drawing now.
   */
  get markReach(): number {
    return markReach / this.#scale;
  }

  /** Which of {@link zoomScales} the view is at. */
  get zoomScale(): number {
    return this.magnified ? zoomScales.magnified : zoomScales.usual;
  }

  /** Whether the surface shows the drawing no larger than it may at least. */
  get smallest(): boolean {
    return this.#scale <= this.zoomScale;
  }

  /** The document's x from the surface's left edge to its right, in pixels. */
  get visible(): Span {
    return { left: this.#originX, right: this.#originX + this.#across };
  }

  /** Puts document x `center` in the middle of the surface. */
  centerOn(center: number): void {
    this.#center = center;
    this.#place();
  }

  /**
   * Puts the middle of a drawing that reaches across `drawing` in the middle
   * of the surface, as {@link fit} does, if the surface misses it
   * ({@link missesDrawing}), and otherwise leaves the view where it is.
   */
  showDrawing(drawing: Span): void {
    if (missesDrawing(this.visible, drawing)) this.fit(drawing);
  }

  /** Moves the view with a document moved by `dx` pixels, so it stays put. */
  shift(dx: number): void {
    this.#center += dx;
    this.#place();
  }

  /**
   * Fits the surface to as many whole device pixels across as `room` CSS
   * pixels hold, the width its content box has room for ({@link room}), and
   * shows the drawing as large as {@link surfaceScale} says, about the middle
   * it had. The room for its height is what `excess` says: how many CSS pixels
   * too tall the surface is, asked with it laid out as tall as it may be.
   *
   * The browser paints the bitmap into the content box with each of the box's
   * edges on the device pixel nearest it, so a box that starts or ends between
   * device pixels has the bitmap moved and stretched to fit, by up to a
   * device pixel (#602). So the content box is made as many device pixels
   * across and down as the bitmap, which the browser then paints one pixel to
   * a device pixel wherever the layout puts it, and the pointer is mapped
   * from the corner where it paints ({@link contentBox}).
   */
  resize(
    room: number,
    devicePixelRatio: number,
    excess: () => number = () => 0,
  ): void {
    // Chromium lays boxes out in 64ths of a pixel, and a width read back from
    // the layout can fall short of a whole number of device pixels by less.
    const columns = Math.max(1, Math.floor(room * devicePixelRatio + 1 / 64));
    const width = columns / devicePixelRatio;
    // The line box fills the content box, which the bitmap is drawn into and
    // the pointer is mapped from, so the element is larger by its frame.
    const frame = this.#frame();
    const { style } = this.canvas;
    const pixels = (value: number): string => `${String(value)}px`;
    style.setProperty("--inkline-surface-content-width", pixels(width));
    style.setProperty("--inkline-surface-frame-width", pixels(frame.width));
    style.setProperty("--inkline-surface-frame-height", pixels(frame.height));
    /** Lays a line box `height` pixels tall out, in how many rows it says. */
    const layOut = (height: number): number => {
      const rows = Math.max(1, Math.round(height * devicePixelRatio));
      style.setProperty(
        "--inkline-surface-content-height",
        pixels(rows / devicePixelRatio),
      );
      return rows;
    };
    const tallest = lineBox.height * roomiest * this.zoomScale;
    layOut(tallest);
    const scale = surfaceScale(this.zoomScale, tallest - excess());
    const lineBoxHeight = lineBox.height * scale;
    const rows = layOut(lineBoxHeight);
    // The line box's height, which the content box's is within half a device
    // pixel of, for a CSS snippet or a test to read the scale from.
    style.setProperty("--inkline-surface-height", pixels(lineBoxHeight));
    // What the bitmaps and the view follow from. The resize observer reports
    // any change to the box the surface is in, its height too, and each
    // resize clears the bitmaps, so one to the size the surface already has
    // leaves them alone (#618).
    const size = [columns, rows, devicePixelRatio, scale].join(" ");
    if (size === this.#size) return;
    this.#size = size;
    this.#scale = scale;
    this.#ratio = devicePixelRatio;
    this.#across = width / scale;
    this.#place();
    for (const surface of [this.canvas, this.#committed, this.#work]) {
      surface.width = columns;
      surface.height = rows;
    }
  }

  /**
   * How much of the surface's CSS size its border and padding take, in CSS
   * pixels: as much as they are, under Obsidian's styles, which size every
   * element by its border box, and none for a box sized by its content. A
   * border is as wide as the computed style says, a whole number of device
   * pixels, so the content box keeps the bitmap's size at any zoom; left
   * out, the border took it from the bitmap, which then drew the ink up to two
   * CSS pixels above the pointer at the bottom of the surface (#359).
   */
  #frame(): { width: number; height: number } {
    const style = getComputedStyle(this.canvas);
    if (style.boxSizing !== "border-box") return { width: 0, height: 0 };
    const { left, top, right, bottom } = insets(style);
    return { width: left + right, height: top + bottom };
  }

  /**
   * How wide the surface's content box has room to be, in CSS pixels: as
   * wide as the box it is in, as the surface's styles make it, less its
   * border and padding ({@link #frame}). It comes from the layout, which a
   * transform, as of a modal opening, leaves as it is.
   */
  room(): number {
    const holder = this.canvas.parentElement;
    if (holder === null) return 0;
    const style = getComputedStyle(holder);
    const { left, right } =
      style.boxSizing === "border-box" ? insets(style) : { left: 0, right: 0 };
    const room =
      Number.parseFloat(style.width) - left - right - this.#frame().width;
    return Number.isFinite(room) ? Math.max(0, room) : 0;
  }

  /**
   * The surface's content box, the box the browser draws the bitmap into,
   * inside its border and any padding a theme or a CSS snippet gives it: its
   * top left corner in the window, and its size, in CSS pixels, with each
   * edge on the device pixel the browser paints it on. The drawing is sized
   * to it and the pointer mapped from it, as the border and padding would
   * otherwise move the ink away from the pointer (#378), and the edges
   * between device pixels would move it by up to one (#602). Its sides are as
   * wide as the computed style says, as for {@link #frame}.
   */
  contentBox(): { left: number; top: number; width: number; height: number } {
    const { canvas } = this;
    const { left, top, right, bottom } = insets(getComputedStyle(canvas));
    const rect = canvas.getBoundingClientRect();
    const ratio = this.#ratio;
    const snap = (at: number): number => Math.round(at * ratio) / ratio;
    const x = snap(rect.left + left);
    const y = snap(rect.top + top);
    return {
      left: x,
      top: y,
      width: snap(rect.right - right) - x,
      height: snap(rect.bottom - bottom) - y,
    };
  }

  /**
   * The document position under a point on the screen, in pixels. The
   * drawing starts at the surface's content box, as its size does.
   */
  toDocument(clientX: number, clientY: number): { x: number; y: number } {
    const { left, top } = this.contentBox();
    return {
      x: (clientX - left) / this.#scale + this.#originX,
      y: (clientY - top) / this.#scale,
    };
  }

  #transform(context: Pick<CanvasTransform, "setTransform">): void {
    const factor = this.#scale * this.#ratio;
    context.setTransform(factor, 0, 0, factor, -this.#originX * factor, 0);
  }

  /**
   * Where the saved image would start and end, in document pixels: the ink
   * the surface shows, plus the pen's strokes being drawn, with side
   * bearings.
   */
  get image(): Span {
    return this.#image;
  }

  /**
   * Where the saved image would start and end, as {@link image} says, or
   * undefined while there is no ink to save, as of the last render.
   */
  get inkedImage(): Span | undefined {
    return this.#inkedImage ? this.#image : undefined;
  }

  /**
   * Draws any picture to trace over, the line box, and the document, with
   * `active`, the strokes being drawn, on top: erasing them cuts the ink
   * below as it will when committed, never the picture. With `erasing`, for
   * a shape drawn with the eraser, which shows nothing where there is no ink
   * to cut, `active` is also tinted over it all, as only a preview.
   * The image's ends come from the committed ink's pixels inside the line
   * box, as a save crops to them, read back each time the ink changes,
   * however much of it the surface shows, and from the pen's strokes being
   * drawn. Strokes added to what is shown are drawn over it, as they are last
   * anyway.
   */
  render(
    document: InkDocument,
    base: DrawableBase | undefined,
    active: readonly Stroke[] = [],
    erasing = false,
  ): void {
    const { width, height } = this.canvas;
    const now = { document, base };
    if (this.#measured?.document !== document || this.#measured.base !== base) {
      this.#measure(now);
      this.#measured = now;
    }
    if (this.#shown?.document !== document || this.#shown.base !== base) {
      const committed = offscreen2d(this.#committed);
      const added = strokesOver(this.#shown, now);
      committed.resetTransform();
      if (added === undefined) {
        committed.clearRect(0, 0, width, height);
        this.#transform(committed);
        drawInk(
          committed,
          document.strokes,
          document.base === undefined ? undefined : base,
        );
      } else {
        this.#transform(committed);
        drawInk(committed, added, undefined);
      }
      committed.resetTransform();
      this.#shown = now;
    }
    const ink = joinSpans(
      this.#inked?.ink,
      documentSpan({ strokes: active.filter(({ tool }) => tool === "pen") }),
    );
    this.#image = cropSpan(ink);
    this.#inkedImage = ink !== undefined;
    const work = offscreen2d(this.#work);
    work.resetTransform();
    work.globalCompositeOperation = "copy";
    work.drawImage(this.#committed, 0, 0);
    work.globalCompositeOperation = "source-over";
    if (active.length > 0) {
      this.#transform(work);
      drawInk(work, active, undefined);
      work.resetTransform();
    }
    const style = getComputedStyle(this.canvas);
    this.#active = active;
    this.#colour = style.color;
    // The ink is shown in the text colour, as it will be in the note.
    work.globalCompositeOperation = "source-in";
    work.fillStyle = style.color;
    work.fillRect(0, 0, width, height);

    const visible = element2d(this.canvas);
    visible.resetTransform();
    visible.clearRect(0, 0, width, height);
    // A picture to trace over goes below the guides, which line it up.
    const { reference } = this;
    if (reference !== undefined) {
      const { x, y, scale } = reference.placement;
      this.#transform(visible);
      visible.globalAlpha = referenceAlpha;
      visible.drawImage(
        reference.image,
        x,
        y,
        reference.width * scale,
        reference.height * scale,
      );
      visible.globalAlpha = 1;
      visible.resetTransform();
    }
    this.#drawLineBox(visible, style);
    visible.drawImage(this.#work, 0, 0);
    if (erasing && active.length > 0) {
      work.globalCompositeOperation = "source-over";
      work.clearRect(0, 0, width, height);
      this.#transform(work);
      drawInk(
        work,
        active.map((stroke): Stroke => ({ ...stroke, tool: "pen" })),
        undefined,
      );
      work.resetTransform();
      work.globalCompositeOperation = "source-in";
      work.fillStyle =
        style.getPropertyValue("--inkline-erasing").trim() || style.color;
      work.fillRect(0, 0, width, height);
      visible.globalAlpha = erasingAlpha;
      visible.drawImage(this.#work, 0, 0);
      visible.globalAlpha = 1;
    }
    if (this.emptyShape !== undefined) {
      this.#drawEmpty(visible, style, this.emptyShape);
    }
    if (this.path !== undefined) this.#drawPath(visible, style, this.path);
  }

  /**
   * Draws a hairline through `points`, a shape's in units that enclose no area
   * to fill yet, or a dot for a single one, in the colour of a path's controls,
   * as it shows where the shape is and is no ink.
   */
  #drawEmpty(
    context: CanvasRenderingContext2D,
    style: CSSStyleDeclaration,
    points: readonly number[],
  ): void {
    const scale = this.#scale * this.#ratio;
    context.strokeStyle =
      style.getPropertyValue("--inkline-path").trim() || "gray";
    context.lineWidth = Math.max(1, Math.round(this.#ratio));
    context.beginPath();
    for (let index = 0; index < points.length; index += 2) {
      const x = (points[index] ?? 0) / unitsPerPixel - this.#originX;
      const y = (points[index + 1] ?? 0) / unitsPerPixel;
      if (points.length > 2) context.lineTo(x * scale, y * scale);
      else context.arc(x * scale, y * scale, this.#ratio, 0, 2 * Math.PI);
    }
    context.stroke();
  }

  /**
   * Draws a path's controls: a line through each smooth point between its
   * handles' ends, a dot at each end, and a square at each point, filled for
   * the one a press would take hold of, and the dot made larger for a
   * handle's end. Their sizes are in CSS pixels, so that they stay as easy to
   * see and to reach whatever the zoom.
   */
  #drawPath(
    context: CanvasRenderingContext2D,
    style: CSSStyleDeclaration,
    { nodes, target }: PathMarks,
  ): void {
    const factor = this.#scale * this.#ratio;
    const ratio = this.#ratio;
    const across = (x: number): number => (x - this.#originX) * factor;
    const colour = style.getPropertyValue("--inkline-path").trim() || "gray";
    context.strokeStyle = colour;
    context.fillStyle = colour;
    context.lineWidth = Math.max(1, Math.round(ratio));
    for (const [index, node] of nodes.entries()) {
      const out = handleEnd(node, 1);
      const back = handleEnd(node, -1);
      if (out === undefined || back === undefined) continue;
      context.beginPath();
      context.moveTo(across(back.x), back.y * factor);
      context.lineTo(across(out.x), out.y * factor);
      context.stroke();
      for (const side of [1, -1] as const) {
        const end = side === 1 ? out : back;
        const held =
          target?.kind === "handle" &&
          target.index === index &&
          target.side === side;
        context.beginPath();
        context.arc(
          across(end.x),
          end.y * factor,
          (held ? heldHandleMark : handleMark) * ratio,
          0,
          2 * Math.PI,
        );
        context.fill();
      }
    }
    // Each square on whole device pixels, its outline on their middles, so
    // that its edges are sharp.
    const side = 2 * Math.round((pointMark / 2) * ratio);
    const middle = context.lineWidth % 2 === 1 ? 0.5 : 0;
    for (const [index, node] of nodes.entries()) {
      const x = Math.round(across(node.x)) - side / 2;
      const y = Math.round(node.y * factor) - side / 2;
      if (target?.kind === "point" && target.index === index) {
        context.fillRect(x, y, side, side);
      } else {
        context.strokeRect(x + middle, y + middle, side, side);
      }
    }
  }

  /**
   * Draws the grid, as dots where its lines cross, and the guides: the
   * baseline solid, the font's other lines and the image's ends dashed, each
   * on a whole device pixel, and each font line in its own colour.
   */
  #drawLineBox(
    context: CanvasRenderingContext2D,
    style: CSSStyleDeclaration,
  ): void {
    const factor = this.#scale * this.#ratio;
    const { width, height } = this.canvas;
    const colour = style.getPropertyValue("--inkline-guide").trim() || "gray";
    const { grid, lines } = this;
    if (grid !== undefined) {
      context.fillStyle = colour;
      const dot = Math.max(2, Math.round(this.#ratio * 2));
      const { spacing, rows, originX } = grid;
      const first =
        originX + Math.ceil((this.#originX - originX) / spacing) * spacing;
      for (let x = first; x <= this.#originX + this.#across; x += spacing) {
        for (const y of rows) {
          context.fillRect(
            Math.round((x - this.#originX) * factor) - dot / 2,
            Math.round(y * factor) - dot / 2,
            dot,
            dot,
          );
        }
      }
    }
    if (lines === undefined) return;
    const at = (value: number): number => Math.round(value * factor) + 0.5;
    context.strokeStyle = colour;
    context.lineWidth = 1;
    for (const line of lines) {
      // A value the canvas cannot read leaves the faint guide colour.
      context.strokeStyle = colour;
      context.strokeStyle =
        style.getPropertyValue(guideColourProperty(line.name)).trim() || colour;
      context.setLineDash(line.name === "baseline" ? [] : [4, 4]);
      context.beginPath();
      context.moveTo(0, at(line.y));
      context.lineTo(width, at(line.y));
      context.stroke();
    }
    context.strokeStyle = colour;
    context.setLineDash([2, 4]);
    for (const x of [this.#image.left, this.#image.right]) {
      context.beginPath();
      context.moveTo(at(x - this.#originX), 0);
      context.lineTo(at(x - this.#originX), height);
      context.stroke();
    }
    context.setLineDash([]);
  }

  /**
   * Draws the symbol into `target`, `height` CSS pixels tall, as the
   * stylesheet makes it from its text's size and Ink size, as tall as a
   * note shows the symbol: as wide as that height makes the image, in the
   * text colour, as last rendered. It draws the whole image, with the stroke
   * being drawn, however much of it the surface shows, up to
   * {@link maxPreview} across about the middle of the surface. Its ink is
   * put together at one pixel per document pixel, as a save draws it, so
   * that an eraser cuts it exactly, and then scaled down. That is always from
   * a canvas of the image's own width: scaling samples from a canvas's left
   * edge, so any other would shift the ink's edges when a stroke starts.
   */
  drawPreview(target: HTMLCanvasElement, height: number): void {
    let left = this.#image.left;
    let right = Math.max(left + 1, this.#image.right);
    if (right - left > maxPreview) {
      const middle = Math.min(
        Math.max(this.#center, left + maxPreview / 2),
        right - maxPreview / 2,
      );
      left = Math.floor(middle - maxPreview / 2);
      right = left + maxPreview;
    }
    const width = Math.max(1, Math.ceil(right - left));
    const cssWidth = (width * height) / lineBox.height;
    target.style.width = `${String(cssWidth)}px`;
    target.width = Math.max(1, Math.round(cssWidth * this.#ratio));
    target.height = Math.max(1, Math.round(height * this.#ratio));
    const ink = this.#previewCommitted(left, width);
    // A copy of the image's part, with the stroke being drawn over it, at the
    // same resolution.
    const work = this.#previewWork;
    work.width = width;
    work.height = lineBox.height;
    const drawn = offscreen2d(work);
    drawn.globalCompositeOperation = "copy";
    drawn.drawImage(ink.canvas, ink.left - left, 0);
    drawn.globalCompositeOperation = "source-over";
    const active = this.#active;
    if (active.length > 0) drawInk(drawn, active, undefined, -left);
    const context = element2d(target);
    context.clearRect(0, 0, target.width, target.height);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(work, 0, 0, target.width, target.height);
    context.globalCompositeOperation = "source-in";
    context.fillStyle = this.#colour;
    context.fillRect(0, 0, target.width, target.height);
    context.globalCompositeOperation = "source-over";
  }

  /**
   * The committed ink around the span from `left`, `width` pixels across,
   * drawn once while the drawing stays and the span stays near, with only a
   * stroke added drawn over it.
   */
  #previewCommitted(
    left: number,
    width: number,
  ): { readonly left: number; readonly canvas: OffscreenCanvas } {
    const now = this.#measured ?? { document: emptyDocument, base: undefined };
    const { document, base } = now;
    const from = Math.floor(left / previewStep) * previewStep;
    const across = Math.ceil((left + width) / previewStep) * previewStep - from;
    const last = this.#previewInk;
    const fits = last?.left === from && last.canvas.width === across;
    if (fits && last.document === document && last.base === base) return last;
    const added = strokesOver(last, now);
    let canvas: OffscreenCanvas;
    if (fits && added !== undefined) {
      canvas = last.canvas;
      drawInk(offscreen2d(canvas), added, undefined, -from);
    } else {
      canvas = new OffscreenCanvas(across, lineBox.height);
      drawInk(
        offscreen2d(canvas),
        document.strokes,
        document.base === undefined ? undefined : base,
        -from,
      );
    }
    const ink = { document, base, left: from, canvas };
    this.#previewInk = ink;
    return ink;
  }

  /**
   * Finds how far the drawing's ink reaches inside the line box, as a save
   * crops to it, whatever the surface shows: in tiles, so that geometry far
   * away or erased costs time but never a huge canvas. Up to
   * {@link measuredAlone} pen strokes added to what was measured are measured
   * each alone, where a full measurement would draw them, if they can be.
   * Anything else can take ink away, or costs more that way, so all of it is
   * measured again.
   */
  #measure(now: Drawn): void {
    const { document, base } = now;
    const added = toMeasureAlone(strokesOver(this.#measured, now));
    let inked = added === undefined ? undefined : this.#inked;
    for (const stroke of added ?? []) {
      if (inked === undefined) break;
      inked = measureAdded(inked, stroke);
    }
    this.#inked =
      inked ??
      measureInk(document, document.base === undefined ? undefined : base);
  }
}
