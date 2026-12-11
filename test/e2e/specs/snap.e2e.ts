import { browser, expect } from "@wdio/globals";
import { unitsPerPixel } from "../../../src/format/record.ts";
import { loadModules } from "../support/browser.ts";
import { pressed, turnOnGrid } from "../support/editing.ts";
import {
  draw,
  drawShifted,
  hoverShifted,
  settledSurface,
  storedDrafts,
  waitForEditor,
  waitForStatus,
} from "../support/editor.ts";
import {
  areaShown,
  fractionsOf,
  type AreaShown,
} from "../support/drawing-area.ts";
import { editorGrid } from "../support/grid.ts";
import { openAtMarker } from "../support/notes.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";

/** How the surface shows the new symbol last opened. */
let area: AreaShown;

/** A stroke as a draft stores it. */
type Drawn = Awaited<
  ReturnType<typeof storedDrafts>
>[number]["strokes"][number];

/** A place on the drawing area, in document pixels. */
interface Place {
  readonly x: number;
  readonly y: number;
}

/** The grid's columns and rows, in document pixels, with the helpers below. */
interface Lattice {
  readonly spacing: number;
  readonly rows: readonly number[];
}

/** Opens the editor for a new symbol. */
async function openNew(): Promise<void> {
  await openAtMarker("Editor.md", "HERE");
  await browser.executeObsidianCommand("inkline:insert-symbol");
  await waitForEditor();
  await settledSurface();
  area = await areaShown();
}

/**
 * Opens the editor for a new symbol with the grid on, and Snap on unless
 * `snap` is false, and returns the grid.
 */
async function openOnGrid(snap = true): Promise<Lattice> {
  await openNew();
  await turnOnGrid(snap);
  return editorGrid();
}

/** Turns Snap on or off with S, and waits for its button to show `on`. */
async function snapTo(on: boolean): Promise<void> {
  await browser.keys(["s"]);
  await browser.waitUntil(async () => (await pressed("snap")) === String(on), {
    timeoutMsg: `Snap did not turn ${on ? "on" : "off"}`,
  });
}

/** A stroke's points, in document pixels. */
function placesOf({ points }: Drawn): Place[] {
  const places: Place[] = [];
  for (let at = 0; at < points.length; at += 2) {
    places.push({
      x: (points[at] ?? 0) / unitsPerPixel,
      y: (points[at + 1] ?? 0) / unitsPerPixel,
    });
  }
  return places;
}

/** How far the farthest of `places` is from the line through `from` and `to`. */
function widestFrom(places: readonly Place[], from: Place, to: Place): number {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return Math.max(
    ...places.map(
      ({ x, y }) =>
        Math.abs(
          (to.x - from.x) * (from.y - y) - (from.x - x) * (to.y - from.y),
        ) / length,
    ),
  );
}

/** The box a stroke fills, in document pixels. */
function boxOf({ points }: Drawn) {
  const xs = points.filter((_, at) => at % 2 === 0);
  const ys = points.filter((_, at) => at % 2 === 1);
  return {
    left: Math.min(...xs) / unitsPerPixel,
    right: Math.max(...xs) / unitsPerPixel,
    top: Math.min(...ys) / unitsPerPixel,
    bottom: Math.max(...ys) / unitsPerPixel,
  };
}

/** A place as fractions of the surface, for a new symbol's. */
function fractions({ x, y }: Place): readonly [number, number] {
  return fractionsOf(area, x, y);
}

/**
 * The middle of the cell `column` columns across and just below the row at
 * `row`: as far from the four grid points around it as a place can be.
 */
function cellMiddle({ spacing, rows }: Lattice, column: number, row: number) {
  return {
    x: (column + 0.5) * spacing,
    y: ((rows[row] ?? 0) + (rows[row + 1] ?? 0)) / 2,
  };
}

/** The strokes of the editor's draft, once it holds `count` of them. */
async function draftStrokes(count: number): Promise<readonly Drawn[]> {
  await browser.waitUntil(
    async () => ((await storedDrafts())[0]?.strokes.length ?? 0) >= count,
    { timeoutMsg: `no draft with ${String(count)} strokes` },
  );
  return (await storedDrafts())[0]?.strokes ?? [];
}

/** A stroke's first and last points, in document pixels. */
function endsOf({ points }: Drawn): { start: Place; end: Place } {
  return {
    start: {
      x: (points[0] ?? 0) / unitsPerPixel,
      y: (points[1] ?? 0) / unitsPerPixel,
    },
    end: {
      x: (points.at(-2) ?? 0) / unitsPerPixel,
      y: (points.at(-1) ?? 0) / unitsPerPixel,
    },
  };
}

/** How far a place is from the nearest grid point, along each axis. */
function offGrid({ spacing, rows }: Lattice, { x, y }: Place): Place {
  return {
    x: Math.abs(x - Math.round(x / spacing) * spacing),
    y: Math.min(...rows.map((row) => Math.abs(row - y))),
  };
}

/** Expects a place to lie on a grid point, to the rounding of a stored unit. */
function expectOnGrid(grid: Lattice, place: Place): void {
  const off = offGrid(grid, place);
  expect(off.x).toBeLessThan(0.1);
  expect(off.y).toBeLessThan(0.1);
}

/** Expects a place to lie off the grid, clear of any point of it. */
function expectOffGrid(grid: Lattice, place: Place): void {
  const off = offGrid(grid, place);
  expect(Math.max(off.x, off.y)).toBeGreaterThan(2);
}

/** Expects `place` within a pixel or two of `wanted`, as the mouse rounds. */
function expectNear(place: Place, wanted: Place): void {
  expect(Math.abs(place.x - wanted.x)).toBeLessThan(2);
  expect(Math.abs(place.y - wanted.y)).toBeLessThan(2);
}

describe("Snap", function () {
  before(async function () {
    await loadModules();
  });
  beforeEach(async function () {
    await startOver();
  });

  it("works only while the grid shows, and leaves the grid a guide while it is off", async function () {
    await openNew();
    // With the grid hidden, Snap's button is off, and its key says why.
    expect(await pressed("snap")).toBe("false");
    expect(
      await browser.$('[data-inkline-button="snap"]').getAttribute("disabled"),
    ).not.toBeNull();
    await browser.keys(["s"]);
    await waitForStatus("Snap puts points on the grid; turn on Grid first");
    expect(await pressed("snap")).toBe("false");
    // The grid alone is a guide: a click between its points stays there.
    await turnOnGrid(false);
    const grid = await editorGrid();
    expect(
      await browser.$('[data-inkline-button="snap"]').getAttribute("disabled"),
    ).toBeNull();
    const middle = cellMiddle(grid, 18, 6);
    await draw([fractions(middle)]);
    // With Snap on, a click goes to the grid point nearest it.
    await snapTo(true);
    const near = { x: 12.3 * grid.spacing, y: (grid.rows[6] ?? 0) + 2 };
    await draw([fractions(near)]);
    // Hiding the grid pauses Snap, which comes back with the grid.
    await browser.keys("g");
    await browser.waitUntil(async () => (await pressed("grid")) === "false");
    expect(await pressed("snap")).toBe("false");
    await draw([fractions(near)]);
    await browser.keys("g");
    await browser.waitUntil(async () => (await pressed("snap")) === "true");
    await draw([fractions(near)]);
    await saveScreenshot("snap-clicks", browser.$(".inkline-editor"));
    const dots = (await draftStrokes(4)).map((dot) => endsOf(dot).start);
    console.log("Clicks", JSON.stringify({ middle, near, dots, grid }));
    const [plain, snapped, hidden, again] = dots;
    if (
      plain === undefined ||
      snapped === undefined ||
      hidden === undefined ||
      again === undefined
    ) {
      throw new Error("no dots");
    }
    expectNear(plain, middle);
    expectOffGrid(grid, plain);
    expectOnGrid(grid, snapped);
    expectNear(snapped, { x: 12 * grid.spacing, y: grid.rows[6] ?? 0 });
    expectNear(hidden, near);
    expect(again).toEqual(snapped);
  });

  it("puts both ends of a freehand stroke on the grid without Shift, and keeps its way between", async function () {
    const grid = await openOnGrid();
    const from = cellMiddle(grid, 12, 5);
    const corner = cellMiddle(grid, 24, 5);
    const to = cellMiddle(grid, 24, 8);
    await draw([fractions(from), fractions(corner), fractions(to)]);
    const [stroke] = await draftStrokes(1);
    if (stroke === undefined) throw new Error("no stroke");
    const { start, end } = endsOf(stroke);
    console.log("Freehand", JSON.stringify({ start, end }));
    expectOnGrid(grid, start);
    expectOnGrid(grid, end);
    // It went round the corner, as the pointer did.
    expect(widestFrom(placesOf(stroke), start, end)).toBeGreaterThan(
      grid.spacing,
    );
  });

  it("draws a straight line from grid point to grid point with Shift held", async function () {
    const grid = await openOnGrid();
    const from = cellMiddle(grid, 12, 5);
    const to = cellMiddle(grid, 24, 8);
    await drawShifted([
      { at: fractions(from), shift: true },
      { at: fractions({ x: to.x, y: from.y }), shift: true },
      { at: fractions(to), shift: true },
    ]);
    const [stroke] = await draftStrokes(1);
    if (stroke === undefined) throw new Error("no stroke");
    const { start, end } = endsOf(stroke);
    console.log("Straight on the grid", JSON.stringify({ start, end }));
    expectOnGrid(grid, start);
    expectOnGrid(grid, end);
    // Every point within a pixel of the line from end to end, though the
    // pointer went round a corner.
    expect(widestFrom(placesOf(stroke), start, end)).toBeLessThan(1);
  });

  it("leaves a straight line between grid points with the grid on and Snap off", async function () {
    const grid = await openOnGrid(false);
    const from = cellMiddle(grid, 12, 5);
    const to = cellMiddle(grid, 24, 8);
    await drawShifted([
      { at: fractions(from), shift: true },
      { at: fractions({ x: to.x, y: from.y }), shift: true },
      { at: fractions(to), shift: true },
    ]);
    const [stroke] = await draftStrokes(1);
    if (stroke === undefined) throw new Error("no stroke");
    const { start, end } = endsOf(stroke);
    console.log("Straight off the grid", JSON.stringify({ start, end }));
    expectNear(start, from);
    expectNear(end, to);
    expectOffGrid(grid, start);
    expectOffGrid(grid, end);
    expect(widestFrom(placesOf(stroke), start, end)).toBeLessThan(1);
  });

  it("puts a stroke's end on the grid whether Shift goes up or down just before the button", async function () {
    const grid = await openOnGrid();
    const from = cellMiddle(grid, 8, 5);
    const to = cellMiddle(grid, 24, 8);
    // Straight, with Shift up just before the button, and freehand, with
    // Shift down just before it.
    await drawShifted(
      [
        { at: fractions(from), shift: true },
        { at: fractions(to), shift: true },
      ],
      false,
    );
    await drawShifted(
      [
        { at: fractions(from), shift: false },
        { at: fractions(to), shift: false },
      ],
      true,
    );
    const strokes = await draftStrokes(2);
    const ends = strokes.map(endsOf);
    console.log("Shift at the button", JSON.stringify(ends));
    for (const { start, end } of ends) {
      expectOnGrid(grid, start);
      expectOnGrid(grid, end);
    }
    expect(ends[1]).toEqual(ends[0]);
  });

  it("puts each corner of a polygon on the grid as Snap is at its click, and closes on the first", async function () {
    const grid = await openOnGrid(false);
    await browser.keys("l");
    expect(await pressed("polygon")).toBe("true");
    const first = cellMiddle(grid, 10, 4);
    const second = cellMiddle(grid, 22, 4);
    const third = cellMiddle(grid, 22, 9);
    const fourth = cellMiddle(grid, 10, 9);
    await draw([fractions(first)]);
    await snapTo(true);
    await draw([fractions(second)]);
    await draw([fractions(third)]);
    await snapTo(false);
    await draw([fractions(fourth)]);
    await saveScreenshot("snap-polygon", browser.$(".inkline-editor"));
    // Back on the first corner, which lies off the grid, with Snap on.
    await snapTo(true);
    await draw([fractions(first)]);
    const [shape] = await draftStrokes(1);
    if (shape === undefined) throw new Error("no shape");
    expect(shape.kind).toBe("polygon");
    const corners = placesOf(shape);
    console.log("Corners", JSON.stringify(corners));
    const [one, two, three, four, closed] = corners;
    expect(corners).toHaveLength(5);
    expect(closed).toEqual(one);
    if (
      one === undefined ||
      two === undefined ||
      three === undefined ||
      four === undefined
    ) {
      throw new Error("no corners");
    }
    expectNear(one, first);
    expectOffGrid(grid, one);
    expectOnGrid(grid, two);
    expectOnGrid(grid, three);
    expectNear(four, fourth);
    expectOffGrid(grid, four);
  });

  it("shows a polygon's next corner where a click would put it, as Snap is now", async function () {
    const grid = await openOnGrid(false);
    await browser.keys("l");
    // The brush's ink reaches 6 pixels each way from a side, so the pixels
    // past the pointer tell whether the side stops at it or at the grid
    // point, 0.4 of a cell further on.
    const first = { x: 10 * grid.spacing, y: grid.rows[6] ?? 0 };
    const pointer = { x: 20.6 * grid.spacing, y: first.y };
    const snapped = { x: 21 * grid.spacing, y: first.y };
    await draw([fractions(first)]);
    /** The ink on the surface just short of the grid point. */
    const inkAtGridPoint = (): Promise<number> =>
      browser.execute(
        ({ x, y }) => {
          const canvas = document.querySelector(
            ".inkline-editor .inkline-surface",
          );
          if (!(canvas instanceof HTMLCanvasElement))
            throw new Error("no canvas");
          const pixels = canvas
            .getContext("2d")
            ?.getImageData(Math.round(x), Math.round(y), 1, 1);
          return pixels?.data[3] ?? 0;
        },
        {
          x: (snapped.x + 5 - area.left) * area.factor,
          y: first.y * area.factor,
        },
      );
    await hoverShifted({ at: fractions(pointer), shift: false });
    const plain = await inkAtGridPoint();
    // Shift changes nothing; Snap, turned on with the pointer still, does.
    await hoverShifted({
      at: fractions({ x: pointer.x + 1, y: pointer.y }),
      shift: true,
    });
    const shifted = await inkAtGridPoint();
    await snapTo(true);
    let snappedInk = 0;
    await browser.waitUntil(async () => {
      snappedInk = await inkAtGridPoint();
      return snappedInk > 0;
    });
    console.log(
      "Next side's ink",
      JSON.stringify({ plain, shifted, snappedInk }),
    );
    expect(plain).toBe(0);
    expect(shifted).toBe(0);
    expect(snappedInk).toBeGreaterThan(0);
  });

  it("puts an ellipse's corners on the grid, and makes a circle with Shift, on the grid or off", async function () {
    const grid = await openOnGrid();
    await browser.keys("o");
    expect(await pressed("ellipse")).toBe("true");
    const from = cellMiddle(grid, 10, 4);
    const to = cellMiddle(grid, 30, 8);
    // Snap on: an ellipse, then a circle.
    await draw([fractions(from), fractions(to)]);
    await drawShifted([
      { at: fractions(from), shift: true },
      { at: fractions(to), shift: true },
    ]);
    // Snap off: a circle where the pointer was.
    await snapTo(false);
    await drawShifted([
      { at: fractions(from), shift: true },
      { at: fractions(to), shift: true },
    ]);
    const strokes = await draftStrokes(3);
    await saveScreenshot("snap-ellipse", browser.$(".inkline-editor"));
    const [ellipse, circle, free] = strokes.map(boxOf);
    console.log("Boxes", JSON.stringify({ ellipse, circle, free }));
    if (ellipse === undefined || circle === undefined || free === undefined) {
      throw new Error("no ellipses");
    }
    expectOnGrid(grid, { x: ellipse.left, y: ellipse.top });
    expectOnGrid(grid, { x: ellipse.right, y: ellipse.bottom });
    expect(ellipse.right - ellipse.left).toBeGreaterThan(
      2 * (ellipse.bottom - ellipse.top),
    );
    // Squared from the corner on the grid, as wide as the box's longer side,
    // which runs between grid points.
    expectOnGrid(grid, { x: circle.left, y: circle.top });
    expect(circle.right - circle.left).toBeCloseTo(
      circle.bottom - circle.top,
      0,
    );
    expect(circle.right - circle.left).toBeCloseTo(
      ellipse.right - ellipse.left,
      0,
    );
    expectNear({ x: free.left, y: free.top }, from);
    expectOffGrid(grid, { x: free.left, y: free.top });
    expect(free.right - free.left).toBeCloseTo(free.bottom - free.top, 0);
  });
});
