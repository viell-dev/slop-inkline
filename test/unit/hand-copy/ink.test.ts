import { describe, expect, it } from "vitest";
import {
  compareInk,
  inkOptions,
  inkStatus,
  inkUsage,
  pictureNames,
  type Described,
} from "../../hand-copy/support/ink.ts";

describe("inkOptions", () => {
  it("takes the defaults", () => {
    expect(inkOptions(["/out/prep/pictures"])).toEqual({
      dir: "/out/prep/pictures",
      note: "Symbols.md",
      only: null,
      shots: undefined,
      report: "/out/ink-report.jsonl",
    });
  });

  it("takes --only as a list with commas or as separate names", () => {
    expect(inkOptions(["dir", "--only", "A1,B2"]).only).toEqual(["A1", "B2"]);
    expect(
      inkOptions(["dir", "--only", "A1", "B2", "--note", "N.md"]),
    ).toMatchObject({ only: ["A1", "B2"], note: "N.md", dir: "dir" });
    expect(inkOptions(["dir", "--only", "A1, B2", "C3"]).only).toEqual([
      "A1",
      "B2",
      "C3",
    ]);
  });

  it("takes the shots folder and the report file", () => {
    expect(
      inkOptions(["dir", "--shots", "/out/s", "--report", "/out/r.jsonl"]),
    ).toMatchObject({ shots: "/out/s", report: "/out/r.jsonl" });
  });

  it("refuses a missing folder, empty names, and an empty report", () => {
    expect(() => inkOptions([])).toThrow(inkUsage);
    expect(() => inkOptions(["dir", "--only", "A1,,B2"])).toThrow(
      "--only needs one or more names",
    );
    expect(() => inkOptions(["dir", "--report", ""])).toThrow(
      "--report needs a file",
    );
    expect(() => inkOptions(["dir", "--report", "--shots"])).toThrow();
  });
});

describe("pictureNames", () => {
  const files = ["A10.png", "A2.png", "notes.txt", "A1.png"];

  it("lists the pictures by name in their natural order", () => {
    expect(pictureNames(files, null)).toEqual(["A1", "A2", "A10"]);
    expect(pictureNames(files, ["A10", "A1"])).toEqual(["A1", "A10"]);
  });

  it("refuses a name that has no picture", () => {
    expect(() => pictureNames(files, ["A3"])).toThrow(
      "Some --only names were not found in the pictures folder",
    );
  });
});

describe("compareInk", () => {
  const source: Described = { coverage: 0.3, centre: [0.5, 0.5] };
  const negative: Described = { coverage: 0.9, centre: [0.5, 0.45] };

  it("agrees with a picture its ink matches", () => {
    const result = compareInk(
      { coverage: 0.32, centre: [0.5, 0.52] },
      source,
      negative,
    );
    expect(result.agrees).toBe(true);
    expect(result.reversed).toBe(false);
    expect(result.normal.coverage).toBeCloseTo(0.02);
    expect(result.normal.centre).toBeCloseTo(0.02);
    expect(result.saved).toEqual({ coverage: 0.32, centre: [0.5, 0.52] });
  });

  it("finds ink nearer the negative reversed", () => {
    const result = compareInk(
      { coverage: 0.88, centre: [0.5, 0.45] },
      source,
      negative,
    );
    expect(result.reversed).toBe(true);
    expect(result.agrees).toBe(false);
  });

  it("counts a missing centre as far", () => {
    const result = compareInk({ coverage: 0.3 }, source, negative);
    expect(result.saved.centre).toBeNull();
    expect(result.normal.centre).toBe(1);
    expect(result.agrees).toBe(false);
  });
});

describe("inkStatus", () => {
  const comparison = (agrees: boolean, reversed: boolean) => ({
    saved: { coverage: 0, centre: null },
    normal: { coverage: 0, centre: 0 },
    inverted: { coverage: 0, centre: 0 },
    agrees,
    reversed,
  });
  const error = "Saved ink did not agree with the prepared picture";

  it("is ok for ink that agrees the first time", () => {
    expect(inkStatus(comparison(true, false))).toEqual({ status: "ok" });
  });

  it("is corrected for reversed ink that agrees the second time", () => {
    expect(inkStatus(comparison(false, true), comparison(true, false))).toEqual(
      { status: "corrected" },
    );
  });

  it("fails otherwise, and says why", () => {
    for (const [first, second] of [
      [comparison(false, false), undefined],
      [comparison(false, true), comparison(false, false)],
      [comparison(false, true), comparison(true, true)],
      [comparison(true, true), undefined],
    ] as const)
      expect(inkStatus(first, second)).toEqual({ status: "failed", error });
  });
});
