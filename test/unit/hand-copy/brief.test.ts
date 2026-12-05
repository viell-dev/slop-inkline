import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  inferPacketLines,
  parsePacketLayout,
  planPacket,
} from "../../hand-copy/support/brief.ts";
import { layoutFromKey, parseLayoutKey } from "../../hand-copy/support/page.ts";

describe("planPacket", () => {
  const template = "The note is {NOTE}.{VIEW}\n\n{SHEETS}\n";
  const options = {
    note: "capture.png",
    sheets: "sheets",
    readerDir: "packet",
    enlarged: 3,
    sealed: true,
  };

  it("uses neutral names and includes the font control last on a sealed packet", () => {
    const lines = inferPacketLines([
      "control.png",
      "B.png",
      "A.png",
      "key.json",
    ]);
    const { copies, brief } = planPacket(template, lines, options);
    expect(brief).toBe(
      "The note is note.png.\n\n- Line A: sheet-A.png\n- Line B: sheet-B.png\n- Line C: sheet-C.png\n",
    );
    expect(copies).toEqual([
      { from: "capture.png", to: path.resolve("packet/note.png") },
      {
        from: path.join("sheets", "A.png"),
        to: path.resolve("packet/sheet-A.png"),
      },
      {
        from: path.join("sheets", "B.png"),
        to: path.resolve("packet/sheet-B.png"),
      },
      {
        from: path.join("sheets", "control.png"),
        to: path.resolve("packet/sheet-C.png"),
      },
    ]);
  });

  it("describes enlargement and maps a layout without a control to its sheet", () => {
    const lines = parsePacketLayout(
      {
        lines: [
          { label: "A", type: "run", symbols: ["demo"] },
          { label: "C", set: "B", symbols: ["copy"] },
        ],
      },
      "layout.json",
    );
    const { copies, brief } = planPacket(template, lines, {
      ...options,
      sealed: false,
    });
    expect(brief).toBe(
      `The note is ${path.resolve("packet/note.png")}.\n\n` +
        "The screenshot is enlarged 3 times. Each pixel is a 3 by 3 block. " +
        "It shows no more detail than the screen did, only bigger, as when a person leans closer.\n\n" +
        `- Line C: ${path.resolve("packet/sheet-C.png")}\n`,
    );
    expect(copies.at(-1)?.from).toBe(path.join("sheets", "B.png"));
  });

  it("labels the font control as the note's layout does, whatever the sets", () => {
    // The layout takes the first letter no set has, which is not always the
    // one after the last.
    for (const sets of [["A", "B"], ["B"], ["A", "C"], ["Z"]]) {
      const key = parseLayoutKey(
        {
          sets: Object.fromEntries(
            sets.map((set) => [
              set,
              { sheet: { 1: `${set}1` }, symbols: {}, line: [`${set}1`] },
            ]),
          ),
          control: { sheet: { 1: "ᐁ" }, line: ["ᐁ"] },
        },
        "key.json",
      );
      const copies = Object.fromEntries(
        sets.map((set) => [`${set}1`, { name: `${set}1` }]),
      );
      const note = layoutFromKey(key, copies).lines.map(({ label }) => label);
      const packet = inferPacketLines([
        ...sets.map((set) => `${set}.png`),
        "control.png",
      ]).map(({ label }) => label);
      expect(packet, sets.join()).toEqual(note);
    }
  });

  it("refuses malformed layouts and empty, unsafe or repeated labels", () => {
    expect(() => parsePacketLayout({}, "broken.json")).toThrow(
      "broken.json must hold a list of layout lines",
    );
    expect(() => parsePacketLayout({ lines: [3] }, "broken.json")).toThrow(
      "broken.json has an invalid packet layout line",
    );
    expect(() => inferPacketLines(["control.png"])).toThrow(
      "The sheets directory has no sets",
    );
    expect(() => planPacket(template, [], options)).toThrow(
      "No matching lines in the packet",
    );
    for (const files of [["../A.png"], ["A.png", "A.png"]]) {
      expect(() =>
        planPacket(template, inferPacketLines(files), options),
      ).toThrow("Invalid or repeated packet label");
    }
  });
});
