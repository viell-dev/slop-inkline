import { browser, expect } from "@wdio/globals";
import type { Stroke } from "../../../src/format/record.ts";
import { loadModules } from "../support/browser.ts";

describe("Saving a base layer on a fractional grid", function () {
  before(async function () {
    await loadModules();
  });

  it("keeps the original base pixels through repeated Move saves", async function () {
    const result = await browser.execute(async () => {
      const { canvas, document } = window.inklineTest;
      const width = 64;
      const height = 50;
      const alpha = new Uint8ClampedArray(width * height);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (x < 11 || (x >= 25 && x < 36) || x >= 53) {
            alpha[y * width + x] = y === 1 ? 103 : 255;
          }
        }
      }
      const picture = await canvas.baseFromInk(
        { x: 10, y: 58, width, height, alpha },
        1,
      );
      const points = [16, 54, 17, 61, 25, 68].map((p) => p * 16);
      const joined = await canvas.inkOverStrokes(picture, [
        { tool: "pen", size: 128, points },
        { tool: "eraser", size: 80, points },
      ]);
      const same = (left: Uint8Array, right: Uint8Array) =>
        left.length === right.length &&
        left.every((value, i) => value === right[i]);
      const rows = [];
      for (const [layer, drawable] of [
        [picture.layer, picture.drawable],
        [joined.layer, joined.drawable],
      ] as const) {
        const first = await canvas.saveInk(
          { strokes: [], base: layer },
          drawable,
        );
        if (first.record.base === undefined)
          throw Error("missing original base");
        let saved = first;
        let left = first.left;
        let exact = true;
        let identical = true;
        for (let step = 0; step < 20; step++) {
          const direction = step % 2 === 0 ? 1 : -1;
          const moved = document.moveDocumentInUnits(
            saved.record,
            direction * 216,
            direction * 200,
          );
          if (moved.base === undefined) throw Error("missing moved base");
          saved = await canvas.saveInk(
            moved,
            await canvas.drawableBase(moved.base),
          );
          if (saved.record.base === undefined)
            throw Error("missing saved base");
          left += saved.left - (direction * 216) / 16;
          exact &&=
            same(saved.record.base.png, first.record.base.png) &&
            saved.record.base.x === moved.base.x - saved.left * 16 &&
            saved.record.base.y === moved.base.y;
          const opened = await canvas.openInk(saved.bytes);
          if (opened.kind !== "editable")
            throw Error("cannot reopen saved ink");
          const again = await canvas.saveInk(opened.document, opened.base);
          identical &&= same(again.bytes, saved.bytes);
        }
        rows.push({
          exact,
          identical,
          restored: same(first.bytes, saved.bytes),
          shift: left - first.left,
        });
      }
      return {
        rows,
        joined: joined.layer !== picture.layer && joined.strokes.length === 0,
      };
    });
    expect(result).toEqual({
      joined: true,
      rows: [
        { exact: true, identical: true, restored: true, shift: 0 },
        { exact: true, identical: true, restored: true, shift: 0 },
      ],
    });
  });

  it("removes image pixels hidden by strokes or past the line while keeping their grid", async function () {
    const result = await browser.execute(async () => {
      const { canvas, document, pixels, png, render } = window.inklineTest;
      const w = 48;
      const h = 38;
      const alpha = new Uint8ClampedArray(w * h);
      for (const [left, top, value] of [
        [2, 1, 200], // Outside the line.
        [4, 17, 120], // Covered.
        [20, 17, 160], // Erased.
        [35, 17, 240], // Visible.
      ] as const) {
        for (let y = top; y < top + 5; y++) {
          for (let x = left; x < left + 6; x++) alpha[y * w + x] = value;
        }
      }
      const { layer, drawable } = await canvas.baseFromInk(
        {
          width: w,
          height: h,
          x: 12.5,
          y: -8.5,
          alpha,
        },
        1,
      );
      const cover = (tool: Stroke["tool"], x: number): Stroke => ({
        tool,
        kind: "fill",
        points: [x, 5, x + 12, 5, x + 12, 18, x, 18].map((p) => p * 16),
      });
      const strokes = [cover("pen", 14), cover("eraser", 30)];
      const saved = await canvas.saveInk({ strokes, base: layer }, drawable);
      const opened = await canvas.openInk(saved.bytes);
      if (
        opened.kind !== "editable" ||
        opened.document.base === undefined ||
        opened.base === undefined
      )
        throw Error("missing base layer");
      const original = document.recordFromDocument(
        { strokes, base: layer },
        saved.left,
      );
      const expected = new OffscreenCanvas(saved.width, 192);
      const expectedContext = expected.getContext("2d", {
        willReadFrequently: true,
      });
      if (expectedContext === null) throw new Error("no context");
      render.drawInk(expectedContext, original.strokes, {
        ...drawable,
        x: layer.x - saved.left * 16,
      });
      const after = new OffscreenCanvas(saved.width, 192);
      const afterContext = after.getContext("2d", {
        willReadFrequently: true,
      });
      if (afterContext === null) throw new Error("no context");
      render.drawInk(afterContext, opened.document.strokes, opened.base);
      const beforePixels = expectedContext.getImageData(0, 0, saved.width, 192);
      const before = beforePixels.data;
      pixels.greyInk(before);
      const beforePng = await canvas.encodePixels(beforePixels);
      const savedPng = png.writeChunks(
        png.readChunks(saved.bytes).filter((chunk) => chunk.type !== "inKL"),
      );
      const redrawn = afterContext.getImageData(0, 0, saved.width, 192).data;
      const encoded = await canvas.decodePng(saved.bytes);
      const image = canvas.readPixels(encoded).data;
      encoded.close();
      const samples = canvas.readPixels(opened.base.image);
      const colors = new Set<number>();
      for (let at = 3; at < samples.data.length; at += 4) {
        const value = samples.data[at] ?? 0;
        if (value !== 0) colors.add(value);
      }
      const again = await canvas.saveInk(opened.document, opened.base);
      return {
        fractional:
          opened.document.base.x % 16 !== 0 &&
          opened.document.base.y % 16 !== 0,
        alpha: Array.from(colors),
        samePng:
          beforePng.length === savedPng.length &&
          beforePng.every((value, i) => value === savedPng[i]),
        same: before.every(
          (value, i) =>
            i % 4 !== 3 || (redrawn[i] === value && image[i] === value),
        ),
        bytes:
          again.bytes.length === saved.bytes.length &&
          again.bytes.every((v, i) => v === saved.bytes[i]),
      };
    });
    expect(result).toEqual({
      fractional: true,
      alpha: [240],
      same: true,
      samePng: true,
      bytes: true,
    });
  });
  it("keeps exactly the source pixels that reach ink at three fractional seams", async function () {
    const { chromium, rows, repeats } = await browser.execute(async () => {
      const { canvas } = window.inklineTest;
      const width = 12;
      const height = 10;
      const { layer, drawable } = await canvas.baseFromInk(
        {
          x: 30.5,
          y: 184.5,
          width,
          height,
          alpha: new Uint8ClampedArray(width * height).fill(255),
        },
        1,
      );
      // Both strokes cut straight through the solid picture. The bottom
      // image edge also crosses it, with source rows on both sides.
      const strokes: Stroke[] = [
        {
          tool: "eraser",
          kind: "fill",
          points: [36, 180, 60, 180, 60, 200, 36, 200].map((p) => p * 16),
        },
        {
          tool: "pen",
          kind: "fill",
          points: [20, 190, 33, 190, 33, 200, 20, 200].map((p) => p * 16),
        },
      ];
      const first = await canvas.saveInk({ strokes, base: layer }, drawable);
      const opened = await canvas.openInk(first.bytes);
      if (opened.kind !== "editable" || opened.base === undefined)
        throw new Error("no saved layer");
      const {
        data,
        width: storedWidth,
        height: storedHeight,
      } = canvas.readPixels(opened.base.image);
      const rows = Array.from({ length: storedHeight }, (_, y) =>
        Array.from({ length: storedWidth }, (_, x) => {
          const alpha = data[(y * storedWidth + x) * 4 + 3];
          return alpha === 255 ? "#" : alpha === 0 ? "." : "?";
        }).join(""),
      );
      const again = await canvas.saveInk(opened.document, opened.base);
      return {
        chromium: Number(/Chrome\/(\d+)/u.exec(navigator.userAgent)?.[1]),
        rows,
        repeats:
          first.bytes.length === again.bytes.length &&
          first.bytes.every((byte, i) => byte === again.bytes[i]),
      };
    });
    // 120 rounds the placement. In 156 the next column or row of source
    // pixels still contributes at the eraser, pen, and image seams.
    const expected =
      chromium === 120
        ? [
            ...Array.from({ length: 5 }, () => "#####......."),
            "..###.......",
            "..###.......",
            "............",
            "............",
            "............",
          ]
        : [
            ...Array.from({ length: 6 }, () => "######......"),
            "..####......",
            "..####......",
            "............",
            "............",
          ];
    expect(rows).toEqual(expected);
    expect(repeats).toBe(true);
  });

  it("clears a faint pixel only when its translated footprint shows nothing", async function () {
    const result = await browser.execute(async () => {
      const { canvas, pixels, png, render } = window.inklineTest;
      const width = 32;
      const alpha = new Uint8ClampedArray(width * 5);
      const mark = 3;
      alpha[mark] = 1;
      alpha[0] = 255;
      alpha[1] = 1;
      alpha[width - 1] = 127;
      const { layer, drawable } = await canvas.baseFromInk(
        { x: 8.5, y: 64, width, height: 5, alpha },
        1,
      );
      const saved = await canvas.saveInk(
        { strokes: [], base: layer },
        drawable,
      );
      const reopened = await canvas.openInk(saved.bytes);
      if (reopened.kind !== "editable" || reopened.base === undefined)
        throw new Error("no saved layer");
      const plain = new OffscreenCanvas(saved.width, 192);
      const context = plain.getContext("2d", { willReadFrequently: true });
      if (context === null) throw new Error("no context");
      render.drawInk(context, [], {
        ...drawable,
        x: layer.x - saved.left * 16,
      });
      const before = context.getImageData(0, 0, plain.width, plain.height);
      const left = Math.floor(layer.x / 16) - saved.left + mark;
      const visible = [left, left + 1].some(
        (x) => before.data[(64 * before.width + x) * 4 + 3] === 1,
      );
      pixels.greyInk(before.data);
      const beforePng = await canvas.encodePixels(before);
      const afterPng = png.writeChunks(
        png.readChunks(saved.bytes).filter((chunk) => chunk.type !== "inKL"),
      );
      const native = canvas.readPixels(reopened.base.image);
      const expected = alpha.slice();
      if (!visible) expected[mark] = 0;
      const again = await canvas.saveInk(reopened.document, reopened.base);
      return {
        matchesHost: native.data.every(
          (value, i) => i % 4 !== 3 || value === expected[Math.floor(i / 4)],
        ),
        sourcePixel: native.data[mark * 4 + 3],
        visible,
        same:
          beforePng.length === afterPng.length &&
          beforePng.every((v, i) => v === afterPng[i]),
        repeats:
          saved.bytes.length === again.bytes.length &&
          saved.bytes.every((value, i) => value === again.bytes[i]),
      };
    });
    expect(result).toMatchObject({
      matchesHost: true,
      same: true,
      repeats: true,
    });
    const major = Number(
      /Chrome\/(\d+)/u.exec(
        await browser.execute(() => navigator.userAgent),
      )?.[1],
    );
    if (major === 120 || major === 156) {
      expect(result.visible).toBe(major === 120);
      expect(result.sourcePixel).toBe(major === 120 ? 1 : 0);
    }
  });

  it("keeps the existing image-grid reduction for a layer scaled along one axis", async function () {
    const result = await browser.execute(async () => {
      const { canvas, render } = window.inklineTest;
      const made = await canvas.baseFromInk(
        {
          x: 18,
          y: 64.5,
          width: 20,
          height: 12,
          alpha: new Uint8ClampedArray(20 * 12).fill(255),
        },
        1,
      );
      const layer = { ...made.layer, width: 10 * 16 };
      const drawable = { ...made.drawable, width: layer.width };
      const saved = await canvas.saveInk(
        { strokes: [], base: layer },
        drawable,
      );
      const old = await canvas.reducedBase(drawable);
      const surface = new OffscreenCanvas(saved.width, 192);
      const context = surface.getContext("2d", { willReadFrequently: true });
      if (context === null) throw new Error("no context");
      render.drawInk(context, [], { ...old, x: old.x - saved.left * 16 });
      const before = context.getImageData(0, 0, saved.width, 192).data;
      const bitmap = await canvas.decodePng(saved.bytes);
      const after = canvas.readPixels(bitmap).data;
      bitmap.close();
      const base = saved.record.base;
      return {
        aligned: base !== undefined && base.x % 16 === 0 && base.y % 16 === 0,
        same: before.every((value, i) => i % 4 !== 3 || value === after[i]),
      };
    });
    expect(result).toEqual({ aligned: true, same: true });
  });

  it("keeps erasers within three image pixels of a fractional layer", async function () {
    const result = await browser.execute(async () => {
      const { canvas, document, render } = window.inklineTest;
      const alpha = new Uint8ClampedArray(20 * 9);
      for (let y = 0; y < 9; y++) {
        alpha[y * 20] = alpha[y * 20 + 19] = 255;
      }
      const { layer, drawable } = await canvas.baseFromInk(
        { x: 40.5, y: 80.5, width: 20, height: 9, alpha },
        1,
      );
      const eraser = (left: number): Stroke => ({
        tool: "eraser",
        kind: "fill",
        points: [left, 78, left + 1, 78, left + 1, 92, left, 92].map(
          (p) => p * 16,
        ),
      });
      const strokes = [eraser(44.9375), eraser(47)];
      const { record, left, keptStrokes } = await canvas.saveInk(
        { strokes, base: layer },
        drawable,
      );
      if (record.base === undefined) throw new Error("no saved base");
      const base = await canvas.drawableBase(record.base);
      const same = [];
      for (const scale of [1, 2]) {
        const draw = (some: readonly Stroke[]) => {
          const surface = new OffscreenCanvas(160 * scale, 240 * scale);
          const context = surface.getContext("2d", {
            willReadFrequently: true,
          });
          if (context === null) throw new Error("no context");
          context.scale(scale, scale);
          context.translate(48, 24);
          render.drawInk(context, some, base);
          return context.getImageData(0, 0, surface.width, surface.height).data;
        };
        const before = draw(
          document.recordFromDocument({ strokes }, left).strokes,
        );
        const after = draw(record.strokes);
        same.push(
          before.every((value, i) => i % 4 !== 3 || value === after[i]),
        );
      }
      return {
        kept: keptStrokes.map((stroke) => strokes.indexOf(stroke)),
        same,
      };
    });
    expect(result).toEqual({ kept: [0], same: [true, true] });
  });
});
