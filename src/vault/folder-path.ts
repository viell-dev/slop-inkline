// Shortening a vault folder's path to fit on one line, shared by the symbol
// library and the lists that insert symbols. Plain, with no Obsidian or DOM
// dependency, so that unit tests check it directly; callers supply how text is
// measured for their line.

/** The ellipsis standing in for omitted folders or characters. */
const ellipsis = "…";

/** How the vault's top folder is named on a list's folder line. */
export const topFolderLabel = "Top folder";

/** Splits a folder's name into extended grapheme clusters when cutting it off. */
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Measures how wide `text` renders on one line, in the same units as `maxWidth`. */
export type MeasureText = (text: string) => number;

/** A vault folder's path as a one-line list row shows it. */
export interface ShortenedFolder {
  /** What to show on the folder line, shortened to fit if needed. */
  readonly text: string;
  /**
   * The full folder path for a tooltip, without leading, trailing, or repeated
   * slashes, or {@link topFolderLabel} for the vault's top folder.
   */
  readonly full: string;
  /**
   * Whether the path names the vault's top folder, which lists show in italics
   * and a fainter colour so that it does not read as a folder named
   * "Top folder".
   */
  readonly isTop: boolean;
  /** Whether `text` was shortened from `full` to fit on one line. */
  readonly shortened: boolean;
}

/**
 * Cuts off `name` at extended grapheme cluster boundaries so that
 * `${prefix}${kept}…` fits, trimming trailing whitespace from `kept` so there
 * is no gap before the ellipsis. Returns undefined when not even one visible
 * cluster fits.
 */
function truncateName(
  prefix: string,
  name: string,
  fits: (text: string) => boolean,
): string | undefined {
  const clusters = Array.from(
    graphemes.segment(name),
    ({ segment }) => segment,
  );
  // At least one cluster must be omitted for an ellipsis to stand for it.
  let low = 1;
  let high = clusters.length - 1;
  let best: string | undefined;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const raw = clusters.slice(0, mid).join("");
    const trimmed = raw.trimEnd();
    if (trimmed === "") {
      if (fits(`${prefix}${raw}${ellipsis}`)) {
        low = mid + 1;
      } else {
        high = mid - 1;
      }
      continue;
    }
    const candidate = `${prefix}${trimmed}${ellipsis}`;
    if (fits(candidate)) {
      best = candidate;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return best;
}

/**
 * Fits a vault folder's `path` into `maxWidth`, measured with `measure`, and
 * returns what to show on one line alongside the full path for a tooltip.
 *
 * Leading, trailing, and repeated slashes are ignored, and an empty or
 * slash-only path names the vault's top folder ({@link topFolderLabel}). When
 * a nested path does not fit, the folders between the first and the last
 * collapse together first (`first/…/last`), then the first folder drops too
 * (`…/last`), and only then is the deepest folder cut off with an ellipsis
 * (`…/las…`, or `las…` for a single folder). If not even one cluster fits,
 * `text` falls back to `…`.
 */
export function shortenFolderPath(
  path: string,
  maxWidth: number,
  measure: MeasureText,
): ShortenedFolder {
  const parts = path.split("/").filter((part) => part !== "");
  const first = parts[0];
  const last = parts.at(-1);
  const isTop = first === undefined || last === undefined;
  const full = isTop ? topFolderLabel : parts.join("/");
  if (maxWidth === Number.POSITIVE_INFINITY) {
    return { text: full, full, isTop, shortened: false };
  }
  if (Number.isNaN(maxWidth) || maxWidth <= 0) {
    return { text: ellipsis, full, isTop, shortened: ellipsis !== full };
  }
  const fits = (text: string): boolean => measure(text) <= maxWidth;
  if (fits(full)) {
    return { text: full, full, isTop, shortened: false };
  }
  if (first === undefined || last === undefined) {
    const text = truncateName("", topFolderLabel, fits) ?? ellipsis;
    return { text, full, isTop: true, shortened: true };
  }
  if (parts.length >= 3) {
    const collapsed = `${first}/${ellipsis}/${last}`;
    if (collapsed !== full && fits(collapsed)) {
      return { text: collapsed, full, isTop: false, shortened: true };
    }
  }
  if (parts.length >= 2) {
    const deepest = `${ellipsis}/${last}`;
    if (deepest !== full && fits(deepest)) {
      return { text: deepest, full, isTop: false, shortened: true };
    }
  }
  const prefix = parts.length >= 2 ? `${ellipsis}/` : "";
  const text = truncateName(prefix, last, fits) ?? ellipsis;
  return { text, full, isTop: false, shortened: text !== full };
}
