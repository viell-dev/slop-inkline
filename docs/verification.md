# Promises and evidence

What Inkline promises, and the checks that show each promise holds. Every check
here runs on every pull request unless it says otherwise;
[CONTRIBUTING.md](https://github.com/viell-dev/slop-inkline/blob/main/CONTRIBUTING.md)
says how to run them.

## Where the checks run

| Check                     | What it runs                                                                                                                                                                                                                                                                                                                                                         | Where                                                                                         |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `verify (ubuntu-latest)`  | `npm run check`: ESLint with Obsidian's directory rules, Prettier, types, the unit tests, the build, and this site's build; and `npm run check:pinned`, that the pinned fixtures' list still holds every line it had in each release from `1.0.0`                                                                                                                    | GitHub Actions, Linux; required                                                               |
| `verify (windows-latest)` | `npm run check`, the same as on Linux                                                                                                                                                                                                                                                                                                                                | GitHub Actions, Windows; required                                                             |
| `e2e`                     | The end-to-end suite in real Obsidian: 1.13.4, the manifest's minimum, on the oldest installer that runs it, and the latest public release. Four jobs, `e2e (1/4)` to `e2e (4/4)`, run a quarter of it each, side by side, each on both versions; `e2e` passes only when all four passed and their records show every spec file run once and passed on both versions | GitHub Actions, Linux, under Xvfb; required                                                   |
| `directory checks`        | Obsidian's own action, with the rules its community directory scans for: the manifest, README, license, styles, a build, and the bundle                                                                                                                                                                                                                              | GitHub Actions, Linux; on every pull request, not required                                    |
| `e2e in Docker`           | The same suite in the image `npm run test:e2e:docker` builds                                                                                                                                                                                                                                                                                                         | Weekly and on request                                                                         |
| Weekly CI                 | Every check above, so that a new Obsidian release is tested within a week                                                                                                                                                                                                                                                                                            | Mondays                                                                                       |
| Settings                  | The live labels and rulesets against their files, and every issue's labels                                                                                                                                                                                                                                                                                           | Weekly and on request                                                                         |
| Pages                     | Each version of this site, deployed and read back page by page                                                                                                                                                                                                                                                                                                       | After each merge to `main`, and to a release series branch once its CI passes, and on request |
| Release                   | The commit's required CI, the release checks, and the release's own files installed in Obsidian, as a dry run on request and on pull requests that change the release steps                                                                                                                                                                                          | On request, and on those pull requests                                                        |

The end-to-end tests assert on state, positions, and pixels read back from
Obsidian, never by comparing screenshots with reference images. Where what
Obsidian shows on the screen is itself the subject and the DOM, a canvas or a
saved file cannot give it, as with a symbol's color through a CSS mask or text
drawn beside it, a test measures the pixels of a screenshot of the elements
concerned, with stated tolerances. Screenshots are also kept as artifacts for
review.

## The promises

### A deciphering session works from beginning to end

- A synthetic inscription is pasted as a tracing picture, copied into three
  distinct editable symbols with **Make ink** and **Next**, reused in another
  note from the library, renamed with both notes' links following, opened from
  its usage list, and read back in light and dark themes
  ([journey.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/journey.e2e.ts)).
  Like every drawing in the tests, its signs are synthetic.

### Ink file compatibility {#symbol-files-stay-readable-and-look-the-same}

An ink is a PNG with a version 1 record. Reopening and saving it in the same
version preserves its drawing. From the first stable release, later versions
must keep released files readable and looking the same, as
[Versions](./file-format.md#versions) explains.

- Unit tests of the PNG codec, the record, and ink files:
  [png.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/format/png.test.ts),
  [record.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/format/record.test.ts),
  and
  [ink-file.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/format/ink-file.test.ts),
  including chunks that are not well formed, damaged records, and files from
  later versions however large.
- Pinned golden files in
  [test/fixtures/format](https://github.com/viell-dev/slop-inkline/tree/main/test/fixtures/format),
  saved inks with one for each kind of stroke and one with text about its
  symbol, read on every change, and redrawn in Obsidian's own renderer against
  their stored pixels, within stated tolerances
  ([format.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/format.e2e.ts)).
  From the first stable release, existing fixtures stay unchanged and new cases
  get new files.
- Pinned stroke outlines in
  [test/fixtures/outline](https://github.com/viell-dev/slop-inkline/tree/main/test/fixtures/outline),
  one for each path through the algorithm the format specifies, with turns on
  and either side of a tie, and the pieces of polygons and of cut strokes: a
  change that would change how saved strokes look fails
  [outline.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/ink/outline.test.ts).
- Every limit of the format is tested at the limit and just past it, with its
  number written out rather than taken from the code, so that a limit cannot
  move without failing a test
  ([limits.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/format/limits.test.ts)).
- Every file in the fixtures but their TypeScript is held to a
  [recorded list of hashes](https://github.com/viell-dev/slop-inkline/blob/main/test/fixtures/pinned.sha256),
  so that changing, removing, or adding one fails until the list changes too, on
  purpose
  ([pinned-files.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/format/pinned-files.test.ts)).
  From the first stable release that list only grows: every line it had in a
  release must still be in it, unchanged, which a check compares with the
  release's immutable tag
  ([pinned.ts](https://github.com/viell-dev/slop-inkline/blob/main/scripts/pinned.ts),
  tested by
  [pinned.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/pinned.test.ts)).
  So a change to a pinned file fails even when its line is changed to match.
- Moving a stroke by whole units moves its outline exactly, over seeded strokes
  built to turn on a tie
  ([outline.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/ink/outline.test.ts)).
  In Obsidian, on seeded drawings, a separate mark that moves saving's crop
  changes no pixel when the strokes keep their place on saving's canvas, as with
  a mark to their right, or a stroke past the image's left edge such as a pen
  line with its far end erased. Otherwise it leaves no pixel more than 16 levels
  of 255 away. The same drawings save again unchanged
  ([format.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/format.e2e.ts)).
- In Obsidian, saving a symbol again after reopening it gives the same bytes,
  however far the drawing sits from the origin, and the pixels the browser
  decodes are exactly those encoded
  ([ink.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/ink.e2e.ts)).
- In Obsidian, a base layer four times finer than the drawing, of a square in
  the line, one below it, and one an eraser takes away, saves as the first
  square alone, on the image's own pixels, and the file draws the image it drew
  before, pixel for pixel. A base layer the strokes leave nothing of is not
  saved, and a picture of 1000 pixels a side opened as a symbol saves no taller
  than the image. The pinned files with a base layer take that form on their
  first save, keeping their strokes, and from there save again unchanged
  ([format.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/format.e2e.ts)).
  Unit tests pin which of a base layer's pixels are kept
  ([pixels.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/ink/pixels.test.ts)).
- A base layer moved by fractions of a pixel and saved after each move keeps its
  visible source pixels. The two test hosts return the same PNG after moving it
  back, including a layer with strokes joined by Make ink. A separate case saves
  a fractionally placed layer with parts covered, erased, and outside the line.
  It checks the stored layer, the rendered pixels, and byte-for-byte repeat
  saves. A faint source pixel that disappears on sampling is cleared when it
  reaches no image pixel on which the layer shows. Erasers within the
  three-pixel clearance stay
  ([fractional-base.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/fractional-base.e2e.ts)).
- Saving leaves out eraser strokes over empty space and over marks removed from
  the saved base layer. Seeded drawings compare alpha across the full drawing
  before and after the trim, including at Zoom and after fractional moves. At
  the three-pixel gap the eraser stays, and just beyond it the file can omit the
  eraser. Erasers that set the save canvas's span stay. Dots outside the drawing
  area and erasers that cut them or keep a pen's overshoot erased survive. The
  trimmed record redraws the saved image, and a second save is byte-for-byte
  identical
  ([ink.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/ink.e2e.ts)).
  The editor adopts the saved trim after the write succeeds. Tests keep earlier
  Undo states, recover work drawn during a write, and check that a failed write
  leaves the original drawing dirty and recoverable
  ([keeping.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/keeping.test.ts)).

### Pictures open

- Synthetic opaque pictures, at two sizes, in
  [test/fixtures/pictures](https://github.com/viell-dev/slop-inkline/tree/main/test/fixtures/pictures),
  open as a base layer of their own pixels, pixel for pixel, scaled to the
  line's height
  ([ink.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/ink.e2e.ts)).
- Pictures without a record, transparent ones, and pictures one or two pixels
  high open from their pixels, and a record from a later version or one that
  cannot be used is not opened (the same file). The editor says why a file with
  no strokes opened as a picture, and says nothing of one whose record holds
  none
  ([opening-symbols.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/opening-symbols.e2e.ts)).
- A picture to trace over, chosen with **Choose picture…** from a folder outside
  the vault, shows on the drawing area, and puts no file in the vault
  ([choose-picture.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/choose-picture.e2e.ts)).
  A symbol saved from a stroke as tall as the drawing area, chosen as the
  picture in its own editor, shows where its ink was, to two device pixels (the
  same file). A pasted or dropped picture shows at its own size about the middle
  of a capital, and an inscription wider than the drawing area comes whole; with
  **Move picture** on, the wheel scales the picture about its middle with the
  pointer away from it, a notch by about a twentieth, as + and − do
  ([tracing.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/tracing.e2e.ts),
  [journey.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/journey.e2e.ts),
  with the arithmetic in
  [picture-placement.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/picture-placement.test.ts),
  [#472](https://github.com/viell-dev/slop-inkline/issues/472)).

### Symbols read as characters

- In Live Preview and Reading view, in light and dark themes, a symbol stands on
  the text's baseline, as tall as the line box, and its pixels take the text's
  color, measured from screenshots of the symbol in Obsidian
  ([render.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/render.e2e.ts)).
- The same holds in callouts, tables, embedded notes, hover previews, canvas
  cards, and popout windows; ink files on their own and images from outside the
  vault stay pictures; and with Inkline disabled, symbols are plain images (the
  same file).
- Symbols saved as Inkline saves them, ending on the baseline, at 44 places
  across eleven lines of typed text, stand on the baseline of the letters beside
  them, measured in screenshots to a fraction of a pixel: within a quarter of a
  pixel, and of each other, in 16-pixel text at 100% and 150% and zoomed to
  200%; within 1.2 pixels, and of each other within 0.6, in 13-, 17- and
  20-pixel text, at 75%, and in 17-pixel text zoomed to 200%; and within 1.2
  pixels, and of each other within one, in 16-pixel text zoomed a step in and
  out, to 109.5% and 91.3%, and two steps in, to 120%; in Reading view and Live
  Preview, in the text color and its stored color. In a box a snippet makes
  wider, the ink stays whole at the line's height, at the box's left
  ([baseline.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/baseline.e2e.ts)).
- Native PDF export, through Obsidian's real command and PDF writer: the output
  is rasterized independently with Poppler, and its pixels prove the symbol's
  size, baseline, text color or stored gray, configured scale, and explicit
  sizes. Ordinary pictures stay pictures, and the temporary window's renderer
  settings are cleared on close. The test redirects the save dialog and
  suppresses the post-export viewer launch; the native PDF writer still runs
  ([pdf.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/pdf.e2e.ts)).
- Symbols in the text color print with no line along their boxes
  ([#255](https://github.com/viell-dev/slop-inkline/issues/255)). Sixteen
  symbols of a note, unsized and at eight sizes, in two headings, plain text,
  links, a callout's title, and a note it embeds, are measured in Poppler's
  raster of the PDF at 110 dots per inch, where the mask leaves lines: along
  every edge of every box, no line of pixels lies 3 or more of 255 from the
  page's color, and an export that keeps the masks finds such lines. That
  export's PDF holds two soft masks for each symbol, the copies' none. Each
  symbol's ink prints where the mask printed it, within half a pixel, as large,
  and within 3 of 255 of its color: black for the note's text, as Obsidian
  prints it, where the screen shows the theme's text color, and the colors of
  links and of the callout's title. So it does with a transition on every
  element's `color`, which would otherwise give a copy the screen's color. As
  Obsidian asks for the PDF, every symbol shows its copy, loaded, at its file's
  own size; once the window closes, each shows its own file again. In a note of
  128 symbols of eight files, every copy is ready as Obsidian asks for the PDF,
  even one whose file takes 1.5 seconds to read, as Obsidian waits for it. Four
  symbols print from their masks: one whose read takes a minute, as Inkline
  stops waiting once no copy has got further for ten seconds, one whose file
  cannot be read, one that is not a PNG, and one whose file says which way up it
  shows, which Chromium 150 applies and a copy would not. The first two print
  their whole ink in the text's color, measured in the page, as the copy's does
  (the same file).
- A symbol 4,000 pixels wide at Ink size 200%, wider than its space, keeps the
  proportions it was drawn in, within 5%, its baseline on the text's, and its
  color, in Reading view, Live Preview, table cells in both, an embedded note,
  and a hover preview, in the text color in light and dark themes, and in its
  stored color in the light theme, as nothing Inkline does in the stored color
  depends on the theme, measured from screenshots
  ([wide.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/wide.e2e.ts)),
  and in a native PDF, in a heading where it is wider than the page, measured in
  the rasterized page (pdf.e2e.ts). So does the same symbol with an explicit
  size of 1,000 pixels across, wider than each of those places, in each of them
  and in a native PDF, where its ink ends on the baseline of a numbered list's
  number beside it.
- Saving refreshes existing placements in Live Preview, Reading view and
  popouts, preserving note text, explicit widths and unrelated images. Names
  with spaces, percent signs and Unicode are covered, as are repeated file
  timestamps
  ([refresh.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/refresh.e2e.ts)).
  In a popout and in a canvas card's own editor, a reshaped symbol's width over
  its height, and an explicit size's drop, follow its new shape, and a note
  first shown in a popout has its symbols measured (the same file). So they do
  in a card's editor whose frame never reaches Inkline with the focus, where a
  double-click on a symbol opens it, and whose document stops being watched as
  the editor closes. A symbol's images taken out of Reading view while it is
  rewritten with the same modification time come back, as the same elements,
  with its new picture, while one given a newer address meanwhile keeps it. An
  image taken out while its symbol is rewritten, then deleted and made again
  with its old modification time, comes back with the new file's address, not
  the address of the deleted file's last refresh, so that it does not show the
  deleted file's last picture (the same file). An embed that Obsidian makes anew
  with an address from before a change keeps that address, as
  [the rendering contract](./rendering.md) says, and that case is not tested.

### The editor shows what its tools do

- The brush circle follows the nominal tool size and drawing-area scale. With
  **Shared brush size** off, each tool keeps its own size, including through
  **Next**, a shape's whether it draws or erases. The close button stays clear
  of the name field, and the drawing area's accessible name produces no hover
  tooltip, for three times as long as a button's tooltip took to show, at least
  1.5 s
  ([editor-feedback.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/editor-feedback.e2e.ts)).
- The tool column holds one chosen tool, beside the drawing area, and the
  settings row above it starts with that tool's name and shows its own buttons
  and no others: Up, Down, Left, and Right for Move, the brush size for Draw,
  Erase, and the shapes, each shape's own Toggle erase, Toggle fill, and Fill
  only, Finish path for Path, and Trace's picture buttons, with the picture's
  arrows in a row below while **Move picture** is on, and Make ink's row below
  while it is open. The brush size's field and slider show the width of the
  brush the tool chosen draws with. The status line and the hint below the
  drawing area take turns, and the hint is not announced. Under each of Icons
  only, Icons and text, and Text only, every button keeps its name and tooltip,
  shows its icon or name as chosen, and stays inside an editor 420 pixels wide,
  its rows wrapping. In a window 420 pixels wide and as tall, every tool can
  still be scrolled to and chosen. Under each, in both themes, **Help** and the
  close button are squares of a button's height, alike in look and on hover, in
  line with the header, the close button at the content's end; **Save** and
  **Next** form a two-by-two grid of equal squares with them under Icons only,
  line up on the end edge when showing names, and keep **Save** under the close
  button's column when editing an existing ink without **Next**; **Readings and
  translations** has the other buttons' height and text size, is as square as
  **Help** under Icons only, and looks pressed while its fields are open; the
  editor's margin is the same at its end as at its start and top; and the size
  field has room for the widest width's two digits and no more, in its middle.
  In both editors, with the button's text shown, it is **Readings…** at every
  width from 1000 pixels down to 220 in the full editor and 280 in the quick
  one, where **Readings and translations** would make the button wider than the
  name field, and the whole text at every other, the same as the editor narrows
  and widens, from the first frame at each width, and after the interface's font
  grows; the name and tooltip stay whole, and the header keeps its height
  ([buttons.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/buttons.e2e.ts)).
  Which tool draws what, with which brush, is pinned in
  [tools.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/tools.test.ts).
- Each font line is drawn in its own color from the theme's CSS custom property,
  in light and dark themes, read back from the drawing area's pixels; turning a
  line off in the settings removes only that line, and Shift+G hides and shows
  the rest
  ([guide-lines.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/guide-lines.e2e.ts)).
- The status line empties for each key, button, stroke, or typed name with
  nothing to say, as for **Fit** after "Zoomed out", and for a threshold moved
  after "Polygon dropped" while **Make ink** is open; what one says replaces
  what was there; a key that does nothing leaves it; and "Saving…" and "Draft
  not kept" stay through strokes and keys with nothing to say until the save
  ends or a draft is kept
  ([status-line.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/status-line.e2e.ts),
  with its rules in
  [status.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/status.test.ts)).
  In an editor 420 pixels wide, a drag pressed while **Zoom**'s message takes
  two lines, and one during which **Flat ends**' message of two lines comes,
  keep the drawing area where it was from the press to the release; the first,
  in both editors, keeps it there after the release too, so that the same drag
  draws the same stroke again, until **Fit** gives the line its one line back;
  and **Make ink** pressed during a drag over a pasted picture leaves the
  drawing area where it was until the release, and then opens; pressed again to
  close it, then Mod+Enter in the same drag, it saves the symbol without ink;
  and a question that Esc opens during the drag keeps Make ink from opening
  behind it, or closes it there as asked while the question keeps the focus, and
  Save there makes no ink (the same file,
  [#427](https://github.com/viell-dev/slop-inkline/issues/427)). With **Move
  picture** on, **Make ink** or **Zoom** pressed while the picture is dragged, a
  picture pasted during the drag that closes Make ink, and **Move picture**
  turned off during it, or on while drawing, leave the drawing area where it was
  until the release; then Make ink opens where the drag left the picture, Zoom
  zooms, and Make ink's row and the picture's arrows go or show
  ([tracing.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/tracing.e2e.ts),
  [#444](https://github.com/viell-dev/slop-inkline/issues/444)). With Obsidian's
  page zoom set to 125%, the editor moved and the window told it was resized, or
  **Readings and translations** opened, while the picture is dragged, the
  drawing area moves, and the picture ends under the pointer by the point it was
  grabbed at (the same file,
  [#445](https://github.com/viell-dev/slop-inkline/issues/445)).
- Help lists the drawing tools and shortcuts by task, fits without horizontal
  scrolling in both themes at usual and narrow widths, and links to the guide.
  Escape restores focus to drawing without changing its strokes
  ([editor-feedback.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/editor-feedback.e2e.ts)).
- The line of text below the drawing area shows the symbol as tall as the same
  symbol in a note in Reading view, at Ink size 50%, 100%, and 200%, as far
  below the text before it, and with the text after it on the same line, which
  is as tall as the note's. At 200% the line is two lines tall, and the editor
  keeps it and the status line in the window without scrolling, zoomed or not; a
  symbol wider than the line shrinks to fit it, keeping its height
  ([preview-size.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/preview-size.e2e.ts),
  [#534](https://github.com/viell-dev/slop-inkline/issues/534)).
- The brush replaces the native crosshair only while visible. Leaving,
  canceling, and Help restore the fallback cursor; the indicator never enters
  saved strokes (the same file). These host checks do not establish subjective
  pointer comfort.
- The fixed bitmap has a center dot at every brush size, and retains its
  coverage across fractional positions at two editor widths and five zoom levels
  ([brush-cursor.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/brush-cursor.e2e.ts)).
  With a margin of a different width on each side of the drawing area, as a CSS
  snippet can give it, its center stays within half a device pixel of the
  pointer at 100% and 125% page zoom (the same file,
  [#394](https://github.com/viell-dev/slop-inkline/issues/394)). Contrast checks
  cover light, dark, gray, colored and translucent backgrounds, ink edges,
  stationary theme redraws and readback failure recovery
  ([cursor-contrast.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/cursor-contrast.e2e.ts)).
  Three fixed rounds of 300 pointer updates at 200% zoom must have a median
  below 5 ms per update while preserving the bitmap's coverage. This bounds the
  sampling cost in the Linux host harness; it does not measure physical-input
  latency or establish performance on every device.
- Ink shows under the pointer that drew it, within 0.8 CSS pixels, at the top,
  bottom, left, and right of the drawing area, measured in a screenshot's
  pixels, in the usual view and after **Fit** in **Zoom**, at 100% and 125% page
  zoom, and the drawing area's content box, which its pixels fill, is as tall as
  the line box it shows
  ([pointer-alignment.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/pointer-alignment.e2e.ts),
  [#359](https://github.com/viell-dev/slop-inkline/issues/359)). So it does with
  padding of a different width on each side of the drawing area, as a CSS
  snippet can give it, at 100% and, zoomed and fitted, at 125%; there the
  brush's circle shows over the drawing, centered on the pointer to half a
  device pixel and within 0.3 CSS pixels of the brush's width, and not over the
  padding (the same file,
  [#378](https://github.com/viell-dev/slop-inkline/issues/378)). So it does in
  both editors in a wide window, a narrow one, one that shrinks the drawing
  area, and one the editor scrolls in, with **Zoom** off and on; in the quick
  editor in the last two at 125%, 150%, and 200% page zoom; and in a full editor
  in a split stacked over a note (the same file,
  [#674](https://github.com/viell-dev/slop-inkline/issues/674),
  [#687](https://github.com/viell-dev/slop-inkline/issues/687),
  [#706](https://github.com/viell-dev/slop-inkline/issues/706)).
- In both editors, the drawing area is as wide as its room. It shows a drawing
  pixel as one and a half CSS pixels, or three with **Zoom**, in windows 2400
  and 800 pixels wide and with a drawing of two strokes or one wider than the
  drawing area. A shorter window, a split of two full editors, and the picture's
  arrows or Make ink's row take from that, no more than needed to show
  everything without scrolling, down to one, or two with **Zoom**; below that
  the editor scrolls. It can be drawn on in each, and grows back. A row that
  opens or closes changes the size once, with no frame drawn empty, and not
  while the pointer is pressed on the drawing area. At 25 heights of the window,
  at 100%, 110%, and 125% page zoom, the editor never scrolls before the drawing
  area is at its smallest. In a window 200 pixels tall, in a pane 220 pixels
  wide, and in a quick editor 280 pixels wide, the keyboard reaches every
  control and nothing covers one it has reached. The quick editor's drawing area
  is 768 pixels wide in a wide window, or 1536 with **Zoom**, under each
  **Editor buttons** setting, and a long name, readings and translations, Make
  ink's row, and Help leave the editor's width as it is; in a smaller window the
  editor is as wide as a dialog may be. **Zoom** changes the width and height at
  once, with no frame drawn empty, and leaves the same point of the drawing in
  the middle; in a wide window it shows as much of the drawing across as the
  usual view. The full editor has no such limit, and **Zoom** leaves its width
  as it is
  ([drawing-area-size.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/drawing-area-size.e2e.ts),
  with the rule itself in
  [ink-view.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/ink-view.test.ts),
  [#700](https://github.com/viell-dev/slop-inkline/issues/700),
  [#706](https://github.com/viell-dev/slop-inkline/issues/706),
  [#713](https://github.com/viell-dev/slop-inkline/issues/713)).
- A drawing wider than the drawing area opens on its middle, in both editors,
  and the wheel, the arrow keys, and the scroll bar move along it. Near its end
  it is drawn on, erased, and moved, and a picture to trace is placed and moved,
  where the pointer is, and **Make ink** there makes ink of the part of a wider
  picture that shows. A stroke drawn past the drawing area's edge brings the
  scroll bar without moving the drawing area or changing the editor's size. A
  save that crops it, Undo, and a narrower window leave what shows where it was.
  Where the drawing area shrinks for the editor to show everything, the wheel
  over it moves along the drawing. In an editor too short for that, it scrolls
  the editor, and turned sideways, with Shift, over the scroll bar, or while
  drawing, it moves along the drawing
  ([wide-drawing.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/wide-drawing.e2e.ts),
  [make-ink.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/make-ink.e2e.ts),
  [#704](https://github.com/viell-dev/slop-inkline/issues/704)).
- Strokes at both ends of a wide drawing area, the left ones at places left of
  where a new drawing starts, keep their shape through a save and reopen, and
  through a draft that is restored. Where the editor becomes too narrow to show
  a drawing it showed, the drawing moves to the middle; where it still shows it,
  and while a full editor's tab is behind another, the view stays
  ([drawing-area.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/drawing-area.e2e.ts),
  [#687](https://github.com/viell-dev/slop-inkline/issues/687)).
- **Zoom** pressed while a pen or eraser stroke, an ellipse of either, a
  polygon's corner, or a path's handle is drawn, by its key or its button,
  leaves the drawing area as it is until the pointer is let go, and then zooms.
  Let go where it was pressed in the window, the drag saves exactly the points
  the same drag without Zoom saves. Pressed twice meanwhile, it does not zoom,
  and **Next** meanwhile takes the zoom to the next symbol
  ([zoom.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/zoom.e2e.ts),
  [#382](https://github.com/viell-dev/slop-inkline/issues/382)). **Fit**, by its
  key or its button, waits the same way, and then fits. With the view moved
  along by the wheel or an arrow key while a pen stroke is held, the drawing
  area shows ink under the pointer before it is let go, and the stroke starts
  where the same drag alone does and ends where the same drag does in the moved
  view. With the editor made narrower, or moved and the window told it was
  resized, while a stroke is held, the stroke ends where it showed, as the same
  drag alone saves it, and letting go adds nothing (the same file,
  [#393](https://github.com/viell-dev/slop-inkline/issues/393)); so it does with
  **Readings and translations** opened while the stroke is held
  ([#445](https://github.com/viell-dev/slop-inkline/issues/445)). A unit test
  checks that the drawing moving under a still pointer takes what is drawn on as
  a move there would, with Shift as last known
  ([session.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/session.test.ts)).
  A scroll bar shows below the drawing area only while the drawing reaches past
  the view, in a row that is always kept; it is a scroll bar to assistive
  technology, named for the drawing area and controlling it, and takes no focus.
  Dragging its thumb moves the view by as much of the drawing as the thumb moved
  of its track, a press on its track brings the thumb there, the wheel over it
  moves along, and the focus stays on the drawing area. In a drag begun with the
  view moved three views' widths along, off the drawing, the thumb stays under
  the pointer at each step to the track's other end, and the bar goes once it is
  let go with the drawing in view
  ([#490](https://github.com/viell-dev/slop-inkline/issues/490)). While a stroke
  drawn within the drawing leaves the thumb where it is, the bar neither
  measures itself nor changes an attribute, and its thumb goes as far along a
  track made shorter as its value says. With the wheel moving the view off the
  drawing while a stroke is held, the bar comes and the drawing area stays where
  it was in the window from the press to the release. In an editor opened in a
  popout window, the bar has its thumb after the popout's own frames, without
  the main window drawing
  ([#498](https://github.com/viell-dev/slop-inkline/issues/498)). Its thumb
  takes the color of Obsidian's own scroll bars in light and dark themes (the
  same file, with its arithmetic in
  [scroll.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/scroll.test.ts),
  [#477](https://github.com/viell-dev/slop-inkline/issues/477)).
- **Zoom** shows a small symbol drawn at the left of a new drawing whole, in the
  middle of the zoomed view and as wide as it is in the drawing, where magnified
  about the middle of the usual view none of it showed, and zooming out keeps it
  whole in the middle; so it shows a polygon being placed there with nothing
  else drawn. A drawing wider than the zoomed view, and an empty one, keep the
  view's middle
  ([zoom.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/zoom.e2e.ts)).
  A unit test checks the rule at its edges: a drawing that reaches just up to an
  edge of the view from inside leaves the view where it is, a sixteenth of a
  pixel past it moves the view, and so does a drawing as wide as the view, while
  one a sixteenth of a pixel wider does not
  ([ink-view.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/ink-view.test.ts),
  [#541](https://github.com/viell-dev/slop-inkline/issues/541)).
- **Make ink** of a synthetic H, enlarged from about 1.2 to 11.5 times, leaves
  at most two partly covered document pixels at each edge of the saved symbol,
  and the reopened symbol draws the same pixels. The editor's own redraw, which
  leaves scaling to the browser, differs from them only at pixels an edge
  crosses, and each run checks that this would catch the same row blurred or
  moved by a pixel
  ([conversion-clarity.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/conversion-clarity.e2e.ts)).
  So does a dim H of soft strokes, 42 levels from its ground to its ink,
  enlarged from about 2.4 to 7.7 times, and the surface shows at most three
  document pixels at each edge in the preview, zoomed in, and once applied. Unit
  tests pin the finer sampling, its alpha weighting, the threshold ramp it
  narrows for large enlargements and for little contrast, and its bounds of a
  million samples and a base layer's sides
  ([pixels.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/ink/pixels.test.ts)).
  At every position of the slider, no pixel of a synthetic picture gains ink as
  it moves away from the ink, and no edge is softer than the contrast there
  alone would make it
  ([threshold-ramp.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/ink/threshold-ramp.test.ts)).
  Preparing a picture region for repeated slider changes gives the same
  positions, bounds, and alpha as recounting tones on each change, including
  finer samples and pictures with transparency. With only pen strokes, Apply
  keeps the original base and strokes without reading back the base pixels. A
  square cropped close, covering four fifths of an opaque picture, starts with
  the square as the ink, dark on light and light on dark
  ([make-ink.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/make-ink.e2e.ts)).
  Unit tests pin the start by the edges of the part shown: for the pictures of
  [#535](https://github.com/viell-dev/slop-inkline/issues/535), margins of a
  pixel and wide ones, symbols that reach the edges, and dim screenshots with
  and without a bright label. They also pin the smaller part as the ink where
  the edges are mixed, and pictures with transparency starting by their opaque
  pixels, not the edges
  ([pixels.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/ink/pixels.test.ts)).
- In Obsidian, **Make ink** over an eraser stroke drawn first, over nothing,
  previews and makes the picture's square whole, an eraser stroke drawn after it
  erases it until undone, and the saved symbol holds the square alone, with no
  strokes. Made over a pen, an eraser through the pen and the ink, and a pen and
  an eraser after them that miss the ink, the ink keeps the last two as strokes
  and draws the rest into its base layer, on whole pixels, within two levels of
  the preview, the first pen still cut where the eraser ran; with no eraser
  through it, it goes under the strokes as they are
  ([make-ink.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/make-ink.e2e.ts),
  [#744](https://github.com/viell-dev/slop-inkline/issues/744)). Unit tests pin
  that a base layer previewed over the strokes is drawn after them
  ([render.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/ink/render.test.ts)).
- In both editors, clicking or tabbing into **Size** selects its width for
  replacement, a click while it has focus places the caret, and Enter applies
  the width and returns focus to the drawing so the next tool key works. A width
  typed in **Size** goes to the nearest on the scale, the larger of two as near,
  and one beyond the scale to its end; text that is not a number, and Esc, put
  the width back without closing the editor, and the editor's keys type in the
  field while it has the focus. The list beside it holds the scale's widths with
  the current one checked, and works from the pointer and the keyboard, and the
  slider steps along the scale. With **Shared brush size** on, a width set in
  one tool is every tool's, and turned off, each tool keeps its own. An open
  editor keeps the setting it opened with; turned off, the next editor's tools
  start from the shared width, and turned on, the width of the tool used last,
  also with Move or Trace chosen
  ([brush-size.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/brush-size.e2e.ts)).
  Unit tests pin the scale, the nearest width to any number, and that each width
  is recorded exactly, in sixteenths of a drawing pixel
  ([brushes.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/brushes.test.ts)).
  A starting width stored by an earlier version as S, M, L, or XL starts the
  brush at 6, 12, 18, or 24, and stays as it was for going back to it; settings
  that store no size start at the default, 11
  ([settings.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/settings.e2e.ts)).
  The settings file 1.2.0 or 1.3.0 writes when only another setting changes,
  with M saved untouched, keeps 12, and settings either never saved start at 11
  ([settings.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/settings.test.ts)).
- Each brush width, drawn with a mouse and measured in the saved symbol, is as
  wide as its number: 6, 12, 18, and 24, the four sizes before the numbered
  scale, and 8, 10, 13, 15, and 21, typed in the size field. 12 is within 15% of
  the stems of regular text, 18 lies between 1.3 times regular and 1.1 times
  bold, and 24 is at least about as heavy as bold, for the editor's text font
  and, where the host has them, DejaVu Sans and Noto Serif. In a note in reading
  view, in light and dark themes, an inline symbol's strokes of 12 show within
  20% of the text's stems on the screen. Five strokes of 12 a grid spacing apart
  stay separate
  ([pen-weights.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/pen-weights.e2e.ts)).
- A filled polygon, ellipse, and rectangle, read back from the drawing area's
  pixels, have exactly the outer edge of the same shape unfilled across the same
  corners, and everything within it is fully inked; with the eraser, the hole of
  an ellipse or a rectangle reaches exactly as far as the eraser's line does.
  The pen's polygon on its first corner, and its ellipse and rectangle being
  dragged, show exactly what the click or the release leaves, and one Undo takes
  all of it back
  ([fill.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/fill.e2e.ts)).
  Unit tests pin that a filled shape records its fill and the line of the shape
  unfilled as one step, and that a reopened drawing's grid goes by the shape as
  if unfilled
  ([session.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/session.test.ts)).
- With **Fill only** on, a **Rectangle** dragged between grid dots is the same
  ink at every brush width, as it showed while it was dragged, and in the saved
  symbol it ends on the dots to within an eighth of a pixel on every side.
  One-cell squares in a checkerboard meet only at their corners: every pixel
  wholly within a square is inked, and every one wholly within a gap is bare.
  Opened again, the grid lines up with them. With **Toggle erase**, a box is cut
  out to the dots. An ellipse and a polygon about to close show what is kept.
  The pointer is a cross and **Size** is off. A shape with no area shows as a
  thin line, leaves no ink, and says so, on a save in a notice, and Undo brings
  a polygon back. A polygon being placed is kept in the draft and restored, and
  **Next** keeps the switch on
  ([#533](https://github.com/viell-dev/slop-inkline/issues/533))
  ([fill-only.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/fill-only.e2e.ts)).
  Unit tests check each shape, with the pen and the eraser, at every brush
  width: the one fill it is saved as, that an ellipse keeps within a fraction of
  a pixel of a true one at every size, each step of placing and ending, and that
  switching it while a shape is placed changes the whole shape
  ([fill-only.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/fill-only.test.ts)).
- An unfilled circle from **Ellipse** one and a half brush widths across, at
  widths 6, 11, and 24, and one of 90 drawing pixels at 24, each leave a hole in
  the saved symbol within 0.6 of a pixel of the box less the brush's width, both
  ways ([#527](https://github.com/viell-dev/slop-inkline/issues/527))
  ([ellipse.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/ellipse.e2e.ts)).
  Unit tests check, at every brush width, that an ellipse's line lies within
  about a sixth of a pixel of half the brush to each side of the ellipse, for
  rings from a pixel wider than the brush; that no corner of a flat one reaches
  more than two thirds of a pixel past its edge; that, as a box's shorter side
  grows, its ellipse changes from a smooth stroke to a polygon at one size,
  where the edges the drag leaves still move less than 3.25 pixels, and less
  than half a pixel at any size after; and that those edges move less than 2.5
  pixels at each step of a slanted drag that changes a flat ellipse back and
  forth, once its box is wider than the brush both ways. In a narrower box no
  test bounds how far such a drag moves them
  ([ellipse.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/ellipse.test.ts)).
- A **Rectangle** dragged from one grid dot to another, as a line and filled,
  shows while it is dragged exactly what letting go keeps, and one Undo takes
  back the whole shape. In the saved symbol its ink ends within a tenth of a
  pixel of half the brush past the dots on every side, with all four corners
  sharp, and the line alone leaves a hole of the box less the brush's width.
  Shift makes a square from the dot pressed, as wide as the box's longer side,
  and a drag along a row leaves a line with square ends, as it shows
  ([#550](https://github.com/viell-dev/slop-inkline/issues/550))
  ([rectangle.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/rectangle.e2e.ts)).
  Unit tests check those edges and corners at every brush width, for boxes down
  to no width and no height
  ([rectangle.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/rectangle.test.ts));
  and that a rectangle, drawn or erased, filled or not, with Shift and with
  Snap, is saved as it showed, as the same stroke as a polygon closed through
  its corners, and lines the grid up again when its ink is opened
  ([session.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/session.test.ts)).
- A polygon's corner, at nine turns from 25° to 165° and with each of the brush
  widths 6, 12, 18, and 24, drawn as saving draws it and as the editor shows it
  enlarged, has every pixel that lies wholly inside its shape fully inked: no
  seam shows where the parts its line is drawn in meet, beside where its sides'
  inner edges cross excepted
  ([#422](https://github.com/viell-dev/slop-inkline/issues/422))
  ([polygon.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/polygon.e2e.ts)).
  Unit tests pin that the outlines the renderer fills wind round every point as
  often as the pieces the format defines cover it, share no edge, and add no
  corner, on corners on one line too
  ([outline.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/ink/outline.test.ts)).
- With the widest brush, a polygon takes sides 8 pixels of the screen long, and
  two clicks 3 pixels apart end it, as a double-click of a hand that moves, with
  the drawing area at its smallest and largest, with Zoom and without; a click
  within the brush's circle of its first corner still closes it
  ([#542](https://github.com/viell-dev/slop-inkline/issues/542))
  ([polygon.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/polygon.e2e.ts)).
  A path does the same in the view an editor opens with
  ([path.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/path.e2e.ts)).
  Unit tests pin it at every brush width, that the polygon shown is the one a
  click there leaves, and that a click near both the first and the last corner
  goes by the nearer
  ([session.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/session.test.ts)).
- A polygon being placed is in the draft as the open shape its corners make, as
  Save would make it; Esc drops it, and Undo brings it back, kept in the draft
  again; Clear drops it with the drawing, and one Undo brings back both
  ([#501](https://github.com/viell-dev/slop-inkline/issues/501)); and the close
  button leaves it as it is and asks about it as unsaved work, where **Keep
  drawing** goes back to it
  ([#489](https://github.com/viell-dev/slop-inkline/issues/489)), by its button
  or Esc, and Enter then ends it, as the drawing area has the focus again
  ([#528](https://github.com/viell-dev/slop-inkline/issues/528))
  ([polygon.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/polygon.e2e.ts)).
- A path placed with the mouse and the keys, of corners clicked and smooth
  points dragged out, on the grid with Snap and off it, is saved as strokes
  without a kind through points along its curve no more than a pixel apart, from
  its first point to its last exactly, one for each part between two corners, so
  that a curve through smooth points is one stroke. Its saved pixels show ink
  along the curve and none on the straight line between its ends, and at a
  corner, ink round outside it and sharp inside it, as the brush leaves a
  corner, matching a redraw of its record; at the thinnest, middle, and thickest
  brushes, the ink around a corner covers what lies within half the brush of the
  lines meeting there, and nothing further, to within a quarter of a pixel
  ([#643](https://github.com/viell-dev/slop-inkline/issues/643))
  ([session.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/session.test.ts)).
  While it is placed, the next curve follows the pointer after a drag as after a
  click, and pointing at the first point shows the filled shape a click there
  makes; Undo takes back a point and a drag, and a point and a handle's end
  dragged move the curve. Enter or a click on the last point ends it, and a
  click on its first point closes it, filled with **Toggle fill**, and it is not
  ink yet: no curve follows the pointer, its controls stay, and the status line
  says how to finish it, again at a press beside it, which places and draws
  nothing. A click on its first or last point then closes or ends nothing, a
  point dragged moves it, a closed one's too, and Undo takes back the drag and
  then the ending, back to placing. Placed or waiting, the draft holds it as the
  stroke it becomes, as adjusted, so that a restart of Obsidian brings it back
  as ink, and so does turning Inkline off. Esc drops it, once while held down,
  which leaves the editor open with no question over it, and Undo brings it back
  as it was, waiting or not; Clear drops it with the drawing, and one Undo
  brings back both, the path waiting as it was, with its own steps
  ([#501](https://github.com/viell-dev/slop-inkline/issues/501)); the close
  button and a click outside the editor leave it as it is and ask about it as
  unsaved work, where **Keep drawing** goes back to it and says how to finish or
  drop it, with the focus on the drawing area, so that Enter does as it says
  ([#528](https://github.com/viell-dev/slop-inkline/issues/528)), and **Save**
  makes it ink and saves. Enter again, **Finish path**, another shape, Mod+S,
  and **Next** make it ink, **Next** keeping Path on and a closed path saved
  closed. Afterwards one Undo takes back all of it. The eraser's path takes away
  the ink along its curve, Flat ends cuts an end Snap put on a row, and the
  symbol reopened holds the same strokes, with nothing left to place
  ([path.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/path.e2e.ts)).
  **Zoom** pressed while a path's handle is dragged waits for its release, and
  the path saves the points it would without Zoom
  ([zoom.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/zoom.e2e.ts)).
  Unit tests pin the curve's points, their spacing, how near the corners of the
  saved stroke's outline keep to a quarter circle at every brush size, and each
  step of placing, from a press and a drag to a click on a point, what the
  pointer shows after a drag, which point a press takes where points lie on one
  another, how near a press must be, Snap on the grid, ending and closing, what
  a press, a click, and a drag do once it has, Undo, what makes it ink, a save
  moving the drawing, the ink a draft keeps of it and of a polygon being placed,
  which is what ending it commits, what Undo brings back after Esc and after
  Clear, with the drawing, and what forgets it, and a cancelled press, which
  takes back only what it did
  ([path.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/path.test.ts),
  [session.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/session.test.ts)),
  and that the draft kept as it waits is restored as that ink
  ([keeping.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/keeping.test.ts)).
- **Shift** keeps a drag straight or regular, and **Snap** puts what is placed
  on the grid, with the grid shown and hidden. Drawn with Snap on, a freehand
  stroke starts and ends on grid points and keeps its way between; Shift draws a
  straight line, from grid point to grid point with Snap on and between any
  points with it off; and the end goes where Snap says whether Shift goes up or
  down just before the button. A stroke drawn in straight parts, an L with a
  little freehand at its corner, is saved as a stroke for each part, each from
  where the one before ends, which one Undo takes back and Redo brings back
  together, and its saved pixels show ink round outside the corner and sharp
  inside it, matching a redraw of its record
  ([drawing.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/drawing.e2e.ts));
  at the thinnest, middle, and thickest brushes, the ink around a corner between
  two straight parts covers what lies within half the brush of the lines meeting
  there, and nothing further, to within a quarter of a pixel; Flat ends cuts
  only the whole stroke's two ends; an eraser's sweep stays one stroke; and a
  turn drawn freehand stays in one stroke
  ([#647](https://github.com/viell-dev/slop-inkline/issues/647))
  ([session.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/session.test.ts)).
  A polygon's corners go on the grid as Snap is at each click, its next side
  follows Snap turned on or off with the pointer still, and Shift changes
  neither. An ellipse's corners go on the grid with Snap, and Shift makes a
  circle with Snap on and off. With the grid hidden, Snap's button is
  unavailable and S says why; hiding the grid pauses Snap, and showing it again
  brings it back
  ([snap.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/snap.e2e.ts)).
  With **Move**, a drag, its four arrows, and the arrow keys go by whole grid
  cells with Snap on and the grid shown, and by pixels with Snap off or the grid
  hidden, both ways and with Shift as without; moved by cells that are not whole
  pixels, or by pixels with Snap off, dragged or a step at a time, the drawing
  leaves the grid's dots where they show, in both views and through a save, and
  Snap then places points on the grid where it stayed; an ink moved with Snap
  off and opened again has its grid lined up with the most ends Snap placed
  ([move-drawing.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/move-drawing.e2e.ts));
  in both editors, the arrow keys move the drawing all four ways with Move
  chosen, and with another tool leave left and right to the view
  ([shortcuts.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/shortcuts.e2e.ts),
  [#658](https://github.com/viell-dev/slop-inkline/issues/658)). **Move
  picture**, dragged, with its arrows, and with the arrow keys, goes by whole
  grid cells and by pixels the same way, with Shift as without, in both editors,
  and its row of arrows shows below Trace's without widening the controls
  ([tracing.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/tracing.e2e.ts)),
  and **Next** keeps Snap
  ([next-symbol.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/next-symbol.e2e.ts)).
  Unit tests check where each tool places points with Snap on and off and with
  Shift; that a straight part, an ellipse, a rectangle, and a path's next point
  or a handle being dragged show, as Snap is turned on or off with the pointer
  still, what letting go there leaves; that a circle on a font's uneven grid is
  as wide as its box's longer side; that Move's drag and arrows go by cells
  while snapping, in Zoom the finer grid's, across by exactly whole cells, so
  that the columns go with the drawing onto columns, for every Grid size and in
  both views, and by whole pixels with Snap off, which leaves the columns where
  they are, through a save too, and only while Snap is off as it changes during
  the drag or between steps; that a step leaves what a drag as far leaves; and
  when Snap's button is on and available
  ([session.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/session.test.ts),
  [control-table.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/control-table.test.ts));
  and that Move picture's drag and arrows go by whole cells while snapping and
  by whole pixels otherwise
  ([picture.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/picture.test.ts),
  [picture-placement.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/picture-placement.test.ts)).
- A view that adds each stroke to what it has drawn and measured shows what a
  new view does, pixel for pixel on the surface and in the preview, at full size
  and at 16 px, and the image's ends are exactly those of a full measurement,
  and within a pixel of what a save crops to
  ([#159](https://github.com/viell-dev/slop-inkline/issues/159)). A seeded run
  checks this after every frame, through strokes of each shape and tool, flat
  ends, paths, undo, redo, clearing, moving the drawing, saving, restoring, base
  layers, panning and zooming, on drawings wider than a tile and with strokes
  across a tile's edge. The preview in text also stays as it is as a stroke
  starts
  ([long-drawing.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/long-drawing.e2e.ts)).

- The eraser, drawn freehand along, across, and through a filled ellipse's edge,
  back on itself, and round a loop, with Zoom off and on, takes away exactly
  what its brush sweeps. In every frame read back from the drawing area while
  the pointer moves, the area shown is a redraw of the points reported so far,
  to within 2 of 255 in every pixel; no pixel more than a pixel inside where the
  brush had been gets back 64 of 255 or more of its ink; and more than a pixel
  outside the brush's circle no pixel gets back 128 or more. The release, and a
  redraw of the strokes the editor keeps, change no pixel by more than 2 of 255;
  and of the ink there was, none (128 of 255 or more) is left more than a pixel
  inside the brush's sweep, and none taken (below 128) more than a pixel outside
  it. The ink in the middle of the loop stays
  ([eraser-sweep.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/eraser-sweep.e2e.ts),
  [#341](https://github.com/viell-dev/slop-inkline/issues/341)). The same check
  fails on every case with the eraser as 1.0.1 saves it. Unit tests compare the
  area with the brush's exact sweep along straight lines, sharp turns, turns
  straight back, zigzags, a mouse's whole-pixel steps, a figure eight, random
  walks, and a loop round an island, check that it never takes back what it
  swept as points come, and never goes out and back along itself
  ([sweep.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/sweep.test.ts)).
  Others check that a seeded run of strokes keeps whole units; that an eraser
  stroke drawn freehand is a fill from its first point on, never cut, unless it
  starts with Flat ends and Snap both on, when it is shown and saved as the
  pen's stroke through the same drag, as 1.0.1's eraser's was; and that a
  drawing saved by 1.0.0 opens on the grid 1.0.1 guesses for it
  ([session.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/session.test.ts)).
  The eraser's area shown is the one that letting go, or **Next**, or a lost
  capture saves, whatever the release says of Shift, as of a key the editor
  missed: in seeded drags whose Shift and Snap change between moves, in a test
  for each of Shift, Snap, a grid laid out anew, and Flat ends changing with the
  pointer still (the same file), and in Obsidian for Snap turned on and the grid
  shown with the pointer still, where the release changes no pixel by more than
  2 of 255
  ([flat-ends.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/flat-ends.e2e.ts)).

### Drawing is never lost

- The close question, saving from it, a failed save that keeps the editor open,
  strokes drawn while a save runs, and a stroke still being drawn when saving
  ([saving.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/saving.e2e.ts)).
- A new symbol whose note was deleted saved by Mod+S, Save, **Next**, and the
  close question, with a notice that it was not inserted, and saved again
  without it; one whose note was deleted after it went in saved and renamed,
  with **Next** starting no other; a note put at the deleted one's path, while a
  restored save read it or as the embed was written, left as it was; a new
  symbol with nothing drawn, or only the eraser's strokes, not saved by any of
  them, nor by clicks on **Next** that reach the next editor, while a symbol
  with a file saves when cleared
  ([note-insertion.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/note-insertion.e2e.ts)
  for the deleted notes, and
  [saving.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/saving.e2e.ts)
  and
  [next-symbol.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/next-symbol.e2e.ts)
  for nothing drawn).
- Drafts: kept when Inkline is disabled, through a restart while a save writes
  the file, when the storage refuses one, offered to one editor at a time, and a
  first save that an interruption cut short finished from its draft
  ([drafts.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/drafts.e2e.ts),
  [interrupted-saves.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/interrupted-saves.e2e.ts),
  and
  [drafts.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/drafts.test.ts)).
  Where notes use the file that such a first save made more than once, a changed
  drawing asking before it changes everywhere, with **Save**, **Next**, and
  **Save** in the question before closing, and **Keep editing** leaving the file
  and the note as they were and keeping the draft; no question for a file used
  once or not at all, for one that holds the drawing already, or for one that
  changed, which is left as it is while the save makes another, and asks about
  that one afresh; nothing taken over while the name typed is refused; the
  question asked by what the file holds after such a save fails; and a stroke
  drawn while **Save** waited, which a change to the file starts again, asked
  about too
  ([interrupted-saves.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/interrupted-saves.e2e.ts),
  [draft-recovery.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/draft-recovery.e2e.ts),
  [create.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/create.e2e.ts),
  and
  [keeping.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/keeping.test.ts)).
  With Inkline disabled while Obsidian moves the file or asks about links, the
  draft kept for the file's new name once the save ends, and dropped without a
  question when the symbol opens holding all it holds; a stroke drawn during the
  save offered back, kept as long as it would have been; the draft kept, on its
  own base layer, and offered when the file changed meanwhile or after,
  elsewhere or by Inkline enabled again, and restored with its strokes and
  picture; and a draft that Inkline, enabled again meanwhile, restored or
  dropped as expired, and one that expired, never brought back
  ([rename-while-disabled.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/rename-while-disabled.e2e.ts)).
  A draft that would restore nothing its file lacks dropped, and one that
  differs in any stroke, its picture or its place, its name, or text typed,
  offered, as is a new symbol's always; and what the question offering it says:
  when it was kept, that the symbol was saved again since, that only its
  readings or translations changed while text was typed, and that its base layer
  cannot be read, each only when so
  ([drafts.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/drafts.test.ts)).
  The question says that the strokes may not line up only for a draft that takes
  its base layer from the file, and for any other, such as one kept while a save
  wrote the file and offered after a restart, that restoring puts its drawing in
  place of the saved one
  ([drafts.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/drafts.test.ts)
  and
  [drafts.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/drafts.e2e.ts)).
  A draft whose strokes and own picture the file holds moved sideways by whole
  pixels, as a save moves them, dropped by the editor and left out of the list
  of drafts, as is one kept as such a save began, after a restart once that save
  wrote the file; one whose drawing moved sideways with Snap off, its grid apart
  from the ends Snap put on it, offered back and gone on with by the editor,
  with that grid and where Snap puts the next point, and left out of the list
  ([drafts.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/drafts.test.ts),
  [keeping.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/keeping.test.ts),
  [recovery.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/recovery.test.ts),
  [drafts.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/drafts.e2e.ts),
  and
  [draft-recovery.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/draft-recovery.e2e.ts)).
- A symbol whose file was cut short after its draft was kept does not open, and
  its notice says the draft is kept; a new symbol given its name, once the file
  is deleted, and moved into its folder, offers the draft, which brings back its
  strokes but not the file's own base layer. A symbol renamed while Inkline is
  off offers its draft once renamed back, and not before
  ([opening-symbols.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/opening-symbols.e2e.ts)
  and
  [drafts.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/drafts.e2e.ts)).
- A draft whose symbol's file does not open offered, as the symbol is opened, as
  a new symbol, whose first save makes a new file beside that one, inserted
  nowhere, and leaves that file as it is; a draft whose file was deleted listed
  by **Inkline: Recover drafts**, with a picture of it, and saved at that file's
  path, which the notes embedding it show again; Not now keeping a draft, and
  Discard dropping it; the draft of an open editor, and a draft of a later
  layout, not listed, and the later one left as it is; a symbol's drafts whose
  file opens listed, and the one chosen of two offered as its symbol opens, the
  other kept; one whose file goes while the list is open asked about as a new
  symbol; one whose file a newer Inkline saved listed and kept; a new symbol's
  draft whose note was deleted, and one whose note is there, listed and saved
  where new symbols go, inserted nowhere, the note left as it was; the list
  saying, and staying open, when it has nothing to list; one whose first save
  made a file written over that file while it holds what that save wrote, kept
  for that file before the save writes, so that a crash as the write ends leaves
  a draft that the file offers, and restoring it there makes no second file, and
  saved beside it, leaving it as it is, once it changed, and followed when it is
  renamed while the draft is open; the draft opened staying the old symbol's,
  its file's base layer and fingerprints included, until the first save has made
  a file, through Inkline's unloading before it and during it, so that restoring
  it on that file brings the base layer back, through a first save refused
  because another symbol came to the name typed as it was saved, or cut short,
  and at each point a crash could stop that save at, as a later load reads it,
  so that no symbol that came to the name typed offers it, and then kept for the
  file made as soon as it is made, or for one an earlier save left as soon as a
  save takes it over; the editor saying, while that save waits for Obsidian, to
  recover it from the list; a base layer the draft kept itself coming back, and
  one that cannot be decoded said so, with the strokes, and kept until a save;
  an editor that overtook the draft as its base layer was read saying so, and
  its save making a file of its own, leaving the first save's file as it was;
  the list and the question closing as Inkline unloads, and doing nothing after;
  a notice in place of the question when another window opened as the symbol was
  read; pictures no larger than their rows need; and which drafts are listed, a
  symbol's draft that would bring back nothing its file lacks left out, the
  draft chosen offered first, the name a new symbol starts with, and what the
  list, the question, and the name field say
  ([draft-recovery.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/draft-recovery.e2e.ts),
  [recovery.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/recovery.test.ts),
  [keeping.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/keeping.test.ts),
  and
  [drafts.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/drafts.test.ts)).
- A draft's base layer dropped from storage as soon as the draft that replaces
  it is kept, and never before: kept when storage refuses the replacement, and
  while another draft names it, a held one, a restored one, or another editor's;
  and stored once when a stroke keeps a draft while it is being stored ahead of
  a save. With room for two pictures in Obsidian's own local storage, a draft is
  kept through copy after copy
  ([base-memory.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/base-memory.e2e.ts)
  and
  [drafts.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/drafts.test.ts)).
- A draft that a newer version kept, in a layout this version cannot read, kept
  as it is, with every base layer it names, through opening its symbol, which
  says that it is kept and offers nothing, this version's own draft for the
  symbol and its save, a rename, and storage refusing this version's drafts, and
  dropped only once its lifetime ends; and a draft as 0.9.2 to 1.0.0 stored it
  offered back
  ([drafts.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/drafts.e2e.ts)
  and
  [drafts.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/drafts.test.ts)).
- A decoded base layer kept while Undo or Redo can reach it, and shown again by
  them, and let go after a new change past an Undo, by a copy or a stroke, and
  once it is further back than Undo goes
  ([base-memory.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/base-memory.e2e.ts)).
- A file changed on disk while the editor is open: taken in, asked about,
  reloaded with the drawing one undo away, never saved over when it cannot be
  read, and saved again where it was if deleted
  ([file-changes.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/file-changes.e2e.ts)
  and
  [disk.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/disk.test.ts)).
  A full editor closed as its ink or its folder is deleted, behind another tab,
  pinned, in a split, in a popout window, and not shown since startup, and not
  opened again at the next; what is unsaved kept as a draft first, with the base
  layer the file held, and recovered; kept open for a file that comes back, an
  ink renamed or moved, a save that makes the file again, and a draft that
  storage refuses; and a file reported while the last look before closing runs
  looked at again first
  ([page-editor.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/page-editor.e2e.ts)
  and
  [keeping.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/keeping.test.ts)).
  The orders such a change meets a save in: one reported while a save runs read
  again once it ends, a read that a save overtook set aside, and what a write
  cut short left written over by the next save. While the file holds another
  drawing than the one last opened, reloaded, or saved, as after a change not
  taken in, one that **Keep mine** replaces, a file that came back different, or
  a write cut short, the draft keeping its own base layer
  ([keeping.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/keeping.test.ts)).
- A change to a symbol's text alone told from a change to its drawing, byte for
  byte: taken in without a question, by the library's save or a change on disk,
  with unsaved strokes, Undo, and a draft's lining up left alone, and on top of
  a change **Keep mine** replaces, or once the question about another change is
  answered or dismissed; found as a save starts, which goes on, through **Next**
  too, keeping the field it did not change; and text typed in a field the file
  changed kept, with what saving replaces shown, and a save that finds that
  first writing nothing
  ([symbol-text-on-disk.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/symbol-text-on-disk.e2e.ts),
  [text.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/format/text.test.ts),
  [disk.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/disk.test.ts),
  and
  [keeping.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/keeping.test.ts)).
- A new ink from **Create new ink** that is never saved: its closed tab's
  drawing kept as a draft, listed by **Recover drafts** as started in no note,
  offered back by the next new ink and saved from there; its tab opened again at
  startup going on with its draft without asking, and as its ink's once saved;
  two such tabs started in one place each going on with its own drawing at
  startup, in either order, and a blank one opened first leaving the other's
  draft alone, which a new ink started afresh is not offered either while a tab
  not loaded yet goes on with it; its drawing kept through a move to a popout
  window; and once saved, a changed drawing of it that notes use more than once
  asking before it changes everywhere, writing nothing until the answer
  ([create.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/create.e2e.ts),
  [keeping.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/keeping.test.ts),
  and
  [recovery.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/recovery.test.ts)).

### Text it was not asked to change stays as it was

- The link scanner, which reads links as Obsidian does, with a randomized test
  that an insertion never lands inside a link and moves nothing outside one
  ([links.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/notes/links.test.ts)
  and
  [insertion.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/notes/insertion.test.ts)).
- In Obsidian: a symbol goes after a link, an embed, or an address the cursor
  was in; into the note it was started in, through its live editor or its file;
  and found again after the text moved
  ([note-insertion.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/note-insertion.e2e.ts)).
  Type to insert lists nothing in code or front matter, and the links it writes
  lead back to their symbols, from a note in a folder too, as paths from there
  when Obsidian writes relative Markdown links
  ([suggest.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/suggest.e2e.ts)).
  A new ink drawn from its offer takes the place of the trigger and the name
  only while the note is unchanged, so that a copy of them elsewhere is never
  deleted, its name is refused at the first save once an ink in any folder has
  it, and closing the editor without saving leaves them as typed
  ([new-ink-offer.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/new-ink-offer.e2e.ts),
  [insertion.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/notes/insertion.test.ts),
  [links.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/notes/links.test.ts),
  [symbol-paths.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/symbol-paths.test.ts),
  and
  [names.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/names.test.ts)).
  What it counts as code is checked in unit tests against a set of synthetic
  notes, each as Obsidian renders it, which a test in Obsidian checks, and
  against CommonMark for every short note of a set of lines on which the two
  agree
  ([code-cases.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/support/code-cases.ts),
  [code.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/notes/code.test.ts),
  and
  [suggest.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/suggest.e2e.ts)).
- The cursor lands after a symbol from every route that inserts one, and typing
  goes on there: Save, Mod+S, a run from Next, both lists, and the library, past
  a link or an address, after the note's changes moved the place or took it
  away, in the pane the symbol started in or the one that took it, and through a
  rename, however Obsidian's question is answered. The same holds in a table
  cell in Live Preview, with real keys, including when a change on disk takes
  the cell's editor away, and when a key comes straight after **Insert existing
  ink**'s choice, before the cell would have taken the symbol, which is then
  saved at once and reaches a second pane on the note from the file. An ink from
  the library stays in the cell when another cell opens straight after the
  click, before the cell would have taken it. A selection's text stays, one undo
  takes the symbol back, and a discarded last drawing leaves the cursor after
  the run. A key, a shortcut Obsidian handles, a click, a paste, a cut, an input
  method's text, or a drop in the note straight after the editor closes keeps
  its place, with whatever the close might leave to a timer held as a busy
  machine delays it. Typing goes on after the symbol when the page is kept busy
  for 300 ms as the editor closes. In a table cell after a change on disk took
  its editor away, a key keeps its letter and a shortcut its cursor. A note in
  Reading view or closed takes the symbol through its file, whose line endings
  stay as they are while the place is found from either kind, in both
  directions, and **Insert existing ink** places a symbol as the other routes
  do. A rename while the note holds unsaved text writes the new name once and
  keeps the text, however Obsidian's question is answered, in a plain note, two
  panes, a table cell, a closed note, and Reading view, with the cursor and the
  place of a run from Next surviving a reload, and with the text arriving during
  the question or an editor's own save falling due in it. Every rename, by Save,
  the library, or an existing symbol's editor, saves the open notes first, and
  is refused with nothing changed if one cannot be saved. A reload held past the
  editor's own save loses no text, and running out of time writes nothing
  ([cursor-placement.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/cursor-placement.e2e.ts),
  [table-cells.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/table-cells.e2e.ts),
  [line-endings.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/line-endings.e2e.ts),
  [unsaved-text-renames.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/unsaved-text-renames.e2e.ts),
  [library-renaming.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/library-renaming.e2e.ts),
  [renaming.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/renaming.e2e.ts),
  and
  [insertion.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/notes/insertion.test.ts)).
- Once Inkline is turned off, nothing it started acts: **Insert existing ink**
  closes, and a choice that still reaches it inserts nothing, while a new one
  inserts once Inkline is on again; **Edit ink** in a menu left open does not
  even read the symbol; a library rename or change of readings still waiting
  writes nothing, and says so, and the rename saves no open note; a rename
  waiting for Obsidian's index or another rename, in the library or an editor,
  stops at once, while one turned off during Obsidian's question about links
  finishes, with a new symbol's embed following it to the new name; and a layout
  callback that comes late, or turning Inkline off while it reads its settings,
  leaves no tagged symbols, display settings, menus, or commands behind, and the
  next load has them all
  ([plugin.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/plugin.e2e.ts),
  [library-details.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/library-details.e2e.ts)
  for the change of readings, and
  [rename-races.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/rename-races.e2e.ts),
  [renaming.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/renaming.e2e.ts),
  and
  [renames.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/renames.test.ts)
  for the renames).
- Names and renames: what a file name cannot hold, names a folder already has,
  numbers a note still links to, read as Obsidian resolves links, renames that
  fail, names given elsewhere during saving or hashing, and the reported outcome
  when an external rename follows a successful native rename. A rename refused
  for a symbol renamed elsewhere while its drawing was written reads no open
  note first
  ([names.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/names.test.ts),
  [symbol-paths.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/symbol-paths.test.ts),
  [renames.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/renames.test.ts),
  [naming.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/naming.e2e.ts),
  [renaming.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/renaming.e2e.ts),
  and
  [rename-races.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/rename-races.e2e.ts)).
- Keyboard focus before the editor's first animation frame, and intentional
  name-field typing across that frame
  ([drawing.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/drawing.e2e.ts)).
- Edit ink only where the cursor or the pointer is on a symbol, in every entry
  point
  ([entry.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/entry.e2e.ts)).
- A right-click on a symbol offers Edit ink, once, and opens that symbol, in
  callouts and tables in Live Preview, in canvas cards focused or not, in a note
  on a canvas, in several selected cards, in a popout window, and in a text
  card's own editor, where the command works too; the block's own menu keeps its
  items and works, on the symbol and off it; a card over a symbol adds nothing;
  and if the canvas's sheet over a card is renamed, its menu stays as it is
  ([symbol-menus.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/symbol-menus.e2e.ts)).
- A double-click on a symbol opens that symbol in the editor, once and without
  Obsidian's image viewer, in Live Preview, a table in it, a callout in it, a
  popout window, a canvas card that is not focused, instead of the card's text,
  a note on a canvas, and a text card's own editor. The first click still puts
  the cursor at the embed. In a callout it still shows the callout as its text,
  and the second click, whatever it lands on, changes nothing more: in the
  callout's text, its title, and a callout or a table inside it. Two clicks
  apart and a second press that drags away open nothing there, and a triple
  click does what it does elsewhere. A double-click on a picture, on words, on a
  callout's title, or beside a symbol on a card opens no editor, and once
  Inkline is off nothing answers one, and a symbol opens the image viewer as any
  picture does. A double-click also opens a symbol already selected in Live
  Preview, and one in Reading view, an embedded note, a hover preview, and a
  focused card, instead of the card's text. The viewer opens on none: not on a
  click there, with Shift or Ctrl held too, nor on a click on the selected
  symbol in Live Preview or on Space, which leave it selected, while a click and
  Space open it on a photo. Enter still shows the selected symbol's link, a
  click with Shift in Live Preview leaves the selection as on a photo, and one
  with Ctrl leaves the note's selection as it was
  ([double-click.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/double-click.e2e.ts)).
- Ctrl/Cmd+double-click on a symbol in Live Preview, Reading view, and a canvas
  card opens the full editor in a new tab, with the note's tab and its history
  as they were, and brings an editor open on it already forward; on a photo it
  opens nothing. Its first press on a symbol not selected yet leaves the note's
  cursor and focus as they were. Edit ink comes first, with a divider under it,
  in the menus of Reading view, Live Preview's picture, the editor on an embed's
  text, the library, the file explorer, an ink's tab and its More options, and a
  canvas's cards, and last in a callout's and a table's in Live Preview; Edit
  ink in full editor follows it when the default is the quick editor. A click on
  an ink in the file explorer opens the full editor without giving any tab
  another view first and leaves the note's history alone. The explorer, in the
  sidebar, the main area, or a popout window, marks the ink as the open file, as
  a note, while its full editor's tab is active and as the explorer becomes
  active after it, without `file-open` naming it to other listeners, and
  Shift+click and Alt+click select from it as from a note; another listener that
  asks for a tab during the click gets a real one, and an explorer that cannot
  select still opens the full editor; a photo still opens as a picture in the
  note's tab, Ctrl/Cmd+click and the file's Open in new tab still open an ink as
  a picture, and the full editor's tab opens again at startup
  ([open-ink.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/open-ink.e2e.ts)).
- The library lists symbols and their referring notes, filters by name and
  folder, follows file and link changes, and inserts successive symbols without
  replacing selected text or splitting a link
  ([catalog.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/library/catalog.test.ts)
  and
  [library.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/library.e2e.ts)).
- A click in the library lands when the list has something to redraw between its
  press and its release: a new symbol, values the index read, a row a filter
  found above the one pressed, Show more, and a form closing. The redraw follows
  once the press ends, inside the list or out of it, in a popout window too, and
  a press whose release never came stops holding it back at the next move
  ([library.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/library.e2e.ts)).
- A symbol's readings and translations: typed in the editor and saved with a new
  symbol, shown in the fields on opening again while the **Readings and
  translations** button looks the same as with none in both editors, kept
  through later saves and in a draft, and refused over the format's limit;
  changed from the library with every chunk but their own as it was, byte for
  byte, no note touched, on a file with no record, a damaged one, or a list
  Inkline cannot read, which stays; a file that is not a whole PNG left alone; a
  change on disk followed, warned of, or asked about, and never written over
  unseen; a value at the limit, and bidirectional controls kept to their own
  value; a name and a reading that disagree, through a rename; and Copy from
  leaving them behind
  ([symbol-text-editor.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/symbol-text-editor.e2e.ts)
  and
  [symbol-text-library.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/symbol-text-library.e2e.ts)).
- Two saves of one symbol that meet, with each held between its read and its
  write: two from libraries keep both fields, or refuse the later of two to one
  field with what is there; a library's that goes first stops an editor's until
  it asks; and an editor's that goes first has the library's build on it. None
  is lost to a file renamed, or deleted and put back, while a save waits, with
  saves asked for under the old name and the new, and two editors saving a
  deleted file make it once, with the other asking. A change that lands during a
  save is seen by the bytes, not by a date or a size. A program outside Inkline
  that writes after the last read is
  [a limit](./limits.md#a-file-written-at-the-moment-inkline-saves), which this
  does not cover
  ([symbol-writes.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/symbol-writes.test.ts),
  [file-writes.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/file-writes.test.ts),
  and
  [symbol-text-concurrent-saves.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/symbol-text-concurrent-saves.e2e.ts)).
- A symbol deleted, and another file put at its path, through Obsidian while a
  save reads it for the last time, by its file system, as another plugin or a
  sync tool can, or by its vault: Details refuses the save and the new file
  keeps what it holds, and the editor asks about it. So it does when the new
  file lands as the editor makes the deleted one again, a save whose own write
  stops part-way as it makes the file again says why, and a folder that lands as
  it makes the symbol's folder again is saved into. So it does when the new file
  lands just after the save looks at the disk, as the next thing asked of it,
  which Obsidian's own create would write over; a new symbol whose file lands at
  its path just before or just after the look takes the next number, a name
  typed for it is refused, and a file whose name differs only in letter case, as
  on Windows and macOS, which the test stands in for by having the disk's look
  not tell case apart, is named in the editor's message; a folder at the path is
  called one, and a file the vault has not listed yet is not taken for one
  listed in another letter case. A deleted symbol whose folder is there again in
  another letter case is saved in it, and the rest of its folders made there, as
  the same test stands in for; where the disk tells letter case apart, it keeps
  a folder of its own. A file of its name already in that folder is the one at
  its place: written over when it holds what was last saved, and otherwise asked
  about, where **Keep mine** writes over it and **Reload** takes it in. A save
  that makes a symbol's file makes it with one create in the vault, leaves no
  file of its own behind, and saves at once while Inkline's own index reads 300
  symbols, or beside 300 reads asked one after another; a unit test shows, in a
  model of Obsidian's line, that one beside a run of writes leaves a file the
  run makes at its path before the copy, wherever it comes in the run. A save
  whose own write stops part-way, as Obsidian's own file system stands in for a
  full disk, says so: a save that makes the file leaves nothing at its path when
  the write of its own file stops, and leaves what a copy that stopped part-way
  left there, taking that part as its own; a save of a symbol whose file is
  there takes the part as its own; and the next save writes the symbol whole,
  after a second write that stops part-way too, and after a draft kept then is
  restored once Inkline starts again. A file that another program puts at the
  path as the save reads that part stays: the editor asks about it, and a new
  symbol's next save takes the next number; a unit test shows, in the model of
  Obsidian's line, that the next save sees another fingerprint than the part's,
  and writes nothing
  ([#560](https://github.com/viell-dev/slop-inkline/issues/560)). A new symbol
  saved again before Obsidian lists a part its copy left says so and keeps that
  part, which the save after writes whole. A failed copy names the symbol's
  path, not Inkline's own file. Inkline removes, as it starts, a file of its own
  that such a save left, once it is old enough to be no save's still under way.
  A write that lands once the file was replaced says so, and keeps what was
  typed. A save over a file waits for what was asked of the disk during its last
  look, and writes as before once the disk stays busy, or where Obsidian's line
  of disk operations cannot be seen
  ([write-identity.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/write-identity.e2e.ts),
  [symbol-writes.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/symbol-writes.test.ts),
  and
  [file-writes.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/file-writes.test.ts)).
- A write Obsidian does not finish, held back in the host: a save that takes
  less than the wait shows nothing; a save behind it in the library says so
  after the wait, keeps what was typed to copy, and finishes when the write
  does, while Cancel or Esc leaves it and it writes nothing; a form whose own
  write is held closes and says it may still finish; the editor says its strokes
  are in a draft, unless none could be kept, goes on drawing, and gives them
  back after a restart, and says so too while a new symbol's embed waits to be
  written into its note, which it inserts once that ends. However long a write
  takes, no save behind it reads or writes
  ([symbol-text-unfinished-writes.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/symbol-text-unfinished-writes.e2e.ts),
  [note-insertion.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/note-insertion.e2e.ts),
  and
  [file-writes.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/file-writes.test.ts)).
- A rename Obsidian does not finish, with its own move, a note's save, or a
  link's update held back in the host: nothing is said during Obsidian's
  question, however long, or of a slow rename that keeps moving; one held says
  so after the wait, counted from the answer if there was a question, keeps the
  name to copy, and ends with the rename; the message goes if the question opens
  late; Cancel or Esc leave it, a rename not begun is stopped, and one begun
  says that it may still finish, and how it ended; another rename of that symbol
  is refused until then; a failure gives the form back; and the editor does the
  same
  ([library-renaming.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/library-renaming.e2e.ts),
  [renaming.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/renaming.e2e.ts),
  [renames.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/renames.test.ts),
  and
  [file-writes.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/file-writes.test.ts)).
- The wait before a save or a rename is said to wait is five seconds, which each
  load of the plugin starts from. The tests above that wait it out in the host
  shorten it to two seconds on the running plugin, and fail unless the message
  comes sooner than five seconds would let it; a save that takes half of the
  five seconds shows nothing
  ([file-writes.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/file-writes.test.ts),
  [plugin.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/plugin.e2e.ts),
  and
  [symbol-text-unfinished-writes.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/symbol-text-unfinished-writes.e2e.ts)).
- The insert trigger's list, Insert existing ink, Copy from, and the library's
  filter find a symbol by a reading or translation whatever its name, and show
  why; the index follows files as they are made, changed, renamed, moved with
  their folder, and deleted, lets a search work while it reads, and finds what
  just changed before the rest
  ([symbol-text-search.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/symbol-text-search.e2e.ts)).
  All of them search alike: an accent needs no typing, and a mark that makes
  another sound counts, in kana, Indic scripts, Thai, Arabic, Hebrew, and
  Cyrillic
  ([search.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/search.test.ts)),
  and the index goes on past a damaged file and a costly one
  ([text-index.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/text-index.test.ts)).
- The insert trigger's list, Insert existing ink, and Copy from find an ink by
  two or three pieces of what was typed, in any order, in its name and one
  reading or translation, after every other match, and show the letters that
  matched in bold
  ([piece-search.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/piece-search.e2e.ts)).
  The pieces' rules and limits, their ranking, and which letters show bold are
  unit-tested, and so is the time they take: matching 5,000 inks, and texts made
  to cost the most, takes time in line with the text's length
  ([pieces.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/pieces.test.ts)).
- Tab chooses the highlighted ink, or the offer to draw a new one, in the insert
  trigger's list, Insert existing ink, and Copy from, while leaving Shift+Tab
  unchanged and leaving Tab indenting in a note when no list is open, and the
  lists' hint names it ⇥
  ([tab-confirm.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/tab-confirm.e2e.ts)).
- In the insert trigger's list, Insert existing ink, Copy from, and the list of
  drafts, in both themes and at Ink size 50%, 100%, and 200%, the line before
  every row's text is at the same x, to within a pixel, and each picture is as
  tall as a note's line, to half a pixel, and centered in a column at least as
  wide as it is tall and as wide as the widest picture, with no symbol shrunk. A
  draft with no picture, and a symbol whose picture will not load, keep their
  text in the second column. At Ink size 400%, the insert trigger's list and
  Insert existing ink keep their rows in line and do not scroll sideways, and
  the text keeps room beside the widest symbol. Should Obsidian's element around
  the rows change, each row's column is as wide as its own symbol. The name and
  the value found take one line each; a folder takes the longest of its
  shortened forms that fits, measured as laid out, as the list narrows; the top
  folder shows _Top folder_ in italics and another color; and a long name in
  Hebrew is cut off at its end
  ([symbol-list-rows.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/symbol-list-rows.e2e.ts)).
  The list of drafts' picture is as wide as the drawing at that height
  ([draft-recovery.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/draft-recovery.e2e.ts)).
- With Obsidian's interface in Hebrew, which mirrors its layout, each of those
  lists puts a narrow symbol's picture right of its name, and in English left of
  it, in the text color and its stored color. The insert trigger's list, Insert
  existing ink, and Copy from center the picture in its column, with the line at
  the text's right in Hebrew and its left in English. The library's cards put
  the symbol right of the name and the buttons left of it in Hebrew, and the
  other way round in English, with the symbol in its button's middle in both
  colors. In both, the editor's, its Help's, and the settings' English keeps
  each sentence's words and its full stop or ellipsis in English order, the
  preview's symbol stays between its words, and in Hebrew the editor's layout is
  still mirrored and its text on the right
  ([right-to-left.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/right-to-left.e2e.ts)).
  An editor button's tooltip, a symbol's name as its tooltip, and another
  plugin's tooltip keep their closing bracket at the end in Hebrew too. In
  Hebrew, Inkline's notice keeps its full stop at the end, while another
  plugin's English notice still puts it at the start, and in English both keep
  it at the end (the same file).
- In the library, in both themes, each symbol has a card that stays inside the
  sidebar, never scrolling it sideways, at Ink size 50%, 100%, 150%, 195%, 200%,
  300%, and 400%, and in the narrowest sidebar in 20-pixel text. The symbol is
  as tall as in a note, in the middle of a button at least as wide as it is
  tall, which a wide symbol widens and only a card too narrow for it shrinks;
  the name and folder take a line each, and Uses and Details stand one over the
  other beside them, or from 200% side by side under the folder, as the real
  setting switches them at 200%, keeps them through 400%, and switches back at
  195%. So it is in the stored color, and beside a picture that will not load.
  Below 200%, a sidebar too narrow for one line puts Uses and Details side by
  side in a row of their own under the name and folder. The filter and the
  folder menu then take a line each, and share one while the cards keep one
  line, from a sidebar of 300 pixels to one of 200 and in a 160-pixel pane. The
  default sidebar keeps one line from the first frame the library shows, and as
  the library redraws behind another tab. The filters stay put while the cards
  scroll under them, with a shadow once they do. A card stays where it is as
  Uses and Details open and close, by mouse and keyboard. A deep folder's path
  shortens in stages to fit as the card narrows, never more than it must, the
  top folder shows as _Top folder_ in its own style, and a long name, in a
  right-to-left script as well, is cut off at its end. From a card a symbol
  inserts, the filter finds it, Uses opens a note, Details edits its readings
  and translations and renames it, and the card goes with its deleted file
  ([library-cards.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/library-cards.e2e.ts)).
- Renaming on a library card: links follow, PNG bytes stay identical, names in
  other scripts work, errors keep the entered name for retry, a deleted and
  replaced file is refused, and repeated submission starts only one rename
  ([library-renaming.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/library-renaming.e2e.ts)).
- Details on a library card saves a name alone, with links following and the
  file's bytes as they were, readings and translations alone, with no note
  touched, and both with one Save; with nothing changed, Cancel, or Esc, it
  writes and renames nothing. A name another symbol has is refused before
  anything is written. A rename that fails after the readings were written keeps
  them saved and the name to try again, which then renames without writing them
  twice, and so does a symbol renamed elsewhere while they are written, which is
  not renamed again; a rename that something came between says only that they
  are saved. A write that fails, or that finds the file changed, renames
  nothing; a save left while its write waits renames nothing, and one left while
  its rename waits says the readings are saved. With Inkline turned off during
  the write or the rename, a notice says what was and was not done. A name
  nobody changed follows renames made elsewhere, one after another, and never
  renames the file back; a name typed stays through them, and a refused name's
  reason through a change to the file. A rename refused for a symbol renamed
  elsewhere while the readings were written reads no open note first; why the
  fields are closed shows above a refused name's reason, whichever came first;
  and a read begun before a save that found the file changed is set aside, so
  that the card says what the file says now. A change that reaches the file
  during a save that found it changed, other text, the file cut short, or the
  file deleted, is taken in once the save ends, with the focus on the name when
  that closes the fields. Details fits the narrowest sidebar with a long name,
  and the list and Details keep their names for screen readers with no tooltip
  over their empty space. The card's own Details says that its form is open, and
  closes it as Cancel does, by click, Enter, or Esc, dropping what was typed and
  keeping the focus, and only the first click of a double-click opens or closes
  it. A card closed by Esc during a press on its Details keeps its form until
  the press ends, and that form saves nothing; the release, a click on the same
  Details, opens no second form, and nor does another card's Details from the
  keyboard meanwhile. It is unavailable while Cancel is, during a save. A save
  left with it renames nothing, shown with Esc while the write waits, or says
  that the readings are saved, shown with a click while the rename waits; every
  way of leaving ends in the one handler, so each way and each step is shown
  once. Shift+Tab from the name reaches it and then the symbol, past Uses, and
  the card's buttons follow a rename made elsewhere, into another folder. Its
  symbol shows the file's menu, and its fields do not. What each outcome writes,
  renames, and says is also unit-tested
  ([library-details.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/library-details.e2e.ts),
  [library-renaming.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/library-renaming.e2e.ts)
  for a name alone,
  [symbol-text-library.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/symbol-text-library.e2e.ts)
  for readings and translations alone, and
  [details-save.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/library/details-save.test.ts)).
- Measured in both themes, each card's readings and translations, and the notes
  Uses lists, are under a divider 8 px below the card's first line, with no
  space between them, and end 8 px inside the card, where a card with neither
  ends 8 px below its first line; the cards are 8 px apart. They start where the
  first line does, at the size of Details' labels, with their labels and
  **Uses:** in bold and the notes bulleted, and the notes open, in a new tab
  with Ctrl. While one card's Details is open, the other cards' Uses and
  Details, and Show more, are disabled, keep their names for screen readers and
  say why, and leave the focus in the form when clicked, while a symbol still
  inserts; once it closes they work again, with no click kept from meanwhile.
  Details' fields open fitting what they hold, grow a line at a time from two
  lines to eight and shrink back, fit a line that wraps, and keep a height they
  are dragged to, by `field-sizing` on Obsidian 1.15.1 and by script on
  installer 1.5.8, to the same heights. In a library moved to a popout window,
  and from there to another, a field made narrower grows to fit its text as that
  window draws, with nothing asking the main window to draw
  ([#503](https://github.com/viell-dev/slop-inkline/issues/503)). A card in
  Details keeps its first line, with its symbol, Uses and Details, where it was,
  and the form takes the place of what shows under it, under the same divider,
  across the card, with the name's field as wide as the others; the card's Uses
  waits with the others', its Details shows pressed, with Obsidian's focus ring
  when the keyboard reaches it, and its symbol still inserts
  ([library-look.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/library-look.e2e.ts)
  and
  [text-fields.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/text-fields.test.ts)).

### Preferences are kept and apply where they are shown

- Validated defaults and saved values, including invalid data
  ([settings.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/settings.test.ts)).
- The real settings tab, Ink size up to 400% in a note, the lists, and the
  library, immediate trigger changes, drawing defaults after reload, stored-gray
  pixels and explicit sizes, new and existing popouts, ordered writes, write
  failures followed by recovery, and malformed settings
  ([settings.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/settings.e2e.ts)).
- New symbols follow Obsidian's place for attachments, in the vault's top
  folder, the note's own folder, and a folder of its own, with no Ink folder
  set; with one, they go there through **Next**, nested folders are made, a
  folder there in other letter case is used, and a file in the folder's place
  stops the save with the drawing kept, which saves once the file is gone
  ([symbol-folder.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/symbol-folder.e2e.ts)).
  Unit tests refuse folders that leave or hide from the vault or break a name
  ([names.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/vault/names.test.ts)).
- **Create new ink** and its commands for each editor open the editor that
  **Default editor mode** or the command names, save without inserting, and put
  the ink where a new attachment of the active file goes, or of a note in the
  vault's top folder with no file active, in the Ink folder when one is set, and
  in a folder given over that; the **Edit ink** commands for each editor are
  offered only on an embed and open the editor they name
  ([create.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/create.e2e.ts)).
- The ribbon's pencil, named **Create new ink**, opens either editor as
  **Default editor mode** says and never inserts; **New ink** sits with
  Obsidian's New items in a folder's menu in the file explorer, not in a file's,
  and saves in that folder, nested ones too, over the Ink folder and the active
  note; the first save names its folder in a notice. The pencil goes last, under
  Obsidian's own buttons, in a new vault and in a saved layout that does not
  list it, keeps the place and the hiding a layout from 1.3.3 gives it, and
  keeps the place it is dragged to across a restart
  ([create-entries.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/create-entries.e2e.ts)).

### The keyboard reaches everything but drawing

- Each control is labeled, its tooltip shows its key, toggles say whether they
  are on, a switch that does not apply is off and its key says why, and keys
  give way to a text field
  ([buttons.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/buttons.e2e.ts)
  and
  [drawing.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/drawing.e2e.ts)).
  Which buttons are pressed and which are off, for every state of the editor
  they show, is pinned in
  [control-table.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/control-table.test.ts).
  Tooltips and Help name Obsidian's Mod as Ctrl, or Cmd on macOS
  ([buttons.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/buttons.e2e.ts),
  [shortcuts.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/shortcuts.e2e.ts),
  [#673](https://github.com/viell-dev/slop-inkline/issues/673)).
- A sign's key, as + and −, or [ and ], goes by the sign it types alone, with
  Shift, or with Alt Gr as Windows reports it, or none as Linux does, so that a
  Swedish layout's Å and ¨, which Chromium gives the key codes of [ and ], step
  nothing, while + and − typed on other keys do; a letter still goes by its
  key's place, as on a Russian layout
  ([shortcuts.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/shortcuts.e2e.ts),
  [control-table.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/editor/control-table.test.ts)).
- After Esc in the name field, or in the readings or translations, **Keep
  drawing**, by its button or Esc, gives the focus to the drawing area, so that
  the single keys choose tools rather than type in the field
  ([#528](https://github.com/viell-dev/slop-inkline/issues/528))
  ([shortcuts.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/shortcuts.e2e.ts)).
- This site lists every command and every button's key as the code has them
  ([docs.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/docs.test.ts)).

### It stays quick

Each of these asserts a budget beside its correctness checks:

| What                                                                                                                  | Budget           | Where                                                                                                                       |
| --------------------------------------------------------------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Tagging a thousand symbols in a note, the fastest of five runs                                                        | 50 ms            | [render.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/render.e2e.ts)                           |
| Searching 5,000 symbols as each letter of a name, reading, or translation is typed, each query's fastest of three     | 100 ms           | [scale.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/scale.e2e.ts)                             |
| Keeping a draft with a large base layer, after the first                                                              | 50 ms each       | [drafts.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/drafts.e2e.ts)                           |
| Previewing the ink of a 4K screenshot                                                                                 | 300 ms           | [ink.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/ink.e2e.ts)                                 |
| Saving, without waiting for the window to be idle                                                                     | 700 ms each      | [saving.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/saving.e2e.ts)                           |
| The longest task and frame of saving a symbol opened from nearly the largest picture it can be, the shortest of three | 400 ms           | [save-responsiveness.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/save-responsiveness.e2e.ts) |
| The same for a symbol of the most pixels it can have                                                                  | 200 ms           | [save-responsiveness.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/save-responsiveness.e2e.ts) |
| The longest task and frame of opening nearly the largest file a symbol can be, the shortest of three                  | 250 ms           | [open-responsiveness.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/open-responsiveness.e2e.ts) |
| The same for a symbol of the most pixels it can have                                                                  | 300 ms           | [open-responsiveness.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/open-responsiveness.e2e.ts) |
| Adding a pen stroke to 3,000 dots, and a frame of one past the image's end, the fastest of nine                       | 30 ms each       | [long-drawing.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/long-drawing.e2e.ts)               |
| Reading each long line of failed links, against 64 simple passes over the same text in the same run                   | 15 times as long | [links.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/notes/links.test.ts)                          |

A budget alone would not show that a large symbol is read in slices, as a canvas
can put off the work it is given and leave it for a later call. So
[open-responsiveness.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/open-responsiveness.e2e.ts)
also counts the other tasks that run all through a read, compares what it finds
with the plain steps, its pixels with one whole draw, and holds a read up to act
meanwhile: asking again, another window, a change to the file, closing, and
drawing while **Copy from** or **Reload** reads.

The base image check finds undefined row filters even when those rows arrive
later in the decompressed data. In Chromium, both streaming and buffered reads
stop taking input within a few slices of the output limit
([ink-file.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/format/ink-file.test.ts),
[format.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/format.e2e.ts)).

### A release is what was tested

- A release is refused unless the commit's required checks, the end-to-end tests
  in both Obsidian versions included, passed within the last week
  ([publish.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/publish.test.ts)).
- Before publishing, the release's own files are installed in Obsidian, in the
  oldest and the latest version, and must be those files byte for byte, load
  with their version, commands, and styles, and save a symbol
  ([package.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/specs/package.e2e.ts)).
  Direct CI checks the loose build in `dist/`; Docker and release preparation
  check the plugin extracted from the install ZIP.
- The explicit release update check starts from the previous published ZIP,
  draws and saves a preference, then installs the new verified ZIP. It checks
  the drawing bytes, note and preferences survive replacement and reloading,
  that the symbol still shows in the note, that both tools start with the
  configured size, and that a stroke drawn over it and a new symbol save and
  reopen. From a release before 0.9.2 the symbol opens as a picture and says
  why, as the owner decided in
  [#144](https://github.com/viell-dev/slop-inkline/issues/144); from 0.9.2 on it
  must open with its strokes, or the check fails
  ([update.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/manual/update.e2e.ts)).
  It also leaves the old release's editor open with an unsaved stroke: from
  0.9.2 on the draft must come back after the update and save both strokes, and
  from an earlier release it is dropped. This runs separately from ordinary CI
  because it needs both release artifacts; the release PR records its inputs and
  results.
- Installing and updating through BRAT, an optional third-party route, has a
  separate check against the published releases. BRAT's own dialog installs the
  highest release and a chosen one, downloading only the three plugin files, and
  an update from one to the other keeps the drawing, note and preferences. From
  0.9.2 on it keeps the strokes and an open drawing's draft too; from an earlier
  release the symbol opens as a picture and the draft is dropped
  ([brat.e2e.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/e2e/manual/brat.e2e.ts)).
  It needs BRAT's release and GitHub, so it is run by hand and gates no release.
- A publication that fails part way can run again without replacing anything
  published: each failure is run against a fake GitHub
  ([publish.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/publish.test.ts)),
  and against a fake of the GitHub CLI, with the exact commands that publish a
  public release and a pre-release
  ([publish-cli.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/publish-cli.test.ts)).
- From 0.9.4, each release carries a copy of the
  [file format](./file-format.md). Publishing refuses one that is not the tagged
  commit's document byte for byte, or whose name does not give its version and
  revision
  ([publish-cli.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/publish-cli.test.ts)),
  and after publication the workflow compares the downloaded copy with that
  document and verifies its attestation. The document links only to its own
  headings and to full addresses, so that the copy reads on its own
  ([docs.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/docs.test.ts)).
- A public release that cannot be published can be rolled back and resumed: the
  release guide's own commands run in a synthetic repository, and each state
  passes the checks CI runs
  ([rollback.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/rollback.test.ts)).

### What this site and the repository say agrees

- A public release's package and manifest versions agree and it has a matching
  compatibility entry in `versions.json`, a pre-release's version reaches
  neither file, though a build's manifest names it, the manifest names the
  newest public release, `versions.json` lists exactly the public releases the
  changelog records, and each release has its changelog section
  ([release.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/release.test.ts)).
- A new version is higher than every published one in SemVer's order and in
  Obsidian's
  ([version.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/version.test.ts)).
- This site's commands, keys, defaults, Obsidian version, links, and example
  embeds agree with the code, as do the links, Obsidian and Node.js versions,
  command names, and examples of the repository's own documents, and the
  versions its BRAT recipe names
  ([docs.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/docs.test.ts)),
  and which versions deploy, where, and how each is built follows
  [Versions of this site](./versions.md)
  ([docs-source.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/docs-source.test.ts),
  [guides.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/guides.test.ts)).
- Since 1.0.0, none of the home and install pages, the README, and Known limits
  says that Inkline is a pre-release, that every release is one, or that there
  is no release yet, public or of any kind
  ([docs.test.ts](https://github.com/viell-dev/slop-inkline/blob/main/test/unit/docs.test.ts)).

## Checks shown to fail

A check is stronger evidence when it fails on deliberately broken behavior or on
the code before a fix. The pull request that adds or changes a check records
that experiment and its limits. Earlier examples are in the
[verification work linked from #46](https://github.com/viell-dev/slop-inkline/issues/46);
the individual pull requests hold the inputs, results, and review discussion.

## Limits of this evidence

- The end-to-end tests run on Linux only. The unit tests and the build also run
  on Windows; Obsidian on Windows and macOS is not tested.
- Drawing is tested with WebDriver's mouse and synthetic pointer events, not
  with real devices. Drawing tablets and touchscreens are not supported beyond
  drawing as a mouse does.
- Refresh checks outside the symbol editor use Obsidian's `vault.modifyBinary`;
  they do not exercise operating-system file changes through its file watcher.
- Obsidian's mobile apps are not tested, as Inkline does not support them.
- Physical printer output is not checked. Native PDF export is covered on Linux
  with default and explicitly sized embeds of one symbol, and one wider than the
  page; long notes containing many different symbols are not covered by that
  fixture. A note of 128 symbols of eight files is covered for when Obsidian
  prints and what each symbol prints from, and three of them in the printed
  page. Lines along symbols' boxes are measured in Poppler's raster at 110 dots
  per inch only, in Obsidian's default theme; other viewers, and themes with
  print styles of their own, are not checked.
- CI's runners have the DejaVu fonts, and the Docker image DejaVu and Noto; a
  theme's own font is checked through the guides' measurement, not by eye.
- The release workflow checks the install ZIP's exact layout and bytes, extracts
  it with the system archive tool, and tests the extracted plugin in both real
  Obsidian hosts. Windows unit checks also extract a synthetic package with
  PowerShell. After publication, the workflow verifies downloaded checksums and
  attestations, then extracts the published ZIP and compares its files with the
  loose assets. This verifies our manual installation channel. It does not audit
  or endorse third-party installer plugins.
- Memory is checked as whether anything can still reach a decoded base layer
  once garbage is collected, not as how much memory Obsidian or its GPU process
  uses.
- The budgets are wall-clock times. Each leaves room for a slow machine, but
  heavy work beside a run can still exceed one; such a failure is investigated,
  not run again until it passes.
