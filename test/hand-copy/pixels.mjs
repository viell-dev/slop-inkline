export const pixelMethod = {
  bounds: "At least half ink. Right and bottom edges are exclusive.",
  stroke:
    "Diameter on local ridges of an 8-neighbour chamfer distance transform (2d - 1). Reports minimum, tenth percentile and median.",
  gap: "Shortest horizontal or vertical run of ground bounded by ink at both ends. Null if there is no such run. Corners and holes can set the minimum.",
};

function narrowestGap(mask, width, height) {
  let least = Infinity;
  for (const [lines, length, start, step] of [
    [height, width, width, 1],
    [width, height, 1, width],
  ]) {
    for (let line = 0; line < lines; line++) {
      let previous = -1;
      for (let at = 0; at < length; at++) {
        if (!mask[line * start + at * step]) continue;
        const gap = at - previous - 1;
        if (previous >= 0 && gap > 0) least = Math.min(least, gap);
        previous = at;
      }
    }
  }
  return Number.isFinite(least) ? least : null;
}

/** Shapes in a binary mask: the stroke widths and the holes. */
function shapes(mask, w, h) {
  const distance = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) distance[i] = mask[i] ? 1e9 : 0;
  const at = (x, y) =>
    x < 0 || y < 0 || x >= w || y >= h ? 0 : distance[y * w + x];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      distance[i] = Math.min(
        distance[i],
        at(x - 1, y) + 1,
        at(x, y - 1) + 1,
        at(x - 1, y - 1) + Math.SQRT2,
        at(x + 1, y - 1) + Math.SQRT2,
      );
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (!mask[i]) continue;
      distance[i] = Math.min(
        distance[i],
        at(x + 1, y) + 1,
        at(x, y + 1) + 1,
        at(x + 1, y + 1) + Math.SQRT2,
        at(x - 1, y + 1) + Math.SQRT2,
      );
    }
  }
  const widths = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = distance[y * w + x];
      if (d === 0) continue;
      let ridge = true;
      for (let dy = -1; dy <= 1 && ridge; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((dx !== 0 || dy !== 0) && at(x + dx, y + dy) > d) {
            ridge = false;
            break;
          }
        }
      }
      if (ridge) widths.push(2 * d - 1);
    }
  }
  widths.sort((a, b) => a - b);
  const quantile = (q) =>
    widths.length === 0
      ? 0
      : widths[Math.min(widths.length - 1, Math.floor(q * widths.length))];
  // Holes: ground not joined to the outside, 4-connected.
  const seen = new Uint8Array(w * h);
  const holes = [];
  for (let start = 0; start < w * h; start++) {
    if (mask[start] || seen[start]) continue;
    const stack = [start];
    seen[start] = 1;
    let area = 0;
    let outside = false;
    while (stack.length > 0) {
      const i = stack.pop();
      area++;
      const x = i % w;
      const y = Math.floor(i / w);
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) outside = true;
      for (const [nx, ny] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ]) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (mask[j] || seen[j]) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    if (!outside) holes.push(area);
  }
  holes.sort((a, b) => a - b);
  return {
    minimumStroke: quantile(0),
    thinnest: quantile(0.1),
    median: quantile(0.5),
    holes,
  };
}

function measureMask(share, w, h, x = 0, y = 0) {
  const mask = new Uint8Array(w * h);
  let [left, top, right, bottom] = [w, h, -1, -1];
  let inked = 0;
  let faint = 0;
  let some = 0;
  let mass = 0;
  for (let i = 0; i < w * h; i++) {
    mass += share[i];
    if (share[i] > 0.1) some++;
    if (share[i] > 0.1 && share[i] < 0.5) faint++;
    if (share[i] >= 0.5) {
      mask[i] = 1;
      inked++;
      const x = i % w;
      const y = Math.floor(i / w);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) {
    return {
      inkWidth: 0,
      inkHeight: 0,
      coverage: 0,
      faint: some === 0 ? 0 : 1,
      thinnest: 0,
      median: 0,
      holes: [],
      inkBox: null,
      narrowestGap: null,
      minimumStroke: 0,
    };
  }
  const bw = right - left + 1;
  const bh = bottom - top + 1;
  const shape = shapes(mask, w, h);
  return {
    inkWidth: bw,
    inkHeight: bh,
    inkTop: top + y,
    inkBox: {
      left: left + x,
      top: top + y,
      right: right + x + 1,
      bottom: bottom + y + 1,
    },
    coverage: inked / (bw * bh),
    mass: mass / (bw * bh),
    faint: some === 0 ? 0 : faint / some,
    ...shape,
    narrowestGap: narrowestGap(mask, w, h),
  };
}

export function position(box, lineHeight, guides) {
  return {
    lineHeight,
    lineShare: box ? (box.bottom - box.top) / lineHeight : 0,
    guides,
    inkAgainstGuides: box
      ? Object.fromEntries(
          Object.entries(guides).map(([name, y]) => [
            name,
            { top: box.top - y, bottom: box.bottom - y },
          ]),
        )
      : null,
  };
}

// Use the same functions on file and screenshot pixels in Obsidian.
export function withMeasurement(page, fn, argument) {
  const helpers = [narrowestGap, shapes, measureMask].join("\n");
  return page.evaluate(
    `(() => {${helpers}\nreturn (${fn})(${JSON.stringify(argument)});})()`,
  );
}

async function source({ names }) {
  await document.fonts.ready;
  const context = new OffscreenCanvas(1, 1).getContext("2d");
  const text = document.querySelector(
    ".workspace-leaf.mod-active .markdown-reading-view p, " +
      ".workspace-leaf.mod-active .cm-line",
  );
  const style = getComputedStyle(text ?? document.body);
  const family = text
    ? style.fontFamily
    : style.getPropertyValue("--font-text").trim();
  const out = Object.create(null);
  const files = app.vault.getFiles();
  for (const name of names) {
    const matches = files.filter(
      (f) => f.name.toLowerCase() === `${name.toLowerCase()}.ink.png`,
    );
    if (matches.length !== 1)
      throw new Error(
        `Expected one vault symbol named ${name}.ink.png, found ${matches.length}`,
      );
    const file = matches[0];
    const bytes = await app.vault.adapter.readBinary(file.path);
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const { width, height } = bitmap;
    const canvas = new OffscreenCanvas(width, height);
    const pixels = canvas.getContext("2d", { willReadFrequently: true });
    pixels.drawImage(bitmap, 0, 0);
    bitmap.close();
    const { data } = pixels.getImageData(0, 0, width, height);
    const share = new Float32Array(width * height);
    let color;
    let peak = 0;
    for (let i = 0; i < share.length; i++) {
      const offset = i * 4;
      share[i] = data[offset + 3] / 255;
      if (share[i] > peak) {
        color = Array.from(data.subarray(offset, offset + 3));
        peak = share[i];
      }
    }
    const baseline = 0.75 * height;
    context.font = `${style.fontStyle} ${style.fontWeight} ${height / 1.5}px ${family}`;
    const cap = context.measureText("H");
    const guides = {
      ascender: baseline - cap.fontBoundingBoxAscent,
      cap: baseline - cap.actualBoundingBoxAscent,
      xheight: baseline - context.measureText("x").actualBoundingBoxAscent,
      baseline,
      descender: baseline + cap.fontBoundingBoxDescent,
    };
    out[name] = {
      path: file.path,
      width,
      height,
      color: color ?? [0, 0, 0],
      guides,
      font: context.font,
      ...measureMask(share, width, height),
    };
  }
  return out;
}

export async function savedSymbols(page, names) {
  const symbols = await withMeasurement(page, source, { names });
  return Object.fromEntries(
    Object.entries(symbols).map(([name, file]) => [
      name,
      { ...file, ...position(file.inkBox, file.height, file.guides) },
    ]),
  );
}
