// Prepares a reading test from a folder of example pictures: the pictures
// to make into symbols, the numbered sheets a reader matches them against,
// and the key that says which number is which. Runs in a hand session, and
// draws with the running Obsidian's canvas, as examples.mjs does.
//
//   node prepare.mjs similar <examples dir> [--ink light|dark] [--top 5]
//   node prepare.mjs build <plan.json> <out dir>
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
// Everything it writes is made from the examples: keep it as private as they
// are. key.json names the files; never show it to a reader.

import { execFileSync } from "node:child_process";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fontGuides, pictureMask } from "../pixels.mjs";
import { Page } from "../cdp.mjs";
import { mulberry32, sampleSlots } from "../random.mjs";

const [command, ...rest] = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = rest.indexOf(`--${name}`);
  return at === -1 ? fallback : rest[at + 1];
};

function shuffle(items, random) {
  const copy = [...items];
  for (let at = copy.length - 1; at > 0; at--) {
    const other = Math.floor(random() * (at + 1));
    [copy[at], copy[other]] = [copy[other], copy[at]];
  }
  return copy;
}

/**
 * Runs in the page. Reads a picture's ink as a mask: for light ink, how
 * bright and opaque each pixel is; for dark ink, how dark and opaque. Keeps
 * the mask, cropped to the ink, in window.prepInk under `name`.
 */
const readInk = async ({ name, base64, ink, prepared }, maskOf) => {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(bitmap, 0, 0);
  const { data, width, height } = context.getImageData(
    0,
    0,
    bitmap.width,
    bitmap.height,
  );
  const mask = prepared
    ? maskOf(data, width, height, ink)
    : new Float32Array(width * height);
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let i = 0; i < width * height; i++) {
    const lum =
      (0.2126 * data[i * 4] +
        0.7152 * data[i * 4 + 1] +
        0.0722 * data[i * 4 + 2]) /
      255;
    const alpha = data[i * 4 + 3] / 255;
    const value = prepared ? mask[i] : alpha * (ink === "dark" ? 1 - lum : lum);
    mask[i] = value;
    if (value > 0.25) {
      const x = i % width;
      const y = Math.floor(i / width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) throw new Error(`${name} has no ink`);
  const w = right - left + 1;
  const h = bottom - top + 1;
  // The cropped ink as black with the mask as its alpha.
  const cropped = new OffscreenCanvas(w, h);
  const out = cropped.getContext("2d");
  const image = out.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const value = mask[(y + top) * width + x + left];
      image.data[(y * w + x) * 4 + 3] = Math.round(Math.min(1, value) * 255);
    }
  }
  out.putImageData(image, 0, 0);
  window.prepInk ??= new Map();
  window.prepInk.set(name, cropped);
  return { width: w, height: h };
};

/** Runs in the page: keeps a way to turn a canvas into base64 PNG. */
const defineEncode = () => {
  window.prepEncode = async (canvas) => {
    const blob = await canvas.convertToBlob({ type: "image/png" });
    const data = new Uint8Array(await blob.arrayBuffer());
    let text = "";
    for (const byte of data) text += String.fromCharCode(byte);
    return btoa(text);
  };
};

/**
 * Runs in the page: the picture to paste for one symbol. It is `height`
 * pixels tall, taller than the editor's drawing, so that the editor scales
 * it to the drawing area's height, and its ink lies between `top` and
 * `bottom`, the cap height and the baseline as fractions of that height.
 */
const picture = async ({ name, height, top, bottom, pixelated }) => {
  const ink = window.prepInk.get(name);
  const inkHeight = (bottom - top) * height;
  const scale = inkHeight / ink.height;
  const inkWidth = ink.width * scale;
  const width = Math.round(
    Math.min(height * 2.8, Math.max(inkWidth + height * 0.2, height * 0.5)),
  );
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.imageSmoothingEnabled = !pixelated;
  context.imageSmoothingQuality = "high";
  context.drawImage(
    ink,
    (width - inkWidth) / 2,
    top * height,
    inkWidth,
    inkHeight,
  );
  return window.prepEncode(canvas);
};

/** Runs in the page: a numbered sheet of entries, ink or characters. */
const sheet = async ({ entries, columns, box, font, pixelated }) => {
  const cell = Math.round(box * 1.25);
  const label = 40;
  const rows = Math.ceil(entries.length / columns);
  const canvas = new OffscreenCanvas(columns * cell, rows * (cell + label));
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = !pixelated;
  for (const [index, entry] of entries.entries()) {
    const left = (index % columns) * cell;
    const top = Math.floor(index / columns) * (cell + label);
    if (entry.name !== undefined) {
      const ink = window.prepInk.get(entry.name);
      const scale = Math.min(box / ink.width, box / ink.height);
      const w = ink.width * scale;
      const h = ink.height * scale;
      context.imageSmoothingQuality = "high";
      context.drawImage(ink, left + (cell - w) / 2, top + (cell - h) / 2, w, h);
    } else {
      context.fillStyle = "#000000";
      context.font = `${String(Math.round(box * 0.8))}px "${font}"`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(entry.character, left + cell / 2, top + cell / 2);
    }
    context.fillStyle = "#b00020";
    context.font = "bold 28px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(
      String(index + 1),
      left + cell / 2,
      top + cell + label / 2 - 4,
    );
    context.strokeStyle = "#999999";
    context.strokeRect(left + 0.5, top + 0.5, cell - 1, cell + label - 1);
  }
  return window.prepEncode(canvas);
};

/**
 * Runs in the page: how alike each pair of kept masks is, as the overlap of
 * their ink once each is scaled into the same square, keeping its shape. A
 * mirror image counts too, as a reader can take one for the other: each pair
 * gets its best score over the second mask as it is, flipped left to right,
 * and flipped top to bottom, and says which.
 */
const likeness = ({ names, size }) => {
  const grid = (name, flipX, flipY) => {
    const ink = window.prepInk.get(name);
    const canvas = new OffscreenCanvas(size, size);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    const scale = Math.min(size / ink.width, size / ink.height);
    const w = ink.width * scale;
    const h = ink.height * scale;
    context.filter = "blur(1px)";
    context.translate(flipX ? size : 0, flipY ? size : 0);
    context.scale(flipX ? -1 : 1, flipY ? -1 : 1);
    context.drawImage(ink, (size - w) / 2, (size - h) / 2, w, h);
    const { data } = context.getImageData(0, 0, size, size);
    const values = new Float32Array(size * size);
    for (let i = 0; i < values.length; i++) values[i] = data[i * 4 + 3] / 255;
    return values;
  };
  const views = [
    ["", false, false],
    ["mirrored", true, false],
    ["flipped", false, true],
  ];
  const grids = names.map((name) =>
    views.map(([, flipX, flipY]) => grid(name, flipX, flipY)),
  );
  const overlap = (a, b) => {
    let both = 0;
    let either = 0;
    for (let i = 0; i < a.length; i++) {
      both += Math.min(a[i], b[i]);
      either += Math.max(a[i], b[i]);
    }
    return either === 0 ? 0 : both / either;
  };
  return names.map((_, a) =>
    names.map((__, b) => {
      let best = { score: -1, view: "" };
      for (const [at, [view]] of views.entries()) {
        const score = overlap(grids[a][0], grids[b][at]);
        if (score > best.score + 0.02) best = { score, view };
      }
      return best;
    }),
  );
};

function syllabicsFonts() {
  const fonts = execFileSync(
    "fc-list",
    [":lang=iu", "--format", "%{family}\\n"],
    { encoding: "utf8" },
  );
  return [
    ...new Set(
      fonts
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => line.split(",")[0]),
    ),
  ].sort(
    (a, b) =>
      Number(!a.includes("Canadian Aboriginal")) -
        Number(!b.includes("Canadian Aboriginal")) || a.localeCompare(b, "en"),
  );
}

async function sheetIndex(file) {
  const [header, ...rows] = (await readFile(file, "utf8"))
    .trimEnd()
    .split(/\r?\n/)
    .map((line) => line.split("\t"));
  const number = header.indexOf("number");
  const filename = header.indexOf("file");
  if (number < 0 || rows.some((row) => !/^\d+$/.test(row[number] ?? "")))
    throw new Error("Invalid sheet numbers in the index");
  return {
    hidden: filename < 0,
    entries: rows.map((row) => ({ number: row[number], file: row[filename] })),
  };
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

const page = await Page.open();
const call = (fn, value) => page.evaluate(fn, value);
const load = async (name, file, ink, prepared = false) =>
  page.evaluate(
    `(() => (${readInk})(${JSON.stringify({
      name,
      base64: (await readFile(file)).toString("base64"),
      ink,
      prepared,
    })}, ${pictureMask}))()`,
  );

try {
  if (command === "similar") {
    const [folder] = rest;
    const ink = flag("ink");
    const top = Number(flag("top", 5));
    const files = (await readdir(folder))
      .filter((file) => /\.png$/i.test(file) && !/^sheet-\d+\.png$/i.test(file))
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    const index = flag("index");
    const sheet = await sheetIndex(
      index ?? path.join(folder, "index.tsv"),
    ).catch((error) => {
      if (index === undefined && error.code === "ENOENT") return null;
      throw error;
    });
    const prepared =
      !index || path.resolve(folder) === path.resolve(path.dirname(index));
    const sourceEntries =
      sheet?.hidden && !prepared
        ? (await sheetIndex(path.join(path.dirname(index), "names.tsv")))
            .entries
        : sheet?.entries;
    const entries = sheet
      ? sourceEntries.map((entry) => ({
          ...entry,
          input: prepared ? `${entry.number}.png` : entry.file,
        }))
      : files.map((file) => ({ file, input: file }));
    if (entries.some(({ input }) => !files.includes(input)))
      throw new Error(
        "Pass the prepared folder containing the numbered PNGs, or a source folder with its unhidden index",
      );
    const hidden = sheet?.hidden || rest.includes("--hide-names");
    if (hidden && !sheet)
      throw new Error("--hide-names requires a sheet index");
    const names = entries.map(({ input, number }) => number ?? input);
    for (const [i, { input }] of entries.entries())
      await load(
        names[i],
        path.join(folder, input),
        ink,
        prepared && Boolean(sheet),
      );
    const scores = await call(likeness, { names, size: 48 });
    if (sheet)
      console.log(
        hidden
          ? "number\tother number\tscore\tview"
          : "file\tnumber\tother\tother number\tscore\tview",
      );
    for (const [a, entry] of entries.entries()) {
      const near = entries
        .map((other, b) => ({ other, ...scores[a][b] }))
        .filter(({ other }) => other !== entry)
        .sort((x, y) => y.score - x.score)
        .slice(0, top);
      if (sheet) {
        for (const { other, score, view } of near)
          console.log(
            [
              ...(hidden ? [] : [entry.file]),
              entry.number,
              ...(hidden ? [] : [other.file]),
              other.number,
              score.toFixed(2),
              view,
            ].join("\t"),
          );
      } else {
        const ranked = near.map(
          ({ other, score, view }) =>
            `${other.file} ${score.toFixed(2)}${view === "" ? "" : ` ${view}`}`,
        );
        console.log(`${entry.file}\t${ranked.join("\t")}`);
      }
    }
  } else if (command === "build") {
    const [planFile, out] = rest;
    const plan = JSON.parse(await readFile(planFile, "utf8"));
    const random = mulberry32(plan.seed ?? 1);
    const ink = plan.ink ?? "light";
    await call(defineEncode, null);
    await mkdir(path.join(out, "pictures"), { recursive: true });
    await mkdir(path.join(out, "sheets"), { recursive: true });
    let sizes = plan.sizes ?? { [plan.suffix ? "line" : "letter"]: plan.line };
    if (Array.isArray(sizes)) {
      if (
        !sizes.length ||
        new Set(sizes).size !== sizes.length ||
        sizes.some((size) => !["letter", "line"].includes(size))
      )
        throw new Error("sizes must list letter, line, or both");
      const { guides } = await page.evaluate(`(async () => {
        await document.fonts.ready;
        return (${fontGuides})(192);
      })()`);
      const box = {
        letter: { top: guides.cap / 192, bottom: guides.baseline / 192 },
        line: { top: guides.ascender / 192, bottom: guides.descender / 192 },
      };
      sizes = Object.fromEntries(sizes.map((size) => [size, box[size]]));
    }
    for (const [size, box] of Object.entries(sizes)) {
      if (
        !["letter", "line"].includes(size) ||
        !box ||
        !(0 <= box.top && box.top < box.bottom && box.bottom <= 1)
      ) {
        throw new Error(
          `Invalid ${size} box; expected letter or line with 0 <= top < bottom <= 1`,
        );
      }
    }
    const key = { seed: plan.seed ?? 1, line: plan.line, sizes, sets: {} };
    const listed = new Set(
      plan.sets.flatMap((set) =>
        [
          ...set.symbols
            .filter((symbol) => !symbol.absent)
            .map(({ file }) => file),
          ...set.distractors,
        ].map((file) => path.resolve(plan.examples, set.folder, file)),
      ),
    );
    for (const set of plan.sets) {
      if (!/^[A-Z]$/.test(set.name) || Object.hasOwn(key.sets, set.name))
        throw new Error(`Invalid or repeated set name ${set.name}`);
      const folder = path.join(plan.examples, set.folder);
      const entries = [];
      const pixelated =
        rest.includes("--pixelated") ||
        (set.pixelated ?? plan.pixelated ?? false);
      for (const [at, symbol] of set.symbols.entries()) {
        const id = `${set.name}${String(at + 1)}`;
        if (symbol.absent && listed.has(path.resolve(folder, symbol.file)))
          throw new Error(
            `${symbol.file} is marked absent but appears on a sheet`,
          );
        await load(id, path.join(folder, symbol.file), set.ink ?? ink);
        entries.push({ name: id, id, ...symbol });
        for (const [size, box] of Object.entries(sizes)) {
          const suffix = plan.sizes ? `-${size}` : (plan.suffix ?? "");
          const data = await call(picture, {
            name: id,
            height: plan.pictureHeight ?? 600,
            pixelated,
            ...box,
          });
          await writeFile(
            path.join(out, "pictures", `${id}${suffix}.png`),
            Buffer.from(data, "base64"),
          );
        }
      }
      for (const [at, file] of set.distractors.entries()) {
        const name = `${set.name}x${String(at + 1)}`;
        await load(name, path.join(folder, file), set.ink ?? ink);
        entries.push({ name, id: null, file });
      }
      const order = shuffle(
        entries.filter((entry) => !entry.absent),
        random,
      );
      if (!order.length) throw new Error(`Set ${set.name} needs candidates`);
      const data = await call(sheet, {
        entries: order.map(({ name }) => ({ name })),
        pixelated,
        columns: Math.min(5, order.length),
        box: 140,
      });
      await writeFile(
        path.join(out, "sheets", `${set.name}.png`),
        Buffer.from(data, "base64"),
      );
      const clearControl = set.symbols[set.clearControl - 1];
      if (
        set.clearControl !== undefined &&
        (!clearControl || clearControl.absent)
      )
        throw new Error(
          `Set ${set.name}'s clearControl must name an on-sheet symbol`,
        );
      let line = set.line;
      if (!Array.isArray(line)) {
        const pool = set.symbols.flatMap((symbol, i) =>
          symbol.absent || i + 1 === set.clearControl ? [] : [i + 1],
        );
        const include = new Set([...pool, ...(line?.include ?? [])]);
        if (clearControl) include.add(set.clearControl);
        if (line?.count < include.size)
          throw new Error(
            `Set ${set.name} needs a count of at least ${include.size} to show every required item`,
          );
        line = sampleSlots(pool, {
          seed: plan.seed ?? 1,
          ...line,
          include: [...include],
        });
      }
      if (
        line.some(
          (index) => !Number.isInteger(index) || !set.symbols[index - 1],
        ) ||
        (clearControl && !line.includes(set.clearControl))
      )
        throw new Error(
          `Invalid slot order or missing clear control in set ${set.name}`,
        );
      key.sets[set.name] = {
        folder: set.folder,
        kind: set.kind,
        symbols: Object.fromEntries(
          entries
            .filter(({ id }) => id !== null)
            .map(({ id, file, kind, absent }) => [
              id,
              {
                file,
                kind: kind ?? set.kind,
                ...(absent ? { absent: true } : {}),
              },
            ]),
        ),
        sheet: Object.fromEntries(
          order.map(({ id, file }, at) => [
            String(at + 1),
            id ?? `distractor:${file}`,
          ]),
        ),
        line: line.map((at) => `${set.name}${String(at)}`),
        clearControl: clearControl
          ? `${set.name}${set.clearControl}`
          : undefined,
      };
    }
    if (plan.control !== undefined) {
      const font = plan.control.font ?? syllabicsFonts()[0];
      if (!font) throw new Error("No installed font covers the control line");
      const characters = Array.from(plan.control.characters);
      const order = shuffle(characters, random);
      const data = await call(sheet, {
        entries: order.map((character) => ({ character })),
        columns: Math.min(5, order.length),
        box: 140,
        font,
      });
      await writeFile(
        path.join(out, "sheets", "control.png"),
        Buffer.from(data, "base64"),
      );
      key.control = {
        font,
        sheet: Object.fromEntries(
          order.map((character, at) => [String(at + 1), character]),
        ),
        line: Array.from(plan.control.line),
      };
    }
    await writeFile(
      path.join(out, "key.json"),
      `${JSON.stringify(key, null, 1)}\n`,
    );
    console.log(`prepared ${String(plan.sets.length)} sets in ${out}`);
  } else {
    console.error("usage: node prepare.mjs similar|build|fonts …");
    process.exitCode = 2;
  }
} finally {
  await call(() => {
    delete window.prepInk;
    delete window.prepEncode;
  }, null).catch(() => undefined);
  page.close();
}
