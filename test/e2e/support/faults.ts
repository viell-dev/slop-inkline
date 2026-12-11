// Faults that end-to-end tests stand in for in real Obsidian: calls that are
// slow or held midway, saves that fail, storage that is full, a copy that stops
// part-way, and a watch of the disk that has not reported yet; and undoStubs(),
// which takes away what a test left of them.

import { browser } from "@wdio/globals";

/**
 * The methods of Obsidian's objects that tests replace, by the object they
 * are on. A replacement is the object's own, over what its prototype has, so
 * that removing it puts Obsidian's back.
 */
const replaceable = {
  vault: [
    "copy",
    "create",
    "createBinary",
    "modify",
    "modifyBinary",
    "process",
    "read",
    "readBinary",
    "rename",
  ],
  adapter: [
    "copy",
    "exists",
    "read",
    "readBinary",
    "remove",
    "rename",
    "write",
    "writeBinary",
  ],
  fileManager: ["renameFile", "trashFile"],
  subtle: ["digest"],
} as const;

/**
 * The longest {@link undoStubs} waits for what it let go to finish, as long as
 * `startOver()` in support/start-over.ts waits for a note's save.
 */
const letGoBound = 15_000;

/**
 * Takes away whatever a test held or replaced and did not put back, as a test
 * that fails midway leaves it, so that one failure does not become many.
 *
 * It ends every operation still held by {@link hold} or {@link holdDecoding},
 * or by any other gate that registered to be ended here. Such a gate keeps
 * how to end what it holds as a property of the renderer's window, named
 * `inklineAtEnd-` and a name of the gate's own, which this calls once and
 * removes. A gate that does not register ends what it holds in its own test's
 * `finally` or its block's `afterEach`.
 *
 * What Obsidian itself does is let go, as if the test had let it go: what
 * {@link hold} holds as `move`, `save`, or `index`, on the adapter, or as
 * `link`. Failing it would reject it inside Obsidian's own rename or link
 * update, which need not recover for the tests after it. Only Inkline's own
 * vault calls that {@link hold} holds are failed, with "The test ended with
 * this held.", so that what they would do next does not happen. What
 * {@link holdDecoding} holds is let go, and so must be what a gate of a spec
 * file holds on the adapter or `fileManager`. So is what `holdNextRead` and
 * `holdNextWrite` in support/symbol-text.ts hold, as their tests' own
 * clean-up let it go before these gates registered here.
 *
 * A gate that lets a call go, here or in its own test, can keep the call in
 * the renderer's `inklineLetGo`, a set of `{ gate, call }` with the gate's
 * name and the call's promise, until the call ends, as {@link hold},
 * {@link holdDecoding}, `holdNextRead`, and `holdNextWrite` do. This waits
 * for every call in it to end, whether it resolves or rejects, before
 * anything else, so that what was let go is done before `startOver()`
 * resets the vault: a write let go could otherwise land after the reset. It
 * waits at most `letGoBound` ms, {@link letGoBound} unless a test says
 * otherwise, and then fails, naming each gate whose call had not ended, once
 * the rest of this is done, so that one test that cannot finish does not
 * leave its stubs to the tests after it. A call that had not ended stays in
 * the set, so that the next clean-up waits for it too.
 *
 * It does not wait for what Inkline does once such a call ends, which is
 * Inkline's own work, out of a test's reach: the write that follows a held
 * read, the rename that can follow a held write, or a save queued behind a
 * held one, as in symbol-text-unfinished-writes.e2e.ts and
 * symbol-text-concurrent-saves.e2e.ts. So a test that fails with such a call
 * held can leave that work to touch the vault after the reset. An editor's
 * save is waited for all the same, as an editor does not close while it
 * saves and `startOver()` closes every modal; a save from the library's
 * Details is not. Waiting for the rest would need a view of Inkline's
 * queue of writes from a test, which changes the plugin, a wait for the vault
 * to stay quiet, which is a guess, or a wait made for each test that knows
 * its next step, and removed when the test ends well; none is worth it for
 * what has never been seen to fail a test, and only can after another test
 * has failed (#358).
 *
 * It then takes {@link hold}'s gate away, so that a later {@link waitForHeld}
 * or {@link letGo} cannot take it for its own; undoes {@link delayVault} and
 * {@link holdDecoding}; and removes every replacement of a method in
 * `replaceable` that Obsidian's object did not have as its own when this
 * first ran in the window, with the originals tests keep beside them under
 * names that start with `inkline`. `startOver()` does this first.
 */
export async function undoStubs({
  letGoBound: bound = letGoBound,
}: { letGoBound?: number } = {}): Promise<void> {
  const unfinished = await browser.execute(async (longest) => {
    for (const key of Object.keys(window)) {
      if (!key.startsWith("inklineAtEnd-")) continue;
      const end: unknown = Reflect.get(window, key);
      Reflect.deleteProperty(window, key);
      if (typeof end === "function") Reflect.apply(end, undefined, []);
    }
    // Its gate, settled now, which a later test's waitForHeld() or letGo()
    // would otherwise take for its own.
    Reflect.deleteProperty(window, "inklineHoldGate");
    Reflect.deleteProperty(window, "inklineFollowedStatus");
    // Every call let go that has not ended, from this clean-up or before.
    const known: unknown = Reflect.get(window, "inklineLetGo");
    const letGo: { gate: string; call: Promise<unknown> }[] = [];
    if (known instanceof Set) {
      for (const entry of known) {
        const gate: unknown = Reflect.get(entry as object, "gate");
        const call: unknown = Reflect.get(entry as object, "call");
        if (typeof gate === "string" && call instanceof Promise) {
          letGo.push({ gate, call });
        }
      }
    }
    const ended = new Set<Promise<unknown>>();
    const ignore = (): void => undefined;
    let timer = 0;
    await Promise.race([
      Promise.all(
        letGo.map(async ({ call }) => {
          await call.then(ignore, ignore);
          ended.add(call);
        }),
      ),
      new Promise((resolve) => {
        timer = window.setTimeout(resolve, longest);
      }),
    ]);
    window.clearTimeout(timer);
    return letGo.filter(({ call }) => !ended.has(call)).map(({ gate }) => gate);
  }, bound);
  await restoreVault();
  await restoreDecoding();
  await browser.executeObsidian(({ app }, methods) => {
    const owners: Record<keyof typeof methods, object> = {
      vault: app.vault,
      adapter: app.vault.adapter,
      fileManager: app.fileManager,
      subtle: crypto.subtle,
    };
    // What Obsidian had as its own when the window was new, which is left.
    const known: unknown = Reflect.get(window, "inklineOwnMethods");
    const own = Array.isArray(known) ? known : [];
    if (!Array.isArray(known)) {
      for (const [owner, names] of Object.entries(methods)) {
        const target = owners[owner as keyof typeof methods];
        for (const name of names) {
          if (Object.hasOwn(target, name)) own.push(`${owner}.${name}`);
        }
      }
      Reflect.set(window, "inklineOwnMethods", own);
    }
    for (const [owner, names] of Object.entries(methods)) {
      const target = owners[owner as keyof typeof methods];
      for (const name of names) {
        if (Object.hasOwn(target, name) && !own.includes(`${owner}.${name}`)) {
          Reflect.deleteProperty(target, name);
        }
      }
      for (const key of Object.keys(target)) {
        if (key.startsWith("inkline")) Reflect.deleteProperty(target, key);
      }
    }
  }, replaceable);
  if (unfinished.length > 0) {
    throw new Error(
      `undoStubs() let go what ${unfinished.map((name) => `the ${name} gate`).join(" and ")} held, and it did not finish within ${String(bound)} ms`,
    );
  }
}

const delayable = [
  "createBinary",
  "modify",
  "modifyBinary",
  "readBinary",
  "process",
] as const;

/**
 * Makes a vault method wait `ms` before it starts its work, or after it has
 * done it and before it resolves, until {@link restoreVault}, so that a test
 * can act meanwhile. Each call is counted as it starts and as it ends, delay
 * and all, for {@link waitForDelayed}.
 */
export async function delayVault(
  name: (typeof delayable)[number],
  ms: number,
  when: "before" | "after" = "after",
): Promise<void> {
  await browser.executeObsidian(
    ({ app }, method, wait, when) => {
      const original: unknown = Reflect.get(app.vault, method);
      if (typeof original !== "function") throw new Error(`no ${method}`);
      const pause = () =>
        new Promise((resolve) => window.setTimeout(resolve, wait));
      const calls = { started: 0, ended: 0 };
      Reflect.set(window, `inklineDelayedCalls-${method}`, calls);
      Reflect.set(app.vault, `inklineDelayed-${method}`, original);
      Reflect.set(
        app.vault,
        method,
        async (...args: unknown[]): Promise<unknown> => {
          calls.started++;
          try {
            if (when === "before") await pause();
            const result: unknown = await Reflect.apply(
              original,
              app.vault,
              args,
            );
            if (when === "after") await pause();
            return result;
          } finally {
            calls.ended++;
          }
        },
      );
    },
    name,
    ms,
    when,
  );
}

/**
 * Waits until every call of `name` that the latest {@link delayVault} of it
 * delayed has ended, once one has started, even after {@link restoreVault}.
 */
export async function waitForDelayed(
  name: (typeof delayable)[number],
): Promise<void> {
  let seen = "";
  try {
    await browser.waitUntil(async () => {
      const calls = await browser.execute(
        (method) =>
          (Reflect.get(window, `inklineDelayedCalls-${method}`) as
            { started: number; ended: number } | undefined) ?? {
            started: 0,
            ended: 0,
          },
        name,
      );
      seen = JSON.stringify(calls);
      return calls.started > 0 && calls.ended === calls.started;
    });
  } catch (error) {
    throw new Error(`waited for the delayed ${name} to end, but saw ${seen}`, {
      cause: error,
    });
  }
}

/** Undoes every {@link delayVault}. */
export async function restoreVault(): Promise<void> {
  await browser.executeObsidian(
    ({ app }, methods) => {
      for (const method of methods) {
        const original: unknown = Reflect.get(
          app.vault,
          `inklineDelayed-${method}`,
        );
        if (typeof original !== "function") continue;
        Reflect.set(app.vault, method, original);
        Reflect.deleteProperty(app.vault, `inklineDelayed-${method}`);
      }
    },
    [...delayable],
  );
}

/**
 * What a save or a rename can stop in, as on a drive that stopped answering.
 * `obsidians` marks what Obsidian itself does, which {@link undoStubs} lets
 * go rather than fails, as {@link undoStubs} says. `makes` holds only a write
 * that makes a file the vault does not have yet. `argument` is which of the
 * call's arguments names the file it is held by.
 */
const holdable = {
  /** Obsidian's own move of a file, in the real `renameFile`. */
  move: {
    owner: "adapter",
    method: "rename",
    ending: ".ink.png",
    obsidians: true,
    makes: false,
    argument: 0,
  },
  /** A note's save, which comes before the move. */
  save: {
    owner: "adapter",
    method: "write",
    ending: ".md",
    obsidians: true,
    makes: false,
    argument: 0,
  },
  /**
   * A note's read, as a rename reads each open note before the move, to see
   * whether it has text to save.
   */
  read: {
    owner: "vault",
    method: "read",
    ending: ".md",
    obsidians: false,
    makes: false,
    argument: 0,
  },
  /** A symbol's save, which comes before an editor's rename. */
  write: {
    owner: "vault",
    method: "modifyBinary",
    ending: ".ink.png",
    obsidians: false,
    makes: false,
    argument: 0,
  },
  /**
   * A new symbol's first save, which makes its file: Inkline writes the bytes
   * to a file of its own and has Obsidian's adapter copy that to the path,
   * which makes the file only where nothing is (#413). Held by the path it
   * copies to, its second argument.
   */
  create: {
    owner: "adapter",
    method: "copy",
    ending: ".ink.png",
    obsidians: false,
    makes: true,
    argument: 1,
  },
  /**
   * A symbol's read, as opening it reads it, or a look at it before a save or
   * after the vault reports a change to it.
   */
  readSymbol: {
    owner: "vault",
    method: "readBinary",
    ending: ".ink.png",
    obsidians: false,
    makes: false,
    argument: 0,
  },
  /**
   * A link's update in a note, which comes after the move. Inkline inserts
   * its embeds through the same method, which this holds as well, and
   * {@link undoStubs} lets go too.
   */
  link: {
    owner: "vault",
    method: "process",
    ending: ".md",
    obsidians: true,
    makes: false,
    argument: 0,
  },
  /**
   * Obsidian's index reading a note it has not indexed yet, which it reads as
   * bytes. Obsidian's `renameFile` waits for the index before the move.
   */
  index: {
    owner: "adapter",
    method: "readBinary",
    ending: ".md",
    obsidians: true,
    makes: false,
    argument: 0,
  },
} as const;

/**
 * Has `what` wait until {@link letGo}, for every file whose path ends with
 * `ending`, `what`'s own by default: before it starts its work, or, `after`,
 * once it has done it and before its caller hears. Failed by {@link letGo},
 * it rejects, having done its work if it was held after it. A test that ends
 * with one held leaves it to {@link undoStubs}, which lets it go if Obsidian
 * owns it and fails it otherwise. Let go or failed either way, each call that
 * reached the gate is kept in the renderer's `inklineLetGo` until it ends, so
 * that {@link undoStubs} waits for it before the vault is reset.
 *
 * Each call makes a gate of its own, the renderer's `inklineHoldGate` until
 * the next call replaces it whole: what reaches the gate,
 * {@link waitForHeld}, and {@link letGo} all go by that one object, so that
 * an older operation, reaching its own gate or settling, never marks a newer
 * gate as reached.
 */
export async function hold(
  what: keyof typeof holdable,
  ending: string = holdable[what].ending,
  when: "before" | "after" = "before",
): Promise<void> {
  await browser.executeObsidian(
    (
      { app },
      { owner, method, obsidians, makes, argument },
      name,
      end,
      when,
    ) => {
      const target = owner === "adapter" ? app.vault.adapter : app.vault;
      const original: unknown = Reflect.get(target, method);
      if (typeof original !== "function") throw new Error(`no ${method}`);
      /** The calls that have reached the gate and not ended. */
      const reached = new Set<Promise<unknown>>();
      let settle: (failure?: string) => void = () => undefined;
      const released = new Promise<void>((resolve, reject) => {
        settle = (failure) => {
          // Kept until they end, for undoStubs() to wait for.
          const known: unknown = Reflect.get(window, "inklineLetGo");
          const letGo = known instanceof Set ? known : new Set<unknown>();
          Reflect.set(window, "inklineLetGo", letGo);
          for (const call of reached) {
            const entry = { gate: `hold-${name}`, call };
            letGo.add(entry);
            const forget = (): void => {
              letGo.delete(entry);
            };
            call.then(forget, forget);
          }
          if (failure === undefined) resolve();
          else reject(new Error(failure));
        };
      });
      // Failed with nothing held, it fails no one.
      released.catch(() => undefined);
      const wrapper = async (...args: unknown[]): Promise<unknown> => {
        const file = args[argument];
        const path =
          typeof file === "object" && file !== null
            ? (Reflect.get(file, "path") as unknown)
            : file;
        const held =
          typeof path === "string" &&
          path.endsWith(end) &&
          (!makes || app.vault.getAbstractFileByPath(path) === null);
        const call = (async () => {
          if (held && when === "before") {
            gate.reached = true;
            await released;
          }
          const result: unknown = await Reflect.apply(original, target, args);
          if (held && when === "after") {
            gate.reached = true;
            await released;
          }
          return result;
        })();
        if (held) {
          reached.add(call);
          const ended = (): void => {
            reached.delete(call);
          };
          call.then(ended, ended);
        }
        return call;
      };
      const gate = {
        owner,
        method,
        reached: false,
        settle,
        wrapper,
        original,
        // What a let-go puts back: the object's own method, if it had one,
        // as a stub of the test's that this holds over.
        ownBefore: Object.hasOwn(target, method),
        // One of its own, as a test can hold again once it has let go.
        atEnd: `inklineAtEnd-hold-${crypto.randomUUID()}`,
      };
      Reflect.set(window, "inklineHoldGate", gate);
      Reflect.set(window, gate.atEnd, () => {
        settle(obsidians ? undefined : "The test ended with this held.");
      });
      Reflect.set(target, method, wrapper);
    },
    holdable[what],
    what,
    ending,
    when,
  );
}

/** Has `what` wait as {@link hold} does, once it has done its work. */
export async function holdAfter(
  what: keyof typeof holdable,
  ending: string = holdable[what].ending,
): Promise<void> {
  await hold(what, ending, "after");
}

/**
 * Waits for the operation that the latest {@link hold} holds to reach its
 * gate, for up to `timeout` milliseconds, WebdriverIO's default otherwise.
 */
export async function waitForHeld(timeout?: number): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(() => {
        const gate: unknown = Reflect.get(window, "inklineHoldGate");
        return (
          typeof gate === "object" &&
          gate !== null &&
          Reflect.get(gate, "reached") === true
        );
      }),
    {
      ...(timeout === undefined ? {} : { timeout }),
      timeoutMsg: "nothing reached the gate",
    },
  );
}

/**
 * Lets go what the latest {@link hold} holds, or fails it with `failure`,
 * and takes its gate away, putting back what the gate replaced if the gate
 * is still there: it removes nothing that is not its own, and does nothing
 * once {@link undoStubs} has taken the gate away.
 */
export async function letGo(failure?: string): Promise<void> {
  await browser.executeObsidian(({ app }, reason) => {
    const gate: unknown = Reflect.get(window, "inklineHoldGate");
    Reflect.deleteProperty(window, "inklineHoldGate");
    if (typeof gate !== "object" || gate === null) return;
    const { owner, method, settle, wrapper, original, ownBefore, atEnd } =
      gate as Record<string, unknown>;
    if (typeof atEnd === "string") Reflect.deleteProperty(window, atEnd);
    const target = owner === "adapter" ? app.vault.adapter : app.vault;
    if (typeof method === "string" && Reflect.get(target, method) === wrapper) {
      if (ownBefore === true) Reflect.set(target, method, original);
      else Reflect.deleteProperty(target, method);
    }
    if (typeof settle === "function") {
      Reflect.apply(settle, undefined, [reason ?? undefined]);
    }
  }, failure ?? null);
}

/**
 * Renames the file at `from` to `to` through the vault, as sync would, past
 * what {@link hold} holds of Obsidian's moves, which goes on holding the rest.
 */
export async function renamePastHold(from: string, to: string): Promise<void> {
  await browser.executeObsidian(
    async ({ app }, path, next) => {
      const file = app.vault.getFileByPath(path);
      if (file === null) throw new Error(`no ${path}`);
      const { adapter } = app.vault;
      // Held, it is the adapter's own, over what its prototype has.
      const held: unknown = Object.hasOwn(adapter, "rename")
        ? Reflect.get(adapter, "rename")
        : undefined;
      Reflect.deleteProperty(adapter, "rename");
      try {
        await app.vault.rename(file, next);
      } finally {
        if (held !== undefined) Reflect.set(adapter, "rename", held);
      }
    },
    from,
    to,
  );
}

/**
 * Counts the reads of the note at `path` through the vault from now on, as a
 * rename reads each open note to see whether it has text to save, until
 * {@link undoStubs}. {@link noteReads} says how many there were.
 */
export async function countNoteReads(path: string): Promise<void> {
  await browser.executeObsidian(({ app }, wanted) => {
    // What the vault had as its own, if anything, to put back.
    const ownBefore = Object.hasOwn(app.vault, "read");
    const previous: unknown = Reflect.get(app.vault, "read");
    const read = app.vault.read.bind(app.vault);
    const counted = { reads: 0 };
    const wrapper: typeof app.vault.read = (file) => {
      if (file.path === wanted) counted.reads++;
      return read(file);
    };
    app.vault.read = wrapper;
    Reflect.set(window, "inklineNoteReads", counted);
    Reflect.set(window, "inklineAtEnd-note-reads", () => {
      Reflect.deleteProperty(window, "inklineNoteReads");
      if (Reflect.get(app.vault, "read") !== wrapper) return;
      if (ownBefore) Reflect.set(app.vault, "read", previous);
      else Reflect.deleteProperty(app.vault, "read");
    });
  }, path);
}

/** How many reads {@link countNoteReads} has counted. */
export async function noteReads(): Promise<number> {
  return browser.execute(() => {
    const counted: unknown = Reflect.get(window, "inklineNoteReads");
    if (typeof counted !== "object" || counted === null) {
      throw new Error("no reads are being counted");
    }
    return Number(Reflect.get(counted, "reads"));
  });
}

/**
 * Holds Obsidian's index, until {@link letGo}, on a note it creates through
 * the vault, which the index reads as it would one that sync brings in, so
 * that what waits for the index to catch up with the whole vault waits, as
 * Obsidian's `renameFile` does before it moves a file.
 */
export async function holdIndex(): Promise<void> {
  await hold("index", "Synced.md");
  await browser.executeObsidian(async ({ app }) => {
    // New text each time, which the index has not seen.
    await app.vault.create("Synced.md", `Arrived at ${String(Date.now())}.\n`);
  });
  await waitForHeld();
}

/**
 * Waits until something waits for Obsidian's index, as Obsidian's `renameFile`
 * does before it moves a file, and a rename by Inkline before it calls that.
 * Obsidian keeps what waits in the metadata cache's `onCleanCacheCallbacks`,
 * which is not in its API.
 */
export async function waitForIndexWait(): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.executeObsidian(({ app }) => {
        const waiting: unknown = Reflect.get(
          app.metadataCache,
          "onCleanCacheCallbacks",
        );
        return Array.isArray(waiting) && waiting.length > 0;
      }),
    { timeoutMsg: "nothing waited for Obsidian's index" },
  );
}

/**
 * Has the next call of `createImageBitmap`, as when a draft's base layer is
 * decoded to offer the draft, wait until {@link letDecodingGo}, until
 * {@link restoreDecoding}; the calls after it go on. It notes when the
 * picture that call decodes is closed, for {@link waitForDecoded}. Let go,
 * here or by {@link undoStubs}, the call is kept in the renderer's
 * `inklineLetGo` until it ends, so that {@link undoStubs} waits for it.
 */
export async function holdDecoding(): Promise<void> {
  await browser.execute(() => {
    const original: unknown = Reflect.get(window, "createImageBitmap");
    if (typeof original !== "function") throw new Error("no createImageBitmap");
    let go = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      go = resolve;
    });
    /** The held call, once it has come. */
    let call: Promise<unknown> | undefined;
    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      go();
      if (call === undefined) return;
      // Kept until it ends, for undoStubs() to wait for.
      const known: unknown = Reflect.get(window, "inklineLetGo");
      const letGo = known instanceof Set ? known : new Set<unknown>();
      Reflect.set(window, "inklineLetGo", letGo);
      const entry = { gate: "decoding", call };
      letGo.add(entry);
      const forget = (): void => {
        letGo.delete(entry);
      };
      call.then(forget, forget);
    };
    const state = { held: false, closed: false };
    Reflect.set(window, "inklineHeldDecoding", state);
    Reflect.set(window, "inklineLetDecodingGo", release);
    Reflect.set(window, "inklineAtEnd-decoding", release);
    Reflect.set(window, "inklineCreateImageBitmap", original);
    let first = true;
    Reflect.set(
      window,
      "createImageBitmap",
      async (...args: unknown[]): Promise<unknown> => {
        if (!first) return Reflect.apply(original, window, args) as unknown;
        first = false;
        state.held = true;
        call = (async () => {
          await gate;
          const result: unknown = await Reflect.apply(original, window, args);
          const close: unknown =
            typeof result === "object" && result !== null
              ? Reflect.get(result, "close")
              : undefined;
          if (typeof close === "function") {
            Reflect.set(result as object, "close", () => {
              state.closed = true;
              Reflect.apply(close, result, []);
            });
          }
          return result;
        })();
        return call;
      },
    );
  });
}

/** Waits for the call that {@link holdDecoding} holds to be made. */
export async function waitForHeldDecoding(): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(() => {
        const state: unknown = Reflect.get(window, "inklineHeldDecoding");
        return (
          typeof state === "object" &&
          state !== null &&
          Reflect.get(state, "held") === true
        );
      }),
    { timeoutMsg: "nothing was decoded" },
  );
}

/** Lets go the call that {@link holdDecoding} held. */
export async function letDecodingGo(): Promise<void> {
  await browser.execute(() => {
    const go: unknown = Reflect.get(window, "inklineLetDecodingGo");
    if (typeof go === "function") Reflect.apply(go, undefined, []);
  });
}

/**
 * Waits until the picture that {@link holdDecoding} held is closed. A draft's
 * base layer, decoded to offer the draft, is closed once it has been drawn,
 * and the editor decides about the draft in that turn.
 */
export async function waitForDecoded(): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(() => {
        const state: unknown = Reflect.get(window, "inklineHeldDecoding");
        return (
          typeof state === "object" &&
          state !== null &&
          Reflect.get(state, "closed") === true
        );
      }),
    { timeoutMsg: "the decoded picture was never closed" },
  );
}

/** Undoes {@link holdDecoding}. */
export async function restoreDecoding(): Promise<void> {
  await browser.execute(() => {
    Reflect.deleteProperty(window, "inklineLetDecodingGo");
    Reflect.deleteProperty(window, "inklineHeldDecoding");
    const original: unknown = Reflect.get(window, "inklineCreateImageBitmap");
    if (typeof original !== "function") return;
    Reflect.set(window, "createImageBitmap", original);
    Reflect.deleteProperty(window, "inklineCreateImageBitmap");
  });
}

/**
 * Has saving a note fail, as on a full disk, until what it returns is called.
 * A symbol's file is written another way, so that goes on working. Each save
 * that fails is counted, for {@link waitForFailedSaves}.
 *
 * A note saves itself two seconds after an edit, which a busy machine can take
 * to reach any later step. So a test has saves fail before it adds the text
 * that must stay unsaved, and reads the note's file before it calls what this
 * returns, once it has waited for that save to fail too: with saves working,
 * that save could be under way at the test's next save of the note, which on
 * Obsidian 1.13 then returns before the text is written.
 */
export async function failSaves(): Promise<() => Promise<void>> {
  await browser.executeObsidian(({ app }) => {
    const failed: string[] = [];
    Reflect.set(window, "inklineFailedSaves", failed);
    app.vault.modify = (file) => {
      failed.push(file.path);
      return Promise.reject(new Error("the disk is full"));
    };
  });
  return async () => {
    await browser.executeObsidian(({ app }) => {
      Reflect.deleteProperty(app.vault, "modify");
      Reflect.deleteProperty(window, "inklineFailedSaves");
    });
  };
}

/**
 * Waits for {@link failSaves} to have failed `count` saves of the note at
 * `path`.
 */
export async function waitForFailedSaves(
  path: string,
  count: number,
): Promise<void> {
  let failed = 0;
  try {
    await browser.waitUntil(async () => {
      failed = await browser.execute((file) => {
        const paths: unknown = Reflect.get(window, "inklineFailedSaves");
        return Array.isArray(paths)
          ? paths.filter((failure) => failure === file).length
          : 0;
      }, path);
      return failed >= count;
    });
  } catch (error) {
    throw new Error(
      `waited for ${String(count)} failed saves of ${path}, but saw ${String(failed)}`,
      { cause: error },
    );
  }
}

const fillerPrefix = "inkline-test-filler:";

/**
 * Fills the renderer's local storage until it refuses even a few characters
 * more, as a full disk or a quota would, or until `room` characters more
 * would fit, and returns how many characters it took. {@link freeStorage}
 * empties it again.
 */
export async function fillStorage(room = 0): Promise<number> {
  return browser.execute(
    (prefix, left) => {
      let count = 0;
      let filled = 0;
      for (let size = 1024 * 1024; size >= 1; size = Math.floor(size / 4)) {
        const value = "x".repeat(size);
        for (;;) {
          try {
            window.localStorage.setItem(`${prefix}${String(count)}`, value);
          } catch {
            break;
          }
          count++;
          filled += size;
        }
      }
      // The room asked for, from the last and smallest written, and what
      // that freed beyond it written back.
      let freed = 0;
      while (freed < left && count > 0) {
        count--;
        const key = `${prefix}${String(count)}`;
        freed += window.localStorage.getItem(key)?.length ?? 0;
        window.localStorage.removeItem(key);
      }
      if (freed > left) {
        window.localStorage.setItem(
          `${prefix}${String(count)}`,
          "x".repeat(freed - left),
        );
      }
      return filled - Math.min(freed, left);
    },
    fillerPrefix,
    room,
  );
}

/** Removes what {@link fillStorage} wrote. */
export async function freeStorage(): Promise<void> {
  await browser.execute((prefix) => {
    for (let index = window.localStorage.length - 1; index >= 0; index--) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(prefix) === true) window.localStorage.removeItem(key);
    }
  }, fillerPrefix);
}

/**
 * Has the next copy to `path` by Obsidian's file system stop after its first
 * `cut` bytes and fail as on a full disk, leaving those bytes at `path`, as a
 * system whose copy does not take away what it left would. Taken off by its
 * first such call, or by `undoStubs()`.
 */
export async function cutCopyAt(path: string, cut: number): Promise<void> {
  await browser.executeObsidian(
    ({ app }, wanted, at) => {
      const promises: unknown = Reflect.get(app.vault.adapter, "fsPromises");
      if (typeof promises !== "object" || promises === null) {
        throw new Error("no file system to fill");
      }
      const copy: unknown = Reflect.get(promises, "copyFile");
      const write: unknown = Reflect.get(promises, "writeFile");
      const readFile: unknown = Reflect.get(promises, "readFile");
      if (
        typeof copy !== "function" ||
        typeof write !== "function" ||
        typeof readFile !== "function"
      ) {
        throw new Error("no file system to stub");
      }
      const restoreCopy = (): void => {
        Reflect.set(promises, "copyFile", copy);
        Reflect.deleteProperty(window, "inklineAtEnd-cut-copy");
      };
      Reflect.set(window, "inklineAtEnd-cut-copy", restoreCopy);
      Reflect.set(
        promises,
        "copyFile",
        async (from: unknown, to: unknown, ...rest: unknown[]) => {
          if (typeof to !== "string" || !to.endsWith(wanted)) {
            const copied: unknown = await Reflect.apply(copy, promises, [
              from,
              to,
              ...rest,
            ]);
            return copied;
          }
          restoreCopy();
          const bytes: unknown = await Reflect.apply(readFile, promises, [
            from,
          ]);
          if (!ArrayBuffer.isView(bytes)) throw new Error("no bytes to copy");
          const part = new Uint8Array(
            bytes.buffer,
            bytes.byteOffset,
            Math.min(at, bytes.byteLength),
          );
          // Made only where nothing is, as the copy itself makes it.
          await Reflect.apply(write, promises, [to, part, { flag: "wx" }]);
          throw Object.assign(
            new Error("ENOSPC: no space left on device, copyfile"),
            { code: "ENOSPC" },
          );
        },
      );
    },
    path,
    cut,
  );
}

/**
 * Has Obsidian's watch of the disk keep what it sees of `path` until
 * {@link releaseWatch}, as a watch that has not reported yet, so that a file
 * put there other than through Obsidian's adapter stays unlisted.
 */
export async function holdWatch(path: string): Promise<void> {
  await browser.executeObsidian(({ app }, wanted) => {
    const { adapter } = app.vault;
    const seen: unknown = Reflect.get(adapter, "onFileChange");
    if (typeof seen !== "function") throw new Error("no watch to hold");
    const held: unknown[] = [];
    const release = (): void => {
      Reflect.deleteProperty(adapter, "onFileChange");
      Reflect.deleteProperty(window, "inklineAtEnd-watch");
      for (const changed of held) Reflect.apply(seen, adapter, [changed]);
    };
    Reflect.set(window, "inklineAtEnd-watch", release);
    Reflect.set(adapter, "onFileChange", (changed: unknown) => {
      if (changed === wanted) held.push(changed);
      else Reflect.apply(seen, adapter, [changed]);
    });
  }, path);
}

/** Lets Obsidian's watch report what {@link holdWatch} kept. */
export async function releaseWatch(): Promise<void> {
  await browser.execute(() => {
    const release: unknown = Reflect.get(window, "inklineAtEnd-watch");
    if (typeof release === "function") Reflect.apply(release, window, []);
  });
}

/** Waits for Obsidian to list a file at `path`, as its watch of the disk does. */
export async function waitForListed(path: string): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.executeObsidian(
        ({ app }, wanted) => app.vault.getFileByPath(wanted) !== null,
        path,
      ),
    { timeoutMsg: `Obsidian did not list ${path}` },
  );
}
