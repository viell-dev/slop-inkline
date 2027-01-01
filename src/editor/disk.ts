// How the editor follows its symbol's file on disk: whether what the file
// holds is what the editor last opened, reloaded, or saved, and what to do
// when sync, another app, or another editor changes it. Plain state with no
// files or Obsidian, so that unit tests can drive it.

/**
 * How long, in milliseconds, a file found gone is given to come back before an
 * editor in a tab closes. Some sync tools replace a file by deleting it and
 * making it again, and Obsidian's API reports a person's own deletion just as
 * it reports theirs. A wait that proves too short loses nothing, as unsaved
 * changes are kept as a draft, so it is no longer than a person would notice.
 */
export const fileReturnWait = 1000;

/** A fresh read of the symbol's file. */
export type Reading =
  | { readonly kind: "gone" }
  | {
      readonly kind: "file";
      readonly fingerprint: string;
      /**
       * The same of all but its text, which only a change to the file needs;
       * undefined tells nothing, and any change then counts as to the drawing.
       */
      readonly drawing?: string | undefined;
      /** Whether this version of Inkline can open it for editing. */
      readonly readable: boolean;
    };

/** A reading of a file that is there. */
export type FileReading = Extract<Reading, { kind: "file" }>;

/**
 * What to do about a reading made while editing: nothing, take the change
 * in, take in the text of a change that left the drawing alone, ask whether to,
 * say that it cannot be read, or say that it is gone.
 */
export type Noticed =
  "nothing" | "reload" | "text" | "ask" | "unreadable" | "gone";

/**
 * What a save does about a reading made just before it writes: write, take in
 * the text of a change that left the drawing alone, ask first, or refuse to
 * write over a file it cannot read.
 */
export type AtSave = "write" | "text" | "ask" | "unreadable";

export class FileWatch {
  /**
   * The file as last opened, reloaded, or written; undefined before a file.
   * The editor reads only a file that exists, so while none is known, any
   * file found is a change, never one to write over unasked.
   */
  #fingerprint: string | undefined;
  /** The same of all but its text, where that is known. */
  #drawing: string | undefined;
  /** How often the file known has changed, to tell stale reads. */
  #version = 0;
  /** A change that saving was chosen to replace, and the same of its drawing. */
  #kept: string | undefined;
  #keptDrawing: string | undefined;
  /** A change already asked or told about while editing. */
  #asked: string | undefined;
  /**
   * Whether the file was told of as gone since it was last there, so that a
   * look that finds it still gone, as after each save that could not make it
   * again, leaves the editor saying why that save failed (#414).
   */
  #goneTold = false;
  /** Whether the file, as last read, is the one known, its text aside. */
  #there = true;
  /** Whether the one known is a whole save, rather than one that failed. */
  #whole = true;

  constructor(fingerprint?: string, drawing?: string) {
    this.#fingerprint = fingerprint;
    this.#drawing = drawing;
  }

  /** A fingerprint of the file as last opened, reloaded, or written. */
  get fingerprint(): string | undefined {
    return this.#fingerprint;
  }

  /** The same of all but the file's text, where that is known. */
  get drawing(): string | undefined {
    return this.#drawing;
  }

  /**
   * Whether the file, as last read, holds the drawing the editor last opened,
   * reloaded, or saved. One that is gone does not, nor one with a change to
   * its drawing, whether asked about yet or not, nor what a save left that
   * then failed.
   */
  get holdsDrawing(): boolean {
    return this.#there && this.#whole;
  }

  /**
   * Whether the file known is a whole save, as opened, reloaded, or written by
   * a save that ended. Otherwise the file holds something else than the drawing
   * the editor last opened or saved: what an interrupted first save made, while
   * this editor's first save is still to end, or what a save left that failed.
   */
  get whole(): boolean {
    return this.#whole;
  }

  /**
   * A number that changes whenever the file known does, so that a read begun
   * before can be told from one begun after.
   */
  get version(): number {
    return this.#version;
  }

  /**
   * Whether a file holding `fingerprint` is a change that the editor has
   * neither taken in nor chosen to save over.
   */
  differs(fingerprint: string): boolean {
    return fingerprint !== this.#fingerprint && fingerprint !== this.#kept;
  }

  /**
   * Whether `reading` has the drawing the editor goes by: the file known's, or
   * that of a change that saving was chosen to replace.
   */
  #sameDrawing({ drawing }: FileReading): boolean {
    return (
      drawing !== undefined &&
      (drawing === this.#drawing || drawing === this.#keptDrawing)
    );
  }

  /** Notes whether `reading` found the file known, its text aside. */
  #look(reading: Reading): void {
    this.#there =
      reading.kind === "file" &&
      (reading.fingerprint === this.#fingerprint ||
        (reading.drawing !== undefined && reading.drawing === this.#drawing));
  }

  /**
   * What to do about `reading`, made while editing, as after the vault says
   * the file changed. A change to the text alone is taken in, as it says nothing
   * of the drawing. Another change with no unsaved drawing to lose is taken in
   * too; otherwise the editor asks, once for each change. A file gone is told
   * of once, until it is there again.
   */
  noticed(reading: Reading, dirty: boolean): Noticed {
    this.#look(reading);
    if (reading.kind === "gone") {
      if (this.#goneTold) return "nothing";
      this.#goneTold = true;
      return "gone";
    }
    this.#goneTold = false;
    if (
      !this.differs(reading.fingerprint) ||
      reading.fingerprint === this.#asked
    ) {
      return "nothing";
    }
    if (!reading.readable) {
      this.#asked = reading.fingerprint;
      return "unreadable";
    }
    if (this.#sameDrawing(reading)) return "text";
    if (!dirty) return "reload";
    this.#asked = reading.fingerprint;
    return "ask";
  }

  /**
   * What a save does about `reading`, made just before it writes. A change
   * is asked about even if it was before, since saving would replace it,
   * unless it is to the text alone, which the save takes in instead; a file it
   * cannot read is never written over. A deleted file is made again.
   */
  saving(reading: Reading): AtSave {
    this.#look(reading);
    if (reading.kind === "gone" || !this.differs(reading.fingerprint)) {
      return "write";
    }
    if (!reading.readable) return "unreadable";
    if (this.#sameDrawing(reading)) return "text";
    this.#asked = reading.fingerprint;
    return "ask";
  }

  /** Records that saving is to replace the change `fingerprint` names. */
  keep(fingerprint: string, drawing?: string): void {
    this.#kept = fingerprint;
    this.#keptDrawing = drawing;
  }

  /**
   * Records that the file holds `fingerprint`, as opened, reloaded, or
   * written by the editor: by a save that ended, if `whole`, or by one that
   * can still fail, or did, and may have left only part of what it wrote.
   */
  took(fingerprint: string, drawing?: string, whole = true): void {
    this.#fingerprint = fingerprint;
    this.#drawing = drawing;
    this.#kept = undefined;
    this.#keptDrawing = undefined;
    this.#asked = undefined;
    this.#goneTold = false;
    this.#there = true;
    this.#whole = whole;
    this.#version++;
  }

  /**
   * Records that the editor took in the text of `reading`, whose drawing is the
   * one it goes by: what it compares with moves on to that file, and everything
   * else it knows stays, as the drawing did.
   */
  tookText({ fingerprint, drawing }: FileReading): void {
    if (drawing === this.#drawing) this.#fingerprint = fingerprint;
    else this.#kept = fingerprint;
    this.#version++;
  }
}
