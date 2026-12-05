import { describe, expect, it } from "vitest";
import {
  makeSynthetic,
  parseSyntheticFlags,
} from "../../hand-copy/support/synthetic.ts";

const make = (...flags: string[]) => makeSynthetic(parseSyntheticFlags(flags));
type Picture = ReturnType<typeof make>["pictures"][number];

function pixel({ ink }: Picture, x: number, y: number): number {
  return ink.cover[y * ink.side + x] ?? 0;
}

/** Contiguous stretches of ink, as half-open horizontal ranges. */
function runs(picture: Picture, row: number): [number, number][] {
  const ranges: [number, number][] = [];
  let from: number | undefined;
  for (let x = 0; x <= picture.ink.side; x++) {
    if (x < picture.ink.side && pixel(picture, x, row) > 0) {
      from ??= x;
    } else if (from !== undefined) {
      ranges.push([from, x]);
      from = undefined;
    }
  }
  return ranges;
}

function gap(ranges: [number, number][]): number {
  const [left, right] = ranges;
  return left && right ? right[0] - left[1] : Infinity;
}

function widths(picture: Picture, row: number): number[] {
  return runs(picture, row).map(([from, to]) => to - from);
}

describe("synthetic flags", () => {
  it("accepts mixed comma and space-separated kinds, signed seeds and a sheet path", () => {
    expect(
      parseSyntheticFlags([
        "--kinds",
        "dense,brush",
        "marks",
        "--seed",
        "-7",
        "--each",
        "2",
        "--sheet",
        "sheet.png",
      ]),
    ).toEqual({
      seed: -7,
      each: 2,
      size: 200,
      kinds: ["dense", "brush", "marks"],
      sheet: "sheet.png",
    });
  });

  it.each([
    ["--seed", "1.5"],
    ["--seed"],
    ["--seed", "9007199254740992"],
    ["--size", "0"],
    ["--size", "31"],
    ["--each", "-2"],
    ["--each", "2.5"],
    ["--kinds"],
    ["--kinds", ""],
    ["--kinds", "brush,"],
  ])("rejects invalid numbers and kind lists (%j %j)", (...flags) => {
    expect(() => parseSyntheticFlags(flags)).toThrow(
      "Expected an integer seed, positive integer each and size, and size at least 32 for the named families",
    );
  });

  it("refuses duplicate and unknown kinds and unrecognized options", () => {
    expect(() => parseSyntheticFlags(["--kinds", "blocks", "blocks"])).toThrow(
      "Duplicate synthetic kind",
    );
    expect(() => parseSyntheticFlags(["--kinds", "nope"])).toThrow(
      "no kind nope",
    );
    expect(() => parseSyntheticFlags(["--bogus"])).toThrow(
      "Unknown synthetic option --bogus",
    );
  });
});

describe("makeSynthetic", () => {
  it("produces the same pixels twice in-process and different pixels for different seeds", () => {
    const pictures = (seed: string) =>
      make("--seed", seed, "--each", "3", "--size", "40").pictures;
    const first = pictures("1");
    expect(pictures("1")).toEqual(first);
    const changed = pictures("7");
    expect(changed.map(({ name }) => name)).toEqual(
      first.map(({ name }) => name),
    );
    for (const prefix of ["blocks", "lattice", "dense", "pixels", "brush"]) {
      expect(
        changed.find(({ name }) => name === `${prefix}-01`)?.ink.cover,
      ).not.toEqual(
        first.find(({ name }) => name === `${prefix}-01`)?.ink.cover,
      );
    }
    expect(
      new Set(
        first
          .filter(({ name }) => name.startsWith("lattice"))
          .map(({ ink }) => ink.cover.join(",")),
      ).size,
    ).toBe(3);
  });

  it("sizes each picture and emits every member even with each set to one", () => {
    const { pictures, manifest, rowCount, maxColumns } = make(
      "--size",
      "64",
      "--each",
      "1",
    );
    expect(rowCount).toBe(11);
    expect(maxColumns).toBe(9);
    expect(pictures).toHaveLength(32);
    expect(
      manifest.families.map(({ kind, members }) => [kind, members.length]),
    ).toEqual([
      ["marks", 5],
      ["holes", 3],
      ["gaps", 3],
      ["frames", 4],
      ["parts", 9],
      ["cuts", 3],
    ]);
    for (const { ink } of pictures) {
      expect(ink.side).toBe(64);
      expect(ink.cover).toHaveLength(64 * 64);
      expect(ink.cover.some((cover) => cover > 0)).toBe(true);
    }
  });

  it("puts the stated gaps and cut counts in the pixels", () => {
    const { pictures, manifest } = make(
      "--size",
      "100",
      "--kinds",
      "gaps,parts,cuts",
    );
    const inspected = new Map(
      pictures.map((picture) => [`${picture.name}.png`, picture]),
    );
    for (const family of manifest.families) {
      for (const member of family.members) {
        const picture = inspected.get(member.file);
        if (!picture) throw new Error(`Missing ${member.file}`);
        if (family.kind === "cuts") {
          expect(runs(picture, 50).length - 1).toBe(member.cuts);
        } else if (family.kind === "parts") {
          expect(gap(runs(picture, 62))).toBe(member.gap);
          const shapes = widths(picture, 36).map((w) =>
            w === 27 ? "square" : "triangle",
          );
          expect(member.feature).toBe(
            `${shapes.join(" and ")}, ${String(member.gap)} px gap`,
          );
          expect(widths(picture, 62)).toEqual([27, 27]);
        } else {
          const gaps = Array.from({ length: 76 }, (_, row) =>
            gap(runs(picture, row + 12)),
          );
          expect(Math.min(...gaps)).toBe(member.gap);
          expect(member.feature).toBe(
            `${String(member.gap)} px gap in the middle bar`,
          );
        }
      }
    }
  });

  it("draws the stated marks, holes and inner frame variations", () => {
    const { pictures, manifest } = make(
      "--size",
      "100",
      "--kinds",
      "marks,holes,frames",
    );
    const checked = new Map(
      pictures.map((picture) => [`${picture.name}.png`, picture]),
    );
    for (const { kind, members } of manifest.families) {
      const covered = new Set<string>();
      for (const { file, feature } of members) {
        const picture = checked.get(file);
        if (!picture) throw new Error(`Missing ${file}`);
        covered.add(picture.ink.cover.join(","));
        if (kind === "marks") {
          const middle = runs(picture, 71).filter(([x]) => x > 20 && x < 80);
          if (feature === "plain") expect(middle).toHaveLength(0);
          else if (feature === "dot") {
            expect(middle).toHaveLength(1);
            expect(pixel(picture, 37, 67)).toBe(0);
          } else {
            expect(middle).toHaveLength(Number(feature[0]));
            expect(pixel(picture, 37, 67)).toBeGreaterThan(0);
          }
        } else if (kind === "holes") {
          const middle = Array.from({ length: 74 }, (_, row) =>
            runs(picture, row + 13),
          );
          if (feature === "plain")
            expect(
              middle.every((row) => row.length === 1 && row[0]?.[0] === 13),
            ).toBe(true);
          if (feature === "small square hole")
            expect(middle.some((row) => gap(row) === 7)).toBe(true);
          if (feature === "notch open at the left")
            expect(
              middle.some((row) => row.length === 1 && row[0]?.[0] === 20),
            ).toBe(true);
        } else if (feature === "four crossing lines") {
          expect(pixel(picture, 49, 49)).toBeGreaterThan(0);
          expect(pixel(picture, 44, 44)).toBeGreaterThan(0);
        } else if (feature === "arrow") {
          expect(pixel(picture, 49, 49)).toBeGreaterThan(0);
          expect(pixel(picture, 44, 44)).toBe(0);
        } else if (feature === "diamond") {
          expect(pixel(picture, 49, 49)).toBe(0);
          expect(pixel(picture, 42, 42)).toBeGreaterThan(0);
        } else {
          expect(
            Array.from({ length: 30 }, (_, row) =>
              runs(picture, row + 35).every(([x]) => x < 30 || x > 70),
            ).every(Boolean),
          ).toBe(true);
        }
      }
      expect(covered.size).toBe(members.length);
    }
  });
});
