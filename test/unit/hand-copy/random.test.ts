import { describe, expect, it } from "vitest";
import {
  mulberry32,
  parseSample,
  sampleSlots,
  seededRandom,
} from "../../hand-copy/support/random.ts";

describe("mulberry32", () => {
  it("gives the same numbers for a seed on any machine", () => {
    const random = mulberry32(1);
    expect([random(), random(), random()]).toEqual([
      0.6270739405881613, 0.002735721180215478, 0.5274470399599522,
    ]);
  });
});

describe("seededRandom", () => {
  it("gives mulberry32's numbers", () => {
    const random = seededRandom(1);
    const reference = mulberry32(1);
    for (let i = 0; i < 5; i++) expect(random.next()).toBe(reference());
  });

  it("goes on with the same numbers from its state as a seed", () => {
    const random = seededRandom(7);
    random.next();
    random.next();
    const resumed = seededRandom(random.state());
    expect([resumed.next(), resumed.next()]).toEqual([
      random.next(),
      random.next(),
    ]);
  });
});

describe("sampleSlots", () => {
  it("gives the same sample for a seed", () => {
    expect(sampleSlots([1, 2], { count: 6, seed: 3, include: [0, 9] })).toEqual(
      [1, 2, 0, 9, 2, 1],
    );
    expect(sampleSlots(["a", "b", "c"], { count: 7, seed: 5 })).toEqual([
      "c",
      "a",
      "a",
      "c",
      "b",
      "c",
      "b",
    ]);
  });

  it("keeps every required item and fills the rest evenly from the pool", () => {
    for (let seed = 0; seed < 100; seed++) {
      const slots = sampleSlots(["a", "b"], {
        count: 8,
        seed,
        include: ["shape", "absent"],
      });
      const count = (item: string) =>
        slots.filter((slot) => slot === item).length;
      expect(slots).toHaveLength(8);
      expect([count("shape"), count("absent")]).toEqual([1, 1]);
      expect([count("a"), count("b")]).toEqual([3, 3]);
    }
  });

  it("counts a required item of the pool towards that item's share", () => {
    for (let seed = 0; seed < 100; seed++) {
      const slots = sampleSlots([{ id: "A1" }, { id: "A2" }], {
        count: 6,
        seed,
        include: [{ id: "A1" }],
      });
      expect(slots.filter(({ id }) => id === "A1")).toHaveLength(3);
    }
  });

  it("refuses a sample it cannot fill", () => {
    const message = "Invalid sample count, seed, or required slots";
    expect(() => sampleSlots([], { count: 1 })).toThrow(message);
    expect(() => sampleSlots([1], { count: 0 })).toThrow(message);
    expect(() => sampleSlots([1], { count: 1001 })).toThrow(message);
    expect(() => sampleSlots([1], { count: 1.5 })).toThrow(message);
    expect(() => sampleSlots([1], { count: 1, seed: 0.5 })).toThrow(message);
    expect(() => sampleSlots([1], { count: 1, include: [2, 3] })).toThrow(
      message,
    );
    expect(sampleSlots([], { count: 2, include: [1, 2] })).toHaveLength(2);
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
