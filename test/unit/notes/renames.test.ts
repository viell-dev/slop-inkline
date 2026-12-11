import type { EventRef } from "obsidian";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parentPath } from "../../../src/notes/names.ts";
import {
  checkRename,
  renameChecked,
  renameSaved,
  renamingOf,
  type RenameApp,
  type RenameFiles,
  type Renaming,
  type RenameVault,
} from "../../../src/notes/renames.ts";
import type { VaultFile } from "../../../src/notes/vault.ts";

/** A file of the fake vault: an object of its own, as Obsidian's `TFile` is. */
class Fake implements VaultFile {
  path: string;

  constructor(path: string) {
    this.path = path;
  }

  get name(): string {
    return this.path.slice(this.path.lastIndexOf("/") + 1);
  }
}

type Listener = (file: { readonly path: string }, oldPath: string) => unknown;

/**
 * Obsidian's vault as a rename reaches it: files and folders by their paths,
 * and its reports of changes to them, which a test makes through it.
 */
class FakeVault implements RenameVault<Fake> {
  readonly files = new Map<string, Fake>();
  readonly folders = new Set([""]);
  readonly #listeners = new Map<EventRef, { name: string; call: Listener }>();

  add(path: string): Fake {
    const file = new Fake(path);
    this.files.set(path, file);
    this.#tell("create", file, "");
    return file;
  }

  delete(file: Fake): void {
    this.files.delete(file.path);
    this.#tell("delete", file, "");
  }

  move(file: Fake, to: string): void {
    const from = file.path;
    this.files.delete(from);
    file.path = to;
    this.files.set(to, file);
    this.#tell("rename", file, from);
  }

  getFileByPath(path: string): Fake | null {
    return this.files.get(path) ?? null;
  }

  getFolderByPath(path: string): {
    readonly children: readonly { name: string; path: string }[];
  } | null {
    const folder = path === "/" ? "" : path;
    if (!this.folders.has(folder)) return null;
    const paths = [...this.files.keys(), ...this.folders].filter(
      (child) => child !== "" && parentPath(child) === folder,
    );
    return {
      children: paths.map((child) => ({
        name: child.slice(child.lastIndexOf("/") + 1),
        path: child,
      })),
    };
  }

  getAbstractFileByPath(path: string): unknown {
    return this.files.get(path) ?? (this.folders.has(path) ? { path } : null);
  }

  on(name: string, call: Listener): EventRef {
    const ref: EventRef = {};
    this.#listeners.set(ref, { name, call });
    return ref;
  }

  offref(ref: EventRef): void {
    this.#listeners.delete(ref);
  }

  /** How many listeners the vault still has, which a rename removes. */
  get listening(): number {
    return this.#listeners.size;
  }

  #tell(name: string, file: Fake, oldPath: string): void {
    for (const listener of [...this.#listeners.values()]) {
      if (listener.name === name) listener.call(file, oldPath);
    }
  }
}

/**
 * What a test's rename is given: a fake vault, an Obsidian that moves a file
 * when a test lets it, and open notes that a test can be saving.
 */
interface Setup {
  readonly vault: FakeVault;
  readonly files: RenameFiles<Fake>;
  readonly unload: () => void;
  /** Each step the rename reached outside renames.ts, in order. */
  readonly steps: string[];
  /** Runs while the open notes are saved, before the save resolves. */
  whileSaving: () => void | Promise<void>;
  /** Runs as the rename asks whether every note is still saved. */
  whenChecked: () => void;
  /** Whether every note is still saved, as the rename asks after saving. */
  stillSaved: () => boolean;
  /** Runs as Obsidian's `renameFile` is called. */
  whenMoving: () => void;
  /** What Obsidian's `renameFile` waits for before it moves the file. */
  moving: Promise<void>;
}

/**
 * A fake vault with the folder `dir` and the symbol `dir/001.ink.png` in it,
 * and an Obsidian with the metadata cache `app` gives, if any.
 */
function setUp(app: Partial<Pick<RenameApp<Fake>, "metadataCache">> = {}): {
  setup: Setup;
  file: Fake;
} {
  const vault = new FakeVault();
  vault.folders.add("dir");
  const file = vault.add("dir/001.ink.png");
  const controller = new AbortController();
  const steps: string[] = [];
  const setup: Setup = {
    vault,
    unload: () => {
      controller.abort();
    },
    steps,
    whileSaving: () => undefined,
    whenChecked: () => undefined,
    stillSaved: () => true,
    whenMoving: () => undefined,
    moving: Promise.resolve(),
    files: {
      app: {
        vault,
        metadataCache: app.metadataCache ?? {
          resolvedLinks: {},
          unresolvedLinks: {},
        },
        fileManager: {
          renameFile: async (moved, to) => {
            steps.push(`renameFile ${moved.path} to ${to}`);
            setup.whenMoving();
            await setup.moving;
            if (vault.getAbstractFileByPath(to) !== null) {
              throw new Error("Destination file already exists!");
            }
            vault.move(moved, to);
          },
        },
      },
      unloaded: controller.signal,
      beingRenamed: new WeakSet(),
      stalledAfter: () => 5000,
      pathIn: (folder, name) => (folder === "" ? name : `${folder}/${name}`),
      saveOpenNotes: async () => {
        steps.push("saveOpenNotes");
        await setup.whileSaving();
        return () => {
          steps.push("unchanged");
          setup.whenChecked();
          return setup.stillSaved();
        };
      },
    },
  };
  return { setup, file };
}

/** No one is asked anything, and no one is told of a wait. */
const wait = { told: () => undefined, asked: () => false };

/** The rename of `file` to `name`, as it is asked. */
function renaming(
  files: RenameFiles<Fake>,
  file: Fake,
  name: string,
): Renaming<Fake> {
  const asked = renamingOf(files, file, { kind: "name", name });
  if (asked === undefined) throw new Error(`${name} keeps the file's name`);
  return asked;
}

/** A promise and what ends it, for a step a test holds. */
function held(): { promise: Promise<void>; release: () => void } {
  let release = (): void => undefined;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

/** Once every step that waits for nothing more has run. */
function settled(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  vi.stubGlobal("window", { setInterval, clearInterval });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("renameSaved", () => {
  it("saves the open notes and then has Obsidian move the file", async () => {
    const { setup, file } = setUp();
    const { files, vault, steps } = setup;
    await renameSaved(files, renaming(files, file, "Ka"), wait);
    expect(steps).toEqual([
      "saveOpenNotes",
      "unchanged",
      "renameFile dir/001.ink.png to dir/Ka.ink.png",
    ]);
    expect(vault.getFileByPath("dir/Ka.ink.png")).toBe(file);
    expect(files.beingRenamed.has(file)).toBe(false);
    expect(vault.listening).toBe(0);
  });

  it("refuses a second rename while Obsidian still renames the file", async () => {
    const { setup, file } = setUp();
    const { files, vault, steps } = setup;
    const moving = held();
    setup.moving = moving.promise;
    const first = renameSaved(files, renaming(files, file, "Ka"), wait);
    await vi.waitFor(() => {
      expect(files.beingRenamed.has(file)).toBe(true);
    });
    // Asked as the library asks it, and as an editor's save does.
    expect(() => checkRename(files, file, "Ki")).toThrow(
      "Obsidian is still renaming this ink.",
    );
    await expect(
      renameSaved(files, renaming(files, file, "Ki"), wait),
    ).rejects.toThrow("Obsidian is still renaming this ink.");
    moving.release();
    await first;
    // Refused at once, before it saved a note.
    expect(steps).toEqual([
      "saveOpenNotes",
      "unchanged",
      "renameFile dir/001.ink.png to dir/Ka.ink.png",
    ]);
    expect(vault.getFileByPath("dir/Ka.ink.png")).toBe(file);
    // Once Obsidian is done, the file can be renamed again.
    expect(checkRename(files, file, "Ki")?.to).toBe("dir/Ki.ink.png");
  });

  it("refuses a rename that reaches Obsidian while it still renames the file", async () => {
    const { setup, file } = setUp();
    const { files, vault } = setup;
    const saving = held();
    setup.whileSaving = () => saving.promise;
    // Both are asked before either has saved the notes, so both pass the
    // first checks.
    const first = renameSaved(files, renaming(files, file, "Ka"), wait);
    const second = renameSaved(files, renaming(files, file, "Ki"), wait);
    const refused = expect(second).rejects.toThrow(
      "Obsidian is still renaming this ink.",
    );
    const moving = held();
    setup.moving = moving.promise;
    saving.release();
    // The first reaches Obsidian; the file is still at its path while
    // Obsidian waits, so only the second's last look at the set refuses it.
    await settled();
    moving.release();
    await first;
    await refused;
    expect(vault.getFileByPath("dir/Ka.ink.png")).toBe(file);
  });

  it("renames nothing once Inkline has unloaded", async () => {
    const { setup, file } = setUp();
    const { files, steps } = setup;
    const asked = renaming(files, file, "Ka");
    setup.unload();
    await expect(renameSaved(files, asked, wait)).rejects.toThrow(
      "Inkline was disabled",
    );
    expect(steps).toEqual([]);
    expect(setup.vault.getFileByPath("dir/001.ink.png")).toBe(file);
  });

  it("renames nothing if Inkline unloads while the notes are saved", async () => {
    const { setup, file } = setUp();
    const { files, steps } = setup;
    setup.whileSaving = setup.unload;
    await expect(
      renameSaved(files, renaming(files, file, "Ka"), wait),
    ).rejects.toThrow("Inkline was disabled");
    expect(steps).toEqual(["saveOpenNotes", "unchanged"]);
    expect(setup.vault.getFileByPath("dir/001.ink.png")).toBe(file);
    expect(files.beingRenamed.has(file)).toBe(false);
  });

  it("stops waiting for Obsidian once Inkline unloads", async () => {
    // Another rename Obsidian has queued, which never ends.
    const metadataCache = {
      resolvedLinks: {},
      unresolvedLinks: {},
      isCacheClean: () => false,
      onCleanCache: () => undefined,
    };
    const { setup, file } = setUp({ metadataCache });
    const { files, steps } = setup;
    Object.assign(files.app.fileManager, {
      updateQueue: { promise: held().promise },
      inProgressUpdates: null,
    });
    const renamed = renameSaved(files, renaming(files, file, "Ka"), wait);
    await settled();
    setup.unload();
    await expect(renamed).rejects.toThrow("Inkline was disabled");
    expect(steps).toEqual(["saveOpenNotes"]);
    expect(setup.vault.getFileByPath("dir/001.ink.png")).toBe(file);
  });

  describe("checks the rename again after the notes are saved", () => {
    it("refusing a file deleted meanwhile", async () => {
      const { setup, file } = setUp();
      const { files, vault, steps } = setup;
      setup.whileSaving = () => {
        vault.delete(file);
        vault.add("dir/001.ink.png");
      };
      await expect(
        renameSaved(files, renaming(files, file, "Ka"), wait),
      ).rejects.toThrow("the file was deleted or replaced meanwhile");
      expect(steps).toEqual(["saveOpenNotes", "unchanged"]);
      expect(vault.getFileByPath("dir/Ka.ink.png")).toBeNull();
    });

    it("refusing a file renamed elsewhere meanwhile", async () => {
      const { setup, file } = setUp();
      const { files, vault, steps } = setup;
      setup.whileSaving = () => {
        vault.move(file, "dir/Ko.ink.png");
      };
      await expect(
        renameSaved(files, renaming(files, file, "Ka"), wait),
      ).rejects.toThrow("the file was renamed to dir/Ko.ink.png meanwhile");
      expect(steps).toEqual(["saveOpenNotes", "unchanged"]);
    });

    it("refusing a name another file took meanwhile, in any letter case", async () => {
      const { setup, file } = setUp();
      const { files, vault, steps } = setup;
      setup.whileSaving = () => {
        vault.add("dir/ka.ink.png");
      };
      await expect(
        renameSaved(files, renaming(files, file, "Ka"), wait),
      ).rejects.toThrow("dir already has an ink named Ka");
      expect(steps).toEqual(["saveOpenNotes", "unchanged"]);
      expect(vault.getFileByPath("dir/001.ink.png")).toBe(file);
    });

    it("refusing a name taken while Obsidian's own waits clear", async () => {
      let clean = false;
      const cleaning: (() => void)[] = [];
      // Obsidian's index, behind with the notes just saved.
      const metadataCache = {
        resolvedLinks: {},
        unresolvedLinks: {},
        isCacheClean: () => clean,
        onCleanCache: (call: () => void) => {
          cleaning.push(call);
        },
      };
      const { setup, file } = setUp({ metadataCache });
      const { files, vault, steps } = setup;
      Object.assign(files.app.fileManager, {
        updateQueue: { promise: Promise.resolve() },
        inProgressUpdates: null,
      });
      const renamed = renameSaved(files, renaming(files, file, "Ka"), wait);
      await vi.waitFor(() => {
        expect(cleaning).toHaveLength(1);
      });
      expect(steps).toEqual(["saveOpenNotes"]);
      vault.add("dir/Ka.ink.png");
      clean = true;
      for (const call of cleaning) call();
      await expect(renamed).rejects.toThrow("dir already has an ink named Ka");
      expect(steps).toEqual(["saveOpenNotes", "unchanged"]);
    });

    it("with nothing waiting between that check and Obsidian's move", async () => {
      const { setup, file } = setUp();
      const { files, vault, steps } = setup;
      // Takes the name a moment after the last thing the rename hears from
      // the notes. Had it waited for anything before calling Obsidian, this
      // would come first, and the rename be refused, or Obsidian called with
      // the name taken. It comes once Obsidian has the rename, which tells of
      // it.
      setup.whenChecked = () => {
        queueMicrotask(() => {
          vault.add("dir/ka.ink.png");
        });
      };
      const seen: (Fake | null)[] = [];
      setup.whenMoving = () => {
        seen.push(vault.getFileByPath("dir/ka.ink.png"));
      };
      await expect(
        renameSaved(files, renaming(files, file, "Ka"), wait),
      ).rejects.toMatchObject({
        name: "RenameDisturbed",
        message:
          "dir/ka.ink.png was created while Obsidian was renaming it, and Obsidian renamed the file to Ka.ink.png all the same",
        renamed: true,
      });
      expect(seen).toEqual([null]);
      expect(steps).toEqual([
        "saveOpenNotes",
        "unchanged",
        "renameFile dir/001.ink.png to dir/Ka.ink.png",
      ]);
    });
  });

  it("goes through the notes again for one typed in while they were saved", async () => {
    const { setup, file } = setUp();
    const { files, steps } = setup;
    let saves = 0;
    setup.whileSaving = () => {
      saves++;
    };
    setup.stillSaved = () => saves > 1;
    await renameSaved(files, renaming(files, file, "Ka"), wait);
    expect(steps).toEqual([
      "saveOpenNotes",
      "unchanged",
      "saveOpenNotes",
      "unchanged",
      "renameFile dir/001.ink.png to dir/Ka.ink.png",
    ]);
  });

  it("gives up on notes that keep changing", async () => {
    const { setup, file } = setUp();
    const { files, steps } = setup;
    setup.stillSaved = () => false;
    await expect(
      renameSaved(files, renaming(files, file, "Ka"), wait),
    ).rejects.toThrow("the open notes kept changing while they were saved");
    expect(steps.filter((step) => step === "saveOpenNotes")).toHaveLength(3);
    expect(steps).not.toContain("renameFile dir/001.ink.png to dir/Ka.ink.png");
  });

  it("refuses a change made before it was called, without saving a note", async () => {
    const { setup, file } = setUp();
    const { files, vault, steps } = setup;
    const asked = renaming(files, file, "Ka");
    vault.add("dir/Ka.ink.png");
    await expect(renameSaved(files, asked, wait)).rejects.toThrow(
      "dir already has an ink named Ka",
    );
    expect(steps).toEqual([]);
  });

  it("tells what came between once Obsidian had the rename", async () => {
    const { setup, file } = setUp();
    const { files, vault } = setup;
    const moving = held();
    setup.moving = moving.promise;
    const renamed = renameSaved(files, renaming(files, file, "Ka"), wait);
    await vi.waitFor(() => {
      expect(files.beingRenamed.has(file)).toBe(true);
    });
    // Made outside Obsidian, as Obsidian waits to move the file there.
    vault.add("dir/Ka.ink.png");
    moving.release();
    await expect(renamed).rejects.toMatchObject({
      name: "RenameDisturbed",
      message:
        "dir/Ka.ink.png was created while Obsidian was renaming it, and the file is still dir/001.ink.png",
      renamed: false,
    });
    expect(files.beingRenamed.has(file)).toBe(false);
  });
});

describe("renameChecked", () => {
  it("is stopped before it reaches Obsidian", async () => {
    const { setup, file } = setUp();
    const { files, steps } = setup;
    const saving = held();
    setup.whileSaving = () => saving.promise;
    const work = renameChecked(files, renaming(files, file, "Ka"), wait);
    expect(work.stop()).toBe(true);
    saving.release();
    await expect(work.done).rejects.toThrow("The rename was stopped.");
    expect(steps).toEqual(["saveOpenNotes", "unchanged"]);
  });

  it("cannot be stopped once Obsidian has it", async () => {
    const { setup, file } = setUp();
    const { files } = setup;
    const moving = held();
    setup.moving = moving.promise;
    const work = renameChecked(files, renaming(files, file, "Ka"), wait);
    await vi.waitFor(() => {
      expect(files.beingRenamed.has(file)).toBe(true);
    });
    expect(work.stop()).toBe(false);
    moving.release();
    await work.done;
    expect(setup.vault.getFileByPath("dir/Ka.ink.png")).toBe(file);
  });
});

describe("checkRename", () => {
  it("keeps the name typed again, and checks a new one", () => {
    const { setup, file } = setUp();
    expect(checkRename(setup.files, file, " 001 ")).toBeUndefined();
    expect(checkRename(setup.files, file, "")).toBeUndefined();
    const asked: Renaming<Fake> | undefined = checkRename(
      setup.files,
      file,
      "Ka",
    );
    expect(asked).toEqual({
      file,
      from: "dir/001.ink.png",
      fileName: "001.ink.png",
      name: "Ka",
      to: "dir/Ka.ink.png",
    });
  });

  it("refuses a file no longer in the vault, and a name it cannot take", () => {
    const { setup, file } = setUp();
    expect(() => checkRename(setup.files, file, "CON")).toThrow(
      "CON is a name Windows keeps for itself",
    );
    setup.vault.add("dir/Ka.ink.png");
    expect(() => checkRename(setup.files, file, "KA")).toThrow(
      "dir already has an ink named KA",
    );
    setup.vault.delete(file);
    expect(() => checkRename(setup.files, file, "Ki")).toThrow(
      "The ink is no longer in the vault.",
    );
  });
});
