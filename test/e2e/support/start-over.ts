// The state every end-to-end test starts from, whatever the one before it left.

import { browser } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";
import { stalledAfter } from "../../../src/notes/file-writes.ts";
import { recordRenames, topButton } from "./dialogs.ts";
import { freeStorage, undoStubs } from "./faults.ts";

/** How many modals are open, and whether the topmost has a Discard button. */
interface ModalState {
  readonly count: number;
  readonly discard: boolean;
}

/** The longest {@link startOver} waits after acting on a modal. */
const modalPause = 300;

/**
 * Waits after {@link startOver} acted on the modals as they were `before`,
 * in the window the test is in, and gives them as they then are: `longest`
 * ms, or less once what it acts on next is there, a modal fewer, or a
 * Discard button on top that was not, once that modal's opening animations
 * have finished. Any other change, such as a modal more without one, waits
 * the whole time, as a modal that is still being built might. With no
 * `before`, it only reads them.
 */
async function waitForModalChange(
  before?: ModalState,
  longest = 0,
): Promise<ModalState> {
  return browser.execute(
    async (was, wait) => {
      const until = performance.now() + wait;
      const left = () => until - performance.now();
      const pause = (ms: number) =>
        new Promise((resolve) => window.setTimeout(resolve, ms));
      for (;;) {
        const containers = document.querySelectorAll(".modal-container");
        const top = Array.from(containers).at(-1);
        const now = {
          count: containers.length,
          discard:
            top !== undefined &&
            Array.from(top.querySelectorAll("button")).some(
              (button) => button.textContent.trim() === "Discard",
            ),
        };
        if (was === null || left() <= 0 || now.count < was.count) return now;
        if (top !== undefined && now.discard && !was.discard) {
          const opening = top
            .getAnimations({ subtree: true })
            .filter(
              (animation) =>
                animation.playState !== "finished" &&
                animation.effect?.getComputedTiming().endTime !== Infinity,
            );
          if (opening.length === 0) return now;
          await Promise.race([
            Promise.allSettled(opening.map((animation) => animation.finished)),
            pause(left()),
          ]);
          // Read again: the animations can end with the modal changed.
          continue;
        }
        await pause(Math.min(10, left()));
      }
    },
    before ?? null,
    longest,
  );
}

/**
 * Closes every modal, discarding unsaved drawings, and every note, then
 * restores the vault and clears drafts, and gives the plugin back the users'
 * wait before a save or a rename is said to wait, which a test can shorten
 * with `setStalledAfter()` in support/stalls.ts, so that each test starts
 * from the same state. It first takes away what a test held or replaced,
 * with {@link undoStubs}, which it gives `options`, and resets nothing if
 * that fails. Last, it starts the test's record of renames, which
 * `waitForTop()` in support/dialogs.ts reports from.
 */
export async function startOver(
  options: Parameters<typeof undoStubs>[0] = {},
): Promise<void> {
  await undoStubs(options);
  let modals: ModalState | undefined;
  await browser.waitUntil(
    async () => {
      const before = modals ?? (await waitForModalChange());
      modals = undefined;
      if (before.count === 0) return true;
      const discard = await topButton("Discard");
      if (discard !== undefined) await discard.click();
      else await browser.keys(["Escape"]);
      modals = await waitForModalChange(before, modalPause);
      return false;
    },
    { interval: 1, timeoutMsg: "modals stayed open" },
  );
  await browser.executeObsidian(async ({ app, obsidian, plugins }, usual) => {
    // Only a loaded plugin has a wait; the next load starts from the users'.
    if ("inkline" in plugins) plugins.inkline.stalledAfter = usual;
    // A note's tab saves what it holds when it closes, without waiting, so
    // that save could land after the vault is reset below. So every note is
    // saved first, and the reset waits for each save under way and the one
    // it queues: save() returns at once while another runs. Obsidian keeps
    // that state in the view's private `saving` and `saveAgain`.
    const views: object[] = [];
    for (const leaf of app.workspace.getLeavesOfType("markdown")) {
      if (leaf.view instanceof obsidian.MarkdownView) views.push(leaf.view);
    }
    const settled = async (): Promise<void> => {
      const busy = () =>
        views.some(
          (view) =>
            Reflect.get(view, "saving") === true ||
            Reflect.get(view, "saveAgain") === true,
        );
      const until = Date.now() + 15_000;
      while (busy()) {
        if (Date.now() > until) throw new Error("a note is still saving");
        await new Promise((resolve) => window.setTimeout(resolve, 20));
      }
    };
    for (const leaf of app.workspace.getLeavesOfType("markdown")) {
      if (leaf.view instanceof obsidian.MarkdownView) await leaf.view.save();
    }
    await settled();
    // Detaching while iterating would skip leaves, so collect them first:
    // the main window's, and every one in a popout window. Iterating stops at
    // a callback that returns a truthy value, so this one returns nothing.
    const leaves: { detach(): void }[] = [];
    app.workspace.iterateRootLeaves((leaf) => {
      leaves.push(leaf);
    });
    for (const type of ["markdown", "inkline-ink-editor"]) {
      for (const leaf of app.workspace.getLeavesOfType(type)) {
        if (leaf.view.containerEl.doc !== document) leaves.push(leaf);
      }
    }
    for (const leaf of leaves) leaf.detach();
    // Closing saves too.
    await settled();
    for (let index = window.localStorage.length - 1; index >= 0; index--) {
      const key = window.localStorage.key(index);
      if (key?.includes("inkline-draft") === true) {
        window.localStorage.removeItem(key);
      }
    }
  }, stalledAfter);
  await freeStorage();
  await obsidianPage.resetVault();
  // A notice outlives the test that raised it, as Obsidian's "Updated 1 link
  // in 1 file." after a rename does, and stands over the top right of the
  // window for seconds, over the library's buttons. WebdriverIO 9 sent a
  // click it intercepted again, up to three times; WebdriverIO 10 does not.
  // So each test starts with no notice of the one before.
  await browser.execute(() => {
    for (const notice of document.querySelectorAll(".notice")) {
      notice.remove();
    }
  });
  await recordRenames();
}
