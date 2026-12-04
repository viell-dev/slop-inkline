// Test pages for reading symbols at text size: writes a note of lines that
// hold symbols among ordinary text, sets the conditions to read it under,
// takes its screenshot at its real pixel size, and measures each symbol from
// the pixels. Runs in a hand session.
//
//   node page.mjs note <layout.json>
//   node page.mjs condition '<json>'
//   node page.mjs shoot <out prefix> [--dpr 2] [--enlarge 3] [--pad 12]
//
// `note` writes the note that layout.json describes (see ../README.md) and
// opens it in Reading view.
//
// `condition` sets, from a JSON object, any of: fontSize (Obsidian's text
// size, in CSS pixels), theme ("light" or "dark"), symbolScale (Inkline's
// Symbol size, in percent), textColor (Inkline's Text colour, true or
// false). Setting up goes through the page, never through a drawing.
//
// `shoot` sets the device pixel ratio for as long as it takes, waits for the
// note to draw again, and writes:
//   <prefix>.png        the note's lines at their real pixel size
//   <prefix>-x<n>.png   the same pixels enlarged n times, each pixel a block,
//                       as a person leaning closer sees no more detail
//   <prefix>.json       the conditions and the measurements of each symbol
//                       and of the text around it
// A ratio of 1 leaves the window as the session starts it.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Page } from "../cdp.mjs";
import { capture } from "../hand.mjs";

const [command, argument, ...flags] = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = flags.indexOf(`--${name}`);
  return at === -1 ? fallback : flags[at + 1];
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const page = await Page.open();
const evaluate = (code) => page.evaluate(code);
const call = (fn, value) => page.evaluate(fn, value);

/** Waits for the note's images to load and for two frames to draw. */
const settle = async (ms = 600) => {
  await pause(ms);
  await evaluate(`(async () => {
    const images = [...document.querySelectorAll(
      ".workspace-leaf.mod-active .markdown-reading-view img")];
    await Promise.all(images.map((image) => image.decode().catch(() => {})));
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)));
  })()`);
  await pause(200);
};

/** Runs in the page: writes the note and opens it in Reading view. */
const writeNote = async ({ path, lines, template }) => {
  const vaultNames = app.vault.getFiles().map((file) => file.name);
  const copies = {};
  const nameOf = (slot) => (typeof slot === "string" ? slot : slot.name);
  for (const line of lines) {
    if (!line.symbols) continue;
    if (Object.hasOwn(copies, line.label))
      throw new Error(`Repeated label ${line.label}`);
    copies[line.label] = { slots: line.symbols, set: line.set };
    for (const slot of line.symbols) {
      const file = `${nameOf(slot)}.ink.png`;
      if (vaultNames.filter((name) => name === file).length !== 1) {
        throw new Error(`Expected one vault symbol named ${file}`);
      }
      if (
        typeof slot !== "string" &&
        (typeof slot.id !== "string" ||
          !["make-ink", "hand", "replay"].includes(slot.method) ||
          !["letter", "line"].includes(slot.size))
      )
        throw new Error(`Invalid reading slot for ${file}`);
    }
  }
  const text = lines
    .map((line) => {
      const items = line.symbols
        ? line.symbols.map((slot) => `![[${nameOf(slot)}.ink.png]]`)
        : Array.from(line.characters);
      let out = template
        .replace("{label}", line.label)
        .replace("{code}", line.code);
      for (const [at, item] of items.entries()) {
        out = out.replace(`{${String(at + 1)}}`, item);
      }
      return out;
    })
    .join("\n\n");
  let file = app.vault.getFileByPath(path);
  const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  if (folder !== "" && app.vault.getFolderByPath(folder) === null) {
    await app.vault.createFolder(folder);
  }
  if (file === null) file = await app.vault.create(path, `${text}\n`);
  else await app.vault.modify(file, `${text}\n`);
  const leaf = app.workspace.getLeaf(false);
  await leaf.openFile(file, { state: { mode: "preview" } });
  window.handCopyReadingLayout = { path, copies };
  return text;
};

/** Runs in the page: sets the conditions given. */
const setCondition = async (condition) => {
  if (condition.fontSize !== undefined) {
    // Obsidian keeps the text size per device, as Appearance sets it.
    app.setBaseFontSize(condition.fontSize);
  }
  if (condition.theme !== undefined) {
    app.changeTheme(condition.theme === "dark" ? "obsidian" : "moonstone");
  }
  const tab = app.plugins.plugins.inkline.settingTab;
  if (condition.symbolScale !== undefined) {
    await tab.setControlValue("symbolScale", condition.symbolScale);
  }
  if (condition.textColor !== undefined) {
    await tab.setControlValue("textColor", condition.textColor);
  }
  return {
    fontSize: app.getBaseFontSize(),
    theme: document.body.classList.contains("theme-dark") ? "dark" : "light",
    symbolScale: tab.getControlValue("symbolScale"),
    textColor: tab.getControlValue("textColor"),
  };
};

/** Runs in the page: where the lines, symbols, and codes are, in CSS px. */
const locate = () => {
  const view = document.querySelector(
    ".workspace-leaf.mod-active .markdown-reading-view",
  );
  if (!view) throw new Error("Open a test note in Reading view");
  const layout = window.handCopyReadingLayout;
  const copies =
    layout?.path === app.workspace.getActiveFile()?.path
      ? layout?.copies
      : undefined;
  const paragraphs = [...view.querySelectorAll(".markdown-preview-sizer p")];
  const rect = (r) => ({ x: r.x, y: r.y, w: r.width, h: r.height });
  const lines = paragraphs.map((p) => {
    const style = getComputedStyle(p);
    const canvas = new OffscreenCanvas(10, 10);
    const context = canvas.getContext("2d");
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const x = context.measureText("x").actualBoundingBoxAscent;
    const capital = context.measureText("H").actualBoundingBoxAscent;
    // The code: the run of text after "Code ".
    let code;
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.data.indexOf("Code ");
      if (at === -1) continue;
      const start = at + 5;
      const end = node.data.indexOf(" ", start);
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, end === -1 ? node.data.length : end);
      code = {
        text: range.toString(),
        box: rect(range.getBoundingClientRect()),
      };
      break;
    }
    // Font characters standing in for symbols, as in the control line.
    const characters = [];
    const all = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let node = all.nextNode(); node; node = all.nextNode()) {
      for (let at = 0; at < node.data.length; at++) {
        if (/[᐀-ᙿ]/u.test(node.data[at])) {
          const range = document.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + 1);
          characters.push({
            character: node.data[at],
            box: rect(range.getBoundingClientRect()),
          });
        }
      }
    }
    const symbols = [...p.querySelectorAll("img")].map((image) => ({
      name: decodeURIComponent(
        (image.getAttribute("src") ?? "").split("/").pop().split("?")[0],
      ).replace(/\.ink\.png$/u, ""),
      box: rect(image.getBoundingClientRect()),
    }));
    const label = p.textContent.trim().slice(0, 1);
    const copy = copies?.[label];
    const slots = copy?.slots;
    if (slots) {
      if (symbols.length !== slots.length)
        throw new Error(`Missing image on line ${label}`);
      for (const [i, slot] of slots.entries()) {
        const name = typeof slot === "string" ? slot : slot.name;
        if (symbols[i].name !== name)
          throw new Error(`Unexpected image on line ${label}, slot ${i + 1}`);
        if (typeof slot !== "string") {
          const { id, method, size } = slot;
          Object.assign(symbols[i], { id, method, size });
        }
      }
    }
    return {
      box: rect(p.getBoundingClientRect()),
      label,
      set: copy?.set,
      fontSize: parseFloat(style.fontSize),
      lineHeight: parseFloat(style.lineHeight),
      color: style.color,
      xHeight: x,
      capHeight: capital,
      code,
      characters,
      symbols,
    };
  });
  return { lines, dpr: devicePixelRatio };
};

/**
 * Runs in the page: measures the screenshot's pixels. For each region, the
 * share of full ink in each pixel, along the line from the ground's colour
 * to the ink's; then, on the pixels at least half ink, the ink's box, how
 * much of it is ink, the stroke widths, and the enclosed spaces.
 */
const measure = async ({ base64, regions, ground: given, enlarge }) => {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(bitmap, 0, 0);
  const all = context.getImageData(0, 0, bitmap.width, bitmap.height);
  // The ground, unless given: the commonest colour of the top row, which
  // the padding keeps clear of the text.
  let ground = given;
  if (ground === undefined) {
    const counts = new Map();
    for (let x = 0; x < bitmap.width; x++) {
      const key = [0, 1, 2].map((c) => all.data[x * 4 + c]).join(",");
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    ground = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])[0][0]
      .split(",")
      .map(Number);
  }

  const luminance = ([r, g, b]) => {
    const linear = (c) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  };
  const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  /** Shapes in a binary mask: the stroke widths and the holes. */
  const shapes = (mask, w, h) => {
    const distance = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) distance[i] = mask[i] ? 1e9 : 0;
    const at = (x, y) =>
      x < 0 || y < 0 || x >= w || y >= h ? 0 : distance[y * w + x];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!mask[i]) continue;
        distance[i] = Math.min(
          distance[i],
          at(x - 1, y) + 1,
          at(x, y - 1) + 1,
          at(x - 1, y - 1) + Math.SQRT2,
          at(x + 1, y - 1) + Math.SQRT2,
        );
      }
    }
    for (let y = h - 1; y >= 0; y--) {
      for (let x = w - 1; x >= 0; x--) {
        const i = y * w + x;
        if (!mask[i]) continue;
        distance[i] = Math.min(
          distance[i],
          at(x + 1, y) + 1,
          at(x, y + 1) + 1,
          at(x + 1, y + 1) + Math.SQRT2,
          at(x - 1, y + 1) + Math.SQRT2,
        );
      }
    }
    const widths = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const d = distance[y * w + x];
        if (d === 0) continue;
        let ridge = true;
        for (let dy = -1; dy <= 1 && ridge; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if ((dx !== 0 || dy !== 0) && at(x + dx, y + dy) > d) {
              ridge = false;
              break;
            }
          }
        }
        if (ridge) widths.push(2 * d - 1);
      }
    }
    widths.sort((a, b) => a - b);
    const quantile = (q) =>
      widths.length === 0
        ? 0
        : widths[Math.min(widths.length - 1, Math.floor(q * widths.length))];
    // Holes: ground not joined to the outside, 4-connected.
    const seen = new Uint8Array(w * h);
    const holes = [];
    for (let start = 0; start < w * h; start++) {
      if (mask[start] || seen[start]) continue;
      const stack = [start];
      seen[start] = 1;
      let area = 0;
      let outside = false;
      while (stack.length > 0) {
        const i = stack.pop();
        area++;
        const x = i % w;
        const y = Math.floor(i / w);
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) outside = true;
        for (const [nx, ny] of [
          [x - 1, y],
          [x + 1, y],
          [x, y - 1],
          [x, y + 1],
        ]) {
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (mask[j] || seen[j]) continue;
          seen[j] = 1;
          stack.push(j);
        }
      }
      if (!outside) holes.push(area);
    }
    holes.sort((a, b) => a - b);
    return {
      thinnest: quantile(0.1),
      median: quantile(0.5),
      holes,
    };
  };

  const results = regions.map((region) => {
    const x0 = Math.max(0, Math.floor(region.x));
    const y0 = Math.max(0, Math.floor(region.y));
    const x1 = Math.min(bitmap.width, Math.ceil(region.x + region.w));
    const y1 = Math.min(bitmap.height, Math.ceil(region.y + region.h));
    // One pixel of ground around the box, so that holes are told apart from
    // the outside.
    const w = x1 - x0 + 2;
    const h = y1 - y0 + 2;
    const ink = region.ink;
    const span = [0, 1, 2].map((c) => ink[c] - ground[c]);
    const length = span.reduce((sum, v) => sum + v * v, 0);
    const share = new Float32Array(w * h);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * bitmap.width + x) * 4;
        let dot = 0;
        for (let c = 0; c < 3; c++) {
          dot += (all.data[i + c] - ground[c]) * span[c];
        }
        share[(y - y0 + 1) * w + (x - x0 + 1)] = Math.max(
          0,
          Math.min(1, length === 0 ? 0 : dot / length),
        );
      }
    }
    const mask = new Uint8Array(w * h);
    let [left, top, right, bottom] = [w, h, -1, -1];
    let inked = 0;
    let faint = 0;
    let some = 0;
    let mass = 0;
    for (let i = 0; i < w * h; i++) {
      mass += share[i];
      if (share[i] > 0.1) some++;
      if (share[i] > 0.1 && share[i] < 0.5) faint++;
      if (share[i] >= 0.5) {
        mask[i] = 1;
        inked++;
        const x = i % w;
        const y = Math.floor(i / w);
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    if (right < 0) {
      return {
        inkWidth: 0,
        inkHeight: 0,
        coverage: 0,
        faint: some === 0 ? 0 : 1,
        contrast: contrast(ink, ground),
        thinnest: 0,
        median: 0,
        holes: [],
      };
    }
    const bw = right - left + 1;
    const bh = bottom - top + 1;
    const { thinnest, median, holes } = shapes(mask, w, h);
    return {
      inkWidth: bw,
      inkHeight: bh,
      inkTop: y0 + top - 1,
      coverage: inked / (bw * bh),
      mass: mass / (bw * bh),
      faint: some === 0 ? 0 : faint / some,
      contrast: contrast(ink, ground),
      thinnest,
      median,
      holes,
    };
  });

  let enlarged;
  if (enlarge > 1) {
    const big = new OffscreenCanvas(
      bitmap.width * enlarge,
      bitmap.height * enlarge,
    );
    const bigContext = big.getContext("2d");
    bigContext.imageSmoothingEnabled = false;
    bigContext.drawImage(bitmap, 0, 0, big.width, big.height);
    const blob = await big.convertToBlob({ type: "image/png" });
    const data = new Uint8Array(await blob.arrayBuffer());
    let text = "";
    for (const byte of data) text += String.fromCharCode(byte);
    enlarged = btoa(text);
  }
  return {
    width: bitmap.width,
    height: bitmap.height,
    ground,
    results,
    enlarged,
  };
};

/**
 * Runs in the page: a symbol file's own pixels, measured as `measure` does,
 * at the file's resolution, and its ink's colour.
 */
const source = async ({ names }) => {
  const out = {};
  for (const name of names) {
    const file = app.vault.getFiles().find((f) => f.name === `${name}.ink.png`);
    if (file === undefined) continue;
    const bytes = await app.vault.adapter.readBinary(file.path);
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    const colors = [];
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 230) colors.push([data[i], data[i + 1], data[i + 2]]);
    }
    const middle = colors[Math.floor(colors.length / 2)] ?? [0, 0, 0];
    out[name] = {
      width: bitmap.width,
      height: bitmap.height,
      color: middle,
      // The alpha as a picture of white ink on black, for `measure`.
      base64: await (async () => {
        const flat = new OffscreenCanvas(bitmap.width + 2, bitmap.height + 2);
        const flatContext = flat.getContext("2d");
        const image = flatContext.createImageData(flat.width, flat.height);
        for (let y = 0; y < flat.height; y++) {
          for (let x = 0; x < flat.width; x++) {
            const o = (y * flat.width + x) * 4;
            const inside =
              x > 0 && y > 0 && x <= bitmap.width && y <= bitmap.height;
            const a = inside
              ? data[((y - 1) * bitmap.width + (x - 1)) * 4 + 3]
              : 0;
            image.data[o] = a;
            image.data[o + 1] = a;
            image.data[o + 2] = a;
            image.data[o + 3] = 255;
          }
        }
        flatContext.putImageData(image, 0, 0);
        const blob = await flat.convertToBlob({ type: "image/png" });
        const bytesOut = new Uint8Array(await blob.arrayBuffer());
        let text = "";
        for (const byte of bytesOut) text += String.fromCharCode(byte);
        return btoa(text);
      })(),
    };
  }
  return out;
};

const parseColor = (text) =>
  (text.match(/[\d.]+/gu) ?? ["0", "0", "0"]).slice(0, 3).map(Number);

try {
  if (command === "note") {
    const layout = JSON.parse(await readFile(argument, "utf8"));
    console.log(await call(writeNote, layout));
    await settle(1000);
  } else if (command === "condition") {
    console.log(JSON.stringify(await call(setCondition, JSON.parse(argument))));
    await settle(1000);
  } else if (command === "shoot") {
    const prefix = argument;
    const dpr = Number(flag("dpr", 1));
    const enlarge = Number(flag("enlarge", 3));
    const pad = Number(flag("pad", 12));
    const size = await evaluate("[innerWidth, innerHeight]");
    if (dpr !== 1) {
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: size[0],
        height: size[1],
        deviceScaleFactor: dpr,
        mobile: false,
      });
    }
    try {
      await settle(1200);
      const where = await call(locate, null);
      if (where.lines.length === 0)
        throw new Error("The note has no lines to measure");
      const top = Math.min(...where.lines.map((l) => l.box.y)) - pad;
      const bottom = Math.max(...where.lines.map((l) => l.box.y + l.box.h));
      const left = Math.min(...where.lines.map((l) => l.box.x)) - pad;
      const right = Math.max(...where.lines.map((l) => l.box.x + l.box.w));
      const clip = {
        x: Math.floor(left),
        y: Math.floor(top),
        width: Math.ceil(right + pad - Math.floor(left)),
        height: Math.ceil(bottom + pad - Math.floor(top)),
      };
      if (
        clip.x < 0 ||
        clip.y < 0 ||
        clip.x + clip.width > size[0] ||
        clip.y + clip.height > size[1]
      ) {
        throw new Error(
          "The shot does not fit on screen; widen the window or shorten the page",
        );
      }
      const data = await capture(page, {
        clip: [clip.x, clip.y, clip.width, clip.height],
      });
      await mkdir(path.dirname(prefix), { recursive: true });
      await writeFile(`${prefix}.png`, Buffer.from(data, "base64"));
      // Device pixels of the screenshot to each CSS pixel.
      const condition = await call(setCondition, {});
      const textColor = condition.textColor;
      const names = [
        ...new Set(where.lines.flatMap((l) => l.symbols.map((s) => s.name))),
      ];
      const sources = await call(source, { names });
      const regions = [];
      const toImage = (box) => ({
        x: (box.x - clip.x) * where.dpr,
        y: (box.y - clip.y) * where.dpr,
        w: box.w * where.dpr,
        h: box.h * where.dpr,
      });
      for (const line of where.lines) {
        const textInk = parseColor(line.color);
        if (line.code !== undefined) {
          regions.push({ ...toImage(line.code.box), ink: textInk });
        }
        for (const character of line.characters) {
          regions.push({ ...toImage(character.box), ink: textInk });
        }
        for (const symbol of line.symbols) {
          const stored = sources[symbol.name]?.color ?? [0, 0, 0];
          regions.push({
            ...toImage(symbol.box),
            ink: textColor ? textInk : stored,
          });
        }
      }
      // The ground is read from the screenshot; stored-colour ink is drawn
      // over it.
      const measured = await call(measure, {
        base64: data,
        regions,
        enlarge,
      });
      if (measured.enlarged !== undefined) {
        await writeFile(
          `${prefix}-x${String(enlarge)}.png`,
          Buffer.from(measured.enlarged, "base64"),
        );
      }
      // Each symbol's own file, measured the same way.
      const sourceShapes = {};
      for (const [name, file] of Object.entries(sources)) {
        const [result] = (
          await call(measure, {
            base64: file.base64,
            regions: [
              {
                x: 1,
                y: 1,
                w: file.width,
                h: file.height,
                ink: [255, 255, 255],
              },
            ],
            ground: [0, 0, 0],
            enlarge: 1,
          })
        ).results;
        sourceShapes[name] = {
          width: file.width,
          height: file.height,
          color: file.color,
          thinnest: result.thinnest,
          median: result.median,
          holes: result.holes.filter((area) => area >= 4),
          inkHeight: result.inkHeight,
          coverage: result.coverage,
        };
      }
      let next = 0;
      const lines = where.lines.map((line) => {
        const out = {
          label: line.label,
          set: line.set,
          fontSize: line.fontSize,
          lineHeight: line.lineHeight,
          xHeight: line.xHeight * where.dpr,
          capHeight: line.capHeight * where.dpr,
        };
        if (line.code !== undefined) {
          out.code = { text: line.code.text, ...measured.results[next++] };
        }
        out.characters = line.characters.map((character) => ({
          character: character.character,
          boxHeight: character.box.h * where.dpr,
          ...measured.results[next++],
        }));
        out.symbols = line.symbols.map((symbol, slot) => {
          const result = measured.results[next++];
          const file = sourceShapes[symbol.name];
          const scale = (symbol.box.h * where.dpr) / file.height;
          return {
            slot: slot + 1,
            name: symbol.name,
            id: symbol.id,
            method: symbol.method,
            size: symbol.size,
            boxWidth: symbol.box.w * where.dpr,
            boxHeight: symbol.box.h * where.dpr,
            ...result,
            holes: result.holes.length,
            smallestHole: result.holes[0] ?? null,
            source: {
              thinnest: file.thinnest,
              median: file.median,
              holes: file.holes.length,
              smallestHole: file.holes[0] ?? null,
            },
            expected: {
              thinnest: file.thinnest * scale,
              median: file.median * scale,
              smallestHole:
                file.holes[0] === undefined
                  ? null
                  : file.holes[0] * scale * scale,
            },
          };
        });
        return out;
      });
      const record = {
        condition: { ...condition, dpr: where.dpr },
        image: { width: measured.width, height: measured.height, clip },
        ground: measured.ground,
        lines,
      };
      await writeFile(`${prefix}.json`, `${JSON.stringify(record, null, 1)}\n`);
      console.log(
        `${prefix}.png ${String(measured.width)}x${String(measured.height)} ` +
          `at ${String(where.dpr)}x`,
      );
    } finally {
      if (dpr !== 1) await page.send("Emulation.clearDeviceMetricsOverride");
    }
  } else {
    console.error("usage: node page.mjs note|condition|shoot …");
    process.exitCode = 2;
  }
} finally {
  page.close();
}
