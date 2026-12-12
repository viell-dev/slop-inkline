// PNG chunk reading and writing, enough to carry Inkline's record inside a
// PNG, and the encoding of a symbol's pixels. Pixels are never decoded here.
// See https://www.w3.org/TR/png-3/ for the format.

/** The eight bytes every PNG file starts with. */
export const pngSignature = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);

export interface Chunk {
  /** The four-letter chunk type, such as `IHDR`. */
  readonly type: string;
  readonly data: Uint8Array;
  /**
   * Set on a chunk whose CRC is wrong: what it holds cannot be trusted. Only
   * `IHDR`, which a reader depends on, is refused for that.
   */
  readonly damaged?: true;
}

export class PngError extends Error {
  override name = "PngError";
}

/**
 * Lets the page run, between slices of long work. Awaiting something else does
 * not: a stream's read that is ready goes on as a microtask, inside the same
 * task, so that seconds of promises still freeze the page.
 */
export type Pause = () => Promise<void>;

/** For work that can be long: what lets the page run between its slices. */
export interface Pausing {
  readonly pause?: Pause | undefined;
}

/** How long work goes on before it pauses, in milliseconds. */
const sliceMilliseconds = 12;

/**
 * A function to call between pieces of work: it awaits `pause` once the work
 * since the last pause has taken more than {@link sliceMilliseconds}.
 */
export function slicer(pause: Pause | undefined): () => Promise<void> {
  let started = performance.now();
  return async () => {
    if (pause === undefined) return;
    if (performance.now() - started <= sliceMilliseconds) return;
    await pause();
    started = performance.now();
  };
}

/**
 * Work written as steps, each `yield` a place where it can pause. The same code
 * then runs at once, for a caller that cannot wait, and in slices, for a large
 * file, so that the two cannot come to read a file differently.
 */
export type Steps<T> = Generator<undefined, T, undefined>;

/** What `steps` come to, with no pause. */
export function finished<T>(steps: Steps<T>): T {
  for (;;) {
    const step = steps.next();
    if (step.done === true) return step.value;
  }
}

/** What `steps` come to, with `pause` awaited every few milliseconds. */
export async function finishedSliced<T>(
  steps: Steps<T>,
  { pause }: Pausing = {},
): Promise<T> {
  const breather = slicer(pause);
  for (;;) {
    const step = steps.next();
    if (step.done === true) return step.value;
    await breather();
  }
}

/**
 * Eight 256-entry CRC-32 lookup tables for slicing-by-8 (`Int32Array` keeps
 * values unboxed 32-bit integers in V8): processes eight bytes per iteration
 * via `DataView` on buffers of 64+ bytes, avoiding `for...of` overhead on
 * typed arrays (~28 ms -> ~10 ms per 8 MiB).
 */
const crcTables = (() => {
  const t0 = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t0[n] = c | 0;
  }
  const tables: Int32Array[] = [t0];
  for (let t = 1; t < 8; t++) {
    const prev = tables[t - 1];
    const next = new Int32Array(256);
    if (prev !== undefined) {
      for (let n = 0; n < 256; n++) {
        const p = prev[n] ?? 0;
        next[n] = ((t0[p & 0xff] ?? 0) ^ (p >>> 8)) | 0;
      }
    }
    tables.push(next);
  }
  return tables;
})();

const crcT0 = crcTables[0] ?? new Int32Array(256);
const crcT1 = crcTables[1] ?? new Int32Array(256);
const crcT2 = crcTables[2] ?? new Int32Array(256);
const crcT3 = crcTables[3] ?? new Int32Array(256);
const crcT4 = crcTables[4] ?? new Int32Array(256);
const crcT5 = crcTables[5] ?? new Int32Array(256);
const crcT6 = crcTables[6] ?? new Int32Array(256);
const crcT7 = crcTables[7] ?? new Int32Array(256);

/** A CRC-32 under way, taken on through `part`. */
function extendCrc(start: number, part: Uint8Array): number {
  let crc = start | 0;
  const length = part.length;
  let index = 0;
  // Avoid allocating a `DataView` on small chunks (such as `IHDR` or `iTXt`).
  if (length >= 64) {
    const view = new DataView(part.buffer, part.byteOffset, length);
    const end8 = length - 7;
    for (; index < end8; index += 8) {
      const lo = crc ^ view.getInt32(index, true);
      const hi = view.getInt32(index + 4, true);
      crc =
        (crcT7[lo & 0xff] ?? 0) ^
        (crcT6[(lo >>> 8) & 0xff] ?? 0) ^
        (crcT5[(lo >>> 16) & 0xff] ?? 0) ^
        (crcT4[lo >>> 24] ?? 0) ^
        (crcT3[hi & 0xff] ?? 0) ^
        (crcT2[(hi >>> 8) & 0xff] ?? 0) ^
        (crcT1[(hi >>> 16) & 0xff] ?? 0) ^
        (crcT0[hi >>> 24] ?? 0);
    }
  }
  for (; index < length; index++) {
    crc = (crcT0[(crc ^ (part[index] ?? 0)) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return crc;
}

/** The CRC-32 that PNG uses, over the given byte sequences in order. */
export function crc32(...parts: readonly Uint8Array[]): number {
  let crc = 0xffffffff;
  for (const part of parts) crc = extendCrc(crc, part);
  return (crc ^ 0xffffffff) >>> 0;
}

/** How many bytes a CRC takes in at a time, under a millisecond's work. */
const crcSliceBytes = 32 * 1024;

/** {@link crc32} as steps. */
function* crcSteps(parts: readonly Uint8Array[]): Steps<number> {
  let crc = 0xffffffff;
  for (const part of parts) {
    for (let offset = 0; offset < part.length; offset += crcSliceBytes) {
      crc = extendCrc(crc, part.subarray(offset, offset + crcSliceBytes));
      yield;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function typeBytes(type: string): Uint8Array {
  if (!/^[A-Za-z]{4}$/.test(type)) {
    throw new PngError(`invalid chunk type ${JSON.stringify(type)}`);
  }
  return Uint8Array.from(type, (char) => char.charCodeAt(0));
}

/** Whether a byte is an ASCII letter (`A`–`Z` or `a`–`z`). */
function isAsciiLetter(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

/** The critical chunks PNG defines; any other is refused. */
const criticalChunks = new Set(["IHDR", "PLTE", "IDAT", "IEND"]);

/**
 * The most chunks read from a file, far more than any encoder writes, so that
 * a crafted file of empty chunks costs little memory.
 */
export const maxChunks = 65_536;

/** Whether the bytes start with the PNG signature. */
export function isPng(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 137 &&
    bytes[1] === 80 &&
    bytes[2] === 78 &&
    bytes[3] === 71 &&
    bytes[4] === 13 &&
    bytes[5] === 10 &&
    bytes[6] === 26 &&
    bytes[7] === 10
  );
}

/** An image's header fields, from its `IHDR` chunk. */
export interface ImageHeader {
  readonly width: number;
  readonly height: number;
  readonly bitDepth: number;
  readonly colorType: number;
  readonly interlaced: boolean;
}

/** The bit depths PNG allows for each colour type. */
const bitDepths: ReadonlyMap<number, readonly number[]> = new Map([
  [0, [1, 2, 4, 8, 16]],
  [2, [8, 16]],
  [3, [1, 2, 4, 8]],
  [4, [8, 16]],
  [6, [8, 16]],
]);

function parseHeader(data: Uint8Array): ImageHeader {
  if (data.length !== 13) throw new PngError("IHDR is not 13 bytes");
  const view = new DataView(data.buffer, data.byteOffset, 13);
  const width = view.getUint32(0);
  const height = view.getUint32(4);
  const [bitDepth = 0, colorType = 0, compression, filter, interlace] =
    data.subarray(8);
  if (width < 1 || height < 1 || width > 0x7fffffff || height > 0x7fffffff) {
    throw new PngError("IHDR has an invalid size");
  }
  if (!bitDepths.get(colorType)?.includes(bitDepth)) {
    throw new PngError("IHDR has an invalid bit depth or color type");
  }
  if (
    compression !== 0 ||
    filter !== 0 ||
    (interlace !== 0 && interlace !== 1)
  ) {
    throw new PngError("IHDR has an invalid method");
  }
  return { width, height, bitDepth, colorType, interlaced: interlace === 1 };
}

/**
 * Checks the critical chunks: one valid `IHDR` first, a `PLTE` before the
 * image data where the colour type needs one and never where it forbids one,
 * consecutive `IDAT` chunks, and an empty `IEND` last.
 */
function checkStructure(chunks: readonly Chunk[]): void {
  const [first] = chunks;
  if (first?.type !== "IHDR") throw new PngError("first chunk is not IHDR");
  const { colorType } = parseHeader(first.data);
  let ihdrCount = 0;
  let idatCount = 0;
  let firstData = -1;
  let lastData = -1;
  let plteCount = 0;
  let palette = -1;
  for (let index = 0; index < chunks.length; index++) {
    const type = chunks[index]?.type;
    if (type === "IHDR") ihdrCount++;
    else if (type === "IDAT") {
      if (firstData === -1) firstData = index;
      lastData = index;
      idatCount++;
    } else if (type === "PLTE") {
      if (palette === -1) palette = index;
      plteCount++;
    }
  }
  if (ihdrCount !== 1) throw new PngError("more than one IHDR chunk");
  if (firstData === -1) throw new PngError("no IDAT chunk");
  if (lastData - firstData + 1 !== idatCount) {
    throw new PngError("IDAT chunks are not consecutive");
  }
  if (plteCount > 1) throw new PngError("more than one PLTE chunk");
  if (colorType === 3 && palette === -1) throw new PngError("no PLTE chunk");
  if ((colorType === 0 || colorType === 4) && palette !== -1) {
    throw new PngError("PLTE chunk in a grayscale image");
  }
  if (palette > firstData) throw new PngError("PLTE chunk after IDAT");
  const last = chunks[chunks.length - 1];
  if (last?.type !== "IEND" || last.data.length !== 0) {
    throw new PngError("IEND is not empty");
  }
}

/**
 * Splits a PNG file into its chunks, checking the signature, each chunk's
 * length and type, and the critical chunks' structure: one valid `IHDR` first,
 * with a correct CRC, a `PLTE` where needed, consecutive `IDAT`, an empty
 * `IEND` last, and no critical chunk PNG does not define, whose effect on the
 * image cannot be known. Any other chunk with a wrong CRC comes back marked
 * `damaged`, so that damage to the image data leaves the rest of a file
 * readable; decoding the image is what finds out what that damage did. Bytes
 * after `IEND` are ignored, as PNG decoders do. Pixels are not decoded, and
 * the chunks' data are views of `bytes`, not copies.
 *
 * `checked` says which chunks' CRCs to work out, every chunk's by default. A
 * chunk it leaves out comes back as if intact, so this is for a caller that
 * looks only at the chunks it names: working out a CRC takes about 10 ms for
 * each megabyte, which a large image's chunks need not cost it. `IHDR`'s is
 * always checked, as the file's structure depends on it.
 */
export function readChunks(
  bytes: Uint8Array,
  checked: (type: string) => boolean = () => true,
): Chunk[] {
  if (!isPng(bytes)) throw new PngError("not a PNG file");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: Chunk[] = [];
  let offset = pngSignature.length;
  for (;;) {
    if (offset + 12 > bytes.length) throw new PngError("truncated chunk");
    const length = view.getUint32(offset);
    const typeStart = offset + 4;
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (length > 0x7fffffff || dataEnd + 4 > bytes.length) {
      throw new PngError("truncated chunk");
    }
    const c0 = bytes[typeStart] ?? 0;
    const c1 = bytes[typeStart + 1] ?? 0;
    const c2 = bytes[typeStart + 2] ?? 0;
    const c3 = bytes[typeStart + 3] ?? 0;
    if (
      !isAsciiLetter(c0) ||
      !isAsciiLetter(c1) ||
      !isAsciiLetter(c2) ||
      !isAsciiLetter(c3)
    ) {
      throw new PngError("invalid chunk type");
    }
    const type = String.fromCharCode(c0, c1, c2, c3);
    // First letter lowercase marks an ancillary chunk; uppercase is critical.
    if (c0 < 97 && !criticalChunks.has(type)) {
      throw new PngError(`unknown critical chunk ${type}`);
    }
    const data = bytes.subarray(dataStart, dataEnd);
    const intact =
      (type !== "IHDR" && !checked(type)) ||
      crc32(bytes.subarray(typeStart, dataStart), data) ===
        view.getUint32(dataEnd);
    if (!intact && type === "IHDR") {
      throw new PngError("bad CRC in IHDR chunk");
    }
    if (chunks.length === 0 && type !== "IHDR") {
      throw new PngError("first chunk is not IHDR");
    }
    if (chunks.length === maxChunks) {
      throw new PngError(`more than ${String(maxChunks)} chunks`);
    }
    chunks.push(intact ? { type, data } : { type, data, damaged: true });
    offset = dataEnd + 4;
    if (type === "IEND") {
      checkStructure(chunks);
      return chunks;
    }
  }
}

/**
 * `chunks`, which {@link readChunks} took from `bytes` without working out their
 * CRCs, with each whose CRC is wrong marked `damaged`, as that would have, in
 * steps, so that a large file can be checked in slices.
 */
export function* checkedChunks(
  bytes: Uint8Array,
  chunks: readonly Chunk[],
): Steps<Chunk[]> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const checked: Chunk[] = [];
  for (const chunk of chunks) {
    const dataStart = chunk.data.byteOffset - bytes.byteOffset;
    const crc = yield* crcSteps([
      bytes.subarray(dataStart - 4, dataStart),
      chunk.data,
    ]);
    const intact = crc === view.getUint32(dataStart + chunk.data.length);
    checked.push(intact ? chunk : { ...chunk, damaged: true });
    yield;
  }
  return checked;
}

/**
 * {@link readChunks} for a large file, working out its CRCs in slices: what it
 * finds and what it refuses are the same, as a chunk's CRC decides neither,
 * apart from `IHDR`'s, which is always checked.
 */
export async function readChunksSliced(
  bytes: Uint8Array,
  options: Pausing = {},
): Promise<Chunk[]> {
  return finishedSliced(
    checkedChunks(
      bytes,
      readChunks(bytes, () => false),
    ),
    options,
  );
}

/**
 * The first of `chunks` whose CRC is wrong, if any, for chunks that
 * {@link readChunks} took from `bytes` and did not check, so that a large file
 * can be checked in slices.
 */
export async function firstDamaged(
  bytes: Uint8Array,
  chunks: readonly Chunk[],
  options: Pausing = {},
): Promise<Chunk | undefined> {
  const checked = await finishedSliced(checkedChunks(bytes, chunks), options);
  return checked.find(({ damaged }) => damaged === true);
}

/** A chunk with its CRC already computed. */
interface SealedChunk extends Chunk {
  readonly crc: number;
}

function seal(chunk: Chunk): SealedChunk {
  return { ...chunk, crc: crc32(typeBytes(chunk.type), chunk.data) };
}

/** Joins sealed chunks into a PNG file. */
function joinChunks(chunks: readonly SealedChunk[]): Uint8Array<ArrayBuffer> {
  const size = chunks.reduce(
    (total, chunk) => total + 12 + chunk.data.length,
    pngSignature.length,
  );
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  bytes.set(pngSignature);
  let offset = pngSignature.length;
  for (const chunk of chunks) {
    view.setUint32(offset, chunk.data.length);
    bytes.set(typeBytes(chunk.type), offset + 4);
    bytes.set(chunk.data, offset + 8);
    view.setUint32(offset + 8 + chunk.data.length, chunk.crc);
    offset += 12 + chunk.data.length;
  }
  return bytes;
}

/** Joins chunks into a PNG file, computing each length and CRC. */
export function writeChunks(chunks: readonly Chunk[]): Uint8Array<ArrayBuffer> {
  return joinChunks(chunks.map(seal));
}

/** {@link writeChunks} as steps. */
function* writeSteps(chunks: readonly Chunk[]): Steps<Uint8Array<ArrayBuffer>> {
  const sealed: SealedChunk[] = [];
  for (const chunk of chunks) {
    const crc = yield* crcSteps([typeBytes(chunk.type), chunk.data]);
    sealed.push({ ...chunk, crc });
  }
  return joinChunks(sealed);
}

/** {@link writeChunks} for a large file, working out each CRC in slices. */
export function writeChunksSliced(
  chunks: readonly Chunk[],
  options: Pausing = {},
): Promise<Uint8Array<ArrayBuffer>> {
  return finishedSliced(writeSteps(chunks), options);
}

/** The bytes of several parts, one after another. */
function joinBytes(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const output = new Uint8Array(
    parts.reduce((total, part) => total + part.length, 0),
  );
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

/** A chunk to add to a file, and the chunk of that file it goes in front of. */
export interface InsertedChunk {
  readonly chunk: Chunk;
  readonly before: Chunk;
}

/**
 * A PNG file with `removed` left out and `inserted` added, and every other byte
 * as it was. `chunks` are what {@link readChunks} took from `bytes`, as this
 * finds them by where their data lies. Nothing is decoded or sealed again, which
 * is what sets this apart from {@link writeChunks}: a chunk with a wrong CRC
 * keeps it, and is still seen as damaged, rather than passing for sound with
 * whatever the damage left in it. Throws `PngError` if `inserted` goes in front
 * of a chunk that is not among `chunks`, rather than leave it out.
 */
export function spliceChunks(
  bytes: Uint8Array,
  chunks: readonly Chunk[],
  removed: ReadonlySet<Chunk>,
  inserted?: InsertedChunk,
): Uint8Array<ArrayBuffer> {
  if (inserted !== undefined && !chunks.includes(inserted.before)) {
    throw new PngError("the chunk to insert before is not in the file");
  }
  const parts: Uint8Array[] = [];
  let copied = 0;
  for (const chunk of chunks) {
    const start = chunk.data.byteOffset - bytes.byteOffset - 8;
    if (chunk === inserted?.before) {
      const sealed = writeChunks([inserted.chunk]);
      parts.push(
        bytes.subarray(copied, start),
        sealed.subarray(pngSignature.length),
      );
      copied = start;
    }
    if (removed.has(chunk)) {
      parts.push(bytes.subarray(copied, start));
      copied = start + 12 + chunk.data.length;
    }
  }
  parts.push(bytes.subarray(copied));
  return joinBytes(parts);
}

/** The image's header fields, from chunks that {@link readChunks} checked. */
export function imageHeader(chunks: readonly Chunk[]): ImageHeader {
  const [header] = chunks;
  if (header?.type !== "IHDR") throw new PngError("first chunk is not IHDR");
  return parseHeader(header.data);
}

/** The most that {@link inflate} produces by default: 16 MiB. */
export const maxInflatedBytes = 16 * 1024 * 1024;

/**
 * How much input the streams get at a time. Chromium inflates each input
 * chunk whole before handing out its output, so a small slice bounds how far
 * one chunk can expand past the limit: zlib expands at most about 1,032 times.
 */
const sliceBytes = 1024;

export interface StreamOptions extends Pausing {
  /** The most output to accept, in bytes. */
  readonly limit?: number;
  /** Called with the input bytes consumed so far, after each slice. */
  readonly onInput?: (consumed: number) => void;
}

function slicedInput(
  bytes: Uint8Array,
  breather: () => Promise<void>,
  onInput: ((consumed: number) => void) | undefined,
): ReadableStream<BufferSource> {
  let consumed = 0;
  // The input is handed over a slice at a time, only as the stream asks for
  // more, which it does only once its output has been read: stopping reading
  // stops the work.
  return new ReadableStream<BufferSource>(
    {
      async pull(controller) {
        if (consumed >= bytes.length) {
          controller.close();
          return;
        }
        const end = Math.min(consumed + sliceBytes, bytes.length);
        // A copy, since the streams take only bytes backed by an ArrayBuffer.
        controller.enqueue(bytes.slice(consumed, end));
        consumed = end;
        onInput?.(consumed);
        // The stream asks for no more until this ends. Its work happens in
        // microtasks, whatever its reads wait for, so here is where it stops.
        await breather();
      },
    },
    { highWaterMark: 0 },
  );
}

async function transform(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
  { limit = Infinity, onInput, pause }: StreamOptions,
): Promise<Uint8Array> {
  const breather = slicer(pause);
  const input = slicedInput(bytes, breather, onInput);
  const reader = input.pipeThrough(stream).getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new PngError(`data expands beyond ${String(limit)} bytes`);
    }
    parts.push(value);
  }
  const output = new Uint8Array(total);
  let filled = 0;
  for (const part of parts) {
    output.set(part, filled);
    filled += part.length;
    await breather();
  }
  return output;
}

/** Compresses with zlib, the only compression method PNG defines. */
export function deflate(
  bytes: Uint8Array,
  options: Pausing = {},
): Promise<Uint8Array> {
  return transform(bytes, new CompressionStream("deflate"), options);
}

/**
 * Decompresses zlib data, failing on corrupt or truncated input and as soon
 * as the output passes `limit` bytes (16 MiB by default), so that a crafted
 * file cannot exhaust memory.
 */
export function inflate(
  bytes: Uint8Array,
  { limit = maxInflatedBytes, onInput, pause }: StreamOptions = {},
): Promise<Uint8Array> {
  return transform(bytes, new DecompressionStream("deflate"), {
    limit,
    pause,
    ...(onInput === undefined ? {} : { onInput }),
  });
}

/**
 * Decompresses zlib data as {@link inflate} does, passing each output chunk
 * and its stream offset to `onChunk` without buffering the whole stream, and
 * returns the total decompressed byte count. Avoids a ~128 MiB allocation
 * spike when checking a 4096×4096 base layer's filter bytes.
 */
export async function inflateEach(
  bytes: Uint8Array,
  onChunk: (chunk: Uint8Array, offset: number) => void,
  { limit = maxInflatedBytes, onInput, pause }: StreamOptions = {},
): Promise<number> {
  const breather = slicer(pause);
  const input = slicedInput(bytes, breather, onInput);
  const reader = input
    .pipeThrough(new DecompressionStream("deflate"))
    .getReader();
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return total;
    const offset = total;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new PngError(`data expands beyond ${String(limit)} bytes`);
    }
    onChunk(value, offset);
  }
}

/** The predictor of PNG's Paeth filter, from the bytes left, up, and up-left. */
function paeth(left: number, up: number, upLeft: number): number {
  const estimate = left + up - upLeft;
  const toLeft = Math.abs(estimate - left);
  const toUp = Math.abs(estimate - up);
  const toUpLeft = Math.abs(estimate - upLeft);
  if (toLeft <= toUp && toLeft <= toUpLeft) return left;
  return toUp <= toUpLeft ? up : upLeft;
}

/** How large a filtered byte is, read as signed: smaller compresses better. */
function size(byte: number): number {
  return byte < 128 ? byte : 256 - byte;
}

/**
 * The PNG filter that leaves a row's bytes smallest, the usual guess at what
 * compresses best, from all five scored in one pass. `row` and `above` are
 * the offsets of the row and the one before it, if any, in `pixels`.
 */
function bestFilter(
  pixels: Uint8Array,
  row: number,
  above: number | undefined,
  stride: number,
): number {
  let none = 0;
  let sub = 0;
  let upward = 0;
  let average = 0;
  let predicted = 0;
  for (let index = 0; index < stride; index++) {
    const value = pixels[row + index] ?? 0;
    const left = index >= 4 ? (pixels[row + index - 4] ?? 0) : 0;
    const up = above === undefined ? 0 : (pixels[above + index] ?? 0);
    const upLeft =
      above === undefined || index < 4 ? 0 : (pixels[above + index - 4] ?? 0);
    none += size(value);
    sub += size((value - left) & 0xff);
    upward += size((value - up) & 0xff);
    average += size((value - ((left + up) >> 1)) & 0xff);
    predicted += size((value - paeth(left, up, upLeft)) & 0xff);
  }
  const costs = [none, sub, upward, average, predicted];
  let best = 0;
  for (let type = 1; type < costs.length; type++) {
    if ((costs[type] ?? 0) < (costs[best] ?? 0)) best = type;
  }
  return best;
}

/** Writes a row filtered with PNG filter `type` into `output` at `at`. */
function filterRow(
  type: number,
  pixels: Uint8Array,
  row: number,
  above: number | undefined,
  stride: number,
  output: Uint8Array,
  at: number,
): void {
  for (let index = 0; index < stride; index++) {
    const value = pixels[row + index] ?? 0;
    const left = index >= 4 ? (pixels[row + index - 4] ?? 0) : 0;
    const up = above === undefined ? 0 : (pixels[above + index] ?? 0);
    const upLeft =
      above === undefined || index < 4 ? 0 : (pixels[above + index - 4] ?? 0);
    const predicted =
      type === 1
        ? left
        : type === 2
          ? up
          : type === 3
            ? (left + up) >> 1
            : type === 4
              ? paeth(left, up, upLeft)
              : 0;
    output[at + index] = (value - predicted) & 0xff;
  }
}
/** How many filtered bytes go to the compressor at a time, about. */
const batchBytes = 64 * 1024;

/**
 * The largest `IDAT` chunk the encoder writes. PNG lets the image data span
 * many, and a short chunk keeps each checksum short work.
 */
const imageChunkBytes = 64 * 1024;

/** A stream's bytes, read to the end, in the parts it gave them in. */
async function readParts(
  stream: ReadableStream<Uint8Array>,
): Promise<Uint8Array[]> {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return parts;
    parts.push(value);
  }
}

/**
 * Encodes 8-bit RGBA pixels, row by row, as a PNG: colour type 6, not
 * interlaced, with no colour chunks. Each row takes the filter that leaves
 * the smallest bytes, the usual guess at what compresses best, and the rows
 * are compressed with zlib. Unlike a canvas's own encoder, this waits for
 * nothing but the work itself. The rows go to the compressor a batch at a
 * time, so that only the compressed image is held whole, and it goes into
 * `IDAT` chunks of at most 64 KiB. Every few milliseconds of work, whether
 * filtering rows or checksumming chunks, the encoder awaits `pause`, which
 * can let the page run, so that a large image does not freeze it.
 */
export async function encodeRgba(
  width: number,
  height: number,
  data: Uint8Array | Uint8ClampedArray,
  { pause }: Pausing = {},
): Promise<Uint8Array> {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 0x7fffffff ||
    height > 0x7fffffff
  ) {
    throw new PngError("invalid image size");
  }
  const stride = width * 4;
  if (data.length !== stride * height) {
    throw new PngError("pixel data does not match the size");
  }
  const pixels = new Uint8Array(data.buffer, data.byteOffset, data.length);
  const rowBytes = stride + 1;
  const rowsPerBatch = Math.max(1, Math.floor(batchBytes / rowBytes));
  const compressor = new CompressionStream("deflate");
  const writer = compressor.writable.getWriter();
  // Read while writing, or the compressor would stop for want of a reader.
  const compressed = readParts(compressor.readable);
  const breather = slicer(pause);
  try {
    for (let first = 0; first < height; first += rowsPerBatch) {
      const rows = Math.min(rowsPerBatch, height - first);
      const batch = new Uint8Array(rows * rowBytes);
      for (let index = 0; index < rows; index++) {
        const row = (first + index) * stride;
        const above = first + index === 0 ? undefined : row - stride;
        const type = bestFilter(pixels, row, above, stride);
        batch[index * rowBytes] = type;
        filterRow(
          type,
          pixels,
          row,
          above,
          stride,
          batch,
          index * rowBytes + 1,
        );
      }
      await writer.write(batch);
      await breather();
    }
    await writer.close();
  } catch (error) {
    await writer.abort(error).catch(() => undefined);
    await compressed.catch(() => undefined);
    throw error;
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  // Bit depth 8, colour type 6 (RGBA), deflate, adaptive filtering, and no
  // interlacing.
  header.set([8, 6, 0, 0, 0], 8);
  const chunks = [seal({ type: "IHDR", data: header })];
  // The compressor's parts, repacked into full chunks.
  const parts = await compressed;
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  let piece = new Uint8Array(Math.min(imageChunkBytes, total));
  let filled = 0;
  let left = total;
  for (const part of parts) {
    for (let offset = 0; offset < part.length;) {
      const taken = Math.min(piece.length - filled, part.length - offset);
      piece.set(part.subarray(offset, offset + taken), filled);
      filled += taken;
      offset += taken;
      left -= taken;
      if (filled === piece.length) {
        chunks.push(seal({ type: "IDAT", data: piece }));
        await breather();
        piece = new Uint8Array(Math.min(imageChunkBytes, left));
        filled = 0;
      }
    }
  }
  chunks.push(seal({ type: "IEND", data: new Uint8Array(0) }));
  return joinChunks(chunks);
}
