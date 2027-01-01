// Keeping a drawing safe, in the orders that saves, changes to the file,
// drafts, and questions meet in, which end-to-end tests reach only by holding
// Obsidian back. The host and the canvas's codec are fakes. The drawing
// session and the draft store are real, and the codec writes and opens real
// symbol files, with blank pixels, so that the file's fingerprints, its text,
// and what it opens to are as they would be.

import { describe, expect, it, vi } from "vitest";
import { defaultBrushWidth } from "../../../src/editor/brushes.ts";
import { fileReturnWait } from "../../../src/editor/disk.ts";
import {
  DraftStore,
  restoreDraft,
  type CreatedFile,
  type Draft,
  type DraftTarget,
  type VaultStorage,
} from "../../../src/editor/drafts.ts";
import {
  DecodedBases,
  Keeping,
  type EditedFile,
  type InkCodec,
  type KeepingHost,
  type KeepingOptions,
  type KeepingText,
  type Question,
  type SymbolUses,
} from "../../../src/editor/keeping.ts";
import { recoveredTarget } from "../../../src/editor/recovery.ts";
import { DrawingSession } from "../../../src/editor/session.ts";
import { StatusLine } from "../../../src/editor/status.ts";
import {
  drawingOf,
  fingerprintOf,
  writeInkFile,
} from "../../../src/format/ink-file.ts";
import { readChunks } from "../../../src/format/png.ts";
import { imageHeight, type Stroke } from "../../../src/format/record.ts";
import {
  readText,
  textProblem,
  writeText,
  type SymbolText,
  type TextField,
} from "../../../src/format/text.ts";
import { openInk } from "../../../src/ink/canvas.ts";
import {
  emptyDocument,
  recordFromDocument,
  type InkDocument,
} from "../../../src/ink/document.ts";
import {
  fieldText,
  isTouched,
  noText,
  takeFile,
  textFields,
  typedValues,
  type TextChanges,
  type TypedText,
} from "../../../src/vault/text-fields.ts";
import { blank, encodePng } from "../../support/png.ts";

const path = "Symbols/one.ink.png";
const pixels = encodePng(blank(4, imageHeight));

/** A pen stroke across the line box at `x`, in pixels. */
function stroke(x: number): Stroke {
  return { tool: "pen", size: 256, points: [x * 16, 32 * 16, x * 16, 96 * 16] };
}

/** A symbol file holding `document`, with any readings and translations. */
async function fileOf(
  document: InkDocument,
  text: Partial<SymbolText> = {},
): Promise<Uint8Array> {
  let bytes = await writeInkFile(pixels, recordFromDocument(document, 0));
  for (const field of textFields) {
    const values = text[field];
    if (values !== undefined) bytes = await writeText(bytes, field, values);
  }
  return bytes;
}

/** What a symbol file holds: its strokes, and its readings and translations. */
async function heldBy(bytes: Uint8Array | undefined): Promise<{
  strokes: number;
  text: SymbolText;
}> {
  if (bytes === undefined) throw new Error("no file");
  const ink = await openInk(bytes);
  if (ink.kind !== "editable") throw new Error(`the file is ${ink.kind}`);
  return {
    strokes: ink.document.strokes.length,
    text: await readText(readChunks(bytes)),
  };
}

/** A promise, and what settles it. */
function gate(): { readonly wait: Promise<void>; readonly open: () => void } {
  let open = (): void => undefined;
  const wait = new Promise<void>((resolve) => {
    open = () => {
      resolve();
    };
  });
  return { wait, open };
}

/** The symbol's file on disk, whose next read can be held back. */
class SymbolOnDisk implements EditedFile {
  readonly path = path;
  bytes: Uint8Array | undefined;
  reads = 0;
  #next: Promise<void> | undefined;

  constructor(bytes: Uint8Array | undefined) {
    this.bytes = bytes;
  }

  /**
   * Holds the next read back, with what the file holds as it starts, until the
   * function returned lets it go.
   */
  holdNextRead(): () => void {
    const held = gate();
    this.#next = held.wait;
    return held.open;
  }

  async read(): Promise<Uint8Array | undefined> {
    this.reads++;
    const bytes = this.bytes;
    const next = this.#next;
    this.#next = undefined;
    if (next !== undefined) await next;
    return bytes;
  }
}

/** Local storage in memory, whose writes to some keys are dropped. */
class MemoryStorage implements VaultStorage {
  readonly values = new Map<string, string>();
  readonly refused = new Set<string>();
  /** How many writes each key had, refused ones included. */
  readonly writes = new Map<string, number>();

  loadLocalStorage(key: string): unknown {
    const value = this.values.get(key);
    return value === undefined ? null : JSON.parse(value);
  }

  saveLocalStorage(key: string, data: unknown): void {
    if (!data) {
      this.values.delete(key);
      return;
    }
    this.writes.set(key, (this.writes.get(key) ?? 0) + 1);
    if (!this.refused.has(key)) this.values.set(key, JSON.stringify(data));
  }
}

/**
 * The readings and translations' fields, as `TextFields` decides them, from
 * the same plain functions, without the elements that show them.
 */
class Fields implements KeepingText {
  given: SymbolText;
  readonly #typed: Record<TextField, string>;

  constructor(given: SymbolText = noText) {
    this.given = given;
    this.#typed = {
      reading: fieldText(given.reading),
      translation: fieldText(given.translation),
    };
  }

  /** Types `text` in `field`, as a person would. */
  type(field: TextField, text: string): void {
    this.#typed[field] = text;
  }

  get touched(): boolean {
    return textFields.some((field) =>
      isTouched(this.given[field], this.#typed[field]),
    );
  }

  changes(): TextChanges {
    const changes: TextChanges = {};
    for (const field of textFields) {
      if (isTouched(this.given[field], this.#typed[field])) {
        changes[field] = typedValues(this.#typed[field]);
      }
    }
    return changes;
  }

  typed(): TypedText {
    const typed: TypedText = {};
    for (const field of textFields) {
      const text = this.#typed[field];
      if (isTouched(this.given[field], text)) typed[field] = text;
    }
    return typed;
  }

  restore(typed: TypedText): void {
    for (const field of textFields) {
      const text = typed[field];
      if (text !== undefined) this.#typed[field] = text;
    }
  }

  problem(): string | undefined {
    for (const field of textFields) {
      const text = this.#typed[field];
      if (!isTouched(this.given[field], text)) continue;
      const problem = textProblem(typedValues(text));
      if (problem !== undefined) return problem;
    }
    return undefined;
  }

  take(now: SymbolText): TextField[] {
    const conflicts: TextField[] = [];
    for (const field of textFields) {
      const { typed, conflict } = takeFile(
        this.given[field],
        this.#typed[field],
        now[field],
      );
      this.#typed[field] = typed;
      if (conflict) conflicts.push(field);
    }
    this.given = now;
    return conflicts;
  }

  conflicts(now: SymbolText): TextField[] {
    return textFields.filter(
      (field) =>
        takeFile(this.given[field], this.#typed[field], now[field]).conflict,
    );
  }

  drop(fields: readonly TextField[]): void {
    for (const field of fields) {
      this.#typed[field] = fieldText(this.given[field]);
    }
  }

  saved(changes: TextChanges, sent: TypedText): void {
    this.given = { ...this.given, ...changes };
    for (const field of textFields) {
      const values = changes[field];
      if (values !== undefined && this.#typed[field] === sent[field]) {
        this.#typed[field] = fieldText(values);
      }
    }
  }

  focus(): void {
    // Nothing to focus without elements.
  }
}

/** What a test can do along the way of a save, as the host's write runs. */
interface WriteHooks {
  /** Waited for first, so that the save is running meanwhile. */
  beforeWrite?: () => Promise<void>;
  /** Runs once, just before the write looks at the file a last time. */
  beforeCheck?: () => Promise<void>;
  /** What the next write leaves when it is cut short, as by a full disk. */
  cutShort?: Uint8Array;
}

interface Setup {
  /** The drawing its file holds; a new symbol has no file until saved. */
  readonly existing?: InkDocument;
  /** The readings and translations its file holds with that drawing. */
  readonly text?: Partial<SymbolText>;
  /** How notes use the symbol, or what says so at each look. */
  readonly uses?: SymbolUses | (() => SymbolUses);
  readonly drafts?: {
    readonly store: DraftStore;
    /** The symbol its draft is for, which is otherwise its file. */
    readonly target?: () => DraftTarget;
    /** A draft to open with, as one opened as a new symbol. */
    readonly recover?: Draft;
    /** The draft to offer first, as one chosen from the list of drafts. */
    readonly first?: string;
    /** Whether that draft is the editor's own from before, to go on with. */
    readonly resume?: boolean;
    /** Whether that draft is the only one to offer. */
    readonly exact?: boolean;
    /** The drafts that tabs not loaded yet go on with. */
    readonly taken?: ReadonlySet<string>;
  };
  readonly fields?: Fields;
  readonly decode?: InkCodec["drawableBase"];
  /** The base layer a save writes, in place of the drawing's own. */
  readonly writesBase?: InkDocument["base"];
  readonly trimsErasers?: boolean;
  /** The host's write, in place of one that writes over `disk` at once. */
  readonly write?: (disk: SymbolOnDisk) => KeepingOptions["write"];
  /** The name a new symbol is offered under, which its field starts with. */
  readonly startingName?: string;
  /** Whether a deleted file closes the editor, as one in a tab. */
  readonly inTab?: boolean;
}

/** An editor's keeping, with a fake host that records what it is asked. */
async function editor(setup: Setup = {}) {
  const said: string[] = [];
  const notices: string[] = [];
  /** What the line that says a save waits for Obsidian showed, in turn. */
  const waiting: string[] = [];
  const asked: Question[] = [];
  const open = new Set<Question>();
  const calls: string[] = [];
  /** What each write that resolved wrote. */
  const writes: Uint8Array[] = [];
  /** What waits for a time of its own to run, with how long that is. */
  const timed: { readonly then: () => void; readonly delay: number }[] = [];
  /**
   * Whether the editor is closing, and how often it has looked: once a read
   * of the file ends, it looks before anything else.
   */
  const state = { closing: false, looked: 0 };
  const hooks: WriteHooks = {};
  const existing = setup.existing;
  const disk = new SymbolOnDisk(
    existing === undefined ? undefined : await fileOf(existing, setup.text),
  );
  const opened =
    disk.bytes === undefined ? undefined : await openInk(disk.bytes);
  if (opened !== undefined && opened.kind !== "editable") {
    throw new Error("the file does not open");
  }
  const document = opened?.document ?? emptyDocument;
  const session = new DrawingSession(document);
  const line = new StatusLine(() => undefined);
  const nameField = {
    value: existing === undefined ? (setup.startingName ?? "") : "one",
  };
  const fields = setup.fields;
  const codec: InkCodec = {
    async save(drawing, _base, carried) {
      const { writesBase, trimsErasers } = setup;
      const keptStrokes = trimsErasers
        ? drawing.strokes.filter(({ tool }) => tool !== "eraser")
        : drawing.strokes;
      const made = recordFromDocument({ ...drawing, strokes: keptStrokes }, 0);
      const record =
        writesBase === undefined ? made : { ...made, base: writesBase };
      return {
        bytes: await writeInkFile(pixels, record, carried),
        record,
        left: 0,
        keptStrokes,
      };
    },
    open: openInk,
    drawableBase:
      setup.decode ??
      (() => Promise.reject(new Error("no canvas in unit tests"))),
  };
  const host: KeepingHost = {
    closing: () => {
      state.looked++;
      return state.closing;
    },
    say: (text, holds) => {
      said.push(text);
      line.say(text, holds);
    },
    notice: (text) => {
      notices.push(text);
    },
    ask: (question) => {
      asked.push(question);
      open.add(question);
    },
    questionsOpen: () => open.size > 0,
    onTop: () => open.size === 0,
    updateControls: () => {
      calls.push("controls");
    },
    requestRender: () => {
      calls.push("render");
    },
    fitView: () => {
      calls.push("fit");
    },
    shift: (dx) => {
      calls.push(`shift ${String(dx)}`);
    },
    refocus: () => {
      calls.push("refocus");
    },
    finish: () => {
      calls.push("finish");
      close();
    },
    typedName: () => nameField.value,
    showName: (name, typed) => {
      if (typed !== undefined && nameField.value === typed) {
        nameField.value = name;
      }
    },
    restoreName: (name) => {
      nameField.value = name;
    },
    showUnnamed: () => undefined,
    text: () => fields,
    showText: () => {
      calls.push("showText");
    },
    showWaiting: (text) => {
      waiting.push(text);
    },
    later: (then, delay) => {
      if (delay !== undefined) {
        timed.push({ then, delay });
        return;
      }
      calls.push("later");
      setTimeout(then, 0);
    },
    // As a tab does: the editor retires, and closes.
    ...(setup.inTab === true
      ? {
          closeDeleted: () => {
            calls.push("closeDeleted");
            keeping.retire();
            close();
          },
        }
      : {}),
  };
  const { uses } = setup;
  const fingerprint =
    disk.bytes === undefined ? undefined : await fingerprintOf(disk.bytes);
  const drawing =
    disk.bytes === undefined ? undefined : await drawingOf(disk.bytes);
  const options: KeepingOptions = {
    title: "New ink",
    ...(existing === undefined ? {} : { name: "one" }),
    ...(setup.startingName === undefined
      ? {}
      : { startingName: setup.startingName }),
    document,
    ...(opened === undefined ? {} : { carried: opened.carried }),
    write: async (bytes, _record, keepDraft, holds, _name, check) => {
      await hooks.beforeWrite?.();
      keepDraft();
      const before = hooks.beforeCheck;
      delete hooks.beforeCheck;
      await before?.();
      await check();
      // As in Inkline: the host says what the file holds only where its write
      // can still reject after the file changed, as when the write is cut
      // short, or once it has made a new symbol's file, whose embed is still
      // to go in. What a write that resolves wrote, the editor records itself.
      const part = hooks.cutShort;
      if (part !== undefined) {
        delete hooks.cutShort;
        disk.bytes = part;
        holds(await fingerprintOf(part));
        throw new Error("the disk is full");
      }
      const made = disk.bytes === undefined;
      disk.bytes = bytes;
      writes.push(bytes);
      if (made) holds(await fingerprintOf(bytes));
      return true;
    },
    ...(setup.write === undefined ? {} : { write: setup.write(disk) }),
    ...(uses === undefined
      ? {}
      : { uses: typeof uses === "function" ? uses : () => uses }),
    // A new symbol's file is made by its first save. An existing symbol's can
    // be deleted, which leaves the editor its path.
    file: () =>
      existing === undefined && disk.bytes === undefined ? undefined : disk,
    ...(fingerprint === undefined ? {} : { fingerprint }),
    ...(drawing === undefined ? {} : { drawing }),
    ...(setup.drafts === undefined
      ? {}
      : {
          drafts: {
            store: setup.drafts.store,
            target:
              setup.drafts.target ??
              ((): DraftTarget => ({ kind: "file", path })),
            ...(setup.drafts.recover === undefined
              ? {}
              : { recover: setup.drafts.recover }),
            ...(setup.drafts.first === undefined
              ? {}
              : { first: setup.drafts.first }),
            ...(setup.drafts.resume === undefined
              ? {}
              : { resume: setup.drafts.resume }),
            ...(setup.drafts.exact === undefined
              ? {}
              : { exact: setup.drafts.exact }),
            ...(setup.drafts.taken === undefined
              ? {}
              : { taken: () => setup.drafts?.taken ?? new Set() }),
          },
        }),
  };
  const keeping = new Keeping(options, {
    host,
    session,
    decoded: new DecodedBases(),
    line,
    codec,
    picture: {
      previewing: () => false,
      applyBeforeSave: () => Promise.resolve(true),
    },
  });
  /**
   * Closes the editor, as `InkEditor` does once it has finished: its
   * questions close unanswered, and it lets go of the drafts it holds.
   */
  const close = (): void => {
    state.closing = true;
    for (const asking of [...open]) {
      open.delete(asking);
      asking.dismissed?.();
    }
    keeping.release();
  };
  /** The open question titled `title`. */
  const question = (title: string): Question => {
    const found = [...open].find((asking) => asking.title === title);
    if (found === undefined) throw new Error(`no question "${title}"`);
    return found;
  };
  return {
    keeping,
    session,
    disk,
    said,
    notices,
    waiting,
    asked,
    open,
    calls,
    writes,
    timed,
    state,
    hooks,
    nameField,
    /** Draws a stroke at `x`, as the pointer would. */
    draw(x: number): void {
      session.begin({ x, y: 40 });
      session.end({ x: x + 10, y: 120 });
      keeping.keepDraft();
    },
    /** Answers `title` with `text`, as its button does, which closes it. */
    answer(title: string, text: string): void {
      const asking = question(title);
      const found = asking.answers.find((answer) => answer.text === text);
      if (found === undefined) throw new Error(`no answer "${text}"`);
      if (!state.closing && !keeping.retired) found.act();
      open.delete(asking);
    },
    /** Closes `title` unanswered, as its Not now button or Esc does. */
    dismiss(title: string): void {
      const asking = question(title);
      open.delete(asking);
      asking.dismissed?.();
    },
    close,
    /**
     * Waits until the editor has read the file as it is now and responded,
     * with no other read under way, by reporting a change to it, as the vault
     * would. A report starts a read at once, unless one is under way: then the
     * editor reads again once it has responded to that one, and this reports
     * again until a read starts at once. Only while the editor is open and no
     * save runs.
     */
    async settled(): Promise<void> {
      for (;;) {
        const reads = disk.reads;
        keeping.touched(path);
        if (disk.reads > reads) break;
        await vi.waitFor(() => {
          expect(disk.reads).toBeGreaterThan(reads);
        });
      }
      // Once the read ends, the editor looks whether it has closed, first.
      const looked = state.looked;
      await vi.waitFor(() => {
        expect(state.looked).toBeGreaterThan(looked);
      });
    },
  };
}

/** What a change made elsewhere is asked about as. */
const changedOnDisk = "The ink changed on disk";

describe("Keeping", () => {
  it("saves the drawing, follows the file it wrote, and asks nothing about it", async () => {
    const editing = await editor({ existing: { strokes: [stroke(10)] } });
    // A report about another file reads nothing, as a read would start at
    // once.
    editing.keeping.touched("Symbols/other.ink.png");
    expect(editing.disk.reads).toBe(0);
    editing.draw(30);
    expect(editing.keeping.unsaved).toBe(true);
    await editing.keeping.saveOnly();
    expect(editing.writes).toHaveLength(1);
    expect(editing.keeping.unsaved).toBe(false);
    expect(editing.said.at(-1)).toBe("Saved");
    expect((await heldBy(editing.disk.bytes)).strokes).toBe(2);
    // The look at the file after the save, and the vault's report of its
    // write, find what the editor wrote, which changes nothing.
    await editing.settled();
    expect(editing.asked).toHaveLength(0);
    expect(editing.said.at(-1)).toBe("Saved");
  });

  it("writes over what its own write cut short left, which it cannot read", async () => {
    const editing = await editor({ existing: { strokes: [stroke(10)] } });
    editing.draw(30);
    // The start of a PNG's signature, and nothing more.
    editing.hooks.cutShort = new Uint8Array([137, 80, 78, 71]);
    await editing.keeping.saveOnly();
    expect(editing.writes).toHaveLength(0);
    expect(editing.said.at(-1)).toBe("Not saved: the disk is full");
    // The look at the file after the save finds what the host said it left.
    await editing.settled();
    expect(editing.notices).toEqual([
      "Could not save the ink: the disk is full",
    ]);
    await editing.keeping.saveOnly();
    expect(editing.writes).toHaveLength(1);
    expect(editing.said.at(-1)).toBe("Saved");
    expect((await heldBy(editing.disk.bytes)).strokes).toBe(2);
  });

  it("takes the name a new symbol was offered under as no change, until something else is", async () => {
    const store = new DraftStore(new MemoryStorage());
    const editing = await editor({
      startingName: "moon",
      drafts: {
        store,
        target: () => ({ kind: "new", note: "Note.md" }),
      },
    });
    expect(editing.keeping.startingName).toBe("moon");
    // Closed now, it asks nothing and keeps no draft.
    expect(editing.keeping.unsaved).toBe(false);
    expect(editing.keeping.keepDraft()).toBe(true);
    expect(store.list()).toEqual([]);
    // Strokes are unsaved, and their draft keeps the name with them.
    editing.draw(30);
    expect(editing.keeping.unsaved).toBe(true);
    expect(store.list().map((draft) => draft.name)).toEqual(["moon"]);
    await editing.keeping.saveOnly();
    expect(editing.keeping.unsaved).toBe(false);
    expect(store.list()).toEqual([]);
  });

  it("takes another name typed over the one offered as a change", async () => {
    const editing = await editor({ startingName: "moon" });
    editing.nameField.value = "sun";
    expect(editing.keeping.unsaved).toBe(true);
    // Emptied, the field takes the next number, which is no change either.
    editing.nameField.value = "";
    expect(editing.keeping.unsaved).toBe(false);
    editing.nameField.value = "moon";
    expect(editing.keeping.unsaved).toBe(false);
  });

  it("keeps a draft of unsaved strokes, and drops it once they are saved", async () => {
    const store = new DraftStore(new MemoryStorage());
    const editing = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: { store },
    });
    editing.draw(30);
    expect(store.list().map(({ id }) => id)).toEqual([editing.keeping.draftId]);
    await editing.keeping.saveOnly();
    expect(store.list()).toEqual([]);
  });

  it("adopts trimmed strokes only on a successful write and leaves earlier Undo states intact", async () => {
    const store = new DraftStore(new MemoryStorage());
    const editing = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: { store },
      trimsErasers: true,
    });
    const { session, keeping } = editing;
    session.tool = "eraser";
    editing.draw(70);
    const earlier = session.document;
    session.tool = "pen";
    editing.draw(30);
    const untrimmed = session.document;
    const trimmed = untrimmed.strokes.filter(({ tool }) => tool === "pen");
    const writing = gate();
    const reached = gate();
    editing.hooks.beforeWrite = async () => {
      reached.open();
      await writing.wait;
      throw new Error("the disk is full");
    };
    const saving = keeping.saveOnly();
    await reached.wait;
    expect(session.document).toBe(untrimmed);
    expect(session.dirty).toBe(true);
    expect(store.list()[0]?.strokes).toEqual(trimmed);
    writing.open();
    await saving;
    expect(session.document).toBe(untrimmed);
    expect(session.dirty).toBe(true);
    expect(store.list()[0]?.strokes).toEqual(untrimmed.strokes);

    delete editing.hooks.beforeWrite;
    await keeping.saveOnly();
    expect(session.document.strokes).toEqual(trimmed);
    expect(session.dirty).toBe(false);
    expect(store.list()).toEqual([]);
    const written = editing.disk.bytes;
    await keeping.saveOnly();
    expect(editing.disk.bytes).toEqual(written);
    session.undo();
    expect(session.document.strokes).toEqual(earlier.strokes);
    expect(session.dirty).toBe(true);
    session.redo();
    expect(session.document.strokes).toEqual(trimmed);
    expect(session.dirty).toBe(false);
  });

  it("recovers strokes added during a trim, and recognizes a draft if the write reached disk", async () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage);
    const editing = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: { store },
      trimsErasers: true,
    });
    const { session, keeping } = editing;
    session.tool = "eraser";
    editing.draw(70);
    session.tool = "pen";
    editing.draw(30);
    const writing = gate();
    const reached = gate();
    editing.hooks.beforeWrite = async () => {
      reached.open();
      await writing.wait;
    };

    const saving = keeping.saveOnly();
    await reached.wait;
    const [snapshot] = store.list();
    if (snapshot === undefined) throw new Error("no draft");
    editing.draw(55);
    const [pending] = store.list();
    if (pending === undefined) throw new Error("no draft of the extra stroke");
    expect(pending.strokes.slice(0, -1)).toEqual(snapshot.strokes);
    const added = session.document.strokes.at(-1);
    expect(pending.strokes.at(-1)).toEqual(added);
    writing.open();
    await saving;
    expect(session.dirty).toBe(true);
    const written = editing.disk.bytes;
    if (written === undefined) throw new Error("no file");
    const opened = await openInk(written);
    if (opened.kind !== "editable") throw new Error(opened.kind);

    const interrupted = new DraftStore(new MemoryStorage());
    expect(interrupted.put(pending)).toBe(true);
    const recovered = await editor({
      existing: opened.document,
      drafts: { store: interrupted },
    });
    await recovered.keeping.offerDraft();
    recovered.answer("Restore the unsaved drawing?", "Restore");
    expect(recovered.session.document.strokes).toEqual(pending.strokes);

    // In a crash at the same point with no added stroke, the draft and file
    // would hold the same drawing. The normal draft offer discards that copy.
    const matching = new DraftStore(new MemoryStorage());
    expect(matching.put(snapshot)).toBe(true);
    const reopened = await editor({
      existing: opened.document,
      drafts: { store: matching },
    });
    await reopened.keeping.offerDraft();
    expect(reopened.asked).toEqual([]);
    expect(matching.list()).toEqual([]);
  });

  it("keeps a path being placed, or waiting with its adjustments, in its draft as the ink it would be, which a restart offers back as ink", async () => {
    const storage = new MemoryStorage();
    const editing = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: { store: new DraftStore(storage) },
    });
    const { session, keeping } = editing;
    /** The strokes of the editor's draft, as storage holds them. */
    const kept = (): readonly Stroke[] => {
      const draft = new DraftStore(storage)
        .list()
        .find(({ id }) => id === keeping.draftId);
      if (draft === undefined) throw new Error("no draft");
      return draft.strokes;
    };
    session.shape = "path";
    session.begin({ x: 20, y: 40 });
    session.end({ x: 20, y: 40 });
    session.begin({ x: 60, y: 40 });
    session.end({ x: 60, y: 40 });
    // As after each step, a point placed here.
    keeping.keepDraft();
    expect(kept()).toEqual([stroke(10), ...session.placedStrokes]);
    expect(kept()[1]?.points.slice(-2)).toEqual([60 * 16, 40 * 16]);
    // Ended, and its last point dragged down while it waits.
    session.endPath();
    session.begin({ x: 60, y: 40 });
    session.extend([{ x: 60, y: 100 }]);
    session.end({ x: 60, y: 100 });
    keeping.keepDraft();
    const waiting = session.placedStrokes;
    expect(kept()).toEqual([stroke(10), ...waiting]);
    expect(kept()[1]?.points.slice(-2)).toEqual([60 * 16, 100 * 16]);
    // Obsidian closed meanwhile: nothing ended the path. Opened again, the
    // symbol offers the draft, and Restore brings the path back as ink.
    const again = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: { store: new DraftStore(storage) },
    });
    again.keeping.holdDraft();
    await again.keeping.offerDraft();
    again.answer("Restore the unsaved drawing?", "Restore");
    expect(again.session.placing).toBe(false);
    expect(again.session.document.strokes).toEqual([stroke(10), ...waiting]);
    // As ending it would have made it.
    session.end();
    expect(session.document.strokes).toEqual([stroke(10), ...waiting]);
  });

  it("goes on with its own draft from before without asking, as a tab reopened at startup does, and still offers any other", async () => {
    const storage = new MemoryStorage();
    const first = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: { store: new DraftStore(storage) },
    });
    first.session.begin({ x: 20, y: 40 });
    first.session.end({ x: 60, y: 40 });
    first.keeping.keepDraft();
    const own = first.keeping.draftId;
    const drawn = first.session.document.strokes;
    expect(drawn).toHaveLength(2);
    // Reopened on its own draft, the drawing comes back as it was left.
    const again = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: { store: new DraftStore(storage), first: own, resume: true },
    });
    again.keeping.holdDraft();
    await again.keeping.offerDraft();
    expect(again.asked).toEqual([]);
    expect(again.said).toContain("Unsaved changes restored");
    expect(again.session.document.strokes).toEqual(drawn);
    // Told to go on with a draft that is not there any more, it offers what
    // the store holds, as an editor of that symbol would.
    const other = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: {
        store: new DraftStore(storage),
        first: "gone",
        resume: true,
      },
    });
    other.keeping.holdDraft();
    await other.keeping.offerDraft();
    expect(other.asked.map(({ title }) => title)).toEqual([
      "Restore the unsaved drawing?",
    ]);
  });

  it("offers back, and goes on with, a draft that only moved an ink across with Snap off, with its grid and where Snap puts the next point (#675)", async () => {
    // An ink drawn on the grid: its ends on the plain grid's points, 16 pixels
    // apart, its columns through 3 pixels.
    const onGrid: Stroke = {
      tool: "pen",
      size: 256,
      points: [3 * 16, 16 * 16, 35 * 16, 48 * 16],
    };
    const existing = { strokes: [onGrid] };
    /**
     * Opens the ink, moves it 5 pixels across with Snap off, by `move`, which
     * leaves the grid where it was, and keeps the draft in `storage`, as a
     * reload then leaves it.
     */
    const movedFreely = async (
      storage: MemoryStorage,
      move: (session: DrawingSession) => void,
    ): Promise<{ own: string; strokes: readonly Stroke[] }> => {
      const first = await editor({
        existing,
        drafts: { store: new DraftStore(storage) },
      });
      const { session, keeping } = first;
      expect(session.gridOrigin).toBe(3);
      move(session);
      keeping.keepDraft();
      expect(session.gridOrigin).toBe(3);
      return { own: keeping.draftId, strokes: session.document.strokes };
    };
    /**
     * Expects `session` to hold the drawing as it was moved, with the grid
     * where it stayed: Snap puts the next point on its columns, which the
     * moved strokes are off.
     */
    const goesOn = (
      session: DrawingSession,
      strokes: readonly Stroke[],
    ): void => {
      expect(session.document.strokes).toEqual(strokes);
      expect(session.gridOrigin).toBe(3);
      session.snap = true;
      session.begin({ x: 60.2, y: 20 }, true);
      session.end({ x: 60.2, y: 20 });
      const x = session.document.strokes.at(-1)?.points[0] ?? 0;
      expect((x - 3 * 16) % 256).toBe(0);
      expect((x - (strokes[0]?.points[0] ?? 0)) % 256).not.toBe(0);
    };
    // Opened again, the ink offers the draft rather than dropping it, dragged.
    const offered = new MemoryStorage();
    const { strokes } = await movedFreely(offered, (session) => {
      session.startDrag({ x: 0, y: 0 });
      session.dragTo({ x: 5, y: 0 });
      session.endDrag();
    });
    const again = await editor({
      existing,
      drafts: { store: new DraftStore(offered) },
    });
    again.keeping.holdDraft();
    await again.keeping.offerDraft();
    expect(again.asked.map(({ title }) => title)).toEqual([
      "Restore the unsaved drawing?",
    ]);
    again.answer("Restore the unsaved drawing?", "Restore");
    goesOn(again.session, strokes);
    // A tab reopened at startup goes on with it without asking, moved by
    // Move's arrows or their keys as by a drag.
    const resumed = new MemoryStorage();
    const { own, strokes: left } = await movedFreely(resumed, (session) => {
      for (let step = 0; step < 5; step++) session.moveDrawing(1, 0);
    });
    expect(left).toEqual(strokes);
    const tab = await editor({
      existing,
      drafts: { store: new DraftStore(resumed), first: own, resume: true },
    });
    tab.keeping.holdDraft();
    await tab.keeping.offerDraft();
    expect(tab.asked).toEqual([]);
    expect(tab.said).toContain("Unsaved changes restored");
    goesOn(tab.session, left);
  });

  it("goes on with a new ink's own draft from before without asking, as its tab reopened at startup does, and a new ink started there afresh asks", async () => {
    const storage = new MemoryStorage();
    const target = (): DraftTarget => ({ kind: "new", note: "" });
    const first = await editor({
      drafts: { store: new DraftStore(storage), target },
    });
    first.draw(30);
    const own = first.keeping.draftId;
    const drawn = first.session.document.strokes;
    expect(first.keeping.retire()).toBe(true);
    first.close();
    // Nothing is in the file's place to replace, as the ink has none yet.
    const again = await editor({
      drafts: {
        store: new DraftStore(storage),
        target,
        first: own,
        resume: true,
      },
    });
    again.keeping.holdDraft();
    await again.keeping.offerDraft();
    expect(again.asked).toEqual([]);
    expect(again.said).toContain("Unsaved changes restored");
    expect(again.session.document.strokes).toEqual(drawn);
    expect(again.disk.bytes).toBeUndefined();
    again.keeping.retire();
    again.close();
    // A new ink started where that one was, as by Create new ink, offers it
    // back as any new ink's draft is, by asking.
    const afresh = await editor({
      drafts: { store: new DraftStore(storage), target },
    });
    afresh.keeping.holdDraft();
    await afresh.keeping.offerDraft();
    expect(afresh.asked.map(({ title }) => title)).toEqual([
      "Restore the unsaved drawing?",
    ]);
    expect(afresh.session.document.strokes).toEqual([]);
  });

  it("goes on with only its own draft as a new ink's tab, so a blank tab reopened first leaves a drawn one's draft to it", async () => {
    const storage = new MemoryStorage();
    const target = (): DraftTarget => ({ kind: "new", note: "" });
    // Two tabs of new inks started in one place: one drawn, one left blank,
    // which keeps no draft, as Obsidian quits.
    const drawn = await editor({
      drafts: { store: new DraftStore(storage), target },
    });
    drawn.draw(30);
    const drawnId = drawn.keeping.draftId;
    const strokes = drawn.session.document.strokes;
    expect(drawn.keeping.retire()).toBe(true);
    drawn.close();
    const blank = await editor({
      drafts: { store: new DraftStore(storage), target },
    });
    const blankId = blank.keeping.draftId;
    blank.keeping.retire();
    blank.close();
    // The blank tab loads first, and finds nothing of its own.
    const store = new DraftStore(storage);
    const blankAgain = await editor({
      drafts: { store, target, first: blankId, resume: true, exact: true },
    });
    blankAgain.keeping.holdDraft();
    await blankAgain.keeping.offerDraft();
    expect(blankAgain.asked).toEqual([]);
    expect(blankAgain.session.document.strokes).toEqual([]);
    // The drawn tab goes on with its own, which the blank one left alone.
    const drawnAgain = await editor({
      drafts: { store, target, first: drawnId, resume: true, exact: true },
    });
    drawnAgain.keeping.holdDraft();
    await drawnAgain.keeping.offerDraft();
    expect(drawnAgain.asked).toEqual([]);
    expect(drawnAgain.said).toContain("Unsaved changes restored");
    expect(drawnAgain.session.document.strokes).toEqual(strokes);
  });

  it("goes on with each of two drawn new inks' tabs' own drafts, in either order", async () => {
    for (const order of [
      [0, 1],
      [1, 0],
    ] as const) {
      const storage = new MemoryStorage();
      const target = (): DraftTarget => ({ kind: "new", note: "Notes/A.md" });
      const kept: { id: string; strokes: unknown }[] = [];
      for (const length of [30, 60]) {
        const tab = await editor({
          drafts: { store: new DraftStore(storage), target },
        });
        tab.draw(length);
        kept.push({
          id: tab.keeping.draftId,
          strokes: tab.session.document.strokes,
        });
        expect(tab.keeping.retire()).toBe(true);
        tab.close();
      }
      const store = new DraftStore(storage);
      for (const index of order) {
        const own = kept[index];
        if (own === undefined) throw new Error("no draft");
        const tab = await editor({
          drafts: { store, target, first: own.id, resume: true, exact: true },
        });
        tab.keeping.holdDraft();
        await tab.keeping.offerDraft();
        expect(tab.asked).toEqual([]);
        expect(tab.session.document.strokes).toEqual(own.strokes);
      }
    }
  });

  it("offers a new ink started afresh no draft that a tab not loaded yet goes on with", async () => {
    const storage = new MemoryStorage();
    const target = (): DraftTarget => ({ kind: "new", note: "" });
    const tab = await editor({
      drafts: { store: new DraftStore(storage), target },
    });
    tab.draw(30);
    const own = tab.keeping.draftId;
    expect(tab.keeping.retire()).toBe(true);
    tab.close();
    const afresh = await editor({
      drafts: {
        store: new DraftStore(storage),
        target,
        taken: new Set([own]),
      },
    });
    afresh.keeping.holdDraft();
    await afresh.keeping.offerDraft();
    expect(afresh.asked).toEqual([]);
    expect(afresh.session.document.strokes).toEqual([]);
    // Once no tab goes on with it, it is offered as any new ink's draft is.
    afresh.keeping.retire();
    afresh.close();
    const later = await editor({
      drafts: { store: new DraftStore(storage), target, taken: new Set() },
    });
    later.keeping.holdDraft();
    await later.keeping.offerDraft();
    expect(later.asked.map(({ title }) => title)).toEqual([
      "Restore the unsaved drawing?",
    ]);
  });

  /**
   * An editor of the ink that `existing` and `text` give, with one stroke
   * drawn and `typed` typed, retired and closed, as a tab is when Obsidian
   * quits, with the storage holding its draft and that draft's id.
   */
  async function retiredWith(
    existing: InkDocument,
    { text, typed }: { text?: Partial<SymbolText>; typed?: string } = {},
  ): Promise<{
    storage: MemoryStorage;
    own: string;
    drawn: readonly Stroke[];
  }> {
    const storage = new MemoryStorage();
    const fields = typed === undefined ? undefined : new Fields();
    const first = await editor({
      existing,
      ...(text === undefined ? {} : { text }),
      ...(fields === undefined ? {} : { fields }),
      drafts: { store: new DraftStore(storage) },
    });
    if (typed !== undefined) fields?.type("reading", typed);
    first.draw(30);
    expect(first.keeping.retire()).toBe(true);
    first.close();
    return {
      storage,
      own: first.keeping.draftId,
      drawn: first.session.document.strokes,
    };
  }

  it("asks before going on with its own draft from before over a drawing saved since, and writes nothing over it unasked", async () => {
    const { storage, own, drawn } = await retiredWith({
      strokes: [stroke(10)],
    });
    // Saved elsewhere while Obsidian was closed.
    const again = await editor({
      existing: { strokes: [stroke(90)] },
      drafts: { store: new DraftStore(storage), first: own, resume: true },
    });
    again.keeping.holdDraft();
    await again.keeping.offerDraft();
    expect(again.asked.map(({ title }) => title)).toEqual([
      "Restore the unsaved drawing?",
    ]);
    expect(again.asked[0]?.content).toContain("The ink was saved again");
    expect(again.said).not.toContain("Unsaved changes restored");
    expect(again.session.document.strokes).toEqual([stroke(90)]);
    // A save meanwhile writes the drawing the file holds, not the draft's.
    await again.keeping.saveOnly();
    expect((await heldBy(again.disk.bytes)).strokes).toBe(1);
    // Restore is the person's choice to put the draft over that drawing.
    again.answer("Restore the unsaved drawing?", "Restore");
    expect(again.session.document.strokes).toEqual(drawn);
  });

  it("goes on with its own draft from before through a change to the text alone, unless it would put typed text back", async () => {
    const before = { reading: ["TA"] };
    const after = { reading: ["elsewhere"] };
    const untyped = await retiredWith(
      { strokes: [stroke(10)] },
      { text: before },
    );
    const again = await editor({
      existing: { strokes: [stroke(10)] },
      text: after,
      drafts: {
        store: new DraftStore(untyped.storage),
        first: untyped.own,
        resume: true,
      },
    });
    again.keeping.holdDraft();
    await again.keeping.offerDraft();
    expect(again.asked).toEqual([]);
    expect(again.said).toContain("Unsaved changes restored");
    expect(again.session.document.strokes).toEqual(untyped.drawn);

    const typed = await retiredWith(
      { strokes: [stroke(10)] },
      { text: before, typed: "mine" },
    );
    const asking = await editor({
      existing: { strokes: [stroke(10)] },
      text: after,
      fields: new Fields(),
      drafts: {
        store: new DraftStore(typed.storage),
        first: typed.own,
        resume: true,
      },
    });
    asking.keeping.holdDraft();
    await asking.keeping.offerDraft();
    expect(asking.asked.map(({ title }) => title)).toEqual([
      "Restore the unsaved drawing?",
    ]);
    expect(asking.asked[0]?.content).toContain(
      "Its readings or translations changed since then",
    );
    expect(asking.session.document.strokes).toEqual([stroke(10)]);
  });

  it("asks again about a change to the file left unanswered as it moved to another window, rather than keeping the drawing for the person", async () => {
    const storage = new MemoryStorage();
    const moving = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: { store: new DraftStore(storage) },
    });
    moving.draw(30);
    const drawn = moving.session.document.strokes;
    moving.disk.bytes = await fileOf({ strokes: [stroke(50)] });
    await moving.settled();
    expect(moving.asked.map(({ title }) => title)).toEqual([changedOnDisk]);
    // The tab moves with the question open: the editor retires, and one in
    // the new window reads the file as it is now and goes on with its draft.
    expect(moving.keeping.retire()).toBe(true);
    moving.close();
    const moved = await editor({
      existing: { strokes: [stroke(50)] },
      drafts: {
        store: new DraftStore(storage),
        first: moving.keeping.draftId,
        resume: true,
      },
    });
    moved.keeping.holdDraft();
    await moved.keeping.offerDraft();
    expect(moved.asked.map(({ title }) => title)).toEqual([
      "Restore the unsaved drawing?",
    ]);
    expect(moved.session.document.strokes).toEqual([stroke(50)]);
    await moved.keeping.saveOnly();
    expect((await heldBy(moved.disk.bytes)).strokes).toBe(1);
    moved.answer("Restore the unsaved drawing?", "Restore");
    expect(moved.session.document.strokes).toEqual(drawn);
  });

  it("asks before going on with its own draft from before whose base layer cannot be read", async () => {
    const { storage, own } = await retiredWith({ strokes: [stroke(10)] });
    const store = new DraftStore(storage);
    const kept = store.list().find(({ id }) => id === own);
    if (kept === undefined) throw new Error("no draft");
    // Unit tests decode no base layer, as `drawableBase` rejects here.
    expect(
      store.put({
        ...kept,
        base: {
          kind: "kept",
          layer: { x: 0, y: 0, width: 4, height: imageHeight, png: pixels },
        },
      }),
    ).toBe(true);
    const again = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: { store: new DraftStore(storage), first: own, resume: true },
    });
    again.keeping.holdDraft();
    await again.keeping.offerDraft();
    expect(again.asked.map(({ title }) => title)).toEqual([
      "Restore the unsaved drawing?",
    ]);
    expect(again.asked[0]?.content).toContain("Its base layer cannot be read");
  });

  it("keeps a polygon being placed in its draft with the corners it has, and no longer once it is dropped", async () => {
    const store = new DraftStore(new MemoryStorage());
    const editing = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: { store },
    });
    const { session, keeping } = editing;
    session.shape = "polygon";
    for (const x of [20, 60]) {
      session.begin({ x, y: 40 });
      session.end({ x, y: 40 });
    }
    // The next side follows the pointer, which a draft does not keep.
    session.extend([{ x: 60, y: 100 }]);
    keeping.keepDraft();
    const polygon = {
      tool: "pen",
      // The default width, in sixteenths of a drawing pixel.
      size: defaultBrushWidth * 16,
      points: [20 * 16, 40 * 16, 60 * 16, 40 * 16],
      kind: "polygon",
    };
    expect(store.list()[0]?.strokes).toEqual([stroke(10), polygon]);
    // Dropped, as Esc drops it, the drawing is as opened, so the draft goes.
    session.drop();
    keeping.keepDraft();
    expect(store.list()).toEqual([]);
    // Brought back, as Undo does, it is kept again.
    session.undo();
    keeping.keepDraft();
    expect(store.list()[0]?.strokes).toEqual([stroke(10), polygon]);
  });

  it("does not make an empty new symbol", async () => {
    const editing = await editor();
    await editing.keeping.saveOnly();
    expect(editing.writes).toHaveLength(0);
    expect(editing.said).toEqual(["Not saved: nothing drawn yet"]);
  });

  it("asks about a file changed on disk while the drawing is unsaved, and takes in one changed while it was not", async () => {
    const unsaved = await editor({ existing: { strokes: [stroke(10)] } });
    unsaved.draw(30);
    unsaved.disk.bytes = await fileOf({ strokes: [stroke(50)] });
    unsaved.keeping.touched(path);
    await vi.waitFor(() => {
      expect(unsaved.asked.map(({ title }) => title)).toEqual([changedOnDisk]);
    });
    expect(unsaved.session.document.strokes).toHaveLength(2);

    const saved = await editor({ existing: { strokes: [stroke(10)] } });
    saved.disk.bytes = await fileOf({ strokes: [stroke(50), stroke(60)] });
    saved.keeping.touched(path);
    await vi.waitFor(() => {
      expect(saved.said).toEqual(["Reloaded: the file changed on disk"]);
    });
    expect(saved.session.document.strokes).toHaveLength(2);
    expect(saved.asked).toHaveLength(0);
  });

  it("reads the file again after a save, not while it runs, when the vault reports a change meanwhile", async () => {
    const editing = await editor({ existing: { strokes: [stroke(10)] } });
    editing.draw(30);
    const writing = gate();
    editing.hooks.beforeWrite = () => writing.wait;
    const saving = editing.keeping.saveOnly();
    await vi.waitFor(() => {
      expect(editing.keeping.saving).toBe(true);
    });
    const reads = editing.disk.reads;
    editing.keeping.touched(path);
    // Not now, as a read would start at once.
    expect(editing.disk.reads).toBe(reads);
    writing.open();
    await saving;
    // One read as the write looks at the file, and the check after the save,
    // which starts as it ends.
    expect(editing.disk.reads).toBeGreaterThanOrEqual(reads + 2);
    await editing.settled();
    expect(editing.asked).toHaveLength(0);
    expect(editing.said.at(-1)).toBe("Saved");
  });

  it("reads the file once more after a read that a change was reported during", async () => {
    const editing = await editor({ existing: { strokes: [stroke(10)] } });
    const letGo = editing.disk.holdNextRead();
    editing.keeping.touched(path);
    editing.disk.bytes = await fileOf({ strokes: [stroke(50), stroke(60)] });
    editing.keeping.touched(path);
    letGo();
    await vi.waitFor(() => {
      expect(editing.said).toEqual(["Reloaded: the file changed on disk"]);
    });
    expect(editing.session.document.strokes).toHaveLength(2);
  });

  it("sets aside a read of the file that a save overtook", async () => {
    const editing = await editor({ existing: { strokes: [stroke(10)] } });
    editing.draw(30);
    // A read of the file as it was before the save, which ends after it.
    const letGo = editing.disk.holdNextRead();
    editing.keeping.touched(path);
    await editing.keeping.saveOnly();
    expect(editing.writes).toHaveLength(1);
    const reads = editing.disk.reads;
    letGo();
    // Set aside, the old read has the editor look at the file once more.
    await vi.waitFor(() => {
      expect(editing.disk.reads).toBeGreaterThan(reads);
    });
    await editing.settled();
    // Taken in, the old read would have reloaded the drawing from before the
    // save, as the drawing is saved now.
    expect(editing.said).not.toContain("Reloaded: the file changed on disk");
    expect(editing.session.document.strokes).toHaveLength(2);
    expect(editing.asked).toHaveLength(0);
  });

  it("reads the file again after a read that Reload overtook", async () => {
    const editing = await editor({ existing: { strokes: [stroke(10)] } });
    editing.draw(30);
    editing.disk.bytes = await fileOf({ strokes: [stroke(50)] });
    await editing.settled();
    expect(editing.open.size).toBe(1);
    // Reload reads the file as the question saw it, and a report of a later
    // change starts a read of that one, which ends only after Reload's.
    const letReloadGo = editing.disk.holdNextRead();
    editing.answer(changedOnDisk, "Reload");
    editing.disk.bytes = await fileOf({ strokes: [stroke(60), stroke(70)] });
    const letCheckGo = editing.disk.holdNextRead();
    editing.keeping.touched(path);
    letReloadGo();
    await vi.waitFor(() => {
      expect(editing.said).toEqual(["Reloaded: the file changed on disk"]);
    });
    expect(editing.session.document.strokes).toHaveLength(1);
    // The later read is set aside, as Reload changed what the editor knows,
    // and the file is read again, which takes the later change in.
    letCheckGo();
    await vi.waitFor(() => {
      expect(editing.session.document.strokes).toHaveLength(2);
    });
    expect(editing.said).toEqual([
      "Reloaded: the file changed on disk",
      "Reloaded: the file changed on disk",
    ]);
    expect(editing.asked).toHaveLength(1);
  });

  it("stays open for strokes drawn while saving, and says what is left", async () => {
    const editing = await editor({ existing: { strokes: [stroke(10)] } });
    editing.draw(30);
    const writing = gate();
    editing.hooks.beforeWrite = () => writing.wait;
    const closing = editing.keeping.saveAndClose();
    await vi.waitFor(() => {
      expect(editing.keeping.saving).toBe(true);
    });
    editing.draw(50);
    writing.open();
    await closing;
    expect(editing.calls).not.toContain("finish");
    expect(editing.keeping.unsaved).toBe(true);
    expect(editing.said.at(-1)).toBe(
      "Saved, except for what changed while saving",
    );
    expect((await heldBy(editing.disk.bytes)).strokes).toBe(2);
  });

  it("starts a save again once it has ended, when it finds a change to the file's text alone", async () => {
    const editing = await editor({ existing: { strokes: [stroke(10)] } });
    editing.draw(30);
    editing.hooks.beforeCheck = async () => {
      const bytes = editing.disk.bytes;
      if (bytes === undefined) throw new Error("no file");
      editing.disk.bytes = await writeText(bytes, "reading", ["elsewhere"]);
    };
    await editing.keeping.saveOnly();
    // The first save stopped without a word of its own, and the second wrote.
    await vi.waitFor(() => {
      expect(editing.writes).toHaveLength(1);
    });
    await vi.waitFor(() => {
      expect(editing.said.at(-1)).toBe("Saved");
    });
    expect(editing.said).toContain(
      "Readings and translations updated: the file changed on disk",
    );
    expect(editing.notices).toHaveLength(0);
    const held = await heldBy(editing.disk.bytes);
    expect(held.strokes).toBe(2);
    expect(held.text.reading).toEqual(["elsewhere"]);
  });

  it.each(["Next", "Save and close"] as const)(
    "goes on with %s through a change to the file's text found as it saves",
    async (how) => {
      const editing = await editor({
        existing: { strokes: [stroke(10)] },
        text: { reading: ["TA"], translation: ["field"] },
      });
      editing.draw(30);
      editing.hooks.beforeCheck = async () => {
        const bytes = editing.disk.bytes;
        if (bytes === undefined) throw new Error("no file");
        editing.disk.bytes = await writeText(bytes, "reading", ["elsewhere"]);
      };
      const advance = vi.fn();
      await (how === "Next"
        ? editing.keeping.saveAndNext(advance)
        : editing.keeping.saveAndClose());
      // The save starts again once what waited on it has heard that it
      // stopped: Next, for one, does nothing while it is still under way.
      await vi.waitFor(() => {
        expect(
          how === "Next"
            ? advance.mock.calls.length
            : editing.calls.filter((call) => call === "finish").length,
        ).toBe(1);
      });
      expect(editing.writes).toHaveLength(1);
      expect(editing.asked).toHaveLength(0);
      expect(editing.calls).not.toContain("showText");
      // The change taken in, and the field it did not change as it was.
      const held = await heldBy(editing.disk.bytes);
      expect(held.strokes).toBe(2);
      expect(held.text).toEqual({
        reading: ["elsewhere"],
        translation: ["field"],
      });
    },
  );

  it.each(["Mod+S", "Save and close"] as const)(
    "writes nothing when the file changed a field that was typed in: %s",
    async (how) => {
      const fields = new Fields();
      const editing = await editor({
        existing: { strokes: [stroke(10)] },
        fields,
      });
      editing.draw(30);
      fields.type("reading", "mine");
      editing.hooks.beforeCheck = async () => {
        const bytes = editing.disk.bytes;
        if (bytes === undefined) throw new Error("no file");
        editing.disk.bytes = await writeText(bytes, "reading", ["theirs"]);
      };
      await (how === "Mod+S"
        ? editing.keeping.saveOnly()
        : editing.keeping.saveAndClose());
      // Nor does it start again, which it would ask for as it ended, or close.
      expect(editing.calls).not.toContain("later");
      expect(editing.calls).not.toContain("finish");
      await editing.settled();
      expect(editing.writes).toHaveLength(0);
      expect(editing.said.at(-1)).toBe(
        "Not saved: the file changed text you typed, so look at what it now says and save again",
      );
      expect(editing.notices).toHaveLength(0);
      expect(editing.asked).toHaveLength(0);
      expect(editing.calls).toContain("showText");
      expect(fields.typed()).toEqual({ reading: "mine" });
      expect((await heldBy(editing.disk.bytes)).text.reading).toEqual([
        "theirs",
      ]);
      // Seen, what they typed is theirs to save, over what the file says.
      await editing.keeping.saveOnly();
      expect(editing.writes).toHaveLength(1);
      expect((await heldBy(editing.disk.bytes)).text.reading).toEqual(["mine"]);
    },
  );

  it("goes on with a save that stopped to ask about a change on disk, once the drawing is kept", async () => {
    const editing = await editor({ existing: { strokes: [stroke(10)] } });
    editing.draw(30);
    editing.hooks.beforeCheck = async () => {
      editing.disk.bytes = await fileOf({ strokes: [stroke(50)] });
    };
    await editing.keeping.saveOnly();
    expect(editing.writes).toHaveLength(0);
    expect(editing.said).toContain("Not saved: the file changed on disk");
    expect(editing.asked.map(({ title }) => title)).toEqual([changedOnDisk]);
    editing.answer(changedOnDisk, "Keep mine");
    await vi.waitFor(() => {
      expect(editing.writes).toHaveLength(1);
    });
    expect((await heldBy(editing.disk.bytes)).strokes).toBe(2);
    expect(editing.asked).toHaveLength(1);
  });

  it.each(["Keep mine", "dismissed"] as const)(
    "takes in a change to the text alone once the question about another change is answered: %s",
    async (how) => {
      const first = { strokes: [stroke(10)] };
      const editing = await editor({ existing: first });
      editing.draw(30);
      editing.disk.bytes = await fileOf({ strokes: [stroke(50)] });
      await editing.settled();
      expect(editing.open.size).toBe(1);
      // The file goes back to its drawing, with a reading added, while the
      // question has what the other change read to go on with.
      editing.disk.bytes = await fileOf(first, { reading: ["elsewhere"] });
      await editing.settled();
      const updated =
        "Readings and translations updated: the file changed on disk";
      expect(editing.said).not.toContain(updated);
      if (how === "Keep mine") editing.answer(changedOnDisk, "Keep mine");
      else editing.dismiss(changedOnDisk);
      await vi.waitFor(() => {
        expect(editing.said).toContain(updated);
      });
      expect(editing.asked).toHaveLength(1);
      expect(editing.session.document.strokes).toHaveLength(2);
      // Saved, the drawing and the text taken in, without a question.
      await editing.keeping.saveOnly();
      expect(editing.asked).toHaveLength(1);
      const held = await heldBy(editing.disk.bytes);
      expect(held.strokes).toBe(2);
      expect(held.text.reading).toEqual(["elsewhere"]);
    },
  );

  it("asks one Replace question for every save that waits on it", async () => {
    const editing = await editor({
      existing: { strokes: [stroke(10)] },
      uses: { links: 3, notes: 2 },
    });
    editing.draw(30);
    const saves = [
      editing.keeping.saveOnly(),
      editing.keeping.saveAndClose(),
      editing.keeping.saveOnly(),
    ];
    const title = "Change one everywhere?";
    expect(editing.asked.map((asking) => asking.title)).toEqual([title]);
    editing.answer(title, "Replace");
    await Promise.all(saves);
    expect(editing.asked).toHaveLength(1);
    expect(editing.writes.length).toBeGreaterThan(0);
    expect(editing.calls.filter((call) => call === "finish")).toHaveLength(1);
    // Replace was chosen: a later change saves without asking again.
    editing.state.closing = false;
    editing.draw(50);
    await editing.keeping.saveOnly();
    expect(editing.asked).toHaveLength(1);
  });

  it.each(["text", "drawing"] as const)(
    "asks about a stroke drawn while Save waited, when a change to the file's %s starts that save again",
    async (what) => {
      const first = { strokes: [stroke(10)] };
      const editing = await editor({
        existing: first,
        uses: { links: 3, notes: 2 },
      });
      // Only the name is to save, which asks nothing, until the stroke.
      editing.nameField.value = "two";
      let changed: Uint8Array | undefined;
      editing.hooks.beforeCheck = async () => {
        editing.draw(30);
        changed =
          what === "text"
            ? await fileOf(first, { reading: ["ka"] })
            : await fileOf({ strokes: [stroke(50)] });
        editing.disk.bytes = changed;
      };
      await editing.keeping.saveOnly();
      if (what === "drawing") editing.answer(changedOnDisk, "Keep mine");
      const title = "Change one everywhere?";
      await vi.waitFor(() => {
        expect(editing.asked.at(-1)?.title).toBe(title);
      });
      expect(editing.writes).toHaveLength(0);
      expect(editing.disk.bytes).toBe(changed);
      editing.answer(title, "Replace");
      await vi.waitFor(() => {
        expect(editing.writes).toHaveLength(1);
      });
      expect((await heldBy(editing.disk.bytes)).strokes).toBe(2);
    },
  );

  it("asks before Next changes a symbol used more than once everywhere, and goes on only once Replace is chosen", async () => {
    const editing = await editor({
      existing: { strokes: [stroke(10)] },
      uses: { links: 3, notes: 2 },
    });
    editing.draw(30);
    const advance = vi.fn();
    const title = "Change one everywhere?";
    const kept = editing.keeping.saveAndNext(advance);
    expect(editing.asked.map((asking) => asking.title)).toEqual([title]);
    editing.dismiss(title);
    await kept;
    expect(editing.said).toContain("Not saved: kept editing");
    expect(editing.writes).toHaveLength(0);
    expect(advance).not.toHaveBeenCalled();
    const replaced = editing.keeping.saveAndNext(advance);
    expect(editing.asked.map((asking) => asking.title)).toEqual([title, title]);
    editing.answer(title, "Replace");
    await replaced;
    expect(editing.writes.length).toBeGreaterThan(0);
    expect(advance).toHaveBeenCalledTimes(1);
  });

  it("saves and goes on to the next symbol once, however often Next is asked", async () => {
    const editing = await editor({ existing: { strokes: [stroke(10)] } });
    editing.draw(30);
    const advance = vi.fn();
    await Promise.all([
      editing.keeping.saveAndNext(advance),
      editing.keeping.saveAndNext(advance),
    ]);
    expect(advance).toHaveBeenCalledTimes(1);
    expect(editing.writes).toHaveLength(1);
  });

  it("settles its draft once as a save ends after it retired, with the time it was kept", async () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 10_000);
    const now = vi.spyOn(Date, "now").mockReturnValue(1000);
    try {
      const editing = await editor({
        existing: { strokes: [stroke(10)] },
        drafts: { store },
      });
      editing.draw(30);
      const key = `inkline-draft:${editing.keeping.draftId}`;
      const writing = gate();
      editing.hooks.beforeWrite = () => writing.wait;
      const saving = editing.keeping.saveOnly();
      await vi.waitFor(() => {
        expect(editing.keeping.saving).toBe(true);
      });
      now.mockReturnValue(2000);
      expect(editing.keeping.retire()).toBe(true);
      expect(editing.keeping.retire()).toBe(false);
      expect(store.keptAt(editing.keeping.draftId)).toBe(2000);
      const kept = storage.writes.get(key) ?? 0;
      now.mockReturnValue(3000);
      writing.open();
      await saving;
      // Retired, the save stopped before writing, and the draft was kept once
      // more, for the file, with the time it was kept.
      expect(editing.writes).toHaveLength(0);
      expect(storage.writes.get(key)).toBe(kept + 1);
      expect(store.keptAt(editing.keeping.draftId)).toBe(2000);
      const [draft] = store.list();
      expect(draft?.strokes).toHaveLength(2);
      expect(draft?.base).toEqual({ kind: "none" });
      // Nothing more is kept or saved, and a save says nothing.
      const words = editing.said.length;
      editing.keeping.keepDraft();
      await editing.keeping.saveOnly();
      expect(storage.writes.get(key)).toBe(kept + 1);
      expect(editing.said).toHaveLength(words);
    } finally {
      now.mockRestore();
    }
  });

  it("does not bring back a draft that went while a save ran after it retired, nor forget one", async () => {
    const store = new DraftStore(new MemoryStorage());
    const editing = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: { store },
    });
    editing.draw(30);
    const writing = gate();
    editing.hooks.beforeWrite = () => writing.wait;
    const saving = editing.keeping.saveOnly();
    await vi.waitFor(() => {
      expect(editing.keeping.saving).toBe(true);
    });
    expect(editing.keeping.retire()).toBe(true);
    // Another load of Inkline restored or discarded it meanwhile.
    store.remove(editing.keeping.draftId);
    writing.open();
    await saving;
    expect(store.list()).toEqual([]);
    // Nor does it try to, which would fail, as it has no time it was kept.
    expect(editing.notices).toEqual([
      "Could not save the ink: the editor closed",
    ]);
    // One kept as it retired stays, whatever asks to forget it.
    const other = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: { store },
    });
    other.draw(30);
    expect(other.keeping.retire()).toBe(true);
    other.keeping.forgetDraft();
    expect(store.list().map(({ id }) => id)).toEqual([other.keeping.draftId]);
  });

  it("says once that a draft was not kept, and that it was once it is again", async () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage);
    const editing = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: { store },
    });
    const key = `inkline-draft:${editing.keeping.draftId}`;
    storage.refused.add(key);
    editing.draw(30);
    expect(editing.said).toEqual(["Draft not kept"]);
    expect(editing.notices).toHaveLength(1);
    editing.draw(50);
    expect(editing.said).toEqual(["Draft not kept"]);
    expect(editing.notices).toHaveLength(1);
    storage.refused.delete(key);
    editing.draw(70);
    expect(editing.said).toEqual(["Draft not kept", "Draft kept"]);
    expect(editing.notices).toHaveLength(1);
  });

  it("asks again, rather than reloading, when the drawing changed while Reload read the file", async () => {
    const editing = await editor({ existing: { strokes: [stroke(10)] } });
    editing.draw(30);
    editing.disk.bytes = await fileOf({ strokes: [stroke(50)] });
    editing.keeping.touched(path);
    await vi.waitFor(() => {
      expect(editing.open.size).toBe(1);
    });
    const letGo = editing.disk.holdNextRead();
    editing.answer(changedOnDisk, "Reload");
    editing.draw(70);
    letGo();
    await vi.waitFor(() => {
      expect(editing.asked).toHaveLength(2);
    });
    expect(editing.said).not.toContain("Reloaded: the file changed on disk");
    expect(editing.session.document.strokes).toHaveLength(3);
  });

  it("lets an offer go when a save starts, a question opens, or the editor closes, while its base layer decodes", async () => {
    for (const meanwhile of ["save", "question", "close"] as const) {
      const storage = new MemoryStorage();
      const store = new DraftStore(storage);
      const other: Draft = {
        id: "other-editor",
        target: { kind: "file", path },
        strokes: [stroke(40)],
        base: {
          kind: "kept",
          layer: {
            x: 0,
            y: 0,
            width: 32,
            height: 32,
            png: encodePng(blank(2, 2)),
          },
        },
        savedAt: Date.now(),
        gridOrigin: 0,
      };
      expect(store.put(other)).toBe(true);
      const decoding = gate();
      const editing = await editor({
        existing: { strokes: [stroke(10)] },
        drafts: { store },
        decode: async () => {
          await decoding.wait;
          throw new Error("no canvas in unit tests");
        },
      });
      editing.keeping.holdDraft();
      const offering = editing.keeping.offerDraft();
      const writing = gate();
      if (meanwhile === "save") {
        editing.draw(30);
        editing.hooks.beforeWrite = () => writing.wait;
        void editing.keeping.saveOnly();
        await vi.waitFor(() => {
          expect(editing.keeping.saving).toBe(true);
        });
      } else if (meanwhile === "question") {
        editing.open.add({
          title: "Help",
          content: "",
          answers: [],
          cancel: "",
        });
      } else {
        editing.close();
      }
      decoding.open();
      await offering;
      writing.open();
      expect(editing.asked, meanwhile).toHaveLength(0);
      // Not held: another editor of the symbol can offer it.
      expect(
        store.offers({ kind: "file", path }).drafts.map(({ id }) => id),
        meanwhile,
      ).toContain("other-editor");
    }
  });

  it.each(["check", "Reload"] as const)(
    "asks nothing and reloads nothing once the editor has closed while it read the file: %s",
    async (how) => {
      const editing = await editor({ existing: { strokes: [stroke(10)] } });
      editing.disk.bytes = await fileOf({ strokes: [stroke(50), stroke(60)] });
      let letGo: () => void;
      if (how === "Reload") {
        // Reload answers the question about a change to an unsaved drawing.
        editing.draw(30);
        await editing.settled();
        letGo = editing.disk.holdNextRead();
        editing.answer(changedOnDisk, "Reload");
      } else {
        letGo = editing.disk.holdNextRead();
        editing.keeping.touched(path);
      }
      editing.close();
      const looked = editing.state.looked;
      letGo();
      // Once the read ends, the editor looks whether it has closed, first.
      await vi.waitFor(() => {
        expect(editing.state.looked).toBeGreaterThan(looked);
      });
      expect(editing.said).toEqual([]);
      expect(editing.asked).toHaveLength(how === "Reload" ? 1 : 0);
      expect(editing.session.document.strokes).toHaveLength(
        how === "Reload" ? 2 : 1,
      );
    },
  );

  it("reads the file no more once the editor has closed, as over the question about a change", async () => {
    const editing = await editor({ existing: { strokes: [stroke(10)] } });
    editing.draw(30);
    editing.disk.bytes = await fileOf({ strokes: [stroke(50)] });
    await editing.settled();
    expect(editing.asked.map(({ title }) => title)).toEqual([changedOnDisk]);
    const reads = editing.disk.reads;
    // Closing dismisses the question, which looks at the file again while the
    // editor is open, and a report after it reads nothing either, as a read
    // would start at once.
    editing.close();
    editing.keeping.touched(path);
    expect(editing.disk.reads).toBe(reads);
  });

  it.each(["closes", "is retired"] as const)(
    "says nothing and saves nothing when the editor %s while it asks whether to change a symbol everywhere",
    async (how) => {
      const editing = await editor({
        existing: { strokes: [stroke(10)] },
        uses: { links: 3, notes: 2 },
      });
      editing.draw(30);
      const saving = editing.keeping.saveAndClose();
      expect(editing.open.size).toBe(1);
      // As Inkline unloading does: retiring closes the editor, and with it
      // the question.
      if (how === "is retired") editing.keeping.retire();
      editing.close();
      await saving;
      expect(editing.writes).toHaveLength(0);
      expect(editing.said).toEqual([]);
      expect(editing.calls).not.toContain("refocus");
      expect(editing.calls).not.toContain("finish");
    },
  );

  it("does not go on to the next symbol once Save and close, waiting on the same save, has closed the editor", async () => {
    const editing = await editor({ existing: { strokes: [stroke(10)] } });
    editing.draw(30);
    const writing = gate();
    editing.hooks.beforeWrite = () => writing.wait;
    const closing = editing.keeping.saveAndClose();
    await vi.waitFor(() => {
      expect(editing.keeping.saving).toBe(true);
    });
    const advance = vi.fn();
    const next = editing.keeping.saveAndNext(advance);
    writing.open();
    await Promise.all([closing, next]);
    expect(editing.writes).toHaveLength(1);
    expect(editing.calls.filter((call) => call === "finish")).toHaveLength(1);
    expect(advance).not.toHaveBeenCalled();
  });
});

/** The symbol a draft opened as a new symbol was kept for, whose file is gone. */
const gateTarget: DraftTarget = { kind: "file", path: "Symbols/gate.ink.png" };

/**
 * A draft of gate.ink.png as an earlier load of Inkline kept it, with what it
 * said of that file, for Recover drafts to open as a new symbol.
 */
function gateDraft(): Draft {
  return {
    id: "found",
    target: gateTarget,
    strokes: [stroke(10)],
    base: { kind: "none" },
    fingerprint: "gate's file",
    drawing: "gate's drawing",
    savedAt: Date.now(),
    gridOrigin: 0,
  };
}

/**
 * The points of a first save that makes a file: it has claimed the path it is
 * about to make, written the file there, and made it, which the editor then
 * holds.
 */
type FirstSavePoint = "claimed" | "written" | "made";

/**
 * An editor opened on gate.ink.png's draft as a new symbol, as `recoverDraft`
 * in opening.ts opens it, with `recoveredTarget` for its draft. Its first save
 * goes as that one's does: it claims `path`, the file it is about to make, and
 * keeps the draft, then writes the file and makes it, holds it, and keeps the
 * draft again. `refused` refuses it once it has claimed the path, as when
 * another symbol came there, and the claim goes back. `stalls` says, at every
 * save, that it waits for Obsidian. A later save writes over the file. `at`
 * runs at each point, which a crash could stop it at. `found` is the draft,
 * and `trimsErasers` has each save leave its erasers out.
 */
async function recovering(
  store: DraftStore,
  at: (point: FirstSavePoint) => void,
  {
    refused = false,
    stalls = false,
    found = gateDraft(),
    trimsErasers = false,
  } = {},
) {
  let claim: CreatedFile | undefined;
  let made: string | undefined;
  expect(store.put(found)).toBe(true);
  // As the question that offered it held it.
  store.hold(found.id);
  const editing = await editor({
    drafts: {
      store,
      target: () => recoveredTarget(found.target, made, claim),
      recover: found,
    },
    trimsErasers,
    write:
      (disk) =>
      async (bytes, _record, keepDraft, holds, _name, _check, wait) => {
        if (stalls) wait.told(true);
        if (made !== undefined) {
          disk.bytes = bytes;
          return true;
        }
        const fingerprint = await fingerprintOf(bytes);
        const before = claim;
        claim = { path, fingerprint };
        keepDraft();
        at("claimed");
        if (refused) {
          claim = before;
          keepDraft();
          throw new Error("the folder already has an ink named one");
        }
        disk.bytes = bytes;
        at("written");
        made = path;
        holds(fingerprint);
        keepDraft();
        at("made");
        return true;
      },
  });
  await editing.keeping.offerDraft();
  return editing;
}

/**
 * What a later load of Inkline offers of the drafts in `storage`, as after a
 * crash now: by the fingerprint each says its file had, those that its editor
 * of gate.ink.png offers, and those that its editor of the file at `path`,
 * the one the first save makes, does.
 */
function laterLoad(storage: VaultStorage): {
  gate: (string | null)[];
  made: (string | null)[];
} {
  const store = new DraftStore(storage);
  const prints = (target: DraftTarget): (string | null)[] =>
    store.forTarget(target).map(({ fingerprint }) => fingerprint ?? null);
  return { gate: prints(gateTarget), made: prints({ kind: "file", path }) };
}

/** A fingerprint of what the file at `path` holds. */
async function heldPrint(disk: SymbolOnDisk): Promise<string> {
  if (disk.bytes === undefined) throw new Error("no file");
  return fingerprintOf(disk.bytes);
}

/** A base layer, as a file with one opens with. */
const layer = { x: 0, y: 0, width: 4, height: imageHeight, png: pixels };

/** Has `editing` go on as if its file opened with {@link layer}, which needs a canvas. */
function openBase({ session }: Awaited<ReturnType<typeof editor>>): void {
  const opened = { strokes: [stroke(10)], base: layer };
  session.replace(opened);
  session.markSaved(opened);
}

describe("Keeping a base layer as a save writes it", () => {
  it("keeps it in the draft kept for the write, and in the drawing once saved", async () => {
    const store = new DraftStore(new MemoryStorage());
    const written = { ...layer, width: 2 };
    const decoded: unknown[] = [];
    const editing = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: { store },
      writesBase: written,
      decode: (base) => {
        decoded.push(base);
        return Promise.resolve({ ...base, image: {} as OffscreenCanvas });
      },
    });
    openBase(editing);
    editing.draw(30);
    const before = editing.session.document;
    let kept: Draft["base"] | undefined;
    editing.hooks.beforeWrite = () => {
      kept = store.list()[0]?.base;
      return Promise.resolve();
    };
    await editing.keeping.saveOnly();
    expect(decoded).toEqual([written]);
    // As a crash during the write would leave it, to line up with the file.
    expect(kept).toEqual({ kind: "kept", layer: written });
    expect(editing.session.document.base).toEqual(written);
    expect(editing.session.document.strokes).toBe(before.strokes);
    expect(editing.session.dirty).toBe(false);
    expect(store.list()).toEqual([]);
    // Before the save, the drawing had the base layer it opened with.
    editing.session.undo();
    expect(editing.session.document.base).toBe(layer);
  });

  it("keeps the drawing's own in a draft kept during the write once a saved stroke is undone", async () => {
    const store = new DraftStore(new MemoryStorage());
    const written = { ...layer, width: 2 };
    const editing = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: { store },
      writesBase: written,
      decode: (base) =>
        Promise.resolve({ ...base, image: {} as OffscreenCanvas }),
    });
    openBase(editing);
    editing.draw(30);
    const kept: (Draft["base"] | undefined)[] = [];
    editing.hooks.beforeWrite = () => {
      // Over the strokes saved, the written layer gives the same image.
      editing.draw(40);
      kept.push(store.list()[0]?.base);
      // Without the stroke saved over it, it can lack what that covered.
      editing.session.undo();
      editing.session.undo();
      editing.keeping.keepDraft();
      kept.push(store.list()[0]?.base);
      return Promise.resolve();
    };
    await editing.keeping.saveOnly();
    expect(kept).toEqual([
      { kind: "kept", layer: written },
      { kind: "kept", layer },
    ]);
    expect(editing.session.document.base).toBe(layer);
    expect(store.list()[0]?.base).toEqual({ kind: "kept", layer });
  });

  it("leaves the drawing and its draft as they were when the write fails", async () => {
    const store = new DraftStore(new MemoryStorage());
    const editing = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: { store },
      writesBase: { ...layer, width: 2 },
      decode: (base) =>
        Promise.resolve({ ...base, image: {} as OffscreenCanvas }),
    });
    openBase(editing);
    editing.draw(30);
    const before = editing.session.document;
    editing.hooks.beforeWrite = () => Promise.reject(new Error("no"));
    await editing.keeping.saveOnly();
    expect(editing.said.at(-1)).toBe("Not saved: no");
    expect(editing.session.document).toBe(before);
    expect(editing.session.dirty).toBe(true);
    // The file still holds the base layer the drawing has.
    expect(store.list()[0]?.base).toEqual({ kind: "file" });
  });
});

describe("Keeping a base layer in the draft while the file holds another drawing", () => {
  const replacement = { strokes: [stroke(50)] };

  /** An editor with unsaved strokes over a base layer its file holds. */
  async function overBase() {
    const store = new DraftStore(new MemoryStorage());
    const existing = { strokes: [stroke(10)] };
    const editing = await editor({ existing, drafts: { store } });
    openBase(editing);
    editing.draw(30);
    const base = () => store.list()[0]?.base;
    expect(base()).toEqual({ kind: "file" });
    return { editing, store, base, existing };
  }

  it("keeps it from the change's being noticed until the drawing is saved over it", async () => {
    const { editing, store, base } = await overBase();
    editing.disk.bytes = await fileOf(replacement);
    await editing.settled();
    // Before the question is answered, as Obsidian can close meanwhile.
    expect(base()).toEqual({ kind: "kept", layer });
    editing.dismiss(changedOnDisk);
    await editing.settled();
    editing.draw(40);
    expect(base()).toEqual({ kind: "kept", layer });
    // A save asks again. Keep mine goes by the file until the save is done.
    await editing.keeping.saveOnly();
    expect(base()).toEqual({ kind: "kept", layer });
    editing.hooks.beforeWrite = () => Promise.reject(new Error("no"));
    editing.answer(changedOnDisk, "Keep mine");
    await vi.waitFor(() => {
      expect(editing.said.at(-1)).toBe("Not saved: no");
    });
    await editing.settled();
    editing.draw(60);
    expect(base()).toEqual({ kind: "kept", layer });
    delete editing.hooks.beforeWrite;
    await editing.keeping.saveOnly();
    expect(store.list()).toEqual([]);
    editing.draw(70);
    expect(base()).toEqual({ kind: "file" });
  });

  it("goes by the file again once the change is undone, and through one to the text alone", async () => {
    const { editing, base, existing } = await overBase();
    editing.disk.bytes = await fileOf(existing, { reading: ["kel"] });
    await editing.settled();
    expect(base()).toEqual({ kind: "file" });
    const bytes = editing.disk.bytes;
    editing.disk.bytes = await fileOf(replacement);
    await editing.settled();
    expect(base()).toEqual({ kind: "kept", layer });
    editing.disk.bytes = bytes;
    await editing.settled();
    expect(base()).toEqual({ kind: "file" });
  });

  it("keeps it for a file that cannot be read, and for what a save cut short left", async () => {
    const unreadable = await overBase();
    unreadable.editing.disk.bytes = pixels.slice(0, 40);
    await unreadable.editing.settled();
    expect(unreadable.base()).toEqual({ kind: "kept", layer });

    const { editing, base } = await overBase();
    editing.hooks.cutShort = pixels.slice(0, 40);
    await editing.keeping.saveOnly();
    expect(base()).toEqual({ kind: "kept", layer });
    await editing.settled();
    editing.draw(40);
    expect(base()).toEqual({ kind: "kept", layer });
  });
});

/** What the status line says as the file is deleted, in a tab and elsewhere. */
const deleted = {
  tab: "The file was deleted; the editor closes unless it comes back",
  open: "The file was deleted; saving makes it again",
};

describe("Keeping a drawing whose file is deleted", () => {
  type Editing = Awaited<ReturnType<typeof editor>>;

  /** An editor in a tab on a file of one stroke, with the store of its drafts. */
  async function inTab(setup: Setup = {}) {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage);
    const editing = await editor({
      existing: { strokes: [stroke(10)] },
      drafts: { store },
      inTab: true,
      ...setup,
    });
    editing.keeping.holdDraft();
    return { editing, store, storage };
  }

  /** Deletes the file, reports it, and waits for the editor to see it. */
  async function remove(editing: Editing): Promise<void> {
    editing.disk.bytes = undefined;
    const waits = editing.timed.length;
    editing.keeping.touched(path);
    await vi.waitFor(() => {
      expect(editing.timed.length).toBeGreaterThan(waits);
    });
  }

  /** Runs out the wait begun at `index`, or else the latest. */
  async function runOut(editing: Editing, index = -1): Promise<void> {
    const wait = editing.timed.at(index);
    if (wait === undefined) throw new Error("nothing waits");
    expect(wait.delay).toBe(fileReturnWait);
    const { looked } = editing.state;
    const { reads } = editing.disk;
    wait.then();
    // Put off, or not the latest, it reads nothing.
    if (editing.disk.reads === reads) return;
    await vi.waitFor(() => {
      expect(editing.state.looked).toBeGreaterThan(looked + 1);
    });
  }

  it("stays open, for saving to make the file again, in the quick editor", async () => {
    const editing = await editor({ existing: { strokes: [stroke(10)] } });
    editing.draw(30);
    editing.disk.bytes = undefined;
    await editing.settled();
    expect(editing.said).toEqual([deleted.open]);
    expect(editing.timed).toHaveLength(0);
    await editing.keeping.saveOnly();
    expect((await heldBy(editing.disk.bytes)).strokes).toBe(2);
    expect(editing.state.closing).toBe(false);
  });

  it("closes a tab once the file stays gone, with no draft where nothing is unsaved", async () => {
    const { editing, store } = await inTab();
    await remove(editing);
    expect(editing.said).toEqual([deleted.tab]);
    expect(editing.calls).not.toContain("closeDeleted");
    await runOut(editing);
    expect(editing.calls.filter((call) => call === "closeDeleted")).toEqual([
      "closeDeleted",
    ]);
    expect(store.list()).toEqual([]);
    expect(editing.notices).toEqual([]);
  });

  it("keeps a draft of what is unsaved before it closes: strokes, one still being drawn, a name, and text", async () => {
    const fields = new Fields();
    const { editing, store, storage } = await inTab({ fields });
    editing.draw(30);
    editing.nameField.value = "tower";
    fields.type("reading", "kel");
    editing.session.begin({ x: 60, y: 40 });
    await remove(editing);
    // Stored by the time the editor is told to close, not after.
    let atClose: Draft[] = [];
    const push = editing.calls.push.bind(editing.calls);
    editing.calls.push = (...calls) => {
      if (calls.includes("closeDeleted")) {
        atClose = new DraftStore(storage).list();
      }
      return push(...calls);
    };
    await runOut(editing);
    expect(atClose).toHaveLength(1);
    expect(atClose[0]?.strokes).toHaveLength(3);
    expect(atClose[0]?.name).toBe("tower");
    expect(atClose[0]?.text).toEqual({ reading: "kel" });
    // Let go of, so that Recover drafts lists it.
    const offered = store.forTarget({ kind: "file", path });
    expect(offered.map(({ id }) => id)).toEqual([editing.keeping.draftId]);
    expect(offered[0]?.strokes).toHaveLength(3);
  });

  it("keeps the base layer in the draft, which the deleted file took with it", async () => {
    const { editing, store } = await inTab();
    openBase(editing);
    editing.draw(30);
    // While the file is there, the draft goes by it.
    expect(store.list()[0]?.base.kind).toBe("file");
    await remove(editing);
    expect(store.list()[0]?.base).toEqual({ kind: "kept", layer });
    await runOut(editing);
    expect(editing.calls).toContain("closeDeleted");
    expect(store.list()[0]?.base).toEqual({ kind: "kept", layer });
  });

  it("keeps that base layer for a file that comes back with another drawing, through the editor's closing", async () => {
    const { editing, store } = await inTab();
    openBase(editing);
    editing.draw(30);
    await remove(editing);
    const replacement = { strokes: [stroke(50)] };
    editing.disk.bytes = await fileOf(replacement);
    await editing.settled();
    editing.dismiss(changedOnDisk);
    await editing.settled();
    editing.draw(60);
    editing.keeping.retire();
    editing.close();
    const [draft] = store.list();
    if (draft === undefined) throw new Error("no draft");
    expect(draft.strokes).toHaveLength(3);
    expect(restoreDraft(replacement, draft).base).toEqual(layer);
  });

  it("stays open for a file that comes back while the wait's last look reads it", async () => {
    const { editing } = await inTab();
    const bytes = editing.disk.bytes;
    editing.draw(30);
    await remove(editing);
    const release = editing.disk.holdNextRead();
    editing.timed.at(-1)?.then();
    // Reported while that look, which found nothing, has yet to end.
    editing.disk.bytes = bytes;
    const { reads } = editing.disk;
    editing.keeping.touched(path);
    expect(editing.disk.reads).toBe(reads);
    release();
    await editing.settled();
    expect(editing.calls).not.toContain("closeDeleted");
    expect(editing.session.document.strokes).toHaveLength(2);
    // What that look began ends with the file's being back.
    for (const wait of editing.timed.keys()) await runOut(editing, wait);
    expect(editing.calls).not.toContain("closeDeleted");
  });

  it("waits again for a file reported during the wait's last look and gone still", async () => {
    const { editing } = await inTab();
    await remove(editing);
    const release = editing.disk.holdNextRead();
    editing.timed.at(-1)?.then();
    editing.keeping.touched(path);
    const { reads } = editing.disk;
    release();
    await vi.waitFor(() => {
      expect(editing.disk.reads).toBeGreaterThan(reads);
    });
    await editing.settled();
    expect(editing.calls).not.toContain("closeDeleted");
    await runOut(editing);
    expect(editing.calls).toContain("closeDeleted");
  });

  it("stays open for a file that comes back meanwhile, the same or another, and takes the other in or asks", async () => {
    const same = await inTab();
    const bytes = same.editing.disk.bytes;
    same.editing.draw(30);
    await remove(same.editing);
    same.editing.disk.bytes = bytes;
    await same.editing.settled();
    await runOut(same.editing);
    expect(same.editing.state.closing).toBe(false);
    expect(same.editing.session.document.strokes).toHaveLength(2);
    expect(same.editing.asked).toEqual([]);

    // Not reported yet, as the wait runs out: the editor looks for itself.
    const unreported = await inTab();
    await remove(unreported.editing);
    unreported.editing.disk.bytes = await fileOf({
      strokes: [stroke(50), stroke(60)],
    });
    await runOut(unreported.editing);
    await vi.waitFor(() => {
      expect(unreported.editing.session.document.strokes).toHaveLength(2);
    });
    expect(unreported.editing.state.closing).toBe(false);

    const asking = await inTab();
    asking.editing.draw(30);
    await remove(asking.editing);
    asking.editing.disk.bytes = await fileOf({ strokes: [stroke(50)] });
    await asking.editing.settled();
    expect(asking.editing.asked.map(({ title }) => title)).toEqual([
      changedOnDisk,
    ]);
    await runOut(asking.editing);
    expect(asking.editing.state.closing).toBe(false);
  });

  it("waits afresh for a file that comes back and goes again", async () => {
    const { editing } = await inTab();
    const bytes = editing.disk.bytes;
    await remove(editing);
    editing.disk.bytes = bytes;
    await editing.settled();
    // Gone again, though not reported yet, as the first wait runs out.
    editing.disk.bytes = undefined;
    const { reads } = editing.disk;
    await runOut(editing, 0);
    expect(editing.disk.reads).toBe(reads);
    await remove(editing);
    expect(editing.timed).toHaveLength(2);
    await runOut(editing, 0);
    expect(editing.calls).not.toContain("closeDeleted");
    await runOut(editing, 1);
    expect(editing.calls).toContain("closeDeleted");
  });

  it("leaves a save that is running as the wait ends to end, and stays open if it made the file again", async () => {
    const { editing } = await inTab();
    editing.draw(30);
    const writing = gate();
    editing.hooks.beforeWrite = () => writing.wait;
    await remove(editing);
    const saving = editing.keeping.saveOnly();
    await vi.waitFor(() => {
      expect(editing.keeping.saving).toBe(true);
    });
    await runOut(editing);
    expect(editing.calls).not.toContain("closeDeleted");
    writing.open();
    await saving;
    await editing.settled();
    expect(editing.said.at(-1)).toBe("Saved");
    expect((await heldBy(editing.disk.bytes)).strokes).toBe(2);
    expect(editing.state.closing).toBe(false);
    for (const wait of editing.timed.keys()) await runOut(editing, wait);
    expect(editing.state.closing).toBe(false);
  });

  it("closes after a save that ran through the wait could not make the file again", async () => {
    const writing = gate();
    const { editing, store } = await inTab({
      write: () => async () => {
        await writing.wait;
        throw new Error("the disk is full");
      },
    });
    editing.draw(30);
    await remove(editing);
    const saving = editing.keeping.saveOnly();
    await vi.waitFor(() => {
      expect(editing.keeping.saving).toBe(true);
    });
    await runOut(editing);
    writing.open();
    await saving;
    expect(editing.state.closing).toBe(false);
    // Once for the save's end, and once for the wait that ran out during it.
    await vi.waitFor(() => {
      expect(editing.timed).toHaveLength(3);
    });
    // The line goes on saying why the save failed (#414).
    expect(editing.said.at(-1)).toBe("Not saved: the disk is full");
    await runOut(editing, 1);
    expect(editing.calls).not.toContain("closeDeleted");
    await runOut(editing);
    expect(editing.calls).toContain("closeDeleted");
    expect(store.list()[0]?.strokes).toHaveLength(2);
  });

  it("closes over the question about a change, which loses nothing", async () => {
    const { editing, store } = await inTab();
    editing.draw(30);
    editing.disk.bytes = await fileOf({ strokes: [stroke(50)] });
    await editing.settled();
    expect(editing.open.size).toBe(1);
    await remove(editing);
    await runOut(editing);
    expect(editing.calls).toContain("closeDeleted");
    expect(editing.open.size).toBe(0);
    expect(store.list()[0]?.strokes).toHaveLength(2);
  });

  it("stays open while storage refuses the draft, and closes at a later report once it is kept", async () => {
    const { editing, storage, store } = await inTab();
    const key = `inkline-draft:${editing.keeping.draftId}`;
    storage.refused.add(key);
    editing.draw(30);
    await remove(editing);
    await runOut(editing);
    expect(editing.calls).not.toContain("closeDeleted");
    expect(editing.said.at(-1)).toBe(deleted.open);
    expect(editing.keeping.unsaved).toBe(true);
    storage.refused.delete(key);
    await remove(editing);
    await runOut(editing);
    expect(editing.calls).toContain("closeDeleted");
    expect(store.list()[0]?.strokes).toHaveLength(2);
  });

  it("does nothing more once the tab has closed while it waits", async () => {
    const { editing } = await inTab();
    await remove(editing);
    const { reads } = editing.disk;
    editing.keeping.retire();
    editing.close();
    editing.timed.at(-1)?.then();
    expect(editing.disk.reads).toBe(reads);
    expect(editing.calls).not.toContain("closeDeleted");
  });
});

describe("Keeping a draft opened as a new symbol", () => {
  it("keeps it for its old symbol, as found, until the first save has made a file, and then for that file", async () => {
    const storage = new MemoryStorage();
    const seen = new Map<FirstSavePoint, ReturnType<typeof laterLoad>>();
    const editing = await recovering(new DraftStore(storage), (point) => {
      seen.set(point, laterLoad(storage));
    });
    // The editor's own draft took the place of the one found.
    expect(laterLoad(storage)).toEqual({ gate: ["gate's file"], made: [] });
    editing.draw(30);
    await editing.keeping.saveOnly();
    expect(editing.said.at(-1)).toBe("Saved");
    // A draft that named the path before the file was there would be offered
    // as its own by whatever came there instead (#487).
    expect(Object.fromEntries(seen)).toEqual({
      claimed: { gate: ["gate's file"], made: [] },
      written: { gate: ["gate's file"], made: [] },
      made: { gate: [], made: [await heldPrint(editing.disk)] },
    });
    // Saved, nothing is left to keep.
    expect(laterLoad(storage)).toEqual({ gate: [], made: [] });
  });

  it("keeps it for its old symbol through a first save refused at the path it claimed", async () => {
    const storage = new MemoryStorage();
    const seen = new Map<FirstSavePoint, ReturnType<typeof laterLoad>>();
    const editing = await recovering(
      new DraftStore(storage),
      (point) => {
        seen.set(point, laterLoad(storage));
      },
      { refused: true },
    );
    editing.draw(30);
    await editing.keeping.saveOnly();
    expect(editing.said.at(-1)).toBe(
      "Not saved: the folder already has an ink named one",
    );
    expect(Object.fromEntries(seen)).toEqual({
      claimed: { gate: ["gate's file"], made: [] },
    });
    expect(laterLoad(storage)).toEqual({ gate: ["gate's file"], made: [] });
  });

  it.each([
    ["is refused", true],
    ["makes its file", false],
  ])(
    "keeps it for its old symbol as Inkline unloads during the first save, for a load meanwhile, and settles it as that save, which %s, ends",
    async (_ends, refused) => {
      const storage = new MemoryStorage();
      let meanwhile: ReturnType<typeof laterLoad> | undefined;
      const editing = await recovering(
        new DraftStore(storage),
        (point) => {
          if (point !== "claimed") return;
          // Turned off and on again, as an update does, so that the next load
          // reads the draft while this save still runs.
          expect(editing.keeping.retire()).toBe(true);
          meanwhile = laterLoad(storage);
        },
        { refused },
      );
      editing.draw(30);
      await editing.keeping.saveOnly();
      expect(meanwhile).toEqual({ gate: ["gate's file"], made: [] });
      expect(laterLoad(storage)).toEqual(
        refused
          ? { gate: ["gate's file"], made: [] }
          : { gate: [], made: [await heldPrint(editing.disk)] },
      );
    },
  );

  it("keeps the erasers of a base layer it cannot show, which the first save leaves out, until that save has made a file", async () => {
    const store = new DraftStore(new MemoryStorage());
    const eraser: Stroke = { ...stroke(30), tool: "eraser" };
    const seen = new Map<FirstSavePoint, Pick<Draft, "base" | "strokes">>();
    const editing = await recovering(
      store,
      (point) => {
        const [draft] = store.list();
        if (draft === undefined) throw new Error("no draft");
        seen.set(point, { base: draft.base, strokes: draft.strokes });
      },
      {
        found: {
          ...gateDraft(),
          strokes: [stroke(10), eraser],
          base: { kind: "file" },
        },
        trimsErasers: true,
      },
    );
    await editing.keeping.saveOnly();
    expect(editing.said.at(-1)).toBe("Saved");
    // Restored on its old symbol after a crash, the draft still cuts that
    // symbol's base layer. The file this save makes has none to cut.
    const asFound = { base: { kind: "file" }, strokes: [stroke(10), eraser] };
    expect(Object.fromEntries(seen)).toEqual({
      claimed: asFound,
      written: asFound,
      made: { base: { kind: "none" }, strokes: [stroke(10)] },
    });
  });

  it("says to recover it from the list of drafts while the first save waits for Obsidian, and to open the symbol once it has its file", async () => {
    const editing = await recovering(
      new DraftStore(new MemoryStorage()),
      () => undefined,
      { stalls: true },
    );
    editing.draw(30);
    await editing.keeping.saveOnly();
    expect(editing.waiting.at(-1)).toContain(
      "Your strokes are safe in a draft, so if nothing changes, restart Obsidian and run Inkline: Recover drafts.",
    );
    editing.draw(50);
    await editing.keeping.saveOnly();
    expect(editing.waiting.at(-1)).toContain(
      "restart Obsidian and open this ink again.",
    );
  });
});

/** The file that an interrupted first save made, as a later save finds it. */
interface ClaimedFile {
  /** What it holds: another drawing than the editor's, unless given. */
  readonly bytes?: Uint8Array;
  uses: SymbolUses;
  /** Whether it changed, so that a save leaves it and makes another. */
  changed?: boolean;
  /** Runs once the file is the symbol's and a save is to write it. */
  beforeWrite?: () => void;
}

/**
 * An editor of a new symbol with a stroke drawn, whose first save takes over
 * `claimed`, as the host's does once a draft that names it is restored: it
 * tells how notes use the file, and only then makes it the symbol's. `reading`
 * runs as the host reads it. The uses are also the symbol's once it has a file.
 */
async function takingOver(
  claimed: ClaimedFile,
  reading: () => void = () => undefined,
) {
  const bytes = claimed.bytes ?? (await fileOf({ strokes: [stroke(10)] }));
  const store = new DraftStore(new MemoryStorage());
  let made = false;
  const editing = await editor({
    drafts: { store, target: () => ({ kind: "new", note: "Editor.md" }) },
    uses: () => (made ? claimed.uses : { links: 0, notes: 0 }),
    write:
      (disk) =>
      async (saved, _record, _keep, holds, _name, check, _wait, takes) => {
        if (!made && claimed.changed === true) {
          made = true;
          disk.bytes = saved;
          return true;
        }
        if (!made) {
          const drawing = await drawingOf(bytes);
          reading();
          takes({ name: "one", drawing, uses: claimed.uses });
          made = true;
          disk.bytes = bytes;
          holds(await fingerprintOf(bytes));
        }
        claimed.beforeWrite?.();
        await check();
        disk.bytes = saved;
        return true;
      },
  });
  editing.draw(30);
  editing.draw(50);
  return { ...editing, store };
}

describe("Taking over the file that an interrupted first save made", () => {
  const title = "Change one everywhere?";
  const twice: SymbolUses = { links: 2, notes: 1 };

  it.each(["Save", "Save and close", "Next"] as const)(
    "asks before %s changes one used more than once, takes nothing over for Keep editing, and goes on once Replace is chosen",
    async (how) => {
      const editing = await takingOver({ uses: twice });
      const advance = vi.fn();
      const save = (): Promise<void> => {
        if (how === "Save") return editing.keeping.saveOnly();
        if (how === "Save and close") return editing.keeping.saveAndClose();
        return editing.keeping.saveAndNext(advance);
      };
      await save();
      expect(editing.asked.map((asking) => asking.title)).toEqual([title]);
      expect(editing.asked[0]?.content).toContain(
        "one is used 2 times, in 1 note.",
      );
      editing.dismiss(title);
      await vi.waitFor(() => {
        expect(editing.said.at(-1)).toBe("Not saved: kept editing");
      });
      // Nothing was written, and the file is not this symbol's yet.
      expect(editing.disk.bytes).toBeUndefined();
      expect(editing.notices).toEqual([]);
      expect(editing.store.list()).toMatchObject([
        { target: { kind: "new", note: "Editor.md" } },
      ]);
      // It asks again, and Replace goes on with what was asked for.
      await save();
      expect(editing.asked).toHaveLength(2);
      expect(editing.disk.bytes).toBeUndefined();
      editing.answer(title, "Replace");
      await vi.waitFor(() => {
        expect(editing.said).toContain("Saved");
      });
      await vi.waitFor(() => {
        expect(editing.calls.includes("finish")).toBe(how === "Save and close");
        expect(advance).toHaveBeenCalledTimes(how === "Next" ? 1 : 0);
      });
      expect(editing.asked).toHaveLength(2);
      expect((await heldBy(editing.disk.bytes)).strokes).toBe(2);
      expect(editing.store.list()).toEqual([]);
    },
  );

  it("goes by the uses at each save, as the file is found", async () => {
    const claimed: ClaimedFile = { uses: twice };
    const editing = await takingOver(claimed);
    await editing.keeping.saveOnly();
    editing.dismiss(title);
    claimed.uses = { links: 1, notes: 1 };
    await editing.keeping.saveOnly();
    expect(editing.asked).toHaveLength(1);
    expect((await heldBy(editing.disk.bytes)).strokes).toBe(2);
  });

  it.each([
    ["used once", { uses: { links: 1, notes: 1 } }],
    ["used nowhere", { uses: { links: 0, notes: 0 } }],
    [
      "holding only a part of a write cut short",
      { uses: twice, bytes: pixels.slice(0, 20) },
    ],
  ])("asks nothing about one %s", async (_what, claimed: ClaimedFile) => {
    const editing = await takingOver(claimed);
    await editing.keeping.saveOnly();
    expect(editing.asked).toEqual([]);
    expect((await heldBy(editing.disk.bytes)).strokes).toBe(2);
  });

  it("asks nothing about one that holds the drawing already, whatever text goes with it", async () => {
    const first = await takingOver({ uses: { links: 0, notes: 0 } });
    await first.keeping.saveOnly();
    const { bytes } = first.disk;
    if (bytes === undefined) throw new Error("no file");
    const editing = await takingOver({
      uses: twice,
      bytes: await writeText(bytes, "reading", ["ka"]),
    });
    await editing.keeping.saveOnly();
    expect(editing.asked).toEqual([]);
    expect(editing.said.at(-1)).toBe("Saved");
  });

  it("asks by what the file holds after a save that took it over failed, though undone to the empty drawing it opened with", async () => {
    const claimed: ClaimedFile = {
      uses: { links: 1, notes: 1 },
      beforeWrite: () => {
        throw new Error("the disk is gone");
      },
    };
    const editing = await takingOver(claimed);
    await editing.keeping.saveOnly();
    expect(editing.said.at(-1)).toBe("Not saved: the disk is gone");
    const held = editing.disk.bytes;
    delete claimed.beforeWrite;
    claimed.uses = twice;
    while (editing.session.undo()) editing.keeping.keepDraft();
    expect(editing.session.dirty).toBe(false);
    await editing.keeping.saveOnly();
    // By the file's own name, as the editor still has none.
    expect(editing.asked.map((asking) => asking.title)).toEqual([title]);
    expect(editing.disk.bytes).toBe(held);
    editing.dismiss(title);
  });

  it("asks by the file's name after a save that took it over failed and a change to the file was reloaded", async () => {
    const claimed: ClaimedFile = {
      uses: { links: 1, notes: 1 },
      beforeWrite: () => {
        throw new Error("the disk is gone");
      },
    };
    const editing = await takingOver(claimed);
    expect(editing.keeping.displayName).toBe("New ink");
    await editing.keeping.saveOnly();
    delete claimed.beforeWrite;
    claimed.uses = twice;
    editing.disk.bytes = await fileOf({ strokes: [stroke(80)] });
    editing.keeping.touched(path);
    await vi.waitFor(() => {
      expect(editing.asked.map((asking) => asking.title)).toEqual([
        changedOnDisk,
      ]);
    });
    editing.answer(changedOnDisk, "Reload");
    await vi.waitFor(() => {
      expect(editing.said.at(-1)).toBe("Reloaded: the file changed on disk");
    });
    editing.draw(45);
    const saving = editing.keeping.saveOnly();
    expect(editing.asked.at(-1)?.title).toBe(title);
    expect(editing.asked.at(-1)?.content).toContain("one is used 2 times");
    // As the question before closing names it too.
    expect(editing.keeping.displayName).toBe("one");
    editing.dismiss(title);
    await saving;
  });

  it("asks nothing as it finishes a save that failed with the drawing the file holds", async () => {
    const first = await takingOver({ uses: { links: 0, notes: 0 } });
    await first.keeping.saveOnly();
    const { bytes } = first.disk;
    if (bytes === undefined) throw new Error("no file");
    const claimed: ClaimedFile = {
      uses: twice,
      bytes,
      beforeWrite: () => {
        throw new Error("the disk is gone");
      },
    };
    const editing = await takingOver(claimed);
    await editing.keeping.saveOnly();
    delete claimed.beforeWrite;
    await editing.keeping.saveOnly();
    expect(editing.asked).toEqual([]);
    expect(editing.said.at(-1)).toBe("Saved");
  });

  it("asks again about a file made instead of one that changed after Replace was chosen for it", async () => {
    const claimed: ClaimedFile = { uses: twice };
    const editing = await takingOver(claimed);
    await editing.keeping.saveOnly();
    claimed.changed = true;
    editing.answer(title, "Replace");
    await vi.waitFor(() => {
      expect(editing.said.at(-1)).toBe("Saved");
    });
    const made = editing.disk.bytes;
    editing.draw(70);
    const saving = editing.keeping.saveOnly();
    expect(editing.asked).toHaveLength(2);
    expect(editing.disk.bytes).toBe(made);
    editing.answer(title, "Replace");
    await saving;
    // Chosen for this one, it holds for the rest of the editor.
    editing.draw(90);
    await editing.keeping.saveOnly();
    expect(editing.asked).toHaveLength(2);
    expect((await heldBy(editing.disk.bytes)).strokes).toBe(4);
  });

  it("asks nothing and writes nothing once the editor retired while the file was read", async () => {
    const editing = await takingOver({ uses: twice }, () => {
      editing.keeping.retire();
    });
    await editing.keeping.saveOnly();
    expect(editing.asked).toEqual([]);
    expect(editing.disk.bytes).toBeUndefined();
    expect(editing.store.list()).toHaveLength(1);
  });
});
