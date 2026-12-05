import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Page } from "./cdp.mjs";
import { Hand, shot } from "./hand.mjs";

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sizes = ["S", "M", "L", "XL"];
// Inkline's four brush diameters are multiples of 6 drawing pixels.
const brushRadius = (brush, rect) =>
  ((sizes.indexOf(brush) + 1) * 3 * rect.height) / 192;
const tools = { pen: "Pen (", eraser: "Eraser (", ellipse: "Ellipse:" };
const guideStyles = {
  ascender: "ascender",
  cap: "cap-height",
  xheight: "x-height",
  baseline: "baseline",
  descender: "descender",
};
const placements = {
  letter: { top: "cap", bottom: "baseline" },
  line: { top: "ascender", bottom: "descender" },
};

async function waitFor(page, fn, argument, description) {
  const deadline = Date.now() + 5000;
  do {
    const value = await page.evaluate(fn, argument);
    if (value) return value;
    await pause(80);
  } while (Date.now() < deadline);
  throw new Error(`Timed out waiting for ${description}`);
}

function control({ selector, label }) {
  const element = Array.from(document.querySelectorAll(selector)).find((el) => {
    const text = el.getAttribute("aria-label") ?? el.textContent.trim();
    return el.getBoundingClientRect().width > 0 && text.startsWith(label);
  });
  if (!element) return null;
  const r = element.getBoundingClientRect();
  return {
    at: [r.x + r.width / 2, r.y + r.height / 2],
    visible: r.y >= 0 && r.bottom <= innerHeight,
    pressed: element.getAttribute("aria-pressed") === "true",
    disabled: element.disabled,
  };
}

async function setGridCells(page, hand, cells) {
  const nav = ".vertical-tab-nav-item";
  const viewport = await page.evaluate(() => [innerWidth, innerHeight]);
  await click(
    page,
    hand,
    ".workspace-drawer-vault-actions .clickable-icon:has(.lucide-settings)",
  );
  await pause(250);
  let settings = page;
  for (let i = 0; i < 10; i++) {
    if (
      await page.evaluate(
        () => !!document.querySelector(".vertical-tab-nav-item"),
      )
    )
      break;
    try {
      settings = await Page.open("Settings -");
      break;
    } catch (error) {
      if (i === 9) throw error;
      await pause(150);
    }
  }
  const input = settings === page ? hand : new Hand(settings);
  input.set({ speed: 2200 });
  try {
    const scrollAt = await settings.evaluate(() => {
      const r = document
        .querySelector(".vertical-tab-nav-item")
        .getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    });
    const tab = await waitFor(
      settings,
      control,
      { selector: nav, label: "Inkline" },
      "Inkline settings tab",
    );
    if (!tab.visible) await input.wheel(scrollAt, 900);
    await click(settings, input, nav, "Inkline");
    const slider = await waitFor(
      settings,
      gridSlider,
      null,
      "Grid size slider",
    );
    if (!slider.visible) {
      await input.wheel(
        slider.scrollAt,
        slider.at[1] - slider.scrollAt[1] + 30,
      );
    }
    const visibleSlider = await settings.evaluate(gridSlider);
    if (!visibleSlider.visible)
      throw new Error("Grid size slider is off screen");
    if (visibleSlider.value !== cells) {
      await input.click(visibleSlider.at);
      await input.key("Home");
      for (let i = 2; i < cells; i++) await input.key("ArrowRight");
    }
    const actual = await settings.evaluate(gridSlider);
    if (actual.value !== cells)
      throw new Error(`Grid size is ${actual.value}, wanted ${cells}`);
    if (settings === page) {
      await input.key("Escape");
      await waitFor(
        page,
        () => !document.querySelector(".vertical-tab-nav-item"),
        null,
        "Settings to close",
      );
    } else {
      // The window can close before the protocol acknowledges the click.
      const dismissed = click(
        settings,
        input,
        ".titlebar-button.mod-close",
        "Close window",
      ).catch((error) => {
        if (error.message !== "Obsidian debugging connection closed")
          throw error;
      });
      await Promise.race([dismissed, pause(2000)]);
    }
  } finally {
    if (settings !== page) settings.close();
  }
  await waitFor(
    page,
    ([width, height]) =>
      innerWidth === width && innerHeight === height && document.hasFocus(),
    viewport,
    "return to the main note window",
  );
}

function gridSlider() {
  const row = Array.from(document.querySelectorAll(".setting-item")).find(
    (item) =>
      item.querySelector(".setting-item-name")?.textContent.trim() ===
      "Grid size",
  );
  const slider = row?.querySelector("input[type=range]");
  if (!slider) return null;
  const r = slider.getBoundingClientRect();
  return {
    at: [r.x + r.width / 2, r.y + r.height / 2],
    value: slider.valueAsNumber,
    visible: r.y > 60 && r.bottom < innerHeight - 12,
    scrollAt: [r.x, Math.min(290, innerHeight / 2)],
  };
}

async function click(page, hand, selector, label = "", pressed) {
  const button = await waitFor(
    page,
    control,
    { selector, label },
    label || selector,
  );
  if (button.disabled)
    throw new Error(`Disabled control: ${label || selector}`);
  if (pressed === undefined || button.pressed !== pressed) {
    await hand.click(button.at);
  }
}

function surfaceRect() {
  const canvas = document.querySelector(".modal .inkline-surface");
  if (!canvas) return null;
  const bounds = canvas.getBoundingClientRect();
  const x = bounds.x + canvas.clientLeft;
  const y = bounds.y + canvas.clientTop;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  return {
    x,
    y,
    width,
    height,
    left: x,
    right: x + width,
    top: y,
    bottom: y + height,
    viewportWidth: innerWidth,
    viewportHeight: innerHeight,
  };
}

/** Find the rows of the exposed guides on the empty drawing surface. */
function guideRows(styles) {
  const canvas = document.querySelector(".modal .inkline-surface");
  const width = Math.min(64, canvas.width);
  const context = canvas.getContext("2d");
  const { data } = context.getImageData(0, 0, width, canvas.height);
  const css = getComputedStyle(canvas);
  const swatch = new OffscreenCanvas(1, 1).getContext("2d");
  const rows = {};
  for (const [name, style] of Object.entries(styles)) {
    swatch.clearRect(0, 0, 1, 1);
    swatch.fillStyle = css.getPropertyValue(`--inkline-guide-${style}`).trim();
    swatch.fillRect(0, 0, 1, 1);
    const rgba = swatch.getImageData(0, 0, 1, 1).data;
    let best = width / 4;
    for (let y = 0; y < canvas.height; y++) {
      let matches = 0;
      for (let x = 0; x < width; x++) {
        const i = 4 * (y * width + x);
        if (rgba.every((channel, n) => Math.abs(channel - data[i + n]) <= 2)) {
          matches++;
        }
      }
      if (matches > best) {
        best = matches;
        rows[name] = (y + 0.5) / canvas.height;
      }
    }
  }
  return rows;
}

function validate(plan, condition, name) {
  if (
    !/^[a-z0-9][a-z0-9-]{0,40}$/.test(name) ||
    !Number.isInteger(plan.round) ||
    plan.round < 1 ||
    !Array.isArray(plan.strokes) ||
    plan.strokes.length === 0 ||
    !Number.isInteger(condition.seed) ||
    !Number.isFinite(condition.wobble) ||
    condition.wobble < 0 ||
    !Number.isFinite(condition.speed) ||
    condition.speed <= 0 ||
    typeof condition.zoom !== "boolean" ||
    !Number.isInteger(condition.gridCells) ||
    condition.gridCells < 2 ||
    condition.gridCells > 10 ||
    typeof condition.grid !== "boolean" ||
    (condition.brush !== undefined && !sizes.includes(condition.brush)) ||
    (condition.shift !== undefined && typeof condition.shift !== "boolean")
  ) {
    throw new Error("Invalid attempt name, plan, round or condition");
  }
  let strokes = 0;
  for (const step of plan.strokes) {
    if (step.undo === true) {
      if (strokes === 0) throw new Error("Undo has no preceding stroke");
      strokes--;
      continue;
    }
    const { tool, brush, shift, points, fill = false } = step;
    if (
      !Object.hasOwn(tools, tool) ||
      !sizes.includes(brush) ||
      typeof shift !== "boolean" ||
      typeof fill !== "boolean" ||
      !Array.isArray(points) ||
      points.length < 1 ||
      (tool === "ellipse" && points.length !== 2) ||
      (fill && tool !== "ellipse") ||
      points.some(
        (point) =>
          !Array.isArray(point) ||
          point.length !== 2 ||
          !point.every(Number.isFinite),
      )
    ) {
      throw new Error("Invalid stroke in plan");
    }
    strokes++;
  }
  if (strokes === 0) throw new Error("Plan ends with no strokes");
}

function placementFor(plan, place, brush) {
  if (place === undefined) return null;
  const target =
    typeof place === "string" && Object.hasOwn(placements, place)
      ? placements[place]
      : place;
  const guides = Object.keys(guideStyles);
  const top = guides.indexOf(target?.top);
  const bottom = guides.indexOf(target?.bottom);
  if (top < 0 || bottom <= top) {
    throw new Error("place must name two guides in top-to-bottom order");
  }

  const kept = [];
  for (const step of plan.strokes) {
    if (step.undo) kept.pop();
    else kept.push(step);
  }
  const pen = kept.filter((step) => step.tool !== "eraser");
  const points = pen.flatMap((step) => step.points);
  if (!points.length)
    throw new Error("Placement needs a retained pen or ellipse");
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const box = plan.box ?? { top: Math.max(...ys), bottom: Math.min(...ys) };
  if (
    !Number.isFinite(box.top) ||
    !Number.isFinite(box.bottom) ||
    box.top <= box.bottom
  ) {
    throw new Error("Plan box must have a finite top greater than its bottom");
  }
  if (ys.some((y) => y < box.bottom || y > box.top))
    throw new Error("Plan box excludes retained stroke points");
  const ends = pen.map((step) => ({
    top: Math.max(...step.points.map(([, y]) => y)),
    bottom: Math.min(...step.points.map(([, y]) => y)),
    brush: brush ?? step.brush,
  }));
  return {
    target,
    box,
    ends,
    centerX: (Math.min(...xs) + Math.max(...xs)) / 2,
  };
}

function calibratePlacement(placement, rect, guides, unit) {
  if (placement === null) return { scale: 1, cssPxPerUnit: unit };
  const { box, ends, ...target } = placement;
  const topCssPx = rect.y + guides[placement.target.top] * rect.height;
  const bottomCssPx = rect.y + guides[placement.target.bottom] * rect.height;
  const height = bottomCssPx - topCssPx;
  const extents = ends.map((end) => ({
    ...end,
    radius: brushRadius(end.brush, rect),
  }));
  const outer = (scale) => ({
    top: Math.min(
      0,
      ...extents.map((end) => (box.top - end.top) * scale - end.radius),
    ),
    bottom: Math.max(
      (box.top - box.bottom) * scale,
      ...extents.map((end) => (box.top - end.bottom) * scale + end.radius),
    ),
  });
  let low = 0;
  let high = height / (box.top - box.bottom);
  const smallest = outer(low);
  if (smallest.bottom - smallest.top >= height)
    throw new Error(
      "Placement cannot fit: the brush is as tall as the guide span or taller",
    );
  for (let i = 0; i < 48; i++) {
    const middle = (low + high) / 2;
    const edges = outer(middle);
    if (edges.bottom - edges.top <= height) low = middle;
    else high = middle;
  }
  return {
    ...target,
    box,
    topCssPx,
    bottomCssPx,
    centerlineTopCssPx: topCssPx - outer(low).top,
    cssPxPerUnit: low,
    scale: low / unit,
  };
}

function surfaceInk() {
  const canvas = document.querySelector(".modal .inkline-surface");
  const { width, height } = canvas;
  const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
  let left = width;
  let top = height;
  let right = 0;
  let bottom = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < 128) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  if (!right) throw new Error("No ink at half opacity on the drawing surface");
  return {
    left: left / width,
    right: right / width,
    top: top / height,
    bottom: bottom / height,
  };
}

function noteMark(name) {
  const lines = [
    ...document.querySelectorAll(".workspace-leaf.mod-active .cm-line"),
  ];
  const line = lines.findLast((e) =>
    e.textContent.endsWith(` Hax 018 ${name}`),
  );
  if (!line) return null;
  const embed = [...line.querySelectorAll(".internal-embed")].find((e) =>
    (e.getAttribute("src") ?? "").includes(`${name}.ink.png`),
  );
  if (!embed) return null;
  const ink = embed.querySelector("img, .inkline-symbol") ?? embed;
  const r = line.getBoundingClientRect();
  const i = ink.getBoundingClientRect();
  if (i.width === 0 || i.height === 0 || r.top < 0 || r.bottom > innerHeight) {
    return null;
  }
  return {
    clip: [
      Math.floor(r.x),
      Math.floor(r.y),
      Math.floor(r.width),
      Math.ceil(r.bottom) - Math.floor(r.y),
    ],
    embed: i.toJSON(),
    font: getComputedStyle(line).font,
    dpr: devicePixelRatio,
  };
}

function editableLine() {
  const lines = [
    ...document.querySelectorAll(".workspace-leaf.mod-active .cm-line"),
  ];
  for (const line of lines.reverse()) {
    const r = line.getBoundingClientRect();
    const at = [r.x + 8, r.y + r.height / 2];
    if (line.contains(document.elementFromPoint(...at))) return at;
  }
  return null;
}

async function replay(page, hand, trial, dir, plan, condition, record) {
  const button = (label, pressed) =>
    click(page, hand, ".modal button", label, pressed);
  if (await page.evaluate(surfaceRect)) {
    throw new Error("Close the current Inkline editor before replay");
  }
  const focused = () => document.activeElement?.matches(".cm-content");
  if (!(await page.evaluate(focused))) {
    const at = await waitFor(
      page,
      editableLine,
      null,
      "visible editable note line",
    );
    await hand.click(at);
  }
  await waitFor(page, focused, null, "focus in an editable Live Preview note");
  // Live Preview can leave the caret inside a just-saved embed. Set the
  // insertion point before sending keys, so they cannot edit the embed.
  const cursorAtEnd = await page.evaluate(() => {
    const editor = window.app.workspace.activeEditor.editor;
    const line = editor.lastLine();
    const ch = editor.getLine(line).length;
    editor.setCursor({ line, ch });
    return { line, ch };
  });
  await hand.key("Enter");
  await waitFor(
    page,
    ({ line }) => {
      const editor = window.app.workspace.activeEditor.editor;
      const cursor = editor.getCursor();
      return cursor.line === line + 1 && editor.getLine(cursor.line) === "";
    },
    cursorAtEnd,
    "blank note line",
  );
  await hand.type("Hax 018  ");
  await hand.key("Mod+P");
  await waitFor(
    page,
    () => document.activeElement?.matches(".prompt-input"),
    null,
    "command palette focus",
  );
  await hand.type("Inkline insert");
  await hand.key("Enter");
  await waitFor(page, surfaceRect, null, "new symbol editor");
  await button("Guides (", true);
  await button("Grid:", condition.grid);
  await button("Zoom:", condition.zoom);
  await pause(150);

  const rect = await page.evaluate(surfaceRect);
  const guides = await page.evaluate(guideRows, guideStyles);
  const rows = Object.keys(guideStyles).map((name) => guides[name]);
  if (
    rows.some(
      (row, i) => !Number.isFinite(row) || (i > 0 && row <= rows[i - 1]),
    )
  ) {
    throw new Error(
      `Could not calibrate all visible guide rows: ${JSON.stringify(guides)}`,
    );
  }
  record.geometry = {
    initialRect: rect,
    guideFractions: guides,
    xHeightCssPx: (guides.baseline - guides.xheight) * rect.height,
  };

  const unit = record.geometry.xHeightCssPx;
  const placement = calibratePlacement(record.placement, rect, guides, unit);
  record.placement = placement;
  const centerX = placement.centerX ?? 0;
  const planTop = placement.box?.top ?? 0;
  const windowTop =
    placement.centerlineTopCssPx ?? rect.y + guides.baseline * rect.height;

  const pointsFor = (step) =>
    step.points.map(([x, y]) => [
      rect.x +
        rect.width / 2 +
        centerX * unit +
        (x - centerX) * placement.cssPxPerUnit,
      windowTop + (planTop - y) * placement.cssPxPerUnit,
    ]);
  const margin = 1 + condition.wobble * 1.8;
  for (const [index, step] of plan.strokes.entries()) {
    if (step.undo) continue;
    const reach = margin + brushRadius(condition.brush ?? step.brush, rect);
    if (
      pointsFor(step).some(
        ([x, y]) =>
          x < Math.max(rect.left, 0) + reach ||
          x > Math.min(rect.right, rect.viewportWidth) - reach ||
          y < Math.max(rect.top, 0) + reach ||
          y > Math.min(rect.bottom, rect.viewportHeight) - reach,
      )
    ) {
      throw new Error(
        `Stroke ${index + 1} cannot fit inside the visible surface with its brush and wobble`,
      );
    }
  }

  for (const [index, step] of plan.strokes.entries()) {
    hand.set({ wobble: 0 });
    if (step.undo) {
      await button("Undo (");
      record.undos++;
      continue;
    }

    await button(tools.ellipse, step.tool === "ellipse");
    const erasing = step.tool === "eraser";
    await button(erasing ? tools.eraser : tools.pen, true);
    const brush = condition.brush ?? step.brush;
    await button(`Brush size ${brush} (`, true);
    if (step.tool === "ellipse") {
      await button("Toggle fill:", step.fill ?? false);
    }

    const shift = condition.shift ?? step.shift;
    const r = await page.evaluate(surfaceRect);
    if (
      !r ||
      ["height", "width", "x", "y"].some((key) => r[key] !== rect[key])
    ) {
      throw new Error("Drawing area moved or changed size after calibration");
    }
    const points = pointsFor(step);
    hand.set({
      speed: condition.speed,
      wobble: condition.wobble,
      seed: condition.seed + index,
    });
    await hand.stroke(
      points,
      points.map(() => shift),
    );
    record.drawn.push({
      index,
      tool: step.tool,
      brush,
      brushDiameterCssPx: 2 * brushRadius(brush, rect),
      shift,
      fill: step.fill ?? false,
      intent: step.points,
      windowTargets: points,
    });
    hand.set({ speed: 2200, wobble: 0 });
  }

  await hand.move([rect.x - 12, Math.max(rect.y - 12, 10)]);
  await shot(page, {
    shot: path.join(dir, "editor.png"),
    clip: [
      Math.ceil(rect.x),
      Math.ceil(rect.y),
      Math.floor(rect.width) - 1,
      Math.floor(rect.height) - 1,
    ],
  });
  await button("Guides (", false);
  await button("Grid:", false);
  await pause(120);
  const ink = await page.evaluate(surfaceInk);
  const windowCssPx = {
    left: rect.x + ink.left * rect.width,
    right: rect.x + ink.right * rect.width,
    top: rect.y + ink.top * rect.height,
    bottom: rect.y + ink.bottom * rect.height,
  };
  const top = placement.topCssPx ?? rect.top;
  const bottom = placement.bottomCssPx ?? rect.bottom;
  record.ink = {
    alphaThreshold: 128,
    windowCssPx,
    surfaceFractions: ink,
    guideSpanFractions: {
      top: (windowCssPx.top - top) / (bottom - top),
      bottom: (windowCssPx.bottom - top) / (bottom - top),
    },
    lineShare: ink.bottom - ink.top,
    touchesSurfaceEdge:
      ink.left === 0 || ink.top === 0 || ink.right === 1 || ink.bottom === 1,
  };
  await click(page, hand, ".modal input.inkline-name");
  await hand.type(trial);
  await hand.key("Mod+Enter");
  await waitFor(
    page,
    () => !document.querySelector(".modal .inkline-surface"),
    null,
    "save and close",
  );
  await hand.type(` Hax 018 ${trial}`);
  await hand.key("Enter");
  record.note = await waitFor(page, noteMark, trial, "native-size note embed");
  await shot(page, {
    shot: path.join(dir, "note.png"),
    clip: record.note.clip,
  });
}

async function runAttempt(
  page,
  hand,
  out,
  { name, planFile, condition },
  configureGrid,
) {
  if (
    !/^\w[\w/.-]*\.json$/.test(planFile) ||
    planFile.split("/").includes("..")
  ) {
    throw new Error("Plan file must be a relative JSON path within /out");
  }
  const source = await readFile(path.join(out, planFile), "utf8");
  const plan = JSON.parse(source);
  validate(plan, condition, name);
  const placement = placementFor(plan, condition.place, condition.brush);
  const dir = path.join(out, name);
  await mkdir(dir);
  const record = {
    version: 1,
    name,
    planFile,
    planSha256: createHash("sha256").update(source).digest("hex"),
    round: plan.round,
    condition,
    placement,
    plannedStrokes: plan.strokes.filter((step) => !step.undo).length,
    plannedPoints: plan.strokes.reduce(
      (sum, step) => sum + (step.points?.length ?? 0),
      0,
    ),
    drawn: [],
    undos: 0,
    status: "started",
    judgement: null,
    outputs: { editor: `${name}/editor.png`, note: `${name}/note.png` },
    started: new Date().toISOString(),
  };
  const time = performance.now();
  try {
    if (configureGrid) {
      await setGridCells(page, hand, condition.gridCells);
      record.settingsMs = Math.round(performance.now() - time);
    }
    await replay(page, hand, name, dir, plan, condition, record);
    record.status = "saved";
  } catch (error) {
    record.status = "failed";
    record.error = error.message;
    await shot(page, { shot: path.join(dir, "failure.png") }).catch(() => {});
    throw error;
  } finally {
    record.elapsedMs = Math.round(performance.now() - time);
    await writeFile(
      path.join(dir, "record.json"),
      `${JSON.stringify(record, null, 2)}\n`,
    );
    console.log(`${name}: ${record.status} (${record.elapsedMs} ms)`);
  }
}

const [manifest] = process.argv.slice(2);
if (!manifest) throw new Error("Usage: node replay.mjs /out/attempts.json");
const out = "/out";
const attempts = JSON.parse(await readFile(manifest, "utf8"));
if (!Array.isArray(attempts) || attempts.length === 0) {
  throw new Error("Expected an array of attempts");
}
const page = await Page.open();
const hand = new Hand(page);
hand.set({ speed: 2200 });
try {
  let gridCells;
  for (const attempt of attempts) {
    const config = attempt.condition;
    const change = config.grid && gridCells !== config.gridCells;
    await runAttempt(page, hand, out, attempt, change);
    if (change) gridCells = config.gridCells;
  }
} finally {
  page.close();
}
