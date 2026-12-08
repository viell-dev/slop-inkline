// What a session runs: the plugin's files, Obsidian's and Electron's versions,
// the appearance and fonts of notes, and Inkline's settings, which
// environment.ts prints for session.ts env.

import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "./cdp.ts";
import { isRecord } from "./json.ts";

/** The SHA-256 of every file under a folder, by its path in it. */
export async function fileHashes(
  dir: string,
  prefix = "",
): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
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

/** The appearance of notes, as the page gives it. */
export interface Appearance {
  theme: "dark" | "light";
  cssTheme: string;
  baseTextSize: number;
  textSize: number;
  fontFamily: string;
  configuredFont: string | null;
  themeFont: string | null;
}

/** What the page gives of the running Obsidian and Inkline. */
export interface PageRecord {
  /** The plugin's folder, to hash its files. */
  dir: string;
  plugin: { version: string };
  obsidian: { version?: string | undefined; electron?: string | undefined };
  appearance: Appearance;
  settings: Record<string, unknown>;
  /** The selector of the active note's text. */
  selector: string;
}

/** Runs in the page: reads the running Obsidian and Inkline. */
export function pageRecord(): PageRecord {
  const plugin = window.app.plugins.plugins.inkline;
  if (!plugin) throw new Error("Inkline is not loaded");
  const keys = [
    "trigger",
    "symbolFolder",
    "brushWidth",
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
    ("process" in globalThis
      ? globalThis.process.versions.electron
      : undefined) ?? /Electron\/([^ ]+)/.exec(navigator.userAgent)?.[1];
  const fontSource = getComputedStyle(document.body);
  // Obsidian uses the literal family "??" for an unset override or theme.
  const fontSetting = (key: string) => {
    const value = fontSource.getPropertyValue(key).trim();
    return value === '"??"' || value === "" ? null : value;
  };
  const compiledFamily = text
    ? style.fontFamily
    : style.getPropertyValue("--font-text").trim();
  const brushWidth = plugin.settingTab.getControlValue("brushWidth");
  const brushSize = plugin.settingTab.getControlValue("brushSize");
  return {
    dir: `${window.app.vault.adapter.getBasePath()}/${plugin.manifest.dir}`,
    plugin: { version: plugin.manifest.version },
    obsidian: {
      version: /Obsidian\/([^ ]+)/i.exec(navigator.userAgent)?.[1],
      electron,
    },
    appearance: {
      theme: document.body.classList.contains("theme-dark") ? "dark" : "light",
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
      // From the numbered scale on, the setting gives the width in drawing
      // pixels; before it, the size's index, as text or as a number.
      brushSizeName:
        typeof brushWidth === "string" || typeof brushWidth === "number"
          ? String(brushWidth)
          : typeof brushSize === "string" || typeof brushSize === "number"
            ? ["S", "M", "L", "XL"].find(
                (_, at) => String(at) === String(brushSize),
              )
            : undefined,
    },
    selector,
  };
}

/** Runs in the page: puts a sample of the notes' text off the screen. */
async function fontProbe({
  id,
  selector,
  appearance,
}: {
  id: string;
  selector: string;
  appearance: Appearance;
}): Promise<void> {
  const sample = document.createElement("span");
  const text = document.querySelector(selector);
  const style = getComputedStyle(text ?? document.body);
  sample.id = id;
  const content = text?.textContent.trim();
  sample.textContent =
    content === undefined || content === "" ? "Hax 018" : content;
  Object.assign(sample.style, {
    position: "fixed",
    left: "-10000px",
    fontFamily: appearance.fontFamily,
    fontSize: `${String(appearance.textSize)}px`,
    fontStyle: style.fontStyle,
    fontWeight: style.fontWeight,
  });
  document.body.append(sample);
  await document.fonts.ready;
}

/** The fonts that render an element's text, and which text was sampled. */
export async function renderedFonts(
  page: Page,
  selector: string,
  appearance: Appearance,
): Promise<{ renderedFonts: unknown[]; fontSample: string }> {
  await page.send("DOM.enable");
  await page.send("CSS.enable");
  const tree = await page.send("DOM.getDocument");
  const root = isRecord(tree) ? tree.root : undefined;
  if (!isRecord(root) || typeof root.nodeId !== "number")
    throw new Error("DOM.getDocument gave no root");
  const rootId = root.nodeId;
  const fontsFor = async (selector: string): Promise<unknown[]> => {
    const found = await page.send("DOM.querySelector", {
      nodeId: rootId,
      selector,
    });
    const nodeId = isRecord(found) ? found.nodeId : undefined;
    if (typeof nodeId !== "number" || nodeId === 0) return [];
    const reply = await page.send("CSS.getPlatformFontsForNode", { nodeId });
    const fonts = isRecord(reply) ? reply.fonts : undefined;
    const list: unknown[] = Array.isArray(fonts) ? fonts : [];
    return list;
  };
  const fonts = await fontsFor(selector);
  if (fonts.length) return { renderedFonts: fonts, fontSample: "active note" };

  const id = `hand-copy-font-${String(process.pid)}`;
  try {
    await page.evaluate(fontProbe, { id, selector, appearance });
    return {
      renderedFonts: await fontsFor(`#${id}`),
      fontSample: "text font probe",
    };
  } finally {
    await page.evaluate((id: string) => {
      document.getElementById(id)?.remove();
    }, id);
  }
}
