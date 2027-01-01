import { browser, expect } from "@wdio/globals";
import { brushWidths, defaultBrushWidth } from "../../../src/editor/brushes.ts";
import {
  buttonIcons,
  moveHint,
  pictureHints,
  type ButtonLabels,
} from "../../../src/editor/control-table.ts";
import { loadModules } from "../support/browser.ts";
import { setPageZoom } from "../support/cursor.ts";
import {
  brushSize,
  chooseBrushSize,
  editFile,
  insert,
} from "../support/editing.ts";
import {
  chooseTool,
  draw,
  settledSurface,
  surface,
  toggleErase,
  waitForEditor,
  waitForStatus,
} from "../support/editor.ts";
import { warmUpPointer } from "../support/hover.ts";
import { closeEditor } from "../support/menus.ts";
import { openAtMarker } from "../support/notes.ts";
import {
  openFullEditor,
  restoreWindow,
  setWindowSize,
} from "../support/room.ts";
import { saveScreenshot } from "../support/screenshots.ts";
import { setSetting } from "../support/settings.ts";
import { startOver } from "../support/start-over.ts";
import { framesDrawn } from "../support/waits.ts";
import {
  pastePicture,
  pictureHint,
  waitForPicture,
} from "../support/tracing.ts";
import { createSymbol } from "../support/vault-files.ts";

/** One of the editor's buttons, as it is shown and named. */
interface Shown {
  readonly id: string;
  /** Its accessible name, which Obsidian also shows as its tooltip. */
  readonly label: string;
  /** Its visible text, without the icon. */
  readonly text: string;
  /** Whether it shows at all: the tool chosen shows its own. */
  readonly displayed: boolean;
  /** Whether it has an icon, shown or not. */
  readonly hasIcon: boolean;
  /** Whether it shows an icon: drawn, visible, and stroked. */
  readonly icon: boolean;
  /** The colour of the icon's stroke, which should be the button's own. */
  readonly iconColour: string | undefined;
  readonly colour: string;
  readonly background: string;
  /** Its outline's style, which shows a pressed button or the tool chosen. */
  readonly outline: string;
  /** Its place, relative to the editor's content. */
  readonly left: number;
  readonly right: number;
  readonly top: number;
}

/** How the tooltips name the key that Obsidian calls Mod (#673). */
const ctrl = process.platform === "darwin" ? "Cmd" : "Ctrl";

/**
 * Every button's accessible name, which Obsidian also shows as its tooltip,
 * the same whatever the buttons show: its text, any description, and its
 * shortcut. Written out, so that a name that changes, or one that the choice
 * of what buttons show changes, fails.
 */
const usual: Readonly<Record<string, string>> = {
  readings: "Readings and translations",
  help: "Help (?)",
  undo: `Undo (${ctrl}+Z)`,
  redo: `Redo (${ctrl}+Shift+Z)`,
  clear: `Clear (${ctrl}+Delete)`,
  copy: "Copy from: start from a copy of another ink (C)",
  guides: "Guides (Shift+G)",
  grid: "Grid: show a grid of dots as a guide, for Snap to put points on (G)",
  snap: "Snap: place stroke ends, shape corners, and path points and handles on the nearest grid dot. Move and Move picture use whole grid cells (S)",
  "flat-ends":
    "Flat ends: cut steep stroke ends flat against a grid row. Works with Grid and Snap on in Draw, Erase, and Path (F)",
  zoom: "Zoom: magnify the drawing up to twice its usual scale and double the grid density (Z)",
  fit: "Fit: center the drawing in the view (Shift+F)",
  save: `Save (${ctrl}+Enter)`,
  next: `Next: save this ink, then start a new one (${ctrl}+Shift+Enter)`,
  move: "Move: drag the whole drawing or move it with the arrow buttons or keys. With Snap on, move it by whole grid cells (V)",
  draw: "Draw: add ink freehand (D)",
  erase: "Erase: take ink away freehand (E)",
  ellipse:
    "Ellipse: drag across a box to draw an ellipse; hold Shift for a circle (O)",
  rectangle:
    "Rectangle: drag from corner to corner to draw a rectangle; hold Shift for a square (R)",
  polygon:
    "Polygon: click each corner of a shape with straight sides; click the first corner again to close it, or the last to end it (L)",
  path: "Path: place a curve by its points: click for a corner, or drag for a smooth point and its handles; drag a point or a handle's end to move it; click the first point to close the path, or the last to end it, and Finish path applies it to the drawing (P)",
  trace:
    "Trace: choose a picture to trace over, move and scale it, or make ink of it (T)",
  "move-up":
    "Up: move the drawing up one pixel or, with Snap on, one grid cell (↑)",
  "move-down":
    "Down: move the drawing down one pixel or, with Snap on, one grid cell (↓)",
  "move-left":
    "Left: move the drawing left one pixel or, with Snap on, one grid cell (←)",
  "move-right":
    "Right: move the drawing right one pixel or, with Snap on, one grid cell (→)",
  erasing:
    "Toggle erase: while on, this shape takes ink away rather than adding it; each shape keeps its own (Shift+E)",
  fill: "Toggle fill: while on, this shape is drawn solid: an ellipse, a rectangle, and a polygon or path closed on its first point; each shape keeps its own, and it doesn't fill what is already drawn (Shift+B)",
  "fill-only":
    "Fill only: while on, Toggle fill draws just the inside of this shape, exactly within its points or its box, with no line along them, whatever the Size. Works with Toggle fill on; each shape keeps its own (Shift+O)",
  finish:
    "Finish path: apply the path to the drawing, whether it has ended or is still being placed; Enter first ends a path being placed, for adjusting (Enter)",
  choose: "Choose picture…: open a picture file to trace over",
  "move-picture":
    "Move picture: drag the picture, or move it with the arrows in the row below or the arrow keys, by whole grid cells with Snap on; the wheel scales it about its middle (M)",
  "picture-larger":
    "Scale up: make the picture a step larger, about its middle (+)",
  "picture-smaller":
    "Scale down: make the picture a step smaller, about its middle (-)",
  ink: "Make ink: convert the picture's marks into editable ink in the drawing (I)",
  remove: "Remove picture",
  "picture-up":
    "Up: move the picture up one pixel or, with Snap on, one grid cell (↑)",
  "picture-down":
    "Down: move the picture down one pixel or, with Snap on, one grid cell (↓)",
  "picture-left":
    "Left: move the picture left one pixel or, with Snap on, one grid cell (←)",
  "picture-right":
    "Right: move the picture right one pixel or, with Snap on, one grid cell (→)",
  light:
    "Light ink: pick out light marks on a darker or transparent background",
  apply: "Apply",
  cancel: "Cancel",
};

/** The tools, in the column's order. */
const tools = [
  "move",
  "draw",
  "erase",
  "ellipse",
  "rectangle",
  "polygon",
  "path",
  "trace",
] as const;

/**
 * Chooses `buttonLabels` for the setting, as its dropdown in Inkline's
 * settings does: Obsidian hands a person's choice there to the tab's
 * `setControlValue`. A new editor takes it from then on.
 */
async function storeLabels(buttonLabels: ButtonLabels): Promise<void> {
  await setSetting("buttonLabels", buttonLabels);
}

async function openEditor(): Promise<void> {
  await openAtMarker("Editor.md", "HERE");
  await browser.executeObsidianCommand("inkline:insert-symbol");
  await waitForEditor();
}

/** Every button the editor has, those the tool chosen hides included. */
async function shownButtons(): Promise<Shown[]> {
  return browser.execute(() => {
    const editor = activeDocument.querySelector(".inkline-editor");
    const content = editor?.querySelector(".modal-content");
    if (!editor || !content) throw new Error("no editor");
    const box = content.getBoundingClientRect();
    return [...editor.querySelectorAll("[data-inkline-button]")].map(
      (button) => {
        if (!button.instanceOf(HTMLElement)) {
          throw new Error("not an element");
        }
        const svg = button.querySelector(".inkline-button-icon svg");
        const drawn = svg?.getBoundingClientRect();
        // The icon's first shape, whose stroke is what shows.
        const shape = svg?.querySelector("path, circle, rect, line, polyline");
        const style = svg ? getComputedStyle(svg) : undefined;
        const stroke = shape ? getComputedStyle(shape) : undefined;
        const rect = button.getBoundingClientRect();
        return {
          id: button.dataset.inklineButton ?? "",
          label: button.getAttribute("aria-label") ?? "",
          text: button.textContent.trim(),
          displayed: button.getClientRects().length > 0,
          hasIcon: svg !== null,
          icon:
            drawn !== undefined &&
            drawn.width > 0 &&
            drawn.height > 0 &&
            style?.visibility === "visible" &&
            Number(style.opacity) > 0 &&
            stroke !== undefined &&
            Number.parseFloat(stroke.strokeWidth) > 0,
          // The colour the icon is drawn in, which a transparent stroke
          // would leave different from the button's.
          iconColour: stroke?.stroke,
          colour: getComputedStyle(button).color,
          background: getComputedStyle(button).backgroundColor,
          outline: getComputedStyle(button).outlineStyle,
          left: rect.left - box.left,
          right: rect.right - box.left,
          top: rect.top - box.top,
        };
      },
    );
  });
}

/** Each button's accessible name, by its id. */
function labels(buttons: Shown[]): Record<string, string> {
  return Object.fromEntries(buttons.map((button) => [button.id, button.label]));
}

/** A box, relative to the viewport. */
interface Edges {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** A box's size. */
interface Size {
  readonly width: number;
  readonly height: number;
}

/** The general controls' groups, in the order the page has them. */
async function generalGroups(): Promise<
  { readonly name: string; readonly box: Edges }[]
> {
  return browser.execute(() =>
    [
      ...activeDocument.querySelectorAll(
        ".inkline-editor .inkline-controls > .inkline-group",
      ),
    ].map((group) => {
      const { left, right, top, bottom } = group.getBoundingClientRect();
      return {
        name: group.getAttribute("data-inkline-group") ?? "",
        box: { left, right, top, bottom },
      };
    }),
  );
}

/** Where `selector`'s element is, in the editor. */
async function edgesOf(selector: string): Promise<Edges> {
  return browser.execute((wanted) => {
    const element = activeDocument.querySelector(`.inkline-editor ${wanted}`);
    if (element === null) throw new Error(`no ${wanted}`);
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return { left, right, top, bottom };
  }, selector);
}

/** The space between the header's buttons: Obsidian's `--size-4-2`. */
const gap = 8;

/** How a header button looks, which Help and the close button share. */
interface Look {
  readonly background: string;
  readonly shadow: string;
  readonly radius: string;
  readonly colour: string;
}

/**
 * The header's buttons, the editor's margins, and the size field, as laid
 * out now: Help, Obsidian's close button, Readings and translations, and
 * Undo for a button's usual size; the margin inside the editor's border at
 * its start, its end, and its top; and the size field's alignment, the room
 * inside it for text, and the width of the widest width on the scale in its
 * font.
 */
async function headerLayout(): Promise<{
  readonly help: {
    readonly box: Edges & Size;
    readonly look: Look;
    readonly icon: number;
  };
  readonly close: {
    readonly box: Edges & Size;
    readonly look: Look;
    readonly icon: number;
  };
  readonly save: {
    readonly box: Edges & Size;
    readonly icon: number | null;
  };
  readonly next: {
    readonly box: Edges & Size;
    readonly icon: number | null;
  } | null;
  readonly toggle: Size & { readonly font: string };
  readonly undo: Size & { readonly font: string };
  readonly content: Edges;
  readonly margins: {
    readonly start: number;
    readonly end: number;
    readonly top: number;
  };
  readonly size: {
    readonly align: string;
    readonly room: number;
    readonly widest: number;
  };
}> {
  return browser.execute((widths) => {
    const editor = activeDocument.querySelector(".inkline-editor");
    if (editor?.instanceOf(HTMLElement) !== true) throw new Error("no editor");
    const part = (selector: string): HTMLElement => {
      const found = editor.querySelector(selector);
      if (found?.instanceOf(HTMLElement) !== true) {
        throw new Error(`no ${selector}`);
      }
      return found;
    };
    const box = (element: Element) => {
      const { left, right, top, bottom, width, height } =
        element.getBoundingClientRect();
      return { left, right, top, bottom, width, height };
    };
    const button = (element: HTMLElement) => {
      const style = getComputedStyle(element);
      const icon = element.querySelector("svg");
      if (icon === null) throw new Error("no icon");
      return {
        box: box(element),
        look: {
          background: style.backgroundColor,
          shadow: style.boxShadow,
          radius: style.borderRadius,
          colour: style.color,
        },
        icon: icon.getBoundingClientRect().width,
      };
    };
    const action = (element: HTMLElement) => ({
      box: box(element),
      icon: element.querySelector("svg")?.getBoundingClientRect().width ?? null,
    });
    const sized = (element: HTMLElement) => ({
      ...box(element),
      font: getComputedStyle(element).fontSize,
    });
    const content = box(part(".modal-content"));
    const header = box(part(".modal-header"));
    const nextEl = editor.querySelector('[data-inkline-button="next"]');
    const outer = box(editor);
    const border = getComputedStyle(editor);
    const field = part(".inkline-size-field");
    const fieldStyle = getComputedStyle(field);
    // The widest width on the scale, as the field's font lays it out.
    const probe = activeDocument.createElement("span");
    for (const property of [
      "font-family",
      "font-size",
      "font-weight",
      "font-style",
      "font-variant-numeric",
      "letter-spacing",
    ]) {
      probe.style.setProperty(property, fieldStyle.getPropertyValue(property));
    }
    probe.style.position = "absolute";
    probe.style.whiteSpace = "pre";
    activeDocument.body.append(probe);
    const widest = Math.max(
      ...widths.map((width) => {
        probe.textContent = String(width);
        return probe.getBoundingClientRect().width;
      }),
    );
    probe.remove();
    return {
      help: button(part('[data-inkline-button="help"]')),
      close: button(part(":scope > .modal-header-button")),
      save: action(part('[data-inkline-button="save"]')),
      next: nextEl?.instanceOf(HTMLElement) === true ? action(nextEl) : null,
      toggle: sized(part(".inkline-text-toggle")),
      undo: sized(part('[data-inkline-button="undo"]')),
      content,
      margins: {
        start:
          content.left - outer.left - Number.parseFloat(border.borderLeftWidth),
        end:
          outer.right -
          content.right -
          Number.parseFloat(border.borderRightWidth),
        top: header.top - outer.top - Number.parseFloat(border.borderTopWidth),
      },
      size: {
        align: fieldStyle.textAlign,
        room:
          field.getBoundingClientRect().width -
          ["Left", "Right"].reduce(
            (sum, side) =>
              sum +
              Number.parseFloat(
                fieldStyle.getPropertyValue(`padding-${side}`),
              ) +
              Number.parseFloat(
                fieldStyle.getPropertyValue(`border-${side}-width`),
              ),
            0,
          ),
        widest,
      },
    };
  }, brushWidths);
}

/** How Help or the close button looks once it stops changing. */
async function settledLook(which: "help" | "close"): Promise<Look> {
  let last = "";
  let look: Look | undefined;
  await browser.waitUntil(
    async () => {
      look = (await headerLayout())[which].look;
      const now = JSON.stringify(look);
      const settled = now === last;
      last = now;
      return settled;
    },
    { interval: 150, timeoutMsg: `${which} kept changing` },
  );
  if (look === undefined) throw new Error("no look");
  return look;
}

/**
 * The settings row as it shows: the tool's name that starts it, whether the
 * brush size shows, and the buttons it shows, in order.
 */
async function settingsRow(): Promise<{
  readonly name: string;
  readonly named: boolean;
  readonly size: boolean;
  readonly buttons: readonly string[];
}> {
  return browser.execute(() => {
    const row = activeDocument.querySelector(
      ".inkline-editor .inkline-tool-settings",
    );
    const name = row?.querySelector(".inkline-tool-name");
    const size = row?.querySelector(".inkline-size");
    if (!row || !name || !size) throw new Error("no settings row");
    return {
      name: name.textContent,
      // The row is a group that its name names.
      named:
        row.getAttribute("role") === "group" &&
        row.getAttribute("aria-labelledby") === name.id,
      size: size.getClientRects().length > 0,
      buttons: [...row.querySelectorAll("[data-inkline-button]")]
        .filter((button) => button.getClientRects().length > 0)
        .map((button) => button.getAttribute("data-inkline-button") ?? ""),
    };
  });
}

/** A pressed button's text and background colours, as sRGB from 0 to 255. */
interface Pressed {
  readonly id: string;
  readonly text: readonly number[];
  readonly background: readonly number[];
  /** Obsidian's accent, which the background is mixed from. */
  readonly accent: readonly number[];
}

/** The pressed buttons' colours, resolved by drawing each on a canvas. */
async function pressedColours(): Promise<Pressed[]> {
  return browser.execute(() => {
    const context = new OffscreenCanvas(1, 1).getContext("2d", {
      willReadFrequently: true,
    });
    if (context === null) throw new Error("no context");
    const rgb = (css: string): number[] => {
      context.clearRect(0, 0, 1, 1);
      // A canvas keeps its last colour when given one it cannot read.
      const unread = "#010203";
      context.fillStyle = unread;
      context.fillStyle = css;
      if (context.fillStyle === unread) throw new Error(`unread ${css}`);
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    };
    return [
      ...activeDocument.querySelectorAll(
        '.inkline-editor button[aria-pressed="true"]',
      ),
    ].map((button) => {
      const style = getComputedStyle(button);
      return {
        id: button.getAttribute("data-inkline-button") ?? "",
        text: rgb(style.color),
        background: rgb(style.backgroundColor),
        accent: rgb(style.getPropertyValue("--interactive-accent").trim()),
      };
    });
  });
}

/** WCAG 2.2's contrast ratio between two sRGB colours. */
function contrast(a: readonly number[], b: readonly number[]): number {
  const luminance = (colour: readonly number[]): number => {
    const [r = 0, g = 0, bl = 0] = colour.map((value) => {
      const c = value / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

/** Sets Obsidian's accent colour, or its default with an empty one. */
async function setAccent(colour: string): Promise<void> {
  await browser.executeObsidian(({ app }, accent) => {
    const appearance = app as unknown as {
      vault: { setConfig(key: string, value: string): void };
      updateAccentColor(): void;
    };
    appearance.vault.setConfig("accentColor", accent);
    appearance.updateAccentColor();
  }, colour);
}

/**
 * Shows Obsidian's tooltip over the button `id`, and waits for `text`; with
 * `screenshot`, saves the window under that name while it shows.
 */
async function tooltip(
  id: string,
  text: string,
  screenshot?: string,
): Promise<void> {
  const button = await browser.$(`[data-inkline-button="${id}"]`).getElement();
  let step = 0;
  await browser.waitUntil(
    async () => {
      // Obsidian shows a mouse no tooltip until it has seen it move twice
      // (#270), so each look moves it again, within the button.
      step++;
      await browser
        .action("pointer", { parameters: { pointerType: "mouse" } })
        .move({ origin: button, x: step % 2 === 0 ? -2 : 2, y: 0 })
        .perform();
      return (
        (await browser.execute(
          () => document.querySelector(".tooltip")?.textContent ?? "",
        )) === text
      );
    },
    { timeoutMsg: `no tooltip "${text}"` },
  );
  if (screenshot !== undefined) await saveScreenshot(screenshot);
  await surface().moveTo();
}

describe("The editor", function () {
  before(async function () {
    await loadModules();
  });

  beforeEach(async function () {
    await startOver();
    await warmUpPointer();
  });

  it("names each button with its text and shortcut, shows that on hover, and marks the tool chosen", async function () {
    await insert();
    const state = await browser.execute(() => {
      const button = (id: string): HTMLElement | null =>
        document.querySelector(`[data-inkline-button="${id}"]`);
      return {
        draw: button("draw")?.getAttribute("aria-pressed"),
        erase: button("erase")?.getAttribute("aria-pressed"),
        undo: button("undo")?.hasAttribute("disabled"),
        focused: document.activeElement?.classList.contains("inkline-surface"),
      };
    });
    expect(state).toEqual({
      draw: "true",
      erase: "false",
      undo: true,
      focused: true,
    });
    const buttons = await shownButtons();
    expect(buttons.length).toBeGreaterThan(10);
    for (const { text, label } of buttons) {
      expect(label.toLowerCase()).toContain(text.toLowerCase());
    }
    // A button's name is its tooltip, which Obsidian shows from it: with a
    // description, a label of its own, or neither, and the shortcut after.
    expect(labels(buttons)).toEqual(usual);
    await tooltip("copy", usual.copy ?? "");
    await tooltip("draw", usual.draw ?? "");
    // A tool with no key of its own.
    await tooltip("trace", usual.trace ?? "");
    // Ctrl, or Cmd on macOS, where Obsidian says Mod (#673).
    await tooltip("save", usual.save ?? "", "tooltip-save");
    // Save is the one to press; Next saves too, but is not marked so.
    expect(
      await browser.$('[data-inkline-button="save"]').getAttribute("class"),
    ).toContain("mod-cta");
    expect(
      await browser.$('[data-inkline-button="next"]').getAttribute("class"),
    ).not.toContain("mod-cta");
    // One tool is chosen at a time.
    await browser.keys(["e"]);
    const erase = browser.$('[data-inkline-button="erase"]');
    await browser.waitUntil(
      async () => (await erase.getAttribute("aria-pressed")) === "true",
    );
    expect(
      await browser
        .$('[data-inkline-button="draw"]')
        .getAttribute("aria-pressed"),
    ).toBe("false");
  });

  // What each button shows is buttonStates's to say, which
  // control-table.test.ts checks in full; this checks that the editor shows
  // it, as the keys and a click change what it holds, and what the keys of
  // switches that are off say instead.
  it("shows each switch's state on its button as it changes, and says why one is off", async function () {
    await insert();
    /**
     * Each button's `aria-pressed`, or "-", and whether it is on or off;
     * "hidden" for one the tool chosen does not show, and "missing" for a
     * button the editor does not have.
     */
    const shown = (ids: readonly string[]): Promise<Record<string, string>> =>
      browser.execute(
        (ids: readonly string[]) =>
          Object.fromEntries(
            ids.map((id) => {
              const button = document.querySelector(
                `[data-inkline-button="${id}"]`,
              );
              if (button === null) return [id, "missing"];
              if (button.getClientRects().length === 0) return [id, "hidden"];
              const pressed = button.getAttribute("aria-pressed") ?? "-";
              const off = button.hasAttribute("disabled");
              return [id, `${pressed} ${off ? "off" : "on"}`];
            }),
          ),
        ids,
      );
    /** Waits for the buttons named to show what `states` says of each. */
    const showing = async (states: Record<string, string>): Promise<void> => {
      let last: Record<string, string> = {};
      await browser.waitUntil(
        async () => {
          last = await shown(Object.keys(states));
          return Object.entries(states).every(
            ([id, state]) => last[id] === state,
          );
        },
        { timeoutMsg: `buttons show ${JSON.stringify(last)}` },
      );
    };
    // A new editor's: Draw, with no grid and no picture, and nothing of the
    // other tools' rows.
    await showing({
      move: "false on",
      draw: "true on",
      erase: "false on",
      ellipse: "false on",
      rectangle: "false on",
      polygon: "false on",
      path: "false on",
      trace: "false on",
      "move-up": "hidden",
      erasing: "hidden",
      fill: "hidden",
      "fill-only": "hidden",
      finish: "hidden",
      choose: "hidden",
      "move-picture": "hidden",
      ink: "hidden",
      remove: "hidden",
      grid: "false on",
      snap: "false off",
      "flat-ends": "false off",
      undo: "- off",
      redo: "- off",
      save: "- on",
    });
    // The key of a switch that is off, or not the tool's, says why, and
    // changes nothing.
    await browser.keys(["Shift", "b"]);
    await waitForStatus(
      "Toggle fill is for Ellipse, Rectangle, Polygon, and Path; choose one first",
    );
    await browser.keys("f");
    await waitForStatus(
      "Flat ends is for freehand strokes and paths on the grid",
    );
    await browser.keys("s");
    await waitForStatus("Snap puts points on the grid; turn on Grid first");
    await showing({
      fill: "hidden",
      snap: "false off",
      "flat-ends": "false off",
    });
    // A shape shows its own toggles, which its buttons switch.
    await browser.keys("o");
    await showing({
      draw: "false on",
      ellipse: "true on",
      erasing: "false on",
      fill: "false on",
      "fill-only": "false off",
      finish: "hidden",
    });
    await browser.$('[data-inkline-button="fill"]').click();
    await toggleErase();
    await showing({
      fill: "true on",
      "fill-only": "false on",
      erasing: "true on",
    });
    await browser.$('[data-inkline-button="fill-only"]').click();
    await showing({ fill: "true on", "fill-only": "true on" });
    // Each shape keeps its own.
    await browser.keys("l");
    await showing({
      ellipse: "false on",
      polygon: "true on",
      erasing: "false on",
      fill: "false on",
      "fill-only": "false off",
    });
    await browser.keys("o");
    await showing({
      ellipse: "true on",
      erasing: "true on",
      fill: "true on",
      "fill-only": "true on",
    });
    // The grid turns Snap on, and Snap Flat ends, for freehand strokes and
    // paths alone.
    await browser.keys("g");
    await showing({
      grid: "true on",
      snap: "false on",
      "flat-ends": "false off",
    });
    await browser.keys("s");
    await showing({ snap: "true on", "flat-ends": "false off" });
    await browser.keys("d");
    await showing({
      draw: "true on",
      erasing: "hidden",
      fill: "hidden",
      "flat-ends": "false on",
    });
    await browser.keys("f");
    await showing({ "flat-ends": "true on" });
    await browser.keys("l");
    await showing({ polygon: "true on", "flat-ends": "false off" });
    // A path keeps it, as it cuts a path's ends as it cuts a freehand one's,
    // and shows Finish path.
    await browser.keys("p");
    await showing({
      polygon: "false on",
      path: "true on",
      "flat-ends": "true on",
      finish: "- off",
    });
    // Trace's row, with nothing to move, scale, make ink of, or remove.
    await chooseTool("trace");
    await showing({
      finish: "hidden",
      choose: "- on",
      "move-picture": "false off",
      "picture-larger": "- off",
      "picture-smaller": "- off",
      ink: "false off",
      remove: "- off",
    });
    // Move's row, with nothing to move.
    await chooseTool("move");
    await showing({
      choose: "hidden",
      "move-up": "- off",
      "move-down": "- off",
      "move-left": "- off",
      "move-right": "- off",
    });
  });

  it("shows the tool chosen's own settings row, named for it, beside the tool column", async function () {
    await insert();
    // The column: each tool below the one before, at the drawing's start.
    const column = await shownButtons();
    const placed = tools.map((tool) => column.find(({ id }) => id === tool));
    for (const [index, button] of placed.entries()) {
      expect(button?.displayed).toBe(true);
      const before = placed[index - 1];
      if (before !== undefined) {
        expect(button?.top).toBeGreaterThan(before.top);
        expect(button?.left).toBeCloseTo(before.left, 0);
      }
    }
    expect((await edgesOf(".inkline-tools")).right).toBeLessThanOrEqual(
      (await edgesOf(".inkline-main")).left,
    );
    const rows: Record<string, unknown> = {};
    const hints: Record<string, string> = {};
    for (const tool of tools) {
      await chooseTool(tool);
      rows[tool] = await settingsRow();
      hints[tool] = await pictureHint();
      await saveScreenshot(
        `buttons-row-${tool}`,
        browser.$(".inkline-editor .inkline-tool-settings"),
      );
    }
    expect(rows).toEqual({
      move: {
        name: "Move:",
        named: true,
        size: false,
        buttons: ["move-up", "move-down", "move-left", "move-right"],
      },
      draw: { name: "Draw:", named: true, size: true, buttons: [] },
      erase: { name: "Erase:", named: true, size: true, buttons: [] },
      ellipse: {
        name: "Ellipse:",
        named: true,
        size: true,
        buttons: ["erasing", "fill", "fill-only"],
      },
      rectangle: {
        name: "Rectangle:",
        named: true,
        size: true,
        buttons: ["erasing", "fill", "fill-only"],
      },
      polygon: {
        name: "Polygon:",
        named: true,
        size: true,
        buttons: ["erasing", "fill", "fill-only"],
      },
      path: {
        name: "Path:",
        named: true,
        size: true,
        buttons: ["erasing", "fill", "fill-only", "finish"],
      },
      trace: {
        name: "Trace:",
        named: true,
        size: false,
        buttons: [
          "choose",
          "move-picture",
          "picture-larger",
          "picture-smaller",
          "ink",
          "remove",
        ],
      },
    });
    // The hint says what Move and Trace are for; the others need none.
    expect(hints).toEqual({
      move: moveHint,
      draw: "",
      erase: "",
      ellipse: "",
      rectangle: "",
      polygon: "",
      path: "",
      trace: pictureHints.none,
    });
  });

  it("shows the size of the brush that the tool chosen draws with, in its list and on its slider", async function () {
    await insert();
    /** The slider's value, as the width's position on the scale. */
    const slider = async (): Promise<string> =>
      browser.$(".inkline-editor .inkline-size input[type=range]").getValue();
    // The tools share one size, as Shared brush size is on by default;
    // brush-size.e2e.ts tests each keeping its own.
    const start = brushWidths.indexOf(defaultBrushWidth);
    const next = String(brushWidths[start + 1]);
    await chooseBrushSize("24");
    expect(await slider()).toBe("12");
    await chooseTool("erase");
    expect(await brushSize()).toBe("24");
    expect(await slider()).toBe("12");
    await chooseTool("ellipse");
    await toggleErase();
    expect(await brushSize()).toBe("24");
    await chooseBrushSize(String(defaultBrushWidth));
    expect(await slider()).toBe(String(start));
    // The slider sets it too, by the keyboard, and the list follows it.
    await browser.execute(() => {
      const range = activeDocument.querySelector(
        ".inkline-editor .inkline-size input[type=range]",
      );
      if (range?.instanceOf(HTMLElement) !== true) throw new Error("none");
      range.focus();
    });
    // A step along the slider is a step along the scale, a drawing pixel here.
    await browser.keys(["ArrowRight"]);
    await browser.waitUntil(async () => (await brushSize()) === next);
    expect(
      await browser
        .$(".inkline-editor .inkline-size input[type=range]")
        .getAttribute("aria-valuetext"),
    ).toBe(next);
    await chooseTool("erase");
    expect(await brushSize()).toBe(next);
    await chooseTool("draw");
    expect(await brushSize()).toBe(next);
    // − and + step it along the scale. The focus is on the slider, which
    // keeps only the arrow keys.
    await browser.keys(["-"]);
    await browser.waitUntil(
      async () => (await brushSize()) === String(defaultBrushWidth),
    );
    await browser.keys(["+"]);
    await browser.waitUntil(async () => (await brushSize()) === next);
    // Move draws nothing, so has no size, and the brush's keys say so.
    await chooseTool("move");
    await browser.keys(["-"]);
    await waitForStatus(
      "Brush sizes are for Draw, Erase, and the shapes; choose one first",
    );
    await chooseTool("draw");
    expect(await brushSize()).toBe(next);
  });

  it("shows Trace's rows: the picture's own, and Make ink's while it is open", async function () {
    await insert();
    await pastePicture("red", 40);
    await waitForStatus("Tracing over the picture");
    const placed = await waitForPicture((box) => box !== undefined);
    if (placed === undefined) throw new Error("no picture");
    const width = (box: Edges | undefined): number =>
      box === undefined ? 0 : box.right - box.left;
    // Pasting leaves the tool as it was; the picture shows in every tool.
    expect(
      await browser
        .$('[data-inkline-button="draw"]')
        .getAttribute("aria-pressed"),
    ).toBe("true");
    await chooseTool("trace");
    expect(await pictureHint()).toBe(pictureHints.tracing);
    for (const id of [
      "move-picture",
      "picture-larger",
      "picture-smaller",
      "ink",
      "remove",
    ]) {
      expect(await browser.$(`[data-inkline-button="${id}"]`).isEnabled()).toBe(
        true,
      );
    }
    // Scale up and Scale down, and their keys, work in Trace without Move
    // picture.
    await browser.$('[data-inkline-button="picture-larger"]').click();
    const larger = await waitForPicture(
      (box) => width(box) > width(placed) + 1,
    );
    await browser.keys(["-"]);
    await waitForPicture((box) => width(box) < width(larger) - 1);
    await browser.keys(["-"]);
    const smaller = await waitForPicture(
      (box) => width(box) < width(placed) - 1,
    );
    // Outside Trace, + chooses nothing and scales nothing.
    await chooseTool("draw");
    await browser.keys(["+"]);
    await browser.pause(200);
    expect(width(await waitForPicture(() => true))).toBeCloseTo(
      width(smaller),
      0,
    );
    // Move picture, by its key, chooses Trace, and leaving Trace stops it.
    await browser.keys(["m"]);
    const movePicture = browser.$('[data-inkline-button="move-picture"]');
    await browser.waitUntil(
      async () => (await movePicture.getAttribute("aria-pressed")) === "true",
    );
    expect(
      await browser
        .$('[data-inkline-button="trace"]')
        .getAttribute("aria-pressed"),
    ).toBe("true");
    await chooseTool("draw");
    expect(await movePicture.getAttribute("aria-pressed")).toBe("false");
    // Make ink, by its key, chooses Trace and opens its row below Trace's.
    await browser.keys(["i"]);
    const convert = browser.$(".inkline-editor .inkline-convert");
    await convert.waitForDisplayed();
    expect(await pictureHint()).toBe(pictureHints.making);
    const convertRow = await browser.execute(() => {
      const row = activeDocument.querySelector(
        ".inkline-editor .inkline-convert",
      );
      const name = row?.querySelector(".inkline-tool-name");
      if (!row || !name) throw new Error("no Make ink row");
      return {
        name: name.textContent,
        named: row.getAttribute("aria-labelledby") === name.id,
        threshold:
          row.querySelector("label")?.textContent.startsWith("Threshold") ===
            true && row.querySelector("label input[type=range]") !== null,
        buttons: [...row.querySelectorAll("[data-inkline-button]")].map(
          (button) => button.getAttribute("data-inkline-button") ?? "",
        ),
      };
    });
    expect(convertRow).toEqual({
      name: "Make ink:",
      named: true,
      threshold: true,
      buttons: ["light", "apply", "cancel"],
    });
    expect((await edgesOf(".inkline-convert")).top).toBeGreaterThanOrEqual(
      (await edgesOf(".inkline-tool-settings")).bottom,
    );
    await saveScreenshot("buttons-make-ink", browser.$(".inkline-editor"));
    // Leaving Trace closes it, making no ink.
    await chooseTool("draw");
    await waitForStatus("No ink made");
    expect(await convert.isDisplayed()).toBe(false);
  });

  it("says what happens below the drawing, the hint giving way to the status", async function () {
    await insert();
    const messages = await edgesOf(".inkline-messages");
    expect(messages.top).toBeGreaterThanOrEqual(
      (await edgesOf(".inkline-surface")).bottom,
    );
    // The status speaks; the hint is there to read, and is not announced.
    expect(
      await browser
        .$(".inkline-editor .inkline-status")
        .getAttribute("aria-live"),
    ).toBe("polite");
    expect(
      await browser
        .$(".inkline-editor .inkline-hint")
        .getAttribute("aria-live"),
    ).toBeNull();
    await chooseTool("trace");
    const hint = browser.$(".inkline-editor .inkline-hint");
    await hint.waitForDisplayed();
    expect(await hint.getText()).toBe(pictureHints.none);
    await browser.keys(["Shift", "b"]);
    await waitForStatus(
      "Toggle fill is for Ellipse, Rectangle, Polygon, and Path",
    );
    expect(await hint.isDisplayed()).toBe(false);
    await saveScreenshot("buttons-messages", browser.$(".inkline-editor"));
    // Another action that says nothing empties the status, and the hint
    // shows again.
    await browser.keys(["Shift", "g"]);
    await hint.waitForDisplayed();
    expect(await browser.$(".inkline-editor .inkline-status").getText()).toBe(
      "",
    );
  });

  // The modal scrolls when the controls are taller than the window allows. Its
  // scroll bar took the drawing area's width, which made it shorter, which
  // could take the scroll bar away again: in a band of window heights, the
  // drawing area flipped between two widths, never drawn for the one it had.
  it("settles at one size of the drawing area, however tall the editor may be", async function () {
    await insert();
    await settledSurface();
    const sizes = async () =>
      browser.execute(() => {
        const editor = activeDocument.querySelector(".inkline-editor");
        const canvas = activeDocument.querySelector(
          ".inkline-editor .inkline-surface",
        );
        if (
          editor?.instanceOf(HTMLElement) !== true ||
          canvas?.instanceOf(HTMLCanvasElement) !== true
        ) {
          throw new Error("no editor");
        }
        return {
          editor: Math.round(editor.offsetHeight),
          width: canvas.clientWidth,
          height: canvas.clientHeight,
          // How far the bitmap is from the width it shows at.
          drawnOff: Math.abs(
            canvas.width - canvas.clientWidth * devicePixelRatio,
          ),
          scrolls: editor.scrollHeight > editor.clientHeight,
        };
      });
    /** Limits the modal's height to `most` pixels, as a short window would. */
    const limit = async (most: number) => {
      await browser.execute((most) => {
        const editor = activeDocument.querySelector(".inkline-editor");
        if (editor?.instanceOf(HTMLElement) !== true) throw new Error("none");
        editor.setCssProps({ "max-height": `${String(most)}px` });
      }, most);
      await framesDrawn();
      await settledSurface();
    };
    const before = await sizes();
    expect(before.scrolls).toBe(false);
    // Just shorter than the editor is, within the band; as much shorter as
    // the drawing area can be; and so short that the editor scrolls.
    let { height } = before;
    for (const [shorter, scrolls] of [
      [3, false],
      [80, false],
      [300, true],
    ] as const) {
      await limit(before.editor - shorter);
      const limited = await sizes();
      const { editor, height: shown } = limited;
      expect(limited).toEqual({ ...before, editor, height: shown, scrolls });
      // Up to a few pixels less than it may be, for rounding.
      expect(before.editor - shorter - editor).toBeGreaterThanOrEqual(0);
      expect(before.editor - shorter - editor).toBeLessThanOrEqual(3);
      expect(limited.height).toBeLessThan(height);
      ({ height } = limited);
      // Many frames later, still.
      for (let frame = 0; frame < 10; frame++) await framesDrawn();
      expect(await sizes()).toEqual(limited);
    }
  });

  it("fills the room beside the tool column, to a device pixel, and settles", async function () {
    await insert();
    try {
      for (const zoom of [1, 1.25, 1.5]) {
        await setPageZoom(zoom);
        // The editor's own width, and widths between CSS pixels, which put
        // the room between device pixels.
        for (const width of [undefined, 721.5, 480.25]) {
          await browser.execute((value) => {
            const editor = activeDocument.querySelector(".inkline-editor");
            const canvas = activeDocument.querySelector(
              ".inkline-editor .inkline-surface",
            );
            if (editor?.instanceOf(HTMLElement) !== true)
              throw new Error("none");
            if (canvas?.instanceOf(HTMLCanvasElement) !== true)
              throw new Error("none");
            // What the view writes to the surface each time it resizes it:
            // its bitmap's size. Not its style, which it also writes to ask
            // how tall the surface may be, nor its classes, which each frame
            // drawn writes as it shows or hides the brush cursor, whether
            // they change or not, as a font loading draws one (#618).
            let count = 0;
            const watch = new MutationObserver(() => count++);
            watch.observe(canvas, {
              attributeFilter: ["width", "height"],
            });
            Reflect.set(window, "inklineResizes", {
              count: () => count,
              stop: () => {
                watch.disconnect();
              },
            });
            editor.style.width = value === null ? "" : `${String(value)}px`;
          }, width ?? null);
          await framesDrawn();
          await settledSurface();
          const where = `zoom ${String(zoom)}, width ${String(width)}`;
          const layout = await browser.execute(async () => {
            const find = (selector: string): HTMLElement => {
              const found = activeDocument.querySelector(
                `.inkline-editor ${selector}`,
              );
              if (found?.instanceOf(HTMLElement) !== true) {
                throw new Error(`no ${selector}`);
              }
              return found;
            };
            const workspace = find(".inkline-workspace");
            const tools = find(".inkline-tools");
            const drawing = find(".inkline-drawing");
            const canvas = find(".inkline-surface");
            if (!canvas.instanceOf(HTMLCanvasElement)) throw new Error("none");
            const ratio = devicePixelRatio;
            const box = (element: HTMLElement) =>
              element.getBoundingClientRect();
            const style = getComputedStyle(canvas);
            const sides = (start: string, end: string) =>
              Number.parseFloat(style.getPropertyValue(start)) +
              Number.parseFloat(style.getPropertyValue(end));
            const frameWidth =
              sides("border-left-width", "border-right-width") +
              sides("padding-left", "padding-right");
            const frameHeight =
              sides("border-top-width", "border-bottom-width") +
              sides("padding-top", "padding-bottom");
            const room = box(drawing).width - frameWidth;
            const content = box(canvas).width - frameWidth;
            const counting: unknown = Reflect.get(window, "inklineResizes");
            Reflect.deleteProperty(window, "inklineResizes");
            const call = (name: string): unknown => {
              const method: unknown =
                typeof counting === "object" && counting !== null
                  ? Reflect.get(counting, name)
                  : undefined;
              if (typeof method !== "function") throw new Error("not counting");
              return Reflect.apply(method, counting, []);
            };
            // What a resize goes by and writes, to say what changed if one
            // comes after all.
            const sizes = (): string => {
              const holder = box(drawing);
              return [
                `bitmap ${String(canvas.width)}x${String(canvas.height)}`,
                `style "${canvas.style.cssText}"`,
                `box ${String(holder.width)}x${String(holder.height)}`,
                `ratio ${String(devicePixelRatio)}`,
              ].join(", ");
            };
            const settled = Number(call("count"));
            const before = sizes();
            for (let frame = 0; frame < 10; frame++) {
              await new Promise((done) => requestAnimationFrame(done));
            }
            call("stop");
            const resizes = Number(call("count"));
            const resized = resizes - settled;
            const after = sizes();
            return {
              // Where the drawing column starts, after the tool column and
              // the grid's gap, and where it ends, at the workspace's end.
              start:
                box(drawing).left -
                box(tools).right -
                Number.parseFloat(getComputedStyle(workspace).columnGap),
              end:
                box(workspace).right -
                Number.parseFloat(getComputedStyle(workspace).paddingRight) -
                box(drawing).right,
              // How much narrower the content box is than its room, in device
              // pixels.
              short: (room - content) * ratio,
              columns: canvas.width - content * ratio,
              rows: canvas.height - (box(canvas).height - frameHeight) * ratio,
              resized,
              // From the change of width on.
              resizes,
              sizes: after === before ? after : `${before}; then ${after}`,
            };
          });
          expect({ where, start: Math.abs(layout.start) < 0.02 }).toEqual({
            where,
            start: true,
          });
          expect({ where, end: Math.abs(layout.end) < 0.02 }).toEqual({
            where,
            end: true,
          });
          // Up to a sixty-fourth over, as Chromium lays boxes out in 64ths.
          expect({
            where,
            short: layout.short > -0.05 && layout.short < 1,
          }).toEqual({ where, short: true });
          expect({ where, columns: Math.abs(layout.columns) < 0.05 }).toEqual({
            where,
            columns: true,
          });
          expect({ where, rows: Math.abs(layout.rows) < 0.05 }).toEqual({
            where,
            rows: true,
          });
          const sized = `${where}: ${String(layout.resizes)} resizes, ${layout.sizes}`;
          expect({ sized, resized: layout.resized }).toEqual({
            sized,
            resized: 0,
          });
          // Once to the new width, and never again to the size it has: the
          // observer follows the box the surface is in, which a resize makes
          // taller or shorter, and reports that a frame later.
          expect({ sized, resizes: layout.resizes <= 1 }).toEqual({
            sized,
            resizes: true,
          });
        }
      }
    } finally {
      await setPageZoom(1);
    }
  });
});

/** The editor's header at one width of the editor. */
interface HeaderAt {
  /** The editor's width, as asked for. */
  readonly width: number;
  /** What Readings and translations shows, and its accessible name. */
  readonly text: string;
  readonly label: string | null;
  /** The button's width, and the name field's and the button's together. */
  readonly button: number;
  readonly room: number;
  readonly height: number;
  /** How far the header's content, and the button's, run out of them. */
  readonly overflow: number;
  readonly buttonOverflow: number;
}

/**
 * The editor's header at each of `widths` in turn, read in the page once the
 * first frame at that width is drawn, so that a text that shows for a frame
 * before the right one does is seen.
 */
async function headersAt(widths: readonly number[]): Promise<HeaderAt[]> {
  return browser.execute(async (wanted) => {
    const part = (selector: string): HTMLElement => {
      const found = activeDocument.querySelector(selector);
      if (found?.instanceOf(HTMLElement) !== true) {
        throw new Error(`no ${selector}`);
      }
      return found;
    };
    const editor = part(".inkline-editor");
    const header = part(".inkline-editor .inkline-header");
    const name = part(".inkline-editor .inkline-name");
    const button = part('[data-inkline-button="readings"]');
    const frame = (): Promise<void> =>
      new Promise((resolve) => {
        window.requestAnimationFrame(() => {
          resolve();
        });
      });
    const shown: HeaderAt[] = [];
    for (const width of wanted) {
      editor.setCssProps({ width: `${String(width)}px` });
      // A frame's callbacks run before it is laid out and drawn, so the
      // second runs once the first is drawn.
      await frame();
      await frame();
      const wide = button.getBoundingClientRect().width;
      shown.push({
        width,
        text: button.innerText.trim(),
        label: button.getAttribute("aria-label"),
        button: wide,
        room: name.getBoundingClientRect().width + wide,
        height: header.getBoundingClientRect().height,
        overflow: header.scrollWidth - header.clientWidth,
        buttonOverflow: button.scrollWidth - button.clientWidth,
      });
    }
    return shown;
  }, widths);
}

/** Sets the size of the font that Obsidian's buttons use, or its own with "". */
async function setInterfaceFont(size: string): Promise<void> {
  await browser.execute((wanted) => {
    activeDocument.body.setCssProps({ "--font-ui-small": wanted });
  }, size);
}

/**
 * Keeps each change from now on between the two texts of Readings and
 * translations, as whether it is then short, even one undone before the
 * window draws.
 */
async function watchTexts(): Promise<void> {
  await browser.execute(() => {
    const button = activeDocument.querySelector(
      '[data-inkline-button="readings"]',
    );
    if (button === null) throw new Error("no button");
    let last = button.hasClass("is-short");
    const changes: boolean[] = [];
    Reflect.set(window, "inklineTestTexts", changes);
    new MutationObserver(() => {
      const short = button.hasClass("is-short");
      if (short !== last) changes.push(short);
      last = short;
    }).observe(button, { attributes: true, attributeFilter: ["class"] });
  });
}

/** The changes since {@link watchTexts}. */
async function watchedTexts(): Promise<unknown> {
  return browser.execute((): unknown =>
    Reflect.get(window, "inklineTestTexts"),
  );
}

/**
 * Turns the wheel over the middle of the editor until `tool`'s button shows
 * whole, with nothing over any of its sides, and fails if it never does.
 */
async function wheelToTool(tool: string): Promise<void> {
  for (let turn = 0; turn < 40; turn += 1) {
    const { shows, x, y, down } = await browser.execute((id) => {
      const button = activeDocument.querySelector(
        `.inkline-tools [data-inkline-button="${id}"]`,
      );
      if (button === null) throw new Error(`no ${id}`);
      const { left, right, top, bottom } = button.getBoundingClientRect();
      const middle = { x: (left + right) / 2, y: (top + bottom) / 2 };
      const sides: [number, number][] = [
        [left + 2, middle.y],
        [right - 2, middle.y],
        [middle.x, top + 2],
        [middle.x, bottom - 2],
      ];
      return {
        shows: sides.every(([across, along]) =>
          button.contains(activeDocument.elementFromPoint(across, along)),
        ),
        x: Math.round(window.innerWidth / 2),
        y: Math.round(window.innerHeight / 2),
        down: middle.y > window.innerHeight / 2,
      };
    }, tool);
    if (shows) return;
    await browser
      .action("wheel")
      .scroll({ x, y, deltaX: 0, deltaY: down ? 40 : -40 })
      .perform();
    await framesDrawn();
  }
  throw new Error(`the wheel never brought ${tool} whole into view`);
}

describe("Editor buttons", function () {
  /** The theme classes the body had, to restore after each test. */
  let theme: string[] = [];

  before(async function () {
    await loadModules();
    await startOver();
    theme = await browser.execute(() =>
      [...document.body.classList].filter(
        (name) => name === "theme-light" || name === "theme-dark",
      ),
    );
  });
  afterEach(async function () {
    await startOver();
    await browser.execute((themes) => {
      document.body.removeClass("theme-light", "theme-dark");
      for (const name of themes) document.body.addClass(name);
    }, theme);
  });
  after(async function () {
    await storeLabels("icons");
  });

  it("shows only icons by default, keeping names, shortcuts, states and keys", async function () {
    await storeLabels("icons");
    await openEditor();
    const buttons = await shownButtons();
    expect(labels(buttons)).toEqual(usual);
    for (const button of buttons) {
      if (button.id in buttonIcons) {
        expect(button.hasIcon).toBe(true);
        expect(button.text).toBe("");
        if (button.displayed) {
          expect(button.icon).toBe(true);
          expect(button.iconColour).toBe(button.colour);
        }
      } else {
        expect(button.hasIcon).toBe(false);
        expect(button.text).not.toBe("");
      }
    }
    // The general controls: what changes the history, the view, then
    // saving, on one line at the usual width, Save and Next at the end.
    const groups = await generalGroups();
    expect(groups.map(({ name }) => name)).toEqual(["history", "view", "save"]);
    const [history, view, save] = groups.map(({ box }) => box);
    expect(view?.top).toBeCloseTo(history?.top ?? Number.NaN, 0);
    expect(save?.top).toBeCloseTo(history?.top ?? Number.NaN, 0);
    const content = await edgesOf(".modal-content");
    expect(content.right - (save?.right ?? 0)).toBeLessThan(40);
    // Draw is chosen, and Undo has nothing to undo.
    const drawButton = browser.$('[data-inkline-button="draw"]');
    const undo = browser.$('[data-inkline-button="undo"]');
    expect(await drawButton.getAttribute("aria-pressed")).toBe("true");
    expect(await undo.isEnabled()).toBe(false);
    const chosen = buttons.find((button) => button.id === "draw");
    const other = buttons.find((button) => button.id === "erase");
    // The tool chosen shows a tint and an outline, its icon in its colour.
    expect(chosen?.iconColour).toBe(chosen?.colour);
    expect(chosen?.background).not.toBe(other?.background);
    expect(chosen?.outline).toBe("solid");
    expect(other?.outline).not.toBe("solid");
    await draw([
      [0.3, 0.5],
      [0.7, 0.5],
    ]);
    await browser.waitUntil(async () => undo.isEnabled());
    // The keyboard reaches and presses a button that shows only its icon.
    await browser.execute(() => {
      const erase = activeDocument.querySelector(
        '[data-inkline-button="erase"]',
      );
      if (erase?.instanceOf(HTMLElement) !== true) throw new Error("none");
      erase.focus();
    });
    await browser.keys([" "]);
    await browser.waitUntil(
      async () =>
        (await browser
          .$('[data-inkline-button="erase"]')
          .getAttribute("aria-pressed")) === "true",
    );
    expect(await drawButton.getAttribute("aria-pressed")).toBe("false");
    // Pointing at it shows its name and shortcut.
    await browser.$('[data-inkline-button="zoom"]').moveTo();
    await browser
      .$(".tooltip")
      .waitForDisplayed({ timeoutMsg: "no tooltip over Zoom" });
    // WebDriver reads no text while Obsidian's tooltip is still fading in.
    await browser.waitUntil(
      async () => (await browser.$(".tooltip").getText()) !== "",
    );
    expect(await browser.$(".tooltip").getText()).toBe(usual.zoom);
    await surface().moveTo();
    await saveScreenshot("buttons-icons", browser.$(".inkline-editor"));
    // Each tool's row shows its icons as well.
    for (const tool of ["path", "trace", "move"]) {
      await chooseTool(tool);
      for (const button of await shownButtons()) {
        if (button.displayed && button.id in buttonIcons) {
          expect(button.icon).toBe(true);
        }
      }
    }
  });

  for (const choice of ["both", "text"] as const) {
    it(`shows ${choice === "both" ? "each button's icon beside its text" : "only text"} when chosen`, async function () {
      await storeLabels(choice);
      await openEditor();
      const buttons = await shownButtons();
      expect(labels(buttons)).toEqual(usual);
      for (const button of buttons) {
        // Help shows only its icon under every choice (#641).
        if (button.id === "help") {
          expect([button.text, button.icon]).toEqual(["", true]);
          continue;
        }
        expect(button.text).not.toBe("");
        expect(button.hasIcon).toBe(
          choice === "both" && button.id in buttonIcons,
        );
        if (button.displayed && button.hasIcon) {
          expect(button.icon).toBe(true);
          expect(button.iconColour).toBe(button.colour);
        }
      }
      // The view's group on a line of its own, below the history and
      // saving, as the page has it, so that Tab follows what shows.
      const groups = await generalGroups();
      expect(groups.map(({ name }) => name)).toEqual([
        "history",
        "save",
        "view",
      ]);
      const [history, save, view] = groups.map(({ box }) => box);
      expect(view?.top).toBeGreaterThanOrEqual(
        Math.max(history?.bottom ?? 0, save?.bottom ?? 0) - 0.5,
      );
      // The tool column shows names, its buttons as wide as the widest.
      const column = buttons.filter(({ id }) =>
        (tools as readonly string[]).includes(id),
      );
      for (const button of column) {
        expect(button.right - button.left).toBeCloseTo(
          (column[0]?.right ?? 0) - (column[0]?.left ?? 0),
          0,
        );
      }
      await saveScreenshot(`buttons-${choice}`, browser.$(".inkline-editor"));
    });
  }

  it("keeps a pressed button's text readable on the accent, in both themes", async function () {
    await storeLabels("both");
    await openEditor();
    const measured: string[] = [];
    try {
      // Obsidian's default, a light accent it puts black text on, and a
      // mid blue it puts white text on.
      for (const accent of ["", "#ffd400", "#3d7be0"]) {
        await setAccent(accent);
        for (const name of ["theme-light", "theme-dark"]) {
          await browser.execute((wanted) => {
            document.body.removeClass("theme-light", "theme-dark");
            document.body.addClass(wanted);
          }, name);
          const pressed = await pressedColours();
          // Guides and Draw start pressed.
          expect(pressed.map((button) => button.id)).toEqual([
            "guides",
            "draw",
          ]);
          for (const button of pressed) {
            // A tint of the accent, not the accent itself, which Save
            // shows.
            expect(button.background).not.toEqual(button.accent);
            const ratio = contrast(button.text, button.background);
            measured.push(
              `${accent || "default"} ${name} ${button.id} ${ratio.toFixed(2)}`,
            );
            expect(ratio).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    } finally {
      console.log("Pressed contrast", JSON.stringify(measured));
      await setAccent("");
    }
  });

  /**
   * Checks Help, Close, Save, and (when `hasNext`) Next at the header's end:
   * a two-by-two grid of squares with equal gaps across and down when all
   * four are icon-only (`icons`), aligned on the end edge when Save or Next
   * shows its name (`both`, `text`), and with Save under Close's column when
   * Next is absent (#655).
   */
  function expectActionGrid(
    shown: Awaited<ReturnType<typeof headerLayout>>,
    choice: ButtonLabels,
    hasNext: boolean,
  ): void {
    const { help, close, save, next, content } = shown;
    expect(help.box.width).toBeCloseTo(help.box.height, 0);
    expect(close.box.width).toBeCloseTo(help.box.width, 0);
    expect(close.box.height).toBeCloseTo(help.box.height, 0);
    expect(close.box.top).toBeCloseTo(help.box.top, 0);
    expect(close.box.left - help.box.right).toBeCloseTo(gap, 0);
    expect(close.box.right).toBeCloseTo(content.right, 0);
    expect(save.box.height).toBeCloseTo(close.box.height, 0);
    expect(save.box.top - help.box.bottom).toBeCloseTo(gap, 0);
    expect(save.box.top - close.box.bottom).toBeCloseTo(gap, 0);
    if (hasNext) {
      expect(next).not.toBeNull();
      if (next === null) throw new Error("no Next button");
      expect(next.box.height).toBeCloseTo(close.box.height, 0);
      expect(next.box.top).toBeCloseTo(save.box.top, 0);
      expect(next.box.top - close.box.bottom).toBeCloseTo(gap, 0);
      expect(next.box.left - save.box.right).toBeCloseTo(gap, 0);
      expect(next.box.right).toBeCloseTo(close.box.right, 0);
      expect(next.box.right).toBeCloseTo(content.right, 0);
      if (choice === "icons") {
        expect(save.box.width).toBeCloseTo(help.box.width, 0);
        expect(next.box.width).toBeCloseTo(close.box.width, 0);
        expect(save.box.left).toBeCloseTo(help.box.left, 0);
        expect(save.box.right).toBeCloseTo(help.box.right, 0);
        expect(next.box.left).toBeCloseTo(close.box.left, 0);
        expect(save.icon).toBeCloseTo(help.icon, 0);
        expect(next.icon).toBeCloseTo(close.icon, 0);
      } else {
        expect(save.box.width).toBeGreaterThan(help.box.width);
        expect(next.box.width).toBeGreaterThan(close.box.width);
      }
      return;
    }
    expect(next).toBeNull();
    expect(save.box.right).toBeCloseTo(close.box.right, 0);
    expect(save.box.right).toBeCloseTo(content.right, 0);
    if (choice === "icons") {
      expect(save.box.width).toBeCloseTo(close.box.width, 0);
      expect(save.box.left).toBeCloseTo(close.box.left, 0);
      expect(save.icon).toBeCloseTo(close.icon, 0);
    } else {
      expect(save.box.width).toBeGreaterThan(close.box.width);
    }
  }

  for (const choice of ["icons", "both", "text"] as const) {
    it(`sizes the header's buttons and the size field alike, with even margins, in both themes: ${choice}`, async function () {
      await storeLabels(choice);
      await openEditor();
      for (const theme of ["theme-light", "theme-dark"]) {
        await browser.execute((wanted) => {
          document.body.removeClass("theme-light", "theme-dark");
          document.body.addClass(wanted);
        }, theme);
        const shown = await headerLayout();
        // Help and Obsidian's close button: squares of a button's height,
        // alike, with icons of one size, in line with the header, a gap
        // apart, the close button at the content's end (#641).
        const { help, close, content } = shown;
        expect(help.box.width).toBeCloseTo(help.box.height, 0);
        expect(help.box.height).toBeCloseTo(shown.undo.height, 0);
        expect(close.box.width).toBeCloseTo(help.box.width, 0);
        expect(close.box.height).toBeCloseTo(help.box.height, 0);
        expect(close.box.top).toBeCloseTo(help.box.top, 0);
        expect(close.look).toEqual(help.look);
        expect(close.icon).toBeCloseTo(help.icon, 0);
        expect(close.box.left - help.box.right).toBeCloseTo(gap, 0);
        expect(close.box.right).toBeCloseTo(content.right, 0);
        expectActionGrid(shown, choice, true);
        // Readings and translations: a button of the others' size, and as
        // square as Help with its icon alone.
        expect(shown.toggle.height).toBeCloseTo(shown.undo.height, 0);
        if (choice === "icons") {
          expect(shown.toggle.width).toBeCloseTo(help.box.width, 0);
        }
        expect(shown.toggle.font).toBe(shown.undo.font);
        // The same margin at the editor's end as at its start and top.
        expect(
          Math.abs(shown.margins.end - shown.margins.start),
        ).toBeLessThanOrEqual(1);
        expect(
          Math.abs(shown.margins.top - shown.margins.start),
        ).toBeLessThanOrEqual(1);
        // The size field: two digits wide, the widest width's in its
        // middle, with no room for more.
        expect(shown.size.align).toBe("center");
        expect(shown.size.room).toBeGreaterThanOrEqual(shown.size.widest - 0.5);
        expect(shown.size.room).toBeLessThan(shown.size.widest + 3);
        // Pointing at either shows the same hover, once any transition
        // has run.
        await browser.$('[data-inkline-button="help"]').moveTo();
        const helpHover = await settledLook("help");
        expect(helpHover).not.toEqual(help.look);
        await browser.$(".inkline-editor > .modal-header-button").moveTo();
        expect(await settledLook("close")).toEqual(helpHover);
        await surface().moveTo();
        await saveScreenshot(
          `buttons-header-${theme}-${choice}`,
          browser.$(".inkline-editor"),
        );
      }
      // Editing an existing ink has no Next: Save stays under Close's column.
      await closeEditor();
      await createSymbol("existing.ink.png", [400]);
      await editFile("existing.ink.png");
      for (const theme of ["theme-light", "theme-dark"]) {
        await browser.execute((wanted) => {
          document.body.removeClass("theme-light", "theme-dark");
          document.body.addClass(wanted);
        }, theme);
        expectActionGrid(await headerLayout(), choice, false);
        await saveScreenshot(
          `buttons-header-edit-${theme}-${choice}`,
          browser.$(".inkline-editor"),
        );
      }
    });
  }

  for (const choice of ["icons", "both", "text"] as const) {
    it(`opens the readings and translations, and shows that they are open: ${choice}`, async function () {
      await storeLabels(choice);
      await openEditor();
      /** The button's state, and whether it looks as a pressed one does. */
      const state = async () => {
        await surface().moveTo();
        return browser.execute(() => {
          const look = (selector: string) => {
            const found = activeDocument.querySelector(
              `.inkline-editor ${selector}`,
            );
            if (found === null) throw new Error(`no ${selector}`);
            const { backgroundColor, color, outlineStyle } =
              getComputedStyle(found);
            return [backgroundColor, color, outlineStyle].join(" ");
          };
          const toggle = '[data-inkline-button="readings"]';
          return {
            expanded: activeDocument
              .querySelector(toggle)
              ?.getAttribute("aria-expanded"),
            pressed: look(toggle) === look('[data-inkline-button="guides"]'),
            unpressed: look(toggle) === look('[data-inkline-button="help"]'),
            fields: activeDocument
              .querySelector<HTMLElement>(".inkline-text-strip")
              ?.isShown(),
          };
        });
      };
      const toggle = browser.$('[data-inkline-button="readings"]');
      const closed = {
        expanded: "false",
        pressed: false,
        unpressed: true,
        fields: false,
      };
      expect(await state()).toEqual(closed);
      await toggle.click();
      expect(await state()).toEqual({
        expanded: "true",
        pressed: true,
        unpressed: false,
        fields: true,
      });
      await saveScreenshot(
        `buttons-readings-open-${choice}`,
        browser.$(".inkline-editor"),
      );
      await toggle.click();
      expect(await state()).toEqual(closed);
      await toggle.moveTo();
      await browser.waitUntil(
        async () =>
          (await browser.$(".tooltip").isExisting()) &&
          (await browser.$(".tooltip").getText()) === usual.readings,
        { timeoutMsg: "no tooltip over Readings and translations" },
      );
      await surface().moveTo();
    });
  }

  for (const editor of ["quick", "full"] as const) {
    for (const choice of ["both", "text"] as const) {
      it(`shortens Readings and translations where it would be wider than the name: ${editor}, ${choice}`, async function () {
        await storeLabels(choice);
        if (editor === "quick") {
          await openEditor();
        } else {
          await createSymbol("one.ink.png", [400]);
          await openFullEditor("one.ink.png");
          await waitForEditor();
        }
        // A pane can be as narrow as a sidebar. The quick editor also has
        // Close in its header, whose buttons alone fill it at about 240.
        const least = editor === "quick" ? 280 : 220;
        const wide = await headersAt([1000]);
        const whole = wide[0]?.button ?? 0;
        expect(wide[0]?.text).toBe("Readings and translations");
        await watchTexts();
        const down: number[] = [];
        for (let width = 1000; width >= least; width -= 7) down.push(width);
        const shown = await headersAt([...down, ...[...down].reverse()]);
        for (const header of shown) {
          // The whole text unless it would leave the name less room.
          const fits = whole <= header.room - whole + 0.5;
          const clear = Math.abs(whole - (header.room - whole)) > 1;
          if (clear) {
            expect([header.width, header.text]).toEqual([
              header.width,
              fits ? "Readings and translations" : "Readings…",
            ]);
          }
          expect(header.label).toBe("Readings and translations");
          // The header keeps its height, so the drawing stays where it is,
          // and nothing in it runs out of it or of the button.
          expect(header.height).toBe(wide[0]?.height);
          expect(header.overflow).toBeLessThanOrEqual(0);
          expect(header.buttonOverflow).toBeLessThanOrEqual(0);
        }
        // Both texts showed, each on its side of one width, the same on the
        // way down as on the way back.
        const texts = shown.map(({ text }) => text);
        const there = texts.slice(0, down.length);
        expect(new Set(there).size).toBe(2);
        expect(there.lastIndexOf("Readings and translations")).toBe(
          there.indexOf("Readings…") - 1,
        );
        expect(texts.slice(down.length)).toEqual([...there].reverse());

        // Between the two, with the whole text just fitting, a larger font
        // shortens it with no change to the editor's width, and a smaller
        // one brings it back.
        const just = down[there.indexOf("Readings…") - 1] ?? 0;
        expect((await headersAt([just]))[0]?.text).toBe(
          "Readings and translations",
        );
        await setInterfaceFont("22px");
        expect((await headersAt([just]))[0]?.text).toBe("Readings…");
        await saveScreenshot(
          `buttons-readings-large-font-${editor}-${choice}`,
          browser.$(".inkline-editor"),
        );
        await setInterfaceFont("");
        expect((await headersAt([just]))[0]?.text).toBe(
          "Readings and translations",
        );
        // One change each time, short and back: neither text made way for
        // the other.
        expect(await watchedTexts()).toEqual([true, false, true, false]);
        for (const width of [700, 400, 320, least]) {
          await headersAt([width]);
          await saveScreenshot(
            `buttons-readings-${editor}-${choice}-${String(width)}`,
            browser.$(".inkline-editor"),
          );
        }
      });
    }
  }

  it("shortens Readings and translations in a narrow window", async function () {
    await storeLabels("both");
    await openEditor();
    const text = () => browser.$('[data-inkline-button="readings"]').getText();
    expect(await text()).toBe("Readings and translations");
    try {
      await setWindowSize({ width: 420 });
      expect(await text()).toBe("Readings…");
      await saveScreenshot("buttons-readings-window-420");
    } finally {
      await restoreWindow();
    }
    expect(await text()).toBe("Readings and translations");
  });

  for (const choice of ["icons", "both", "text"] as const) {
    it(`keeps every tool in reach in a small window: ${choice}`, async function () {
      await storeLabels(choice);
      await openEditor();
      try {
        await setWindowSize({ width: 420, height: 420 });
        for (const tool of tools.toReversed()) {
          await wheelToTool(tool);
          await chooseTool(tool);
          // Each name lies whole inside its button, in the column beside the
          // drawing, which keeps some width.
          const overflow = await browser.execute((id) => {
            const button = activeDocument.querySelector(
              `.inkline-tools [data-inkline-button="${id}"]`,
            );
            if (button === null) throw new Error(`no ${id}`);
            return button.scrollWidth - button.clientWidth;
          }, tool);
          expect([tool, overflow]).toEqual([tool, 0]);
          const column = await edgesOf(".inkline-tools");
          const main = await edgesOf(".inkline-main");
          expect(column.right).toBeLessThanOrEqual(main.left);
          expect(main.right - main.left).toBeGreaterThan(100);
        }
        await saveScreenshot(`buttons-small-window-${choice}-first`);
        await wheelToTool("trace");
        await saveScreenshot(`buttons-small-window-${choice}-last`);
      } finally {
        await restoreWindow();
      }
    });
  }

  for (const choice of ["icons", "both", "text"] as const) {
    it(`keeps every button in a narrow editor in the dark theme, wrapping its rows: ${choice}`, async function () {
      await storeLabels(choice);
      await browser.execute(() => {
        document.body.removeClass("theme-light");
        document.body.addClass("theme-dark");
      });
      await openEditor();
      await browser.execute(() => {
        const editor = activeDocument.querySelector(".inkline-editor");
        if (editor?.instanceOf(HTMLElement) !== true) throw new Error("none");
        editor.setCssProps({ width: "420px" });
      });
      // The tools with the most in their rows.
      for (const tool of ["path", "trace"]) {
        await chooseTool(tool);
        const fits = await browser.execute(() => {
          const content = activeDocument.querySelector(
            ".inkline-editor .modal-content",
          );
          if (!content) throw new Error("no editor");
          return {
            width: content.getBoundingClientRect().width,
            overflow: content.scrollWidth - content.clientWidth,
          };
        });
        expect(fits.overflow).toBeLessThanOrEqual(0);
        for (const button of await shownButtons()) {
          if (!button.displayed || button.id === "help") continue;
          expect(button.left).toBeGreaterThanOrEqual(0);
          expect(button.right).toBeLessThanOrEqual(fits.width + 0.5);
          if (button.icon) expect(button.iconColour).toBe(button.colour);
        }
        // The header's buttons keep their text inside them, and the name
        // field gives way to them.
        const header = await browser.execute(() =>
          Array.from(
            activeDocument.querySelectorAll(
              ".inkline-editor .modal-title button",
            ),
            (button) => button.scrollWidth - button.clientWidth,
          ),
        );
        expect(header.length).toBeGreaterThanOrEqual(2);
        for (const overflow of header) expect(overflow).toBeLessThanOrEqual(0);
        // The column stays beside the drawing, which keeps some width.
        const column = await edgesOf(".inkline-tools");
        const main = await edgesOf(".inkline-main");
        expect(column.right).toBeLessThanOrEqual(main.left);
        expect(main.right - main.left).toBeGreaterThan(100);
        await saveScreenshot(
          `buttons-narrow-dark-${choice}-${tool}`,
          browser.$(".inkline-editor"),
        );
      }
    });
  }
});
