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

/**
 * Sets Obsidian's setting `key` to `value`. `absent` is what it is where
 * `app.json` does not have it.
 *
 * Obsidian saves its settings to `app.json` a second after a change. Half a
 * second after it hears of a write to that file, its own included, it reads
 * the file back, unless the file is older than the time it noted as its last
 * save finished. A save that finishes more than that half second after the
 * write, as on a loaded machine, is read back, and so is one whose file time,
 * which Obsidian rounds to the millisecond, comes out later than the time it
 * noted. Either takes back a change made since the save began. This waits
 * until the setting holds both in Obsidian and in the file, setting it again
 * if it was taken back, so that a test starts with the setting it asked for
 * (#386).
 */
export async function setObsidianSetting(
  key: string,
  value: string | boolean,
  absent: string | boolean,
): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.executeObsidian(
        async ({ app }, setting, chosen, otherwise) => {
          const vault: object = app.vault;
          const configurable = (
            candidate: object,
          ): candidate is {
            getConfig(key: string): unknown;
            setConfig(key: string, value: unknown): void;
          } =>
            "getConfig" in candidate &&
            typeof candidate.getConfig === "function" &&
            "setConfig" in candidate &&
            typeof candidate.setConfig === "function";
          if (!configurable(vault)) throw new Error("no vault settings");
          if (vault.getConfig(setting) !== chosen) {
            vault.setConfig(setting, chosen);
            return false;
          }
          const file = `${app.vault.configDir}/app.json`;
          const saved: unknown = (await app.vault.adapter.exists(file))
            ? JSON.parse(await app.vault.adapter.read(file))
            : {};
          const stored: unknown =
            typeof saved === "object" && saved !== null
              ? Reflect.get(saved, setting)
              : undefined;
          return (stored ?? otherwise) === chosen;
        },
        key,
        value,
        absent,
      ),
    { timeoutMsg: `Obsidian kept ${key} from being ${String(value)}` },
  );
}

/** Sets Obsidian's setting for where new attachments go. */
export async function setAttachmentFolder(value: string): Promise<void> {
  await setObsidianSetting("attachmentFolderPath", value, "/");
}

/** Obsidian's setting for where new attachments go, as it is now. */
export async function attachmentFolder(): Promise<string> {
  return browser.executeObsidian(({ app }) => {
    const get: unknown = Reflect.get(app.vault, "getConfig");
    if (typeof get !== "function") throw new Error("no vault config");
    const value: unknown = Reflect.apply(get, app.vault, [
      "attachmentFolderPath",
    ]);
    return typeof value === "string" ? value : "/";
  });
}
