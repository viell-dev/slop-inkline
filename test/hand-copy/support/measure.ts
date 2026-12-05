// What measure.ts asks for and how it reports it: which images, which lines
// or box, a comparison of each saved symbol's weight with its example's, and
// the JSON, the table, or the brief list of runs it prints.

import { parseArgs } from "node:util";
import type {
  InkPolarity,
  Picture,
  Runs,
  SavedSymbol,
  Selection,
} from "./pixels.ts";

/** What measure.ts was asked to measure. */
export interface MeasureRequest {
  /** Saved symbols' names, without `.ink.png`. */
  names: string[];
  /** A picture to measure in place of saved symbols. */
  picture: string | undefined;
  ink: InkPolarity | undefined;
  /** One example to compare every saved symbol with. */
  against: string | undefined;
  /** Each saved symbol's own example, by its name. */
  pairs: Map<string, string>;
  comparing: boolean;
  selection: Selection;
  /** The local measurements asked for, of row, column, and box, in order. */
  local: ("row" | "column" | "box")[];
  out: string | undefined;
  table: boolean;
  brief: boolean;
  /** Where to write the zoomed picture, if anywhere. */
  zoom: string | undefined;
}

const symbolName = (name: string) => name.replace(/\.ink\.png$/i, "");

function coordinate(text: string): number {
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(Number(text)))
    throw new Error(`Expected a nonnegative integer coordinate, got ${text}`);
  return Number(text);
}

const isInk = (value: string | undefined): value is InkPolarity | undefined =>
  value === undefined || value === "light" || value === "dark";

/**
 * Reads measure.ts's arguments. A box can be given as four arguments, as
 * PowerShell passes `4,8,20,48` unquoted, or as one.
 */
export function measureRequest(given: readonly string[]): MeasureRequest {
  const args = [...given];
  const boxAt = args.indexOf("--box");
  const corners = args.slice(boxAt + 1, boxAt + 5);
  if (
    boxAt >= 0 &&
    corners.length === 4 &&
    corners.every((arg) => /^\d+$/.test(arg))
  )
    args.splice(boxAt + 1, 4, corners.join(","));
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      out: { type: "string" },
      table: { type: "boolean" },
      row: { type: "string" },
      column: { type: "string" },
      box: { type: "string" },
      picture: { type: "string" },
      ink: { type: "string" },
      against: { type: "string" },
      pair: { type: "string", multiple: true },
      brief: { type: "boolean" },
      zoom: { type: "string" },
    },
  });
  const pairs = new Map<string, string>();
  for (const pair of values.pair ?? []) {
    const equals = pair.indexOf("=");
    const name = symbolName(pair.slice(0, equals));
    if (equals < 1 || !name || equals === pair.length - 1 || pairs.has(name))
      throw new Error(
        "--pair needs a unique saved name and a picture: <name>=<file.png>",
      );
    pairs.set(name, pair.slice(equals + 1));
  }
  const names = pairs.size ? [...pairs.keys()] : positionals.map(symbolName);
  const comparing = values.against !== undefined || pairs.size > 0;
  const { ink } = values;
  if (
    Boolean(values.picture) === Boolean(names.length) ||
    (pairs.size && (positionals.length || values.against !== undefined)) ||
    (ink !== undefined && (!(values.picture || comparing) || !isInk(ink))) ||
    (values.against && values.picture) ||
    (values.zoom && names.length > 1) ||
    !isInk(ink)
  )
    throw new Error(
      "Specify saved names [--against <file.png>], --pair <name>=<file.png> [...], or --picture <file.png>; --zoom measures one image",
    );
  if (values.table && /\.json$/i.test(values.out ?? ""))
    throw new Error(
      "--table writes TSV; use a .tsv output file or omit --table",
    );
  const selection = {
    row: values.row === undefined ? undefined : coordinate(values.row),
    column: values.column === undefined ? undefined : coordinate(values.column),
    box: values.box?.split(",").map(coordinate),
  };
  if (selection.box && selection.box.length !== 4)
    throw new Error("--box needs x0,y0,x1,y1");
  const keys: MeasureRequest["local"] = ["row", "column", "box"];
  const local = keys.filter((key) => selection[key] !== undefined);
  const brief = values.brief === true;
  if (
    brief &&
    (local.length !== 1 || names.length > 1 || comparing || values.table)
  )
    throw new Error(
      "--brief needs one image and one of --row, --column, or --box",
    );
  return {
    names,
    picture: values.picture,
    ink,
    against: values.against,
    pairs,
    comparing,
    selection,
    local,
    out: values.out,
    table: values.table === true,
    brief,
    zoom: values.zoom,
  };
}

/** How a saved symbol's weight compares with its example's. */
export interface Comparison {
  exampleWeight: number;
  /** The saved symbol's weight divided by the example's. */
  weightRatio: number;
  /**
   * Which of the two is mostly solid, as {@link isSolid} has it: the saved
   * symbol, its example, both, or neither.
   */
  solid: "copy" | "example" | "both" | null;
  /**
   * Null where both are solid: the weight is then the width of solid parts,
   * and says little of what is cut out of them.
   */
  weightMatch: "lighter" | "heavier" | "same" | null;
}

/** A measured image, with its comparison when there is one. */
export type Measured = (SavedSymbol | Picture) & Partial<Comparison>;

/** The two measurements of an image's ink that its weight is judged by. */
interface Ink {
  weight: number;
  coverage: number;
}

/**
 * Whether ink is mostly solid: over half of the box around it is ink, or its
 * usual part is thicker than a quarter of its height. The second catches what
 * fills less of its box, such as a triangle, or two blocks far apart.
 */
export function isSolid({ weight, coverage }: Ink): boolean {
  return coverage > 0.5 || weight > 0.25;
}

/** Compares a saved symbol's ink weight with its example's. */
export function compareWeights(symbol: Ink, reference: Ink): Comparison {
  if (reference.weight <= 0)
    throw new Error("The example has no measurable ink weight");
  const ratio = symbol.weight / reference.weight;
  const copySolid = isSolid(symbol);
  const exampleSolid = isSolid(reference);
  const bothSolid = copySolid && exampleSolid;
  return {
    exampleWeight: reference.weight,
    weightRatio: ratio,
    solid: bothSolid
      ? "both"
      : copySolid
        ? "copy"
        : exampleSolid
          ? "example"
          : null,
    weightMatch: bothSolid
      ? null
      : ratio < 0.67
        ? "lighter"
        : ratio > 1.5
          ? "heavier"
          : "same",
  };
}

/**
 * The runs of the one line or box asked for, in coordinate order, a line
 * each: start, exclusive end, length, and ink or ground.
 */
export function briefRuns(
  symbol: Measured,
  local: MeasureRequest["local"],
): string {
  const [key] = local;
  const runs: Runs | undefined =
    key === "box"
      ? symbol.box?.runs
      : key === undefined
        ? undefined
        : symbol[key];
  if (!runs) return "";
  const kinds: (keyof Runs)[] = ["ink", "ground"];
  return kinds
    .flatMap((kind) => runs[kind].map((run) => ({ ...run, kind })))
    .sort((a, b) => a.start - b.start)
    .map(
      ({ start, end, width, kind }) =>
        [start, end, width, kind].join("\t") + "\n",
    )
    .join("");
}

/** The measurements as TSV, a line for each image. */
export function measureTable(
  symbols: Record<string, Measured>,
  comparing: boolean,
  local: MeasureRequest["local"],
): string {
  const header = [
    "name",
    "top",
    "bottom",
    comparing ? "ink height" : "height",
    "width",
    comparing ? "picture height share" : "line share",
    "thinnest",
    "median",
    "faint share",
    ...(comparing ? ["weight ratio", "weight match", "solid"] : []),
    "weight",
    ...(comparing ? ["example weight"] : []),
    "coverage",
  ];
  const lines = [[...header, ...local].join("\t")];
  for (const [name, s] of Object.entries(symbols)) {
    const cells: unknown[] = [
      name,
      s.inkBox?.top,
      s.inkBox?.bottom,
      s.inkHeight,
      s.inkWidth,
      s.lineShare,
      s.thinnest,
      s.median,
      s.faint,
      ...(comparing ? [s.weightRatio, s.weightMatch ?? "", s.solid ?? ""] : []),
      s.weight,
      ...(comparing ? [s.exampleWeight] : []),
      s.coverage,
      ...local.map((key) => JSON.stringify(s[key])),
    ];
    lines.push(
      cells
        .map((v) =>
          typeof v === "number"
            ? Number.isInteger(v)
              ? String(v)
              : v.toFixed(3)
            : typeof v === "string"
              ? v
              : "–",
        )
        .join("\t"),
    );
  }
  return lines.join("\n") + "\n";
}
