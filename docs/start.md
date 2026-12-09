# Your first symbol

Inkline saves a symbol you draw as an **ink**, a PNG file you can reuse in any
note. You can draw and insert it as you write, or save it first and insert it
later. Both editors have the same drawing and tracing tools. You can switch
between the two ways of working at any time.

- [Draw and insert as you write](#draw-it) in the quick editor, a dialog over
  your note.
- [Create an ink ahead of time](./create.md) in the full editor, an Obsidian
  tab. Insert it later from the library.

## Draw and insert as you write {#draw-it}

1. Open a note in Live Preview or source mode. Put the cursor where you want the
   symbol.
2. Type `;;tower`. Click **Draw tower as a new ink** at the bottom of the list,
   or highlight it with the arrow keys and press Enter. If an ink named `tower`
   already exists, use a different name for this example. You can also run
   **Inkline: Create and insert ink** from the command palette.

   The editor shows icons by default. Point at a button to see its name, or
   change **Editor buttons** in [Settings](./settings.md#editor) to show names.

3. Draw with a mouse or trackpad. The solid orange line is the baseline where
   letters sit. Use it to place your symbol and check the preview below the
   drawing area. You can also [trace it from a picture](./trace.md).
4. Check **Ink name** at the top. If it's empty, type `tower`. Select **Save**.

![The quick editor shows the tower symbol on the orange baseline and in the text preview.](./screenshots/quick-editor.png)

The quick editor closes. Inkline saves the drawing as `tower.ink.png` and
inserts the embed in your note. If you started by typing `;;tower`, the embed
takes the place of those characters.

```md
The door is marked with ![[tower.ink.png]].
```

## Use it again

In the same note or another, type `;;tow`. Choose the ink with the arrow keys
and press Enter or Tab. You can also click it in the list. If you changed
**Insert trigger**, type your trigger in place of `;;`.

## Change it

Double-click the symbol in Live Preview or Reading view to change it in the
quick editor. If the ink is already open, Inkline brings that editor forward.
See [Change an ink](./edit.md) for other ways to open it.

## Draw several in a row {#copy-several-in-one-pass}

Select **Next** instead of **Save** to insert this ink and start a blank drawing
at the next position in the note. Use **Save** on the last one.

To set a hotkey for a command, go to **Settings → Hotkeys** in Obsidian. See
[all Inkline commands](./keyboard.md#commands).
