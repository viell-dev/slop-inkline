import { describe, expect, it } from "vitest";
import {
  buttonFace,
  buttonIcons,
  buttonLabelNames,
  buttonStates,
  controls,
  isButtonLabels,
  keyText,
  moveHint,
  pictureHints,
  quickStart,
  toolName,
  type ButtonInputs,
  type ButtonStates,
  type Control,
  type ControlRow,
  type EditorCommands,
} from "../../../src/editor/buttons.ts";
import { brushWidths } from "../../../src/editor/brushes.ts";
import {
  editorTools,
  startingShapes,
  withToggles,
} from "../../../src/editor/tools.ts";

describe("buttonFace", () => {
  it("shows an icon and text, the icon, or the text, as chosen", () => {
    expect(buttonFace("draw", "both")).toEqual({ icon: "pencil", text: true });
    expect(buttonFace("draw", "icons")).toEqual({
      icon: "pencil",
      text: false,
    });
    expect(buttonFace("draw", "text")).toEqual({ icon: undefined, text: true });
  });

  it("keeps the text of a button without an icon under every choice", () => {
    for (const id of ["size-0", "size-3", "light", "apply", "cancel"]) {
      for (const labels of ["both", "icons", "text"] as const) {
        expect(buttonFace(id, labels)).toEqual({ icon: undefined, text: true });
      }
    }
  });

  it("shows only Help's icon under every choice, beside the close button", () => {
    for (const labels of ["both", "icons", "text"] as const) {
      expect(buttonFace("help", labels)).toEqual({
        icon: "circle-help",
        text: false,
      });
    }
  });
});

describe("buttonIcons", () => {
  it("gives each button its own icon, but Toggle erase Erase's", () => {
    const { erasing, ...others } = buttonIcons;
    const icons = Object.values(others);
    expect(new Set(icons).size).toBe(icons.length);
    expect(erasing).toBe(buttonIcons.erase);
  });
});

describe("isButtonLabels", () => {
  it("accepts the three choices only", () => {
    for (const choice of Object.keys(buttonLabelNames)) {
      expect(isButtonLabels(choice)).toBe(true);
    }
    for (const value of ["Icons only", "icon", "", undefined, 1]) {
      expect(isButtonLabels(value)).toBe(false);
    }
  });
});

describe("keyText", () => {
  it("writes a key as the tooltips and the guide do", () => {
    expect(keyText({ modifiers: [], key: "p" })).toBe("P");
    expect(keyText({ modifiers: ["Shift"], key: "g" })).toBe("Shift+G");
    expect(keyText({ modifiers: ["Mod", "Shift"], key: "z" })).toBe(
      "Mod+Shift+Z",
    );
    expect(keyText({ modifiers: ["Mod"], key: "Enter" })).toBe("Mod+Enter");
    expect(keyText({ modifiers: [], key: "ArrowUp" })).toBe("ArrowUp");
    expect(keyText({ modifiers: [], key: "1" })).toBe("1");
  });
});

/** The first key of `control`, as its tooltip shows it. */
function shownKey(control: Control): string {
  const [key] = control.keys;
  if (key === undefined) throw new Error(`${control.id} has no key`);
  return keyText(key);
}

describe("controls", () => {
  const ids = controls.map(({ id }) => id);

  it("gives each button its own id, and each key to one button", () => {
    expect(new Set(ids).size).toBe(ids.length);
    const keys = controls.flatMap(({ keys }) => keys.map(keyText));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("puts each button in its place, in the order they show", () => {
    const row = (name: ControlRow): string[] =>
      controls.filter((control) => control.row === name).map(({ id }) => id);
    expect(row("header")).toEqual(["help"]);
    const group = (name: string): string[] =>
      controls
        .filter((control) => control.row === "general")
        .filter((control) => control.group === name)
        .map(({ id }) => id);
    expect(group("history")).toEqual(["undo", "redo", "clear", "copy"]);
    expect(group("view")).toEqual([
      "guides",
      "grid",
      "snap",
      "flat-ends",
      "zoom",
      "fit",
    ]);
    expect(group("save")).toEqual(["save", "next"]);
    expect(row("general")).toHaveLength(12);
    // One tool in the column, in the column's order.
    expect(row("tools")).toEqual(editorTools);
    expect(row("convert")).toEqual(["light", "apply", "cancel"]);
    expect(row("keys")).toEqual(["size-0", "size-1", "size-2", "size-3"]);
  });

  it("gives each tool's settings row its own buttons", () => {
    const settings = (tool: (typeof editorTools)[number]): string[] =>
      controls
        .filter((control) => control.tools?.includes(tool) === true)
        .map(({ id }) => id);
    expect(settings("move")).toEqual(["move-up", "move-down"]);
    expect(settings("draw")).toEqual([]);
    expect(settings("erase")).toEqual([]);
    expect(settings("ellipse")).toEqual(["erasing", "fill"]);
    expect(settings("polygon")).toEqual(["erasing", "fill"]);
    expect(settings("path")).toEqual(["erasing", "fill", "finish"]);
    expect(settings("trace")).toEqual([
      "choose",
      "move-picture",
      "picture-larger",
      "picture-smaller",
      "ink",
      "remove",
    ]);
    // Only the settings rows' buttons name tools; Move picture and the
    // picture's scale stay together.
    for (const control of controls) {
      expect(control.tools !== undefined, control.id).toBe(
        control.row === "settings",
      );
    }
    expect(
      controls
        .filter((control) => control.group === "picture")
        .map(({ id }) => id),
    ).toEqual(["move-picture", "picture-larger", "picture-smaller"]);
  });

  it("names each tool's row as its button does", () => {
    expect(editorTools.map(toolName)).toEqual([
      "Move",
      "Draw",
      "Erase",
      "Ellipse",
      "Polygon",
      "Path",
      "Trace",
    ]);
  });

  it("keeps 1 to 4 on the widths of S, M, L, and XL, with no button of their own", () => {
    const sizes = controls.filter(({ id }) => id.startsWith("size-"));
    expect(sizes.map(({ text, label }) => [text, label])).toEqual(
      ["6", "12", "18", "24"].map((width) => [width, `Brush size ${width}`]),
    );
    expect(sizes.map(shownKey)).toEqual(["1", "2", "3", "4"]);
    expect(sizes.every(({ row }) => row === "keys")).toBe(true);
  });

  it("leaves the keys that do more than a button's to the controls", () => {
    // Mod+S saves with no button: the controls give it one handler, before
    // the buttons' keys, as Obsidian's scope runs only the first that
    // matches. So do the keys that buttons show but that do more than they
    // do: the arrow keys also move the picture while Move picture is on, +
    // and − scale it only while Trace has one, and Enter, on the drawing area
    // alone, also ends a shape being placed.
    const theirs = ["Mod+S", "Shift++", "="];
    for (const control of controls) {
      const apart = control.keys.filter(
        ({ modifiers, key }) =>
          key.startsWith("Arrow") ||
          key === "+" ||
          key === "-" ||
          (key === "Enter" && modifiers.length === 0),
      );
      expect(control.keysApart === true, control.id).toBe(apart.length > 0);
      expect(apart.length, control.id).toBe(
        control.keysApart === true ? control.keys.length : 0,
      );
      for (const key of control.keys.map(keyText)) {
        expect(theirs, control.id).not.toContain(key);
      }
    }
    expect(
      controls.filter((control) => control.keysApart).map(({ id }) => id),
    ).toEqual([
      "move-up",
      "move-down",
      "finish",
      "picture-larger",
      "picture-smaller",
    ]);
  });

  it("lets the saving keys work while typing, and offers Copy from and Next only for a new symbol", () => {
    expect(
      controls.filter((control) => control.anywhere).map(({ id }) => id),
    ).toEqual(["save", "next"]);
    expect(
      controls.flatMap(({ id, needs }) =>
        needs === undefined ? [] : [[id, needs]],
      ),
    ).toEqual([
      ["copy", "copyFrom"],
      ["next", "next"],
    ]);
    expect(
      controls.filter((control) => control.cta).map(({ id }) => id),
    ).toEqual(["save", "apply"]);
  });

  it("gives each button its own icon, if it has one", () => {
    for (const id of Object.keys(buttonIcons)) expect(ids).toContain(id);
  });

  it("runs the same command from a button and from its keys, with Shift for a cell", () => {
    const calls: string[] = [];
    const record =
      (name: string) =>
      (...args: unknown[]): void => {
        calls.push([name, ...args.map((arg) => String(arg))].join(" "));
      };
    const editor: EditorCommands = {
      selectTool: record("selectTool"),
      toggleErase: record("toggleErase"),
      finishPath: record("finishPath"),
      toggleFill: record("toggleFill"),
      setSize: record("setSize"),
      undo: record("undo"),
      redo: record("redo"),
      clear: record("clear"),
      moveDrawing: record("moveDrawing"),
      toggleGuides: record("toggleGuides"),
      toggleGrid: record("toggleGrid"),
      toggleSnap: record("toggleSnap"),
      toggleFlatEnds: record("toggleFlatEnds"),
      copy: record("copy"),
      fit: record("fit"),
      toggleZoom: record("toggleZoom"),
      saveAndClose: record("saveAndClose"),
      saveOnly: record("saveOnly"),
      saveAndNext: record("saveAndNext"),
      help: record("help"),
      choosePicture: record("choosePicture"),
      trace: record("trace"),
      toggleMove: record("toggleMove"),
      toggleConvert: record("toggleConvert"),
      removePicture: record("removePicture"),
      setThreshold: record("setThreshold"),
      toggleLight: record("toggleLight"),
      applyInk: record("applyInk"),
      cancelInk: record("cancelInk"),
      endShape: () => false,
      arrowKey: () => false,
      movingPicture: () => false,
      scalingPicture: () => false,
      nudgePicture: record("nudgePicture"),
      scalePictureStep: record("scalePictureStep"),
      refocus: record("refocus"),
    };
    const ran = (shift: boolean): Record<string, string[]> =>
      Object.fromEntries(
        controls.map((control) => {
          calls.length = 0;
          control.run(editor, shift);
          return [control.id, [...calls]];
        }),
      );
    const plain = ran(false);
    expect(plain).toEqual({
      help: ["help"],
      undo: ["undo"],
      redo: ["redo"],
      clear: ["clear"],
      copy: ["copy"],
      guides: ["toggleGuides"],
      grid: ["toggleGrid"],
      snap: ["toggleSnap"],
      "flat-ends": ["toggleFlatEnds"],
      zoom: ["toggleZoom"],
      fit: ["fit"],
      save: ["saveAndClose"],
      next: ["saveAndNext"],
      ...Object.fromEntries(
        editorTools.map((tool) => [tool, [`selectTool ${tool}`]]),
      ),
      "move-up": ["moveDrawing -1 false"],
      "move-down": ["moveDrawing 1 false"],
      erasing: ["toggleErase"],
      fill: ["toggleFill"],
      finish: ["finishPath"],
      choose: ["choosePicture"],
      "move-picture": ["toggleMove"],
      "picture-larger": ["scalePictureStep true"],
      "picture-smaller": ["scalePictureStep false"],
      ink: ["toggleConvert"],
      remove: ["removePicture"],
      light: ["toggleLight"],
      apply: ["applyInk"],
      cancel: ["cancelInk"],
      "size-0": ["setSize 6"],
      "size-1": ["setSize 12"],
      "size-2": ["setSize 18"],
      "size-3": ["setSize 24"],
    });
    // Shift moves the drawing by a cell, and changes nothing else.
    expect(ran(true)).toEqual({
      ...plain,
      "move-up": ["moveDrawing -1 true"],
      "move-down": ["moveDrawing 1 true"],
    });
  });
});

describe("buttonStates", () => {
  /** A new editor's: Draw, nothing drawn, no picture. */
  const opened: ButtonInputs = {
    tool: "draw",
    shapes: startingShapes,
    moving: false,
    picture: false,
    converting: undefined,
    inkOpen: false,
    applying: false,
    guides: true,
    grid: false,
    snap: false,
    canEndFlat: false,
    flatEnds: false,
    zoomed: false,
    width: 12,
    canUndo: false,
    canRedo: false,
    placing: false,
    placingPath: false,
    empty: true,
    saving: false,
  };
  const states = (changes: Partial<ButtonInputs>): ButtonStates =>
    buttonStates({ ...opened, ...changes });
  const settingsIds = controls
    .filter((control) => control.tools !== undefined)
    .map(({ id }) => id);

  it("says what a new editor's buttons show", () => {
    expect(buttonStates(opened)).toEqual({
      pressed: {
        move: false,
        draw: true,
        erase: false,
        ellipse: false,
        polygon: false,
        path: false,
        trace: false,
        erasing: false,
        fill: false,
        "move-picture": false,
        ink: false,
        light: false,
        guides: true,
        grid: false,
        snap: false,
        "flat-ends": false,
        zoom: false,
      },
      disabled: {
        finish: true,
        "move-picture": true,
        "picture-larger": true,
        "picture-smaller": true,
        remove: true,
        ink: true,
        apply: false,
        snap: true,
        "flat-ends": true,
        undo: true,
        redo: true,
        "move-up": true,
        "move-down": true,
        save: false,
        next: false,
      },
      shown: {
        size: true,
        ...Object.fromEntries(settingsIds.map((id) => [id, false])),
      },
      tool: "draw",
      width: 12,
      convertBar: false,
      threshold: undefined,
      hint: "",
    });
  });

  it("presses the tool chosen alone, whatever the picture does", () => {
    for (const tool of editorTools) {
      for (const moving of [false, true]) {
        const { pressed } = states({ tool, picture: true, moving });
        expect(editorTools.filter((other) => pressed[other])).toEqual([tool]);
        expect(pressed["move-picture"]).toBe(moving);
      }
    }
  });

  it("shows each tool's settings in its row, and the size for the tools that draw", () => {
    const shown = (tool: (typeof editorTools)[number]): string[] => {
      const record = states({
        tool,
        width: ["move", "trace"].includes(tool) ? undefined : 12,
      }).shown;
      return Object.keys(record).filter((id) => record[id]);
    };
    expect(shown("move")).toEqual(["move-up", "move-down"]);
    expect(shown("draw")).toEqual(["size"]);
    expect(shown("erase")).toEqual(["size"]);
    expect(shown("ellipse")).toEqual(["size", "erasing", "fill"]);
    expect(shown("polygon")).toEqual(["size", "erasing", "fill"]);
    expect(shown("path")).toEqual(["size", "erasing", "fill", "finish"]);
    expect(shown("trace")).toEqual([
      "choose",
      "move-picture",
      "picture-larger",
      "picture-smaller",
      "ink",
      "remove",
    ]);
    expect(states({ tool: "path" }).tool).toBe("path");
  });

  it("shows each shape's own toggles, and none for another tool", () => {
    const shapes = withToggles(
      withToggles(startingShapes, "ellipse", { erase: true }),
      "path",
      { fill: true },
    );
    expect(states({ tool: "ellipse", shapes }).pressed).toMatchObject({
      erasing: true,
      fill: false,
    });
    expect(states({ tool: "polygon", shapes }).pressed).toMatchObject({
      erasing: false,
      fill: false,
    });
    expect(states({ tool: "path", shapes }).pressed).toMatchObject({
      erasing: false,
      fill: true,
    });
    for (const tool of ["move", "draw", "erase", "trace"] as const) {
      expect(states({ tool, shapes }).pressed).toMatchObject({
        erasing: false,
        fill: false,
      });
    }
  });

  it("offers Snap with the grid, and shows it on only then", () => {
    expect(states({ snap: true })).toMatchObject({
      pressed: { snap: false },
      disabled: { snap: true },
    });
    expect(states({ grid: true })).toMatchObject({
      pressed: { snap: false },
      disabled: { snap: false },
    });
    expect(states({ grid: true, snap: true }).pressed).toMatchObject({
      snap: true,
    });
  });

  it("offers Flat ends where strokes can end flat, and shows it on only then", () => {
    expect(states({ flatEnds: true })).toMatchObject({
      pressed: { "flat-ends": false },
      disabled: { "flat-ends": true },
    });
    expect(states({ canEndFlat: true })).toMatchObject({
      pressed: { "flat-ends": false },
      disabled: { "flat-ends": false },
    });
    expect(states({ canEndFlat: true, flatEnds: true }).pressed).toMatchObject({
      "flat-ends": true,
    });
  });

  it("offers the picture's buttons once there is a picture, and says what it is for", () => {
    const tracing = states({ picture: true });
    expect(tracing.disabled).toMatchObject({
      "move-picture": false,
      "picture-larger": false,
      "picture-smaller": false,
      remove: false,
      ink: false,
    });
    expect(tracing.hint).toBe(pictureHints.tracing);
    expect(states({ tool: "trace", picture: true }).hint).toBe(
      pictureHints.tracing,
    );
    expect(tracing.convertBar).toBe(false);
    // Make ink shows on only while it is open.
    expect(tracing.pressed.ink).toBe(false);
  });

  it("says what Move and Trace are for in the hint, and nothing for a tool that draws", () => {
    expect(states({ tool: "move" }).hint).toBe(moveHint);
    expect(states({ tool: "move", picture: true }).hint).toBe(moveHint);
    expect(states({ tool: "trace" }).hint).toBe(pictureHints.none);
    for (const tool of [
      "draw",
      "erase",
      "ellipse",
      "polygon",
      "path",
    ] as const) {
      expect(states({ tool }).hint).toBe("");
    }
  });

  it("shows the row that makes ink, its threshold, Light ink, and Apply while it runs", () => {
    const making = states({
      tool: "trace",
      picture: true,
      converting: { threshold: 140, light: false },
      inkOpen: true,
    });
    expect(making).toMatchObject({
      pressed: { ink: true, light: false },
      disabled: { apply: false },
      convertBar: true,
      threshold: 140,
      hint: pictureHints.making,
    });
    expect(
      states({
        tool: "trace",
        picture: true,
        converting: { threshold: 90, light: true },
        applying: true,
      }),
    ).toMatchObject({
      pressed: { light: true },
      disabled: { apply: true },
      threshold: 90,
    });
  });

  it("shows Make ink as it will be once the pointer is let go, and its row as it is", () => {
    // Asked to open while the pointer is pressed to draw.
    expect(states({ picture: true, inkOpen: true })).toMatchObject({
      pressed: { ink: true },
      convertBar: false,
      threshold: undefined,
      hint: pictureHints.tracing,
    });
    // Asked to close.
    expect(
      states({
        picture: true,
        converting: { threshold: 140, light: false },
        inkOpen: false,
      }),
    ).toMatchObject({
      pressed: { ink: false },
      convertBar: true,
      threshold: 140,
      hint: pictureHints.making,
    });
  });

  it("moves the drawing up and down when it holds something, but not while making ink", () => {
    expect(states({ empty: false }).disabled).toMatchObject({
      "move-up": false,
      "move-down": false,
    });
    expect(
      states({
        empty: false,
        picture: true,
        converting: { threshold: 140, light: false },
      }).disabled,
    ).toMatchObject({ "move-up": true, "move-down": true });
  });

  it("offers Undo for a step or a corner to take back, and Redo for a step to bring back", () => {
    expect(states({ canUndo: true }).disabled.undo).toBe(false);
    expect(states({ placing: true }).disabled.undo).toBe(false);
    expect(states({ canRedo: true }).disabled.redo).toBe(false);
    expect(states({ placing: true }).disabled.redo).toBe(true);
  });

  it("offers Finish path for a path being placed or adjusted alone", () => {
    expect(states({ tool: "path" }).disabled.finish).toBe(true);
    // A polygon being placed is not a path.
    expect(states({ tool: "polygon", placing: true }).disabled.finish).toBe(
      true,
    );
    expect(
      states({ tool: "path", placing: true, placingPath: true }).disabled
        .finish,
    ).toBe(false);
  });

  it("holds Save and Next while a save runs", () => {
    expect(states({ saving: true }).disabled).toMatchObject({
      save: true,
      next: true,
    });
  });

  it("shows the guides, the grid, Zoom, and the size as they are", () => {
    expect(
      states({ guides: false, grid: true, zoomed: true }).pressed,
    ).toMatchObject({ guides: false, grid: true, zoom: true });
    for (const width of brushWidths) {
      expect(states({ width }).width).toBe(width);
    }
    expect(states({ tool: "move", width: undefined })).toMatchObject({
      width: undefined,
      shown: { size: false },
    });
  });

  it("names the same buttons whatever the editor holds, and none without a state", () => {
    const ids = (record: Readonly<Record<string, boolean>>): string[] =>
      Object.keys(record).sort();
    const busy = states({
      tool: "trace",
      shapes: withToggles(startingShapes, "path", { erase: true, fill: true }),
      picture: true,
      moving: true,
      converting: { threshold: 1, light: true },
      saving: true,
      width: undefined,
    });
    expect(ids(busy.pressed)).toEqual(ids(buttonStates(opened).pressed));
    expect(ids(busy.disabled)).toEqual(ids(buttonStates(opened).disabled));
    expect(ids(busy.shown)).toEqual(ids(buttonStates(opened).shown));
    // A button that has no state of its own, as Save's pressed or Help's
    // either, has no entry, so the editor leaves its attributes alone.
    for (const id of ["save", "next", "help", "clear", "fit", "copy"]) {
      expect(busy.pressed[id]).toBeUndefined();
    }
    for (const id of ["draw", "help", "clear", "fit", "copy", "light"]) {
      expect(busy.disabled[id]).toBeUndefined();
    }
    // And every entry is for a button the editor has, or its size.
    const buttons = controls.map(({ id }) => id);
    for (const id of [
      ...ids(busy.pressed),
      ...ids(busy.disabled),
      ...ids(busy.shown).filter((id) => id !== "size"),
    ]) {
      expect(buttons).toContain(id);
    }
  });
});

describe("quickStart", () => {
  const text = [quickStart.intro, ...quickStart.steps].join("\n");

  it("gives a button its key wherever it names the two together", () => {
    let named = 0;
    for (const control of controls) {
      if (control.keys.length === 0 || control.id.startsWith("size-")) {
        continue;
      }
      const name = control.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      for (const match of text.matchAll(
        new RegExp(`\\b${name} \\(([^)]+)\\)`, "g"),
      )) {
        expect(match[1], control.text).toBe(shownKey(control));
        named++;
      }
    }
    expect(named).toBeGreaterThan(10);
  });

  it("names the scale's ends and the widths the keys choose", () => {
    expect(text).toContain(
      `from ${String(brushWidths[0])} to ${String(brushWidths.at(-1))}:`,
    );
    const sizes = controls.filter(({ id }) => id.startsWith("size-"));
    expect(sizes.map(shownKey)).toEqual(["1", "2", "3", "4"]);
    expect(text).toContain("the keys 1 to 4 choose 6, 12, 18, and 24.");
  });
});
