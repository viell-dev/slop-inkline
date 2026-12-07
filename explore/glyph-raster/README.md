# Glyph-raster comparison (#599)

An investigation, not a feature: it compares how inks look beside text when
drawn as today and in three font-like ways, and measures how heavy each brush
width looks beside an H's stem. Nothing here is part of the plugin, and this
branch is never merged. The findings are on
[#599](https://github.com/viell-dev/slop-inkline/issues/599).

## What it compares

- **Today.** The symbol's PNG as a CSS mask, from `styles.css` itself, as
  `docs/rendering.md` describes.
- **1: box and baseline snapped.** The same PNG, with the box's height, its
  baseline row and the ink's left bearing on whole device pixels; Chromium still
  shrinks the PNG.
- **2: area filter, gamma-aware.** The PNG's alpha shrunk once to the exact
  device-pixel size with an exact box filter, the baseline and left bearing on
  whole pixels, then remapped so that Chromium's blend, which mixes encoded sRGB
  values, shows what mixing in linear light gives. That remap depends on the
  text and background colours, so each theme gets its own mask.
- **2 + darkening.** Option 2, then a mild curve, coverage to the power 0.7.
- **3: filled from strokes.** The record's strokes filled at the device-pixel
  size with `drawInk` from `src/ink/render.ts`, then remapped as in option 2.

The inks are drawn with Inkline's own `saveInk`: letter-like shapes at brush 12,
and one upright stroke from the cap height to the baseline for each width of
#555's provisional scale, 6 to 24 drawing pixels. Text is "HHH", "H" and
"Hamburg" in Obsidian's default font stack, which is Segoe UI on Windows, at 13,
16 and 20 px, in Obsidian's light and dark colours, at device pixel ratios 1
and 2.

## Measuring

`page.ts` measures a screenshot of each line. A pixel's darkness is its place
between the background and the text colour on the CIE L\* scale, 0 to 1. A
stroke's weight is the darkness summed across a row, in CSS pixels, averaged
over the rows from 15% to 35% of its height; an H is read over the same rows,
above its crossbar, and halved for its two stems. The width matching the H is
interpolated between the two widths around the H's weight.

Masks of options 2 and 3 are checked against the screen: each computed mask,
blended by hand, must match the screenshot within a pixel's offset. They match
within 1.4 levels of 255, once the box and the mask tile are whole CSS pixels:
Chromium drew a 39-pixel mask in a 19.5 px box at ratio 2 half a pixel blurred.

## Running

On Windows, with the repository's `npm ci` done:

```sh
cd explore/glyph-raster
npm ci
CHROMIUM_PATH=".../ms-playwright/chromium-1255/chrome-win64/chrome.exe" TEXT_AA=gray node run.ts
node tables.ts gray
```

`TEXT_AA=gray` passes `--disable-lcd-text`; without it Chromium draws text with
subpixel anti-aliasing where Windows uses ClearType. Pictures, the measurements,
and `summary.md` go to `out/<gray|lcd>/`. The results committed here came from
Chromium 159.0.8154.6 on Windows 11.
