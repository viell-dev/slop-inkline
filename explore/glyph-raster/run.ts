// Runs the glyph-raster comparison (#599): bundles page.ts with Inkline's ink
// code, renders each scene in Chromium at device pixel ratios 1 and 2,
// writes the pictures and measurements to out/.
//
//   cd explore/glyph-raster && npm ci && node run.ts
//
// CHROMIUM_PATH names the browser; otherwise Playwright's own is used.
// TEXT_AA=gray draws text in greyscale (--disable-lcd-text); the default, lcd,
// leaves Chromium's own choice, subpixel text on Windows with ClearType.
// Investigation only: nothing here is part of the plugin.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import esbuild from "esbuild";
import { chromium, type Page } from "playwright-core";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const textAa = process.env.TEXT_AA === "gray" ? "gray" : "lcd";
const out = path.join(here, "out", textAa);
await mkdir(out, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(here, "page.ts")],
  outfile: path.join(out, "page.js"),
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "chrome120",
});

const styles = await readFile(path.join(root, "styles.css"), "utf8");
const layout = `
body { margin: 0; background: #ffffff; }
#stage { display: inline-block; }
.theme { padding: 6px 10px; }
table.grid { border-collapse: collapse; }
th.label { font: 11px/1.3 Arial, sans-serif; font-weight: normal;
  text-align: left; padding: 2px 12px 2px 0; opacity: 0.7; white-space: nowrap; }
td { padding: 0 16px 0 0; white-space: nowrap; }
.text-line { white-space: nowrap; }
.legend { font: 11px/1.3 Arial, sans-serif; padding: 4px 10px 6px; color: #444; }
.zoom { padding: 6px 10px; font: 12px/1.3 Arial, sans-serif; }
.zoom img { image-rendering: pixelated; display: block; margin: 2px 0 8px; }
`;
await writeFile(
  path.join(out, "page.html"),
  `<!doctype html><meta charset="utf-8"><title>glyph raster</title>
<style>${styles}</style><style>${layout}</style>
<div id="stage"></div><script src="page.js"></script>`,
);

const options = ["today", "snap", "area", "areaDark", "fill"] as const;
type OptionId = (typeof options)[number];
type ThemeName = "light" | "dark";
interface SceneSpec {
  kind: "letters" | "widths" | "measure";
  themes: ThemeName[];
  sizes: number[];
  options: readonly OptionId[];
}
interface StemMeasure {
  weight: number;
  peak: number;
}
interface LineMeasure {
  option: OptionId;
  size: number;
  theme: ThemeName;
  h: StemMeasure;
  stems: Record<string, StemMeasure>;
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: [
    "--force-color-profile=srgb",
    ...(textAa === "gray" ? ["--disable-lcd-text"] : []),
  ],
});
const version = browser.version();
console.log(`Chromium ${version}`);

async function build(page: Page, spec: SceneSpec): Promise<void> {
  await page.evaluate(
    (s) =>
      (
        window as unknown as { glyph: { build(s: unknown): Promise<void> } }
      ).glyph.build(s),
    spec,
  );
}

async function shoot(page: Page, file: string): Promise<Buffer> {
  const png = await page
    .locator("#stage")
    .screenshot({ animations: "disabled" });
  await writeFile(path.join(out, file), png);
  return png;
}

/** Enlarges each line cell four times, nearest neighbour, with its label. */
async function zoom(
  page: Page,
  zoomPage: Page,
  file: string,
  title: string,
): Promise<void> {
  const dpr = await page.evaluate(() => window.devicePixelRatio);
  const rows: string[] = [];
  for (const block of await page.locator(".theme").all()) {
    const theme = await block.getAttribute("data-theme");
    for (const row of await block.locator("tr").all()) {
      const cells = row.locator("td");
      if ((await cells.count()) === 0) continue;
      const label = await row.locator("th").innerText();
      const png = await cells.first().screenshot();
      const size = await cells.first().boundingBox();
      const width = Math.round(size!.width * dpr) * 4;
      rows.push(
        `<div style="background:${theme === "dark" ? "#1c1c1c" : "#fff"};color:${theme === "dark" ? "#dadada" : "#222"};padding:2px 6px">` +
          `${label} (${String(theme)})` +
          `<img width="${String(width)}" src="data:image/png;base64,${png.toString("base64")}"></div>`,
      );
    }
  }
  await zoomPage.setContent(
    `<style>${layout}</style><div id="stage"><div class="zoom"><div>${title}</div>${rows.join("")}</div></div>`,
  );
  await zoomPage.locator("#stage").screenshot({ path: path.join(out, file) });
}

/** The brush width whose stroke is as heavy as the H's stem, interpolated. */
function matching(line: LineMeasure): number | undefined {
  const points = Object.entries(line.stems)
    .map(([w, m]) => [Number(w), m.weight] as const)
    .sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < points.length - 1; i++) {
    const [w0, m0] = points[i]!;
    const [w1, m1] = points[i + 1]!;
    if ((m0 - line.h.weight) * (m1 - line.h.weight) <= 0 && m1 !== m0) {
      return w0 + ((line.h.weight - m0) / (m1 - m0)) * (w1 - w0);
    }
  }
  return undefined;
}

const results: Record<string, LineMeasure[]> = {};
const maskErrors: Record<string, number> = {};
const fonts: Record<string, unknown> = {};
for (const dpr of [1, 2]) {
  const context = await browser.newContext({
    deviceScaleFactor: dpr,
    viewport: { width: 1800, height: 1200 },
  });
  const page = await context.newPage();
  page.on("console", (message) => {
    if (message.text().startsWith("mask error")) {
      console.log(`dpr ${String(dpr)}: ${message.text()}`);
    }
  });
  await page.goto(pathToFileURL(path.join(out, "page.html")).href);
  const zoomPage = await (
    await browser.newContext({ viewport: { width: 1800, height: 1200 } })
  ).newPage();

  await build(page, {
    kind: "letters",
    themes: ["light", "dark"],
    sizes: [13, 16, 20],
    options,
  });
  await shoot(page, `letters-dpr${String(dpr)}.png`);

  // Which font the text lines actually use.
  const cdp = await context.newCDPSession(page);
  const { root: doc } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", {
    nodeId: doc.nodeId,
    selector: ".text-line",
  });
  await cdp.send("CSS.enable");
  fonts[`dpr${String(dpr)}`] = await cdp.send("CSS.getPlatformFontsForNode", {
    nodeId,
  });

  await build(page, {
    kind: "widths",
    themes: ["light", "dark"],
    sizes: [16],
    options,
  });
  await shoot(page, `widths-dpr${String(dpr)}.png`);

  if (dpr === 1) {
    await build(page, {
      kind: "letters",
      themes: ["light", "dark"],
      sizes: [16],
      options,
    });
    await zoom(
      page,
      zoomPage,
      "letters-16px-dpr1-x4.png",
      "16 px text at device pixel ratio 1, enlarged 4 times",
    );
    await build(page, {
      kind: "widths",
      themes: ["light"],
      sizes: [16],
      options,
    });
    await zoom(
      page,
      zoomPage,
      "widths-16px-dpr1-x4.png",
      "Brush widths 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 21, 24 between H's, 16 px text at device pixel ratio 1, enlarged 4 times",
    );
  }

  await build(page, {
    kind: "measure",
    themes: ["light", "dark"],
    sizes: [13, 16, 20],
    options,
  });
  const png = await shoot(page, `measure-dpr${String(dpr)}.png`);
  const measured = await page.evaluate(
    (b64) =>
      (
        window as unknown as {
          glyph: {
            measure(
              b: string,
            ): Promise<{ lines: LineMeasure[]; maskError: number }>;
          };
        }
      ).glyph.measure(b64),
    png.toString("base64"),
  );
  results[`dpr${String(dpr)}`] = measured.lines;
  maskErrors[`dpr${String(dpr)}`] = measured.maskError;
  await context.close();
}
await browser.close();

// A table per pixel ratio: H's stem weight, and the width that matches it.
const lines: string[] = [
  `Chromium ${version}, text ${textAa}`,
  "",
  `Largest difference between a computed mask and the screen, in levels: ${JSON.stringify(maskErrors)}`,
  "",
];
for (const [dpr, measures] of Object.entries(results)) {
  lines.push(`## ${dpr}`, "");
  lines.push(
    "| Theme | Text | Option | H stem weight (CSS px) | H peak | Width matching H | 10: weight / peak | 12: weight / peak |",
    "| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |",
  );
  for (const m of measures) {
    const match = matching(m);
    const s = (w: number) =>
      `${m.stems[String(w)]!.weight.toFixed(2)} / ${m.stems[String(w)]!.peak.toFixed(2)}`;
    lines.push(
      `| ${m.theme} | ${String(m.size)} | ${m.option} | ${m.h.weight.toFixed(2)} | ${m.h.peak.toFixed(2)} | ${match === undefined ? "–" : match.toFixed(1)} | ${s(10)} | ${s(12)} |`,
    );
  }
  lines.push("");
}
await writeFile(path.join(out, "summary.md"), lines.join("\n"));
await writeFile(
  path.join(out, "measurements.json"),
  JSON.stringify(
    { chromium: version, textAa, fonts, maskErrors, results },
    null,
    2,
  ),
);
console.log(lines.join("\n"));
console.log(JSON.stringify(fonts));
