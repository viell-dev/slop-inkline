// Inkline's settings tab, built from Obsidian's declarative definitions;
// settings.ts says what each setting may hold.

import {
  PluginSettingTab,
  type App,
  type Plugin,
  type SettingDefinitionItem,
} from "obsidian";
import { brushWidths } from "./editor/brushes.ts";
import { buttonLabelNames } from "./editor/buttons.ts";
import { gridCellRange, guideNames, type GuideName } from "./editor/guides.ts";
import {
  defaultSettings,
  gridSizeGuide,
  guideSettings,
  settingKeys,
  symbolFolderProblem,
  symbolScaleRange,
  triggerProblem,
  type EditorMode,
  type SettingKey,
  type Settings,
} from "./settings.ts";

/** Each editor an ink can open in, as Default editor mode names it. */
const editorModeNames: Readonly<Record<EditorMode, string>> = {
  tab: "Full editor in a tab",
  modal: "Quick editor in a dialog",
};

/** Each of the font's lines, as the settings name it. */
const guideLabels: Readonly<Record<GuideName, string>> = {
  ascender: "Ascender line",
  "cap height": "Cap height line",
  "x-height": "x-height line",
  baseline: "Baseline",
  descender: "Descender line",
};

/** What each line marks, and the color the editor draws it in. */
const guideDescriptions: Readonly<Record<GuideName, string>> = {
  ascender: "The font's upper extent, shown in purple.",
  "cap height": "The top of a capital such as H, shown in blue.",
  "x-height": "The top of a lowercase letter such as x, shown in green.",
  baseline: "Where letters sit, shown as a solid orange line.",
  descender: "The font's lower extent, shown in pink.",
};

/**
 * Grid size's description: what the number means, and a link to the guide,
 * which explains how the grid's rows follow the guides and Zoom.
 */
function gridDescription(): DocumentFragment {
  return createFragment((fragment) => {
    fragment.appendText(
      "How many grid cells fit in the height of a lowercase x in the note's font. More cells make a finer grid. See ",
    );
    fragment.createEl("a", { text: "how the grid works", href: gridSizeGuide });
    fragment.appendText(".");
  });
}

/** What the tab needs of the plugin: its settings, and a way to change one. */
export interface SettingsHost {
  readonly settings: () => Settings;
  /** Sets and stores one setting; false if it cannot hold `value`. */
  readonly change: (key: SettingKey, value: unknown) => Promise<boolean>;
}

/** Whether `key` names one of Inkline's settings. */
function isSettingKey(key: string): key is SettingKey {
  return settingKeys.some((known) => known === key);
}

/** Inkline's settings, in Obsidian's settings. */
export class InklineSettingTab extends PluginSettingTab {
  readonly #host: SettingsHost;

  constructor(app: App, plugin: Plugin, host: SettingsHost) {
    super(app, plugin);
    this.#host = host;
  }

  override getSettingDefinitions(): SettingDefinitionItem[] {
    // Grouped as Obsidian's guidelines for plugin settings say: the settings
    // for the whole plugin first, without a heading, then a heading for each
    // part of Inkline that has settings of its own.
    return [
      {
        name: "Insert trigger",
        desc: "Type these characters in a note, then part of an ink's name, reading, or translation, to list inks to insert. Change them if you type these characters for something else.",
        aliases: ["type to insert", "suggest"],
        control: {
          type: "text",
          key: "trigger",
          defaultValue: defaultSettings.trigger,
          placeholder: defaultSettings.trigger,
          validate: (value) => triggerProblem(value),
        },
      },
      {
        name: "Ink folder",
        desc: "The vault folder where new inks are saved, created with the first one. Leave this blank to save them where Obsidian puts new attachments.",
        aliases: ["symbol folder", "attachment folder", "location"],
        control: {
          type: "text",
          key: "symbolFolder",
          defaultValue: defaultSettings.symbolFolder,
          placeholder: "Same as new attachments",
          validate: (value) => symbolFolderProblem(value),
        },
      },
      {
        type: "group",
        heading: "Appearance",
        items: [
          {
            name: "Ink size",
            desc: "How tall inks show in notes, the editor's preview, and the lists of inks. At 100%, an ink is as tall as a line of text, 1.5 times the font size. An embed with a size of its own keeps it.",
            aliases: ["symbol size", "scale", "height"],
            control: {
              type: "slider",
              key: "symbolScale",
              defaultValue: defaultSettings.symbolScale,
              min: symbolScaleRange.min,
              max: symbolScaleRange.max,
              step: symbolScaleRange.step,
              displayFormat: (value) => `${String(value)}%`,
            },
          },
          {
            name: "Text color",
            desc: "Symbols take the color of the text around them. Turn this off to show their stored gray pixels.",
            control: {
              type: "toggle",
              key: "textColor",
              defaultValue: defaultSettings.textColor,
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Editor",
        items: [
          {
            name: "Default editor mode",
            desc: "Where an ink opens from its menu or the library. Double-clicking an ink in a note, Create and insert ink, and drawing a new ink from the insert trigger always use the quick editor, which can put the ink in the note.",
            aliases: ["tab", "modal", "quick editor", "full editor"],
            control: {
              type: "dropdown",
              key: "editorMode",
              defaultValue: defaultSettings.editorMode,
              options: { ...editorModeNames },
            },
          },
          {
            name: "Editor buttons",
            desc: "What the editor's buttons show. Icons only leaves the most room to draw, and each button still shows its name and shortcut when you point at it.",
            aliases: ["icons", "toolbar", "labels"],
            control: {
              type: "dropdown",
              key: "buttonLabels",
              defaultValue: defaultSettings.buttonLabels,
              options: { ...buttonLabelNames },
            },
          },
          {
            name: "Brush size",
            desc: "The width each tool's brush starts with in a new editor. Every ink is 192 drawing pixels tall.",
            aliases: ["width", "stroke"],
            control: {
              type: "dropdown",
              key: "brushWidth",
              defaultValue: String(defaultSettings.brushWidth),
              options: Object.fromEntries(
                brushWidths.map((width) => [
                  String(width),
                  `${String(width)} drawing pixels`,
                ]),
              ),
            },
          },
          {
            name: "Shared brush size",
            desc: "Draw, Erase, and the shapes use one brush size, so changing it in one tool changes it in all. Turn this off to have each tool keep its own size.",
            aliases: ["sync", "same size"],
            control: {
              type: "toggle",
              key: "sharedBrushSize",
              defaultValue: defaultSettings.sharedBrushSize,
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Grid and guides",
        items: [
          {
            name: "Grid size",
            desc: gridDescription(),
            aliases: ["snap", "cells"],
            control: {
              type: "slider",
              key: "gridCells",
              defaultValue: defaultSettings.gridCells,
              min: gridCellRange.min,
              max: gridCellRange.max,
              step: 1,
              // A no-break space, as the value's label is narrow enough for
              // the unit to wrap under the number.
              displayFormat: (value) => `${String(value)}\u00a0cells`,
            },
          },
          {
            name: "Show guides in a new editor",
            desc: "A new editor shows the font's lines turned on below to draw on. G shows or hides them there.",
            control: {
              type: "toggle",
              key: "guides",
              defaultValue: defaultSettings.guides,
            },
          },
          ...guideNames.map((guide) => ({
            name: guideLabels[guide],
            desc: guideDescriptions[guide],
            control: {
              type: "toggle" as const,
              key: guideSettings[guide],
              defaultValue: defaultSettings[guideSettings[guide]] === true,
            },
          })),
        ],
      },
    ];
  }

  override getControlValue(key: string): unknown {
    if (!isSettingKey(key)) return undefined;
    const value = this.#host.settings()[key];
    // The dropdown holds its choices as text.
    return key === "brushWidth" ? String(value) : value;
  }

  override async setControlValue(key: string, value: unknown): Promise<void> {
    if (!isSettingKey(key)) return;
    await this.#host.change(key, value);
  }
}
