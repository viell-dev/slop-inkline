import { describe, expect, it } from "vitest";
import {
  checkSlots,
  embedRequest,
  embedWidths,
  extraHeight,
  layoutFromKey,
  layoutNames,
  noteText,
  parseColor,
  parseCondition,
  parseLayout,
  parseLayoutKey,
  parseStart,
  partsMessage,
  resolveLayout,
  shootOptions,
  shotClip,
  shotLines,
  shotRegions,
  wrapMessage,
  type Layout,
  type Located,
  type LocatedLine,
  type RegionMeasurement,
} from "../../hand-copy/support/page.ts";
import { parseShot } from "../../hand-copy/support/score-input.ts";

const key = {
  seed: 1,
  sets: {
    A: {
      sheet: { 1: "A2", 2: "distractor:sheet:7", 3: "A1" },
      symbols: { A1: { sheet: 4 }, A2: { file: "secret-name.png" } },
      line: ["A2", "A1", "A2"],
    },
    B: { sheet: { 1: "B1" }, symbols: {}, line: ["B1"] },
    C: { sheet: { 1: "C1" }, symbols: {}, line: ["C1"] },
  },
  control: { font: "F", sheet: { 1: "ᐁ", 2: "ᐃ" }, line: ["ᐃ", "ᐁ"] },
};
const copies = {
  A1: { name: "a1-letter", method: "hand", size: "letter" },
  A2: { name: "A2-letter", method: "make-ink", size: "letter" },
  B1: { name: "b1" },
  C1: { name: "c1" },
};

describe("layoutFromKey", () => {
  it("gives each set a line in the key's order, then the control", () => {
    const layout = layoutFromKey(parseLayoutKey(key, "key.json"), copies);
    expect(layout).toEqual({
      path: "Reading test.md",
      lines: [
        {
          label: "A",
          set: "A",
          code: "N2JZ",
          symbols: [
            { name: "A2-letter", method: "make-ink", size: "letter", id: "A2" },
            { name: "a1-letter", method: "hand", size: "letter", id: "A1" },
            { name: "A2-letter", method: "make-ink", size: "letter", id: "A2" },
          ],
        },
        {
          label: "B",
          set: "B",
          code: "YAMR",
          symbols: [{ name: "b1", id: "B1" }],
        },
        {
          label: "C",
          set: "C",
          code: "FZGH",
          symbols: [{ name: "c1", id: "C1" }],
        },
        { label: "D", code: "6E96", characters: "ᐃᐁ" },
      ],
    });
  });

  it("says nothing of sources, sheets, or answers", () => {
    const text = JSON.stringify(
      layoutFromKey(parseLayoutKey(key, "key.json"), copies),
    );
    for (const secret of ["secret-name", "sheet", "distractor", "png", 'F"'])
      expect(text).not.toContain(secret);
  });

  it("gives other codes for another seed", () => {
    const layout = layoutFromKey(
      parseLayoutKey({ ...key, seed: 2 }, "key.json"),
      copies,
    );
    expect(layout.lines[0]?.code).not.toBe("N2JZ");
    expect(layout.lines[0]?.code).toMatch(/^[2-9A-HJ-NP-Z]{4}$/);
  });

  it("refuses a slot without a saved copy", () => {
    for (const missing of [
      { ...copies, A1: undefined },
      { ...copies, A1: { name: "" } },
      { ...copies, A1: "a1" },
    ])
      expect(() =>
        layoutFromKey(parseLayoutKey(key, "key.json"), missing),
      ).toThrow("Missing saved copy for A1");
  });

  it("refuses a key without set lines", () => {
    for (const bad of [
      {},
      { sets: { A: {} } },
      { sets: { A: { line: [1] } } },
      { sets: {}, control: {} },
      { sets: {}, seed: "1" },
    ])
      expect(() => parseLayoutKey(bad, "key.json")).toThrow(
        "key.json must hold a key with each set's line",
      );
  });

  it("refuses a control with no label left", () => {
    const sets = Object.fromEntries(
      Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ", (label) => [
        label,
        { line: [] },
      ]),
    );
    expect(() =>
      layoutFromKey(
        parseLayoutKey({ sets, control: { line: [] } }, "k"),
        copies,
      ),
    ).toThrow("No line label left for the font control");
  });
});

describe("parseLayout", () => {
  it("keeps every field it is given", () => {
    const layout = parseLayout(
      { path: "N.md", lines: [{ label: "A", note: 1 }], extra: true },
      "l",
    );
    expect(layout).toEqual({
      path: "N.md",
      lines: [{ label: "A", note: 1 }],
      extra: true,
    });
  });

  it("refuses a layout without a path and lines, or with bad fields", () => {
    for (const bad of [
      { lines: [] },
      { path: "N.md" },
      { path: "N.md", lines: [], embedHeight: "96" },
    ])
      expect(() => parseLayout(bad, "l.json")).toThrow(
        "l.json must hold a layout with a path and lines",
      );
    expect(() =>
      parseLayout({ path: "N.md", lines: [{ label: "A", code: 1 }] }, "l"),
    ).toThrow("Line A needs text fields as strings");
    expect(() =>
      parseLayout({ path: "N.md", lines: [{ label: "A", symbols: [3] }] }, "l"),
    ).toThrow("Line A needs text fields as strings");
    expect(() => parseLayout({ path: "N.md", lines: [{}] }, "l")).toThrow(
      "Invalid or repeated line label undefined",
    );
  });
});

describe("resolveLayout", () => {
  const layout = (lines: unknown[]): Layout =>
    parseLayout({ path: "N.md", lines }, "l");
  const slots = [
    { name: "a1", id: "A1" },
    { name: "a2", id: "A2" },
  ];

  it("refuses an invalid or repeated label", () => {
    for (const labels of [["a"], ["A", "A"], ["AB"]])
      expect(() =>
        resolveLayout(layout(labels.map((label) => ({ label })))),
      ).toThrow(`Invalid or repeated line label ${labels.at(-1) ?? ""}`);
  });

  it("samples a line's slots for a seed, the required ones first", () => {
    const sample = { count: 5, seed: 3, include: [slots[1]] };
    const resolved = resolveLayout(
      layout([{ label: "A", symbols: slots, sample }]),
    );
    const line = resolved.lines[0];
    expect(line?.sample).toBeUndefined();
    expect(line?.symbols).toHaveLength(5);
    expect(
      resolveLayout(layout([{ label: "A", symbols: slots, sample }])).lines[0]
        ?.symbols,
    ).toEqual(line?.symbols);
    // The order the .mjs tool gave before the conversion.
    expect(
      line?.symbols?.map((slot) => (typeof slot === "string" ? slot : slot.id)),
    ).toEqual(["A1", "A2", "A1", "A1", "A2"]);
  });

  it("does not change the layout it is given", () => {
    const given = layout([
      { label: "A", symbols: slots, sample: { count: 3 } },
    ]);
    resolveLayout(given);
    expect(given.lines[0]?.sample).toEqual({ count: 3 });
  });

  it("refuses a sample whose required slots are not a list", () => {
    for (const sample of [
      { count: 3, include: { name: "a1", id: "A1" } },
      { count: 3, include: [7] },
      { count: "3" },
      { include: [] },
    ])
      expect(() =>
        resolveLayout(layout([{ label: "A", symbols: slots, sample }])),
      ).toThrow("Invalid sample count, seed, or required slots");
  });

  it("refuses sampled matching lines of bare names", () => {
    expect(() =>
      resolveLayout(
        layout([{ label: "A", symbols: ["a1"], sample: { count: 2 } }]),
      ),
    ).toThrow("Sampled matching line A needs slot objects with IDs");
    expect(
      resolveLayout(
        layout([
          { label: "A", type: "run", symbols: ["a1"], sample: { count: 2 } },
        ]),
      ).lines[0]?.symbols,
    ).toEqual(["a1", "a1"]);
  });

  it("gives a run line its prose, and checks its parts", () => {
    const run = resolveLayout(
      layout([{ label: "A", type: "run", symbols: ["a1"] }]),
    ).lines[0];
    expect(run?.template).toContain("{label}. The caretaker");
    expect(() =>
      resolveLayout(layout([{ label: "A", type: "run", symbols: [] }])),
    ).toThrow("Run line A needs symbols and a {run} placeholder");
    expect(() =>
      resolveLayout(
        layout([{ label: "A", type: "run", symbols: ["a"], template: "x" }]),
      ),
    ).toThrow("Run line A needs symbols and a {run} placeholder");
    expect(() =>
      resolveLayout(
        layout([{ label: "A", type: "run", symbols: ["a"], separator: "-" }]),
      ),
    ).toThrow("Run line A's separator holds spaces only, or nothing");
  });
});

describe("checkSlots", () => {
  const vault = ["a1.ink.png", "a2.ink.png", "a2.ink.png", "Note.md"];

  it("accepts saved names and slots with an ID, method, and size", () => {
    expect(() => {
      checkSlots(
        [
          { label: "A", symbols: ["a1"] },
          {
            label: "B",
            symbols: [{ name: "a1", id: "A1", method: "hand", size: "line" }],
          },
          { label: "C", characters: "ᐁ" },
        ],
        vault,
      );
    }).not.toThrow();
  });

  it("refuses a name with no saved symbol, or two", () => {
    expect(() => {
      checkSlots([{ label: "A", symbols: ["a3"] }], vault);
    }).toThrow("Expected one vault symbol named a3.ink.png");
    expect(() => {
      checkSlots([{ label: "A", symbols: ["a2"] }], vault);
    }).toThrow("Expected one vault symbol named a2.ink.png");
  });

  it("refuses a slot with no ID, or an unknown method or size", () => {
    for (const slot of [
      { name: "a1" },
      { name: "a1", id: "A1", method: "pen" },
      { name: "a1", id: "A1", method: "replay" },
      { name: "a1", id: "A1", size: "word" },
    ])
      expect(() => {
        checkSlots([{ label: "A", symbols: [slot] }], vault);
      }).toThrow("Invalid reading slot for a1.ink.png");
  });
});

describe("noteText", () => {
  it("writes coded lines and font characters with the default text", () => {
    expect(
      noteText(
        {
          lines: [
            {
              label: "A",
              code: "N2JZ",
              symbols: ["a1", { name: "a2", id: "A2" }],
            },
            { label: "B", code: "6E96", characters: "ᐃᐁ" },
          ],
        },
        undefined,
      ),
    ).toBe(
      "A. Code N2JZ reads ![[a1.ink.png]] ![[a2.ink.png]] here.\n\n" +
        "B. Code 6E96 reads ᐃ ᐁ here.",
    );
  });

  it("sizes the embeds alike, or each by its own width", () => {
    const lines = [{ label: "A", code: "C", symbols: ["a1", "a2"] }];
    expect(noteText({ lines }, "64x72")).toBe(
      "A. Code C reads ![[a1.ink.png|64x72]] ![[a2.ink.png|64x72]] here.",
    );
    expect(noteText({ lines }, null, { a1: 50, a2: 61 })).toBe(
      "A. Code C reads ![[a1.ink.png|50]] ![[a2.ink.png|61]] here.",
    );
  });

  it("follows a template, and a run line's own prose and separator", () => {
    expect(
      noteText(
        {
          template: "{label}: {2} then {1} ({code})",
          lines: [{ label: "A", code: "C", symbols: ["a1", "a2"] }],
        },
        undefined,
      ),
    ).toBe("A: ![[a2.ink.png]] then ![[a1.ink.png]] (C)");
    expect(
      noteText(
        {
          lines: [
            {
              label: "E",
              type: "run",
              template: "{label}. Copies {run} in a line.",
              separator: " ",
              symbols: ["a1", "a2"],
            },
          ],
        },
        62,
      ),
    ).toBe("E. Copies ![[a1.ink.png|62]] ![[a2.ink.png|62]] in a line.");
  });

  it("refuses a template that misses a slot or has one too many", () => {
    const lines = [{ label: "A", code: "C", symbols: ["a1", "a2"] }];
    expect(() => noteText({ template: "{label} {1}", lines }, null)).toThrow(
      "Line A has no {2} placeholder",
    );
    expect(() =>
      noteText({ template: "{label} {1} {2} {3}", lines }, null),
    ).toThrow("Line A has unused slot placeholders");
  });
});

describe("embeds", () => {
  it("lists each saved name once", () => {
    expect(
      layoutNames([
        { label: "A", symbols: ["a1", { name: "a2", id: "A2" }, "a1"] },
        { label: "B", characters: "ᐁ" },
      ]),
    ).toEqual(["a1", "a2"]);
  });

  it("gives each symbol its width at a common height", () => {
    expect(
      embedWidths(
        { a: { width: 192 }, b: { width: 100 }, c: { width: 1 } },
        96,
      ),
    ).toEqual({ a: 96, b: 50, c: 1 });
  });
});

describe("conditions", () => {
  it("reads the conditions, keeping other fields", () => {
    expect(
      parseCondition('{"fontSize":20,"theme":"dark","textColor":false,"x":1}'),
    ).toEqual({ fontSize: 20, theme: "dark", textColor: false, x: 1 });
  });

  it("explains how to quote JSON that is not an object of conditions", () => {
    for (const json of ["{embedHeight:96}", "[]", '{"theme":"blue"}'])
      expect(() => parseCondition(json)).toThrow(
        /^Invalid condition JSON: .*In PowerShell, quote the object with single quotes/,
      );
  });

  const before = { embedSize: null, embedHeight: 96 };

  it("asks for no embed size unless one is given", () => {
    expect(embedRequest({ fontSize: 20 }, before)).toBeNull();
  });

  it("sets one embed size and unsets the other", () => {
    expect(embedRequest({ embedSize: 62 }, before)).toEqual({
      embedSize: 62,
      embedHeight: null,
    });
    expect(embedRequest({ embedHeight: 72 }, before)).toEqual({
      embedSize: null,
      embedHeight: 72,
    });
    expect(embedRequest({ embedSize: null }, before)).toEqual({
      embedSize: null,
      embedHeight: 96,
    });
    expect(embedRequest({ embedHeight: null }, before)).toEqual({
      embedSize: null,
      embedHeight: null,
    });
  });

  it("refuses an invalid embed size, or both", () => {
    for (const embedSize of [0, "62x", "x62", -3])
      expect(() => embedRequest({ embedSize }, before)).toThrow(
        "embedSize must be a positive width, a widthxheight string, or null",
      );
    for (const embedHeight of [0, 1.5])
      expect(() => embedRequest({ embedHeight }, before)).toThrow(
        "embedHeight must be a positive integer or null",
      );
    expect(() =>
      embedRequest({ embedSize: "64x72", embedHeight: 96 }, before),
    ).toThrow("Use either embedSize or embedHeight");
  });

  it("reads the conditions kept from the start", () => {
    const start = {
      fontSize: 16,
      theme: "light",
      symbolScale: 100,
      textColor: true,
    };
    expect(parseStart(start)).toEqual(start);
    expect(() => parseStart({ ...start, theme: "blue" })).toThrow(
      "The conditions kept from the start are invalid",
    );
  });
});

describe("shootOptions", () => {
  it("reads the pixel ratio, enlargement, and padding", () => {
    expect(shootOptions({ dpr: "2", enlarge: "3", pad: "0" })).toEqual({
      dpr: 2,
      enlarge: 3,
      pad: 0,
    });
  });

  it("refuses values out of range", () => {
    for (const values of [
      { dpr: "0", enlarge: "3", pad: "12" },
      { dpr: "1", enlarge: "1.5", pad: "12" },
      { dpr: "1", enlarge: "0", pad: "12" },
      { dpr: "1", enlarge: "3", pad: "-1" },
      { dpr: "x", enlarge: "3", pad: "12" },
    ])
      expect(() => shootOptions(values)).toThrow(
        "Expected a positive pixel ratio, integer enlargement, and nonnegative padding",
      );
  });
});

function line(fields: Partial<LocatedLine>): LocatedLine {
  return {
    box: { x: 20, y: 30, w: 400, h: 24 },
    label: "A",
    set: "A",
    type: undefined,
    fontSize: 16,
    lineHeight: 24,
    color: "rgb(34, 34, 34)",
    xHeight: 8,
    capHeight: 11,
    ascent: 15,
    descent: 4,
    code: undefined,
    textWrap: false,
    characters: [],
    symbols: [],
    ...fields,
  };
}

const viewport = { x: 0, y: 0, w: 800, h: 600 };

describe("the capture", () => {
  const where: Located = {
    viewport,
    dpr: 2,
    lines: [
      line({
        symbols: [{ name: "a1", box: { x: 100, y: 28, w: 20, h: 30.5 } }],
      }),
    ],
  };

  it("clips every box with the padding around it", () => {
    expect(shotClip(where, 12, 800, 600)).toEqual({
      x: 8,
      y: 16,
      width: 424,
      height: 55,
    });
  });

  it("refuses a clip outside the view", () => {
    expect(() => shotClip(where, 25, 800, 600)).toThrow(
      "The padded page still does not fit the capture viewport; check the note width or reduce --pad",
    );
  });

  it("grows past the window only for a note taller than it", () => {
    expect(extraHeight(where, 12, 600)).toBeLessThan(0);
    expect(extraHeight(where, 12, 60)).toBe(11);
  });

  it("measures codes, characters, and symbols in their colours", () => {
    const clip = { x: 10, y: 20, width: 400, height: 50 };
    const regions = shotRegions(
      {
        viewport,
        dpr: 2,
        lines: [
          line({
            code: { text: "N2JZ", box: { x: 30, y: 30, w: 40, h: 20 } },
            characters: [
              { character: "ᐁ", box: { x: 80, y: 30, w: 10, h: 20 } },
            ],
            symbols: [{ name: "a1", box: { x: 100, y: 28, w: 20, h: 30 } }],
          }),
        ],
      },
      clip,
      false,
      { a1: { color: [200, 0, 0] } },
    );
    expect(regions).toEqual([
      { x: 40, y: 20, w: 80, h: 40, ink: [34, 34, 34] },
      { x: 140, y: 20, w: 20, h: 40, ink: [34, 34, 34] },
      { x: 180, y: 16, w: 40, h: 60, ink: [200, 0, 0] },
    ]);
  });

  it("reads a colour, or black", () => {
    expect(parseColor("rgba(10, 20.5, 30, 0.5)")).toEqual([10, 20.5, 30]);
    expect(parseColor("none")).toEqual([0, 0, 0]);
  });
});

function measurement(
  box: { left: number; right: number; top: number; bottom: number } | null,
  holes: number[] = [],
): RegionMeasurement {
  return {
    inkWidth: box ? box.right - box.left : 0,
    inkHeight: box ? box.bottom - box.top : 0,
    inkBox: box,
    coverage: 0.5,
    faint: 0,
    weight: 0.1,
    narrowestGap: null,
    partGap: 0,
    minimumStroke: 1,
    thinnest: 2,
    median: 3,
    holes,
    contrast: 10,
  };
}

describe("shotLines", () => {
  const clip = { x: 0, y: 0, width: 800, height: 600 };
  const sources = {
    a1: { height: 192, holes: [2, 30], thinnest: 6, median: 12 },
  };

  it("records each symbol against its saved file, in order", () => {
    const where: Located = {
      viewport,
      dpr: 1,
      lines: [
        line({
          code: { text: "C", box: { x: 10, y: 30, w: 30, h: 20 } },
          symbols: [
            {
              name: "a1",
              id: "A1",
              method: "hand",
              size: "letter",
              box: { x: 50, y: 30, w: 20, h: 24 },
            },
          ],
        }),
      ],
    };
    const { lines, wraps } = shotLines(
      where,
      clip,
      [
        measurement({ left: 10, right: 40, top: 32, bottom: 48 }),
        measurement({ left: 52, right: 68, top: 33, bottom: 48 }, [5, 9]),
      ],
      sources,
    );
    expect(wraps).toEqual([]);
    const [only] = lines;
    expect(Object.keys(only ?? {})).toEqual([
      "label",
      "set",
      "type",
      "fontSize",
      "lineHeight",
      "xHeight",
      "capHeight",
      "code",
      "characters",
      "symbols",
      "wrapped",
      "neighbours",
    ]);
    // One symbol has no neighbour.
    expect(only?.neighbours).toEqual([]);
    expect(only?.code).toMatchObject({ text: "C", inkWidth: 30 });
    const symbol = only?.symbols[0];
    expect(symbol).toMatchObject({
      slot: 1,
      name: "a1",
      id: "A1",
      method: "hand",
      size: "letter",
      boxWidth: 20,
      boxHeight: 24,
      lineHeight: 24,
      textLineShare: 15 / 24,
      holes: 2,
      smallestHole: 5,
      guides: { baseline: 48 },
      source: { thinnest: 6, median: 12, holes: 1, smallestHole: 30 },
      expected: { thinnest: 0.75, median: 1.5, smallestHole: 30 / 64 },
    });
    expect(Object.keys(symbol ?? {}).indexOf("holes")).toBeLessThan(
      Object.keys(symbol ?? {}).indexOf("textLineShare"),
    );
  });

  it("finds where a run wraps, and the gaps between its neighbours", () => {
    const symbols = [0, 1, 2].map((at) => ({
      name: "a1",
      box: { x: 50 + at * 22, y: at === 2 ? 60 : 30, w: 20, h: 24 },
    }));
    const { lines, wraps } = shotLines(
      { viewport, dpr: 1, lines: [line({ type: "run", symbols })] },
      clip,
      [
        measurement({ left: 52, right: 68, top: 33, bottom: 48 }),
        measurement({ left: 71, right: 90, top: 33, bottom: 48 }),
        measurement(null),
      ],
      sources,
    );
    expect(wraps).toEqual([{ line: "A", from: 2, to: 3 }]);
    expect(lines[0]?.wrapped).toBe(true);
    expect(lines[0]?.neighbours).toEqual([
      { from: 1, to: 2, wraps: false, gap: 3 },
      { from: 2, to: 3, wraps: true, gap: null },
    ]);
  });

  it("records a wrap within the text of a line of characters", () => {
    const { lines, wraps } = shotLines(
      {
        viewport,
        dpr: 1,
        lines: [
          line({
            textWrap: true,
            characters: [
              { character: "ᐁ", box: { x: 80, y: 30, w: 10, h: 20 } },
            ],
          }),
        ],
      },
      clip,
      [measurement({ left: 81, right: 89, top: 33, bottom: 46 })],
      sources,
    );
    expect(wraps).toEqual([{ line: "A", from: null, to: null }]);
    expect(lines[0]?.characters[0]).toMatchObject({
      character: "ᐁ",
      boxHeight: 20,
    });
    expect(lines[0]).not.toHaveProperty("neighbours");
  });

  it("records an item that shows no ink as the scorer reads it", () => {
    // A symbol too faint or too small to leave a pixel of ink is a result
    // of the test, not a fault of the capture.
    const { lines } = shotLines(
      {
        viewport,
        dpr: 1,
        lines: [
          line({
            characters: [
              { character: "ᐁ", box: { x: 80, y: 30, w: 10, h: 20 } },
            ],
            symbols: [
              { name: "a1", id: "A1", box: { x: 50, y: 30, w: 20, h: 24 } },
            ],
          }),
        ],
      },
      clip,
      [measurement(null), measurement(null)],
      sources,
    );
    expect(lines[0]?.symbols[0]).toMatchObject({
      inkHeight: 0,
      lineShare: 0,
      inkAgainstGuides: null,
    });
    // As the scorer gets it: written as JSON and read back.
    const written: unknown = JSON.parse(JSON.stringify({ lines }));
    const read = parseShot(written, "shot.json");
    expect(read.lines[0]?.symbols[0]?.inkAgainstGuides).toBeNull();
    expect(read.lines[0]?.characters[0]?.inkAgainstGuides).toBeNull();
  });

  it("says where a line wraps", () => {
    expect(wrapMessage({ line: "A", from: 2, to: 3 })).toBe(
      "Line A wrapped between items 2 and 3 (new row at item 3).",
    );
    expect(wrapMessage({ line: "B", from: null, to: null })).toBe(
      "Line B wraps within its text; no break falls between its items.",
    );
  });

  it("says when a run's symbol has parts as far apart as its symbols", () => {
    const run = (partGaps: number[], gaps: (number | null)[]) => ({
      label: "C",
      symbols: partGaps.map((partGap) => ({ partGap })),
      neighbours: gaps.map((gap) => ({ gap })),
    });
    expect(partsMessage(run([0, 9, 4], [5, null, 3]))).toBe(
      "Line C: a symbol's parts stand 9 px apart, and two symbols 3 px.",
    );
    expect(partsMessage(run([3, 3], [3]))).not.toBeNull();
    // Parts nearer than the symbols, no parts, and no measured neighbours.
    expect(partsMessage(run([2, 2], [3]))).toBeNull();
    expect(partsMessage(run([0, 0], [3]))).toBeNull();
    expect(partsMessage(run([9, 9], [null]))).toBeNull();
    expect(partsMessage({ label: "A", symbols: [{ partGap: 9 }] })).toBeNull();
  });
});
