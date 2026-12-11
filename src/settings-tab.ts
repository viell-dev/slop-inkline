// Inkline's settings tab, built from Obsidian's declarative definitions;
// settings.ts says what each setting may hold.

import {
  PluginSettingTab,
  type App,
  type Plugin,
  type SettingDefinitionItem,
} from "obsidian";
import { buttonLabelNames } from "./editor/control-table.ts";
import { gridCellRange } from "./editor/grid.ts";
import { guideNames, type GuideName } from "./editor/guides.ts";
import {
  brushWidthOptions,
  defaultSettings,
  guideSettings,
  guideUrl,
  settingDescriptions,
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
 * The note at the top of the settings tab, linking to the guide's home page.
 */
function guideNote(): DocumentFragment {
  return createFragment((fragment) => {
    fragment.appendText("See the ");
    fragment.createEl("a", { text: "Inkline user guide", href: guideUrl });
    fragment.appendText(" for how Inkline and these settings work.");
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
    // A note linking to the guide comes first, followed by a General heading
    // for the plugin-wide settings (by the owner's decision in #656) and one
    // heading for each part of Inkline that has settings of its own.
    const descriptions = settingDescriptions();
    return [
      {
        // Obsidian skips a SettingDefinitionEmpty with no control, action, or
        // render, so SettingDefinitionRender shows the note inside the
        // declarative API without overriding display().
        name: "",
        searchable: false,
        render: (setting) => {
          setting.setDesc(guideNote());
        },
      },
      {
        type: "group",
        heading: "General",
        items: [
          {
            name: "Insert trigger",
            desc: descriptions.trigger,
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
            desc: descriptions.symbolFolder,
            aliases: ["symbol folder", "attachment folder", "location"],
            control: {
              type: "text",
              key: "symbolFolder",
              defaultValue: defaultSettings.symbolFolder,
              placeholder: "Same as new attachments",
              validate: (value) => symbolFolderProblem(value),
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Appearance",
        items: [
          {
            name: "Ink size",
            desc: descriptions.symbolScale,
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
            desc: descriptions.textColor,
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
            desc: "Sets the editor used by Edit ink, Create new ink, the ribbon pencil, and a folder's New ink. Creating an ink to insert opens the quick editor. In a note, double-click opens the quick editor and Ctrl+double-click (Cmd on macOS) opens the full editor.",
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
            desc: descriptions.buttonLabels,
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
            desc: descriptions.brushWidth,
            aliases: ["width", "stroke"],
            control: {
              type: "dropdown",
              key: "brushWidth",
              defaultValue: String(defaultSettings.brushWidth),
              options: { ...brushWidthOptions },
            },
          },
          {
            name: "Shared brush size",
            desc: descriptions.sharedBrushSize,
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
            desc: descriptions.gridCells,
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
            desc: descriptions.guides,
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
