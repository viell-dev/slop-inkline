// Scores blind readers against the key, joins what they read with what the
// pixels measured, and writes the result. Plain Node.js, on the host or in
// a session.
//
//   node score.mjs <run.json> <out dir>
//
// run.json names the key and the conditions (see ../TOOLS.md):
//   { "key": "prep/key.json",
//     "conditions": [ { "name": "c16", "shot": "shots/c16",
//                       "answers": "answers/c16", "notes": "…" } ] }
// Paths are relative to run.json. Each condition's answers directory holds
// one JSON file per reader, as the reader brief asks for.
//
// It writes, under <out dir>:
//   slots.tsv      each symbol and control character in each condition:
//                  what it is, what each reader took it for, how sure, and
//                  the measurements
//   summary.md     per condition: the symbols read, the controls read, and
//                  how far readers agree; per set and condition; and which
//                  measurements tell the misread symbols from the read ones
// Both contain answers from the key: keep them private.

import {
  readdir,
  readFile,
  mkdir,
  mkdtemp,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

const [runFile, out] = process.argv.slice(2);
if (runFile === "init") {
  const {
    positionals,
    values: { append, condition: specs },
  } = parseArgs({
    args: process.argv.slice(3),
    allowPositionals: true,
    options: {
      append: { type: "boolean" },
      condition: { type: "string", multiple: true },
    },
  });
  const [keyFile, dir] = positionals;
  if (positionals.length !== 2 || !specs?.length)
    throw new Error(
      "Usage: node score.mjs init [--append] <key.json> <dir> --condition <name>=<shot prefix> [...]",
    );
  const file = path.join(dir, "run.json");
  const existing = await readFile(file, "utf8").catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
  const exists = new Error(
    "run.json already exists; use init --append to add conditions",
  );
  if (existing !== undefined && !append) throw exists;
  if (existing === undefined && append)
    throw new Error("init --append needs an existing run.json");
  JSON.parse(await readFile(keyFile, "utf8"));
  const run = existing === undefined ? null : JSON.parse(existing);
  if (
    run &&
    path.relative(path.resolve(dir, run.key), path.resolve(keyFile)) !== ""
  )
    throw new Error(
      "init --append needs the same key as the existing run.json",
    );
  const names = new Set(run?.conditions.map(({ name }) => name.toLowerCase()));
  const relative = (file) =>
    path
      .relative(path.resolve(dir), path.resolve(file))
      .split(path.sep)
      .join("/");
  const conditions = [];
  for (const spec of specs) {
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
    conditions.push({
      name,
      shot: relative(shot),
      answers: `answers/${name}`,
    });
  }
  for (const { answers } of conditions) {
    const folder = path.join(dir, answers);
    await mkdir(folder, { recursive: true });
    if ((await readdir(folder)).length !== 0)
      throw new Error(`Answers folder is in use: ${folder}`);
  }
  if (run) {
    run.conditions.push(...conditions);
    const staging = await mkdtemp(path.join(dir, ".score-"));
    try {
      const replacement = path.join(staging, "run.json");
      await writeFile(replacement, JSON.stringify(run, null, 2) + "\n");
      await rename(replacement, file);
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  } else {
    await writeFile(
      file,
      JSON.stringify({ key: relative(keyFile), conditions }, null, 2) + "\n",
      {
        flag: "wx",
      },
    ).catch((error) => {
      if (error.code === "EEXIST") throw exists;
      throw error;
    });
  }
  console.log(file);
  process.exit(0);
}
if (runFile === undefined || out === undefined) {
  console.error("usage: node score.mjs <run.json> <out dir>");
  process.exit(2);
}
const base = path.dirname(runFile);
const run = JSON.parse(await readFile(runFile, "utf8"));
const key = JSON.parse(await readFile(path.resolve(base, run.key), "utf8"));

/** Edit distance, for the codes read back. */
function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const kept = row[j];
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        previous + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      previous = kept;
    }
  }
  return row[b.length];
}

/** Fleiss' kappa for items each rated by the same number of readers. */
function fleiss(items) {
  const rated = items.filter((answers) => answers.length > 1);
  if (rated.length === 0) return null;
  const n = rated[0].length;
  const totals = new Map();
  let agreement = 0;
  for (const answers of rated) {
    const counts = new Map();
    for (const answer of answers) {
      counts.set(answer, (counts.get(answer) ?? 0) + 1);
      totals.set(answer, (totals.get(answer) ?? 0) + 1);
    }
    let pairs = 0;
    for (const count of counts.values()) pairs += count * (count - 1);
    agreement += pairs / (n * (n - 1));
  }
  const observed = agreement / rated.length;
  let expected = 0;
  for (const count of totals.values()) {
    expected += (count / (rated.length * n)) ** 2;
  }
  return expected === 1 ? 1 : (observed - expected) / (1 - expected);
}

/** The answer a reader gave for a slot: a sheet number and how sure. */
function answerAt(lineAnswer, slot) {
  const item = lineAnswer?.symbols?.[slot];
  const value = Array.isArray(item) ? { n: item[0], sure: item[1] } : item;
  return {
    n: Number.isSafeInteger(value?.n) && value.n >= 0 ? value.n : null,
    sure:
      Number.isInteger(value?.sure) && value.sure >= 1 && value.sure <= 5
        ? value.sure
        : null,
  };
}

function tally(groups, fields, right, all) {
  const name = JSON.stringify(fields);
  if (!groups.has(name))
    groups.set(name, { fields, right: 0, all: 0, slots: 0 });
  const result = groups.get(name);
  result.right += right;
  result.all += all;
  result.slots++;
}

const rows = [];
const itemCounts = [];
const conditionSummaries = [];
for (const condition of run.conditions) {
  const shot = JSON.parse(
    await readFile(path.resolve(base, `${condition.shot}.json`), "utf8"),
  );
  const answerDir = path.resolve(base, condition.answers);
  const readerFiles = (await readdir(answerDir))
    .filter((file) => file.endsWith(".json"))
    .sort();
  const readers = [];
  for (const file of readerFiles) {
    readers.push({
      name: file.slice(0, -5),
      answers: JSON.parse(await readFile(path.join(answerDir, file), "utf8")),
    });
  }
  const summary = {
    name: condition.name,
    notes: condition.notes ?? "",
    readers: readers.length,
    byReader: readers.map(({ name }) => ({
      name,
      right: 0,
      all: 0,
      miscounted: 0,
    })),
    miscounted: 0,
    symbols: { right: 0, all: 0 },
    control: { right: 0, all: 0 },
    codes: { right: 0, all: 0 },
    sets: new Map(),
    unique: new Map(),
    absent: new Map(),
    clear: new Map(),
    repeated: new Map(),
    agreement: new Map(),
    unshownControls: new Map(),
  };
  const repeats = new Map();
  for (const line of shot.lines) {
    if (line.type === "run") continue;
    const label = line.label;
    const setName = line.set ?? label;
    const set = key.sets[setName];
    if (!set && (!key.control || line.symbols.length > 0)) {
      throw new Error(`No scoring key for line ${label}`);
    }
    if (set?.clearControl)
      summary.unshownControls.set(setName, set.clearControl);
    const { line: truthIds, sheet } = set ?? key.control;
    const numberOf = Object.fromEntries(
      Object.entries(sheet).map(([number, id]) => [id, Number(number)]),
    );
    // The code, as a control of the reader's eyes on letters and digits.
    if (line.code !== undefined) {
      for (const reader of readers) {
        const read = String(reader.answers[label]?.code ?? "");
        const truth = line.code.text;
        summary.codes.all += truth.length;
        summary.codes.right += Math.max(
          0,
          truth.length - distance(read.toLowerCase(), truth.toLowerCase()),
        );
      }
    }
    const items = set === undefined ? line.characters : line.symbols;
    const scoring = readers.map((reader, i) => {
      const provided = reader.answers[label]?.symbols;
      const actual = Array.isArray(provided) ? provided.length : 0;
      if (actual === items.length) return true;
      itemCounts.push([
        condition.name,
        reader.name,
        label,
        items.length,
        actual,
        actual > items.length ? "more" : "fewer",
      ]);
      summary.miscounted++;
      summary.byReader[i].miscounted++;
      return false;
    });
    const miscounted = scoring.filter((score) => !score).length;
    const setGroups = new Set();
    for (const [slot, measured] of items.entries()) {
      const truthId = measured.id ?? truthIds[slot];
      const absent = set?.symbols[truthId]?.absent === true;
      const clear = truthId === set?.clearControl && truthId !== undefined;
      const truth = absent ? 0 : numberOf[truthId];
      if (truth === undefined)
        throw new Error(`No candidate for ${truthId} on line ${label}`);
      const byReader = readers.map((reader, i) =>
        scoring[i] ? answerAt(reader.answers[label], slot) : null,
      );
      const answers = byReader.filter((answer) => answer !== null);
      const right = answers.filter(({ n }) => n === truth).length;
      const ratings = summary.agreement.get(set ? setName : "Font") ?? [];
      if (
        answers.length === readers.length &&
        answers.every(({ n }) => n !== null)
      )
        ratings.push(answers.map(({ n }) => n));
      summary.agreement.set(set ? setName : "Font", ratings);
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
          for (const [i, answer] of byReader.entries()) {
            if (answer === null) continue;
            summary.byReader[i].all++;
            if (answer.n === truth) summary.byReader[i].right++;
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
      const kind =
        set === undefined
          ? "control"
          : (set.symbols[truthId]?.kind ?? set.kind);
      const source = set?.symbols[truthId];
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
                : `sheet:${source.sheet}`)),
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
          answers.reduce((sum, { sure }) => sum + sure, 0) /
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
            : measured.median / line.code.median,
        coverage: measured.coverage,
        faint: measured.faint,
        contrast: measured.contrast,
        holes: measured.holes?.length ?? measured.holes,
        sourceHoles: measured.source?.holes ?? null,
        expectedHole: measured.expected?.smallestHole ?? null,
      });
    }
    for (const group of setGroups) {
      const row = summary.sets.get(group);
      row.miscounted = (row.miscounted ?? 0) + miscounted;
    }
  }
  for (const {
    fields: [setName],
  } of summary.clear.values())
    summary.unshownControls.delete(setName);
  conditionSummaries.push(summary);
}

await mkdir(out, { recursive: true });
const columns = [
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
const cell = (value) =>
  value === null || value === undefined
    ? ""
    : typeof value === "number" && !Number.isInteger(value)
      ? value.toFixed(2)
      : String(value);
const tsv = [
  columns.join("\t"),
  ...rows.map((row) => columns.map((c) => cell(row[c])).join("\t")),
];
await writeFile(path.join(out, "slots.tsv"), `${tsv.join("\n")}\n`);

// Which measurements tell misread symbols from read ones: for each, the
// chance that a misread symbol's value is below a read one's (an AUC; 0.5
// says nothing, near 1 says misread symbols measure low, near 0 high).
const symbolRows = rows.filter((row) => row.role === "symbol");
const measures = [
  "inkHeight",
  "perCap",
  "thinnest",
  "expectedThinnest",
  "median",
  "weight",
  "coverage",
  "faint",
  "contrast",
  "expectedHole",
];
const predictors = measures.map((measure) => {
  const read = [];
  const misread = [];
  for (const row of symbolRows) {
    const value = row[measure];
    if (value === null || value === undefined || Number.isNaN(value)) continue;
    for (const [right] of row.sureRight) (right ? read : misread).push(value);
  }
  let below = 0;
  for (const a of misread) {
    for (const b of read) below += a < b ? 1 : a === b ? 0.5 : 0;
  }
  const mean = (list) =>
    list.length === 0 ? null : list.reduce((s, v) => s + v, 0) / list.length;
  return {
    measure,
    auc:
      read.length === 0 || misread.length === 0
        ? null
        : below / (read.length * misread.length),
    read: mean(read),
    misread: mean(misread),
    answers: read.length + misread.length,
  };
});

// Sureness against being right: a reader that is sure and wrong is worse
// than one that says it cannot tell.
const calibration = [1, 2, 3, 4, 5].map((sure) => {
  let right = 0;
  let all = 0;
  for (const row of symbolRows) {
    for (const [ok, given] of row.sureRight) {
      if (Math.round(given) !== sure) continue;
      all++;
      if (ok) right++;
    }
  }
  return { sure, right, all };
});

const tableRow = (cells) => "| " + cells.join(" | ") + " |";
const table = (header, rows) => [
  tableRow(header),
  tableRow(header.map(() => "---")),
  ...rows.map(tableRow),
  "",
];
const count = ({ right, all }) => String(right) + "/" + String(all);
const groupHeader = ["Condition", "Set", "Method", "Drawn size"];
function groups(title, key, extra, result, sightings = "Slots") {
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
const lines = [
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
  "## Descriptive only",
  "",
  "### Reader agreement",
  "",
  ...table(
    ["Condition", "Sheet", "Kappa", "Unanimous", "Rated slots"],
    conditionSummaries.flatMap((summary) =>
      Array.from(summary.agreement, ([sheet, answers]) => {
        const rated = answers.filter((item) => item.length > 1);
        return [
          summary.name,
          sheet,
          fleiss(rated)?.toFixed(2) ?? "–",
          rated.filter((item) => item.every((n) => n === item[0])).length,
          rated.length,
        ];
      }),
    ),
  ),
  "### What the measurements predict",
  "",
  "AUC is the chance that a misread answer's symbol measures lower than a",
  "read one's, with ties counting half. Near 1, misread symbols measure low.",
  "Near 0, they measure high. At 0.5, the groups are tied on average.",
  "",
  tableRow([
    "Measure",
    "AUC",
    "Mean when read",
    "Mean when misread",
    "Answers",
  ]),
  tableRow(["---", "---", "---", "---", "---"]),
  ...predictors.map((p) =>
    tableRow([
      p.measure,
      p.auc === null ? "–" : p.auc.toFixed(2),
      cell(p.read),
      cell(p.misread),
      String(p.answers),
    ]),
  ),
  "",
];
await writeFile(path.join(out, "summary.md"), lines.join("\n"));
console.log(lines.slice(0, lines.indexOf("## Items counted")).join("\n"));
