// Choosing an ink with Tab in the three lists that find one (#657): the insert
// trigger's list, Insert existing ink, and Copy from. Also checks that Tab
// still indents in a note when no list is open, and that Shift+Tab does not
// choose. All names and drawings are synthetic.

import { browser, expect } from "@wdio/globals";
import { loadModules } from "../support/browser.ts";
import { nameField, waitClosed } from "../support/editing.ts";
import { waitForEditor, waitForStatus } from "../support/editor.ts";
import { type, waitForNote } from "../support/insertion.ts";
import { noteText, openAtMarker } from "../support/notes.ts";
import { saveClip } from "../support/screenshots.ts";
import { startOver } from "../support/start-over.ts";
import { createSymbol } from "../support/vault-files.ts";

/** Names of the ink rows in the open suggestion list or prompt, top first. */
async function listNames(): Promise<string[]> {
  return browser.execute(() =>
    Array.from(
      activeDocument.querySelectorAll(
        ".suggestion-item:not(.inkline-suggestion-offer) .inkline-suggestion-name",
      ),
    ).map((el) => el.textContent),
  );
}

/** Waits for the open list to show at least `count` ink rows, returning names. */
async function waitForListCount(count: number): Promise<string[]> {
  let names: string[] = [];
  await browser.waitUntil(async () => {
    names = await listNames();
    return names.length >= count;
  });
  return names;
}

describe("Tab chooses the highlighted ink in the lists", function () {
  before(async function () {
    await loadModules();
  });

  beforeEach(async function () {
    await startOver();
    await createSymbol("arch.ink.png");
    await createSymbol("tower.ink.png");
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.create("Tab.md", "The door reads HERE.\n");
    });
  });

  it("inserts the highlighted ink from the insert trigger's list and opens a new ink offer", async function () {
    await openAtMarker("Tab.md", "HERE");
    await type(";;");
    const names = await waitForListCount(2);
    const second = names[1];
    if (second === undefined) throw new Error("expected two inks");

    // The instructions at the foot mention Tab beside Enter.
    const foot = await browser.$(".suggestion-container .prompt-instructions");
    expect(await foot.getText()).toContain("↵ or ⇥");
    const box = await browser.execute(() => {
      const el = activeDocument.querySelector(".suggestion-container");
      if (el === null) throw new Error("no suggestion container");
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x, y, width, height };
    });
    await saveClip("tab-confirm-trigger", box);

    // Shift+Tab does not insert the highlighted ink.
    await browser.keys(["Shift", "Tab"]);
    expect(await browser.$(".suggestion-container").isExisting()).toBe(true);
    expect(await noteText()).toBe("The door reads ;;.\n");

    // Move to the second row and press Tab to insert it.
    await browser.keys(["ArrowDown", "Tab"]);
    await waitForNote(`The door reads ![[${second}.ink.png]].\n`);
    expect(await browser.$(".suggestion-container").isExisting()).toBe(false);

    // Tab also chooses the offer to draw a new ink when no ink matches.
    await type(" ;;moon");
    // The offer shows as soon as no ink matches, which can be partway through
    // the typing; wait until it names the whole text, as a person would read
    // it before choosing.
    // The list renders its rows afresh as the text changes, so each check
    // looks the offer up again.
    await browser.waitUntil(
      async () =>
        (await browser.execute(
          () =>
            activeDocument.querySelector(
              ".suggestion-item.inkline-suggestion-offer bdi",
            )?.textContent,
        )) === "moon",
    );
    await browser.keys(["Tab"]);
    await waitForEditor();
    expect((await nameField()).value).toBe("moon");
    await browser.keys(["Escape"]);
    await waitClosed();
  });

  it("still indents in a note when no list is open", async function () {
    await browser.executeObsidian(async ({ app }) => {
      const file = await app.vault.create("Indent.md", "line\n");
      const leaf = app.workspace.getLeaf(false);
      await leaf.openFile(file, { state: { mode: "source", source: false } });
    });
    await browser.executeObsidian(({ app, obsidian }) => {
      const view = app.workspace.getActiveViewOfType(obsidian.MarkdownView);
      if (view === null) throw new Error("no Markdown view");
      view.editor.setCursor({ line: 0, ch: 0 });
      view.editor.focus();
    });
    await browser.keys(["Tab"]);
    await waitForNote("\tline\n");

    // After dismissing Inkline's list with Esc, Tab indents again.
    await browser.executeObsidian(({ app, obsidian }) => {
      const view = app.workspace.getActiveViewOfType(obsidian.MarkdownView);
      if (view === null) throw new Error("no Markdown view");
      view.editor.setValue("second\n");
      view.editor.setCursor({ line: 0, ch: 6 });
      view.editor.focus();
    });
    await type(" ;;ar");
    await waitForListCount(1);
    await browser.keys(["Escape"]);
    await browser.$(".suggestion-container").waitForExist({ reverse: true });
    await browser.executeObsidian(({ app, obsidian }) => {
      const view = app.workspace.getActiveViewOfType(obsidian.MarkdownView);
      if (view === null) throw new Error("no Markdown view");
      view.editor.setCursor({ line: 0, ch: 0 });
      view.editor.focus();
    });
    await browser.keys(["Tab"]);
    await waitForNote("\tsecond ;;ar\n");
  });

  it("inserts the highlighted ink in Insert existing ink", async function () {
    await openAtMarker("Tab.md", "HERE");
    await browser.executeObsidianCommand("inkline:insert-existing-symbol");
    await browser.$(".prompt-input").waitForDisplayed();
    const names = await waitForListCount(2);
    const second = names[1];
    if (second === undefined) throw new Error("expected two inks");

    // Insert existing ink has no key instructions at its foot.
    expect(await browser.$(".prompt .prompt-instructions").isExisting()).toBe(
      false,
    );

    // Shift+Tab does not choose.
    await browser.keys(["Shift", "Tab"]);
    expect(await browser.$(".prompt").isExisting()).toBe(true);
    expect(await noteText()).toBe("The door reads .\n");

    await browser.$(".prompt-input").click();
    await browser.keys(["ArrowDown", "Tab"]);
    await waitForNote(`The door reads ![[${second}.ink.png]].\n`);
    expect(await browser.$(".prompt").isExisting()).toBe(false);
  });

  it("chooses the highlighted ink in Copy from", async function () {
    await openAtMarker("Tab.md", "HERE");
    await browser.executeObsidianCommand("inkline:insert-symbol");
    await waitForEditor();
    await browser.$('[data-inkline-button="copy"]').click();
    await browser.$(".prompt-input").waitForDisplayed();
    const names = await waitForListCount(2);
    const second = names[1];
    if (second === undefined) throw new Error("expected two inks");

    // Copy from has no key instructions at its foot.
    expect(await browser.$(".prompt .prompt-instructions").isExisting()).toBe(
      false,
    );

    // Shift+Tab does not choose.
    await browser.keys(["Shift", "Tab"]);
    expect(await browser.$(".prompt").isExisting()).toBe(true);

    await browser.$(".prompt-input").click();
    await browser.keys(["ArrowDown", "Tab"]);
    await waitForStatus(`Started from a copy of ${second}`);
    expect(await browser.$(".prompt").isExisting()).toBe(false);
  });

  it("leaves Obsidian's own link suggestion list unchanged", async function () {
    await browser.executeObsidian(async ({ app }) => {
      await app.vault.create("TargetNote.md", "hello\n");
    });
    await openAtMarker("Tab.md", "HERE");
    await type("[[Target");
    // The keys can still be arriving when typing returns: wait for the whole
    // text before choosing.
    await waitForNote("The door reads [[Target.\n");
    // Obsidian's list can hold more than one row here, depending on the vault,
    // and lags the typing: wait until the highlighted row is the new note's
    // and its bold letters show the whole query, so Tab completes all of it.
    await browser.waitUntil(
      async () =>
        await browser.execute(() => {
          const row = activeDocument.querySelector(
            ".suggestion-container .suggestion-item.is-selected",
          );
          if (row === null) return false;
          const bold = [...row.querySelectorAll(".suggestion-highlight")]
            .map((part) => part.textContent)
            .join("");
          return row.textContent.includes("TargetNote") && bold === "Target";
        }),
    );
    await browser.keys(["Tab"]);
    // Obsidian's link suggester, not Inkline, handles Tab here: it completes
    // the target. Whether its list then stays open for a heading, block, or
    // alias is Obsidian's own behavior, which differs between runs, so this
    // checks only the completed link.
    await waitForNote("The door reads [[TargetNote]].\n");
    if (await browser.$(".suggestion-container").isExisting()) {
      await browser.keys(["Escape"]);
      await browser.$(".suggestion-container").waitForExist({ reverse: true });
    }
  });
});
