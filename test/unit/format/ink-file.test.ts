import { readFile } from "node:fs/promises";
import path from "node:path";
import { deflateRawSync, deflateSync, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  RecordError,
  carriedChunks,
  drawingOf,
  fingerprintOf,
  isInkPath,
  preservableChunks,
  readInk,
  readInkFile,
  recordChunkType,
  writeInkFile,
} from "../../../src/format/ink-file.ts";
import {
  PngError,
  inflate,
  inflateEach,
  maxChunks,
  readChunks,
  writeChunks,
  type Chunk,
} from "../../../src/format/png.ts";
import {
  baseImageProblem,
  formatVersion,
  imageHeight,
  limits,
  parseRecordSliced,
  serializeRecord,
  type InkRecord,
} from "../../../src/format/record.ts";
import { writeText } from "../../../src/format/text.ts";
import { inkGrey } from "../../../src/ink/render.ts";
import { noise, paused, sameBytes } from "../../support/slices.ts";
import {
  blank,
  decodeRgba,
  encodePng,
  header,
  pixelChunks,
} from "../../support/png.ts";
import {
  goldenFiles,
  goldenImages,
  goldenText,
  iTxtData,
} from "../../fixtures/format/records.ts";

const fixtures = path.resolve(import.meta.dirname, "../../fixtures/format");

const record: InkRecord = {
  strokes: [{ tool: "pen", size: 16, points: [16, 32] }],
};

const width = 8;
const image = encodePng(blank(width, imageHeight));
const asRead = { kind: "record", record, width };

/** A record chunk of a version, holding `payload` after it. */
function recordChunk(
  version: number,
  payload: Uint8Array = deflateSync(serializeRecord(record)),
): Chunk {
  const data = new Uint8Array(4 + payload.length);
  new DataView(data.buffer).setUint32(0, version);
  data.set(payload, 4);
  return { type: recordChunkType, data };
}

/** A PNG with the given chunks between its header and its pixels. */
function withChunks(
  extra: readonly Chunk[],
  imageWidth = width,
  height = imageHeight,
): Uint8Array {
  const [header, ...rest] = pixelChunks(blank(imageWidth, height));
  if (header === undefined) throw new Error("no header");
  return writeChunks([header, ...extra, ...rest]);
}

/** A chunk of a text record, compressed as a record's is. */
const textChunk = (text: string): Chunk => recordChunk(1, deflateSync(text));

/** Reads a file that must be damaged, for its reason. */
async function damagedBecause(file: Uint8Array): Promise<string> {
  const source = await readInkFile(file);
  if (source.kind !== "pixels" || source.reason !== "damaged") {
    throw new Error(`not damaged: ${JSON.stringify(source)}`);
  }
  return source.detail;
}

describe("isInkPath", () => {
  it("matches the suffix in any letter case", () => {
    expect(isInkPath("Scripts/𐎠.ink.png")).toBe(true);
    expect(isInkPath("A.INK.PNG")).toBe(true);
    expect(isInkPath("a.png")).toBe(false);
    expect(isInkPath("a.ink.png.bak")).toBe(false);
    expect(isInkPath("ink.png")).toBe(false);
  });

  it("compares ASCII letters only", () => {
    // The Kelvin sign lowercases to k, and a dotless i uppercases to I.
    expect(isInkPath("a.in\u212A.png")).toBe(false);
    expect(isInkPath("a.\u0131nk.png")).toBe(false);
    expect(isInkPath("\u212A.ink.png")).toBe(true);
    expect(isInkPath("a.ink.png\n")).toBe(false);
  });
});

describe("the record chunk's type", () => {
  it("is ancillary, private, and unsafe to copy, by PNG's letter rules", () => {
    expect(recordChunkType).toMatch(/^[a-z][a-z][A-Z][A-Z]$/);
  });
});

describe("version 1 golden files", () => {
  for (const name of Object.keys(goldenFiles)) {
    // This checks what is read, not how fast: it took at most 0.05 seconds
    // alone, and up to 3.5 under load, near Vitest's five (#362).
    it(`reads ${name}`, async () => {
      const bytes = await readFile(path.join(fixtures, `${name}.ink.png`));
      const expected = await readFile(
        path.join(fixtures, `${name}.json`),
        "utf8",
      );
      const source = await readInkFile(new Uint8Array(bytes));
      if (source.kind !== "record") throw new Error(JSON.stringify(source));
      expect(`${serializeRecord(source.record)}\n`).toBe(expected);
    }, 30_000);

    it(`holds ${name}'s ink in one grey, in every pixel`, async () => {
      const bytes = await readFile(path.join(fixtures, `${name}.ink.png`));
      const { width: across, data } = decodeRgba(new Uint8Array(bytes));
      // Counted in a plain loop and compared once: an expect for each of tens
      // of thousands of pixels took seconds (#269). The first few that differ
      // are kept, with where they are, to say where a file deviates.
      let ink = 0;
      let other = 0;
      const first: string[] = [];
      for (let at = 0; at < data.length; at += 4) {
        const colour = [data[at], data[at + 1], data[at + 2]];
        if (colour.some((value) => value !== inkGrey)) {
          other++;
          if (first.length < 5) {
            const pixel = at / 4;
            const place = `(${String(pixel % across)}, ${String(Math.floor(pixel / across))})`;
            first.push(`${place}: ${colour.join(", ")}`);
          }
        }
        if ((data[at + 3] ?? 0) > 0) ink++;
      }
      expect({ other, first }).toEqual({ other: 0, first: [] });
      expect(ink).toBeGreaterThan(100);
    });

    it(`finds what ${name} holds laid out as the format says`, async () => {
      const bytes = await readFile(path.join(fixtures, `${name}.ink.png`));
      const chunks = readChunks(new Uint8Array(bytes));
      const [, chunk] = chunks;
      if (chunk === undefined) throw new Error("no chunks");
      expect(chunk.type).toBe(recordChunkType);
      expect([...chunk.data.subarray(0, 4)]).toEqual([0, 0, 0, 1]);
      const text = inflateSync(chunk.data.subarray(4)).toString("utf8");
      expect(`${text}\n`).toBe(
        await readFile(path.join(fixtures, `${name}.json`), "utf8"),
      );
      const header = chunks[0]?.data ?? new Uint8Array();
      // Height 192, bit depth 8, colour type 6, no interlacing.
      expect([...header.subarray(4, 8)]).toEqual([0, 0, 0, imageHeight]);
      expect([...header.subarray(8, 13)]).toEqual([8, 6, 0, 0, 0]);
    });
  }
});

describe("text about a symbol", () => {
  const ascii = (text: string): Uint8Array =>
    Uint8Array.from(text, (char) => char.charCodeAt(0));
  const joined = (...parts: readonly Uint8Array[]): Uint8Array =>
    Uint8Array.from(parts.flatMap((part) => [...part]));
  const textOf = (chunks: readonly Chunk[]): Chunk[] =>
    chunks.filter((chunk) => /^(?:tEXt|zTXt|iTXt)$/.test(chunk.type));

  /** A PNG with a record, and chunks either side of its image data. */
  function symbol(
    beforeData: readonly Chunk[],
    afterData: readonly Chunk[],
  ): Uint8Array {
    const [header, data, end] = pixelChunks(blank(8, imageHeight));
    if (header === undefined || data === undefined || end === undefined) {
      throw new Error("no chunks");
    }
    return writeChunks([
      header,
      recordChunk(1),
      ...beforeData,
      data,
      ...afterData,
      end,
    ]);
  }

  it("holds v1-text's in the chunks a writer must write, before the image data", async () => {
    const name = "v1-text";
    const bytes = await readFile(path.join(fixtures, `${name}.ink.png`));
    const chunks = readChunks(new Uint8Array(bytes));
    const text = Object.entries(goldenText[name] ?? {}).map(
      ([keyword, value]) => ({
        type: "iTXt",
        data: iTxtData(keyword, value),
      }),
    );
    expect(text).toHaveLength(2);
    expect(textOf(chunks)).toEqual(text);
    const firstData = chunks.findIndex((chunk) => chunk.type === "IDAT");
    expect(chunks.slice(1, firstData).map((chunk) => chunk.type)).toEqual([
      recordChunkType,
      "iTXt",
      "iTXt",
    ]);
  });

  it("is not in any other golden file, as a file needs none", async () => {
    for (const name of Object.keys(goldenFiles)) {
      if (goldenText[name] !== undefined) continue;
      const bytes = await readFile(path.join(fixtures, `${name}.ink.png`));
      expect(textOf(readChunks(new Uint8Array(bytes)))).toEqual([]);
    }
  });

  it("goes through saves byte for byte and in its order, whatever it holds", async () => {
    const reading: Chunk = {
      type: "iTXt",
      data: iTxtData("Inkline reading", "TA\nた"),
    };
    const beforeData: Chunk[] = [
      reading,
      // As other programs turn it into: compressed, plain, and with a language.
      {
        type: "zTXt",
        data: joined(ascii("Inkline translation\0\0"), deflateSync("field")),
      },
      {
        type: "iTXt",
        data: joined(ascii("Inkline reading\0\x01\0ja\0\0"), deflateSync("t")),
      },
      { type: "tEXt", data: ascii("Inkline reading\0DA") },
      // Keywords it does not know, of this format and of others.
      { type: "iTXt", data: iTxtData("Inkline origin", "a later keyword") },
      { type: "tEXt", data: ascii("Comment\0from another tool") },
    ];
    const afterData: Chunk[] = [
      // Text that no program may use, which is still kept.
      { type: "iTXt", data: iTxtData("Inkline reading", "x".repeat(5000)) },
      { type: "iTXt", data: iTxtData("Inkline reading", "TA\r\n") },
      { type: "iTXt", data: iTxtData("Inkline reading", "") },
      { type: "iTXt", data: ascii("Inkline reading\0\0\0\0\0\xff") },
      { type: "tEXt", data: ascii("no separator") },
      { type: "zTXt", data: ascii("Comment\0\0not a zlib stream") },
      reading,
    ];
    const file = symbol(beforeData, afterData);
    const saved = await writeInkFile(
      image,
      record,
      preservableChunks(readChunks(file)),
    );
    const again = await writeInkFile(
      image,
      record,
      preservableChunks(readChunks(saved)),
    );
    for (const bytes of [saved, again]) {
      const chunks = readChunks(bytes);
      expect(textOf(chunks)).toEqual([...beforeData, ...afterData]);
      const lastData = chunks.findLastIndex((chunk) => chunk.type === "IDAT");
      expect(textOf(chunks.slice(0, lastData))).toEqual(beforeData);
      expect(await readInkFile(bytes)).toEqual(asRead);
    }
  });
});

describe("a base layer drawn smaller than its image", () => {
  it("takes in every source pixel it covers, in the golden file's pixels", async () => {
    const name = "v1-base-reduced";
    const image = goldenImages[name];
    const bytes = await readFile(path.join(fixtures, `${name}.ink.png`));
    const source = await readInkFile(new Uint8Array(bytes));
    if (source.kind !== "record" || source.record.base === undefined) {
      throw new Error("no base layer");
    }
    if (image === undefined) throw new Error("no image");
    const { x, y, width: drawn } = source.record.base;
    const { width, data } = decodeRgba(new Uint8Array(bytes));
    const scale = image.side / (drawn / 16);
    const [left, top] = [x / 16, y / 16];
    let worst = 0;
    // Away from the rectangle's edge, each pixel against the exact mean of the
    // source pixels it covers, which is what a save stores, to the rounding. A
    // filter that samples four source pixels puts a line it lands on at full
    // strength and misses the others, by 200 levels.
    for (let row = 4; row < 188; row++) {
      for (let column = 4; column < drawn / 16 - 4; column++) {
        let sum = 0;
        for (let v = row * scale; v < (row + 1) * scale; v++) {
          for (let u = column * scale; u < (column + 1) * scale; u++) {
            sum += image.alpha(u, v);
          }
        }
        const mean = sum / (scale * scale);
        const at = ((row + top) * width + column + left) * 4 + 3;
        worst = Math.max(worst, Math.abs((data[at] ?? 0) - mean));
      }
    }
    expect(worst).toBeLessThanOrEqual(0.5);
  });
});

describe("writeInkFile", () => {
  it("puts the record right after the header", async () => {
    const file = await writeInkFile(image, record);
    expect(readChunks(file).map((chunk) => chunk.type)).toEqual([
      "IHDR",
      recordChunkType,
      "IDAT",
      "IEND",
    ]);
    expect(await readInkFile(file)).toEqual(asRead);
  });

  it("opens the chunk with the version, then the compressed text", async () => {
    const file = await writeInkFile(image, record);
    const [, chunk] = readChunks(file);
    if (chunk === undefined) throw new Error("no chunk");
    expect([...chunk.data.subarray(0, 4)]).toEqual([0, 0, 0, formatVersion]);
    expect(inflateSync(chunk.data.subarray(4)).toString("utf8")).toBe(
      serializeRecord(record),
    );
  });

  it("replaces an earlier record and keeps every other chunk", async () => {
    const other: Chunk = { type: "tEXt", data: new Uint8Array(4).fill(65) };
    const original = withChunks([
      recordChunk(1, deflateSync(serializeRecord({ strokes: [] }))),
      other,
    ]);
    const file = await writeInkFile(original, record);
    const chunks = readChunks(file);
    expect(chunks.map((chunk) => chunk.type)).toEqual([
      "IHDR",
      recordChunkType,
      "tEXt",
      "IDAT",
      "IEND",
    ]);
    expect(chunks[2]).toEqual(other);
    expect(await readInkFile(file)).toEqual(asRead);
  });

  it("keeps the pixels byte for byte", async () => {
    const file = await writeInkFile(image, record);
    const pixels = (bytes: Uint8Array): Chunk[] =>
      readChunks(bytes).filter((chunk) => chunk.type === "IDAT");
    expect(pixels(file)).toEqual(pixels(image));
  });

  it("refuses an image that is not a symbol's height", async () => {
    await expect(writeInkFile(encodePng(blank(8, 12)), record)).rejects.toThrow(
      "an ink's image cannot be 8×12",
    );
  });

  it("refuses an image wider than the limit", async () => {
    await expect(
      writeInkFile(encodePng(blank(limits.width + 1, imageHeight)), record),
    ).rejects.toThrow(RecordError);
  });

  it("refuses bytes that are not a PNG", async () => {
    await expect(writeInkFile(Uint8Array.of(1, 2, 3), record)).rejects.toThrow(
      PngError,
    );
  });

  // These check what is written, not how fast: each writes or reads 65,536
  // chunks, which took up to 1.7 seconds alone and 11.7 under load, past
  // Vitest's default of five (#362). The limit is at least twice that.
  describe("against the reader's chunk limit", { timeout: 30_000 }, () => {
    const text: Chunk = {
      type: "tEXt",
      data: new TextEncoder().encode("Comment\0"),
    };
    const texts = (count: number): Chunk[] =>
      new Array<Chunk>(count).fill(text);
    const carried = (count: number) =>
      texts(count).map((chunk) => ({ chunk, afterData: false }));
    // What the image and the record leave for carried chunks.
    const room = maxChunks - readChunks(image).length - 1;
    const tooMany = `more than ${String(maxChunks)} chunks`;

    it("writes as many chunks as it can read back", async () => {
      const file = await writeInkFile(image, record, carried(room));
      expect(readChunks(file)).toHaveLength(maxChunks);
      expect(await readInkFile(file)).toEqual(asRead);
    });

    it("refuses one more among what it carries", async () => {
      const refused = writeInkFile(image, record, carried(room + 1));
      await expect(refused).rejects.toThrow(RecordError);
      await expect(refused).rejects.toThrow(tooMany);
    });

    it("refuses a full file that the record would take over", async () => {
      const full = withChunks(texts(room + 1));
      expect(readChunks(full)).toHaveLength(maxChunks);
      await expect(writeInkFile(full, record)).rejects.toThrow(tooMany);
    });

    it("counts a record it replaces once", async () => {
      const full = withChunks([recordChunk(1), ...texts(room)]);
      expect(readChunks(full)).toHaveLength(maxChunks);
      const file = await writeInkFile(full, record);
      expect(readChunks(file)).toHaveLength(maxChunks);
      expect(await readInkFile(file)).toEqual(asRead);
    });
  });
});

describe("readInkFile", () => {
  it("finds no record in a plain PNG", async () => {
    expect(await readInkFile(image)).toEqual({
      kind: "pixels",
      reason: "none",
    });
  });

  it("ignores every other chunk, whatever it says", async () => {
    const ascii = new TextEncoder().encode(
      `inkline\0${serializeRecord(record)}`,
    );
    const file = withChunks([
      { type: "tEXt", data: ascii },
      { type: "inKl", data: recordChunk(1).data },
    ]);
    expect(await readInkFile(file)).toEqual({ kind: "pixels", reason: "none" });
  });

  it("finds the record wherever a chunk may be", async () => {
    const [header, data, end] = pixelChunks(blank(width, imageHeight));
    if (header === undefined || data === undefined || end === undefined) {
      throw new Error("no chunks");
    }
    expect(
      await readInkFile(writeChunks([header, data, recordChunk(1), end])),
    ).toEqual(asRead);
  });

  it("reads a record whatever way another program stored the image", async () => {
    const [header, ...rest] = pixelChunks({
      width,
      height: imageHeight,
      data: new Uint8Array(width * imageHeight),
      grey: true,
    });
    if (header === undefined) throw new Error("no header");
    const file = writeChunks([
      header,
      ...rest.slice(0, -1),
      recordChunk(1),
      ...rest.slice(-1),
    ]);
    expect(await readInkFile(file)).toEqual(asRead);
  });

  it("gives the image's width with the record", async () => {
    const file = withChunks([recordChunk(1)], 300);
    expect(await readInkFile(file)).toEqual({ ...asRead, width: 300 });
  });

  it("ignores fields this version does not know", async () => {
    const file = withChunks([
      textChunk(
        '{"future":{"a":[1,2]},"strokes":[{"note":"x","tool":"pen","size":16,"points":[16,32]}]}',
      ),
    ]);
    expect(await readInkFile(file)).toEqual(asRead);
  });

  it("refuses a stroke cut along a column, which version 1 does not have", async () => {
    const file = withChunks([
      textChunk(
        '{"strokes":[{"tool":"pen","size":32,"points":[0,0,64,0],"cut":{"end":"right"}}]}',
      ),
    ]);
    expect(await damagedBecause(file)).toBe(
      'strokes[0].cut.end is not "up" or "down"',
    );
  });

  it("throws on bytes that are not a PNG", async () => {
    await expect(
      readInkFile(new TextEncoder().encode("hello")),
    ).rejects.toThrow(PngError);
  });

  it("reads a record whatever the image data holds, as reading never decodes it", async () => {
    const [header, ...rest] = pixelChunks(blank(width, imageHeight));
    if (header === undefined) throw new Error("no header");
    const others = rest.filter(({ type }) => type !== "IDAT");
    const payloads = [
      // Empty, not a zlib stream, and a stream that stops rows short.
      new Uint8Array(0),
      Uint8Array.of(1, 2, 3),
      deflateSync(new Uint8Array(10)),
    ];
    for (const data of payloads) {
      const file = writeChunks([
        header,
        recordChunk(1),
        { type: "IDAT", data },
        ...others,
      ]);
      expect(await readInkFile(file)).toEqual(asRead);
    }
  });

  it("passes over an ancillary chunk with PNG's reserved letter in lower case", async () => {
    // PNG says such a file does not conform, and also that an unknown chunk is
    // no error unless it is critical, so a reader goes on.
    const odd = { type: "abcl", data: new Uint8Array(0) };
    expect(await readInkFile(withChunks([recordChunk(1), odd]))).toEqual(
      asRead,
    );
  });

  it("throws on a critical chunk PNG does not define, even with a record", async () => {
    const file = withChunks([
      recordChunk(1),
      { type: "ABCD", data: new Uint8Array(1) },
    ]);
    await expect(readInkFile(file)).rejects.toThrow(
      "unknown critical chunk ABCD",
    );
  });
});

describe("readInkFile tells a later version from anything else", () => {
  const newer = {
    kind: "pixels",
    reason: "newer-version",
    detail: "version 2 is newer than 1",
  };

  it("by the first four bytes of the chunk alone", async () => {
    expect(await readInkFile(withChunks([recordChunk(2)]))).toEqual(newer);
  });

  it("whatever the rest of the chunk holds", async () => {
    for (const payload of [
      new Uint8Array(0),
      new Uint8Array(64).fill(0xff),
      new TextEncoder().encode("not compressed, and not JSON"),
    ]) {
      expect(await readInkFile(withChunks([recordChunk(2, payload)]))).toEqual(
        newer,
      );
    }
  });

  it("however large the rest would inflate to", async () => {
    const oversized = deflateSync(new Uint8Array(limits.text + 1024));
    expect(oversized.length).toBeLessThan(limits.text / 100);
    expect(await readInkFile(withChunks([recordChunk(2, oversized)]))).toEqual(
      newer,
    );
  });

  it("in a file whose image no version 1 record could have", async () => {
    expect(await readInkFile(withChunks([recordChunk(2)], 9000, 300))).toEqual(
      newer,
    );
  });

  it("in any record chunk, not only the first", async () => {
    expect(
      await readInkFile(withChunks([recordChunk(1), recordChunk(2)])),
    ).toEqual(newer);
  });

  it("up to the largest version the field can hold", async () => {
    expect(await readInkFile(withChunks([recordChunk(0xffffffff)]))).toEqual({
      ...newer,
      detail: "version 4294967295 is newer than 1",
    });
  });
});

describe("readInkFile reports a record that cannot be used", () => {
  it("in a chunk too short for a version", async () => {
    const file = withChunks([
      { type: recordChunkType, data: new Uint8Array(3) },
    ]);
    expect(await damagedBecause(file)).toBe("no format version");
  });

  it("of version 0", async () => {
    expect(await damagedBecause(withChunks([recordChunk(0)]))).toBe(
      "no format version",
    );
  });

  it("with more than one record chunk", async () => {
    expect(
      await damagedBecause(withChunks([recordChunk(1), recordChunk(1)])),
    ).toBe("more than one record chunk");
  });

  it("whose chunk has a wrong CRC, without trusting its version", async () => {
    const file = withChunks([recordChunk(1)]);
    // Turns version 1 into version 2 without fixing the CRC.
    file[findChunk(file, recordChunkType) + 8 + 3] = 2;
    expect(await damagedBecause(file)).toBe("bad CRC in the record chunk");
  });

  it("in an image of another height", async () => {
    expect(await damagedBecause(withChunks([recordChunk(1)], 8, 12))).toBe(
      "the image is 8×12",
    );
  });

  it("in an image wider than the limit", async () => {
    expect(
      await damagedBecause(withChunks([recordChunk(1)], limits.width + 1)),
    ).toBe(`the image is ${String(limits.width + 1)}×192`);
  });

  it("that is not compressed", async () => {
    const text = new TextEncoder().encode(serializeRecord(record));
    await damagedBecause(withChunks([recordChunk(1, text)]));
  });

  it("with anything after the stream's end", async () => {
    const payload = deflateSync(serializeRecord(record));
    const longer = new Uint8Array(payload.length + 4);
    longer.set(payload);
    expect(
      await damagedBecause(withChunks([recordChunk(1, longer)])),
    ).toBeTruthy();
    const twice = new Uint8Array(payload.length * 2);
    twice.set(payload);
    twice.set(payload, payload.length);
    expect(
      await damagedBecause(withChunks([recordChunk(1, twice)])),
    ).toBeTruthy();
  });

  it("that stops short", async () => {
    const whole = deflateSync(serializeRecord(record));
    await damagedBecause(withChunks([recordChunk(1, whole.subarray(0, 4))]));
  });

  // This checks what is read, not how fast: it inflates 16 MiB, which took
  // 0.4 seconds alone and up to 13.5 under load (#362).
  it("that inflates past the limit, without inflating the rest", async () => {
    const huge = deflateSync(new Uint8Array(limits.text + 1024));
    expect(await damagedBecause(withChunks([recordChunk(1, huge)]))).toContain(
      "expands beyond",
    );
  }, 30_000);

  it("that is not UTF-8", async () => {
    await damagedBecause(
      withChunks([recordChunk(1, deflateSync(Uint8Array.of(0xff, 0xfe)))]),
    );
  });

  it("with an ill-formed sequence a lenient decoder would replace", async () => {
    // A field it does not know, so that the replacement would read as a record.
    const text = `{"note":"?",${serializeRecord(record).slice(1)}`;
    const sound = await readInkFile(withChunks([textChunk(text)]));
    expect(sound.kind).toBe("record");
    const bytes = new TextEncoder().encode(text);
    bytes[bytes.indexOf(0x3f)] = 0xe9;
    await damagedBecause(withChunks([recordChunk(1, deflateSync(bytes))]));
  });

  it("that is not JSON", async () => {
    expect(await damagedBecause(withChunks([textChunk("{")]))).toBe("not JSON");
  });

  it("that opens with a byte order mark", async () => {
    const text = `\uFEFF${serializeRecord(record)}`;
    expect(await damagedBecause(withChunks([textChunk(text)]))).toBe(
      "not JSON",
    );
  });

  it("that breaks the format", async () => {
    expect(await damagedBecause(withChunks([textChunk("{}")]))).toBe(
      "strokes is not a list",
    );
  });

  it("of a kind of stroke this version does not know", async () => {
    const text = serializeRecord(record).replace(
      '"tool":"pen"',
      '"tool":"pen","kind":"bezier"',
    );
    expect(await damagedBecause(withChunks([textChunk(text)]))).toContain(
      "kind",
    );
  });
});

/** The offset of the first chunk of a type in a PNG. */
function findChunk(file: Uint8Array, type: string): number {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  let at = 8;
  while (at < file.length) {
    const found = String.fromCharCode(...file.subarray(at + 4, at + 8));
    if (found === type) return at;
    at += 12 + view.getUint32(at);
  }
  throw new Error(`no ${type} chunk`);
}

// These check what is written and where it pauses, not how fast: each walks a
// large symbol through every place writing can pause, which took 0.2 seconds
// alone and past five under load, Vitest's default (#362).
describe("writeInkFile in slices", { timeout: 30_000 }, () => {
  const base = {
    x: 16,
    y: -32,
    width: 3072,
    height: 3072,
    png: encodePng({ width: 300, height: 300, data: noise(300 * 300 * 4) }),
  };
  const large: InkRecord = { ...record, base };
  const carried = [
    {
      chunk: { type: "tEXt", data: Uint8Array.of(97, 0, 98) },
      afterData: false,
    },
  ];

  it("writes the file it writes in one go, pausing all through it", async () => {
    const whole = await writeInkFile(image, large, carried);
    const { result, pauses } = await paused((pause) =>
      writeInkFile(image, large, carried, { pause }),
    );
    expect(sameBytes(result, whole)).toBe(true);
    // Its base64, CRCs, compression and checks, a pause for each kilobyte.
    expect(pauses).toBeGreaterThanOrEqual(base.png.length / 1024);
  });

  it("holds the record's own text, and its PNG byte for byte", async () => {
    const { result } = await paused((pause) =>
      writeInkFile(image, large, carried, { pause }),
    );
    const chunk = readChunks(result).find(
      ({ type }) => type === recordChunkType,
    );
    if (chunk === undefined) throw new Error("no record chunk");
    expect(inflateSync(chunk.data.subarray(4)).toString("utf8")).toBe(
      serializeRecord(large),
    );
    const source = await readInkFile(result);
    if (source.kind !== "record") throw new Error(source.kind);
    const png = source.record.base?.png;
    if (png === undefined) throw new Error("no base layer");
    expect(sameBytes(png, base.png)).toBe(true);
  });

  it("refuses what it refuses in one go", async () => {
    const short: InkRecord = {
      ...record,
      base: { ...base, png: base.png.subarray(0, base.png.length - 1) },
    };
    const refusal = await writeInkFile(image, short).catch(String);
    expect(refusal).toContain("record breaks the format");
    await expect(
      paused((pause) => writeInkFile(image, short, [], { pause })),
    ).rejects.toThrow(RecordError);
  });
});

// These check what is read and where it pauses, not how fast: each walks a
// large symbol through every place reading can pause, which took 0.1 to 1.2
// seconds alone and up to 8.2 under load, past Vitest's default (#362).
describe("readInk in slices", { timeout: 30_000 }, () => {
  const base = {
    x: 16,
    y: -32,
    width: 3072,
    height: 3072,
    png: encodePng({ width: 200, height: 200, data: noise(200 * 200 * 4) }),
  };
  const large: InkRecord = { ...record, base };

  it("reads what it reads in one go, pausing all through it", async () => {
    const file = await writeInkFile(image, large);
    const chunks = readChunks(file);
    const whole = await readInk(chunks);
    if (whole.kind !== "record") throw new Error(whole.kind);
    const { result, pauses } = await paused((pause) =>
      readInk(chunks, { pause }),
    );
    if (result.kind !== "record") throw new Error(result.kind);
    for (const {
      record: { base: read },
    } of [whole, result]) {
      if (read === undefined) throw new Error("no base layer");
      expect(sameBytes(read.png, base.png)).toBe(true);
    }
    expect(result.width).toBe(whole.width);
    expect(result.record.strokes).toEqual(whole.record.strokes);
    // Its inflating, base64, CRCs, and image data, a pause for each kilobyte.
    expect(pauses).toBeGreaterThanOrEqual(base.png.length / 1024);
  });

  it("pauses in each of its steps, not only in some of them", async () => {
    const file = await writeInkFile(image, large);
    const chunks = readChunks(file);
    const chunk = chunks.find(({ type }) => type === recordChunkType);
    if (chunk === undefined) throw new Error("no record");
    const data = chunk.data.subarray(4);
    const text = serializeRecord(large);
    const inflating = await paused((pause) => inflate(data, { pause }));
    const parsing = await paused((pause) => parseRecordSliced(text, { pause }));
    const checking = await paused((pause) =>
      baseImageProblem(base.png, { pause }),
    );
    const { pauses } = await paused((pause) => readInk(chunks, { pause }));
    expect(inflating.pauses).toBeGreaterThan(0);
    expect(parsing.pauses).toBeGreaterThan(0);
    expect(checking.pauses).toBeGreaterThan(0);
    expect(pauses).toBeGreaterThanOrEqual(
      inflating.pauses + parsing.pauses + checking.pauses,
    );
  });

  it("reads a damaged record as it does in one go", async () => {
    const file = (await writeInkFile(image, large)).slice();
    const chunk = readChunks(file).find(({ type }) => type === recordChunkType);
    if (chunk === undefined) throw new Error("no record");
    const at = chunk.data.byteOffset + chunk.data.length - 9;
    file[at] = (file[at] ?? 0) ^ 1;
    const chunks = readChunks(file);
    const whole = await readInk(chunks);
    expect(whole).toMatchObject({ kind: "pixels", reason: "damaged" });
    const { result } = await paused((pause) => readInk(chunks, { pause }));
    expect(result).toEqual(whole);
  });

  it("reads a file with no record, or a later version's, the same", async () => {
    const later = withChunks([
      recordChunk(formatVersion + 1, new Uint8Array(3)),
    ]);
    for (const bytes of [image, later]) {
      const chunks = readChunks(bytes);
      const { result } = await paused((pause) => readInk(chunks, { pause }));
      expect(result).toEqual(await readInk(chunks));
    }
  });
});

describe("carriedChunks", () => {
  it("keeps what preservableChunks keeps, damaged chunks left out", () => {
    const text = (data: number): Chunk => ({
      type: "tEXt",
      data: Uint8Array.of(97, 0, data),
    });
    const bytes = withChunks([text(1), text(2)]).slice();
    const [, second] = readChunks(bytes).filter(({ type }) => type === "tEXt");
    if (second === undefined) throw new Error("no second chunk");
    const at = second.data.byteOffset - bytes.byteOffset + 2;
    bytes[at] = 9;
    const carried = carriedChunks(bytes);
    expect(carried).toEqual(preservableChunks(readChunks(bytes)));
    expect(carried).toHaveLength(1);
  });

  it("does not mind damage to what it does not keep", () => {
    const bytes = withChunks([recordChunk(formatVersion)]).slice();
    const data = readChunks(bytes).find(({ type }) => type === "IDAT");
    if (data === undefined) throw new Error("no image data");
    const at = data.data.byteOffset - bytes.byteOffset;
    bytes[at] = (bytes[at] ?? 0) ^ 0xff;
    expect(carriedChunks(bytes)).toEqual(preservableChunks(readChunks(bytes)));
  });
});

describe("writeInkFile writes only what readers accept", () => {
  it("refuses a record that breaks the format", async () => {
    const broken: InkRecord = {
      strokes: [{ tool: "pen", size: 0, points: [0, 0] }],
    };
    await expect(writeInkFile(image, broken)).rejects.toThrow(
      "record breaks the format: strokes[0].size is not an integer",
    );
  });

  it("refuses to replace a record from a later version, in any chunk", async () => {
    await expect(
      writeInkFile(withChunks([recordChunk(2)]), record),
    ).rejects.toThrow("version 2 is newer than 1");
    await expect(
      writeInkFile(withChunks([recordChunk(1), recordChunk(2)]), record),
    ).rejects.toThrow("version 2 is newer than 1");
  });

  it("refuses to replace a record later than the limits of this version", async () => {
    const oversized = deflateSync(new Uint8Array(limits.text + 1024));
    await expect(
      writeInkFile(withChunks([recordChunk(2, oversized)]), record),
    ).rejects.toThrow("version 2 is newer than 1");
  });

  it("refuses to replace a record it cannot read", async () => {
    await expect(
      writeInkFile(withChunks([textChunk("{}")]), record),
    ).rejects.toThrow("the file's record is unusable: strokes is not a list");
  });
});

describe("readInkFile accepts", () => {
  it("only well-formed PNG files", async () => {
    const [header, , end] = pixelChunks(blank(8, 12));
    if (header === undefined || end === undefined) throw new Error("no chunks");
    await expect(readInkFile(writeChunks([header, end]))).rejects.toThrow(
      "no IDAT chunk",
    );
  });
});

describe("carrying chunks through a save", () => {
  const ascii = (text: string): Uint8Array =>
    Uint8Array.from(text, (char) => char.charCodeAt(0));
  const comment: Chunk = { type: "tEXt", data: ascii("Comment\0keep me") };
  const physical: Chunk = { type: "pHYs", data: new Uint8Array(9) };
  const gamma: Chunk = { type: "gAMA", data: new Uint8Array(4) };
  const time: Chunk = { type: "tIME", data: new Uint8Array(7) };
  const exif: Chunk = { type: "eXIf", data: new Uint8Array(4) };
  const unknown: Chunk = { type: "vpAg", data: new Uint8Array(9) };
  const before = (chunk: Chunk) => ({ chunk, afterData: false });
  const after = (chunk: Chunk) => ({ chunk, afterData: true });

  /** A PNG with chunks before and after its image data. */
  function framed(
    beforeData: readonly Chunk[],
    afterData: readonly Chunk[],
  ): Uint8Array {
    const [header, data, end] = pixelChunks(blank(8, imageHeight));
    if (header === undefined || data === undefined || end === undefined) {
      throw new Error("no chunks");
    }
    return writeChunks([header, ...beforeData, data, ...afterData, end]);
  }

  it("keeps ancillary chunks that are safe to copy, but not the record, with their side of the image data", () => {
    const file = framed(
      [recordChunk(1), comment, physical, gamma, time],
      [unknown, comment],
    );
    expect(preservableChunks(readChunks(file))).toEqual([
      before(comment),
      before(physical),
      after(unknown),
      after(comment),
    ]);
  });

  it("drops eXIf, which is safe to copy but can turn the image", () => {
    const file = framed([exif, comment], []);
    expect(preservableChunks(readChunks(file))).toEqual([before(comment)]);
  });

  it("drops a chunk with a wrong CRC, and copies what it keeps", () => {
    const file = framed([comment, physical], []);
    const at = findChunk(file, "tEXt") + 9;
    file[at] = (file[at] ?? 0) ^ 1;
    const carried = preservableChunks(readChunks(file));
    expect(carried).toEqual([before(physical)]);
    expect(carried[0]?.chunk.data.buffer).not.toBe(file.buffer);
  });

  it("puts chunks back on their side of the image data", async () => {
    const file = await writeInkFile(image, record, [
      before(comment),
      before(physical),
      after(unknown),
    ]);
    expect(readChunks(file).map((chunk) => chunk.type)).toEqual([
      "IHDR",
      recordChunkType,
      "tEXt",
      "pHYs",
      "IDAT",
      "vpAg",
      "IEND",
    ]);
  });

  it("keeps chunks PNG requires before the image data there", async () => {
    const file = await writeInkFile(image, record, [after(physical)]);
    expect(readChunks(file).map((chunk) => chunk.type)).toEqual([
      "IHDR",
      recordChunkType,
      "pHYs",
      "IDAT",
      "IEND",
    ]);
  });

  it("skips a carried type the new image already has, except text", async () => {
    const own: Chunk = { type: "pHYs", data: new Uint8Array(9).fill(1) };
    const second: Chunk = { type: "tEXt", data: ascii("Title\0x") };
    const fresh = withChunks([own, comment]);
    const file = await writeInkFile(fresh, record, [
      before(physical),
      before(second),
    ]);
    const chunks = readChunks(file);
    expect(chunks.filter((chunk) => chunk.type === "pHYs")).toEqual([own]);
    expect(chunks.filter((chunk) => chunk.type === "tEXt")).toEqual([
      second,
      comment,
    ]);
  });

  it("never carries chunks that are not safe to copy, or a record", async () => {
    const stale = recordChunk(1, deflateSync(serializeRecord({ strokes: [] })));
    const file = await writeInkFile(image, record, [
      before(gamma),
      before(time),
      after(stale),
    ]);
    expect(readChunks(file).map((chunk) => chunk.type)).toEqual([
      "IHDR",
      recordChunkType,
      "IDAT",
      "IEND",
    ]);
    expect(await readInkFile(file)).toEqual(asRead);
  });
});

describe("a base layer's image data", () => {
  const side = 8;
  const rowBytes = 1 + 4 * side;
  const rows = (count: number): Uint8Array => new Uint8Array(count * rowBytes);

  /** A base layer's PNG with `parts` for the data of its `IDAT` chunks. */
  function basePng(...parts: readonly Uint8Array[]): Uint8Array {
    return writeChunks([
      header(side, side),
      ...parts.map((data) => ({ type: "IDAT", data })),
      { type: "IEND", data: new Uint8Array(0) },
    ]);
  }

  const withBase = (png: Uint8Array): InkRecord => ({
    strokes: [],
    base: { x: 0, y: 0, width: 128, height: 128, png },
  });

  /** A file holding a record whose base layer is `png`. */
  const fileWith = (png: Uint8Array): Uint8Array =>
    withChunks([recordChunk(1, deflateSync(serializeRecord(withBase(png))))]);

  const whole = deflateSync(rows(side));
  const wrongChecksum = Uint8Array.from(whole);
  wrongChecksum[wrongChecksum.length - 1] = (wrongChecksum.at(-1) ?? 0) ^ 0xff;
  const withFilter = (type: number, row: number): Uint8Array => {
    const data = rows(side);
    data[row * rowBytes] = type;
    return deflateSync(data);
  };

  it("is read when it is one stream of exactly the image's rows", async () => {
    const png = basePng(whole);
    expect(await readInkFile(fileWith(png))).toEqual({
      kind: "record",
      record: withBase(png),
      width,
    });
  });

  it("may span several chunks, and use every filter PNG defines", async () => {
    const split = basePng(whole.subarray(0, 3), whole.subarray(3));
    expect((await readInkFile(fileWith(split))).kind).toBe("record");
    const data = rows(side);
    for (let row = 0; row < side; row++) data[row * rowBytes] = row % 5;
    const filtered = basePng(deflateSync(data));
    expect((await readInkFile(fileWith(filtered))).kind).toBe("record");
  });

  it("finds a bad filter several output chunks into a base PNG", async () => {
    const width = 97;
    const height = 100;
    const stride = 1 + width * 4;
    const data = new Uint8Array(stride * height);
    // Stored blocks span several 1 KiB input slices without depending on
    // how the compressor chooses to encode the pixels.
    const badRow = (height - 1) * stride;
    data[badRow] = 5;
    const png = (bytes: Uint8Array): Uint8Array =>
      writeChunks([
        header(width, height),
        { type: "IDAT", data: bytes },
        { type: "IEND", data: new Uint8Array(0) },
      ]);
    const compressed = deflateSync(data, { level: 0 });
    const chunks: number[] = [];
    await inflateEach(compressed, (part) => {
      chunks.push(part.length);
    });
    expect(chunks[0]).toBeLessThanOrEqual(badRow);
    expect(await baseImageProblem(png(compressed))).toBe(
      "base.png has a row with an undefined filter type",
    );
    expect(
      await baseImageProblem(
        png(deflateSync(data.subarray(0, -1), { level: 0 })),
      ),
    ).toBe("base.png's image data stops short");
    compressed[compressed.length - 1] = (compressed.at(-1) ?? 0) ^ 0xff;
    expect(await baseImageProblem(png(compressed))).toContain(
      "not one whole stream",
    );
  });

  const broken: [string, Uint8Array, string][] = [
    ["fewer rows than its image", deflateSync(rows(4)), "stops short"],
    ["one row too few", deflateSync(rows(7)), "stops short"],
    ["one byte too few", deflateSync(rows(8).subarray(1)), "stops short"],
    ["more rows than its image", deflateSync(rows(12)), "one whole stream"],
    ["one byte too many", deflateSync(new Uint8Array(265)), "one whole stream"],
    ["a wrong Adler-32", wrongChecksum, "one whole stream"],
    [
      "bytes after the stream",
      Uint8Array.from([...whole, 0, 0, 0]),
      "one whole stream",
    ],
    ["a stream cut off", whole.subarray(0, -6), "one whole stream"],
    ["no zlib wrapper", deflateRawSync(rows(side)), "one whole stream"],
    ["data that is not zlib", new Uint8Array(40).fill(7), "one whole stream"],
    ["a filter type of 5", withFilter(5, 0), "undefined filter type"],
    ["a filter type of 9 in its last row", withFilter(9, 7), "filter type"],
  ];
  for (const [name, data, reason] of broken) {
    it(`makes a record unusable with ${name}`, async () => {
      expect(await readInkFile(fileWith(basePng(data)))).toEqual({
        kind: "pixels",
        reason: "damaged",
        detail: expect.stringContaining(reason) as string,
      });
    });

    it(`is neither replaced nor written with ${name}`, async () => {
      const png = basePng(data);
      await expect(writeInkFile(fileWith(png), record)).rejects.toThrow(
        "the file's record is unusable",
      );
      await expect(writeInkFile(image, withBase(png))).rejects.toThrow(
        "record breaks the format",
      );
    });
  }
});

describe("fingerprintOf", () => {
  it("is the SHA-256 of the bytes", async () => {
    expect(await fingerprintOf(new TextEncoder().encode("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("drawingOf", () => {
  const png = encodePng(blank(2, 2));

  it("is the same whatever the file's text says, and only then", async () => {
    const said = await writeText(png, "reading", ["TA"]);
    const other = await writeText(said, "reading", ["KA"]);
    expect(await fingerprintOf(said)).not.toBe(await fingerprintOf(other));
    expect(await drawingOf(said)).toBe(await drawingOf(other));
    expect(await drawingOf(said)).toBe(await fingerprintOf(png));
    const changed = encodePng(blank(3, 2));
    expect(await drawingOf(changed)).not.toBe(await drawingOf(png));
  });

  it("gives nothing for a file that is not a whole PNG", async () => {
    expect(await drawingOf(new TextEncoder().encode("x"))).toBeUndefined();
    expect(await drawingOf(png.subarray(0, 20))).toBeUndefined();
  });
});
