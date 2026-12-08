import { browser } from "@wdio/globals";

/**
 * Sets Symbol size to `percent` through Inkline's settings tab, as a person's
 * choice there does (`setControlValue`), and checks that the tab took it.
 */
export async function setSymbolScale(percent: number): Promise<void> {
  await browser.executeObsidian(async ({ app, obsidian }, value) => {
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
    await tab.setControlValue("symbolScale", value);
    if (tab.getControlValue("symbolScale") !== value) {
      throw new Error(
        `the settings tab did not take ${String(value)} for Symbol size`,
      );
    }
  }, percent);
}
