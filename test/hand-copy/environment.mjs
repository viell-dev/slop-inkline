import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { Page } from "./cdp.mjs";

async function fileHashes(dir, prefix = "") {
  const files = {};
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort(
    (a, b) => a.name.localeCompare(b.name),
  )) {
    const file = path.join(dir, entry.name);
    const name = `${prefix}${entry.name}`;
    if (entry.isDirectory())
      Object.assign(files, await fileHashes(file, `${name}/`));
    else
      files[name] = createHash("sha256")
        .update(await readFile(file))
        .digest("hex");
  }
  return files;
}

const page = await Page.open();
try {
  const record = await page.evaluate(() => {
    const plugin = app.plugins.plugins.inkline;
    if (!plugin) throw new Error("Inkline is not loaded");
    const keys = [
      "trigger",
      "symbolFolder",
      "brushSize",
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
    const selector =
      ".workspace-leaf.mod-active .markdown-reading-view p, " +
      ".workspace-leaf.mod-active .cm-line";
    const text = document.querySelector(selector);
    const style = getComputedStyle(text ?? document.body);
    const electron =
      globalThis.process?.versions?.electron ??
      navigator.userAgent.match(/Electron\/([^ ]+)/)?.[1];
    return {
      dir: `${app.vault.adapter.getBasePath()}/${plugin.manifest.dir}`,
      plugin: { version: plugin.manifest.version },
      obsidian: {
        version: navigator.userAgent.match(/Obsidian\/([^ ]+)/i)?.[1],
        electron,
      },
      window: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
      appearance: {
        theme: document.body.classList.contains("theme-dark")
          ? "dark"
          : "light",
        cssTheme: app.customCss?.theme ?? "",
        baseTextSize: app.getBaseFontSize(),
        textSize: text ? parseFloat(style.fontSize) : app.getBaseFontSize(),
        fontFamily: text
          ? style.fontFamily
          : style.getPropertyValue("--font-text").trim(),
      },
      settings: Object.fromEntries(
        keys.map((key) => [key, plugin.settingTab.getControlValue(key)]),
      ),
      selector,
    };
  });
  const { dir, selector, ...out } = record;
  if (!out.obsidian.version || !out.obsidian.electron)
    throw new Error(
      "Could not read the running Obsidian and Electron versions",
    );
  await page.send("DOM.enable");
  await page.send("CSS.enable");
  const { root } = await page.send("DOM.getDocument");
  const { nodeId } = await page.send("DOM.querySelector", {
    nodeId: root.nodeId,
    selector,
  });
  out.appearance.renderedFonts = nodeId
    ? (await page.send("CSS.getPlatformFontsForNode", { nodeId })).fonts
    : [];
  out.plugin.files = await fileHashes(dir);
  for (const file of ["main.js", "manifest.json", "styles.css"]) {
    if (!out.plugin.files[file])
      throw new Error(`Missing loaded plugin file ${file}`);
  }
  console.log(JSON.stringify(out));
} finally {
  page.close();
}
