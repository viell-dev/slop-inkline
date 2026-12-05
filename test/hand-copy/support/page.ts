// What reading/page.ts works out without Obsidian: the layout of a test
// note and its checks, the note's text, the conditions asked for, and the
// records of a shot; and the functions it runs in Obsidian's window, which
// write the note, set the conditions, find the lines, and read the pixels.

import { isRecord } from "./json.ts";
import {
  position,
  type InkBox,
  type MaskMeasurement,
  type measureMask,
  type SavedSymbol,
} from "./pixels.ts";
import { mulberry32, parseSample, sampleSlots } from "./random.ts";

/** How a copy was made. */
export const copyMethods = ["make-ink", "hand"];

/** A symbol of a line: a saved name, or one with its ID, method, and size. */
export type Slot = string | SlotObject;

export interface SlotObject {
  name: string;
  id?: string;
  method?: string;
  size?: string;
}

/** A paragraph of the note: symbols in coded text, a run, or characters. */
export interface LayoutLine {
  label: string;
  set?: string;
  code?: string;
  type?: string;
  template?: string;
  separator?: string;
  symbols?: Slot[];
  characters?: string;
  sample?: unknown;
}

export interface Layout {
  path: string;
  template?: string;
  lines: LayoutLine[];
  embedSize?: string | number | null;
  embedHeight?: number | null;
}

const isString = (value: unknown): value is string => typeof value === "string";

const isSlot = (value: unknown): value is Slot =>
  isString(value) || (isRecord(value) && isString(value.name));

function optional(record: Record<string, unknown>, ...keys: string[]): boolean {
  return keys.every(
    (key) => record[key] === undefined || isString(record[key]),
  );
}

function parseLine(value: unknown): LayoutLine {
  if (!isRecord(value) || !isString(value.label))
    throw new Error(
      `Invalid or repeated line label ${String(isRecord(value) ? value.label : value)}`,
    );
  const { label } = value;
  if (
    !optional(
      value,
      "set",
      "code",
      "type",
      "template",
      "separator",
      "characters",
    ) ||
    (value.symbols !== undefined &&
      !(Array.isArray(value.symbols) && value.symbols.every(isSlot)))
  )
    throw new Error(
      `Line ${label} needs text fields as strings, and symbols as saved names or slots with a name`,
    );
  // Keep every field the layout gives, as the note's layout is written back.
  return { ...value, label };
}

/** Reads a layout, checking the type of each field it uses. */
export function parseLayout(value: unknown, source: string): Layout {
  if (
    !isRecord(value) ||
    !isString(value.path) ||
    !Array.isArray(value.lines) ||
    !optional(value, "template") ||
    (value.embedSize != null &&
      !isString(value.embedSize) &&
      typeof value.embedSize !== "number") ||
    (value.embedHeight != null && typeof value.embedHeight !== "number")
  )
    throw new Error(`${source} must hold a layout with a path and lines`);
  const lines: unknown[] = value.lines;
  return { ...value, path: value.path, lines: lines.map(parseLine) };
}

const defaultRun =
  "{label}. The caretaker crossed the courtyard in the early morning and stopped beside a low stone wall to look at the inscription. {run} The inscription continued along the wall until the path turned toward the river.";

/** Checks a layout's lines, and draws the slots of those with a sample. */
export function resolveLayout(layout: Layout): Layout {
  const labels = new Set<string>();
  const lines = layout.lines.map((given) => {
    const line = { ...given };
    if (!/^[A-Z]$/.test(line.label) || labels.has(line.label))
      throw new Error(`Invalid or repeated line label ${line.label}`);
    labels.add(line.label);
    if (line.sample) {
      line.symbols = sampleSlots(
        line.symbols ?? [],
        parseSample(line.sample, isSlot),
      );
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
      line.template ??= defaultRun;
      if (!line.symbols?.length || !line.template.includes("{run}"))
        throw new Error(
          `Run line ${line.label} needs symbols and a {run} placeholder`,
        );
      if (line.separator !== undefined && !/^ *$/.test(line.separator))
        throw new Error(
          `Run line ${line.label}'s separator holds spaces only, or nothing`,
        );
    }
    return line;
  });
  return { ...layout, lines };
}

export const nameOf = (slot: Slot): string =>
  typeof slot === "string" ? slot : slot.name;

/**
 * Checks each slot against the vault's file names: one saved symbol of its
 * name, and a known method and size.
 */
export function checkSlots(
  lines: readonly LayoutLine[],
  vaultNames: readonly string[],
): void {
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
          (slot.method !== undefined && !copyMethods.includes(slot.method)) ||
          (slot.size !== undefined && !["letter", "line"].includes(slot.size)))
      )
        throw new Error(
          `Invalid reading slot for ${file}: an object needs an "id", and takes a "method" of ${copyMethods.join(" or ")} and a "size" of letter or line`,
        );
    }
  }
}

/** The note's text: each line's paragraph, its slots as embeds. */
export function noteText(
  { lines, template }: Pick<Layout, "lines" | "template">,
  embedSize: string | number | null | undefined,
  embedWidths?: Record<string, number>,
): string {
  return lines
    .map((line) => {
      const items = line.symbols
        ? line.symbols.map((slot) => {
            const name = nameOf(slot);
            const size = embedWidths?.[name] ?? embedSize;
            return `![[${name}.ink.png${size == null ? "" : `|${String(size)}`}]]`;
          })
        : Array.from(line.characters ?? "");
      const pattern =
        line.type === "run"
          ? (line.template ?? defaultRun)
          : (template ??
            "{label}. Code {code} reads " +
              items.map((_, i) => `{${String(i + 1)}}`).join(" ") +
              " here.");
      let out = pattern
        .replace("{label}", line.label)
        .replace("{code}", String(line.code));
      if (line.type === "run")
        return out.replace("{run}", items.join(line.separator ?? ""));
      for (const [at, item] of items.entries()) {
        const marker = `{${String(at + 1)}}`;
        if (!out.includes(marker))
          throw new Error(`Line ${line.label} has no ${marker} placeholder`);
        out = out.replace(marker, item);
      }
      if (/\{\d+\}/.test(out))
        throw new Error(`Line ${line.label} has unused slot placeholders`);
      return out;
    })
    .join("\n\n");
}

/** The names of the saved symbols a layout shows, each once. */
export function layoutNames(lines: readonly LayoutLine[]): string[] {
  return [
    ...new Set(lines.flatMap((line) => (line.symbols ?? []).map(nameOf))),
  ];
}

/** Each saved symbol's embed width for an embed `height` CSS px tall. */
export function embedWidths(
  sources: Record<string, { width: number }>,
  height: number,
): Record<string, number> {
  return Object.fromEntries(
    Object.entries(sources).map(([name, { width }]) => [
      name,
      Math.max(1, Math.round((width * height) / 192)),
    ]),
  );
}

/** What `layout` reads of a key: each set's line, and the control's. */
export interface LayoutKey {
  seed?: number;
  sets: Record<string, { line: string[] }>;
  control?: { line: string[] };
}

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(isString);

export function parseLayoutKey(value: unknown, source: string): LayoutKey {
  if (
    !isRecord(value) ||
    (value.seed !== undefined && typeof value.seed !== "number") ||
    !isRecord(value.sets) ||
    !Object.values(value.sets).every(
      (set) => isRecord(set) && isStrings(set.line),
    ) ||
    (value.control !== undefined &&
      !(isRecord(value.control) && isStrings(value.control.line)))
  )
    throw new Error(`${source} must hold a key with each set's line`);
  const sets: Record<string, { line: string[] }> = {};
  for (const [name, set] of Object.entries(value.sets))
    if (isRecord(set) && isStrings(set.line)) sets[name] = { line: set.line };
  const control =
    isRecord(value.control) && isStrings(value.control.line)
      ? { line: value.control.line }
      : undefined;
  return {
    ...(typeof value.seed === "number" ? { seed: value.seed } : {}),
    sets,
    ...(control === undefined ? {} : { control }),
  };
}

/**
 * The label of the font control's line beside the lines of `sets`: the first
 * letter that no set has.
 */
export function controlLabel(sets: readonly string[]): string {
  const label = Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ").find(
    (letter) => !sets.includes(letter),
  );
  if (!label) throw new Error("No line label left for the font control");
  return label;
}

/**
 * The layout of the test note for a key: a line for each set, its slots
 * the saved copies of its IDs in the key's order, then the font control,
 * each with a code drawn from the key's seed.
 */
export function layoutFromKey(key: LayoutKey, copies: unknown): Layout {
  const random = mulberry32(key.seed ?? 1);
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const code = () =>
    Array.from(
      { length: 4 },
      () => alphabet[Math.floor(random() * alphabet.length)] ?? "",
    ).join("");
  const lines: LayoutLine[] = Object.entries(key.sets).map(([label, set]) => ({
    label,
    set: label,
    code: code(),
    symbols: set.line.map((id) => {
      const copy =
        isRecord(copies) && Object.hasOwn(copies, id) ? copies[id] : undefined;
      if (!isRecord(copy) || typeof copy.name !== "string" || !copy.name)
        throw new Error(`Missing saved copy for ${id}`);
      return { ...copy, name: copy.name, id };
    }),
  }));
  if (key.control) {
    const label = controlLabel(Object.keys(key.sets));
    lines.push({ label, code: code(), characters: key.control.line.join("") });
  }
  return { path: "Reading test.md", lines };
}

/** The conditions `condition` sets; any other field is passed over. */
export interface Condition {
  fontSize?: number;
  theme?: "light" | "dark";
  symbolScale?: number;
  textColor?: boolean;
  embedSize?: string | number | null;
  embedHeight?: number | null;
}

/** The conditions as they are in Obsidian. */
export interface AppCondition {
  fontSize: number;
  theme: "light" | "dark";
  symbolScale: number;
  textColor: boolean;
}

export interface EmbedCondition {
  embedSize: string | number | null;
  embedHeight: number | null;
}

/** Reads a condition from its JSON, explaining how to quote it if invalid. */
export function parseCondition(json: string): Condition {
  try {
    const condition: unknown = JSON.parse(json);
    if (!isRecord(condition)) throw new Error("expected a JSON object");
    const { fontSize, theme, symbolScale, textColor, embedSize, embedHeight } =
      condition;
    if (
      (fontSize !== undefined && typeof fontSize !== "number") ||
      (theme !== undefined && theme !== "light" && theme !== "dark") ||
      (symbolScale !== undefined && typeof symbolScale !== "number") ||
      (textColor !== undefined && typeof textColor !== "boolean") ||
      (embedSize != null &&
        typeof embedSize !== "string" &&
        typeof embedSize !== "number") ||
      (embedHeight != null && typeof embedHeight !== "number")
    )
      throw new Error(
        "expected a number fontSize and symbolScale, a light or dark theme, a true or false textColor, and embed sizes",
      );
    return {
      ...condition,
      ...(fontSize === undefined ? {} : { fontSize }),
      ...(theme === undefined ? {} : { theme }),
      ...(symbolScale === undefined ? {} : { symbolScale }),
      ...(textColor === undefined ? {} : { textColor }),
      ...(embedSize === undefined ? {} : { embedSize }),
      ...(embedHeight === undefined ? {} : { embedHeight }),
    };
  } catch (error) {
    throw new Error(
      `Invalid condition JSON: ${error instanceof Error ? error.message : String(error)}. In PowerShell, quote the object with single quotes (e.g. '{"embedHeight":96}') or use condition '@/out/condition.json'.`,
    );
  }
}

/** Reads the conditions a session started with, as `condition` kept them. */
export function parseStart(value: unknown): AppCondition {
  if (
    !isRecord(value) ||
    typeof value.fontSize !== "number" ||
    (value.theme !== "light" && value.theme !== "dark") ||
    typeof value.symbolScale !== "number" ||
    typeof value.textColor !== "boolean"
  )
    throw new Error("The conditions kept from the start are invalid");
  return {
    fontSize: value.fontSize,
    theme: value.theme,
    symbolScale: value.symbolScale,
    textColor: value.textColor,
  };
}

/**
 * The embed sizes a condition asks for, given those before it, or null if
 * it asks for none. Setting one size unsets the other; null unsets it.
 */
export function embedRequest(
  { embedSize: size, embedHeight: height }: Condition,
  before: EmbedCondition,
): EmbedCondition | null {
  if (size === undefined && height === undefined) return null;
  if (size != null && !/^[1-9]\d*(x[1-9]\d*)?$/.test(String(size)))
    throw new Error(
      "embedSize must be a positive width, a widthxheight string, or null",
    );
  if (height != null && (!Number.isSafeInteger(height) || height < 1))
    throw new Error("embedHeight must be a positive integer or null");
  if (size != null && height != null)
    throw new Error("Use either embedSize or embedHeight");
  return {
    embedSize:
      size ?? (size === null || height != null ? null : before.embedSize),
    embedHeight:
      height ?? (height === null || size != null ? null : before.embedHeight),
  };
}

export interface ShootOptions {
  dpr: number;
  enlarge: number;
  pad: number;
}

/** Checks `shoot`'s pixel ratio, enlargement, and padding. */
export function shootOptions(values: {
  dpr: string;
  enlarge: string;
  pad: string;
}): ShootOptions {
  const dpr = Number(values.dpr);
  const enlarge = Number(values.enlarge);
  const pad = Number(values.pad);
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
  return { dpr, enlarge, pad };
}

/** A rectangle in CSS pixels, or in a screenshot's pixels. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LocatedSymbol {
  name: string;
  box: Rect;
  id?: string | undefined;
  method?: string | undefined;
  size?: string | undefined;
}

/** A paragraph of the note as the page lays it out. */
export interface LocatedLine {
  box: Rect;
  label: string;
  set: string | undefined;
  type: string | undefined;
  fontSize: number;
  lineHeight: number;
  color: string;
  xHeight: number;
  capHeight: number;
  ascent: number;
  descent: number;
  code: { text: string; box: Rect } | undefined;
  textWrap: boolean;
  characters: { character: string; box: Rect }[];
  symbols: LocatedSymbol[];
}

export interface Located {
  lines: LocatedLine[];
  viewport: Rect;
  dpr: number;
}

/** The boxes a shot must hold: each line's, and each symbol's. */
export function shotBoxes(where: Located): Rect[] {
  return where.lines.flatMap((line) => [
    line.box,
    ...line.symbols.map(({ box }) => box),
  ]);
}

/** How much taller than the window the capture must be, in CSS px. */
export function extraHeight(
  where: Located,
  pad: number,
  windowHeight: number,
): number {
  const bottom = Math.max(...shotBoxes(where).map((b) => b.y + b.h)) + pad;
  return Math.ceil(
    bottom - Math.min(windowHeight, where.viewport.y + where.viewport.h),
  );
}

export interface Clip {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The part of the window to capture, in CSS px: every box with `pad`
 * around it. Refuses one that falls outside the note's view.
 */
export function shotClip(
  where: Located,
  pad: number,
  windowWidth: number,
  captureHeight: number,
): Clip {
  const boxes = shotBoxes(where);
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
      Math.min(windowWidth, Math.ceil(where.viewport.x + where.viewport.w)) ||
    clip.y + clip.height >
      Math.min(captureHeight, Math.ceil(where.viewport.y + where.viewport.h))
  ) {
    throw new Error(
      "The padded page still does not fit the capture viewport; check the note width or reduce --pad",
    );
  }
  return clip;
}

/** An RGB colour from a CSS colour such as rgb(34, 34, 34). */
export function parseColor(text: string): number[] {
  return (text.match(/[\d.]+/gu) ?? ["0", "0", "0"]).slice(0, 3).map(Number);
}

/** A region of the screenshot to measure, and the colour of its ink. */
export interface Region extends Rect {
  ink: number[];
}

/** A box in CSS px as the screenshot's pixels. */
export function toImage(box: Rect, clip: Clip, dpr: number): Rect {
  return {
    x: (box.x - clip.x) * dpr,
    y: (box.y - clip.y) * dpr,
    w: box.w * dpr,
    h: box.h * dpr,
  };
}

/**
 * The regions to measure, in order: of each line, its code, its
 * characters, and its symbols, in the text's colour or their own.
 */
export function shotRegions(
  where: Located,
  clip: Clip,
  textColor: boolean,
  sources: Record<string, Pick<SavedSymbol, "color">>,
): Region[] {
  const regions: Region[] = [];
  for (const line of where.lines) {
    const textInk = parseColor(line.color);
    if (line.code !== undefined) {
      regions.push({
        ...toImage(line.code.box, clip, where.dpr),
        ink: textInk,
      });
    }
    for (const character of line.characters) {
      regions.push({
        ...toImage(character.box, clip, where.dpr),
        ink: textInk,
      });
    }
    for (const symbol of line.symbols) {
      const stored = sources[symbol.name]?.color ?? [0, 0, 0];
      regions.push({
        ...toImage(symbol.box, clip, where.dpr),
        ink: textColor ? textInk : stored,
      });
    }
  }
  return regions;
}

/** A region's measurements. */
export type RegionMeasurement = MaskMeasurement & { contrast: number };

/** What a saved symbol's file gives a shot's record. */
export type SourceMeasurement = Pick<
  SavedSymbol,
  "height" | "holes" | "thinnest" | "median"
>;

/** Where a paragraph wraps: between two items, or within its text. */
export interface Wrap {
  line: string;
  from: number | null;
  to: number | null;
}

interface Guided {
  guides: { baseline: number };
  inkBox: InkBox | null;
}

/** Two neighbouring items of a line, and whether the line wraps there. */
interface Pair {
  from: number;
  to: number;
  wraps: boolean;
  gap: number | null;
}

/**
 * The record of each line of a shot, from where its items are and their
 * measurements, taken in the order of {@link shotRegions}; and where the
 * lines wrap.
 */
export function shotLines(
  where: Located,
  clip: Clip,
  results: readonly RegionMeasurement[],
  sources: Record<string, SourceMeasurement>,
) {
  const { dpr } = where;
  let next = 0;
  const take = () => {
    const result = results[next++];
    if (result === undefined) throw new Error("A measurement is missing");
    return result;
  };
  const wraps: Wrap[] = [];
  const lines = where.lines.map((line) => {
    const lineHeight = line.lineHeight * dpr;
    const metrics = (
      result: RegionMeasurement,
      baseline: number,
      boxHeight = lineHeight,
    ) =>
      position(result.inkBox, boxHeight, {
        ascender: baseline - line.ascent * dpr,
        cap: baseline - line.capHeight * dpr,
        xheight: baseline - line.xHeight * dpr,
        baseline,
        descender: baseline + line.descent * dpr,
      });
    const code =
      line.code === undefined ? undefined : { text: line.code.text, ...take() };
    const characters = line.characters.map((character) => {
      const result = take();
      const box = toImage(character.box, clip, dpr);
      const baseline = box.y + (box.h + (line.ascent - line.descent) * dpr) / 2;
      return {
        character: character.character,
        box,
        boxHeight: box.h,
        ...result,
        ...metrics(result, baseline),
      };
    });
    const symbols = line.symbols.map((symbol, slot) => {
      const result = take();
      const file = sources[symbol.name];
      if (file === undefined)
        throw new Error(`No measurements of the saved ${symbol.name}`);
      const sourceHoles = file.holes.filter((area) => area >= 4);
      const scale = (symbol.box.h * dpr) / file.height;
      const box = toImage(symbol.box, clip, dpr);
      const baseline = box.y + box.h * 0.75;
      const smallest = sourceHoles[0];
      return {
        slot: slot + 1,
        name: symbol.name,
        id: symbol.id,
        method: symbol.method,
        size: symbol.size,
        boxWidth: symbol.box.w * dpr,
        boxHeight: symbol.box.h * dpr,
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
          smallestHole: smallest ?? null,
        },
        expected: {
          thinnest: file.thinnest * scale,
          median: file.median * scale,
          smallestHole:
            smallest === undefined ? null : smallest * scale * scale,
        },
      };
    });
    const items: Guided[] = symbols.length ? symbols : characters;
    const pairs: Pair[] = items.slice(1).map((after, i) => {
      const before = items[i];
      if (before === undefined) throw new Error("An item is missing");
      return {
        from: i + 1,
        to: i + 2,
        wraps:
          Math.abs(before.guides.baseline - after.guides.baseline) > 2 * dpr,
        gap:
          !before.inkBox || !after.inkBox
            ? null
            : after.inkBox.left - before.inkBox.right,
      };
    });
    const wrappedPairs = pairs.filter((pair) => pair.wraps);
    for (const { from, to } of wrappedPairs)
      wraps.push({ line: line.label, from, to });
    if (line.textWrap && !wrappedPairs.length)
      wraps.push({ line: line.label, from: null, to: null });
    return {
      label: line.label,
      set: line.set,
      type: line.type,
      fontSize: line.fontSize,
      lineHeight: line.lineHeight,
      xHeight: line.xHeight * dpr,
      capHeight: line.capHeight * dpr,
      ...(code === undefined ? {} : { code }),
      characters,
      symbols,
      wrapped: line.textWrap || wrappedPairs.length > 0,
      ...(symbols.length
        ? {
            neighbours: pairs.map((pair) => ({
              ...pair,
              gap: pair.wraps ? null : pair.gap,
            })),
          }
        : {}),
    };
  });
  return { lines, wraps };
}

/**
 * What `shoot` prints for a line in which a symbol's parts stand at least as
 * far apart as the nearest two symbols do, or null for any other line: such a
 * line reads as other groups than its symbols.
 */
export function partsMessage(line: {
  label: string;
  symbols: readonly { partGap: number }[];
  neighbours?: readonly { gap: number | null }[];
}): string | null {
  const gaps = (line.neighbours ?? []).flatMap(({ gap }) =>
    gap === null ? [] : [gap],
  );
  const widest = Math.max(0, ...line.symbols.map((symbol) => symbol.partGap));
  if (!gaps.length || widest === 0) return null;
  const nearest = Math.min(...gaps);
  return widest < nearest
    ? null
    : `Line ${line.label}: a symbol's parts stand ${String(widest)} px apart, and two symbols ${String(nearest)} px.`;
}

/** What `shoot` prints for a wrap. */
export function wrapMessage(wrap: Wrap): string {
  return wrap.to === null || wrap.from === null
    ? `Line ${wrap.line} wraps within its text; no break falls between its items.`
    : `Line ${wrap.line} wrapped between items ${String(wrap.from)} and ${String(wrap.to)} (new row at item ${String(wrap.to)}).`;
}

/** Runs in the page: waits for the note's images and two frames. */
export async function imagesDrawn(): Promise<void> {
  const images = Array.from(
    document.querySelectorAll<HTMLImageElement>(
      ".workspace-leaf.mod-active .markdown-reading-view img",
    ),
  );
  await Promise.all(
    images.map((image) => image.decode().catch(() => undefined)),
  );
  await new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve)),
  );
}

/** Runs in the page: the names of the vault's files. */
export function vaultFileNames(): string[] {
  return window.app.vault.getFiles().map((file) => file.name);
}

/** Runs in the page: writes the note and opens it in Reading view. */
export async function writeNote({
  path,
  text,
}: {
  path: string;
  text: string;
}): Promise<void> {
  let file = window.app.vault.getFileByPath(path);
  const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  if (folder !== "" && window.app.vault.getFolderByPath(folder) === null) {
    await window.app.vault.createFolder(folder);
  }
  if (file === null) file = await window.app.vault.create(path, `${text}\n`);
  else await window.app.vault.modify(file, `${text}\n`);
  const leaf = window.app.workspace.getLeaf(false);
  await leaf.openFile(file, { state: { mode: "preview" } });
}

/** Runs in the page: sets the conditions given, and gives them all. */
export async function setCondition(
  condition: Condition,
): Promise<AppCondition> {
  if (condition.fontSize !== undefined) {
    // Obsidian keeps the text size per device, as Appearance sets it.
    window.app.setBaseFontSize(condition.fontSize);
  }
  if (condition.theme !== undefined) {
    window.app.changeTheme(
      condition.theme === "dark" ? "obsidian" : "moonstone",
    );
  }
  const tab = window.app.plugins.plugins.inkline?.settingTab;
  if (!tab) throw new Error("Inkline is not loaded");
  if (condition.symbolScale !== undefined) {
    await tab.setControlValue("symbolScale", condition.symbolScale);
  }
  if (condition.textColor !== undefined) {
    await tab.setControlValue("textColor", condition.textColor);
  }
  const symbolScale = tab.getControlValue("symbolScale");
  const textColor = tab.getControlValue("textColor");
  if (typeof symbolScale !== "number" || typeof textColor !== "boolean")
    throw new Error("Inkline's Symbol size or Text colour has no value");
  return {
    fontSize: window.app.getBaseFontSize(),
    theme: document.body.classList.contains("theme-dark") ? "dark" : "light",
    symbolScale,
    textColor,
  };
}

/**
 * Runs in the page: opens a note in Live Preview with the cursor at its
 * end, and says whether its last line has text.
 */
export async function openForEdit(path: string): Promise<boolean> {
  const file = window.app.vault.getFileByPath(path);
  if (file?.extension !== "md") throw new Error(`No note named ${path}`);
  const leaf = window.app.workspace.getLeaf(false);
  await leaf.openFile(file, {
    active: true,
    state: { mode: "source", source: false },
  });
  const editor = leaf.view.editor;
  if (!editor || leaf.view.getMode?.() !== "source")
    throw new Error(`Could not open ${path} for editing`);
  editor.setCursor(editor.offsetToPos(editor.getValue().length));
  editor.focus();
  return editor.getLine(editor.lastLine()) !== "";
}

/** Runs in the page: where to click to put the cursor on its line. */
export function caretInNote(path: string): {
  path: string;
  at: [number, number];
} {
  const leaf = window.app.workspace.activeLeaf;
  const root = leaf?.view.containerEl;
  if (
    leaf?.view.file?.path !== path ||
    !root?.querySelector(".is-live-preview")
  )
    throw new Error(`Could not open ${path} in Live Preview`);
  const line = root.querySelector(".cm-active.cm-line");
  if (!line) throw new Error(`Could not locate the cursor in ${path}`);
  const r = line.getBoundingClientRect();
  return { path, at: [r.left + 5, r.top + r.height / 2] };
}

/** Runs in the page: a point of the reading view with nothing to hover. */
export function restingPoint(): [number, number] {
  const reading = document.querySelector(
    ".workspace-leaf.mod-active .markdown-reading-view",
  );
  if (!reading) throw new Error("Open a test note in Reading view");
  const { left, right, top, bottom } = reading.getBoundingClientRect();
  for (const x of [left + 6, right - 18, (left + right) / 2]) {
    for (const y of [bottom - 14, top + 8, (top + bottom) / 2]) {
      const element = document.elementFromPoint(x, y);
      if (
        element &&
        reading.contains(element) &&
        !element.closest("p, a, button, img, [title], [aria-label]")
      )
        return [x, y];
    }
  }
  // A tall page can fill the reading view. Move to the window frame.
  return [1, 1];
}

/** Runs in the page: whether a hover label shows. */
export function tooltipShown(): boolean {
  return Array.from(document.querySelectorAll(".tooltip")).some(
    (tip) =>
      tip.getBoundingClientRect().width > 0 &&
      getComputedStyle(tip).opacity !== "0",
  );
}

/** Runs in the page: where the lines, symbols, and codes are, in CSS px. */
export function locate(layout: Layout): Located {
  const view = document.querySelector(
    ".workspace-leaf.mod-active .markdown-reading-view",
  );
  if (!view) throw new Error("Open a test note in Reading view");
  if (layout.path !== window.app.workspace.getActiveFile()?.path)
    throw new Error(`Open ${layout.path} in Reading view`);
  const paragraphs = Array.from(
    view.querySelectorAll<HTMLElement>(".markdown-preview-sizer p"),
  );
  const rect = (r: DOMRect) => ({ x: r.x, y: r.y, w: r.width, h: r.height });
  const lines = paragraphs.map((p) => {
    const style = getComputedStyle(p);
    const canvas = new OffscreenCanvas(10, 10);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No 2D context to measure the font");
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const x = context.measureText("x").actualBoundingBoxAscent;
    const capital = context.measureText("H");
    // The code: the run of text after "Code ".
    let code: { text: string; box: Rect } | undefined;
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!(node instanceof Text)) continue;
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
    const characters: { character: string; box: Rect }[] = [];
    const textRows: number[] = [];
    const all = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let node = all.nextNode(); node; node = all.nextNode()) {
      if (!(node instanceof Text)) continue;
      const row = document.createRange();
      row.selectNodeContents(node);
      for (const box of Array.from(row.getClientRects())) {
        if (box.width > 0) textRows.push(box.bottom);
      }
      for (let at = 0; at < node.data.length; at++) {
        const character = node.data[at] ?? "";
        if (/[᐀-ᙿ]/u.test(character)) {
          const range = document.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + 1);
          characters.push({
            character,
            box: rect(range.getBoundingClientRect()),
          });
        }
      }
    }
    const symbols: LocatedSymbol[] = Array.from(p.querySelectorAll("img")).map(
      (image) => ({
        name: decodeURIComponent(
          ((image.getAttribute("src") ?? "").split("/").pop() ?? "").split(
            "?",
          )[0] ?? "",
        ).replace(/\.ink\.png$/u, ""),
        box: rect(image.getBoundingClientRect()),
      }),
    );
    const label = p.textContent.trim().slice(0, 1);
    const copy = layout.lines.find((line) => line.label === label);
    if (!copy) throw new Error(`Unexpected paragraph label ${label}`);
    const slots = copy.symbols;
    if (slots) {
      if (symbols.length !== slots.length)
        throw new Error(
          `Expected ${String(slots.length)} images on line ${label}, found ${String(symbols.length)}`,
        );
      for (const [i, slot] of slots.entries()) {
        const name = typeof slot === "string" ? slot : slot.name;
        const symbol = symbols[i];
        if (symbol?.name !== name)
          throw new Error(
            `Unexpected image on line ${label}, slot ${String(i + 1)}`,
          );
        if (typeof slot !== "string") {
          const { id, method, size } = slot;
          Object.assign(symbol, { id, method, size });
        }
      }
    }
    return {
      box: rect(p.getBoundingClientRect()),
      label,
      set: copy.set,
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
  const viewport = view.querySelector(".markdown-preview-view");
  if (!viewport) throw new Error("The reading view has no preview");
  return {
    lines,
    viewport: rect(viewport.getBoundingClientRect()),
    dpr: devicePixelRatio,
  };
}

/** What {@link measureShot} gives. */
export interface ShotMeasurement {
  width: number;
  height: number;
  ground: number[];
  results: RegionMeasurement[];
  enlarged: string | undefined;
}

/**
 * Runs in the page: measures the screenshot's pixels. For each region, the
 * share of full ink in each pixel, along the line from the ground's colour
 * to the ink's; then, on the pixels at least half ink, the ink's box, how
 * much of it is ink, the stroke widths, and the enclosed spaces.
 */
export async function measureShot(
  {
    base64,
    regions,
    ground: given,
    enlarge,
  }: {
    base64: string;
    regions: readonly Region[];
    ground?: number[];
    enlarge: number;
  },
  measure: typeof measureMask,
): Promise<ShotMeasurement> {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("No 2D context to read the screenshot");
  context.drawImage(bitmap, 0, 0);
  const all = context.getImageData(0, 0, bitmap.width, bitmap.height);
  const pixel = (i: number) => all.data[i] ?? 0;
  // The ground, unless given: the commonest colour of the top row, which
  // the padding keeps clear of the text.
  let ground = given;
  if (ground === undefined) {
    const counts = new Map<string, number>();
    for (let x = 0; x < bitmap.width; x++) {
      const key = [0, 1, 2].map((c) => pixel(x * 4 + c)).join(",");
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    ground = (
      [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "0,0,0"
    )
      .split(",")
      .map(Number);
  }
  const groundColor = ground;

  const luminance = ([r = 0, g = 0, b = 0]: readonly number[]) => {
    const linear = (c: number) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  };
  const contrast = (a: readonly number[], b: readonly number[]) => {
    const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  const results = regions.map((region) => {
    // At a fractional edge, the pixel centre assigns a shared column to
    // one neighbour. Taking both floor and ceil would count it twice.
    const edge = (value: number) => Math.ceil(value - 0.5);
    const x0 = Math.max(0, edge(region.x));
    const y0 = Math.max(0, edge(region.y));
    const x1 = Math.min(bitmap.width, edge(region.x + region.w));
    const y1 = Math.min(bitmap.height, edge(region.y + region.h));
    // One pixel of ground around the box, so that holes are told apart from
    // the outside.
    const w = x1 - x0 + 2;
    const h = y1 - y0 + 2;
    const ink = region.ink;
    const span = [0, 1, 2].map((c) => (ink[c] ?? 0) - (groundColor[c] ?? 0));
    const length = span.reduce((sum, v) => sum + v * v, 0);
    const share = new Float32Array(w * h);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * bitmap.width + x) * 4;
        let dot = 0;
        for (let c = 0; c < 3; c++) {
          dot += (pixel(i + c) - (groundColor[c] ?? 0)) * (span[c] ?? 0);
        }
        share[(y - y0 + 1) * w + (x - x0 + 1)] = Math.max(
          0,
          Math.min(1, length === 0 ? 0 : dot / length),
        );
      }
    }
    return {
      ...measure(share, w, h, x0 - 1, y0 - 1),
      contrast: contrast(ink, groundColor),
    };
  });

  let enlarged: string | undefined;
  if (enlarge > 1) {
    const big = new OffscreenCanvas(
      bitmap.width * enlarge,
      bitmap.height * enlarge,
    );
    const bigContext = big.getContext("2d");
    if (!bigContext) throw new Error("No 2D context to enlarge the screenshot");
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
    ground: groundColor,
    results,
    enlarged,
  };
}
