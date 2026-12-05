import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseJson } from "../../hand-copy/support/json.ts";
import {
  newConditions,
  parseAnswers,
  parseRun,
  parseScoreKey,
  parseShot,
} from "../../hand-copy/support/score-input.ts";
import { scoreReading } from "../../hand-copy/support/score.ts";

const key = parseScoreKey(
  {
    sets: {
      A: {
        kind: "drawn",
        symbols: {
          A1: { file: "arc.png" },
          A2: { sheet: 7 },
          A3: { absent: true },
          A4: {},
        },
        sheet: { 1: "A1", 2: "A2", 3: "A4" },
        line: ["A1", "A2", "A3", "A4", "A1"],
        clearControl: "A4",
      },
    },
    control: { sheet: { 1: "ᐁ", 2: "ᐃ" }, line: ["ᐁ"] },
  },
  "key.json",
);

const measure = { inkHeight: 8, median: 1, method: "hand", size: "letter" };
const line = {
  label: "A",
  xHeight: 8,
  capHeight: 10,
  characters: [],
  code: { text: "Q1", median: 2 },
};
const fontLine = {
  label: "B",
  xHeight: 8,
  capHeight: 10,
  characters: [{ character: "ᐁ", inkHeight: 8 }],
  symbols: [],
};
const shot = parseShot(
  {
    lines: [
      {
        ...line,
        symbols: [
          { ...measure, name: "arc", id: "A1" },
          { ...measure, name: "square" }, // older captures take identity from the key's line
          { ...measure, name: "absent", id: "A3" },
          { ...measure, name: "clear", id: "A4" },
          { ...measure, name: "arc", id: "A1" },
        ],
      },
      fontLine,
      { type: "run", label: "C" },
    ],
  },
  "shot.json",
);

function reader(name: string, numbers: number[], font = 1, code = "q1") {
  return {
    name,
    answers: parseAnswers(
      {
        A: { code, symbols: numbers.map((n) => ({ n, sure: 4 })) },
        B: { symbols: [[font, 5]] },
      },
      `${name}.json`,
    ),
  };
}

const condition = { name: "base", shot: "shot", answers: "answers" };

function slots(tsv: string) {
  const [header, ...lines] = tsv.trimEnd().split("\n");
  const columns = header?.split("\t") ?? [];
  return lines.map((row) => {
    const cells = row.split("\t");
    return Object.fromEntries(
      columns.map((column, i) => [column, cells[i] ?? ""]),
    );
  });
}

describe("scoreReading", () => {
  it("ends the summary after sureness while retaining slot measurements and repeated copies", () => {
    const right = reader("right", [1, 2, 0, 3, 1]);
    const wrong = reader("wrong", [1, 1, 0, 3, 2]);
    const result = scoreReading(key, [
      { condition, shot, readers: [right, wrong] },
    ]);
    expect(result.summary).not.toMatch(
      /Descriptive only|Reader agreement|Kappa|AUC|What the measurements predict/,
    );
    expect(result.summary).toContain(
      "| base | A | hand | letter | A1 | arc | 1 | 1 | 2 |",
    );
    expect(
      result.summary.endsWith(
        [
          "## Sureness",
          "",
          "| Sure (1–5) | Right | Answers |",
          "| --- | --- | --- |",
          "| 1 | 0 | 0 |",
          "| 2 | 0 | 0 |",
          "| 3 | 0 | 0 |",
          "| 4 | 4 | 6 |",
          "| 5 | 0 | 0 |",
          "",
          "",
        ].join("\n"),
      ),
    ).toBe(true);
    expect(slots(result.slots)[0]).toMatchObject({
      inkHeight: "8",
      perX: "1",
      perCap: "0.80",
      median: "1",
      taken: "= =",
    });
  });

  it("names symbol and distractor candidates that reuse the same filename or sheet number", () => {
    const duplicate = parseScoreKey(
      {
        sets: {
          A: {
            sheet: {
              1: "A1",
              2: "A2",
              3: "distractor:mark.png",
              4: "distractor:sheet:7",
            },
            symbols: { A1: { file: "sub/../mark.png" }, A2: { sheet: 7 } },
            line: [],
          },
        },
      },
      "key.json",
    );
    expect(() => scoreReading(duplicate, [])).toThrow(
      'Duplicate candidates on set A: file "mark.png" (#1 A1, #3 distractor:mark.png); sheet number 7 (#2 A2, #4 distractor:sheet:7)',
    );
  });

  it("refuses two ordinary candidates from the same source but allows reuse across sheets", () => {
    const sameSource = { file: "mark.png" };
    const separateSheets = parseScoreKey(
      {
        sets: {
          A: {
            sheet: { 1: "A1" },
            symbols: { A1: sameSource, A2: { ...sameSource, absent: true } },
            line: [],
          },
          B: { sheet: { 1: "B1" }, symbols: { B1: sameSource }, line: [] },
        },
      },
      "key.json",
    );
    expect(() => scoreReading(separateSheets, [])).not.toThrow();
    const duplicate = parseScoreKey(
      {
        sets: {
          A: {
            sheet: { 1: "A1", 2: "A2" },
            symbols: { A1: sameSource, A2: sameSource },
            line: [],
          },
        },
      },
      "key.json",
    );
    expect(() => scoreReading(duplicate, [])).toThrow(
      'file "mark.png" (#1 A1, #2 A2)',
    );
  });

  it("names duplicate font characters and their candidate numbers", () => {
    const duplicate = parseScoreKey(
      {
        sets: {},
        control: { sheet: { 1: "ᐁ", 2: "ᐃ", 3: "ᐁ", 4: "ᐃ" } },
      },
      "key.json",
    );
    expect(() => scoreReading(duplicate, [])).toThrow(
      'Duplicate candidates on font control: character "ᐁ" (#1 ᐁ, #3 ᐁ); character "ᐃ" (#2 ᐃ, #4 ᐃ)',
    );
  });

  it("uses the captured font characters when their order differs from the key", () => {
    const reordered = parseShot(
      {
        lines: [
          {
            ...fontLine,
            characters: [
              { character: "ᐃ", inkHeight: 8 },
              { character: "ᐁ", inkHeight: 8 },
            ],
          },
        ],
      },
      "shot.json",
    );
    const fontKey = parseScoreKey(
      { sets: {}, control: { sheet: { 1: "ᐁ", 2: "ᐃ" }, line: ["ᐁ", "ᐃ"] } },
      "key.json",
    );
    const answers = parseAnswers(
      {
        B: {
          symbols: [
            [2, 5],
            [1, 5],
          ],
        },
      },
      "reader.json",
    );
    const result = scoreReading(fontKey, [
      { condition, shot: reordered, readers: [{ name: "perfect", answers }] },
    ]);
    expect(result.summary).toContain("| base | 1 | 0/0 | 0 | 2/2 | 0/0 |");
    expect(slots(result.slots)).toMatchObject([
      { id: "ᐃ", file: "ᐃ", truth: "2", taken: "=" },
      { id: "ᐁ", file: "ᐁ", truth: "1", taken: "=" },
    ]);
  });

  it("names the captured character and slot when the font sheet has no such candidate", () => {
    const captured = parseShot(
      {
        lines: [
          {
            ...fontLine,
            characters: [
              { character: "ᐁ", inkHeight: 8 },
              { character: "ᐅ", inkHeight: 8 },
            ],
          },
        ],
      },
      "shot.json",
    );
    expect(() =>
      scoreReading(key, [{ condition, shot: captured, readers: [] }]),
    ).toThrow('No candidate for captured character "ᐅ" on line B, slot 2');
  });

  it("counts right and wrong placements, controls, and totals by condition, set and reader", () => {
    const right = reader("right", [1, 2, 0, 3, 1]);
    const wrong = reader("wrong", [1, 1, 2, 3, 2], 0, "q2");
    const result = scoreReading(key, [
      { condition, shot, readers: [right, wrong] },
      {
        condition: { ...condition, name: "larger", notes: "larger text" },
        shot,
        readers: [right],
      },
    ]);
    expect(result.summary).toContain("| base | 2 | 4/6 | 0 | 1/2 | 3/4 |");
    expect(result.summary).toContain(
      "| larger | 1 | 3/3 | 0 | 1/1 | 2/2 | larger text |",
    );
    expect(result.summary).toContain("| base | right | 3/3 | 0 |");
    expect(result.summary).toContain("| base | wrong | 1/3 | 0 |");
    expect(result.summary).toContain(
      "| base | A | hand | letter | 3 | 4 | 6 | 0 |",
    );
    expect(result.summary).toContain(
      "| base | A | hand | letter | A3 | 1 | 1 | 2 |",
    );
    expect(result.summary).toContain(
      "| base | A | hand | letter | A4 | 1 | 2 | 2 | Pass |",
    );
    expect(result.summary).toContain(
      "| base | A | hand | letter | A1 | arc | 1 | 1 | 2 |",
    );
    expect(slots(result.slots).slice(0, 6)).toMatchObject([
      {
        id: "A1",
        truth: "1",
        taken: "= =",
        right: "2",
        file: "arc.png",
        perCap: "0.80",
        weight: "0.50",
      },
      { id: "A2", truth: "2", taken: "= 1:A1", right: "1", file: "sheet:7" },
      { id: "A3", truth: "0", taken: "= 2:A2", role: "absent" },
      { id: "A4", truth: "3", taken: "= =", role: "clear control" },
      { id: "A1", truth: "1", taken: "= 2:A2", right: "1" },
      { id: "ᐁ", truth: "1", taken: "= none", role: "font control" },
    ]);
  });

  it("excludes overcounts and undercounts from positional totals for that reader and line", () => {
    const { summary, slots: tsv } = scoreReading(key, [
      {
        condition,
        shot,
        readers: [
          reader("right", [1, 2, 0, 3, 1]),
          reader("short", [1, 2, 0, 3]),
          reader("long", [1, 2, 0, 3, 1, 1]),
        ],
      },
    ]);
    expect(summary).toContain("| base | 3 | 3/3 | 2 | 3/3 | 6/6 |");
    expect(summary).toContain("| base | short | A | 5 | 4 | fewer |");
    expect(summary).toContain("| base | long | A | 5 | 6 | more |");
    expect(summary).toContain("| base | short | 0/0 | 1 |");
    expect(summary).toContain("| base | long | 0/0 | 1 |");
    expect(summary).toContain("| base | A | hand | letter | 3 | 3 | 3 | 2 |");
    expect(slots(tsv)[0]).toMatchObject({
      readers: "1",
      taken: "= miscounted miscounted",
    });
  });

  it("counts invalid slot answers as missing, rather than as an answer of zero", () => {
    const answers = parseAnswers(
      {
        A: { symbols: [null, { n: "2" }, [-1, 9], [3, 5], { n: 1, sure: 4 }] },
      },
      "broken.json",
    );
    const { slots: tsv } = scoreReading(key, [
      { condition, shot, readers: [{ name: "broken", answers }] },
    ]);
    expect(slots(tsv).slice(0, 5)).toMatchObject([
      { taken: "missing", right: "0", readers: "1" },
      { taken: "missing", right: "0", readers: "1" },
      { taken: "missing", right: "0", readers: "1", role: "absent" },
      { taken: "=", sure: "5.0" },
      { taken: "=", sure: "4.0" },
    ]);
  });
});

describe("score inputs", () => {
  it("takes a line keyed as the brief lists it, and refuses it twice", () => {
    const line = { code: "K4T9", symbols: [{ n: 1, sure: 5 }] };
    expect([...parseAnswers({ "Line A": line, b: line }, "a.json")]).toEqual([
      ["A", { code: "K4T9", symbols: [{ n: 1, sure: 5 }] }],
      ["b", { code: "K4T9", symbols: [{ n: 1, sure: 5 }] }],
    ]);
    expect(() => parseAnswers({ A: line, "line A": line }, "a.json")).toThrow(
      "a.json answers line A twice",
    );
  });

  it("names the malformed JSON or answer file and line", () => {
    expect(() => parseJson("{", "broken.json")).toThrow(
      "broken.json is not JSON",
    );
    expect(() => parseAnswers([], "broken.json")).toThrow(
      "broken.json must hold an object of line answers",
    );
    expect(() => parseAnswers({ A: 7 }, "broken.json")).toThrow(
      "broken.json has an invalid answer for line A",
    );
    expect(() => parseAnswers({ A: { code: {} } }, "broken.json")).toThrow(
      "broken.json has an invalid answer for line A",
    );
  });

  it("rejects malformed candidate numbers and measurements", () => {
    expect(() =>
      parseScoreKey(
        { sets: {}, control: { line: ["x"], sheet: { 0: "x" } } },
        "key.json",
      ),
    ).toThrow("key.json");
    expect(() =>
      parseShot(
        { lines: [{ ...line, symbols: [{ inkHeight: "8" }] }] },
        "shot.json",
      ),
    ).toThrow("shot.json has invalid capture measurements on line A");
  });

  it("parses condition paths and rejects malformed or repeated names, including on append", () => {
    const dir = path.resolve("readers");
    const shot = path.resolve("shots", "x");
    expect(newConditions([`One=${shot}`], dir)).toEqual([
      { name: "One", shot: "../shots/x", answers: "answers/One" },
    ]);
    const run = parseRun(
      { key: "../key.json", conditions: [condition], extra: "kept" },
      "run.json",
    );
    expect(run).toHaveProperty("extra", "kept");
    expect(() => newConditions(["BASE=x"], dir, run)).toThrow(
      "Invalid or repeated --condition: BASE=x",
    );
    expect(() => newConditions(["bad/name=x"], dir)).toThrow(
      "Invalid or repeated --condition: bad/name=x",
    );
    expect(() => newConditions(["name="], dir)).toThrow(
      "Invalid or repeated --condition: name=",
    );
    expect(() =>
      parseRun({ key: "key", conditions: [{ name: "base" }] }, "run.json"),
    ).toThrow("run.json must name a key");
  });
});
