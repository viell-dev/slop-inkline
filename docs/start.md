# Your first symbol

You can draw a symbol while writing a note, or prepare inks to insert later.
Choose either starting point below, then follow the shared drawing steps. Both
editors have the same tools, and you can switch between these ways of working
whenever you like.

## Draw and insert as you write {#draw-it}

1. Open a note in Live Preview or source mode. Put the cursor where you want the
   symbol.
2. Type `;;tower`. Click **Draw tower as a new ink** at the bottom of the list,
   or highlight it with the arrow keys and press Enter. If an ink named `tower`
   already exists, use a different name for this example. You can also run
   **Inkline: Create and insert ink** from the command palette.

The quick editor opens in a dialog over your note.

## Create an ink ahead of time

Select the pencil in Obsidian's ribbon or run **Inkline: Create new ink** from
the command palette. The full editor opens in a tab by default. You can keep
several full editors open, including in a split beside a note.

## Draw and save

The editor shows icons by default. Point at a button to see its name, or change
**Editor buttons** in [Settings](./settings.md#editor) to show names.

1. Choose **Draw** and draw with the main mouse or trackpad button. The solid
   orange line is the baseline where letters sit. Use it to place your symbol.
2. Change **Size** to make strokes thicker or thinner. Choose **Erase** to
   remove ink or **Undo** to take back a stroke.
3. Check the preview below the drawing area. If fine strokes merge there, leave
   more room between them or increase **Ink size** in
   [Settings](./settings.md#appearance).
4. Check **Ink name** at the top. If it's empty, type a name such as `tower`.
   Optionally, open **Readings and translations** beside it. A reading records
   how the symbol is read; a translation records what it means. Put one value
   per line, with the most useful one first. You can search by these values.
5. Select **Save**.

![The quick editor shows the tower symbol on the orange baseline and in the text preview.](./screenshots/quick-editor.png)

If you started in [Draw and insert as you write](#draw-it), the quick editor
closes. Inkline saves the drawing as `tower.ink.png` and inserts the embed in
your note. If you started by typing `;;tower`, the embed takes the place of
those characters.

```md
The door is marked with ![[tower.ink.png]].
```

If you started in [Create an ink ahead of time](#create-an-ink-ahead-of-time),
**Save** keeps the full editor tab open. If your default is the quick editor,
**Save** closes the dialog. Neither inserts the ink. The first save tells you
which folder it used.

![The full editor shows a saved moon symbol in a tab beside a note.](./screenshots/full-editor.png)

## Insert and reuse

Click in a note in Live Preview or source mode where the symbol goes. You can
insert any saved ink in either way:

- Type `;;tow`, choose the ink with the arrow keys, and press Enter or Tab, or
  click it in the list. The insert trigger is `;;` by default; if you changed
  **Insert trigger**, use yours instead.
- Run **Inkline: Show ink library**. Type the ink's name in **Filter inks**,
  then click its picture. Click more pictures to insert more inks in order. The
  library must be in an Obsidian sidebar. If you last used an editor or another
  tab, click in the note first.

## Draw several in a row {#copy-several-in-one-pass}

When drawing to insert as you write, select **Next** instead of **Save** to
insert this ink and start a blank drawing at the next position in the note. Use
**Save** on the last one.

In the full editor, **Next** saves the ink and starts a blank drawing in the
same tab. The new ink goes in the same folder as the one you saved, and nothing
is inserted.

## Choose where it starts or saves

- To save in a specific folder, right-click that folder in the file explorer and
  choose **New ink**. Otherwise, [Ink folder](./settings.md#ink-folder) sets the
  destination.
- To open a tab even if your default is the quick editor, run **Inkline: Create
  new ink in full editor**. You can also create a standalone ink in the dialog
  using **Inkline: Create new ink in quick editor**.
- If the pencil is hidden, right-click the ribbon and turn on **Create new
  ink**. You can drag the pencil to move it in the ribbon.
