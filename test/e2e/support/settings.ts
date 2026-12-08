import { browser } from "@wdio/globals";

/**
 * Sets Inkline's setting `key` to `value` through its settings tab, as a
 * person's choice there does (`setControlValue`), and checks that the tab
 * took it: the tab answers nothing, so a choice it refused would pass unseen.
 */
export async function setSetting(
  key: string,
  value: string | number | boolean,
): Promise<void> {
  await browser.executeObsidian(
    async ({ app, obsidian }, setting, chosen) => {
      const settings: unknown = Reflect.get(app, "setting");
      const tabs: unknown =
        typeof settings === "object" && settings !== null
          ? Reflect.get(settings, "pluginTabs")
          : undefined;
      const tab: unknown = Array.isArray(tabs)
        ? tabs.find((candidate: unknown) => {
            if (!(candidate instanceof obsidian.PluginSettingTab)) return false;
            const plugin: unknown = Reflect.get(candidate, "plugin");
            const manifest: unknown =
              typeof plugin === "object" && plugin !== null
                ? Reflect.get(plugin, "manifest")
                : undefined;
            return (
              typeof manifest === "object" &&
              manifest !== null &&
              Reflect.get(manifest, "id") === "inkline"
            );
          })
        : undefined;
      if (!(tab instanceof obsidian.PluginSettingTab)) {
        throw new Error("no settings tab of Inkline's");
      }
      await tab.setControlValue(setting, chosen);
      if (tab.getControlValue(setting) !== chosen) {
        throw new Error(
          `the settings tab did not take ${String(chosen)} for ${setting}`,
        );
      }
    },
    key,
    value,
  );
}

/** Sets Ink size to `percent` through Inkline's settings tab. */
export async function setSymbolScale(percent: number): Promise<void> {
  await setSetting("symbolScale", percent);
}
