import { browser } from "@wdio/globals";
import { framesDrawn } from "./waits.ts";

/**
 * Read the cursor's actual bitmap through the host canvas, not a screenshot,
 * and the diameter its ring reads at across its middle row. With a
 * `reference` diameter in CSS pixels, `reference` is what the same reading
 * gives for a ring the editor's own painter draws at that diameter, from
 * `loadModules()`: below a page zoom of 1 the ring is thinner than a device
 * pixel, and the reading puts it up to a third of a CSS pixel from where it
 * is, by where it falls between pixel centres.
 */
export async function cursorImage(reference?: number) {
  return browser.execute((referenceDiameter) => {
    const surface = document.querySelector(".inkline-surface");
    const canvas = document.querySelector(".inkline-brush-cursor");
    if (surface === null || !(canvas instanceof HTMLCanvasElement))
      throw new Error("no brush bitmap");
    const ratio = devicePixelRatio;
    const read = (bitmap: HTMLCanvasElement) => {
      const ctx = bitmap.getContext("2d");
      if (ctx === null) throw new Error("no context");
      const pixels = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
      const cx = bitmap.width / 2;
      const cy = bitmap.height / 2;
      const centre = (start: number, end: number): number => {
        let sum = 0;
        let weight = 0;
        for (let x = start; x < end; x++) {
          const at = (cy * bitmap.width + x) * 4;
          // The ring's coverage is independent of its adaptive black/white RGB.
          const amount = (pixels[at + 3] ?? 0) / 255;
          sum += (x + 0.5) * amount;
          weight += amount;
        }
        return sum / weight;
      };
      const gap = Math.ceil(3 * ratio);
      return {
        pixels,
        hotspot: [cx, cy],
        diameter:
          (centre(cx + gap, bitmap.width) - centre(0, cx - gap)) / ratio,
      };
    };
    const shown = read(canvas);
    let expected = Number.NaN;
    // WebDriver passes a missing argument as null.
    if (typeof referenceDiameter === "number") {
      const painted = document.createElement("canvas");
      window.inklineTest.cursor.paintBrushCursor(
        painted,
        referenceDiameter,
        ratio,
      );
      expected = read(painted).diameter;
    }
    return {
      css: getComputedStyle(surface).cursor,
      bitmap: canvas.toDataURL(),
      width: canvas.width,
      height: canvas.height,
      hotspot: shown.hotspot,
      diameter: shown.diameter,
      reference: expected,
      pixels: [...shown.pixels],
    };
  }, reference);
}

export async function hasBrushCursor(): Promise<boolean> {
  return browser.execute(() => {
    const cursor = document.querySelector(".inkline-brush-cursor");
    const surface = document.querySelector(".inkline-surface");
    return (
      cursor !== null &&
      surface !== null &&
      getComputedStyle(cursor).display !== "none" &&
      getComputedStyle(surface).cursor === "none"
    );
  });
}

/** Exercise actual host zoom. Electron is used only by this host test. */
export async function setPageZoom(factor: number): Promise<void> {
  await browser.execute((zoom) => {
    const load: unknown = Reflect.get(window, "require");
    if (typeof load !== "function") throw new Error("no host require");
    const electron: unknown = Reflect.apply(load, window, ["electron"]);
    const frame: unknown = Reflect.get(Object(electron), "webFrame");
    const set: unknown = Reflect.get(Object(frame), "setZoomFactor");
    if (typeof set !== "function") throw new Error("no host zoom");
    Reflect.apply(set, frame, [zoom]);
  }, factor);
  await framesDrawn();
}
