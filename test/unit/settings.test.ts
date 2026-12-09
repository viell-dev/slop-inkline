import { describe, expect, it } from "vitest";
import { brushWidths, defaultBrushWidth } from "../../src/editor/brushes.ts";
import { guideNames } from "../../src/editor/guides.ts";
import {
  brushWidthOptions,
  defaultSettings,
  guideSettings,
  readSettings,
  settingDescriptions,
  shownGuides,
  triggerProblem,
  withSetting,
} from "../../src/settings.ts";

describe("triggerProblem", () => {
  it("accepts a trigger of one to eight characters, one not a letter or digit", () => {
    for (const trigger of [";;", "::", "/", "a;", "@sym", "👉", "§§§§§§§§"]) {
      expect(triggerProblem(trigger)).toBeUndefined();
    }
  });

  it("refuses an empty trigger, a long one, and one with a space or link syntax", () => {
    expect(triggerProblem("")).toMatch(/at least one/);
    expect(triggerProblem(";".repeat(9))).toMatch(/at most 8/);
    expect(triggerProblem("; ;")).toMatch(/space/);
    expect(triggerProblem(";\t")).toMatch(/space/);
    for (const trigger of ["[[", ";]", "|"]) {
      expect(triggerProblem(trigger)).toMatch(/\[, \], or \|/);
    }
  });

  it("refuses letters and digits alone, in any script, which words would start", () => {
    for (const trigger of [
      "ab",
      "12",
      "塔",
      "é",
      `e${String.fromCharCode(0x301)}`,
    ]) {
      expect(triggerProblem(trigger)).toMatch(/not a letter or a digit/);
    }
  });
});

describe("withSetting", () => {
  it("sets a value its setting can hold", () => {
    expect(withSetting(defaultSettings, "trigger", "::")).toEqual({
      ...defaultSettings,
      trigger: "::",
    });
    expect(withSetting(defaultSettings, "brushSize", 3)?.brushSize).toBe(3);
    expect(defaultSettings.brushWidth).toBe(11);
    expect(withSetting(defaultSettings, "brushWidth", 15)?.brushWidth).toBe(15);
    // The settings tab's list gives its choice as text, and a width that is
    // not on the scale, as one stored by a version with another scale, comes
    // to the nearest on it.
    expect(withSetting(defaultSettings, "brushWidth", "8")?.brushWidth).toBe(8);
    expect(withSetting(defaultSettings, "brushWidth", 17)?.brushWidth).toBe(18);
    expect(withSetting(defaultSettings, "brushWidth", 1)?.brushWidth).toBe(6);
    expect(withSetting(defaultSettings, "brushWidth", 400)?.brushWidth).toBe(
      24,
    );
    // The dropdown gives its choice as text.
    expect(withSetting(defaultSettings, "brushSize", "0")?.brushSize).toBe(0);
    expect(
      withSetting(defaultSettings, "symbolFolder", " /Notes/Signs/ ")
        ?.symbolFolder,
    ).toBe("Notes/Signs");
    expect(withSetting(defaultSettings, "symbolFolder", "")?.symbolFolder).toBe(
      "",
    );
    expect(withSetting(defaultSettings, "guides", false)?.guides).toBe(false);
    // The tools share one brush size unless it is turned off (#605).
    expect(defaultSettings.sharedBrushSize).toBe(true);
    expect(
      withSetting(defaultSettings, "sharedBrushSize", false)?.sharedBrushSize,
    ).toBe(false);
    expect(withSetting(defaultSettings, "textColor", false)?.textColor).toBe(
      false,
    );
    for (const symbolScale of [50, 75, 100, 150, 200, 205, 300, 400]) {
      expect(
        withSetting(defaultSettings, "symbolScale", symbolScale)?.symbolScale,
      ).toBe(symbolScale);
    }
    expect(defaultSettings.gridCells).toBe(5);
    for (const gridCells of [2, 5, 8, 10]) {
      expect(
        withSetting(defaultSettings, "gridCells", gridCells)?.gridCells,
      ).toBe(gridCells);
    }
    // Icons only by default, after 1.2.0, as it leaves the most room to draw.
    expect(defaultSettings.buttonLabels).toBe("icons");
    for (const buttonLabels of ["both", "icons", "text"]) {
      expect(
        withSetting(defaultSettings, "buttonLabels", buttonLabels)
          ?.buttonLabels,
      ).toBe(buttonLabels);
    }
    // The full editor in a tab by default, the owner's choice in #559.
    expect(defaultSettings.editorMode).toBe("tab");
    for (const editorMode of ["tab", "modal"]) {
      expect(
        withSetting(defaultSettings, "editorMode", editorMode)?.editorMode,
      ).toBe(editorMode);
    }
  });

  it("refuses a value its setting cannot hold", () => {
    for (const [key, value] of [
      ["trigger", "ab"],
      ["trigger", 3],
      ["brushSize", 4],
      ["brushSize", -1],
      ["brushSize", 1.5],
      ["brushSize", "big"],
      ["brushSize", ""],
      ["brushSize", "  "],
      ["brushWidth", 0],
      ["brushWidth", -12],
      ["brushWidth", 12.5],
      ["brushWidth", "12.5"],
      ["brushWidth", "big"],
      ["brushWidth", ""],
      ["brushWidth", Number.NaN],
      ["brushWidth", Number.POSITIVE_INFINITY],
      ["brushWidth", true],
      ["symbolFolder", "../Signs"],
      ["symbolFolder", ".hidden"],
      ["symbolFolder", 3],
      ["guides", 1],
      ["capHeightGuide", "no"],
      ["textColor", "false"],
      ["sharedBrushSize", "false"],
      ["sharedBrushSize", 0],
      ["symbolScale", 0],
      ["symbolScale", 45],
      ["symbolScale", 405],
      ["symbolScale", 113],
      ["symbolScale", 150.5],
      ["symbolScale", "150"],
      ["symbolScale", Number.NaN],
      ["symbolScale", Number.POSITIVE_INFINITY],
      ["gridCells", 1],
      ["gridCells", 11],
      ["gridCells", 4.5],
      ["gridCells", "5"],
      ["gridCells", Number.NaN],
      ["buttonLabels", "icon"],
      ["buttonLabels", "Icons only"],
      ["buttonLabels", ""],
      ["buttonLabels", true],
      ["editorMode", "page"],
      ["editorMode", "Tab"],
      ["editorMode", ""],
      ["editorMode", false],
    ] as const) {
      expect(withSetting(defaultSettings, key, value)).toBeUndefined();
    }
  });
});

describe("readSettings", () => {
  it("starts with the defaults", () => {
    for (const data of [undefined, null, "settings", 3, []]) {
      expect(readSettings(data)).toEqual(defaultSettings);
    }
  });

  it("reads what was stored", () => {
    const stored = {
      trigger: "::",
      symbolFolder: "Notes/Signs",
      editorMode: "modal",
      brushWidth: 14,
      brushSize: 2,
      sharedBrushSize: false,
      gridCells: 8,
      // As stored before Icons only was the default: a stored choice stays.
      buttonLabels: "both",
      guides: false,
      ascenderGuide: true,
      capHeightGuide: false,
      xHeightGuide: true,
      baselineGuide: true,
      descenderGuide: false,
      symbolScale: 150,
      textColor: false,
    };
    expect(readSettings(stored)).toEqual(stored);
    // Earlier versions stored a Pen pressure setting, which is gone.
    expect(readSettings({ ...stored, pressure: false })).toEqual(stored);
  });

  it("starts the brush width from the size an earlier version stored", () => {
    // S, M, L, and XL, by their positions, as versions before the scale
    // store them, keep their widths. M stays 12, not the default 11: those
    // versions store every setting when one changes, so a stored M cannot
    // tell a choice from the default it was, and either keeps its strokes.
    for (const [brushSize, brushWidth] of [
      [0, 6],
      [1, 12],
      [2, 18],
      [3, 24],
    ] as const) {
      expect(readSettings({ brushSize })).toEqual({
        ...defaultSettings,
        brushSize,
        brushWidth,
      });
    }
    // A width stored by this version comes first, and the old size stays as
    // it was, for going back to an earlier version.
    expect(readSettings({ brushSize: 3, brushWidth: 9 })).toMatchObject({
      brushSize: 3,
      brushWidth: 9,
    });
    // A width it cannot read leaves the old size's.
    expect(readSettings({ brushSize: 0, brushWidth: "wide" })).toMatchObject({
      brushSize: 0,
      brushWidth: 6,
    });
    // Neither gives the default.
    expect(readSettings({ brushSize: 7, brushWidth: -1 })).toEqual(
      defaultSettings,
    );
    // So does data that stores no size at all: the default width, not M's,
    // which a change to the default would otherwise not reach.
    expect(readSettings({ guides: false })).toEqual({
      ...defaultSettings,
      guides: false,
    });
    expect(defaultSettings.brushWidth).toBe(defaultBrushWidth);
  });

  // The data.json that 1.2.0 and 1.3.0 write when only the insert trigger is
  // changed: both save every setting, the untouched size, M, among them, as
  // Obsidian's saveData writes it. This text never changes.
  const savedByRelease = {
    "1.2.0": `{
  "trigger": "::",
  "symbolFolder": "",
  "brushSize": 1,
  "gridCells": 5,
  "buttonLabels": "both",
  "guides": true,
  "ascenderGuide": true,
  "capHeightGuide": true,
  "xHeightGuide": true,
  "baselineGuide": true,
  "descenderGuide": true,
  "symbolScale": 100,
  "textColor": true
}`,
    "1.3.0": `{
  "trigger": "::",
  "symbolFolder": "",
  "brushSize": 1,
  "gridCells": 5,
  "buttonLabels": "both",
  "guides": true,
  "ascenderGuide": true,
  "capHeightGuide": true,
  "xHeightGuide": true,
  "baselineGuide": true,
  "descenderGuide": true,
  "symbolScale": 100,
  "textColor": true
}`,
  } as const;

  it.each(Object.entries(savedByRelease))(
    "keeps 12, the old M, for settings %s saved with only another change (#555)",
    (_release, text) => {
      // A saved M stays 12, chosen or not: nothing stored tells the two
      // apart, and either has drawn its strokes at 12 so far.
      expect(readSettings(JSON.parse(text))).toEqual({
        ...defaultSettings,
        trigger: "::",
        // Their default then, saved with the rest.
        buttonLabels: "both",
        brushSize: 1,
        brushWidth: 12,
      });
      // Neither stores Shared brush size, which they did not have, so the
      // tools share one, the default (#605).
      expect(readSettings(JSON.parse(text)).sharedBrushSize).toBe(true);
    },
  );

  it("starts at 11 for settings 1.2.0 or 1.3.0 never saved (#555)", () => {
    // Neither saves its settings until one changes, and Obsidian's loadData
    // gives null for a plugin with no data.json.
    expect(readSettings(null).brushWidth).toBe(11);
    expect(readSettings(null)).toEqual(defaultSettings);
  });

  it("keeps the default for each value it cannot read, and ignores others", () => {
    expect(
      readSettings({
        trigger: "a b",
        brushWidth: "M",
        brushSize: 9,
        gridCells: 0,
        buttonLabels: "none",
        symbolScale: 405,
        size: 2,
        guides: "no",
      }),
    ).toEqual(defaultSettings);
    expect(readSettings({ symbolScale: 400 }).symbolScale).toBe(400);
  });
});

describe("shownGuides", () => {
  it("shows every font line by default, and only those turned on", () => {
    expect([...shownGuides(defaultSettings)]).toEqual([...guideNames]);
    expect([
      ...shownGuides({
        ...defaultSettings,
        ascenderGuide: false,
        descenderGuide: false,
      }),
    ]).toEqual(["cap height", "x-height", "baseline"]);
  });

  it("maps each font line to a setting of its own", () => {
    expect(new Set(Object.values(guideSettings)).size).toBe(guideNames.length);
  });
});

describe("settingDescriptions and brushWidthOptions", () => {
  it("lists Brush size's choices as plain numbers on the scale", () => {
    expect(Object.entries(brushWidthOptions)).toEqual(
      brushWidths.map((width) => [String(width), String(width)]),
    );
  });

  it("reads the numeric settings' defaults from the defaults object", () => {
    const descriptions = settingDescriptions();
    expect(descriptions.symbolScale).toMatch(
      new RegExp(`Default: ${String(defaultSettings.symbolScale)}%$`),
    );
    expect(descriptions.brushWidth).toBe(
      `The width each tool's brush starts with in pixels in a new editor. Every ink is 192 drawing pixels tall. Default: ${String(defaultSettings.brushWidth)}`,
    );
    expect(descriptions.gridCells).toBe(
      `How many grid cells fit in the height of a lowercase x in the note's font. More cells make a finer grid. Default: ${String(defaultSettings.gridCells)}`,
    );
    // Changing the defaults object updates the text, so the descriptions
    // cannot drift from defaultSettings.
    const custom = settingDescriptions({
      ...defaultSettings,
      symbolScale: 150,
      brushWidth: 14,
      gridCells: 8,
    });
    expect(custom.symbolScale).toMatch(/Default: 150%$/);
    expect(custom.brushWidth).toMatch(/Default: 14$/);
    expect(custom.gridCells).toMatch(/Default: 8$/);
  });
});
