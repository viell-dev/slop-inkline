import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  boxesFromGuides,
  checkBoxes,
  checkSets,
  fontFamilies,
  keyControl,
  keySet,
  lineSlots,
  parsePlan,
  parseSample,
  parseSheetIndex,
  placePicture,
  plannedSizes,
  resolveSets,
  sheetOrder,
  shuffle,
  similarEntries,
  similarTable,
  type NamesReader,
  type Plan,
  type ResolvedSet,
} from "../../hand-copy/support/prepare.ts";
import { mulberry32 } from "../../hand-copy/support/random.ts";

const planFile = path.resolve("runs", "plan.json");

/** Sheet number n is the file n.png, as an index would give it. */
const numbered: NamesReader = (file) =>
  Promise.resolve(
    new Map(
      Array.from({ length: 60 }, (_, i) => [i + 1, `${String(i + 1)}.png`]),
    ),
  );

function set(name: string, symbols: number[], distractors: number[]) {
  return {
    name,
    folder: ".",
    kind: "marks",
    symbols: [
      ...symbols.map((sheet) => ({ sheet })),
      { sheet: 23, absent: true },
      { sheet: 9 },
    ],
    clearControl: symbols.length + 2,
    distractors: distractors.map((sheet) => ({ sheet })),
    line: { count: 8, seed: 7, include: [symbols.length + 1] },
  };
}

/** A plan whose key the .mjs tool gave before the conversion. */
const recorded = {
  examples: "/examples",
  sizes: { letter: { top: 0.25, bottom: 0.75 } },
  sets: [
    set("A", [41, 42], [38, 39, 40]),
    set("B", [14, 15], [13, 29]),
    set("C", [52, 56], [54, 55]),
  ],
  control: { characters: "ᐁᐃᐅᐊᐯᐱ", line: "ᐱᐁᐊᐅ" },
};

async function prepared(value: unknown) {
  const plan = parsePlan(value, "plan.json");
  const sets = await resolveSets(plan, planFile, numbered);
  checkSets(sets);
  return { plan, sets };
}

function key(plan: Plan, sets: readonly ResolvedSet[]) {
  const seed = plan.seed ?? 1;
  const random = mulberry32(seed);
  const slots = sets.map((entry) => lineSlots(entry, seed));
  const out = Object.fromEntries(
    sets.map((entry, at) => {
      const { entries, order } = sheetOrder(entry, random);
      return [entry.name, keySet(entry, entries, order, slots[at] ?? [])];
    }),
  );
  const control = plan.control && keyControl(plan.control, "Some Font", random);
  return { sets: out, control };
}

describe("a prepared key", () => {
  it("gives the sheets, lines, and control that the old tool gave", async () => {
    const { plan, sets } = await prepared(recorded);
    const { sets: keyed, control } = key(plan, sets);
    expect(
      Object.fromEntries(
        Object.entries(keyed).map(([name, entry]) => [
          name,
          [entry.sheet, entry.line, entry.clearControl],
        ]),
      ),
    ).toEqual({
      A: [
        {
          1: "distractor:sheet:39",
          2: "A2",
          3: "distractor:sheet:40",
          4: "A4",
          5: "A1",
          6: "distractor:sheet:38",
        },
        ["A1", "A1", "A4", "A2", "A2", "A2", "A3", "A1"],
        "A4",
      ],
      B: [
        {
          1: "distractor:sheet:29",
          2: "B1",
          3: "distractor:sheet:13",
          4: "B4",
          5: "B2",
        },
        ["B1", "B1", "B4", "B2", "B2", "B2", "B3", "B1"],
        "B4",
      ],
      C: [
        {
          1: "C4",
          2: "C1",
          3: "distractor:sheet:54",
          4: "C2",
          5: "distractor:sheet:55",
        },
        ["C1", "C1", "C4", "C2", "C2", "C2", "C3", "C1"],
        "C4",
      ],
    });
    expect(control).toEqual({
      font: "Some Font",
      sheet: { 1: "ᐱ", 2: "ᐊ", 3: "ᐯ", 4: "ᐁ", 5: "ᐃ", 6: "ᐅ" },
      line: ["ᐱ", "ᐁ", "ᐊ", "ᐅ"],
    });
  });

  it("names symbols by sheet number or file, never by path", async () => {
    const { plan, sets } = await prepared({
      ...recorded,
      sets: [
        {
          name: "A",
          folder: "set",
          symbols: [{ file: "one.png", kind: "own" }, "two.png", { sheet: 3 }],
          distractors: ["four.png", { sheet: 5 }],
          line: [1, 2, 3],
        },
      ],
    });
    const entry = key(plan, sets).sets.A;
    expect(entry?.symbols).toEqual({
      A1: { file: "one.png", kind: "own" },
      A2: { file: "two.png" },
      A3: { sheet: 3 },
    });
    expect(Object.values(entry?.sheet ?? {}).sort()).toEqual([
      "A1",
      "A2",
      "A3",
      "distractor:four.png",
      "distractor:sheet:5",
    ]);
    expect(JSON.stringify(entry)).not.toContain(path.sep + "set");
    expect(sets[0]?.symbols[0]?.source).toBe(
      path.resolve("/examples", "set", "one.png"),
    );
  });

  it("keeps an absent symbol off its sheet and marks it in the key", async () => {
    const { plan, sets } = await prepared(recorded);
    const entry = key(plan, sets).sets.A;
    expect(entry?.symbols.A3).toEqual({
      sheet: 23,
      kind: "marks",
      absent: true,
    });
    expect(Object.values(entry?.sheet ?? {})).not.toContain("A3");
  });
});

describe("parsePlan", () => {
  it("refuses a plan without examples or sets", () => {
    expect(() => parsePlan([], "p.json")).toThrow(
      "p.json must hold a plan with examples, the folder its sets' folders are in",
    );
    expect(() => parsePlan({ examples: "/e" }, "p.json")).toThrow(
      "p.json must list its sets",
    );
  });

  it("refuses fields of the wrong type", () => {
    const plan = { examples: "/e", sets: [] };
    expect(() => parsePlan({ ...plan, seed: 1.5 }, "p")).toThrow(
      "The plan's seed must be a whole number",
    );
    expect(() => parsePlan({ ...plan, ink: "grey" }, "p")).toThrow(
      "The plan's ink must be light or dark",
    );
    expect(() => parsePlan({ ...plan, pictureHeight: 0 }, "p")).toThrow(
      "The plan's pictureHeight must be a positive whole number",
    );
    expect(() => parsePlan({ ...plan, pixelated: "yes" }, "p")).toThrow(
      "The plan's pixelated must be true or false",
    );
    expect(() =>
      parsePlan({ ...plan, control: { characters: "ᐁ" } }, "p"),
    ).toThrow("The plan's control needs characters and a line");
  });

  it("refuses a set without its parts, or with a bad reference", () => {
    const plan = (entry: object) => ({ examples: "/e", sets: [entry] });
    expect(() => parsePlan(plan({ name: 1 }), "p")).toThrow(
      "Invalid or repeated set name 1",
    );
    expect(() => parsePlan(plan({ name: "A", folder: "." }), "p")).toThrow(
      "Set A needs a folder, symbols, and distractors",
    );
    const full = { name: "A", folder: ".", symbols: [], distractors: [] };
    expect(() =>
      parsePlan(plan({ ...full, distractors: [{ sheet: 0 }] }), "p"),
    ).toThrow("Set A needs a filename or a positive sheet number");
    expect(() =>
      parsePlan(plan({ ...full, symbols: [{ file: { sheet: "7" } }] }), "p"),
    ).toThrow("Set A needs a filename or a positive sheet number");
    expect(() => parsePlan(plan({ ...full, clearControl: "2" }), "p")).toThrow(
      "Set A's clearControl must name an on-sheet symbol",
    );
    expect(() => parsePlan(plan({ ...full, line: "1,2" }), "p")).toThrow(
      "Invalid sample count, seed, or required slots",
    );
    expect(() => parsePlan(plan(full), "p")).toThrow(
      "Invalid sample count, seed, or required slots",
    );
  });
});

describe("parseSample", () => {
  const isNumber = (value: unknown): value is number =>
    typeof value === "number";

  it("keeps the count, seed, and required slots", () => {
    expect(parseSample({ count: 3, seed: 2, include: [1] }, isNumber)).toEqual({
      count: 3,
      seed: 2,
      include: [1],
    });
    expect(parseSample({ count: 3 }, isNumber)).toEqual({ count: 3 });
  });

  it("refuses required slots that are not a list of items", () => {
    for (const sample of [
      { count: 3, include: 1 },
      { count: 3, include: ["1"] },
      { count: "3" },
      { count: 3, seed: "1" },
      null,
    ])
      expect(() => parseSample(sample, isNumber)).toThrow(
        "Invalid sample count, seed, or required slots",
      );
  });
});

describe("resolveSets", () => {
  it("reads one mapping per file, from the sheets beside the plan", async () => {
    const asked: [string, string | undefined][] = [];
    const reader: NamesReader = (file, fallback) => {
      asked.push([file, fallback]);
      return numbered(file, fallback);
    };
    await resolveSets(
      parsePlan(
        {
          ...recorded,
          sets: [...recorded.sets, { ...set("D", [1], [2]), names: "n.tsv" }],
        },
        "p",
      ),
      planFile,
      reader,
    );
    const sheets = path.resolve("runs", "sheets");
    expect(asked).toEqual([
      [path.join(sheets, "names.tsv"), path.join(sheets, "index.tsv")],
      [path.resolve("runs", "n.tsv"), undefined],
    ]);
  });

  it("refuses a sheet number with no mapping", async () => {
    const plan = parsePlan({ ...recorded, sets: [set("A", [99], [])] }, "p");
    await expect(resolveSets(plan, planFile, numbered)).rejects.toThrow(
      "Set A has no mapping for sheet number 99",
    );
  });
});

describe("checkSets", () => {
  it("refuses an invalid or repeated set name", async () => {
    for (const names of [["a"], ["A", "A"], ["AB"]])
      await expect(
        prepared({
          ...recorded,
          sets: names.map((name) => set(name, [1], [2])),
        }),
      ).rejects.toThrow(`Invalid or repeated set name ${names.at(-1) ?? ""}`);
  });

  it("refuses an absent symbol that a sheet shows", async () => {
    await expect(
      prepared({
        ...recorded,
        sets: [set("A", [1], [2]), set("B", [23], [3])],
      }),
    ).rejects.toThrow(
      "A2 is marked absent and must be on none of the sets' sheets",
    );
  });
});

describe("duplicate candidates", () => {
  const plain = (symbols: unknown[], distractors: unknown[]) => ({
    ...recorded,
    sets: [
      { name: "A", folder: ".", symbols, distractors, line: [1] },
      set("B", [7], [8]),
    ],
  });

  it("refuses a symbol that is also a distractor", async () => {
    await expect(
      prepared(plain([{ file: "mark.png" }], ["mark.png"])),
    ).rejects.toThrow(
      'Set A shows one picture as more than one candidate: A1 ("mark.png"), distractor 1 ("mark.png")',
    );
  });

  it("refuses two symbols or two distractors of one picture", async () => {
    await expect(
      prepared(plain([{ sheet: 3 }, { sheet: 3 }], [{ sheet: 5 }, "5.png"])),
    ).rejects.toThrow(
      'Set A shows one picture as more than one candidate: A1 (sheet 3), A2 (sheet 3)\nSet A shows one picture as more than one candidate: distractor 1 (sheet 5), distractor 2 ("5.png")',
    );
  });

  it("finds a file and a sheet number of the same picture", async () => {
    await expect(prepared(plain(["6.png"], [{ sheet: 6 }]))).rejects.toThrow(
      'A1 ("6.png"), distractor 1 (sheet 6)',
    );
  });

  it("allows one picture on two sets' sheets, and an absent repeat", async () => {
    await expect(
      prepared(
        plain(
          [
            { sheet: 7 },
            { sheet: 30, absent: true },
            { sheet: 30, absent: true },
          ],
          [],
        ),
      ),
    ).resolves.toBeDefined();
  });

  it("refuses control characters that repeat", () => {
    expect(() =>
      parsePlan(
        { ...recorded, control: { characters: "ᐁᐃᐁᐅᐃ", line: "ᐁ" } },
        "p",
      ),
    ).toThrow("The control's characters repeat ᐁ, ᐃ");
  });

  it("refuses a control line with a character its sheet lacks", () => {
    expect(() =>
      parsePlan(
        { ...recorded, control: { characters: "ᐁᐃ", line: "ᐁᐱᐃᐱᐅ" } },
        "p",
      ),
    ).toThrow("The control line holds ᐱ, ᐅ, which its characters do not");
  });

  it("allows a control line that repeats a character of the sheet", () => {
    expect(
      parsePlan(
        { ...recorded, control: { characters: "ᐁᐃ", line: "ᐁᐁᐃ" } },
        "p",
      ).control?.line,
    ).toEqual(["ᐁ", "ᐁ", "ᐃ"]);
  });
});

describe("lineSlots", () => {
  const symbols = [{ source: "1" }, { source: "2" }, { source: "3" }];

  it("samples every ordinary symbol, the required ones, and the clear control", () => {
    const slots = lineSlots(
      {
        name: "A",
        symbols: [...symbols, { source: "4", absent: true }],
        clearControl: 3,
        line: { count: 7, include: [4] },
      },
      5,
    );
    expect(slots).toHaveLength(7);
    expect(new Set(slots)).toEqual(new Set([1, 2, 3, 4]));
    const ones = slots.filter((slot) => slot === 1).length;
    const twos = slots.filter((slot) => slot === 2).length;
    expect(Math.abs(ones - twos)).toBeLessThanOrEqual(1);
  });

  it("gives the same order for a seed, and the line's own seed first", () => {
    const line = { count: 6 };
    const slots = lineSlots({ name: "A", symbols, line }, 3);
    expect(lineSlots({ name: "A", symbols, line }, 3)).toEqual(slots);
    expect(
      lineSlots({ name: "A", symbols, line: { ...line, seed: 3 } }, 9),
    ).toEqual(slots);
  });

  it("keeps a listed order as it is", () => {
    expect(lineSlots({ name: "A", symbols, line: [3, 1, 3] }, 1)).toEqual([
      3, 1, 3,
    ]);
  });

  it("refuses a count too small for the required slots", () => {
    expect(() =>
      lineSlots({ name: "A", symbols, clearControl: 3, line: { count: 2 } }, 1),
    ).toThrow("Set A needs a count of at least 3 to show every required item");
  });

  it("refuses a clear control that is absent or missing", () => {
    for (const clearControl of [4, 0, 1.5])
      expect(() =>
        lineSlots(
          {
            name: "A",
            symbols: [...symbols, { source: "4", absent: true }],
            clearControl,
            line: [1],
          },
          1,
        ),
      ).toThrow("Set A's clearControl must name an on-sheet symbol");
  });

  it("refuses a listed order with a bad index or no clear control", () => {
    for (const line of [[0], [4], [1.5], ["1"]])
      expect(() => lineSlots({ name: "A", symbols, line }, 1)).toThrow(
        "Invalid slot order or missing clear control in set A",
      );
    expect(() =>
      lineSlots({ name: "A", symbols, clearControl: 2, line: [1] }, 1),
    ).toThrow("Invalid slot order or missing clear control in set A");
  });
});

describe("sheetOrder", () => {
  it("refuses a set with nothing to show", async () => {
    const { sets } = await prepared({
      ...recorded,
      sets: [
        {
          name: "A",
          folder: ".",
          symbols: [{ sheet: 1, absent: true }],
          distractors: [],
          line: [1],
        },
      ],
    });
    const [only] = sets;
    if (!only) throw new Error("No set");
    expect(() => sheetOrder(only, mulberry32(1))).toThrow(
      "Set A needs candidates",
    );
  });
});

describe("shuffle", () => {
  it("keeps every item and leaves the list given as it was", () => {
    const items = [1, 2, 3, 4, 5];
    const order = shuffle(items, mulberry32(4));
    expect([...order].sort()).toEqual(items);
    expect(items).toEqual([1, 2, 3, 4, 5]);
    expect(shuffle(items, mulberry32(4))).toEqual(order);
  });
});

describe("sizes", () => {
  const plan = (fields: object): Plan => ({
    examples: "/e",
    sets: [],
    ...fields,
  });

  it("takes a single box from line, named by suffix", () => {
    const box = { top: 0.2, bottom: 0.8 };
    expect(plannedSizes(plan({ line: box }))).toEqual({ letter: box });
    expect(plannedSizes(plan({ line: box, suffix: "-l" }))).toEqual({
      line: box,
    });
  });

  it("refuses a list that is empty, repeated, or unknown", () => {
    for (const sizes of [[], ["letter", "letter"], ["word"], 3])
      expect(() => plannedSizes(plan({ sizes }))).toThrow(
        "sizes must list letter, line, or both",
      );
  });

  it("measures listed sizes from the font's guides", () => {
    expect(
      boxesFromGuides(
        ["letter", "line"],
        { ascender: 12, cap: 48, baseline: 144, descender: 180 },
        192,
      ),
    ).toEqual({
      letter: { top: 0.25, bottom: 0.75 },
      line: { top: 0.0625, bottom: 0.9375 },
    });
  });

  it("refuses a box out of order or out of the picture", () => {
    for (const sizes of [
      { letter: undefined },
      { letter: { top: 0.5, bottom: 0.5 } },
      { letter: { top: -0.1, bottom: 0.5 } },
      { letter: { top: 0.1, bottom: 1.1 } },
    ])
      expect(() => checkBoxes(sizes)).toThrow(
        "Invalid letter box; expected letter or line with 0 <= top < bottom <= 1",
      );
    expect(() => checkBoxes({ word: { top: 0, bottom: 1 } })).toThrow(
      "Invalid word box",
    );
  });
});

describe("placePicture", () => {
  const box = { top: 0.25, bottom: 0.75 };

  it("scales the ink to the box and centres it across", () => {
    expect(placePicture({ width: 50, height: 100 }, box, 600, "A1")).toEqual({
      width: 300,
      height: 600,
      x: 75,
      y: 150,
      inkWidth: 150,
      inkHeight: 300,
    });
  });

  it("gives a narrow symbol half the height across", () => {
    expect(placePicture({ width: 1, height: 100 }, box, 600, "A1").width).toBe(
      300,
    );
  });

  it("widens the picture past 2.8 heights to keep a wide symbol whole", () => {
    // 1710 px of ink with its margin wants 1830 px: the old cap of 2.8
    // heights, 1680 px, cut 15 px off each side.
    const placement = placePicture({ width: 570, height: 100 }, box, 600, "A1");
    expect(placement).toEqual({
      width: 1800,
      height: 600,
      x: 45,
      y: 150,
      inkWidth: 1710,
      inkHeight: 300,
    });
  });

  it("fits the widest ink the editor takes exactly", () => {
    const placement = placePicture({ width: 6, height: 1 }, box, 600, "A1");
    expect(placement).toMatchObject({ width: 1800, x: 0, inkWidth: 1800 });
  });

  it("refuses ink wider than the editor takes, and names the symbol", () => {
    expect(() =>
      placePicture({ width: 601, height: 100 }, box, 600, "B2-letter"),
    ).toThrow(
      "B2-letter is too wide for the editor: at the height asked its ink is 1803 px wide, and a picture 600 px tall can be at most 1800 px wide. The widest ink that fits is 6.00 times as wide as it is tall.",
    );
  });
});

describe("parseSheetIndex", () => {
  it("reads numbers and files, or numbers alone", () => {
    expect(parseSheetIndex("number\tfile\n01\ta.png\n02\tb.png\n")).toEqual({
      hidden: false,
      entries: [
        { number: "01", file: "a.png" },
        { number: "02", file: "b.png" },
      ],
    });
    expect(parseSheetIndex("number\r\n1\r\n")).toEqual({
      hidden: true,
      entries: [{ number: "1", file: undefined }],
    });
  });

  it("refuses an index without whole sheet numbers", () => {
    for (const text of ["file\na.png\n", "number\tfile\nx\ta.png\n"])
      expect(() => parseSheetIndex(text)).toThrow(
        "Invalid sheet numbers in the index",
      );
  });
});

describe("fontFamilies", () => {
  it("puts Canadian Aboriginal families first, each once", () => {
    expect(
      fontFamilies(
        "Euphemia UCAS\nNoto Sans Canadian Aboriginal,Noto Sans CA\nEuphemia UCAS\n",
      ),
    ).toEqual(["Noto Sans Canadian Aboriginal", "Euphemia UCAS"]);
  });
});

describe("similar", () => {
  const files = ["01.png", "02.png", "03.png"];
  const scores = [
    [
      { score: 1, view: "", mirror: false },
      { score: 0.4, view: "", mirror: false },
      { score: 0.97, view: "mirrored", mirror: true },
    ],
    [
      { score: 0.4, view: "", mirror: false },
      { score: 1, view: "", mirror: false },
      { score: 0.2, view: "", mirror: false },
    ],
    [
      { score: 0.97, view: "mirrored", mirror: true },
      { score: 0.2, view: "", mirror: false },
      { score: 1, view: "", mirror: false },
    ],
  ];

  it("ranks numbers alone from a hidden index", () => {
    const sheet = parseSheetIndex("number\n01\n02\n03\n");
    const entries = similarEntries(files, sheet, true, sheet.entries);
    expect(
      similarTable(entries, scores, { top: 1, hidden: true, sheet: true }),
    ).toEqual([
      "number\tother number\tscore\tview\tmirror",
      "01\t03\t0.97\tmirrored\tmirror",
      "02\t01\t0.40\t\t",
      "03\t01\t0.97\tmirrored\tmirror",
    ]);
  });

  it("ranks files with no index", () => {
    const entries = similarEntries(files, null, true, undefined);
    expect(
      similarTable(entries, scores, { top: 2, hidden: false, sheet: false }),
    ).toEqual([
      "file\tother\tscore\tview\tmirror",
      "01.png\t03.png\t0.97\tmirrored\tmirror",
      "01.png\t02.png\t0.40\t\t",
      "02.png\t01.png\t0.40\t\t",
      "02.png\t03.png\t0.20\t\t",
      "03.png\t01.png\t0.97\tmirrored\tmirror",
      "03.png\t02.png\t0.20\t\t",
    ]);
  });

  it("refuses an index that does not match the folder", () => {
    const sheet = parseSheetIndex("number\tfile\n01\tz.png\n");
    expect(() => similarEntries(files, sheet, false, sheet.entries)).toThrow(
      "Pass the prepared folder with the numbered PNGs, or a source folder with its matching index",
    );
  });
});
