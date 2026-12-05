import { describe, expect, it } from "vitest";
import {
  exampleIndex,
  exampleNumber,
  exampleOptions,
  readmeLine,
  selectExamples,
} from "../../hand-copy/support/examples.ts";

describe("exampleOptions", () => {
  it("has the defaults that TOOLS.md gives", () => {
    expect(exampleOptions(["/examples", "/out/prep"])).toEqual({
      source: "/examples",
      out: "/out/prep",
      ground: "#1e1e1e",
      box: 240,
      columns: 6,
      rows: 4,
      pixelated: false,
      hideNames: false,
      match: /(?:)/u,
      limit: Infinity,
      sample: undefined,
      seed: 1,
    });
  });

  it("reads every flag", () => {
    expect(
      exampleOptions([
        "src",
        "out",
        "--ground",
        "#fff",
        "--box",
        "120",
        "--columns",
        "3",
        "--rows",
        "2",
        "--pixelated",
        "--hide-names",
        "--match",
        "^a",
        "--sample",
        "5",
        "--seed",
        "9",
      ]),
    ).toMatchObject({
      ground: "#fff",
      box: 120,
      columns: 3,
      rows: 2,
      pixelated: true,
      hideNames: true,
      match: /^a/u,
      sample: 5,
      seed: 9,
    });
    expect(exampleOptions(["src", "out", "--limit", "0"]).limit).toBe(0);
  });

  it("refuses a sample with a limit, or one that is not a positive integer", () => {
    const message =
      "--sample needs a positive integer and an integer seed; use either --sample or --limit";
    for (const flags of [
      ["--sample", "0"],
      ["--sample", "2.5"],
      ["--sample", "2", "--seed", "x"],
      ["--sample", "2", "--limit", "3"],
    ])
      expect(() => exampleOptions(["src", "out", ...flags])).toThrow(message);
  });

  it("refuses sizes that are not whole numbers, and wrong folders", () => {
    expect(() => exampleOptions(["src", "out", "--box", "big"])).toThrow(
      "--box needs a whole number of at least 1, got big",
    );
    expect(() => exampleOptions(["src", "out", "--columns", "0"])).toThrow(
      "--columns",
    );
    expect(() =>
      exampleOptions(["src", "out", "--hide-names", "--seed", "1.5"]),
    ).toThrow("--seed needs a whole number, got 1.5");
    expect(() => exampleOptions(["src"])).toThrow("usage:");
    expect(() => exampleOptions(["a", "b", "c"])).toThrow("usage:");
  });
});

describe("selectExamples", () => {
  const options = exampleOptions(["src", "out"]);
  const files = Array.from({ length: 10 }, (_, i) => `s${String(i + 1)}.png`);

  it("takes the PNGs that match, in natural order, up to the limit", () => {
    expect(
      selectExamples(["b.PNG", "a10.png", "a9.png", "notes.txt"], options),
    ).toEqual(["a9.png", "a10.png", "b.PNG"]);
    expect(
      selectExamples(files, { ...options, match: /1/u, limit: 1 }),
    ).toEqual(["s1.png"]);
  });

  it("samples evenly across them, shifted by the seed's offset", () => {
    // mulberry32(1)'s first number, 0.627…, puts each pick 0.627 of the
    // way into its interval of 10 / 3.
    expect(selectExamples(files, { ...options, sample: 3 })).toEqual([
      "s3.png",
      "s6.png",
      "s9.png",
    ]);
    expect(selectExamples(files, { ...options, sample: 20 })).toEqual(files);
    expect(selectExamples([], { ...options, sample: 3 })).toEqual([]);
  });

  it("numbers the pictures in a seeded order of its own when names are hidden", () => {
    const hidden = { ...options, hideNames: true };
    const order = selectExamples(files, hidden);
    expect(order).not.toEqual(files);
    expect([...order].sort()).toEqual([...files].sort());
    expect(selectExamples(files, hidden)).toEqual(order);
    expect(selectExamples(files, { ...hidden, seed: 2 })).not.toEqual(order);
    // The same pictures as with their names shown, whatever the order.
    const sampled = selectExamples(files, { ...hidden, sample: 3 });
    expect([...sampled].sort()).toEqual(["s3.png", "s6.png", "s9.png"]);
  });
});

describe("exampleNumber", () => {
  it("pads to two digits, or as many as the last number has", () => {
    expect(exampleNumber(0, 9)).toBe("01");
    expect(exampleNumber(4, 120)).toBe("005");
  });
});

describe("exampleIndex", () => {
  const examples = [{ name: "01", file: "a.png", width: 30, height: 40 }];

  it("maps the numbers to the files and their sizes", () => {
    expect(exampleIndex(examples, false)).toEqual({
      index: "number\tfile\twidth\theight\n01\ta.png\t30\t40\n",
      names: undefined,
    });
  });

  it("keeps the files' names apart when they are hidden", () => {
    expect(exampleIndex(examples, true)).toEqual({
      index: "number\twidth\theight\n01\t30\t40\n",
      names: "number\tfile\n01\ta.png\n",
    });
  });
});

describe("readmeLine", () => {
  it("names the folder's README, and says when it has none", () => {
    expect(readmeLine(["a.png", "ReadMe.md", "b.png"])).toBe(
      "The folder has a ReadMe.md: it may say how the pictures are meant to be seen.",
    );
    expect(readmeLine(["README"])).toContain("has a README:");
    expect(readmeLine(["a.png", "readme-old.png", "notes.txt"])).toBe(
      "The folder has no README.",
    );
  });
});
