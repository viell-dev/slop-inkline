// Scores lines from a capture against the key and formats the scored run.

import { checkCandidateSheets } from "./score-input.ts";
import type {
  Answer,
  Answers,
  Condition,
  ScoreKey,
  Shot,
} from "./score-input.ts";

interface Reader {
  name: string;
  answers: Answers;
}

interface ConditionInput {
  condition: Condition;
  shot: Shot;
  readers: Reader[];
}

interface Tally {
  right: number;
  all: number;
}

type Cell = string | number | null | undefined;

interface Group extends Tally {
  fields: (string | undefined)[];
  slots: number;
  miscounted: number;
}

interface SlotRow {
  condition: string;
  line: string;
  slot: number;
  id: string;
  symbol: string | undefined;
  method: string | undefined;
  size: string | undefined;
  file: string | undefined;
  kind: string | undefined;
  truth: number;
  role: "absent" | "clear control" | "symbol" | "font control";
  right: number;
  readers: number;
  taken: string;
  sure: string;
  sureRight: [boolean, number | null][];
  inkHeight: number;
  perX: number;
  perCap: number;
  lineShare: number | null | undefined;
  baselineTop: number | undefined;
  baselineBottom: number | undefined;
  narrowestGap: number | null | undefined;
  thinnest: number | null | undefined;
  expectedThinnest: number | null;
  median: number | null | undefined;
  weight: number | null;
  coverage: number | null | undefined;
  faint: number | null | undefined;
  contrast: number | null | undefined;
  holes: number | null | undefined;
  sourceHoles: number | null;
  expectedHole: number | null;
}

/** Edit distance, for the codes read back. */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = i - 1;
    let left = i;
    row[0] = i;
    for (const [j, above] of row.entries()) {
      if (j === 0) continue;
      left = Math.min(
        above + 1,
        left + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      row[j] = left;
      diagonal = above;
    }
  }
  return row.at(-1) ?? 0;
}

function tally(
  groups: Map<string, Group>,
  fields: (string | undefined)[],
  right: number,
  all: number,
) {
  const name = JSON.stringify(fields);
  const result = groups.get(name) ?? {
    fields,
    right: 0,
    all: 0,
    slots: 0,
    miscounted: 0,
  };
  result.right += right;
  result.all += all;
  result.slots++;
  groups.set(name, result);
}

function scoreCondition(
  key: ScoreKey,
  { condition, shot, readers }: ConditionInput,
) {
  const rows: SlotRow[] = [];
  const itemCounts: Cell[][] = [];
  const summary = {
    name: condition.name,
    notes: condition.notes ?? "",
    readers: readers.length,
    byReader: readers.map((reader) => ({
      ...reader,
      right: 0,
      all: 0,
      miscounted: 0,
    })),
    miscounted: 0,
    symbols: { right: 0, all: 0 },
    control: { right: 0, all: 0 },
    codes: { right: 0, all: 0 },
    sets: new Map<string, Group>(),
    unique: new Map<string, Group>(),
    absent: new Map<string, Group>(),
    clear: new Map<string, Group>(),
    repeated: new Map<string, Group>(),
    unshownControls: new Map<string, string>(),
  };
  const repeats = new Map<string, (Answer | null)[][]>();
  for (const line of shot.lines) {
    const label = line.label;
    const setName = line.set ?? label;
    const set = Object.hasOwn(key.sets, setName)
      ? key.sets[setName]
      : undefined;
    const candidates = set ?? key.control;
    if (!candidates || (!set && line.symbols.length > 0)) {
      throw new Error(`No scoring key for line ${label}`);
    }
    if (set?.clearControl)
      summary.unshownControls.set(setName, set.clearControl);
    const { sheet } = candidates;
    const numberOf = new Map(
      Object.entries(sheet).map(([number, id]) => [id, Number(number)]),
    );
    // The code, as a control of the reader's eyes on letters and digits.
    if (line.code !== undefined) {
      for (const reader of readers) {
        const read = reader.answers.get(label)?.code ?? "";
        const truth = line.code.text;
        summary.codes.all += truth.length;
        summary.codes.right += Math.max(
          0,
          truth.length - distance(read.toLowerCase(), truth.toLowerCase()),
        );
      }
    }
    const items = set === undefined ? line.characters : line.symbols;
    const scoring = summary.byReader.map((reader) => {
      const given = reader.answers.get(label)?.symbols ?? [];
      const actual = given.length;
      if (actual === items.length) return { reader, given };
      itemCounts.push([
        condition.name,
        reader.name,
        label,
        items.length,
        actual,
        actual > items.length ? "more" : "fewer",
      ]);
      summary.miscounted++;
      reader.miscounted++;
      return { reader, given: undefined };
    });
    const miscounted = scoring.filter(
      ({ given }) => given === undefined,
    ).length;
    const setGroups = new Set<string>();
    for (const [slot, measured] of items.entries()) {
      const truthId =
        set === undefined
          ? measured.character
          : (measured.id ?? set.line[slot]);
      const source = truthId === undefined ? undefined : set?.symbols[truthId];
      const absent = source?.absent === true;
      const clear = truthId !== undefined && truthId === set?.clearControl;
      const truth = absent
        ? 0
        : truthId === undefined
          ? undefined
          : numberOf.get(truthId);
      if (truthId === undefined || truth === undefined) {
        if (set === undefined) {
          const character =
            truthId === undefined ? "(missing)" : JSON.stringify(truthId);
          throw new Error(
            `No candidate for captured character ${character} on line ${label}, slot ${String(slot + 1)}`,
          );
        }
        throw new Error(
          `No candidate for ${truthId ?? "undefined"} on line ${label}`,
        );
      }
      const byReader = scoring.map(({ given }) => given?.[slot] ?? null);
      const answers = byReader.filter((answer) => answer !== null);
      const right = answers.filter(({ n }) => n === truth).length;
      if (set === undefined) {
        summary.control.right += right;
        summary.control.all += answers.length;
      } else {
        const group = [
          setName,
          measured.method ?? "unspecified",
          measured.size ?? "unspecified",
        ];
        if (absent)
          tally(summary.absent, [...group, truthId], right, answers.length);
        else if (clear)
          tally(summary.clear, [...group, truthId], right, answers.length);
        else {
          summary.symbols.right += right;
          summary.symbols.all += answers.length;
          tally(summary.sets, group, right, answers.length);
          setGroups.add(JSON.stringify(group));
          for (const { reader, given } of scoring) {
            const answer = given?.[slot];
            if (answer === undefined) continue;
            reader.all++;
            if (answer.n === truth) reader.right++;
          }
          tally(summary.unique, [...group, truthId], right, answers.length);
        }
        // Compare placements of the same saved copy with the same candidate sheet.
        const identity = JSON.stringify([...group, measured.name, truthId]);
        for (const previous of repeats.get(identity) ?? []) {
          const same = byReader.filter(
            (answer, i) => answer?.n != null && answer.n === previous[i]?.n,
          );
          const answered = byReader.filter(
            (answer, i) => answer?.n != null && previous[i]?.n != null,
          );
          tally(
            summary.repeated,
            [...group, truthId, measured.name],
            same.length,
            answered.length,
          );
        }
        const previous = repeats.get(identity) ?? [];
        previous.push(byReader);
        repeats.set(identity, previous);
      }
      const taken = byReader.map((answer) =>
        answer === null
          ? "miscounted"
          : answer.n === null
            ? "missing"
            : answer.n === truth
              ? "="
              : answer.n === 0
                ? "none"
                : `${String(answer.n)}:${sheet[answer.n] ?? "?"}`,
      );
      const kind = set === undefined ? "control" : (source?.kind ?? set.kind);
      rows.push({
        condition: condition.name,
        line: label,
        slot: slot + 1,
        id: truthId,
        symbol: measured.name,
        method: measured.method,
        size: measured.size,
        file:
          set === undefined
            ? truthId
            : (source?.file ??
              (source?.sheet === undefined
                ? undefined
                : `sheet:${String(source.sheet)}`)),
        kind,
        truth,
        role: absent
          ? "absent"
          : clear
            ? "clear control"
            : set
              ? "symbol"
              : "font control",
        right,
        readers: answers.length,
        taken: taken.join(" "),
        sure: (
          answers.reduce((sum, { sure }) => sum + (sure ?? 0), 0) /
          Math.max(1, answers.filter(({ sure }) => sure !== null).length)
        ).toFixed(1),
        sureRight: answers.map(({ n, sure }) => [n === truth, sure]),
        inkHeight: measured.inkHeight,
        perX: measured.inkHeight / line.xHeight,
        perCap: measured.inkHeight / line.capHeight,
        lineShare: measured.lineShare,
        baselineTop: measured.inkAgainstGuides?.baseline.top,
        baselineBottom: measured.inkAgainstGuides?.baseline.bottom,
        narrowestGap: measured.narrowestGap,
        thinnest: measured.thinnest,
        expectedThinnest: measured.expected?.thinnest ?? null,
        median: measured.median,
        weight:
          line.code === undefined || line.code.median === 0
            ? null
            : Number(measured.median) / line.code.median,
        coverage: measured.coverage,
        faint: measured.faint,
        contrast: measured.contrast,
        holes: Array.isArray(measured.holes)
          ? measured.holes.length
          : measured.holes,
        sourceHoles: measured.source?.holes ?? null,
        expectedHole: measured.expected?.smallestHole ?? null,
      });
    }
    for (const group of setGroups) {
      const row = summary.sets.get(group);
      if (row !== undefined) row.miscounted += miscounted;
    }
  }
  for (const {
    fields: [setName],
  } of summary.clear.values())
    if (setName !== undefined) summary.unshownControls.delete(setName);
  return { rows, itemCounts, summary };
}

const columns: Exclude<keyof SlotRow, "sureRight">[] = [
  "condition",
  "line",
  "slot",
  "id",
  "symbol",
  "method",
  "size",
  "file",
  "kind",
  "truth",
  "role",
  "right",
  "readers",
  "taken",
  "sure",
  "inkHeight",
  "perX",
  "perCap",
  "lineShare",
  "baselineTop",
  "baselineBottom",
  "narrowestGap",
  "thinnest",
  "expectedThinnest",
  "median",
  "weight",
  "coverage",
  "faint",
  "contrast",
  "holes",
  "sourceHoles",
  "expectedHole",
];
const cell = (value: Cell): string =>
  value === null || value === undefined
    ? ""
    : typeof value === "number" && !Number.isInteger(value)
      ? value.toFixed(2)
      : String(value);
export function scoreReading(
  key: ScoreKey,
  inputs: readonly ConditionInput[],
): { slots: string; summary: string; consoleSummary: string } {
  checkCandidateSheets(key);
  const scored = inputs.map((input) => scoreCondition(key, input));
  const rows = scored.flatMap((condition) => condition.rows);
  const itemCounts = scored.flatMap((condition) => condition.itemCounts);
  const conditionSummaries = scored.map((condition) => condition.summary);
  const tsv = [
    columns.join("\t"),
    ...rows.map((row) => columns.map((column) => cell(row[column])).join("\t")),
  ];
  const lines = summaryLines(rows, itemCounts, conditionSummaries);
  return {
    slots: `${tsv.join("\n")}\n`,
    summary: lines.join("\n"),
    consoleSummary: lines
      .slice(0, lines.indexOf("## Items counted"))
      .join("\n"),
  };
}

function summaryLines(
  rows: SlotRow[],
  itemCounts: Cell[][],
  conditionSummaries: ReturnType<typeof scoreCondition>["summary"][],
): string[] {
  const symbolRows = rows.filter((row) => row.role === "symbol");

  // Sureness against being right: a reader that is sure and wrong is worse
  // than one that says it cannot tell.
  const calibration = [1, 2, 3, 4, 5].map((sure) => {
    let right = 0;
    let all = 0;
    for (const row of symbolRows) {
      for (const [ok, given] of row.sureRight) {
        if (given !== sure) continue;
        all++;
        if (ok) right++;
      }
    }
    return { sure, right, all };
  });

  const tableRow = (cells: readonly Cell[]) => "| " + cells.join(" | ") + " |";
  const table = (header: string[], rows: Cell[][]) => [
    tableRow(header),
    tableRow(header.map(() => "---")),
    ...rows.map(tableRow),
    "",
  ];
  const count = ({ right, all }: Tally) => String(right) + "/" + String(all);
  const groupHeader = ["Condition", "Set", "Method", "Drawn size"];
  function groups(
    title: string,
    key: "sets" | "unique" | "clear" | "absent" | "repeated",
    extra: string[],
    result: string,
    sightings = "Slots",
  ) {
    return [
      "## " + title,
      "",
      ...table(
        [
          ...groupHeader,
          ...extra,
          sightings,
          result,
          "Answers",
          ...(key === "sets" ? ["Miscounted lines"] : []),
        ],
        conditionSummaries.flatMap((summary) =>
          Array.from(summary[key].values(), (row) => [
            summary.name,
            ...row.fields,
            row.slots,
            row.right,
            row.all,
            ...(key === "sets" ? [row.miscounted] : []),
          ]),
        ),
      ),
    ];
  }
  return [
    "# Reading results",
    "",
    "Lines with a different item count are excluded from positional scoring.",
    "On scored lines, missing or invalid slot answers count as incorrect.",
    "Matching totals exclude the absent and clear-control items.",
    "",
    "## By condition",
    "",
    ...table(
      [
        "Condition",
        "Readers",
        "Symbols right",
        "Miscounted lines",
        "Font control right",
        "Code characters right",
        "Notes",
      ],
      conditionSummaries.map((s) => [
        s.name,
        s.readers,
        count(s.symbols),
        s.miscounted,
        count(s.control),
        count(s.codes),
        s.notes,
      ]),
    ),
    ...(conditionSummaries.some((s) => s.readers > 1)
      ? [
          "## By reader",
          "",
          ...table(
            ["Condition", "Reader", "Symbols right", "Miscounted lines"],
            conditionSummaries
              .filter((s) => s.readers > 1)
              .flatMap((s) =>
                s.byReader.map((r) => [s.name, r.name, count(r), r.miscounted]),
              ),
          ),
        ]
      : []),
    "## Items counted",
    "",
    ...table(
      [
        "Condition",
        "Reader",
        "Line",
        "Items shown",
        "Answers given",
        "Count difference",
      ],
      itemCounts,
    ),
    ...(itemCounts.length
      ? []
      : ["Every scored line had the expected number of answers.", ""]),
    ...groups("By unique symbol", "unique", ["Symbol"], "Right"),
    ...groups("By set", "sets", [], "Right"),
    ...groups("Absent items", "absent", ["Symbol"], "Answered 0"),
    "## Clear control",
    "",
    ...table(
      [...groupHeader, "Symbol", "Slots", "Found", "Answers", "Result"],
      conditionSummaries.flatMap((s) => [
        ...Array.from(s.clear.values(), ({ fields, slots, right, all }) => [
          s.name,
          ...fields,
          slots,
          right,
          all,
          all === 0 ? "Unscored" : right === all ? "Pass" : "Fail",
        ]),
        ...Array.from(s.unshownControls, ([set, symbol]) => [
          s.name,
          set,
          "–",
          "–",
          symbol,
          0,
          0,
          0,
          "Missing from shot",
        ]),
      ]),
    ),
    "",
    ...groups(
      "Repeated copies",
      "repeated",
      ["Symbol", "Saved copy"],
      "Same answer",
      "Pairs",
    ),
    "Counts compare each pair of appearances for the same reader and sheet.",
    "The answer count includes pairs with both answers given.",
    "",
    "## Sureness",
    "",
    ...table(
      ["Sure (1–5)", "Right", "Answers"],
      calibration.map((c) => [c.sure, c.right, c.all]),
    ),
    "",
  ];
}
