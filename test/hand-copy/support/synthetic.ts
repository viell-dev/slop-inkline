import { parseArgs } from "node:util";
import { crc32, deflateSync } from "node:zlib";
import { mulberry32 } from "./random.ts";

type Point = [number, number];
type Region = [number, number, number, number];
type Random = () => number;

function pick<T>(items: readonly T[], random: Random): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error("No synthetic choice is available");
  return item;
}

/** A square of ink coverage, 0 to 1, drawn on with round-ended lines. */
class Ink {
  readonly side: number;
  readonly cover: Float32Array;

  constructor(side: number) {
    this.side = side;
    this.cover = new Float32Array(side * side);
  }

  /** A line from one point to another, `width` wide, with round ends. */
  line([x0, y0]: Point, [x1, y1]: Point, width: number) {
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
        if (cover > (this.cover[at] ?? 0)) this.cover[at] = cover;
      }
    }
  }

  /** A curve through sampled points, with a width for each. */
  curve(point: (t: number) => Point, width: (t: number) => number, steps = 48) {
    let last = point(0);
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const next = point(t);
      this.line(last, next, width(t));
      last = next;
    }
  }

  /** A filled rectangle of whole pixels; `value` 0 cuts it out again. */
  fill(x0: number, y0: number, x1: number, y1: number, value = 1) {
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
function blocks(random: Random, side: number) {
  const cells = 11;
  const cell = side / cells;
  const ink = new Ink(side);
  ink.fill(0, 0, side, side);
  const cut = (column: number, row: number) => {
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
  let column = pick(nodes, random);
  let row = pick(nodes, random);
  const seen = new Set([`${String(column)},${String(row)}`]);
  cut(column, row);
  if (random() < 0.7) {
    // In from the nearest edge.
    if (row <= 5) for (let r = 0; r < row; r++) cut(column, r);
    else for (let r = cells - 1; r > row; r--) cut(column, r);
  }
  const directions: Point[] = [
    [2, 0],
    [-2, 0],
    [0, 2],
    [0, -2],
  ];
  const steps = 3 + Math.floor(random() * 5);
  for (let step = 0; step < steps; step++) {
    const moves = directions.filter(
      ([dc, dr]) =>
        column + dc >= 1 &&
        column + dc <= 9 &&
        row + dr >= 1 &&
        row + dr <= 9 &&
        !seen.has(`${String(column + dc)},${String(row + dr)}`),
    );
    if (moves.length === 0) break;
    const [dc, dr] = pick(moves, random);
    cut(column + dc / 2, row + dr / 2);
    column += dc;
    row += dr;
    cut(column, row);
    seen.add(`${String(column)},${String(row)}`);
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
function latticeFamily(random: Random, side: number, members: number) {
  const unit = side * 0.19;
  const centre: Point = [side / 2, side / 2];
  const width = side * 0.045;
  const at = (i: number, j: number): Point => [
    centre[0] + i * unit * Math.cos(Math.PI / 6),
    centre[1] + j * unit * 0.5,
  ];
  // Lines above the bar and below it: stems, and slopes of 30°.
  const candidates: [Point, Point][] = [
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
  const base = new Set<number>();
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
    for (const line of lines) {
      const segment = candidates[line];
      if (segment === undefined) throw new Error("Missing lattice segment");
      ink.line(...segment, width);
    }
    symbols.push(ink);
  }
  return symbols;
}

/** A sign of many thin strokes: three parts, each of a few strokes. */
function dense(random: Random, side: number) {
  const ink = new Ink(side);
  const width = side * 0.032;
  const margin = side * 0.08;
  const middle = side / 2;
  const regions: Region[] = [
    [margin, margin, middle - margin / 2, middle - margin / 2],
    [middle + margin / 2, margin, side - margin, middle - margin / 2],
    [margin, middle + margin / 2, side - margin, side - margin],
  ];
  const parts: ((region: Region) => void)[] = [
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
    pick(parts, random)(region);
  }
  return ink;
}

/** A sign of pixels, five wide and seven tall, with a mark above or below. */
function pixels(random: Random, side: number) {
  const ink = new Ink(side);
  const cell = side / 7;
  const left = (side - 5 * cell) / 2;
  const dot = (column: number, row: number) => {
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
function brush(random: Random, side: number) {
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
    const [first, second, third, fourth]: [Point, Point, Point, Point] = across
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
        const [a, b, c, d] = [
          u * u * u,
          3 * u * u * t,
          3 * u * t * t,
          t * t * t,
        ];
        const axis = (i: 0 | 1) =>
          first[i] * a + second[i] * b + third[i] * c + fourth[i] * d;
        return [axis(0), axis(1)];
      },
      // Thin where the brush lands and lifts, thick between.
      (t) => thick * (0.3 + 0.7 * Math.sin(Math.PI * Math.min(1, t * 1.15))),
    );
  }
  if (random() < 0.5) {
    const at: Point = [within(), within()];
    ink.line(at, at, side * 0.1);
  }
  return ink;
}

function marks(random: Random, side: number) {
  const slant = (random() - 0.5) * 0.12;
  return ["plain", "dot", "1 tick", "2 ticks", "3 ticks"].map((feature, i) => {
    const ink = new Ink(side);
    const stroke = (x: number, y: number, a: number, b: number) => {
      ink.line([x * side, y * side], [a * side, b * side], side * 0.028);
    };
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

function holes(random: Random, side: number) {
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

function gaps(random: Random, side: number) {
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
    return { ink, feature: `${String(gap)} px gap in the middle bar`, gap };
  });
}

function frames(_random: Random, side: number) {
  return ["four crossing lines", "arrow", "diamond", "empty"].map(
    (feature, i) => {
      const ink = new Ink(side);
      const stroke = (x: number, y: number, a: number, b: number) => {
        ink.line([x * side, y * side], [a * side, b * side], side * 0.035);
      };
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

function parts(_random: Random, side: number) {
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
      return {
        ink,
        feature: `${shapes.join(" and ")}, ${String(gap)} px gap`,
        gap,
      };
    }),
  );
}

function cuts(_random: Random, side: number) {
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
      feature: `${String(count)} cut-out ${count === 1 ? "line" : "lines"}`,
      cuts: count,
    };
  });
}

/** A PNG's bytes, for RGBA pixels. */
function png(width: number, height: number, rgba: Buffer) {
  const chunk = (type: string, data: Buffer) => {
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
export function symbolPng(ink: Ink): Buffer {
  const rgba = Buffer.alloc(ink.side * ink.side * 4, 255);
  for (const [at, cover] of ink.cover.entries()) {
    rgba[at * 4 + 3] = Math.round(cover * 255);
  }
  return png(ink.side, ink.side, rgba);
}

const individuals = {
  blocks,
  lattice: (random: Random, size: number, each: number) => {
    // Families of three, so that look-alikes are in every set.
    const symbols: Ink[] = [];
    while (symbols.length < each) {
      symbols.push(
        ...latticeFamily(random, size, Math.min(3, each - symbols.length)),
      );
    }
    return symbols;
  },
  dense,
  pixels,
  brush,
};
const namedFamilies = {
  marks: { make: marks, varies: "secondary mark" },
  holes: { make: holes, varies: "cut-out" },
  gaps: { make: gaps, varies: "gap width" },
  frames: { make: frames, varies: "inner mark" },
  parts: { make: parts, varies: "shapes and gap width" },
  cuts: { make: cuts, varies: "number of cut-out lines" },
};
type FamilyKind = keyof typeof namedFamilies;
type Kind = keyof typeof individuals | FamilyKind;
const defaultKinds: readonly Kind[] = [
  "blocks",
  "lattice",
  "dense",
  "pixels",
  "brush",
  "marks",
  "holes",
  "gaps",
  "frames",
  "parts",
  "cuts",
];

function isFamilyKind(kind: string): kind is FamilyKind {
  return Object.hasOwn(namedFamilies, kind);
}

function isKind(kind: string): kind is Kind {
  return isFamilyKind(kind) || Object.hasOwn(individuals, kind);
}

interface SyntheticOptions {
  seed: number;
  each: number;
  size: number;
  kinds: readonly Kind[];
}

const optionTypes = {
  seed: { type: "string" },
  each: { type: "string" },
  size: { type: "string" },
  kinds: { type: "string" },
  sheet: { type: "string" },
} satisfies Record<string, { type: "string" }>;

export function parseSyntheticFlags(
  args: readonly string[],
): SyntheticOptions & { sheet: string | undefined } {
  // The documented kinds flag can take several words, and a seed can be
  // negative. Inspect tokens so both work and unexpected flags still fail.
  const { tokens } = parseArgs({
    args: [...args],
    options: optionTypes,
    allowPositionals: true,
    strict: false,
    tokens: true,
  });
  const invalid =
    "Expected an integer seed, positive integer each and size, and size at least 32 for the named families";
  const values = new Map<string, string>();
  let kinds: string[] | undefined;
  let listedKinds: string[] | undefined;
  for (const token of tokens) {
    if (token.kind === "positional" && listedKinds !== undefined) {
      listedKinds.push(token.value);
      continue;
    }
    listedKinds = undefined;
    if (token.kind !== "option")
      throw new Error("Unexpected synthetic argument");
    if (!Object.hasOwn(optionTypes, token.name))
      throw new Error(`Unknown synthetic option ${token.rawName}`);
    const value = token.value;
    if (value === undefined || (!token.inlineValue && value.startsWith("--")))
      throw new Error(
        token.name === "sheet" ? "--sheet needs a file" : invalid,
      );
    if (token.name === "kinds") {
      listedKinds = [value];
      kinds ??= listedKinds;
    } else if (!values.has(token.name)) {
      values.set(token.name, value);
    }
  }
  const seed = Number(values.get("seed") ?? 1);
  const each = Number(values.get("each") ?? 6);
  const size = Number(values.get("size") ?? 200);
  const requested: readonly string[] =
    kinds?.flatMap((list) => list.split(",")) ?? defaultKinds;
  if (
    !Number.isSafeInteger(seed) ||
    !Number.isSafeInteger(each) ||
    each < 1 ||
    !Number.isSafeInteger(size) ||
    size < 1 ||
    requested.includes("") ||
    (size < 32 && requested.some(isFamilyKind))
  )
    throw new Error(invalid);
  if (new Set(requested).size !== requested.length)
    throw new Error("Duplicate synthetic kind");
  const checkedKinds = requested.map((kind) => {
    if (!isKind(kind)) throw new Error(`no kind ${kind}`);
    return kind;
  });
  return { seed, each, size, kinds: checkedKinds, sheet: values.get("sheet") };
}

interface Picture {
  name: string;
  ink: Ink;
  row: number;
  column: number;
}

interface FamilyMember {
  file: string;
  feature: string;
  gap?: number;
  cuts?: number;
}

interface Family {
  kind: FamilyKind;
  varies: string;
  members: FamilyMember[];
}

export function makeSynthetic({ seed, size, each, kinds }: SyntheticOptions): {
  pictures: Picture[];
  manifest: { seed: number; size: number; families: Family[] };
  maxColumns: number;
  rowCount: number;
} {
  const pictures: Picture[] = [];
  const families: Family[] = [];
  let maxColumns = 0;
  for (const [row, kind] of kinds.entries()) {
    const random = mulberry32(seed * 1000 + row);
    const add = (ink: Ink, column: number) => {
      const name = `${kind}-${String(column + 1).padStart(2, "0")}`;
      pictures.push({ name, ink, row, column });
      return `${name}.png`;
    };
    if (isFamilyKind(kind)) {
      const { make, varies } = namedFamilies[kind];
      const members = make(random, size).map(({ ink, ...member }, at) => ({
        file: add(ink, at),
        ...member,
      }));
      families.push({ kind, varies, members });
      maxColumns = Math.max(maxColumns, members.length);
    } else {
      const symbols =
        kind === "lattice"
          ? individuals.lattice(random, size, each)
          : Array.from({ length: each }, () => individuals[kind](random, size));
      symbols.forEach(add);
      maxColumns = Math.max(maxColumns, each);
    }
  }
  return {
    pictures,
    manifest: { seed, size, families },
    maxColumns,
    rowCount: kinds.length,
  };
}

export function sheetPng(
  made: readonly Picture[],
  size: number,
  maxColumns: number,
  rowCount: number,
): Buffer {
  // The sheet: every symbol on a dark ground, a row to a kind.
  const gap = Math.round(size * 0.15);
  const cellSide = size + gap;
  const sheetWidth = maxColumns * cellSide + gap;
  const sheetHeight = rowCount * cellSide + gap;
  const sheet = Buffer.alloc(sheetWidth * sheetHeight * 4);
  for (let at = 0; at < sheetWidth * sheetHeight; at++) {
    sheet.set([30, 30, 30, 255], at * 4);
  }
  for (const { ink, column, row } of made) {
    const left = gap + column * cellSide;
    const top = gap + row * cellSide;
    for (const [at, cover] of ink.cover.entries()) {
      const x = at % size;
      const y = Math.floor(at / size);
      const value = Math.round(30 + (255 - 30) * cover);
      sheet.set(
        [value, value, value, 255],
        ((top + y) * sheetWidth + left + x) * 4,
      );
    }
  }
  return png(sheetWidth, sheetHeight, sheet);
}
