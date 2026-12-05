import { parseArgs } from "node:util";
import { Page, windowStatus } from "./support/cdp.ts";
import { fontGuides } from "./support/pixels.ts";

function geometry() {
  const editor = document.querySelector(".inkline-editor");
  const canvas = editor?.querySelector(".inkline-surface");
  if (!canvas?.width || !canvas.clientHeight) return null;
  const preview = editor.querySelector(".inkline-preview");
  const name = editor.querySelector(".inkline-name");
  const rectangle = (element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x, y, width, height };
  };
  const rect = rectangle(canvas);
  const css = getComputedStyle(canvas);
  const inset = (side) =>
    parseFloat(css.getPropertyValue("border-" + side + "-width")) +
    parseFloat(css.getPropertyValue("padding-" + side));
  const area = {
    x: rect.x + inset("left"),
    y: rect.y + inset("top"),
    width: canvas.offsetWidth - inset("left") - inset("right"),
    height: parseFloat(css.getPropertyValue("--inkline-surface-height")),
  };
  const scale = area.height / 192;
  const buttons = Array.from(
    editor.querySelectorAll("button[data-inkline-button]"),
  );
  const pressed = (id) =>
    buttons.some(
      (button) =>
        button.dataset.inklineButton === id &&
        button.getAttribute("aria-pressed") === "true",
    );
  const control = (element) => {
    const bounds = rectangle(element);
    return {
      name: element.getAttribute("aria-label") ?? element.textContent.trim(),
      at: [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2],
      pressed: element.getAttribute("aria-pressed") === "true",
      disabled: Boolean(element.disabled),
    };
  };
  const { guides: drawingGuides } = fontGuides(192, preview);
  const guides = Object.fromEntries(
    Object.entries(drawingGuides).map(([key, y]) => [
      key,
      y >= 0 && y <= 192 ? area.y + y * scale : null,
    ]),
  );
  const flatEnds = buttons.find(
    (button) => button.dataset.inklineButton === "flat-ends",
  );
  const gridOn = pressed("grid");
  const guidesOn = pressed("guides");
  const imageEdges = [];
  const grid = {
    on: gridOn,
    size: window.app.plugins.plugins.inkline.settingTab.getControlValue(
      "gridCells",
    ),
    rows: [],
    columns: [],
  };
  if (gridOn || guidesOn) {
    // The grid dots and dashed edges share a colour. The edge has many more
    // matching pixels down its column. Count grid pixels outside those edges.
    const { width, height } = canvas;
    const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
    const swatch = new OffscreenCanvas(1, 1).getContext("2d");
    swatch.fillStyle = css.getPropertyValue("--inkline-guide").trim() || "gray";
    swatch.fillRect(0, 0, 1, 1);
    const color = swatch.getImageData(0, 0, 1, 1).data;
    const columns = new Uint32Array(width);
    const rows = new Uint32Array(height);
    const matches = (x, y) =>
      color.every(
        (channel, i) => Math.abs(data[4 * (y * width + x) + i] - channel) <= 2,
      );
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) if (matches(x, y)) columns[x]++;
    }
    const edge = (x) => guidesOn && columns[x] > height / 4;
    for (let x = 0; x < width; x++) {
      if (edge(x)) imageEdges.push(area.x + ((x + 0.5) * area.width) / width);
      else if (gridOn && columns[x] > 0) {
        for (let y = 0; y < height; y++) if (matches(x, y)) rows[y]++;
      }
    }
    const middles = (counts, isMark, origin, factor) => {
      const centres = [];
      let start = -1;
      for (let i = 0; i <= counts.length; i++) {
        if (i < counts.length && isMark(i)) {
          if (start < 0) start = i;
        } else if (start >= 0) {
          centres.push(origin + ((start + i) * factor) / 2);
          start = -1;
        }
      }
      return centres;
    };
    if (gridOn) {
      grid.rows = middles(
        rows,
        (y) => rows[y] >= 4,
        area.y,
        area.height / height,
      );
      grid.columns = middles(
        columns,
        (x) => !edge(x) && columns[x] >= 4,
        area.x,
        area.width / width,
      );
    }
  }
  const sizes = ["S", "M", "L", "XL"];
  const brush = sizes.find((_, at) => pressed(`size-${at}`)) ?? null;
  const brushes = Object.fromEntries(
    sizes.map((size, at) => {
      const drawing = 6 * (at + 1);
      return [size, { drawing, screen: drawing * scale }];
    }),
  );
  const symbolScale =
    window.app.plugins.plugins.inkline.settingTab.getControlValue(
      "symbolScale",
    );
  const noteSizes = [16, 12].map((textSize) => {
    const imageHeight = (textSize * 1.5 * symbolScale) / 100;
    const factor = imageHeight / 192;
    return {
      textSize,
      imageHeight,
      letter: (drawingGuides.baseline - drawingGuides.cap) * factor,
      line: (drawingGuides.descender - drawingGuides.ascender) * factor,
      brushes: Object.fromEntries(
        Object.entries(brushes).map(([size, { drawing }]) => [
          size,
          drawing * factor,
        ]),
      ),
    };
  });
  // A brush's width as a share of the ink's height at each drawn size, to
  // hold against the weight that measure.mjs gives for an example.
  const brushWeights = Object.fromEntries(
    Object.entries({
      letter: drawingGuides.baseline - drawingGuides.cap,
      line: drawingGuides.descender - drawingGuides.ascender,
    }).map(([kind, span]) => [
      kind,
      Object.fromEntries(
        Object.entries(brushes).map(([size, { drawing }]) => [
          size,
          drawing / span,
        ]),
      ),
    ]),
  );
  const radius = brush === null ? 0 : brushes[brush].screen / 2;
  const centres = (top, bottom) =>
    guides[top] === null || guides[bottom] === null
      ? null
      : { top: guides[top] + radius, bottom: guides[bottom] - radius };
  return {
    units: "window CSS pixels",
    area,
    guides,
    guidesOn,
    imageEdges,
    preview: rectangle(preview),
    scale,
    zoom: pressed("zoom"),
    moving: pressed("move"),
    tool: ["pen", "eraser"].find(pressed) ?? null,
    shape: ["ellipse", "polygon", "path"].find(pressed) ?? "freehand",
    brush,
    flatEnds: flatEnds && !flatEnds.disabled ? pressed("flat-ends") : null,
    brushes,
    brushWeights,
    symbolScale,
    noteSizes,
    grid,
    centres: {
      letter: centres("cap", "baseline"),
      line: centres("ascender", "descender"),
    },
    controls: {
      name: control(name),
      buttons: buttons
        .filter((button) => button.getBoundingClientRect().width > 0)
        .map(control),
    },
  };
}

function table(g) {
  const n = (value) => (value === null ? "–" : value.toFixed(2));
  const list = (values) => values.map(n).join(", ");
  const rect = ({ x, y, width, height }) =>
    `(${n(x)}, ${n(y)}) ${n(width)} × ${n(height)}`;
  return [
    `Drawing area   ${rect(g.area)}`,
    `Preview line   ${rect(g.preview)}`,
    `Guide y        ${Object.entries(g.guides)
      .map(([name, value]) => `${name} ${n(value)}`)
      .join(", ")}`,
    `Image edge x   ${list(g.imageEdges) || "not visible"}`,
    `Zoom           ${g.zoom ? "on" : "off"}, scale ${n(g.scale)}`,
    `Tool           ${g.tool}, ${g.shape}, brush ${g.brush}`,
    `Brush diameter ${Object.entries(g.brushes)
      .map(
        ([size, { drawing, screen }]) =>
          `${size} ${n(screen)} CSS px / ${drawing} drawing px`,
      )
      .join(", ")}`,
    `Brush weight   ${Object.entries(g.brushWeights)
      .map(
        ([kind, weights]) =>
          `${kind} ${Object.entries(weights)
            .map(([size, weight]) => `${size} ${weight.toFixed(3)}`)
            .join(", ")}`,
      )
      .join("; ")} of the ink's height`,
    ...g.noteSizes.map(
      ({ textSize, imageHeight, letter, line, brushes }) =>
        `In note at ${textSize} px (${g.symbolScale}%): image ${n(imageHeight)} px tall, letter ink ${n(letter)} px, line ink ${n(line)} px; brushes ${Object.entries(
          brushes,
        )
          .map(([size, diameter]) => `${size} ${n(diameter)}`)
          .join(", ")} px`,
    ),
    `Flat ends      ${g.flatEnds === null ? "not available with this tool" : g.flatEnds ? "on" : "off"}`,
    ...(g.grid.on
      ? [
          `Grid           on, size ${g.grid.size}`,
          `Grid y         ${list(g.grid.rows)}`,
          `Grid x         ${list(g.grid.columns)}`,
        ]
      : ["Grid           off (Shift+G shows it)"]),
    ...Object.entries(g.centres).map(
      ([kind, centre]) =>
        `Centres ${kind.padEnd(6)} ${centre ? list([centre.top, centre.bottom]) : "unavailable"}`,
    ),
    ...[g.controls.name, ...g.controls.buttons].map(
      ({ name, at }) => `(${list(at)})  ${name.split(":")[0]}`,
    ),
  ].join("\n");
}

const { values } = parseArgs({ options: { table: { type: "boolean" } } });
const page = await Page.open();
try {
  const result = await page.evaluate(`(() => {
    ${fontGuides}
    return (${geometry})();
  })()`);
  const status = await windowStatus(page);
  for (const warning of status.warnings) console.error(`Warning: ${warning}`);
  if (result)
    console.log(
      values.table
        ? table(result)
        : JSON.stringify({ ...result, ...status }, null, 2),
    );
  else {
    if (!values.table)
      console.log(JSON.stringify({ editor: null, ...status }, null, 2));
    console.error("The Inkline editor is closed.");
    process.exitCode = 1;
  }
} finally {
  page.close();
}
