// Inkline's settings: what they are, what they start as, and how the data
// stored for them is read back. A plain module, so that unit tests can check
// it; settings-tab.ts shows them.

import {
  brushWidths,
  defaultBrushWidth,
  legacyBrushWidths,
  nearestBrushWidth,
} from "./editor/brushes.ts";
import { isButtonLabels, type ButtonLabels } from "./editor/buttons.ts";
import {
  defaultGridCells,
  gridCellRange,
  guideNames,
  type GuideName,
} from "./editor/guides.ts";
import { chooseFolder } from "./notes/names.ts";

/**
 * The editors an ink opens in: the full editor in a tab of its own, or the
 * quick editor over the note.
 */
export const editorModes = ["tab", "modal"] as const;
export type EditorMode = (typeof editorModes)[number];

/** Whether `value` names one of the {@link editorModes}. */
export function isEditorMode(value: unknown): value is EditorMode {
  return editorModes.some((mode) => mode === value);
}

/** Inkline's settings. */
export interface Settings {
  /** What starts typing a symbol's name in a note, as `;;tower`. */
  readonly trigger: string;
  /**
   * The folder in the vault for new symbols, or empty to put them where
   * Obsidian puts a note's new attachments.
   */
  readonly symbolFolder: string;
  /**
   * The editor an ink's menu and the library open it in. Whatever this says,
   * what opens an ink at its place in a note, as double-clicking it does,
   * opens the quick editor, which can insert there.
   */
  readonly editorMode: EditorMode;
  /**
   * The brush width a new editor starts with, in drawing pixels, on the
   * scale in brushes.ts.
   */
  readonly brushWidth: number;
  /**
   * The brush a new editor starts with as versions before the scale store
   * it, by its position among the four sizes S, M, L, and XL. This version
   * reads it only when `brushWidth` is not stored, and never changes it, so
   * that going back to such a version finds the size chosen there.
   */
  readonly brushSize: number;
  /**
   * Whether the editor's tools share one brush width, so that setting it in
   * one sets it in all, or each keeps its own.
   */
  readonly sharedBrushSize: boolean;
  /** How many grid cells span the font's x-height in the editor. */
  readonly gridCells: number;
  /** What the editor's buttons show: icons, text, or both. */
  readonly buttonLabels: ButtonLabels;
  /** Whether a new editor starts with its guides shown. */
  readonly guides: boolean;
  /** Which of the font's lines the guides show. */
  readonly ascenderGuide: boolean;
  readonly capHeightGuide: boolean;
  readonly xHeightGuide: boolean;
  readonly baselineGuide: boolean;
  readonly descenderGuide: boolean;
  /** A symbol's height in text, as a percentage of the usual line height. */
  readonly symbolScale: number;
  /** Whether symbols take the text's colour rather than their stored pixels. */
  readonly textColor: boolean;
}

/** The settings Inkline starts with, and what a value it cannot read becomes. */
export const defaultSettings: Settings = {
  trigger: ";;",
  symbolFolder: "",
  editorMode: "tab",
  brushWidth: defaultBrushWidth,
  brushSize: 1,
  sharedBrushSize: true,
  gridCells: defaultGridCells,
  buttonLabels: "icons",
  guides: true,
  ascenderGuide: true,
  capHeightGuide: true,
  xHeightGuide: true,
  baselineGuide: true,
  descenderGuide: true,
  symbolScale: 100,
  textColor: true,
};

/**
 * What Symbol size may be, as a percentage of the usual line height: the
 * slider's range and step, the values read back from stored data, and the
 * largest size the lists of symbols are made for.
 */
export const symbolScaleRange = { min: 50, max: 400, step: 5 } as const;

/**
 * The guide's home page, which the settings tab links to: the latest public
 * release's guide, checked against this checkout's in `test/unit/docs.test.ts`.
 */
export const guideUrl = "https://viell-dev.github.io/slop-inkline/";

/**
 * Brush size's choices in the settings tab, as plain numbers; the setting's
 * description says what the numbers measure.
 */
export const brushWidthOptions: Readonly<Record<string, string>> =
  Object.fromEntries(
    brushWidths.map((width) => [String(width), String(width)]),
  );

/**
 * The settings tab's descriptions, with the numeric settings' defaults read
 * from `defaults` so they cannot drift from it.
 */
export function settingDescriptions(defaults: Settings = defaultSettings): {
  readonly trigger: string;
  readonly symbolFolder: string;
  readonly symbolScale: string;
  readonly textColor: string;
  readonly buttonLabels: string;
  readonly brushWidth: string;
  readonly sharedBrushSize: string;
  readonly gridCells: string;
  readonly guides: string;
} {
  return {
    trigger:
      "Type these characters in a note, then part of an ink's name, reading, or translation, to list inks to insert. Change them if you type these characters for something else.",
    symbolFolder:
      "The vault folder where new inks are saved, created with the first one. Leave this blank to save them where Obsidian puts new attachments.",
    symbolScale: `How tall inks show in notes, the editor's preview, and the lists of inks. At 100%, an ink is as tall as a line of text, 1.5 times the font size. An embed with a size of its own keeps it. Default: ${String(defaults.symbolScale)}%`,
    textColor:
      "Symbols take the color of the text around them. Turn this off to show their stored gray pixels.",
    buttonLabels:
      "What the editor's buttons show. Icons only leaves the most room to draw, and each button still shows its name and shortcut when you point at it.",
    brushWidth: `The width each tool's brush starts with in pixels in a new editor. Every ink is 192 drawing pixels tall. Default: ${String(defaults.brushWidth)}`,
    sharedBrushSize:
      "Draw, Erase, and the shapes use one brush size, so changing it in one tool changes it in all. Turn this off to have each tool keep its own size.",
    gridCells: `How many grid cells fit in the height of a lowercase x in the note's font. More cells make a finer grid. Default: ${String(defaults.gridCells)}`,
    guides:
      "A new editor shows the font's lines turned on below to draw on. G shows or hides them there.",
  };
}

/** The most characters a trigger may have. */
const maxTrigger = 8;

/**
 * Why `trigger` cannot start typing a symbol's name, or undefined if it
 * can. It needs one to eight characters, none of them a space or the link
 * syntax that ends a name (`[`, `]`, `|`), and one at least that is neither
 * a letter nor a digit, so that ordinary words never start a list.
 */
export function triggerProblem(trigger: string): string | undefined {
  const characters = Array.from(trigger);
  if (characters.length === 0) return "A trigger needs at least one character.";
  if (characters.length > maxTrigger) {
    return `A trigger has at most ${String(maxTrigger)} characters.`;
  }
  if (/\s/u.test(trigger)) return "A trigger cannot hold a space.";
  if (/[[\]|]/u.test(trigger)) return "A trigger cannot hold [, ], or |.";
  if (/^[\p{L}\p{N}\p{M}]+$/u.test(trigger)) {
    return "A trigger needs a character that is not a letter or a digit.";
  }
  return undefined;
}

/**
 * Why `folder` cannot be the folder for new symbols, as `chooseFolder`
 * says, or undefined if it can.
 */
export function symbolFolderProblem(folder: string): string | undefined {
  const chosen = chooseFolder(folder);
  return "reason" in chosen ? chosen.reason : undefined;
}

/** The keys of the settings, as the settings tab stores them. */
export type SettingKey = keyof Settings;

/** Every setting's key. */
export const settingKeys: readonly SettingKey[] = [
  "trigger",
  "symbolFolder",
  "editorMode",
  "brushWidth",
  "brushSize",
  "sharedBrushSize",
  "gridCells",
  "buttonLabels",
  "guides",
  "ascenderGuide",
  "capHeightGuide",
  "xHeightGuide",
  "baselineGuide",
  "descenderGuide",
  "symbolScale",
  "textColor",
];

/**
 * `settings` with `key` set to `value`, or undefined if `value` is not one
 * that `key` can hold: a trigger as {@link triggerProblem} allows, a folder as
 * `chooseFolder` writes it, a brush width, which comes to the nearest on the
 * scale, a position among the four sizes before it, a count of grid cells, a
 * choice of editor or of what buttons show, a size, or a boolean.
 */
export function withSetting(
  settings: Settings,
  key: SettingKey,
  value: unknown,
): Settings | undefined {
  switch (key) {
    case "trigger":
      return typeof value === "string" && triggerProblem(value) === undefined
        ? { ...settings, trigger: value }
        : undefined;
    case "symbolFolder": {
      if (typeof value !== "string") return undefined;
      const chosen = chooseFolder(value);
      return "folder" in chosen
        ? { ...settings, symbolFolder: chosen.folder }
        : undefined;
    }
    case "brushWidth": {
      // The settings tab's list holds its choices as text.
      const width = wholeNumber(value);
      return width !== undefined && width > 0
        ? { ...settings, brushWidth: nearestBrushWidth(width) }
        : undefined;
    }
    case "brushSize": {
      const index = wholeNumber(value);
      return index !== undefined &&
        index >= 0 &&
        index < legacyBrushWidths.length
        ? { ...settings, brushSize: index }
        : undefined;
    }
    case "gridCells":
      return typeof value === "number" &&
        Number.isInteger(value) &&
        value >= gridCellRange.min &&
        value <= gridCellRange.max
        ? { ...settings, gridCells: value }
        : undefined;
    case "editorMode":
      return isEditorMode(value)
        ? { ...settings, editorMode: value }
        : undefined;
    case "buttonLabels":
      return isButtonLabels(value)
        ? { ...settings, buttonLabels: value }
        : undefined;
    case "symbolScale":
      return typeof value === "number" &&
        Number.isInteger(value) &&
        value >= symbolScaleRange.min &&
        value <= symbolScaleRange.max &&
        value % symbolScaleRange.step === 0
        ? { ...settings, symbolScale: value }
        : undefined;
    case "sharedBrushSize":
    case "guides":
    case "ascenderGuide":
    case "capHeightGuide":
    case "xHeightGuide":
    case "baselineGuide":
    case "descenderGuide":
    case "textColor":
      return typeof value === "boolean"
        ? { ...settings, [key]: value }
        : undefined;
  }
}

/** `value` as a whole number, from a number or its digits, if it is one. */
function wholeNumber(value: unknown): number | undefined {
  const number =
    typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return typeof number === "number" && Number.isInteger(number)
    ? number
    : undefined;
}

/**
 * The settings `data` holds, as `loadData` gives what was stored: each one
 * it holds and can hold, and the default for any other, so that data from
 * another version, or edited by hand, never stops Inkline from loading.
 * Without a brush width it can hold, as from a version before the scale,
 * the brush width is that of the size a stored `brushSize` names, so that 0,
 * 1, 2, and 3, S, M, L, and XL, become 6, 12, 18, and 24; with neither, it is
 * the default.
 */
export function readSettings(data: unknown): Settings {
  let settings = defaultSettings;
  if (typeof data !== "object" || data === null) return settings;
  const read = new Set<SettingKey>();
  for (const key of settingKeys) {
    if (!Object.hasOwn(data, key)) continue;
    const next = withSetting(settings, key, Reflect.get(data, key));
    if (next === undefined) continue;
    settings = next;
    read.add(key);
  }
  if (read.has("brushWidth") || !read.has("brushSize")) return settings;
  const legacy = legacyBrushWidths[settings.brushSize];
  return legacy === undefined
    ? settings
    : { ...settings, brushWidth: nearestBrushWidth(legacy) };
}

/** The setting that shows each of the font's lines among the guides. */
export const guideSettings: Readonly<Record<GuideName, SettingKey>> = {
  ascender: "ascenderGuide",
  "cap height": "capHeightGuide",
  "x-height": "xHeightGuide",
  baseline: "baselineGuide",
  descender: "descenderGuide",
};

/** The font's lines that `settings` show among the guides. */
export function shownGuides(settings: Settings): ReadonlySet<GuideName> {
  return new Set(
    guideNames.filter((name) => settings[guideSettings[name]] === true),
  );
}
