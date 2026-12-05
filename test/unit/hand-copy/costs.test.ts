import { describe, expect, it } from "vitest";
import {
  blind,
  costsTable,
  countCosts,
  Eye,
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

  it("names no look before the first stroke", () => {
    const [row] = countCosts([record(0, "a", [stroke, look])]);
    expect(row && blind(row)).toBe("yes: no look before");
  });

  it("names no look after the last stroke", () => {
    const [row] = countCosts([
      record(0, "a", [look]),
      record(1, "a", [stroke]),
    ]);
    expect(row && blind(row)).toBe("yes: no look after");
  });
});

describe("Eye", () => {
  const seen = { looked: true, sinceLook: 0, lookedAfter: true };

  it("lets nothing be drawn before a look has ended a run", () => {
    const eye = new Eye();
    expect(eye.beforeDrawing("a1")).toBe(
      'Not drawn: no look under the label "a1" has been seen yet.',
    );
    expect(eye.beforeDrawing(null)).toBe(
      "Not drawn: no look has been seen yet.",
    );
    eye.look();
    // Taken, but nobody has seen it before its run ends.
    expect(eye.beforeDrawing("a1")).not.toBeNull();
    expect(new Eye(eye.end()).beforeDrawing("a1")).toBeNull();
  });

  it("lets three strokes or shapes be drawn between two looks that were seen", () => {
    const eye = new Eye(seen);
    eye.drew(2);
    expect(eye.beforeDrawing("a1")).toBeNull();
    eye.look();
    eye.drew(1);
    expect(eye.beforeDrawing("a1")).toBe(
      "Not drawn: 3 strokes or shapes have been drawn since the last look that was seen.",
    );
    // A look that follows them counts once the run has ended.
    eye.look();
    expect(eye.beforeDrawing("a1")).not.toBeNull();
    expect(eye.end()).toEqual(seen);
  });

  it("counts on through a run that did not end with a look", () => {
    const eye = new Eye(seen);
    eye.look();
    eye.drew(2);
    const next = new Eye(eye.end());
    next.drew(1);
    expect(next.beforeDrawing("a1")).not.toBeNull();
    expect(next.end()).toEqual({
      looked: true,
      sinceLook: 3,
      lookedAfter: false,
    });
  });

  it("lets a drawing be saved once a look has followed its last stroke", () => {
    const eye = new Eye(seen);
    expect(eye.beforeSaving()).toBeNull();
    eye.drew(1);
    expect(eye.beforeSaving()).toBe(
      "Not saved: no look has been taken since the last stroke or shape.",
    );
    // In the same run will do, as it does for the table.
    eye.look();
    expect(eye.beforeSaving()).toBeNull();
    eye.drew(0);
    expect(eye.beforeSaving()).toBeNull();
  });

  it("starts another label with nothing seen", () => {
    const eye = new Eye(seen);
    eye.look();
    eye.relabel();
    expect(eye.end()).toEqual({
      looked: false,
      sinceLook: 0,
      lookedAfter: true,
    });
  });

  it("allows only what the table does not call blind", () => {
    // Each run draws as much as the eye allows, then looks, or does not.
    const runs = [
      { looks: true, wants: 0 },
      { looks: true, wants: 5 },
      { looks: false, wants: 2 },
      { looks: true, wants: 4 },
      { looks: true, wants: 1 },
    ];
    let sight = new Eye().end();
    const log: ReadRecord[] = [];
    for (const [minute, { looks, wants }] of runs.entries()) {
      const eye = new Eye(sight);
      const actions: Record<string, unknown>[] = [];
      for (let drawn = 0; drawn < wants; drawn++) {
        if (eye.beforeDrawing("a1") !== null) break;
        eye.drew(1);
        actions.push(stroke);
      }
      if (looks) {
        eye.look();
        actions.push(look);
      }
      sight = eye.end();
      log.push(record(minute, "a1", actions, { run: String(minute) }));
    }
    const final = new Eye(sight);
    expect(final.beforeSaving()).toBeNull();
    log.push(record(runs.length, "a1", [save], { run: "save" }));
    const [row] = countCosts(log);
    expect(row).toMatchObject({ strokes: 7, mostBetweenLooks: 3 });
    expect(row && blind(row)).toBe("no");
  });
});

describe("counting by runs", () => {
  /** The records of one run of the hand, which share its id. */
  const run = (id: string, ...records: ReadRecord[]) =>
    records.map((entry) => ({ ...entry, run: id }));

  it("counts a run split by labels as one run", () => {
    // label copy, look, label copy, three strokes, label copy, one stroke,
    // look, and Save, in one run of the hand.
    const [row] = countCosts(
      run(
        "r1",
        record(0, "copy", [{ label: "copy" }, look]),
        record(0, "copy", [{ label: "copy" }, stroke, stroke, stroke]),
        record(0, "copy", [{ label: "copy" }, stroke, look, save]),
      ),
    );
    expect(row).toMatchObject({
      strokes: 4,
      looksBefore: 0,
      looksAfter: 1,
      mostBetweenLooks: 4,
    });
    expect(row && blind(row)).toBe("yes: no look before, 4 between looks");
  });

  it("does not see a look that a stroke of another label follows", () => {
    const rows = countCosts([
      ...run("r1", record(0, "a", [look]), record(0, "b", [stroke])),
      ...run("r2", record(1, "a", [stroke, look])),
    ]);
    expect(rows.find(({ label }) => label === "a")?.looksBefore).toBe(0);
  });

  it("adds up strokes over runs until a run ends with a look", () => {
    const rows = countCosts([
      ...run("r1", record(0, "a", [look])),
      ...run("r2", record(1, "a", [stroke, stroke])),
      ...run("r3", record(2, "a", [stroke, stroke, look])),
      ...run("r4", record(3, "a", [stroke, look])),
    ]);
    expect(rows[0]).toMatchObject({ looksBefore: 1, mostBetweenLooks: 4 });
    expect(rows[0] && blind(rows[0])).toBe("yes: 4 between looks");
  });

  it("starts the count again after a look under any label", () => {
    const rows = countCosts([
      ...run("r1", record(0, "a", [look])),
      ...run("r2", record(1, "a", [stroke, stroke, stroke])),
      ...run("r3", record(2, null, [look])),
      ...run("r4", record(3, "a", [stroke, stroke, look])),
    ]);
    expect(rows[0]).toMatchObject({ mostBetweenLooks: 3 });
    expect(rows[0] && blind(rows[0])).toBe("no");
  });

  it("takes each record of an old log, with no run, as a run of its own", () => {
    const [row] = countCosts([
      record(0, "a", [look]),
      record(1, "a", [stroke, stroke, look]),
      record(2, "a", [stroke, stroke, look]),
    ]);
    expect(row).toMatchObject({ looksBefore: 1, mostBetweenLooks: 2 });
    expect(row && blind(row)).toBe("no");
  });

  it("reads a record's run from the log", () => {
    const [entry] = parseLog(
      '{"run":"r1","label":null,"at":"2026-12-05T10:00:00.000Z","ms":5,"counts":{},"actions":[]}',
    );
    expect(entry?.run).toBe("r1");
    expect(() =>
      parseLog(
        '{"run":1,"at":"2026-12-05T10:00:00.000Z","ms":5,"counts":{},"actions":[]}',
      ),
    ).toThrow("run");
  });
});

describe("costsTable", () => {
  it("writes a header and a line for each label, as TSV", () => {
    const table = costsTable(
      countCosts([
        record(0, null, [look]),
        record(1, "a", [look], { note: "tab\there\nand a line" }),
        record(2, "a", [stroke, look], { counts: { refused: 2 } }),
      ]),
    );
    const [header, none, a, end] = table.split("\n");
    expect(header?.split("\t")).toHaveLength(22);
    expect(header?.split("\t").slice(7, 9)).toEqual(["blind", "refused"]);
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
      "2",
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
