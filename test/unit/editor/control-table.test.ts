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
  scopeChords,
  toolName,
  type ButtonInputs,
  type ButtonStates,
  type ControlRow,
  type EditorCommands,
  type ScopeChord,
} from "../../../src/editor/control-table.ts";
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
    for (const id of ["thinner", "take-back", "light", "apply", "cancel"]) {
      for (const labels of ["both", "icons", "text"] as const) {
        expect(buttonFace(id, labels)).toEqual({ icon: undefined, text: true });
      }
    }
  });

  it("has Readings and translations follow the choice", () => {
    expect(buttonFace("readings", "both")).toEqual({
      icon: "languages",
      text: true,
    });
    expect(buttonFace("readings", "icons")).toEqual({
      icon: "languages",
      text: false,
    });
    expect(buttonFace("readings", "text")).toEqual({
      icon: undefined,
      text: true,
    });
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
  it("gives each button its own icon, but Toggle erase Erase's, and the arrows one for each way", () => {
    const {
      erasing,
      "picture-up": pictureUp,
      "picture-down": pictureDown,
      "picture-left": pictureLeft,
      "picture-right": pictureRight,
      "move-right": moveRight,
      ...others
    } = buttonIcons;
    const icons = Object.values(others);
    expect(new Set(icons).size).toBe(icons.length);
    expect(erasing).toBe(buttonIcons.erase);
    // The picture's arrows show while Move's do not, as Toggle erase and
    // Erase never show apart, and look the same way the same.
    expect([pictureUp, pictureDown, pictureLeft, pictureRight]).toEqual([
      buttonIcons["move-up"],
      buttonIcons["move-down"],
      buttonIcons["move-left"],
      moveRight,
    ]);
    // Right, among Move's arrows, and Next, among the saving buttons, both
    // point right.
    expect(moveRight).toBe(buttonIcons.next);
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
    for (const mac of [false, true]) {
      expect(keyText({ modifiers: [], key: "p" }, mac)).toBe("P");
      expect(keyText({ modifiers: ["Shift"], key: "g" }, mac)).toBe("Shift+G");
      expect(keyText({ modifiers: [], key: "1" }, mac)).toBe("1");
      expect(keyText({ modifiers: [], key: "[" }, mac)).toBe("[");
    }
    // The arrow keys as Obsidian writes them in its hotkeys.
    expect(
      ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].map((key) =>
        keyText({ modifiers: [], key }, false),
      ),
    ).toEqual(["↑", "↓", "←", "→"]);
    expect(keyText({ modifiers: ["Shift"], key: "ArrowLeft" }, true)).toBe(
      "Shift+←",
    );
  });

  it("names Mod as the keyboard does: Ctrl on Windows and Linux, Cmd on macOS (#673)", () => {
    const redo = { modifiers: ["Mod", "Shift"], key: "z" } as const;
    expect(keyText(redo, false)).toBe("Ctrl+Shift+Z");
    expect(keyText(redo, true)).toBe("Cmd+Shift+Z");
    const save = { modifiers: ["Mod"], key: "Enter" } as const;
    expect(keyText(save, false)).toBe("Ctrl+Enter");
    expect(keyText(save, true)).toBe("Cmd+Enter");
    // Nothing the editor shows says Mod.
    for (const mac of [false, true]) {
      for (const { keys } of controls) {
        for (const key of keys) expect(keyText(key, mac)).not.toMatch(/Mod/);
      }
    }
  });
});

describe("controls", () => {
  const ids = controls.map(({ id }) => id);

  it("gives each button its own id", () => {
    expect(new Set(ids).size).toBe(ids.length);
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
    expect(row("arrows")).toEqual([
      "picture-up",
      "picture-down",
      "picture-left",
      "picture-right",
    ]);
    expect(row("convert")).toEqual(["light", "apply", "cancel"]);
    expect(row("keys")).toEqual([
      "save-only",
      "thinner",
      "thicker",
      "take-back",
    ]);
  });

  it("gives each tool's settings row its own buttons", () => {
    const settings = (tool: (typeof editorTools)[number]): string[] =>
      controls
        .filter((control) => control.tools?.includes(tool) === true)
        .map(({ id }) => id);
    expect(settings("move")).toEqual([
      "move-up",
      "move-down",
      "move-left",
      "move-right",
    ]);
    expect(settings("draw")).toEqual([]);
    expect(settings("erase")).toEqual([]);
    expect(settings("ellipse")).toEqual(["erasing", "fill", "fill-only"]);
    expect(settings("rectangle")).toEqual(["erasing", "fill", "fill-only"]);
    expect(settings("polygon")).toEqual(["erasing", "fill", "fill-only"]);
    expect(settings("path")).toEqual([
      "erasing",
      "fill",
      "fill-only",
      "finish",
    ]);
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
      "Rectangle",
      "Polygon",
      "Path",
      "Trace",
    ]);
  });

  it("leaves the keys that do more than a button's to the controls", () => {
    // The arrow keys move the drawing, the picture while Move picture is
    // on, or a magnified view, and Enter, on the drawing area alone, also
    // ends a shape being placed.
    for (const control of controls) {
      const apart = control.keys.filter(
        ({ modifiers, key }) =>
          key.startsWith("Arrow") ||
          (key === "Enter" && modifiers.length === 0),
      );
      expect(control.keysApart === true, control.id).toBe(apart.length > 0);
      expect(apart.length, control.id).toBe(
        control.keysApart === true ? control.keys.length : 0,
      );
    }
    expect(
      controls.filter((control) => control.keysApart).map(({ id }) => id),
    ).toEqual([
      "move-up",
      "move-down",
      "move-left",
      "move-right",
      "finish",
      "picture-up",
      "picture-down",
      "picture-left",
      "picture-right",
    ]);
  });

  it("lets the saving keys work while typing, and offers Copy from and Next only where the editor can", () => {
    expect(
      controls.filter((control) => control.anywhere).map(({ id }) => id),
    ).toEqual(["save", "next", "save-only"]);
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
    // Readings and translations is the header's own, and no control.
    for (const id of Object.keys(buttonIcons)) {
      expect([...ids, "readings"]).toContain(id);
    }
  });

  it("runs one command for each button", () => {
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
      toggleFillOnly: record("toggleFillOnly"),
      setSize: record("setSize"),
      stepSize: record("stepSize"),
      undo: record("undo"),
      redo: record("redo"),
      clear: record("clear"),
      takeBack: record("takeBack"),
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
      chosenTool: () => "draw",
      nudgePicture: record("nudgePicture"),
      scalePictureStep: record("scalePictureStep"),
      refocus: record("refocus"),
    };
    const ran = Object.fromEntries(
      controls.map((control) => {
        calls.length = 0;
        control.run(editor);
        return [control.id, [...calls]];
      }),
    );
    expect(ran).toEqual({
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
      "save-only": ["saveOnly"],
      next: ["saveAndNext"],
      ...Object.fromEntries(
        editorTools.map((tool) => [tool, [`selectTool ${tool}`]]),
      ),
      "move-up": ["moveDrawing 0 -1"],
      "move-down": ["moveDrawing 0 1"],
      "move-left": ["moveDrawing -1 0"],
      "move-right": ["moveDrawing 1 0"],
      erasing: ["toggleErase"],
      fill: ["toggleFill"],
      "fill-only": ["toggleFillOnly"],
      finish: ["finishPath"],
      choose: ["choosePicture"],
      "move-picture": ["toggleMove"],
      "picture-larger": ["scalePictureStep true"],
      "picture-smaller": ["scalePictureStep false"],
      ink: ["toggleConvert"],
      remove: ["removePicture"],
      "picture-up": ["nudgePicture 0 -1"],
      "picture-down": ["nudgePicture 0 1"],
      "picture-left": ["nudgePicture -1 0"],
      "picture-right": ["nudgePicture 1 0"],
      light: ["toggleLight"],
      apply: ["applyInk"],
      cancel: ["cancelInk"],
      thinner: ["stepSize false"],
      thicker: ["stepSize true"],
      "take-back": ["takeBack"],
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
        rectangle: false,
        polygon: false,
        path: false,
        trace: false,
        erasing: false,
        fill: false,
        "fill-only": false,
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
        size: false,
        "fill-only": true,
        undo: true,
        redo: true,
        "move-up": true,
        "move-down": true,
        "move-left": true,
        "move-right": true,
        save: false,
        next: false,
      },
      shown: {
        size: true,
        ...Object.fromEntries(settingsIds.map((id) => [id, false])),
      },
      tool: "draw",
      width: 12,
      arrowsRow: false,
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
    expect(shown("move")).toEqual([
      "move-up",
      "move-down",
      "move-left",
      "move-right",
    ]);
    expect(shown("draw")).toEqual(["size"]);
    expect(shown("erase")).toEqual(["size"]);
    expect(shown("ellipse")).toEqual(["size", "erasing", "fill", "fill-only"]);
    expect(shown("rectangle")).toEqual([
      "size",
      "erasing",
      "fill",
      "fill-only",
    ]);
    expect(shown("polygon")).toEqual(["size", "erasing", "fill", "fill-only"]);
    expect(shown("path")).toEqual([
      "size",
      "erasing",
      "fill",
      "fill-only",
      "finish",
    ]);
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

  it("offers Fill only for a filled shape, shows it on only then, and turns Size off with it", () => {
    const only = withToggles(startingShapes, "polygon", { fillOnly: true });
    expect(states({ tool: "polygon", shapes: only })).toMatchObject({
      pressed: { "fill-only": false },
      disabled: { "fill-only": true, size: false },
    });
    const filled = withToggles(only, "polygon", { fill: true });
    expect(states({ tool: "polygon", shapes: filled })).toMatchObject({
      pressed: { fill: true, "fill-only": true },
      disabled: { "fill-only": false, size: true },
      shown: { size: true },
    });
    // Each shape keeps its own.
    expect(states({ tool: "ellipse", shapes: filled })).toMatchObject({
      pressed: { "fill-only": false },
      disabled: { "fill-only": true, size: false },
    });
    expect(states({ tool: "draw", shapes: filled }).disabled.size).toBe(false);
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
      "rectangle",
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

  it("moves the drawing each way when it holds something, but not while making ink", () => {
    const arrows = ["move-up", "move-down", "move-left", "move-right"];
    const disabled = (inputs: Partial<ButtonInputs>) =>
      arrows.map((id) => states(inputs).disabled[id]);
    expect(disabled({ empty: false })).toEqual([false, false, false, false]);
    expect(disabled({})).toEqual([true, true, true, true]);
    expect(
      disabled({
        empty: false,
        picture: true,
        converting: { threshold: 140, light: false },
      }),
    ).toEqual([true, true, true, true]);
  });

  it("shows the picture's arrows while Move picture is on in Trace (#658)", () => {
    expect(states({ tool: "trace", picture: true }).arrowsRow).toBe(false);
    expect(
      states({ tool: "trace", picture: true, moving: true }).arrowsRow,
    ).toBe(true);
    expect(
      states({ tool: "draw", picture: true, moving: true }).arrowsRow,
    ).toBe(false);
    expect(states({ tool: "trace", moving: true }).arrowsRow).toBe(false);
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
      ...ids(busy.shown),
    ].filter((id) => id !== "size")) {
      expect(buttons).toContain(id);
    }
  });
});

/**
 * `chord` as the scope matches it, written as `keyText` writes a chord, with
 * Ctrl as Mod off macOS, where Obsidian takes one for the other.
 */
function chordName(chord: ScopeChord, mac: boolean): string {
  return [
    ...chord.modifiers.map((modifier) =>
      modifier === "Ctrl" && !mac ? "Mod" : modifier,
    ),
    chord.key,
  ].join("+");
}

describe("the editor's keys", () => {
  /** Each control's keys, as the guide writes them. */
  const keyMap = Object.fromEntries(
    controls
      .filter(({ keys }) => keys.length > 0)
      .map(({ id, keys }) => [
        id,
        keys.map((key) => keyText(key, false)).join(", "),
      ]),
  );

  // The map that #554 settled, with #658's arrows and #673's changes, so that
  // a change to it is deliberate.
  it("gives each tool and action the keys #554, #658, and #673 settled", () => {
    expect(keyMap).toEqual({
      help: "?",
      undo: "Ctrl+Z",
      redo: "Ctrl+Shift+Z, Ctrl+Y",
      clear: "Ctrl+Delete, Ctrl+Backspace",
      copy: "C",
      guides: "Shift+G",
      grid: "G",
      snap: "S",
      "flat-ends": "F",
      zoom: "Z",
      fit: "Shift+F",
      save: "Ctrl+Enter",
      next: "Ctrl+Shift+Enter",
      move: "V",
      draw: "D",
      erase: "E",
      ellipse: "O",
      rectangle: "R",
      polygon: "L",
      path: "P",
      trace: "T",
      "move-up": "↑",
      "move-down": "↓",
      "move-left": "←",
      "move-right": "→",
      erasing: "Shift+E",
      fill: "Shift+B",
      "fill-only": "Shift+O",
      finish: "Enter",
      "move-picture": "M",
      "picture-larger": "+",
      "picture-smaller": "-",
      ink: "I",
      "picture-up": "↑",
      "picture-down": "↓",
      "picture-left": "←",
      "picture-right": "→",
      "save-only": "Ctrl+S",
      thinner: "-, [",
      thicker: "+, ]",
      "take-back": "Delete, Backspace",
    });
  });

  it("gives every tool a key", () => {
    for (const tool of editorTools) expect(keyMap[tool], tool).toBeDefined();
  });

  /**
   * The keys that work while `tool` is chosen, as the scope is given them,
   * with the control each runs; the arrow keys and Enter, which the controls
   * register apart, and Esc and Tab, which the frame keeps, as `apart`.
   */
  function keysWhile(
    tool: (typeof editorTools)[number],
    mac = false,
  ): string[][] {
    return controls
      .filter(({ keysFor }) => keysFor?.includes(tool) ?? true)
      .filter(({ keysApart }) => keysApart !== true)
      .flatMap(({ id, keys }) =>
        keys
          .flatMap((key) => scopeChords(key, mac))
          .map((chord) => [chordName(chord, mac), id]),
      );
  }
  const apart = ["Enter", "Escape", "Tab", "Shift+Tab"].concat(
    ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].flatMap((key) => [
      key,
      `Shift+${key}`,
    ]),
  );

  it("runs one control for each key, whichever tool is chosen", () => {
    for (const [tool, mac] of editorTools.flatMap((tool) =>
      [false, true].map((mac) => [tool, mac] as const),
    )) {
      const keys = keysWhile(tool, mac);
      const owners = new Map<string, Set<string>>();
      for (const [key = "", id = ""] of keys) {
        owners.set(key, (owners.get(key) ?? new Set()).add(id));
        expect(apart, `${tool}: ${key}`).not.toContain(key);
      }
      for (const [key, ids] of owners) {
        expect([...ids], `${tool}: ${key}`).toHaveLength(1);
      }
    }
  });

  it("scales the picture with + and − in Trace, and steps the brush elsewhere", () => {
    const owner = (tool: (typeof editorTools)[number], key: string) =>
      keysWhile(tool).find(([shown]) => shown === key)?.[1];
    for (const tool of editorTools) {
      const trace = tool === "trace";
      expect(owner(tool, "+"), tool).toBe(trace ? "picture-larger" : "thicker");
      expect(owner(tool, "="), tool).toBe(trace ? "picture-larger" : "thicker");
      expect(owner(tool, "-"), tool).toBe(
        trace ? "picture-smaller" : "thinner",
      );
      expect(owner(tool, "]"), tool).toBe(trace ? undefined : "thicker");
    }
  });

  /**
   * Obsidian's default hotkeys, as Obsidian 1.14.5 defines them, written as
   * `keyText` writes a chord. None takes a key alone but F1 to F3.
   */
  const obsidianHotkeys = [
    "F1",
    "F2",
    "F3",
    "Shift+F3",
    "Alt+Enter",
    "Ctrl+PageDown",
    "Ctrl+PageUp",
    "Ctrl+Tab",
    "Ctrl+Shift+Tab",
    "Meta+Shift+[",
    "Meta+Shift+]",
    "Mod+,",
    "Mod+/",
    "Mod+;",
    ...["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => `Mod+${n}`),
    ...[
      "B",
      "D",
      "E",
      "F",
      "G",
      "H",
      "I",
      "K",
      "L",
      "N",
      "O",
      "P",
      "S",
      "T",
      "W",
    ].map((letter) => `Mod+${letter}`),
    "Mod+Enter",
    "Mod+Alt+ArrowLeft",
    "Mod+Alt+ArrowRight",
    "Mod+Alt+Enter",
    "Mod+Alt+F",
    "Mod+Alt+Shift+Enter",
    "Mod+Shift+F",
    "Mod+Shift+G",
    "Mod+Shift+N",
    "Mod+Shift+T",
    "Mod+Shift+W",
  ];

  it("shares only two of Obsidian's own hotkeys, which act on a note", () => {
    const all = new Set(
      editorTools.flatMap((tool) =>
        [false, true].flatMap((mac) =>
          keysWhile(tool, mac).map(([key]) => key),
        ),
      ),
    );
    // Mod+S saves, as Obsidian's saves the note; Mod+Enter opens the link
    // at a note's cursor, which the editor has none of. Every other key of
    // Obsidian's still reaches it from the full editor.
    expect(obsidianHotkeys.filter((key) => all.has(key)).sort()).toEqual([
      "Mod+Enter",
      "Mod+S",
    ]);
  });

  it("gives letters as capitals, and signs by the sign typed, with what a layout holds for it", () => {
    const shown = (key: string, ...modifiers: ("Mod" | "Shift")[]) =>
      scopeChords({ modifiers, key }, false).map(({ modifiers, key }) =>
        [...modifiers, key].join("+"),
      );
    // Obsidian matches a capital by the key's code, as on a Russian layout.
    expect(shown("p")).toEqual(["P"]);
    expect(shown("e", "Shift")).toEqual(["Shift+E"]);
    expect(shown("z", "Mod", "Shift")).toEqual(["Mod+Shift+Z"]);
    // Layouts differ in whether a sign takes Shift, or Alt Gr, which is
    // Ctrl and Alt on Windows.
    expect(shown("?")).toEqual([
      "?",
      "Shift+?",
      "Ctrl+Alt+?",
      "Ctrl+Alt+Shift+?",
    ]);
    expect(shown("[")).toEqual([
      "[",
      "Shift+[",
      "Ctrl+Alt+[",
      "Ctrl+Alt+Shift+[",
    ]);
    expect(shown("+")).toEqual([
      "+",
      "Shift++",
      "Ctrl+Alt++",
      "Ctrl+Alt+Shift++",
      "=",
      "Shift+=",
      "Ctrl+Alt+=",
      "Ctrl+Alt+Shift+=",
    ]);
    expect(shown("Delete")).toEqual(["Delete"]);
    expect(shown("Backspace", "Mod")).toEqual(["Mod+Backspace"]);
    // On macOS, Option types the signs that Alt Gr types elsewhere.
    expect(
      scopeChords({ modifiers: [], key: "]" }, true).map(({ modifiers, key }) =>
        [...modifiers, key].join("+"),
      ),
    ).toEqual(["]", "Shift+]", "Alt+]", "Alt+Shift+]"]);
  });

  it("matches a sign only by the sign typed, and a letter also by its key's code (#673)", () => {
    for (const mac of [false, true]) {
      const typed = (key: string) =>
        scopeChords({ modifiers: [], key }, mac).every(
          (chord) => chord.typed === true,
        );
      for (const sign of ["-", "+", "[", "]", "?"]) {
        expect(typed(sign), sign).toBe(true);
      }
      for (const key of ["g", "1"]) {
        expect(
          scopeChords({ modifiers: [], key }, mac).some(
            (chord) => chord.typed === true,
          ),
          key,
        ).toBe(false);
      }
    }
  });
});
