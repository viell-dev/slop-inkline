// Recover drafts' list: every draft that no open editor holds, with a picture
// of each, to choose one to go on with. Which drafts it lists, and what it says
// of each, is in recovery.ts; opening the one chosen is in opening.ts.

import { Notice, prepareSimpleSearch, SuggestModal, type App } from "obsidian";
import { imageHeight, toBase64 } from "../format/record.ts";
import { decodePng, drawableBase, saveInk } from "../ink/canvas.ts";
import { sameTarget, type Draft } from "./drafts.ts";
import {
  listDrafts,
  listedDetail,
  listedName,
  listedPlace,
  listedSearchTexts,
  type FileState,
  type Listed,
} from "./recovery.ts";
import {
  askRecovery,
  editSymbol,
  readForEditing,
  sayWhileSlow,
  type EditorHost,
} from "./opening.ts";
import { markSymbolRow } from "../notes/suggest.ts";
import { showFolderLine } from "../vault/folder-line.ts";
import { inkName } from "../vault/names.ts";
import { markNotice } from "../notices.ts";
import { symbolScaleRange } from "../settings.ts";

/**
 * What the file at `path` is, for a draft kept for it: as its editor opens it,
 * saved by a newer version of Inkline, or why it would not open in its editor.
 */
async function fileStateAt(app: App, path: string): Promise<FileState> {
  const file = app.vault.getFileByPath(path);
  if (file === null) return { kind: "gone" };
  const reading = await readForEditing(app, file);
  switch (reading.kind) {
    case "read":
      return {
        kind: "opens",
        document: reading.opened.document,
        // As the editor's name field starts, which a draft's name is judged by.
        name: inkName(file),
      };
    case "newer":
      return { kind: "newer" };
    case "failed":
    case "damaged":
      return { kind: "unreadable", reason: reading.reason };
  }
}

/**
 * The most pixels a picture in the list of drafts has down: three times its
 * height in a row at the largest Ink size in 16-pixel text, 1.5 × 16 pixels
 * times that size, as styles.css sizes every list's pictures, for screens of up
 * to three device pixels to each, capped at a symbol's own height (192 pixels).
 * Across, it has at most four times that, so that each one stays a few
 * kilobytes, however large the drawing or its base layer: a drawing wider than
 * four times its height shows a little softer there at the largest sizes.
 */
const previewHeight = Math.min(
  imageHeight,
  (3 * 1.5 * 16 * symbolScaleRange.max) / 100,
);
const previewSize = { width: 4 * previewHeight, height: previewHeight };

/**
 * A small picture of what opening `draft` as a new symbol brings back, drawn
 * as its first save would draw it, then shrunk to {@link previewSize}, as a
 * data URL; undefined for a draft with nothing to draw, or one that cannot be
 * drawn.
 */
async function previewOf(draft: Draft): Promise<string | undefined> {
  const layer = draft.base.kind === "kept" ? draft.base.layer : undefined;
  if (draft.strokes.length === 0 && layer === undefined) return undefined;
  try {
    const { bytes } = await saveInk(
      layer === undefined
        ? { strokes: draft.strokes }
        : { strokes: draft.strokes, base: layer },
      layer === undefined ? undefined : await drawableBase(layer),
    );
    const image = await decodePng(bytes);
    try {
      const scale = Math.min(
        1,
        previewSize.width / image.width,
        previewSize.height / image.height,
      );
      const canvas = new OffscreenCanvas(
        Math.max(1, Math.round(image.width * scale)),
        Math.max(1, Math.round(image.height * scale)),
      );
      const context = canvas.getContext("2d");
      if (context === null) return undefined;
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const picture = await canvas.convertToBlob({ type: "image/png" });
      return `data:image/png;base64,${toBase64(new Uint8Array(await picture.arrayBuffer()))}`;
    } finally {
      image.close();
    }
  } catch {
    return undefined;
  }
}

/** A draft in the list of drafts, with its picture. */
interface DraftRow {
  readonly listed: Listed;
  readonly preview: string | undefined;
}

/**
 * The drafts that no open editor holds, as {@link listDrafts} finds them, to
 * choose one by the path it was kept for, or for a new symbol's draft, its
 * note's or its first save's. With none, it says so, and stays until it is
 * closed. It closes as `unloaded` aborts, when Inkline unloads, as
 * `SymbolSearch` in suggest.ts does, and a choice that still reaches it then
 * does nothing.
 */
class DraftList extends SuggestModal<DraftRow> {
  readonly #rows: readonly DraftRow[];
  readonly #unloaded: AbortSignal;
  readonly #chosen: (listed: Listed) => void;
  readonly #unload = (): void => {
    this.close();
  };

  constructor(
    app: App,
    rows: readonly DraftRow[],
    unloaded: AbortSignal,
    chosen: (listed: Listed) => void,
  ) {
    super(app);
    this.#rows = rows;
    this.#unloaded = unloaded;
    this.#chosen = chosen;
    this.setPlaceholder("Recover which draft?");
    this.emptyStateText =
      rows.length === 0
        ? "There are no unsaved drawings to recover."
        : "No unsaved drawing matches that name or path.";
  }

  override onOpen(): Promise<void> | void {
    this.#unloaded.addEventListener("abort", this.#unload, { once: true });
    return super.onOpen();
  }

  override onClose(): void {
    this.#unloaded.removeEventListener("abort", this.#unload);
    super.onClose();
  }

  override getSuggestions(query: string): DraftRow[] {
    const search = prepareSimpleSearch(query);
    return this.#rows.filter(({ listed }) =>
      listedSearchTexts(listed).some((text) => search(text) !== null),
    );
  }

  override renderSuggestion(
    { listed, preview }: DraftRow,
    el: HTMLElement,
  ): void {
    markSymbolRow(el);
    if (preview !== undefined) {
      // Beside its path, the picture says nothing more to a screen reader.
      el.createEl("img", {
        cls: "inkline-suggestion-picture",
        attr: { src: preview, alt: "", "aria-hidden": "true" },
      });
    }
    // A draft with no picture leaves the picture's column empty, and its text
    // in the column beside it, as styles.css places it.
    const text = el.createDiv({ cls: "inkline-suggestion-text" });
    text.createDiv({
      cls: "inkline-suggestion-name",
      text: listedName(listed),
    });
    const place = listedPlace(listed);
    if ("folder" in place) {
      showFolderLine(text, place.folder, "inkline-suggestion-folder");
    } else {
      text.createDiv({ cls: "inkline-suggestion-place", text: place.sentence });
    }
    text.createDiv({
      cls: "inkline-suggestion-detail",
      text: listedDetail(
        listed,
        new Date(listed.draft.savedAt).toLocaleString(),
      ),
    });
  }

  override onChooseSuggestion({ listed }: DraftRow): void {
    if (!this.#unloaded.aborted) this.#chosen(listed);
  }
}

/**
 * Lists every draft that no open editor holds, newest first, as
 * {@link listDrafts} finds them, or says in the list that there is none.
 * Choosing a symbol's draft whose file opens opens that symbol, whose editor
 * offers that draft, as {@link editSymbol} does; choosing any other asks
 * whether to open it as a new symbol, as {@link askRecovery} does. Reading the
 * drafts drops expired ones, as any list of them does, and leaves the drafts
 * of later layouts as they are. Each file a draft is for is read in full, as
 * opening it would, to tell whether it opens, and each picture drawn, before
 * the list shows.
 */
export async function recoverDrafts(host: EditorHost): Promise<void> {
  const { app, drafts, unloaded } = host;
  // Read as a call: Inkline can unload while this waits.
  const ended = (): boolean => unloaded.aborted;
  if (ended()) return;
  const rows: DraftRow[] = [];
  const stopSaying = sayWhileSlow("Looking for drafts…");
  try {
    const found = await listDrafts(
      drafts.unheld(),
      (path) => fileStateAt(app, path),
      (path) => app.vault.getFileByPath(path) === null,
    );
    for (const listed of found) {
      rows.push({ listed, preview: await previewOf(listed.draft) });
    }
  } finally {
    stopSaying();
  }
  if (ended()) return;
  new DraftList(app, rows, unloaded, (listed) => {
    const { draft, path } = listed;
    // An editor or a question may have taken it meanwhile, or a rename moved
    // it to the file's new path.
    const now = drafts.unheld().find(({ id }) => id === draft.id);
    if (now === undefined || !sameTarget(now.target, draft.target)) {
      markNotice(new Notice("That draft is no longer waiting."));
      return;
    }
    if (listed.opens === "new") {
      askRecovery(host, listed);
      return;
    }
    const file = app.vault.getFileByPath(path);
    if (file === null) {
      // Deleted since it was listed, so that only a new symbol can take it.
      askRecovery(host, { draft, path, unopened: { kind: "gone" } });
      return;
    }
    void editSymbol(host, file, { first: draft.id });
  }).open();
}
