import { describe, expect, it } from "vitest";
import { controls } from "../../../src/editor/control-table.ts";
import { quickStart } from "../../../src/editor/quick-start.ts";

describe("quickStart", () => {
  it("lists each control with a shortcut once, using the bound definition", () => {
    const actions = quickStart.sections.flatMap(({ entries }) =>
      entries.flatMap(({ actions = [] }) => actions),
    );
    const listed = actions.filter(({ keys }) => keys.length > 0);
    // Help names its own key above the list.
    const bound = controls.filter(
      ({ id, keys }) => keys.length > 0 && id !== "help",
    );
    expect(listed.map(({ id }) => id).sort()).toEqual(
      bound.map(({ id }) => id).sort(),
    );
    for (const action of listed) {
      expect(action, action.id).toBe(bound.find(({ id }) => id === action.id));
    }
  });
});
