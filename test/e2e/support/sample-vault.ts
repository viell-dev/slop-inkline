// The vault that the README's and the guide's pictures show, for the recipes
// in test/e2e/manual/ that make them: a player's notes on a game. The game,
// the screenshot of it in sample-screenshot.svg, and the script that is
// written in it are all invented. The inks are what Inkline's own Make ink
// makes of that screenshot. The note says under the screenshot that it is an
// AI-generated illustration, as CONTRIBUTING.md asks of every use of it.

import { readFileSync } from "node:fs";
import path from "node:path";
import { browser } from "@wdio/globals";
import { waitForEditor, waitForStatus } from "./editor.ts";
import { changeOnDisk, type Fields } from "./symbol-text.ts";

type Point = readonly [number, number];
/** The middle of a stroke, as points close enough to join up straight. */
type Stroke = readonly Point[];

/** A sign: its strokes, in a box 100 tall. */
interface Sign {
  readonly width: number;
  readonly strokes: readonly Stroke[];
}

/** A smooth stroke through `points`, as a Catmull-Rom spline. */
function curve(...points: readonly Point[]): Stroke {
  const steps = 10;
  const at = (index: number): Point =>
    points[Math.max(0, Math.min(points.length - 1, index))] ?? [0, 0];
  const between = (index: number, t: number): Point => {
    const along = (axis: 0 | 1): number => {
      const [a, b, c, d] = [
        at(index - 1)[axis],
        at(index)[axis],
        at(index + 1)[axis],
        at(index + 2)[axis],
      ];
      return (
        b +
        0.5 *
          t *
          (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
      );
    };
    return [along(0), along(1)];
  };
  return Array.from({ length: (points.length - 1) * steps + 1 }, (_, index) =>
    between(Math.floor(index / steps), (index % steps) / steps),
  );
}

/** A dot, as the nib leaves it: a short stroke across its edge. */
function dab(x: number, y: number): Stroke {
  return [
    [x - 4.4, y - 6],
    [x + 4.4, y + 6],
  ];
}

/** The script's signs, named as the player who copies them guesses. */
export const signs = {
  moon: {
    width: 76,
    strokes: [
      curve([8, 12], [42, 5], [67, 40], [57, 76], [18, 97]),
      curve([8, 12], [35, 26], [43, 52], [18, 97]),
      curve([0, 55], [12, 48], [25, 50]),
    ],
  },
  tower: {
    width: 78,
    strokes: [
      curve([10, 4], [14, 18], [12, 32]),
      curve([38, 2], [41, 15], [39, 30]),
      curve([64, 2], [67, 14], [65, 29]),
      curve([10, 35], [38, 30], [70, 33]),
      curve([24, 34], [28, 62], [16, 97]),
      curve([55, 33], [51, 60], [64, 96]),
    ],
  },
  water: {
    width: 86,
    strokes: [
      curve([2, 40], [14, 24], [32, 26], [46, 38], [62, 44], [82, 26]),
      curve([2, 68], [14, 52], [32, 54], [46, 66], [62, 72], [82, 54]),
      curve([14, 94], [26, 82], [42, 86], [58, 94], [72, 84]),
      dab(44, 8),
    ],
  },
  road: {
    width: 78,
    strokes: [
      curve([14, 98], [34, 72], [30, 48], [12, 30], [16, 6]),
      curve([34, 62], [56, 48], [68, 24], [66, 4]),
      dab(66, 82),
      dab(43, 18),
    ],
  },
  key: {
    width: 66,
    strokes: [
      curve([26, 38], [8, 28], [14, 8], [34, 4], [46, 18], [38, 34], [26, 38]),
      curve([27, 38], [33, 66], [27, 98]),
      curve([32, 63], [46, 66], [62, 58]),
      curve([31, 86], [43, 90], [54, 83]),
    ],
  },
  gate: {
    width: 88,
    strokes: [
      curve([0, 24], [24, 13], [62, 19], [88, 6]),
      curve([19, 18], [25, 52], [7, 97]),
      curve([65, 17], [61, 52], [80, 98]),
      curve([43, 18], [45, 38], [41, 58]),
      dab(42, 83),
    ],
  },
  feather: {
    width: 78,
    strokes: [
      curve([64, 4], [54, 44], [58, 98]),
      curve([58, 28], [30, 22], [6, 40]),
      curve([55, 57], [30, 53], [10, 73]),
      dab(20, 9),
      dab(82, 62),
    ],
  },
  sun: {
    width: 88,
    strokes: [
      curve([12, 78], [14, 50], [40, 34], [68, 48], [74, 78]),
      curve([0, 86], [40, 80], [88, 80]),
      dab(9, 30),
      dab(41, 10),
      dab(75, 27),
    ],
  },
  people: {
    width: 78,
    strokes: [
      curve([6, 10], [14, 27], [38, 33], [61, 25], [72, 2]),
      curve([38, 33], [41, 62], [37, 92]),
      curve([14, 97], [37, 91], [64, 94]),
      dab(39, 8),
    ],
  },
  fire: {
    width: 78,
    strokes: [
      curve(
        [40, 2],
        [48, 24],
        [16, 50],
        [12, 76],
        [36, 95],
        [62, 80],
        [66, 58],
        [56, 42],
      ),
      dab(38, 66),
      dab(72, 18),
    ],
  },
} as const satisfies Record<string, Sign>;

export type SignName = keyof typeof signs;

/** The script's broad nib: its width in a sign's units, and its slant. */
const nib = { width: 15, angle: (36 * Math.PI) / 180 };

/**
 * A sign as SVG path data: the nib's edge swept along each stroke, one
 * four-sided piece after another, all wound the same way, so that they fill
 * as one shape where they overlap.
 */
function signPath(name: SignName): string {
  const strokes: readonly Stroke[] = signs[name].strokes;
  const across = (Math.cos(nib.angle) * nib.width) / 2;
  const down = (-Math.sin(nib.angle) * nib.width) / 2;
  return strokes
    .flatMap((stroke) =>
      stroke.slice(1).map((end, index) => {
        const start = stroke[index] ?? end;
        const piece = [
          [start[0] + across, start[1] + down],
          [end[0] + across, end[1] + down],
          [end[0] - across, end[1] - down],
          [start[0] - across, start[1] - down],
        ];
        const clockwise =
          across * (end[1] - start[1]) < down * (end[0] - start[0]);
        const corners = clockwise ? piece : piece.reverse();
        return `M${corners.map((at) => at.map((v) => v.toFixed(1)).join(" ")).join("L")}Z`;
      }),
    )
    .join("");
}

/** A rectangle of a picture, in its pixels. */
export interface Area {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** How tall the signs are in the screenshot, in pixels. */
export const signHeight = 106;

/** The words over the gate in the screenshot. */
const inscription: readonly (readonly SignName[])[] = [
  ["moon", "tower"],
  ["water", "road"],
  ["key", "gate", "feather"],
];

/** Where each sign of the inscription is in the screenshot. */
const written: ReadonlyMap<SignName, Area> = (() => {
  const [between, words, middle] = [30, 84, 960];
  const places = new Map<SignName, Area>();
  let x = 0;
  for (const word of inscription) {
    for (const name of word) {
      const width = (signs[name].width * signHeight) / 100;
      places.set(name, { x, y: 347, width, height: signHeight });
      x += width + between;
    }
    x += words - between;
  }
  const left = middle - (x - words) / 2;
  return new Map(
    [...places].map(([name, area]) => [name, { ...area, x: area.x + left }]),
  );
})();

/** The sign `name` at `area` of an SVG picture. */
function signAt(name: SignName, area: Omit<Area, "width">): string {
  return `<path transform="translate(${area.x.toFixed(1)} ${area.y.toFixed(1)}) scale(${String(area.height / 100)})" d="${signPath(name)}"/>`;
}

/** The game's screenshot, as SVG. */
const screenshot = readFileSync(
  path.join(import.meta.dirname, "sample-screenshot.svg"),
  "utf8",
).replace(
  /(<g id="signs"[^>]*)\/>/,
  `$1>${[...written].map(([name, area]) => signAt(name, area)).join("")}</g>`,
);

/** The whole screenshot. */
const wholeScreenshot: Area = { x: 0, y: 0, width: 1920, height: 1080 };

/** The middle of the sign `name` in the screenshot, with `size` around it. */
export function aroundSign(
  name: SignName,
  size: Pick<Area, "width" | "height">,
): Area {
  const sign = written.get(name);
  if (sign === undefined) throw new Error(`${name} is not in the screenshot`);
  return {
    x: Math.round(sign.x + (sign.width - size.width) / 2),
    y: Math.round(sign.y + (sign.height - size.height) / 2),
    ...size,
  };
}

/** The space around a sign in a crop with none of its neighbors. */
const cropMargin = 14;

/** The size of a crop around the sign `name` alone. */
function closeSize(name: SignName): Pick<Area, "width" | "height"> {
  const width = Math.round((signs[name].width * signHeight) / 100);
  return {
    width: width + 2 * cropMargin,
    height: signHeight + 2 * cropMargin,
  };
}

/** A crop of the screenshot around the sign `name` alone. */
export function closeCrop(name: SignName): Area {
  return aroundSign(name, closeSize(name));
}

/** Copies `area` of the screenshot, as a player's snipping tool does. */
export async function copyScreenshot(area: Area): Promise<void> {
  await copySvg(screenshot, area);
}

async function copySvg(svg: string, area: Area): Promise<void> {
  await browser.execute(
    async (picture, part) => {
      const { copyBlob, svgPicture } = window.inklineTest.pictures;
      await copyBlob(await svgPicture(picture, part));
    },
    svg,
    area,
  );
}

/** Copies the sign `name`, from the screenshot or from some other wall. */
async function copySign(name: SignName): Promise<void> {
  if (written.has(name)) {
    await copyScreenshot(closeCrop(name));
    return;
  }
  const area = { ...closeSize(name), x: 0, y: 0 };
  const at = { x: cropMargin, y: cropMargin, height: signHeight };
  await copySvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(area.width)}" height="${String(area.height)}"><rect width="100%" height="100%" fill="#22384a"/><g fill="#effdff" stroke="#effdff" stroke-width="3.2" stroke-linejoin="round">${signAt(name, at)}</g></svg>`,
    area,
  );
}

/** Pastes the picture on the clipboard into the open editor to trace over. */
export async function pastePicture(): Promise<void> {
  await browser.keys(["Control", "v"]);
  await waitForStatus("Tracing over the picture");
}

/** The folder the vault keeps its inks in: Ink folder in the settings. */
export const inkFolder = "Signs";

/** The path of the ink of the sign `name`. */
export function inkOf(name: SignName): string {
  return `${inkFolder}/${name}.ink.png`;
}

/** What the player has worked out so far. */
const guesses: Partial<Record<SignName, Fields>> = {
  fire: { reading: ["SE"], translation: ["fire", "light"] },
  gate: { reading: ["DO", "TO"], translation: ["gate", "door"] },
  key: { translation: ["key", "to open"] },
  moon: { reading: ["NA"], translation: ["moon", "night"] },
  people: { translation: ["people"] },
  road: { translation: ["road"] },
  sun: { reading: ["HA"], translation: ["sun", "day"] },
  tower: { reading: ["RI"], translation: ["tower", "lighthouse"] },
  water: { reading: ["MU"], translation: ["water"] },
};

const screenshotFile = "The gate at night.png";

function ink(name: SignName): string {
  return `![[${name}.ink.png]]`;
}

/** The note the pictures show. */
export const mainNote = "The drowned causeway.md";

/** The notes, by path. */
const notes: Readonly<Record<string, string>> = {
  [mainNote]: `The gate at the far end is shut. The signs over it are the same script as in the [[The lighthouse|lighthouse]], so I know two of them.

![[${screenshotFile}|640]]
_AI-generated illustration, not a real game_

## ${inscription.map((word) => word.map(ink).join("")).join("&emsp;")}

When the ${ink("moon")} is over the ${ink("tower")}, the ${ink("water")} becomes a ${ink("road")}, and then something opens the ${ink("gate")}?

- ${ink("moon")} and ${ink("tower")} are the two I know: **moon** and **tower**.
- ${ink("key")} is **key** or **to open**. Every chest has it.
- ${ink("feather")} is new to me. It looks like a feather.
`,
  "The lighthouse.md": `Around the lamp:

${ink("sun")}${ink("moon")} ${ink("fire")}${ink("tower")}

Below it, by the stairs: ${ink("people")} ${ink("gate")}
`,
  "Chests.md": `All of them say ${ink("key")}.
`,
};

/** Makes the ink of the sign `name` in the quick editor, as a player would. */
async function makeInk(name: SignName): Promise<void> {
  await browser.executeObsidianCommand("inkline:create-symbol-in-modal");
  await waitForEditor();
  await copySign(name);
  await pastePicture();
  await browser.keys(["i"]);
  const apply = browser.$('[data-inkline-button="apply"]');
  await apply.waitForDisplayed();
  await apply.click();
  await waitForStatus("Made ink of the picture");
  await browser.$(".inkline-editor .inkline-name").setValue(name);
  await browser.keys(["Control", "Enter"]);
  await browser.$(".inkline-editor").waitForExist({ reverse: true });
}

/**
 * Makes the sample vault: its inks, the screenshot, and the notes. Ink folder
 * is set to {@link inkFolder} first, and `loadModules` has been called.
 */
export async function makeSampleVault(): Promise<void> {
  for (const name of Object.keys(signs) as SignName[]) {
    await makeInk(name);
    const fields = guesses[name];
    if (fields !== undefined) await changeOnDisk(inkOf(name), fields);
  }
  await browser.executeObsidian(
    async ({ app }, svg, area, file, texts) => {
      const blob = await window.inklineTest.pictures.svgPicture(svg, area);
      await app.vault.createBinary(file, await blob.arrayBuffer());
      for (const [note, text] of Object.entries(texts)) {
        await app.vault.create(note, text);
      }
    },
    screenshot,
    wholeScreenshot,
    screenshotFile,
    notes,
  );
  // The library counts uses from the link index, which follows a moment later.
  await browser.waitUntil(async () =>
    browser.executeObsidian(
      ({ app }, paths) =>
        paths.every(
          (note) =>
            Object.keys(app.metadataCache.resolvedLinks[note] ?? {}).length > 0,
        ),
      Object.keys(notes),
    ),
  );
}
