// Makes synthetic example symbols, of the kinds that invented scripts show,
// for trying the hand-copying test without anyone's symbols and for showing a
// finding in public. Every picture comes from a seed, so the same command
// gives the same set anywhere. They are white on transparency, as symbols
// extracted from a game usually are.
//
//   node test/hand-copy/synthetic.mjs <out dir> [--seed 1] [--each 6]
//       [--size 200] [--kinds blocks,lattice,dense,pixels,brush]
//
// The kinds:
//   blocks   a symbol cut out of a solid square, on a coarse grid of cells
//   lattice  thin lines on a lattice, in families that differ by one line
//   dense    a sign of many strokes, in three parts
//   pixels   a small sign of pixels, with a mark at a fixed height
//   brush    a few flowing strokes that swell and taper
//
// It also writes <out dir>-sheet.png, the set on a dark ground, to look at,
// and <out dir>-families.json, which says what each family varies.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { mulberry32 } from "./support/random.ts";

const [out, ...flags] = process.argv.slice(2);
// A first argument that is a flag, as `--help` is, would name the folder.
if (out === undefined || out.startsWith("-")) {
  console.error(
    "usage: node synthetic.mjs <out dir> [--seed 1] [--each 6] [--size 200] [--kinds blocks,lattice,dense,pixels,brush]",
  );
  process.exit(2);
}
const flag = (name, fallback) => {
  const at = flags.indexOf(`--${name}`);
  return at === -1 ? fallback : flags[at + 1];
};
const seed = Number(flag("seed", 1));
const each = Number(flag("each", 6));
const size = Number(flag("size", 200));
const kindsAt = flags.indexOf("--kinds");
const nextFlag = flags.findIndex(
  (flag, i) => i > kindsAt && flag.startsWith("--"),
);
const kinds = (
  kindsAt === -1
    ? ["blocks,lattice,dense,pixels,brush,marks,holes,gaps,frames,parts,cuts"]
    : flags.slice(kindsAt + 1, nextFlag === -1 ? undefined : nextFlag)
).flatMap((list) => list.split(","));
if (
  !Number.isSafeInteger(seed) ||
  !Number.isSafeInteger(each) ||
  each < 1 ||
  !Number.isSafeInteger(size) ||
  size < 1 ||
  kinds.length === 0 ||
  kinds.includes("") ||
  kinds.some(
    (kind) =>
      ["marks", "holes", "gaps", "frames", "parts", "cuts"].includes(kind) &&
      size < 32,
  )
)
  throw new Error(
    "Expected an integer seed, positive integer each and size, and size at least 32 for the named families",
  );
if (new Set(kinds).size !== kinds.length)
  throw new Error("Duplicate synthetic kind");

/** A square of ink coverage, 0 to 1, drawn on with round-ended lines. */
class Ink {
  constructor(side) {
    this.side = side;
    this.cover = new Float32Array(side * side);
  }

  /** A line from one point to another, `width` wide, with round ends. */
  line([x0, y0], [x1, y1], width) {
    const half = width / 2;
    const left = Math.max(0, Math.floor(Math.min(x0, x1) - half - 1));
    const right = Math.min(
      this.side - 1,
      Math.ceil(Math.max(x0, x1) + half + 1),
    );
    const top = Math.max(0, Math.floor(Math.min(y0, y1) - half - 1));
    const bottom = Math.min(
      this.side - 1,
      Math.ceil(Math.max(y0, y1) + half + 1),
    );
    const dx = x1 - x0;
    const dy = y1 - y0;
    const length = dx * dx + dy * dy;
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const px = x + 0.5 - x0;
        const py = y + 0.5 - y0;
        const along =
          length === 0
            ? 0
            : Math.min(1, Math.max(0, (px * dx + py * dy) / length));
        const distance = Math.hypot(px - along * dx, py - along * dy);
        const cover = Math.min(1, Math.max(0, half - distance + 0.5));
        const at = y * this.side + x;
        if (cover > this.cover[at]) this.cover[at] = cover;
      }
    }
  }

  /** A curve through sampled points, with a width for each. */
  curve(point, width, steps = 48) {
    let last = point(0);
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const next = point(t);
      this.line(last, next, width(t));
      last = next;
    }
  }

  /** A filled rectangle of whole pixels; `value` 0 cuts it out again. */
  fill(x0, y0, x1, y1, value = 1) {
    for (let y = Math.round(y0); y < Math.round(y1); y++) {
      for (let x = Math.round(x0); x < Math.round(x1); x++) {
        if (x >= 0 && y >= 0 && x < this.side && y < this.side) {
          this.cover[y * this.side + x] = value;
        }
      }
    }
  }
}

/** A solid square with a channel of cells cut out of it. */
function blocks(random, side) {
  const cells = 11;
  const cell = side / cells;
  const ink = new Ink(side);
  ink.fill(0, 0, side, side);
  const cut = (column, row) => {
    ink.fill(
      column * cell,
      row * cell,
      (column + 1) * cell,
      (row + 1) * cell,
      0,
    );
  };
  // The channel walks between the nodes at odd cells, and starts or ends at
  // an edge, so that it reads as a path into the square.
  const nodes = [1, 3, 5, 7, 9];
  let column = nodes[Math.floor(random() * 5)];
  let row = nodes[Math.floor(random() * 5)];
  const seen = new Set([`${column},${row}`]);
  cut(column, row);
  if (random() < 0.7) {
    // In from the nearest edge.
    if (row <= 5) for (let r = 0; r < row; r++) cut(column, r);
    else for (let r = cells - 1; r > row; r--) cut(column, r);
  }
  const steps = 3 + Math.floor(random() * 5);
  for (let step = 0; step < steps; step++) {
    const moves = [
      [2, 0],
      [-2, 0],
      [0, 2],
      [0, -2],
    ].filter(
      ([dc, dr]) =>
        column + dc >= 1 &&
        column + dc <= 9 &&
        row + dr >= 1 &&
        row + dr <= 9 &&
        !seen.has(`${column + dc},${row + dr}`),
    );
    if (moves.length === 0) break;
    const [dc, dr] = moves[Math.floor(random() * moves.length)];
    cut(column + dc / 2, row + dr / 2);
    column += dc;
    row += dr;
    cut(column, row);
    seen.add(`${column},${row}`);
  }
  if (random() < 0.4) {
    // Out through the nearest side.
    if (column <= 5) for (let c = 0; c < column; c++) cut(c, row);
    else for (let c = cells - 1; c > column; c--) cut(c, row);
  }
  return ink;
}

/**
 * Thin lines on a lattice of 60° angles, about a bar across the middle. A
 * family shares a base, and each member adds or leaves out one line, so that
 * its members are easy to take for each other.
 */
function latticeFamily(random, side, members) {
  const unit = side * 0.19;
  const centre = [side / 2, side / 2];
  const width = side * 0.045;
  const at = (i, j) => [
    centre[0] + i * unit * Math.cos(Math.PI / 6),
    centre[1] + j * unit * 0.5,
  ];
  // Lines above the bar and below it: stems, and slopes of 30°.
  const candidates = [
    [at(0, 0), at(0, -4)],
    [at(0, -2), at(1.6, -3.6)],
    [at(0, -2), at(-1.6, -3.6)],
    [at(0, -1), at(1.6, -2.6)],
    [at(0, -1), at(-1.6, -2.6)],
    [at(0, 1.2), at(0, 4)],
    [at(0, 1.2), at(1.6, 2.8)],
    [at(0, 1.2), at(-1.6, 2.8)],
    [at(0, 2.6), at(1.6, 1.0)],
    [at(0, 2.6), at(-1.6, 1.0)],
  ];
  const base = new Set();
  while (base.size < 3) base.add(Math.floor(random() * candidates.length));
  const symbols = [];
  const used = new Set();
  for (let member = 0; member < members; member++) {
    const lines = new Set(base);
    if (member > 0) {
      // One line more or one line fewer than the base, never twice the same.
      for (let tries = 0; tries < 40; tries++) {
        const pick = Math.floor(random() * candidates.length);
        const next = new Set(base);
        if (next.has(pick)) next.delete(pick);
        else next.add(pick);
        const key = [...next].sort((a, b) => a - b).join(",");
        if (next.size >= 2 && !used.has(key)) {
          lines.clear();
          for (const line of next) lines.add(line);
          break;
        }
      }
    }
    used.add([...lines].sort((a, b) => a - b).join(","));
    const ink = new Ink(side);
    ink.line(at(-1.6, 0), at(1.6, 0), width);
    for (const line of lines) ink.line(...candidates[line], width);
    symbols.push(ink);
  }
  return symbols;
}

/** A sign of many thin strokes: three parts, each of a few strokes. */
function dense(random, side) {
  const ink = new Ink(side);
  const width = side * 0.032;
  const margin = side * 0.08;
  const middle = side / 2;
  const regions = [
    [margin, margin, middle - margin / 2, middle - margin / 2],
    [middle + margin / 2, margin, side - margin, middle - margin / 2],
    [margin, middle + margin / 2, side - margin, side - margin],
  ];
  const parts = [
    // A box, sometimes with a line across it.
    ([x0, y0, x1, y1]) => {
      ink.line([x0, y0], [x1, y0], width);
      ink.line([x1, y0], [x1, y1], width);
      ink.line([x1, y1], [x0, y1], width);
      ink.line([x0, y1], [x0, y0], width);
      if (random() < 0.6) {
        const y = y0 + (y1 - y0) * (0.35 + random() * 0.3);
        ink.line([x0, y], [x1, y], width);
      }
    },
    // A cross with a foot.
    ([x0, y0, x1, y1]) => {
      const x = (x0 + x1) / 2;
      const y = y0 + (y1 - y0) * 0.4;
      ink.line([x, y0], [x, y1], width);
      ink.line([x0, y], [x1, y], width);
      ink.line([x0 + (x1 - x0) * 0.2, y1], [x1 - (x1 - x0) * 0.2, y1], width);
    },
    // Three or four lines side by side.
    ([x0, y0, x1, y1]) => {
      const count = 3 + Math.floor(random() * 2);
      const upright = random() < 0.5;
      for (let line = 0; line < count; line++) {
        const t = line / (count - 1);
        if (upright) {
          const x = x0 + (x1 - x0) * t;
          ink.line([x, y0], [x, y1], width);
        } else {
          const y = y0 + (y1 - y0) * t;
          ink.line([x0, y], [x1, y], width);
        }
      }
    },
    // A roof over two dots and a line.
    ([x0, y0, x1, y1]) => {
      const x = (x0 + x1) / 2;
      ink.line([x0, y0 + (y1 - y0) * 0.45], [x, y0], width);
      ink.line([x, y0], [x1, y0 + (y1 - y0) * 0.45], width);
      const y = y0 + (y1 - y0) * 0.68;
      ink.line(
        [x0 + (x1 - x0) * 0.3, y],
        [x0 + (x1 - x0) * 0.3, y],
        width * 1.6,
      );
      ink.line(
        [x0 + (x1 - x0) * 0.7, y],
        [x0 + (x1 - x0) * 0.7, y],
        width * 1.6,
      );
      ink.line([x0, y1], [x1, y1], width);
    },
    // A half ring with a stroke through it.
    ([x0, y0, x1, y1]) => {
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      const radius = Math.min(x1 - x0, y1 - y0) / 2;
      const turn = random() * Math.PI * 2;
      ink.curve(
        (t) => [
          cx + radius * Math.cos(turn + t * Math.PI),
          cy + radius * Math.sin(turn + t * Math.PI),
        ],
        () => width,
      );
      ink.line([x0, y1], [x1, y0], width);
    },
  ];
  for (const region of regions) {
    parts[Math.floor(random() * parts.length)](region);
  }
  return ink;
}

/** A sign of pixels, five wide and seven tall, with a mark above or below. */
function pixels(random, side) {
  const ink = new Ink(side);
  const cell = side / 7;
  const left = (side - 5 * cell) / 2;
  const dot = (column, row) => {
    ink.fill(
      left + column * cell,
      row * cell,
      left + (column + 1) * cell,
      (row + 1) * cell,
    );
  };
  const mirrored = random() < 0.6;
  // The body is in rows 1 to 5; rows 0 and 6 are for the mark.
  for (let row = 1; row <= 5; row++) {
    for (let column = 0; column < (mirrored ? 3 : 5); column++) {
      if (random() < 0.55) {
        dot(column, row);
        if (mirrored) dot(4 - column, row);
      }
    }
  }
  // A stem, so that the body holds together.
  const stem = Math.floor(random() * 5);
  for (let row = 1; row <= 5; row++) if (random() < 0.8) dot(stem, row);
  const mark = Math.floor(random() * 3);
  if (mark === 0) dot(Math.floor(random() * 5), 0);
  if (mark === 1) dot(Math.floor(random() * 5), 6);
  return ink;
}

/** Two or three flowing strokes that swell and taper, and sometimes a dot. */
function brush(random, side) {
  const ink = new Ink(side);
  const margin = side * 0.12;
  const span = side - margin * 2;
  const within = () => margin + random() * span;
  const strokes = 2 + Math.floor(random() * 2);
  for (let stroke = 0; stroke < strokes; stroke++) {
    // Each stroke crosses most of the box, from one side to the other, so
    // that the strokes do not knot into a blot.
    const across = random() < 0.5;
    const from = margin + random() * span * 0.25;
    const to = side - margin - random() * span * 0.25;
    const points = across
      ? [
          [from, within()],
          [from + span * 0.3, within()],
          [to - span * 0.3, within()],
          [to, within()],
        ]
      : [
          [within(), from],
          [within(), from + span * 0.3],
          [within(), to - span * 0.3],
          [within(), to],
        ];
    const thick = side * (0.06 + random() * 0.04);
    ink.curve(
      (t) => {
        const u = 1 - t;
        const weights = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
        return [0, 1].map((axis) =>
          points.reduce((sum, point, at) => sum + point[axis] * weights[at], 0),
        );
      },
      // Thin where the brush lands and lifts, thick between.
      (t) => thick * (0.3 + 0.7 * Math.sin(Math.PI * Math.min(1, t * 1.15))),
    );
  }
  if (random() < 0.5) {
    const at = [within(), within()];
    ink.line(at, at, side * 0.1);
  }
  return ink;
}

function marks(random, side) {
  const slant = (random() - 0.5) * 0.12;
  return ["plain", "dot", "1 tick", "2 ticks", "3 ticks"].map((feature, i) => {
    const ink = new Ink(side);
    const stroke = (x, y, a, b) =>
      ink.line([x * side, y * side], [a * side, b * side], side * 0.028);
    stroke(0.13, 0.13, 0.13, 0.87);
    stroke(0.13, 0.87, 0.87, 0.87);
    stroke(0.87, 0.87, 0.87, 0.13);
    for (let row = 0; row < 6; row++) {
      const y = 0.17 + row * 0.072;
      stroke(0.13, y, 0.83, y + slant);
    }
    if (i === 1) stroke(0.38, 0.72, 0.38, 0.72);
    for (let tick = 0; tick < i - 1; tick++) {
      const x = 0.38 + tick * 0.12;
      stroke(x, 0.67, x, 0.77);
    }
    return { ink, feature };
  });
}

function holes(random, side) {
  const y = 0.38 + 0.14 * random();
  return ["plain", "small square hole", "notch open at the left"].map(
    (feature, i) => {
      const ink = new Ink(side);
      ink.fill(0.13 * side, 0.13 * side, 0.87 * side, 0.87 * side);
      if (i > 0) {
        const x = i === 1 ? 0.46 : 0.13;
        ink.fill(x * side, y * side, (x + 0.07) * side, (y + 0.07) * side, 0);
      }
      return { ink, feature };
    },
  );
}

function gaps(random, side) {
  const y = (0.32 + 0.23 * random()) * side;
  const middle = Math.floor(side / 2);
  return [0.03, 0.065, 0.12].map((fraction) => {
    const ink = new Ink(side);
    const gap = Math.round(side * fraction);
    const left = middle - Math.floor(gap / 2);
    ink.fill(0.12 * side, 0.12 * side, 0.22 * side, 0.88 * side);
    ink.fill(0.78 * side, 0.12 * side, 0.88 * side, 0.88 * side);
    ink.fill(0.22 * side, y, left, y + 0.1 * side);
    ink.fill(left + gap, y, 0.78 * side, y + 0.1 * side);
    return { ink, feature: `${gap} px gap in the middle bar`, gap };
  });
}

function frames(_random, side) {
  return ["four crossing lines", "arrow", "diamond", "empty"].map(
    (feature, i) => {
      const ink = new Ink(side);
      const stroke = (x, y, a, b) =>
        ink.line([x * side, y * side], [a * side, b * side], side * 0.035);
      stroke(0.13, 0.13, 0.87, 0.13);
      stroke(0.87, 0.13, 0.87, 0.87);
      stroke(0.87, 0.87, 0.13, 0.87);
      stroke(0.13, 0.87, 0.13, 0.13);
      if (i === 0) {
        stroke(0.36, 0.5, 0.64, 0.5);
        stroke(0.5, 0.36, 0.5, 0.64);
        stroke(0.4, 0.4, 0.6, 0.6);
        stroke(0.6, 0.4, 0.4, 0.6);
      } else if (i === 1) {
        stroke(0.36, 0.5, 0.64, 0.5);
        stroke(0.55, 0.41, 0.64, 0.5);
        stroke(0.64, 0.5, 0.55, 0.59);
      } else if (i === 2) {
        stroke(0.5, 0.36, 0.64, 0.5);
        stroke(0.64, 0.5, 0.5, 0.64);
        stroke(0.5, 0.64, 0.36, 0.5);
        stroke(0.36, 0.5, 0.5, 0.36);
      }
      return { ink, feature };
    },
  );
}

function parts(_random, side) {
  const size = Math.round(side * 0.27);
  const top = Math.floor((side - size) / 2);
  return [
    ["square", "square"],
    ["triangle", "triangle"],
    ["square", "triangle"],
  ].flatMap((shapes) =>
    [0.03, 0.1, 0.19].map((fraction) => {
      const ink = new Ink(side);
      const gap = Math.round(side * fraction);
      const left = Math.floor((side - 2 * size - gap) / 2);
      for (const [part, shape] of shapes.entries()) {
        const x = left + part * (gap + size);
        if (shape === "square") ink.fill(x, top, x + size, top + size);
        else {
          for (let row = 0; row < size; row++) {
            const inset = (size - 1 - row) / 2;
            ink.fill(x + inset, top + row, x + size - inset, top + row + 1);
          }
        }
      }
      return { ink, feature: `${shapes.join(" and ")}, ${gap} px gap`, gap };
    }),
  );
}

function cuts(_random, side) {
  return [1, 2, 3].map((count) => {
    const ink = new Ink(side);
    const min = Math.round(side * 0.13);
    const max = side - min;
    const width = Math.max(1, Math.round(side * 0.03));
    ink.fill(min, min, max, max);
    for (let cut = 1; cut <= count; cut++) {
      const x = Math.round(min + ((max - min) * cut) / (count + 1) - width / 2);
      ink.fill(x, min, x + width, max, 0);
    }
    return {
      ink,
      feature: `${count} cut-out ${count === 1 ? "line" : "lines"}`,
      cuts: count,
    };
  });
}

/** A PNG's bytes, for RGBA pixels. */
function png(width, height, rgba) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const framed = Buffer.alloc(body.length + 8);
    framed.writeUInt32BE(data.length, 0);
    body.copy(framed, 4);
    framed.writeUInt32BE(crc32(body), body.length + 4);
    return framed;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let row = 0; row < height; row++) {
    rgba.copy(
      raw,
      row * (width * 4 + 1) + 1,
      row * width * 4,
      (row + 1) * width * 4,
    );
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** White ink on transparency. */
function symbolPng(ink) {
  const rgba = Buffer.alloc(ink.side * ink.side * 4, 255);
  for (let at = 0; at < ink.cover.length; at++) {
    rgba[at * 4 + 3] = Math.round(ink.cover[at] * 255);
  }
  return png(ink.side, ink.side, rgba);
}

const made = [];
const terms = {
  marks: "secondary mark",
  holes: "cut-out",
  gaps: "gap width",
  frames: "inner mark",
  parts: "shapes and gap width",
  cuts: "number of cut-out lines",
};
const families = [];
const maxColumns = Math.max(
  ...kinds.map(
    (kind) =>
      ({ marks: 5, holes: 3, gaps: 3, frames: 4, parts: 9, cuts: 3 })[kind] ??
      each,
  ),
);
for (const [index, kind] of kinds.entries()) {
  const random = mulberry32(seed * 1000 + index);
  const family = { marks, holes, gaps, frames, parts, cuts }[kind];
  if (family) {
    const members = family(random, size).map(({ ink, ...member }, at) => {
      const name = `${kind}-${String(at + 1).padStart(2, "0")}`;
      made.push({ name, ink, row: index, column: at });
      return { file: `${name}.png`, ...member };
    });
    families.push({ kind, varies: terms[kind], members });
    continue;
  }
  let symbols;
  if (kind === "lattice") {
    // Families of three, so that look-alikes are in every set.
    symbols = [];
    while (symbols.length < each) {
      symbols.push(
        ...latticeFamily(random, size, Math.min(3, each - symbols.length)),
      );
    }
  } else {
    const make = { blocks, dense, pixels, brush }[kind];
    if (make === undefined) throw new Error(`no kind ${kind}`);
    symbols = Array.from({ length: each }, () => make(random, size));
  }
  for (const [at, ink] of symbols.entries()) {
    made.push({
      name: `${kind}-${String(at + 1).padStart(2, "0")}`,
      ink,
      row: index,
      column: at,
    });
  }
}

await mkdir(out, { recursive: true });
for (const { name, ink } of made) {
  await writeFile(path.join(out, `${name}.png`), symbolPng(ink));
}
// Beside the folder, not in it: the list says which feature each family
// varies, which an agent choosing symbols by eye should not be handed.
await writeFile(
  `${path.normalize(out).replace(/[\\/]$/, "")}-families.json`,
  JSON.stringify({ seed, size, families }, null, 2) + "\n",
);

// The sheet: every symbol on a dark ground, a row to a kind.
const gap = Math.round(size * 0.15);
const cellSide = size + gap;
const sheetWidth = maxColumns * cellSide + gap;
const sheetHeight = kinds.length * cellSide + gap;
const sheet = Buffer.alloc(sheetWidth * sheetHeight * 4);
for (let at = 0; at < sheetWidth * sheetHeight; at++) {
  sheet.set([30, 30, 30, 255], at * 4);
}
for (const { ink, column, row } of made) {
  const left = gap + column * cellSide;
  const top = gap + row * cellSide;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cover = ink.cover[y * size + x];
      const value = Math.round(30 + (255 - 30) * cover);
      sheet.set(
        [value, value, value, 255],
        ((top + y) * sheetWidth + left + x) * 4,
      );
    }
  }
}
const sheetPath = flag(
  "sheet",
  `${path.normalize(out).replace(/[\\/]$/, "")}-sheet.png`,
);
await mkdir(path.dirname(sheetPath), { recursive: true });
await writeFile(sheetPath, png(sheetWidth, sheetHeight, sheet));
console.log(`${String(made.length)} synthetic symbols in ${out}`);
