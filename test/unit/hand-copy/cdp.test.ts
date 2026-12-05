import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import {
  evaluationSource,
  isScreenName,
  windowAdvice,
  windowWarnings,
} from "../../hand-copy/support/cdp.ts";

/** Runs the source as the page would, in a context of its own. */
function run(source: string): unknown {
  const result: unknown = runInNewContext(source);
  return result;
}

describe("evaluationSource", () => {
  it("calls a function with its argument as JSON", () => {
    const source = evaluationSource(
      (argument: { a: number }) => argument.a + 1,
      { a: 2 },
    );
    expect(source).toMatch(/^\(.*\)\(\{"a":2\}\)$/s);
    expect(run(source)).toBe(3);
  });

  it("passes undefined as undefined, not as nothing", () => {
    const source = evaluationSource(
      (argument?: number) => typeof argument,
      undefined,
    );
    expect(run(source)).toBe("undefined");
  });

  it("defines the helpers beside the function and passes them after", () => {
    function double(value: number): number {
      return value * 2;
    }
    function half(value: number): number {
      return value / 2;
    }
    const source = evaluationSource(
      (argument: number, first: typeof double) => first(argument) + half(1),
      5,
      [double, half],
    );
    expect(run(source)).toBe(10.5);
  });
});

describe("windowWarnings", () => {
  const full = {
    width: 1594,
    height: 976,
    dpr: 1,
    availableWidth: 1600,
    availableHeight: 1000,
  };

  it("says nothing of a lone window that fills its screen", () => {
    expect(windowWarnings(full, [])).toEqual([]);
  });

  it("names each other window and a main window tiled beside it", () => {
    expect(
      windowWarnings({ ...full, width: 797 }, ["Settings - vault"]),
    ).toEqual([
      "Another Obsidian window is open: Settings - vault",
      "The main window is 797 × 976 CSS px of a 1600 × 1000 CSS px screen.",
    ]);
  });

  it("allows the window manager's frame, up to 32 px", () => {
    expect(windowWarnings({ ...full, width: 1568, height: 968 }, [])).toEqual(
      [],
    );
    expect(windowWarnings({ ...full, height: 967 }, [])).toHaveLength(1);
  });
});

describe("windowAdvice", () => {
  it("says nothing with nothing to warn of", () => {
    expect(windowAdvice([])).toEqual([]);
  });

  it("gives each warning, and then how to close a window", () => {
    const lines = windowAdvice(["Another Obsidian window is open: Help"]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe("Warning: Another Obsidian window is open: Help");
    expect(lines[1]).toContain('{"window": "<the start of its title>"}');
  });
});

describe("isScreenName", () => {
  it("knows the editor and a note, and nothing else", () => {
    expect(["editor", "note", "Editor", null, 1].map(isScreenName)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});
