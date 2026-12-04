// Scores blind readers against the key, joins what they read with what the
// pixels measured, and writes the result. Plain Node.js, on the host or in
// a session.
//
//   node score.mjs <run.json> <out dir>
//
// run.json names the key and the conditions (see ../README.md):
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
// Both name the examples' files, from the key: keep them private.

import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const [runFile, out] = process.argv.slice(2);
if (runFile === undefined || out === undefined) {
  console.error("usage: node score.mjs <run.json> <out dir>");
  process.exit(2);
}
const base = path.dirname(runFile);
const run = JSON.parse(await readFile(runFile, "utf8"));
const key = JSON.parse(await readFile(path.join(base, run.key), "utf8"));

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
  if (item === undefined || item === null) return { n: 0, sure: 0 };
  if (Array.isArray(item)) return { n: Number(item[0]), sure: Number(item[1]) };
  return { n: Number(item.n ?? 0), sure: Number(item.sure ?? 0) };
}

const percent = (part, whole) =>
  whole === 0 ? "–" : `${String(Math.round((100 * part) / whole))}%`;

const rows = [];
const conditionSummaries = [];
for (const condition of run.conditions) {
  const shot = JSON.parse(
    await readFile(path.join(base, `${condition.shot}.json`), "utf8"),
  );
  const answerDir = path.join(base, condition.answers);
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
    symbols: { right: 0, all: 0 },
    control: { right: 0, all: 0 },
    codes: { right: 0, all: 0 },
    sets: {},
    copies: {},
    agreement: [],
  };
  for (const line of shot.lines) {
    const label = line.label;
    const setName = line.set ?? label;
    const set = key.sets[setName];
    if (!set && (!key.control || line.symbols.length > 0)) {
      throw new Error(`No scoring key for line ${label}`);
    }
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
    for (const [slot, measured] of items.entries()) {
      const truthId = measured.id ?? truthIds[slot];
      const truth = numberOf[truthId];
      if (truth === undefined)
        throw new Error(`No candidate for ${truthId} on line ${label}`);
      const answers = readers.map((reader) =>
        answerAt(reader.answers[label], slot),
      );
      const right = answers.filter(({ n }) => n === truth).length;
      summary.agreement.push(answers.map(({ n }) => n));
      if (set === undefined) {
        summary.control.right += right;
        summary.control.all += answers.length;
      } else {
        summary.symbols.right += right;
        summary.symbols.all += answers.length;
        summary.sets[setName] ??= { right: 0, all: 0 };
        summary.sets[setName].right += right;
        summary.sets[setName].all += answers.length;
        if (measured.method) {
          const group = `${measured.method} ${measured.size}`;
          summary.copies[group] ??= { right: 0, all: 0 };
          summary.copies[group].right += right;
          summary.copies[group].all += answers.length;
        }
      }
      const taken = answers.map(({ n }) =>
        n === truth
          ? "="
          : n === 0
            ? "none"
            : `${String(n)}:${sheet[n] ?? "?"}`,
      );
      const kind =
        set === undefined
          ? "control"
          : (set.symbols[truthId]?.kind ?? set.kind);
      rows.push({
        condition: condition.name,
        line: label,
        slot: slot + 1,
        id: truthId,
        symbol: measured.name,
        method: measured.method,
        size: measured.size,
        file: set === undefined ? truthId : set.symbols[truthId]?.file,
        kind,
        truth,
        right,
        readers: answers.length,
        taken: taken.join(" "),
        sure: (
          answers.reduce((sum, { sure }) => sum + sure, 0) /
          Math.max(1, answers.length)
        ).toFixed(1),
        sureRight: answers.map(({ n, sure }) => [n === truth, sure]),
        inkHeight: measured.inkHeight,
        perX: measured.inkHeight / line.xHeight,
        perCap: measured.inkHeight / line.capHeight,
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
  }
  summary.kappa = fleiss(summary.agreement);
  summary.unanimous = summary.agreement.filter(
    (answers) => answers.length > 1 && answers.every((n) => n === answers[0]),
  ).length;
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
  "right",
  "readers",
  "taken",
  "sure",
  "inkHeight",
  "perX",
  "perCap",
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
const symbolRows = rows.filter((row) => row.kind !== "control");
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

const labels = Object.keys(key.sets);
/** A Markdown table row of these cells. */
const tableRow = (cells) => `| ${cells.join(" | ")} |`;
const header = [
  "Condition",
  "Readers",
  "Symbols",
  ...labels,
  "Control script",
  "Codes",
  "Kappa",
  "Unanimous",
  "Notes",
];
const lines = [
  "# Reading results",
  "",
  "Private: names the examples' files. Each cell is answers right of answers",
  "given, over all readers.",
  "",
  "## By condition",
  "",
  tableRow(header),
  tableRow(header.map(() => "---")),
  ...conditionSummaries.map((s) =>
    tableRow([
      s.name,
      String(s.readers),
      percent(s.symbols.right, s.symbols.all),
      ...labels.map((l) =>
        s.sets[l] ? percent(s.sets[l].right, s.sets[l].all) : "–",
      ),
      percent(s.control.right, s.control.all),
      percent(s.codes.right, s.codes.all),
      s.kappa === null ? "–" : s.kappa.toFixed(2),
      `${String(s.unanimous)}/${String(s.agreement.length)}`,
      s.notes,
    ]),
  ),
  "",
  ...(conditionSummaries.some((s) => Object.keys(s.copies).length)
    ? [
        "## By copy method and drawn size",
        "",
        tableRow(["Condition", "Copy", "Right", "Answers"]),
        tableRow(["---", "---", "---", "---"]),
        ...conditionSummaries.flatMap((s) =>
          Object.entries(s.copies).map(([group, copy]) =>
            tableRow([
              s.name,
              group,
              percent(copy.right, copy.all),
              String(copy.all),
            ]),
          ),
        ),
        "",
      ]
    : []),
  "## Sets",
  "",
  ...labels.map((l) => `- **${l}**: ${key.sets[l].kind}`),
  "",
  "## What the measurements predict",
  "",
  "AUC: the chance that a misread answer's symbol measures lower than a read",
  "one's. 0.5 predicts nothing; near 1, misread symbols measure low; near 0,",
  "high.",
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
  "## Sureness",
  "",
  tableRow(["Sure (1–5)", "Right", "Answers"]),
  tableRow(["---", "---", "---"]),
  ...calibration.map((c) =>
    tableRow([String(c.sure), percent(c.right, c.all), String(c.all)]),
  ),
  "",
];
await writeFile(path.join(out, "summary.md"), lines.join("\n"));
console.log(lines.slice(6, 9 + conditionSummaries.length).join("\n"));
