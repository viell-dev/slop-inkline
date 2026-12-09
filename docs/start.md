# Your first symbol

This walks through drawing a symbol, putting it in a note, and using it again.
It assumes Inkline is [installed](./install.md) and turned on.

## Draw it

1. Open a note in editing view, Live Preview or source mode, and put the cursor
   where the symbol goes, as you would before typing a letter.
2. Open the command palette (Ctrl+P, or Cmd+P on macOS) and run **Inkline:
   Create and insert ink**. The editor opens over the note. Nothing is created
   yet.
3. Draw the symbol in the drawing area with a mouse or a trackpad. The lines
   across it are guides at the text font's ascender, cap height, x-height,
   baseline, and descender, so that you can draw it at the size of the letters
   around it. The line of text under the drawing shows the symbol at its size in
   the text as you draw.
4. Type a name in **Ink name** at the top, in any script, such as `tower`. Leave
   it empty to use the next free number in the folder, such as `001`.
5. If you like, record how it is read and what it means, with the
   [readings and translations](./drawing.md#readings-and-translations) button
   beside the name.
6. Press **Save**, or Ctrl+Enter (Cmd+Enter on macOS).

Inkline saves your drawing as an **ink**, a PNG file that also holds its
readings and translations. The file `tower.ink.png` goes where Obsidian puts new
attachments for that note, or in the **Ink folder** in Inkline's
[settings](./settings.md). Inkline inserts the embed where the cursor was,
written as the vault writes links:

```md
The door is marked with ![[tower.ink.png]] which means return.
```

The symbol shows in the line at the text's size and in its colour.

## Copy several in one pass

For an inscription of several symbols, press **Next**, or Ctrl+Shift+Enter
(Cmd+Shift+Enter on macOS), instead of Save. It saves and inserts the symbol,
then opens a blank editor whose symbol goes right after it, with the same tools.
Press Save on the last one.

## Use it again

In any note, type the insert trigger and the first letters of its name, then
press Enter. With the default trigger, `;;`:

```md
The gate shows ;;tow
```

The list that opens shows your inks with their pictures, the best match first.
Enter inserts the chosen ink in place of what you typed, and Esc closes the
list. **Inkline: Insert existing ink** opens the same list to search. If no ink
has the name you typed, the list's last row offers to draw it, as
[Insert a new symbol](./notes.md#insert-a-new-symbol) says.

## Change it

Right-click the symbol and choose **Edit ink**, or put the cursor on its embed
and run **Inkline: Edit ink**. In Live Preview and Reading view, a double-click
on the symbol opens it too, over the note, and Ctrl/Cmd+double-click opens it in
a tab of its own. A click on the ink in the file explorer opens it in a tab as
well. The editor opens with every stroke as you drew it. Change the name in its
field to rename the ink: Obsidian updates the links to it in your notes, as its
setting for updating internal links says.

Next: [Drawing in the editor](./drawing.md) describes every tool, and
[Symbols in notes](./notes.md) how symbols behave in your notes.
