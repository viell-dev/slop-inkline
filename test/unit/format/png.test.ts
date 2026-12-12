import { describe, expect, it, vi } from "vitest";
import {
  PngError,
  crc32,
  deflate,
  encodeRgba,
  finished,
  finishedSliced,
  firstDamaged,
  imageHeader,
  inflate,
  inflateEach,
  isPng,
  pngSignature,
  readChunks,
  readChunksSliced,
  slicer,
  writeChunks,
  writeChunksSliced,
  type Chunk,
} from "../../../src/format/png.ts";
import { deflateSync, inflateSync } from "node:zlib";
import { blank, encodePng, header, pixelChunks } from "../../support/png.ts";
import { noise, paused } from "../../support/slices.ts";

/** Chunks of one file, told apart without going through all their bytes. */
const summary = (chunks: readonly Chunk[]): unknown[] =>
  chunks.map(({ type, data, damaged }) => [
    type,
    data.byteOffset,
    data.length,
    damaged,
  ]);

const ascii = (text: string): Uint8Array =>
  Uint8Array.from(text, (char) => char.charCodeAt(0));

describe("steps", () => {
  function* counted(): Generator<undefined, number, undefined> {
    yield;
    yield;
    return 7;
  }

  it("come to the same thing with pauses and without", async () => {
    expect(finished(counted())).toBe(7);
    expect(await finishedSliced(counted())).toBe(7);
    const { result, pauses } = await paused((pause) =>
      finishedSliced(counted(), { pause }),
    );
    expect(result).toBe(7);
    expect(pauses).toBe(2);
  });

  it("take no pause before a slice is over", async () => {
    let pauses = 0;
    const pause = (): Promise<void> => {
      pauses += 1;
      return Promise.resolve();
    };
    expect(await finishedSliced(counted(), { pause })).toBe(7);
    expect(pauses).toBe(0);
  });

  it("stop at what they throw, as a promise that fails", async () => {
    function* failing(): Generator<undefined, number, undefined> {
      yield;
      throw new RangeError("no");
    }
    expect(() => finished(failing())).toThrow("no");
    await expect(finishedSliced(failing())).rejects.toThrow("no");
  });
});

describe("crc32", () => {
  it("matches the standard check value", () => {
    expect(crc32(ascii("123456789"))).toBe(0xcbf43926);
  });

  it("spans several parts as one sequence", () => {
    expect(crc32(ascii("1234"), ascii("56789"))).toBe(0xcbf43926);
  });

  it("matches the CRC of a real IEND chunk", () => {
    expect(crc32(ascii("IEND"))).toBe(0xae426082);
  });

  it("matches bit-by-bit CRC-32 across every tail length and part split", () => {
    const bitByBit = (bytes: Uint8Array): number => {
      let crc = 0xffffffff;
      for (const byte of bytes) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit++) {
          crc = (crc & 1) !== 0 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
        }
      }
      return (crc ^ 0xffffffff) >>> 0;
    };
    const sample = noise(72);
    for (let length = 0; length <= 64; length++) {
      const slice = sample.subarray(3, 3 + length);
      expect(crc32(slice), `length ${String(length)}`).toBe(bitByBit(slice));
      if (length > 0) {
        const mid = Math.floor(length / 2);
        expect(
          crc32(slice.subarray(0, mid), slice.subarray(mid)),
          `split ${String(length)}`,
        ).toBe(bitByBit(slice));
      }
    }
  });
});

describe("inflateEach", () => {
  it("streams the same bytes and total as inflate, and stops past the limit", async () => {
    const raw = noise(40_000);
    const compressed = deflateSync(raw);
    const reconstructed = new Uint8Array(raw.length);
    const total = await inflateEach(
      new Uint8Array(compressed),
      (chunk, offset) => {
        reconstructed.set(chunk, offset);
      },
      { limit: raw.length },
    );
    expect(total).toBe(raw.length);
    expect(reconstructed).toEqual(raw);
    await expect(
      inflateEach(new Uint8Array(compressed), () => undefined, {
        limit: raw.length - 1,
      }),
    ).rejects.toThrow(`data expands beyond ${String(raw.length - 1)} bytes`);
  });
});

describe("readChunks, for a caller that looks at some chunks", () => {
  const damagedAt = (index: number): Uint8Array => {
    const bytes = encodePng(blank(2, 2)).slice();
    let at = pngSignature.length;
    for (let chunk = 0; chunk < index; chunk++) {
      at += 12 + new DataView(bytes.buffer).getUint32(at);
    }
    const end = at + 8 + new DataView(bytes.buffer).getUint32(at);
    // The chunk's CRC, wrong.
    bytes[end] = (bytes[end] ?? 0) ^ 0xff;
    return bytes;
  };

  it("works out only the CRCs it is asked for", () => {
    const image = damagedAt(1);
    expect(readChunks(image)[1]?.damaged).toBe(true);
    expect(readChunks(image, () => false)[1]?.damaged).toBeUndefined();
    expect(readChunks(image, (type) => type === "IDAT")[1]?.damaged).toBe(true);
  });

  it("still checks the header's, as the file's structure depends on it", () => {
    expect(() => readChunks(damagedAt(0), () => false)).toThrow(PngError);
  });

  it("still checks the file's structure", () => {
    const bytes = encodePng(blank(2, 2));
    expect(() =>
      readChunks(bytes.subarray(0, bytes.length - 4), () => false),
    ).toThrow(PngError);
  });
});

describe("readChunks and writeChunks", () => {
  const png = encodePng(blank(3, 2));

  it("round-trips a PNG byte for byte", () => {
    const chunks = readChunks(png);
    expect(chunks.map((chunk) => chunk.type)).toEqual(["IHDR", "IDAT", "IEND"]);
    expect(writeChunks(chunks)).toEqual(png);
  });

  it("reads the image header", () => {
    expect(imageHeader(readChunks(png))).toEqual({
      width: 3,
      height: 2,
      bitDepth: 8,
      colorType: 6,
      interlaced: false,
    });
  });

  it("recognizes the signature", () => {
    expect(isPng(png)).toBe(true);
    expect(isPng(pngSignature.subarray(0, 7))).toBe(false);
    expect(isPng(ascii("GIF89a\0\0\0\0"))).toBe(false);
  });

  it("ignores bytes after IEND", () => {
    const padded = new Uint8Array(png.length + 3);
    padded.set(png);
    expect(readChunks(padded)).toHaveLength(3);
  });

  it("rejects a file that is not a PNG", () => {
    expect(() => readChunks(ascii("not a png at all"))).toThrow(PngError);
  });

  it("rejects a damaged chunk", () => {
    const damaged = png.slice();
    // A byte inside IHDR's data.
    damaged[20] = (damaged[20] ?? 0) ^ 0xff;
    expect(() => readChunks(damaged)).toThrow("bad CRC in IHDR chunk");
  });

  it("rejects a truncated file", () => {
    expect(() => readChunks(png.subarray(0, png.length - 4))).toThrow(
      "truncated chunk",
    );
    expect(() => readChunks(png.subarray(0, 20))).toThrow("truncated chunk");
  });

  it("rejects a file without IEND", () => {
    const chunks = readChunks(png).filter((chunk) => chunk.type !== "IEND");
    expect(() => readChunks(writeChunks(chunks))).toThrow("truncated chunk");
  });

  it("rejects a file that does not start with IHDR", () => {
    const [first, ...rest] = pixelChunks(blank(1, 1));
    if (first === undefined) throw new Error("no chunks");
    const swapped: Chunk[] = [...rest.slice(0, 1), first, ...rest.slice(1)];
    expect(() => readChunks(writeChunks(swapped))).toThrow(
      "first chunk is not IHDR",
    );
  });

  it("rejects an invalid chunk type when writing", () => {
    expect(() =>
      writeChunks([{ type: "IH!R", data: new Uint8Array() }]),
    ).toThrow(PngError);
  });
});

describe("deflate and inflate", () => {
  it("round-trip bytes", async () => {
    const bytes = ascii("Inkline ".repeat(100));
    const compressed = await deflate(bytes);
    expect(compressed.length).toBeLessThan(bytes.length);
    expect(await inflate(compressed)).toEqual(bytes);
  });

  it("refuses output beyond the limit", async () => {
    const compressed = await deflate(new Uint8Array(100_000));
    await expect(inflate(compressed, { limit: 99_999 })).rejects.toThrow(
      "data expands beyond 99999 bytes",
    );
    expect(await inflate(compressed, { limit: 100_000 })).toHaveLength(100_000);
  });

  it("refuses a highly compressed input that passes the limit", async () => {
    // 16 MiB of zeros compresses to about 16 KiB. How much input Node reads
    // ahead varies, so how early inflation stops is checked in Obsidian's
    // renderer, by test/e2e/specs/format.e2e.ts. Node's zlib makes the same
    // bytes as deflate() here, in a thirtieth of the time (#362), and this
    // test is about inflating them.
    const compressed = deflateSync(new Uint8Array(16 * 1024 * 1024));
    await expect(inflate(compressed, { limit: 1024 * 1024 })).rejects.toThrow(
      "data expands beyond 1048576 bytes",
    );
  });

  it("reads all of the input otherwise", async () => {
    const compressed = await deflate(new Uint8Array(200_000).fill(7));
    let consumed = 0;
    await inflate(compressed, { onInput: (bytes) => (consumed = bytes) });
    expect(consumed).toBe(compressed.length);
  });

  it("rejects corrupt data", async () => {
    await expect(inflate(ascii("not zlib data"))).rejects.toThrow();
  });
});

describe("work in slices", () => {
  const chunks: Chunk[] = [
    header(1, 1),
    { type: "teXt", data: noise(40_000) },
    { type: "IDAT", data: noise(200_000) },
    { type: "IEND", data: new Uint8Array(0) },
  ];
  /** A file with a byte of a chunk's data changed, with its CRC left alone. */
  const damaged = (type: string): Uint8Array => {
    const bytes = writeChunks(chunks).slice();
    const at = readChunks(bytes).find((chunk) => chunk.type === type);
    if (at === undefined) throw new Error(`no ${type}`);
    const offset = at.data.byteOffset - bytes.byteOffset + 100;
    bytes[offset] = (bytes[offset] ?? 0) ^ 0xff;
    return bytes;
  };

  it("pauses only once the work has taken long enough", async () => {
    let now = 0;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
    let pauses = 0;
    const breather = slicer(() => {
      pauses += 1;
      return Promise.resolve();
    });
    now = 12;
    await breather();
    expect(pauses).toBe(0);
    now = 13;
    await breather();
    expect(pauses).toBe(1);
    // A new slice starts from the pause.
    await breather();
    expect(pauses).toBe(1);
    clock.mockRestore();
  });

  it("never pauses without a pause to take", async () => {
    await expect(slicer(undefined)()).resolves.toBeUndefined();
  });

  it("writes the same file as writeChunks", async () => {
    expect(await writeChunksSliced(chunks)).toEqual(writeChunks(chunks));
  });

  it("pauses all through a large chunk's CRC", async () => {
    const { result, pauses } = await paused((pause) =>
      writeChunksSliced(chunks, { pause }),
    );
    expect(result).toEqual(writeChunks(chunks));
    expect(pauses).toBeGreaterThanOrEqual(6);
  });

  it("finds no damage in a sound file", async () => {
    const bytes = writeChunks(chunks);
    const read = readChunks(bytes, () => false);
    expect(await firstDamaged(bytes, read)).toBeUndefined();
  });

  it("finds the damage readChunks finds", async () => {
    for (const type of ["teXt", "IDAT"]) {
      const bytes = damaged(type);
      const read = readChunks(bytes, () => false);
      expect(read.some((chunk) => chunk.damaged === true)).toBe(false);
      const found = await firstDamaged(bytes, read);
      expect(found?.type).toBe(type);
      expect(
        readChunks(bytes).find((chunk) => chunk.damaged === true)?.type,
      ).toBe(type);
    }
  });

  it("finds a wrong CRC itself, and damage in a chunk's type", async () => {
    const wrongCrc = writeChunks(chunks).slice();
    const last = readChunks(wrongCrc).find(({ type }) => type === "IDAT");
    if (last === undefined) throw new Error("no IDAT");
    const end = last.data.byteOffset + last.data.length;
    wrongCrc[end] = (wrongCrc[end] ?? 0) ^ 1;
    const found = await firstDamaged(
      wrongCrc,
      readChunks(wrongCrc, () => false),
    );
    expect(found?.type).toBe("IDAT");
  });

  it("reads chunks from a view into a larger buffer", async () => {
    const file = damaged("IDAT");
    const padded = new Uint8Array(file.length + 13);
    padded.set(file, 7);
    const view = padded.subarray(7, 7 + file.length);
    const found = await firstDamaged(
      view,
      readChunks(view, () => false),
    );
    expect(found?.type).toBe("IDAT");
  });

  it("reads what readChunks reads, whichever chunk is damaged", async () => {
    const sound = writeChunks(chunks);
    expect(summary(await readChunksSliced(sound))).toEqual(
      summary(readChunks(sound)),
    );
    for (const type of ["teXt", "IDAT"]) {
      const bytes = damaged(type);
      const read = await readChunksSliced(bytes);
      expect(summary(read)).toEqual(summary(readChunks(bytes)));
      expect(read.filter(({ damaged: bad }) => bad === true)).toHaveLength(1);
    }
  });

  it("marks every damaged chunk, not just the first", async () => {
    const bytes = writeChunks(chunks).slice();
    for (const { data } of readChunks(bytes).slice(1, -1)) {
      const at = data.byteOffset + 1;
      bytes[at] = (bytes[at] ?? 0) ^ 1;
    }
    const read = await readChunksSliced(bytes);
    expect(summary(read)).toEqual(summary(readChunks(bytes)));
    expect(read.filter(({ damaged: bad }) => bad === true).length).toBe(
      chunks.length - 2,
    );
  });

  it("refuses what readChunks refuses, with the same message", async () => {
    const sound = writeChunks(chunks);
    const header = readChunks(sound)[0]?.data;
    if (header === undefined) throw new Error("no IHDR");
    const badHeader = sound.slice();
    badHeader[header.byteOffset] = (badHeader[header.byteOffset] ?? 0) ^ 1;
    for (const bytes of [
      badHeader,
      sound.subarray(0, sound.length - 1),
      sound.subarray(1),
      new Uint8Array(0),
    ]) {
      let refusal = "";
      try {
        readChunks(bytes);
      } catch (error) {
        refusal = String(error);
      }
      expect(refusal).not.toBe("");
      await expect(readChunksSliced(bytes)).rejects.toThrow(
        refusal.replace("PngError: ", ""),
      );
    }
  });

  it("reads chunks in slices from a view into a larger buffer", async () => {
    const file = damaged("IDAT");
    const padded = new Uint8Array(file.length + 13);
    padded.set(file, 7);
    const view = padded.subarray(7, 7 + file.length);
    expect(summary(await readChunksSliced(view))).toEqual(
      summary(readChunks(view)),
    );
  });

  it("pauses all through reading chunks, to the same result", async () => {
    const bytes = writeChunks(chunks);
    const { result, pauses } = await paused((pause) =>
      readChunksSliced(bytes, { pause }),
    );
    expect(summary(result)).toEqual(summary(readChunks(bytes)));
    expect(pauses).toBeGreaterThanOrEqual(6);
  });

  it("pauses all through a large chunk's check", async () => {
    const bytes = writeChunks(chunks);
    const { pauses } = await paused((pause) =>
      firstDamaged(
        bytes,
        readChunks(bytes, () => false),
        { pause },
      ),
    );
    expect(pauses).toBeGreaterThanOrEqual(6);
  });

  it("compresses to the same bytes, pausing all through", async () => {
    const bytes = noise(50_000);
    const whole = await deflate(bytes);
    const { result, pauses } = await paused((pause) =>
      deflate(bytes, { pause }),
    );
    expect(result).toEqual(whole);
    expect(pauses).toBeGreaterThanOrEqual(bytes.length / 1024);
  });

  it("decompresses to the same bytes, pausing all through", async () => {
    const bytes = noise(50_000);
    const compressed = await deflate(bytes);
    const { result, pauses } = await paused((pause) =>
      inflate(compressed, { pause }),
    );
    expect(result).toEqual(bytes);
    expect(pauses).toBeGreaterThanOrEqual(compressed.length / 1024);
  });

  it("still stops at the limit and at corrupt data, pausing", async () => {
    const compressed = await deflate(new Uint8Array(100_000));
    await expect(
      paused((pause) => inflate(compressed, { limit: 99_999, pause })),
    ).rejects.toThrow("data expands beyond 99999 bytes");
    await expect(
      paused((pause) => inflate(ascii("not zlib data"), { pause })),
    ).rejects.toThrow();
  });
});

describe("readChunks and ancillary chunks", () => {
  const [ihdr, idat, iend] = pixelChunks(blank(1, 1));
  if (ihdr === undefined || idat === undefined || iend === undefined) {
    throw new Error("no chunks");
  }
  const note: Chunk = { type: "tEXt", data: ascii("Note\0x") };

  it("passes over a damaged ancillary chunk, marking it", () => {
    const png = writeChunks([ihdr, note, idat, iend]);
    // The last byte of the text.
    png[8 + 25 + 8 + note.data.length - 1] = 0x79;
    const chunks = readChunks(png);
    expect(chunks.map((chunk) => chunk.type)).toEqual([
      "IHDR",
      "tEXt",
      "IDAT",
      "IEND",
    ]);
    expect(chunks[1]?.damaged).toBe(true);
    expect(chunks[2]?.damaged).toBeUndefined();
  });

  it("marks nothing in a file that is whole", () => {
    const chunks = readChunks(writeChunks([ihdr, note, idat, iend]));
    expect(chunks.every((chunk) => chunk.damaged === undefined)).toBe(true);
  });

  it("marks damaged image data, for decoding to find out what it did", () => {
    const png = writeChunks([ihdr, idat, iend]);
    // The first byte of the image data.
    png[8 + 25 + 8] = (png[8 + 25 + 8] ?? 0) ^ 1;
    expect(readChunks(png).map((chunk) => chunk.damaged)).toEqual([
      undefined,
      true,
      undefined,
    ]);
  });

  it("marks a wrong CRC on IEND", () => {
    const png = writeChunks([ihdr, idat, iend]);
    png[png.length - 1] = (png[png.length - 1] ?? 0) ^ 1;
    expect(readChunks(png).at(-1)?.damaged).toBe(true);
  });

  it("refuses a critical chunk PNG does not define, with a good CRC", () => {
    for (const type of ["ABCD", "AbCD", "Inkl"]) {
      const png = writeChunks([
        ihdr,
        { type, data: new Uint8Array(1) },
        idat,
        iend,
      ]);
      expect(() => readChunks(png)).toThrow(`unknown critical chunk ${type}`);
    }
  });

  it("keeps ancillary chunks it does not know", () => {
    const unknown: Chunk = { type: "abCd", data: new Uint8Array(1) };
    expect(readChunks(writeChunks([ihdr, unknown, idat, iend]))).toHaveLength(
      4,
    );
  });

  /** A sound file with an empty second chunk, for a test to spoil. */
  const withEmptyChunk = (): Uint8Array<ArrayBuffer> =>
    writeChunks([ihdr, { type: "abCd", data: new Uint8Array(0) }, idat, iend]);

  /** A file whose second chunk has these bytes for its type, and a good CRC. */
  const withType = (type: string): Uint8Array => {
    const png = withEmptyChunk();
    const bytes = Uint8Array.from(type, (char) => char.charCodeAt(0));
    const at = 8 + 25 + 4;
    png.set(bytes, at);
    new DataView(png.buffer).setUint32(at + 4, crc32(bytes));
    return png;
  };

  it("refuses a chunk type that is not four letters, whatever else it is", () => {
    // Either side of each run of letters, and in every place, with a good CRC.
    for (const type of [
      "1abc",
      "a1bc",
      "ab1c",
      "abc1",
      "a bc",
      "a@bc",
      "a[bc",
      "a`bc",
      "a{bc",
      "a\u00e9bc",
    ]) {
      expect(() => readChunks(withType(type)), type).toThrow(
        "invalid chunk type",
      );
    }
    for (const type of ["aAbC", "zZzZ"]) {
      expect(readChunks(withType(type)), type).toHaveLength(4);
    }
  });

  /**
   * A file whose second chunk says it holds `length` bytes, standing in for a
   * file long enough to hold them: only the file's length is compared with a
   * chunk's, and checking the CRC of 2 GiB of real bytes takes minutes.
   */
  const withLength = (length: number): Uint8Array => {
    const png = withEmptyChunk();
    new DataView(png.buffer).setUint32(8 + 25, length);
    return Object.defineProperty(png, "length", { value: 2 ** 33 });
  };

  it("refuses a chunk longer than PNG allows, in a file that could hold it", () => {
    expect(() => readChunks(withLength(2 ** 31))).toThrow("truncated chunk");
    // PNG's longest gets as far as the CRC, which lies past the bytes here.
    expect(() => readChunks(withLength(2 ** 31 - 1))).toThrow(RangeError);
  });

  it("gives views of the file, not copies", () => {
    const png = writeChunks([ihdr, note, idat, iend]);
    expect(readChunks(png)[1]?.data.buffer).toBe(png.buffer);
  });
});

describe("readChunks checks the critical chunks", () => {
  const [ihdr, idat, iend] = pixelChunks(blank(2, 2));
  if (ihdr === undefined || idat === undefined || iend === undefined) {
    throw new Error("no chunks");
  }
  const palette: Chunk = { type: "PLTE", data: new Uint8Array(3) };
  const text: Chunk = { type: "tEXt", data: ascii("k\0v") };
  const headerWith = (bitDepth: number, colorType: number): Chunk => {
    const chunk = header(2, 2);
    const data = chunk.data.slice();
    data[8] = bitDepth;
    data[9] = colorType;
    return { type: "IHDR", data };
  };

  const cases: [string, Chunk[], string][] = [
    ["a second IHDR", [ihdr, ihdr, idat, iend], "more than one IHDR chunk"],
    ["no image data", [ihdr, iend], "no IDAT chunk"],
    [
      "split image data",
      [ihdr, idat, text, idat, iend],
      "IDAT chunks are not consecutive",
    ],
    [
      "a non-empty IEND",
      [ihdr, idat, { type: "IEND", data: ascii("x") }],
      "IEND is not empty",
    ],
    [
      "an empty IHDR",
      [{ type: "IHDR", data: new Uint8Array() }, idat, iend],
      "IHDR is not 13 bytes",
    ],
    ["a zero width", [header(0, 2), idat, iend], "IHDR has an invalid size"],
    ["a zero height", [header(2, 0), idat, iend], "IHDR has an invalid size"],
    [
      "a width of 2^31",
      [header(2 ** 31, 2), idat, iend],
      "IHDR has an invalid size",
    ],
    [
      "a height of 2^31",
      [header(2, 2 ** 31), idat, iend],
      "IHDR has an invalid size",
    ],
    [
      "bit depth 3",
      [headerWith(3, 6), idat, iend],
      "IHDR has an invalid bit depth or color type",
    ],
    [
      "colour type 5",
      [headerWith(8, 5), idat, iend],
      "IHDR has an invalid bit depth or color type",
    ],
    [
      "a palette image without PLTE",
      [headerWith(8, 3), idat, iend],
      "no PLTE chunk",
    ],
    [
      "PLTE in a greyscale image",
      [headerWith(8, 0), palette, idat, iend],
      "PLTE chunk in a grayscale image",
    ],
    [
      "PLTE in a greyscale image with alpha",
      [headerWith(8, 4), palette, idat, iend],
      "PLTE chunk in a grayscale image",
    ],
    [
      "PLTE after the image data",
      [headerWith(8, 2), idat, palette, iend],
      "PLTE chunk after IDAT",
    ],
    [
      "two PLTE chunks",
      [headerWith(8, 3), palette, palette, idat, iend],
      "more than one PLTE chunk",
    ],
  ];

  for (const [name, chunks, message] of cases) {
    it(`refuses ${name}`, () => {
      expect(() => readChunks(writeChunks(chunks))).toThrow(message);
    });
  }

  it("accepts the largest size PNG allows", () => {
    for (const chunk of [header(2 ** 31 - 1, 2), header(2, 2 ** 31 - 1)]) {
      expect(readChunks(writeChunks([chunk, idat, iend]))).toHaveLength(3);
    }
  });

  it("accepts a palette image with its PLTE and a truecolour one with a suggested palette", () => {
    expect(
      readChunks(writeChunks([headerWith(8, 3), palette, idat, iend])),
    ).toHaveLength(4);
    expect(
      readChunks(writeChunks([headerWith(8, 2), palette, idat, iend])),
    ).toHaveLength(4);
  });

  const paletteOf = (entries: number): Chunk => ({
    type: "PLTE",
    data: new Uint8Array(entries * 3),
  });
  // How long a palette is tells a reader no more than the image data does: it
  // is for whatever decodes the image, and the record is read all the same.
  const paletteCases: [string, Chunk, Chunk][] = [
    [
      "an empty PLTE",
      headerWith(8, 3),
      { type: "PLTE", data: new Uint8Array(0) },
    ],
    [
      "a PLTE of one byte",
      headerWith(8, 3),
      { type: "PLTE", data: new Uint8Array(1) },
    ],
    [
      "a PLTE of four bytes",
      headerWith(8, 3),
      { type: "PLTE", data: new Uint8Array(4) },
    ],
    ["257 palette entries", headerWith(8, 3), paletteOf(257)],
    ["three entries at bit depth 1", headerWith(1, 3), paletteOf(3)],
    ["257 suggested entries", headerWith(8, 2), paletteOf(257)],
  ];
  for (const [name, ihdrChunk, plte] of paletteCases) {
    it(`leaves ${name} to whatever decodes the image`, () => {
      expect(
        readChunks(writeChunks([ihdrChunk, plte, idat, iend])),
      ).toHaveLength(4);
    });
  }

  it("accepts as many entries as the bit depth allows", () => {
    expect(
      readChunks(writeChunks([headerWith(1, 3), paletteOf(2), idat, iend])),
    ).toHaveLength(4);
    expect(
      readChunks(writeChunks([headerWith(8, 3), paletteOf(256), idat, iend])),
    ).toHaveLength(4);
    expect(
      readChunks(writeChunks([headerWith(8, 6), paletteOf(256), idat, iend])),
    ).toHaveLength(4);
  });

  it("refuses an invalid method of compression, filtering, or interlacing", () => {
    for (const [at, method] of [
      [10, 1],
      [11, 1],
      [12, 2],
    ] as const) {
      const data = header(2, 2).data.slice();
      data[at] = method;
      expect(() =>
        readChunks(writeChunks([{ type: "IHDR", data }, idat, iend])),
      ).toThrow("IHDR has an invalid method");
    }
  });
});

/** Undoes PNG's row filters, returning the pixels and each row's filter. */
function unfilter(
  raw: Uint8Array,
  width: number,
  height: number,
): { pixels: Uint8Array; filters: number[] } {
  const stride = width * 4;
  const pixels = new Uint8Array(stride * height);
  const filters: number[] = [];
  for (let y = 0; y < height; y++) {
    const type = raw[y * (stride + 1)] ?? -1;
    filters.push(type);
    for (let x = 0; x < stride; x++) {
      const value = raw[y * (stride + 1) + 1 + x] ?? 0;
      const left = x >= 4 ? (pixels[y * stride + x - 4] ?? 0) : 0;
      const up = y > 0 ? (pixels[(y - 1) * stride + x] ?? 0) : 0;
      const upLeft =
        x >= 4 && y > 0 ? (pixels[(y - 1) * stride + x - 4] ?? 0) : 0;
      const estimate = left + up - upLeft;
      const [toLeft, toUp, toUpLeft] = [left, up, upLeft].map((byte) =>
        Math.abs(estimate - byte),
      );
      const paeth =
        (toLeft ?? 0) <= (toUp ?? 0) && (toLeft ?? 0) <= (toUpLeft ?? 0)
          ? left
          : (toUp ?? 0) <= (toUpLeft ?? 0)
            ? up
            : upLeft;
      const predicted = [0, left, up, Math.floor((left + up) / 2), paeth][type];
      if (predicted === undefined) throw new Error(`filter ${String(type)}`);
      pixels[y * stride + x] = (value + predicted) & 0xff;
    }
  }
  return { pixels, filters };
}

/** The image data of a PNG's `IDAT` chunks, joined and inflated. */
function imageData(chunks: readonly Chunk[]): Uint8Array {
  const parts = chunks.filter((chunk) => chunk.type === "IDAT");
  const joined = new Uint8Array(
    parts.reduce((total, chunk) => total + chunk.data.length, 0),
  );
  let offset = 0;
  for (const part of parts) {
    joined.set(part.data, offset);
    offset += part.data.length;
  }
  return new Uint8Array(inflateSync(joined));
}

async function decoded(width: number, height: number, data: Uint8Array) {
  const chunks = readChunks(await encodeRgba(width, height, data));
  expect(chunks.at(0)?.type).toBe("IHDR");
  expect(chunks.at(-1)?.type).toBe("IEND");
  expect(chunks.slice(1, -1).every((chunk) => chunk.type === "IDAT")).toBe(
    true,
  );
  expect(imageHeader(chunks)).toEqual({
    width,
    height,
    bitDepth: 8,
    colorType: 6,
    interlaced: false,
  });
  return unfilter(imageData(chunks), width, height);
}
describe("encodeRgba", () => {
  it("encodes pixels that decode back exactly", async () => {
    let seed = 3;
    for (const [width, height] of [
      [1, 1],
      [3, 2],
      [17, 5],
    ] as const) {
      const data = Uint8Array.from({ length: width * height * 4 }, () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed >>> 24;
      });
      expect((await decoded(width, height, data)).pixels).toEqual(data);
    }
  });

  it("picks the filter that leaves the smallest bytes for each row", async () => {
    // Rows that grow along, then rows that repeat the one above.
    const width = 16;
    const data = new Uint8Array(width * 4 * 3);
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < 3; y++)
        data.fill(x * 9, (y * width + x) * 4, (y * width + x) * 4 + 4);
    }
    const { pixels, filters } = await decoded(width, 3, data);
    expect(pixels).toEqual(data);
    expect(filters).toEqual([1, 2, 2]);
  });

  // How long the encoder works between its pauses, as a share of the whole
  // encoding: a slice is 12 ms and a batch more, so each stretch is a small
  // part of it, and an encoder that pauses in only some of its steps, or not
  // to its end, spends most of it in one. A share, not milliseconds, as other
  // work on the machine lengthens every stretch and the whole alike: a limit of
  // 100 ms failed under load where nothing was wrong (#420). On Windows 11 the
  // longest stretch was 0.07 to 0.15 of an encoding, with the machine busy and
  // with ten busy processes beside it as well, against 0.71 to 0.91 with the
  // pause after each batch of rows taken out, and the whole with no pauses.
  // The fastest of three, as a stall of the machine's can lengthen one stretch
  // of a run. That can pass a stall in the first run alone, so the first run
  // has a limit of its own, and the next test counts the pauses with no clock
  // at all. Each run's stretches are in the message, should all three fail.
  // Each encoding took up to 5.6 s under that load, and the test ran past
  // Vitest's 5 s once in a whole run, so it has 30 s, which it promises
  // nothing about.
  it("pauses all through a long encoding, to its end", async () => {
    const width = 512;
    const height = 512;
    let seed = 5;
    const data = Uint8Array.from({ length: width * height * 4 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed >>> 24;
    });
    /** One encoding's stretches between pauses, its whole time, its bytes. */
    const encoded = async (): Promise<{
      stretches: number[];
      whole: number;
      bytes: Uint8Array;
    }> => {
      const stretches: number[] = [];
      const start = performance.now();
      let last = start;
      const bytes = await encodeRgba(width, height, data, {
        // A task of its own, as a frame or input would need.
        pause: async () => {
          stretches.push(performance.now() - last);
          await new Promise((resolve) => setImmediate(resolve));
          last = performance.now();
        },
      });
      // From the last pause to the end, too.
      stretches.push(performance.now() - last);
      return { stretches, whole: performance.now() - start, bytes };
    };
    type Run = Awaited<ReturnType<typeof encoded>>;
    /** The longest stretch of a run, as a share of its whole. */
    const longest = ({ stretches, whole }: Run): number =>
      Math.max(...stretches) / whole;
    const runs: Run[] = [];
    for (let run = 0; run < 3; run++) {
      const result = await encoded();
      runs.push(result);
      if (longest(result) < 0.4) break;
    }
    const report = runs
      .map(
        ({ stretches, whole }) =>
          `${stretches.map((ms) => ms.toFixed(1)).join(", ")} of ${whole.toFixed(1)} ms`,
      )
      .join(" | ");
    const shares = runs.map(longest);
    expect(Math.min(...shares), report).toBeLessThan(0.4);
    expect(shares[0], report).toBeLessThan(0.6);
    // The image data spans chunks of at most 64 KiB, each checksummed.
    const chunks = readChunks(runs.at(-1)?.bytes ?? new Uint8Array());
    const parts = chunks.filter((chunk) => chunk.type === "IDAT");
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((chunk) => chunk.data.length <= 64 * 1024)).toBe(true);
    expect(imageData(chunks).length).toBe((width * 4 + 1) * height);
  }, 30_000);

  // This checks where it pauses, by a clock of its own, not how fast: it took
  // 0.5 seconds alone and up to 2.8 under load (#362).
  it("offers a pause after every batch of rows and every chunk", async () => {
    const width = 512;
    const height = 512;
    let seed = 5;
    const data = Uint8Array.from({ length: width * height * 4 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed >>> 24;
    });
    // A clock on which every check finds its slice over, so each place the
    // encoder looks at the clock pauses, however fast the machine is.
    let now = 0;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => {
      now += 13;
      return now;
    });
    let pauses = 0;
    try {
      const bytes = await encodeRgba(width, height, data, {
        pause: () => {
          pauses += 1;
          return Promise.resolve();
        },
      });
      const parts = readChunks(bytes).filter((chunk) => chunk.type === "IDAT");
      const rowBytes = width * 4 + 1;
      const batches = Math.ceil(
        height / Math.max(1, Math.floor((64 * 1024) / rowBytes)),
      );
      // The last chunk's pause comes only if it is full, so one fewer is fine.
      expect(pauses).toBeGreaterThanOrEqual(batches + parts.length - 1);
      expect(pauses).toBeLessThanOrEqual(batches + parts.length);
    } finally {
      clock.mockRestore();
    }
  }, 30_000);

  it("refuses pixels that do not match the size", async () => {
    await expect(encodeRgba(2, 2, new Uint8Array(15))).rejects.toThrow(
      "pixel data does not match the size",
    );
    await expect(encodeRgba(0, 2, new Uint8Array(0))).rejects.toThrow(
      "invalid image size",
    );
  });
});
