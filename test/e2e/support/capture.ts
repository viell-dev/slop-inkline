// Steps shared by the recipes in test/e2e/manual/ that make pictures of
// Inkline for people to look at, from the sample vault: the README's, the
// guide's, and those of Obsidian's community directory listing.

import { browser } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";
import { lineBox } from "../../../src/ink/geometry.ts";
import type { Settings } from "../../../src/settings.ts";
import { draw, settledSurface } from "./editor.ts";
import { inkOf, signHeight, signs, type SignName } from "./sample-vault.ts";
import { framesDrawn } from "./waits.ts";

/** Reloads Inkline with `settings` as what it has stored. */
export async function useSettings(settings: Settings): Promise<void> {
  await browser.executeObsidian(async ({ plugins }, chosen) => {
    await plugins.inkline.saveData(chosen);
  }, settings);
  await obsidianPage.disablePlugin("inkline");
  await obsidianPage.enablePlugin("inkline");
}

/**
 * Lays the window out at `width` by `height` CSS pixels, `scale` pixels of
 * the picture to each, so that text and ink stay sharp.
 */
export async function setWindow(
  width: number,
  height: number,
  scale: number,
): Promise<void> {
  await browser.sendCommand("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: scale,
    mobile: false,
  });
  await browser.waitUntil(async () =>
    browser.execute(
      (wide, high, dense) =>
        window.innerWidth === wide &&
        window.innerHeight === high &&
        Math.abs(devicePixelRatio - dense) < 0.001,
      width,
      height,
      scale,
    ),
  );
  await framesDrawn();
}

/** Shows Obsidian in its light or its dark theme. */
export async function useTheme(theme: "moonstone" | "obsidian"): Promise<void> {
  await browser.executeObsidian(({ app }, wanted) => {
    const change: unknown = Reflect.get(app, "changeTheme");
    if (typeof change !== "function") throw new Error("no themes");
    Reflect.apply(change, app, [wanted]);
  }, theme);
  await browser.waitUntil(async () =>
    browser.execute(
      (dark) => document.body.classList.contains("theme-dark") === dark,
      theme === "obsidian",
    ),
  );
}

/** Moves the pointer where it points at nothing that shows it. */
export async function pointerAway(): Promise<void> {
  const y = await browser.execute(() => window.innerHeight - 60);
  await browser.action("pointer").move({ x: 4, y }).perform();
  await browser.$(".tooltip").waitForExist({ reverse: true });
}

/**
 * Draws some of the strokes of the sign `name` in the middle of the drawing
 * area, where a picture cropped around the sign lies: by each stroke's
 * number, how much of it.
 */
export async function drawSign(
  name: SignName,
  parts: readonly number[] = signs[name].strokes.map(() => 1),
): Promise<void> {
  const { width, height } = await settledSurface();
  const unit = signHeight / 100 / lineBox.height;
  // Where Inkline centers a pasted picture: the middle of a capital letter,
  // which is 0.714 em tall in Noto Sans, the font in the Docker image.
  const middle = (lineBox.baseline - 0.357 * lineBox.pxPerEm) / lineBox.height;
  for (const [index, part] of parts.entries()) {
    const stroke = signs[name].strokes[index] ?? [];
    await draw(
      stroke
        .slice(0, Math.ceil(stroke.length * part))
        // Every other point, as points a pixel apart would draw a wobble.
        .filter((_, at) => stroke.length < 3 || at % 2 === 0)
        .map(([x, y]) => [
          0.5 + ((x - signs[name].width / 2) * unit * height) / width,
          middle + (y - 50) * unit,
        ]),
    );
  }
}

/** Adds the note `file` to the vault, with `text` in it. */
export async function writeNote(file: string, text: string): Promise<void> {
  await browser.executeObsidian(
    async ({ app }, path, content) => {
      await app.vault.create(path, content);
    },
    file,
    text,
  );
}

/** Names the ink in the open editor. */
export async function nameInk(name: string): Promise<void> {
  await browser.$(".inkline-editor .inkline-name").setValue(name);
  await browser.keys(["Enter"]);
}

/** Folds both sidebars away. */
export async function collapseSidebars(): Promise<void> {
  await browser.executeObsidian(({ app }) => {
    app.workspace.leftSplit.collapse();
    app.workspace.rightSplit.collapse();
  });
}

/** Hides the status bar, which covers the end of the library. */
export async function hideStatusBar(): Promise<void> {
  await browser.execute(() => {
    document
      .querySelector<HTMLElement>(".status-bar")
      ?.style.setProperty("visibility", "hidden");
  });
}

/** Opens Uses on the card of the sign `name`. */
export async function showUses(name: SignName): Promise<void> {
  const card = browser.$(cardOf(name));
  await card.$(".inkline-library-uses").waitForClickable();
  await card.$(".inkline-library-uses").click();
  await card.$(".inkline-library-notes").waitForExist();
}

/** What finds the library's card of the sign `name`. */
export function cardOf(name: SignName): string {
  return `.inkline-library-symbol[data-inkline-path="${inkOf(name)}"]`;
}
