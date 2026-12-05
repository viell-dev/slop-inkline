import { describe, expect, it } from "vitest";
import { isRecord, parseJson } from "../../hand-copy/support/json.ts";

describe("isRecord", () => {
  it("takes an object, and nothing else that JSON holds", () => {
    expect(isRecord({})).toBe(true);
    expect(isRecord({ a: 1 })).toBe(true);
    for (const value of [null, [], [{}], "text", 1, true, undefined])
      expect(isRecord(value), JSON.stringify(value)).toBe(false);
  });
});

describe("parseJson", () => {
  it("gives the value a text holds", () => {
    expect(parseJson('{"a": [1, null]}', "plan.json")).toEqual({
      a: [1, null],
    });
  });

  it("names the source of a text that is not JSON", () => {
    expect(() => parseJson("{", "plan.json")).toThrow("plan.json is not JSON");
  });
});
