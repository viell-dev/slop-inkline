// What reading/prepare.ts works out without Obsidian: the plan and its
// checks, the sources of each set, the slots of each line, the shuffled
// sheets, the size and place of each prepared picture, the key, and the
// look-alike table; and the functions it runs in Obsidian's window, whose
// canvas reads and draws the pictures.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { isRecord } from "./cdp.ts";
import type { InkPolarity, pictureMask } from "./pixels.ts";
import { sampleSlots } from "./random.ts";
import type { ScoreKey } from "./score-input.ts";

declare global {
  interface Window {
    /** The ink that prepare.ts keeps, cropped, by the name it gave it. */
    prepInk?: Map<string, OffscreenCanvas>;
  }
}

/** The two sizes a symbol is drawn at: a capital letter's, or a line's. */
export type Size = "letter" | "line";

/** Where ink lies in a picture: its top and bottom as shares of its height. */
export interface Box {
  top: number;
  bottom: number;
}

/**
 * A picture of the examples: a filename in the set's folder, or a number on
 * the example contact sheets.
 */
export type Reference = string | { sheet: number };

export interface PlanSymbol {
  reference: Reference;
  kind?: string;
  absent?: boolean;
}

/** How a line's slots are drawn: a sample of the symbols, or listed. */
export interface LineSample {
  count: number;
  seed?: number;
  include?: readonly number[];
}

export interface PlanSet {
  name: string;
  folder: string;
  kind?: string;
  symbols: PlanSymbol[];
  distractors: Reference[];
  ink?: InkPolarity;
  pixelated?: boolean;
  sheets?: string;
  names?: string;
  /** One-based indices into the symbols, unchecked, or a sample. */
  line: readonly unknown[] | LineSample;
  clearControl?: number;
}

export interface PlanControl {
  characters: string[];
  line: string[];
  font?: string;
}

export interface Plan {
  examples: string;
  seed?: number;
  ink?: InkPolarity;
  pixelated?: boolean;
  /** The sizes asked for, as a list to measure or as boxes, unchecked. */
  sizes?: unknown;
  /** The single box of a plan without sizes, unchecked. */
  line?: unknown;
  suffix?: string;
  pictureHeight?: number;
  sheets?: string;
  names?: string;
  sets: PlanSet[];
  control?: PlanControl;
}

const isString = (value: unknown): value is string => typeof value === "string";

function isOptional<T>(
  value: unknown,
  is: (item: unknown) => item is T,
): value is T | undefined {
  return value === undefined || is(value);
}

const isBoolean = (value: unknown): value is boolean =>
  typeof value === "boolean";

const isInk = (value: unknown): value is InkPolarity =>
  value === "light" || value === "dark";

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** A sample as a plan or a layout gives it, its items checked by `isItem`. */
export function parseSample<T>(
  value: unknown,
  isItem: (item: unknown) => item is T,
): { count: number; seed?: number; include?: T[] } {
  const include: unknown = isRecord(value) ? value.include : undefined;
  if (
    !isRecord(value) ||
    !isNumber(value.count) ||
    !isOptional(value.seed, isNumber) ||
    (include !== undefined &&
      !(Array.isArray(include) && include.every(isItem)))
  )
    throw new Error("Invalid sample count, seed, or required slots");
  return {
    count: value.count,
    ...(value.seed === undefined ? {} : { seed: value.seed }),
    ...(Array.isArray(include) ? { include: include.filter(isItem) } : {}),
  };
}

function parseReference(value: unknown, set: string): Reference {
  if (typeof value === "string") return value;
  const sheet = isRecord(value) ? value.sheet : undefined;
  if (!isNumber(sheet) || !Number.isSafeInteger(sheet) || sheet < 1)
    throw new Error(`Set ${set} needs a filename or a positive sheet number`);
  return { sheet };
}

function parseSymbol(value: unknown, set: string): PlanSymbol {
  if (!isRecord(value)) return { reference: parseReference(value, set) };
  if (!isOptional(value.kind, isString) || !isOptional(value.absent, isBoolean))
    throw new Error(`Set ${set} has a symbol with an invalid kind or absent`);
  return {
    reference: parseReference(value.file ?? value, set),
    ...(value.kind === undefined ? {} : { kind: value.kind }),
    ...(value.absent === undefined ? {} : { absent: value.absent }),
  };
}

function parseSet(value: unknown): PlanSet {
  if (!isRecord(value) || !isString(value.name))
    throw new Error(
      `Invalid or repeated set name ${String(isRecord(value) ? value.name : value)}`,
    );
  const { name } = value;
  if (
    !isString(value.folder) ||
    !isOptional(value.kind, isString) ||
    !Array.isArray(value.symbols) ||
    !Array.isArray(value.distractors) ||
    !isOptional(value.ink, isInk) ||
    !isOptional(value.pixelated, isBoolean) ||
    !isOptional(value.sheets, isString) ||
    !isOptional(value.names, isString)
  )
    throw new Error(
      `Set ${name} needs a folder, symbols, and distractors, and any kind, ink, pixelated, sheets, and names of their types`,
    );
  if (!isOptional(value.clearControl, isNumber))
    throw new Error(`Set ${name}'s clearControl must name an on-sheet symbol`);
  const symbols: unknown[] = value.symbols;
  const distractors: unknown[] = value.distractors;
  const line: unknown = value.line;
  return {
    name,
    folder: value.folder,
    ...(value.kind === undefined ? {} : { kind: value.kind }),
    symbols: symbols.map((symbol) => parseSymbol(symbol, name)),
    distractors: distractors.map((entry) => parseReference(entry, name)),
    ...(value.ink === undefined ? {} : { ink: value.ink }),
    ...(value.pixelated === undefined ? {} : { pixelated: value.pixelated }),
    ...(value.sheets === undefined ? {} : { sheets: value.sheets }),
    ...(value.names === undefined ? {} : { names: value.names }),
    line: Array.isArray(line) ? line : parseSample(line, isNumber),
    ...(value.clearControl === undefined
      ? {}
      : { clearControl: value.clearControl }),
  };
}

/** A string, or a list of strings, as its characters. */
function characters(value: unknown): string[] | undefined {
  if (isString(value)) return Array.from(value);
  if (Array.isArray(value) && value.every(isString))
    return value.flatMap((item) => Array.from(item));
  return undefined;
}

function parseControl(value: unknown): PlanControl {
  const candidates = isRecord(value) ? characters(value.characters) : undefined;
  const line = isRecord(value) ? characters(value.line) : undefined;
  if (
    !isRecord(value) ||
    candidates === undefined ||
    line === undefined ||
    !isOptional(value.font, isString)
  )
    throw new Error(
      "The plan's control needs characters and a line, as strings, and any font",
    );
  // A repeated candidate is two numbers of one picture, of which only one
  // could be keyed right; a character the sheet lacks has no right number.
  const repeated = new Set(
    candidates.filter((character, at) => candidates.indexOf(character) !== at),
  );
  if (repeated.size)
    throw new Error(
      `The control's characters repeat ${[...repeated].join(", ")}`,
    );
  const missing = new Set(
    line.filter((character) => !candidates.includes(character)),
  );
  if (missing.size)
    throw new Error(
      `The control line holds ${[...missing].join(", ")}, which its characters do not`,
    );
  return {
    characters: candidates,
    line,
    ...(value.font === undefined ? {} : { font: value.font }),
  };
}

/** Reads a plan, checking the type of each field it uses. */
export function parsePlan(value: unknown, source: string): Plan {
  if (!isRecord(value) || !isString(value.examples))
    throw new Error(
      `${source} must hold a plan with examples, the folder its sets' folders are in`,
    );
  if (
    value.seed !== undefined &&
    !(isNumber(value.seed) && Number.isSafeInteger(value.seed))
  )
    throw new Error("The plan's seed must be a whole number");
  if (!isOptional(value.ink, isInk))
    throw new Error("The plan's ink must be light or dark");
  if (
    value.pictureHeight !== undefined &&
    !(
      isNumber(value.pictureHeight) &&
      Number.isSafeInteger(value.pictureHeight) &&
      value.pictureHeight > 0
    )
  )
    throw new Error("The plan's pictureHeight must be a positive whole number");
  if (
    !isOptional(value.pixelated, isBoolean) ||
    !isOptional(value.suffix, isString) ||
    !isOptional(value.sheets, isString) ||
    !isOptional(value.names, isString)
  )
    throw new Error(
      "The plan's pixelated must be true or false, and its suffix, sheets, and names strings",
    );
  if (!Array.isArray(value.sets))
    throw new Error(`${source} must list its sets`);
  const sets: unknown[] = value.sets;
  return {
    examples: value.examples,
    ...(value.seed === undefined ? {} : { seed: value.seed }),
    ...(value.ink === undefined ? {} : { ink: value.ink }),
    ...(value.pixelated === undefined ? {} : { pixelated: value.pixelated }),
    ...(value.sizes === undefined ? {} : { sizes: value.sizes }),
    ...(value.line === undefined ? {} : { line: value.line }),
    ...(value.suffix === undefined ? {} : { suffix: value.suffix }),
    ...(value.pictureHeight === undefined
      ? {}
      : { pictureHeight: value.pictureHeight }),
    ...(value.sheets === undefined ? {} : { sheets: value.sheets }),
    ...(value.names === undefined ? {} : { names: value.names }),
    sets: sets.map(parseSet),
    ...(value.control === undefined
      ? {}
      : { control: parseControl(value.control) }),
  };
}

/** One row of a sheet index: a picture's number, and its file if shown. */
export interface IndexEntry {
  number: string;
  file: string | undefined;
}

export interface SheetIndex {
  /** Whether the index hides the filenames, which names.tsv then holds. */
  hidden: boolean;
  entries: IndexEntry[];
}

/** Reads the text of index.tsv or names.tsv, as examples.ts writes them. */
export function parseSheetIndex(text: string): SheetIndex {
  const [header = [], ...rows] = text
    .trimEnd()
    .split(/\r?\n/)
    .map((line) => line.split("\t"));
  const number = header.indexOf("number");
  const filename = header.indexOf("file");
  if (number < 0 || rows.some((row) => !/^\d+$/.test(row[number] ?? "")))
    throw new Error("Invalid sheet numbers in the index");
  return {
    hidden: filename < 0,
    entries: rows.map((row) => ({
      number: row[number] ?? "",
      file: filename < 0 ? undefined : row[filename],
    })),
  };
}

const isMissing = (error: unknown) =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

/**
 * Reads a sheet index; a missing file gives `missing` where it is given,
 * and fails otherwise.
 */
export async function readSheetIndex<M = never>(
  file: string,
  missing?: () => M,
): Promise<SheetIndex | M> {
  try {
    return parseSheetIndex(await readFile(file, "utf8"));
  } catch (error) {
    if (missing === undefined || !isMissing(error)) throw error;
    return missing();
  }
}

/** The filenames of a mapping by sheet number, from `fallback` if missing. */
export async function sheetNames(
  file: string,
  fallback?: string,
): Promise<Map<number, string | undefined>> {
  const { entries } = await readSheetIndex(
    file,
    fallback === undefined ? undefined : () => readSheetIndex(fallback),
  );
  return new Map(entries.map(({ number, file }) => [Number(number), file]));
}

/** A picture found: its path, and how the key names it. */
export interface Source {
  source: string;
  file?: string;
  sheet?: number;
}

export type ResolvedSymbol = Source & { kind?: string; absent?: boolean };

export interface ResolvedSet extends Omit<PlanSet, "symbols" | "distractors"> {
  symbols: ResolvedSymbol[];
  distractors: Source[];
}

/** Reads a mapping of sheet numbers to filenames, from a fallback if need be. */
export type NamesReader = (
  file: string,
  fallback?: string,
) => Promise<Map<number, string | undefined>>;

/** Finds each set's pictures: in its folder, or by sheet number. */
export async function resolveSets(
  plan: Plan,
  planFile: string,
  readNames: NamesReader = sheetNames,
): Promise<ResolvedSet[]> {
  const mappings = new Map<string, Promise<Map<number, string | undefined>>>();
  const planDir = path.dirname(planFile);
  const sets: ResolvedSet[] = [];
  for (const set of plan.sets) {
    const folder = path.resolve(plan.examples, set.folder);
    const sheets = path.resolve(planDir, set.sheets ?? plan.sheets ?? "sheets");
    const names = set.names ?? plan.names;
    const mapFile =
      names === undefined
        ? path.join(sheets, "names.tsv")
        : path.resolve(planDir, names);
    const index =
      names === undefined ? path.join(sheets, "index.tsv") : undefined;
    const resolve = async (reference: Reference): Promise<Source> => {
      if (typeof reference === "string")
        return { source: path.resolve(folder, reference), file: reference };
      const number = reference.sheet;
      let mapping = mappings.get(mapFile);
      if (mapping === undefined) {
        mapping = readNames(mapFile, index);
        mappings.set(mapFile, mapping);
      }
      const file = (await mapping).get(number);
      if (!file)
        throw new Error(
          `Set ${set.name} has no mapping for sheet number ${String(number)}`,
        );
      return { source: path.resolve(folder, file), sheet: number };
    };
    const symbols: ResolvedSymbol[] = [];
    for (const symbol of set.symbols) {
      symbols.push({
        ...(symbol.kind === undefined ? {} : { kind: symbol.kind }),
        ...(symbol.absent === undefined ? {} : { absent: symbol.absent }),
        ...(await resolve(symbol.reference)),
      });
    }
    const distractors: Source[] = [];
    for (const entry of set.distractors) distractors.push(await resolve(entry));
    sets.push({ ...set, symbols, distractors });
  }
  return sets;
}

/** How a problem names a source: by sheet number, or by its file. */
function sourceName({ file, sheet }: Source): string {
  return sheet === undefined ? JSON.stringify(file) : `sheet ${String(sheet)}`;
}

/**
 * The pictures a set's sheet would show more than once, each as the
 * candidates that show it: two candidates of one picture would be two
 * numbers for it, and only one of them keyed right.
 */
function repeatedCandidates(set: ResolvedSet): string[][] {
  const bySource = new Map<string, string[]>();
  const add = (source: Source, name: string) => {
    const names = bySource.get(source.source) ?? [];
    names.push(`${name} (${sourceName(source)})`);
    bySource.set(source.source, names);
  };
  for (const [at, symbol] of set.symbols.entries())
    if (!symbol.absent) add(symbol, `${set.name}${String(at + 1)}`);
  for (const [at, entry] of set.distractors.entries())
    add(entry, `distractor ${String(at + 1)}`);
  return [...bySource.values()].filter((names) => names.length > 1);
}

/**
 * Checks what the sets ask of one another: names, absent pictures that no
 * sheet shows, and sheets that show each picture once.
 */
export function checkSets(sets: readonly ResolvedSet[]): void {
  const listed = new Set(
    sets.flatMap(({ symbols, distractors }) =>
      [...symbols.filter(({ absent }) => !absent), ...distractors].map(
        ({ source }) => source,
      ),
    ),
  );
  const setNames = new Set<string>();
  for (const set of sets) {
    if (!/^[A-Z]$/.test(set.name) || setNames.has(set.name))
      throw new Error(`Invalid or repeated set name ${set.name}`);
    setNames.add(set.name);
    for (const [at, symbol] of set.symbols.entries()) {
      if (symbol.absent && listed.has(symbol.source))
        throw new Error(
          `${set.name}${String(at + 1)} is marked absent and must be on none of the sets' sheets`,
        );
    }
  }
  const repeated = sets.flatMap((set) =>
    repeatedCandidates(set).map(
      (names) =>
        `Set ${set.name} shows one picture as more than one candidate: ${names.join(", ")}`,
    ),
  );
  if (repeated.length) throw new Error(repeated.join("\n"));
}

const isSlot = (value: unknown): value is number => Number.isInteger(value);

const isListed = (line: PlanSet["line"]): line is readonly unknown[] =>
  Array.isArray(line);

/**
 * The order of a set's line, as one-based indices into its symbols: listed
 * in the plan, or sampled with `seed` unless the line gives its own.
 */
export function lineSlots(
  set: Pick<ResolvedSet, "name" | "symbols" | "line" | "clearControl">,
  seed: number,
): number[] {
  const { clearControl } = set;
  const clear =
    clearControl === undefined ? undefined : set.symbols[clearControl - 1];
  if (clearControl !== undefined && (!clear || clear.absent))
    throw new Error(
      `Set ${set.name}'s clearControl must name an on-sheet symbol`,
    );
  let line: readonly unknown[];
  if (isListed(set.line)) line = set.line;
  else {
    const sample = set.line;
    const pool = set.symbols.flatMap((symbol, i) =>
      symbol.absent || i + 1 === clearControl ? [] : [i + 1],
    );
    const include = new Set([...pool, ...(sample.include ?? [])]);
    if (clearControl !== undefined) include.add(clearControl);
    if (sample.count < include.size)
      throw new Error(
        `Set ${set.name} needs a count of at least ${String(include.size)} to show every required item`,
      );
    line = sampleSlots(pool, { seed, ...sample, include: [...include] });
  }
  const slots = line.filter(isSlot);
  if (
    slots.length !== line.length ||
    slots.some((index) => !set.symbols[index - 1]) ||
    (clearControl !== undefined && !slots.includes(clearControl))
  )
    throw new Error(
      `Invalid slot order or missing clear control in set ${set.name}`,
    );
  return slots;
}

/** A copy of `items` in a seeded order. */
export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let at = copy.length - 1; at > 0; at--) {
    const other = Math.floor(random() * (at + 1));
    const first = copy[at];
    const second = copy[other];
    if (first === undefined || second === undefined)
      throw new Error("An item to swap is outside the list");
    copy[at] = second;
    copy[other] = first;
  }
  return copy;
}

const isSize = (value: unknown): value is Size =>
  value === "letter" || value === "line";

/** The sizes a plan asks for: a list to measure, or boxes to check. */
export function plannedSizes(plan: Plan): Size[] | Record<string, unknown> {
  const sizes = plan.sizes ?? {
    [plan.suffix ? "line" : "letter"]: plan.line,
  };
  if (Array.isArray(sizes)) {
    const list: unknown[] = sizes;
    if (
      !list.length ||
      new Set(list).size !== list.length ||
      !list.every(isSize)
    )
      throw new Error("sizes must list letter, line, or both");
    return list.filter(isSize);
  }
  if (!isRecord(sizes))
    throw new Error("sizes must list letter, line, or both");
  return sizes;
}

/** A font's guides as rows of a picture of `height`. */
export interface GuideRows {
  ascender: number;
  cap: number;
  baseline: number;
  descender: number;
}

/** The boxes of the sizes listed, from the note font's guides. */
export function boxesFromGuides(
  sizes: readonly Size[],
  guides: GuideRows,
  height: number,
): Record<string, unknown> {
  const box: Record<Size, Box> = {
    letter: { top: guides.cap / height, bottom: guides.baseline / height },
    line: {
      top: guides.ascender / height,
      bottom: guides.descender / height,
    },
  };
  return Object.fromEntries(sizes.map((size) => [size, box[size]]));
}

/** Checks each size's box. */
export function checkBoxes(
  sizes: Record<string, unknown>,
): Partial<Record<Size, Box>> {
  const boxes: Partial<Record<Size, Box>> = {};
  for (const [size, box] of Object.entries(sizes)) {
    if (
      !isSize(size) ||
      !isRecord(box) ||
      !isNumber(box.top) ||
      !isNumber(box.bottom) ||
      !(0 <= box.top && box.top < box.bottom && box.bottom <= 1)
    ) {
      throw new Error(
        `Invalid ${size} box; expected letter or line with 0 <= top < bottom <= 1`,
      );
    }
    boxes[size] = { ...box, top: box.top, bottom: box.bottom };
  }
  return boxes;
}

/** Where a symbol's ink goes in the picture to paste into the editor. */
export interface PicturePlacement {
  width: number;
  height: number;
  x: number;
  y: number;
  inkWidth: number;
  inkHeight: number;
}

/**
 * How many times as wide as it is tall a pasted picture can be for the
 * editor to fit its height to the drawing's. A new symbol's surface shows
 * `visibleWidth`, 4.5 em, across a line box 1.5 em tall
 * (src/editor/view.ts), and `placePicture` in src/editor/reference.ts scales
 * a picture down until it fits both; a wider one would be scaled by its
 * width, and its ink would miss the guides.
 */
export const widestPicture = 3;

/**
 * The picture for ink of `ink` size: `height` pixels tall, with the ink
 * scaled to lie between the box's top and bottom, in the middle across, and
 * as wide as the ink needs. Refuses ink that is wider than the editor takes,
 * naming the picture `name`.
 */
export function placePicture(
  ink: { width: number; height: number },
  box: Box,
  height: number,
  name: string,
): PicturePlacement {
  const inkHeight = (box.bottom - box.top) * height;
  const scale = inkHeight / ink.height;
  const inkWidth = ink.width * scale;
  const widest = Math.floor(height * widestPicture);
  if (inkWidth > widest)
    throw new Error(
      `${name} is too wide for the editor: at the height asked its ink is ${String(Math.ceil(inkWidth))} px wide, and a picture ${String(height)} px tall can be at most ${String(widest)} px wide. The widest ink that fits is ${(widest / inkHeight).toFixed(2)} times as wide as it is tall.`,
    );
  const width = Math.min(
    widest,
    Math.max(
      Math.round(Math.max(inkWidth + height * 0.2, height * 0.5)),
      Math.ceil(inkWidth),
    ),
  );
  return {
    width,
    height,
    x: (width - inkWidth) / 2,
    y: box.top * height,
    inkWidth,
    inkHeight,
  };
}

/** A candidate of a set: a symbol, with its ID, or a distractor. */
export interface Entry extends ResolvedSymbol {
  /** The name its ink is kept under in the page. */
  name: string;
  id: string | null;
}

/** The candidates of a set, symbols first, as they are loaded. */
export function setEntries(set: ResolvedSet): Entry[] {
  return [
    ...set.symbols.map((symbol, at) => ({
      name: `${set.name}${String(at + 1)}`,
      id: `${set.name}${String(at + 1)}`,
      ...symbol,
    })),
    ...set.distractors.map((entry, at) => ({
      name: `${set.name}x${String(at + 1)}`,
      id: null,
      ...entry,
    })),
  ];
}

/** The candidates a set's sheet shows, in the order of a seeded shuffle. */
export function sheetOrder(
  set: ResolvedSet,
  random: () => number,
): { entries: Entry[]; order: Entry[] } {
  const entries = setEntries(set);
  const order = shuffle(
    entries.filter((entry) => !entry.absent),
    random,
  );
  if (!order.length) throw new Error(`Set ${set.name} needs candidates`);
  return { entries, order };
}

type ScoredSet = ScoreKey["sets"][string];

/** A set in the key: its symbols, its numbered sheet, and its line. */
export interface KeySet extends ScoredSet {
  folder: string;
  kind?: string;
  symbols: Record<
    string,
    { file?: string; sheet?: number; kind?: string; absent?: true }
  >;
  sheet: Record<string, string>;
  line: string[];
  clearControl?: string;
}

export interface KeyControl {
  font: string;
  sheet: Record<string, string>;
  line: string[];
}

/** What key.json holds: the answers. */
export interface PreparedKey extends ScoreKey {
  seed: number;
  line?: unknown;
  sizes: Partial<Record<Size, Box>>;
  sets: Record<string, KeySet>;
  control?: KeyControl;
}

/** A set's entry in the key. */
export function keySet(
  set: ResolvedSet,
  entries: readonly Entry[],
  order: readonly Entry[],
  slots: readonly number[],
): KeySet {
  const symbols: KeySet["symbols"] = {};
  for (const { id, file, sheet, kind, absent } of entries) {
    if (id === null) continue;
    const kindOf = kind ?? set.kind;
    symbols[id] = {
      ...(file === undefined ? {} : { file }),
      ...(sheet === undefined ? {} : { sheet }),
      ...(kindOf === undefined ? {} : { kind: kindOf }),
      ...(absent ? { absent: true } : {}),
    };
  }
  return {
    folder: set.folder,
    ...(set.kind === undefined ? {} : { kind: set.kind }),
    symbols,
    sheet: Object.fromEntries(
      order.map(({ id, file, sheet }, at) => [
        String(at + 1),
        id ??
          `distractor:${sheet === undefined ? String(file) : `sheet:${String(sheet)}`}`,
      ]),
    ),
    line: slots.map((at) => `${set.name}${String(at)}`),
    ...(set.clearControl === undefined
      ? {}
      : { clearControl: `${set.name}${String(set.clearControl)}` }),
  };
}

/** The control's sheet, in a seeded order, and its entry in the key. */
export function keyControl(
  control: PlanControl,
  font: string,
  random: () => number,
): KeyControl {
  const order = shuffle(control.characters, random);
  return {
    font,
    sheet: Object.fromEntries(
      order.map((character, at) => [String(at + 1), character]),
    ),
    line: [...control.line],
  };
}

/**
 * The families fc-list gives for a language, one per line, those named for
 * Canadian Aboriginal syllabics first.
 */
export function fontFamilies(fcList: string): string[] {
  return [
    ...new Set(
      fcList
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => line.split(",")[0] ?? line),
    ),
  ].sort(
    (a, b) =>
      Number(!a.includes("Canadian Aboriginal")) -
        Number(!b.includes("Canadian Aboriginal")) || a.localeCompare(b, "en"),
  );
}

/** A picture `similar` compares: its file, number, and what to read. */
export interface SimilarEntry {
  file?: string | undefined;
  number?: string;
  input: string;
}

/**
 * The pictures `similar` compares: those of `sheet` where there is one,
 * named by number in a prepared folder and by file elsewhere, or else the
 * folder's own.
 */
export function similarEntries(
  files: readonly string[],
  sheet: SheetIndex | null,
  prepared: boolean,
  sourceEntries: readonly IndexEntry[] | undefined,
): SimilarEntry[] {
  const entries = sheet
    ? (sourceEntries ?? []).map((entry) => ({
        ...entry,
        input: prepared ? `${entry.number}.png` : entry.file,
      }))
    : files.map((file) => ({ file, input: file }));
  const found: SimilarEntry[] = [];
  for (const entry of entries) {
    const { input } = entry;
    if (input === undefined || !files.includes(input))
      throw new Error(
        "Pass the prepared folder with the numbered PNGs, or a source folder with its matching index",
      );
    found.push({ ...entry, input });
  }
  return found;
}

/** The PNGs of a folder that `similar` reads, in their natural order. */
export function similarFiles(files: readonly string[]): string[] {
  return files
    .filter((file) => /\.png$/i.test(file) && !/^sheet-\d+\.png$/i.test(file))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}

/** How alike one picture is to another, and in which view. */
export interface Likeness {
  score: number;
  view: string;
  mirror: boolean;
}

/** The rows `similar` prints: a header, then each picture's nearest. */
export function similarTable(
  entries: readonly SimilarEntry[],
  scores: readonly (readonly Likeness[])[],
  { top, hidden, sheet }: { top: number; hidden: boolean; sheet: boolean },
): string[] {
  const columns = sheet
    ? hidden
      ? ["number", "other number"]
      : ["file", "number", "other", "other number"]
    : ["file", "other"];
  const rows = [[...columns, "score", "view", "mirror"].join("\t")];
  const text = (value: string | undefined) => value ?? "";
  for (const [a, entry] of entries.entries()) {
    const near = entries
      .map((other, b) => {
        const likeness = scores[a]?.[b];
        if (likeness === undefined)
          throw new Error("A likeness score is missing");
        return { other, ...likeness };
      })
      .filter(({ other }) => other !== entry)
      .sort((x, y) => y.score - x.score)
      .slice(0, top);
    for (const { other, score, view, mirror } of near) {
      const pair = sheet
        ? hidden
          ? [entry.number, other.number]
          : [entry.file, entry.number, other.file, other.number]
        : [entry.file, other.file];
      rows.push(
        [
          ...pair.map(text),
          score.toFixed(2),
          view,
          mirror ? "mirror" : "",
        ].join("\t"),
      );
    }
  }
  return rows;
}

/** Runs in the page: a canvas as PNG in base64. */
export async function encodePng(canvas: OffscreenCanvas): Promise<string> {
  const blob = await canvas.convertToBlob({ type: "image/png" });
  const data = new Uint8Array(await blob.arrayBuffer());
  let text = "";
  for (const byte of data) text += String.fromCharCode(byte);
  return btoa(text);
}

/**
 * Runs in the page. Reads a picture's ink as a mask: for light ink, how
 * bright and opaque each pixel is; for dark ink, how dark and opaque. A
 * prepared picture's mask is the measuring one, `maskOf`. Keeps the mask,
 * cropped to the ink, in window.prepInk under `name`.
 */
export async function readInk(
  {
    name,
    base64,
    ink,
    prepared,
  }: {
    name: string;
    base64: string;
    ink: InkPolarity | undefined;
    prepared: boolean;
  },
  maskOf: typeof pictureMask,
): Promise<{ width: number; height: number }> {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("No 2D context to read a picture");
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
    const channel = (offset: number) => data[i * 4 + offset] ?? 0;
    const lum =
      (0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2)) / 255;
    const alpha = channel(3) / 255;
    const value = prepared
      ? (mask[i] ?? 0)
      : alpha * (ink === "dark" ? 1 - lum : lum);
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
  if (!out) throw new Error("No 2D context to crop the ink");
  const image = out.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const value = mask[(y + top) * width + x + left] ?? 0;
      image.data[(y * w + x) * 4 + 3] = Math.round(Math.min(1, value) * 255);
    }
  }
  out.putImageData(image, 0, 0);
  window.prepInk ??= new Map();
  window.prepInk.set(name, cropped);
  return { width: w, height: h };
}

/**
 * Runs in the page: the picture to paste for one symbol, as PNG in base64:
 * the ink kept under `name`, dark on white, where `placement` puts it.
 */
export async function drawPicture(
  {
    name,
    placement,
    pixelated,
  }: { name: string; placement: PicturePlacement; pixelated: boolean },
  encode: typeof encodePng,
): Promise<string> {
  const ink = window.prepInk?.get(name);
  if (!ink) throw new Error(`No ink kept for ${name}`);
  const { width, height, x, y, inkWidth, inkHeight } = placement;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D context to draw a picture");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.imageSmoothingEnabled = !pixelated;
  context.imageSmoothingQuality = "high";
  context.drawImage(ink, x, y, inkWidth, inkHeight);
  return encode(canvas);
}

/** An entry of a numbered sheet: kept ink by name, or a font's character. */
export type SheetEntry = { name: string } | { character: string };

/** Runs in the page: a numbered sheet of entries, as PNG in base64. */
export async function drawSheet(
  {
    entries,
    columns,
    box,
    font,
    pixelated,
  }: {
    entries: readonly SheetEntry[];
    columns: number;
    box: number;
    font?: string;
    pixelated?: boolean;
  },
  encode: typeof encodePng,
): Promise<string> {
  const cell = Math.round(box * 1.25);
  const label = 40;
  const rows = Math.ceil(entries.length / columns);
  const canvas = new OffscreenCanvas(columns * cell, rows * (cell + label));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D context to lay out a sheet");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = !pixelated;
  for (const [index, entry] of entries.entries()) {
    const left = (index % columns) * cell;
    const top = Math.floor(index / columns) * (cell + label);
    if ("name" in entry) {
      const ink = window.prepInk?.get(entry.name);
      if (!ink) throw new Error(`No ink kept for ${entry.name}`);
      const scale = Math.min(box / ink.width, box / ink.height);
      const w = ink.width * scale;
      const h = ink.height * scale;
      context.imageSmoothingQuality = "high";
      context.drawImage(ink, left + (cell - w) / 2, top + (cell - h) / 2, w, h);
    } else {
      context.fillStyle = "#000000";
      context.font = `${String(Math.round(box * 0.8))}px "${String(font)}"`;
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
  return encode(canvas);
}

/**
 * Runs in the page: how alike each pair of kept masks is, as the overlap of
 * their ink once each is scaled into the same square, keeping its shape. A
 * mirror image counts too, as a reader can take one for the other: each pair
 * gets its best score over the second mask as it is, flipped left to right,
 * and flipped top to bottom, and says which.
 */
export function likeness({
  names,
  size,
}: {
  names: readonly string[];
  size: number;
}): Likeness[][] {
  const grid = (name: string, flipX: boolean, flipY: boolean) => {
    const ink = window.prepInk?.get(name);
    if (!ink) throw new Error(`No ink kept for ${name}`);
    const canvas = new OffscreenCanvas(size, size);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("No 2D context to compare pictures");
    const scale = Math.min(size / ink.width, size / ink.height);
    const w = ink.width * scale;
    const h = ink.height * scale;
    context.filter = "blur(1px)";
    context.translate(flipX ? size : 0, flipY ? size : 0);
    context.scale(flipX ? -1 : 1, flipY ? -1 : 1);
    context.drawImage(ink, (size - w) / 2, (size - h) / 2, w, h);
    const { data } = context.getImageData(0, 0, size, size);
    const values = new Float32Array(size * size);
    for (let i = 0; i < values.length; i++)
      values[i] = (data[i * 4 + 3] ?? 0) / 255;
    return values;
  };
  const views: [string, boolean, boolean][] = [
    ["", false, false],
    ["mirrored", true, false],
    ["flipped", false, true],
  ];
  const grids = names.map((name) =>
    views.map(([, flipX, flipY]) => grid(name, flipX, flipY)),
  );
  const overlap = (
    a: Float32Array | undefined,
    b: Float32Array | undefined,
  ) => {
    if (!a || !b) throw new Error("A view to compare is missing");
    let both = 0;
    let either = 0;
    for (let i = 0; i < a.length; i++) {
      const x = a[i] ?? 0;
      const y = b[i] ?? 0;
      both += Math.min(x, y);
      either += Math.max(x, y);
    }
    return either === 0 ? 0 : both / either;
  };
  return names.map((_, a) =>
    names.map((__, b) => {
      const direct = overlap(grids[a]?.[0], grids[b]?.[0]);
      let best: Likeness = { score: direct, view: "", mirror: false };
      for (let at = 1; at < views.length; at++) {
        const score = overlap(grids[a]?.[0], grids[b]?.[at]);
        if (score > direct + 0.02 && score > best.score)
          best = { score, view: views[at]?.[0] ?? "", mirror: score >= 0.95 };
      }
      return best;
    }),
  );
}

/** Runs in the page: lets go of the ink kept. */
export function forgetInk(): void {
  delete window.prepInk;
}
