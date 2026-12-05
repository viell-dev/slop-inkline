import { describe, expect, it } from "vitest";
import {
  blind,
  costsTable,
  countCosts,
  Eye,
  parseLog,
  parseSeen,
  unknownSeen,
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

  it("takes a key for closing the editor when it was seen to", () => {
    const after = (...actions: Record<string, unknown>[]) =>
      countCosts([record(0, "a", [look, stroke, ...actions, look])])[0]
        ?.looksAfter;
    // Esc that dropped a shape, or asked about the drawing's changes.
    expect(after({ key: "Escape", editorClosed: false })).toBe(1);
    expect(after({ key: "Escape", editorClosed: true })).toBe(0);
    expect(after({ key: "Enter", editorClosed: true })).toBe(0);
    expect(after({ key: "Enter" })).toBe(1);
    // The key of Save or of Next that a question took for itself saved
    // nothing, and the drawing is still there to look at.
    expect(after({ key: "Mod+Enter", editorClosed: false })).toBe(1);
    expect(after({ key: "Mod+Shift+Enter", editorClosed: false })).toBe(1);
    expect(after({ key: "Mod+Shift+Enter", editorClosed: true })).toBe(0);
    // An older hand did not say, and its keys of Save, of Next, and Esc are
    // taken to have closed it.
    expect(after({ key: "Escape" })).toBe(0);
    expect(after({ key: "Mod+Enter" })).toBe(0);
    expect(after({ key: "shift+ctrl+enter" })).toBe(0);
  });

  it("takes a picture that did not show the drawing for no look at it", () => {
    const away = { look: "/out/settings.png", shows: false };
    const shown = { look: "/out/drawing.png", shows: true };
    const [before] = countCosts([record(0, "a", [away])]);
    expect(before).toMatchObject({ looks: 1, looksBefore: 0 });
    const [after] = countCosts([
      record(0, "a", [shown]),
      record(1, "a", [stroke, away]),
    ]);
    expect(after).toMatchObject({ looks: 2, looksBefore: 1, looksAfter: 0 });
    expect(after && blind(after)).toBe("yes: no look after");
    // A picture of something else does not let more be drawn either.
    const [many] = countCosts([
      record(0, "a", [shown]),
      record(1, "a", [stroke, stroke, away]),
      record(2, "a", [stroke, stroke, shown]),
    ]);
    expect(many).toMatchObject({ mostBetweenLooks: 4 });
    // An older hand did not say what a picture showed, and each counts.
    const [older] = countCosts([
      record(0, "a", [look]),
      record(1, "a", [stroke, look]),
    ]);
    expect(older).toMatchObject({ looksBefore: 1, looksAfter: 1 });
  });

  it("counts what an action drew before it failed", () => {
    const [row] = countCosts([
      record(0, "a", [look]),
      record(
        1,
        "a",
        [{ failed: "lost", action: { click: [1, 1] }, strokes: 1, shapes: 0 }],
        { counts: { failed: 1 } },
      ),
    ]);
    expect(row).toMatchObject({ strokes: 1, clicks: 0, looksAfter: 0 });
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
  const label = "a1";
  /** The eye of the run after this one. */
  const next = (eye: Eye) => new Eye(eye.end());
  /** An eye whose label has seen a look, in a run that has ended. */
  const looked = (under: string | null = label) => {
    const eye = new Eye();
    eye.saw(under, look);
    return next(eye);
  };
  const closed = { click: [1, 1], editorClosed: true };

  it("lets nothing be drawn before a look has ended a run", () => {
    const eye = new Eye();
    expect(eye.beforeDrawing(label)).toBe(
      'Not drawn: no look under the label "a1" has been seen yet.',
    );
    expect(eye.beforeDrawing(null)).toBe(
      "Not drawn: no look has been seen yet.",
    );
    eye.saw(label, look);
    // Taken, but nobody has seen it before its run ends.
    expect(eye.beforeDrawing(label)).not.toBeNull();
    expect(next(eye).beforeDrawing(label)).toBeNull();
  });

  it("lets three strokes or shapes be drawn between two looks that were seen", () => {
    const eye = looked();
    eye.saw(label, stroke);
    eye.saw(label, stroke);
    expect(eye.beforeDrawing(label)).toBeNull();
    eye.saw(label, look);
    eye.saw(label, stroke);
    expect(eye.beforeDrawing(label)).toBe(
      "Not drawn: 3 strokes or shapes have been drawn since the last look that was seen.",
    );
    // A look that follows them counts once the run has ended.
    eye.saw(label, look);
    expect(eye.beforeDrawing(label)).not.toBeNull();
    expect(next(eye).beforeDrawing(label)).toBeNull();
  });

  it("counts on through a run that did not end with a look", () => {
    const eye = looked();
    eye.saw(label, look);
    eye.saw(label, stroke);
    eye.saw(label, stroke);
    const second = next(eye);
    second.saw(label, stroke);
    expect(second.beforeDrawing(label)).not.toBeNull();
    expect(second.end()).toEqual({
      sights: [
        [
          label,
          {
            gestures: 3,
            looksBefore: 1,
            looksAfter: 0,
            mostBetweenLooks: 3,
            sinceLook: 3,
            editorClosed: false,
          },
        ],
      ],
      lost: false,
    });
  });

  it("counts every press of a click against what may be drawn", () => {
    const eye = looked();
    expect(eye.beforeDrawing(label, 3)).toBeNull();
    expect(eye.beforeDrawing(label, 4)).toBe(
      "Not drawn: a click of 4 presses can draw 4 strokes or shapes, and 3 more may be drawn before the next look that is seen.",
    );
    eye.saw(label, stroke);
    eye.saw(label, stroke);
    expect(eye.beforeDrawing(label, 1)).toBeNull();
    expect(eye.beforeDrawing(label, 2)).toBe(
      "Not drawn: a click of 2 presses can draw 2 strokes or shapes, and 1 more may be drawn before the next look that is seen.",
    );
  });

  it("gives up on a label whose first stroke came before any look", () => {
    const eye = new Eye();
    eye.saw(label, stroke);
    eye.saw(label, look);
    expect(next(eye).beforeDrawing(label)).toBe(
      'Not drawn: the first stroke or shape under the label "a1" came before any look was seen, which leaves the attempt drawn blind. Draw it again under another label.',
    );
  });

  it("lets a drawing be saved once a look has followed its last stroke", () => {
    const eye = looked();
    expect(eye.beforeSaving(label)).toBeNull();
    eye.saw(label, stroke);
    expect(eye.beforeSaving(label)).toBe(
      "Not saved: no look has been taken since the last stroke or shape.",
    );
    // In the same run will do, as it does for the table.
    eye.saw(label, look);
    expect(eye.beforeSaving(label)).toBeNull();
    eye.saw(label, { key: "P", editorClosed: false });
    expect(eye.beforeSaving(label)).toBeNull();
  });

  it("does not let a save make a shape ink that is still being placed", () => {
    const eye = looked();
    expect(eye.beforeSaving(label, "polygon")).toBe(
      "Not saved: the polygon being placed is not ink yet, and saving would make it ink with no look after it. A click on a polygon's last corner again ends it, and Finish path makes a path ink.",
    );
    expect(eye.beforeSaving(label, "path")).toContain("the path being placed");
  });

  it("takes no look for one at a drawing once the editor has closed", () => {
    const eye = looked();
    eye.saw(label, stroke);
    eye.saw(label, closed);
    eye.saw(label, look);
    expect(eye.beforeSaving(label)).toBe(
      "Not saved: the editor closed before a look followed the last stroke or shape, which leaves the attempt drawn blind. Draw it again under another label.",
    );
    // The look still shows where things are, for drawing on.
    const second = next(eye);
    expect(second.beforeDrawing(label)).toBeNull();
    second.saw(label, stroke);
    second.saw(label, look);
    expect(second.beforeSaving(label)).toBeNull();
  });

  it("keeps a drawing that no look followed under its label", () => {
    const eye = looked();
    expect(eye.beforeRelabel(label)).toBeNull();
    eye.saw(label, stroke);
    expect(eye.beforeRelabel(label)).toBe(
      'Not relabelled: the drawing under the label "a1" has had no look since its last stroke or shape, and a look under another label would not count for it. To give the attempt up, close the editor without saving first.',
    );
    // Given up, it may go: the table calls it blind, as it is.
    eye.saw(label, closed);
    expect(eye.beforeRelabel(label)).toBeNull();
    const none = looked(null);
    none.saw(null, stroke);
    expect(none.beforeRelabel(null)).toContain("the drawing has had no look");
    none.saw(null, look);
    expect(none.beforeRelabel(null)).toBeNull();
    expect(none.beforeRelabel(null, "path")).toBe(
      "Not relabelled: the path being placed is not ink yet. End it or drop it first. A click on a polygon's last corner again ends it, and Finish path makes a path ink, and Esc drops either.",
    );
  });

  it("keeps each label's own sight, as the table does", () => {
    const eye = looked();
    expect(eye.beforeDrawing("a2")).toContain('no look under the label "a2"');
    eye.saw("a2", look);
    const second = next(eye);
    second.saw("a2", stroke);
    expect(second.beforeSaving("a2")).not.toBeNull();
    // Coming back, a1 has its look still.
    expect(second.beforeDrawing(label)).toBeNull();
    expect(second.beforeSaving(label)).toBeNull();
  });

  it("goes no further after an action failed part of the way, until a look is seen", () => {
    const failed = { failed: "the page went away", action: {}, strokes: 0 };
    const eye = looked();
    eye.saw(label, failed);
    expect(eye.beforeDrawing(label)).toBe(
      "Not drawn: what is on the drawing is not known, as an action failed part of the way or the hand's kept state could not be read, and no look has been seen since.",
    );
    expect(eye.beforeSaving(label)).toContain(
      "Not saved: what is on the drawing is not known",
    );
    expect(eye.beforeRelabel(label)).toContain(
      "Not relabelled: what is on the drawing is not known",
    );
    // A look is taken, but nobody has seen it before its run ends.
    eye.saw(label, look);
    expect(eye.beforeDrawing(label)).not.toBeNull();
    const second = next(eye);
    expect(second.beforeDrawing(label)).toBeNull();
    expect(second.beforeSaving(label)).toBeNull();
    // A run that ends with no look leaves it as it was.
    const still = looked();
    still.saw(label, failed);
    expect(next(still).beforeDrawing(label)).not.toBeNull();
    // A look before the failure shows nothing of what it drew.
    const before = looked();
    before.saw(label, look);
    before.saw(label, failed);
    expect(next(before).beforeDrawing(label)).not.toBeNull();
    // Nor does a look that followed the label's last stroke before it.
    const followed = looked();
    followed.saw(label, stroke);
    const later = next(followed);
    later.saw(label, look);
    const third = next(later);
    expect(third.beforeSaving(label)).toBeNull();
    third.saw(label, failed);
    third.saw("a2", look);
    expect(next(third).beforeSaving(label)).toBe(
      "Not saved: no look has been taken since the last stroke or shape.",
    );
  });

  it("starts with the drawing not known when told the state was not read", () => {
    const eye = new Eye(unknownSeen());
    expect(eye.beforeDrawing(label)).toContain("is not known");
    eye.saw(label, look);
    expect(next(eye).beforeSaving(label)).toBeNull();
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
    let seen = new Eye().end();
    const log: ReadRecord[] = [];
    for (const [minute, { looks, wants }] of runs.entries()) {
      const eye = new Eye(seen);
      const actions: Record<string, unknown>[] = [];
      for (let drawn = 0; drawn < wants; drawn++) {
        if (eye.beforeDrawing(label) !== null) break;
        eye.saw(label, stroke);
        actions.push(stroke);
      }
      if (looks) {
        eye.saw(label, look);
        actions.push(look);
      }
      seen = eye.end();
      log.push(record(minute, label, actions, { run: String(minute) }));
    }
    expect(new Eye(seen).beforeSaving(label)).toBeNull();
    log.push(record(runs.length, label, [save], { run: "save" }));
    const [row] = countCosts(log);
    expect(row).toMatchObject({ strokes: 7, mostBetweenLooks: 3 });
    expect(row && blind(row)).toBe("no");
  });
});

describe("parseSeen", () => {
  const sight = {
    gestures: 2,
    looksBefore: 1,
    looksAfter: 0,
    mostBetweenLooks: 2,
    sinceLook: 2,
    editorClosed: true,
  };

  it("reads what the hand kept, and drops what it did not write", () => {
    expect(
      parseSeen({
        sights: [
          ["a1", { ...sight, more: 1 }],
          [null, sight],
        ],
        lost: true,
        more: 1,
      }),
    ).toEqual({
      sights: [
        ["a1", sight],
        [null, sight],
      ],
      lost: true,
    });
    expect(parseSeen({ sights: [], lost: false })).toEqual({
      sights: [],
      lost: false,
    });
  });

  it("takes nothing that is not it", () => {
    const seen = (entry: unknown) =>
      parseSeen({ sights: [entry], lost: false });
    expect(seen(["a1", sight])).toBeDefined();
    // A count is a whole number, none below zero.
    for (const count of [-1, 1.5, Number.NaN, "2"])
      for (const field of ["gestures", "sinceLook", "looksAfter"])
        expect(seen(["a1", { ...sight, [field]: count }])).toBeUndefined();
    expect(seen(["a1", { ...sight, editorClosed: 0 }])).toBeUndefined();
    expect(seen([3, sight])).toBeUndefined();
    expect(seen(["a1"])).toBeUndefined();
    expect(seen("a1")).toBeUndefined();
    for (const value of [null, [], { sights: [] }, { lost: false }])
      expect(parseSeen(value)).toBeUndefined();
    expect(parseSeen({ sights: "a1", lost: false })).toBeUndefined();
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
    expect(header?.split("\t")).toHaveLength(23);
    expect(header?.split("\t").slice(7, 10)).toEqual([
      "blind",
      "refused",
      "failed",
    ]);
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
