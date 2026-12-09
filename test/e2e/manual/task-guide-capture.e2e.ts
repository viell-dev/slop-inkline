// Makes the guide's drawing and tracing screenshots from a synthetic vault.
// Run separately from the end-to-end suite, as CONTRIBUTING.md describes.

import { browser } from "@wdio/globals";
import { loadModules } from "../support/browser.ts";
import {
  draw,
  openAtMarker,
  startOver,
  waitForEditor,
  waitForStatus,
} from "../support/editor.ts";
import { boxOf } from "../support/pointer.ts";
import { setWindowSize } from "../support/room.ts";
import { saveClip } from "../support/screenshots.ts";
import { framesDrawn } from "../support/waits.ts";

async function nameInk(name: string) {
  await browser.$(".inkline-editor .inkline-name").setValue(name);
  await browser.keys(["Enter"]);
}

async function crop(name: string, selector: string, above?: string) {
  await browser.action("pointer").move({ x: 4, y: 680 }).perform();
  await framesDrawn();
  const box = await boxOf(selector);
  const y = Math.ceil(box.top);
  const x = Math.ceil(box.left);
  const bottom =
    above === undefined ? box.bottom : (await boxOf(above)).bottom + 8;
  await saveClip(name, {
    x,
    y,
    width: Math.floor(box.right) - x,
    height: Math.floor(bottom) - y,
  });
}

describe("Synthetic user guide pictures", function () {
  it("captures drawing in both editors and a preview of Make ink", async function () {
    this.timeout(120_000);
    await startOver();
    await loadModules();
    await setWindowSize({ width: 800, height: 720 });
    await browser.executeObsidian(async ({ app }) => {
      app.workspace.leftSplit.collapse();
      app.workspace.rightSplit.collapse();
      const change: unknown = Reflect.get(app, "changeTheme");
      if (typeof change === "function")
        Reflect.apply(change, app, ["moonstone"]);
      await app.vault.create(
        "Field notes.md",
        "## Symbols on the gate\n\nThe door is marked with HERE\n\nThe second mark is a crescent.\n",
      );
    });
    await openAtMarker("Field notes.md", "HERE");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await draw([
      [0.44, 0.76],
      [0.44, 0.35],
      [0.46, 0.4],
      [0.48, 0.35],
      [0.5, 0.4],
      [0.52, 0.35],
      [0.54, 0.4],
      [0.56, 0.35],
      [0.56, 0.76],
    ]);
    await draw([
      [0.45, 0.57],
      [0.49, 0.57],
      [0.54, 0.57],
    ]);
    await nameInk("tower");
    await crop("guide-quick-editor", ".modal.inkline-editor");
    await browser.keys(["Control", "Enter"]);
    await browser.$(".inkline-editor").waitForExist({ reverse: true });

    await browser.executeObsidian(({ app }) => {
      const leaf = app.workspace.getLeaf("split", "vertical");
      app.workspace.setActiveLeaf(leaf, { focus: true });
    });
    await browser.executeObsidianCommand("inkline:create-symbol");
    await waitForEditor();
    const arc = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      from: number,
      to: number,
    ) =>
      Array.from({ length: 19 }, (_, i) => {
        const angle = from + (to - from) * (i / 18);
        return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)] as const;
      });
    await draw([
      ...arc(0.52, 0.54, 0.12, 0.23, -Math.PI / 3, (-Math.PI * 5) / 3),
      ...arc(0.56, 0.54, 0.09, 0.19, Math.PI / 2, (Math.PI * 3) / 2),
    ]);
    await nameInk("moon");
    await browser.keys(["Control", "Enter"]);
    await waitForStatus("Saved");
    await browser.$(".notice").waitForExist({ reverse: true });
    await crop(
      "guide-full-editor",
      ".workspace-split.mod-root",
      ".inkline-tools",
    );

    await browser.executeObsidian(({ app }) => {
      for (const leaf of app.workspace.getLeavesOfType("inkline-ink-editor"))
        leaf.detach();
    });
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await browser.$('[data-inkline-button="trace"]').click();
    await browser.execute(async () => {
      await window.inklineTest.pictures.copyPicture(224, 138, "#f5e7cc", [
        { x: 52, y: 22, width: 12, height: 91, colour: "#433932" },
        { x: 152, y: 22, width: 12, height: 91, colour: "#433932" },
        { x: 52, y: 22, width: 112, height: 12, colour: "#433932" },
        { x: 52, y: 58, width: 112, height: 12, colour: "#433932" },
        { x: 103, y: 58, width: 12, height: 55, colour: "#433932" },
      ]);
    });
    await browser.keys(["Control", "v"]);
    await waitForStatus("Tracing over the picture");
    await nameInk("gate");
    await browser.$('[data-inkline-button="ink"]').click();
    await browser.$('[data-inkline-button="apply"]').waitForDisplayed();
    await crop("guide-make-ink", ".modal.inkline-editor");
  });
});
