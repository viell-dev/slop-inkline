# Known limits

<a id="menus-without-edit-symbol"></a>

## In general

- A pen or touchscreen acts like a mouse, without pressure or a pen's eraser
  end.
- With **Flat ends** and **Snap** on, the edge of a curved eraser stroke can
  shift slightly. Turn off **Flat ends** or use a thinner brush
  ([#341](https://github.com/viell-dev/slop-inkline/issues/341)).
- In a Live Preview table cell that ends in a space, the next key after opening
  a dialog can scramble the table. Undo immediately, leave the note, and reopen
  it before editing the table. Use the insert trigger or remove the final space
  before opening the dialog
  ([#441](https://github.com/viell-dev/slop-inkline/issues/441)).
- In Obsidian's menus for a callout or a table in Live Preview, **Edit ink** is
  at the bottom, after the host's other items.
- From Obsidian 1.16, a table row indented further than the table's first line
  still shows as part of the table. Inkline reads such a row as earlier versions
  of Obsidian do. Indented four or more spaces, or by a tab, it counts as code:
  the insert trigger lists nothing there, and the **Edit ink** command finds no
  ink. Indented less, a row with a backtick in a cell can have the trigger list
  inks inside code. Remove the row's indentation.
- Enter on an ink in the file explorer opens the PNG viewer. Use the file's
  **Edit ink** menu item to edit it with the keyboard. Ctrl-click (Cmd-click on
  macOS) and the Explorer menu's **Open in new tab** also open the PNG. The
  editor's mark and selection in the file explorer depend on Obsidian's version.
- Obsidian's image viewer can include inks when opened from another picture.
  Press Esc to return to the note.
- A line can run in a different direction in Live Preview and Reading view if
  its first letter is in an ink's filename. Put a word in the intended direction
  before the embed
  ([#301](https://github.com/viell-dev/slop-inkline/issues/301)).
- In a PDF some viewers show a faint line around an ink at some zoom levels.
  Native PDF export is tested on Linux. Physical printing is unverified
  ([#255](https://github.com/viell-dev/slop-inkline/issues/255)).

## The full editor

- Moving an editor tab to another window keeps the drawing and tools and starts
  a new Undo history.
- The bar above the editor says **Ink**. The tab itself and **Ink name** show
  the ink's name.
- An empty tab can reopen if Obsidian stops before recording the tab's new name
  after its first save. Open the saved ink from the library.
- A draft from a folder's **New ink** keeps its destination when reopened in its
  own tab. **Recover drafts** uses the usual save folder for a never-saved ink.
  You can move the saved file afterward.
- A short window or pane makes the drawing area smaller, and a very short one
  makes the editor scroll. Increase its height or close **Readings and
  translations** for more room. A pane a few hundred pixels wide or less can
  scroll sideways too, as can the quick editor in a window that narrow.

## Shapes

- A filled shape's line extends half a brush width past the shape's sides. Turn
  on [**Fill only**](./drawing.md#fill-a-shape) for ink that ends at the sides
  ([#533](https://github.com/viell-dev/slop-inkline/issues/533)).
- Two shapes drawn or erased with **Fill only** that share a side can leave a
  faint line where they meet, which shows at large sizes. Draw them as one
  shape, or let them overlap.
- Clicking within half a brush width of a polygon's first corner, or a path's
  first point, closes the shape instead of placing another there. Use a thinner
  brush or **Fill only**, or snap the two corners to different grid points
  ([#542](https://github.com/viell-dev/slop-inkline/issues/542)).

## Symbols in a line of text

- Symbols usually align to the baseline within a pixel or two. The exact
  alignment depends on text size, **Ink size**, and page zoom
  ([#261](https://github.com/viell-dev/slop-inkline/issues/261)).
- An ink wider than the space available shrinks to fit. An explicit size in the
  embed can still leave extra room below the baseline. Reduce or remove that
  size to close the gap.
- Inkline leaves space on each side of an ink. If parts of one symbol look like
  neighboring symbols, draw the parts closer. For word spacing, type spaces in
  the note ([#537](https://github.com/viell-dev/slop-inkline/issues/537)).
- A line can break before or after any symbol, even next to another symbol or
  letter with no typed space. A word joiner and no-break spaces don't prevent
  it. In Reading view, `<span style="white-space:nowrap">…</span>` can keep
  embeds together. Live Preview shows the embed text inside that span
  ([#538](https://github.com/viell-dev/slop-inkline/issues/538)).

## Links Obsidian writes

With **Use \[\[Wikilinks\]\]** off, Obsidian writes Markdown links. Inkline
checks the links it inserts and escapes a percent sign or uses the path from the
vault's top folder if the link would otherwise point to the wrong place. When
editing links yourself, check paths containing percent signs or unbalanced
parentheses ([#35](https://github.com/viell-dev/slop-inkline/issues/35)).

## A file written at the moment Inkline saves

Inkline checks a file before replacing it. An external write or replacement at
the moment Obsidian writes can still be overwritten. If this happens, check the
ink and your sync tool's file history. A new ink's first save creates the file
only at a free path and can temporarily need space for two copies.

A disk that stops answering can stall all later ink saves. If a save or rename
is stuck, copy anything you typed into the library's **Details** before
restarting Obsidian. An editor can [restore its draft](./recovery.md). A file
write or rename already handed to Obsidian can still finish after you close
**Details**. Check the file and links before retrying.

## A file changed as Obsidian renames it

Obsidian moves a file by path. If another app replaces or moves a file while
that move is in progress, Obsidian can move the wrong file. Inkline checks for
changes and reports what it sees. Check both names in the library before
continuing ([#10](https://github.com/viell-dev/slop-inkline/issues/10)).

## Renames and Obsidian's question

Obsidian can update links at their old positions if a note changes while its
rename question is open. Answer the question before editing the note. Inkline
saves open notes first when renaming from the editor or library. It can't save
notes edited inside a Canvas card in the same way. Restarting Obsidian during a
rename can leave some links pointing to the old name.

A very slow disk can make unsaved text disappear from the note's editor. Undo or
reopen the note before typing. Notes starting with a byte order mark can have
links rewritten one character early. Remove the mark before renaming a file
those notes link to
([#185](https://github.com/viell-dev/slop-inkline/issues/185)).

## Files and sizes

- An ink is at most 4,096 drawing pixels wide and can hold at most 250,000
  stroke points. If saving fails at the point limit, undo the changes that took
  it over. The latest draft can also stop at the limit.
- Two devices that haven't synced can give unnamed inks the same number. Your
  sync tool may then keep only one drawing. Use distinct names or let sync
  finish first. After opening a vault, let Obsidian finish indexing links before
  reusing a deleted ink's number
  ([#299](https://github.com/viell-dev/slop-inkline/issues/299)).
- An ink made from a large picture can take a few seconds to open or save. An
  unusually complex file from another source can take much longer to draw. If
  the app stops responding when opening one, close and reopen Obsidian.
- Search can take a few seconds to index readings and translations after
  startup. A file over 32 MiB can only be found by name.
- Inkline scales down trace pictures over 4,096 pixels on their longest side.
  The ink made from a picture can use up to 8 MiB while you edit, and is saved
  at the saved image's resolution.
- At a position between pixels, Obsidian can use one picture pixel for two
  neighboring image pixels. If part of the picture is erased, covered, or
  outside the image, a fringe up to one picture pixel wide can stay in the file
  where it still contributes to the visible image. Crop sensitive material out
  of the picture before tracing it.
- When [Make ink](./trace.md#turn-the-picture-into-ink) joins earlier strokes
  into the picture, the result must fit within 4,096 drawing pixels across. If
  it is too wide, move the picture closer to the drawing and try again. Joined
  strokes no longer have endpoints to align the grid to, so the grid columns can
  shift when you reopen the ink.
- **Make ink** can thicken soft strokes and leave soft edges in enlarged
  transparent pictures. If it selects the background or misses dim marks, adjust
  **Light ink** and **Threshold**, or crop the picture. For fine detail in a
  blurry source, draw over the picture instead.
- Images outside the vault stay ordinary images, even if the filename ends in
  `.ink.png`.
