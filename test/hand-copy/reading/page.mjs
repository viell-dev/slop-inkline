// Test pages for reading symbols at text size: writes a note of lines that
// hold symbols among ordinary text, sets the conditions to read it under,
// takes its screenshot at its real pixel size, and measures each symbol from
// the pixels. Runs in a hand session.
//
//   node page.mjs note <layout.json>
//   node page.mjs condition '<json>'
//   node page.mjs shoot <out prefix> [--dpr 2] [--enlarge 3] [--pad 12]
//
// `note` writes the note that layout.json describes (see ../TOOLS.md) and
// opens it in Reading view.
//
// `condition` sets, from a JSON object, any of: fontSize (Obsidian's text
// size, in CSS pixels), theme ("light" or "dark"), symbolScale (Inkline's
// Symbol size, in percent), textColor (Inkline's Text colour, true or
// false), and embedSize (explicit dimensions in the note).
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
import { Page } from "../support/cdp.ts";
import { capture, Hand, movePointer } from "../support/hand.ts";
import {
  pixelMethod,
  position,
  savedSymbols,
  withMeasurement,
} from "../support/pixels.ts";
import { mulberry32, sampleSlots } from "../support/random.ts";

const [command, argument, ...flags] = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = flags.indexOf(`--${name}`);
  return at === -1 ? fallback : flags[at + 1];
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const layoutFile = "/tmp/hand-reading-layout.json";
const startFile = "/tmp/hand-reading-start.json";
const readingView =
  "The note is in Reading view. Use page.mjs edit to return to Live Preview.";

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT" && fallback !== undefined) return fallback;
    throw error;
  }
}

if (command === "layout") {
  const [copyFile] = flags;
  if (!argument || !copyFile)
    throw new Error("layout needs a key and a copies file");
  const key = await readJson(argument);
  const copies = await readJson(copyFile);
  const random = mulberry32(key.seed ?? 1);
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const code = () =>
    Array.from(
      { length: 4 },
      () => alphabet[Math.floor(random() * alphabet.length)],
    ).join("");
  const lines = Object.entries(key.sets).map(([label, set]) => ({
    label,
    set: label,
    code: code(),
    symbols: set.line.map((id) => {
      if (
        !Object.hasOwn(copies, id) ||
        typeof copies[id]?.name !== "string" ||
        copies[id].name.length === 0
      )
        throw new Error(`Missing saved copy for ${id}`);
      return { ...copies[id], id };
    }),
  }));
  if (key.control) {
    const label = Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ").find(
      (id) => !Object.hasOwn(key.sets, id),
    );
    if (!label) throw new Error("No line label left for the font control");
    lines.push({ label, code: code(), characters: key.control.line.join("") });
  }
  const output =
    JSON.stringify({ path: "Reading test.md", lines }, null, 2) + "\n";
  const out = flag("out");
  if (out) {
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, output);
  }
  await new Promise((resolve, reject) => {
    process.stdout.write(output, (error) =>
      error ? reject(error) : resolve(),
    );
  });
  process.exit(0);
}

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
const writeNote = async ({ path, lines, template, embedSize, embedWidths }) => {
  const vaultNames = window.app.vault.getFiles().map((file) => file.name);
  const nameOf = (slot) => (typeof slot === "string" ? slot : slot.name);
  for (const line of lines) {
    if (!line.symbols) continue;
    for (const slot of line.symbols) {
      const file = `${nameOf(slot)}.ink.png`;
      if (vaultNames.filter((name) => name === file).length !== 1) {
        throw new Error(`Expected one vault symbol named ${file}`);
      }
      if (
        typeof slot !== "string" &&
        (typeof slot.id !== "string" ||
          (slot.method !== undefined &&
            !["make-ink", "hand", "replay"].includes(slot.method)) ||
          (slot.size !== undefined && !["letter", "line"].includes(slot.size)))
      )
        throw new Error(`Invalid reading slot for ${file}`);
    }
  }
  const text = lines
    .map((line) => {
      const items = line.symbols
        ? line.symbols.map((slot) => {
            const name = nameOf(slot);
            const size = embedWidths?.[name] ?? embedSize;
            return `![[${name}.ink.png${size == null ? "" : `|${size}`}]]`;
          })
        : Array.from(line.characters);
      const pattern =
        line.type === "run"
          ? line.template
          : (template ??
            "{label}. Code {code} reads " +
              items.map((_, i) => `{${i + 1}}`).join(" ") +
              " here.");
      let out = pattern
        .replace("{label}", line.label)
        .replace("{code}", line.code);
      if (line.type === "run")
        return out.replace("{run}", items.join(line.separator ?? ""));
      for (const [at, item] of items.entries()) {
        const marker = `{${at + 1}}`;
        if (!out.includes(marker))
          throw new Error(`Line ${line.label} has no ${marker} placeholder`);
        out = out.replace(marker, item);
      }
      if (/\{\d+\}/.test(out))
        throw new Error(`Line ${line.label} has unused slot placeholders`);
      return out;
    })
    .join("\n\n");
  let file = window.app.vault.getFileByPath(path);
  const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  if (folder !== "" && window.app.vault.getFolderByPath(folder) === null) {
    await window.app.vault.createFolder(folder);
  }
  if (file === null) file = await window.app.vault.create(path, `${text}\n`);
  else await window.app.vault.modify(file, `${text}\n`);
  const leaf = window.app.workspace.getLeaf(false);
  await leaf.openFile(file, { state: { mode: "preview" } });
  return text;
};

function resolveLayout(layout) {
  const labels = new Set();
  for (const line of layout.lines) {
    if (!/^[A-Z]$/.test(line.label) || labels.has(line.label))
      throw new Error(`Invalid or repeated line label ${line.label}`);
    labels.add(line.label);
    if (line.sample) {
      line.symbols = sampleSlots(line.symbols ?? [], line.sample);
      if (
        line.type !== "run" &&
        line.symbols.some((slot) => typeof slot === "string")
      )
        throw new Error(
          `Sampled matching line ${line.label} needs slot objects with IDs`,
        );
      delete line.sample;
    }
    if (line.type === "run") {
      line.template ??=
        "{label}. The caretaker crossed the courtyard in the early morning and stopped beside a low stone wall to look at the inscription. {run} The inscription continued along the wall until the path turned toward the river.";
      if (!line.symbols?.length || !line.template.includes("{run}"))
        throw new Error(
          `Run line ${line.label} needs symbols and a {run} placeholder`,
        );
      if (line.separator !== undefined && !/^ *$/.test(line.separator))
        throw new Error(
          `Run line ${line.label}'s separator holds spaces only, or nothing`,
        );
    }
  }
  return layout;
}

async function saveLayout(layout) {
  let embedWidths;
  if (layout.embedHeight != null) {
    const names = [
      ...new Set(
        layout.lines.flatMap((line) =>
          (line.symbols ?? []).map((slot) =>
            typeof slot === "string" ? slot : slot.name,
          ),
        ),
      ),
    ];
    const sources = await savedSymbols(page, names);
    embedWidths = Object.fromEntries(
      Object.entries(sources).map(([name, { width }]) => [
        name,
        Math.max(1, Math.round((width * layout.embedHeight) / 192)),
      ]),
    );
  }
  const text = await call(writeNote, { ...layout, embedWidths });
  const json = JSON.stringify(layout, null, 2) + "\n";
  await writeFile(layoutFile, json);
  await writeFile("/out/reading-layout.json", json);
  return text;
}

/** Runs in the page: sets the conditions given. */
const setCondition = async (condition) => {
  if (condition.fontSize !== undefined) {
    // Obsidian keeps the text size per device, as Appearance sets it.
    window.app.setBaseFontSize(condition.fontSize);
  }
  if (condition.theme !== undefined) {
    window.app.changeTheme(
      condition.theme === "dark" ? "obsidian" : "moonstone",
    );
  }
  const tab = window.app.plugins.plugins.inkline.settingTab;
  if (condition.symbolScale !== undefined) {
    await tab.setControlValue("symbolScale", condition.symbolScale);
  }
  if (condition.textColor !== undefined) {
    await tab.setControlValue("textColor", condition.textColor);
  }
  return {
    fontSize: window.app.getBaseFontSize(),
    theme: document.body.classList.contains("theme-dark") ? "dark" : "light",
    symbolScale: tab.getControlValue("symbolScale"),
    textColor: tab.getControlValue("textColor"),
  };
};

async function rememberStart() {
  const layout = await readJson(layoutFile, {});
  const before = {
    ...(await call(setCondition, {})),
  };
  await writeFile(startFile, JSON.stringify(before), { flag: "wx" }).catch(
    (error) => {
      if (error.code !== "EEXIST") throw error;
    },
  );
  return {
    before: {
      ...before,
      embedSize: layout.embedSize ?? null,
      embedHeight: layout.embedHeight ?? null,
    },
    layout,
  };
}

async function readCondition(input) {
  const json = input?.startsWith("@")
    ? await readFile(input.slice(1), "utf8")
    : input;
  try {
    const condition = JSON.parse(json);
    if (!condition || typeof condition !== "object" || Array.isArray(condition))
      throw new Error("expected a JSON object");
    return condition;
  } catch (error) {
    throw new Error(
      `Invalid condition JSON: ${error.message}. In PowerShell, quote the object with single quotes (e.g. '{"embedHeight":96}') or use condition '@/out/condition.json'.`,
    );
  }
}

const openForEdit = async (path) => {
  const file = window.app.vault.getFileByPath(path);
  if (!file || file.extension !== "md")
    throw new Error(`No note named ${path}`);
  const leaf = window.app.workspace.getLeaf(false);
  await leaf.openFile(file, {
    active: true,
    state: { mode: "source", source: false },
  });
  const editor = leaf.view.editor;
  if (!editor || leaf.view.getMode() !== "source")
    throw new Error(`Could not open ${path} for editing`);
  editor.setCursor(editor.offsetToPos(editor.getValue().length));
  editor.focus();
  return editor.getLine(editor.lastLine()) !== "";
};

const caretInNote = (path) => {
  const leaf = window.app.workspace.activeLeaf;
  const root = leaf?.view.containerEl;
  if (leaf?.view.file?.path !== path || !root.querySelector(".is-live-preview"))
    throw new Error(`Could not open ${path} in Live Preview`);
  const line = root.querySelector(".cm-active.cm-line");
  if (!line) throw new Error(`Could not locate the cursor in ${path}`);
  const r = line.getBoundingClientRect();
  return { path, at: [r.left + 5, r.top + r.height / 2] };
};

async function clearHover() {
  const at = await call(() => {
    const reading = document.querySelector(
      ".workspace-leaf.mod-active .markdown-reading-view",
    );
    if (!reading) throw new Error("Open a test note in Reading view");
    const { left, right, top, bottom } = reading.getBoundingClientRect();
    for (const x of [left + 6, right - 18, (left + right) / 2]) {
      for (const y of [bottom - 14, top + 8, (top + bottom) / 2]) {
        const element = document.elementFromPoint(x, y);
        if (
          reading.contains(element) &&
          !element.closest("p, a, button, img, [title], [aria-label]")
        )
          return [x, y];
      }
    }
    // A tall page can fill the reading view. Move to the window frame.
    return [1, 1];
  });
  await movePointer(page, at);
  for (let i = 0; i < 30; i++) {
    await pause(50);
    const shown = await call(() =>
      [...document.querySelectorAll(".tooltip")].some(
        (tip) =>
          tip.getBoundingClientRect().width > 0 &&
          getComputedStyle(tip).opacity !== "0",
      ),
    );
    if (!shown) return;
  }
  throw new Error("A hover label is still visible");
}

/** Runs in the page: where the lines, symbols, and codes are, in CSS px. */
const locate = (layout) => {
  const view = document.querySelector(
    ".workspace-leaf.mod-active .markdown-reading-view",
  );
  if (!view) throw new Error("Open a test note in Reading view");
  if (layout.path !== window.app.workspace.getActiveFile()?.path)
    throw new Error(`Open ${layout.path} in Reading view`);
  const paragraphs = [...view.querySelectorAll(".markdown-preview-sizer p")];
  const rect = (r) => ({ x: r.x, y: r.y, w: r.width, h: r.height });
  const lines = paragraphs.map((p) => {
    const style = getComputedStyle(p);
    const canvas = new OffscreenCanvas(10, 10);
    const context = canvas.getContext("2d");
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const x = context.measureText("x").actualBoundingBoxAscent;
    const capital = context.measureText("H");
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
    const textRows = [];
    const all = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let node = all.nextNode(); node; node = all.nextNode()) {
      const row = document.createRange();
      row.selectNodeContents(node);
      for (const rect of row.getClientRects()) {
        if (rect.width > 0) textRows.push(rect.bottom);
      }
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
    const copy = layout.lines.find((line) => line.label === label);
    if (!copy) throw new Error(`Unexpected paragraph label ${label}`);
    const slots = copy.symbols;
    if (slots) {
      if (symbols.length !== slots.length)
        throw new Error(
          `Expected ${slots.length} images on line ${label}, found ${symbols.length}`,
        );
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
      type: copy.type,
      fontSize: parseFloat(style.fontSize),
      lineHeight: parseFloat(style.lineHeight),
      color: style.color,
      xHeight: x,
      capHeight: capital.actualBoundingBoxAscent,
      ascent: capital.fontBoundingBoxAscent,
      descent: capital.fontBoundingBoxDescent,
      code,
      textWrap: Math.max(...textRows) - Math.min(...textRows) > 2,
      characters,
      symbols,
    };
  });
  if (lines.length !== layout.lines.length)
    throw new Error("The note's paragraphs do not match the saved layout");
  const viewport = view
    .querySelector(".markdown-preview-view")
    .getBoundingClientRect();
  return { lines, viewport: rect(viewport), dpr: devicePixelRatio };
};

/**
 * Runs in the page: measures the screenshot's pixels. For each region, the
 * share of full ink in each pixel, along the line from the ground's colour
 * to the ink's; then, on the pixels at least half ink, the ink's box, how
 * much of it is ink, the stroke widths, and the enclosed spaces.
 */
const measure = async (
  { base64, regions, ground: given, enlarge },
  measureMask,
) => {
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

  const results = regions.map((region) => {
    // At a fractional edge, the pixel centre assigns a shared column to
    // one neighbour. Taking both floor and ceil would count it twice.
    const edge = (value) => Math.ceil(value - 0.5);
    const x0 = Math.max(0, edge(region.x));
    const y0 = Math.max(0, edge(region.y));
    const x1 = Math.min(bitmap.width, edge(region.x + region.w));
    const y1 = Math.min(bitmap.height, edge(region.y + region.h));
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
    return {
      ...measureMask(share, w, h, x0 - 1, y0 - 1),
      contrast: contrast(ink, ground),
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

const parseColor = (text) =>
  (text.match(/[\d.]+/gu) ?? ["0", "0", "0"]).slice(0, 3).map(Number);

try {
  if (command === "note") {
    const layout = resolveLayout(JSON.parse(await readFile(argument, "utf8")));
    delete layout.embedSize;
    delete layout.embedHeight;
    await rememberStart();
    console.log(await saveLayout(layout));
    await settle(1000);
    console.log(readingView);
  } else if (command === "edit") {
    const file = argument ?? "Welcome.md";
    if (await call(openForEdit, file)) await new Hand(page).key("Enter");
    await settle(100);
    console.log(JSON.stringify(await call(caretInNote, file)));
  } else if (command === "condition") {
    const reset = argument === "--reset";
    const requested = reset ? null : await readCondition(argument);
    const { before, layout } = await rememberStart();
    const condition = reset
      ? { ...(await readJson(startFile)), embedSize: null, embedHeight: null }
      : requested;
    const { embedSize: size, embedHeight: height } = condition;
    if (size !== undefined || height !== undefined) {
      if (size != null && !/^[1-9]\d*(x[1-9]\d*)?$/.test(String(size)))
        throw new Error(
          "embedSize must be a positive width, a widthxheight string, or null",
        );
      if (height != null && (!Number.isSafeInteger(height) || height < 1))
        throw new Error("embedHeight must be a positive integer or null");
      if (size != null && height != null)
        throw new Error("Use either embedSize or embedHeight");
      const embedSize =
        size ?? (size === null || height != null ? null : before.embedSize);
      const embedHeight =
        height ?? (height === null || size != null ? null : before.embedHeight);
      if (
        embedSize !== before.embedSize ||
        embedHeight !== before.embedHeight
      ) {
        if (!layout.lines)
          throw new Error("Open a test note before sizing embeds");
        await saveLayout({ ...layout, embedSize, embedHeight });
      }
    }
    const current = await readJson(layoutFile, {});
    const after = {
      ...(await call(setCondition, condition)),
      embedSize: current.embedSize ?? null,
      embedHeight: current.embedHeight ?? null,
    };
    await settle(1000);
    console.log(JSON.stringify({ before, after }));
  } else if (command === "shoot") {
    const prefix = argument;
    const dpr = Number(flag("dpr", 1));
    const enlarge = Number(flag("enlarge", 3));
    const pad = Number(flag("pad", 12));
    if (
      !Number.isFinite(dpr) ||
      dpr <= 0 ||
      !Number.isSafeInteger(enlarge) ||
      enlarge < 1 ||
      !Number.isFinite(pad) ||
      pad < 0
    )
      throw new Error(
        "Expected a positive pixel ratio, integer enlargement, and nonnegative padding",
      );
    const [windowWidth, windowHeight] = await evaluate(
      "[innerWidth, innerHeight]",
    );
    let overridden = false;
    const resize = async (height) => {
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: windowWidth,
        height,
        deviceScaleFactor: dpr,
        mobile: false,
      });
      overridden = true;
    };
    try {
      if (dpr !== 1) await resize(windowHeight);
      await evaluate(`(() => {
        const view = document.querySelector(".workspace-leaf.mod-active .markdown-preview-view");
        if (view) view.scrollTop = 0;
      })()`);
      await settle(1200);
      const layout = JSON.parse(await readFile(layoutFile, "utf8"));
      let where = await call(locate, layout);
      if (where.lines.length === 0)
        throw new Error("The note has no lines to measure");
      const bounds = (position) =>
        position.lines.flatMap((line) => [
          line.box,
          ...line.symbols.map(({ box }) => box),
        ]);
      const bottomOf = (position) =>
        Math.max(...bounds(position).map((b) => b.y + b.h)) + pad;
      const extra = Math.ceil(
        bottomOf(where) -
          Math.min(windowHeight, where.viewport.y + where.viewport.h),
      );
      let captureHeight = windowHeight;
      if (extra > 0) {
        captureHeight += extra + 2;
        await resize(captureHeight);
        await settle();
        where = await call(locate, layout);
        console.log(
          `Extended the capture viewport from ${windowHeight} to ${captureHeight} CSS px tall.`,
        );
      }
      await clearHover();
      const boxes = bounds(where);
      const top = Math.min(...boxes.map((b) => b.y)) - pad;
      const bottom = Math.max(...boxes.map((b) => b.y + b.h));
      const left = Math.min(...boxes.map((b) => b.x)) - pad;
      const right = Math.max(...boxes.map((b) => b.x + b.w));
      const clip = {
        x: Math.floor(left),
        y: Math.floor(top),
        width: Math.ceil(right + pad - Math.floor(left)),
        height: Math.ceil(bottom + pad - Math.floor(top)),
      };
      if (
        clip.x < Math.max(0, Math.floor(where.viewport.x)) ||
        clip.y < Math.max(0, Math.floor(where.viewport.y)) ||
        clip.x + clip.width >
          Math.min(
            windowWidth,
            Math.ceil(where.viewport.x + where.viewport.w),
          ) ||
        clip.y + clip.height >
          Math.min(
            captureHeight,
            Math.ceil(where.viewport.y + where.viewport.h),
          )
      ) {
        throw new Error(
          "The padded page still does not fit the capture viewport; check the note width or reduce --pad",
        );
      }
      const data = await capture(page, {
        clip: [clip.x, clip.y, clip.width, clip.height],
      });
      await mkdir(path.dirname(prefix), { recursive: true });
      await writeFile(`${prefix}.png`, Buffer.from(data, "base64"));
      // Device pixels of the screenshot to each CSS pixel.
      const condition = {
        ...(await call(setCondition, {})),
        embedSize: layout.embedSize ?? null,
        embedHeight: layout.embedHeight ?? null,
        dpr: where.dpr,
      };
      const textColor = condition.textColor;
      const names = [
        ...new Set(where.lines.flatMap((l) => l.symbols.map((s) => s.name))),
      ];
      const sources = await savedSymbols(page, names);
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
      const measured = await withMeasurement(page, measure, {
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
      let next = 0;
      const wraps = [];
      const lines = where.lines.map((line) => {
        const lineHeight = line.lineHeight * where.dpr;
        const metrics = (result, baseline, boxHeight = lineHeight) =>
          position(result.inkBox, boxHeight, {
            ascender: baseline - line.ascent * where.dpr,
            cap: baseline - line.capHeight * where.dpr,
            xheight: baseline - line.xHeight * where.dpr,
            baseline,
            descender: baseline + line.descent * where.dpr,
          });
        const out = {
          label: line.label,
          set: line.set,
          type: line.type,
          fontSize: line.fontSize,
          lineHeight: line.lineHeight,
          xHeight: line.xHeight * where.dpr,
          capHeight: line.capHeight * where.dpr,
        };
        if (line.code !== undefined) {
          out.code = { text: line.code.text, ...measured.results[next++] };
        }
        out.characters = line.characters.map((character) => {
          const result = measured.results[next++];
          const box = toImage(character.box);
          const baseline =
            box.y + (box.h + (line.ascent - line.descent) * where.dpr) / 2;
          return {
            character: character.character,
            box,
            boxHeight: box.h,
            ...result,
            ...metrics(result, baseline),
          };
        });
        out.symbols = line.symbols.map((symbol, slot) => {
          const result = measured.results[next++];
          const file = sources[symbol.name];
          const sourceHoles = file.holes.filter((area) => area >= 4);
          const scale = (symbol.box.h * where.dpr) / file.height;
          const box = toImage(symbol.box);
          const baseline = box.y + box.h * 0.75;
          return {
            slot: slot + 1,
            name: symbol.name,
            id: symbol.id,
            method: symbol.method,
            size: symbol.size,
            boxWidth: symbol.box.w * where.dpr,
            boxHeight: symbol.box.h * where.dpr,
            box,
            ...result,
            ...metrics(result, baseline, box.h),
            textLineShare: result.inkHeight / lineHeight,
            holes: result.holes.length,
            smallestHole: result.holes[0] ?? null,
            source: {
              thinnest: file.thinnest,
              median: file.median,
              holes: sourceHoles.length,
              smallestHole: sourceHoles[0] ?? null,
            },
            expected: {
              thinnest: file.thinnest * scale,
              median: file.median * scale,
              smallestHole:
                sourceHoles[0] === undefined
                  ? null
                  : sourceHoles[0] * scale * scale,
            },
          };
        });
        const items = out.symbols.length ? out.symbols : out.characters;
        const pairs = items.slice(1).map((next, i) => {
          const previous = items[i];
          return {
            from: i + 1,
            to: i + 2,
            wraps:
              Math.abs(previous.guides.baseline - next.guides.baseline) >
              2 * where.dpr,
            gap:
              !previous.inkBox || !next.inkBox
                ? null
                : next.inkBox.left - previous.inkBox.right,
          };
        });
        const wrappedPairs = pairs.filter((pair) => pair.wraps);
        out.wrapped = line.textWrap || wrappedPairs.length > 0;
        for (const { from, to } of wrappedPairs)
          wraps.push({ line: line.label, from, to });
        if (line.textWrap && !wrappedPairs.length)
          wraps.push({ line: line.label, from: null, to: null });
        if (line.type === "run")
          out.neighbours = pairs.map((pair) => ({
            ...pair,
            gap: pair.wraps ? null : pair.gap,
          }));
        return out;
      });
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
      for (const wrap of wraps)
        console.log(
          wrap.to === null
            ? `Line ${wrap.line} wraps within its text; no break falls between its items.`
            : `Line ${wrap.line} wrapped between items ${wrap.from} and ${wrap.to} (new row at item ${wrap.to}).`,
        );
    } finally {
      if (overridden) await page.send("Emulation.clearDeviceMetricsOverride");
    }
    console.log(readingView);
  } else {
    console.error("usage: node page.mjs layout|note|edit|condition|shoot …");
    process.exitCode = 2;
  }
} finally {
  page.close();
}
