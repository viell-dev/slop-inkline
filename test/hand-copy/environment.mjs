import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { Page, windowStatus } from "./support/cdp.ts";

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

async function renderedFonts(page, selector, appearance) {
  await page.send("DOM.enable");
  await page.send("CSS.enable");
  const { root } = await page.send("DOM.getDocument");
  const fontsFor = async (selector) => {
    const { nodeId } = await page.send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector,
    });
    return nodeId
      ? (await page.send("CSS.getPlatformFontsForNode", { nodeId })).fonts
      : [];
  };
  const fonts = await fontsFor(selector);
  if (fonts.length) return { renderedFonts: fonts, fontSample: "active note" };

  const id = `hand-copy-font-${process.pid}`;
  try {
    await page.evaluate(
      async ({ id, selector, appearance }) => {
        const sample = document.createElement("span");
        const text = document.querySelector(selector);
        const style = getComputedStyle(text ?? document.body);
        sample.id = id;
        sample.textContent = text?.textContent.trim() || "Hax 018";
        Object.assign(sample.style, {
          position: "fixed",
          left: "-10000px",
          fontFamily: appearance.fontFamily,
          fontSize: `${appearance.textSize}px`,
          fontStyle: style.fontStyle,
          fontWeight: style.fontWeight,
        });
        document.body.append(sample);
        await document.fonts.ready;
      },
      { id, selector, appearance },
    );
    return {
      renderedFonts: await fontsFor(`#${id}`),
      fontSample: "text font probe",
    };
  } finally {
    await page.evaluate((id) => document.getElementById(id)?.remove(), id);
  }
}

const page = await Page.open();
try {
  const record = await page.evaluate(() => {
    const plugin = window.app.plugins.plugins.inkline;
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
    const fontSource = getComputedStyle(document.body);
    // Obsidian uses the literal family "??" for an unset override or theme.
    const fontSetting = (key) => {
      const value = fontSource.getPropertyValue(key).trim();
      return value === '"??"' ? null : value || null;
    };
    const compiledFamily = text
      ? style.fontFamily
      : style.getPropertyValue("--font-text").trim();
    return {
      dir: `${window.app.vault.adapter.getBasePath()}/${plugin.manifest.dir}`,
      plugin: { version: plugin.manifest.version },
      obsidian: {
        version: navigator.userAgent.match(/Obsidian\/([^ ]+)/i)?.[1],
        electron,
      },
      appearance: {
        theme: document.body.classList.contains("theme-dark")
          ? "dark"
          : "light",
        cssTheme: window.app.customCss?.theme ?? "",
        baseTextSize: window.app.getBaseFontSize(),
        textSize: text
          ? parseFloat(style.fontSize)
          : window.app.getBaseFontSize(),
        fontFamily: compiledFamily.replace(/"\?\?",\s*/g, ""),
        configuredFont: fontSetting("--font-text-override"),
        themeFont: fontSetting("--font-text-theme"),
      },
      settings: {
        ...Object.fromEntries(
          keys.map((key) => [key, plugin.settingTab.getControlValue(key)]),
        ),
        brushSizeName: ["S", "M", "L", "XL"][
          plugin.settingTab.getControlValue("brushSize")
        ],
      },
      selector,
    };
  });
  const { dir, selector, ...out } = record;
  Object.assign(out, await windowStatus(page));
  for (const warning of out.warnings) console.error(`Warning: ${warning}`);
  if (!out.obsidian.version || !out.obsidian.electron)
    throw new Error(
      "Could not read the running Obsidian and Electron versions",
    );
  Object.assign(
    out.appearance,
    await renderedFonts(page, selector, out.appearance),
  );
  out.plugin.files = await fileHashes(dir);
  for (const file of ["main.js", "manifest.json", "styles.css"]) {
    if (!out.plugin.files[file])
      throw new Error(`Missing loaded plugin file ${file}`);
  }
  console.log(JSON.stringify(out));
} finally {
  page.close();
}
