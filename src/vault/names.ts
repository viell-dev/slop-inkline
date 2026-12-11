// Names: an ink's, from its file, and those new ones take; the parts of a
// path; and the links and embeds that name a file.

import { inkExtension, isInkPath } from "../format/ink-file.ts";

/** Digits in a number name, so that names sort in order: 001, 002, … */
const numberWidth = 3;

/** What follows the last `/` of a path, or all of it. */
export function lastPart(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** The folder `path` is in, `""` for the vault's top. */
export function parentPath(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? "" : path.slice(0, slash);
}

/** A symbol file's name without its folder or the `.ink.png` ending. */
export function symbolStem(fileName: string): string | undefined {
  return isInkPath(fileName)
    ? fileName.slice(0, -inkExtension.length)
    : undefined;
}

/**
 * The name of the ink in `file`, as Obsidian's `TFile` has it: without
 * `.ink.png`, or for a file that is not an ink's, as one renamed to another
 * ending while it is open, without its extension.
 */
export function inkName(file: {
  readonly name: string;
  readonly basename: string;
}): string {
  return symbolStem(file.name) ?? file.basename;
}

/**
 * The name of the ink whose file is at `path`, which need not be in the vault:
 * without `.ink.png`, or the file's whole name if it is not an ink's.
 */
export function inkNameAt(path: string): string {
  const name = lastPart(path);
  return symbolStem(name) ?? name;
}

/**
 * The characters a symbol's name cannot hold: those Obsidian refuses in a
 * file name on Windows, a superset of those it refuses elsewhere, so that a
 * vault stays usable on every system; and those that would break a link to
 * the file. Control characters go too.
 */
const forbidden = '*"\\/<>:|?#^[]';

/**
 * Names Windows keeps for devices, which no file or folder there can have,
 * alone or before a dot, as Windows reads `CON.txt` as `CON`. The ports take
 * the digits 1 to 9, and the superscripts ¹, ², and ³ too, which Windows reads
 * as digits there.
 */
const reserved = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i;

/** The no-break spaces Obsidian turns into plain ones in a file's name. */
const noBreakSpaces = new Set([0xa0, 0x202f]);

/**
 * Invisible spaces, operators, and annotation marks, and the controls that
 * reorder text, which would make a name look empty, the same as another,
 * or other than it is. Other format characters stay, as the joiners and
 * direction marks that scripts and emoji need for a name to be spelled and
 * shown as it is.
 */
const invisible =
  /[\u200b\u2060-\u2064\ufeff\ufff9-\ufffb\u202a-\u202e\u2066-\u2069]/u;

/**
 * Whether `char` can be in a name: not a control character, an invisible
 * one, or one a file name cannot hold.
 */
function allowed(char: string): boolean {
  return (
    !/\p{Cc}/u.test(char) && !invisible.test(char) && !forbidden.includes(char)
  );
}

/** The most bytes most file systems allow in a file's name. */
const maxNameBytes = 255;

/** What a name typed for a symbol makes it: a number, a name, or neither. */
export type NameChoice =
  | { readonly kind: "number" }
  | { readonly kind: "name"; readonly name: string }
  | { readonly kind: "refused"; readonly reason: string };

/**
 * What `typed`, a name typed for a symbol, makes its name: the text as
 * Obsidian stores a file's name, its characters composed and its no-break
 * spaces plain, without the characters a name cannot hold, and without
 * space around it or dots before it, which would hide the file, or after
 * it, which Windows drops. An empty name, or one of format characters
 * alone, takes the next number in its folder. A name Windows keeps for a
 * device, or one too long for a file name, is refused, with the reason.
 */
export function chooseName(typed: string): NameChoice {
  const kept = Array.from(typed.normalize("NFC"))
    .map((char) => (noBreakSpaces.has(char.codePointAt(0) ?? 0) ? " " : char))
    .filter(allowed)
    .join("");
  const name = kept
    .trim()
    .replace(/^\.+/, "")
    .replace(/[. ]+$/, "")
    .trim();
  if (name.replace(/\p{Cf}/gu, "").trim() === "") return { kind: "number" };
  if (reserved.test(name)) {
    return {
      kind: "refused",
      reason: `${name} is a name Windows keeps for itself`,
    };
  }
  const bytes = new TextEncoder().encode(`${name}${inkExtension}`).length;
  if (bytes > maxNameBytes) {
    return { kind: "refused", reason: `the name is too long for a file` };
  }
  return { kind: "name", name };
}

/**
 * The folder in the vault that `typed` names for new symbols: its folders'
 * names joined by `/`, with no slashes around them, or `""` to keep Obsidian's
 * place for attachments; or why it cannot be one. A `\` is read as `/`, as
 * Obsidian reads it, and a no-break space as a plain one. Otherwise each
 * folder's name follows the rules of a symbol's name, but one that breaks them
 * is refused rather than changed, as a setting is shown again as it was typed.
 */
export function chooseFolder(
  typed: string,
): { readonly folder: string } | { readonly reason: string } {
  const text = Array.from(typed.normalize("NFC"))
    .map((char) => (noBreakSpaces.has(char.codePointAt(0) ?? 0) ? " " : char))
    .join("")
    .trim();
  const parts = text.split(/[/\\]/).filter((part) => part !== "");
  for (const part of parts) {
    if (part === "." || part === "..") {
      return {
        reason:
          "Name the folder from the vault's top: . and .. are not folders.",
      };
    }
    if (part.replace(/\p{Cf}/gu, "").trim() === "") {
      return { reason: "A folder's name needs a visible character." };
    }
    if (part.startsWith(".")) {
      return {
        reason: `${part} starts with a dot, which hides it from Obsidian.`,
      };
    }
    if (part !== part.trim() || part.endsWith(".")) {
      return {
        reason: `${part} starts or ends with a space, or ends with a dot, which Windows drops.`,
      };
    }
    const refused = Array.from(part).find((char) => !allowed(char));
    if (refused !== undefined) {
      return {
        reason: forbidden.includes(refused)
          ? `A folder's name cannot hold ${refused}.`
          : "A folder's name cannot hold an invisible or control character.",
      };
    }
    if (reserved.test(part)) {
      return { reason: `${part} is a name Windows keeps for itself.` };
    }
    if (new TextEncoder().encode(part).length > maxNameBytes) {
      return { reason: `${part} is too long for a folder's name.` };
    }
  }
  return { folder: parts.join("/") };
}

/**
 * What `typed` makes the name of a symbol named `current`, `""` for one with
 * no file yet: as `chooseName` says, except that its own name, typed again,
 * keeps it, spaces around either aside. A file can come by a name that
 * `chooseName` would change or refuse, as one renamed elsewhere to `a#1`, or
 * to `con` on Linux; saving it leaves that name alone.
 */
export function chooseRename(typed: string, current: string): NameChoice {
  const own = current.normalize("NFC").trim();
  if (own !== "" && typed.normalize("NFC").trim() === own) {
    // As the file has it, composed or not, so that nothing renames it.
    return { kind: "name", name: current };
  }
  return chooseName(typed);
}

/**
 * The name a new ink is offered under for `typed`, the text after the insert
 * trigger, or undefined when there is no such offer. There is one only when
 * the text is a name as it stands, composed as Obsidian stores a file's name:
 * nothing to drop, trim, or refuse, so that the offer says the name the ink
 * gets. A space ends it, as in a sentence typed on after the trigger, and so
 * does a name that one of `names`, the vault's inks' names, already has in any
 * letter case, as Windows and macOS read names: that ink is in the list.
 */
export function offeredName(
  typed: string,
  names: Iterable<string>,
): string | undefined {
  const name = typed.normalize("NFC");
  if (/\s/u.test(name)) return undefined;
  const choice = chooseName(name);
  if (choice.kind !== "name" || choice.name !== name) return undefined;
  const key = inkNameKey(name);
  for (const other of names) {
    if (inkNameKey(other) === key) return undefined;
  }
  return name;
}

/**
 * Whether `a` and `b` name the same ink for the insert trigger's offer: equal
 * once composed as Obsidian stores a file's name, in any letter case, as
 * Windows and macOS read names.
 */
export function sameInkName(a: string, b: string): boolean {
  return inkNameKey(a) === inkNameKey(b);
}

/** `name` as {@link sameInkName} compares it: composed, in lower case. */
function inkNameKey(name: string): string {
  return name.normalize("NFC").toLowerCase();
}

/**
 * Whether Obsidian would resolve `link`, the path a link in the note at
 * `source` gives, without its `#` part, to the file at `path`, were that the
 * only file with the name the link ends in: as `getLinkpathDest` in Obsidian
 * 1.13.4 and 1.15.1 resolves a link to a file whose name has an extension, as a
 * symbol's does. Letter case aside, the link must end in the file's name. Then,
 * once a leading `./` or `../` is read from the note's folder, the link must be
 * the file's whole path from the vault's top or, unless it starts with `/`, any
 * end of that path, even one that starts inside a folder's name.
 */
export function linkFinds(link: string, source: string, path: string): boolean {
  // An address of a file outside the vault, which Obsidian 1.15.1 leaves.
  if (link === "" || link.startsWith("file:")) return false;
  const file = path.toLowerCase();
  let wanted = link.toLowerCase();
  if (lastPart(wanted) !== lastPart(file)) return false;
  if (wanted.startsWith("./") || wanted.startsWith("../")) {
    let folder = parentPath(source).toLowerCase();
    if (wanted.startsWith("./../")) wanted = wanted.slice(2);
    if (wanted.startsWith("./")) {
      wanted = wanted.slice(2);
    } else {
      while (wanted.startsWith("../")) {
        wanted = wanted.slice(3);
        folder = parentPath(folder);
      }
    }
    // What is left is matched below as a path from the vault's top, and as
    // an end of one, as Obsidian goes on to match it.
    if (folder !== "") wanted = `${folder}/${wanted}`;
  }
  if (wanted.startsWith("/")) wanted = wanted.slice(1);
  if (file === wanted) return true;
  return !link.startsWith("/") && file.endsWith(wanted);
}

/**
 * The names of the symbols in `folder` that links Obsidian cannot resolve
 * still name, so that a new symbol given one would show in their notes, as
 * where a symbol was deleted. `unresolved` lists those links as Obsidian's
 * metadata cache does: by the path of the note that holds them, the path each
 * gives, without its `#` part, and how many times.
 */
export function linkedNames(
  unresolved: Readonly<Record<string, Readonly<Record<string, number>>>>,
  folder: string,
): string[] {
  const names: string[] = [];
  for (const [note, links] of Object.entries(unresolved)) {
    for (const link of Object.keys(links)) {
      const name = lastPart(link);
      const stem = symbolStem(name);
      if (stem === undefined) continue;
      const path = folder === "" ? name : `${folder}/${name}`;
      if (linkFinds(link, note, path)) names.push(stem);
    }
  }
  return names;
}

/**
 * The lowest number name not taken among the symbol names in a folder:
 * `001`, then `002`, and so on, filling gaps.
 */
export function nextNumberName(taken: readonly string[]): string {
  const numbers = new Set(
    taken.filter((name) => /^\d+$/.test(name)).map((name) => Number(name)),
  );
  let next = 1;
  while (numbers.has(next)) next++;
  return String(next).padStart(numberWidth, "0");
}

/**
 * An image embed from the link Obsidian generates for a file: the `!` added,
 * and any Markdown alt text or wiki alias removed, since Obsidian reads a
 * number there, such as a symbol named `001`, as a width.
 */
export function embedFromLink(link: string): string {
  const embed = link.startsWith("!") ? link : `!${link}`;
  const markdown = /^!\[[^\]]*\](\(.*\))$/.exec(embed);
  if (markdown !== null) {
    // Obsidian leaves a % bare in a Markdown link's destination, which it
    // then reads as the start of an escape (#35); one that starts none is
    // the character itself.
    const destination = (markdown[1] ?? "()").replace(
      /%(?![0-9A-Fa-f]{2})/g,
      "%25",
    );
    return `![]${destination}`;
  }
  const wiki = /^!\[\[([^|\]]+)\|[^\]]*\]\]$/.exec(embed);
  if (wiki !== null) return `![[${wiki[1] ?? ""}]]`;
  return embed;
}

/**
 * A vault path as a Markdown link's destination that reads back as the
 * path: each folder's and the file's name encoded as `encodeURI` encodes
 * them, `%` included, and parentheses too, so that none can end the
 * destination.
 */
export function encodePath(path: string): string {
  return path
    .split("/")
    .map((part) =>
      encodeURI(part).replace(
        /[()]/g,
        (bracket) => `%${bracket.charCodeAt(0).toString(16).toUpperCase()}`,
      ),
    )
    .join("/");
}
