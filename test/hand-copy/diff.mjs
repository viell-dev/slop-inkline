import { readFile } from "node:fs/promises";
import { Page } from "./cdp.mjs";

async function compare(images) {
  const pixels = await Promise.all(
    images.map(async (base64) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const bitmap = await createImageBitmap(
        new Blob([bytes], { type: "image/png" }),
      );
      const { width, height } = bitmap;
      const context = new OffscreenCanvas(width, height).getContext("2d");
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      return context.getImageData(0, 0, width, height);
    }),
  );
  const [a, b] = pixels;
  if (a.width !== b.width || a.height !== b.height)
    throw new Error(
      `PNG sizes differ: ${a.width}x${a.height} and ${b.width}x${b.height}`,
    );
  let differentPixels = 0;
  let maxChannelDifference = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    let difference = 0;
    for (let channel = 0; channel < 4; channel++)
      difference = Math.max(
        difference,
        Math.abs(a.data[i + channel] - b.data[i + channel]),
      );
    if (difference > 0) differentPixels++;
    maxChannelDifference = Math.max(maxChannelDifference, difference);
  }
  return {
    width: a.width,
    height: a.height,
    pixels: a.width * a.height,
    differentPixels,
    maxChannelDifference,
  };
}

const paths = process.argv.slice(2);
if (paths.length !== 2)
  throw new Error("Usage: node diff.mjs <first.png> <second.png>");
const images = await Promise.all(
  paths.map(async (file) => {
    const png = await readFile(file);
    if (
      !png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    )
      throw new Error(`Not a PNG: ${file}`);
    return png.toString("base64");
  }),
);
const page = await Page.open();
try {
  console.log(JSON.stringify(await page.evaluate(compare, images), null, 2));
} finally {
  page.close();
}
