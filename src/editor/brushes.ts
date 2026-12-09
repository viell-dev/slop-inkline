// The brush's widths: the scale that the editor's size field, its list, and
// its slider choose from, the width a new editor starts with, and how a typed
// or stored width comes onto the scale. A plain module, so that unit tests
// can check it; the editor, its controls, and the settings take the widths
// from here, so that a change to the scale is a change to this table.

/**
 * The brush's widths, in drawing pixels, thinnest first. The drawing has 128
 * pixels to the em, so at a 16 px font and Symbol size 100% a drawing pixel
 * shows as an eighth of a screen pixel. The steps are one drawing pixel apart
 * from 8 to 16, where a stroke is about as heavy as the text beside it, so
 * that a stroke can be a little thinner or thicker than the letters, and
 * wider apart at the ends. Every width is a whole number of drawing pixels,
 * which a stroke records exactly, in sixteenths.
 */
export const brushWidths: readonly number[] = [
  6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 21, 24,
];

/** The width a new editor starts with, unless the settings choose another. */
export const defaultBrushWidth = 11;

/**
 * The widths of the four brush sizes before the scale, S, M, L, and XL, by
 * their position, which is how the `brushSize` setting stores the starting
 * size.
 */
export const legacyBrushWidths: readonly number[] = [6, 12, 18, 24];

/**
 * The width on the scale nearest `width`, and the thicker of two as near; a
 * width beyond either end gives that end.
 */
export function nearestBrushWidth(width: number): number {
  let nearest = brushWidths[0] ?? defaultBrushWidth;
  for (const step of brushWidths) {
    if (Math.abs(step - width) <= Math.abs(nearest - width)) nearest = step;
  }
  return nearest;
}

/**
 * The width next to `width` on the scale, `thicker` or thinner, as the keys
 * that step the brush choose it: from a width between two of the scale's, the
 * one that way; at either end, that end.
 */
export function steppedBrushWidth(width: number, thicker: boolean): number {
  const next = thicker
    ? brushWidths.find((step) => step > width)
    : brushWidths.findLast((step) => step < width);
  return next ?? nearestBrushWidth(width);
}

/**
 * The width on the scale that `text`, as typed in the size field, comes to,
 * as {@link nearestBrushWidth} says, or undefined for text that is not a
 * number, which leaves the width as it was.
 */
export function typedBrushWidth(text: string): number | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return undefined;
  const width = Number(trimmed);
  return Number.isFinite(width) ? nearestBrushWidth(width) : undefined;
}
