// Ink shows under the pointer that draws it, at the top and the bottom of the
// drawing area as at its sides, in the usual view and after Fit in Zoom, at
// whole and fractional page zoom (#359), and with padding round the drawing
// area from a theme or a CSS snippet (#378). Where the ink shows on the screen
// is the subject, and the canvas's own pixels cannot give it, as the browser
// stretches them into the element's box: so this measures a screenshot.

import { browser, expect } from "@wdio/globals";
import { defaultBrushWidth } from "../../../src/editor/brushes.ts";
import { newCenter } from "../../../src/editor/ink-view.ts";
import { toUnits } from "../../../src/ink/document.ts";
import { lineBox } from "../../../src/ink/geometry.ts";
import { loadModules } from "../support/browser.ts";
import { cursorImage, hasBrushCursor, setPageZoom } from "../support/cursor.ts";
import { areaShown, expectScale } from "../support/drawing-area.ts";
import { insert } from "../support/editing.ts";
import {
  draw,
  settledSurface,
  storedDrafts,
  surface,
  waitForStatus,
} from "../support/editor.ts";
import {
  openFullEditor,
  restoreWindow,
  scrollToDrawing,
  setWindowHeight,
  setWindowSize,
  shorter,
  showNote,
  splitBelow,
  tooShort,
} from "../support/room.ts";
import { saveScreenshotData } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";
import { createSymbol } from "../support/vault-files.ts";
import { framesDrawn } from "../support/waits.ts";

/**
 * How far the ink's middle may be from the pointer, in CSS pixels: the
 * pointer and strokes are on whole pixels and the ink's edges are smoothed,
 * which spread the measurement by about 0.4 px. The border took 1.4 to 2.1 px
 * from the bottom.
 */
const tolerance = 0.8;

/** Where a pointer went down and came up, in CSS pixels of the viewport. */
interface Pressed {
  readonly down: { x: number; y: number };
  readonly up: { x: number; y: number };
}

/**
 * Padding a CSS snippet could give the drawing area, different on each side
 * and wider across than down, as Inkline's own styles give it none.
 */
const padding = { top: 10, right: 40, bottom: 14, left: 24 } as const;

/**
 * Shows the ink in pure blue on white and the guides hidden, so that only
 * the ink is blue, and records where each pointer goes down and comes up,
 * and the last move.
 * With `padded`, the drawing area also has {@link padding}.
 */
async function prepare(padded: boolean): Promise<void> {
  const sides = padded
    ? [padding.top, padding.right, padding.bottom, padding.left]
        .map((side) => `${String(side)}px`)
        .join(" ")
    : undefined;
  await browser.execute((sides) => {
    document.getElementById("inkline-test-pointer")?.remove();
    const style = document.createElement("style");
    style.id = "inkline-test-pointer";
    style.textContent = `body .inkline-editor .inkline-surface {
      color: rgb(0, 0, 255) !important;
      background-color: rgb(255, 255, 255) !important;
      ${sides === null ? "" : `padding: ${sides} !important;`}
    }`;
    document.head.append(style);
    const presses: { x: number; y: number }[] = [];
    Reflect.set(window, "inklineTestPresses", presses);
    const surface = document.querySelector(".inkline-editor .inkline-surface");
    for (const type of ["pointerdown", "pointerup"] as const) {
      surface?.addEventListener(type, (event) => {
        if (event instanceof PointerEvent) {
          presses.push({ x: event.clientX, y: event.clientY });
        }
      });
    }
    surface?.addEventListener("pointermove", (event) => {
      Reflect.set(window, "inklineTestMoved", event);
    });
  }, sides ?? null);
  await browser.keys(["Shift", "g"]);
}

/** Draws a straight stroke between fractions of the surface. */
async function stroke(
  from: readonly [number, number],
  to: readonly [number, number],
): Promise<Pressed> {
  const before = (await storedDrafts())[0]?.strokes.length ?? 0;
  await draw([from, to]);
  await browser.waitUntil(
    async () => ((await storedDrafts())[0]?.strokes.length ?? 0) > before,
  );
  const [down, up] = await browser.execute(() => {
    const presses: unknown = Reflect.get(window, "inklineTestPresses");
    return Array.isArray(presses)
      ? (presses.slice(-2) as { x: number; y: number }[])
      : [];
  });
  if (down === undefined || up === undefined) throw new Error("no presses");
  return { down, up };
}

/**
 * The middle of the blue ink across a stroke on the screen, in CSS pixels of
 * the viewport, from a screenshot: across each device pixel of the middle
 * half of the stroke, the centre of its ink within 20 CSS pixels of the
 * pointer's line, averaged along it.
 */
async function inkMiddle(
  png: string,
  pressed: Pressed,
  horizontal: boolean,
): Promise<number> {
  const across = horizontal ? pressed.down.y : pressed.down.x;
  const [start, end] = horizontal
    ? [pressed.down.x, pressed.up.x]
    : [pressed.down.y, pressed.up.y];
  const quarter = Math.abs(end - start) / 4;
  return browser.execute(
    async (data, isHorizontal, line, from, to) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(
        new Blob([bytes], { type: "image/png" }),
      );
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("no context");
      context.drawImage(bitmap, 0, 0);
      const ratio = bitmap.width / window.innerWidth;
      const { width } = bitmap;
      const pixels = context.getImageData(0, 0, width, bitmap.height).data;
      // Blue ink smoothed over white keeps red and green equal, which the
      // focus outline's colour does not.
      const ink = (x: number, y: number): number => {
        const index = (y * width + x) * 4;
        const red = pixels[index] ?? 255;
        const green = pixels[index + 1] ?? 255;
        const blue = pixels[index + 2] ?? 255;
        if (Math.abs(red - green) > 12) return 0;
        const amount = (blue - Math.max(red, green)) / 255;
        return amount > 0.04 ? amount : 0;
      };
      const middle = Math.round(line * ratio);
      const reach = Math.round(20 * ratio);
      let sum = 0;
      let count = 0;
      for (let along = Math.round(from * ratio); along <= to * ratio; along++) {
        let weighted = 0;
        let total = 0;
        for (let at = middle - reach; at <= middle + reach; at++) {
          const amount = isHorizontal ? ink(along, at) : ink(at, along);
          weighted += (at + 0.5) * amount;
          total += amount;
        }
        if (total === 0) continue;
        sum += weighted / total;
        count++;
      }
      if (count === 0) throw new Error("no ink on the screen");
      return sum / count / ratio;
    },
    png,
    horizontal,
    across,
    Math.min(start, end) + quarter,
    Math.max(start, end) - quarter,
  );
}

/**
 * The surface's content box, the border box less the borders and padding the
 * computed style gives, and its bitmap, in device pixels, and the line box it
 * shows, in CSS pixels.
 */
async function boxes(): Promise<{
  content: { width: number; height: number };
  bitmap: { width: number; height: number };
  lineBox: number;
  ratio: number;
}> {
  return browser.execute(() => {
    const canvas = document.querySelector(".inkline-editor .inkline-surface");
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("no surface");
    const style = getComputedStyle(canvas);
    const sum = (...values: string[]): number =>
      values.reduce((total, value) => total + Number.parseFloat(value), 0);
    const rect = canvas.getBoundingClientRect();
    const ratio = devicePixelRatio;
    return {
      content: {
        width:
          (rect.width -
            sum(
              style.borderLeftWidth,
              style.borderRightWidth,
              style.paddingLeft,
              style.paddingRight,
            )) *
          ratio,
        height:
          (rect.height -
            sum(
              style.borderTopWidth,
              style.borderBottomWidth,
              style.paddingTop,
              style.paddingBottom,
            )) *
          ratio,
      },
      bitmap: { width: canvas.width, height: canvas.height },
      lineBox: Number.parseFloat(
        canvas.style.getPropertyValue("--inkline-surface-height"),
      ),
      ratio,
    };
  });
}

/**
 * Where to put the drawing area against the screen's device pixels: how far
 * past one its content box's top and left edges fall, as fractions of a
 * device pixel, and the width it has room for, in device pixels more than
 * {@link narrowing} less than {@link narrowRoom}.
 */
interface Placement {
  readonly top: number;
  readonly left: number;
  readonly room: number;
}

/**
 * Puts the drawing area where `placement` says, as a layout round it might:
 * narrows the box it is in, then moves that box by less than a device pixel
 * down and across, which moves the drawing area without changing its size.
 * Returns where its content box then lies, in device pixels.
 */
async function place(
  placement: Placement,
): Promise<{ top: number; left: number; room: number }> {
  const parts = () =>
    browser.execute(() => {
      const box = document.querySelector(".inkline-editor .inkline-drawing");
      const canvas = box?.querySelector(".inkline-surface");
      if (!(box instanceof HTMLElement && canvas instanceof HTMLElement)) {
        throw new Error("no drawing area");
      }
      const style = getComputedStyle(canvas);
      const side = (name: string): number =>
        Number.parseFloat(style.getPropertyValue(`border-${name}-width`)) +
        Number.parseFloat(style.getPropertyValue(`padding-${name}`));
      const rect = canvas.getBoundingClientRect();
      const ratio = devicePixelRatio;
      return {
        top: (rect.top + side("top")) * ratio,
        left: (rect.left + side("left")) * ratio,
        // The box has no border or padding of its own.
        room:
          (Number.parseFloat(getComputedStyle(box).width) -
            side("left") -
            side("right")) *
          ratio,
        across: side("left") + side("right"),
        ratio,
      };
    });
  const before = await parts();
  const room =
    Math.floor(narrowRoom * before.ratio) - narrowing + placement.room;
  await browser.execute(
    (width) => {
      document
        .querySelector<HTMLElement>(".inkline-editor .inkline-drawing")
        ?.style.setProperty("width", `${String(width)}px`);
    },
    room / before.ratio + before.across,
  );
  await settledSurface();
  await framesDrawn();
  const narrowed = await parts();
  const past = (at: number, want: number): number =>
    ((((want - (at - Math.floor(at))) % 1) + 1) % 1) / narrowed.ratio;
  await browser.execute(
    (top, left) => {
      const box = document.querySelector<HTMLElement>(
        ".inkline-editor .inkline-drawing",
      );
      box?.style.setProperty("top", `${String(top)}px`);
      box?.style.setProperty("left", `${String(left)}px`);
    },
    past(narrowed.top, placement.top),
    past(narrowed.left, placement.left),
  );
  await settledSurface();
  await framesDrawn();
  const { top, left } = await parts();
  return { top, left, room: narrowed.room };
}

/** A room narrower than any window here gives the drawing area, in CSS pixels. */
const narrowRoom = 560;

/** How much narrower than that a {@link Placement} can make the room. */
const narrowing = 8;

/**
 * Placements of the drawing area between device pixels. The browser paints
 * a box whose edges fall between them from the device pixels nearest those
 * edges, which moved and stretched the bitmap by up to a device pixel (#602).
 */
const placements: readonly Placement[] = [
  { top: 0.95, left: 0.95, room: 2.55 },
  { top: 0.45, left: 0.45, room: 5.9 },
  { top: 0.55, left: 0.55, room: 3.1 },
  { top: 0.2, left: 0.2, room: 7.4 },
  { top: 0.8, left: 0.8, room: 4.6 },
  { top: 0.3, left: 0.6, room: 1.2 },
];

/** Moves the mouse to `at` in the window, with no button down. */
async function hoverAt(at: { x: number; y: number }): Promise<void> {
  await browser
    .action("pointer", { parameters: { pointerType: "mouse" } })
    .move({ origin: "viewport", ...at, duration: 0 })
    .perform();
  await framesDrawn();
}

/**
 * On a drawing area with {@link padding}: the brush's circle shows over the
 * drawing, centred on the pointer to half a device pixel and as wide as the
 * brush draws there, and not over the padding, where the drawing does not
 * reach.
 */
async function checkBrushOnPadding(): Promise<void> {
  const { inside, over, height } = await browser.execute((sides) => {
    const canvas = document.querySelector(".inkline-editor .inkline-surface");
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("no surface");
    const rect = canvas.getBoundingClientRect();
    const middle = Math.round(rect.top + rect.height / 2);
    return {
      inside: { x: Math.round(rect.left + sides.left + 40), y: middle },
      over: { x: Math.round(rect.left + 1 + sides.left / 2), y: middle },
      height: Number.parseFloat(
        canvas.style.getPropertyValue("--inkline-surface-height"),
      ),
    };
  }, padding);
  await hoverAt(over);
  expect(await hasBrushCursor()).toBe(false);
  await hoverAt(inside);
  expect(await hasBrushCursor()).toBe(true);
  // From where the last move said the pointer was, which page zoom can put
  // between CSS pixels.
  const off = await browser.execute(() => {
    const cursor = document.querySelector(".inkline-brush-cursor");
    const moved: unknown = Reflect.get(window, "inklineTestMoved");
    if (cursor === null || !(moved instanceof PointerEvent)) {
      throw new Error("no brush bitmap or no move");
    }
    const rect = cursor.getBoundingClientRect();
    return (
      Math.max(
        Math.abs(rect.left + rect.width / 2 - moved.clientX),
        Math.abs(rect.top + rect.height / 2 - moved.clientY),
      ) * devicePixelRatio
    );
  });
  expect(off).toBeLessThanOrEqual(0.51);
  // A new editor's pen has the default width, drawn at the scale of the line
  // box's height.
  const { diameter } = await cursorImage();
  const drawn = defaultBrushWidth * (height / lineBox.height);
  expect(Math.abs(diameter - drawn)).toBeLessThan(0.3);
}

describe("Drawing under the pointer", function () {
  before(async function () {
    await loadModules();
  });
  beforeEach(async function () {
    await startOver();
  });
  afterEach(async function () {
    await setPageZoom(1);
    await restoreWindow();
  });

  for (const { zoom, zoomed, padded } of [
    { zoom: 1, zoomed: false, padded: false },
    { zoom: 1, zoomed: true, padded: false },
    { zoom: 1.25, zoomed: false, padded: false },
    { zoom: 1.25, zoomed: true, padded: false },
    { zoom: 1, zoomed: false, padded: true },
    { zoom: 1.25, zoomed: true, padded: true },
  ]) {
    const name = `${String(zoom * 100)}%${zoomed ? ", zoomed and fitted" : ""}${padded ? ", with padding" : ""}`;
    it(`shows ink under the pointer at every edge, at ${name}`, async function () {
      await setPageZoom(zoom);
      await insert();
      await prepare(padded);
      if (zoomed) {
        // Off the middle, moved along, then fitted, as #359 was found.
        await stroke([0.2, 0.5], [0.3, 0.5]);
        await browser.keys("z");
        await waitForStatus("Zoomed in");
        for (let step = 0; step < 3; step++) await browser.keys("ArrowRight");
        await browser
          .action("wheel")
          .scroll({ origin: await surface().getElement(), deltaY: 150 })
          .perform();
        await browser.keys(["Shift", "f"]);
      }
      await settledSurface();
      await checkEdges(
        `pointer-alignment-${String(zoom * 100)}${zoomed ? "-zoomed" : ""}${padded ? "-padded" : ""}`,
      );
      if (padded) await checkBrushOnPadding();
    });
  }

  // The layout puts the drawing area wherever it falls, and only some of
  // those places moved the ink: these put it between device pixels on
  // purpose, at whole and fractional page zoom.
  for (const zoom of [1, 1.25, 1.5]) {
    for (const placement of placements) {
      const where = `top ${String(placement.top)}, left ${String(placement.left)}, room ${String(placement.room)}`;
      it(`shows ink under the pointer at every edge, at ${String(zoom * 100)}%, between device pixels at ${where}`, async function () {
        await setPageZoom(zoom);
        await insert();
        await prepare(false);
        const placed = await place(placement);
        console.log(`placed at ${String(zoom)}:`, placed);
        // The area is where it was asked to be, or the case would no longer
        // test what it is for. The layout goes in 64ths of a pixel.
        for (const side of ["top", "left", "room"] as const) {
          const fraction = placed[side] - Math.floor(placed[side]);
          const want = placement[side] % 1;
          const off = Math.abs(fraction - want);
          expect({
            side,
            fraction,
            near: Math.min(off, 1 - off) <= 1 / 32,
          }).toEqual({ side, fraction, near: true });
        }
        await checkEdges(
          `pointer-alignment-${String(zoom * 100)}-between-${String(placement.top)}-${String(placement.left)}-${String(placement.room)}`,
        );
      });
    }
  }

  // Windows of every shape (#687): in both views, the drawing area is as large
  // as it gets in a wide one and a narrow one, smaller in a short one (#674,
  // #706), and at its smallest in the shortest, where the editor scrolls.
  for (const editor of ["quick", "full"] as const) {
    for (const [window, size] of [
      ["wide", "largest"],
      ["narrow", "largest"],
      ["short", "between"],
      ["too short", "smallest"],
    ] as const) {
      for (const view of ["usual", "magnified"] as const) {
        const zoomed = view === "magnified";
        it(`shows ink under the pointer at every edge, in the ${editor} editor in a ${window} window${zoomed ? ", zoomed" : ""}`, async function () {
          await openIn(editor);
          if (window === "wide") await setWindowSize({ width: 2400 });
          else if (window === "narrow")
            // The full editor shares the window with the file explorer.
            await setWindowSize({ width: editor === "quick" ? 720 : 900 });
          else
            await setWindowHeight(
              (window === "short" ? shorter : tooShort)[view],
            );
          if (zoomed) {
            await browser.keys("z");
            await waitForStatus("Zoomed in");
          }
          await settledSurface();
          await expectScale(view, size);
          if (size === "smallest") await scrollToDrawing();
          await checkEdges(
            `pointer-alignment-${editor}-${window.replace(" ", "-")}${zoomed ? "-zoomed" : ""}`,
          );
        });
      }
    }
  }

  // The scale that fits a short window, on screens of other densities.
  for (const ratio of [1.25, 1.5, 2]) {
    for (const [window, height, size] of [
      ["short", shorter.usual, "between"],
      ["too short", tooShort.usual, "smallest"],
    ] as const) {
      it(`shows ink under the pointer at every edge, at ${String(ratio * 100)}%, in the quick editor in a ${window} window`, async function () {
        await setPageZoom(ratio);
        await openIn("quick");
        await setWindowHeight(ratio * height);
        await settledSurface();
        await expectScale("usual", size);
        if (size === "smallest") await scrollToDrawing();
        await checkEdges(
          `pointer-alignment-${String(ratio * 100)}-quick-${window.replace(" ", "-")}`,
        );
      });
    }
  }

  it("shows ink under the pointer at every edge, in a full editor stacked over a note", async function () {
    await createSymbol("one.ink.png");
    await openFullEditor("one.ink.png");
    await splitBelow();
    await showNote("Editor.md");
    await prepare(false);
    await settledSurface();
    await checkEdges("pointer-alignment-100-full-stacked");
  });

  // At 100%, on a drawing area whose corner and width are whole CSS pixels,
  // the pointer is mapped as it was before the content box was made whole
  // device pixels: from the box's corner, at the scale of its width, which
  // offsetWidth then gave exactly. This proves that case only. Elsewhere, as
  // at another page zoom, the old width was rounded to a whole CSS pixel and
  // the corner was not rounded, so new strokes can be recorded differently.
  it("records strokes where it did, on a drawing area on whole pixels", async function () {
    await insert();
    await prepare(false);
    await place({ top: 0, left: 0, room: narrowing });
    const before = (await storedDrafts())[0]?.strokes.length ?? 0;
    const presses = [
      await stroke([0.3, 0.1], [0.7, 0.1]),
      await stroke([0.9, 0.3], [0.9, 0.7]),
      await stroke([0.15, 0.85], [0.6, 0.4]),
    ];
    const box = await browser.execute(() => {
      const canvas = document.querySelector(".inkline-editor .inkline-surface");
      if (!(canvas instanceof HTMLCanvasElement)) throw new Error("no surface");
      const style = getComputedStyle(canvas);
      const side = (name: string): number =>
        Number.parseFloat(style.getPropertyValue(`border-${name}-width`)) +
        Number.parseFloat(style.getPropertyValue(`padding-${name}`));
      const rect = canvas.getBoundingClientRect();
      return {
        left: rect.left + side("left"),
        top: rect.top + side("top"),
        width: rect.width - side("left") - side("right"),
        ratio: devicePixelRatio,
      };
    });
    expect(box.ratio).toBe(1);
    expect([box.left, box.top, box.width].every(Number.isInteger)).toBe(true);
    const { scale } = await areaShown();
    const start = Math.round(newCenter - box.width / scale / 2);
    const recorded = (await storedDrafts())[0]?.strokes.slice(before) ?? [];
    expect(recorded.map((drawn) => drawn.points.slice(0, 2))).toEqual(
      presses.map(({ down }) => [
        toUnits((down.x - box.left) / scale + start),
        toUnits((down.y - box.top) / scale),
      ]),
    );
  });
});

/** Opens the quick editor for a new symbol, or the full editor for a small one. */
async function openIn(editor: "quick" | "full"): Promise<void> {
  if (editor === "quick") {
    await insert();
  } else {
    await createSymbol("one.ink.png");
    await openFullEditor("one.ink.png");
  }
  await prepare(false);
  await settledSurface();
}

/**
 * Draws a stroke near each edge of the drawing area, saves a screenshot as
 * `name`, and checks that each stroke's ink shows under the pointer, and
 * that the browser paints the bitmap one pixel to a device pixel.
 */
async function checkEdges(name: string): Promise<void> {
  const strokes = {
    top: { pressed: await stroke([0.3, 0.1], [0.7, 0.1]), across: true },
    bottom: {
      pressed: await stroke([0.3, 0.9], [0.7, 0.9]),
      across: true,
    },
    left: {
      pressed: await stroke([0.1, 0.3], [0.1, 0.7]),
      across: false,
    },
    right: {
      pressed: await stroke([0.9, 0.3], [0.9, 0.7]),
      across: false,
    },
  };
  // The brush circle shows over the surface where the pointer is.
  await browser
    .action("pointer", { parameters: { pointerType: "mouse" } })
    .move({ x: 5, y: 5 })
    .perform();
  await framesDrawn();
  const png = await browser.takeScreenshot();
  await saveScreenshotData(name, png);
  const errors: Record<string, number> = {};
  for (const [edge, { pressed, across }] of Object.entries(strokes)) {
    const pointer = across ? pressed.down.y : pressed.down.x;
    errors[edge] = (await inkMiddle(png, pressed, across)) - pointer;
  }
  console.log(`${name}:`, errors, await boxes());
  // Each edge with its error, so that a failure says which and by how much.
  for (const [edge, error] of Object.entries(errors)) {
    expect({ edge, error, within: Math.abs(error) <= tolerance }).toEqual({
      edge,
      error,
      within: true,
    });
  }
  // The content box, which the browser draws the bitmap into, is as many
  // device pixels across and down as the bitmap, so that the browser neither
  // stretches nor squashes it, and as tall as the line box it shows to half
  // a device pixel: the border no longer takes its height (#359).
  const { content, bitmap, lineBox: shown, ratio } = await boxes();
  expect(Math.abs(content.width - bitmap.width)).toBeLessThan(0.02);
  expect(Math.abs(content.height - bitmap.height)).toBeLessThan(0.02);
  expect(Math.abs(content.height - shown * ratio)).toBeLessThanOrEqual(0.52);
}
