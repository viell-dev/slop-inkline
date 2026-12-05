import { describe, expect, it } from "vitest";
import { actionList, parseAction } from "../../hand-copy/support/actions.ts";

describe("parseAction", () => {
  it("gives back each kind of action as it was written", () => {
    const actions = [
      { shot: "/out/a.png", clip: [0, 0, 10, 10], scale: 2 },
      { look: "/out/b.png", step: 5 },
      { move: [1, 2] },
      { wheel: [1, 2], deltaY: 120 },
      { click: "here", count: 2, shift: true },
      { stroke: ["here", [3, 4]], shift: [false, true] },
      { key: "Mod+Shift+Z" },
      { type: "text" },
      { waitFor: "editor", timeout: 100 },
      { wait: 300 },
      { hand: { speed: 600, wobble: 1.2, seed: 7 } },
      { clipboard: "/examples/a.png" },
      { drop: "/examples/a.png", at: [5, 5] },
      { eval: "1 + 1" },
      { label: "a1-letter-1", note: "left bar first" },
      { label: null },
      { window: "Settings", timeout: 2000 },
      { window: null },
      { click: [1, 2], comment: "kept, as the log keeps it" },
    ];
    for (const action of actions) expect(parseAction(action)).toBe(action);
  });

  it("refuses a label that is not a single-line name, as before", () => {
    const message = "label must be a nonempty single-line name or null";
    for (const label of ["", "  ", "a\tb", "a\nb", "(none)", 3])
      expect(() => parseAction({ label })).toThrow(message);
    expect(() => parseAction({ label: "a", note: 1 })).toThrow(
      "label note must be a string",
    );
  });

  it("refuses a window that is not a title, as before", () => {
    expect(() => parseAction({ window: 1 })).toThrow(
      'window must be a title\'s start, "main", or null',
    );
  });

  it("refuses an action whose fields are of the wrong kind", () => {
    for (const action of [
      { click: [1] },
      { click: [1, 2], count: 0 },
      { click: [1, 2], shift: "yes" },
      { stroke: [] },
      { stroke: [[1, 2], "here"] },
      { stroke: [[1, 2]], shift: [1] },
      { move: "here" },
      { shot: "/out/a.png", clip: [0, 0, 1] },
      { look: "/out/a.png", step: 0 },
      { wheel: [1, 2] },
      { key: "" },
      { wait: -1 },
      { hand: { speed: "fast" } },
      { drop: "/a.png" },
    ])
      expect(() => parseAction(action)).toThrow(JSON.stringify(action));
    expect(() => parseAction({ waitFor: "settings" })).toThrow(
      "waitFor needs editor or note and a positive timeout in milliseconds",
    );
  });

  it("says which action it does not know", () => {
    expect(() => parseAction({ jump: 1 })).toThrow('unknown action {"jump":1}');
    expect(() => parseAction("click")).toThrow('unknown action "click"');
  });
});

describe("actionList", () => {
  it("takes an array and refuses anything else", () => {
    expect(actionList([])).toEqual([]);
    expect(() => actionList({ click: [1, 2] })).toThrow(
      "The actions must be a JSON array",
    );
  });
});
