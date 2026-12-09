import { describe, expect, it } from "vitest";
import {
  DraftStore,
  decodeDraft,
  draftBase,
  draftLifetime,
  draftOffer,
  draftVersion,
  offerQuestion,
  restoreDraft,
  restoresNothing,
  sameTarget,
  unshownBase,
  type Draft,
  type DraftTarget,
  type VaultStorage,
} from "../../../src/editor/drafts.ts";
import { readChunks } from "../../../src/format/png.ts";
import {
  limits,
  toBase64,
  type BaseLayer,
} from "../../../src/format/record.ts";
import type { InkDocument } from "../../../src/ink/document.ts";
import { finerGrid } from "../../../src/editor/guides.ts";
import { gridOriginOf, plainGrid } from "../../../src/editor/session.ts";
import { blank, encodePng } from "../../support/png.ts";
import { noise, paused } from "../../support/slices.ts";

const png = encodePng(blank(2, 2));
const layer: BaseLayer = { x: 0, y: 0, width: 32, height: 32, png };
const stroke = {
  tool: "pen",
  size: 256,
  points: [16, 32],
} as const;

/**
 * Local storage in memory, as Obsidian's `App` offers it: values go through
 * JSON, a falsy one removes the key, and a write past `quota` characters is
 * dropped without an error.
 */
class MemoryStorage implements VaultStorage {
  readonly values = new Map<string, string>();
  quota = Number.POSITIVE_INFINITY;
  /** Keys whose writes are dropped, whatever the quota. */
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
    const value = JSON.stringify(data);
    const others = [...this.values]
      .filter(([other]) => other !== key)
      .reduce((total, [, text]) => total + text.length, 0);
    if (this.refused.has(key) || others + value.length > this.quota) return;
    this.values.set(key, value);
  }

  get used(): number {
    return [...this.values.values()].reduce(
      (sum, text) => sum + text.length,
      0,
    );
  }

  /** The keys stored under a prefix. */
  keys(prefix: string): string[] {
    return [...this.values.keys()].filter((key) => key.startsWith(prefix));
  }
}

function draft(overrides: Partial<Draft> = {}): Draft {
  return {
    id: "a",
    target: { kind: "file", path: "001.ink.png" },
    strokes: [stroke],
    base: { kind: "file" },
    savedAt: 1000,
    ...overrides,
  };
}

/** The keys of the base layers stored. */
function baseKeys(storage: MemoryStorage): string[] {
  return storage.keys("inkline-draft-base:");
}

/** The base layers that the index lists, by the keys they are stored under. */
function indexedBases(storage: MemoryStorage): unknown {
  const keys = storage.loadLocalStorage("inkline-draft-bases");
  return Array.isArray(keys)
    ? keys.map((key) => `inkline-draft-base:${String(key)}`)
    : keys;
}

/** A PNG of noise, so that its pixels take room, as a picture's do. */
function noisePng(size: number): Uint8Array {
  return encodePng({ width: size, height: size, data: noise(size * size * 4) });
}

/** A draft keeping `png` as its base layer. */
function keeping(png: Uint8Array, overrides: Partial<Draft> = {}): Draft {
  return draft({
    base: { kind: "kept", layer: { ...layer, png } },
    ...overrides,
  });
}

describe("DraftStore", () => {
  it("keeps drafts by id and lists them newest first", () => {
    const store = new DraftStore(new MemoryStorage(), () => 5000);
    expect(store.put(draft({ id: "a", savedAt: 1000 }))).toBe(true);
    store.put(draft({ id: "b", savedAt: 3000 }));
    store.put(draft({ id: "a", savedAt: 2000 }));
    expect(store.list().map((item) => [item.id, item.savedAt])).toEqual([
      ["b", 3000],
      ["a", 2000],
    ]);
  });

  it("lists every symbol's drafts, other than those open editors hold", () => {
    const store = new DraftStore(new MemoryStorage(), () => 5000);
    store.put(draft({ id: "mine", savedAt: 3000 }));
    store.put(
      draft({ id: "gone", target: { kind: "file", path: "002.ink.png" } }),
    );
    store.put(
      draft({
        id: "new",
        savedAt: 2000,
        target: { kind: "new", note: "a.md" },
      }),
    );
    store.hold("mine");
    expect(store.unheld().map((item) => item.id)).toEqual(["new", "gone"]);
    store.release("mine");
    expect(store.unheld().map((item) => item.id)).toEqual([
      "mine",
      "new",
      "gone",
    ]);
    expect(store.unheld()).toEqual(store.list());
  });

  it("finds a symbol's drafts, other than those open editors hold", () => {
    const store = new DraftStore(new MemoryStorage(), () => 5000);
    store.put(draft({ id: "mine" }));
    store.put(draft({ id: "other", savedAt: 900 }));
    store.put(
      draft({ id: "elsewhere", target: { kind: "file", path: "002.ink.png" } }),
    );
    store.put(draft({ id: "new", target: { kind: "new", note: "a.md" } }));
    store.put(
      draft({
        id: "made",
        savedAt: 800,
        target: {
          kind: "new",
          note: "a.md",
          file: { path: "003.ink.png", fingerprint: "ab" },
        },
      }),
    );
    store.hold("mine");
    expect(
      store
        .forTarget({ kind: "file", path: "001.ink.png" })
        .map((item) => item.id),
    ).toEqual(["other"]);
    store.release("mine");
    expect(
      store
        .forTarget({ kind: "file", path: "001.ink.png" })
        .map((item) => item.id),
    ).toEqual(["mine", "other"]);
    // A new symbol whose first save made a file still belongs to its note.
    expect(
      store.forTarget({ kind: "new", note: "a.md" }).map((item) => item.id),
    ).toEqual(["new", "made"]);
  });

  it("removes only the draft asked for", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    store.put(draft({ id: "a" }));
    store.put(draft({ id: "b" }));
    store.remove("a");
    expect(store.list().map((item) => item.id)).toEqual(["b"]);
    store.remove("b");
    expect(storage.values.size).toBe(0);
  });

  it("says when a draft was kept, while a list would keep it, whichever store removed it", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    const other = new DraftStore(storage, () => 5000);
    expect(store.keptAt("a")).toBeUndefined();
    store.put(draft({ id: "a", savedAt: 1000 }));
    store.put(draft({ id: "b", savedAt: 2000 }));
    expect([store.keptAt("a"), other.keptAt("a")]).toEqual([1000, 1000]);
    other.remove("a");
    expect([store.keptAt("a"), store.keptAt("b")]).toEqual([undefined, 2000]);
    // Refused, it was never kept.
    storage.refused.add("inkline-draft:c");
    expect(store.put(draft({ id: "c" }))).toBe(false);
    expect(store.keptAt("c")).toBeUndefined();
    // Listed by no index, it cannot be found, and counts as gone.
    store.put(draft({ id: "d" }));
    storage.saveLocalStorage("inkline-drafts", ["b"]);
    expect(store.keptAt("d")).toBeUndefined();
    // Stored, but not as a draft of its own id, nor as one at all.
    storage.saveLocalStorage("inkline-drafts", ["b", "e", "f"]);
    storage.saveLocalStorage(
      "inkline-draft:e",
      storage.loadLocalStorage("inkline-draft:b"),
    );
    storage.saveLocalStorage("inkline-draft:f", "{");
    expect([store.keptAt("e"), store.keptAt("f")]).toEqual([
      undefined,
      undefined,
    ]);
  });

  it("counts an expired draft as gone before any list drops it, and drops nothing itself", () => {
    const storage = new MemoryStorage();
    let now = 1000;
    const store = new DraftStore(storage, () => now);
    store.put(draft({ id: "old", savedAt: 1000 }));
    store.put(draft({ id: "new", savedAt: 1000 + draftLifetime }));
    now = 1000 + draftLifetime;
    expect([store.keptAt("old"), store.keptAt("new")]).toEqual([
      1000,
      1000 + draftLifetime,
    ]);
    now += 1;
    // Expired, though still stored and listed, until a list drops it.
    expect(store.keptAt("old")).toBeUndefined();
    expect(storage.loadLocalStorage("inkline-drafts")).toEqual(["old", "new"]);
    expect(storage.keys("inkline-draft:")).toHaveLength(2);
    // Once one has, it is as gone.
    expect(store.list().map(({ id }) => id)).toEqual(["new"]);
    expect([store.keptAt("old"), store.keptAt("new")]).toEqual([
      undefined,
      1000 + draftLifetime,
    ]);
  });

  it("follows renames of the symbol, of the note a new one is in, and of the file its first save made", () => {
    const store = new DraftStore(new MemoryStorage(), () => 5000);
    store.put(draft({ id: "file", savedAt: 3000 }));
    store.put(
      draft({
        id: "new",
        savedAt: 2000,
        target: { kind: "new", note: "a.md" },
      }),
    );
    store.put(
      draft({
        id: "made",
        target: {
          kind: "new",
          note: "c.md",
          file: { path: "002.ink.png", fingerprint: "ab" },
        },
      }),
    );
    store.rename("001.ink.png", "Water.ink.png");
    store.rename("a.md", "b.md");
    store.rename("002.ink.png", "Fire.ink.png");
    expect(store.list().map((item) => item.target)).toEqual([
      { kind: "file", path: "Water.ink.png" },
      { kind: "new", note: "b.md" },
      {
        kind: "new",
        note: "c.md",
        file: { path: "Fire.ink.png", fingerprint: "ab" },
      },
    ]);
  });

  it("drops drafts older than their lifetime, and broken ones", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => draftLifetime + 2000);
    store.put(draft({ id: "old", savedAt: 1000 }));
    store.put(draft({ id: "fresh", savedAt: 3000 }));
    storage.saveLocalStorage("inkline-draft:broken", { version: 1 });
    storage.saveLocalStorage("inkline-drafts", ["old", "fresh", "broken", 7]);
    expect(store.list().map((item) => item.id)).toEqual(["fresh"]);
    expect([...storage.values.keys()].sort()).toEqual([
      "inkline-draft:fresh",
      "inkline-drafts",
    ]);
  });

  it("drops a draft with no strokes stored, and still lists the others", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    store.put(draft({ id: "good" }));
    const stored = storage.loadLocalStorage("inkline-draft:good");
    if (typeof stored !== "string") throw new Error("not stored as text");
    const { ink: _ink, ...envelope } = JSON.parse(stored) as Record<
      string,
      unknown
    >;
    storage.saveLocalStorage(
      "inkline-draft:broken",
      JSON.stringify({ ...envelope, id: "broken" }),
    );
    storage.saveLocalStorage("inkline-drafts", ["broken", "good"]);
    expect(store.list().map((item) => item.id)).toEqual(["good"]);
    expect(storage.keys("inkline-draft:")).toEqual(["inkline-draft:good"]);
  });

  it("says when storage refuses a draft, and keeps the one it would have replaced", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    expect(store.put(draft())).toBe(true);
    storage.quota = storage.used;
    const longer = draft({ strokes: [stroke, stroke] });
    expect(store.put(longer)).toBe(false);
    expect(store.list()).toEqual([draft()]);
    // A new draft that does not fit is not kept at all.
    expect(store.put(draft({ id: "b" }))).toBe(false);
    expect(store.list().map((item) => item.id)).toEqual(["a"]);
    storage.quota = Number.POSITIVE_INFINITY;
    expect(store.put(longer)).toBe(true);
    expect(store.list()).toEqual([longer]);
  });

  it("frees a draft that the index could not list", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    store.put(draft({ id: "a" }));
    storage.refused.add("inkline-drafts");
    expect(store.put(draft({ id: "b" }))).toBe(false);
    expect([...storage.values.keys()].sort()).toEqual([
      "inkline-draft:a",
      "inkline-drafts",
    ]);
    // A draft the index already lists needs no index write.
    expect(store.put(draft({ id: "a", savedAt: 2000 }))).toBe(true);
  });

  it("does not keep a draft that reading would refuse", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    store.put(draft());
    const many = draft({
      strokes: Array.from({ length: limits.strokes + 1 }, () => stroke),
    });
    expect(store.put(many)).toBe(false);
    const huge = new Uint8Array(limits.baseBytes + 1);
    huge.set(png);
    expect(
      store.put(
        draft({ base: { kind: "kept", layer: { ...layer, png: huge } } }),
      ),
    ).toBe(false);
    expect(storage.keys("inkline-draft-base:")).toEqual([]);
    expect(store.list()).toEqual([draft()]);
  });

  it("stores a kept base layer once, and drops it once no draft uses it", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    const kept = { kind: "kept", layer } as const;
    for (let count = 1; count <= 5; count++) {
      const strokes = Array.from({ length: count }, () => stroke);
      expect(store.put(draft({ strokes, base: kept }))).toBe(true);
    }
    const [baseKey, ...others] = storage.keys("inkline-draft-base:");
    expect(others).toEqual([]);
    expect(storage.writes.get(baseKey ?? "")).toBe(1);
    expect(storage.writes.get("inkline-draft:a")).toBe(5);
    // Its pixels are not in the draft itself.
    expect(storage.values.get("inkline-draft:a")).not.toContain("iVBOR");
    store.put(draft({ id: "b", savedAt: 900, base: kept }));
    store.remove("a");
    store.list();
    expect(storage.keys("inkline-draft-base:")).toEqual([baseKey]);
    store.remove("b");
    store.list();
    expect(storage.keys("inkline-draft-base:")).toEqual([]);
    expect(storage.values.has("inkline-draft-bases")).toBe(false);
  });

  it("drops a base layer it stored for a draft that was refused", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    storage.refused.add("inkline-draft:a");
    expect(store.put(draft({ base: { kind: "kept", layer } }))).toBe(false);
    expect(storage.keys("inkline-draft-base")).toEqual([]);
    storage.refused.clear();
    expect(store.put(draft({ base: { kind: "kept", layer } }))).toBe(true);
    expect(storage.keys("inkline-draft-base:")).toHaveLength(1);
  });

  it("stores a base layer again that another store dropped while unused", () => {
    const storage = new MemoryStorage();
    const first = new DraftStore(storage, () => 5000);
    const kept = draft({ base: { kind: "kept", layer } });
    expect(first.put(kept)).toBe(true);
    // Another store removes the draft, and then its unused base layer.
    const other = new DraftStore(storage, () => 5000);
    other.remove("a");
    other.list();
    expect(storage.keys("inkline-draft-base:")).toEqual([]);
    expect(first.put(kept)).toBe(true);
    expect(new DraftStore(storage, () => 5000).list()).toEqual([kept]);
  });

  it("reads a kept base layer in another session, or marks it lost", () => {
    const storage = new MemoryStorage();
    const written = draft({
      base: {
        kind: "kept",
        layer: { x: -160, y: 32, width: 64, height: 64, png },
      },
    });
    new DraftStore(storage, () => 5000).put(written);
    expect(new DraftStore(storage, () => 5000).list()).toEqual([written]);
    for (const key of storage.keys("inkline-draft-base:")) {
      storage.saveLocalStorage(key, "not base64!");
    }
    const [lost] = new DraftStore(storage, () => 5000).list();
    expect(lost?.base).toEqual({ kind: "lost" });
    expect(lost?.strokes).toEqual(written.strokes);
  });

  it("drops a base layer once the draft that replaces its last is kept, without a list", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 1000);
    expect(store.put(keeping(png))).toBe(true);
    const [first] = baseKeys(storage);
    // A copy of another symbol, read afresh, is another PNG.
    expect(store.put(keeping(png.slice()))).toBe(true);
    const [second, ...others] = baseKeys(storage);
    expect(others).toEqual([]);
    expect(second).not.toBe(first);
    expect(indexedBases(storage)).toEqual([second]);
    expect(store.put(draft())).toBe(true);
    expect(baseKeys(storage)).toEqual([]);
    expect(store.put(keeping(png))).toBe(true);
    store.remove("a");
    expect(baseKeys(storage)).toEqual([]);
    expect(storage.values.has("inkline-draft-bases")).toBe(false);
  });

  it("reads back only the draft it writes, not the one it replaces", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 1000);
    expect(store.put(keeping(png))).toBe(true);
    const read: string[] = [];
    const load = storage.loadLocalStorage.bind(storage);
    storage.loadLocalStorage = (key): unknown => {
      if (key.startsWith("inkline-draft:")) read.push(key);
      return load(key);
    };
    // For each stroke: reading the draft it replaces would cost about as
    // much again as writing the new one.
    expect(store.put(keeping(png, { strokes: [stroke, stroke] }))).toBe(true);
    expect(read).toEqual(["inkline-draft:a"]);
  });

  it("keeps the draft that storage refused to replace, with its base layer", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 1000);
    const original = keeping(png);
    expect(store.put(original)).toBe(true);
    const stored = baseKeys(storage);
    storage.refused.add("inkline-draft:a");
    expect(store.put(keeping(png.slice()))).toBe(false);
    expect(store.put(draft())).toBe(false);
    storage.refused.clear();
    // Too little room for another base layer.
    storage.quota = storage.used + 10;
    expect(store.put(keeping(noisePng(16)))).toBe(false);
    expect(baseKeys(storage)).toEqual(stored);
    expect(new DraftStore(storage, () => 1000).list()).toEqual([original]);
  });

  it("keeps a base layer while any draft names it, a held one too", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 1000);
    const shared = keeping(png, { id: "b", savedAt: 900 });
    expect(store.put(keeping(png))).toBe(true);
    expect(store.put(shared)).toBe(true);
    const stored = baseKeys(storage);
    expect(stored).toHaveLength(1);
    // As an editor holds a draft it offers back, or restored.
    store.hold("b");
    expect(store.put(draft())).toBe(true);
    expect(baseKeys(storage)).toEqual(stored);
    expect(new DraftStore(storage, () => 1000).list()).toEqual([
      draft(),
      shared,
    ]);
    store.remove("b");
    expect(baseKeys(storage)).toEqual([]);
  });

  it("keeps a restored draft's base layer for the draft that replaces it", () => {
    const storage = new MemoryStorage();
    const written = keeping(noisePng(16));
    expect(new DraftStore(storage, () => 1000).put(written)).toBe(true);
    const [key] = baseKeys(storage);
    if (key === undefined) throw new Error("no base layer stored");
    // After a reload, another editor restores it as its own draft.
    const store = new DraftStore(storage, () => 1000);
    const [found] = store.forTarget(written.target);
    if (found === undefined) throw new Error("no draft offered");
    store.hold(found.id);
    const own = { ...found, id: "b", savedAt: 2000 };
    expect(store.put(own)).toBe(true);
    store.remove(found.id);
    store.release(found.id);
    expect(baseKeys(storage)).toEqual([key]);
    expect(storage.writes.get(key)).toBe(1);
    expect(new DraftStore(storage, () => 1000).list()).toEqual([own]);
  });

  it("keeps a base layer that a draft another store wrote names", () => {
    const storage = new MemoryStorage();
    const first = new DraftStore(storage, () => 1000);
    expect(first.put(keeping(png))).toBe(true);
    const second = new DraftStore(storage, () => 1000);
    const [found] = second.list();
    if (found === undefined) throw new Error("no draft listed");
    const other = { ...found, id: "b" };
    expect(second.put(other)).toBe(true);
    const stored = baseKeys(storage);
    expect(stored).toHaveLength(1);
    expect(first.put(draft())).toBe(true);
    first.remove("a");
    expect(baseKeys(storage)).toEqual(stored);
    expect(new DraftStore(storage, () => 1000).list()).toEqual([other]);
  });

  it("keeps a draft through any number of new base layers with room for two", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 1000);
    const picture = noisePng(64);
    expect(store.put(keeping(picture))).toBe(true);
    const size = JSON.stringify(toBase64(picture)).length;
    // The new base layer is stored before the draft that names it, and the
    // old one dropped after; the index lists both meanwhile.
    storage.quota = storage.used + size + 100;
    expect(storage.quota).toBeLessThan(storage.used + 2 * size);
    let last = picture;
    for (let count = 0; count < 10; count++) {
      // As Copy from or Make ink do, each time a PNG of its own.
      last = picture.slice();
      expect(store.put(keeping(last))).toBe(true);
      expect(baseKeys(storage)).toHaveLength(1);
    }
    const [listed] = new DraftStore(storage, () => 1000).list();
    expect(listed?.base).toEqual({
      kind: "kept",
      layer: { ...layer, png: last },
    });
  });
});

describe("DraftStore.keepBase", () => {
  const kept = draft({ base: { kind: "kept", layer } });

  it("stores a PNG for the draft that keeps it, once", async () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 1000);
    await store.keepBase(png);
    const [key] = baseKeys(storage);
    expect(baseKeys(storage)).toHaveLength(1);
    if (key === undefined) throw new Error("no base layer stored");
    expect(storage.loadLocalStorage(key)).toBe(toBase64(png));
    expect(store.put(kept)).toBe(true);
    expect(baseKeys(storage)).toEqual([key]);
    expect(storage.writes.get(key)).toBe(1);
    expect(store.list()[0]?.base).toEqual({ kind: "kept", layer });
  });

  it("does nothing for a PNG a draft has stored already", async () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 1000);
    expect(store.put(kept)).toBe(true);
    const [key] = baseKeys(storage);
    if (key === undefined) throw new Error("no base layer stored");
    await store.keepBase(png);
    expect(baseKeys(storage)).toEqual([key]);
    expect(storage.writes.get(key)).toBe(1);
  });

  it("stores it again once another store has dropped it", async () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 1000);
    await store.keepBase(png);
    // Nothing uses it, so listing the drafts drops it.
    new DraftStore(storage, () => 1000).list();
    expect(baseKeys(storage)).toEqual([]);
    await store.keepBase(png);
    expect(baseKeys(storage)).toHaveLength(1);
    expect(store.put(kept)).toBe(true);
    expect(store.list()[0]?.base).toEqual({ kind: "kept", layer });
  });

  it("leaves a stored PNG for no draft to the next list", async () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 1000);
    await store.keepBase(png);
    expect(store.list()).toEqual([]);
    expect(baseKeys(storage)).toEqual([]);
  });

  it("writes and reads back in separate tasks", async () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 1000);
    const steps: string[] = [];
    const save = storage.saveLocalStorage.bind(storage);
    const load = storage.loadLocalStorage.bind(storage);
    storage.saveLocalStorage = (key, value): void => {
      if (key.startsWith("inkline-draft-base:")) steps.push("write");
      save(key, value);
    };
    storage.loadLocalStorage = (key): unknown => {
      if (steps.at(-1) !== "read") steps.push("read");
      return load(key);
    };
    await store.keepBase(png, {
      pause: () => {
        steps.push("pause");
        return Promise.resolve();
      },
    });
    const write = steps.indexOf("write");
    expect(write).toBeGreaterThan(-1);
    expect(steps[write + 1]).toBe("pause");
    expect(steps[write + 2]).toBe("read");
  });

  it("pauses all through a large PNG", async () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 1000);
    const data = new Uint8Array(400 * 400 * 4);
    for (let index = 0; index < data.length; index++) {
      data[index] = (index * 2654435761) >>> 24;
    }
    const large = encodePng({ width: 400, height: 400, data });
    const { pauses } = await paused((pause) =>
      store.keepBase(large, { pause }),
    );
    expect(pauses).toBeGreaterThanOrEqual(3);
    expect(baseKeys(storage)).toHaveLength(1);
  });

  it("keeps no PNG that reading would refuse", async () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 1000);
    const bad = png.slice();
    const data = readChunks(bad).find(({ type }) => type === "IDAT");
    if (data === undefined) throw new Error("no image data");
    const at = data.data.byteOffset - bad.byteOffset;
    bad[at] = (bad[at] ?? 0) ^ 0xff;
    await store.keepBase(bad);
    expect(baseKeys(storage)).toEqual([]);
    expect(
      store.put(
        draft({ base: { kind: "kept", layer: { ...layer, png: bad } } }),
      ),
    ).toBe(false);
  });

  it("leaves a PNG storage refuses for put to report", async () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 1000);
    storage.quota = 10;
    await store.keepBase(png);
    expect(baseKeys(storage)).toEqual([]);
    expect(store.put(kept)).toBe(false);
    storage.quota = Number.POSITIVE_INFINITY;
    expect(store.put(kept)).toBe(true);
    expect(store.list()[0]?.base).toEqual({ kind: "kept", layer });
  });

  it("stores no second copy of a PNG that a draft stored while it read it", async () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 1000);
    const large = noisePng(200);
    let drawn = false;
    await paused((pause) =>
      store.keepBase(large, {
        pause: () => {
          // A stroke drawn meanwhile keeps a draft, which stores the PNG.
          if (!drawn && baseKeys(storage).length === 0) {
            drawn = store.put(keeping(large));
          }
          return pause();
        },
      }),
    );
    expect(drawn).toBe(true);
    // Not even for a moment: a large one takes long to write, and room.
    const written = [...storage.writes.keys()].filter((key) =>
      key.startsWith("inkline-draft-base:"),
    );
    expect(written).toEqual(baseKeys(storage));
    expect(written).toHaveLength(1);
  });

  it("drops its own copy of a PNG that a draft stored while it wrote it", async () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 1000);
    let wrote = false;
    const save = storage.saveLocalStorage.bind(storage);
    storage.saveLocalStorage = (key, value): void => {
      if (key.startsWith("inkline-draft-base:") && value !== null) wrote = true;
      save(key, value);
    };
    let drawn = false;
    await store.keepBase(png, {
      pause: () => {
        if (wrote && !drawn) drawn = store.put(kept);
        return Promise.resolve();
      },
    });
    expect(drawn).toBe(true);
    expect(baseKeys(storage)).toHaveLength(1);
    expect(indexedBases(storage)).toEqual(baseKeys(storage));
    expect(new DraftStore(storage, () => 1000).list()).toEqual([kept]);
  });

  it("keeps a PNG stored ahead of its draft while another draft's base layer goes", async () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 1000);
    expect(store.put(kept)).toBe(true);
    const prepared = noisePng(16);
    let replaced = false;
    await store.keepBase(prepared, {
      pause: () => {
        if (!replaced) replaced = store.put(draft());
        return Promise.resolve();
      },
    });
    expect(replaced).toBe(true);
    const [key, ...others] = baseKeys(storage);
    expect(others).toEqual([]);
    expect(store.put(keeping(prepared, { id: "b" }))).toBe(true);
    expect(baseKeys(storage)).toEqual([key]);
    expect(storage.writes.get(key ?? "")).toBe(1);
  });
});

describe("DraftStore with the drafts of earlier versions", () => {
  it("offers back a draft as 0.9.2 to 1.0.0 stored it", () => {
    // Written out as those versions store one, so that a change to the layout
    // that stops reading it fails here: it must read or convert it.
    const id = "0b6f1c1e-5f8e-4a43-9d55-3c1d2a8e7f10";
    const key = "9f171ffa-89f1-46d7-a3bb-c823c1348b6a";
    const storage = new MemoryStorage();
    storage.saveLocalStorage("inkline-drafts", [id]);
    storage.saveLocalStorage(
      `inkline-draft:${id}`,
      `{"version":2,"id":"${id}","target":{"kind":"file","path":"Water.ink.png"},"base":"kept","layer":{"key":"${key}","x":-32,"y":0,"width":64,"height":32},"fingerprint":"ab","drawing":"cd","savedAt":1000,"gridOrigin":1.5,"name":"gate","text":{"reading":"TA","translation":"water"},"ink":{"strokes":[{"tool":"pen","size":256,"points":[16,32,48,64]},{"tool":"eraser","size":512,"points":[20,30]}]}}`,
    );
    storage.saveLocalStorage("inkline-draft-bases", [key]);
    storage.saveLocalStorage(
      `inkline-draft-base:${key}`,
      "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAC0lEQVR42mNgQAcAABIAAeRVjecAAAAASUVORK5CYII=",
    );
    const store = new DraftStore(storage, () => 5000);
    expect(store.forTarget({ kind: "file", path: "Water.ink.png" })).toEqual([
      {
        id,
        target: { kind: "file", path: "Water.ink.png" },
        strokes: [
          { tool: "pen", size: 256, points: [16, 32, 48, 64] },
          { tool: "eraser", size: 512, points: [20, 30] },
        ],
        base: {
          kind: "kept",
          layer: { x: -32, y: 0, width: 64, height: 32, png },
        },
        fingerprint: "ab",
        drawing: "cd",
        savedAt: 1000,
        gridOrigin: 1.5,
        name: "gate",
        text: { reading: "TA", translation: "water" },
      },
    ]);
  });
});

describe("DraftStore with a draft of a later layout", () => {
  const later = draftVersion + 1;

  /** The key a draft is stored under. */
  function draftKey(id: string): string {
    return `inkline-draft:${id}`;
  }

  /** Adds `key` to the list of keys stored under `list`. */
  function listing(storage: MemoryStorage, list: string, key: string): void {
    const keys: unknown = storage.loadLocalStorage(list);
    storage.saveLocalStorage(list, [
      ...(Array.isArray(keys) ? keys.map(String) : []),
      key,
    ]);
  }

  /**
   * Stores `value` as the draft `id`, listed after the drafts the index
   * lists, as a later version of Inkline would.
   */
  function plant(storage: MemoryStorage, id: string, value: unknown): void {
    storage.saveLocalStorage(draftKey(id), value);
    listing(storage, "inkline-drafts", id);
  }

  /** Stores a base layer as this version does, for a later one's draft. */
  function plantBase(
    storage: MemoryStorage,
    key: string = crypto.randomUUID(),
  ): string {
    storage.saveLocalStorage(`inkline-draft-base:${key}`, toBase64(png));
    listing(storage, "inkline-draft-bases", key);
    return key;
  }

  /**
   * A draft of a later layout, as text: what this version reads of one, a
   * field of its own, and `fields`, such as one naming base layers by key.
   */
  function laterDraft(fields: Record<string, unknown> = {}): string {
    return JSON.stringify({
      version: later,
      target: { kind: "file", path: "001.ink.png" },
      savedAt: 1000,
      pages: [{ strokes: [[16, 32]] }],
      ...fields,
    });
  }

  /** What storage holds for the drafts and base layers named. */
  function stored(storage: MemoryStorage, keys: readonly string[]): unknown[] {
    return keys.map((key) => storage.values.get(key));
  }

  it("leaves it as it is, with its base layer, when the unheld drafts are listed", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    expect(store.put(draft())).toBe(true);
    const key = plantBase(storage);
    plant(storage, "later", laterDraft({ pictures: [{ id: key }] }));
    const kept = [draftKey("later"), `inkline-draft-base:${key}`];
    const before = stored(storage, kept);
    expect(store.unheld()).toEqual([draft()]);
    expect(stored(storage, kept)).toEqual(before);
    expect(storage.loadLocalStorage("inkline-drafts")).toEqual(["a", "later"]);
  });

  it("keeps it as it is, unlisted, with every base layer it names", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    expect(store.put(draft())).toBe(true);
    const asNow = plantBase(storage);
    const elsewhere = plantBase(storage);
    const unused = plantBase(storage);
    // One naming its base layer as this layout does, one in a field of its
    // own, and one stored as a value rather than as text.
    plant(
      storage,
      "same",
      laterDraft({ base: "kept", layer: { key: asNow, x: 0, y: 0 } }),
    );
    plant(storage, "own", laterDraft({ pictures: [{ id: elsewhere }] }));
    plant(storage, "value", { version: later, savedAt: 1000 });
    const kept = [
      draftKey("same"),
      draftKey("own"),
      draftKey("value"),
      `inkline-draft-base:${asNow}`,
      `inkline-draft-base:${elsewhere}`,
    ];
    const before = stored(storage, kept);
    expect(store.list()).toEqual([draft()]);
    expect(new DraftStore(storage, () => 5000).list()).toEqual([draft()]);
    expect(stored(storage, kept)).toEqual(before);
    expect(storage.loadLocalStorage("inkline-drafts")).toEqual([
      "a",
      "same",
      "own",
      "value",
    ]);
    expect(storage.loadLocalStorage("inkline-draft-bases")).toEqual([
      asNow,
      elsewhere,
    ]);
    expect(storage.values.has(`inkline-draft-base:${unused}`)).toBe(false);
  });

  it("drops it once its lifetime ends, if it says when it was kept, and its base layers then", () => {
    const storage = new MemoryStorage();
    let now = 1000;
    const store = new DraftStore(storage, () => now);
    const dated = plantBase(storage);
    const undated = plantBase(storage);
    plant(storage, "dated", laterDraft({ pictures: [dated] }));
    plant(
      storage,
      "undated",
      laterDraft({ savedAt: "yesterday", pictures: [undated] }),
    );
    now = 1000 + draftLifetime;
    store.list();
    expect(storage.loadLocalStorage("inkline-drafts")).toEqual([
      "dated",
      "undated",
    ]);
    expect(baseKeys(storage)).toHaveLength(2);
    now += 1;
    store.list();
    // One whose time cannot be read is kept, as nothing says it expired.
    expect(storage.loadLocalStorage("inkline-drafts")).toEqual(["undated"]);
    expect(storage.keys("inkline-draft:")).toEqual([draftKey("undated")]);
    expect(baseKeys(storage)).toEqual([`inkline-draft-base:${undated}`]);
  });

  it("still drops broken drafts, and those of earlier layouts, beside it", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    plant(storage, "earlier", laterDraft({ version: 1 }));
    plant(storage, "broken", JSON.stringify({ version: draftVersion }));
    plant(storage, "text", "{");
    // A version is a number.
    plant(storage, "named", laterDraft({ version: String(later) }));
    plant(storage, "later", laterDraft());
    expect(store.list()).toEqual([]);
    expect(storage.loadLocalStorage("inkline-drafts")).toEqual(["later"]);
    expect(storage.keys("inkline-draft:")).toEqual([draftKey("later")]);
  });

  it("never offers it, and says when one is kept for a symbol", () => {
    const storage = new MemoryStorage();
    let now = 5000;
    const store = new DraftStore(storage, () => now);
    plant(storage, "file", laterDraft());
    plant(
      storage,
      "new",
      laterDraft({ target: { kind: "new", note: "a.md", page: 2 } }),
    );
    plant(storage, "unread", laterDraft({ target: { symbol: "002.ink.png" } }));
    plant(
      storage,
      "old",
      laterDraft({
        target: { kind: "file", path: "003.ink.png" },
        savedAt: 5000 - draftLifetime,
      }),
    );
    const file = { kind: "file", path: "001.ink.png" } as const;
    const newer = (target: DraftTarget): boolean => store.offers(target).newer;
    expect(store.offers(file)).toEqual({ drafts: [], newer: true });
    expect(store.forTarget(file)).toEqual([]);
    expect(newer({ kind: "new", note: "a.md" })).toBe(true);
    expect(newer({ kind: "new", note: "b.md" })).toBe(false);
    // One whose symbol cannot be read is kept, and not counted.
    expect(newer({ kind: "file", path: "002.ink.png" })).toBe(false);
    expect(newer({ kind: "file", path: "003.ink.png" })).toBe(true);
    expect(store.keptAt("file")).toBeUndefined();
    expect(storage.keys("inkline-draft:")).toHaveLength(4);
    // Once expired, it is dropped as it is read.
    now += 1;
    expect(newer({ kind: "file", path: "003.ink.png" })).toBe(false);
    expect(storage.keys("inkline-draft:")).toHaveLength(3);
    // This version's own draft for the symbol is offered beside it, unless an
    // open editor holds it.
    const mine = draft({ id: "mine" });
    store.put(mine);
    expect(store.offers(file)).toEqual({ drafts: [mine], newer: true });
    expect(store.forTarget(file)).toEqual([mine]);
    store.hold("mine");
    expect(store.offers(file)).toEqual({ drafts: [], newer: true });
  });

  it("keeps it, and the base layer it names, through this version's own drafts for its symbol", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    // A draft this version kept, and that a later one restored as its own,
    // naming the same base layer, which this version then discards.
    expect(store.put(keeping(png, { id: "restored" }))).toBe(true);
    const [shared] = baseKeys(storage);
    if (shared === undefined) throw new Error("no base layer stored");
    const key = shared.slice("inkline-draft-base:".length);
    plant(storage, "later", laterDraft({ pictures: [{ id: key }] }));
    const text = storage.values.get(draftKey("later"));
    store.remove("restored");
    expect(baseKeys(storage)).toEqual([shared]);
    // A draft of this version's own for the symbol, under its own id, keeping
    // the same picture, then none, and then removed, as by a save.
    expect(store.put(keeping(png, { id: "mine" }))).toBe(true);
    expect(store.put(draft({ id: "mine" }))).toBe(true);
    expect(baseKeys(storage)).toEqual([shared]);
    store.remove("mine");
    expect(storage.values.get(draftKey("later"))).toBe(text);
    expect(storage.loadLocalStorage("inkline-drafts")).toEqual(["later"]);
    expect(baseKeys(storage)).toEqual([shared]);
    expect(indexedBases(storage)).toEqual([shared]);
    expect(store.list()).toEqual([]);
    expect(baseKeys(storage)).toEqual([shared]);
  });

  it("leaves it where it was through a rename", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    store.put(draft());
    plant(storage, "later", laterDraft());
    const text = storage.values.get(draftKey("later"));
    store.rename("001.ink.png", "Water.ink.png");
    expect(store.list().map(({ target }) => target)).toEqual([
      { kind: "file", path: "Water.ink.png" },
    ]);
    expect(storage.values.get(draftKey("later"))).toBe(text);
    expect(storage.loadLocalStorage("inkline-drafts")).toEqual(["a", "later"]);
    expect(store.offers({ kind: "file", path: "001.ink.png" }).newer).toBe(
      true,
    );
  });

  it("keeps it when storage refuses this version's drafts", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    plant(storage, "later", laterDraft());
    const text = storage.values.get(draftKey("later"));
    storage.quota = storage.used;
    expect(store.put(draft())).toBe(false);
    storage.quota = Number.POSITIVE_INFINITY;
    // A draft that the index cannot list is removed again, and only it.
    storage.refused.add("inkline-drafts");
    expect(store.put(draft())).toBe(false);
    expect(storage.values.get(draftKey("later"))).toBe(text);
    expect(storage.keys("inkline-draft:")).toEqual([draftKey("later")]);
    expect(storage.loadLocalStorage("inkline-drafts")).toEqual(["later"]);
  });

  /** `text` with the first hyphen of `key` in it written as JSON's escape. */
  function escaping(text: string, key: string): string {
    const escaped = text.replace(key, key.replace("-", "\\u002d"));
    expect(escaped).not.toContain(key);
    return escaped;
  }

  /** The keys the base index lists. */
  function listedBases(storage: MemoryStorage): unknown {
    return storage.loadLocalStorage("inkline-draft-bases");
  }

  it("keeps the base layers its strings name as they read, escaped or as property names, through a list", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    const escaped = plantBase(storage);
    const named = plantBase(storage);
    const valued = plantBase(storage);
    const unused = plantBase(storage);
    plant(
      storage,
      "escaped",
      escaping(laterDraft({ pictures: [{ id: escaped }] }), escaped),
    );
    plant(storage, "named", laterDraft({ pictures: { [named]: { x: 0 } } }));
    // Stored as a value rather than as text, with the key deep in it.
    plant(storage, "value", {
      version: later,
      savedAt: 1000,
      pages: [{ pictures: [[{ id: valued }]] }],
    });
    expect(store.list()).toEqual([]);
    expect(listedBases(storage)).toEqual([escaped, named, valued]);
    expect(baseKeys(storage)).toHaveLength(3);
    expect(storage.values.has(`inkline-draft-base:${unused}`)).toBe(false);
  });

  it("keeps a base layer it names with an escaped key when this version's draft stops naming it", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    expect(store.put(keeping(png, { id: "shared" }))).toBe(true);
    expect(store.put(keeping(noisePng(4), { id: "own", savedAt: 900 }))).toBe(
      true,
    );
    const [shared, own] = baseKeys(storage).map((key) =>
      key.slice("inkline-draft-base:".length),
    );
    if (shared === undefined || own === undefined) {
      throw new Error("no base layers stored");
    }
    plant(
      storage,
      "later",
      escaping(laterDraft({ pictures: [{ id: shared }] }), shared),
    );
    // Each removal drops the base layer its draft named, unless a draft
    // still names it.
    store.remove("shared");
    store.remove("own");
    expect(listedBases(storage)).toEqual([shared]);
    expect(baseKeys(storage)).toEqual([`inkline-draft-base:${shared}`]);
  });

  it("reads a wide later draft beside many base layers at once, keeping only the one it names", () => {
    /** A store of 257 base layers and the wide draft, naming one of them. */
    const wide = (): {
      storage: MemoryStorage;
      store: DraftStore;
      named: string;
    } => {
      const storage = new MemoryStorage();
      const named = plantBase(storage);
      for (let count = 0; count < 256; count++) plantBase(storage);
      // 100,000 short strings, about 800,000 characters, with the one key it
      // names escaped among them.
      const parts = Array.from({ length: 100_000 }, (_, at) =>
        String(at).padStart(5, "0"),
      );
      plant(
        storage,
        "wide",
        escaping(laterDraft({ parts, pictures: [{ id: named }] }), named),
      );
      return { storage, store: new DraftStore(storage, () => 5000), named };
    };
    // Each run lists a store of its own, as listing drops the base layers no
    // draft names; the fastest of three, against the fastest reading of the
    // draft's text twice, as storage and the store each do, which slows as
    // list() does when the machine is busy.
    const lists: number[] = [];
    const reads: number[] = [];
    for (let run = 0; run < 3; run++) {
      const { storage, store, named } = wide();
      const stored = storage.values.get(draftKey("wide")) ?? "";
      const begun = performance.now();
      JSON.parse(String(JSON.parse(stored)));
      reads.push(performance.now() - begun);
      const start = performance.now();
      expect(store.list()).toEqual([]);
      lists.push(performance.now() - start);
      expect(listedBases(storage)).toEqual([named]);
      expect(baseKeys(storage)).toEqual([`inkline-draft-base:${named}`]);
    }
    // On Windows 11 and Node.js 24.22.2, in Vitest, with other work loading
    // the machine, list() took 3.8 to 5.7 times as long as that reading,
    // 162 to 233 ms. Searching each string for each key in turn, as the store
    // did at f961af9, took 23 to 25 times as long, 1.0 to 1.3 seconds.
    expect(Math.min(...lists)).toBeLessThan(12 * Math.min(...reads));
  });

  it("finds a key at any place in a longer string", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    const first = plantBase(storage);
    const middle = plantBase(storage);
    const last = plantBase(storage);
    const partial = plantBase(storage);
    // Text full of what a key may begin with, around and between them.
    const filler = "0123456789abcdef-".repeat(200);
    plant(
      storage,
      "later",
      laterDraft({
        pictures: [
          `${first}${filler}`,
          `${filler}${middle}${filler}`,
          `${filler}${last}`,
          // Only part of it, which names nothing.
          `${filler}${partial.slice(0, -1)}`,
        ],
      }),
    );
    store.list();
    expect(listedBases(storage)).toEqual([first, middle, last]);
    expect(storage.values.has(`inkline-draft-base:${partial}`)).toBe(false);
  });

  /**
   * Keys that are not of the form every version makes, a UUID's. They come
   * from a fixed UUID holding letters, so its capitals differ from it: a
   * random one could be all decimal digits, and its capitals a valid key.
   */
  function otherKeys(): string[] {
    const uuid = "0b9d7c4e-5f3a-4e21-a8c6-d2f1e0b7a935";
    return [
      "",
      "k7",
      uuid.toUpperCase(),
      `{${uuid}}`,
      uuid.replaceAll("-", ""),
    ];
  }

  it("keeps for a later draft only base layers under a UUID's key, through a list", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    const kept = plantBase(storage);
    const others = otherKeys().map((key) => plantBase(storage, key));
    // Each named whole, as a string and as a property name.
    plant(
      storage,
      "later",
      laterDraft({
        pictures: [kept, ...others],
        byKey: Object.fromEntries(others.map((key) => [key, 1])),
      }),
    );
    expect(store.list()).toEqual([]);
    expect(listedBases(storage)).toEqual([kept]);
    expect(baseKeys(storage)).toEqual([`inkline-draft-base:${kept}`]);
  });

  it("keeps for a later draft only base layers under a UUID's key, when this version's draft stops naming them", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage, () => 5000);
    const uuid = crypto.randomUUID();
    const keys = [uuid, ...otherKeys()];
    // Drafts of layout 2, as a later version could have left them, each
    // keeping one of the base layers, which the later draft names too.
    keys.forEach((key, index) => {
      plantBase(storage, key);
      plant(
        storage,
        `two-${String(index)}`,
        JSON.stringify({
          version: draftVersion,
          id: `two-${String(index)}`,
          target: { kind: "file", path: "001.ink.png" },
          base: "kept",
          layer: { key, x: 0, y: 0, width: 32, height: 32 },
          savedAt: 1000,
          ink: { strokes: [{ tool: "pen", size: 256, points: [16, 32] }] },
        }),
      );
    });
    plant(storage, "later", laterDraft({ pictures: keys }));
    keys.forEach((_, index) => {
      store.remove(`two-${String(index)}`);
    });
    expect(listedBases(storage)).toEqual([uuid]);
    expect(baseKeys(storage)).toEqual([`inkline-draft-base:${uuid}`]);
  });

  it("does not look for keys of other forms, however many lengths they have", () => {
    /**
     * The fastest of three lists of a store holding a string of 500,000
     * characters, with a UUID at its end, beside its base layer, and `others`
     * base layers more.
     */
    const fastest = (others: readonly string[]): number => {
      const times: number[] = [];
      for (let run = 0; run < 3; run++) {
        const storage = new MemoryStorage();
        const named = plantBase(storage);
        for (const key of others) plantBase(storage, key);
        plant(
          storage,
          "long",
          laterDraft({ pictures: [`${"x".repeat(500_000)}${named}`] }),
        );
        const store = new DraftStore(storage, () => 5000);
        const start = performance.now();
        store.list();
        times.push(performance.now() - start);
        expect(baseKeys(storage)).toEqual([`inkline-draft-base:${named}`]);
      }
      return Math.min(...times);
    };
    // Keys of 128 lengths, of a letter no part of the draft holds.
    const lengths = Array.from({ length: 128 }, (_, at) => "q".repeat(at + 1));
    const alone = fastest([]);
    // On Windows 11 and Node.js 24.22.2, under load, the list took 14 to 28 ms
    // with them or without. Looking for each length, as the store did at
    // 117045a, took 1.0 to 1.2 seconds with them, 37 to 59 times as long as
    // without; the third review measured 6.1 seconds.
    expect(fastest(lengths)).toBeLessThan(3 * alone + 25);
  });

  it("counts no version that is not a number above its own, NaN included", () => {
    // A value that JSON cannot hold, as storage other than Obsidian's could
    // give back.
    const values = new Map<string, unknown>([
      ["inkline-drafts", ["nan"]],
      [
        draftKey("nan"),
        {
          version: Number.NaN,
          target: { kind: "file", path: "001.ink.png" },
        },
      ],
    ]);
    const storage: VaultStorage = {
      loadLocalStorage: (key) => values.get(key) ?? null,
      saveLocalStorage: (key, data) => {
        if (data === null) values.delete(key);
        else values.set(key, data);
      },
    };
    const store = new DraftStore(storage, () => 5000);
    expect(store.offers({ kind: "file", path: "001.ink.png" })).toEqual({
      drafts: [],
      newer: false,
    });
    expect(values.has(draftKey("nan"))).toBe(false);
  });
});

describe("decodeDraft", () => {
  it("keeps the strokes of a draft whose text cannot be read", () => {
    const stored = JSON.stringify({
      version: 2,
      id: "a",
      target: { kind: "file", path: "001.ink.png" },
      base: "none",
      savedAt: 1,
      text: { reading: 4 },
      ink: { strokes: [] },
    });
    const read = decodeDraft(stored);
    expect(read?.id).toBe("a");
    expect(read?.text).toBeUndefined();
  });

  it("reads what the store writes", () => {
    const storage = new MemoryStorage();
    const store = new DraftStore(storage);
    for (const written of [
      draft({ fingerprint: "ab" }),
      draft({ id: "with-drawing", fingerprint: "ab", drawing: "cd" }),
      draft({ id: "b", base: { kind: "none" } }),
      draft({ id: "c", base: { kind: "lost" } }),
      draft({
        id: "d",
        target: {
          kind: "new",
          note: "a.md",
          file: { path: "001.ink.png", fingerprint: "ab" },
        },
      }),
      draft({
        id: "e",
        target: {
          kind: "new",
          note: "a.md",
          file: { path: "001.ink.png", fingerprint: "ab", previous: "cd" },
        },
      }),
      draft({ id: "f", gridOrigin: 1.5 }),
      draft({ id: "g", text: { reading: "TA\nDA", translation: "" } }),
    ]) {
      store.put(written);
      expect(
        decodeDraft(storage.loadLocalStorage(`inkline-draft:${written.id}`)),
      ).toEqual(written);
    }
  });

  it("refuses values that are not drafts", () => {
    const storage = new MemoryStorage();
    new DraftStore(storage).put(draft({ base: { kind: "kept", layer } }));
    const stored = storage.loadLocalStorage("inkline-draft:a");
    if (typeof stored !== "string") throw new Error("not stored as text");
    const good = JSON.parse(stored) as Record<string, unknown> & {
      ink: Record<string, unknown>;
      layer: Record<string, unknown>;
    };
    const bases = (key: string): Uint8Array | undefined =>
      key === good.layer.key ? png : undefined;
    const variant = (changes: Record<string, unknown>): string =>
      JSON.stringify({ ...good, ...changes });
    for (const value of [
      null,
      good,
      "not JSON",
      "[]",
      variant({ version: 1 }),
      variant({ id: 1 }),
      variant({ target: { kind: "file" } }),
      variant({ target: { kind: "new", note: "a.md", file: { path: "x" } } }),
      variant({
        target: {
          kind: "new",
          note: "a.md",
          file: { path: "x", fingerprint: "ab", previous: 1 },
        },
      }),
      variant({ base: "cleared" }),
      // A kept base layer has a place, and only it does.
      variant({ base: "file" }),
      variant({ layer: undefined }),
      variant({ layer: { ...good.layer, width: 0 } }),
      variant({ layer: { ...good.layer, x: 0.5 } }),
      variant({ savedAt: Number.NaN }),
      variant({ fingerprint: 5 }),
      variant({ ink: undefined }),
      variant({ ink: { ...good.ink, strokes: [{ tool: "brush" }] } }),
      // Its pixels are stored apart, never in the strokes' record.
      variant({
        ink: {
          ...good.ink,
          base: { x: 0, y: 0, width: 1, height: 1, png: "iVBORw0KGgo=" },
        },
      }),
    ]) {
      expect(decodeDraft(value, bases)).toBeUndefined();
    }
    expect(decodeDraft(stored, bases)?.base).toEqual({ kind: "kept", layer });
  });

  it("reads a draft whose grid cannot be read, without its grid", () => {
    const storage = new MemoryStorage();
    new DraftStore(storage).put(draft({ gridOrigin: 1.5 }));
    const stored = storage.loadLocalStorage("inkline-draft:a");
    if (typeof stored !== "string") throw new Error("not stored as text");
    const good = JSON.parse(stored) as Record<string, unknown>;
    for (const gridOrigin of ["1.5", null, [1.5]]) {
      expect(decodeDraft(JSON.stringify({ ...good, gridOrigin }))).toEqual(
        draft(),
      );
    }
  });

  it("keeps the name typed for a symbol, and reads one it cannot without it", () => {
    const storage = new MemoryStorage();
    new DraftStore(storage).put(draft({ name: "the gate" }));
    const stored = storage.loadLocalStorage("inkline-draft:a");
    if (typeof stored !== "string") throw new Error("not stored as text");
    const good = JSON.parse(stored) as Record<string, unknown>;
    expect(decodeDraft(stored)?.name).toBe("the gate");
    for (const name of [3, null, ["the gate"]]) {
      expect(decodeDraft(JSON.stringify({ ...good, name }))).toEqual(draft());
    }
  });
});

describe("draftBase", () => {
  const saved: InkDocument = { strokes: [], base: layer };

  it("names the file's base layer when the file holds it", () => {
    expect(draftBase({ strokes: [stroke], base: layer }, saved)).toEqual({
      kind: "file",
    });
    // The same picture, decoded from a draft into bytes of its own.
    const copy = { ...layer, png: png.slice() };
    expect(draftBase({ strokes: [], base: copy }, saved)).toEqual({
      kind: "file",
    });
    expect(draftBase({ strokes: [] }, saved)).toEqual({ kind: "none" });
  });

  it("keeps a base layer that the file does not hold", () => {
    // Cleared, saved, and then brought back by undoing the clearing.
    expect(draftBase(saved, { strokes: [] })).toEqual({ kind: "kept", layer });
    const moved = { ...layer, x: 16 };
    expect(draftBase({ strokes: [], base: moved }, saved)).toEqual({
      kind: "kept",
      layer: moved,
    });
    const other = { ...layer, png: encodePng(blank(3, 3)) };
    expect(draftBase({ strokes: [], base: other }, saved)).toEqual({
      kind: "kept",
      layer: other,
    });
    // While a save writes the file, what it holds is not known.
    expect(draftBase(saved, undefined)).toEqual({ kind: "kept", layer });
  });
});

describe("restoreDraft", () => {
  const original: InkDocument = { strokes: [], base: layer };

  it("restores onto the file's own base layer, none, or the one kept", () => {
    expect(restoreDraft(original, draft())).toEqual({
      strokes: [stroke],
      base: layer,
    });
    expect(restoreDraft(original, draft({ base: { kind: "none" } }))).toEqual({
      strokes: [stroke],
    });
    expect(restoreDraft(original, draft({ base: { kind: "lost" } }))).toEqual({
      strokes: [stroke],
    });
    const kept = { ...layer, x: 32 };
    expect(
      restoreDraft(
        { strokes: [] },
        draft({ base: { kind: "kept", layer: kept } }),
      ),
    ).toEqual({ strokes: [stroke], base: kept });
  });
});

describe("restoresNothing", () => {
  const opened: InkDocument = { strokes: [stroke], base: layer };

  it("is true only when the file holds the same strokes, base layer and name", () => {
    // The file's own base layer, or a kept one that is the same picture.
    expect(restoresNothing(draft(), opened, "001")).toBe(true);
    expect(
      restoresNothing(
        draft({
          base: { kind: "kept", layer: { ...layer, png: png.slice() } },
        }),
        opened,
        "001",
      ),
    ).toBe(true);
    expect(
      restoresNothing(
        draft({ base: { kind: "none" } }),
        { strokes: [stroke] },
        "001",
      ),
    ).toBe(true);
    // Its name, typed as the one the file has now, or none.
    expect(restoresNothing(draft({ name: "001" }), opened, "001")).toBe(true);
    // The grid it was drawn on is no part of the drawing.
    expect(restoresNothing(draft({ gridOrigin: 7 }), opened, "001")).toBe(true);
  });

  it("is false for anything that restoring would bring back", () => {
    const changed = (overrides: Partial<Draft>): boolean =>
      restoresNothing(draft(overrides), opened, "001");
    // A stroke more, one fewer, or one that differs in any part.
    expect(changed({ strokes: [stroke, stroke] })).toBe(false);
    expect(changed({ strokes: [] })).toBe(false);
    expect(changed({ strokes: [{ ...stroke, points: [16, 33] }] })).toBe(false);
    expect(changed({ strokes: [{ ...stroke, size: 512 }] })).toBe(false);
    expect(changed({ strokes: [{ ...stroke, tool: "eraser" }] })).toBe(false);
    // A base layer that differs in its picture or its place, or none.
    for (const kept of [
      { ...layer, png: encodePng(blank(3, 2)) },
      { ...layer, x: 32 },
      { ...layer, y: 32 },
      { ...layer, width: 64 },
      { ...layer, height: 64 },
    ]) {
      expect(changed({ base: { kind: "kept", layer: kept } })).toBe(false);
    }
    expect(changed({ base: { kind: "none" } })).toBe(false);
    expect(
      restoresNothing(
        draft({ base: { kind: "kept", layer } }),
        { strokes: [stroke] },
        "001",
      ),
    ).toBe(false);
    // One whose base layer cannot be read, whatever the file holds.
    expect(changed({ base: { kind: "lost" } })).toBe(false);
    expect(
      restoresNothing(
        draft({ base: { kind: "lost" } }),
        { strokes: [stroke] },
        "001",
      ),
    ).toBe(false);
    // Another name, or any text typed, even what the file says.
    expect(changed({ name: "gate" })).toBe(false);
    expect(changed({ text: {} })).toBe(false);
    expect(changed({ text: { reading: "" } })).toBe(false);
  });

  describe("for a draft kept before a save moved the drawing across (#508)", () => {
    /** `value` moved across by `pixels`, at 16 units a pixel. */
    const across = <T extends { readonly points: readonly number[] }>(
      value: T,
      pixels: number,
    ): T => ({
      ...value,
      points: value.points.map((point, index) =>
        index % 2 === 0 ? point + pixels * 16 : point,
      ),
    });
    const second = { ...stroke, points: [64, 48, 96, 80] };
    const kept = (strokes: Draft["strokes"] = [stroke]): Draft =>
      draft({ strokes, base: { kind: "kept", layer } });

    it("is true when the file holds the drawing moved by whole pixels", () => {
      for (const pixels of [3, -2, 216]) {
        const movedLayer = { ...layer, x: pixels * 16 };
        expect(
          restoresNothing(
            kept([stroke, second]),
            {
              strokes: [across(stroke, pixels), across(second, pixels)],
              base: movedLayer,
            },
            "001",
          ),
        ).toBe(true);
        // With no base layer, or no stroke to tell by but the base layer.
        expect(
          restoresNothing(
            draft({ strokes: [stroke, second], base: { kind: "none" } }),
            { strokes: [across(stroke, pixels), across(second, pixels)] },
            "001",
          ),
        ).toBe(true);
        expect(
          restoresNothing(kept([]), { strokes: [], base: movedLayer }, "001"),
        ).toBe(true);
      }
    });

    it("is false for anything a move across by whole pixels does not explain", () => {
      const moved = { ...layer, x: 48 };
      const versus = (restored: Draft, opened: InkDocument): boolean =>
        restoresNothing(restored, opened, "001");
      // By part of a pixel, which no save moves it.
      expect(
        versus(kept(), {
          strokes: [across(stroke, 0.5)],
          base: { ...layer, x: 8 },
        }),
      ).toBe(false);
      // Up or down, which is part of the drawing.
      expect(
        versus(kept(), {
          strokes: [{ ...stroke, points: [16, 48] }],
          base: { ...layer, y: 16 },
        }),
      ).toBe(false);
      // The strokes without the base layer, or the base layer without them,
      // or each by its own amount.
      expect(
        versus(kept(), { strokes: [across(stroke, 3)], base: layer }),
      ).toBe(false);
      expect(versus(kept(), { strokes: [stroke], base: moved })).toBe(false);
      expect(
        versus(kept(), {
          strokes: [across(stroke, 2)],
          base: moved,
        }),
      ).toBe(false);
      // One stroke and not another.
      expect(
        versus(kept([stroke, second]), {
          strokes: [across(stroke, 3), second],
          base: moved,
        }),
      ).toBe(false);
      // A move does not excuse what else restoring would bring back.
      expect(
        versus(kept([stroke, second]), {
          strokes: [across(stroke, 3)],
          base: moved,
        }),
      ).toBe(false);
      expect(
        versus(
          { ...kept(), name: "gate" },
          { strokes: [across(stroke, 3)], base: moved },
        ),
      ).toBe(false);
      // A draft that takes its base layer from the file, which may have moved
      // apart from its strokes.
      expect(
        versus(draft(), { strokes: [across(stroke, 3)], base: moved }),
      ).toBe(false);
    });
  });
});

describe("restoresNothing with the editor's grid (#675)", () => {
  // Ends on the plain grid's points, 16 pixels apart, its columns through 3
  // pixels, as Snap put them.
  const onGrid = {
    tool: "pen",
    size: 256,
    points: [3 * 16, 16 * 16, 35 * 16, 48 * 16],
  } as const;
  const file: InkDocument = { strokes: [onGrid] };
  /**
   * A draft of the drawing moved across by `pixels`, as Move's drag leaves
   * it, with the grid's columns through `gridOrigin`.
   */
  const moved = (pixels: number, gridOrigin?: number): Draft =>
    draft({
      strokes: [
        {
          ...onGrid,
          points: onGrid.points.map((point, index) =>
            index % 2 === 0 ? point + pixels * 16 : point,
          ),
        },
      ],
      base: { kind: "none" },
      ...(gridOrigin === undefined ? {} : { gridOrigin }),
    });
  const restores = (restored: Draft, grid = plainGrid): boolean =>
    !restoresNothing(restored, file, "001", grid);

  it("keeps a draft whose drawing moved off the grid with Snap off", () => {
    // Five pixels across, the grid where it was.
    expect(restores(moved(5, 3))).toBe(true);
    expect(restores(moved(-7, 3))).toBe(true);
    // Back where it was, the grid still apart from it, as after a save.
    expect(restores(moved(0, 8))).toBe(true);
    // In Zoom, by the finer grid's columns.
    expect(restores(moved(5, 3), finerGrid(plainGrid))).toBe(true);
  });

  it("drops one whose grid went with the drawing, as before a save's move ended (#508)", () => {
    // Moved by whole pixels with the grid, by a cell or by any distance.
    expect(restores(moved(5, 8))).toBe(false);
    expect(restores(moved(16, 3))).toBe(false);
    expect(restores(moved(-216, 3 - 216))).toBe(false);
    // On the finer grid's columns, which Zoom's Snap puts points on.
    expect(restores(moved(8, 3), finerGrid(plainGrid))).toBe(false);
    // With no grid kept, or none laid out, as in Recover drafts.
    expect(restores(moved(5))).toBe(false);
    expect(!restoresNothing(moved(5, 3), file, "001")).toBe(false);
  });

  it("drops one with no ends on the grid's rows, whose grid lines up with nothing", () => {
    const freehand = { ...onGrid, points: [3 * 16, 16 * 16 + 5, 35 * 16, 600] };
    const drawn: InkDocument = { strokes: [freehand] };
    const kept = draft({
      strokes: [{ ...freehand, points: [8 * 16, 16 * 16 + 5, 40 * 16, 600] }],
      base: { kind: "none" },
      gridOrigin: 3,
    });
    expect(restoresNothing(kept, drawn, "001", plainGrid)).toBe(true);
  });

  describe.each([
    { view: "the usual view", grid: plainGrid },
    { view: "Zoom", grid: finerGrid(plainGrid) },
  ])("with ends in groups a half cell apart, in $view", ({ grid }) => {
    // One-point strokes on the row 16 pixels down: three on columns through
    // 0, by the usual grid's 16 pixels, and two each through 5 and 13, which
    // the finer grid's 8 would count as one group of four.
    const mixed: InkDocument = {
      strokes: [0, 16, 32, 5, 21, 13, 29].map((x) => ({
        tool: "pen",
        size: 256,
        points: [x * 16, 16 * 16],
      })),
    };
    /** A draft of `mixed` moved across by `pixels`, its grid through `origin`. */
    const kept = (pixels: number, origin: number): Draft =>
      draft({
        id: "mixed",
        strokes: mixed.strokes.map((one) => ({
          ...one,
          points: one.points.map((point, index) =>
            index % 2 === 0 ? point + pixels * 16 : point,
          ),
        })),
        base: { kind: "none" },
        gridOrigin: origin,
      });
    const target: DraftTarget = { kind: "file", path: "001.ink.png" };

    it("puts the grid through the largest group on opening", () => {
      expect(gridOriginOf(mixed, 0, plainGrid.spacing, grid)).toBe(0);
    });

    it("keeps a draft moved 5 pixels left with Snap off, its grid apart from that", () => {
      // The grid stayed through 0, which is 5 in the file's place.
      const moved = kept(-5, 0);
      expect(restoresNothing(moved, mixed, "001", grid)).toBe(false);
      expect(
        draftOffer(target, [moved], mixed, "001", undefined, grid),
      ).toEqual({ offer: moved, drop: [] });
    });

    it("drops a draft of the file with the grid where opening puts it", () => {
      const same = kept(0, 0);
      expect(restoresNothing(same, mixed, "001", grid)).toBe(true);
      expect(draftOffer(target, [same], mixed, "001", undefined, grid)).toEqual(
        { offer: undefined, drop: ["mixed"] },
      );
    });
  });

  it("offers such a draft back, and drops the others before it", () => {
    const target: DraftTarget = { kind: "file", path: "001.ink.png" };
    const free = { ...moved(5, 3), id: "free" };
    const saving = { ...moved(5, 8), id: "saving" };
    expect(
      draftOffer(target, [saving, free], file, "001", undefined, plainGrid),
    ).toEqual({ offer: free, drop: ["saving"] });
    // Without the grid, both are dropped, as before.
    expect(draftOffer(target, [saving, free], file, "001")).toEqual({
      offer: undefined,
      drop: ["saving", "free"],
    });
  });
});

describe("draftOffer", () => {
  const opened: InkDocument = { strokes: [stroke], base: layer };
  const file: DraftTarget = { kind: "file", path: "001.ink.png" };
  const nothing = (id: string): Draft => draft({ id });
  const something = (id: string): Draft =>
    draft({ id, strokes: [stroke, stroke] });

  it("offers the newest draft that brings something back, dropping the newer ones that bring nothing", () => {
    expect(
      draftOffer(
        file,
        [nothing("a"), nothing("b"), something("c"), nothing("d")],
        opened,
        "001",
      ),
    ).toEqual({ offer: something("c"), drop: ["a", "b"] });
  });

  it("drops every draft of a file that brings nothing back, and offers none", () => {
    expect(
      draftOffer(file, [nothing("a"), nothing("b")], opened, "001"),
    ).toEqual({ offer: undefined, drop: ["a", "b"] });
  });

  it("judges by the name the symbol has, and the file as opened", () => {
    // A draft that keeps a name, offered once the symbol has another.
    const named = draft({ id: "a", name: "gate" });
    expect(draftOffer(file, [named], opened, "gate").offer).toBeUndefined();
    expect(draftOffer(file, [named], opened, "001").offer).toBe(named);
    // The same draft over a file whose strokes are not its own.
    expect(
      draftOffer(file, [nothing("a")], { strokes: [], base: layer }, "001")
        .offer,
    ).toEqual(nothing("a"));
  });

  it("offers a new symbol's newest draft, whatever it holds", () => {
    const target: DraftTarget = { kind: "new", note: "Note.md" };
    expect(
      draftOffer(target, [nothing("a"), something("b")], opened, ""),
    ).toEqual({ offer: nothing("a"), drop: [] });
  });

  it("offers nothing when there is no draft", () => {
    expect(draftOffer(file, [], opened, "001")).toEqual({
      offer: undefined,
      drop: [],
    });
  });

  it("looks at the draft chosen first, then at the others, newest first", () => {
    const offered = [something("a"), nothing("b"), something("c")];
    expect(draftOffer(file, offered, opened, "001", "c")).toEqual({
      offer: something("c"),
      drop: [],
    });
    // One that brings nothing back is dropped as any other is.
    expect(draftOffer(file, offered, opened, "001", "b")).toEqual({
      offer: something("a"),
      drop: ["b"],
    });
    // One that is not kept for the symbol changes nothing.
    expect(draftOffer(file, offered, opened, "001", "z")).toEqual({
      offer: something("a"),
      drop: [],
    });
    const target: DraftTarget = { kind: "new", note: "Note.md" };
    expect(
      draftOffer(target, [nothing("a"), something("b")], opened, "", "b").offer,
    ).toEqual(something("b"));
  });
});

describe("unshownBase", () => {
  it("is a base layer taken from the file, or one kept that cannot be decoded", () => {
    const fromFile = draft({ base: { kind: "file" } });
    expect(unshownBase(fromFile, true)).toEqual({ kind: "file" });
    expect(unshownBase(fromFile, false)).toEqual({ kind: "file" });
    const kept = draft({ base: { kind: "kept", layer } });
    expect(unshownBase(kept, false)).toEqual({ kind: "kept", layer });
  });

  it("is none for a kept base layer shown, one lost, or none at all", () => {
    expect(
      unshownBase(draft({ base: { kind: "kept", layer } }), true),
    ).toBeUndefined();
    expect(
      unshownBase(draft({ base: { kind: "lost" } }), false),
    ).toBeUndefined();
    expect(
      unshownBase(draft({ base: { kind: "none" } }), true),
    ).toBeUndefined();
  });
});

describe("offerQuestion", () => {
  const kept = "21/11/2026, 10:00:00";
  const asked = "This ink has unsaved changes from 21/11/2026, 10:00:00.";
  const moved =
    " The ink was saved again since then, so its strokes may not line up.";
  const replaced =
    " The ink was saved again since then, so restoring puts this drawing in place of the saved one.";
  const retyped =
    " Its readings or translations changed since then, so look over what you typed before saving.";
  const unreadable =
    " Its base layer cannot be read, so only its strokes would come back.";
  /** The question's text for a draft made with `overrides`, read with `now`. */
  const content = (
    overrides: Partial<Draft>,
    now: { fingerprint?: string; drawing?: string },
    readable = true,
  ): string =>
    offerQuestion(
      draft(overrides),
      readable,
      { fingerprint: now.fingerprint, drawing: now.drawing },
      kept,
    ).content;

  it("asks whether to restore, and says when the draft was kept", () => {
    expect(
      offerQuestion(draft(), true, { fingerprint: "f", drawing: "d" }, kept),
    ).toEqual({ title: "Restore the unsaved drawing?", content: asked });
  });

  it("says nothing more when the file is as the draft was kept over", () => {
    expect(
      content(
        { fingerprint: "f", drawing: "d" },
        { fingerprint: "f", drawing: "d" },
      ),
    ).toBe(asked);
    // Typed text over an unchanged file, and a draft kept before drafts
    // recorded a drawing, are the ordinary offer after a crash.
    expect(
      content(
        { fingerprint: "f", drawing: "d", text: { reading: "ka" } },
        { fingerprint: "f", drawing: "d" },
      ),
    ).toBe(asked);
    expect(
      content({ fingerprint: "f" }, { fingerprint: "f", drawing: "d" }),
    ).toBe(asked);
  });

  it("compares nothing for a new symbol, or a draft of one, which have no file", () => {
    expect(content({ fingerprint: "f" }, {})).toBe(asked);
    expect(content({}, { fingerprint: "g", drawing: "d" })).toBe(asked);
  });

  it("says the strokes may not line up when the drawing was saved again", () => {
    expect(
      content(
        { fingerprint: "f", drawing: "d" },
        { fingerprint: "g", drawing: "e" },
      ),
    ).toBe(asked + moved);
    // A draft from before drawings were fingerprinted counts any change, even
    // where the file has no such fingerprint either.
    expect(
      content({ fingerprint: "f" }, { fingerprint: "g", drawing: "d" }),
    ).toBe(asked + moved);
    expect(content({ fingerprint: "f" }, { fingerprint: "g" })).toBe(
      asked + moved,
    );
    // Its typed text changes nothing about that.
    expect(
      content(
        { fingerprint: "f", drawing: "d", text: { reading: "ka" } },
        { fingerprint: "g", drawing: "e" },
      ),
    ).toBe(asked + moved);
  });

  // Such a draft restores its whole drawing as it was kept, as after a crash
  // once a save it was kept during wrote the file (#520).
  it("says that restoring replaces the saved drawing, not that its strokes may not line up, for a draft with its own base layer or none", () => {
    const now = { fingerprint: "g", drawing: "e" };
    for (const base of [
      { kind: "kept", layer },
      { kind: "none" },
      { kind: "lost" },
    ] as const) {
      expect(content({ fingerprint: "f", drawing: "d", base }, now)).toBe(
        asked + replaced,
      );
      expect(content({ fingerprint: "f", base }, now)).toBe(asked + replaced);
    }
    // Unless only the text changed, which moves nothing.
    expect(
      content(
        {
          fingerprint: "f",
          drawing: "e",
          base: { kind: "kept", layer },
          text: { reading: "ka" },
        },
        now,
      ),
    ).toBe(asked + retyped);
    // The editor offers a draft whose base layer cannot be read as one with
    // none.
    expect(
      content({ fingerprint: "f", base: { kind: "none" } }, now, false),
    ).toBe(asked + replaced + unreadable);
  });

  it("says to look over typed text when only the readings or translations changed", () => {
    const textOnly = { fingerprint: "g", drawing: "d" };
    expect(
      content(
        { fingerprint: "f", drawing: "d", text: { reading: "ka" } },
        textOnly,
      ),
    ).toBe(asked + retyped);
    // Unless it puts no typed text back, when nothing it holds is affected.
    expect(content({ fingerprint: "f", drawing: "d" }, textOnly)).toBe(asked);
    expect(
      content({ fingerprint: "f", drawing: "d", text: {} }, textOnly),
    ).toBe(asked);
  });

  it("says when its base layer cannot be read, after anything else", () => {
    const now = { fingerprint: "f", drawing: "d" };
    expect(content({ fingerprint: "f", drawing: "d" }, now, false)).toBe(
      asked + unreadable,
    );
    expect(content({ fingerprint: "e", drawing: "c" }, now, false)).toBe(
      asked + moved + unreadable,
    );
    expect(
      content(
        { fingerprint: "e", drawing: "d", text: { reading: "ka" } },
        now,
        false,
      ),
    ).toBe(asked + retyped + unreadable);
  });
});

describe("sameTarget", () => {
  it("compares by kind and path, and a new symbol by its note", () => {
    expect(
      sameTarget({ kind: "file", path: "a" }, { kind: "file", path: "a" }),
    ).toBe(true);
    expect(
      sameTarget({ kind: "file", path: "a" }, { kind: "new", note: "a" }),
    ).toBe(false);
    expect(
      sameTarget(
        { kind: "new", note: "a" },
        { kind: "new", note: "a", file: { path: "b", fingerprint: "c" } },
      ),
    ).toBe(true);
  });
});
