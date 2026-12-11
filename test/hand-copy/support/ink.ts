// What reading/ink.ts works out without Obsidian: its options, the pictures
// it converts, and whether a saved symbol agrees with its picture; and the
// functions it runs in Obsidian's window to set up the editor.

import { parseArgs } from "node:util";
import type { MaskMeasurement } from "./pixels.ts";

export interface InkOptions {
  dir: string;
  note: string;
  /** The names to convert, or null for every picture. */
  only: string[] | null;
  shots: string | undefined;
  report: string;
}

export const inkUsage =
  "usage: node reading/ink.ts <pictures dir> [--note <path>] [--only <name>[,<name>...] | --only <name> [<name>...]] [--shots <dir>] [--report <file>]";

/**
 * Reads ink.ts's arguments. `--only` takes names separated by commas, or by
 * spaces as separate arguments, as PowerShell passes a list. Throws the
 * usage line when the folder is missing.
 */
export function inkOptions(args: readonly string[]): InkOptions {
  const { values, tokens } = parseArgs({
    args: [...args],
    allowPositionals: true,
    tokens: true,
    options: {
      note: { type: "string", default: "Symbols.md" },
      only: { type: "string", multiple: true },
      shots: { type: "string" },
      report: { type: "string", default: "/out/ink-report.jsonl" },
    },
  });
  // The arguments that follow --only, up to the next option, are its names.
  const positionals: string[] = [];
  const extra: string[] = [];
  let afterOnly = false;
  for (const token of tokens) {
    if (token.kind === "option") afterOnly = token.name === "only";
    else if (token.kind === "positional")
      (afterOnly ? extra : positionals).push(token.value);
  }
  const [dir] = positionals;
  if (dir === undefined) throw new Error(inkUsage);
  const only =
    values.only === undefined
      ? null
      : [...values.only, ...extra]
          .flatMap((list) => list.split(","))
          .map((name) => name.trim());
  if (only && (only.length === 0 || only.includes("")))
    throw new Error("--only needs one or more names");
  if (!values.report) throw new Error("--report needs a file");
  return {
    dir,
    note: values.note,
    only,
    shots: values.shots,
    report: values.report,
  };
}

/** The pictures of a folder to convert, by name, in their natural order. */
export function pictureNames(
  files: readonly string[],
  only: readonly string[] | null,
): string[] {
  const names = files
    .filter((file) => file.endsWith(".png"))
    .map((file) => file.slice(0, -4))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  if (only?.some((name) => !names.includes(name)))
    throw new Error("Some --only names were not found in the pictures folder");
  return names.filter((name) => !only || only.includes(name));
}

/** What the comparison reads of a picture or a saved symbol. */
export interface Described {
  coverage: MaskMeasurement["coverage"];
  centre?: MaskMeasurement["centre"] | undefined;
}

/** How far a saved symbol's ink is from a picture's. */
export interface InkError {
  coverage: number;
  centre: number;
}

export interface Comparison {
  saved: { coverage: number; centre: [number, number] | null };
  normal: InkError;
  inverted: InkError;
  /** Whether the saved ink is nearer the picture's negative. */
  reversed: boolean;
  /** Whether the saved ink is near enough the picture's. */
  agrees: boolean;
}

/** How a saved symbol's ink compares with its picture and the negative. */
export function compareInk(
  saved: Described,
  source: Described,
  negative: Described,
): Comparison {
  const error = (reference: Described): InkError => ({
    coverage: Math.abs(saved.coverage - reference.coverage),
    centre:
      saved.centre && reference.centre
        ? Math.hypot(
            saved.centre[0] - reference.centre[0],
            saved.centre[1] - reference.centre[1],
          )
        : 1,
  });
  const normal = error(source);
  const inverted = error(negative);
  return {
    saved: { coverage: saved.coverage, centre: saved.centre ?? null },
    normal,
    inverted,
    reversed:
      inverted.coverage + inverted.centre + 0.08 <
      normal.coverage + normal.centre,
    agrees: normal.coverage <= 0.2 && normal.centre <= 0.15,
  };
}

export type InkStatus = "ok" | "corrected" | "failed";

/** One line of the report: a picture, what became of it, and why. */
export interface InkReport {
  name: string;
  status: InkStatus;
  source?: { coverage: number; centre: [number, number] | undefined };
  negative?: { coverage: number; centre: [number, number] | undefined };
  first?: Comparison;
  action?: string;
  second?: Comparison;
  error?: string;
  path?: string;
  width?: number;
  height?: number;
}

/** A report's status from its comparisons, and its error if it failed. */
export function inkStatus(
  first: Comparison,
  second?: Comparison,
): { status: InkStatus; error?: string } {
  const status: InkStatus = first.reversed
    ? second?.agrees && !second.reversed
      ? "corrected"
      : "failed"
    : first.agrees
      ? "ok"
      : "failed";
  return status === "failed"
    ? { status, error: "Saved ink did not agree with the prepared picture" }
    : { status };
}

/**
 * Runs in the page: opens the note, made if it is missing, and the quick
 * editor for a new ink at its end, or for the saved ink `name` again.
 */
export async function openSymbolEditor({
  notePath,
  name,
  alreadySaved,
}: {
  notePath: string;
  name: string;
  alreadySaved: boolean;
}): Promise<void> {
  const app = window.app;
  const file =
    app.vault.getFileByPath(notePath) ?? (await app.vault.create(notePath, ""));
  const leaf = app.workspace.getLeaf(false);
  if (
    app.workspace.activeEditor?.editor == null ||
    app.workspace.getActiveFile()?.path !== notePath
  ) {
    await leaf.openFile(file, { state: { mode: "source" } });
  }
  const editor = app.workspace.activeEditor?.editor;
  if (!editor) throw new Error(`Could not open ${notePath} to edit`);
  editor.focus();
  if (alreadySaved) {
    const embed = editor.getValue().lastIndexOf(`${name}.ink.png]]`);
    if (embed < 0)
      throw new Error(`Could not find the saved embed for ${name}`);
    editor.setCursor(editor.offsetToPos(embed));
    if (
      !app.commands.executeCommandById("inkline:edit-symbol-at-cursor-in-modal")
    )
      throw new Error(`Could not edit ${name}`);
    return;
  }
  const last = editor.lastLine();
  editor.setCursor({ line: last, ch: editor.getLine(last).length });
  editor.replaceSelection(" ");
  app.commands.executeCommandById("inkline:insert-symbol");
}

/** Runs in the page: puts the focus in the quick editor's name field. */
export function focusName(): void {
  const field = document.querySelector(".modal .inkline-name");
  if (!(field instanceof HTMLInputElement))
    throw new Error("The editor has no name field");
  field.focus();
}

/**
 * Runs in the page: the middle of an enabled, visible button of the quick
 * editor, or of a question it asks, found by its Inkline ID or else by its
 * text.
 */
export function findButton({
  id,
  text,
}: {
  id: string | null;
  text?: string;
}): [number, number] | null {
  const found = Array.from(
    document.querySelectorAll<HTMLButtonElement>(".modal button"),
  ).find(
    (b) =>
      (id ? b.dataset.inklineButton === id : b.textContent.trim() === text) &&
      b.offsetParent !== null &&
      !b.disabled,
  );
  if (!found) return null;
  const r = found.getBoundingClientRect();
  return [r.x + r.width / 2, r.y + r.height / 2];
}
