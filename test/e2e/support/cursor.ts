import { browser } from "@wdio/globals";
import { ringDiameter } from "./ring.ts";
import { framesDrawn } from "./waits.ts";

/**
 * Read the cursor's actual bitmap through the host canvas, not a screenshot,
 * and its ring's diameter in CSS pixels, from the bitmap alone
 * ({@link ringDiameter}).
 */
export async function cursorImage() {
  const image = await browser.execute(() => {
    const surface = document.querySelector(".inkline-surface");
    const canvas = document.querySelector(".inkline-brush-cursor");
    if (surface === null || !(canvas instanceof HTMLCanvasElement))
      throw new Error("no brush bitmap");
    const ctx = canvas.getContext("2d");
    if (ctx === null) throw new Error("no context");
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    return {
      css: getComputedStyle(surface).cursor,
      bitmap: canvas.toDataURL(),
      width: canvas.width,
      height: canvas.height,
      hotspot: [canvas.width / 2, canvas.height / 2],
      ratio: devicePixelRatio,
      pixels: [...pixels],
    };
  });
  return {
    ...image,
    diameter: ringDiameter(image.pixels, image.width, image.ratio),
  };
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
