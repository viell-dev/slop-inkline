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
  let massX = 0;
  let massY = 0;
  for (let i = 0; i < w * h; i++) {
    mass += share[i];
    massX += ((i % w) + 0.5) * share[i];
    massY += (Math.floor(i / w) + 0.5) * share[i];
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
      weight: 0,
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
    centre: [(massX / mass - left) / bw, (massY / mass - top) / bh],
    mass: mass / (bw * bh),
    faint: some === 0 ? 0 : faint / some,
    ...shape,
    weight: shape.median / bh,
    narrowestGap: narrowestGap(mask, w, h),
  };
}

function localMeasurements(share, width, height, { row, column, box, brief }) {
  const scan = (length, inkAt, offset = 0) => {
    const ink = [];
    const ground = [];
    let start = 0;
    for (let i = 1; i <= length; i++) {
      if (i < length && inkAt(i) === inkAt(start)) continue;
      (inkAt(start) ? ink : ground).push({
        start: start + offset,
        end: i + offset,
        width: i - start,
      });
      start = i;
    }
    return { ink, ground };
  };
  if (
    (row !== undefined && (row < 0 || row >= height)) ||
    (column !== undefined && (column < 0 || column >= width))
  )
    throw new Error(`Row or column is outside the ${width} × ${height} image`);
  const result = {};
  const inkAt = (x, y) => share[y * width + x] >= 0.5;
  if (row !== undefined)
    result.row = { y: row, ...scan(width, (x) => inkAt(x, row)) };
  if (column !== undefined)
    result.column = { x: column, ...scan(height, (y) => inkAt(column, y)) };
  if (box) {
    const [x0, y0, x1, y1] = box;
    if (x0 < 0 || y0 < 0 || x1 > width || y1 > height || x0 >= x1 || y0 >= y1)
      throw new Error(
        `Expected a nonempty box inside the ${width} × ${height} image`,
      );
    let narrowestGap = null;
    const search = (direction, begin, end, start, length, point) => {
      for (let at = begin; at < end; at++) {
        const { ground } = scan(length, (i) => point(at, i + start), start);
        for (const gap of ground) {
          if (gap.start === start || gap.end === start + length) continue;
          if (!narrowestGap || gap.width < narrowestGap.width)
            narrowestGap = { direction, at, ...gap };
        }
      }
    };
    search("horizontal", y0, y1, x0, x1 - x0, (y, x) => inkAt(x, y));
    search("vertical", x0, x1, y0, y1 - y0, inkAt);
    result.box = { bounds: box, narrowestGap };
    if (brief && narrowestGap) {
      const { at, direction } = narrowestGap;
      result.box.runs =
        direction === "horizontal"
          ? scan(x1 - x0, (i) => inkAt(x0 + i, at), x0)
          : scan(y1 - y0, (i) => inkAt(at, y0 + i), y0);
    }
  }
  return result;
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
  const helpers = [
    narrowestGap,
    shapes,
    measureMask,
    localMeasurements,
    fontGuides,
    pictureMask,
    pictureZoom,
  ].join("\n");
  return page.evaluate(
    `(() => {${helpers}\nreturn (${fn})(${JSON.stringify(argument)}, measureMask);})()`,
  );
}

// Prepared pictures have a flat, opaque margin. For transparent pictures
// keep the luminance weighted by alpha without subtracting a ground.
export function pictureMask(data, width, height, ink) {
  const luminance = (i) =>
    (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
  const border = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x !== 0 && x !== width - 1 && y !== 0 && y !== height - 1) continue;
      const i = (y * width + x) * 4;
      if (data[i + 3] === 255) border.push(luminance(i));
    }
  }
  border.sort((a, b) => a - b);
  const ground =
    border.length >= width + height - 2
      ? border[Math.floor(border.length / 2)]
      : undefined;
  const light = (ink ?? (ground > 0.5 ? "dark" : "light")) === "light";
  const background = ground ?? (light ? 0 : 1);
  const direction = light ? 1 : -1;
  const span = Math.max(1 / 255, light ? 1 - background : background);
  const shares = new Float32Array(width * height);
  for (let i = 0; i < shares.length; i++) {
    const j = i * 4;
    const value = (direction * (luminance(j) - background)) / span;
    shares[i] = (Math.min(1, Math.max(0, value)) * data[j + 3]) / 255;
  }
  return shares;
}

async function pictureZoom(canvas, guides, scale) {
  const ruled = scale === 4;
  const margin = ruled ? 36 : 0;
  const big = new OffscreenCanvas(
    canvas.width * scale + margin,
    canvas.height * scale + margin,
  );
  const context = big.getContext("2d");
  if (ruled) {
    context.fillStyle = "#fff8d0";
    context.fillRect(0, 0, big.width, margin);
    context.fillRect(0, margin, margin, big.height - margin);
  }
  context.imageSmoothingEnabled = false;
  context.drawImage(
    canvas,
    margin,
    margin,
    big.width - margin,
    big.height - margin,
  );
  if (ruled) {
    context.font = "11px monospace";
    context.fillStyle = "#333";
    for (let x = 0; x < canvas.width; x += 5) {
      const at = margin + x * scale;
      context.fillRect(at, margin - 5, 1, 5);
      if (x % 10 === 0) context.fillText(String(x), at, margin - 8);
    }
    for (let y = 0; y < canvas.height; y += 5) {
      const at = margin + y * scale;
      context.fillRect(margin - 5, at, 5, 1);
      if (y % 10 === 0) context.fillText(String(y), 2, at + 10);
    }
    context.fillStyle = "rgba(110, 125, 145, .28)";
    for (const y of Object.values(guides ?? {})) {
      if (y >= 0 && y < canvas.height)
        context.fillRect(
          margin,
          margin + Math.round(y * scale),
          big.width - margin,
          1,
        );
    }
  }
  const blob = await big.convertToBlob({ type: "image/png" });
  return new Uint8Array(await blob.arrayBuffer()).toBase64();
}

export function fontGuides(height, text) {
  text ??= document.querySelector(
    ".workspace-leaf.mod-active .markdown-reading-view p, " +
      ".workspace-leaf.mod-active .cm-line",
  );
  const style = getComputedStyle(text ?? document.body);
  const family = text
    ? style.fontFamily
    : style.getPropertyValue("--font-text").trim();
  const context = new OffscreenCanvas(1, 1).getContext("2d");
  const usableFamily = family.replace(/"\?\?",\s*/g, "");
  context.font = `${style.fontStyle} ${style.fontWeight} ${height / 1.5}px ${usableFamily}`;
  const baseline = 0.75 * height;
  const cap = context.measureText("H");
  return {
    font: context.font,
    guides: {
      ascender: baseline - cap.fontBoundingBoxAscent,
      cap: baseline - cap.actualBoundingBoxAscent,
      xheight: baseline - context.measureText("x").actualBoundingBoxAscent,
      baseline,
      descender: baseline + cap.fontBoundingBoxDescent,
    },
  };
}

async function source({ names, selection }) {
  await document.fonts.ready;
  const out = Object.create(null);
  const files = window.app.vault.getFiles();
  for (const name of names) {
    const matches = files.filter(
      (f) => f.name.toLowerCase() === `${name.toLowerCase()}.ink.png`,
    );
    if (matches.length !== 1)
      throw new Error(
        `Expected one vault symbol named ${name}.ink.png, found ${matches.length}`,
      );
    const file = matches[0];
    const bytes = await window.app.vault.adapter.readBinary(file.path);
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
    const { font, guides } = fontGuides(height);
    out[name] = {
      path: file.path,
      width,
      height,
      color: color ?? [0, 0, 0],
      guides,
      font,
      zoom: selection.zoom
        ? await pictureZoom(canvas, guides, selection.zoom)
        : undefined,
      ...measureMask(share, width, height),
      ...localMeasurements(share, width, height, selection),
    };
  }
  return out;
}

export async function savedSymbols(page, names, selection = {}) {
  const symbols = await withMeasurement(page, source, { names, selection });
  return Object.fromEntries(
    Object.entries(symbols).map(([name, file]) => [
      name,
      { ...file, ...position(file.inkBox, file.height, file.guides) },
    ]),
  );
}

async function picture({ base64, ink, selection }) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const { width, height } = bitmap;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { data } = context.getImageData(0, 0, width, height);
  const share = pictureMask(data, width, height, ink);
  const negative = selection.negative
    ? measureMask(
        share.map((value, i) => data[i * 4 + 3] / 255 - value),
        width,
        height,
      )
    : undefined;
  return {
    width,
    height,
    zoom: selection.zoom
      ? await pictureZoom(canvas, null, selection.zoom)
      : undefined,
    negative,
    ...measureMask(share, width, height),
    ...localMeasurements(share, width, height, selection),
  };
}

export async function picturePixels(page, base64, ink, selection = {}) {
  const result = await withMeasurement(page, picture, {
    base64,
    ink,
    selection,
  });
  const shares = Object.fromEntries(
    Object.entries(result.inkBox ?? {}).map(([edge, value]) => [
      edge,
      value / result.height,
    ]),
  );
  return {
    ...result,
    lineShare: result.inkHeight / result.height,
    heightShares: {
      inkBox: result.inkBox ? shares : null,
      width: result.inkWidth / result.height,
      height: result.inkHeight / result.height,
      thinnest: result.thinnest / result.height,
      median: result.median / result.height,
    },
  };
}
