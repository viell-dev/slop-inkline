import { describe, expect, it } from "vitest";
import {
  blind,
  costsTable,
  countCosts,
  parseLog,
  type ReadRecord,
} from "../../hand-copy/support/log.ts";

/** A record of the log, with its actions, at a time a minute apart. */
function record(
  minute: number,
  label: string | null,
  actions: Record<string, unknown>[],
  fields: Partial<ReadRecord> = {},
): ReadRecord {
  return {
    label,
    note: "",
    at: new Date(Date.UTC(2026, 11, 5, 10, minute)).toISOString(),
    ms: 1000,
    counts: {},
    actions,
    ...fields,
  };
}

const look = { look: "/out/look.png" };
const stroke = {
  stroke: [
    [1, 1],
    [2, 2],
  ],
  strokes: 1,
  shapes: 0,
};
const save = { key: "Mod+Enter" };

describe("parseLog", () => {
  it("reads one record a line, as an older hand wrote them too", () => {
    const text = [
      '{"label":"a","note":"n","at":"2026-12-05T10:00:00.000Z","ms":5,"counts":{},"actions":[{"look":"/out/a.png"}]}',
      "",
      '{"at":"2026-12-05T10:01:00.000Z","ms":5,"counts":{},"actions":[]}\r',
    ].join("\n");
    expect(parseLog(text)).toEqual([
      {
        label: "a",
        note: "n",
        at: "2026-12-05T10:00:00.000Z",
        ms: 5,
        counts: {},
        actions: [{ look: "/out/a.png" }],
      },
      {
        label: null,
        note: "",
        at: "2026-12-05T10:01:00.000Z",
        ms: 5,
        counts: {},
        actions: [],
      },
    ]);
  });

  it("refuses a line that is not a record of the hand, saying which", () => {
    const valid = {
      at: "2026-12-05T10:00:00.000Z",
      ms: 1,
      counts: {},
      actions: [],
    };
    const line = (value: unknown) => `\n${JSON.stringify(value)}`;
    expect(() => parseLog(line([1]))).toThrow("Line 2 of the log is not");
    expect(() => parseLog(line({ ...valid, label: 1 }))).toThrow("label");
    expect(() => parseLog(line({ ...valid, note: 1 }))).toThrow("note");
    expect(() => parseLog(line({ ...valid, at: "soon" }))).toThrow("time");
    expect(() => parseLog(line({ ...valid, ms: "1" }))).toThrow("duration");
    expect(() => parseLog(line({ ...valid, counts: [] }))).toThrow("counts");
    expect(() => parseLog(line({ ...valid, actions: [1] }))).toThrow("actions");
  });
});

describe("countCosts", () => {
  it("counts clicks, keys, undos, looks, shots, time, and the note", () => {
    const [row] = countCosts([
      record(0, "a", [look, { shot: "/out/s.png" }], { note: "first" }),
      record(
        1,
        "a",
        [
          stroke,
          { click: [5, 5], count: 2 },
          { key: "Mod+Z" },
          { key: "ctrl+z" },
          { key: "Escape" },
        ],
        { counts: { key: 3, undoButton: 2 }, ms: 2500 },
      ),
    ]);
    expect(row).toMatchObject({
      label: "a",
      strokes: 1,
      looks: 1,
      shots: 1,
      clicks: 2,
      keys: 3,
      undos: 4,
      ms: 3500,
      first: "2026-12-05T10:00:00.000Z",
      last: "2026-12-05T10:01:02.500Z",
      note: "first",
    });
  });

  it("counts setup until the first stroke or shape, but not on the drawing", () => {
    const [row] = countCosts([
      record(0, "a", [
        { key: "Mod+P" },
        { type: "Inkline: Insert symbol" },
        { key: "Enter" },
        { click: [300, 10] },
        { click: [500, 500], onDrawing: true, strokes: 0, shapes: 0 },
        { click: [510, 500], onDrawing: true, strokes: 0, shapes: 1 },
        { key: "Mod+Z" },
        { click: [300, 10] },
      ]),
    ]);
    expect(row).toMatchObject({
      setupClicks: 1,
      setupKeys: 2,
      setupTyped: 22,
      clicks: 4,
      shapes: 1,
    });
  });

  it("counts looks after the last stroke, until the editor closes", () => {
    const [row] = countCosts([
      record(0, "a", [look]),
      record(1, "a", [stroke]),
      record(2, "a", [look, look, save, look]),
    ]);
    expect(row).toMatchObject({ looksBefore: 1, looksAfter: 2 });
    const [clicked] = countCosts([
      record(0, "a", [look, stroke, look]),
      record(1, "a", [{ click: [1, 1], editorClosed: true }, look]),
    ]);
    expect(clicked?.looksAfter).toBe(1);
  });

  it("keeps a row for each label, in the order they first appear", () => {
    const rows = countCosts([
      record(0, null, [{ key: "Mod+P" }]),
      record(1, "b", [stroke]),
      record(2, "a", [stroke]),
      record(3, "b", [stroke]),
    ]);
    expect(rows.map(({ label, strokes }) => [label, strokes])).toEqual([
      [null, 0],
      ["b", 2],
      ["a", 1],
    ]);
  });

  it("counts a stroke an older hand logged without its counts", () => {
    const [row] = countCosts([record(0, "a", [{ stroke: [[1, 1]] }])]);
    expect(row?.strokes).toBe(1);
  });
});

describe("blind", () => {
  it("is n/a for a label that drew nothing", () => {
    const [row] = countCosts([record(0, "a", [look])]);
    expect(row && blind(row)).toBe("n/a");
  });

  it("is no for a copy with looks before, between, and after", () => {
    const [row] = countCosts([
      record(0, "a", [look]),
      record(1, "a", [stroke, stroke, look]),
      record(2, "a", [stroke, look]),
    ]);
    expect(row && blind(row)).toBe("no");
  });

  it("names no look after the last stroke", () => {
    const [row] = countCosts([
      record(0, "a", [look]),
      record(1, "a", [stroke]),
    ]);
    expect(row && blind(row)).toBe("yes: no look after");
  });
});

describe("costsTable", () => {
  it("writes a header and a line for each label, as TSV", () => {
    const table = costsTable(
      countCosts([
        record(0, null, [look]),
        record(1, "a", [look], { note: "tab\there\nand a line" }),
        record(2, "a", [stroke, look]),
      ]),
    );
    const [header, none, a, end] = table.split("\n");
    expect(header?.split("\t")).toHaveLength(21);
    expect(none?.split("\t").slice(0, 8)).toEqual([
      "(none)",
      "0",
      "0",
      "0",
      "1",
      "0",
      "0.000",
      "n/a",
    ]);
    expect(a?.split("\t")).toEqual([
      "a",
      "1",
      "0",
      "1",
      "1",
      "1",
      "0.500",
      "no",
      "0",
      "2",
      "0",
      "0",
      "0",
      "0",
      "0",
      "0",
      "1",
      "2.000",
      "2026-12-05T10:01:00.000Z",
      "2026-12-05T10:02:01.000Z",
      "tab here and a line",
    ]);
    expect(end).toBe("");
  });
});
