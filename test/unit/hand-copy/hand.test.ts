import { describe, expect, it } from "vitest";
import { parseKey, parseState } from "../../hand-copy/support/hand.ts";

describe("parseKey", () => {
  it("types a letter, upper case with Shift", () => {
    expect(parseKey("a")).toEqual({
      modifiers: [],
      key: "a",
      code: "KeyA",
      vk: 65,
      text: "a",
    });
    expect(parseKey("Shift+a")).toMatchObject({ key: "A", text: "A" });
  });

  it("types nothing with Control, and reads Mod and Ctrl as Control", () => {
    expect(parseKey("Mod+Shift+z")).toEqual({
      modifiers: ["Control", "Shift"],
      key: "Z",
      code: "KeyZ",
      vk: 90,
      text: undefined,
    });
    expect(parseKey("Shift+Ctrl+Mod+1").modifiers).toEqual([
      "Control",
      "Shift",
    ]);
    expect(parseKey("Alt+1")).toMatchObject({
      code: "Digit1",
      text: undefined,
    });
  });

  it("knows the named keys", () => {
    expect(parseKey("Enter")).toMatchObject({ code: "Enter", text: "\r" });
    expect(parseKey("Space")).toMatchObject({ key: " ", vk: 32, text: " " });
    expect(parseKey("Plus")).toMatchObject({ code: "Equal", key: "+" });
    expect(parseKey("Mod+ArrowLeft")).toMatchObject({
      key: "ArrowLeft",
      text: undefined,
    });
  });

  it("refuses a key or a modifier it does not know", () => {
    expect(() => parseKey("Hyper+a")).toThrow("no modifier Hyper");
    expect(() => parseKey("constructor+a")).toThrow("no modifier constructor");
    expect(() => parseKey("PageDown")).toThrow("no key PageDown");
  });
});

describe("parseState", () => {
  it("keeps what the state holds of the right type", () => {
    expect(
      parseState({
        at: [10, 20],
        speed: 600,
        wobble: 1,
        random: 42,
        label: "a1",
        note: "",
        polygon: "draft",
      }),
    ).toEqual({
      at: [10, 20],
      speed: 600,
      wobble: 1,
      random: 42,
      label: "a1",
      note: "",
      polygon: "draft",
    });
    expect(parseState({ label: null })).toEqual({ label: null });
  });

  it("drops what is not, and takes no state from anything but an object", () => {
    expect(
      parseState({ at: [1], speed: "fast", label: 3, polygon: null }),
    ).toEqual({});
    expect(parseState([1, 2])).toBeNull();
  });
});
