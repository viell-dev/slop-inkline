// Test pages for reading symbols at text size: writes a note of lines that
// hold symbols among ordinary text, sets the conditions to read it under,
// takes its screenshot at its real pixel size, and measures each symbol from
// the pixels. Runs in a hand session.
//
//   node page.ts layout <key.json> <copies.json> [--out <layout.json>]
//   node page.ts note <layout.json>
//   node page.ts edit [<note path>]
//   node page.ts condition '<json>' | '@<file>' | --reset
//   node page.ts shoot <out prefix> [--dpr 2] [--enlarge 3] [--pad 12]
//
// `layout` prints the layout of the test note for a key and the saved
// copies of its symbols, and writes it to --out as well.
//
// `note` writes the note that layout.json describes (see ../TOOLS.md) and
// opens it in Reading view. `edit` opens a note in Live Preview.
//
// `condition` sets, from a JSON object, any of: fontSize (Obsidian's text
// size, in CSS pixels), theme ("light" or "dark"), symbolScale (Inkline's
// Symbol size, in percent), textColor (Inkline's Text colour, true or
// false), and embedSize or embedHeight (explicit dimensions in the note).
//
// `shoot` sets the device pixel ratio for as long as it takes, waits for the
// note to draw again, and writes:
//   <prefix>.png        the note's lines at their real pixel size
//   <prefix>-x<n>.png   the same pixels enlarged n times, each pixel a block,
//                       as a person leaning closer sees no more detail
//   <prefix>.json       the conditions and the measurements of each symbol
//                       and of the text around it
//   <prefix>.layout.json  the layout with the slots shown and the condition
// A ratio of 1 leaves the window as the session starts it.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { parseArgs } from "node:util";
import { Page } from "../support/cdp.ts";
import { capture, Hand, movePointer } from "../support/hand.ts";
import { showHelp } from "../support/help.ts";
import {
  caretInNote,
  checkSlots,
  embedRequest,
  embedWidths,
  extraHeight,
  imagesDrawn,
  layoutFromKey,
  layoutNames,
  locate,
  measureShot,
  noteText,
  openForEdit,
  parseCondition,
  parseLayout,
  parseLayoutKey,
  parseStart,
  partsMessage,
  resolveLayout,
  restingPoint,
  setCondition,
  shootOptions,
  shotClip,
  shotLines,
  shotRegions,
  tooltipShown,
  vaultFileNames,
  wrapMessage,
  writeNote,
  type AppCondition,
  type Condition,
  type EmbedCondition,
  type Layout,
} from "../support/page.ts";
import {
  pixelMethod,
  savedSymbols,
  withMeasurement,
} from "../support/pixels.ts";
import { parseJson } from "../support/json.ts";

const usage = `usage: node reading/page.ts layout <key.json> <copies.json> [--out <layout.json>]
       node reading/page.ts note <layout.json>
       node reading/page.ts edit [<note path>]
       node reading/page.ts condition ('<json>' | '@<file>' | --reset)
       node reading/page.ts shoot <out prefix> [--dpr <n>] [--enlarge <n>] [--pad <px>]`;
await showHelp(usage);

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  options: {
    out: { type: "string" },
    reset: { type: "boolean", default: false },
    dpr: { type: "string", default: "1" },
    enlarge: { type: "string", default: "3" },
    pad: { type: "string", default: "12" },
  },
});
const [command, argument, copyFile] = positionals;
const layoutFile = "/tmp/hand-reading-layout.json";
const startFile = "/tmp/hand-reading-start.json";
const readingView =
  "The note is in Reading view. Use page.ts edit to return to Live Preview.";

const isMissing = (error: unknown) =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

async function readJson(file: string): Promise<unknown> {
  return parseJson(await readFile(file, "utf8"), file);
}

/** The layout of the note written last, if there is one. */
async function storedLayout(): Promise<Layout | undefined> {
  try {
    return parseLayout(await readJson(layoutFile), layoutFile);
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

if (command === "layout") {
  if (!argument || !copyFile)
    throw new Error("layout needs a key and a copies file");
  const layout = layoutFromKey(
    parseLayoutKey(await readJson(argument), argument),
    await readJson(copyFile),
  );
  const output = JSON.stringify(layout, null, 2) + "\n";
  const out = values.out;
  if (out) {
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, output);
  }
  await new Promise<void>((resolve, reject) => {
    process.stdout.write(output, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
  process.exit(0);
}
if (
  !["note", "edit", "condition", "shoot"].includes(command ?? "") ||
  (command === "note" && argument === undefined) ||
  (command === "shoot" && argument === undefined) ||
  (command === "condition" && argument === undefined && !values.reset)
) {
  console.error(usage);
  process.exit(2);
}

const page = await Page.open();

/** Waits for the note's images to load and for two frames to draw. */
const settle = async (ms = 600) => {
  await pause(ms);
  await page.evaluate(imagesDrawn);
  await pause(200);
};

/** Writes the layout's note, and keeps the layout for the other commands. */
async function saveLayout(layout: Layout): Promise<string> {
  let widths: Record<string, number> | undefined;
  if (layout.embedHeight != null) {
    const sources = await savedSymbols(page, layoutNames(layout.lines));
    widths = embedWidths(sources, layout.embedHeight);
  }
  checkSlots(layout.lines, await page.evaluate(vaultFileNames));
  const text = noteText(layout, layout.embedSize, widths);
  await page.evaluate(writeNote, { path: layout.path, text });
  const json = JSON.stringify(layout, null, 2) + "\n";
  await writeFile(layoutFile, json);
  await writeFile("/out/reading-layout.json", json);
  return text;
}

/**
 * The conditions now, kept as those to reset to if they are the first, and
 * the layout of the note written last.
 */
async function rememberStart(): Promise<{
  before: AppCondition & EmbedCondition;
  layout: Layout | undefined;
}> {
  const layout = await storedLayout();
  const before = await page.evaluate(setCondition, {});
  await writeFile(startFile, JSON.stringify(before), { flag: "wx" }).catch(
    (error: unknown) => {
      if (
        !(error instanceof Error && "code" in error) ||
        error.code !== "EEXIST"
      )
        throw error;
    },
  );
  return {
    before: {
      ...before,
      embedSize: layout?.embedSize ?? null,
      embedHeight: layout?.embedHeight ?? null,
    },
    layout,
  };
}

async function readCondition(input: string): Promise<Condition> {
  return parseCondition(
    input.startsWith("@") ? await readFile(input.slice(1), "utf8") : input,
  );
}

async function clearHover() {
  await movePointer(page, await page.evaluate(restingPoint));
  for (let i = 0; i < 30; i++) {
    await pause(50);
    if (!(await page.evaluate(tooltipShown))) return;
  }
  throw new Error("A hover label is still visible");
}

try {
  if (command === "note") {
    const layout = resolveLayout(
      parseLayout(await readJson(argument ?? ""), argument ?? ""),
    );
    // Each new note starts with plain embeds.
    delete layout.embedSize;
    delete layout.embedHeight;
    await rememberStart();
    console.log(await saveLayout(layout));
    await settle(1000);
    console.log(readingView);
  } else if (command === "edit") {
    const file = argument ?? "Welcome.md";
    if (await page.evaluate(openForEdit, file))
      await new Hand(page).key("Enter");
    await settle(100);
    console.log(JSON.stringify(await page.evaluate(caretInNote, file)));
  } else if (command === "condition") {
    const reset = values.reset;
    const requested =
      reset || argument === undefined ? null : await readCondition(argument);
    const { before, layout } = await rememberStart();
    const condition: Condition = requested ?? {
      ...parseStart(await readJson(startFile)),
      embedSize: null,
      embedHeight: null,
    };
    const embeds = embedRequest(condition, before);
    if (
      embeds !== null &&
      (embeds.embedSize !== before.embedSize ||
        embeds.embedHeight !== before.embedHeight)
    ) {
      if (!layout) throw new Error("Open a test note before sizing embeds");
      await saveLayout({ ...layout, ...embeds });
    }
    const current = await storedLayout();
    const after = {
      ...(await page.evaluate(setCondition, condition)),
      embedSize: current?.embedSize ?? null,
      embedHeight: current?.embedHeight ?? null,
    };
    await settle(1000);
    console.log(JSON.stringify({ before, after }));
  } else {
    const prefix = argument ?? "";
    const { dpr, enlarge, pad } = shootOptions(values);
    const [windowWidth, windowHeight] = await page.evaluate(
      (): [number, number] => [innerWidth, innerHeight],
    );
    // Whether the window's metrics are overridden, to clear at the end.
    const metrics = { overridden: false };
    const resize = async (height: number) => {
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: windowWidth,
        height,
        deviceScaleFactor: dpr,
        mobile: false,
      });
      metrics.overridden = true;
    };
    try {
      if (dpr !== 1) await resize(windowHeight);
      await page.evaluate(() => {
        const view = document.querySelector(
          ".workspace-leaf.mod-active .markdown-preview-view",
        );
        if (view) view.scrollTop = 0;
      });
      await settle(1200);
      const layout = parseLayout(await readJson(layoutFile), layoutFile);
      let where = await page.evaluate(locate, layout);
      if (where.lines.length === 0)
        throw new Error("The note has no lines to measure");
      const extra = extraHeight(where, pad, windowHeight);
      let captureHeight = windowHeight;
      if (extra > 0) {
        captureHeight += extra + 2;
        await resize(captureHeight);
        await settle();
        where = await page.evaluate(locate, layout);
        console.log(
          `Extended the capture viewport from ${String(windowHeight)} to ${String(captureHeight)} CSS px tall.`,
        );
      }
      await clearHover();
      const clip = shotClip(where, pad, windowWidth, captureHeight);
      const data = await capture(page, {
        clip: [clip.x, clip.y, clip.width, clip.height],
      });
      await mkdir(path.dirname(prefix), { recursive: true });
      await writeFile(`${prefix}.png`, Buffer.from(data, "base64"));
      // Device pixels of the screenshot to each CSS pixel.
      const condition = {
        ...(await page.evaluate(setCondition, {})),
        embedSize: layout.embedSize ?? null,
        embedHeight: layout.embedHeight ?? null,
        dpr: where.dpr,
      };
      const names = [
        ...new Set(where.lines.flatMap((l) => l.symbols.map((s) => s.name))),
      ];
      const sources = await savedSymbols(page, names);
      // The ground is read from the screenshot; stored-colour ink is drawn
      // over it.
      const measured = await withMeasurement(page, measureShot, {
        base64: data,
        regions: shotRegions(where, clip, condition.textColor, sources),
        enlarge,
      });
      if (measured.enlarged !== undefined) {
        await writeFile(
          `${prefix}-x${String(enlarge)}.png`,
          Buffer.from(measured.enlarged, "base64"),
        );
      }
      const { lines, wraps } = shotLines(
        where,
        clip,
        measured.results,
        sources,
      );
      const resolved = {
        ...layout,
        condition,
        slots: lines.flatMap((line) =>
          line.symbols.map((slot) => ({
            line: line.label,
            slot: slot.slot,
            id: slot.id ?? null,
            name: slot.name,
            method: slot.method ?? null,
            size: slot.size ?? null,
          })),
        ),
      };
      await writeFile(
        `${prefix}.layout.json`,
        JSON.stringify(resolved, null, 2) + "\n",
      );
      const record = {
        pixelMethod,
        wraps,
        condition,
        image: {
          width: measured.width,
          height: measured.height,
          clip,
          captureHeight,
        },
        ground: measured.ground,
        lines,
      };
      await writeFile(`${prefix}.json`, `${JSON.stringify(record, null, 1)}\n`);
      console.log(JSON.stringify(condition));
      console.log(
        `${prefix}.png ${String(measured.width)}x${String(measured.height)} ` +
          `at ${String(where.dpr)}x`,
      );
      for (const wrap of wraps) console.log(wrapMessage(wrap));
      for (const line of lines) {
        const message = partsMessage(line);
        if (message !== null) console.log(message);
      }
    } finally {
      if (metrics.overridden)
        await page.send("Emulation.clearDeviceMetricsOverride");
    }
    console.log(readingView);
  }
} finally {
  page.close();
}
