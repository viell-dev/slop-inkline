// Prepares a reading test from a folder of example pictures: the pictures
// to make into symbols, the numbered sheets a reader matches them against,
// and the key that says which number is which. Runs in a hand session, and
// draws with the running Obsidian's canvas, as examples.ts does.
//
// `similar` ranks, for each picture of a folder, the others that look most
// like it, to choose distractors: the nearest look-alikes are the hard case.
//
// `build` reads a plan (see ../TOOLS.md) and writes, under <out dir>:
//   pictures/<id>.png   each symbol as dark ink on white, placed between the
//                       line's cap height and baseline, to paste into the
//                       editor for Make ink
//   sheets/<set>.png    a numbered sheet for each set: its symbols and its
//                       distractors, in a shuffled order
//   sheets/control.png  the same for the control script, drawn from a font
//   key.json            which number is which, and each line's contents
//
// `fonts` lists the installed fonts that cover Canadian Aboriginal
// syllabics, the default for the control first.
//
// Everything it writes is made from the examples: keep it as private as they
// are. key.json contains the answers; never show it to a reader.

import { execFileSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { Page } from "../support/cdp.ts";
import { showHelp } from "../support/help.ts";
import {
  fontGuides,
  pictureMask,
  type InkPolarity,
} from "../support/pixels.ts";
import {
  boxesFromGuides,
  checkBoxes,
  checkSets,
  drawPicture,
  drawSheet,
  encodePng,
  fontFamilies,
  forgetInk,
  keyControl,
  keySet,
  likeness,
  lineSlots,
  parsePlan,
  placePicture,
  plannedSizes,
  readInk,
  readSheetIndex,
  resolveSets,
  sheetOrder,
  similarEntries,
  similarFiles,
  similarTable,
  type Entry,
  type PreparedKey,
} from "../support/prepare.ts";
import { mulberry32 } from "../support/random.ts";
import { parseJson } from "../support/json.ts";

const usage = `usage: node reading/prepare.ts similar <folder> [--ink light|dark] [--top <n>] [--index <index.tsv>] [--hide-names]
       node reading/prepare.ts build <plan.json> <out dir> [--pixelated]
       node reading/prepare.ts fonts`;
await showHelp(usage);

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  options: {
    ink: { type: "string" },
    top: { type: "string", default: "5" },
    index: { type: "string" },
    "hide-names": { type: "boolean", default: false },
    pixelated: { type: "boolean", default: false },
  },
});
const [command, ...rest] = positionals;

function syllabicsFonts(): string[] {
  return fontFamilies(
    execFileSync("fc-list", [":lang=iu", "--format", "%{family}\\n"], {
      encoding: "utf8",
    }),
  );
}

if (command === "fonts") {
  const fonts = syllabicsFonts();
  if (!fonts.length)
    throw new Error(
      "No installed font covers Canadian Aboriginal syllabics (iu)",
    );
  console.log(fonts.join("\n"));
  process.exit(0);
}
const [first, second] = rest;
if (
  !(command === "similar" && first !== undefined) &&
  !(command === "build" && first !== undefined && second !== undefined)
) {
  console.error(usage);
  process.exit(2);
}
if (values.ink !== undefined && values.ink !== "light" && values.ink !== "dark")
  throw new Error("--ink must be light or dark");
const top = Number(values.top);
if (!Number.isSafeInteger(top) || top < 1)
  throw new Error("--top needs a positive whole number");

const page = await Page.open();
const load = async (
  name: string,
  file: string,
  ink: InkPolarity | undefined,
  prepared = false,
) =>
  page.evaluate(
    readInk,
    {
      name,
      base64: (await readFile(file)).toString("base64"),
      ink,
      prepared,
    },
    [pictureMask],
  );

let staging: string | undefined;
try {
  if (command === "similar") {
    const folder = first;
    const ink = values.ink;
    const files = similarFiles(await readdir(folder));
    const index = values.index;
    const sheet = await readSheetIndex(
      index ?? path.join(folder, "index.tsv"),
      index === undefined ? () => null : undefined,
    );
    const prepared =
      !index || path.resolve(folder) === path.resolve(path.dirname(index));
    const sourceEntries =
      sheet?.hidden && !prepared
        ? (await readSheetIndex(path.join(path.dirname(index), "names.tsv")))
            .entries
        : sheet?.entries;
    const entries = similarEntries(files, sheet, prepared, sourceEntries);
    const hidden = Boolean(sheet?.hidden) || values["hide-names"];
    if (hidden && !sheet)
      throw new Error("--hide-names requires a sheet index");
    const names = entries.map(({ input, number }) => number ?? input);
    for (const [i, { input }] of entries.entries())
      await load(
        names[i] ?? input,
        path.join(folder, input),
        ink,
        prepared && Boolean(sheet),
      );
    const scores = await page.evaluate(likeness, { names, size: 48 });
    for (const row of similarTable(entries, scores, {
      top,
      hidden,
      sheet: Boolean(sheet),
    }))
      console.log(row);
  } else {
    const planFile = first;
    const out = second ?? "";
    const plan = parsePlan(
      parseJson(await readFile(planFile, "utf8"), planFile),
      planFile,
    );
    const seed = plan.seed ?? 1;
    const random = mulberry32(seed);
    const ink = plan.ink ?? "light";
    const sets = await resolveSets(plan, planFile);
    checkSets(sets);
    const slots = sets.map((set) => lineSlots(set, seed));
    const previous = await readdir(out).catch((error: unknown) => {
      if (!(
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ))
        throw error;
      return [];
    });
    if (previous.length)
      throw new Error("build needs a new or empty output directory");
    await mkdir(path.dirname(path.resolve(out)), { recursive: true });
    staging = await mkdtemp(
      path.join(path.dirname(path.resolve(out)), ".prep-"),
    );
    await mkdir(path.join(staging, "pictures"));
    await mkdir(path.join(staging, "sheets"));
    const planned = plannedSizes(plan);
    const sizes = checkBoxes(
      Array.isArray(planned)
        ? boxesFromGuides(
            planned,
            (
              await page.evaluate(
                async (height: number, guides: typeof fontGuides) => {
                  await document.fonts.ready;
                  return guides(height);
                },
                192,
                [fontGuides],
              )
            ).guides,
            192,
          )
        : planned,
    );
    const key: PreparedKey = {
      seed,
      ...(plan.line === undefined ? {} : { line: plan.line }),
      sizes,
      sets: {},
    };
    for (const [at, set] of sets.entries()) {
      const loadEntry = async (id: string, entry: Entry) => {
        try {
          return await load(id, entry.source, set.ink ?? ink);
        } catch (error) {
          if (entry.sheet === undefined) throw error;
          throw new Error(
            `Could not load sheet number ${String(entry.sheet)} for ${id}`,
          );
        }
      };
      const pixelated =
        values.pixelated || (set.pixelated ?? plan.pixelated ?? false);
      const { entries, order } = sheetOrder(set, random);
      for (const entry of entries) {
        const ink = await loadEntry(entry.name, entry);
        if (entry.id === null) continue;
        for (const [size, box] of Object.entries(sizes)) {
          const suffix = plan.sizes ? `-${size}` : (plan.suffix ?? "");
          const picture = `${entry.id}${suffix}`;
          const data = await page.evaluate(
            drawPicture,
            {
              name: entry.name,
              placement: placePicture(
                ink,
                box,
                plan.pictureHeight ?? 600,
                picture,
              ),
              pixelated,
            },
            [encodePng],
          );
          await writeFile(
            path.join(staging, "pictures", `${picture}.png`),
            Buffer.from(data, "base64"),
          );
        }
      }
      const data = await page.evaluate(
        drawSheet,
        {
          entries: order.map(({ name }) => ({ name })),
          pixelated,
          columns: Math.min(5, order.length),
          box: 140,
        },
        [encodePng],
      );
      await writeFile(
        path.join(staging, "sheets", `${set.name}.png`),
        Buffer.from(data, "base64"),
      );
      key.sets[set.name] = keySet(set, entries, order, slots[at] ?? []);
    }
    if (plan.control !== undefined) {
      const font = plan.control.font ?? syllabicsFonts()[0];
      if (!font) throw new Error("No installed font covers the control line");
      const control = keyControl(plan.control, font, random);
      const order = Object.values(control.sheet);
      const data = await page.evaluate(
        drawSheet,
        {
          entries: order.map((character) => ({ character })),
          columns: Math.min(5, order.length),
          box: 140,
          font,
        },
        [encodePng],
      );
      await writeFile(
        path.join(staging, "sheets", "control.png"),
        Buffer.from(data, "base64"),
      );
      key.control = control;
    }
    await writeFile(
      path.join(staging, "key.json"),
      `${JSON.stringify(key, null, 1)}\n`,
    );
    await rename(staging, out);
    staging = undefined;
    console.log(`prepared ${String(sets.length)} sets in ${out}`);
  }
} finally {
  await page.evaluate(forgetInk).catch(() => undefined);
  page.close();
  if (staging) await rm(staging, { recursive: true, force: true });
}
