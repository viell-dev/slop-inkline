// The test vault's notes and symbol files, made for a test, read back, or
// written as another app or a sync tool would write them, in end-to-end tests.

import { browser } from "@wdio/globals";

/**
 * Saves the note at `note`, if open, and waits for Obsidian's metadata cache
 * to know that it links to `file`, as it does some time after an edit.
 */
export async function waitForLink(note: string, file: string): Promise<void> {
  await browser.executeObsidian(async ({ app, obsidian }, path) => {
    for (const leaf of app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view;
      if (view instanceof obsidian.MarkdownView && view.file?.path === path) {
        await view.save();
      }
    }
  }, note);
  await waitForLinkWithoutSaving(note, file);
}

/** Waits for Obsidian to index the link from the note without flushing it. */
export async function waitForLinkWithoutSaving(
  note: string,
  file: string,
): Promise<void> {
  await browser.waitUntil(async () =>
    browser.executeObsidian(
      ({ app }, from, to) =>
        (app.metadataCache.resolvedLinks[from]?.[to] ?? 0) > 0,
      note,
      file,
    ),
  );
}

/** The text of the note at `path`, as it is on disk. */
export async function noteOnDisk(path: string): Promise<string> {
  return browser.executeObsidian(async ({ app }, file) => {
    const note = app.vault.getFileByPath(file);
    if (note === null) throw new Error(`no ${file}`);
    return app.vault.read(note);
  }, path);
}

/** A picture, `square.ink.png`: a black square, which opens as a base layer. */
export async function createSquare(): Promise<void> {
  await browser.executeObsidian(async ({ app }) => {
    const { canvas } = window.inklineTest;
    const data = new Uint8ClampedArray(24 * 24 * 4);
    for (let index = 0; index < 24 * 24; index++) data[index * 4 + 3] = 255;
    const bytes = await canvas.encodePixels({ width: 24, height: 24, data });
    await app.vault.createBinary("square.ink.png", bytes.slice().buffer);
  });
}

/**
 * Writes a symbol of three dots into `path`, as sync or another app would:
 * through the vault, which reports it, or straight to the disk.
 */
export async function changeElsewhere(
  path: string,
  how: "vault" | "disk" = "vault",
  text?: string,
): Promise<void> {
  await browser.executeObsidian(
    async ({ app }, filePath, way, added) => {
      const { canvas } = window.inklineTest;
      const dot = (x: number) => ({
        tool: "pen" as const,
        size: 256,
        points: [x, 1600],
      });
      const { bytes } = await canvas.saveInk(
        { strokes: [dot(800), dot(1600), dot(2400)] },
        undefined,
        added === null
          ? []
          : [
              {
                chunk: {
                  type: "iTXt",
                  data: new TextEncoder().encode(added),
                },
                afterData: false,
              },
            ],
      );
      if (way === "disk") {
        await app.vault.adapter.writeBinary(filePath, bytes.slice().buffer);
        return;
      }
      const file = app.vault.getFileByPath(filePath);
      if (file === null) throw new Error(`no ${filePath}`);
      await app.vault.modifyBinary(file, bytes.slice().buffer);
    },
    path,
    how,
    text ?? null,
  );
}

/**
 * Writes a symbol file of one stroke per x, in units, as another editor
 * would, with a text chunk that Inkline carries through its saves.
 */
export async function writeSymbol(
  path: string,
  xs: readonly number[],
): Promise<void> {
  await browser.executeObsidian(
    async ({ app }, filePath, starts) => {
      const { canvas } = window.inklineTest;
      const { bytes } = await canvas.saveInk(
        {
          strokes: starts.map((x) => ({
            tool: "pen" as const,
            size: 256,
            points: [x, 800, x + 400, 2000],
          })),
        },
        undefined,
        [
          {
            chunk: {
              type: "tEXt",
              data: new TextEncoder().encode("Comment\0from the tower"),
            },
            afterData: false,
          },
        ],
      );
      const folder = filePath.slice(0, Math.max(0, filePath.lastIndexOf("/")));
      if (folder !== "" && app.vault.getFolderByPath(folder) === null) {
        await app.vault.createFolder(folder);
      }
      await app.vault.createBinary(filePath, bytes.slice().buffer);
    },
    path,
    xs,
  );
}

/** The bytes of a file, as text to compare. */
export async function bytesOf(file: string): Promise<string> {
  return browser.executeObsidian(async ({ app }, wanted) => {
    const found = app.vault.getFileByPath(wanted);
    if (found === null) throw new Error(`no ${wanted}`);
    return Array.from(new Uint8Array(await app.vault.readBinary(found))).join(
      ",",
    );
  }, file);
}

/** A file's bytes, as numbers, to compare from outside the renderer. */
export async function bytesOfFile(path: string): Promise<number[]> {
  return browser.executeObsidian(async ({ app }, filePath) => {
    const file = app.vault.getFileByPath(filePath);
    if (file === null) throw new Error(`no ${filePath}`);
    return [...new Uint8Array(await app.vault.readBinary(file))];
  }, path);
}

/** The symbol files in the vault, by path. */
export async function symbolFiles(): Promise<string[]> {
  return browser.executeObsidian(({ app }) =>
    app.vault
      .getFiles()
      .map((file) => file.path)
      .filter((path) => path.endsWith(".ink.png"))
      .sort(),
  );
}

/**
 * Writes a symbol file at `path`, with its folders, holding one stroke 16
 * pixels wide for each of `xs`, in the format the editor saves. Needs
 * `loadModules`, from browser.ts.
 */
export async function createSymbol(
  path: string,
  xs: readonly number[] = [400],
): Promise<void> {
  await browser.executeObsidian(
    async ({ app }, filePath, starts) => {
      const { bytes } = await window.inklineTest.canvas.saveInk(
        {
          strokes: starts.map((x) => ({
            tool: "pen" as const,
            size: 256,
            points: [x, 800, x + 400, 2000],
          })),
        },
        undefined,
        [],
      );
      const folder = filePath.slice(0, Math.max(0, filePath.lastIndexOf("/")));
      if (folder !== "" && app.vault.getFolderByPath(folder) === null) {
        await app.vault.createFolder(folder);
      }
      await app.vault.createBinary(filePath, bytes.slice().buffer);
    },
    path,
    xs,
  );
}

/** The record a symbol file holds, as JSON, or why it has none. */
export async function recordOf(path: string): Promise<string> {
  return browser.executeObsidian(async ({ app }, filePath) => {
    const file = app.vault.getFileByPath(filePath);
    if (file === null) throw new Error(`no ${filePath}`);
    const { inkFile, record } = window.inklineTest;
    const source = await inkFile.readInkFile(
      new Uint8Array(await app.vault.readBinary(file)),
    );
    return source.kind === "record"
      ? record.serializeRecord(source.record)
      : JSON.stringify(source);
  }, path);
}

/** A width and a height, in pixels. */
export interface PixelSize {
  readonly width: number;
  readonly height: number;
}

/**
 * The symbol saved at `path`: the size of its base layer's image, if it has
 * one, of the rectangle that layer is drawn on, in the image's pixels, and of
 * the ink its image shows, if any. Needs `loadModules`, from browser.ts.
 */
export async function savedBase(path: string): Promise<{
  base: PixelSize | undefined;
  drawn: PixelSize | undefined;
  ink: PixelSize | undefined;
  strokes: number;
}> {
  return browser.executeObsidian(async ({ app }, filePath) => {
    const file = app.vault.getFileByPath(filePath);
    if (file === null) throw new Error(`no ${filePath}`);
    const { canvas, inkFile, pixels, png } = window.inklineTest;
    const bytes = new Uint8Array(await app.vault.readBinary(file));
    const source = await inkFile.readInkFile(bytes);
    if (source.kind !== "record") throw new Error(source.kind);
    const { base } = source.record;
    const header =
      base === undefined
        ? undefined
        : png.imageHeader(png.readChunks(base.png));
    const image = canvas.readPixels(await canvas.decodePng(bytes));
    const bounds = pixels.inkBounds(image);
    return {
      base:
        header === undefined
          ? undefined
          : { width: header.width, height: header.height },
      drawn:
        base === undefined
          ? undefined
          : { width: base.width / 16, height: base.height / 16 },
      ink:
        bounds === undefined
          ? undefined
          : {
              width: bounds.right - bounds.left,
              height: bounds.bottom - bounds.top,
            },
      strokes: source.record.strokes.length,
    };
  }, path);
}

/**
 * The alpha of the symbol saved at `path` at each point, in its pixels, and
 * how many of its pixels differ by more than one level from a redraw of its
 * record. Needs `loadModules`, from browser.ts.
 */
export async function savedAlpha(
  points: readonly { x: number; y: number }[],
  path = "001.ink.png",
): Promise<{ alpha: number[]; redrawn: number }> {
  return browser.executeObsidian(
    async ({ app }, points, filePath) => {
      const file = app.vault.getFileByPath(filePath);
      if (file === null) throw new Error(`no ${filePath}`);
      const bytes = new Uint8Array(await app.vault.readBinary(file));
      const { canvas, render } = window.inklineTest;
      const opened = await canvas.openInk(bytes);
      if (opened.kind !== "editable") throw new Error("not editable");
      const bitmap = await canvas.decodePng(bytes);
      const saved = canvas.readPixels(bitmap);
      bitmap.close();
      const { width, height } = saved;
      const surface = new OffscreenCanvas(width, height);
      const context = surface.getContext("2d");
      if (context === null) throw new Error("no context");
      render.drawInk(context, opened.document.strokes, undefined);
      const again = context.getImageData(0, 0, width, height).data;
      let redrawn = 0;
      for (let at = 3; at < again.length; at += 4) {
        if (Math.abs((again[at] ?? 0) - (saved.data[at] ?? 0)) > 1) redrawn++;
      }
      return {
        alpha: points.map(
          ({ x, y }) =>
            saved.data[(Math.floor(y) * width + Math.floor(x)) * 4 + 3] ?? 0,
        ),
        redrawn,
      };
    },
    points,
    path,
  );
}

/**
 * Writes a picture as a symbol: a `side` square of noise, which PNG cannot
 * compress, in every `spacing`th pixel.
 */
export async function writeNoise(
  file: string,
  side: number,
  spacing = 1,
): Promise<void> {
  await browser.executeObsidian(
    async ({ app }, filePath, size, every) => {
      const { canvas } = window.inklineTest;
      const data = new Uint8ClampedArray(size * size * 4);
      let seed = 7;
      for (let index = 0; index < size * size; index++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        if (index % every === 0) data[index * 4 + 3] = seed >>> 24;
      }
      const bytes = await canvas.encodePixels({
        width: size,
        height: size,
        data,
      });
      await app.vault.createBinary(filePath, bytes.slice().buffer);
    },
    file,
    side,
    spacing,
  );
}
