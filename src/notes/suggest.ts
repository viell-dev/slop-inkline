// The lists of the vault's symbols, with their pictures. Two insert the one
// chosen, as a plain embed: a suggestion that opens as you type a trigger and a
// few letters of its name, reading, or translation, and a searchable list for a
// command, both as search.ts ranks them. The trigger's list also offers, last,
// to draw a new ink under the name typed, when no ink has it. The third is Copy
// from's, which chooses the symbol that a new one starts from.

import {
  EditorSuggest,
  FuzzySuggestModal,
  MarkdownView,
  Notice,
  prepareFuzzySearch,
  renderMatches,
  setIcon,
  SuggestModal,
  type App,
  type Editor,
  type EditorPosition,
  type EditorSuggestContext,
  type EditorSuggestTriggerInfo,
  type FuzzyMatch,
  type TFile,
} from "obsidian";
import { isInkPath } from "../format/ink-file.ts";
import { insideCode } from "./code.ts";
import { embedFor } from "./embeds.ts";
import { showFolderLine } from "../vault/folder-line.ts";
import { inkName, offeredName } from "../vault/names.ts";
import {
  findText,
  holdsTyped,
  matchPieces,
  preparePieces,
  rankSymbols,
  searchableName,
  spansWithin,
  textQuery,
  textSpans,
  triggerQuery,
  type Candidate,
  type FoundText,
  type Span,
} from "../vault/search.ts";
import { fieldLabel } from "../vault/text-fields.ts";
import type { SymbolTextIndex } from "../vault/text-index.ts";
import { markNotice } from "../notices.ts";

/** The most symbols a list shows at once. */
const shownAtMost = 50;

/**
 * Opens the editor for a new ink named `name`, to insert in `view`'s note in
 * place of `typed`, the trigger and name typed just before its cursor.
 */
export type DrawOffered = (
  view: MarkdownView,
  name: string,
  typed: string,
) => void;

/** The vault's symbols' text, as a list reads it. */
export type SymbolTexts = SymbolTextIndex<TFile>;

/**
 * A line for a list that may be missing symbols, as the index has not read
 * every file yet, when it starts or after much has changed.
 */
const stillReading = {
  command: "…",
  purpose: "still reading inks, so more may match",
};

/** What the list shows under a suggestion's rows. */
const instructions = [
  { command: "↑↓", purpose: "to choose" },
  { command: "↵ or ⇥", purpose: "to insert the ink" },
  { command: "esc", purpose: "to dismiss" },
];

/** Below any match, as a value's match is sure to have a score of its own. */
const lowestScore = -1e9;

/**
 * A symbol that matched, the value that did where its name did not, and
 * which letters of its name did.
 */
interface SymbolMatch extends Candidate {
  readonly file: TFile;
  readonly found?: FoundText;
  /** The letters of its name that matched, as parts of it. */
  readonly nameSpans?: readonly Span[];
}

/**
 * The vault's symbols whose names match `query`, as Obsidian's fuzzy search
 * matches them, or with a reading or translation that holds it, best first: by
 * the match, then by how often the note at `notePath` uses each, then by how
 * recently each changed. An empty query matches every symbol. A query with a
 * space matches only names and values that hold it, so that a sentence typed on
 * after a trigger stops matching. A value must hold what was typed: a fuzzy
 * match of the words of a translation would find nearly anything. After all
 * those come the symbols that match by pieces of what was typed, in any
 * order, as `matchPieces` finds them, when it has no space.
 */
function matchSymbols(
  app: App,
  texts: SymbolTexts,
  query: string,
  notePath: string,
): SymbolMatch[] {
  const typed = query.trim();
  const match = typed === "" ? undefined : prepareFuzzySearch(typed);
  const wanted = textQuery(typed);
  const matchKey =
    wanted === undefined ? undefined : prepareFuzzySearch(wanted.needle);
  const pieces = wanted && preparePieces(wanted);
  const uses = app.metadataCache.resolvedLinks[notePath] ?? {};
  const candidates = app.vault
    .getFiles()
    .filter((file) => isInkPath(file.path))
    .flatMap((file): SymbolMatch[] => {
      const name = inkName(file);
      const named =
        query.includes(" ") && !holdsTyped(name, query)
          ? null
          : match === undefined
            ? { score: 0, matches: [] }
            : match(name);
      const text = wanted && texts.textOf(file);
      const found = wanted && text && findText(text, wanted);
      if (named === null && found === undefined) {
        if (pieces === undefined) return [];
        const loose = matchPieces(pieces, searchableName(name), text);
        if (loose === undefined) return [];
        const { name: spans, found: held, ...rank } = loose;
        return [
          {
            file,
            name,
            path: file.path,
            score: 0,
            byName: false,
            pieces: rank,
            uses: uses[file.path] ?? 0,
            modified: file.stat.mtime,
            nameSpans: textSpans(name, spans, pieces.query.marked),
            ...(held === undefined ? {} : { found: held }),
          },
        ];
      }
      const valued = found && matchKey?.(found.key);
      return [
        {
          file,
          name,
          path: file.path,
          ...(named === null ? {} : { nameSpans: named.matches }),
          score: Math.max(
            named?.score ?? lowestScore,
            valued?.score ?? lowestScore,
          ),
          byName: named !== null,
          uses: uses[file.path] ?? 0,
          modified: file.stat.mtime,
          // A name that holds what was typed needs no explaining; a fuzzy
          // match of one, as `ta` in `tower gate`, may well.
          ...(found === undefined || holdsTyped(name, typed) ? {} : { found }),
        },
      ];
    });
  return rankSymbols(candidates);
}

/** The trigger's offer to draw a new ink named `name`. */
interface NewInkOffer {
  readonly offer: "new";
  readonly name: string;
}

/** A row of the trigger's list: an ink to insert, or the offer of a new one. */
type TriggerRow = SymbolMatch | NewInkOffer;

function isOffer(row: TriggerRow): row is NewInkOffer {
  return "offer" in row;
}

/** The first symbols of {@link matchSymbols}, as many as a list shows. */
function findSymbols(
  app: App,
  texts: SymbolTexts,
  query: string,
  notePath: string,
): SymbolMatch[] {
  return matchSymbols(app, texts, query, notePath).slice(0, shownAtMost);
}

/**
 * Makes `el`, a row Obsidian gives a list's renderSuggestion, one of
 * Inkline's, with `classes` too, and marks the element that holds it, into
 * which Obsidian has already put it, as holding Inkline's rows: styles.css
 * lays that element out in the rows' columns. Obsidian keeps that element for
 * the list's whole life, emptying and filling it again, so the mark stays
 * true of it.
 */
export function markSymbolRow(el: HTMLElement, ...classes: string[]): void {
  el.addClass("inkline-suggestion", ...classes);
  el.parentElement?.addClass("inkline-suggestion-list");
}

/**
 * Shows `text` in `el`, with the letters `spans` says matched in bold, as
 * Obsidian's own lists show them.
 */
function showMatched(
  el: HTMLElement,
  text: string,
  spans: readonly Span[] | undefined,
): void {
  if (spans === undefined || spans.length === 0) el.setText(text);
  else renderMatches(el, text, [...spans]);
}

/**
 * Shows a symbol in a list: its picture, then its name, its folder, and the
 * value it was found by, so that a match with another name is no mystery,
 * each on one line, with the letters that matched in bold.
 */
function renderSymbol(
  app: App,
  file: TFile,
  el: HTMLElement,
  { found, nameSpans }: Pick<SymbolMatch, "found" | "nameSpans">,
): void {
  // Its picture is text, as the renderer paints symbols in text.
  markSymbolRow(el, "inkline-text");
  // Beside its name, the picture says nothing more to a screen reader.
  el.createEl("img", {
    cls: "inkline-suggestion-picture",
    attr: {
      src: app.vault.getResourcePath(file),
      alt: "",
      "aria-hidden": "true",
    },
  });
  const text = el.createDiv({ cls: "inkline-suggestion-text" });
  showMatched(
    text.createDiv({ cls: "inkline-suggestion-name" }),
    inkName(file),
    nameSpans,
  );
  if (file.parent !== null) {
    showFolderLine(text, file.parent.path, "inkline-suggestion-folder");
  }
  if (found !== undefined) {
    // One value, as text-fields.ts's showValues lays out a field's values,
    // with its matched letters.
    const line = text.createDiv({ cls: "inkline-values" });
    line.createSpan({
      cls: "inkline-values-label",
      text: `${fieldLabel(found.field, 1)}: `,
    });
    showMatched(
      line.createEl("bdi"),
      found.value,
      textSpans(found.value, found.spans, found.marked),
    );
  }
}

/**
 * Shows the offer to draw a new ink named `name` in a list, as a row like an
 * ink's: a pencil where the picture goes, then what choosing it does, with
 * the name kept apart from the words around it in either direction.
 */
function renderOffer(name: string, el: HTMLElement): void {
  markSymbolRow(el, "inkline-suggestion-offer");
  setIcon(
    el.createDiv({
      cls: "inkline-suggestion-icon",
      attr: { "aria-hidden": "true" },
    }),
    "pencil",
  );
  const line = el
    .createDiv({ cls: "inkline-suggestion-text" })
    .createDiv({ cls: "inkline-suggestion-name" });
  line.appendText("Draw ");
  line.createEl("bdi", { text: name });
  line.appendText(" as a new ink");
}

/**
 * Whether `file` is still the vault's, as it may not be when it was deleted
 * while a list showed it; a notice says so when it is not.
 */
function stillThere(app: App, file: TFile): boolean {
  if (app.vault.getFileByPath(file.path) === file) return true;
  markNotice(
    new Notice(`${inkName(file)} was deleted, so it was not inserted.`),
  );
  return false;
}

/**
 * Offers the vault's symbols as their name is typed after a trigger, such
 * as `;;tow`, and replaces the trigger and the name with the chosen one's
 * embed. When no ink has the name typed, and it can be an ink's name, the
 * last row offers to draw one under it, in a note's editor that can take it.
 */
export class SymbolSuggest extends EditorSuggest<TriggerRow> {
  readonly #trigger: () => string;
  readonly #texts: SymbolTexts;
  readonly #drawOffered: DrawOffered;
  /**
   * Whether the list last showed rows, symbols or the offer of a new ink, as
   * it does when Esc closes it.
   */
  #listed = false;
  /** Whether the list is closing because a symbol was chosen. */
  #choosing = false;
  /**
   * The trigger whose list was dismissed, by its note, line, and column:
   * the text typed after it is text, until that trigger goes or moves.
   */
  #dismissed: { path: string; line: number; ch: number } | undefined;
  /** The rows currently rendered in the list, keyed by their elements. */
  readonly #shown = new Map<HTMLElement, TriggerRow>();

  constructor(
    app: App,
    trigger: () => string,
    texts: SymbolTexts,
    drawOffered: DrawOffered,
  ) {
    super(app);
    this.#trigger = trigger;
    this.#texts = texts;
    this.#drawOffered = drawOffered;
    this.setInstructions(instructions);
    // Plain Tab chooses the highlighted row, as Enter does, only while this
    // list's scope is active; Shift+Tab and Tab with no list open stay as
    // Obsidian handles them (#657).
    this.scope.register([], "Tab", () => this.#chooseSelected());
  }

  override onTrigger(
    cursor: EditorPosition,
    editor: Editor,
    file: TFile | null,
  ): EditorSuggestTriggerInfo | null {
    const found = this.#find(cursor, editor, file);
    // A list that closes because no trigger is being typed any more, as when
    // a `[` after the name ends it, dismisses nothing.
    if (found === null) this.#listed = false;
    return found;
  }

  /** The trigger and name being typed before `cursor`, if any is listed. */
  #find(
    cursor: EditorPosition,
    editor: Editor,
    file: TFile | null,
  ): EditorSuggestTriggerInfo | null {
    if (file === null) return null;
    const line = editor.getLine(cursor.line);
    const found = triggerQuery(line, cursor.ch, this.#trigger());
    const dismissed = this.#dismissed;
    if (
      dismissed !== undefined &&
      (found === undefined ||
        dismissed.path !== file.path ||
        dismissed.line !== cursor.line ||
        dismissed.ch !== found.start)
    ) {
      this.#dismissed = undefined;
    }
    if (found === undefined || this.#dismissed !== undefined) return null;
    // Not in code or front matter, where a trigger is the note's own text.
    const lines = editor.lineCount();
    if (
      insideCode(
        (index) => (index < lines ? editor.getLine(index) : undefined),
        cursor.line,
        found.start,
      )
    ) {
      return null;
    }
    return {
      start: { line: cursor.line, ch: found.start },
      end: cursor,
      query: found.query,
    };
  }

  override getSuggestions(context: EditorSuggestContext): TriggerRow[] {
    const matched = matchSymbols(
      this.app,
      this.#texts,
      context.query,
      context.file.path,
    );
    const rows: TriggerRow[] = matched.slice(0, shownAtMost);
    // An ink of the name typed matches it, in any letter case, as Obsidian's
    // fuzzy search ignores case, so the matches are the names to look in.
    const name =
      this.#noteView(context) === undefined
        ? undefined
        : offeredName(
            context.query,
            matched.map((match) => match.name),
          );
    if (name !== undefined) rows.push({ offer: "new", name });
    this.#listed = rows.length > 0;
    this.#shown.clear();
    this.setInstructions(
      this.#texts.reading ? [...instructions, stillReading] : instructions,
    );
    return rows;
  }

  /**
   * The note's view whose editor the trigger is in, which a new ink's embed
   * can go into, as Inkline: Create and insert ink's does: the active Markdown view
   * in editing view, showing the note the trigger is in. None for an editor
   * elsewhere, such as a note's card on a canvas.
   */
  #noteView(context: EditorSuggestContext): MarkdownView | undefined {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    return view !== null &&
      view.file === context.file &&
      view.getMode() === "source"
      ? view
      : undefined;
  }

  /**
   * Closes the list. Closed while it showed symbols for a trigger still
   * being typed, and not by a choice, as Esc or leaving the editor closes
   * it, it stays closed for that trigger, so that what is typed after it is
   * text. Obsidian also closes it when nothing matches, or when the trigger
   * ends, which dismisses nothing.
   */
  override close(): void {
    const { context } = this;
    if (this.#listed && !this.#choosing && context !== null) {
      this.#dismissed = {
        path: context.file.path,
        line: context.start.line,
        ch: context.start.ch,
      };
    }
    this.#listed = false;
    this.#choosing = false;
    this.#shown.clear();
    super.close();
  }

  /** Chooses the highlighted row, as Enter does, when one is shown. */
  #chooseSelected(): boolean | undefined {
    for (const [el, row] of this.#shown) {
      if (el.isConnected && el.hasClass("is-selected")) {
        this.selectSuggestion(row);
        return false;
      }
    }
    return undefined;
  }

  override renderSuggestion(row: TriggerRow, el: HTMLElement): void {
    this.#shown.set(el, row);
    if (isOffer(row)) renderOffer(row.name, el);
    else renderSymbol(this.app, row.file, el, row);
  }

  override selectSuggestion(row: TriggerRow): void {
    const { context } = this;
    if (context === null) return;
    // Closed by a choice, the list dismisses nothing, unless its symbol has
    // gone, below.
    this.#choosing = true;
    if (isOffer(row)) {
      this.#drawNew(context, row.name);
      return;
    }
    const { file } = row;
    if (!stillThere(this.app, file)) {
      // Dismissed, so that Obsidian's next look at the trigger, which can
      // still be due from the last key typed, does not list it again.
      this.#dismissed = {
        path: context.file.path,
        line: context.start.line,
        ch: context.start.ch,
      };
      this.close();
      return;
    }
    context.editor.replaceRange(
      embedFor(this.app, file, context.file.path),
      context.start,
      this.#end(context),
    );
    this.close();
  }

  /**
   * Where the trigger's name ends. Obsidian updates the context a moment
   * after each change, so a choice made straight after typing finds the end
   * of the name anew, as far as the cursor, when the same trigger still
   * starts it.
   */
  #end({ editor, start, end }: EditorSuggestContext): EditorPosition {
    const cursor = editor.getCursor();
    const found =
      cursor.line === start.line
        ? triggerQuery(editor.getLine(cursor.line), cursor.ch, this.#trigger())
        : undefined;
    return found?.start === start.ch ? cursor : end;
  }

  /**
   * Opens the editor for a new ink named `name`, whose first save puts it in
   * place of the trigger and the name. They stay in the note meanwhile, and
   * the list stays closed for that trigger, as after Esc, so that closing the
   * editor without saving leaves them as text, as they were typed.
   */
  #drawNew(context: EditorSuggestContext, name: string): void {
    const view = this.#noteView(context);
    const typed = context.editor.getRange(context.start, this.#end(context));
    this.#dismissed = {
      path: context.file.path,
      line: context.start.line,
      ch: context.start.ch,
    };
    this.close();
    if (view !== undefined) this.#drawOffered(view, name, typed);
  }
}

/**
 * The vault's symbols to search, inserting the one chosen. It closes as
 * `unloaded` aborts, when Inkline unloads, as Obsidian leaves a plugin's
 * dialogs open, and a choice that still reaches it then inserts nothing.
 */
export class SymbolSearch extends SuggestModal<SymbolMatch> {
  readonly #texts: SymbolTexts;
  readonly #notePath: string;
  readonly #unloaded: AbortSignal;
  readonly #chosen: (embed: string) => void;
  readonly #unload = (): void => {
    this.close();
  };

  constructor(
    app: App,
    texts: SymbolTexts,
    notePath: string,
    unloaded: AbortSignal,
    chosen: (embed: string) => void,
  ) {
    super(app);
    this.#texts = texts;
    this.#notePath = notePath;
    this.#unloaded = unloaded;
    this.#chosen = chosen;
    this.setPlaceholder("Insert which ink?");
    this.emptyStateText = "No ink has that name, reading, or translation.";
    // Plain Tab chooses the highlighted row, as Enter does; Shift+Tab stays
    // unchanged (#657).
    this.scope.register([], "Tab", (evt) => {
      this.selectActiveSuggestion(evt);
      return false;
    });
  }

  // The list listens for the unload from when it opens until it closes: one
  // never opened has nothing to close, and the signal lasts as long as Inkline
  // does, so the list stops listening to it as it closes.
  override onOpen(): Promise<void> | void {
    this.#unloaded.addEventListener("abort", this.#unload, { once: true });
    return super.onOpen();
  }

  override onClose(): void {
    this.#unloaded.removeEventListener("abort", this.#unload);
    super.onClose();
  }

  override getSuggestions(query: string): SymbolMatch[] {
    this.setInstructions(this.#texts.reading ? [stillReading] : []);
    return findSymbols(this.app, this.#texts, query, this.#notePath);
  }

  override renderSuggestion(match: SymbolMatch, el: HTMLElement): void {
    renderSymbol(this.app, match.file, el, match);
  }

  override onChooseSuggestion({ file }: SymbolMatch): void {
    if (this.#unloaded.aborted || !stillThere(this.app, file)) return;
    this.#chosen(embedFor(this.app, file, this.#notePath));
  }
}

/**
 * Asks which of the vault's symbols to start from, by its path, or by what one
 * says about itself, and then by pieces of its name and what it says, as the
 * other lists find symbols.
 */
export class SymbolChoice extends FuzzySuggestModal<TFile> {
  readonly #symbols: readonly TFile[];
  readonly #texts: SymbolTexts;
  readonly #chosen: (file: TFile | undefined) => void;
  /**
   * The symbols that the list now showing found by a value, or by pieces,
   * with what they were found by.
   */
  #found = new Map<TFile, SymbolMatch>();
  #done = false;

  constructor(
    app: App,
    symbols: readonly TFile[],
    texts: SymbolTexts,
    chosen: (file: TFile | undefined) => void,
  ) {
    super(app);
    this.#symbols = symbols;
    this.#texts = texts;
    this.#chosen = chosen;
    this.setPlaceholder("Start from which ink?");
    // Plain Tab chooses the highlighted row, as Enter does; Shift+Tab stays
    // unchanged (#657).
    this.scope.register([], "Tab", (evt) => {
      this.selectActiveSuggestion(evt);
      return false;
    });
  }

  override getSuggestions(query: string): FuzzyMatch<TFile>[] {
    const byPath = super.getSuggestions(query);
    const listed = new Set(byPath.map(({ item }) => item));
    // Matches by pieces come last, for those the path did not match.
    const found = matchSymbols(this.app, this.#texts, query, "").filter(
      (match) =>
        match.pieces === undefined
          ? match.found !== undefined
          : !listed.has(match.file),
    );
    this.#found = new Map(found.map((match) => [match.file, match]));
    const unlisted = ({ file, score }: SymbolMatch): FuzzyMatch<TFile> => ({
      item: file,
      match: { score, matches: [] },
    });
    return [
      ...[
        ...byPath,
        ...found
          .filter(
            ({ file, pieces }) => pieces === undefined && !listed.has(file),
          )
          .map(unlisted),
      ].sort((a, b) => b.match.score - a.match.score),
      ...found.filter(({ pieces }) => pieces !== undefined).map(unlisted),
    ];
  }

  override getItems(): TFile[] {
    return [...this.#symbols];
  }

  override getItemText(file: TFile): string {
    return file.path;
  }

  override renderSuggestion(
    { item: file, match }: FuzzyMatch<TFile>,
    el: HTMLElement,
  ): void {
    const found = this.#found.get(file);
    // A match of the path shows the letters in the name, which ends it.
    const name = inkName(file);
    renderSymbol(this.app, file, el, {
      ...(found?.found === undefined ? {} : { found: found.found }),
      nameSpans:
        found?.pieces === undefined
          ? spansWithin(
              match.matches,
              file.path.length - file.name.length,
              name.length,
            )
          : (found.nameSpans ?? []),
    });
  }

  override onChooseItem(file: TFile): void {
    this.#done = true;
    this.#chosen(file);
  }

  override onClose(): void {
    // A choice closes the modal before it is reported, so wait for it.
    void Promise.resolve().then(() => {
      if (!this.#done) this.#chosen(undefined);
    });
  }
}
