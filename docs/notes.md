# Reuse inks in notes

Open a note in Live Preview or source mode. Place the cursor where the symbol
goes.

## Insert an ink you have {#insert-a-symbol-you-have}

- **While typing**, enter the insert trigger, `;;` by default, and part of the
  ink's name, reading, or translation. Select the matching row with the arrow
  keys, then press Enter or Tab, or click the ink.
- **From the command palette**, run **Inkline: Insert existing ink** and search
  the list.
- **From the library**, run **Inkline: Show ink library**. Use **Filter inks**
  or **All folders** to narrow the list, then click the ink's picture. The
  cursor advances in the note, so the next click inserts after it.

If clicking the picture doesn't insert, check that the note is in editing view
and that the library is in an Obsidian sidebar. To write the embed yourself, use
an ordinary image embed such as `![[tower.ink.png]]`.

## Find where an ink is used {#find-where-a-symbol-is-used}

In the library, select **Uses** on an ink's card to list its notes. The number
counts each note once, even if it uses the ink several times. Click a note to
open it. Ctrl-click (Cmd-click on macOS) opens a new tab.

![The Inks sidebar with folder and text filters and the gate ink's Uses expanded.](./screenshots/library-cards-light.png)

See [Library and search](./library-reference.md) for what matches, how the lists
are ordered, and which actions are available on a card.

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

[Draw and insert as you write](./start.md#draw-it) shows how to make a new ink
at the cursor.

## Edit an ink {#edit-a-symbol}

[Change an ink](./edit.md) shows how to reopen it, change its drawing, and
rename it.

### Readings and translations

[Add what a symbol means](./edit.md#rename-an-ink-or-add-what-it-means) from the
editor or the library.
