// The parts of a reading run, key, capture and answer file that scoring reads.

import path from "node:path";

export interface Condition {
  name: string;
  shot: string;
  answers: string;
  notes?: string;
}

export interface Run {
  key: string;
  conditions: Condition[];
}

type Sheet = Record<string, string>;
interface CandidateSheet {
  sheet: Sheet;
}

interface SymbolSource {
  kind?: string;
  file?: string;
  sheet?: number;
  absent?: boolean;
}

interface SetKey extends CandidateSheet {
  line: string[];
  symbols: Record<string, SymbolSource>;
  kind?: string;
  clearControl?: string;
}

export interface ScoreKey {
  sets: Record<string, SetKey>;
  control?: CandidateSheet;
}

interface Measurement {
  id?: string | null;
  character?: string;
  name?: string;
  method?: string;
  size?: string;
  inkHeight: number;
  lineShare?: number | null;
  narrowestGap?: number | null;
  thinnest?: number | null;
  median?: number | null;
  coverage?: number | null;
  faint?: number | null;
  contrast?: number | null;
  holes?: number[] | number | null;
  inkAgainstGuides?: { baseline: { top: number; bottom: number } };
  expected?: { thinnest?: number | null; smallestHole?: number | null };
  source?: { holes?: number | null };
}

interface ShotLine {
  label: string;
  set?: string;
  symbols: Measurement[];
  characters: Measurement[];
  xHeight: number;
  capHeight: number;
  code?: { text: string; median: number };
}

export interface Shot {
  lines: ShotLine[];
}

export interface Answer {
  n: number | null;
  sure: number | null;
}

interface LineAnswer {
  code: string;
  symbols: Answer[];
}

export type Answers = Map<string, LineAnswer>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasValues<T>(
  value: unknown,
  is: (item: unknown) => item is T,
): value is Record<string, T> {
  return isRecord(value) && Object.values(value).every(is);
}

function isList<T>(
  value: unknown,
  is: (item: unknown) => item is T,
): value is T[] {
  return Array.isArray(value) && value.every(is);
}

const isString = (value: unknown): value is string => typeof value === "string";
const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const optionalString = (value: unknown) =>
  value === undefined || isString(value);
const optionalMetric = (value: unknown) => value == null || isNumber(value);

export function parseJson(text: string, source: string): unknown {
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    throw new Error(`${source} is not JSON`);
  }
}

function isCondition(value: unknown): value is Condition {
  return (
    isRecord(value) &&
    isString(value.name) &&
    isString(value.shot) &&
    isString(value.answers) &&
    optionalString(value.notes)
  );
}

export function parseRun(value: unknown, source: string): Run {
  if (
    !isRecord(value) ||
    !isString(value.key) ||
    !isList(value.conditions, isCondition)
  )
    throw new Error(
      `${source} must name a key and list conditions with a name, shot and answers folder`,
    );
  // Keep the original conditions and any metadata when appending to a run.
  return { ...value, key: value.key, conditions: value.conditions };
}

export function newConditions(
  specs: readonly string[],
  dir: string,
  run?: Run,
): Condition[] {
  const names = new Set(run?.conditions.map(({ name }) => name.toLowerCase()));
  return specs.map((spec) => {
    const equals = spec.indexOf("=");
    const name = spec.slice(0, equals);
    const shot = spec.slice(equals + 1);
    if (
      equals < 1 ||
      !/^[a-z0-9][a-z0-9_-]*$/i.test(name) ||
      !shot ||
      names.has(name.toLowerCase())
    )
      throw new Error(`Invalid or repeated --condition: ${spec}`);
    names.add(name.toLowerCase());
    return { name, shot: relativeTo(dir, shot), answers: `answers/${name}` };
  });
}

export function relativeTo(dir: string, file: string): string {
  return path
    .relative(path.resolve(dir), path.resolve(file))
    .split(path.sep)
    .join("/");
}

function isSheet(value: unknown): value is CandidateSheet {
  return (
    isRecord(value) &&
    hasValues(value.sheet, isString) &&
    Object.keys(value.sheet).every(
      (number) =>
        /^[1-9]\d*$/.test(number) && Number.isSafeInteger(Number(number)),
    )
  );
}

function isSource(value: unknown): value is SymbolSource {
  return (
    isRecord(value) &&
    optionalString(value.file) &&
    optionalString(value.kind) &&
    (value.sheet === undefined ||
      (isNumber(value.sheet) &&
        Number.isSafeInteger(value.sheet) &&
        value.sheet > 0)) &&
    (value.absent === undefined || typeof value.absent === "boolean")
  );
}

function isSetKey(value: unknown): value is SetKey {
  return (
    isRecord(value) &&
    isList(value.line, isString) &&
    hasValues(value.symbols, isSource) &&
    optionalString(value.kind) &&
    optionalString(value.clearControl) &&
    isSheet(value)
  );
}

export function parseScoreKey(value: unknown, source: string): ScoreKey {
  if (
    !isRecord(value) ||
    !hasValues(value.sets, isSetKey) ||
    (value.control !== undefined && !isSheet(value.control))
  )
    throw new Error(
      `${source} must hold scoring sets and any font control, with numbered sheets and set line orders`,
    );
  return value.control === undefined
    ? { sets: value.sets }
    : { sets: value.sets, control: value.control };
}

function symbolSource(set: SetKey, id: string): string {
  const symbol = Object.hasOwn(set.symbols, id) ? set.symbols[id] : undefined;
  if (symbol?.file !== undefined)
    return `file ${JSON.stringify(path.normalize(symbol.file))}`;
  if (symbol?.sheet !== undefined)
    return `sheet number ${String(symbol.sheet)}`;
  if (!id.startsWith("distractor:")) return `symbol ${JSON.stringify(id)}`;
  // The key encodes distractors inline, unlike the sources of regular symbols.
  const source = id.slice("distractor:".length);
  if (/^sheet:[1-9]\d*$/.test(source))
    return `sheet number ${source.slice("sheet:".length)}`;
  return `file ${JSON.stringify(path.normalize(source))}`;
}

function duplicateCandidates(
  sheet: Sheet,
  sourceOf: (id: string) => string,
): string[] {
  const bySource = new Map<string, string[]>();
  for (const [number, id] of Object.entries(sheet)) {
    const source = sourceOf(id);
    const candidates = bySource.get(source) ?? [];
    candidates.push(`#${number} ${id}`);
    bySource.set(source, candidates);
  }
  return Array.from(bySource).flatMap(([source, candidates]) =>
    candidates.length > 1 ? [`${source} (${candidates.join(", ")})`] : [],
  );
}

export function checkCandidateSheets(key: ScoreKey): void {
  const problems: string[] = [];
  for (const [name, set] of Object.entries(key.sets)) {
    const duplicates = duplicateCandidates(set.sheet, (id) =>
      symbolSource(set, id),
    );
    if (duplicates.length)
      problems.push(`set ${name}: ${duplicates.join("; ")}`);
  }
  if (key.control) {
    const duplicates = duplicateCandidates(
      key.control.sheet,
      (id) => `character ${JSON.stringify(id)}`,
    );
    if (duplicates.length)
      problems.push(`font control: ${duplicates.join("; ")}`);
  }
  if (problems.length)
    throw new Error(`Duplicate candidates on ${problems.join("\n")}`);
}

function isMeasurement(value: unknown): value is Measurement {
  return (
    isRecord(value) &&
    isNumber(value.inkHeight) &&
    (value.id === null || optionalString(value.id)) &&
    optionalString(value.character) &&
    optionalString(value.name) &&
    optionalString(value.method) &&
    optionalString(value.size) &&
    [
      value.lineShare,
      value.narrowestGap,
      value.thinnest,
      value.median,
      value.coverage,
      value.faint,
      value.contrast,
    ].every(optionalMetric) &&
    (optionalMetric(value.holes) || isList(value.holes, isNumber)) &&
    (value.inkAgainstGuides === undefined ||
      (isRecord(value.inkAgainstGuides) &&
        isRecord(value.inkAgainstGuides.baseline) &&
        isNumber(value.inkAgainstGuides.baseline.top) &&
        isNumber(value.inkAgainstGuides.baseline.bottom))) &&
    (value.expected === undefined ||
      (isRecord(value.expected) &&
        optionalMetric(value.expected.thinnest) &&
        optionalMetric(value.expected.smallestHole))) &&
    (value.source === undefined ||
      (isRecord(value.source) && optionalMetric(value.source.holes)))
  );
}

function isShotLine(value: unknown): value is ShotLine {
  return (
    isRecord(value) &&
    isString(value.label) &&
    optionalString(value.set) &&
    isNumber(value.xHeight) &&
    isNumber(value.capHeight) &&
    isList(value.symbols, isMeasurement) &&
    isList(value.characters, isMeasurement) &&
    (value.code === undefined ||
      (isRecord(value.code) &&
        isString(value.code.text) &&
        isNumber(value.code.median)))
  );
}

export function parseShot(value: unknown, source: string): Shot {
  if (!isRecord(value) || !Array.isArray(value.lines))
    throw new Error(`${source} must hold a list of captured lines`);
  const entries: unknown[] = value.lines;
  const lines: ShotLine[] = [];
  for (const line of entries) {
    if (isRecord(line) && line.type === "run") continue;
    if (!isShotLine(line)) {
      const label =
        isRecord(line) && isString(line.label) ? ` on line ${line.label}` : "";
      throw new Error(`${source} has invalid capture measurements${label}`);
    }
    lines.push(line);
  }
  return { lines };
}

function parseAnswer(item: unknown): Answer {
  const pair: unknown[] | undefined = Array.isArray(item) ? item : undefined;
  const n = pair ? pair[0] : isRecord(item) ? item.n : undefined;
  const sure = pair ? pair[1] : isRecord(item) ? item.sure : undefined;
  return {
    n: isNumber(n) && Number.isSafeInteger(n) && n >= 0 ? n : null,
    sure:
      isNumber(sure) && Number.isInteger(sure) && sure >= 1 && sure <= 5
        ? sure
        : null,
  };
}

export function parseAnswers(value: unknown, source: string): Answers {
  if (!isRecord(value))
    throw new Error(`${source} must hold an object of line answers`);
  const answers: Answers = new Map();
  for (const [label, line] of Object.entries(value)) {
    if (!isRecord(line) || (line.code != null && !isString(line.code)))
      throw new Error(`${source} has an invalid answer for line ${label}`);
    // Preserve the item count, even for invalid slots. A missing list has
    // zero items, and is reported as a miscount if the line shows any.
    const symbols = Array.isArray(line.symbols)
      ? line.symbols.map(parseAnswer)
      : [];
    answers.set(label, { code: line.code ?? "", symbols });
  }
  return answers;
}
