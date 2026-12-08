// How the library's cards look and wait, in real Obsidian: what a card says
// under its first line, its readings, translations, and the notes that use
// it, as one list under a divider, at the size of Details' labels; a card in
// Details, whose first line stays above the form that takes their place; the
// buttons that wait while one card is in Details; and Details' fields, which
// fit their text on every Obsidian tested, with field-sizing or without it, in
// the window the library is moved to as well. library-cards.e2e.ts tests the
// first line itself.
// It also makes the guide's pictures of the library, in both themes, as
// CONTRIBUTING.md says. Every symbol and note is synthetic.

import { browser, expect } from "@wdio/globals";
import { Key } from "webdriverio";
import { loadModules } from "../support/browser.ts";
import { openAtMarker, startOver } from "../support/editor.ts";
import { saveClip, saveScreenshot } from "../support/screenshots.ts";
import { symbolWith, type Fields } from "../support/symbol-text.ts";
import { framesDrawn } from "../support/waits.ts";

/** A box's top and bottom, in pixels. */
interface Edges {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

/** A card of the library, as laid out. */
interface RowLayout {
  readonly path: string | null;
  readonly row: Edges;
  /** The bottom of the line with the symbol and its buttons. */
  readonly line: number;
  /** The width of the card's border. */
  readonly border: number;
  readonly values: Edges | null;
  readonly notes: Edges | null;
}

/**
 * The space Obsidian's `--size-4-2` gives, in pixels: inside a card, between
 * cards, and on either side of the divider under a card's first line.
 */
const gap = 8;

/**
 * The symbols the guide's pictures show: one with nothing to say, which no
 * note uses, ones with readings and translations or only a translation, and
 * ones whose notes are listed, under what they say and alone.
 */
const symbols: readonly (Fields & { file: string; strokes: number[] })[] = [
  { file: "arch.ink.png", strokes: [200, 900] },
  {
    file: "gate.ink.png",
    strokes: [150, 550, 950],
    reading: ["TA", "DA"],
    translation: ["door", "gate"],
  },
  {
    file: "sun.ink.png",
    strokes: [600],
    reading: ["HI", "SO", "TE", "NA"],
    translation: ["sun", "day"],
  },
  { file: "tower.ink.png", strokes: [100, 400, 700], translation: ["tower"] },
  { file: "water.ink.png", strokes: [300, 1000] },
];

/** The notes that use them, and what each holds. */
const notes = {
  "Inscription.md": "Signs: ![[gate.ink.png]]![[sun.ink.png]]\n",
  "Notebook.md":
    "The recurring sign: ![[gate.ink.png]] by ![[water.ink.png]]\n\nHERE\n",
} as const;

/** Makes the symbols and notes, and waits for Obsidian to index the links. */
async function makeVault(): Promise<void> {
  for (const { file, strokes, ...fields } of symbols) {
    await symbolWith(file, fields, strokes);
  }
  await browser.executeObsidian(async ({ app }, wanted) => {
    for (const [path, text] of Object.entries(wanted)) {
      await app.vault.create(path, text);
    }
  }, notes);
  await browser.waitUntil(async () =>
    browser.executeObsidian(({ app }) => {
      const links = app.metadataCache.resolvedLinks;
      return (
        (links["Inscription.md"]?.["sun.ink.png"] ?? 0) > 0 &&
        (links["Notebook.md"]?.["water.ink.png"] ?? 0) > 0 &&
        (links["Notebook.md"]?.["gate.ink.png"] ?? 0) > 0 &&
        (links["Inscription.md"]?.["gate.ink.png"] ?? 0) > 0
      );
    }),
  );
}

async function useTheme(theme: "moonstone" | "obsidian"): Promise<void> {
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

/** Sets the right sidebar's width, as dragging its edge does. */
async function setSidebar(width: number): Promise<void> {
  await browser.executeObsidian(({ app }, size) => {
    const sidebar = app.workspace.rightSplit;
    const setSize: unknown = Reflect.get(sidebar, "setSize");
    if (typeof setSize !== "function") throw new Error("no sidebar size");
    Reflect.apply(setSize, sidebar, [size]);
  }, width);
}

/** The selector of the library's row for `file`. */
function rowOf(file: string): string {
  return `.inkline-library-symbol[data-inkline-path="${file}"]`;
}

const form = () => browser.$(".inkline-library-edit-form");
const quickEditNameField = () => form().$("input");
const formButton = (text: "Save" | "Cancel") => form().$(`button=${text}`);

/** A text area of Details. */
function quickEditArea(
  field: "reading" | "translation",
): ReturnType<typeof browser.$> {
  return form().$(`textarea[data-inkline-field="${field}"]`);
}

/** Opens the library, with its rows' values read and both lists of uses open. */
async function showLibraryWithUses(): Promise<void> {
  await browser.executeObsidianCommand("inkline:show-library");
  await browser.$(".inkline-library-list").waitForExist();
  await browser.waitUntil(async () =>
    browser.execute(
      () =>
        document.querySelectorAll(
          ".inkline-library-symbol .inkline-library-values",
        ).length === 3,
    ),
  );
  for (const file of ["gate.ink.png", "water.ink.png"]) {
    const uses = browser.$(rowOf(file)).$(".inkline-library-uses");
    await uses.waitForEnabled();
    await uses.click();
    await browser
      .$(rowOf(file))
      .$(".inkline-library-notes")
      .waitForExist({ timeoutMsg: `${file}'s uses did not open` });
  }
}

/** Opens Details on `file`'s row, once its fields have read the file. */
async function quickEdit(file: string): Promise<void> {
  await browser.$(rowOf(file)).$(".inkline-library-edit").click();
  await formButton("Save").waitForEnabled();
}

async function waitForClosed(): Promise<void> {
  await form().waitForExist({ reverse: true });
}

/** Each row's boxes, top to bottom. */
async function layout(): Promise<RowLayout[]> {
  return browser.execute(() =>
    Array.from(document.querySelectorAll(".inkline-library-symbol")).map(
      (row) => {
        const box = (element: Element | null) => {
          if (element === null) return null;
          const { top, bottom, left, right } = element.getBoundingClientRect();
          return { top, bottom, left, right };
        };
        const whole = box(row);
        const head = box(row.querySelector(".inkline-library-head"));
        if (whole === null || head === null) throw new Error("no card");
        return {
          path: row.getAttribute("data-inkline-path"),
          row: whole,
          line: head.bottom,
          border: Number.parseFloat(getComputedStyle(row).borderTopWidth),
          values: box(row.querySelector(".inkline-library-values")),
          notes: box(row.querySelector(".inkline-library-notes")),
        };
      },
    ),
  );
}

/** A row in Details, as laid out, and the row after it. */
async function editLayout(file: string) {
  return browser.execute((path) => {
    const row = document.querySelector(
      `.inkline-library-symbol[data-inkline-path="${path}"]`,
    );
    if (row === null) throw new Error(`no row for ${path}`);
    const box = (element: Element | null): Edges => {
      if (element === null) throw new Error(`a part of ${path} is missing`);
      const { top, bottom, left, right } = element.getBoundingClientRect();
      return { top, bottom, left, right };
    };
    const part = (selector: string) => box(row.querySelector(selector));
    const next = row.nextElementSibling;
    return {
      row: box(row),
      head: part(".inkline-library-head"),
      form: part(".inkline-library-edit-form"),
      name: part(".inkline-library-edit-form input"),
      reading: part(
        '.inkline-library-edit-form textarea[data-inkline-field="reading"]',
      ),
      next: next === null ? null : box(next),
      /** What the row holds, by each part's first class. */
      parts: Array.from(row.children).map((child) => child.classList[0]),
      /** What shows under the buttons outside Details. */
      under: row.querySelectorAll(
        ".inkline-library-values, .inkline-library-notes",
      ).length,
      pictures: row.querySelectorAll(".inkline-library-edit-form img").length,
      uses:
        row
          .querySelector('[data-inkline-role="uses"]')
          ?.getAttribute("aria-expanded") ?? null,
    };
  }, file);
}

/**
 * How a row's Details looks: its colours, how opaque its background is, out
 * of 255, as a canvas paints it, its shadow, and what it says it shows.
 */
async function editLook(file: string) {
  return browser.execute((path) => {
    const edit = document.querySelector(
      `.inkline-library-symbol[data-inkline-path="${path}"] [data-inkline-role="edit"]`,
    );
    if (edit === null) throw new Error(`no Details for ${path}`);
    const style = getComputedStyle(edit);
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("no canvas");
    context.fillStyle = style.backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return {
      expanded: edit.getAttribute("aria-expanded"),
      background: style.backgroundColor,
      opacity: context.getImageData(0, 0, 1, 1).data[3] ?? 0,
      color: style.color,
      shadow: style.boxShadow,
    };
  }, file);
}

/**
 * What has the focus, and how it shows: whether the browser shows its focus,
 * as it does for the keyboard, and the shadow Obsidian draws its ring with.
 */
async function focusRing() {
  return browser.execute(() => {
    const active = document.activeElement;
    if (active === null) throw new Error("nothing has the focus");
    return {
      role: active.getAttribute("data-inkline-role"),
      path:
        active
          .closest("[data-inkline-path]")
          ?.getAttribute("data-inkline-path") ?? null,
      text: active.tagName === "BUTTON" ? active.textContent : null,
      expanded: active.getAttribute("aria-expanded"),
      visible: active.matches(":focus-visible"),
      shadow: getComputedStyle(active).boxShadow,
    };
  });
}

/** A computed style's size and weight, as numbers. */
interface Type {
  readonly size: number;
  readonly weight: number;
}

/** How what a row says under it is set: sizes, weights, and where it starts. */
async function lettering() {
  return browser.execute(() => {
    const find = (selector: string): Element => {
      const found = document.querySelector(selector);
      if (found === null) throw new Error(`no ${selector}`);
      return found;
    };
    const type = (selector: string) => {
      const style = getComputedStyle(find(selector));
      return {
        size: Number.parseFloat(style.fontSize),
        weight: Number(style.fontWeight),
      };
    };
    const left = (selector: string) =>
      find(selector).getBoundingClientRect().left;
    const gate = '.inkline-library-symbol[data-inkline-path="gate.ink.png"]';
    const item = getComputedStyle(find(`${gate} .inkline-library-notes li`));
    return {
      label: type(`${gate} .inkline-values-label`),
      value: type(`${gate} .inkline-values bdi`),
      line: type(`${gate} .inkline-values`),
      usesLabel: type(`${gate} .inkline-library-notes-label`),
      usesText: find(`${gate} .inkline-library-notes-label`).textContent,
      item: {
        size: Number.parseFloat(item.fontSize),
        bullet: item.listStyleType,
        display: item.display,
      },
      note: type(`${gate} .inkline-library-note`),
      padding: getComputedStyle(find(`${gate} .inkline-library-values`))
        .paddingInlineStart,
      starts: {
        head: left(`${gate} .inkline-library-head`),
        values: left(`${gate} .inkline-library-values`),
        label: left(`${gate} .inkline-values-label`),
        uses: left(`${gate} .inkline-library-notes-label`),
        item: left(`${gate} .inkline-library-notes li`),
      },
    };
  });
}

/** The size of a Details field's label, which is the form's label size. */
async function formLabel(): Promise<Type> {
  return browser.execute(() => {
    const label = document.querySelector(
      ".inkline-library-edit-form .inkline-text-field > span",
    );
    if (label === null) throw new Error("no label");
    const style = getComputedStyle(label);
    return {
      size: Number.parseFloat(style.fontSize),
      weight: Number(style.fontWeight),
    };
  });
}

/** A row's buttons, as the page and a screen reader have them. */
interface ButtonState {
  readonly path: string | null;
  readonly role: string | null;
  readonly disabled: boolean;
  /** What its description says, from what `aria-describedby` points to. */
  readonly described: string | null;
}

/** Every button in every row, and Show more. */
async function buttons(): Promise<ButtonState[]> {
  return browser.execute(() =>
    Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        ".inkline-library-list button[data-inkline-role]",
      ),
    ).map((button) => {
      const id = button.getAttribute("aria-describedby");
      return {
        path:
          button
            .closest("[data-inkline-path]")
            ?.getAttribute("data-inkline-path") ?? null,
        role: button.getAttribute("data-inkline-role"),
        disabled: button.disabled,
        described:
          id === null ? null : (document.getElementById(id)?.textContent ?? ""),
      };
    }),
  );
}

/** What has the focus: its tag, and the row and role it has in one. */
async function focused() {
  return browser.execute(() => {
    const active = document.activeElement;
    return {
      tag: active?.tagName ?? null,
      inForm: active?.closest(".inkline-library-edit-form") !== null,
      path:
        active
          ?.closest("[data-inkline-path]")
          ?.getAttribute("data-inkline-path") ?? null,
      role: active?.getAttribute("data-inkline-role") ?? null,
    };
  });
}

/** A Details field's height and width, and what makes up a line of it. */
async function fieldBox(field: "reading" | "translation") {
  return browser.execute((wanted) => {
    const found = document.querySelector<HTMLTextAreaElement>(
      `.inkline-library-edit-form textarea[data-inkline-field="${wanted}"]`,
    );
    if (found === null) throw new Error(`no ${wanted} field`);
    const style = getComputedStyle(found);
    const sum = (a: string, b: string) =>
      Number.parseFloat(a) + Number.parseFloat(b);
    return {
      height: found.getBoundingClientRect().height,
      width: found.getBoundingClientRect().width,
      line: Number.parseFloat(style.lineHeight),
      edges:
        sum(style.paddingTop, style.paddingBottom) +
        sum(style.borderTopWidth, style.borderBottomWidth),
      scroll: found.scrollHeight,
      client: found.clientHeight,
      inline: found.style.height,
    };
  }, field);
}

/** The height a field of `lines` lines has, by its box. */
function linesHigh(
  box: { line: number; edges: number },
  lines: number,
): number {
  return lines * box.line + box.edges;
}

/** Types `lines` into `field`, in place of what it holds, a line each. */
async function typeLines(
  field: "reading" | "translation",
  lines: readonly string[],
): Promise<void> {
  await quickEditArea(field).click();
  await browser.keys([Key.Ctrl, "a"]);
  await browser.keys(["Backspace"]);
  for (const [index, line] of lines.entries()) {
    if (index > 0) await browser.keys(["Enter"]);
    if (line !== "") await browser.keys(Array.from(line));
  }
}

/**
 * Moves the library's tab to a new popout window, as dragging it out of the
 * window it is in does, from `main`, the main window, and switches to the new
 * window once the library's Details is there.
 */
async function moveLibraryToPopout(main: string): Promise<void> {
  await browser.switchToWindow(main);
  const before = await browser.getWindowHandles();
  await browser.executeObsidian(({ app }) => {
    const [leaf] = app.workspace.getLeavesOfType("inkline-library");
    if (leaf === undefined) throw new Error("no library");
    app.workspace.moveLeafToPopout(leaf);
  });
  let popout: string | undefined;
  await browser.waitUntil(async () => {
    const handles = await browser.getWindowHandles();
    popout = handles.find((handle) => !before.includes(handle));
    return popout !== undefined;
  });
  if (popout === undefined) throw new Error("no popout window");
  await browser.switchToWindow(popout);
  await form().waitForExist({ timeoutMsg: "Details did not move along" });
}

/**
 * Narrows the library's pane, in the window switched to, to `width` pixels,
 * as a split beside it would, and reads the reading field after six of that
 * window's own frames, which nothing here asks the main window to draw.
 */
async function narrowedReading(width: number) {
  await browser.execute(async (wanted) => {
    const pane = document.querySelector<HTMLElement>(
      '.workspace-leaf-content[data-type="inkline-library"] > .view-content',
    );
    if (pane === null) throw new Error("no library here");
    pane.style.width = `${String(wanted)}px`;
    for (let count = 0; count < 6; count++) {
      await new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => {
          resolve();
        });
      });
    }
  }, width);
  return fieldBox("reading");
}

/**
 * Moves the pointer out of the library and waits for any tooltip to go, so that
 * a picture of it shows no hover.
 */
async function pointerAway(): Promise<void> {
  const at = await browser.execute(() => {
    const pane = document.querySelector(".workspace-split.mod-root");
    if (pane === null) throw new Error("no main pane");
    const box = pane.getBoundingClientRect();
    return { x: Math.round(box.left + 40), y: Math.round(box.bottom - 40) };
  });
  await browser
    .action("pointer")
    .move({ origin: "viewport", ...at })
    .perform();
  await browser.$(".tooltip").waitForExist({ reverse: true });
}

/**
 * Saves a picture of the library, from its top to just under its last card,
 * or to its foot when the cards go further, for the guide. Obsidian's status
 * bar, which a long library reaches, is hidden meanwhile.
 */
async function pictureOfLibrary(name: string): Promise<void> {
  await pointerAway();
  const statusBar = (shown: boolean) =>
    browser.execute((visible) => {
      document
        .querySelector<HTMLElement>(".status-bar")
        ?.style.setProperty("visibility", visible ? "" : "hidden");
    }, shown);
  const clip = await browser.execute(() => {
    const leaf = document.querySelector(
      '.workspace-leaf-content[data-type="inkline-library"]',
    );
    const last = document.querySelector(".inkline-library-list > :last-child");
    if (leaf === null || last === null) throw new Error("no library");
    const whole = leaf.getBoundingClientRect();
    const bottom = Math.min(
      whole.bottom,
      last.getBoundingClientRect().bottom + 12,
    );
    return {
      x: Math.floor(whole.left),
      y: Math.floor(whole.top),
      width: Math.ceil(whole.width),
      height: Math.ceil(bottom - whole.top),
    };
  });
  await statusBar(false);
  try {
    await saveClip(name, clip);
  } finally {
    await statusBar(true);
  }
}

describe("The library's look", function () {
  before(async function () {
    await loadModules();
  });

  beforeEach(async function () {
    await startOver();
    await browser.executeObsidian(({ app }) => {
      app.workspace.detachLeavesOfType("inkline-library");
    });
    await useTheme("moonstone");
    // The default sidebar's width, which the guide's pictures show.
    await setSidebar(300);
    await makeVault();
  });

  afterEach(async function () {
    await useTheme("moonstone");
  });

  for (const [theme, name] of [
    ["moonstone", "light"],
    ["obsidian", "dark"],
  ] as const) {
    it(`lays out what a card says as one list under a divider, in the ${name} theme`, async function () {
      await useTheme(theme);
      await showLibraryWithUses();
      const rows = await layout();
      expect(rows.map(({ path }) => path)).toEqual(
        symbols.map(({ file }) => file),
      );
      const [arch, gate, sun, tower, water] = rows;
      if (
        arch === undefined ||
        gate === undefined ||
        sun === undefined ||
        tower === undefined ||
        water === undefined
      ) {
        throw new Error("a card is missing");
      }
      // The space inside a card, from its edge to what it holds.
      const inside = arch.border + gap;
      // A card with nothing under its first line ends with it, and the list
      // leaves its gap to the next.
      expect(arch.values).toBeNull();
      expect(arch.notes).toBeNull();
      expect(arch.row.bottom - arch.line).toBeCloseTo(inside, 0);
      expect(gate.row.top - arch.row.bottom).toBeCloseTo(gap, 0);
      // Readings and translations, then uses, as one list, which starts with
      // the divider under the first line.
      if (gate.values === null || gate.notes === null) {
        throw new Error("gate shows too little");
      }
      expect(gate.values.top - gate.line).toBeCloseTo(gap, 0);
      expect(gate.notes.top - gate.values.bottom).toBeCloseTo(0, 0);
      expect(sun.row.top - gate.notes.bottom).toBeCloseTo(inside + gap, 0);
      // Readings and translations alone, and a translation alone.
      for (const [row, next] of [
        [sun, tower],
        [tower, water],
      ] as const) {
        if (row.values === null)
          throw new Error(`no values in ${String(row.path)}`);
        expect(row.notes).toBeNull();
        expect(row.values.top - row.line).toBeCloseTo(gap, 0);
        expect(next.row.top - row.values.bottom).toBeCloseTo(inside + gap, 0);
      }
      // Uses alone.
      if (water.notes === null) throw new Error("water's uses are not open");
      expect(water.values).toBeNull();
      expect(water.notes.top - water.line).toBeCloseTo(gap, 0);
      expect(water.row.bottom - water.notes.bottom).toBeCloseTo(inside, 0);

      const set = await lettering();
      // From where the first line starts, with no padding of their own.
      expect(set.padding).toBe("0px");
      expect(set.starts.values).toBeCloseTo(set.starts.head, 0);
      expect(set.starts.label).toBeCloseTo(set.starts.head, 0);
      expect(set.starts.uses).toBeCloseTo(set.starts.head, 0);
      expect(set.starts.item).toBeGreaterThan(set.starts.uses);
      // Labels in bold; values and notes as they were.
      expect(set.label.weight).toBeGreaterThanOrEqual(700);
      expect(set.usesLabel.weight).toBeGreaterThanOrEqual(700);
      expect(set.usesText).toBe("Uses:");
      expect(set.value.weight).toBeLessThan(600);
      expect(set.note.weight).toBeLessThan(600);
      expect(set.item.bullet).toBe("disc");
      expect(set.item.display).toBe("list-item");
      await pictureOfLibrary(`library-cards-${name}`);

      const closed = await editLook("sun.ink.png");
      expect(closed.expanded).toBe("false");
      expect(closed.shadow).not.toBe("none");
      // Details' labels are the size all of it takes.
      await quickEdit("sun.ink.png");
      const label = await formLabel();
      for (const type of [
        set.label,
        set.value,
        set.line,
        set.usesLabel,
        set.note,
      ]) {
        expect(type.size).toBe(label.size);
      }
      expect(set.item.size).toBe(label.size);
      // The card's first line stays where it was, at its top, and the form
      // takes the place of what shows under it, as that sits: under the
      // divider, across the card.
      const editing = await editLayout("sun.ink.png");
      expect(editing.parts).toEqual([
        "inkline-library-head",
        "inkline-library-edit-form",
      ]);
      expect(editing.under).toBe(0);
      expect(editing.row.top).toBeCloseTo(sun.row.top, 0);
      expect(editing.head.bottom).toBeCloseTo(sun.line, 0);
      expect(editing.form.top - editing.head.bottom).toBeCloseTo(gap, 0);
      expect(editing.row.bottom - editing.form.bottom).toBeCloseTo(inside, 0);
      if (editing.next === null) throw new Error("no card after sun");
      expect(editing.next.top - editing.form.bottom).toBeCloseTo(
        inside + gap,
        0,
      );
      expect(editing.form.left).toBeCloseTo(editing.head.left, 0);
      expect(editing.form.right).toBeCloseTo(editing.head.right, 0);
      // The row's picture and name say which symbol it is for, so the name's
      // field has no picture of its own, and is as wide as the others.
      expect(editing.pictures).toBe(0);
      expect(editing.name.left).toBeCloseTo(editing.reading.left, 0);
      expect(editing.name.right).toBeCloseTo(editing.reading.right, 0);
      // Its Details is pressed, and its Uses waits, with its list closed.
      expect(editing.uses).toBe("false");
      await pointerAway();
      // Flat and tinted where the others stand out, in another colour.
      const pressed = await editLook("sun.ink.png");
      expect(pressed.expanded).toBe("true");
      expect(pressed.shadow).toBe("none");
      expect(pressed.opacity).toBeGreaterThan(0);
      expect(pressed.background).not.toBe(closed.background);
      expect(pressed.color).not.toBe(closed.color);
      // Its readings fit their four lines, and the rows that wait say so.
      const reading = await fieldBox("reading");
      expect(reading.height).toBeCloseTo(linesHigh(reading, 4), 0);
      const disabled = (await buttons()).filter((button) => button.disabled);
      expect(
        disabled.map(({ path, role }) => `${String(path)} ${String(role)}`),
      ).toEqual([
        "arch.ink.png uses",
        "arch.ink.png edit",
        "gate.ink.png uses",
        "gate.ink.png edit",
        "sun.ink.png uses",
        "tower.ink.png uses",
        "tower.ink.png edit",
        "water.ink.png uses",
        "water.ink.png edit",
      ]);
      await pictureOfLibrary(`library-details-${name}`);
      // Reached by the keyboard, back from the name, the pressed Details
      // shows Obsidian's focus ring, the one a focused Cancel has.
      await browser.keys(["Shift", "Tab"]);
      const pressedRing = await focusRing();
      for (let step = 0; step < 5; step++) await browser.keys(["Tab"]);
      const cancelRing = await focusRing();
      expect(pressedRing).toMatchObject({
        role: "edit",
        path: "sun.ink.png",
        expanded: "true",
        visible: true,
      });
      expect(cancelRing).toMatchObject({ text: "Cancel", visible: true });
      expect(cancelRing.shadow).not.toBe("none");
      expect(pressedRing.shadow).toBe(cancelRing.shadow);
      await formButton("Cancel").click();
      await waitForClosed();
    });
  }

  it("disables the other rows' Uses and Details while one Details is open, and gives them back", async function () {
    await openAtMarker("Notebook.md", "HERE");
    await showLibraryWithUses();
    const before = await buttons();
    await quickEdit("sun.ink.png");
    const note = "Save or cancel Details to use this.";
    const during = await buttons();
    // A button disabled already, as Uses with no notes is, stays as it was.
    // The edited row's buttons stay too: its Uses waits as the others do, and
    // its Details, which closes it, works.
    expect(during).toEqual(
      before.map((button) =>
        button.role === "insert" ||
        button.disabled ||
        (button.path === "sun.ink.png" && button.role === "edit")
          ? button
          : { ...button, disabled: true, described: note },
      ),
    );
    // A screen reader still hears what each is, and that it is unavailable.
    const gateUses = browser
      .$(rowOf("gate.ink.png"))
      .$(".inkline-library-uses");
    const towerEdit = browser
      .$(rowOf("tower.ink.png"))
      .$(".inkline-library-edit");
    expect(await gateUses.getComputedRole()).toBe("button");
    expect(await gateUses.getComputedLabel()).toBe("Uses (2)");
    expect(await gateUses.getAttribute("aria-expanded")).toBe("true");
    expect(await towerEdit.getComputedLabel()).toBe(
      "Details: edit the name, readings, and translations of tower",
    );
    // Clicks on them do nothing, and leave the focus in the form, as does one
    // on the edited row's own Uses.
    await quickEditNameField().click();
    await gateUses.click();
    await towerEdit.click();
    await browser.$(rowOf("sun.ink.png")).$(".inkline-library-uses").click();
    await browser.pause(200);
    expect(await browser.$$(".inkline-library-edit-form").length).toBe(1);
    expect(await quickEditNameField().getValue()).toBe("sun");
    expect(await focused()).toMatchObject({
      tag: "INPUT",
      inForm: true,
      path: "sun.ink.png",
    });
    // The notes listed still open, and a symbol still inserts, the edited
    // row's too.
    expect(
      await browser.$(rowOf("gate.ink.png")).$$(".inkline-library-note").length,
    ).toBe(2);
    for (const file of ["tower.ink.png", "sun.ink.png"]) {
      await browser.$(rowOf(file)).$(".inkline-library-insert").click();
    }
    await browser.waitUntil(async () =>
      browser.executeObsidian(({ app, obsidian }) => {
        const view = app.workspace
          .getLeavesOfType("markdown")
          .map((leaf) => leaf.view)
          .find(
            (found) =>
              found instanceof obsidian.MarkdownView &&
              found.file?.path === "Notebook.md",
          );
        return (
          view instanceof obsidian.MarkdownView &&
          view.editor.getValue().includes("![[tower.ink.png]]![[sun.ink.png]]")
        );
      }),
    );
    await formButton("Cancel").click();
    await waitForClosed();
    // Given back as the form closes, with no click kept for later: gate's
    // uses stay open, and tower's, which it now has, can open.
    await browser.waitUntil(
      async () =>
        (await browser
          .$(rowOf("tower.ink.png"))
          .$(".inkline-library-uses")
          .getText()) === "Uses (1)",
    );
    await browser.pause(400);
    const after = await buttons();
    expect(after.filter((button) => button.described !== null)).toEqual([]);
    expect(
      after
        .filter((button) => button.disabled)
        .map(({ path, role }) => `${String(path)} ${String(role)}`),
    ).toEqual(["arch.ink.png uses"]);
    // Found again: closing the form drew the list anew, gate's row with it.
    expect(
      await browser
        .$(rowOf("gate.ink.png"))
        .$(".inkline-library-uses")
        .getAttribute("aria-expanded"),
    ).toBe("true");
    expect(
      await browser.$(rowOf("gate.ink.png")).$$(".inkline-library-note").length,
    ).toBe(2);
    expect(await focused()).toMatchObject({
      path: "sun.ink.png",
      role: "edit",
    });
    await saveScreenshot("library-buttons-given-back");
  });

  it("disables Show more while Details is open, which draws its rows only after", async function () {
    await browser.executeObsidian(async ({ app }) => {
      const { canvas } = window.inklineTest;
      const { bytes } = await canvas.saveInk({ strokes: [] }, undefined, []);
      for (let at = 0; at < 100; at++) {
        await app.vault.createBinary(
          `row ${String(at).padStart(3, "0")}.ink.png`,
          bytes.slice().buffer,
        );
      }
    });
    await browser.executeObsidianCommand("inkline:show-library");
    const more = browser.$(".inkline-library-more");
    await more.waitForExist();
    await quickEdit("arch.ink.png");
    expect(await more.getProperty("disabled")).toBe(true);
    expect((await buttons()).find(({ role }) => role === "more")).toMatchObject(
      {
        described: "Save or cancel Details to use this.",
      },
    );
    await more.click();
    await formButton("Cancel").click();
    await waitForClosed();
    // Closing redraws the list, Show more with it, which takes a moment on a
    // busy host: wait for the new button, then give a click held from
    // Details time to show more rows, which it must not.
    await browser.waitUntil(
      async () =>
        await browser.execute(() => {
          const button = document.querySelector(".inkline-library-more");
          return button instanceof HTMLButtonElement && !button.disabled;
        }),
      { timeoutMsg: "Show more did not come back enabled after Details" },
    );
    await browser.pause(400);
    expect(
      await browser.$(".inkline-library-more").getProperty("disabled"),
    ).toBe(false);
    expect(await browser.$$(".inkline-library-symbol").length).toBe(100);
  });

  it("fits Details' fields to their text, from two lines to eight", async function () {
    const native = await browser.execute(() =>
      CSS.supports("field-sizing", "content"),
    );
    console.log(
      `Obsidian ${browser.getObsidianVersion()}, installer ${browser.getObsidianInstallerVersion()}: field-sizing ${native ? "supported" : "missing, sized by script"}`,
    );
    await showLibraryWithUses();
    // Opened on four readings, it shows all four.
    await quickEdit("sun.ink.png");
    let reading = await fieldBox("reading");
    expect(reading.height).toBeCloseTo(linesHigh(reading, 4), 0);
    expect(reading.scroll).toBeLessThanOrEqual(reading.client);
    // Fewer than two lines take two.
    const translation = await fieldBox("translation");
    expect(translation.height).toBeCloseTo(linesHigh(translation, 2), 0);
    await typeLines("translation", ["sun"]);
    expect((await fieldBox("translation")).height).toBeCloseTo(
      linesHigh(translation, 2),
      0,
    );
    await typeLines("translation", []);
    expect((await fieldBox("translation")).height).toBeCloseTo(
      linesHigh(translation, 2),
      0,
    );
    // It grows a line at a time, and stops at eight, past which it scrolls.
    const lines = ["HI", "SO", "TE", "NA", "MU", "RA", "KE", "PO", "LI", "WE"];
    for (const count of [5, 6, 8, 10]) {
      await typeLines("reading", lines.slice(0, count));
      reading = await fieldBox("reading");
      expect(reading.height).toBeCloseTo(
        linesHigh(reading, Math.min(count, 8)),
        0,
      );
    }
    expect(reading.scroll).toBeGreaterThan(reading.client);
    // And shrinks back as lines go.
    await typeLines("reading", ["HI", "SO", "TE"]);
    expect((await fieldBox("reading")).height).toBeCloseTo(
      linesHigh(reading, 3),
      0,
    );
    // A line too long for the field wraps, and the field fits what wraps.
    await typeLines("reading", [
      "a reading long enough to go on past the end of the field, wrap onto a second line of it, then onto a third, and in a sidebar this wide onto a fourth",
    ]);
    // The list's scroll bar, which the taller form brings, narrows the field,
    // which then fits again as the window draws.
    await framesDrawn();
    reading = await fieldBox("reading");
    const wrapped = (reading.height - reading.edges) / reading.line;
    expect(wrapped).toBeGreaterThanOrEqual(2.95);
    expect(Math.abs(wrapped - Math.round(wrapped))).toBeLessThan(0.05);
    expect(reading.scroll).toBeLessThanOrEqual(reading.client);
    await saveScreenshot("library-details-fitted");
  });

  it("keeps a field at the height it is dragged to", async function () {
    await showLibraryWithUses();
    await quickEdit("gate.ink.png");
    const start = await fieldBox("reading");
    expect(start.height).toBeCloseTo(linesHigh(start, 2), 0);
    // The handle, in the field's end corner at the bottom.
    const corner = await browser.execute(() => {
      const found = document.querySelector(
        '.inkline-library-edit-form textarea[data-inkline-field="reading"]',
      );
      if (found === null) throw new Error("no reading field");
      const box = found.getBoundingClientRect();
      return { x: Math.round(box.right - 3), y: Math.round(box.bottom - 3) };
    });
    await browser
      .action("pointer", { parameters: { pointerType: "mouse" } })
      .move({ origin: "viewport", ...corner })
      .down()
      .move({
        origin: "viewport",
        x: corner.x,
        y: corner.y + 30,
        duration: 200,
      })
      .move({
        origin: "viewport",
        x: corner.x,
        y: corner.y + 60,
        duration: 200,
      })
      .up()
      .perform();
    const dragged = await fieldBox("reading");
    expect(dragged.inline).not.toBe("");
    expect(dragged.height).toBeGreaterThan(start.height + 40);
    // Lines typed after that leave it as it was dragged.
    await typeLines("reading", ["TA", "DA", "RA"]);
    expect((await fieldBox("reading")).height).toBeCloseTo(dragged.height, 0);
    await typeLines("reading", ["TA"]);
    expect((await fieldBox("reading")).height).toBeCloseTo(dragged.height, 0);
  });

  it("fits a field to its width in each window the library moves to, as that window draws", async function () {
    const native = await browser.execute(() =>
      CSS.supports("field-sizing", "content"),
    );
    console.log(
      `Obsidian ${browser.getObsidianVersion()}, installer ${browser.getObsidianInstallerVersion()}: field-sizing ${native ? "supported" : "missing, sized by script"}`,
    );
    await showLibraryWithUses();
    await quickEdit("sun.ink.png");
    // A reading that wraps onto more lines the narrower the field is.
    await typeLines("reading", [
      "a reading long enough to wrap onto more lines the narrower its pane is, three or four in a pane this narrow, and more in a narrower one",
    ]);
    const main = await browser.getWindowHandle();
    try {
      // Moved on from the first window, which then closes, to a second: the
      // field follows the window it is in, each time (#503).
      for (const width of [320, 220]) {
        await moveLibraryToPopout(main);
        // The field as the new window first lays it out.
        await framesDrawn();
        const before = await fieldBox("reading");
        const after = await narrowedReading(width);
        expect(after.width).toBeLessThan(before.width - 40);
        const lines = (after.height - after.edges) / after.line;
        expect(Math.abs(lines - Math.round(lines))).toBeLessThan(0.05);
        expect(after.height).toBeGreaterThan(before.height + after.line / 2);
        expect(after.scroll).toBeLessThanOrEqual(after.client);
      }
      await quickEditArea("reading").scrollIntoView({ block: "center" });
      await saveScreenshot("library-details-moved");
    } finally {
      await browser.switchToWindow(main);
      await browser.executeObsidian(({ app }) => {
        app.workspace.detachLeavesOfType("inkline-library");
      });
    }
  });

  it("opens a note it lists, and with Ctrl a new tab for it", async function () {
    await showLibraryWithUses();
    const tabs = async () =>
      browser.executeObsidian(
        ({ app }) => app.workspace.getLeavesOfType("markdown").length,
      );
    const activePath = async () =>
      browser.executeObsidian(
        ({ app }) => app.workspace.getActiveFile()?.path ?? null,
      );
    await browser.$(rowOf("gate.ink.png")).$("a=Inscription").click();
    await browser.waitUntil(
      async () => (await activePath()) === "Inscription.md",
    );
    const open = await tabs();
    const link = browser.$(rowOf("gate.ink.png")).$("a=Notebook");
    await link.waitForClickable();
    const at = await browser.execute(() => {
      const found = Array.from(
        document.querySelectorAll(".inkline-library-note"),
      ).find((note) => note.textContent === "Notebook");
      if (found === undefined) throw new Error("no Notebook link");
      const box = found.getBoundingClientRect();
      return {
        x: Math.round(box.left + box.width / 2),
        y: Math.round(box.top + box.height / 2),
      };
    });
    await browser.actions([
      browser.action("key").down(Key.Ctrl).pause(100).pause(100).up(Key.Ctrl),
      browser
        .action("pointer", { parameters: { pointerType: "mouse" } })
        .move({ origin: "viewport", ...at })
        .down()
        .up()
        .pause(100),
    ]);
    await browser.waitUntil(async () => (await tabs()) === open + 1);
    expect(
      await browser.executeObsidian(({ app }) =>
        app.workspace
          .getLeavesOfType("markdown")
          .map((leaf) => leaf.getViewState().state?.file)
          .sort(),
      ),
    ).toEqual(["Inscription.md", "Notebook.md"]);
  });
});
