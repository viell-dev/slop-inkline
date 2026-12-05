import { describe, expect, it } from "vitest";
import {
  briefRuns,
  compareWeights,
  isSolid,
  measureRequest,
  measureTable,
  type Measured,
} from "../../hand-copy/support/measure.ts";
import { heightShares, measureMask } from "../../hand-copy/support/pixels.ts";

const usage =
  "Specify saved names [--against <file.png>], --pair <name>=<file.png> [...], or --picture <file.png>; --zoom measures one image";

describe("measureRequest", () => {
  it("takes saved names with or without .ink.png", () => {
    expect(measureRequest(["a", "B.INK.PNG", "--table"])).toMatchObject({
      names: ["a", "B"],
      picture: undefined,
      comparing: false,
      table: true,
      local: [],
    });
  });

  it("takes a box as one argument or as four", () => {
    for (const args of [
      ["a", "--box", "4,8,20,48"],
      ["a", "--box", "4", "8", "20", "48"],
    ])
      expect(measureRequest(args).selection.box).toEqual([4, 8, 20, 48]);
    expect(measureRequest(["a", "--row", "3", "--column", "0"])).toMatchObject({
      selection: { row: 3, column: 0 },
      local: ["row", "column"],
    });
  });

  it("takes pairs, each with its own picture", () => {
    const request = measureRequest([
      "--pair",
      "a.ink.png=/out/01.png",
      "--pair",
      "b=/out/02.png",
      "--ink",
      "light",
    ]);
    expect(request).toMatchObject({
      names: ["a", "b"],
      comparing: true,
      ink: "light",
    });
    expect([...request.pairs]).toEqual([
      ["a", "/out/01.png"],
      ["b", "/out/02.png"],
    ]);
  });

  it("refuses pairs without a name or a picture, or twice the same", () => {
    const message =
      "--pair needs a unique saved name and a picture: <name>=<file.png>";
    for (const pairs of [["=x.png"], ["a="], ["a"], ["a=1.png", "a=2.png"]])
      expect(() =>
        measureRequest(pairs.flatMap((pair) => ["--pair", pair])),
      ).toThrow(message);
  });

  it("refuses requests that mix what they measure", () => {
    for (const args of [
      [],
      ["a", "--picture", "p.png"],
      ["--pair", "a=1.png", "b"],
      ["--pair", "a=1.png", "--against", "2.png"],
      ["a", "--ink", "light"],
      ["--picture", "p.png", "--ink", "grey"],
      ["--picture", "p.png", "--against", "e.png"],
      ["a", "b", "--zoom", "/out/z.png"],
    ])
      expect(() => measureRequest(args)).toThrow(usage);
  });

  it("refuses a table to JSON, bad coordinates, and a bad brief", () => {
    expect(() => measureRequest(["a", "--table", "--out", "m.json"])).toThrow(
      "--table writes TSV; use a .tsv output file or omit --table",
    );
    expect(() => measureRequest(["a", "--row", "1.5"])).toThrow(
      "Expected a nonnegative integer coordinate, got 1.5",
    );
    expect(() => measureRequest(["a", "--box", "1,2,3"])).toThrow(
      "--box needs x0,y0,x1,y1",
    );
    const brief =
      "--brief needs one image and one of --row, --column, or --box";
    expect(() => measureRequest(["a", "--brief"])).toThrow(brief);
    expect(() =>
      measureRequest(["a", "--brief", "--row", "1", "--column", "1"]),
    ).toThrow(brief);
    expect(() => measureRequest(["a", "b", "--brief", "--row", "1"])).toThrow(
      brief,
    );
  });
});

describe("compareWeights", () => {
  const example = { weight: 0.1, coverage: 0.3 };

  it("calls a symbol lighter, the same, or heavier than its example", () => {
    expect(compareWeights({ weight: 0.06, coverage: 0.2 }, example)).toEqual({
      exampleWeight: 0.1,
      weightRatio: 0.6,
      solid: null,
      weightMatch: "lighter",
    });
    expect(
      compareWeights({ weight: 0.1, coverage: 0.2 }, example).weightMatch,
    ).toBe("same");
    expect(
      compareWeights({ weight: 0.16, coverage: 0.2 }, example).weightMatch,
    ).toBe("heavier");
  });

  it("gives no match where both are solid, but still the ratio", () => {
    expect(
      compareWeights(
        { weight: 0.6, coverage: 0.6 },
        { weight: 0.3, coverage: 0.9 },
      ),
    ).toEqual({
      exampleWeight: 0.3,
      weightRatio: 2,
      solid: "both",
      weightMatch: null,
    });
  });

  it("says which one is solid, and still matches the two", () => {
    // Lines run together into a block, and a block copied as its outline.
    expect(compareWeights({ weight: 0.5, coverage: 0.6 }, example)).toEqual({
      exampleWeight: 0.1,
      weightRatio: 5,
      solid: "copy",
      weightMatch: "heavier",
    });
    expect(
      compareWeights(
        { weight: 0.06, coverage: 0.25 },
        { weight: 0.9, coverage: 0.95 },
      ),
    ).toMatchObject({ solid: "example", weightMatch: "lighter" });
    // The same lines at a smaller size, where the brush covers more.
    expect(
      compareWeights({ weight: 0.14, coverage: 0.55 }, example),
    ).toMatchObject({ solid: "copy", weightMatch: "same" });
  });

  it("takes a thick part for solid, whatever it fills of its box", () => {
    // Two triangles side by side: under half of their box, and thick.
    const triangles = { weight: 0.63, coverage: 0.42 };
    expect(isSolid(triangles)).toBe(true);
    expect(isSolid({ weight: 0.25, coverage: 0.5 })).toBe(false);
    expect(compareWeights(triangles, triangles)).toMatchObject({
      solid: "both",
      weightMatch: null,
    });
  });

  it("refuses an example without ink", () => {
    expect(() => compareWeights(example, { weight: 0, coverage: 0 })).toThrow(
      "The example has no measurable ink weight",
    );
  });
});

/** A measured 4 × 2 picture with ink in its middle two columns. */
function measured(fields: Partial<Measured> = {}): Measured {
  const share = [0, 1, 1, 0, 0, 1, 1, 0];
  return {
    ...heightShares({ ...measureMask(share, 4, 2), width: 4, height: 2 }),
    ...fields,
  };
}

describe("briefRuns", () => {
  it("lists the runs of a row in order", () => {
    const symbol = measured({
      row: {
        y: 0,
        ink: [{ start: 1, end: 3, width: 2 }],
        ground: [
          { start: 0, end: 1, width: 1 },
          { start: 3, end: 4, width: 1 },
        ],
      },
    });
    expect(briefRuns(symbol, ["row"])).toBe(
      "0\t1\t1\tground\n1\t3\t2\tink\n3\t4\t1\tground\n",
    );
  });

  it("lists nothing for a box without a gap", () => {
    expect(
      briefRuns(
        measured({ box: { bounds: [0, 0, 4, 2], narrowestGap: null } }),
        ["box"],
      ),
    ).toBe("");
  });
});

describe("measureTable", () => {
  it("writes a line for each image, three decimals for fractions", () => {
    const [header, line] = measureTable({ a: measured() }, false, []).split(
      "\n",
    );
    expect(header?.split("\t")).toEqual([
      "name",
      "top",
      "bottom",
      "height",
      "width",
      "line share",
      "thinnest",
      "median",
      "faint share",
      "weight",
      "coverage",
    ]);
    expect(line?.split("\t")).toEqual([
      "a",
      "0",
      "2",
      "2",
      "2",
      "1",
      "1",
      "1",
      "0",
      "0.500",
      "1",
    ]);
  });

  it("adds the comparison and the local measurements as JSON", () => {
    const symbol = measured({
      ...compareWeights(
        { weight: 0.5, coverage: 1 },
        { weight: 0.25, coverage: 0.8 },
      ),
      row: { y: 0, ink: [], ground: [] },
    });
    const [header, line] = measureTable({ a: symbol }, true, ["row"]).split(
      "\n",
    );
    expect(header?.split("\t").slice(9)).toEqual([
      "weight ratio",
      "weight match",
      "solid",
      "weight",
      "example weight",
      "coverage",
      "row",
    ]);
    expect(line?.split("\t").slice(9)).toEqual([
      "2",
      "",
      "both",
      "0.500",
      "0.250",
      "1",
      '{"y":0,"ink":[],"ground":[]}',
    ]);
  });

  it("marks what an image lacks with a dash", () => {
    const empty = {
      ...heightShares({ ...measureMask([0], 1, 1), width: 1, height: 1 }),
    };
    expect(measureTable({ e: empty }, false, ["box"]).split("\n")[1]).toBe(
      "e\t–\t–\t0\t0\t0\t0\t0\t0\t0\t0\t–",
    );
  });
});
