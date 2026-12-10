# Reuse inks in notes

## Insert an ink you have {#insert-a-symbol-you-have}

The [first-symbol walkthrough](./start.md#insert-and-reuse) shows trigger and
library insertion. Both can find an ink by a reading or translation as well as
its name. After the trigger (`;;` by default), you can also type pieces in any
order: `;;gatedo` can find `door gate`. The library's **All folders** filter
narrows the search to one folder. See
[What matches](./library-reference.md#what-matches) for the search rules.

To search from the command palette, place the cursor in a note in editing view
and run **Inkline: Insert existing ink**. You can also type an ordinary image
embed such as `![[tower.ink.png]]`.

## Find where an ink is used {#find-where-a-symbol-is-used}

In the library, select **Uses** on an ink's card to list its notes. The number
counts each note once, even if it uses the ink several times. Click a note to
open it. Ctrl-click (Cmd-click on macOS) opens a new tab.

![The Inks sidebar with folder and text filters and the gate ink's Uses expanded.](./screenshots/library-cards-light.png)

## How symbols show

Inkline displays an embedded ink at the line's size and on the baseline by
default. It follows the text's color in both themes. A setting or an explicit
embed size, such as `![[tower.ink.png|24]]`, can change its size.

Symbols work in Reading view and Live Preview, including tables, callouts,
embedded notes, and text cards on a canvas. See
[Known limits](./limits.md#symbols-in-a-line-of-text) for line breaks and
spacing.

## Export a note to PDF

Open the note and run Obsidian's **Export to PDF**. Choose the export options
and save the PDF. Symbols keep their size, baseline, and color preference,
including explicit embed sizes. Obsidian uses its light print theme. See
[Known limits](./limits.md#in-general) for PDF edge lines and printing coverage.

## Insert a new symbol

See [Draw and insert as you write](./start.md#draw-it).
