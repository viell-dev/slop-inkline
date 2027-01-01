// The freehand eraser follows the brush's sweep within an edge tolerance.
// A filled ellipse is erased along its edge, across it, back on itself,
// around a loop, and in touching passes. Each frame is read back while the
// pointer moves. The release and record match the last preview. Any ink
// restored, left inside, or taken outside the sweep is near its edge.
// test/e2e/manual/eraser-edge.e2e.ts measures across brush sizes and speeds.

import { browser, expect } from "@wdio/globals";
import { loadModules } from "../support/browser.ts";
import {
  analyse,
  draftHolds,
  drag,
  eraseFilledEllipse,
  paths,
  pointerPath,
  record,
  sizes,
  speeds,
  type Doc,
  type PathName,
} from "../support/erasing.ts";
import { save, stepBrushSize } from "../support/editing.ts";
import { saveScreenshot, saveScreenshotData } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";
import { recordOf } from "../support/vault-files.ts";
import { framesDrawn } from "../support/waits.ts";

/** The middle of the loop path, which its brush never reaches. */
const island: Doc = [288, 96];
/** A point on the loop, which its brush passes over. */
const onLoop: Doc = [288, 66];

/** Three touching passes, with a turn-back at each side. */
function scrub(t: number): Doc {
  const corners: Doc[] = [
    [235, 80],
    [340, 80],
    [340, 92],
    [235, 92],
    [235, 104],
    [340, 104],
  ];
  const at = Math.min(t * 5, 5);
  const index = Math.floor(at);
  const from = corners[index] ?? [235, 80];
  const to = corners[index + 1] ?? from;
  return [
    from[0] + (to[0] - from[0]) * (at - index),
    from[1] + (to[1] - from[1]) * (at - index),
  ];
}

/** Erases along `way` slowly with brush `size`, and works out what moved. */
async function erase(
  way: PathName | "scrub",
  label: (typeof sizes)[number]["label"],
  zoom: boolean,
  keep: readonly Doc[] = [],
) {
  const size = sizes.find((each) => each.label === label);
  if (size === undefined) throw new Error(`no size ${label}`);
  const { view, strokes } = await eraseFilledEllipse(zoom);
  await stepBrushSize(size.diameter);
  await framesDrawn();
  await record();
  await drag(
    pointerPath(way === "scrub" ? scrub : paths[way], view, speeds.slow),
    8,
  );
  await draftHolds(strokes + 1);
  const { picture, ...numbers } = await analyse(size.diameter, keep);
  if (typeof picture === "string") {
    await saveScreenshotData(
      `eraser-sweep-${way}-${label}-zoom-${zoom ? "on" : "off"}-frame`,
      picture,
    );
  }
  await saveScreenshot(
    `eraser-sweep-${way}-${label}-zoom-${zoom ? "on" : "off"}`,
    browser.$(".inkline-editor .inkline-surface"),
  );
  return { numbers, picture };
}

/** What every case must show, with its numbers in the failure. */
function expectSteady(numbers: Awaited<ReturnType<typeof erase>>["numbers"]) {
  const { way, ...shown } = numbers;
  console.log(JSON.stringify(shown), `from ${String(way.length / 2)} points`);
  expect(numbers).toMatchObject({
    kind: "fill",
    // Every frame draws the simplified sweep of the reports so far,
    // within 2 of 255 in each pixel.
    unmatched: 0,
    mismatchedPixels: 0,
    // No ink came back more than a pixel inside where the brush had been.
    returnedInside: 0,
    // The release, and the record, draw what the last frame showed, to
    // within 2 of 255.
    releaseChanged: 0,
    redrawChanged: 0,
    // No ink inside the brush's circle, nor within its sweep, nor erased
    // beyond it, more than a pixel from its edge.
    underBrush: 0,
    missing: 0,
    extra: 0,
  });
  // Behind the brush, an edge pixel may change as much as antialiasing lets
  // two drawings of one shape differ, from rounding to whole units, but never
  // by half its ink. At the brush's own circle, which moves, it can more.
  expect(numbers.riseBehind).toBeLessThan(128);
  // A provisional segment can restore ink along its edge. Measure that
  // strip rather than counting a zoomed-in edge pixel as a whole pixel.
  expect(numbers.restoredFarthest).toBeLessThanOrEqual(7 / 8);
  expect(numbers.frames).toBeGreaterThan(20);
}

describe("The eraser", function () {
  // Each case reads back hundreds of frames of the drawing area.
  this.timeout(5 * 60 * 1000);

  before(async function () {
    await loadModules();
    await browser.setTimeout({ script: 5 * 60 * 1000 });
  });

  beforeEach(async function () {
    await startOver();
  });

  it("keeps the edge it leaves along a curve where it is", async function () {
    expectSteady((await erase("edge-arc", "24", false)).numbers);
  });

  it("keeps the edge it leaves rounding a corner where it is", async function () {
    expectSteady((await erase("inner-arc", "18", false)).numbers);
  });

  it("keeps changes within the edge tolerance when zoomed in", async function () {
    expectSteady((await erase("inner-arc", "24", true)).numbers);
  });

  it("takes away exactly its brush's width across an edge", async function () {
    expectSteady((await erase("across", "12", false)).numbers);
  });

  it("takes away exactly its brush's width where it turns back", async function () {
    expectSteady((await erase("turning back", "18", false)).numbers);
  });

  it("clears the ink between touching scrub passes", async function () {
    const seam: readonly Doc[] = [255, 280, 305, 325].flatMap((x): Doc[] => [
      [x, 86],
      [x, 98],
    ]);
    const { numbers } = await erase("scrub", "12", false, seam);
    expectSteady(numbers);
    for (const { before, after } of numbers.kept) {
      expect(before).toBe(255);
      expect(after).toBe(0);
    }
  });

  it("leaves the ink a loop goes round, and saves what it showed", async function () {
    const { numbers } = await erase("loop", "12", false, [island, onLoop]);
    expectSteady(numbers);
    const [middle, ring] = numbers.kept;
    expect(middle?.before).toBeGreaterThanOrEqual(192);
    expect(middle?.after).toBeGreaterThanOrEqual(192);
    expect(ring?.before).toBeGreaterThanOrEqual(192);
    expect(ring?.after).toBeLessThan(64);
    // The file holds the area as the draft did, moved only by the crop.
    const [draft] = await browser.executeObsidian(({ app }) =>
      new window.inklineTest.drafts.DraftStore(app)
        .list()
        .map((each) => each.strokes.at(-1)?.points ?? []),
    );
    await save();
    const saved = JSON.parse(await recordOf("001.ink.png")) as {
      strokes: { tool: string; kind?: string; points: number[] }[];
    };
    const eraser = saved.strokes.at(-1);
    expect(eraser?.tool).toBe("eraser");
    expect(eraser?.kind).toBe("fill");
    const dx = (eraser?.points[0] ?? 0) - (draft?.[0] ?? 0);
    expect(Math.abs(dx % 16)).toBe(0);
    expect(eraser?.points).toEqual(
      draft?.map((value, at) => (at % 2 === 0 ? value + dx : value)),
    );
  });
});
