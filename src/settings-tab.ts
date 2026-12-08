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
  guideSettings,
  settingKeys,
  symbolFolderProblem,
  symbolScaleRange,
  triggerProblem,
  type SettingKey,
  type Settings,
} from "./settings.ts";

/** Each of the font's lines, as the settings name it. */
const guideLabels: Readonly<Record<GuideName, string>> = {
  ascender: "Ascender line",
  "cap height": "Cap height line",
  "x-height": "x-height line",
  baseline: "Baseline",
  descender: "Descender line",
};

/** What each line marks, and the colour the editor draws it in. */
const guideDescriptions: Readonly<Record<GuideName, string>> = {
  ascender: "The font's upper extent, shown in purple.",
  "cap height": "The top of a capital such as H, shown in blue.",
  "x-height": "The top of a lowercase letter such as x, shown in green.",
  baseline: "Where letters sit, shown as a solid orange line.",
  descender: "The font's lower extent, shown in pink.",
};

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
    return [
      {
        name: "Ink size",
        desc: "Height in text, relative to the usual line height. A size written in an embed is kept.",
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
      {
        name: "Insert trigger",
        desc: "Type these characters in a note, then part of an ink's name, reading, or translation, to find inks to insert.",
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
        desc: "The vault folder where new inks are saved. It is created when you save your first ink there. Leave this blank to use Obsidian's attachment location.",
        aliases: ["attachment folder", "location"],
        control: {
          type: "text",
          key: "symbolFolder",
          defaultValue: defaultSettings.symbolFolder,
          placeholder: "Same as new attachments",
          validate: (value) => symbolFolderProblem(value),
        },
      },
      {
        name: "Brush size",
        desc: "The size every tool starts with in a new editor, as the brush's width in drawing pixels. Next keeps the sizes chosen.",
        control: {
          type: "dropdown",
          key: "brushWidth",
          defaultValue: String(defaultSettings.brushWidth),
          options: Object.fromEntries(
            brushWidths.map((width) => [String(width), String(width)]),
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
      {
        name: "Grid size",
        desc: "How many cells of the editor's grid span the x-height of the note's font; more make a finer grid, and Zoom shows twice as many. The grid's rows also pass through each line turned on under Guides.",
        aliases: ["snap", "cells"],
        control: {
          type: "slider",
          key: "gridCells",
          defaultValue: defaultSettings.gridCells,
          min: gridCellRange.min,
          max: gridCellRange.max,
          step: 1,
        },
      },
      {
        name: "Editor buttons",
        desc: "What the editor's buttons show. Icons only, the default, leaves the most room to draw; each button still names itself and its shortcut when pointed at.",
        aliases: ["icons", "toolbar", "labels"],
        control: {
          type: "dropdown",
          key: "buttonLabels",
          defaultValue: defaultSettings.buttonLabels,
          options: { ...buttonLabelNames },
        },
      },
      {
        type: "group",
        heading: "Guides",
        items: [
          {
            name: "Show in a new editor",
            desc: "A new editor shows the lines turned on below to draw on. G shows or hides them there.",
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
